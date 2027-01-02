// 勇者のくせに… ダンジョン生態系シミュレーション（外部ファイル不要・Web Audio API／Canvasのみ）
// audio.js：Web Audio API によるBGM・効果音・コンボ音階
'use strict';
// =====================================================================
//  サウンド（Web Audio API のみ。音声ファイルは使わない）
// =====================================================================
const Sound = (() => {
  let ac = null, master = null, bgmGain = null, seGain = null, duckGain = null, noiseBuf = null, muted = false;
  // 音量（BGM・SE を別々に保存）。0〜1
  const VOL_STORE = 'dungeonEcoVol_v1';
  let vol = (() => { try { const v = JSON.parse(localStorage.getItem(VOL_STORE) || 'null'); if (v && typeof v.bgm === 'number' && typeof v.se === 'number') return v; } catch (e) {} return { bgm: 0.7, se: 0.8 }; })();
  let scene = 'battle', duckUntil = 0;
  let timer = null, step = 0, nextTime = 0, tempoFn = () => 128;
  // 🔋 省エネ：同時に鳴る音（オシレーター・ノイズ）の数を絞る／画面オフ中は音声処理を完全停止
  let eco = false, voices = 0, sleeping = false;
  const ECO_VOICES = 4;
  const voiceStart = n => { voices += n; };
  const voiceEnd = () => { voices = Math.max(0, voices - 1); };
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);

  // ブラウザの自動再生制限があるため、ボタンやクリックの直後に呼んで初期化・再開する
  let unlocked = false;
  function ensure() {
    try {
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ac = new AC();
        master = ac.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ac.destination);
        duckGain = ac.createGain(); duckGain.gain.value = 1; duckGain.connect(master);           // 奥義カットイン中にBGMだけ下げる
        bgmGain = ac.createGain(); bgmGain.gain.value = 0.55 * vol.bgm; bgmGain.connect(duckGain);
        seGain = ac.createGain(); seGain.gain.value = vol.se; seGain.connect(master);
        noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;   // ホワイトノイズ
      }
      if (ac.state === 'suspended' && !muted) ac.resume();
      if (!unlocked) {                                          // iOS / iPadOS Safari：最初のタップで無音を1回鳴らして確実にアンロック
        unlocked = true;
        try { const b = ac.createBuffer(1, 1, 22050), src = ac.createBufferSource(); src.buffer = b; src.connect(ac.destination); src.start(0); } catch (e) {}
      }
      return true;
    } catch (e) { return false; }
  }

  // 波形（square/triangle/sawtooth）で音程を f0→f1 に変化させながら鳴らす
  function tone(type, f0, f1, dur, vol, when, dest) {
    if (eco && voices >= ECO_VOICES) return;
    const t = when ?? ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || seGain || master);
    o.start(t); o.stop(t + dur + 0.05);
    voiceStart(1); o.onended = voiceEnd;
  }
  // ホワイトノイズをフィルタに通して鳴らす
  function noise(dur, vol, freq, ftype, when, dest) {
    if (eco && voices >= ECO_VOICES - 1) return;           // 省エネ：ノイズは負荷が高いので先に間引く
    const t = when ?? ac.currentTime;
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = ftype || 'highpass'; f.frequency.value = freq;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || seGain || master);
    s.start(t); s.stop(t + dur + 0.05);
    voiceStart(1); s.onended = voiceEnd;
  }
  const last = {};
  function throttle(name, gap) {
    const now = ac.currentTime;
    if (last[name] && now - last[name] < gap) return false;
    last[name] = now; return true;
  }

  const SE = {
    dig(semi = 0) { const t = ac.currentTime, k = Math.pow(2, semi / 12);   // ザクッ・コツッ（コンボで音階が上がる）
               noise(0.07, 0.45, 1800, 'highpass', t); tone('square', 600 * k, 120 * k, 0.08, 0.15, t);
               noise(0.04, 0.25, 3500, 'highpass', t + 0.06); tone('square', midi(72 + semi), 0, 0.09, 0.09, t + 0.05); },
    pico()   { const t = ac.currentTime; tone('square', 900, 1800, 0.06, 0.12, t); tone('square', 1600, 2400, 0.05, 0.1, t + 0.06); },   // ピコッ（ピコピコハンマー）
    clank()  { const t = ac.currentTime; tone('square', 1800, 1400, 0.05, 0.12, t); tone('triangle', 2400, 2000, 0.12, 0.1, t); noise(0.06, 0.3, 4000, 'highpass', t); },
    evolve() { const t = ac.currentTime;   // 進化のファンファーレ
               [[67, 0, 0.1], [72, 0.1, 0.1], [76, 0.2, 0.1], [79, 0.3, 0.1], [84, 0.42, 0.55]].forEach(([n, d, l]) => { tone('square', midi(n), 0, l, 0.12, t + d); tone('triangle', midi(n - 12), 0, l, 0.18, t + d); });
               [88, 91, 96].forEach((n, i) => tone('triangle', midi(n), 0, 0.12, 0.08, t + 0.5 + i * 0.06)); noise(0.4, 0.06, 6000, 'highpass', t + 0.42); },
    roar()   { const t = ac.currentTime;   // ゴオオオッ（炎のブレス）
               noise(1.0, 0.5, 500, 'lowpass', t); noise(0.8, 0.25, 1500, 'bandpass', t + 0.1);
               tone('sawtooth', 110, 55, 0.9, 0.14, t); tone('sawtooth', 165, 70, 0.8, 0.08, t + 0.05); },
    meteor() { const t = ac.currentTime;   // ヒュルル…ドーン
               tone('triangle', 1400, 200, 0.45, 0.12, t); noise(0.5, 0.45, 300, 'lowpass', t + 0.45); tone('square', 90, 40, 0.4, 0.15, t + 0.45); },
    harp()   { const t = ac.currentTime;   // 子守歌のハープ風アルペジオ
               [84, 88, 91, 96, 91, 88, 84, 79].forEach((n, i) => { tone('triangle', midi(n), 0, 0.5, 0.11, t + i * 0.07); tone('sine', midi(n + 12), 0, 0.3, 0.03, t + i * 0.07); }); },
    vortex() { const t = ac.currentTime;   // 大渦
               for (let i = 0; i < 4; i++) { noise(0.35, 0.22, 600 + i * 400, 'bandpass', t + i * 0.2); tone('triangle', 200 + i * 60, 120, 0.3, 0.08, t + i * 0.2); } },
    shield() { const t = ac.currentTime; [76, 83, 88].forEach(n => tone('square', midi(n), midi(n) * 1.01, 0.35, 0.06, t)); tone('triangle', 1800, 900, 0.2, 0.08, t); },
    thud()   { const t = ac.currentTime;   // ズシン！
               tone('sine', 120, 35, 0.6, 0.5, t); tone('square', 70, 30, 0.4, 0.15, t); noise(0.5, 0.5, 250, 'lowpass', t); noise(0.15, 0.3, 2000, 'bandpass', t); },
    warning(){ const t = ac.currentTime;   // WARNING!!
               for (let i = 0; i < 3; i++) { tone('square', 880, 880, 0.14, 0.1, t + i * 0.3); tone('square', 660, 660, 0.14, 0.1, t + i * 0.3 + 0.15); } },
    fusionCharge() { const t = ac.currentTime; tone('sawtooth', 120, 900, 0.85, 0.08, t); tone('triangle', 240, 1800, 0.85, 0.08, t); noise(0.85, 0.08, 3000, 'bandpass', t); },
    fusion() { const t = ac.currentTime;   // 合体の特別なファンファーレ
               [[60, 0], [64, 0.1], [67, 0.2], [72, 0.3], [76, 0.4], [79, 0.5]].forEach(([n, d]) => { tone('square', midi(n), 0, 0.12, 0.12, t + d); tone('square', midi(n + 7), 0, 0.12, 0.06, t + d); });
               [84, 88, 91].forEach(n => { tone('square', midi(n), 0, 0.9, 0.08, t + 0.65); tone('triangle', midi(n - 24), 0, 0.9, 0.14, t + 0.65); });
               noise(0.6, 0.15, 400, 'lowpass', t + 0.6); },
    laser()  { const t = ac.currentTime; tone('sawtooth', 2400, 300, 0.4, 0.1, t); tone('square', 1200, 150, 0.4, 0.06, t); noise(0.3, 0.12, 5000, 'highpass', t); },
    pikon()  { const t = ac.currentTime; tone('square', midi(88), 0, 0.05, 0.08, t); tone('square', midi(95), 0, 0.09, 0.08, t + 0.05); },   // ピコン♪
    circle() { const t = ac.currentTime; [72, 75, 79, 84, 79].forEach((n, i) => tone('triangle', midi(n), 0, 0.25, 0.08, t + i * 0.06)); tone('sawtooth', 110, 220, 0.5, 0.04, t); },
    hellgate(){ const t = ac.currentTime;   // ヘルズゲート：重厚な闇の爆発
               tone('sawtooth', 220, 30, 1.2, 0.18, t); tone('square', 110, 25, 1.0, 0.12, t); noise(1.2, 0.6, 250, 'lowpass', t); noise(0.4, 0.3, 1800, 'bandpass', t + 0.05);
               [48, 51, 54].forEach(n => tone('sawtooth', midi(n), midi(n - 12), 0.9, 0.05, t + 0.1)); },
    summon() { const t = ac.currentTime; tone('sawtooth', 80, 600, 0.6, 0.08, t); [60, 63, 67, 70, 75].forEach((n, i) => tone('square', midi(n), 0, 0.12, 0.08, t + 0.4 + i * 0.07)); noise(0.5, 0.15, 500, 'lowpass', t + 0.4); },
    whiff()  { noise(0.12, 0.25, 2500, 'bandpass'); tone('triangle', 900, 300, 0.1, 0.06); },
    mutate() { const t = ac.currentTime; tone('square', 200, 1600, 0.35, 0.1, t); [84, 88, 91, 96].forEach((n, i) => tone('triangle', midi(n), 0, 0.08, 0.12, t + 0.3 + i * 0.05)); },
    escape() { const t = ac.currentTime;   // 不穏な音
               tone('sawtooth', midi(50), midi(44), 0.8, 0.1, t); tone('sawtooth', midi(53), midi(47), 0.8, 0.07, t); noise(0.6, 0.15, 300, 'lowpass', t);
               tone('square', midi(62), midi(61), 0.5, 0.08, t + 0.6); },
    birth()  { const t = ac.currentTime;   // ピロリン♪
               [72, 76, 79, 84].forEach((n, i) => tone('square', midi(n), 0, 0.08, 0.12, t + i * 0.045)); },
    hit()    { if (!throttle('hit', 0.07)) return;   // バシッ
               noise(0.08, 0.4, 1200, 'bandpass'); tone('square', 260, 70, 0.07, 0.1); },
    slash()  { if (!throttle('hit', 0.07)) return;   // ザシュッ
               noise(0.12, 0.35, 3000, 'highpass'); tone('sawtooth', 1200, 200, 0.08, 0.06); },
    magic()  { if (!throttle('magic', 0.1)) return; tone('sawtooth', 1000, 150, 0.25, 0.08); noise(0.2, 0.15, 1500, 'bandpass'); },
    heal()   { const t = ac.currentTime; [79, 84, 88].forEach((n, i) => tone('triangle', midi(n), 0, 0.1, 0.18, t + i * 0.06)); },
    enter()  { const t = ac.currentTime;   // 不穏な短いファンファーレ
               [[57, 0], [60, 0.13], [63, 0.26]].forEach(([n, d]) => { tone('square', midi(n), 0, 0.11, 0.12, t + d); tone('sawtooth', midi(n - 12), 0, 0.11, 0.05, t + d); });
               tone('square', midi(66), midi(65), 0.55, 0.12, t + 0.4); tone('sawtooth', midi(42), midi(41), 0.55, 0.07, t + 0.4);
               noise(0.3, 0.12, 400, 'lowpass', t + 0.4); },
    heroDie(){ noise(0.3, 0.35, 700, 'lowpass'); tone('square', 500, 60, 0.3, 0.1); },
    mDie()   { if (!throttle('md', 0.08)) return; noise(0.12, 0.2, 900, 'lowpass'); tone('square', 300, 90, 0.1, 0.06); },
    eat()    { if (!throttle('eat', 0.08)) return; const t = ac.currentTime;   // パクッ
               tone('square', 700, 350, 0.04, 0.12, t); noise(0.03, 0.25, 2500, 'highpass', t); tone('square', 500, 250, 0.05, 0.12, t + 0.07); },
    hatch()  { if (!throttle('hatch', 0.1)) return; tone('triangle', 800, 1600, 0.08, 0.15); },
    alert()  { const t = ac.currentTime; tone('square', midi(84), 0, 0.06, 0.12, t); tone('square', midi(91), 0, 0.1, 0.12, t + 0.07); },
    trumpet(){ const t = ac.currentTime;   // 魔王発見のラッパ（パッパカパーン）
      [[67, 0, 0.09], [67, 0.1, 0.09], [72, 0.2, 0.12], [76, 0.34, 0.12], [79, 0.48, 0.4]].forEach(([n, d, l]) => { tone('square', midi(n), 0, l, 0.13, t + d); tone('sawtooth', midi(n - 12), 0, l, 0.05, t + d); }); },
    sss() { const t = ac.currentTime;   // SSSのファンファーレ
      [[72, 0, .12], [76, .12, .12], [79, .24, .12], [84, .36, .3], [79, .7, .1], [84, .82, .5]].forEach(([n, d, l]) => { tone('square', midi(n), 0, l, 0.12, t + d); tone('triangle', midi(n + 12), 0, l, 0.06, t + d); });
      [60, 64, 67].forEach(n => tone('sawtooth', midi(n), 0, 1.3, 0.04, t + 0.36)); },
    jyu()    { const t = ac.currentTime; noise(0.5, 0.2, 3000, 'highpass', t); noise(0.3, 0.12, 1200, 'bandpass', t + 0.1); tone('sine', 900, 300, 0.3, 0.05, t); },   // ジュワッ
    help()   { if (!throttle('help', 0.6)) return; const t = ac.currentTime; tone('square', midi(81), midi(76), 0.12, 0.1, t); tone('square', midi(81), midi(76), 0.12, 0.1, t + 0.15); },
    puzzled(){ if (!throttle('pz', 0.3)) return; tone('triangle', midi(72), midi(67), 0.2, 0.12); },
    shock()  { tone('sawtooth', 120, 40, 0.5, 0.15); noise(0.4, 0.3, 300, 'lowpass'); },
    aura()   { if (!throttle('aura', 0.6)) return; tone('triangle', midi(76), midi(88), 0.2, 0.05); },
    chapun() { const t = ac.currentTime;   // チャプン
               tone('triangle', 300, 1100, 0.07, 0.25, t); tone('triangle', 1100, 450, 0.15, 0.18, t + 0.07); noise(0.15, 0.12, 2500, 'highpass', t + 0.02); },
    zaza()   { const t = ac.currentTime;   // ザザザーッ（滝の音）
               for (let i = 0; i < 4; i++) noise(0.18, 0.12, 900 + i * 300, 'bandpass', t + i * 0.12); },
    pochan() { if (!throttle('pochan', 0.35)) return; tone('triangle', 1500, 380, 0.12, 0.14); },   // ポチャン
    trap()   { const t = ac.currentTime; tone('square', 400, 200, 0.06, 0.1, t); tone('square', 300, 600, 0.08, 0.1, t + 0.06); },
    mimic()  { const t = ac.currentTime; noise(0.15, 0.5, 900, 'bandpass', t); tone('sawtooth', 200, 60, 0.3, 0.15, t); tone('square', 800, 300, 0.1, 0.1, t + 0.05); },
    gakin(p = 1) { const t = ac.currentTime;   // ガキン！（強化の金属音。p＝音程倍率：連続レベルアップで少しずつ高くなる）
               noise(0.06, 0.4, 3500 * p, 'highpass', t); tone('square', 1320 * p, 990 * p, 0.08, 0.12, t); tone('triangle', 2640 * p, 1980 * p, 0.14, 0.08, t + 0.01); tone('sawtooth', 180 * p, 90 * p, 0.12, 0.08, t); },
    stamp()  { const t = ac.currentTime;   // ドン！（評価スタンプ）
               tone('sine', 160, 40, 0.28, 0.4, t); noise(0.12, 0.45, 600, 'lowpass', t); tone('square', 90, 50, 0.1, 0.12, t); noise(0.05, 0.2, 4000, 'highpass', t + 0.01); },
    combo2() { const t = ac.currentTime;   // 生態系コンボ発動（キラリン）
               [[79, 0], [84, 0.07], [88, 0.14], [91, 0.21]].forEach(([n, d]) => tone('triangle', midi(n), 0, 0.12, 0.1, t + d)); tone('sine', midi(96), 0, 0.35, 0.05, t + 0.28); },
    rewind() { const t = ac.currentTime;   // 巻き戻し（キュルルル）
               for (let i = 0; i < 8; i++) tone('square', 1400 - i * 120, 1600 - i * 120, 0.04, 0.06, t + i * 0.035); tone('sawtooth', 900, 200, 0.32, 0.05, t); },
    coin()   { const t = ac.currentTime;   // チャリーン
               tone('square', midi(83), 0, 0.06, 0.1, t); tone('square', midi(88), 0, 0.28, 0.1, t + 0.07); tone('triangle', midi(100), 0, 0.2, 0.04, t + 0.07); },
    card()   { const t = ac.currentTime; [76, 81, 85].forEach((n, i) => tone('square', midi(n), 0, 0.07, 0.1, t + i * 0.05)); },
    win()    { const t = ac.currentTime;   // 明るい上昇ファンファーレ
               [[72, 0, 0.12], [76, 0.12, 0.12], [79, 0.24, 0.12], [84, 0.36, 0.5], [79, 0.9, 0.12], [84, 1.02, 0.7]]
                 .forEach(([n, d, l]) => { tone('square', midi(n), 0, l, 0.13, t + d); tone('triangle', midi(n - 12), 0, l, 0.2, t + d); }); },
    lose()   { const t = ac.currentTime;   // 悲しげな下降メロディ
               [[67, 0], [66, 0.35], [65, 0.7], [64, 1.05]].forEach(([n, d]) => { tone('square', midi(n), midi(n) * 0.98, 0.32, 0.11, t + d); tone('triangle', midi(n - 24), 0, 0.32, 0.2, t + d); });
               tone('square', midi(60), midi(59), 1.0, 0.11, t + 1.4); tone('triangle', midi(36), 0, 1.0, 0.2, t + 1.4); },
    // ----- UI操作音 -----
    tap()    { if (!throttle('tap', 0.05)) return; const t = ac.currentTime; tone('square', 1320, 1760, 0.04, 0.07, t); },   // ピコッ（軽快なボタン音）
    charge() { const t = ac.currentTime; tone('triangle', 300, 1200, 0.45, 0.06, t); tone('square', 600, 2400, 0.45, 0.025, t); },   // 図鑑の長押しチャージ
    popOpen(){ const t = ac.currentTime; tone('square', midi(79), 0, 0.05, 0.08, t); tone('square', midi(86), 0, 0.08, 0.08, t + 0.05); tone('triangle', midi(91), 0, 0.12, 0.06, t + 0.1); },
    popClose(){ const t = ac.currentTime; tone('square', midi(86), 0, 0.05, 0.07, t); tone('square', midi(79), 0, 0.08, 0.07, t + 0.05); },
    // ----- 生態系 -----
    powan()  { if (!throttle('powan', 0.08)) return; const t = ac.currentTime; tone('sine', 520, 1040, 0.16, 0.16, t); tone('triangle', 1040, 1560, 0.22, 0.07, t + 0.06); },   // ポワン♪（魔物誕生）
    gyuon()  { const t = ac.currentTime;   // ギュオォォン！（特殊変異）
               tone('sawtooth', 80, 520, 0.5, 0.12, t); tone('sawtooth', 83, 540, 0.5, 0.08, t + 0.02); tone('square', 520, 140, 0.6, 0.08, t + 0.5);
               noise(0.9, 0.18, 400, 'bandpass', t); [48, 51, 55].forEach((n, i) => tone('triangle', midi(n), midi(n - 5), 0.7, 0.07, t + 0.4 + i * 0.03)); },
    gogogo() { const t = ac.currentTime;   // ゴゴゴゴ…（禁断合体のため）
               for (let i = 0; i < 6; i++) { noise(0.22, 0.2 + i * 0.03, 160 + i * 20, 'lowpass', t + i * 0.16); tone('sine', 55 + i * 4, 45, 0.2, 0.18, t + i * 0.16); } },
    kakin()  { const t = ac.currentTime;   // カキーン！
               tone('square', 2600, 2400, 0.25, 0.12, t); tone('triangle', 3900, 3600, 0.4, 0.1, t); tone('square', 1300, 1250, 0.3, 0.06, t); noise(0.15, 0.35, 5000, 'highpass', t); },
    // ----- 奥義 -----
    katoCharge(){ const t = ac.currentTime;   // 黄金の光が収束する高音チャージ
               tone('sine', 400, 3200, 1.0, 0.1, t); tone('triangle', 800, 4800, 1.0, 0.05, t); for (let i = 0; i < 8; i++) tone('square', midi(84 + i * 2), 0, 0.05, 0.04, t + i * 0.11); noise(1.0, 0.06, 6000, 'highpass', t); },
    zubababa(){ const t = ac.currentTime;     // ズバババババッ！（連続ヒット）
               for (let i = 0; i < 12; i++) { tone('sawtooth', 2200 - i * 60, 400, 0.06, 0.09, t + i * 0.055); noise(0.05, 0.3, 3500, 'highpass', t + i * 0.055); }
               tone('square', midi(84), 0, 0.3, 0.1, t + 0.7); tone('square', midi(91), 0, 0.5, 0.1, t + 0.75); },
    warp()   { const t = ac.currentTime;      // 空間が歪む低音ノイズ
               noise(1.2, 0.3, 140, 'lowpass', t); tone('sawtooth', 50, 30, 1.2, 0.14, t); tone('sine', 220, 55, 1.2, 0.08, t); tone('triangle', 900, 120, 1.1, 0.04, t); },
    dogoon() { const t = ac.currentTime;      // 超新星爆発：ドゴォォォォン！！
               tone('sine', 140, 28, 1.6, 0.6, t); tone('square', 80, 25, 1.2, 0.2, t); noise(1.8, 0.7, 220, 'lowpass', t); noise(0.4, 0.45, 1800, 'bandpass', t);
               noise(1.2, 0.2, 4000, 'highpass', t + 0.05); [36, 43, 48].forEach(n => tone('sawtooth', midi(n), midi(n - 12), 1.4, 0.05, t + 0.05)); },
    fanfare(){ const t = ac.currentTime;      // ステージクリアの華やかなファンファーレ
               [[72, 0, .1], [72, .1, .1], [72, .2, .1], [72, .3, .3], [68, .62, .3], [70, .94, .3], [72, 1.26, .16], [70, 1.44, .1], [72, 1.56, .8]]
                 .forEach(([n, d, l]) => { tone('square', midi(n), 0, l, 0.12, t + d); tone('square', midi(n + 4), 0, l, 0.05, t + d); tone('triangle', midi(n - 12), 0, l, 0.18, t + d); });
               [84, 88, 91, 96].forEach((n, i) => tone('triangle', midi(n), 0, 0.5, 0.07, t + 1.56 + i * 0.07)); noise(0.8, 0.06, 7000, 'highpass', t + 1.56); },
  };
  function play(name, ...args) { if (!ac || muted || !SE[name]) return; try { SE[name](...args); } catch (e) { /* 音が鳴らなくてもゲームは続ける */ } }

  // ----- BGM：主旋律（矩形波）＋ベース（三角波）の2パート・8分音符64ステップのループ -----
  const MEL = [69,0,72,71, 70,0,69,0,   64,0,64,65, 64,0,60,0,   69,72,76,75, 74,0,72,0,   71,0,68,0, 69,0,0,0,
               72,0,71,0,  70,0,69,0,   68,0,69,0,  71,0,64,0,   65,0,67,0,  68,0,71,0,   69,0,0,0,  64,0,0,0];
  const BASS = [[45,52],[40,47],[45,52],[40,47],[45,52],[38,45],[41,48],[40,47]];   // 1小節ごとの根音と5度
  // タイトル：少しミステリアスで壮大なレトロファンタジー（Am→F→C→G、アルペジオ＋ゆったりした旋律）
  const T_MEL = [76,0,0,0, 74,0,72,0, 71,0,0,0, 69,0,0,0,  72,0,0,0, 71,0,69,0, 67,0,0,0, 64,0,0,0,
                 69,0,72,0, 76,0,0,0, 79,0,77,0, 76,0,74,0,  72,0,74,0, 76,0,0,0, 71,0,0,0, 0,0,0,0];
  const T_CH = [[57,60,64],[53,57,60],[48,52,55],[55,59,62]];
  // ピンチ：緊急警報風のハイスピード曲（サイレン＋ドライブするベース＋刻むハイハット）
  const P_MEL = [81,0,80,0, 81,0,84,0, 83,0,81,0, 80,0,76,0,  81,0,80,0, 81,0,86,0, 84,0,83,0, 81,0,0,0];
  const P_BASS = [45,45,57,45, 45,45,57,45, 41,41,53,41, 43,43,55,43];
  function schedule() {
    const bpm = scene === 'title' ? 96 : scene === 'pinch' ? Math.max(170, tempoFn() * 1.35) : tempoFn();
    const stepDur = 60 / bpm / 2;
    while (nextTime < ac.currentTime + 0.15) {
      if (muted || !(vol.bgm > 0.001)) { nextTime += stepDur; step++; continue; }   // 発熱対策：消音中・BGM音量0の間は音を作らず拍だけ進める
      const i = step % 64;
      if (tense && eco) { if (i % 4 === 0) tone('triangle', midi(i % 8 === 0 ? 33 : 34), 0, stepDur * 1.8, 0.22, nextTime, bgmGain); nextTime += stepDur; step++; continue; }
      if (tense) {   // 魔王設置ターン：低い鼓動と時計の刻み（緊張感のある待機音）
        if (i % 4 === 0) { tone('triangle', midi(i % 8 === 0 ? 33 : 34), 0, stepDur * 1.8, 0.22, nextTime, bgmGain); noise(0.06, 0.08, 120, 'lowpass', nextTime, bgmGain); }
        if (i % 2 === 1) tone('square', midi(i % 16 === 15 ? 88 : 84), 0, 0.03, 0.025, nextTime, bgmGain);
        if (i % 32 === 16) tone('sawtooth', midi(57), midi(56), stepDur * 6, 0.03, nextTime, bgmGain);
        nextTime += stepDur; step++; continue;
      }
      if (scene === 'title') {
        const n = T_MEL[i], ch = T_CH[(i / 16 | 0) % 4];
        if (n) tone(eco ? 'triangle' : 'square', midi(n), 0, stepDur * 1.6, eco ? 0.07 : 0.05, nextTime, bgmGain);
        if (!eco) { tone('triangle', midi(ch[i % 3] + (i % 6 < 3 ? 12 : 0)), 0, stepDur * 0.9, 0.06, nextTime, bgmGain);   // アルペジオ
          if (i % 16 === 0) tone('triangle', midi(ch[0] - 12), 0, stepDur * 14, 0.16, nextTime, bgmGain);   // 長いベース
          if (i % 8 === 4) noise(0.05, 0.03, 7000, 'highpass', nextTime, bgmGain); }
        nextTime += stepDur; step++; continue;
      }
      if (scene === 'pinch') {
        const j = i % 32, n = P_MEL[j];
        if (n) tone('square', midi(n), midi(n) * (j % 8 === 0 ? 1.03 : 1), stepDur * 0.8, 0.055, nextTime, bgmGain);
        tone('triangle', midi(P_BASS[j % 16]), 0, stepDur * 0.9, 0.17, nextTime, bgmGain);
        if (!eco) { noise(0.03, i % 2 ? 0.05 : 0.08, 8000, 'highpass', nextTime, bgmGain); if (i % 4 === 0) noise(0.08, 0.14, 180, 'lowpass', nextTime, bgmGain);
          if (i % 16 === 0) tone('sawtooth', midi(93), midi(88), stepDur * 6, 0.025, nextTime, bgmGain); }   // 警報サイレン
        nextTime += stepDur; step++; continue;
      }
      const n = MEL[i];
      if (n) tone(eco ? 'triangle' : 'square', midi(n), 0, stepDur * 0.7, eco ? 0.08 : 0.06, nextTime, bgmGain);
      if (!eco && i % 4 === 2) noise(0.03, 0.04, 7000, 'highpass', nextTime, bgmGain);   // 軽快なハイハット   // 省エネ：主旋律1音だけの簡易シンセ
      if (i % 2 === 0 && !eco) {
        const ch = BASS[(i / 8 | 0) % 8];
        tone('triangle', midi((i / 2) % 2 === 0 ? ch[0] : ch[1]), 0, stepDur * 1.6, 0.16, nextTime, bgmGain);
      }
      nextTime += stepDur; step++;
    }
  }
  function startBgm(fn, sc) {
    scene = sc || 'battle';
    if (!ac) return;
    if (fn) tempoFn = fn;
    stopBgm();
    step = 0; nextTime = ac.currentTime + 0.1;
    timer = setInterval(schedule, 25);
  }
  let tense = false;
  function setTense(v) { tense = !!v; }
  function stopBgm() { if (timer) { clearInterval(timer); timer = null; } }
  function setEco(v) { eco = !!v; }
  function sleep() { sleeping = sleeping === 'bgm' ? 'bgm' : true; if (timer) { clearInterval(timer); timer = null; sleeping = 'bgm'; } try { if (ac && ac.state === 'running') ac.suspend(); } catch (e) {} }
  function wake() { const bgm = sleeping === 'bgm'; sleeping = false; try { if (ac && ac.state === 'suspended' && !muted) ac.resume(); } catch (e) {} if (bgm && ac) { nextTime = ac.currentTime + 0.1; timer = setInterval(schedule, 25); } }
  function setMuted(m) { muted = m; if (master) master.gain.setValueAtTime(m ? 0 : 0.6, ac.currentTime);
    try { if (ac && !sleeping) { if (m) setTimeout(() => { if (muted && ac.state === 'running') ac.suspend(); }, 80); else if (ac.state === 'suspended') ac.resume(); } } catch (e) {} }   // 電池対策：消音中は音の装置ごと休ませる
  // シーン別BGM：title / battle / pinch（切り替え時は頭から）
  function setScene(sc) {
    if (sc === scene) return; scene = sc;
    if (timer && ac) { step = 0; nextTime = ac.currentTime + 0.08; }
  }
  // ダッキング：奥義カットインの間だけBGMを下げる
  function duck(sec) {
    if (!ac || !duckGain) return;
    const t = ac.currentTime; duckUntil = Math.max(duckUntil, t + sec);
    duckGain.gain.cancelScheduledValues(t); duckGain.gain.setTargetAtTime(0.18, t, 0.05);
    duckGain.gain.setTargetAtTime(1, duckUntil, 0.25);
  }
  function setVol(kind, v) {
    vol[kind] = Math.max(0, Math.min(1, v));
    try { localStorage.setItem(VOL_STORE, JSON.stringify(vol)); } catch (e) {}
    if (ac) { if (kind === 'bgm' && bgmGain) bgmGain.gain.setTargetAtTime(0.55 * vol.bgm, ac.currentTime, 0.03); if (kind === 'se' && seGain) seGain.gain.setTargetAtTime(vol.se, ac.currentTime, 0.03); }
  }
  return { ensure, play, startBgm, stopBgm, setMuted, setTense, setEco, sleep, wake, setScene, duck, setVol, get vol() { return vol; }, get scene() { return scene; }, get bgmOn() { return !!timer; }, get muted() { return muted; }, get voices() { return voices; } };
})();
