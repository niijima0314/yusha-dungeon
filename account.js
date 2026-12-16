// =====================================================================
//  公開版：アカウント（ニックネーム＋パスワード3〜10文字）
//   ・アカウントはこの端末（ブラウザ）の中に保存。別の端末とは共有されない
//   ・ログインした人ごとに、セーブ・図鑑・ショップ・設定がすべて別々になる
//   ・パスワードはそのまま保存せず、ハッシュにして保存（ロック機能はなし）
// =====================================================================
(() => {
  const ACC = 'ydAcct_list_v1', CUR = 'ydAcct_current_v1', LEGACY = 'ydAcct_legacyTaken_v1';
  const S = Storage.prototype, rawGet = S.getItem, rawSet = S.setItem, rawRemove = S.removeItem;
  const ls = window.localStorage;
  const get = k => rawGet.call(ls, k), set = (k, v) => rawSet.call(ls, k, v);
  const list = () => { try { return JSON.parse(get(ACC) || '[]'); } catch (e) { return []; } };
  let me = null;
  // 管理者アカウント（ニックネーム「管理者」）：パスワードはハッシュだけを持つ。管理者だけ見られる情報（章ごとの勝てる魔物Lvの目安など）を表示
  const ADMIN_NAME = '管理者', ADMIN_H = 'aad80bda1943bae480b946912af058ad08ea3d140fcf39b96f73218913fa6912';

  // ログイン中の人のデータだけ読み書きする（ゲームのキー名の前に、その人の印をつける）
  const own = k => typeof k === 'string' && !k.startsWith('ydAcct_') && me ? `ydU_${me.id}__${k}` : k;
  S.getItem = function (k) { return this === ls ? rawGet.call(this, own(k)) : rawGet.call(this, k); };
  S.setItem = function (k, v) { return this === ls ? rawSet.call(this, own(k), v) : rawSet.call(this, k, v); };
  S.removeItem = function (k) { return this === ls ? rawRemove.call(this, own(k)) : rawRemove.call(this, k); };

  async function hash(name, pw) {
    const txt = 'yusha-dungeon|' + name + '|' + pw;
    try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
    catch (e) { let h = 5381; for (const c of txt) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return 'f' + h.toString(16); }
  }
  // アカウントを作る前に遊んでいたデータは、この端末で最初に作ったアカウントが引き継ぐ
  function takeLegacy(id) {
    if (get(LEGACY)) return; set(LEGACY, id);
    const keys = []; for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith('dungeonEco')) keys.push(k); }
    for (const k of keys) rawSet.call(ls, `ydU_${id}__${k}`, get(k));
  }
  function start(acc) {
    me = acc; set(CUR, acc.id); window.YD_ADMIN = !!acc.admin;
    document.getElementById('acctGate')?.remove();
    const order = ['data.js', 'audio.js', 'render.js', 'game.js', 'holo.js'];
    const next = () => { const f = order.shift(); if (!f) { addBadge(); return; } const s = document.createElement('script'); s.src = f; s.onload = next; document.body.appendChild(s); };
    next();
  }
  function addBadge() {   // タイトル画面の左下：今だれで遊んでいるか＋ログアウト
    const b = document.createElement('div'); b.id = 'acctBadge';
    b.innerHTML = `<span>👤 ${esc(me.name)}</span><button type="button">ログアウト</button>`;
    b.querySelector('button').onclick = () => { if (confirm(`${me.name} さんをログアウトしますか？（データはこの端末に残ります）`)) { rawRemove.call(ls, CUR); location.reload(); } };
    document.body.appendChild(b);
    const tick = () => { const t = document.getElementById('title'), box = document.querySelector('#title .tm-box'); const modal = box && box.offsetParent !== null; b.style.display = t && t.classList.contains('show') && !modal ? '' : 'none'; };   // ストーリーなどの窓を開いている間は隠す（ボタンにかぶらないように）
    setInterval(tick, 500); tick();
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function gate() {
    const accs = list(), cur = get(CUR), found = accs.find(a => a.id === cur);
    if (found) { start(found); return; }   // ログアウトするまでは、次に開いた時もそのまま遊べる
    const g = document.createElement('div'); g.id = 'acctGate';
    g.innerHTML = `
      <form class="ag-win" autocomplete="off">
        <h1>勇者のくせに…</h1>
        <p class="ag-sub">ダンジョン生態系シミュレーション</p>
        <div class="ag-tabs"><button type="button" data-m="login" class="on">ログイン</button><button type="button" data-m="new">はじめて遊ぶ</button></div>
        <label>ニックネーム<input name="name" maxlength="12" placeholder="1〜12文字" ${accs.length ? `list="agNames"` : ''}></label>
        <datalist id="agNames">${accs.map(a => `<option value="${esc(a.name)}">`).join('')}</datalist>
        <label>パスワード<input name="pw" type="password" maxlength="10" placeholder="半角英数字 3〜10文字" inputmode="latin"></label>
        <label class="ag-pw2">パスワード（確認）<input name="pw2" type="password" maxlength="10" placeholder="もう一度入力" inputmode="latin"></label>
        <p class="ag-msg" role="alert"></p>
        <button type="submit" class="ag-go">ログイン</button>
        <p class="ag-note">アカウントはこの端末の中だけに保存されます。人ごとにセーブデータが分かれます。</p>
      </form>`;
    document.body.appendChild(g);
    const f = g.querySelector('form'), msg = g.querySelector('.ag-msg'), go = g.querySelector('.ag-go'), pw2 = g.querySelector('.ag-pw2');
    let mode = accs.length ? 'login' : 'new';
    const setMode = m => { mode = m; g.querySelectorAll('.ag-tabs button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); pw2.style.display = m === 'new' ? '' : 'none'; go.textContent = m === 'new' ? 'アカウントを作って始める' : 'ログイン'; msg.textContent = ''; };
    g.querySelectorAll('.ag-tabs button').forEach(b => b.onclick = () => setMode(b.dataset.m));
    setMode(mode);
    f.onsubmit = async ev => {
      ev.preventDefault();
      const name = f.name.value.trim(), pw = f.pw.value;
      if (!name || name.length > 12) { msg.textContent = 'ニックネームを1〜12文字で入力してください。'; return; }
      if (!/^[A-Za-z0-9]{3,10}$/.test(pw)) { msg.textContent = 'パスワードは半角英数字の3〜10文字で入力してください。'; return; }
      const all = list(), same = all.find(a => a.name === name);
      if (name === ADMIN_NAME) {   // 管理者は登録できない・決まったパスワードでだけ入れる
        if (await hash(name, pw) !== ADMIN_H) { msg.textContent = mode === 'new' ? 'そのニックネームは使えません。別の名前にしてください。' : 'パスワードが違います。'; return; }
        let acc = all.find(a => a.admin); if (!acc) { acc = { id: 'admin', name: ADMIN_NAME, h: ADMIN_H, admin: true, at: Date.now() }; all.push(acc); set(ACC, JSON.stringify(all)); }
        start(acc); return;
      }
      if (mode === 'new') {
        if (same) { msg.textContent = 'そのニックネームはこの端末で使われています。別の名前にするか「ログイン」から入ってください。'; return; }
        if (pw !== f.pw2.value) { msg.textContent = '確認用のパスワードが一致しません。'; return; }
        const acc = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, h: await hash(name, pw), at: Date.now() };
        all.push(acc); set(ACC, JSON.stringify(all)); takeLegacy(acc.id); start(acc);
      } else {
        if (!same) { msg.textContent = 'そのニックネームは見つかりません。はじめての方は「はじめて遊ぶ」から登録してください。'; return; }
        if (same.h !== await hash(name, pw)) { msg.textContent = 'パスワードが違います。'; return; }
        start(same);
      }
    };
    setTimeout(() => f.name.focus(), 50);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', gate); else gate();
})();
