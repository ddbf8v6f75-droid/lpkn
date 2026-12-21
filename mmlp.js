(function () {
  'use strict';

  var KEY = 'mmlp_uakino_v2_ready';
  if (window[KEY]) return;
  window[KEY] = true;

  var HOST = 'https://uakino.org';
  var COMPONENT = 'mmlp_uakino_v2';

  function getMovie(movie) {
    movie = movie || {};
    return {
      title: movie.title || movie.name || movie.original_title || movie.original_name || '',
      year: String(movie.release_date || movie.first_air_date || '').slice(0, 4)
    };
  }

  function request(url) {
    return new Promise(function (resolve, reject) {
      var net = new Lampa.Reguest();

      if (typeof net.silent === 'function') {
        net.silent(url, function (data) {
          resolve(typeof data === 'string' ? data : String(data || ''));
        }, function (err) {
          reject(new Error('Помилка мережевого запиту'));
        }, false, { dataType: 'text' });
      } else {
        reject(new Error('Lampa.Reguest недоступний'));
      }
    });
  }

  function absoluteUrl(url) {
    if (!url) return '';
    url = url.replace(/&amp;/g, '&');

    if (/^https?:\/\//i.test(url)) return url;
    if (url.indexOf('//') === 0) return 'https:' + url;
    if (url.charAt(0) === '/') return HOST + url;

    return HOST + '/' + url;
  }

  function parseSearch(html) {
    var doc = document.createElement('div');
    doc.innerHTML = html;

    var results = [];
    var seen = {};

    Array.prototype.forEach.call(doc.querySelectorAll('a[href]'), function (a) {
      var url = absoluteUrl(a.getAttribute('href'));
      var title = (a.textContent || '').replace(/\s+/g, ' ').trim();

      if (!title || !/\.html(?:$|[?#])/i.test(url)) return;
      if (url.indexOf('uakino.org') === -1 || seen[url]) return;

      seen[url] = true;
      results.push({ title: title, url: url });
    });

    return results.slice(0, 40);
  }

  function parsePlayers(html, pageUrl) {
    var doc = document.createElement('div');
    doc.innerHTML = html;

    var results = [];
    var seen = {};

    Array.prototype.forEach.call(
      doc.querySelectorAll('iframe[src],iframe[data-src],video[src],source[src],a[href]'),
      function (el) {
        var raw = el.getAttribute('src') ||
                  el.getAttribute('data-src') ||
                  el.getAttribute('href') || '';

        var url = absoluteUrl(raw);

        if (!/^https?:\/\//i.test(url) || seen[url]) return;

        if (/\.(m3u8|mp4|mpd)(?:$|[?#])/i.test(url) ||
            /player|embed|video/i.test(url)) {
          seen[url] = true;
          results.push({
            title: (el.textContent || '').trim() || 'Відеоджерело',
            url: url
          });
        }
      }
    );

    var regex = /(?:https?:)?\/\/[^"'\\\s<>]+?\.(?:m3u8|mp4|mpd)(?:\?[^"'\\\s<>]*)?/ig;
    var match;

    while ((match = regex.exec(html))) {
      var url = absoluteUrl(match[0]);

      if (!seen[url]) {
        seen[url] = true;
        results.push({ title: 'Відеопотік', url: url });
      }
    }

    return results;
  }

  function addStyles() {
    if (document.getElementById('mmlp-uakino-css')) return;

    var style = document.createElement('style');
    style.id = 'mmlp-uakino-css';
    style.textContent =
      '.mmlp-uakino{padding:1.4em 2em}' +
      '.mmlp-uakino__head{font-size:1.35em;font-weight:bold;margin-bottom:1em}' +
      '.mmlp-uakino__row{padding:1em;margin:.45em 0;border-radius:.5em;background:rgba(255,255,255,.09)}' +
      '.mmlp-uakino__row.focus{background:rgba(255,255,255,.22)}' +
      '.mmlp-uakino__hint{padding:1em;background:rgba(255,255,255,.07);border-radius:.5em}';

    document.head.appendChild(style);
  }

  function Watch(object) {
    var self = this;
    var movie = getMovie(object.movie);
    var root = $('<div class="mmlp-uakino"></div>');
    var body = $('<div></div>');
    var scroll = new Lampa.Scroll({ mask: true, over: true });
    var busy = false;
    var destroyed = false;

    function message(text) {
      body.empty().append(
        $('<div class="mmlp-uakino__hint"></div>').text(text)
      );

      if (self.activity && self.activity.loader) {
        self.activity.loader(false);
      }
    }

    function header(text) {
      body.append(
        $('<div class="mmlp-uakino__head"></div>').text(text)
      );
    }

    function rows(items, callback) {
      items.forEach(function (item) {
        var row = $('<div class="mmlp-uakino__row selector"></div>')
          .text(item.title);

        row.on('hover:focus', function (e) {
          scroll.update($(e.target), true);
        });

        row.on('hover:enter', function () {
          if (!busy) callback(item);
        });

        body.append(row);
      });
    }

    function play(url) {
      if (!/\.(m3u8|mp4|mpd)(?:$|[?#])/i.test(url)) {
        Lampa.Noty.show('Не знайдено пряме відеопосилання');
        return;
      }

      Lampa.Player.play({
        url: url,
        title: movie.title || 'UAKino'
      });
    }

    function openPlayer(item) {
      if (/\.(m3u8|mp4|mpd)(?:$|[?#])/i.test(item.url)) {
        play(item.url);
        return;
      }

      busy = true;
      self.activity.loader(true);

      request(item.url).then(function (html) {
        if (destroyed) return;

        var sources = parsePlayers(html, item.url);

        busy = false;
        self.activity.loader(false);
        body.empty();

        if (!sources.length) {
          message('Не вдалося отримати прямий відеопотік із цього плеєра.');
          return;
        }

        header('Виберіть відеопотік');
        rows(sources, function (source) {
          play(source.url);
        });
      }).catch(function () {
        busy = false;
        message('Помилка відкриття відеоплеєра');
      });
    }

    function load() {
      if (!movie.title) {
        message('Не вдалося визначити назву фільму.');
        return;
      }

      var url = HOST +
        '/index.php?do=search&subaction=search&story=' +
        encodeURIComponent(movie.title);

      request(url).then(function (html) {
        if (destroyed) return;

        var results = parseSearch(html);

        body.empty();

        if (!results.length) {
          message('Нічого не знайдено на UAKino.');
          return;
        }

        header('Результати пошуку: ' + movie.title);

        rows(results, function (item) {
          busy = true;
          self.activity.loader(true);

          request(item.url).then(function (detail) {
            if (destroyed) return;

            var sources = parsePlayers(detail, item.url);

            busy = false;
            self.activity.loader(false);
            body.empty();
            header(item.title);

            if (!sources.length) {
              message('Сторінку знайдено, але відеоплеєр не розпізнано.');
              return;
            }

            rows(sources, openPlayer);
          }).catch(function () {
            busy = false;
            message('Помилка завантаження сторінки.');
          });
        });
      }).catch(function () {
        message('Помилка з’єднання з UAKino.');
      });
    }

    this.create = function () {
      addStyles();
      scroll.append(body);
      root.append(scroll.render());
      self.activity.loader(true);
      load();
      return root;
    };

    this.start = function () {
      Lampa.Controller.add('content', {
        link: this,
        toggle: function () {
          Lampa.Controller.collectionSet(scroll.render());
          Lampa.Controller.collectionFocus(false, scroll.render());
        },
        left: function () {
          if (Navigator.canmove('left')) Navigator.move('left');
          else Lampa.Controller.toggle('menu');
        },
        right: function () {
          if (Navigator.canmove('right')) Navigator.move('right');
        },
        up: function () {
          if (Navigator.canmove('up')) Navigator.move('up');
          else Lampa.Controller.toggle('head');
        },
        down: function () {
          if (Navigator.canmove('down')) Navigator.move('down');
        },
        back: function () {
          Lampa.Activity.backward();
        }
      });

      Lampa.Controller.toggle('content');
    };

    this.render = function () {
      return root;
    };

    this.pause = function () {};
    this.stop = function () {};

    this.destroy = function () {
      destroyed = true;
      scroll.destroy();
      root.remove();
    };
  }

  function addButton(e) {
    var activity = e.object && e.object.activity;
    if (!activity || !activity.render) return;

    var render = activity.render();

    if (render.find('.mmlp-uakino-button').length) return;

    var button = $(
      '<div class="full-start__button selector mmlp-uakino-button">' +
      '<span>UAKino</span></div>'
    );

    button.on('hover:enter', function () {
      Lampa.Activity.push({
        url: '',
        title: 'UAKino',
        component: COMPONENT,
        movie: e.data.movie || {}
      });
    });

    var buttons = render.find(
      '.full-start-new__buttons, .full-start__buttons'
    ).first();

    buttons.append(button);
  }

  function init() {
    if (!window.Lampa || !Lampa.Component || !Lampa.Listener) return;

    Lampa.Component.add(COMPONENT, Watch);

    Lampa.Listener.follow('full', function (e) {
      if (e.type === 'complite') addButton(e);
    });

    console.log('[MMLP UAKino v2] loaded');
  }

  if (window.appready) {
    init();
  } else if (window.Lampa && Lampa.Listener) {
    Lampa.Listener.follow('app', function (e) {
      if (e.type === 'ready') init();
    });
  }
})();