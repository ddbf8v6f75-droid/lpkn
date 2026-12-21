
(function () {
    'use strict';

    var KEY = 'mmlp_uakino_v5';
    if (window[KEY]) return;
    window[KEY] = true;

    var SITE = 'https://uakino.best/ua/';
    var COMPONENT = 'mmlp_uakino_browser';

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

    function Browser(object) {
        var self = this;
        var html = $('<div class="mmlp-uakino-browser" style="width:100%;height:100%;background:#111;"></div>');
        var frame;

        this.create = function () {
            frame = $('<iframe style="width:100%;height:100%;border:0;background:#111;" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>');

            frame.attr('src', object.url || SITE);
            html.append(frame);

            return html;
        };

        this.render = function () {
            return html;
        };

        this.start = function () {};
        this.stop = function () {};

        this.destroy = function () {
            if (frame) {
                frame.attr('src', 'about:blank');
                frame.remove();
            }

            html.remove();
        };
    }

    function openMovie(movie) {
        var title = getTitle(movie);

        if (!title) {
            notify('UAKino: назву фільму не знайдено');
            return;
        }

        var url = SITE +
            '?do=search&subaction=search&story=' +
            encodeURIComponent(title);

        Lampa.Activity.push({
            url: url,
            title: 'UAKino — ' + title,
            component: COMPONENT,
            movie: movie,
            page: 1
        });
    }

    function init() {
        if (!window.Lampa ||
            !Lampa.Component ||
            !Lampa.Activity ||
            !Lampa.Manifest) {
            notify('UAKino: API Lampa недоступний');
            return;
        }

        Lampa.Component.add(COMPONENT, Browser);

        Lampa.Manifest.plugins = {
            type: 'video',
            name: 'UAKino',
            version: '5.0.0',
            description: 'Пошук і перегляд фільмів UAKino',
            component: COMPONENT,

            onContextMenu: function (movie) {
                return {
                    title: 'Відкрити на UAKino'
                };
            },

            onContextLauch: function (movie) {
                openMovie(movie);
            }
        };

        // Додаткова кнопка в основному меню
        var menu = $('.menu .menu__list').eq(0);

        if (menu.length && !menu.find('.mmlp-uakino-menu').length) {
            var item = $(
                '<li class="menu__item selector mmlp-uakino-menu">' +
                '<div class="menu__text">UAKino</div></li>'
            );

            item.on('hover:enter', function () {
                Lampa.Activity.push({
                    url: SITE,
                    title: 'UAKino',
                    component: COMPONENT,
                    page: 1
                });
            });

            menu.append(item);
        }

        notify('UAKino v5.0 підключено');
    }

    if (window.appready) {
        init();
    } else if (window.Lampa &&
               Lampa.Listener &&
               Lampa.Listener.follow) {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') init();
        });
    } else {
        var attempts = 0;

        var timer = setInterval(function () {
            attempts++;

            if (window.appready && window.Lampa) {
                clearInterval(timer);
                init();
            }

            if (attempts > 40) {
                clearInterval(timer);
            }
        }, 250);
    }
})();
