// 試作：ホログラムの選択画面
//  ・指／マウスの位置に合わせて、ホロ板が少し傾く（空中に浮いた板をのぞき込む感じ）
//  ・ホロ画面が開いている間、下から光の粒が昇る
(function () {
  const PANELS = '.tt-modal.show .tm-box, #overlay .card, .tt-card';
  let tx = 0, ty = 0, cx = 0, cy = 0;
  // （傾きはやめた：板は上下にふわっと浮くだけ）
  // 光の粒
  function dots(modal) {
    if (modal.querySelector('.hg-dot')) return;
    for (let i = 0; i < 18; i++) {
      const d = document.createElement('i'); d.className = 'hg-dot';
      d.style.left = (Math.random() * 100) + '%';
      d.style.animationDuration = (6 + Math.random() * 8) + 's';
      d.style.animationDelay = (-Math.random() * 12) + 's';
      d.style.opacity = 0.4 + Math.random() * 0.5;
      if (Math.random() < 0.3) d.style.background = '#3ab0ff';
      modal.appendChild(d);
    }
  }
  new MutationObserver(() => { for (const m of document.querySelectorAll('.tt-modal.show')) dots(m); })
    .observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
  // ===== 画面を広く（上下のバーを隠す） =====
  //  ・右端に「つまみ」1つ。押すとボタン（準備完了・操作・広く／元の表示）が開く。4秒で自動で閉じる
  //  ・ステージが始まった時から広く（上下のバーを隠す）。タイトルに戻ると元の表示
  const dock = document.createElement('div'); dock.id = 'hgDock';
  dock.innerHTML = '<button id="hgTab" title="ボタンを開く">◀</button><div id="hgMenu"><button class="go" id="hgReady" hidden>✅ 準備完了</button><button id="hgPeek" hidden>☰ 操作</button><button id="hgWideBtn">⛶ 画面を広く</button></div>';
  const info = document.createElement('div'); info.id = 'hgInfo';
  document.body.append(dock, info);
  const $ = id => document.getElementById(id);
  const refit = () => { try { if (typeof fitLayout === 'function') fitLayout(); } catch (e) {} };
  if (typeof ResizeObserver !== 'undefined') { let ih = -1; new ResizeObserver(es => { const h = Math.round(es[0].contentRect.height); if (h !== ih) { ih = h; refit(); } }).observe(info); }   // 情報バーの高さ（1行⇔2行）が変わったら並びを測り直す
  let openT = 0, fitKey = '';
  const openDock = on => { dock.classList.toggle('open', on); $('hgTab').textContent = on ? '▶' : '◀'; openT = on ? 4 : 0; };
  const setWide = on => {
    if (document.body.classList.contains('hgWide') === on) return;
    document.body.classList.toggle('hgWide', on); document.body.classList.remove('hgPeek');
    $('hgWideBtn').textContent = on ? '⤢ 元の表示' : '⛶ 画面を広く'; $('hgPeek').hidden = !on; $('hgPeek').textContent = '☰ 操作';
    refit(); setTimeout(refit, 320);
  };
  $('hgTab').addEventListener('click', () => openDock(!dock.classList.contains('open')));
  setInterval(() => { if (document.hidden || dock.style.display === 'none') return; $('hgTab').style.opacity = (0.675 + 0.225 * Math.cos(performance.now() / 2600 * Math.PI * 2)).toFixed(2); }, 125);   // つまみの明滅
  $('hgWideBtn').addEventListener('click', () => { setWide(!document.body.classList.contains('hgWide')); openDock(false); });
  // 「☰ 操作」：隠したバーを一時的に重ねて出す（画面の大きさはそのまま）。もう一度押すか、ボタンを1つ押すと隠れる
  $('hgPeek').addEventListener('click', () => { document.body.classList.toggle('hgPeek'); $('hgPeek').textContent = document.body.classList.contains('hgPeek') ? '▼ 閉じる' : '☰ 操作'; openT = 4; });
  for (const id of ['topbar', 'controls']) $(id).addEventListener('click', e => {
    if (!document.body.classList.contains('hgPeek')) return;
    const b = e.target.closest('button'); if (!b || b.id === 'menuBtn' || b.id === 'sideBtn') return;
    setTimeout(() => { document.body.classList.remove('hgPeek'); $('hgPeek').textContent = '☰ 操作'; }, 250);
  });
  $('hgReady').addEventListener('click', () => { const r = $('tReady'); r && r.click(); openDock(false); });
  let stageKey = '';
  setInterval(() => {
    const t = document.getElementById('title'), titleOn = !!(t && t.offsetWidth > 0 && getComputedStyle(t).display !== 'none' && getComputedStyle(t).visibility !== 'hidden');
    const inGame = !titleOn && typeof G !== 'undefined' && G && G.phase !== 'title';
    dock.style.display = inGame ? '' : 'none';
    // 自動：ステージが始まった時から広く（バーを隠す）。途中で「元の表示」にしたら、そのステージの間はそのまま
    const key = inGame ? (G.mode || '') + ':' + (G.stageIdx | 0) + ':' + (G.chapterIdx | 0) : '';
    if (inGame && key !== stageKey) setWide(true);
    if (!inGame && stageKey) setWide(false);
    stageKey = key;
    // 隠したのに画面の大きさが追いついていない時（ゲーム側が途中で測り直した時など）は測り直す
    // 発熱対策：上下のバーの位置・画面の大きさが前回と変わった時だけ（毎回は測り直さない）
    try { if (inGame && document.body.classList.contains('hgWide') && !document.body.classList.contains('hgPeek')) {
      const k = Math.round($('topbar').getBoundingClientRect().bottom) + ',' + Math.round($('controls').getBoundingClientRect().top) + ',' + innerWidth + ',' + innerHeight;
      if (k !== fitKey) { fitKey = k; refit(); } } else fitKey = ''; } catch (e) {}
    if (openT > 0 && !document.body.classList.contains('hgPeek')) { openT -= 0.25; if (openT <= 0) openDock(false); }
    const r = $('tReady'); const hr = !(r && r.offsetParent !== null && getComputedStyle(r).display !== 'none' && !r.disabled); if ($('hgReady').hidden !== hr) $('hgReady').hidden = hr;
    if (!document.body.classList.contains('hgWide')) return;
    const tx = id => ($(id) ? $(id).textContent : '');
    let sg = tx('sStage').split('「')[0].trim(); if (sg.length > 26) sg = sg.slice(0, 25) + '…';   // 面の名前だけ省く（前は18文字で切っていて「11/24」が「11/2」になっていた）
    const html = `<span>${sg}</span><span>掘パワー <b>${tx('sPower')}</b></span><span class="t">${document.body.classList.contains('ura') && tx('uraTimer') || `${tx('sTimeL')} ${tx('sTime')}${tx('sTimeU')}`}</span><span>勇者 <b>${tx('sHero')}</b></span>`; if (info.__h !== html) { info.innerHTML = html; info.__h = html; }   // 変わった時だけ書き換える（描き直しを減らす）
  }, 250);
})();

/* レベルアップなどで同じ画面を作り直したときは「開く演出」を流さない（チカチカ防止） */
(function(){
  const ov = document.getElementById('overlay'); if (!ov) return;
  let lastKey = null, wasShown = false;
  const keyNow = () => { try { return (typeof dexOpen !== 'undefined' && dexOpen ? 'dex' : '') + ':' + G.phase + ':' + G.mode + ':' + G.stageIdx; } catch(e) { return ''; } };
  new MutationObserver(recs => {
    const shown = ov.classList.contains('show'), k = keyNow();
    if (shown === wasShown && !recs.some(r => r.type === 'childList')) return;   // 自分のクラス切替だけなら無視
    ov.classList.toggle('hgStill', shown && wasShown && k === lastKey);
    lastKey = shown ? k : null; wasShown = shown;
  }).observe(ov, { childList: true, attributes: true, attributeFilter: ['class'] });
})();

/* よく使う道具（ツルハシ・埋め戻し）を画面左下に別表示。押すと元のボタンと同じ動き */
(function(){
  const QT = [['dig','⛏','ツルハシ'], ['fill','🧱','埋め戻し']];
  const box = document.createElement('div'); box.id = 'hgQuick';
  box.innerHTML = QT.map(([t,i,n]) => `<button data-q="${t}"><i>${i}</i><b>${n}</b><span></span></button>`).join('');
  document.body.appendChild(box);
  const src = t => document.querySelector(`#controls .tool[data-tool="${t}"]`);
  box.addEventListener('click', ev => {
    const b = ev.target.closest('button[data-q]'); if (!b) return;
    const s = src(b.dataset.q); if (s) s.click(); sync();
  });
  function sync(){
    let inGame = false;
    try { const t = document.getElementById('title'); const titleOn = t && t.offsetWidth > 0 && getComputedStyle(t).display !== 'none' && getComputedStyle(t).visibility !== 'hidden';
      inGame = !titleOn && G.phase !== 'title' && !document.body.classList.contains('ura'); } catch(e) {}
    box.classList.toggle('show', inGame);
    const c = document.getElementById('controls'), ch = (c ? c.offsetHeight : 0) + 'px'; if (sync.__ch !== ch) { document.documentElement.style.setProperty('--hgCtrlH', ch); sync.__ch = ch; }   // 変わった時だけ
    box.querySelectorAll('button').forEach(b => {
      const s = src(b.dataset.q); if (!s) { if (!b.hidden) b.hidden = true; return; }
      const hd = s.style.display === 'none'; if (b.hidden !== hd) b.hidden = hd;
      b.classList.toggle('on', s.classList.contains('on'));
      const sp = s.querySelector('span'), tv = sp ? sp.textContent.replace(/[（）()]/g,'') : '', bs = b.querySelector('span'); if (bs.textContent !== tv) bs.textContent = tv;
    });
  }
  setInterval(sync, 200); sync();
})();

/* 裏世界：広い表示では上の帯ごと隠れていた特技（指揮棒・落雷・干ばつ・赤スパ・カード）を、左端に小さく出す。押すと帯のボタンと同じ動き */
(function(){
  const box = document.createElement('div'); box.id = 'hgUra'; document.body.appendChild(box);
  const src = () => { const el = document.getElementById('uraTop'); return el ? [...el.querySelectorAll('button[data-uratool], button[data-uramir], button[data-uraact="cards"]')] : []; };
  let key = '';
  const set = (e, v) => { if (e.textContent !== v) e.textContent = v; };
  function sync(){
    const B = document.body.classList; let on = false;
    try { on = B.contains('ura') && B.contains('hgWide') && !B.contains('hgPeek') && !B.contains('ovOn') && G.phase === 'play' && !!G.ura; } catch(e) {}
    const S = on ? src() : []; if (!S.length) on = false;
    if (box.classList.contains('show') !== on) box.classList.toggle('show', on);
    if (!on) return;
    // スマホ縦でUIサイズが大きい時など、下から出る勇者のセリフがボタンの高さまで来たら、セリフをボタンの右側へ寄せる
    const tl = document.getElementById('heroTelop'); if (tl && tl.classList.contains('show') && innerWidth <= 700) { const a = box.getBoundingClientRect(), t = tl.getBoundingClientRect(), hit = a.height > a.width && t.top < a.bottom + 4 && t.bottom > a.top; if (B.contains('hgTlR') !== hit) B.toggle('hgTlR', hit); }
    const k = S.map(b => b.querySelector('b').textContent).join();
    if (k !== key) { key = k; box.innerHTML = S.map((b, i) => `<button data-i="${i}" title="${b.querySelector('b').textContent}"><i>${b.querySelector('i').textContent}</i><b>${b.querySelector('b').textContent}</b><small></small></button>`).join(''); }
    [...box.children].forEach((b, i) => { const s = S[i]; if (!s) return;
      const o = s.classList.contains('on'), p = s.classList.contains('poor'); if (b.classList.contains('on') !== o) b.classList.toggle('on', o); if (b.classList.contains('poor') !== p) b.classList.toggle('poor', p);
      const t = s.querySelector('small'); set(b.querySelector('small'), t ? t.textContent : o ? '使用中' : ''); });
  }
  box.addEventListener('click', ev => { const b = ev.target.closest('button[data-i]'); if (!b) return; const s = src()[+b.dataset.i]; if (s) s.click(); sync(); });
  setInterval(sync, 200);
})();

/* タイトルの窓（オプション・ショップなど）でボタンを押して中身が作り直されたときも「開く演出」を流さない */
(function(){
  let last = null;
  const check = () => {
    const m = document.querySelector('#title .tt-modal'); if (!m) return;
    const shown = m.classList.contains('show'), kind = (typeof TT !== 'undefined' && TT) ? TT.modal : null;
    const same = shown && last !== null && kind === last;
    if (m.classList.contains('hgStill') !== same) m.classList.toggle('hgStill', same);
    last = shown ? kind : null;
  };
  new MutationObserver(recs => { if (recs.some(r => r.type === 'childList' && r.target.classList && r.target.classList.contains('tt-modal'))) check(); else if (recs.some(r => r.type === 'attributes' && r.attributeName === 'class' && r.target.classList.contains('tt-modal') && !r.target.classList.contains('show'))) last = null; })
    .observe(document.getElementById('title') || document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
})();
