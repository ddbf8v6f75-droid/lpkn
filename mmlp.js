
(function () {
    'use strict';

    var KEY = 'uakino_plugin_v2';
    if (window[KEY]) return;
    window[KEY] = true;

    var COMPONENT = 'uakino_screen';
    var SITE = 'https://uakino.best/';
    var BUTTON_CLASS = 'mmlp-uakino-button';

    function notify(message) {
        if (window.Lampa && Lampa.Noty) {
            Lampa.Noty.show(message);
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

    function searchUrl(movie) {
        var title = getTitle(movie);
        return SITE + 'index.php?do=search&subaction=search&story=' +
            encodeURIComponent(title);
    }

    function UAKinoScreen(object) {
        var self = this;
        var url = object.url || SITE;

        var html = $(
            '<div class="mmlp-uakino-screen" ' +
            'style="width:100%;height:100%;background:#111;">' +
            '<iframe style="width:100%;height:100%;border:0;background:#111;" ' +
            'allow="autoplay; fullscreen; encrypted-media; picture-in-picture" ' +
            'allowfullscreen></iframe></div>'
        );

        this.create = function () {
            html.find('iframe').attr('src', url);
            return html;
        };

        this.render = function () {
            return html;
        };

        this.start = function () {};
        this.pause = function () {};
        this.stop = function () {};

        this.destroy = function () {
            html.find('iframe').attr('src', 'about:blank');
            html.remove();
        };
    }

    function openUAKino(url, title) {
        Lampa.Activity.push({
            url: url || SITE,
            title: title || 'UAKino',
            component: COMPONENT,
            page: 1
        });
    }

    function addMovieButton(event) {
        if (!event || !event.object || !event.object.activity) return;

        var root = event.object.activity.render();
        if (!root || !root.length) return;

        if (root.find('.' + BUTTON_CLASS).length) return;

        var movie = event.data && event.data.movie
            ? event.data.movie
            : event.object.movie;

        if (!movie) return;

        var title = getTitle(movie);
        if (!title) return;

        var button = $(
            '<div class="full-start__button selector ' +
            BUTTON_CLASS + '">' +
            '<span>UAKino</span></div>'
        );

        button.on('hover:enter', function () {
            openUAKino(searchUrl(movie), 'UAKino — ' + title);
        });

        button.on('click', function () {
            openUAKino(searchUrl(movie), 'UAKino — ' + title);
        });

        var container = root.find(
            '.full-start-new__buttons, .full-start__buttons'
        ).eq(0);

        if (!container.length) {
            var torrent = root.find('.view--torrent').eq(0);
            if (torrent.length) container = torrent.parent();
        }

        if (container.length) {
            container.append(button);
        }
    }

    function init() {
        if (!window.Lampa ||
            !Lampa.Component ||
            !Lampa.Activity ||
            !Lampa.Listener) {
            console.log('UAKino: Lampa API unavailable');
            return;
        }

        if (window.uakino_v2_initialized) return;
        window.uakino_v2_initialized = true;

        Lampa.Component.add(COMPONENT, UAKinoScreen);

        if (Lampa.Menu && Lampa.Menu.addButton) {
            var icon =
                '<svg xmlns="http://www.w3.org/2000/svg" ' +
                'viewBox="0 0 24 24" width="24" height="24">' +
                '<path fill="currentColor" d="M8 5v14l11-7z"/>' +
                '</svg>';

            Lampa.Menu.addButton(icon, 'UAKino', function () {
                openUAKino(SITE, 'UAKino');
            });
        }

        Lampa.Listener.follow('full', function (event) {
            if (event.type === 'complite') {
                addMovieButton(event);
            }
        });

        console.log('UAKino v2 initialized');
        notify('UAKino: плагін оновлено');
    }

    if (window.appready) {
        init();
    } else {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') init();
        });
    }
})();
