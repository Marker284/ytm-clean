// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require('node:assert');
const T = require('../lib/timing.js');
const lrc = `[00:38.15] Очередной повешенный; от него пахнет
[00:40.44] Сбоку надпись кирпичом: "Полный пиздец"
[00:43.28] `;
const r = T.buildRanges(T.parseLRC(lrc), { duration: 46.3 });
console.log('word', r.ranges, r.hits);
assert.strictEqual(r.ranges.length, 1);
assert.ok(r.ranges[0].start > 41 && r.ranges[0].start < 42.5 && r.ranges[0].end >= 43.28, 'пиздец в конце строки');

const line = T.buildRanges(T.parseLRC(lrc), { duration: 46.3, mode: 'line' });
assert.ok(line.ranges[0].start < 40.44 && line.ranges[0].end >= 43.28);

// enhanced LRC — точные тайминги слов
const e = T.buildRanges(T.parseLRC('[00:10.00] <00:10.00> всё <00:10.50> хуйня <00:11.20> опять\n[00:13.00] ля'), {});
assert.ok(Math.abs(e.ranges[0].start - 10.275) < 0.01 && Math.abs(e.ranges[0].end - 11.375) < 0.01, JSON.stringify(e.ranges));

// [offset:] и несколько меток у строки
const m = T.parseLRC('[offset:+500]\n[00:05.00][01:05.00] бля\n[00:07.00] а');
assert.deepStrictEqual(m.map((l) => l.t), [4.5, 6.5, 64.5]);

// пересекающиеся отрезки сливаются
assert.deepStrictEqual(T.merge([{ start: 1, end: 2 }, { start: 2.1, end: 3 }, { start: 5, end: 6 }]), [{ start: 1, end: 3 }, { start: 5, end: 6 }]);
console.log('timing ok');

// «Лоботомия» (The Best, Pt. 1): по Whisper «хуйня» звучит 104.1–105.1, следующая строка — 105.56.
const lob = T.buildRanges(T.parseLRC('[01:41.73] Вот такая вот хуйня\n[01:45.56] Вот такая вот хуйня\n[01:49.35] Вот такая да вот хуйня'), { duration: 176 });
assert.ok(lob.ranges[0].start <= 104.1 && lob.ranges[0].end >= 105.1, 'хуйня в Лоботомии: ' + JSON.stringify(lob.ranges));
console.log('lobotomy ok', JSON.stringify(lob.ranges.map((r) => [+r.start.toFixed(2), +r.end.toFixed(2)])));
