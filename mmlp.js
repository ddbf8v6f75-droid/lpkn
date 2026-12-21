
(function () {
    'use strict';

    var KEY = 'mmlp_uakino_debug_4';
    if (window[KEY]) return;
    window[KEY] = true;

    function addButton(e) {
        if (!e || e.type !== 'complite') return;

        var root = e.object &&
                   e.object.activity &&
                   e.object.activity.render();

        if (!root || !root.length) {
            console.log('UAKino: root not found');
            return;
        }

        if (root.find('.mmlp-uakino-final').length) return;

        var movie = e.data && e.data.movie || {};

        var btn = $('<div class="full-start__button selector mmlp-uakino-final"><span>UAKino</span></div>');

        btn.on('hover:enter', function () {
            var title = movie.title ||
                        movie.name ||
                        movie.original_title ||
                        movie.original_name || '';

            if (!title) {
                Lampa.Noty.show('Не знайдено назву фільму');
                return;
            }

            var url = 'https://uakino.best/ua/?do=search&subaction=search&story=' +
                encodeURIComponent(title);

            Lampa.Activity.push({
                url: url,
                title: 'UAKino',
                component: 'mmlp_uakino_web'
            });
        });

        var box = root.find('.full-start-new__buttons').first();

        if (!box.length) {
            box = root.find('.full-start__buttons').first();
        }

        if (!box.length) {
            box = root.find('.view--torrent').parent();
        }

        if (box.length) {
            box.append(btn);
            console.log('UAKino: button added');
        } else {
            console.log('UAKino: button container missing');
            Lampa.Noty.show('UAKino: не знайдено місце для кнопки');
        }
    }

    function init() {
        Lampa.Listener.follow('full', function (e) {
            try {
                addButton(e);
            } catch (err) {
                console.log('UAKino error:', err);
                Lampa.Noty.show('UAKino: помилка додавання кнопки');
            }
        });

        Lampa.Noty.show('UAKino: діагностика активна');
    }

    if (window.appready) {
        init();
    } else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') init();
        });
    }
})();
