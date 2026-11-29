// SPDX-License-Identifier: GPL-3.0-or-later
// Поиск текстов по всем включённым источникам, кэш и значок на иконке расширения.
importScripts('lib/sources.js');
const { SOURCES } = self.YtmCleanSources;

const TTL_FOUND = 30 * 24 * 3600e3;
const TTL_MISSING = 24 * 3600e3;
const DURATION_TOLERANCE = 4; // сек: дальше — скорее другая запись/версия
const DEFAULT_SOURCES = { lrclib: true, netease: true, ytm: true, genius: true, lyricsovh: true };

const LOOKALIKE = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у' };

function norm(s) {
  let w = String(s || '').toLowerCase().replace(/ё/g, 'е');
  // «на xуй» с латинской x и подобное — сравниваем как кириллицу
  if (/[а-я]/.test(w)) w = w.replace(/[a-z]+/g, (part) => (/^[abcehkmoptxy]+$/.test(part) || part.length < 3 ? part.replace(/[abcehkmoptxy]/g, (ch) => LOOKALIKE[ch]) : part));
  return w
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// «Всё идёт по плану (Remastered 2005)» → «Всё идёт по плану»
function cleanTitle(t) {
  return String(t || '')
    .replace(/\s*[([].*?(remaster|live|version|edit|mix|demo|feat|ft\.|ремастер|концерт|версия|запись)[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+(remaster|live).*$/i, '')
    .trim();
}

// Исполнитель и название обязательны. У Genius исполнитель бывает
// «Гражданская Оборона (Grazhdanskaya Oborona)», у YTM — «A & B», поэтому
// сравниваем вхождением и по первому исполнителю.
function matches(c, q) {
  const qa = norm(q.artist), ca = norm(c.artist);
  const qa1 = norm(String(q.artist).split(/,|&| feat\.? | ft\.? | и /i)[0]);
  const qt = norm(cleanTitle(q.title)), ct = norm(cleanTitle(c.title));
  const artistOk = qa && ca && (ca.includes(qa) || qa.includes(ca) || (qa1 && ca.includes(qa1)));
  const titleOk = qt && ct && (ct.includes(qt) || qt.includes(ct));
  return Boolean(artistOk && titleOk);
}

const dd = (c, q) => (c.duration ? Math.abs(c.duration - q.duration) : 999);
const util = { norm, cleanTitle, matches, dd };

async function runSource(key, q) {
  try {
    return (await SOURCES[key].run(q, util)).filter((c) => matches(c, q));
  } catch (e) {
    console.warn('[ytm-clean]', key, e.message);
    return [];
  }
}

async function lookup(q, enabled) {
  const on = (k) => enabled[k] !== false;
  const syncedKeys = Object.keys(SOURCES).filter((k) => SOURCES[k].synced && on(k));
  const plainKeys = Object.keys(SOURCES).filter((k) => !SOURCES[k].synced && on(k));

  // Источники с таймингами — параллельно; при равной длительности порядок = приоритет.
  const syncedLists = await Promise.all(syncedKeys.map((k) => runSource(k, q)));
  const all = syncedLists.flat();
  // В пределах допуска длительности все версии равны — решает приоритет источника.
  const near = (c) => (dd(c, q) <= DURATION_TOLERANCE ? 0 : dd(c, q));
  const synced = all
    .filter((c) => c.synced)
    .map((c, i) => ({ c, i }))
    .sort((a, b) => near(a.c) - near(b.c) || a.i - b.i)
    .map((x) => x.c)[0];

  const tried = syncedKeys.map((k, i) => ({ source: k, found: syncedLists[i].length > 0 }));
  if (synced) {
    return {
      status: 'synced',
      source: synced.source,
      id: synced.id,
      url: synced.url,
      artist: synced.artist,
      title: synced.title,
      durationDiff: synced.duration ? Math.round((synced.duration - q.duration) * 10) / 10 : null,
      synced: synced.synced,
      plains: [],
      tried,
    };
  }

  // Таймингов нет — собираем все тексты, чтобы решить, есть ли там мат.
  const plainLists = await Promise.all(plainKeys.map((k) => runSource(k, q)));
  plainKeys.forEach((k, i) => tried.push({ source: k, found: plainLists[i].length > 0 }));
  const plains = [...all, ...plainLists.flat()]
    .filter((c) => c.plain)
    .map((c) => ({ source: c.source, url: c.url, text: c.plain }));
  return { status: plains.length ? 'plain' : 'none', plains, tried };
}

async function cachedLookup(q) {
  const { sources } = await chrome.storage.sync.get({ sources: DEFAULT_SOURCES });
  const key = `lyr2:${norm(q.artist)}|${norm(q.title)}|${Math.round(q.duration / 5)}`;
  const hit = (await chrome.storage.local.get(key))[key];
  if (hit && Date.now() - hit.at < (hit.result.status === 'synced' ? TTL_FOUND : TTL_MISSING)) return hit.result;
  const result = await lookup(q, sources);
  await chrome.storage.local.set({ [key]: { at: Date.now(), result } });
  return result;
}

const BADGE = {
  muting: '#c62828',
  clean: '#2e7d32',
  nolyrics: '#757575',
  skipped: '#e65100',
  off: '#757575',
  loading: '#1565c0',
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === 'lookup') {
    cachedLookup(msg.track).then(reply, (e) => reply({ status: 'error', error: String(e) }));
    return true;
  }
  if (msg.type === 'badge' && sender.tab) {
    chrome.action.setBadgeText({ tabId: sender.tab.id, text: msg.text || '' });
    chrome.action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: BADGE[msg.state] || '#757575' });
    chrome.action.setTitle({ tabId: sender.tab.id, title: msg.title || '' });
  }
  if (msg.type === 'forget') {
    chrome.storage.local.get(null).then((all) => {
      const keys = Object.keys(all).filter((k) => k.startsWith('lyr'));
      chrome.storage.local.remove(keys).then(() => reply(keys.length));
    });
    return true;
  }
});
