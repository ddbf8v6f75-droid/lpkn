
(function () {
    'use strict';

    if (window.uakino_plugin_ready) return;
    window.uakino_plugin_ready = true;

    var COMPONENT = 'uakino_screen';
    var URL = 'https://uakino.best/ua/';
    var initialized = false;
    var attempts = 0;

    var icon = '<svg viewBox="0 0 24 24" width="24" height="24">' +
        '<path fill="currentColor" d="M8 5v14l11-7z"/>' +
        '</svg>';

    function UAKinoScreen() {
        var html = $('<div class="uakino-screen" ' +
            'style="width:100%;height:100%;background:#111;">' +
            '<iframe src="' + URL + '" ' +
            'allow="autoplay; fullscreen; picture-in-picture" ' +
            'allowfullscreen ' +
            'style="width:100%;height:100%;border:0;">' +
            '</iframe></div>');

        this.create = function () {
            return this.render();
        };

        this.start = function () {};

        this.render = function () {
            return html;
        };

        this.pause = function () {};
        this.stop = function () {};

        this.destroy = function () {
            html.find('iframe').attr('src', 'about:blank');
            html.remove();
        };
    }

    function init() {
        if (initialized) return;

        if (!window.Lampa ||
            !Lampa.Menu ||
            !Lampa.Component ||
            !Lampa.Activity) {
            return;
        }

        try {
            if (!Lampa.Component.get ||
                !Lampa.Component.get(COMPONENT)) {
                Lampa.Component.add(COMPONENT, UAKinoScreen);
            }

            Lampa.Menu.addButton(
                icon,
                'UAKino',
                function () {
                    Lampa.Activity.push({
                        url: '',
                        title: 'UAKino',
                        component: COMPONENT,
                        page: 1
                    });
                }
            );

            initialized = true;
            console.log('UAKino: plugin initialized');

        } catch (error) {
            console.error('UAKino error:', error);
        }
    }

    function waitForLampa() {
        if (initialized) return;

        attempts++;

        if (window.Lampa && window.appready) {
            init();
        }

        if (!initialized && attempts < 40) {
            setTimeout(waitForLampa, 500);
        }
    }

    waitForLampa();

    if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') {
                init();
            }
        });
    }

})();
