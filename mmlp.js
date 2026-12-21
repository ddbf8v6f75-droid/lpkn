
(function () {
    'use strict';

    var PLUGIN = 'uakino_webos_test_v1';

    if (window[PLUGIN]) return;

    var initialized = false;
    var attempts = 0;

    var icon = '<svg viewBox="0 0 24 24" width="24" height="24">' +
        '<path fill="currentColor" d="M8 5v14l11-7z"/>' +
        '</svg>';

    function init() {
        if (initialized) return true;

        if (!window.Lampa ||
            !Lampa.Menu ||
            typeof Lampa.Menu.addButton !== 'function') {
            return false;
        }

        try {
            Lampa.Menu.addButton(
                icon,
                'UAKino TEST',
                function () {
                    if (Lampa.Noty && Lampa.Noty.show) {
                        Lampa.Noty.show(
                            'UAKino: плагін працює на LG webOS!'
                        );
                    }
                }
            );

            initialized = true;
            window[PLUGIN] = true;

            console.log('UAKino webOS: initialized');

            return true;
        }
        catch (error) {
            console.log('UAKino webOS error:', error);
            return false;
        }
    }

    function start() {
        if (init()) return;

        if (attempts++ < 60) {
            setTimeout(start, 1000);
        }
    }

    if (window.appready) {
        start();
    }
    else if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') {
                start();
            }
        });

        start();
    }
    else {
        start();
    }

})();
