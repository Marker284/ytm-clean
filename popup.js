// SPDX-License-Identifier: GPL-3.0-or-later
const SOURCES = { lrclib: 'LRCLIB', netease: 'NetEase', ytm: 'YouTube Music', genius: 'Genius', lyricsovh: 'lyrics.ovh' };
const I = self.YtmCleanI18n;
const t = I.t;
const DEFAULTS = {
  lang: 'auto',
  enabled: true, effect: 'cut', mode: 'word', padBefore: 0.45, padAfter: 0.35, rude: false, english: true, unknown: 'skip-if-mat', offsets: {},
  sources: { lrclib: true, netease: true, ytm: true, genius: true, lyricsovh: true },
};
const $ = (id) => document.getElementById(id);
let tabId = null;
let current = null;

const STATUS = {
  muting: (s) => t('statusMuting', s.hits.length),
  clean: () => t('statusClean'),
  'plain-clean': () => t('statusPlainClean'),
  'plain-mat': () => t('statusPlainMat'),
  nolyrics: () => t('statusNolyrics'),
  skipped: () => t('statusSkipped'),
  loading: () => t('statusLoading'),
  error: () => t('statusError'),
  idle: () => '',
};

function fmt(t) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function findTab() {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (active && active.url && active.url.startsWith('https://music.youtube.com/')) return active.id;
  const [any] = await chrome.tabs.query({ url: 'https://music.youtube.com/*', audible: true });
  if (any) return any.id;
  const [first] = await chrome.tabs.query({ url: 'https://music.youtube.com/*' });
  return first ? first.id : null;
}

async function refresh() {
  if (tabId == null) tabId = await findTab();
  if (tabId == null) return;
  let s;
  try { s = await chrome.tabs.sendMessage(tabId, { type: 'state' }); } catch { s = null; }
  if (!s) { $('track').textContent = t('reloadTab'); return; }
  current = s;
  if (!s.track) { $('track').textContent = t('nothingPlaying'); return; }
  $('track').textContent = `${s.track.artist} — ${s.track.title}`;
  const l = s.lyrics;
  $('source').textContent = describeSource(l) + (l && !s.webAudio ? ` · ${t('clickForAudio')}` : '');
  const st = $('status');
  st.className = `status ${s.status}`;
  st.textContent = (STATUS[s.status] || STATUS.idle)(s);
  const ul = $('hits');
  ul.replaceChildren(...s.hits.map((h) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.textContent = fmt(h.t);
    b.title = t('seekTitle');
    b.addEventListener('click', () => chrome.tabs.sendMessage(tabId, { type: 'seek', t: Math.max(0, h.t - 3) }));
    const w = document.createElement('span');
    w.textContent = h.word + (h.kind === 'rude' ? ` (${t('rudeTag')})` : '') + (h.en ? ` · ${t('enTag')}` : '');
    li.append(w, b);
    return li;
  }));
  const synced = l && l.status === 'synced';
  $('offsetBox').hidden = !synced;
  $('offsetHint').hidden = !synced || !s.hits.length;
  $('offset').textContent = `${s.offset > 0 ? '+' : ''}${s.offset.toFixed(2)} ${t('sec')}`;
  $('cutInfo').textContent = !s.webAudio
    ? t('cutNeedsClick')
    : t(s.cut.mode === 'stereo' ? 'cutStereo' : 'cutBand', s.cut.correlation);
}

function describeSource(l) {
  if (!l) return '';
  if (l.status === 'synced') {
    return t('timings', SOURCES[l.source] || l.source, l.durationDiff);
  }
  if (l.plains && l.plains.length) {
    return t('noTimings', l.plains.map((p) => `${SOURCES[p.source] || p.source}${p.bad ? ` (${t('matTag')})` : ''}`).join(', '));
  }
  const tried = (l.tried || []).map((t) => SOURCES[t.source] || t.source).join(', ');
  return tried ? t('searched', tried) : '';
}

function localize(lang) {
  I.setLang(lang);
  I.apply(document);
  $('preview').textContent = `▶ 4 ${t('sec')}`;
  if (!current) $('track').textContent = t('notOpen');
}

async function init() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  localize(s.lang);
  $('lang').value = s.lang;
  $('lang').onchange = async (e) => {
    await chrome.storage.sync.set({ lang: e.target.value });
    localize(e.target.value);
    refresh();
  };
  $('enabled').checked = s.enabled;
  $('mode').value = s.mode;
  $('padBefore').value = s.padBefore;
  $('padAfter').value = s.padAfter;
  $('rude').checked = s.rude;
  $('unknown').value = s.unknown;

  $('enabled').onchange = (e) => chrome.storage.sync.set({ enabled: e.target.checked });
  $('rude').onchange = (e) => chrome.storage.sync.set({ rude: e.target.checked });
  $('english').checked = s.english;
  $('english').onchange = (e) => chrome.storage.sync.set({ english: e.target.checked });

  const box = $('sources');
  for (const [key, name] of Object.entries(SOURCES)) {
    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = s.sources[key] !== false;
    cb.onchange = async () => {
      const { sources } = await chrome.storage.sync.get({ sources: DEFAULTS.sources });
      sources[key] = cb.checked;
      await chrome.storage.sync.set({ sources });
      await chrome.runtime.sendMessage({ type: 'forget' });
      if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'reload' }).catch(() => {});
    };
    label.append(cb, ' ' + name);
    box.append(label);
  }
  $('effect').value = s.effect;
  for (const id of ['effect', 'mode', 'unknown']) $(id).onchange = (e) => chrome.storage.sync.set({ [id]: e.target.value });
  for (const id of ['padBefore', 'padAfter']) {
    $(id).onchange = (e) => {
      const v = Math.min(2, Math.max(0, Number(e.target.value) || 0));
      chrome.storage.sync.set({ [id]: v });
    };
  }

  for (const b of document.querySelectorAll('[data-shift]')) {
    b.onclick = async () => {
      if (!current || !current.track) return;
      const { offsets } = await chrome.storage.sync.get({ offsets: {} });
      const key = current.track.key;
      const v = Math.round(((offsets[key] || 0) + Number(b.dataset.shift)) * 100) / 100;
      if (v) offsets[key] = v; else delete offsets[key];
      await chrome.storage.sync.set({ offsets });
      setTimeout(refresh, 50);
    };
  }

  $('preview').onclick = () => { if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'preview', ms: 4000 }); };

  $('refind').onclick = async () => {
    if (!current || !current.track) return;
    await chrome.runtime.sendMessage({ type: 'forget', key: '' });
    await chrome.tabs.sendMessage(tabId, { type: 'reload' });
    setTimeout(refresh, 1500);
  };

  await refresh();
  setInterval(refresh, 1000);
}

init();
