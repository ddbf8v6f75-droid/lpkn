
(function () {
    'use strict';

    if (window.uakino_plugin_ready) return;
    window.uakino_plugin_ready = true;

    var COMPONENT = 'uakino_screen';
    var URL = 'https://uakino.best/ua/';

    function UAKinoScreen() {
        var html = $('<div style="width:100%;height:100%;background:#111;">' +
            '<iframe src="' + URL + '" ' +
            'allow="autoplay; fullscreen; picture-in-picture" ' +
            'allowfullscreen ' +
            'style="width:100%;height:100%;border:0;">' +
            '</iframe></div>');

        this.create = function () {};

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
        if (!window.Lampa || !Lampa.Menu ||
            !Lampa.Component) {
            console.log('UAKino: Lampa API unavailable');
            return;
        }

        Lampa.Component.add(COMPONENT, UAKinoScreen);

        var icon = '<svg xmlns="http://www.w3.org/2000/svg" ' +
            'viewBox="0 0 24 24" width="24" height="24">' +
            '<path fill="currentColor" d="M8 5v14l11-7z"/>' +
            '</svg>';

        Lampa.Menu.addButton(icon, 'UAKino', function () {
            Lampa.Activity.push({
                title: 'UAKino',
                component: COMPONENT
            });
        });

        console.log('UAKino plugin initialized');
    }

    if (window.appready) {
        init();
    } else {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') {
                init();
            }
        });
    }
})();
