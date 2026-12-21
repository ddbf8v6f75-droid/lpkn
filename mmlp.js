
(function () {
  'use strict';

  var ID = 'mmlp_uakino_native_v1';
  if (window[ID]) return;
  window[ID] = true;

  var SITE = 'https://uakino.biz/ua/';
  var CLASS = 'mmlp-uakino-button';

  function notice(text) {
    if (window.Lampa && Lampa.Noty && Lampa.Noty.show) {
      Lampa.Noty.show(text);
    }
  }

  function getMovie(data) {
    if (!data) return {};
    return data.movie || data;
  }

  function getTitle(movie) {
    return movie.title ||
      movie.name ||
      movie.original_title ||
      movie.original_name ||
      '';
  }

  function search(movie) {
    var title = getTitle(movie);

    if (!title) {
      notice('UAKino: назву фільму не знайдено');
      return;
    }

    var url = SITE +
      '?do=search&subaction=search&story=' +
      encodeURIComponent(title);

    if (Lampa.Platform &&
        typeof Lampa.Platform.openURL === 'function') {
      Lampa.Platform.openURL(url);
    } else {
      notice('Не вдалося відкрити посилання');
    }
  }

  function onFull(e) {
    if (!e || e.type !== 'complite') return;
    if (!e.object || !e.object.activity) return;

    var activity = e.object.activity;
    if (typeof activity.render !== 'function') return;

    var root = activity.render();
    if (!root || !root.length) return;
    if (root.find('.' + CLASS).length) return;

    var movie = getMovie(e.data);
    if (!getTitle(movie)) return;

    var jq = window.$ || window.jQuery;
    if (!jq) return;

    var button = jq(
      '<div class="full-start__button selector ' +
      CLASS + '"><span>UAKino</span></div>'
    );

    button.on('hover:enter', function () {
      search(movie);
    });

    var box = root.find(
      '.full-start-new__buttons, .full-start__buttons'
    ).eq(0);

    if (box.length) box.append(button);
  }

  function init() {
    if (!window.Lampa ||
        !Lampa.Listener ||
        typeof Lampa.Listener.follow !== 'function') {
      notice('UAKino: API Lampa недоступний');
      return;
    }

    Lampa.Listener.follow('full', onFull);
    notice('UAKino: плагін завантажено');
  }

  if (window.appready) {
    init();
  } else if (window.Lampa &&
             Lampa.Listener &&
             Lampa.Listener.follow) {
    Lampa.Listener.follow('app', function (e) {
      if (e && e.type === 'ready') init();
    });
  } else {
    var count = 0;

    var timer = setInterval(function () {
      count++;

      if (window.appready &&
          window.Lampa &&
          Lampa.Listener) {
        clearInterval(timer);
        init();
      }

      if (count >= 40) clearInterval(timer);
    }, 250);
  }
})();
