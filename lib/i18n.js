// SPDX-License-Identifier: GPL-3.0-or-later
// Строки интерфейса на русском и английском. Язык — настройка `lang`:
// 'auto' (по языку браузера), 'ru' или 'en'. Свой словарь вместо chrome.i18n,
// потому что chrome.i18n нельзя переключить из попапа.
(function (root) {
  function ruPlural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }
  const sign = (d) => `${d > 0 ? '+' : ''}${d}`;

  const DICT = {
    ru: {
      name: 'YTM без мата',
      on: 'вкл.',
      notOpen: 'YouTube Music не открыт',
      reloadTab: 'Обновите вкладку YouTube Music',
      nothingPlaying: 'Ничего не играет',
      sec: 'с',
      offsetLabel: 'сдвиг текста',
      refindTitle: 'забыть кэш и поискать текст заново',
      offsetHint: '«−» — если мат звучит раньше выреза, «+» — если позже.',
      effectLabel: 'Вместо мата',
      effectCut: 'вырезать голос',
      effectSilence: 'тишина',
      previewTitle: 'включить вырез голоса на 4 секунды прямо сейчас',
      modeLabel: 'Что глушить',
      modeWord: 'только слово',
      modeLine: 'всю строку',
      padLabel: 'Запас до / после, с',
      rudeLabel: 'Также грубое',
      rudeExamples: 'сука, говно, жопа, хер…',
      englishLabel: 'Английский мат',
      englishExamples: 'fuck, shit, bitch…',
      unknownLabel: 'Если нет таймингов',
      unknownSkipIfMat: 'пропускать, если есть мат',
      unknownSkip: 'пропускать всегда',
      unknownPlay: 'играть как есть',
      sourcesLabel: 'Источники текстов',
      sourcesHint: 'Тайминги дают LRCLIB и NetEase. Остальные без таймингов — по ним только решается, есть ли в треке мат.',
      langLabel: 'Язык',
      langAuto: 'авто',
      statusMuting: (n) => `Глушу ${n} ${ruPlural(n, 'место', 'места', 'мест')}`,
      statusClean: 'Мата в тексте нет',
      statusPlainClean: 'Текст без таймингов, мата в нём нет',
      statusPlainMat: 'В тексте мат, но таймингов нет — заглушить нельзя',
      statusNolyrics: 'Текст не найден ни в одном источнике',
      statusSkipped: 'Трек пропущен',
      statusLoading: 'Ищу текст…',
      statusError: 'Ошибка поиска текста',
      clickForAudio: 'кликните по странице для плавного звука',
      seekTitle: 'перемотать за 3 с до этого места',
      rudeTag: 'грубое',
      enTag: 'англ.',
      timings: (src, diff) => `Тайминги: ${src}${diff ? `, длина отличается на ${sign(diff)} с` : ''}`,
      noTimings: (list) => `Без таймингов: ${list}`,
      matTag: 'мат',
      searched: (list) => `Искал: ${list}`,
      cutNeedsClick: 'вырез заработает после клика по странице YTM',
      cutStereo: (c) => `голос в центре (корр. ${c}) — вычитаю центр`,
      cutBand: (c) => `стерео не помогает (корр. ${c}) — режу полосу голоса`,
      badgeMuting: (n) => `глушу мест: ${n}`,
      badgeClean: 'мата в тексте нет',
      badgePlainClean: 'текст без таймингов, мата нет',
      badgePlainMat: 'в тексте мат, но без таймингов — заглушить нельзя',
      badgeNolyrics: 'текст не найден',
      badgeSkipped: 'трек пропущен',
      badgeError: 'ошибка поиска текста',
      badgeLoading: 'ищу текст',
      badgeOff: 'выключено',
    },
    en: {
      name: 'YTM Clean',
      on: 'on',
      notOpen: 'YouTube Music is not open',
      reloadTab: 'Reload the YouTube Music tab',
      nothingPlaying: 'Nothing is playing',
      sec: 's',
      offsetLabel: 'lyrics offset',
      refindTitle: 'clear the cache and look up lyrics again',
      offsetHint: '“−” if the word is heard before the cut, “+” if after.',
      effectLabel: 'Replace profanity with',
      effectCut: 'vocal cut',
      effectSilence: 'silence',
      previewTitle: 'turn the vocal cut on for 4 seconds right now',
      modeLabel: 'What to cut',
      modeWord: 'just the word',
      modeLine: 'whole line',
      padLabel: 'Margin before / after, s',
      rudeLabel: 'Also mild words',
      rudeExamples: 'damn, ass, crap; сука, говно…',
      englishLabel: 'English profanity',
      englishExamples: 'fuck, shit, bitch…',
      unknownLabel: 'If no timings',
      unknownSkipIfMat: 'skip if profane',
      unknownSkip: 'always skip',
      unknownPlay: 'play as is',
      sourcesLabel: 'Lyrics sources',
      sourcesHint: 'LRCLIB and NetEase provide timings. The others have none — they only tell whether a track contains profanity.',
      langLabel: 'Language',
      langAuto: 'auto',
      statusMuting: (n) => `Cutting ${n} ${n === 1 ? 'spot' : 'spots'}`,
      statusClean: 'No profanity in the lyrics',
      statusPlainClean: 'Lyrics without timings, no profanity',
      statusPlainMat: 'Profanity in the lyrics, but no timings — can’t cut it',
      statusNolyrics: 'Lyrics not found in any source',
      statusSkipped: 'Track skipped',
      statusLoading: 'Looking up lyrics…',
      statusError: 'Lyrics lookup failed',
      clickForAudio: 'click the page for smooth audio',
      seekTitle: 'seek to 3 s before this spot',
      rudeTag: 'mild',
      enTag: 'en',
      timings: (src, diff) => `Timings: ${src}${diff ? `, length differs by ${sign(diff)} s` : ''}`,
      noTimings: (list) => `No timings: ${list}`,
      matTag: 'profane',
      searched: (list) => `Searched: ${list}`,
      cutNeedsClick: 'the vocal cut starts working after a click on the YTM page',
      cutStereo: (c) => `vocals centred (corr. ${c}) — removing the centre`,
      cutBand: (c) => `stereo won’t help (corr. ${c}) — cutting the vocal band`,
      badgeMuting: (n) => `cutting ${n} ${n === 1 ? 'spot' : 'spots'}`,
      badgeClean: 'no profanity in the lyrics',
      badgePlainClean: 'lyrics without timings, no profanity',
      badgePlainMat: 'profanity without timings — can’t cut it',
      badgeNolyrics: 'lyrics not found',
      badgeSkipped: 'track skipped',
      badgeError: 'lyrics lookup failed',
      badgeLoading: 'looking up lyrics',
      badgeOff: 'off',
    },
  };

  let lang = 'ru';

  function resolve(setting) {
    if (setting === 'ru' || setting === 'en') return setting;
    const ui = (root.chrome && chrome.i18n && chrome.i18n.getUILanguage && chrome.i18n.getUILanguage()) || (root.navigator && navigator.language) || 'en';
    // Русский интерфейс браузера — и для соседних языков, где мат тот же.
    return /^(ru|uk|be|kk)\b/i.test(ui) ? 'ru' : 'en';
  }

  function setLang(setting) {
    lang = resolve(setting);
    return lang;
  }

  function t(key, ...args) {
    const v = (DICT[lang] && DICT[lang][key]) ?? DICT.ru[key];
    return typeof v === 'function' ? v(...args) : v ?? key;
  }

  // Элементы с data-i18n="ключ" получают текст, data-i18n-title — подсказку.
  function apply(doc) {
    doc.documentElement.lang = lang;
    for (const el of doc.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of doc.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  }

  const api = { t, setLang, resolve, apply, DICT, get lang() { return lang; } };
  if (typeof module !== 'undefined') module.exports = api;
  else root.YtmCleanI18n = api;
})(typeof self !== 'undefined' ? self : globalThis);
