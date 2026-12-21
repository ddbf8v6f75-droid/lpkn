(function () {
  'use strict';

  if (window.uakino_simple_watch) return;
  window.uakino_simple_watch = true;

  var BUILT_IN_SERVER = 'https://uakino.ofreshofresh.workers.dev';
  var SETTINGS_ID = 'uakino_simple_cfg';

  function movieInfo(movie) {
    var date = (movie && (movie.release_date || movie.first_air_date)) || '';
    return {
      title: (movie && (movie.title || movie.name)) || '',
      original: (movie && (movie.original_title || movie.original_name)) || '',
      year: String(date).slice(0, 4),
      yearEnd: String((movie && movie.last_air_date) || '').slice(0, 4),
      serial: !!(movie && (movie.name || movie.first_air_date))
    };
  }

  function fetchText(url, o) {
    o = o || {};
    return new Promise(function (resolve, reject) {
      var net = new Lampa.Reguest();
      net.timeout(20000);
      var target = url;
      if (BUILT_IN_SERVER && (o.player || o.proxy)) {
        target = BUILT_IN_SERVER + '/proxy?url=' + encodeURIComponent(url) +
          (o.referer ? '&referer=' + encodeURIComponent(o.referer) : '') +
          (o.xhr ? '&xhr=1' : '');
      }
      var done = function (text) {
        resolve(typeof text === 'string' ? text : JSON.stringify(text || ''));
      };
      var fail = function (err) {
        reject(new Error((err && (err.statusText || err.status)) || 'network error'));
      };
      if (target !== url) {
        net.silent(target, done, fail, o.body || false, { dataType: 'text' });
      } else if (typeof net['native'] === 'function') {
        net['native'](url, done, function () {
          net.silent(url, done, fail, o.body || false, { dataType: 'text' });
        }, o.body || false, { dataType: 'text' });
      } else {
        net.silent(url, done, fail, o.body || false, { dataType: 'text' });
      }
    });
  }

  function SimpleWatchComponent(object) {
    var scroll = new Lampa.Scroll({ mask: true, over: true, step: 250 });
    var html = $('<div class="uakino-simple" style="padding:1.5em 2em;"></div>');
    var body = $('<div class="uakino-simple__body"></div>');
    var movie = (object && object.movie) || {};
    var info = movieInfo(movie);
    var destroyed = false;

    function showStatus(text) {
      if (destroyed) return;
      body.empty().append(
        $('<div style="padding:1.2em;border-radius:.8em;background:rgba(255,255,255,.08);font-size:1.15em;"></div>').text(text)
      );
      this.activity && this.activity.loader && this.activity.loader(false);
      this.activity && this.activity.toggle && this.activity.toggle();
    }

    function playStream(title, url) {
      if (!url) return Lampa.Noty.show('Посилання на відео не знайдено');
      Lampa.Player.play({ title: title || info.title, url: url });
    }

    function renderList(pages) {
      body.empty();
      var header = $('<div style="margin-bottom:1em;font-size:1.5em;font-weight:700;"></div>')
        .text((info.title || 'Перегляд') + (info.year ? ' (' + info.year + ')' : ''));
      body.append(header);

      if (!pages || !pages.length) {
        return showStatus.call(this, 'Нічого не знайдено на підключених джерелах.');
      }

      var list = $('<div style="display:flex;flex-direction:column;gap:.7em;"></div>');
      pages.forEach(function (p) {
        var row = $('<div class="selector" style="padding:.9em 1.2em;border-radius:.7em;background:rgba(255,255,255,.1);"></div>');
        row.text((p.source ? '[' + p.source + '] ' : '') + (p.title || p.url));
        row.on('hover:focus', function (e) {
          scroll.update($(e.target), true);
        });
        row.on('hover:enter', function () {
          Lampa.Loading && Lampa.Loading.start && Lampa.Loading.start();
          var srcId = p.source || 'uaserials';
          var sourceObj = (window.UAKinoLib && UAKinoLib.SOURCES || []).filter(function (s) {
            return s.id === srcId;
          })[0] || { id: 'uaserials', name: 'UASerials', host: 'https://uaserials.my' };
          var client = UAKinoLib.createClient({
            source: sourceObj,
            host: sourceObj.host,
            fetchText: fetchText
          });
          client.online.loadPage(p.url).then(function (pageData) {
            Lampa.Loading && Lampa.Loading.stop && Lampa.Loading.stop();
            var items = (pageData && pageData.items) || [];
            var first = items[0];
            if (!first) return Lampa.Noty.show('Відео не знайдено');
            if (first.stream && first.stream.url) return playStream(first.title || p.title, first.stream.url);
            if (first.url) {
              return client.online.stream(first.url, p.url).then(function (st) {
                var url = (st && st.url) || (st && st.items && st.items[0] && st.items[0].stream && st.items[0].stream.url);
                playStream(first.title || p.title, url);
              }, function (err) {
                Lampa.Noty.show('Помилка потоку: ' + (err && err.message || err));
              });
            }
            Lampa.Noty.show('Не вдалося отримати відеопотік');
          }, function (err) {
            Lampa.Loading && Lampa.Loading.stop && Lampa.Loading.stop();
            Lampa.Noty.show('Помилка сторінки: ' + (err && err.message || err));
          });
        });
        list.append(row);
      });
      body.append(list);
    }

    this.create = function () {
      var self = this;
      scroll.minus();
      scroll.append(body);
      html.append(scroll.render());
      this.activity.loader(true);

      if (!window.UAKinoLib || !UAKinoLib.SOURCES) {
        return showStatus.call(self, 'Бібліотека UAKinoLib не завантажилась.');
      }

      var sources = UAKinoLib.SOURCES.filter(function (s) {
        return s.id !== 'uakino' && !s.anime;
      }).slice(0, 4);

      var query = {
        title: info.title,
        original: info.original,
        year: info.year,
        yearEnd: info.yearEnd,
        serial: info.serial
      };

      Promise.all(sources.map(function (src) {
        var client = UAKinoLib.createClient({
          source: src,
          host: src.host,
          fetchText: fetchText
        });
        return client.online.findPages(query).then(function (pages) {
          return (pages || []).map(function (pg) {
            pg.source = src.id;
            return pg;
          });
        }, function () {
          return [];
        });
      })).then(function (groups) {
        if (destroyed) return;
        var merged = [];
        groups.forEach(function (g) { merged = merged.concat(g); });
        renderList.call(self, merged);
        self.activity.loader(false);
        self.activity.toggle();
      });

      return this.render();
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

    this.render = function () { return html; };
    this.pause = function () {};
    this.stop = function () {};
    this.destroy = function () {
      destroyed = true;
      scroll.destroy();
      html.remove();
    };
  }

  function addButton(e) {
    var render = e && e.object && e.object.activity && e.object.activity.render && e.object.activity.render();
    if (!render || render.find('.view--uakino-simple').length) return;
    var btn = $('<div class="full-start__button selector view--uakino-simple"><span>Дивитися (UA)</span></div>');
    btn.on('hover:enter', function () {
      Lampa.Activity.push({
        url: '',
        title: 'Дивитися (UA)',
        component: 'uakino_simple_watch',
        movie: e.data.movie,
        page: 1
      });
    });
    var anchor = render.find('.view--torrent');
    if (anchor.length) anchor.before(btn);
    else render.find('.full-start-new__buttons, .full-start__buttons').first().append(btn);
  }

  function init() {
    if (!window.Lampa || !Lampa.Component || !Lampa.Listener) return;
    Lampa.Component.add('uakino_simple_watch', SimpleWatchComponent);
    if (Lampa.SettingsApi) {
      Lampa.SettingsApi.addComponent({ component: SETTINGS_ID, name: 'UAKino Watch' });
    }
    Lampa.Listener.follow('full', function (e) {
      if (e.type === 'complite') addButton(e);
    });
  }

  if (window.appready) init();
  else if (window.Lampa && Lampa.Listener) {
    Lampa.Listener.follow('app', function (e) {
      if (e.type === 'ready') init();
    });
  }
})();