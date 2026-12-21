(function () {
  'use strict';

  var PLUGIN_KEY = 'mmlp_uakino_watch_ready';
  if (window[PLUGIN_KEY]) return;
  window[PLUGIN_KEY] = true;

  var FILE_URL = 'https://raw.githubusercontent.com/ddbf8v6f75-droid/lpkn/main/mmlp.js';
  var PROXY = 'https://uakino.ofreshofresh.workers.dev/proxy?url=';
  var COMPONENT = 'mmlp_uakino_watch';

  function infoOf(m) {
    var d = (m && (m.release_date || m.first_air_date)) || '';
    return {
      title: (m && (m.title || m.name)) || '',
      original: (m && (m.original_title || m.original_name)) || '',
      year: String(d).slice(0, 4),
      serial: !!(m && (m.name || m.first_air_date))
    };
  }

  function fetchText(url, o) {
    o = o || {};
    return new Promise(function (resolve, reject) {
      if (!window.Lampa || !Lampa.Reguest) return reject(new Error('no_reguest'));
      var net = new Lampa.Reguest();
      net.timeout(20000);
      var ok = function (t) { resolve(typeof t === 'string' ? t : JSON.stringify(t || '')); };
      var fail = function (e) { reject(new Error((e && e.status) || 'net')); };
      var target = (o.player || o.proxy)
        ? PROXY + encodeURIComponent(url) + (o.referer ? '&referer=' + encodeURIComponent(o.referer) : '') + (o.xhr ? '&xhr=1' : '')
        : url;

      if (target !== url) {
        net.silent(target, ok, fail, o.body || false, { dataType: 'text' });
      } else if (typeof net['native'] === 'function') {
        net['native'](url, ok, function () {
          net.silent(url, ok, fail, o.body || false, { dataType: 'text' });
        }, o.body || false, { dataType: 'text' });
      } else {
        net.silent(url, ok, fail, o.body || false, { dataType: 'text' });
      }
    });
  }

  function WatchScreen(object) {
    var scroll = new Lampa.Scroll({ mask: true, over: true, step: 250 });
    var html = $('<div style="padding:1.5em 2em;"></div>');
    var body = $('<div></div>');
    var movie = (object && object.movie) || {};
    var info = infoOf(movie);
    var destroyed = false;

    function done(text) {
      if (destroyed) return;
      if (text) {
        body.empty().append(
          $('<div style="padding:1.2em;border-radius:.7em;background:rgba(255,255,255,.08);"></div>').text(text)
        );
      }
      if (this.activity && this.activity.loader) this.activity.loader(false);
      if (this.activity && this.activity.toggle) this.activity.toggle();
    }

    function playUrl(title, url) {
      if (!url) return Lampa.Noty.show('Відео не знайдено');
      Lampa.Player.play({ title: title || info.title, url: url });
    }

    this.create = function () {
      var self = this;
      scroll.minus();
      scroll.append(body);
      html.append(scroll.render());
      if (this.activity && this.activity.loader) this.activity.loader(true);

      var lib = window.UAKinoLib || window.__MMLP_UAKINO_LIB__;
      if (!lib || !lib.SOURCES || !lib.createClient) {
        return done.call(self, 'Не знайдено бібліотеку в ' + FILE_URL + '. Перевірте, що бандл завантажено перед цим блоком.');
      }

      var sources = lib.SOURCES.filter(function (s) {
        return s.id !== 'uakino' && !s.anime;
      }).slice(0, 4);

      Promise.all(sources.map(function (src) {
        var client = lib.createClient({ source: src, host: src.host, fetchText: fetchText });
        return client.online.findPages(info).then(function (pages) {
          return (pages || []).map(function (p) { p.source = src.id; return p; });
        }, function () { return []; });
      })).then(function (groups) {
        if (destroyed) return;
        var pages = [];
        groups.forEach(function (g) { pages = pages.concat(g); });
        if (!pages.length) return done.call(self, 'Нічого не знайдено');

        var list = $('<div style="display:flex;flex-direction:column;gap:.6em;"></div>');
        pages.forEach(function (p) {
          var row = $('<div class="selector" style="padding:.9em 1.2em;border-radius:.7em;background:rgba(255,255,255,.1);"></div>')
            .text('[' + p.source + '] ' + (p.title || p.url));
          row.on('hover:focus', function (e) { scroll.update($(e.target), true); });
          row.on('hover:enter', function () {
            if (Lampa.Loading && Lampa.Loading.start) Lampa.Loading.start();
            var src = sources.filter(function (s) { return s.id === p.source; })[0] || sources[0];
            var client = lib.createClient({ source: src, host: src.host, fetchText: fetchText });
            client.online.loadPage(p.url).then(function (pageData) {
              if (Lampa.Loading && Lampa.Loading.stop) Lampa.Loading.stop();
              var first = pageData && pageData.items && pageData.items[0];
              if (!first) return Lampa.Noty.show('Відео не знайдено');
              if (first.stream && first.stream.url) return playUrl(first.title || p.title, first.stream.url);
              if (!first.url) return Lampa.Noty.show('Немає посилання');
              client.online.stream(first.url, p.url).then(function (st) {
                var url = (st && st.url) || (st && st.items && st.items[0] && st.items[0].stream && st.items[0].stream.url);
                playUrl(first.title || p.title, url);
              }, function () { Lampa.Noty.show('Помилка потоку'); });
            }, function () {
              if (Lampa.Loading && Lampa.Loading.stop) Lampa.Loading.stop();
              Lampa.Noty.show('Помилка сторінки');
            });
          });
          list.append(row);
        });
        body.empty().append(list);
        done.call(self);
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
        left: function () { Navigator.canmove('left') ? Navigator.move('left') : Lampa.Controller.toggle('menu'); },
        right: function () { Navigator.canmove('right') && Navigator.move('right'); },
        up: function () { Navigator.canmove('up') ? Navigator.move('up') : Lampa.Controller.toggle('head'); },
        down: function () { Navigator.canmove('down') && Navigator.move('down'); },
        back: function () { Lampa.Activity.backward(); }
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
    var act = e && e.object && e.object.activity;
    var render = act && act.render && act.render();
    if (!render || !render.find || render.find('.view--mmlp-watch').length) return;
    var btn = $('<div class="full-start__button selector view--mmlp-watch"><span>Дивитися</span></div>');
    btn.on('hover:enter', function () {
      Lampa.Activity.push({
        url: '',
        title: 'Дивитися',
        component: COMPONENT,
        movie: e.data && e.data.movie,
        page: 1
      });
    });
    var anchor = render.find('.view--torrent');
    if (anchor.length) anchor.before(btn);
    else render.find('.full-start-new__buttons, .full-start__buttons').first().append(btn);
  }

  function init() {
    if (!window.Lampa || !Lampa.Component || !Lampa.Listener) return;
    if (!Lampa.Component.get || !Lampa.Component.get(COMPONENT)) {
      Lampa.Component.add(COMPONENT, WatchScreen);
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