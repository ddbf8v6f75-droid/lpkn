
(function () {
    'use strict';

    var COMPONENT = 'uakino_screen';
    var SITE = 'https://uakino.best/ua/';

    function Screen() {
        var html = $('<div class="uakino-screen" style="width:100%;height:100%;background:#111;">' +
            '<iframe src="' + SITE + '" ' +
            'allow="autoplay; fullscreen; picture-in-picture" ' +
            'allowfullscreen ' +
            'style="width:100%;height:100%;border:0;">' +
            '</iframe></div>');

        this.create = function () {
            return this.render();
        };

        this.start = function () {};
        this.stop = function () {};
        this.pause = function () {};

        this.render = function () {
            return html;
        };

        this.destroy = function () {
            html.find('iframe').attr('src', 'about:blank');
            html.remove();
        };
    }

    function init() {
        if (window.uakino_initialized) return;

        if (!window.Lampa || !Lampa.Component ||
            !Lampa.Activity || !window.$) {
            return false;
        }

        var menu = $('.menu .menu__list').eq(0);

        if (!menu.length) return false;

        try {
            Lampa.Component.add(COMPONENT, Screen);

            var button = $(
                '<li class="menu__item selector uakino-menu-item">' +
                '<div class="menu__ico">' +
                '<svg viewBox="0 0 24 24" width="24" height="24">' +
                '<path fill="currentColor" d="M8 5v14l11-7z"/>' +
                '</svg></div>' +
                '<div class="menu__text">UAKino</div>' +
                '</li>'
            );

            button.on('hover:enter click', function () {
                Lampa.Activity.push({
                    url: '',
                    title: 'UAKino',
                    component: COMPONENT,
                    page: 1
                });
            });

            menu.append(button);

            window.uakino_initialized = true;

            console.log('UAKino: successfully loaded');

            return true;

        } catch (error) {
            console.error('UAKino plugin error:', error);
            return false;
        }
    }

    function wait() {
        if (init()) return;

        if (window.Lampa && Lampa.Listener) {
            Lampa.Listener.follow('app', function (event) {
                if (event.type === 'ready') {
                    init();
                }
            });
        }

        setTimeout(function () {
            if (!window.uakino_initialized) wait();
        }, 1000);
    }

    wait();

})();
