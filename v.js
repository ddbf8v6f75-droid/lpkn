/* Вільне кіно: плагін Lampa для фільмів із відкритого доступу (Internet Archive). */
(function () {
    'use strict';

    /* ===== Конфігурація ===== */
    var API = 'https://archive.org';
    var ROWS = 30;
    var MAX_RESULTS = 10000; // межа advancedsearch.php
    var CACHE_TTL = 10 * 60 * 1000;
    var CACHE_MAX = 30;
    // У США твори, старші за 95 повних років, перейшли в суспільне надбання
    var PD_YEAR = new Date().getFullYear() - 96;

    var CATEGORIES = [
        { title: 'Популярне', scope: 'all', sort: 'downloads desc' },
        { title: 'Нові надходження', scope: 'all', sort: 'publicdate desc' },
        { title: 'Художні фільми', scope: 'films', sort: 'downloads desc' },
        { title: 'Мультфільми', scope: 'cartoons', sort: 'downloads desc' },
        { title: 'Архівна кінохроніка та освітнє', scope: 'prelinger', sort: 'downloads desc' }
    ];

    var GENRES = [['Комедія', 'comedy'], ['Драма', 'drama'], ['Жахи', 'horror'], ['Вестерн', 'western'],
        ['Пригоди', 'adventure'], ['Фантастика', 'sci-fi'], ['Документальне', 'documentary']];
    var LANGS = [['Українська', 'ukr'], ['Англійська', 'eng'], ['Французька', 'fre'], ['Німецька', 'ger']];
    var LANG_QUERY = {
        ukr: '(ukr OR Ukrainian)', eng: '(eng OR English)',
        fre: '(fre OR French)', ger: '(ger OR German)'
    };
    var SORTS = [['За популярністю', 'downloads desc'], ['Нещодавно додані', 'publicdate desc'],
        ['За рейтингом', 'avg_rating desc'], ['Новіші за роком', 'year desc'], ['Старіші за роком', 'year asc']];

    /* ===== Побудова запитів ===== */
    function scopeQuery(scope) {
        var old = 'year:[1890 TO ' + PD_YEAR + ']';
        var films = '(collection:(feature_films OR silent_films) AND ' + old + ')';
        var cartoons = '(collection:animationandcartoons AND ' + old + ')';
        var prelinger = 'collection:prelinger';
        if (scope === 'films') return films;
        if (scope === 'cartoons') return cartoons;
        if (scope === 'prelinger') return prelinger;
        return '(' + films + ' OR ' + cartoons + ' OR ' + prelinger + ')';
    }

    function cleanText(text) {
        return String(text || '').replace(/[+\-&|!(){}\[\]^"~*?:\\\/]/g, ' ')
            .replace(/\b(AND|OR|NOT)\b/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function buildUrl(params, page) {
        var q = ['mediatype:movies', scopeQuery(params.scope)];
        var words = cleanText(params.search);
        if (words) q.push('title:(' + words + ')');
        if (params.genre) q.push('subject:("' + params.genre + '")');
        if (params.language) q.push('language:' + LANG_QUERY[params.language]);
        if (params.decade) q.push('year:[' + params.decade + ' TO ' + (params.decade + 9) + ']');

        var fields = ['identifier', 'title', 'year', 'avg_rating'];
        return API + '/advancedsearch.php?q=' + encodeURIComponent(q.join(' AND ')) +
            fields.map(function (f) { return '&fl%5B%5D=' + f; }).join('') +
            '&sort%5B%5D=' + encodeURIComponent(params.sort || 'downloads desc') +
            '&rows=' + ROWS + '&page=' + page + '&output=json';
    }

    /* ===== Мережа та кеш ===== */
    var cache = {};
    var cacheKeys = [];

    function getJson(network, url, success, fail) {
        var hit = cache[url];
        if (hit && Date.now() - hit.time < CACHE_TTL) return success(hit.data);

        network.timeout(20000);
        network.silent(url, function (data) {
            if (typeof data === 'string') {
                try { data = JSON.parse(data); } catch (e) { return fail(); }
            }
            if (!data) return fail();
            if (!cache[url]) cacheKeys.push(url);
            cache[url] = { time: Date.now(), data: data };
            while (cacheKeys.length > CACHE_MAX) delete cache[cacheKeys.shift()];
            success(data);
        }, fail);
    }

    /* ===== Розбір відповідей ===== */
    function first(value) {
        return Array.isArray(value) ? value[0] : value;
    }

    function list(value) {
        return value ? [].concat(value) : [];
    }

    function plain(html) {
        return String(first(html) || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ')
            .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
            .replace(/\s+/g, ' ').trim();
    }

    function escapeHtml(text) {
        return String(text == null ? '' : text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function poster(id) {
        return API + '/services/img/' + encodeURIComponent(id);
    }

    function fileUrl(id, name) {
        return API + '/download/' + encodeURIComponent(id) + '/' +
            name.split('/').map(encodeURIComponent).join('/');
    }

    // Групує MP4-файли за оригіналом: кожна група є окремою частиною або серією
    function parseVideos(id, files) {
        var groups = {};
        (files || []).forEach(function (f) {
            if (!f.name || !/\.(mp4|m4v)$/i.test(f.name) || f['private']) return;
            var key = String(first(f.original) || f.name).replace(/\.[^.\/]+$/, '');
            var height = parseInt(f.height, 10) || 0;
            var label = height ? height + 'p' : 'MP4';
            var group = groups[key] || (groups[key] = { name: key, variants: {} });
            var old = group.variants[label];
            var h264 = /h\.?264/i.test(f.format || '');
            if (!old || (h264 && !old.h264)) {
                group.variants[label] = { url: fileUrl(id, f.name), height: height, h264: h264 };
            }
        });

        return Object.keys(groups).sort(function (a, b) {
            return a.localeCompare(b, undefined, { numeric: true });
        }).map(function (key) {
            var variants = groups[key].variants;
            var labels = Object.keys(variants).sort(function (a, b) {
                return variants[b].height - variants[a].height;
            });
            var quality = {};
            labels.forEach(function (l) { quality[l] = variants[l].url; });
            // За замовчуванням H.264 не вище 1080p: найнадійніше для телевізорів
            var best = labels.filter(function (l) {
                return variants[l].h264 && variants[l].height <= 1080;
            })[0] || labels[0];
            return { name: key.split('/').pop(), url: variants[best].url, quality: quality };
        });
    }

    /* ===== Спільна основа екранів і керування пультом ===== */
    function Screen(component) {
        var scroll = new Lampa.Scroll({ mask: true, over: true });
        var html = $('<div class="vk"></div>');
        var body = $('<div class="vk__body"></div>');
        var last = false;

        scroll.append(body);
        html.append(scroll.render());

        this.body = body;

        this.focusable = function (element, onEnter) {
            element.addClass('selector');
            element.on('hover:focus', function () {
                last = element[0];
                scroll.update(element, true);
            });
            element.on('hover:enter', onEnter);
            return element;
        };

        this.render = function () { return html; };

        this.refresh = function () {
            if (Lampa.Activity.active().activity === component.activity) component.activity.toggle();
        };

        this.reset = function () {
            last = false;
            body.empty();
            scroll.reset();
        };

        this.message = function (text, retry) {
            body.append($('<div class="vk__message"></div>').text(text));
            if (retry) body.append(this.focusable($('<div class="vk__button">Повторити</div>'), retry));
        };

        this.start = function () {
            Lampa.Controller.add('content', {
                toggle: function () {
                    Lampa.Controller.collectionSet(scroll.render());
                    Lampa.Controller.collectionFocus(last, scroll.render());
                },
                left: function () {
                    if (Navigator.canmove('left')) Navigator.move('left');
                    else Lampa.Controller.toggle('menu');
                },
                right: function () { Navigator.move('right'); },
                up: function () {
                    if (Navigator.canmove('up')) Navigator.move('up');
                    else Lampa.Controller.toggle('head');
                },
                down: function () { if (Navigator.canmove('down')) Navigator.move('down'); },
                back: function () { Lampa.Activity.backward(); }
            });
            Lampa.Controller.toggle('content');
        };

        this.destroy = function () {
            scroll.destroy();
            html.remove();
        };
    }

    /* ===== Вибір зі списку ===== */
    function choose(title, options, onSelect) {
        var controller = Lampa.Controller.enabled().name;
        Lampa.Select.show({
            title: title,
            items: options.map(function (o) { return { title: o[0], value: o[1] }; }),
            onSelect: function (item) {
                Lampa.Controller.toggle(controller);
                onSelect(item.value, item.title);
            },
            onBack: function () { Lampa.Controller.toggle(controller); }
        });
    }

    function openCatalog(title, params) {
        Lampa.Activity.push({ title: title, component: 'vk_catalog', params: params, page: 1 });
    }

    /* ===== Каталог, пошук, фільтри ===== */
    function Catalog(object) {
        var self = this;
        var network = new Lampa.Reguest();
        var screen, toolbar, grid, more;
        var params = object.params || { scope: 'all', sort: 'downloads desc' };
        var page = 0;
        var busy = false;
        var dead = false;

        function button(text, onEnter) {
            return screen.focusable($('<div class="vk__button"></div>').text(text), onEnter);
        }

        function apply(key, value) {
            var next = {};
            Object.keys(params).forEach(function (k) { next[k] = params[k]; });
            next[key] = value;
            params = object.params = next;
            reload();
        }

        function buildToolbar() {
            button('Пошук', function () {
                var controller = Lampa.Controller.enabled().name;
                Lampa.Input.edit({ title: 'Назва фільму', value: params.search || '', free: true, nosave: true },
                    function (value) {
                        Lampa.Controller.toggle(controller);
                        value = String(value || '').trim();
                        if (value) openCatalog('Пошук: ' + value, { scope: 'all', sort: 'downloads desc', search: value });
                    });
            }).appendTo(toolbar);

            button('Категорії', function () {
                choose('Категорії', CATEGORIES.map(function (c, i) { return [c.title, i]; }), function (i) {
                    var c = CATEGORIES[i];
                    openCatalog(c.title, { scope: c.scope, sort: c.sort, language: c.language });
                });
            }).appendTo(toolbar);

            button('Жанр', function () {
                choose('Жанр', [['Усі', '']].concat(GENRES), function (v) { apply('genre', v); });
            }).appendTo(toolbar);

            button('Роки', function () {
                var decades = [['Усі', 0]];
                for (var y = 1890; y <= 2020; y += 10) decades.push([y + '-ті', y]);
                choose('Роки', decades, function (v) { apply('decade', v); });
            }).appendTo(toolbar);

            button('Мова', function () {
                choose('Мова', [['Усі', '']].concat(LANGS), function (v) { apply('language', v); });
            }).appendTo(toolbar);

            button('Сортування', function () {
                choose('Сортування', SORTS, function (v) { apply('sort', v); });
            }).appendTo(toolbar);
        }

        function card(doc) {
            var title = plain(doc.title) || doc.identifier;
            var rating = parseFloat(first(doc.avg_rating));
            var element = $('<div class="vk__card">' +
                '<div class="vk__poster"><img loading="lazy">' +
                (rating ? '<span>' + rating.toFixed(1) + '</span>' : '') + '</div>' +
                '<div class="vk__name">' + escapeHtml(title) + '</div>' +
                '<div class="vk__year">' + escapeHtml(first(doc.year) || '') + '</div></div>');
            element.find('img').attr('src', poster(doc.identifier));
            return screen.focusable(element, function () {
                Lampa.Activity.push({ title: title, component: 'vk_movie', id: doc.identifier });
            });
        }

        function load() {
            if (busy || dead) return;
            busy = true;
            self.activity.loader(true);
            screen.body.find('.vk__error').remove();

            getJson(network, buildUrl(params, page + 1), function (data) {
                if (dead) return;
                busy = false;
                self.activity.loader(false);
                var docs = data.response && data.response.docs;
                if (!docs) return error();

                page++;
                var focusFirst;
                docs.forEach(function (doc) {
                    var element = card(doc).appendTo(grid);
                    focusFirst = focusFirst || element;
                });
                if (more) more.remove();
                more = null;
                var total = Math.min(data.response.numFound, MAX_RESULTS);
                if (page * ROWS < total) more = button('Показати ще', load).appendTo(screen.body);
                if (!docs.length && page === 1) screen.message('Нічого не знайдено. Змініть пошук або фільтри.');
                screen.refresh();
            }, function () {
                if (dead) return;
                busy = false;
                self.activity.loader(false);
                error();
            });
        }

        function error() {
            var box = $('<div class="vk__error"></div>').appendTo(screen.body);
            box.append($('<div class="vk__message">Не вдалося завантажити каталог. Перевірте мережу.</div>'));
            box.append(button('Повторити', load));
            screen.refresh();
        }

        function reload() {
            network.clear();
            busy = false;
            page = 0;
            more = null;
            screen.reset();
            toolbar = $('<div class="vk__toolbar"></div>').appendTo(screen.body);
            grid = $('<div class="vk__grid"></div>').appendTo(screen.body);
            buildToolbar();
            screen.refresh();
            load();
        }

        this.create = function () {
            screen = new Screen(this);
            reload();
            return this.render();
        };
        this.render = function () { return screen.render(); };
        this.start = function () {
            if (Lampa.Activity.active().activity !== this.activity) return;
            screen.start();
        };
        this.pause = function () {};
        this.stop = function () {};
        this.destroy = function () {
            dead = true;
            network.clear();
            screen.destroy();
        };
    }

    /* ===== Сторінка фільму та відтворення ===== */
    function play(id, title, parts, index) {
        var controller = Lampa.Controller.enabled().name;
        var playlist = parts.map(function (part) {
            var name = parts.length > 1 ? title + ': ' + part.name : title;
            return {
                title: name,
                url: part.url,
                quality: part.quality,
                timeline: Lampa.Timeline.view(Lampa.Utils.hash('vk:' + id + ':' + part.name))
            };
        });
        Lampa.Player.play(playlist[index]);
        Lampa.Player.playlist(playlist);
        Lampa.Player.callback(function () { Lampa.Controller.toggle(controller); });
    }

    function Movie(object) {
        var self = this;
        var network = new Lampa.Reguest();
        var screen;
        var dead = false;

        function show(data) {
            var meta = data.metadata;
            if (!meta) return fail('Цей запис недоступний.');

            var title = plain(meta.title) || object.id;
            var year = first(meta.year) || String(first(meta.date) || '').slice(0, 4);
            var rows = [
                ['Рік', year],
                ['Жанр і теми', list(meta.subject).slice(0, 8).join(', ')],
                ['Країна', list(meta.country).join(', ')],
                ['Автор', list(meta.creator).join(', ')],
                ['Мова', list(meta.language).join(', ')],
                ['Ліцензія', first(meta.licenseurl)]
            ];
            var info = $('<div class="vk__movie"><img><div class="vk__info"></div></div>');
            info.find('img').attr('src', poster(object.id));
            var text = info.find('.vk__info');
            $('<div class="vk__title"></div>').text(title).appendTo(text);
            rows.forEach(function (row) {
                if (row[1]) $('<div class="vk__row"></div>').text(row[0] + ': ' + row[1]).appendTo(text);
            });
            var buttons = $('<div class="vk__toolbar"></div>').appendTo(text);
            screen.body.append(info);

            var parts = parseVideos(object.id, data.files);
            parts.forEach(function (part, index) {
                var label = parts.length > 1 ? part.name : 'Дивитися';
                screen.focusable($('<div class="vk__button"></div>').text(label), function () {
                    play(object.id, title, parts, index);
                }).appendTo(buttons);
            });
            if (!parts.length) screen.message('Немає відео у форматі MP4, сумісному з плеєром.');

            // Довгий опис ділимо на блоки, щоб його можна було гортати пультом
            var words = plain(meta.description).split(' ');
            for (var i = 0; i < words.length && words[0]; i += 60) {
                screen.focusable($('<div class="vk__descr"></div>').text(words.slice(i, i + 60).join(' ')),
                    function () {}).appendTo(screen.body);
            }
            screen.refresh();
        }

        function fail(text) {
            screen.reset();
            screen.message(text || 'Не вдалося завантажити фільм. Перевірте мережу.', load);
            screen.refresh();
        }

        function load() {
            screen.reset();
            self.activity.loader(true);
            getJson(network, API + '/metadata/' + encodeURIComponent(object.id), function (data) {
                if (dead) return;
                self.activity.loader(false);
                show(data);
            }, function () {
                if (dead) return;
                self.activity.loader(false);
                fail();
            });
        }

        this.create = function () {
            screen = new Screen(this);
            load();
            return this.render();
        };
        this.render = function () { return screen.render(); };
        this.start = function () {
            if (Lampa.Activity.active().activity !== this.activity) return;
            screen.start();
        };
        this.pause = function () {};
        this.stop = function () {};
        this.destroy = function () {
            dead = true;
            network.clear();
            screen.destroy();
        };
    }

    /* ===== Ініціалізація ===== */
    var CSS = '<style>' +
        '.vk{height:100%}.vk__body{padding:1.5em}' +
        '.vk__toolbar,.vk__grid{display:flex;flex-wrap:wrap}' +
        '.vk__button{padding:.6em 1.2em;margin:0 .8em .8em 0;border-radius:.4em;background:rgba(255,255,255,.1);display:inline-block}' +
        '.vk__button.focus,.vk__descr.focus{background:#fff;color:#000}' +
        '.vk__card{width:16.66%;padding:.6em;box-sizing:border-box}' +
        '.vk__poster{position:relative;padding-bottom:150%;background:#222;border-radius:.6em}' +
        '.vk__poster img{position:absolute;width:100%;height:100%;object-fit:cover;border-radius:.6em}' +
        '.vk__poster span{position:absolute;right:.4em;bottom:.4em;background:#000;padding:.1em .4em;border-radius:.3em}' +
        '.vk__card.focus .vk__poster{box-shadow:0 0 0 .25em #fff}' +
        '.vk__name{margin-top:.5em;max-height:2.6em;overflow:hidden;line-height:1.3}.vk__year{opacity:.6}' +
        '.vk__movie{display:flex;margin-bottom:1em}.vk__movie>img{width:14em;height:21em;object-fit:cover;border-radius:.6em;margin-right:1.5em}' +
        '.vk__info{flex:1}.vk__title{font-size:2em;margin-bottom:.5em}.vk__row{margin-bottom:.4em;word-break:break-word}' +
        '.vk__info .vk__toolbar{margin-top:1em}.vk__descr{padding:.6em;border-radius:.4em;line-height:1.5}' +
        '.vk__message{padding:1em 0;width:100%}' +
        '@media(max-width:700px){.vk__card{width:33.33%}.vk__movie{display:block}}' +
        '</style>';

    var ICON = '<svg width="36" height="36" viewBox="0 0 36 36" fill="none"><rect x="3" y="6" width="30" height="24" rx="4" stroke="currentColor" stroke-width="3"/><path d="M15 12l10 6-10 6z" fill="currentColor"/></svg>';

    function init() {
        if (window.vilne_kino_ready) return;
        window.vilne_kino_ready = true;

        Lampa.Component.add('vk_catalog', Catalog);
        Lampa.Component.add('vk_movie', Movie);
        $('body').append(CSS);

        var open = function () {
            openCatalog('Вільне кіно', { scope: 'all', sort: 'downloads desc' });
        };

        if (Lampa.Menu && Lampa.Menu.addButton) {
            Lampa.Menu.addButton(ICON, 'Вільне кіно', open);
        } else {
            var item = $('<li class="menu__item selector"><div class="menu__ico">' + ICON +
                '</div><div class="menu__text">Вільне кіно</div></li>');
            item.on('hover:enter', open);
            $('.menu .menu__list').eq(0).append(item);
        }
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { buildUrl: buildUrl, parseVideos: parseVideos, plain: plain, PD_YEAR: PD_YEAR };
    } else if (window.appready) {
        init();
    } else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') init();
        });
    }
})();
