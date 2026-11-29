// SPDX-License-Identifier: GPL-3.0-or-later
// Распознавание мата в словах песни. Слова сравниваются после нормализации
// (нижний регистр, ё → е, только буквы), поэтому корни ниже пишутся через «е».
(function (root) {
  // Настоящий мат: корни хуй / пизд / еб / бляд / муд / пидор / залуп / манд.
  // Корни на «еб» и «ху» привязаны к началу слова через список приставок,
  // иначе ловятся «себя», «небо», «хлеб», «сухую».
  const MAT = [
    /^(?:а|на|по|о|об|от|за|ни|до|вы|при|пере|под|рас|раз)?ху[йеяюи]/,
    /пизд/,
    /^(?:за|на|вы|у|по|про|от|отъ|съ|разъ|раз|въ|подъ|объ|изъ|до|недо|пере|при|о|ъ)?еб/,
    /^долбоеб/,
    /^(?:вы|за|по|на|раз)?бля(?!ш)/,
    /^муд(?:ак|ач|ил|оз|охл|озвон)/,
    /^пид[оа]?р/,
    /залуп/,
    /^манд(?:а|ы|е|у|ой|ою|ах|ам|ами)?$|^мандав|^мандю|^мандоб/,
  ];

  // Английский — сильные слова.
  const MAT_EN = [
    /^(?:mother|motha|mutha)?f+u+c*k/, /^fck/,
    /^(?:bull|horse|dip|chicken|bat|ape)?shit/,
    /^bitch/, /^cunt/, /^nigg/, /^twat/, /^wank/,
    /^cock(?:s|sucker|suckers)?$/, /^dick(?:s|head|heads)?$/, /^puss(?:y|ies)$/,
    /^whore/, /^slut/, /^fag(?:s|got|gots)?$/, /^asshole/,
  ];

  // Английский — грубое.
  const RUDE_EN = [/^(?:dumb|jack|smart|bad)?ass(?:es)?$/, /^(?:god)?damn/, /^crap/, /^bastard/, /^piss/, /^hoes?$/];

  // Грубое, но не мат — включается отдельной галочкой.
  const RUDE = [
    /^сук(?:а|и|е|у|ой|ою|ам|ами|ах)?$/, /^сукин/, /^суч(?:к|ь|ий|ар)/,
    /говн/, /гавн/,
    /^жоп/,
    /^(?:вы|на|по|об|за)?сра(?:ть|л|ка|ный|ч|н)/,
    /^(?:вы|на|по|об|за)?сса(?:ть|л|н|т)/,
    /дерьм/,
    /^х[еэ]р(?:ня|ни|ов|а|у|ом|ь)?$|^(?:на|по|ни|за)х[еэ]р/,
    /^г[ао]ндон/,
    /^шлюх/,
    /^мраз/,
    /^говнюк/,
  ];

  // «п*зда», «х**», «бл…» — в текстах мат часто уже зацензурен звёздочками.
  // Зацензуренное звёздочками: «п*зда», «бл*», «х**», «mothaf***».
  // Одна звёздочка после целого слова («в плену*») — это сноска, не мат.
  // Многоточие («думал…») — обычная пунктуация.
  function isCensored(token) {
    const w = token.replace(/[^\p{L}*]/gu, '');
    if (!/\p{L}/u.test(w) || !w.includes('*')) return false;
    return /\p{L}\*+\p{L}/u.test(w) || /^\p{L}{1,3}\*+$/u.test(w) || /\*{2,}/.test(w);
  }

  // Латиница, похожая на кириллицу («xуй», «pаскpытых») — в текстах встречается часто.
  const LOOKALIKE = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у' };

  function normalize(word) {
    let w = word.toLowerCase().replace(/ё/g, 'е');
    if (/[а-я]/.test(w)) w = w.replace(/[abcehkmoptxy]/g, (ch) => LOOKALIKE[ch]);
    return w.replace(/[^а-яa-z-]/g, '');
  }

  // { kind: 'mat' | 'rude', en: bool } или null; en — английское слово.
  function analyze(token) {
    if (isCensored(token)) return { kind: 'mat', en: !/[а-яё]/i.test(token) };
    const parts = normalize(token).split('-').filter(Boolean);
    const any = (list) => parts.some((p) => list.some((re) => re.test(p)));
    if (any(MAT)) return { kind: 'mat', en: false };
    if (any(MAT_EN)) return { kind: 'mat', en: true };
    if (any(RUDE)) return { kind: 'rude', en: false };
    if (any(RUDE_EN)) return { kind: 'rude', en: true };
    return null;
  }

  // Возвращает 'mat', 'rude' или null.
  function classify(token) {
    const a = analyze(token);
    return a ? a.kind : null;
  }

  // opts: { rude: глушить грубое, english: глушить английское }.
  function isBad(token, opts = {}) {
    const a = analyze(token);
    if (!a) return false;
    if (a.en && opts.english === false) return false;
    return a.kind === 'mat' || (opts.rude === true && a.kind === 'rude');
  }

  // «пиздец» → «п****ц», чтобы список в попапе можно было показывать детям.
  function mask(token) {
    const w = token.replace(/[^\p{L}*]/gu, '');
    if (w.length <= 2) return w[0] + '*';
    return w[0] + '*'.repeat(w.length - 2) + w[w.length - 1];
  }

  const api = { analyze, classify, isBad, mask, normalize };
  if (typeof module !== 'undefined') module.exports = api;
  else root.YtmCleanProfanity = api;
})(typeof self !== 'undefined' ? self : globalThis);
