
(function () {
    'use strict';

    var KEY = 'mmlp_uakino_button_v2';
    if (window[KEY]) return;
    window[KEY] = true;

    var SITE = 'https://uakino.best/ua/';

    function addButton(e) {
        if (!e || e.type !== 'complite') return;
        if (!e.object || !e.object.activity) return;

        var root = e.object.activity.render();
        if (!root || !root.length) return;

        if (root.find('.mmlp-uakino-watch').length) return;

        var movie = e.data && e.data.movie
            ? e.data.movie
            : {};

        var btn = $(
            '<div class="full-start__button selector mmlp-uakino-watch">' +
            '<span>Дивитися UAKino</span>' +
            '</div>'
        );

        btn.on('hover:enter', function () {
            var title = movie.title ||
                movie.name ||
                movie.original_title ||
                movie.original_name || '';

            if (!title) {
                Lampa.Noty.show('Назву фільму не знайдено');
                return;
            }

            var url = SITE +
                '?do=search&subaction=search&story=' +
                encodeURIComponent(title);

            Lampa.Platform.openURL(url);
        });

        var box = root.find(
            '.full-start-new__buttons, .full-start__buttons'
        ).eq(0);

        if (!box.length) {
            box = root.find('.full-start-new__body').eq(0);
        }

        if (!box.length) {
            box = root;
        }

        box.append(btn);
    }

    function init() {
        if (!window.Lampa || !Lampa.Listener) return;

        Lampa.Listener.follow('full', function (e) {
            try {
                addButton(e);
            } catch (error) {
                console.log('UAKino error:', error);
            }
        });

        Lampa.Noty.show('UAKino: кнопка активована');
    }

    if (window.appready) {
        init();
    } else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') init();
        });
    }
})();
