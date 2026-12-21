
(function () {
    'use strict';

    var KEY = 'mmlp_uakino_native';
    if (window[KEY]) return;
    window[KEY] = true;

    var BASE = 'https://uakino.me/';
    var PROXY = 'https://uakino.ofreshofresh.workers.dev/proxy?url=';

    var current = null;
    var overlay = null;

    function request(url, callback) {
        var net = new Lampa.Reguest();

        net.timeout(20000);
        net.silent();

        net.get(
            PROXY + encodeURIComponent(url),
            function (data) {
                callback(null, String(data || ''));
            },
            function () {
                callback('Помилка завантаження', '');
            }
        );
    }

    function clean(text) {
        var el = document.createElement('textarea');
        el.innerHTML = text || '';
        return (el.value || '')
            .replace(/<[^>]*>/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function absolute(url, base) {
        try {
            return new URL(url, base || BASE).href;
        } catch (e) {
            return '';
        }
    }

    function getTitle(object) {
        return object.title ||
            object.name ||
            object.original_title ||
            object.original_name ||
            '';
    }

    function getYear(object) {
        var date = object.release_date ||
            object.first_air_date || '';

        return date ? date.substring(0, 4) : '';
    }

    function show(message) {
        if (!overlay) return;

        var content = overlay.querySelector('.mmlp-content');

        content.innerHTML =
            '<div class="mmlp-message">' +
            escapeHtml(message) +
            '</div>';
    }

    function escapeHtml(text) {
        return String(text || '').replace(/[&<>"']/g, function (c) {
            return {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            }[c];
        });
    }

    function createOverlay(object) {
        closeOverlay();

        current = object;

        overlay = document.createElement('div');

        overlay.className = 'mmlp-overlay';

        overlay.innerHTML =
            '<div class="mmlp-window">' +
                '<div class="mmlp-header">' +
                    '<div class="mmlp-heading">UAKino</div>' +
                    '<div class="mmlp-close">✕</div>' +
                '</div>' +
                '<div class="mmlp-content">' +
                    '<div class="mmlp-message">Пошук...</div>' +
                '</div>' +
            '</div>';

        var style = document.createElement('style');

        style.innerHTML =
            '.mmlp-overlay{' +
                'position:fixed;z-index:999999;inset:0;' +
                'background:rgba(0,0,0,.94);' +
                'display:flex;align-items:center;' +
                'justify-content:center;padding:20px;' +
                'font-family:Arial,sans-serif;color:#fff;' +
            '}' +
            '.mmlp-window{' +
                'width:100%;max-width:750px;max-height:85vh;' +
                'background:#202020;border-radius:12px;' +
                'overflow:hidden;display:flex;flex-direction:column;' +
            '}' +
            '.mmlp-header{' +
                'display:flex;justify-content:space-between;' +
                'align-items:center;padding:18px;' +
                'background:#303030;font-size:20px;' +
            '}' +
            '.mmlp-close{padding:5px 12px;cursor:pointer}' +
            '.mmlp-content{overflow:auto;padding:15px}' +
            '.mmlp-message{padding:25px;text-align:center}' +
            '.mmlp-item{' +
                'padding:16px;margin-bottom:10px;' +
                'background:#353535;border-radius:7px;' +
                'cursor:pointer;font-size:17px;' +
            '}' +
            '.mmlp-item:active{background:#555}' +
            '.mmlp-sub{font-size:13px;color:#aaa;margin-top:6px}';

        document.head.appendChild(style);
        overlay._style = style;

        document.body.appendChild(overlay);

        overlay.querySelector('.mmlp-close')
            .onclick = closeOverlay;

        overlay.addEventListener('click', function (e) {
            if (e.target === overlay) closeOverlay();
        });
    }

    function closeOverlay() {
        if (overlay) {
            if (overlay._style) overlay._style.remove();
            overlay.remove();
            overlay = null;
        }
    }

    function renderResults(items) {
        if (!overlay) return;

        var content = overlay.querySelector('.mmlp-content');

        if (!items.length) {
            show('Нічого не знайдено');
            return;
        }

        content.innerHTML = '';

        items.forEach(function (item) {
            var el = document.createElement('div');

            el.className = 'mmlp-item';

            el.innerHTML =
                '<div>' + escapeHtml(item.title) + '</div>' +
                '<div class="mmlp-sub">' +
                    escapeHtml(item.url) +
                '</div>';

            el.onclick = function () {
                loadFilm(item.url);
            };

            content.appendChild(el);
        });
    }

    function parseResults(html, base) {
        var doc = new DOMParser().parseFromString(
            html,
            'text/html'
        );

        var links = doc.querySelectorAll(
            '.shortstory__title a,' +
            '.movie-title a,' +
            '.shortstory a,' +
            '.th-item a,' +
            'a[href]'
        );

        var items = [];
        var seen = {};

        Array.prototype.forEach.call(links, function (a) {
            var href = absolute(a.getAttribute('href'), base);
            var title = clean(a.textContent);

            if (!href || !title) return;
            if (href.indexOf('javascript:') === 0) return;
            if (href.indexOf('mailto:') === 0) return;

            if (
                href.indexOf('uakino') === -1 &&
                href.indexOf('ofreshofresh') === -1
            ) return;

            if (href === base || href.indexOf('/category/') !== -1) {
                return;
            }

            if (seen[href]) return;

            seen[href] = true;

            items.push({
                title: title,
                url: href
            });
        });

        return items.slice(0, 30);
    }

    function searchFilm(object) {
        var title = getTitle(object);
        var year = getYear(object);

        if (!title) {
            show('Не вдалося визначити назву фільму');
            return;
        }

        show('Шукаю: ' + title);

        var query = title + (year ? ' ' + year : '');

        var url = BASE +
            'index.php?do=search&subaction=search&story=' +
            encodeURIComponent(query);

        request(url, function (error, html) {
            if (error) {
                show(error);
                return;
            }

            var results = parseResults(html, url);

            if (!results.length && year) {
                var secondUrl = BASE +
                    'index.php?do=search&subaction=search&story=' +
                    encodeURIComponent(title);

                request(secondUrl, function (err, secondHtml) {
                    if (err) {
                        show(err);
                        return;
                    }

                    renderResults(parseResults(secondHtml, secondUrl));
                });

                return;
            }

            renderResults(results);
        });
    }

    function extractVideo(html, pageUrl) {
        var urls = [];
        var patterns = [
            /https?:\\?\/\\?\/[^"'<>\\\s]+?\.m3u8[^"'<>\\\s]*/gi,
            /https?:\\?\/\\?\/[^"'<>\\\s]+?\.mp4[^"'<>\\\s]*/gi,
            /file\s*:\s*["']([^"']+)["']/gi,
            /source\s*:\s*["']([^"']+)["']/gi
        ];

        patterns.forEach(function (pattern) {
            var match;

            while ((match = pattern.exec(html)) !== null) {
                var value = match[1] || match[0];

                value = value
                    .replace(/\\\//g, '/')
                    .replace(/&amp;/g, '&');

                if (value.indexOf('http') === 0) {
                    urls.push(value);
                }
            }
        });

        var doc = new DOMParser().parseFromString(
            html,
            'text/html'
        );

        var sources = doc.querySelectorAll(
            'video source, video[src], source[src]'
        );

        Array.prototype.forEach.call(sources, function (el) {
            var src = el.getAttribute('src');

            if (src) urls.push(absolute(src, pageUrl));
        });

        return urls.filter(function (url, index) {
            return urls.indexOf(url) === index &&
                /\.(m3u8|mp4)(\?|$)/i.test(url);
        });
    }

    function extractFrames(html, pageUrl) {
        var doc = new DOMParser().parseFromString(
            html,
            'text/html'
        );

        var frames = doc.querySelectorAll(
            'iframe[src], embed[src]'
        );

        var result = [];

        Array.prototype.forEach.call(frames, function (el) {
            var src = el.getAttribute('src');

            if (!src) return;

            var url = absolute(src, pageUrl);

            if (url && result.indexOf(url) === -1) {
                result.push(url);
            }
        });

        return result;
    }

    function play(url, title) {
        closeOverlay();

        try {
            Lampa.Player.play({
                title: title || 'UAKino',
                url: url
            });
        } catch (e) {
            createOverlay(current);
            show('Не вдалося запустити відео: ' + e.message);
        }
    }

    function loadFilm(url) {
        show('Завантажую сторінку фільму...');

        request(url, function (error, html) {
            if (error) {
                show(error);
                return;
            }

            var videos = extractVideo(html, url);

            if (videos.length) {
                renderVideos(videos);
                return;
            }

            var frames = extractFrames(html, url);

            if (!frames.length) {
                show(
                    'На сторінці не знайдено відкритого відеопотоку. ' +
                    'Можливо, потрібен окремий парсер плеєра.'
                );
                return;
            }

            loadFrame(frames[0], url);
        });
    }

    function loadFrame(frameUrl, pageUrl) {
        show('Перевіряю відеоплеєр...');

        request(frameUrl, function (error, html) {
            if (error) {
                show('Не вдалося отримати сторінку плеєра');
                return;
            }

            var videos = extractVideo(html, frameUrl);

            if (videos.length) {
                renderVideos(videos);
                return;
            }

            show(
                'Плеєр не надав прямого посилання на відео. ' +
                'Автоматичне відтворення цього джерела поки недоступне.'
            );
        });
    }

    function renderVideos(videos) {
        if (!overlay) return;

        var content = overlay.querySelector('.mmlp-content');

        content.innerHTML = '';

        videos.forEach(function (url, index) {
            var el = document.createElement('div');

            el.className = 'mmlp-item';

            el.innerHTML =
                '<div>Відеопотік ' + (index + 1) + '</div>' +
                '<div class="mmlp-sub">' +
                    escapeHtml(url.substring(0, 110)) +
                '</div>';

            el.onclick = function () {
                play(url, getTitle(current));
            };

            content.appendChild(el);
        });
    }

    function addButton(event) {
        if (!event || event.type !== 'complite') return;

        var object = event.object;
        if (!object || !object.activity) return;

        var activity = object.activity;

        if (!activity.render) return;

        var element = activity.render();
        if (!element || element.querySelector('.mmlp-watch')) return;

        var buttons = element.querySelector(
            '.full-start__buttons'
        );

        if (!buttons) return;

        var button = document.createElement('div');

        button.className =
            'full-start__button selector mmlp-watch';

        button.innerHTML =
            '<span>Дивитися UAKino</span>';

        button.onclick = function () {
            createOverlay(object.movie || object);

            searchFilm(object.movie || object);
        };

        buttons.appendChild(button);
    }

    function init() {
        if (!window.Lampa || !Lampa.Listener) return;

        Lampa.Listener.follow('full', addButton);
    }

    if (window.Lampa) {
        init();
    } else {
        document.addEventListener('lampa_ready', init);
    }

})();
