
(function () {
    'use strict';

    var KEY = 'mmlp_uakino_full_v41';
    if (window[KEY]) return;
    window[KEY] = true;

    var SITE = 'https://uakino.best/ua/';
    var BUTTON = 'mmlp-uakino-button-v41';

    function notify(text) {
        if (window.Lampa && Lampa.Noty) {
            Lampa.Noty.show(text);
        }
    }

    function getMovie(data) {
        if (!data) return {};
        return data.movie || data.card || data;
    }

    function getTitle(movie) {
        return movie.title ||
            movie.name ||
            movie.original_title ||
            movie.original_name ||
            '';
    }

    function openSearch(movie) {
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
            component: 'mmlp_uakino_web_v41',
            page: 1
        });
    }

    function addButton(e) {
        if (!e) return;

        notify('UAKino: подія full — ' + e.type);

        if (e.type !== 'complite') return;
        if (!e.object || !e.object.activity) return;

        var root = e.object.activity.render();

        if (!root || !root.length) {
            notify('UAKino: картку не знайдено');
            return;
        }

        if (root.find('.' + BUTTON).length) return;

        var movie = getMovie(e.data);

        var btn = $('<div class="full-start__button selector ' +
            BUTTON + '"><span>UAKino</span></div>');

        btn.on('hover:enter', function () {
            openSearch(movie);
        });

        var box = root.find(
            '.full-start-new__buttons, .full-start__buttons'
        ).first();

        if (!box.length) {
            box = root.find('.full-start-new__body').first();
        }

        if (!box.length) {
            box = root;
        }

        box.append(btn);
        notify('UAKino: кнопку додано');
    }

    function init() {
        if (!window.Lampa ||
            !Lampa.Listener ||
            !Lampa.Activity) {
            return;
        }

        Lampa.Listener.follow('full', function (e) {
            try {
                addButton(e);
            } catch (error) {
                console.log('UAKino error:', error);
                notify('UAKino: помилка — ' + error.message);
            }
        });

        notify('UAKino v4.1 підключено');
    }

    if (window.appready) {
        init();
    } else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') init();
        });
    }
})();
