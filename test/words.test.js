// SPDX-License-Identifier: GPL-3.0-or-later
const assert = require('node:assert');
const P = require('../lib/profanity.js');
const mat = ['xуй','нa-xуй','пиздeц','нахуя','похуй','охуеть','ахуеть','хуёво','пиздец','распиздяй','ебать','заебал','ёбаный','уёбок','въебал','разъебай','долбоёб','отъебись','блядь','бля','блять','выблядок','мудак','мудила','пидор','пидарас','залупа','манда','п*зда','х**','ёб-твою'];
const clean = ['себя','тебя','небо','хлеб','требует','ребёнок','учебник','сухую','похудеть','выхухоль','мудрый','мандарин','обед','победа','рубля','бляшка','хутор','худо','хуже','сукно','сравнение','херувим','оборона','потребность','гребень','жребий','серебро','веб','ебнутый-нет'.replace('ебнутый-нет','поебень'==='x'?'':'колыбель')];
for (const w of mat) assert.strictEqual(P.classify(w), 'mat', `должно ловиться: ${w}`);
for (const w of clean) assert.strictEqual(P.classify(w), null, `ложное срабатывание: ${w}`);
for (const w of ['суками','сука','говно','гавно','жопу','херня','нахер']) assert.strictEqual(P.classify(w), 'rude', w);
console.log('words ok', mat.length, clean.length);
for (const w of ['fuck', "fuckin'", 'Motherfucker', 'shit', 'bullshit', 'bitches', 'cunt', 'nigga', 'f*ck', 'sh*t', 'dick', 'pussy', 'asshole']) assert.strictEqual(P.classify(w), 'mat', `en: ${w}`);
for (const w of ['class', 'pass', 'assume', 'cocktail', 'dickens', 'shiitake', 'Matsushita', 'scunthorpe', 'думал…', 'well…', 'hello', 'pushing', 'fuchsia', 'peacock', 'hitch']) assert.strictEqual(P.classify(w), null, `en ложное: ${w}`);
for (const w of ['ass', 'damn', 'goddamn', 'bastard', 'crap']) assert.strictEqual(P.classify(w), 'rude', `en rude: ${w}`);
assert.strictEqual(P.isBad('fuck', { english: false }), false);
assert.strictEqual(P.isBad('f*ck', { english: false }), false);
assert.strictEqual(P.isBad('хуй', { english: false }), true);
assert.strictEqual(P.isBad('х*й', { english: false }), true);
assert.strictEqual(P.isBad('damn', { rude: true, english: false }), false);
assert.strictEqual(P.isBad('сука', { rude: true, english: false }), true);
assert.strictEqual(P.isBad('сука', {}), false);
console.log('en ok');
// Звёздочка-сноска после целого слова — не мат; цензура звёздочками — мат.
for (const w of ['плену*', '*плену', 'плену*,', 'словарь*', '*', '**', 'love*']) assert.strictEqual(P.classify(w), null, `сноска: ${w}`);
for (const w of ['п*зда', 'бл*', 'х**', 'f***', 'fu**ing', 'mothaf***', 'с**а', 'бл*!', '«х*й»']) assert.strictEqual(P.classify(w), 'mat', `цензура: ${w}`);
console.log('stars ok');
