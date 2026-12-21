
(function () {
    'use strict';

    var PLUGIN_ID = 'uakino_lampa_plugin';
    var COMPONENT_ID = 'uakino_lampa_screen';
    var BASE_URL = 'https://uakino.best/ua/';

    if (window[PLUGIN_ID]) {
        return;
    }

    window[PLUGIN_ID] = true;

    function openUAKino() {
        Lampa.Activity.push({
            title: 'UAKino',
            component: COMPONENT_ID
        });
    }

    Lampa.Component.add(COMPONENT_ID, function () {
        var html = $('<div class="uakino-screen" style="width:100%;height:100%;background:#111;display:flex;flex-direction:column;">' +
            '<div style="padding:12px;display:flex;gap:10px;flex-wrap:wrap;">' +
                '<button class="u-back selector">Назад</button>' +
                '<button class="u-home selector">Головна UAKino</button>' +
                '<button class="u-refresh selector">Оновити</button>' +
            '</div>' +
            '<iframe class="u-frame" src="' + BASE_URL + '" ' +
                'allow="autoplay; fullscreen; picture-in-picture; encrypted-media" ' +
                'allowfullscreen ' +
                'style="border:0;width:100%;height:100%;flex:1;background:#111;">' +
            '</iframe>' +
        '</div>');

        return {
            create: function () {
                this.render = html;
                this.frame = html.find('.u-frame');

                html.find('.u-back').on('click', function () {
                    Lampa.Activity.backward();
                });

                html.find('.u-home').on('click', function () {
                    html.find('.u-frame').attr('src', BASE_URL);
                });

                html.find('.u-refresh').on('click', function () {
                    var frame = html.find('.u-frame');
                    frame.attr('src', frame.attr('src'));
                });
            },

            render: function () {
                return html;
            },

            destroy: function () {
                html.find('iframe').attr('src', 'about:blank');
                html.remove();
            }
        };
    });

    function addMenu() {
        if (!Lampa.Menu || !Lampa.Menu.add) return;

        Lampa.Menu.add({
            title: 'UAKino',
            icon: 'https://uakino.best/favicon.ico',
            action: openUAKino
        });
    }

    if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') {
                addMenu();
            }
        });
    }

})();
