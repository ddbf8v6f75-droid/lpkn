
(function () {
    'use strict';

    var KEY = 'mmlp_uakino_native_20';
    if (window[KEY]) return;
    window[KEY] = true;

    var SITE = 'https://uakino.best';
    var COMPONENT = 'mmlp_uakino_screen';

    function notify(message) {
        if (Lampa.Noty) Lampa.Noty.show(message);
    }

    function getTitle(movie) {
        return movie.title ||
            movie.name ||
            movie.original_title ||
            movie.original_name ||
            '';
    }

    function getSearchUrl(title) {
        return SITE + '/?do=search&subaction=search&story=' +
            encodeURIComponent(title);
    }

    function UakinoScreen(object) {
        var self = this;
        var url = object.url || SITE;
        var title = object.title || 'UAKino';
        var frame;
        var root;

        this.create = function () {
            root = $('<div class="mmlp-uakino-screen" style="' +
                'width:100%;height:100%;position:relative;' +
                'background:#111;overflow:hidden;"></div>');

            frame = $('<iframe style="' +
                'width:100%;height:100%;border:0;' +
                'background:#111;" ' +
                'allow="autoplay; fullscreen; encrypted-media; picture-in-picture" ' +
                'allowfullscreen></iframe>');

            frame.attr('src', url);
            root.append(frame);

            return root;
        };

        this.start = function () {};

        this.stop = function () {};

        this.render = function () {
            return root;
        };

        this.destroy = function () {
            if (frame) {
                frame.attr('src', 'about:blank');
                frame.remove();
            }
            if (root) root.remove();
        };
    }

    function openUakino(url, title) {
        Lampa.Activity.push({
            url: url,
            title: title || 'UAKino',
            component: COMPONENT,
            page: 1
        });
    }

    function init() {
        if (!Lampa.Component ||
            !Lampa.Activity ||
            !Lampa.Manifest) {
            notify('UAKino: API Lampa недоступний');
            return;
        }

        if (!Lampa.Component.get(COMPONENT)) {
            Lampa.Component.add(COMPONENT, UakinoScreen);
        }

        Lampa.Manifest.plugins = {
            type: 'video',
            version: '2.0.0',

            onContextMenu: function (movie) {
                return {
                    title: 'Знайти на UAKino'
                };
            },

            onContextLauch: function (movie) {
                var title = getTitle(movie);

                if (!title) {
                    notify('UAKino: назву не знайдено');
                    return;
                }

                openUakino(
                    getSearchUrl(title),
                    'UAKino — ' + title
                );
            }
        };

        notify('UAKino Native 2.0 підключено');
    }

    if (window.appready) {
        init();
    } else {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') init();
        });
    }
})();
