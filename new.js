/* UAKino (нова архітектура на основі «Вільне кіно») — плагін Lampa для LG webOS, Android TV та смартфонів */
(function () {
    'use strict';

    var PLUGIN_ID = 'uakino_v2';
    var PLUGIN_NAME = 'UAKino';
    var PLUGIN_VERSION = '2.0.0';
    var DEFAULT_DOMAIN = 'https://uakino.best';
    var DEFAULT_PROXY = 'https://uakino-proxy.ddbf8v6f75.workers.dev/?url=';
    var CACHE_TTL = 10 * 60 * 1000;
    var CACHE_MAX = 40;

    var STORAGE = {
        domain: 'uakino_ua_domain',
        proxy: 'uakino_ua_proxy',
        quality: 'uakino_ua_quality',
        fav_voice: 'uakino_ua_fav_voice',
        history: 'uakino_ua_history',
        last_watched: 'uakino_ua_last_watched'
    };

    var CATEGORIES = [
        { title: 'Фільми', path: '/filmy/' },
        { title: 'Серіали', path: '/seriesss/' },
        { title: 'Мультфільми', path: '/cartoon/' },
        { title: 'Аніме', path: '/animeukr/' },
        { title: 'Новинки', path: '/filmy/last/' },
        { title: 'Головна', path: '/' }
    ];

    var DIAG = {
        logs: [],
        last_search: '—',
        last_page: '—',
        last_player: '—',
        last_transport: '—'
    };

    function log(tag, msg, isErr) {
        var d = new Date();
        var t = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
        var line = '[' + t + '] ' + tag + ': ' + msg;
        DIAG.logs.unshift(line);
        if (DIAG.logs.length > 40) DIAG.logs.pop();
        try {
            if (isErr && console.error) console.error('[UAKino] ' + line);
            else if (console.log) console.log('[UAKino] ' + line);
        } catch (e) {}
    }

    /* ===== Утиліти та налаштування ===== */
    function trim(s) {
        return String(s == null ? '' : s).replace(/^\s+|\s+$/g, '');
    }

    function escapeHtml(text) {
        return String(text == null ? '' : text)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function decodeEntities(s) {
        return String(s || '')
            .replace(/&amp;/g, '&').replace(/&quot;/g, '"')
            .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
    }

    function getStore(k, def) {
        try {
            if (Lampa.Storage && Lampa.Storage.get) {
                var v = Lampa.Storage.get(k, def);
                return (v === undefined || v === null || v === '') ? def : v;
            }
        } catch (e) {}
        return def;
    }

    function setStore(k, v) {
        try {
            if (Lampa.Storage && Lampa.Storage.set) Lampa.Storage.set(k, v);
        } catch (e) {}
    }

    function getDomain() {
        var d = trim(getStore(STORAGE.domain, DEFAULT_DOMAIN));
        if (!/^https?:\/\//i.test(d)) d = 'https://' + (d || 'uakino.best');
        return d.replace(/\/+$/, '');
    }

    function getProxy() {
        return trim(getStore(STORAGE.proxy, DEFAULT_PROXY));
    }

    function absUrl(url, base) {
        var u = trim(url);
        if (!u) return '';
        if (u.indexOf('//') === 0) return 'https:' + u;
        if (/^https?:\/\//i.test(u)) return u;
        var b = (base || getDomain()).replace(/\/+$/, '');
        return u.charAt(0) === '/' ? (b + u) : (b + '/' + u);
    }

    function notify(msg) {
        try { if (Lampa.Noty && Lampa.Noty.show) Lampa.Noty.show(PLUGIN_NAME + ': ' + msg); } catch (e) {}
    }

    function makeHash(s) {
        try {
            if (Lampa.Utils && Lampa.Utils.hash) return Lampa.Utils.hash(String(s || ''));
        } catch (e) {}
        var h = 0, str = String(s || '');
        for (var i = 0; i < str.length; i++) { h = ((h << 5) - h) + str.charCodeAt(i); h |= 0; }
        return 'uk_' + Math.abs(h);
    }

    function extractYear(text) {
        var m = String(text || '').match(/\b((?:19|20)\d{2})\b/);
        return m ? m[1] : '';
    }

    function stripSeason(title) {
        return trim(String(title || '')
            .replace(/\(\s*\d+(?:\s*[-–—]\s*\d+)?\s*(?:-?[йаия])?\s*(?:сезон|sezon|season)\s*\)/ig, ' ')
            .replace(/\s*[-–—/|•:,]*\s*\d+(?:\s*[-–—]\s*\d+)?\s*(?:-?[йаия])?\s*(?:сезон|sezon|season)\b/ig, ' ')
            .replace(/\s{2,}/g, ' ')
            .replace(/^[-–—/|•:]+|[-–—/|•:]+$/g, ''));
    }

    function normTitle(s) {
        return trim(stripSeason(s).toLowerCase()
            .replace(/['’`"«»„“]/g, '')
            .replace(/[:.,;!?–—\-\/]+/g, ' ')
            .replace(/\s{2,}/g, ' '));
    }

    function parseSeasonNum(s) {
        var m = String(s || '').match(/(\d+)\s*(?:-?[йаия])?\s*(?:сезон|sezon|season)/i) ||
            String(s || '').match(/(?:сезон|sezon|season)\s*[#:№-]?\s*(\d+)/i);
        return m ? parseInt(m[1], 10) : null;
    }

    function parseEpNum(s) {
        var m = String(s || '').match(/(\d+)\s*(?:-?[йая])?\s*(?:серія|серия|епізод|episode|ep\b)/i) ||
            String(s || '').match(/(?:серія|серия|епізод|episode|ep\b)\s*[#:№.-]?\s*(\d+)/i) ||
            trim(s).match(/^(\d{1,3})$/);
        return m ? parseInt(m[1], 10) : null;
    }

    function pad2(n) {
        var x = parseInt(n, 10) || 0;
        return x < 10 ? ('0' + x) : String(x);
    }

    function isTrailer(url) {
        var u = String(url || '').toLowerCase();
        return u.indexOf('youtube.com') !== -1 || u.indexOf('youtu.be') !== -1 || u.indexOf('trailer') !== -1;
    }

    function fixAshdiTypo(s) {
        return String(s || '').replace(/0yql3tj/g, 'oyql3tj');
    }

    /* ===== Мережа (проксі + прямий fallback) і обмежений кеш ===== */
    var cache = {};
    var cacheKeys = [];

    function cacheGet(key) {
        var hit = cache[key];
        if (hit && Date.now() - hit.time < CACHE_TTL) return hit.data;
        if (hit) delete cache[key];
        return null;
    }

    function cacheSet(key, data) {
        if (!cache[key]) cacheKeys.push(key);
        cache[key] = { time: Date.now(), data: data };
        while (cacheKeys.length > CACHE_MAX) delete cache[cacheKeys.shift()];
    }

    function applyProxy(url, referer, isAjax) {
        var p = getProxy();
        if (!p) return { url: url, proxied: false };
        if (/[?=]$/.test(p)) {
            var out = p + encodeURIComponent(url);
            if (p.indexOf('url=') !== -1) {
                if (referer) out += '&referer=' + encodeURIComponent(referer);
                if (isAjax) out += '&xhr=1';
            }
            return { url: out, proxied: true };
        }
        return { url: (p.slice(-1) === '/' ? p : p + '/') + url, proxied: true };
    }

    function reqText(network, opts, ok, fail) {
        var key = (opts.post ? 'POST:' : 'GET:') + (opts.noProxy ? 'DIR:' : '') + opts.url + '|' + (opts.post || '');
        if (!opts.noCache) {
            var hit = cacheGet(key);
            if (hit !== null) return ok(hit);
        }

        var target = opts.noProxy ? { url: opts.url, proxied: false } : applyProxy(opts.url, opts.referer, !!opts.isAjax);
        network.timeout(18000);
        network.silent(target.url, function (data) {
            var text = (typeof data === 'string') ? data : JSON.stringify(data || '');
            DIAG.last_transport = (target.proxied ? 'proxy' : 'direct') + ' → OK';
            if (!opts.noCache) cacheSet(key, text);
            ok(text);
        }, function (a) {
            var st = a && a.status ? a.status : 0;
            DIAG.last_transport = (target.proxied ? 'proxy' : 'direct') + ' → HTTP ' + st;
            log('NET', DIAG.last_transport + ' (' + opts.url + ')', true);
            fail(st ? ('HTTP ' + st) : 'Помилка мережі / CORS', st);
        }, opts.post || false, { dataType: 'text' });
    }

    /* ===== Парсери UAKino та Playerjs / Ashdi ===== */
    function parseSearchCards(html) {
        var out = [], seen = {};
        var box = document.createElement('div');
        box.innerHTML = String(html || '');
        var cards = box.querySelectorAll('.movie-item.short-item, .movie-item, .short-story');

        for (var i = 0; i < cards.length; i++) {
            var c = cards[i];
            var a = c.querySelector('a.movie-title, .movie-title a, .deck-title a, a[href*=".html"]');
            if (!a) continue;
            var href = absUrl(a.getAttribute('href') || '');
            if (!href || href.indexOf('/news/') !== -1 || href.indexOf('do=search') !== -1 || seen[href]) continue;
            seen[href] = true;

            var tEl = c.querySelector('.movie-title, .deck-title') || a;
            var title = trim(tEl.textContent || '');
            if (!title) continue;

            var img = c.querySelector('img');
            var poster = img ? absUrl(img.getAttribute('data-src') || img.getAttribute('src') || '') : '';
            var full = trim(String(c.textContent || '').replace(/\s+/g, ' '));
            var qEl = c.querySelector('.full-quality, .movie-quality, .quality');
            var dEl = c.querySelector('.deck-desc, .movie-desc, .short-desc, .movie-text');
            var desc = dEl ? trim(String(dEl.textContent || '').replace(/\s+/g, ' ')) : '';
            if (desc.length > 200) desc = trim(desc.slice(0, 200)) + '...';

            out.push({
                title: title,
                url: href,
                poster: poster,
                year: extractYear(full),
                quality: qEl ? trim(qEl.textContent || '') : '',
                description: desc,
                season: parseSeasonNum(title) || parseSeasonNum(href)
            });
        }
        return out;
    }

    function parseFilmPage(html) {
        var info = { news_id: '', xfield: 'playlist', has_ajax: false, title: '', year: '', description: '', poster: '', embeds: [] };
        var idM = html.match(/data-news_id=["'](\d+)["']/i) || html.match(/dle_news_id\s*=\s*['"]?(\d+)/i);
        if (idM) info.news_id = idM[1];
        var xfM = html.match(/data-xfield=["']([^"']+)["']/i);
        if (xfM) info.xfield = xfM[1];
        if (html.indexOf('playlists-ajax') !== -1) info.has_ajax = true;

        var box = document.createElement('div');
        box.innerHTML = html;
        var h1 = box.querySelector('h1, .solotitle');
        if (h1) info.title = trim(h1.textContent || '');
        var pImg = box.querySelector('.film-poster img, .full-poster img, img[itemprop="image"]');
        if (pImg) info.poster = absUrl(pImg.getAttribute('data-src') || pImg.getAttribute('src') || '');
        var descEl = box.querySelector('.full-text[itemprop="description"], .full-desc, .fdesc, .film-desc');
        if (descEl) info.description = trim(String(descEl.textContent || '').replace(/\s+/g, ' '));
        info.year = extractYear(html.slice(0, 8000));

        var seen = {}, re = /<iframe[^>]+(?:data-src|src)=["']([^"']+)["'][^>]*>/gi, m;
        while ((m = re.exec(html)) !== null) {
            var src = absUrl(decodeEntities(m[1]));
            if (!src || isTrailer(src) || seen[src]) continue;
            if (/ashdi|tortuga|player|vod|embed|serial/i.test(src)) {
                seen[src] = true;
                info.embeds.push({
                    voice: info.embeds.length ? ('Джерело #' + (info.embeds.length + 1)) : 'Основний плеєр',
                    title: 'Дивитись',
                    season: null,
                    episode: null,
                    url: src
                });
            }
        }
        return info;
    }

    function parsePlaylistsHtml(raw) {
        var out = [], seen = {};
        var box = document.createElement('div');
        box.innerHTML = String(raw || '');

        var map = {};
        var tabs = box.querySelectorAll('.playlists-lists .playlists-items li[data-id], .playlists-items li[data-id]');
        for (var i = 0; i < tabs.length; i++) {
            var vid = trim(tabs[i].getAttribute('data-id') || '');
            var vn = trim(tabs[i].textContent || '');
            if (vid && vn && !map[vid]) map[vid] = vn;
        }

        var lis = box.querySelectorAll('.playlists-videos li[data-file], li[data-file]');
        for (var j = 0; j < lis.length; j++) {
            var li = lis[j];
            var file = absUrl(decodeEntities(li.getAttribute('data-file') || ''));
            if (!file || isTrailer(file)) continue;

            var idAttr = trim(li.getAttribute('data-id') || '');
            var rawVoice = trim(li.getAttribute('data-voice') || '') || map[idAttr] || '';
            if (!rawVoice && idAttr.indexOf('_') !== -1) rawVoice = map[idAttr.split('_')[0]] || '';

            var title = trim(li.textContent || '') || 'Дивитись';
            var voice = stripSeason(rawVoice) || 'Основне озвучення';
            var season = parseSeasonNum(title) || parseSeasonNum(rawVoice) || null;
            var episode = parseEpNum(title);

            var key = voice + '|' + (season || 0) + '|' + (episode || 0) + '|' + file;
            if (seen[key]) continue;
            seen[key] = true;
            out.push({ voice: voice, title: title, season: season, episode: episode, url: file });
        }

        out.sort(function (a, b) {
            if (a.voice !== b.voice) return 0;
            if ((a.season || 0) !== (b.season || 0)) return (a.season || 0) - (b.season || 0);
            return (a.episode || 0) - (b.episode || 0);
        });
        return out;
    }

    function decodePlayerjsFile(file) {
        if (!/^#2/.test(file) || typeof atob !== 'function') return null;
        var s = file.slice(2).replace(/\\\//g, '/');
        function isTrash(chunk) {
            try { return /^[a-z]{2,12}_[0-9a-f]{16,64}$/i.test(atob(chunk)); } catch (e) { return false; }
        }
        function removeOne() {
            var runs = [], re = /\/\/([A-Za-z0-9+]+={0,2})/g, m;
            while ((m = re.exec(s)) !== null) {
                runs.push({ at: m.index, run: m[1] });
                re.lastIndex = m.index + 1;
            }
            for (var i = 0; i < runs.length; i++) {
                if (/=$/.test(runs[i].run) && isTrash(runs[i].run)) {
                    s = s.slice(0, runs[i].at) + s.slice(runs[i].at + 2 + runs[i].run.length);
                    return true;
                }
            }
            for (var j = 0; j < runs.length; j++) {
                var r = runs[j];
                for (var len = r.run.length - (r.run.length % 4); len >= 8; len -= 4) {
                    if (isTrash(r.run.slice(0, len))) {
                        s = s.slice(0, r.at) + s.slice(r.at + 2 + len);
                        return true;
                    }
                }
            }
            return false;
        }
        for (var g = 0; g < 200 && removeOne(); g++) {}
        try {
            var out = decodeURIComponent(escape(atob(s)));
            return /^\s*(\[|https?:|\{)/.test(out) ? out : null;
        } catch (e) {
            return null;
        }
    }

    function extractStream(embedHtml) {
        var html = String(embedHtml || '');
        var raw = '';
        var re = /[\s,{]file\s*:\s*(['"])((?:\\.|(?!\1)[\s\S])*)\1/;
        var fm = html.match(re);
        if (fm) raw = fm[2].replace(/\\(.)/g, function (s, c) { return c === 'n' ? '\n' : c; });
        if (raw && raw.indexOf('#2') === 0) {
            var dec = decodePlayerjsFile(raw);
            if (dec) raw = dec;
        }

        var quality = {}, bestUrl = '';
        if (raw) {
            var cleaned = fixAshdiTypo(raw);
            if (/\[[^\]]+\]\s*https?:\/\//i.test(cleaned)) {
                cleaned.split(',').forEach(function (part) {
                    var pm = trim(part).match(/^\[([^\]]+)\]\s*(https?:\/\/\S+)/i);
                    if (pm) quality[trim(pm[1])] = trim(pm[2]);
                });
                var pref = trim(getStore(STORAGE.quality, '1080'));
                var labels = Object.keys(quality);
                if (labels.length) {
                    bestUrl = quality[labels[labels.length - 1]];
                    for (var i = 0; i < labels.length; i++) {
                        if (pref !== 'ask' && labels[i].indexOf(pref) !== -1) { bestUrl = quality[labels[i]]; break; }
                        if (/1080/i.test(labels[i])) bestUrl = quality[labels[i]];
                    }
                }
            } else {
                var um = cleaned.match(/https?:\/\/[^\s"'<>]+(?:\.m3u8|\.mp4)[^\s"'<>]*/i);
                if (um) bestUrl = um[0];
            }
        }
        if (!bestUrl) {
            var m3u8 = html.match(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/i);
            if (m3u8) bestUrl = fixAshdiTypo(m3u8[0].replace(/\\\//g, '/'));
        }
        if (!bestUrl) return null;

        var subs = [];
        var sm = html.match(/subtitle\s*:\s*["']([^"']+)["']/i);
        if (sm && sm[1]) {
            sm[1].split(',').forEach(function (p) {
                var m = trim(p).match(/^\[([^\]]+)\]\s*(https?:\/\/\S+)/i);
                if (m) subs.push({ label: trim(m[1]), url: trim(m[2]) });
            });
        }
        return { url: bestUrl, quality: Object.keys(quality).length ? quality : undefined, subtitles: subs.length ? subs : undefined };
    }

    function resolveEmbed(network, embedUrl, filmUrl, ok, fail) {
        if (/\.(m3u8|mp4)(\?|$)/i.test(embedUrl)) return ok({ url: embedUrl });
        // Для ashdi.vip проксі Cloudflare часто отримує 403 nginx — одразу є прямий fallback
        reqText(network, { url: embedUrl, referer: filmUrl || (getDomain() + '/'), noCache: true }, function (html) {
            var s = extractStream(html);
            if (s) ok(s);
            else fail('Не вдалося знайти потік у плеєрі');
        }, function () {
            reqText(network, { url: embedUrl, referer: filmUrl || (getDomain() + '/'), noProxy: true, noCache: true }, function (html2) {
                var s2 = extractStream(html2);
                if (s2) ok(s2);
                else fail('Не вдалося знайти потік у плеєрі');
            }, fail);
        });
    }

    /* ===== Історія перегляду ===== */
    function watchKey(filmUrl, ep) {
        return filmUrl + '|s' + (ep.season || 0) + '|e' + (ep.episode || 0);
    }

    function markWatched(movieCard, filmUrl, ep) {
        var map = getStore(STORAGE.history, {});
        if (typeof map !== 'object' || !map) map = {};
        map[watchKey(filmUrl, ep)] = Date.now();
        setStore(STORAGE.history, map);
        if (movieCard) {
            try { Lampa.Favorite.add('history', movieCard, 100); } catch (e) {}
        }
    }

    function isWatched(filmUrl, ep) {
        var map = getStore(STORAGE.history, {});
        return !!(map && map[watchKey(filmUrl, ep)]);
    }

    function getTimeline(filmUrl, ep) {
        try { return Lampa.Timeline.view(makeHash(watchKey(filmUrl, ep))); } catch (e) { return undefined; }
    }

    /* ===== Спільна основа екранів і керування пультом (з «Вільне кіно») ===== */
    function Screen(component) {
        var scroll = new Lampa.Scroll({ mask: true, over: true });
        var html = $('<div class="uk"></div>');
        var body = $('<div class="uk__body"></div>');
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
            try {
                if (Lampa.Activity.active().activity === component.activity) component.activity.toggle();
            } catch (e) {}
        };

        this.reset = function () {
            last = false;
            body.empty();
            scroll.reset();
        };

        this.message = function (text, retry) {
            body.append($('<div class="uk__message"></div>').text(text));
            if (retry) body.append(this.focusable($('<div class="uk__button">Повторити</div>'), retry));
        };

        this.start = function () {
            Lampa.Controller.add('content', {
                toggle: function () {
                    Lampa.Controller.collectionSet(scroll.render());
                    Lampa.Controller.collectionFocus(last, scroll.render());
                },
                left: function () {
                    if (typeof Navigator !== 'undefined' && Navigator.canmove('left')) Navigator.move('left');
                    else Lampa.Controller.toggle('menu');
                },
                right: function () { if (typeof Navigator !== 'undefined') Navigator.move('right'); },
                up: function () {
                    if (typeof Navigator !== 'undefined' && Navigator.canmove('up')) Navigator.move('up');
                    else Lampa.Controller.toggle('head');
                },
                down: function () { if (typeof Navigator !== 'undefined') Navigator.move('down'); },
                back: function () { Lampa.Activity.backward(); }
            });
            Lampa.Controller.toggle('content');
        };

        this.destroy = function () {
            scroll.destroy();
            html.remove();
        };
    }

    function choose(title, options, onSelect) {
        var controller = Lampa.Controller.enabled().name;
        Lampa.Select.show({
            title: title,
            items: options.map(function (o) { return { title: o[0], value: o[1], selected: !!o[2] }; }),
            onSelect: function (item) {
                Lampa.Controller.toggle(controller);
                onSelect(item.value, item.title);
            },
            onBack: function () { Lampa.Controller.toggle(controller); }
        });
    }

    function openCatalog(title, params) {
        Lampa.Activity.push({ title: title, component: 'uk_catalog', params: params || {}, page: 1 });
    }

    function openMovie(item, card, seasons) {
        Lampa.Activity.push({
            title: item.title,
            component: 'uk_movie',
            url: item.url,
            poster: item.poster || '',
            movie: card || null,
            seasons: seasons || null
        });
    }

    /* ===== Екран 1: Каталог і Пошук ===== */
    function Catalog(object) {
        var self = this;
        var network = new Lampa.Reguest();
        var screen, toolbar, grid, more;
        var params = object.params || { path: '/filmy/' };
        var page = 0, busy = false, dead = false;

        function btn(text, onEnter) {
            return screen.focusable($('<div class="uk__button"></div>').text(text), onEnter);
        }

        function buildToolbar() {
            btn('Пошук', function () {
                var ctrl = Lampa.Controller.enabled().name;
                Lampa.Input.edit({ title: 'Назва фільму або серіалу', value: params.search || '', free: true, nosave: true }, function (v) {
                    Lampa.Controller.toggle(ctrl);
                    v = trim(v);
                    if (v) openCatalog('Пошук: ' + v, { search: v });
                });
            }).appendTo(toolbar);

            btn('Категорії', function () {
                choose('Категорії UAKino', CATEGORIES.map(function (c, i) { return [c.title, i]; }), function (i) {
                    openCatalog(CATEGORIES[i].title, { path: CATEGORIES[i].path });
                });
            }).appendTo(toolbar);

            btn('Діагностика', showDiag).appendTo(toolbar);
        }

        function card(item, groupSeasons) {
            var badge = groupSeasons ? (groupSeasons.length + ' сез.') : (item.quality || '');
            var el = $('<div class="uk__card">' +
                '<div class="uk__poster"><img loading="lazy">' +
                (badge ? '<span>' + escapeHtml(badge) + '</span>' : '') + '</div>' +
                '<div class="uk__name">' + escapeHtml(item.title) + '</div>' +
                '<div class="uk__year">' + escapeHtml(item.year || '') + '</div></div>');
            if (item.poster) el.find('img').attr('src', item.poster);
            return screen.focusable(el, function () {
                if (groupSeasons && groupSeasons.length > 1) {
                    choose(item.title + ' — сезон', groupSeasons.map(function (s, idx) {
                        return ['Сезон ' + s.season + (s.item.year ? ' (' + s.item.year + ')' : ''), idx];
                    }), function (idx) {
                        openMovie(groupSeasons[idx].item, params.movie || null, groupSeasons);
                    });
                } else {
                    openMovie(item, params.movie || null, null);
                }
            });
        }

        function renderCards(items) {
            var groups = {}, list = [];
            items.forEach(function (it) {
                var key = normTitle(it.title);
                if (!it.season || !key) {
                    list.push({ item: it, seasons: null });
                    return;
                }
                if (!groups[key]) {
                    groups[key] = { item: { title: stripSeason(it.title) || it.title, poster: it.poster, year: it.year, url: it.url }, seasons: [] };
                    list.push(groups[key]);
                }
                groups[key].seasons.push({ season: it.season, item: it });
            });
            list.forEach(function (g) {
                if (g.seasons && g.seasons.length > 1) {
                    g.seasons.sort(function (a, b) { return a.season - b.season; });
                    card(g.item, g.seasons).appendTo(grid);
                } else {
                    card(g.seasons ? g.seasons[0].item : g.item, null).appendTo(grid);
                }
            });
        }

        function loadSearch(q, fallbackQ) {
            var domain = getDomain();
            var postUrl = domain + '/index.php?do=search';
            var body = 'do=search&subaction=search&story=' + encodeURIComponent(q);
            var getUrl = domain + '/index.php?do=search&subaction=search&story=' + encodeURIComponent(q);

            function handle(html) {
                if (dead) return;
                busy = false;
                self.activity.loader(false);
                var items = parseSearchCards(html);
                DIAG.last_search = '"' + q + '" → ' + items.length;
                log('SEARCH', DIAG.last_search);
                if (!items.length && fallbackQ && fallbackQ.toLowerCase() !== q.toLowerCase()) {
                    loadSearch(fallbackQ, '');
                    return;
                }
                if (!items.length) screen.message('Нічого не знайдено на UAKino.');
                else renderCards(items);
                screen.refresh();
            }

            reqText(network, { url: postUrl, post: body, referer: domain + '/' }, handle, function () {
                reqText(network, { url: getUrl, referer: domain + '/' }, handle, function () {
                    reqText(network, { url: getUrl, referer: domain + '/', noProxy: true }, handle, function (err) {
                        if (dead) return;
                        busy = false;
                        self.activity.loader(false);
                        DIAG.last_search = 'помилка: ' + err;
                        screen.message('Помилка пошуку: ' + err, reload);
                        screen.refresh();
                    });
                });
            });
        }

        function loadCategory() {
            var domain = getDomain();
            var nextPage = page + 1;
            var path = params.path || '/filmy/';
            var url = domain + path + (nextPage > 1 ? ('page/' + nextPage + '/') : '');
            reqText(network, { url: url, referer: domain + '/' }, function (html) {
                if (dead) return;
                busy = false;
                self.activity.loader(false);
                page = nextPage;
                var items = parseSearchCards(html);
                renderCards(items);
                if (more) more.remove();
                more = (items.length >= 8) ? btn('Показати ще', load).appendTo(screen.body) : null;
                if (!items.length && page === 1) screen.message('У цій категорії порожньо.');
                screen.refresh();
            }, function (err) {
                if (dead) return;
                busy = false;
                self.activity.loader(false);
                screen.message('Не вдалося завантажити каталог: ' + err, load);
                screen.refresh();
            });
        }

        function load() {
            if (busy || dead) return;
            busy = true;
            self.activity.loader(true);
            if (params.search) loadSearch(params.search, params.fallback || '');
            else loadCategory();
        }

        function reload() {
            network.clear();
            busy = false;
            page = 0;
            more = null;
            screen.reset();
            toolbar = $('<div class="uk__toolbar"></div>').appendTo(screen.body);
            grid = $('<div class="uk__grid"></div>').appendTo(screen.body);
            buildToolbar();
            screen.refresh();
            load();
        }

        this.create = function () { screen = new Screen(this); reload(); return this.render(); };
        this.render = function () { return screen.render(); };
        this.start = function () { if (Lampa.Activity.active().activity === this.activity) screen.start(); };
        this.pause = function () {};
        this.stop = function () {};
        this.destroy = function () { dead = true; network.clear(); screen.destroy(); };
    }

    /* ===== Екран 2: Сторінка фільму / серіалу і плеєр ===== */
    function Movie(object) {
        var self = this;
        var network = new Lampa.Reguest();
        var screen, dead = false;
        var curVoice = '';

        function playList(filmTitle, filmUrl, episodes, index) {
            var ctrl = Lampa.Controller.enabled().name;
            var playlist = episodes.map(function (ep) {
                var name = episodes.length > 1 ? (filmTitle + ' — ' + ep.title) : filmTitle;
                var cell = {
                    title: name,
                    timeline: getTimeline(filmUrl, ep)
                };
                cell.url = function (call) {
                    resolveEmbed(network, ep.url, filmUrl, function (st) {
                        markWatched(object.movie, filmUrl, ep);
                        cell.url = st.url;
                        cell.quality = st.quality;
                        cell.subtitles = st.subtitles;
                        call();
                    }, function (err) {
                        cell.url = '';
                        notify(err);
                        call();
                    });
                };
                return cell;
            });

            var first = playlist[index];
            self.activity.loader(true);
            resolveEmbed(network, episodes[index].url, filmUrl, function (st) {
                if (dead) return;
                self.activity.loader(false);
                markWatched(object.movie, filmUrl, episodes[index]);
                first.url = st.url;
                first.quality = st.quality;
                first.subtitles = st.subtitles;
                DIAG.last_player = 'Lampa.Player: ' + st.url.slice(0, 60);
                log('PLAYER', DIAG.last_player);
                Lampa.Player.play(first);
                Lampa.Player.playlist(playlist);
                Lampa.Player.callback(function () { Lampa.Controller.toggle(ctrl); });
            }, function (err) {
                if (dead) return;
                self.activity.loader(false);
                DIAG.last_player = 'помилка: ' + err;
                notify(err);
                Lampa.Modal.open({
                    title: 'Відкрити вебплеєр?',
                    html: $('<div style="padding:1em 0;">' + escapeHtml(err) + '<br><br>' + escapeHtml(episodes[index].url) + '</div>'),
                    buttons: [{
                        name: 'Відкрити iframe',
                        onSelect: function () {
                            Lampa.Modal.close();
                            markWatched(object.movie, filmUrl, episodes[index]);
                            Lampa.Modal.open({
                                title: filmTitle,
                                size: 'full',
                                html: $('<div style="width:100%;height:70vh;background:#000;"><iframe src="' + escapeHtml(episodes[index].url) + '" style="width:100%;height:100%;border:0;" allow="autoplay; fullscreen" allowfullscreen></iframe></div>'),
                                onBack: function () { Lampa.Modal.close(); Lampa.Controller.toggle(ctrl); }
                            });
                        }
                    }]
                });
            });
        }

        function render(pageInfo, sources) {
            screen.reset();
            var voices = [], byVoice = {};
            sources.forEach(function (s) {
                var v = s.voice || 'Основне озвучення';
                if (!byVoice[v]) { byVoice[v] = []; voices.push(v); }
                byVoice[v].push(s);
            });
            var fav = trim(getStore(STORAGE.fav_voice, '')).toLowerCase();
            if (!curVoice || !byVoice[curVoice]) {
                curVoice = voices[0];
                if (fav) {
                    for (var vi = 0; vi < voices.length; vi++) {
                        if (voices[vi].toLowerCase().indexOf(fav) !== -1) { curVoice = voices[vi]; break; }
                    }
                }
            }
            var eps = byVoice[curVoice] || [];

            var info = $('<div class="uk__movie"><img><div class="uk__info"></div></div>');
            var posterUrl = pageInfo.poster || object.poster || '';
            if (posterUrl) info.find('img').attr('src', posterUrl);
            var txt = info.find('.uk__info');
            $('<div class="uk__title"></div>').text(pageInfo.title || object.title).appendTo(txt);
            if (pageInfo.year) $('<div class="uk__row"></div>').text('Рік: ' + pageInfo.year).appendTo(txt);
            $('<div class="uk__row"></div>').text('Озвучення: ' + curVoice + ' (' + eps.length + ')').appendTo(txt);

            var bar = $('<div class="uk__toolbar"></div>').appendTo(txt);
            if (voices.length > 1) {
                screen.focusable($('<div class="uk__button">Озвучення</div>'), function () {
                    choose('Оберіть озвучення', voices.map(function (v) { return [v + ' (' + byVoice[v].length + ')', v, v === curVoice]; }), function (v) {
                        curVoice = v;
                        render(pageInfo, sources);
                    });
                }).appendTo(bar);
            }
            if (object.seasons && object.seasons.length > 1) {
                screen.focusable($('<div class="uk__button">Сезони (' + object.seasons.length + ')</div>'), function () {
                    choose('Оберіть сезон', object.seasons.map(function (s, idx) {
                        return ['Сезон ' + s.season, idx, s.item.url === object.url];
                    }), function (idx) {
                        openMovie(object.seasons[idx].item, object.movie, object.seasons);
                    });
                }).appendTo(bar);
            }
            screen.focusable($('<div class="uk__button">Якість</div>'), function () {
                var q = getStore(STORAGE.quality, '1080');
                choose('Якість відео', [['1080p', '1080', q === '1080'], ['720p', '720', q === '720'], ['480p', '480', q === '480'], ['2160p', '2160', q === '2160']], function (v) {
                    setStore(STORAGE.quality, v);
                    notify('Якість: ' + v + 'p');
                });
            }).appendTo(bar);
            if (eps.length > 1) {
                screen.focusable($('<div class="uk__button">Випадкова</div>'), function () {
                    var idx = Math.floor(Math.random() * eps.length);
                    playList(pageInfo.title || object.title, object.url, eps, idx);
                }).appendTo(bar);
            }

            screen.body.append(info);

            // Сітка серій (компактні кнопки-картки з позначкою перегляду)
            var epGrid = $('<div class="uk__epgrid"></div>').appendTo(screen.body);
            eps.forEach(function (ep, idx) {
                var label = ep.episode ? ('Е' + pad2(ep.episode)) : (ep.title || 'Дивитись');
                var w = isWatched(object.url, ep);
                var btn = $('<div class="uk__ep' + (w ? ' is-watched' : '') + '">' + escapeHtml(label) + (w ? ' ✓' : '') + '</div>');
                screen.focusable(btn, function () {
                    playList(pageInfo.title || object.title, object.url, eps, idx);
                }).appendTo(epGrid);
            });

            // Опис, поділений на блоки для зручного прокручування пультом
            var words = String(pageInfo.description || '').split(' ');
            for (var i = 0; i < words.length && words[0]; i += 55) {
                screen.focusable($('<div class="uk__descr"></div>').text(words.slice(i, i + 55).join(' ')), function () {}).appendTo(screen.body);
            }
            screen.refresh();
        }

        function load() {
            screen.reset();
            self.activity.loader(true);
            reqText(network, { url: object.url, referer: getDomain() + '/' }, function (html) {
                if (dead) return;
                var info = parseFilmPage(html);
                DIAG.last_page = 'OK (news_id=' + (info.news_id || '—') + ', embeds=' + info.embeds.length + ')';
                if (info.news_id && (info.has_ajax || !info.embeds.length)) {
                    var ajaxUrl = getDomain() + '/engine/ajax/playlists.php?news_id=' + encodeURIComponent(info.news_id) + '&xfield=' + encodeURIComponent(info.xfield) + '&time=' + Date.now();
                    reqText(network, { url: ajaxUrl, referer: object.url, isAjax: true }, function (resp) {
                        if (dead) return;
                        self.activity.loader(false);
                        var ajaxHtml = resp;
                        try { var j = JSON.parse(resp); if (j && j.response) ajaxHtml = j.response; } catch (e) {}
                        var list = parsePlaylistsHtml(ajaxHtml);
                        if (!list.length) list = info.embeds;
                        if (!list.length) return screen.message('На сторінці не знайдено відео.');
                        render(info, list);
                    }, function () {
                        if (dead) return;
                        self.activity.loader(false);
                        if (info.embeds.length) render(info, info.embeds);
                        else screen.message('Помилка завантаження списку серій.', load);
                    });
                } else {
                    self.activity.loader(false);
                    if (info.embeds.length) render(info, info.embeds);
                    else screen.message('Плеєр не знайдено на сторінці.');
                }
            }, function (err) {
                if (dead) return;
                self.activity.loader(false);
                DIAG.last_page = 'помилка: ' + err;
                screen.message('Не вдалося завантажити сторінку: ' + err, load);
                screen.refresh();
            });
        }

        this.create = function () { screen = new Screen(this); load(); return this.render(); };
        this.render = function () { return screen.render(); };
        this.start = function () { if (Lampa.Activity.active().activity === this.activity) screen.start(); };
        this.pause = function () {};
        this.stop = function () {};
        this.destroy = function () { dead = true; network.clear(); screen.destroy(); };
    }

    function showDiag() {
        var rows = [
            'Версія: ' + PLUGIN_VERSION,
            'Домен: ' + getDomain(),
            'Проксі: ' + (getProxy() || 'вимкнено'),
            'Транспорт: ' + DIAG.last_transport,
            'Пошук: ' + DIAG.last_search,
            'Сторінка: ' + DIAG.last_page,
            'Плеєр: ' + DIAG.last_player
        ];
        var box = $('<div style="font-size:.9em;line-height:1.5;">' +
            rows.map(function (r) { return '<div>' + escapeHtml(r) + '</div>'; }).join('') +
            '<div style="margin-top:.8em;background:rgba(0,0,0,.35);padding:.5em;border-radius:.4em;font-family:monospace;font-size:.8em;max-height:12em;overflow:auto;">' +
            DIAG.logs.map(escapeHtml).join('<br>') + '</div></div>');
        Lampa.Modal.open({ title: 'UAKino — Діагностика', html: box, size: 'medium', onBack: function () { Lampa.Modal.close(); Lampa.Controller.toggle('content'); } });
    }

    /* ===== Стилі та ініціалізація ===== */
    var CSS = '<style id="uk-v2-css">' +
        '.uk{height:100%}.uk__body{padding:1.2em 1.5em}' +
        '.uk__toolbar,.uk__grid,.uk__epgrid{display:flex;flex-wrap:wrap;gap:.5em}' +
        '.uk__toolbar{margin-bottom:1em}' +
        '.uk__button,.uk__ep{padding:.52em 1.05em;border-radius:.45em;background:rgba(255,255,255,.11);display:inline-flex;align-items:center;cursor:pointer;font-size:.92em}' +
        '.uk__button.focus,.uk__ep.focus,.uk__descr.focus{background:#fff;color:#000}' +
        '.uk__ep.is-watched{background:rgba(46,125,50,.42)}' +
        '.uk__card{width:15.8%;box-sizing:border-box;margin-bottom:.8em}' +
        '.uk__poster{position:relative;padding-bottom:148%;background:#1e242e;border-radius:.55em;overflow:hidden}' +
        '.uk__poster img{position:absolute;width:100%;height:100%;object-fit:cover}' +
        '.uk__poster span{position:absolute;right:.35em;bottom:.35em;background:rgba(0,0,0,.78);color:#fff;padding:.12em .42em;border-radius:.3em;font-size:.76em;font-weight:700}' +
        '.uk__card.focus .uk__poster{box-shadow:0 0 0 .22em #fff}' +
        '.uk__name{margin-top:.45em;max-height:2.6em;overflow:hidden;line-height:1.3;font-size:.92em}' +
        '.uk__year{opacity:.62;font-size:.82em}' +
        '.uk__movie{display:flex;margin-bottom:1.1em;gap:1.4em}' +
        '.uk__movie>img{width:12em;height:18em;object-fit:cover;border-radius:.6em;flex-shrink:0}' +
        '.uk__info{flex:1;min-width:0}.uk__title{font-size:1.7em;font-weight:700;margin-bottom:.4em}' +
        '.uk__row{margin-bottom:.35em;opacity:.85}.uk__info .uk__toolbar{margin-top:.9em}' +
        '.uk__epgrid{margin-bottom:1em}.uk__descr{padding:.55em;border-radius:.4em;line-height:1.48}' +
        '.uk__message{padding:1em 0;width:100%}' +
        '@media(max-width:700px){.uk__card{width:31.5%}.uk__movie{display:block}.uk__movie>img{width:9em;height:13.5em;margin-bottom:.8em}}' +
        '</style>';

    var ICON = '<svg width="24" height="24" viewBox="0 0 36 36" fill="none" style="width:24px;height:24px;flex-shrink:0;"><rect x="3" y="6" width="30" height="24" rx="4" stroke="currentColor" stroke-width="3"/><path d="M15 12l10 6-10 6z" fill="currentColor"/></svg>';

    function init() {
        if (window.uakino_v2_ready) return;
        window.uakino_v2_ready = true;

        Lampa.Component.add('uk_catalog', Catalog);
        Lampa.Component.add('uk_movie', Movie);
        if (!document.getElementById('uk-v2-css')) $('body').append(CSS);

        // Налаштування
        try {
            Lampa.SettingsApi.addComponent({ component: PLUGIN_ID, name: PLUGIN_NAME, icon: ICON });
            Lampa.SettingsApi.addParam({ component: PLUGIN_ID, param: { name: STORAGE.domain, type: 'input', default: DEFAULT_DOMAIN }, field: { name: 'Домен UAKino' } });
            Lampa.SettingsApi.addParam({ component: PLUGIN_ID, param: { name: STORAGE.proxy, type: 'input', default: DEFAULT_PROXY }, field: { name: 'Проксі URL (Cloudflare Worker)' } });
            Lampa.SettingsApi.addParam({ component: PLUGIN_ID, param: { name: STORAGE.fav_voice, type: 'input', default: '' }, field: { name: 'Пріоритетне озвучення', description: 'Наприклад: DniproFilm' } });
            Lampa.SettingsApi.addParam({ component: PLUGIN_ID, param: { name: 'uk_v2_diag', type: 'trigger' }, field: { name: 'Діагностика' }, onChange: showDiag });
        } catch (e) {}

        // Кнопка в головному меню
        var openHome = function () { openCatalog('UAKino', { path: '/filmy/' }); };
        if (Lampa.Menu && Lampa.Menu.addButton) {
            Lampa.Menu.addButton(ICON, PLUGIN_NAME, openHome);
        } else {
            var item = $('<li class="menu__item selector"><div class="menu__ico">' + ICON + '</div><div class="menu__text">' + PLUGIN_NAME + '</div></li>');
            item.on('hover:enter', openHome);
            $('.menu .menu__list').eq(0).append(item);
        }

        // Кнопка в картці фільму / серіалу
        Lampa.Listener.follow('full', function (e) {
            if (e.type !== 'complite') return;
            try {
                var box = e.object.activity.render().find('.full-start-new__buttons, .full-start__buttons').eq(0);
                if (!box.length || box.find('.view--uakino-v2').length) return;
                var b = $('<div class="full-start__button selector view--online view--uakino-v2">' + ICON + '<span>' + PLUGIN_NAME + '</span></div>');
                b.on('hover:enter click', function () {
                    var m = e.data && e.data.movie ? e.data.movie : null;
                    var q = m ? (m.title || m.name || '') : '';
                    var fb = m ? (m.original_title || m.original_name || '') : '';
                    openCatalog('UAKino — ' + q, { search: q, fallback: fb, movie: m });
                });
                box.append(b);
            } catch (err) { log('CARD', err.message, true); }
        });

        log('INIT', 'UAKino v' + PLUGIN_VERSION + ' (нова архітектура) ініціалізовано');
    }

    if (window.appready) init();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') init(); });
})();