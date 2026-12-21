(function () {
    'use strict';

    if (window.uakino_plugin_ready) return;
    window.uakino_plugin_ready = true;

    var COMPONENT = 'uakino_screen';
    var URL = 'https://uakino.best/ua/';
    var initialized = false;

    var iconSvg = '<svg viewBox="0 0 24 24" width="24" height="24">' +
        '<path fill="currentColor" d="M8 5v14l11-7z"/>' +
        '</svg>';

    function UAKinoScreen() {
        var container = null;

        this.create = function () {
            container = document.createElement('div');
            container.className = 'uakino-screen';
            container.style.cssText = 'width:100%;height:100%;background:#111;';

            var iframe = document.createElement('iframe');
            iframe.src = URL;
            iframe.allow = 'autoplay; fullscreen; picture-in-picture';
            iframe.allowFullscreen = true;
            iframe.style.cssText = 'width:100%;height:100%;border:0;';

            container.appendChild(iframe);
            return window.$ ? window.$(container) : container;
        };

        this.start = function () {};
        this.render = function () {
            return window.$ ? window.$(container) : container;
        };
        this.pause = function () {};
        this.stop = function () {};
        this.destroy = function () {
            if (!container) return;
            var iframe = container.querySelector('iframe');
            if (iframe) iframe.src = 'about:blank';
            container.remove();
            container = null;
        };
    }

    function openUAKino() {
        Lampa.Activity.push({
            url: '',
            title: 'UAKino',
            component: COMPONENT,
            page: 1
        });
    }

    function addMenuItem() {
        if (document.querySelector('[data-uakino-menu="1"]')) return;

        var item = document.createElement('li');
        item.className = 'menu__item selector';
        item.setAttribute('data-uakino-menu', '1');
        item.innerHTML =
            '<div class="menu__ico">' + iconSvg + '</div>' +
            '<div class="menu__text">UAKino</div>';

        item.addEventListener('hover:enter', openUAKino);
        item.addEventListener('click', openUAKino);

        var list = document.querySelector('.menu .menu__list');
        if (list) {
            list.appendChild(item);
            return true;
        }
        return false;
    }

    function init() {
        if (initialized) return;
        if (!window.Lampa || !Lampa.Component || !Lampa.Activity) return;

        try {
            Lampa.Component.add(COMPONENT, UAKinoScreen);

            if (addMenuItem()) {
                initialized = true;
                console.log('UAKino: plugin initialized');
            }
        } catch (error) {
            console.error('UAKino error:', error);
        }
    }

    if (window.Lampa && Lampa.Listener) {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') init();
        });
    }

    var attempts = 0;
    var timer = setInterval(function () {
        attempts++;
        if (window.appready) init();
        if (initialized || attempts >= 40) clearInterval(timer);
    }, 500);
})();