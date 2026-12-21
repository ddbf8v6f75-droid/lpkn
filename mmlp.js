
(function () {
  'use strict';

  var KEY = 'mmlp_uakino_native_v1';
  if (window[KEY]) return;
  window[KEY] = true;

  var HOST = 'https://uakino.biz';
  var BUTTON = 'mmlp-uakino-button';

  function getMovie(data) {
    return (data && (data.movie || data.card || data)) || {};
  }

  function getTitle(movie) {
    return movie.title || movie.name ||
      movie.original_title || movie.original_name || '';
  }

  function openSearch(movie) {
    var title = getTitle(movie);

    if (!title) {
      Lampa.Noty.show('Не вдалося визначити назву фільму');
      return;
    }

    var url = HOST + '/?do=search&subaction=search&story=' +
      encodeURIComponent(title);

    if (Lampa.Platform &&
        typeof Lampa.Platform.openURL === 'function') {
      Lampa.Platform.openURL(url);
    } else if (window.open) {
      window.open(url, '_blank');
    } else {
      Lampa.Noty.show('Не вдалося відкрити UAKino');
    }
  }

  function addButton(event) {
    if (!event || event.type !== 'complite' ||
        !event.object || !event.object.activity) return;

    var root = event.object.activity.render();
    if (!root || !root.length ||
        root.find('.' + BUTTON).length) return;

    var movie = getMovie(event.data || {});
    if (!getTitle(movie)) return;

    var button = $(
      '<div class="full-start__button selector ' +
      BUTTON + '"><span>UAKino</span></div>'
    );

    button.on('hover:enter', function () {
      openSearch(movie);
    });

    var box = root.find(
      '.full-start-new__buttons, .full-start__buttons'
    ).eq(0);

    if (box.length) box.append(button);
  }

  function init() {
    if (!window.Lampa || !Lampa.Listener) return;

    Lampa.Listener.follow('full', addButton);

    if (Lampa.Noty && Lampa.Noty.show) {
      Lampa.Noty.show('UAKino: плагін підключено');
    }
  }

  if (window.appready) {
    init();
  } else if (window.Lampa && Lampa.Listener) {
    Lampa.Listener.follow('app', function (event) {
      if (event.type === 'ready') init();
    });
  } else {
    var tries = 0;
    var wait = setInterval(function () {
      tries++;

      if (window.appready && window.Lampa &&
          Lampa.Listener) {
        clearInterval(wait);
        init();
      } else if (tries > 40) {
        clearInterval(wait);
      }
    }, 250);
  }
})();
