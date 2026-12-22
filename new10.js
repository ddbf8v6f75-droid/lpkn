/*!
 * UAKino plugin for Lampa 3.5.3 (LG webOS / Android TV / Mobile)
 * Version: 2.2.7
 * Repository: https://github.com/ddbf8v6f75-droid/lpkn
 * CDN: https://cdn.jsdelivr.net/gh/ddbf8v6f75-droid/lpkn@main/v2.js
 *
 * Self-contained ES5 JavaScript plugin (zero external dependencies/proxies).
 * Features:
 * - Official Lampa Component registration (uakino_v2)
 * - Movie card button + Main menu item (with duplicate guards)
 * - Direct search on https://uakino.best/ (UA title, original title fallback, year scoring, manual search)
 * - DLE playlists.php AJAX parsing (with mandatory canonical Referer header) + direct iframe fallback
 * - Ashdi / Playerjs stream extractor (.m3u8 / .mp4 / multi-quality / subtitles / episodes tree)
 * - Native Lampa.Player playback + honest fallback handling for X-Frame-Options/SAMEORIGIN
 * - Built-in Diagnostics panel (Settings -> UAKino -> Діагностика)
 */
(function () {
    'use strict';

    var PLUGIN_ID = 'uakino_v2';
    var PLUGIN_NAME = 'UAKino';
    var PLUGIN_VERSION = '2.2.7';
    var DEFAULT_DOMAIN = 'https://uakino.best';
    var DEFAULT_PROXY = 'https://uakino-proxy.ddbf8v6f75.workers.dev/?url=';
    var SOURCES = [
        { id: 'uakino', name: 'UAKino', host: 'https://uakino.best' }
    ];

    // Захист від повторного завантаження скрипта
    if (window.__uakino_v2_loaded) {
        if (window.console && console.log) {
            console.log('[UAKino v' + PLUGIN_VERSION + '] Already loaded, skipping duplicate init.');
        }
        return;
    }
    window.__uakino_v2_loaded = true;

    /* =========================================================================
     * 1. Діагностика та журнал подій
     * ========================================================================= */
    var DIAG = {
        state: {
            js_loaded: true,
            init_done: false,
            lampa_api: 'не перевірено',
            component_registered: false,
            menu_added: false,
            card_event_fired: false,
            card_button_added: false,
            last_search: 'ще не виконувався',
            last_film_page: 'ще не завантажувалась',
            last_playlist: 'ще не завантажувався',
            last_player: 'ще не запускався',
            platform_info: 'не перевірено',
            last_transport: 'ще не використовувався',
            proxy_url: 'не налаштовано'
        },
        logs: [],
        maxLogs: 40
    };

    function diagLog(step, message, isError) {
        var now = new Date();
        var hh = ('0' + now.getHours()).slice(-2);
        var mm = ('0' + now.getMinutes()).slice(-2);
        var ss = ('0' + now.getSeconds()).slice(-2);
        var entry = '[' + hh + ':' + mm + ':' + ss + '] ' + step + ': ' + String(message || '');
        DIAG.logs.push(entry);
        if (DIAG.logs.length > DIAG.maxLogs) {
            DIAG.logs.shift();
        }
        try {
            if (window.console) {
                if (isError && console.error) console.error('[UAKino v' + PLUGIN_VERSION + '] ' + entry);
                else if (console.log) console.log('[UAKino v' + PLUGIN_VERSION + '] ' + entry);
            }
        } catch (e) {}
    }

    diagLog('JS', 'Файл v2.js (v' + PLUGIN_VERSION + ') завантажено');

    /* =========================================================================
     * 2. Ключі налаштувань та допоміжні утиліти (чистий ES5)
     * ========================================================================= */
    var STORAGE = {
        domain: 'uakino_ua_domain',
        timeout: 'uakino_ua_timeout',
        fallback_orig: 'uakino_ua_fallback_orig',
        play_mode: 'uakino_ua_play_mode',
        proxy: 'uakino_ua_proxy',
        history: 'uakino_ua_history',
        quality: 'uakino_ua_quality',
        last_watched: 'uakino_ua_last_watched',
        fav_voice: 'uakino_ua_fav_voice',
        no_spoilers: 'uakino_ua_no_spoilers',
        mirrors: 'uakino_ua_mirrors',
        only_unwatched: 'uakino_ua_only_unwatched',
        source: 'uakino_ua_source',
        use_proxy: 'uakino_ua_use_proxy'
    };

    function trimStr(s) {
        return String(s === undefined || s === null ? '' : s).replace(/^\s+|\s+$/g, '');
    }

    function escapeHtml(s) {
        if (typeof Lampa !== 'undefined' && Lampa.Utils && typeof Lampa.Utils.escape === 'function') {
            return Lampa.Utils.escape(String(s || ''));
        }
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function notify(msg) {
        try {
            if (typeof Lampa !== 'undefined' && Lampa.Noty && typeof Lampa.Noty.show === 'function') {
                Lampa.Noty.show(PLUGIN_NAME + ': ' + msg);
            }
        } catch (e) {}
    }

    function getStorage(key, def) {
        try {
            if (typeof Lampa !== 'undefined' && Lampa.Storage && typeof Lampa.Storage.get === 'function') {
                var val = Lampa.Storage.get(key, def);
                return (val === undefined || val === null || val === '') ? def : val;
            }
        } catch (e) {}
        return def;
    }

    function setStorage(key, val) {
        try {
            if (typeof Lampa !== 'undefined' && Lampa.Storage && typeof Lampa.Storage.set === 'function') {
                Lampa.Storage.set(key, val);
            }
        } catch (e) {}
    }

    function ensureDefaults() {
        var savedDomain = getStorage(STORAGE.domain, '__empty__');
        if (savedDomain === '__empty__' || (typeof savedDomain === 'string' && savedDomain.indexOf('uafix.net') !== -1)) {
            setStorage(STORAGE.domain, DEFAULT_DOMAIN);
        }
        if (getStorage(STORAGE.timeout, '__empty__') === '__empty__') setStorage(STORAGE.timeout, '15');
        if (getStorage(STORAGE.fallback_orig, '__empty__') === '__empty__') setStorage(STORAGE.fallback_orig, true);
        if (getStorage(STORAGE.play_mode, '__empty__') === '__empty__') setStorage(STORAGE.play_mode, 'auto');
        var savedProxy = getStorage(STORAGE.proxy, '__empty__');
        if (getStorage(STORAGE.use_proxy, '__empty__') === '__empty__') setStorage(STORAGE.use_proxy, true);
        if (getStorage(STORAGE.source, 'uakino') !== 'uakino') {
            setStorage(STORAGE.source, 'uakino');
        }
        if (savedProxy === '__empty__' || (typeof savedProxy === 'string' && (savedProxy.indexOf('uakino.ofreshofresh.workers.dev') !== -1 || savedProxy.indexOf('uafix.ddbf8v6f75.workers.dev') !== -1))) {
            setStorage(STORAGE.proxy, DEFAULT_PROXY);
        }
    }

    function getActiveSourceId() {
        var id = trimStr(getStorage(STORAGE.source, 'uakino'));
        for (var i = 0; i < SOURCES.length; i++) {
            if (SOURCES[i].id === id) return id;
        }
        return 'uakino';
    }

    function getActiveSource() {
        var id = getActiveSourceId();
        for (var i = 0; i < SOURCES.length; i++) {
            if (SOURCES[i].id === id) return SOURCES[i];
        }
        return SOURCES[0];
    }

    function getDomain() {
        var active = getActiveSource();
        if (active.id !== 'uakino') return active.host;
        var d = trimStr(getStorage(STORAGE.domain, DEFAULT_DOMAIN));
        if (!d) d = DEFAULT_DOMAIN;
        if (!/^https?:\/\//i.test(d)) d = 'https://' + d;
        return d.replace(/\/+$/, '');
    }

    function getTimeoutMs() {
        var sec = parseInt(getStorage(STORAGE.timeout, '15'), 10);
        if (isNaN(sec) || sec < 5 || sec > 60) sec = 15;
        return sec * 1000;
    }

    function getPlayMode() {
        return String(getStorage(STORAGE.play_mode, 'auto'));
    }

    function getProxy() {
        return trimStr(getStorage(STORAGE.proxy, DEFAULT_PROXY));
    }

    function isProxyEnabled() {
        var v = getStorage(STORAGE.use_proxy, true);
        if (v === false || v === 0) return false;
        if (typeof v === 'string') {
            var low = trimStr(v).toLowerCase();
            if (low === 'false' || low === '0') return false;
        }
        return true;
    }

    function applyProxy(url, referer, isAjax) {
        if (!isProxyEnabled()) return { url: url, proxied: false };
        var p = getProxy();
        if (!p) return { url: url, proxied: false };
        var finalUrl;
        if (/[?=]$/.test(p)) {
            finalUrl = p + encodeURIComponent(url);
            if (p.indexOf('url=') !== -1) {
                if (referer) finalUrl += '&referer=' + encodeURIComponent(referer);
                if (isAjax) finalUrl += '&xhr=1';
            }
        } else {
            if (p.slice(-1) !== '/') p += '/';
            finalUrl = p + url;
        }
        return { url: finalUrl, proxied: true };
    }

    function absUrl(url, base) {
        var u = trimStr(url);
        if (!u) return '';
        if (u.indexOf('//') === 0) return 'https:' + u;
        if (/^https?:\/\//i.test(u)) return u;
        var origin = base || getDomain();
        if (u.charAt(0) === '/') return origin + u;
        return origin + '/' + u;
    }

    function fixAshdiTypo(url) {
        return String(url || '').replace(/0yql3tj/g, 'oyql3tj');
    }

    function extractYear(text) {
        var m = String(text || '').match(/\b(19\d{2}|20\d{2})\b/);
        return m ? m[1] : '';
    }

    function isTrailerOrYoutube(url) {
        var u = String(url || '').toLowerCase();
        return u.indexOf('youtube.com') !== -1 ||
               u.indexOf('youtu.be') !== -1 ||
               u.indexOf('/trailer') !== -1 ||
               u.indexOf('overroll') !== -1;
    }

    function parseHtmlDocument(html) {
        var s = String(html || '');
        try {
            if (typeof DOMParser !== 'undefined') {
                var parser = new DOMParser();
                var doc = parser.parseFromString(s, 'text/html');
                if (doc && doc.body) return doc.body;
            }
        } catch (e) {}
        var fallback = document.createElement('div');
        fallback.innerHTML = s;
        return fallback;
    }

    function decodeHtmlEntities(str) {
        var s = String(str || '');
        try {
            if (typeof DOMParser !== 'undefined') {
                var doc = new DOMParser().parseFromString(s, 'text/html');
                if (doc && doc.body) return doc.body.textContent || '';
            }
        } catch (e) {}
        return s.replace(/&nbsp;/gi, ' ')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;|&apos;/gi, "'")
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&amp;/gi, '&');
    }

    function checkLampaApi() {
        var required = [
            'Component', 'Activity', 'Listener', 'Reguest',
            'Controller', 'Scroll', 'Player', 'Noty',
            'Modal', 'Select', 'Storage', 'SettingsApi', 'Utils'
        ];
        var missing = [];
        for (var i = 0; i < required.length; i++) {
            if (typeof Lampa === 'undefined' || !Lampa[required[i]]) {
                missing.push(required[i]);
            }
        }
        if (missing.length === 0) {
            DIAG.state.lampa_api = 'OK (усі основні модулі доступні)';
            return true;
        } else {
            DIAG.state.lampa_api = 'Відсутні: ' + missing.join(', ');
            diagLog('API', DIAG.state.lampa_api, true);
            return false;
        }
    }

    /* =========================================================================
     * 3. Простий кеш у пам'яті (з TTL)
     * ========================================================================= */
    var CACHE = {};
    var CACHE_KEYS = [];
    var CACHE_MAX = 40;

    function cacheGet(key, maxAgeMs) {
        var item = CACHE[key];
        if (!item) return null;
        if (Date.now() - item.ts > maxAgeMs) {
            delete CACHE[key];
            var idx = CACHE_KEYS.indexOf(key);
            if (idx !== -1) CACHE_KEYS.splice(idx, 1);
            return null;
        }
        return item.val;
    }

    function cacheSet(key, val) {
        if (!CACHE[key]) CACHE_KEYS.push(key);
        CACHE[key] = { ts: Date.now(), val: val };
        while (CACHE_KEYS.length > CACHE_MAX) {
            delete CACHE[CACHE_KEYS.shift()];
        }
    }

    function getDomainList() {
        var list = [getDomain()];
        if (getActiveSourceId() !== 'uakino') return list;
        var raw = trimStr(getStorage(STORAGE.mirrors, ''));
        if (raw) {
            var parts = raw.split(',');
            for (var i = 0; i < parts.length; i++) {
                var m = trimStr(parts[i]);
                if (!m) continue;
                if (!/^https?:\/\//i.test(m)) m = 'https://' + m;
                m = m.replace(/\/+$/, '');
                if (list.indexOf(m) === -1) list.push(m);
            }
        }
        return list;
    }

    function pickFavoriteVoice(voiceOrder) {
        if (!voiceOrder || !voiceOrder.length) return '';
        var raw = trimStr(getStorage(STORAGE.fav_voice, ''));
        if (!raw) return '';
        var prefs = raw.split(',');
        for (var i = 0; i < prefs.length; i++) {
            var p = trimStr(prefs[i]).toLowerCase();
            if (!p) continue;
            for (var j = 0; j < voiceOrder.length; j++) {
                if (String(voiceOrder[j] || '').toLowerCase().indexOf(p) !== -1) {
                    return voiceOrder[j];
                }
            }
        }
        return '';
    }

    function setEpisodesWatchedBatch(film, epList, isWatchedFlag) {
        try {
            var map = loadWatchHistoryMap();
            var now = Date.now();
            for (var i = 0; i < epList.length; i++) {
                var key = makeEpisodeWatchKey(film, epList[i]);
                if (isWatchedFlag) map[key] = now;
                else delete map[key];
            }
            setStorage(STORAGE.history, map);
        } catch (e) {}
    }

    function cacheClear() {
        CACHE = {};
        CACHE_KEYS = [];
        diagLog('CACHE', 'Кеш плагіна очищено');
    }

    /* =========================================================================
     * 4. Мережевий шар (LG webOS + власний CORS-проксі / Android TV native)
     * ========================================================================= */
    function detectPlatformInfo() {
        var plat = 'unknown';
        var hasNativeFn = false;
        try {
            if (typeof Lampa !== 'undefined' && Lampa.Platform && typeof Lampa.Platform.get === 'function') {
                plat = String(Lampa.Platform.get() || plat).toLowerCase();
            } else if (typeof Lampa !== 'undefined' && Lampa.Platform && typeof Lampa.Platform.is === 'function') {
                if (Lampa.Platform.is('android')) plat = 'android';
                else if (Lampa.Platform.is('webos')) plat = 'webos';
                else if (Lampa.Platform.is('tizen')) plat = 'tizen';
                else if (Lampa.Platform.is('nw')) plat = 'nw';
                else if (Lampa.Platform.is('browser')) plat = 'browser';
            }
        } catch (e) {}
        try {
            var tmpNet = new Lampa.Reguest();
            hasNativeFn = typeof tmpNet['native'] === 'function';
        } catch (e2) {}
        var isRealAndroid = (plat === 'android') || (typeof window.AndroidJS !== 'undefined');
        var pVal = getProxy();
        DIAG.state.proxy_url = pVal ? pVal : 'не налаштовано';
        DIAG.state.platform_info = plat + ' | native=' + (hasNativeFn ? 'так' : 'ні') + ' | realAndroid=' + (isRealAndroid ? 'так' : 'ні');
        return { platform: plat, hasNative: hasNativeFn, isRealAndroid: isRealAndroid };
    }

    function buildNativeHeaders(referer, isAjax, isPost) {
        var headers = {
            'Accept': isAjax ? 'application/json, text/javascript, */*; q=0.01' : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7'
        };
        if (referer) headers['Referer'] = referer;
        if (isAjax) headers['X-Requested-With'] = 'XMLHttpRequest';
        if (isPost) headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        return headers;
    }

    function formatNetError(a, b, isProxied, plat) {
        if (typeof a === 'object' && a !== null) {
            var extra = '';
            if (a.statusText && a.statusText !== 'error') extra = ' (' + a.statusText + ')';
            if (a.status === 403) return 'Доступ заборонено (403 / Cloudflare або HTTP/2)';
            if (a.status === 404) return 'Сторінку не знайдено (404)';
            if (a.status === 0) {
                if (!isProxied && (plat === 'webos' || plat === 'tizen' || plat === 'browser')) {
                    return 'LG ' + plat + ' блокує прямий CORS-запит до uakino.best. Вкажіть власний проксі в Налаштування → UAKino → Власний проксі URL.';
                }
                return 'Помилка мережі або блокування CORS (status 0)' + extra;
            }
            if (a.status) return 'HTTP помилка ' + a.status + extra;
        }
        var txt = String(b || a || '');
        if (txt.indexOf('timeout') !== -1) return 'Перевищено час очікування відповіді';
        if (txt) return txt.slice(0, 140);
        return 'Невідома помилка мережі (перевірте з\'єднання або CORS)';
    }

    function httpRequest(opts, onSuccess, onError) {
        var network = new Lampa.Reguest();
        var timeoutMs = getTimeoutMs();
        var done = false;
        var pInfo = detectPlatformInfo();
        var target = opts.noProxy ? { url: opts.url, proxied: false } : applyProxy(opts.url, opts.referer, !!opts.isAjax);

        network.timeout(timeoutMs);

        var nativeParams = {
            dataType: opts.dataType || 'text',
            headers: opts.headers || buildNativeHeaders(target.proxied ? '' : opts.referer, opts.isAjax, !!opts.post)
        };
        var silentParams = {
            dataType: opts.dataType || 'text'
        };
        if (opts.post && !target.proxied) {
            silentParams.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
        }

        function extractErrorSnippet(a) {
            try {
                var txt = (a && typeof a.responseText === 'string') ? a.responseText : '';
                if (!txt) return '';
                txt = txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
                txt = trimStr(txt);
                if (txt.length > 120) txt = txt.slice(0, 120) + '...';
                return txt;
            } catch (e) {
                return '';
            }
        }

        function finishOk(data, via) {
            if (done) return;
            done = true;
            DIAG.state.last_transport = via + (target.proxied ? ' [проксі]' : ' [прямо]') + ' → OK';
            onSuccess(data);
        }

        function finishErr(a, b, via) {
            if (done) return;
            done = true;
            var msg = formatNetError(a, b, target.proxied, pInfo.platform);
            DIAG.state.last_transport = via + (target.proxied ? ' [проксі]' : ' [прямо]') + ' → ' + msg;
            onError(msg, a);
        }

        // На справжньому Android TV без проксі використовуємо native першим;
        // на LG webOS / Tizen / browser або через власний проксі — чистий silent (без заборонених заголовків)
        var tryNativeFirst = pInfo.isRealAndroid && pInfo.hasNative && !target.proxied;

        if (tryNativeFirst) {
            DIAG.state.last_transport = 'native (спроба...)';
            diagLog('NET', 'native → ' + target.url);
            network['native'](
                target.url,
                function (data) { finishOk(data, 'native'); },
                function (a, b) {
                    if (done) return;
                    var nErr = formatNetError(a, b, target.proxied, pInfo.platform);
                    diagLog('NET', 'native помилка: ' + nErr + '; пробую silent', true);
                    var fallbackNet = new Lampa.Reguest();
                    fallbackNet.timeout(timeoutMs);
                    fallbackNet.silent(
                        target.url,
                        function (data2) { finishOk(data2, 'silent'); },
                        function (a2, b2) { finishErr(a2, b2, 'native+silent'); },
                        opts.post || false,
                        silentParams
                    );
                },
                opts.post || false,
                nativeParams
            );
        } else {
            DIAG.state.last_transport = (target.proxied ? 'проксі' : 'silent') + ' (спроба...)';
            diagLog('NET', (target.proxied ? 'PROXY ' : 'silent ') + '→ ' + target.url);
            network.silent(
                target.url,
                function (data) { finishOk(data, 'silent'); },
                function (a, b) {
                    if (done) return;
                    var status = a && a.status ? a.status : 0;
                    var snippet = extractErrorSnippet(a);
                    if (snippet) diagLog('NET', 'Відповідь ' + status + ': ' + snippet, true);
                    var canBackup = target.proxied &&
                        (status === 403 || status === 503 || status === 520 || status === 521 || status === 522) &&
                        target.url.indexOf('url=') !== -1 &&
                        target.url.indexOf('&backup=1') === -1;
                    if (canBackup) {
                        var backupUrl = target.url + '&backup=1';
                        diagLog('NET', 'Спроба backup=1 → ' + backupUrl);
                        var backupNet = new Lampa.Reguest();
                        backupNet.timeout(timeoutMs);
                        backupNet.silent(
                            backupUrl,
                            function (data2) { finishOk(data2, 'silent+backup'); },
                            function (a2, b2) {
                                var sn2 = extractErrorSnippet(a2);
                                if (sn2) diagLog('NET', 'Backup відповідь ' + (a2 && a2.status ? a2.status : 0) + ': ' + sn2, true);
                                finishErr(a2, b2, 'silent+backup');
                            },
                            opts.post || false,
                            silentParams
                        );
                        return;
                    }
                    finishErr(a, b, 'silent');
                },
                opts.post || false,
                silentParams
            );
        }

        return network;
    }

    /* =========================================================================
     * 5. Парсер пошуку UAKino (POST /index.php?do=search)
     * ========================================================================= */
    function isSearchEmptyHtml(html) {
        var lowHtml = String(html || '').toLowerCase();
        return (
            lowHtml.indexOf('не дав жодних результатів') !== -1 ||
            lowHtml.indexOf('не дав результатів') !== -1 ||
            lowHtml.indexOf('нічого не знайдено') !== -1 ||
            lowHtml.indexOf('не дал никаких результатов') !== -1 ||
            lowHtml.indexOf('ничего не найдено') !== -1
        );
    }

    function parseSearchHtml(html) {
        var results = [];
        var seen = {};
        if (!html || typeof html !== 'string') return results;

        var box = parseHtmlDocument(html);
        var scope = box.querySelector('#dle-content') || box;

        var cards = scope.querySelectorAll('.movie-item.short-item, .movie-item');
        if (!cards || !cards.length) {
            cards = scope.querySelectorAll('.short-story, .short-item');
        }

        for (var i = 0; i < cards.length; i++) {
            var card = cards[i];
            var linkEl = card.querySelector('a.movie-title, .movie-title a, .deck-title a, a[href*=".html"]');
            if (!linkEl) continue;

            var href = absUrl(linkEl.getAttribute('href') || '');
            if (!href) continue;
            // Відфільтровуємо новини та службові сторінки без плеєра
            if (href.indexOf('/news/') !== -1 || href.indexOf('do=search') !== -1) continue;
            if (seen[href]) continue;
            seen[href] = true;

            var titleEl = card.querySelector('.movie-title, .deck-title') || linkEl;
            var title = trimStr(titleEl.textContent || '');
            if (!title) continue;

            var imgEl = card.querySelector('img');
            var poster = '';
            if (imgEl) {
                poster = imgEl.getAttribute('data-src') || imgEl.getAttribute('src') || '';
                poster = absUrl(poster);
            }

            var fullText = trimStr(card.textContent || '');
            var year = extractYear(fullText);

            var qualityEl = card.querySelector('.full-quality, .movie-quality, .quality');
            var quality = qualityEl ? trimStr(qualityEl.textContent || '') : '';

            var descEl = card.querySelector('.deck-desc, .movie-desc, .short-desc, .movie-text, .desc, .full-text, .movie-meta');
            var desc = '';
            if (descEl) {
                desc = trimStr(String(descEl.textContent || '').replace(/\s+/g, ' '));
            }
            if (!desc) {
                var rawCard = String(fullText || '').replace(/\s+/g, ' ');
                if (title) rawCard = rawCard.replace(title, '');
                if (quality) rawCard = rawCard.replace(quality, '');
                desc = trimStr(rawCard);
            }
            if (desc.length > 220) desc = trimStr(desc.slice(0, 220)) + '...';

            var newsId = '';
            var idMatch = href.match(/(?:^|\/)(\d+)-[^\/]+\.html/i);
            if (idMatch) newsId = idMatch[1];

            results.push({
                title: title,
                url: href,
                poster: poster,
                year: year,
                quality: quality,
                description: desc,
                news_id: newsId
            });
        }

        // Спеціальний парсер посилань UAFlix (/category/slug/)
        if (!results.length) {
            var uafixLinkRe = /^\/(?!page\/|tags\/|xfsearch\/|user\/|index)[a-z-]+\/[a-z0-9-]+\/$/;
            var allUafix = scope.querySelectorAll('a[href]');
            for (var ui = 0; ui < allUafix.length; ui++) {
                var ua = allUafix[ui];
                var uHref = absUrl(ua.getAttribute('href') || '');
                if (!uHref || uHref.indexOf('uafix.net') === -1) continue;
                var uPath = '';
                try {
                    uPath = new URL(uHref).pathname;
                } catch (e) {
                    uPath = uHref.replace(/^https?:\/\/[^\/]+/i, '').split('?')[0].split('#')[0];
                }
                if (!uafixLinkRe.test(uPath)) continue;
                if (seen[uHref]) continue;
                var uTitle = trimStr(ua.getAttribute('title') || ua.textContent || '').replace(/\s+/g, ' ');
                if (!uTitle || uTitle.length < 2) continue;
                seen[uHref] = true;
                var upNode = ua.parentNode || ua;
                var uImg = ua.querySelector('img') || (upNode.querySelector ? upNode.querySelector('img') : null);
                var uPoster = uImg ? absUrl(uImg.getAttribute('data-src') || uImg.getAttribute('src') || '') : '';
                var upText = trimStr(String(upNode.textContent || '').replace(/\s+/g, ' '));
                results.push({
                    title: uTitle,
                    url: uHref,
                    poster: uPoster,
                    year: extractYear(upText),
                    quality: '',
                    description: upText !== uTitle ? trimStr(upText.replace(uTitle, '').slice(0, 180)) : '',
                    news_id: uPath
                });
            }
        }

        // Універсальний fallback для інших DLE-сайтів
        if (!results.length) {
            var allLinks = scope.querySelectorAll('a[href*=".html"]');
            for (var li = 0; li < allLinks.length; li++) {
                var a = allLinks[li];
                var lHref = absUrl(a.getAttribute('href') || '');
                if (!lHref || lHref.indexOf('/news/') !== -1 || lHref.indexOf('do=search') !== -1) continue;
                var idM = lHref.match(/(?:^|\/)(\d+)-[^\/]+\.html/i);
                if (!idM) continue;
                if (seen[lHref]) continue;
                var lTitle = trimStr(a.getAttribute('title') || a.textContent || '').replace(/\s+/g, ' ');
                if (!lTitle || lTitle.length < 2) continue;
                seen[lHref] = true;
                var pNode = a.parentNode || a;
                var lImg = a.querySelector('img') || (pNode.querySelector ? pNode.querySelector('img') : null);
                var lPoster = '';
                if (lImg) lPoster = absUrl(lImg.getAttribute('data-src') || lImg.getAttribute('src') || '');
                var pText = trimStr(String(pNode.textContent || '').replace(/\s+/g, ' '));
                results.push({
                    title: lTitle,
                    url: lHref,
                    poster: lPoster,
                    year: extractYear(pText),
                    quality: '',
                    description: pText !== lTitle ? trimStr(pText.replace(lTitle, '').slice(0, 180)) : '',
                    news_id: idM[1]
                });
            }
        }

        return results;
    }

    function stripSeasonFromTitle(title) {
        var s = trimStr(title || '');
        if (!s) return '';
        s = s.replace(/\(\s*\d+(?:\s*[-–—]\s*\d+)?\s*(?:-?[йаия])?\s*(?:сезон|sezon|season)\s*\)/ig, ' ');
        s = s.replace(/\s*[-–—/|•:,]*\s*\d+(?:\s*[-–—]\s*\d+)?\s*(?:-?[йаия])?\s*(?:сезон|sezon|season)\b/ig, ' ');
        s = s.replace(/\s*[-–—/|•:,]*\s*(?:сезон|sezon|season)\s*[#:№-]?\s*\d+\b/ig, ' ');
        s = s.replace(/\s{2,}/g, ' ');
        return trimStr(s.replace(/^[-–—/|•:]+|[-–—/|•:]+$/g, ''));
    }

    function normSearchTitle(title) {
        var s = stripSeasonFromTitle(title).toLowerCase();
        s = s.replace(/['’`"«»„“]/g, '');
        s = s.replace(/[:.,;!?–—\-\/]+/g, ' ');
        s = s.replace(/\s{2,}/g, ' ');
        return trimStr(s);
    }

    function extractSeasonFromSearchItem(item) {
        if (!item) return null;
        var m = String(item.title || '').match(/(\d+)\s*(?:-?[йаия])?\s*(?:сезон|sezon|season)/i);
        if (m) return parseInt(m[1], 10);
        m = String(item.title || '').match(/(?:сезон|sezon|season)\s*[#:№-]?\s*(\d+)/i);
        if (m) return parseInt(m[1], 10);
        m = String(item.url || '').match(/(\d+)[-_](?:sezon|season)/i);
        if (m) return parseInt(m[1], 10);
        return null;
    }

    function groupSearchBySeries(items) {
        var out = [];
        var groupMap = {};
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            var sNum = extractSeasonFromSearchItem(it);
            var baseTitle = stripSeasonFromTitle(it.title) || it.title;
            var key = normSearchTitle(baseTitle);
            if (!key || !sNum) {
                out.push({ isGroup: false, item: it });
                continue;
            }
            if (!groupMap[key]) {
                var grp = {
                    isGroup: true,
                    baseTitle: baseTitle,
                    poster: it.poster || '',
                    description: it.description || '',
                    quality: it.quality || '',
                    year: it.year || '',
                    _score: it._score || 0,
                    seasons: []
                };
                groupMap[key] = grp;
                out.push(grp);
            }
            var g = groupMap[key];
            if (!g.poster && it.poster) g.poster = it.poster;
            if (!g.description && it.description) g.description = it.description;
            if (!g.quality && it.quality) g.quality = it.quality;
            if ((it._score || 0) > g._score) g._score = it._score || 0;
            g.seasons.push({
                season: sNum,
                item: it
            });
        }

        // Розгортаємо групи з 1 сезоном назад у звичайний елемент, а 2+ сортуємо по сезонах
        var finalList = [];
        for (var j = 0; j < out.length; j++) {
            var entry = out[j];
            if (!entry.isGroup) {
                finalList.push(entry);
            } else if (entry.seasons.length === 1) {
                finalList.push({ isGroup: false, item: entry.seasons[0].item });
            } else {
                entry.seasons.sort(function (a, b) { return a.season - b.season; });
                var minY = entry.seasons[0].item.year || '';
                var maxY = entry.seasons[entry.seasons.length - 1].item.year || '';
                entry.yearRange = (minY && maxY && minY !== maxY) ? (minY + '–' + maxY) : (minY || maxY || '');
                finalList.push(entry);
            }
        }
        return finalList;
    }

    function splitSignificantWords(s) {
        var n = normSearchTitle(s || '');
        if (!n) return [];
        var raw = n.split(/\s+/);
        var out = [];
        for (var i = 0; i < raw.length; i++) {
            if (raw[i].length >= 3) out.push(raw[i]);
        }
        return out;
    }

    function countWordOverlap(targetNorm, queryWords) {
        if (!targetNorm || !queryWords.length) return 0;
        var hit = 0;
        for (var i = 0; i < queryWords.length; i++) {
            if (targetNorm.indexOf(queryWords[i]) !== -1) hit++;
        }
        return hit;
    }

    function scoreResults(items, movieTitle, originalTitle, year, isTv) {
        var mt = normSearchTitle(movieTitle || '');
        var ot = normSearchTitle(originalTitle || '');
        var mWords = splitSignificantWords(movieTitle || '');
        var oWords = splitSignificantWords(originalTitle || '');
        var yr = parseInt(trimStr(year || ''), 10) || 0;

        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            var t = normSearchTitle(it.title || '');
            var iy = parseInt(trimStr(it.year || ''), 10) || 0;
            var score = 0;
            var titleHit = false;

            if (mt && t === mt) { score += 120; titleHit = true; }
            else if (ot && t === ot) { score += 110; titleHit = true; }
            else if (mt && t.indexOf(mt) !== -1) { score += 55; titleHit = true; }
            else if (ot && t.indexOf(ot) !== -1) { score += 50; titleHit = true; }
            else if (mt && mt.indexOf(t) !== -1 && t.length >= 4) { score += 30; titleHit = true; }
            else if (ot && ot.indexOf(t) !== -1 && t.length >= 4) { score += 28; titleHit = true; }
            else {
                var mHit = countWordOverlap(t, mWords);
                var oHit = countWordOverlap(t, oWords);
                var mRatio = mWords.length ? (mHit / mWords.length) : 0;
                var oRatio = oWords.length ? (oHit / oWords.length) : 0;
                if (mHit >= 1 && mRatio >= 0.5) { score += Math.round(35 * mRatio); titleHit = true; }
                else if (oHit >= 1 && oRatio >= 0.5) { score += Math.round(32 * oRatio); titleHit = true; }
            }

            if (yr && iy) {
                if (iy === yr) score += 45;
                else if (!isTv && Math.abs(iy - yr) >= 2) score -= 45;
            }
            it._titleHit = titleHit;
            it._score = score;
        }

        items.sort(function (a, b) {
            return (b._score || 0) - (a._score || 0);
        });
        return items;
    }

    function filterRelevantResults(items) {
        var out = [];
        for (var i = 0; i < (items || []).length; i++) {
            if (items[i]._titleHit) out.push(items[i]);
        }
        return out;
    }

    function searchUAKino(query, onOk, onErr) {
        var q = trimStr(query);
        if (!q) {
            onErr('Порожній пошуковий запит');
            return null;
        }

        var cacheKey = 'search:' + q.toLowerCase();
        var cached = cacheGet(cacheKey, 10 * 60 * 1000);
        if (cached) {
            DIAG.state.last_search = 'кеш "' + q + '" → ' + cached.length + ' рез.';
            onOk(cached);
            return null;
        }

        var domains = getDomainList();
        var postBody = 'do=search&subaction=search&story=' + encodeURIComponent(q);

        function handleSearchHtml(html, domain, onNextAttempt) {
            var text = String(html || '');
            if (text.indexOf('cf-browser-verification') !== -1 || text.indexOf('Just a moment...') !== -1) {
                if (typeof onNextAttempt === 'function') {
                    diagLog('SEARCH', 'Cloudflare на ' + domain + ', пробую інший спосіб...', true);
                    onNextAttempt('Cloudflare / перевірка браузера');
                    return;
                }
                DIAG.state.last_search = 'Cloudflare / перевірка браузера';
                diagLog('SEARCH', DIAG.state.last_search, true);
                onErr('Сайт увімкнув перевірку Cloudflare. Автоматичний пошук тимчасово заблоковано.');
                return;
            }
            var items = isSearchEmptyHtml(text) ? [] : parseSearchHtml(text);
            cacheSet(cacheKey, items);
            DIAG.state.last_search = '"' + q + '" → знайдено: ' + items.length;
            diagLog('SEARCH', DIAG.state.last_search);
            onOk(items);
        }

        function tryDomain(idx) {
            var domain = domains[idx];
            var postUrl = domain + '/index.php?do=search';
            var getUrl = domain + '/index.php?do=search&subaction=search&story=' + encodeURIComponent(q);

            function failAll(errMsg) {
                if (idx + 1 < domains.length) {
                    diagLog('SEARCH', 'Помилка на ' + domain + ' (' + errMsg + '), пробую дзеркало...', true);
                    tryDomain(idx + 1);
                    return;
                }
                DIAG.state.last_search = 'помилка: ' + errMsg;
                diagLog('SEARCH', DIAG.state.last_search, true);
                onErr(errMsg);
            }

            function tryDirectGet() {
                diagLog('SEARCH', 'GET напряму → ' + getUrl);
                return httpRequest({
                    url: getUrl,
                    referer: domain + '/',
                    dataType: 'text',
                    noProxy: true
                }, function (html3) {
                    handleSearchHtml(html3, domain, failAll);
                }, function (err3) {
                    failAll(err3);
                });
            }

            function tryProxyGet() {
                diagLog('SEARCH', 'GET через проксі → ' + getUrl);
                return httpRequest({
                    url: getUrl,
                    referer: domain + '/',
                    dataType: 'text'
                }, function (html2) {
                    handleSearchHtml(html2, domain, tryDirectGet);
                }, function (err2) {
                    diagLog('SEARCH', 'GET проксі помилка (' + err2 + '), пробую напряму...', true);
                    tryDirectGet();
                });
            }

            diagLog('SEARCH', 'POST ' + postUrl + ' story="' + q + '"');
            DIAG.state.last_search = 'запит "' + q + '"' + (idx > 0 ? ' (дзеркало ' + domain + ')' : '') + '...';

            return httpRequest({
                url: postUrl,
                post: postBody,
                referer: domain + '/',
                dataType: 'text'
            }, function (html) {
                handleSearchHtml(html, domain, tryProxyGet);
            }, function (errMsg) {
                diagLog('SEARCH', 'POST помилка (' + errMsg + '), пробую GET...', true);
                tryProxyGet();
            });
        }

        return tryDomain(0);
    }

    /* =========================================================================
     * 6. Парсер сторінки фільму та AJAX playlists.php
     * ========================================================================= */
    function parseFilmPageHtml(html, filmUrl) {
        var info = {
            url: filmUrl,
            news_id: '',
            xfield: 'playlist',
            has_ajax_playlist: false,
            embeds: []
        };

        // Пошук div.playlists-ajax з data-news_id
        var ajaxMatch = html.match(/class="[^"]*playlists-ajax[^"]*"[^>]*>/i);
        if (ajaxMatch) {
            var tag = ajaxMatch[0];
            var nid = tag.match(/data-news_id=["'](\d+)["']/i);
            var xf = tag.match(/data-xfield=["']([^"']+)["']/i);
            if (nid) {
                info.news_id = nid[1];
                info.has_ajax_playlist = true;
            }
            if (xf) info.xfield = xf[1];
        }

        // Якщо немає data-news_id — витягуємо з URL
        if (!info.news_id) {
            var urlId = filmUrl.match(/(?:^|\/)(\d+)-[^\/]+\.html/i);
            if (urlId) info.news_id = urlId[1];
        }

        // Парсинг вбудованих iframe (плеєр без ajax playlists)
        // Ігноруємо #overroll (завжди трейлер) та YouTube
        var seenUrls = {};
        var boxRegex = /<div[^>]+class="[^"]*box[^"]*full-text[^"]*"[^>]*>([\s\S]{0,800})/gi;
        var m;
        while ((m = boxRegex.exec(html)) !== null) {
            var chunk = m[1];
            if (/id=["']overroll["']/i.test(chunk)) continue;
            var ifr = chunk.match(/<iframe[^>]+(?:data-src|src)=["']([^"']+)["']/i);
            if (ifr && ifr[1]) {
                var src = absUrl(decodeHtmlEntities(ifr[1]));
                if (src && !isTrailerOrYoutube(src) && !seenUrls[src]) {
                    seenUrls[src] = true;
                    info.embeds.push({
                        voice: 'Основний плеєр',
                        title: 'Дивитись',
                        url: src
                    });
                }
            }
        }

        // Додатковий прохід по всіх iframe поза #overroll
        var iframeRegex = /<iframe[^>]+(?:data-src|src)=["']([^"']+)["'][^>]*>/gi;
        while ((m = iframeRegex.exec(html)) !== null) {
            var iSrc = absUrl(decodeHtmlEntities(m[1]));
            if (!iSrc || isTrailerOrYoutube(iSrc) || seenUrls[iSrc]) continue;
            if (iSrc.indexOf('ashdi') !== -1 || iSrc.indexOf('tortuga') !== -1 ||
                iSrc.indexOf('zetvideo') !== -1 || iSrc.indexOf('hdvb') !== -1 ||
                iSrc.indexOf('player') !== -1 || iSrc.indexOf('vod') !== -1 ||
                iSrc.indexOf('embed') !== -1 || iSrc.indexOf('serial') !== -1) {
                seenUrls[iSrc] = true;
                info.embeds.push({
                    voice: info.embeds.length ? ('Джерело #' + (info.embeds.length + 1)) : 'Основний плеєр',
                    title: 'Дивитись',
                    url: iSrc
                });
            }
        }

        // Перевірка на вбудований playlists-items прямо в HTML сторінки
        if (html.indexOf('playlists-videos') !== -1 && html.indexOf('data-file=') !== -1) {
            var inlineItems = parsePlaylistsAjaxHtml(html);
            if (inlineItems.length) {
                for (var j = 0; j < inlineItems.length; j++) {
                    if (!seenUrls[inlineItems[j].url]) {
                        seenUrls[inlineItems[j].url] = true;
                        info.embeds.push(inlineItems[j]);
                    }
                }
            }
        }

        return info;
    }

    function parseSeasonFromText(text) {
        if (!text) return null;
        var s = String(text);
        var m = s.match(/(\d+)\s*(?:-?[йаия])?\s*(?:сезон|sezon|season)/i);
        if (m) return parseInt(m[1], 10);
        m = s.match(/(?:сезон|sezon|season)\s*[#:№-]?\s*(\d+)/i);
        if (m) return parseInt(m[1], 10);
        m = s.match(/\bS(\d{1,2})(?:E\d{1,3}|\b)/i);
        if (m) return parseInt(m[1], 10);
        return null;
    }

    function parseEpisodeFromText(text) {
        if (!text) return null;
        var s = String(text);
        var m = s.match(/(\d+)\s*(?:-?[йая])?\s*(?:серія|серия|епізод|эпизод|seriya|episode|ep\b)/i);
        if (m) return parseInt(m[1], 10);
        m = s.match(/(?:серія|серия|епізод|эпизод|seriya|episode|ep\b)\s*[#:№.-]?\s*(\d+)/i);
        if (m) return parseInt(m[1], 10);
        m = s.match(/\bE(\d{1,3})\b/i);
        if (m) return parseInt(m[1], 10);
        m = trimStr(s).match(/^(\d{1,3})$/);
        if (m) return parseInt(m[1], 10);
        return null;
    }

    function cleanVoiceAndSeason(rawVoice) {
        var v = trimStr(rawVoice || '');
        var season = parseSeasonFromText(v);
        if (v) {
            var cleaned = v
                .replace(/\s*[-–—/|•]+\s*\d+\s*(?:-?[йаия])?\s*(?:сезон|sezon|season)\s*/ig, ' ')
                .replace(/\s*[-–—/|•]+\s*(?:сезон|sezon|season)\s*[#:№-]?\s*\d+\s*/ig, ' ')
                .replace(/\(\s*\d+\s*(?:-?[йаия])?\s*(?:сезон|sezon|season)\s*\)/ig, ' ')
                .replace(/\s{2,}/g, ' ');
            cleaned = trimStr(cleaned.replace(/^[-–—/|•]+|[-–—/|•]+$/g, ''));
            if (cleaned) v = cleaned;
        }
        return { voice: v || 'Озвучення', season: season };
    }

    function parsePlaylistsAjaxHtml(rawHtml) {
        var items = [];
        if (!rawHtml || typeof rawHtml !== 'string') return items;

        var box = parseHtmlDocument(rawHtml);

        // Карта id -> назва табу (озвучка / сезон)
        var voiceMap = {};
        var tabLists = box.querySelectorAll('.playlists-lists .playlists-items, .playlists-items');
        for (var t = 0; t < tabLists.length; t++) {
            var tabLis = tabLists[t].querySelectorAll('li[data-id]');
            for (var i = 0; i < tabLis.length; i++) {
                var vli = tabLis[i];
                var vid = trimStr(vli.getAttribute('data-id') || '');
                var vname = trimStr(vli.textContent || '');
                if (vid && vname && !voiceMap[vid]) voiceMap[vid] = vname;
            }
        }

        var videoLis = box.querySelectorAll('.playlists-videos li[data-file], li[data-file]');
        var seen = {};
        for (var j = 0; j < videoLis.length; j++) {
            var li = videoLis[j];
            var fileUrl = absUrl(decodeHtmlEntities(li.getAttribute('data-file') || ''));
            if (!fileUrl || isTrailerOrYoutube(fileUrl)) continue;

            var idAttr = trimStr(li.getAttribute('data-id') || '');
            var dataVoice = trimStr(li.getAttribute('data-voice') || '');
            var mappedLabels = [];

            if (idAttr && voiceMap[idAttr]) {
                mappedLabels.push(voiceMap[idAttr]);
            }
            if (idAttr && idAttr.indexOf('_') !== -1) {
                var parts = idAttr.split('_');
                var acc = '';
                for (var p = 0; p < parts.length; p++) {
                    acc = p === 0 ? parts[p] : (acc + '_' + parts[p]);
                    if (voiceMap[acc] && mappedLabels.indexOf(voiceMap[acc]) === -1) {
                        mappedLabels.unshift(voiceMap[acc]);
                    }
                }
            }

            var rawVoice = dataVoice || (mappedLabels.length ? mappedLabels.join(' • ') : '');
            var epTitle = trimStr(li.textContent || '') || 'Дивитись';

            var parsedVS = cleanVoiceAndSeason(rawVoice);
            var voiceName = parsedVS.voice;
            var seasonNum = parseSeasonFromText(epTitle) || parsedVS.season || null;
            if (!seasonNum && mappedLabels.length) {
                for (var ml = 0; ml < mappedLabels.length; ml++) {
                    var ms = parseSeasonFromText(mappedLabels[ml]);
                    if (ms) { seasonNum = ms; break; }
                }
            }
            var epNum = parseEpisodeFromText(epTitle);

            // Якщо вказано тільки назву "Сезон 1" без слова "озвучення", не губимо її
            if (/^\d+\s*(?:сезон|season|sezon)$/i.test(trimStr(voiceName))) {
                voiceName = 'Основне озвучення';
            }

            var key = voiceName + '|' + (seasonNum || 0) + '|' + (epNum || 0) + '|' + epTitle + '|' + fileUrl;
            if (seen[key]) continue;
            seen[key] = true;

            items.push({
                voice: voiceName,
                rawVoice: rawVoice || voiceName,
                season: seasonNum,
                episode: epNum,
                title: epTitle,
                url: fileUrl
            });
        }

        // Якщо є хоч одна серія — сортуємо за сезоном і номером серії
        items.sort(function (a, b) {
            if (a.voice !== b.voice) return 0;
            var sa = a.season || 0;
            var sb = b.season || 0;
            if (sa !== sb) return sa - sb;
            var ea = a.episode || 0;
            var eb = b.episode || 0;
            if (ea !== eb) return ea - eb;
            return 0;
        });

        return items;
    }

    function loadFilmSources(filmUrl, onOk, onErr) {
        var cacheKey = 'film:' + filmUrl;
        var cached = cacheGet(cacheKey, 10 * 60 * 1000);
        if (cached) {
            DIAG.state.last_film_page = 'кеш → ' + cached.length + ' вар.';
            onOk(cached);
            return null;
        }

        DIAG.state.last_film_page = 'завантаження ' + filmUrl;
        diagLog('FILM', 'GET ' + filmUrl);

        return httpRequest({
            url: filmUrl,
            referer: getDomain() + '/',
            dataType: 'text'
        }, function (html) {
            var pageInfo = parseFilmPageHtml(String(html || ''), filmUrl);
            DIAG.state.last_film_page = 'OK (news_id=' + (pageInfo.news_id || '—') + ', embeds=' + pageInfo.embeds.length + ', ajax=' + pageInfo.has_ajax_playlist + ')';
            diagLog('FILM', DIAG.state.last_film_page);

            if (pageInfo.news_id && (pageInfo.has_ajax_playlist || !pageInfo.embeds.length)) {
                var ajaxUrl = getDomain() + '/engine/ajax/playlists.php?news_id=' +
                    encodeURIComponent(pageInfo.news_id) +
                    '&xfield=' + encodeURIComponent(pageInfo.xfield || 'playlist') +
                    '&time=' + Date.now();

                diagLog('PLAYLIST', 'GET ' + ajaxUrl + ' (Referer: ' + filmUrl + ')');
                DIAG.state.last_playlist = 'запит...';

                httpRequest({
                    url: ajaxUrl,
                    referer: filmUrl,
                    isAjax: true,
                    dataType: 'text'
                }, function (respText) {
                    var ajaxHtml = '';
                    try {
                        var json = (typeof respText === 'object' && respText !== null) ? respText : JSON.parse(respText);
                        ajaxHtml = json && json.response ? String(json.response) : '';
                    } catch (e) {
                        ajaxHtml = String(respText || '');
                    }

                    var ajaxItems = parsePlaylistsAjaxHtml(ajaxHtml);
                    if (ajaxItems.length) {
                        DIAG.state.last_playlist = 'OK (' + ajaxItems.length + ' еп./озвучень)';
                        diagLog('PLAYLIST', DIAG.state.last_playlist);
                        cacheSet(cacheKey, ajaxItems);
                        onOk(ajaxItems);
                    } else if (pageInfo.embeds.length) {
                        DIAG.state.last_playlist = 'порожньо, використано embeds (' + pageInfo.embeds.length + ')';
                        diagLog('PLAYLIST', DIAG.state.last_playlist);
                        cacheSet(cacheKey, pageInfo.embeds);
                        onOk(pageInfo.embeds);
                    } else {
                        DIAG.state.last_playlist = 'порожня відповідь (0 джерел)';
                        diagLog('PLAYLIST', DIAG.state.last_playlist, true);
                        onErr('На сторінці не знайдено доступних озвучень або плеєра.');
                    }
                }, function (errMsg) {
                    if (pageInfo.embeds.length) {
                        DIAG.state.last_playlist = 'помилка AJAX, використано embeds (' + pageInfo.embeds.length + ')';
                        diagLog('PLAYLIST', DIAG.state.last_playlist);
                        cacheSet(cacheKey, pageInfo.embeds);
                        onOk(pageInfo.embeds);
                    } else {
                        DIAG.state.last_playlist = 'помилка: ' + errMsg;
                        diagLog('PLAYLIST', DIAG.state.last_playlist, true);
                        onErr('Не вдалося отримати список озвучень: ' + errMsg);
                    }
                });
            } else if (pageInfo.embeds.length) {
                DIAG.state.last_playlist = 'без AJAX, прямі embeds (' + pageInfo.embeds.length + ')';
                cacheSet(cacheKey, pageInfo.embeds);
                onOk(pageInfo.embeds);
            } else {
                onErr('Не знайдено плеєр на сторінці фільму.');
            }
        }, function (errMsg) {
            DIAG.state.last_film_page = 'помилка: ' + errMsg;
            diagLog('FILM', DIAG.state.last_film_page, true);
            onErr('Не вдалося завантажити сторінку фільму: ' + errMsg);
        });
    }

    /* =========================================================================
     * 7. Екстрактор Playerjs / Ashdi (Варіант B — прямий потік для Lampa Player)
     * ========================================================================= */
    function parseQualityString(str) {
        var map = {};
        var list = [];
        if (!str || typeof str !== 'string') return { url: '', quality: map, list: list };

        var cleaned = fixAshdiTypo(str);
        // Формат: [720p]https://...,[1080p]https://...
        if (/\[[^\]]+\]\s*https?:\/\//i.test(cleaned)) {
            var parts = cleaned.split(',');
            for (var i = 0; i < parts.length; i++) {
                var pm = trimStr(parts[i]).match(/^\[([^\]]+)\]\s*(https?:\/\/\S+)/i);
                if (pm) {
                    var label = trimStr(pm[1]);
                    var u = trimStr(pm[2]);
                    map[label] = u;
                    list.push({ label: label, url: u });
                }
            }
            if (list.length) {
                // Обираємо найкращу якість за порядком 1080p/2160p/720p
                var best = list[list.length - 1];
                for (var j = 0; j < list.length; j++) {
                    if (/1080|fhd/i.test(list[j].label)) { best = list[j]; break; }
                }
                return { url: best.url, quality: map, list: list };
            }
        }

        // Якщо це прямий URL (наприклад .m3u8 або .mp4)
        var urlMatch = cleaned.match(/https?:\/\/[^\s"'<>]+(?:\.m3u8|\.mp4)[^\s"'<>]*/i);
        if (urlMatch) {
            return { url: urlMatch[0], quality: {}, list: [{ label: 'Auto', url: urlMatch[0] }] };
        }

        if (/^https?:\/\//i.test(cleaned)) {
            return { url: cleaned, quality: {}, list: [{ label: 'Auto', url: cleaned }] };
        }

        return { url: '', quality: {}, list: [] };
    }

    function parseSubtitlesField(html) {
        var subs = [];
        var sm = html.match(/subtitle\s*:\s*["']([^"']+)["']/i);
        if (!sm || !sm[1]) return subs;
        var parts = sm[1].split(',');
        for (var i = 0; i < parts.length; i++) {
            var m = trimStr(parts[i]).match(/^\[([^\]]+)\]\s*(https?:\/\/\S+)/i);
            if (m) {
                subs.push({ label: trimStr(m[1]), url: trimStr(m[2]) });
            }
        }
        return subs;
    }

    function flattenPlayerTree(node, prefix, out) {
        if (!node) return;
        if (Array.isArray(node)) {
            for (var i = 0; i < node.length; i++) {
                flattenPlayerTree(node[i], prefix, out);
            }
            return;
        }
        if (typeof node === 'object') {
            var title = trimStr(node.title || node.name || '');
            var nextPrefix = prefix ? (title ? prefix + ' / ' + title : prefix) : title;
            if (node.folder && Array.isArray(node.folder)) {
                flattenPlayerTree(node.folder, nextPrefix, out);
            } else if (node.file && typeof node.file === 'string') {
                var qInfo = parseQualityString(node.file);
                if (qInfo.url) {
                    out.push({
                        title: nextPrefix || 'Відео',
                        url: qInfo.url,
                        quality: qInfo.quality,
                        qualityList: qInfo.list
                    });
                }
            }
        }
    }

    function decodePlayerjsFile(file) {
        if (!/^#2/.test(file)) return null;
        if (typeof atob !== 'function') return null;
        var s = file.slice(2).replace(/\\\//g, '/');

        function isTrash(chunk) {
            try {
                return /^[a-z]{2,12}_[0-9a-f]{16,64}$/i.test(atob(chunk));
            } catch (e) {
                return false;
            }
        }

        function removeOne() {
            var runs = [];
            var re = /\/\/([A-Za-z0-9+]+={0,2})/g;
            var m;
            while ((m = re.exec(s)) !== null) {
                runs.push({ at: m.index, run: m[1] });
                re.lastIndex = m.index + 1;
            }
            var i, r, len;
            for (i = 0; i < runs.length; i++) {
                r = runs[i];
                if (/=$/.test(r.run) && isTrash(r.run)) {
                    s = s.slice(0, r.at) + s.slice(r.at + 2 + r.run.length);
                    return true;
                }
            }
            for (i = 0; i < runs.length; i++) {
                r = runs[i];
                for (len = r.run.length - (r.run.length % 4); len >= 8; len -= 4) {
                    if (isTrash(r.run.slice(0, len))) {
                        s = s.slice(0, r.at) + s.slice(r.at + 2 + len);
                        return true;
                    }
                }
            }
            return false;
        }

        for (var guard = 0; guard < 200 && removeOne(); guard++) {}
        var out = '';
        try {
            out = decodeURIComponent(escape(atob(s)));
        } catch (e) {
            return null;
        }
        return /^\s*(\[|https?:|\{)/.test(out) ? out : null;
    }

    function extractJsField(html, key) {
        var re = new RegExp('[\\s,{]' + key + '\\s*:\\s*([\'"])((?:\\\\.|(?!\\1)[\\s\\S])*)\\1');
        var m = html.match(re);
        if (!m) return null;
        return m[2].replace(/\\(.)/g, function (s, c) {
            return c === 'n' ? '\n' : c;
        });
    }

    function extractPlayerjsData(embedHtml) {
        var result = {
            entries: [],
            subtitles: parseSubtitlesField(embedHtml)
        };

        // 1. Пошук file:'...' або file:"..." (включаючи #2 Base64 Playerjs)
        var raw = extractJsField(embedHtml, 'file');
        if (!raw) {
            var fileMatch = embedHtml.match(/file\s*:\s*(['"])([\s\S]*?)\1\s*(?:,|\})/i);
            raw = (fileMatch && fileMatch[2]) ? fileMatch[2] : '';
        }
        if (raw) {
            raw = trimStr(raw);
            if (raw.indexOf('#2') === 0) {
                var decoded = decodePlayerjsFile(raw);
                if (decoded) {
                    diagLog('PLAYER', 'Декодовано #2 Playerjs');
                    raw = trimStr(decoded);
                }
            }
            if (raw.charAt(0) === '[') {
                try {
                    var parsed = JSON.parse(raw);
                    flattenPlayerTree(parsed, '', result.entries);
                } catch (e) {
                    // Спроба парсити як [720p]url,[1080p]url
                    var qFallback = parseQualityString(raw);
                    if (qFallback.url) {
                        result.entries.push({
                            title: 'Відео',
                            url: qFallback.url,
                            quality: qFallback.quality,
                            qualityList: qFallback.list
                        });
                    }
                }
            } else {
                var qDirect = parseQualityString(raw);
                if (qDirect.url) {
                    result.entries.push({
                        title: 'Відео',
                        url: qDirect.url,
                        quality: qDirect.quality,
                        qualityList: qDirect.list
                    });
                }
            }
        }

        // 2. Пошук прямого .m3u8 у скрипті, якщо file: не знайшовся
        if (!result.entries.length) {
            var m3u8Match = embedHtml.match(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/i);
            if (m3u8Match) {
                var u = fixAshdiTypo(m3u8Match[0].replace(/\\\//g, '/'));
                result.entries.push({
                    title: 'HLS Потік',
                    url: u,
                    quality: {},
                    qualityList: [{ label: 'Auto (HLS)', url: u }]
                });
            }
        }

        // 3. Пошук прямого .mp4
        if (!result.entries.length) {
            var mp4Match = embedHtml.match(/https?:\/\/[^\s"'<>\\]+\.mp4[^\s"'<>\\]*/i);
            if (mp4Match) {
                var mp4 = fixAshdiTypo(mp4Match[0].replace(/\\\//g, '/'));
                result.entries.push({
                    title: 'MP4 Відео',
                    url: mp4,
                    quality: {},
                    qualityList: [{ label: 'MP4', url: mp4 }]
                });
            }
        }

        return result;
    }

    function resolveStream(embedUrl, filmUrl, onOk, onErr) {
        var target = absUrl(embedUrl);
        if (!target) {
            onErr('Порожнє посилання на плеєр');
            return null;
        }

        // Якщо це вже прямий відеопотік
        if (/\.(m3u8|mp4)(\?|$)/i.test(target)) {
            onOk({
                entries: [{ title: 'Відео', url: target, quality: {}, qualityList: [{ label: 'Auto', url: target }] }],
                subtitles: [],
                embedUrl: target
            });
            return null;
        }

        diagLog('PLAYER', 'Отримання потоку з ' + target);
        return httpRequest({
            url: target,
            referer: filmUrl || (getDomain() + '/'),
            dataType: 'text'
        }, function (html) {
            var extracted = extractPlayerjsData(String(html || ''));
            if (extracted.entries.length) {
                extracted.embedUrl = target;
                diagLog('PLAYER', 'Знайдено потоків: ' + extracted.entries.length);
                onOk(extracted);
            } else {
                var htmlSnip = String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
                htmlSnip = trimStr(htmlSnip);
                if (htmlSnip.length > 120) htmlSnip = htmlSnip.slice(0, 120) + '...';
                diagLog('PLAYER', 'Не вдалося витягнути прямий URL з ' + target + (htmlSnip ? ' | HTML: ' + htmlSnip : ''), true);
                onErr('Не вдалося отримати прямий потік (.m3u8/.mp4) з плеєра сайту.', target);
            }
        }, function (errMsg) {
            diagLog('PLAYER', 'Проксі помилка для плеєра: ' + errMsg + '; пробую напряму...', true);
            httpRequest({
                url: target,
                referer: filmUrl || (getDomain() + '/'),
                dataType: 'text',
                noProxy: true
            }, function (html2) {
                var extracted2 = extractPlayerjsData(String(html2 || ''));
                if (extracted2.entries.length) {
                    extracted2.embedUrl = target;
                    diagLog('PLAYER', 'Прямий запит OK! Потоків: ' + extracted2.entries.length);
                    onOk(extracted2);
                } else {
                    diagLog('PLAYER', 'Прямий запит без потоків з ' + target, true);
                    onErr('Не вдалося отримати прямий потік (.m3u8/.mp4) з плеєра сайту.', target);
                }
            }, function (errMsg2) {
                diagLog('PLAYER', 'Прямий запит також не вдався: ' + errMsg2, true);
                onErr('Плеєр блокує запит через проксі (' + errMsg + ') та напряму (' + errMsg2 + '). Спробуйте відкрити вебплеєр (iframe).', target);
            });
        });
    }

    /* =========================================================================
     * 8. Запуск відтворення (Lampa.Player + резервний варіант)
     * ========================================================================= */
    function getTimelineFor(hash) {
        try {
            if (typeof Lampa !== 'undefined' && Lampa.Timeline && typeof Lampa.Timeline.view === 'function' && hash) {
                return Lampa.Timeline.view(hash);
            }
        } catch (e) {}
        return undefined;
    }

    function launchLampaPlayer(entry, movieTitle, subtitles, playlistEntries, meta) {
        var hash = meta && meta.hash ? meta.hash : '';
        var timeline = getTimelineFor(hash);
        var playObj = {
            url: entry.url,
            title: movieTitle || entry.title || PLUGIN_NAME,
            quality: entry.quality && Object.keys(entry.quality).length ? entry.quality : undefined,
            subtitles: subtitles && subtitles.length ? subtitles : undefined,
            timeline: timeline,
            poster: meta && meta.poster ? meta.poster : undefined
        };

        var queue = [];
        if (meta && meta.lazyQueue && meta.lazyQueue.length) {
            queue = meta.lazyQueue;
        } else if (playlistEntries && playlistEntries.length) {
            for (var i = 0; i < playlistEntries.length; i++) {
                queue.push({
                    url: playlistEntries[i].url,
                    title: playlistEntries[i].title || movieTitle,
                    quality: playlistEntries[i].quality && Object.keys(playlistEntries[i].quality).length ? playlistEntries[i].quality : undefined,
                    subtitles: subtitles && subtitles.length ? subtitles : undefined
                });
            }
        } else {
            queue.push(playObj);
        }

        DIAG.state.last_player = 'Lampa.Player: ' + String(entry.url).slice(0, 80);
        diagLog('PLAYER', DIAG.state.last_player);

        try {
            var prevCtrl = (Lampa.Controller && typeof Lampa.Controller.enabled === 'function')
                ? (Lampa.Controller.enabled().name || 'content')
                : 'content';
            Lampa.Player.play(playObj);
            if (typeof Lampa.Player.callback === 'function') {
                Lampa.Player.callback(function () {
                    try { Lampa.Controller.toggle(prevCtrl); } catch (e) {}
                });
            }
            Lampa.Player.playlist(queue);
            if (meta && typeof meta.onLaunched === 'function') {
                meta.onLaunched();
            }
        } catch (e) {
            DIAG.state.last_player = 'Помилка запуску Lampa.Player: ' + e.message;
            diagLog('PLAYER', DIAG.state.last_player, true);
            notify('Помилка запуску плеєра: ' + e.message);
        }
    }

    function openFallbackModal(embedUrl, reason) {
        DIAG.state.last_player = 'Fallback modal: ' + embedUrl;
        var mode = getPlayMode();

        var html = $(
            '<div style="padding:1em 0;line-height:1.45;">' +
                '<div style="margin-bottom:0.8em;">' + escapeHtml(reason || 'Прямий відеопотік недоступний.') + '</div>' +
                '<div style="opacity:0.75;font-size:0.9em;margin-bottom:1em;">' +
                    'Деякі сайти надсилають заголовок <b>X-Frame-Options: SAMEORIGIN</b>, тому вбудований iframe може бути заблокований WebView. ' +
                    'Ви можете спробувати відкрити вебплеєр у вікні або перевірити діагностику.' +
                '</div>' +
                '<div style="font-size:0.82em;word-break:break-all;opacity:0.7;margin-bottom:1em;">' + escapeHtml(embedUrl) + '</div>' +
            '</div>'
        );

        var items = [];
        if (mode !== 'player_only') {
            items.push({ title: 'Спробувати відкрити вебплеєр (iframe)', action: 'iframe' });
        }
        items.push({ title: 'Показати діагностику', action: 'diag' });
        items.push({ title: 'Закрити', action: 'close' });

        Lampa.Select.show({
            title: 'UAKino — резервний запуск',
            items: items,
            onSelect: function (item) {
                if (item.action === 'iframe') {
                    openIframeModal(embedUrl);
                } else if (item.action === 'diag') {
                    showDiagnosticsModal();
                } else {
                    Lampa.Controller.toggle('content');
                }
            },
            onBack: function () {
                Lampa.Controller.toggle('content');
            }
        });
    }

    function openIframeModal(url) {
        var box = $(
            '<div style="width:100%;height:70vh;background:#000;position:relative;">' +
                '<iframe src="' + escapeHtml(url) + '" ' +
                    'style="width:100%;height:100%;border:0;" ' +
                    'allow="autoplay; fullscreen; encrypted-media; picture-in-picture" ' +
                    'allowfullscreen="allowfullscreen"></iframe>' +
            '</div>'
        );
        Lampa.Modal.open({
            title: 'UAKino — Вебплеєр (експериментально)',
            html: box,
            size: 'full',
            onBack: function () {
                Lampa.Modal.close();
                Lampa.Controller.toggle('content');
            }
        });
    }

    /* =========================================================================
     * 9. Модальне вікно діагностики
     * ========================================================================= */
    function showDiagnosticsModal() {
        var s = DIAG.state;
        var rows = [
            ['Версія плагіна', PLUGIN_VERSION],
            ['JavaScript завантажено', s.js_loaded ? 'Так' : 'Ні'],
            ['Ініціалізація завершена', s.init_done ? 'Так' : 'Ні'],
            ['API Lampa', s.lampa_api],
            ['Компонент зареєстровано', s.component_registered ? 'Так (' + PLUGIN_ID + ')' : 'Ні'],
            ['Пункт головного меню', s.menu_added ? 'Так' : 'Ні'],
            ['Подія картки фільму', s.card_event_fired ? 'Так' : 'Ще не відкривалась'],
            ['Кнопка в картці', s.card_button_added ? 'Так' : 'Ще не додавалась'],
            ['Платформа / native', s.platform_info],
            ['Власний проксі', s.proxy_url],
            ['Транспорт мережі', s.last_transport],
            ['Останній пошук', s.last_search],
            ['Сторінка фільму', s.last_film_page],
            ['Плейлист / озвучення', s.last_playlist],
            ['Плеєр', s.last_player]
        ];

        var htmlStr = '<div style="font-size:0.9em;line-height:1.5;">';
        for (var i = 0; i < rows.length; i++) {
            htmlStr += '<div style="margin-bottom:0.35em;"><b>' + escapeHtml(rows[i][0]) + ':</b> ' + escapeHtml(rows[i][1]) + '</div>';
        }
        htmlStr += '<div style="margin-top:0.8em;margin-bottom:0.3em;"><b>Журнал подій:</b></div>';
        htmlStr += '<div style="background:rgba(0,0,0,0.35);padding:0.6em;border-radius:0.4em;font-family:monospace;font-size:0.8em;max-height:14em;overflow:auto;">';
        for (var j = DIAG.logs.length - 1; j >= 0; j--) {
            htmlStr += '<div>' + escapeHtml(DIAG.logs[j]) + '</div>';
        }
        htmlStr += '</div></div>';

        Lampa.Modal.open({
            title: 'UAKino — Діагностика',
            html: $(htmlStr),
            size: 'large',
            onBack: function () {
                Lampa.Modal.close();
                Lampa.Controller.toggle('content');
            }
        });
    }

    /* =========================================================================
     * 9b. Стилі інтерфейсу UAKino (TV / LG webOS / Mobile)
     * ========================================================================= */
    function makeHash(str) {
        try {
            if (typeof Lampa !== 'undefined' && Lampa.Utils && typeof Lampa.Utils.hash === 'function') {
                return Lampa.Utils.hash(String(str || ''));
            }
        } catch (e) {}
        var h = 0;
        var s = String(str || '');
        for (var i = 0; i < s.length; i++) {
            h = ((h << 5) - h) + s.charCodeAt(i);
            h |= 0;
        }
        return 'uk_' + Math.abs(h);
    }

    function loadWatchHistoryMap() {
        try {
            var raw = getStorage(STORAGE.history, {});
            if (raw && typeof raw === 'object') return raw;
        } catch (e) {}
        return {};
    }

    function makeEpisodeWatchKey(film, src) {
        var fUrl = (film && film.url) ? film.url : '';
        var s = src && src.season ? src.season : 0;
        var e = src && src.episode ? src.episode : 0;
        if (s || e) return fUrl + '|s' + s + '|e' + e;
        return fUrl + '|' + (src && src.title ? src.title : 'movie');
    }

    function isEpisodeWatched(film, src) {
        var map = loadWatchHistoryMap();
        return !!map[makeEpisodeWatchKey(film, src)];
    }

    function makeSeriesIdentityKey(movieObj, fallbackTitle) {
        if (movieObj && movieObj.id) return 'tmdb:' + movieObj.id;
        var norm = normSearchTitle(fallbackTitle || '');
        if (norm) return 'title:' + norm;
        return '';
    }

    function loadLastWatchedMap() {
        try {
            var raw = getStorage(STORAGE.last_watched, {});
            if (raw && typeof raw === 'object') return raw;
        } catch (e) {}
        return {};
    }

    function fetchTmdbSimilar(movieObj, page, endpoint, onDone) {
        if (!movieObj || !movieObj.id) {
            onDone([], 0);
            return;
        }
        var isTv = !!(movieObj.original_name || movieObj.name || movieObj.first_air_date);
        var kind = isTv ? 'tv' : 'movie';
        var ep = endpoint || 'similar';
        var p = page || 1;
        var cKey = 'tmdb_sim:' + kind + ':' + movieObj.id + ':' + ep + ':' + p;
        var cached = cacheGet(cKey, 30 * 60 * 1000);
        if (cached) {
            onDone(cached.results, cached.totalPages);
            return;
        }
        try {
            if (typeof Lampa !== 'undefined' && Lampa.Api && Lampa.Api.sources && Lampa.Api.sources.tmdb && typeof Lampa.Api.sources.tmdb.get === 'function') {
                Lampa.Api.sources.tmdb.get(kind + '/' + movieObj.id + '/' + ep, { page: p }, function (data) {
                    var results = (data && data.results) ? data.results : [];
                    var totalPages = (data && data.total_pages) ? data.total_pages : 0;
                    cacheSet(cKey, { results: results, totalPages: totalPages });
                    onDone(results, totalPages);
                }, function () {
                    onDone([], 0);
                });
                return;
            }
        } catch (err) {}
        onDone([], 0);
    }

    function getLastWatched(movieObj, fallbackTitle) {
        var key = makeSeriesIdentityKey(movieObj, fallbackTitle);
        if (!key) return null;
        var map = loadLastWatchedMap();
        return map[key] || null;
    }

    function getEpisodeProgress(film, src) {
        var watched = isEpisodeWatched(film, src);
        var percent = 0;
        try {
            var tl = getTimelineFor(makeHash(makeEpisodeWatchKey(film, src)));
            if (tl && typeof tl.percent === 'number' && tl.percent > 0) {
                percent = Math.min(100, Math.round(tl.percent));
            }
        } catch (e) {}
        return {
            watched: watched || percent >= 85,
            percent: percent
        };
    }

    function recordWatchHistory(movieObj, film, src, seriesTitle) {
        try {
            var map = loadWatchHistoryMap();
            var key = makeEpisodeWatchKey(film, src);
            map[key] = Date.now();
            var keys = Object.keys(map);
            if (keys.length > 200) {
                keys.sort(function (a, b) { return (map[a] || 0) - (map[b] || 0); });
                for (var i = 0; i < keys.length - 200; i++) delete map[keys[i]];
            }
            setStorage(STORAGE.history, map);
        } catch (e) {}

        // Запам'ятовуємо останню серію, сезон та озвучення для швидкого продовження
        try {
            var sKey = makeSeriesIdentityKey(movieObj, seriesTitle || (film && film.title ? film.title : ''));
            if (sKey && film && film.url) {
                var lwMap = loadLastWatchedMap();
                lwMap[sKey] = {
                    filmUrl: film.url,
                    filmTitle: film.title || '',
                    voice: (src && src.voice) ? src.voice : '',
                    season: (src && src.season) ? src.season : 0,
                    episode: (src && src.episode) ? src.episode : 0,
                    epTitle: (src && src.title) ? src.title : '',
                    time: Date.now()
                };
                var lwKeys = Object.keys(lwMap);
                if (lwKeys.length > 100) {
                    lwKeys.sort(function (a, b) { return ((lwMap[a] && lwMap[a].time) || 0) - ((lwMap[b] && lwMap[b].time) || 0); });
                    for (var li = 0; li < lwKeys.length - 100; li++) delete lwMap[lwKeys[li]];
                }
                setStorage(STORAGE.last_watched, lwMap);
            }
        } catch (e) {}

        // Додаємо картку у штатну «Історію» Lampa
        try {
            if (movieObj && typeof Lampa !== 'undefined' && Lampa.Favorite && typeof Lampa.Favorite.add === 'function') {
                Lampa.Favorite.add('history', movieObj, 100);
                diagLog('HISTORY', 'Додано в історію Lampa: ' + (movieObj.title || movieObj.name || ''));
            }
        } catch (e) {
            diagLog('HISTORY', 'Не вдалося додати в історію Lampa: ' + e.message, true);
        }
    }

    function tmdbImgUrl(path, size) {
        if (!path) return '';
        if (/^https?:\/\//i.test(path)) return path;
        var sz = size || 'w300';
        try {
            if (typeof Lampa !== 'undefined' && Lampa.TMDB && typeof Lampa.TMDB.image === 'function') {
                return Lampa.TMDB.image('t/p/' + sz + path);
            }
        } catch (e) {}
        return 'https://image.tmdb.org/t/p/' + sz + path;
    }

    function getPreferredQuality() {
        var q = trimStr(getStorage(STORAGE.quality, 'ask'));
        if (!q) q = 'ask';
        return q;
    }

    function getQualityLabel(val) {
        if (val === '2160') return '2160p (4K)';
        if (val === '1080') return '1080p';
        if (val === '720') return '720p';
        if (val === '480') return '480p';
        return 'Питати';
    }

    function pickPreferredQuality(qualityList, pref) {
        if (!qualityList || !qualityList.length) return null;
        if (!pref || pref === 'ask') return null;
        var i;
        for (i = 0; i < qualityList.length; i++) {
            if (String(qualityList[i].label || '').indexOf(pref) !== -1) {
                return qualityList[i];
            }
        }
        // Fallback: найвища доступна якість
        return qualityList[qualityList.length - 1];
    }

    function getFallbackThumb(movieObj, film) {
        if (movieObj && movieObj.backdrop_path) return tmdbImgUrl(movieObj.backdrop_path, 'w300');
        if (movieObj && movieObj.poster_path) return tmdbImgUrl(movieObj.poster_path, 'w300');
        if (film && film.poster) return film.poster;
        return '';
    }

    function fetchTmdbSeasonMap(movieObj, seasonNum, onDone) {
        if (!movieObj || !movieObj.id || !seasonNum || seasonNum < 1) {
            onDone({});
            return;
        }
        var isTv = !!(movieObj.original_name || movieObj.name || movieObj.first_air_date);
        if (!isTv) {
            onDone({});
            return;
        }
        var cKey = 'tmdb_s:' + movieObj.id + ':' + seasonNum;
        var cached = cacheGet(cKey, 60 * 60 * 1000);
        if (cached) {
            onDone(cached);
            return;
        }
        try {
            if (typeof Lampa !== 'undefined' && Lampa.Api && Lampa.Api.sources && Lampa.Api.sources.tmdb && typeof Lampa.Api.sources.tmdb.get === 'function') {
                Lampa.Api.sources.tmdb.get('tv/' + movieObj.id + '/season/' + seasonNum, {}, function (data) {
                    var map = {};
                    var eps = data && data.episodes ? data.episodes : [];
                    for (var i = 0; i < eps.length; i++) {
                        var ep = eps[i];
                        var num = ep.episode_number;
                        if (num) {
                            map[num] = {
                                still: ep.still_path ? tmdbImgUrl(ep.still_path, 'w300') : '',
                                name: ep.name || '',
                                overview: ep.overview || '',
                                air_date: ep.air_date || '',
                                runtime: ep.runtime || 0
                            };
                        }
                    }
                    cacheSet(cKey, map);
                    onDone(map);
                }, function () {
                    onDone({});
                });
                return;
            }
        } catch (e) {}
        onDone({});
    }

    function ensureStyles() {
        try {
            var cssText = [
                '.uakino-root { padding: 0.6em 1.2em 2.5em; box-sizing: border-box; width: 100%; }',
                '.uakino-header { display: -webkit-flex; display: flex; -webkit-align-items: center; align-items: center; -webkit-justify-content: space-between; justify-content: space-between; -webkit-flex-wrap: wrap; flex-wrap: wrap; gap: 0.6em; margin-bottom: 0.9em; padding-bottom: 0.7em; border-bottom: 1px solid rgba(255,255,255,0.14); }',
                '.uakino-toolbar { display: -webkit-flex; display: flex; -webkit-align-items: center; align-items: center; -webkit-flex-wrap: wrap; flex-wrap: wrap; gap: 0.5em; margin-bottom: 0.9em; }',
                '.uakino-seasons { display: -webkit-flex; display: flex; -webkit-align-items: center; align-items: center; -webkit-flex-wrap: wrap; flex-wrap: wrap; gap: 0.45em; margin-bottom: 0.9em; }',
                '.uakino-chip { display: inline-block; padding: 0.48em 0.95em; margin: 0 0.4em 0.4em 0; border-radius: 0.5em; background: rgba(255,255,255,0.12); color: #fff; border: 2px solid rgba(255,255,255,0.18); font-size: 0.88em; font-weight: 500; cursor: pointer; }',
                '.uakino-chip.is-active { background: #1e88e5; border-color: #64b5f6; font-weight: 600; }',
                '.uakino-chip.focus, .uakino-chip:focus { background: #fff !important; color: #111 !important; border-color: #fff !important; -webkit-transform: scale(1.03); transform: scale(1.03); outline: none; }',
                '.uakino-section-title { font-size: 0.95em; font-weight: 600; letter-spacing: 0.04em; color: rgba(255,255,255,0.82); margin: 0.9em 0 0.55em 0.1em; }',
                '.uakino-grid { display: -webkit-flex; display: flex; -webkit-flex-wrap: wrap; flex-wrap: wrap; margin: 0 -0.45em; }',
                '.uakino-card { display: inline-block; vertical-align: top; width: 18.6%; margin: 0 0.7% 0.8em 0.7%; box-sizing: border-box; border-radius: 0.55em; overflow: hidden; background: rgba(255,255,255,0.08); border: 2px solid rgba(255,255,255,0.1); cursor: pointer; }',
                '.uakino-card.focus, .uakino-card:focus { background: rgba(255,255,255,0.2) !important; border-color: #fff !important; -webkit-transform: scale(1.03); transform: scale(1.03); box-shadow: 0 0.45em 1.2em rgba(0,0,0,0.55); outline: none; }',
                '.uakino-card.is-watched { opacity: 0.88; }',
                '.uakino-card-media { position: relative; width: 100%; padding-top: 56.25%; background: #1b222c; overflow: hidden; }',
                '.uakino-card-media img { position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; display: block; }',
                '.uakino-card-grad { position: absolute; left: 0; right: 0; bottom: 0; height: 48%; background: linear-gradient(to top, rgba(0,0,0,0.78), rgba(0,0,0,0)); }',
                '.uakino-card-badge { position: absolute; top: 0.45em; left: 0.45em; padding: 0.16em 0.48em; border-radius: 0.35em; background: rgba(0,0,0,0.76); color: #fff; font-size: 0.74em; font-weight: 700; }',
                '.uakino-card-watched { position: absolute; top: 0.45em; right: 0.45em; padding: 0.16em 0.48em; border-radius: 0.35em; background: #2e7d32; color: #fff; font-size: 0.72em; font-weight: 700; }',
                '.uakino-card-play { position: absolute; right: 0.5em; bottom: 0.4em; padding: 0.16em 0.52em; border-radius: 0.35em; background: rgba(30,136,229,0.92); color: #fff; font-size: 0.72em; font-weight: 600; }',
                '.uakino-card.focus .uakino-card-play { background: #fff; color: #111; }',
                '.uakino-card-body { padding: 0.6em 0.72em 0.68em; }',
                '.uakino-card-title { font-size: 0.96em; font-weight: 600; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
                '.uakino-card-sub { font-size: 0.78em; color: rgba(255,255,255,0.7); margin-top: 0.2em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
                '.uakino-row { display: block; padding: 0.78em 1em; margin-bottom: 0.5em; border-radius: 0.6em; background: rgba(255,255,255,0.08); border: 2px solid rgba(255,255,255,0.1); cursor: pointer; }',
                '.uakino-row.focus, .uakino-row:focus { background: rgba(255,255,255,0.2) !important; border-color: #fff !important; outline: none; }',
                '.uakino-ep-info { display: block; height: 3.9em; overflow: hidden; padding: 0.55em 0.9em; margin-bottom: 0.85em; border-radius: 0.6em; background: rgba(18,24,34,0.68); border: 1px solid rgba(255,255,255,0.14); font-size: 0.82em; line-height: 1.38; color: rgba(255,255,255,0.9); box-sizing: border-box; }',
                '.uakino-card.is-watched { opacity: 0.72; }',
                '.uakino-card.is-watched.focus { opacity: 1; }',
                '.uakino-chip svg { width: 13px !important; height: 13px !important; flex-shrink: 0; display: inline-block; vertical-align: middle; margin-right: 0.32em; position: relative; top: -0.06em; }',
                '.uakino-card-watched svg { width: 12px !important; height: 12px !important; display: block; }',
                '@media (max-width: 1099px) { .uakino-card, .uakino-skel { width: 31.3% !important; margin: 0 1% 0.85em 1% !important; } }',
                '@media (max-width: 679px) { .uakino-card, .uakino-skel { width: 48% !important; margin: 0 1% 0.8em 1% !important; } .uakino-root { padding: 0.5em 0.7em 2em !important; } .uakino-chip { font-size: 0.78em !important; padding: 0.38em 0.7em !important; } .uakino-ep-info { height: auto !important; min-height: 3.2em; max-height: 5.5em; } }',
                '@-webkit-keyframes uakinoPulse { 0% { opacity: 0.45; } 50% { opacity: 0.85; } 100% { opacity: 0.45; } }',
                '@keyframes uakinoPulse { 0% { opacity: 0.45; } 50% { opacity: 0.85; } 100% { opacity: 0.45; } }',
                '.uakino-skel { -webkit-animation: uakinoPulse 1.35s ease-in-out infinite; animation: uakinoPulse 1.35s ease-in-out infinite; }'
            ].join('\n');

            var existing = document.getElementById('uakino-ua-card-styles');
            if (existing) {
                if (existing.parentNode) existing.parentNode.removeChild(existing);
            }
            var st = document.createElement('style');
            st.id = 'uakino-ua-card-styles';
            st.type = 'text/css';
            if (st.styleSheet) {
                st.styleSheet.cssText = cssText;
            } else {
                st.appendChild(document.createTextNode(cssText));
            }
            (document.head || document.documentElement).appendChild(st);
        } catch (e) {}
    }

    /* =========================================================================
     * 10. Головний компонент Lampa (uakino_ua)
     * ========================================================================= */
    function UAKinoComponent(object) {
        var self = this;
        var scroll = new Lampa.Scroll({ mask: true, over: true });
        var html = $('<div class="uakino-root" style="padding:1em 1.5em;"></div>');
        var listBox = $('<div class="uakino-list"></div>');
        var headerBox = $('<div class="uakino-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.6em;margin-bottom:1em;"></div>');
        var activeNet = null;
        var destroyed = false;
        var reqGen = 0;

        var state = {
            stage: 'search', // 'search' | 'sources'
            searchResults: [],
            currentFilm: null,
            sources: [],
            selectedVoice: '',
            selectedSeason: 'all',
            seriesSeasons: null,
            seriesTitle: '',
            autoResumed: false,
            tmdbInfo: {},
            onlyUnwatched: !!getStorage(STORAGE.only_unwatched, false),
            lastQuery: '',
            lastFallback: '',
            lastYear: ''
        };

        var initCalled = false;

        this.create = function () {
            try {
                ensureStyles();
                html.append(headerBox);
                html.append(listBox);
                scroll.minus();
                scroll.append(html);
                if (!initCalled) {
                    initCalled = true;
                    setTimeout(function () {
                        if (!destroyed) {
                            try {
                                self.initialize();
                            } catch (initErr) {
                                diagLog('COMPONENT', 'Помилка initialize(): ' + (initErr && initErr.message ? initErr.message : initErr), true);
                                notify('Помилка запуску екрана: ' + (initErr && initErr.message ? initErr.message : initErr));
                            }
                        }
                    }, 0);
                }
            } catch (createErr) {
                diagLog('COMPONENT', 'Помилка create(): ' + (createErr && createErr.message ? createErr.message : createErr), true);
                notify('Помилка створення екрана: ' + (createErr && createErr.message ? createErr.message : createErr));
            }
            return this.render();
        };

        this.render = function () {
            return scroll.render();
        };

        this.start = function () {
            try {
                var act = Lampa.Activity && typeof Lampa.Activity.active === 'function' ? Lampa.Activity.active() : null;
                if (act && act.activity && this.activity && act.activity !== this.activity) return;
            } catch (e) {}
            if (object.movie && Lampa.Background && Lampa.Utils && Lampa.Utils.cardImgBackgroundBlur) {
                try {
                    Lampa.Background.immediately(Lampa.Utils.cardImgBackgroundBlur(object.movie));
                } catch (e) {}
            }

            Lampa.Controller.add('content', {
                toggle: function () {
                    Lampa.Controller.collectionSet(scroll.render());
                    Lampa.Controller.collectionFocus(false, scroll.render());
                },
                up: function () {
                    if (typeof Navigator !== 'undefined' && Navigator.canmove('up')) Navigator.move('up');
                    else Lampa.Controller.toggle('head');
                },
                down: function () {
                    if (typeof Navigator !== 'undefined') Navigator.move('down');
                },
                left: function () {
                    if (typeof Navigator !== 'undefined' && Navigator.canmove('left')) Navigator.move('left');
                    else Lampa.Controller.toggle('menu');
                },
                right: function () {
                    if (typeof Navigator !== 'undefined') Navigator.move('right');
                },
                back: self.back
            });
            Lampa.Controller.toggle('content');
        };

        this.pause = function () {};
        this.stop = function () {};

        this.back = function () {
            reqGen++;
            clearNet();
            self.activity.loader(false);
            if (object.directItem) {
                Lampa.Activity.backward();
                return;
            }
            if (state.stage === 'sources' && state.searchResults.length > 0) {
                state.stage = 'search';
                renderSearchResults(state.searchResults, '');
                return;
            }
            Lampa.Activity.backward();
        };

        this.destroy = function () {
            destroyed = true;
            if (activeNet && typeof activeNet.clear === 'function') {
                try { activeNet.clear(); } catch (e) {}
            }
            try { scroll.destroy(); } catch (e) {}
            html.remove();
        };

        function clearNet() {
            if (activeNet && typeof activeNet.clear === 'function') {
                try { activeNet.clear(); } catch (e) {}
            }
            activeNet = null;
        }

        function setHeader(subtitle, showBackToResults) {
            headerBox.empty();
            headerBox.attr('style', 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5em;margin-bottom:0.85em;padding-bottom:0.6em;border-bottom:1px solid rgba(255,255,255,0.14);');
            var curSrc = getActiveSource();
            var titleWrap = $('<div style="min-width:0;flex:1 1 18em;">' +
                '<div style="font-size:1.25em;font-weight:bold;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(curSrc.name) + '</div>' +
                '<div style="opacity:0.78;font-size:0.86em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(subtitle || '') + '</div>' +
            '</div>');

            var actions = $('<div style="display:flex;gap:0.45em;flex-wrap:wrap;align-items:center;"></div>');


            if (showBackToResults) {
                var backBtn = $('<div class="selector uakino-chip" style="padding:0.4em 0.8em;font-size:0.82em;margin:0;background:rgba(255,255,255,0.12);border-radius:0.45em;">Назад</div>');
                backBtn.on('hover:enter click', function () {
                    self.back();
                });
                actions.append(backBtn);
            }


            var diagBtn = $('<div class="selector uakino-chip" style="padding:0.4em 0.8em;font-size:0.82em;margin:0;background:rgba(255,255,255,0.12);border-radius:0.45em;">Діагностика</div>');
            diagBtn.on('hover:enter click', function () {
                showDiagnosticsModal();
            });
            actions.append(diagBtn);

            headerBox.append(titleWrap);
            headerBox.append(actions);
        }

        function refreshFocus() {
            if (destroyed) return;
            try {
                scroll.update(html, true);
                Lampa.Controller.collectionSet(scroll.render());
                var first = listBox.find('.selector').eq(0);
                if (first.length) {
                    Lampa.Controller.collectionFocus(first[0], scroll.render());
                } else {
                    var hBtn = headerBox.find('.selector').eq(0);
                    if (hBtn.length) Lampa.Controller.collectionFocus(hBtn[0], scroll.render());
                }
            } catch (e) {}
        }

        function showMessage(text, showRetryBtn, retryFn) {
            listBox.empty();
            var box = $('<div style="padding:2em 1em;text-align:center;">' +
                '<div style="font-size:1.1em;margin-bottom:1em;">' + escapeHtml(text) + '</div>' +
            '</div>');
            if (showRetryBtn && typeof retryFn === 'function') {
                var rBtn = $('<div class="full-start__button selector" style="display:inline-flex;margin-right:0.5em;">Спробувати ще раз</div>');
                rBtn.on('hover:enter click', retryFn);
                box.append(rBtn);
            }
            var dBtn = $('<div class="full-start__button selector" style="display:inline-flex;">Діагностика</div>');
            dBtn.on('hover:enter click', showDiagnosticsModal);
            box.append(dBtn);
            listBox.append(box);
            refreshFocus();
        }

        function promptManualSearch() {
            var initial = '';
            if (object.movie) initial = object.movie.title || object.movie.name || '';
            if (Lampa.Input && typeof Lampa.Input.edit === 'function') {
                Lampa.Input.edit({
                    title: 'Пошук на UAKino',
                    value: initial,
                    free: true,
                    nosave: true
                }, function (val) {
                    var q = trimStr(val);
                    if (q) runSearch(q, '', '');
                    else Lampa.Controller.toggle('content');
                });
            } else {
                notify('Модуль введення тексту недоступний у цій збірці Lampa.');
            }
        }

        function makeRowItem(title, subtitle, rightBadge, onEnter, leftBadge, thumbUrl, isWatched, epData) {
            var watchedHtml = isWatched ? '<span class="uakino-watched-badge">✓ Переглянуто</span>' : '';
            var thumbHtml = '';
            if (thumbUrl || (epData && epData.episode)) {
                var imgAttrs = '';
                if (epData) {
                    imgAttrs = ' data-season="' + escapeHtml(String(epData.season || 0)) + '" data-ep="' + escapeHtml(String(epData.episode || 0)) + '"';
                }
                thumbHtml =
                    '<div class="uakino-thumb-wrap">' +
                        (thumbUrl ? '<img' + imgAttrs + ' src="' + escapeHtml(thumbUrl) + '" loading="lazy" alt="">' : '<img' + imgAttrs + ' src="" style="display:none;" alt="">') +
                        (leftBadge ? '<div class="uakino-thumb-label">' + escapeHtml(leftBadge) + '</div>' : '') +
                    '</div>';
            } else if (leftBadge) {
                thumbHtml = '<div class="uakino-ep-badge">' + escapeHtml(leftBadge) + '</div>';
            }

            var el = $(
                '<div class="selector uakino-row' + (isWatched ? ' is-watched' : '') + '">' +
                    thumbHtml +
                    '<div class="uakino-row-main">' +
                        '<div class="uakino-row-title">' + escapeHtml(title) + watchedHtml + '</div>' +
                        (subtitle ? '<div class="uakino-row-sub">' + escapeHtml(subtitle) + '</div>' : '') +
                    '</div>' +
                    (rightBadge ? '<div class="uakino-play-badge">' + escapeHtml(rightBadge) + '</div>' : '') +
                '</div>'
            );
            el.on('hover:enter click', function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); if (typeof onEnter === 'function') onEnter(); });
            return el;
        }

        var ICONS = {
            mic: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:13px!important;height:13px!important;min-width:13px!important;max-width:13px!important;min-height:13px!important;max-height:13px!important;display:inline-block!important;vertical-align:middle!important;flex:0 0 13px!important;margin-right:5px!important;"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>',
            layers: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:13px!important;height:13px!important;min-width:13px!important;max-width:13px!important;min-height:13px!important;max-height:13px!important;display:inline-block!important;vertical-align:middle!important;flex:0 0 13px!important;margin-right:5px!important;"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
            gear: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:13px!important;height:13px!important;min-width:13px!important;max-width:13px!important;min-height:13px!important;max-height:13px!important;display:inline-block!important;vertical-align:middle!important;flex:0 0 13px!important;margin-right:5px!important;"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
            play: '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style="width:12px!important;height:12px!important;min-width:12px!important;max-width:12px!important;min-height:12px!important;max-height:12px!important;display:inline-block!important;vertical-align:middle!important;flex:0 0 12px!important;margin-right:5px!important;"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
            eye: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:13px!important;height:13px!important;min-width:13px!important;max-width:13px!important;min-height:13px!important;max-height:13px!important;display:inline-block!important;vertical-align:middle!important;flex:0 0 13px!important;margin-right:5px!important;"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
            check: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" style="width:12px!important;height:12px!important;min-width:12px!important;max-width:12px!important;min-height:12px!important;max-height:12px!important;display:inline-block!important;vertical-align:middle!important;flex:0 0 12px!important;margin-right:4px!important;"><polyline points="20 6 9 17 4 12"/></svg>',
            shuffle: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:13px!important;height:13px!important;min-width:13px!important;max-width:13px!important;min-height:13px!important;max-height:13px!important;display:inline-block!important;vertical-align:middle!important;flex:0 0 13px!important;margin-right:5px!important;"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>',
            chev: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="width:11px!important;height:11px!important;min-width:11px!important;max-width:11px!important;min-height:11px!important;max-height:11px!important;display:inline-block!important;vertical-align:middle!important;flex:0 0 11px!important;margin-left:5px!important;"><polyline points="6 9 12 15 18 9"/></svg>'
        };

        function makeChipHtml(innerHtml, isActive, onEnter, customStyle) {
            var bg = isActive ? 'rgba(30,136,229,0.88)' : 'rgba(20,26,36,0.72)';
            var bd = isActive ? 'rgba(144,202,249,0.85)' : 'rgba(255,255,255,0.18)';
            var st = customStyle || ('display:inline-flex;align-items:center;flex:0 0 auto;white-space:nowrap;height:auto;padding:0.42em 0.85em;margin:0;border-radius:1.2em;background:' + bg + ';border:2px solid ' + bd + ';color:#fff;font-size:0.82em;font-weight:' + (isActive ? '600' : '500') + ';cursor:pointer;line-height:1.2;');
            var el = $('<div class="selector uakino-chip' + (isActive ? ' is-active' : '') + '" style="' + st + '">' + innerHtml + '</div>');
            el.on('hover:enter click', function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); if (typeof onEnter === 'function') onEnter(); });
            return el;
        }

        function makeChip(label, isActive, onEnter) {
            return makeChipHtml(escapeHtml(label), isActive, onEnter);
        }

        function showSkeletonCards(count) {
            listBox.empty();
            var grid = $('<div class="uakino-grid" style="margin:0 -0.7%;"></div>');
            var n = count || 5;
            for (var i = 0; i < n; i++) {
                grid.append($(
                    '<div class="uakino-skel" style="display:inline-block;vertical-align:top;width:' + (window.innerWidth <= 679 ? '48%' : (window.innerWidth <= 1099 ? '31.3%' : '18.6%')) + ';margin:0 0.7% 0.8em 0.7%;box-sizing:border-box;border-radius:0.5em;overflow:hidden;background:rgba(255,255,255,0.06);border:2px solid rgba(255,255,255,0.08);">' +
                        '<div style="width:100%;padding-top:56.25%;background:rgba(255,255,255,0.1);"></div>' +
                        '<div style="padding:0.5em;">' +
                            '<div style="height:0.75em;width:70%;border-radius:0.25em;background:rgba(255,255,255,0.14);margin-bottom:0.35em;"></div>' +
                            '<div style="height:0.6em;width:45%;border-radius:0.25em;background:rgba(255,255,255,0.09);"></div>' +
                        '</div>' +
                    '</div>'
                ));
            }
            listBox.append(grid);
        }

        function makeEpisodeCard(title, subtitle, leftBadge, thumbUrl, progressInfo, epData, onEnter, isLastWatched) {
            var sAttr = epData ? String(epData.season || 0) : '0';
            var eAttr = epData ? String(epData.episode || 0) : '0';
            var imgStyle = 'position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;display:' + (thumbUrl ? 'block' : 'none') + ';';
            var isWatched = !!(progressInfo && progressInfo.watched);
            var pct = (progressInfo && typeof progressInfo.percent === 'number') ? progressInfo.percent : 0;
            var badgeBg = isWatched ? '#2e7d32' : '#1565c0';
            var watchedHtml = '';
            if (isWatched) {
                watchedHtml = '<div class="uakino-card-watched" style="position:absolute;top:0.35em;right:0.35em;padding:0.18em 0.34em;border-radius:0.35em;background:rgba(46,125,50,0.92);color:#fff;line-height:0;">' + ICONS.check + '</div>';
            } else if (pct > 0) {
                watchedHtml = '<div class="uakino-card-watched" style="position:absolute;top:0.35em;right:0.35em;padding:0.14em 0.4em;border-radius:0.35em;background:rgba(21,101,192,0.92);color:#fff;font-size:0.62em;font-weight:700;">' + escapeHtml(pct + '%') + '</div>';
            }

            var barWidth = pct > 0 ? pct : (isWatched ? 100 : 0);
            var barColor = isWatched ? '#4caf50' : '#2196f3';
            var progressBarHtml = barWidth > 0
                ? '<div style="position:absolute;left:0;right:0;bottom:0;height:0.26em;background:rgba(255,255,255,0.22);">' +
                      '<div style="height:100%;width:' + barWidth + '%;background:' + barColor + ';"></div>' +
                  '</div>'
                : '';

            var borderCol = isLastWatched ? 'rgba(100,181,246,0.85)' : 'rgba(255,255,255,0.14)';
            var lastClass = isLastWatched ? ' is-last-watched' : '';

            var el = $(
                '<div class="selector uakino-card' + (isWatched ? ' is-watched' : '') + lastClass + '" style="display:inline-block;vertical-align:top;width:' + (window.innerWidth <= 679 ? '48%' : (window.innerWidth <= 1099 ? '31.3%' : '18.6%')) + ';margin:0 0.7% 0.8em 0.7%;box-sizing:border-box;border-radius:0.5em;overflow:hidden;background:rgba(255,255,255,0.08);border:2px solid ' + borderCol + ';cursor:pointer;">' +
                    '<div class="uakino-card-media" style="position:relative;width:100%;padding-top:56.25%;background:#1b222c;overflow:hidden;">' +
                        '<img data-season="' + escapeHtml(sAttr) + '" data-ep="' + escapeHtml(eAttr) + '" src="' + escapeHtml(thumbUrl || '') + '" style="' + imgStyle + '" alt="">' +
                        '<div class="uakino-card-grad" style="position:absolute;left:0;right:0;bottom:0;height:48%;background:linear-gradient(to top,rgba(0,0,0,0.78),rgba(0,0,0,0));"></div>' +
                        (leftBadge ? '<div class="uakino-card-badge" style="position:absolute;top:0.35em;left:0.35em;padding:0.12em 0.4em;border-radius:0.3em;background:rgba(0,0,0,0.78);color:#fff;font-size:0.64em;font-weight:700;">' + escapeHtml(leftBadge) + '</div>' : '') +
                        watchedHtml +
                        '<div class="uakino-card-play" style="position:absolute;right:0.35em;bottom:0.42em;padding:0.12em 0.4em;border-radius:0.3em;background:rgba(30,136,229,0.92);color:#fff;font-size:0.62em;font-weight:600;">▶</div>' +
                        progressBarHtml +
                    '</div>' +
                    '<div class="uakino-card-body" style="padding:0.42em 0.5em 0.5em;">' +
                        '<div class="uakino-card-title" style="font-size:0.84em;font-weight:600;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(title) + '</div>' +
                        (subtitle ? '<div class="uakino-card-sub" style="font-size:0.68em;color:rgba(255,255,255,0.7);margin-top:0.14em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(subtitle) + '</div>' : '') +
                    '</div>' +
                '</div>'
            );
            el.on('hover:enter click', function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); if (typeof onEnter === 'function') onEnter(); });
            return el;
        }

        function makeSearchCard(item, onEnter) {
            var posterUrl = item.poster || '';
            var proxiedPoster = '';
            if (posterUrl) {
                var pObj = applyProxy(posterUrl, getDomain() + '/', false);
                proxiedPoster = pObj && pObj.proxied ? pObj.url : '';
            }
            var badgesHtml = '';
            if (item.year) {
                badgesHtml += '<span style="display:inline-block;padding:0.16em 0.55em;margin-right:0.4em;border-radius:0.35em;background:rgba(30,136,229,0.32);border:1px solid rgba(100,181,246,0.5);color:#fff;font-size:0.78em;font-weight:700;">' + escapeHtml(String(item.year)) + '</span>';
            }
            if (item.quality) {
                badgesHtml += '<span style="display:inline-block;padding:0.16em 0.55em;margin-right:0.4em;border-radius:0.35em;background:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.22);color:#fff;font-size:0.78em;font-weight:600;">' + escapeHtml(item.quality) + '</span>';
            }
            badgesHtml += '<span style="display:inline-block;padding:0.16em 0.55em;border-radius:0.35em;background:rgba(46,125,50,0.32);border:1px solid rgba(129,199,132,0.45);color:#c8f7cb;font-size:0.78em;font-weight:600;">Відкрити</span>';

            var descText = item.description ? escapeHtml(item.description) : 'Натисніть, щоб відкрити доступні озвучення та якість на UAKino.';
            var imgTag = posterUrl
                ? '<img class="uakino-s-img" src="' + escapeHtml(posterUrl) + '" data-fallback="' + escapeHtml(proxiedPoster) + '" style="width:100%;height:100%;object-fit:cover;display:block;" alt="">'
                : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:0.8em;opacity:0.6;">UAKino</div>';

            var el = $(
                '<div class="selector uakino-row" style="display:table;width:100%;box-sizing:border-box;padding:0.7em;margin-bottom:0.65em;border-radius:0.65em;background:rgba(255,255,255,0.08);border:2px solid rgba(255,255,255,0.14);cursor:pointer;">' +
                    '<div style="display:table-cell;vertical-align:top;width:6.4em;padding-right:0.95em;">' +
                        '<div style="width:6.4em;height:9.2em;border-radius:0.48em;overflow:hidden;background:#1b222c;">' + imgTag + '</div>' +
                    '</div>' +
                    '<div style="display:table-cell;vertical-align:top;">' +
                        '<div style="font-size:1.12em;font-weight:700;color:#fff;margin-bottom:0.38em;">' + escapeHtml(item.title) + '</div>' +
                        '<div style="margin-bottom:0.5em;">' + badgesHtml + '</div>' +
                        '<div style="font-size:0.86em;line-height:1.4;color:rgba(255,255,255,0.78);">' + descText + '</div>' +
                    '</div>' +
                '</div>'
            );

            // Якщо прямий постер із uakino.best не завантажиться — пробуємо через проксі
            el.find('.uakino-s-img').on('error', function () {
                var im = this;
                var fb = im.getAttribute('data-fallback');
                if (fb && im.src !== fb) {
                    im.removeAttribute('data-fallback');
                    im.src = fb;
                } else {
                    im.style.display = 'none';
                }
            });

            el.on('hover:enter click', function (ev) {
                if (ev && ev.stopPropagation) ev.stopPropagation();
                if (typeof onEnter === 'function') onEnter();
            });
            return el;
        }

        function showNotFoundWithSimilar(movieObj) {
            listBox.empty();
            var isTvCard = !!(movieObj && (movieObj.original_name || movieObj.name || movieObj.first_air_date));
            var msgText = isTvCard ? 'Серіал не знайдено на UAKino' : 'Фільм не знайдено на UAKino';
            var msgEl = $('<div style="padding:1.2em 0 0.8em;text-align:center;font-size:1.2em;font-weight:bold;">' + escapeHtml(msgText) + '</div>');
            listBox.append(msgEl);

            if (!movieObj || !movieObj.id) {
                refreshFocus();
                return;
            }

            var heading = $('<div style="margin:0.8em 0 0.65em;font-size:1.05em;opacity:0.9;">Схожі ' + (isTvCard ? 'серіали' : 'фільми') + '</div>');
            var isNarrow = (window.innerWidth && window.innerWidth <= 700);
            var cardPct = isNarrow ? '33.33%' : '16.66%';
            var grid = $('<div class="uk__grid" style="display:flex;flex-direction:row;flex-wrap:wrap;align-items:flex-start;width:100%;margin:0 -0.4em;box-sizing:border-box;"></div>');
            var moreWrap = $('<div class="uk__more" style="display:block;text-align:center;width:100%;padding:0.8em 0 1.4em;clear:both;"></div>');
            var statusEl = $('<div class="uk__message" style="opacity:0.75;text-align:center;">Завантаження схожих…</div>');

            listBox.append(heading);
            listBox.append(statusEl);
            listBox.append(grid);
            listBox.append(moreWrap);
            refreshFocus();

            var simState = {
                endpoint: 'similar',
                page: 0,
                totalPages: 1,
                buffer: [],
                shown: 0,
                loading: false,
                step: 6,
                seen: {}
            };

            function openSimilarCard(item) {
                var itemIsTv = !!(item.original_name || item.name || item.first_air_date || isTvCard);
                try {
                    Lampa.Activity.push({
                        url: item.id,
                        component: 'full',
                        id: item.id,
                        method: itemIsTv ? 'tv' : 'movie',
                        card: item,
                        source: 'tmdb'
                    });
                } catch (e) {
                    notify('Не вдалося відкрити картку.');
                }
            }

            function appendSimilarCard(item) {
                var title = trimStr(item.title || item.name || item.original_title || item.original_name || '');
                if (!title) return;
                var poster = item.poster_path ? tmdbImgUrl(item.poster_path, 'w300') : '';
                var year = extractYear(item.release_date || item.first_air_date || '');
                var el = $('<div class="uk__card selector" style="display:inline-block;vertical-align:top;width:' + cardPct + ';box-sizing:border-box;padding:0 0.4em 1em;cursor:pointer;">' +
                    '<div class="uk__poster" style="position:relative;width:100%;padding-bottom:148%;background:#1e242e;border-radius:0.55em;overflow:hidden;">' +
                    (poster ? '<img loading="lazy" src="' + escapeHtml(poster) + '" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;display:block;">' : '') +
                    '</div>' +
                    '<div class="uk__name" style="margin-top:0.45em;max-height:2.6em;overflow:hidden;line-height:1.3;font-size:0.9em;word-wrap:break-word;">' + escapeHtml(title) + '</div>' +
                    (year ? '<div class="uk__year" style="opacity:0.65;font-size:0.8em;margin-top:0.15em;">' + escapeHtml(year) + '</div>' : '') +
                    '</div>');
                el.on('hover:focus', function () {
                    try { scroll.update(el, true); } catch (e) {}
                });
                el.on('hover:enter click', function () {
                    openSimilarCard(item);
                });
                grid.append(el);
            }

            function renderMoreButton() {
                moreWrap.empty();
                var hasBuffered = simState.shown < simState.buffer.length;
                var hasNextPage = simState.page < simState.totalPages;
                if (!hasBuffered && !hasNextPage) return;

                var moreBtn = $('<div class="uk__button selector" style="display:inline-block;padding:0.65em 1.8em;border-radius:0.5em;background:rgba(255,255,255,0.14);color:#fff;font-size:0.95em;font-weight:600;cursor:pointer;">Показати ще</div>');
                moreBtn.on('hover:focus', function () {
                    try { scroll.update(moreBtn, true); } catch (e) {}
                });
                moreBtn.on('hover:enter click', function () {
                    if (simState.loading) return;
                    if (simState.shown < simState.buffer.length) {
                        revealNextBatch(true);
                    } else if (simState.page < simState.totalPages) {
                        loadNextPage(true);
                    }
                });
                moreWrap.append(moreBtn);
            }

            function revealNextBatch(focusFirstNew) {
                var start = simState.shown;
                var end = Math.min(start + simState.step, simState.buffer.length);
                for (var i = start; i < end; i++) {
                    appendSimilarCard(simState.buffer[i]);
                }
                simState.shown = end;
                renderMoreButton();
                if (focusFirstNew && end > start) {
                    try {
                        scroll.update(html, true);
                        Lampa.Controller.collectionSet(scroll.render());
                        var cards = grid.find('.uk__card');
                        if (cards[start]) Lampa.Controller.collectionFocus(cards[start], scroll.render());
                    } catch (e) {}
                } else {
                    refreshFocus();
                }
            }

            function loadNextPage(focusFirstNew) {
                if (simState.loading || destroyed) return;
                simState.loading = true;
                var nextPage = simState.page + 1;
                fetchTmdbSimilar(movieObj, nextPage, simState.endpoint, function (results, totalPages) {
                    if (destroyed) return;
                    simState.loading = false;
                    // Якщо 'similar' на 1-й сторінці порожній — пробуємо 'recommendations'
                    if (nextPage === 1 && simState.endpoint === 'similar' && (!results || !results.length)) {
                        simState.endpoint = 'recommendations';
                        loadNextPage(focusFirstNew);
                        return;
                    }
                    simState.page = nextPage;
                    simState.totalPages = totalPages || 0;
                    for (var i = 0; i < (results || []).length; i++) {
                        var it = results[i];
                        if (!it || !it.id || simState.seen[it.id] || it.id === movieObj.id) continue;
                        simState.seen[it.id] = true;
                        simState.buffer.push(it);
                    }
                    statusEl.remove();
                    if (!simState.buffer.length) {
                        heading.remove();
                        moreWrap.empty();
                        refreshFocus();
                        return;
                    }
                    revealNextBatch(focusFirstNew);
                });
            }

            loadNextPage(false);
        }

        function renderSearchResults(items, usedQuery, showAll) {
            state.stage = 'search';
            listBox.empty();

            if (!items || !items.length) {
                setHeader(usedQuery ? ('Результати для «' + usedQuery + '» (0)') : 'Фільм не знайдено', false);
                showNotFoundWithSimilar(object.movie);
                return;
            }

            var displayItems = items;
            var hiddenCount = 0;
            if (!showAll && object.movie) {
                var strong = [];
                for (var s = 0; s < items.length; s++) {
                    if ((items[s]._score || 0) >= 80) strong.push(items[s]);
                }
                if (strong.length > 0 && strong.length < items.length) {
                    hiddenCount = items.length - strong.length;
                    displayItems = strong;
                }
            }

            var grouped = groupSearchBySeries(displayItems);
            setHeader(
                usedQuery
                    ? ('Результати для «' + usedQuery + '» (' + grouped.length + ')')
                    : ('Знайдено результатів: ' + grouped.length),
                false
            );

            for (var i = 0; i < grouped.length; i++) {
                (function (entry) {
                    if (entry.isGroup) {
                        var groupCardItem = {
                            title: entry.baseTitle,
                            poster: entry.poster,
                            year: entry.yearRange || entry.year,
                            quality: entry.seasons.length + ' сез.',
                            description: entry.description || ('Оберіть сезон (' + entry.seasons.length + ' доступно).')
                        };
                        var gCard = makeSearchCard(groupCardItem, function () {
                            var sItems = [];
                            for (var k = 0; k < entry.seasons.length; k++) {
                                var se = entry.seasons[k];
                                var lbl = 'Сезон ' + se.season + (se.item.year ? (' (' + se.item.year + ')') : '');
                                sItems.push({
                                    title: lbl,
                                    item: se.item
                                });
                            }
                            Lampa.Select.show({
                                title: entry.baseTitle + ' — оберіть сезон',
                                items: sItems,
                                onSelect: function (sel) {
                                    state.seriesSeasons = entry.seasons;
                                    state.seriesTitle = entry.baseTitle;
                                    openFilm(sel.item);
                                },
                                onBack: function () {
                                    Lampa.Controller.toggle('content');
                                }
                            });
                        });
                        listBox.append(gCard);
                    } else {
                        var card = makeSearchCard(entry.item, function () {
                            state.seriesSeasons = null;
                            state.seriesTitle = '';
                            openFilm(entry.item);
                        });
                        listBox.append(card);
                    }
                })(grouped[i]);
            }

            if (hiddenCount > 0) {
                var moreBtn = makeChip('Показати всі результати (' + items.length + ')', false, function () {
                    renderSearchResults(items, usedQuery, true);
                });
                listBox.append($('<div style="margin-top:0.5em;"></div>').append(moreBtn));
            }

            refreshFocus();
        }

        function groupVoices(sources) {
            var order = [];
            var map = {};
            for (var i = 0; i < sources.length; i++) {
                var v = sources[i].voice || 'Озвучення';
                if (!map[v]) {
                    map[v] = [];
                    order.push(v);
                }
                map[v].push(sources[i]);
            }
            return { order: order, map: map };
        }

        function groupBySeason(list) {
            var order = [];
            var map = {};
            for (var i = 0; i < list.length; i++) {
                var sNum = list[i].season ? parseInt(list[i].season, 10) : 0;
                var key = sNum > 0 ? String(sNum) : '0';
                if (!map[key]) {
                    map[key] = { season: sNum, items: [] };
                    order.push(key);
                }
                map[key].items.push(list[i]);
            }
            order.sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });
            return { order: order, map: map };
        }

        function pad2(n) {
            var num = parseInt(n, 10) || 0;
            return num < 10 ? ('0' + num) : String(num);
        }

        function formatEpisodeBadge(src, showSeasonInBadge) {
            if (src.season && src.episode) {
                return showSeasonInBadge ? ('С' + src.season + '·Е' + pad2(src.episode)) : ('Е' + pad2(src.episode));
            }
            if (src.episode) return 'Е' + pad2(src.episode);
            if (src.season) return 'С' + src.season;
            return 'HD';
        }

        function formatEpisodeTitle(src) {
            if (src.title && src.title !== 'Дивитись') return src.title;
            if (src.episode) return src.episode + ' серія';
            return 'Дивитись';
        }

        function renderFilmSources(film, sources, voiceName, seasonKey) {
            state.stage = 'sources';
            state.currentFilm = film;
            state.sources = sources;

            var grouped = groupVoices(sources);
            var favVoice = pickFavoriteVoice(grouped.order);
            var activeVoice = (voiceName && grouped.map[voiceName])
                ? voiceName
                : (favVoice || grouped.order[0]);
            state.selectedVoice = activeVoice;

            var voiceItems = grouped.map[activeVoice] || [];
            var seasonsGrouped = groupBySeason(voiceItems);
            var hasMultipleSeasons = seasonsGrouped.order.length > 1;

            var activeSeason = 'all';
            if (seasonKey && (seasonKey === 'all' || seasonsGrouped.map[seasonKey])) {
                activeSeason = seasonKey;
            } else if (hasMultipleSeasons) {
                activeSeason = seasonsGrouped.order[0];
            }
            state.selectedSeason = activeSeason;

            var headerText = film.title + ' • ' + activeVoice + (hasMultipleSeasons && activeSeason !== 'all' ? (' • Сезон ' + activeSeason) : '');
            setHeader(headerText, state.searchResults.length > 0);
            listBox.empty();

            // Панель фільтрів (Озвучення + Сезон)
            var toolbar = $('<div class="uakino-toolbar" style="display:flex;flex-wrap:wrap;align-items:center;gap:0.4em;margin-bottom:0.8em;"></div>');

            var voiceChipHtml = ICONS.mic + escapeHtml(activeVoice) + (grouped.order.length > 1 ? ICONS.chev : '');
            toolbar.append(makeChipHtml(voiceChipHtml, true, function () {
                if (grouped.order.length <= 1) return;
                var selectItems = [];
                for (var k = 0; k < grouped.order.length; k++) {
                    var vn = grouped.order[k];
                    selectItems.push({
                        title: vn + ' (' + grouped.map[vn].length + ')',
                        value: vn,
                        selected: vn === activeVoice
                    });
                }
                Lampa.Select.show({
                    title: 'Оберіть озвучення',
                    items: selectItems,
                    onSelect: function (sel) {
                        renderFilmSources(film, sources, sel.value, 'all');
                    },
                    onBack: function () {
                        Lampa.Controller.toggle('content');
                    }
                });
            }));

            if (hasMultipleSeasons) {
                var sChipLabel = activeSeason === 'all'
                    ? ('Сезон: Усі (' + voiceItems.length + ') — змінити')
                    : ('Сезон: ' + activeSeason + ' (' + seasonsGrouped.map[activeSeason].items.length + ') — змінити');
                toolbar.append(makeChip(sChipLabel, false, function () {
                    var sSelect = [{
                        title: 'Усі сезони (' + voiceItems.length + ')',
                        value: 'all',
                        selected: activeSeason === 'all'
                    }];
                    for (var si = 0; si < seasonsGrouped.order.length; si++) {
                        var sk = seasonsGrouped.order[si];
                        var sObj = seasonsGrouped.map[sk];
                        sSelect.push({
                            title: (sObj.season > 0 ? ('Сезон ' + sObj.season) : 'Інше') + ' (' + sObj.items.length + ')',
                            value: sk,
                            selected: sk === activeSeason
                        });
                    }
                    Lampa.Select.show({
                        title: 'Оберіть сезон',
                        items: sSelect,
                        onSelect: function (sel) {
                            renderFilmSources(film, sources, activeVoice, sel.value);
                        },
                        onBack: function () {
                            Lampa.Controller.toggle('content');
                        }
                    });
                }));
            }

            // Перемикач сезонів серіалу (коли сезони — окремі сторінки на UAKino)
            if (state.seriesSeasons && state.seriesSeasons.length > 1) {
                var curSLabel = 'Сезон';
                for (var sci = 0; sci < state.seriesSeasons.length; sci++) {
                    if (state.seriesSeasons[sci].item.url === film.url) {
                        curSLabel = 'Сезон ' + state.seriesSeasons[sci].season;
                        break;
                    }
                }
                toolbar.append(makeChipHtml(ICONS.layers + escapeHtml(curSLabel + '/' + state.seriesSeasons.length) + ICONS.chev, false, function () {
                    var sMenu = [];
                    for (var sm = 0; sm < state.seriesSeasons.length; sm++) {
                        var seObj = state.seriesSeasons[sm];
                        sMenu.push({
                            title: 'Сезон ' + seObj.season + (seObj.item.year ? (' (' + seObj.item.year + ')') : ''),
                            item: seObj.item,
                            selected: seObj.item.url === film.url
                        });
                    }
                    Lampa.Select.show({
                        title: (state.seriesTitle || film.title) + ' — оберіть сезон',
                        items: sMenu,
                        onSelect: function (sel) {
                            openFilm(sel.item);
                        },
                        onBack: function () {
                            Lampa.Controller.toggle('content');
                        }
                    });
                }));
            }

            // Перемикач якості відео (прямо поруч з озвученням і сезоном)
            var prefQ = getPreferredQuality();
            toolbar.append(makeChipHtml(ICONS.gear + escapeHtml(getQualityLabel(prefQ)) + ICONS.chev, false, function () {
                var qOpts = [
                    { title: 'Питати щоразу (якщо є вибір)', value: 'ask', selected: prefQ === 'ask' },
                    { title: '2160p (4K, якщо доступно)', value: '2160', selected: prefQ === '2160' },
                    { title: '1080p (FullHD, якщо доступно)', value: '1080', selected: prefQ === '1080' },
                    { title: '720p (HD, якщо доступно)', value: '720', selected: prefQ === '720' },
                    { title: '480p (SD, якщо доступно)', value: '480', selected: prefQ === '480' }
                ];
                Lampa.Select.show({
                    title: 'Якість відео',
                    items: qOpts,
                    onSelect: function (sel) {
                        setStorage(STORAGE.quality, sel.value);
                        renderFilmSources(film, sources, activeVoice, activeSeason);
                    },
                    onBack: function () {
                        Lampa.Controller.toggle('content');
                    }
                });
            }));

            var isSeriesContext = (voiceItems.length > 1) || (state.seriesSeasons && state.seriesSeasons.length > 1);

            // Кнопка "Продовжити СX ЕY" в 1 клік (якщо є збережена позиція)
            var lwBar = getLastWatched(object.movie, state.seriesTitle || film.title);
            if (isSeriesContext && lwBar && lwBar.filmUrl === film.url && (lwBar.season || lwBar.episode)) {
                var contLabel = 'Продовжити' + (lwBar.season ? (' С' + lwBar.season) : '') + (lwBar.episode ? (' Е' + lwBar.episode) : '');
                var contBtn = makeChipHtml(ICONS.play + ' ' + escapeHtml(contLabel), false, function () {
                    for (var ci = 0; ci < voiceItems.length; ci++) {
                        var vIt = voiceItems[ci];
                        if ((vIt.season || 0) === (lwBar.season || 0) && (vIt.episode || 0) === (lwBar.episode || 0)) {
                            (function (targetEp) {
                                playSelectedSource(film, targetEp, voiceItems, null, function () {
                                    recordWatchHistory(object.movie, film, targetEp, state.seriesTitle || film.title);
                                });
                            })(vIt);
                            return;
                        }
                    }
                    playSelectedSource(film, voiceItems[0], voiceItems, null, function () {
                        recordWatchHistory(object.movie, film, voiceItems[0], state.seriesTitle || film.title);
                    });
                });
                contBtn.attr('style',
                    'display:inline-flex;align-items:center;flex:0 0 auto;white-space:nowrap;height:auto;padding:0.42em 0.85em;margin:0;border-radius:1.2em;line-height:1.2;' +
                    'background:rgba(46,125,50,0.68);border:2px solid rgba(129,199,132,0.8);' +
                    'color:#fff;font-size:0.82em;font-weight:600;cursor:pointer;vertical-align:middle;'
                );
                toolbar.append(contBtn);
            }

            // Фільтр "Лише непереглянуті"
            if (voiceItems.length > 1) {
                var filterHtml = ICONS.eye + escapeHtml(state.onlyUnwatched ? 'Нові' : 'Усі');
                toolbar.append(makeChipHtml(filterHtml, state.onlyUnwatched, function () {
                    state.onlyUnwatched = !state.onlyUnwatched;
                    setStorage(STORAGE.only_unwatched, state.onlyUnwatched);
                    renderFilmSources(film, sources, activeVoice, activeSeason);
                }));

                // Ручні позначки "Переглянуто / Не переглянуто"
                toolbar.append(makeChipHtml(ICONS.check + ' Позначки', false, function () {
                    var markItems = [
                        { title: 'Позначити весь поточний список як переглянутий', value: 'mark_all' },
                        { title: 'Зняти позначки з поточного списку', value: 'unmark_all' }
                    ];
                    Lampa.Select.show({
                        title: 'Позначки перегляду',
                        items: markItems,
                        onSelect: function (sel) {
                            if (sel.value === 'mark_all') {
                                setEpisodesWatchedBatch(film, voiceItems, true);
                            } else {
                                setEpisodesWatchedBatch(film, voiceItems, false);
                            }
                            renderFilmSources(film, sources, activeVoice, activeSeason);
                        },
                        onBack: function () {
                            Lampa.Controller.toggle('content');
                        }
                    });
                }));
            }

            // Кнопка випадкової серії зі всіх сезонів (праворуч у панелі)
            if (isSeriesContext) {
                var rndBtn = makeChipHtml(ICONS.shuffle + 'Випадкова', false, function () {
                    playRandomEpisode(film, sources, activeVoice);
                });
                rndBtn.attr('style',
                    'display:inline-flex;align-items:center;flex:0 0 auto;white-space:nowrap;height:auto;padding:0.42em 0.9em;margin:0 0 0 auto;border-radius:1.2em;line-height:1.2;' +
                    'background:rgba(126,87,194,0.62);border:2px solid rgba(179,157,219,0.78);' +
                    'color:#fff;font-size:0.82em;font-weight:600;cursor:pointer;vertical-align:middle;'
                );
                toolbar.append(rndBtn);
            }

            listBox.append(toolbar);

            // Панель опису серії (оновлюється при наведенні пультом на картку)
            var epInfoBar = $('<div class="uakino-ep-info" style="display:block;height:3.9em;overflow:hidden;padding:0.55em 0.9em;margin-bottom:0.85em;border-radius:0.6em;background:rgba(18,24,34,0.68);border:1px solid rgba(255,255,255,0.14);font-size:0.82em;line-height:1.38;color:rgba(255,255,255,0.72);box-sizing:border-box;">Наведіть пультом на серію, щоб побачити назву, дату виходу та опис.</div>');
            listBox.append(epInfoBar);

            // Швидкі вкладки сезонів (коли 2–6 сезонів)
            if (hasMultipleSeasons && seasonsGrouped.order.length <= 6) {
                var sTabs = $('<div class="uakino-seasons"></div>');
                for (var st = 0; st < seasonsGrouped.order.length; st++) {
                    (function (sk) {
                        var sObj = seasonsGrouped.map[sk];
                        var unw = 0;
                        for (var ui = 0; ui < sObj.items.length; ui++) {
                            if (!isEpisodeWatched(film, sObj.items[ui])) unw++;
                        }
                        var lbl = (sObj.season > 0 ? ('Сезон ' + sObj.season) : 'Інше') + (unw > 0 ? (' • ' + unw + ' нов.') : ' • всі');
                        sTabs.append(makeChip(lbl, activeSeason === sk, function () {
                            renderFilmSources(film, sources, activeVoice, sk);
                        }));
                    })(seasonsGrouped.order[st]);
                }
                sTabs.append(makeChip('Усі (' + voiceItems.length + ')', activeSeason === 'all', function () {
                    renderFilmSources(film, sources, activeVoice, 'all');
                }));
                listBox.append(sTabs);
            }

            // Виведення серій / фільмів (із заголовками сезонів, якщо показано "Усі")
            var keysToShow = (activeSeason === 'all') ? seasonsGrouped.order : [activeSeason];
            for (var ki = 0; ki < keysToShow.length; ki++) {
                var key = keysToShow[ki];
                var group = seasonsGrouped.map[key];
                if (!group || !group.items.length) continue;

                if (hasMultipleSeasons && activeSeason === 'all') {
                    var sTitle = group.season > 0 ? ('Сезон ' + group.season) : 'Інші відео';
                    listBox.append($('<div class="uakino-section-title">' + escapeHtml(sTitle + ' • ' + group.items.length + ' еп.') + '</div>'));
                }

                var fallbackThumb = getFallbackThumb(object.movie, film);
                var grid = $('<div class="uakino-grid" style="margin:0 -1%;font-size:0.95em;"></div>');
                var hasAnyEp = false;
                for (var i = 0; i < group.items.length; i++) {
                    (function (src) {
                        if (src.episode) hasAnyEp = true;
                        var epBadge = formatEpisodeBadge(src, hasMultipleSeasons && activeSeason === 'all');
                        var epTitle = formatEpisodeTitle(src);
                        var subParts = [];
                        if (src.season) subParts.push('Сезон ' + src.season);
                        if (activeVoice) subParts.push(activeVoice);
                        var lwCur = getLastWatched(object.movie, state.seriesTitle || film.title);
                        var isLast = !!(lwCur && lwCur.filmUrl === film.url &&
                            (lwCur.season || 0) === (src.season || 0) &&
                            (lwCur.episode || 0) === (src.episode || 0) &&
                            (!lwCur.epTitle || lwCur.epTitle === src.title));
                        var prog = getEpisodeProgress(film, src);
                        if (state.onlyUnwatched && prog.watched) return;
                        var card = makeEpisodeCard(epTitle, subParts.join(' • '), epBadge, fallbackThumb, prog, { season: src.season || 0, episode: src.episode || 0 }, function () {
                            playSelectedSource(film, src, voiceItems, null, function () {
                                recordWatchHistory(object.movie, film, src, state.seriesTitle || film.title);
                                card.addClass('is-watched');
                                if (!card.find('.uakino-card-watched').length) {
                                    card.find('.uakino-card-media').append('<div class="uakino-card-watched" style="position:absolute;top:0.45em;right:0.45em;padding:0.15em 0.45em;border-radius:0.35em;background:#2e7d32;color:#fff;font-size:0.7em;font-weight:700;">OK</div>');
                                }
                            });
                        }, isLast);
                        card.on('hover:focus mouseenter', function () {
                            try {
                                var tKey = (src.season || 0) + ':' + (src.episode || 0);
                                var info = state.tmdbInfo[tKey];
                                if (!info && src.episode && state.tmdbInfo['1:' + src.episode]) {
                                    info = state.tmdbInfo['1:' + src.episode];
                                }
                                if (!info) {
                                    epInfoBar.html('Немає додаткового опису TMDB для цієї серії.');
                                    return;
                                }
                                var meta = [];
                                if (info.name) meta.push('<b>' + escapeHtml(info.name) + '</b>');
                                if (info.air_date) meta.push(escapeHtml(info.air_date));
                                if (info.runtime) meta.push(escapeHtml(info.runtime + ' хв'));
                                var hideSpoiler = !!getStorage(STORAGE.no_spoilers, false) && !prog.watched;
                                var ov = '';
                                if (info.overview) {
                                    ov = hideSpoiler
                                        ? '<div style="margin-top:0.25em;opacity:0.65;">Опис приховано (режим без спойлерів).</div>'
                                        : '<div style="margin-top:0.25em;opacity:0.88;">' + escapeHtml(info.overview.slice(0, 260) + (info.overview.length > 260 ? '...' : '')) + '</div>';
                                }
                                if (meta.length || ov) {
                                    epInfoBar.html('<div>' + meta.join(' • ') + '</div>' + ov).show();
                                } else {
                                    epInfoBar.html('Немає додаткового опису TMDB для цієї серії.');
                                }
                            } catch (e) {}
                        });
                        grid.append(card);
                    })(group.items[i]);
                }
                listBox.append(grid);

                // Асинхронно підвантажуємо справжні скріншоти та назви серій із TMDB
                // Якщо сезон у назві озвучення не вказаний (0), але це серіал — беремо 1 сезон
                var tmdbSeason = group.season > 0 ? group.season : (hasAnyEp ? 1 : 0);
                if (tmdbSeason > 0 && object.movie && object.movie.id) {
                    (function (domSeason, fetchSeason) {
                        fetchTmdbSeasonMap(object.movie, fetchSeason, function (epMap) {
                            if (destroyed || !epMap) return;
                            var imgs = listBox.find('img[data-season="' + domSeason + '"]');
                            for (var ii = 0; ii < imgs.length; ii++) {
                                var im = imgs[ii];
                                var eNum = parseInt(im.getAttribute('data-ep') || '0', 10);
                                var info = eNum ? epMap[eNum] : null;
                                if (!info) continue;
                                state.tmdbInfo[domSeason + ':' + eNum] = info;
                                state.tmdbInfo[fetchSeason + ':' + eNum] = info;
                                if (info.still) {
                                    im.src = info.still;
                                    im.style.display = 'block';
                                }
                                if (info.name) {
                                    var cardEl = $(im).closest('.uakino-card');
                                    var cSub = cardEl.find('.uakino-card-sub');
                                    var curSub = cSub.text();
                                    if (curSub && curSub.indexOf(info.name) === -1) {
                                        cSub.text(info.name + ' • ' + curSub);
                                    }
                                }
                            }
                        });
                    })(group.season, tmdbSeason);
                }
            }

            refreshFocus();
            try {
                var lwFocus = listBox.find('.uakino-card.is-last-watched').eq(0);
                if (lwFocus.length) {
                    Lampa.Controller.collectionFocus(lwFocus[0], scroll.render());
                }
            } catch (e) {}
        }

        function pickRandomIndex(len, avoidIdx) {
            if (len <= 1) return 0;
            var idx = Math.floor(Math.random() * len);
            if (avoidIdx >= 0 && idx === avoidIdx) {
                idx = (idx + 1 + Math.floor(Math.random() * (len - 1))) % len;
            }
            return idx;
        }

        function launchRandomFromPool(targetFilm, targetSources, preferredVoice) {
            var grp = groupVoices(targetSources);
            var voice = (preferredVoice && grp.map[preferredVoice]) ? preferredVoice : grp.order[0];
            var pool = grp.map[voice] || targetSources;
            if (!pool || !pool.length) {
                notify('Не знайдено серій для випадкового відтворення.');
                return;
            }

            var activePool = pool;
            if (state.onlyUnwatched) {
                var unwatchedPool = [];
                for (var ui = 0; ui < pool.length; ui++) {
                    if (!isEpisodeWatched(targetFilm, pool[ui])) unwatchedPool.push(pool[ui]);
                }
                if (unwatchedPool.length) activePool = unwatchedPool;
            }

            var lw = getLastWatched(object.movie, state.seriesTitle || targetFilm.title);
            var avoidIdx = -1;
            if (lw && lw.filmUrl === targetFilm.url) {
                for (var ai = 0; ai < activePool.length; ai++) {
                    if ((activePool[ai].season || 0) === (lw.season || 0) &&
                        (activePool[ai].episode || 0) === (lw.episode || 0) &&
                        (!lw.epTitle || activePool[ai].title === lw.epTitle)) {
                        avoidIdx = ai;
                        break;
                    }
                }
            }

            var chosen = activePool[pickRandomIndex(activePool.length, avoidIdx)];
            var labelSeason = chosen.season ? ('Сезон ' + chosen.season + ' • ') : '';
            diagLog('PLAYER', 'RANDOM: ' + targetFilm.title + ' | ' + voice + ' | ' + formatEpisodeTitle(chosen));

            // Якщо це інший сезон — оновлюємо екран під нього і ставимо фокус
            var markRandWatched = function () {
                recordWatchHistory(object.movie, targetFilm, chosen, state.seriesTitle || targetFilm.title);
            };
            if (state.currentFilm && state.currentFilm.url !== targetFilm.url) {
                renderFilmSources(targetFilm, targetSources, voice, chosen.season ? String(chosen.season) : 'all');
            }
            if (state.seriesSeasons && state.seriesSeasons.length > 1) {
                var crossQueue = buildCrossSeasonRandomQueue(targetFilm, chosen, voice, state.seriesSeasons);
                playSelectedSource(targetFilm, chosen, [chosen], crossQueue, markRandWatched);
                return;
            }

            var rest = [];
            for (var ri = 0; ri < pool.length; ri++) {
                if (pool[ri] !== chosen) rest.push(pool[ri]);
            }
            for (var si = rest.length - 1; si > 0; si--) {
                var rj = Math.floor(Math.random() * (si + 1));
                var tmp = rest[si]; rest[si] = rest[rj]; rest[rj] = tmp;
            }
            playSelectedSource(targetFilm, chosen, [chosen].concat(rest), null, markRandWatched);
        }

        function buildCrossSeasonRandomQueue(firstFilm, firstSrc, preferredVoice, allSeasons) {
            var playedKeys = {};
            playedKeys[firstFilm.url + '|' + (firstSrc.season || 0) + '|' + (firstSrc.episode || 0) + '|' + (firstSrc.title || '')] = true;
            var seasonSourcesCache = {};
            var poster = getFallbackThumb(object.movie, firstFilm);

            var list = [{
                isFirst: true,
                title: (firstFilm.title || '') + (firstSrc.title && firstSrc.title !== 'Дивитись' ? (' — ' + firstSrc.title) : ''),
                poster: poster
            }];

            var totalSlots = 24;
            for (var slot = 0; slot < totalSlots; slot++) {
                (function () {
                    var cell = {
                        title: (state.seriesTitle || firstFilm.title || PLUGIN_NAME) + ' — випадкова серія',
                        poster: poster
                    };
                    cell.url = function (call) {
                        var sObj = allSeasons[pickRandomIndex(allSeasons.length, -1)];
                        var sUrl = sObj.item.url;

                        function pickAndResolve(srcList) {
                            var grp = groupVoices(srcList);
                            var v = (preferredVoice && grp.map[preferredVoice]) ? preferredVoice : grp.order[0];
                            var epPool = grp.map[v] || srcList;
                            if (!epPool || !epPool.length) {
                                cell.url = '';
                                if (typeof call === 'function') call();
                                return;
                            }
                            var candidates = [];
                            for (var ci = 0; ci < epPool.length; ci++) {
                                var ep = epPool[ci];
                                var k = sUrl + '|' + (ep.season || 0) + '|' + (ep.episode || 0) + '|' + (ep.title || '');
                                if (playedKeys[k]) continue;
                                if (state.onlyUnwatched && isEpisodeWatched(sObj.item, ep)) continue;
                                candidates.push(ep);
                            }
                            var chosenEp = candidates.length
                                ? candidates[pickRandomIndex(candidates.length, -1)]
                                : epPool[pickRandomIndex(epPool.length, -1)];
                            var ck = sUrl + '|' + (chosenEp.season || 0) + '|' + (chosenEp.episode || 0) + '|' + (chosenEp.title || '');
                            playedKeys[ck] = true;

                            resolveStream(chosenEp.url, sUrl, function (ex) {
                                if (!ex || !ex.entries || !ex.entries.length) {
                                    cell.url = '';
                                    if (typeof call === 'function') call();
                                    return;
                                }
                                var e0 = ex.entries[0];
                                var qPick = (e0.qualityList && e0.qualityList.length > 1)
                                    ? pickPreferredQuality(e0.qualityList, getPreferredQuality())
                                    : null;
                                var epLabel = 'Сезон ' + sObj.season + (chosenEp.title && chosenEp.title !== 'Дивитись' ? (' • ' + chosenEp.title) : '');
                                cell.title = (state.seriesTitle || sObj.item.title) + ' — ' + epLabel;
                                cell.url = qPick ? qPick.url : e0.url;
                                cell.quality = e0.quality && Object.keys(e0.quality).length ? e0.quality : undefined;
                                cell.subtitles = ex.subtitles && ex.subtitles.length ? ex.subtitles : undefined;
                                cell.timeline = getTimelineFor(makeHash(makeEpisodeWatchKey(sObj.item, chosenEp)));
                                recordWatchHistory(object.movie, sObj.item, chosenEp, state.seriesTitle || sObj.item.title);
                                if (typeof call === 'function') call();
                            }, function () {
                                cell.url = '';
                                if (typeof call === 'function') call();
                            });
                        }

                        if (seasonSourcesCache[sUrl]) {
                            pickAndResolve(seasonSourcesCache[sUrl]);
                        } else {
                            loadFilmSources(sUrl, function (loadedSources) {
                                seasonSourcesCache[sUrl] = loadedSources;
                                pickAndResolve(loadedSources);
                            }, function () {
                                cell.url = '';
                                if (typeof call === 'function') call();
                            });
                        }
                    };
                    list.push(cell);
                })();
            }
            return list;
        }

        function playRandomEpisode(currentFilm, currentSources, currentVoice) {
            var allSeasons = state.seriesSeasons;
            if (allSeasons && allSeasons.length > 1) {
                var rIdx = pickRandomIndex(allSeasons.length, -1);
                var chosenSeason = allSeasons[rIdx];
                if (chosenSeason.item.url === currentFilm.url) {
                    launchRandomFromPool(currentFilm, currentSources, currentVoice);
                    return;
                }
                var gen = ++reqGen;
                self.activity.loader(true);
                clearNet();
                activeNet = loadFilmSources(chosenSeason.item.url, function (newSources) {
                    if (destroyed || gen !== reqGen) return;
                    self.activity.loader(false);
                    launchRandomFromPool(chosenSeason.item, newSources, currentVoice);
                }, function (errMsg) {
                    if (destroyed || gen !== reqGen) return;
                    self.activity.loader(false);
                    notify('Помилка завантаження сезону ' + chosenSeason.season + ': ' + errMsg);
                });
            } else {
                // Усі сезони або всі серії на поточній сторінці
                launchRandomFromPool(currentFilm, currentSources, currentVoice);
            }
        }

        function buildLazyEpisodeQueue(film, currentSrc, currentPlayUrl, currentTitle, currentQuality, currentSubs, episodePool) {
            if (!episodePool || episodePool.length <= 1) return null;
            var curHash = makeHash(makeEpisodeWatchKey(film, currentSrc));
            var poster = getFallbackThumb(object.movie, film);
            var list = [];
            for (var i = 0; i < episodePool.length; i++) {
                (function (ep) {
                    var isCurrent = (ep.url === currentSrc.url && (ep.title || '') === (currentSrc.title || ''));
                    if (isCurrent) {
                        list.push({
                            url: currentPlayUrl,
                            title: currentTitle,
                            quality: currentQuality && Object.keys(currentQuality).length ? currentQuality : undefined,
                            subtitles: currentSubs && currentSubs.length ? currentSubs : undefined,
                            timeline: getTimelineFor(curHash),
                            poster: poster
                        });
                        return;
                    }
                    var epTitle = film.title + (ep.title && ep.title !== 'Дивитись' ? (' — ' + ep.title) : '');
                    var cell = {
                        title: epTitle,
                        poster: poster
                    };
                    cell.url = function (call) {
                        resolveStream(ep.url, film.url, function (ex) {
                            if (!ex || !ex.entries || !ex.entries.length) {
                                cell.url = '';
                                notify('Не вдалося отримати потік для наступної серії.');
                                if (typeof call === 'function') call();
                                return;
                            }
                            var e0 = ex.entries[0];
                            var qPick = (e0.qualityList && e0.qualityList.length > 1)
                                ? pickPreferredQuality(e0.qualityList, getPreferredQuality())
                                : null;
                            var resolvedUrl = qPick ? qPick.url : e0.url;
                            recordWatchHistory(object.movie, film, ep, state.seriesTitle || film.title);
                            cell.url = resolvedUrl;
                            cell.quality = e0.quality && Object.keys(e0.quality).length ? e0.quality : undefined;
                            cell.subtitles = ex.subtitles && ex.subtitles.length ? ex.subtitles : undefined;
                            cell.timeline = getTimelineFor(makeHash(makeEpisodeWatchKey(film, ep)));
                            if (typeof call === 'function') call();
                        }, function (errMsg) {
                            cell.url = '';
                            notify('Помилка наступної серії: ' + errMsg);
                            if (typeof call === 'function') call();
                        });
                    };
                    list.push(cell);
                })(episodePool[i]);
            }
            // Автоперехід на 1-шу серію наступного сезону після завершення поточного
            if (state.seriesSeasons && state.seriesSeasons.length > 1) {
                var curSeasonIdx = -1;
                for (var sIdx = 0; sIdx < state.seriesSeasons.length; sIdx++) {
                    if (state.seriesSeasons[sIdx].item.url === film.url) {
                        curSeasonIdx = sIdx;
                        break;
                    }
                }
                if (curSeasonIdx >= 0 && curSeasonIdx + 1 < state.seriesSeasons.length) {
                    var nextSeasonObj = state.seriesSeasons[curSeasonIdx + 1];
                    var nextCell = {
                        title: (state.seriesTitle || film.title) + ' — Сезон ' + nextSeasonObj.season + ' (Серія 1)',
                        poster: poster
                    };
                    nextCell.url = function (call) {
                        loadFilmSources(nextSeasonObj.item.url, function (nextSources) {
                            var nGrp = groupVoices(nextSources);
                            var nVoice = (state.selectedVoice && nGrp.map[state.selectedVoice])
                                ? state.selectedVoice
                                : (pickFavoriteVoice(nGrp.order) || nGrp.order[0]);
                            var nPool = nGrp.map[nVoice] || nextSources;
                            if (!nPool || !nPool.length) {
                                nextCell.url = '';
                                if (typeof call === 'function') call();
                                return;
                            }
                            var firstEp = nPool[0];
                            resolveStream(firstEp.url, nextSeasonObj.item.url, function (ex) {
                                if (!ex || !ex.entries || !ex.entries.length) {
                                    nextCell.url = '';
                                    if (typeof call === 'function') call();
                                    return;
                                }
                                var e0 = ex.entries[0];
                                var qPick = (e0.qualityList && e0.qualityList.length > 1)
                                    ? pickPreferredQuality(e0.qualityList, getPreferredQuality())
                                    : null;
                                nextCell.title = nextSeasonObj.item.title + (firstEp.title && firstEp.title !== 'Дивитись' ? (' — ' + firstEp.title) : '');
                                nextCell.url = qPick ? qPick.url : e0.url;
                                nextCell.quality = e0.quality && Object.keys(e0.quality).length ? e0.quality : undefined;
                                nextCell.subtitles = ex.subtitles && ex.subtitles.length ? ex.subtitles : undefined;
                                nextCell.timeline = getTimelineFor(makeHash(makeEpisodeWatchKey(nextSeasonObj.item, firstEp)));
                                recordWatchHistory(object.movie, nextSeasonObj.item, firstEp, state.seriesTitle || nextSeasonObj.item.title);
                                if (typeof call === 'function') call();
                            }, function () {
                                nextCell.url = '';
                                if (typeof call === 'function') call();
                            });
                        }, function () {
                            nextCell.url = '';
                            if (typeof call === 'function') call();
                        });
                    };
                    list.push(nextCell);
                }
            }

            return list;
        }

        function playSelectedSource(film, src, episodePool, presetLazyQueue, onLaunched) {
            var gen = ++reqGen;
            self.activity.loader(true);
            clearNet();
            activeNet = resolveStream(src.url, film.url, function (extracted) {
                if (destroyed || gen !== reqGen) return;
                self.activity.loader(false);

                var entries = extracted.entries;
                var movieTitle = film.title + (src.title && src.title !== 'Дивитись' ? ' — ' + src.title : '');

                if (entries.length === 1) {
                    var single = entries[0];
                    // Якщо доступно декілька якостей — обираємо збережену або питаємо
                    if (single.qualityList && single.qualityList.length > 1) {
                        var prefQNow = getPreferredQuality();
                        var autoQ = pickPreferredQuality(single.qualityList, prefQNow);
                        if (autoQ) {
                            var lazyQ1 = presetLazyQueue || buildLazyEpisodeQueue(film, src, autoQ.url, movieTitle, single.quality, extracted.subtitles, episodePool);
                            if (presetLazyQueue && presetLazyQueue[0] && presetLazyQueue[0].isFirst) {
                                presetLazyQueue[0] = { url: autoQ.url, title: movieTitle, quality: single.quality && Object.keys(single.quality).length ? single.quality : undefined, subtitles: extracted.subtitles && extracted.subtitles.length ? extracted.subtitles : undefined, timeline: getTimelineFor(makeHash(makeEpisodeWatchKey(film, src))), poster: getFallbackThumb(object.movie, film) };
                            }
                            launchLampaPlayer({
                                url: autoQ.url,
                                title: movieTitle,
                                quality: single.quality
                            }, movieTitle, extracted.subtitles, null, {
                                hash: makeHash(makeEpisodeWatchKey(film, src)),
                                poster: getFallbackThumb(object.movie, film),
                                lazyQueue: lazyQ1,
                                onLaunched: onLaunched
                            });
                            return;
                        }
                        var qItems = [];
                        for (var i = 0; i < single.qualityList.length; i++) {
                            qItems.push({
                                title: single.qualityList[i].label,
                                url: single.qualityList[i].url
                            });
                        }
                        Lampa.Select.show({
                            title: 'Оберіть якість',
                            items: qItems,
                            onSelect: function (sel) {
                                var lazyQ3 = presetLazyQueue || buildLazyEpisodeQueue(film, src, sel.url, movieTitle, single.quality, extracted.subtitles, episodePool);
                                if (presetLazyQueue && presetLazyQueue[0] && presetLazyQueue[0].isFirst) {
                                    presetLazyQueue[0] = { url: sel.url, title: movieTitle, quality: single.quality && Object.keys(single.quality).length ? single.quality : undefined, subtitles: extracted.subtitles && extracted.subtitles.length ? extracted.subtitles : undefined, timeline: getTimelineFor(makeHash(makeEpisodeWatchKey(film, src))), poster: getFallbackThumb(object.movie, film) };
                                }
                                launchLampaPlayer({
                                    url: sel.url,
                                    title: movieTitle,
                                    quality: single.quality
                                }, movieTitle, extracted.subtitles, null, {
                                    hash: makeHash(makeEpisodeWatchKey(film, src)),
                                    poster: getFallbackThumb(object.movie, film),
                                    lazyQueue: lazyQ3,
                                    onLaunched: onLaunched
                                });
                            },
                            onBack: function () {
                                Lampa.Controller.toggle('content');
                            }
                        });
                    } else {
                        var lazyQ2 = presetLazyQueue || buildLazyEpisodeQueue(film, src, single.url, movieTitle, single.quality, extracted.subtitles, episodePool);
                        if (presetLazyQueue && presetLazyQueue[0] && presetLazyQueue[0].isFirst) {
                            presetLazyQueue[0] = { url: single.url, title: movieTitle, quality: single.quality && Object.keys(single.quality).length ? single.quality : undefined, subtitles: extracted.subtitles && extracted.subtitles.length ? extracted.subtitles : undefined, timeline: getTimelineFor(makeHash(makeEpisodeWatchKey(film, src))), poster: getFallbackThumb(object.movie, film) };
                        }
                        launchLampaPlayer(single, movieTitle, extracted.subtitles, null, {
                            hash: makeHash(makeEpisodeWatchKey(film, src)),
                            poster: getFallbackThumb(object.movie, film),
                            lazyQueue: lazyQ2,
                            onLaunched: onLaunched
                        });
                    }
                } else {
                    // Декілька серій/варіантів всередині Playerjs-дерева
                    var epItems = [];
                    for (var j = 0; j < entries.length; j++) {
                        epItems.push({
                            title: entries[j].title,
                            index: j
                        });
                    }
                    Lampa.Select.show({
                        title: 'Оберіть серію / потік',
                        items: epItems,
                        onSelect: function (sel) {
                            var chosen = entries[sel.index];
                            launchLampaPlayer(chosen, movieTitle + ' — ' + chosen.title, extracted.subtitles, entries, {
                                hash: makeHash(makeEpisodeWatchKey(film, src) + '|' + chosen.title),
                                poster: getFallbackThumb(object.movie, film),
                                onLaunched: onLaunched
                            });
                        },
                        onBack: function () {
                            Lampa.Controller.toggle('content');
                        }
                    });
                }
            }, function (errMsg, embedUrl) {
                if (destroyed || gen !== reqGen) return;
                self.activity.loader(false);
                notify(errMsg);
                openFallbackModal(embedUrl || src.url, errMsg);
            });
        }

        function openFilm(item) {
            var gen = ++reqGen;
            self.activity.loader(true);
            showSkeletonCards(5);
            clearNet();
            activeNet = loadFilmSources(item.url, function (sources) {
                if (destroyed || gen !== reqGen) return;
                self.activity.loader(false);
                var lw = getLastWatched(object.movie, state.seriesTitle || item.title);
                var savedVoice = (lw && lw.voice) ? lw.voice : '';
                var savedSeason = (lw && lw.season) ? String(lw.season) : '';
                renderFilmSources(item, sources, savedVoice, savedSeason);
            }, function (errMsg) {
                if (destroyed || gen !== reqGen) return;
                self.activity.loader(false);
                var lowErr = String(errMsg || '').toLowerCase();
                if (lowErr.indexOf('404') !== -1 || lowErr.indexOf('не знайдено') !== -1) {
                    diagLog('FILM', 'Сторінка 404 / видалена на сайті — показуємо «не знайдено» + схожі');
                    setHeader(state.lastQuery ? ('Результати для «' + state.lastQuery + '» (0)') : 'Фільм не знайдено', false);
                    showNotFoundWithSimilar(object.movie);
                    return;
                }
                notify(errMsg);
                showMessage(errMsg, true, function () { openFilm(item); });
            });
        }

        function runSearch(primaryQuery, fallbackQuery, year) {
            var gen = ++reqGen;
            state.lastQuery = primaryQuery;
            state.lastFallback = fallbackQuery || '';
            state.lastYear = year || '';
            self.activity.loader(true);
            showSkeletonCards(5);
            setHeader('Пошук «' + primaryQuery + '»...', false);
            clearNet();
            activeNet = searchUAKino(primaryQuery, function (items) {
                if (destroyed || gen !== reqGen) return;
                if (!items.length && fallbackQuery && fallbackQuery.toLowerCase() !== primaryQuery.toLowerCase() && getStorage(STORAGE.fallback_orig, true)) {
                    diagLog('SEARCH', 'Немає результатів, пробуємо оригінальну назву: "' + fallbackQuery + '"');
                    runSearch(fallbackQuery, '', year);
                    return;
                }
                self.activity.loader(false);
                var isTvCard = !!(object.movie && (object.movie.original_name || object.movie.name || object.movie.first_air_date));
                var cardUa = object.movie ? trimStr(object.movie.title || object.movie.name || '') : primaryQuery;
                var cardOrig = object.movie ? trimStr(object.movie.original_title || object.movie.original_name || '') : fallbackQuery;
                var scored = scoreResults(items, cardUa || primaryQuery, cardOrig || fallbackQuery, year, isTvCard);
                if (object.movie) {
                    var relevant = filterRelevantResults(scored);
                    if (!relevant.length) {
                        diagLog('SEARCH', 'Знайдено ' + items.length + ' нерелевантних карток (блок популярного?) — відфільтровано');
                        if (fallbackQuery && fallbackQuery.toLowerCase() !== primaryQuery.toLowerCase() && getStorage(STORAGE.fallback_orig, true)) {
                            runSearch(fallbackQuery, '', year);
                            return;
                        }
                        scored = [];
                    } else {
                        scored = relevant;
                    }
                }
                state.searchResults = scored;
                if (!state.autoResumed && object.movie) {
                    var lwAuto = getLastWatched(object.movie, primaryQuery);
                    if (lwAuto && lwAuto.filmUrl) {
                        var grpAuto = groupSearchBySeries(state.searchResults);
                        for (var gi = 0; gi < grpAuto.length; gi++) {
                            var ge = grpAuto[gi];
                            if (ge.isGroup) {
                                for (var si = 0; si < ge.seasons.length; si++) {
                                    if (ge.seasons[si].item.url === lwAuto.filmUrl) {
                                        state.autoResumed = true;
                                        state.seriesSeasons = ge.seasons;
                                        state.seriesTitle = ge.baseTitle;
                                        diagLog('HISTORY', 'Автопродовження: ' + ge.baseTitle + ' (Сезон ' + ge.seasons[si].season + ')');
                                        openFilm(ge.seasons[si].item);
                                        return;
                                    }
                                }
                            } else if (ge.item && ge.item.url === lwAuto.filmUrl) {
                                state.autoResumed = true;
                                diagLog('HISTORY', 'Автопродовження: ' + ge.item.title);
                                openFilm(ge.item);
                                return;
                            }
                        }
                    }
                }
                renderSearchResults(state.searchResults, primaryQuery);
            }, function (errMsg) {
                if (destroyed || gen !== reqGen) return;
                self.activity.loader(false);
                notify(errMsg);
                showMessage('Помилка пошуку: ' + errMsg, true, function () {
                    runSearch(primaryQuery, fallbackQuery, year);
                });
            });
        }

        this.initialize = function () {
            if (object.directItem && object.directItem.url) {
                state.searchResults = object.catalogSeasons && object.catalogSeasons.length > 1
                    ? object.catalogSeasons.map(function (s) { return s.item; })
                    : [object.directItem];
                state.seriesSeasons = object.catalogSeasons || null;
                openFilm(object.directItem);
                return;
            }
            var movie = object.movie || null;
            if (movie) {
                var uaTitle = trimStr(movie.title || movie.name || '');
                var origTitle = trimStr(movie.original_title || movie.original_name || '');
                var year = extractYear(movie.release_date || movie.first_air_date || '');
                var primary = uaTitle || origTitle;
                if (primary) {
                    runSearch(primary, origTitle, year);
                } else {
                    setHeader('Не вдалося визначити назву фільму', false);
                    showMessage('У картці відсутня назва фільму або серіалу.', false);
                }
            } else {
                setHeader('Головна сторінка плагіна', false);
                listBox.empty();
                var openCatalogBtn = makeRowItem(
                    'Каталог UAKino',
                    'Фільми, серіали, мультфільми та аніме',
                    'Відкрити',
                    function () { openCatalog('UAKino — Каталог', { path: '/filmy/' }); }
                );
                var openDiagBtn = makeRowItem(
                    'Діагностика плагіна',
                    'Статус API Lampa, останній пошук, сторінка фільму та журнал подій',
                    'Відкрити',
                    function () { showDiagnosticsModal(); }
                );
                listBox.append(openCatalogBtn);
                listBox.append(openDiagBtn);
                self.activity.loader(false);
                refreshFocus();
            }
        };
    }

    /* =========================================================================
     * 11. Інтеграція з інтерфейсом Lampa (картка, меню, налаштування, маніфест)
     * ========================================================================= */

    /* =========================================================================
     * 10b. Архітектура «Вільне кіно»: Screen, choose() та Каталог (без кнопки Пошук)
     * ========================================================================= */
    var CATALOG_ID = 'uakino_v2_catalog';
    var CATALOG_CATEGORIES = [
        { title: 'Фільми', path: '/filmy/' },
        { title: 'Серіали', path: '/seriesss/' },
        { title: 'Мультфільми', path: '/cartoon/' },
        { title: 'Аніме', path: '/animeukr/' }
    ];

    function chooseOption(title, options, onSelect) {
        var controller = (Lampa.Controller && typeof Lampa.Controller.enabled === 'function')
            ? (Lampa.Controller.enabled().name || 'content')
            : 'content';
        Lampa.Select.show({
            title: title,
            items: options.map(function (o) { return { title: o[0], value: o[1], selected: !!o[2] }; }),
            onSelect: function (item) {
                try { Lampa.Controller.toggle(controller); } catch (e) {}
                onSelect(item.value, item.title);
            },
            onBack: function () {
                try { Lampa.Controller.toggle(controller); } catch (e) {}
            }
        });
    }

    function openCatalog(title, params) {
        try {
            Lampa.Activity.push({
                url: '',
                title: title || 'UAKino — Каталог',
                component: CATALOG_ID,
                params: params || { path: '/filmy/' },
                page: 1
            });
        } catch (err) {
            notify('Помилка відкриття каталогу: ' + (err && err.message ? err.message : err));
        }
    }

    function CatalogScreen(component) {
        var scroll = new Lampa.Scroll({ mask: true, over: true });
        var html = $('<div class="uk"></div>');
        var body = $('<div class="uk__body"></div>');
        var last = false;

        scroll.append(body);
        html.append(scroll.render());

        this.body = body;

        this.focusable = function (element, onEnter) {
            element.addClass('selector');
            element.on('hover:focus', function () {
                last = element[0];
                scroll.update(element, true);
            });
            element.on('hover:enter click', onEnter);
            return element;
        };

        this.render = function () { return html; };

        this.refresh = function () {
            try {
                if (Lampa.Activity.active().activity === component.activity) component.activity.toggle();
            } catch (e) {}
        };

        this.reset = function () {
            last = false;
            body.empty();
            scroll.reset();
        };

        this.message = function (text, retry) {
            body.append($('<div class="uk__message"></div>').text(text));
            if (retry) body.append(this.focusable($('<div class="uk__button">Спробувати ще раз</div>'), retry));
        };

        this.start = function () {
            Lampa.Controller.add('content', {
                toggle: function () {
                    Lampa.Controller.collectionSet(scroll.render());
                    Lampa.Controller.collectionFocus(last, scroll.render());
                },
                left: function () {
                    if (typeof Navigator !== 'undefined' && Navigator.canmove('left')) Navigator.move('left');
                    else Lampa.Controller.toggle('menu');
                },
                right: function () { if (typeof Navigator !== 'undefined') Navigator.move('right'); },
                up: function () {
                    if (typeof Navigator !== 'undefined' && Navigator.canmove('up')) Navigator.move('up');
                    else Lampa.Controller.toggle('head');
                },
                down: function () { if (typeof Navigator !== 'undefined') Navigator.move('down'); },
                back: function () { Lampa.Activity.backward(); }
            });
            Lampa.Controller.toggle('content');
        };

        this.destroy = function () {
            try { scroll.destroy(); } catch (e) {}
            html.remove();
        };
    }

    function CatalogComponent(object) {
        var self = this;
        var screen, toolbar, grid, moreWrap;
        var activeNet = null;
        var params = object.params || { path: '/filmy/' };
        var page = 0;
        var busy = false;
        var dead = false;

        function btn(text, onEnter) {
            return screen.focusable($('<div class="uk__button"></div>').text(text), onEnter);
        }

        function buildToolbar() {
            btn('Категорії', function () {
                chooseOption('Категорії UAKino', CATALOG_CATEGORIES.map(function (c, i) {
                    return [c.title, i, c.path === params.path];
                }), function (i) {
                    openCatalog('UAKino — ' + CATALOG_CATEGORIES[i].title, { path: CATALOG_CATEGORIES[i].path });
                });
            }).appendTo(toolbar);

            btn('Діагностика', showDiagnosticsModal).appendTo(toolbar);
        }

        function openCatalogItem(item, groupSeasons) {
            var target = item || (groupSeasons && groupSeasons[0] && groupSeasons[0].item);
            if (!target) return;
            Lampa.Activity.push({
                url: '',
                title: 'UAKino — ' + (target.title || ''),
                component: PLUGIN_ID,
                directItem: target,
                catalogSeasons: groupSeasons || null,
                movie: null,
                page: 1
            });
        }

        function makeCard(item, groupSeasons) {
            var badge = groupSeasons ? (groupSeasons.length + ' сез.') : (item.quality || '');
            var el = $('<div class="uk__card">' +
                '<div class="uk__poster"><img loading="lazy">' +
                (badge ? '<span>' + escapeHtml(badge) + '</span>' : '') + '</div>' +
                '<div class="uk__name">' + escapeHtml(item.title) + '</div>' +
                '<div class="uk__year">' + escapeHtml(item.year || '') + '</div></div>');
            if (item.poster) el.find('img').attr('src', item.poster);
            return screen.focusable(el, function () {
                if (groupSeasons && groupSeasons.length > 1) {
                    chooseOption(item.title + ' — сезон', groupSeasons.map(function (s, idx) {
                        return ['Сезон ' + s.season + (s.item.year ? ' (' + s.item.year + ')' : ''), idx];
                    }), function (idx) {
                        openCatalogItem(groupSeasons[idx].item, groupSeasons);
                    });
                } else {
                    openCatalogItem(item, null);
                }
            });
        }

        function renderCards(items) {
            var grouped = groupSearchBySeries(items);
            grouped.forEach(function (g) {
                if (g.isGroup && g.seasons && g.seasons.length > 1) {
                    var groupCard = {
                        title: g.baseTitle || g.seasons[0].item.title,
                        poster: g.poster || g.seasons[0].item.poster || '',
                        year: g.yearRange || g.seasons[0].item.year || '',
                        quality: g.quality || g.seasons[0].item.quality || '',
                        url: g.seasons[0].item.url
                    };
                    makeCard(groupCard, g.seasons).appendTo(grid);
                } else {
                    var singleItem = g.item || (g.seasons && g.seasons[0] ? g.seasons[0].item : null);
                    if (singleItem) makeCard(singleItem, null).appendTo(grid);
                }
            });
        }

        function loadPage(nextPage) {
            if (busy || dead) return;
            busy = true;
            page = nextPage;
            self.activity.loader(true);
            var domain = getDomain();
            var path = params.path || '/filmy/';
            var url = domain + path + (page > 1 ? ('page/' + page + '/') : '');

            activeNet = httpRequest({ url: url, referer: domain + '/' }, function (html) {
                if (dead) return;
                busy = false;
                self.activity.loader(false);
                var items = parseSearchHtml(html);
                if (!items.length && page === 1) {
                    screen.message('На цій сторінці каталогу нічого не знайдено.', function () { loadPage(1); });
                    screen.refresh();
                    return;
                }
                renderCards(items);
                moreWrap.empty();
                if (items.length >= 12) {
                    btn('Показати ще', function () { loadPage(page + 1); }).appendTo(moreWrap);
                }
                screen.refresh();
            }, function (errMsg) {
                if (dead) return;
                busy = false;
                self.activity.loader(false);
                screen.message('Помилка завантаження каталогу: ' + errMsg, function () { loadPage(page); });
                screen.refresh();
            });
        }

        this.create = function () {
            screen = new CatalogScreen(self);
            toolbar = $('<div class="uk__toolbar"></div>').appendTo(screen.body);
            grid = $('<div class="uk__grid"></div>').appendTo(screen.body);
            moreWrap = $('<div class="uk__more"></div>').appendTo(screen.body);
            buildToolbar();
            loadPage(1);
            return screen.render();
        };

        this.start = function () { screen.start(); };
        this.pause = function () {};
        this.stop = function () {};
        this.render = function () { return screen.render(); };
        this.destroy = function () {
            dead = true;
            if (activeNet && typeof activeNet.clear === 'function') {
                try { activeNet.clear(); } catch (e) {}
            }
            if (screen) screen.destroy();
        };
    }

    function openUAKino(movie) {
        try {
            var label = movie ? (movie.title || movie.name || '') : 'Головне меню';
            diagLog('OPEN', 'Натиснуто кнопку UAKino (' + label + ')');
            if (!Lampa.Activity || typeof Lampa.Activity.push !== 'function') {
                diagLog('OPEN', 'Lampa.Activity.push недоступний', true);
                notify('Помилка: Lampa.Activity.push недоступний.');
                return;
            }
            if (movie) {
                Lampa.Activity.push({
                    url: '',
                    title: 'UAKino — ' + (movie.title || movie.name || ''),
                    component: PLUGIN_ID,
                    movie: movie,
                    page: 1
                });
            } else {
                openCatalog('UAKino — Фільми', { path: '/filmy/' });
            }
        } catch (err) {
            diagLog('OPEN', 'Помилка відкриття UAKino: ' + (err && err.message ? err.message : err), true);
            notify('Помилка відкриття: ' + (err && err.message ? err.message : err));
        }
    }

    function injectStyles() {
        var styleId = 'uakino-v2-styles';
        if (document.getElementById(styleId)) return;
        var st = document.createElement('style');
        st.id = styleId;
        st.type = 'text/css';
        st.innerHTML =
            '.full-start__button.view--uakino{background:linear-gradient(135deg,#0057b7,#003f8a);color:#fff;}' +
            '.full-start__button.view--uakino.focus{background:linear-gradient(135deg,#ffd700,#e6b800)!important;color:#111!important;}';
        st.innerHTML +=
            '.uk{height:100%}.uk__body{padding:1.2em 1.5em}' +
            '.uk__toolbar{display:flex;flex-wrap:wrap;margin-bottom:1em}' +
            '.uk__toolbar .uk__button{margin-right:.5em;margin-bottom:.5em}' +
            '.uk__grid{display:flex;flex-direction:row;flex-wrap:wrap;align-items:flex-start;width:100%;margin:0 -.4em;box-sizing:border-box}' +
            '.uk__button{padding:.6em 1.4em;border-radius:.5em;background:rgba(255,255,255,.14);color:#fff;display:inline-block;cursor:pointer;font-size:.95em;font-weight:600}' +
            '.uk__button.focus{background:#fff!important;color:#000!important}' +
            '.uk__card{display:inline-block;vertical-align:top;width:16.66%;box-sizing:border-box;padding:0 .4em 1em;cursor:pointer}' +
            '.uk__poster{position:relative;width:100%;padding-bottom:148%;background:#1e242e;border-radius:.55em;overflow:hidden}' +
            '.uk__poster img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;display:block}' +
            '.uk__poster span{position:absolute;right:.35em;bottom:.35em;background:rgba(0,0,0,.78);color:#fff;padding:.12em .42em;border-radius:.3em;font-size:.76em;font-weight:700}' +
            '.uk__card.focus .uk__poster{box-shadow:0 0 0 .24em #fff}' +
            '.uk__name{margin-top:.45em;max-height:2.6em;overflow:hidden;line-height:1.3;font-size:.9em;word-wrap:break-word}' +
            '.uk__year{opacity:.65;font-size:.8em;margin-top:.15em}' +
            '.uk__message{padding:1em 0;width:100%}' +
            '.uk__more{margin-top:.6em;margin-bottom:1.2em;text-align:center;width:100%;clear:both}' +
            '@media(max-width:700px){.uk__card{width:33.33%}}';
        document.head.appendChild(st);
    }

    function addCardButton() {
        Lampa.Listener.follow('full', function (e) {
            if (!e || e.type !== 'complite') return;
            DIAG.state.card_event_fired = true;

            try {
                var root = e.object.activity.render();
                if (!root || !root.length) return;
                if (root.find('.view--uakino').length) return;

                var container = root.find('.full-start-new__buttons');
                if (!container.length) container = root.find('.full-start__buttons');
                if (!container.length) {
                    diagLog('CARD', 'Контейнер кнопок картки не знайдено', true);
                    return;
                }

                var icon = '<svg class="button__icon" width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
                    '<path d="M8 5v14l11-7L8 5z" fill="currentColor"/></svg>';
                var btn = $('<div class="full-start__button selector view--online view--uakino">' + icon + '<span>UAKino</span></div>');

                var cardLastPress = 0;
                btn.on('hover:enter click', function (ev) {
                    if (ev && ev.stopPropagation) ev.stopPropagation();
                    var now = Date.now();
                    if (now - cardLastPress < 400) return;
                    cardLastPress = now;
                    openUAKino(e.data && e.data.movie ? e.data.movie : null);
                });

                container.prepend(btn);
                DIAG.state.card_button_added = true;
                diagLog('CARD', 'Кнопку UAKino додано в картку фільму');
            } catch (err) {
                diagLog('CARD', 'Помилка додавання кнопки: ' + err.message, true);
            }
        });
    }

    function addMenuItem() {
        var iconSvg = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
            '<rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="2"/>' +
            '<path d="M10 9l5 3-5 3V9z" fill="currentColor"/></svg>';

        // Офіційний спосіб, якщо доступний у збірці
        if (Lampa.Menu && typeof Lampa.Menu.addButton === 'function') {
            try {
                Lampa.Menu.addButton(iconSvg, PLUGIN_NAME, function () {
                    openUAKino(null);
                });
                DIAG.state.menu_added = true;
                diagLog('MENU', 'Пункт меню додано через Lampa.Menu.addButton');
                return;
            } catch (e) {}
        }

        // Надійний резерв через DOM .menu .menu__list (із захистом від дублікатів)
        try {
            var menuList = $('.menu .menu__list').eq(0);
            if (!menuList.length) {
                diagLog('MENU', 'Контейнер .menu .menu__list не знайдено', true);
                return;
            }
            if (menuList.find('[data-action="' + PLUGIN_ID + '"]').length) {
                DIAG.state.menu_added = true;
                return;
            }
            var item = $(
                '<li class="menu__item selector" data-action="' + PLUGIN_ID + '">' +
                    '<div class="menu__ico">' + iconSvg + '</div>' +
                    '<div class="menu__text">' + PLUGIN_NAME + '</div>' +
                '</li>'
            );
            var menuLastPress = 0;
            item.on('hover:enter click', function (ev) {
                if (ev && ev.stopPropagation) ev.stopPropagation();
                var now = Date.now();
                if (now - menuLastPress < 400) return;
                menuLastPress = now;
                openUAKino(null);
            });
            menuList.append(item);
            DIAG.state.menu_added = true;
            diagLog('MENU', 'Пункт меню додано в .menu .menu__list');
        } catch (err) {
            diagLog('MENU', 'Помилка додавання пункту меню: ' + err.message, true);
        }
    }

    var SUPPORT_TG_URL = 'https://t.me/lampa_ukr';
    var SUPPORT_QR_DATA = 'data:image/jpeg;base64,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';

    function showSupportModal() {
        var box = $(
            '<div style="text-align:center;padding:0.8em 0.5em 0.4em;line-height:1.5;">' +
                '<div style="font-size:1.05em;margin-bottom:0.9em;opacity:0.95;">Для питань і побажань пишіть у групу</div>' +
                '<div style="display:inline-block;background:#fff;padding:0.6em;border-radius:1em;margin-bottom:0.9em;box-shadow:0 6px 24px rgba(0,0,0,0.35);">' +
                    '<img src="' + SUPPORT_QR_DATA + '" alt="QR @lampa_ukr" style="display:block;width:210px;height:auto;border-radius:0.6em;">' +
                '</div>' +
                '<div style="font-size:1.08em;font-weight:700;color:#4fc3f7;margin-bottom:0.25em;">' + escapeHtml(SUPPORT_TG_URL) + '</div>' +
                '<div style="font-size:0.86em;opacity:0.7;">Скануйте QR-код камерою телефону для швидкого переходу</div>' +
            '</div>'
        );

        var openBtn = $('<div class="selector uk__button" style="display:inline-block;margin-top:1em;padding:0.6em 1.5em;border-radius:0.5em;background:rgba(34,158,217,0.85);color:#fff;font-size:0.92em;font-weight:600;cursor:pointer;">Відкрити Telegram</div>');
        openBtn.on('hover:enter click', function () {
            try {
                window.open(SUPPORT_TG_URL, '_blank');
            } catch (e) {}
        });
        box.append(openBtn);

        var prevCtrl = (Lampa.Controller && typeof Lampa.Controller.enabled === 'function')
            ? (Lampa.Controller.enabled().name || 'settings_component')
            : 'settings_component';

        Lampa.Modal.open({
            title: 'Зворотній зв’язок — @lampa_ukr',
            html: box,
            size: 'medium',
            onBack: function () {
                Lampa.Modal.close();
                try { Lampa.Controller.toggle(prevCtrl); } catch (e) {}
            }
        });
    }

    function addSettings() {
        if (!Lampa.SettingsApi || typeof Lampa.SettingsApi.addComponent !== 'function') return;

        try {
            Lampa.SettingsApi.addComponent({
                component: PLUGIN_ID,
                name: PLUGIN_NAME,
                icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
                    '<rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="2"/>' +
                    '<path d="M10 9l5 3-5 3V9z" fill="currentColor"/></svg>'
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: STORAGE.domain, type: 'input', values: '', default: DEFAULT_DOMAIN },
                field: { name: 'Домен UAKino', description: 'За замовчуванням: ' + DEFAULT_DOMAIN }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: STORAGE.use_proxy, type: 'trigger', default: true },
                field: {
                    name: 'Використовувати проксі',
                    description: 'Вимкніть, якщо пристрій має прямий доступ без CORS'
                }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: STORAGE.proxy, type: 'input', values: '', default: DEFAULT_PROXY },
                field: {
                    name: 'Проксі URL (для LG webOS)',
                    description: 'За замовчуванням: ' + DEFAULT_PROXY
                }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: STORAGE.timeout, type: 'input', values: '', default: '15' },
                field: { name: 'Тайм-аут запитів (сек)', description: 'Від 5 до 60 секунд' }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: STORAGE.fallback_orig, type: 'trigger', default: true },
                field: { name: 'Пошук за оригінальною назвою', description: 'Якщо за українською назвою нічого не знайдено' }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: {
                    name: STORAGE.play_mode,
                    type: 'select',
                    values: {
                        auto: 'Авто (Lampa Player + резерв)',
                        player_only: 'Тільки Lampa Player'
                    },
                    default: 'auto'
                },
                field: { name: 'Режим відтворення', description: 'Спосіб запуску знайдених відео' }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: STORAGE.fav_voice, type: 'input', values: '', default: '' },
                field: {
                    name: 'Пріоритетне озвучення',
                    description: 'Студії через кому, наприклад: DniproFilm, Sunnysiders'
                }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: STORAGE.no_spoilers, type: 'trigger', default: false },
                field: {
                    name: 'Без спойлерів',
                    description: 'Приховувати опис сюжету для непереглянутих серій'
                }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: STORAGE.mirrors, type: 'input', values: '', default: '' },
                field: {
                    name: 'Резервні дзеркала UAKino',
                    description: 'Домени через кому на випадок збою основного сайту'
                }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: 'uakino_ua_clear_cache_btn', type: 'trigger' },
                field: {
                    name: 'Очистити кеш',
                    description: 'Скинути кеш пошуку, сторінок фільмів та TMDB'
                },
                onChange: function () {
                    cacheClear();
                }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: 'uakino_ua_support_btn', type: 'trigger' },
                field: {
                    name: 'Зворотній зв’язок (Telegram)',
                    description: 'Для питань і побажань пишіть у групу: ' + SUPPORT_TG_URL + ' (натисніть для QR-коду)'
                },
                onChange: function () {
                    showSupportModal();
                }
            });

            Lampa.SettingsApi.addParam({
                component: PLUGIN_ID,
                param: { name: 'uakino_ua_diag_btn', type: 'trigger' },
                field: { name: 'Діагностика', description: 'Показати стан плагіна та журнал подій' },
                onChange: function () {
                    showDiagnosticsModal();
                }
            });

        } catch (err) {
            diagLog('SETTINGS', 'Помилка створення налаштувань: ' + err.message, true);
        }
    }

    function registerManifest() {
        var manifest = {
            type: 'video',
            version: PLUGIN_VERSION,
            name: PLUGIN_NAME,
            description: 'Незалежний плагін перегляду фільмів та серіалів із сайту uakino.best',
            component: PLUGIN_ID
        };

        try {
            if (!Lampa.Manifest) Lampa.Manifest = {};
            if (Array.isArray(Lampa.Manifest.plugins)) {
                var exists = false;
                for (var i = 0; i < Lampa.Manifest.plugins.length; i++) {
                    if (Lampa.Manifest.plugins[i] && Lampa.Manifest.plugins[i].component === PLUGIN_ID) {
                        exists = true;
                        break;
                    }
                }
                if (!exists) Lampa.Manifest.plugins.push(manifest);
            } else if (typeof Lampa.Manifest.plugins === 'object' && Lampa.Manifest.plugins !== null) {
                Lampa.Manifest.plugins[PLUGIN_ID] = manifest;
            } else {
                Lampa.Manifest.plugins = [manifest];
            }
        } catch (e) {
            diagLog('MANIFEST', 'Помилка реєстрації маніфесту: ' + e.message, true);
        }
    }

    /* =========================================================================
     * 12. Ініціалізація та запуск (без нескінченних циклів)
     * ========================================================================= */
    function startPlugin() {
        if (window.__uakino_merged_started) return;
        window.__uakino_merged_started = true;

        try {
            if (!checkLampaApi()) {
                notify('Не всі модулі API Lampa доступні. Перевірте діагностику.');
            }
            ensureDefaults();
            injectStyles();
            registerManifest();

            if (Lampa.Component && typeof Lampa.Component.add === 'function') {
                Lampa.Component.add(PLUGIN_ID, UAKinoComponent);
                Lampa.Component.add(CATALOG_ID, CatalogComponent);
                DIAG.state.component_registered = true;
                diagLog('COMPONENT', 'Компонент ' + PLUGIN_ID + ' зареєстровано');
            } else {
                diagLog('COMPONENT', 'Lampa.Component.add недоступний', true);
            }

            addSettings();
            // Кнопку UAKino прибрано з лівого меню за запитом користувача
            addCardButton();

            detectPlatformInfo();
            DIAG.state.init_done = true;
            diagLog('INIT', 'Плагін UAKino v' + PLUGIN_VERSION + ' успішно ініціалізовано');
        } catch (err) {
            diagLog('INIT', 'Критична помилка старту: ' + (err && err.message ? err.message : err), true);
            notify('Помилка ініціалізації: ' + (err && err.message ? err.message : err));
        }
    }

    var bootAttempts = 0;
    var MAX_BOOT_ATTEMPTS = 25; // максимум ~5 секунд очікування

    function bootstrap() {
        if (typeof Lampa === 'undefined') {
            bootAttempts++;
            if (bootAttempts > MAX_BOOT_ATTEMPTS) {
                diagLog('BOOT', 'Перевищено ліміт очікування Lampa', true);
                return;
            }
            setTimeout(bootstrap, 200);
            return;
        }

        if (window.appready) {
            startPlugin();
        } else if (Lampa.Listener && typeof Lampa.Listener.follow === 'function') {
            Lampa.Listener.follow('app', function (e) {
                if (e && e.type === 'ready') startPlugin();
            });
            // Страховочний таймер на випадок, якщо подія ready вже відбулася
            setTimeout(function () {
                if (window.appready && !window.__uakino_merged_started) startPlugin();
            }, 1500);
        } else {
            startPlugin();
        }
    }

    bootstrap();
})();