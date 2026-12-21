
(function () {
    'use strict';

    var tries = 0;

    function init() {
        tries++;

        if (!window.Lampa || !window.Lampa.Noty ||
            !window.$ || !$('.menu .menu__list').length) {
            if (tries < 60) setTimeout(init, 500);
            return;
        }

        if ($('.uakino-test').length) return;

        var button = $(
            '<li class="menu__item selector uakino-test">' +
            '<div class="menu__ico">▶</div>' +
            '<div class="menu__text">UAKINO TEST</div>' +
            '</li>'
        );

        button.on('hover:enter click', function () {
            Lampa.Noty.show('UAKINO: Плагін працює!');
        });

        $('.menu .menu__list').eq(0).append(button);

        console.log('UAKINO TEST OK');
    }

    init();
})();
