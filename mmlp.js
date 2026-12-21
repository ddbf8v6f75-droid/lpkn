
(function () {
    'use strict';

    if (window.mmlp_uakino_button_test) return;
    window.mmlp_uakino_button_test = true;

    function addButton(e) {
        if (e.type !== 'complite') return;
        if (!e.object || !e.object.activity) return;

        var root = e.object.activity.render();
        if (!root || !root.length) return;

        if (root.find('.mmlp-uakino-btn').length) return;

        var movie = e.data && e.data.movie
            ? e.data.movie
            : {};

        var btn = $(
            '<div class="full-start__button selector mmlp-uakino-btn">' +
            '<span>Смотреть UAKino</span>' +
            '</div>'
        );

        btn.on('hover:enter', function () {
            var title = movie.title ||
                movie.name ||
                movie.original_title ||
                movie.original_name || '';

            if (!title) {
                Lampa.Noty.show('Не удалось определить фильм');
                return;
            }

            var url = 'https://uakino.best/ua/?do=search&subaction=search&story=' +
                encodeURIComponent(title);

            Lampa.Platform.openURL(url);
        });

        var box = root.find(
            '.full-start-new__buttons, .full-start__buttons'
        ).eq(0);

        if (box.length) {
            box.append(btn);
        }
        else {
            Lampa.Noty.show('UAKino: блок кнопок не найден');
        }
    }

    function init() {
        Lampa.Listener.follow('full', addButton);
        Lampa.Noty.show('UAKino: кнопка активирована');
    }

    if (window.appready) init();
    else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') init();
        });
    }
})();
