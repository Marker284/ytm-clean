// SPDX-License-Identifier: GPL-3.0-or-later
// Источники текстов. Каждый возвращает кандидатов:
// { source, id, artist, title, duration (сек | null), synced (LRC) | null, plain | null, url }
// Тайминги дают LRCLIB и NetEase; Genius и lyrics.ovh — только текст
// (нужен, чтобы понять, есть ли в треке мат, когда таймингов нигде нет).
// Текст из самого YouTube Music берёт content.js — это запрос самой страницы.
(function (root) {
  const TIMEOUT = 7000;

  async function getJSON(url, headers) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
    return res.json();
  }

  async function getText(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
    return res.text();
  }

  // ---------- LRCLIB ----------
  const LRCLIB = 'https://lrclib.net/api';
  const LRCLIB_HEADERS = { 'Lrclib-Client': 'ytm-clean/0.2' };

  function fromLrclib(c) {
    return {
      source: 'lrclib', id: c.id, artist: c.artistName, title: c.trackName, duration: c.duration,
      synced: c.syncedLyrics || null, plain: c.plainLyrics || null, url: `https://lrclib.net/api/get/${c.id}`,
    };
  }

  async function lrclib(q, util) {
    const p = (o) => new URLSearchParams(o);
    const out = [];
    const exact = await getJSON(`${LRCLIB}/get?${p({ artist_name: q.artist, track_name: q.title, album_name: q.album || '', duration: Math.round(q.duration) })}`, LRCLIB_HEADERS).catch(() => null);
    if (exact) out.push(fromLrclib(exact));
    if (out.some((c) => c.synced)) return out;
    for (const params of [{ artist_name: q.artist, track_name: util.cleanTitle(q.title) }, { q: `${q.artist} ${util.cleanTitle(q.title)}` }]) {
      const list = (await getJSON(`${LRCLIB}/search?${p(params)}`, LRCLIB_HEADERS).catch(() => null)) || [];
      out.push(...list.map(fromLrclib));
      if (out.some((c) => c.synced && util.matches(c, q))) break;
    }
    return out;
  }

  // ---------- NetEase Cloud Music ----------
  // Публичное API веб-плеера: поиск → LRC. В начале LRC бывают строки
  // с титрами на китайском («作词 : …») — их выкидываем.
  const CREDIT = /^\s*(?:\[[^\]]*\])+\s*[^\n]*[㐀-鿿][^\n]*[:：]/;

  async function netease(q, util) {
    const s = encodeURIComponent(`${q.artist} ${util.cleanTitle(q.title)}`);
    const data = await getJSON(`https://music.163.com/api/search/get?type=1&limit=10&s=${s}`);
    const songs = (data && data.result && data.result.songs) || [];
    const cands = songs
      .map((x) => ({ source: 'netease', id: x.id, artist: (x.artists || []).map((a) => a.name).join(', '), title: x.name, duration: x.duration ? x.duration / 1000 : null }))
      .filter((c) => util.matches(c, q))
      .sort((a, b) => util.dd(a, q) - util.dd(b, q))
      .slice(0, 2);
    for (const c of cands) {
      const lyr = await getJSON(`https://music.163.com/api/song/lyric?id=${c.id}&lv=1&tv=-1`).catch(() => null);
      const lrc = lyr && lyr.lrc && lyr.lrc.lyric;
      if (!lrc || lyr.nolyric || lyr.uncollected) continue;
      const clean = lrc.split('\n').filter((l) => !CREDIT.test(l)).join('\n');
      const timed = /\[\d+:\d+/.test(clean) && !/^\s*\[00:00[.:]0+\]\s*纯音乐/m.test(clean);
      c.synced = timed ? clean : null;
      c.plain = clean.replace(/\[[^\]]*\]/g, '').trim();
      c.url = `https://music.163.com/#/song?id=${c.id}`;
    }
    return cands.filter((c) => c.synced || c.plain);
  }

  // ---------- Genius ----------
  // Поиск через публичный эндпоинт сайта, текст — со страницы песни.
  function geniusLyrics(html) {
    const parts = [];
    const marker = 'data-lyrics-container="true"';
    let i = 0;
    while ((i = html.indexOf(marker, i)) !== -1) {
      const start = html.indexOf('>', i) + 1;
      const re = /<\/?div\b[^>]*>/g;
      re.lastIndex = start;
      let depth = 1, end = html.length, m;
      while ((m = re.exec(html))) {
        depth += m[0][1] === '/' ? -1 : 1;
        if (depth === 0) { end = m.index; break; }
      }
      parts.push(html.slice(start, end));
      i = end;
    }
    return parts.join('\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .trim();
  }

  async function genius(q, util) {
    const data = await getJSON(`https://genius.com/api/search/multi?q=${encodeURIComponent(`${q.artist} ${util.cleanTitle(q.title)}`)}`);
    const hits = ((data && data.response && data.response.sections) || [])
      .filter((s) => s.type === 'song')
      .flatMap((s) => s.hits.map((h) => h.result));
    const c = hits
      .map((r) => ({ source: 'genius', id: r.id, artist: r.primary_artist ? r.primary_artist.name : r.artist_names, title: r.title, duration: null, url: r.url }))
      .find((c) => util.matches(c, q));
    if (!c) return [];
    c.plain = geniusLyrics(await getText(c.url)) || null;
    c.synced = null;
    return c.plain ? [c] : [];
  }

  // ---------- lyrics.ovh ----------
  async function lyricsOvh(q, util) {
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(q.artist)}/${encodeURIComponent(util.cleanTitle(q.title))}`;
    const data = await getJSON(url).catch(() => null);
    if (!data || !data.lyrics) return [];
    return [{ source: 'lyricsovh', id: null, artist: q.artist, title: q.title, duration: null, synced: null, plain: data.lyrics, url }];
  }

  const SOURCES = {
    lrclib: { name: 'LRCLIB', synced: true, run: lrclib },
    netease: { name: 'NetEase', synced: true, run: netease },
    genius: { name: 'Genius', synced: false, run: genius },
    lyricsovh: { name: 'lyrics.ovh', synced: false, run: lyricsOvh },
  };

  root.YtmCleanSources = { SOURCES, geniusLyrics };
})(self);
