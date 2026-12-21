
(function () {
    'use strict';

    var KEY = 'uakino_lampa_353_v3';

    if (window[KEY]) return;
    window[KEY] = true;

    var COMPONENT = 'uakino_screen_v3';
    var SITE = 'https://uakino.best/';
    var BUTTON = 'mmlp-uakino-v3-button';

    function notify(text) {
        if (window.Lampa && Lampa.Noty) {
            Lampa.Noty.show(text);
        }
    }

    function getTitle(movie) {
        movie = movie || {};

        return movie.title ||
            movie.name ||
            movie.original_title ||
            movie.original_name ||
            '';
    }

    function getSearchUrl(movie) {
        return SITE +
            'index.php?do=search&subaction=search&story=' +
            encodeURIComponent(getTitle(movie));
    }

    // Екран UAKino
    function UAKinoScreen(object) {
        var html = $('<div class="uakino-screen-v3" style="width:100%;height:100%;background:#111;"></div>');
        var iframe;

        this.create = function () {
            iframe = $('<iframe style="width:100%;height:100%;border:0;background:#111;" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>');

            iframe.attr('src', object.url || SITE);
            html.append(iframe);

            return html;
        };

        this.render = function () {
            return html;
        };

        this.start = function () {};
        this.pause = function () {};
        this.stop = function () {};

        this.destroy = function () {
            if (iframe) {
                iframe.attr('src', 'about:blank');
                iframe.remove();
            }

            html.remove();
        };
    }

    // Відкриття сторінки
    function openUAKino(url, title) {
        Lampa.Activity.push({
            url: url || SITE,
            title: title || 'UAKino',
            component: COMPONENT,
            page: 1
        });
    }

    // Кнопка в картці фільму
    function addMovieButton(event) {
        if (!event || !event.object || !event.object.activity) return;

        var root = event.object.activity.render();

        if (!root || !root.length) return;
        if (root.find('.' + BUTTON).length) return;

        var movie = event.data && event.data.movie
            ? event.data.movie
            : event.object.movie;

        if (!movie) return;

        var title = getTitle(movie);
        if (!title) return;

        var button = $(
            '<div class="full-start__button selector ' + BUTTON + '">' +
                '<span>UAKino</span>' +
            '</div>'
        );

        button.on('hover:enter', function () {
            openUAKino(getSearchUrl(movie), 'UAKino — ' + title);
        });

        var container = root.find(
            '.full-start-new__buttons, .full-start__buttons'
        ).eq(0);

        if (!container.length) {
            var torrent = root.find('.view--torrent').eq(0);

            if (torrent.length) {
                container = torrent.parent();
            }
        }

        if (container.length) {
            container.append(button);
        }
    }

    // Пункт меню
    function addMenuButton() {
        var menu = $('.menu .menu__list').eq(0);

        if (!menu.length) return;
        if (menu.find('.uakino-menu-v3').length) return;

        var item = $(
            '<li class="menu__item selector uakino-menu-v3">' +
                '<div class="menu__text">UAKino</div>' +
            '</li>'
        );

        item.on('hover:enter', function () {
            openUAKino(SITE, 'UAKino');
        });

        menu.append(item);
    }

    // Ініціалізація
    function init() {
        if (!window.Lampa ||
            !Lampa.Component ||
            !Lampa.Activity ||
            !Lampa.Listener) {
            return;
        }

        if (window.uakino_v3_ready) return;
        window.uakino_v3_ready = true;

        Lampa.Component.add(COMPONENT, UAKinoScreen);

        Lampa.Listener.follow('full', function (event) {
            if (event.type === 'complite') {
                addMovieButton(event);
            }
        });

        addMenuButton();

        console.log('UAKino v3 initialized');
        notify('UAKino v3 підключено');
    }

    // Очікування готовності Lampa
    var attempts = 0;

    var timer = setInterval(function () {
        attempts++;

        if (window.Lampa &&
            Lampa.Component &&
            Lampa.Activity &&
            Lampa.Listener) {

            clearInterval(timer);

            if (window.appready) {
                init();
            } else {
                Lampa.Listener.follow('app', function (event) {
                    if (event.type === 'ready') {
                        init();
                    }
                });
            }
        }

        if (attempts >= 80) {
            clearInterval(timer);
            console.log('UAKino: Lampa initialization timeout');
        }
    }, 250);

})();
