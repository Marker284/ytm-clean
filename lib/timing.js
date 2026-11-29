// SPDX-License-Identifier: GPL-3.0-or-later
// Разбор LRC и расчёт отрезков тишины.
// В обычном LRC время есть только у строки, поэтому положение слова внутри
// строки оценивается по слогам. Скорость пения неизвестна, поэтому берутся
// две оценки (быстро и медленно) и глушится их объединение плюс запас.
(function (root) {
  const P = typeof module !== 'undefined' ? require('./profanity.js') : root.YtmCleanProfanity;

  const SYL_SEC = 0.2;   // примерная длительность слога
  const FAST = 0.8;      // строка спета быстрее оценки
  // Строку могут растянуть на весь промежуток до следующей (ГрОб «Лоботомия»: «хуйня»
  // звучит за 0.5 с до следующей строки), поэтому медленная оценка — весь промежуток,
  // но не больше SLOW × расчётной длительности (иначе съедаются проигрыши).
  const SLOW = 3.5;

  const TS = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g;
  const WORD_TS = /<(\d+):(\d+(?:\.\d+)?)>/g;

  function toSec(m, s) {
    return Number(m) * 60 + Number(String(s).replace(':', '.'));
  }

  function parseLRC(text) {
    let offset = 0;
    const lines = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const off = raw.match(/^\[offset:\s*([+-]?\d+)\]/i);
      if (off) { offset = Number(off[1]) / 1000; continue; }
      const stamps = [...raw.matchAll(TS)];
      if (!stamps.length) continue;
      const body = raw.replace(TS, '');
      const words = parseWords(body);
      for (const st of stamps) {
        lines.push({ t: toSec(st[1], st[2]), text: body.replace(WORD_TS, '').trim(), words });
      }
    }
    // Положительный offset в LRC значит «показывать текст раньше».
    for (const l of lines) {
      l.t -= offset;
      for (const w of l.words) if (w.t != null) w.t -= offset;
    }
    lines.sort((a, b) => a.t - b.t);
    return lines;
  }

  // Enhanced LRC: «<00:12.30> слово <00:12.80> слово». Без тегов у слов t = null.
  function parseWords(body) {
    const out = [];
    let cur = null;
    let last = 0;
    for (const m of body.matchAll(WORD_TS)) {
      pushTokens(out, body.slice(last, m.index), cur);
      cur = toSec(m[1], m[2]);
      last = m.index + m[0].length;
    }
    pushTokens(out, body.slice(last), cur);
    return out;
  }

  function pushTokens(out, chunk, t) {
    let first = true;
    for (const tok of chunk.split(/\s+/).filter(Boolean)) {
      out.push({ text: tok, t: first ? t : null });
      first = false;
    }
  }

  function syllables(tok) {
    const n = (tok.toLowerCase().match(/[аеёиоуыэюяaeiouy]/g) || []).length;
    return Math.max(1, n);
  }

  // lines — результат parseLRC; opts: mode ('word'|'line'), padBefore, padAfter,
  // rude, offset (сек, сдвиг текста для конкретного трека), duration.
  function buildRanges(lines, opts) {
    const o = Object.assign({ mode: 'word', padBefore: 0.45, padAfter: 0.35, rude: false, english: true, offset: 0 }, opts);
    const filter = { rude: o.rude, english: o.english };
    const ranges = [];
    const hits = [];

    lines.forEach((line, i) => {
      const words = line.words;
      if (!words.length) return;
      const bad = words.map((w) => P.isBad(w.text, filter));
      if (!bad.some(Boolean)) return;

      const s = line.t + o.offset;
      const next = i + 1 < lines.length ? lines[i + 1].t + o.offset : (o.duration || s + 10);
      const gap = Math.max(0.3, next - s);
      const weights = words.map((w) => syllables(w.text) + 0.3);
      const total = weights.reduce((a, b) => a + b, 0);
      const est = words.reduce((a, w) => a + syllables(w.text), 0) * SYL_SEC;
      const spanFast = Math.min(gap, est * FAST);
      const spanSlow = Math.min(gap, Math.max(est * SLOW, 1));
      const exact = words.every((w) => w.t != null);

      if (o.mode === 'line') {
        ranges.push({ start: s - o.padBefore, end: s + spanSlow + o.padAfter });
      }

      let cum = 0;
      words.forEach((w, k) => {
        const f0 = cum / total;
        cum += weights[k];
        const f1 = cum / total;
        if (!bad[k]) return;
        let start, end;
        if (exact) {
          const wt = w.t + o.offset;
          const nt = k + 1 < words.length ? words[k + 1].t + o.offset : Math.min(next, wt + 0.8);
          start = wt - o.padBefore * 0.5;
          end = nt + o.padAfter * 0.5;
        } else {
          start = s + spanFast * f0 - o.padBefore;
          end = s + spanSlow * f1 + o.padAfter;
        }
        const a = P.analyze(w.text);
        hits.push({ word: P.mask(w.text), kind: a.kind, en: a.en, line: i, t: Math.max(0, start) });
        if (o.mode !== 'line') ranges.push({ start, end });
      });
    });

    return { ranges: merge(ranges), hits };
  }

  function merge(ranges) {
    const sorted = ranges
      .map((r) => ({ start: Math.max(0, r.start), end: r.end }))
      .sort((a, b) => a.start - b.start);
    const out = [];
    for (const r of sorted) {
      const last = out[out.length - 1];
      if (last && r.start <= last.end + 0.15) last.end = Math.max(last.end, r.end);
      else out.push({ ...r });
    }
    return out;
  }

  // Есть ли мат в несинхронном тексте (тогда заглушить нельзя — только пропустить трек).
  // filter: { rude, english } — как у buildRanges.
  function plainHasBad(text, filter) {
    return String(text || '').split(/\s+/).some((w) => w && P.isBad(w, filter));
  }

  const api = { parseLRC, buildRanges, plainHasBad, merge };
  if (typeof module !== 'undefined') module.exports = api;
  else root.YtmCleanTiming = api;
})(typeof self !== 'undefined' ? self : globalThis);
