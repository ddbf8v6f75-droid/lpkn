
(function () {
    'use strict';

    var KEY = 'mmlp_uakino_v3';
    if (window[KEY]) return;
    window[KEY] = true;

    var COMPONENT = 'mmlp_uakino_page';

    function Page(object) {
        var html = $('<div class="mmlp-uakino-page" style="width:100%;height:100%;background:#111;"></div>');
        var frame = $('<iframe style="width:100%;height:100%;border:0;" allow="autoplay; fullscreen" allowfullscreen></iframe>');

        this.create = function () {
            frame.attr('src', object.url);
            html.append(frame);
            return html;
        };

        this.render = function () {
            return html;
        };

        this.start = function () {};
        this.stop = function () {};

        this.destroy = function () {
            frame.attr('src', 'about:blank');
            html.remove();
        };
    }

    function openPage(movie) {
        var title = movie.title || movie.name ||
            movie.original_title || movie.original_name || '';

        if (!title) {
            Lampa.Noty.show('Не вдалося визначити назву фільму');
            return;
        }

        var url = 'https://uakino.best/ua/?do=search&subaction=search&story=' +
            encodeURIComponent(title);

        Lampa.Activity.push({
            url: url,
            title: 'UAKino — ' + title,
            component: COMPONENT,
            page: 1,
            movie: movie
        });
    }

    function addButton(e) {
        if (!e || e.type !== 'complite') return;
        if (!e.object || !e.object.activity) return;

        var root = e.object.activity.render();
        if (!root || !root.length) return;

        if (root.find('.mmlp-uakino-v3-button').length) return;

        var movie = e.data && e.data.movie
            ? e.data.movie
            : {};

        var button = $('<div class="full-start__button selector mmlp-uakino-v3-button"><span>UAKino</span></div>');

        button.on('hover:enter', function () {
            openPage(movie);
        });

        var box = root.find('.full-start-new__buttons, .full-start__buttons').eq(0);

        if (!box.length) {
            var torrent = root.find('.view--torrent').first();
            if (torrent.length) box = torrent.parent();
        }

        if (box.length) {
            box.append(button);
        }
    }

    function init() {
        if (!Lampa.Component.get(COMPONENT)) {
            Lampa.Component.add(COMPONENT, Page);
        }

        Lampa.Listener.follow('full', function (e) {
            try {
                addButton(e);
            } catch (error) {
                console.log('UAKino:', error);
            }
        });

        Lampa.Noty.show('UAKino v3 підключено');
    }

    if (window.appready) {
        init();
    } else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') init();
        });
    }
})();
