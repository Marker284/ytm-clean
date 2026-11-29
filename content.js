// SPDX-License-Identifier: GPL-3.0-or-later
// Работает на music.youtube.com: следит за треком, получает текст и глушит мат.
(() => {
  const T = self.YtmCleanTiming;
  const P = self.YtmCleanProfanity;
  const VC = self.YtmCleanVocalCut;
  const I = self.YtmCleanI18n;
  const log = (...a) => console.log('[ytm-clean]', ...a);

  const DEFAULTS = {
    lang: 'auto',          // язык подсказок: 'auto' | 'ru' | 'en'
    enabled: true,
    mode: 'word',          // 'word' — только слово, 'line' — вся строка
    padBefore: 0.45,
    padAfter: 0.35,
    rude: false,           // глушить ещё и «сука/говно/жопа»
    english: true,         // глушить английский мат
    effect: 'cut',         // 'cut' — вырезать голос (музыка играет), 'silence' — тишина
    unknown: 'skip-if-mat', // 'play' | 'skip-if-mat' | 'skip'
    sources: { lrclib: true, netease: true, ytm: true, genius: true, lyricsovh: true },
    offsets: {},           // сдвиг текста по трекам, сек
  };

  const state = {
    settings: { ...DEFAULTS },
    track: null,           // {artist,title,album,duration,key}
    pendingKey: null,
    pendingSince: 0,
    lyrics: null,          // ответ background
    lines: [],
    ranges: [],
    hits: [],
    status: 'idle',
    muted: false,
  };

  // ---------- звук ----------
  // Основной путь — Web Audio: видео → dry (как есть) и → вырез голоса → wet.
  // На время слова dry уходит в 0, а wet — в 1 (режим «вырез») или остаётся 0 (тишина).
  // Плеер и его громкость не трогаются. Пока AudioContext не запущен
  // (нужен клик по странице), глушим через video.muted.
  const audio = { ctx: null, dry: null, wet: null, cut: null, attached: new WeakSet(), weMuted: false, preview: 0 };

  function video() {
    return document.querySelector('#movie_player video') || document.querySelector('video');
  }

  function ensureGraph(v) {
    if (!v || audio.attached.has(v)) return;
    try {
      audio.ctx = audio.ctx || new AudioContext({ latencyHint: 'interactive' });
      if (audio.ctx.state !== 'running') return; // подключимся после жеста пользователя
      const ctx = audio.ctx;
      const src = ctx.createMediaElementSource(v);
      if (!audio.dry) {
        audio.dry = ctx.createGain();
        audio.dry.connect(ctx.destination);
        audio.wet = ctx.createGain();
        audio.wet.gain.value = 0;
        audio.wet.connect(ctx.destination);
        audio.cut = VC.create(ctx);
        audio.cut.output.connect(audio.wet);
      }
      src.connect(audio.dry);
      src.connect(audio.cut.input);
      audio.attached.add(v);
      if (audio.weMuted) { v.muted = false; audio.weMuted = false; }
      log('Web Audio подключён');
    } catch (e) {
      log('Web Audio недоступен, глушу через muted:', e.message);
    }
  }

  function resumeOnGesture() {
    if (audio.ctx && audio.ctx.state === 'running') return;
    audio.ctx = audio.ctx || new AudioContext({ latencyHint: 'interactive' });
    audio.ctx.resume().then(() => ensureGraph(video())).catch(() => {});
  }
  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, resumeOnGesture, true);

  function setMuted(m) {
    if (state.muted === m) return;
    state.muted = m;
    const v = video();
    console.debug('[ytm-clean]', m ? 'тишина' : 'звук', v ? v.currentTime.toFixed(2) : '');
    if (v && audio.attached.has(v) && audio.dry) {
      const t = audio.ctx.currentTime;
      const cut = state.settings.effect === 'cut' || audio.preview > Date.now();
      audio.dry.gain.setTargetAtTime(m ? 0 : 1, t, 0.012);
      audio.wet.gain.setTargetAtTime(m && cut ? 1 : 0, t, 0.012);
    } else if (v) {
      if (m && !v.muted) { v.muted = true; audio.weMuted = true; }
      if (!m && audio.weMuted) { v.muted = false; audio.weMuted = false; }
    }
  }

  function isAd() {
    return !!document.querySelector('#movie_player.ad-showing, .ad-showing, .ad-interrupting');
  }

  function tick() {
    const v = video();
    if (!v) return;
    ensureGraph(v);
    // «Послушать вырез» из попапа: несколько секунд обработка включена без мата.
    if (audio.preview > Date.now()) return setMuted(true);
    if (!state.settings.enabled || isAd() || !state.ranges.length) return setMuted(false);
    // Небольшое опережение компенсирует задержку звукового тракта и шаг таймера.
    const t = v.currentTime + 0.06 * (v.playbackRate || 1);
    setMuted(state.ranges.some((r) => t >= r.start && t < r.end));
  }

  // ---------- трек ----------
  function readTrack() {
    const v = video();
    if (!v || isAd() || !isFinite(v.duration) || v.duration <= 0) return null;
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    let title = md && md.title;
    let artist = md && md.artist;
    let album = md && md.album;
    if (!title) {
      title = document.querySelector('ytmusic-player-bar .title')?.textContent?.trim();
      const by = document.querySelector('ytmusic-player-bar .byline')?.textContent || '';
      const parts = by.split('•').map((s) => s.trim());
      artist = parts[0];
      album = parts.length > 2 ? parts[1] : '';
    }
    if (!title || !artist) return null;
    artist = artist.replace(/\s*-\s*Topic$/i, '');
    const duration = Math.round(v.duration * 10) / 10;
    return { artist, title, album: album || '', duration, key: `${artist}|${title}` };
  }

  function watchTrack() {
    const tr = readTrack();
    if (!tr) return;
    // YouTube уточняет длительность на ходу (47 → 48 с), поэтому мелкие изменения
    // не считаются новым треком; большое расхождение — другая версия песни.
    if (state.track && tr.key === state.track.key && Math.abs(tr.duration - state.track.duration) <= 3) return;
    // Метаданные и длительность меняются не одновременно — ждём, пока устоится.
    if (tr.key !== state.pendingKey) { state.pendingKey = tr.key; state.pendingSince = Date.now(); return; }
    if (Date.now() - state.pendingSince < 600) return;
    state.track = tr;
    loadLyrics(tr);
  }

  // Корреляция каналов меряется на ходу, пока трек играет (раз в 100 мс, ~2 с окна).
  setInterval(() => {
    const v = video();
    if (audio.cut && v && !v.paused && !isAd() && audio.ctx.state === 'running') audio.cut.measure();
  }, 100);

  async function loadLyrics(tr) {
    if (audio.cut) audio.cut.reset();
    Object.assign(state, { lyrics: null, lines: [], ranges: [], hits: [], status: 'loading' });
    setMuted(false);
    badge();
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: 'lookup', track: tr });
    } catch (e) {
      res = { status: 'error', error: String(e) };
    }
    if (state.track !== tr) return; // трек уже сменился
    // Таймингов нигде нет — добавим текст из самого YouTube Music (для решения «есть ли мат»).
    if (res.status !== 'synced' && res.status !== 'error' && state.settings.sources.ytm !== false) {
      const text = await ytmLyrics().catch((e) => { log('YTM-текст:', e.message); return null; });
      if (state.track !== tr) return;
      res = { ...res, plains: [...(res.plains || [])], tried: [...(res.tried || []), { source: 'ytm', found: !!text }] };
      if (text) { res.plains.unshift({ source: 'ytm', text }); res.status = 'plain'; }
    }
    state.lyrics = res;
    rebuild();
    log(tr.key, '→', state.status, JSON.stringify(state.ranges.map((r) => [+r.start.toFixed(2), +r.end.toFixed(2)])));
    maybeSkip();
  }

  function filter() {
    return { rude: state.settings.rude, english: state.settings.english };
  }

  function rebuild() {
    const s = state.settings;
    const res = state.lyrics;
    const tr = state.track;
    if (!res || !tr) return badge();
    if (res.status === 'synced') {
      state.lines = T.parseLRC(res.synced);
      const out = T.buildRanges(state.lines, {
        mode: s.mode, padBefore: s.padBefore, padAfter: s.padAfter, rude: s.rude, english: s.english,
        offset: s.offsets[tr.key] || 0, duration: tr.duration,
      });
      state.ranges = out.ranges;
      state.hits = out.hits;
      state.status = out.hits.length ? 'muting' : 'clean';
    } else if (res.status === 'plain') {
      state.ranges = [];
      state.hits = [];
      state.status = res.plains.some((p) => T.plainHasBad(p.text, filter())) ? 'plain-mat' : 'plain-clean';
    } else {
      state.ranges = [];
      state.hits = [];
      state.status = res.status === 'error' ? 'error' : 'nolyrics';
    }
    badge();
  }

  // ---------- текст из YouTube Music ----------
  // Те же запросы, что делает сама страница при открытии вкладки «Текст»
  // (без таймингов, анонимно). Версию клиента берём из конфига страницы.
  let clientVersion = null;
  function ytmClientVersion() {
    if (clientVersion) return clientVersion;
    for (const sc of document.scripts) {
      const m = sc.textContent.match(/"INNERTUBE_CLIENT_VERSION":"([\d.]+)"/);
      if (m) return (clientVersion = m[1]);
    }
    return '1.20251110.01.00';
  }

  function findKey(o, key) {
    if (!o || typeof o !== 'object') return null;
    if (key in o) return o[key];
    for (const v of Object.values(o)) {
      const r = findKey(v, key);
      if (r) return r;
    }
    return null;
  }

  async function ytmLyrics() {
    const videoId = new URLSearchParams(location.search).get('v');
    if (!videoId) return null;
    const context = { client: { clientName: 'WEB_REMIX', clientVersion: ytmClientVersion(), hl: 'ru' } };
    const post = (ep, body) => fetch(`/youtubei/v1/${ep}?prettyPrint=false`, {
      method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, context }),
    }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`youtubei ${r.status}`))));
    const next = await post('next', { videoId });
    const browseId = (JSON.stringify(next).match(/"(MPLY[\w-]+)"/) || [])[1];
    if (!browseId) return null;
    const shelf = findKey(await post('browse', { browseId }), 'musicDescriptionShelfRenderer');
    const runs = shelf && shelf.description && shelf.description.runs;
    return runs ? runs.map((r) => r.text).join('') : null;
  }

  let skippedKey = null;
  function maybeSkip() {
    const s = state.settings;
    if (!s.enabled || !state.track) return;
    const titleBad = state.track.title.split(/\s+/).some((w) => P.isBad(w, filter()));
    const unknownMat = state.status === 'plain-mat' || (state.status === 'nolyrics' && titleBad);
    const skip = (s.unknown === 'skip-if-mat' && unknownMat) ||
      (s.unknown === 'skip' && ['plain-mat', 'plain-clean', 'nolyrics', 'error'].includes(state.status));
    if (!skip || skippedKey === state.track.key) return;
    skippedKey = state.track.key;
    log('пропускаю трек: нет синхронного текста', state.status);
    state.status = 'skipped';
    badge();
    const next = document.querySelector('ytmusic-player-bar .next-button, .next-button');
    if (next) next.click();
  }

  function badge() {
    const s = state.status;
    I.setLang(state.settings.lang);
    const t = I.t;
    const map = {
      muting: ['muting', String(state.hits.length), t('badgeMuting', state.hits.length)],
      clean: ['clean', '✓', t('badgeClean')],
      'plain-clean': ['clean', '✓', t('badgePlainClean')],
      'plain-mat': ['skipped', '!', t('badgePlainMat')],
      nolyrics: ['nolyrics', '?', t('badgeNolyrics')],
      skipped: ['skipped', '»', t('badgeSkipped')],
      error: ['nolyrics', '×', t('badgeError')],
      loading: ['loading', '…', t('badgeLoading')],
      idle: ['off', '', ''],
    };
    let [st, text, title] = map[s] || map.idle;
    if (!state.settings.enabled) [st, text, title] = ['off', 'off', t('badgeOff')];
    title = title ? `${t('name')} — ${title}` : t('name');
    try { chrome.runtime.sendMessage({ type: 'badge', state: st, text, title }); } catch { /* расширение перезагружено */ }
  }

  // ---------- настройки и попап ----------
  chrome.storage.sync.get(DEFAULTS).then((s) => { state.settings = s; rebuild(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'sync') return;
    for (const [k, { newValue }] of Object.entries(ch)) state.settings[k] = newValue ?? DEFAULTS[k];
    rebuild();
    if (state.muted) { state.muted = false; setMuted(true); } // применить новый эффект сразу
  });

  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.type === 'state') {
      const v = video();
      reply({
        track: state.track,
        status: state.status,
        hits: state.hits,
        ranges: state.ranges,
        lyrics: state.lyrics && {
          status: state.lyrics.status, source: state.lyrics.source, url: state.lyrics.url, id: state.lyrics.id,
          durationDiff: state.lyrics.durationDiff, tried: state.lyrics.tried || [],
          plains: (state.lyrics.plains || []).map((p) => ({ source: p.source, url: p.url, bad: T.plainHasBad(p.text, filter()) })),
        },
        offset: state.track ? state.settings.offsets[state.track.key] || 0 : 0,
        time: v ? v.currentTime : 0,
        webAudio: !!(v && audio.attached.has(v)),
        cut: audio.cut ? { mode: audio.cut.mode, correlation: Math.round(audio.cut.correlation * 100) / 100 } : null,
      });
    } else if (msg.type === 'preview') {
      audio.preview = Date.now() + (msg.ms || 4000);
      state.muted = false;
      reply(!!audio.dry);
    } else if (msg.type === 'seek') {
      const v = video();
      if (v) v.currentTime = msg.t;
      reply(true);
    } else if (msg.type === 'reload') {
      if (state.track) { const tr = state.track; state.track = null; state.pendingKey = tr.key; state.pendingSince = 0; }
      reply(true);
    }
  });

  setInterval(tick, 40);
  setInterval(watchTrack, 250);
  for (const ev of ['seeking', 'seeked', 'play', 'timeupdate']) document.addEventListener(ev, tick, true);
  log('запущен');
})();
