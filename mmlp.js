
(function () {
    'use strict';

    if (window.uakino_lampa_v02) return;
    window.uakino_lampa_v02 = true;

    var COMPONENT = 'uakino_lampa_v02';

    function UAKinoScreen(object) {
        var html = $('<div class="uakino-screen" style="width:100%;height:100%;background:#111;color:white;padding:15px;box-sizing:border-box;">' +
            '<div style="font-size:22px;margin-bottom:20px;">UAKino</div>' +
            '<div style="font-size:16px;margin-bottom:15px;">Каталог UAKino</div>' +
            '<div class="uakino-status">Відкрийте сайт UAKino кнопкою нижче.</div>' +
            '<div class="selector uakino-open" style="padding:18px;margin-top:20px;background:#333;border-radius:8px;">Відкрити UAKino</div>' +
            '<div class="selector uakino-back" style="padding:18px;margin-top:10px;background:#333;border-radius:8px;">Назад</div>' +
            '</div>');

        this.create = function () {
            html.find('.uakino-open').on('hover:enter click', function () {
                window.open('https://uakino.best/ua/', '_blank');
            });

            html.find('.uakino-back').on('hover:enter click', function () {
                Lampa.Activity.backward();
            });

            return this.render();
        };

        this.start = function () {};
        this.stop = function () {};
        this.pause = function () {};

        this.render = function () {
            return html;
        };

        this.destroy = function () {
            html.remove();
        };

        this.empty = function () {};
    }

    function init() {
        if (!window.Lampa || !Lampa.Component ||
            !Lampa.Activity || !Lampa.Menu) {
            console.log('UAKino: Lampa API unavailable');
            return;
        }

        try {
            Lampa.Component.add(COMPONENT, UAKinoScreen);

            var icon = '<svg viewBox="0 0 24 24" width="24" height="24">' +
                '<path fill="currentColor" d="M8 5v14l11-7z"/>' +
                '</svg>';

            Lampa.Menu.addButton(icon, 'UAKino', function () {
                Lampa.Activity.push({
                    url: '',
                    title: 'UAKino',
                    component: COMPONENT,
                    page: 1
                });
            });

            console.log('UAKino v0.2 loaded');

        } catch (e) {
            console.log('UAKino error:', e);
        }
    }

    if (window.appready) {
        init();
    } else if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') init();
        });
    }

})();