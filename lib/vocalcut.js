// SPDX-License-Identifier: GPL-3.0-or-later
// «Вырез голоса» на Web Audio — альтернатива тишине: музыка продолжает играть,
// а слово пропадает.
//  1) вычитание центра (режим 'stereo'): голос в центре, инструменты разведены
//     по каналам — из суммы каналов (mid) убираем полосу голоса, разность (side) оставляем;
//  2) срез полосы голоса (режим 'band'): полоса ~180–6500 Гц глушится и в mid,
//     и в side — остаются бас и верхи. Работает на любых записях, но музыка глуше.
// Режим выбирается по корреляции каналов в полосе голоса: 'stereo' только при
// явно центрированном голосе (≥ 0.6). У старых изданий ГрОб корреляция бывает
// отрицательной (канал в противофазе) — переворот фазы проверяли Whisper'ом,
// слово оставалось разборчивым, поэтому для них — только 'band'.
(function (root) {
  const LOW = 180;       // ниже — бас и бочка, оставляем
  const HIGH = 6500;     // выше — тарелки и воздух, оставляем (приглушённо)
  const CORR_STEREO = 0.6;
  const BAND_LEFT = 0.06; // сколько полосы голоса остаётся в side в режиме 'band' (−24 дБ)

  function filter(ctx, type, freq) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = Math.SQRT1_2;
    return f;
  }

  // Два фильтра подряд — крутизна 24 дБ/окт.
  function chain(ctx, from, type, freq) {
    const a = filter(ctx, type, freq), b = filter(ctx, type, freq);
    from.connect(a).connect(b);
    return b;
  }

  function gain(ctx, value) {
    const g = ctx.createGain();
    g.gain.value = value;
    return g;
  }

  // Сигнал без полосы голоса; bandLevel — узел, через который полоса всё же проходит.
  function withoutVoice(ctx, from, to, bandLevel, highLevel) {
    chain(ctx, from, 'lowpass', LOW).connect(to);
    const hi = gain(ctx, highLevel);
    chain(ctx, from, 'highpass', HIGH).connect(hi).connect(to);
    if (bandLevel) chain(ctx, chain(ctx, from, 'highpass', LOW), 'lowpass', HIGH).connect(bandLevel).connect(to);
  }

  function create(ctx) {
    // Принудительно стерео: моно-поток раскладывается в L = R.
    const input = ctx.createGain();
    input.channelCount = 2;
    input.channelCountMode = 'explicit';
    input.channelInterpretation = 'speakers';
    const split = ctx.createChannelSplitter(2);
    input.connect(split);

    // mid = (L + R) / 2, side = (L − R) / 2
    const mid = gain(ctx, 0.5);
    split.connect(mid, 0);
    split.connect(mid, 1);
    const side = ctx.createGain();
    const sideL = gain(ctx, 0.5), sideR = gain(ctx, -0.5);
    split.connect(sideL, 0);
    split.connect(sideR, 1);
    sideL.connect(side);
    sideR.connect(side);

    // mid — всегда без полосы голоса; side — с полосой ('stereo') или почти без ('band').
    const midOut = ctx.createGain();
    withoutVoice(ctx, mid, midOut, null, 0.6);
    const sideOut = ctx.createGain();
    const sideBand = gain(ctx, BAND_LEFT);
    withoutVoice(ctx, side, sideOut, sideBand, 1);

    // L = mid + side, R = mid − side
    const merger = ctx.createChannelMerger(2);
    const sideNeg = gain(ctx, -1);
    midOut.connect(merger, 0, 0);
    sideOut.connect(merger, 0, 0);
    midOut.connect(merger, 0, 1);
    sideOut.connect(sideNeg).connect(merger, 0, 1);
    const output = ctx.createGain();
    merger.connect(output);

    // Корреляция каналов в полосе голоса — на исходном сигнале.
    const anL = ctx.createAnalyser(), anR = ctx.createAnalyser();
    anL.fftSize = anR.fftSize = 2048;
    for (const [ch, an] of [[0, anL], [1, anR]]) {
      const g = ctx.createGain();
      split.connect(g, ch);
      chain(ctx, chain(ctx, g, 'highpass', LOW), 'lowpass', HIGH).connect(an);
    }
    const bufL = new Float32Array(anL.fftSize), bufR = new Float32Array(anR.fftSize);
    const acc = { lr: 0, ll: 0, rr: 0 };

    const api = {
      input,
      output,
      mode: 'band',
      correlation: 0,
      // Вызывать периодически, пока играет музыка (экспоненциальное усреднение).
      measure(decay = 0.98) {
        anL.getFloatTimeDomainData(bufL);
        anR.getFloatTimeDomainData(bufR);
        let lr = 0, ll = 0, rr = 0;
        for (let i = 0; i < bufL.length; i++) { lr += bufL[i] * bufR[i]; ll += bufL[i] * bufL[i]; rr += bufR[i] * bufR[i]; }
        if (ll + rr < 1e-6) return; // тишина — не учитываем
        acc.lr = acc.lr * decay + lr; acc.ll = acc.ll * decay + ll; acc.rr = acc.rr * decay + rr;
        api.correlation = acc.lr / Math.sqrt(acc.ll * acc.rr || 1);
        api.apply();
      },
      reset() {
        acc.lr = acc.ll = acc.rr = 0;
        api.correlation = 0;
        api.apply();
      },
      // force — 'stereo' | 'band' | undefined (авто по корреляции, с гистерезисом 0.6/0.5).
      apply(force) {
        const threshold = api.mode === 'stereo' ? CORR_STEREO - 0.1 : CORR_STEREO;
        const mode = force || (api.correlation >= threshold ? 'stereo' : 'band');
        if (api.applied && mode === api.mode) return;
        api.applied = true;
        api.mode = mode;
        sideBand.gain.setTargetAtTime(mode === 'stereo' ? 1 : BAND_LEFT, ctx.currentTime, 0.05);
      },
    };
    api.apply();
    return api;
  }

  const lib = { create, CORR_STEREO };
  if (typeof module !== 'undefined') module.exports = lib;
  else root.YtmCleanVocalCut = lib;
})(typeof self !== 'undefined' ? self : globalThis);
