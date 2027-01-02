// 勇者のくせに… ダンジョン生態系シミュレーション（外部ファイル不要・Web Audio API／Canvasのみ）
// game.js：マップ生成・生態系・流体（魔水・蒸気）・勇者／魔物AI・UI制御・メインループ
'use strict';
// =====================================================================
//  ゲーム状態と共通処理
// =====================================================================
let G = null;
let particles = [];
const PARTICLE_MAX = 150;                     // 同時に出せるパーティクルの上限（エフェクトOFF時は0）
function addParticle(p) { if (!FXS.on || particles.length >= PARTICLE_MAX) return; particles.push(p); }
let animClock = 0;

const DIRS = [[1,0],[-1,0],[0,1],[0,-1]];
const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const tile = (x, y) => G.map[y][x];
const isPath = (x, y) => inB(x, y) && tile(x, y).t === 'path';
const isWater = (x, y) => inB(x, y) && G.wq[y][x] >= WET_LEVEL;
const isFall = (x, y) => inB(x, y) && G.fall[y][x] > 0;
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const same = (a, b) => a.x === b.x && a.y === b.y;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const key = (x, y) => y * W + x;
const rnd = n => Math.random() * n | 0;
const grid0 = () => Array.from({ length: H }, () => new Array(W).fill(0));
// 土ブロック：養分・魔分は 0〜1,000 の濃度（np / mp）。nut / mana は種類を決める段階（0〜3）として濃度から求める
//   マスの色の段階（本家の数値×10）：Lv0＝0／Lv1＝1〜49（本家1〜4）／Lv2＝50〜199（本家5〜19）／Lv3＝200〜（本家20〜）（300を超えた分は100ごとに誕生レベル+1）
const PTS_MAX = 1000, PTS_OF = [0, 25, 100, 250];
const lvOfPts = p => p <= 0 ? 0 : p < 50 ? 1 : p < 200 ? 2 : 3;
const PTS_RANGE = [[0, 0], [10, 49], [50, 199], [200, 330]];   // 地形を作る時の各段階の濃さ
const ptsBonus = p => Math.max(0, Math.floor((p - 300) / 100));
class Tile {
  constructor(t) { this.t = t; this.np = 0; this.mp = 0; this.src = false; this.wet = false; this.trap = null; }
  get nut() { return lvOfPts(this.np); }
  set nut(v) { v = Math.max(0, Math.min(3, Math.round(v) || 0)); if (lvOfPts(this.np) !== v) this.np = PTS_OF[v]; }
  get mana() { return lvOfPts(this.mp); }
  set mana(v) { v = Math.max(0, Math.min(3, Math.round(v) || 0)); if (lvOfPts(this.mp) !== v) this.mp = PTS_OF[v]; }
}
const newTile = t => new Tile(t);
// 濃度を足す（上限1,000）
const addNp = (t, n) => { t.np = Math.max(0, Math.min(PTS_MAX, t.np + n)); };
const addMp = (t, n) => { t.mp = Math.max(0, Math.min(PTS_MAX, t.mp + n)); };

function pathNeighbors(x, y) {
  const r = [];
  for (const [dx, dy] of DIRS) if (isPath(x + dx, y + dy)) r.push({ x: x + dx, y: y + dy });
  return r;
}
function soilAround(x, y, diag) {
  const r = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    if (!diag && dx && dy) continue;
    const nx = x + dx, ny = y + dy;
    if (inB(nx, ny) && tile(nx, ny).t === 'soil') r.push(tile(nx, ny));
  }
  return r;
}
// 幅優先探索で目的地への次の1歩を返す（到達不能ならnull）
function bfsNext(from, to) {
  if (same(from, to)) return null;
  const prev = new Map();
  const q = [{ x: from.x, y: from.y }];
  prev.set(key(from.x, from.y), null);
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    if (same(c, to)) {
      let cur = c, p = prev.get(key(cur.x, cur.y));
      while (p && !same(p, from)) { cur = p; p = prev.get(key(cur.x, cur.y)); }
      return cur;
    }
    for (const n of pathNeighbors(c.x, c.y)) {
      const k = key(n.x, n.y);
      if (!prev.has(k)) { prev.set(k, c); q.push(n); }
    }
  }
  return null;
}
function bfsDist(from, to, limit = 99) {
  const seen = new Set([key(from.x, from.y)]);
  let frontier = [from], d = 0;
  while (frontier.length && d <= limit) {
    for (const c of frontier) if (same(c, to)) return d;
    const nf = [];
    for (const c of frontier) for (const n of pathNeighbors(c.x, c.y)) { const k = key(n.x, n.y); if (!seen.has(k)) { seen.add(k); nf.push(n); } }
    frontier = nf; d++;
  }
  return Infinity;
}
// ----- 空間ハッシュ：マスごとに「今そこにいる魔物」の一覧を毎フレーム作り、周りのマスだけを調べる -----
let MGRID = null;
function buildGrid() {
  if (!MGRID) MGRID = Array.from({ length: W * H }, () => []);
  else for (let i = 0; i < MGRID.length; i++) if (MGRID[i].length) MGRID[i].length = 0;
  for (const m of G.monsters) if (!m.dead && inB(m.x, m.y)) MGRID[m.y * W + m.x].push(m);
}
// 中心(x,y)からマンハッタン距離 r 以内の魔物
function monstersNear(x, y, r, pred) {
  const out = [];
  if (!MGRID) return G.monsters.filter(m => !m.dead && Math.abs(m.x - x) + Math.abs(m.y - y) <= r && (!pred || pred(m)));
  for (let dy = -r; dy <= r; dy++) {
    const yy = y + dy; if (yy < 0 || yy >= H) continue;
    const rr = r - Math.abs(dy);
    for (let dx = -rr; dx <= rr; dx++) {
      const xx = x + dx; if (xx < 0 || xx >= W) continue;
      for (const m of MGRID[yy * W + xx]) if (!m.dead && (!pred || pred(m))) out.push(m);
    }
  }
  return out;
}
// 一番近い魔物（距離0から順に外側のマスへ。見つかった時点で終了）
function nearestMon(o, r, pred) {
  if (!MGRID) return nearest(G.monsters.filter(m => !m.dead && m !== o && (!pred || pred(m))), o, r);
  for (let d = 0; d <= r; d++) {
    for (let dy = -d; dy <= d; dy++) {
      const dx0 = d - Math.abs(dy);
      for (const dx of dx0 ? [-dx0, dx0] : [0]) {
        const xx = o.x + dx, yy = o.y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        for (const m of MGRID[yy * W + xx]) if (m !== o && !m.dead && (!pred || pred(m))) return m;
      }
    }
  }
  return null;
}
const isMossM = m => MONSTERS[m.kind].mossLike, isBugPreyM = m => MONSTERS[m.kind].group === 'bug' && !MONSTERS[m.kind].forbidden;   // トカゲ系のエサ：ガジガジムシ系統（ムシ系）だけ
const isKind = k => m => m.kind === k, isGroup = (...gs) => m => gs.includes(MONSTERS[m.kind].group);
function nearest(list, from, maxD) {
  let best = null, bd = maxD + 1;
  for (const o of list) { const d = manhattan(o, from); if (d < bd) { bd = d; best = o; } }
  return best;
}

// システム・イベント通知：画面右下のコンパクトなログ（最大3行・約3.5秒で古いものからフェードアウト）
const LOG_MAX = 3, LOG_TIME = 3500;
function msg(t, kind) {
  const e = document.getElementById('msg'); if (e) e.textContent = t;
  const box = document.getElementById('logPanel'); if (!box || !t || !box.appendChild) return;
  const last = box.lastChild; if (last && last.dataset && last.dataset.t === t) return;     // 同じ文の連続は1行に
  const now = performance.now();
  if (last && !kind && now - (msg.lastT || 0) < 300 && last.className === 'lg') { last.textContent = t; last.dataset.t = t; return; }   // 短時間に連続した通知は1行を書き換え（DOMを増やさない）
  msg.lastT = now;
  const d = document.createElement('div'); d.className = 'lg' + (kind ? ' ' + kind : ''); d.textContent = t; if (d.dataset) d.dataset.t = t;
  box.appendChild(d);
  while (box.children && box.children.length > LOG_MAX) box.removeChild(box.firstChild);
  ecoComboPlace(); { const tl = document.getElementById('heroTelop'); if (tl && tl.classList && tl.classList.contains('show')) telopPlace(); }   // お知らせが増えて高くなったら、コンボの札と勇者のテロップをすぐ上へ
  setTimeout(() => { if (d.classList) d.classList.add('out'); setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 400); }, LOG_TIME);
}
function banner(text, sub, t = 2.5) { G.banner = { text, sub, t }; }
const IMPORTANT_LINES = ['carried', 'escaped', 'flee', 'win', 'lose', 'fusion', 'placed'];
function maouSay(cat, chance = 1) {
  if (!G || Math.random() > chance) return;
  const sp = G.speech;
  if (sp && sp.important && sp.t > 1.5 && !IMPORTANT_LINES.includes(cat)) return;   // 大事なセリフは上書きしない
  const lines = MAOU_LINES[cat];
  G.speech = { text: lines[rnd(lines.length)], t: 4.5, important: IMPORTANT_LINES.includes(cat) };
  G.idleT = 25;
}

// ----- 永続データ（図鑑・エンドレスのハイスコア） -----
const STORE_DEX = 'dungeonEcoDex_v1', STORE_BEST = 'dungeonEcoEndlessBest_v1', STORE_HUNT = 'dungeonEcoHuntBest_v1';
// 図鑑：はじめて登場した編（0〜2）を記録
const STORE_DEX_ED = 'dungeonEcoDexEd_v1';
const dexEd = (() => { const v = loadJSON(STORE_DEX_ED, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })();
// 図鑑：古いバージョンのデータや壊れたデータでも安全に読み込む（配列でなければ初期化）
const dex = new Set((() => { const v = loadJSON(STORE_DEX, ['maou']); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : ['maou']; })());
dex.add('maou');
function dexName(id) { const pd = HERO_TYPES[id]?.persona ? HERO_DATA[HERO_TYPES[id].persona - 1] : null; return MONSTERS[id]?.name || (pd ? pd.name : null) || HERO_TYPES[id]?.name || (id === 'mimic' ? 'ミミック' : id === 'maou' ? '魔王' : id); }
function dexUnlock(id) {
  if (dex.has(id)) return;
  dex.add(id); saveJSON(STORE_DEX, [...dex]);
  if (dexEd[id] === undefined && G && G.mode === 'story') { dexEd[id] = EDITION; saveJSON(STORE_DEX_ED, dexEd); }   // 初登場した編
  G.toast = { text: `図鑑に「${dexName(id)}」が登録された！`, t: 2.5 };
}
function getBest() { const v = loadJSON(STORE_BEST, 0); return typeof v === 'number' && isFinite(v) ? v : 0; }
function getHuntBest() { const v = loadJSON(STORE_HUNT, 0); return typeof v === 'number' && isFinite(v) ? v : 0; }   // 突然変異ハント編の最高スコア

// ----- パーティクル（四角いドットが飛び散る） -----
// 攻撃エフェクトのON/OFF（OFFだとパーティクル・画面揺れ・ヒットストップ・強い発光を省略する）
const FXS = { on: loadJSON('dungeonEcoFx_v1', true) };
// ----- 流れるコメント（弾幕）：イベントをキューに積み、描画側がレーンに流す -----
//  ・視聴者（見物衆）コメントは queue、勇者のセリフは heroQ、魔物のセリフは monQ
//  ・勇者／魔物のセリフは「前の1件が左端へ流れきってから次の1件」（同時表示はそれぞれ最大1件）
const DM = { on: loadJSON('dungeonEcoDanmaku_v1', true), speed: loadJSON('dungeonEcoDmSpeed_v1', 1),
             f: { viewer: true, hero: true, mon: true, ...loadJSON('dungeonEcoDmFilter_v1', {}) },
             list: [], queue: [], heroQ: [], monQ: [], ambT: 2, pinchT: 0, cd: {} };
const nowS = () => Date.now() / 1000;
function dmCool(k, t) { const n = nowS(); if ((DM.cd[k] || 0) > n) return false; DM.cd[k] = n + t; return true; }
// big: 0=通常 1=大きめ（ピンチ）2=特大（勇者の登場・掛け合い：1.8倍・金色縁取り）
function dmPush(text, color, big, kind = 'viewer', prio = false, counted = false) {
  if (!DM.on || !DM.f[kind]) return;
  if (kind === 'viewer' && DM.used && !counted) { const u = DM.used.get(text) || 0; if (u >= 2) return; DM.used.set(text, u + 1); }   // 同じコメントは1ステージ最大2回   // 同じコメントは1ステージ最大2回
  const c = { text, color, big: big === true ? 1 : big || 0, kind, t0: nowS(), prio };
  const q = kind === 'hero' ? DM.heroQ : kind === 'mon' ? DM.monQ : DM.queue;
  const max = kind === 'viewer' ? 18 : 6;
  if (q.length >= max) { const i = q.findIndex(o => !o.prio); q.splice(i < 0 ? 0 : i, 1); }   // 溢れたら優先度の低い古いものから捨てる
  if (prio || c.big) { const i = q.findIndex(o => !o.prio && !o.big); if (i < 0) q.push(c); else q.splice(i, 0, c); }
  else q.push(c);
}
const pickN = (a, n) => a.slice().sort(() => Math.random() - 0.5).slice(0, n);
function viewer(cat, n = 1, cd = 0) {
  if (!DM.on || (cd && !dmCool('v_' + cat, cd))) return;
  emonFromViewer(cat, n);                                    // 場面に合わせた見物衆コメント（辞書×語尾）
  if (!DM_VIEWER[cat]) return;
  const pinch = !!DM_PINCH[cat], L = DM_VIEWER[cat];
  // 弾幕（5件以上）はプールが足りなければ重複ありで埋める
  const list = n <= L.length ? pickN(L, n) : Array.from({ length: n }, () => L[rnd(L.length)]);
  list.forEach((t, i) => dmPush(t, pinch ? DM_COLORS.pinch[i % 2] : cat === 'praise' && i % 3 === 2 ? DM_COLORS.heroB : DM_COLORS.viewer, pinch && i % 2 === 0));
}
// 見物衆コメントを番号（1〜300）で直接流す
function emon(nums, n = 1) { for (const k of pickN(nums, n)) dmPush(EMON_COMMENTS[k - 1], DM_COLORS.viewer, 0); }
function heroGold(h) { return h.boss || ['hero', 'buddy', 'paladin', 'knight'].includes(h.arch || h.type); }
function heroSay(h, cat, cd = 5) {
  if (!DM.on || !h || !h.entered || h.hp <= 0 || !DM_HERO[cat]) return;
  h.dmCd = h.dmCd || {};
  const n = nowS(); if ((h.dmCd[cat] || 0) > n) return; h.dmCd[cat] = n + cd;
  const L = DM_HERO[cat][h.arch || h.type] || DM_HERO[cat][h.role] || DM_HERO[cat].any; if (!L) return;
  dmPush(`【${h.name}】${L[rnd(L.length)]}`, heroGold(h) ? DM_COLORS.heroB : DM_COLORS.heroA, 0, 'hero');
}
// 勇者の登場セリフ（特大・金色縁取り）＋直後に見物衆コメント5〜8件
function heroEntrance(h) {
  if (h.legend && !h.streamer) { legendEntrance(h); return; }
  if (h.streamer) { streamEntrance(h); return; }
  if (!h.persona) return;
  const d = HERO_DATA[h.persona - 1];
  dmPush(`【${h.name}】${d.line}`, '#FFE070', 2, 'hero', true);
  const extra = PERSONA_EMON[d.no] || [];
  const n = 5 + rnd(4), pool = (d.boss ? DM_VIEWER.bossEnter : DM_VIEWER.enter).concat(DM_VIEWER.parody);
  const picks = pickN(extra, Math.min(extra.length, 2)).map(k => EMON_COMMENTS[k - 1]).concat(pickN(pool, n));
  for (const t of picks.slice(0, n)) dmPush(t, DM_COLORS.viewer, 0);
}
// 特殊掛け合い：ペアの2人が同時にダンジョンにいる時、1ウェーブ1回だけ
function checkCrossTalks() {
  if (!DM.on || G.phase !== 'play') return;
  const here = new Map();
  for (const h of allHeroes().concat(surfHeroes())) if (h.persona) here.set(HERO_DATA[h.persona - 1].name, h);   // 地上を歩いている間も掛け合う
  for (const t of HERO_CROSS_TALKS) {
    if (G.talksDone.has(t.no) || !here.has(t.a) || !here.has(t.b)) continue;
    G.talksDone.add(t.no);
    const ha = here.get(t.a), hb = here.get(t.b);
    if (FOLLOW.h && (FOLLOW.h === ha || FOLLOW.h === hb)) followTalk('pair');   // 追跡中の勇者の掛け合い
    [...t.lines].reverse().forEach(ln => {                                  // 掛け合いは割り込みで先頭へ（順番はそのまま）
      const who = ha.name.includes(ln.who) || t.a.includes(ln.who) ? ha : hb;
      heroBubble(who, ln.text, 2.6, true);                                    // 話している本人の頭上に吹き出し
    });
    for (const ln of t.lines) dmPush(ln.text, '#FFE070', 2, 'hero', true);
    viewer('crossTalk', 5);
  }
}
function monSay(m, cat, cd = 6, prob = 1) {
  if (!DM.on || !m || m.dead || Math.random() > prob) return;
  const S = MONSTERS[m.kind]; if (!S) return;
  const L = (DM_MON[m.kind] && DM_MON[m.kind][cat]) || (DM_MON['g_' + S.group] && DM_MON['g_' + S.group][cat]); if (!L) return;
  if (!dmCool('m_' + m.kind + cat, cd)) return;
  dmPush(`【${S.name}】${L[rnd(L.length)]}`, S.group === 'mana' || S.group === 'aqua' || S.group === 'turtle' ? DM_COLORS.monB : DM_COLORS.monA, 0, 'mon');
}
// 定常的なガヤ：1.5〜2.5秒に1件（ピンチ中は0.5秒ごとに弾幕）
function dmAmbient(dt) {
  if (!DM.on || !G || !(G.phase === 'play' || G.phase === 'prep')) return;
  if (G.mode === 'story' && ED().stream && rivalAmbient(dt)) return;
  if (G.event || (G.ura && G.ura.event)) eventAmbient(dt);   // イベント：狂乱ステージ専用コメント
  if (G.mode === 'ura' && uraAmbient(dt)) return;                      // 裏ストーリー：王国軍・魔王アンチ vs 魔王信者   // 第四編：応援弾幕 vs 実況民弾幕
  if (G.maou.carried && G.phase === 'play') { DM.pinchT -= dt; if (DM.pinchT <= 0) { DM.pinchT = 0.5; viewer('carry', 1 + rnd(2)); } return; }
  DM.ambT -= dt; if (DM.ambT > 0) return;
  DM.ambT = 1.5 + Math.random();
  if (DM.queue.length > 2) return;
  const r = Math.random();
  if (G.phase === 'prep') { if (r < 0.5) viewer('prep'); else if (G.monsters.length) { const m = G.monsters[rnd(G.monsters.length)]; monSay(m, 'idle', 4); } return; }
  const hs = allHeroes();
  const cnt = (G.cache && G.cache.cnt) || {};
  if (r < 0.35) viewer(cnt.bug <= 2 && cnt.lizard >= 3 && Math.random() < 0.5 ? 'bugLow' : (G.lotus.size || cnt.turtle) && Math.random() < 0.3 ? 'idleWater' : hs.length ? 'fight' : 'idle');
  else if (r < 0.65 && hs.length) {
    const h = hs[rnd(hs.length)];
    heroSay(h, h.help > 0 ? 'help' : h.rescuing ? 'rescue' : G.maou.carried ? 'escort' : G.monsters.some(m => !m.dead && manhattan(m, h) <= 1) ? 'fight' : 'explore', 3);
  } else if (G.monsters.length) {
    const m = G.monsters[rnd(G.monsters.length)];
    const fight = hs.some(h => manhattan(h, m) <= 2);
    monSay(m, fight ? 'fight' : m.hunger < 40 ? 'hungry' : G.lotus.has(key(m.x, m.y)) ? 'lotus' : 'idle', 3);
  } else viewer('idle');
}

// phys=true の破片は重力で放物線を描き、床に当たると跳ねてから消える。force=true は演出OFFでも出す（掘った土くれ）
function burst(cellX, cellY, colors, n = 8, phys = false, force = false) {
  if (!FXS.on) return;
  n = Math.min(n, PARTICLE_MAX - particles.length); if (n <= 0) return;
  const cx = cellX * CS + CS / 2, cy = cellY * CS + CS / 2;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = (phys ? 90 : 60) + Math.random() * 110;
    particles.push({ x: cx + (Math.random() - 0.5) * 16, y: cy + (Math.random() - 0.5) * 12,
                     vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (phys ? 40 : 70),
                     life: phys ? 1.2 + Math.random() * 0.6 : 0.45 + Math.random() * 0.3, max: phys ? 1.8 : 0.75,
                     size: Math.random() < 0.5 ? 4 : 2, color: colors[rnd(colors.length)], phys, bounce: 0 });
  }
}
const solidPx = (x, y) => { const cx = Math.floor(x / CS), cy = Math.floor(y / CS); return !inB(cx, cy) || G.map[cy][cx].t !== 'path'; };
function updateParticles(dt) {
  for (const p of particles) {
    p.life -= dt;
    if (!p.phys || !G) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt; continue; }
    if (p.rest) continue;                                         // 着地して止まった破片は動かさない
    p.vy += 700 * dt;
    const nx = p.x + p.vx * dt;
    if (solidPx(nx, p.y)) p.vx *= -0.45; else p.x = nx;            // 壁に当たったら跳ね返る
    const ny = p.y + p.vy * dt;
    if (solidPx(p.x, ny + p.size)) {
      if (p.vy > 0) {                                             // 床に着地 → 弾む
        p.y = Math.floor((ny + p.size) / CS) * CS - p.size - 0.01;
        p.vy = -p.vy * 0.38; p.vx *= 0.7; p.bounce++;
        if (p.bounce >= 3 || Math.abs(p.vy) < 25) { p.vy = 0; p.vx = 0; p.rest = true; p.life = Math.min(p.life, 0.35); }
      } else p.vy = 0;
    } else p.y = ny;
  }
  for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) { particles[i] = particles[particles.length - 1]; particles.pop(); }   // 末尾と入れ替えて pop（GC負荷が小さい）
}
function fx(e) { G.effects.push(e); }
// 画面揺れ・ヒットストップ・ダメージ数字
function shake(mag, t = 0.25) {
  if (!FXS.on) return; if (!G.shake || G.shake.mag <= mag) G.shake = { mag, t, T: t }; }
function hitstop(t) {
  if (!FXS.on) return; G.hitstop = Math.max(G.hitstop || 0, t); }
function dmgPop(o, amount, onHero) {
  if (!isFinite(amount)) return;                            // 数値でないダメージは表示しない（NaN対策）
  const n = Math.max(1, Math.round(amount));
  const big = onHero && n >= 25;
  G.pops.push({ x: (o.x + 0.5) * CS, y: o.y * CS + 6, vx: (Math.random() - 0.5) * (big ? 120 : 60), vy: -80 - Math.random() * 60,
                t: big ? 1.0 : 0.7, text: String(n), color: onHero ? (big ? '#ffe040' : '#ffffff') : '#ff7060', big });
  if (big) { shake(5, 0.25); hitstop(0.06); }
}

// =====================================================================
//  マップ生成・新しいゲーム
// =====================================================================
function DIFF() { return DIFFICULTIES[(G && G.diff) || 'normal']; }
const maouHome = () => (G.maou.home || THRONE);

// ----- ダンジョンシード：同じシード値なら同じ地形・同じ水源配置になる（タイトル画面で表示・コピーできる） -----
const newMapSeed = () => 100000 + (Math.random() * 900000 | 0);
let MAP_SEED = newMapSeed();
const seedHash = str => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function withSeed(key, fn) {
  const orig = Math.random;
  let a = (MAP_SEED * 2654435761 ^ seedHash(key)) >>> 0;
  Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { return fn(); } finally { Math.random = orig; }
}
const buildMap = (type = 'cave') => withSeed('map:' + type, () => buildMapRaw(type));
function buildMapRaw(type = 'cave') {
  const cfg = MAPS[type];
  const layers = cfg.layers || LAYERS;
  const map = [];
  const lvPick = (th) => { const q = Math.random(); return q < th[0] ? 1 : q < th[1] ? 2 : 3; };
  for (let y = 0; y < H; y++) {
    const row = [];
    const L = layers.find(l => y <= l.to) || layers[layers.length - 1];
    for (let x = 0; x < W; x++) {
      const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      const t = newTile(edge ? 'rock' : 'soil');
      if (!edge) {
        const r = Math.random();
        if (r < L.nut) { const R = PTS_RANGE[lvPick(L.nutLv)]; t.np = R[0] + rnd(R[1] - R[0] + 1); }
        else if (y >= H * 0.4 && r < L.nut * 1.4) { const R = PTS_RANGE[lvPick(L.manaLv)]; t.mp = R[0] + rnd(R[1] - R[0] + 1); }   // 魔分の土は中層〜下層に少しだけ（養分：魔分＝8：2くらい）
      }
      row.push(t);
    }
    map.push(row);
  }
  // 掘れない岩盤：最下層付近の土の層に10個だけ散らばる（柱のかたまりは作らない）
  { const ROCKS = 10, y0 = H - 8, used = new Set(); let n = 0;
    for (let i = 0; i < 400 && n < ROCKS; i++) {
      const x = 2 + rnd(W - 4), y = y0 + rnd(H - 1 - y0);
      const k = y * W + x; if (used.has(k) || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => used.has((y + dy) * W + x + dx))) continue;   // 隣り合わないように
      used.add(k); map[y][x] = newTile('rock'); n++;
    } }
  for (const p of [ENTRANCE, { x: ENTRANCE.x, y: 1 }]) map[p.y][p.x] = newTile('path');
  addSpecialTiles(map, cfg);
  return map;
}
const placeSprings = (n, y0 = 16, y1 = 35) => withSeed('spring:' + G.chapter + ':' + n, () => placeSpringsRaw(n, y0, y1));
function placeSpringsRaw(n, y0 = 16, y1 = 35) {
  let placed = 0;
  for (let tries = 0; tries < 800 && placed < n; tries++) {
    const x = 1 + rnd(W - 2), y = y0 + rnd(y1 - y0 + 1);
    const t = tile(x, y);
    if (t.t !== 'soil' || t.src) continue;
    t.src = true; t.nut = 0; t.mana = 0; placed++;
  }
}

function newGame(mode, diff = 'normal') {
  if (mode !== 'title') titleHide();          // どこからゲームを始めてもタイトル画面は必ず閉じる
  G = {
    mode, diff, seed: MAP_SEED, hunt: false, phase: 'title', paused: false, tool: 'dig', chapter: 0,
    stageIdx: 0, wave: 1, map: buildMap('cave'), circles: [], cellMana: grid0(), wq: grid0(), fall: grid0(), wn: grid0(), wm: grid0(), slime: grid0(), lotus: new Set(), motes: [],
    springs: [], waterT: 0, splashT: 0, delayed: [], walkers: [], loseT: 0, news: { counts: {}, best: 0 }, loot: [],
    monsters: [], eggs: [], nests: new Set(), mossRescueT: MOSS_RESCUE, parties: [], foot: new Map(), rally: null, hid: 0, projectiles: [], effects: [],
    maou: { x: -9, y: -9, carried: false, moveT: 0, placed: false, home: null },
    power: Math.round(INITIAL_POWER * DIFFICULTIES[diff].power), regenT: 0, stageTime: 0, totalTime: 0,
    waveIdx: 0, waveSpawned: false, waveEnterAt: 3, pid: 0, deadEnds: new Set(),
    levels: { moss: 0, bug: 0, lizard: 0, mana: 0, aqua: 0, turtle: 0, element: 0, skel: 0, dragon: 0, lilith: 0 }, pickLv: 0, shockLv: 0, points: 0,
    mods: { ...MODS_DEFAULT }, wmod: {}, nextW: {},
    stock: { mimic: 0, swamp: 0 }, shockT: 5,
    stats: { killed: 0, born: 0, escaped: 0 }, clearT: 0, pops: [], shake: null, hitstop: 0, speech: null, idleT: 20,
    combo: { n: 0, t: 99, type: null, same: 0 }, comboPop: null, warning: 0, lastEvo: null,
    veterans: [], pendingVets: [], knowledge: { deadEnds: new Set(), traps: new Set() }, knownTraps: new Set(), bittenRound: new Set(), lotusSaid: false, banner: null, toast: null, cardChoices: [], result: null,
  };
  particles = [];
}

// ----- 章（新しい地形への引っ越し） -----
function startChapter(ci, si) {
  G.chapter = ci; G.edition = EDITION;
  G.crystals = [];                                           // 章が変わる（新しいダンジョン）時だけセーブクリスタルを片付ける
  const ch = CHAPTERS[ci], cfg = MAPS[ch.map];
  if (ci > 0) {
    G.map = buildMap(ch.map);
    G.wq = grid0(); G.fall = grid0(); G.wn = grid0(); G.wm = grid0(); G.slime = grid0();
    G.fever = {};   /* 新種・亜種フィーバーはステージごとにリセット */ G.lotus = new Set(); G.motes = []; G.circles = []; G.cellMana = grid0(); G.monsters = []; G.eggs = []; G.nests = new Set(); G.mossRescueT = MOSS_RESCUE; G.springs = []; G.effects = [];
    G.knowledge = { deadEnds: new Set(), traps: new Set() };       // 新しいダンジョンなので地図の記憶は無効
    G.power = Math.max(G.power, Math.round(INITIAL_POWER * DIFF().power));
  }
  placeSprings(cfg.springs, cfg.springsFrom || 16, cfg.springsTo || 35);
  buryTreasures(); chapterGifts(ci);                         // 埋蔵物・高濃度ブロック・封印された異常種（第3章〜）・古代の宝箱・化石・謎の卵
  startStage(si >= ch.from && si <= ch.to ? si : ch.from);
}
// ストーリー：第1章から、または解放済みの章から始める（途中の章は種族Lv・魔界ポイントの初期ボーナスつき）
//  編ごとに「クリアした章の数」「クリアしたステージ数」を保存（第一編は従来のキーのまま＝これまでの進行を引き継ぐ）
const STORE_CHAPTER = 'dungeonEcoChapterClear_v1', STORE_DEBUG_ALL = 'dungeonEcoDebugAll_v1';
const edKey = (base, e) => e ? base.replace('_v1', `_e${e + 1}_v1`) : base;
// 公開版：調整用の機能（全編解放・図鑑完成・全キャラ使用・Lv調整）は管理者アカウントだけが使える
const ydIsAdmin = () => typeof window !== 'undefined' && window.YD_ADMIN === true;
const debugAll = () => ydIsAdmin() && loadJSON(STORE_DEBUG_ALL, false) === true;
function setDebugAll(on) { if (!ydIsAdmin()) return; saveJSON(STORE_DEBUG_ALL, !!on); }
const chaptersCleared = (e = EDITION) => { const v = loadJSON(edKey(STORE_CHAPTER, e), 0); return Math.max(0, Math.min(ED_DATA[e].chapters.length, v | 0)); };
const stagesCleared = (e = EDITION) => { const v = loadJSON(edKey('dungeonEcoStageClear_v1', e), 0); return Math.max(0, v | 0); };
const editionUnlocked = e => e <= 0 || debugAll() || chaptersCleared(e - 1) >= ED_DATA[e - 1].chapters.length;
const chapterUnlocked = (ci, e = EDITION) => editionUnlocked(e) && (debugAll() || ci <= chaptersCleared(e));
// ステージ：章の最初のステージ・クリア済みの次のステージ・クリア済みの章のステージは選べる
function stageUnlocked(si, e = EDITION) {
  const D = ED_DATA[e], ci = D.chapters.findIndex(c => si >= c.from && si <= c.to);
  if (ci < 0 || !chapterUnlocked(ci, e)) return false;
  return debugAll() || si === D.chapters[ci].from || si <= stagesCleared(e) || ci < chaptersCleared(e);
}
function markChapterClear(ci, e = EDITION) { if (ci + 1 > chaptersCleared(e)) saveJSON(edKey(STORE_CHAPTER, e), ci + 1); }
function markStageClear(si, e = EDITION) { if (si + 1 > stagesCleared(e)) saveJSON(edKey('dungeonEcoStageClear_v1', e), si + 1); }
function startStory(diff, ci = 0, si, ed = EDITION) {
  setEdition(ed);
  newGame('story', diff); syncSkills();
  G.edition = EDITION;
  // 本家仕様：どの編・どの章から始めても、種族Lv・ツルハシ・魔王衝撃波は必ずLv1から（newGameで初期化済み）
  //  章ごとにレベル・ツルハシ・所持ポイント・持ち越し資源を初期状態へ（図鑑・実績・解放キャラ・設定は引き継ぐ）
  chapterReset(ci); G.veterans = []; G.pendingVets = [];
  syncSkills();
  const C = CHAPTERS[ci];
  if (C && si > C.from && si <= C.to) G.power += (si - C.from) * Math.round(PICK_BONUS[G.pickLv] * DIFF().refill);   // 章の途中から：飛ばしたステージ分の掘パワー
  startChapter(ci, si);
  chapterResetNotice(ci);
}
// ステージ間は引き継ぎ、章が変わる時だけリセット。代わりに進化ポイント（魔界ポイント）を配布し、章が進むごとに前章より50%増える
const CHAPTER_BP_BASE = 60;
const CHAPTER_BP_GROWTH = 1.5;                              // 章ごとに前章より50%多く配布
const chapterBP = ci => Math.round(CHAPTER_BP_BASE * Math.pow(CHAPTER_BP_GROWTH, Math.max(0, ci)));
function chapterReset(ci) {
  for (const g in G.levels) G.levels[g] = 0;
  G.pickLv = 0; G.shockLv = 0; G.lureLv = typeof SHOP !== 'undefined' && (shopData().owned.lure || shopOp()) ? 1 : 0;   // 誘導ツルハシ：ショップで買っていれば最初から使える
  G.points = chapterBP(ci);
  G.power = Math.round(INITIAL_POWER * DIFF().power) + (typeof chapterPow === 'function' ? chapterPow(ci) : 0);
  G.powSpent = {}; G.saveRes = null; G.powConfirm = false;
  G.stock = { mimic: 0, swamp: 0 };
  syncSkills();
}
// 新章突入の演出（レベルリセット＋進化ポイント配布）
function chapterResetNotice(ci) {
  const bp = chapterPow(ci), up = ci > 0 ? `（前章${chapterPow(ci - 1)}より50%アップ）` : '';
  msg(`図鑑・実績・解放キャラは引き継ぎます（掘りパワー 所持 ${Math.round(G.power)}）`);   // 強化レベルと配布の話はすぐ下の🔄のお知らせと同じなので省く
  G.toast = { text: `🔄 新章突入！ レベルリセット＆掘りパワー +${bp} 配布${up}`, t: 3.4 };
  delay(1.2, () => { dmPush('新章突入！レベルリセットでゼロからのスタートだ！', '#ffd84a', 1, 'viewer', true); dmPush('ここからまた成り上がるぞおおお！', '#5aa8ff', 1, 'viewer', true); });
}
// 勇者の手強さ（特殊行動の解禁段階）：ストーリーは章、エンドレスはウェーブで上がる
function tacticLv() { if (G.tacticOverride) return G.tacticOverride; return G.mode === 'ura' && G.ura ? Math.min(8, 3 + Math.floor(G.ura.floor / 2)) : G.mode === 'story' ? Math.min(8, Math.max(1, chapterOf(G.stageIdx) + 1) + ED().tac) : Math.min(8, 1 + Math.floor((G.wave - 1) / 3)); }
function startEndless(diff) {
  setEdition(0);
  newGame('endless', diff); syncSkills();
  placeSprings(4); buryTreasures();
  G.wave = 1;
  startEndlessWave();
}
function resetForRound() {
  G.fever = {};   // 新種・亜種フィーバーはステージが変わると終わる
  G.stageLock = { nm: {}, sub: {} };
  G.ticketLv = {}; G.ticketTwist = {};   // ショップのチケットの効果はそのステージだけ   // 系統ごとに、そのステージで生まれる新種・亜種は最初に生まれた1種類だけ（ステージごとにリセット）
  emonResetStage();                                          // 見物衆コメントの出現回数をリセット（1ステージ最大2回）
  G.usedPersona = new Set(); G.talksDone = new Set();
  G.roster = [];   // このステージ（ウェーブ）に侵入した勇者の一覧（右上の勇者パネル用）
  G.fieldLv = {}; G.taikaSp = {};   // 進化で上がった分・退化はステージごとにリセット（強化画面のLvは残る）
  G.parties = []; G.legendAura = []; G.walkers = []; G.sayQ = []; G.loseT = 0; G.crystals = G.crystals || []; G.revives = [];   /* セーブクリスタルは壊さない限りステージをまたいで残る */ G.decoys = []; G.loot = []; G.projectiles = []; G.lbul = []; G.bones = []; G.delayed = []; G.wcells = []; G.foot = new Map(); G.rally = null; G.hid = G.hid || 0;
  // 生還した勇者が持ち帰った地図（行き止まり・罠の位置）を、今回の勇者全員が最初から知っている
  G.deadEnds = new Set(G.knowledge.deadEnds); G.knownTraps = new Set(G.knowledge.traps); G.bittenRound = new Set();
  G.pendingVets = G.pendingVets.concat(G.veterans.splice(0)); G.lotusSaid = false; G.roundEscaped = 0;
  G.stageTime = 0; G.waveIdx = 0; G.waveSpawned = false; G.paused = false;
}
// ステージ開始：魔王はまだいない「準備フェーズ」
function enterPrep() {
  const mo = G.maou; mo.placed = false; mo.carried = false; mo.x = -9; mo.y = -9;
  G.phase = 'prep'; G.warning = 0;
  G.prepStage = 'dig'; G.prepT = PREP_TIME;                 // フェーズ1：60秒の準備
  viewer('prep', 3, 2);
  G.tool = 'dig';
  maouSay('prep');
  Sound.setTense(false);
  Sound.startBgm(tempo);
}
// フェーズ2：魔王設置ターン（60秒経過 または「準備完了」）
function enterPlaceTurn() {
  if (G.phase !== 'prep' || G.prepStage === 'place') return false;
  G.prepStage = 'place'; G.prepT = 0; G.tool = 'maou';
  banner('魔王設置ターン', '掘った通路をクリックして魔王を設置せよ！', 2.2);
  Sound.play('alert'); Sound.setTense(true); Sound.startBgm(tempo);
  msg('魔王設置ターン：掘った通路をクリックして魔王を設置してください（設置した瞬間に勇者が侵入してきます）');
  viewer('prep', 2);
  return true;
}
// 早期出撃ボーナス：準備時間を残して「準備完了」で勇者を早く呼ぶと、掘りパワー＋200
const EARLY_BONUS = 200;
const skipPrep = () => {
  if (G.phase === 'prep' && G.prepStage === 'dig' && G.prepT > 1) {
    G.power += EARLY_BONUS;
    msg(`⚡ 早期出撃ボーナス！ 準備を${Math.ceil(G.prepT)}秒残して勇者を呼んだので、掘りパワー＋${EARLY_BONUS}`);
    if (typeof popAt === 'function' && G.maou) popAt({ text: `早期出撃ボーナス 掘りパワー＋${EARLY_BONUS}`, x: ENTRANCE.x * CS + CS / 2, y: ENTRANCE.y * CS + 10, t: 2.2, color: '#ffe060', big: true });
    try { Sound.play('coin'); } catch (e) {}
  }
  return enterPlaceTurn();
};
function chapterOf(i) { return CHAPTERS.findIndex(c => i >= c.from && i <= c.to); }
function startStage(i) {
  G.stageIdx = i;
  resetForRound();
  enterPrep();
  G.saveRes = null; G.powConfirm = false; G.lastEvo = null; G.powNewBadge = null; G.gloryForm = false; G.gloryDone = null;
  if (typeof powStageStart === 'function') powStageStart();
  const ci = chapterOf(i);
  banner(`${CHAPTERS[ci].name.split(' ')[0]}  STAGE ${i + 1}`, `${ED().name}・${STAGES[i].name}` + (STAGES[i].legend ? '（伝説の勇者）' : STAGES[i].boss ? '（章ボス）' : ''), 3);
  msg(`準備中：ダンジョンを掘って魔王を設置せよ！（「魔王を設置する」ボタン → 通路をクリック）`);
}
function startEndlessWave() {
  resetForRound();
  // 「次のウェーブ中」のカード効果を今回のウェーブへ（黄金のツルハシは2ウェーブ続く）
  G.wmod = G.nextW || {}; G.nextW = {};
  if (G.wmod.digHalf > 1) G.nextW.digHalf = G.wmod.digHalf - 1;
  G.wmFogT = G.wmod.sleepFog ? 20 : 0; G.wrathDone = false; G.feared = false;
  G.waveEnterAt = 3;
  banner(`WAVE ${G.wave}`, 'エンドレスモード：準備中', 2.5);
  enterPrep();                                            // 毎ウェーブ、魔王を回収して準備フェーズへ
  msg(G.wave === 1 ? '準備中：ダンジョンを掘って魔王を設置せよ！'
                   : `準備中：魔王を回収した。好きな通路に設置し直すか「前回の場所に即設置」でウェーブ${G.wave}開始！（深く置くほどクリアボーナス増）`);
}
// 前回の場所にそのまま魔王を置く
function placeMaouSame() {
  const h = G.maou.home;
  if (!h) { msg('前回の設置場所がありません。'); return false; }
  return placeMaou(h.x, h.y);
}
// 魔王の深さボーナス（エンドレス）：深い階層に置いてウェーブを守り切るほど、スコアと掘パワーが増える
function depthBonus() {
  const y = maouHome().y;
  return { power: Math.round(y * 0.5), score: y * 20, depth: y };
}
function tempo() { return !G ? 128 : G.phase === 'prep' ? (G.prepStage === 'place' ? 76 : 100) : G.parties.length ? 164 : 128; }   // 準備中はゆったり、勇者侵入中はテンポアップ

// ----- 魔王の設置 -----
function placeMaou(x, y) {
  if (G.phase !== 'prep') { msg('勇者がいる間は魔王を動かせません。'); return false; }
  if (G.prepStage === 'dig') { msg(`準備時間中です（残り${Math.ceil(G.prepT)}秒）。「準備完了（今すぐ次へ）」で魔王設置ターンに進めます。`); return false; }
  if (!isPath(x, y) || y === 0) { msg('魔王は掘った通路にしか置けません。'); return false; }
  if (Math.hypot(x - ENTRANCE.x, y - ENTRANCE.y) <= 5) { msg('近すぎて危険だ！ 入り口から6マス以上離れた通路を選んでください。'); shake(2, 0.15); return false; }
  if (tile(x, y).trap) { msg('罠の上には置けません。'); return false; }
  const mo = G.maou;
  Object.assign(mo, { x, y, placed: true, carried: false, home: { x, y }, moveT: 0, rx: undefined });
  G.phase = 'play'; G.stageTime = 0; G.tool = 'dig'; G.prepStage = null; G.maouTaps = 0;
  if (typeof onMaouPlaced === 'function') onMaouPlaced();   // バナー・ステータス・ツールを即時更新
  Sound.setTense(false);
  fx({ kind: 'shock', x, y, life: 0.6 });
  fx({ kind: 'landing', x, y, life: 0.7 });
  burst(x, y, ['#c060ff', '#ffffff', '#ffe060', '#5a2a10'], 18, true);
  shake(8, 0.45); hitstop(0.12);
  Sound.play('thud');
  maouSay('placed');
  G.warning = 2.4;                                         // WARNING!! のカットイン
  setTimeout(() => Sound.play('warning'), 350);
  Sound.startBgm(tempo);
  msg('魔王が降臨した！ 勇者パーティが侵入してくる！');
  return true;
}

// ----- 魔物の種族進化 -----
function evoTier(kind) { const g = MONSTERS[kind].group, e = EVO[g]; return e ? e.tree.indexOf(kind) : -1; }
// 掘って生まれる系統のLv（本家仕様）：コケ・ムシ・リザード・カメ・水棲・ドラゴン・リリスは、養分・魔分がどれだけ濃くてもLv1が生まれる。
//  ・強化画面で上げたLv、またはこのステージ中にその系統の個体が進化したLvの高い方から生まれる
//  ・退化種が生まれたら、30秒間はその退化種が生まれ、そのあとは強化画面のLvに戻る（進化で上がった分はリセット）
const SPAWN_FIXED = new Set(['moss', 'bug', 'lizard', 'turtle', 'aqua', 'dragon', 'lilith']);
const TAIKA_SPAWN_T = 30;
function spawnTier(group) { return Math.max(G.levels[group] | 0, (G.fieldLv && G.fieldLv[group]) | 0, (G.ticketLv && G.ticketLv[group]) | 0); }   // ショップのLvチケット（そのステージ中）
function taikaSpawn(group) { const T = G.taikaSp && G.taikaSp[group]; return T && T.until > (G.stageTime || 0) ? T : null; }
function evoSpecies(group, bonus = 0) {   // bonus（土の濃さ・地熱）は使わない：生まれるのは強化Lv（＋つつき進化・卵で上がった分）だけ
  if (SPAWN_FIXED.has(group)) { const T = taikaSpawn(group); return T ? T.kind : treeAt(group, spawnTier(group)); }
  return treeAt(group, Math.max(G.levels[group] | 0, (G.ticketLv && G.ticketLv[group]) | 0));
}
// 進化・退化をおぼえておく（以降に掘って生まれる個体に反映）
function noteSpawnLv(m, prevKind, opts) {
  const g = MONSTERS[m.kind] && MONSTERS[m.kind].group; if (!SPAWN_FIXED.has(g)) return;
  G.fieldLv = G.fieldLv || {}; G.taikaSp = G.taikaSp || {};
  if (m.variant === 'taika') { G.taikaSp[g] = { kind: m.kind, until: (G.stageTime || 0) + TAIKA_SPAWN_T }; G.fieldLv[g] = 0; return; }
  if (!(opts && opts.poke)) return;   // 自然の進化（吸収・羽化・成長など）では、以降に生まれる個体のLvは上がらない（長押し・つつき進化だけ）
  const t = evoTier(m.kind); if (t > ((G.fieldLv[g]) | 0)) G.fieldLv[g] = t;
}
function monsterMult(kind) {
  if (evoTier(kind) >= 0 || MONSTERS[kind].side) return 1;   // 進化ツリーの種・新しい亜種は種族そのものが強い
  return LEVEL_MULT[G.levels[MONSTERS[kind].group]];      // 亜種（魔分ゴケ・リリスなど）は系統Lvで少し強くなる
}
function applyStats(m) {
  const S = MONSTERS[m.kind], mult = monsterMult(m.kind);
  const ratio = m.maxHp ? m.hp / m.maxHp : 1;
  const km = m.king ? (evoTier(m.kind) >= 0 ? 1.5 : FUSION.mult) : 1;   // 合体キング：進化ツリーの種は段階ジャンプ＋1.5倍、それ以外は4倍
  const M = G.mods, g = S.group;
  const hpK = g === 'mana' ? M.skelHp : g === 'bug' ? M.bugHp : g === 'lizard' ? M.lizHp : 1;
  const atkK = (g === 'lizard' ? M.lizAtk : g === 'mana' ? M.manaAtk : g === 'aqua' || g === 'turtle' ? M.aquaMul : 1) * M.allAtk;
  let vHp = m.variant === 'aqua' || m.variant === 'gold' ? 1.2 : m.variant === 'abyss' ? 1.6 : m.variant === 'holy' ? 1.5 : 1,
        vAtk = m.variant === 'fury' ? 1.4 : m.variant === 'abyss' ? 1.5 : m.variant === 'holy' ? 1.3 : 1;   // 異常種（上位変異：深淵・神威）
  if (SPECIAL[m.variant]) { vHp = SPECIAL[m.variant].hp; vAtk = SPECIAL[m.variant].atk; }   // 怪異・凶禍・堕天・退化種
  if (m.initMutant) { vHp = INIT_MUT.hp; vAtk = INIT_MUT.atk; }   // 初期配置の異常個体は「通常種よりほんの少し強い」だけ
  const glk = typeof gloryMul === 'function' ? gloryMul() : 1;   // 栄光の間：連戦ごとに相手の魔物を強化
  m.maxHp = Math.round(S.hp * mult * km * hpK * vHp * itemMul(m, 'hp') * glk * honkeLv8(S, 'hp'));   // 落とし物（装備）を吸収した個体は強い
  m.hp = Math.max(1, Math.round(m.maxHp * ratio));
  m.atk = S.atk * mult * km * atkK * vAtk * itemMul(m, 'atk') * glk * honkeLv8(S, 'atk');
}
function refreshMonsterStats() { for (const m of G.monsters) applyStats(m); }
function transformMonster(m, to, opts = {}) {
  if (isTerminal(m)) return false;                          // 怪異・凶禍・堕天種はそれ以上進化しない（終着点）
  const prevKind = m.kind, prevV = m.variant;
  m.kind = to;
  variantEvolve(m, prevKind, prevV, opts.poke);             // 変異種は進化すると通常種に戻る（まれに退化種）。つついた進化は必ず通常種
  applyStats(m); vetReapply(m);
  noteSpawnLv(m, prevKind, opts);                                 // 進化したLv（退化なら退化種）を、以降に掘って生まれる個体に反映
  if (!opts.poke && (G.phase === 'play' || G.phase === 'prep')) rollVariant(m, { evolve: true });   // 進化した時の環境で突然変異
  if (G.phase === 'play' || G.phase === 'prep') { viewer(/dragon/.test(to) ? 'dragon' : 'evolve', 1, 2.5); monSay(m, 'evolve', 3);
    if (typeof pipEvent === 'function' && (G.pipEvoT || 0) <= G.stageTime) { G.pipEvoT = G.stageTime + 6; pipEvent('evolve', m.x, m.y, `進化！${MONSTERS[to].name}`, m); } }   // 進化のワイプ（6秒に1回まで）
  const S = MONSTERS[to];
  if ((S.group === 'dragon' || S.group === 'mana') && evoTier(to) >= 0 && G.levels) G.levels[S.group] = Math.max(G.levels[S.group] | 0, evoTier(to));   // ドラゴン・デーモン：進化したLvから生まれる・呼ばれる
  if (S.mossLike && !m.carry) m.carry = 3;
  if (S.life && !m.life) m.life = S.life;
  m.skillT = 1; m.cast = null; m.cds = { };
  dexUnlock(to);
  return true;
}
// 本家仕様：種族Lvを上げても、今いる魔物は一斉に進化しない（新しく掘った土・繁殖・捕食で生まれる個体から上位種になる）
const EVOLVE_EXISTING = false;
const NO_PATH_GIVEUP = 60;                                   // 魔王への道がない時、勇者があきらめて帰るまでの秒数
function evolveExisting() {
  if (!EVOLVE_EXISTING) return 0;
  let n = 0;
  for (const m of G.monsters) {
    const t = evoTier(m.kind);
    if (t < 0) continue;
    const g = MONSTERS[m.kind].group;
    if (t < G.levels[g]) { transformMonster(m, EVO[g].tree[G.levels[g]]); fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#ffe060' }); n++; }
  }
  return n;
}

function spawnMonster(kind, x, y) {
  if (G.mode === 'ura' && !(G.ura && G.ura.glory) && typeof uraEcoKind === 'function') kind = uraEcoKind(kind);   // 栄光の間は当時の生態系そのまま   // 裏ストーリー：生態系の段階解禁
  kind = subRoll(kind);                                      // 亜種：Lv1が生まれる時だけ、まれに体型の違う亜種に
  const S = MONSTERS[kind];
  const m = { kind, x, y, hp: 1, maxHp: 0, atk: 0, atkT: 0, moveT: Math.random() * 0.5, prev: null,
              phase: Math.random(), hunger: 100, breed: 0, carry: S.mossLike ? 3 : 0, smart: 0, scared: 0, age: 0,
              life: S.life ? S.life * (0.8 + Math.random() * 0.4) : 0, eatT: 0.5, noteT: Math.random(), skillT: 1.5, cast: null, flash: 0, guardT: 0, gen: 1, king: false };
  applyStats(m); m.hp = m.maxHp;
  G.monsters.push(m);
  G.stats.born++;
  dexUnlock(kind);
  if (G.phase === 'play' || G.phase === 'prep') rollVariant(m, G.spawnCtx || {});   // 誕生時の環境で突然変異
  if (G.mode === 'ura') uevOnSpawn(m);                       // 裏イベント：変異カーニバル
  return m;
}
function groupCount(g) { let n = 0; for (const m of G.monsters) if (!m.dead && MONSTERS[m.kind].group === g) n++; return n; }
const roomFor = kind => groupCount(MONSTERS[kind].group) < capOf(MONSTERS[kind].group);
function countKinds() {
  const c = {};
  for (const k in MONSTERS) c[k] = 0;
  for (const m of G.monsters) if (!m.dead) c[m.kind]++;
  return c;
}

// ----- 掘削 -----
function canDig(x, y) {
  if (!inB(x, y) || tile(x, y).t !== 'soil') return false;
  return pathNeighbors(x, y).length > 0;
}
// 土を通路にする（プレイヤー・勇者の掘削共通）。誕生する魔物の種類を返す
function digCell(x, y, byHero) {
  const t = tile(x, y);
  const info = { src: t.src, wet: t.wet, nut: t.nut, mana: t.mana, np: t.np, mp: t.mp, bury: t.bury || null, seal: t.seal || null };   // 埋蔵物（プレイヤーは treasureReward、勇者は heroLoot）
  G.map[y][x] = newTile('path');
  if (t.totem) exposeTotem(x, y);
  honkeAfterDig(x, y); dragonSoilCheck(x, y);   // ドラゴンの土：周り8マスを掘ったら魔法陣ブロックへ
  // 水圧の解放：真下（または左右）の水が満タンを超えていたら、掘った穴へ噴き出す
  if (G.wq && [[0, 1], [-1, 0], [1, 0]].some(([dx, dy]) => inB(x + dx, y + dy) && G.wq[y + dy][x + dx] > WATER_CAP + 0.5)) {
    if (G.rise) G.rise[y][x] = 1.5;
    splash(x, y); bubbleUp(x, y); bubbleUp(x, y);
    if (dmCool('geyser', 4)) msg('水圧で溜まっていた魔水が、掘った穴から噴き出した！');
  }
  checkCoresAround(x, y);
  clearDeadAround(x, y);
  const cols = [PAL.soil.a, PAL.soil.b, PAL.soil.c, PAL.soil.e];
  if (info.nut) cols.push(NUT_PAL[1].a, NUT_PAL[1].A);
  if (info.mana) cols.push(MANA_PAL[1].p, MANA_PAL[1].P);
  if (info.src || info.wet) cols.push(PAL.src.B, PAL.src.W);
  burst(x, y, cols, byHero ? 8 : 16, true, true);
  if (info.src) {
    G.springs.push({ x, y, left: SPRING_TOTAL * (pickSkin === 'water' && !byHero ? 1.5 : 1) });   // 水のツルハシ：1.5倍
    Sound.play('chapun');
    msg(byHero ? '勇者が水源を掘り当てた！' : '水源を掘り当てた！ 魔水が湧き出す…');
  }
  return info;
}
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12];       // ド・レ・ミ・ファ・ソ・ラ・シ・ド
// ドラゴンが眠る土（魔分500以上・魔分の方が多い）：上下左右4マスと、斜めのどれか1マス以上を掘るまで掘れない
const isDragonSoil = t => t && t.t === 'soil' && !t.src && !t.wet && t.mp >= HONKE.mana.dragon && lvOfPts(t.mp) > lvOfPts(t.np);
const DIAG4 = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
// 周りのマスが「掘った」扱いか：通路、または掘れないマス（水源・岩盤・マグマ・ひび・画面外・最上段）は数に入れない
const dsDone = (x, y) => { if (!inB(x, y) || y <= 0) return true; const t = tile(x, y); return isPath(x, y) || t.t !== 'soil' || t.src || (t.dragon); };
function dragonSoilLeft(x, y) { const o = DIRS.filter(([dx, dy]) => !dsDone(x + dx, y + dy)).length, d = dsDiagOk(x, y); return `あと上下左右${o}マス${d ? '' : '＋斜め1マス'}`; }
const dsDiagOk = (x, y) => DIAG4.some(([dx, dy]) => isPath(x + dx, y + dy)) || DIAG4.every(([dx, dy]) => dsDone(x + dx, y + dy));
const dragonSoilOpen = (x, y) => DIRS.every(([dx, dy]) => dsDone(x + dx, y + dy)) && (pickSkin === 'dragon' || dsDiagOk(x, y));   // 竜笑いのツルハシ：斜めは不要   // 周り5マス（上下左右＋斜め1）を掘った＝ドラゴンブロック
function dragonSoilLocked(x, y) { const t = tile(x, y); if (!isDragonSoil(t)) return false; return !dragonSoilOpen(x, y); }
// 周り8マスを全部掘った → ドラゴンは出なくなり、魔法陣ブロックに切り替わる
function dragonSoilCheck(x, y) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const bx = x + dx, by = y + dy; if (!inB(bx, by) || !isDragonSoil(tile(bx, by))) continue;
    if (![...DIRS, ...DIAG4].every(([ex, ey]) => dsDone(bx + ex, by + ey))) continue;
    const t = newTile('path'); t.circleBlk = true; G.map[by][bx] = t;
    burst(bx, by, ['#ffffff', '#202024', '#c040ff', '#ff60ff'], 18, true, true); shake(5, 0.3); fx({ kind: 'aura', x: bx, y: by, life: 0.9, c: '#c040ff' }); Sound.play('circle');
    msg('ドラゴンブロックの周り8マスを掘り尽くした！ ドラゴンは去り、「魔法陣ブロック」に変わった（勇者が踏むと魔法陣が刻まれる）');
  }
}
function dig(x, y, quiet) {
  if (!(G.phase === 'play' || G.phase === 'prep') || G.paused) return false;
  if (G.power <= 0) { if (!quiet) msg('掘パワーが足りません。'); return false; }
  if (inB(x, y) && tile(x, y).t === 'crack') return quiet ? false : breakCrack(x, y);
  if (inB(x, y) && tile(x, y).t === 'magma') { if (!quiet) { msg('マグマは熱すぎて掘れない！ 周りの土は地熱帯（トカゲ系が生まれやすい）。'); Sound.play('clank'); } return false; }
  if (canDig(x, y) && dragonSoilLocked(x, y)) { if (!quiet) { const n = dragonSoilLeft(x, y); Sound.play('clank'); shake(3, 0.15); fx({ kind: 'pick', x, y, life: 0.22 }); msg(`魔分${Math.round(tile(x, y).mp)}の土にはドラゴンが眠っている。周り5マス（上下左右＋斜め1）を掘るとドラゴンブロックになり、掘れるようになる（${n}）。8マス全部掘ると魔法陣ブロックに変わる`); } return false; }
  if (canDig(x, y) && tile(x, y).core !== undefined) { G.power--; return coreSummon(x, y, tile(x, y)); }   // 1マスだけ残した濃い紫の土 → 魔法陣だけ（デーモンは魔法陣を突いた時）
  if (!canDig(x, y)) {
    if (!quiet && inB(x, y) && tile(x, y).t === 'rock' && tile(x, y).dragon) { Sound.play('clank'); shake(3, 0.15); fx({ kind: 'pick', x, y, life: 0.22 }); msg('白黒のドラゴンブロックは掘れない！ 上下左右をすべて掘ると「魔法陣ブロック」に変わり、勇者が踏むと魔法陣が刻まれる。'); return false; }
    if (!quiet && inB(x, y) && tile(x, y).t === 'rock') {
      shake(4, 0.2); hitstop(0.05); fx({ kind: 'pick', x, y, life: 0.22 });
      { const nx = pathNeighbors(x, y)[0]; if (nx) burst(nx.x, nx.y, ['#54545e', '#9a9aa8', '#ffffff', '#ffe080'], 8, true); }
      Sound.play('clank'); msg('ガキン！ 岩盤は硬くて掘れない！');
    } else if (!quiet) msg('そこは掘れません（通路に隣接する土のみ掘れます）。');
    return false;
  }
  if (Math.random() < G.mods.digCost * (G.wmod && G.wmod.digHalf ? 0.5 : 1) * (pickSkin === 'glory' ? 0.5 : 1) && !(pickSkin === 'gold' && Math.random() < 0.2)) G.power--;   // 黄金のツルハシ：20%で消費ゼロ   // 黄金のツルハシ等：消費が確率的に減る
  G.digCount = (G.digCount || 0) + 1;
  if (G.mods.digRefund && G.digCount % 10 === 0) { G.power += 2; G.comboPop = { text: '掘り出し物！ 掘パワー+2', x, y, t: 1 }; }
  if (G.mods.digHeal) for (const m of G.monsters) if (!m.dead && Math.abs(m.x - x) + Math.abs(m.y - y) <= 4) { m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.05); m.hunger = Math.min(100, m.hunger + 5); }
  const pre = tile(x, y);
  const type = pre.wet ? 'water' : pre.mana > pre.nut ? 'mana' : pre.nut > 0 ? 'nut' : null;
  // 掘りコンボ：1.5秒以内に続けて掘るとつながる
  const c = G.combo;
  c.n = c.t <= (G.wmod && G.wmod.comboInf ? 1e9 : 1.5 * G.mods.comboWin) ? c.n + 1 : 1;
  c.t = 0;
  if (type && type === c.type && c.n > 1) c.same++; else { c.type = type; c.same = type ? 1 : 0; }
  if (c.n >= 2) G.comboPop = { text: `${c.n} COMBO!`, x, y, t: 0.9 };
  if (G.mods.combo10 && c.n % 10 === 0) { const ms = G.monsters.filter(m => !m.dead && evoTier(m.kind) >= 0 && evoTier(m.kind) < 9); if (ms.length) { const m = ms[rnd(ms.length)]; evolveBy(m, 1); msg(`奇跡の${c.n}コンボ！ ${MONSTERS[m.kind].name}に進化した！`); } }
  if (c.n >= 4 && c.n % 4 === 0) { if (c.n >= 8) viewer('praise', 5 + rnd(4), 3); else viewer('combo', 1 + rnd(2), 1); }   // 大コンボは絶賛の弾幕
  Sound.play('dig', SCALE[(c.n - 1) % 8] + 12 * Math.floor(Math.min(c.n - 1, 15) / 8));
  if (c.same > 0 && c.same % 5 === 0) {                 // 同系統5連続ごとに掘パワー還元
    const bonus = Math.round(7 * (c.n >= 5 ? G.mods.comboBonus : 1));
    G.power += bonus; G.comboPop = { text: `${c.n} COMBO! 掘パワー+${bonus}`, x, y, t: 1.4 };
  }
  fx({ kind: 'pick', x, y, life: 0.22 });
  const info = digCell(x, y, false);
  if (Math.max(info.np || 0, info.mp || 0) > 300) G.stats.dam = (G.stats.dam || 0) + 1;   // 濃縮した土（養分ダム）を掘った回数
  if (info.bury) treasureReward(x, y, info.bury, info.seal);         // 古代の宝箱・化石・謎の卵
  pickSkinDig(x, y);                                     // ツルハシのスキン効果
  if (info.src) { maouSay('water'); return true; }
  if (G.mods.nutSplash && info.nut > 0) for (const t of soilAround(x, y, false)) if (!t.src && !t.wet && t.mana === 0) t.nut = Math.min(3, t.nut + 1);
  if (G.mods.manaDig && info.mana > 0) { releaseMana(x, y, 8); for (const c2 of G.circles) if (Math.abs(c2.x - x) + Math.abs(c2.y - y) <= 6) c2.charge = Math.max(c2.charge, 100); }
  const nb = ptsBonus(info.np); let mb = ptsBonus(info.mp);                      // 濃度ボーナス（300を超えた分100ごとに+1）
  let kind = null;
  // 掘った瞬間に「現在の種族Lv＋濃度ボーナス」の種が生まれる
  const manaRich = info.mana > 0 && info.mp > info.np;   // 魔分と養分は、多く含んでいる方の土として扱う（同じ量なら養分）
  if (info.wet) kind = manaRich ? evoSpecies('turtle', mb) : info.mana > 0 ? evoSpecies('aqua', 1 + mb) : info.nut === 1 ? 'mizugoke' : info.nut === 2 ? 'tadpole' : evoSpecies('aqua', nb);
  else if (manaRich) {
    kind = honkeManaKind(info.mp);                                                                    // 本家仕様：魔分の濃さで エレメント／リリス／ドラゴン
    if (!kind) { releaseMana(x, y, 3); msg(`魔分${Math.round(info.mp)}の土：薄すぎて魔物は生まれず、魔分が漂い出した（エレメントは魔分${HONKE.mana.elem}以上）`); return true; }
    if (MONSTERS[kind].group === 'dragon') { shake(8, 0.5); hitstop(0.12); msg(`魔分${Math.round(info.mp)}の超濃縮ブロックからドラゴンが生まれた！`); }
  }
  else if (info.nut >= 2 && nearMagma(x, y)) { kind = evoSpecies('lizard', 1 + nb); msg('地熱帯の土からトカゲ系が生まれた！'); }
  else if (info.nut === 3) kind = evoSpecies('lizard', nb);
  else if (info.nut === 2) kind = evoSpecies('bug');
  else if (info.nut === 1) kind = evoSpecies('moss');
  if (kind) kind = sideSpecies(kind, info);
  if (kind && manaRich && !info.wet && MONSTERS[kind].group !== 'element') mb = 0;   // リリス・ドラゴンは濃度ボーナスで系統Lvを上げない（濃さでLvが決まる）                // 亜種（リリス・エレメンタル・水棲の亜種）
  if (kind && (nb || mb) && evoTier(kind) >= 0) { fx({ kind: 'aura', x, y, life: 0.9, c: mb > nb ? '#e080ff' : '#a0ff80' }); viewer('conc', 1, 4); }
  if (!kind) { if (!info.bury && !quiet) popAt({ text: '空っぽの土', x: x * CS + CS / 2, y: y * CS - 4, t: 1.1, color: '#c8b89a' }); return; }   // 吸い尽くされた土などは理由を表示
  const bonus = c.same >= 3;
  if (MUTATIONS[kind] && ((G.mods.mutUp && Math.random() < 0.2) || (G.wmod && G.wmod.forceUpper && c.n >= 2))) kind = MUTATIONS[kind].to[0];   // 変異のツルハシ／破壊神の連撃
  if (!roomFor(kind)) { const g = MONSTERS[kind].group; msg(`${MONSTERS[kind].name}が多すぎて、これ以上は生まれない…（${EVO[g] ? EVO[g].name : ''} ${groupCount(g)}/${capOf(g)}体）`); if (!quiet) popAt({ text: `満員 ${EVO[g] ? EVO[g].name : ''}${groupCount(g)}/${capOf(g)}`, x: x * CS + CS / 2, y: y * CS - 4, t: 1.2, color: '#ff9a7a' }); return true; }   // 系統の上限に達している時はその場に表示
  G.spawnCtx = { pts: Math.max(info.np || 0, info.mp || 0), np: info.np || 0, mp: info.mp || 0 };
  const m = spawnMonster(kind, x, y);
  G.spawnCtx = null;
  { const T = taikaSpawn(MONSTERS[kind].group); if (T && kind === T.kind && !m.variant) makeVariant(m, 'taika'); }   // 退化から30秒間は退化種が生まれる
  if (bonus) { m.hunger = 100; m.breed = 50; fx({ kind: 'heart', x, y, life: 0.8 }); }   // コンボ3以上：成長した状態で誕生
  Sound.play('powan');
  if ((MONSTERS[kind].lvl || 0) >= 2 || bonus) viewer('birth', 1, 3); monSay(m, 'birth', 6, 0.35);
  msg(`${MONSTERS[kind].name}が誕生した！${bonus ? '（コンボボーナスで成長済み）' : ''}`);
  maouSay('birth', 0.35);
  return true;
}
// ----- 魔法陣 -----
const URA_CIRCLE_MAX = 3;                                   // 裏ストーリー（裏イベント・攻城戦・栄光の間を含む）の魔法陣の同時存在数
const circleAt = (x, y) => G.circles.find(c => c.x === x && c.y === y);
// 魔法陣は一度使う（悪魔召喚・ヘルズゲート）と消える
function consumeCircle(c) {
  const i = G.circles.indexOf(c); if (i < 0) return;
  G.circles.splice(i, 1);
  fx({ kind: 'aura', x: c.x, y: c.y, life: 0.6, c: '#ffffff' });
  if (G.circleSel === c) { if (typeof closeInspect === 'function') closeInspect(); G.circleSel = null; }
}
function makeCircle(x, y, charge = 0, why = '') {
  if (!isPath(x, y) || y === 0 || circleAt(x, y) || G.circles.length >= (G.mode === 'ura' ? URA_CIRCLE_MAX : CIRCLE.max)) return null;   // 裏ストーリーは同時に3つまで
  const c = { x, y, charge, phase: Math.random() * 6 };
  G.circles.push(c);
  fx({ kind: 'aura', x, y, life: 0.8, c: '#c040ff' });
  burst(x, y, ['#c040ff', '#ff3060', '#ffffff'], 10);
  Sound.play('circle');
  maouSay('circle', 0.6);
  msg(`床に魔法陣が刻まれた！${why}（周りの魔分を吸って貯まる・上限なし。30以上で悪魔召喚、100以上で勇者が踏むと大爆発）`);
  return c;
}
window.__core = { makeCircle: (...a) => makeCircle(...a), hellGate: (...a) => hellGate(...a), summonFromCircle: (...a) => summonFromCircle(...a), detonateCircle: (...a) => detonateCircle(...a), releaseMana: (...a) => releaseMana(...a), circleAt: (...a) => circleAt(...a), spawnParty: (...a) => spawnParty(...a), DM, MONSTERS, CARDS, backfill: (...a) => backfill(...a), payInterest: () => payInterest(), maouTap: () => maouTap(), confuseHero: h => confuseHero(h), heroAtkMul: h => heroAtkMul(h), drawCards: (...a) => drawCards(...a), bfsFind: (...a) => bfsFind(...a), shoreCell: (...a) => shoreCell(...a), mediumOf: (...a) => mediumOf(...a) };
// 壁越しの攻撃は禁止：通路（と水路）を伝って r 歩以内に届くマスだけ攻撃できる
function openReach(x, y, r) {
  const seen = new Map([[key(x, y), 0]]), q = [{ x, y, d: 0 }];
  for (let i = 0; i < q.length; i++) { const c = q[i]; if (c.d >= r) continue;
    for (const [dx, dy] of DIRS) { const nx = c.x + dx, ny = c.y + dy, k = key(nx, ny); if (seen.has(k) || !inB(nx, ny) || tile(nx, ny).t !== 'path') continue; seen.set(k, c.d + 1); q.push({ x: nx, y: ny, d: c.d + 1 }); } }
  return seen;
}
// 斜め攻撃は禁止：上下左右の一直線上で、間に壁がない相手だけを狙える
function straightOK(a, b, r) {
  if (a.x !== b.x && a.y !== b.y) return false;
  const d = manhattan(a, b); if (d > r) return false;
  const sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y);
  for (let i = 1; i < d; i++) if (!isPath(a.x + sx * i, a.y + sy * i)) return false;
  return true;
}
const canReach = (a, b, r) => straightOK(a, b, r);
function heroesNear(x, y, r) { return allHeroes().filter(h => Math.hypot(h.x - x, h.y - y) <= r); }
// ヘルズゲート：闇の超爆発。周囲3マスの勇者に特大ダメージ＋呪い（攻撃・防御ダウン）
function hellGate(c, power = 1) {
  const dmg = (CIRCLE.gateBase + CIRCLE.gatePerLv * G.levels.mana) * power;
  viewer('circle', 2, 3);
  // 闇の波動が魔法陣のマスから通路を伝って1マスずつ広がる（壁の向こうには届かない）
  const once = onceSet(); let n = 0;
  const cells = pathWave(c, GATE_WAVE(power), 'dark', cell => {
    for (const h of heroesOn(cell)) if (once(h)) { hurtHero(h, dmg * casterMul(h, 1.3)); giveStatus(h, 'curse', CIRCLE.curse); n++; }
  }, { sound: 'magic' });
  const maxD = cells.reduce((a, q) => Math.max(a, q.d), 0);
  burst(c.x, c.y, ['#c040ff', '#200030', '#ff3060', '#000000', '#ffffff'], 14, true);
  shake(5, 0.4);
  Sound.play('hellgate');
  maouSay('gate'); dmMood('hype', 2); scoopEvent('gate', c.x, c.y, 'ヘルズゲート炸裂');
  c.charge = 0; consumeCircle(c);
  msg(`ヘルズゲート発動！ 闇の波動が通路を伝って広がっていく…（魔法陣は役目を終えて消えた）`);
  delay(maxD * WAVE_STEP + 0.1, () => msg(`ヘルズゲート：${n}人の勇者に${Math.round(dmg)}ダメージ＋呪い！`));
}
// 悪魔召喚：蓄積した魔分をすべて使い、ランク（30／80／150／300／500〜）に応じた悪魔を呼ぶ
const circleRankIdx = c => { let r = -1; CIRCLE_RANKS.forEach((R, i) => { if (c.charge >= R.need) r = i; }); return r; };
const circleRank = c => CIRCLE_RANKS[circleRankIdx(c)] || null;
const nextRank = c => CIRCLE_RANKS[circleRankIdx(c) + 1] || null;
function summonPrediction(c) {
  const ri = Math.max(0, c ? circleRankIdx(c) : 0), lv = G.levels.mana;
  const base = Math.min(9, Math.max(CIRCLE_RANKS[ri].idx, lv + ri));   // 進化が進んでいれば、その種族Lv以上が呼ばれる
  return { main: EVO.mana.tree[base], rare: EVO.mana.tree[Math.min(9, base + 1)], rank: CIRCLE_RANKS[ri] };
}
function summonFromCircle(c) {
  if (!(c.charge > 0) && !((G.levels.mana | 0) >= 1)) { msg('魔法陣に魔分がたまっていないので、悪魔は呼べない。'); return false; }   // 突いた時の魔分で召喚（少なければインプ）
  const ri = circleRankIdx(c);
  const pr = summonPrediction(c), rare = Math.random() < CIRCLE.rare;
  const kind = rare ? pr.rare : pr.main;
  if (!roomFor(kind)) { msg('魔分系の魔物が多すぎて、これ以上は呼び出せない…'); return false; }
  const m = spawnMonster(kind, c.x, c.y);
  m.hunger = 100; m.flash = 0.4;
  c.charge = 0; consumeCircle(c);   // 一度使うと消える
  fx({ kind: 'pillar', x: c.x, y: c.y, life: 1.6 });
  burst(c.x, c.y, ['#c040ff', '#ff3060', '#ffffff'], 20, true);
  shake(6, 0.4);
  Sound.play('summon');
  msg(`悪魔召喚【${pr.rank.name}】！ 魔法陣から「${MONSTERS[kind].name}」が現れた！${rare ? '（レア悪魔！）' : ''}`);
  if (ri >= 3) { pipEvent('demon', c.x, c.y, `${pr.rank.name}召喚！`, m); dmMood('hype', 4); shake(10, 0.6); }   // グレーターデーモン級以上
  return true;
}
function detonateCircle(c) {
  if (c.charge < CIRCLE.detonateMin) { msg(`起爆には魔分${CIRCLE.detonateMin}以上が必要です。`); return false; }
  if (!heroesNear(c.x, c.y, CIRCLE.gateRange).length) { msg('近くに勇者がいないので起爆できません。'); return false; }
  const others = G.mods.chain ? G.circles.filter(o => o !== c && o.charge >= CIRCLE.detonateMin && Math.abs(o.x - c.x) + Math.abs(o.y - c.y) <= 8) : [];
  hellGate(c, Math.min(5, c.charge / 100));
  for (const o of others) if (G.circles.includes(o)) { hellGate(o, Math.min(5, o.charge / 100)); msg('連鎖爆発！ 近くの魔法陣も誘爆した！'); }
  return true;
}

// 掘ったら何が生まれるかの予測（調査ツールチップ用。掘った時と同じ規則）
function spawnPrediction(t) {
  if (t.t !== 'soil') return null;
  if (t.src) return { kind: null, note: '水源が開いて魔水が湧き出す' };
  const nb = ptsBonus(t.np), mb = ptsBonus(t.mp);
  const lvTxt = (g, k) => `Lv${EVO[g].tree.indexOf(k) + 1}`;
  const bon = () => '';   // 濃度ボーナスはなくなった（どれだけ濃くてもLv1。強化・進化したLvから生まれる）
  if (t.wet) {
    if (t.mana > 0 && t.mp > t.np) { const k = evoSpecies('turtle', mb); return { kind: k, note: `水気＋魔分寄り → 水棲ガメ系${lvTxt('turtle', k)}${bon(mb)}` }; }
    if (t.mana > 0) { const k = evoSpecies('aqua', 1 + mb); return { kind: k, note: `水気＋魔分（養分が多い）→ 水棲系${lvTxt('aqua', k)}${bon(mb)}` }; }
    if (t.nut === 1) return { kind: 'mizugoke', note: '水気＋養分Lv1' };
    if (t.nut === 2) return { kind: 'tadpole', note: '水気＋養分Lv2' };
    const k = evoSpecies('aqua', nb); return { kind: k, note: `水棲系${lvTxt('aqua', k)}${bon(nb)}` };
  }
  if (t.mana > 0 && t.mp > t.np) {
    const k = honkeManaKind(t.mp), g = k && MONSTERS[k].group;
    return k ? { kind: k, note: `魔分${Math.round(t.mp)} → ${EVO[g].name}${lvTxt(g, k)}（エレメント${HONKE.mana.elem}〜／リリス${HONKE.mana.lilith}〜／ドラゴン${HONKE.mana.dragon}〜）` } : { kind: null, note: `魔分${Math.round(t.mp)}：薄すぎて魔物は生まれない（エレメントは魔分${HONKE.mana.elem}以上）` };
  }
  if (t.nut === 3) { const k = evoSpecies('lizard', nb); return { kind: k, note: `養分Lv3 → トカゲ系${lvTxt('lizard', k)}${bon(nb)}` }; }
  if (t.nut === 2) { const k = evoSpecies('bug'); return { kind: k, note: `養分Lv2 → ムシ系${lvTxt('bug', k)}${taikaSpawn('bug') ? '（退化中）' : ''}` }; }
  if (t.nut === 1) { const k = evoSpecies('moss'); return { kind: k, note: `養分Lv1 → コケ系${lvTxt('moss', k)}${taikaSpawn('moss') ? '（退化中）' : ''}` }; }
  return { kind: null, note: 'ただの通路になる' };
}
// つつき進化：魔物をツルハシでつつくと変異する
function pokeMonster(m, fromWindow) {
  if (!(G.phase === 'play' || G.phase === 'prep') || (G.paused && !fromWindow)) return false;
  const mu = MUTATIONS[m.kind];
  if (isTerminal(m)) { msg(`${variantName(m)}は特殊変異の終着点。これ以上は進化できません。`); return false; }
  if (!mu) { msg('この魔物はこれ以上変異できません。'); return false; }
  if (m.poked && !['dragon', 'mana'].includes(MONSTERS[m.kind].group)) { msg(`${MONSTERS[m.kind].name}はすでに1度つついて進化させた個体です（ここから先は捕食・繁殖で進化）。`); return false; }   // つついて進化は1段階・1体1回まで
  const cost = pokeCost(mu);
  if (G.power < cost) { msg(`${MONSTERS[m.kind].name}を変異させるには掘パワーが${cost}必要です。`); return false; }
  G.power -= cost;
  const from = MONSTERS[m.kind].name;
  m.maxHp = 0; transformMonster(m, mu.to[rnd(mu.to.length)], { poke: true }); m.hp = m.maxHp; m.hunger = 100; m.breed = 0; m.poked = true;
  G.stats.born++;
  m.flash = 0.2;
  fx({ kind: 'pick', x: m.x, y: m.y, life: 0.22 });
  fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#ffe060' });
  burst(m.x, m.y, ['#ffe060', '#ffffff', '#ff80ff'], 14);
  Sound.play('mutate'); setTimeout(() => Sound.play('evolve'), 250); shake(4, 0.3); hitstop(0.12);
  msg(`${from}をつついたら${MONSTERS[m.kind].name}に変異した！（掘パワー-${cost}）`);
  maouSay('mutate');
  return true;
}
// 間引き（空振り）：通路で空振りすると近くの魔物が驚いて向きを変える
// 誘導ツルハシ：通路をタップすると、周り4マスの魔物がそこへ集まってくる（コケ・エレメントは自分のルールで動くので来ない）
const LURE = { range: 4, time: 8 };
function lureTap(c) {
  if (!(G.phase === 'play' || G.phase === 'prep') || G.paused || !(G.lureLv > 0)) return;
  if (!isPath(c.x, c.y) || c.y < 1) { msg('誘導できるのは掘った通路だけです。'); return; }
  let n = 0;
  for (const m of G.monsters) {
    const S = MONSTERS[m.kind];
    if (m.dead || S.mossLike || S.group === 'element' || S.horiz || m.pupa > 0 || manhattan(m, c) > LURE.range) continue;
    m.lure = { x: c.x, y: c.y, until: G.stageTime + LURE.time }; m.hop = 0.3; n++;
  }
  fx({ kind: 'aura', x: c.x, y: c.y, life: 0.9, c: '#ffd060' }); fx({ kind: 'pick', x: c.x, y: c.y, life: 0.22 }); Sound.play('pikon');
  msg(n ? `誘導ツルハシ：魔物${n}体を呼び寄せた！` : '誘導ツルハシ：近く（4マス以内）に呼べる魔物がいない（コケ・エレメントは来ない）');
}
function whiff(x, y, fromWindow) {
  if (!(G.phase === 'play' || G.phase === 'prep') || (G.paused && !fromWindow)) return;
  if (!fromWindow && honkePokeBones(x, y)) return;          // 勇者の骨をつつく → スケルトン
  // 何もない所を掘っても（空振り）掘パワーは減らない
  fx({ kind: 'pick', x, y, life: 0.22 });
  Sound.play('whiff');
  let n = 0;
  for (const m of G.monsters) {
    if (m.dead || manhattan(m, { x, y }) > 2) continue;
    // びっくりするだけ：その場でピョンと跳ねて一瞬固まる（逃げない・ワープしない）。誘導は特殊なツルハシの役目
    m.startle = 0.6; m.hop = 0.35; m.shakeUntil = performance.now() + 220; m.moveT = Math.max(m.moveT || 0, 0.6);
    fx({ kind: 'scare', x: m.x, y: m.y, life: 0.6 });
    n++;
  }
  msg(n ? `空振りで魔物を${n}体びっくりさせた！` : '空振り！');
}

// ----- トラップ -----
function placeTrap(x, y, type) {
  if (!(G.phase === 'play' || G.phase === 'prep') || G.paused) return;
  if (!isPath(x, y) || same({ x, y }, ENTRANCE) || (G.maou.placed && same({ x, y }, G.maou))) { msg('罠は掘った通路にだけ置けます（入り口・玉座を除く）。'); return; }
  const t = tile(x, y);
  if (t.trap) { msg('そこにはもう罠があります。'); return; }
  const cost = type === 'mimic' ? MIMIC_COST : SWAMP_COST;
  if (G.stock[type] > 0) G.stock[type]--;
  else if (G.power >= cost) G.power -= cost;
  else { msg(`掘パワーが足りません（${cost}必要）。`); return; }
  t.trap = type;
  Sound.play('trap');
  burst(x, y, type === 'mimic' ? [PAL.chest.y, PAL.chest.w] : [PAL.swamp1.b, PAL.swamp1.c], 8);
  msg(type === 'mimic' ? '偽の宝箱を置いた。欲深い勇者が寄ってくるはず…' : '魔界の泥沼を作った。勇者の足が鈍る！');
}

// ----- 魔水（重力つきセルオートマトン） -----
// 各マスの水量 wq(0〜10)。①真下へ落ちる ②斜め下へ流れ落ちる ③左右と水量をならす、の順で動かす
const canHoldWater = (x, y) => isPath(x, y) && y > 0;          // 入り口には水を入れない
// 水圧のつり合い：上下2マスの合計水量のうち、下のマスが安定して持つ量（深いほど少しずつ押し込まれる）
const WATER_COMP = 1.0;
function stableBelow(total) {
  if (total <= WATER_CAP) return total;
  if (total < 2 * WATER_CAP + WATER_COMP) return (WATER_CAP * WATER_CAP + total * WATER_COMP) / (WATER_CAP + WATER_COMP);
  return (total + WATER_COMP) / 2;
}
const WET_DRY_T = 5;   // 水が引いてから土が乾くまで／残り水が蒸発するまで（秒）
const WET_SOIL = 2.5;  // 壁をぬらすのに必要な水の量（満タン10のうち）。これ未満は「ちょっとだけの水」
function waterStep() {
  const wq = G.wq, fall = G.fall;
  for (let y = 0; y < H; y++) fall[y].fill(0);
  const rise = G.rise || (G.rise = grid0());           // 水圧で押し上がった印（演出用・時間で薄れる）
  for (let y = 0; y < H; y++) { const r = rise[y]; for (let x = 0; x < W; x++) if (r[x] > 0) r[x] = Math.max(0, r[x] - WATER_INTERVAL); }
  // 水源から湧き出す
  for (const s of G.springs) {
    if (s.left <= 0 || !canHoldWater(s.x, s.y)) continue;
    const add = Math.min(SPRING_RATE, s.left, WATER_OVER - wq[s.y][s.x]);   // 湧き水は水圧ぶんまで押し込める
    if (add > 0) { wq[s.y][s.x] += add; s.left -= add; }
    if (s.left <= 0) msg('水源が枯れた。');
  }
  const flip = Math.random() < 0.5;
  for (let y = H - 2; y >= 1; y--) {
    for (let i = 1; i < W - 1; i++) {
      const x = flip ? i : W - 1 - i;
      let a = wq[y][x];
      if (a <= 0.001) { wq[y][x] = 0; continue; }
      // ① 真下へ（自分が満タン以上＝上から押されている時は、下を水圧ぶんまで押し込める）
      const capBelow = Math.min(WATER_OVER, stableBelow(a + wq[y + 1][x]));
      if (canHoldWater(x, y + 1) && wq[y + 1][x] < capBelow - 0.001) {
        const f = Math.min(a, capBelow - wq[y + 1][x]);
        wq[y][x] -= f; wq[y + 1][x] += f; a -= f;
        if (f > 0.05) {
          fall[y][x] = 1;
          // 底にぶつかったら水しぶき
          const by = y + 1;
          if ((!canHoldWater(x, by + 1) || wq[by + 1][x] >= WATER_CAP - 0.1) && Math.random() < 0.15) splash(x, by);
        }
        if (a <= 0.001) continue;
      }
      // ② 斜め下へ（横のマスも開いている時だけ。角をすり抜けない）
      const diag = [-1, 1].filter(d => canHoldWater(x + d, y) && canHoldWater(x + d, y + 1) && wq[y + 1][x + d] < WATER_CAP);
      if (diag.length) {
        const d = diag[rnd(diag.length)];
        const f = Math.min(a / 2, WATER_CAP - wq[y + 1][x + d]);
        wq[y][x] -= f; wq[y + 1][x + d] += f; a -= f;
        if (f > 0.05) fall[y][x] = 1;
        continue;
      }
      // ③ 下が全部ふさがっている時だけ左右とならす（水圧ぶんも左右へ伝わる）
      for (const d of [-1, 1]) {
        if (!canHoldWater(x + d, y)) continue;
        const b = wq[y][x + d];
        if (b < a) { const f = (a - b) / 3; wq[y][x] -= f; wq[y][x + d] += f; a -= f; }
      }
      // ④ 水圧：満タンを超えていて左右に逃げ場がなければ、超えた分を真上の通路へ押し上げる（連通管・U字通路・水没）
      if (a > WATER_CAP && canHoldWater(x, y - 1) && wq[y - 1][x] < WATER_OVER) {
        const sideFree = [-1, 1].some(d => canHoldWater(x + d, y) && wq[y][x + d] < WATER_CAP - 0.05);
        const keep = stableBelow(a + wq[y - 1][x]);          // このマスが持つべき量を超えた分だけ上へ
        if (!sideFree && a > keep + 0.001) {
          const f = Math.min(a - keep, WATER_OVER - wq[y - 1][x]);
          wq[y][x] -= f; wq[y - 1][x] += f; a -= f;
          if (f > 0.05) { rise[y - 1][x] = 1.2; if (wq[y - 1][x] < WATER_CAP && Math.random() < 0.08) bubbleUp(x, y - 1); }
        }
      }
    }
  }
  // 蓮（ハス）：水面に養分が溜まると咲く ／ 水に溶けた魔分が周りの土にしみ込む
  let bloomed = false;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const k = key(x, y);
    if (wq[y][x] < WET_LEVEL) { if (G.lotus.has(k)) { const nb = DIRS.map(([dx, dy]) => ({ x: x + dx, y: y + dy })).find(p => inB(p.x, p.y) && p.y > 0 && isPath(p.x, p.y) && wq[p.y][p.x] >= WET_LEVEL && !G.lotus.has(key(p.x, p.y))); if (nb && typeof lotusMove === 'function') lotusMove(k, key(nb.x, nb.y)); else G.lotus.delete(k); } continue; }   // 水が引いたら、となりの水へ流される
    G.wn[y][x] *= 0.9995;
    const surface = wq[y - 1][x] < WET_LEVEL;
    // 蓮の誕生・成長は lotusTick（養分マスに接した水で5秒→つぼみ、漂いながら養分を吸って育つ）
    if (G.wm[y][x] >= 1) {
      const soils = soilAround(x, y, false).filter(t => !t.src && t.mana < 3);
      if (soils.length) { soils[rnd(soils.length)].mana++; G.wm[y][x] -= 1; }
    }
  }
  if (bloomed && !G.lotusSaid) { G.lotusSaid = true; maouSay('lotus'); }
  // 水たまり・滝に隣接する土は水気を含む
  const now = G.stageTime || 0;
  // 水気が届くのは、水に直接触れている壁だけ（1マス先まで）：
  //  ・下の壁と左右の壁は、ある程度の水（WET_SOIL以上）が溜まっている時だけ ／ 上の壁は水が天井まで満タンの時だけ
  //  ・落ちる水（滝）は壁をぬらさない ／ うっすら残っただけの水では壁はぬれない
  const wetAt = (x, y) => { if (!inB(x, y)) return; const t = G.map[y][x]; if (t.t === 'soil' && !t.src) { t.wet = true; t.wetAt = now; } };
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const q = wq[y][x];
    // 落ちていく水（滝）は壁をぬらさない（通り過ぎるだけ）
    if (q < WET_SOIL) continue;
    wetAt(x, y + 1); wetAt(x - 1, y); wetAt(x + 1, y);
    if (q >= WATER_CAP * 0.95) wetAt(x, y - 1);
  }
  // ちょっとだけの水（雨のしずく・流れ去った残り水）は、5秒たつと蒸発して消える
  const ws = G.wsmall || (G.wsmall = grid0());
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const q = wq[y][x];
    if (q > 0 && q < WET_SOIL && !fall[y][x]) { ws[y][x] += WATER_INTERVAL; if (ws[y][x] >= WET_DRY_T) { wq[y][x] = 0; ws[y][x] = 0; } }
    else ws[y][x] = 0;
  }
  // 水たまりがなくなった土は、5秒たつと乾いて普通の土に戻る（水気が残って生態系が作れなくなるのを防ぐ）
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const t = G.map[y][x]; if (!t.wet || t.t !== 'soil') continue;
    if (t.wetAt === undefined) t.wetAt = now;
    if (now - t.wetAt > WET_DRY_T) { t.wet = false; t.cond = 0; }
  }
}
// 水圧で水がせり上がる時の泡（気泡パーティクル）
function bubbleUp(x, y) {
  for (let i = 0; i < 3; i++) addParticle({ x: x * CS + 6 + Math.random() * 20, y: y * CS + CS - 4, vx: (Math.random() - 0.5) * 20, vy: -40 - Math.random() * 50, life: 0.5 + Math.random() * 0.3, size: 2, color: i % 2 ? '#ffffff' : '#c8f0ff' });
  if (dmCool('bubble', 1.2)) Sound.play('pochan');
}
function splash(x, y) {
  const cx = x * CS + CS / 2, cy = y * CS + 6;
  for (let i = 0; i < 5; i++) {
    addParticle({ x: cx + (Math.random() - 0.5) * 16, y: cy, vx: (Math.random() - 0.5) * 120, vy: -60 - Math.random() * 90,
                     life: 0.4 + Math.random() * 0.2, size: 2, color: Math.random() < 0.6 ? '#ffffff' : '#a0e0ff' });
  }
  if (G.splashT <= 0) { Sound.play(Math.random() < 0.5 ? 'zaza' : 'chapun'); G.splashT = 0.9; }
}

// ----- 行き止まりの記憶 -----
function clearDeadAround(x, y) {
  // 掘り直された場所の周りは、勇者の地図（記憶）から消える
  for (const [dx, dy] of DIRS) G.knowledge.deadEnds.delete(key(x + dx, y + dy));
  const q = [];
  for (const [dx, dy] of DIRS) { const k = key(x + dx, y + dy); if (G.deadEnds.has(k)) { G.deadEnds.delete(k); q.push({ x: x + dx, y: y + dy }); } }
  while (q.length) {
    const c = q.pop();
    for (const [dx, dy] of DIRS) { const k = key(c.x + dx, c.y + dy); if (G.deadEnds.has(k)) { G.deadEnds.delete(k); q.push({ x: c.x + dx, y: c.y + dy }); } }
  }
}

// =====================================================================
//  勇者パーティ
// =====================================================================
function allHeroes() { const r = []; for (const p of G.parties) for (const h of p.members) if (h.entered && h.hp > 0) r.push(h); return r; }

function genEndlessParty(n) {
  const size = Math.min(2 + Math.floor((n - 1) / 2), 6);
  const lead = n >= 6 && Math.random() < 0.4 ? 'hero' : (Math.random() < 0.5 ? 'warrior' : 'thief');
  const party = [lead];
  if (size >= 3) party.push('priest');
  while (party.length < size) party.splice(1, 0, ['mage', 'warrior', 'thief', 'priest'][rnd(4)]);
  // 回復役は最後尾へ
  party.sort((a, b) => (a === 'priest') - (b === 'priest'));
  if (party[0] !== lead) { party.splice(party.indexOf(lead), 1); party.unshift(lead); }
  return party;
}
let nameIdx = rnd(HERO_NAMES.length);
// 章ごとの勇者の強さ（HERO_BAL）。かんたんでは強くなる分を3割だけ
function heroBalOf(e, ci, diff) { const m = (HERO_BAL[e] && HERO_BAL[e][ci]) || 1; return diff === 'easy' && m > 1 ? 1 + (m - 1) * 0.3 : m; }
function heroBal() { return G.mode === 'story' && !G.event ? heroBalOf(EDITION, chapterOf(G.stageIdx), G.diff) : 1; }
function makeHero(type, rank, pname, p) {
  const S = HERO_TYPES[type];
  const scale = (G.mode === 'endless' ? 1 + 0.12 * (G.wave - 1) : 1 + 0.06 * Math.max(0, chapterOf(G.stageIdx))) * Math.pow(1.5, rank);
  const bal = heroBal(), eHp = G.mode === 'story' ? ED().hpMul * bal * (G.event ? G.event.hpMul : 1) : 1, eAtk = G.mode === 'story' ? ED().atkMul * bal * (G.event ? G.event.atkMul : 1) : 1;   // 編ごとの勇者の強さ   // 章が進むほど少しずつ強い   // 生還者はランクごとに1.5倍
  const w = G.wmod || {};
  if (G.mods.elite && G.mode === 'endless') rank = Math.min(2, rank + 1);            // 究極覚醒の代償：勇者もエリート化
  const bp = S.boss ? progress01() : 0, bHp = S.boss ? BOSS_HP[0] + (BOSS_HP[1] - BOSS_HP[0]) * bp : 1, bAtk = S.boss ? BOSS_ATK[0] + (BOSS_ATK[1] - BOSS_ATK[0]) * bp : 1;
  const hp = Math.round(S.hp * HERO_HP_MUL * scale * eHp * DIFF().heroHp * (w.heroHp || 1) * bHp);   // 勇者の耐久力×1.3
  const pd = S.persona ? HERO_DATA[S.persona - 1] : null;
  pname = pname || (pd ? pd.pname : S.legend ? S.pname : HERO_NAMES[nameIdx++ % HERO_NAMES.length]);
  return heroTraits({ type, ...S, persona: pd ? pd.no : 0, boss: !!S.boss, bossCd: 4, atkInt: S.atkInt / HERO_PACE, moveInt: S.moveInt / (w.heroSpeed || 1), mp: S.role === 'healer' ? (w.priestMp1 ? 1 : PRIEST_MP) : 0,
           rank, pname, name: S.streamer || S.listener ? RANK_TITLES[type][rank] : pd || S.legend ? `${RANK_TITLES[type][rank]}・${pname}` : `${RANK_TITLES[type][rank]}${pname}`, hp, maxHp: hp, atk: S.atk * scale * eAtk * DIFF().heroAtk * (w.heroAtk || 1) * (w.doubleEdge ? 1.5 : 1) * bAtk, st: { burn: 0, sleep: 0, slow: 0, curse: 0 },
           x: ENTRANCE.x, y: ENTRANCE.y, atkT: 0.3, healT: 1, stun: 0, bubble: null, face: 1, phase: Math.random(), party: p, flip: false });
}
// ----- 勇者82名の選び方 -----
// 要求されたジョブ型（ステージ表の warrior / mage など）に合う勇者を、進行度に応じた強さ（tier）の中から選ぶ
const REQ_ARCH = { warrior: ['warrior', 'fighter', 'merchant', 'hunter', 'dancer'], thief: ['thief', 'dancer', 'hunter'], mage: ['mage'], priest: ['priest', 'bard'],
                   hero: ['hero', 'buddy', 'fighter'], knight: ['knight', 'warrior'], archmage: ['mage'], paladin: ['knight'], sage: ['priest', 'mage'], buddy: ['buddy', 'fighter', 'warrior'] };
function progress01() { return G.mode === 'story' ? (STAGES.length > 1 ? G.stageIdx / (STAGES.length - 1) : 1) : Math.min(1, (G.wave - 1) / 20); }   // イベント（1ステージだけ）は最終ステージ扱い（以前は0除算でボスのHPが壊れていた）
function pickPersona(req) {
  if (HERO_TYPES[req] && HERO_TYPES[req].persona) return req;
  // ストーリーは編ごとの強さの段階（第一編 1〜2／第二編 2〜3／第三編 3〜4）、エンドレスは従来どおり1〜4
  const E = ED(), story = G.mode === 'story';
  const maxTier = story ? E.tierLo + Math.min(E.tierHi - E.tierLo, Math.floor(progress01() * (E.tierHi - E.tierLo + 1))) : 1 + Math.min(3, Math.floor(progress01() * 4));
  const minTier = story ? Math.max(1, E.tierLo - 1) : 1;
  const used = G.usedPersona || (G.usedPersona = new Set());
  const arches = REQ_ARCH[req] || [req];
  const fits = d => !d.boss && arches.includes(d.arch) && d.tier <= maxTier && d.tier >= minTier;
  let pool = HERO_DATA.filter(d => fits(d) && !used.has(d.no));
  if (!pool.length) pool = HERO_DATA.filter(fits);
  if (!pool.length) {   // その段階にまだ該当ジョブがいない時は、該当ジョブの中で一番弱い段階の勇者
    const any = HERO_DATA.filter(d => !d.boss && arches.includes(d.arch));
    if (!any.length) return req;
    const minT = Math.min(...any.map(d => d.tier));
    pool = any.filter(d => d.tier === minT);
  }
  // 新しい（強い）段階の勇者ほど出やすい
  const w = pool.map(d => 1 + (d.tier === maxTier ? 2 : 0)), tot = w.reduce((a, b) => a + b, 0);
  let r = Math.random() * tot, i = 0; while ((r -= w[i]) > 0) i++;
  const d = pool[Math.min(i, pool.length - 1)];
  used.add(d.no);
  return personaId(d.no);
}
// ボス勇者：章（またはエンドレスの節目）ごとに 41〜54 / 55〜68 / 69〜82 から1人
function pickBoss() {
  const pr = progress01();
  let lo = pr < 0.34 ? 41 : pr < 0.67 ? 55 : 69, hi = lo + 13;
  if (G.mode === 'story') {
    const st = STAGES[G.stageIdx];
    if (st && st.legend && HERO_TYPES[st.legend]) return st.legend;                // 第二編・第三編の終盤：伝説の勇者
    if (EDITION === 0 && G.stageIdx === STAGES.length - 1) return personaId(82);   // 第一編の最終ステージは真・伝説の勇者
    [lo, hi] = ED().boss;                                                            // 編ごとのボスの顔ぶれ
  }
  const usedB = G.usedBoss || (G.usedBoss = new Set());
  let pool = HERO_DATA.filter(d => d.boss && d.no >= lo && d.no <= hi && !usedB.has(d.no) && d.no !== 82);
  if (!pool.length) pool = HERO_DATA.filter(d => d.boss && !usedB.has(d.no) && d.no !== 82);
  if (!pool.length) pool = HERO_DATA.filter(d => d.boss);
  const d = pool[rnd(pool.length)]; usedB.add(d.no);
  return personaId(d.no);
}
function spawnParty(types, withBoss) {
  const p = { id: ++G.pid, members: [], visited: new Set([key(ENTRANCE.x, ENTRANCE.y)]), spawnedAt: G.stageTime, retreating: false };
  types = types.slice();
  const extra = G.mode === 'story' && ED().stream ? 0 : DIFF().extra + (G.mode === 'story' ? (chapterOf(G.stageIdx) >= 4 ? 1 : 0) + ED().party : 0);   // 第四編は提供キャラ＋リスナーのみ   // 破壊神モード・第5章以降・後の編ほど人数が多い
  for (let i = 0; i < extra; i++) types.splice(1, 0, Math.random() < 0.5 ? 'warrior' : 'thief');
  types = types.map(pickPersona);
  const cj = counterJob(); if (cj) types.push(cj);           // 特殊種・新魔物への対策ジョブが加わる
  if (withBoss) types.unshift(pickBoss());
  for (const type of types) { p.members.push(makeHero(type, 0, null, p)); dexUnlock(type); }
  addListeners(p);                                           // 第四編：配信者勇者に登録者数に応じたリスナーが随伴
  for (const h of p.members) if (h.aura) (G.legendAura ||= []).push(h);   // 範囲オーラを持つ伝説の勇者
  // 前回生還した勇者がレベルアップして合流
  const vets = G.pendingVets.splice(0, 3);                  // 1パーティに合流するのは3人まで
  for (const v of vets) { const h = makeHero(v.type, v.rank, v.pname, p); h.esc = v.esc || v.rank; p.members.splice(1, 0, h); }
  (G.roster ||= []).push(...p.members);
  // 個別の自律AI：入り口から1.5秒ずつ時間差で侵入する
  p.members.forEach((h, i) => {
    h.uid = ++G.hid; h.entered = false; h.enterT = i * HERO_ENTER_GAP; h.dir = [0, 1]; h.mode = 'explore';
    h.moveT = 0.3; h.sinceNew = 0; h.stuck = 0; h.haltT = 0; h.help = 0; h.helpCd = 0; h.chest = null; h.carrying = false; h.chargeN = 0; h.ignore = null;
  });
  if (!G.noMarch) surfDepart(p);                            // お城の門から出て、草原を歩いて入り口へ
  p.hadMelee = p.members.some(h => h.role === 'melee');
  if (!G.parties.length) { G.rally = null; G.foot.clear(); }   // 新しい侵入：前の隊の号令はリセット
  G.parties.push(p);
  Sound.play('enter');
  maouSay('enter');
  viewer('enter', 2);
  msg(`勇者パーティ（${p.members.map(h => h.name).join('・')}）がお城から出撃した！ もうすぐ入り口に着く${vets.length ? '（生還した勇者が強くなって戻ってきた！）' : ''}`);
}
function startRetreat(p, why) {
  if (p.retreating || p.members.some(h => h.carrying)) return;
  p.retreating = true;
  const ins = p.members.filter(h => h.entered);
  for (const h of p.members) { h.chest = null; h.enterT = 0; }
  viewer('retreat', 1, 5);
  if (ins[0]) { heroSay(ins[0], 'retreat', 0); for (const h of ins) setBubble(h, 'q'); msg(`${ins[0].name}たちは${why}、入り口へ逃げ帰ろうとしている！`); }
  maouSay('flee');
}
// 勇者1人ずつ生還する（地図＝袋小路・罠の知識を持ち帰る）
function escapeHero(h, p) {
  surfLeave(h, false);                                   // 階段を上って地上へ、お城へ歩いて帰る
  if (h.streamer) streamEscape(h, p);                    // 推しが帰るとリスナーも一緒に帰る
  if (h.type === 'listener' || h.lsKind) { h.escaped = true; p.members = p.members.filter(o => o !== h); return; }   // リスナーは強くなって戻ってこない
  if (p.noVet && p.noPathLeave) { h.escaped = true; p.members = p.members.filter(o => o !== h); msg(`${h.name}は魔王への道を見つけられず、あきらめて帰っていった（勝利扱い）`); return; }
  if (p.noVet) { h.escaped = true; p.members = p.members.filter(o => o !== h); msg(`${h.name}は時間切れで帰っていった（タイムリミット短縮：勝利扱い）`); return; }
  G.veterans.push({ type: h.type, rank: Math.min(2, h.rank + 1), pname: h.pname, esc: (h.esc || 0) + 1 });
  h.escaped = true;
  for (const k of G.deadEnds) G.knowledge.deadEnds.add(k);
  for (const k of G.bittenRound) G.knowledge.traps.add(k);
  G.stats.escaped++; G.roundEscaped = (G.roundEscaped || 0) + 1;
  p.members = p.members.filter(o => o !== h);
  Sound.play('escape');
  maouSay('escaped'); viewer('escape', 1, 4);
  msg(`${h.name}がダンジョンの地図を持って生還してしまった！ 次は強くなって戻ってくる…`);
}
function setBubble(h, kind, t = 1.0) { h.bubble = { kind, t }; }
function isSpecial(c) { return same(c, ENTRANCE) || (G.maou.placed && !G.maou.carried && same(c, G.maou)); }
function openCount(c) {
  let n = 0;
  for (const [dx, dy] of DIRS) if (isPath(c.x + dx, c.y + dy) && !G.deadEnds.has(key(c.x + dx, c.y + dy))) n++;
  return n;
}
function findMimic(L, sight = MIMIC_SIGHT) {
  let best = null, bd = Infinity;
  for (let y = Math.max(0, L.y - sight); y <= Math.min(H - 1, L.y + sight); y++) for (let x = Math.max(0, L.x - sight); x <= Math.min(W - 1, L.x + sight); x++) {
    if (tile(x, y).trap !== 'mimic' || Math.abs(x - L.x) + Math.abs(y - L.y) > sight) continue;
    if (G.knownTraps.has(key(x, y))) continue;             // 地図で知っている罠には引っかからない
    const d = bfsDist(L, { x, y }, sight * 2);
    if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}
// 仲間の足跡：最近ほかの仲間が通ったマスか
function footOther(h, x, y) {
  const f = G.foot.get(key(x, y));
  return f && f.id !== h.uid && G.stageTime - f.t < FOOT_TIME;
}
// 探索の一歩：ジョブごとの曲がり方の好み＋「まだ誰も通っていない道」を優先して分岐で散らばる
function exploreStep(h, p) {
  const [dx, dy] = h.dir;
  const F = [dx, dy], R = [-dy, dx], Lt = [dy, -dx], B = [-dx, -dy];
  let order;
  if (h.role === 'mage') order = h.hand === 'right' ? [F, R, Lt] : [F, Lt, R];          // まほうつかい：まっすぐな道が好き
  else if (h.type === 'thief') order = Math.random() < 0.3 ? [R, F, Lt].sort(() => Math.random() - 0.5) : [Lt, F, R];   // とうぞく：左手法＋気まぐれ
  else order = h.hand === 'right' ? [R, F, Lt] : [Lt, F, R];
  const onDead = G.deadEnds.has(key(h.x, h.y)) || (G.mods.confuse && Math.random() < 0.2);
  const open = d => { const k = key(h.x + d[0], h.y + d[1]); return isPath(h.x + d[0], h.y + d[1]) && (onDead || !G.deadEnds.has(k)) && !G.knownTraps.has(k); };
  const cand = order.filter(open);
  let d = null;
  if (cand.length) {
    // 未踏(+2) > 足跡なし(+1) > 仲間の足跡あり(0)。同点なら性格の順番
    let bs = -1, avoided = false;
    for (const c of cand) {
      const x = h.x + c[0], y = h.y + c[1];
      const fo = footOther(h, x, y);
      const s = (p.visited.has(key(x, y)) ? 0 : 2) + (fo ? 0 : 1);
      if (fo) avoided = true;
      if (s > bs) { bs = s; d = c; }
    }
    if (cand.length >= 2) {   // 分岐点：仲間の足跡を避けて別の道へ散らばる
      if (avoided && !footOther(h, h.x + d[0], h.y + d[1])) { heroSay(h, 'split', 14); viewer('split', 1, 14); }
      else heroSay(h, 'explore', 10);
    }
    if (!isSpecial(h) && openCount(h) <= 1) G.deadEnds.add(key(h.x, h.y));   // 引き返している一本道も袋小路として記憶
  } else {
    if (!isSpecial(h)) G.deadEnds.add(key(h.x, h.y));       // 行き止まり：記憶してUターン
    if (!isPath(h.x + B[0], h.y + B[1])) return null;
    d = B;
    setBubble(h, 'q'); Sound.play('puzzled');
    heroSay(h, 'dead', 6); viewer('lost', 1, 5);
  }
  h.dir = d;
  return { x: h.x + d[0], y: h.y + d[1] };
}
function stepTunnel(L) {
  const maou = G.maou;
  const n = bfsNext(L, maou);
  if (n) return n;
  const seen = new Set([key(L.x, L.y)]), q = [{ x: L.x, y: L.y }];
  let best = null, from = null;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    for (const [dx, dy] of DIRS) {
      const x = c.x + dx, y = c.y + dy;
      if (inB(x, y) && tile(x, y).t === 'soil' && (!best || manhattan({ x, y }, maou) < manhattan(best, maou))) { best = { x, y }; from = c; }
    }
    for (const n2 of pathNeighbors(c.x, c.y)) { const k = key(n2.x, n2.y); if (!seen.has(k)) { seen.add(k); q.push(n2); } }
  }
  if (!best) return null;
  if (same(from, L)) return null;   // 勇者は壁を掘らない
  return bfsNext(L, from);
}
const enteredHeroes = () => allHeroes();
// 連行中の勇者の出口までの道がふさがれている（落石・埋め戻しなど）：岩盤以外を掘りながら出口へ向かう
function carrierDigStep(h) {
  return null;   // 勇者は壁を壊さない：連行中でも、ふさがれた道は掘らない（通路が開くまで足止め）
  const prev = new Map([[key(h.x, h.y), null]]), q = [{ x: h.x, y: h.y }];
  for (let qi = 0; qi < q.length && qi < 2400; qi++) {
    const c = q[qi];
    if (same(c, ENTRANCE)) { let cur = c, pp = prev.get(key(cur.x, cur.y)); while (pp && !same(pp, h)) { cur = pp; pp = prev.get(key(cur.x, cur.y)); }
      const t = tile(cur.x, cur.y);
      if (t.t !== 'path') { G.map[cur.y][cur.x] = newTile('path'); burst(cur.x, cur.y, ['#a08060', '#806040', '#c0a080'], 6); Sound.play('clank'); }
      return { x: cur.x, y: cur.y }; }
    for (const [dx, dy] of DIRS) {
      const x = c.x + dx, y = c.y + dy, k = key(x, y);
      if (prev.has(k) || !inB(x, y) || (y === 0 && x !== ENTRANCE.x) || x <= 0 || x >= W - 1 || y >= H - 1) continue;
      const t = tile(x, y); if (t.t === 'magma') continue;
      prev.set(k, c); q.push({ x, y });
    }
  }
  return null;
}
function findCarrier() { for (const h of allHeroes()) if (h.carrying) return h; return null; }
// 魔王発見：全員に号令（！！＋ラッパ）→ 探索をやめて最短ルートで集結
function raiseRally(h) {
  G.rally = { by: h.uid, t: G.stageTime };
  if (G.mods.fear && !G.feared) {   // 恐怖の絶叫：全員3秒すくむ
    G.feared = true;
    for (const o of allHeroes()) { o.stun = Math.max(o.stun, 3); setBubble(o, 'q', 1.5); }
    maouSay('flee'); shake(8, 0.5); msg('魔王の恐怖の絶叫！ 勇者たちは3秒間すくみ上がった！');
  }
  if (G.mods.noRally) { setBubble(h, 'ex'); msg(`${h.name}が魔王を見つけた！ …が、仲間には伝わらなかった（絶望の迷宮）`); return; }
  setBubble(h, 'ex2', 1.6);
  for (const o of allHeroes()) if (o !== h) setBubble(o, 'ex', 1.0);
  Sound.play('trumpet');
  heroSay(h, 'rally', 0); viewer('rally', 3);
  msg(`${h.name}「魔王を見つけたぞ！！ みんな集まれ！」 勇者たちが一斉に集結を始めた！`);
}
function pickWard(h) {     // そうりょ：一番傷ついた仲間、いなければ一番近い仲間（回復役以外）を護衛する
  let best = null, bs = Infinity;
  for (const o of allHeroes()) {
    if (o === h || o.role === 'healer' || manhattan(o, h) > 14) continue;
    const s = (o.hp / o.maxHp < 0.9 ? o.hp / o.maxHp * 10 : 10) + manhattan(o, h) * 0.3;
    if (s < bs) { bs = s; best = o; }
  }
  return best;
}
function heroStep(h, p) {
  const maou = G.maou;
  if (h.carrying) return bfsNext(h, ENTRANCE) || carrierDigStep(h);   // 連行中：何があっても最短経路で出口へ（ふさがれていたら掘って進む）
  if (G.mode === 'ura' && !h.fleeing && !p.retreating) {    // 裏ストーリー：運び手の護衛／運び手が倒れたら全員で魔王の元へ
    const c = maou.carried ? findCarrier() : null;
    if (c && c !== h) { if (manhattan(h, c) <= 1) return 'wait'; const n = bfsNext(h, c); if (n) return n; }
    else if (!maou.carried && maou.placed && G.ura && G.ura.everCarried) { if (manhattan(h, maou) >= 1) { const n = bfsNext(h, maou); if (n) return n; } }
  }
  if (G.mode === 'ura') { const g = uraHeroGoal(h); if (g) return g; }   // 裏ストーリー：神の指揮棒（フラッグ・魔王連行）
  if (h.oshi && !h.fleeing) { const o = h.oshi; if (o.hp > 0 && o.entered) { if (manhattan(h, o) <= 1) return 'wait'; const n = bfsNext(h, o); if (n) return n; } }   // リスナー：推しについていく
  if (h.carrying || p.retreating || h.fleeing) return bfsNext(h, ENTRANCE);   // 連行中・撤退中・逃走中：最短経路で入り口へ
  // 運搬中の仲間がいる → 護衛モード（運び手のそばについていく）
  const carrier = maou.carried ? findCarrier() : null;
  if (carrier) {
    if (manhattan(h, carrier) <= 1) return 'wait';
    const n = bfsNext(h, carrier); if (n) return n;
  }
  if (maou.placed && !maou.carried) {
    if (!G.rally && manhattan(h, maou) <= 3 && bfsNext(h, maou)) raiseRally(h);
    if (G.rally && !G.mods.noRally) { const n = bfsNext(h, maou); if (n) return n; }
    if (G.mods.noRally && manhattan(h, maou) <= 3) { const n = bfsNext(h, maou); if (n) return n; }   // 絶望の迷宮：見つけた本人だけが向かう
  }
  // 救援要請：8マス以内で「助けて！」と叫ぶ仲間のもとへ駆けつける
  let sos = null;
  for (const o of allHeroes()) if (o !== h && o.help > 0 && manhattan(o, h) <= HELP_RANGE * (G.mods.helpHalf ? 0.5 : 1) && (!sos || manhattan(o, h) < manhattan(sos, h))) sos = o;
  if (sos) {
    if (manhattan(sos, h) <= 1) return 'wait';
    const n = bfsNext(h, sos);
    if (n) { if (h.rescuing !== sos) { h.rescuing = sos; setBubble(h, 'ex'); heroSay(h, 'rescue', 6); } return n; }
  } else h.rescuing = null;
  // 蓮刈り：水に咲いた蓮を刈り取って、魔物が賢くなるのを防ぐ
  if (typeof heroLotusGoal === 'function' && !G.rally) { const lg = heroLotusGoal(h); if (lg) return lg; }
  // 宝箱に引き寄せられる（とうぞくは遠くからでも嗅ぎつける）
  if (h.chest) {
    if (tile(h.chest.x, h.chest.y).trap === 'mimic') { const n = bfsNext(h, h.chest); if (n) return n; }
    h.chest = null;
  } else if (h.greedy) {
    const c = findMimic(h, h.type === 'thief' ? MIMIC_SIGHT * 2 : MIMIC_SIGHT);
    if (c) { h.chest = c; setBubble(h, 'ex'); Sound.play('alert'); msg(`${h.name}は宝箱に目がくらんだ！`); const n = bfsNext(h, c); if (n) return n; }
  }
  // ジョブの性格
  if (h.role === 'healer') {
    const w = pickWard(h);
    if (w) { if (manhattan(w, h) <= 1) return 'wait'; const n = bfsNext(h, w); if (n) return n; }
  } else if (h.role === 'melee' && h.type !== 'thief') {   // せんし系：近くの魔物に突撃
    let t = null, td = 5;
    for (const m of G.monsters) {
      if (m.dead || m === h.ignore || groupOf(m) === 'moss' && lvOf(m) < 3) continue;
      const d = manhattan(m, h);
      if (d <= CHARGE_RANGE && d < td) { td = d; t = m; }
    }
    if (t && td > 1) {
      if (h.chargeT !== t) { h.chargeT = t; h.chargeN = 0; }
      if (++h.chargeN > 10) h.ignore = t;                    // 追いつけない相手は諦める
      else { const n = bfsNext(h, t); if (n) return n; }
    }
  }
  if (h.mode === 'tunnel') h.mode = 'explore';              // 壁掘りは廃止：探索に戻る
  if (h.mode === 'bfs') {
    const n = bfsNext(h, maou);
    if (n) return n;
    h.mode = 'explore';                                      // 魔王への道がない：壁は掘らず、分岐点へ引き返して別の通路を探す
    if (!p.noPathSaid) { p.noPathSaid = true; setBubble(h, 'q'); msg(`${h.name}は魔王への道が見つからない！ 分岐点へ引き返して別の通路を探している…`); }
  }
  return exploreStep(h, p);
}
// 強敵にやられそうになったら「助けて！」
function checkHelp(h) {
  if (h.helpCd > 0 || h.hp > h.maxHp * HELP_HP) return;
  const strong = monstersNear(h.x, h.y, 1, m => lvOf(m) >= 2 || m.hp >= h.hp || m.atk >= h.atk)[0];
  if (!strong) return;
  h.help = HELP_TIME; h.helpCd = HELP_TIME * 2;
  setBubble(h, 'help', 1.8);
  Sound.play('help');
  heroSay(h, 'help', 0); viewer('help', 1, 6);
  msg(`${h.name}「助けて！」 近くの仲間が駆けつけてくる！`);
}
// 勇者は魔物をすり抜けられない：生きている魔物（手なずけた魔物は除く）がいるマスには入れない
function heroBlocked(x, y) { for (const m of G.monsters) if (!m.dead && !(m.tamed > 0) && m.x === x && m.y === y) return m; return null; }
// 魔王を運ぶ勇者の疲れ（2026-12-29）：魔物に囲まれて進めないまま勝負が長引くのを防ぐ
//  運び始めて30秒までは今まで通り。それを過ぎると体力が減り始め、時間がたつほど速く減る（休まず運び続けると、合計67秒ほどで力尽きる）
//  ふだんの連行は25秒前後で終わるので、強さのバランスはほとんど変わらない。裏世界（自分が勇者側）では疲れない
const CARRY_TIRE = { from: 30, rate: 0.005, add: 0.0012 };   // 減る割合（最大HPに対して・毎秒）＝ rate ＋ add×（30秒を過ぎてからの秒数）
function carryTire(h, dt) {
  h.carryT = (h.carryT || 0) + dt;
  const over = h.carryT - CARRY_TIRE.from; if (over <= 0 || h.hp <= 0) return;
  if (!h.tired) { h.tired = true; h.tireN = 0; h.tireA = 0; setBubble(h, 'q', 1.5); heroSay(h, 'tired', 0); viewer('carryTired', 2, 5); msg(`${h.name}は魔王が重くて疲れてきた！ 体力がだんだん減っていく…`, 'hl'); }
  const d = h.maxHp * (CARRY_TIRE.rate + CARRY_TIRE.add * over) * dt; h.hp -= d; h.tireA += d; h.tireN += dt;
  if (h.tireN >= 1) {   // 1秒ごとに、減った分の数字と汗
    G.pops.push({ x: (h.x + 0.5) * CS, y: h.y * CS + 6, vx: (Math.random() - 0.5) * 40, vy: -80, t: 0.8, text: '-' + Math.max(1, Math.round(h.tireA)), color: '#9fe8ff', big: false });
    burst(h.x, h.y, ['#9fe8ff', '#ffffff'], 3); h.tireN = 0; h.tireA = 0;
  }
}
function moveHero(h, p, dt) {
  if (!h.entered) {
    if (h.surf) { if (!surfStep(h, p, dt)) return; h.enterT = 0; }   // 地上を進軍中（階段を下りきったら入る）
    h.enterT -= dt;
    if (h.enterT <= 0) { h.entered = true; h.enterAt = G.stageTime; if ((h.persona || h.streamer) && !h.surfSaid) delay(0.2, () => heroEntrance(h)); else if (h === p.members[0]) delay(0.3, () => heroSay(h, 'enter', 0)); h.x = ENTRANCE.x; h.y = ENTRANCE.y; h.rx = undefined; h.moveT = 0.2; G.foot.set(key(h.x, h.y), { t: G.stageTime, id: h.uid }); }
    return;
  }
  if (h.help > 0) h.help -= dt;
  if (h.helpCd > 0) h.helpCd -= dt;
  checkHelp(h);
  // 粘り強いAI：HPが10%以下で、周り（4マス以内）に味方が1人もいない絶体絶命の時だけ逃げ出す
  if (!h.fleeing && !h.carrying && h.hp <= h.maxHp * FLEE_HP && !allHeroes().some(o => o !== h && manhattan(o, h) <= FLEE_ALONE)) {
    h.fleeing = true; setBubble(h, 'q', 1.5); heroSay(h, 'retreat', 0); viewer('retreat', 1, 5);
    msg(`${h.name}は絶体絶命と見て、入り口へ逃げ出した！`);
  } else if (h.fleeing && h.hp > h.maxHp * 0.4) h.fleeing = false;     // 回復したら戦線復帰
  if (h.carrying) { h.cast = null; h.camp = false; h.digging = null; h.crystalSet = null; if (G.mode !== 'ura') carryTire(h, dt); }   // 運び手は詠唱・休憩・壁掘り・設置をやめて運ぶことに専念
  if (h.stun > 0 || isAsleep(h)) { h.noMoveT = 0; return; }   // 気絶・睡眠中は動けない（他の仲間は待たない）
  if (h.cast) return;                                         // 詠唱中は動かない
  if (crystalSetStep(h, p, dt) || wallDigStep(h, dt)) return; // クリスタル設置中・壁掘り中
  // キャンプ（焚き火休憩）：30秒以上戦わずに歩き続け、HPが70%以下なら広い所で休む
  if (h.camp) {
    if (isWater(h.x, h.y)) { campDouse(h); return; }      // 上から魔水を流し込めば消火できる
    h.hp = Math.min(h.maxHp, h.hp + h.maxHp * CAMP.heal * dt * (G.mode === 'ura' && G.ura ? G.ura.mods.campMul || 1 : 1));
    if (h.hp >= h.maxHp * CAMP.end || monstersNear(h.x, h.y, 2).length || G.rally || G.maou.carried) endCamp(h);
    return;
  }
  if (!h.carrying && !h.fleeing && !p.retreating && !G.rally && !(h.campCd > G.stageTime) && !isWater(h.x, h.y) && h.hp <= h.maxHp * CAMP.hp && G.stageTime - Math.max(h.lastHit || 0, h.lastAtk || 0, h.enterAt || 0) >= CAMP.calm && openSpace(h.x, h.y)) {
    h.camp = true; h.campT = 0;
    dmPush(`【${h.name}】ふぅ、ここで少し休憩しよう…`, heroGold(h) ? DM_COLORS.heroB : DM_COLORS.heroA, 0, 'hero', true);
    msg(`${h.name}が焚き火を起こして休憩を始めた！ 回復される前に魔物を送り込もう。`);
    return;
  }
  if (tryTreasureDig(h, p) || tryWallDig(h, p)) return;   // 盗賊：お宝掘り／戦士・工兵：壁掘り                               // 戦士・工兵：行き止まりや迷った時は壁を掘る
  const retreat = (p.retreating || h.fleeing) && !h.carrying;
  const adj = monstersNear(h.x, h.y, 1).length > 0;
  let hold = false;
  if (!retreat) {
    const uraCarry = G.mode === 'ura' && h.carrying;          // 裏ストーリー：運び手は立ち止まらずに出口へ
    const carrierFar = G.mode === 'ura' && !h.carrying && G.maou.carried && (() => { const c = findCarrier(); return c && manhattan(c, h) > 3; })();   // 護衛：運び手から離れすぎたら戦うより合流を優先
    if (uraCarry || carrierFar) hold = false;
    else if (adj && (h.role === 'melee' || h.carrying)) hold = true;                  // 前衛は隣の魔物と立ち止まって戦う
    else if ((h.role === 'mage' || h.role === 'ranged') && !h.carrying && monstersNear(h.x, h.y, h.range || 2).some(m => canReach(h, m, h.range || 2))) hold = true;   // 魔法使いは射程内で足を止めて詠唱
  }
  h.haltT = hold ? h.haltT + dt : 0;
  if (hold && h.haltT < 20) return;                          // 20秒以上足止めされたら押し通る（魔物のマスには入れないので、ふさがれていれば戦い続ける）
  h.moveT -= dt;
  if (h.moveT > 0) return;
  let interval = h.moveInt / HERO_SPEED / DIFF().heroSpeed / HERO_PACE;
  if (G.slime[h.y][h.x] > 0) { giveStatus(h, 'slow', SLOW_TIME * G.mods.slime); viewer('slime', 1, 15); }
  if (G.mods.curseWater && isWater(h.x, h.y)) giveStatus(h, 'curse', 2);       // 呪いの魔水：攻撃力ダウン   // 金色の粘液を踏むと鈍足
  if (isSlowed(h)) interval *= SLOW_MULT;
  if (isFall(h.x, h.y)) interval *= FALL_SLOW * G.mods.fall;
  else if (isWater(h.x, h.y)) interval *= h.noWaterSlow ? (h.fz && h.fz.waterFast ? 0.7 : 1) : WATER_SLOW;   // 甲羅騎士・巫女と太陽コンボ：水場で減速しない
  if (tile(h.x, h.y).trap === 'swamp' && !h.float) { interval *= SWAMP_SLOW * (G.mods.swampDeep ? 1.5 : 1); if (G.mods.swampDeep) giveStatus(h, 'curse', 2); heroSay(h, 'swamp', 12); viewer('swamp', 1, 12); }
  if (h.carrying) interval *= G.mods.carry3 ? 3 : G.mods.maouFrail ? 1.5 : CARRY_SLOW;
  h.moveT = Math.min(interval, HERO_MAX_STEP);              // 減速ギミックが重なっても最低速度は保証

  let next = heroStep(h, p);
  // 蒸気の中・混乱中は方向感覚を失ってランダムに迷走する
  if ((inSteam(h.x, h.y) || isConfused(h)) && !h.carrying && Math.random() < 0.7) { const o = pathNeighbors(h.x, h.y).filter(n => n.y > 0); if (o.length) next = o[rnd(o.length)]; }
  if (next === 'wait') { h.stuck = 0; return; }
  if (!next) {   // スタック防止：向きを変えて最短経路モードへ
    if (++h.stuck >= 6) { h.dir = [h.dir[1], -h.dir[0]]; if (h.mode === 'explore') h.mode = 'bfs'; h.stuck = 0; next = heroStep(h, p); if (next === 'wait') return; }
  } else h.stuck = 0;
  if (next && !isPath(next.x, next.y)) next = null;
  if (next && next.x !== undefined && heroBlocked(next.x, next.y)) { h.blockedBy = heroBlocked(next.x, next.y); if (next.x !== h.x) h.face = next.x < h.x ? -1 : 1; next = null; }   // 魔物がいるマスは、倒すまで通れない（その場で戦う）
  if (next && next.x !== undefined && mountainAt(next.x, next.y)) { next = null; h.stuck = (h.stuck || 0) + 1; if (h.stuck >= 6 && h.mode === 'explore') h.mode = 'bfs'; }   // 大地母神ガイア：通れない
  if (next) {
    if (next.x !== h.x) h.face = next.x < h.x ? -1 : 1;
    h.dir = [Math.sign(next.x - h.x), Math.sign(next.y - h.y)];
    h.x = next.x; h.y = next.y;
    const k = key(h.x, h.y);
    G.foot.set(k, { t: G.stageTime, id: h.uid });
    if (!p.visited.has(k)) { p.visited.add(k); h.sinceNew = 0; }
    else if (++h.sinceNew > STALL_LIMIT && h.mode === 'explore') { h.mode = 'bfs'; msg(`${h.name}は地図を見直して、まっすぐ魔王を目指し始めた！`); }
    // 巨大な迷路で60秒迷ったら、勘で魔王の方向へ向かう
    if (h.mode === 'explore' && G.stageTime - p.spawnedAt > HUNCH_TIME) { h.mode = 'bfs'; setBubble(h, 'ex'); msg(`${h.name}は勘を頼りに、魔王のいる方向へ向かい始めた！`); }
  }
  const maou = G.maou;
  if (retreat && same(h, ENTRANCE)) { escapeHero(h, p); return; }
  if (h.carrying) {
    maou.x = h.x; maou.y = h.y;
    if (same(h, ENTRANCE)) { if (G.noMarch) lose(); else surfCarryOut(h, p); return; }
  } else if (!maou.carried && maou.placed && same(h, maou) && !p.retreating) {
    h.carrying = true; maou.carried = true; h.carryT = 0; h.tired = false; if (G.ura) G.ura.everCarried = true;
    setBubble(h, 'ex'); Sound.play('alert'); maouSay('carried');
    heroSay(h, 'carry', 0); viewer('gaba', 2); viewer('carry', 4 + rnd(3)); DM.pinchT = 1.2; dmMood('pinch', 8);   // ピンチの大弾幕
    pipEvent('carry', h.x, h.y, '魔王が連行された！', h);
    msg(`${h.name}が魔王を捕まえた！ 仲間が護衛しながら入り口へ連れ去ろうとしている！`);
  }
  if (tile(h.x, h.y).trap === 'mimic' && !h.float) triggerMimic(h);   // 浮遊する勇者は罠にかからない
  const c = circleAt(h.x, h.y); if (c && c.charge >= CIRCLE_GATE) hellGate(c, Math.min(5, c.charge / 100));   // 貯めるほど威力が上がる
  if (!retreat) tryCrystal(h, p);                             // 中盤まで来たらセーブクリスタルを置くことがある
}
function triggerMimic(L) {
  tile(L.x, L.y).trap = null;
  G.bittenRound.add(key(L.x, L.y));
  L.hp -= MIMIC_DMG; dmgPop(L, MIMIC_DMG, true); shake(7, 0.35); hitstop(0.1);
  if (G.mods.mimicPoison) { giveStatus(L, 'burn', 6); giveStatus(L, 'slow', 4); }   // 猛毒ミミック
  L.chest = null;
  fx({ kind: 'mimic', x: L.x, y: L.y, life: 0.9 });
  fx({ kind: 'bite', x: L.x, y: L.y, life: 0.35 });
  burst(L.x, L.y, ['#ff4040', '#ffffff', PAL.chest.y], 12);
  Sound.play('mimic');
  dexUnlock('mimic');
  heroSay(L, 'mimic', 0); viewer('trap', 2, 2);
  msg(`宝箱の正体はミミックだった！ ${L.name}に${MIMIC_DMG}ダメージ！`);
}

// ----- 勇者の状態異常（炎上・睡眠・鈍足） -----
function giveStatus(h, kind, t) {
  if (statusImmune(h, kind)) return;                          // 裏イベント特典キャラの状態異常無効
  if (inquisitorBlock(h, kind)) return;                      // 異端審問官：状態異常無効＋カウンター
  if (!h.st) h.st = { burn: 0, sleep: 0, slow: 0, curse: 0 };
  const rec = kind === 'burn' || kind === 'curse' ? 1 : DIFF().statusRecover;      // 破壊神モードでは睡眠・鈍足から早く回復する
  const nm = G.wmod && G.wmod.statusMul && kind !== 'curse' ? G.wmod.statusMul : 1;   // 悪夢の迷宮
  h.st[kind] = Math.max(h.st[kind] || 0, t * rec * nm * (h.barrier && kind !== 'sleep' ? 0.3 : 1));   // 属性結界：やけど・呪い・鈍足は3割の時間
}
function tickStatus(h, dt) {
  if (!h.st) h.st = { burn: 0, sleep: 0, slow: 0 };
  const st = h.st;
  if (st.burn > 0) {
    st.burn -= dt; h.hp -= BURN_DPS * G.mods.burn * dt;
    h.burnPopT = (h.burnPopT || 0) - dt;
    if (h.burnPopT <= 0) { h.burnPopT = 1; dmgPop(h, BURN_DPS, true); }
  }
  if (st.sleep > 0) st.sleep -= dt;
  if (st.slow > 0) st.slow -= dt;
  if (st.curse > 0) st.curse -= dt;
  if (st.confuse > 0) st.confuse -= dt;
}
const isAsleep = h => h.st && h.st.sleep > 0;
const isSlowed = h => h.st && h.st.slow > 0;
const isCursed = h => h.st && h.st.curse > 0;

// ----- 魔物が受けるダメージ（防御・ガネーシャのガード） -----
function hurtMonster(m, dmg, attacker, magic) {
  const S = MONSTERS[m.kind];
  let d = dmg * (S.def || 1);
  if (flyDodge(attacker, m)) { popAt({ text: 'ミス', x: m.x * CS + CS / 2, y: m.y * CS - 2, t: 0.5, color: '#c0e0ff' }); return; }   // 浮遊：近接攻撃を受けにくい
  if (attacker) d *= jobDmgMul(attacker, m);                // 新ジョブの特効
  if (attacker && attacker.party && (G.mode === 'ura' || attacker.fz)) d *= heroDmgMul(attacker, m, magic);   // 会心・特攻・狂乱ユニットの能力
  if (m.item === 'shield') d *= 0.85;                                   // へこんだ盾
  if (slayerHit(attacker, m)) { d *= SLAYER_MUL; if (Math.random() < 0.3) popAt({ text: '特攻！', x: m.x * CS + CS / 2, y: m.y * CS - 2, t: 0.7, color: '#ffd0ff' }); }   // 竜騎士・聖騎士：竜・異常種に特攻
  m.calmT = 0;
  if (m.pupa > 0) { if (G.mods.pupaShield) { fx({ kind: 'shieldHit', x: m.x, y: m.y, life: 0.25 }); return; } d *= PUPA_DEF; }   // サナギは硬い（殻強化で無敵）
  if (G.mods.waterShield && !m.wsUsed && isWater(m.x, m.y)) { m.wsUsed = true; fx({ kind: 'shieldHit', x: m.x, y: m.y, life: 0.3 }); return; }   // アトランティスのバリア
  if (S.group === 'turtle' && G.mods.turtleDef) d *= 0.8;
  if (S.group === 'bug' && G.mods.bugHp > 1) d /= G.mods.bugHp;
  if (m.shell) d *= 1 - 0.03 * m.shell;                                  // ミズゴケで硬くなった甲羅（最大30%カット）
  if (isPhysRes(m)) { if (magic) d *= MAGIC_WEAK; else if (attacker && attacker.role === 'melee') d *= PHYS_RES; }   // 甲羅：物理半減・魔法に弱い
  if (attacker && passive(m, 'thorns')) {   // ダメージ反射トゲ（ムシLv6〜）
    const r = dmg * 0.3; attacker.hp -= r; dmgPop(attacker, r, true); fx({ kind: 'hit', x: attacker.x, y: attacker.y, life: 0.2, c: '#e0c040' });
  }
  if (!MONSTERS[m.kind].taunt && ((G.cache && G.cache.ganesha) || []).some(o => !o.dead && o !== m && manhattan(o, m) <= 1)) d *= 0.7;   // 隣の甲羅ムシ（Lv3〜）がかばう
  if (m.guardT > 0) fx({ kind: 'shieldHit', x: m.x, y: m.y, life: 0.25 });
  m.hp -= d; dmgPop(m, d, false);
}
// 挑発：周囲2マスにガネーシャがいれば、そちらを優先して狙う
function pickTarget(h, list) {
  const taunt = list.find(m => MONSTERS[m.kind].taunt && manhattan(m, h) <= MONSTERS[m.kind].taunt);
  return taunt || list[0];
}

// ----- 勇者の行動（攻撃・魔法・回復） -----
function heroAct(h, dt) {
  tickStatus(h, dt);
  if (h.job) jobTick(h, dt);                                // 新ジョブ（アルケミスト・テイマー）
  cleanseStep(h, dt);                                       // 竜騎士・聖騎士：状態異常を自動回復
  if (h.castCd > 0) h.castCd -= dt; if (h.spiritCd > 0) h.spiritCd -= dt; if (h.digCd > 0) h.digCd -= dt;
  if (h.stun > 0) { h.stun -= dt; return; }
  if (isAsleep(h)) return;                                  // 眠っている間は何もできない
  if (h.cast) { castStep(h, dt); return; }                  // 大魔法の詠唱中（ツルハシで叩くと中断）
  if (h.digging || h.crystalSet) return;                    // 壁掘り中・クリスタル設置中は戦わない
  h.atkT -= dt;
  if (h.role === 'healer') {
    h.healT -= dt;
    if (h.maxMp === undefined) mpSetup(h);
    const fumble = G.mods.fumble && Math.random() < 0.3;   // 仲間割れ：たまに回復量が半減
    if (h.healT <= 0 && h.mp >= mpCost(h, 'heal')) {   // MPが足りない時は回復できない
      const hurt = h.party.members.filter(o => o.entered && o.hp > 0 && manhattan(o, h) <= HEAL_RANGE && o.hp < o.maxHp * h.healBelow).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
      if (hurt.length) {
        // けんじゃは全体回復
        const targets = h.healAll ? hurt : [hurt[0]];
        for (const t of targets) { t.hp = Math.min(t.maxHp, t.hp + h.heal * (fumble ? 0.5 : 1)); fx({ kind: 'heal', x: t.x, y: t.y, life: 0.7 }); }
        Sound.play('heal');
        mpUse(h, mpCost(h, 'heal')); if (h.mp < mpCost(h, 'heal')) msg(`${h.name}のMPが足りなくなった！ もう回復できない！`);
        h.healT = Math.max(PRIEST_CD, h.healInt); h.atkT = Math.max(h.atkT, 0.5); h.atkAnim = 0.25;
        return;                                           // 回復した時は攻撃しない
      }
    }
  }
  if (h.boss) h.bossCd -= dt * (h.dbl ? 2 : 1);           // 2回行動の伝説の勇者は特技の回転も2倍
  if (h.atkT > 0) return;
  if (isConfused(h)) { confusedAttack(h); return; }   // 混乱中は仲間を攻撃する
  if (tryRevive(h)) { h.atkT = 1.2; h.atkAnim = 0.3; return; }   // 僧侶・召喚士：倒れた仲間を1度だけ蘇生
  if (tryCast(h)) return;                                         // 魔法使い・賢者・勇者：強敵に大魔法の詠唱
  if (trySummon(h)) { h.atkT = h.atkInt; return; }                // 僧侶・召喚士：光の精霊（囮）
  if (h.boss && bossSkill(h, dt)) return;
  if (h.role === 'mage' || h.role === 'ranged' || h.healAll) {
    const reach = openReach(h.x, h.y, h.range || 2);   // 壁の向こうの魔物は狙えない
    const ts = monstersNear(h.x, h.y, h.range || 2, m => !m.tamed && reach.has(key(m.x, m.y)) && straightOK(h, m, h.range || 2)).sort((a, b) => manhattan(h, a) - manhattan(h, b));
    if (!ts.length) { heroHitTotem(h); return; }
    const t = pickTarget(h, ts);
    h.flip = !h.flip;
    const arrow = h.role === 'ranged';
    G.projectiles.push({ x0: h.x * CS + CS / 2, y0: h.y * CS + CS / 2, tx: t.x, ty: t.y, t: 0, dur: arrow ? 0.2 : 0.3, magic: !arrow,
                         kind: arrow ? 'arrow' : h.flip ? 'fire' : 'ice', dmg: h.atk * heroAtkMul(h), area: arrow ? 0 : h.area || 1, src: h });
    h.atkT = h.atkInt; h.atkAnim = 0.25;
    Sound.play(arrow ? 'slash' : 'magic');
    return;
  }
  const foes = monstersNear(h.x, h.y, 1, m => !m.tamed).concat(h.type === 'dragoon' ? monstersNear(h.x, h.y, 2, m => MONSTERS[m.kind].fly && manhattan(m, h) === 2 && canReach(h, m, 2)) : []).sort((a, b) => b.atk - a.atk);   // ドラグーン：2マス先の浮遊魔物にジャンプ攻撃
  if (!foes.length) { heroHitTotem(h); return; }
  const t = pickTarget(h, foes);
  hurtMonster(t, h.atk * heroAtkMul(h), h); h.atkAnim = 0.2; h.lastAtk = G.stageTime;   // 呪われた勇者は攻撃力半減
  h.atkT = h.atkInt;
  fx({ kind: 'hit', x: t.x, y: t.y, life: 0.2, c: '#ffff40' });
  Sound.play(h.type === 'thief' ? 'slash' : 'hit');
}
// 勇者の攻撃力倍率（呪い・呪い石像・カード効果）
function heroAtkMul(h) {
  let k = isCursed(h) ? 0.5 : 1;
  if (G.totems && G.totems.some(t => t.hp > 0 && manhattan(t, h) <= TOTEM_RANGE)) k *= TOTEM_ATK;
  if (G.eco && G.eco.reso) k *= ECO_COMBO.reso.mul;                     // 魔界の共鳴コンボ：勇者の攻撃力-10%
  return k;
}
// ボス勇者の特技（ジョブ型ごと）
function bossSkill(h, dt) {
  if (h.bossCd > 0) return false;
  const near = r => monstersNear(h.x, h.y, r);
  switch (h.bossSkill) {
    case 'slash': {
      const ts = near(1); if (!ts.length) return false;
      const k = h.atk * 2.2 * heroAtkMul(h), once = onceSet();
      pathWave(h, 1, 'shock', cell => { for (const m of monstersOn(cell)) if (once(m)) hurtMonster(m, k, h); });
      shake(3, 0.2); Sound.play('slash');
      h.bossCd = 6; break;
    }
    case 'meteor': {
      const rc = openReach(h.x, h.y, 5), ts = near(5).filter(m => rc.has(key(m.x, m.y))); if (ts.length < 2) return false;
      const c = ts[rnd(ts.length)];
      const k = h.atk * 1.5, once = onceSet();
      pathWave(h, waveRange(h), 'fire', cell => { for (const m of monstersOn(cell)) if (once(m)) hurtMonster(m, k, null, true); }, { sound: 'magic', bounce: isBouncer(h) });
      shake(3, 0.3);
      h.bossCd = 8; break;
    }
    case 'heal': {
      const allies = allHeroes().filter(o => manhattan(o, h) <= 5 && o.hp < o.maxHp * 0.7); if (!allies.length) return false;
      for (const o of allies) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.35); fx({ kind: 'heal', x: o.x, y: o.y, life: 0.7 }); }
      Sound.play('heal'); h.bossCd = 10; break;
    }
    case 'pierce': {
      const rcP = openReach(h.x, h.y, waveRange(h)), t = near(waveRange(h)).find(m => (m.x === h.x || m.y === h.y) && rcP.has(key(m.x, m.y))); if (!t) return false;
      const dx = Math.sign(t.x - h.x), dy = Math.sign(t.y - h.y);
      const line = []; for (let i = 1; i <= waveRange(h); i++) { const x = h.x + dx * i, y = h.y + dy * i; if (!isPath(x, y)) break; line.push({ x, y }); }
      const k = h.atk * 2 * heroAtkMul(h), once = onceSet();
      lineWave(line, 'holy', cell => { for (const m of monstersOn(cell)) if (once(m)) hurtMonster(m, k, h); });
      Sound.play('slash'); h.bossCd = 7; break;
    }
    default: return false;
  }
  h.atkAnim = 0.3; h.atkT = Math.max(h.atkT, 0.5);
  return true;
}
function updateProjectiles(dt) {
  for (const pr of G.projectiles) {
    pr.t += dt;
    if (pr.t >= pr.dur && !pr.done) {
      pr.done = true;
      const prReach = pr.area > 0 ? openReach(pr.tx, pr.ty, pr.area) : null;   // 爆風も壁を越えない
      for (const m of G.monsters) if (!m.dead && Math.abs(m.x - pr.tx) + Math.abs(m.y - pr.ty) <= pr.area && (m.x === pr.tx || m.y === pr.ty) && (!prReach || prReach.has(key(m.x, m.y)) || (m.x === pr.tx && m.y === pr.ty))) hurtMonster(m, pr.dmg * (pr.kind === 'fire' && isWater(m.x, m.y) ? WATER_FIRE : 1) * jobDmgMul(pr.src, m), null, pr.magic !== false);   // 水中の相手に火は半減
      if (pr.kind !== 'arrow') for (const [dx, dy] of [[0, 0], ...DIRS]) fx({ kind: 'magic', x: pr.tx + dx, y: pr.ty + dy, life: 0.3, c: pr.kind });
      if (pr.kind !== 'arrow') for (const [dx, dy] of DIRS) { const ox = pr.tx + dx, oy = pr.ty + dy; if (inB(ox, oy) && tile(ox, oy).t === 'soil' && !tile(ox, oy).src && Math.random() < 0.5) addMp(tile(ox, oy), 10); }   // 勇者の魔法：着弾点の周りの土に魔分+1
      if (pr.kind !== 'arrow') burst(pr.tx, pr.ty, pr.kind === 'fire' ? ['#ff9020', '#fff060', '#ff4010'] : ['#c0f0ff', '#40a0ff', '#ffffff'], 8);
    }
  }
  G.projectiles = G.projectiles.filter(p => !p.done);
}

// =====================================================================
//  魔物の行動（戦闘・スキル・生態系）
// =====================================================================
function hurtHero(t, dmg) {
  t.lastHit = G.stageTime; if (t.camp) endCamp(t); if (t.dodge && Math.random() < t.dodge) { fx({ kind: 'hit', x: t.x, y: t.y, life: 0.15, c: '#ffffff' }); return; }   // おどりこ系の回避
  if (isCursed(t)) dmg *= 1.3; dmg *= legendGuard(t); if (t.streamer) dmg = listenerCover(t, dmg); if (G.mode === 'ura' && G.ura) dmg *= G.ura.mods.guardMul || 1; if (t.stealth) return; if (t.fz && t.fz.guardSelf) dmg *= t.fz.guardSelf; t.hp -= dmg; dmgPop(t, dmg, true); fx({ kind: 'hit', x: t.x, y: t.y, life: 0.2, c: '#ff4040' }); }
// 伝説の勇者のパッシブ：属性結界（本人の被ダメ−35%）・範囲オーラ（周囲3マスの勇者の被ダメ−25%）
function legendGuard(t) {
  let k = t.barrier ? 0.65 : 1;
  if (G.legendAura && G.legendAura.some(o => o.hp > 0 && !o.escaped && o.entered && Math.abs(o.x - t.x) + Math.abs(o.y - t.y) <= 3)) k *= 0.75;
  return k;
}
function delay(t, fn) { G.delayed.push({ t, fn }); }

// 上位種のスキル：系統とLvで使える特技が決まる（複数持てる）。発動前に0.15秒ほど白く光る
const lvOf = m => MONSTERS[m.kind].lvl || 0;
const groupOf = m => MONSTERS[m.kind].group;
function lineCells(m, dx, dy, len) {
  const cells = [];
  for (let i = 1; i <= len; i++) { const x = m.x + dx * i, y = m.y + dy * i; if (!isPath(x, y)) break; cells.push({ x, y }); }
  return cells;
}
// ドラゴン系：上下には攻撃できない（左右だけ）。そのかわり左右のブレス系の届く距離は1.5倍
const DRAGON_BREATH = 1.5;
const isDragonM = m => MONSTERS[m.kind] && MONSTERS[m.kind].group === 'dragon';
const sideOnly = (m, h) => !isDragonM(m) || h.y === m.y;
function planSkill(m, sk, heroes) {
  if (isDragonM(m)) { heroes = heroes.filter(h => h.y === m.y); if (!heroes.length) return null; }   // 同じ段（左右）の勇者だけ
  const K0 = SKILLS[sk], K = isDragonM(m) && K0.range ? { ...K0, range: Math.round(K0.range * DRAGON_BREATH) } : K0;
  const near = r => heroes.filter(h => manhattan(h, m) <= r);
  switch (sk) {
    case 'breath': case 'laser': {
      // 上下左右の一直線に勇者がいれば、その方向へ（ドラゴンは左右だけ）
      for (const [dx, dy] of (isDragonM(m) ? [[1, 0], [-1, 0]] : DIRS)) {
        const cells = lineCells(m, dx, dy, K.range);
        if (cells.some(c => heroes.some(h => same(h, c)))) return { cells, dx, dy };
      }
      return null;
    }
    case 'megaflare': {
      // 一番近い勇者の方向へ、扇状（90度）5マス
      const t = near(K.range).filter(h => straightOK(m, h, K.range)).sort((a, b) => manhattan(a, m) - manhattan(b, m))[0];
      if (!t) return null;
      const ang = Math.atan2(t.y - m.y, t.x - m.x), cells = [];
      for (let y = m.y - K.range; y <= m.y + K.range; y++) for (let x = m.x - K.range; x <= m.x + K.range; x++) {
        if (!inB(x, y) || (x === m.x && y === m.y)) continue;
        const d = Math.hypot(x - m.x, y - m.y);
        if (d > K.range) continue;
        let da = Math.abs(Math.atan2(y - m.y, x - m.x) - ang); if (da > Math.PI) da = Math.PI * 2 - da;
        if (da <= Math.PI / 4) cells.push({ x, y });
        if (isDragonM(m) && y !== m.y && Math.abs(y - m.y) > Math.abs(x - m.x) * 0.5) continue;   // ドラゴンのメガブレイズは左右へ細長く
      }
      return { cells, ang };
    }
    case 'meteor': case 'meteorBreath': case 'blackhole': {
      const cands = heroes.filter(h => straightOK(m, h, K.range) && (sk !== 'meteor' || manhattan(h, m) >= 2));   // 一直線上の勇者だけ
      const back = cands.filter(h => h.role !== 'melee');                       // 後衛を優先
      const t = (back.length ? back : cands)[0];
      return t ? { x: t.x, y: t.y } : null;
    }
    case 'lullaby': case 'guard': case 'vines': case 'devour': case 'cheer':
      return near(K.range).length ? {} : null;
    case 'maelstrom':
      return isWater(m.x, m.y) && near(K.range).length ? {} : null;
    case 'tsunami':
      return heroes.length ? {} : null;
  }
  return null;
}
function trySkill(m, heroes) {
  if (m.cast) return false;
  m.cds = m.cds || {};
  for (const sk of activeSkills(groupOf(m), lvOf(m))) {
    if ((m.cds[sk] || 0) > 0) continue;
    const plan = planSkill(m, sk, heroes);
    if (!plan) continue;
    const K = SKILLS[sk];
    m.cast = { skill: sk, t: K.windup, plan };
    m.flash = K.windup;
    return true;
  }
  return false;
}
function fireSkill(m) {
  const c = m.cast; m.cast = null;
  if (G.mods.lotusHeal && m.smart > 0) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.2);   // 蓮の極楽浄土
  monSay(m, 'skill', 6, 0.6);
  const K = SKILLS[c.skill];
  m.cds[c.skill] = K.cd; m.atkAnim = 0.3;
  const dmg = m.atk * (m.buffed ? AURA_MULT : 1) * (m.cheerT > 0 ? 2 : 1);
  const heroesAt = (cells) => allHeroes().filter(h => cells.some(cc => same(h, cc)));
  switch (c.skill) {
    case 'breath': {
      const once = onceSet();
      lineWave(c.plan.cells, 'fire', cell => { for (const h of heroesOn(cell)) if (once(h)) { hurtHero(h, dmg * K.mult * heroFireMul(h)); giveStatus(h, 'burn', BURN_TIME); } });
      shake(3, 0.3); Sound.play('roar'); break;
    }
    case 'megaflare': {
      // 扇状の範囲のうち、通路でつながったマスだけを術者から順に焼く
      const fan = new Set(c.plan.cells.map(q => wkey(q.x, q.y))), once = onceSet();
      const cells = rayCells(m, isDragonM(m) ? Math.round(K.range * DRAGON_BREATH) : K.range).filter(q => q.d > 0 && fan.has(wkey(q.x, q.y)));
      pathWave(m, 0, 'fire', cell => { for (const h of heroesOn(cell)) if (once(h)) { hurtHero(h, dmg * K.mult * heroFireMul(h)); giveStatus(h, 'burn', BURN_TIME * 2); } }, { cells, sound: 'magic' });
      shake(4, 0.4); Sound.play('roar'); break;
    }
    case 'meteorBreath': {
      const { x, y } = c.plan;
      Sound.play('meteor'); setTimeout(() => Sound.play('roar'), 300);
      const once = onceSet();
      aimWave(m, { x, y }, Math.round(K.radius), 'fire', cell => {
        for (const h of heroesOn(cell)) if (once(h)) {
          if (Math.random() < K.kill && !['hero', 'sage', 'paladin', 'buddy'].includes(h.type)) { h.hp = 0; G.pops.push({ x: h.x * CS + 16, y: h.y * CS, vx: 0, vy: -60, t: 1.2, text: '即死！', color: '#ff4040', big: true }); }
          else { hurtHero(h, dmg * K.mult * heroFireMul(h)); giveStatus(h, 'burn', BURN_TIME); }
        }
      }, { sound: 'magic', land: () => { burst(x, y, ['#ff3010', '#ffa020', '#ffe060', '#ffffff'], 12, true); shake(6, 0.5); } });
      break;
    }
    case 'meteor': {
      if (false && Math.random() < 0.25 && !G.circles.some(cc => manhattan(cc, m) <= 2)) makeCircle(m.x, m.y, 40, `（${MONSTERS[m.kind].name}が床に描いた）`);
      const { x, y } = c.plan;
      Sound.play('meteor');
      const once = onceSet();
      aimWave(m, { x, y }, 1, 'magic', cell => { for (const h of heroesOn(cell)) if (once(h)) hurtHero(h, dmg * K.mult); },
        { land: () => { burst(x, y, ['#a040ff', '#200030', '#e0a0ff', '#000000'], 8); shake(3, 0.2); } });
      break;
    }
    case 'laser': {
      if (false && Math.random() < 0.3 && !G.circles.some(c => manhattan(c, m) <= 2)) makeCircle(m.x, m.y, 40, `（${MONSTERS[m.kind].name}が床に描いた）`);
      const once = onceSet();
      lineWave(c.plan.cells, 'thunder', cell => { for (const h of heroesOn(cell)) if (once(h)) { hurtHero(h, dmg * K.mult); giveStatus(h, 'curse', K.curse); } });
      shake(2, 0.2); Sound.play('laser'); break;
    }
    case 'blackhole': {
      const { x, y } = c.plan;
      Sound.play('vortex'); Sound.play('meteor');
      // 闇の渦が通路を伝って広がる。波が届いたマスの勇者に、そのマスで数回（K.hits）吸い取りダメージ
      aimWave(m, { x, y }, Math.round(K.radius), 'dark', cell => {
        for (let i = 0; i < K.hits; i++) delay(i * 0.3, () => {
          let drained = 0;
          for (const h of heroesOn(cell)) { hurtHero(h, dmg * K.mult); drained += dmg * K.mult * 0.3; }
          if (drained && !m.dead) m.hp = Math.min(m.maxHp, m.hp + drained);   // 魔分吸収で回復
        });
      });
      shake(3, 0.4); break;
    }
    case 'lullaby': {
      Sound.play('harp'); viewer('sleep', 1, 6);
      const once = onceSet();
      pathWave(m, K.range, 'song', cell => { for (const h of heroesOn(cell)) if (once(h)) { if (Math.random() < Math.min(0.95, K.chance * casterMul(h, VS_CASTER))) giveStatus(h, 'sleep', SLEEP_TIME); else if (Math.random() < 0.35) confuseHero(h); } });   // セイレーン：睡眠か混乱
      break;
    }
    case 'cheer': {
      Sound.play('harp'); setTimeout(() => Sound.play('evolve'), 200);
      for (const o of G.monsters) if (!o.dead && manhattan(o, m) <= K.range) { o.cheerT = K.time; fx({ kind: 'note', px: o.x * CS + 10, py: o.y * CS, life: 1 }); }
      const once = onceSet();
      pathWave(m, K.range, 'song', cell => { for (const h of heroesOn(cell)) if (once(h)) giveStatus(h, 'sleep', SLEEP_TIME); });   // 全体睡眠（歌が通路を伝って届く）
      break;
    }
    case 'maelstrom': { viewer('kraken', 1, 8);
      Sound.play('vortex');
      pathWave(m, K.range, 'water', cell => {
        for (let i = 0; i < K.hits; i++) delay(i * 0.3, () => { for (const h of heroesOn(cell)) { hurtHero(h, dmg * K.mult); giveStatus(h, 'slow', SLOW_TIME); } });
      });
      break;
    }
    case 'tsunami': {
      // 大波：画面全体ではなく、術者のマスから通路を伝って1マスずつ押し寄せる（届いた勇者を入り口方向へ押し流す）
      Sound.play('vortex'); Sound.play('zaza'); shake(4, 0.6);
      const once = onceSet();
      pathWave(m, TSUNAMI_REACH, 'water', cell => {
        for (const h of heroesOn(cell)) if (once(h)) {
          hurtHero(h, dmg * K.mult);
          for (let s = 0; s < K.push; s++) { const n = bfsNext(h, ENTRANCE); if (n && n.y > 0) { h.x = n.x; h.y = n.y; } }
          if (h.carrying) { G.maou.x = h.x; G.maou.y = h.y; }
        }
      }, { sound: 'zaza' });
      break;
    }
    case 'guard': {
      m.guardT = K.time;
      fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#e0c040' });
      Sound.play('shield'); break;
    }
    case 'vines': {
      Sound.play('whiff');
      const once = onceSet();
      pathWave(m, K.range, 'vine', cell => { for (const h of heroesOn(cell)) if (once(h)) { h.stun = Math.max(h.stun, K.time); fx({ kind: 'vineBind', x: h.x, y: h.y, life: K.time }); } });
      break;
    }
    case 'devour': {
      fx({ kind: 'devour', x: m.x, y: m.y, life: 0.9 });
      Sound.play('eat'); Sound.play('vortex');
      for (const h of allHeroes()) if (straightOK(m, h, K.range)) {
        delay(0.4, () => { if (h.hp > 0) { hurtHero(h, dmg * K.mult); h.stun = Math.max(h.stun, 0.8); fx({ kind: 'bite', x: h.x, y: h.y, life: 0.35 }); } });
      }
      shake(5, 0.4); break;
    }
  }
}
function monsterAct(m, dt) {
  if (m.frozen > 0) { m.frozen -= dt; return; }              // 王国魔導砲の凍結
  if (m.piyo > 0) { m.piyo -= dt; m.engaged = false; return; }   // 王国魔導砲で吹き飛ばされてピヨり中
  if (m.stun > 0) { m.stun -= dt; return; }                  // 返り討ちで弾き飛ばされた直後
  if (m.chew) { m.engaged = false; return; }                 // 噛みつき中は無防備（反撃しない）
  if (m.tamed > 0) { tamedAct(m, dt); return; }              // モンスターテイマーに魅了されて使役中
  specialMonTick(m, dt);                                     // 特殊種・新モンスターの能力
  if (honkeAct(m, dt)) return;                               // 本家仕様：リリスの魔力弾・ドラゴンの丸のみ・スケルトンのエレメント吸収
  const S = MONSTERS[m.kind];
  const range = armyRange(m, S.range || 1);                 // 軍知能Lv3：全魔物が遠距離攻撃
  const heroes = allHeroes();
  if (m.flash > 0) m.flash -= dt;
  if (m.cds) for (const k in m.cds) if (m.cds[k] > 0) m.cds[k] -= dt * (G.mods.lotusCd && m.smart > 0 ? 2 : 1);
  if (G.mods.symb) { m.symbCk = (m.symbCk || 0) - dt; if (m.symbCk <= 0) { m.symbCk = 1; m.symbT = symbiosis(m) ? 1.2 : 0; } else if (m.symbT > 0) m.symbT -= dt; }
  if (m.guardT > 0) m.guardT -= dt;
  if (m.cheerT > 0) m.cheerT -= dt;
  const singer = (G.cache ? G.cache.aura : G.monsters).find(o => o !== m && !o.dead && ((MONSTERS[o.kind].aura && manhattan(o, m) <= MONSTERS[o.kind].aura) || (o.king && MONSTERS[o.kind].group === 'mana' && manhattan(o, m) <= 3)));
  // 共生：ローレライ系の歌い手が水棲ガメのそばにいると「守られている安心感」で歌のバフ1.2倍
  m.buffed = singer ? AURA_MULT * (MONSTERS[singer.kind].aura && ((G.cache && G.cache.turtle) || []).some(t => !t.dead && manhattan(t, singer) <= 2) ? 1.2 : 1) : 0;
  if (monstersNear(m.x, m.y, 2, o => o.variant === 'gold' && !o.initMutant && o !== m).length) m.buffed = Math.max(m.buffed || 1, 1) * 1.2;   // 黄金変異のオーラ
  if (m.variant && !m.initMutant) upperVariantTick(m, dt);   // 初期配置の異常個体は再生・回復オーラなし
  else if (m.initMutant) initMutantTick(m, dt);              // 初期の異常個体：エサで少しずつ育つ
  evoReadyTick(m, dt);                                       // ドラゴン系・デーモン系：進化可能になったら5回つついて卵に                                 // 上位変異：深淵の再生・神威の癒やし
  // 非戦闘が5秒続くと、満腹度を少し使ってHPが自然回復
  m.calmT = (m.calmT || 0) + dt;
  if (m.calmT >= REGEN_CALM && m.hp < m.maxHp && m.hunger > 15) { m.hp = Math.min(m.maxHp, m.hp + m.maxHp * REGEN_RATE * dt); m.hunger -= REGEN_HUNGER * dt; }
  if (m.pupa > 0) { m.engaged = false; return; }                        // サナギは戦わない
  if (m.king && S.group === 'aqua') for (const o of G.monsters) if (!o.dead && manhattan(o, m) <= 2 && o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + 6 * dt);
  // 癒やしの胞子（コケLv6〜）：周囲2マスの味方を回復
  if (passive(m, 'spores') && !(G.sporeBlk && G.sporeBlk.some(h => manhattan(h, m) <= 2))) {   // ダウィンの近くでは胞子が効かない
    for (const o of G.monsters) if (!o.dead && o !== m && manhattan(o, m) <= 2 && o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + 4 * dt);
    m.sporeT = (m.sporeT || 0) - dt;
    if (m.sporeT <= 0 && FXS.on) { m.sporeT = 0.6; addParticle({ x: m.x * CS + 8 + rnd(16), y: m.y * CS + 10, vx: (Math.random() - 0.5) * 20, vy: -25, life: 1.0, max: 1, size: 2, color: '#b0ff90' }); }
  }
  // 発動前の予備動作（白フラッシュ）中は止まる
  if (m.cast) { m.engaged = true; m.cast.t -= dt; if (m.cast.t <= 0) { G.statusSrc = m; fireSkill(m); G.statusSrc = null; } return; }
  if (heroes.length && trySkill(m, heroes)) { m.engaged = true; return; }
  const foes = (G.decoys && G.decoys.length ? G.decoys.filter(d => d.hp > 0) : [])
    .concat(heroes).filter(h => straightOK(m, h, range) && sideOnly(m, h));   /* ドラゴンは上下の相手を攻撃しない */   /* 斜めの相手は攻撃しない */   // 光の精霊（囮）を優先して狙う
  m.engaged = foes.length > 0;
  m.atkT -= dt * honkiRage();                                   // 魔王の本気（ラストスタンド）で攻撃1.35倍速
  if (m.engaged && m.atkT <= 0) {
    let dmg = m.atk * (m.buffed || 1) * (m.cheerT > 0 ? 2 : 1) * (m.atkStack || 1) * (m.symbT > 0 ? 1.25 : 1);
    const w = G.wmod || {};
    dmg *= (w.monAtk || 1) * (w.doubleEdge ? 1.5 : 1);
    if (G.mods.berserk) dmg *= 1 + (1 - m.hp / m.maxHp);                     // 狂戦士の血
    if (G.mods.lizRage && S.group === 'lizard' && Math.random() < 0.25) { dmg *= 2; fx({ kind: 'hit', x: m.x, y: m.y, life: 0.2, c: '#ff4020' }); }   // 会心
    m.calmT = 0;
    if (S.group === 'aqua' && (S.lvl || 0) >= 3 && isWater(m.x, m.y)) dmg *= 1.5;      // 水中では超火力
    const area = S.areaAtk || (m.king && S.group === 'lizard') || m.variant === 'kyoka';   // 凶禍種：範囲攻撃
    dmg *= specialHitMul(m);
    const targets = area ? foes : [m.smart > 0 ? smartPick(foes, m) : foes.sort((a, b) => (b.decoy ? 1 : 0) - (a.decoy ? 1 : 0) || manhattan(a, m) - manhattan(b, m))[0]];   // 賢い魔物は弱った勇者・回復役から狙う
    const fire = FIRE_RE.test(S.name || '');
    for (const t of targets) hurtHero(t, dmg * (isCasterHunter(m) ? casterMul(t, VS_CASTER) : 1) * (fire && isWater(t.x, t.y) ? WATER_FIRE : 1) * (fire ? heroFireMul(t) : 1));   // 火属性の魔物は水中の勇者に半減（竜王スレイヤーは炎80%軽減）   // リリス：後衛に大ダメージ
    afterMonsterHit(m, targets, dmg);
    m.atkAnim = 0.2;
    if (m.kind === 'lilith' || ((G.armyIQ || 0) >= 3 && manhattan(m, targets[0]) > 1)) fx({ kind: 'bolt', x0: m.x, y0: m.y, x: targets[0].x, y: targets[0].y, life: 0.25 });   // 軍知能Lv3の遠距離攻撃も光の弾
    if ((m.kind === 'lilith' || (S.group === 'mana' && (S.lvl || 0) >= 2)) && Math.random() < 0.2) confuseHero(targets[0]);   // リリス・魔分系Lv2〜：混乱
    if (passive(m, 'double')) {
      // 疾風二連撃：白い弧の斬撃を2回
      const t = targets[0];
      fx({ kind: 'slashArc', x: t.x, y: t.y, life: 0.18, flip: false });
      delay(0.12, () => { if (t.hp > 0) { hurtHero(t, dmg); fx({ kind: 'slashArc', x: t.x, y: t.y, life: 0.18, flip: true }); Sound.play('slash'); } });
      m.flash = 0.08;
    }
    m.atkT = S.atkInt * (m.smart > 0 ? SMART_ATK : 1) * (G.mods.lizRage && S.group === 'lizard' ? 0.65 : 1) * armyAtkMul();                           // 知能アップ中は技の回転が速い
    Sound.play('hit');
  }
  if (S.aura) {
    m.noteT -= dt;
    if (m.noteT <= 0) {
      m.noteT = 0.8;
      fx({ kind: 'note', px: m.x * CS + 8 + rnd(16), py: m.y * CS + 4, life: 1.0 });
      if (G.monsters.some(o => o !== m && !o.dead && manhattan(o, m) <= S.aura)) Sound.play('aura');
    }
  }
}

function eat(m, prey, hungerGain, breedGain) {
  if (m.hunger < 20) m.starvedEat = 8;                    // 飢餓状態からの捕食（直後の進化で凶暴変異しやすい）
  monSay(m, 'eat', 8, 0.12);
  prey.dead = true; prey.deathReason = 'eaten';
  m.hunger = Math.min(100, m.hunger + hungerGain);
  if (m.initMutant) m.growth = (m.growth || 0) + 1;        // 初期の異常個体：捕食で成長
  if (evoEggGroup(m)) m.evoPts = (m.evoPts || 0) + 1;       // ドラゴン系・デーモン系：捕食で進化の準備
  m.breed += breedGain * crowdMul(m) * scarcityMul(m) * (m.adult ? ADULT_BREED : 1) * wxMul('evo') * (G.alchemy ? 0.75 : 1) * (m.variant === 'taika' ? 2 : 1) * (MONSTERS[m.kind].group === 'aqua' ? aquaBoom() : 1);   // アルケミスト−25%・退化種2倍・天災で水棲2倍   // 日照り：養分吸収・進化1.3倍
  m.eatT = 1.0;
  const S0 = MONSTERS[m.kind];
  if (S0.group === 'bug' && S0.mossFood !== false && MONSTERS[prey.kind].mossLike && !m.adult && (S0.lvl || 0) < 10 && !isTerminal(m)) {   // コケを一定数食べたらサナギへ
    m.ate = (m.ate || 0) + 1;
    if (m.ate >= PUPA_EAT) startPupa(m);
  }
  if (typeof devourFx === 'function') { devourFx(charFrame(prey.kind, FRAME_IDLE1), prey.rx ?? prey.x * CS, prey.ry ?? prey.y * CS, m, { col: (deathColors(prey.kind) || ['#ffffff'])[0], dur: 0.45 }); m.faceR = prey.x > m.x ? true : prey.x < m.x ? false : m.faceR; m.atkAnim = 0.2; }
  else fx({ kind: 'bite', x: prey.x, y: prey.y, life: 0.35 });
  burst(prey.x, prey.y, deathColors(prey.kind), 3);
  Sound.play('eat');
}
function breedSpot(m) {
  const cnt = (x, y) => { let n = 0; for (const o of G.monsters) if (!o.dead && o.x === x && o.y === y) n++; return n; };
  const c = [{ x: m.x, y: m.y }].concat(pathNeighbors(m.x, m.y).filter(n => n.y > 0)).map(p => ({ ...p, n: cnt(p.x, p.y) - (p.x === m.x && p.y === m.y && G.monsters.includes(m) ? 1 : 0) })).filter(p => p.n < 2);   // 1マスに2体まで
  if (!c.length) return null;
  return c[rnd(c.length)];
}
function tryBreed(m) {
  const S = MONSTERS[m.kind], room = groupCount(S.group) + G.eggs.filter(e => MONSTERS[e.kind || 'bug'].group === S.group).length < capOf(S.group);
  let ok = false;
  if (S.group === 'lizard' || S.turtle) { if (!room) m.breed = 70; return; }   // トカゲは巣作り、カメは上陸して産卵（moveMonster で行う）
  if (!room) ok = false;
  else if (S.herb && S.breedGain) { G.eggs.push({ x: m.x, y: m.y, t: EGG_TIME.bug, kind: m.kind, type: 'bug', max: EGG_TIME.bug }); ok = true; }
  else if (S.carn && S.breeds) { const spot = pathNeighbors(m.x, m.y).filter(n => n.y > 0)[0] || m; spawnMonster(m.kind, spot.x, spot.y); ok = true; }
  else {   // 分裂・産卵：同じマスに重ならないよう、空いている隣のマスへ（同じマスに2体以上いると増えない＝倒しても倒しても同じ場所に湧いて「死なない」ように見えた）
    const spot = breedSpot(m);
    if (spot) { spawnMonster(m.kind, spot.x, spot.y); ok = true; if (G.mods.mossDouble && S.mossLike && Math.random() < 0.2) { const s2 = breedSpot(m); if (s2) spawnMonster(m.kind, s2.x, s2.y); } }
  }
  if (ok) { m.breed = 0; m.hunger = Math.max(5, m.hunger - 20); fx({ kind: 'heart', x: m.x, y: m.y, life: 0.6 }); }
  else m.breed = 70;   // 上限に達している時は少し待つ
}
const canBreed = k => { const S = MONSTERS[k]; return S.mossLike || k === 'mizugoke' || k === 'tadpole' || (S.herb && S.breedGain) || S.breeds || S.turtle; };
const isBugPrey = o => o.kind === 'bug' || o.kind === 'oogaji';     // トカゲ系のエサ（ガネーシャは硬すぎて食べられない）
const CRAWL_BREED = { every: 20, scatter: 10 };   // コケ・エレメントの繁殖は20秒ごとに固定
function crawlerBreedTick(m, dt) {
  if (m.pupa > 0) return;
  m.brT = (m.brT || 0) + dt;                               // カードや天候の倍率は受けない（20秒で固定）
  if (m.brT < CRAWL_BREED.every) return;
  m.brT = 0;
  const S = MONSTERS[m.kind], el = S.group === 'element';
  if (!roomFor(m.kind) || crowdMul(m) <= 0) return;
  const spot = breedSpot(m); if (!spot) return;
  const c = spawnMonster(m.kind, spot.x, spot.y); c.brT = Math.random() * 2;
  fx({ kind: 'heart', x: m.x, y: m.y, life: 0.6 });
  // 繁殖の時に、親のまわりの壁（触れている上下左右）へ養分（エレメントは魔分）を振りまく
  for (const [dx, dy] of DIRS) {
    const x = m.x + dx, y = m.y + dy; if (!inB(x, y)) continue; const t = tile(x, y);
    if (t.t !== 'soil' || t.src || t.wet) continue;
    if (el) addMp(t, CRAWL_BREED.scatter); else addNp(t, CRAWL_BREED.scatter);
    if (typeof suckFx === 'function') suckFx({ x, y, t }, m, el, false);
  }
}
function ecology(m, dt) {
  const S = MONSTERS[m.kind];
  // 陸の魔物が魔水に沈む → 溺れて毎秒ダメージ／水棲が干上がった陸にいる → じわじわ弱る
  const inW = isWater(m.x, m.y);
  if (m.starvedEat > 0) m.starvedEat -= dt;
  if (S.turtle && m.adult !== false && m.hunger > 40 && !m.layEgg) m.breed += TURTLE_BREED_BONUS * wxMul('aquaBreed') * dt;
  else if (S.aquatic && wxMul('aquaBreed') > 1 && m.hunger > 40) m.breed += (wxMul('aquaBreed') - 1) * 4 * dt;   // 恵みの雨：水棲系の繁殖1.3倍   // 亀は産卵頻度を高めに
  if (!S.aquatic && !S.fly && inW && m.variant !== 'aqua') {
    const d = (m.maxHp * DROWN_DPS + DROWN_MIN) * dt;
    m.hp -= d; m.drownPop = (m.drownPop || 0) - dt;
    if (m.drownPop <= 0) { m.drownPop = 1; dmgPop(m, Math.round(d / dt), false); monSay(m, 'drown', 8, 0.5); viewer('drown', 1, 8); }
    if (m.hp <= 0) { m.dead = true; m.deathReason = 'drown'; return; }
  } else if (S.aquatic && !S.amphib && !inW && !m.layEgg && !G.mods.amphib) {
    m.hp -= m.maxHp * DRY_DPS * dt;
    m.dryPop = (m.dryPop || 0) - dt; if (m.dryPop <= 0) { m.dryPop = 3; monSay(m, 'dry', 10, 0.4); }
    if (m.hp <= 0) { m.dead = true; m.deathReason = 'starve'; return; }
  }
  if (m.pupa > 0) { m.pupa -= dt * wxMul('evo'); if (m.pupa <= 0) emerge(m); return; }
  // 地熱帯のトカゲ系：ときどき1段階進化（種族Lv+2まで）
  if (S.group === 'lizard') { m.geoT = (m.geoT || 0) + dt; if (m.geoT >= 20) { m.geoT = 0; if (nearMagma(m.x, m.y) && Math.random() < 0.05 && evoTier(m.kind) < Math.min(9, G.levels.lizard + 2)) { evolveBy(m, 1); monSay(m, 'evolve', 5); msg(`地熱で${MONSTERS[m.kind].name}に進化した！`); } } }   // サナギの間は空腹にならない
  m.hunger -= S.hungerDecay * HUNGER_MULT * G.mods.hungerDecay * DIFF().hunger * (S.group === 'bug' ? G.mods.bugHunger : 1) * dt;
  m.age += dt;
  if (m.hunger <= 0) { m.dead = true; m.deathReason = 'starve'; return; }
  if (m.life && m.age > m.life) { m.dead = true; m.deathReason = 'age'; return; }
  if (m.smart > 0) m.smart -= dt;
  if (m.scared > 0) m.scared -= dt;
  if (chewTick(m, dt)) return;                              // 格上のエサに噛みついている間は他のことをしない
  if (m.engaged) return;
  m.eatT -= dt;
  if (m.eatT <= 0) {
    const C = G.cache || {};
    const adjIn = pred => nearestMon(m, 1, pred);
    m.eatT = (S.herb || S.turtle || S.carn) ? 0.4 / PRED_RATE : 0.4;   // 次に食べ物を確かめるまでの間隔（ガジガジ・トカゲ・カメは捕食率1.2倍）
    // 捕食はレベル差で難易度が変わる（predate：格下はすぐ、少し格上は長時間、大幅格上・異常個体は返り討ち）
    const free = o => !o.heldBy || o.heldBy === m;
    if (S.herb && m.hunger < 85) { const p = adjIn(o => isMossM(o) && free(o)); if (p) predate(m, p, 45, S.breedGain); }
    else if (m.kind === 'tadpole' && m.hunger < 85) { const p = adjIn(o => o.kind === 'mizugoke' && free(o)); if (p) predate(m, p, 45, 40); }
    else if (S.turtle && m.hunger < 85) { const p = adjIn(o => o.kind === 'mizugoke' && free(o)); if (p) predate(m, p, 40, 35, () => { m.shell = Math.min(10, (m.shell || 0) + 1); }); }   // ミズゴケで甲羅が硬くなる
    else if (S.aqHunter && m.hunger < 75) { const p = adjIn(o => o.kind === 'tadpole' && free(o)); if (p) predate(m, p, 45, S.breeds ? 40 : 0); }
    else if (S.carn && m.hunger < 70) {
      // トカゲ系：ガジガジムシ系統（ムシ系）だけを食べる（同族・卵・コケ・スケルトンは食べない）
      const b = adjIn(o => isBugPreyM(o) && free(o));
      if (b) predate(m, b, 50 * G.mods.hunter, 40 * G.mods.hunter, () => { if (G.mods.lizStack) m.atkStack = (m.atkStack || 1) * 1.05; });
      // トカゲ系はガジガジムシ系統（ムシ系）しか食べない（コケ・スケルトンは食べない）
    }
  }
  if (S.mossLike || S.group === 'element') { m.breed = 0; crawlerBreedTick(m, dt); }   // コケ・エレメント：8秒ごとに繁殖して、周りの壁に養分（魔分）を振りまく
  else if (m.breed >= 100 && canBreed(m.kind)) tryBreed(m);
}

// ----- 生態ルールの補助 -----
const isPhysRes = m => { const S = MONSTERS[m.kind]; return S.physRes || (S.group === 'bug' && (S.lvl || 0) >= 3) || S.group === 'turtle'; };
const casterMul = (h, k) => h.role === 'mage' || h.role === 'healer' ? k : 1;
const isCasterHunter = m => m.kind === 'lilith' || m.kind === 'element';
// エサ不足：獲物が少ないと捕食者の繁殖が鈍る（獲物を食べ尽くして共倒れにならないように）
function scarcityMul(m) {
  const S = MONSTERS[m.kind], c = (G.cache && G.cache.cnt) || {};
  const r = S.herb ? (c.moss || 0) / Math.max(1, (c.bug || 0) * 2) : S.carn ? (c.bug || 0) / Math.max(1, (c.lizard || 0) * 1.5) : 1;
  return Math.max(0.25, Math.min(1, r));
}
function crowdMul(m) {
  const g = MONSTERS[m.kind].group, n = G.cache && G.cache.cnt ? G.cache.cnt[g] || 0 : 0;
  const k = G.mods.breedAll * (g === 'bug' ? G.mods.bugBreed : 1);
  return (n >= (CROWD[g] || 999) && !G.mods.noCrowd ? CROWD_MULT : 1) * k * (G.eco && G.eco.chain ? ECO_COMBO.chain.mul : 1);   // 食物連鎖コンボ：繁殖+15%
}
const capOf = g => Math.round(GROUP_CAP[g] * (G.mods.noCrowd ? 1.5 : 1));
function startPupa(m) {
  m.pupa = PUPA_TIME; m.pupaMax = PUPA_TIME; m.ate = 0; m.breed = Math.min(m.breed, 60);
  fx({ kind: 'aura', x: m.x, y: m.y, life: 0.6, c: '#e0c080' }); Sound.play('hatch');
  monSay(m, 'pupa', 6, 0.7); viewer('pupa', 1, 6);
}
function emerge(m) {
  m.pupa = 0;
  const S = MONSTERS[m.kind], tier = evoTier(m.kind);
  if (tier === 0 && EVO.bug.tree[1]) { transformMonster(m, EVO.bug.tree[1]); }   // ガジガジムシ → オオガジガジムシ（羽化）
  m.adult = true; m.maxHp = Math.round(m.maxHp * 1.3); m.hp = m.maxHp; m.hunger = 100;
  burst(m.x, m.y, ['#e0c080', '#ffffff', '#ffe060'], 12);
  fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#ffe060' }); Sound.play('evolve');
  monSay(m, 'emerge', 5); viewer('emerge', 1, 5);
  if (m.pupaEvolve) { m.pupaEvolve = false; evolveBy(m, 1); }
  if (G.mods.pupaShield) {   // 殻強化：羽化の衝撃波
    for (const h of allHeroes()) if (manhattan(h, m) <= 2) { hurtHero(h, 15); h.stun = Math.max(h.stun, 1.2); const n = bfsNext(h, ENTRANCE); if (n && n.y > 0) { h.x = n.x; h.y = n.y; } }
    fx({ kind: 'aura', x: m.x, y: m.y, life: 0.6, c: '#ffffff' }); shake(5, 0.3);
  }
  msg(`${S.name}がサナギから羽化して成虫になった！（移動速度・繁殖力アップ）`);
}
function mossRescue() { ecoRescue('moss', 1); }
// カードの継続効果（魔王バリア・睡眠の霧・深海神の怒り）
function cardWaveEffects(dt) {
  if (G.phase !== 'play') return;
  const hs = allHeroes(), mo = G.maou;
  if (G.mods.barrier && mo.placed && !mo.carried) {
    G.barrierT = (G.barrierT || 0) - dt;
    if (G.barrierT <= 0) {
      const near = hs.filter(h => manhattan(h, mo) <= 3);
      if (near.length) {
        G.barrierT = 4;
        fx({ kind: 'aura', x: mo.x, y: mo.y, life: 0.7, c: '#ff60ff' }); shake(4, 0.25); Sound.play('shock');
        for (const h of near) { for (let i = 0; i < 2; i++) { const n = bfsNext(h, ENTRANCE); if (n && n.y > 0) { h.x = n.x; h.y = n.y; } } h.stun = Math.max(h.stun, 0.6); hurtHero(h, 10); }
      }
    }
  }
  if (G.wmFogT > 0) {
    G.wmFogT -= dt;
    G.fogTick = (G.fogTick || 0) - dt;
    if (G.fogTick <= 0) { G.fogTick = 2; for (const h of hs) if (manhattan(h, ENTRANCE) <= 5 && Math.random() < 0.5) giveStatus(h, 'sleep', 1.6); }
  }
  if (G.mods.deepWrath && !G.wrathDone && hs.length) {
    G.wrathDone = true;
    delay(3, () => {
      let wet = 0; const src = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (isWater(x, y)) { wet++; src.push({ x, y }); }
      if (!wet) { msg('深海神の怒り…しかしダンジョンに魔水がなかった。'); return; }
      Sound.play('vortex'); Sound.play('zaza'); shake(4, 0.6);
      // 大津波：魔水のマスから通路を伝って1マスずつ押し寄せる（画面全体は覆わない）
      const once = onceSet(), k = Math.min(0.5, 0.15 + wet / 400);
      pathWave(null, 0, 'water', cell => { for (const h of heroesOn(cell)) if (once(h)) hurtHero(h, h.maxHp * k); }, { cells: rayCellsMulti(src, TSUNAMI_REACH), sound: 'zaza' });
      msg('深海神の怒り！ ダンジョン中の魔水から大津波が押し寄せた！');
    });
  }
}
// 共生の絆：2マス以内にコケ・ムシ・トカゲが揃い、2×2以上の広場にいる
function symbiosis(m) {
  if (!openSpace(m.x, m.y)) return false;
  const C = G.cache || {}, near = l => (l || []).some(o => !o.dead && manhattan(o, m) <= 2);
  return near(C.moss) && near((C.mossPred || []).filter(o => groupOf(o) === 'bug')) && near(C.lizard);
}
// 魔物を k 段階進化させる（進化ツリーの種のみ）
function evolveBy(m, k) {
  const g = MONSTERS[m.kind].group, t = evoTier(m.kind);
  if (t < 0 || !EVO[g] || isTerminal(m)) return false;
  const to = treeAt(g, t + k);
  if (to === m.kind) return false;
  m.maxHp = 0; transformMonster(m, to); m.hp = m.maxHp; dexUnlock(to);
  fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#ffe060' });
  return true;
}
const pokeCost = mu => Math.ceil(mu.cost * (G.mods ? G.mods.pokeCost : 1) * (pickSkin === 'king' ? 0.5 : 1));   // 率いる王のツルハシ：半分
// スキルの射程・威力をカードの強化に合わせる（元の値から計算し直す）
const SKILLS_BASE = JSON.parse(JSON.stringify(SKILLS));
function syncSkills() {
  const M = G.mods;
  for (const k of ['breath', 'megaflare']) { SKILLS[k].range = Math.round(SKILLS_BASE[k].range * M.breath); SKILLS[k].mult = SKILLS_BASE[k].mult * M.breath; }
  SKILLS.lullaby.range = Math.round(SKILLS_BASE.lullaby.range * M.lullaby); SKILLS.lullaby.chance = Math.min(0.95, SKILLS_BASE.lullaby.chance * M.lullaby);
}
function ecoRescue(kind, nut) {
  const c = [];
  for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) if (isPath(x, y) && !isWater(x, y) && soilAround(x, y, false).some(t => t.nut >= nut && !t.wet)) c.push({ x, y });
  if (!c.length) return;
  const p = c[rnd(c.length)], m = spawnMonster(kind, p.x, p.y);
  G.stats.rescued = (G.stats.rescued || 0) + 1;
  if (kind === 'bug') { burst(p.x, p.y, ['#c07020', '#f0c040'], 8); viewer('rescue', 1, 10); msg('ムシが絶滅していたので、養分の土から野生のガジガジムシが1体だけ自然発生した。'); return; }
  burst(p.x, p.y, ['#3cc43c', '#c8ffc8'], 8);
  monSay(m, 'rescue', 0); viewer('rescue', 1, 10);
  msg('コケが絶滅しかけていたので、養分の土から野生のニジリゴケが1体だけ自然発生した。');
}
// 魔物の通れるマス：陸の魔物は魔水を避け、水棲は水の中だけ（溺れ中・干上がり中は脱出のために全部通れる）
function mediumOf(m) {
  const S = MONSTERS[m.kind], w = isWater(m.x, m.y);
  if (S.aquatic) return m.layEgg || !w || G.mods.amphib ? 'any' : 'wet';
  if (m.variant === 'aqua' || S.fly) return 'any';           // 魔水変異・浮遊する魔物は水中も通れる
  return w ? 'any' : 'dry';
}
const passFor = med => med === 'dry' ? (x, y) => !isWater(x, y) : med === 'wet' ? (x, y) => isWater(x, y) : () => true;
function bfsNextM(m, to, pass, limit = 900) {
  if (same(m, to)) return null;
  // タイムスライス：1フレームの経路探索回数に上限。超えた分は「近づく方向への1歩」で代用し、正確な探索は次のフレームへ回す
  if (--G.bfsBudget < 0) {
    let best = null, bd = Math.abs(m.x - to.x) + Math.abs(m.y - to.y);
    for (const n of pathNeighbors(m.x, m.y)) { if (n.y === 0 || (!same(n, to) && !pass(n.x, n.y))) continue; const d = Math.abs(n.x - to.x) + Math.abs(n.y - to.y); if (d < bd) { bd = d; best = n; } }
    return best;
  }
  const prev = new Map([[key(m.x, m.y), null]]), q = [{ x: m.x, y: m.y }];
  for (let qi = 0; qi < q.length && qi < limit; qi++) {
    const c = q[qi];
    if (same(c, to)) { let cur = c, p = prev.get(key(cur.x, cur.y)); while (p && !same(p, m)) { cur = p; p = prev.get(key(cur.x, cur.y)); } return cur; }
    for (const n of pathNeighbors(c.x, c.y)) {
      const k = key(n.x, n.y);
      if (prev.has(k) || n.y === 0) continue;
      if (!same(n, to) && !pass(n.x, n.y)) continue;
      prev.set(k, c); q.push(n);
    }
  }
  return null;
}
// 条件を満たす一番近いマスへの次の一歩（見つからなければ null）
function bfsFind(m, test, pass, maxD = 20) {
  const prev = new Map([[key(m.x, m.y), null]]); let fr = [{ x: m.x, y: m.y }];
  for (let d = 0; d <= maxD && fr.length; d++) {
    for (const c of fr) if (test(c.x, c.y)) {
      if (same(c, m)) return { here: true, cell: c };
      let cur = c, p = prev.get(key(cur.x, cur.y)); while (p && !same(p, m)) { cur = p; p = prev.get(key(cur.x, cur.y)); }
      return { next: cur, cell: c };
    }
    const nf = [];
    for (const c of fr) for (const n of pathNeighbors(c.x, c.y)) { const k = key(n.x, n.y); if (!prev.has(k) && n.y > 0 && (pass(n.x, n.y) || test(n.x, n.y))) { prev.set(k, c); nf.push(n); } }
    fr = nf;
  }
  return null;
}
// 2×2（4マス）以上の開けた乾いた床か
function openSpace(x, y) {
  const ok = (a, b) => isPath(a, b) && !isWater(a, b) && b > 0 && !(a === ENTRANCE.x && b === ENTRANCE.y);
  if (!ok(x, y)) return false;
  if (G.mods.nest2 && DIRS.some(([dx, dy]) => ok(x + dx, y + dy))) return true;      // 安産祈願の巣：2マスあれば産める
  for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) if (ok(x + dx, y + dy) && ok(x + dx + 1, y + dy) && ok(x + dx, y + dy + 1) && ok(x + dx + 1, y + dy + 1)) return true;
  return false;
}
const eggAt = (x, y) => G.eggs.some(e => e.x === x && e.y === y);
// 亀の産卵場所：水マスの「すぐ上・左・右」の陸（水の真下は避ける）→ 水辺に卵が並ぶ
const shoreCell = (x, y) => isPath(x, y) && y > 0 && !isWater(x, y) && !eggAt(x, y) && (isWater(x, y + 1) || isWater(x - 1, y) || isWater(x + 1, y));
function layEgg(m, type) {
  const et = EGG_TIME[type] * (type === 'liz' ? G.mods.lizEgg : type === 'turtle' ? G.mods.turtleEgg : 1);
  G.eggs.push({ x: m.x, y: m.y, t: et, max: et, kind: m.kind, type });
  m.breed = 0; m.hunger = Math.max(5, m.hunger - 20);
  fx({ kind: 'heart', x: m.x, y: m.y, life: 0.6 }); Sound.play('hatch');
  viewer('egg', 1, 6);
}
// コケ・エレメント共通：「吸う」「吐く」を1マス当たるごとに交互に行う
//  ・当たったマス＝進んだ向きの正面の土を優先し、なければ隣の土
//  ・吸う：濃度10以上の土から10吸う（1つだけ持てる） ／ 吐く：吸ったマス以外の土へ10吐く
// 歩いた直後は、まだ前のマスから移動中（見た目）なので、着いてから触れている壁に作用する
const PRED_RATE = 1.2;
function ecoQueue(m, k2, ok, onSuck) { m.ecoQ = { k2, ok, onSuck }; }
function ecoArriveTick() {
  for (const m of G.monsters) {
    const q = m.ecoQ; if (!q || m.dead) { if (m.ecoQ) m.ecoQ = null; continue; }
    if (m.rx !== undefined && (Math.abs(m.rx - m.x * CS) > 2 || Math.abs(m.ry - m.y * CS) > 2)) continue;
    m.ecoQ = null;
    if (ecoSuckSpit(m, q.k2, q.ok) === 'suck' && q.onSuck) q.onSuck();
  }
}
function ecoSuckSpit(m, k2, ok) {
  const dx = m.x - (m.ecoPX ?? m.x), dy = m.y - (m.ecoPY ?? m.y); m.ecoPX = m.x; m.ecoPY = m.y;
  const adj = DIRS.map(([ax, ay]) => ({ x: m.x + ax, y: m.y + ay, front: ax === dx && ay === dy && (dx || dy) })).filter(p => inB(p.x, p.y) && tile(p.x, p.y).t === 'soil').map(p => ({ ...p, t: tile(p.x, p.y) })).filter(p => ok(p.t));
  if (!adj.length) return null;
  adj.sort((a, b) => (b.front ? 1 : 0) - (a.front ? 1 : 0));
  const U = typeof nmEcoU === 'function' ? nmEcoU(m) : 10, mana = k2 === 'mp';   // 琥珀ゴケは3倍
  if (!m.holding) {
    const p = adj.find(q => q.t[k2] >= U); if (!p) return null;
    p.t[k2] = Math.max(0, p.t[k2] - U); m.holding = true; m.lastSuck = p.t; m.hunger = Math.min(100, m.hunger + 4);
    suckFx(p, m, mana, true); return 'suck';
  }
  const k3 = typeof nmSpitKey === 'function' ? nmSpitKey(m, k2) : k2;   // バグゴケ：養分を魔分に化けさせて吐く
  const p = adj.find(q => q.t !== m.lastSuck && q.t[k3] <= PTS_MAX - U); if (!p) return null;
  p.t[k3] = Math.min(PTS_MAX, p.t[k3] + U); m.holding = false;
  if (typeof nmSpitExtra === 'function') nmSpitExtra(m, p.t, k3, U);   // 星雲スライム：養分と魔分の両方
  suckFx(p, m, k3 === 'mp', false); return 'spit';
}
function onStepEcology(m) {
  const inW = isWater(m.x, m.y);
  const S = MONSTERS[m.kind];
  // 蓮の上を通ると知能アップ
  if (G.lotus.has(key(m.x, m.y)) && lotusStage(key(m.x, m.y)) >= 4 && !S.mossLike && S.group !== 'element' && m.smart <= 0) {   /* 満開の蓮だけ・コケとエレメント以外が賢くなる */ m.smart = SMART_TIME; monSay(m, 'lotus', 10); viewer('lotus', 1, 20); fx({ kind: 'bulb', x: m.x, y: m.y, life: 1.0 }); }
  if (passive(m, 'slime') && !inW) G.slime[m.y][m.x] = SLIME_TIME * G.mods.slime;
  if (G.mods.sporeWalk && S.mossLike) for (const o of G.monsters) if (!o.dead && o !== m && manhattan(o, m) <= 2 && o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.03);          // コケLv3〜：金色の粘液を残す
  if (passive(m, 'maxnut')) for (const t of soilAround(m.x, m.y, false)) if (!t.src && !t.wet && t.mana === 0) t.nut = 3;   // コケLv9〜
  if (m.king && S.group === 'moss') for (const t of soilAround(m.x, m.y, false)) if (!t.src && !t.wet && t.mana === 0) t.nut = 3;   // 触れている壁だけ
  if (m.king && S.group === 'bug') for (const t of soilAround(m.x, m.y, true)) if (!t.src && Math.random() < 0.5) t.mana = Math.min(3, t.mana + 1);
  if (S.mossLike) {
    const adj = soilAround(m.x, m.y, false);
    const mult = G.mods.mossBreed;
    const cm = crowdMul(m);
    if (adj.some(t => t.nut >= 1 && !t.wet)) { m.hunger = Math.min(100, m.hunger + 6); m.breed += 5 * mult * cm; }
    // 吸って吐いて（本家仕様）：当たったマスから1（＝濃度10）吸ったら、次に当たったマスへ1吐く → また吸う、を交互に繰り返す（時間や確率では動かない）
    const key2 = S.carriesMana ? 'mp' : 'np';
    const ok = t => !t.wet && !t.src && (S.carriesMana || t.mana === 0);
    ecoQueue(m, key2, ok, () => { m.breed += 8 * mult * cm; });   // 次のマスに着いてから、触れている壁にだけ吸う・吐く
  } else if (m.kind === 'mizugoke') {
    if (inW) { m.hunger = Math.min(100, m.hunger + 5); G.wn[m.y][m.x] = Math.min(10, G.wn[m.y][m.x] + 0.6); m.breed += 6 * G.mods.mossBreed * crowdMul(m); }
  } else if (S.manaEater) {
    // 魔分系：隣の土の魔分を吸って満腹度を回復（たまに魔分Lvを1消費する）
    const ms = soilAround(m.x, m.y, false).filter(t => t.mana > 0);
    if (ms.length) { m.hunger = Math.min(100, m.hunger + 6); if (Math.random() < 0.15) { const q = ms[rnd(ms.length)]; if (q.mp > 320) addMp(q, -30); else q.mana--; } }
  } else if (S.aquatic && inW) {
    m.hunger = Math.min(100, m.hunger + 2);
  }
  honkeStep(m);
}

// 魔物の移動速度：コケ系（全レベル・始原のスライム含む）と水スライム（ミズゴケ）以外は、すべて現在の3分の1
const MON_SLOW_ALL = 3;
const MON_SPEED_EXEMPT = new Set(['moss', 'genshislime', 'mizugoke']);
// レベル連動の移動速度（コケ系以外）：Lv.1＝1.1倍 … Lv.10＝2.0倍（最大レベルが違っても1.1〜2.0に比例配分）
const MON_LV_MAX = 10;
function monLvSpeed(m) {
  const S = MONSTERS[m.kind]; if (!S) return 1;
  if (S.mossLike || S.mossMove) return 1 + Math.max(0, (S.lvl || 1) - 1) * 0.07;   // コケ・エレメント：Lvが上がるほど速く（Lv10で約1.6倍）
  const lv = Math.max(1, Math.min(MON_LV_MAX, EVO[S.group] && (EVO[S.group].fixed || S.group === 'dragon') ? (S.lvl || 1) : ((G.levels && G.levels[S.group]) | 0) + 1));
  return 1.1 + (lv - 1) / (MON_LV_MAX - 1) * 0.9;
}
// コケ・エレメントの絶対ルール：進行方向へまっすぐ進む。正面が壁ならその時だけ左右（両方あれば どちらか）、左右もなければ後ろへ。
// 壁にぶつからずに曲がることは絶対にしない
function straightCrawl(m, pass) {
  const ok = (dx, dy) => { const x = m.x + dx, y = m.y + dy; return y > 0 && inB(x, y) && isPath(x, y) && pass(x, y); };
  if (!m.cdir || !(m.cdir[0] || m.cdir[1])) { const o = DIRS.filter(([dx, dy]) => ok(dx, dy)); m.cdir = o.length ? o[rnd(o.length)] : [1, 0]; }
  let [dx, dy] = m.cdir;
  if (!ok(dx, dy)) {
    const side = [[dy, dx], [-dy, -dx]].filter(([a, b]) => ok(a, b));
    if (side.length) [dx, dy] = side[rnd(side.length)];
    else if (ok(-dx, -dy)) { dx = -dx; dy = -dy; }
    else return null;                                       // 四方ふさがり：その場にとどまる
    m.cdir = [dx, dy];
  }
  if (dx) m.faceR = dx > 0;
  return { x: m.x + dx, y: m.y + dy };
}
function moveMonster(m) {
  const S = MONSTERS[m.kind];
  if (m.holdT > 0) { m.moveT = 0.2; return; }
  if (MONSTERS[m.kind].mountain) { m.moveT = 1; return; }   // 大地母神ガイアは動かない             // ツルハシで突かれて固まっている（5秒）
  if (m.pupa > 0) { m.moveT = 0.5; return; }                // サナギは動かない
  const heroes = allHeroes();
  const C = G.cache || {};
  const alive = list => (list || []).filter(o => !o.dead && o !== m);
  const lv = S.lvl || 0;
  const med = mediumOf(m), pass = passFor(med);
  let next = null, target = null, speedK = 1, decided = false;
  const inW0 = isWater(m.x, m.y);
  // ① 溺れている陸の魔物／干上がった水棲：まず脱出
  if (S.mossLike || S.group === 'element') { next = straightCrawl(m, pass); decided = true; }   // コケ・エレメント：必ずまっすぐ進み、壁にぶつかった時だけ曲がる
  else if (S.horiz) { next = honkeHoriz(m); decided = true; }      // ドラゴン系：横にだけゆっくり歩く
  else if (!S.aquatic && inW0) {
    const f = bfsFind(m, (x, y) => !isWater(x, y), () => true, 12);
    if (f && f.next) { next = f.next; decided = true; }
  } else if (S.aquatic && !inW0 && !m.layEgg && !G.mods.amphib) {
    const f = bfsFind(m, (x, y) => isWater(x, y), () => true, 16);
    if (f && f.next) { next = f.next; decided = true; if (m.seekWater && Math.random() < 0.3) monSay(m, 'hatch', 8); }
  } else if (S.aquatic && inW0) m.seekWater = false;
  // ② 天敵から逃げる（コケ←ムシ／ムシ←空腹のトカゲ）
  if (!decided) {
    let threat = null;
    if (S.mossLike) threat = nearestMon(m, 2, isGroup('bug'));   // トカゲ系はコケを食べないので逃げない
    else if (S.group === 'bug' && lv < 3 && !MONSTERS[m.kind].forbidden) threat = nearestMon(m, 3, o => MONSTERS[o.kind].group === 'lizard' && o.hunger < 70);
    if (threat && m.scared <= 0) {
      const opts = pathNeighbors(m.x, m.y).filter(n => n.y > 0 && pass(n.x, n.y) && manhattan(n, threat) > manhattan(m, threat));
      if (opts.length) {
        next = opts[rnd(opts.length)]; decided = true; speedK = S.mossLike ? 0.8 : 0.85; m.fleeT = 1.2;
        if (Math.random() < 0.08) { monSay(m, 'flee', 10); viewer('flee', 1, 15); }
      }
    }
  }
  // ②' 誘導ツルハシで呼ばれている：その場所へ向かう（着いたら終わり）
  if (!decided && m.lure) {
    if (m.lure.until < G.stageTime || same(m, m.lure)) m.lure = null;
    else { const n = bfsNextM(m, m.lure, pass, 600); if (n) { next = n; decided = true; } else m.lure = null; }
  }
  // ③ 産卵：トカゲは4マス以上の広場に巣、カメは水辺の陸へ上陸
  if (!decided && m.breed >= 100 && canBreed(m.kind) && !nearest(heroes, m, 3)) {
    if (S.group === 'lizard') {
      if (openSpace(m.x, m.y) && !eggAt(m.x, m.y)) {
        const k = key(m.x, m.y), fresh = !G.nests.has(k);
        G.nests.add(k); layEgg(m, 'liz'); if (fresh) monSay(m, 'nest', 6);
        decided = true;
      } else {
        m.nestT = (m.nestT || 0) - 1;
        if (m.nestT <= 0) { m.nestT = 4; m.nestGoal = null; const f = bfsFind(m, (x, y) => openSpace(x, y) && !eggAt(x, y), pass, NEST_SEARCH); if (f) m.nestGoal = f.cell; }
        if (m.nestGoal) { next = bfsNextM(m, m.nestGoal, pass); if (next) decided = true; else m.nestGoal = null; }
        else { monSay(m, 'nonest', 12, 0.5); viewer('nonest', 1, 25); m.breed = 90; }      // 広い部屋がない：卵は産めない
      }
    } else if (S.turtle) {
      if (!m.layEgg) { m.layEgg = true; monSay(m, 'egg', 4); }
      if (shoreCell(m.x, m.y)) { layEgg(m, 'turtle'); m.layEgg = false; m.backToWater = true; monSay(m, 'back', 6, 0.5); decided = true; }
      else {
        const f = bfsFind(m, shoreCell, (x, y) => isWater(x, y), 14);
        if (f && f.next) { next = f.next; decided = true; } else { m.layEgg = false; m.breed = 80; }
      }
    }
  }
  if (!decided) {
    // ④ 目標：勇者・エサ（トカゲは満腹度70%以上ならエサを追わずパトロール）
    if (honkeHold(m, heroes)) { decided = true; next = null; }   // リリス系：射線の通る勇者がいれば、その場で撃ち続ける
    const nBug = (C.cnt && C.cnt.bug) || 0, bugFew = nBug <= 4;   // ムシが少ない時は、よほど飢えていない限り追わない（乱獲防止）
    if (S.carn) target = nearest(heroes, m, 4) || (m.hunger < (nBug <= 2 ? 20 : bugFew ? 40 : 70) && nearestMon(m, SEARCH_RANGE, isBugPreyM)) || null;   // トカゲ系はムシ系だけを狙う
    else if (S.manaEater && Math.random() < 0.7) target = nearest(heroes, m, 5);
    else if (S.herb) target = (lv >= 3 && nearest(heroes, m, 3)) || (m.hunger < 85 && nearestMon(m, SEARCH_RANGE, isMossM)) || null;
    else if (m.kind === 'tadpole' && m.hunger < 85) target = nearestMon(m, SEARCH_RANGE, isKind('mizugoke'));
    else if (S.turtle) target = (lv >= 3 && nearest(heroes, m, 2)) || (m.hunger < 85 && nearestMon(m, SEARCH_RANGE, isKind('mizugoke'))) || null;
    else if (S.aqHunter) target = (lv >= 3 && nearest(heroes, m, 3)) || (m.hunger < 75 && nearestMon(m, SEARCH_RANGE, isKind('tadpole'))) || null;
    { const ht = honkeTarget(m, heroes); if (ht !== undefined) target = ht; }   // スケルトン：エレメントを追う／コケ・エレメントLv8以上：勇者に向かう
    if (S.carn && m.hunger >= 70 && !target && Math.random() < 0.02) monSay(m, 'full', 20);
    if (m.scared > 0) target = null;                         // 驚いている間は目標を忘れる
    m.targetKind = !target ? null : heroes.includes(target) ? 'hero' : 'food';
    const reachOf = t => heroes.includes(t) ? armyRange(m, S.range || 1) : 1;
    if (target) {
      if (manhattan(m, target) <= reachOf(target)) next = null;       // もう射程内／隣にいる
      else next = bfsNextM(m, target, pass, 600);
    }
    if (!next && !(target && manhattan(m, target) <= reachOf(target))) {
      let opts = pathNeighbors(m.x, m.y).filter(n => n.y > 0 && pass(n.x, n.y));
      if (opts.length > 1 && m.prev) opts = opts.filter(n => !same(n, m.prev));
      if (opts.length) next = armyGroupStep(m, opts) || opts[rnd(opts.length)];   // 軍知能Lv2：群れに寄る
    }
  }
  if (decided && !next && S.shooter) { /* 撃っている間は止まる */ }
  { const sr = smartMove(m, heroes, next); if (sr !== undefined) next = sr; }   // 満開の蓮で賢くなった魔物：退いて回復・回り込み・狙い撃ち
  if (next) { m.prev = { x: m.x, y: m.y }; m.x = next.x; m.y = next.y; }
  onStepEcology(m);
  const inW = isWater(m.x, m.y);
  let t = (S.aquatic ? (inW ? S.moveWater : S.moveLand) : S.moveInt * (inW ? DROWN_SLOW : 1)) / MONSTER_SPEED / (m.smart > 0 ? SMART_SPEED : 1) / (m.cheerT > 0 ? 2 : 1);
  if (m.adult) t /= ADULT_SPEED;                          // 羽化した成虫は速い
  const gq = S.group; t /= G.mods.allSpeed * (S.mossLike ? G.mods.mossSpeed : gq === 'lizard' ? G.mods.lizSpeed : gq === 'aqua' || gq === 'turtle' ? G.mods.aquaMul : 1);
  m.moveT = t * speedK / speedMul(m) / (m.initMutant ? INIT_MUT.speed : m.variant === 'fury' ? 1.4 : SPECIAL[m.variant] ? SPECIAL[m.variant].spd : 1) / (m.item === 'dagger' ? 1.15 : 1) / e5AquaSpeed(m);                       // 種族・形態ごとの速さの個性（俊敏タイプ・鈍足タイプ）
  if (!MON_SPEED_EXEMPT.has(m.kind) && !S.mossLike && !S.mossMove) m.moveT *= MON_SLOW_ALL;   // コケ系（全レベル）・水スライム以外は移動速度を3分の1に固定
  m.spdMul = monLvSpeed(m); m.moveT /= m.spdMul;            // コケ系以外：系統レベルに応じて1.1倍〜2.0倍
  m.stepDur = m.moveT;                                      // 描画：次の一歩までの時間をかけて、隣のマスへ滑らかに歩く
}

const DEATH_COLORS = {
  moss: ['#3cc43c', '#c8ffc8'], yawaragoke: ['#9ad02a', '#e8ffb0'], megamoss: ['#e0b020', '#fff4b0'], manamoss: ['#9040c0', '#d0a0ff'],
  bug: ['#c07020', '#f0c040'], oogaji: ['#c02a20', '#ff8060'], ganesha: ['#6a3a8a', '#e0c040'],
  lizard: ['#3a9a3a', '#c8e070'], lizardman: ['#2a6ad0', '#a0d0ff'], dragon: ['#b01020', '#f0c040'],
  skel: ['#f4f4f0', '#b8b8b0'], deathknight: ['#3a3a5a', '#7a7aa0'], demonlord: ['#5a1a6a', '#c060ff'], lilith: ['#c040a0', '#8a40c0'], element: ['#40c0e0', '#a0f0ff'],
  kappagame: ['#4aa84a', '#a0e070'], yoroigame: ['#5a6478', '#c8d0e0'], iwayamagame: ['#7a5a3a', '#c8a870'],
  mizugoke: ['#20a0a0', '#a0ffff'], tadpole: ['#3050a0', '#ffffff'], lore: ['#3a7bff', '#20b0c0'], siren: ['#c040c0', '#ffc0e0'], kraken: ['#c03060', '#ff80a0'],
};
const deathColors = k => DEATH_COLORS[k] || ['#ffffff', '#888888'];
function onMonsterDeath(m) {
  const r = m.deathReason || 'killed';
  specialDeath(m, r);                                       // 退化種の資源・始原のスライムの分裂
  if (r === 'fused' || r === 'culled' || r === 'egg') return;
  if (honkeDeath(m, r)) return;   // 卵になった個体は死骸・養分を残さない
  const S = MONSTERS[m.kind];
  if (r !== 'eaten') {
    burst(m.x, m.y, deathColors(m.kind), 12);
    if (r === 'killed') Sound.play('mDie');
  }
  if (r === 'drown') {                                      // 水責め：体内のエネルギーが紫の魔分になって水と土へ
    const n = Math.min(12, 5 + (S.lvl || 0));
    releaseMana(m.x, m.y, n);
    G.wm[m.y][m.x] += 2;
    burst(m.x, m.y, ['#b060ff', '#e0a0ff', '#ffffff'], 18, false, true);
    fx({ kind: 'aura', x: m.x, y: m.y, life: 0.9, c: '#b060ff' });
    return;
  }
  if (S.mossLike && r !== 'eaten') {
    for (const t of soilAround(m.x, m.y, false)) { if (m.carry <= 0) break; if (!t.wet && !t.src && t.nut < 3) { t.nut++; m.carry--; } }
  } else if (S.herb && (r === 'killed' || r === 'starve')) {
    releaseMana(m.x, m.y, S.manaDrop);                    // 魔分の還元：紫の光の粒になって漂い、周りの土に吸い込まれる
  } else if (m.kind === 'tadpole' && r !== 'eaten') {
    G.wm[m.y][m.x] += 3;                                     // 水に魔分が溶ける
    fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#b060ff' });
  } else if (S.manaEater) {
    releaseMana(m.x, m.y, S.manaDrop);
  } else if (S.carn && (r === 'killed' || r === 'starve')) {
    const nut = Math.random() < 0.5;
    if (nut) {
      for (const t of soilAround(m.x, m.y, true)) if (!t.src) { if (t.nut === 3) addNp(t, 60); else t.nut = Math.min(3, t.nut + 2); }
      fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#40ff60' });
    } else releaseMana(m.x, m.y, m.kind === 'dragon' ? 6 : 4);
  }
}

// ----- 合体進化 -----
function tryFusion() {
  const byGroup = {};
  for (const m of G.monsters) if (!m.dead && !m.king && !m.fusing) (byGroup[MONSTERS[m.kind].group] ||= []).push(m);
  for (const g in byGroup) {
    const list = byGroup[g];
    const need = g === 'moss' || g === 'element' ? Math.max(FUSION.needCrawl, G.mods.fuseNeed) : G.mods.fuseNeed;   // コケ・エレメントは50体で合体
    if (list.length < need) continue;
    let best = null, near = null;
    for (const c of list) {
      const n = list.filter(o => o !== c && Math.hypot(o.x - c.x, o.y - c.y) <= FUSION.radius);
      if (n.length >= need - 1 && (!near || n.length > near.length)) { best = c; near = n; }
    }
    if (!best || Math.random() > FUSION.chance) continue;
    near.sort((a, b) => manhattan(a, best) - manhattan(b, best));
    const eaten = near.slice(0, need - 1);
    for (const o of eaten) {
      o.dead = true; o.deathReason = 'fused';
      fx({ kind: 'absorb', sx: o.rx ?? o.x * CS, sy: o.ry ?? o.y * CS, tx: best.x * CS, ty: best.y * CS, id: o.kind, life: 0.8 });
    }
    best.fusing = true; best.flash = 0.9;
    fx({ kind: 'pillar', x: best.x, y: best.y, life: 1.6 });
    Sound.play('fusionCharge');
    delay(0.85, () => {
      best.fusing = false;
      if (best.dead) return;
      const tier = evoTier(best.kind), from = MONSTERS[best.kind].name;
      best.king = true; best.gen = (best.gen || 1) + eaten.length;
      if (tier >= 0 && !isTerminal(best)) transformMonster(best, treeAt(g, tier + 2 + (Math.random() < 0.5 ? 1 : 0)));   // 一気に+2〜3段階
      applyStats(best); best.hp = best.maxHp; best.hunger = 100;
      shake(10, 0.6); hitstop(0.2);
      burst(best.x, best.y, ['#ffe060', '#ff60ff', '#60ffff', '#ffffff', '#80ff80'], 30, true);
      fx({ kind: 'aura', x: best.x, y: best.y, life: 0.8, c: '#ffe060' });
      Sound.play('fusion');
      maouSay('fusion');
      viewer('fusion', 4); viewer('praise', 2); monSay(best, 'evolve', 0);
      msg(`合体突然変異！ ${eaten.length + 1}体の${EVO[g] ? EVO[g].name : from}が合体して「キング・${MONSTERS[best.kind].name}」（Lv${MONSTERS[best.kind].lvl || '-'}）が誕生した！（${FUSION.passive[g]}）`);
    });
    return;   // 1回の判定で合体は1つまで
  }
}

// ----- 空気中を漂う魔分 -----
function releaseMana(x, y, n) {
  n = n * (G.mods ? G.mods.manaDrop : 1) * (G.eco && G.eco.amphi ? ECO_COMBO.amphi.mul : 1);   // 水陸両用コンボ：魔分+20%
  n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
  if (inB(x, y)) {
    G.cellMana[y][x] += n * 10;
    if (false && G.cellMana[y][x] >= CIRCLE.cellNeed && isPath(x, y) && !circleAt(x, y)) {   /* 本家仕様：魔法陣は魔法陣ブロックとエレメント吸収だけで刻まれる */ G.cellMana[y][x] = 0; makeCircle(x, y, 30, '（倒れた者たちの魔分が結晶化した）'); }
  }
  for (let i = 0; i < n; i++) {
    G.motes.push({ x: x * CS + CS / 2 + (Math.random() - 0.5) * 12, y: y * CS + CS / 2 + (Math.random() - 0.5) * 12,
                   vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, t: 0, absorbAt: 1.5 + Math.random() * 2, life: 10, target: null });
  }
  Sound.play('aura');
}
let manaBlockMsgT = 0;
function updateMotes(dt) {
  manaBlockMsgT -= dt;
  for (const p of G.motes) {
    p.t += dt;
    if (!p.target && !p.circle && !p.core) { const cr = coreNear(p.x, p.y); if (cr) p.core = cr; }
    if (p.core) {                                             // デーモン召喚核へ急速に吸い込まれる
      const tx = p.core.x * CS + 16, ty = p.core.y * CS + 16;
      p.x += (tx - p.x) * Math.min(1, dt * 7); p.y += (ty - p.y) * Math.min(1, dt * 7);
      if (Math.hypot(tx - p.x, ty - p.y) < 4) {
        p.done = true;
        const t = tile(p.core.x, p.core.y);
        if (t.core !== undefined && t.t === 'soil') { const was = t.core; t.core = Math.min(100, t.core + DEMON.perMote); if (was < 100 && t.core >= 100) { Sound.play('circle'); msg('デーモン召喚核の魔分が満タンになった！ ツルハシで叩くとデーモンが誕生する！'); } }
      }
      continue;
    }
    if (!p.target && !p.circle && G.circles.length) {
      const c = G.circles.find(c => c.charge < CIRCLE_CAP && Math.hypot(c.x * CS + 16 - p.x, c.y * CS + 16 - p.y) <= CIRCLE.absorbRange * G.mods.circleRange * CS);
      if (c) p.circle = c;                                    // 磁石のように吸い寄せられる
    }
    if (p.circle) {
      const c = p.circle, tx = c.x * CS + 16, ty = c.y * CS + 16;
      p.x += (tx - p.x) * Math.min(1, dt * 5); p.y += (ty - p.y) * Math.min(1, dt * 5);
      if (Math.hypot(tx - p.x, ty - p.y) < 4) {
        p.done = true;
        if (G.circles.includes(c)) {
          const was = circleRankIdx(c);
          c.charge = Math.min(CIRCLE_CAP, Math.round(c.charge + CIRCLE.perMote * G.mods.circleCharge * wxMul('circle')));   // 赤い月で吸収加速
          const now = circleRankIdx(c);
          if (now > was) { Sound.play('circle'); fx({ kind: 'aura', x: c.x, y: c.y, life: 0.9, c: CIRCLE_RANKS[now].col }); msg(`魔法陣が【${CIRCLE_RANKS[now].name}】に到達！（魔分${c.charge}）${now >= 3 ? ' 豪華なオーラが立ち上る！' : ''}`); }
        }
      }
      continue;
    }
    if (p.target) {                                          // 土へ吸い込まれていく
      p.x += (p.target.x * CS + CS / 2 - p.x) * Math.min(1, dt * 8);
      p.y += (p.target.y * CS + CS / 2 - p.y) * Math.min(1, dt * 8);
      if (p.t > p.absorbAt + 0.35) {
        const t = tile(p.target.x, p.target.y);
        if (t.t === 'soil' && !t.src) {
          const before = t.mana;
          addMp(t, 10);   // 魔分の粒は1粒で魔分+10だけしみ込む
          if (t.mana === 3 && before < 3 && manaBlockMsgT <= 0) { msg('魔分が濃縮されて「魔分ブロック」ができた！ 掘ると強力な魔物が生まれる。'); manaBlockMsgT = 6; }
        }
        p.done = true;
      }
      continue;
    }
    p.vx += (Math.random() - 0.5) * 120 * dt; p.vy += (Math.random() - 0.5) * 120 * dt - 6 * dt;
    p.vx *= 0.97; p.vy *= 0.97;
    const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
    if (isPath(Math.floor(nx / CS), Math.floor(ny / CS))) { p.x = nx; p.y = ny; } else { p.vx *= -0.6; p.vy *= -0.6; }
    if (p.t >= p.absorbAt) {
      const cx = Math.floor(p.x / CS), cy = Math.floor(p.y / CS);
      const cand = DIRS.map(([dx, dy]) => ({ x: cx + dx, y: cy + dy })).filter(c => inB(c.x, c.y) && tile(c.x, c.y).t === 'soil' && !tile(c.x, c.y).src);
      if (cand.length) { p.target = cand[rnd(cand.length)]; }
      else if (p.t > p.life) p.done = true;
      else p.absorbAt += 0.5;
    }
  }
  G.motes = G.motes.filter(p => !p.done);
}

// =====================================================================
//  メイン更新
// =====================================================================
function update(dt) {
  if (G.toast) { G.toast.t -= dt; if (G.toast.t <= 0) G.toast = null; }
  if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
  if (G.paused) return;
  if (G.hitstop > 0) { G.hitstop -= dt; return; }
  if (G.slowT > 0) { G.slowT -= dt; dt *= 0.3; }
  G.bfsBudget = 48;                                          // 経路探索の1フレーム上限（数フレームに分散）
  if (G.pops && G.pops.length > 90) G.pops.splice(0, G.pops.length - 90);   // ダメージ表記・エフェクトの同時上限
  if (G.wcells && G.wcells.length > 480) G.wcells.splice(0, G.wcells.length - 480);
  if (G.ultParts && G.ultParts.length > 240) G.ultParts.splice(0, G.ultParts.length - 240);
  if (G.phase === 'play' && Sound.scene !== 'title') Sound.setScene(G.maou.carried || (G.ura && (G.ura.cd60 || (typeof uraBoostIdx === 'function' && uraBoostIdx() === 2))) ? 'pinch' : 'battle');   // ピンチ曲へ自動切り替え               // 奥義カットイン中は一瞬スローに
  if (G.phase === 'clear') {
    G.clearT -= dt;
    if (G.clearT <= 0) afterClear();
    return;
  }
  if (G.phase !== 'play' && G.phase !== 'prep') return;
  surfUpdate(dt); weatherTick(dt); dmMoodTick(dt); dropsUpdate(dt); lootStep(dt);
  if (G.loseT > 0) { G.loseT -= dt; if (G.loseT <= 0) { G.loseT = 0; if (G.mode === 'ura') uraWin(); else lose(); } return; }   // 裏ストーリーでは魔王連行＝勝利   // 魔王が地上へ連れ出される演出中
  const playing = G.phase === 'play';
  if (G.phase === 'prep' && G.prepStage === 'place') return;   // 魔王設置ターン：時間を止める（魔物・水・卵なども動かない）
  if (G.phase === 'prep' && G.prepStage === 'dig') { G.prepT -= dt; if (G.prepT <= 0) enterPlaceTurn(); }
  if (G.warning > 0) G.warning -= dt;
  if (G.tsunami > 0) G.tsunami -= dt;

  if (playing) G.stageTime += dt;
  G.totalTime += dt;
  G.regenT += dt;
  while (G.regenT >= POWER_REGEN_SEC) { G.regenT -= POWER_REGEN_SEC; G.power++; }

  // 勇者の侵入
  // 勇者の侵入：魔王を設置してから（最初の隊は3秒後、以降は元の時間差で）
  if (playing && G.mode === 'story') {
    const waves = STAGES[G.stageIdx].waves;
    while (G.waveIdx < waves.length && G.stageTime >= waves[G.waveIdx].t - waves[0].t + 3) { spawnParty(waves[G.waveIdx].party, STAGES[G.stageIdx].boss && G.waveIdx === 0); G.waveIdx++; }
  } else if (playing && G.mode === 'endless' && !G.waveSpawned && G.stageTime >= G.waveEnterAt) { spawnParty(genEndlessParty(G.wave), G.wave % 5 === 0); G.waveSpawned = true; }
  // 時間差で起きる技（メテオ・大渦・二連撃）
  for (const d of G.delayed) { d.t -= dt; if (d.t <= 0 && !d.done) { d.done = true; d.fn(); } }
  G.delayed = G.delayed.filter(d => !d.done);
  waveTick(dt); if (G.foodLineT > 0) G.foodLineT -= dt; specialTick(dt); e5Tick(dt); if (G.flashT > 0) G.flashT -= dt;
  // 魔水の流れ・粘液の乾き・蒸気（固定タイムステップでまとめて計算）
  G.waterT += dt; G.splashT -= dt;
  let steps = 0;
  while (G.waterT >= WATER_INTERVAL && steps < 3) {
    G.waterT -= WATER_INTERVAL; steps++;
    if (!G.wqPrev || G.wqPrev.length !== H) G.wqPrev = G.wq.map(r => Float32Array.from(r)); else for (let y = 0; y < H; y++) G.wqPrev[y].set(G.wq[y]);   // 描画で前回→今回を補間するための控え
    waterStep();
    waterCycleStep(); weatherStep(WATER_INTERVAL);         // 水循環（蒸発→結露→雨）と天候の効果
    for (let y = 0; y < H; y++) { const row = G.slime[y]; for (let x = 0; x < W; x++) if (row[x] > 0) row[x] -= WATER_INTERVAL; }
    steamStep(WATER_INTERVAL);
  }
  if (G.waterT > WATER_INTERVAL * 3) G.waterT = 0;          // 処理が追いつかない時は捨てる（重くなっても固まらない）

  updateMotes(dt);
  G.fusionT = (G.fusionT || 0) - dt;
  if (G.fusionT <= 0) { G.fusionT = 1; tryFusion(); }

  // 魔王の衝撃波
  G.shockT -= dt;
  if (playing && G.maou.placed && G.shockT <= 0) {
    const near = allHeroes().filter(h => manhattan(h, G.maou) <= SHOCK_RANGE);
    if (near.length) {
      const once = onceSet();
      pathWave(G.maou, MAOU_SHOCK_WAVE, 'magic', cell => { for (const h of heroesOn(cell)) if (once(h)) { h.stun = SHOCK_STUN; h.hp -= SHOCK_DMG; dmgPop(h, SHOCK_DMG, true); } });
      shake(3, 0.3);
      Sound.play('shock');
      msg('魔王の衝撃波！ 周りの勇者がしびれて動けない！');
      G.shockT = SHOCK_CD[G.shockLv] * G.mods.shockCd;
    }
  }

  // 下準備：毎フレーム1回だけ、種類別の一覧を作る（魔物同士の総当たりを避ける）
  buildGrid();
  const C = G.cache = { aura: [], moss: [], bugPrey: [], mizugoke: [], tadpole: [], ganesha: [], turtle: [], lizard: [], skel: [], mossPred: [], cnt: {} };
  for (const m of G.monsters) {
    if (m.dead) continue;
    const S = MONSTERS[m.kind];
    if (S.aura || (m.king && S.group === 'mana')) C.aura.push(m);
    if (S.mossLike) C.moss.push(m);
    if (m.kind === 'bug' || m.kind === 'oogaji') C.bugPrey.push(m);
    if (m.kind === 'mizugoke') C.mizugoke.push(m);
    if (m.kind === 'tadpole') C.tadpole.push(m);
    if (S.taunt) C.ganesha.push(m);
    if (S.group === 'turtle') C.turtle.push(m);
    if (S.group === 'lizard') C.lizard.push(m);
    if (m.kind === 'skel') C.skel.push(m);
    if (S.group === 'bug') C.mossPred.push(m);   // コケを食べるのはムシ系だけ
    C.cnt[S.group] = (C.cnt[S.group] || 0) + 1;
  }
  if (typeof ecoComboTick === 'function') ecoComboTick(C, dt);
  // 絶滅防止：コケが0体になったら、養分のある土の隣の通路から15秒ごとに1体だけ自然発生
  if (G.phase === 'play' && !C.cnt.moss) {
    G.mossRescueT -= dt;
    if (G.mossRescueT <= 0) { G.mossRescueT = MOSS_RESCUE; mossRescue(); }
  } else G.mossRescueT = MOSS_RESCUE;
  cardWaveEffects(dt);
  G.talkT = (G.talkT || 0) - dt; if (G.talkT <= 0) { G.talkT = 1; checkCrossTalks(); }
  streamTick(dt); uraTick(dt); if (typeof uraPlusUi === "function") uraPlusUi(dt);
  if (G.event) { frenzyTick(dt); eventTick(dt); }                                            // 第四編：名台詞・投げ銭・応援vs実況民ゲージ
  G.seepT = (G.seepT || 0) - dt; if (G.seepT <= 0) { G.seepT = 1; seepStep(); }   // 養分・魔分の拡散（1秒ごと）
  // ムシも全滅したら、コケが十分いる時だけ養分Lv2の土の隣から20秒ごとに1体
  if (G.phase === 'play' && !C.cnt.bug && (C.cnt.moss || 0) >= 10) {
    G.bugRescueT = (G.bugRescueT || 20) - dt;
    if (G.bugRescueT <= 0) { G.bugRescueT = 20; ecoRescue('bug', 2); }
  } else G.bugRescueT = 20;
  // 戦闘
  for (const h of allHeroes()) heroAct(h, dt);
  updateDecoys(dt); updateRevives(dt);
  updateProjectiles(dt); honkeTick(dt); subTick(dt); lotusTick(dt); waterCarryTick(dt);
  for (const m of G.monsters) if (!m.dead) monsterAct(m, dt);

  // 勇者の死亡
  for (const p of G.parties) {
    const before = p.members.length;
    for (const h of p.members) {
      if (h.hp > 0) continue;
      if (G.mode === 'ura' && uraTryRevive(h)) continue;     // 裏ストーリー：不死鳥のカード
      noteKillBy(h.type);                                   // 形態進化の条件（表ストーリーで倒した回数）
      if (G.mode === 'ura' && G.ura && G.ura.mods.deathBomb && !h.oshi) {   // 爆発オチ担当：撃破された瞬間に自爆
        { const k = h.maxHp * 0.4, once = onceSet(); pathWave(h, 1, 'fire', cell => { for (const m of monstersOn(cell)) if (once(m)) hurtMonster(m, k, null, true); }); }
        burst(h.x, h.y, ['#ff8020', '#ffe060', '#202020'], 16); Sound.play('thud');
      }
      h.diedAt = G.stageTime; h.cast = null; h.digging = null; h.crystalSet = null; (p.fallen ||= []).push(h);   // 蘇生の候補
      if (G.mode === 'ura' && G.ura && G.ura.uevent) (G.ura.fallen ||= []).push({ h, p });   // 真・創世の破壊神の完全蘇生用
      G.stats.killed++; lifeKill(); maybeDropLoot(h);   // 低確率で落とし物（装備）
      if (h.streamer || h.oshi) streamDown(h, p);         // 第四編：撃破時の名台詞・弾幕
      if (G.mode === 'story') G.points += h.pts;
      burst(h.x, h.y, [HERO_PAL[h.type].H, HERO_PAL[h.type].B, '#ffffff'], 14);
      Sound.play('heroDie');
      viewer('kill', 1 + rnd(2), 1.2);
      releaseMana(h.x, h.y, 2);
      if (!h.eaten) honkeBones(h);
      heroDeathMana(h);                                     // 倒れた勇者：2〜5の魔分を周り2マスまでの土へ散らす                          // 倒れた勇者の骨（つつくとスケルトン）
      if (h.carrying) {
        h.carrying = false; G.maou.carried = false; maouSay('freed'); viewer('freed', 2);
        msg(h.tired ? `${h.name}は魔王の重さに力尽きた！ 魔王はその場で解放された！` : `${h.name}を倒した！ 魔王はその場で解放された！`);
      } else msg(`${h.name}を倒した！`);
    }
    p.members = p.members.filter(h => h.hp > 0);
    if (before && !p.members.length) onPartyWiped(p);      // 全滅：セーブクリスタルがあればリベンジ予約
    // 撤退判断：勇者は粘り強く、隊としての撤退は「タイムリミット短縮」カードの時だけ（個人の逃走は moveHero で判断）
    if (p.members.length && !p.retreating && !p.members.some(h => h.carrying)) {
      if (G.wmod && G.wmod.retreatHalf && !G.rally && G.stageTime - p.spawnedAt > (G.wmod && G.wmod.retreatHalf ? 45 : RETREAT_TIME)) { if (G.wmod && G.wmod.retreatHalf) p.noVet = true; startRetreat(p, '魔王を見つけられず時間切れで'); }
    }
  }
  G.parties = G.parties.filter(p => p.members.length);
  G.combo.t += dt;
  if (G.comboPop) { G.comboPop.t -= dt; if (G.comboPop.t <= 0) G.comboPop = null; }
  if (G.speech) { G.speech.t -= dt; if (G.speech.t <= 0) G.speech = null; }
  G.idleT -= dt; if (G.idleT <= 0) maouSay('idle');

  // 生態系と移動
  for (const m of G.monsters) if (!m.dead && !(m.hp > 0)) { /* HPが0以下・数値でない（NaN）も撃破扱い */ m.dead = true; m.deathReason = 'killed'; if (G.mode === 'ura' && G.ura) { G.ura.kills++; G.ura.gold = Math.min(finCap(), G.ura.gold + (60 + (G.ura.mods.killGold || 0)) * (G.ura.mods.killGoldMul || 1) * uraBoost().kill); } }
  for (const m of G.monsters) if (!m.dead) ecology(m, dt);
  if ((G.footPrune = (G.footPrune || 0) - dt) <= 0) { G.footPrune = 3; for (const [k, f] of G.foot) if (G.stageTime - f.t > FOOT_TIME) G.foot.delete(k); }   // 古い足跡を消す
  for (const p of G.parties) { for (const h of p.members.slice()) { const ox = h.x, oy = h.y; moveHero(h, p, dt); if (G.phase !== 'play') return; stuckGuard(h, ox, oy, dt); } }
  // 魔王への道がふさがれている：60秒たっても道が見つからない隊はあきらめて帰る（壁は壊さない・勝利扱い）
  G.pathChkT = (G.pathChkT || 0) - dt;
  if (G.pathChkT <= 0) {
    G.pathChkT = 2;
    const mo = G.maou;
    for (const p of G.parties) {
      if (p.retreating || !mo.placed || mo.carried || G.mode === 'ura') { p.noPathT = 0; continue; }
      const L = p.members.find(h => h.entered && h.hp > 0); if (!L) continue;
      if (same(L, mo) || bfsNext(L, mo)) { p.noPathT = 0; continue; }
      p.noPathT = (p.noPathT || 0) + 2;
      if (p.noPathT >= NO_PATH_GIVEUP) { p.noVet = true; p.noPathLeave = true; startRetreat(p, '魔王への道がどうしても見つからず'); }
    }
  }
  // ウェーブ終了判定を厳密に：生きている勇者が1人もいない隊は即座に片付ける
  G.parties = G.parties.filter(p => p.members.some(h => h.hp > 0));
  G.parties = G.parties.filter(p => p.members.length);
  for (const m of G.monsters) {
    if (m.dead || m.engaged || m.fusing || m.frozen > 0 || m.piyo > 0 || m.chew || (m.heldBy && !m.heldBy.dead && m.heldBy.chew)) continue;   // 凍結・ピヨり・噛みつき中（噛まれ中）は歩かない
    if (m.holdT > 0) m.holdT -= dt;                           // ツルハシで突かれて固まっている残り時間
    m.moveT -= dt * honkiRage();
    if (m.moveT <= 0) moveMonster(m);
  }
  for (const m of G.monsters) if (m.dead) onMonsterDeath(m);
  G.monsters = G.monsters.filter(m => !m.dead);

  // 卵の孵化
  for (const e of G.eggs) {
    e.t -= dt;
    if (G.mods.eggWarm && e.type && e.type !== 'bug' && G.monsters.some(o => !o.dead && manhattan(o, e) <= 1)) e.t -= dt;   // 卵の温め
    const k = e.kind || 'bug';
    if (e.type !== 'bug' && e.type && allHeroes().some(h => same(h, e))) {   // 勇者に踏まれると潰れる
      e.done = true; burst(e.x, e.y, ['#f0e8c0', '#ffff80', '#c0a060'], 10); Sound.play('mDie'); viewer('crush', 2, 3);
      msg(`${MONSTERS[k].name}の卵が勇者に踏み潰された！ 奥の安全な部屋に巣を作らせよう。`);
      continue;
    }
    if (e.t <= 0) {
      if (roomFor(k) || e.force) {
        const hs = breedSpot(e) || e;                          // 孵化も混み合ったマスを避けて隣へ
        const c = spawnMonster(e.special || k, hs.x, hs.y); Sound.play('hatch');
        if (c && e.nmId && typeof nmHatch === 'function') nmHatch(c, e);   // 化石の卵：古代種
        if (c && e.evoEgg) { dexUnlock(c.kind); msg(`ピキピキ…パカッ！ 卵から「${MONSTERS[c.kind].name}」が誕生した！（1段階進化）`); }
        if (c && e.variant) { if (e.init) c.initMutant = true; makeVariant(c, e.variant); }   // 謎の卵：異常種が生まれる（初期配置の枠なら控えめな強さ）
        if (e.type === 'turtle') { c.seekWater = true; monSay(c, 'hatch', 6, 0.6); }
        burst(e.x, e.y, ['#ffffff', '#f0e8c0'], 6);
      }
      e.done = true;
    }
  }
  G.eggs = G.eggs.filter(e => !e.done);

  // 解放された魔王は設置した場所へ歩いて戻る
  const mo = G.maou;
  if (mo.placed && !mo.carried && !same(mo, maouHome())) {
    mo.moveT -= dt;
    if (mo.moveT <= 0) { mo.moveT = G.mode === 'ura' && G.ura && G.ura.tStep ? G.ura.tStep * (G.ura.slowK || 1) : 1.2; const n = bfsNext(mo, maouHome()); if (n) { mo.x = n.x; mo.y = n.y; } }
  }

  for (const h of allHeroes()) if (h.bubble) { h.bubble.t -= dt; if (h.bubble.t <= 0) h.bubble = null; }
  for (const e of G.effects) e.life -= dt;
  G.effects = G.effects.filter(e => e.life > 0);

  // クリア判定
  if (!playing) return;
  if (G.mode === 'story') {
    if (G.waveIdx === STAGES[G.stageIdx].waves.length && !G.parties.length && !pendingRevenge()) stageClear();
  } else if (G.mode === 'endless' && G.waveSpawned && !G.parties.length && !pendingRevenge()) stageClear();
}

function stageClear() {
  if (G.event) { eventFinish(true); return; }               // イベント（防衛戦）クリア
  G.phase = 'clear';
  if (G.mode === 'story') markStageClear(G.stageIdx);
  if (G.mode === 'story' && typeof powSavingsOnClear === 'function') powSavingsOnClear(); else payInterest();
  honkeClearEvo();                                          // 本家仕様：ドラゴン系・エレメント系はクリア時に掘りパワーで進化
  viewer('clear', 5 + rnd(4));
  G.clearT = 2.5;
  Sound.stopBgm();
  Sound.play('fanfare');
  maouSay('win');
  const esc = G.roundEscaped ? `（ただし勇者${G.roundEscaped}人に地図を持ち帰られた…）` : '（一人も生かして帰さなかった！）';
  if (G.mode === 'story') msg(`ステージ${G.stageIdx + 1}クリア！${esc}`);
  else {
    const b = depthBonus();
    G.power += b.power; G.stats.depthScore = (G.stats.depthScore || 0) + b.score; G.lastDepthBonus = b;
    msg(`ウェーブ${G.wave}突破！${esc}　魔王の深さ ${b.depth}段目ボーナス：掘パワー+${b.power}・スコア+${b.score}`);
  }
}
function afterClear() {
  if (G.mode === 'story') {
    if (G.stageIdx >= STAGES.length - 1) { markChapterClear(CHAPTERS.length - 1); markStageClear(G.stageIdx); G.phase = 'ending'; saveJSON(STORE_SAVE, null); if (EDITIONS[EDITION].e5) saveJSON(STORE_E5_TITLE, true); showOverlay(); }   // 第五編制覇：称号「生態系の創造主」
    if (chapterOf(G.stageIdx + 1) !== chapterOf(G.stageIdx) || G.stageIdx >= STAGES.length - 1) { const D = shopData(); D.gp = (D.gp | 0) + GLORY_PT_CHAPTER; shopSave(); msg(`🏆 章クリア！ 栄光ポイント+${GLORY_PT_CHAPTER}（所持 ${D.gp}）。ショップで栄光限定ツルハシと交換できます`); }
    if (G.stageIdx < STAGES.length - 1) { G.phase = 'upgrade'; G.lastEvo = null; showOverlay(); }
  } else {
    G.cardChoices = drawCards(3);
    G.phase = 'cards'; showOverlay();
    const top = G.cardChoices.reduce((a, c) => Math.max(a, ['C', 'R', 'S', 'SS', 'SSS'].indexOf(c.r)), 0);
    if (top === 4) { Sound.play('sss'); viewer('sss', 6); }
    else if (top === 3) { Sound.play('evolve'); viewer('ss', 2); }
  }
}
function lose() {
  if (G.event) { eventFinish(false); return; }
  maouSay('lose');
  viewer('lose', 2);
  Sound.stopBgm();
  Sound.play('lose');
  if (G.maou && G.maou.carried && typeof playHangScene === 'function' && G.mode !== 'ura') { G.phase = 'hang'; playHangScene(() => finish(false)); return; }   // お城に吊るされて泣くところまで見せてから結果へ
  finish(false);
}

// ----- 強化メニュー（ストーリー） -----
function upgradeLevel(id) { return id === 'pick' ? G.pickLv : id === 'shock' ? G.shockLv : id === 'lure' ? (G.lureLv | 0) : G.levels[id]; }
function buyUpgrade(id) {
  const lv = upgradeLevel(id);
  const cost = EVO[id] ? EVO_COST[lv] : UPG_COST[lv];
  if (lv >= (EVO[id] ? 9 : 2) || G.points < cost) return;
  G.points -= cost;
  if (id === 'pick') G.pickLv++;
  else if (id === 'shock') G.shockLv++;
  else { G.levels[id]++; dexUnlock(EVO[id].tree[G.levels[id]]); }
  G.lastEvo = id;
  Sound.play(EVO[id] ? 'evolve' : 'card');
  showOverlay();
}
// ----- 章クリア時のオートセーブ -----
const STORE_SAVE = 'dungeonEcoSave_v1';
function autosave(chapter) {
  saveJSON(STORE_SAVE, { chapter, ed: EDITION, diff: G.diff, levels: G.levels, pickLv: G.pickLv, shockLv: G.shockLv, lureLv: G.lureLv | 0, points: G.points,
                         stats: G.stats, totalTime: G.totalTime, veterans: G.veterans.concat(G.pendingVets), mods: G.mods, stock: G.stock, power: G.power, powSpent: G.powSpent || {} });
}
function getSave() {
  const sv = loadJSON(STORE_SAVE, null);
  // オートセーブの互換性チェック：必要な項目が欠けていたり形が違えば「続きから」を出さない（画面が真っ白にならない）
  if (!sv || typeof sv !== 'object' || !DIFFICULTIES[sv.diff]) return null;
  sv.ed = ED_DATA[sv.ed | 0] ? sv.ed | 0 : 0;
  if (!ED_DATA[sv.ed].chapters[sv.chapter]) return null;
  return sv;
}
function continueGame() {
  const sv = getSave();
  if (!sv) return;
  try {
  setEdition(sv.ed);
  newGame('story', sv.diff); G.edition = EDITION;
  Object.assign(G, { levels: { moss: 0, bug: 0, lizard: 0, mana: 0, aqua: 0, turtle: 0, element: 0, skel: 0, dragon: 0, lilith: 0, ...sv.levels }, pickLv: sv.pickLv, shockLv: sv.shockLv, lureLv: sv.lureLv | 0, points: sv.points, stats: sv.stats,
                     totalTime: sv.totalTime, veterans: sv.veterans || [], mods: { ...MODS_DEFAULT, ...(sv.mods || {}) }, stock: sv.stock || G.stock }); syncSkills();
  G.map = buildMap(CHAPTERS[sv.chapter].map);
  G.power = typeof sv.power === 'number' ? sv.power : Math.round(INITIAL_POWER * DIFF().power) + (typeof chapterPow === 'function' ? chapterPow(sv.chapter) : 0);
  G.powSpent = sv.powSpent || {};
  if (!G.stats || typeof G.stats !== 'object') G.stats = { killed: 0, born: 0, escaped: 0 };
  G.veterans = (G.veterans || []).filter(v => v && HERO_TYPES[v.type]);   // 古いセーブの勇者（存在しないジョブ）は捨てる
  startChapter(sv.chapter);
  } catch (e) { console.warn('セーブデータを読み込めなかったので新しく始めます', e); saveJSON(STORE_SAVE, null); startStory(sv.diff in DIFFICULTIES ? sv.diff : 'normal'); }
}
function nextStage() {
  const bonus = Math.round(PICK_BONUS[G.pickLv] * DIFF().refill);
  G.power += bonus;
  hideOverlay();
  const next = G.stageIdx + 1, ci = chapterOf(G.stageIdx), nci = chapterOf(next);
  if (nci !== ci) {
    markChapterClear(ci);                                // 次の章を解放
    chapterReset(nci);                                   // 章が変わる：レベル・所持金はリセット、進化ポイントは前章より50%多く配布
    autosave(nci);                                       // 新しい章へ：自動保存
    startChapter(nci);
    chapterResetNotice(nci);
    msg(`${CHAPTERS[nci].name}へ！ 新しいダンジョンに引っ越した。（オートセーブしました）`);
  } else {
    const n = evolveExisting();
    startStage(next);
    msg(`掘パワーが${bonus}補充された！${n ? ` 生き残っていた魔物${n}体が進化した！` : ''} 準備中：ダンジョンを掘って魔王を設置せよ！`);
  }
}

// ----- 魔界カード（エンドレス） -----
function randomSoil(n, ok) {
  const cells = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const t = tile(x, y); if (t.t === 'soil' && (!ok || ok(t))) cells.push(t); }
  return shuffle(cells).slice(0, n);
}
// 3枚をレアリティ抽選（C40/R30/S18/SS9/SSS3）→ そのレア度から重複なしで1枚ずつ
function rollRarity() {
  let r = Math.random() * 100;
  for (const k of ['SSS', 'SS', 'S', 'R', 'C']) { r -= RARITY[k].rate; if (r < 0) return k; }
  return 'C';
}
function cardUsable(c) {
  const lvMax = g => G.levels[g] >= 9;
  switch (c.no) {
    case 21: return !lvMax('moss'); case 22: return !lvMax('bug'); case 32: case 34: return !lvMax('lizard');
    case 44: return !lvMax('aqua'); case 45: return !lvMax('mana'); case 46: return !lvMax('aqua') || !lvMax('mana');
    case 54: return G.knowledge.deadEnds.size + G.knowledge.traps.size > 0;
  }
  return !(G.cardTaken || {})[c.no] || !ONCE_CARDS.has(c.no);
}
const ONCE_CARDS = new Set([8, 16, 17, 18, 19, 23, 28, 29, 30, 31, 35, 40, 41, 42, 43, 52, 53, 55, 61, 62, 63, 64, 65, 66, 67, 68, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 82, 86, 87, 88, 89, 90, 91, 92, 95, 96, 98, 99, 102, 104, 106, 108, 114, 115]);   // 永続効果は1回だけ
function drawCards(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    let r = rollRarity(), pool = [];
    for (let k = 0; k < 5 && !pool.length; k++) {
      pool = CARDS.filter(c => c.r === r && !out.includes(c) && cardUsable(c));
      if (!pool.length) r = { SSS: 'SS', SS: 'S', S: 'R', R: 'C', C: 'C' }[r];
    }
    if (!pool.length) pool = CARDS.filter(c => !out.includes(c));
    out.push(pool[rnd(pool.length)]);
  }
  return out;
}
function levelUpGroup(g, n) {
  if (!EVO[g] || EVO[g].fixed) return false;                 // 本家仕様の系統（エレメント・スケルトン・ドラゴン・リリス）は強化しない
  const before = G.levels[g];
  G.levels[g] = Math.min(9, G.levels[g] + n);
  for (let l = before + 1; l <= G.levels[g]; l++) dexUnlock(EVO[g].tree[l]);
  return G.levels[g] > before;
}
function summonAt(kind, near, n = 1) {
  const cells = [];
  const c0 = near || deepestPath();
  for (let r = 0; r <= 6 && cells.length < n; r++) for (let y = c0.y - r; y <= c0.y + r; y++) for (let x = c0.x - r; x <= c0.x + r; x++) {
    if (cells.length >= n) break;
    if (isPath(x, y) && y > 0 && !same({ x, y }, ENTRANCE) && !cells.some(c => same(c, { x, y })) && Math.abs(x - c0.x) + Math.abs(y - c0.y) >= (near ? 1 : 0)) cells.push({ x, y });
  }
  return cells.map(c => { const m = spawnMonster(kind, c.x, c.y); m.flash = 0.4; burst(c.x, c.y, ['#ffe060', '#ffffff', '#ff60ff'], 20, false, true); return m; });
}
function deepestPath() { for (let y = H - 1; y > 0; y--) for (let x = 0; x < W; x++) if (isPath(x, y)) return { x, y }; return { x: ENTRANCE.x, y: 1 }; }
const randomPaths = (n, ok = () => true) => shuffle(Array.from({ length: W * H }, (_, i) => ({ x: i % W, y: (i / W) | 0 })).filter(c => c.y > 0 && isPath(c.x, c.y) && !same(c, ENTRANCE) && ok(c))).slice(0, n);
function bloomLotus(n) {
  const cells = randomPaths(n * 4, c => isWater(c.x, c.y) && !G.lotus.has(key(c.x, c.y))).slice(0, n);
  for (const c of cells) { G.lotus.add(key(c.x, c.y)); burst(c.x, c.y, ['#ff90c0', '#ffffff', '#40c060'], 6); }
  return cells.length;
}
function applyCard(c) {
  const M = G.mods, nw = G.nextW;
  switch (c.no) {
    case 1: G.power += 15; break;
    case 2: for (const t of randomSoil(5, t => !t.src && !t.wet)) t.nut = Math.max(t.nut, 1); break;
    case 3: for (const t of randomSoil(5, t => !t.src)) t.mana = Math.max(t.mana, 1); break;
    case 4: G.power += 35; break;
    case 5: for (const row of G.map) for (const t of row) if (t.t === 'soil' && t.nut > 0) { if (t.nut === 3) addNp(t, 100); else t.nut++; } break;
    case 6: for (const row of G.map) for (const t of row) if (t.t === 'soil' && t.mana > 0) { if (t.mana === 3) addMp(t, 100); else t.mana++; } break;
    case 7: placeSprings(2, 16, 35); break;
    case 8: G.power += 70; M.comboWin *= 2; break;
    case 9: for (const t of randomSoil(20, t => !t.src && !t.wet)) { t.mana = 0; t.np = Math.max(t.np, 400); } break;
    case 10: for (const p of randomPaths(25)) releaseMana(p.x, p.y, 3); break;
    case 11: nw.digHalf = 2; break;
    case 12: G.power += 150; for (const row of G.map) for (const t of row) if (t.t === 'soil' && !t.src) { if (t.mana > 0) t.mana = Math.min(3, t.mana + 1); else t.nut = Math.min(3, t.nut + 1); } placeSprings(3, 10, 40); break;
    case 13: case 14: for (const m of G.monsters) if (MONSTERS[m.kind].group === (c.no === 13 ? 'moss' : 'bug')) m.hunger = 100; break;
    case 15: summonAt('moss', { x: ENTRANCE.x, y: 3 }, 5); break;
    case 16: M.mossSpeed *= 1.25; M.mossBreed *= 1.25; break;
    case 17: M.bugBreed *= 1.3; break;
    case 18: M.bugHp *= 1.3; refreshMonsterStats(); break;
    case 19: M.slime *= 1.5; break;
    case 20: for (const m of G.monsters) if (MONSTERS[m.kind].group === 'bug' && !m.dead) { m.pupa = 2 + Math.random() * 2; m.pupaMax = m.pupa; m.pupaEvolve = true; m.adult = false; } break;
    case 21: levelUpGroup('moss', 1); evolveExisting(); break;
    case 22: levelUpGroup('bug', 2); evolveExisting(); break;
    case 23: M.sporeWalk = 1; break;
    case 24: summonAt(EVO.bug.tree[9], null, 1); break;
    case 25: M.lizAtk *= 1.15; refreshMonsterStats(); break;
    case 26: M.lizHp *= 1.2; refreshMonsterStats(); break;
    case 27: M.lizSpeed *= 1.15; break;
    case 28: M.breath *= 1.25; syncSkills(); break;
    case 29: M.lizEgg *= 0.5; M.nest2 = 1; break;
    case 30: M.hunter *= 1.5; break;
    case 31: M.burn *= 2; break;
    case 32: levelUpGroup('lizard', 1); evolveExisting(); break;
    case 33: { const h = G.maou.home || deepestPath(); const cells = randomPaths(60, p => Math.abs(p.x - h.x) + Math.abs(p.y - h.y) <= 3 && !same(p, h)).slice(0, 2);
      for (const p of cells) G.eggs.push({ x: p.x, y: p.y, t: 10, max: 10, kind: 'lizard', special: EVO.lizard.tree[4], type: 'liz' }); break; }
    case 34: levelUpGroup('lizard', 2); evolveExisting(); break;
    case 35: M.lizRage = 1; break;
    case 36: summonAt(EVO.dragon.tree[9], G.maou.home || deepestPath(), 1); break;
    case 37: M.skelHp *= 1.25; refreshMonsterStats(); break;
    case 38: M.aquaMul *= 1.2; refreshMonsterStats(); break;
    case 39: if (!bloomLotus(3)) msg('魔水がないので、ハスの種はまだ眠っている…'); break;
    case 40: M.lullaby *= 1.3; syncSkills(); break;
    case 41: M.manaAtk *= 1.3; refreshMonsterStats(); break;
    case 42: M.turtleDef = 1; M.turtleEgg *= 0.5; break;
    case 43: M.lotusCd = 1; break;
    case 44: levelUpGroup('aqua', 1); evolveExisting(); break;
    case 45: levelUpGroup('mana', 1); evolveExisting(); break;
    case 46: levelUpGroup('mana', 1); levelUpGroup('aqua', 1); evolveExisting(); break;
    case 47: for (const p of randomPaths(2, p => !circleAt(p.x, p.y) && p.y > 5)) makeCircle(p.x, p.y, 100, '（魔法陣マスター）'); break;
    case 48: summonAt(EVO.mana.tree[9], G.maou.home || deepestPath(), 1); summonAt(EVO.aqua.tree[9], G.maou.home || deepestPath(), 1); break;
    case 49: G.stock.mimic += 2; break;
    case 50: G.stock.swamp += 3; break;
    case 51: nw.heroSpeed = (nw.heroSpeed || 1) * 0.85; break;
    case 52: M.mimicPoison = 1; break;
    case 53: M.swampDeep = 1; break;
    case 54: G.knowledge.deadEnds.clear(); G.knowledge.traps.clear(); break;
    case 55: M.barrier = 1; break;
    case 56: nw.statusMul = 1.5; break;
    case 57: nw.priestMp1 = 1; break;
    case 58: for (const m of G.monsters) m.hp = m.maxHp; nw.monAtk = 1.5; break;
    case 59: { const by = {}; for (const m of G.monsters) if (!m.dead && evoTier(m.kind) >= 0) (by[MONSTERS[m.kind].group] ||= []).push(m);
      const gs = Object.keys(by); if (!gs.length) { msg('合体できる魔物がいない…'); break; }
      const g = gs[rnd(gs.length)], list = by[g], best = list[rnd(list.length)];
      for (const o of list.filter(o => o !== best).slice(0, 19)) { o.dead = true; o.deathReason = 'fused'; }
      best.king = true; evolveBy(best, 3); applyStats(best); best.hp = best.maxHp; Sound.play('fusion'); viewer('fusion', 4);
      msg(`奇跡の合体！ ${EVO[g].name}が合体して「キング・${MONSTERS[best.kind].name}」が誕生した！`); break; }
    case 60: for (const g in EVO) levelUpGroup(g, 1); evolveExisting(); G.power += 100; nw.heroHp = (nw.heroHp || 1) * 0.5; break;
    case 61: M.comboWin *= 1.3; break;
    case 62: M.digRefund = 1; break;
    case 63: M.comboBonus *= 2; break;
    case 64: M.mutUp = 1; break;
    case 65: M.nutSplash = 1; break;
    case 66: M.manaDig = 1; break;
    case 67: M.pokeCost *= 0.7; break;
    case 68: M.combo10 = 1; break;
    case 69: nw.comboInf = 1; nw.forceUpper = 1; break;
    case 70: { const rocks = []; for (let y = 2; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (tile(x, y).t === 'rock') rocks.push({ x, y });
      for (const r of shuffle(rocks).slice(0, 5)) { const nt = newTile('soil'); nt.mp = PTS_MAX; G.map[r.y][r.x] = nt; } break; }
    case 71: M.digCost *= 0.8; G.power += 100; break;
    case 72: M.digHeal = 1; break;
    case 73: M.hungerDecay *= 0.77; break;
    case 74: M.mossDouble = 1; break;
    case 75: M.symb = 1; break;
    case 76: M.pupaShield = 1; break;
    case 77: M.eggWarm = 1; break;
    case 78: M.lizStack = 1; break;
    case 79: M.manaDrop *= 2; break;
    case 80: M.noCrowd = 1; break;
    case 81: for (const m of shuffle(G.monsters.filter(m => !m.dead && evoTier(m.kind) >= 0 && evoTier(m.kind) < 9)).slice(0, 5)) evolveBy(m, 1 + rnd(2)); break;
    case 82: M.fuseNeed = 10; break;
    case 83: M.breedAll *= 2; for (const g in EVO) levelUpGroup(g, 1); evolveExisting(); break;
    case 84: for (const m of G.monsters) if (!m.dead) { evolveBy(m, 1); m.hp = m.maxHp; } break;
    case 85: for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (G.wq[y][x] > 0.05) G.wq[y][x] = WATER_CAP; break;
    case 86: M.lotusRate *= 2; break;
    case 87: M.fall *= 1.5; break;
    case 88: M.amphib = 1; break;
    case 89: M.circleRange *= 2; break;
    case 90: M.curseWater = 1; break;
    case 91: M.lotusHeal = 1; break;
    case 92: M.chain = 1; break;
    case 93: { let n = 0; for (let tries = 0; tries < 400 && n < 3; tries++) { const x = 2 + rnd(W - 4), y = 2 + rnd(5); if (tile(x, y).t === 'soil' && !tile(x, y).src) { G.map[y][x] = newTile('path'); G.springs.push({ x, y, left: SPRING_TOTAL * 3 }); n++; } }
      Sound.play('chapun'); break; }
    case 94: M.aquaMul *= 1.5; refreshMonsterStats(); bloomLotus(5); break;
    case 95: M.circleCharge *= 3; M.waterShield = 1; for (const m of G.monsters) m.wsUsed = false; break;
    case 96: M.deepWrath = 1; break;
    case 97: nw.heroSpeed = (nw.heroSpeed || 1) * 0.9; break;
    case 98: M.confuse = 1; break;
    case 99: M.fumble = 1; break;
    case 100: nw.heroAtk = (nw.heroAtk || 1) * 0.8; break;
    case 101: { const cs = randomPaths(5, p => p.y > 3 && !G.monsters.some(m => same(m, p)) && !(G.maou.home && same(G.maou.home, p)) && !tile(p.x, p.y).trap);
      cs.forEach((p, i) => { tile(p.x, p.y).trap = i < 2 ? 'mimic' : 'swamp'; }); break; }
    case 102: M.helpHalf = 1; break;
    case 103: nw.sleepFog = 1; break;
    case 104: M.carry3 = 1; break;
    case 105: G.veterans = []; G.pendingVets = []; G.knowledge.deadEnds.clear(); G.knowledge.traps.clear(); break;
    case 106: M.fear = 1; break;
    case 107: nw.heroHp = (nw.heroHp || 1) * 0.7; nw.heroAtk = (nw.heroAtk || 1) * 0.7; nw.heroSpeed = (nw.heroSpeed || 1) * 0.7; break;
    case 108: M.noRally = 1; break;
    case 109: { const d = Math.random() < 0.7 ? 5 + rnd(36) : -(5 + rnd(16)); G.power = Math.max(0, G.power + d); msg(`博打のツルハシ… 掘パワー${d >= 0 ? '+' : ''}${d}！`); break; }
    case 110: for (const m of G.monsters) m.hunger = Math.max(5, m.hunger / 2); M.allSpeed *= 1.25; M.allAtk *= 1.25; refreshMonsterStats(); break;
    case 111: for (const row of G.map) for (const t of row) if (t.t === 'soil' && t.nut > 0 && !t.src) { t.mp = Math.max(t.mp, t.np); t.np = 0; } G.power += 20; break;
    case 112: for (const row of G.map) for (const t of row) if (t.t === 'soil' && t.mana > 0 && !t.src) { t.np = Math.max(t.np, t.mp); t.mp = 0; } G.power += 20; break;
    case 113: nw.doubleEdge = 1; break;
    case 114: M.berserk = 1; break;
    case 115: M.maouFrail = 1; M.allAtk *= 1.4; refreshMonsterStats(); break;
    case 116: { const cs = randomPaths(10, p => p.y > 2 && !G.monsters.some(m => same(m, p)) && !(G.maou.home && same(G.maou.home, p)) && !G.eggs.some(e => same(e, p)) && !circleAt(p.x, p.y) && !isWater(p.x, p.y));
      for (const p of cs) G.map[p.y][p.x] = newTile('soil'); G.power += 30; break; }
    case 117: for (const m of G.monsters) if (!m.dead) { if (Math.random() < 0.5) evolveBy(m, 2); else m.hunger = 10; } break;
    case 118: nw.retreatHalf = 1; break;
    case 119: { const sss = shuffle(CARDS.filter(o => o.r === 'SSS' && o.no !== 119)).slice(0, 2); for (const o of sss) { applyCard(o); msg(`混沌のルーレット → 「${o.title}」発動！`); } G.power += 100; G.lastRoulette = sss.map(o => o.title); break; }
    case 120: for (const g in EVO) levelUpGroup(g, 2); evolveExisting(); M.elite = 1; M.scoreMul *= 2; break;
  }
  (G.cardTaken ||= {})[c.no] = true;
}
function chooseCard(i) {
  const c = G.cardChoices[i];
  if (!c) return;
  applyCard(c);
  Sound.play(c.r === 'SSS' ? 'sss' : 'card');
  if (c.r === 'SSS' || c.r === 'SS') { viewer('praise', 5 + rnd(3)); shake(6, 0.4); }
  msg(`魔界カード【${c.r}】「${c.title}」を使った！${G.lastRoulette && c.no === 119 ? `（${G.lastRoulette.join('・')}）` : ''}`);
  hideOverlay();
  G.wave++;
  startEndlessWave();
}

// ----- リザルト -----
function rankOf(score, mode) {
  const th = mode === 'endless' ? [24000, 14000, 6000] : [20000, 14000, 8000];
  if (score >= th[0]) return { r: 'S', title: '伝説の破壊神', comment: 'ワシの出番がまったく無かったぞ！ おぬしこそ伝説の破壊神じゃ！ ……ワシ、もう引退してよいか？' };
  if (score >= th[1]) return { r: 'A', title: '一人前の破壊神', comment: 'なかなかやるではないか。次はもっと魔物を増やして、ワシに楽をさせるのじゃ。' };
  if (score >= th[2]) return { r: 'B', title: '見習い破壊神', comment: 'ふむ……ワシ、何度か担がれかけてヒヤッとしたぞ。腰が痛い。' };
  return { r: 'C', title: 'へっぽこ破壊神', comment: 'おぬし……ツルハシの持ち方から練習じゃな。ワシは勇者の背中で景色を楽しんでおったわ。' };
}
function finish(cleared) {
  const s = G.stats;
  let score, extra = {};
  if (G.mode === 'story') {
    const timeBonus = cleared ? Math.max(0, Math.round((4000 - G.totalTime) * 2)) : 0;   // 全8章ぶんの目安時間
    score = s.killed * 100 + Math.min(s.born, 1500) * 3 + G.power * 5 + (cleared ? 6000 : G.stageIdx * 500) + timeBonus - s.escaped * 200;
    extra = { timeBonus, diffMult: DIFF().score };
    score *= DIFF().score;                                   // 破壊神モードは×1.5
  } else {
    const waves = G.wave - 1;
    const best = getBest();
    extra = { waves, best: Math.max(best, waves), newRecord: waves > best };
    if (waves > best && !G.hunt) saveJSON(STORE_BEST, waves);
    if (G.hunt) extra = { waves, best: getHuntBest(), newRecord: false, variants: s.variants || 0 };
    score = Math.max(0, waves * 600 + s.killed * 100 + Math.min(s.born, 1000) * 3 + (s.depthScore || 0) - s.escaped * 100 + (G.hunt ? (s.variants || 0) * HUNT_SCORE : 0)) * DIFF().score;
    extra.diffMult = DIFF().score;
  }
  score = Math.max(0, Math.round(score * (G.mode === 'endless' ? G.mods.scoreMul : 1)));
  if (G.hunt) { extra.newRecord = score > extra.best; if (extra.newRecord) saveJSON(STORE_HUNT, score); extra.best = Math.max(extra.best, score); }
  G.result = { cleared, score, rank: rankOf(score, G.mode), ...extra };
  G.phase = 'result';
  emonScene(cleared ? 'victory' : 'gameover', 6, 0.5);
  showOverlay();
}

// =====================================================================
//  環境・心理戦ギミック
//  デーモン召喚核／節約ボーナス／勇者のキャンプ／魔王タップ衝撃波／ひび割れた岩盤／
//  マグマ・地熱帯・蒸気／埋め戻し／混乱（同士討ち）／古代の呪い石像／魔物の速さの個性
// =====================================================================
// ----- 魔物の速さの個性（基本0.5倍 × 種族・形態ごとの倍率） -----
function speedMul(m) {
  const S = MONSTERS[m.kind], lv = S.lvl || 0, g = S.group;
  if (SPEED_KIND[m.kind]) return SPEED_KIND[m.kind];
  if (g === 'turtle') return 0.65;                                  // 水棲ガメ：重量級
  if (g === 'moss') return lv >= 3 ? 0.7 : 1;                       // メガゴケ以上は鈍足
  if (g === 'bug') return lv >= 3 ? (lv === 5 ? 0.6 : 0.7) : lv === 2 ? 1.1 : 1;   // ガネーシャ・ベヒーモスなど甲殻類は壁役
  if (g === 'lizard') return lv >= 5 ? 1.5 : 1;                     // 高位の竜は空を駆ける
  if (g === 'aqua') return lv >= 4 ? 1.5 : 1;
  if (g === 'mana') return lv >= 4 ? 1.3 : 1;
  return 1;
}
const SPEED_KIND = { lizardman: 1.8, wyvern: 2.0, lore: 1.6, siren: 1.7, lilith: 1.4, element: 1.3, dragon: 0.9, megamoss: 0.7, ganesha: 0.65, behemoth: 0.6, kraken: 1.2 };

// ----- マップの特殊ブロック（ひび割れた岩盤・マグマ・呪い石像） -----
function addSpecialTiles(map, cfg = {}) {
  const free = (x, y) => x > 1 && x < W - 2 && y > 5 && y < H - 2 && map[y][x].t === 'soil' && !map[y][x].src && Math.abs(x - ENTRANCE.x) > 1;
  let n = 0;
  for (let i = 0; i < 400 && n < CRACK.count; i++) {
    const x = 2 + rnd(W - 4), y = 8 + rnd(H - 10);
    if (!free(x, y)) continue;
    const t = newTile('crack'), r = Math.random();
    t.hide = r < 0.45 ? { mp: 600 + rnd(401) } : r < 0.75 ? { src: true } : { np: 600 + rnd(301) };   // 中身：高濃度の魔分／水源／養分
    map[y][x] = t; n++;
  }
  n = 0;
  for (let i = 0; i < 400 && n < HONKE.dragonBlocks; i++) {   // 白黒のドラゴンブロック（掘れない。上下左右を掘り抜くと魔法陣ブロックに）
    const y0 = Math.max(8, Math.floor(H * (HONKE.dragonBlkFrom || 0))), x = 3 + rnd(W - 6), y = y0 + rnd(Math.max(1, H - 4 - y0));
    if (!free(x, y)) continue;
    const t = newTile('rock'); t.dragon = true; map[y][x] = t; n++;
  }
  n = 0;
  const mgN = cfg.magma ?? MAGMA.count, mgFrom = cfg.magmaFrom ?? MAGMA.from;   // 溶岩洞の章はマグマが多い
  for (let i = 0; i < 400 && n < mgN; i++) {
    const x = 2 + rnd(W - 4), y = mgFrom + rnd(H - 2 - mgFrom);
    if (!free(x, y)) continue;
    map[y][x] = newTile('magma'); n++;
  }
  n = 0;
  for (let i = 0; i < 400 && n < TOTEM.count; i++) {
    const x = 2 + rnd(W - 4), y = 12 + rnd(H - 16);
    if (!free(x, y) || map[y][x].totem) continue;
    map[y][x].totem = true; n++;
  }
}
const isMagma = (x, y) => inB(x, y) && tile(x, y).t === 'magma';
function nearMagma(x, y, r = MAGMA.geo) {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (isMagma(x + dx, y + dy)) return true;
  return false;
}

// ----- ひび割れた岩盤を砕く -----
function crackCost() { return G.pickLv >= 1 ? CRACK.costPick : CRACK.cost; }
function breakCrack(x, y) {
  const t = tile(x, y), cost = crackCost();
  if (!pathNeighbors(x, y).length) { msg('通路に隣接していないので、まだ掘れない。'); return false; }
  if (!t.crackSeen) {   // 1回目：隠しブロック発見（掘パワーは使わない）
    t.crackSeen = true;
    burst(x, y, ['#ffffff', '#ffe080', '#a49cb4'], 14, true, true); shake(4, 0.2); hitstop(0.06); Sound.play('clank');
    fx({ kind: 'shock', x, y, life: 0.5 });
    if (typeof popAt === 'function') popAt({ text: '隠しブロック！', x: x * CS + CS / 2, y: y * CS - 4, t: 1.2, color: '#ffe080' });
    msg(`隠しブロックを発見！ 中に何かが眠っている…もう一度掘ると砕ける（掘パワー${cost}）`);
    return true;
  }
  if (G.power < cost) { msg(`ひび割れた岩盤を砕くには掘パワーが${cost}必要です（ツルハシ強化で安くなる）。`); return false; }
  G.power -= cost;
  const nt = newTile('soil');
  let spread = 0;
  if (t.hide) { if (t.hide.np) nt.np = t.hide.np; if (t.hide.src) nt.src = true; }
  G.map[y][x] = nt;
  if (t.hide && t.hide.mp) {   // 隠された魔分配布マス：砕くと周り2マスまでの土へ魔分が配られる
    const cells = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = Math.abs(dx) + Math.abs(dy); if (q < 1 || q > 2 || !inB(x + dx, y + dy)) continue; const o = tile(x + dx, y + dy); if (o.t === 'soil' && !o.src) cells.push(o); }
    const total = Math.round(t.hide.mp * 0.5); if (cells.length) { const each = Math.round(total / cells.length / 10) * 10 || 10; for (const o of cells) addMp(o, each); spread = each; }
    releaseMana(x, y, 4); fx({ kind: 'aura', x, y, life: 1, c: '#c060ff' });
  }
  burst(x, y, ['#54545e', '#9a9aa8', '#ffffff', '#ffe080'], 18, true, true); shake(6, 0.3); Sound.play('clank');
  const what = nt.src ? '水源' : spread ? `魔分配布マス（周りの土に魔分+${spread}ずつ）` : `濃縮された養分（${Math.round(nt.np)}）`;
  msg(`ひび割れた岩盤を砕いた！ 中から${what}が現れた！（掘パワー-${cost}）`);
  return true;
}

// ----- デーモン召喚核 -----
// 魔分100以上の土1マスの上下左右をすべて通路にすると、その土が「デーモン召喚核」に変わる
function checkCoresAround(x, y) {
  for (const [dx, dy] of [[0, 0], ...DIRS]) {
    const cx = x + dx, cy = y + dy;
    if (!inB(cx, cy)) continue;
    const t = tile(cx, cy);
    if (t.t !== 'soil' || t.src || t.wet || t.core !== undefined || !(t.mp >= DEMON_BLK.minMp) || t.np > DEMON_BLK.maxNp || t.mp >= HONKE.mana.dragon) continue;   // 魔分500以上はドラゴンの土（魔法陣にはならない）   // 濃い紫（魔分100以上・養分ほぼなし）の土だけ
    if (DIRS.every(([ex, ey]) => isPath(cx + ex, cy + ey))) {
      t.core = 0;
      fx({ kind: 'aura', x: cx, y: cy, life: 1.0, c: '#c040ff' }); burst(cx, cy, ['#c060ff', '#ffffff', '#8020c0'], 16, false, true);
      Sound.play('circle'); viewer('demon', 1, 4); maouSay('circle');
      msg(`魔分${Math.round(t.mp)}の土が1マスだけ残った！ 掘ると魔法陣（魔分${Math.round(t.mp)}）が刻まれる。魔法陣をツルハシで突くとデーモン召喚`);
    }
  }
}
function coreNear(px, py) {   // 魔分パーティクルを吸い込む召喚核（ピクセル座標から）
  const cx = Math.floor(px / CS), cy = Math.floor(py / CS), r = DEMON.range;
  let best = null, bd = Infinity;
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if (!inB(x, y)) continue;
    const t = tile(x, y);
    if (t.core === undefined || t.core >= 100 || t.t !== 'soil') continue;
    const d = Math.abs(x - cx) + Math.abs(y - cy);
    if (d <= r && d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}
// 1マスだけ残した魔分の土を掘る：必ず魔法陣になり、魔分の数値に見合ったデーモンが現れる（数の上限・魔法陣の数の上限は無視）
// 1マスだけ残した濃い紫の土を掘る → 魔法陣が刻まれるだけ（デーモンは出ない）。魔法陣をツルハシで突くと、その時の魔分でデーモン召喚
const DEMON_BLK = { minMp: 100, maxNp: 20 };
function coreSummon(x, y, t) {
  const mp = Math.max(1, Math.round(t.mp));
  digCell(x, y, false);
  const c = makeCircle(x, y, mp, `（1マスだけ残した魔分${mp}の土を掘った）`);
  if (c) c.charge = mp;
  fx({ kind: 'aura', x, y, life: 1.2, c: '#ff40ff' }); burst(x, y, ['#ff40ff', '#ffffff', '#6020c0'], 20, true, true); shake(5, 0.3);
  msg(c ? `魔法陣（魔分${mp}）が刻まれた！ ツルハシで突くと、今の魔分に見合ったデーモンを召喚できる` : '魔法陣を刻む場所がない（魔法陣が多すぎる）');
  return true;
}
function summonDemon(x, y, t) {
  const bonus = ptsBonus(t.mp);
  const kind = EVO.mana.tree[Math.min(9, Math.max(2, G.levels.mana + 2 + bonus))];
  digCell(x, y, false);
  const m = spawnMonster(kind, x, y); m.flash = 0.6; m.hunger = 100;
  fx({ kind: 'shock', x, y, life: 0.8, big: true }); fx({ kind: 'aura', x, y, life: 1.2, c: '#ff40ff' });
  burst(x, y, ['#ff40ff', '#ffffff', '#6020c0', '#ffe060'], 40, true, true); shake(12, 0.7); hitstop(0.2);
  Sound.play('sss'); viewer('demon', 1); viewer('praise', 5); maouSay('fusion');
  msg(`デーモン召喚！ 召喚核から「${MONSTERS[kind].name}」（Lv${MONSTERS[kind].lvl}）が現れた！`);
  return true;
}

// ----- 節約ボーナス（利子） -----
function payInterest() {
  const n = Math.min(SAVE_INTEREST_MAX, Math.floor(G.power * SAVE_INTEREST));
  G.power += n; G.lastInterest = n;
  if (n > 0) msg(`節約ボーナス：残った掘パワーの20%（+${n}）が上乗せされた！`);
  return n;
}

// ----- 魔王タップ：魔界の衝撃波 -----
function maouTap() {
  const mo = G.maou;
  if (G.phase !== 'play' || !mo.placed || mo.carried) return false;
  if ((G.maouTaps || 0) >= MAOU_TAP.max) { msg(`魔王の怒りはこのウェーブではもう使えない（最大${MAOU_TAP.max}回）。`); return true; }
  if (G.power < MAOU_TAP.cost) { msg(`魔王の怒りには掘パワーが${MAOU_TAP.cost}必要です。`); return true; }
  G.power -= MAOU_TAP.cost; G.maouTaps = (G.maouTaps || 0) + 1;
  // 紫の衝撃波：魔王のマスから通路を伝って1マスずつ広がり、届いた勇者だけを吹き飛ばす
  let n = 0; const once = onceSet();
  const cells = pathWave(mo, MAOU_TAP_WAVE, 'magic', cell => {
    for (const h of heroesOn(cell)) if (once(h)) {
      n++;
      for (let i = 0; i < 2; i++) { const nx = bfsNext(h, ENTRANCE); if (nx && nx.y > 0) { h.x = nx.x; h.y = nx.y; } }
      h.stun = Math.max(h.stun, MAOU_TAP.stun); hurtHero(h, 12); setBubble(h, 'q', 1.5);
    }
  }, { sound: 'shock' });
  const maxD = cells.reduce((a, q) => Math.max(a, q.d), 0);
  burst(mo.x, mo.y, ['#b040ff', '#ffffff', '#ff60ff'], 14, false, true); shake(4, 0.4);
  Sound.play('shock'); maouSay('flee'); emonScene('ultimate', 2, 0.6);
  msg(`魔王の怒り！ 紫の衝撃波が通路を伝って広がる！（残り${MAOU_TAP.max - G.maouTaps}回・掘パワー-${MAOU_TAP.cost}）`);
  delay(maxD * WAVE_STEP + 0.1, () => msg(`魔王の怒り：勇者${n}人を吹き飛ばした！`));
  return true;
}

// ----- 埋め戻し -----
// 埋め戻した後も、入り口とダンジョン内の勇者全員が魔王（連行中は入り口）までたどり着けるか。たどり着けなくなるなら埋め戻せない
function fillCutsOff(x, y) {
  const mo = G.maou; if (!mo || !mo.placed) return false;               // 魔王を置く前は判定しない（設置する時に入り口からつながっている必要がある）
  const goal = mo.carried ? ENTRANCE : mo;
  const seen = new Uint8Array(W * H), q = [goal.x + goal.y * W]; seen[q[0]] = 1;
  for (let i = 0; i < q.length; i++) { const k = q[i], cx = k % W, cy = (k / W) | 0;
    for (const [dx, dy] of DIRS) { const nx = cx + dx, ny = cy + dy; if (!inB(nx, ny) || (nx === x && ny === y)) continue; const n = nx + ny * W; if (seen[n] || !(isPath(nx, ny) || (nx === ENTRANCE.x && ny === ENTRANCE.y))) continue; seen[n] = 1; q.push(n); } }
  const srcs = [ENTRANCE, ...allHeroes()];
  return srcs.some(o => !seen[o.x + o.y * W]);
}
function backfill(x, y) {
  if (!(G.phase === 'play' || G.phase === 'prep')) return false;
  const mo = G.maou;
  const bad = !isPath(x, y) ? '通路ではない' : y <= 1 || same({ x, y }, ENTRANCE) ? '入り口は埋められない'
    : mo.placed && same(mo, { x, y }) ? '魔王がいる' : G.monsters.some(m => !m.dead && same(m, { x, y })) || allHeroes().some(h => same(h, { x, y })) ? '魔物や勇者が重なっている'
    : G.eggs.some(e => same(e, { x, y })) || circleAt(x, y) || (G.totems || []).some(t => same(t, { x, y })) || tile(x, y).trap ? '卵・魔法陣・罠・石像がある' : null;
  if (bad) { msg(`ここは埋め戻せない（${bad}）。`); return false; }
  if (fillCutsOff(x, y)) { msg('ここは埋め戻せない（魔王までの道がふさがって、勇者と魔王が分断されてしまう）。'); Sound.play('puzzled'); popAt({ text: '道がふさがる', x: x * CS + CS / 2, y: y * CS - 4, t: 1.0, color: '#ff9a7a' }); return false; }
  if (G.power < FILL_COST) { msg(`埋め戻しには掘パワーが${FILL_COST}必要です。`); return false; }
  G.power -= FILL_COST;
  G.map[y][x] = newTile('soil'); G.wq[y][x] = 0; G.fall[y][x] = 0;
  burst(x, y, ['#7a5230', '#5a3a20', '#a07040'], 12, true, true); Sound.play('thud'); shake(3, 0.15);
  msg(`通路を埋め戻した（掘パワー-${FILL_COST}）。水をせき止めたり、退路を塞いだりできる。`);
  return true;
}

// ----- マグマ×魔水 → 蒸気（霧） -----
function steamStep(dt) {
  if (!G.steam) G.steam = new Map();
  for (const [k, t] of G.steam) { const v = t - dt; if (v <= 0) G.steam.delete(k); else G.steam.set(k, v); }
  if (!G.magmaList || G.magmaRef !== G.map) { G.magmaRef = G.map; G.magmaList = []; G.totems = []; G.steam.clear(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (isMagma(x, y)) G.magmaList.push({ x, y }); }
  for (const mg of G.magmaList) for (const [dx, dy] of DIRS) {
    const x = mg.x + dx, y = mg.y + dy;
    if (!inB(x, y) || G.wq[y][x] < WET_LEVEL) continue;
    evaporate(x, y, G.wq[y][x]); G.wq[y][x] = 0;                      // 魔水が蒸発する（蒸気は上昇して天井で結露する）
    for (let sy = y - MAGMA.steam; sy <= y + MAGMA.steam; sy++) for (let sx = x - MAGMA.steam; sx <= x + MAGMA.steam; sx++)
      if (inB(sx, sy) && Math.abs(sx - x) + Math.abs(sy - y) <= MAGMA.steam && isPath(sx, sy)) G.steam.set(key(sx, sy), MAGMA.steamTime);
    if (dmCool('steam', 1.5)) { Sound.play('jyu'); fx({ kind: 'aura', x, y, life: 0.6, c: '#ffffff' }); viewer('steam', 1, 8); }
    if (dmCool('steamMsg', 10)) msg('ジュワッ！ 魔水がマグマに触れて白い蒸気が立ち込めた！ 中の勇者は方向感覚を失う。');
  }
}
const inSteam = (x, y) => G.steam && G.steam.has(key(x, y));

// ----- 古代の呪い石像 -----
function exposeTotem(x, y) {
  (G.totems ||= []).push({ x, y, hp: TOTEM.hp, maxHp: TOTEM.hp, phase: Math.random() * 6 });
  fx({ kind: 'aura', x, y, life: 1.0, c: '#80ff80' }); burst(x, y, ['#8a8a80', '#c0c0b0', '#80ff80'], 16, true, true);
  Sound.play('circle'); shake(5, 0.3);
  msg(`古代の呪い石像が姿を現した！ 周囲${TOTEM.range}マスの勇者の攻撃力が下がる（勇者に壊されるまで）`);
}
function hurtTotem(t, dmg) {
  t.hp -= dmg; dmgPop(t, dmg, false); fx({ kind: 'hit', x: t.x, y: t.y, life: 0.2, c: '#c0c0b0' });
  if (t.hp <= 0) {
    burst(t.x, t.y, ['#8a8a80', '#c0c0b0', '#404040'], 20, true, true); Sound.play('clank');
    msg('古代の呪い石像が勇者に破壊された…');
    G.totems = G.totems.filter(o => o !== t);
  }
}
// 勇者が近くの石像を攻撃する（魔物がいない時）
function heroHitTotem(h) {
  if (!G.totems || !G.totems.length) return false;
  const r = h.role === 'melee' ? 1 : (h.range || 2);
  const t = G.totems.find(o => manhattan(o, h) <= r);
  if (!t) return false;
  hurtTotem(t, h.atk * heroAtkMul(h)); h.atkT = h.atkInt; h.atkAnim = 0.2;
  return true;
}

// ----- 混乱：一番近い仲間を攻撃する -----
const isConfused = h => h.st && h.st.confuse > 0;
function confusedAttack(h) {
  const r = h.role === 'melee' ? 1 : (h.range || 2);
  let t = null, bd = 99;
  for (const o of allHeroes()) if (o !== h && manhattan(o, h) <= r && manhattan(o, h) < bd) { bd = manhattan(o, h); t = o; }
  if (!t) return false;
  hurtHero(t, h.atk * 0.8); h.atkT = h.atkInt; h.atkAnim = 0.2;
  fx({ kind: 'hit', x: t.x, y: t.y, life: 0.2, c: '#ff80ff' }); Sound.play('hit');
  viewer('confuse', 1, 3);
  return true;
}
function confuseHero(h) {
  if (isConfused(h)) return;
  if (inquisitorBlock(h, 'confuse')) return;                 // 異端審問官：混乱・魅了も無効
  giveStatus(h, 'confuse', CONFUSE_TIME); setBubble(h, 'q', 1.2);
  viewer('confuse', 1, 4);
  msg(`${h.name}は混乱した！ 仲間に襲いかかる！`);
}

function endCamp(h) { h.camp = false; h.lastHit = G.stageTime; }

// ----- 進行不能の防止：10秒以上まったく動けない勇者を救出する -----
// 勇者は立ち止まらない：同じマスに2秒以上いたら（気絶・眠り・詠唱・焚き火の休憩中を除く）、魔王（連行中は出口）へ向かって1歩進む
const HERO_KEEP_MOVING = 2;
function heroNudge(h) {
  const mo = G.maou, goal = h.carrying ? ENTRANCE : mo && mo.placed && !mo.carried ? mo : null;
  let n = goal ? bfsNext(h, goal) : null;
  if (!n || (n.x === h.x && n.y === h.y)) { const ns = pathNeighbors(h.x, h.y).filter(c => c.y > 0 && !(h.prev && c.x === h.prev.x && c.y === h.prev.y)); n = ns.length ? ns[rnd(ns.length)] : pathNeighbors(h.x, h.y).filter(c => c.y > 0)[0]; }
  if (!n || (n.y <= 0 && !h.carrying)) return false;
  if (typeof mountainAt === 'function' && mountainAt(n.x, n.y)) return false;
  if (typeof heroBlocked === 'function' && heroBlocked(n.x, n.y)) return false;   // 魔物のいるマスへは進めない（倒すまでその場で戦う）   // 大地母神ガイアのマスへは入らない（その場で攻撃して突破する）
  h.prev = { x: h.x, y: h.y }; h.x = n.x; h.y = n.y; h.rx = undefined; h.ry = undefined; h.moveT = Math.max(h.moveT || 0, 0.3);
  return true;
}
function stuckGuard(h, ox, oy, dt) {
  if (!h.entered || h.hp <= 0 || h.x !== ox || h.y !== oy || h.camp || h.stun > 0 || isAsleep(h) || h.cast || h.digging || h.crystalSet) { h.stillT = 0; h.nudgeT = 0; return; }
  h.nudgeT = (h.nudgeT || 0) + dt;
  if (h.nudgeT >= HERO_KEEP_MOVING) { h.nudgeT = 0; if (heroNudge(h)) { h.stillT = 0; return; } }
  if (h.haltT > 0) { h.stillT = 0; return; }
  h.stillT = (h.stillT || 0) + dt;
  if (h.stillT < 10) return;
  h.stillT = 0;
  // 入り口とつながっている通路を調べ、閉じ込められていたら一番近いつながった通路へ脱出させる
  const seen = new Set([key(ENTRANCE.x, ENTRANCE.y)]), q = [ENTRANCE];
  for (let i = 0; i < q.length; i++) for (const n of pathNeighbors(q[i].x, q[i].y)) { const k = key(n.x, n.y); if (!seen.has(k)) { seen.add(k); q.push(n); } }
  if (!seen.has(key(h.x, h.y))) {
    let best = null, bd = Infinity;
    for (const c of q) { const d = manhattan(c, h); if (d < bd) { bd = d; best = c; } }
    if (best) { h.x = best.x; h.y = best.y; h.rx = undefined; msg(`${h.name}は閉じ込められていた通路から脱出した！`); }
  } else if (h.mode === 'tunnel') h.mode = 'explore';     // 壁は掘らない：探索で別の通路を探す
  h.dir = [0, 1];
}

// =====================================================================
//  異常種（突然変異のレア個体）／間引き（ツルハシ潰し）／養分・魔分の拡散と「養分ダム」
// =====================================================================
// ----- 異常種：誕生・進化した時の環境ストレスで、一定確率で変異体になる -----
//  aqua … 魔水変異（魔水のマスで誕生・進化）：蒼白〜紫。溺れない・HP×1.2
//  fury … 過密・飢餓変異（周囲1マスに5体以上 or 飢餓から捕食直後に進化）：赤黒。攻撃力・移動速度×1.4
//  gold … 高濃度マナ変異（濃度900以上の土から誕生）：黄金。周囲2マスの味方の攻撃力×1.2
const VARIANT = {
  aqua: { name: '魔水変異', tag: '蒼', rate: 0.07, text: '魔水で生まれた蒼白の変異体。溺れず、HPが1.2倍' },
  fury: { name: '凶暴変異', tag: '紅', rate: 0.08, text: '過密や飢餓で狂った赤黒い変異体。攻撃力・移動速度が1.4倍' },
  gold: { name: '黄金変異', tag: '金', rate: 0.10, text: '高濃度の土から生まれた黄金の変異体。周囲2マスの味方の攻撃力×1.2' },
  // 上位変異（第二編・第三編で出現）
  abyss: { name: '深淵変異', tag: '深', rate: 0.05, upper: true, text: '魔界の深淵で目覚めた漆黒の上位変異体。HP×1.6・攻撃力×1.5、毎秒HPが2%再生' },
  holy:  { name: '神威変異', tag: '神', rate: 0.05, upper: true, text: '神界の光を浴びた白金の上位変異体。HP×1.5・攻撃力×1.3、周囲2マスの味方を毎秒3%回復' },
};
// 上位変異の特別な名前（最上位の種族だけ別名になる）
const UPPER_NAMES = { abyss: { dragon: '古代竜', demonlord: 'アークデーモン', kraken: '深淵の主', iwayamagame: '深淵の霊亀' },
                      holy:  { dragon: '神竜', demonlord: '熾天魔王', kraken: '天海の主', iwayamagame: '天の霊亀' } };
const VARIANT_CONC = 900;
// 初期配置（封印・謎の卵）の異常個体：通常種よりほんの少しだけ強い（序盤の足止めエース役）
const INIT_MUT = { hp: 1.2, atk: 1.15, speed: 1.05 };
// 初期の異常個体の成長：捕食1回＝1、満腹（70以上）で20秒過ごすと＋1。3たまるごとに1段階進化（今の種族Lv＋2段階まで）
const INIT_GROW_NEED = 3, INIT_GROW_FED = 60,   /* 3分の1に（20→60秒） */ INIT_GROW_AHEAD = 2;
function initMutantTick(m, dt) {
  if (m.pupa > 0 || evoEggGroup(m)) return;              // ドラゴン系・デーモン系の異常個体は「卵化→孵化」で進化させる
  if (m.hunger >= 70) { m.fedT = (m.fedT || 0) + dt; if (m.fedT >= INIT_GROW_FED) { m.fedT = 0; m.growth = (m.growth || 0) + 1; } }
  if ((m.growth || 0) < INIT_GROW_NEED) return;
  const g = MONSTERS[m.kind].group, t = evoTier(m.kind);
  if (t < 0 || !EVO[g] || t >= Math.min(9, G.levels[g] + INIT_GROW_AHEAD)) { m.growth = INIT_GROW_NEED; return; }   // 種族を進化させるとさらに育てられる
  m.growth -= INIT_GROW_NEED;
  if (evolveBy(m, 1)) {
    m.hunger = 100;
    G.toast = { text: `初期の異常個体が成長！ ${variantName(m)}（Lv${evoTier(m.kind) + 1}）`, t: 2.4 };
    msg(`エサをたっぷり食べた異常個体が成長した！ ${variantName(m)}（Lv${evoTier(m.kind) + 1}）`);
    Sound.play('evolve');
  }
}
const VARIANT_COL = { aqua: '#80c0ff', fury: '#ff2040', gold: '#ffe060', abyss: '#b040ff', holy: '#fff8d0', kaii: '#b040ff', kyoka: '#ff2030', daten: '#ffd040', taika: '#80e8ff' };
const HUNT_RATE = 3, HUNT_SCORE = 400;               // 突然変異ハント編：異常種の発生率3倍・1体ごとにスコア+400   // 高濃度マナ変異が起きる濃度
const variantStore = (() => { const v = loadJSON('dungeonEcoVariant_v1', {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })();
function recordVariant(kind, v) {
  const r = variantStore[kind] || (variantStore[kind] = {});
  r[v] = (r[v] || 0) + 1;
  saveJSON('dungeonEcoVariant_v1', variantStore);
  const dk = `var:${kind}|${v}`;
  if (dexEd[dk] === undefined && G.mode === 'story') { dexEd[dk] = EDITION; saveJSON(STORE_DEX_ED, dexEd); }   // 図鑑：初登場の編
}
// どの変異の条件を満たしているか（複数なら確率の高い順に判定）
function rollVariant(m, ctx = {}) {
  if (m.variant || MONSTERS[m.kind].forbidden) return null;
  const sv = rollSpecial(m, ctx); if (sv) return sv;        // 特殊変異（怪異・凶禍・堕天）
  const cands = [];
  if (ctx.pts >= VARIANT_CONC) cands.push('gold');
  if ((G.monsters.length > 0 && monstersNear(m.x, m.y, 1).filter(o => o !== m).length >= 5) || (ctx.evolve && m.starvedEat > 0)) cands.push('fury');
  if (isWater(m.x, m.y)) cands.push('aqua');
  if (G.mode === 'story' && ED().upper && (ctx.evolve || ctx.pts >= 600)) cands.unshift(ED().upper);   // 第二編：深淵変異／第三編：神威変異
  for (const v of cands) if (Math.random() < VARIANT[v].rate * (G.hunt ? HUNT_RATE : 1) * wxMul('variant') * (G.alchemy ? 0.5 : 1)) { makeVariant(m, v); return v; }
  return null;
}
function makeVariant(m, v) {
  m.variant = v;
  applyStats(m); m.hp = m.maxHp;
  recordVariant(m.kind, v);
  G.stats.variants = (G.stats.variants || 0) + 1;
  dmMood('hype', 3);
  pipEvent('variant', m.x, m.y, `突然変異！${VARIANT[v].name}`, m);
  fx({ kind: 'aura', x: m.x, y: m.y, life: 1.0, c: VARIANT_COL[v] || '#80c0ff' });
  burst(m.x, m.y, v === 'gold' ? ['#ffe060', '#ffffff'] : v === 'fury' ? ['#ff2040', '#200000'] : v === 'abyss' ? ['#b040ff', '#200030', '#ff40c0'] : v === 'holy' ? ['#ffffff', '#fff0a0', '#80ffff'] : ['#a0d0ff', '#c080ff'], v === 'abyss' || v === 'holy' ? 28 : 16);
  Sound.play('evolve');
  G.toast = { text: `${VARIANT[v].special ? '特殊変異' : VARIANT[v].upper ? '上位変異' : '突然変異'}発生！ ${variantName(m)}`, t: 2.4 };
  viewer('mutant', 3);
  if (VARIANT[v].special) { emonScene('mutation', 2, 0.6); Sound.play('gyuon'); fusionComments(2); }   // 怪異・凶禍・堕天の発生は熱いコメント
  msg(`突然変異発生！ ${variantName(m)}（${VARIANT[v].name}）が生まれた！ ${VARIANT[v].text}`);
}
const upperName = (kind, v) => (UPPER_NAMES[v] && UPPER_NAMES[v][kind]) || (v === 'abyss' ? '深淵の' : v === 'holy' ? '神威の' : '') + MONSTERS[kind].name;
const variantName = m => m.variant ? `【${VARIANT[m.variant].tag}】${VARIANT[m.variant].upper ? upperName(m.kind, m.variant) : MONSTERS[m.kind].name}` : MONSTERS[m.kind].name;
// 上位変異の毎フレーム処理
function upperVariantTick(m, dt) {
  if (m.variant === 'abyss') { if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.02 * dt); }
  else if (m.variant === 'holy') { for (const o of monstersNear(m.x, m.y, 2)) if (!o.dead && o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.03 * dt); }
}

// ----- 間引き：ツルハシで自分の魔物を潰し、体内の養分・魔分を周りの土へ還す -----
const CULL_MANA = new Set(['element', 'lilith', 'dragon', 'mana', 'skel', 'turtle']);   // 魔分の土から生まれる系統（それ以外は養分）
function cullMonster(m) {
  if (!m || m.dead) return false;
  const S = MONSTERS[m.kind], lv = S.lvl || 1;
  // 間引き：生まれた元の種類（魔分の魔物は魔分、養分の魔物は養分）を、Lv1なら1を1マスに、Lv2なら10、Lv3以上はLv×10を周りの土へ振り分ける
  const manaBorn = CULL_MANA.has(S.group) || /mana/.test(m.kind), key = manaBorn ? 'mp' : 'np', label = manaBorn ? '魔分' : '養分';
  const total = lv <= 1 ? 1 : lv === 2 ? 10 : lv * 10;
  let soils = soilAround(m.x, m.y, true).filter(t => !t.src);
  if (!soils.length) { soils = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = m.x + dx, y = m.y + dy; if (inB(x, y) && tile(x, y).t === 'soil' && !tile(x, y).src) soils.push(tile(x, y)); } }
  if (lv <= 1 && soils.length) soils = [soils[rnd(soils.length)]];
  if (soils.length) { const each = total / soils.length; for (const t of soils) (key === 'mp' ? addMp : addNp)(t, each); }
  m.dead = true; m.deathReason = 'culled';
  burst(m.x, m.y, ['#7dff7d', '#d090ff', '#ffffff', ...deathColors(m.kind)], 16);
  fx({ kind: 'pick', x: m.x, y: m.y, life: 0.25 }); shake(3, 0.15); Sound.play('eat');
  G.stats.culled = (G.stats.culled || 0) + 1;
  msg(soils.length ? `${variantName(m)}（Lv${lv}）を間引いた。${label}${total}が周りの土${soils.length}マスへ還った。` : `${variantName(m)}（Lv${lv}）を間引いた。周りに土がなく、${label}は散ってしまった。`);
  return true;
}
// 本家仕様：ツルハシのまま魔物を5回つつくと間引き（1〜4回目は「ピキッ！」「ブルッ！」と震えるだけ＝数回触っただけでは潰れない）
//  一定時間（1.2秒）つつかないとカウントはリセット
const PICK_TAPS = 5, PICK_TAP_WINDOW = 1200;
const PICK_WORDS = ['ピキッ！', 'ブルッ！', 'ピキッ！', 'ブルブルッ！'];
function pokeTap(target, isEgg) {
  const now = performance.now(), T = G.pickTap;
  if (T && T.o === target && now - T.t < PICK_TAP_WINDOW) T.n++; else G.pickTap = { o: target, n: 1 };
  G.pickTap.t = now;
  return G.pickTap.n;
}
function pokeShiver(o, n) {
  if (n === 1) { o.shakeUntil = performance.now() + 220; o.hop = 0.35; fx({ kind: 'scare', x: o.x, y: o.y, life: 0.6 }); }   // びっくりするのは最初の1回だけ
  if (o.kind && MONSTERS[o.kind]) o.holdT = 5;              // 突かれている間はその場で5秒動かない（突くたびに延長）
  hitstop(0.03);
  fx({ kind: 'pick', x: o.x, y: o.y, life: 0.2 });
  burst(o.x, o.y, ['#a08060', '#705030'], 3, true, true);        // 小さな土煙（1回だけ）
  Sound.play('clank');
  popAt({ text: PICK_WORDS[(n - 1) % PICK_WORDS.length], x: o.x * CS + CS / 2, y: o.y * CS - 4, t: 0.5, color: n >= PICK_TAPS - 1 ? '#ff6060' : '#ffffff' });
}
function pickTapMonster(m) {
  if (!m || m.dead || !(G.phase === 'play' || G.phase === 'prep')) return;
  const n = pokeTap(m);
  if (n >= PICK_TAPS) {
    G.pickTap = null;
    if (m.evoReady && evoNext(m)) { layEvoEgg(m); return; }            // ドラゴン系・デーモン系：進化の卵に
    if (MONSTERS[m.kind].group === 'dragon') { honkeDragonScatter(m); return; }   // まだ勇者を食べていないドラゴン：養分と魔分を撒く
    Sound.play('mimic'); cullMonster(m); return;                        // グシャッ！
  }
  pokeShiver(m, n);
  if (n === 1 && MONSTERS[m.kind].group === 'dragon' && m.evoReady) { msg(`${variantName(m)}：勇者を捕食済み！ あと4回つつくとドラゴンの卵になる`); return; }
  if (n === 1 && MONSTERS[m.kind].group === 'dragon') { msg(`${variantName(m)}：あと4回つつくと養分と魔分を撒き散らす`); return; }
  if (n === 1) msg(m.evoReady ? `${variantName(m)}：進化可能！ あと4回つつくと進化の卵になる` : `${variantName(m)}：あと4回つつくと間引き（${CULL_MANA.has(MONSTERS[m.kind].group) ? '魔分' : '養分'}${(l => l <= 1 ? 1 : l === 2 ? 10 : l * 10)(MONSTERS[m.kind].lvl || 1)}が周りの土へ還る）`);
}
// ----- ドラゴン系・デーモン系の「卵化→孵化進化」 -----
const EVO_EGG_NEED = 3, EVO_EGG_FED = 15, EVO_EGG_TIME = 5, EVO_EGG_AHEAD = 2;
const evoEggGroup = m => !!(m && MONSTERS[m.kind] && MONSTERS[m.kind].group === 'dragon' && MONSTERS[m.kind].apex === undefined && !MONSTERS[m.kind].nm);   // ドラゴン系：勇者を捕食したら、つついて卵→孵化で1段階進化（勝手には進化しない）   // ドラゴン系・デーモン系は「つつき進化」と「クリア時の進化」だけ（卵での進化はしない）
function evoNext(m) {
  const g = MONSTERS[m.kind].group, t = evoTier(m.kind);
  if (g === 'dragon') return t >= 0 && (m.ateHero || 0) > 0 && t < EVO[g].tree.length - 1 ? treeAt(g, t + 1) : null;   // 捕食した後の卵で1段階   // 食べた勇者の数だけLvアップ
  if (t < 0 || !EVO[g] || t >= 9 || t + 1 > Math.min(9, G.levels[g] + EVO_EGG_AHEAD)) return null;   // 種族Lv＋2段階まで
  return EVO[g].tree[t + 1];
}
// 進化の準備：捕食1回＝1、満腹（70以上）で15秒過ごすと＋1。3たまると「進化可能」
function evoReadyTick(m, dt) {
  if (!evoEggGroup(m) || m.pupa > 0 || isTerminal(m)) return;
  if (MONSTERS[m.kind].group === 'dragon') { const r = !!evoNext(m); if (r && !m.evoReady) msg(`${variantName(m)}が勇者を食べて満腹！ ツルハシで5回つつくと卵になり、Lv${MONSTERS[evoNext(m)].lvl}で生まれ変わる`); m.evoReady = r; return; }
  if (m.hunger >= 70) { m.evoFedT = (m.evoFedT || 0) + dt; if (m.evoFedT >= EVO_EGG_FED) { m.evoFedT = 0; m.evoPts = (m.evoPts || 0) + 1; } }
  const ready = (m.evoPts || 0) >= EVO_EGG_NEED && !!evoNext(m);
  if (ready && !m.evoReady) { m.evoReady = true; if (Math.random() < 0.5) msg(`${variantName(m)}が進化可能になった！ ツルハシで5回つつくと卵になる`); }
  else if (!ready) m.evoReady = false;
}
function layEvoEgg(m) {
  const g = MONSTERS[m.kind].group, next = evoNext(m), dr = g === 'dragon', et = dr ? HONKE.dragonEggTime : EVO_EGG_TIME;
  m.dead = true; m.deathReason = 'egg';
  G.eggs.push({ x: m.x, y: m.y, t: et, max: et, kind: next, special: next, type: dr ? 'dragon' : 'demon', force: true, tier: evoTier(next),
                variant: m.variant || null, init: !!m.initMutant, evoEgg: true, from: m.kind });
  burst(m.x, m.y, dr ? ['#ff7030', '#ffd040'] : ['#7a20c0', '#d050ff'], 10);
  Sound.play('evolve'); hitstop(0.06);
  msg(`${variantName(m)}が${dr ? 'ドラゴン' : 'デーモン'}の卵になった！ 約${et}秒で「${MONSTERS[next].name}」（Lv${MONSTERS[next].lvl}）に生まれ変わる${dr ? '（卵の色＝生まれ変わるLvの色）' : ''}（さらに5回つつくと潰して養分・魔分に）`);
}
// 卵を5回つつくと潰して大量の養分・魔分に（孵化させない）
function pickTapEgg(e) {
  if (!e || e.done || !(G.phase === 'play' || G.phase === 'prep')) return;
  const n = pokeTap(e, true);
  if (n < PICK_TAPS) { pokeShiver(e, n); if (n === 1) msg(`卵：あと4回つつくと潰して養分・魔分に還す（孵化しない）`); return; }
  G.pickTap = null; e.done = true;
  const k = e.special || e.kind || 'bug', lv = (MONSTERS[k] && MONSTERS[k].lvl) || evoTier(k) + 1 || 1, total = (e.evoEgg ? 220 : 80) + lv * 70;
  const manaShare = e.type === 'demon' || (MONSTERS[k] && MONSTERS[k].group === 'mana') ? 0.75 : 0.3;
  const soils = soilAround(e.x, e.y, true).filter(t => !t.src);
  if (soils.length) { const np = total * (1 - manaShare) / soils.length, mp = total * manaShare / soils.length; for (const t of soils) { addNp(t, np); addMp(t, mp); } }
  G.cellMana[e.y][e.x] += Math.round(total * manaShare * 0.2);
  burst(e.x, e.y, ['#f0e8c0', '#7dff7d', '#d090ff'], 14); Sound.play('mimic'); shake(3, 0.15);
  msg(`卵を潰した！ 養分${Math.round(total * (1 - manaShare))}・魔分${Math.round(total * manaShare)}が周りの土へ還った。`);
}
// 間引きモード：1回目のタップで赤い確認マーク、1.2秒以内にもう一度タップで間引き（誤爆防止）
const CULL_CONFIRM = 1.2;
function cullTap(c) {
  const m = G.monsters.find(o => !o.dead && same(o, c));
  if (!m) { msg('間引きモード：間引きたい魔物を2回タップしてください。'); G.cullMark = null; return; }
  if (G.cullMark && G.cullMark.m === m && performance.now() - G.cullMark.t < CULL_CONFIRM * 1000) { G.cullMark = null; cullMonster(m); return; }
  G.cullMark = { m, t: performance.now() };
  Sound.play('pikon');
  msg(`${variantName(m)}：もう一度タップすると間引きます（養分・魔分は周りの土へ還る）`);
}

// ----- 養分・魔分の拡散（1秒ごと）：濃度300を超えた分が、となりの土へゆっくり染み出す -----
//  周りを掘って孤立させた土（となりに土がない）は逃げ場がなく、コケが運ぶ養分で濃縮されていく＝養分ダム
const SEEP_FROM = 300, SEEP_RATE = 0.015;
function seepStep() {
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const t = G.map[y][x];
    if (t.t !== 'soil' || t.src || (t.np <= SEEP_FROM && t.mp <= SEEP_FROM)) continue;
    const nb = [];
    for (const [dx, dy] of DIRS) { const o = G.map[y + dy][x + dx]; if (o.t === 'soil' && !o.src) nb.push(o); }
    if (!nb.length) continue;                                   // 孤立した土：染み出さない
    for (const k of ['np', 'mp']) {
      if (t[k] <= SEEP_FROM) continue;
      const lower = nb.filter(o => o[k] < t[k]); if (!lower.length) continue;
      const out = (t[k] - SEEP_FROM) * SEEP_RATE, each = out / lower.length;
      t[k] -= out; for (const o of lower) o[k] = Math.min(PTS_MAX, o[k] + each);
    }
  }
}
const isIsolatedSoil = (x, y) => tile(x, y).t === 'soil' && DIRS.every(([dx, dy]) => !inB(x + dx, y + dy) || tile(x + dx, y + dy).t !== 'soil');

window.__var = { pickTapMonster: m => pickTapMonster(m), pickTapEgg: e => pickTapEgg(e), rollVariant: (...a) => rollVariant(...a), makeVariant: (...a) => makeVariant(...a), cullMonster: m => cullMonster(m), cullTap: c => cullTap(c), seepStep: () => seepStep(), variantStore, VARIANT, isIsolatedSoil: (x, y) => isIsolatedSoil(x, y), monstersNear: (...a) => monstersNear(...a), buildGrid: () => buildGrid() };


// =====================================================================
//  地上エリア（お城 → 草原 → 入り口の階段）と勇者の進軍・帰還
//   ・ダンジョン（Y=0〜）の上に4マス分の地上がある（ワールド座標の y = -4マス 〜 0）
//   ・勇者はお城の門から1人ずつ出てきて草原を歩き、入り口の階段を下りて Y=0 に入る
//   ・生還・逃走した勇者は階段を上って地上に出て、お城へ歩いて帰る（魔王を連行した勇者は担いで走る）
// =====================================================================
const SKY_ROWS = 4;                       // 地上エリアの高さ（マス）
const CASTLE_GATE_X = 9.5;                // お城の門の位置（マス）
const SURF_WALK = 2.4, SURF_RUN = 4.4;    // 地上を歩く速さ／魔王を担いで走る速さ（マス/秒）
const SURF_GAP = 0.8;                     // 門から1人ずつ出てくる間隔（秒）
const SURF_DOWN = 0.7, SURF_UP = 0.5;     // 階段を下りる／上る時間（秒）
const SURF_SPACING = 0.85;                // 前の勇者との最小間隔（マス）
const CARRY_OUT_TIME = 3.4;               // 魔王が連れ出されてからゲームオーバーまで（担いで走る演出）
const SAY_TIME = 2.6;                     // 吹き出しの表示時間（秒）。重ならないよう1人ずつ順番にしゃべる

// 勇者パーティがお城を出発する（spawnParty から呼ぶ）
function surfDepart(p) {
  p.members.forEach((h, i) => { h.surf = { ph: 'gate', t: i * SURF_GAP, px: CASTLE_GATE_X * CS - CS / 2, a: 0, walk: 0 }; h.surfSaid = false; });
}
// 吹き出し（地上でもダンジョン内でも、その勇者の頭上に出る）
function heroBubble(h, text, t = SAY_TIME, front = false) {
  if (!h || !text) return;
  const q = G.sayQ || (G.sayQ = []);
  if (q.length > 8) q.shift();                       // 溜まりすぎたら古い順に捨てる
  q[front ? 'unshift' : 'push']({ h, text, t });
}
// 吹き出しキュー：画面に出ている吹き出しが無くなったら次の1件を出す
function sayStep() {
  const q = G.sayQ; if (!q || !q.length) return;
  for (const p of G.parties) for (const h of p.members) if (h.say) return;
  for (const w of G.walkers || []) if (w.say) return;
  while (q.length) {
    const s = q.shift();
    const alive = s.h.hp > 0 && G.parties.some(p => p.members.includes(s.h));
    if (alive) { s.h.say = { text: s.text, t: s.t, lines: null }; return; }
  }
}
// 地上での1フレーム分。ダンジョンに入る瞬間に true を返す
function surfStep(h, p, dt) {
  const s = h.surf;
  if (p.retreating && s.ph !== 'home') { s.ph = 'home'; s.a = Math.max(s.a, 0.01); }
  if (s.ph === 'gate') {
    s.t -= dt;
    if (s.t > 0) return false;
    s.ph = 'walk';
    // 門を出た瞬間に意気込み（登場セリフ）：吹き出し＋弾幕
    if (h.persona) { heroBubble(h, HERO_DATA[h.persona - 1].line); heroEntrance(h); h.surfSaid = true; }
    else if (h.streamer) { heroBubble(h, STREAMER_DATA.find(d => d.no === h.streamer).lines[0], SAY_TIME, true); heroEntrance(h); h.surfSaid = true; }   // 第四編：進軍の名台詞
    else if (!h.oshi && h === p.members.find(o => !o.persona && !o.streamer && !o.oshi) && DM_HERO.enter) {
      const L = DM_HERO.enter[h.arch || h.type] || DM_HERO.enter[h.role] || DM_HERO.enter.any;
      if (L) heroBubble(h, L[rnd(L.length)]);
    }
    return false;
  }
  if (s.ph === 'walk') {
    s.a = Math.min(1, s.a + dt * 4);
    let nx = s.px + SURF_WALK * CS * dt;
    // 前を歩く仲間を追い越さない（一列の隊列）
    const i = p.members.indexOf(h);
    for (let k = i - 1; k >= 0; k--) { const o = p.members[k]; if (o.surf && (o.surf.ph === 'walk' || o.surf.ph === 'down')) { nx = Math.min(nx, o.surf.px - SURF_SPACING * CS); break; } }
    if (nx > s.px) { s.walk += (nx - s.px) / CS * 2; s.px = nx; }
    if (s.px >= ENTRANCE.x * CS) { s.px = ENTRANCE.x * CS; s.ph = 'down'; s.t = SURF_DOWN; }
    return false;
  }
  if (s.ph === 'down') {
    s.t -= dt; s.walk += dt * 4;
    if (s.t > 0) return false;
    delete h.surf;
    return true;
  }
  if (s.ph === 'home') {                   // 撤退：入り口に入る前に引き返す（生還扱いにはしない）
    s.px -= SURF_WALK * CS * dt; s.walk += SURF_WALK * dt * 2;
    if (s.px <= CASTLE_GATE_X * CS - CS / 2) { s.ph = 'gone'; p.members = p.members.filter(o => o !== h); }
  }
  return false;
}
// 地上に出てお城へ帰る勇者（生還・逃走・連行）
function surfLeave(h, carrying) {
  (G.walkers ||= []).push({ type: h.type, rank: h.rank, boss: !!h.boss, name: h.name, carrying, px: ENTRANCE.x * CS, ph: 'up', t: SURF_UP, walk: 0, a: 1, say: h.say || null });
}
// 魔王を担いだ勇者が入り口に着いた：地上へ連れ出す演出 → ゲームオーバー
function surfCarryOut(h, p) {
  surfLeave(h, true);
  const w = G.walkers[G.walkers.length - 1];
  w.say = null;
  p.members = p.members.filter(o => o !== h);
  const dist = Math.abs(ENTRANCE.x * CS - (CASTLE_GATE_X * CS - CS / 2)) / CS;   // 入り口からお城の門まで（マス）
  G.loseT = Math.max(CARRY_OUT_TIME, SURF_UP + dist / SURF_RUN + 1.3);   // お城の門をくぐるところまで見せてから
  w.say = { text: 'はなせー！ 誰か助けてくれー！', t: 2.4, maou: true }; w.carryT = 0;
  viewer('carry', 3);
  msg(G.mode === 'ura' ? `${h.name}が魔王を担いで地上へ出た！ お城まであと少し！` : `${h.name}が魔王を担いで地上へ出てしまった！ お城へ連れて行かれる…！`);
  if (typeof centerOn === 'function') centerOn(ENTRANCE.x - 4, -2);
}
// 毎フレーム：帰還する勇者と吹き出しのタイマー
function surfUpdate(dt) {
  if (G.walkers && G.walkers.length) {
    for (const w of G.walkers) {
      if (w.say) { w.say.t -= dt; if (w.say.t <= 0) w.say = null; }
      if (w.ph === 'up') { w.t -= dt; w.walk += dt * 4; if (w.t <= 0) w.ph = 'run'; }
      else if (w.ph === 'run') {
        const v = (w.carrying ? SURF_RUN : SURF_WALK) * CS * dt, gx = CASTLE_GATE_X * CS - CS / 2, dir = gx < w.px ? -1 : 1;   // お城の門の方へ（入り口が門の左でも右でも）
        w.px += dir * Math.min(v, Math.abs(gx - w.px)); w.walk += v / CS * 2; w.surfFaceR = dir > 0;
        if (w.carrying) { w.carryT = (w.carryT || 0) + dt; if (typeof centerOn === 'function') centerOn(w.px / CS, -2); if (w.carryT > 1.2 && !w.said2) { w.said2 = true; w.say = { text: 'うわーん！ ワシのダンジョンがー！', t: 2.2, maou: true }; } }
        if (Math.abs(gx - w.px) < 1) { w.ph = 'in'; w.t = w.carrying ? 0.9 : 0.5; w.t0 = w.t; }
      } else if (w.ph === 'in') { w.t -= dt; w.a = Math.max(0, w.t / (w.t0 || 0.5)); }
    }
    G.walkers = G.walkers.filter(w => !(w.ph === 'in' && w.t <= 0));
  }
  for (const p of G.parties) for (const h of p.members) if (h.say) { h.say.t -= dt; if (h.say.t <= 0) h.say = null; }
  sayStep();
}
// 地上を歩いている（まだ入っていない）勇者
function surfHeroes() { const r = []; for (const p of G.parties) for (const h of p.members) if (h.surf && h.surf.ph !== 'gate' && h.surf.ph !== 'gone' && h.hp > 0) r.push(h); return r; }


// =====================================================================
//  勇者側の戦術強化：大魔法の詠唱（ツルハシで妨害）・光の精霊（囮）と蘇生・壁掘り・竜特攻と浄化・セーブクリスタル
// =====================================================================
const HERO_HP_MUL = 1.3;                                  // 全勇者の最大HP ×1.3
// 大魔法（詠唱）
const CAST_ARCH = ['mage', 'archmage', 'sage', 'hero'];   // 魔法使い・賢者・勇者タイプ
const CAST_TIME = 3.5, CAST_CD = 18, CAST_RANGE = 3, CAST_HITS = 3, CAST_HIT_WINDOW = 1.6;
// 召喚・蘇生
const SUMMON_ARCH = ['priest', 'bard', 'sage'];
const SPIRIT_LIFE = 10, SPIRIT_CD = 16, REVIVE_RANGE = 5, REVIVE_WITHIN = 25, REVIVE_HP = 0.3;
// 壁掘り（ショートカット）
const DIGGER_ARCH = ['warrior', 'fighter', 'buddy', 'merchant'];
const WALL_DIG_TIME = 2.8, WALL_DIG_CD = 12, WALL_DIG_STALL = 6;
// 竜特攻・浄化
const SLAYER_MUL = 2, CLEANSE_CD = 5;
const DRAGON_RE = /ドラゴン|竜|ワイバーン|バハムート|ティアマト|ウロボロス|サラマンダー|リヴァイアサン/;
// セーブクリスタル
const CRYSTAL_REVIVES = 3;                    // 1つのセーブクリスタルで復活できる回数
const CRYSTAL_RATE = 0.45, CRYSTAL_SET_TIME = 2.5, CRYSTAL_HP = 3, REVENGE_DELAY = 10, REVENGE_HP = 0.7;

const archOf = h => h.arch || h.type;
const nameHas = (h, re) => re.test(h.name || '') || (h.persona && re.test(HERO_DATA[h.persona - 1].name));
// 勇者を作った直後に、職業・タイプから特殊能力を決める（82名の個性）
function heroTraits(h) {
  const a = archOf(h);
  h.caster = CAST_ARCH.includes(a) || isBouncer(h);   // 跳弾キャラ（道化師・狙撃手・爆弾娘・鏡像）も大技を撃つ
  h.summoner = SUMMON_ARCH.includes(a) || nameHas(h, /召喚/);
  h.revives = h.summoner ? 1 : 0;
  h.digger = DIGGER_ARCH.includes(a) || nameHas(h, /工|鉱|ドワーフ/);
  h.slayer = a === 'paladin' || nameHas(h, /竜騎士|竜殺し|聖騎士|騎士王|聖剣/);
  h.treasureHunter = a === 'thief' || nameHas(h, /盗賊|怪盗|トレジャー|シーフ/);   // 光る埋蔵物を狙って掘り進む
  h.castCd = 4 + Math.random() * 4; h.spiritCd = 3; h.digCd = 4; h.cleanseT = CLEANSE_CD;
  return h;
}
const isDragonKind = m => DRAGON_RE.test(MONSTERS[m.kind].name || '');
const slayerHit = (h, m) => h && h.slayer && (isDragonKind(m) || m.variant);
const traitText = h => [h.caster && '大魔法（詠唱）', h.summoner && '光の精霊・蘇生', h.digger && '通路突破', h.slayer && '竜・異常種特攻＋浄化', h.treasureHunter && 'お宝掘り（盗賊）'].filter(Boolean).join('／') || 'なし';

// ----- 大魔法 -----
function strongFoeNear(h) {
  const ms = monstersNear(h.x, h.y, CAST_RANGE);
  if (ms.length >= 4) return true;
  return ms.some(m => lvOf(m) >= 3 || m.king || m.variant || m.maxHp >= h.atk * 5);
}
function tryCast(h) {
  if (!h.caster || tacticLv() < 3 || h.cast || h.castCd > 0 || h.carrying || !strongFoeNear(h)) return false;   // 第3章から
  if (!mpUse(h, mpCost(h, 'cast'))) return false;   // 詠唱の開始時にMPを使う（中断されても戻らない）
  h.cast = { t: CAST_TIME, T: CAST_TIME, hits: 0, lastHit: -9 }; tstat('cast');
  setBubble(h, 'ex', 1.2); Sound.play('circle');
  msg(`${h.name}が大魔法の詠唱を始めた！ ツルハシで${CAST_HITS}回叩けば中断できる！`);
  viewer('fight', 2, 4); dmMood('pinch', CAST_TIME);
  pipEvent('cast', h.x, h.y, '大魔法の詠唱', h);
  return true;
}
function castStep(h, dt) {
  const c = h.cast; if (!c) return false;
  if (G.stageTime - c.lastHit > CAST_HIT_WINDOW) c.hits = 0;     // 叩く手を止めると数え直し
  c.t -= dt;
  if (c.t > 0) return true;
  h.cast = null; h.castCd = CAST_CD * (tacticLv() >= 7 ? 0.7 : 1);   // 第7章〜は間隔が短い
  fireBigMagic(h);
  return true;
}
function fireBigMagic(h) {
  tstat('magic');
  const dmg = h.atk * 4 + 30, once = onceSet();
  // 炎が術者のマスから通路を伝って1マスずつ燃え広がる（壁の向こうには届かない）
  const bounce = isBouncer(h), R = waveRange(h);
  pathWave(h, R, bounce ? 'thunder' : 'fire', cell => { for (const m of monstersOn(cell)) if (once(m)) hurtMonster(m, dmg, h, true); }, { sound: 'magic', bounce });
  // 大魔法は魔物へのダメージと水の蒸発だけ（土壁・ブロックは壊さない）
  // 水蒸発：周り3マスの魔水が消えて蒸気に
  let boiled = 0;
  for (let dy = -CAST_RANGE; dy <= CAST_RANGE; dy++) for (let dx = -CAST_RANGE; dx <= CAST_RANGE; dx++) {
    const x = h.x + dx, y = h.y + dy;
    if (!inB(x, y) || !(G.wq[y][x] > 0)) continue;
    evaporate(x, y, G.wq[y][x]); G.wq[y][x] = 0; boiled++;
    if (G.steam) G.steam.set(key(x, y), 3);
  }
  burst(h.x, h.y, ['#ffffff', '#ffe060', '#ff8020', '#80c0ff'], 12);
  shake(4, 0.4); Sound.play('meteor'); if (boiled) Sound.play('jyu');
  popAt({ text: '大魔法！', x: h.x * CS + CS / 2, y: h.y * CS - 10, t: 1.2, color: '#ff8040', big: true });
  msg(`${h.name}の${isBouncer(h) ? '跳弾大技' : '大魔法'}が炸裂！ 上下左右へ一直線に${waveRange(h)}マス（壁で止まる）${boiled ? '、魔水が蒸発した' : ''}！`);
}
// プレイヤーがツルハシで詠唱中の勇者を叩いた
function castHit(h) {
  const c = h.cast; if (!c) return false;
  c.hits++; c.lastHit = G.stageTime;
  hurtHero(h, 2); shake(3, 0.12); Sound.play('clank');
  fx({ kind: 'pick', x: h.x, y: h.y, life: 0.22 });
  popAt({ text: `ガッ！ ${c.hits}/${CAST_HITS}`, x: h.x * CS + CS / 2, y: h.y * CS - 6, t: 0.7, color: '#ffffff' });
  if (c.hits >= CAST_HITS) {
    h.cast = null; h.castCd = 10; h.stun = Math.max(h.stun, 1.2);
    popAt({ text: '詠唱中断！', x: h.x * CS + CS / 2, y: h.y * CS - 16, t: 1.4, color: '#FFE600', big: true });
    burst(h.x, h.y, ['#c080ff', '#ffffff', '#6040ff'], 16); Sound.play('shock');
    viewer('praise', 3, 2); dmMood('hype', 3); scoopEvent('interrupt', h.x, h.y, '大魔法を封殺！');
    msg(`${h.name}の詠唱を中断させた！`);
  }
  return true;
}

// ----- 光の精霊（囮）と蘇生 -----
function trySummon(h) {
  if (!h.summoner || tacticLv() < 2 || h.spiritCd > 0) return false;   // 第2章から
  const foes = monstersNear(h.x, h.y, 2); if (!foes.length) return false;
  if (!mpUse(h, mpCost(h, 'spirit'))) return false;   // 光の精霊：MPを使う
  const f = foes.sort((a, b) => manhattan(a, h) - manhattan(b, h))[0];
  const cells = pathNeighbors(f.x, f.y).filter(c => c.y > 0 && !(G.decoys || []).some(d => same(d, c)));
  const c = cells.sort((a, b) => manhattan(a, h) - manhattan(b, h))[0] || { x: h.x, y: h.y };
  const hp = Math.round(40 + h.maxHp * 0.4);
  (G.decoys ||= []).push({ decoy: true, name: '光の精霊', x: c.x, y: c.y, hp, maxHp: hp, life: SPIRIT_LIFE, st: { burn: 0, sleep: 0, slow: 0, curse: 0 }, role: 'decoy', party: h.party, phase: Math.random() });
  h.spiritCd = SPIRIT_CD; h.atkAnim = 0.3; tstat('spirit');
  fx({ kind: 'heal', x: c.x, y: c.y, life: 0.8 }); burst(c.x, c.y, ['#ffffff', '#fff6a0', '#a0e0ff'], 12); Sound.play('heal');
  msg(`${h.name}が光の精霊を呼び出した！ 魔物の攻撃を引きつけている…`);
  return true;
}
function tryRevive(h) {
  if (!h.summoner || tacticLv() < 2 || h.revives <= 0) return false;
  const p = h.party; if (!p.fallen || !p.fallen.length) return false;
  const d = p.fallen.find(o => o !== h && G.stageTime - o.diedAt <= REVIVE_WITHIN && manhattan(o, h) <= REVIVE_RANGE);
  if (!d) return false;
  if (!mpUse(h, mpCost(h, 'revive'))) return false;   // 蘇生：MPを使う
  h.revives--; tstat('revive');
  p.fallen = p.fallen.filter(o => o !== d);
  d.hp = Math.round(d.maxHp * REVIVE_HP); d.st = { burn: 0, sleep: 0, slow: 0, curse: 0 }; d.stun = 0; d.cast = null; d.carrying = false; d.fleeing = false;
  d.moveT = 0.5; d.atkT = 0.8;
  p.members.push(d);
  fx({ kind: 'heal', x: d.x, y: d.y, life: 1.2 }); burst(d.x, d.y, ['#ffffff', '#ffe080', '#80ffb0'], 20); Sound.play('evolve');
  popAt({ text: '蘇生！', x: d.x * CS + CS / 2, y: d.y * CS - 10, t: 1.2, color: '#a0ffb0', big: true });
  msg(`${h.name}が${d.name}をHP30%で蘇生させた！（1人1回）`);
  return true;
}
function updateDecoys(dt) {
  if (!G.decoys || !G.decoys.length) return;
  for (const d of G.decoys) { d.life -= dt; if (d.hp <= 0 || d.life <= 0) { d.gone = true; burst(d.x, d.y, ['#ffffff', '#fff6a0'], 8); } }
  G.decoys = G.decoys.filter(d => !d.gone);
}

// ----- 壁掘り：行き止まりや養分ダムの壁を自力で削る -----
function tryWallDig(h, p) {
  return false;   // 地形を掘れるのはプレイヤーのツルハシだけ（勇者は壁を掘らず、行き止まりでは引き返して別の通路を探す）
  if (!h.digger || tacticLv() < 3 || h.digging || h.digCd > 0 || h.carrying || h.fleeing || p.retreating) return false;
  const deadEnd = pathNeighbors(h.x, h.y).length <= 1 && !same(h, ENTRANCE);
  if (!deadEnd && h.sinceNew < WALL_DIG_STALL) return false;
  const home = G.maou.placed ? maouHome() : null;
  let best = null, bs = -1e9;
  for (const [dx, dy] of DIRS) {
    const x = h.x + dx, y = h.y + dy;
    if (!inB(x, y) || y < 1 || x < 1 || x > W - 2 || y > H - 2) continue;
    const t = tile(x, y);
    if (t.t !== 'soil' || t.src || t.core || t.totem) continue;
    const s = (t.np + t.mp) / 150 + (home ? -manhattan({ x, y }, home) * 0.3 : dy > 0 ? 2 : 0) + Math.random() * 0.5;
    if (s > bs) { bs = s; best = { x, y }; }
  }
  if (!best) { h.digCd = 4; return false; }
  h.digging = { x: best.x, y: best.y, t: WALL_DIG_TIME, T: WALL_DIG_TIME, tick: 0 };
  setBubble(h, 'ex', 1);
  msg(`${h.name}が壁を掘ってショートカットしようとしている！`);
  return true;
}
function wallDigStep(h, dt) {
  const d = h.digging; if (!d) return false;
  if (tile(d.x, d.y).t !== 'soil') { h.digging = null; return false; }
  d.t -= dt; d.tick -= dt;
  if (d.tick <= 0) { d.tick = 0.45; fx({ kind: 'pick', x: d.x, y: d.y, life: 0.2, hero: true }); Sound.play('dig', -5); h.atkAnim = 0.2; h.face = d.x < h.x ? -1 : 1; }
  if (d.t > 0) return true;
  h.digging = null; h.digCd = WALL_DIG_CD; h.sinceNew = 0; tstat(d.loot ? 'thiefDig' : 'wallDig');
  const bury = tile(d.x, d.y).bury, seal = tile(d.x, d.y).seal;
  digCell(d.x, d.y, true);
  if (bury) { heroLoot(h, d.x, d.y, bury, seal); tstat('loot'); return true; }
  msg(`${h.name}が壁を掘り抜いた！`);
  return true;
}

// ----- 竜特攻・浄化（竜騎士・聖騎士） -----
function cleanseStep(h, dt) {
  if (!h.slayer) return;
  h.cleanseT -= dt; if (h.cleanseT > 0) return;
  const st = h.st || {};
  if (st.burn > 0 || st.sleep > 0 || st.slow > 0 || st.curse > 0 || st.confuse > 0) {
    h.st = { burn: 0, sleep: 0, slow: 0, curse: 0, confuse: 0 };
    fx({ kind: 'heal', x: h.x, y: h.y, life: 0.6 }); Sound.play('heal');
    popAt({ text: '浄化', x: h.x * CS + CS / 2, y: h.y * CS - 4, t: 0.8, color: '#ffffff' });
    h.cleanseT = CLEANSE_CD;
  } else h.cleanseT = 0.5;
}

// ----- セーブクリスタル（冒険の書）とリベンジ復活 -----
const crystalRate = () => Math.min(0.75, CRYSTAL_RATE + 0.07 * (tacticLv() - 4));   // 第4章45%→第8章73%
const crystalAt = c => (G.crystals || []).find(k => k.x === c.x && k.y === c.y);
function crystalDepth() { return Math.max(8, Math.round((G.maou.placed ? maouHome().y : H / 2) * 0.4)); }   // 入り口から魔王までの4割（中盤）
function tryCrystal(h, p) {
  if (tacticLv() < 4 || p.crystalTried || p.revenge || h.carrying || h.fleeing || p.retreating || h.y < crystalDepth()) return false;
  p.crystalTried = true;
  if (Math.random() >= crystalRate() || same(h, ENTRANCE) || (G.maou.placed && same(h, G.maou)) || crystalAt(h)) return false;
  h.crystalSet = { t: CRYSTAL_SET_TIME, x: h.x, y: h.y };
  setBubble(h, 'ex', 1.5); Sound.play('pikon');
  dmPush(`【${h.name}】ここまでの冒険を書に記しておこう…`, heroGold(h) ? DM_COLORS.heroB : DM_COLORS.heroA, 0, 'hero', true);
  msg(`${h.name}がセーブクリスタルを設置しようとしている！ 全滅してもここから復活してくるぞ！`);
  pipEvent('crystal', h.x, h.y, 'セーブクリスタル設置'); dmMood('pinch', CRYSTAL_SET_TIME);
  return true;
}
function crystalSetStep(h, p, dt) {
  const s = h.crystalSet; if (!s) return false;
  s.t -= dt;
  if (s.t > 0) return true;
  h.crystalSet = null; tstat('crystal');
  const snap = p.members.map(o => ({ type: o.type, rank: o.rank, pname: o.pname, esc: o.esc || 0 }));
  (G.crystals ||= []).push({ x: s.x, y: s.y, hp: CRYSTAL_HP, pid: p.id, snap, by: h.name, phase: Math.random() });
  burst(s.x, s.y, ['#80e0ff', '#ffffff', '#4060ff'], 16); Sound.play('circle');
  pipEvent('crystal', s.x, s.y, `セーブポイント設置！（${h.name}）`);   // 設置が終わった瞬間もワイプで知らせる
  msg(`セーブクリスタルが設置された！ ツルハシで${CRYSTAL_HP}回叩いて壊せば復活を阻止できる。`);
  return true;
}
function crystalHit(k) {
  k.hp--; k.flash = 0.2;
  shake(2, 0.1); Sound.play('clank'); fx({ kind: 'pick', x: k.x, y: k.y, life: 0.22 });
  burst(k.x, k.y, ['#a0e8ff', '#ffffff'], 6, true);
  if (k.hp > 0) { popAt({ text: `ピキッ ${CRYSTAL_HP - k.hp}/${CRYSTAL_HP}`, x: k.x * CS + CS / 2, y: k.y * CS - 4, t: 0.7, color: '#a0e8ff' }); return; }
  G.crystals = G.crystals.filter(o => o !== k);
  G.revives = (G.revives || []).filter(r => r.k !== k);
  popAt({ text: 'セーブデータ消去！', x: k.x * CS + CS / 2, y: k.y * CS - 14, t: 1.6, color: '#FFE600', big: true });
  burst(k.x, k.y, ['#80e0ff', '#ffffff', '#4060ff', '#c0f0ff'], 26); Sound.play('shock');
  viewer('praise', 4, 2); dmMood('hype', 3); scoopEvent('crystalBreak', k.x, k.y, '冒険の書、消去');
  msg('セーブクリスタルを破壊した！ 冒険の書は消えてしまった…（リベンジ復活を阻止）');
}
// パーティ全滅時：クリスタルが残っていればリベンジ予約
function onPartyWiped(p) {
  const k = (G.crystals || []).find(o => o.pid === p.id || (o.pids && o.pids.includes(p.id)));   // セーブした（クリスタルに触れた）パーティ
  if (!k || (G.revives || []).some(r => r.k === k)) return;
  (G.revives ||= []).push({ k, t: REVENGE_DELAY });
  msg(`勇者パーティは全滅…しかしセーブクリスタルが残っている！ ${REVENGE_DELAY}秒後に復活するぞ（あと${CRYSTAL_REVIVES - (k.uses || 0)}回・今のうちに壊せ！）`);
}
function updateRevives(dt) {
  if (!G.revives || !G.revives.length) return;
  for (const r of G.revives) {
    r.t -= dt;
    if (r.t > 0) continue;
    r.done = true; tstat('revenge');
    const k = r.k;
    const p = { id: ++G.pid, members: [], visited: new Set([key(k.x, k.y)]), spawnedAt: G.stageTime, retreating: false, revenge: true, crystalTried: true };
    for (const s of k.snap) {
      const h = heroTraits(makeHero(s.type, s.rank, s.pname, p)); h.esc = s.esc;
      h.uid = ++G.hid; h.entered = true; h.enterAt = G.stageTime; h.x = k.x; h.y = k.y; h.hp = Math.round(h.maxHp * REVENGE_HP);
      h.dir = [0, 1]; h.mode = 'bfs'; h.moveT = 0.6 + p.members.length * 0.4; h.sinceNew = 0; h.stuck = 0; h.haltT = 0; h.help = 0; h.helpCd = 0; h.chest = null; h.carrying = false; h.chargeN = 0; h.ignore = null;
      p.members.push(h);
    }
    p.hadMelee = p.members.some(h => h.role === 'melee');
    (G.roster ||= []).push(...p.members);
    G.parties.push(p);
    k.pid = p.id; (k.pids ||= []).push(p.id);
    k.uses = (k.uses || 0) + 1;                                // 1つのクリスタルで復活できるのは3回まで。3回目で砕けて消える
    if (k.uses >= CRYSTAL_REVIVES) { G.crystals = G.crystals.filter(o => o !== k); burst(k.x, k.y, ['#80e0ff', '#ffffff', '#4060ff'], 20); popAt({ text: 'クリスタルが砕けた', x: k.x * CS + CS / 2, y: k.y * CS - 30, t: 1.4, color: '#a0e8ff' }); msg('セーブクリスタルは3回の復活で力を使い果たし、砕け散った！'); }
    burst(k.x, k.y, ['#80e0ff', '#ffffff', '#ffe080'], 30); shake(6, 0.4); Sound.play('summon');
    popAt({ text: 'リベンジ出撃！', x: k.x * CS + CS / 2, y: k.y * CS - 14, t: 1.6, color: '#ff8080', big: true });
    viewer('enter', 3);
    msg(`セーブクリスタルから勇者パーティ（${p.members.map(h => h.name).join('・')}）がワープ復活した！ リベンジ出撃だ！`);
    pipEvent('crystal', k.x, k.y, 'リベンジ出撃');
  }
  G.revives = G.revives.filter(r => !r.done);
}
const pendingRevenge = () => !!(G.revives && G.revives.length);
const popAt = o => G.pops.push({ vx: 0, vy: -45, ...o });   // ふわっと浮く文字（重力で少し落ちる）
const tstat = k => { const t = G.stats.tactics || (G.stats.tactics = {}); t[k] = (t[k] || 0) + 1; };   // 勇者の特殊行動の回数（テスト・調整用）
window.__tac = { castHit: h => castHit(h), tryCrystal: (h, p) => tryCrystal(h, p), crystalHit: k => crystalHit(k), tryWallDig: (h, p) => tryWallDig(h, p) };


// =====================================================================
//  ① 水循環：蒸発 → 蒸気が上昇 → 天井の土で結露（水気・魔分が回復）→ 飽和すると水滴（雨）になって落ちる
//  ② 古代の宝箱・埋蔵化石・謎の卵（発掘サプライズ）と、それを狙って掘り進む盗賊
//  ③ ツルハシのスキン（やり込み報酬）
//  ④ 見物衆コメントの感情連動（空気読みエンジン）
// =====================================================================
// ----- ① 水循環 -----
const VAPOR_MAX = 80, VAPOR_LIFE = 14, COND_WET = 2, COND_DRIP = 6, DRIP_WATER = 4, FIRE_EVAP = 0.6, COND_MP = 3;
const isFireKind = k => { const S = MONSTERS[k]; if (S._fire === undefined) S._fire = FIRE_RE.test(S.name || ''); return S._fire; };
function evaporate(x, y, amt) {
  if (!(amt > 0.05)) return;
  const v = G.vapor || (G.vapor = []);
  if (v.length >= VAPOR_MAX) { v[rnd(v.length)].a += amt; return; }
  v.push({ x, y, a: amt, life: VAPOR_LIFE, ph: Math.random() * 6 });
}
function waterCycleStep() {
  // 火属性の魔物のそばの魔水は少しずつ蒸発する
  for (const m of G.monsters) {
    if (m.dead || !isFireKind(m.kind)) continue;
    for (const [dx, dy] of DIRS) {
      const x = m.x + dx, y = m.y + dy;
      if (!inB(x, y) || G.wq[y][x] < WET_LEVEL) continue;
      const a = Math.min(FIRE_EVAP * wxMul('evap'), G.wq[y][x]); G.wq[y][x] -= a; evaporate(x, y, a);   // 日照りでは2倍
    }
  }
  // 蒸気は真上の通路へ昇り、天井の土に当たると結露する
  const v = G.vapor; if (v && v.length) {
    for (let i = v.length - 1; i >= 0; i--) {
      const p = v[i];
      p.life--;
      const ux = p.x, uy = p.y - 1;
      if (p.life <= 0 || uy < 1) { swapRemove(v, i); continue; }
      if (isPath(ux, uy)) { p.y = uy; if (Math.random() < 0.25) { const sx = p.x + (Math.random() < 0.5 ? -1 : 1); if (isPath(sx, p.y)) p.x = sx; } continue; }
      const t = tile(ux, uy);
      if (t.t === 'soil' && !t.src) {
        t.cond = (t.cond || 0) + p.a;
        addMp(t, p.a * COND_MP);                                  // 魔分が回復する
        if (t.cond >= COND_WET) { t.wet = true; t.wetAt = G.stageTime || 0; }   // 水分を含んだ土になる（結露が止まると5秒で乾く）
        (G.condSet || (G.condSet = new Set())).add(key(ux, uy));
        swapRemove(v, i);
      } else { const sx = p.x + (Math.random() < 0.5 ? -1 : 1); if (isPath(sx, p.y)) p.x = sx; else p.life -= 3; }
    }
  }
  // 飽和した天井の土から水滴が落ちる（雨）
  if (G.condSet && G.condSet.size) for (const k of G.condSet) {
    const x = k % W, y = (k / W) | 0, t = tile(x, y);
    if (t.t !== 'soil' || !(t.cond > 0)) { G.condSet.delete(k); continue; }
    if (t.cond < COND_DRIP || !isPath(x, y + 1)) continue;
    t.cond -= COND_DRIP;
    let ly = y + 1; while (ly + 1 < H && isPath(x, ly + 1) && G.wq[ly][x] < WET_LEVEL) ly++;
    G.wq[ly][x] = Math.min(WATER_CAP, G.wq[ly][x] + DRIP_WATER);
    (G.drops || (G.drops = [])).push({ x, y0: y + 1, y1: ly, t: 0 });
    if (dmCool('drip', 3)) Sound.play('pochan');
  }
}
function dropsUpdate(dt) { if (!G.drops || !G.drops.length) return; for (let i = G.drops.length - 1; i >= 0; i--) { const d = G.drops[i]; d.t += dt; if (d.t > 0.25 + (d.y1 - d.y0) * 0.08) swapRemove(G.drops, i); } }

// ----- ② 古代の宝箱・埋蔵化石・謎の卵 -----
const BURY_TYPES = { chest: { name: '古代の宝箱', col: '#ffd040' }, fossil: { name: '埋蔵化石', col: '#e8dcc0' }, egg: { name: '謎の卵', col: '#80ffd0' }, sealed: { name: '封印された異常種', col: '#ff4060' } };
const BURY_POWER = 40, BURY_PTS = 220, LOOT_TIME = 2.4, THIEF_SIGHT = 5;
function buryTreasures() {
  G.buried = [];
  const n = 4 + (G.chapter || 0) + (G.mode === 'endless' ? 1 : 0) + (G.mode === 'story' ? ED().buryAdd : 0);   // 後の編ほどお宝が多い
  withSeed('bury:' + (G.chapter || 0) + ':' + G.mode + ':' + (G.mode === 'story' ? EDITION : 0), () => {
    let tries = 0;
    while (G.buried.length < n && tries++ < 400) {
      const x = 2 + rnd(W - 4), y = 10 + rnd(H - 13);
      const t = tile(x, y);
      if (t.t !== 'soil' || t.src || t.core !== undefined || t.totem || t.bury || Math.abs(x - ENTRANCE.x) < 3) continue;
      if (!DIRS.every(([dx, dy]) => tile(x + dx, y + dy).t === 'soil')) continue;    // 土の奥深くに埋める
      const r = Math.random(), type = r < 0.5 ? 'chest' : r < 0.75 ? 'fossil' : 'egg';
      t.bury = type; G.buried.push({ x, y, type, ph: Math.random() * 6 });
    }
  });
}
// 封印された異常種は、上下左右のどれかが通路になるまで見えない（運営者モードでは常に見える）
function sealShown(t, x, y) { return t.bury !== 'sealed' || (typeof shopOp === 'function' && shopOp()) || isPath(x + 1, y) || isPath(x - 1, y) || isPath(x, y + 1) || isPath(x, y - 1); }
const buriedAt = (x, y) => (G.buried || []).find(b => b.x === x && b.y === y);
// 章の恵み：高濃度ブロックと、封印された異常種（第3章〜）
const SEAL_GROUPS = ['moss', 'bug', 'lizard', 'mana', 'aqua'];
const INIT_VARIANT_MAX = 1;                                 // 初期配置の異常個体は全ストーリー・全章・全難易度で最大1体
function chapterGifts(ci) {
  const C = CHAPTERS[ci]; if (!C) return;
  withSeed('gift:' + ci + ':' + EDITION, () => {
    let n = 0, tries = 0;
    while (n < (C.gifts || 0) && tries++ < 600) {
      const x = 2 + rnd(W - 4), y = 6 + rnd(H - 9), t = tile(x, y);
      if (t.t !== 'soil' || t.src || t.core !== undefined || t.totem || t.bury || Math.abs(x - ENTRANCE.x) < 3) continue;
      if (Math.random() < 0.5) t.np = Math.max(t.np, 600 + rnd(351)); else t.mp = Math.max(t.mp, 600 + rnd(351));
      n++;
    }
    n = 0; tries = 0;
    G.initVarLeft = 1;                                       // 本家バランス：初期の異常個体（封印・謎の卵）は全部で最大1体
    while (n < Math.min(INIT_VARIANT_MAX, C.sealed || 0) && tries++ < 600) {
      const x = 2 + rnd(W - 4), y = 8 + rnd(H - 12), t = tile(x, y);
      if (t.t !== 'soil' || t.src || t.core !== undefined || t.totem || t.bury || Math.abs(x - ENTRANCE.x) < 4) continue;
      const g = SEAL_GROUPS[rnd(SEAL_GROUPS.length)];
      // 後の編ほど強い種族が封印され、上位変異（深淵・神威）の割合も高い
      const up = ED().upper && Math.random() < 0.3 + 0.15 * EDITION;
      t.bury = 'sealed'; t.seal = { kind: EVO[g].tree[Math.min(9, G.levels[g] || 0)], variant: up ? ED().upper : ['aqua', 'fury', 'gold'][rnd(3)] };
      G.buried.push({ x, y, type: 'sealed', ph: Math.random() * 6 });
      n++; G.initVarLeft = 0;
    }
  });
}
function awakenSealed(x, y, seal) {
  const m = spawnMonster(seal.kind, x, y);
  if (m) { m.initMutant = true; makeVariant(m, seal.variant); m.hunger = 100; m.hp = m.maxHp; }   // 初期配置の異常個体（控えめな強さ）
  burst(x, y, ['#ff4060', '#ffffff', '#ffd040'], 24, true); shake(6, 0.35); Sound.play('summon');
  msg(`封印が解けた！ 眠っていた異常種「${variantName(m)}」が目を覚ました！`);
  return m;
}
// プレイヤーが掘り当てた
function treasureReward(x, y, type, seal) {
  G.buried = (G.buried || []).filter(b => !(b.x === x && b.y === y));
  if (type === 'sealed') { if (seal) awakenSealed(x, y, seal); return; }
  const B = BURY_TYPES[type];
  if (type === 'chest') {
    G.power += BURY_POWER;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { if (!inB(x + dx, y + dy)) continue; const t = tile(x + dx, y + dy); if (t.t === 'soil' && !t.src) { addNp(t, BURY_PTS / 2); addMp(t, BURY_PTS / 2); } }
    for (let i = 0; i < 6; i++) releaseMana(x, y, 1);
    msg(`古代の宝箱を掘り当てた！ 掘パワー+${BURY_POWER}、周りの土に大量の養分・魔分があふれ出した！`);
  } else if (type === 'fossil') {
    const id = nmFossilEgg(x, y);
    msg(`埋蔵化石を掘り当てた！ 太古の卵がよみがえる…（古代種「${MONSTERS[id].name}」が生まれる）`);
  } else {
    const left0 = G.initVarLeft === undefined ? 1 : G.initVarLeft;
    const g = ['moss', 'bug', 'lizard', 'mana'][rnd(4)], kind = EVO[g].tree[Math.min(9, G.levels[g])];   // 初期の異常個体（卵）は今の種族Lvの段階から
    const left = G.initVarLeft === undefined ? 1 : G.initVarLeft;   // 謎の卵：初期の異常個体の枠（最大1体）が残っている時だけ異常種
    if (left > 0) G.initVarLeft = 0;
    G.eggs.push({ x, y, t: 5, max: 5, kind, type: g === 'lizard' ? 'liz' : 'bug', force: true, init: left > 0, variant: left > 0 ? (G.mode === 'story' && ED().upper && Math.random() < 0.35 ? ED().upper : ['aqua', 'fury', 'gold'][rnd(3)]) : null });
    msg(`謎の卵を掘り当てた！ 何かの異常種が生まれそうだ…`);
  }
  burst(x, y, [B.col, '#ffffff', '#ffe080'], 26, true); shake(5, 0.3); Sound.play('sss'); hitstop(0.08);
  popAt({ text: `${B.name}！`, x: x * CS + CS / 2, y: y * CS - 6, t: 1.4, color: B.col, big: true });
  dmMood('hype', 3); scoopEvent('treasure', x, y, `${B.name}発掘`);
}
// 勇者が先に掘り当てた（奪われた）
function heroLoot(h, x, y, type, seal) {
  if (G.mode === 'ura' && G.ura && G.ura.mods.chestGold) G.ura.gold = Math.min(finCap(), G.ura.gold + G.ura.mods.chestGold);   // 裏ストーリー：お宝回収で予算
  G.buried = (G.buried || []).filter(b => !(b.x === x && b.y === y));
  if (type === 'sealed') { if (seal) awakenSealed(x, y, seal); msg(`${h.name}が封印を掘り崩した！ 目覚めた異常種が勇者に襲いかかる！`); return; }
  h.hp = h.maxHp; h.atk *= 1.2;
  burst(x, y, [BURY_TYPES[type].col, '#ffffff'], 16, true); Sound.play('mimic');
  popAt({ text: 'お宝ゲット！', x: h.x * CS + CS / 2, y: h.y * CS - 10, t: 1.3, color: '#ffd040', big: true });
  dmPush(`【${h.name}】お宝いただき！ 力がみなぎってきたぜ！`, heroGold(h) ? DM_COLORS.heroB : DM_COLORS.heroA, 0, 'hero', true);
  msg(`${h.name}が${BURY_TYPES[type].name}を奪った！ HP全回復・攻撃力1.2倍！（先に掘り当てれば防げた）`);
  dmMood('pinch', 2); scoopEvent('loot', h.x, h.y, 'お宝、勇者に奪われる');
}
// 盗賊系：（廃止）勇者は土を掘らないので、埋蔵物へ壁を掘り進む行動はしない
function tryTreasureDig(h, p) {
  return false;   // 盗賊も土は掘らない（埋蔵物はプレイヤーが掘り当てた時だけ出てくる）
  if (!h.treasureHunter || tacticLv() < 2 || h.digging || h.carrying || h.fleeing || p.retreating || !(G.buried && G.buried.length) || (h.lootCd || 0) > G.stageTime) return false;
  let tgt = null, bd = THIEF_SIGHT + 1;
  for (const b of G.buried) { const d = manhattan(b, h); if (d < bd) { bd = d; tgt = b; } }
  if (!tgt) return false;
  // 隣接していればその宝を、そうでなければ宝へ近づく方向の土を掘る
  let cell = bd === 1 ? { x: tgt.x, y: tgt.y } : null;
  if (!cell) {
    let best = null, bs = 1e9;
    for (const [dx, dy] of DIRS) {
      const x = h.x + dx, y = h.y + dy;
      if (!inB(x, y) || y < 1 || x < 1 || x > W - 2 || y > H - 2) continue;
      const t = tile(x, y), d = manhattan({ x, y }, tgt);
      if (d >= bd) continue;
      if (t.t === 'path') { if (!isWater(x, y)) { h.x = x; h.y = y; h.face = dx < 0 ? -1 : 1; h.lootCd = G.stageTime + 0.6; return true; } continue; }   // 掘った穴・通路を通って宝へ近づく
      if (t.t !== 'soil' || t.src || t.core !== undefined || t.totem) continue;
      if (d < bs) { bs = d; best = { x, y }; }
    }
    cell = best;
  }
  if (!cell) { h.lootCd = G.stageTime + 6; return false; }
  h.digging = { x: cell.x, y: cell.y, t: LOOT_TIME, T: LOOT_TIME, tick: 0, loot: true };
  if (!h.lootSaid) { h.lootSaid = true; setBubble(h, 'ex', 1.2); msg(`${h.name}が光る壁に気づいた！ お宝を狙って掘り進んでいる…`); }
  return true;
}

// ----- ③ ツルハシのスキン -----
const STORE_LIFE = 'dungeonEcoLife_v1', STORE_PICK = 'dungeonEcoPick_v1';
const lifeStats = (() => { const v = loadJSON(STORE_LIFE, {}); return v && typeof v === 'object' && !Array.isArray(v) ? { kills: +v.kills || 0 } : { kills: 0 }; })();
function lifeKill() { lifeStats.kills++; if (lifeStats.kills % 5 === 0) saveJSON(STORE_LIFE, lifeStats); }
// ショップで買ったツルハシか（起動直後はショップの準備前なので、保存データを直接読む）
function skinBought(id) { try { if (typeof SHOP_D !== 'undefined' && SHOP_D) return !!SHOP_D.owned['pick_' + id]; } catch (e) {}
  try { const d = loadJSON('dungeonEcoShop_v1', null); return !!(d && d.owned && d.owned['pick_' + id]); } catch (e) { return false; } }
const skinUnlocked = s => (!s.need.shop && (lifeStats.kills >= (s.need.kills || 0)) && (dex.size >= (s.need.dex || 0))) || skinBought(s.id);   // ショップで買ったツルハシも使える
let pickSkin = (() => { const v = loadJSON(STORE_PICK, 'wood'); const s = PICK_SKINS.find(o => o.id === v); return s && skinUnlocked(s) ? v : 'wood'; })();
function setPickSkin(id) { const s = PICK_SKINS.find(o => o.id === id); if (!s || !skinUnlocked(s)) return false; pickSkin = id; saveJSON(STORE_PICK, id); return true; }
// 掘った瞬間のスキン効果（音・エフェクト・小さなボーナス）
function pickSkinDig(x, y) {
  if (pickSkin === 'gold') {
    burst(x, y, ['#ffe060', '#fff8c0', '#ffb020'], 8);
  } else if (pickSkin === 'bone') {
    burst(x, y, ['#c080ff', '#ffffff', '#6020a0'], 8);
  } else if (pickSkin === 'pico') {
    Sound.play('pico');
    for (let i = 0; i < 5; i++) addParticle({ x: x * CS + 16, y: y * CS + 10, vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 80, life: 0.6, max: 0.6, size: 4, color: i % 2 ? '#ffe040' : '#ffffff', star: true });
  }
}

// ----- ④ 見物衆コメントの感情連動 -----
//  pinch（魔王連行・大魔法詠唱・セーブ設置）：弾幕速度アップ＋赤い太字の警告・応援
//  hype（異常種誕生・詠唱阻止・大悪魔召喚・お宝）：黄金のコメントと「8888888888」弾幕
const MOOD = { pinch: { speed: 1.5, every: 0.55, cats: ['carry', 'help', 'fight', 'gaba'] }, hype: { speed: 1.15, every: 0.35, cats: ['praise', 'sss', 'ss', 'mutant'] } };
function dmMood(kind, sec) {
  if (!DM.mood || DM.mood.kind !== kind || DM.mood.t < sec) DM.mood = { kind, t: sec, tick: 0 };
  if (kind === 'hype') emon([2], 1);                                   // 「8888888888」
}
const dmMoodSpeed = () => DM.mood && DM.mood.t > 0 ? MOOD[DM.mood.kind].speed : 1;
function dmMoodTick(dt) {
  const md = DM.mood; if (!md || md.t <= 0 || !DM.on) return;
  md.t -= dt; md.tick -= dt;
  if (md.tick > 0) return;
  const M = MOOD[md.kind]; md.tick = M.every;
  const cats = M.cats.filter(c => DM_VIEWER[c] && DM_VIEWER[c].length);
  const L = DM_VIEWER[cats[rnd(cats.length)]] || [];
  if (!L.length) return;
  if (md.kind === 'pinch') dmPush(L[rnd(L.length)], DM_COLORS.pinch[0], 1);
  else if (Math.random() < 0.4) dmPush(EMON_COMMENTS[1], '#FFD700', 1);   // 8888888888
  else dmPush(L[rnd(L.length)], '#FFD700', 1);
}

// ----- ⑤ ランダム天候 -----
const wx = () => WEATHERS[(G && G.weather) || 'clear'];
const wxMul = k => wx()[k] || 1;
function pickWeather(cur) {
  // 快晴以外の時は高確率で快晴に戻る（天候はたまに変わる程度）
  if (cur !== 'clear' && Math.random() < 0.7) return 'clear';
  let r = Math.random() * Object.values(WEATHERS).reduce((a, w) => a + w.rate, 0);
  for (const [id, w] of Object.entries(WEATHERS)) { r -= w.rate; if (r <= 0) return id; }
  return 'clear';
}
function setWeather(id, quiet) {
  if (!WEATHERS[id]) id = 'clear';
  const changed = G.weather !== id;
  G.weather = id; G.weatherT = WEATHER_MIN + Math.random() * (WEATHER_MAX - WEATHER_MIN);
  if (!changed || quiet) return;
  const w = WEATHERS[id];
  G.toast = { text: `${w.icon} 天候が「${w.name}」に変わった`, t: 2.6 };
  msg(w.msg);
  Sound.play(id === 'storm' ? 'thud' : 'pikon');
  // 天候に反応する見物衆コメント（既存の300種から場面に合うものを流す）
  viewer({ clear: 'idle', rain: 'idleWater', heat: 'steam', storm: 'demon' }[id], 2);
  if (id === 'storm') dmMood('pinch', 2.5);
}
function weatherTick(dt) {
  if (!G.weather) setWeather('clear', true);
  G.weatherT -= dt;
  if (G.weatherT <= 0) setWeather(pickWeather(G.weather));
  if (G.weather === 'storm' && FXS.on) { G.boltT = (G.boltT || 2) - dt; if (G.boltT <= 0) { G.boltT = 2.5 + Math.random() * 4; G.bolt = 0.25; if (cam.y < 0) Sound.play('thud'); } }
  if (G.bolt > 0) G.bolt -= dt;
}
// 固定タイムステップ（0.15秒ごと）で呼ぶ：雨の水滴・日照りの乾燥
function weatherStep(step) {
  if (G.weather === 'rain') {
    G.rainT = (G.rainT || 0) - step;
    if (G.rainT <= 0) {
      G.rainT = RAIN_DRIP_EVERY;
      // 入り口、または浅い層（12段目まで）の天井（通路の真上の土）から滴る
      let x = ENTRANCE.x, y = ENTRANCE.y;
      if (Math.random() < 0.6) { for (let i = 0; i < 12; i++) { const cx = 1 + rnd(W - 2), cy = 1 + rnd(12); if (tile(cx, cy).t === 'soil' && isPath(cx, cy + 1)) { x = cx; y = cy; break; } } }
      let ly = y + 1; if (!isPath(x, ly)) return;
      while (ly + 1 < H && isPath(x, ly + 1) && G.wq[ly][x] < WET_LEVEL) ly++;
      G.wq[ly][x] = Math.min(WATER_OVER, G.wq[ly][x] + RAIN_WATER);   // 雨の流入も水圧になる
      (G.drops || (G.drops = [])).push({ x, y0: y + 1, y1: ly, t: 0 });
    }
  } else if (G.weather === 'heat') {
    for (let y = 1; y < H; y++) { const row = G.wq[y]; for (let x = 0; x < W; x++) { const q = row[x]; if (q > 0 && q < 1.5) { const a = Math.min(q, HEAT_DRY); row[x] = q - a; if (Math.random() < 0.08) evaporate(x, y, a * 6); } } }
  }
}


// =====================================================================
//  ① 週刊魔界新聞（号外）：ハイライト写真（スクープ）と見出し
//  ② 勇者の落とし物（装備）：通路に残り、触れた魔物が吸収して強化される
//  ③ 焚き火キャンプの妨害：魔水で消火／ツルハシ連打で踏み消し
// =====================================================================
// ----- ① スクープ写真：重要な瞬間を1枚だけ保存（より派手な場面で上書き） -----
const SCOOP_PRIO = { fusion: 6, evolve: 2, demon: 6, carry: 5, interrupt: 5, variant: 4, treasure: 4, gate: 4, crystalBreak: 4, cast: 3, crystal: 3, revenge: 3, loot: 2, camp: 2 };
function scoopEvent(kind, x, y, label) {
  if (!G || (G.phase !== 'play' && G.phase !== 'prep')) return;
  const p = SCOOP_PRIO[kind] || 1;
  (G.news || (G.news = { counts: {}, best: 0 })).counts[kind] = (G.news.counts[kind] || 0) + 1;
  if (p < G.news.best) return;
  G.news.best = p;
  G.news.scoop = { kind, x, y, label, stage: G.stageIdx + 1, wave: G.wave, t: Math.round(G.stageTime) };
  if (typeof takeScoop === 'function') takeScoop(x, y);          // 描画エンジンで現場を撮影（ブラウザのみ）
}
const newsCount = k => (G.news && G.news.counts[k]) || 0;
// 戦況から見出しを決める（当てはまるもののうち一番目立つもの）
function newsHeadline(r) {
  const s = G.stats, t = s.tactics || {};
  const lost = G.phase === 'result' && !r.cleared && G.mode === 'story';
  const H = [
    [lost && G.maou.carried, '魔王様、地上へ連れ去られる！', '勇者一行、高笑いで凱旋――魔界に激震'],
    [lost, '魔王軍、ついに力尽きる', `${s.killed}人を撃退するも、勇者の猛攻を止められず`],
    [newsCount('demon') > 0, '大悪魔、魔法陣より降臨す！', '溜めに溜めた魔分が呼び出した戦慄の悪魔'],
    [newsCount('gate') >= 2, 'ヘルズゲート連続炸裂！', '踏んだ勇者は呪われ、地獄の炎に焼かれた'],
    [newsCount('interrupt') > 0, '神ツルハシ、大魔法を封殺！', '詠唱中の魔法使い、ツルハシ連打に沈黙'],
    [(s.variants || 0) >= 3, `異常種${s.variants}体出現！ 生態系に激震`, '魔水・過密・濃い土――変異の条件がそろった'],
    [newsCount('crystalBreak') > 0, '冒険の書、無残に消去される！', 'セーブクリスタル破壊、勇者のリベンジは幻に'],
    [newsCount('treasure') > 0, '古代の秘宝、ついに発掘！', '土の奥で眠っていた財宝が魔界を潤す'],
    [newsCount('campOut') > 0, '勇者の焚き火、魔水で消火される', '休憩中の一行、ずぶ濡れで逆上'],
    [(s.dam || 0) >= 5, '勇者一行、養分ダムの罠に散る！', '濃縮した土から生まれた上位種が待ち伏せ'],
    [(s.variants || 0) > 0, '突然変異、魔界で確認される', `謎のレア個体${s.variants}体――学会騒然`],
    [s.escaped === 0 && s.killed > 0, '勇者一行、ひとりも生きて帰れず', '完全撃退――魔王様ご満悦'],
    [true, s.killed >= 10 ? '勇者撃退、今日も魔界は平和' : 'ダンジョン、静かに成長中', `撃退${s.killed}人・誕生${s.born}体`],
  ];
  const h = H.find(e => e[0]);
  return { title: h[1], sub: h[2] };
}

// ----- ② 勇者の落とし物（装備吸収） -----
const LOOT_ITEMS = {
  sword:  { name: '折れた聖剣',     atk: 1.35, hp: 1,    text: '攻撃力×1.35' },
  tome:   { name: '魔導書',         atk: 1.2,  hp: 1.1,  text: '攻撃力×1.2・HP×1.1' },
  amulet: { name: '聖なるお守り',   atk: 1,    hp: 1.4,  text: 'HP×1.4' },
  dagger: { name: '盗賊の短剣',     atk: 1.15, hp: 1,    text: '攻撃力×1.15・移動が少し速い', fast: true },
  shield: { name: 'へこんだ盾',     atk: 1,    hp: 1.25, text: 'HP×1.25・受けるダメージ少し減' },
};
const LOOT_RATE = 0.12, LOOT_RATE_BOSS = 0.5, LOOT_LIFE = 60;
function lootOf(h) {
  const a = h.arch || h.type;
  if (['mage', 'archmage', 'sage'].includes(a)) return 'tome';
  if (['priest', 'bard'].includes(a)) return 'amulet';
  if (['thief', 'dancer', 'hunter'].includes(a)) return 'dagger';
  if (['knight', 'paladin'].includes(a)) return 'shield';
  return 'sword';
}
function maybeDropLoot(h) {
  if (Math.random() >= (h.boss ? LOOT_RATE_BOSS : LOOT_RATE) || !isPath(h.x, h.y)) return;
  const type = lootOf(h);
  (G.loot || (G.loot = [])).push({ x: h.x, y: h.y, type, life: LOOT_LIFE, ph: Math.random() * 6 });
  msg(`${h.name}が「${LOOT_ITEMS[type].name}」を落とした！ 魔物が触れると吸収して強くなる（${LOOT_ITEMS[type].text}）`);
  if (typeof shopEarn === 'function') shopEarn(SHOP.loot[type] || 6, `${LOOT_ITEMS[type].name}`, h.x, h.y);   // 戦利品コインに換金
}
function lootStep(dt) {
  if (!G.loot || !G.loot.length) return;
  for (let i = G.loot.length - 1; i >= 0; i--) {
    const L = G.loot[i];
    L.life -= dt;
    if (L.life <= 0) { swapRemove(G.loot, i); continue; }
    const m = monstersNear(L.x, L.y, 0, o => !o.item && o.x === L.x && o.y === L.y)[0];
    if (!m) continue;
    m.item = L.type; applyStats(m); m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.3);
    fx({ kind: 'aura', x: m.x, y: m.y, life: 0.9, c: '#ffe080' }); burst(m.x, m.y, ['#ffe080', '#ffffff', '#c0c0ff'], 14); Sound.play('evolve');
    popAt({ text: `${LOOT_ITEMS[L.type].name}を吸収！`, x: m.x * CS + CS / 2, y: m.y * CS - 6, t: 1.2, color: '#ffe080', big: true });
    msg(`${MONSTERS[m.kind].name}が「${LOOT_ITEMS[L.type].name}」を吸収して強くなった！（${LOOT_ITEMS[L.type].text}）`);
    G.stats.lootAbsorb = (G.stats.lootAbsorb || 0) + 1;
    swapRemove(G.loot, i);
  }
}
const itemMul = (m, k) => (m.item && LOOT_ITEMS[m.item][k]) || 1;

// ----- ③ 焚き火キャンプの妨害 -----
const CAMP_HITS = 3, CAMP_HIT_WINDOW = 1.8, CAMP_COOLDOWN = 25;
function campDouse(h) {          // 魔水が流れ込んで消火
  if (!h.camp) return;
  h.camp = false; h.lastHit = G.stageTime; h.campCd = G.stageTime + CAMP_COOLDOWN;
  giveStatus(h, 'slow', 3);
  burst(h.x, h.y, ['#ffffff', '#c0e0ff', '#808080'], 14); Sound.play('jyu');
  popAt({ text: 'ジュッ！ 消火', x: h.x * CS + CS / 2, y: h.y * CS - 8, t: 1.2, color: '#a0d8ff', big: true });
  msg(`${h.name}の焚き火に魔水が流れ込んで消えた！ ずぶ濡れで動きが鈍っている。`);
  scoopEvent('camp', h.x, h.y, '焚き火、消火される'); (G.news.counts.campOut = (G.news.counts.campOut || 0) + 1);
  viewer('praise', 2, 2);
}
function campHit(h) {            // ツルハシで焚き火を踏み消す
  if (!h.camp) return false;
  if (G.stageTime - (h.campHitT || -9) > CAMP_HIT_WINDOW) h.campHits = 0;
  h.campHits = (h.campHits || 0) + 1; h.campHitT = G.stageTime;
  shake(2, 0.1); Sound.play('clank'); fx({ kind: 'pick', x: h.x, y: h.y, life: 0.22 });
  burst(h.x, h.y, ['#ff8020', '#ffe060', '#606060'], 6);
  popAt({ text: `バシッ ${h.campHits}/${CAMP_HITS}`, x: h.x * CS + CS / 2, y: h.y * CS - 4, t: 0.7, color: '#ffffff' });
  if (h.campHits >= CAMP_HITS) {
    h.camp = false; h.lastHit = G.stageTime; h.campCd = G.stageTime + CAMP_COOLDOWN; h.campHits = 0;
    popAt({ text: '焚き火を踏み消した！', x: h.x * CS + CS / 2, y: h.y * CS - 14, t: 1.3, color: '#FFE600', big: true });
    msg(`${h.name}の焚き火を踏み消した！ 休憩は中断だ。`); viewer('praise', 2, 2);
  }
  return true;
}
window.__x = { campHit: h => campHit(h), newsHeadline: r => newsHeadline(r), scoopEvent: (...a) => scoopEvent(...a) };

// =====================================================================
//  全3編キャンペーン：伝説の勇者の登場演出・パッシブの見た目
// =====================================================================
function legendEntrance(h) {
  const L = LEGENDS[h.legend]; if (!L) return;
  dmPush(`【${h.name}】${L.line}`, '#FFE070', 2, 'hero', true);
  const pool = DM_VIEWER.bossEnter.concat(DM_VIEWER.parody);
  for (const t of pickN(pool, 6)) dmPush(t, DM_COLORS.viewer, 0);
  const pas = [h.dbl ? '2回行動' : '', h.aura ? '範囲オーラ' : '', h.barrier ? '属性結界' : ''].filter(Boolean).join('・');
  banner('伝説の勇者 襲来！', `${h.name}（${pas}）`, 3);
  pipEvent('boss', h.x, h.y, `伝説の勇者 ${L.pname}`, h);
  shake(6, 0.4); Sound.play('alert');
  msg(`伝説の勇者「${h.name}」が現れた！ パッシブ：${pas}`);
}
// 伝説の勇者のオーラ（周囲3マスの範囲）・属性結界（六角の光）：暗さの後に描くのでいつでも見える
function drawLegendMarks() {
  for (const p of G.parties) for (const h of p.members) {
    if (!(h.legend || h.aura) || !h.entered || h.hp <= 0 || h.rx === undefined) continue;
    const cx = Math.round(h.rx) + CS / 2, cy = Math.round(h.ry) + CS / 2;
    ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000';
    const tag = '伝説' + (h.dbl ? '⚡' : '') + (h.aura ? '◎' : '') + (h.barrier ? '⬡' : '');   // ⚡2回行動 ◎オーラ ⬡結界
    ctx.strokeText(tag, cx, cy - 26); ctx.fillStyle = '#ffe070'; ctx.fillText(tag, cx, cy - 26); ctx.lineWidth = 1; ctx.textAlign = 'left';
  }
}
// 2回行動：うっすら残像
function legendGhost(h, px, py) {
  ctx.globalAlpha = 0.35;
  put(charFrame('hero_' + h.type + '_' + h.rank, frameOf(h)), px - 5 - (h.faceR ? 8 : -8), py - 10, CS + 10, !h.faceR);
  ctx.globalAlpha = 1;
}
window.__ed = { setEdition: e => setEdition(e), spawnMonster: (...a) => spawnMonster(...a), ED_DATA, EDITIONS, LEGENDS, editionUnlocked: e => editionUnlocked(e), chapterUnlocked: (c, e) => chapterUnlocked(c, e), stageUnlocked: (s, e) => stageUnlocked(s, e),
  chaptersCleared: e => chaptersCleared(e), stagesCleared: e => stagesCleared(e), setDebugAll: v => setDebugAll(v), debugAll: () => debugAll(), dexEd, get EDITION() { return EDITION; } };

// =====================================================================
//  第四編「大配信時代・異世界侵攻編」
//  ・リスナー随伴：登録者数が多いほどリスナーの数・HP・攻撃力が上がる。推しをかばい（被ダメの半分を肩代わり）、投げ銭で回復・強化
//  ・名台詞の吹き出し：進軍中・戦闘中・ピンチ時・撃破時（提供された台詞のみを使う）
//  ・応援弾幕（水色・ピンク・金）vs 実況民弾幕（白・赤・黄）：戦況ゲージで流れる割合が変わる
// =====================================================================
const FAN_COLORS = ['#7fe8ff', '#ff8fd0', '#ffd84a'], JIKKYO_COLORS = ['#ffffff', '#ff4a4a', '#fff04a'];
const STREAM_FAN_HALF = 40, STREAM_JIKKYO_HALF = 40;   // 前半・後半の境目（後半＝仮想ライバー勢・ラスボス決戦）
const streamData = h => STREAMER_DATA.find(d => d.no === h.streamer);
// 台詞の使い分け：最初＝進軍、最後＝ピンチ・撃破、その間＝戦闘（台詞が多いラスボスは最後から2番目がピンチ）
function streamLine(h, kind) {
  const d = streamData(h); if (!d) return null;
  const L = d.lines, n = L.length;
  if (kind === 'march') return L[0];
  if (kind === 'defeat') return L[n - 1];
  if (kind === 'pinch') return n >= 6 ? L[n - 2] : L[n - 1];
  const mid = n >= 3 ? L.slice(1, n >= 6 ? n - 2 : n - 1) : L.slice(1);
  return mid.length ? mid[rnd(mid.length)] : L[0];
}
// ----- 弾幕 -----
function streamPool(fan) {
  const A = fan ? STREAM_FAN : STREAM_JIKKYO, half = fan ? STREAM_FAN_HALF : STREAM_JIKKYO_HALF;
  if (A.length <= half) return A;
  const ci = chapterOf(G.stageIdx);
  return ci >= 4 ? A.slice(half) : A.slice(0, half);       // 第1〜4章は前半、第5〜8章は後半のコメント
}
function streamComments(fan, n, big = false) {
  const P = streamPool(fan); if (!P.length) return;
  for (let i = 0; i < n; i++) dmPush(P[rnd(P.length)], (fan ? FAN_COLORS : JIKKYO_COLORS)[rnd(3)], big && i === 0 ? 1 : 0, 'viewer');
  G.rivalCnt = G.rivalCnt || { fan: 0, jk: 0 }; G.rivalCnt[fan ? 'fan' : 'jk'] += n;
}
// 戦況ゲージ（−1＝実況民優勢 〜 +1＝応援優勢）：配信者側のHP・撃破・水没などで動く
function rivalUpdate(dt) {
  const hs = allHeroes(); let target = 0;
  if (hs.length) {
    const r = hs.reduce((a, h) => a + h.hp / h.maxHp, 0) / hs.length;
    const wet = hs.filter(h => isWater(h.x, h.y)).length / hs.length;
    target = (r - 0.55) * 2 - wet * 0.6 + (G.maou.carried ? 0.6 : 0);
  } else target = G.phase === 'play' ? -0.3 : 0;
  G.rivalKick = (G.rivalKick || 0) * Math.exp(-dt / 4);
  G.rival = Math.max(-1, Math.min(1, (G.rival || 0) + ((target + G.rivalKick) - (G.rival || 0)) * Math.min(1, dt * 1.5)));
}
function rivalAmbient(dt) {
  DM.ambT -= dt; if (DM.ambT > 0) return true;
  DM.ambT = 0.9 + Math.random() * 0.7;
  if (DM.queue.length > 4) return true;
  const fanP = G.phase === 'prep' ? 0.5 : 0.5 + 0.42 * (G.rival || 0);
  const n = 1 + (Math.abs(G.rival || 0) > 0.5 ? 1 : 0);
  streamComments(Math.random() < fanP, n);
  return true;
}
// ----- リスナーの種類：くじ引きで決める（強さ・色が違う） -----
function rollListenerKind(only) {
  const L = only ? LISTENER_KINDS.filter(K => only.includes(K.id)) : LISTENER_KINDS, tot = L.reduce((a, K) => a + K.w, 0);
  let r = Math.random() * tot; for (const K of L) { r -= K.w; if (r <= 0) return K; } return L[0];
}
function makeListener(p, oshi, k, kind) {
  const K = kind || rollListenerKind(), L = makeHero(K.id, 0, null, p);
  L.maxHp = L.hp = Math.max(1, Math.round(L.hp * k * K.mul)); L.atk *= k * K.mul; L.oshi = oshi; L.tipT = 3 + Math.random() * 3; L.lsKind = K.id;
  L.name = K.name;
  return L;
}
// ----- リスナー（応援団） -----
function addListeners(p) {
  if (!((G.mode === 'story' && (ED().stream || G.event)) || G.mode === 'ura')) return;
  const add = [];
  for (const h of p.members) {
    if (!h.streamer) continue;
    const d = streamData(h); if (!d) continue;
    const n = listenerCount(d.subscribers) + (G.mode === 'ura' && G.ura ? G.ura.mods.listenerAdd || 0 : 0), k = streamPow(d.subscribers);
    h.listeners = [];
    for (let i = 0; i < n; i++) {
      const L = makeListener(p, h, k);
      h.listeners.push(L); add.push(L);
    }
  }
  if (!add.length) return;
  // 推しのすぐ後ろに並べる（入場の順番）
  const out = [];
  for (const h of p.members) { out.push(h); if (h.listeners) out.push(...h.listeners); }
  p.members = out;
}
// かばう：推しが受けるダメージの半分を、1マス以内のリスナーが肩代わり
function listenerCover(t, dmg) {
  const L = (t.listeners || []).find(o => o.hp > 0 && o.entered && Math.abs(o.x - t.x) + Math.abs(o.y - t.y) <= 1);
  if (!L) return dmg;
  const part = dmg * 0.5; L.hp -= part; dmgPop(L, part, true);
  if (!L.coverSaid || G.stageTime - L.coverSaid > 6) { L.coverSaid = G.stageTime; setBubble(L, 'q', 0.8); }
  return dmg - part;
}
// 投げ銭：推しが傷ついていれば回復、元気なら攻撃力アップ（4秒）
function listenerTip(L, dt) {
  const o = L.oshi; if (!o || o.hp <= 0 || !L.entered || L.hp <= 0) return;
  L.tipT -= dt; if (L.tipT > 0) return;
  L.tipT = 5 + Math.random() * 3;
  if (o.hp < o.maxHp * 0.7) { const v = o.maxHp * 0.08 * (G.mode === 'ura' && G.ura ? G.ura.mods.tipHealMul || 1 : 1); o.hp = Math.min(o.maxHp, o.hp + v); fx({ kind: 'aura', x: o.x, y: o.y, life: 0.5, c: '#7fe8ff' }); }
  else if (!o.tipBuff) { o.tipBuff = 4; o.tipAtk = o.atk * 0.25; o.atk += o.tipAtk; fx({ kind: 'aura', x: o.x, y: o.y, life: 0.5, c: '#ffd84a' }); }
  G.tips = (G.tips || []); if (G.tips.length < 24) G.tips.push({ x: L.rx !== undefined ? L.rx + CS / 2 : L.x * CS, y: L.ry !== undefined ? L.ry : L.y * CS, tx: o.rx !== undefined ? o.rx + CS / 2 : o.x * CS, ty: o.ry !== undefined ? o.ry : o.y * CS, t: 0 });
  G.rivalKick = (G.rivalKick || 0) + 0.12;
  if (dmCool('tip', 2.5)) streamComments(true, 1);
}
// ----- 名台詞と弾幕のイベント -----
function streamEntrance(h) {
  const d = streamData(h); if (!d) return;
  dmPush(`【${d.name}】${streamLine(h, 'march')}`, '#FFE070', 2, 'hero', true);
  if (h.boss) {
    banner('最終章ラスボス 降臨！', `${d.name}（登録者${d.subsText}）`, 3.2);
    streamComments(false, 8, true); streamComments(true, 3);
    pipEvent('boss', h.x, h.y, d.name, h); shake(7, 0.5); Sound.play('alert');
  } else { streamComments(true, 4, true); streamComments(false, 2); }
  msg(`${d.name}（${d.role}・登録者${d.subsText}）がリスナー${(h.listeners || []).length}人を連れて侵攻してきた！`);
}
function streamDown(h, p) {
  if (h.oshi) {   // リスナー撃破
    G.rivalKick = (G.rivalKick || 0) - 0.08;
    return;
  }
  const d = streamData(h); if (!d) return;
  const line = streamLine(h, 'defeat');
  (G.ghostSays ||= []).push({ x: h.x, y: h.y, rx: h.rx, ry: h.ry, say: { text: line, t: 2.8, lines: null } });
  dmPush(`【${d.name}】${line}`, '#FFE070', 2, 'hero', true);
  G.rivalKick = (G.rivalKick || 0) - 0.7;
  streamComments(false, h.boss ? 8 : 4, true);
  // 推しが倒れるとリスナーは散り散りに帰っていく
  for (const L of h.listeners || []) if (L.hp > 0) { L.oshi = null; L.fleeing = true; L.goHome = true; }
}
function streamEscape(h, p) {
  if (h.streamer) for (const L of h.listeners || []) if (L.hp > 0) { L.fleeing = true; L.goHome = true; }
}
// 毎フレーム：戦闘・ピンチの名台詞、投げ銭、ゲージ、撃破台詞の残り時間
function streamTick(dt) {
  if (!G || !((G.mode === 'story' && (ED().stream || G.event)) || G.mode === 'ura')) return;
  if (G.mode === 'story' && (G.phase === 'play' || G.phase === 'prep')) rivalUpdate(dt);
  for (const s of G.ghostSays || []) s.say.t -= dt;
  if (G.ghostSays) G.ghostSays = G.ghostSays.filter(s => s.say.t > 0);
  for (const t of G.tips || []) t.t += dt;
  if (G.tips) G.tips = G.tips.filter(t => t.t < 0.6);
  if (G.phase !== 'play') return;
  for (const p of G.parties) for (const h of p.members) {
    if (h.goHome) { h.fleeing = true; continue; }
    if (h.oshi) { listenerTip(h, dt); continue; }
    if (!h.streamer || !h.entered || h.hp <= 0) continue;
    if (h.tipBuff > 0) { h.tipBuff -= dt; if (h.tipBuff <= 0) { h.atk -= h.tipAtk || 0; h.tipBuff = 0; h.tipAtk = 0; } }
    if (!h.pinchSaid && h.hp < h.maxHp * 0.35) {          // ピンチ
      h.pinchSaid = true; heroBubble(h, streamLine(h, 'pinch'), SAY_TIME, true);
      G.rivalKick = (G.rivalKick || 0) - 0.3; streamComments(true, 2); streamComments(false, 2);
      continue;
    }
    h.lineCd = (h.lineCd === undefined ? 4 : h.lineCd) - dt;
    if (h.lineCd <= 0 && G.monsters.some(m => !m.dead && manhattan(m, h) <= 2)) {   // 戦闘中
      h.lineCd = 9 + Math.random() * 5;
      heroBubble(h, streamLine(h, 'battle'));
    }
  }
}
// 撃破時の吹き出し・投げ銭の光（描画）
function drawStreamWorld() {
  if (!G.ghostSays && !G.tips) return;
  for (const s of G.ghostSays || []) drawSayBox(s.say, (s.rx !== undefined ? s.rx : s.x * CS) + CS / 2, (s.ry !== undefined ? s.ry : s.y * CS) - 8);
  for (const t of G.tips || []) {
    const k = t.t / 0.6, x = t.x + (t.tx - t.x) * k, y = t.y + (t.ty - t.y) * k - Math.sin(k * Math.PI) * 18;
    ctx.fillStyle = '#ffd84a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    ctx.strokeText('¥', x, y); ctx.fillText('¥', x, y); ctx.lineWidth = 1; ctx.textAlign = 'left';
  }
}
// 画面上部：応援 vs 実況民ゲージ
function drawRivalMeter() {
  if (!G || !((G.mode === 'story' && ED().stream) || G.mode === 'ura') || !(G.phase === 'play' || G.phase === 'prep')) return;
  const ura = G.mode === 'ura', LA = ura ? '王国軍' : '応援', LB = ura ? '魔王信者' : '実況民';
  const w = Math.min(320, cv.lw * 0.5), x = (cv.lw - w) / 2, y = (HUD && HUD.top || 0) + 6 + ((HUD && HUD.progH) || 0), r = (G.rival || 0);   // 進捗バーがある時はその下
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 54, y - 2, w + 108, 18);
  const mid = x + w / 2 + r * w / 2;
  ctx.fillStyle = ura ? '#5aa8ff' : '#ff8fd0'; ctx.fillRect(x, y, mid - x, 14);
  ctx.fillStyle = ura ? '#c070ff' : '#e8e8e8'; ctx.fillRect(mid, y, x + w - mid, 14);
  ctx.fillStyle = '#ffd84a'; ctx.fillRect(mid - 2, y - 2, 4, 18);
  ctx.font = 'bold 12px sans-serif'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = '#000';
  ctx.textAlign = 'right'; ctx.strokeText(LA, x - 4, y + 7); ctx.fillStyle = ura ? '#5aa8ff' : '#7fe8ff'; ctx.fillText(LA, x - 4, y + 7);
  ctx.textAlign = 'left'; ctx.strokeText(LB, x + w + 4, y + 7); ctx.fillStyle = ura ? '#c070ff' : '#ff6a6a'; ctx.fillText(LB, x + w + 4, y + 7);
  ctx.lineWidth = 1; ctx.textAlign = 'center';
}
window.__stream = { STREAMER_DATA, STREAM_FAN, STREAM_JIKKYO, streamLine: (h, k) => streamLine(h, k), listenerCount, streamPow, get rival() { return G.rival; } };

// =====================================================================
//  裏ストーリー『魔王のくせになまいきだ。』（攻め側逆転・無限階層モード）
//  ・図鑑で出会った勇者（82名）・配信者勇者（61名）から最大10体（5体×2段）のデッキを編成して出撃
//  ・B1F→B2F→…：各階層10分以内に魔王を地上のお城まで連行すればクリア → 王国軍・3択カードガチャ（全120種）で強化
//  ・下部：左に王国財務（働きネコ）Lv、中央に10スロット（再出撃クールダウン）、右に王国魔導砲（にゃんこ砲）
//  ・上部ツールバー：⏱10分タイマー・🚩指揮棒・⚡落雷・☀️干ばつ・💸赤スパチャ・📜取得カード・🏠
//  ・生意気な魔王AI：自動で掘り広げ・魔物育成・異常種・水没トラップ・養分ダム決壊・大悪魔召喚・落石（階層ごとに賢く）
//  ・対立弾幕：王国軍・魔王アンチ（青・白・金） vs 魔界民・魔王信者（紫・赤）
// =====================================================================
const URA_MAPS = ['cave', 'water', 'cave', 'lava', 'abyss', 'maze', 'sky', 'abyss'];
const URA_TIME = 600;                                        // 制限時間 10:00
const URA_STORE_BEST = 'dungeonEcoUraBest_v1', URA_STORE_DECK = 'dungeonEcoUraDeck_v1', URA_STORE_DEPLOY = 'dungeonEcoUraDeploy_v1', STORE_KILLBY = 'dungeonEcoKillBy_v1';
const URA_FREE = ['p1', 'p2', 'p3', 'p4'];                   // 最初から使える勇者
const URA_ANTI_EX = ['魔王調子乗りすぎだろ懲らしめろ！', '勇者編成センス神！', 'そこだ落雷撃てー！', '魔王連行きたあああ！'];
const URA_SHINJA_EX = ['魔王様負けるなー！', 'また勇者が養分になってて草', '異常種で返り討ちだ！'];
const URA_URGENT = ['時間ないぞ急げ！', '総攻撃だあああ！', '魔王逃げ切るな！'];
const URA_GACHA = { LR: ['レジェンドカードえぐいｗ', '神引ききたあああ！'], SR: ['神引ききたあああ！'], R: ['これで深層いけるぞ！'], N: ['これで深層いけるぞ！'] };
const URA_ANTI_FROM_FAN = ['神回確定すぎる！', '絶対勝てるよ！', 'ここで勝ったら伝説！', '負けるな頑張れ！', '最強パーティーすぎる！', '奇跡の逆転劇見せて！', '頑張れ頑張れ負けるな！', '最後まで応援し続けるぞ！'];
const URA_ANTI_COL = ['#5aa8ff', '#ffffff', '#ffd84a'], URA_SHINJA_COL = ['#c070ff', '#ff4a4a'];
// 王国予算はにゃんこ風の桁（狂乱ユニットはコスト150〜3500）
const FIN_REGEN = [20, 30, 45, 60, 80, 100, 125, 150], FIN_CAP = [3000, 4500, 6000, 8000, 10000, 13000, 16000, 20000], FIN_COST = [600, 1000, 1500, 2200, 3000, 4000, 5200];
const MIRACLES = {
  bolt: { icon: '⚡', name: '落雷', cost: 300, cd: 18 },
  dry:  { icon: '☀️', name: '干ばつ', cost: 400, cd: 35 },
  spa:  { icon: '💸', name: '赤スパ', cost: 600, cd: 40 },
};
const CANNON_TIME = 40;                                      // 魔導砲の満タンまで（秒）
const uraOn = () => G && G.mode === 'ura';
const uraBest = () => Math.max(0, loadJSON(URA_STORE_BEST, 0) | 0);
const uraUnlocked = () => true;                              // 初期勇者4名でいつでも遊べる

// ----- 図鑑連動：出会ったキャラだけ使える -----
const URA_ALL = () => HERO_DATA.map(d => personaId(d.no)).concat(STREAMER_DATA.map(d => streamId(d.no)), EVENT_STAGES.map(e => frenzyId(e.no)), URA_EVENTS.map(e => uraEvId(e.no)), NEW_JOBS);
const uraHas = id => URA_FREE.includes(id) || (typeof heroAllOpen === 'function' && heroAllOpen() && !!HERO_TYPES[id]) || (HERO_TYPES[id] && HERO_TYPES[id].uraEv ? (uraTokutenOpen() || uevHas(HERO_TYPES[id].uraEv)) : HERO_TYPES[id] && HERO_TYPES[id].frenzy ? frenzyHas(HERO_TYPES[id].frenzy) : dex.has(id));
function uraUnlockHint(id) {
  const S = HERO_TYPES[id]; if (!S) return '';
  if (NEW_JOBS.includes(id)) return '表ストーリーで、特殊種や新しい魔物への対策として現れる勇者と出会うと解放！';
  if (S.uraEv) return `裏ストーリーのイベント「${URA_EVENTS[S.uraEv - 1].title}」をクリアすると獲得！`;
  if (S.frenzy) return `イベントストーリー「${EVENT_STAGES[S.frenzy - 1].title}」をクリアするとスカウト！`;
  if (S.streamer) return '表ストーリーの第四編で出会うと解放！';
  const no = S.persona;
  const ed = S.boss ? (no === 82 ? 0 : no <= 54 ? 0 : no <= 68 ? 1 : 2) : (S.tier <= 2 ? 0 : S.tier === 3 ? 1 : 2);
  return `表ストーリーの${EDITIONS[ed].name}で出会うと解放！`;
}
const uraName = id => { const S = HERO_TYPES[id]; return S.streamer || S.frenzy ? S.sname : S.persona ? HERO_DATA[S.persona - 1].name : S.name; };
const uraSubs = id => { const S = HERO_TYPES[id]; return S.streamer ? STREAMER_DATA.find(o => o.no === S.streamer).subscribers : 0; };
// 形態進化（第1形態→第2形態）：表ストーリーで3回以上倒す、または裏ストーリーで5回以上出撃
const killBy = (() => { const v = loadJSON(STORE_KILLBY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })();
const uraDeploys = (() => { const v = loadJSON(URA_STORE_DEPLOY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })();
function noteKillBy(type) { if (!G || G.mode !== 'story') return; killBy[type] = (killBy[type] || 0) + 1; if (killBy[type] <= 10) saveJSON(STORE_KILLBY, killBy); }
const uraCanAwaken = id => (killBy[id] || 0) >= 3 || (uraDeploys[id] || 0) >= 5;
// ----- デッキ（最大10体：5体×2段） -----
function uraDeck() {
  const v = loadJSON(URA_STORE_DECK, null);
  const deck = Array.isArray(v) ? v.filter(e => e && HERO_TYPES[e.id] && uraHas(e.id)).slice(0, 10).map(e => ({ id: e.id, form: e.form === 2 && uraCanAwaken(e.id) ? 2 : 1 })) : [];
  if (!deck.length) for (const id of URA_FREE) deck.push({ id, form: 1 });
  return deck;
}
const saveUraDeck = deck => saveJSON(URA_STORE_DECK, deck.slice(0, 10));
function uraAutoDeck() {
  const ids = URA_ALL().filter(uraHas).sort((a, b) => uraBaseCost(a) - uraBaseCost(b));
  const pick = ids.length <= 10 ? ids : ids.slice(0, 5).concat(ids.slice(-5));
  return pick.map(id => ({ id, form: uraCanAwaken(id) ? 2 : 1 }));
}
// ----- コスト・クールダウン -----
// 低コスト量産キャラ（50G〜120G）：見習い・基本職・動物使い・新人系。壁役・偵察役として連打できる
const URA_LOW_COST = { p1: 50, p6: 60, p2: 75, p3: 80, p4: 80, p5: 90, p20: 100, p23: 100, p19: 110, p37: 120 };
function uraBaseCost(type) {
  const S = HERO_TYPES[type]; if (!S) return 99;
  if (URA_LOW_COST[type]) return URA_LOW_COST[type];
  let c;
  if (S.frenzyCost) return S.frenzyCost;                    // 狂乱ユニット：提供されたコストそのまま
  if (S.streamer) { c = Math.round(30 + 22 * Math.log10(Math.max(1, uraSubs(type)) / 10000)); if (S.boss) c += 80; }
  else c = S.boss ? 110 + (S.persona >= 69 ? 30 : 0) : 15 + (S.tier || 1) * 12;
  c *= 10;
  if (S.arch === 'thief' || (S.streamer && /工兵|暗殺|掃除/.test(STREAMER_DATA.find(o => o.no === S.streamer).role))) c = Math.round(c * 0.6);   // 盗賊・工兵は安い
  return Math.round(c);
}
function uraCost(type, form = 1) {
  const S = HERO_TYPES[type], M = (G && G.ura && G.ura.mods) || {};
  let c = uraBaseCost(type) * (form === 2 ? 1.5 : 1) * (M.costMul || 1);
  if (S.boss) c *= M.bossCostMul || 1;
  if (S.streamer && uraSubs(type) >= 10000000) c *= M.bigCostMul || 1;
  if (uraBaseCost(type) <= 500) c *= M.cheapCostMul || 1;
  return Math.max(50, Math.round(c));
}
const uraCd = (type, form) => Math.max(1.5, (3 + uraBaseCost(type) * 0.012) * (form === 2 ? 1.2 : 1) * ((G.ura && G.ura.mods.cdMul) || 1));
// ----- カードの効果（累積） -----
function uraMods(list) {
  const M = {};
  for (const c of list) for (const k in c.fx) {
    const v = c.fx[k];
    if (/Mul$/.test(k) || /^(atk|hp)_/.test(k)) M[k] = (M[k] || 1) * v; else M[k] = (M[k] || 0) + v;
  }
  return M;
}
const ARCH_GROUP = { warrior: 'melee', knight: 'melee', fighter: 'melee', hero: 'melee', buddy: 'melee', paladin: 'melee', dancer: 'melee', merchant: 'melee',
                     mage: 'magic', archmage: 'magic', sage: 'magic', hunter: 'ranged', thief: 'thief', priest: 'healer', bard: 'healer',
                     exorcist: 'magic', tamer: 'ranged', alchemist: 'magic', dragoon: 'melee', inquisitor: 'melee' };
// ----- 開始（新しい挑戦） -----
function startUra(diff) {
  setEdition(0);
  newGame('ura', diff); syncSkills();
  const deck = uraDeck();
  G.ura = { floor: 0, deck, combos: comboActive(deck), slots: deck.map(e => ({ id: e.id, form: e.form, cd: 0, cdMax: 1 })), cards: [], mods: {}, deployed: 0, spent: 0, kills: 0, totalTime: 0,
            gold: 0, fin: 0, cannon: 0, tool: 'flag', flag: null, ring: null, beam: null, cd: { bolt: 0, dry: 0, spa: 0 } };
  if (typeof gloryPending !== 'undefined' && gloryPending) { G.ura.glory = gloryPending; gloryPending = null; }   // 栄光の間
  document.body.classList.add('ura');
  uraFloor(1);
  comboStart(G.ura.combos);
}
// 階層の開始：新しいダンジョン（魔王AIが掘った迷宮）
function uraFloor(n) {
  if (G.ura.glory && typeof gloryFloor === 'function') return gloryFloor(n);   // 栄光の間：歴代マップを再現
  const U = G.ura, M = U.mods = uraMods(U.cards.concat(U.combos || []));
  U.floor = n;
  const map = URA_MAPS[(n - 1) % URA_MAPS.length];
  G.map = buildMap(map); G.chapter = Math.min(7, n - 1);
  G.wq = grid0(); G.fall = grid0(); G.wn = grid0(); G.wm = grid0(); G.slime = grid0();
  G.fever = {}; G.lotus = new Set(); G.motes = []; G.circles = []; G.cellMana = grid0(); G.monsters = []; G.eggs = []; G.lbul = []; G.bones = []; G.nests = new Set(); G.springs = []; G.effects = []; G.crystals = [];
  G.knowledge = { deadEnds: new Set(), traps: new Set() }; G.maou.carried = false; G.loseT = 0;
  G.stats = { killed: 0, born: 0, escaped: 0 };
  const ai = n - 1;                                          // 魔王AIの賢さ（階層ごとにインフレ）
  for (const g in G.levels) G.levels[g] = Math.min(9, Math.floor(ai * 0.8) + (g === 'moss' || g === 'bug' ? 1 : 0));
  syncSkills();
  const cfg = MAPS[map];
  placeSprings(cfg.springs, cfg.springsFrom || 16, cfg.springsTo || 35);
  buryTreasures();
  Object.assign(U, { ai, gold: 1200 + (M.startGold || 0) + (M.floorGold || 0), goldT: 0, fin: Math.min(7, M.finStart || 0), cannon: Math.min(100, M.cannonStart || 0), flag: null, ring: null, beam: null, tool: 'flag',
    aiT: 4, varT: 35, trapT: 30, damT: 45, sumT: 50, morale: 0, spaT: 0, dryT: 0, last: null, limit: URA_TIME + (M.timeAdd || 0), urg: 0, honki: 0, honkiShockT: 0, cd: { bolt: 0, dry: 0, spa: 0 } });
  for (const s of U.slots) s.cd = 0;
  resetForRound();
  G.power = 99999;                                          // 魔王AIの掘パワー（掘る速さは時間で決まる）
  G.phase = 'prep'; G.prepStage = 'dig'; G.paused = false;
  uraBuildDungeon(ai);
  G.prepStage = 'place';
  placeMaou(U.home.x, U.home.y);
  uraPlusInit();                                             // 2本のツルハシ（黒曜石が掘る最奥地ルートを決める）
  G.warning = 0; G.paused = false;
  banner(`B${n}F`, `魔王のくせになまいきだ。／制限時間 ${Math.floor(U.limit / 60)}:${String(U.limit % 60).padStart(2, '0')}`, 3);
  msg(`B${n}F：下の出撃ボタンで勇者を送り込み、10分以内に魔王を地上のお城まで連行せよ！`);
  uraRenderDock(true); uraRenderTop(true);
  if (typeof fitLayout === 'function') fitLayout();
  Sound.startBgm(tempo);
}
// 魔王AIの初期ダンジョン：入り口から蛇行しながら深く掘り、枝道と玉座の間を作る（階層が深いほど広く深い）
function uraBuildDungeon(ai) {
  const depth = Math.min(H - 6, 14 + ai * 3);
  let x = ENTRANCE.x, y = 1;
  dig(x, y, true);
  const path = [{ x, y }];
  let guard = 0;
  while (y < depth && guard++ < 900) {
    const r = Math.random();
    let nx = x, ny = y;
    if (r < 0.45) ny++; else if (r < 0.72) nx--; else nx++;
    if (nx < 2 || nx > W - 3) continue;
    if (dig(nx, ny, true) || isPath(nx, ny)) { x = nx; y = ny; path.push({ x, y }); }
    else if (ny === y + 1 && guard > 400) y++;            // 岩盤で詰まったら諦めて次の段へ
  }
  const branches = Math.min(14, 3 + ai * 2);
  for (let b = 0; b < branches; b++) {
    const s = path[rnd(path.length)]; let bx = s.x, by = s.y;
    const dx = Math.random() < 0.5 ? -1 : 1, len = 3 + rnd(6);
    for (let i = 0; i < len; i++) { const nx = bx + dx, ny = by + (Math.random() < 0.25 ? 1 : 0); if (nx < 2 || nx > W - 3 || ny > H - 3) break; if (dig(nx, ny, true) || isPath(nx, ny)) { bx = nx; by = ny; } else break; }
  }
  const last = path[path.length - 1];
  for (let i = -1; i <= 1; i++) for (let j = 0; j <= 1; j++) dig(last.x + i, last.y + j, true);   // 玉座の間
  let home = last;
  if (Math.hypot(home.x - ENTRANCE.x, home.y - ENTRANCE.y) <= 5) home = path.slice().reverse().find(q => Math.hypot(q.x - ENTRANCE.x, q.y - ENTRANCE.y) > 6) || last;
  if (!isPath(home.x, home.y) || Math.hypot(home.x - ENTRANCE.x, home.y - ENTRANCE.y) <= 5) {   // 念のため：深い所へまっすぐ掘る
    for (let yy = 1; yy <= 10; yy++) dig(ENTRANCE.x, yy, true);
    home = { x: ENTRANCE.x, y: 10 };
    if (!isPath(home.x, home.y)) { const t = tile(home.x, home.y); t.t = 'path'; t.np = 0; t.mp = 0; }
  }
  G.ura.home = { x: home.x, y: home.y };
}
// ----- 出撃 -----
function uraDeploy(i) {
  const U = G.ura; if (!U || G.phase !== 'play') return;
  const s = U.slots[i]; if (!s) return;
  if (s.cd > 0) { msg(`${uraName(s.id)}は再出撃の準備中（あと${Math.ceil(s.cd)}秒）`); return; }
  const cost = uraCost(s.id, s.form);
  if (U.gold < cost) { msg(`王国予算が足りません（${cost}G 必要）`); Sound.play('puzzled'); return; }
  U.gold -= cost; U.spent += cost; U.deployed++;
  s.cdMax = s.cd = uraCd(s.id, s.form);
  uraDeploys[s.id] = (uraDeploys[s.id] || 0) + 1; saveJSON(URA_STORE_DEPLOY, uraDeploys);
  const twin = Math.random() < (U.mods.twinChance || 0);
  uraSpawn(s.id, s.form, cost);
  if (twin) { uraSpawn(s.id, s.form, cost); G.toast = { text: `双子出撃！ ${uraName(s.id)}がもう1体！`, t: 2 }; }
  // 連携ボーナス：掛け合いペアを続けて送り込むと士気UP
  const nm = HERO_TYPES[s.id].persona ? HERO_DATA[HERO_TYPES[s.id].persona - 1].name : null;
  if (nm && U.last && HERO_CROSS_TALKS.some(t => (t.a === nm && t.b === U.last) || (t.b === nm && t.a === U.last))) {
    U.morale = 15; banner('連携ボーナス！', '士気UP：15秒間 全勇者の攻撃力×1.25', 2.2); Sound.play('evolve');
    uraComments(true, 3, true);
  }
  U.last = nm;
  if (Math.random() < 0.5) uraComments(true, 1);
  uraRenderDock();
}
function uraSpawn(id, form, cost) {
  const U = G.ura, M = U.mods;
  G.veterans = []; G.pendingVets = [];
  spawnParty([id], false);
  const p = G.parties[G.parties.length - 1];
  const awake = form === 2 || M.allAwaken > 0;
  for (const h of p.members) {
    const grp = h.streamer ? 'streamer' : ARCH_GROUP[h.arch || h.type] || 'melee';
    let ka = (M.atk_all || 1) * (M['atk_' + grp] || 1), kh = (M['hp_' + grp] || 1);
    if (h.oshi) { ka = M.atk_all || 1; kh = 1; }
    if (cost <= 500 && !h.oshi) { ka *= M.cheapAtkMul || 1; kh *= M.cheapHpMul || 1; }
    if (h.streamer) kh *= M.streamerHpMul || 1;
    if (awake && !h.oshi) { ka *= 1.5; kh *= 1.5; h.rank = 1; h.name = RANK_TITLES[h.type][1]; h.awake = true; }
    h.atk *= ka; h.maxHp = Math.round(h.maxHp * kh); h.hp = h.maxHp;
    if (h.heal) h.heal *= M.healMul || 1;
    if (M.moveMul) h.moveInt /= M.moveMul;
    if (M.digMul) h.moveInt /= 1 + (1 / M.digMul - 1) * 0.5;   // 通路突破（旧・壁掘り速度）：勇者は壁を掘らないので移動速度に変換
    if (HERO_TYPES[id].uraEv && !h.oshi) h.uraEvUnit = true;  // 裏イベント特典キャラ
    fzOnSpawn(h, p);                                         // コンボ・狂乱ユニットの能力
  }
  if (typeof heroLvApply === 'function') heroLvApply(id, p.members);   // キャラLv：HP・攻撃力（Lv.99で20000倍）
  (U.usedIds ||= {})[id] = (U.usedIds[id] || 0) + 1;
  if (HERO_TYPES[id].uraEv) uevShout(1, true);
  if (/ライオネル/.test(uraName(id))) emonScene('ultimate', 4, 1);   // 配信王の出撃              // 特典キャラ出撃時の専用弾幕
  if (Math.random() < 0.35) { const cs = comboOf(id).filter(c => U.combos.includes(c)); if (cs.length) comboShout(cs[rnd(cs.length)]); }
}
// ----- 王国財務（働きネコ） -----
const finRegen = () => FIN_REGEN[G.ura.fin] * (G.ura.mods.goldRegenMul || 1) * (allHeroes().some(h => h.uraEvUnit && h.fz && h.fz.goldBoost) ? URA_EV_DEF[8].goldBoost : 1);   // 光ライオネル：財務回復ブースト
const finCap = () => Math.round(FIN_CAP[G.ura.fin] * (G.ura.mods.goldCapMul || 1));
const finCost = () => G.ura.fin >= FIN_COST.length ? Infinity : Math.round(FIN_COST[G.ura.fin] * (G.ura.mods.finCostMul || 1));
function uraFinUp() {
  const U = G.ura; if (!U || G.phase !== 'play') return;
  const c = finCost();
  if (c === Infinity) { msg('王国財務はもう最大レベルです'); return; }
  if (U.gold < c) { msg(`王国予算が足りません（${c}G 必要）`); Sound.play('puzzled'); return; }
  U.gold -= c; U.fin++; Sound.play('evolve');
  G.toast = { text: `王国財務 Lv.${U.fin + 1}！ 予算の回復 ${(finRegen() * uraBoost().inc).toFixed(1)}G/秒・上限 ${finCap()}G`, t: 2.2 };
  uraRenderDock();
}
// ----- 王国魔導砲（にゃんこ砲）：最前線の勇者の列を貫く聖なるビーム -----
// ----- 王国魔導砲：入り口から進軍ルートに沿って最前線へ駆け抜ける極太ビーム -----
const CANNON = { len: 14, step: 0.07, charge: 0.45, knock: 2, piyo: 1.5, crit: 0.15 };
const CANNON_DM = ['魔導砲きたあああ！', '吹き飛びすぎて草', 'ナイス砲撃！前線押し上げたぞ！'];   // 提供された反応コメント
function cannonRoute(len) {
  // 入り口からのBFS（通路のみ）。魔王に届けばその道、届かなければいちばん奥のマスへの道
  const dist = new Map(), par = new Map(), q = [{ x: ENTRANCE.x, y: ENTRANCE.y }];
  dist.set(wkey(ENTRANCE.x, ENTRANCE.y), 0);
  let goal = null, far = q[0];
  for (let i = 0; i < q.length; i++) {
    const c = q[i], d = dist.get(wkey(c.x, c.y));
    if (G.maou.placed && c.x === G.maou.x && c.y === G.maou.y) { goal = c; break; }
    if (d > dist.get(wkey(far.x, far.y))) far = c;
    for (const [dx, dy] of DIRS) { const x = c.x + dx, y = c.y + dy, k = wkey(x, y); if (!dist.has(k) && walkable(x, y)) { dist.set(k, d + 1); par.set(k, c); q.push({ x, y }); } }
  }
  const end = goal || far, route = [];
  for (let c = end; c; c = par.get(wkey(c.x, c.y))) route.unshift({ x: c.x, y: c.y });
  if (goal) route.pop();                                       // 魔王のマスには入らない
  return { route: route.slice(0, len + 1), dist };
}
function uraCannon() {
  const U = G.ura; if (!U || G.phase !== 'play') return;
  if (U.cannon < 100) { msg(`王国魔導砲はチャージ中（${Math.floor(U.cannon)}%）`); return; }
  U.cannon = 0;
  const w = U.mods.cannonWidth || 0, dmg = (180 + U.ai * 60) * (U.mods.cannonDmgMul || 1);
  const { route, dist } = cannonRoute(CANNON.len + w * 2);
  let hit = 0, kills = 0; const once = onceSet();
  // 発射予兆：お城の砲門が光り、重いチャージ音
  (G.wcells ||= []).push({ x: ENTRANCE.x, y: ENTRANCE.y, s: 'beam', t: 0, life: CANNON.charge + 0.3, ph: 0, big: true });
  Sound.play('circle'); Sound.play('vortex'); emonScene('ultimate', 2, 0.6);
  dmPush(CANNON_DM[0], URA_ANTI_COL[0], 1, 'viewer');
  msg('🔱 王国魔導砲 発射！ 極太ビームが進軍ルートを駆け抜ける！');
  delay(CANNON.charge, () => { Sound.play('thud'); shake(3, route.length * CANNON.step + 0.3); });
  route.forEach((c, i) => delay(CANNON.charge + i * CANNON.step, () => {
    (G.wcells ||= []).push({ x: c.x, y: c.y, s: 'beam', t: 0, life: 0.55, ph: i });
    if (same(c, G.maou)) uraMaouHit(true, null);              // 魔導砲が移動中の魔王に命中
    let any = false;
    for (const m of monstersOn(c)) if (once(m)) {
      any = true; hit++;
      const crit = Math.random() < CANNON.crit, d = Math.round(dmg * (crit ? 2 : 1));
      m.hp -= d; m.flash = 0.15;
      if (U.mods.cannonFreeze) m.frozen = Math.max(m.frozen || 0, U.mods.cannonFreeze);
      const dead = m.hp <= 0;
      G.pops.push({ x: (m.x + 0.5) * CS, y: m.y * CS - 4, vx: 0, vy: -150, t: 1.3, text: crit ? `CRITICAL ${d}!` : `${d}!`, color: crit ? '#ff3a30' : '#ffd84a', big: true, huge: true });
      G.pops.push({ x: (m.x + 0.5) * CS, y: m.y * CS + 14, vx: 0, vy: -110, t: 1.1, text: dead ? '撃破！' : '吹き飛ばし！', color: dead ? '#ff8040' : '#ffffff', big: true });
      if (dead) { uraWaveKill(m); kills++; continue; }
      // ノックバック：進軍方向の逆（ダンジョン奥側＝入り口から遠いマス）へ2マス、ピヨり1.5秒
      for (let k = 0; k < CANNON.knock; k++) {
        const here = dist.get(wkey(m.x, m.y)) || 0;
        const nx = DIRS.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).filter(o => walkable(o.x, o.y) && (dist.get(wkey(o.x, o.y)) || 0) > here && !same(o, G.maou) && (!MONSTERS[m.kind].horiz || o.y === m.y)).sort((a, b) => dist.get(wkey(b.x, b.y)) - dist.get(wkey(a.x, a.y)))[0];
        if (!nx) break; m.x = nx.x; m.y = nx.y;               // 描画位置（rx）はそのまま＝スライドして吹き飛ぶ
      }
      m.piyo = CANNON.piyo;
    }
    if (any) hitstop(0.05);
    if (i === route.length - 1) {                               // 行き止まり（または最大射程）で炸裂して消滅
      burst(c.x, c.y, ['#ffffff', '#ffe060', '#80e0ff'], 14); Sound.play('thud');
      (G.wcells ||= []).push({ x: c.x, y: c.y, s: 'beam', t: 0, life: 0.7, ph: 0, big: true });
      msg(`🔱 王国魔導砲：魔物${hit}体に命中${kills ? `（${kills}体撃破）` : ''}！`);
      if (hit >= 2) { dmPush(CANNON_DM[1], URA_ANTI_COL[1 % URA_ANTI_COL.length], 0, 'viewer'); dmPush(CANNON_DM[2], URA_ANTI_COL[2 % URA_ANTI_COL.length], 1, 'viewer'); }
      uraRenderDock();
    }
  }));
  if (!route.length) uraRenderDock();
  uraRenderDock();
}
// ----- 弾幕（王国軍・魔王アンチ vs 魔界民・魔王信者） -----
function uraPool2(anti) {
  if (anti) return URA_ANTI_EX.concat(URA_ANTI_FROM_FAN.filter(t => STREAM_FAN.includes(t)));
  return URA_SHINJA_EX.concat(DM_VIEWER.kill || [], DM_VIEWER.mutant || []);
}
function uraComments(anti, n, big = false, fixed) {
  const P = uraPool2(anti), C = anti ? URA_ANTI_COL : URA_SHINJA_COL;
  for (let i = 0; i < n; i++) dmPush(fixed && i === 0 ? fixed : P[rnd(P.length)], C[rnd(C.length)], big && i === 0 ? 1 : 0, 'viewer');
}
function uraAmbient(dt) {
  const U = G.ura, left = U ? U.limit - G.stageTime : 999, urgent = G.phase === 'play' && left <= 120, tense = urgent || (U && U.honki >= 1);
  DM.ambT -= dt; if (DM.ambT > 0) return true;
  DM.ambT = urgent || (U && U.honki >= 3) ? 0.35 + Math.random() * 0.3 : tense ? 0.6 + Math.random() * 0.4 : 1.0 + Math.random() * 0.8;   // 魔王の本気：緊迫モード
  if (DM.queue.length > (urgent ? 10 : 4)) return true;
  if (urgent && Math.random() < 0.6) { dmPush(URA_URGENT[rnd(URA_URGENT.length)], URA_ANTI_COL[rnd(3)], left <= 60 ? 1 : 0, 'viewer'); return true; }
  const antiP = 0.5 + 0.42 * (G.rival || 0);
  uraComments(Math.random() < antiP, 1 + (Math.abs(G.rival || 0) > 0.5 ? 1 : 0));
  return true;
}
// ----- 神の指揮棒 -----
function uraTap(c, hero, e) {
  const U = G.ura; if (!U || G.phase !== 'play') return;
  if (U.tool === 'bolt') { uraBolt(c); return; }
  if (hero) { uraRingOpen(hero, e); return; }
  if (!inB(c.x, c.y) || c.y < 1) return;
  const t = tile(c.x, c.y);
  if (t.t !== 'path') { msg('🚩 指揮フラッグは通路にだけ立てられます（壁・岩盤は勇者には壊せません）'); Sound.play('puzzled'); return; }
  U.flag = { x: c.x, y: c.y, t: 40, dig: false };
  Sound.play('pikon');
  msg('🚩 指揮フラッグ：勇者たちがこのルートへ向かいます');
}
// 勇者の進軍先（heroStep から呼ぶ）。null ならいつものAI
function uraHeroGoal(h) {
  const U = G.ura; if (!U || h.carrying || h.fleeing || h.oshi) return null;
  if (h.uraRush && !G.maou.carried && G.maou.placed) { const n = bfsNext(h, G.maou); if (n) return n; }
  const f = U.flag; if (!f) return null;
  if (f.dig) f.dig = false;                                 // 壁掘りの指令は廃止（フラッグは通路だけ）
  if (manhattan(h, f) <= 1) { U.flag = null; msg('勇者が指揮フラッグに到着した！'); return null; }
  return bfsNext(h, f);
}
// リング指令
function uraRingOpen(h, e) {
  const el = $('uraRing'); if (!el) return;
  G.ura.ring = h;
  const r = cv.getBoundingClientRect(), p = e && e.clientX !== undefined ? { x: e.clientX, y: e.clientY } : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  el.innerHTML = `<b>${h.name}</b><div>
    <button data-ura="cast">🔮<span>大魔法を詠唱</span></button><button data-ura="crystal">💎<span>クリスタル設置</span></button>
    <button data-ura="camp">🔥<span>焚き火で回復</span></button><button data-ura="carry">👑<span>魔王を連行</span></button></div><button data-ura="close" class="x">×</button>`;
  el.style.left = Math.max(8, Math.min(innerWidth - 250, p.x - 120)) + 'px';
  el.style.top = Math.max(60, Math.min(innerHeight - 220, p.y - 170)) + 'px';
  el.classList.add('show');
}
function uraRingClose() { const el = $('uraRing'); if (el) el.classList.remove('show'); if (G && G.ura) G.ura.ring = null; }
function uraOrder(kind) {
  const U = G.ura, h = U && U.ring; uraRingClose();
  if (kind === 'close' || !h || h.hp <= 0 || !h.entered) return;
  const p = G.parties.find(q => q.members.includes(h)); if (!p) return;
  if (kind === 'cast') {
    if (h.cast) return;
    const T = CAST_TIME * (U.mods.castTimeMul || 1);
    h.cast = { t: T, T, hits: 0, lastHit: -9, uraAdj: true }; setBubble(h, 'ex', 1.2); Sound.play('circle');
    msg(`${h.name}に「ここで大魔法を詠唱せよ」と命じた！`); pipEvent('cast', h.x, h.y, '大魔法の詠唱', h);
  } else if (kind === 'crystal') {
    if (h.crystalSet || crystalAt(h) || same(h, ENTRANCE)) { msg('ここにはクリスタルを置けない'); return; }
    h.crystalSet = { t: CRYSTAL_SET_TIME, x: h.x, y: h.y }; Sound.play('pikon');
    msg(`${h.name}にセーブクリスタルの設置を命じた！（全滅してもここから復活）`);
  } else if (kind === 'camp') {
    if (isWater(h.x, h.y)) { msg('水の中では焚き火を起こせない！'); return; }
    h.camp = true; h.campT = 0; msg(`${h.name}に焚き火で回復するよう命じた！`);
  } else if (kind === 'carry') {
    if (G.maou.carried) { startRetreat(p, '魔王を担いで全力撤退するため'); msg('全軍、魔王を担いで全力撤退せよ！'); }
    else { h.uraRush = true; setBubble(h, 'ex', 1.2); msg(`${h.name}が魔王めがけて突撃する！`); }
  }
  uraComments(true, 1);
}
// ----- 神の奇跡 -----
function miracleCd(k) { const M = G.ura.mods; return MIRACLES[k].cd * (M[k + 'CdMul'] || 1); }
function uraMiracle(kind) {
  const U = G.ura, M = MIRACLES[kind]; if (!U || G.phase !== 'play') return;
  if (U.cd[kind] > 0) { msg(`${M.name}はあと${Math.ceil(U.cd[kind])}秒で使えます`); return; }
  if (U.gold < M.cost) { msg(`王国予算が足りません（${M.cost}G 必要）`); Sound.play('puzzled'); return; }
  if (kind === 'bolt') { U.tool = U.tool === 'bolt' ? 'flag' : 'bolt'; msg(U.tool === 'bolt' ? `⚡ 落雷を落とす場所をタップしてください（${U.mods.boltSize ? '5×5' : '3×3'}マス）` : '落雷をキャンセルしました'); uraRenderTop(); return; }
  U.gold -= M.cost; U.spent += M.cost; U.cd[kind] = miracleCd(kind);
  if (kind === 'dry') {
    U.dryT = 12 + (U.mods.dryTimeAdd || 0); setWeather('heat'); G.toast = { text: '☀️ 干ばつの祈り！ 魔水が蒸発していく', t: 2.4 };
    Sound.play('pikon'); uraComments(true, 2);
  } else if (kind === 'spa') {
    U.spaT = 10 + (U.mods.spaTimeAdd || 0); G.toast = { text: `💸 赤スパチャの雨！ ${U.spaT}秒間 全勇者が大幅強化`, t: 2.4 };
    for (const h of allHeroes()) burst(h.x, h.y, ['#ff4040', '#ffd84a', '#ffffff'], 10);
    Sound.play('evolve'); uraComments(true, 3, true);
  }
  uraRenderTop();
}
function uraBolt(c) {
  const U = G.ura, M = MIRACLES.bolt; U.tool = 'flag';
  if (U.gold < M.cost || U.cd.bolt > 0) { uraRenderTop(); return; }
  U.gold -= M.cost; U.spent += M.cost; U.cd.bolt = miracleCd('bolt');
  const r = U.mods.boltSize ? 2 : 1, k = U.mods.boltDmgMul || 1;
  let hit = 0; const once = onceSet();
  // 落雷：タップしたマスから通路を伝って1マスずつ放電が広がる（3×3／5×5の範囲内・地形は壊さない）
  const cells = rayCells(c, r + 1).filter(q => q.y >= 1);   // 十字に直線で放電（壁で消える）
  pathWave(c, 0, 'thunder', cell => { for (const m of monstersOn(cell)) if (once(m)) { m.hp -= (m.maxHp * 0.65 + 120) * k; hit++; uraWaveKill(m); } }, { cells, sound: 'thud' });
  const maxD = cells.reduce((a, q) => Math.max(a, q.d), 0);
  burst(c.x, c.y, ['#ffffa0', '#ffffff', '#80c0ff'], 10); shake(4, 0.3);
  Sound.play('thud');
  uraComments(true, 1, true, 'そこだ落雷撃てー！');
  msg(`⚡ 聖なる落雷！ 放電が通路を伝って広がる！`);
  delay(maxD * WAVE_STEP + 0.1, () => msg(`⚡ 聖なる落雷：魔物${hit}体に大ダメージ！`));
  uraRenderTop();
}
// ----- 生意気な魔王AI（階層ごとにインフレ） -----
function uraAI(dt) {
  const U = G.ura, ai = U.ai, slow = U.mods.aiSlowMul || 1;
  U.aiT -= dt * slow * (U.gpOver ? URA_OVER.speed : 1);     // 暴走中は2.5倍速
  if (U.aiT <= 0) {                                          // 掘り広げ：通路に接した濃い土を優先
    U.aiT = Math.max(1.5, 6 - ai * 0.45);
    if (U.gpOver && !G.maou.carried && uraOverdriveDig()) { /* 暴走：追撃ルートを魔物で封鎖 */ } else {
    let best = null, bs = -1e9;
    for (let k = 0; k < 60; k++) {
      const x = 1 + rnd(W - 2), y = 2 + rnd(H - 4), t = tile(x, y);
      if (t.t !== 'soil' || t.src || !DIRS.some(([dx, dy]) => isPath(x + dx, y + dy))) continue;
      const s = (t.np + t.mp) / 100 + Math.random();
      if (s > bs) { bs = s; best = { x, y }; }
    }
    if (best) { dig(best.x, best.y, true); uraGoldDug(best.x, best.y); }   // 黄金のツルハシ（生態系構築）
    }
  }
  U.varT -= dt * (U.mods.variantMul || 1) * (1 + ai * 0.15);
  if (U.varT <= 0) {                                         // 異常種（突然変異）：深いほど頻繁・上位変異も
    U.varT = 40;
    const cand = G.monsters.filter(o => !o.dead && !o.variant), m = cand[rnd(cand.length)];
    if (m) { makeVariant(m, ai >= 8 ? 'holy' : ai >= 5 ? 'abyss' : ['aqua', 'fury', 'gold'][rnd(3)]); uraComments(false, 1, true, '異常種で返り討ちだ！'); }
  }
  if (ai >= 1) {                                             // 水没トラップ：勇者の足元へ魔水を流し込む
    U.trapT -= dt;
    if (U.trapT <= 0) {
      U.trapT = Math.max(14, 34 - ai * 2.5);
      const hs = allHeroes().filter(h => h.y > 3); const h = hs[rnd(hs.length)];
      if (h) { for (let i = 0; i < 4; i++) { const y = Math.max(1, h.y - i); if (isPath(h.x, y)) G.wq[y][h.x] = Math.min(WATER_OVER, G.wq[y][h.x] + 12); }
        splash(h.x, h.y); msg('魔王の水没トラップ！ 勇者の足元に魔水が流れ込んできた！'); uraComments(false, 1); }
    }
  }
  if (ai >= 2) {                                             // 養分ダム決壊：勇者の近くの濃い土を崩して魔物を湧かせる
    U.damT -= dt;
    if (U.damT <= 0) {
      U.damT = Math.max(20, 48 - ai * 3);
      const hs = allHeroes(), h = hs[rnd(hs.length)];
      if (h) for (let k = 0; k < 30; k++) {
        const x = h.x - 4 + rnd(9), y = h.y - 4 + rnd(9);
        if (inB(x, y) && y > 1 && tile(x, y).t === 'soil' && !tile(x, y).src && DIRS.some(([dx, dy]) => isPath(x + dx, y + dy))) {
          tile(x, y).np = Math.max(tile(x, y).np, 700); dig(x, y, true); shake(4, 0.25); msg('魔王の養分ダムが決壊した！ 魔物が湧き出してくる！'); break;
        }
      }
    }
  }
  if (ai >= 1 && !U.mods.trapImmune) {                      // 罠：勇者の先回りでミミック・泥沼を仕掛ける（オカルト隊コンボで無効）
    U.trT = (U.trT || 25) - dt;
    if (U.trT <= 0) {
      U.trT = Math.max(15, 32 - ai * 2);
      const hs = allHeroes(), h = hs[rnd(hs.length)];
      if (h) for (let k = 0; k < 20; k++) { const x = h.x - 4 + rnd(9), y = h.y + 1 + rnd(5); if (inB(x, y) && isPath(x, y) && !tile(x, y).trap && !same({ x, y }, G.maou) && !hs.some(o => same(o, { x, y }))) { tile(x, y).trap = Math.random() < 0.5 ? 'mimic' : 'swamp'; msg('魔王が罠を仕掛けた！'); break; } }
    }
  }
  if ((ai >= 4 && uraEcoStage() >= 2) || (U.event && U.event.summonFast)) {          // 魔法陣から大悪魔を召喚（残り6分から）
    U.sumT -= dt * (U.mods.sumSlowMul || 1);
    if (U.sumT <= 0) {
      U.sumT = U.event && U.event.summonFast ? 9 : Math.max(25, 55 - ai * 3);
      const home = maouHome(), kind = EVO.mana.tree[Math.min(9, 4 + Math.floor(ai / 2))];
      const cells = DIRS.map(([dx, dy]) => ({ x: home.x + dx, y: home.y + dy })).filter(q => isPath(q.x, q.y));
      const c = cells[rnd(cells.length)] || home;
      const m = spawnMonster(kind, c.x, c.y);
      if (m) { fx({ kind: 'aura', x: c.x, y: c.y, life: 1, c: '#c040ff' }); burst(c.x, c.y, ['#c040ff', '#000000', '#ff40c0'], 20); Sound.play('summon'); msg(`魔王が魔法陣から${MONSTERS[kind].name}を召喚した！`); uraComments(false, 1, true, '魔王様負けるなー！'); }
    }
  }
  if (ai >= 3) for (const h of allHeroes()) {                // 落石：大魔法の詠唱を妨害
    if (!h.cast) { h.rockT = 0; continue; }
    h.rockT = (h.rockT || 0) + dt;
    if (h.rockT >= Math.max(1.0, 2.4 - ai * 0.12)) {
      h.rockT = 0; h.cast = null; h.castCd = 4; h.stun = Math.max(h.stun, 1); hurtHero(h, h.maxHp * 0.12);
      fx({ kind: 'landing', x: h.x, y: h.y, life: 0.5 }); burst(h.x, h.y, ['#806040', '#403020', '#c0a080'], 14, true); shake(5, 0.25); Sound.play('thud');
      msg(`魔王の落石！ ${h.name}の大魔法の詠唱が妨害された！`);
    }
  }
}
// ----- 毎フレーム -----
function uraTick(dt) {
  if (!uraOn() || !G.ura) return;
  const U = G.ura, M = U.mods;
  if (G.phase === 'play' || G.phase === 'prep') rivalUpdate(dt);
  if (U.beam) { U.beam.t -= dt; if (U.beam.t <= 0) U.beam = null; }
  if (U.glory) gloryTick(dt);
  if (G.phase !== 'play') return;
  U.totalTime += dt;
  const BO = uraBoost();
  U.gold = Math.min(finCap(), U.gold + finRegen() * BO.inc * dt);          // 王国予算の自動回復（財務Lv・段階ブースト）          // 王国予算の自動回復（財務Lvで速く・多く）
  U.cannon = Math.min(100, U.cannon + 100 / CANNON_TIME * (M.cannonChargeMul || 1) * dt);
  for (const s of U.slots) if (s.cd > 0) s.cd -= dt * BO.prod * (U.ultBuffT > 0 ? 1.5 : 1);   // 生産速度ブースト（＋銀河超弾幕）
  for (const k in U.cd) if (U.cd[k] > 0) U.cd[k] -= dt;
  if (U.flag) { U.flag.t -= dt; if (U.flag.t <= 0) U.flag = null; }
  if (U.dryT > 0) { U.dryT -= dt; const k = Math.max(0, 1 - dt * 1.6); for (let y = 0; y < H; y++) { const r = G.wq[y]; for (let x = 0; x < W; x++) if (r[x] > 0) r[x] = r[x] * k < 0.05 ? 0 : r[x] * k; } }
  if (U.morale > 0) U.morale -= dt;
  if (U.spaT > 0) U.spaT -= dt;
  const spa = 1.5 + (M.spaPower || 0);
  for (const h of allHeroes()) {                             // 強化（連携ボーナス・赤スパチャ）・カードの補正
    const want = (U.morale > 0 ? 1.25 : 1) * (U.spaT > 0 ? spa : 1) * (U.ultBuffT > 0 ? 1.5 : 1) * (h.lockon ? 1.15 : 1);   // 銀河超弾幕の黄金オーラ・追跡執念（攻撃+15%）
    const lk = !!h.lockon; if (!!h.lockFast !== lk) { h.moveInt = lk ? h.moveInt / 1.2 : h.moveInt * 1.2; h.lockFast = lk; }   // 追跡執念：移動速度+20%
    const ub = U.ultBuffT > 0; if (!!h.ultFast !== ub) { h.moveInt = ub ? h.moveInt / 1.5 : h.moveInt * 1.5; h.ultFast = ub; }
    if (h.uraMul !== want) { const base = h.uraBaseAtk || h.atk; h.uraBaseAtk = base; h.atk = base * want; h.uraMul = want; }
    const fast = U.spaT > 0;
    if (!!h.uraFast !== fast) { h.moveInt = fast ? h.moveInt * 0.65 : h.moveInt / 0.65; h.uraFast = fast; }
    if (U.spaT > 0 && h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.04 * dt);
    const carry = !!h.carrying && (M.carrySpeedMul || 1) > 1;
    if (!!h.uraCarry !== carry) { h.moveInt = carry ? h.moveInt / M.carrySpeedMul : h.moveInt * M.carrySpeedMul; h.uraCarry = carry; }
    if (h.cast && !h.cast.uraAdj) { h.cast.uraAdj = true; h.cast.t *= M.castTimeMul || 1; h.cast.T = h.cast.t; }
    if (h.digging && !h.digging.uraAdj) { h.digging.uraAdj = true; h.digging.t *= M.digMul || 1; }
  }
  G.veterans = []; G.pendingVets = [];
  uraAI(dt); frenzyTick(dt); honkiTick(dt); uevTick(dt); uraPlusTick(dt); ultTick(dt);
  if (U.mods.trapImmune) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (G.map[y][x].trap) G.knownTraps.add(key(x, y));   // 罠を事前に見破る
  const left = U.limit - G.stageTime;
  if (left <= 60 && U.urg < 2) {   // 残り1分：緊迫演出（残り4分・2分はブーストのお知らせが出る）
    U.urg = 2; Sound.play('alert');
    banner('残り 1分！', '総攻撃で魔王を連行せよ！', 1.8);
    for (let i = 0; i < 6; i++) dmPush(URA_URGENT[i % 3], URA_ANTI_COL[i % 3], i === 0 ? 1 : 0, 'viewer');
  }
  if (left <= 0 && !(G.loseT > 0) && G.phase === 'play') { banner('時間切れ！', '00:00 ――魔王が逃げ切った…', 2); uraEnd(false); return; }   // 敗北条件①：制限時間
  U.uiT = (U.uiT || 0) - dt; if (U.uiT <= 0) { U.uiT = 0.2; uraRenderDock(); uraRenderTop(); }
}
// 撃破されても確率で復活（カード効果）
function uraTryRevive(h) {
  const c = G.ura && G.ura.mods.reviveChance; if (!c || h.uraRevived || Math.random() >= c) return false;
  h.uraRevived = true; h.hp = h.maxHp * 0.5; fx({ kind: 'aura', x: h.x, y: h.y, life: 0.8, c: '#fff6a0' }); burst(h.x, h.y, ['#ffffff', '#ffe080'], 14);
  msg(`${h.name}が不死鳥の力でよみがえった！`); return true;
}
// ----- 勝敗・カードガチャ・新聞 -----
function uraWin() {
  const U = G.ura;
  if (U.uevent) { uevFinish(true); return; }
  if (U.event) { eventFinish(true); return; }
  if (U.glory) gloryOnWin(); else uraEndingOnWin();
  if (typeof heroLvReward === 'function') heroLvReward(true);                                          // 専用エンディング・称号・特典キャラ解放
  G.phase = 'uraCards';
  Sound.stopBgm(); Sound.play('fanfare');
  U.bonus = Math.round(Math.max(0, U.limit - G.stageTime) * 10);
  if (!U.glory && U.floor > uraBest()) saveJSON(URA_STORE_BEST, U.floor);
  uraComments(true, 5, true, '魔王連行きたあああ！'); emonScene('victory', 4, 0.5);
  U.choices = uraRoll3();
  uraRingClose();
  showOverlay();
}
function uraRoll3() {
  const out = [], W8 = Object.entries(KINGDOM_RARITY), tot = W8.reduce((a, [, r]) => a + r.w, 0);
  while (out.length < 3) {
    let x = Math.random() * tot, r = 'N'; for (const [k, v] of W8) { if ((x -= v.w) <= 0) { r = k; break; } }
    const pool = KINGDOM_CARD_POOL.filter(c => c.r === r && !out.includes(c));
    if (pool.length) out.push(pool[rnd(pool.length)]);
  }
  return out;
}
function uraPick(i) {
  const U = G.ura, c = U.choices && U.choices[i]; if (!c) return;
  U.cards.push(c); U.choices = null; U.lvDone = false; U.lvRes = null; U.usedIds = {};
  const L = URA_GACHA[c.r] || URA_GACHA.N;
  for (const t of L) dmPush(t, c.r === 'LR' ? '#ffd84a' : URA_ANTI_COL[rnd(3)], c.r === 'LR' || c.r === 'SR' ? 1 : 0, 'viewer');
  uraComments(true, 2);
  Sound.play(c.r === 'LR' ? 'evolve' : 'card');
  hideOverlay();
  uraFloor(U.floor + 1);
  G.toast = { text: `${KINGDOM_RARITY[c.r].name}「${c.name}」を獲得！ ${c.desc}`, t: 3 };
}
function uraEnd(win) {
  const U = G.ura;
  if (U.uevent) { uevFinish(false); return; }
  if (U.event) { eventFinish(false); return; }
  G.phase = 'uraResult'; if (typeof uraTauntHide === 'function') { setTimeout(uraTauntHide, 1200); }
  Sound.stopBgm(); Sound.play('lose'); Sound.setTense(false);
  if (typeof heroLvReward === 'function') heroLvReward(false);
  if (U.glory) gloryOnLose(); else if (U.floor - 1 > uraBest()) saveJSON(URA_STORE_BEST, U.floor - 1);
  uraComments(false, 6, true); emonScene('gameover', 4, 0.3);
  uraRingClose();
  showOverlay();
}
function uraCardsHTML() {
  const U = G.ura;
  return `${uraEndingHTML()}<h2>${U.glory ? `🏆 第${U.floor}戦『${U.glory.cur ? U.glory.cur.name : ''}』撃破！ ${U.glory.lastWin ? U.glory.lastWin.streak + '連勝中' : ''}` : `B${U.floor}F 制覇！ 魔王連行成功`}　王国軍・3択カードガチャ</h2>
    <p class="center">残りタイムボーナス <b>+${U.bonus}</b>・取得済みカード ${U.cards.length}枚（全${KINGDOM_CARD_POOL.length}種）</p>
    <div class="cards">${U.choices.map((c, i) => `<div class="card r-${KINGDOM_RARITY[c.r].css}" data-act="urapick:${i}" style="animation-delay:${i * 0.12}s">
      ${c.r === 'LR' ? '<div class="sparks">' + '<i></i>'.repeat(14) + '</div>' : ''}
      <div class="rbadge">${c.r}</div><div class="cno">No.${String(c.no).padStart(3, '0')}・${KINGDOM_CATS[c.cat]}</div>
      <div class="cicon">${KINGDOM_CAT_ICON[c.cat]}</div><div class="ct">${c.name}</div><div class="ctext">${c.desc}</div>
      <div class="rname">${KINGDOM_RARITY[c.r].name}</div></div>`).join('')}</div>
    <div class="rates">排出率　N 55%　R 28%　SR 13%　LR（レジェンド）4%（全${KINGDOM_CARD_POOL.length}種）</div>
    ${typeof heroLvResultHTML === 'function' ? heroLvResultHTML() : ''}
    <p class="center small">選んだカードはこの挑戦中ずっと累積します。選ぶと ${U.glory ? `第${U.floor + 1}戦（次の歴代マップ・魔物×${(1 + U.floor * GLORY_STEP).toFixed(1)}）` : `B${U.floor + 1}F`} へ出撃！</p>`;
}
function uraNewsHTML() {
  if (G.ura && G.ura.glory) return gloryResultHTML();
  const U = G.ura, best = uraBest(), reached = U.floor - 1;
  if (!G.newsIssue) { const n = (loadJSON('dungeonEcoIssue_v1', 0) | 0) + 1; saveJSON('dungeonEcoIssue_v1', n); G.newsIssue = n; }
  const title = reached >= 1 ? `王国軍、B${reached}Fまで制覇！` : '王国軍、魔王に完敗…';
  return `<div class="news">
    <div class="nmast"><div class="nside">第${G.newsIssue}号<br>王国暦 ${Math.round(U.totalTime)}刻</div><div class="ntitle">週刊 王国新聞</div><div class="nside red">号 外<br><small>魔王のくせに<br>なまいきだ。</small></div></div>
    <div class="nheadline"><h2>${title}</h2><div class="nsub">B${U.floor}Fで時間切れ――生意気な魔王はまたも逃げ切った</div></div>
    <div class="ncols">
      <figure class="nphoto"><div class="nnophoto">${iconHTML('maou', 64)}<span>逃げ切った魔王（B${U.floor}F）</span></div><figcaption>▲B${U.floor}Fの玉座でふんぞり返る魔王</figcaption></figure>
      <div class="nbody">
        <div class="nkpi"><span>到達<b>B${U.floor}F</b></span><span>制覇<b>${reached}</b>階</span><span>出撃<b>${U.deployed}</b>部隊</span><span>カード<b>${U.cards.length}</b>枚</span></div>
        <table><tr><td>最高到達階層</td><td>B${Math.max(best, reached)}F 制覇</td><td>${reached >= best && reached > 0 ? '<b class="warn">NEW RECORD!</b>' : ''}</td></tr>
          <tr><td>倒した魔物</td><td>${U.kills}体</td><td></td></tr><tr><td>使った王国予算</td><td>${Math.round(U.spent)}G</td><td></td></tr>
          <tr><td>挑戦時間</td><td>${Math.round(U.totalTime)}秒</td><td></td></tr></table>
        <p class="nlead">取得したカード：${U.cards.length ? U.cards.map(c => `${c.name}（${c.r}）`).join('、') : 'なし'}</p>
      </div>
    </div>
    ${typeof heroLvResultHTML === 'function' ? heroLvResultHTML() : ''}
    <div class="menu"><button data-act="uraretry">もう一度挑戦する</button><button data-act="title">タイトルに戻る</button></div>
  </div>`;
}
// 取得済みカード一覧（累積バフ）
function uraCardListOpen() {
  const el = $('uraCards'); if (!el || !G.ura) return;
  const U = G.ura, M = U.mods, cnt = {};
  for (const c of U.cards) cnt[c.no] = (cnt[c.no] || 0) + 1;
  const rows = Object.keys(cnt).map(no => { const c = KINGDOM_CARD_POOL[no - 1]; return `<li class="r-${c.r}"><b>${KINGDOM_CAT_ICON[c.cat]} ${c.name}${cnt[no] > 1 ? ` ×${cnt[no]}` : ''}</b><small>${c.r}・${c.desc}</small></li>`; }).join('');
  el.innerHTML = `<div class="ucl"><h3>📜 取得済みカード（${U.cards.length}枚）</h3>${U.cards.length ? `<ul>${rows}</ul>` : '<p>まだカードを持っていません。階層をクリアすると3択カードガチャが引けます。</p>'}
    <p class="small">合計：出撃コスト×${(M.costMul || 1).toFixed(2)}／クールダウン×${(M.cdMul || 1).toFixed(2)}／予算回復×${(M.goldRegenMul || 1).toFixed(2)}／魔導砲威力×${(M.cannonDmgMul || 1).toFixed(2)}／制限時間+${M.timeAdd || 0}秒</p>
    <button data-uraact="clclose">閉じる</button></div>`;
  el.classList.add('show');
}
// ----- 上部ツールバー（タイマー・指揮棒・奇跡・カード一覧） -----
function uraRenderTop(full) {
  const el = $('uraTop'); if (!el || !G.ura) return;
  const tb = $('topbar'); if (tb && typeof tb.insertBefore === 'function' && el.parentNode !== tb) tb.insertBefore(el, tb.firstChild);   // 上部バーと1段に統合
  const U = G.ura;
  if (full || !el.firstChild) {
    el.innerHTML = `<div class="ut-timer" id="uraTimer">残り 10:00</div><div class="ut-boost" id="uraBoost"></div><div class="ut-floor" id="uraFloor">B1F</div><span class="ut-alert" id="uraAlert"></span>
      <button data-uratool="flag" class="ut-b"><i>🚩</i><b>指揮棒</b></button>
      ${Object.entries(MIRACLES).map(([k, M]) => `<button data-uramir="${k}" class="ut-b mir"><i>${M.icon}</i><b>${M.name}</b><small>${M.cost}G</small></button>`).join('')}
      <button data-uraact="cards" class="ut-b"><i>📜</i><b>カード</b><small id="uraCardN">0</small></button>
      <button data-uraact="title" class="ut-b home"><i>🏠</i><b>タイトル</b></button>`;
  }
  const left = Math.max(0, U.limit - (G.phase === 'play' ? G.stageTime : 0)), t = $('uraTimer');
  const bo = $('uraBoost'); if (bo) { const i = G.phase === 'play' ? uraBoostIdx() : 0, b = URA_BOOST[i]; const hb = `<b>${b.tag}</b> 生産×${b.prod} 金×${b.kill} 収入×${b.inc}`; if (bo._h !== hb) { bo._h = hb; bo.innerHTML = hb; bo.className = 'ut-boost s' + i; } }
  if (t) { setTxt(t, `⏱ 残り ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`); t.classList.toggle('warn', left <= 120); t.classList.toggle('crit', left <= 60); }
  setTxt($('uraFloor'), U.glory ? `🏆第${U.floor}戦` : `B${U.floor}F`);
  const al = $('uraAlert'); if (al) { const p = U.honki || 0; al.textContent = p ? HONKI.badge[p - 1] : ''; al.className = 'ut-alert' + (p ? ' on p' + p : ''); }
  setTxt($('uraCardN'), `${U.cards.length}枚`);
  el.querySelectorAll('[data-uramir]').forEach(b => {
    const k = b.dataset.uramir, cd = U.cd[k];
    b.classList.toggle('poor', U.gold < MIRACLES[k].cost || cd > 0); b.classList.toggle('on', k === 'bolt' && U.tool === 'bolt');
    setTxt(b.querySelector('small'), cd > 0 ? `${Math.ceil(cd)}秒` : `${MIRACLES[k].cost}G`);
  });
  const fl = el.querySelector('[data-uratool="flag"]'); if (fl) fl.classList.toggle('on', U.tool === 'flag');
}
// 値が変わった時だけDOMを書き換える（毎フレームの再描画・レイアウト計算を避ける）
const setTxt = (el, v) => { if (el && el._t !== v) { el._t = v; el.textContent = v; } };
const setVar = (el, k, v) => { if (el && el['_' + k] !== v) { el['_' + k] = v; el.style.setProperty(k, v); } };
// ----- 下部ドック（左：王国財務／中央：5体×2段の出撃ボタン／右：王国魔導砲） -----
function uraRenderDock(full) {
  const el = $('uraDock'); if (!el || !G.ura) return;
  const U = G.ura;
  if (full || !el.firstChild) {
    const slots = [];
    for (let i = 0; i < 10; i++) {
      const s = U.slots[i];
      if (!s) { slots.push('<div class="ura-slot empty"></div>'); continue; }
      const S = HERO_TYPES[s.id];
      slots.push(`<button class="ura-slot ${S.boss ? 'boss' : ''} ${S.streamer ? 'st' : ''} ${s.form === 2 ? 'awake' : ''}" data-uraslot="${i}"><i class="cdg"></i>${iconHTML('hero_' + s.id + '_' + (s.form === 2 ? 1 : 0), 26)}<b>${uraName(s.id)}</b><em>0G</em></button>`);
    }
    el.innerHTML = `<button class="ura-fin" data-uraact="fin"><i>🐱</i><b>王国財務</b><small id="uraFinLv">Lv.1</small><em id="uraFinCost">60G</em></button>
      <div class="ura-mid"><div class="ura-gold"><b id="uraGold">0</b><small id="uraCap">/ 300G</small></div><div class="ura-slots">${slots.join('')}</div></div>
      <button class="ura-can" data-uraact="cannon"><i class="cg"></i><i class="ci">🔱</i><b>王国魔導砲</b><small id="uraCan">0%</small></button>`;
    paintIcons(el);
  }
  setTxt($('uraGold'), `💰${Math.floor(U.gold)}`);
  setTxt($('uraCap'), `/ ${finCap()}G（+${(finRegen() * uraBoost().inc).toFixed(1)}/秒）`);
  setTxt($('uraFinLv'), `Lv.${U.fin + 1}`);
  setTxt($('uraFinCost'), finCost() === Infinity ? 'MAX' : `${finCost()}G`);
  const fb = el.querySelector('.ura-fin'); if (fb) fb.classList.toggle('poor', U.gold < finCost());
  el.querySelectorAll('[data-uraslot]').forEach(b => {
    const s = U.slots[+b.dataset.uraslot]; if (!s) return;
    const cost = uraCost(s.id, s.form), cdr = s.cd > 0 ? Math.min(1, s.cd / (s.cdMax || 1)) : 0;
    b.classList.toggle('poor', U.gold < cost); b.classList.toggle('cool', cdr > 0); b.classList.toggle('ready', cdr <= 0 && U.gold >= cost);
    setVar(b, '--cd', (cdr * 100).toFixed(0) + '%');
    setTxt(b.querySelector('em'), `${cost}G`);
  });
  const cb = el.querySelector('.ura-can');
  if (cb) { setVar(cb, '--cg', U.cannon.toFixed(0) + '%'); cb.classList.toggle('full', U.cannon >= 100); }
  setTxt($('uraCan'), U.cannon >= 100 ? '発射OK！' : `${Math.floor(U.cannon)}%`);
}
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('click', e => {
  const t = e.target && e.target.closest ? e.target.closest('[data-uraslot],[data-uramir],[data-uratool],[data-uraact],[data-ura]') : null;
  if (!t || !uraOn()) return;
  Sound.ensure();
  if (t.dataset.uraslot !== undefined) uraDeploy(+t.dataset.uraslot);
  else if (t.dataset.uramir) uraMiracle(t.dataset.uramir);
  else if (t.dataset.uratool) { G.ura.tool = 'flag'; msg('🚩 指揮棒：ダンジョンをタップで進軍フラッグ、勇者をタップで現地指令'); uraRenderTop(); }
  else if (t.dataset.uraact === 'fin') uraFinUp();
  else if (t.dataset.uraact === 'cannon') uraCannon();
  else if (t.dataset.uraact === 'cards') uraCardListOpen();
  else if (t.dataset.uraact === 'title') goTitle();
  else if (t.dataset.uraact === 'clclose') { const el = $('uraCards'); if (el) el.classList.remove('show'); }
  else if (t.dataset.ura) uraOrder(t.dataset.ura);
});
function uraLeave() { uraRingClose(); if (typeof uraTauntHide === 'function') { uraTauntHide(); uraCdPurge(); } document.body.classList.remove('ura'); const el = $('uraCards'); if (el) el.classList.remove('show'); }
// 指揮フラッグ・落雷の照準・魔導砲のビーム・覚醒オーラ（描画）
function drawUraWorld() {
  if (!uraOn() || !G.ura) return;
  const U = G.ura, f = U.flag;
  if (f) {
    const x = f.x * CS, y = f.y * CS, b = Math.sin(animClock * 6) * 2;
    ctx.strokeStyle = f.dig ? '#ffb040' : '#5aa8ff'; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y + 2, CS - 4, CS - 4); ctx.lineWidth = 1;
    ctx.fillStyle = '#3a2a10'; ctx.fillRect(x + CS / 2 - 1, y - 14 + b, 2, 22);
    ctx.fillStyle = f.dig ? '#ffb040' : '#5aa8ff'; ctx.beginPath(); ctx.moveTo(x + CS / 2 + 1, y - 14 + b); ctx.lineTo(x + CS / 2 + 14, y - 9 + b); ctx.lineTo(x + CS / 2 + 1, y - 4 + b); ctx.fill();
  }
  if (U.tool === 'bolt' && hover) {
    const r = U.mods.boltSize ? 2 : 1;
    ctx.fillStyle = `rgba(255,255,120,${0.18 + 0.1 * Math.sin(animClock * 8)})`; ctx.fillRect((hover.x - r) * CS, (hover.y - r) * CS, CS * (2 * r + 1), CS * (2 * r + 1));
    ctx.strokeStyle = '#ffff80'; ctx.lineWidth = 2; ctx.strokeRect((hover.x - r) * CS, (hover.y - r) * CS, CS * (2 * r + 1), CS * (2 * r + 1)); ctx.lineWidth = 1;
  }
  if (U.beam) {
    const a = Math.min(1, U.beam.t / 0.4), x0 = (U.beam.x - U.beam.w) * CS, w = (2 * U.beam.w + 1) * CS;
    ctx.fillStyle = `rgba(255,250,200,${0.55 * a})`; ctx.fillRect(x0, -CS * 2, w, H * CS + CS * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.9 * a})`; ctx.fillRect(x0 + w / 2 - 6, -CS * 2, 12, H * CS + CS * 2);
  }
  drawUraPicks();                                           // 2本のツルハシ
  drawUlts();                                               // 奥義の弾幕ビーム・衝撃波
  for (const m of G.monsters) if (m.frozen > 0 && !m.dead && m.rx !== undefined) { ctx.fillStyle = 'rgba(140,220,255,0.4)'; ctx.fillRect(m.rx, m.ry, CS, CS); }
  for (const m of G.monsters) if (m.piyo > 0 && !m.dead && m.rx !== undefined) {   // ピヨり：頭の上を回る星
    for (let i = 0; i < 3; i++) { const a = animClock * 6 + i * 2.1; ctx.fillStyle = i % 2 ? '#ffffff' : '#ffe040'; ctx.fillRect(Math.round(m.rx + 14 + Math.cos(a) * 10), Math.round(m.ry - 2 + Math.sin(a) * 3), 4, 4); }
  }
}
// ----- タイトル：デッキ編成画面（最大10体：5体×2段） -----
const URA_DE = { sort: 'cost' };
function uraDeckHTML() {
  const deck = uraDeck();
  const all = URA_ALL();
  const has = all.filter(uraHas).length;
  const sorted = all.slice().sort((a, b) => URA_DE.sort === 'cost' ? uraBaseCost(a) - uraBaseCost(b) : URA_DE.sort === 'subs' ? uraSubs(b) - uraSubs(a) : 0);
  const slot = i => { const e = deck[i]; if (!e) return `<div class="ud-slot empty">${i + 1}</div>`;
    return `<div class="ud-slot ${uraRarity(e.id)} ${e.form === 2 ? 'awake' : ''}" data-udinfo="${e.id}"><button class="ud-rm" data-udrm="${i}" title="タップで外す・長押しでスキル">${uraRoleBadge(e.id)}${iconHTML('hero_' + e.id + '_' + (e.form === 2 ? 1 : 0), 30)}<b>${uraName(e.id)}</b><em>${uraBaseCost(e.id) * (e.form === 2 ? 1.5 : 1) | 0}G</em>${heroLvTagHTML(e.id)}</button>${heroLvAdjHTML(e.id)}
      ${uraCanAwaken(e.id) ? `<button class="ud-form ${e.form === 2 ? 'on' : ''}" data-udform="${i}">${e.form === 2 ? '★覚醒中' : '第1形態'}</button>` : '<span class="ud-lock">🔒覚醒未解放</span>'}</div>`; };
  const list = sorted.map(id => {
    if (!uraHas(id)) return `<button class="ud-c lock" data-udhint="${id}">${iconHTML('sil:' + id, 28)}<b>？？？</b></button>`;
    const inDeck = deck.some(e => e.id === id), S = HERO_TYPES[id];
    return `<button class="ud-c ${uraRarity(id)} ${inDeck ? 'in' : ''}" data-udadd="${id}" data-udinfo="${id}">${uraRoleBadge(id)}${URA_LOW_COST[id] ? '<i class="ud-mass">量産</i>' : ''}${iconHTML('hero_' + id + '_0', 28)}<b>${uraName(id)}</b><small>${S.streamer ? '👥' + STREAMER_DATA.find(o => o.no === S.streamer).subsText : S.frenzy ? '狂乱' : S.boss ? 'ボス' : '段階' + S.tier}</small><em>${uraBaseCost(id)}G</em>${heroLvTagHTML(id)}</button>`;
  }).join('');
  return `<h3 data-t="出撃デッキ編成">出撃デッキ編成</h3>
    ${TT.deckGo ? `<p class="st-head ud-target"><b>出撃先：${TT.deckGo.name}</b>　${TT.deckGo.desc || ''}<button class="obtn ud-tgt-x" data-udtarget="ura" title="出撃先を裏ストーリー（B1F）に戻す">裏ストーリーB1Fにする</button></p>`
      : `<p class="st-head"><b>裏ストーリー『魔王のくせになまいきだ。』</b>：B1Fから無限階層へ。10分以内に魔王を地上のお城まで連行せよ！（最高記録：${uraBest() ? `B${uraBest()}F 制覇` : 'まだなし'}）</p>`}
    ${TT.deckGo ? '' : `<div class="gl-entry"><button class="gl-open" data-gl="open"><b>🏆 栄光の間</b><small class="gl-o-sub">〜歴代最強の生態系との死闘〜</small><em>現在 ${gloryStreak().gloryCurrentStreak}連勝／最高 ${gloryStreak().gloryMaxStreak}連勝 ▶</em></button></div>`}
    <div class="ud-deck">${Array.from({ length: 10 }, (_, i) => slot(i)).join('')}</div>
    <div class="ud-bar"><span>使えるキャラ ${has}/${all.length}（表ストーリーで出会うと解放）・<b>長押しでスキル確認</b></span>
      <button class="obtn ${URA_DE.sort === 'cost' ? 'on' : ''}" data-udsort="cost">コスト順</button><button class="obtn ${URA_DE.sort === 'subs' ? 'on' : ''}" data-udsort="subs">登録者数順</button><button class="obtn ${URA_DE.sort === 'no' ? 'on' : ''}" data-udsort="no">番号順</button>
      <button class="obtn" data-udauto="1">おまかせ編成</button></div>
    <div class="ud-list">${list}</div>
    <div class="ud-combos"><b>発動中のコンボ（${comboActive(deck).length}/${KINGDOM_COMBOS.length}）</b>${comboActive(deck).map(c => `<span class="cb" title="${c.raw}"><i>${c.name}</i>${c.effect}</span>`).join('') || '<small>指定のキャラを同時に編成するとコンボが発動します（📖 コンボ図鑑）</small>'}</div>
    <div class="st-diff"><span class="dl">難易度</span>${Object.entries(DIFFICULTIES).map(([id, d]) => `<button class="tdiff ${id === titleDiff ? 'on' : ''}" data-diff="${id}">${d.name}</button>`).join('')}
      <button class="nbtn big ud-go" data-udgo="1">▶ ${TT.deckGo ? TT.deckGo.go || TT.deckGo.name + 'へ出撃' : 'B1Fへ出撃'}</button></div>`;
}
// カードの枠（レアリティ）と役割バッジ
function uraRarity(id) {
  const S = HERO_TYPES[id], c = uraBaseCost(id);
  if (S.frenzy || S.uraEv) return 'r-fz'; if (S.boss) return 'r-boss'; if (S.streamer) return 'r-st';
  return c <= 120 ? 'r-c' : c <= 300 ? 'r-u' : c <= 450 ? 'r-r' : 'r-sr';
}
const URA_ROLE = { melee: ['前衛', 'm'], magic: ['魔法', 'g'], ranged: ['遠距離', 'r'], thief: ['盗賊', 't'], healer: ['回復', 'h'] };
function uraRoleBadge(id) { const S = HERO_TYPES[id], R = URA_ROLE[ARCH_GROUP[S.arch || id] || 'melee']; return `<i class="ud-role ${R[1]}">${R[0]}</i>`; }
// 長押しで出る「固有スキル＆効果」（ゲーム内の実際の数値から作る）
function uraWaveR(id) {
  const S = HERO_TYPES[id];
  if (S.streamer) { if (S.boss) return 12; const subs = uraSubs(id); return Math.max(8, Math.min(11, 8 + Math.floor(Math.log10(Math.max(1, subs) / 1e5) * 1.5))); }
  if (S.fz) return 10;
  return 4 + (S.boss ? 2 : 0);
}
function uraSkillInfo(id) {
  const S = HERO_TYPES[id], a = S.arch || id, out = [], R = uraWaveR(id), F = S.fz;
  const probe = { name: uraName(id), persona: S.persona, streamer: S.streamer, fz: F };
  const bounce = isBouncer(probe), caster = CAST_ARCH.includes(a) || bounce || (F && (F.castHalf || F.mirror));
  if (S.frenzy) { const e = EVENT_STAGES.find(o => o.no === S.frenzy); out.push({ n: e.unitRole, e: '狂乱ユニット（イベント報酬）' }); }
  if (S.uraEv) { const e = URA_EVENTS[S.uraEv - 1]; out.push({ n: e.role, e: `裏イベント特典キャラ（${e.title}）` }); }
  if (S.streamer) { const d = STREAMER_DATA.find(o => o.no === S.streamer); out.push({ n: d.role, e: `登録者${d.subsText}：HP・攻撃×${streamPow(d.subscribers).toFixed(2)}。リスナー${listenerCount(d.subscribers)}人が随伴し、隣で本人の被ダメージを50%肩代わり` }); }
  if (S.bossSkill) { const t = BOSS_SKILL_TEXT[S.bossSkill] || ''; out.push({ n: t.split('（')[0], e: { slash: '隣接する魔物すべてに攻撃×2.2', meteor: `上下左右へ一直線に${R}マス、攻撃×1.5の炎（壁で止まる）`, heal: '5マス以内のHP70%未満の仲間をHP35%回復', pierce: `前方一直線に${R}マス、攻撃×2の貫通` }[S.bossSkill] + `（${{ slash: 6, meteor: 8, heal: 10, pierce: 7 }[S.bossSkill]}秒ごと）` }); }
  if (caster) out.push({ n: bounce ? '跳弾大技' : '大魔法', e: `${F && F.castHalf ? 1.75 : CAST_TIME}秒詠唱後、上下左右へ一直線に${R}マス・攻撃×4+30${bounce ? '。壁で1回だけ跳ね返る' : '（壁で止まる）'}。ツルハシ3回で中断される` });
  if (SUMMON_ARCH.includes(a) || /召喚/.test(probe.name)) out.push({ n: '光の精霊・蘇生', e: '囮の光の精霊を呼ぶ／倒れた仲間を1回だけ蘇生' });
  if (a === 'paladin' || /竜騎士|竜殺し|聖騎士|騎士王|聖剣/.test(probe.name) || (F && F.dragonSlayer)) out.push({ n: '竜・異常種特攻', e: `ドラゴン系・異常種へのダメージ×${F && F.dragonSlayer ? F.dragonSlayer : 2}` });
  if (a === 'thief' || /盗賊|怪盗|トレジャー|シーフ/.test(probe.name)) out.push({ n: 'お宝さがし', e: '光る埋蔵物・宝箱をねらって進む。出撃コスト40%引き' });
  if (a === 'dancer') out.push({ n: '身かわし', e: '25%の確率で攻撃を回避' });
  if (F) {
    const fx = { poison: '隣接する魔物に毎秒の毒ダメージ', noWaterSlow: '魔水で遅くならず高速移動', guardSelf: `受けるダメージ×${F.guardSelf}`, taunt: '挑発して周りの魔物の防御ダウン', areaAdd: `攻撃範囲+${F.areaAdd}マス`,
      atkSpd: `攻撃速度×${F.atkSpd}`, trapImmune: '罠を完全に無効', wallBlast: '攻撃が周りの魔物も巻き込む（地形は壊さない）', lifesteal: `与えたダメージの${Math.round((F.lifesteal || 0) * 100)}%を回復`,
      summonImp: '12秒ごとに小悪魔を2体召喚', listeners: `精鋭リスナー${F.listeners}人を連れて出撃`, buffAura: '周囲4マスの味方の攻撃+20%', mirror: '魔物のいちばん強い能力をコピー',
      summonListeners: '10秒ごとに実況民を召喚（最大20人）', roar: `8秒ごとに広範囲咆哮：一直線に${R}マス・攻撃×3`,
      dmgAll: `魔物へのダメージ×${F.dmgAll}`, statusImmune: `状態異常無効（${(F.statusImmune || []).map(k => ({ sleep: '睡眠', slow: '鈍足', curse: '呪い', burn: 'やけど' })[k]).join('・')}）`, sporeBlock: `周囲${F.sporeBlock}マスの魔物の胞子回復を封じる`,
      waterAura: `周囲${F.waterAura}マスの味方も水場で減速しなくなる`, demonSlayer: `魔分系（悪魔・デーモン）へのダメージ×${F.demonSlayer}`, holyWave: `${F.holyWave}秒ごとに聖なる直線波動：上下左右へ${R}マス・攻撃×2.5`,
      fireRes: `炎の攻撃のダメージ×${F.fireRes}`, variantSlayer: `異常個体へのダメージ×${F.variantSlayer}`, timeStop: `攻撃時${Math.round((F.timeStop || 0) * 100)}%で敵を2秒間時間停止`,
      carryFast: `魔王を運ぶ時の移動速度×${F.carryFast}`, rockImmune: '破壊神AIの落石を受けない', allySpd: `出撃中、味方全員の攻撃速度×${F.allySpd}`, goldBoost: `出撃中、王国財務の回復×${F.goldBoost}`,
      laser: `${F.laser}秒ごとに通路を貫通する極太直線レーザー（最大14マス・攻撃×3）`, rebirth: `${F.rebirth}秒ごとに倒れた味方を完全蘇生＋全員全回復` };
    const fe = Object.keys(fx).filter(k => F[k]).map(k => fx[k]);
    if (fe.length) out.push({ n: '固有能力', e: fe.join('／') });
  }
  if (S.job) { const J = { exorcist: ['退魔の聖印', '魔分系・堕天種・凶禍種へのダメージ×2／周囲3マスの魔物のオーラ・バフを打ち消す'], tamer: ['魔物の魅了', '6秒ごとに周囲2マスのLv3以下・退化種の魔物を35%で魅了し、10秒間ほかの魔物を攻撃させる'],
    alchemist: ['濃い土の錬成', '3秒ごとに周囲2マスの土の養分・魔分を半分にして仲間を回復／生きている間、異常種・特殊変異の発生率半減・繁殖−25%'], dragoon: ['ジャンプ攻撃', '浮遊する魔物（クラウド）へ2マス先まで必中・3倍ダメージ'],
    inquisitor: ['異端審問', '状態異常・混乱・魅了を完全無効／状態異常を付与してきた魔物に攻撃×2のカウンター'] }[S.job]; if (J) out.push({ n: J[0], e: J[1] }); }
  if (URA_LOW_COST[id]) out.push({ n: '量産型', e: `出撃コスト${URA_LOW_COST[id]}G・再出撃までの待ち時間が短い` });
  const ai = (ARCH_AI[a] || [''])[0];
  if (ai) out.push({ n: '基本行動', e: ai });
  return out;
}
function uraSkillPop(id) {
  let el = $('uraSkillPop');
  if (!el) { el = document.createElement('div'); el.id = 'uraSkillPop'; (document.getElementById('title') || document.body).appendChild(el); }
  const S = HERO_TYPES[id], info = uraSkillInfo(id);
  el.innerHTML = `<div class="usp-box ${uraRarity(id)}"><div class="usp-head">${iconHTML('hero_' + id + '_0', 40)}<div><b>${uraName(id)}</b><small>${uraRoleBadge(id)} 出撃 ${uraBaseCost(id)}G</small></div></div>
    ${info.map(s => `<div class="usp-sk"><b>${s.n}</b><p>${s.e}</p></div>`).join('')}<div class="usp-foot">指を離すと閉じます</div></div>`;
  el.classList.add('show'); paintIcons(el); Sound.play('card');
}
function uraSkillPopClose() { const el = $('uraSkillPop'); if (el) el.classList.remove('show'); }
// 長押し（0.4秒）でスキル確認。長押し後の指離しではセット／解除しない
const UD_LP = { t: 0, fired: false, x: 0, y: 0 };
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('pointerdown', e => {
    const pop = $('uraSkillPop'); if (pop && pop.classList.contains('show')) { uraSkillPopClose(); UD_LP.fired = true; return; }   // 外側タップで閉じる
    const t = e.target && e.target.closest ? e.target.closest('[data-udinfo]') : null; if (!t) return;
    UD_LP.fired = false; UD_LP.x = e.clientX; UD_LP.y = e.clientY; clearTimeout(UD_LP.t);
    UD_LP.t = setTimeout(() => { UD_LP.fired = true; uraSkillPop(t.dataset.udinfo); }, 400);
  });
  const cancel = () => clearTimeout(UD_LP.t);
  document.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - UD_LP.x, e.clientY - UD_LP.y) > 12) cancel(); });   // スクロール中は長押しにしない
  document.addEventListener('pointerup', () => { cancel(); if (UD_LP.fired) setTimeout(uraSkillPopClose, 0); });
  document.addEventListener('pointercancel', () => { cancel(); uraSkillPopClose(); });
  document.addEventListener('contextmenu', e => { if (e.target && e.target.closest && e.target.closest('[data-udinfo]')) e.preventDefault(); });
  document.addEventListener('click', e => { if (UD_LP.fired) { UD_LP.fired = false; e.stopPropagation(); e.preventDefault(); } }, true);   // 長押し後のクリックは無効
}
function uraDeckClick(t) {
  let deck = uraDeck();
  if (t.dataset.udadd) {
    const id = t.dataset.udadd, i = deck.findIndex(e => e.id === id);
    if (i >= 0) deck.splice(i, 1); else if (deck.length >= 10) { ttToast('デッキは最大10体です'); return; } else deck.push({ id, form: 1 });
  } else if (t.dataset.udrm !== undefined) deck.splice(+t.dataset.udrm, 1);
  else if (t.dataset.udform !== undefined) { const e = deck[+t.dataset.udform]; if (e && uraCanAwaken(e.id)) e.form = e.form === 2 ? 1 : 2; }
  else if (t.dataset.udsort) URA_DE.sort = t.dataset.udsort;
  else if (t.dataset.udauto) deck = uraAutoDeck();
  else if (t.dataset.udhint) { ttToast(uraUnlockHint(t.dataset.udhint)); Sound.play('puzzled'); return; }
  else if (t.dataset.udgo) {
    if (!deck.length) { ttToast('1体以上デッキに入れてください'); return; }
    saveUraDeck(deck);
    Sound.play('evolve');
    TT.modal = null; const el = ttq('.tt-modal'); if (el) { el.classList.remove('show'); el.innerHTML = ''; }
    titleHide(); hideOverlay(); G.paused = false;
    const tgt = TT.deckGo; TT.deckGo = null;
    if (tgt && tgt.start) tgt.start(); else startUra(titleDiff);   // デッキを使うモード（裏イベント・攻城戦・栄光の間）へ出撃
    centerOn(ENTRANCE.x, 8, true); fitLayout();
    return;
  }
  else if (t.dataset.udlv) { const [id, d] = t.dataset.udlv.split(':'); heroSetLv(id, heroLv(id) + +d); Sound.play('pikon'); ttModal('uradeck'); return; }
  else if (t.dataset.udtarget) { TT.deckGo = null; Sound.play('card'); ttModal('uradeck'); return; }
  saveUraDeck(deck);
  Sound.play('card');
  ttModal('uradeck');
}
window.__ura = { uraSkillInfo: id => uraSkillInfo(id), uraSkillPop: id => uraSkillPop(id), uraBaseCost: id => uraBaseCost(id), startUra: d => startUra(d), uraDeploy: i => uraDeploy(i), uraTap: (c, h) => uraTap(c, h), uraOrder: k => uraOrder(k), uraMiracle: k => uraMiracle(k), uraBolt: c => uraBolt(c),
  uraCannon: () => uraCannon(), uraFinUp: () => uraFinUp(), uraWin: () => uraWin(), uraPick: i => uraPick(i), uraEnd: w => uraEnd(w), uraCost: (t, f) => uraCost(t, f), uraDeck: () => uraDeck(),
  setRing: h => { G.ura.ring = h; }, get U() { return G.ura; }, uraHas: id => uraHas(id), KINGDOM_CARD_POOL, uraMods: l => uraMods(l), uraAutoDeck: () => uraAutoDeck() };

// =====================================================================
//  組み合わせコンボ（全40種）・狂乱ユニット（全12体）・イベントストーリー「狂乱・降臨戦」（全12ステージ）
// =====================================================================
const STORE_FRENZY = 'dungeonEcoFrenzy_v1';
const frenzyCleared = () => { const v = loadJSON(STORE_FRENZY, []); return Array.isArray(v) ? v : []; };
const frenzyHas = no => frenzyCleared().includes(no);
// ----- 組み合わせコンボ -----
function comboActive(deck) {
  const names = new Set(deck.map(e => HERO_TYPES[e.id] && (HERO_TYPES[e.id].sname || uraName(e.id))));
  const sage = deck.filter(e => { const S = HERO_TYPES[e.id]; return S && (S.arch === 'sage' || (S.streamer && /賢者/.test(STREAMER_DATA.find(o => o.no === S.streamer).role))); }).length;
  const frenzy = deck.filter(e => HERO_TYPES[e.id] && HERO_TYPES[e.id].frenzy).length;
  return KINGDOM_COMBOS.filter(c => c.members.length ? c.members.every(m => names.has(m)) : c.need ? (c.need.type === 'sage' ? sage : frenzy) >= c.need.n : false);
}
const comboOf = id => { const nm = HERO_TYPES[id] && (HERO_TYPES[id].sname || uraName(id)); return KINGDOM_COMBOS.filter(c => c.members.includes(nm)); };
// コンボ専用コメント：コンボ名（または名前の頭2〜4文字・末尾4文字）を含むものはそのコンボ用、どれにも当たらないものは共通
function comboComments(c) {
  const keys = [c.name, c.name.slice(0, 4), c.name.slice(-4)];
  if (KINGDOM_COMBOS.filter(o => o.name.slice(0, 2) === c.name.slice(0, 2)).length === 1) keys.push(c.name.slice(0, 2));
  return COMBO_COMMENTS.filter(t => keys.some(k => k.length >= 2 && t.includes(k)));
}
const COMBO_GENERIC = () => COMBO_COMMENTS.filter(t => !KINGDOM_COMBOS.some(c => comboComments(c).includes(t)));
function comboShout(c, big) {
  const sp = comboComments(c), gen = COMBO_GENERIC();
  dmPush(sp.length ? sp[rnd(sp.length)] : gen[rnd(gen.length)], '#ffd84a', big ? 1 : 0, 'viewer');
  if (Math.random() < 0.6) dmPush(gen[rnd(gen.length)], ['#5aa8ff', '#ffffff', '#ffd84a'][rnd(3)], 0, 'viewer');
}
function comboStart(list) {
  if (!list.length) return;
  dmPush('コンボ発動きたあああ！', '#ffd84a', 1, 'viewer');
  list.slice(0, 6).forEach((c, i) => delay(0.4 + i * 0.5, () => comboShout(c, i === 0)));
  G.toast = { text: `コンボ発動！ ${list.map(c => c.name).join('・')}`, t: 3.2 };
}
// ----- 勇者の攻撃（裏ストーリー・イベント）：会心・異常種特攻・火属性・狂乱ユニットの能力 -----
function heroDmgMul(h, m, magic) {
  let k = 1;
  const M = G.mode === 'ura' && G.ura ? G.ura.mods : null;
  if (M) {
    if (M.crit && Math.random() < M.crit) { k *= 2; if (Math.random() < 0.5) popAt({ text: '会心！', x: m.x * CS + CS / 2, y: m.y * CS - 2, t: 0.6, color: '#ffe060' }); }
    if (m.variant && M.variantDmgMul) k *= M.variantDmgMul;
    if (magic && M.fireMul) k *= M.fireMul;
    if (m.debuffT > 0) k *= 1.3;
  }
  const F = h.fz;
  if (F) {
    if (F.dragonSlayer && (MONSTERS[m.kind].group === 'lizard' || m.variant)) k *= F.dragonSlayer;
    k *= uevDmgMul(h, m);                                    // 裏イベント特典キャラ
    if (F.taunt) { m.debuffT = 5; }
    if (F.lifesteal) { const v = h.atk * k * F.lifesteal; h.hp = Math.min(h.maxHp, h.hp + v); }
    if (F.wallBlast && Math.random() < 0.25) for (const o of monstersNear(m.x, m.y, 1)) if (o !== m) { o.hp -= h.atk * 0.5; fx({ kind: 'hit', x: o.x, y: o.y, life: 0.2, c: '#ff8040' }); }   // 範囲爆破：周りの魔物を巻き込む（地形は壊さない）
  }
  if (h.stealth) h.stealth = false;                         // 最初の攻撃でステルス解除
  return k;
}
// 狂乱ユニット・コンボの毎秒処理（毒霧・召喚・全体バフ・咆哮・凍結足場）
function frenzyTick(dt) {
  if (!G || G.phase !== 'play') return;
  G.fzT = (G.fzT || 0) - dt; if (G.fzT > 0) return;
  G.fzT = 1;
  const hs = allHeroes(), M = G.mode === 'ura' && G.ura ? G.ura.mods : {};
  for (const h of hs) {
    const F = h.fz;
    if (M.iceChance && isWater(h.x, h.y) && Math.random() < M.iceChance) { G.wq[h.y][h.x] = 0; fx({ kind: 'aura', x: h.x, y: h.y, life: 0.5, c: '#c0f0ff' }); }   // 魔水を凍らせて足場に
    if (!F) continue;
    if (F.poison) for (const m of monstersNear(h.x, h.y, 1)) { m.hp -= Math.max(4, m.maxHp * 0.03); fx({ kind: 'hit', x: m.x, y: m.y, life: 0.2, c: '#80ff60' }); }
    if (F.trapImmune) for (let y = Math.max(0, h.y - 4); y <= Math.min(H - 1, h.y + 4); y++) for (let x = Math.max(0, h.x - 4); x <= Math.min(W - 1, h.x + 4); x++) if (tile(x, y).trap) G.knownTraps.add(key(x, y));
    if (F.buffAura) for (const o of hs) if (o !== h && manhattan(o, h) <= 4) o.fzBuffT = 1.2;
    h.fzT = (h.fzT || 0) + 1;
    if (F.summonImp && h.fzT % 12 === 0) fzSummon(h, 'imp', 2, 1);
    if (F.summonListeners && h.fzT % 10 === 0 && (h.listeners || []).filter(o => o.hp > 0).length < 20) fzSummon(h, 'listener', 2, 2.5);
    if (F.roar && h.fzT % 8 === 0) {
      const k = h.atk * 3, once = onceSet(); let n = 0;
      pathWave(h, waveRange(h), 'shock', cell => { for (const m of monstersOn(cell)) if (once(m)) { hurtMonster(m, k, h, true); n++; } });
      shake(3, 0.3); Sound.play('slash');
      if (monstersNear(h.x, h.y, waveRange(h)).length) msg(`${h.name}の広範囲咆哮！ 衝撃が一直線に走る！`);
    }
  }
  for (const h of hs) {                                      // 全体バフ（ミリオン覇王のオーラ）
    const on = h.fzBuffT > 0; h.fzBuffT = Math.max(0, (h.fzBuffT || 0) - 1);
    if (!!h.fzBuffed !== on) { h.atk = on ? h.atk * 1.2 : h.atk / 1.2; h.fzBuffed = on; }
  }
  for (const m of G.monsters) if (m.debuffT > 0) m.debuffT -= 1;
}
function fzSummon(h, type, n, k) {
  const p = G.parties.find(q => q.members.includes(h)); if (!p) return;
  for (let i = 0; i < n; i++) {
    const L = type === 'listener' ? makeListener(p, h, k) : makeHero(type, 0, null, p);
    if (type !== 'listener') { L.maxHp = L.hp = Math.round(L.hp * k); L.atk *= k; } L.oshi = h; L.tipT = 4; L.entered = true; L.enterT = 0; L.x = h.x; L.y = h.y; L.uid = ++G.hid; L.dir = [0, 1]; L.mode = 'explore';
    L.moveT = 0.3; L.sinceNew = 0; L.stuck = 0; L.haltT = 0; L.help = 0; L.helpCd = 0;
    (h.listeners ||= []).push(L); p.members.push(L);
  }
  burst(h.x, h.y, type === 'imp' ? ['#c040ff', '#000000'] : ['#7fe8ff', '#ff8fd0'], 10);
}
// 狂乱ユニット・コンボの出撃時の補正（uraSpawn から）
function fzOnSpawn(h, p) {
  const F = h.fz, M = G.ura ? G.ura.mods : {};
  if (h.oshi) { if (M.summonMul) { h.atk *= M.summonMul; h.maxHp = Math.round(h.maxHp * M.summonMul); h.hp = h.maxHp; } return; }
  if (M.hp_all) { h.maxHp = Math.round(h.maxHp * M.hp_all); h.hp = h.maxHp; }
  if (M.magicArea && ARCH_GROUP[h.arch || h.type] === 'magic') h.area = (h.area || 0) + M.magicArea;
  if (M.dodge) h.dodge = (h.dodge || 0) + M.dodge;
  if (M.atkSpdMul) h.atkInt /= M.atkSpdMul;
  if (M.stealth) h.stealth = true;
  if (M.noWaterSlow) h.noWaterSlow = true;
  if (!F) return;
  if (F.noWaterSlow) h.noWaterSlow = true;
  if (F.areaAdd) h.area = (h.area || 0) + F.areaAdd;
  if (F.castHalf) h.caster = true;
  if (F.mirror) { h.caster = true;                           // 跳弾大技あり。敵（魔物）のいちばん強いステータスをコピー
    const best = G.monsters.filter(m => !m.dead).reduce((a, m) => (m.maxHp + m.atk * 10 > (a ? a.maxHp + a.atk * 10 : 0) ? m : a), null);
    if (best) { h.maxHp = Math.max(h.maxHp, Math.round(best.maxHp * 1.1)); h.hp = h.maxHp; h.atk = Math.max(h.atk, best.atk * 1.1); }
  }
  if (F.listeners) fzSummon(h, 'listener', F.listeners, h.frenzy === 12 ? 3 : 2);
}
// ----- イベントストーリー -----
const EV_STAR = s => s.includes('極') ? 6 : (s.match(/★/g) || []).length;
const EV_MUL = [1, 0.6, 0.62, 0.8, 1.25, 1.8, 2.2];   // ★ごとの勇者HP（2026-12-29：★1から勝てないほどだったので低い★ほど軽く）
// 防衛戦の勇者の顔ぶれ（ステージの敵特徴に登場するキャラ・職業）
const EV_WAVES = {
  1:  { waves: 8, gap: 12, party: ['hunter', 'hunter', 'warrior', 'hunter'] },
  3:  { waves: 6, gap: 14, party: [['s9'], ['s10'], ['s19'], ['s9', 's10'], ['s19', 's10'], ['s9', 's19']], speed: 2 },
  4:  { waves: 6, gap: 16, party: [['sage', 'archmage', 'priest'], ['s45', 'mage', 'mage'], ['s37', 'archmage', 'sage'], ['s16', 'mage', 'priest'], ['s45', 's37', 'sage'], ['s16', 's45', 'archmage']], cast: true },
  5:  { waves: 6, gap: 14, party: [['s38', 'thief'], ['s52', 'thief'], ['s7', 'thief'], ['s38', 's52'], ['s7', 's38'], ['s52', 's7', 'thief']], speed: 1.6, stealth: true },
  7:  { waves: 6, gap: 15, party: [['s32', 'hunter'], ['s33', 'hunter'], ['s44', 'hunter', 'hunter'], ['s32', 's33'], ['s33', 's44'], ['s32', 's33', 's44']] },
  8:  { waves: 5, gap: 18, party: [['s56', 'priest'], ['s35', 'priest'], ['s56', 's35'], ['s56', 'priest', 'priest'], ['s56', 's35', 'sage']], regen: 0.02 },
  10: { waves: 5, gap: 18, party: [['s1'], ['s3'], ['s11'], ['s32'], ['s36', 's1', 's3']] },
  12: { waves: 1, gap: 10, party: [['lsemon']], boss: true, listenerStream: 3000 },   // 配信王（ボス枠で1人だけ）＋実況民。以前は配信王が2人出ていた   // 配信王のあとから、実況民3,000人が途切れずに入ってくる
};
function startEvent(no) {
  const ev = EVENT_STAGES.find(e => e.no === no); if (!ev) return;
  const st = EV_STAR(ev.stars);
  if (ev.kind === '攻城戦') { startUra(titleDiff); uraEventSetup(ev, st); return; }
  setEdition(0);
  newGame('story', titleDiff); syncSkills();
  const W8 = EV_WAVES[no];
  G.event = { no, ev, star: st, hpMul: EV_MUL[st], atkMul: 0.6 + st * 0.14, speed: W8.speed || 1, regen: W8.regen || 0, stealth: !!W8.stealth, lsLeft: W8.listenerStream || 0, lsTotal: W8.listenerStream || 0, lsT: 0 };
  const waves = [];
  for (let i = 0; i < W8.waves; i++) { const pt = Array.isArray(W8.party[0]) ? W8.party[i % W8.party.length] : W8.party; waves.push({ t: 40 + i * Math.round(W8.gap * (1 + (6 - st) * 0.16)), party: pt.slice() }); }   // ★が低いほど隊の間隔をあける（ふつうの腕前で★1も勝てなかった）
  CHAPTERS = [{ name: `イベント ${ev.title}`, map: ['cave', 'water', 'lava', 'abyss', 'maze', 'sky'][no % 6], from: 0, to: 0, sealed: Math.min(6, st), gifts: 6 + st * 3, hint: ev.feature, tactic: '狂乱', stream: false }];
  STAGES = [{ name: ev.title, waves, boss: !!W8.boss, legend: W8.boss ? 's61' : null, stream: [] }];
  for (const g in G.levels) G.levels[g] = 0;              // 本家仕様：イベントの防衛戦もLv1スタート
  G.points = st * 200; G.pickLv = 0; G.shockLv = 0; syncSkills();
  if (W8.cast) G.tacticOverride = 8;
  startChapter(0);
  G.power += 120 + st * 50;
  banner(`狂乱・降臨戦【防衛戦・${ev.stars}】`, ev.title, 3.2);
  msg(`イベント：${ev.feature}（クリアで『${ev.unit}』をスカウト！）`);
  evShout(3, true);
}
function uraEventSetup(ev, st) {
  const U = G.ura;
  U.event = { no: ev.no, ev, star: st };
  U.ai = Math.max(U.ai, st * 2);
  for (const g in G.levels) G.levels[g] = Math.min(9, 2 + st);
  syncSkills();
  const home = maouHome(), near = r => { const out = []; for (let y = Math.max(1, home.y - r); y <= Math.min(H - 2, home.y + r); y++) for (let x = Math.max(1, home.x - r); x <= Math.min(W - 2, home.x + r); x++) if (isPath(x, y) && !same({ x, y }, home)) out.push({ x, y }); return out; };
  const spots = near(5).concat(near(9)), put = (kind, v, n) => { for (let i = 0; i < n && spots.length; i++) { const c = spots.splice(rnd(spots.length), 1)[0]; const m = spawnMonster(kind, c.x, c.y); if (m && v) makeVariant(m, v); } };
  if (ev.no === 2) {                                         // 水没した甲羅要塞：通路に魔水・狂乱ガメ
    for (let y = 2; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (isPath(x, y) && Math.random() < 0.7) G.wq[y][x] = WATER_CAP;
    put('kappagame', 'fury', 6); put('yoroigame', 'fury', 4); put('iwayamagame', 'fury', 2);
  } else if (ev.no === 6) put(EVO.dragon.tree[8], 'abyss', 3);   // 狂乱カオスドラゴン3体
  else if (ev.no === 9) { U.sumT = 6; U.event.summonFast = true; put(EVO.mana.tree[6], 'abyss', 3); }      // 魔分999の魔法陣が5つ
  else if (ev.no === 11) for (const s of U.slots) {         // 狂乱ミラー軍団：自分のデッキと同じ数・役割の魔物
    const g = ARCH_GROUP[HERO_TYPES[s.id].arch] || 'melee';
    put(g === 'magic' ? EVO.mana.tree[7] : g === 'ranged' ? EVO.aqua.tree[7] : g === 'healer' ? EVO.moss.tree[7] : EVO.lizard.tree[7], 'fury', 1);
  }
  banner(`狂乱・降臨戦【攻城戦・${ev.stars}】`, ev.title, 3.2);
  msg(`イベント：${ev.feature}（クリアで『${ev.unit}』をスカウト！）`);
  uraRenderTop(true);
  evShout(3, true);
}
function evShout(n, big) { for (let i = 0; i < n; i++) dmPush(EVENT_COMMENTS[rnd(EVENT_COMMENTS.length)], ['#ff4040', '#ffd84a', '#ffffff'][rnd(3)], big && i === 0 ? 1 : 0, 'viewer'); }
function eventAmbient(dt) {
  G.evT = (G.evT || 2) - dt; if (G.evT > 0) return;
  G.evT = 1.8 + Math.random();
  evShout(1);
}
// 防衛戦イベントの毎フレーム：倍速・ステルス・回復（吸血貴族と聖女）
// 実況民の行列：配信王が入ってきたら、入り口から途切れずに入ってくる（同時に画面にいるのは最大80人まで）
const LS_STREAM = { perSec: 5, alive: 80, surge: 0.04 };
function listenerStreamTick(E, dt) {
  if (!(E.lsLeft > 0)) return;
  const boss = allHeroes().find(h => h.type === 's61' && h.entered && h.hp > 0); if (!boss) return;
  const p = G.parties.find(q => q.members.includes(boss)); if (!p) return;
  E.lsT += dt * LS_STREAM.perSec;
  const alive = p.members.filter(o => o.lsKind && o.hp > 0).length;
  while (E.lsT >= 1 && E.lsLeft > 0 && alive + (E.lsBatch || 0) < LS_STREAM.alive) {
    E.lsT -= 1;
    const surge = Math.random() < LS_STREAM.surge / LS_STREAM.perSec;   // 稀に、有能見物衆とクロアリ部隊が10人ほど混ざってなだれ込む
    const n = Math.min(E.lsLeft, surge ? 10 : 1);
    for (let i = 0; i < n; i++) {
      const L = makeListener(p, boss, 2.5, surge ? rollListenerKind(['lsyuno', 'lsari']) : null);
      L.entered = true; L.enterT = 0; L.x = ENTRANCE.x; L.y = ENTRANCE.y; L.uid = ++G.hid; L.dir = [0, 1]; L.mode = 'explore'; L.enterAt = G.stageTime;
      L.moveT = 0.2 + i * 0.12; L.sinceNew = 0; L.stuck = 0; L.haltT = 0; L.help = 0; L.helpCd = 0;
      (boss.listeners ||= []).push(L); p.members.push(L);
    }
    E.lsLeft -= n;
    if (surge) { msg('有能見物衆とクロアリ部隊がなだれ込んできた！'); dmPush('精鋭部隊キターーー！', '#ff4040', 1, 'viewer'); }
    const done = E.lsTotal - E.lsLeft; if (Math.floor(done / 1000) > Math.floor((done - n) / 1000)) msg(`実況民 ${done.toLocaleString()}人目が入場！（残り ${E.lsLeft.toLocaleString()}人）`);
    break;
  }
  if (boss.listeners && boss.listeners.length > 400) boss.listeners = boss.listeners.filter(o => o.hp > 0);
}
function eventTick(dt) {
  const E = G.event; if (!E || G.phase !== 'play') return;
  listenerStreamTick(E, dt);
  for (const h of allHeroes()) {
    if (!h.evInit) { h.evInit = true; if (E.speed > 1) h.moveInt /= E.speed; if (E.stealth) h.stealthT = 6; }
    if (E.regen && h.hp < h.maxHp) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * E.regen * dt);
  }
}
const isEvent = () => !!(G && (G.event || (G.ura && G.ura.event)));
function eventFinish(win) {
  const E = G.event || G.ura.event, ev = E.ev;
  let first = false;
  if (win) { const c = frenzyCleared(); if (!c.includes(ev.no)) { c.push(ev.no); saveJSON(STORE_FRENZY, c); first = true; } }
  G.evResult = { win, first, ev };
  G.phase = 'eventResult';
  Sound.stopBgm(); Sound.play(win ? 'fanfare' : 'lose');
  for (const t of EVENT_COMMENTS.filter(t => win ? /クリア|奇跡|伝説の瞬間|888|ナンバーワン/.test(t) : /リトライ|諦めない|無理ゲー/.test(t))) dmPush(t, win ? '#ffd84a' : '#ffffff', 1, 'viewer');
  if (typeof uraRingClose === 'function') uraRingClose();
  showOverlay();
}
function eventResultHTML() {
  const R = G.evResult, ev = R.ev, id = frenzyId(ev.no);
  return `<div class="evres">
    <h2>${R.win ? '🔥 狂乱ステージ クリア！' : '💀 狂乱ステージ 失敗…'}</h2>
    <p class="center"><b>${ev.title}</b>【${ev.kind}・${ev.stars}】</p>
    ${R.win ? `<div class="evunit">${iconHTML('hero_' + id + '_0', 72)}<div><h3>${R.first ? 'スカウト成功！' : 'スカウト済み'}『${ev.unit}』</h3><p>コスト${ev.unitCost} / 役割：${ev.unitRole}</p>
      <p class="small">${R.first ? '裏ストーリーの10体デッキ編成で使えるようになりました！' : 'すでに仲間になっています。'}</p></div></div>` : `<p class="center">クリアすると『${ev.unit}』（コスト${ev.unitCost}）がスカウトできます。コンボを組んで再挑戦しよう！</p>`}
    <div class="menu"><button data-act="evretry">${R.win ? 'もう一度挑戦' : 'リトライ'}</button><button data-act="title">タイトルに戻る</button></div></div>`;
}
// ----- タイトル：コンボ図鑑・王国カード一覧 -----
function comboListHTML() {
  const deck = uraDeck(), act = new Set(comboActive(deck).map(c => c.no));
  return `<h3 data-t="コンボ図鑑">コンボ図鑑</h3><p class="st-head">デッキに同時に編成すると自動発動（全${KINGDOM_COMBOS.length}種／いまのデッキで発動中 ${act.size}種）</p>
    <div class="cl">${KINGDOM_COMBOS.map(c => `<div class="clr ${act.has(c.no) ? 'on' : ''}"><b>${c.no}. ${c.name}</b><small>${c.members.length ? c.members.join(' ＋ ') : c.cond}</small><em>${c.effect}</em></div>`).join('')}</div>`;
}
function kcardListHTML() {
  return `<h3 data-t="王国カード一覧">王国カード一覧</h3><p class="st-head">裏ストーリーの階層クリアごとに3択で1枚獲得（全${KINGDOM_CARD_POOL.length}種）</p>
    <div class="cl">${KINGDOM_CARD_POOL.map(c => `<div class="clr r-${c.r}"><b>No.${c.no} ${KINGDOM_CAT_ICON[c.cat]} ${c.name}</b><small>${c.r}・${KINGDOM_CATS[c.cat]}</small><em>${c.desc}</em></div>`).join('')}</div>`;
}
window.__ev = { startEvent: n => startEvent(n), eventFinish: w => eventFinish(w), comboActive: d => comboActive(d), comboComments: c => comboComments(c), frenzyCleared: () => frenzyCleared(), EVENT_STAGES, KINGDOM_COMBOS, COMBO_COMMENTS, EVENT_COMMENTS };

// =====================================================================
//  大技・魔法の「直線波及」演出（本家仕様：曲がり角で魔法を防げる）
//  ・術者のマスから上下左右の4方向（または技の向き）へ、真っ直ぐ1マスずつ（0.18秒間隔）広がる
//  ・土壁・岩盤にぶつかった方向はそこで消滅（壁は壊さない）＝通路をクランクにすると大魔法を防げる
//  ・跳弾スキル（道化師・狙撃手・爆弾娘・鏡像勇者など）だけは、壁で1回だけ直角（無理なら反対）方向へ跳ね返る
//  ・最大マス数は術者の強さで変わる（waveRange）。ダメージは波が届いたマスで発生
// =====================================================================
const WAVE_STEP = 0.18, WAVE_FADE = 1.0;
const WAVE_STYLE = {
  fire:    ['#ff5010', '#ffb030', '#fff0a0'],
  ice:     ['#80d8ff', '#e0f8ff', '#3080c0'],
  thunder: ['#fff060', '#ffffff', '#80a0ff'],
  magic:   ['#b040ff', '#ff60ff', '#ffffff'],
  dark:    ['#9030d0', '#e080ff', '#ffffff'],
  holy:    ['#fff6c0', '#ffffff', '#ffd040'],
  shock:   ['#ffffff', '#ffe080', '#c0c0ff'],
  water:   ['#3090ff', '#a0e0ff', '#ffffff'],
  song:    ['#ff90d0', '#ffe0f0', '#c080ff'],
  vine:    ['#40b040', '#a0ff80', '#204010'],
};
const wkey = (x, y) => y * 1000 + x;
const walkable = (x, y) => inB(x, y) && (isPath(x, y) || (x === ENTRANCE.x && y === ENTRANCE.y));
// 直線の波：発動地点から各方向へ真っ直ぐ。壁で止まる（bounce なら1回だけ跳ね返る）
function rayCells(o, R, opts = {}) {
  const out = [{ x: o.x, y: o.y, d: 0 }];
  for (const [dx0, dy0] of (opts.dirs || DIRS)) {
    let x = o.x, y = o.y, dx = dx0, dy = dy0, left = opts.bounce ? 1 : 0;
    for (let d = 1; d <= R; d++) {
      if (!walkable(x + dx, y + dy)) {
        if (left <= 0 || d === 1) break;       // 壁に当たった方向はここで消滅（発射直後の壁では跳ねない）
        left--;
        const turn = [[dy, dx], [-dy, -dx]].filter(([a, b]) => walkable(x + a, y + b));   // 直角方向を優先、だめなら反対方向
        const nd = turn.length ? turn[rnd(turn.length)] : [-dx, -dy];
        if (!walkable(x + nd[0], y + nd[1])) break;
        dx = nd[0]; dy = nd[1];
        out.push({ x, y, d: d - 0.5, spark: true });   // 跳弾の火花
      }
      x += dx; y += dy; out.push({ x, y, d });
    }
  }
  return out;
}
// 複数の発動地点（魔水のマスなど）からの直線波（同じマスは早く届いた方だけ）
function rayCellsMulti(origins, R) {
  const best = new Map();
  for (const o of origins) for (const c of rayCells(o, R)) { const k = wkey(c.x, c.y); if (!best.has(k) || best.get(k).d > c.d) best.set(k, c); }
  return [...best.values()];
}
// 術者の強さ別の最大マス数（序盤2〜3／中盤4〜5／後半・上位7〜9／配信者・狂乱・ラスボス8〜12）
function waveRange(h) {
  if (!h) return 3;
  if (h.streamer) {
    if (h.boss) return 12;
    const d = STREAMER_DATA.find(s => s.no === h.streamer), subs = d ? d.subscribers : 1e5;
    return Math.max(8, Math.min(11, 8 + Math.floor(Math.log10(Math.max(1, subs) / 1e5) * 1.5)));   // 10万人=8／100万人=9／1000万人=11
  }
  if (h.fz) return h.boss ? 12 : 10;               // 狂乱ユニット
  if (G.mode === 'ura') return 4 + 2 * (h.rank || 0) + (h.boss ? 2 : 0);   // 裏：王国軍（4〜8）
  const rk = h.rank || 0;
  if (EDITION === 0) return (h.legend || h.boss || rk >= 1) ? 3 : 2;
  if (EDITION === 1) return (h.legend || h.boss || rk >= 1) ? 5 : 4;
  if (EDITION === 2) return Math.min(9, 7 + rk + (h.legend || h.boss ? 1 : 0));
  return h.boss ? 12 : 8;                           // 第四編のその他の勇者
}
// 跳弾スキルを持つトリッキーなキャラ
const BOUNCE_RE = /道化師|狙撃|爆弾|爆撃|鏡/;
function isBouncer(h) {
  if (!h) return false;
  if (h.fz && h.fz.mirror) return true;
  if (BOUNCE_RE.test(h.name || '')) return true;
  if (h.persona && BOUNCE_RE.test(HERO_DATA[h.persona - 1].name)) return true;
  if (h.streamer) { const d = STREAMER_DATA.find(s => s.no === h.streamer); if (d && BOUNCE_RE.test(d.role + d.name)) return true; }
  return false;
}
// 波を起こす：hit(cell) は波が届いたマスごとに呼ばれる（同じ相手への多段ヒットは onceSet で防ぐ）
function pathWave(o, R, style, hit, opts = {}) {
  const cells = opts.cells || rayCells(o, R, opts), step = opts.step || WAVE_STEP, wait = opts.wait || 0;
  const rings = new Map();
  for (const c of cells) { const d = c.d; if (!rings.has(d)) rings.set(d, []); rings.get(d).push(c); }
  let n = 0;
  for (const [d, ring] of rings) {
    const run = () => {
      for (const c of ring) { (G.wcells ||= []).push({ x: c.x, y: c.y, s: c.spark ? 'thunder' : style, t: 0, life: c.spark ? 0.4 : (opts.fade || WAVE_FADE), ph: Math.random() }); if (hit && !c.spark) hit(c); }
      if (opts.sound && (n++ % 3 === 0)) Sound.play(opts.sound);
    };
    if (wait + d * step <= 0) run(); else delay(wait + d * step, run);
  }
  return cells;
}
const waveEnd = (cells, step = WAVE_STEP) => cells.reduce((a, q) => Math.max(a, q.d), 0) * step + 0.1;
// 一直線の技（ブレス・レーザー・貫通）：並んだマスの順に1マスずつ
function lineWave(cells, style, hit, opts = {}) {
  return pathWave(null, 0, style, hit, { ...opts, cells: cells.map((c, i) => ({ x: c.x, y: c.y, d: i + 1 })) });
}
const heroesOn = c => allHeroes().filter(h => h.x === c.x && h.y === c.y);
const monstersOn = c => G.monsters.filter(m => !m.dead && m.x === c.x && m.y === c.y);
// 1つの波で同じ相手に2回当たらないようにする
function onceSet() { const s = new Set(); return o => { if (s.has(o)) return false; s.add(o); return true; }; }
function waveTick(dt) {
  if (!G.wcells || !G.wcells.length) return;
  for (const c of G.wcells) c.t += dt;
  G.wcells = G.wcells.filter(c => c.t < c.life);
}
// 各マスのドット絵エフェクト（1マスの枠内・半透明）
function drawWaveCells(vis) {
  if (!G.wcells || !G.wcells.length) return;
  for (const c of G.wcells) {
    if (!vis(c)) continue;
    const k = c.t / c.life, a = (k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8) * 0.8, px = c.x * CS, py = c.y * CS, C = WAVE_STYLE[c.s] || WAVE_STYLE.magic;
    if (a <= 0) continue;
    ctx.globalAlpha = a * 0.35; ctx.fillStyle = C[0]; ctx.fillRect(px + 1, py + 1, CS - 2, CS - 2);   // マスの色
    ctx.globalAlpha = a;
    const rise = Math.round(k * 10), f = ((animClock * 10 + c.ph * 7) | 0) % 2;
    if (c.s === 'beam') {          // 王国魔導砲：通路の幅いっぱいの極太ビーム（外枠は黄金・水色、コアは白）
      const g = c.big ? 1 : 1 - k * 0.5;
      ctx.globalAlpha = Math.min(1, a * 1.25); ctx.fillStyle = f ? '#ffd040' : '#80e0ff'; ctx.fillRect(px, py, CS, CS);
      ctx.fillStyle = f ? '#80e0ff' : '#ffe890'; ctx.fillRect(px + 4, py + 4, CS - 8, CS - 8);
      ctx.fillStyle = '#ffffff'; const cw = Math.round(14 * g); ctx.fillRect(px + 16 - cw / 2, py + 16 - cw / 2, cw, cw);
      continue;
    }
    if (c.s === 'fire') {          // 炎の柱：下から燃え上がる
      ctx.fillStyle = C[0]; ctx.fillRect(px + 6, py + 12 - rise, 6, 18); ctx.fillRect(px + 18, py + 8 - rise + f, 7, 22);
      ctx.fillStyle = C[1]; ctx.fillRect(px + 8, py + 18 - rise, 3, 10); ctx.fillRect(px + 20, py + 14 - rise + f, 3, 12);
      ctx.fillStyle = C[2]; ctx.fillRect(px + 9, py + 24 - rise, 2, 4); ctx.fillRect(px + 21, py + 22 - rise, 2, 4);
    } else if (c.s === 'ice') {    // 氷の結晶
      ctx.fillStyle = C[0]; ctx.fillRect(px + 15, py + 4, 2, 24); ctx.fillRect(px + 4, py + 15, 24, 2);
      ctx.fillStyle = C[1]; ctx.fillRect(px + 9, py + 9, 4, 4); ctx.fillRect(px + 19, py + 19, 4, 4); ctx.fillRect(px + 19, py + 9, 4, 4); ctx.fillRect(px + 9, py + 19, 4, 4);
    } else if (c.s === 'thunder') { // 落雷：ジグザグ
      ctx.fillStyle = C[0]; ctx.fillRect(px + 16, py, 3, 9); ctx.fillRect(px + 12, py + 8, 6, 3); ctx.fillRect(px + 12, py + 10, 3, 9); ctx.fillRect(px + 12, py + 18, 7, 3); ctx.fillRect(px + 16, py + 20, 3, 10);
      if (f) { ctx.fillStyle = C[1]; ctx.fillRect(px + 17, py + 2, 1, 26); }
    } else if (c.s === 'water' || c.s === 'song') {   // 波・音波：うねる帯
      ctx.fillStyle = C[0]; for (let i = 0; i < 4; i++) ctx.fillRect(px + i * 8, py + 14 + ((i + f) % 2 ? -3 : 3), 7, 4);
      ctx.fillStyle = C[1]; for (let i = 0; i < 4; i++) ctx.fillRect(px + i * 8 + 2, py + 20 + ((i + f) % 2 ? 2 : -2), 4, 2);
    } else if (c.s === 'vine') {
      ctx.fillStyle = C[0]; ctx.fillRect(px + 6, py + 6, 3, 22); ctx.fillRect(px + 22, py + 4, 3, 24); ctx.fillRect(px + 6, py + 14, 19, 3);
      ctx.fillStyle = C[1]; ctx.fillRect(px + 9, py + 10, 4, 3); ctx.fillRect(px + 18, py + 20, 4, 3);
    } else {                       // 魔力波・衝撃波・聖光・闇：マスの内側で広がる枠
      const r = 2 + Math.round(k * 10);
      ctx.fillStyle = C[0]; ctx.fillRect(px + 16 - r, py + 16 - r, r * 2, 2); ctx.fillRect(px + 16 - r, py + 14 + r, r * 2, 2); ctx.fillRect(px + 16 - r, py + 16 - r, 2, r * 2); ctx.fillRect(px + 14 + r, py + 16 - r, 2, r * 2);
      ctx.fillStyle = C[1]; ctx.fillRect(px + 14, py + 14, 4, 4);
      if (f) { ctx.fillStyle = C[2]; ctx.fillRect(px + 8, py + 8, 2, 2); ctx.fillRect(px + 22, py + 22, 2, 2); }
    }
  }
  ctx.globalAlpha = 1;
}
// 着弾型（空から落ちるメテオ・ブラックホール）：着弾点から上下左右へ直線に広がる
function aimWave(from, to, R, style, hit, opts = {}) {
  const fall = 0.3;
  (G.wcells ||= []).push({ x: to.x, y: to.y, s: style, t: 0, life: fall + 0.2, ph: 0 });   // 着弾点の予兆
  delay(fall, () => { if (opts.land) opts.land(); });
  return pathWave(to, R, style, hit, { ...opts, wait: fall + 0.01 });
}
// 裏ストーリー：波で倒した魔物の後処理（撃破数・王国予算）
function uraWaveKill(m) {
  const U = G.ura; if (!U || m.dead || m.hp > 0) return;
  m.dead = true; m.deathReason = 'killed'; U.kills++; U.gold = Math.min(finCap(), U.gold + (60 + (U.mods.killGold || 0)) * (U.mods.killGoldMul || 1));
}
const TSUNAMI_REACH = 12;                                   // 大波（魔物スキル・深海神の怒り）
const MAOU_SHOCK_WAVE = 7, MAOU_TAP_WAVE = 9;               // 魔王の衝撃波（自動7マス／魔王の怒り9マス）
const URA_CANNON_RANGE = 9;                                 // 王国魔導砲（＋幅カードで延長）
const GATE_WAVE = power => Math.max(4, Math.min(8, 3 + Math.round(power * 2)));   // ヘルズゲート：魔分の量で4〜8マス
window.__wave = { waveRange: h => waveRange(h), isBouncer: h => isBouncer(h), rayCells: (...a) => rayCells(...a) };

// =====================================================================
//  食物連鎖：レベル差による捕食難易度・歴戦個体・相性ライン（調査モード）
//  ・格下／同格：すぐ食べきる　・1〜2Lv格上：抵抗されて2〜3倍の時間（その間は無防備・一定確率で食い逃げ）
//  ・3Lv以上格上／異常個体：硬すぎて食べられず、返り討ちで反撃ダメージ＋弾き飛ばし
//  ・捕食3回（格上の苦戦勝ちは2回分）で「歴戦個体」：HP・攻撃+15%、捕食のレベル判定+1
// =====================================================================
const FOOD = { chewBase: 0.9, chewHard: [0, 2.2, 3.0], escape: [0, 0.2, 0.35], counter: 0.18, failCd: 3.0, vetNeed: 3, vetMul: 1.15, lineTime: 3, lineRange: 5 };
const foodLv = m => (MONSTERS[m.kind].lvl || 1) + (m.king ? 2 : 0);
const isOddPrey = m => !!(m.variant || m.initMutant);
// 食べる側 a が b を食べる種類か（満腹度は問わない。生態ルールと同じ組み合わせ）
function dietOf(a, b) {
  if (a === b || a.dead || b.dead) return false;
  const S = MONSTERS[a.kind];
  if (S.herb) return isMossM(b);
  if (a.kind === 'tadpole' || S.turtle) return b.kind === 'mizugoke';
  if (S.aqHunter) return b.kind === 'tadpole';
  if (S.carn) return isBugPreyM(b);                         // トカゲ系はガジガジムシ系統（ムシ系）だけ
  return false;
}
// 捕食のしやすさ：'ok'（格下・同格）／'hard'（1〜2Lv格上）／'fail'（3Lv以上格上・異常個体）
function predRel(a, b) {
  if (isOddPrey(b) && !isOddPrey(a)) return 'fail';
  const d = foodLv(b) - foodLv(a) - (a.veteran ? 1 : 0);
  return d <= 0 ? 'ok' : d <= 2 ? 'hard' : 'fail';
}
// 生態ルールからの捕食の試み（成功したら after() を呼ぶ）
function predate(m, prey, hungerGain, breedGain, after) {
  m.eatTry = (m.eatTry || 0) + 1;
  const rel = predRel(m, prey);
  if (rel === 'ok') { eat(m, prey, hungerGain, breedGain); predWin(m, 1); if (after) after(); return true; }
  if (rel === 'hard') {                                      // 抵抗される：長時間噛みつく（その間は動けず無防備）
    const d = Math.min(2, foodLv(prey) - foodLv(m) - (m.veteran ? 1 : 0));
    m.chew = { prey, t: FOOD.chewHard[Math.max(1, d)], d: Math.max(1, d), hg: hungerGain, bg: breedGain, after, biteT: 0 };
    prey.heldBy = m;
    monSay(m, 'eat', 8, 0.3);
    return true;
  }
  // 返り討ち：硬すぎて歯が立たず、反撃されて弾き飛ばされる
  const dmg = Math.max(4, prey.atk * 1.2, m.maxHp * FOOD.counter);
  m.hp -= dmg; dmgPop(m, dmg, false);
  const away = DIRS.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).filter(c => isPath(c.x, c.y) && c.y > 0 && manhattan(c, prey) > manhattan(m, prey) && !same(c, G.maou) && (!MONSTERS[m.kind].horiz || c.y === m.y))[0];   // ドラゴン系は横にだけ飛ばされる
  if (away) { m.x = away.x; m.y = away.y; }                // 弾き飛ばし（描画はスライド）
  m.eatT = FOOD.failCd; m.stun = Math.max(m.stun || 0, 0.6);
  Sound.play('clank');
  if (m.hp <= 0) { m.dead = true; m.deathReason = 'killed'; }
  return false;
}
function predWin(m, w) {
  m.eatOk = (m.eatOk || 0) + 1; m.preyN = (m.preyN || 0) + w;
  if (!m.veteran && m.preyN >= FOOD.vetNeed) {
    m.veteran = true; m.maxHp = Math.round(m.maxHp * FOOD.vetMul); m.hp = Math.min(m.maxHp, m.hp * FOOD.vetMul); m.atk *= FOOD.vetMul;
    G.pops.push({ x: (m.x + 0.5) * CS, y: m.y * CS - 6, vx: 0, vy: -60, t: 1.4, text: '★歴戦個体！', color: '#ffd84a', big: true });
    Sound.play('evolve');
  }
}
// 噛みつき中（毎フレーム）。true の間は他の行動をしない
function chewTick(m, dt) {
  const c = m.chew; if (!c) return false;
  const p = c.prey;
  if (p.dead || manhattan(p, m) > 1 || m.engaged) { if (!p.dead) p.heldBy = null; m.chew = null; return false; }   // 獲物がいなくなった・戦闘になった
  c.t -= dt; c.biteT -= dt;
  if (c.biteT <= 0) { c.biteT = 0.45; fx({ kind: 'bite', x: p.x, y: p.y, life: 0.35 }); if (FXS.on) Sound.play('eat'); }   // モグモグ
  if (c.t > 0) return true;
  m.chew = null; p.heldBy = null;
  if (Math.random() < FOOD.escape[c.d]) {                    // 食い逃げされた
    const run = pathNeighbors(p.x, p.y).filter(n => n.y > 0 && manhattan(n, m) > 1 && !(p.kind && MONSTERS[p.kind] && MONSTERS[p.kind].horiz && n.y !== p.y))[0];
    if (run) { p.x = run.x; p.y = run.y; }
    G.pops.push({ x: (p.x + 0.5) * CS, y: p.y * CS - 2, vx: 0, vy: -60, t: 0.8, text: '食い逃げ！', color: '#ffe080' });
    m.eatT = 1.5; return false;
  }
  eat(m, p, c.hg, c.bg); predWin(m, 2);                       // 格上を苦戦の末に食べきった（歴戦度2倍）
  if (c.after) c.after();
  return false;
}
// 進化しても歴戦の強さは残る
function vetReapply(m) { if (m.veteran) { m.maxHp = Math.round(m.maxHp * FOOD.vetMul); m.hp = Math.min(m.maxHp, m.hp * FOOD.vetMul); m.atk *= FOOD.vetMul; } }
// ----- 調査モード：捕食相性ライン（3秒・時間は止めない） -----
function foodLinks(m) {
  const out = [];
  for (const o of G.monsters) {
    if (o === m || o.dead || manhattan(o, m) > FOOD.lineRange) continue;
    if (dietOf(m, o)) { const r = predRel(m, o); out.push({ o, c: r === 'ok' ? 'g' : r === 'hard' ? 'y' : 'r', out: true }); }
    else if (dietOf(o, m) && predRel(o, m) !== 'fail') out.push({ o, c: 'r', out: false });   // 天敵
    if (out.length >= 14) break;
  }
  return out;
}
function foodStats(m) {
  const L = foodLinks(m), g = L.filter(l => l.out && l.c === 'g').length, y = L.filter(l => l.out && l.c === 'y').length, r = L.filter(l => l.c === 'r').length;
  const rate = m.eatTry ? Math.round((m.eatOk || 0) / m.eatTry * 100) : null;
  return { g, y, r, rate };
}
const FOOD_COL = { g: '#40ff70', y: '#ffe040', r: '#ff4040' };
function drawFoodLines(vis) {
  const m = G.inspect; if (!m || m.dead || !(G.foodLineT > 0)) return;
  const k = Math.min(1, G.foodLineT / 0.5);
  ctx.save(); ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -animClock * 20;
  for (const l of foodLinks(m)) {
    const a = l.out ? m : l.o, b = l.out ? l.o : m;            // 矢印は「食べる側 → 食べられる側」
    const ax = (a.rx ?? a.x * CS) + 16, ay = (a.ry ?? a.y * CS) + 16, bx = (b.rx ?? b.x * CS) + 16, by = (b.ry ?? b.y * CS) + 16;
    const ang = Math.atan2(by - ay, bx - ax), ex = bx - Math.cos(ang) * 12, ey = by - Math.sin(ang) * 12;
    ctx.globalAlpha = 0.9 * k; ctx.strokeStyle = FOOD_COL[l.c];
    ctx.beginPath(); ctx.moveTo(ax + Math.cos(ang) * 10, ay + Math.sin(ang) * 10); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = FOOD_COL[l.c];
    ctx.beginPath(); ctx.moveTo(ex + Math.cos(ang) * 6, ey + Math.sin(ang) * 6); ctx.lineTo(ex + Math.cos(ang + 2.5) * 7, ey + Math.sin(ang + 2.5) * 7); ctx.lineTo(ex + Math.cos(ang - 2.5) * 7, ey + Math.sin(ang - 2.5) * 7); ctx.fill();
    ctx.setLineDash([5, 4]);
  }
  ctx.restore(); ctx.globalAlpha = 1;
}
function foodRow(m) {
  const s = foodStats(m), rel = m.eatTry ? `${s.rate}%（${m.eatOk || 0}/${m.eatTry}回）` : 'まだ挑戦なし';
  const vet = m.veteran ? '<b style="color:#ffd84a">★ 歴戦個体</b>（HP・攻撃+15%・捕食力UP）' : `${Math.min(FOOD.vetNeed, m.preyN || 0)}/${FOOD.vetNeed}（格上を食べきると2倍）`;
  return `<tr><td>捕食相性</td><td><span style="color:#40ff70">●余裕${s.g}</span> <span style="color:#ffe040">●苦戦${s.y}</span> <span style="color:#ff6060">●天敵（食べられない）${s.r}</span></td></tr>
      <tr><td>捕食成功率</td><td>${rel}</td></tr><tr><td>歴戦度</td><td>${vet}</td></tr>`;
}
window.__food = { predRel: (a, b) => predRel(a, b), dietOf: (a, b) => dietOf(a, b), predate: (...a) => predate(...a), foodLinks: m => foodLinks(m), FOOD };

// =====================================================================
//  裏ストーリー：魔王の本気（3段階・総力防衛フェーズ警報）
//  P1 残り7:00 迎撃号令（卵の一斉孵化＋前線へ増援）
//  P2 残り4:00 魔力解放（魔法陣が急速チャージ→上位悪魔召喚、生存魔物1〜2体が異常個体に覚醒）
//  P3 残り1:30（または魔王の連行開始）ラストスタンド（全魔物の移動・攻撃1.35倍、魔王が数秒おきに直線衝撃波）
//  階層が深いほど、湧く魔物の段階・召喚ランク・覚醒数が上がる
// =====================================================================
const HONKI = {
  at: [420, 240, 90],                                        // 残り時間（秒）
  text: ['⚠️ 魔王が迎撃の号令を発した！', '🔥 魔王が魔力を解放！魔法陣と異常種が覚醒！', '💀 最終警報！魔王が死守命令を発動！'],
  badge: ['⚠️迎撃号令', '🔥魔力解放', '💀死守命令'],
  rage: 1.35, shockEvery: 5, shockStun: 1.0,
};
// 通路だけを辿る近さ（増援の出現位置さがし用）
function pathNear(o, R) {
  const out = [], seen = new Set([wkey(o.x, o.y)]), q = [{ x: o.x, y: o.y, d: 0 }];
  for (let i = 0; i < q.length; i++) { const c = q[i]; out.push(c); if (c.d >= R) continue;
    for (const [dx, dy] of DIRS) { const x = c.x + dx, y = c.y + dy, k = wkey(x, y); if (!seen.has(k) && walkable(x, y)) { seen.add(k); q.push({ x, y, d: c.d + 1 }); } } }
  return out;
}
function honkiLevel(U) { return Math.min(9, Math.max(1, Math.ceil((U.floor || 1) / 1))); }
function honkiTick(dt) {
  const U = G.ura; if (!U || G.phase !== 'play') return;
  const P = U.honki || 0, el = G.stageTime * (U.honkiSpeed || 1);   // honkiSpeed>1：フェーズが早く来る（イベント用）
  let next = P;
  HONKI.at.forEach((a, i) => { if (el >= U.limit - a && i + 1 > next) next = i + 1; });
  while ((U.honki || 0) < next) honkiFire(U, (U.honki || 0) + 1);
  if (U.honki >= 3) {                                        // ラストスタンド中：魔王の直線衝撃波
    U.honkiShockT = (U.honkiShockT || 0) - dt;
    if (U.honkiShockT <= 0) {
      U.honkiShockT = HONKI.shockEvery;
      const once = onceSet(), mo = G.maou;
      pathWave(mo, MAOU_SHOCK_WAVE, 'magic', cell => { for (const h of heroesOn(cell)) if (once(h) && !h.carrying) { h.stun = Math.max(h.stun, HONKI.shockStun); h.hp -= SHOCK_DMG; dmgPop(h, SHOCK_DMG, true); } });
      Sound.play('shock');
    }
  }
}
function honkiFire(U, p) {
  U.honki = p; const lv = honkiLevel(U);
  msg(HONKI.text[p - 1]); G.toast = { text: HONKI.text[p - 1], t: 2.6 };
  Sound.play('alert'); shake(4, 0.4);
  uraRenderTop();
  if (p === 1) {
    for (const e of G.eggs) e.t = 0;                         // 未孵化の卵が一斉に孵化
    const n = 2 + Math.min(6, lv);                            // 増援：前線（先頭の勇者より奥の通路）に湧き出す
    const hs = allHeroes(), front = hs.length ? hs.reduce((a, h) => h.y > a.y ? h : a, hs[0]) : G.maou;
    const cells = pathNear(front, 6).filter(c => c.d >= 2 && c.y > 1 && !same(c, G.maou));
    for (let i = 0; i < n && cells.length; i++) {
      const c = cells.splice(rnd(cells.length), 1)[0], g = ['bug', 'lizard', 'mana'][rnd(3)];
      const kind = EVO[g].tree[Math.min(9, 1 + Math.floor(lv * 0.8))];
      const m = spawnMonster(kind, c.x, c.y); if (m) { m.hunger = 100; fx({ kind: 'aura', x: c.x, y: c.y, life: 0.6, c: '#ff6060' }); }
    }
  } else if (p === 2) {
    const ri = Math.min(3, 2 + Math.floor(lv / 4));          // レッサー（B1〜B3）→ グレーター（B4〜）
    let circles = G.circles.slice(0, 3);
    if (!circles.length) { const near = pathNear(G.maou, 4).filter(c => c.d >= 2)[0]; if (near) { const c = makeCircle(near.x, near.y, 0, '（魔王の魔力解放）'); if (c) circles = [c]; } }
    for (const c of circles) { c.charge = Math.max(c.charge, CIRCLE_RANKS[ri].need); summonFromCircle(c); }
    const cand = G.monsters.filter(o => !o.dead && !o.variant), k = Math.min(cand.length, 1 + (lv >= 3 ? 1 : 0) + (Math.random() < 0.5 ? 0 : 0));
    for (let i = 0; i < k; i++) { const m = cand.splice(rnd(cand.length), 1)[0]; makeVariant(m, lv >= 8 ? 'holy' : lv >= 5 ? 'abyss' : ['aqua', 'fury', 'gold'][rnd(3)]); }
  } else if (p === 3) {
    Sound.setTense(true);
    for (let i = 0; i < 4; i++) { const P2 = uraPool2(false); dmPush(P2[rnd(P2.length)], ['#ff4a4a', '#ffd84a'][i % 2], 1, 'viewer'); }   // 赤・金の総力戦コメント（既存の弾幕から）
  }
}
// ラストスタンド中の狂暴化（移動・攻撃の時間を1.35倍の速さで進める）
const honkiRage = () => G.mode === 'ura' && G.ura && G.ura.honki >= 3 ? HONKI.rage : 1;

// =====================================================================
//  裏ストーリー専用イベント（狂乱・大狂乱・破壊神モード）
//  ・制限時間10分。最深部の魔王を捕獲して地上のお城まで連れ帰ればクリア → 特典キャラがデッキ一覧に加入
//  ・狂乱3つを全部クリアで大狂乱、大狂乱3つを全部クリアで破壊神モードが解放
// =====================================================================
const STORE_UEV = 'dungeonEcoUraEvent_v1';
const uevCleared = () => { const v = loadJSON(STORE_UEV, []); return Array.isArray(v) ? v.filter(n => typeof n === 'number') : []; };
const uevHas = no => uevCleared().includes(no);
function uevSeriesOpen(series) {
  if (debugAll()) return true;
  const i = URA_EVENT_SERIES.findIndex(s => s.id === series);
  if (i <= 0) return true;
  const prev = URA_EVENT_SERIES[i - 1].id;
  return URA_EVENTS.filter(e => e.series === prev).every(e => uevHas(e.no));
}
const UEV = { rockEvery: 7, damEvery: 22, rockDmg: 0.12, summonEvery: 25, laserEvery: 6, holyEvery: 8 };
function uevShout(n, big) { for (let i = 0; i < n; i++) dmPush(URA_EVENT_COMMENTS[rnd(URA_EVENT_COMMENTS.length)], ['#ff4040', '#ffd84a', '#ffffff'][rnd(3)], big && i === 0 ? 1 : 0, 'viewer'); }
function startUraEvent(no) {
  const ev = URA_EVENTS.find(e => e.no === no); if (!ev) return;
  startUra(titleDiff);
  const U = G.ura, tier = URA_EVENT_SERIES.findIndex(s => s.id === ev.series);   // 0:狂乱 1:大狂乱 2:破壊神
  U.uevent = { no, ev, tier, rockT: 4, damT: 12, sumT: 10, lateDone: false };
  U.ai = Math.max(U.ai, 4 + tier * 2);
  for (const g in G.levels) G.levels[g] = Math.min(9, 3 + tier * 2);
  syncSkills();
  const home = maouHome(), spots = [];
  for (let y = 2; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (isPath(x, y) && !same({ x, y }, home) && manhattan({ x, y }, ENTRANCE) > 6) spots.push({ x, y });
  spots.sort((a, b) => manhattan(a, home) - manhattan(b, home));
  const near = spots.slice(0, 60);
  const put = (kind, v, n, vet) => { for (let i = 0; i < n && near.length; i++) { const c = near.splice(rnd(Math.min(near.length, 30)), 1)[0]; const m = spawnMonster(kind, c.x, c.y); if (!m) continue; if (v) makeVariant(m, v); if (vet) { m.veteran = true; m.preyN = 6; m.maxHp = Math.round(m.maxHp * FOOD.vetMul); m.hp = m.maxHp; m.atk *= FOOD.vetMul; } } };
  // 養分MAX：通路に面した土（2マス以内）を濃い養分で覆う（全マスにすると描画が重くなるため）
  const fill = (k) => { for (let y = 2; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const t = tile(x, y); if (t.t !== 'soil' || t.src) continue; let near = false; for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (isPath(x + dx, y + dy)) { near = true; break; } if (near) t.np = Math.max(t.np, k); } };
  if (no === 1) { fill(900); G.mods.breedAll = (G.mods.breedAll || 1) * 3; put(EVO.moss.tree[4], 'fury', 8); put(EVO.bug.tree[4], 'fury', 6); }
  else if (no === 2) { for (let y = 2; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (isPath(x, y)) G.wq[y][x] = WATER_CAP; put('kappagame', 'fury', 6); put('yoroigame', 'fury', 4); put('iwayamagame', 'fury', 3); put(EVO.aqua.tree[6], 'fury', 3); }
  else if (no === 3) { for (let i = 0; i < 3 && near.length; i++) { const c = near.splice(rnd(near.length), 1)[0]; const cc = makeCircle(c.x, c.y, 999, '（魔分999）'); } put(EVO.mana.tree[7], 'fury', 2); }
  else if (no === 4) put(EVO.dragon.tree[8], 'fury', 4, true);                    // 歴戦・大狂乱カオスドラゴン4体
  else if (no === 5) { U.uevent.allVar = true; U.honkiSpeed = 2.2; put(EVO.lizard.tree[6], 'abyss', 3); put(EVO.mana.tree[6], 'fury', 3); put(EVO.bug.tree[6], 'gold', 3); }
  else if (no === 6) { fill(700); U.damT = 8; put(EVO.lizard.tree[6], 'fury', 3); }
  else if (no === 7) { U.uevent.hakai = true; put(EVO.lizard.tree[7], 'fury', 3); put(EVO.mana.tree[7], 'abyss', 2); }
  else if (no === 8) { put(EVO.lizard.tree[8], 'abyss', 3); put(EVO.mana.tree[8], 'abyss', 3); const m = G.monsters[G.monsters.length - 1]; if (m) { m.alias = '狂乱配信王ライオネル（魔界闇落ちVer）'; m.maxHp *= 2; m.hp = m.maxHp; m.atk *= 1.5; } }
  else if (no === 9) { U.uevent.hakai = true; U.uevent.allVar = true; U.honkiSpeed = 1.6; G.tacticOverride = 8; fill(800);
    for (let i = 0; i < 2 && near.length; i++) { const c = near.splice(rnd(near.length), 1)[0]; makeCircle(c.x, c.y, 600, '（終焉の魔法陣）'); }
    put(EVO.lizard.tree[9], 'holy', 2, true); put(EVO.mana.tree[9], 'abyss', 2, true); put(EVO.aqua.tree[8], 'abyss', 2); }
  banner(`${URA_EVENT_SERIES[tier].icon} 裏イベント【${URA_EVENT_SERIES[tier].name}】`, ev.title, 3.2);
  msg(`裏イベント：${ev.feature}（クリアで『${ev.unit}』を獲得！）`);
  uraRenderTop(true);
  uevShout(3, true);
}
// 毎フレーム（裏ストーリーの update から）
function uevTick(dt) {
  const U = G.ura; if (!U || G.phase !== 'play') return;
  const E = U.uevent;
  heroEvAbilities(dt);
  if (!E) return;
  const hs = allHeroes(), left = U.limit - G.stageTime;
  if (E.hakai) {                                             // 破壊神AI：落石と魔水決壊トラップ
    E.rockT -= dt;
    if (E.rockT <= 0 && hs.length) {
      E.rockT = UEV.rockEvery * (E.no === 9 ? 0.7 : 1);
      const t = hs.filter(h => h.y > 1 && !(h.fz && h.fz.rockImmune))[0] && hs.filter(h => h.y > 1 && !(h.fz && h.fz.rockImmune));
      const h = t && t[rnd(t.length)];
      if (h) {
        (G.wcells ||= []).push({ x: h.x, y: h.y, s: 'shock', t: 0, life: 0.8, ph: 0 });
        const d = Math.round(h.maxHp * UEV.rockDmg); hurtHero(h, d);
        const n = bfsNext(h, ENTRANCE); if (n && n.y > 0 && !h.carrying) { h.x = n.x; h.y = n.y; }
        h.stun = Math.max(h.stun, 0.6);
        G.pops.push({ x: (h.x + 0.5) * CS, y: h.y * CS - 4, vx: 0, vy: -90, t: 1, text: '落石！', color: '#ffb060', big: true });
        burst(h.x, h.y, ['#8a6040', '#c0a080', '#ffffff'], 10); shake(3, 0.2); Sound.play('thud');
        if (Math.random() < 0.3) dmPush(URA_EVENT_COMMENTS[4], '#ffffff', 0, 'viewer');
      }
    }
    E.damT -= dt;
    if (E.damT <= 0 && hs.length) {
      E.damT = UEV.damEvery;
      const h = hs[rnd(hs.length)];
      for (let i = 0; i < 5; i++) { const y = Math.max(1, h.y - i); if (isPath(h.x, y)) G.wq[y][h.x] = Math.min(WATER_OVER, G.wq[y][h.x] + 14); }
      splash(h.x, h.y); msg('破壊神AIの魔水決壊トラップ！');
      if (Math.random() < 0.4) dmPush(URA_EVENT_COMMENTS[3], '#ffffff', 0, 'viewer');
    }
  }
  if (E.no === 3 || E.no === 9) {                            // 魔分999の魔法陣：定期的にグレーターデーモン
    E.sumT -= dt;
    if (E.sumT <= 0) { E.sumT = UEV.summonEvery; for (const c of G.circles.slice(0, 3)) { c.charge = Math.max(c.charge, CIRCLE_RANKS[3].need); const before = G.monsters.length; summonFromCircle(c); const m = G.monsters[G.monsters.length - 1]; if (G.monsters.length > before && m && !m.variant) makeVariant(m, 'fury'); c.charge = 999; } }
  }
  if (E.no === 6 && !E.lateDone && left <= 300) {           // 残り5分：最強クラスの異常種が一斉孵化
    E.lateDone = true;
    const front = hs.length ? hs.reduce((a, h) => h.y > a.y ? h : a, hs[0]) : G.maou, cells = pathNear(front, 7).filter(c => c.d >= 3 && !same(c, G.maou));
    for (let i = 0; i < 4 && cells.length; i++) { const c = cells.splice(rnd(cells.length), 1)[0]; const m = spawnMonster(EVO[['lizard', 'mana', 'bug', 'lizard'][i]].tree[8], c.x, c.y); if (m) makeVariant(m, i % 2 ? 'abyss' : 'holy'); }
    G.toast = { text: '🥚 最強クラスの異常種が一斉孵化！', t: 2.6 }; Sound.play('alert'); shake(5, 0.4);
  }
}
// 新しく生まれた魔物もすべて異常個体（変異カーニバル・終焉）
function uevOnSpawn(m) {
  const U = G.ura; if (!U || !U.uevent || !U.uevent.allVar || m.variant || G.phase !== 'play') return;
  const v = ['fury', 'aqua', 'gold', 'abyss'][rnd(4)];
  m.variant = v; applyStats(m); m.hp = m.maxHp;
}
// 特典キャラの能力（出撃中の毎フレーム）
function heroEvAbilities(dt) {
  const hs = allHeroes(); G.sporeBlk = [];
  for (const h of hs) {
    const F = h.fz; if (!F || !h.uraEvUnit) continue;
    if (F.sporeBlock) G.sporeBlk.push(h);
    if (F.waterAura) for (const o of hs) if (o !== h && manhattan(o, h) <= F.waterAura) o.noWaterSlow = true;   // 周囲の味方にも水場歩行バフ
    if (F.carryFast) { const c = !!h.carrying; if (!!h.ueCarry !== c) { h.moveInt = c ? h.moveInt / F.carryFast : h.moveInt * F.carryFast; h.ueCarry = c; } }
    if (F.allySpd) for (const o of hs) if (!o.ueSpd) { o.ueSpd = true; o.atkInt /= F.allySpd; }
    if (F.holyWave) {                                        // 広範囲・聖なる直線波動
      h.ueHolyT = (h.ueHolyT || 2) - dt;
      if (h.ueHolyT <= 0 && monstersNear(h.x, h.y, 6).length) {
        h.ueHolyT = F.holyWave; const once = onceSet(), k = h.atk * 2.5;
        pathWave(h, waveRange(h), 'holy', cell => { for (const m of monstersOn(cell)) if (once(m)) hurtMonster(m, k, h, true); }, { sound: 'magic' });
      }
    }
    if (F.laser) {                                           // 通路を貫通する極太直線レーザー
      h.ueLaserT = (h.ueLaserT || 2) - dt;
      if (h.ueLaserT <= 0) {
        for (const [dx, dy] of DIRS) {
          const line = []; for (let i = 1; i <= 14; i++) { const x = h.x + dx * i, y = h.y + dy * i; if (!walkable(x, y)) break; line.push({ x, y }); }
          if (!line.some(c => monstersOn(c).length)) continue;
          h.ueLaserT = F.laser; const once = onceSet(), k = h.atk * 3;
          pathWave(null, 0, 'beam', cell => { for (const m of monstersOn(cell)) if (once(m)) hurtMonster(m, k, h, true); }, { cells: line.map((c, i) => ({ ...c, d: i + 1 })), step: 0.06, sound: 'laser' });
          break;
        }
        if (h.ueLaserT <= 0) h.ueLaserT = 1;
      }
    }
    if (F.rebirth) {                                         // 一定時間ごとに全味方を完全蘇生・全回復
      h.ueRebirthT = (h.ueRebirthT === undefined ? F.rebirth : h.ueRebirthT) - dt;
      if (h.ueRebirthT <= 0) { h.ueRebirthT = F.rebirth; uevRebirth(h); }
    }
  }
}
function uevRebirth(src) {
  let n = 0;
  for (const r of G.ura.fallen || []) {
    const d = r.h, p = r.p; if (d.hp > 0) continue;
    d.hp = d.maxHp; d.st = { burn: 0, sleep: 0, slow: 0, curse: 0 }; d.stun = 0; d.cast = null; d.carrying = false; d.fleeing = false; d.moveT = 0.5; d.atkT = 0.8;
    if (!G.parties.includes(p)) { p.members = []; p.retreating = false; G.parties.push(p); }
    p.fallen = (p.fallen || []).filter(o => o !== d); if (!p.members.includes(d)) p.members.push(d); n++;
    fx({ kind: 'heal', x: d.x, y: d.y, life: 1.0 });
  }
  G.ura.fallen = [];
  for (const h of allHeroes()) h.hp = h.maxHp;
  burst(src.x, src.y, ['#ffffff', '#ffe080', '#80ffb0'], 16); Sound.play('evolve');
  popAt({ text: n ? `完全蘇生 ${n}人！` : '全回復！', x: src.x * CS + CS / 2, y: src.y * CS - 10, t: 1.4, color: '#a0ffb0', big: true });
}
// 特典キャラの攻撃補正（heroDmgMul から）
function uevDmgMul(h, m) {
  const F = h.fz; if (!F || !h.uraEvUnit) return 1;
  let k = F.dmgAll || 1;
  if (F.demonSlayer && MONSTERS[m.kind].group === 'mana') k *= F.demonSlayer;
  if (F.variantSlayer && m.variant) k *= F.variantSlayer;
  if (F.timeStop && Math.random() < F.timeStop && !m.dead) { m.piyo = Math.max(m.piyo || 0, 2); popAt({ text: '時間停止！', x: m.x * CS + CS / 2, y: m.y * CS - 2, t: 0.8, color: '#a0e0ff' }); }
  return k;
}
const heroFireMul = h => h && h.fz && h.fz.fireRes ? h.fz.fireRes : 1;
const statusImmune = (h, kind) => !!(h && h.fz && h.fz.statusImmune && h.fz.statusImmune.includes(kind));
// クリア・失敗
function uevFinish(win) {
  const U = G.ura, E = U.uevent, ev = E.ev;
  let first = false;
  if (win) { const c = uevCleared(); if (!c.includes(ev.no)) { c.push(ev.no); saveJSON(STORE_UEV, c); first = true; } }
  G.evResult = { win, first, ev, uev: true };
  G.phase = 'eventResult';
  Sound.stopBgm(); Sound.play(win ? 'fanfare' : 'lose');
  const lines = win ? URA_EVENT_COMMENTS.filter(t => /連行成功|888|鳥肌/.test(t) || (ev.no === 9 && /制覇/.test(t))) : URA_EVENT_COMMENTS.filter(t => /阿鼻叫喚|死闘/.test(t));
  for (const t of lines) dmPush(t, win ? '#ffd84a' : '#ffffff', 1, 'viewer');
  if (typeof uraRingClose === 'function') uraRingClose();
  showOverlay();
}
function uevResultHTML() {
  const R = G.evResult, ev = R.ev, id = uraEvId(ev.no);
  return `<div class="evres">
    <h2>${R.win ? '👑 裏イベント クリア！' : '💀 裏イベント 失敗…'}</h2>
    <p class="center"><b>${ev.title}</b></p>
    ${R.win ? `<div class="evunit">${iconHTML('hero_' + id + '_0', 72)}<div><h3>${R.first ? '特典キャラ獲得！' : '獲得済み'}『${ev.unit}』</h3><p>コスト${ev.cost}G / 役割：${ev.role}</p>
      <p class="small">${R.first ? '出撃デッキ編成の一覧に追加されました！' : 'すでにデッキ一覧に入っています。'}</p></div></div>` : `<p class="center">10分以内に魔王を地上のお城まで連れ帰るとクリア。特典：『${ev.unit}』（コスト${ev.cost}G）</p>`}
    <div class="menu"><button data-act="evretry">${R.win ? 'もう一度挑戦' : 'リトライ'}</button><button data-act="title">タイトルに戻る</button></div></div>`;
}
window.__uev = { start: no => startUraEvent(no), finish: w => uevFinish(w), cleared: () => uevCleared(), has: n => uevHas(n) };

// =====================================================================
//  新モンスターの誕生・能力／特殊変異（怪異・凶禍・堕天・退化）／禁断合体／勇者の新ジョブ
// =====================================================================
// 特殊変異を異常種の表（VARIANT）にも登録（名前・タグ・図鑑の記録に使う）
for (const k of SPECIAL_KEYS) VARIANT[k] = { name: SPECIAL[k].name, tag: SPECIAL[k].tag, rate: SPECIAL[k].rate, special: true, text: SPECIAL[k].text };
// ----- 亜種の誕生：掘った土の種類と系統Lvで、ときどき亜種に置きかわる -----
function sideSpecies(kind, info) {
  const lvOk = id => { const n = SIDE_SPAWN[id].need; return G.levels[n[0]] >= n[1]; };
  if (!info.wet && info.mana > 0 && info.mp > info.np) {
    if (info.mp >= 250 && info.mp < HONKE.mana.dragon && lvOk('elemental') && Math.random() < 0.3) return 'elemental';   // 本家仕様：エレメント・リリス・ドラゴンは魔分の濃さで決まる
  }
  if (info.wet && MONSTERS[kind] && MONSTERS[kind].group === 'aqua') {
    if (lvOk('hydra') && Math.random() < 0.15) return 'hydra';
    if (info.mana > 0 && lvOk('ankou') && Math.random() < 0.2) return 'ankou';
    if (lvOk('oosansho') && Math.random() < 0.2) return 'oosansho';
  }
  return kind;
}
// ----- 毎秒の生態系処理（クラウドの誕生・禁断合体・災厄の効果・勇者ジョブの存在） -----
const SP = { t: 0, fuseT: 0 };
function specialTick(dt) {
  if (!G || (G.phase !== 'play' && G.phase !== 'prep')) return;
  SP.t -= dt; SP.fuseT -= dt;
  const hs = allHeroes();
  G.alchemy = hs.some(h => h.type === 'alchemist');            // アルケミストがいる間は変異・繁殖が鈍る
  G.exorcists = hs.filter(h => h.type === 'exorcist');
  if (SP.t <= 0) {
    SP.t = 1;
    // クラウド：水蒸気が昇華して誕生
    if (G.levels.aqua >= SIDE_SPAWN.cloud.need[1] && G.steam && G.steam.size && G.monsters.filter(m => m.kind === 'cloud' && !m.dead).length < 3 && Math.random() < 0.12) {
      const ks = [...G.steam.keys()], k = ks[rnd(ks.length)], x = k % W, y = (k / W) | 0;
      if (isPath(x, y) && y > 0 && roomFor('cloud')) { const m = spawnMonster('cloud', x, y); if (m) { fx({ kind: 'aura', x, y, life: 0.8, c: '#e0f0ff' }); msg('水蒸気が昇華して雷雲「クラウド」が生まれた！'); dexUnlock('cloud'); } }
    }
    // 災厄の効果
    for (const m of G.monsters) {
      if (m.dead) continue;
      const S = MONSTERS[m.kind];
      if (S.manaKeep) for (let i = 0; i < 6; i++) { const x = m.x - 4 + rnd(9), y = m.y - 4 + rnd(9); if (inB(x, y) && tile(x, y).t === 'soil' && !tile(x, y).src) tile(x, y).mp = Math.max(tile(x, y).mp, 900); }   // 魔分濃度を最大級に
      if (S.gen) for (const t of soilAround(m.x, m.y, false)) if (!t.src) { t.np = Math.min(999, (t.np || 0) + 25); t.mp = Math.min(999, (t.mp || 0) + 15); }   // 始原のスライム：養分・魔分を生み出す
      if (S.storm) {                                          // 天災：豪雨と落雷
        if (G.weather !== 'rain' && G.weather !== 'storm') setWeather('rain');
        m.boltT = (m.boltT || 3) - 1;
        if (m.boltT <= 0 && hs.length) { m.boltT = 6; const h = hs[rnd(hs.length)]; (G.wcells ||= []).push({ x: h.x, y: h.y, s: 'thunder', t: 0, life: 0.7, ph: 0 }); hurtHero(h, m.atk * 0.8); Sound.play('thud'); }
      }
    }
  }
  if (SP.fuseT <= 0) { SP.fuseT = 2; tryForbiddenFusion(); }
}
const worldElemBuff = () => G.monsters.some(m => !m.dead && MONSTERS[m.kind].manaKeep) ? 1.3 : 1;
const aquaBoom = () => G.monsters.some(m => !m.dead && MONSTERS[m.kind].storm) || e5StormOn() ? 2 : 1;
// ----- 特殊変異の発生判定（rollVariant から。確率の低いものから順に） -----
function rollSpecial(m, ctx) {
  if (typeof uraEcoStage === 'function' && uraEcoStage() < 3) return null;   // 裏ストーリー：特殊変異は残り3分から
  if (m.variant || !MONSTERS[m.kind].group || MONSTERS[m.kind].forbidden) return null;
  const damp = (G.alchemy ? 0.5 : 1) * (G.hunt ? HUNT_RATE : 1);
  const near = monstersNear(m.x, m.y, 2).filter(o => o !== m && !o.dead);
  const groups = new Set(near.map(o => MONSTERS[o.kind].group));
  const t = inB(m.x, m.y) ? tile(m.x, m.y) : null;
  const pts = Math.max(ctx.pts || 0, t ? Math.max(t.np || 0, t.mp || 0) : 0);
  const fight = allHeroes().some(h => manhattan(h, m) <= 3);
  const c = [];
  if (pts >= VARIANT_CONC) c.push(['daten', 1 * e5DatenMul()]);
  else if (G.weather === 'heat' || G.weather === 'rain') c.push(['daten', 0.4]);
  if (G.weather === 'storm') c.push(['kyoka', 1.2 * e5KyokaMul()]);   // 第五編・紅蓮の血月は3倍
  else if (fight && (ctx.mp || 0) > (ctx.np || 0) + 200) c.push(['kyoka', 1]);
  else if (fight && G.stats && G.stats.killed > 0 && Math.random() < 0.3) c.push(['kyoka', 0.6]);
  if (near.filter(o => manhattan(o, m) <= 1).length >= 5 || groups.size >= 3) c.push(['kaii', groups.size >= 3 ? 1 : 0.5]);
  for (const [v, k] of c) if (Math.random() < SPECIAL[v].rate * k * damp * wxMul('variant') * (ctx.evolve || ctx.pts ? 1 : 0.5)) { makeVariant(m, v); return v; }
  return null;
}
// 変異種が進化する時：通常種に戻る（ごくまれに1段階下がった退化種）
function variantEvolve(m, prevKind, prevV, poke) {
  if (!prevV || m.initMutant) return;
  if (prevV === 'taika' || poke) { m.variant = null; return; }   // つついて進化させた個体は必ず通常種
  if (SPECIAL[prevV]) return;
  m.variant = null;
  const g = MONSTERS[prevKind].group, t = evoTier(prevKind);
  if (t < 0 || !EVO[g]) return;
  const p = m.hunger < 25 || (m.hp < m.maxHp * 0.4) ? 0.25 : 0.06;
  if (Math.random() < p) {
    m.kind = EVO[g].tree[Math.max(0, t - 1)];
    makeVariant(m, 'taika');
    msg(`変異種が進化に失敗し、退化種「${variantName(m)}」になった！（繁殖力2倍・倒れると養分と魔分を2倍まき散らす）`);
  }
}
// ----- 戦闘：特殊種・新モンスターの攻撃補正と追加効果 -----
function specialHitMul(m) {
  let k = worldElemBuff();
  const S = MONSTERS[m.kind];
  if (m.variant === 'kyoka') k *= 1.15;                       // 防御貫通
  if (S.crit && Math.random() < S.crit) { k *= S.critMul; m.critNow = true; } else m.critNow = false;
  if (m.dispel > 0) return k;
  if (monstersNear(m.x, m.y, 2, o => o.variant === 'daten' && o !== m && !(o.dispel > 0)).length) k *= 1.25;   // 堕天種のオーラ
  return k;
}
function afterMonsterHit(m, targets, dmg) {
  const S = MONSTERS[m.kind];
  if (S.drain) forbiddenDrain(m, dmg * targets.length);       // 夜の女帝ノクス：吸血
  if (S.glutton) { m.hunger = 100; m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.04); }   // 蟲皇：食べるたびに満腹・回復
  G.statusSrc = m;
  for (const t of targets) {
    if (!t || t.decoy || t.hp <= 0) continue;
    if (m.critNow) G.pops.push({ x: (t.x + 0.5) * CS, y: t.y * CS - 8, vx: 0, vy: -70, t: 0.8, text: 'クリティカル！', color: '#ffe040' });
    if (S.slowHit) giveStatus(t, 'slow', SLOW_TIME);
    if (S.poison) giveStatus(t, 'burn', BURN_TIME * 0.6);
    if (S.charm && Math.random() < S.charm) confuseHero(t);   // リリス：魅了して同士討ち
    if (S.bind && Math.random() < S.bind && !statusImmune(t, 'sleep') && t.type !== 'inquisitor') { t.stun = Math.max(t.stun, 1); setBubble(t, 'q', 1); }   // 足止め
    if (m.variant === 'kaii' && Math.random() < 0.3) { const k = ['sleep', 'slow', 'curse'][rnd(3)]; if (k === 'sleep' && Math.random() < 0.5) confuseHero(t); else giveStatus(t, k, k === 'sleep' ? SLEEP_TIME * 0.6 : SLOW_TIME); }
    if (S.thunder) (G.wcells ||= []).push({ x: t.x, y: t.y, s: 'thunder', t: 0, life: 0.5, ph: 0 });
  }
  if (S.multiBite && targets.length) for (let i = 1; i < S.multiBite; i++) delay(0.15 * i, () => { for (const t of targets) if (t && t.hp > 0 && !t.decoy && manhattan(t, m) <= (S.range || 1)) hurtHero(t, dmg * 0.6); });   // ヒドラ：連続噛みつき
  if (S.manaGain) m.hunger = Math.min(100, m.hunger + S.manaGain);   // 魔分を効率よく吸収
  G.statusSrc = null;
}
// ----- 毎フレームの個体処理（monsterAct から） -----
function specialMonTick(m, dt) {
  const S = MONSTERS[m.kind];
  if (m.dispel > 0) m.dispel -= dt;
  if (G.exorcists && G.exorcists.length && G.exorcists.some(h => manhattan(h, m) <= 3)) { m.dispel = 0.6; m.buffed = 0; }   // エクソシスト：オーラ・バフを打ち消す
  if (S.regen && m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * S.regen * dt);
  if (m.variant === 'kaii' && m.cds) for (const k in m.cds) if (m.cds[k] > 0) m.cds[k] -= dt * 0.6;   // スキル発動率アップ
  if (S.lure) {                                               // アンコウ：提灯で勇者をおびき寄せる
    m.lureT = (m.lureT || 2) - dt;
    if (m.lureT <= 0) {
      m.lureT = 4;
      const h = allHeroes().find(o => !o.carrying && manhattan(o, m) <= S.lure && manhattan(o, m) > 1 && o.type !== 'inquisitor');
      if (h) { const n = bfsNext(h, m); if (n && !same(n, m)) { h.x = n.x; h.y = n.y; setBubble(h, 'ex', 0.8); fx({ kind: 'aura', x: m.x, y: m.y, life: 0.5, c: '#ffe080' }); } }
    }
  }
  if (m.variant === 'daten' && !(m.dispel > 0)) {             // 堕天種：近くの勇者に呪い
    m.datenT = (m.datenT || 3) - dt;
    if (m.datenT <= 0) { m.datenT = 3; G.statusSrc = m; for (const h of allHeroes()) if (manhattan(h, m) <= 2) giveStatus(h, 'curse', 3); G.statusSrc = null; }
  }
  if (S.doomAura) {                                           // 終焉の魔王：全体攻撃オーラ
    m.doomT = (m.doomT || 3) - dt;
    if (m.doomT <= 0) { m.doomT = 3; const once = onceSet(); pathWave(m, S.doomAura, 'dark', cell => { for (const h of heroesOn(cell)) if (once(h)) hurtHero(h, m.atk * 0.9); }); }
  }
  if (S.hellRow) {                                            // 冥府の黒竜王：獄炎の横薙ぎ（左右だけ）
    m.hellT = (m.hellT || 4) - dt;
    if (m.hellT <= 0) { m.hellT = 4; const once = onceSet();
      for (const dx of [-1, 1]) { const cells = lineCells(m, dx, 0, S.hellRow); lineWave(cells, 'fire', cell => { for (const h of heroesOn(cell)) if (once(h)) { hurtHero(h, m.atk * 1.2); giveStatus(h, 'burn', BURN_TIME); } }); }
      shake(4, 0.3); Sound.play('roar'); }
  }
  if (S.raiseDead) {                                          // 骸骨皇帝：不死の軍勢
    m.raiseT = (m.raiseT || S.raiseDead) - dt;
    if (m.raiseT <= 0) { m.raiseT = S.raiseDead; const c = pathNeighbors(m.x, m.y).filter(n => n.y > 0)[rnd(4)] || m;
      if (roomFor('skel')) { const k = spawnMonster('skel', c.x, c.y); if (k) { k.hunger = 100; burst(c.x, c.y, ['#ffe060', '#f4f4f0'], 10); } } }
  }
  if (S.chaos) {                                              // 混沌のキメラ：ランダムスキルで複数の状態異常
    m.chaosT = (m.chaosT || 4) - dt;
    if (m.chaosT <= 0) {
      m.chaosT = 4; G.statusSrc = m;
      for (const h of allHeroes()) if (manhattan(h, m) <= S.chaos) { const ks = ['sleep', 'slow', 'curse', 'burn']; for (let i = 0; i < 2; i++) giveStatus(h, ks[rnd(4)], 3); if (Math.random() < 0.3) confuseHero(h); }
      G.statusSrc = null;
      fx({ kind: 'aura', x: m.x, y: m.y, life: 0.6, c: '#c060ff' }); Sound.play('magic');
    }
  }
}
function forbiddenDrain(m, dmg) {
  const heal = dmg * MONSTERS[m.kind].drain;
  for (const o of G.monsters) if (!o.dead && manhattan(o, m) <= 2) o.hp = Math.min(o.maxHp, o.hp + heal);
  if (FXS.on && Math.random() < 0.5) fx({ kind: 'heart', x: m.x, y: m.y, life: 0.5 });
}
// 大地母神ガイアのいるマスは勇者が通れない
const mountainAt = (x, y) => G.monsters.some(o => !o.dead && o.x === x && o.y === y && MONSTERS[o.kind].mountain);
// ----- 死んだ時（onMonsterDeath から） -----
function specialDeath(m, r) {
  const S = MONSTERS[m.kind];
  if (r === 'eaten' || r === 'fused' || r === 'culled' || r === 'egg') return;
  if (m.variant === 'taika') { releaseMana(m.x, m.y, 10); for (const t of soilAround(m.x, m.y, false)) if (!t.src) t.np = Math.min(999, (t.np || 0) + 150); }   // 退化種：2倍まき散らす
  if (S.split && (m.splitGen || 0) < 4 && G.phase === 'play') {   // 始原のスライム：分裂し続ける
    for (let i = 0; i < 2; i++) {
      const c = pathNeighbors(m.x, m.y).filter(n => n.y > 0)[i] || m;
      const k = spawnMonster(m.kind, c.x, c.y); if (!k) continue;
      k.splitGen = (m.splitGen || 0) + 1; k.maxHp = Math.max(10, Math.round(m.maxHp * 0.5)); k.hp = k.maxHp;
    }
    msg('始原のスライムが分裂した！');
  }
}
// ----- 禁断合体 -----
function tryForbiddenFusion() {
  if (typeof uraEcoStage === 'function' && uraEcoStage() < 3) return;
  const sp = G.monsters.filter(m => !m.dead && (m.variant && SPECIAL[m.variant] || m.kind === 'elemental' || m.kind === 'element'));
  if (!sp.length) return;
  for (const a of sp) {
    if (a.dead) continue;
    for (const r of FUSION_RECIPES) {
      if (!r.a(a)) continue;
      const b = G.monsters.find(o => o !== a && !o.dead && !o.fusing && !MONSTERS[o.kind].forbidden && manhattan(o, a) <= 1 && r.b(o));   // 相手は特殊種でなくてもよい（系統で決まる合体）
      if (!b) continue;
      let rich = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = a.x + dx, y = a.y + dy; if (inB(x, y) && tile(x, y).t === 'soil') rich = Math.max(rich, tile(x, y).np || 0, tile(x, y).mp || 0); }
      if (rich < FUSION_NEED_PTS || Math.random() > FUSION_CHANCE * e5FusionMul()) continue;
      doForbiddenFusion(a, b, r);
      return;
    }
  }
}
function doForbiddenFusion(a, b, r) {
  a.dead = true; a.deathReason = 'fused'; b.dead = true; b.deathReason = 'fused';
  const m = spawnMonster(r.id, a.x, a.y); if (!m) return;
  m.variant = null; applyStats(m); m.hp = m.maxHp; m.hunger = 100;
  dexUnlock(r.id);
  const nm = MONSTERS[r.id].name;
  G.flashT = 0.35;                                            // カットイン：短いフラッシュ
  banner('禁断の合体発生！', `${nm}が降臨した！`, 2.4);
  msg(`禁断の合体発生！${nm}が降臨した！（${r.text}）`);
  G.toast = { text: `⚡ 禁断の合体発生！ ${nm}が降臨した！`, t: 2.8 };
  burst(m.x, m.y, ['#ff40ff', '#ffe060', '#ffffff', '#40e0ff', '#000000'], 30, true); shake(8, 0.6); hitstop(0.15);
  Sound.play('gogogo'); setTimeout(() => Sound.play('kakin'), 950);   // ゴゴゴゴ…カキーン！
  fusionComments(5);                                          // 合体コメント（全40件から）
  pipEvent('fusion', m.x, m.y, `禁断合体：${nm}`, m); dmMood('hype', 4);
  emonScene('ultimate', 5, 1);
}
// ----- 勇者の新ジョブ -----
function jobDmgMul(h, m) {
  if (!h || !h.type) return 1;
  const S = MONSTERS[m.kind];
  if (h.type === 'exorcist' && (S.group === 'mana' || m.variant === 'daten' || m.variant === 'kyoka')) return 2;
  if (h.type === 'dragoon' && S.fly) return 3;
  return 1;
}
// 浮遊する魔物（クラウド）は近接攻撃を受けにくい（ドラグーンは必中）
const flyDodge = (h, m) => MONSTERS[m.kind].fly && h && h.role === 'melee' && h.type !== 'dragoon' && Math.random() < 0.5;
function jobTick(h, dt) {
  if (h.type === 'alchemist') {                                // 濃い土を薬に変えて吸い取る
    h.alcT = (h.alcT || 1.5) - dt;
    if (h.alcT <= 0 && h.mp >= mpCost(h, 'potion')) {   // 薬づくり：MPが足りない時は使えない
      h.alcT = 3; let got = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = h.x + dx, y = h.y + dy; if (!inB(x, y)) continue; const t = tile(x, y); if (t.t !== 'soil' || t.src) continue; if (t.np > 100) { got += t.np * 0.5; t.np = Math.round(t.np * 0.5); } if (t.mp > 100) { got += t.mp * 0.5; t.mp = Math.round(t.mp * 0.5); } }
      if (got > 0) { mpUse(h, mpCost(h, 'potion')); for (const o of h.party.members) if (o.hp > 0 && manhattan(o, h) <= 3) o.hp = Math.min(o.maxHp, o.hp + 5 + got * 0.004); fx({ kind: 'heal', x: h.x, y: h.y, life: 0.6 }); }
    }
  }
  if (h.type === 'tamer') {                                    // 弱い魔物・退化種を魅了して使役
    h.tameT = (h.tameT || 3) - dt;
    if (h.tameT <= 0 && h.mp >= mpCost(h, 'tame')) {   // 魅了：MPが足りない時は使えない
      h.tameT = 6;
      const c = monstersNear(h.x, h.y, 2).find(m => !m.tamed && !MONSTERS[m.kind].forbidden && ((MONSTERS[m.kind].lvl || 1) <= 3 || m.variant === 'taika'));
      if (c) mpUse(h, mpCost(h, 'tame'));
      if (c && Math.random() < 0.35) { c.tamed = 10; c.cast = null; G.pops.push({ x: (c.x + 0.5) * CS, y: c.y * CS - 4, vx: 0, vy: -60, t: 1, text: '魅了！', color: '#ff90d0' }); Sound.play('harp'); }
    }
  }
}
// 使役された魔物：10秒間、隣の魔物を攻撃する
function tamedAct(m, dt) {
  m.tamed -= dt; m.engaged = false;
  m.atkT -= dt;
  if (m.atkT > 0) return;
  const t = monstersNear(m.x, m.y, 1, o => o !== m && !o.tamed)[0];
  m.atkT = MONSTERS[m.kind].atkInt || 1;
  if (t) { t.hp -= m.atk; dmgPop(t, m.atk, false); fx({ kind: 'hit', x: t.x, y: t.y, life: 0.2, c: '#ff90d0' }); if (t.hp <= 0) { t.dead = true; t.deathReason = 'killed'; } }
}
// 異端審問官：状態異常を無効化し、付与してきた魔物に反撃
function inquisitorBlock(h, kind) {
  if (!h || h.type !== 'inquisitor') return false;
  const src = G.statusSrc;
  if (src && !src.dead && !src.tamed) { const d = h.atk * 2; src.hp -= d; dmgPop(src, d, false); fx({ kind: 'hit', x: src.x, y: src.y, life: 0.25, c: '#ffffff' }); if (src.hp <= 0) { src.dead = true; src.deathReason = 'killed'; } G.pops.push({ x: (h.x + 0.5) * CS, y: h.y * CS - 6, vx: 0, vy: -60, t: 0.8, text: '審問カウンター！', color: '#ffe0e0' }); }
  return true;
}
// 特殊種・新魔物が増えると、勇者パーティーに対策ジョブが加わる
function counterJob() {
  if (!G || G.mode === 'ura' || (G.mode === 'story' && ED().stream)) return null;
  const ms = G.monsters.filter(m => !m.dead), c = [];
  if (ms.some(m => m.variant === 'kaii' || MONSTERS[m.kind].chaos)) c.push('inquisitor');
  if (ms.some(m => m.kind === 'lilith' || m.kind === 'elemental' || m.variant === 'daten' || m.variant === 'kyoka' || MONSTERS[m.kind].doomAura)) c.push('exorcist');
  if (ms.some(m => MONSTERS[m.kind].fly)) c.push('dragoon');
  if (ms.some(m => m.variant === 'taika') || ms.filter(m => (MONSTERS[m.kind].lvl || 1) <= 2).length >= 25) c.push('tamer');
  if (ms.filter(m => m.variant).length >= 3 || ms.some(m => MONSTERS[m.kind].gen || MONSTERS[m.kind].manaKeep)) c.push('alchemist');
  if (G.mode === 'endless' && G.wave >= 8 && !c.length && Math.random() < 0.2) c.push(NEW_JOBS[rnd(NEW_JOBS.length)]);
  return c.length && Math.random() < 0.45 ? c[rnd(c.length)] : null;
}
// ----- 図鑑：特殊変異の発見数（総合図鑑用） -----
function specialSlots() {
  const out = [];
  for (const g in EVO) EVO[g].tree.forEach((id, i) => { for (const k of ['kaii', 'kyoka', 'daten']) out.push([id, k]); if (i <= 8) out.push([id, 'taika']); });
  for (const id in SIDE_SPAWN) for (const k of ['kaii', 'kyoka', 'daten']) out.push([id, k]);
  return out;
}
window.__sp = { SPECIAL, FUSION_RECIPES, rollSpecial: (m, c) => rollSpecial(m, c || {}), doFusion: (a, b, i) => doForbiddenFusion(a, b, FUSION_RECIPES[i]), sideSpecies: (k, i) => sideSpecies(k, i), specialSlots: () => specialSlots() };

// =====================================================================
//  視聴者（見物衆）コメント弾幕：場面別の辞書 × 語尾の組み合わせ（1,000種類以上）
//  ・同じコメントは1ステージ（1ウェーブ・1階層）につき最大2回まで（DM.used でステージ開始時にリセット）
//  ・提供されたコメントはそのまま流し、ときどき語尾・リアクション付きの派生を混ぜる
// =====================================================================
const EMON_SCENES = {
  normal: EMON_COMMENTS_PART1.normal, mutation: EMON_COMMENTS_PART1.mutation, ultimate: EMON_COMMENTS_PART1.ultimate,
  pinch: EMON_COMMENTS_PART2.pinch, victory: EMON_COMMENTS_PART2.victory, gameover: EMON_COMMENTS_PART2.gameover, special: EMON_COMMENTS_PART2.special,
};
// 場面ごとの語尾・リアクション（ネタ弾幕・スパチャには付けない）
const EMON_TAILS = {
  normal: ['ｗ', '（確信）', 'それな'], mutation: ['！！', 'ｗｗｗ', 'マジかよ'], ultimate: ['！！', 'ｗｗｗ', 'うおお'],
  pinch: ['！？', 'ｗｗ', 'マジで'], victory: ['！！', 'ｗｗｗ', 'さすが'], gameover: ['ｗｗｗ', '…', 'ドンマイ'], special: [],
};
const EMON_END = /[ｗ草！？!?8…）)」』ー～〜wW]$/;
function emonBuild() {
  const out = {};
  for (const sc in EMON_SCENES) {
    const base = EMON_SCENES[sc], gen = [];
    for (const t of base) for (const tail of EMON_TAILS[sc]) {
      if (t.length > 22 || t.startsWith('¥')) continue;
      const word = /^[ぁ-んァ-ヶ一-龠]/.test(tail) && tail.length >= 2;   // 「マジかよ」などは前に空白
      if (!word && EMON_END.test(t)) continue;                             // 「ｗ」「！」で終わる文に記号は重ねない
      gen.push(word ? `${t}　${tail}` : t + tail);
    }
    out[sc] = { base, gen: [...new Set(gen)].filter(s => !base.includes(s)) };
  }
  return out;
}
const EMON_DICT = emonBuild();
const EMON_TOTAL = new Set(Object.values(EMON_DICT).flatMap(d => d.base.concat(d.gen))).size;   // 実際の種類数（1,000以上）
// パート1とパート2を統合
const ALL_EMON_COMMENTS = {
  ...EMON_COMMENTS_PART1,
  ...EMON_COMMENTS_PART2
};

class EmonCommentManager {
  constructor() {
    // ステージごとの出現回数カウント（キー：コメント文字列、値：出現回数）
    this.stageCountMap = new Map();
    this.maxRepeatsPerStage = 2; // 1ステージ最大2回まで
  }

  // ステージ開始時に必ず呼び出してリセットする
  resetForNewStage() {
    this.stageCountMap.clear();
  }

  // シチュエーションに応じたコメントを1つ抽選して返す（重複上限チェック付き）
  getComment(category = 'normal') {
    // 15%の確率でレア弾幕・スパチャ枠（special）を混ぜる
    const targetCategory = (Math.random() < 0.15 && ALL_EMON_COMMENTS.special)
      ? 'special'
      : category;

    const pool = ALL_EMON_COMMENTS[targetCategory] || ALL_EMON_COMMENTS.normal;

    // まだこのステージで2回未満しか出ていないコメントだけを抽出
    const availableComments = pool.filter(comment => {
      const count = this.stageCountMap.get(comment) || 0;
      return count < this.maxRepeatsPerStage;
    });

    // 万が一そのカテゴリのコメントがすべて上限に達した場合はnullを返す（同じコメントを3回出さない）
    if (availableComments.length === 0) {
      return null;
    }

    // ランダムに1つ選択
    const selected = availableComments[Math.floor(Math.random() * availableComments.length)];

    // カウントを+1して記録
    const currentCount = this.stageCountMap.get(selected) || 0;
    this.stageCountMap.set(selected, currentCount + 1);

    return selected;
  }
}
// ---- ここまで提供コード（そのまま）。以下はゲームとの連携 ----
const EMON = new EmonCommentManager();
DM.used = EMON.stageCountMap;                                  // 既存の見物衆コメント・王国軍の弾幕も同じカウントで1ステージ最大2回
function emonResetStage() { EMON.resetForNewStage(); if (G) G.emonOpen = 1.2; }
// 語尾つきの派生（1,000種類以上にするための組み合わせ）：同じカウント表で2回まで
function emonVariant(sc) {
  const D = EMON_DICT[sc]; if (!D || !D.gen.length) return null;
  for (let i = 0; i < 12; i++) {
    const t = D.gen[rnd(D.gen.length)], c = EMON.stageCountMap.get(t) || 0;
    if (c < EMON.maxRepeatsPerStage) { EMON.stageCountMap.set(t, c + 1); return t; }
  }
  return null;
}
const SUPA_COL = { '赤': '#ff4a4a', '黄': '#ffe040', '緑': '#70ff80', '青': '#60c8ff' };
function emonScene(sc, n = 1, hot = 0) {
  if (!DM.on || !G) return;
  if ((sc === 'ultimate' || sc === 'pinch') && n >= 2 && !(G.dmHype > 0)) { G.dmHype = 4; G.dmHypeSc = sc; }   // 盛り上がる場面：4秒間は弾幕の嵐
  for (let i = 0; i < n; i++) {
    const t = (Math.random() < 0.3 && emonVariant(sc)) || EMON.getComment(sc); if (!t) return;   // 7割は提供データ（getComment）、3割は語尾つきの派生
    let col = DM_COLORS.viewer, big = 0;
    const sp = t.match(/（(赤|黄|緑|青)スパ）/);
    if (sp) { col = SUPA_COL[sp[1]]; big = sp[1] === '赤' ? 1 : 0; }
    else { const r = Math.random(); if (r < 0.06 + hot * 0.1) col = '#ff4a4a'; else if (r < 0.12 + hot * 0.15) col = '#ffe040'; if (Math.random() < 0.03 + hot * 0.1) big = 1; }   // ごくまれに赤・黄・ビッグサイズ
    dmPush(t, col, big, 'viewer', !!big, true);                 // getComment で数えたので dmPush では数えない
  }
}
// 既存の場面（viewer のカテゴリ）→ 見物衆コメントの場面
const VIEWER_SCENE = {
  prep: 'normal', idle: 'normal', idleWater: 'normal',
  birth: 'mutation', evolve: 'mutation', fusion: 'mutation', dragon: 'mutation', egg: 'mutation', pupa: 'mutation', emerge: 'mutation', demon: 'mutation', conc: 'mutation',
  kraken: 'mutation', split: 'mutation', mutant: 'mutation', ss: 'mutation', lotus: 'mutation', circle: 'mutation', steam: 'mutation',
  sss: 'ultimate', combo: 'ultimate',
  enter: 'pinch', bossEnter: 'pinch', carry: 'pinch', help: 'pinch', rescue: 'pinch', rally: 'pinch', escape: 'pinch', gaba: 'pinch',
  kill: 'victory', praise: 'victory', clear: 'victory', retreat: 'victory', crush: 'victory', drown: 'victory', freed: 'victory',
  lose: 'gameover',
};
function emonFromViewer(cat, n) {
  const sc = VIEWER_SCENE[cat]; if (!sc) return;
  const k = sc === 'victory' && cat === 'clear' ? 4 : sc === 'gameover' ? 4 : 1;
  if (Math.random() < 0.6) emonScene(sc, Math.min(4, Math.max(1, Math.round(n * 0.5))) * (k > 1 ? 2 : 1), sc === 'ultimate' ? 1 : 0);
}
// 定常の流れ：開幕のあいさつ、平常時の雑談、ごくまれなスパチャ・ネタ弾幕
function emonAmbient(dt) {
  if (!DM.on || !G || !(G.phase === 'play' || G.phase === 'prep')) return;
  if (G.emonOpen > 0) { G.emonOpen -= dt; if (G.emonOpen <= 0) emonScene('normal', 3); }
  G.emonT = (G.emonT === undefined ? 3 : G.emonT) - dt;
  if (G.dmHype > 0) G.dmHype -= dt;
  if (G.emonT <= 0) {
    // 平常：0.2〜0.4秒ごとに1件（画面に15〜25件が絶えず流れる）。ピンチ・大技・連れ去り中は「弾幕の嵐」
    const pinch = G.maou.carried || allHeroes().some(h => manhattan(h, G.maou) <= 4);
    const hype = pinch || G.dmHype > 0;
    G.emonT = hype ? 0.1 + Math.random() * 0.1 : 0.2 + Math.random() * 0.2;
    if (DM.queue.length > (hype ? 14 : 8)) return;
    emonScene(hype ? (G.dmHypeSc || 'pinch') : 'normal', hype ? 2 : 1, hype ? 0.5 : 0);   // スパチャ・ネタ弾幕は getComment が15%で混ぜる
    if (!hype && Math.random() < 0.12) emonScene('normal', 1);
  }
}
window.__emon = { EMON, EMON_DICT, EMON_TOTAL, DM, ALL_EMON_COMMENTS, emonScene: (s, n, h) => emonScene(s, n, h), reset: () => emonResetStage() };

// =====================================================================
//  第五編『神魔激突・終焉の生態系』：ステージ固有の環境ギミックと背景テーマ
//  1 紅蓮の血月：常時「赤い月の夜」・凶禍種3倍・マグマの間欠泉（触れた魔物が低確率で凶禍種へ）
//  2 雲上の天空海：雲の海（通路の多くが水場）・クラウドの群れ・周期的な豪雨と落雷（水棲系の繁殖2倍・移動1.4倍）
//  3 ラグナロク：極上土壌（堕天種・禁断合体が誕生しやすい）・30秒ごとの浄化の光・全ジョブ10ウェーブ＋最高神セラフィム
// =====================================================================
const E5 = { geyserEvery: 7, geyserKyoka: 0.12, stormCycle: 45, stormLen: 16, purifyEvery: 30, skyWater: 0.45 };
const E5_EMON = { blood: ['赤月ヤバすぎだろ', '画面壊れるｗｗｗ'] };   // 依頼文で指定された専用リアクション
const e5Stage = () => (G && G.mode === 'story' && EDITIONS[EDITION] && EDITIONS[EDITION].e5 && STAGES[G.stageIdx] ? STAGES[G.stageIdx].e5 || 0 : 0);
const e5StormOn = () => e5Stage() === 2 && G.e5StormT > 0;
function e5Tick(dt) {
  const s = e5Stage(); if (!s || (G.phase !== 'play' && G.phase !== 'prep')) return;
  const key = G.stageIdx + '|' + s;
  if (G.e5Key !== key) { G.e5Key = key; G.e5Played = false; e5Setup(s); }
  if (G.phase === 'play' && !G.e5Played) { G.e5Played = true; e5OnPlay(s); }
  if (s === 1) {                                              // 常時「赤い月の夜」
    if (G.weather !== 'storm') setWeather('storm', true);
    G.weatherT = 999;
    if (G.phase !== 'play') return;
    G.e5GeyT = (G.e5GeyT === undefined ? 4 : G.e5GeyT) - dt;
    if (G.e5GeyT <= 0 && G.magmaList && G.magmaList.length) {   // マグマの間欠泉
      G.e5GeyT = E5.geyserEvery;
      const src = G.magmaList[rnd(G.magmaList.length)];
      for (const [dx, dy] of [[0, 0], ...DIRS, [0, -2]]) { const x = src.x + dx, y = src.y + dy; if (inB(x, y)) (G.wcells ||= []).push({ x, y, s: 'fire', t: 0, life: 1.0, ph: Math.random() }); }
      for (const m of monstersNear(src.x, src.y, 2)) {
        if (!m.variant && !MONSTERS[m.kind].forbidden && Math.random() < E5.geyserKyoka) { makeVariant(m, 'kyoka'); for (const t of E5_EMON.blood) dmPush(t, '#ff4a4a', 1, 'viewer'); }
        else { m.hp -= m.maxHp * 0.08; dmgPop(m, m.maxHp * 0.08, false); }
      }
      for (const h of allHeroes()) if (manhattan(h, src) <= 2) hurtHero(h, h.maxHp * 0.06);
      shake(2, 0.2); Sound.play('jyu');
    }
  } else if (s === 2) {                                       // 周期的な豪雨と落雷
    G.e5Cyc = (G.e5Cyc || 0) + dt;
    if (G.e5StormT > 0) {
      G.e5StormT -= dt;
      G.e5BoltT = (G.e5BoltT || 2) - dt;
      const hs = allHeroes();
      if (G.e5BoltT <= 0 && hs.length) { G.e5BoltT = 3; const h = hs[rnd(hs.length)]; (G.wcells ||= []).push({ x: h.x, y: h.y, s: 'thunder', t: 0, life: 0.7, ph: 0 }); hurtHero(h, h.maxHp * 0.07); Sound.play('thud'); }
      if (G.e5StormT <= 0) { setWeather('clear', true); msg('雷雨がやんだ。'); }
    } else if (G.phase === 'play' && G.e5Cyc >= E5.stormCycle) {
      G.e5Cyc = 0; G.e5StormT = E5.stormLen; setWeather('rain', true);
      G.toast = { text: '⛈ 豪雨と落雷！ 水棲系の繁殖2倍・移動1.4倍', t: 2.4 }; msg('天空に雷雲が立ちこめた！ 水棲系の繁殖力と移動速度が大幅アップ！');
    }
  } else if (s === 3) {
    if (G.phase !== 'play') return;
    G.e5PurT = (G.e5PurT === undefined ? E5.purifyEvery : G.e5PurT) - dt;
    if (G.e5PurT <= 0) {                                      // 浄化の光
      G.e5PurT = E5.purifyEvery;
      for (const h of allHeroes()) { h.st = { burn: 0, sleep: 0, slow: 0, curse: 0 }; h.stun = 0; }
      for (const m of G.monsters) m.dispel = 6;
      const cells = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (isPath(x, y)) cells.push({ x, y });
      for (let i = 0; i < 14 && cells.length; i++) { const c = cells.splice(rnd(cells.length), 1)[0]; (G.wcells ||= []).push({ x: c.x, y: c.y, s: 'holy', t: 0, life: 1.2, ph: Math.random() }); }
      G.toast = { text: '☀ 天界から浄化の光が降り注いだ！', t: 2.2 }; msg('天界から浄化の光が降り注いだ！ 勇者の状態異常が消え、魔物の強化が6秒間打ち消された。');
      Sound.play('heal');
    }
    if (G.waveIdx >= 7 && !G.e5Late) { G.e5Late = true; Sound.setTense(true); G.toast = { text: '🌌 夜空にオーロラ…隕石が降りはじめた', t: 2.4 }; }
  }
}
// ステージ開始時（準備中）
function e5Setup(s) {
  G.e5GeyT = undefined; G.e5Cyc = 0; G.e5StormT = 0; G.e5PurT = undefined; G.e5Late = false;
  if (s === 1) { setWeather('storm', true); msg('紅蓮の血月が昇っている…（凶禍種の発生率3倍・マグマの間欠泉に注意）'); }
  if (s === 3) {                                              // 極上土壌：通路に面した土を最高濃度に
    for (let y = 2; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const t = tile(x, y); if (t.t !== 'soil' || t.src) continue; if (Math.random() < 0.35) { if (Math.random() < 0.5) t.np = Math.max(t.np || 0, 950); else t.mp = Math.max(t.mp || 0, 950); } }
    msg('聖域の土は極上の養分・魔分で満ちている…（堕天種・禁断合体が誕生しやすい）');
  }
}
// 勇者の侵攻が始まった時
function e5OnPlay(s) {
  if (s === 2) {                                              // 雲の海：通路の多くを水場に、クラウドの群れが待ち構える
    const cells = []; for (let y = 3; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (isPath(x, y) && manhattan({ x, y }, G.maou) > 2 && manhattan({ x, y }, ENTRANCE) > 4) cells.push({ x, y });
    for (const c of cells) if (Math.random() < E5.skyWater) G.wq[c.y][c.x] = Math.max(G.wq[c.y][c.x], WATER_CAP);
    const near = cells.filter(c => manhattan(c, G.maou) <= 8);
    for (let i = 0; i < 3 && near.length; i++) { const c = near.splice(rnd(near.length), 1)[0]; const m = spawnMonster('cloud', c.x, c.y); if (m) { m.hunger = 100; dexUnlock('cloud'); } }
    msg('雲の海が広がった！ 地上の魔物は通りにくく、クラウドは自由に飛び回れる。');
  }
}
// 特殊変異・合体・移動への補正（他の処理から呼ぶ）
const e5KyokaMul = () => e5Stage() === 1 ? 3 : 1;
const e5DatenMul = () => e5Stage() === 3 ? 2 : 1;
const e5FusionMul = () => e5Stage() === 3 ? 2 : 1;
const e5AquaSpeed = m => e5StormOn() && (MONSTERS[m.kind].group === 'aqua' || MONSTERS[m.kind].group === 'turtle') ? 1.4 : 1;
// ----- 背景テーマ（画面全体にうすく色をのせる。白飛びしない濃さ） -----
function drawE5Theme() {
  const s = e5Stage(); if (!s || !FXS.on) return;
  const w = cv.lw, h = cv.lh, t = animClock;
  ctx.save();
  if (s === 1) {                                              // 赤黒く禍々しい溶岩洞窟＋紅蓮の血月
    ctx.fillStyle = 'rgba(110,0,0,0.13)'; ctx.fillRect(0, 0, w, h);
    const mx = w - 70, my = Math.max(70, DM_TOP + 30);
    ctx.fillStyle = 'rgba(255,40,30,0.18)'; ctx.beginPath(); ctx.arc(mx, my, 34, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(200,10,20,0.75)'; ctx.beginPath(); ctx.arc(mx, my, 22, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(90,0,0,0.6)'; ctx.beginPath(); ctx.arc(mx - 6, my - 4, 6, 0, 6.29); ctx.fill();
    for (let i = 0; i < 16; i++) { const x = (i * 97 + t * 20) % w, y = h - ((t * 40 + i * 53) % h); ctx.fillStyle = i % 2 ? 'rgba(255,120,30,0.6)' : 'rgba(255,200,60,0.5)'; ctx.fillRect(x, y, 2, 2); }   // 火の粉
  } else if (s === 2) {                                       // 青空と入道雲・白大理石
    ctx.fillStyle = 'rgba(150,205,255,0.10)'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) { const x = ((i * 260 + t * 12) % (w + 220)) - 110, y = DM_TOP + 10 + (i % 3) * 26; ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, y, 110, 18); ctx.fillRect(x + 20, y - 10, 60, 12); }
    if (e5StormOn()) { ctx.fillStyle = 'rgba(20,30,60,0.18)'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = 'rgba(170,200,255,0.5)'; for (let i = 0; i < 40; i++) ctx.fillRect((i * 53 + t * 300) % w, (i * 37 + t * 600) % h, 1, 8); }
  } else if (s === 3) {                                       // 黄金と白銀の神殿（終盤は夜空のオーロラと隕石）
    if (!G.e5Late) { ctx.fillStyle = 'rgba(255,215,120,0.09)'; ctx.fillRect(0, 0, w, h); }
    else {
      ctx.fillStyle = 'rgba(0,0,30,0.22)'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) { const y = DM_TOP + 6 + i * 16 + Math.sin(t * 0.8 + i) * 6; const g = ctx.createLinearGradient(0, y, w, y); g.addColorStop(0, 'rgba(80,255,170,0)'); g.addColorStop(0.5, i % 2 ? 'rgba(170,90,255,0.22)' : 'rgba(80,255,170,0.22)'); g.addColorStop(1, 'rgba(80,255,170,0)'); ctx.fillStyle = g; ctx.fillRect(0, y, w, 12); }
      for (let i = 0; i < 4; i++) { const k = (t * 0.6 + i * 0.27) % 1, x = w * (0.2 + i * 0.22) - k * 160, y = DM_TOP + k * h * 0.6; ctx.fillStyle = 'rgba(255,230,160,0.8)'; ctx.fillRect(x, y, 4, 4); ctx.fillStyle = 'rgba(255,160,60,0.35)'; ctx.fillRect(x + 4, y - 6, 12, 3); }
    }
  }
  ctx.restore();
}
// 第五編のエンディング：称号「生態系の創造主」
const STORE_E5_TITLE = 'dungeonEcoE5Title_v1';
const e5TitleGot = () => !!loadJSON(STORE_E5_TITLE, false);

// =====================================================================
//  裏ストーリー強化：制限時間10分・2本のツルハシ（魔王軍AI）・最奥地60秒煽りカウントダウン
//  勇者側の段階ブースト・専用エンディング・裏イベント特典の正式解放・生態系の段階解禁
// =====================================================================
// いただいた煽りセリフ（原文そのまま）
const DEMON_TAUNT_COUNTDOWN = {
  60: "【魔王】ガハハハ！最奥地に到着したぞ！あと60秒耐えればワシの完全勝利だ！",
  59: "【魔王】59秒！おいおい、まだそんな手前でモタモタしてるのか？",
  58: "【見物衆弾幕】58！魔王様到着ｗｗｗ勇者遅すぎて草",
  57: "【魔王】57秒！ワシの生態系が優秀すぎて一歩も進めないようだな！",
  56: "【見物衆弾幕】56！これもう詰みだろｗｗｗ",
  55: "【魔王】55秒！お茶でも飲みながら待つとするか！ズズッ…うまい！",
  54: "【見物衆弾幕】54！余裕のお茶タイム始まってて草",
  53: "【魔王】53秒！ほらほら、どうした？自慢の英雄たちはどこへ行った？",
  52: "【見物衆弾幕】52！指示厨「早く掘れって！」",
  51: "【魔王】51秒！おっと、もう50秒を切るぞ！焦ってきたか？",
  50: "【魔王】50秒！ハッハッハ！顔が真っ赤になっているのが見えるぞ！",
  49: "【見物衆弾幕】49！勇者さん顔真っ赤で草",
  48: "【魔王】48秒！今のうちに土下座の練習でもしておいたらどうだ？",
  47: "【見物衆弾幕】47！土下座待機ｗ",
  46: "【魔王】46秒！ワシの可愛い魔物たちが相手をしてやろう！",
  45: "【魔王】45秒！残り4分の3だぞ！散歩でもしているつもりか？",
  44: "【見物衆弾幕】44！観光気分で草",
  43: "【魔王】43秒！おや？また誰か罠に引っかかった音がしたな！",
  42: "【見物衆弾幕】42！ナイスゥ！！魔物強すぎワロタ",
  41: "【魔王】41秒！いいぞいいぞ！その調子で時間を浪費しろ！",
  40: "【魔王】40秒！あと40秒で貴様らの歴史は終わりだ！",
  39: "【見物衆弾幕】39！カウントダウン楽しすぎだろ",
  38: "【魔王】38秒！もはや指一本動かす必要もないわ！",
  37: "【見物衆弾幕】37！完全勝利の空気",
  36: "【魔王】36秒！諦めて帰るなら今のうちだぞ？",
  35: "【魔王】35秒！無理だ無理だ！絶対に間に合わん！",
  34: "【見物衆弾幕】34！無理ゲーすぎて草",
  33: "【魔王】33秒！そろそろ勝利の美酒を開ける準備をするか！",
  32: "【見物衆弾幕】32！乾杯の準備しろー！",
  31: "【魔王】31秒！さあ、折り返し地点だぞ雑魚勇者ども！",
  30: "【魔王】30秒！！半分経過だ！まだこんな遠くにいるのか！？プププッ！",
  29: "【見物衆弾幕】29！あと30秒切ったぞおおお！",
  28: "【魔王】28秒！絶望で足が震えているのか？動け動け！",
  27: "【見物衆弾幕】27！勇者オワタｗｗｗｗｗ",
  26: "【魔王】26秒！ワシの勝ちが99.9%確定したな！",
  25: "【魔王】25秒！残り25秒！奇跡なんて起きるわけがないだろう！",
  24: "【見物衆弾幕】24！フラグになるなよｗｗｗ",
  23: "【魔王】23秒！ほら、もっと必死に走れ！無様な姿を見せろ！",
  22: "【見物衆弾幕】22！煽り性能高すぎて草",
  21: "【魔王】21秒！もうエンディングのスタッフロールが流れてきそうだわ！",
  20: "【魔王】20秒！！あと20秒！もはや秒読み段階だぞ！",
  19: "【見物衆弾幕】19！20秒切ったあああ！",
  18: "【魔王】18秒！指折り数えて待ってやろう！",
  17: "【見物衆弾幕】17！勝ったなガハハ",
  16: "【魔王】16秒！おいおい、まだ辿り着けないのか？本当に勇者か？",
  15: "【魔王】15秒！！残り15秒！詰みだ！完全なる詰みだ！！",
  14: "【見物衆弾幕】14！GGWP！！",
  13: "【魔王】13秒！不吉な数字だな！貴様らの運命そのものだ！",
  12: "【見物衆弾幕】12！10秒前待機",
  11: "【魔王】11秒！さあ、フィナーレの準備はいいか！？",
  10: "【魔王】10！！全員で数えてやれ！！",
  9: "【魔王】9！！もう終わりだ！！",
  8: "【魔王】8！！間に合うわけがない！！",
  7: "【魔王】7！！無様だな勇者！！",
  6: "【魔王】6！！あと少しでワシの天下だ！！",
  5: "【魔王】5！！絶望しろ！！",
  4: "【魔王】4！！諦めろ！！",
  3: "【魔王】3！！サヨナラだ！！",
  2: "【魔王】2！！ガハハハハハ！！",
  1: "【魔王】1！！ワシの完全勝利だぁぁぁ！！",
  0: "【魔王】0！！タイムアップ！！お前たちの負けだ！出直してこい雑魚ども！！"
};
// 逆転（カウント中に魔王を捕まえた）時の断末魔と弾幕（指定の文言そのまま）
const URA_REVERSAL_LINE = '【魔王】な、なんだと！？カウントの途中で追いつくなど…バカなァァァ！！';
const URA_REVERSAL_DM = ['フラグ回収きたああああ！！', '大逆転神回ｗｗｗ', '伝説の逆転劇', '8888888888'];
const URA_TITLE = '裏世界の征服者（生態系を超越せし者）';
const STORE_URA_TITLE = 'dungeonEcoUraTitle_v1', STORE_URA_TOKUTEN = 'dungeonEcoUraTokuten_v1';
const URA_TOKUTEN_IDS = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9'];
const uraTokutenOpen = () => loadJSON(STORE_URA_TOKUTEN, false) === true;
// 勇者側の段階ブースト（黄金比チューニング版）
const URA_BOOST = [
  { from: Infinity, prod: 1.15, kill: 2.0, inc: 1.3, tag: '第1段階' },
  { from: 240, prod: 1.5, kill: 1.6, inc: 1.5, tag: '士気上昇' },
  { from: 120, prod: 2.0, kill: 2.2, inc: 2.0, tag: '最終決戦' },
];
const URA_PLUS = { reachAtLeft: 480, carryTime: 40, countdown: 60, slowK: 1.6, digSlowK: 1.4 };
const uraLeft = () => G && G.ura ? G.ura.limit - (G.phase === 'play' ? G.stageTime : 0) : 0;
const uraBoostIdx = () => { const l = uraLeft(); return l <= 120 ? 2 : l <= 240 ? 1 : 0; };
const uraBoost = () => (G && G.mode === 'ura' && G.ura ? URA_BOOST[uraBoostIdx()] : { prod: 1, kill: 1, inc: 1 });
// 生態系の段階解禁：序盤（〜残り6分）コケ・ムシ中心 → 残り6分からトカゲ・魔分・水棲系 → 残り3分から特殊変異・禁断合体
const uraEcoBase = () => G && G.mode === 'ura' && G.ura && !G.ura.uevent && !G.ura.event;
const uraEcoStage = () => { if (!uraEcoBase()) return 3; const l = uraLeft(); return l <= 180 ? 3 : l <= 360 ? 2 : 1; };
function uraEcoKind(kind) {
  if (!uraEcoBase() || uraEcoStage() >= 2 || G.ura.ecoBypass) return kind;
  const S = MONSTERS[kind]; if (!S || !S.group || S.group === 'moss' || S.group === 'bug') return kind;
  const lv = Math.max(1, Math.min(3, S.lvl || 1));
  return EVO.bug.tree[lv - 1] || kind;                    // まだ解禁前の系統は、同じくらいのムシに置き換える
}
// ----- 2本のツルハシ -----
// 黄金：生態系構築（既存の掘り広げAIの位置を記録して表示）／黒曜石：最奥地まで一直線に掘り、魔王を運ぶ
function uraPlusInit() {
  const U = G.ura, home = U.home;
  const gx0 = home.x + (home.x < W / 2 ? 1 : -1) * (home.y >= H - 8 ? 14 : 9);
  const goal = { x: Math.max(3, Math.min(W - 4, gx0)), y: H - 4 };
  const cells = []; let x = home.x, y = home.y, g = 0;
  while ((x !== goal.x || y !== goal.y) && g++ < 400) {
    const dy = goal.y - y, dx = goal.x - x;
    if (dy !== 0 && (dx === 0 || Math.random() < 0.62)) y += Math.sign(dy); else x += Math.sign(dx);
    cells.push({ x, y });
  }
  U.bp = { cells, i: 0, t: 0, goal, step: 0, state: 'dig', head: { x: home.x, y: home.y }, slowMsgT: 0, prog: 0, trail: [{ x: home.x, y: home.y, t: 0 }], fi: 0, resume: false };
  U.gp = { x: home.x, y: home.y, t: 0 };
  U.cd60 = null; U.gloryTaunt = null; U.tauntHideT = 0; uraTauntHide(); uraCdPurge(); U.everCarried = false; U.plusStart = false; U.boostIdx = -1; U.taunt = null; U.tStep = 0; U.slowK = 1;
}
function uraPlusStart() {
  const U = G.ura, B = U.bp;
  const reachAt = Math.max(30, U.limit - URA_PLUS.reachAtLeft);   // 残り8:00ちょうどに最奥地の壁へ
  B.step = reachAt / Math.max(1, B.cells.length);
  B.trail[0].t = G.stageTime;                               // 掘り始めの時刻（魔王はちょうど3秒後に歩き出す）
  U.plusStart = true;
}
function uraPlusDigCell(c) {
  if (!inB(c.x, c.y) || c.y < 1) return;
  if (!isPath(c.x, c.y)) { if (!dig(c.x, c.y, true)) { const t = tile(c.x, c.y); t.t = 'path'; t.np = 0; t.mp = 0; t.src = false; } }
  fx({ kind: 'aura', x: c.x, y: c.y, life: 0.55, c: '#a030ff' });
  burst(c.x, c.y, ['#7a20c0', '#2a0a30', '#ff3070'], 10);
}
function heroNear(p, r) { return allHeroes().some(h => Math.abs(h.x - p.x) + Math.abs(h.y - p.y) <= r); }
function bfsLen(a, b) {
  const seen = new Set([key(a.x, a.y)]); let q = [a], d = 0;
  while (q.length && d < 300) { const n = []; for (const c of q) { if (c.x === b.x && c.y === b.y) return d; for (const [dx, dy] of DIRS) { const x = c.x + dx, y = c.y + dy, k = key(x, y); if (!seen.has(k) && inB(x, y) && isPath(x, y)) { seen.add(k); n.push({ x, y }); } } } q = n; d++; }
  return 30;
}
function uraPlusTick(dt) {
  if (!uraOn() || !G.ura || G.phase !== 'play') return;
  const U = G.ura; if (!U.bp) uraPlusInit();
  if (!U.plusStart) {
    uraPlusStart();
    const b = URA_BOOST[0];
    if (U.glory && U.glory.cur && typeof gloryCutIn === 'function') gloryCutIn(U.floor, U.glory.cur, U.glory.mul, `勇者ブースト発動（生産${b.prod}倍 / 獲得金${b.kill}倍 / 自動収入${b.inc}倍）`);   // 栄光の間：開戦カットイン
    else banner('裏ストーリー開始！', `勇者ブースト発動（生産${b.prod}倍 / 獲得金${b.kill}倍 / 自動収入${b.inc}倍）`, 3);
    U.boostIdx = 0;
  }
  // 段階ブーストの切り替え
  const bi = uraBoostIdx();
  if (bi > U.boostIdx) {
    U.boostIdx = bi; const b = URA_BOOST[bi];
    if (bi === 1) {
      banner('⚠️ 残り4分！勇者軍の士気が上昇！', `生産速度【${b.prod}倍】・獲得金額【${b.kill}倍】・自動収入【${b.inc}倍】に強化！`, 3.2);
      Sound.play('evolve'); dmPush('ここからが本番だ！', '#ffd84a', 1, 'viewer', true); dmPush('倍速きたあああ！', '#5aa8ff', 1, 'viewer', true);
    } else {
      banner('🔥 残り2分！最終決戦モード突入！', `生産速度【${b.prod}倍】・獲得金額【${b.kill}倍】・自動収入【${b.inc}倍】に限界突破！`, 3.5);
      Sound.play('alert'); Sound.setTense(true); shake(8, 0.5); G.flashT = 0.5; emonScene('pinch', 4, 1);
    }
    uraPlusFlash(bi);
  }
  const B = U.bp;
  if (U.stopT > 0) U.stopT -= dt;
  // 黒曜石のツルハシ：掘削（1マス掘るたびに座標と時刻を経路キューへ記録）
  if (B.state === 'dig') {
    const near = heroNear(B.head, 2);
    B.t += dt / (near ? URA_PLUS.digSlowK : 1);
    if (near) uraSlowMsg(B, '勇者が黒曜石のツルハシに追いついた！ 掘削が遅れている！');
    while (B.t >= B.step && B.i < B.cells.length) {
      B.t -= B.step; const c = B.cells[B.i++]; B.head = { x: c.x, y: c.y }; uraPlusDigCell(c);
      B.trail.push({ x: c.x, y: c.y, t: G.stageTime });
    }
    B.prog = B.i / Math.max(1, B.cells.length);
    if (B.i >= B.cells.length) {                         // 最奥地の壁へ到達：玉座の間を作る。魔王は約3秒後に到着
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 0; j++) uraPlusDigCell({ x: B.goal.x + i, y: B.goal.y + j });
      B.state = 'follow'; U.home = { x: B.goal.x, y: B.goal.y };
      uraOverdriveStart();                                   // 黄金のツルハシ暴走＆勇者のロックオン追撃
      banner('最奥地の壁を突破！', '魔王がすぐ後ろから最奥地へ向かっている！', 2.4);
      Sound.play('alert'); maouSay('flee'); uraComments(false, 2, true);
    }
  } else if (B.state === 'hold') {
    B.head = { x: B.goal.x, y: B.goal.y };
    if (!U.cd60 && !G.maou.carried && same(G.maou, B.goal)) uraCountdownStart();
  }
  if (B.state === 'dig' || B.state === 'follow') uraMaouWalk(U, B, dt);
  if (U.lockon) uraLockonTick(U);
  uraCountdownTick(dt);
}
function bfsLenCached(B) { B.lc = (B.lc || 0) - 1; if (B.lc <= 0 || B.lcv === undefined) { B.lc = 10; B.lcv = bfsLen(G.maou, B.goal); } return B.lcv; }
function uraSlowMsg(B, text) { B.slowMsgT -= 1 / 60; if (B.slowMsgT > 0) return; B.slowMsgT = 6; msg(text); dmPush('足止めナイス！', '#5aa8ff', 0, 'viewer'); }
// ----- 60秒煽りカウントダウン -----
function uraCountdownStart() {
  const U = G.ura; if (U.cd60) return;
  if (U.glory) {                                             // 栄光の間：最奥地に着いても煽るだけ（60秒制限なし）
    if (U.gloryTaunt) return;
    U.gloryTaunt = { t: 1.2 };
    banner('魔王が最奥地に到達！', '栄光の間では60秒制限なし――魔王は煽ってくるだけだ！', 2.6);
    Sound.play('alert'); shake(4, 0.3);
    return;
  }
  U.cd60 = { t: URA_PLUS.countdown, shown: URA_PLUS.countdown + 1, end: 0 };
  banner('魔王が最奥地に到達！', '防衛崩壊まで残り60秒！', 2.6);
  Sound.play('alert'); shake(6, 0.4);
}
// 栄光の間の煽り：一定間隔で魔王が挑発するだけ（敗北にはならない）
// 60秒カウントの煽りセリフから、時間・残り秒数に触れていないものだけを使う（先頭の「N秒！」「N！」は外して表示）
let gloryTauntCache = null;
const GLORY_TAUNT_LINES = () => gloryTauntCache || (gloryTauntCache = Object.values(DEMON_TAUNT_COUNTDOWN)
  .map(l => l.replace(/^(【[^】]+】)\d+秒?！+/, '$1'))
  .filter(l => !/\d|秒|カウント|残り|あと|切っ|切る|折り返し|半分|タイムアップ|待機|秒読み|フィナーレ|4分の3|数え/.test(l)));
function gloryTauntTick(U, dt) {
  const T = U.gloryTaunt; if (!T) return;
  if (G.maou.carried || G.phase !== 'play') { U.gloryTaunt = null; uraTauntHide(); return; }
  T.t -= dt; if (T.t > 0) return;
  T.t = 6 + Math.random() * 4;
  const L = GLORY_TAUNT_LINES(), line = L[rnd(L.length)];
  uraTauntShow(line, 1, false); U.tauntHideT = 3.2;
  dmPush(line, '#ffe040', 0, 'viewer', true, true);
  if (Math.random() < 0.5 && typeof GLORY_DM !== 'undefined') dmPush(GLORY_DM[rnd(GLORY_DM.length)], '#c070ff', 0, 'viewer', true);
}
function uraCountdownTick(dt) {
  const U = G.ura; if (U.glory) { gloryTauntTick(U, dt); return; }
  const C = U.cd60; if (!C) return;
  if (C.end > 0) { C.end -= dt; if (C.end <= 0) { uraTauntHide(); uraEnd(false); } return; }
  if (G.maou.carried) {                                    // 逆転！カウントの途中で魔王を捕まえた
    U.cd60 = null; U.reversal = true; uraTauntShow(URA_REVERSAL_LINE, 3, true); U.tauntHideT = 3.5;
    for (let r = 0; r < 3; r++) URA_REVERSAL_DM.forEach((t, i) => dmPush(t, ['#ffd84a', '#ff4a4a', '#5aa8ff', '#ffffff'][i], r === 0 ? 2 : 1, 'viewer', true));
    emonScene('ultimate', 6, 1); Sound.play('evolve'); shake(10, 0.6); G.flashT = 0.6;
    document.body.classList.remove('tauntRed');
    return;
  }
  C.t -= dt;
  const n = Math.max(0, Math.ceil(C.t));
  if (n < C.shown) {
    C.shown = n;
    const line = DEMON_TAUNT_COUNTDOWN[n];
    const lv = n >= 31 ? 1 : n >= 11 ? 2 : 3;
    if (line) {
      uraTauntShow(line, lv, false);
      const col = lv === 1 ? '#ffe040' : lv === 2 ? '#ff9a30' : '#ff3030';
      dmPush(line, col, lv === 3 ? 2 : lv === 2 ? 1 : 0, 'viewer', true, true);
    }
    document.body.classList.toggle('tauntRed', lv >= 2);
    if (lv === 3) { shake(7 + (10 - n), 0.35); Sound.play('thud'); }
    if (n === 0) { C.end = 2.2; Sound.play('lose'); shake(14, 0.8); }
  }
}
// テロップ（画面上部の緊急テロップ）
function uraTauntEl() {
  let el = typeof document !== 'undefined' && document.getElementById ? document.getElementById('uraTaunt') : null;
  if (!el && document.createElement && document.body && document.body.appendChild) { el = document.createElement('div'); el.id = 'uraTaunt'; document.body.appendChild(el); }
  return el;
}
function uraTauntShow(text, lv, rev) {
  const el = uraTauntEl(); if (!el || !el.classList) return;
  el.className = `show lv${lv}${rev ? ' rev' : ''}`; el.textContent = text;
  void el.offsetWidth; el.classList.add('pop');
}
// 前回の挑戦のカウントダウン煽り（テロップ・弾幕・待ち行列）を消す
function uraCdPurge() {
  if (typeof DM === 'undefined') return;
  const old = c => c && typeof c.text === 'string' && (/^【魔王】\d+秒?！/.test(c.text) || /^【見物衆弾幕】\d+！/.test(c.text) || /^【魔王】\d+！/.test(c.text));
  for (const k of ['list', 'queue', 'heroQ', 'monQ']) if (Array.isArray(DM[k])) { for (let i = DM[k].length - 1; i >= 0; i--) if (old(DM[k][i])) DM[k].splice(i, 1); }
  if (typeof telopHide === 'function') telopHide();
}
function uraTauntHide() { const el = uraTauntEl(); if (el && el.classList) el.className = ''; if (document.body && document.body.classList) document.body.classList.remove('tauntRed'); }
function uraPlusFlash(bi) {
  if (!document.body || !document.body.classList) return;
  document.body.classList.remove('uraBoost1', 'uraBoost2'); void document.body.offsetWidth;
  document.body.classList.add('uraBoost' + bi);
  setTimeout(() => document.body.classList.remove('uraBoost' + bi), 1600);
}
// フレーム毎の後片付け（逆転テロップを消す・フェーズ外では非表示）
function uraPlusUi(dt) {
  if (!G || !G.ura) return;
  const U = G.ura;
  if (U.tauntHideT > 0) { U.tauntHideT -= dt; if (U.tauntHideT <= 0) uraTauntHide(); }
  uraProgRender();
  if (G.phase !== 'play' && !(U.cd60 && U.cd60.end > 0)) { const el = typeof document !== 'undefined' && document.getElementById ? document.getElementById('uraTaunt') : null; if (el && el.className) uraTauntHide(); }
}
// ----- 2本のツルハシの描画（ワールド座標） -----
function drawPickaxe(px, py, kind) {
  const b = Math.sin(animClock * 7 + (kind === 'gold' ? 0 : 1.7)) * 3, sw = Math.sin(animClock * 10) * 0.25;
  ctx.save(); ctx.translate(px + CS / 2, py + CS / 2 - 6 + b); ctx.rotate(-0.6 + sw);
  if (kind === 'dark') {                                     // 紫〜赤黒いオーラ
    const r = 18 + Math.sin(animClock * 5) * 3;
    ctx.fillStyle = 'rgba(150,30,200,0.22)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fill();
    ctx.fillStyle = 'rgba(255,40,90,0.16)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.65, 0, 6.283); ctx.fill();
  } else {
    ctx.fillStyle = `rgba(255,220,90,${0.18 + 0.08 * Math.sin(animClock * 9)})`; ctx.beginPath(); ctx.arc(0, 0, 15, 0, 6.283); ctx.fill();
  }
  ctx.fillStyle = '#000'; ctx.fillRect(-2.5, -11, 5, 26);   // 柄（黒縁）
  ctx.fillStyle = kind === 'dark' ? '#3a2030' : '#8a5a2a'; ctx.fillRect(-1.5, -10, 3, 24);
  ctx.beginPath(); ctx.moveTo(-15, -6); ctx.quadraticCurveTo(0, -18, 15, -6); ctx.lineTo(13, -3); ctx.quadraticCurveTo(0, -13, -13, -3); ctx.closePath();
  ctx.fillStyle = '#000'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.stroke();
  ctx.fillStyle = kind === 'dark' ? '#2a0838' : '#ffd84a'; ctx.fill();
  ctx.fillStyle = kind === 'dark' ? '#b040ff' : '#fff6c0'; ctx.fillRect(-6, -14, 6, 2);   // ハイライト
  ctx.restore();
  if (kind === 'gold' && Math.random() < 0.35) { const a = Math.random() * 6.28, d = 8 + Math.random() * 10; ctx.fillStyle = Math.random() < 0.5 ? '#fff6a0' : '#ffd84a'; ctx.fillRect(px + CS / 2 + Math.cos(a) * d, py + CS / 2 - 6 + Math.sin(a) * d, 2, 2); }
}
function drawPickLabel(px, py, text, kind, prog, sub) {
  const below = kind === 'dark';                              // 黒曜石のラベルは足元へ（魔王の姿と頭上のリアクションを隠さない）
  ctx.font = `bold ${below ? 9.5 : 11}px "DotGothic16","Hiragino Kaku Gothic ProN",monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = Math.ceil(ctx.measureText(text).width) + (below ? 8 : 12), h = below ? 13 : 16, x = px + CS / 2 - w / 2, y = below ? py + CS + 4 : py - 30;
  ctx.fillStyle = kind === 'dark' ? 'rgba(60,0,10,0.9)' : kind === 'over' ? 'rgba(90,10,0,0.92)' : 'rgba(40,30,0,0.85)'; ctx.fillRect(x, y, w, h);
  ctx.lineWidth = kind === 'gold' ? 1.5 : 2; ctx.strokeStyle = kind === 'dark' ? (Math.sin(animClock * 8) > 0 ? '#ff3030' : '#a00010') : kind === 'over' ? (Math.sin(animClock * 14) > 0 ? '#ffd84a' : '#ff3020') : '#ffd84a'; ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = kind === 'dark' ? '#ffd0d0' : kind === 'over' ? '#ffe680' : '#ffe680'; ctx.fillText(text, px + CS / 2, y + h / 2 + 1);
  if (prog !== undefined) {                                  // 到達予想ゲージ
    const gw = w, gy = y + h + 2;
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(x, gy, gw, 4);
    ctx.fillStyle = '#ff3050'; ctx.fillRect(x + 1, gy + 1, Math.max(0, (gw - 2) * Math.min(1, prog)), 2);
    if (sub) { ctx.font = 'bold 8.5px monospace'; ctx.fillStyle = '#ffb0b0'; ctx.fillText(sub, px + CS / 2, gy + 10); }
  }
  ctx.lineWidth = 1; ctx.textAlign = 'left';
}
function drawUraPicks() {
  if (!uraOn() || !G.ura || !G.ura.bp || G.phase !== 'play') return;
  const U = G.ura, B = U.bp;
  // 最奥地の目印
  const gx = B.goal.x * CS, gy = B.goal.y * CS;
  ctx.strokeStyle = `rgba(255,40,80,${0.5 + 0.3 * Math.sin(animClock * 6)})`; ctx.lineWidth = 2; ctx.strokeRect(gx - CS + 2, gy - CS + 2, CS * 3 - 4, CS * 2 - 4); ctx.lineWidth = 1;
  if (U.gp) { if (U.gpOver) drawOverAura(U.gp.x * CS, U.gp.y * CS); drawPickaxe(U.gp.x * CS, U.gp.y * CS, 'gold'); drawPickLabel(U.gp.x * CS, U.gp.y * CS, U.gpOver ? '⚡ 暴走・生態系量産中！' : '⛏️ 生態系構築', U.gpOver ? 'over' : 'gold'); }
  if (B.state !== 'hold') {
    const hx = B.head.x * CS, hy = B.head.y * CS;
    if (B.state === 'dig') {
      const left = Math.max(0, (B.cells.length - B.i) * B.step - B.t);
      drawPickaxe(hx, hy, 'dark');
      drawPickLabel(hx, hy, '🔥 最奥地開通 / 魔王運搬', 'dark', B.prog, `最奥地まで ${B.cells.length - B.i}マス・約${Math.ceil(left)}秒`);
    } else {
      const mx = G.maou.rx !== undefined ? G.maou.rx : hx, my = G.maou.ry !== undefined ? G.maou.ry : hy;
      drawPickLabel(mx, my, '🔥 最奥地開通 / 魔王運搬', 'dark', B.prog, G.maou.carried ? '勇者が魔王を奪取中！' : '魔王を最奥地へ運搬中');
    }
  } else if (U.cd60) drawPickLabel(gx, gy - 6, `🔥 防衛崩壊まで ${Math.max(0, Math.ceil(U.cd60.t))}秒`, 'dark', U.cd60.t / URA_PLUS.countdown);
}
// 黄金のツルハシが掘った（uraAIから呼ぶ）
function uraGoldDug(x, y) {
  if (!G.ura) return;
  G.ura.gp = { x, y, t: 0 };
  burst(x, y, ['#fff6a0', '#ffd84a', '#ffffff'], 10);
}
// ----- 専用エンディング（制覇時）・特典解放 -----
function uraEndingOnWin() {
  const U = G.ura;
  const firstTitle = !loadJSON(STORE_URA_TITLE, false);
  if (firstTitle) saveJSON(STORE_URA_TITLE, true);
  const newly = !uraTokutenOpen();
  if (newly) { saveJSON(STORE_URA_TOKUTEN, true); for (const id of URA_TOKUTEN_IDS) if (HERO_TYPES[id]) { dex.add(id); } saveJSON(STORE_DEX, [...dex]); }
  const clear = Math.round(G.stageTime);
  U.ending = { clear, kills: U.kills, score: Math.round(Math.max(0, U.limit - G.stageTime) * 10 + U.kills * 30 + (U.reversal ? 3000 : 0) + U.floor * 1000), firstTitle, newly, reversal: !!U.reversal };
  uraTauntHide(); Sound.setTense(false);
}
function uraEndingHTML() {
  const E = G.ura && G.ura.ending; if (!E) return '';
  const mm = `${Math.floor(E.clear / 60)}:${String(E.clear % 60).padStart(2, '0')}`;
  const unl = E.newly ? `<div class="ue-unlock"><b>🔓 裏イベント特典キャラ 9名 解放！</b><small>図鑑と出撃デッキ編成で使えるようになりました</small>
      <div class="ue-list">${URA_TOKUTEN_IDS.map(id => `<span>${iconHTML('chr:' + id, 32)}<i>${dexName(id)}</i></span>`).join('')}</div></div>` : '';
  return `<div class="ura-ending${E.reversal ? ' rev' : ''}"><div class="ue-sparks">${'<i></i>'.repeat(18)}</div>
    <div class="ue-head">${E.reversal ? '⚡ 大逆転クリア！ ⚡' : '👑 裏ストーリー 制覇！ 👑'}</div>
    <div class="ue-title">称号『${URA_TITLE}』${E.firstTitle ? '<em>NEW!</em>' : ''}</div>
    <div class="ue-kpi"><span>クリアタイム<b>${mm}</b></span><span>撃破数<b>${E.kills}</b></span><span>スコア<b>${E.score.toLocaleString()}</b></span></div>${unl}</div>`;
}
window.__uraplus = { tick: dt => uraPlusTick(dt), init: () => uraPlusInit(), countdown: () => uraCountdownStart(), state: () => G.ura && { bp: G.ura.bp && { state: G.ura.bp.state, i: G.ura.bp.i, n: G.ura.bp.cells.length, step: G.ura.bp.step, goal: G.ura.bp.goal, prog: G.ura.bp.prog }, cd60: G.ura.cd60, boost: uraBoostIdx(), eco: uraEcoStage(), tStep: G.ura.tStep, home: G.maou.home, maou: { x: G.maou.x, y: G.maou.y, carried: G.maou.carried } }, boost: () => uraBoost(), ecoKind: k => uraEcoKind(k), ending: () => uraEndingHTML(), win: () => uraWin(), taunts: DEMON_TAUNT_COUNTDOWN };

// ----- 魔王の移動：黒曜石のツルハシが「3秒前に掘った位置」を一定の歩行スピードで追いかける -----
const MAOU_WALK = { delay: 3.0, arriveLeft: 442, minStep: 0.55, maxStep: 1.25, mutter: ['ヨイショ…ヨイショ…', '急げ急げ！'],
  hitSay: ['うわっ！痛ってぇ！', 'まだ着いてないのに追いつかれた！？', '護衛！護衛は何をしてる！'], hitDm: ['ナイス妨害！！', '魔王足止めきたあああ！', '追いついたぞおおお！', '魔王ビビってて草'] };
function uraMaouWalk(U, B, dt) {
  const mo = G.maou; ensureR(mo);
  mo.hist = mo.hist || []; mo.histT = (mo.histT || 0) - dt;
  if (mo.histT <= 0) { mo.histT = 0.12; mo.hist.unshift({ x: mo.rx, y: mo.ry, f: mo.faceR }); if (mo.hist.length > 14) mo.hist.length = 14; }   // 護衛がついてくる軌跡
  if (mo.say) { mo.say.t -= dt; if (mo.say.t <= 0) mo.say = null; }
  if (mo.carried) { mo.uraWalk = null; mo.flinch = 0; B.resume = true; return; }
  if (B.resume) {                                            // 勇者から解放された：最寄りの経路へ戻る
    let best = 0, bd = 1e9; for (let i = 0; i <= B.fi && i < B.trail.length; i++) { const c = B.trail[i], d = Math.abs(c.x - mo.x) + Math.abs(c.y - mo.y); if (d <= bd) { bd = d; best = i; } }
    B.fi = best; const c = B.trail[best];
    if (!same(mo, c)) { mo.home = { x: c.x, y: c.y }; U.tStep = 0.9; return; }
    B.resume = false; U.tStep = 0;
  }
  mo.home = { x: mo.x, y: mo.y };                            // 通常の帰宅処理は止めて、こちらで歩かせる
  if (mo.immune > 0) mo.immune -= dt;
  if (mo.flinch > 0) { mo.flinch -= dt; mo.moving = false; if (!mo.uraWalk) return; }
  uraMaouHitCheck(U, dt);
  const W = mo.uraWalk;
  if (W) {                                                    // 1マス分をトコトコ歩く（ノックバック時はヨロヨロ後ずさり）
    W.t += dt * (mo.flinch > 0 && !W.back ? 0 : 1);
    const k = Math.min(1, W.t / W.d);
    mo.rx = lerp(W.fx, W.tx, k) * CS; mo.ry = lerp(W.fy, W.ty, k) * CS;
    mo.walk = (mo.walk || 0) + dt * (W.back ? 5 : 7); mo.moving = true;
    if (!W.dust && k > 0.5) { W.dust = true; burst(W.fx, W.fy, ['#a08060', '#806040', '#c0a080'], 3); }   // ポフポフ土煙
    if (k >= 1) { mo.uraWalk = null; mo.rx = W.tx * CS; mo.ry = W.ty * CS; }
    return;
  }
  mo.moving = false;
  // 「3秒前に掘られた位置」まで進む。終盤は歩みをゆるめ、最奥地の玉座に「残り7:15〜7:30」ごろ着くようにする
  const lim = G.stageTime - MAOU_WALK.delay;
  const L = B.cells.length, arrive = (B.arriveAt = B.arriveAt || (B.trail[0].t + U.limit - MAOU_WALK.arriveLeft)), sSlow = Math.max(B.step * 1.6, 4.5);
  const lineIdx = L - Math.ceil(Math.max(0, arrive - G.stageTime) / sSlow);   // この位置より先へは進まない（終盤のゆっくり歩き）
  let tgt = B.fi; while (tgt + 1 < B.trail.length && B.trail[tgt + 1].t <= lim) tgt++;
  const slowPart = lineIdx < tgt; tgt = Math.min(tgt, lineIdx);
  if (B.fi < tgt) {
    const lagging = tgt - B.fi > 1;                          // 遅れている時（ひるみ・解放直後）は少し早足で追いつく
    const c = B.trail[B.fi + 1], d = lagging ? Math.max(MAOU_WALK.minStep, Math.min(1.6, B.step * 0.6)) : Math.max(MAOU_WALK.minStep, Math.min(3.2, slowPart ? sSlow : B.step));
    mo.uraWalk = { fx: mo.x, fy: mo.y, tx: c.x, ty: c.y, t: 0, d };
    if (c.x !== mo.x) mo.faceR = c.x > mo.x;
    mo.x = c.x; mo.y = c.y; B.fi++;
    mo.mutT = (mo.mutT === undefined ? 2 : mo.mutT) - d;
    if (mo.mutT <= 0 && !mo.say) { mo.mutT = 4 + Math.random() * 4; mo.say = { text: MAOU_WALK.mutter[rnd(2)], t: 1.8 }; }
  } else if (B.state === 'follow' && B.fi >= B.trail.length - 1 && same(mo, B.goal)) {
    B.state = 'hold'; mo.home = { x: B.goal.x, y: B.goal.y }; U.tStep = 0; mo.say = null; uraCountdownStart();
  }
}
// 勇者の攻撃が移動中の魔王に当たった
function uraMaouHitCheck(U, dt) {
  U.mhT = (U.mhT || 0) - dt; if (U.mhT > 0) return; U.mhT = 0.35;
  const mo = G.maou; if (mo.immune > 0 || mo.carried) return;
  for (const h of allHeroes()) {
    if (h.carrying || h.stun > 0) continue;
    const r = h.role === 'melee' || !h.role ? 1 : 3, d = Math.abs(h.x - mo.x) + Math.abs(h.y - mo.y);
    if (d > 0 && d <= r && canReach(h, mo, r)) { uraMaouHit(h.atk >= 30 || h.boss || h.awake || h.uraEvUnit, h); return; }
  }
}
function uraMaouHit(strong, src) {
  const U = G.ura, mo = G.maou, B = U && U.bp; if (!B || mo.carried || mo.immune > 0 || !(B.state === 'dig' || B.state === 'follow')) return;
  mo.flinch = 0.8 + Math.random() * 0.4; mo.immune = mo.flinch + 3;   // ひるみ0.8〜1.2秒、その後3秒は耐性
  mo.say = { text: MAOU_WALK.hitSay[rnd(MAOU_WALK.hitSay.length)], t: 1.8, hit: true };
  U.stopT = Math.max(U.stopT || 0, mo.flinch + 0.6);
  if (strong && B.fi > 0) {                                   // 強い一撃：経路に沿って1マス押し戻す
    if (mo.uraWalk) { mo.rx = mo.uraWalk.tx * CS; mo.ry = mo.uraWalk.ty * CS; mo.uraWalk = null; }
    const c = B.trail[B.fi - 1];
    mo.uraWalk = { fx: mo.x, fy: mo.y, tx: c.x, ty: c.y, t: 0, d: 0.55, back: true };
    mo.x = c.x; mo.y = c.y; B.fi--;
  }
  const dmN = 2 + rnd(2); for (let i = 0; i < dmN; i++) dmPush(MAOU_WALK.hitDm[(rnd(4) + i) % 4], ['#5aa8ff', '#ffd84a', '#ffffff'][i % 3], i === 0 ? 1 : 0, 'viewer', true);
  Sound.play('hit'); shake(3, 0.2);
  if (src) G.pops.push({ x: (mo.x + 0.5) * CS, y: mo.y * CS - 6, vx: 0, vy: -90, t: 0.9, text: strong ? 'ノックバック！' : 'ひるんだ！', color: strong ? '#ff8040' : '#ffe680', big: true });
}
// 魔王の描画（トコトコ歩き・傾き・向き反転・汗・吹き出し・護衛）
function drawMaouUra(mo) {
  const px = Math.round(mo.rx), py = Math.round(mo.ry);
  const walking = !!mo.uraWalk, fl = mo.flinch > 0, t = animClock;
  // 護衛のコケとムシ（少し後ろをついてくる）
  if (mo.hist && mo.hist.length > 9) [['moss', 5], ['bug', 9]].forEach(([id, i]) => { const p = mo.hist[i]; if (!p) return; const b = walking ? Math.abs(Math.sin(t * 9 + i)) * 3 : 0; put(charFrame(id, ((t * 4 + i) | 0) % 2), Math.round(p.x) + 8, Math.round(p.y) + 10 - b, 18, !p.f); });
  shadow(px, py, 22);
  const bounce = walking ? Math.abs(Math.sin(mo.walk * Math.PI / 2)) * 5 : 0;
  const tilt = fl ? (Math.random() - 0.5) * 0.25 : walking ? Math.sin(mo.walk * Math.PI / 2) * 0.087 : 0;   // ±5度
  const jx = fl ? (Math.random() - 0.5) * 4 : 0;                // ジタバタ
  ctx.save(); ctx.translate(px + CS / 2 + jx, py + CS - bounce); ctx.rotate(tilt); if (!mo.faceR) ctx.scale(-1, 1);
  const im = charFrame('maou', walking ? (((mo.walk | 0) % 2) ? FRAME_WALK2 : FRAME_WALK1) : frameOf(mo)); if (im) ctx.drawImage(im, -CS / 2, -CS, CS, CS);
  ctx.restore();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (fl) { ctx.font = 'bold 18px sans-serif'; outlineText('！', px + CS / 2 - 6, py - 12, '#ff3030', 3); ctx.font = '14px sans-serif'; ctx.fillText('💦', px + CS / 2 + 10, py - 10); }
  else if (walking && ((t * 2.5) | 0) % 2) { ctx.font = '12px sans-serif'; ctx.fillText('💦', px + (mo.faceR ? 4 : CS - 4), py + 2); }
  if (mo.say) {                                               // 吹き出し
    ctx.font = 'bold 11px "DotGothic16",sans-serif';
    const w = Math.ceil(ctx.measureText(mo.say.text).width) + 12, h = 18, bx = px + CS / 2 - w / 2, by = py - (fl ? 46 : 30);
    ctx.fillStyle = mo.say.hit ? '#fff0f0' : '#ffffff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    roundBox(ctx, bx, by, w, h, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = mo.say.hit ? '#c01010' : '#222'; ctx.fillText(mo.say.text, px + CS / 2, by + h / 2 + 1);
  }
  ctx.textAlign = 'left'; ctx.lineWidth = 1;
}
const uraMaouStyled = () => G && G.mode === 'ura' && G.ura && G.ura.bp && G.phase === 'play' && (G.ura.bp.state === 'dig' || G.ura.bp.state === 'follow' || G.maou.uraWalk);
// ----- 画面上部：魔王・最奥地到達進捗バー（差分更新） -----
function uraProgRender() {
  let el = typeof document !== 'undefined' && document.getElementById ? document.getElementById('uraProg') : null;
  const U = G && G.ura, B = U && U.bp, show = !!(uraOn() && B && G.phase === 'play');
  if (!el) { if (!show || !document.createElement || !document.body) return; el = document.createElement('div'); el.id = 'uraProg';
    el.innerHTML = '<span class="up-l">🏰</span><div class="up-track"><i class="up-fill"></i><i class="up-pk" title="黒曜石のツルハシ"></i><i class="up-mo"></i></div><span class="up-r">💀</span><b class="up-txt"></b>';
    document.body.appendChild(el); const mi = el.querySelector('.up-mo'); try { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img('maou'), 0, 0, 16, 16); mi.appendChild(c); } catch (e) {} }
  if (el._show !== show) { el._show = show; el.classList.toggle('show', show); document.body.classList.toggle('hasProg', show); if (typeof fitLayout === 'function') fitLayout(); }
  if (!show) return;
  const n = Math.max(1, B.trail && B.cells.length), pk = B.state === 'dig' ? B.i / n : 1, mo = Math.min(1, (B.fi || 0) / n);
  const stop = (U.stopT || 0) > 0, hold = B.state === 'hold';
  const left = Math.max(0, n - (B.fi || 0)), eta = hold ? 0 : Math.ceil(Math.max((B.cells.length - B.i) * B.step - B.t + MAOU_WALK.delay, (B.arriveAt || 0) - G.stageTime, 0));
  const txt = innerWidth < 480 && !G.maou.carried ? (hold ? (U.cd60 ? `💀 最奥地！ 崩壊まで ${Math.max(0, Math.ceil(U.cd60.t))}秒` : '💀 最奥地に到達！') : stop ? `⚠ 足止め中 残り${left}マス` : `最奥地まで ${left}マス・約${eta}秒`)   // 狭い画面では短い文（途中で切れていた）
    : G.maou.carried ? '🛡 勇者が魔王を奪取中！' : hold ? (U.cd60 ? `💀 最奥地に到達！ 防衛崩壊まで ${Math.max(0, Math.ceil(U.cd60.t))}秒` : '💀 最奥地に到達！') : stop ? `⚠ 足止め中！ 最奥地まで残り ${left}マス` : `最奥地まで残り ${left}マス（到達まで約${eta}秒）`;
  const key = `${(pk * 100).toFixed(1)}|${(mo * 100).toFixed(1)}|${txt}|${stop}|${hold}`;
  if (el._key === key) return;                                // 変化した時だけDOMを書き換える
  el._key = key;
  el.style.setProperty('--pk', (pk * 100).toFixed(1) + '%'); el.style.setProperty('--mo', (mo * 100).toFixed(1) + '%');
  el.classList.toggle('stop', stop); el.classList.toggle('hold', hold);
  el.querySelector('.up-txt').textContent = txt;
}

// ----- 魔王の移動開始：黄金のツルハシ暴走（退路封鎖）＆勇者の魔王追跡（ロックオン） -----
const URA_OVER = { speed: 2.5, maxMon: 80, perDig: 2, dm: ['黄金ツルハシ発狂してて草', '壁作りすぎだろｗｗ', 'これ通れるんか！？'],
  kinds: ['lizardman', 'salamander', 'skel', 'deathknight', 'lizard', 'element', 'wyvern'] };
function uraOverdriveStart() {
  const U = G.ura; if (U.gpOver) return;
  U.gpOver = true; U.lockon = true; U.aiT = 0.2;
  banner('⚠️ 魔王移動開始！', '黄金のツルハシが暴走し、追撃ルートに魔物を大量発生させている！', 3);
  msg('⚠️ 魔王移動開始！黄金のツルハシが暴走し、追撃ルートに魔物を大量発生させている！');
  Sound.play('alert'); Sound.play('gyuon'); shake(6, 0.4); G.flashT = 0.35;
  for (let r = 0; r < 2; r++) URA_OVER.dm.forEach((t, i) => dmPush(t, ['#ffd84a', '#ff9a30', '#ffffff'][i], r === 0 ? 1 : 0, 'viewer', true));
  for (const h of allHeroes()) uraLockOn(h, true);
}
// 暴走中の黄金のツルハシ：魔王が歩いた後ろの通路（勇者の追撃ルート）に養分・魔分を急速生成して強い魔物を量産
function uraOverdriveDig() {
  const U = G.ura, B = U.bp; if (!B || !B.trail.length) return false;
  const hi = Math.max(1, B.fi - 1), lo = Math.max(0, B.fi - 16);
  for (let k = 0; k < 12; k++) {
    const c = B.trail[lo + rnd(Math.max(1, hi - lo))]; if (!c) continue;
    const opts = DIRS.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })).filter(q => inB(q.x, q.y) && q.y > 1 && q.x > 0 && q.x < W - 1 && q.y < H - 1 && tile(q.x, q.y).t === 'soil' && !tile(q.x, q.y).src);
    const cell = opts.length ? opts[rnd(opts.length)] : c;
    if (tile(cell.x, cell.y).t === 'soil') { const t = tile(cell.x, cell.y); t.np = 950; t.mp = 950; dig(cell.x, cell.y, true); }
    U.gp = { x: cell.x, y: cell.y, t: 0 };
    fx({ kind: 'aura', x: cell.x, y: cell.y, life: 0.5, c: '#ff4020' }); burst(cell.x, cell.y, ['#ffd84a', '#ff4020', '#fff6a0'], 8);
    let alive = G.monsters.filter(m => !m.dead && m.overSpawn).length;   // 暴走で生まれた魔物の上限（80体）
    if (alive < URA_OVER.maxMon) {
      const back = B.trail[Math.max(0, B.trail.indexOf(c) - 1)] || c;
      const spots = [c, cell, back].filter(q => isPath(q.x, q.y) && !same(q, G.maou));
      for (const q of spots.slice(0, URA_OVER.perDig)) {
        if (alive >= URA_OVER.maxMon) break;
        U.ecoBypass = true;
        const m = spawnMonster(URA_OVER.kinds[rnd(URA_OVER.kinds.length)], q.x, q.y);
        U.ecoBypass = false;
        if (m) { m.overSpawn = true; alive++; }
        if (m && Math.random() < 0.2) makeVariant(m, ['kaii', 'kyoka', 'daten'][rnd(3)]);   // 特殊変異個体も混ざる
      }
    }
    return true;
  }
  return false;
}
function uraLockOn(h, on) {
  if (on) { if (h.carrying) return; h.lockon = true; h.mode = 'bfs'; h.chest = null; h.ignore = null; }
  else h.lockon = false;
}
function uraLockonTick(U) {
  const stop = G.maou.carried && false;
  for (const h of allHeroes()) {
    if (h.carrying || (G.parties.find(p => p.members.includes(h)) || {}).retreating) { h.lockon = false; continue; }
    if (!h.lockon) uraLockOn(h, true);
    if (h.mode !== 'bfs') h.mode = 'bfs';                    // 寄り道・ランダム分岐をやめて、魔王へ最短経路で一直線
    h.chest = null;
  }
}
function drawOverAura(px, py) {
  const t = animClock;
  ctx.fillStyle = `rgba(255,60,20,${0.22 + 0.1 * Math.sin(t * 12)})`; ctx.beginPath(); ctx.arc(px + CS / 2, py + CS / 2 - 6, 20, 0, 6.283); ctx.fill();
  ctx.strokeStyle = (t * 20 | 0) % 2 ? '#ff3020' : '#ffd84a'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) { const a = t * 7 + i * 2.1, x0 = px + CS / 2 + Math.cos(a) * 8, y0 = py + CS / 2 - 6 + Math.sin(a) * 8;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + Math.cos(a) * 8 + 3, y0 + Math.sin(a) * 8 - 3); ctx.lineTo(x0 + Math.cos(a) * 14, y0 + Math.sin(a) * 14); ctx.stroke(); }   // 赤い雷
  ctx.lineWidth = 1;
}

// =====================================================================
//  裏イベント特典の最高峰2人の奥義
//  ・覚醒・銀河配信神ライオネル（光）＝『奥義・銀河超弾幕（アルティメット・ストリーム）』
//  ・真・創世の破壊神（アバター）  ＝『終焉奥義・創世再構築（ビッグバン・リライト）』
//  チャージ → 全画面カットイン（約1.5秒・スロー） → 攻撃＆効果、常時オーラ、図鑑三窓ワイプの専用モーション
// =====================================================================
const ULT = {
  kato: { id: 'u8', name: '奥義・銀河超弾幕（アルティメット・ストリーム）', line: 'お前らの声、全部オレに届いてるぞォォォ！！いけぇぇぇ！！',
    words: ['最強！！', '88888888', '伝説！！', 'うおおおおお！'], dm: ['鳥肌ヤバい', '銀河最強！！', 'これぞ配信神', '画面真っ白で草'],
    every: 20, first: 6, charge: 1.0, cut: 1.5, buff: 12 },
  avatar: { id: 'u9', name: '終焉奥義・創世再構築（ビッグバン・リライト）', line: 'この世界の法則は解析済みだ――すべて無に還し、創り直そう。',
    dm: ['ゲーム壊れたｗｗｗ', 'チートすぎて草', '画面バグったかと思った', 'これぞ創世神', 'バランス崩壊ｗ'],
    every: 24, first: 8, charge: 1.2, cut: 1.5, radius: 14 },
};
const ultKindOf = h => h && (h.type === ULT.kato.id ? 'kato' : h.type === ULT.avatar.id ? 'avatar' : null);
// ----- 毎フレーム -----
function ultTick(dt) {
  if (!G || G.phase !== 'play') return;
  const U = G.ura;
  if (U && U.ultBuffT > 0) U.ultBuffT -= dt;
  for (const h of allHeroes()) {
    const k = ultKindOf(h); if (!k) continue;
    h.ult = k;
    if (k === 'avatar') { h.float = true; h.noWaterSlow = true; }   // 浮遊：罠・泥沼・水場の影響を受けない
    if (k === 'kato') { h.noWaterSlow = true; h.float = true; }
    // 光の残像（ライオネル）
    if (k === 'kato' && h.rx !== undefined) { h.trail = h.trail || []; const last = h.trail[h.trail.length - 1]; if (!last || Math.abs(last.x - h.rx) + Math.abs(last.y - h.ry) > 6) { h.trail.push({ x: h.rx, y: h.ry, t: 0.45 }); if (h.trail.length > 6) h.trail.shift(); } }
    if (h.trail) for (const p of h.trail) p.t -= dt;
    if (h.ultC) {                                              // チャージ中
      h.ultC.t -= dt; h.stun = Math.max(h.stun || 0, 0.2);
      ultChargeParts(h, k, dt);
      if (h.ultC.t <= 0 && !h.ultC.cut) { h.ultC.cut = true; ultCutin(k, h); }
      if (h.ultC.cut) { h.ultC.ct -= dt; if (h.ultC.ct <= 0) { h.ultC = null; k === 'kato' ? katoFire(h) : avatarFire(h); } }
      continue;
    }
    const D = ULT[k];
    h.ultT = (h.ultT === undefined ? D.first : h.ultT) - dt;
    const foes = monstersNear(h.x, h.y, 8).filter(m => !m.dead);
    const trigger = k === 'kato' ? (h.ultT <= 0 && foes.length) || (h.hp < h.maxHp * 0.4 && h.ultT < D.every - 6)
      : (h.ultT <= 0 && foes.length) || (h.ultT < D.every - 6 && foes.some(m => MONSTERS[m.kind].forbidden || (m.variant && SPECIAL[m.variant])));
    if (trigger) { h.ultT = D.every; h.ultC = { t: D.charge, ct: D.cut, cut: false }; Sound.play(k === 'kato' ? 'katoCharge' : 'warp'); if (Sound.duck) Sound.duck(D.charge + D.cut + 0.6); }
  }
  // 文字弾幕ビーム・衝撃波の更新
  if (G.ultBeams) for (let i = G.ultBeams.length - 1; i >= 0; i--) { const b = G.ultBeams[i]; ultBeamStep(b, dt); if (b.dist >= b.max) G.ultBeams.splice(i, 1); }
  if (G.ultRings) for (let i = G.ultRings.length - 1; i >= 0; i--) { const r = G.ultRings[i]; r.t += dt; if (r.t >= r.life) G.ultRings.splice(i, 1); }
  if (G.ultParts) for (let i = G.ultParts.length - 1; i >= 0; i--) { const p = G.ultParts[i]; p.t -= dt; p.x += (p.tx - p.x) * Math.min(1, dt * p.k); p.y += (p.ty - p.y) * Math.min(1, dt * p.k); if (p.t <= 0) G.ultParts.splice(i, 1); }
}
// チャージ：画面のあらゆる方向から粒子が吸い込まれる（ライオネル：光のコメント粒子／アバター：養分・魔分のエネルギー）
function ultChargeParts(h, k, dt) {
  G.ultParts = G.ultParts || [];
  const n = k === 'kato' ? 5 : 4;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, d = (8 + Math.random() * 10) * CS;
    const tx = (h.x + 0.5) * CS, ty = (h.y + 0.3) * CS;
    G.ultParts.push({ x: tx + Math.cos(a) * d, y: ty + Math.sin(a) * d, tx, ty, t: 0.9, k: 3.2,
      c: k === 'kato' ? ['#fff6a0', '#ffd84a', '#ff9ad8', '#8ad8ff', '#a0ffa0'][rnd(5)] : ['#b040ff', '#40f0ff', '#ff40c0', '#2a0a40'][rnd(4)],
      txt: k === 'kato' && Math.random() < 0.25 ? ['w', '8', '草', '！'][rnd(4)] : null });
  }
  if (k === 'avatar') for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = h.x + dx, y = h.y + dy; if (inB(x, y) && tile(x, y).t === 'soil') { const t = tile(x, y); t.np = Math.max(0, t.np - 60 * dt); t.mp = Math.max(0, t.mp - 60 * dt); } }   // ブラックホールのように吸い込む
}
// ----- 全画面カットイン（DOM） -----
function ultCutin(k, h) {
  const D = ULT[k];
  G.slowT = D.cut;                                           // ゲーム進行が一瞬スローに
  if (typeof document === 'undefined' || !document.createElement || !document.body || !document.body.appendChild) return;
  let el = document.getElementById('ultCut');
  if (!el) { el = document.createElement('div'); el.id = 'ultCut'; document.body.appendChild(el); }
  const crack = k === 'avatar' ? `<svg class="uc-crack" viewBox="0 0 100 60" preserveAspectRatio="none">${Array.from({ length: 14 }, (_, i) => { const x = 50 + (Math.random() - 0.5) * 20, y = 30 + (Math.random() - 0.5) * 12, a = i / 14 * 6.283, l = 20 + Math.random() * 40; return `<polyline points="${x},${y} ${x + Math.cos(a) * l * 0.5 + (Math.random() - 0.5) * 6},${y + Math.sin(a) * l * 0.3} ${x + Math.cos(a) * l},${y + Math.sin(a) * l * 0.6}"/>`; }).join('')}</svg>` : '';
  el.className = 'show ' + k;
  el.innerHTML = `<div class="uc-bg"></div>${crack}<div class="uc-parts">${'<i></i>'.repeat(26)}</div>
    <div class="uc-band"><div class="uc-face">${iconHTML('chr:' + D.id, 96)}</div><div class="uc-txt"><div class="uc-name">『${D.name}』</div><div class="uc-line">「${D.line}」</div><div class="uc-who">${dexName(D.id)}</div></div></div>`;
  if (typeof paintIcons === 'function') paintIcons(el);
  if (k === 'avatar') { document.body.classList.add('ultInvert'); setTimeout(() => document.body.classList.remove('ultInvert'), 420); }
  Sound.play(k === 'kato' ? 'evolve' : 'meteor');
  setTimeout(() => { if (el) el.className = ''; }, D.cut * 1000);
  dmPush(D.line, k === 'kato' ? '#ffd84a' : '#40f0ff', 2, 'viewer', true, true);
}
// ----- ライオネル（光）：黄金に輝く特大文字の弾幕ビーム -----
function katoFire(h) {
  const D = ULT.kato; G.ultBeams = G.ultBeams || [];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];   // 斜めのビームはなし（上下左右だけ）
  dirs.forEach(([dx, dy], i) => G.ultBeams.push({ x: h.x, y: h.y, dx, dy, text: D.words[i % D.words.length], dist: 0, max: 16, speed: 18, once: onceSet(), src: h, cell: -1 }));
  G.flashT = 0.6; shake(10, 0.6); hitstop(0.08); Sound.play('zubababa');
  for (const o of allHeroes()) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.6); fx({ kind: 'heal', x: o.x, y: o.y, life: 1 }); }
  if (G.ura) G.ura.ultBuffT = D.buff;                        // 攻撃力・移動速度・生産速度1.5倍（黄金オーラ）
  for (let r = 0; r < 4; r++) D.dm.forEach((t, i) => dmPush(t, ['#ffd84a', '#ffffff', '#ff9ad8', '#8ad8ff'][i], r === 0 ? 2 : r === 1 ? 1 : 0, 'viewer', true));
  emonScene('ultimate', 6, 1);
  msg(`✨ ${dexName(D.id)}の『${D.name}』！ 味方全員が黄金のオーラに包まれた！`);
}
function ultBeamStep(b, dt) {
  b.dist += b.speed * dt;
  const c = Math.floor(b.dist); if (c === b.cell) return; b.cell = c;
  const x = b.x + b.dx * c, y = b.y + b.dy * c; if (!inB(x, y)) { b.dist = b.max; return; }
  (G.wcells ||= []).push({ x, y, s: 'beam', t: 0, life: 0.35, ph: c });
  if (x === G.maou.x && y === G.maou.y && typeof uraMaouHit === 'function') uraMaouHit(true, b.src);   // 移動中の魔王にも命中
  for (const m of monstersOn({ x, y })) if (!m.dead && b.once(m)) {
    const d = Math.round(b.src.atk * 6 + 220);
    m.hp -= d; m.flash = 0.2;                                  // 防御無視の光属性ダメージ
    G.pops.push({ x: (m.x + 0.5) * CS, y: m.y * CS - 4, vx: 0, vy: -150, t: 1.2, text: `${d}!`, color: '#ffe680', big: true, huge: true });
    if (m.hp > 0 && !(MONSTERS[m.kind].horiz && b.dy)) { for (let s = 0; s < 3; s++) { const nx = m.x + b.dx, ny = m.y + b.dy; if (walkable(nx, ny) && !same({ x: nx, y: ny }, G.maou)) { m.x = nx; m.y = ny; } else break; } m.piyo = 1.2; }
  }
}
// ----- 破壊神（アバター）：創世の超新星爆発＆世界の書き換え -----
function avatarFire(h) {
  const D = ULT.avatar; G.ultRings = G.ultRings || [];
  G.ultRings.push({ x: (h.x + 0.5) * CS, y: (h.y + 0.5) * CS, t: 0, life: 1.4, r: D.radius * CS });
  G.ultRings.push({ x: (h.x + 0.5) * CS, y: (h.y + 0.5) * CS, t: -0.15, life: 1.6, r: D.radius * CS * 1.4, alt: true });
  G.flashT = 0.7; shake(16, 0.9); hitstop(0.12); Sound.play('dogoon');
  let hit = 0, purged = 0;
  if (manhattan(G.maou, h) <= D.radius && typeof uraMaouHit === 'function') uraMaouHit(true, h);
  for (const m of G.monsters) {                               // 戦場全体に絶大な無属性ダメージ＋特殊変異の強制解除
    if (m.dead) continue;
    if (m.variant && SPECIAL[m.variant]) { const r = m.hp / Math.max(1, m.maxHp); m.variant = null; applyStats(m); m.hp = Math.max(1, m.maxHp * r); purged++; }
    const d = Math.round(h.atk * 5 + 300); m.hp -= d; m.flash = 0.25; hit++;
    if (manhattan(m, h) <= D.radius) G.pops.push({ x: (m.x + 0.5) * CS, y: m.y * CS - 4, vx: 0, vy: -140, t: 1.1, text: `${d}`, color: '#c0f0ff', big: true });
  }
  // 悪性地形を「無」へ：罠・泥沼・粘液を消す
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = G.map[y][x]; if (Math.abs(x - h.x) + Math.abs(y - h.y) <= D.radius) { if (t.trap) t.trap = null; if (G.slime && G.slime[y]) G.slime[y][x] = 0; } }
  // 壁を破壊するスキル・攻撃はなし（以前の「進軍ルート開通（壁を粉砕）」は廃止）
  for (let r = 0; r < 3; r++) D.dm.forEach((t, i) => dmPush(t, ['#40f0ff', '#ff40c0', '#ffffff', '#b080ff', '#ffd84a'][i], r === 0 ? 2 : r === 1 ? 1 : 0, 'viewer', true));
  emonScene('ultimate', 6, 1);
  msg(`🌌 ${dexName(D.id)}の『${D.name}』！ 魔物${hit}体に直撃${purged ? `・特殊変異${purged}体を浄化` : ''}！`);
}
function ultBreak(x, y) {
  if (!inB(x, y) || y < 1 || x < 1 || x > W - 2 || y > H - 2) return;
  const t = tile(x, y);
  if (t.t !== 'path') { if (!dig(x, y, true)) { t.t = 'path'; t.np = 0; t.mp = 0; } burst(x, y, ['#b040ff', '#40f0ff', '#ffffff'], 6); }
  if (t.trap) t.trap = null;
}
// ----- 描画（ワールド座標） -----
function drawUlts() {
  if (G.ultParts) for (const p of G.ultParts) { ctx.globalAlpha = Math.min(1, p.t * 2); if (p.txt) { ctx.font = 'bold 12px monospace'; ctx.fillStyle = p.c; ctx.fillText(p.txt, p.x, p.y); } else { ctx.fillStyle = p.c; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); } }
  ctx.globalAlpha = 1;
  if (G.ultBeams) for (const b of G.ultBeams) {             // 黄金の特大文字がレーザーとなって飛ぶ
    const x = (b.x + b.dx * b.dist + 0.5) * CS, y = (b.y + b.dy * b.dist + 0.5) * CS;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(b.dy, b.dx));
    ctx.fillStyle = 'rgba(255,230,120,.35)'; ctx.fillRect(-b.dist * CS, -9, b.dist * CS, 18);
    ctx.font = 'bold 26px "DotGothic16",monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 6; ctx.strokeStyle = '#3a1a00'; ctx.strokeText(b.text, 10, 0);
    ctx.fillStyle = (animClock * 12 | 0) % 2 ? '#fff6a0' : '#ffd84a'; ctx.fillText(b.text, 10, 0);
    ctx.restore();
  }
  if (G.ultRings) for (const r of G.ultRings) {             // 超新星爆発の衝撃波
    if (r.t < 0) continue; const k = r.t / r.life, rad = r.r * Math.min(1, k * 1.2);
    ctx.globalAlpha = Math.max(0, 1 - k);
    ctx.lineWidth = r.alt ? 6 : 14; ctx.strokeStyle = r.alt ? '#40f0ff' : '#b040ff';
    ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, 6.283); ctx.stroke();
    if (!r.alt && k < 0.35) { ctx.fillStyle = `rgba(255,255,255,${0.8 - k * 2})`; ctx.beginPath(); ctx.arc(r.x, r.y, rad * 0.5, 0, 6.283); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.lineWidth = 1;
  }
}
// 勇者の背後・足元のオーラ（drawHero から呼ぶ）
function drawUltBack(h, px, py) {
  const k = h.ult, t = animClock;
  if (k === 'kato') {
    if (h.trail) for (const p of h.trail) if (p.t > 0) { ctx.globalAlpha = p.t * 0.9; put(charFrame('hero_' + h.type + '_' + h.rank, 0), Math.round(p.x), Math.round(p.y), CS, !h.faceR); }   // 光の残像
    ctx.globalAlpha = 1;
    // 足元の銀河の魔法陣
    ctx.save(); ctx.translate(px + CS / 2, py + CS - 3); ctx.scale(1, 0.35); ctx.rotate(t * 1.5);
    ctx.strokeStyle = 'rgba(255,216,74,.85)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 22, 0, 6.283); ctx.stroke();
    ctx.strokeStyle = 'rgba(160,120,255,.8)'; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; ctx.moveTo(Math.cos(a) * 22, Math.sin(a) * 22); ctx.lineTo(Math.cos(a + 2.1) * 22, Math.sin(a + 2.1) * 22); } ctx.stroke();
    ctx.restore();
    // 黄金の翼＋後光
    const f = Math.sin(t * 6) * 3;
    ctx.fillStyle = `rgba(255,236,140,${0.35 + 0.15 * Math.sin(t * 4)})`; ctx.beginPath(); ctx.arc(px + CS / 2, py + 8, 15, 0, 6.283); ctx.fill();
    for (const s of [-1, 1]) { ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.moveTo(px + CS / 2 + s * 4, py + 14); ctx.lineTo(px + CS / 2 + s * 22, py - 2 - f); ctx.lineTo(px + CS / 2 + s * 20, py + 8 - f); ctx.lineTo(px + CS / 2 + s * 24, py + 10 - f); ctx.lineTo(px + CS / 2 + s * 8, py + 22); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 1; ctx.stroke(); }
    if (G.ura && G.ura.ultBuffT > 0) { ctx.strokeStyle = `rgba(255,216,74,${0.5 + 0.3 * Math.sin(t * 8)})`; ctx.lineWidth = 2; ctx.strokeRect(px - 2, py - 2, CS + 4, CS + 4); ctx.lineWidth = 1; }
  } else if (k === 'avatar') {
    // 足元：宇宙とデジタルグリッドが混ざった紫黒のオーラ
    ctx.save(); ctx.translate(px + CS / 2, py + CS - 2); ctx.scale(1, 0.38);
    ctx.fillStyle = 'rgba(30,0,50,.75)'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, 6.283); ctx.fill();
    ctx.strokeStyle = 'rgba(64,240,255,.7)'; ctx.lineWidth = 1; for (let i = -20; i <= 20; i += 8) { ctx.beginPath(); ctx.moveTo(i, -22); ctx.lineTo(i, 22); ctx.moveTo(-22, i); ctx.lineTo(22, i); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,64,192,.8)'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, 6.283); ctx.stroke();
    ctx.restore();
    // 背後で回転する6つの幾何学プリズム
    for (let i = 0; i < 6; i++) {
      const a = t * 1.6 + i / 6 * 6.283, cx = px + CS / 2 + Math.cos(a) * 20, cy = py + 10 + Math.sin(a) * 9;
      ctx.fillStyle = i % 2 ? '#40f0ff' : '#ff40c0'; ctx.beginPath(); ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 4, cy); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx - 4, cy); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#1a0030'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  if (h.ultC) {                                               // チャージ中：重力球（アバター）／黄金と虹の渦（ライオネル）
    const r = 10 + (1 - Math.max(0, h.ultC.t)) * 14 + Math.sin(t * 20) * 2;
    if (k === 'avatar') { ctx.fillStyle = 'rgba(20,0,30,.85)'; ctx.beginPath(); ctx.arc(px + CS / 2, py - 8, r, 0, 6.283); ctx.fill(); ctx.strokeStyle = '#b040ff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = 'rgba(64,240,255,.8)'; ctx.lineWidth = 1; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + t * 2; ctx.beginPath(); ctx.moveTo(px + CS / 2 + Math.cos(a) * r * 1.4, py - 8 + Math.sin(a) * r * 1.4); ctx.lineTo(px + CS / 2 + Math.cos(a + 0.8) * r * 2.2, py - 8 + Math.sin(a + 0.8) * r * 2.2); ctx.stroke(); } }
    else { for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + t * 6, rr = r * 1.6; ctx.fillStyle = ['#ffd84a', '#ff9ad8', '#8ad8ff', '#a0ffa0'][i % 4]; ctx.fillRect(px + CS / 2 + Math.cos(a) * rr - 2, py + 10 + Math.sin(a) * rr - 2, 4, 4); } }
  }
}
// 浮遊（アバター・ライオネル）：地面からわずかに浮く
const ultFloat = h => h && h.float ? 5 + Math.sin(animClock * 3 + (h.uid || 0)) * 2 : 0;
// ----- 図鑑三窓ワイプ：専用モーション -----
function pvUltProfile(id) {
  if (id === 'u8') return { ult: 'kato', texts: ['黄金の翼と光の残像をまとい、地形も泥沼も無視して浮遊移動', '光のコメント粒子をマイクで吸収し、回復・強化オーラを展開', '奥義・銀河超弾幕：黄金の文字弾幕ビームで敵を吹き飛ばす'] };
  if (id === 'u9') return { ult: 'avatar', texts: ['6つのプリズムを回しながら浮遊し、罠・泥沼・水場を無視して進む（壁は通れない）', '濃い魔分ブロックや毒沼を光の粒子に分解して吸収', '創世再構築：紫黒のビッグバン衝撃波で周りの魔物を吹き飛ばす（壁は壊さない）'] };
  return null;
}
function pvUlt(g, P, t, i) {
  const C = PV.C, k = t % PV.LOOP, kato = P.ult === 'kato', me = P.sprite;
  const glow = (x, y, rad, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill(); };
  const prisms = (cx, cy) => { for (let j = 0; j < 6; j++) { const a = t * 2 + j / 6 * 6.283, x = cx + Math.cos(a) * 16, y = cy + Math.sin(a) * 7; g.fillStyle = j % 2 ? '#40f0ff' : '#ff40c0'; g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x + 3, y); g.lineTo(x, y + 4); g.lineTo(x - 3, y); g.closePath(); g.fill(); } };
  const wings = (x, y) => { for (const s of [-1, 1]) { g.fillStyle = '#ffd84a'; g.beginPath(); g.moveTo(x + 12 + s * 3, y + 10); g.lineTo(x + 12 + s * 16, y - 2 - Math.sin(t * 6) * 2); g.lineTo(x + 12 + s * 17, y + 8); g.closePath(); g.fill(); } glow(x + 12, y + 6, 10, 'rgba(255,236,140,.35)'); };
  if (i === 0) {                                              // ① 動き方：浮遊して地形を無視、高速移動
    pvBg(g, [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]], [[2, 1], [3, 1]]);
    if (!kato) { g.fillStyle = '#6a4a20'; g.fillRect(2 * C + 4, 1 * C + 18, C * 2 - 8, 6); pvTxt(g, '泥沼', 3 * C, 1 * C + 30, '#e0c080', 8); }   // アバター：泥沼の上を浮いて進む（壁は通れない）
    if (kato) { g.fillStyle = '#6a4a20'; g.fillRect(2 * C + 4, 1 * C + 18, C * 2 - 8, 6); pvTxt(g, '泥沼', 3 * C, 1 * C + 30, '#e0c080', 8); }
    const q = Math.min(1, k / 3.2), x = lerp(-0.2, 5, q) * C, y = 1 * C - 6 + Math.sin(t * 4) * 3;
    for (let j = 1; j <= 4; j++) pvSpr(g, me, x - j * 9, y, 0, C, false, kato ? 0.35 - j * 0.07 : 0.18);   // 残像
    if (kato) wings(x, y); else { glow(x + 12, y + 26, 10, 'rgba(40,0,60,.6)'); prisms(x + 12, y + 8); }
    pvSpr(g, me, x, y, (t * 6) | 0);
    pvTxt(g, kato ? '浮遊・高速移動' : '浮遊して泥沼を無視！', 3 * C, 3.7 * C, kato ? '#ffe080' : '#80f0ff', 10);
  } else if (i === 1) {                                       // ② 捕食・生態
    pvBg(g, [[1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [4, 2]], null);
    const cx = 2.5 * C, cy = 1.5 * C;
    if (kato) {
      for (let j = 0; j < 10; j++) { const a = j / 10 * 6.283 + t, d = 60 * (1 - ((k * 0.6 + j / 10) % 1)); g.fillStyle = ['#ffd84a', '#ff9ad8', '#8ad8ff'][j % 3]; g.font = 'bold 9px monospace'; g.fillText(['8', 'w', '草', '！'][j % 4], cx + 12 + Math.cos(a) * d, cy + 12 + Math.sin(a) * d); }
      wings(cx, cy); pvSpr(g, me, cx, cy, (t * 4) | 0);
      pvSpr(g, 'hero_warrior_0', 0.6 * C, 2 * C, 0, 22); pvSpr(g, 'hero_mage_0', 4.2 * C, 2 * C, 0, 22);
      if (k > 2.5) { for (const ax of [0.6 * C + 11, 4.2 * C + 11]) { g.strokeStyle = `rgba(255,216,74,${0.5 + 0.4 * Math.sin(t * 10)})`; g.lineWidth = 2; g.strokeRect(ax - 13, 2 * C - 2, 26, 26); } pvTxt(g, 'HP回復・強化オーラ！', 3 * C, 3.7 * C, '#ffe080', 10); }
      else pvTxt(g, 'コメント粒子を吸収', 3 * C, 3.7 * C, '#ffe080', 10);
    } else {
      const blocks = [[0.4, 0.4, '#8a40c0'], [4.6, 0.4, '#8a40c0'], [0.4, 2.6, '#406a30'], [4.6, 2.6, '#406a30']];
      for (const [bx, by, col] of blocks) { const q = Math.max(0, Math.min(1, (k - 1) / 2)); g.globalAlpha = 1 - q; g.fillStyle = col; g.fillRect(bx * C, by * C, C * 0.9, C * 0.9); g.globalAlpha = 1;
        for (let j = 0; j < 4; j++) { const p = (k * 0.8 + j / 4) % 1; g.fillStyle = j % 2 ? '#40f0ff' : '#ff40c0'; g.fillRect(lerp(bx * C + 12, cx + 12, p), lerp(by * C + 12, cy + 12, p), 3, 3); } }
      glow(cx + 12, cy + 26, 10, 'rgba(40,0,60,.6)'); prisms(cx + 12, cy + 8); pvSpr(g, me, cx, cy - 4, (t * 4) | 0);
      pvTxt(g, '魔分・毒沼を分解して吸収', 3 * C, 3.7 * C, '#80f0ff', 10);
    }
  } else {                                                    // ③ 攻撃・特技
    pvBg(g, [[0, 2], [1, 2], [2, 2], [3, 2], [4, 2]], null);
    const foe = [4.6 * C, 2 * C], hitT = k > 2.4 && k < 3.6, mx = 0.6 * C, my = 2 * C;
    if (kato) wings(mx, my); else { glow(mx + 12, my + 26, 10, 'rgba(40,0,60,.6)'); prisms(mx + 12, my + 8); }
    pvSpr(g, me, mx, my - (k > 0.6 && k < 1.6 ? 6 : 0), (t * 4) | 0);
    if (k > 0.6 && k < 1.6) pvTxt(g, kato ? 'マイクを天へ！' : '重力球チャージ…', 2.6 * C, 1 * C, kato ? '#ffe080' : '#c080ff', 10);
    if (k > 1.6 && k < 2.1) {                                   // ミニカットイン閃光
      g.fillStyle = kato ? 'rgba(255,240,180,.85)' : 'rgba(10,0,20,.9)'; g.fillRect(0, 0, 6 * C, 4 * C);
      g.fillStyle = kato ? '#ffd84a' : '#40f0ff'; g.fillRect(0, 1.4 * C, 6 * C, 1.2 * C);
      pvTxt(g, kato ? '銀河超弾幕！' : '創世再構築！', 3 * C, 2.1 * C, kato ? '#7a3a00' : '#ff40c0', 13);
    }
    if (k >= 2.1 && k < 3.6) {
      if (kato) { const q = (k - 2.1) / 1.2; ['最強！！', '8888！'].forEach((s, j) => { g.font = 'bold 13px monospace'; g.lineWidth = 3; g.strokeStyle = '#3a1a00'; const x = lerp(mx + C, 6.4 * C, q) - j * 40, y = my + 8 + j * 12; g.strokeText(s, x, y); g.fillStyle = '#ffe680'; g.fillText(s, x, y); }); }
      else { const r = (k - 2.1) * 80; g.strokeStyle = '#b040ff'; g.lineWidth = 6; g.beginPath(); g.arc(mx + 12, my + 12, r, 0, 6.283); g.stroke(); g.strokeStyle = '#40f0ff'; g.lineWidth = 2; g.beginPath(); g.arc(mx + 12, my + 12, r * 0.8, 0, 6.283); g.stroke(); if (k < 2.6) { g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(mx + 12, my + 12, r * 0.4, 0, 6.283); g.fill(); } }
    }
    const fx2 = hitT ? (k - 2.4) * 40 : 0;
    if (k < 3.8) pvSpr(g, 'moss', foe[0] + fx2, foe[1] - (hitT ? Math.sin((k - 2.4) * 3) * 10 : 0), 0, C, true, hitT ? 0.7 : 1);
    if (hitT) pvTxt(g, kato ? '吹き飛ばし！' : '衝撃波で吹き飛ばし！', 3 * C, 3.7 * C, kato ? '#ffe080' : '#ff80e0', 11);
  }
}
window.__ult = { ULT, fire: (k) => { const h = allHeroes().find(o => ultKindOf(o) === k); if (h) { h.ultT = 0; h.ultC = { t: ULT[k].charge, ct: ULT[k].cut, cut: false }; } return !!h; }, cut: (k) => ultCutin(k, null) };

// =====================================================================
//  本家風の強化システム：掘りパワーを消費して系統・ツルハシ・衝撃波をレベルアップ
//  ・必要掘りパワーはレベルごとに段階的に増える（系統ごとに1.0〜1.5倍）
//  ・ステージクリア時：残った掘りパワー×節約ランク倍率＋節約ボーナス＋撃退・生態系ボーナス
//  ・同じ章の中は引き継ぎ、新章でリセット（章ごとの配布は前章より50%多い）
//  ・強化リセット：その章で使った掘りパワーを100%返還してLv.1へ
// =====================================================================
const POW_COST = [100, 250, 500, 1000, 1800, 3000, 4500, 6500, 9000];   // Lv1→2 … Lv9→10
const POW_MUL = { moss: 1.0, bug: 1.0, lizard: 1.3, mana: 1.3, turtle: 1.2, aqua: 1.4, dragon: 1.6, pick: 1.0, shock: 1.1, lure: 2.0 };
const POW_MAX = id => EVO[id] ? (typeof twistMaxLv === 'function' && twistMaxLv(id) !== null ? twistMaxLv(id) : 9) : id === 'lure' ? 1 : 2;   // 誘導ツルハシは「なし／あり」の2段階                     // 系統はLv10、ツルハシ・衝撃波はLv3まで
const powCost = (id, lv) => Math.round(POW_COST[lv] * (POW_MUL[id] || 1.0) / 10) * 10;
const POW_LV_NOTE = ['基本ステータス・繁殖力アップ', '上位種への進化・変異率アップ', '特技の威力・範囲強化', '最上位種・特殊変異解禁率アップ', 'さらに上位の種へ', '伝説級の種へ', '伝説級の種へ', '神話級の種へ', '頂点の種へ'];
const SAVE_RANKS = [
  { min: 0.7, rank: 'S', name: 'エコの達人', mul: 1.5, bonus: 150, col: '#ffd84a' },
  { min: 0.5, rank: 'A', name: 'やりくり上手', mul: 1.3, bonus: 80, col: '#70e0ff' },
  { min: 0.3, rank: 'B', name: '標準的', mul: 1.15, bonus: 30, col: '#a0ff90' },
  { min: -1, rank: 'C', name: '力技', mul: 1.0, bonus: 0, col: '#c0b8d0' },
];
const SAVE_S_DM = ['掘りパワー残しすぎだろｗｗｗ', '省エネの鬼', '天才のダンジョン設計', '88888888'];
const CHAPTER_POW_BASE = 200;                               // 章の開始時に配る掘りパワー（前章より50%多く）
const chapterPow = ci => Math.round(CHAPTER_POW_BASE * Math.pow(CHAPTER_BP_GROWTH, Math.max(0, ci)));
// ステージ開始時の掘りパワーと撃退数を記録（節約率の計算用）
function powStageStart() { G.stagePow0 = Math.max(1, G.power); G.kill0 = (G.stats && G.stats.killed) || 0; }
// クリア時：残った掘りパワーを節約ランクで強化用ポイントへ変換
function powSavingsOnClear() {
  const left = Math.max(0, Math.round(G.power)), base = G.stagePow0 || INITIAL_POWER, ratio = left / base;
  const R = SAVE_RANKS.find(r => ratio >= r.min);
  const kills = Math.max(0, ((G.stats && G.stats.killed) || 0) - (G.kill0 || 0));
  const alive = G.monsters.filter(m => !m.dead).length;
  const killBonus = kills * 15, ecoBonus = Math.min(150, alive * 3);
  const conv = Math.round(left * R.mul);
  G.power = conv + R.bonus + killBonus + ecoBonus;
  G.saveRes = { left, base, ratio, R, conv, extra: conv - left, killBonus, ecoBonus, kills, alive, total: G.power };
  msg(`節約評価 ${R.rank}（${R.name}）：残り掘りパワー${left}（${Math.round(ratio * 100)}%）→ ${G.power}（節約ボーナス+${conv - left + R.bonus}・撃退+${killBonus}・生態系+${ecoBonus}）`);
  if (R.rank === 'S') { SAVE_S_DM.forEach((t, i) => dmPush(t, ['#ffd84a', '#70e0ff', '#ffffff', '#ff9ad8'][i], i === 0 ? 1 : 0, 'viewer', true)); Sound.play('sss'); }
}
// 強化（レベルアップ）
function powBuy(id, opt) {
  const lv = upgradeLevel(id); if (lv >= POW_MAX(id)) return false;
  const cost = powCost(id, lv);
  if (G.power < cost) { if (!opt || !opt.hold) Sound.play('puzzled'); return false; }
  if (EVO[id] && typeof twistFixed === 'function' && twistFixed(id)) return false;   // 章の特色で固定された系統
  G.power -= cost;
  G.powSpent = G.powSpent || {}; G.powSpent[id] = (G.powSpent[id] || 0) + cost;
  if (id === 'pick') G.pickLv++; else if (id === 'shock') G.shockLv++; else if (id === 'lure') G.lureLv = (G.lureLv | 0) + 1;
  else { G.levels[id]++; dexUnlock(EVO[id].tree[G.levels[id]]); }
  syncSkills();
  G.lastEvo = id;
  const nlv = upgradeLevel(id), ms = powMilestone(id, nlv);
  if (ms) { G.powNewBadge = id + ':' + nlv; G.toast = { text: `${ms.t}（${EVO[id] ? EVO[id].name : id === 'pick' ? 'ツルハシ' : id === 'lure' ? '誘導ツルハシ' : '衝撃波'}${id === 'lure' ? '' : ` Lv.${nlv + 1}`}）`, t: 2.2 }; }
  const p = opt && opt.pitch || 1;
  Sound.play('gakin', p); if (!opt || !opt.hold) setTimeout(() => Sound.play(EVO[id] ? 'evolve' : 'card'), 120);
  else if (ms) setTimeout(() => Sound.play('card'), 90);
  showOverlay();
  return true;
}
const powSpentTotal = () => Object.values(G.powSpent || {}).reduce((a, b) => a + b, 0);
// 強化リセット：その章で使った掘りパワーを全額返還し、すべてLv.1へ
function powRefund() {
  const total = powSpentTotal(); if (total <= 0) return;
  G.power += total; G.powSpent = {};
  for (const g in G.levels) G.levels[g] = 0;
  G.pickLv = 0; G.shockLv = 0; G.lureLv = 0; syncSkills();
  G.lastEvo = null; G.powConfirm = false;
  Sound.play('rewind'); setTimeout(() => Sound.play('coin'), 380);
  msg(`強化をリセット！ 掘りパワー${total}を全額返還しました（図鑑・解放キャラはそのまま）。`);
  showOverlay();
}
// ----- 強化画面 -----
function powSavingsHTML() {
  const S = G.saveRes; if (!S) return '';
  const R = S.R, first = !S.stamped;
  if (first) { S.stamped = true; setTimeout(() => { Sound.play('stamp'); if (R.rank === 'S') setTimeout(() => Sound.play('coin'), 260); }, 330); }
  return `<div class="pw-save rank-${R.rank}${first ? ' stamping' : ''}"><div class="pw-rank" style="--rc:${R.col}"><b>${R.rank}</b><small>${R.name}</small></div>
    <div class="pw-rows"><div><span>掘りパワー節約評価</span><b style="color:${R.col}">${R.rank}ランク（残存率 ${S.ratio > 1 ? "100%超" : Math.round(S.ratio * 100) + "%"}）</b></div>
      <div><span>残存掘りパワー</span><b>${S.left}</b></div>
      <div><span>節約ボーナス（×${R.mul}${R.bonus ? `＋${R.bonus}` : ''}）</span><b>+${S.extra + R.bonus}</b></div>
      <div><span>撃退ボーナス（${S.kills}人）／生態系ボーナス（${S.alive}体）</span><b>+${S.killBonus}／+${S.ecoBonus}</b></div></div></div>`;
}
function powUpgradeHTML() {
  const ch = chapterOf(G.stageIdx), nch = chapterOf(G.stageIdx + 1), pow = Math.round(G.power), spent = powSpentTotal();
  const card = (id, name, icon, curName, nextName, note) => {
    const fixed = typeof twistFixed === 'function' && EVO[id] && twistFixed(id);   // 章の特色で新種に固定された系統は強化できない
    const lv = upgradeLevel(id), max = fixed || lv >= POW_MAX(id), cost = max ? 0 : powCost(id, lv), ok = !max && pow >= cost;
    return `<div class="pw-card ${ok ? 'ok' : max ? 'max' : 'poor'} ${G.lastEvo === id ? 'flash' : ''}" ${EVO[id] ? `data-powdex="${typeof twistKindAt === 'function' ? twistKindAt(id, lv) : EVO[id].tree[lv]}"` : ''}>
      <div class="pw-ic">${icon}</div>
      <div class="pw-mid"><b>${name}</b><span class="pw-lv">Lv.${lv + 1}<small> / ${POW_MAX(id) + 1}</small></span>
        <small class="pw-note" title="${note}">${note}</small></div>
      <div class="pw-buy">${max ? `<button disabled>${fixed ? '固定' : 'MAX'}</button>` : `<button data-act="pbuy:${id}" ${ok ? '' : 'disabled'}>Lv.${lv + 2}へ<br><b>${cost.toLocaleString()}</b>${ok ? '' : `<em>あと${(cost - pow).toLocaleString()}不足</em>`}</button>`}
</div>
      <div class="pw-row2">${EVO[id] ? powEvoRowHTML(id, lv) : `<span class="pw-evo pw-now">${curName}${nextName ? `<em>▶</em>${nextName}` : '<em class="mx">MAX</em>'}</span>`}${EVO[id] ? `<button class="pw-dex" data-act="pdex:${typeof twistKindAt === 'function' ? twistKindAt(id, lv) : EVO[id].tree[lv]}" title="図鑑で詳しく（カード長押しでも開けます）">📖 図鑑</button>` : ''}</div>
      <div class="pw-row3">${powBadgesHTML(id, lv)}<div class="pw-gauge" title="Lv.${lv + 1} / ${POW_MAX(id) + 1}"><i style="width:${Math.round((lv + 1) / (POW_MAX(id) + 1) * 100)}%"></i>${Array.from({ length: POW_MAX(id) }, (_, k) => `<s style="left:${Math.round((k + 1) / (POW_MAX(id) + 1) * 100)}%"></s>`).join('')}</div></div></div>`;
  };
  const evo = Object.keys(EVO).filter(g => !EVO[g].fixed).map(g => { const E = EVO[g], lv = G.levels[g], tk = l => typeof twistKindAt === 'function' ? twistKindAt(g, l) : E.tree[l], cur = tk(lv), nx = lv < 9 ? tk(lv + 1) : null;
    return card(g, E.name, iconHTML('chr:' + cur, 56), MONSTERS[cur].name, nx ? MONSTERS[nx].name : '', lv < 9 ? POW_LV_NOTE[lv] : '最大まで成長'); }).join('');
  const pick = card('pick', 'ツルハシ強化', '<i class="pw-emo">⛏️</i>', `補充 +${PICK_BONUS[G.pickLv]}`, G.pickLv < 2 ? `+${PICK_BONUS[G.pickLv + 1]}` : '', '次ステージ開始時の掘りパワー補充');
  const lure = card('lure', '誘導ツルハシ', '<i class="pw-emo">🧲</i>', G.lureLv ? '使える' : 'なし', G.lureLv ? '' : '解禁', '通路をタップすると周り4マスの魔物が集まる（下の「誘導」ボタン）');
  const shock = card('shock', '魔王の衝撃波', '<i class="pw-emo">💥</i>', `CT ${SHOCK_CD[G.shockLv]}秒`, G.shockLv < 2 ? `${SHOCK_CD[G.shockLv + 1]}秒` : '', 'クールタイム短縮');
  const bonus = Math.round(PICK_BONUS[G.pickLv] * DIFF().refill);
  const confirm = G.powConfirm ? `<div class="pw-confirm"><div class="pw-cbox"><p>現在の強化レベルをすべて Lv.1 に戻し、消費した掘りパワー（合計 <b>${spent.toLocaleString()}Pt</b>）を全額返還しますか？</p>
    <div class="menu"><button data-act="prefundYes" class="yes">はい（リセットする）</button><button data-act="prefundNo">いいえ</button></div></div></div>` : '';
  return `<div class="pw-wrap"><div class="pw-top">${newsStripHTML()}<h2>${STAGES[G.stageIdx].boss ? 'BOSS' : 'STAGE'} ${G.stageIdx + 1} CLEAR!<span class="pw-sep">　</span><span class="pw-sub">モンスター強化</span></h2>
    ${powSavingsHTML()}
    <div class="pw-head"><div class="pw-have">所持掘りパワー <b>${pow.toLocaleString()}</b></div>
      <button class="pw-reset" data-act="prefund" ${spent > 0 ? '' : 'disabled'}>🔄 強化リセット（掘りパワー全額返還${spent ? `：${spent.toLocaleString()}` : ''}）</button></div>
    <p class="center small">掘りパワーで強化します。残りは次のステージにそのまま持ち越し（新章ではリセット）。系統をタップ長押し・📖で図鑑と三窓ワイプを確認できます</p>
    </div><div class="pw-grid">${evo}${pick}</div>${typeof apexSectionHTML === 'function' ? apexSectionHTML() : ''}
    <div class="pw-foot">${G.veterans.length ? `<p class="warn center">⚠ 生還した勇者 ${G.veterans.length}人が、レベルアップして戻ってきます。</p>` : ''}
    ${nch !== ch ? `<p class="center chapter">次は <b>${CHAPTERS[nch].name}</b>。新章ではレベルと掘りパワーがリセットされ、掘りパワー <b>${(Math.round(INITIAL_POWER * DIFF().power) + chapterPow(nch)).toLocaleString()}</b> から始まります。</p>` : ''}
    <div class="menu pw-nextrow">${typeof gloryRegButtonHTML === 'function' ? gloryRegButtonHTML() : ''}<button data-act="next">${nch !== ch ? `${CHAPTERS[nch].name.split(' ')[0]}へ進む` : `次のステージへ（掘りパワー +${bonus}）`}</button></div></div></div>${confirm}${typeof gloryRegFormHTML === 'function' ? gloryRegFormHTML() : ''}`;
}
// 図鑑で詳しく（強化画面から）：図鑑を開いてその魔物の詳細ポップアップへ
function powOpenDex(id) {
  if (!id || !DEX.some(d => d.id === id)) return;
  openDex();
  setTimeout(() => { if (typeof dexOpenPop === 'function') dexOpenPop(id); }, 60);
}
window.__pow = { powCost, buy: id => powBuy(id), refund: () => powRefund(), savings: () => powSavingsOnClear(), chapterPow };
// ----- 進化前後アイコン（発見済みはカラー、未発見はシルエット）＆節目レベル解禁バッジ -----
const POW_MILESTONES = { 2: '✨ 新種解禁！', 4: '🔥 特殊変異率UP！', 6: '👑 伝説級解禁！', 9: '🌟 頂点到達！' };
const POW_MILESTONES_SUB = { 1: '⛏️ 補充量UP！', 2: '💎 最大強化！' };
const POW_MILESTONES_SHOCK = { 1: '⚡ CT短縮！', 2: '💎 最大強化！' };
const POW_MILESTONES_LURE = { 1: '🧲 誘導解禁！' };
const powMsTbl = id => EVO[id] ? POW_MILESTONES : id === 'shock' ? POW_MILESTONES_SHOCK : id === 'lure' ? POW_MILESTONES_LURE : POW_MILESTONES_SUB;
const powMilestone = (id, lv) => { const t = powMsTbl(id)[lv]; return t ? { t } : null; };
function powBadgesHTML(id, lv) {
  const tbl = powMsTbl(id);
  const got = Object.keys(tbl).map(Number).filter(k => k <= lv);
  if (!got.length) { const nx = Object.keys(tbl).map(Number).find(k => k > lv); return nx !== undefined ? `<span class="pw-badges"><span class="pw-bdg next">Lv.${nx + 1}：${tbl[nx]}</span></span>` : ''; }
  return `<span class="pw-badges" title="${got.map(k => tbl[k]).join(' ')}">${got.slice(-2).map(k => `<span class="pw-bdg ${G.powNewBadge === id + ':' + k ? 'new' : ''}">${tbl[k]}</span>`).join('')}</span>`;
}
function powEvoRowHTML(id, lv) {
  const tk = (g, l) => typeof twistKindAt === 'function' ? twistKindAt(g, l) : EVO[g].tree[l];   // 章の特色：Lv2・亜種・新種の姿で表示
  const E = EVO[id], cur = tk(id, lv), nx0 = lv < 9 ? tk(id, lv + 1) : null, nx = nx0 === cur ? null : nx0, known = nx && dex.has(nx);
  if (typeof twistFixed === 'function' && twistFixed(id)) return `<span class="pw-evo"><span class="pw-ei" title="${MONSTERS[cur].name}">${iconHTML('chr:' + cur, 30)}</span><small class="pw-nx">この章は${NM_CATS[MONSTERS[cur].nm].name}「${MONSTERS[cur].name}」で固定</small></span>`;
  return `<span class="pw-evo"><span class="pw-ei" title="${MONSTERS[cur].name}">${iconHTML('chr:' + cur, 30)}</span>${nx ? `<em>▶</em><span class="pw-ei ${known ? '' : 'sil'}">${iconHTML('chr:' + nx, 30)}</span><small class="pw-nx ${known ? '' : 'unk'}">${known ? MONSTERS[nx].name : '？？？'}</small>` : '<em class="mx">MAX</em>'}</span>`;
}
// ----- 長押し連続レベルアップ（0.35秒ホールドで、掘りパワーが続く限り連続強化。音程が少しずつ上がる） -----
const POW_HOLD = { ms: 350, step: 170, minStep: 80 };
const powHold = { id: null, t: 0, n: 0, fired: false, x: 0, y: 0 };
function powHoldStop() { clearTimeout(powHold.t); powHold.t = 0; powHold.id = null; document.querySelectorAll && document.querySelectorAll('.pw-card.holding').forEach(c => c.classList.remove('holding')); }
function powHoldEnd() { const n = powHold.n; powHoldStop(); powHold.n = 0; if (n > 1) { setTimeout(() => Sound.play('evolve'), 60); G.toast = { text: `⚡ 連続レベルアップ ×${n}！`, t: 1.8 }; } }
function powHoldStep() {
  const id = powHold.id; if (!id || G.phase !== 'upgrade' || G.powConfirm) return powHoldStop();
  const ok = powBuy(id, { hold: true, pitch: Math.min(2.4, 1 + powHold.n * 0.09) });
  if (!ok) { if (powHold.n === 0) Sound.play('puzzled'); return powHoldEnd(); }
  powHold.n++;
  const c = document.querySelector(`.pw-card [data-act="pbuy:${id}"]`); if (c) c.closest('.pw-card').classList.add('holding');
  powHold.t = setTimeout(powHoldStep, Math.max(POW_HOLD.minStep, POW_HOLD.step - powHold.n * 12));
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('pointerdown', e => {
    powHold.fired = false;
    const b = e.target && e.target.closest && e.target.closest('[data-act^="pbuy:"]'); if (!b || b.disabled || G.phase !== 'upgrade') return;
    powHoldStop(); powHold.fired = false; powHold.n = 0; powHold.x = e.clientX; powHold.y = e.clientY;
    const id = b.dataset.act.slice(5);
    powHold.t = setTimeout(() => { powHold.fired = true; powHold.id = id; powHoldStep(); }, POW_HOLD.ms);
  }, true);
  document.addEventListener('pointermove', e => { if (powHold.t && !powHold.fired && Math.hypot(e.clientX - powHold.x, e.clientY - powHold.y) > 12) powHoldStop(); }, true);
  ['pointerup', 'pointercancel'].forEach(ev => document.addEventListener(ev, () => { if (powHold.t || powHold.id) powHoldEnd(); }, true));
  // 長押しで連続強化したあとの「指を離したクリック」は1回分の強化にしない
  document.addEventListener('click', e => { if (powHold.fired && e.target.closest && e.target.closest('#overlay')) { powHold.fired = false; e.stopPropagation(); e.preventDefault(); } }, true);
}
window.__pow.hold = { start: id => { powHold.n = 0; powHold.fired = true; powHold.id = id; powHoldStep(); }, stop: () => powHoldStop(), state: () => ({ ...powHold }) };

// =====================================================================
//  生態系シナジー（コンボ）：条件を満たすと自動発動し、画面右端（ログの上）に小さなバッジを出す
//  ・食物連鎖：コケ系・ムシ系・トカゲ系が同時に一定数以上 → 全魔物の繁殖速度 +15%
//  ・魔界の共鳴：特殊変異（怪異・凶禍・堕天）または禁断合体個体が2体以上 → 勇者全体の攻撃力 -10%
//  ・水陸両用：水棲系と地上系が同時に活躍 → 魔分・養分の生成効率 +20%
//  判定は0.5秒ごと。条件が外れても2秒は維持（チラつき防止）
// =====================================================================
const ECO_COMBO = {
  chain: { name: '食物連鎖コンボ', icon: '🌿', eff: '繁殖速度 +15%', col: '#8be070', mul: 1.15, need: { moss: 6, bug: 3, lizard: 2 } },
  reso:  { name: '魔界の共鳴コンボ', icon: '🔮', eff: '勇者の攻撃力 -10%', col: '#c070ff', mul: 0.9, need: 2 },
  amphi: { name: '水陸両用コンボ', icon: '🌊', eff: '魔分・養分 +20%', col: '#60c8ff', mul: 1.2, needAqua: 3, needLand: 6 },
};
const ECO_COMBO_DM = { chain: ['食物連鎖きたああ', '生態系が回ってる！'], reso: ['魔界が共鳴してる…', '勇者弱体化きた'], amphi: ['水陸両用コンボ！', '魔分ザクザク'] };
const ECO_RESO_VARIANTS = new Set(['kaii', 'kyoka', 'daten']);
const ecoAmphiRoll = () => !!(G.eco && G.eco.amphi) && Math.random() < ECO_COMBO.amphi.mul - 1;
function ecoComboCheck(C) {
  const c = C.cnt || {}, nd = ECO_COMBO.chain.need;
  const chain = (c.moss || 0) >= nd.moss && (c.bug || 0) >= nd.bug && (c.lizard || 0) >= nd.lizard;
  let rs = 0;
  for (const m of G.monsters) if (!m.dead && (ECO_RESO_VARIANTS.has(m.variant) || (MONSTERS[m.kind] && MONSTERS[m.kind].forbidden))) { if (++rs >= ECO_COMBO.reso.need) break; }
  const aqua = (c.aqua || 0) + (c.turtle || 0), land = (c.moss || 0) + (c.bug || 0) + (c.lizard || 0) + (c.mana || 0);
  return { chain, reso: rs >= ECO_COMBO.reso.need, amphi: aqua >= ECO_COMBO.amphi.needAqua && land >= ECO_COMBO.amphi.needLand };
}
function ecoComboTick(C, dt) {
  if (!G.eco) G.eco = { chain: false, reso: false, amphi: false, t: 0, off: {} };
  const E = G.eco;
  if (G.phase !== 'play') { if (E.chain || E.reso || E.amphi) { E.chain = E.reso = E.amphi = false; ecoComboRender(); } return; }
  E.t -= dt; if (E.t > 0) return; E.t = 0.5;
  const now = ecoComboCheck(C);
  let changed = false;
  for (const k in ECO_COMBO) {
    if (now[k]) { E.off[k] = 0; if (!E[k]) { E[k] = true; changed = true; ecoComboFire(k); } }
    else if (E[k]) { E.off[k] = (E.off[k] || 0) + 0.5; if (E.off[k] >= 2) { E[k] = false; changed = true; } }
  }
  if (changed) ecoComboRender();
  ecoComboPlace();
}
function ecoComboFire(k) {
  const D = ECO_COMBO[k];
  G.ecoFired = (G.ecoFired || 0) + 1;
  Sound.play('combo2');
  msg(`生態系コンボ発動！ ${D.icon}${D.name}：${D.eff}`);
  const dm = ECO_COMBO_DM[k]; if (dm && typeof dmPush === 'function') dmPush(dm[rnd(dm.length)], D.col, 0, 'viewer', true);
  G.ecoNew = k;
}
// ----- バッジ（画面右端・ログの上） -----
let ecoBox = null;
function ecoComboRender() {
  if (typeof document === 'undefined' || !document.createElement || !document.body) return;
  if (!ecoBox) { ecoBox = document.createElement('div'); ecoBox.id = 'ecoCombo'; document.body.appendChild(ecoBox); }
  const E = G.eco || {};
  ecoBox.innerHTML = Object.keys(ECO_COMBO).filter(k => E[k]).map(k => { const D = ECO_COMBO[k];
    return `<div class="ecb ${G.ecoNew === k ? 'new' : ''}" style="--ec:${D.col}" title="${D.name}：${D.eff}"><i>${D.icon}</i><b>${D.name}</b><small>${D.eff}</small></div>`; }).join('');
  G.ecoNew = null;
  ecoComboPlace();
}
function ecoComboPlace() {
  if (!ecoBox) return;
  const lp = document.getElementById('logPanel'), h = (lp && lp.offsetHeight ? lp.offsetHeight + 6 : 0) + (parseFloat(document.documentElement.style.getPropertyValue('--log-up')) || 0);
  if (ecoBox._h === h) return; ecoBox._h = h;
  ecoBox.style.setProperty('--lp-h', h + 'px');
}
window.__ecoCombo = { check: () => ecoComboCheck(G.cache || { cnt: {} }), force: (k, on = true) => { if (!G.eco) G.eco = { t: 0, off: {} }; G.eco[k] = on; if (on) ecoComboFire(k); ecoComboRender(); }, state: () => ({ ...G.eco }) };

// =====================================================================
//  栄光の間（Hall of Glory）〜歴代最強の生態系との死闘〜
//  ・表ストーリーの章ボス撃破後、そのときのダンジョン地形と生態系（全魔物・養分・魔分・水・罠）を登録（最大15枠）
//  ・裏ストーリーの新モード：登録した歴代マップが次々と立ちはだかる連戦サバイバル（魔王を地上へ連行すると撃破）
//  ・連戦ごとに相手の魔物ステータス ×(1 + (連戦数 - 1) × 0.1)
//  ・連勝記録（現在／最高）と、連勝数に応じた限定トロフィー・特別称号（全6種）
// =====================================================================
const GLORY_STORE = 'dungeonEcoGlory_v1', GLORY_STREAK = 'dungeonEcoGloryStreak_v1', GLORY_TROPHY = 'dungeonEcoGloryTrophy_v1';
const GLORY_MAX = 15;
const GLORY_STEP = 0.1;                                       // 連戦ごとの魔物強化
const GLORY_DM = ['過去の自分と戦うのアツすぎだろｗｗ', 'これ俺が作った最強ダンジョンじゃん！', '当時のアポカリプスまだ生きてて草', '過去の自分にボコられててワロタ', '殿堂入り生態系えぐい'];
const GLORY_DM_COL = ['#ffd84a', '#c070ff', '#ffffff', '#ff9ad8', '#70e0ff'];
const GLORY_TROPHIES = [
  { id: 'g1', need: 1, icon: '🥉', name: '銅の鏡トロフィー', title: '過去の自分を超えし者', desc: '栄光の間にて、初めて過去の自分が築いたダンジョンを攻略した証。', hint: '栄光の間で1連勝' },
  { id: 'g3', need: 3, icon: '🥈', name: '銀の覇王トロフィー', title: '歴代生態系の征服者', desc: '3つの最強ダンジョンを連続で打ち破り、自らの進化を証明した証。', hint: '栄光の間で3連勝' },
  { id: 'g5', need: 5, icon: '🥇', name: '黄金の創世トロフィー', title: '栄光の殿堂マスター', desc: '5連勝を達成し、歴代すべての魔物と罠をねじ伏せた真の指揮官の証。', hint: '栄光の間で5連勝' },
  { id: 'g10', need: 10, icon: '💎', name: '虹輝の神話トロフィー', title: '自己を超越せし神', desc: '10連勝の偉業を成し遂げ、過去の栄光すらも糧にして神の領域へ到達した証。', hint: '栄光の間で10連勝' },
  { id: 'g20', need: 20, icon: '🌌', name: '銀河の終焉トロフィー', title: '無限輪廻の絶対王者', desc: '終わらぬ連戦を20回制覇し、ダンジョンの歴史そのものを塗り替えた伝説の証。', hint: '栄光の間で20連勝' },
  { id: 'gS', special: true, icon: '👑', name: '禁断の極限トロフィー', title: '最強の生態系ハンター', desc: '魔物総合力Sランク以上の歴代最強マップを見事攻略した証。', hint: '魔物総合力Sランク以上のマップを撃破' },
];
const GLORY_CHEER = ['称号きたああああ！', '自己を超越せし神ｗｗｗ', '連勝止まらなくて草', '8888888888'];
const gloryRankHi = r => r === 'S' || r === 'SS' || r === 'SSS';

// ----- セーブ -----
const gloryStored = () => { const v = loadJSON(GLORY_STORE, []); return Array.isArray(v) ? v.filter(s => s && s.T && s.types) : []; };
const gloryList = () => { const L = gloryStored(); return L.length ? L : [gloryGetSample()]; };
const gloryStreak = () => { const v = loadJSON(GLORY_STREAK, null); return { gloryCurrentStreak: (v && v.gloryCurrentStreak) | 0, gloryMaxStreak: (v && v.gloryMaxStreak) | 0 }; };
const glorySaveStreak = s => saveJSON(GLORY_STREAK, s);
const gloryTrophies = () => { const v = loadJSON(GLORY_TROPHY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
const gloryRankOf = pw => (ARMY_RANKS.find(([v]) => pw >= v) || ARMY_RANKS[ARMY_RANKS.length - 1])[1];

// ----- スナップショット（地形・全魔物・養分／魔分・水・罠・戦績） -----
const GLORY_GRIDS = ['wq', 'wn', 'wm', 'slime', 'fall'];
function gloryCapture(name) {
  const types = [], T = [], NP = [], MP = [], ex = {};
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = G.map[y][x]; let ti = types.indexOf(t.t); if (ti < 0) { types.push(t.t); ti = types.length - 1; }
    T.push(ti); NP.push(Math.round(t.np) || 0); MP.push(Math.round(t.mp) || 0);
    const o = {}; for (const k of Object.keys(t)) { if (k === 't' || k === 'np' || k === 'mp') continue; const v = t[k]; if (v === null || v === undefined || v === false || v === 0 || typeof v === 'object' || typeof v === 'function') continue; o[k] = v; }
    if (Object.keys(o).length) ex[y * W + x] = o;
  }
  const grids = {};
  for (const g of GLORY_GRIDS) { const a = G[g]; if (!a) continue; const s = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = a[y][x]; if (v) s.push(y * W + x, Math.round(v * 1000) / 1000); } grids[g] = s; }
  const mons = G.monsters.filter(m => !m.dead && MONSTERS[m.kind] && inB(m.x, m.y)).slice(0, 500)
    .map(m => [m.kind, m.x, m.y, m.variant || 0, m.king ? 1 : 0, m.adult ? 1 : 0, m.initMutant ? 1 : 0, typeof m.item === 'string' ? m.item : 0]);
  const pw = armyPower(), ci = chapterOf(G.stageIdx), CH = CHAPTERS[ci], ST = STAGES[G.stageIdx];
  const home = G.maou && G.maou.home ? { x: G.maou.home.x, y: G.maou.home.y } : null;
  return { id: 'g' + Date.now().toString(36) + rnd(1000), name: (name || gloryDefaultName()).slice(0, 30), ed: EDITION, edName: ED().name, ch: ci, chName: CH.name, stageName: ST.name, stageNo: G.stageIdx + 1,
    mapType: CH.map, date: new Date().toISOString(), pow: pw, rank: gloryRankOf(pw), levels: { ...G.levels }, home, types, T, NP, MP, ex, grids, mons,
    springs: (G.springs || []).map(s => ({ x: s.x, y: s.y, left: s.left })), lotus: [...(G.lotus || [])], nests: [...(G.nests || [])] };
}
function gloryDefaultName() {
  const ci = chapterOf(G.stageIdx), short = CHAPTERS[ci].name.split(' ')[0];
  let best = null, bp = 0;
  for (const m of G.monsters) if (!m.dead && MONSTERS[m.kind]) { const v = m.maxHp * 0.5 + m.atk * 10 + (MONSTERS[m.kind].forbidden ? 1e5 : 0); if (v > bp) { bp = v; best = m; } }
  if (best && (MONSTERS[best.kind].forbidden || (MONSTERS[best.kind].lvl || 0) >= 7)) return `${MONSTERS[best.kind].name}降臨の巣窟`;
  return `${short}クリア時の魔界`;
}
// スナップショットの集計（ギャラリー表示用）
function glorySummary(s) {
  const g = {}; let fus = 0, vr = 0;
  for (const m of s.mons) { const S = MONSTERS[m[0]]; if (!S) continue; g[S.group] = (g[S.group] || 0) + 1; if (S.forbidden) fus++; if (m[3] && SPECIAL[m[3]]) vr++; }
  return { g, fus, vr, total: s.mons.length };
}
const GLORY_GNAME = { moss: 'コケ', bug: 'ムシ', lizard: 'トカゲ', mana: '魔分', aqua: '水棲', turtle: 'カメ' };

// ----- 開発者サンプル：混沌の禁断合体ダンジョン（登録が0件のときのプリセット） -----
let glorySampleCache = null;
function gloryGetSample() {
  if (glorySampleCache) return glorySampleCache;
  let seed = 20261118; const R = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const ri = n => Math.floor(R() * n);
  const types = ['rock', 'soil', 'path'], T = [], NP = [], MP = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1; T.push(edge ? 0 : 1);
    const r = R(); NP.push(!edge && r < 0.4 ? PTS_OF[1 + ri(3)] + (y > 25 ? 200 : 0) : 0); MP.push(!edge && r >= 0.4 && r < 0.65 ? PTS_OF[1 + ri(3)] + (y > 30 ? 300 : 0) : 0);
  }
  const at = (x, y) => y * W + x, carve = (x, y) => { if (x < 1 || y < 0 || x > W - 2 || y > H - 2) return false; T[at(x, y)] = 2; return true; };
  for (let y = 12; y < H - 3; y++) for (let x = 2; x < W - 3; x++) if (R() < 0.012) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) T[at(x + dx, y + dy)] = 0;
  let x = ENTRANCE.x, y = 0; carve(x, 0); carve(x, 1); y = 1;
  const path = [{ x, y }];
  for (let g = 0; y < 42 && g < 1500; g++) { const r = R(); let nx = x, ny = y; if (r < 0.42) ny++; else if (r < 0.71) nx--; else nx++; if (nx < 2 || nx > W - 3) continue; carve(nx, ny); x = nx; y = ny; path.push({ x, y }); }
  const ends = [];
  for (let b = 0; b < 13; b++) { const s = path[5 + ri(path.length - 5)]; let bx = s.x, by = s.y; const dx = R() < 0.5 ? -1 : 1, len = 4 + ri(7);
    for (let i = 0; i < len; i++) { const nx = bx + dx, ny = by + (R() < 0.25 ? 1 : 0); if (nx < 2 || nx > W - 3 || ny > H - 3) break; carve(nx, ny); bx = nx; by = ny; } ends.push({ x: bx, y: by }); }
  const last = path[path.length - 1];
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) carve(last.x + i, last.y + j);   // 玉座の間（5×3）
  const pathCells = []; for (let yy = 1; yy < H - 1; yy++) for (let xx = 1; xx < W - 1; xx++) if (T[at(xx, yy)] === 2) pathCells.push({ x: xx, y: yy });
  // 地底湖：中層の枝道の先を水没させる
  const lake = ends.filter(e => e.y > 16 && e.y < 34).slice(0, 2), wq = [], water = [];
  for (const e of lake) for (const c of pathCells) if (Math.abs(c.x - e.x) <= 2 && Math.abs(c.y - e.y) <= 1) { wq.push(at(c.x, c.y), 1); water.push(c); }
  // 生息する魔物
  const mons = [], tree = g => EVO[g].tree, near = (p, r) => pathCells.filter(c => Math.abs(c.x - p.x) <= r && Math.abs(c.y - p.y) <= r);
  const put = (kind, cells, n, v = 0, king = 0) => { if (!MONSTERS[kind] || !cells.length) return; for (let i = 0; i < n; i++) { const c = cells[ri(cells.length)]; mons.push([kind, c.x, c.y, v, king, 0, 0, 0]); } };
  const land = pathCells.filter(c => c.y > 3 && !water.includes(c));
  put(tree('moss')[0], land, 14); put(tree('moss')[2], land, 6); put(tree('bug')[1], land, 6); put(tree('bug')[3], land, 4);
  put(tree('lizard')[3], land, 4); put(tree('lizard')[5], land.filter(c => c.y > 20), 3); put(tree('mana')[3], land, 3); put(tree('mana')[5], land.filter(c => c.y > 25), 2);
  put(tree('aqua')[2], water, 4); put(tree('aqua')[4], water, 2); put(tree('turtle')[2], water, 2);
  put(tree('lizard')[6], land.filter(c => c.y > 22), 1, 'kyoka'); put(tree('mana')[6], land.filter(c => c.y > 22), 1, 'daten'); put(tree('bug')[5], land.filter(c => c.y > 15), 1, 'kaii');
  const throne = near(last, 2);
  for (const r of FUSION_RECIPES.slice(0, 4)) put(r.id, throne, 1);
  let pw = 0; for (const m of mons) { const S = MONSTERS[m[0]]; pw += (S.hp * 0.5 + S.atk * 10) * (1 + 0.2 * (S.lvl || 0)); }
  pw = Math.round(pw);
  const levels = {}; for (const g in EVO) levels[g] = 6;
  glorySampleCache = { id: 'sample', sample: true, name: '開発者サンプル：混沌の禁断合体ダンジョン', ed: 0, edName: '開発者サンプル', ch: 4, chName: '混沌の深層', stageName: '禁断合体の玉座', stageNo: 0, mapType: 'abyss',
    date: '2026-11-18T00:00:00.000Z', pow: pw, rank: gloryRankOf(pw), levels, home: { x: last.x, y: last.y }, types, T, NP, MP, ex: {}, grids: { wq }, mons, springs: [], lotus: [], nests: [] };
  return glorySampleCache;
}

// ----- 登録（強化画面のボタン） -----
const gloryEligible = () => G.mode === 'story' && G.phase === 'upgrade' && STAGES[G.stageIdx] && (STAGES[G.stageIdx].boss || chapterOf(G.stageIdx + 1) !== chapterOf(G.stageIdx));
function gloryRegButtonHTML() {
  if (!gloryEligible()) return '';
  if (G.gloryDone) return `<button class="gl-reg done" disabled>⭐ 『${G.gloryDone}』を登録済み</button>`;
  return `<button class="gl-reg" data-act="gloryReg">⭐ このマップと生態系を『栄光の間』に登録する</button>`;
}
function gloryRegFormHTML() {
  if (!G.gloryForm) return '';
  const L = gloryStored(), full = L.length >= GLORY_MAX, pw = armyPower();
  return `<div class="pw-confirm gl-form"><div class="pw-cbox gl-cbox"><h3>⭐ 栄光の間に登録</h3>
    <p>このダンジョンの地形・生息する魔物 <b>${G.monsters.filter(m => !m.dead).length}体</b>・養分／魔分の配置をそのまま保存します（魔物総合力 <b>${gloryRankOf(pw)} ${pw.toLocaleString()}</b>）。</p>
    <label class="gl-lbl">登録名<input id="gloryName" maxlength="30" value="${gloryDefaultName().replace(/"/g, '')}"></label>
    ${full ? `<label class="gl-lbl">枠がいっぱいです（${GLORY_MAX}/${GLORY_MAX}）。上書きする枠<select id="gloryOver">${L.map((s, i) => `<option value="${i}">${i + 1}. ${s.name}（${s.rank}）</option>`).join('')}</select></label>` : `<p class="small">登録数 ${L.length}/${GLORY_MAX}</p>`}
    <div class="menu"><button data-act="gloryRegOk" class="yes">${full ? '上書きして登録' : '登録する'}</button><button data-act="gloryRegNo">やめる</button></div></div></div>`;
}
function gloryRegister() {
  const inp = document.getElementById('gloryName'), name = (inp && inp.value.trim()) || gloryDefaultName();
  const sel = document.getElementById('gloryOver');
  const snap = gloryCapture(name), L = gloryStored();
  if (L.length >= GLORY_MAX) L[sel ? +sel.value : 0] = snap; else L.push(snap);
  try { localStorage.setItem(GLORY_STORE, JSON.stringify(L)); } catch (e) { G.toast = { text: '保存容量が足りません。栄光の間の登録を減らしてください', t: 3 }; Sound.play('puzzled'); return; }
  G.gloryForm = false; G.gloryDone = snap.name;
  Sound.play('sss'); G.toast = { text: `⭐ 『${snap.name}』を栄光の間に登録！（${snap.rank} ${snap.pow.toLocaleString()}）`, t: 3 };
  GLORY_DM.slice(0, 3).forEach((t, i) => delay(0.2 + i * 0.35, () => dmPush(i === 0 ? '殿堂入りきたああ！' : t, GLORY_DM_COL[i], i === 0 ? 1 : 0, 'viewer', true)));
  showOverlay();
}

// ----- モード開始 -----
let gloryPending = null;
const GLORY_ORDERS = { reg: '登録順', pow: '総合力順', rnd: 'ランダム' };
function startGlory(diff, order = 'reg') {
  let L = gloryList().slice();
  if (order === 'pow') L.sort((a, b) => a.pow - b.pow);
  else if (order === 'rnd') L = shuffle(L);
  gloryPending = { list: L, order, mul: 1, cur: null, dmT: 6 };
  startUra(diff);
}
// 歴代マップの再現（uraFloor の代わり）
function gloryFloor(n) {
  const U = G.ura, M = U.mods = uraMods(U.cards.concat(U.combos || [])), Gl = U.glory;
  U.floor = n;
  const snap = Gl.list[(n - 1) % Gl.list.length];
  Gl.cur = snap; Gl.mul = 1 + (n - 1) * GLORY_STEP; Gl.n = n; Gl.dmT = 8; U.ending = null;
  // 地形
  const map = [];
  for (let y = 0; y < H; y++) { const row = []; for (let x = 0; x < W; x++) { const i = y * W + x, t = newTile(snap.types[snap.T[i]] || 'soil'); t.np = snap.NP[i] || 0; t.mp = snap.MP[i] || 0; if (snap.ex[i]) Object.assign(t, snap.ex[i]); row.push(t); } map.push(row); }
  G.map = map; G.chapter = Math.max(0, Math.min(7, snap.ch | 0));
  G.wq = grid0(); G.fall = grid0(); G.wn = grid0(); G.wm = grid0(); G.slime = grid0();
  for (const g of GLORY_GRIDS) { const s = snap.grids && snap.grids[g]; if (s) for (let k = 0; k + 1 < s.length; k += 2) { const i = s[k]; G[g][Math.floor(i / W)][i % W] = s[k + 1]; } }
  G.fever = {}; G.lotus = new Set(snap.lotus || []); G.motes = []; G.circles = []; G.cellMana = grid0(); G.monsters = []; G.eggs = []; G.nests = new Set(snap.nests || []);
  G.springs = (snap.springs || []).map(s => ({ ...s })); G.effects = []; G.crystals = [];
  G.knowledge = { deadEnds: new Set(), traps: new Set() }; G.maou.carried = false; G.loseT = 0;
  G.stats = { killed: 0, born: 0, escaped: 0 };
  const ai = Math.min(9, 2 + n);
  for (const g in G.levels) G.levels[g] = Math.max(0, Math.min(9, (snap.levels && snap.levels[g]) | 0));
  syncSkills();
  Object.assign(U, { ai, gold: 1200 + (M.startGold || 0) + (M.floorGold || 0), goldT: 0, fin: Math.min(7, M.finStart || 0), cannon: Math.min(100, M.cannonStart || 0), flag: null, ring: null, beam: null, tool: 'flag',
    aiT: 4, varT: 35, trapT: 30, damT: 45, sumT: 50, morale: 0, spaT: 0, dryT: 0, last: null, limit: URA_TIME + (M.timeAdd || 0), urg: 0, honki: 0, honkiShockT: 0, cd: { bolt: 0, dry: 0, spa: 0 } });
  for (const s of U.slots) s.cd = 0;
  resetForRound();
  G.power = 99999;
  G.phase = 'prep'; G.prepStage = 'place'; G.paused = false;
  // 魔王の玉座（保存時の設置場所。使えなければ最も深い通路）
  let home = snap.home && isPath(snap.home.x, snap.home.y) && Math.hypot(snap.home.x - ENTRANCE.x, snap.home.y - ENTRANCE.y) > 5 && !tile(snap.home.x, snap.home.y).trap ? snap.home : null;
  if (!home) { for (let y = H - 2; y > 6 && !home; y--) for (let x = 1; x < W - 1; x++) if (isPath(x, y) && !tile(x, y).trap && Math.hypot(x - ENTRANCE.x, y - ENTRANCE.y) > 5) { home = { x, y }; break; } }
  if (!home) { for (let yy = 1; yy <= 10; yy++) { const t = tile(ENTRANCE.x, yy); t.t = 'path'; } home = { x: ENTRANCE.x, y: 10 }; }
  U.home = { x: home.x, y: home.y };
  placeMaou(home.x, home.y);
  // 当時の魔物をそのままの配置で再現（禁断合体・怪異／凶禍／堕天・退化も）
  for (const r of snap.mons) gloryMakeMonster(r);
  uraPlusInit();
  G.warning = 0; G.paused = false;
  msg(`【栄光の間 第${n}戦】過去の栄光『${snap.name}』（${snap.rank} ${snap.pow.toLocaleString()}）に挑め！ 魔王を地上のお城まで連行すれば撃破。魔物ステータス×${Gl.mul.toFixed(1)}`);
  uraRenderDock(true); uraRenderTop(true);
  if (typeof fitLayout === 'function') fitLayout();
  Sound.startBgm(tempo);
}
function gloryMakeMonster(r) {
  const [kind, x, y, v, king, adult, initMut, item] = r, S = MONSTERS[kind];
  if (!S || !inB(x, y)) return null;
  const m = { kind, x, y, hp: 1, maxHp: 0, atk: 0, atkT: 0, moveT: Math.random() * 0.5, prev: null,
              phase: Math.random(), hunger: 100, breed: 0, carry: S.mossLike ? 3 : 0, smart: 0, scared: 0, age: 0,
              life: S.life ? S.life * (0.8 + Math.random() * 0.4) : 0, eatT: 0.5, noteT: Math.random(), skillT: 1.5, cast: null, flash: 0, guardT: 0, gen: 1, king: !!king };
  if (v) m.variant = v; if (adult) m.adult = true; if (initMut) m.initMutant = true; if (item) m.item = item;
  m.gloryOrig = true;
  applyStats(m); m.hp = m.maxHp;
  G.monsters.push(m);
  return m;
}
// 連戦ごとの強化（applyStats から呼ばれる）
const gloryMul = () => (G && G.mode === 'ura' && G.ura && G.ura.glory) ? G.ura.glory.mul || 1 : 1;

// ----- 演出：開戦カットイン・弾幕 -----
function gloryCutIn(n, snap, mul, boost) {
  if (typeof document === 'undefined' || !document.createElement || !document.body) return;
  let el = document.getElementById('gloryCut');
  if (!el) { el = document.createElement('div'); el.id = 'gloryCut'; document.body.appendChild(el); }
  const sm = glorySummary(snap);
  el.innerHTML = `<div class="gc-band"><div class="gc-no">【第${n}戦】</div><div class="gc-main">過去の栄光『<b>${snap.name}</b>』が出現！</div>
    <div class="gc-pow">魔物総合力：<b class="gc-rank">${snap.rank}</b> <b>${snap.pow.toLocaleString()}</b>！</div>
    <div class="gc-sub">${snap.edName}・${snap.chName}「${snap.stageName}」／生息 ${sm.total}体${sm.fus ? `・禁断合体 ${sm.fus}` : ''}${sm.vr ? `・特殊変異 ${sm.vr}` : ''}${mul > 1 ? `／連戦補正 ×${mul.toFixed(1)}` : ''}</div>${boost ? `<div class="gc-sub">${boost}</div>` : ''}</div>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  Sound.play('enter'); setTimeout(() => Sound.play('gogogo'), 300);
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 3400);
  delay(1.0, () => { dmPush(GLORY_DM[rnd(GLORY_DM.length)], GLORY_DM_COL[rnd(5)], 1, 'viewer', true); dmPush(GLORY_DM[rnd(GLORY_DM.length)], GLORY_DM_COL[rnd(5)], 0, 'viewer', true); });
}
function gloryTick(dt) {
  const Gl = G.ura && G.ura.glory; if (!Gl || G.phase !== 'play') return;
  Gl.dmT -= dt;
  if (Gl.dmT <= 0) {
    Gl.dmT = 9 + Math.random() * 7;
    const apo = G.monsters.some(m => !m.dead && m.gloryOrig && MONSTERS[m.kind].forbidden);
    const pool = apo ? GLORY_DM : GLORY_DM.filter(t => !t.includes('アポカリプス'));
    dmPush(pool[rnd(pool.length)], GLORY_DM_COL[rnd(5)], 0, 'viewer', true);
  }
}

// ----- 勝敗・連勝記録・トロフィー -----
function gloryOnWin() {
  const U = G.ura, Gl = U.glory, s = gloryStreak();
  s.gloryCurrentStreak++; s.gloryMaxStreak = Math.max(s.gloryMaxStreak, s.gloryCurrentStreak); glorySaveStreak(s);
  Gl.lastWin = { name: Gl.cur.name, streak: s.gloryCurrentStreak };
  const got = gloryTrophies(), news = [];
  for (const T of GLORY_TROPHIES) if (!got[T.id] && (T.special ? gloryRankHi(Gl.cur.rank) : s.gloryCurrentStreak >= T.need)) { got[T.id] = new Date().toISOString(); news.push(T); }
  if (news.length) { saveJSON(GLORY_TROPHY, got); news.forEach((T, i) => setTimeout(() => gloryAchBanner(T), 900 + i * 4200)); }
  GLORY_DM.slice(1, 4).forEach((t, i) => delay(0.3 + i * 0.4, () => dmPush(i === 0 ? '過去の自分超えたああ！' : t, GLORY_DM_COL[i], i === 0 ? 1 : 0, 'viewer', true)));
}
function gloryOnLose() {
  const s = gloryStreak();
  G.ura.glory.lost = { streak: s.gloryCurrentStreak, max: s.gloryMaxStreak };
  s.gloryCurrentStreak = 0; glorySaveStreak(s);
}
function gloryAchBanner(T) {
  if (typeof document === 'undefined' || !document.createElement || !document.body) return;
  let el = document.getElementById('gloryAch');
  if (!el) { el = document.createElement('div'); el.id = 'gloryAch'; document.body.appendChild(el); }
  el.innerHTML = `<i>${T.icon}</i><div><b>🏆 栄光の実績解除！特別称号『${T.title}』を獲得！</b><small>${T.name}：${T.desc}</small></div>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  Sound.play('sss'); setTimeout(() => Sound.play('fanfare'), 700);
  GLORY_CHEER.forEach((t, i) => setTimeout(() => dmPush(t, ['#ffd84a', '#ff70c0', '#70e0ff', '#ffffff'][i], i < 2 ? 1 : 0, 'viewer', true), 300 + i * 260));
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 4000);
}
// 最高ランクの獲得トロフィー（タイトルの実績コーナー用）
function gloryBestTrophy() { const got = gloryTrophies(); const L = GLORY_TROPHIES.filter(T => got[T.id]); if (!L.length) return null; const nonS = L.filter(T => !T.special); return nonS.length ? nonS[nonS.length - 1] : L[0]; }

// ----- 結果画面（敗北時） -----
function gloryResultHTML() {
  const U = G.ura, Gl = U.glory, lost = Gl.lost || gloryStreak(), wins = U.floor - 1;
  return `<div class="gl-result"><h2>🏆 栄光の間　第${U.floor}戦で敗北…</h2>
    <p class="center">過去の栄光『<b>${Gl.cur ? Gl.cur.name : ''}</b>』の生態系に阻まれた。</p>
    <div class="gl-kpi"><span>今回の撃破<b>${wins}</b>戦</span><span>最終連勝記録<b>${lost.streak}</b>連勝</span><span>最高記録<b>${Math.max(lost.max, lost.streak)}</b>連勝</span><span>倒した魔物<b>${U.kills}</b>体</span></div>
    <p class="center small">連勝数は0にリセットされました（獲得したトロフィー・称号と最高記録はずっと残ります）</p>
    ${gloryTrophyRowHTML()}${typeof heroLvResultHTML === 'function' ? heroLvResultHTML() : ''}
    <div class="menu"><button data-act="uraretry">もう一度挑戦する</button><button data-act="title">タイトルに戻る</button></div></div>`;
}
function gloryTrophyRowHTML() {
  const got = gloryTrophies();
  return `<div class="gl-trophies">${GLORY_TROPHIES.map(T => got[T.id]
    ? `<div class="gl-tr on" title="${T.desc}"><i>${T.icon}</i><b>${T.name}</b><small>『${T.title}』</small></div>`
    : `<div class="gl-tr off" title="${T.hint}"><i>${T.icon}</i><b>？？？</b><small>${T.hint}</small></div>`).join('')}</div>`;
}

// ----- ギャラリー（殿堂入りリスト） -----
const GL_UI = { order: 'reg', del: null };
function gloryGalleryHTML() {
  const stored = gloryStored(), L = gloryList(), s = gloryStreak();
  const list = L.map((sn, i) => { const sm = glorySummary(sn), d = new Date(sn.date);
    const br = Object.entries(sm.g).sort((a, b) => b[1] - a[1]).map(([g, n]) => `${GLORY_GNAME[g] || g}${n}`).join(' ');
    return `<div class="gl-card ${sn.sample ? 'sample' : ''}"><canvas class="gl-thumb" data-glthumb="${sn.id}" width="80" height="100"></canvas>
      <div class="gl-info"><b class="gl-name">${i + 1}. ${sn.name}</b><small>${sn.edName}・${sn.chName}${sn.stageNo ? `（STAGE ${sn.stageNo}「${sn.stageName}」）` : ''}</small>
        <span class="gl-pow"><b class="rk r${sn.rank}">${sn.rank}</b> ${sn.pow.toLocaleString()}</span><small class="gl-br">生息 ${sm.total}体：${br}${sm.fus ? ` ／ <em>禁断合体${sm.fus}</em>` : ''}${sm.vr ? ` ／ <em>特殊変異${sm.vr}</em>` : ''}</small>
        <small class="gl-date">${sn.sample ? 'プリセット' : `登録 ${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`}</small></div>
      ${sn.sample ? '' : `<button class="gl-del ${GL_UI.del === sn.id ? 'arm' : ''}" data-gl="del:${sn.id}">${GL_UI.del === sn.id ? '本当に<br>削除' : '🗑'}</button>`}</div>`; }).join('');
  return `<h3 data-t="🏆 栄光の間 〜歴代最強の生態系との死闘〜">🏆 栄光の間 〜歴代最強の生態系との死闘〜</h3>
    <div class="gl-streak">現在の連勝数：<b>${s.gloryCurrentStreak}連勝</b> ／ 最高記録：<b>${s.gloryMaxStreak}連勝</b></div>
    ${gloryTrophyRowHTML()}
    <p class="st-head">表ストーリーの章ボス撃破後の強化画面から、そのときのダンジョンと生態系を登録できます（${stored.length}/${GLORY_MAX}）。歴代マップが次々と立ちはだかり、${'1戦ごとに相手の魔物が+10%強化'}。魔王を地上のお城まで連行すれば撃破！</p>
    <div class="gl-order"><span>挑戦順</span>${Object.entries(GLORY_ORDERS).map(([k, n]) => `<button class="obtn ${GL_UI.order === k ? 'on' : ''}" data-gl="order:${k}">${n}</button>`).join('')}</div>
    <div class="gl-list">${list}</div>
    <div class="gl-go"><button class="obtn" data-gl="deck">⚔ 出撃デッキ編成へ</button><button class="nbtn big gl-start" data-gl="go">▶ 栄光の間に挑む（${L.length}マップ）</button></div>`;
}
function gloryPaintThumbs(root) {
  const L = gloryList();
  root.querySelectorAll('canvas[data-glthumb]').forEach(cv => { const sn = L.find(s => s.id === cv.dataset.glthumb); if (sn) gloryDrawThumb(cv, sn); });
}
const GLORY_GCOL = { moss: '#5ae05a', bug: '#e0a030', lizard: '#e05040', mana: '#c070ff', aqua: '#50a8ff', turtle: '#40d0b0' };
function gloryDrawThumb(cv, sn) {
  const c = cv.getContext && cv.getContext('2d'); if (!c) return;
  const sx = cv.width / W, sy = cv.height / H, wq = new Set();
  const g = sn.grids && sn.grids.wq; if (g) for (let k = 0; k + 1 < g.length; k += 2) if (g[k + 1] >= WET_LEVEL) wq.add(g[k]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, t = sn.types[sn.T[i]];
    c.fillStyle = wq.has(i) ? '#2a6ad0' : t === 'path' ? '#d8c8a0' : t === 'rock' ? '#2a2632' : t === 'magma' ? '#e05020' : t === 'soil' ? (sn.MP[i] > 150 ? '#5a3a7a' : sn.NP[i] > 150 ? '#6a5020' : '#4a3424') : '#806060';
    c.fillRect(x * sx, y * sy, sx + 0.2, sy + 0.2);
  }
  for (const m of sn.mons) { const S = MONSTERS[m[0]]; if (!S) continue; c.fillStyle = S.forbidden ? '#ffffff' : m[3] && SPECIAL[m[3]] ? '#ff3060' : GLORY_GCOL[S.group] || '#fff'; const r = S.forbidden ? 3 : 2; c.fillRect(m[1] * sx - r / 2 + sx / 2, m[2] * sy - r / 2 + sy / 2, r, r); }
  if (sn.home) { c.fillStyle = '#ffd84a'; c.fillRect(sn.home.x * sx - 1, sn.home.y * sy - 1, 4, 4); }
}
function gloryGalleryClick(t) {
  const a = t.dataset.gl;
  if (a.startsWith('order:')) { GL_UI.order = a.slice(6); Sound.play('card'); ttModal('glory'); return; }
  if (a.startsWith('del:')) {
    const id = a.slice(4);
    if (GL_UI.del !== id) { GL_UI.del = id; Sound.play('popOpen'); ttModal('glory'); return; }
    saveJSON(GLORY_STORE, gloryStored().filter(s => s.id !== id)); GL_UI.del = null; Sound.play('rewind'); ttToast('栄光の間から削除しました'); ttModal('glory'); return;
  }
  if (a === 'deck') { Sound.play('card'); TT.deckGo = { name: '栄光の間', desc: `歴代マップとの連戦（${GLORY_ORDERS[GL_UI.order]}）`, go: '栄光の間へ出撃', start: () => startGlory(titleDiff, GL_UI.order) }; ttModal('uradeck'); return; }
  if (a === 'open') { Sound.play('popOpen'); GL_UI.del = null; ttModal('glory'); return; }
  if (a === 'go') {
    let deck = uraDeck(); if (!deck.length) { deck = uraAutoDeck(); saveUraDeck(deck); }
    Sound.play('evolve');
    TT.modal = null; const el = ttq('.tt-modal'); if (el) { el.classList.remove('show'); el.innerHTML = ''; }
    titleHide(); hideOverlay(); G.paused = false;
    startGlory(titleDiff, GL_UI.order);
    centerOn(ENTRANCE.x, 8, true); fitLayout();
  }
}
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('click', e => {
  const t = e.target && e.target.closest && e.target.closest('[data-gl]'); if (!t) return;
  e.stopPropagation(); Sound.ensure(); gloryGalleryClick(t);
}, true);
window.__glory = { capture: n => gloryCapture(n), list: () => gloryList(), sample: () => gloryGetSample(), start: (o, d) => startGlory(d || 'normal', o), streak: () => gloryStreak(), trophies: () => gloryTrophies(), win: () => gloryOnWin(), banner: i => gloryAchBanner(GLORY_TROPHIES[i || 0]) };

// =====================================================================
//  勇者（出撃キャラ）のレベルアップ：Lv.1〜99。Lv.99でHP・攻撃力 20000倍
//  ・倍率 = 1 + 19999 × ((Lv−1)/98)^1.1
//  ・経験値：裏ストーリー系（裏ストーリー・裏イベント・攻城戦・栄光の間）の挑戦終了時に、デッキのキャラへ配布
//      勝利：150 ＋ 到達階層×80 ＋ 倒した魔物×5（出撃させたキャラは満額、出撃させなかったキャラは30%）／敗北：その半分
//  ・次のLvまでの経験値 = 20 × Lv^1.45
//  ・調整用（オプション）：全キャラ使用・レベル調整モード（デッキ画面で±）・全キャラ一括Lv設定・リセット
// =====================================================================
const HLV_STORE = 'dungeonEcoHeroLv_v1', HLV_ALL = 'dungeonEcoHeroAll_v1', HLV_EDIT = 'dungeonEcoHeroLvEdit_v1';
const HLV_MAX = 99, HLV_TOP_MUL = 20000, HLV_CURVE = 1.1;
const heroLvData = (() => { const v = loadJSON(HLV_STORE, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })();
const heroLv = id => Math.max(1, Math.min(HLV_MAX, (heroLvData[id] && heroLvData[id].lv) | 0 || 1));
const heroXp = id => (heroLvData[id] && heroLvData[id].xp) || 0;
const heroLvMulOf = lv => 1 + (HLV_TOP_MUL - 1) * Math.pow((Math.max(1, Math.min(HLV_MAX, lv)) - 1) / (HLV_MAX - 1), HLV_CURVE);
const heroLvMul = id => heroLvMulOf(heroLv(id));
const heroXpNeed = lv => lv >= HLV_MAX ? Infinity : Math.round(20 * Math.pow(lv, 1.45));
const heroAllOpen = () => ydIsAdmin() && loadJSON(HLV_ALL, false) === true;
const heroLvEdit = () => ydIsAdmin() && loadJSON(HLV_EDIT, false) === true;
function heroLvSave() { saveJSON(HLV_STORE, heroLvData); }
function heroSetLv(id, lv) { heroLvData[id] = { lv: Math.max(1, Math.min(HLV_MAX, Math.round(lv))), xp: 0 }; heroLvSave(); }
// 経験値を加えてレベルアップ（上がった分を返す）
function heroGainXp(id, xp) {
  const d = heroLvData[id] || (heroLvData[id] = { lv: 1, xp: 0 });
  const before = d.lv || 1; d.lv = before; d.xp = (d.xp || 0) + Math.max(0, Math.round(xp));
  while (d.lv < HLV_MAX && d.xp >= heroXpNeed(d.lv)) { d.xp -= heroXpNeed(d.lv); d.lv++; }
  if (d.lv >= HLV_MAX) d.xp = 0;
  return d.lv - before;
}
// 出撃時：レベル倍率をHP・攻撃力にかける（推しについてくるリスナーも同じ倍率）
function heroLvApply(id, members) {
  const lv = heroLv(id), k = heroLvMulOf(lv); if (k === 1) { for (const h of members) h.lv = lv; return; }
  for (const h of members) { h.lv = lv; h.atk *= k; h.maxHp = Math.round(h.maxHp * k); h.hp = h.maxHp; if (h.heal) h.heal *= Math.sqrt(k); }
}
// 挑戦の終了時：デッキ全員に経験値
function heroLvReward(win) {
  const U = G.ura; if (!U || U.lvDone) return null; U.lvDone = true;
  const deck = (U.deck || []).map(e => e.id), used = U.usedIds || {};
  const base = (150 + Math.max(1, U.floor) * 80 + (U.kills || 0) * 5) * (win ? 1 : 0.5);
  const res = [];
  for (const id of deck) {
    const xp = Math.round(base * (used[id] ? 1 : 0.3)), up = heroGainXp(id, xp);
    res.push({ id, xp, up, lv: heroLv(id) });
  }
  heroLvSave();
  const ups = res.filter(r => r.up > 0);
  if (ups.length) {
    Sound.play('evolve');
    G.toast = { text: `⬆ レベルアップ！ ${ups.map(r => `${uraName(r.id)} Lv.${r.lv}`).join('・')}`, t: 3.2 };
    ups.slice(0, 3).forEach((r, i) => delay(0.4 + i * 0.35, () => dmPush(`${uraName(r.id)}レベルアップきたあ！`, '#5aa8ff', 1, 'viewer', true)));
  }
  U.lvRes = res;
  return res;
}
function heroLvResultHTML() {
  const R = G.ura && G.ura.lvRes; if (!R || !R.length) return '';
  return `<div class="hlv-res"><b>⬆ 経験値</b>${R.map(r => `<span class="${r.up ? 'up' : ''}">${uraName(r.id)} <em>+${r.xp}</em> Lv.${r.lv}${r.up ? `<i>UP!</i>` : ''}</span>`).join('')}</div>`;
}
// デッキ画面のレベル表示・調整ボタン
function heroLvTagHTML(id) {
  const lv = heroLv(id), need = heroXpNeed(lv);
  return `<i class="ud-lv" title="HP・攻撃力 ×${heroLvMulOf(lv).toFixed(2)}${lv < HLV_MAX ? `／次のLvまで ${need - heroXp(id)}EXP` : '（最大）'}">Lv.${lv}</i>`;
}
function heroLvAdjHTML(id) {
  if (!heroLvEdit()) return '';
  return `<span class="ud-lvadj"><button data-udlv="${id}:-10">«</button><button data-udlv="${id}:-1">−</button><b>Lv.${heroLv(id)}<small>×${heroLvMulOf(heroLv(id)).toFixed(1)}</small></b><button data-udlv="${id}:1">＋</button><button data-udlv="${id}:10">»</button></span>`;
}
// オプション画面（調整用）
function heroLvOptionHTML() {
  const avg = (() => { const ids = Object.keys(heroLvData); return ids.length ? Math.round(ids.reduce((a, id) => a + heroLv(id), 0) / ids.length) : 1; })();
  return `${dexOptionHTML()}<div class="opt-row"><span>全キャラ使用</span><div><button class="obtn tgl ${heroAllOpen() ? 'on' : ''}" data-tt="dbghero">${heroAllOpen() ? 'ON：全キャラをデッキに入れられる' : 'OFF'}</button></div></div>
    <div class="opt-row"><span>キャラLv調整</span><div><button class="obtn tgl ${heroLvEdit() ? 'on' : ''}" data-tt="dbglv">${heroLvEdit() ? 'ON：デッキ画面で各キャラのLvを±' : 'OFF'}</button></div></div>
    <div class="opt-row"><span>全キャラ一括Lv</span><div class="uirow"><input id="ttHeroLv" type="range" min="1" max="${HLV_MAX}" step="1" value="${TT.hlvSet || avg}"><b id="ttHeroLvVal">Lv.${TT.hlvSet || avg}（×${heroLvMulOf(TT.hlvSet || avg).toFixed(2)}）</b>
      <button class="obtn" data-tt="lvall">一括設定</button><button class="obtn" data-tt="lvreset">Lv.1に戻す</button></div></div>
    <p class="opt-desc">調整用：勇者キャラのレベル（Lv.1〜${HLV_MAX}、Lv.${HLV_MAX}でHP・攻撃力×${HLV_TOP_MUL}）。一括設定は全キャラ（未入手も含む）に適用されます。</p>`;
}
function heroLvOptClick(a) {
  if (['dexfull', 'dbghero', 'dbglv', 'lvall', 'lvreset'].includes(a) && !ydIsAdmin()) return true;   // 公開版：管理者以外は何もしない
  if (a === 'dexfull') { if (dexFullOn()) { dexRestore(); ttToast('図鑑をONにする前の状態に戻しました'); } else { dexFill(); ttToast(`図鑑をすべて登録しました（${dex.size}件）`); } Sound.play(dexFullOn() ? 'sss' : 'rewind'); ttModal('option'); if (typeof ttBuildKeepView === 'function') ttBuildKeepView(); return true; }
  if (a === 'dbghero') { saveJSON(HLV_ALL, !heroAllOpen()); Sound.play('card'); ttToast(heroAllOpen() ? '全キャラをデッキに入れられるようにしました（調整用）' : '全キャラ使用をOFFにしました'); ttModal('option'); return true; }
  if (a === 'dbglv') { saveJSON(HLV_EDIT, !heroLvEdit()); Sound.play('card'); ttToast(heroLvEdit() ? 'デッキ画面で各キャラのLvを変えられます' : 'Lv調整をOFFにしました'); ttModal('option'); return true; }
  if (a === 'lvall') { const lv = TT.hlvSet || 1; for (const id of URA_ALL()) heroLvData[id] = { lv, xp: 0 }; heroLvSave(); Sound.play('evolve'); ttToast(`全キャラをLv.${lv}（×${heroLvMulOf(lv).toFixed(2)}）にしました`); ttModal('option'); return true; }
  if (a === 'lvreset') { for (const k in heroLvData) delete heroLvData[k]; heroLvSave(); TT.hlvSet = 1; Sound.play('rewind'); ttToast('全キャラをLv.1に戻しました'); ttModal('option'); return true; }
  return false;
}
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('input', e => {
  if (!e.target || e.target.id !== 'ttHeroLv') return;
  TT.hlvSet = +e.target.value; const v = document.getElementById('ttHeroLvVal'); if (v) v.textContent = `Lv.${TT.hlvSet}（×${heroLvMulOf(TT.hlvSet).toFixed(2)}）`;
});
window.__hlv = { lv: id => heroLv(id), mul: lv => heroLvMulOf(lv), set: (id, lv) => heroSetLv(id, lv), gain: (id, x) => heroGainXp(id, x), need: lv => heroXpNeed(lv), data: () => heroLvData };
// ----- 調整用：全キャラ図鑑完成（元に戻せる） -----
const DEX_BACKUP = 'dungeonEcoDexBackup_v1';
const dexFullOn = () => !!loadJSON(DEX_BACKUP, null);
function dexAllIds() {
  const ids = new Set(DEX.map(d => d.id));
  try { for (const id of URA_ALL()) ids.add(id); } catch (e) {}
  for (const k in MONSTERS) ids.add(k);
  for (const k in HERO_TYPES) ids.add(k);
  return [...ids];
}
function dexFill() {
  if (!dexFullOn()) saveJSON(DEX_BACKUP, { dex: [...dex], ed: { ...dexEd }, v: JSON.parse(JSON.stringify(variantStore)) });
  for (const id of dexAllIds()) dex.add(id);
  try { for (const [id, k] of specialSlots()) { const r = variantStore[id] || (variantStore[id] = {}); if (!r[k]) r[k] = 1; } } catch (e) {}
  saveJSON(STORE_DEX, [...dex]); saveJSON('dungeonEcoVariant_v1', variantStore);
}
function dexRestore() {
  const b = loadJSON(DEX_BACKUP, null); if (!b) return false;
  dex.clear(); for (const id of b.dex || []) dex.add(id);
  for (const k in variantStore) delete variantStore[k]; Object.assign(variantStore, b.v || {});
  for (const k in dexEd) delete dexEd[k]; Object.assign(dexEd, b.ed || {});
  saveJSON(STORE_DEX, [...dex]); saveJSON('dungeonEcoVariant_v1', variantStore); saveJSON(STORE_DEX_ED, dexEd); saveJSON(DEX_BACKUP, null);
  return true;
}
function dexOptionHTML() {
  return `<div class="opt-row"><span>全キャラ図鑑完成</span><div><button class="obtn tgl ${dexFullOn() ? 'on' : ''}" data-tt="dexfull">${dexFullOn() ? 'ON：全キャラ・全魔物を図鑑に登録中' : 'OFF'}</button></div></div>
    <p class="opt-desc">調整用：ONにすると図鑑（魔物・勇者・配信者・特殊変異・禁断合体）をすべて登録し、図鑑の完成画面を確認できます。OFFに戻すと、ONにする前の図鑑の状態に戻ります。</p>`;
}

// =====================================================================
//  本家仕様の生態系（段階②）：誕生条件・骨とスケルトン・魔法陣ブロック・ドラゴンの丸のみと卵・リリスの魔力弾・クリア時進化
// =====================================================================
// 魔分ブロックの濃さで生まれる魔物（1〜59：生まれない／60〜99：エレメント／100〜499：リリス（100ごとにLv+1、最大Lv4）／500〜：ドラゴン）
function honkeManaKind(mp) {
  const H = HONKE.mana;
  if (mp >= H.dragon) return evoSpecies('dragon');                                   // 濃さに関係なくLv1（強化・進化していればそのLv）
  if (mp >= H.lilith) return evoSpecies('lilith');                                   // 濃さに関係なくLv1（強化・進化していればそのLv）
  if (mp >= H.elem) return treeAt('element', Math.max(G.levels ? G.levels.element | 0 : 0, (G.ticketLv && G.ticketLv.element) | 0));   // 強化画面で上げたLvのエレメントが生まれる
  return null;
}
const honkeIsDragonBlk = (x, y) => inB(x, y) && tile(x, y).t === 'rock' && tile(x, y).dragon;
// ドラゴンブロックの上下左右がすべて通路になったら「魔法陣ブロック」に変わる
function honkeAfterDig(x, y) {
  for (const [dx, dy] of [[0, 0], ...DIRS]) {
    const bx = x + dx, by = y + dy;
    if (!honkeIsDragonBlk(bx, by)) continue;
    if (!DIRS.every(([ex, ey]) => isPath(bx + ex, by + ey))) continue;
    const t = newTile('path'); t.circleBlk = true; G.map[by][bx] = t;
    burst(bx, by, ['#ffffff', '#202024', '#c040ff', '#ff60ff'], 18, true, true); shake(5, 0.3); hitstop(0.06);
    fx({ kind: 'aura', x: bx, y: by, life: 0.9, c: '#c040ff' });
    Sound.play('circle');
    msg('ドラゴンブロックが砕けて「魔法陣ブロック」になった！ 勇者が踏むと魔法陣が刻まれる。');
  }
}
// ----- 倒れた勇者の骨 → エレメントを吸収して育つ → つつくとスケルトン -----
//  ・骨は近くのエレメントを吸い込み、吸収値（1体あたり＝10×エレメントのLv）がたまる
//  ・吸収値で骨の色が変わり、つついた時に起き上がるスケルトンが強くなる
const BONE = { per: lv => 10 * lv, tiers: [0, 10, 30, 60, 100, 160, 240], cols: ['#e8e4d8', '#bfe6ff', '#6fe0ea', '#8cf08c', '#ffd860', '#d8a0ff', '#ff6a78'], lure: 4, absorbCd: 0.9 };
const boneTier = b => { let i = 0; BONE.tiers.forEach((v, k) => { if ((b.v || 0) >= v) i = k; }); return Math.min(i, EVO.skel.tree.length - 1); };
function honkeBones(h) {
  G.bones = G.bones || [];
  const b = G.bones.find(o => o.x === h.x && o.y === h.y);
  if (b) { b.n++; b.t = HONKE.boneLife; } else G.bones.push({ x: h.x, y: h.y, t: HONKE.boneLife, n: 1, v: 0, seed: Math.random() * 6 });
}
// 骨がとなりのエレメントを吸い込む（毎フレーム）
function boneAbsorbTick(dt) {
  for (const b of G.bones || []) {
    b.cd = (b.cd || 0) - dt; if (b.cd > 0) continue;
    const e = G.monsters.find(o => !o.dead && !o.fusing && MONSTERS[o.kind].group === 'element' && Math.abs(o.x - b.x) + Math.abs(o.y - b.y) <= 1);
    if (!e) continue;
    b.cd = BONE.absorbCd;
    const lv = MONSTERS[e.kind].lvl || 1, t0 = boneTier(b);
    e.dead = true; e.deathReason = 'eaten';
    b.v = (b.v || 0) + BONE.per(lv); b.t = HONKE.boneLife; b.pulse = 0.6;
    const t1 = boneTier(b);
    devourFx(charFrame(e.kind, FRAME_IDLE1), e.rx ?? e.x * CS, e.ry ?? e.y * CS, b, { col: BONE.cols[t1], dur: 0.6 });
    Sound.play('eat');
    if (t1 > t0) { delay(0.6, () => { burst(b.x, b.y, [BONE.cols[t1], '#ffffff'], 12); fx({ kind: 'aura', x: b.x, y: b.y, life: 0.7, c: BONE.cols[t1] }); }); if (dmCool('boneUp', 3)) msg(`勇者の骨がエレメントを吸収して色が変わった！（吸収値${b.v}）つつくと「${MONSTERS[treeAt('skel', t1)].name}」が起き上がる`); }
  }
}
function honkePokeBones(x, y) {
  const i = (G.bones || []).findIndex(o => o.x === x && o.y === y);
  if (i < 0) return false;
  const b = G.bones[i];
  if (!roomFor('skel')) { msg('スケルトン系が多すぎて、骨は起き上がらない…'); return true; }
  if (G.power < HONKE.boneCost) { msg(`骨をつつくには掘パワーが${HONKE.boneCost}必要です。`); return true; }
  G.power -= HONKE.boneCost;
  const tier = boneTier(b), kind = treeAt('skel', tier + (pickSkin === 'bone' ? 1 : 0));   // 魔界の骨ツルハシ：1段階強い
  if (--b.n <= 0) G.bones.splice(i, 1); else b.v = 0;          // 吸収値は起き上がった1体が持っていく
  const m = spawnMonster(kind, x, y); m.hunger = 100; m.flash = 0.3;
  fx({ kind: 'pick', x, y, life: 0.22 }); burst(x, y, [BONE.cols[tier], '#b8b8b0', '#ffffff'], 14, true); Sound.play('powan'); shake(3, 0.15);
  monSay(m, 'birth', 4, 0.5);
  msg(`勇者の骨をつついたら「${MONSTERS[kind].name}」が起き上がった！${tier ? `（骨の吸収値${BONE.tiers[tier]}以上）` : '（骨にエレメントを吸わせると、もっと強いスケルトンになる）'}　スケルトンがエレメントを吸収すると進化し、その場所に魔法陣が刻まれる`);
  return true;
}
// ----- 行動 -----
// 射線：まっすぐ結んだ線が通路だけを通るか（壁越しには撃たない）
function honkeLineClear(a, b) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d * 4));
  for (let i = 1; i < n; i++) { const x = Math.round(a.x + (b.x - a.x) * i / n), y = Math.round(a.y + (b.y - a.y) * i / n); if (!isPath(x, y)) return false; }
  return true;
}
function honkeShotTarget(m) {
  let best = null, bd = 1e9;
  for (const h of allHeroes()) { const d = manhattan(h, m); if (d < bd && straightOK(m, h, HONKE.lilithSense)) { best = h; bd = d; } }   // 上下左右の一直線上だけ（斜めには撃たない）
  return best;
}
function honkeFire(m, t, spread) {
  const dx = t.x - m.x, dy = t.y - m.y, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx) + (spread || 0);
  (G.lbul ||= []).push({ x: m.x, y: m.y, vx: Math.cos(a) * HONKE.lilithSpeed, vy: Math.sin(a) * HONKE.lilithSpeed, dmg: m.atk * HONKE.lilithDmg * (m.buffed || 1) * honkiRage(), age: 0, lv: MONSTERS[m.kind].lvl || 1, src: m });
}
function honkeAct(m, dt) {
  const S = MONSTERS[m.kind];
  if (S.shooter || S.group === 'mana' || S.group === 'dragon') honkeEat(m, dt);    // リリス：エレメント／デーモン：リリスとエレメント／ドラゴン：トカゲ・ムシ・スケルトン
  if (S.shooter) {                                         // リリス系：遠距離攻撃だけ（近接はしない）
    if (m.cast || m.pupa > 0) return false;
    m.shotT = (m.shotT || 0) - dt * honkiRage() * (m.smart > 0 ? 1.5 : 1);
    const t = honkeShotTarget(m);
    m.engaged = !!t;
    if (t && m.shotT <= 0) {
      m.shotT = HONKE.lilithInt; m.calmT = 0; m.atkAnim = 0.15; m.faceR = t.x > m.x ? true : t.x < m.x ? false : m.faceR;
      honkeFire(m, t, 0); if (m.king) honkeFire(m, t, 0.12);
      if (Math.random() < 0.3) Sound.play('magic');
    }
    return true;
  }
  if (S.heroEater) {                                       // ドラゴン系：弱った勇者を丸のみ
    m.eatCd = (m.eatCd || 0) - dt; m.biteCd = (m.biteCd || 0) - dt;
    { const pr = dragonPrey(m);                             // 左右7マス以内：勇者のほうへ速足で（1秒に1マス）。2マス以内：捕食のために近づいて噛みつき
      if (pr) { const st = Math.abs(pr.x - m.x) <= DRAGON_BITE ? 0.5 : 1.0; m.moveT = Math.min(m.moveT || 0, st); m.stepDur = st; } else m.stepDur = undefined;   // 描画の歩く速さも移動の間隔に合わせる
      if (pr && Math.abs(pr.x - m.x) <= DRAGON_BITE) { m.faceR = pr.x > m.x;
        if (Math.abs(pr.x - m.x) === 1 && m.biteCd <= 0 && !m.biteSeq && dragonArrived(m, pr) && !(pr.hp <= pr.maxHp * (S.nmab === 'bigBite' ? 0.5 : HONKE.dragonEatHp))) {
          m.biteCd = 1.3 + BITE_SEQ.n * BITE_SEQ.dur;   // 4回噛み終わってから次の噛みつきまでの間は今までどおり1.3秒
          m.biteSeq = { t: 0, n: 0, prey: pr, dmg: m.atk * 1.4 * specialHitMul(m) / BITE_SEQ.n }; } } }
    if (m.biteSeq) dragonBiteTick(m, dt);
    if (m.gulpD > 0) m.gulpD -= dt;
    if (m.eatCd <= 0) {
      const h = m.biteSeq ? null : allHeroes().find(o => manhattan(o, m) === 1 && o.y === m.y && dragonArrived(m, o) && o.hp > 0 && o.hp <= o.maxHp * (S.nmab === 'bigBite' ? 0.5 : HONKE.dragonEatHp) && !o.stealth);
      if (h) {
        m.gulpD = 0.45; m.faceR = h.x > m.x;   // 丸のみ：大きく首を伸ばしてパクッ
        m.eatCd = HONKE.dragonEatCd; h.eaten = true; h.hp = 0; m.ateHero = (m.ateHero || 0) + 1;
        m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.3); m.atkAnim = 0.3; m.flash = 0.15;
        devourFx(charFrame('hero_' + h.type + '_' + h.rank, FRAME_IDLE1), h.rx ?? h.x * CS, h.ry ?? h.y * CS, m, { col: '#ffb040', dur: 0.65 }); m.faceR = h.x > m.x ? true : h.x < m.x ? false : m.faceR;
        burst(h.x, h.y, ['#ff6030', '#ffd040', '#ffffff'], 8); shake(6, 0.35); hitstop(0.1); Sound.play('eat');
        viewer('dragon', 2, 3);
        msg(`${variantName(m)}が${h.name}を丸のみにした！（食べた数 ${m.ateHero}・HP回復）`);
      }
    }
    return false;
  }
  if (S.elemHunter) {                                      // スケルトン系：となりのエレメントを吸収して進化＋魔法陣
    m.absT = (m.absT || 0) - dt;
    if (m.absT <= 0) {
      m.absT = 0.6;
      const e = G.monsters.find(o => !o.dead && o !== m && MONSTERS[o.kind].group === 'element' && manhattan(o, m) <= 1 && !o.fusing);
      if (e) {
        e.dead = true; e.deathReason = 'eaten';
        devourFx(charFrame(e.kind, FRAME_IDLE1), e.rx ?? e.x * CS, e.ry ?? e.y * CS, m, { col: '#a0f0ff', dur: 0.6 });
        Sound.play('eat');
        const elv = MONSTERS[e.kind].lvl || 1, from = MONSTERS[m.kind].name, t = evoTier(m.kind);
        const up = t >= 0 && t < EVO.skel.tree.length - 1 && !isTerminal(m);
        if (up) { evolveBy(m, 1); m.hp = m.maxHp; }
        const c = makeCircle(e.x, e.y, 20 + elv * 10, `（${from}がエレメントを吸収した跡）`);
        msg(`${from}がエレメントを吸収した！${up ? `　「${MONSTERS[m.kind].name}」に進化！` : '（最終形態）'}${c ? '　吸収した場所に魔法陣が刻まれた' : ''}`);
      }
    }
    return false;
  }
  return false;
}
// ドラゴン系：横にだけ歩く（行き止まりで向きを変える）
// ドラゴン：同じ段（左右）7マス以内に勇者が見えたら、そちらを向いて近づく（となりまで）
const DRAGON_SEEK = 7, DRAGON_BITE = 2;
// 噛みつき：1回の攻撃で4回ガブガブ噛む。1噛み0.22秒、噛む瞬間に頭を前へ突き出し、口を開け閉めする（合計ダメージは今までと同じ）
const BITE_SEQ = { n: 4, dur: 0.22, hit: 0.5, lunge: 7 };
function dragonBiteTick(m, dt) {
  const B = m.biteSeq; B.t += dt;
  m.moveT = Math.max(m.moveT || 0, 0.15);                  // 噛んでいる間はその場で踏んばる
  const pr = B.prey;
  while (B.n < BITE_SEQ.n && B.t >= (B.n + BITE_SEQ.hit) * BITE_SEQ.dur) {
    B.n++;
    if (pr && pr.hp > 0 && !pr.eaten && pr.y === m.y && Math.abs(pr.x - m.x) === 1) {
      m.faceR = pr.x > m.x; G.statusSrc = m; hurtHero(pr, B.dmg); G.statusSrc = null;
      fx({ kind: 'hit', x: pr.x, y: pr.y, life: 0.18, c: '#ff9040' });
      popAt({ text: B.n === BITE_SEQ.n ? 'ガブッ！' : 'ガブ', x: pr.x * CS + CS / 2 + (B.n - 2.5) * 5, y: pr.y * CS - 6 - B.n * 3, t: 0.45, color: '#ffb060' });
      if (B.n === 1 || B.n === BITE_SEQ.n) Sound.play('eat');
    }
  }
  if (B.t >= BITE_SEQ.n * BITE_SEQ.dur) m.biteSeq = null;
}
// 描画用：今の噛み1回分の進み具合（0〜1）。噛んでいないときは -1
// ちゃんと1マス隣まで歩いて来てから（画面の上でも隣に着いてから）噛む・食べる
function dragonArrived(m, h) {
  const near = (o, k) => o.rx == null || (Math.abs(o.rx - o.x * CS) < k && Math.abs((o.ry ?? o.y * CS) - o.y * CS) < k);
  return near(m, 3) && near(h, 10);
}
function biteFrac(m) { const B = m.biteSeq; if (!B) return -1; const k = (B.t / BITE_SEQ.dur) % 1; return B.t >= BITE_SEQ.n * BITE_SEQ.dur ? -1 : k; }
function dragonPrey(m) {
  let best = null, bd = 99;
  for (const h of allHeroes()) { if (h.y !== m.y || h.stealth) continue; const d = Math.abs(h.x - m.x); if (d >= 1 && d <= DRAGON_SEEK && d < bd && honkeLineClear(m, h)) { best = h; bd = d; } }
  return best;
}
function honkeHoriz(m) {
  const pr = dragonPrey(m);
  if (pr) { const dx = Math.sign(pr.x - m.x); m.hdir = dx; m.faceR = dx > 0; if (Math.abs(pr.x - m.x) <= 1) return null; const nx = m.x + dx; return isPath(nx, m.y) ? { x: nx, y: m.y } : null; }   // 前を向いて勇者のほうへ
  m.hdir = m.hdir || (Math.random() < 0.5 ? -1 : 1);
  for (let k = 0; k < 2; k++) {
    const nx = m.x + m.hdir;
    if (isPath(nx, m.y) && m.y > 0) { m.faceR = m.hdir > 0; return { x: nx, y: m.y }; }
    m.hdir = -m.hdir;
  }
  return null;
}
const honkeHold = (m, heroes) => !!(MONSTERS[m.kind].shooter && heroes.length && honkeShotTarget(m));
function honkeTarget(m, heroes) {
  const S = MONSTERS[m.kind];
  if (S.elemHunter) return nearest(heroes, m, 4) || nearestMon(m, SEARCH_RANGE, o => MONSTERS[o.kind].group === 'element') || null;
  if (S.shooter && m.hunger < 85) { const e = nearestMon(m, SEARCH_RANGE, o => MONSTERS[o.kind].group === 'element'); if (e && !(heroes.length && honkeShotTarget(m))) return e; }   // リリス：おなかがすくとエレメントを探す
  if (S.group === 'mana' && m.hunger < 70) { const h = nearest(heroes, m, 4); if (h) return h; const s = nearestMon(m, SEARCH_RANGE, o => ['lilith', 'element'].includes(MONSTERS[o.kind].group)); if (s) return s; }   // デーモン：おなかがすくとリリス・エレメントを探す
  if ((S.lvl || 0) >= 8 && (S.mossLike || S.group === 'element')) { const h = nearest(heroes, m, 4); if (h) return h; }
  if (S.group === 'element' && (S.lvl || 0) < 8 && G.bones && G.bones.length) { let b = null, bd = BONE.lure + 1; for (const o of G.bones) { const d = Math.abs(o.x - m.x) + Math.abs(o.y - m.y); if (d < bd) { bd = d; b = o; } } if (b) return { x: b.x, y: b.y }; }   // エレメントは勇者の骨に引き寄せられる
  return undefined;
}
// コケ・エレメントLv8以上：攻撃とHPを強調
function honkeLv8(S, k) { return (S.lvl || 0) >= 8 && (S.mossLike || S.group === 'element') ? HONKE.lv8[k] : 1; }
// 歩いた時：エレメントの魔分吸収（自然進化はLv5まで）・Lv8以上の撒き散らし
function honkeStep(m) {
  const S = MONSTERS[m.kind], lv = S.lvl || 0;
  if (S.group === 'element') {
    // 吸って吐いて：当たったマスから魔分を1吸ったら、次に当たったマスへ1吐く（交互・時間や確率では動かない）
    ecoQueue(m, 'mp', t => !t.wet && !t.src, () => {         // 着いてから、触れている壁にだけ吸う・吐く
      if (lv < HONKE.elemNatMax && !isTerminal(m)) {
        m.absorb = (m.absorb || 0) + 1;
        if (m.absorb >= HONKE.elemAbsorb) { m.absorb = 0; const from = MONSTERS[m.kind].name; if (evolveBy(m, 1) && Math.random() < 0.5) msg(`${from}が土の魔分を吸って「${MONSTERS[m.kind].name}」に進化した！`); }
      }
    });
  }
  if (lv >= 8 && (S.mossLike || S.group === 'element')) {
    for (const t of soilAround(m.x, m.y, false)) {
      if (t.src || t.wet) continue;
      if (S.mossLike) { if (t.mana === 0) addNp(t, HONKE.lv8.scatter); } else addMp(t, HONKE.lv8.scatter);
    }
    if (FXS.on && Math.random() < 0.5) addParticle({ x: m.x * CS + 8 + rnd(16), y: m.y * CS + 22, vx: (Math.random() - 0.5) * 30, vy: -20, life: 0.7, max: 0.7, size: 2, color: S.mossLike ? '#a0ff80' : '#d090ff' });
  }
}
// まだ勇者を食べていないドラゴンを5回つつく：養分と魔分を周りの土に撒く（体力を少し削る・15秒に1回）
function honkeDragonScatter(m) {
  if ((m.scatterAt || -99) > G.stageTime - 15) { msg(`${variantName(m)}は少し前に撒いたばかり。しばらく待とう（15秒に1回）`); return; }
  m.scatterAt = G.stageTime;
  let n = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = m.x + dx, y = m.y + dy; if (!inB(x, y) || tile(x, y).t !== 'soil' || tile(x, y).src) continue;
    const t = tile(x, y); addNp(t, 40); addMp(t, 40); n++;
  }
  m.hp = Math.max(1, m.hp - m.maxHp * 0.25);
  burst(m.x, m.y, ['#7dff7d', '#d090ff', '#ffd040'], 20, true); shake(4, 0.25); Sound.play('mimic');
  msg(`${variantName(m)}をつついたら、まわりの土${n}マスに養分と魔分を撒き散らした！（進化は虫眼鏡の「突然変異」＝つつき進化か、クリア時に）`);
}
// ドラゴンが倒れると、まわりの土に養分と魔分を大量に還す
function honkeDeath(m, r) {
  const S = MONSTERS[m.kind];
  if (S.group !== 'dragon' || r === 'eaten') return false;
  const k = 60 + (S.lvl || 1) * 20;
  for (const t of soilAround(m.x, m.y, true)) if (!t.src) { addNp(t, k); addMp(t, k); }
  releaseMana(m.x, m.y, 6);
  fx({ kind: 'aura', x: m.x, y: m.y, life: 0.9, c: '#ff8040' });
  return true;
}
// ステージクリア時：ドラゴン系・エレメント系は掘りパワーを払って1段階進化（Lvの低い順に、払える分だけ）
function honkeClearEvo() {
  const list = G.monsters.filter(m => !m.dead && !isTerminal(m) && ['mana'].includes(MONSTERS[m.kind].group) && evoTier(m.kind) >= 0 && evoTier(m.kind) < EVO[MONSTERS[m.kind].group].tree.length - 1)
    .sort((a, b) => (MONSTERS[a.kind].lvl || 0) - (MONSTERS[b.kind].lvl || 0));
  let n = 0, spent = 0, skip = 0;
  for (const m of list) {
    const cost = HONKE.clearEvoCost(MONSTERS[m.kind].lvl || 1);
    if (G.power < cost) { skip++; continue; }
    G.power -= cost; spent += cost;
    if (evolveBy(m, 1)) { m.hp = m.maxHp; n++; }
  }
  if (n || skip) msg(`クリア進化：デーモン系${n}体が掘りパワー${spent}で進化した！${skip ? `（掘りパワー不足で${skip}体は見送り）` : ''}`);
  G.lastClearEvo = { n, spent, skip };
}
// 毎フレーム：魔力弾・骨・魔法陣ブロック
function honkeTick(dt) {
  G.bones = G.bones || []; G.lbul = G.lbul || [];
  for (const b of G.bones) { b.t -= dt; if (b.pulse > 0) b.pulse -= dt; }
  boneAbsorbTick(dt); devourTick(dt); ecoArriveTick();
  if (G.bones.length) G.bones = G.bones.filter(b => b.t > 0);
  const heroes = allHeroes();
  // 勇者が魔法陣ブロックを踏むと魔法陣が刻まれる
  for (const h of heroes) {
    const t = tile(h.x, h.y);
    if (t && t.circleBlk && !circleAt(h.x, h.y)) {
      const c = makeCircle(h.x, h.y, 30, `（${h.name}が魔法陣ブロックを踏んだ）`);
      if (c) { t.circleBlk = false; shake(4, 0.25); viewer('circle', 1, 3); }
    }
  }
  // セーブクリスタルに触れた勇者のパーティは、そこにセーブされる（全滅してもそこから復活）
  if (G.crystals && G.crystals.length) for (const p of G.parties) for (const h of p.members) {
    if (h.hp <= 0 || !h.entered) continue;
    const k = G.crystals.find(o => o.x === h.x && o.y === h.y);
    if (k && k.pid !== p.id && !(k.pids || []).includes(p.id)) { (k.pids ||= []).push(p.id); k.flash = 0.4; popAt({ text: 'セーブ！', x: k.x * CS + CS / 2, y: k.y * CS - 10, t: 1.0, color: '#80e0ff' }); }
  }
  // リリスの魔力弾：勇者か壁に当たるまで消えない（0.1マス刻みで判定）
  for (const b of G.lbul) {
    b.age += dt;
    if (b.home && typeof nmBulletSteer === 'function') nmBulletSteer(b, dt);   // アンドロイド・リリス：追尾
    const steps = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vy) * dt / 0.1));
    for (let i = 0; i < steps && !b.done; i++) {
      b.x += b.vx * dt / steps; b.y += b.vy * dt / steps;
      const tx = Math.round(b.x), ty = Math.round(b.y);
      if (!inB(tx, ty) || !isPath(tx, ty)) { b.done = true; b.wall = true; break; }
      const h = heroes.find(o => o.hp > 0 && Math.hypot(o.x - b.x, o.y - b.y) < 0.5);
      if (h) { b.done = true; hurtHero(h, b.dmg * casterMul(h, VS_CASTER)); if (typeof nmBulletHit === 'function') nmBulletHit(b, h); if (b.src && !b.src.dead && MONSTERS[b.src.kind].drain) forbiddenDrain(b.src, b.dmg); if (b.src && !b.src.dead && Math.random() < 0.15) confuseHero(h); burst(Math.round(b.x), Math.round(b.y), ['#ff60c0', '#ffd0f0', '#ffffff'], 6); }
    }
    if (b.wall && FXS.on) for (let k = 0; k < 4; k++) addParticle({ x: b.x * CS + 16, y: b.y * CS + 16, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, life: 0.35, max: 0.35, size: 2, color: '#ff80d0' });
    if (b.age > 10) b.done = true;
  }
  if (G.lbul.length) G.lbul = G.lbul.filter(b => !b.done);
  if (G.lbul.length > 160) G.lbul.splice(0, G.lbul.length - 160);
}
window.__honke = { manaKind: mp => honkeManaKind(mp), clearEvo: () => honkeClearEvo(), bones: h => honkeBones(h), pokeBones: (x, y) => honkePokeBones(x, y), afterDig: (x, y) => honkeAfterDig(x, y), HONKE };

// =====================================================================
//  水に浮かぶ蓮：時間とともに4段階で咲く（つぼみ→ふくらみ→半開き→満開）
//  満開の蓮の上を通った魔物（コケ・エレメント以外）は賢くなり、勇者と効率よく戦う
// =====================================================================
// 蓮の一生（本家仕様）
//  ・誕生：養分のある土（養分マス）に接している水マスに、5秒水が触れ続けると、つぼみが生まれる
//  ・成長：水の中をゆっくり漂いながら、触れた養分マスの養分・水に溶けた養分を1ずつ吸って育つ（時間では育たない）
//  ・3つ吸うごとに1段階（つぼみ→ふくらみ→半開き→満開）。満開の蓮の上を通った魔物（コケ・エレメント以外）は賢くなる
//  ・勇者の近接攻撃でしか散らない（魔法・スキルでは散らない）
const LOTUS = { seedT: 5, food: 3, absorbT: 1.6, driftT: 1.1, max: 20, gap: 1 };   // 軍知能のために最大20本・ほかの蓮のとなりには生まれない   // gap：ほかの蓮から2マス以内には生まれない
function lotusStage(k) { const a = (G.lotusAge && G.lotusAge.get(k)) || 0; return 1 + Math.min(3, Math.floor(a / LOTUS.food)); }
const lotusWater = (x, y) => inB(x, y) && y > 0 && isPath(x, y) && G.wq[y][x] >= WET_LEVEL;
const lotusNutSoil = (x, y) => DIRS.map(([dx, dy]) => ({ x: x + dx, y: y + dy })).filter(p => inB(p.x, p.y) && tile(p.x, p.y).t === 'soil' && !tile(p.x, p.y).src && tile(p.x, p.y).np >= 10);
function lotusMove(k0, k1) {
  G.lotus.delete(k0); G.lotus.add(k1);
  for (const M of [G.lotusAge, G.lotusPos, G.lotusT]) if (M && M.has(k0)) { M.set(k1, M.get(k0)); M.delete(k0); }
}
function lotusTick(dt) {
  armyIQTick();
  G.lotusAge = G.lotusAge || new Map(); G.lotusPos = G.lotusPos || new Map(); G.lotusT = G.lotusT || new Map(); G.lotusSeed = G.lotusSeed || new Map();
  // ① つぼみの誕生：養分マスに接した水マスで5秒
  G.lotusSeedT = (G.lotusSeedT || 0) + dt;
  if (G.lotusSeedT >= 0.25) {
    const st = G.lotusSeedT; G.lotusSeedT = 0;
    const seen = new Set();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (!lotusWater(x, y) || !lotusNutSoil(x, y).length) continue;
      const k = key(x, y); seen.add(k);
      const t = (G.lotusSeed.get(k) || 0) + st; G.lotusSeed.set(k, t);
      if (t >= LOTUS.seedT && !G.lotus.has(k) && G.lotus.size < LOTUS.max && ![...G.lotus].some(o => Math.abs(o % W - x) + Math.abs(((o / W) | 0) - y) <= LOTUS.gap)) {
        G.lotus.add(k); G.lotusAge.set(k, 0); G.lotusPos.set(k, { x, y }); G.lotusT.set(k, { a: LOTUS.absorbT, d: LOTUS.driftT * (0.6 + Math.random() * 0.8) });
        G.lotusSeed.set(k, -LOTUS.seedT * 2);                 // 同じ所からすぐ次は生まれない
        burst(x, y, ['#40c060', '#a0ff90'], 5);
        if (!G.lotusSaid) { G.lotusSaid = true; maouSay('lotus'); }
      }
    }
    for (const k of [...G.lotusSeed.keys()]) if (!seen.has(k)) G.lotusSeed.delete(k);
  }
  // ② 漂う・吸う・育つ
  for (const k of [...G.lotus]) {
    let x = k % W, y = (k / W) | 0, kk = k;
    if (!G.lotusPos.has(k)) G.lotusPos.set(k, { x, y });
    if (!G.lotusT.has(k)) G.lotusT.set(k, { a: LOTUS.absorbT, d: LOTUS.driftT });
    const T = G.lotusT.get(k);
    T.d -= dt;
    if (T.d <= 0) {                                          // 漂う：となりの水マスへ（流れの向き・水面寄りを好む）
      T.d = LOTUS.driftT * (0.7 + Math.random() * 0.8);
      const fl = G.wflow ? G.wflow[y][x] : 0;
      const opts = DIRS.map(([dx, dy]) => ({ x: x + dx, y: y + dy, dx, dy })).filter(p => lotusWater(p.x, p.y) && !G.lotus.has(key(p.x, p.y)));
      if (opts.length && Math.random() < 0.75) {
        const w = opts.map(p => 1 + (p.dy < 0 ? 1.5 : p.dy > 0 ? -0.6 : 0) + p.dx * fl * 2 + (lotusNutSoil(p.x, p.y).length ? 0.6 : 0)).map(v => Math.max(0.1, v));
        let r = Math.random() * w.reduce((a, b) => a + b, 0), pick = opts[0];
        for (let i = 0; i < opts.length; i++) { r -= w[i]; if (r <= 0) { pick = opts[i]; break; } }
        kk = key(pick.x, pick.y); lotusMove(k, kk); x = pick.x; y = pick.y;
      }
    }
    T.a -= dt;
    if (T.a <= 0) {                                          // 吸う：触れている養分マス、または水に溶けた養分から1
      T.a = LOTUS.absorbT / ((G.mods && G.mods.lotusRate) || 1);
      const soils = lotusNutSoil(x, y).sort((a, b) => tile(b.x, b.y).np - tile(a.x, a.y).np);
      let got = false;
      if (soils.length) { const p = soils[0], t = tile(p.x, p.y); t.np = Math.max(0, t.np - 10); suckFx({ x: p.x, y: p.y, t }, { x, y, rx: x * CS, ry: y * CS }, false, true); got = true; }
      else if (G.wn[y][x] >= 1) { G.wn[y][x] -= 1; got = true; }
      if (got) {
        const s0 = lotusStage(kk); G.lotusAge.set(kk, (G.lotusAge.get(kk) || 0) + 1); const s1 = lotusStage(kk);
        if (s1 > s0) {
          burst(x, y, ['#ff90c0', '#ffffff', '#40c060'], s1 >= 4 ? 10 : 4);
          if (s1 >= 4) { fx({ kind: 'aura', x, y, life: 0.8, c: '#ff90c0' }); if (dmCool('lotusFull', 8)) msg('蓮が満開になった！ 上を通った魔物（コケ・エレメント以外）は賢くなり、勇者と上手に戦う。勇者に刈り取られないよう守ろう'); }
        }
      }
    }
  }
  // ③ 見た目の位置：漂う先へなめらかに
  const kf = 1 - Math.exp(-dt * 2.5);
  for (const k of G.lotus) { const P = G.lotusPos.get(k), x = k % W, y = (k / W) | 0; P.x += (x - P.x) * kf; P.y += (y - P.y) * kf; }
  for (const M of [G.lotusAge, G.lotusPos, G.lotusT]) for (const k of [...M.keys()]) if (!G.lotus.has(k)) M.delete(k);
}
// 勇者の蓮刈り：水に咲いた蓮を見つけると刈り取りに行き、魔物が賢くなれないようにする
//  ・満開（4段階目）は8マス先からでも狙う。咲きかけ（2〜3段階目）は5マス以内。つぼみ（1段階目）は無視
//  ・剣や拳の近接攻撃で刈る（魔法・スキルでは散らない）。回復役は刈らない。刈った勇者は20秒は次の蓮を狙わない。刈られた水は養分が抜けて、しばらく蓮が生えない
const LOTUS_CUT = { sightFull: 8, sight: 5, cd: 20, cdSame: 6 };
const LOTUS_CUT_LINES = ['この花、魔物を賢くしてるな…刈っとこ', '蓮は刈る。慈悲はない', '花摘みも勇者の仕事です', 'はい除草〜', 'きれいな花には魔物がつく、ってね'];
function heroLotusGoal(h) {
  if (!G.lotus || !G.lotus.size || h.role === 'healer' || h.carrying || h.fleeing || (h.lotusCd || 0) > G.stageTime) return null;
  let best = null, bs = -1e9;
  for (const k of G.lotus) {
    const x = k % W, y = (k / W) | 0, st = lotusStage(k), d = Math.abs(x - h.x) + Math.abs(y - h.y);
    if (st < 2 || d > (st >= 4 ? LOTUS_CUT.sightFull : LOTUS_CUT.sight)) continue;
    const sc = st * 10 - d * 3; if (sc > bs) { bs = sc; best = { x, y, k, st }; }
  }
  if (!best) { h.lotusGoal = null; return null; }
  if (h.x === best.x && h.y === best.y || manhattan(h, best) <= 1) { if ((h.atkT || 0) <= 0) heroCutLotus(h, best); return 'wait'; }   // 近接攻撃で刈る（攻撃の間隔ぶん待つ）
  const n = bfsNext(h, best);
  if (!n) return null;
  if (h.lotusGoal !== best.k) { h.lotusGoal = best.k; setBubble(h, 'ex'); if (best.st >= 4 && dmCool('lotusAim', 6)) msg(`${h.name}が満開の蓮に気づいた！ 刈り取るつもりだ…守れ！`); }
  return n;
}
function heroCutLotus(h, L) {
  if (!G.lotus.has(L.k)) return;
  G.lotus.delete(L.k); if (G.lotusAge) G.lotusAge.delete(L.k);
  if (G.wn && G.wn[L.y]) G.wn[L.y][L.x] = 0;                // 養分ごと刈る：しばらく生えない
  h.lotusCd = G.stageTime + LOTUS_CUT.cd; h.lotusGoal = null;
  h.atkAnim = 0.25; h.atkT = h.atkInt || 1; h.lastAtk = G.stageTime; fx({ kind: 'slashArc', x: L.x, y: L.y, life: 0.2, flip: h.x > L.x });
  burst(L.x, L.y, ['#ff90c0', '#ffd0e4', '#40c060'], L.st >= 4 ? 14 : 8);
  fx({ kind: 'aura', x: L.x, y: L.y, life: 0.5, c: '#ffffff' });
  if (typeof Sound !== 'undefined' && Sound.play) Sound.play('slash');
  G.lotusCut = (G.lotusCut || 0) + 1;
  if (DM.on && dmCool('lotusCutSay', 4)) dmPush(`【${h.name}】${LOTUS_CUT_LINES[rnd(LOTUS_CUT_LINES.length)]}`, heroGold(h) ? DM_COLORS.heroB : DM_COLORS.heroA, 0, 'hero');
  if (dmCool('lotusCutMsg', 3)) msg(L.st >= 4 ? `${h.name}が満開の蓮を刈り取った！ 魔物が賢くなれなくなる…` : `${h.name}が咲きかけの蓮を刈り取った！`);
}
// ----- 軍知能：満開の蓮の数で魔物の軍全体が賢くなる -----
//  Lv1（満開3〜6本）：全魔物の攻撃速度1.3倍 ／ Lv2（7〜10本）：＋集団で固まって行動 ／ Lv3（11本以上・最高）：＋全魔物が射程3の遠距離攻撃
//  （コケ・エレメントは進み方の絶対ルールがあるので、集団行動には加わらない）
const ARMY_IQ = { lv1: 3, lv2: 7, lv3: 11, atkSpd: 1.3, range: 3, names: ['', '攻撃速度アップ', '集団行動', '全軍遠距離攻撃'] };
function armyIQ() { if (!G.lotus || !G.lotus.size) return 0; let n = 0; for (const k of G.lotus) if (lotusStage(k) >= 4) n++; G.fullLotus = n; return n >= ARMY_IQ.lv3 ? 3 : n >= ARMY_IQ.lv2 ? 2 : n >= ARMY_IQ.lv1 ? 1 : 0; }
const armyAtkMul = () => (G.armyIQ || 0) >= 1 ? 1 / ARMY_IQ.atkSpd : 1;
const armyRange = (m, r) => (G.armyIQ || 0) >= 3 && !MONSTERS[m.kind].mossLike && MONSTERS[m.kind].group !== 'element' ? Math.max(r, ARMY_IQ.range) : r;
function armyIQTick() {
  const lv = armyIQ(), was = G.armyIQ || 0; G.armyIQ = lv;
  if (lv !== was) {
    if (lv > was) { msg(`軍知能 Lv${lv}！ 満開の蓮${G.fullLotus}本で魔物の軍が賢くなった（${ARMY_IQ.names.slice(1, lv + 1).join('・')}）`); G.toast = { text: `🪷 軍知能 Lv${lv}：${ARMY_IQ.names[lv]}`, t: 2.4 }; Sound.play('evolve'); }
    else msg(`軍知能がLv${lv}に下がった…（満開の蓮${G.fullLotus}本）`);
  }
}
// 集団行動（軍知能Lv2〜）：ふらふら歩く時は、近くの仲間の群れの方へ寄っていく
function armyGroupStep(m, opts) {
  if ((G.armyIQ || 0) < 2 || !opts.length) return null;
  const S = MONSTERS[m.kind]; if (S.mossLike || S.group === 'element' || S.horiz) return null;
  let sx = 0, sy = 0, n = 0; for (const o of G.monsters) { if (o === m || o.dead || MONSTERS[o.kind].mossLike) continue; const d = Math.abs(o.x - m.x) + Math.abs(o.y - m.y); if (d <= 8) { sx += o.x; sy += o.y; n++; } }
  if (n < 2) return null; const cx = sx / n, cy = sy / n;
  if (Math.abs(cx - m.x) + Math.abs(cy - m.y) <= 1.5) return null;
  return opts.slice().sort((a, b) => (Math.abs(a.x - cx) + Math.abs(a.y - cy)) - (Math.abs(b.x - cx) + Math.abs(b.y - cy)))[0];
}
// 賢い狙い：回復役 → 魔法使い → 残りHPの割合が低い勇者
function smartPick(foes, m) {
  const pr = h => (h.decoy ? -10 : 0) + (h.role === 'healer' ? 0 : h.role === 'mage' ? 1 : 2) + h.hp / Math.max(1, h.maxHp);
  return foes.slice().sort((a, b) => pr(a) - pr(b) || manhattan(a, m) - manhattan(b, m))[0];
}
// 賢い立ち回り：HPが3割を切ったら勇者から離れて回復、元気なら弱った勇者・後衛へ回り込む（仲間と同じマスは避ける）
function smartMove(m, heroes, next) {
  const S = MONSTERS[m.kind];
  if (!(m.smart > 0) || S.mossLike || S.group === 'element' || S.horiz || !heroes.length || m.pupa > 0) return undefined;
  const pass = passFor(mediumOf(m));
  const opts = pathNeighbors(m.x, m.y).filter(n => n.y > 0 && pass(n.x, n.y));
  if (!opts.length) return undefined;
  const near = heroes.filter(h => manhattan(h, m) <= 6);
  if (!near.length) return undefined;
  const crowd = (x, y) => G.monsters.filter(o => !o.dead && o !== m && o.x === x && o.y === y).length;
  if (m.hp < m.maxHp * 0.3) {                               // 退却：一番近い勇者から遠ざかる
    const far = opts.map(n => ({ n, d: Math.min(...near.map(h => manhattan(h, n))) })).sort((a, b) => b.d - a.d)[0];
    if (far && far.d > Math.min(...near.map(h => manhattan(h, m)))) { if (Math.random() < 0.05) monSay(m, 'flee', 10); return far.n; }
    return undefined;
  }
  const t = smartPick(near, m);
  if (!t || manhattan(t, m) <= (S.range || 1)) return null;                  // もう狙える位置：その場で攻撃
  const step = bfsNextM(m, t, pass, 400);
  if (step && crowd(step.x, step.y) >= 1) {                 // 仲間が詰まっている：空いている横道から回り込む
    const alt = opts.filter(n => !crowd(n.x, n.y)).sort((a, b) => manhattan(a, t) - manhattan(b, t))[0];
    if (alt && manhattan(alt, t) <= manhattan(m, t)) return alt;
  }
  return step || undefined;
}

// =====================================================================
//  水の流れ：足元の水が引いた（流れていった）水棲の魔物は、流れに引っ張られて近くの水へスーッと運ばれる
//  1マスずつ短い間隔で運ぶので、描画はなめらかにすべる（ワープしない）
// =====================================================================
const WCARRY = { step: 0.26, range: 5, maxSteps: 8 };
function waterCarryTick(dt) {
  for (const m of G.monsters) {
    if (m.dead) continue;
    const S = MONSTERS[m.kind];
    if (!S.aquatic || S.fly || m.layEgg || m.pupa > 0 || m.frozen > 0 || m.chew) { m.wasWet = false; continue; }
    const inW = isWater(m.x, m.y);
    if (m.wasWet && !inW && !(m.drift > 0)) m.drift = WCARRY.maxSteps;          // 足元の水が流れていった
    if (inW && G.fall[m.y] && G.fall[m.y][m.x] && isPath(m.x, m.y + 1) && !(m.drift > 0)) m.drift = 2;   // 落ちる水に乗って下へ
    m.wasWet = inW;
    if (!(m.drift > 0)) continue;
    m.driftT = (m.driftT || 0) - dt;
    if (m.driftT > 0) continue;
    let next = null;
    if (inW && G.fall[m.y] && G.fall[m.y][m.x] && isPath(m.x, m.y + 1)) next = { x: m.x, y: m.y + 1 };
    else if (!inW) { const f = bfsFind(m, (x, y) => isWater(x, y), (x, y) => isPath(x, y), WCARRY.range); next = f && f.next; }
    if (!next) { m.drift = 0; continue; }
    m.prev = { x: m.x, y: m.y }; m.x = next.x; m.y = next.y;
    m.stepDur = WCARRY.step; m.driftT = WCARRY.step; m.moveT = Math.max(m.moveT, WCARRY.step + 0.2); m.drift--;
    if (isWater(m.x, m.y) && !(G.fall[m.y] && G.fall[m.y][m.x])) m.drift = 0;   // 水に戻れたら止まる
    if (FXS.on && Math.random() < 0.5) addParticle({ x: m.x * CS + 8 + rnd(16), y: m.y * CS + 24, vx: (Math.random() - 0.5) * 30, vy: -20, life: 0.4, max: 0.4, size: 2, color: '#9aeef2' });
  }
}

// ----- 捕食：リリスはエレメントを食べて分裂／デーモンはリリスとエレメント／ドラゴンはトカゲ・ムシ・スケルトン（と勇者）を食べる -----
const HEAT = { lilithSplit: 2, cd: 1.2 };
function honkeEat(m, dt) {
  m.eatCd2 = (m.eatCd2 || 0) - dt;
  if (m.eatCd2 > 0 || m.pupa > 0 || m.cast) return;
  const S = MONSTERS[m.kind], lil = !!S.shooter, dr = S.group === 'dragon';
  if (lil ? m.hunger >= 100 : m.hunger >= 90) return;
  const diet = lil ? ['element'] : dr ? ['lizard', 'bug', 'skel'] : ['lilith', 'element'];   // 食べるもの
  const prey = G.monsters.find(o => !o.dead && o !== m && !o.fusing && manhattan(o, m) <= 1 && diet.includes(MONSTERS[o.kind].group) && (dr ? o.y === m.y : (o.x === m.x || o.y === m.y)));   // ドラゴンは左右の獲物だけ
  if (!prey) return;
  m.eatCd2 = HEAT.cd;
  prey.dead = true; prey.deathReason = 'eaten';
  devourFx(charFrame(prey.kind, FRAME_IDLE1), prey.rx ?? prey.x * CS, prey.ry ?? prey.y * CS, m, { col: lil ? '#ff80d0' : dr ? '#ffb040' : '#c060ff' }); m.faceR = prey.x > m.x ? true : prey.x < m.x ? false : m.faceR; m.atkAnim = 0.25; Sound.play('eat');
  if (lil) {
    m.hunger = Math.min(100, m.hunger + 45); m.elemEat = (m.elemEat || 0) + 1;
    if (m.elemEat >= (S.nmab === 'gemSplit' ? 1 : HEAT.lilithSplit)) {   // ローズクォーツリリスは1体で分裂
      const spot = breedSpot(m);
      if (spot && roomFor(m.kind)) {
        m.elemEat = 0; m.hunger = Math.max(40, m.hunger - 30);
        const c = spawnMonster(m.kind, spot.x, spot.y); c.hunger = 70; c.flash = 0.3;
        fx({ kind: 'heart', x: m.x, y: m.y, life: 0.6 }); burst(m.x, m.y, ['#ff60c0', '#ffd0f4', '#ffffff'], 12);
        if (Math.random() < 0.5) msg(`${MONSTERS[m.kind].name}がエレメントを食べて分裂した！`);
      }
    }
  } else {
    m.hunger = 100; m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.2); fx({ kind: 'heart', x: m.x, y: m.y, life: 0.6 });
    if (Math.random() < 0.4) msg(`${MONSTERS[m.kind].name}が${MONSTERS[prey.kind].name}を${dr ? '丸のみにした' : 'ペロリと食べて満腹になった'}！`);
  }
}

// 捕食・吸収のモーション：獲物が弧を描いて吸い込まれ、だんだん小さく・のびて消える。捕食側はゴクンとふくらむ
function devourFx(img, sx, sy, tgt, opt = {}) {
  if (!FXS.on || !img) return;
  (G.devour ||= []).push({ img, sx, sy, tgt, t: 0, dur: opt.dur || 0.55, col: opt.col || '#ffffff', lift: opt.lift ?? (14 + Math.random() * 8) * (Math.random() < 0.5 ? -1 : 1), g: false });
  if (G.devour.length > 40) G.devour.splice(0, G.devour.length - 40);
}
function devourTick(dt) {
  if (!G.devour || !G.devour.length) return;
  for (const d of G.devour) {
    d.t += dt; const k = Math.min(1, d.t / d.dur);
    if (!d.g && k > 0.72) { d.g = true; if (d.tgt && d.tgt.kind) { d.tgt.gulp = 0.35; d.tgt.hop = 0.2; } if (d.tgt && d.tgt.pulse !== undefined) d.tgt.pulse = 0.6;
      const tx = (d.tgt.rx ?? d.tgt.x * CS) + CS / 2, ty = (d.tgt.ry ?? d.tgt.y * CS) + CS / 2;
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; addParticle({ x: tx + Math.cos(a) * 14, y: ty + Math.sin(a) * 10, vx: -Math.cos(a) * 40, vy: -Math.sin(a) * 30, life: 0.3, max: 0.3, size: 2, color: d.col }); } }
    if (Math.random() < 0.6 && k < 0.9) { const P = devourPos(d, k); addParticle({ x: P.x + CS / 2 + (Math.random() - 0.5) * 8, y: P.y + CS / 2 + (Math.random() - 0.5) * 8, vx: (Math.random() - 0.5) * 12, vy: (Math.random() - 0.5) * 12, life: 0.35, max: 0.35, size: 2, color: d.col }); }
  }
  G.devour = G.devour.filter(d => d.t < d.dur);
}
function devourPos(d, k) {
  const e = k * k * (1.6 - 0.6 * k);                         // だんだん速く吸い込まれる
  const tx = d.tgt.rx ?? d.tgt.x * CS, ty = (d.tgt.ry ?? d.tgt.y * CS) - 4;
  const mx = (d.sx + tx) / 2, my = (d.sy + ty) / 2 + d.lift * 0.5 - 10;
  const u = 1 - e;
  return { x: u * u * d.sx + 2 * u * e * mx + e * e * tx, y: u * u * d.sy + 2 * u * e * my + e * e * ty, e, tx, ty };
}
// 吸う・吐くのモーション：土と魔物のあいだを光の粒が流れ、魔物の体がふくらむ（吸う）／しぼむ（吐く）
function suckFx(cell, m, mana, suck) {
  if (!FXS.on) return;
  (G.suckFx ||= []).push({ x0: cell.x, y0: cell.y, m, mana, suck, t: 0, dur: 0.5 });
  if (G.suckFx.length > 120) G.suckFx.splice(0, G.suckFx.length - 120);
  m.gulp = suck ? 0.35 : -0.35;
}

// 倒れた勇者：2〜5（濃度20〜50）の魔分を、となり〜2マス先の土へ1ずつ散らす
function heroDeathMana(h) {
  const cells = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = Math.abs(dx) + Math.abs(dy); if (q < 1 || q > 2 || !inB(h.x + dx, h.y + dy)) continue; const t = tile(h.x + dx, h.y + dy); if (t.t === 'soil' && !t.src) cells.push({ t, x: h.x + dx, y: h.y + dy }); }
  if (!cells.length) return;
  const n = 2 + rnd(4);
  for (let i = 0; i < n; i++) { const c = cells[rnd(cells.length)]; addMp(c.t, 10); if (FXS.on) burst(c.x, c.y, ['#c060ff', '#e0a0ff'], 3); }
}

// =====================================================================
//  亜種（段階③）：誕生（Lv1が生まれる時だけ）・成長（50秒ごと）・速さ
// =====================================================================
for (const g in SUB_LINES) for (const ids of SUB_LINES[g]) for (const id of ids) SPEED_KIND[id] = SUB.types[MONSTERS[id].sub.type].spd;
// Lv1が生まれる時にまれに亜種の第1形態へ。亜種の第2形態以降は（繁殖・卵から生まれる時）第1形態に戻す
function subRoll(kind) {
  const S = MONSTERS[kind]; if (!S || G.subKeep) return kind;
  if (S.sub) return S.sub.form > 1 ? S.sub.first : kind;
  const g = S.group, L = SUB_LINES[g];
  if (!L || !EVO[g] || EVO[g].tree[0] !== kind || !(G.phase === 'play' || G.phase === 'prep')) return kind;
  if (Math.random() >= SUB.rate * (G.mods && G.mods.subRate || 1) * (pickSkin === 'luck' ? 2 : 1)) return kind;   // 幸運のツルハシ：2倍
  const id = L[stageLockSub(g, Object.keys(SUB.types)[rnd(L.length)])][0];   // そのステージの亜種は系統ごとに1種類（最初に生まれた体型）
  if (typeof feverStart === 'function') { (G.feverKind ||= {}).sub = id; feverStart('sub', MONSTERS[id].sub.type); }   // 亜種フィーバー（5分）
  if (Math.random() < 0.5) msg(`まれな体型！ 「${MONSTERS[id].name}」（${EVO[g].name}の亜種・${SUB.types[MONSTERS[id].sub.type].name}）が生まれた！`);
  return id;
}
function subTick(dt) {
  for (const m of G.monsters) {
    const S = MONSTERS[m.kind]; if (m.dead || !S.sub || S.sub.form >= 4 || isTerminal(m)) continue;
    if (m.hunger < SUB.growHunger || m.pupa > 0) continue;
    m.subT = (m.subT || 0) + dt;
    if (m.subT < SUB.growT) continue;
    m.subT = 0;
    const to = MUTATIONS[m.kind] && MUTATIONS[m.kind].to[0], from = S.name;
    if (to && transformMonster(m, to)) { m.hp = m.maxHp; fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#ffe060' }); msg(`${from}が育って「${MONSTERS[to].name}」になった！`); }
  }
}
window.__sub = { SUB, SUB_LINES, roll: k => subRoll(k), tick: dt => subTick(dt) };

// =====================================================================
//  新種（希少・終末・古代・未来・宇宙・次元）と亜種の新体型（とげとげ・ふわふわ）：誕生・能力・演出
// =====================================================================
const NMS = { metT: 40, metEvery: 45, metChance: 0.15 };   // 隕石：45秒ごとに15%（プレイ中だけ）
const nmAlive = () => G.monsters.filter(m => !m.dead && MONSTERS[m.kind].nm);
const nmOf = m => m && MONSTERS[m.kind] && MONSTERS[m.kind].nmab;
// 魔王のピンチ：勇者が魔王の5マス以内にいる／運ばれている
const nmMaouPinch = () => !!(G.maou && G.maou.placed && (G.maou.carried || allHeroes().some(h => manhattan(h, G.maou) <= 5)));
// 通常の魔物を新種に変える
function nmConvert(m, id, why, fev, noLock) {
  if (!m || !MONSTERS[id]) return false;
  if (!noLock) id = stageLockNm(NM[id].g, id);   // そのステージの新種は系統ごとに1種類（最初に生まれた種類）
  const N = NM[id], C = NM_CATS[N.cat];
  m.kind = id; m.variant = null; m.king = false; m.pupa = 0;
  if (MONSTERS[id].life === 0) m.life = 0;
  applyStats(m); m.hp = m.maxHp; m.flash = 0.4; m.nmBorn = G.stageTime || 0;
  dexUnlock(id);
  if (fev) { fx({ kind: 'aura', x: m.x, y: m.y, life: 0.7, c: C.col }); return true; }   // フィーバー中に掘って生まれた新種は演出だけ（延長しない）
  (G.feverKind ||= {}).nm = id; feverStart('nm', N.cat);
  fx({ kind: 'aura', x: m.x, y: m.y, life: 1.0, c: C.col });
  burst(m.x, m.y, [C.col, '#ffffff', '#ffe080'], 14, true);
  Sound.play('powan');
  msg(`${C.name}「${N.name}」が生まれた！${why ? `（${why}）` : ''}　${N.abName}：${N.abText}`);
  if (typeof pipEvent === 'function' && (G.pipEvoT || 0) <= G.stageTime) { G.pipEvoT = G.stageTime + 6; pipEvent('evolve', m.x, m.y, `${C.name}誕生！${N.name}`, m); }
  return true;
}
// 誕生時の判定：次元 → 古代 → 終末 → 未来 → 希少 の順に（確率の低い条件から）
function nmRollBirth(m) {
  const S = MONSTERS[m.kind], g = S.group;
  if (!NM_GROUPS.includes(g) || S.forbidden || S.nm || S.sub || m.variant || m.initMutant) return;
  if (!(G.phase === 'play' || G.phase === 'prep') || G.mode === 'ura') return;
  if (nmAlive().length >= NM_MAX_ALIVE && !feverOn('nm')) return;   // フィーバー中は上限なし
  const near = (G.circles || []).some(c => manhattan(c, m) <= 3);
  const lv = (G.levels && G.levels[g]) | 0;
  const tries = [
    ['dim', near, '魔法陣のそばで次元がゆらいだ'],
    ['ancient', m.y >= H - 10, '最下層の太古の地層から'],
    ['doom', nmMaouPinch(), '魔王のピンチに呼応して'],
    ['future', lv >= 4, `強化Lv${lv + 1}の${EVO[g].name}から`],
    ['rare', true, 'ごくまれな宝石の体'],
  ];
  for (const [cat, ok, why] of tries) {
    if (!ok || !NM_BY[cat] || !NM_BY[cat][g]) continue;
    if (Math.random() < NM_CATS[cat].rate * (pickSkin === 'luck' ? 2 : 1)) { nmConvert(m, NM_BY[cat][g], why); return; }   // 幸運のツルハシ：2倍
  }
}
// 誕生：新種そのもの（繁殖・分裂・卵）からは通常種が生まれる。シールドジェムガメの卵だけ10%で希少種のまま
const _nmSpawn = spawnMonster;
// 章の特色（第二編から）：その章で固定される系統と状態
function curTwist() {
  if (!G || G.mode !== 'story' || !(EDITION >= 1) || typeof CH_TWIST === 'undefined' || !CH_TWIST[EDITION]) return null;
  return CH_TWIST[EDITION][chapterOf(G.stageIdx)] || null;
}
function twistSpawn(kind, x, y) {
  const S0 = MONSTERS[kind], TK = S0 && G.ticketTwist && G.ticketTwist[S0.group];   // ショップのチケット（そのステージ中ずっと）が章の特色より優先
  const T = TK || curTwist();
  if (!T || !S0 || G.nmForce || S0.group !== T.g || S0.forbidden) return null;
  if (T.type === 'lv2') return _nmSpawn(kind === EVO[T.g].tree[0] ? T.id : kind, x, y);
  if (T.type === 'nm') { G.nmForce = true; const m = _nmSpawn(EVO[T.g].tree[0], x, y); G.nmForce = false; if (m) { nmConvert(m, T.id, '', true, true); m.twist = true; } return m; }   // 章の特色は固定分（1種類の決まりの対象外）
  if (T.type === 'sub') {   // 強化Lvに応じた形態（強化1回ごとに次の形態・第4形態まで）
    const t = Math.max(0, evoTier(kind)), ti = Object.keys(SUB.types).indexOf(T.sub), f = S0.sub ? 0 : Math.min(3, t);
    G.subKeep = true; const m = _nmSpawn(SUB_LINES[T.g][ti][f], x, y); G.subKeep = false;
    return m;
  }
  return null;
}
spawnMonster = function (kind, x, y) {
  { const tm = twistSpawn(kind, x, y); if (tm) return tm; }   // 章の特色で固定された系統は、その状態で生まれる（フィーバー・新種の判定より優先）
  const S0 = MONSTERS[kind];
  if (S0 && S0.nm && !G.nmForce) { if (!(S0.nmab === 'gemEgg' && Math.random() < 0.1 && stageLockNm(S0.group, kind) === kind)) kind = evoSpecies(S0.group) || EVO[S0.group].tree[0]; }   // 宝の卵の希少種も、そのステージの1種類の決まりに従う
  const m = _nmSpawn(kind, x, y);
  if (m && G.spawnCtx && !G.nmForce && feverDigBirth(m)) return m;   // フィーバー中：掘ったマスから生まれる魔物はすべて新種・亜種
  if (m && !G.nmForce && !MONSTERS[m.kind].nm) nmRollBirth(m);
  else if (m && MONSTERS[m.kind].nm) { if (m.variant) { m.variant = null; applyStats(m); m.hp = m.maxHp; } m.nmBorn = G.stageTime || 0; if (!G.nmForce) msg(`シールドジェムガメの宝の卵から、希少種「${MONSTERS[m.kind].name}」が生まれた！`); }
  return m;
};
// 新種を直接その場に生む（隕石・化石の卵）
function nmSpawnAt(id, x, y, why) {
  G.nmForce = true;
  const g = NM[id].g, m = _nmSpawn(evoSpecies(g) || EVO[g].tree[0], x, y);
  G.nmForce = false;
  if (m) nmConvert(m, id, why);
  return m;
}
// ----- 受けるダメージ：被ダメ半分・回避・反射・復活 -----
const _nmHurtMon = hurtMonster;
hurtMonster = function (m, dmg, attacker, magic) {
  const S = MONSTERS[m.kind], T = S.sub && SUB.types[S.sub.type];
  if (!S.nmab && !(T && (T.dodge || T.reflect))) return _nmHurtMon(m, dmg, attacker, magic);
  const dodge = (S.nmab === 'camo' ? 0.5 : 0) || (T && T.dodge) || 0;
  if (dodge && Math.random() < dodge) { popAt({ text: S.nmab === 'camo' ? '迷彩' : 'ふわっ', x: m.x * CS + CS / 2, y: m.y * CS - 2, t: 0.5, color: S.nmab === 'camo' ? '#60f0ff' : '#ffc0d8' }); m.hop = 0.25; return; }
  if (S.nmab === 'halfDmg') dmg *= 0.5;
  const hp0 = m.hp;
  _nmHurtMon(m, dmg, attacker, magic);
  const taken = Math.max(0, hp0 - m.hp);
  const ref = (T && T.reflect) || (S.nmab === 'mirror' && isWater(m.x, m.y) ? 0.3 : 0);
  if (ref && taken > 0 && attacker && attacker.hp > 0 && attacker.party) { const r = taken * ref; attacker.hp -= r; dmgPop(attacker, r, true); fx({ kind: 'hit', x: attacker.x, y: attacker.y, life: 0.2, c: S.nmab === 'mirror' ? '#ff8060' : '#4060c0' }); }
  nmRewind(m);
};
function nmRewind(m) {
  if (m.hp > 0 || m.dead || nmOf(m) !== 'rewind' || m.rewound) return;
  m.rewound = true; m.hp = m.maxHp; m.flash = 0.5;
  fx({ kind: 'aura', x: m.x, y: m.y, life: 1.0, c: '#c0ff60' }); burst(m.x, m.y, ['#c0ff60', '#ffffff', '#40ffe0'], 16, true);
  msg(`${MONSTERS[m.kind].name}の時間が巻き戻った！ HP満タンで復活！（1回だけ）`);
}
// ----- 攻撃：倍率と追加効果 -----
const _nmHitMul = specialHitMul;
specialHitMul = function (m) {
  let k = _nmHitMul(m);
  G.nmHitSrc = m; G.nmHitT = G.stageTime;
  const ab = nmOf(m), S = MONSTERS[m.kind];
  if (S.group === 'lizard' && monstersNear(m.x, m.y, 2, o => o !== m && nmOf(o) === 'kingAura').length) k *= 1.2;   // ゴールデンリザードの王者の風格
  if (!ab) return k;
  if (ab === 'lastCharge' && m.hp <= m.maxHp * 0.3) k *= 2;
  if (ab === 'packHunt') k *= 1 + 0.1 * monstersNear(m.x, m.y, 3, o => o !== m && !o.tamed).length;
  if (ab === 'meteorClaw') { m.nmHits = (m.nmHits || 0) + 1; if (m.nmHits % 4 === 0) { k *= 3; m.critNow = true; } }
  if (ab === 'moonPhase') k *= nmMoonMul();
  return k;
};
const nmMoonMul = () => (((G.stageTime || 0) / 10) | 0) % 2 === 1 ? 2 : 1;   // 10秒ごとに 1倍 → 2倍 → 1倍
const _nmAfterHit = afterMonsterHit;
afterMonsterHit = function (m, targets, dmg) {
  _nmAfterHit(m, targets, dmg);
  if (nmOf(m) === 'rustFang') for (const t of targets) if (t && !t.decoy && t.hp > 0) giveStatus(t, 'curse', 4);
  G.nmHitSrc = null;
};
// 勇者が受けるダメージ：防御無視（ドリル）・回復不可（灰のブレス）・裂け目（虚数竜）
const _nmHurtHero = hurtHero;
hurtHero = function (t, dmg) {
  const src = G.statusSrc || (G.nmHitT === G.stageTime ? G.nmHitSrc : null), ab = nmOf(src);
  if (ab === 'drill' && typeof legendGuard === 'function') dmg /= Math.max(0.3, legendGuard(t));
  const hp0 = t.hp;
  _nmHurtHero(t, dmg);
  if (!ab || t.hp >= hp0) return;
  if (ab === 'ashBreath') { t.nhUntil = G.stageTime + 5; t.nhHp = t.hp; popAt({ text: '灰', x: t.x * CS + CS / 2, y: t.y * CS - 6, t: 0.6, color: '#b0b0b0' }); }
  if (ab === 'rift' && src.y === t.y) nmRift(src, t);
};
function nmRift(src, t) {
  G.nmRifts ||= [];
  const dx = Math.sign(t.x - src.x) || 1, n = Math.abs(t.x - src.x);
  for (let i = 1; i <= Math.max(1, n); i++) { const x = src.x + dx * i; if (!isPath(x, src.y)) break; G.nmRifts.push({ x, y: src.y, t: 3, dmg: src.atk * 0.25, ph: Math.random() * 6 }); }
  if (G.nmRifts.length > 60) G.nmRifts.splice(0, G.nmRifts.length - 60);
}
// ----- 魔力弾（リリス系）：呪い弾・追尾・2発 -----
const _nmFire = honkeFire;
honkeFire = function (m, t, spread) {
  const ab = nmOf(m), n0 = (G.lbul || []).length;
  _nmFire(m, t, spread);
  const b = G.lbul[G.lbul.length - 1]; if (!b || G.lbul.length === n0) return;
  if (ab === 'moonPhase') b.dmg *= nmMoonMul();
  if (ab === 'curseShot') b.curse = true;
  if (ab === 'homing') { b.home = t; b.col = '#c0ff40'; }
  if (ab === 'twin' && !b.twin) { b.twin = true; G.lbul.push({ ...b, x: b.x + (Math.random() - 0.5) * 0.3, y: b.y + (Math.random() - 0.5) * 0.3, ghost: true }); }
};
function nmBulletHit(b, h) { if (b.curse) giveStatus(h, 'curse', 4); }
function nmBulletSteer(b, dt) {
  if (!b.home) return;
  const h = b.home; if (!(h.hp > 0) || h.escaped) { b.home = null; return; }
  const sp = Math.hypot(b.vx, b.vy) || 1, dx = h.x - b.x, dy = h.y - b.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, dt * 5);
  b.vx += (dx / d * sp - b.vx) * k; b.vy += (dy / d * sp - b.vy) * k; const s2 = Math.hypot(b.vx, b.vy) || 1; b.vx *= sp / s2; b.vy *= sp / s2;
}
// ----- コケ系：吸う・吐く量（琥珀ゴケ3倍）／吐くもの（星雲：両方・バグゴケ：養分→魔分） -----
const nmEcoU = m => nmOf(m) === 'amber' ? 30 : 10;
function nmSpitExtra(m, t, k2, U) {
  const ab = nmOf(m);
  if (ab === 'starDrop') { const o = k2 === 'np' ? 'mp' : 'np'; t[o] = Math.min(PTS_MAX, (t[o] || 0) + U); }
}
const nmSpitKey = (m, k2) => nmOf(m) === 'dataBake' && k2 === 'np' ? 'mp' : k2;
// 繁殖：ナノスライムは10秒ごと
const _nmBreed = crawlerBreedTick;
crawlerBreedTick = function (m, dt) { _nmBreed(m, nmOf(m) === 'selfCopy' ? dt * 2 : dt); };
// ----- 毎フレームの個体処理 -----
const _nmMonTick = specialMonTick;
specialMonTick = function (m, dt) {
  _nmMonTick(m, dt);
  const ab = nmOf(m); if (!ab || m.dead) return;
  const S = MONSTERS[m.kind], hs = allHeroes();
  const every = (key, sec, fn) => { m[key] = (m[key] ?? sec * 0.5) - dt; if (m[key] <= 0) { m[key] = sec; fn(); } };
  if (S.nm === 'doom') every('nmDoomT', 1, () => { for (const o of monstersNear(m.x, m.y, 2, o => o !== m && !MONSTERS[o.kind].nm)) o.hp -= o.maxHp * NM_DOOM_DRAIN; });   // 終末種：周りの味方がじわじわ弱る
  switch (ab) {
    case 'tideHeal': every('nmT', 1, () => { let n = 0; for (const o of monstersNear(m.x, m.y, 3, o => isWater(o.x, o.y) && o.hp < o.maxHp)) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.05); n++; } if (n && FXS.on) fx({ kind: 'heal', x: m.x, y: m.y, life: 0.5 }); }); break;
    case 'ashWall': every('nmT', 1, () => { for (const h of hs) if (manhattan(h, m) <= 1) giveStatus(h, 'slow', SLOW_TIME); }); break;
    case 'lastCharge': if (m.hp <= m.maxHp * 0.3) { m.atkT -= dt; m.moveT -= dt; if (!m.nmRage) { m.nmRage = true; msg(`${S.name}の最後の突撃！ 攻撃2倍・速さ2倍！`); } } break;
    case 'steamWall': every('nmT', 5, () => { let hit = false; for (const h of hs) if (manhattan(h, m) <= 2 && !statusImmune(h, 'confuse')) { confuseHero(h); hit = true; } for (let i = 0; i < 6; i++) addParticle({ x: m.x * CS + CS / 2 + (Math.random() - 0.5) * 40, y: m.y * CS + CS / 2, vx: (Math.random() - 0.5) * 30, vy: -30 - Math.random() * 20, life: 1.0, max: 1, size: 4, color: '#e8e8f0' }); if (hit) Sound.play('magic'); }); break;
    case 'mudFlow': if (isWater(m.x, m.y)) every('nmT', 1, () => { for (const h of hs) if (manhattan(h, m) <= 4 && isWater(h.x, h.y)) { hurtHero(h, m.atk * 0.3); fx({ kind: 'hit', x: h.x, y: h.y, life: 0.2, c: '#806040' }); } }); break;
    case 'doomCall': every('nmT', 10, () => { const h = hs.slice().sort((a, b) => a.hp - b.hp)[0]; if (!h) return; G.statusSrc = m; hurtHero(h, m.atk * 3); G.statusSrc = null; (G.wcells ||= []).push({ x: h.x, y: h.y, s: 'thunder', t: 0, life: 0.7, ph: 0 }); shake(4, 0.25); msg(`${S.name}の終末の宣告！ ${h.name}に大ダメージ！`); }); break;
    case 'fossil': m.hunger = 100; m.life = 0; break;
    case 'ancientSea': every('nmT', 4, () => { const c = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = m.x + dx, y = m.y + dy; if (Math.abs(dx) + Math.abs(dy) <= 2 && y > 0 && isPath(x, y) && G.wq[y][x] < WATER_CAP * 0.6) c.push([x, y]); } if (c.length) { const [x, y] = c[rnd(c.length)]; G.wq[y][x] = Math.min(WATER_CAP, G.wq[y][x] + 2); } }); break;
    case 'ancientPray': if (isWater(m.x, m.y)) for (const o of monstersNear(m.x, m.y, 3, o => o !== m && MONSTERS[o.kind].group === 'aqua')) { const d = o.breed - (o.nmBp ?? o.breed); if (d > 0 && d < 50) o.breed += d; o.nmBp = o.breed; } break;
    case 'oldWords': every('nmT', 8, () => { let n = 0; for (const h of hs) if (manhattan(h, m) <= 3 && !statusImmune(h, 'sleep') && h.type !== 'inquisitor') { giveStatus(h, 'sleep', SLEEP_TIME); n++; } if (n) { fx({ kind: 'aura', x: m.x, y: m.y, life: 0.7, c: '#ffd080' }); Sound.play('magic'); } }); break;
    case 'petrify': every('nmT', 10, () => { const h = hs.find(o => manhattan(o, m) <= 1); if (h) { h.stun = Math.max(h.stun || 0, 3); setBubble(h, 'q', 3); fx({ kind: 'aura', x: h.x, y: h.y, life: 0.8, c: '#a09880' }); popAt({ text: '石化', x: h.x * CS + CS / 2, y: h.y * CS - 6, t: 0.8, color: '#c8c0a8' }); } }); break;
    case 'cannon': every('nmT', 4, () => { let hit = false; G.statusSrc = m; for (const [dx, dy] of DIRS) for (const c of lineCells(m, dx, dy, 4)) for (const h of heroesOn(c)) { hurtHero(h, m.atk * 1.0); hit = true; G.nmShots.push({ x0: m.x, y0: m.y, x1: h.x, y1: h.y, t: 0.3, c: '#ffe040' }); } G.statusSrc = null; if (hit) { Sound.play('thud'); m.atkAnim = 0.2; } }); break;
    case 'torpedo': if (isWater(m.x, m.y)) every('nmT', 5, () => { const h = hs.filter(o => isWater(o.x, o.y) && manhattan(o, m) <= 6).sort((a, b) => manhattan(a, m) - manhattan(b, m))[0]; if (!h) return; G.statusSrc = m; hurtHero(h, m.atk * 2); G.statusSrc = null; G.nmShots.push({ x0: m.x, y0: m.y, x1: h.x, y1: h.y, t: 0.45, c: '#ff70d0' }); burst(h.x, h.y, ['#ff70d0', '#ffffff', '#80d0ff'], 10); Sound.play('chapun'); }); break;
    case 'beam': every('nmT', 5, () => { let hit = false; G.statusSrc = m; for (const dx of [-1, 1]) { const cs = lineCells(m, dx, 0, 40); if (!cs.some(c => heroesOn(c).length)) continue; for (const c of cs) for (const h of heroesOn(c)) { hurtHero(h, m.atk * 1.5); hit = true; } const e = cs[cs.length - 1]; G.nmShots.push({ x0: m.x, y0: m.y, x1: e.x, y1: e.y, t: 0.4, c: '#c060ff', beam: true }); } G.statusSrc = null; if (hit) { Sound.play('magic'); shake(3, 0.2); m.atkAnim = 0.3; } }); break;
    case 'overclock': m.atkT -= dt; m.hunger = Math.max(0, m.hunger - dt * 0.6); break;
    case 'warp': every('nmT', 8, () => { const h = hs.filter(o => o.type !== 'inquisitor').sort((a, b) => manhattan(a, m) - manhattan(b, m))[0]; if (!h || manhattan(h, m) <= 1) return; const sp = pathNeighbors(h.x, h.y).filter(p => p.y > 0)[0]; if (!sp) return; fx({ kind: 'aura', x: m.x, y: m.y, life: 0.5, c: '#80a0ff' }); m.x = sp.x; m.y = sp.y; m.rx = undefined; m.ry = undefined; fx({ kind: 'aura', x: m.x, y: m.y, life: 0.6, c: '#c0d0ff' }); Sound.play('powan'); }); break;
    case 'satellite': m.nmOrb = (m.nmOrb || 0) + dt * 2.4; every('nmT', 1.5, () => { for (const h of hs) if (manhattan(h, m) <= 2) { hurtHero(h, m.atk * 0.4); fx({ kind: 'hit', x: h.x, y: h.y, life: 0.2, c: '#ffd080' }); } }); break;
    case 'milkyWay': if (isWater(m.x, m.y)) every('nmT', 6, () => { let n = 0; for (const h of hs) if (isWater(h.x, h.y) && manhattan(h, m) <= 4 && !statusImmune(h, 'sleep')) { giveStatus(h, 'sleep', SLEEP_TIME); n++; } if (n) fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#a0e0ff' }); }); break;
    case 'blackHole': every('nmT', 10, () => { let n = 0; for (const dx of [-1, 1]) { const cs = lineCells(m, dx, 0, 9); for (const c of cs.slice(1)) for (const h of heroesOn(c)) { h.x = m.x + dx; h.y = m.y; h.rx = undefined; h.ry = undefined; h.stun = Math.max(h.stun || 0, 0.6); n++; } } if (n) { fx({ kind: 'aura', x: m.x, y: m.y, life: 0.9, c: '#4020a0' }); shake(4, 0.3); Sound.play('thud'); msg(`${S.name}のブラックホール！ 勇者が引きずり込まれた！`); } }); break;
    case 'fractal': if (!m.nmSplit && m.hp > 0 && m.hp < m.maxHp * 0.5) { m.nmSplit = true; const sp = breedSpot(m); if (sp) { G.nmForce = true; const c = _nmSpawn(m.kind, sp.x, sp.y); G.nmForce = false; if (c) { c.nmSplit = true; c.maxHp = Math.round(m.maxHp * 0.5); c.hp = c.maxHp; c.nmMini = true; c.flash = 0.4; } fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#ff9040' }); msg(`${S.name}が自己相似分裂！ 小さな分身が生まれた！`); } } break;
    case 'gate': every('nmT', 20, () => nmGate(m)); break;
  }
};
// 次元の門：魔法陣の近く（3マス）の仲間を、勇者にいちばん近い魔法陣のとなりへ
function nmGate(m) {
  const cs = G.circles || [], hs = allHeroes(); if (cs.length < 2 || !hs.length) return;
  const to = cs.slice().sort((a, b) => Math.min(...hs.map(h => manhattan(h, a))) - Math.min(...hs.map(h => manhattan(h, b))))[0];
  const from = cs.filter(c => c !== to);
  const ally = G.monsters.find(o => !o.dead && o !== m && !MONSTERS[o.kind].mossLike && MONSTERS[o.kind].group !== 'element' && from.some(c => manhattan(c, o) <= 3));
  if (!ally) return;
  const opts = [{ x: to.x, y: to.y }, ...pathNeighbors(to.x, to.y)].filter(p => p.y > 0), sp = opts[rnd(opts.length)] || to;
  fx({ kind: 'aura', x: ally.x, y: ally.y, life: 0.6, c: '#fff0a0' });
  ally.x = sp.x; ally.y = sp.y; ally.rx = undefined; ally.ry = undefined;
  fx({ kind: 'aura', x: ally.x, y: ally.y, life: 0.8, c: '#fff0a0' }); Sound.play('circle');
  msg(`${MONSTERS[m.kind].name}の次元の門！ ${MONSTERS[ally.kind].name}が勇者のそばの魔法陣へワープした！`);
}
// ----- 毎フレームの全体処理：復活の保険・倒れた時の効果・勇者側の効果・隕石 -----
const _nmTick = specialTick;
specialTick = function (dt) {
  _nmTick(dt);
  if (!G || (G.phase !== 'play' && G.phase !== 'prep')) return;
  G.nmRifts ||= []; G.nmShots ||= []; G.nmHoles ||= []; G.nmMeteors ||= [];
  for (const m of G.monsters) {
    if (!MONSTERS[m.kind].nm) continue;
    if (!m.dead && !(m.hp > 0)) nmRewind(m);                 // ほかの攻撃で倒れた時も巻き戻し
    if (m.dead && !m.nmDone) { m.nmDone = true; nmOnDeath(m); }
  }
  const hs = allHeroes();
  // 勇者：回復できない（灰）／回復が裏返る（うらがえりガジガジ）
  const rv = G.monsters.filter(m => !m.dead && nmOf(m) === 'reverseHeal');
  for (const h of hs) {
    if (h.nhUntil > G.stageTime) { if (h.hp > h.nhHp) h.hp = h.nhHp; else h.nhHp = h.hp; }
    if (rv.length && rv.some(m => manhattan(m, h) <= 2) && h.nmRv !== undefined && h.hp > h.nmRv + 0.01) { const g = h.hp - h.nmRv; h.hp = h.nmRv - g; dmgPop(h, g, true); fx({ kind: 'hit', x: h.x, y: h.y, life: 0.25, c: '#40e0c0' }); popAt({ text: '逆転', x: h.x * CS + CS / 2, y: h.y * CS - 8, t: 0.6, color: '#40ffd0' }); }
    h.nmRv = h.hp;
  }
  // 次元の裂け目
  for (const r of G.nmRifts) { r.t -= dt; r.ph += dt * 8; for (const h of heroesOn(r)) { h.hp -= r.dmg * dt; h.lastHit = G.stageTime; } }
  G.nmRifts = G.nmRifts.filter(r => r.t > 0);
  for (const s of G.nmShots) s.t -= dt; G.nmShots = G.nmShots.filter(s => s.t > 0);
  // 虚空の穴：踏んだ勇者は入り口へ
  for (const o of G.nmHoles) { o.t -= dt; for (const h of heroesOn(o)) if (!h.carrying && h.type !== 'inquisitor') { h.x = ENTRANCE.x; h.y = ENTRANCE.y; h.rx = undefined; h.ry = undefined; h.stun = Math.max(h.stun || 0, 0.8); setBubble(h, 'ex', 1.2); popAt({ text: '虚空…', x: h.x * CS + CS / 2, y: h.y * CS - 6, t: 1.0, color: '#b080ff' }); } }
  G.nmHoles = G.nmHoles.filter(o => o.t > 0);
  // 隕石（宇宙種）
  if (G.phase === 'play' && G.mode !== 'ura') {
    NMS.metT -= dt;
    if (NMS.metT <= 0) { NMS.metT = NMS.metEvery; if (Math.random() < NMS.metChance) nmMeteor(); }
  }
  for (const mt of G.nmMeteors) { mt.t -= dt; if (mt.t <= 0 && !mt.hit) { mt.hit = true; nmMeteorHit(mt); } }
  G.nmMeteors = G.nmMeteors.filter(mt => mt.t > -0.6);
};
function nmOnDeath(m) {
  const ab = nmOf(m), S = MONSTERS[m.kind];
  if (m.deathReason === 'fused') return;
  if (ab === 'treasure') { G.power += 30; popAt({ text: '掘りパワー+30', x: m.x * CS + CS / 2, y: m.y * CS - 6, t: 1.2, color: '#fff0c0' }); burst(m.x, m.y, ['#fffaf0', '#ffe0f0', '#e0f0ff'], 12, true); msg(`${S.name}が宝の粒を落とした！ 掘りパワー+30`); }
  if (ab === 'shadowPact') { const c = makeCircle(m.x, m.y, 300, `（${S.name}の影の契約）`); if (!c) { const cc = circleAt(m.x, m.y); if (cc) cc.charge = Math.max(cc.charge, 300); } }
  if (ab === 'voidHole' && isPath(m.x, m.y)) { G.nmHoles.push({ x: m.x, y: m.y, t: 30, max: 30 }); msg(`${S.name}が消えた跡に「虚空の穴」が開いた！（30秒間、踏んだ勇者は入り口へ戻される）`); }
}
function nmMeteor() {
  const groups = NM_GROUPS.filter(g => NM_BY.space[g] && (g === 'moss' || G.monsters.some(o => !o.dead && MONSTERS[o.kind].group === g)) && groupCount(g) < capOf(g));
  if (!groups.length || (nmAlive().length >= NM_MAX_ALIVE && !feverOn('nm'))) return;
  const cells = []; for (let y = 2; y < H; y++) for (let x = 0; x < W; x++) if (isPath(x, y) && !isWater(x, y) && !allHeroes().some(h => h.x === x && h.y === y)) cells.push([x, y]);
  if (!cells.length) return;
  const [x, y] = cells[rnd(cells.length)];
  G.nmMeteors.push({ x, y, t: 1.6, max: 1.6, g: groups[rnd(groups.length)] });
  msg('空から隕石が降ってくる！ 落ちた場所に宇宙からの来訪者が…');
}
function nmMeteorHit(mt) {
  burst(mt.x, mt.y, ['#ffe080', '#ff8040', '#ffffff', '#8090ff'], 24, true, true); shake(7, 0.4); hitstop(0.08); Sound.play('thud');
  for (const h of heroesOn(mt)) hurtHero(h, 40);
  if (isPath(mt.x, mt.y)) nmSpawnAt(NM_BY.space[mt.g], mt.x, mt.y, '隕石とともに宇宙から');
}
// 化石：太古の卵から古代種
function nmFossilEgg(x, y) {
  const groups = NM_GROUPS.filter(g => NM_BY.ancient[g] && (g === 'moss' || g === 'lizard' || G.monsters.some(o => !o.dead && MONSTERS[o.kind].group === g)));
  const g = groups[rnd(groups.length)] || 'lizard', id = NM_BY.ancient[g];
  G.eggs.push({ x, y, t: 6, max: 6, kind: EVO[g].tree[0], type: 'liz', force: true, nmId: id });
  return id;
}
function nmHatch(c, e) { if (c && e && e.nmId) { G.nmForce = true; nmConvert(c, e.nmId, '化石の卵から'); G.nmForce = false; } }
// ----- 描画（render.js の honkeDrawBullets のあとに呼ばれる） -----
const _nmDrawB = honkeDrawBullets;
honkeDrawBullets = function (vis) {
  _nmDrawB(vis);
  if (!G) return;
  const tm = performance.now() / 1000;
  ctx.save();
  for (const r of G.nmRifts || []) if (vis(r)) {       // 次元の裂け目：シアン／マゼンタのずれた割れ目
    const x = r.x * CS, y = r.y * CS, a = Math.min(1, r.t / 0.5);
    ctx.globalAlpha = 0.55 * a; ctx.fillStyle = '#ff40d0'; ctx.fillRect(x + 4, y + CS / 2 - 3 + Math.sin(r.ph) * 2, CS - 8, 3);
    ctx.fillStyle = '#40f0ff'; ctx.fillRect(x + 6, y + CS / 2 + 1 - Math.sin(r.ph) * 2, CS - 10, 3);
    ctx.globalAlpha = 0.9 * a; ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 8 + ((r.ph * 3) % (CS - 16)), y + CS / 2 - 1, 4, 2);
  }
  for (const o of G.nmHoles || []) if (vis(o)) {        // 虚空の穴：渦巻く暗い穴
    const cx = o.x * CS + CS / 2, cy = o.y * CS + CS / 2 + 4, a = Math.min(1, o.t / 2);
    ctx.globalAlpha = 0.85 * a; const gr = ctx.createRadialGradient(cx, cy, 1, cx, cy, CS * 0.45); gr.addColorStop(0, '#000000'); gr.addColorStop(0.6, '#200040'); gr.addColorStop(1, 'rgba(120,60,255,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(cx, cy, CS * 0.45, CS * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a070ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(cx, cy, CS * 0.3, CS * 0.13, tm * 2, 0.3, 4.5); ctx.stroke();
  }
  for (const s of G.nmShots || []) {                    // 砲撃・魚雷・ビーム
    const a = s.t / 0.4; ctx.globalAlpha = Math.min(1, a + 0.2); ctx.strokeStyle = s.c; ctx.lineWidth = s.beam ? 6 * a + 2 : 3;
    ctx.beginPath(); ctx.moveTo(s.x0 * CS + CS / 2, s.y0 * CS + CS / 2); ctx.lineTo(s.x1 * CS + CS / 2, s.y1 * CS + CS / 2); ctx.stroke();
    if (s.beam) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * a; ctx.stroke(); }
  }
  for (const mt of G.nmMeteors || []) {                 // 隕石：右上から斜めに落ちてくる（着弾まで）
    const k = 1 - Math.max(0, mt.t) / mt.max, tx = mt.x * CS + CS / 2, ty = mt.y * CS + CS / 2;
    if (mt.t > 0) { const sx = tx + (1 - k) * 260, sy = ty - (1 - k) * 420; ctx.globalAlpha = 0.9;
      const gr = ctx.createLinearGradient(sx + 60, sy - 90, sx, sy); gr.addColorStop(0, 'rgba(255,160,60,0)'); gr.addColorStop(1, 'rgba(255,230,160,0.9)'); ctx.strokeStyle = gr; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(sx + 60, sy - 90); ctx.lineTo(sx, sy); ctx.stroke();
      ctx.fillStyle = '#fff4c0'; ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.35 + 0.3 * k; ctx.strokeStyle = '#ff6040'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(tx, ty, CS * 0.45 * (1.4 - k * 0.4), 0, Math.PI * 2); ctx.stroke(); }
    else { ctx.globalAlpha = Math.max(0, 1 + mt.t / 0.6); ctx.fillStyle = '#ffd080'; ctx.beginPath(); ctx.arc(tx, ty, CS * (0.5 - mt.t), 0, Math.PI * 2); ctx.fill(); }
  }
  for (const m of G.monsters) {                          // 惑星ガメの衛星・新種の目印（カテゴリ色の小さな光）
    if (m.dead || !MONSTERS[m.kind].nm || !vis(m)) continue;
    const px = (m.rx ?? m.x * CS) + CS / 2, py = (m.ry ?? m.y * CS) + CS / 2;
    if (nmOf(m) === 'satellite') { const a = m.nmOrb || 0; ctx.globalAlpha = 1; ctx.fillStyle = '#ffd080'; ctx.beginPath(); ctx.arc(px + Math.cos(a) * 20, py + Math.sin(a) * 9 - 4, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#ffffff'; ctx.fillRect(px + Math.cos(a) * 20 - 1, py + Math.sin(a) * 9 - 5, 2, 2); }
    if (nmOf(m) === 'twin' && Math.sin(tm * 1.7 + m.x) > 0.6) { ctx.globalAlpha = 0.3; const im = charFrame(m.kind, 0); ctx.drawImage(im, px - CS / 2 + 4, py - CS / 2 - 2, CS, CS); }   // 並行世界の姿が重なる
    const C = NM_CATS[MONSTERS[m.kind].nm]; ctx.globalAlpha = 0.85; ctx.fillStyle = C.col; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(C.tag, px + 12, py - 12);
  }
  ctx.restore();
};
window.__nm = { NM, NM_BY, NM_CATS, convert: (m, id) => nmConvert(m, id), spawnAt: (id, x, y) => nmSpawnAt(id, x, y), meteor: () => nmMeteor(), fossil: (x, y) => nmFossilEgg(x, y) };

// =====================================================================
//  新種フィーバー・亜種フィーバー：新種（亜種）が生まれると1分間、掘ったマスから生まれる魔物がすべて同じカテゴリの新種（同じ体型の亜種）になる
//  ・フィーバー中に別の新種（亜種）が自然に生まれると、そのカテゴリ（体型）で残り時間が5分に戻る（フィーバーで掘って生まれた分では延長しない）
//  ・ステージが変わるとリセット
// =====================================================================
const FEVER = { time: 60 };   // フィーバーは1分
const feverOn = k => !!(G && G.fever && G.fever[k] && G.fever[k].t > 0);
function feverStart(k, what) {
  if (!G || !(G.phase === 'play' || G.phase === 'prep')) return;
  G.fever ||= {};
  const was = feverOn(k), prev = was && G.fever[k].what;
  G.fever[k] = { t: FEVER.time, what, kind: (G.feverKind && G.feverKind[k]) || (was && G.fever[k].kind) || null };   // kind：ワイプに映す魔物
  const nm = k === 'nm', name = nm ? NM_CATS[what].name : SUB.types[what].name;
  if (!was || prev !== what) { msg(`🎉 ${nm ? '新種' : '亜種'}フィーバー！ ${FEVER.time / 60}分間、掘ったマスから生まれる魔物がすべて${name}${nm ? '' : 'の亜種'}になる！`); shake(4, 0.3); Sound.play('circle'); }
  else msg(`🎉 ${name}がまた現れた！ ${nm ? '新種' : '亜種'}フィーバーの残り時間が${FEVER.time / 60}分に戻った`);
  feverHud();
}
function feverDigBirth(m) {
  const on = ['nm', 'sub'].filter(feverOn); if (!on.length) return false;
  const S = MONSTERS[m.kind], g = S.group;
  const opts = on.filter(k => k === 'nm' ? !!(NM_BY[G.fever.nm.what] && NM_BY[G.fever.nm.what][g]) : !!(SUB_LINES[g] && Object.keys(SUB.types).indexOf(G.fever.sub.what) >= 0));
  if (!opts.length) return false;
  const k = opts[rnd(opts.length)];
  if (k === 'nm') { G.nmForce = true; nmConvert(m, NM_BY[G.fever.nm.what][g], '', true); G.nmForce = false; return true; }
  const ti = stageLockSub(g, G.fever.sub.what), id = SUB_LINES[g][ti][0];
  m.kind = id; m.variant = null; applyStats(m); m.hp = m.maxHp; dexUnlock(id);
  fx({ kind: 'aura', x: m.x, y: m.y, life: 0.7, c: G.fever.sub.what === 'toge' ? '#c8e0ff' : '#ffc0d8' });
  return true;
}
// 残り時間の表示（画面上部の帯）
function feverHud() {
  let el = document.getElementById('feverHud');
  if (!el) { el = document.createElement('div'); el.id = 'feverHud'; document.body.appendChild(el); }
  const parts = [];
  for (const k of ['nm', 'sub']) if (feverOn(k)) { const f = G.fever[k], s = Math.ceil(f.t), col = k === 'nm' ? NM_CATS[f.what].col : f.what === 'toge' ? '#c8e0ff' : '#ffc0d8';
    parts.push(`<span style="--fc:${col}">${f.kind ? `<canvas class="fv-wipe" data-k="${k}" width="64" height="64"></canvas>` : '🎉 '}<em>${k === 'nm' ? NM_CATS[f.what].name : SUB.types[f.what].name + 'の亜種'}フィーバー${f.kind ? `<small>${MONSTERS[f.kind].name}${k === 'sub' ? 'など' : ''}</small>` : ''}</em> <b>${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}</b></span>`); }
  const html = parts.join('');
  if (el._h !== html) { el._h = html; el.innerHTML = html; }
  // 小さなワイプ：フィーバーの魔物が足ぶみする姿（0.25秒ごとにコマを切り替え）
  for (const cv of el.querySelectorAll('canvas.fv-wipe')) { const f = G.fever[cv.dataset.k]; if (!f || !f.kind) continue; const g = cv.getContext('2d'); g.clearRect(0, 0, 64, 64);
    const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#2a2440'); gr.addColorStop(1, '#4a3a28'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; const fr = [0, 1, 0, 3][(G.feverFr = ((G.feverFr || 0) + 1)) % 4]; g.drawImage(charFrame(f.kind, fr), 4, 4, 56, 56); }
  el.classList.toggle('show', parts.length > 0 && !(typeof TT !== 'undefined' && TT.on) && (G.phase === 'play' || G.phase === 'prep'));   // 強化画面などでは隠す
  // 準備時間の帯・「魔王を設置する場所を…」の帯が出ている間は、その下へ
  let up = 0; if (G.phase === 'prep') { const pb = document.getElementById('placeBanner'); up = G.prepStage !== 'place' ? 34 : pb && pb.classList.contains('show') ? Math.max(0, Math.round(pb.getBoundingClientRect().bottom - (parseFloat(document.documentElement.style.getPropertyValue('--telop-top')) || 60) + 8)) : 0; }
  if (el._up !== up) { el._up = up; el.style.marginTop = up + 'px'; }
}
{ const _ft = specialTick; specialTick = function (dt) {
  _ft(dt);
  if (!G || !G.fever) { const el = document.getElementById('feverHud'); if (el) el.classList.remove('show'); return; }
  let any = false; for (const k of ['nm', 'sub']) { const f = G.fever[k]; if (f && f.t > 0) { f.t -= dt; any = true; if (f.t <= 0) msg(`${k === 'nm' ? '新種' : '亜種'}フィーバーが終わった。`); } }
  G.feverHudT = (G.feverHudT || 0) - dt; if (G.feverHudT <= 0 || !any) { G.feverHudT = 0.25; feverHud(); }
}; }

// 章の特色：Lv2スタートの系統は、強化Lvの土台が最初からLv2（無料・強化リセットしてもLv2）
function twistFloor() { const T = curTwist(); if (T && T.type === 'lv2' && G.levels) G.levels[T.g] = Math.max(G.levels[T.g] | 0, 1); }
// 強化Lvごとに生まれる姿（強化画面の表示用）：亜種なら亜種の形態、新種なら固定
function twistKindAt(g, lv) {
  const T = curTwist(), E = EVO[g];
  if (!T || T.g !== g) return E.tree[Math.min(E.tree.length - 1, lv)];
  if (T.type === 'nm') return T.id;
  if (T.type === 'sub') return SUB_LINES[g][Object.keys(SUB.types).indexOf(T.sub)][Math.min(3, lv)];
  return E.tree[Math.min(E.tree.length - 1, lv)];
}
const twistMaxLv = g => { const T = curTwist(); return T && T.g === g && T.type === 'sub' ? 3 : null; };   // 亜種で固定：第4形態（強化Lv4）まで
const twistFixed = g => { const T = curTwist(); return !!(T && T.g === g && T.type === 'nm'); };
// 章の特色をステージ開始時にお知らせ
{ const _ss = startStage; startStage = function (i) { _ss(i); twistFloor(); const T = curTwist(); if (T) delay(0.6, () => msg(`📜 章の特色：${T.text}`)); }; }
{ const _pr = powRefund; powRefund = function () { _pr(); twistFloor(); if (typeof showOverlay === 'function') showOverlay(); }; }

// =====================================================================
//  勇者のMP：魔法や特殊な能力（回復・大魔法・光の精霊・蘇生・必殺技・薬づくり・魅了）を使うと減る。足りない時は使えない。ステージ中は回復しない
// =====================================================================
const MP_COST = { heal: 5, cast: 12, spirit: 8, revive: 15, boss: 10, potion: 3, tame: 4 };
const MP_NAME = { heal: '回復', cast: '大魔法', spirit: '光の精霊', revive: '蘇生', boss: '必殺技', potion: '薬づくり', tame: '魅了' };
function mpCost(h, k) { return k === 'heal' && h.healAll ? 8 : MP_COST[k]; }   // 賢者の全体回復は8
function mpKinds(h) {
  const k = [];
  if (h.role === 'healer') k.push('heal'); if (h.caster) k.push('cast'); if (h.summoner) k.push('spirit', 'revive');
  if (h.boss && h.bossSkill) k.push('boss'); if (h.type === 'alchemist') k.push('potion'); if (h.type === 'tamer') k.push('tame');
  return k;
}
function mpSetup(h) {
  const ks = mpKinds(h);
  let base = h.role === 'healer' ? 25 : h.role === 'mage' ? 30 : h.role === 'ranged' ? 12 : 10;
  if (h.caster) base += 12; if (h.summoner) base += 16; if (h.boss) base += 20;
  if (!ks.length) base = 0;                                          // MPを使う特技がない勇者（戦士など）はMPなし（バーも出さない）
  let mx = Math.round(base * (1 + 0.25 * (h.rank | 0)));               // ランクが上がると最大MPも増える
  if (h.role === 'healer' && G.wmod && G.wmod.priestMp1) mx = mpCost(h, 'heal');   // 呪い「回復1回だけ」
  h.maxMp = mx; h.mp = mx; h.mpMin = ks.length ? Math.min(...ks.map(k => mpCost(h, k))) : 1;
}
function mpUse(h, c) {
  if (h.maxMp === undefined) mpSetup(h);
  if (h.mp < c) { if (!h.mpOut) { h.mpOut = true; popAt({ text: 'MP不足', x: h.x * CS + CS / 2, y: h.y * CS - 8, t: 0.9, color: '#80a0ff' }); } return false; }
  h.mp -= c; return true;
}
const mpSkillText = h => { const ks = mpKinds(h); return ks.length ? ks.map(k => `${MP_NAME[k]}${mpCost(h, k)}`).join('・') : '使う特技なし'; };
{ const _ht = heroTraits; heroTraits = function (h) { const r = _ht(h); mpSetup(r); return r; }; }
{ const _bs = bossSkill; bossSkill = function (h, dt) {   // 伝説の勇者・ボスの必殺技：MPが足りない時は使えない
  if (h.bossCd > 0) return false;
  if (h.maxMp === undefined) mpSetup(h);
  if (h.mp < mpCost(h, 'boss')) return false;
  const r = _bs(h, dt); if (r) mpUse(h, mpCost(h, 'boss')); return r;
}; }

// =====================================================================
//  1ステージ1種類：章の特色（固定分）を除き、各系統の新種・亜種はそのステージで最初に生まれた1種類だけ。次のステージでまた最初の1体で決まる
// =====================================================================
function stageLockNm(g, id) {
  if (!G) return id; G.stageLock ||= { nm: {}, sub: {} };
  const lk = G.stageLock.nm[g];
  if (lk && NM_BY[lk] && NM_BY[lk][g]) return NM_BY[lk][g];
  if (NM[id]) G.stageLock.nm[g] = NM[id].cat;
  return id;
}
function stageLockSub(g, type) {   // 亜種の体型の番号を返す
  const types = Object.keys(SUB.types);
  if (!G) return types.indexOf(type); G.stageLock ||= { nm: {}, sub: {} };
  const lk = G.stageLock.sub[g];
  if (lk) return types.indexOf(lk);
  G.stageLock.sub[g] = type; return types.indexOf(type);
}

// =====================================================================
//  勇者は卵を壊せる：近くに魔物がいない時、届く範囲の卵を叩いて割る（孵る前に割られると何も生まれない）。サナギ（繭）は魔物なので今まで通り攻撃される
// =====================================================================
const EGG_HP = { base: 25, tier: 18 };
function heroHitEgg(h) {
  if (!G.eggs || !G.eggs.length || h.carrying) return false;
  const r = h.role === 'melee' ? 1 : (h.range || 2), reach = r > 1 ? openReach(h.x, h.y, r) : null;
  const e = G.eggs.find(o => !o.done && manhattan(o, h) <= r && (o.x === h.x || o.y === h.y) && (!reach || reach.has(key(o.x, o.y))));
  if (!e) return false;
  if (e.hp === undefined) { e.maxHp = EGG_HP.base + (e.tier || 0) * EGG_HP.tier + (e.type === 'dragon' || e.type === 'demon' ? 40 : 0); e.hp = e.maxHp; }
  const dmg = h.atk * heroAtkMul(h);
  e.hp -= dmg; dmgPop(e, dmg, false); e.shakeUntil = performance.now() + 200;
  h.atkT = h.atkInt; h.atkAnim = 0.2; h.lastAtk = G.stageTime; h.faceR = e.x > h.x ? true : e.x < h.x ? false : h.faceR;
  if (r > 1) fx({ kind: 'bolt', x0: h.x, y0: h.y, x: e.x, y: e.y, life: 0.2 }); else fx({ kind: 'hit', x: e.x, y: e.y, life: 0.2, c: '#fff0a0' });
  Sound.play('hit');
  if (e.hp <= 0) {
    e.done = true; burst(e.x, e.y, ['#f0e8c0', '#ffff80', '#c0a060', '#ffffff'], 12); Sound.play('mDie'); viewer('crush', 2, 3);
    const k = e.special || e.kind; msg(`${h.name}が${MONSTERS[k] ? MONSTERS[k].name + 'の' : ''}卵を割った！ 孵る前に壊されてしまった…`);
  }
  return true;
}
{ const _tot = heroHitTotem; heroHitTotem = function (h) { if (heroHitEgg(h)) return true; return _tot(h); }; }

// =====================================================================
//  完全体・究極・超生命体・神：合成（強化画面）・登場・能力・オーラの演出
// =====================================================================
const apexLv10Count = () => APEX_GROUPS.filter(g => (G.levels[g] | 0) >= 9).length;
// その系統で今合成できる段階（Lv10で、Lv10の系統数が条件以上）
const apexUnlocked = (g, ti) => (G.levels[g] | 0) >= 9 && apexLv10Count() >= APEX_TIERS[ti].need;
const apexAlive = ab => G.monsters.some(m => !m.dead && MONSTERS[m.kind].apexab === ab);
const apexOf = m => m && MONSTERS[m.kind] && MONSTERS[m.kind].apexab;
// 合成：掘りパワーを払い、次のステージの開始時に魔王のそばへ
function apexBuy(id) {
  const A = APEX[id], T = APEX_TIERS[A.ti];
  if (G.apexBought || !apexUnlocked(A.g, A.ti) || G.power < T.cost) { Sound.play('puzzled'); return false; }
  G.power -= T.cost; G.apexBought = id; G.apexPending = id;
  dexUnlock(id); Sound.play('evolve'); setTimeout(() => Sound.play('gakin'), 140);
  G.toast = { text: `${T.name}「${A.name}」を合成！ 次のステージの開始時に魔王のそばに現れる`, t: 2.6 };
  showOverlay(); return true;
}
function apexArrive() {
  const id = G.apexPending; if (!id) return; G.apexPending = null;
  const home = (G.maou && (G.maou.home || (G.maou.placed && G.maou))) || null;
  let cells = []; for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) if (isPath(x, y) && !isWater(x, y)) cells.push({ x, y });
  if (!cells.length) { G.apexPending = id; G.apexArriveT = 1; return; }   // まだ通路がない時は、掘られるまで1秒ごとに待つ
  cells.sort((a, b) => home ? manhattan(a, home) - manhattan(b, home) : b.y - a.y);
  const c = cells[Math.min(cells.length - 1, home ? 1 : 0)];
  G.nmForce = true; const m = _nmSpawn(id, c.x, c.y); G.nmForce = false;
  if (!m) return;
  m.variant = null; applyStats(m); m.hp = m.maxHp; m.flash = 0.6;
  const T = APEX_TIERS[APEX[id].ti];
  fx({ kind: 'aura', x: c.x, y: c.y, life: 1.4, c: T.col }); burst(c.x, c.y, [T.col, '#ffffff', '#ffe080'], 24, true, true); shake(6, 0.4); Sound.play('evolve');
  msg(`👑 ${T.name}「${APEX[id].name}」が魔王のそばに降臨した！ ${APEX[id].abText}`);
  if (typeof pipEvent === 'function') pipEvent('evolve', c.x, c.y, `${T.name}降臨！${APEX[id].name}`, m);
}
{ const _ss2 = startStage; startStage = function (i) { _ss2(i); G.apexBought = null; G.apexArriveT = 1.2; }; }   // 開始から1.2秒後に登場（準備中も数える）
// ----- 受けるダメージ：かばう・回避・適応・繭 -----
{ const _hm = hurtMonster; hurtMonster = function (m, dmg, attacker, magic) {
  const ab = apexOf(m);
  if (!ab && attacker && attacker.party) {                       // アーマーエンペラー：周り2マスの仲間をかばう
    const em = G.apexEmp && G.apexEmp.find(o => !o.dead && o !== m && manhattan(o, m) <= 2);
    if (em) { fx({ kind: 'shieldHit', x: m.x, y: m.y, life: 0.25 }); return _hm(em, dmg * 0.5, attacker, magic); }
  }
  if (!ab) return _hm(m, dmg, attacker, magic);
  if ((ab === 'urokoGear' || ab === 'astral') && !magic) { popAt({ text: ab === 'astral' ? 'すり抜け' : '見切り', x: m.x * CS + CS / 2, y: m.y * CS - 2, t: 0.5, color: '#e0e0ff' }); return; }
  if (ab === 'saintLizard' && attacker && typeof slayerHit === 'function' && slayerHit(attacker, m)) dmg /= SLAYER_MUL;
  if (ab === 'armorEmperor') dmg *= 0.5;
  if (ab === 'chaosDragon') { const k = magic ? 'mg' : 'ph'; m.adapt ||= {}; dmg *= Math.max(0.3, 1 - 0.1 * (m.adapt[k] || 0)); m.adapt[k] = (m.adapt[k] || 0) + 1; }
  if (ab === 'metamorph' && m.cocoonT > 0) dmg *= 0.2;
  return _hm(m, dmg, attacker, magic);
}; }
// ----- 攻撃したあと -----
{ const _amh = afterMonsterHit; afterMonsterHit = function (m, targets, dmg) {
  _amh(m, targets, dmg);
  const ab = apexOf(m); if (!ab) return;
  for (const t of targets) {
    if (!t || t.decoy || !(t.hp > 0)) continue;
    if (ab === 'forestEater') { const d = t.atk * 0.1; t.atk -= d; m.atk += d; popAt({ text: '力を吸われた', x: t.x * CS + CS / 2, y: t.y * CS - 8, t: 0.6, color: '#90e070' }); }
    if (ab === 'chaosBringer') { const k = ['curse', 'slow', 'sleep'][rnd(3)]; giveStatus(t, k, k === 'sleep' ? SLEEP_TIME : SLOW_TIME); }
  }
}; }
// 勇者が受けるダメージ：ルルイエ（眠っている勇者に3倍）
{ const _hh = hurtHero; hurtHero = function (t, dmg) { if (G.apexRlyeh && isAsleep(t)) dmg *= 3; return _hh(t, dmg); }; }
// MP：イナゴッド（使えない）／エーテルノア（2倍）
{ const _mc = mpCost; mpCost = function (h, k) { if (G.apexSeal) return 1e9; return _mc(h, k) * (G.apexNoah ? 2 : 1); }; }
// 蓮の知能：アスピドケロンがいると常に最大
{ const _iq = armyIQ; armyIQ = function () { return G.apexAspido ? 3 : _iq(); }; }
// 魔力弾：アンサンブル（扇状に3発）
{ const _hf = honkeFire; honkeFire = function (m, t, spread) { _hf(m, t, spread); if (apexOf(m) === 'ensemble' && !spread) { _hf(m, t, 0.28); _hf(m, t, -0.28); } }; }
// ----- 毎フレームの個体処理 -----
{ const _smt = specialMonTick; specialMonTick = function (m, dt) {
  _smt(m, dt);
  const ab = apexOf(m); if (!ab || m.dead) return;
  const hs = allHeroes(), every = (k, sec, fn) => { m[k] = (m[k] ?? sec * 0.5) - dt; if (m[k] <= 0) { m[k] = sec; fn(); } };
  const lay = (type, kind, n) => { for (let i = 0; i < n; i++) { const sp = breedSpot(m) || m; G.eggs.push({ x: sp.x, y: sp.y, t: 5, max: 5, kind, special: kind, type, force: true }); } fx({ kind: 'heart', x: m.x, y: m.y, life: 0.6 }); };
  switch (ab) {
    case 'greenMother': every('axT', 10, () => { const k = EVO.moss.tree[9], sp = breedSpot(m); if (sp && roomFor(k)) { G.nmForce = true; _nmSpawn(k, sp.x, sp.y); G.nmForce = false; fx({ kind: 'heart', x: m.x, y: m.y, life: 0.6 }); } }); break;
    case 'queenGaji': every('axT', 8, () => { if (roomFor(EVO.bug.tree[9])) lay('bug', EVO.bug.tree[9], 1); }); break;
    case 'eggMother': every('axT', 15, () => { if (roomFor(EVO.turtle.tree[9])) lay('turtle', EVO.turtle.tree[9], 3); }); break;
    case 'dragonMother': every('axT', 20, () => lay('dragon', EVO.dragon.tree[9], 1)); break;
    case 'metamorph': if (!m.metaDone && m.hp < m.maxHp * 0.5) { m.metaDone = true; m.cocoonT = 5; msg(`${MONSTERS[m.kind].name}が繭になった！ 5秒後に羽化する…`); }
      if (m.cocoonT > 0) { m.cocoonT -= dt; m.atkT = Math.max(m.atkT, 0.3); m.moveT = Math.max(m.moveT, 0.3); if (m.cocoonT <= 0) { m.hp = m.maxHp; m.atk *= 2; burst(m.x, m.y, ['#ff70f0', '#ffffff', '#ffe080'], 20, true); msg(`${MONSTERS[m.kind].name}が羽化した！ HP全回復・攻撃力2倍！`); } } break;
    case 'newtKing': every('axT', 4, () => { let hit = false; G.statusSrc = m; for (const dx of [-1, 1]) { const cs = lineCells(m, dx, 0, 6); if (!cs.some(c => heroesOn(c).length)) continue; for (const c of cs) { for (const h of heroesOn(c)) { hurtHero(h, m.atk * 1.2); giveStatus(h, 'burn', BURN_TIME); hit = true; } } const e = cs[cs.length - 1]; G.nmShots.push({ x0: m.x, y0: m.y, x1: e.x, y1: e.y, t: 0.35, c: '#ff8030', beam: true }); } G.statusSrc = null; if (hit) Sound.play('magic'); }); break;
    case 'saintLizard': m.stun = 0; m.tamed = 0; break;
    case 'diabolos': if (G.maou && G.maou.carried) every('axT', 3, () => { const h = hs.find(o => o.carrying); if (!h) return; const sp = pathNeighbors(h.x, h.y).filter(p => p.y > 0)[0]; if (sp) { m.x = sp.x; m.y = sp.y; m.rx = undefined; m.ry = undefined; } G.statusSrc = m; hurtHero(h, m.atk * 1.5); G.statusSrc = null; fx({ kind: 'aura', x: m.x, y: m.y, life: 0.6, c: '#c040ff' }); }); break;
    case 'asmodeus': every('axT', 5, () => { const S7 = ['curse', 'slow', 'confuse', 'sleep', 'burn', 'curse', 'slow']; const k = S7[(m.sinI = ((m.sinI | 0) + 1)) % 7]; for (const h of hs) { if (k === 'confuse') confuseHero(h); else giveStatus(h, k, k === 'sleep' ? SLEEP_TIME : k === 'burn' ? BURN_TIME : SLOW_TIME); } if (hs.length) { fx({ kind: 'aura', x: m.x, y: m.y, life: 0.8, c: '#a020c0' }); msg(`${MONSTERS[m.kind].name}の七つの罪：${{ curse: '呪い', slow: '鈍足', confuse: '混乱', sleep: '眠り', burn: 'やけど' }[k]}が勇者全員に！`); } }); break;
    case 'spinTurtle': every('axT', 8, () => { for (const [dx, dy] of DIRS) { const cs = lineCells(m, dx, dy, 6), hi = cs.findIndex(c => heroesOn(c).length); if (hi < 0) continue; G.statusSrc = m; for (const c of cs.slice(0, hi + 1)) for (const h of heroesOn(c)) { hurtHero(h, m.atk * 2); const nx = h.x + dx, ny = h.y + dy; if (isPath(nx, ny)) { h.x = nx; h.y = ny; h.rx = undefined; h.ry = undefined; } h.stun = Math.max(h.stun || 0, 0.8); } G.statusSrc = null; const end = cs[Math.max(0, hi - 1)]; if (hi > 0) { m.x = end.x; m.y = end.y; m.rx = undefined; m.ry = undefined; } shake(4, 0.25); Sound.play('thud'); break; } }); break;
    case 'aspido': m.holdT = Math.max(m.holdT || 0, 1); break;
    case 'lifeSpring': every('axT', 2, () => { for (const [dx, dy] of [[0, 0], ...DIRS]) { const x = m.x + dx, y = m.y + dy; if (y > 0 && isPath(x, y)) G.wq[y][x] = Math.min(WATER_CAP, G.wq[y][x] + 1.5); } }); break;
    case 'sirenQueen': every('axT', 8, () => { const h = hs.find(o => manhattan(o, m) <= 4 && !isWater(o.x, o.y) && !o.carrying); if (!h) return; const w = []; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = m.x + dx, y = m.y + dy; if (Math.abs(dx) + Math.abs(dy) <= 4 && isPath(x, y) && isWater(x, y)) w.push({ x, y }); } if (!w.length) return; w.sort((a, b) => manhattan(a, m) - manhattan(b, m)); h.x = w[0].x; h.y = w[0].y; h.rx = undefined; h.ry = undefined; setBubble(h, 'q', 1.2); fx({ kind: 'aura', x: h.x, y: h.y, life: 0.6, c: '#60c0ff' }); }); break;
    case 'leviathan': every('axT', 1.5, () => { const h = hs.find(o => manhattan(o, m) <= 1 && isWater(o.x, o.y) && o.hp <= o.maxHp * 0.5 && !o.stealth); if (h) { h.eaten = true; h.hp = 0; m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.2); burst(h.x, h.y, ['#4080ff', '#ffffff'], 12); Sound.play('eat'); msg(`${MONSTERS[m.kind].name}が${h.name}を丸のみにした！`); } }); break;
    case 'mermaidClone': if (isWater(m.x, m.y)) every('axT', 5, () => { const sp = breedSpot(m); if (!sp) return; G.nmForce = true; const c = _nmSpawn(EVO.aqua.tree[9], sp.x, sp.y); G.nmForce = false; if (c) { c.maxHp = Math.round(m.maxHp * 0.1); c.hp = c.maxHp; c.cloneT = 10; c.flash = 0.3; } }); break;
    case 'manaReactor': every('axT', 1, () => { for (const t of soilAround(m.x, m.y, false)) if (!t.src && !t.wet) addMp(t, 5); }); break;
    case 'astral': every('axT', 6, () => { const c = []; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = m.x + dx, y = m.y + dy; if ((dx || dy) && y > 0 && isPath(x, y)) c.push({ x, y }); } if (!c.length) return; const p = c[rnd(c.length)]; fx({ kind: 'aura', x: m.x, y: m.y, life: 0.5, c: '#c0c0ff' }); m.x = p.x; m.y = p.y; m.rx = undefined; m.ry = undefined; }); break;
    case 'bahamut': every('axT', 15, () => { let hit = false; G.statusSrc = m; for (const dx of [-1, 1]) { const cs = lineCells(m, dx, 0, 40); if (!cs.length) continue; for (const c of cs) for (const h of heroesOn(c)) { hurtHero(h, m.atk * 3); giveStatus(h, 'burn', BURN_TIME); hit = true; } const e = cs[cs.length - 1]; G.nmShots.push({ x0: m.x, y0: m.y, x1: e.x, y1: e.y, t: 0.6, c: '#ffb030', beam: true }); } G.statusSrc = null; shake(6, 0.4); Sound.play('meteor'); if (hit) msg(`${MONSTERS[m.kind].name}のメガブレイズ！`); }); break;
    case 'typhon': if (G.weather !== 'storm') setWeather('storm', true); every('axT', 3, () => { if (!hs.length) return; const h = hs[rnd(hs.length)]; (G.wcells ||= []).push({ x: h.x, y: h.y, s: 'thunder', t: 0, life: 0.7, ph: 0 }); G.statusSrc = m; hurtHero(h, m.atk); G.statusSrc = null; Sound.play('thud'); }); break;
    case 'bulletHell': every('axT', 10, () => { if (!hs.length) return; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; (G.lbul ||= []).push({ x: m.x, y: m.y, vx: Math.cos(a) * HONKE.lilithSpeed, vy: Math.sin(a) * HONKE.lilithSpeed, dmg: m.atk * HONKE.lilithDmg, age: 0, lv: 10, src: m }); } Sound.play('magic'); }); break;
    case 'selene': every('axT', 20, () => { for (const o of G.monsters) if (!o.dead) o.hp = o.maxHp; const d = G.apexDeadLog && G.apexDeadLog.pop(); if (d && isPath(d.x, d.y) && roomFor(d.kind)) { G.nmForce = true; _nmSpawn(d.kind, d.x, d.y); G.nmForce = false; } fx({ kind: 'aura', x: m.x, y: m.y, life: 1.0, c: '#fff6c0' }); msg(`${MONSTERS[m.kind].name}の満月の光！ 仲間が全回復${d ? `、${MONSTERS[d.kind].name}が蘇った` : ''}！`); }); break;
  }
}; }
// ----- 毎フレームの全体処理 -----
{ const _st = specialTick; specialTick = function (dt) {
  _st(dt);
  if (!G || (G.phase !== 'play' && G.phase !== 'prep')) return;
  if (G.apexArriveT > 0) { G.apexArriveT -= dt; if (G.apexArriveT <= 0) apexArrive(); }
  const live = G.monsters.filter(m => !m.dead && MONSTERS[m.kind].apexab);
  const has = ab => live.some(m => MONSTERS[m.kind].apexab === ab);
  G.apexSeal = has('inaGod'); G.apexNoah = has('aetherNoah'); G.apexRlyeh = has('rlyeh'); G.apexAspido = has('aspido');
  G.apexEmp = live.filter(m => MONSTERS[m.kind].apexab === 'armorEmperor');
  const hs = allHeroes();
  if (G.apexSeal) for (const h of hs) { if (h.sealHp === undefined || h.hp < h.sealHp) h.sealHp = h.hp; else if (h.hp > h.sealHp) h.hp = h.sealHp; }   // イナゴッド：回復できない
  else for (const h of hs) h.sealHp = undefined;
  if (G.apexRlyeh) for (const h of hs) { const w = isWater(h.x, h.y); if (w && !h.rlyehIn && !statusImmune(h, 'sleep')) giveStatus(h, 'sleep', SLEEP_TIME); h.rlyehIn = w; }
  if (has('arbre')) for (const m of G.monsters) { if (m.dead) continue; if (!m.arbre) { m.arbre = true; m.maxHp = Math.round(m.maxHp * 1.5); m.hp *= 1.5; } if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.01 * dt); }
  if (has('hiveMind')) for (const m of G.monsters) if (!m.dead && MONSTERS[m.kind].group === 'moss') m.smart = Math.max(m.smart || 0, 2);
  if (has('eve')) for (const m of G.monsters) { if (m.dead || MONSTERS[m.kind].group !== 'lilith' || MONSTERS[m.kind].apex !== undefined) continue; m.eveT = (m.eveT ?? 20) - dt; if (m.eveT <= 0) { m.eveT = 20; const sp = breedSpot(m); if (sp && roomFor(m.kind)) spawnMonster(m.kind, sp.x, sp.y); } }
  for (const m of G.monsters) if (!m.dead && m.cloneT !== undefined) { m.cloneT -= dt; if (m.cloneT <= 0) { m.dead = true; m.deathReason = 'age'; } }
  // ライフスプリング：水の中の仲間は倒されてもその場で1回蘇る
  if (has('lifeSpring')) for (const m of G.monsters) if (!m.dead && !(m.hp > 0) && !m.springRev && isWater(m.x, m.y)) { m.springRev = true; m.hp = m.maxHp; fx({ kind: 'heal', x: m.x, y: m.y, life: 0.8 }); }
  // 倒れた時：ヘルゲート・エレメンタルコア／倒れた勇者からリザードの卵／月神の蘇生用の記録
  for (const m of G.monsters) if (m.dead && !m.axDone) {
    m.axDone = true; const ab = apexOf(m);
    if (m.deathReason === 'killed' && !MONSTERS[m.kind].apex) { (G.apexDeadLog ||= []).push({ kind: m.kind, x: m.x, y: m.y }); if (G.apexDeadLog.length > 10) G.apexDeadLog.shift(); }
    if (ab === 'hellGate') { for (let i = 0; i < 3; i++) { const sp = breedSpot(m); if (sp) { G.nmForce = true; _nmSpawn(EVO.mana.tree[9], sp.x, sp.y); G.nmForce = false; } } msg(`${MONSTERS[m.kind].name}が倒れ、地獄の門からデーモンが3体現れた！`); }
    if (ab === 'elemCore') { for (const h of hs) if (manhattan(h, m) <= 3) hurtHero(h, m.atk * 3); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = m.x + dx, y = m.y + dy; if (inB(x, y) && tile(x, y).t === 'soil' && !tile(x, y).src) tile(x, y).mp = 900; } burst(m.x, m.y, ['#ffffff', '#80e0ff', '#c060ff'], 30, true, true); shake(8, 0.5); Sound.play('meteor'); msg(`${MONSTERS[m.kind].name}が大爆発！ 周りの土が魔分で満たされた！`); }
  }
  if (has('reptileOrigin')) { const ro = live.filter(m => MONSTERS[m.kind].apexab === 'reptileOrigin');
    for (const p of G.parties) for (const h of p.members) if (!(h.hp > 0) && !h.roEgg && ro.some(m => manhattan(m, h) <= 3)) { h.roEgg = true; G.eggs.push({ x: h.x, y: h.y, t: 5, max: 5, kind: EVO.lizard.tree[9], special: EVO.lizard.tree[9], type: 'liz', force: true }); msg(`倒れた${h.name}から、リザードの卵が生まれた！`); } }
}; }
// ----- 描画：段階のオーラ（光輪・翼・結晶・後光） -----
{ const _db = honkeDrawBullets; honkeDrawBullets = function (vis) {
  _db(vis);
  if (!G) return;
  const tm = performance.now() / 1000;
  ctx.save();
  for (const m of G.monsters) {
    const S = MONSTERS[m.kind]; if (m.dead || S.apex === undefined || !vis(m)) continue;
    const T = APEX_TIERS[S.apex], sz = CS * T.scale * APEX_PAD, cx = (m.rx ?? m.x * CS) + CS / 2, top = (m.ry ?? m.y * CS) + CS - sz, cy = top + sz * 0.5;
    if (S.apex >= 3) { const gr = ctx.createRadialGradient(cx, cy, 2, cx, cy, sz * 0.5); gr.addColorStop(0, 'rgba(255,246,192,0.45)'); gr.addColorStop(1, 'rgba(255,246,192,0)'); ctx.globalAlpha = 0.8 + 0.2 * Math.sin(tm * 2); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cy, sz * 0.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.9; ctx.fillStyle = T.col; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; const tw = ctx.measureText(T.name).width + 8; ctx.fillStyle = 'rgba(20,10,30,0.75)'; ctx.fillRect(cx - tw / 2, top - 6, tw, 13); ctx.fillStyle = T.col; ctx.fillText(T.name, cx, top + 4);
  }
  ctx.restore();
}; }
// ----- 強化画面：合成カード -----
function apexSectionHTML() {
  const gs = APEX_GROUPS.filter(g => (G.levels[g] | 0) >= 9), n = apexLv10Count();
  if (!gs.length) return '';
  const done = G.apexBought, pow = Math.round(G.power);
  const cards = gs.map(g => {
    const btns = APEX_TIERS.map((T, ti) => { const id = APEX_BY[g][ti], ok = apexUnlocked(g, ti), can = ok && !done && pow >= T.cost;
      return `<button class="ax-btn ${ok ? '' : 'locked'}" style="--axc:${T.col}" data-act="apex:${id}" ${can ? '' : 'disabled'} title="${APEX[id].abText}">${iconHTML('chr:' + id, 34)}<b>${ok ? MONSTERS[id].name : `🔒 ${T.name}`}</b><small>${ok ? `${T.cost.toLocaleString()}` : `Lv10が${T.need}種類で解禁`}</small></button>`; }).join('');
    return `<div class="ax-card"><div class="ax-h">${iconHTML('chr:' + EVO[g].tree[9], 28)}<b>${EVO[g].name}</b><small>Lv10</small></div><div class="ax-row">${btns}</div></div>`;
  }).join('');
  return `<div class="ax-sec"><h3>🧬 合成（完全体・究極・超生命体・神）<small>Lv10の系統：${n}種類${done ? `／このステージは「${MONSTERS[done].name}」を合成済み（次のステージの開始時に登場）` : '／1ステージに1体まで'}</small></h3><div class="ax-grid">${cards}</div></div>`;
}
window.__apex = { APEX, APEX_BY, APEX_TIERS, buy: id => apexBuy(id), arrive: () => apexArrive(), count: () => apexLv10Count() };

// =====================================================================
//  ショップ：勇者の落とし物（装備）を換金した「戦利品コイン」で、チケットやツルハシを買う（タイトル画面から）
//  ・コイン：勇者を倒すと1枚、ボスは10枚。装備を落とすと種類に応じて＋6〜12枚（落とした装備はそのまま魔物が吸収できる）
//  ・チケット：持ち物に入り、ステージの準備中に使う。効果はそのステージ中ずっと
// =====================================================================
const SHOP_STORE = 'dungeonEcoShop_v1';
const SHOP = {
  kill: 1, boss: 10, loot: { sword: 12, tome: 10, amulet: 10, dagger: 6, shield: 8 },
  GROUPS: ['moss', 'bug', 'lizard', 'turtle', 'aqua', 'element', 'dragon', 'lilith'],
  items: [
    { id: 'pow1000',  cat: '掘りパワー', name: '掘りパワー +1,000',  icon: '⛏', price: 120, desc: '使うとすぐに掘りパワー+1,000' },
    { id: 'pow3000',  cat: '掘りパワー', name: '掘りパワー +3,000',  icon: '⛏', price: 320, desc: '使うとすぐに掘りパワー+3,000' },
    { id: 'pow10000', cat: '掘りパワー', name: '掘りパワー +10,000', icon: '⛏', price: 900, desc: '使うとすぐに掘りパワー+10,000' },
    ...[3, 4, 5, 6, 7, 8].map((lv, i) => ({ id: 'lv' + lv, cat: 'Lvチケット', name: `Lv${lv}チケット`, icon: '🎫', price: [100, 150, 220, 300, 400, 520][i], lv, group: true, desc: `選んだ系統が、そのステージ中ずっとLv${lv}から生まれる` })),
    { id: 'rare', cat: '新種チケット', name: '希少種チケット', icon: '💎', price: 250, group: 'nm', nmCat: 'rare', desc: '選んだ系統が、そのステージ中ずっと希少種で生まれる' },
    { id: 'sub',  cat: '新種チケット', name: '亜種チケット',   icon: '🧬', price: 180, group: 'sub', desc: '選んだ系統が、そのステージ中ずっと亜種（体型はランダム）で生まれる' },
    { id: 'doom', cat: '新種チケット', name: '終末種チケット', icon: '☄', price: 450, group: 'nm', nmCat: 'doom', desc: '選んだ系統が、そのステージ中ずっと終末種で生まれる' },
    { id: 'lure', cat: 'ツルハシ（ずっと使える・1つずつ装備）', name: '誘導ツルハシ', icon: '🧲', price: 1500, once: true, desc: '別ボタンでいつでも使える。通路をタップすると周り6マスの魔物が集まる' },
    ...[['gold', 1000], ['bone', 1000], ['pico', 1200], ['quake', 1500], ['mana', 1200], ['nut', 1200], ['water', 1000], ['king', 1500], ['bloom', 1200], ['dragon', 1500], ['luck', 2000]].map(([k, price]) => { const P = PICK_SKINS.find(o => o.id === k); return { id: 'pick_' + k, cat: 'ツルハシ（ずっと使える・1つずつ装備）', name: P.name, icon: P.icon, price, once: true, desc: P.desc + '（買ったらオプション→ツルハシで装備）' }; }),
  ],
};
// 価格調整：掘りパワー以外の品は5倍
for (const it of SHOP.items) if (it.cat !== '掘りパワー') it.price *= 5;
// 栄光ポイント（章クリアで+3）で交換する限定ツルハシ
const GLORY_PT_CHAPTER = 3;
{ const P = PICK_SKINS.find(o => o.id === 'glory'); SHOP.items.push({ id: 'pick_glory', cat: '栄光限定ツルハシ（🏆栄光ポイントで交換）', name: P.name, icon: P.icon, price: 3, glory: true, once: true, desc: P.desc + '（交換したらオプション→ツルハシで装備）' }); }
let SHOP_D = null;
// 運営者モード（動作確認用）：ショップの品をすべて持っている扱い・チケットは減らない
const SHOP_OP_STORE = 'dungeonEcoShopOp_v1';
const shopOp = () => false;   // 公開版：運営者モードは使えない
function setShopOp(on) { return; saveJSON(SHOP_OP_STORE, !!on); if (G && (G.phase === 'play' || G.phase === 'prep')) G.lureLv = on || shopData().owned.lure ? 1 : G.lureLv; }
const tkCount = id => shopOp() ? 99 : (shopData().inv[id] | 0);
function shopData() { if (!SHOP_D) { const d = loadJSON(SHOP_STORE, null); SHOP_D = { coins: 0, gp: 0, inv: {}, owned: {}, ...(d || {}) }; } return SHOP_D; }
const shopSave = () => saveJSON(SHOP_STORE, shopData());
const shopItem = id => SHOP.items.find(o => o.id === id);
function shopEarn(n, why, x, y) {
  if (!(n > 0) || (G && G.mode === 'ura')) return;
  shopData().coins += n; shopSave();
  if (x !== undefined) popAt({ text: `🪙+${n}`, x: x * CS + CS / 2, y: y * CS - 14, t: 1.0, color: '#ffe060' });
}
// 勇者を倒した時（1枚、ボスは10枚）
function shopKillTick() {
  if (!G || G.mode === 'ura' || !G.stats) return;
  const k = G.stats.killed | 0, d = k - (G.shopKill0 ?? k); G.shopKill0 = k;
  if (d > 0) { shopData().coins += d * SHOP.kill; shopSave(); }
}
{ const _st = specialTick; specialTick = function (dt) { _st(dt); if (G && (G.phase === 'play' || G.phase === 'prep')) shopKillTick(); }; }
{ const _md = maybeDropLoot; maybeDropLoot = function (h) { if (h && h.boss) shopEarn(SHOP.boss - SHOP.kill, 'ボス', h.x, h.y); return _md(h); }; }
// ----- 購入 -----
function shopBuy(id) {
  const it = shopItem(id), D = shopData(); if (!it) return;
  if (it.once && D.owned[id]) { ttToast('もう持っています'); return; }
  if (it.glory) { if ((D.gp | 0) < it.price) { Sound.play('puzzled'); ttToast(`栄光ポイントが足りません（あと${it.price - (D.gp | 0)}）`); return; } D.gp -= it.price; }
  else { if (D.coins < it.price) { Sound.play('puzzled'); ttToast(`コインが足りません（あと${it.price - D.coins}枚）`); return; }
  D.coins -= it.price; }
  if (it.once) D.owned[id] = true; else D.inv[id] = (D.inv[id] | 0) + 1;
  shopSave(); Sound.play('coin'); ttToast(`${it.name}を買った！${it.once ? '' : '（持ち物に入りました。ステージの準備中に使えます）'}`);
  ttModal('shop'); if (typeof ttBuildKeepView === 'function') ttBuildKeepView();
}
function shopHTML() {
  const D = shopData(), cats = [...new Set(SHOP.items.map(o => o.cat))];
  return `<h3 data-t="ショップ">ショップ</h3>
    ${shopOp() ? '<p class="opt-desc" style="color:#c00;font-weight:bold">🛠 運営者モードON：ショップの品はすべて使える状態です（買わなくてもツルハシは装備でき、チケットは準備中に無制限で使えます）</p>' : ''}
    <p class="opt-desc">🏆 栄光ポイント <b style="font-size:1.3em;color:#c08000">${(D.gp | 0).toLocaleString()}</b>　<small>（ストーリーで章をクリアするたびに+${GLORY_PT_CHAPTER}。栄光限定ツルハシと交換できます）</small></p><p class="opt-desc">🪙 戦利品コイン <b style="font-size:1.3em;color:#c08000">${D.coins.toLocaleString()}</b> 枚　<small>（勇者を倒すと1枚・ボス10枚、勇者が装備を落とすと6〜12枚。買ったチケットはステージの準備中に「🎫チケット」から使う）</small></p>
    ${cats.map(c => `<h4 class="shop-cat">${c}</h4><div class="ach">${SHOP.items.filter(o => o.cat === c).map(o => { const own = o.once && D.owned[o.id], n = D.inv[o.id] | 0;
      return `<div class="arow ${own ? 'ok' : ''}"><span class="am">${o.icon}</span><div><b>${o.name}${n ? `<small style="display:inline;margin-left:6px">（持ち物 ${n}枚）</small>` : ''}</b><small>${o.desc}</small></div>${own ? '<em>購入済み</em>' : `<button class="obtn" data-tt="buy:${o.id}" ${(o.glory ? (D.gp | 0) : D.coins) < o.price ? 'disabled' : ''}>${o.glory ? '🏆' : '🪙'}${o.price}</button>`}</div>`; }).join('')}</div>`).join('')}`;
}
// ----- 準備中にチケットを使う -----
function ticketButton() {
  let b = document.getElementById('ticketBtn');
  if (!b) { b = document.createElement('button'); b.id = 'ticketBtn'; b.addEventListener('click', () => ticketOpen()); document.body.appendChild(b); }
  const D = shopData(), n = shopOp() ? 99 : Object.values(D.inv).reduce((a, v) => a + (v | 0), 0);
  const show = !!G && G.phase === 'prep' && G.mode !== 'ura' && n > 0 && !(typeof TT !== 'undefined' && TT.on);
  b.style.display = show ? '' : 'none'; const t = shopOp() ? '🎫 チケット（運営者）' : `🎫 チケット ${n}`; if (b.textContent !== t) b.textContent = t;
}
let TICKET_SEL = null;
function ticketOpen(sel) {
  TICKET_SEL = sel || null;
  let p = document.getElementById('ticketPop');
  if (!p) { p = document.createElement('div'); p.id = 'ticketPop'; document.body.appendChild(p);
    p.addEventListener('click', e => { const t = e.target.closest('[data-tk]'); if (!t) return; const v = t.dataset.tk; if (v === 'close') { p.classList.remove('show'); return; } if (v.startsWith('use:')) ticketUse(v.slice(4)); else if (v.startsWith('grp:')) ticketUse(TICKET_SEL, v.slice(4)); }); }
  const D = shopData();
  let html;
  if (TICKET_SEL) { const it = shopItem(TICKET_SEL);
    const gs = SHOP.GROUPS.filter(g => EVO[g] && (it.group !== 'nm' || NM_BY[it.nmCat][g]) && (it.group !== 'sub' || SUB_LINES[g]));
    html = `<h3>${it.icon} ${it.name}：どの系統に使う？</h3><p>${it.desc}</p><div class="tk-grid">${gs.map(g => { const k = it.group === 'nm' ? NM_BY[it.nmCat][g] : it.group === 'sub' ? SUB_LINES[g][0][0] : EVO[g].tree[Math.min(EVO[g].tree.length - 1, it.lv - 1)];
      return `<button data-tk="grp:${g}">${iconHTML('chr:' + k, 40)}<b>${EVO[g].name}</b><small>${MONSTERS[k].name}</small></button>`; }).join('')}</div>`;
  } else html = `<h3>🎫 チケットを使う（このステージ中ずっと）</h3><div class="tk-list">${SHOP.items.filter(o => !o.once && tkCount(o.id) > 0).map(o => `<button data-tk="use:${o.id}"><span>${o.icon}</span><b>${o.name}</b><small>×${shopOp() ? '∞' : D.inv[o.id]}　${o.desc}</small></button>`).join('') || '<p>チケットを持っていません</p>'}</div>`;
  p.innerHTML = `<div class="tk-box">${html}<button class="tk-close" data-tk="close">閉じる</button></div>`;
  if (typeof paintIcons === 'function') paintIcons(p);
  p.classList.add('show');
}
function ticketUse(id, g) {
  const it = shopItem(id), D = shopData(); if (!it || !(tkCount(id) > 0) || !G || G.phase !== 'prep') return;
  if (it.group && !g) { ticketOpen(id); return; }
  if (!shopOp()) { D.inv[id]--; shopSave(); }
  if (id.startsWith('pow')) { const n = +id.slice(3); G.power += n; msg(`🎫 ${it.name}を使った！ 掘りパワー+${n.toLocaleString()}`); }
  else if (it.lv) { (G.ticketLv ||= {})[g] = Math.max(G.ticketLv[g] | 0, it.lv - 1); msg(`🎫 ${it.name}：このステージ中、${EVO[g].name}はLv${it.lv}「${MONSTERS[treeAt(g, it.lv - 1)].name}」から生まれる`); }
  else if (it.group === 'nm') { (G.ticketTwist ||= {})[g] = { type: 'nm', g, cat: it.nmCat, id: NM_BY[it.nmCat][g] }; msg(`🎫 ${it.name}：このステージ中、${EVO[g].name}はすべて「${MONSTERS[NM_BY[it.nmCat][g]].name}」で生まれる`); }
  else if (it.group === 'sub') { const types = Object.keys(SUB.types), ty = types[rnd(types.length)]; (G.ticketTwist ||= {})[g] = { type: 'sub', g, sub: ty }; msg(`🎫 ${it.name}：このステージ中、${EVO[g].name}はすべて${SUB.types[ty].name}の亜種「${MONSTERS[SUB_LINES[g][types.indexOf(ty)][0]].name}」で生まれる`); }
  Sound.play('coin'); const p = document.getElementById('ticketPop'); if (p) p.classList.remove('show');
}
{ const _st2 = specialTick; specialTick = function (dt) { _st2(dt); G.tkBtnT = (G.tkBtnT || 0) - dt; if (G.tkBtnT <= 0) { G.tkBtnT = 0.3; ticketButton(); } }; }
setInterval(() => { try { ticketButton(); } catch (e) {} }, 500);
window.__shop = { data: () => shopData(), buy: id => shopBuy(id), use: (id, g) => ticketUse(id, g), earn: n => shopEarn(n) };

// =====================================================================
//  ツルハシの性能（装備中の1本だけ効く）：地震・魔分・養分・水・花咲か・竜笑い・ピコピコ・誘導の範囲
// =====================================================================
const PICK_FX = { quakeShare: 1, manaAdd: 20, nutAdd: 20 };
// 掘った後：地震（濃さを隣へ）・魔分・養分
{ const _dc = digCell; digCell = function (x, y, byHero) {
  const info = _dc(x, y, byHero);
  if (byHero || !info || info.src) return info;
  const orth = soilAround(x, y, false).filter(t => !t.src), all8 = soilAround(x, y, true).filter(t => !t.src);
  if (pickSkin === 'quake' && orth.length && ((info.np | 0) > 0 || (info.mp | 0) > 0)) { for (const t of orth) { addNp(t, (info.np || 0) / orth.length); addMp(t, (info.mp || 0) / orth.length); } burst(x, y, ['#c08040', '#806040', '#ffd080'], 8, true); }
  else if (pickSkin === 'mana' && info.mana > 0 && info.mp > info.np) { for (const t of all8) addMp(t, PICK_FX.manaAdd); burst(x, y, ['#c060ff', '#ffffff'], 6); }
  else if (pickSkin === 'nut' && info.nut > 0 && info.np >= info.mp) { for (const t of all8) addNp(t, PICK_FX.nutAdd); burst(x, y, ['#80ff60', '#ffffff'], 6); }
  return info;
}; }
// ピコピコハンマー：勇者を叩くと1.5秒気絶（同じ勇者は10秒に1回）
function picoHit(h) {
  if (!h || h.hp <= 0 || (h.picoT ?? -99) > (G.stageTime || 0) - 10) return false;
  h.picoT = G.stageTime || 0; h.stun = Math.max(h.stun || 0, 1.5); setBubble(h, 'q', 1.5);
  Sound.play('pico'); popAt({ text: 'ピコッ！', x: h.x * CS + CS / 2, y: h.y * CS - 10, t: 0.8, color: '#ffe040', big: true });
  for (let i = 0; i < 5; i++) addParticle({ x: h.x * CS + 16, y: h.y * CS + 6, vx: (Math.random() - 0.5) * 120, vy: -60 - Math.random() * 60, life: 0.5, max: 0.5, size: 3, color: '#ffe040' });
  return true;
}
// ステージごとに装備に合わせて数値を切り替え（花咲か・竜笑い・誘導の範囲）
function pickStageSetup() {
  LOTUS.seedT = pickSkin === 'bloom' ? 2.5 : 5; LOTUS.absorbT = pickSkin === 'bloom' ? 0.8 : 1.6;
  HONKE.dragonEggTime = pickSkin === 'dragon' ? 2 : 4;
  LURE.range = 6;
}
{ const _ss = startStage; startStage = function (i) { pickStageSetup(); return _ss(i); }; }
{ const _sp = setPickSkin; setPickSkin = function (id) { const r = _sp(id); if (r) pickStageSetup(); return r; }; }
pickStageSetup();
// 水のツルハシ：土の中の水源がうっすら光る
{ const _db = honkeDrawBullets; honkeDrawBullets = function (vis) {
  _db(vis);
  if (pickSkin !== 'water' || !G || !G.map) return;
  const a = 0.35 + 0.25 * Math.sin(performance.now() / 400);
  ctx.save(); ctx.lineWidth = 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = G.map[y][x]; if (t.t !== 'soil' || !t.src || !vis({ x, y })) continue;
    ctx.globalAlpha = a; ctx.strokeStyle = '#60e0ff'; ctx.strokeRect(x * CS + 3, y * CS + 3, CS - 6, CS - 6); ctx.globalAlpha = a * 0.5; ctx.fillStyle = '#60e0ff'; ctx.fillRect(x * CS + 6, y * CS + 6, CS - 12, CS - 12); }
  ctx.restore();
}; }

// 進化Lvの持ち越し：そのステージで到達した最高Lvの半分（切り捨て）から、次のステージは生まれる。章が変わるとリセット
function carryNote(m) {
  if (!m || !G || G.phase === 'title') return;
  const S = MONSTERS[m.kind]; if (!S) return; const t = evoTier(m.kind); if (t < 1) return;
  G.stageMaxLv = G.stageMaxLv || {}; if (t > (G.stageMaxLv[S.group] | 0)) G.stageMaxLv[S.group] = t;
}
function carryTier(g) { const c = G.carryLv && G.carryLv[g]; return c ? c - 1 : 0; }   // carryLv はLv表記（1〜）、tier は0始まり
{ const _sm = spawnMonster; spawnMonster = function (...a) { const m = _sm.apply(this, a); carryNote(m); return m; }; }
{ const _tm = transformMonster; transformMonster = function (m, ...a) { const r = _tm.call(this, m, ...a); carryNote(m); return r; }; }
{ const _st = spawnTier; spawnTier = function (g) { return Math.max(_st(g), carryTier(g)); }; }
{ const _es = evoSpecies; evoSpecies = function (g, b) {
    const k = _es(g, b), c = carryTier(g);
    if (!c || !EVO[g] || EVO[g].fixed) return k;
    const t = evoTier(k); if (t < 0 || t >= c) return k;   // 亜種・新種などツリー外はそのまま
    return treeAt(g, c);
  }; }
{ const _rr = resetForRound; resetForRound = function (...a) {
    const mx = G.stageMaxLv;
    if (mx && Object.keys(mx).length) {
      G.carryLv = {};
      for (const g in mx) { const lv = Math.floor((mx[g] + 1) / 2); if (lv >= 2) G.carryLv[g] = lv; }
      const names = Object.keys(G.carryLv).map(g => `${MONSTERS[treeAt(g, G.carryLv[g] - 1)].name}(Lv${G.carryLv[g]})`);
      if (names.length) G.carryMsg = '🧬前のステージの進化を持ち越し：' + names.join('、');
    }
    G.stageMaxLv = {};
    return _rr.apply(this, a);
  }; }
{ const _cr = chapterReset; chapterReset = function (...a) { G.carryLv = {}; G.stageMaxLv = {}; G.carryMsg = ''; return _cr.apply(this, a); }; }
{ const _ss = startStage; startStage = function (...a) { const r = _ss.apply(this, a); if (G.carryMsg) { const t = G.carryMsg; G.carryMsg = ''; try { msg(t); } catch (e) {} } return r; }; }

// ダークファンタジー演出：攻撃の火花・土煙、掘った時の土ぼこりと破片（描画は f11_dark.js）
{ const _hm = hurtMonster; hurtMonster = function (m, dmg, attacker, magic) {
    const r = _hm.apply(this, arguments);
    try { if (dmg > 0 && m && m.rx != null && typeof pfxSparks === 'function') { const x = m.rx + 16, y = m.ry + 14;
      if (magic) pfxSparks(x, y, 5, Math.random() < 0.5 ? '#9fd8ff' : '#d0a0ff'); else { pfxSparks(x, y, 6); pfxPuff(x, y + 10, 2); } } } catch (e) {}
    return r;
  }; }
{ const _hh = hurtHero; hurtHero = function (t, dmg) {
    const r = _hh.apply(this, arguments);
    try { if (dmg > 0 && t && t.rx != null && typeof pfxSparks === 'function') { const x = t.rx + 16, y = t.ry + 14; pfxSparks(x, y, 5, Math.random() < 0.5 ? '#ffe0a0' : '#ff7020'); pfxPuff(x, y + 10, 2); } } catch (e) {}
    return r;
  }; }
{ const _dc = digCell; digCell = function (x, y, byHero) {
    const t0 = tile(x, y), snap = t0 ? { t: t0.t, mp: t0.mp, np: t0.np, mana: t0.mana, nut: t0.nut } : null, r = _dc.apply(this, arguments);
    try { if (snap && snap.t !== 'path' && isPath(x, y) && typeof crumbleAt === 'function') crumbleAt(x, y, snap); } catch (e) {}
    return r;
  }; }
// メニューに「暗闇演出」の切り替え（省エネ中は自動で描かない）
setTimeout(() => { try {
  const mp = document.getElementById('menuPanel'); if (!mp || document.getElementById('darkBtn')) return;
  const b = document.createElement('button'); b.id = 'darkBtn'; b.title = '暗闇・松明の光・ひび割れや苔・火花や土煙（OFFで軽くなる）';
  b.addEventListener('click', () => setDark(!DARK.on));
  const vb = document.getElementById('volBox'); mp.insertBefore(b, vb || null); setDark(DARK.on);
} catch (e) {} }, 0);

// キャラの動き：ダメージ（ヒットストップ・フラッシュ・ノックバック）と捕食（モグモグ）のきっかけ。描画は f12_anim.js
function animHurt(o, src, dmg) {
  if (!o || !(dmg > 0)) return;
  let dx = 0;
  if (src && src.x != null) dx = Math.sign(o.x - src.x) || Math.sign((o.rx ?? 0) - (src.rx ?? 0));
  if (!dx) dx = o.faceR ? -1 : 1;                          // 向いている方の反対へのけぞる
  o.hitStop = 0.08;                                        // 一瞬止まる
  o.hurtT = 0.32; o.hurtMax = 0.32; o.kbDir = dx;          // 白→赤のフラッシュとノックバック
}
{ const _hm = hurtMonster; hurtMonster = function (m, dmg, attacker) { const hp0 = m && m.hp; const r = _hm.apply(this, arguments); try { if (m && m.hp < hp0) animHurt(m, attacker || G.statusSrc, hp0 - m.hp); } catch (e) {} return r; }; }
{ const _hh = hurtHero; hurtHero = function (t, dmg) { const hp0 = t && t.hp; const r = _hh.apply(this, arguments); try { if (t && t.hp < hp0) animHurt(t, G.statusSrc, hp0 - t.hp); } catch (e) {} return r; }; }
{ const _ea = eat; eat = function (m) { const r = _ea.apply(this, arguments); try { m.munchT = 1.1; m.munchFx = 0; } catch (e) {} return r; }; }

// 間引き・倒れた勇者：魔分／養分が周りの土へ流れ込む様子（光の玉が弧を描いて土へ沈む）
function supplyFlowWrap(fn, getPos) {
  return function (...a) {
    const p = getPos(...a); if (!p || !FXS.on) return fn.apply(this, a);
    const cells = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const x = p.x + dx, y = p.y + dy; if (inB(x, y)) { const t = tile(x, y); cells.push({ x, y, t, np: t.np || 0, mp: t.mp || 0 }); } }
    const r = fn.apply(this, a);
    try { const src = { x: p.x, y: p.y, rx: p.rx ?? p.x * CS, ry: p.ry ?? p.y * CS, kind: 'moss' }; let n = 0;
      for (const c of cells) { if (n > 16) break; if ((c.t.mp || 0) > c.mp) { suckFx(c, src, true, false); n++; } else if ((c.t.np || 0) > c.np) { suckFx(c, src, false, false); n++; } } } catch (e) {}
    return r;
  };
}
if (typeof cullMonster === 'function') cullMonster = supplyFlowWrap(cullMonster, m => m);
if (typeof heroDeathMana === 'function') heroDeathMana = supplyFlowWrap(heroDeathMana, h => h);

// =====================================================================
//  オーバーレイ画面（タイトル・強化・カード・リザルト・図鑑）
// =====================================================================
const overlay = $('overlay');
let dexOpen = false, dexSel = null;
function hideOverlay() { if (!dexOpen) { overlay.classList.remove('show'); document.body.classList.remove('ovOn'); } }
function showOverlay() {
  let html = '';
  if (dexOpen) html = dexHTML();
  else if (G.phase === 'title') { overlay.classList.remove('show'); document.body.classList.remove('ovOn'); titleShow(); return; }
  else if (G.phase === 'upgrade') html = upgradeHTML();
  else if (G.phase === 'cards') html = cardsHTML();
  else if (G.phase === 'result') html = resultHTML();
  else if (G.phase === 'ending') html = endingHTML();
  else if (G.phase === 'uraCards') html = uraCardsHTML();
  else if (G.phase === 'uraResult') html = uraNewsHTML();
  else if (G.phase === 'eventResult') html = G.evResult && G.evResult.uev ? uevResultHTML() : eventResultHTML();
  else { overlay.classList.remove('show'); document.body.classList.remove('ovOn'); return; }
  titleHide(); pipHide();                              // リザルト・図鑑などを開いたらワイプは閉じる
  document.body.classList.add('ovOn');                 // 全画面の画面中はHUDを隠す
  overlay.innerHTML = html;
  overlay.classList.toggle('dexmode', dexOpen);
  overlay.classList.add('show');
  paintIcons(overlay);
}
let titleDiff = loadJSON('dungeonEcoDiff_v1', 'normal');
if (!DIFFICULTIES[titleDiff]) titleDiff = 'normal';
const interestHTML = () => G.lastInterest ? `<div class="interest">節約ボーナス：<b>+${G.lastInterest}</b>（残った掘パワーの20%・上限${SAVE_INTEREST_MAX}）</div>` : '<div class="interest none">節約ボーナス：+0（掘パワーを残すと次のステージで20%増える）</div>';
function upgradeHTML() {
  if (typeof powUpgradeHTML === 'function') return powUpgradeHTML();
  const ch = chapterOf(G.stageIdx), nch = chapterOf(G.stageIdx + 1);
  const evoRow = g => {
    const E = EVO[g], lv = G.levels[g], max = lv >= 9, cost = max ? 0 : EVO_COST[lv];
    const cur = E.tree[lv], nxt = max ? null : E.tree[lv + 1];
    return `<div class="evo ${G.lastEvo === g ? 'flash' : ''}">
      <div class="eg"><b>${E.name}</b><span>Lv${lv + 1} / 10${max ? '（最大）' : ''}</span><small>${E.from}から誕生</small></div>
      <div class="ec">${iconHTML('chr:' + cur, 44)}<div>${MONSTERS[cur].name}</div></div>
      <div class="ea">${max ? '★' : '▶'}</div>
      <div class="ec">${nxt ? iconHTML('chr:' + nxt, 44) + `<div class="nn">${MONSTERS[nxt].name}</div>` : '<div class="nn">これ以上の進化はない</div>'}</div>
      <div class="es">${nxt ? E.skills[lv + 1] : E.skills[lv]}</div>
      <button data-act="buy:${g}" ${max || G.points < cost ? 'disabled' : ''}>${max ? 'MAX' : `進化 ${cost}BP`}</button>
    </div>`;
  };
  const row = (id, name, effect) => {
    const lv = upgradeLevel(id), max = lv >= 2, cost = max ? '-' : UPG_COST[lv];
    return `<tr><td>${name}</td><td>Lv${lv + 1}</td><td>${effect(lv)}</td>
      <td><button data-act="buy:${id}" ${max || G.points < cost ? 'disabled' : ''}>${max ? 'MAX' : `強化 ${cost}BP`}</button></td></tr>`;
  };
  const bonus = Math.round(PICK_BONUS[G.pickLv] * DIFF().refill);
  return `${newsStripHTML()}<h2>${STAGES[G.stageIdx].boss ? 'BOSS' : 'STAGE'} ${G.stageIdx + 1} CLEAR!　破壊神の種族進化</h2>${interestHTML()}
    <p class="center">魔界ポイント：<b class="big">${G.points}</b> BP　<span class="small">進化させると、新しく掘った土や繁殖・捕食で生まれる個体から上位種になります（今いる魔物はそのまま）</span></p>
    <div class="evos">${Object.keys(EVO).filter(g => !EVO[g].fixed).map(evoRow).join('')}</div>
    <table>
      ${row('pick', 'ツルハシ強化', lv => lv >= 2 ? `次ステージ開始時 +${PICK_BONUS[lv]}` : `補充 +${PICK_BONUS[lv]} → +${PICK_BONUS[lv + 1]}`)}
    </table>
    ${G.veterans.length ? `<p class="warn center">⚠ 生還した勇者 ${G.veterans.length}人が、レベルアップして戻ってきます。</p>` : ''}
    ${nch !== ch ? `<p class="center chapter">次は <b>${CHAPTERS[nch].name}</b>。新しい地形のダンジョンへ引っ越します（種族の進化は引き継ぎ・オートセーブ）。</p>${CHAPTERS[nch].twist && typeof twistHTML === 'function' ? twistHTML(CHAPTERS[nch].twist) : ''}` : ''}
    <div class="menu"><button data-act="next">${nch !== ch ? `${CHAPTERS[nch].name.split(' ')[0]}へ進む` : `次のステージへ（掘パワー +${bonus}）`}</button></div>`;
}
function endingHTML() {
  return `<div class="ending">
    <h2>～ ENDING ～</h2>
    <div class="logo">${iconHTML('maou', 72)}${iconHTML('chr:' + evoSpecies('lizard'), 56)}${iconHTML('chr:' + evoSpecies('mana'), 56)}${iconHTML('chr:' + evoSpecies('aqua'), 56)}${iconHTML('chr:' + evoSpecies('bug'), 56)}${iconHTML('chr:' + evoSpecies('moss'), 56)}</div>
    <p>伝説のゆうしゃたちは、ついに地上へ逃げ帰った。</p>
    <p>コケが育ち、ムシが増え、トカゲが走り回るこのダンジョンは、いまや魔界いちばんの生態系となった。</p>
    <p>魔王「破壊神よ……おぬしのツルハシのおかげで、ワシは今日も玉座でふんぞり返っていられる。礼を言うぞ。」</p>
    <p>魔王「……ところで、次はもっと深く掘ってもよいのじゃぞ？」</p>
    ${ED().e5 ? '<p class="e5title">🏆 天界の最高神セラフィムを退け、終焉の生態系を制覇した！<br>称号「生態系の創造主」を獲得！（実績に記録されました）</p>' : ''}
    <p class="small">〜 ${ED().name}「${ED().title}」 THE END 〜　（難易度：${DIFFICULTIES[G.diff].name}）</p>
    ${EDITIONS[EDITION + 1] ? `<p class="center chapter">🔓 <b>${EDITIONS[EDITION + 1].name}「${EDITIONS[EDITION + 1].title}」</b>が解放された！ タイトルのストーリーから遊べます。</p>` : '<p class="center chapter">🏆 全4編クリア！ 真の破壊神の称号を得た！</p>'}
    <div class="menu"><button data-act="result">総合リザルトへ</button></div>
  </div>`;
}
function cardsHTML() {
  const b = G.lastDepthBonus;
  return `${newsStripHTML()}<h2>WAVE ${G.wave} 突破！　魔界カードを1枚選んでください</h2>${interestHTML()}
    ${b ? `<p class="center">魔王の深さ <b>${b.depth}段目</b> ボーナス：掘パワー <b>+${b.power}</b>・スコア <b>+${b.score}</b>（深く置くほど増える）</p>` : ''}
    <div class="cards">${G.cardChoices.map((c, i) => `<div class="card r-${c.r}" data-act="card:${i}" style="animation-delay:${i * 0.12}s">
      ${c.r === 'SSS' ? '<div class="sparks">' + '<i></i>'.repeat(14) + '</div>' : ''}
      <div class="rbadge">${c.r}</div><div class="cno">No.${String(c.no).padStart(3, '0')}・${CARD_CATS[c.cat]}</div>
      <div class="cicon">${CARD_ICON[c.cat]}</div><div class="ct">${c.title}</div><div class="ctext">${c.text}</div>
      <div class="rname">${RARITY[c.r].name}</div></div>`).join('')}</div>
    <div class="rates">排出率　C 40%　R 30%　S 18%　SS 9%　SSS 3%（全${CARDS.length}種）</div>
    ${G.veterans.length ? `<p class="warn center">⚠ 生還した勇者 ${G.veterans.length}人が、次のウェーブで強くなって戻ってきます。</p>` : ''}
    <p class="center small">選ぶと準備フェーズに移ります。魔王を設置し直すと次のウェーブが始まります（勇者はウェーブごとに人数・HP・攻撃力が上がります）。</p>`;
}
// 新聞：ステージ（ウェーブ）ごとのスクープを確定し、いちばん派手なものを最終号用に残す
function newsSnap() { return { img: scoopDataURL(), scoop: G.news && G.news.scoop, prio: (G.news && G.news.best) || 0 }; }
function newsCommitStage() {
  const key = G.mode + ':' + G.stageIdx + ':' + G.wave;
  if (G.newsStripKey === key) return G.newsStrip;
  const sn = newsSnap();
  if (sn.scoop && (!G.newsTop || sn.prio >= G.newsTop.prio)) G.newsTop = sn;
  G.newsStrip = sn; G.newsStripKey = key;
  if (G.news) { G.news.best = 0; G.news.scoop = null; G.news.hasShot = false; G.news.img = null; }
  return sn;
}
function newsFinal() { const sn = newsSnap(); return sn.scoop && (!G.newsTop || sn.prio >= G.newsTop.prio) ? sn : (G.newsTop || sn); }
function newsStripHTML() {
  const sn = newsCommitStage(); if (!sn || !sn.scoop) return '';
  return `<div class="nstrip">${sn.img ? `<img src="${sn.img}" alt="">` : ''}<div><b>魔界新聞 号外</b><span>${sn.scoop.label}</span><small>撃退${G.stats.killed}人・異常種${G.stats.variants || 0}体（${sn.scoop.t}秒）</small></div></div>`;
}
function resultHTML() {
  const r = G.result, s = G.stats;
  const head = G.mode === 'story' ? (r.cleared ? 'GAME CLEAR!' : 'GAME OVER') : G.hunt ? '突然変異ハント 終了' : 'エンドレス 終了';
  const rows = G.mode === 'story'
    ? `<tr><td>難易度</td><td>${DIFFICULTIES[G.diff].name}</td><td>${r.diffMult > 1 ? `スコア ×${r.diffMult}` : '-'}</td></tr>
       <tr><td>撃退した勇者</td><td>${s.killed} 人</td><td>×100</td></tr>
       <tr><td>誕生させた魔物（生態系の豊かさ）</td><td>${s.born} 体</td><td>×3（最大1500体）</td></tr>
       <tr><td>残った掘パワー</td><td>${G.power}</td><td>×5</td></tr>
       <tr><td>クリアタイム</td><td>${Math.round(G.totalTime)} 秒</td><td>${r.cleared ? `ボーナス ${r.timeBonus}` : '-'}</td></tr>
       <tr><td>到達ステージ</td><td>${G.stageIdx + 1} / ${STAGES.length}（${CHAPTERS[chapterOf(G.stageIdx)].name.split(' ')[0]}）</td><td>${r.cleared ? '全クリア +6000' : `+${G.stageIdx * 500}`}</td></tr>
       <tr><td>生還させてしまった勇者</td><td>${s.escaped} 人</td><td>×-200</td></tr>`
    : G.hunt ? `<tr><td>耐え抜いたウェーブ</td><td>${r.waves}</td><td>×600</td></tr>
       <tr><td>発見した異常種</td><td>${r.variants} 体</td><td>×${HUNT_SCORE}</td></tr>
       <tr><td>撃退した勇者</td><td>${s.killed} 人</td><td>×100</td></tr>
       <tr><td>魔王の深さボーナス（合計）</td><td>${s.depthScore || 0}</td><td>深く置くほど増える</td></tr>
       <tr><td>誕生させた魔物</td><td>${s.born} 体</td><td>×3（最大1000体）</td></tr>
       <tr><td>生還させてしまった勇者</td><td>${s.escaped} 人</td><td>×-100</td></tr>
       <tr><td>ハント最高スコア</td><td>${r.best}</td><td>${r.newRecord ? '<b class="warn">NEW RECORD!</b>' : ''}</td></tr>`
    : `<tr><td>耐え抜いたウェーブ</td><td>${r.waves}</td><td>×600 ${r.newRecord ? '<b class="warn">NEW RECORD!</b>' : `（最高 ${r.best}）`}</td></tr>
       <tr><td>撃退した勇者</td><td>${s.killed} 人</td><td>×100</td></tr>
       <tr><td>魔王の深さボーナス（合計）</td><td>${s.depthScore || 0}</td><td>深く置くほど増える</td></tr>
       <tr><td>誕生させた魔物</td><td>${s.born} 体</td><td>×3（最大1000体）</td></tr>
       <tr><td>生還させてしまった勇者</td><td>${s.escaped} 人</td><td>×-100</td></tr>`;
  // ----- 週刊魔界新聞（号外）：スクープ写真・見出し・記事（スコア表） -----
  const nw = newsFinal(), hd = newsHeadline(r), s2 = G.stats;
  if (!G.newsIssue) { const n = (loadJSON('dungeonEcoIssue_v1', 0) | 0) + 1; saveJSON('dungeonEcoIssue_v1', n); G.newsIssue = n; }
  const when = G.mode === 'story' ? `${CHAPTERS[chapterOf(G.stageIdx)].name.split(' ')[0]}・STAGE ${G.stageIdx + 1}` : `${G.hunt ? '突然変異ハント' : 'エンドレス'} WAVE ${G.wave}`;
  return `<div class="news">
    <div class="nmast"><div class="nside">第${G.newsIssue}号<br>魔界暦 ${Math.round(G.totalTime)}刻</div><div class="ntitle">週刊 魔界新聞</div><div class="nside red">号 外<br><small>${head}</small></div></div>
    <div class="nheadline"><h2>${hd.title}</h2><div class="nsub">${hd.sub}</div></div>
    <div class="ncols">
      <figure class="nphoto">${nw.img ? `<img src="${nw.img}" alt="本日のスクープ写真">` : `<div class="nnophoto">${iconHTML('maou', 64)}<span>（写真なし）</span></div>`}
        <figcaption>▲本日のスクープ：${nw.scoop ? `${nw.scoop.label}（${G.mode === 'story' ? `STAGE ${nw.scoop.stage}` : `WAVE ${nw.scoop.wave}`}・${nw.scoop.t}秒）` : '魔王様の近影'}</figcaption></figure>
      <div class="nbody">
        <div class="nkpi"><span>撃退<b>${s2.killed}</b>人</span><span>異常種<b>${s2.variants || 0}</b>体</span><span>誕生<b>${s2.born}</b>体</span><span>生還<b>${s2.escaped}</b>人</span></div>
        <p class="nlead">【${when}】${hd.sub}。現地のダンジョンからは以下の戦果が報告されている。</p>
        <table>${rows}</table>
        <div class="nscore">合計スコア <b>${r.score}</b>　<span class="nrank">${r.rank.r}ランク：${r.rank.title}</span></div>
      </div>
    </div>
    <div class="comment ncomment">${iconHTML('maou', 40)}<div>魔王「${r.rank.comment}」</div></div>
    <div class="menu"><button data-act="title">タイトルに戻る（もう一度遊ぶ）</button></div>
  </div>`;
}
const speedLabel = v => v <= 0.3 ? 'とても速い' : v <= 0.5 ? '普通' : v <= 0.8 ? '遅い' : 'とても遅い';
// ----- 進化ツリー式の図鑑：系統ごとに10段階を横に並べ、各段の下に異常種（蒼・紅・金）の派生 -----
let dexTab = 'tree';
// 図鑑：一度でも出現した・使った魔物／勇者だけ表示（運営者モードは全表示）
const dexShow = id => dex.has(id) || (typeof shopOp === 'function' && shopOp());
const WX_HINT = { moss: '日照りの日は進化が1.3倍速', bug: '日照りの日はサナギの羽化が早い', lizard: '日照りの日は進化が1.3倍速・マグマの地熱でも進化', mana: '赤い月の夜は魔法陣の吸収が加速（悪魔召喚でも出現）', turtle: '恵みの雨の日は産卵・繁殖が1.3倍', aqua: '恵みの雨の日は繁殖が1.3倍' };
const VAR_HINT = { aqua: '魔水の中で誕生・進化（恵みの雨の日は水が増える）', fury: '5体以上の過密、または飢えた魔物が食べた直後に進化', gold: '濃度900以上の土を掘って誕生（赤い月の夜は2.5倍）',
                   abyss: '第二編で進化・濃い土から誕生（封印・謎の卵からも）', holy: '第三編で進化・濃い土から誕生（封印・謎の卵からも）' };
// 図鑑：はじめて登場した編のバッジ
const edBadge = id => dexEd[id] !== undefined && EDITIONS[dexEd[id]] ? `<span class="edb e${dexEd[id]}" title="初登場：${EDITIONS[dexEd[id]].name}">${('一二三四五'[dexEd[id]] || '')}</span>` : '';
function dexHint(id) {
  const S = MONSTERS[id], dd = DEX.find(e => e.id === id);
  if (!S || !S.group || !EVO[S.group]) return `<p>発見のヒント：${dd ? dd.cond : '？'}</p>`;
  const lv = EVO[S.group].tree.indexOf(id);
  return `<p><b>発見のヒント</b>：${EVO[S.group].name}を種族Lv${lv + 1}まで進化させる（${dd ? dd.cond : ''}）</p><p>環境：${WX_HINT[S.group] || '天候の影響は小さい'}</p>`;
}
// 系統ごとのテーマカラー（見出しのアクセントバー・カードの光彩）
const DEX_GCOL = { moss: '#4ad060', bug: '#e0a030', lizard: '#ff4848', mana: '#b060ff', aqua: '#3a9cff', turtle: '#30c8b0', element: '#70e0ff', skel: '#d8d8d0', dragon: '#ff8a20', lilith: '#ff60c0' };
// 名前の長さで文字サイズを段階的に小さくする（最大2行・中央揃えでカード内に収める）
const dexNameCls = n => n.length > 12 ? 'n4' : n.length > 9 ? 'n3' : n.length > 6 ? 'n2' : '';
function dexCard(id, lv, g) {
  const seen = dex.has(id), on = dexShow(id), vs = variantStore[id] || {}, S = MONSTERS[id] || {}, nm = on ?   /* 図鑑はすべて見られる（未発見は「未発見」の印だけ） */ (MONSTERS[id] ? MONSTERS[id].name : dexName(id)) : '？？？';
  const vrow = on ? Object.keys(VARIANT).filter(v => !VARIANT[v].special).map(v => vs[v] ? `<i class="vf v-${v}" title="${VARIANT[v].upper ? upperName(id, v) + '・' : ''}${VARIANT[v].name} ${vs[v]}体">${iconHTML(`var:${id}|${v}`, 14)}</i>`
    : `<i class="vq" title="${VARIANT[v].name}：${VAR_HINT[v]}"></i>`).join('') : '';
  const legend = (S.lvl || 0) >= 7, anyVar = on && Object.keys(vs).some(v => vs[v] && !VARIANT[v].special);
  const sdots = on ? SPECIAL_KEYS.filter(k => vs[k]).map(k => `<i class="sd sd-${k}" title="${SPECIAL[k].name}"></i>`).join('') : '';
  return `<button class="dcard ${on ? 'on' : 'off'} ${legend ? 'legend' : ''} ${anyVar ? 'var' : ''} ${S.forbidden ? 'forbid' : ''}" data-dexid="${id}" style="--gc:${DEX_GCOL[g] || '#aaa'}">${sdots ? `<span class="sdots">${sdots}</span>` : ''}
      <span class="dpic">${iconHTML((on ? 'chr:' : 'sil:') + id, 36)}${seen ? '' : '<i class="dnew">未発見</i>'}</span>
      <span class="dname ${dexNameCls(nm)}">${nm}</span>
      <span class="dvar">${S.forbidden || S.nm || S.apex !== undefined ? '' : vrow}</span>${on ? edBadge(id) : ''}</button>`;
}
// 亜種（体型）：系統ごとに3体型×第1〜第4形態
function dexSubHTML() {
  const head = `<div class="dm-corner">亜種＼形態</div>` + ['第1形態', '第2形態', '第3形態', '第4形態'].map((t, i) => `<div class="dm-lv ${i >= 3 ? 'lg' : ''}">${t}</div>`).join('');
  const rows = Object.keys(SUB_LINES).map(g => SUB_LINES[g].map(ids => {
    const S = MONSTERS[ids[0]], found = ids.filter(id => dex.has(id)).length, ic = 'chr:' + ids[0];
    return `<div class="dm-g" style="--gc:${DEX_GCOL[g] || '#aaa'}"><span class="gic">${iconHTML(ic, 22)}</span><b>${EVO[g].name}</b><small>${SUB.types[S.sub.type].name} ${found}/4</small><i class="gbar"><i style="width:${found * 25}%"></i></i></div>` + ids.map((id, i) => dexCard(id, i, g)).join('');
  }).join('')).join('');
  return `<div class="dexmat-wrap"><div class="dexmat subm">${head}${rows}</div></div>
  <div class="tlegend">亜種：各系統のLv1が生まれる時、まれに（${Math.round(SUB.rate * 100)}%）体型の違う亜種になる。生まれて${SUB.growT}秒ごと（おなかが満ちている時）に次の形態へ育つ／つつき進化。第4形態は通常種のLv8くらいの強さ</div>`;
}
function dexApexHTML() {
  const head = `<div class="dm-corner">段階＼系統</div>` + APEX_GROUPS.map(g => `<div class="dm-lv">${EVO[g].name.replace('系', '')}</div>`).join('') + '<div></div>';
  const rows = APEX_TIERS.map((T, ti) => { const ids = APEX_GROUPS.map(g => APEX_BY[g][ti]), f = ids.filter(id => dex.has(id)).length;
    return `<div class="dm-g nm" style="--gc:${T.col}" title="Lv10の系統が${T.need}種類以上"><span class="gic">${iconHTML('chr:' + ids[0], 22)}</span><b>${T.name}</b><small>${f}/${ids.length}</small><i class="gbar"><i style="width:${f / ids.length * 100}%"></i></i></div>`
      + ids.map(id => dexCard(id, 0, MONSTERS[id].group)).join('') + '<div class="dm-blank"></div>'; }).join('');
  return `<div class="dexmat-wrap"><div class="dexmat">${head}${rows}</div></div>
  <div class="tlegend">強化でLv10に達した系統の数で解禁：${APEX_TIERS.map(T => `<b style="color:${T.col}">${T.name}</b>＝${T.need}種類以上（Lv10の${T.mul}倍・${T.aura}・合成${T.cost.toLocaleString()}）`).join('／')}。強化画面の「合成」で生み出し、次のステージの開始時に魔王のそばに現れる（1ステージ1体）</div>`;
}
function dexNmHTML() {
  const NMG_NAME = { moss: 'コケ', bug: 'ムシ', lizard: 'リザード', turtle: 'カメ', aqua: '水棲', dragon: 'ドラゴン', lilith: 'リリス', mana: 'デーモン' };
  const head = `<div class="dm-corner">種＼系統</div>` + NM_GROUPS.map(g => `<div class="dm-lv">${NMG_NAME[g]}</div>`).join('') + '<div></div>'.repeat(2);
  const rows = ''
    + Object.keys(NM_CATS).map(cat => { const C = NM_CATS[cat], ids = NM_GROUPS.map(g => NM_BY[cat][g]).filter(Boolean), f = ids.filter(id => dex.has(id)).length;   // 新種：希少・終末・古代・未来・宇宙・次元
        return `<div class="dm-g nm" style="--gc:${C.col}" title="${C.cond}"><span class="gic">${iconHTML('chr:' + ids[0], 22)}</span><b>${C.name}</b><small>${f}/${ids.length}</small><i class="gbar"><i style="width:${f / ids.length * 100}%"></i></i></div>`
          + ids.map(id => dexCard(id, 0, MONSTERS[id].group)).join('') + '<div class="dm-blank"></div>'.repeat(Math.max(0, 10 - ids.length)); }).join('');
  return `<div class="dexmat-wrap"><div class="dexmat">${head}${rows}</div></div>
  <div class="tlegend">新種：系統のLv5の姿をもとにした特別な個体。進化はしない。繁殖・分裂で生まれる子は通常種。${Object.keys(NM_CATS).map(c => `<b style="color:${NM_CATS[c].col}">${NM_CATS[c].name}</b>＝${NM_CATS[c].cond}`).join('／')}</div>`;
}
function dexTreeHTML() {
  const groups = Object.keys(EVO);
  const head = `<div class="dm-corner">系統＼Lv</div>` + Array.from({ length: 10 }, (_, i) => `<div class="dm-lv ${i >= 6 ? 'lg' : ''}">Lv.${i + 1}</div>`).join('');
  const rows = groups.map(g => {
    const E = EVO[g], found = E.tree.filter(id => dex.has(id)).length, ic = 'chr:' + E.tree[0];
    return `<div class="dm-g" style="--gc:${DEX_GCOL[g] || '#aaa'}" title="${WX_HINT[g] || ''}"><span class="gic">${iconHTML(ic, 22)}</span><b>${E.name}</b><small>${found}/${E.tree.length}</small><i class="gbar"><i style="width:${Math.round(found / E.tree.length * 100)}%"></i></i></div>` + E.tree.map((id, i) => dexCard(id, i, g)).join('') + '<div class="dm-blank"></div>'.repeat(Math.max(0, 10 - E.tree.length));
  }).join('');
  const sideIds = ['manamoss', 'mizugoke', 'tadpole', 'elemental', 'oosansho', 'ankou', 'hydra', 'cloud'];
  const sideFound = sideIds.filter(id => dex.has(id)).length, fusFound = FUSION_RECIPES.filter(r => dex.has(r.id)).length;
  const extra = `<div class="dm-g side" style="--gc:#80d0ff" title="系統の進化ツリーとは別に、条件を満たすと生まれる亜種"><span class="gic">${iconHTML('chr:cloud', 22)}</span><b>亜種</b><small>${sideFound}/${sideIds.length}</small><i class="gbar"><i style="width:${sideFound / sideIds.length * 100}%"></i></i></div>`
    + sideIds.map(id => dexCard(id, 0, MONSTERS[id].group)).join('') + '<div class="dm-blank"></div>'.repeat(Math.max(0, 10 - sideIds.length))
    + `<div class="dm-g forbid" style="--gc:#ff60ff" title="特殊種どうしの禁断合体で誕生"><span class="gic">${iconHTML('chr:apocalypse2', 22)}</span><b>禁断合体</b><small>${fusFound}/${FUSION_RECIPES.length}</small><i class="gbar"><i style="width:${fusFound / FUSION_RECIPES.length * 100}%"></i></i></div>`
    + FUSION_RECIPES.map(r => dexCard(r.id, 0, MONSTERS[r.id].group)).join('') + '<div class="dm-blank"></div>'.repeat(10 - FUSION_RECIPES.length);
  return `<div class="dexmat-wrap"><div class="dexmat">${head}${rows}${extra}</div></div>
  <div class="tlegend">異常種の派生：<span class="v-aqua">蒼＝${VAR_HINT.aqua}</span>／<span class="v-fury">紅＝${VAR_HINT.fury}</span>／<span class="v-gold">金＝${VAR_HINT.gold}</span>／<span class="v-abyss">深＝${VAR_HINT.abyss}</span>／<span class="v-holy">神＝${VAR_HINT.holy}</span>　<span class="edb e0">一</span><span class="edb e1">二</span><span class="edb e2">三</span><span class="edb e3">四</span>＝はじめて登場した編</div>`;
}
function dexDetailHTML() {
  const d = DEX.find(e => e.id === dexSel);
  if (!d) return `<div class="dpv empty">${iconHTML('maou', 64)}</div><div class="dtx"><h3>図鑑の見かた</h3><p>カードをタップすると、ここに詳しい情報が出ます。図鑑に載るのは、一度でも出現した・使ったことのある魔物と勇者だけです。まだ出会っていないものは影絵と「？？？」で、長押しすると見つけ方のヒントが出ます。</p><p>表は系統ごとにLv.1〜Lv.10が縦にそろっています。表全体を縦横にスクロールできます。</p></div>`;
  const pv = d.kind === 'monster' && PV.variant ? PV.variant : null;   // 図鑑はすべて見られる：未発見の変異も選べる   // 派生・変異個体を選択中
  if (!dexShow(d.id)) return `<div class="dpv off">${iconHTML('sil:' + d.id, 96)}<i class="dlock">🔒</i></div><div class="dtx"><h3>？？？？</h3>${dexHint(d.id)}</div>`;
  const row = (k, v) => `<div class="drow"><span class="dk">${k}</span><span class="dv">${v}</span></div>`;
  let body = '';
  if (d.kind === 'monster') {
    const S = MONSTERS[d.id], vs = variantStore[d.id];
    const spd = S.aquatic ? `水中 ${speedLabel(S.moveWater)}／陸 ${speedLabel(S.moveLand)}` : speedLabel(S.moveInt);
    if (S.lvl) body += row('系統', `${EVO[S.group].name} <b>Lv${S.lvl}</b>${S.side ? `（${S.forbidden ? '禁断合体' : S.nm ? NM_CATS[S.nm].name : S.apex !== undefined ? APEX_TIERS[S.apex].name : '亜種'}）` : ''}${S.lvl >= 7 ? '　<span class="lg">★ レジェンド</span>' : ''}`);
    if (S.lvl && !S.side) body += row('特技', EVO[S.group].skills[S.lvl - 1]);
    if (S.side && SIDE_SKILL[d.id]) body += row('特技', SIDE_SKILL[d.id]);
    if (pv) body += row('変異', `<b style="color:${SPECIAL[pv].col}">${SPECIAL[pv].name}</b>　${SPECIAL[pv].text}`);
    body += row('能力', pv ? `HP <b>${Math.round(S.hp * SPECIAL[pv].hp)}</b>（×${SPECIAL[pv].hp}）　攻撃力 <b>${Math.round(S.atk * SPECIAL[pv].atk)}</b>（×${SPECIAL[pv].atk}）　速度 <b>×${SPECIAL[pv].spd}</b>` : `HP <b>${S.hp}</b>　攻撃力 <b>${S.atk}</b>　移動 <b>${spd}</b>${S.range ? `　射程 <b>${S.range}マス${S.areaAtk ? '（範囲）' : ''}</b>` : ''}`);
    body += row('誕生条件', d.cond);
    if (!S.forbidden && !S.nm && S.apex === undefined) body += row('異常種', vs && Object.keys(VARIANT).some(v => vs[v] && !VARIANT[v].special) ? Object.keys(VARIANT).filter(v => vs[v] && !VARIANT[v].special).map(v => `${VARIANT[v].upper ? upperName(d.id, v) + '・' : ''}${VARIANT[v].name} ${vs[v]}体`).join('／') : '未発見（魔水・過密や飢餓・濃度900以上の土で生まれることがある）');
  } else if (d.kind === 'hero') {
    const S = HERO_TYPES[d.id];
    body += row('能力', `HP <b>${Math.round(S.hp)}</b>　攻撃力 <b>${Math.round(S.atk)}</b>　移動 <b>${speedLabel(S.moveInt)}</b>`);
    body += row('行動傾向', d.ai) + row('攻略', d.hint) + row('ランク', RANK_TITLES[d.id].join(' → '));
  } else body += row('説明', d.cond);
  const lg = d.kind === 'monster' && (MONSTERS[d.id].lvl || 0) >= 7, fb = d.kind === 'monster' && MONSTERS[d.id].forbidden;
  if (fb) { const r = FUSION_RECIPES.find(o => o.id === d.id); if (r) body = row('合体レシピ', `<b class="recipe">${r.text}</b>`) + row('能力', r.fx) + body; }
  return `<div class="dpv ${lg ? 'legend' : ''} ${fb ? 'forbid' : ''} ${pv ? 'sp-' + pv : ''}">${iconHTML(pv ? `var:${d.id}|${pv}` : 'chr:' + d.id, 96)}</div>
    <div class="dtx"><h3>${pv ? `<span class="vtag v-${pv}">${SPECIAL[pv].name}</span>` : ''}${dexName(d.id)}${edBadge(d.id)}</h3>${dexEd[d.id] !== undefined ? `<p class="edfirst">初登場：${EDITIONS[dexEd[d.id]].name}「${EDITIONS[dexEd[d.id]].title}」</p>` : ''}
      <div class="drows">${body}</div>${dexDescHTML(d, pv)}${d.kind === 'monster' || d.kind === 'hero' ? dexPvHTML() : ''}${d.kind === 'monster' && !fb && !MONSTERS[d.id].nm && MONSTERS[d.id].apex === undefined ? dexDeriveHTML(d.id) : ''}</div>`;
}
// 説明文：ユーモアのある図鑑テキスト（FUNNY）を優先。勇者は元のセリフ／能力メモも小さく添える
function dexDescHTML(d, pv) {
  const f = typeof funnyDex === 'function' ? funnyDex(d.id) : null;
  if (!f) return `<p class="desc">${d.text}</p>`;
  const vf = pv && typeof funnyVariant === 'function' ? `<p class="desc dvar">【${SPECIAL[pv] ? SPECIAL[pv].name : pv}】${funnyVariant(d.id, pv)}</p>` : '';   // 魔物ごとに違う一言
  const sub = d.kind === 'hero' && d.text && d.text !== f ? `<p class="dsub"><b>${/^「/.test(d.text) ? 'セリフ' : '能力メモ'}</b>${d.text}</p>` : '';
  return `<p class="desc">${f}</p>${vf}${sub}`;
}
// 派生・変異個体一覧（長押しの詳細ウィンドウ内）：特殊4種と変異種
function dexDeriveHTML(id) {
  const vs = variantStore[id] || {}, S = MONSTERS[id], tier = evoTier(id);
  const can = k => SPECIAL[k].terminal ? !!S.group : tier >= 0 && tier <= 8;
  const sp = SPECIAL_KEYS.filter(can).map(k => {
    const got = vs[k], K = SPECIAL[k];
    return `<div class="dv-item sp-${k} got ${PV.variant === k ? 'cur' : ''}" data-act="pvvar:${k}">${PV.variant === k ? '<i class="dv-now">▶ 表示中</i>' : ''}<span class="dv-pic">${iconHTML(`var:${id}|${k}`, 40)}</span>
      <div><b>${K.name}${got ? `<small>（${got}体発見）</small>` : '<small>（未発見）</small>'}${K.terminal ? '<em class="term">終着点</em>' : ''}</b>
      <p>HP×${K.hp}／攻撃×${K.atk}／速度×${K.spd}　${K.text}</p>${typeof funnyVariant === 'function' ? `<p class="dvfun">${funnyVariant(id, k)}</p>` : ''}<p class="cnd">条件：${K.cond}</p></div></div>`;
  }).join('');
  const nv = Object.keys(VARIANT).filter(v => !VARIANT[v].special && vs[v]).map(v => `<span class="dv-chip v-${v}">${iconHTML(`var:${id}|${v}`, 22)}${VARIANT[v].name} ${vs[v]}体</span>`).join('');
  const base = `<div class="dv-item sp-norm got ${!PV.variant ? 'cur' : ''}" data-act="pvvar:">${!PV.variant ? '<i class="dv-now">▶ 表示中</i>' : ''}<span class="dv-pic">${iconHTML('chr:' + id, 40)}</span><div><b>通常種<small>（元に戻す）</small></b><p>HP×1／攻撃×1／速度×1　ツルハシでつついて進化させた個体は必ずこの姿</p></div></div>`;
  return `<div class="dderive"><h4>派生・変異個体一覧<small>（タップで上のプレビューと三窓ワイプを切り替え）</small></h4>${base}${sp}${nv ? `<div class="dv-norm"><b>変異種</b>${nv}<small>（変異種は次の段階へ進むと通常種に戻る。ごくまれに退化種）</small></div>` : ''}</div>`;
}
// 図鑑の達成率：基本図鑑（通常種のみ）と総合（特殊変異・禁断合体を含む）
function dexRatesHTML() {
  const base = DEX.filter(d => !d.forbidden && !d.sub && !d.nm && !d.apex), bOk = base.filter(d => dex.has(d.id)).length;
  const nms = DEX.filter(d => d.nm || d.apex), nOk = nms.filter(d => dex.has(d.id)).length;   // 新種（希少〜次元）
  const subs = DEX.filter(d => d.sub), uOk = subs.filter(d => dex.has(d.id)).length;   // 亜種（体型）は総発見数に入れる
  const slots = specialSlots(), sOk = slots.filter(([id, k]) => (variantStore[id] || {})[k]).length;
  const fus = DEX.filter(d => d.forbidden), fOk = fus.filter(d => dex.has(d.id)).length;
  const all = base.length + slots.length + fus.length + subs.length + nms.length, allOk = bOk + sOk + fOk + uOk + nOk;
  return `<div class="dexrates"><span>基本図鑑達成率（通常種のみ）<b>${Math.floor(bOk / base.length * 100)}%</b><small>${bOk}/${base.length}</small></span>
    <span>総発見数（特殊変異・禁断合体・亜種・新種を含む）<b>${allOk} / ${all}</b><small>種</small></span></div>`;
}
function dexHTML() {
  const cells = DEX.map(d => {
    const seen = dex.has(d.id), on = dexShow(d.id), nm = on ? dexName(d.id) : '？？？', legend = (MONSTERS[d.id]?.lvl || 0) >= 7, g = MONSTERS[d.id] ? MONSTERS[d.id].group : 'hero';
    return `<button class="dcard ${on ? 'on' : 'off'} ${legend ? 'legend' : ''} ${on && variantStore[d.id] ? 'var' : ''}" data-dexid="${d.id}" style="--gc:${DEX_GCOL[g] || '#c8b070'}">
      <span class="dpic">${iconHTML((on ? 'chr:' : 'sil:') + d.id, 36)}${seen ? '' : '<i class="dnew">未発見</i>'}</span><span class="dname ${dexNameCls(nm)}">${nm}</span>${on && variantStore[d.id] ? '<span class="vb">変</span>' : ''}${on ? edBadge(d.id) : ''}</button>`;
  }).join('');
  return `<div class="dexbook">
    <div class="dexhead"><h2>魔物・勇者図鑑</h2>${dexRatesHTML()}<button class="dexclose" data-act="closeDex" title="図鑑を閉じる">✕</button>
      <p class="dexguide">👆 カードを<b>長押し</b>で詳細表示／<b>再度長押し</b>で閉じる<span class="opt">（×・外側タップでも閉じます）</span></p></div>
    <div class="dextabs"><button data-act="dextab:tree" class="${dexTab === 'tree' ? 'on' : ''}">進化ツリー<span class="dtl">・異常種</span></button><button data-act="dextab:sub" class="${dexTab === 'sub' ? 'on' : ''}">亜種<span class="dtl">（体型）</span></button><button data-act="dextab:nm" class="${dexTab === 'nm' ? 'on' : ''}">新種</button><button data-act="dextab:apex" class="${dexTab === 'apex' ? 'on' : ''}">完全体〜神</button><button data-act="dextab:list" class="${dexTab === 'list' ? 'on' : ''}">一覧<span class="dtl">（勇者・その他）</span></button></div>
    ${dexTab === 'tree' ? dexTreeHTML() : dexTab === 'sub' ? dexSubHTML() : dexTab === 'nm' ? dexNmHTML() : dexTab === 'apex' ? dexApexHTML() : `<div class="dexmat-wrap"><div class="dexgrid2">${cells}</div></div>`}
    <div class="dexpop" id="dexPop"><div class="dexpop-box">
      <div class="dexpop-head"><span class="dph-t">📖 図鑑くわしく</span><button class="dexpop-x" data-dexclose="1" title="閉じる">✕</button></div>
      <div class="dexpop-body" id="dexPopBody"><div class="dexdetail" id="dexDetail"></div></div>
      <p class="dexpop-guide">もう一度長押し・×・ウィンドウの外をタップで閉じる</p></div></div>
  </div>`;
}
// ----- 図鑑の長押し操作：カードを約0.45秒押し続けると詳細ウィンドウ、表示中はどこでも再度長押しで閉じる -----
const DEX_LP = { ms: 450, move: 10 };
const dexLp = { t: 0, x: 0, y: 0, card: null, fired: false };
const dexPopOpen = () => { const p = document.getElementById('dexPop'); return !!(p && p.classList.contains('show')); };
function dexOpenPop(id) {
  dexSel = id; pvReset();                                   // 通常種・1.0x・三窓表示に戻す
  const p = document.getElementById('dexPop'), el = document.getElementById('dexDetail'); if (!p || !el) return;
  el.innerHTML = dexDetailHTML(); paintIcons(el);
  p.classList.add('show'); const pb = document.getElementById('dexPopBody'); if (pb) pb.scrollTop = 0; Sound.play('popOpen');
  const dd = DEX.find(e => e.id === id); if (dd && (dd.kind === 'monster' || dd.kind === 'hero')) pvStart(id, dd.kind);   // 三窓ワイプ
  overlay.querySelectorAll('.dcard.sel').forEach(c => c.classList.remove('sel'));
  const c = overlay.querySelector(`.dcard[data-dexid="${id}"]`); if (c) c.classList.add('sel');
  Sound.play('card');
}
function dexClosePop() {
  pvStop();                                                  // 三窓ワイプのアニメーションを止める
  const p = document.getElementById('dexPop'); if (p && p.classList.contains('show')) Sound.play('popClose'); if (p) p.classList.remove('show');
  overlay.querySelectorAll('.dcard.sel').forEach(c => c.classList.remove('sel'));
}
// 強化画面：系統カードを長押しで図鑑ポップアップ
const powLp = { t: 0, card: null, fired: false, x: 0, y: 0 };
function powLpCancel() { clearTimeout(powLp.t); powLp.t = 0; if (powLp.card) powLp.card.classList.remove('pressing'); powLp.card = null; }
overlay.addEventListener('pointerdown', e => {
  if (dexOpen || G.phase !== 'upgrade' || (e.button !== undefined && e.button > 0)) return;
  const c = e.target.closest('.pw-card[data-powdex]'); if (!c || e.target.closest('button')) return;
  powLpCancel(); powLp.x = e.clientX; powLp.y = e.clientY; powLp.card = c; c.classList.add('pressing'); Sound.ensure(); Sound.play('charge');
  powLp.t = setTimeout(() => { powLp.fired = true; const id = c.dataset.powdex; powLpCancel(); powOpenDex(id); }, DEX_LP.ms);
});
overlay.addEventListener('pointermove', e => { if (powLp.t && Math.hypot(e.clientX - powLp.x, e.clientY - powLp.y) > DEX_LP.move) powLpCancel(); });
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => overlay.addEventListener(ev, () => { if (powLp.t) powLpCancel(); }));
overlay.addEventListener('scroll', () => { if (powLp.t) powLpCancel(); }, true);
overlay.addEventListener('contextmenu', e => { if (e.target.closest('.pw-card')) e.preventDefault(); });
function dexLpCancel() { clearTimeout(dexLp.t); dexLp.t = 0; if (dexLp.card) dexLp.card.classList.remove('pressing'); dexLp.card = null; overlay.classList.remove('dexpressing'); }
overlay.addEventListener('pointerdown', e => {
  if (!dexOpen) return;
  if (e.button !== undefined && e.button > 0) return;
  dexLp.x = e.clientX; dexLp.y = e.clientY; dexLp.fired = false; dexLpCancel();
  if (dexPopOpen()) {                                       // 表示中：画面のどこでも長押しで閉じる
    if (e.target.closest('[data-dexclose]')) return;
    overlay.classList.add('dexpressing');
    dexLp.t = setTimeout(() => { dexLp.fired = true; dexLp.t = 0; overlay.classList.remove('dexpressing'); dexClosePop(); }, DEX_LP.ms);
    return;
  }
  const c = e.target.closest('.dcard[data-dexid]'); if (!c) return;
  dexLp.card = c; c.classList.add('pressing'); Sound.ensure(); Sound.play('charge');             // 押している間：カードが光って少し大きくなり、リングが満ちていく
  dexLp.t = setTimeout(() => { dexLp.fired = true; dexLp.t = 0; c.classList.remove('pressing'); dexLp.card = null; dexOpenPop(c.dataset.dexid); }, DEX_LP.ms);
});
overlay.addEventListener('pointermove', e => { if (dexLp.t && Math.hypot(e.clientX - dexLp.x, e.clientY - dexLp.y) > DEX_LP.move) dexLpCancel(); });   // スクロール中は長押しにしない
// iOS Safari：スクロールが始まると pointermove が来ないことがあるので、touchmove（passive）でも10px以上の移動で即キャンセル
overlay.addEventListener('touchstart', e => { const t = e.touches && e.touches[0]; if (t) { dexLp.tx = t.clientX; dexLp.ty = t.clientY; } }, { passive: true });
overlay.addEventListener('touchmove', e => { const t = e.touches && e.touches[0]; if (dexLp.t && t && (Math.abs(t.clientY - dexLp.ty) >= DEX_LP.move || Math.abs(t.clientX - dexLp.tx) >= DEX_LP.move)) dexLpCancel(); }, { passive: true });
['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => overlay.addEventListener(ev, () => { if (dexLp.t) dexLpCancel(); }));
overlay.addEventListener('scroll', () => { if (dexLp.t) dexLpCancel(); }, true);
overlay.addEventListener('contextmenu', e => { if (dexOpen && e.target.closest('.dcard, .dexpop')) e.preventDefault(); });
overlay.addEventListener('click', e => {
  if (!dexOpen) return;
  if (dexLp.fired) { dexLp.fired = false; e.stopPropagation(); e.preventDefault(); return; }   // 長押し後の指離しは無視
  if (e.target.closest('[data-dexclose]')) { dexClosePop(); e.stopPropagation(); return; }
  if (dexPopOpen() && !e.target.closest('.dexpop-box')) { dexClosePop(); e.stopPropagation(); }   // ウィンドウの外をタップ
}, true);
overlay.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  Sound.ensure();
  const [act, arg] = el.dataset.act.split(':');
  if (act === 'story') { hideOverlay(); startStory(titleDiff); centerOn(ENTRANCE.x, 8, true); }
  else if (act === 'continue') { hideOverlay(); continueGame(); centerOn(ENTRANCE.x, 8, true); }
  else if (act === 'endless') { hideOverlay(); startEndless(titleDiff); centerOn(ENTRANCE.x, 8, true); }
  else if (act === 'diff') { titleDiff = arg; saveJSON('dungeonEcoDiff_v1', arg); Sound.play('card'); showOverlay(); }
  else if (act === 'result') finish(true);
  else if (act === 'dex') openDex();
  else if (act === 'closeDex') closeDex();
  else if (act === 'dexsel') dexOpenPop(arg);
  else if (act === 'pvzoom') pvZoom(+arg);
  else if (act === 'pvspeed') pvSpeed(+arg);
  else if (act === 'pvvar') pvVariant(arg);
  else if (act === 'dextab') { dexTab = arg; dexSel = null; Sound.play('card'); showOverlay(); }
  else if (act === 'buy') buyUpgrade(arg);
  else if (act === 'pbuy') powBuy(arg);
  else if (act === 'apex') apexBuy(arg);   // 合成（完全体〜神）
  else if (act === 'pdex') powOpenDex(arg);
  else if (act === 'prefund') { if (powSpentTotal() > 0) { G.powConfirm = true; Sound.play('popOpen'); showOverlay(); } }
  else if (act === 'prefundYes') powRefund();
  else if (act === 'prefundNo') { G.powConfirm = false; Sound.play('popClose'); showOverlay(); }
  else if (act === 'next') { nextStage(); centerOn(ENTRANCE.x, 8, true); }
  else if (act === 'card') chooseCard(+arg);
  else if (act === 'title') goTitle();
  else if (act === 'urapick') uraPick(+arg);
  else if (act === 'evretry') { const no = G.evResult.ev.no, ue = G.evResult.uev; hideOverlay(); uraLeave(); if (ue) startUraEvent(no); else startEvent(no); centerOn(ENTRANCE.x, 8, true); }
  else if (act === 'uraretry') { hideOverlay(); if (G.ura && G.ura.glory) startGlory(G.diff, G.ura.glory.order); else startUra(G.diff); centerOn(ENTRANCE.x, 8, true); }
  else if (act === 'gloryReg') { G.gloryForm = true; Sound.play('popOpen'); showOverlay(); setTimeout(() => { const i = document.getElementById('gloryName'); if (i) i.select(); }, 50); }
  else if (act === 'gloryRegOk') gloryRegister();
  else if (act === 'gloryRegNo') { G.gloryForm = false; Sound.play('popClose'); showOverlay(); }
});
function openDex() { if (G.inspect || G.inspectHero || G.circleSel) closeInspect(); dexOpen = true; if (G.phase === 'play') G.paused = true; showOverlay(); }
function closeDex() { pvStop(); dexOpen = false; G.paused = false; showOverlay(); }
function goTitle() {
  closeInspect(); uraLeave();
  Sound.stopBgm();
  dexOpen = false;
  MAP_SEED = newMapSeed();                   // タイトルに戻るたびに新しいダンジョンシード
  newGame('title');
  centerOn(ENTRANCE.x, 8, true);
  showOverlay();
  msg('ようこそ破壊神さま。難易度とモードを選んでください。');
}

// =====================================================================
//  ブロック調査ツールチップ（長押し）
// =====================================================================
const tipEl = $('blockTip');
function gaugeRow(label, pts, col) {
  const lv = lvOfPts(pts), b = ptsBonus(pts);
  return `<div class="br"><span>${label}：<b>${pts.toLocaleString()}</b> / 1,000（Lv${lv}${b ? `・誕生+${b}` : ''}）</span><span class="g"><i style="width:${pts / 10}%;background:${col}"></i></span></div>`;
}
function showBlockTip(c) {
  const t = tile(c.x, c.y), mc = circleAt(c.x, c.y);
  G.tipCell = c;
  const sig = `${c.x},${c.y},${t.t},${t.np | 0},${t.mp | 0},${!!t.wet},${!!t.src},${t.core},${mc ? mc.charge : ''},${pathNeighbors(c.x, c.y).length},${JSON.stringify(G.levels)}`;   // 中身が変わった時だけ作り直す（リアルタイム表示）
  if (tipLast === sig && tipEl.classList.contains('show')) { placeTip(c); return; }
  tipLast = sig;
  if (mc) {
    const pr = summonPrediction(mc), rk = circleRank(mc), nx = nextRank(mc);
    const html = `<div class="bt">魔法陣【${rk ? rk.name : 'ランク外'}】</div>
      <div class="br"><span>魔分：${mc.charge}${nx ? `（次の${nx.name}まで${nx.need - mc.charge}）` : '（最高ランク）'}</span><span class="g"><i style="width:${Math.min(100, mc.charge / 5)}%;background:${rk ? rk.col : '#c040ff'}"></i></span></div>
      <div class="br">${mc.charge >= CIRCLE_GATE ? `勇者が踏むとヘルズゲート発動！（威力×${Math.min(5, mc.charge / 100).toFixed(1)}）` : `周囲${CIRCLE.absorbRange}マスの魔分を吸収中（上限なし）`}</div>
      <div class="pred">${iconHTML('chr:' + pr.main, 28)}<div>召喚予測：<b>${MONSTERS[pr.main].name}</b><br><small>まれに${MONSTERS[pr.rare].name}（${Math.round(CIRCLE.rare * 100)}%）・要${CIRCLE_RANKS[0].need}以上</small></div></div>`;
    tipEl.innerHTML = html; paintIcons(tipEl); tipEl.classList.add('show'); placeTip(c); (tipRefreshing || Sound.play('pikon'));
    return;
  }
  if (t.t === 'path') {   // 卵・サナギ・巣の調査
    const egg = G.eggs.find(e => same(e, c)), pupa = G.monsters.find(m => !m.dead && m.pupa > 0 && same(m, c)), nest = G.nests && G.nests.has(key(c.x, c.y));
    const EN = { liz: 'トカゲの卵', turtle: 'カメの卵', bug: 'ムシの卵', dragon: 'ドラゴンの卵', demon: 'デーモンの卵' };
    let html = '';
    if (egg) {
      const tt = egg.type || 'bug', k = egg.kind || 'bug';
      html += `<div class="bt">${EN[tt]}</div><div class="pred">${iconHTML('chr:' + k, 28)}<div>孵化まであと <b>${Math.max(0, egg.t).toFixed(1)}秒</b><br><small>${MONSTERS[k].name}が生まれる</small></div></div>
        <div class="br"><span>孵化</span><span class="g"><i style="width:${Math.round((1 - egg.t / (egg.max || 5)) * 100)}%;background:#f0e8c0"></i></span></div>
        ${tt !== 'bug' ? '<div class="br warn">勇者に踏まれると潰れてしまう！</div>' : ''}${tt === 'turtle' ? '<div class="br">孵った子ガメは急いで水場へ向かう</div>' : ''}`;
    } else if (pupa) {
      html += `<div class="bt">サナギ（${MONSTERS[pupa.kind].name}）</div><div class="br">羽化まであと <b>${pupa.pupa.toFixed(1)}秒</b></div>
        <div class="br"><span>羽化</span><span class="g"><i style="width:${Math.round((1 - pupa.pupa / (pupa.pupaMax || PUPA_TIME)) * 100)}%;background:#e0c080"></i></span></div>
        <div class="br">動けないが硬い（被ダメージ70%カット）。羽化すると速さ・繁殖力アップ</div>`;
    }
    if (nest) html += `${html ? '' : '<div class="bt">トカゲの巣</div>'}<div class="br">ワラと骨の巣：2×2以上の広場にだけ作られる${html ? '（トカゲの巣の上）' : ''}</div>`;
    const bn = (G.bones || []).find(b => b.x === c.x && b.y === c.y);
    if (bn) html += `<div class="bt">勇者の骨${bn.n > 1 ? `（${bn.n}人分）` : ''}</div><div class="pred">${iconHTML('chr:skel', 28)}<div>ツルハシでつつくと<b>スケルトン</b>が起き上がる（掘パワーは減らない）<br><small>あと${Math.ceil(bn.t)}秒で土に還る</small></div></div>`;
    if (t.circleBlk) html += `<div class="bt">魔法陣ブロック</div><div class="br">ドラゴンブロックの跡。勇者が踏むと魔法陣が刻まれる（悪魔召喚・ヘルズゲートに使える）</div>`;
    if (html) { tipEl.innerHTML = html; paintIcons(tipEl); tipEl.classList.add('show'); placeTip(c); (tipRefreshing || Sound.play('pikon')); return; }
  }
  if (t.t === 'crack' && !t.crackSeen) {   // 隠しブロック：見つかるまではふつうの土のふり
    tipEl.innerHTML = `<div class="bt">ふつうの土</div>${gaugeRow('養分', 0, '#50e050')}${gaugeRow('魔分', 0, '#b060ff')}<div class="br">水気：なし</div>${canDig(c.x, c.y) || pathNeighbors(c.x, c.y).length ? '' : '<div class="br warn">通路に隣接していないので、まだ掘れない</div>'}`;
    tipEl.classList.add('show'); placeTip(c); (tipRefreshing || Sound.play('pikon')); return;
  }
  if (t.t === 'crack' || t.t === 'magma') {
    const html = t.t === 'crack'
      ? `<div class="bt">ひび割れた岩盤</div><div class="br">掘パワー${crackCost()}で砕ける（ツルハシ強化で${CRACK.costPick}）</div><div class="br">中に何かが眠っている気配…（高濃度の魔分・養分・水源のどれか）</div>${pathNeighbors(c.x, c.y).length ? '' : '<div class="br warn">通路に隣接していないので、まだ砕けない</div>'}`
      : `<div class="bt">マグマブロック</div><div class="br">熱すぎて掘れない。周囲${MAGMA.geo}マスの土は「地熱帯」：養分Lv2以上を掘るとトカゲ系（+1段階）が生まれ、トカゲ系がときどき進化する</div><div class="br">魔水が触れると蒸気（霧）が発生し、中の勇者は迷走する</div>`;
    tipEl.innerHTML = html; tipEl.classList.add('show'); placeTip(c); (tipRefreshing || Sound.play('pikon')); return;
  }
  const type = t.t === 'rock' && t.dragon ? 'ドラゴンブロック（掘れない・上下左右を掘り抜くと魔法陣ブロックに）' : t.circleBlk ? '魔法陣ブロック（勇者が踏むと魔法陣が刻まれる）' : (G.bones || []).some(b => b.x === c.x && b.y === c.y) ? '勇者の骨（ツルハシでつつくとスケルトン）' : t.t === 'rock' ? '岩盤（掘れない）' : t.src ? '水源ブロック' : t.wet ? '水気を含んだ土' : t.mana === 3 && t.mana > t.nut ? '魔分ブロック（濃縮）' : t.mana > t.nut ? '魔分の土' : t.nut > 0 ? '養分の土' : '通常の土';
  let html = `<div class="bt">${type}</div>`;
  if (t.t === 'soil') {
    html += gaugeRow('養分', t.np, '#50e050') + gaugeRow('魔分', t.mp, '#b060ff');
    const nearWater = DIRS.some(([dx, dy]) => isWater(c.x + dx, c.y + dy) || isFall(c.x + dx, c.y + dy));
    html += `<div class="br">水気：${t.src ? `残水量 ${SPRING_TOTAL}（未開放）` : t.wet ? (nearWater ? 'あり（魔水に隣接中）' : 'あり（しみ込み済み）') : 'なし'}</div>`;
    if (!canDig(c.x, c.y)) html += '<div class="br warn">通路に隣接していないので、まだ掘れない</div>';
    if (t.core !== undefined) { const pr = summonPrediction({ charge: Math.round(t.mp) }); html += `<div class="br" style="color:#e090ff">1マスだけ残った魔分の土：掘ると魔法陣（魔分${Math.round(t.mp)}）が刻まれる。魔法陣をツルハシで突くと【${pr.rank.name}】「${MONSTERS[pr.main].name}」を召喚（掘っただけではデーモンは出ない）</div>`; }
    else if (t.mp > 0 && t.mana > 0 && t.mp > t.np && !t.src && !t.wet) { const left = DIRS.filter(([dx, dy]) => !isPath(c.x + dx, c.y + dy)).length; html += t.mp >= DEMON_BLK.minMp && t.np <= DEMON_BLK.maxNp ? `<div class="br" style="color:#e090ff">上下左右を掘って1マスだけにすると、掘った時に魔法陣が刻まれる（あと${left}マス）</div>` : `<div class="br" style="color:#a080c0">魔法陣にするには魔分${DEMON_BLK.minMp}以上・養分${DEMON_BLK.maxNp}以下の濃い紫の土が必要（いまは魔分${Math.round(t.mp)}・養分${Math.round(t.np)}）</div>`; }
    if (isIsolatedSoil(c.x, c.y)) html += `<div class="br" style="color:#ffe080">孤立した土（養分ダム）：養分・魔分が逃げず、コケの運ぶ養分でどんどん濃縮される${Math.max(t.np, t.mp) >= VARIANT_CONC ? '。濃度900以上：割ると10%で黄金変異！' : ''}</div>`;
    else if (Math.max(t.np, t.mp) > SEEP_FROM) html += '<div class="br" style="color:#bbb">濃度300を超えた分は、となりの土へ少しずつ染み出している（周りを掘って孤立させると止まる）</div>';
    if (t.totem) html += '<div class="br" style="color:#a0ffa0">何か硬いものが埋まっている…（掘ると古代の呪い石像が目覚める）</div>';
    if (nearMagma(c.x, c.y)) html += '<div class="br" style="color:#ff9060">地熱帯（トカゲ系が生まれやすい）</div>';
    const pr = spawnPrediction(t);
    html += `<div class="pred">${pr.kind ? iconHTML('chr:' + pr.kind, 28) : ''}<div>予測誕生：<b>${pr.kind ? MONSTERS[pr.kind].name : 'なし'}</b><br><small>${pr.note}</small></div></div>`;
  } else html += '<div class="br">ツルハシでは掘れない硬い岩。迷路の壁として使える。</div>';
  tipEl.innerHTML = html; paintIcons(tipEl);
  tipEl.classList.add('show');
  placeTip(c);
  (tipRefreshing || Sound.play('pikon'));
}
function placeTip(c) {
  // ダンジョンを隠さないよう、画面左下（生態系モニターのすぐ上）にコンパクトに固定。1.5秒後に自動で消える
  if (document.body.classList.contains('fsl')) {
    tipEl.style.left = 'calc(6px + env(safe-area-inset-left))'; tipEl.style.top = 'auto';
    tipEl.style.bottom = 'calc(var(--dock-h, 110px) + var(--hud2-h, 0px) + 14px)';
    clearTimeout(tipFadeT);   // 詳細は✕で閉じるまで出しておく（自動では消さない）
    return;
  }
  // マスのすぐ上に置き、画面の端では内側へ寄せる
  const k = 1 / (HUD.q || 1), z = cam.zoom * k, sx = (c.x * CS - cam.x) * z, sy = (c.y * CS - cam.y) * z;   // 画面（CSS）座標で置く
  const w = tipEl.offsetWidth || 240, h = tipEl.offsetHeight || 140;
  let left = sx + CS * z / 2 - w / 2, top = sy - h - 8;
  if (top < 4) top = sy + CS * z + 8;
  tipEl.style.left = clamp(left, 4, innerWidth - w - 4) + 'px';
  tipEl.style.top = clamp(top, 4, innerHeight - h - 4) + 'px';
}
let tipFadeT = 0, tipLast = null, tipRefreshing = false;
function hideBlockTip() { tipEl.classList.remove('show'); tipLast = null; G.tipCell = null; }
// マスの詳細をリアルタイムに更新（数値が変わった時だけ中身を書き換える）
function refreshBlockTip() {
  if (!G.tipCell || !tipEl.classList.contains('show') || !inB(G.tipCell.x, G.tipCell.y)) return;
  tipRefreshing = true; try { showBlockTip(G.tipCell); } finally { tipRefreshing = false; }
}
// マスの詳細に✕ボタン（押すまで表示したまま）
function addTipClose() {
  if (!tipEl.classList.contains('show') || tipEl.querySelector('.tipx')) return;
  const b = document.createElement('button'); b.className = 'tipx'; b.textContent = '✕'; b.title = '閉じる';
  b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); hideBlockTip(); tipSticky = false; });
  tipEl.prepend(b);
}
new MutationObserver(() => addTipClose()).observe(tipEl, { childList: true, attributes: true, attributeFilter: ['class'] });

// =====================================================================
//  魔物ステータス＆進化ウィンドウ
// =====================================================================
const inspectEl = $('inspect');
function openInspect(m) {
  if (G.inspect && G.inspect !== m) G.inspect = null;
  G.inspect = m; m.hop = 0.35; G.foodLineT = FOOD.lineTime;   // 捕食相性ライン（3秒）
  // 本家仕様：調査中も時間は止めない（勇者の進軍・捕食・繁殖・戦闘はそのまま進む）
  Sound.play('trap');
  renderInspect(true);
}
function openCircleWin(c, info) {
  // 魔法陣をタップ：その場で悪魔（デーモン）を召喚する。呼べない時だけ詳細ウィンドウを開く
  if (!info && G.mode !== 'ura' && (c.charge > 0 || (G.levels.mana | 0) >= 1)) { if (summonFromCircle(c)) return; }
  G.inspect = null; G.circleSel = c;
  // 調査中も時間は止めない
  Sound.play('circle');
  renderCircleWin(true);
}
let lastCircleKey = '';
function renderCircleWin(force) {
  const c = G.circleSel;
  if (!c) return;
  if (!G.circles.includes(c)) { closeInspect(); return; }
  const pr = summonPrediction(c), near = heroesNear(c.x, c.y, CIRCLE.gateRange).length, rk = circleRank(c), nx = nextRank(c);
  const canSum = c.charge >= CIRCLE_RANKS[0].need, canDet = c.charge >= CIRCLE.detonateMin && near > 0;
  // 構造が変わる時（ランク・ボタンの押せる／押せない）だけ作り直す。数値だけの変化は中身を書き換える
  // （毎回 innerHTML を作り直すと、タップの途中でボタンが入れ替わり「閉じる」が効かなかった）
  const k = `${c.x},${c.y}|${rk ? rk.name : '-'}|${canSum}|${canDet}`;
  if (!force && k === lastCircleKey && inspectEl.querySelector('#cwCharge')) {
    const set = (id, v) => { const e = inspectEl.querySelector('#' + id); if (e && e.textContent !== v) e.textContent = v; };
    set('cwCharge', String(Math.round(c.charge))); set('cwCharge2', String(Math.round(c.charge))); set('cwNear', String(near));
    set('cwNext', nx ? `（次の${nx.name}まで あと${Math.max(0, Math.round(nx.need - c.charge))}）` : '（最高ランク）');
    set('cwPow', String(Math.round((CIRCLE.gateBase + CIRCLE.gatePerLv * G.levels.mana) * Math.min(5, c.charge / 100))));
    const bi = inspectEl.querySelector('#cwBar .ibar i, #cwBar i'); if (bi) bi.style.width = Math.min(100, c.charge / 5) + '%';
    return;
  }
  lastCircleKey = k;
  inspectEl.innerHTML = `<div class="ih"><div class="mcicon">✡</div>
      <div><b>魔法陣【${rk ? rk.name : 'ランク外'}】</b><br><small>魔分 <span id="cwCharge">${Math.round(c.charge)}</span>　周囲${CIRCLE.gateRange}マスの勇者 <span id="cwNear">${near}</span>人</small></div>
      <button class="ix" data-ins="close">×</button></div>
    <table>
      <tr><td>魔分</td><td><span id="cwCharge2">${Math.round(c.charge)}</span><span id="cwNext">${nx ? `（次の${nx.name}まで あと${Math.max(0, Math.round(nx.need - c.charge))}）` : '（最高ランク）'}</span> <span id="cwBar">${bar(Math.min(c.charge, 500), 500, rk ? rk.col : '#c040ff')}</span></td></tr>
      <tr><td>ランク</td><td>${CIRCLE_RANKS.map(R => `<span style="color:${c.charge >= R.need ? R.col : '#666'}">${R.name}(${R.need})</span>`).join(' ')}</td></tr>
      <tr><td>召喚予測</td><td>${MONSTERS[pr.main].name}（まれに${MONSTERS[pr.rare].name}）</td></tr>
      <tr><td>爆発の威力</td><td><span id="cwPow">${Math.round((CIRCLE.gateBase + CIRCLE.gatePerLv * G.levels.mana) * Math.min(5, c.charge / 100))}</span>（魔分に比例・最大5倍）＋呪い</td></tr>
    </table>
    <div class="ib">
      <button data-ins="summon" ${!(c.charge > 0) && !((G.levels.mana | 0) >= 1) ? 'disabled' : ''}>悪魔召喚【${rk ? rk.name : `要${CIRCLE_RANKS[0].need}`}】（魔分をすべて消費）</button>
      <button data-ins="detonate" class="sc" ${c.charge < CIRCLE.detonateMin || !near ? 'disabled' : ''}>今すぐ起爆（勇者が近くにいる時・魔分${CIRCLE.detonateMin}以上）</button>
      <button data-ins="close" class="cl">閉じる</button>
    </div>`;
  inspectEl.classList.add('show');
}
function closeInspect() {
  if (G.inspectHero) { G.inspectHero = null; if (!dexOpen) G.paused = false; inspectEl.classList.remove('show'); return; }
  if (G.circleSel) { G.circleSel = null; if (!dexOpen) G.paused = false; inspectEl.classList.remove('show'); }
  if (!G.inspect) return;
  G.inspect = null;
  if (!dexOpen) G.paused = false;
  inspectEl.classList.remove('show');
}
function ecoNote(m) {
  const S = MONSTERS[m.kind], g = S.group, r = [];
  if (g === 'bug' && !m.adult && (S.lvl || 0) < 10) r.push(`変態：コケを${m.ate || 0}/${PUPA_EAT}体食べるとサナギになる`);
  if (m.adult) r.push('羽化した成虫（速さ×1.4・繁殖×1.5）');
  if (g === 'lizard') r.push('繁殖：ムシを食べ、2×2以上の広場に巣を作って産卵（一本道では産めない）');
  if (S.turtle) r.push(`甲羅の硬さ +${(m.shell || 0) * 3}%（ミズゴケを食べると硬くなる）／産卵の時だけ上陸`);
  if (m.evoReady) r.push(`★進化可能！ ツルハシで5回つつくと${MONSTERS[m.kind].group === 'dragon' ? 'ドラゴン' : 'デーモン'}の卵になり、約5秒で「${MONSTERS[evoNext(m)].name}」に孵化`);
  else if (MONSTERS[m.kind].group === 'dragon') r.push(`勇者を食べた数：${m.ateHero || 0}（食べるとHP回復）。進化はつつき進化（突然変異）とステージクリア時だけ。5回つつくと養分・魔分を撒く`);
  else if (evoEggGroup(m) && evoNext(m)) r.push(`進化の準備：${Math.min(EVO_EGG_NEED, m.evoPts || 0)}/${EVO_EGG_NEED}（エサを食べる・満腹で過ごすとたまる）`);
  if (m.variant) r.push(m.initMutant ? `初期配置の異常個体（${VARIANT[m.variant].name}）：通常種よりほんの少し強い（HP×${INIT_MUT.hp}・攻撃力×${INIT_MUT.atk}・速さ×${INIT_MUT.speed}）` : `異常種（${VARIANT[m.variant].name}）：${VARIANT[m.variant].text}`);
  if (isPhysRes(m)) r.push('相性：せんし・とうぞくの物理を半減、魔法に弱い（×1.5）');
  if (isCasterHunter(m)) r.push('相性：まほうつかい・そうりょに大ダメージ（×1.5）');
  const thr = S.mossLike ? 'ムシ系・トカゲ系' : g === 'bug' && (S.lvl || 0) < 3 ? '空腹のトカゲ系' : m.kind === 'skel' ? '飢えたトカゲ系' : '';
  if (thr) r.push(`天敵：${thr}（近づくと逃げる）`);
  return r.length ? `<tr><td>生態</td><td class="sk">${r.join('<br>')}</td></tr>` : '';
}
function stateText(m) {
  if (m.fusing) return '合体中！';
  const S = MONSTERS[m.kind];
  if (m.pupa > 0) return `サナギ：羽化まであと${Math.ceil(m.pupa)}秒（被ダメージ70%カット）`;
  if (!S.aquatic && isWater(m.x, m.y)) return '魔水で溺れている！（毎秒ダメージ）';
  if (S.aquatic && !isWater(m.x, m.y) && !m.layEgg) return m.seekWater ? '生まれたて：急いで水場へ向かっている' : '干上がって弱っている！ 水場を探している';
  if (m.layEgg) return '産卵のために上陸中';
  if (m.fleeT > 0) return '天敵から逃げている！';
  if (m.breed >= 100 && S.group === 'lizard') return m.nestGoal ? '巣作りのため広場（2×2以上）へ向かっている' : '卵を産みたいが、4マス以上の広い部屋がない…';
  if (m.cast) return '技を準備中！';
  if (m.scared > 0) return '驚いて逃げている';
  if (m.engaged) return '勇者と戦闘中！';
  if (m.hunger < 30) return '空腹！ エサを探している';
  if (m.targetKind === 'hero') return '勇者を追跡中';
  if (m.targetKind === 'food') return 'エサを探している';
  if (m.breed > 80) return 'そろそろ繁殖しそう';
  return 'のんびり歩いている';
}
const bar = (v, max, col) => `<span class="ibar"><i style="width:${Math.max(0, Math.min(100, v / max * 100)).toFixed(0)}%;background:${col}"></i></span>`;
let lastInspectKey = '';
// 繁殖ゲージ：コケ・エレメントは20秒ごとの繁殖までの進み具合、ほかは繁殖ポイント
const breedPct = m => { const S = MONSTERS[m.kind]; return Math.round(Math.min(100, (S.mossLike || S.group === 'element') ? (m.brT || 0) / (typeof CRAWL_BREED !== 'undefined' ? CRAWL_BREED.every : 20) * 100 : m.breed)); };
function renderInspect(force) {
  const m = G.inspect;
  if (!m) return;
  if (m.dead) { msg('その魔物はもういない……'); closeInspect(); return; }
  const S = MONSTERS[m.kind], g = S.group, E = EVO[g], tier = E ? E.tree.indexOf(m.kind) : -1;
  const mu = MUTATIONS[m.kind];
  const spd = S.aquatic ? `水中 ${speedLabel(S.moveWater)}／陸 ${speedLabel(S.moveLand)}` : speedLabel(S.moveInt);
  const skill = m.king ? `【キングの力】${FUSION.passive[g]}` : tier >= 0 ? E.skills[tier] : (S.range ? `射程${S.range}マスの遠距離攻撃` : '—');
  const keyNow = m.kind + m.king + (mu ? G.power >= pokeCost(mu) : '') + G.power + '|' + (m.ate || 0) + (m.adult ? 'A' : '') + (m.shell || 0) + (m.variant || '') + (G.cullConfirm === m ? 'C' : '') + '|' + (m.eatTry || 0) + (m.eatOk || 0) + (m.veteran ? 'V' : '') + foodLinks(m).map(l => l.c).join('');
  const html = `<div class="ih">
      ${iconHTML(m.variant ? `var:${m.kind}|${m.variant}` : 'chr:' + m.kind, 64)}
      <div><b>${m.king ? 'キング・' : ''}${m.variant ? `<span class="vtag v-${m.variant}">異常種・${VARIANT[m.variant].name}</span>` : ''}${S.name}</b><br>
        <small>${E ? E.name : ''} ${tier >= 0 ? `Lv${tier + 1} / ${E.tree.length}` : S.sub ? `（亜種・${SUB.types[S.sub.type].name}・第${S.sub.form}形態 / 4）` : '（亜種）'}${E && E.fixed ? '' : `　種族Lv${(G.levels[g] | 0) + 1}`}<br>世代 ${m.gen || 1}${m.king ? '（合体）' : ''}</small></div>
      <button class="ix" data-ins="close">×</button></div>
    <table>
      <tr><td>HP</td><td><span id="iHp">${Math.ceil(m.hp)} / ${m.maxHp}</span> ${bar(m.hp, m.maxHp, '#40e040')}</td></tr>
      <tr><td>攻撃力</td><td>${Math.round(m.atk)}${S.range ? `（射程${S.range}）` : ''}</td></tr>
      <tr><td>移動速度</td><td>${spd}</td></tr>
      <tr><td>満腹度</td><td><span id="iHu">${Math.round(m.hunger)}</span> ${bar(m.hunger, 100, m.hunger < 30 ? '#ff5050' : '#ffc040')}</td></tr>
      ${foodRow(m)}
      <tr><td>繁殖ゲージ</td><td><span id="iBr">${breedPct(m)}</span> ${bar(breedPct(m), 100, '#ff80c0')}</td></tr>
      <tr><td>状態</td><td id="iSt">${stateText(m)}</td></tr>
      ${ecoNote(m)}
      <tr><td>特技</td><td class="sk">${skill}</td></tr>
    </table>
    <div class="ib">
      <button data-ins="mutate" ${!mu || m.poked || isTerminal(m) || G.power < pokeCost(mu) ? 'disabled' : ''}>${isTerminal(m) ? `${SPECIAL[m.variant].name}は進化の終着点（禁断合体のみ）` : m.poked ? '突然変異（この個体は使用済み・以降は捕食と繁殖で進化）' : mu ? `突然変異 → ${mu.to.map(k => MONSTERS[k].name).join(' / ')}（掘パワー${pokeCost(mu)}・1体1回）` : '突然変異（これ以上なし）'}</button>
      <button data-ins="scare" class="sc">威嚇してびっくりさせる（その場で固まる・掘パワーは減らない）</button>
      <button data-ins="cull" class="cu">${G.cullConfirm === m ? '本当に間引く？（もう一度押すと確定）' : 'ツルハシで間引く（養分・魔分を周りの土へ還す）'}</button>
      <button data-ins="close" class="cl">閉じる</button>
    </div>`;
  if (force || keyNow !== lastInspectKey) {
    inspectEl.innerHTML = html; paintIcons(inspectEl); lastInspectKey = keyNow; inspectEl.classList.add('show');
  } else {   // 数値だけ更新
    $('iHp').textContent = `${Math.ceil(m.hp)} / ${m.maxHp}`; $('iHu').textContent = Math.round(m.hunger); $('iBr').textContent = breedPct(m);
    $('iSt').textContent = stateText(m);
    const bars = inspectEl.querySelectorAll('.ibar i');
    if (bars[0]) bars[0].style.width = Math.max(0, m.hp / m.maxHp * 100) + '%';
    if (bars[1]) bars[1].style.width = Math.max(0, m.hunger) + '%';
    if (bars[1]) bars[1].style.background = m.hunger < 30 ? '#ff5050' : '#ffc040';
    if (bars[2]) bars[2].style.width = Math.min(100, breedPct(m)) + '%';
  }
}
inspectEl.addEventListener('click', e => {
  const b = e.target.closest('[data-ins]');
  if (b && G.inspectHero) { if (b.dataset.ins === 'close') closeInspect(); return; }
  if (b && G.circleSel) {
    const c = G.circleSel, act = b.dataset.ins;
    if (act === 'close') closeInspect();
    else if (act === 'summon') { if (summonFromCircle(c)) closeInspect(); else renderCircleWin(true); }
    else if (act === 'detonate') { if (detonateCircle(c)) closeInspect(); else renderCircleWin(true); }
    return;
  }
  if (!b || !G.inspect) return;
  const m = G.inspect, act = b.dataset.ins;
  if (act === 'close') closeInspect();
  else if (act === 'mutate') { if (pokeMonster(m, true)) { m.hop = 0.35; renderInspect(true); } }
  else if (act === 'scare') { whiff(m.x, m.y, true); renderInspect(true); }
  else if (act === 'cull') { if (G.cullConfirm === m) { G.cullConfirm = null; closeInspect(); cullMonster(m); } else { G.cullConfirm = m; renderInspect(true); } }
});

// =====================================================================
//  入力
// =====================================================================
function canvasPx(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (cv.lw / r.width), y: (e.clientY - r.top) * (cv.lh / r.height) };   // 画面の座標（高解像度の倍率は含まない）
}
function cellAt(e) {
  const p = canvasPx(e);
  const x = Math.floor((cam.x + p.x / cam.zoom) / CS), y = Math.floor((cam.y + p.y / cam.zoom) / CS);
  return inB(x, y) ? { x, y } : null;
}
// 画面上で見えている勇者（移動中の補間位置）をクリック位置から探す
function heroAtPoint(e) {
  const p = canvasPx(e), wx = cam.x + p.x / cam.zoom, wy = cam.y + p.y / cam.zoom;
  let best = null, bd = 22;
  for (const h of allHeroes()) {
    const hx = (h.rx ?? h.x * CS) + CS / 2, hy = (h.ry ?? h.y * CS) + CS / 2, d = Math.hypot(hx - wx, hy - wy);
    if (d < bd) { bd = d; best = h; }
  }
  for (const h of surfHeroes()) {                     // 地上を進軍中の勇者も調べられる（事前偵察）
    const hx = h.surf.px + CS / 2, hy = surfPos(h, h.surf) + CS / 2, d = Math.hypot(hx - wx, hy - wy);
    if (d < bd) { bd = d; best = h; }
  }
  return best;
}
// ----- タッチ・調査モード・カメラロック -----
const HOLD_TOL = 10;            // 長押し中の指のブレ許容（px）
const TOUCH_TAP = 12, TOUCH_ARM = 250, TOUCH_INSPECT = 600, TOUCH_DIG_CD = 120;   // タッチ：タップ判定12px／なぞり掘り準備0.25秒／調査0.6秒／連続掘り120ms間隔
// タッチで指を離した時（12px未満）：1マス掘る、魔物・魔法陣なら詳細、通路なら空振り
function touchTap(c) { lockTap(c); }
let camLock = loadJSON('dungeonEcoCamLock_v1', false);
function maouAtPoint(e) {
  const mo = G.maou; if (!mo.placed || mo.carried) return false;
  const p = canvasPx(e), wx = cam.x + p.x / cam.zoom, wy = cam.y + p.y / cam.zoom;
  const mx = (mo.rx ?? mo.x * CS) + CS / 2, my = (mo.ry ?? mo.y * CS) + CS / 2;
  return Math.hypot(mx - wx, my - wy) < 20;
}
// 虫眼鏡：タップしたものの詳細（勇者 > 魔物 > 魔法陣 > ブロック・卵・巣）
function inspectAt(c, e) {
  hideBlockTip();
  const h = allHeroes().find(o => same(o, c)); if (h) { followHero(h); openHeroInspect(h); return; }
  const m = G.monsters.find(o => !o.dead && same(o, c)); if (m) { openInspect(m); return; }
  const ci = circleAt(c.x, c.y); if (ci) { openCircleWin(ci); return; }
  showBlockTip(c); tipSticky = true;
}
let tipSticky = false;
// カメラロック中のタップ：いつもの道具の動作（掘る・魔物の窓・空振り）
function lockTap(c) {
  if (canDig(c.x, c.y) || (inB(c.x, c.y) && tile(c.x, c.y).t === 'crack')) { dig(c.x, c.y); return; }
  const mon = G.monsters.find(m => same(m, c));
  const eg = !mon && G.eggs.find(o => same(o, c) && !o.done);
  if (mon) pickTapMonster(mon); else if (eg) pickTapEgg(eg); else if (circleAt(c.x, c.y)) openCircleWin(circleAt(c.x, c.y)); else if (isPath(c.x, c.y)) whiff(c.x, c.y);
}
function setCamLock(on) {
  camLock = on; saveJSON('dungeonEcoCamLock_v1', on);
  $('tLock').classList.toggle('on', on); $('tLock').innerHTML = on ? '<i>🔒</i><b>カメラロック</b>' : '<i>🔓</i><b>カメラロック</b>';
  resetPointer();
}
// 道具の切り替え時は、前の操作（長押しタイマー・ドラッグ・ツールチップ）を必ずリセット
function resetPointer() { drag = null; pinch = null; tipSticky = false; }   // 道具を切り替えても、マスの詳細は✕で閉じるまで残す
// ----- タッチ操作：1本指＝マウスと同じ、2本指＝ピンチでズーム -----
let pinch = null;
const touchPt = t => ({ clientX: t.clientX, clientY: t.clientY, button: 0, touch: true });
function zoomSmooth(px, py, factor) {
  const nz = clamp(cam.tz * factor, ZOOM_MIN, ZOOM_MAX);
  const wx = cam.tx + px / cam.tz, wy = cam.ty + py / cam.tz;
  cam.tz = nz; cam.tx = wx - px / nz; cam.ty = wy - py / nz; clampCam();
  cam.zoom = nz; cam.x = cam.tx; cam.y = cam.ty;
}
function pinchStart(e) {
  drag = { mode: 'pinch' };                         // 2本指になったら掘削・長押しは取り消し
  const [a, b] = e.touches, mid = canvasPx({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 });
  pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: mid.x, y: mid.y };
}
function pinchMove(e) {
  const [a, b] = e.touches, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const mid = canvasPx({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 });
  if (!FOLLOW.h && (mid.x !== pinch.x || mid.y !== pinch.y)) { cam.tx += (pinch.x - mid.x) / cam.tz; cam.ty += (pinch.y - mid.y) / cam.tz; clampCam(); cam.x = cam.tx; cam.y = cam.ty; }   // 2本指のまま動かした分は画面も一緒に動く
  if (pinch.d > 0) zoomSmooth(mid.x, mid.y, d / pinch.d);
  pinch.d = d; pinch.x = mid.x; pinch.y = mid.y;
}
function pinchEnd(e) {                              // 指を離したら、ドットがそろう倍率へなめらかに寄せる
  if (pinch && !pinch.done && e.touches.length < 2) { pinch.done = true; settleZoom(pinch.x, pinch.y); }
  if (e.touches.length === 0) { drag = null; pinch = null; }
}
cv.addEventListener('touchstart', e => {
  e.preventDefault();
  if (e.touches.length === 1) { pinch = null; pointerDown(touchPt(e.touches[0])); }
  else if (e.touches.length === 2) pinchStart(e);
}, { passive: false });
cv.addEventListener('touchmove', e => {
  e.preventDefault();
  if (e.touches.length === 2 && pinch) pinchMove(e);
  else if (e.touches.length === 1 && !pinch) pointerMove(touchPt(e.touches[0]));
}, { passive: false });
cv.addEventListener('touchend', e => {
  e.preventDefault();
  if (e.touches.length === 0 && !pinch) pointerUp();
  pinchEnd(e);
}, { passive: false });
cv.addEventListener('touchcancel', e => { if (pinch) pinchEnd(e); else drag = null; });
// 2本指の片方が上のバーやパネルに触れていても、ゲームの拡大・縮小として扱う。ブラウザの「ページごとの拡大」は表示が崩れるので止める
for (const k of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(k, e => e.preventDefault(), { passive: false });
const onCv = e => e.target === cv, cvTouch = e => [...e.touches].some(t => t.target === cv);
document.addEventListener('touchstart', e => { if (!onCv(e) && e.touches.length === 2 && !pinch && cvTouch(e)) pinchStart(e); }, { passive: true });
document.addEventListener('touchmove', e => { if (e.touches.length < 2) return; if (e.cancelable) e.preventDefault(); if (!onCv(e) && e.touches.length === 2 && pinch) pinchMove(e); }, { passive: false });
for (const k of ['touchend', 'touchcancel']) document.addEventListener(k, e => { if (!onCv(e) && pinch) pinchEnd(e); });
function digLine(a, b) {
  // マウスが速く動いても、通過したマスを順番に掘る
  let x = a.x, y = a.y;
  while (x !== b.x || y !== b.y) {
    if (x !== b.x) x += Math.sign(b.x - x); else y += Math.sign(b.y - y);
    dig(x, y, true);
  }
}
cv.addEventListener('contextmenu', e => e.preventDefault());
function pointerDown(e) {
  Sound.ensure();
  const c = cellAt(e);
  drag = { sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: false, mode: 'pan', cell: c, last: c, touch: !!e.touch, ev: { clientX: e.clientX, clientY: e.clientY } };
  const live = e.button === 0 && c && (G.phase === 'play' || G.phase === 'prep') && !G.paused;
  // 魔王をタップ：防衛中は「魔王の怒り（衝撃波）」
  if (live && G.phase === 'play' && G.maou.placed && !G.maou.carried && (G.tool === 'dig' || G.tool === 'inspect') && maouAtPoint(e)) { drag.mode = 'done'; maouTap(); return; }
  // ツルハシで「詠唱中の勇者」を叩く→大魔法の妨害／「セーブクリスタル」を叩く→破壊
  if (e.button === 0 && G.phase === 'play' && !G.paused && G.tool === 'dig') {
    const hc = heroAtPoint(e);
    if (hc && hc.cast) { drag.mode = 'done'; castHit(hc); return; }
    if (hc && hc.camp) { drag.mode = 'done'; campHit(hc); return; }   // 焚き火をツルハシで踏み消す
    if (hc && pickSkin === 'pico' && typeof picoHit === 'function' && picoHit(hc)) { drag.mode = 'done'; return; }   // ピコピコハンマー：叩くと気絶
    const kc = c && crystalAt(c);
    if (kc) { drag.mode = 'done'; crystalHit(kc); return; }
  }
  // 裏ストーリー：神の指揮棒（タップでフラッグ・勇者タップでリング指令・落雷の照準）／ドラッグはスクロール
  if (live && G.mode === 'ura') { drag.mode = 'uraTap'; drag.hero = heroAtPoint(e); return; }
  if (G.mode === 'ura') return;
  // 虫眼鏡（調査モード）：1回タップで詳細
  if (live && G.tool === 'inspect') { drag.mode = 'inspectTap'; return; }
  // 埋め戻し
  if (live && G.tool === 'fill') { drag.mode = 'fillTap'; return; }
  // 間引きモード（2回タップで確定）
  if (live && G.tool === 'cull') { drag.mode = 'cullTap'; return; }
  if (live && G.tool === 'lure') { drag.mode = 'lureTap'; return; }
  // カメラ移動ロック：1本指ドラッグはスクロール専用（タップだけ道具が働く）
  if (live && camLock && G.tool === 'dig') { drag.mode = 'lockTap'; drag.hero = heroAtPoint(e); return; }
  // タッチのツルハシ：触れた瞬間には掘らない。12px未満で離したら1マス、12px以内で0.25秒静止したら「なぞり掘り」開始
  if (live && drag.touch && G.tool === 'dig') { drag.mode = 'touchPending'; drag.t0 = performance.now(); drag.hero = heroAtPoint(e); return; }
  // ツルハシで土・岩盤を押したら、まず長押し判定（0.35秒動かさなければ調査、すぐ離すかドラッグなら掘る）
  if (e.button === 0 && c && (G.phase === 'play' || G.phase === 'prep') && !G.paused && G.tool === 'dig' && tile(c.x, c.y).t !== 'path') {
    drag.mode = 'hold'; drag.holdStart = performance.now(); return;
  }
  // 勇者：長押しで詳細ステータス（すぐ離すと空振り）
  const hAt = e.button === 0 && G.phase === 'play' && !G.paused && G.tool === 'dig' ? heroAtPoint(e) : null;
  if (hAt) { drag.mode = 'hold'; drag.holdStart = performance.now(); drag.hero = hAt; return; }
  // 卵・巣・サナギ：長押しで「孵化まであと◯秒」（サナギはすぐ離すとステータス窓）
  if (e.button === 0 && c && (G.phase === 'play' || G.phase === 'prep') && !G.paused && G.tool === 'dig' && tile(c.x, c.y).t === 'path' &&
      (G.eggs.some(o => same(o, c)) || (G.nests && G.nests.has(key(c.x, c.y)) && !G.monsters.some(m => same(m, c))) || G.monsters.some(m => m.pupa > 0 && same(m, c)))) {
    drag.mode = 'hold'; drag.holdStart = performance.now(); drag.eco = true; return;
  }
  // 魔法陣の上（魔物がいない時）：すぐ離すとコマンド窓、長押しで調査
  if (e.button === 0 && c && (G.phase === 'play' || G.phase === 'prep') && !G.paused && G.tool === 'dig' && circleAt(c.x, c.y) && !G.monsters.some(m => same(m, c))) {
    drag.mode = 'hold'; drag.holdStart = performance.now(); return;
  }
  if (e.button !== 0 || !c || !(G.phase === 'play' || G.phase === 'prep') || G.paused) return;
  if (G.tool === 'maou') { drag.mode = 'maou'; return; }
  if (G.tool === 'dig') {
    if (canDig(c.x, c.y)) { drag.mode = 'dig'; dig(c.x, c.y); }
    else {
      const mon = G.monsters.find(m => same(m, c));
      if (mon) { drag.mode = 'monTap'; drag.mon = mon; }   // 本家仕様：ツルハシで3連打すると間引き
      else drag.mode = isPath(c.x, c.y) ? 'whiff' : 'msg';
    }
  } else drag.mode = 'trap';
}
cv.addEventListener('mousedown', e => pointerDown(e));
function pointerMove(e) {
  const r = cv.getBoundingClientRect();
  mousePx = { x: e.clientX - r.left, y: e.clientY - r.top };
  mouseIn = mousePx.x >= 0 && mousePx.y >= 0 && mousePx.x < r.width && mousePx.y < r.height;
  hover = mouseIn ? cellAt(e) : null;
  if (!drag) return;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
  if (drag.mode === 'hold') {
    const c = cellAt(e);
    if (Math.hypot(dx, dy) <= HOLD_TOL) return;               // 指のブレ（10px以内）は長押しのまま
    if (c && drag.cell && !same(c, drag.cell)) {
      // 押したまま別のマスへ動いた → 連続掘りとして、押したマスから掘り始める
      if (canDig(drag.cell.x, drag.cell.y)) { dig(drag.cell.x, drag.cell.y); drag.mode = 'dig'; drag.last = drag.cell; digLine(drag.last, c); drag.last = c; }
      else drag.mode = 'pan';
    }
    if (drag.mode !== 'pan') return;
  }
  if (drag.mode === 'inspectBlock') {
    const c = cellAt(e);
    if (!c || !same(c, drag.cell)) { drag.mode = 'done'; }   // 別のマスへ動いても、詳細は✕で閉じるまで残す
    return;
  }
  if (drag.mode === 'dig') {
    const c = cellAt(e);
    if (c && drag.last && !same(c, drag.last)) { digLine(drag.last, c); drag.last = c; }
    return;
  }
  if (drag.mode === 'pinch') return;
  if (drag.touch && drag.mode === 'touchPending') {
    if (Math.hypot(dx, dy) < TOUCH_TAP) return;              // 12px未満のブレは静止とみなす
    if (drag.armed && !camLock) {                             // 0.25秒静止してから動かした → なぞり掘り
      drag.mode = 'dig'; drag.last = null; drag.digTarget = cellAt(e); drag.lastDigT = 0;
      if (drag.cell && canDig(drag.cell.x, drag.cell.y)) { dig(drag.cell.x, drag.cell.y); drag.lastDigT = performance.now(); }
      drag.last = drag.cell;
      return;
    }
    drag.mode = 'pan'; drag.moved = true; drag.panLocked = true; // スクロールが始まった指では、離すまで掘らない
  }
  if (drag.touch && drag.mode === 'dig') { drag.digTarget = cellAt(e) || drag.digTarget; return; }   // 実際の掘削はループ側で120msごとに1マス
  if (!drag.moved && Math.hypot(dx, dy) > (drag.touch ? HOLD_TOL : 6)) drag.moved = true;
  if (drag.moved && drag.mode !== 'done') {
    drag.mode = 'pan';
    if (FOLLOW.h) followOff('drag');                    // 手動でスクロールした瞬間に追跡解除
    const r = cv.getBoundingClientRect(), k = cv.lw / r.width / cam.zoom;
    cam.tx = drag.cx - dx * k; cam.ty = drag.cy - dy * k; clampCam(); cam.x = cam.tx; cam.y = cam.ty;   // ドラッグ中は手にぴったり追従
  }
}
window.addEventListener('mousemove', e => pointerMove(e));
function pointerUp() {
  if (!drag) return;
  const c = drag.cell;
  if (drag.mode === 'hold' && drag.hero && !drag.moved) followHero(drag.hero);   // 勇者をタップ → 追跡（カメラロックオン）
  else if (drag.mode === 'hold' && c) {
    if (drag.eco) { const pm = G.monsters.find(m => m.pupa > 0 && same(m, c)), eg = G.eggs.find(o => same(o, c) && !o.done); if (pm) openInspect(pm); else if (eg) pickTapEgg(eg); else msg('長押しで卵・巣を調べられます（孵化までの時間）。'); }
    else if (circleAt(c.x, c.y)) openCircleWin(circleAt(c.x, c.y)); else dig(c.x, c.y);
  }   // すぐ離した → 掘る（魔法陣ならコマンド窓）
  /* 指を離しても詳細は閉じない（✕で閉じる） */
  if (!drag.moved && c) {
    if (drag.mode === 'uraTap') uraTap(c, drag.hero, drag.ev);
    else if (drag.mode === 'monTap') pickTapMonster(drag.mon);
    else if (drag.mode === 'whiff') whiff(c.x, c.y);
    else if (drag.mode === 'msg') dig(c.x, c.y);
    else if (drag.mode === 'trap') placeTrap(c.x, c.y, G.tool);
    else if (drag.mode === 'maou') { if (placeMaou(c.x, c.y)) lastTools = ''; }
    else if (drag.mode === 'inspectTap') inspectAt(c);
    else if (drag.mode === 'fillTap') backfill(c.x, c.y);
    else if (drag.mode === 'cullTap') cullTap(c);
    else if (drag.mode === 'lureTap') lureTap(c);
    else if ((drag.mode === 'lockTap' || drag.mode === 'touchPending') && drag.hero) followHero(drag.hero);
    else if (drag.mode === 'lockTap') lockTap(c);
    else if (drag.mode === 'touchPending') touchTap(c);
  }
  drag = null;
}
window.addEventListener('mouseup', () => pointerUp());
cv.addEventListener('mouseleave', () => { hover = null; });
// マウスホイールで拡大・縮小
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const p = canvasPx(e);
  zoomAt(p.x, p.y, e.deltaY < 0 ? 1.25 : 0.8);
}, { passive: false });

function miniJump(e) {
  followOff('mini');
  const r = mini.getBoundingClientRect();
  const x = (e.clientX - r.left) * (mini.width / r.width) / MINI_S, y = (e.clientY - r.top) * (mini.height / r.height) / MINI_S;
  centerOn(Math.floor(x), Math.floor(y));
}
let miniDrag = false;
mini.addEventListener('mousedown', e => { miniDrag = true; miniJump(e); });
mini.addEventListener('mousemove', e => { if (miniDrag) miniJump(e); });
window.addEventListener('mouseup', () => { miniDrag = false; });

const CAM_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
window.addEventListener('keydown', e => {
  if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || '')) return;   // 入力欄（栄光の間の登録名など）の文字入力は邪魔しない
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (CAM_KEYS[k]) { keys.add(k); if (k.startsWith('Arrow')) e.preventDefault(); }
  if (e.key === 'Escape' && G && (G.inspect || G.circleSel || G.inspectHero)) closeInspect();
  if (e.key === ' ') {
    e.preventDefault();
    if (G.phase === 'play' || G.phase === 'prep') { jumpCamera(jumpToHero && G.parties.length ? 'hero' : 'maou'); jumpToHero = !jumpToHero; }
  }
  if (e.key === '1' || e.key === '2' || e.key === '3') setSpeed(+e.key);
});
window.addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
window.addEventListener('blur', () => keys.clear());

function setSpeed(v) { speed = v; document.querySelectorAll('[data-speed]').forEach(b => b.classList.toggle('on', +b.dataset.speed === v)); }
document.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
document.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.tool === 'maou' && G.phase !== 'prep') { msg(G.phase === 'play' ? '勇者がいる間は魔王を動かせません。' : 'ステージ開始後の準備中に設置できます。'); return; }
  G.tool = b.dataset.tool; lastTools = ''; resetPointer();
  if (G.tool === 'maou') msg('魔王を置く通路をクリック（入り口から6マス以上離れた所）。');
}));
$('jumpHero').addEventListener('click', () => jumpCamera('hero'));
$('jumpMaou').addEventListener('click', () => jumpCamera('maou'));
$('dexBtn').addEventListener('click', () => { Sound.ensure(); dexOpen ? closeDex() : openDex(); });
$('muteBtn').addEventListener('click', () => {
  Sound.ensure(); Sound.setMuted(!Sound.muted);
  $('muteBtn').textContent = Sound.muted ? '♪ OFF' : '♪ ON';
  $('muteBtn').classList.toggle('off', Sound.muted);
});
$('toTitle').addEventListener('click', goTitle);
$('crtBtn').addEventListener('click', () => setCrt(!crtOn));
// 高画質：ONで画面の実画素まで最大2倍の細かさで描く（電池を多く使う）
function setHd(on) { RS.hd = !!on; RS.max = 2; saveJSON('dungeonEcoHD_v1', RS.hd); const b = $('hdBtn'); if (b) { b.textContent = RS.hd ? '高画質 ON' : '高画質 OFF'; b.classList.toggle('on', RS.hd); } fitLayout(); }
if ($('hdBtn')) { $('hdBtn').addEventListener('click', () => { setHd(!RS.hd); msg(RS.hd ? '高画質ON：細かく描きます（電池を多く使います）' : '高画質OFF：電池を節約します'); }); const b = $('hdBtn'); b.textContent = RS.hd ? '高画質 ON' : '高画質 OFF'; b.classList.toggle('on', RS.hd); }   // 初期表示（fitLayout は後で呼ばれる）
function setDm(on) {
  DM.on = on; saveJSON('dungeonEcoDanmaku_v1', on);
  const q = $('dmQuick'); if (q) { q.innerHTML = `💬<span class="dq-l">コメント弾幕</span><span class="dq-s">弾幕</span>：${on ? 'ON' : 'OFF'}`; q.classList.toggle('off', !on); }
  $('dmBtn').textContent = on ? '💬ON▾' : '💬OFF▾';
  $('dmBtn').classList.toggle('off', !on);
  if (!on) { DM.list.length = 0; DM.queue.length = 0; DM.heroQ.length = 0; telopHide(); }
}
const CARD_ICON = ['', '⛏', '🌿', '🐉', '🔮', '🎁', '💥', '🧬', '🌊', '🛡', '🎲'];
function setDmSpeed(v) {
  DM.speed = v; saveJSON('dungeonEcoDmSpeed_v1', v);
  $('dmSpd').textContent = `💬${v.toFixed(1)}x`;
}
$('dmSpd').addEventListener('click', () => { const i = DM_SPEEDS.indexOf(DM.speed); setDmSpeed(DM_SPEEDS[(i + 1) % DM_SPEEDS.length]); });
function cycleDm() { setDm(!DM.on); msg(DM.on ? 'コメント弾幕をONにしました。' : 'コメント弾幕をOFFにしました（全フェーズで非表示）。'); }
if ($('dmQuick')) $('dmQuick').addEventListener('click', cycleDm);
$('dmBtn').addEventListener('click', cycleDm);
// ----- 画面サイズへの自動フィット（スマホ縦横・タブレット・PC・全画面） -----
// ----- 全画面レイアウト：Canvasを画面いっぱいに。描画解像度は画面に合わせ、重くならないよう上限つき -----
const HUD = { top: 0, bottom: 0, right: 0, q: 1 };       // HUDが覆っている幅（Canvasの座標で）。カメラはその分だけ余分に動ける
const RENDER_PIXELS = 620000;                            // 描画解像度の上限（約 1050×590 相当）。大きい画面はドット絵を拡大表示して60fpsを保つ
// 高解像度の自動調整：遊んでいる間に2秒平均が50fpsを2回続けて下回ったら、細かさを0.25ずつ下げる（60fps優先）
(function rsAuto() {
  let n = 0, t0 = performance.now();
  const f = () => { n++; const t = performance.now();
    if (t - t0 >= 2000) { const fps = n * 1000 / (t - t0); n = 0; t0 = t;
      if (typeof G !== 'undefined' && G && G.phase === 'play' && !document.hidden && RS.s > 1) {
        if (fps < RS.minFps) { if (++RS.lowT >= 2) { RS.lowT = 0; RS.max = Math.max(1, RS.s - 0.25); fitLayout(); } } else RS.lowT = 0; } }
    requestAnimationFrame(f); };
  requestAnimationFrame(f);
})();
function fitLayout() {
  const W0 = innerWidth, H0 = innerHeight;
  const q = Math.min(1, Math.sqrt((ECO.on ? RENDER_PIXELS_ECO : RENDER_PIXELS) / (W0 * H0)));   // 内部解像度は常に devicePixelRatio 1.0（CSSピクセル以下）。省エネ時はさらに抑える
  const cw = Math.max(320, Math.round(W0 * q)), ch = Math.max(240, Math.round(H0 * q));
  // 高解像度：画面の実画素（CSS×devicePixelRatio）まで、画素数の上限（RS.cap）と自動調整の上限（RS.max）の範囲で細かく描く
  const dpr = window.devicePixelRatio || 1;
  RS.s = ECO.on || !RS.hd ? 1 : Math.max(1, Math.min(RS.max, (W0 * dpr) / cw, Math.sqrt(RS.cap / (cw * ch))));
  if (RS.s > 1 && RS.s < (W0 * dpr) / cw - 0.01) RS.s = Math.max(1, Math.floor(RS.s * 8 + 1e-6) / 8);   // 上限で止まった時は1/8刻みに：1マスが整数ドットになり、地面の作り置きが使える（電池対策）。ドットの太さもそろう
  const bw = Math.round(cw * RS.s), bh = Math.round(ch * RS.s);
  if (cv.width !== bw || cv.height !== bh || cv.lw !== cw || cv.lh !== ch) { cv.width = bw; cv.height = bh; vignette = null; crtLayer = null; }
  cv.lw = cw; cv.lh = ch;
  RV.w = cw; RV.h = ch; HUD.q = cw / W0; if (!pinch) settleZoom();
  const tb = $('topbar').getBoundingClientRect(), dk = $('controls').getBoundingClientRect(), sd = $('side').getBoundingClientRect();
  const ut = $('uraTop'), utB = ut && document.body.classList.contains('ura') && ut.getBoundingClientRect ? ut.getBoundingClientRect().bottom : 0;
  document.documentElement.style.setProperty('--tb-h', Math.round(tb.bottom) + 'px');
  // ホロの「画面を広く」：上の情報バー（hgInfo）の下から進み具合バー・応援ゲージを並べる（隠れている間は最後の高さを使う）
  const hi = $('hgInfo'); let hiB = 0;
  if (hi && document.body.classList.contains('hgWide')) { const r = hi.getBoundingClientRect(); if (r.height > 0) hi._b = r.bottom; hiB = hi._b || 0; }
  const topH = Math.round(Math.max(tb.bottom, utB || 0, hiB)), dockH = Math.round(H0 - dk.top);
  document.documentElement.style.setProperty('--top-h', topH + 'px');
  document.documentElement.style.setProperty('--dock-h', dockH + 'px');
  const hd = $('hud2').getBoundingClientRect(); document.documentElement.style.setProperty('--hud2-h', Math.round(hd.height) + 'px');
  HUD.top = topH * HUD.q; HUD.bottom = dockH * HUD.q; HUD.right = document.body.classList.contains('sideOpen') && sd.width > 0 ? Math.max(0, W0 - sd.left) * HUD.q : 0;
  // 上部の縦積み：①ヘッダー → ②最奥地進捗バー（裏ストーリーのみ） → 応援ゲージ → ③勇者セリフ・緊急テロップ
  const progOn = document.body.classList.contains('hasProg'), rivalOn = !!(G && ((G.mode === 'story' && typeof ED === 'function' && ED().stream) || G.mode === 'ura'));
  const progH = progOn ? 28 : 0, rivalH = rivalOn ? 24 : 0;
  HUD.progH = progH * HUD.q;
  document.documentElement.style.setProperty('--telop-top', (topH + progH + rivalH + 4) + 'px');
  // 弾幕エリア：勇者セリフバナーの下端（約38px）より下から、画面の55%まで
  DM_TOP = Math.round(Math.max(cv.lh * 0.05, HUD.top + (progH + rivalH + 40) * HUD.q));
  const dmSpan = Math.max(60, cv.lh * 0.55 - DM_TOP), minLH = 15 * HUD.q;
  DM_LANES = Math.max(4, Math.min(12, Math.floor(dmSpan / Math.max(minLH, Math.min(28 * HUD.q, dmSpan / 11)))));
  DM_LH = Math.floor(dmSpan / DM_LANES);
  if (typeof DM !== 'undefined') for (const c of DM.list) if (c.img && c.h !== DM_LH) c.img = null;   // 行高が変わったら焼き直し
  clampCam();
  if (typeof pip !== 'undefined' && pip.on) pipPlace();
  if (typeof FOLLOW !== 'undefined' && FOLLOW.h) followPlace();
}
// ----- UIサイズ（--ui-scale：70%〜140%、プリセット 小・標準・大） -----
const UI_STORE = 'dungeonEcoUiScale_v1', UI_PRESETS = [{ n: '小', v: 0.8 }, { n: '標準', v: 1 }, { n: '大', v: 1.25 }];
let uiScale = (() => { const v = +loadJSON(UI_STORE, 1); return v >= 0.7 && v <= 1.4 ? v : 1; })();
function setUiScale(v, save = true) {
  uiScale = Math.max(0.7, Math.min(1.4, Math.round(v * 100) / 100));
  if (save) saveJSON(UI_STORE, uiScale);
  document.documentElement.style.setProperty('--ui-scale', uiScale);
  const p = UI_PRESETS.reduce((a, b) => Math.abs(b.v - uiScale) < Math.abs(a.v - uiScale) ? b : a);
  if ($('uiSizeBtn')) $('uiSizeBtn').textContent = `UI：${p.n}${Math.abs(p.v - uiScale) > 0.02 ? ` ${Math.round(uiScale * 100)}%` : ''}`;
  requestAnimationFrame(fitLayout); fitLayout();
}
function cycleUiScale() { const i = UI_PRESETS.findIndex(p => Math.abs(p.v - uiScale) < 0.02); setUiScale(UI_PRESETS[(i + 1) % UI_PRESETS.length].v); (tipRefreshing || Sound.play('pikon')); }
$('uiSizeBtn').addEventListener('click', e => { e.stopPropagation(); cycleUiScale(); });
// ----- 折りたたみ（勇者パーティ・ミニマップ・生態系モニター）：状態を保存。スマホでは最初は畳んでおく -----
const FOLD_STORE = 'dungeonEcoFold_v1';
const foldState = (() => { const v = loadJSON(FOLD_STORE, null); if (v && typeof v === 'object') return v; const small = innerWidth < 760 || innerHeight < 520; return { heroes: small, mini: small, hud2: small }; })();
function applyFolds() {
  if (!document.querySelectorAll) return;
  document.querySelectorAll('.fold-box').forEach(el => { const k = el.dataset.box, f = !!foldState[k]; el.classList.toggle('folded', f); const b = el.querySelector('.fold'); if (b) b.textContent = f ? '▲' : '▼'; });
}
document.querySelectorAll('.fold').forEach(b => b.addEventListener('click', e => {
  e.stopPropagation(); const k = b.dataset.fold; foldState[k] = !foldState[k]; saveJSON(FOLD_STORE, foldState); applyFolds(); Sound.play('card'); fitLayout();
}));
// ----- メッセージ欄と魔王のセリフをドックの上へ（ticker） -----
(() => { if (!document.body || !document.body.insertBefore || !document.querySelector) return; const lp = document.createElement('div'); lp.id = 'logPanel'; lp.setAttribute && lp.setAttribute('aria-live', 'polite'); document.body.appendChild(lp); const tk = document.createElement('div'); tk.id = 'ticker'; const say = document.querySelector('#topbar .say'); if (say) tk.appendChild(say); tk.appendChild($('msg')); $('controls').parentNode.insertBefore(tk, $('controls')); })();
applyFolds();
document.documentElement.style.setProperty('--ui-scale', uiScale);
// 全画面の窓（リザルト・図鑑・カード）・調査ウィンドウ・ブロック情報はページ直下へ（HUDより前面に出せるように）
if (document.body && document.body.appendChild && document.querySelector) for (const id of ['overlay', 'inspect', 'blockTip']) { const el = $(id); if (el && el.parentNode !== document.body) document.body.appendChild(el); }
// HUDの大きさが変わったら（文字の変化・折りたたみ・UIサイズ）レイアウトを測り直す
// 発熱対策：文字の幅が変わるだけ（残り時間・所持金など）では測り直さない。高さ（勇者パネルは幅も）が変わった時だけ
if (typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(es => {
    let need = false;
    for (const e of es) { const t = e.target, r = e.contentRect, w = t.id === 'side' ? Math.round(r.width) : 0, h = Math.round(r.height);
      if (t._roH !== h || t._roW !== w) { t._roH = h; t._roW = w; need = true; } }
    if (need) fitLayout();
  });
  for (const id of ['topbar', 'controls', 'side', 'hud2', 'uraTop']) if ($(id)) ro.observe($(id));
}
window.addEventListener('resize', () => { fitLayout(); if (pip.on) pipPlace(); });
window.addEventListener('orientationchange', () => setTimeout(fitLayout, 200));
// ----- 全画面：標準API（requestFullscreen / webkitRequestFullscreen）→ 使えない・拒否されたら「疑似全画面（CSS）」へ自動で切り替え -----
const fsReal = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const fsPseudo = () => document.body.classList.contains('pseudoFs');
let fsWas = null;
function fsLabel() {
  const on = fsReal() || fsPseudo(); if (on === fsWas) return; fsWas = on;   // 変わった時だけ書き換える
  const b = $('fsBtn'); if (b) b.textContent = on ? '⛶解除' : '⛶全画面';
  const f = $('fsFab'); if (f) { f.textContent = on ? '✕' : '⛶'; const t = on ? '全画面を閉じる' : '全画面にする'; f.title = t; f.setAttribute('aria-label', t); f.classList.toggle('on', on); }
  document.body.classList.toggle('fsOn', on);
}
// ホーム画面から開いたとき（PWA）はもう画面いっぱいなので、右上の全画面ボタンは出さない
try { if ((window.matchMedia && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) || navigator.standalone) document.body.classList.add('pwaApp'); } catch (e) {}
function setPseudoFs(on) {
  document.documentElement.classList.toggle('pseudoFs', on); document.body.classList.toggle('pseudoFs', on);
  if (on) { try { window.scrollTo(0, 1); } catch (e) {} }   // iOSのアドレスバーをできるだけ畳む
  fsLabel(); fitLayout(); requestAnimationFrame(fitLayout); setTimeout(fitLayout, 250);
}
document.addEventListener('fullscreenchange', () => { fitLayout(); fsLabel(); });
document.addEventListener('webkitfullscreenchange', () => { fitLayout(); fsLabel(); });
function fsToggle() {
  const d = document, el = d.documentElement;
  if (fsPseudo()) { setPseudoFs(false); msg('全画面を解除しました。'); return; }
  if (fsReal()) { const ex = d.exitFullscreen || d.webkitExitFullscreen; if (ex) { const r = ex.call(d); if (r && r.catch) r.catch(() => {}); } return; }
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  const fallback = () => { if (!fsReal()) { setPseudoFs(true); msg('疑似全画面にしました（もう一度押すと元に戻ります）。'); } };
  if (!req || (d.fullscreenEnabled === false && !d.webkitFullscreenEnabled)) { fallback(); return; }
  try {
    const r = req.call(el);
    if (r && r.then) r.then(() => { if (!fsReal()) fallback(); }, fallback);
    else setTimeout(fallback, 300);                      // 古い webkit は Promise を返さない：結果を見て判断
  } catch (e) { fallback(); }
}
$('fsBtn').addEventListener('click', fsToggle);
if ($('fsFab')) $('fsFab').addEventListener('click', e => { e.stopPropagation(); fsToggle(); try { Sound.play('card'); } catch (er) {} });
// 疑似全画面はブラウザのEscで閉じないので、Escで閉じられるようにする（窓が開いている時は窓を先に閉じる）
document.addEventListener('keydown', e => { if (e.key === 'Escape' && fsPseudo() && !document.querySelector('#title .tt-modal.show') && !document.body.classList.contains('ovOn')) setPseudoFs(false); });
fsLabel();
// ≡ メニュー：速度以外のボタン（勇者へ・魔王へ・図鑑・演出・コメント・音・CRT・全画面・UIサイズ）をドロップダウンに格納
(() => {
  if (!document.querySelector || !document.body.insertBefore) return;
  const mp = document.createElement('div'); mp.id = 'menuPanel';
  for (const sel of ['#topbar .btns .group:nth-of-type(2)', '#dexBtn', '#ecoBtn', '#fxBtn', '#dmBtn', '#dmSpd', '#crtBtn', '#hdBtn', '#muteBtn', '#fsBtn', '#uiSizeBtn']) { const el = document.querySelector(sel); if (el) mp.appendChild(el); }
  // 音量：BGM・SEスライダー＋一括ミュート
  const vb = document.createElement('div'); vb.id = 'volBox';
  vb.innerHTML = `<b>🔊 サウンド</b><label>BGM<input type="range" min="0" max="100" step="5" id="volBgm"><span id="volBgmV"></span></label>
    <label>SE<input type="range" min="0" max="100" step="5" id="volSe"><span id="volSeV"></span></label><button id="volMute" class="vm">🔇 一括ミュート</button>
    <b class="br-h">☀️ 画面の明るさ（輝度）</b><label class="br-l"><input type="range" min="80" max="160" step="5" id="brightR"><span id="brightV"></span></label><button id="brightReset" class="br-reset">標準に戻す</button>`;
  mp.appendChild(vb);
  $('topbar').appendChild(mp);
  const bt = document.querySelector('#topbar .btns'); bt.appendChild($('sideBtn')); bt.appendChild($('menuBtn'));   // 並び：速度｜☰勇者／マップ｜≡メニュー
  mp.addEventListener('click', e => e.stopPropagation());
})();
const setMenu = on => { document.body.classList.toggle('menuOpen', on); $('menuBtn').classList.toggle('on', on); };
const setSide = on => { document.body.classList.toggle('sideOpen', on); $('sideBtn').classList.toggle('on', on); fitLayout(); if (on && typeof renderHeroPanel === 'function') { heroPanelT = 0; renderHeroPanel(); } };   // 開いた瞬間に勇者一覧を最新に
$('menuBtn').addEventListener('click', e => { e.stopPropagation(); setMenu(!document.body.classList.contains('menuOpen')); });
$('sideBtn').addEventListener('click', e => { e.stopPropagation(); setSide(!document.body.classList.contains('sideOpen')); Sound.play('card'); });
document.addEventListener('pointerdown', e => { if (document.body.classList.contains('menuOpen') && !(e.target.closest && e.target.closest('#menuPanel, #menuBtn'))) setMenu(false); });
$('tLock').addEventListener('click', () => { setCamLock(!camLock); msg(camLock ? 'カメラ移動ロックON：1本指ドラッグは画面スクロール専用です（タップで掘る）。' : 'カメラ移動ロックOFF：なぞると連続で掘れます。'); });
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
function setFx(on) {
  FXS.on = on; saveJSON('dungeonEcoFx_v1', on);
  $('fxBtn').textContent = on ? '✨演出ON' : '✨演出OFF';
  $('fxBtn').classList.toggle('off', !on);
  if (!on) { particles.length = 0; if (G) G.shake = null; }
}
$('tReady').addEventListener('click', () => { Sound.ensure(); if (skipPrep()) lastTools = ''; });
$('tMaouSame').addEventListener('click', () => { Sound.ensure(); skipPrep(); if (placeMaouSame()) lastTools = ''; });
$('fxBtn').addEventListener('click', () => { setFx(!FXS.on); msg(FXS.on ? '攻撃エフェクトをONにしました。' : '攻撃エフェクトをOFFにしました（技は範囲のマスが光るだけの軽い表示になります）。'); });

function buildLegend() {
  const items = [['rock0', '岩盤'], ['soil0', '土'], ['nutTile', '養分（緑の点＝Lv）'], ['manaTile', '魔分（紫の点＝Lv）'], ['srcTile', '水源'], ['wetTile', '水気を含んだ土'],
                 ['wall0', '通路（奥は深さで変わる地層）'], ['stairs', '入り口'], ['chest', '偽の宝箱'], ['swamp1', '魔界の泥沼'], ['lotus', '蓮'], ['maou', '魔王']];
  $('legend').innerHTML = items.map(([id, n]) => `<span class="it">${iconHTML(id, 20)}${n}</span>`).join('');
  paintIcons($('legend'));
  const mi = $('maouIcon').getContext('2d'); mi.imageSmoothingEnabled = false; mi.drawImage(img('maou'), 0, 0);
}

// =====================================================================
//  メインループ
// =====================================================================
let last = performance.now();
const MINIV = { t: 0, on: true, n: 0 };
// 電池・発熱対策：1秒120回の画面（iPad Proなど）では毎秒120回呼ばれて倍の仕事になるので、60回にそろえる（60〜90回の画面はそのまま）
const FRAME_MIN = 10.5;
function loop(now) {
  if (now - last < FRAME_MIN && now >= last) { if (!ECO.hidden) ECO.raf = requestAnimationFrame(loop); return; }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // 発熱対策：タイトル画面の表示中は、裏のゲームの計算・表示更新を休む（タイトルは ttLoop が描く）
  if (typeof TT !== 'undefined' && TT.on && G && G.phase === 'title') { if (!ECO.hidden) ECO.raf = requestAnimationFrame(loop); return; }
  animClock += dt;
  // カメラ（キー・画面端）
  let vx = 0, vy = 0;
  for (const k of keys) { vx += CAM_KEYS[k][0]; vy += CAM_KEYS[k][1]; }
  if ((vx || vy) && FOLLOW.h) followOff('key');            // キーでカメラを動かしたら追跡解除
  if (mouseIn && !drag && !FOLLOW.h && (G.phase === 'play' || G.phase === 'prep')) {
    const r = cv.getBoundingClientRect(), e = 14;
    if (mousePx.x < e) vx -= 1; else if (mousePx.x > r.width - e) vx += 1;
    if (mousePx.y < e) vy -= 1; else if (mousePx.y > r.height - e) vy += 1;
  }
  if (vx || vy) { cam.tx += vx * 700 * dt / cam.tz; cam.ty += vy * 700 * dt / cam.tz; clampCam(); }
  followTick(dt);                                     // 勇者追跡：カメラの目標を対象へ
  updateCamera(dt);
  // タッチ：静止0.25秒で「なぞり掘り」準備、0.6秒で調査（詳細表示）
  if (drag && drag.touch && drag.mode === 'touchPending') {
    const el = performance.now() - drag.t0;
    if (!drag.armed && el >= TOUCH_ARM && !camLock && drag.cell && canDig(drag.cell.x, drag.cell.y)) { drag.armed = true; fx({ kind: 'pick', x: drag.cell.x, y: drag.cell.y, life: 0.2 }); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} }
    if (el >= TOUCH_INSPECT) { const c = drag.cell, h = drag.hero; drag.mode = 'done'; if (h) { followHero(h); openHeroInspect(h); } else if (c) inspectAt(c); }
  }
  // なぞり掘り（タッチ）：1マスごとに最低120msあける
  if (drag && drag.touch && drag.mode === 'dig' && drag.digTarget && drag.last && !same(drag.last, drag.digTarget)) {
    const now = performance.now();
    if (now - drag.lastDigT >= TOUCH_DIG_CD) {
      const a = drag.last, b = drag.digTarget, nx = a.x !== b.x ? a.x + Math.sign(b.x - a.x) : a.x, ny = a.x !== b.x ? a.y : a.y + Math.sign(b.y - a.y);
      dig(nx, ny, true); drag.last = { x: nx, y: ny }; drag.lastDigT = now;
    }
  }
  if (drag && drag.mode === 'hold' && performance.now() - drag.holdStart >= 350) {
    if (drag.hero) { drag.mode = 'inspectHero'; openHeroInspect(drag.hero); }
    else { drag.mode = 'inspectBlock'; showBlockTip(drag.cell); }
  }
  // ゲーム進行（倍速は同じ処理を複数回まわす）
  for (let i = 0; i < speed; i++) update(dt);
  updateParticles(dt * speed);
  animate(dt);
  updateEnv(dt * speed);
  miniT -= dt;
  if (miniT <= 0) { updateMiniTiles(); miniT = 0.25; }
  statusT -= dt;
  if (statusT <= 0) {
    updateStatus(); if (G.inspect) renderInspect(false); if (G.circleSel) renderCircleWin(false); refreshBlockTip(); statusT = 0.1;
    if (G.inspectHero) {                                   // 調査中も時間が進むので、勇者の情報も毎0.5秒更新（倒れたら閉じる）
      const h = G.inspectHero;
      if (h.hp <= 0 || !G.parties.some(p => p.members.includes(h))) closeInspect();
      else if ((heroInsT = (heroInsT || 0) + 1) % 5 === 0) renderHeroInspect();
    }
  }
  pipUpdate(dt);
  // 省エネモード：ゲームの計算は毎フレーム正確に進め、画面の描画だけ30fps（約33ms間隔）に間引く
  ECO.drawDt += dt;
  const rest = G && G.paused && !drag && !pinch && cam.zoom === cam.tz && Math.abs(cam.tx - cam.x) + Math.abs(cam.ty - cam.y) < 0.5;   // 一時停止中（画面も動かしていない）
  const lowFps = ECO.on || rest || (G && G.phase !== 'play' && G.phase !== 'prep');   // ステージの合間（クリア・カード・強化・結果など）は電池節約で30fps
  const ovCover = document.body.classList.contains('ovOn');                      // 発熱対策：全画面の窓（93%不透明）の後ろはほぼ見えないので、1秒6回だけ描く
  const frameGap = ovCover ? 166 : ECO_FRAME - 2;
  if (!TT.on && !dexOpen && ((!lowFps && !ovCover) || now - ECO.lastDraw >= frameGap)) { draw(ECO.drawDt);
    if (now - MINIV.t >= 95 || now < MINIV.t) { MINIV.t = now; if (MINIV.n++ % 5 === 0) MINIV.on = mini.offsetParent !== null || mini.getClientRects().length > 0; if (MINIV.on) drawMini(); }   // ミニマップ：見えている時だけ1秒10回（点は1マス単位で動くので同じ見た目）
    ECO.lastDraw = now; ECO.drawDt = 0; ECO.draws = (ECO.draws || 0) + 1; }   // タイトル画面の表示中は裏のダンジョンを描かない（軽量化）
  if (!ECO.hidden) ECO.raf = requestAnimationFrame(loop);
}
// ----- 🔋 省エネモード（バッテリーセーバー）とバックグラウンド完全スリープ -----
function setEco(on, quiet) {
  ECO.on = !!on; saveJSON(ECO_STORE, ECO.on);
  document.body.classList.toggle('eco', ECO.on);
  const b = $('ecoBtn'); if (b) { b.textContent = ECO.on ? '🔋省エネ：ON' : '🔋省エネ：OFF'; b.classList.toggle('on', ECO.on); }
  // 装飾エフェクトは自動オフ（元の「演出」設定は覚えておき、省エネOFFで戻す）
  if (ECO.on) { if (ECO.fxPrev === null) ECO.fxPrev = FXS.on; FXS.on = false; particles.length = 0; if (G) G.shake = null; }
  else if (ECO.fxPrev !== null) { FXS.on = ECO.fxPrev; ECO.fxPrev = null; }
  const fb = $('fxBtn'); if (fb) { fb.textContent = FXS.on ? '✨演出ON' : '✨演出OFF'; fb.classList.toggle('off', !FXS.on); fb.disabled = ECO.on; }
  Sound.setEco && Sound.setEco(ECO.on);
  if (typeof pip !== 'undefined') pip.snap = false;
  fitLayout();
  if (typeof TT !== 'undefined' && TT.on && typeof ttResize === 'function') ttResize();
  if (!quiet) msg(ECO.on ? '🔋 省エネモードON：描画30fps・低解像度・装飾エフェクト省略・ワイプは静止画・BGMは簡易音' : '🔋 省エネモードOFF：通常の60fps描画に戻しました');
}
window.__eco = ECO; window.__snd = Sound;
$('ecoBtn').addEventListener('click', () => { Sound.ensure(); setEco(!ECO.on); });
// タブ切替・画面オフの瞬間に、描画ループ・ゲーム進行・BGMを完全に止める（省エネのON/OFFに関係なく）
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    ECO.hidden = true; if (ECO.raf) cancelAnimationFrame(ECO.raf); ECO.raf = 0;
    if (typeof TT !== 'undefined' && TT.raf) { cancelAnimationFrame(TT.raf); TT.raf = 0; }
    Sound.sleep && Sound.sleep();
  } else if (ECO.hidden) {
    ECO.hidden = false; last = performance.now();
    if (typeof TT !== 'undefined' && TT.on && !TT.raf) { TT.last = performance.now(); TT.raf = requestAnimationFrame(ttLoop); }
    ECO.raf = requestAnimationFrame(loop);
    Sound.wake && Sound.wake();
  }
});

function bootGame() {
  newGame('title');
  centerOn(ENTRANCE.x, 8, true);
  buildLegend();
  setSpeed(1);
  setCrt(crtOn);
  setFx(FXS.on); setDm(DM.on); setCamLock(camLock); fitLayout(); setDmSpeed(DM_SPEEDS.includes(DM.speed) ? DM.speed : 1);
  showOverlay();
  setEco(ECO.on, true);
  ECO.raf = requestAnimationFrame(loop);
}

// テスト用フック
window.__game = { get G() { return G; }, showOverlay, skipPrep, openHeroInspect, renderHud2, finish, placeMaouSame, openCircleWin, showBlockTip, hideBlockTip, update, dig, pokeMonster, openInspect, closeInspect, tryFusion, whiff, placeTrap, startStory, startEndless, buyUpgrade, nextStage,
                  chooseCard, goTitle, openDex, closeDex, countKinds, centerOn, placeMaou, continueGame, getSave, evolveExisting, setSpeed, spawnMonster, draw, drawMini, updateMiniTiles, animate, cam, zoomAt, setFx, FXS, env, setCrt, particles: () => particles };
// ----- サウンド設定（BGM・SE音量／一括ミュート）・iOSのオーディオ解放・UIのタップ音 -----
(() => {
  if (!document.getElementById) return;
  const sync = () => {
    const b = $('volBgm'), s = $('volSe'), m = $('volMute');
    if (b) { b.value = Math.round(Sound.vol.bgm * 100); $('volBgmV').textContent = b.value; }
    if (s) { s.value = Math.round(Sound.vol.se * 100); $('volSeV').textContent = s.value; }
    if (m) { m.textContent = Sound.muted ? '🔈 ミュート解除' : '🔇 一括ミュート'; m.classList.toggle('on', Sound.muted); }
  };
  if ($('volBgm')) $('volBgm').addEventListener('input', e => { Sound.ensure(); Sound.setVol('bgm', e.target.value / 100); sync(); });
  if ($('volSe')) { $('volSe').addEventListener('input', e => { Sound.ensure(); Sound.setVol('se', e.target.value / 100); sync(); }); $('volSe').addEventListener('change', () => (tipRefreshing || Sound.play('pikon'))); }
  if ($('volMute')) $('volMute').addEventListener('click', () => { Sound.ensure(); Sound.setMuted(!Sound.muted); const mb = $('muteBtn'); if (mb) { mb.textContent = Sound.muted ? '♪ OFF' : '♪ ON'; mb.classList.toggle('off', Sound.muted); } sync(); });
  if ($('muteBtn')) $('muteBtn').addEventListener('click', () => setTimeout(sync, 0));
  sync();
  // iOS / iPadOS Safari：最初のタップで AudioContext を確実に起動（タイトル中ならタイトル曲を流す）
  const unlock = () => {
    Sound.ensure();
    if (typeof TT !== 'undefined' && TT.on && !Sound.bgmOn) Sound.startBgm(null, 'title');
  };
  ['pointerdown', 'touchend', 'keydown'].forEach(ev => document.addEventListener(ev, unlock, { capture: true, passive: true }));
  // ボタンをタップした時の「ピコッ」
  document.addEventListener('pointerdown', e => { const b = e.target && e.target.closest && e.target.closest('button'); if (b && !b.dataset.dexid) Sound.play('tap'); }, { capture: true, passive: true });
})();

// ----- 画面の明るさ（輝度）：80〜160%（標準115%）。ダンジョン描画エリアに brightness＋contrast(103%) をかけ、LocalStorageに保存 -----
(() => {
  const STORE = 'dungeonEcoBright_v1', DEF = 115;
  const get = () => { const v = +loadJSON(STORE, DEF); return v >= 80 && v <= 160 ? v : DEF; };
  const apply = v => {
    document.documentElement.style.setProperty('--bright', (v / 100).toFixed(2));
    if (typeof BRIGHT_V !== 'undefined') BRIGHT_V = v / 100;   // 発熱対策：明るさはキャンバスに焼き込む（CSSフィルタは使わない）
    const r = $('brightR'), t = $('brightV'); if (r && +r.value !== v) r.value = v; if (t) t.textContent = v + '%';
    const b = $('brightReset'); if (b) b.disabled = v === DEF;
  };
  apply(get());
  if ($('brightR')) $('brightR').addEventListener('input', e => { const v = Math.round(+e.target.value / 5) * 5; saveJSON(STORE, v); apply(v); });
  if ($('brightReset')) $('brightReset').addEventListener('click', () => { saveJSON(STORE, DEF); apply(DEF); (tipRefreshing || Sound.play('pikon')); });
})();

// 電池が少ない時だけ弾幕を自動OFF（設定は保存しない。充電するか残量が戻れば元に戻す）
const DM_BATT = { low: 0.2, back: 0.25, auto: false };
function dmBattCheck(bt) {
  const lowNow = !bt.charging && bt.level <= DM_BATT.low, okNow = bt.charging || bt.level >= DM_BATT.back;
  if (lowNow && DM.on && !DM_BATT.auto) {
    DM_BATT.auto = true; DM.on = false; DM.list.length = 0; DM.queue.length = 0; DM.heroQ.length = 0; telopHide();
    const q = $('dmQuick'); if (q) q.classList.add('off'); $('dmBtn').textContent = '💬OFF▾'; $('dmBtn').classList.add('off');
    try { msg(`🔋電池残り${Math.round(bt.level * 100)}%：コメント弾幕を自動でOFFにしました（充電すると戻ります）。`); } catch (e) {}
  } else if (okNow && DM_BATT.auto) {
    DM_BATT.auto = false;
    if (loadJSON('dungeonEcoDanmaku_v1', true)) { setDm(true); try { msg('🔌コメント弾幕を元に戻しました。'); } catch (e) {} }
  }
}
try {
  if (navigator.getBattery) navigator.getBattery().then(bt => {
    const f = () => dmBattCheck(bt); f();
    bt.addEventListener('levelchange', f); bt.addEventListener('chargingchange', f);
  }).catch(() => {});
} catch (e) {}
{ const _sd = setDm; setDm = function (on) { DM_BATT.auto = false; return _sd(on); }; }

// 見分け用の小さな印：新種は「★」、亜種は「◆」（頭の上・右寄り）。通常種は無印
{ const _dm = drawMonster; drawMonster = function (m) {
    _dm(m);
    const S = MONSTERS[m.kind]; if (!S || m.dead) return;
    const nm = typeof NM !== 'undefined' && NM[m.kind], sb = S.sub;
    if (!nm && !sb) return;
    const x = Math.round(m.rx) + CS - 7, y = Math.round(m.ry) + 5;
    const ch = nm ? '★' : '◆', col = nm ? (nm.col || '#ffe060') : '#7fe0ff';
    const mk = g => { g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 2.5; g.strokeStyle = 'rgba(0,0,0,0.8)'; g.strokeText(ch, 0, 0); g.fillStyle = col; g.fillText(ch, 0, 0); };
    if (BK.on && stamp(ch + col, x, y, 8, 8, mk, true)) return;   // 電池対策：文字は毎コマ描かず、作り置きを貼る
    ctx.save(); ctx.translate(x, y); mk(ctx); ctx.restore();
  }; }

// 図鑑：未発見の亜種は影絵＋「体型と生まれ方」だけを表示（名前・能力・説明は発見するまで秘密）
function subHintText(id) {
  const S = MONSTERS[id], u = S.sub, g = S.group, T = SUB.types[u.type];
  return u.form > 1
    ? `第${u.form - 1}形態（${EVO[g].name}の${T.name}）が、おなかが満ちた状態で${SUB.growT}秒育つか、つついて進化すると生まれる`
    : `${EVO[g].name}のLv1が生まれる時、まれに（${Math.round(SUB.rate * 100)}%）この体型になる`;
}
const subHidden = id => { const S = MONSTERS[id]; return S && S.sub && !dex.has(id) && !(typeof shopOp === 'function' && shopOp()); };
{ const _dc = dexCard; dexCard = function (id, lv, g) {
    if (!subHidden(id)) return _dc(id, lv, g);
    const T = SUB.types[MONSTERS[id].sub.type];
    return `<button class="dcard off" data-dexid="${id}" style="--gc:${DEX_GCOL[g] || '#aaa'}"><span class="dpic">${iconHTML('sil:' + id, 36)}<i class="dnew">未発見</i></span><span class="dname n2">？？？（${T.name}）</span><span class="dvar"></span></button>`;
  }; }
{ const _dd = dexDetailHTML; dexDetailHTML = function () {
    if (!subHidden(dexSel)) return _dd();
    const S = MONSTERS[dexSel], T = SUB.types[S.sub.type];
    const row = (k, v) => `<div class="drow"><span class="dk">${k}</span><span class="dv">${v}</span></div>`;
    return `<div class="dpv off">${iconHTML('sil:' + dexSel, 96)}<i class="dlock">🔒</i></div><div class="dtx"><h3>？？？？</h3>`
      + row('体型', `${T.name}（第${S.sub.form}形態）`) + row('生まれ方', subHintText(dexSel)) + `<p class="dhint">見つけると名前・能力・説明がわかる</p></div>`;
  }; }

// 勇者テロップの置き場所：下に並んでいる吹き出し（魔王のセリフ）・お知らせ・魔物総合力を測って、重ならない所に置く
//  ・スマホ縦（〜700px）＝いちばん上の、さらに上／それより広い画面・横向き＝魔物総合力とお知らせの間。間が狭ければその上（お知らせより左）
function telopPlace() {
  const vis = id => { const e = document.getElementById(id); if (!e) return null; const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return null; const r = e.getBoundingClientRect(); return r.height > 4 && r.top > innerHeight * 0.45 ? r : null; };
  const st = document.documentElement.style, W = innerWidth, H = innerHeight, tick = vis('ticker'), hud = vis('hud2');
  if (W <= 700 && H > W) { const hc = document.getElementById('hud2');
    // UIサイズ「大」では魔物総合力の札が右のお知らせに届くので、お知らせをその上へずらす
    let hr = 0; if (hud) for (const e of hc.children) { const r = e.getBoundingClientRect(); if (r.width) hr = Math.max(hr, r.right); }
    st.setProperty('--log-up', (hud && hr > W - Math.min(290, W * 0.45) - 8 ? Math.round(hud.height) + 6 : 0) + 'px');
    const log = vis('logPanel'), eco = vis('ecoCombo'); st.setProperty('--stack-b', Math.round(H - Math.min(H, ...[tick, log, hud, eco].filter(Boolean).map(r => r.top)) + 6) + 'px'); return; }
  st.setProperty('--log-up', '0px');   // 縦→横に回した時、縦用のずらしを残さない
  const dk0 = parseFloat(st.getPropertyValue('--dock-h')), dock = isNaN(dk0) ? 90 : Math.max(0, dk0), lp = document.getElementById('logPanel'), R = W - Math.min(290, W * 0.45) - 8 - ((lp && parseFloat(getComputedStyle(lp).right)) || 8);   // お知らせの幅はいつも空けておく（出入りのたびに動かないように）
  let L = 0; if (hud) for (const e of document.getElementById('hud2').children) { const r = e.getBoundingClientRect(); if (r.width) L = Math.max(L, r.right); }
  const gap = R - L - 16 >= 260, l = gap ? L + 8 : H < 520 ? 92 : 8, tl = document.getElementById('heroTelop');
  st.setProperty('--telop-x', Math.round((l + R) / 2) + 'px'); st.setProperty('--telop-w', Math.round(Math.min(640, R - l)) + 'px');
  st.setProperty('--telop-b', Math.round(gap || !hud ? dock + 8 : H - (H > 400 && tick || hud).top + 6) + 'px');
  // 魔王のセリフ：テロップが2行になって届く時だけ、その上へ
  st.setProperty('--tick-b', Math.round(Math.max(hud ? H - hud.top + 10 : dock + 10, gap && tl && tl.classList.contains('show') ? dock + 14 + tl.offsetHeight : 0)) + 'px');
}
setInterval(telopPlace, 400);
// メニュー：OFFになっている設定ボタンは灰色の板にして、ONと見分けやすく
setInterval(() => { const mp = document.getElementById('menuPanel'); if (!mp || !mp.querySelectorAll) return; mp.querySelectorAll('button').forEach(b => b.classList.toggle('isoff', /OFF/.test(b.textContent))); const dq = document.getElementById('dmQuick'); if (dq) dq.classList.toggle('isoff', /OFF/.test(dq.textContent)); }, 400);


// =====================================================================
//  勇者追跡（カメラロックオン）：タップした勇者をカメラが滑らかに自動追尾し、実況コメントが追跡対象に反応する
//   ・カメラは目標座標を毎フレーム差し替えるだけ（既存のLerp補間で滑らかに動く＝軽量）
//   ・手動でドラッグした瞬間／×ボタンで解除。撃破・生還したら同じパーティの生存者へ自動切り替え、全滅で解除
// =====================================================================
const FOLLOW = { h: null, t: 0, ui: 0, prev: {}, cd: {} };
const followEl = (() => {
  if (typeof document === 'undefined' || !document.body || !document.body.appendChild) return null;
  const el = document.createElement('div'); el.id = 'follow';
  el.innerHTML = '<canvas class="ic fic" width="16" height="16"></canvas><div class="fi"><b class="fn"></b><span class="fj"></span><span class="fs"></span><span class="fst"></span></div><button class="fx" title="追跡解除">×</button>';
  document.body.appendChild(el);
  el.querySelector('.fx').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); followOff('button'); });
  return el;
})();
const followName = h => h.pname || h.name;
function followPos(h) {
  if (h.surf && h.surf.ph !== 'gate' && h.surf.ph !== 'gone') return { x: h.surf.px, y: surfPos(h, h.surf) };
  return { x: h.rx ?? h.x * CS, y: h.ry ?? h.y * CS };
}
function followHero(h, quiet) {
  if (!h || h.hp <= 0 || h.escaped) return false;
  const same = FOLLOW.h === h;
  FOLLOW.h = h; FOLLOW.prev = {}; FOLLOW.ui = 0;
  if (!same && !quiet) { Sound.play('pikon'); followTalk('start'); msg(`${h.name}を追跡中（画面をドラッグするか×で解除）`); }
  followPlace(); if (followEl) followEl.classList.add('show');
  return true;
}
function followOff(why) {
  if (!FOLLOW.h) return;
  FOLLOW.h = null;
  if (followEl) followEl.classList.remove('show');
  if (why === 'button') Sound.play('whiff');
}
// 実況コメント：追跡対象の状態に合わせた専用コメント＋既存の見物衆コメント
const FOLLOW_EMON = { danger: 'fight', dead: 'kill', water: 'idleWater', pair: 'crossTalk', cast: 'fight', crystal: 'help', carry: 'carry', home: 'escape' };
function followTalk(kind, cd = 0) {
  const h = FOLLOW.h; if (!h || !DM.on) return;
  const now = nowS(); if (cd && (FOLLOW.cd[kind] || 0) > now) return; FOLLOW.cd[kind] = now + cd;
  const L = FOLLOW_TALK[kind]; if (!L) return;
  const n = followName(h), col = FOLLOW_COLORS[kind] || '#FFFFFF', big = kind === 'danger' || kind === 'cast' || kind === 'crystal' || kind === 'dead' ? 1 : 0;
  for (const t of pickN(L, Math.min(2, L.length))) dmPush(t.replace(/\{n\}/g, n), col, big, 'viewer', true);   // 追跡実況は優先（混雑時も消えない）
  if (FOLLOW_EMON[kind]) viewer(FOLLOW_EMON[kind], 1);
  if (kind === 'danger' || kind === 'cast' || kind === 'crystal' || kind === 'carry') dmMood('pinch', 2);
  if (kind === 'dead' || kind === 'pair') dmMood('hype', 2);
}
// 毎フレーム：カメラの目標を対象へ、状態の変化を検知してコメント
function followTick(dt) {
  let h = FOLLOW.h; if (!h || !G) return;
  if (G.phase !== 'play' && G.phase !== 'prep' && G.phase !== 'clear') { followOff('phase'); return; }
  if (h.hp <= 0 || h.escaped || !G.parties.some(p => p.members.includes(h))) {
    const dead = h.hp <= 0;
    if (dead) followTalk('dead'); else followTalk('home');
    const nx = (h.party ? h.party.members : []).find(o => o !== h && o.hp > 0 && !o.escaped && (o.entered || o.surf));
    if (nx) { FOLLOW.h = null; followHero(nx, true); msg(`追跡を${nx.name}に切り替えた。`); h = nx; }
    else { followOff('wiped'); return; }
  }
  // カメラ（既存の補間に目標だけ渡す）
  const p = followPos(h);
  cam.tx = p.x + CS / 2 - viewW(cam.tz) / 2; cam.ty = p.y + CS / 2 - viewH(cam.tz) / 2; clampCam();
  // 状態の変化を検知
  const pr = FOLLOW.prev, wet = h.entered && isWater(h.x, h.y);
  if (wet && !pr.wet) followTalk('water', 8);
  if (h.cast && !pr.cast) followTalk('cast');
  if (h.crystalSet && !pr.crystal) followTalk('crystal');
  if (h.camp && !pr.camp) followTalk('camp', 10);
  if (h.carrying && !pr.carry) followTalk('carry');
  if (h.entered && (FOLLOW.dangerCk = (FOLLOW.dangerCk || 0) - dt) <= 0) {
    FOLLOW.dangerCk = 0.5;
    if (monstersNear(h.x, h.y, 2, m => m.variant || lvOf(m) >= 4 || m.king).length) followTalk('danger', 12);
  }
  FOLLOW.prev = { wet, cast: !!h.cast, crystal: !!h.crystalSet, camp: !!h.camp, carry: !!h.carrying };
  FOLLOW.ui -= dt; if (FOLLOW.ui <= 0) { FOLLOW.ui = 0.2; followRender(h); }
}
// 画面端の情報（名前・職業・特殊スキル・現在状態）
function heroStateText(h) {
  const st = h.st || {};
  if (h.surf) return h.surf.ph === 'home' ? ['お城へ帰還中', '#c0c0c0'] : h.surf.ph === 'down' ? ['階段を下りている', '#ffe080'] : ['地上を進軍中', '#ffe080'];
  if (h.carrying) return h.tired ? ['魔王が重くて疲れている…', '#9fe8ff'] : ['魔王を連行中！', '#ff4040'];
  if (h.cast) return [`大魔法の詠唱中！（叩け ${h.cast.hits}/${CAST_HITS}）`, '#ff6080'];
  if (h.crystalSet) return ['セーブクリスタル設置中！', '#60c8ff'];
  if (h.digging) return ['通路を探している', '#e0b060'];
  if (h.camp) return ['焚き火で休憩中', '#ffb060'];
  if (isWater(h.x, h.y)) return ['水没（足が遅い）', '#80c8ff'];
  if (h.fleeing) return ['恐怖で逃走中', '#c080ff'];
  if (st.sleep > 0) return ['睡眠', '#a0c0ff'];
  if (st.confuse > 0) return ['混乱', '#ff80ff'];
  if (h.stun > 0) return ['しびれ', '#ffff60'];
  if (st.curse > 0) return ['呪い', '#c060ff'];
  return ['通常', '#a0ffa0'];
}
function followRender(h) {
  if (!followEl) return;
  const [txt, col] = heroStateText(h);
  followEl.querySelector('.fn').textContent = h.name;
  followEl.querySelector('.fj').textContent = `${RANK_TITLES[h.type] ? RANK_TITLES[h.type][h.rank] : ''}　HP ${Math.max(0, Math.ceil(h.hp))}/${h.maxHp}`;
  followEl.querySelector('.fs').textContent = `特殊：${traitText(h)}`;
  const s = followEl.querySelector('.fst'); s.textContent = `状態：${txt}`; s.style.color = col;
  const ic = followEl.querySelector('.fic'); if (ic && ic.dataset.ic !== `hero_${h.type}_${h.rank}`) { ic.dataset.ic = `hero_${h.type}_${h.rank}`; paintIcons(followEl); }
  followPlace();
}
// ゲーム画面の左下（スマホで縮小表示されていても読める大きさ）
function followPlace() {
  if (!followEl || !cv.getBoundingClientRect) return;
  const r = cv.getBoundingClientRect();
  followEl.style.left = Math.round(r.left + 6) + 'px';
  followEl.style.top = Math.round(r.bottom - (followEl.offsetHeight || 64) - 6) + 'px';
  followEl.style.maxWidth = Math.round(Math.max(200, Math.min(320, r.width - 150))) + 'px';
}
// ロックオンマーカー（足元の回転する角括弧＋頭上の▼）
function drawFollowMarker() {
  const h = FOLLOW.h; if (!h || h.hp <= 0) return;
  const p = followPos(h), cx = p.x + CS / 2, cy = p.y + CS / 2, k = 1 + 0.08 * Math.sin(animClock * 6), R = 20 * k, L = 7;
  ctx.save(); ctx.strokeStyle = '#ff3050'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const a = animClock * 1.5 + i * Math.PI / 2, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a + 2.4) * L, y + Math.sin(a + 2.4) * L); ctx.lineTo(x, y); ctx.lineTo(x + Math.cos(a - 2.4) * L, y + Math.sin(a - 2.4) * L); ctx.stroke();
  }
  const by = p.y - 18 - (h.boss ? 10 : 0) + Math.sin(animClock * 5) * 2;
  ctx.fillStyle = '#ff3050'; ctx.beginPath(); ctx.moveTo(cx - 6, by - 6); ctx.lineTo(cx + 6, by - 6); ctx.lineTo(cx, by + 2); ctx.closePath(); ctx.fill();
  ctx.restore();
}
// 右上の勇者HPリストの行をタップ → 追跡
if ($('heroList') && $('heroList').addEventListener) $('heroList').addEventListener('click', e => {
  const row = e.target.closest && e.target.closest('.hr'); if (!row) return;
  const h = (G.roster || [])[+row.dataset.i];
  if (h && h.hp > 0 && !h.escaped) { followHero(h); if (h.entered || h.surf) { const p = followPos(h); cam.tx = p.x - viewW(cam.tz) / 2; cam.ty = p.y - viewH(cam.tz) / 2; clampCam(); } }
});
window.__ftick = dt => followTick(dt);
window.__follow = { FOLLOW, followHero: h => followHero(h), followOff: w => followOff(w), heroStateText: h => heroStateText(h) };
window.__dexPop = id => dexOpenPop(id);

// =====================================================================
//  図鑑の詳細ウィンドウ：生態・行動プレビュー（三窓ワイプ）
//  ① 動き方 ② 捕食・生態 ③ 攻撃・特技 を、各5秒のループで再生（ウィンドウを閉じたら停止）
//  ミニ画面は 6×4マス（1マス24px）。キャラは本編と同じドット絵（charFrame）を使う
// =====================================================================
const PV = { raf: 0, id: null, kind: null, t0: 0, cv: [], prof: null, LOOP: 5, C: 24, speed: 1, zoom: -1, variant: null, time: 0, last: 0 };
// ----- キャラの特徴を、表示する動き・生態・特技に振り分ける -----
function pvProfile(id, kind) {
  if (kind === 'monster') {
    const S = MONSTERS[id], g = S.group, lv = S.lvl || 1;
    const mi = S.aquatic ? S.moveWater || 0.5 : S.moveInt || 0.6;
    const move = { cps: Math.max(0.8, Math.min(4.5, 1.1 / mi)), mode: S.fly ? 'fly' : S.aquatic ? 'swim' : S.mossLike ? 'crawl' : 'walk',
      text: S.fly ? '浮遊：水の上も穴も気にせず進む' : S.aquatic ? (S.amphib ? '水中はスイスイ・陸にも上がれる' : '水中はスイスイ・陸ではのろい') : S.mossLike ? '這い回って養分を土へ運ぶ' : speedLabel(S.moveInt || 0.6) + 'の歩き' };
    let eco;
    if (S.forbidden) eco = S.split ? 'split' : S.storm ? 'storm' : S.manaKeep ? 'manaflood' : S.gen ? 'gen' : 'doomeco';
    else if (S.herb) eco = 'eatMoss';
    else if (S.carn) eco = 'eatBug';
    else if (S.aqHunter) eco = 'eatTad';
    else if (id === 'tadpole' || S.turtle) eco = 'eatMizu';
    else if (S.mossLike || id === 'mizugoke') eco = id === 'manamoss' ? 'carryMana' : 'carry';
    else if (g === 'mana' || S.manaEater) eco = 'absorb';
    else eco = 'rest';
    const ECO_TEXT = { eatMoss: 'コケを食べて満腹→繁殖', eatBug: 'ムシを捕食して増える', eatTad: 'オタマジャクシを捕食', eatMizu: 'ミズゴケを食べて育つ', carry: '養分を運んで土に配る', carryMana: '魔分を運んで土にためる',
      absorb: '魔分ブロックから魔分を吸収', rest: '静かにエネルギーをためる', split: '倒されても分裂して増える', storm: '豪雨と落雷を呼び、水棲系が大繁殖', manaflood: '周りの魔分を最大まで満たす', gen: '養分と魔分を生み出し続ける', doomeco: '近づくものを焼き尽くすオーラ' };
    let atk;
    if (S.thunder || S.storm) atk = 'thunder'; else if (S.charm) atk = 'charm'; else if (S.lure) atk = 'lure'; else if (S.multiBite) atk = 'multibite';
    else if (S.doomAura) atk = 'doom'; else if (S.chaos) atk = 'chaos'; else if (S.split) atk = 'bump'; else if (S.manaKeep || id === 'elemental') atk = 'aura';
    else if (S.regen) atk = 'regen';
    else if (g === 'lizard') atk = lv >= 9 ? 'meteor' : lv >= 6 ? 'flare' : lv >= 3 ? 'breath' : lv >= 2 ? 'double' : 'bite';
    else if (g === 'mana') atk = id === 'element' ? 'magic' : lv >= 9 ? 'blackhole' : lv >= 6 ? 'laser' : lv >= 3 ? 'darkmeteor' : 'slash';
    else if (g === 'aqua') atk = id === 'tadpole' || id === 'mizugoke' ? 'bump' : lv >= 9 ? 'tsunami' : lv >= 3 ? 'maelstrom' : lv >= 2 ? 'sleep' : 'song';
    else if (g === 'turtle') atk = lv >= 9 ? 'tsunami' : lv >= 6 ? 'maelstrom' : 'guard';
    else if (g === 'bug') atk = lv >= 9 ? 'devour' : lv >= 6 ? 'thorns' : lv >= 3 ? 'guard' : 'bite';
    else if (g === 'moss') atk = lv >= 9 ? 'vines' : lv >= 6 ? 'spores' : lv >= 3 ? 'slime' : 'bump';
    else atk = S.range ? 'magic' : 'bite';
    const skill = S.side ? (typeof SIDE_SKILL !== 'undefined' && SIDE_SKILL[id]) || '' : EVO[g] ? EVO[g].skills[lv - 1] : '';
    return { kind, sprite: id, move, eco, ecoText: ECO_TEXT[eco], atk, atkText: skill || '体当たり', foe: 'hero_warrior_0', aquatic: !!S.aquatic };
  }
  const H = HERO_TYPES[id] || {}, a = H.arch || id, role = H.role || 'melee';
  const move = { cps: Math.max(1, Math.min(4.5, 1.1 / (H.moveInt || 0.5))), mode: H.job === 'dragoon' ? 'jump' : (H.moveInt || 0.5) < 0.3 ? 'dash' : 'walk',
    text: H.job === 'dragoon' ? 'ジャンプで段差を飛びこえる' : (H.moveInt || 0.5) < 0.3 ? '素早いダッシュで駆け抜ける' : speedLabel(H.moveInt || 0.5) + 'の歩き（右手法で探索）' };
  let eco = 'treasure', ecoText = '宝箱に寄り道してお宝を拾う';
  if (H.job === 'alchemist') { eco = 'alchemy'; ecoText = '濃い土の養分・魔分を薬に変えて吸い取る'; }
  else if (H.job === 'tamer') { eco = 'tame'; ecoText = '弱い魔物を魅了して手なずける'; }
  else if (H.job === 'exorcist') { eco = 'dispel'; ecoText = '魔物の強化オーラを打ち消す'; }
  else if (H.job === 'inquisitor') { eco = 'immune'; ecoText = '状態異常をはね返して反撃'; }
  else if (role === 'healer') { eco = 'heal'; ecoText = '傷ついた仲間を回復魔法で癒やす'; }
  else if (H.streamer || id === 'listener') { eco = 'listeners'; ecoText = 'リスナーと一緒に盛り上がる'; }
  else if (CAST_ARCH.includes(a)) { eco = 'cast'; ecoText = '強い魔物を見つけると大魔法を詠唱'; }
  let atk = role === 'mage' ? 'fireball' : role === 'ranged' ? 'arrow' : role === 'healer' ? 'staff' : H.boss ? 'spin' : 'slashH';
  if (H.job === 'dragoon') atk = 'jumpstrike';
  const foe = H.job === 'dragoon' ? 'cloud' : H.job === 'exorcist' ? 'demonlord' : 'moss';
  const atkText = { fireball: '射程の先へ火の玉・氷の玉（範囲）', arrow: '離れた所から矢を放つ', staff: '杖で殴る（回復が本業）', spin: 'ボスの大技：周りをまとめて斬る', slashH: '近くの魔物に斬りかかる', jumpstrike: '浮遊する魔物へ必中のジャンプ攻撃' }[atk];
  const U8 = typeof pvUltProfile === 'function' ? pvUltProfile(id) : null;   // 銀河配信神・創世の破壊神：専用モーション
  if (U8) return { kind, sprite: 'hero_' + id + '_0', move: { ...move, text: U8.texts[0] }, eco, ecoText: U8.texts[1], atk, atkText: U8.texts[2], foe, aquatic: false, ult: U8.ult };
  return { kind, sprite: 'hero_' + id + '_0', move, eco, ecoText, atk, atkText, foe, aquatic: false };
}
// 特殊変異を選んだ時の見た目・動きの変化（怪異：速く状態異常／凶禍：巨大な赤黒い衝撃波／堕天：金黒オーラと味方強化／退化：小さく、生態行動2倍）
function pvApplyVariant(P, v) {
  P.v = v || null;
  if (!v || !SPECIAL[v]) return P;
  P.move.cps = Math.min(5.5, P.move.cps * SPECIAL[v].spd);
  if (v === 'taika') { P.small = true; P.ecoMul = 2; }
  P.move.text = `${P.move.text}（${SPECIAL[v].name}：速度×${SPECIAL[v].spd}）`;
  P.atkText = `${P.atkText}／${{ kaii: '状態異常（毒・混乱）を付与', kyoka: '周囲すべてへ巨大な衝撃波・防御貫通', daten: '金黒のオーラで味方の攻撃+25%', taika: '攻撃は弱いが繁殖・養分生成が2倍' }[v]}`;
  if (v === 'taika') P.ecoText = `${P.ecoText}（2倍速・ハート倍増）`;
  return P;
}
// 拡大表示のときの詳しい解説
function pvDetail(P, i) {
  if (i === 0) return `移動速度：${speedLabel(1.1 / P.move.cps)}（約${P.move.cps.toFixed(1)}マス/秒）／${P.move.text}`;
  if (i === 1) return `生態：${P.ecoText}`;
  return `特技：${P.atkText}`;
}
// ----- 描画の部品 -----
function pvSpr(g, id, x, y, f, size = PV.C, flip = false, alpha = 1, v = null) {
  let im = null; try { im = v ? variantFrame(id, f % 2, v) : charFrame(id, f % 2); } catch (e) { im = null; }
  if (!im) return;
  g.globalAlpha = alpha;
  if (flip) { g.save(); g.translate(x + size, y); g.scale(-1, 1); g.drawImage(im, 0, 0, size, size); g.restore(); } else g.drawImage(im, x, y, size, size);
  g.globalAlpha = 1;
}
function pvBg(g, path, water) {
  const C = PV.C;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) {
    const p = path.some(([a, b]) => a === x && b === y), w = water && water.some(([a, b]) => a === x && b === y);
    g.fillStyle = w ? '#1a3a78' : p ? '#1c1612' : ((x + y) & 1 ? '#5a3a1c' : '#4e3218');
    g.fillRect(x * C, y * C, C, C);
    if (!p && !w) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x * C + 5, y * C + 7, 3, 3); g.fillRect(x * C + 15, y * C + 15, 2, 2); }
    if (w) { g.fillStyle = 'rgba(160,210,255,.35)'; g.fillRect(x * C + 3 + ((y * 7 + ((performance.now() / 120) | 0)) % 14), y * C + 6, 6, 2); }
  }
}
const pvTxt = (g, s, x, y, col = '#fff', size = 10) => { g.font = `bold ${size}px monospace`; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = '#000'; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); };
const lerp = (a, b, k) => a + (b - a) * k;
// 主役のドット絵（変異の色・堕天のオーラ・退化の小ささ）
function pvMe(g, P, x, y, f, flip = false, alpha = 1) {
  const C = PV.C, sz = P.small ? 17 : C, off = (C - sz) / 2;
  if (P.v === 'daten') { const p = 0.5 + Math.sin(performance.now() / 200) * 0.2; g.fillStyle = `rgba(255,208,64,${p})`; g.fillRect(x - 3, y + C - 5, C + 6, 4); g.fillStyle = `rgba(0,0,0,${p})`; g.fillRect(x - 1, y + C - 2, C + 2, 3); g.strokeStyle = `rgba(255,208,64,${p * 0.7})`; g.lineWidth = 1; g.strokeRect(x - 4, y - 4, C + 8, C + 8); }
  pvSpr(g, P.sprite, x + off, y + off * 2, f, sz, flip, alpha, P.v);
}
// ① 動き方
function pvMove(g, P, t) {
  const C = PV.C, M = P.move;
  const route = [[0, 1], [1, 1], [2, 1], [3, 1], [3, 2], [4, 2], [5, 2]];
  const water = M.mode === 'swim' || M.mode === 'fly' ? [[2, 1], [3, 1], [3, 2]] : null;
  pvBg(g, route, water);
  if (M.mode === 'jump') { g.fillStyle = '#000'; g.fillRect(3 * C + 2, 1 * C + 2, C - 4, C - 4); }   // 穴
  const span = route.length - 1, dur = Math.min(4.6, span / M.cps), k = Math.min(1, (t % PV.LOOP) / dur);
  const fi = k * span, i = Math.min(span - 1, Math.floor(fi)), f = fi - i;
  let x = lerp(route[i][0], route[i + 1][0], f) * C, y = lerp(route[i][1], route[i + 1][1], f) * C;
  if (M.mode === 'fly') y -= 5 + Math.sin(t * 4) * 3;
  if (M.mode === 'jump' && i >= 2 && i <= 3) y -= Math.sin(f * Math.PI) * 14;
  const onWater = water && water.some(([a, b]) => a === Math.round(x / C) && b === Math.round(y / C));
  if (M.mode === 'crawl' && FXS.on) for (let j = 0; j < 4; j++) { const q = Math.max(0, fi - j * 0.4), ii = Math.min(span - 1, Math.floor(q)), ff = q - ii; g.fillStyle = 'rgba(120,255,120,.5)'; g.fillRect(lerp(route[ii][0], route[ii + 1][0], ff) * C + 10, lerp(route[ii][1], route[ii + 1][1], ff) * C + 18, 3, 3); }
  if (M.mode === 'dash') for (let j = 1; j <= 3; j++) { g.fillStyle = `rgba(255,255,255,${0.25 - j * 0.06})`; g.fillRect(x - j * 6, y + 8, 6, 8); }
  if (M.mode === 'fly') { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + 5, Math.round(lerp(route[i][1], route[i + 1][1], f) * C) + 20, 14, 3); }
  pvMe(g, P, Math.round(x), Math.round(y), (t * 4) | 0, false, onWater && M.mode === 'walk' ? 0.6 : 1);
  pvTxt(g, `${M.cps.toFixed(1)}マス/秒`, 6 * C - 30, 11, '#ffe080', 9);
}
// ② 捕食・生態
function pvEco(g, P, t) {
  const C = PV.C, k = (t * (P.ecoMul || 1)) % PV.LOOP, e = P.eco;
  const wet = ['eatTad', 'eatMizu', 'storm'].includes(e) || P.aquatic;
  pvBg(g, [[0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [2, 1], [3, 1]], wet ? [[0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2]] : null);
  const preyOf = { eatMoss: 'moss', eatBug: 'bug', eatTad: 'tadpole', eatMizu: 'mizugoke' }[e];
  const sx = k < 2 ? lerp(0.3, 2.3, k / 2) : 2.3;
  if (preyOf) {                                   // 獲物に近づいて食べる → ハート → 子が生まれる
    if (k < 2.6) pvSpr(g, preyOf, 3.3 * C, 2 * C, (t * 3) | 0, C);
    pvMe(g, P, sx * C, 2 * C, (t * 4) | 0);
    if (k >= 2.1 && k < 2.6) { g.fillStyle = '#fff'; g.fillRect(3.3 * C + 4, 2 * C + 6, 16, 3); g.fillRect(3.3 * C + 4, 2 * C + 15, 16, 3); pvTxt(g, 'ガブッ', 3.8 * C, 1.8 * C, '#ffe040'); }
    if (k >= 2.6) for (let j = 0; j < 3 * (P.ecoMul || 1); j++) { const hy = 2 * C - (k - 2.6) * 18 - j * 8; g.fillStyle = '#ff70b0'; g.fillRect(sx * C + 4 + j * 7, hy, 5, 5); }
    if (k >= 3.6) { pvSpr(g, P.sprite, 3.6 * C, 2 * C + 6, 0, 16); pvTxt(g, '繁殖！', 4 * C, 1.6 * C, '#ff90d0'); }
    return;
  }
  if (e === 'carry' || e === 'carryMana') {       // 土に養分・魔分を配る
    const col = e === 'carry' ? '#70ff70' : '#c070ff';
    pvMe(g, P, sx * C, 2 * C, (t * 3) | 0);
    for (let j = 0; j < 4; j++) { const a = Math.min(1, Math.max(0, (k - 2 - j * 0.3) / 0.8)); g.globalAlpha = a; g.fillStyle = col; g.fillRect((2 + j) * C + 6, 3 * C + 6, C - 12, C - 12); }
    g.globalAlpha = 1; if (k > 2.2) pvTxt(g, e === 'carry' ? '養分+' : '魔分+', 4 * C, 3.6 * C, col);
    return;
  }
  if (e === 'absorb' || e === 'manaflood' || e === 'gen' || e === 'doomeco' || e === 'rest') {   // 魔分ブロックを吸う／生み出す
    g.fillStyle = '#7a30b0'; g.fillRect(4 * C + 2, 1 * C + 2, C - 4, C - 4); g.fillStyle = '#d090ff'; g.fillRect(4 * C + 8, 1 * C + 8, 8, 8);
    pvMe(g, P, 2 * C, 2 * C, (t * 3) | 0);
    const out = e === 'gen' || e === 'manaflood';
    for (let j = 0; j < 6; j++) { const q = ((k * 0.8 + j / 6) % 1); const x0 = out ? 2.5 : 4.5, x1 = out ? 4.5 : 2.5; g.fillStyle = e === 'gen' && j % 2 ? '#70ff70' : '#d070ff'; g.fillRect(lerp(x0, x1, q) * C, lerp(out ? 2.4 : 1.5, out ? 1.5 : 2.4, q) * C, 3, 3); }
    if (e === 'doomeco') { g.strokeStyle = `rgba(255,60,60,${0.6 - (k % 1) * 0.6})`; g.lineWidth = 2; const r = (k % 1) * 30 + 6; g.strokeRect(2.5 * C - r, 2.5 * C - r, r * 2, r * 2); }
    pvTxt(g, out ? '生成！' : e === 'rest' ? 'ためる…' : '吸収！', 3.5 * C, 1 * C - 6 + 18, '#e0a0ff');
    return;
  }
  if (e === 'split') { const n = k < 2 ? 1 : k < 3.5 ? 2 : 4; for (let j = 0; j < n; j++) pvSpr(g, P.sprite, (1.6 + j * 0.9) * C, 2 * C + (j % 2) * 4, (t * 3) | 0, n > 1 ? 18 : C); pvTxt(g, n > 1 ? `分裂×${n}` : '…', 3 * C, 1.5 * C, '#c0fff0'); return; }
  if (e === 'storm') { pvSpr(g, P.sprite, 1.5 * C, 1 * C, (t * 3) | 0, C); for (let j = 0; j < 14; j++) { g.fillStyle = 'rgba(150,200,255,.7)'; g.fillRect((j * 37) % 144, ((j * 23 + k * 120) % 96), 1, 6); } if ((k * 3 | 0) % 3 === 0) { g.fillStyle = '#fff060'; g.fillRect(4 * C + 10, 0, 3, 2 * C); } for (let j = 0; j < Math.min(4, k | 0); j++) pvSpr(g, 'lore', (2.5 + j * 0.8) * C, 2 * C + 4, 0, 16); pvTxt(g, '水棲系が大繁殖', 3 * C, 3.7 * C, '#80c0ff'); return; }
  // 勇者の行動
  const H = P.sprite;
  if (e === 'heal' || e === 'listeners') {
    pvSpr(g, H, 1 * C, 2 * C, (t * 3) | 0, C); pvSpr(g, e === 'listeners' ? 'hero_listener_0' : 'hero_warrior_0', 3 * C, 2 * C, 0, C);
    if (k > 1.2 && k < 3.5) { for (let j = 0; j < 4; j++) { g.fillStyle = e === 'heal' ? '#70ff90' : '#ffd84a'; g.fillRect(3 * C + 4 + j * 5, 2 * C - (k - 1.2) * 14 - j * 3, 4, 4); } pvTxt(g, e === 'heal' ? '+HP' : '盛り上がり！', 3.5 * C, 1.4 * C, e === 'heal' ? '#80ff90' : '#ffd84a'); }
    return;
  }
  if (e === 'alchemy') {
    for (let j = 0; j < 3; j++) { const a = k < 1.5 ? 1 : Math.max(0.2, 1 - (k - 1.5) / 1.5); g.fillStyle = `rgba(120,255,120,${a})`; g.fillRect((2 + j) * C + 4, 1 * C + 4, C - 8, C - 8); }
    pvSpr(g, H, 2 * C, 2 * C, (t * 3) | 0, C);
    if (k > 3) { g.fillStyle = '#80ffc0'; g.fillRect(3.2 * C, 2.2 * C, 8, 12); g.fillStyle = '#fff'; g.fillRect(3.2 * C + 2, 2.2 * C - 3, 4, 3); pvTxt(g, '薬に変換', 3.5 * C, 1.8 * C, '#80ffc0'); }
    return;
  }
  if (e === 'tame') { pvSpr(g, H, 1 * C, 2 * C, (t * 3) | 0, C); pvSpr(g, 'bug', 3.5 * C, 2 * C, (t * 3) | 0, C, k > 2.5); if (k > 1.5) { g.fillStyle = '#ff90d0'; g.fillRect(lerp(2, 3.6, Math.min(1, (k - 1.5))) * C, 2 * C + 4, 6, 6); } if (k > 2.5) pvTxt(g, '魅了！', 4 * C, 1.6 * C, '#ff90d0'); return; }
  if (e === 'dispel') { pvSpr(g, H, 1 * C, 2 * C, (t * 3) | 0, C); pvSpr(g, 'demonlord', 3.5 * C, 2 * C, 0, C); if (k < 2.5) { g.strokeStyle = 'rgba(255,200,60,.8)'; g.lineWidth = 2; g.strokeRect(3.5 * C - 4, 2 * C - 4, C + 8, C + 8); } else { g.strokeStyle = `rgba(255,255,255,${1 - (k - 2.5) / 2.5})`; g.lineWidth = 3; const r = (k - 2.5) * 20; g.strokeRect(1.5 * C - r, 2.5 * C - r, r * 2, r * 2); pvTxt(g, 'ディスペル', 3 * C, 1.4 * C, '#fff'); } return; }
  if (e === 'immune') { pvSpr(g, H, 2 * C, 2 * C, 0, C); const q = (k % 1.6) / 1.6; g.fillStyle = '#c070ff'; g.fillRect(lerp(5, 3, q) * C, 2.3 * C, 6, 6); if (q > 0.85) pvTxt(g, '無効！反撃', 3 * C, 1.6 * C, '#ffe0e0'); return; }
  if (e === 'cast') { pvSpr(g, H, 2 * C, 2 * C, (t * 3) | 0, C); const r = Math.min(1, k / 3.5) * 22; g.strokeStyle = '#c080ff'; g.lineWidth = 2; g.beginPath(); g.arc(2.5 * C, 3 * C - 2, r, 0, Math.PI * 2); g.stroke(); pvTxt(g, k < 3.5 ? '詠唱中…' : '大魔法！', 3.5 * C, 1.4 * C, '#e0a0ff'); return; }
  // treasure
  g.fillStyle = '#a06020'; g.fillRect(4 * C + 3, 2 * C + 8, C - 6, C - 10); g.fillStyle = '#ffd040'; g.fillRect(4 * C + 9, 2 * C + 12, 6, 4);
  pvSpr(g, H, (k < 2.5 ? lerp(0.5, 3, k / 2.5) : 3) * C, 2 * C, (t * 4) | 0, C);
  if (k > 2.8) { g.fillStyle = '#ffe060'; g.fillRect(4 * C + 8, 2 * C - (k - 2.8) * 14, 6, 6); pvTxt(g, 'お宝！', 4 * C, 1.4 * C, '#ffe060'); }
}
// ③ 攻撃・特技
function pvAtk(g, P, t) {
  const C = PV.C, k = t % PV.LOOP, a = P.atk, hit = k > 2.2 && k < 3.2;
  pvBg(g, [[0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2]], a === 'tsunami' || a === 'maelstrom' ? [[2, 2], [3, 2], [4, 2]] : null);
  const me = [1 * C, 2 * C], foe = [5 * C - 4, 2 * C];
  const shake = hit ? ((k * 40) | 0) % 2 * 2 : 0;
  pvSpr(g, P.foe, foe[0] + shake, foe[1], 0, C, true, hit ? 0.7 : 1);
  pvMe(g, P, me[0] + (a === 'slashH' || a === 'bite' || a === 'double' || a === 'multibite' || a === 'spin' || a === 'bump' ? (k > 1.5 && k < 3.3 ? 2.2 * C : 0) : 0), me[1] - (a === 'jumpstrike' && k > 1.4 && k < 2.6 ? Math.sin((k - 1.4) / 1.2 * Math.PI) * 26 : 0), (t * 4) | 0);
  const ph = Math.max(0, Math.min(1, (k - 1.5) / 0.8));
  const line = (col, w) => { g.fillStyle = col; g.fillRect(me[0] + C, me[1] + 12 - w / 2, (foe[0] - me[0] - C) * ph + 4, w); };
  const burst = (col, r) => { if (!hit) return; g.fillStyle = col; for (let j = 0; j < 8; j++) { const ang = j / 8 * 6.28; g.fillRect(foe[0] + 12 + Math.cos(ang) * r * (k - 2.2) * 2, foe[1] + 12 + Math.sin(ang) * r * (k - 2.2) * 2, 4, 4); } };
  const label = s => { if (k > 1.4 && k < 3.6) pvTxt(g, s, 3 * C, 1.1 * C, '#ffe080', 11); };
  switch (a) {
    case 'breath': case 'flare': if (k > 1.5 && k < 3.3) { line('rgba(255,90,20,.85)', a === 'flare' ? 18 : 10); line('rgba(255,230,120,.9)', 4); } burst('#ff8020', 10); label(a === 'flare' ? 'メガブレイズ！' : '炎ブレス！'); break;
    case 'meteor': case 'darkmeteor': { const fy = lerp(-24, foe[1], Math.min(1, Math.max(0, (k - 1.4) / 0.8))); if (k > 1.4 && k < 2.3) { g.fillStyle = a === 'meteor' ? '#ff7020' : '#a040ff'; g.fillRect(foe[0] + 4, fy, 16, 16); } burst(a === 'meteor' ? '#ffb030' : '#c060ff', 12); label(a === 'meteor' ? 'メテオブレス！' : 'ダークメテオ！'); break; }
    case 'laser': if (k > 1.5 && k < 3) { line('#b040ff', 8); line('#ffffff', 2); } burst('#c060ff', 8); label('貫通レーザー！'); break;
    case 'blackhole': if (k > 1.5) { for (let j = 0; j < 10; j++) { const ang = j / 10 * 6.28 + k * 6, r = 18 * (1 - ((k * 0.7 + j / 10) % 1)); g.fillStyle = j % 2 ? '#e0a0ff' : '#5a1a9a'; g.fillRect(foe[0] + 12 + Math.cos(ang) * r, foe[1] + 12 + Math.sin(ang) * r, 3, 3); } } label('ブラックホール！'); break;
    case 'thunder': if ((k > 1.6 && k < 1.9) || (k > 2.4 && k < 2.7)) { g.fillStyle = '#fff060'; g.fillRect(foe[0] + 10, 0, 4, foe[1] + 12); g.fillRect(foe[0] + 4, foe[1] - 10, 8, 3); } burst('#fff060', 10); label('雷撃！'); break;
    case 'charm': for (let j = 0; j < 3; j++) { const q = Math.min(1, Math.max(0, (k - 1.4 - j * 0.3))); if (q > 0 && q < 1) { g.fillStyle = '#ff70c0'; g.fillRect(lerp(me[0] + C, foe[0], q), me[1] + 6 + j * 4, 6, 5); } } if (k > 2.6) pvTxt(g, '魅了→同士討ち', 3 * C, 1.1 * C, '#ff90d0', 11); break;
    case 'lure': { g.fillStyle = (k * 4 | 0) % 2 ? '#fff080' : '#c0a020'; g.fillRect(me[0] + 14, me[1] - 6, 5, 5); const fx2 = k > 1 && k < 2.4 ? -lerp(0, 1.8 * C, (k - 1) / 1.4) : k >= 2.4 ? -1.8 * C : 0; g.clearRect(0, 0, 0, 0); pvSpr(g, P.foe, foe[0] + fx2, foe[1], 0, C, true); if (k > 2.4 && k < 3.4) pvTxt(g, 'クリティカル！', 3 * C, 1.1 * C, '#ffe040', 11); break; }
    case 'multibite': case 'double': for (let j = 0; j < (a === 'double' ? 2 : 3); j++) { const s = 2.2 + j * 0.3; if (k > s && k < s + 0.25) { g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath(); g.arc(foe[0] + 12, foe[1] + 12, 12, -1 + j, 0.6 + j); g.stroke(); } } label(a === 'double' ? '疾風二連撃！' : '連続噛みつき！'); break;
    case 'doom': case 'chaos': case 'aura': case 'song': case 'sleep': case 'spores': case 'regen': {
      const col = { doom: '#ff3030', chaos: '#c060ff', aura: '#ffe080', song: '#ff90d0', sleep: '#a0c0ff', spores: '#b0ff90', regen: '#70ff90' }[a];
      for (let j = 0; j < 3; j++) { const r = ((k * 0.8 + j / 3) % 1) * 44; g.strokeStyle = col; g.globalAlpha = 1 - r / 44; g.lineWidth = 2; g.strokeRect(me[0] + 12 - r, me[1] + 12 - r, r * 2, r * 2); }
      g.globalAlpha = 1;
      if (a === 'sleep' && k > 2.2) pvTxt(g, 'Zzz', foe[0] + 12, foe[1] - 2, '#a0c0ff');
      if (a === 'chaos' && k > 2.2) pvTxt(g, '混乱・鈍足・呪い', 3 * C, 1.1 * C, '#d080ff', 10);
      label({ doom: '終焉のオーラ！', aura: '強化オーラ！', song: '応援の歌♪', sleep: '睡眠音波！', spores: '癒やしの胞子', regen: '自己再生', chaos: '' }[a] || ''); break; }
    case 'maelstrom': case 'tsunami': for (let j = 0; j < 6; j++) { const x = a === 'tsunami' ? lerp(-20, 160, ((k - 1) / 2.5)) - j * 6 : foe[0] + 12 + Math.cos(k * 6 + j) * 14; g.fillStyle = 'rgba(120,190,255,.85)'; g.fillRect(x, (a === 'tsunami' ? 2 * C - 10 + j * 5 : foe[1] + 12 + Math.sin(k * 6 + j) * 10), 6, 4); } label(a === 'tsunami' ? '津波！' : '大渦巻き！'); break;
    case 'guard': case 'thorns': g.strokeStyle = '#ffd040'; g.lineWidth = 2; g.strokeRect(me[0] - 3, me[1] - 3, C + 6, C + 6); if (a === 'thorns' && hit) pvTxt(g, '反射！', foe[0], foe[1] - 4, '#ffe040'); label(a === 'guard' ? '鉄壁ガード＆挑発' : 'トゲで反射'); break;
    case 'devour': if (k > 1.5 && k < 3) { const q = (k - 1.5) / 1.5; pvSpr(g, P.foe, lerp(foe[0], me[0] + C, q), foe[1], 0, C, true, 1 - q * 0.5); } label('吸い寄せて丸かじり！'); break;
    case 'vines': case 'slime': for (let j = 0; j < 4; j++) { g.fillStyle = a === 'vines' ? '#2a9a30' : '#e0c040'; g.fillRect(me[0] + C + j * 18 * ph, me[1] + 18, 12, 4); } if (hit) pvTxt(g, a === 'vines' ? '拘束！' : '鈍足！', foe[0] + 12, foe[1] - 2, '#b0ff90'); label(a === 'vines' ? 'ツタで拘束' : '粘液トラップ'); break;
    case 'magic': case 'fireball': case 'arrow': { const q = Math.max(0, Math.min(1, (k - 1.5) / 0.7)); if (k > 1.5 && k < 2.2) { g.fillStyle = a === 'arrow' ? '#e0c080' : a === 'magic' ? '#80e0ff' : '#ff8030'; g.fillRect(lerp(me[0] + C, foe[0], q), me[1] + 10, a === 'arrow' ? 10 : 7, a === 'arrow' ? 2 : 7); } burst(a === 'arrow' ? '#ffffff' : a === 'magic' ? '#80e0ff' : '#ffb040', a === 'arrow' ? 4 : 10); label(a === 'arrow' ? '矢を放つ' : a === 'magic' ? '範囲魔法！' : '火の玉！'); break; }
    case 'jumpstrike': if (hit) { g.fillStyle = '#c0d0ff'; g.fillRect(foe[0] + 10, foe[1] - 20, 4, 30); } label('ジャンプ攻撃！'); break;
    case 'spin': if (hit) { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(me[0] + 2.2 * C + 12, me[1] + 12, 20, k * 10, k * 10 + 4); g.stroke(); } label('大旋風斬り！'); break;
    case 'staff': case 'slashH': case 'bite': case 'slash': case 'bump': default:
      if (hit) { g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath(); g.moveTo(foe[0] + 2, foe[1] + 2); g.lineTo(foe[0] + 22, foe[1] + 22); g.stroke(); }
      label(a === 'bite' ? '噛みつき' : a === 'bump' ? '体当たり' : '斬りかかる');
  }
  if (P.v === 'kaii' && hit) { for (let j = 0; j < 6; j++) { g.fillStyle = j % 2 ? '#c060ff' : '#60ff80'; g.fillRect(foe[0] + 4 + (j * 7) % 20, foe[1] - 4 - ((k * 30 + j * 9) % 18), 3, 3); } pvTxt(g, '毒・混乱！', foe[0] + 8, foe[1] + C + 10, '#d080ff', 10); }
  if (P.v === 'kyoka' && k > 2.1 && k < 3.4) { for (let j = 0; j < 3; j++) { const r = ((k - 2.1) * 40 + j * 12) % 50; g.strokeStyle = j % 2 ? 'rgba(20,0,0,.9)' : 'rgba(255,32,48,.9)'; g.lineWidth = 4; g.strokeRect(foe[0] + 12 - r, foe[1] + 12 - r, r * 2, r * 2); } pvTxt(g, '範囲衝撃波！', 3 * C, 3.7 * C, '#ff4040', 11); }
  if (P.v === 'daten') { pvSpr(g, 'bug', 0.1 * C, 0.6 * C, 0, 18); pvTxt(g, 'ATK↑', 0.6 * C, 0.55 * C, '#ffd040', 9); }
  if (hit && k < 2.6) pvTxt(g, String(Math.round(10 + (PV.id || '').length * 7)), foe[0] + 12, foe[1] - 6 - (k - 2.2) * 20, '#ff6060', 11);
}
// ----- ループ -----
function pvFrame() {
  PV.raf = 0;
  const pop = document.getElementById('dexPop');
  if (!dexOpen || !pop || !pop.classList.contains('show') || !PV.prof || !PV.cv[0] || !PV.cv[0].isConnected) { pvStop(); return; }
  const now = performance.now(); PV.time += Math.min(0.1, (now - (PV.last || now)) / 1000) * PV.speed; PV.last = now;   // スロー再生（0.5x）は時間の進みが半分＝1ループ10秒
  const t = PV.time;
  for (let i = 0; i < 3; i++) {
    if (PV.zoom >= 0 && PV.zoom !== i) continue;                 // 拡大表示中はその窓だけ描く
    const cv = PV.cv[i], g = cv.getContext('2d'); if (!g) continue;
    g.imageSmoothingEnabled = false; g.clearRect(0, 0, cv.width, cv.height);
    try { if (PV.prof.ult) pvUlt(g, PV.prof, t, i); else [pvMove, pvEco, pvAtk][i](g, PV.prof, t); } catch (e) { /* 描画できない種類は空のまま */ }
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, cv.height - 3, cv.width, 3);
    g.fillStyle = '#ffd84a'; g.fillRect(0, cv.height - 3, cv.width * ((t % PV.LOOP) / PV.LOOP), 3);   // 5秒周期のプログレスバー
  }
  PV.raf = requestAnimationFrame(pvFrame);
}
function pvStart(id, kind) {
  pvStop();
  const box = document.getElementById('dexPv'); if (!box) return;
  PV.id = id; PV.kind = kind; PV.prof = pvApplyVariant(pvProfile(id, kind), kind === 'monster' ? PV.variant : null); PV.t0 = performance.now(); PV.time = 0; PV.last = 0;
  PV.cv = [...box.querySelectorAll('canvas')];
  const cap = box.querySelectorAll('.pvcap'); const P = PV.prof;
  if (cap[0]) cap[0].textContent = P.move.text; if (cap[1]) cap[1].textContent = P.ecoText; if (cap[2]) cap[2].textContent = P.atkText;
  pvLayout();
  PV.raf = requestAnimationFrame(pvFrame);
}
function pvStop() { if (PV.raf) cancelAnimationFrame(PV.raf); PV.raf = 0; PV.prof = null; PV.cv = []; }
const dexPvHTML = () => `<div class="pvbox"><div class="pvhead"><b>生態・行動プレビュー</b><span class="pvsp"><button data-act="pvspeed:1" class="${PV.speed === 1 ? 'on' : ''}">通常 (1.0x)</button><button data-act="pvspeed:0.5" class="${PV.speed === 0.5 ? 'on' : ''}">スロー (0.5x)</button></span></div>
  <div class="dexpv3" id="dexPv">${['① 動き方', '② 捕食・生態', '③ 攻撃・特技'].map((l, i) => `<div class="pvwin" data-act="pvzoom:${i}" title="タップで拡大／もう一度タップで戻る"><b>${l}</b><canvas width="144" height="96"></canvas><small class="pvcap"></small></div>`).join('')}</div>
  <div class="pvdesc" id="pvDesc"></div></div>`;
// 拡大表示の切り替え（短いタップ）
function pvLayout() {
  const box = document.getElementById('dexPv'), desc = document.getElementById('pvDesc'); if (!box) return;
  box.classList.toggle('zoom', PV.zoom >= 0);
  box.querySelectorAll('.pvwin').forEach((w, i) => w.classList.toggle('zoomed', PV.zoom === i));
  if (desc) desc.innerHTML = PV.zoom >= 0 && PV.prof ? `<p>${pvDetail(PV.prof, PV.zoom)}</p><button data-act="pvzoom:-1">◀ 三窓表示に戻る</button>` : '';
}
function pvZoom(i) { PV.zoom = PV.zoom === i || i < 0 ? -1 : i; pvLayout(); Sound.play('card'); }
function pvSpeed(v) { PV.speed = v; document.querySelectorAll('.pvsp button').forEach(b => b.classList.toggle('on', +b.dataset.act.split(':')[1] === v)); Sound.play('card'); }
// 派生・変異個体を選ぶ：上の画像・名前・ステータスと三窓ワイプが変異種仕様に切り替わる
function pvVariant(v) {
  PV.variant = v || null;
  const el = document.getElementById('dexDetail'); if (!el) return;
  const sc = document.getElementById('dexPopBody') || el, st = sc.scrollTop;
  el.innerHTML = dexDetailHTML(); paintIcons(el); sc.scrollTop = st;
  const dd = DEX.find(e => e.id === PV.id); if (dd) pvStart(PV.id, dd.kind);
  Sound.play('card');
}
function pvReset() { PV.speed = 1; PV.zoom = -1; PV.variant = null; }


// =====================================================================
//  タイトル画面（ポップなロゴ・立体ボタン・にぎやか群衆＆タップギミック）
//  ＋ 横スライド・カルーセル式のモード選択
//   ・画面いっぱいの固定レイヤー（#title）。表示中は裏のダンジョン描画を止める
//   ・群衆は作り置き済みのドット絵（charFrame / variantFrame）を拡大して描くだけ
//   ・セリフと弾幕は既存データ（DM_MON・HERO_DATA・MAOU_LINES・EMON_COMMENTS）からそのまま引用
// =====================================================================
const GAME_VERSION = 'Ver.3.5.0';
const STORE_INBOX = 'dungeonEcoInbox_v1';
const titleEl = $('title');
const TT = {
  on: false, view: 'top', idx: 0, modes: [], crowd: [], bubbles: [], dms: [], raf: 0, last: 0,
  cv: null, ctx: null, w: 0, h: 0, dpr: 1, ambT: 2.5, hopT: 1, seedShown: false, drag: null, modal: null, cw: 300,
};
const TT_SE = ['pikon', 'birth', 'hatch', 'card', 'alert', 'trap'];
const ttq = sel => titleEl.querySelector ? titleEl.querySelector(sel) : null;
const ttqa = sel => titleEl.querySelectorAll ? [...titleEl.querySelectorAll(sel)] : [];

// ----- 受信BOX：アップデートのお知らせ（これまでに実装した内容） -----
const TT_INBOX = [
  { id: 'v350', title: '3大カテゴリー・組み合わせコンボ40種・イベント「狂乱・降臨戦」', body: 'モード選択が「表ストーリー」「裏ストーリー」「イベントストーリー」の3つのタブに分かれました。裏ストーリーのデッキに指定のキャラを同時に編成すると、全40種の組み合わせコンボが自動発動します。イベントストーリーでは全12種の狂乱・降臨戦に挑戦でき、初回クリアで狂乱ユニットがスカウトされ、裏ストーリーのデッキで使えるようになります。' },
  { id: 'v340', title: '裏ストーリー『魔王のくせになまいきだ。』登場', body: '立場が逆転！王国軍の軍師となって、図鑑で出会った勇者・配信者から最大10体のデッキを編成し、生意気な魔王のダンジョンへ送り込みます。10分以内に魔王を地上のお城まで連行すれば階層クリア。クリアごとに王国軍・3択カードガチャ（全120種）で強化しながら、B1Fから無限の階層を目指しましょう。王国財務・再出撃クールダウン・王国魔導砲・神の指揮棒・神の奇跡も使えます。' },
  { id: 'v330', title: '第四編「大配信時代・異世界侵攻編」追加', body: '第三編クリアで第四編が解放。配信者勇者61名が登録者数に応じたリスナー（応援団）を連れて侵攻します。リスナーは推しをかばい、投げ銭で回復・強化。画面上部の「応援 vs 実況民」ゲージに合わせて、応援弾幕と実況民弾幕が対立して流れます。' },
  { id: 'v320', title: '全3編キャンペーン！伝説の勇者・上位変異が登場', body: 'ストーリーが第一編「地下迷宮防衛編」・第二編「魔界深淵侵攻編」・第三編「神界最終決戦編」の全3編（各8章）に。章・ステージを選んで遊べます。第二編からは深淵変異、第三編からは神威変異が出現し、終盤には伝説の勇者（2回行動・範囲オーラ・属性結界）が攻めてきます。図鑑には初登場した編が記録されます。画面は全画面レイアウトになり、UIサイズも変えられます。' },
  { id: 'v310', title: '全8章になりました・魔界新聞・進化ツリー図鑑', body: 'ストーリーが全8章に。第3章からは封印された異常種（赤く光るブロック）が眠っています。章が進むほど勇者は大魔法・壁掘り・セーブクリスタルを使いこなします。リザルトは「週刊魔界新聞」に、図鑑は進化ツリーになりました。焚き火は魔水かツルハシ3回で消せます。勇者の落とし物を魔物が拾うと強くなります。' },
  { id: 'v300', title: '天候・水循環・魔法陣ランク・古代の宝箱・ツルハシ変更', body: 'たまに天候が変わります（快晴・恵みの雨・日照り・赤い月）。魔水は蒸発して天井で結露し、雨になって落ちます。魔法陣は魔分が青天井になり、30／80／150／300／500でランクが上がります。土の奥の光るブロックには古代の宝箱・化石・謎の卵が眠っています（盗賊も狙ってきます）。' },
  { id: 'v290', title: '勇者が手強くなりました', body: '大魔法の詠唱（ツルハシで3回叩くと中断）、光の精霊と蘇生、壁掘り、竜特攻、セーブクリスタル（叩いて壊せる）。遠くの重要イベントは右下のワイプ画面でお知らせします。' },
  { id: 'v280', title: 'タイトル画面とモード選択を新しくしました', body: 'キャラをタップすると跳ねてしゃべります。モードは左右スワイプで選べます。突然変異ハント編が遊べるようになりました（異常種の発生率3倍）。' },
  { id: 'v270', title: '異常種（突然変異）・間引き・養分の拡散', body: '魔水・過密・高濃度の土から、まれに異常種が生まれます。✂間引きで魔物を土に還せます。孤立させた土は養分がたまり続けます。' },
  { id: 'v260', title: '勇者のセリフを見やすくしました', body: '金色の文字＋黒い縁取り、黒い半透明の吹き出しで表示します。' },
  { id: 'v250', title: 'スマホのタッチ操作を改善', body: 'タップは指を離したときに掘ります。0.25秒止めてからなぞると連続掘り、そのまま動かすと画面移動です。' },
  { id: 'v240', title: '環境ギミックを追加', body: 'マグマと蒸気、埋め戻し、混乱、呪いのトーテム、ひび割れ岩盤、勇者のキャンプ、魔王タップなど。' },
];
const inboxRead = () => { const v = loadJSON(STORE_INBOX, []); return Array.isArray(v) ? v : []; };
const inboxUnread = () => { const r = inboxRead(); return TT_INBOX.filter(m => !r.includes(m.id)).length; };

// ----- 実績（保存済みの記録から毎回計算する） -----
// 変異コレクター：6カテゴリ（変異種＝蒼紅金・深淵・神威のどれか／怪異／凶禍／堕天／退化／禁断合体）
function ttVarCats(vKinds) {
  let n = ['aqua', 'fury', 'gold', 'abyss', 'holy'].some(v => vKinds.has(v)) ? 1 : 0;
  for (const k of ['kaii', 'kyoka', 'daten', 'taika']) if (vKinds.has(k)) n++;
  if (DEX.some(d => d.forbidden && dex.has(d.id))) n++;
  return n;
}
function ttAchievements() {
  let vTotal = 0; const vKinds = new Set();
  for (const k in variantStore) for (const v in variantStore[k]) { vTotal += variantStore[k][v] || 0; if (variantStore[k][v]) vKinds.add(v); }
  const sv = getSave(), best = getBest(), hunt = getHuntBest();
  return [
    { name: 'はじめての発見', need: '図鑑に10種登録', cur: dex.size, max: 10 },
    { name: '魔界の博物学者', need: '図鑑に50種登録', cur: dex.size, max: 50 },
    { name: '生態系の支配者', need: `図鑑をすべて登録（${DEX.length}種）`, cur: dex.size, max: DEX.length },
    { name: '物語は続く', need: 'ストーリーを第2章まで進める', cur: sv ? sv.chapter + 1 : 0, max: 2 },
    { name: '深淵の門番', need: 'エンドレスで10ウェーブ耐える', cur: best, max: 10 },
    { name: '深淵の主', need: 'エンドレスで30ウェーブ耐える', cur: best, max: 30 },
    { name: '突然変異', need: '異常種を1体発見', cur: vTotal, max: 1 },
    { name: '変異コレクター', need: '変異種・怪異種・凶禍種・堕天種・退化種・禁断合体種をすべて発見', cur: ttVarCats(vKinds), max: 6 },
    { name: '変異ハンター', need: '異常種を合計20体発見', cur: vTotal, max: 20 },
    { name: 'ハントの達人', need: '突然変異ハント編で10000点', cur: hunt, max: 10000 },
    { name: '生態系の創造主', need: '第五編「聖域の崩壊・神々の黄昏（ラグナロク）」を制覇', cur: e5TitleGot() ? 1 : 0, max: 1 },
  ];
}

// ----- モード一覧（既存モードに対応。お題パズル編は準備中） -----
// 3大カテゴリー：表ストーリー（防衛編）／裏ストーリー（魔王のくせになまいきだ。）／イベントストーリー（狂乱・降臨戦）
const TT_CATS = [{ id: 'omote', icon: '🛡️', name: '表ストーリー', sub: '防衛編' }, { id: 'ura', icon: '👑', name: '裏ストーリー', sub: '魔王のくせになまいきだ。' }, { id: 'event', icon: '🔥', name: 'イベントストーリー', sub: '狂乱・降臨戦' }, { id: 'shin', icon: '⚡', name: '新ストーリー', sub: '反逆の魔王種！復活のM' }];
function ttModes() {
  const all = ttModesAll(), cat = TT.cat || 'omote';
  return all.filter(m => (m.cat || 'omote') === cat);
}
function ttModesAll() {
  const sv = getSave();
  const m = [];
  if (sv) m.push({ id: 'continue', name: 'つづきから', sub: `${EDITIONS[sv.ed].name} ${ED_DATA[sv.ed].chapters[sv.chapter].name.split(' ')[0]}から・${DIFFICULTIES[sv.diff].name}`, theme: 'cont',
    icons: ['maou', 'chr:' + evoSpecies('lizard'), 'chr:' + evoSpecies('mana')], desc: ['オートセーブした章の最初から再開', '種族の進化・ポイントは引き継ぎ'], banner: '前回の続きから再開できるぞ！', rec: `到達：${EDITIONS[sv.ed].name} ${ED_DATA[sv.ed].chapters[sv.chapter].name}` });
  // 全3編：編ごとのカード（▶で「章・ステージ選択」を開く）
  const ED_ICONS = [['chr:moss', 'maou', 'hero_warrior_0'], ['var:dragon|abyss', 'var:demonlord|abyss', 'hero_L1_0'], ['var:dragon|holy', 'var:kraken|holy', 'hero_L4_0'], ['hero_s1_0', 'hero_s61_0', 'hero_listener_0'], ['var:dragon|kyoka', 'chr:cloud', 'hero_seraphim_0']];
  EDITIONS.forEach((E, e) => {
    const D = ED_DATA[e], open = editionUnlocked(e), cc = chaptersCleared(e);
    m.push({ id: e === 0 ? 'story' : 'ed' + e, ed: e, name: E.name, sub: E.title, theme: 'ch' + [0, 3, 6, 5, 1][e], locked: !open,
      lockText: `🔒 ${EDITIONS[e - 1] ? EDITIONS[e - 1].name : ''}クリアで解放`,
      icons: ED_ICONS[e],
      desc: [`全${D.chapters.length}章・全${D.stages.length}ステージ`, E.desc],
      banner: `${E.name}「${E.title}」／クリア ${cc}/${D.chapters.length}章／${e < EDITIONS.length - 1 ? `報酬：${EDITIONS[e + 1].name}解放` : '真のエンディング'}`,
      rec: cc >= D.chapters.length ? '★ 全章クリア済み' : `進行：第${Math.min(D.chapters.length, cc + 1)}章まで解放` });
  });
  m.push({ id: 'ura', cat: 'ura', name: '裏ストーリー', sub: '魔王のくせになまいきだ。', theme: 'cont', ura: true,
    icons: ['hero_hero_1', 'maou', 'hero_s1_0'], desc: ['勇者を送り込み魔王を地上へ連行！', '無限階層・10分制限・3択カードガチャ'], banner: '立場逆転！ 王国軍の軍師となって生意気な魔王を懲らしめろ', rec: uraBest() ? `最高記録：B${uraBest()}F 制覇` : '最高記録：まだなし' });
  m.push({ id: 'combo', cat: 'ura', name: 'コンボ図鑑', sub: `組み合わせコンボ全${KINGDOM_COMBOS.length}種`, theme: 'ch5', modal: 'combos',
    icons: ['hero_s1_0', 'hero_s2_0', 'hero_s61_0'], desc: ['指定キャラを同時に編成すると自動発動', `いまのデッキで発動中：${comboActive(uraDeck()).length}種`], banner: '推しと推しを並べてコンボを発動させよう！', rec: 'タップで一覧' });
  m.push({ id: 'kcards', cat: 'ura', name: '王国カード一覧', sub: `3択ガチャ全${KINGDOM_CARD_POOL.length}種`, theme: 'ch6', modal: 'kcards',
    icons: ['maou', 'hero_knight_1', 'hero_sage_0'], desc: ['階層クリアごとに3択で1枚', 'ノーマル〜レジェンドまで'], banner: '王国軍の強化カードをチェック！', rec: 'タップで一覧' });
  const UEV_ICONS = { 1: ['var:megamoss|fury', 'var:bug|fury'], 2: ['var:kappagame|fury', 'chr:yoroigame'], 3: ['var:demonlord|fury', 'chr:demonlord'], 4: ['var:reddragon|fury', 'chr:reddragon'], 5: ['var:lizard|abyss', 'var:bug|gold'],
    6: ['var:dragon|holy', 'chr:megamoss'], 7: ['maou', 'var:dragon|fury'], 8: ['hero_s61_0', 'var:satan|abyss'], 9: ['maou', 'var:demonlord|holy'] };
  for (const e of URA_EVENTS) {                                   // 裏イベント（狂乱・大狂乱・破壊神モード）
    const S = URA_EVENT_SERIES.find(s => s.id === e.series), up = URA_EVENTS[URA_EVENTS.indexOf(e) - 1], open = uevSeriesOpen(e.series) && (!up || uevHas(up.no) || debugAll()), done = uevHas(e.no);   // 1つ前の裏イベントをクリアするまで見えない
    m.push({ id: 'uev' + e.no, cat: 'ura', uev: e.no, name: e.title, sub: `${S.icon} ${S.name}・制限時間10:00`, theme: e.series === 'hakai' ? 'ch6' : e.series === 'daikyoran' ? 'hunt' : 'endless', badge: S.name,
      locked: !open, lockText: up && !uevHas(up.no) ? '🔒 1つ前の裏イベントをクリアで解放' : `🔒 ${URA_EVENT_SERIES[URA_EVENT_SERIES.indexOf(S) - 1] ? URA_EVENT_SERIES[URA_EVENT_SERIES.indexOf(S) - 1].name + 'を全クリアで解放' : ''}`,
      icons: (UEV_ICONS[e.no] || []).concat('hero_' + uraEvId(e.no) + '_0'), desc: [e.feature, `特典：『${e.unit}』（コスト${e.cost}G）`],
      banner: `裏イベント：10分以内に魔王を地上へ連行！／初回クリアで『${e.unit}』獲得`, rec: done ? '✔ クリア済み・特典獲得済み' : `役割：${e.role}` });
  }
  const EV_ICONS = { 1: ['chr:moss', 'hero_hunter_0'], 2: ['var:kappagame|fury', 'chr:yoroigame'], 3: ['hero_s9_0', 'hero_s10_0'], 4: ['hero_sage_0', 'hero_archmage_0'], 5: ['hero_s38_0', 'hero_s52_0'], 6: ['var:dragon|abyss', 'chr:dragon'],
    7: ['hero_s32_0', 'hero_s33_0'], 8: ['hero_s56_0', 'hero_s35_0'], 9: ['var:demonlord|abyss', 'chr:demonlord'], 10: ['hero_s1_0', 'hero_s3_0'], 11: ['hero_hero_1', 'hero_hero_0'], 12: ['hero_s61_1', 'hero_listener_0'] };
  for (const ev of EVENT_STAGES) {
    const done = frenzyHas(ev.no), prev = EVENT_STAGES[EVENT_STAGES.indexOf(ev) - 1];
    const evLocked = !!prev && !frenzyHas(prev.no) && !debugAll();   // 1つ前のイベントをクリアするまで中身は見えない
    m.push({ id: 'ev' + ev.no, cat: 'event', event: ev.no, locked: evLocked, lockText: '🔒 1つ前のイベントをクリアで解放', name: ev.title, sub: `【${ev.kind}】難易度 ${ev.stars}`, theme: ev.kind === '攻城戦' ? 'hunt' : 'endless', badge: ev.kind,
      icons: (EV_ICONS[ev.no] || []).concat('hero_' + frenzyId(ev.no) + '_0'), desc: [ev.feature, `報酬：『${ev.unit}』（コスト${ev.unitCost}）`], banner: `${ev.kind === '攻城戦' ? '裏攻城ルール：王国軍で魔王のダンジョンへ' : '表防衛ルール：破壊神として迎え撃て'}／初回クリアで『${ev.unit}』スカウト`,
      rec: done ? '✔ クリア済み・スカウト済み' : `役割：${ev.unitRole}` });
  }
  m.push({ id: 'endless', name: 'エンドレス深淵編', sub: '無限防衛・魔界カード', theme: 'endless',
    icons: ['chr:dragon', 'chr:skel', 'hero_hero_0'], desc: ['ウェーブごとに勇者が強くなる', '突破するたびに魔界カードを1枚'], banner: `ハイスコア更新を目指せ！`, rec: `最高記録：${getBest()} ウェーブ` });
  m.push({ id: 'hunt', name: '突然変異ハント編', sub: '異常種の発生率3倍のエンドレス', theme: 'hunt',
    icons: ['var:lizard|gold', 'var:bug|fury', 'var:moss|aqua'], desc: [`異常種1体ごとにスコア+${HUNT_SCORE}`, '魔水・過密・濃い土で狙い撃ち'], banner: 'レア変異率UP中！', rec: `ハント最高：${getHuntBest()} 点` });
  m.push({ id: 'puzzle', name: 'お題パズル編', sub: '準備中', theme: 'puzzle', locked: true,
    icons: ['sil:dragon', 'sil:lilith', 'sil:kraken'], desc: ['決められた掘パワーでお題を達成', '近日公開予定'], banner: '近日公開予定！お楽しみに', rec: 'COMING SOON' });
  m.push({ id: 'shin', cat: 'shin', name: '反逆の魔王種！復活のM', sub: '新ストーリー・準備中', theme: 'ch6', locked: true, lockText: '🔒 準備中',
    icons: ['maou', 'sil:demonlord', 'sil:dragon'], desc: ['新ストーリー「反逆の魔王種！復活のM」', '近日公開予定'], banner: '新ストーリー「反逆の魔王種！復活のM」準備中！', rec: 'COMING SOON' });
  return m;
}

// ----- 画面の骨組み -----
function ttBuild() {
  const unread = inboxUnread();
  titleEl.innerHTML = `
    <div class="tt-rays"></div>
    <canvas id="ttCv"></canvas>
    <div class="tt-ui tt-topview">
      <div class="tt-bar">
        <span class="tt-ver">${GAME_VERSION}</span>
        <button class="tt-seed" data-tt="seed">シード：<b>${TT.seedShown ? MAP_SEED : '●●●●●●'}</b><i>${TT.seedShown ? 'タップでコピー' : 'タップで表示'}</i></button>
      </div>
      <div class="tt-head">
        <h1 class="tt-logo"><span class="l1" data-t="勇者のくせに…">勇者のくせに…</span><span class="l2" data-t="ダンジョン生態系シミュレーション">ダンジョン生態系シミュレーション</span></h1>
        <div class="tt-btns">
          <button class="nbtn big" data-tt="start">ゲームスタート</button>
          <div class="tt-sub"><button class="nbtn blue" data-tt="option">オプション</button><button class="nbtn movie" data-tt="movie">▶ 紹介動画</button></div>
        </div>
      </div>
      <div class="tt-icons">
        <button class="ticon" data-tt="dex"><span class="ti">📖</span><b>図鑑</b><small>${DEX.filter(d => dex.has(d.id)).length}/${DEX.length}</small></button>
        <button class="ticon" data-tt="ach"><span class="ti">🏆</span><b>実績</b><small>${ttAchievements().filter(a => a.cur >= a.max).length}/${ttAchievements().length}</small></button>
        <button class="ticon" data-tt="pick"><span class="ti">${(PICK_SKINS.find(o => o.id === pickSkin) || PICK_SKINS[0]).icon}</span><b>ツルハシ</b><small>${PICK_SKINS.filter(skinUnlocked).length}/${PICK_SKINS.length}</small></button>
        <button class="ticon" data-tt="shop"><span class="ti">🛒</span><b>ショップ</b><small>${typeof shopData === 'function' ? shopData().coins : 0}枚</small></button><button class="ticon" data-tt="inbox"><span class="ti">✉</span><b>受信BOX</b>${unread ? `<em>${unread}</em>` : '<small>既読</small>'}</button>
        <button class="ticon eco ${ECO.on ? 'on' : ''}" data-proxy="ecoBtn"><span class="ti">🔋</span><b>省エネ</b><small>${ECO.on ? 'ON' : 'OFF'}</small></button>
      </div>
      <div class="tt-hint">キャラをタップしてみよう！</div>
      ${ttTrophiesHTML()}
    </div>
    <div class="tt-ui tt-modeview">
      <div class="tt-mhead"><span data-t="モードをえらぶ">モードをえらぶ</span></div>
      <div class="tt-cats">${TT_CATS.map(c => `<button class="tt-cat ${c.id === (TT.cat || 'omote') ? 'on' : ''} cat-${c.id}" data-ttcat="${c.id}"><i>${c.icon}</i><b>${c.name}</b><small>${c.sub}</small></button>`).join('')}</div>
      <button class="tt-close" data-tt="back" title="タイトルへ戻る">×</button>
      <div class="tt-banner"><span></span></div>
      <div class="tt-track"></div>
      <button class="tt-arrow l" data-tt="prev" aria-label="前のモード">◀</button>
      <button class="tt-arrow r" data-tt="next" aria-label="次のモード">▶</button>
      <div class="tt-dots"></div>
      <div class="tt-diffs"></div>
    </div>
    <div class="tt-modal"></div>
    <div class="tt-toast"></div>`;
  TT.cv = $('ttCv') || ttq('#ttCv');
  TT.ctx = TT.cv && TT.cv.getContext ? TT.cv.getContext('2d') : null;
}

function hideLockedMode(m) {
  if (!m.locked || m.id === 'puzzle' || m.id === 'shin') return m;
  return Object.assign({}, m, { name: m.ed !== undefined ? m.name : '？？？', sub: '？？？', badge: m.badge ? '？' : '', icons: m.icons.map(() => 'sil:dragon').slice(0, 1).concat(['sil:lilith', 'sil:kraken']).slice(0, m.icons.length),
    desc: ['まだ見ることができない', 'クリアすると中身が明らかになる'], banner: m.lockText ? m.lockText.replace('🔒 ', '') : '？？？', rec: '' });
}
function ttRenderModes() {
  TT.modes = ttModes().map(hideLockedMode);
  TT.idx = Math.max(0, Math.min(TT.idx, TT.modes.length - 1));
  const track = ttq('.tt-track'); if (!track) return;
  track.innerHTML = TT.modes.map((m, i) => { const len = m.desc.join('').length + (m.rec || '').length; return `<div class="tt-card th-${m.theme} ${m.locked ? 'locked' : ''} ${len > 150 ? 'dense2' : len > 100 ? 'dense' : ''}" data-i="${i}">
      ${m.badge ? `<div class="tc-badge ${m.badge === '攻城戦' ? 'atk' : 'def'}">${m.badge}</div>` : ''}
      <div class="tc-title ${m.name.length > 13 ? 'xl' : m.name.length > 9 ? 'lg' : ''}" data-t="${m.name}">${m.name}</div>
      <div class="tc-sub">${m.sub}</div>
      <div class="tc-art">${m.icons.map(id => iconHTML(id, 64)).join('')}</div>
      <ul class="tc-desc">${m.desc.map(d => `<li>${d}</li>`).join('')}</ul>
      <div class="tc-rec">${m.rec}</div>
      ${m.locked ? `<div class="tc-lock">${m.lockText || '🔒 COMING SOON'}</div>` : `<button class="nbtn tc-play" data-play="${i}">▶ ${m.ed !== undefined ? '章をえらぶ' : m.ura || m.uev || (m.event && (EVENT_STAGES.find(e => e.no === m.event) || {}).kind === '攻城戦') ? 'デッキ編成して出撃' : m.modal ? '一覧を見る' : m.event ? '挑戦する' : 'この編であそぶ'}</button>`}
    </div>`; }).join('');
  paintIcons(track);
  ttq('.tt-dots').innerHTML = TT.modes.map((m, i) => `<i class="${i === TT.idx ? 'on' : ''}" data-dot="${i}"></i>`).join('');
  ttRenderDiffs();
  ttLayoutCards(0, false);
  ttBanner();
  ttFitCards();
}
function ttRenderDiffs() {
  const el = ttq('.tt-diffs'); if (!el) return;
  const m = TT.modes[TT.idx];
  const use = m && !m.locked && (m.ed !== undefined || m.ura || m.event || m.id === 'endless' || m.id === 'hunt');
  el.innerHTML = use ? `<span class="dl">難易度</span>${Object.entries(DIFFICULTIES).map(([id, d]) => `<button class="tdiff ${id === titleDiff ? 'on' : ''}" data-diff="${id}">${d.name}</button>`).join('')}`
    : m && m.id === 'continue' ? `<span class="dl">難易度はセーブ時のまま（${DIFFICULTIES[getSave().diff].name}）</span>` : '<span class="dl">　</span>';
}
function ttBanner() {
  const b = ttq('.tt-banner'); if (!b) return;
  const m = TT.modes[TT.idx]; if (!m) return;
  const sp = b.querySelector ? b.querySelector('span') : null; if (sp) sp.textContent = String(m.banner).replace('／', '\n');
  if (b.classList) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
}
// 中央のカードを大きく明るく、左右を暗く縮小して並べる（drag は指の移動量 px）
// カードの高さを画面に合わせる：吹き出しの下〜ページ送りの点の上までに収め、ボタンが必ず見えるようにする
function ttFitCards() {
  const view = ttq('.tt-modeview'), track = ttq('.tt-track'), bn = ttq('.tt-banner'); if (!view || !track || !bn || !bn.getBoundingClientRect) return;
  const vr = view.getBoundingClientRect(); if (!vr.height) return;
  const dots = ttq('.tt-dots'), diffs = ttq('.tt-diffs');
  const dr = dots && dots.offsetParent !== null && getComputedStyle(dots).display !== 'none' ? dots.getBoundingClientRect() : null;
  const fr = diffs ? diffs.getBoundingClientRect() : null;
  const sp = bn.querySelector('span'), br = bn.getBoundingClientRect();
  const top = Math.max(br.bottom, br.top + (sp ? sp.offsetHeight : 0)) + 16 - vr.top;   // 吹き出しの拡大アニメ中でも実寸で測る
  const bottom = Math.min(dr && dr.height ? dr.top - 6 : vr.bottom, fr && fr.height ? fr.top - 6 : vr.bottom) - vr.top;
  const cwCss = parseFloat(getComputedStyle(ttqa('.tt-card')[0] || view).width) || 300;
  const avail = Math.max(150, bottom - top - 10);
  const ch = Math.min(avail, cwCss * 1.75);
  view.style.setProperty('--ch', Math.round(ch) + 'px');
  view.classList.toggle('cardShort', ch < cwCss * 1.15);
  view.classList.toggle('cardTiny', ch < 230);
  track.style.top = Math.round(top) + 'px'; track.style.height = Math.round(ch + 14) + 'px';
}
function ttLayoutCards(dragPx, anim = true) {
  const cards = ttqa('.tt-card'); if (!cards.length) return;
  TT.cw = cards[0].offsetWidth || TT.cw;
  const step = TT.cw * 0.78;
  cards.forEach((c, i) => {
    const d = i - TT.idx + dragPx / step, a = Math.abs(d);
    const sc = 1 - Math.min(a, 1) * 0.24 - Math.max(0, a - 1) * 0.08;
    c.style.transition = anim ? 'transform .32s cubic-bezier(.2,1.3,.4,1), filter .32s, opacity .32s' : 'none';
    c.style.transform = `translateX(${(d * step).toFixed(1)}px) scale(${sc.toFixed(3)})`;
    c.style.filter = `brightness(${(1 - Math.min(a, 1) * 0.5).toFixed(2)})`;
    c.style.opacity = a > 2.2 ? 0 : 1;
    c.style.zIndex = 100 - Math.round(a * 10);
    c.classList.toggle('center', Math.round(d) === 0 && a < 0.5);
  });
  ttqa('.tt-dots i').forEach((e, i) => e.classList.toggle('on', i === TT.idx));
}
function ttGo(i) {
  const n = TT.modes.length; if (!n) return;
  const ni = Math.max(0, Math.min(n - 1, i));
  if (ni !== TT.idx) { TT.idx = ni; Sound.play('card'); ttBanner(); ttRenderDiffs(); ttFitCards(); }
  ttLayoutCards(0, true);
}
function ttStart(i) {
  const m = TT.modes[i]; if (!m) return;
  if (m.locked) { Sound.play('puzzled'); ttToast(m.ed !== undefined ? `${m.lockText.replace('🔒 ', '')}されます` : m.uev ? `${m.lockText.replace('🔒 ', '')}されます` : 'お題パズル編は準備中です'); return; }
  if (m.ed !== undefined) { Sound.play('pikon'); TT.storyEd = m.ed; ttModal('story'); return; }   // 章・ステージ選択へ
  if (m.ura) { Sound.play('pikon'); TT.deckGo = null; ttModal('uradeck'); return; }               // 裏ストーリー：デッキ編成へ
  // デッキを使うモード（裏イベント・攻城戦）：出撃前に必ずデッキ編成画面を挟む（そのまま「出撃」で開始）
  const evAtk = m.event && (EVENT_STAGES.find(e => e.no === m.event) || {}).kind === '攻城戦';
  if (m.uev || evAtk) {
    const nm = m.name.replace(/\n/g, '');
    TT.deckGo = { name: nm, desc: m.uev ? '10分以内に魔王を地上へ連行！' : '王国軍で魔王のダンジョンへ攻め込め！', go: `${nm}へ出撃`,
      start: m.uev ? () => startUraEvent(m.uev) : () => startEvent(m.event) };
    Sound.play('pikon'); ttModal('uradeck'); return;
  }
  if (m.modal) { Sound.play('pikon'); ttModal(m.modal); return; }
  if (m.uev) {                                                                                    // 裏イベント：狂乱・大狂乱・破壊神モード
    Sound.play('evolve'); titleHide(); hideOverlay(); G.paused = false;
    startUraEvent(m.uev); centerOn(ENTRANCE.x, 8, true); fitLayout(); return;
  }
  if (m.event) {                                                                                  // イベント：狂乱・降臨戦
    Sound.play('evolve'); titleHide(); hideOverlay(); G.paused = false;
    startEvent(m.event); centerOn(ENTRANCE.x, 8, true); fitLayout(); return;
  }
  Sound.play('evolve');
  titleHide(); hideOverlay();
  G.paused = false;
  if (m.id === 'continue') continueGame();
  else if (m.id === 'endless') startEndless(titleDiff);
  else if (m.id === 'hunt') { startEndless(titleDiff); G.hunt = true; msg('突然変異ハント編：異常種の発生率3倍！魔水・過密・濃度900以上の土で異常種を狙え。'); }
  centerOn(ENTRANCE.x, 8, true);
  fitLayout();
}

// ストーリー：編・章・ステージを選んで開始
function ttStartStage(e, ci, si) {
  if (!stageUnlocked(si, e)) { Sound.play('puzzled'); ttToast('前のステージをクリアすると解放されます'); return; }
  Sound.play('evolve');
  TT.modal = null; const el = ttq('.tt-modal'); if (el) { el.classList.remove('show'); el.innerHTML = ''; }
  titleHide(); hideOverlay();
  G.paused = false;
  startStory(titleDiff, ci, si, e);
  centerOn(ENTRANCE.x, 8, true);
  fitLayout();
}
// 章の特色（第二編から）：固定される魔物の絵と説明
function twistHTML(T) {
  const tag = T.type === 'lv2' ? 'Lv2スタート' : T.type === 'nm' ? NM_CATS[T.cat].name : SUB.types[T.sub].name + 'の亜種';
  const col = T.type === 'lv2' ? '#80e0ff' : T.type === 'nm' ? NM_CATS[T.cat].col : '#ffc0e0';
  return `<div class="st-twist" style="--twc:${col}">${iconHTML('chr:' + T.id, 44)}<div><b>章の特色<em>${tag}</em></b><span>${T.text}</span></div></div>`;
}
// ストーリー：編を選んだら、ステージを選ぶ一覧（最初の遊べる章）まで自動でスクロールし、少し光らせる
function ttStoryJump() {
  const box = document.querySelector('#title .tm-box.story'); if (!box) return;
  const ch = box.querySelector('.st-ch:not(.locked) .st-stg:not([disabled])') ? [...box.querySelectorAll('.st-ch:not(.locked)')].pop() : box.querySelector('.st-list');
  const tg = ch || box.querySelector('.st-head'); if (!tg) return;
  const sc = tg.closest('.tm-body') || box; const top = tg.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 12;
  sc.scrollTo({ top, behavior: 'smooth' }); tg.classList.remove('st-flash'); void tg.offsetWidth; tg.classList.add('st-flash');
}
function ttStoryHTML() {
  const e = Math.max(0, Math.min(EDITIONS.length - 1, TT.storyEd | 0)), E = EDITIONS[e], D = ED_DATA[e], cc = chaptersCleared(e), sc = stagesCleared(e);
  const tabs = EDITIONS.map((X, i) => `<button class="st-tab ${i === e ? 'on' : ''} ${editionUnlocked(i) ? '' : 'locked'}" style="--edc:${X.color}" data-edtab="${i}">${editionUnlocked(i) ? '' : '🔒'}${X.name}<small>${editionUnlocked(i) ? X.title : '？？？'}</small></button>`).join('')
    + `<button class="st-tab" style="--edc:#5aa8ff" data-edtab="ura">裏ストーリー<small>魔王のくせになまいきだ。</small></button>`;
  const list = D.chapters.map((C, ci) => {
    const open = chapterUnlocked(ci, e);
    const stg = [];
    for (let si = C.from; si <= C.to; si++) {
      const S = D.stages[si], ok = stageUnlocked(si, e), done = si < sc || ci < cc;
      stg.push(`<button class="st-stg ${done ? 'done' : ''} ${ok && S.legend ? 'legend' : ok && S.boss ? 'boss' : ''}" data-stage="${e}:${ci}:${si}" ${ok ? '' : 'disabled'} title="${ok ? S.name : '？？？'}">${ok ? '' : '🔒'}${si - C.from + 1}${ok && S.legend ? '👑' : ok && S.boss ? '★' : ''}<small>${ok ? S.name : '？？？'}</small></button>`);   // まだ遊べないステージは名前を隠す
    }
    if (!open) return `<div class="st-ch locked"><h4>🔒 第${ci + 1}章 ？？？</h4><p>前の章をクリアすると、どんな章かが明らかになる</p></div>`;   // まだ遊べない章は中身を隠す
    return `<div class="st-ch ${open ? '' : 'locked'}"><h4>${open ? '' : '🔒'}${C.name}${ci < cc ? '<em>✔クリア</em>' : ''}</h4>
      <p>${C.hint}／勇者：${C.tactic}／初期異常種${Math.min(INIT_VARIANT_MAX, C.sealed || 0)}体</p>${C.rec ? `<p class="st-rec">${C.rec}</p>` : ''}${C.twist ? twistHTML(C.twist) : ''}${typeof threatHTML === 'function' ? threatHTML(e, ci) : ''}<div class="st-stages">${stg.join('')}</div></div>`;
  }).join('');
  return `<h3 data-t="ストーリー">ストーリー</h3>
    <div class="st-tabs">${tabs}</div>
    <p class="st-pick">👇 下の章から、遊ぶステージ（番号）を選んでください</p>
    <details class="st-reset"><summary>🔄 章が変わるとレベルなどがリセットされます（くわしく）</summary>※新章ではレベル・所持金が初期状態（Lv.1）にリセットされ、新たな環境でのスタートとなります（図鑑・解放キャラは引き継がれます）。同じ章の中では次のステージへ引き継がれ、強化に使う掘りパワーは新章の開始時に前章より50%多く配布されます（第1章+${chapterPow(0)}→第2章+${chapterPow(1)}→第3章+${chapterPow(2)}…）。強化はいつでも「強化リセット」で全額返還できます</details>
    ${editionUnlocked(e) ? `<p class="st-head"><b>${E.name}「${E.title}」</b>：${E.desc}（全${D.stages.length}ステージ／クリア ${cc}/${D.chapters.length}章）</p>
    <div class="st-diff"><span class="dl">難易度</span>${Object.entries(DIFFICULTIES).map(([id, d]) => `<button class="tdiff ${id === titleDiff ? 'on' : ''}" data-diff="${id}">${d.name}</button>`).join('')}</div><p class="st-dd">${DIFFICULTIES[titleDiff].desc}</p>
    <div class="st-list">${list}</div>` : `<p class="st-head">🔒 ${EDITIONS[e - 1].name}「${EDITIONS[e - 1].title}」の最終章（第${ED_DATA[e - 1].chapters.length}章）をクリアすると解放されます（オプションの「全編解放（デバッグ）」でも遊べます）。</p>`}`;
}

// ----- 表示・非表示 -----
function titleShow() {
  if (!titleEl) return;
  pipHide();
  if (!TT.on) {
    TT.on = true; TT.view = 'top'; TT.modal = null;
    ttBuild(); ttRenderModes();
    TT.idx = TT.modes[0] && TT.modes[0].id === 'continue' ? 0 : Math.max(0, TT.modes.findIndex(m => m.id === "story"));
    ttLayoutCards(0, false); ttBanner(); ttRenderDiffs();
    titleEl.classList.add('show'); document.body.classList.add('titleOn');
    ttResize(); ttSpawnCrowd(); ttfxInit();
    Sound.startBgm(null, 'title');                          // タイトル曲（AudioContext 起動前なら最初のタップで流れる）
    TT.last = performance.now();
    if (!TT.raf) TT.raf = requestAnimationFrame(ttLoop) || 1;
  } else { ttRenderModes(); }
  ttSetView(TT.view);
}
function titleHide() {
  if (!TT.on) return;
  TT.on = false;
  titleEl.classList.remove('show'); document.body.classList.remove('titleOn');
  TT.crowd = []; TT.bubbles = []; TT.dms = [];
}
function ttSetView(v) {
  TT.view = v;
  if (titleEl.classList) { titleEl.classList.toggle('modes', v === 'modes'); }
  if (v === 'modes') { TT.dms = []; TT.bubbles = []; ttRenderModes(); requestAnimationFrame(() => { ttLayoutCards(0, false); ttFitCards(); }); }
}
function ttToast(t) {
  const e = ttq('.tt-toast'); if (!e) return;
  e.textContent = t; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show');
}

// ----- モーダル（オプション・実績・受信BOX） -----
function ttMarkOff(root) { if (!root || !root.querySelectorAll) return; root.querySelectorAll('.opt-grid .obtn, .obtn[data-proxy], .opt-row .obtn').forEach(b => b.classList.toggle('isoff', /OFF/.test(b.textContent))); }
function ttModal(kind) {
  ttMovieEnd(); TT.modal = kind;
  const el = ttq('.tt-modal'); if (!el) return;
  if (!kind) { el.classList.remove('show'); el.innerHTML = ''; return; }
  let body = '';
  if (kind === 'option') {
    const tb = id => ($(id) && $(id).textContent) || '';
    body = `<h3 data-t="オプション">オプション</h3>
      <div class="opt-row"><span>難易度</span><div>${Object.entries(DIFFICULTIES).map(([id, d]) => `<button class="tdiff ${id === titleDiff ? 'on' : ''}" data-diff="${id}">${d.name}</button>`).join('')}</div></div>
      <p class="opt-desc">${DIFFICULTIES[titleDiff].desc}</p>
      <div class="opt-grid">
        <button class="obtn" data-proxy="muteBtn">音 ${tb('muteBtn')}</button>
        <button class="obtn ${ECO.on ? 'on' : ''}" data-proxy="ecoBtn">${tb('ecoBtn')}</button>
        <button class="obtn" data-proxy="fxBtn">エフェクト ${tb('fxBtn')}</button>
        <button class="obtn" data-proxy="dmBtn">コメント ${tb('dmBtn')}</button>
        <button class="obtn" data-proxy="dmSpd">コメント速度 ${tb('dmSpd')}</button>
        <button class="obtn" data-proxy="crtBtn">CRT（レトロ画面）${tb('crtBtn')}</button>
        <button class="obtn ${RS.hd ? 'on' : ''}" data-proxy="hdBtn">${tb('hdBtn')}<small style="display:block;font-size:10px;opacity:.8">ONは電池を多く使う</small></button>
        <button class="obtn" data-proxy="fsBtn">${tb('fsBtn')}</button>
      </div>
      <div class="opt-row"><span>UIサイズ</span><div class="uirow">${UI_PRESETS.map(p => `<button class="obtn ${Math.abs(p.v - uiScale) < 0.02 ? 'on' : ''}" data-ui="${p.v}">${p.n}</button>`).join('')}
        <input id="ttUiScale" type="range" min="70" max="140" step="5" value="${Math.round(uiScale * 100)}"><b id="ttUiVal">${Math.round(uiScale * 100)}%</b></div></div>
      <div class="opt-row"><span>ダンジョンの質感</span><div><button class="obtn tgl ${DIO.on ? "on" : ""}" data-tt="dioOn">ジオラマ（石畳・苔・結晶）</button><button class="obtn tgl ${DIO.on ? "" : "on"}" data-tt="dioOff">クラシック（ドット絵）</button></div></div>
      <div class="opt-row"><span>ツルハシ</span><div><b>${(PICK_SKINS.find(o => o.id === pickSkin) || PICK_SKINS[0]).name}</b><button class="obtn" data-tt="pick">変更する</button></div></div>
      <div class="opt-row"><span>シード指定</span><div><input id="ttSeedIn" inputmode="numeric" maxlength="6" value="${MAP_SEED}"><button class="obtn" data-tt="seedset">決定</button><button class="obtn" data-tt="seedrnd">ランダム</button></div></div>
      <p class="opt-desc">同じシード値なら、同じ地形・水源配置のダンジョンになります（6桁の数字）。</p>
      ${ydIsAdmin() ? `<div class="opt-row"><span>全編解放</span><div><button class="obtn tgl ${debugAll() ? 'on' : ''}" data-tt="dbgall">${debugAll() ? 'ON：全編・全章・全ステージ解放中' : 'OFF'}</button></div></div>
      <p class="opt-desc">デバッグ用：ONにすると第一編〜第三編のすべての章・ステージを選べます（クリア記録は消えません）。</p>
      ${typeof heroLvOptionHTML === 'function' ? heroLvOptionHTML() : ''}` : ''}`;
  } else if (kind === 'story') {
    body = ttStoryHTML();
  } else if (kind === 'uradeck') {
    body = uraDeckHTML();
  } else if (kind === 'glory') {
    body = gloryGalleryHTML();
  } else if (kind === 'combos') {
    body = comboListHTML();
  } else if (kind === 'kcards') {
    body = kcardListHTML();
  } else if (kind === 'shop') {
    body = shopHTML();
  } else if (kind === 'pick') {
    body = `<h3 data-t="ツルハシ変更">ツルハシ変更</h3><p class="opt-desc">累計撃退数 <b>${lifeStats.kills}</b> 人／図鑑 <b>${dex.size}</b> 種で新しいツルハシが解放されます。</p><div class="ach">${PICK_SKINS.map(k => {
      const ok = skinUnlocked(k), on = k.id === pickSkin;
      const need = k.need.glory ? 'ショップで栄光ポイントと交換' : k.need.shop ? 'ショップで購入' : k.id === 'wood' ? '最初から' : ([k.need.kills ? `撃退${k.need.kills}人` : '', k.need.dex ? `図鑑${k.need.dex}種` : ''].filter(Boolean).join('・')) + '（またはショップで購入）';
      return `<div class="arow ${on ? 'ok' : ''}"><span class="am">${ok ? k.icon : '🔒'}</span><div><b>${k.name}</b><small>${k.desc}</small><small>解放条件：${need}</small></div>${ok ? `<button class="obtn" data-skin="${k.id}" ${on ? 'disabled' : ''}>${on ? '装備中' : '装備する'}</button>` : '<em>未解放</em>'}</div>`;
    }).join('')}</div>`;
  } else if (kind === 'ach') {
    const list = ttAchievements();
    body = `<h3 data-t="実績">実績</h3><div class="ach">${list.map(a => {
      const ok = a.cur >= a.max, r = Math.min(1, a.cur / a.max);
      return `<div class="arow ${ok ? 'ok' : ''}"><span class="am">${ok ? '★' : '☆'}</span><div><b>${a.name}</b><small>${a.need}</small><i class="bar"><i style="width:${Math.round(r * 100)}%"></i></i></div><em>${ok ? '達成！' : `${Math.min(a.cur, a.max)}/${a.max}`}</em></div>`;
    }).join('')}</div>`;
  } else if (kind === 'inbox') {
    const read = inboxRead();
    body = `<h3 data-t="受信BOX">受信BOX</h3><div class="inbox">${TT_INBOX.map(m => `<div class="mrow ${read.includes(m.id) ? '' : 'new'}"><b>${read.includes(m.id) ? '' : '<em>NEW</em>'}${m.title}</b><p>${m.body}</p></div>`).join('')}</div>`;
    saveJSON(STORE_INBOX, TT_INBOX.map(m => m.id));
  } else if (kind === 'movie') body = ttMovieHTML();
  el.innerHTML = `<div class="tm-box ${kind === 'movie' ? 'movie' : kind === 'story' ? 'story' : kind === 'uradeck' ? 'uradeck' : kind === 'glory' ? 'glory' : kind === 'combos' || kind === 'kcards' ? 'lists' : ''}">${body}<button class="tt-close in" data-tt="mclose" title="閉じる">×</button></div>`;
  el.classList.add('show');
  if (kind === 'movie') ttMovieReady();
  if (kind === 'option') ttMarkOff(el);
  if (kind === 'uradeck' || kind === 'story') paintIcons(el);
  if (kind === 'glory') gloryPaintThumbs(el);
}

// ----- 紹介動画（タイトルの「▶ 紹介動画」）：押すまで動画は読みこまない。再生中はBGMと後ろの群衆を休ませる -----
const TT_MOVIES = [
  { src: 'promo1.mp4', img: 'promo1.jpg', name: 'どんなゲーム？', sec: 15, mb: 10 },
  { src: 'promo2.mp4', img: 'promo2.jpg', name: '遊び方・魔物・実戦', sec: 30, mb: 19 },
];
const TTM = { on: false, i: 0, ac: null, url: '' };
const ttMovieHTML = () => `<h3 data-t="紹介動画">紹介動画</h3><div class="mv-wrap"><div class="mv-stage"><video playsinline webkit-playsinline preload="none" controlslist="nodownload"></video><button class="mv-big" data-tt="mv:${TTM.i}" aria-label="再生">▶</button><div class="mv-msg"></div></div>
  <div class="mv-list">${TT_MOVIES.map((m, i) => `<button class="mv-it" data-tt="mv:${i}"><img src="${m.img}" alt=""><span><b>${m.name}</b><small>${m.sec}秒・音あり・約${m.mb}MB</small></span></button>`).join('')}</div></div>`;
const ttMovieMsg = t => { const e = ttq('.mv-msg'); if (e) e.textContent = t || ''; };
function ttMovieState(on) {
  if (TTM.on === on) return; TTM.on = on;
  const s = ttq('.mv-stage'); if (s) s.classList.toggle('playing', on);
  if (on) { Sound.sleep(); return; }
  if (!document.hidden) { Sound.wake(); if (TT.on && !TT.raf) { TT.last = performance.now(); TT.raf = requestAnimationFrame(ttLoop); } }   // 画面を離れている間は、戻った時にまとめて動き出す
}
function ttMovieEnd() {   // 窓を閉じる・選び直す時の後始末
  const v = ttq('.mv-stage video'); if (TTM.ac) { TTM.ac.abort(); TTM.ac = null; }
  if (v) { v.onerror = null; try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} }
  if (TTM.url) { URL.revokeObjectURL(TTM.url); TTM.url = ''; }
  ttMovieState(false);
}
function ttMovieReady() {
  const v = ttq('.mv-stage video'); if (!v) return;
  const m = TT_MOVIES[TTM.i]; v.poster = m.img;
  v.addEventListener('playing', () => { ttMovieMsg(''); ttMovieState(true); });
  v.addEventListener('waiting', () => { if (!v.paused) ttMovieMsg('読みこみ中…'); });
  v.addEventListener('pause', () => { if (!v.seeking) ttMovieState(false); });
  v.addEventListener('ended', () => ttMovieState(false));
  ttqa('.mv-it').forEach((b, i) => b.classList.toggle('on', i === TTM.i));
}
function ttMoviePlay(i) {
  const m = TT_MOVIES[i]; let v = ttq('.mv-stage video'); if (!m || !v) return;
  if (TTM.i === i && v.getAttribute('src') && !v.error) { if (v.paused) v.play().catch(() => {}); return; }
  ttMovieEnd(); TTM.i = i; ttqa('.mv-it').forEach((b, k) => b.classList.toggle('on', k === i));
  const big = ttq('.mv-big'); if (big) big.dataset.tt = 'mv:' + i;
  v.poster = m.img; v.controls = true; v.volume = 1; ttMovieMsg('読みこみ中…');
  ttq('.mv-stage').classList.add('used'); ttq('.mv-stage').classList.remove('ask');
  v.onerror = () => { if (v.getAttribute('src') === m.src) ttMovieWhole(v, m); else ttMovieMsg('動画を読みこめませんでした。通信を確かめて、もう一度押してください'); };
  v.src = m.src; v.play().catch(() => {});
}
// 少しずつ読む再生ができない所（一部のiPad・iPhone）では、全部読みこんでから再生する
async function ttMovieWhole(v, m) {
  const ac = TTM.ac = new AbortController();
  try {
    const r = await fetch(m.src, { signal: ac.signal }); if (!r.ok || !r.body) throw new Error('load');
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; ttMovieMsg(`読みこみ中… ${(n / 1048576).toFixed(0)} / 約${m.mb}MB`); }
    if (ac.signal.aborted) return;
    TTM.ac = null; TTM.url = URL.createObjectURL(new Blob(parts, { type: 'video/mp4' })); v.src = TTM.url; ttMovieMsg('');
    await v.play().catch(() => { const s = ttq('.mv-stage'); if (s) s.classList.add('ask'); });   // 押してから時間がたつと自動で始められない端末がある → もう一度▶を出す
  } catch (e) { if (!ac.signal.aborted) { TTM.ac = null; v.removeAttribute('src'); ttMovieMsg('動画を読みこめませんでした。通信を確かめて、もう一度押してください'); } }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && TTM.on) { const v = ttq('.mv-stage video'); if (v) v.pause(); } });

// ----- クリック（ボタン類） -----
if (titleEl && titleEl.addEventListener) titleEl.addEventListener('click', e => {
  if (!TTM.on) Sound.ensure();
  const t = e.target.closest ? e.target.closest('[data-tt],[data-diff],[data-proxy],[data-dot],[data-skin],[data-ui],[data-stage],[data-edtab],[data-ttcat],[data-udadd],[data-udrm],[data-udform],[data-udsort],[data-udauto],[data-udhint],[data-udgo],[data-udtarget],[data-udlv]') : null;
  if (!t) return;
  if (t.dataset.udadd || t.dataset.udrm !== undefined || t.dataset.udform !== undefined || t.dataset.udsort || t.dataset.udauto || t.dataset.udhint || t.dataset.udgo || t.dataset.udtarget || t.dataset.udlv) { uraDeckClick(t); return; }
  if (t.dataset.ttcat) { TT.cat = t.dataset.ttcat; TT.idx = 0; Sound.play('card'); ttqa('.tt-cat').forEach(b => b.classList.toggle('on', b.dataset.ttcat === TT.cat)); ttRenderModes(); return; }
  if (t.dataset.stage) { const [ed, ci, si] = t.dataset.stage.split(':').map(Number); ttStartStage(ed, ci, si); return; }
  if (t.dataset.edtab) { Sound.play('card'); if (t.dataset.edtab === 'ura') { ttModal('uradeck'); return; } const same = TT.storyEd === +t.dataset.edtab; TT.storyEd = +t.dataset.edtab; if (!same) ttModal('story'); setTimeout(ttStoryJump, same ? 0 : 60); return; }
  if (t.dataset.ui) { setUiScale(+t.dataset.ui); Sound.play('pikon'); ttModal('option'); return; }
  if (t.dataset.skin) { if (setPickSkin(t.dataset.skin)) { Sound.play(t.dataset.skin === 'pico' ? 'pico' : 'card'); ttToast(`${PICK_SKINS.find(o => o.id === t.dataset.skin).name}を装備した`); ttModal('pick'); ttBuildKeepView(); } return; }
  if (t.dataset.diff) {
    titleDiff = t.dataset.diff; saveJSON('dungeonEcoDiff_v1', titleDiff); Sound.play('card');
    ttRenderDiffs(); if (TT.modal === 'option' || TT.modal === 'story' || TT.modal === 'uradeck') ttModal(TT.modal); return;
  }
  if (t.dataset.proxy) { const b = $(t.dataset.proxy); if (b) b.click(); setTimeout(() => { if (TT.modal === 'option') ttModal('option'); ttBuildKeepView(); }, 30); Sound.play('pikon'); return; }
  if (t.dataset.dot) { ttGo(+t.dataset.dot); return; }
  const a = t.dataset.tt;
  if (a && a.startsWith('buy:')) { shopBuy(a.slice(4)); return; }
  if (a === 'shopop') { return; setShopOp(!shopOp()); Sound.play('card'); ttToast(shopOp() ? '運営者モードON：ショップの品をすべて使えます' : '運営者モードOFF'); ttModal('option'); ttBuildKeepView(); return; }   // ショップで購入
  if (a === 'start') { Sound.play('pikon'); ttSetView('modes'); }
  else if (a === 'option') { Sound.play('pikon'); ttModal('option'); }
  else if (a === 'movie') { Sound.play('pikon'); ttModal('movie'); }
  else if (a && a.startsWith('mv:')) ttMoviePlay(+a.slice(3));
  else if (a === 'dioOn' || a === 'dioOff') { setDiorama(a === 'dioOn'); Sound.play('card'); ttToast(DIO.on ? 'ダンジョンの質感：ジオラマ' : 'ダンジョンの質感：クラシック'); ttModal('option'); }
  else if (typeof heroLvOptClick === 'function' && heroLvOptClick(a)) { /* キャラLv調整 */ }
  else if (a === 'dbgall' && !ydIsAdmin()) { /* 公開版：管理者だけ */ }
  else if (a === 'dbgall') { setDebugAll(!debugAll()); Sound.play('card'); ttToast(debugAll() ? '全編・全ステージを解放しました（デバッグ）' : '全編解放をOFFにしました'); ttModal('option'); ttRenderModes(); }
  else if (a === 'back') { Sound.play('whiff'); ttSetView('top'); }
  else if (a === 'prev') ttGo(TT.idx - 1);
  else if (a === 'next') ttGo(TT.idx + 1);
  else if (a === 'mclose') { Sound.play('whiff'); const wasStory = TT.modal === 'story'; ttModal(null); ttBuildKeepView(); if (wasStory) ttRenderModes(); }
  else if (a === 'ach' || a === 'inbox' || a === 'pick' || a === 'shop') { Sound.play('pikon'); ttModal(a); }
  else if (a === 'dex') { Sound.play('pikon'); openDex(); }
  else if (a === 'seed') {
    if (!TT.seedShown) { TT.seedShown = true; Sound.play('pikon'); }
    else {
      const s = String(MAP_SEED);
      try { navigator.clipboard.writeText(s).then(() => ttToast(`シード ${s} をコピーしました`), () => ttToast(`シード：${s}`)); } catch (err) { ttToast(`シード：${s}`); }
      Sound.play('card');
    }
    const sb = ttq('.tt-seed'); if (sb) sb.innerHTML = `シード：<b>${MAP_SEED}</b><i>タップでコピー</i>`;
  }
  else if (a === 'seedset' || a === 'seedrnd') {
    const inp = ttq('#ttSeedIn');
    const v = a === 'seedrnd' ? newMapSeed() : parseInt(inp && inp.value, 10);
    if (!(v >= 100000 && v <= 999999)) { ttToast('シードは6桁の数字（100000〜999999）で入力してください'); return; }
    MAP_SEED = v; TT.seedShown = true; Sound.play('card'); ttToast(`シードを ${v} にしました`);
    const sb = ttq('.tt-seed'); if (sb) sb.innerHTML = `シード：<b>${MAP_SEED}</b><i>タップでコピー</i>`;
    ttModal('option');
  }
});
// モーダルを閉じたあと、未読数や実績数を更新（群衆はそのまま）
function ttBuildKeepView() {
  const ic = ttq('.tt-icons'); if (!ic) return;
  const unread = inboxUnread(), ach = ttAchievements();
  ic.innerHTML = `<button class="ticon" data-tt="dex"><span class="ti">📖</span><b>図鑑</b><small>${DEX.filter(d => dex.has(d.id)).length}/${DEX.length}</small></button>
    <button class="ticon" data-tt="ach"><span class="ti">🏆</span><b>実績</b><small>${ach.filter(a => a.cur >= a.max).length}/${ach.length}</small></button>
    <button class="ticon" data-tt="pick"><span class="ti">${(PICK_SKINS.find(o => o.id === pickSkin) || PICK_SKINS[0]).icon}</span><b>ツルハシ</b><small>${PICK_SKINS.filter(skinUnlocked).length}/${PICK_SKINS.length}</small></button>
    <button class="ticon" data-tt="shop"><span class="ti">🛒</span><b>ショップ</b><small>${typeof shopData === 'function' ? shopData().coins : 0}枚</small></button><button class="ticon" data-tt="inbox"><span class="ti">✉</span><b>受信BOX</b>${unread ? `<em>${unread}</em>` : '<small>既読</small>'}</button>
    <button class="ticon eco ${ECO.on ? 'on' : ''}" data-proxy="ecoBtn"><span class="ti">🔋</span><b>省エネ</b><small>${ECO.on ? 'ON' : 'OFF'}</small></button>`;
}

// ----- カルーセルのスワイプ（PCのドラッグ・スマホのスワイプ共通） -----
if (titleEl && titleEl.addEventListener) {
  titleEl.addEventListener('pointerdown', e => {
    Sound.ensure();
    if (TT.modal) return;
    if (TT.view === 'modes') {
      const track = e.target.closest && e.target.closest('.tt-track');
      if (!track) return;
      TT.drag = { x0: e.clientX, y0: e.clientY, dx: 0, id: e.pointerId, moved: false, target: e.target };
      try { track.setPointerCapture(e.pointerId); } catch (err) { /* 取れなくても動く */ }
      return;
    }
    // タイトル：ボタン以外（キャンバス）をタップしたらキャラの反応
    if (e.target === TT.cv) ttTapCrowd(e);
  });
  titleEl.addEventListener('pointermove', e => {
    const d = TT.drag; if (!d || d.id !== e.pointerId) return;
    d.dx = e.clientX - d.x0;
    if (Math.abs(d.dx) > 8) d.moved = true;
    // 端では引っぱりが重くなる（ゴムのような抵抗）
    const edge = (TT.idx === 0 && d.dx > 0) || (TT.idx === TT.modes.length - 1 && d.dx < 0);
    ttLayoutCards(edge ? d.dx * 0.3 : d.dx, false);
  });
  const end = e => {
    const d = TT.drag; if (!d || d.id !== e.pointerId) return;
    TT.drag = null;
    const lim = Math.max(40, TT.cw * 0.16);
    if (d.moved && Math.abs(d.dx) > lim) { ttGo(TT.idx + (d.dx < 0 ? 1 : -1)); return; }
    if (d.moved) { ttLayoutCards(0, true); return; }
    // タップ：中央カードの「あそぶ」ボタン／左右のカードはそこへ移動
    const play = d.target.closest && d.target.closest('[data-play]');
    const card = d.target.closest && d.target.closest('.tt-card');
    if (play && +play.dataset.play === TT.idx) { play.classList.add('press'); setTimeout(() => ttStart(TT.idx), 110); return; }
    if (card && +card.dataset.i !== TT.idx) { ttGo(+card.dataset.i); return; }
    if (card && TT.modes[TT.idx] && TT.modes[TT.idx].locked) ttStart(TT.idx);
    ttLayoutCards(0, true);
  };
  titleEl.addEventListener('pointerup', end);
  titleEl.addEventListener('pointercancel', e => { if (TT.drag) { TT.drag = null; ttLayoutCards(0, true); } });
}
addEventListener('keydown', e => {
  if (!TT.on || TT.modal) { if (TT.on && TT.modal && e.key === 'Escape') ttModal(null); return; }
  if (TT.view === 'modes') {
    if (e.key === 'ArrowLeft') { ttGo(TT.idx - 1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { ttGo(TT.idx + 1); e.preventDefault(); }
    else if (e.key === 'Enter') ttStart(TT.idx);
    else if (e.key === 'Escape') ttSetView('top');
  } else if (e.key === 'Enter') ttSetView('modes');
});
// UIスケールのスライダー（動かすたびにすぐ反映・自動保存）
if (titleEl && titleEl.addEventListener) titleEl.addEventListener('input', e => {
  if (e.target && e.target.id === 'ttUiScale') { setUiScale(+e.target.value / 100); const v = ttq('#ttUiVal'); if (v) v.textContent = `${Math.round(uiScale * 100)}%`; }
});
addEventListener('resize', () => { if (TT.on) { ttResize(); ttSpawnCrowd(); ttLayoutCards(0, false); ttFitCards(); } });

// =====================================================================
//  にぎやか群衆（キャンバス）
// =====================================================================
function ttResize() {
  const cv = TT.cv; if (!cv) return;
  TT.dpr = ECO.on ? 1 : Math.min(2, window.devicePixelRatio || 1);   // 省エネ：タイトルの群衆も等倍解像度
  TT.w = titleEl.clientWidth || innerWidth; TT.h = titleEl.clientHeight || innerHeight;
  cv.width = Math.round(TT.w * TT.dpr); cv.height = Math.round(TT.h * TT.dpr);
  cv.style.width = TT.w + 'px'; cv.style.height = TT.h + 'px';
}
const TT_HEROES = Object.keys(HERO_TYPES).filter(k => /^p\d+$/.test(k)).slice(0, 40);
const TT_MONS = Object.keys(MONSTERS).filter(k => k !== 'mimic');
function ttSpawnCrowd() {
  TT.crowd = []; TT.bubbles = [];
  const W = TT.w, Hh = TT.h;
  const base = Math.max(40, Math.min(80, W / 7, Hh * 0.11));
  // 手前から奥へ、ボタンの下の空きを埋めるまで列を重ねる（奥ほど小さく暗い）。スマホ縦長では列が増える
  const btns = ttq('.tt-btns'), bb = btns && btns.getBoundingClientRect ? btns.getBoundingClientRect().bottom : 0, uiBottom = bb > 0 ? bb : Hh * 0.55;
  const rows = [];
  let y = Hh - base * 0.18, sz = base;
  for (let i = 0; i < 16; i++) {
    rows.unshift({ s: sz, y, dark: Math.max(0.38, 1 - i * 0.09) });
    y -= sz * 0.58; sz *= 0.93;
    if (i >= 2 && y - sz < uiBottom + 30) break;
  }
  rows.forEach((r, ri) => {
    const gap = r.s * 0.92, n = Math.ceil(W / gap) + 1;
    for (let i = 0; i < n; i++) {
      const hero = Math.random() < 0.34;
      const id = hero ? `hero_${TT_HEROES[rnd(TT_HEROES.length)] || 'warrior'}_${rnd(2)}` : TT_MONS[rnd(TT_MONS.length)];
      const variant = !hero && Math.random() < 0.08 ? ['aqua', 'fury', 'gold'][rnd(3)] : null;
      TT.crowd.push({ id, hero, variant, row: ri, s: r.s, dark: r.dark, x: i * gap + (ri % 2 ? gap / 2 : 0) - gap / 2 + (Math.random() - 0.5) * gap * 0.3, y: r.y,
                      ph: Math.random() * 6.28, spd: 4 + Math.random() * 3, flip: Math.random() < 0.5, jy: 0, vy: 0, rot: 0, spin: 0 });
    }
  });
  // 手前の中央に魔王さま
  TT.crowd.push({ id: 'maou', maou: true, row: 3, s: base * 1.35, dark: 1, x: W / 2 - base * 0.67, y: Hh - base * 0.25, ph: 0, spd: 3, flip: false, jy: 0, vy: 0, rot: 0, spin: 0 });
}
function ttSprite(c, f) {
  if (c.maou) return img('maou');
  return c.variant ? variantFrame(c.id, f, c.variant) : charFrame(c.id, f);
}
function ttLineOf(c) {
  if (c.maou) { const L = [...(MAOU_LINES.prep || []), ...(MAOU_LINES.placed || [])]; return L[rnd(L.length)]; }
  if (c.hero) {
    const t = c.id.split('_')[1], no = +(t.match(/^p(\d+)$/) || [])[1];
    const d = no ? HERO_DATA.find(h => h.no === no) : HERO_DATA[rnd(HERO_DATA.length)];
    return d ? d.line : '';
  }
  const S = MONSTERS[c.id]; const pool = [];
  for (const src of [DM_MON[c.id], S && DM_MON['g_' + S.group]]) if (src) for (const k in src) pool.push(...src[k]);
  return pool.length ? pool[rnd(pool.length)] : '……';
}
function ttTapCrowd(e) {
  const r = TT.cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  let hit = null;
  for (let i = TT.crowd.length - 1; i >= 0; i--) {
    const c = TT.crowd[i];
    if (px >= c.x && px <= c.x + c.s && py >= c.y - c.s + c.jy && py <= c.y + c.jy) { if (!hit || c.row > hit.row) hit = c; }
  }
  if (!hit) return;
  hit.vy = -hit.s * 9; hit.spin = (Math.random() < 0.5 ? -1 : 1) * Math.PI * 2 / 0.62; hit.rot = 0;
  Sound.play(hit.maou ? 'trumpet' : TT_SE[rnd(TT_SE.length)]);
  if (navigator.vibrate) try { navigator.vibrate(10); } catch (err) { /* 非対応端末 */ }
  const text = ttLineOf(hit);
  TT.bubbles = TT.bubbles.filter(b => b.c !== hit && Math.abs(b.c.x - hit.x) > 170).slice(-2);   // 近くの吹き出しは重ならないよう消す
  const hint = ttq('.tt-hint'); if (hint) hint.style.display = 'none';
  TT.bubbles.push({ c: hit, text, t: 2.6 });
  const nm = hit.maou ? '魔王' : hit.hero ? (HERO_TYPES[hit.id.split('_')[1]] || {}).name || '勇者' : variantShort(hit) + MONSTERS[hit.id].name;
  ttDm(`【${nm}】${text}`, hit.hero ? '#FFE070' : hit.maou ? '#ff9ad0' : '#8fff9a', true);
  const k = 1 + rnd(2);
  for (let i = 0; i < k; i++) setTimeout(() => TT.on && ttDm(EMON_COMMENTS[rnd(EMON_COMMENTS.length)], '#ffffff'), 180 + i * 260);
}
const variantShort = c => c.variant ? `${VARIANT[c.variant].tag}・` : '';
function ttDm(text, color, big) {
  if (!DM.on) return;
  if (TT.dms.length > 14) TT.dms.shift();
  const fs = Math.round(Math.max(14, Math.min(26, TT.h * 0.04)) * (big ? 1.15 : 1));
  const lane = rnd(Math.max(3, Math.floor(TT.h * 0.42 / (fs * 1.4))));
  TT.dms.push({ text, color, fs, x: TT.w + 10, y: TT.h * 0.1 + lane * fs * 1.4 + fs, v: (TT.w + 300) / (12 / DM.speed) * (0.85 + Math.random() * 0.3), wd: 0 });
}
// タイトルを1分さわらずに置いている間は、絵を1秒30回にして飾りの動きを止める（さわるとすぐ戻る）
const TTI = { t: performance.now(), on: false };
for (const k of ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel']) window.addEventListener(k, () => { TTI.t = performance.now(); }, { passive: true, capture: true });
function ttLoop(now) {
  if (!TT.on) { TT.raf = 0; return; }
  if (TTM.on) { TT.last = now; TT.raf = 0; return; }   // 紹介動画の再生中は後ろの群衆を止める（電池対策。止まると ttMovieState が動かし直す）
  const idle = now - TTI.t > (TT.modal ? 15000 : 60000); if (idle !== TTI.on) { TTI.on = idle; $('title').classList.toggle('ttIdle', idle); }
  if ((ECO.on || TT.modal || idle) && now - (TT.lastDraw || 0) < ECO_FRAME - 2) { TT.raf = requestAnimationFrame(ttLoop); return; }   // 省エネ・窓を開いている間（後ろの群衆はほぼ隠れる）は30fps   // 省エネ：タイトルも30fps
  if (now - TT.last < FRAME_MIN && now >= TT.last) { TT.raf = requestAnimationFrame(ttLoop); return; }   // 120Hzの画面でも60fpsまで（電池対策）
  TT.lastDraw = now;
  const dt = Math.min(0.05, (now - TT.last) / 1000 || 0.016); TT.last = now;
  ttUpdate(dt); ttfxUpdate(dt); ttDraw();
  TT.raf = requestAnimationFrame(ttLoop);
}
function ttUpdate(dt) {
  for (const c of TT.crowd) {
    c.ph += dt * c.spd;
    if (c.vy || c.jy < 0) {
      c.vy += c.s * 26 * dt; c.jy += c.vy * dt; c.rot += c.spin * dt;
      if (c.jy >= 0) { c.jy = 0; c.vy = 0; c.rot = 0; c.spin = 0; }
    }
  }
  for (const b of TT.bubbles) b.t -= dt;
  TT.bubbles = TT.bubbles.filter(b => b.t > 0);
  for (const d of TT.dms) d.x -= d.v * dt;
  TT.dms = TT.dms.filter(d => d.x + d.wd > -20);
  // ときどき誰かが勝手に跳ねる・コメントが流れる（にぎやかさ）
  TT.hopT -= dt;
  if (TT.hopT <= 0 && TT.crowd.length) { TT.hopT = 0.5 + Math.random() * 1.2; const c = TT.crowd[rnd(TT.crowd.length)]; if (!c.vy) c.vy = -c.s * (3 + Math.random() * 3); }
  TT.ambT -= dt;
  if (TT.ambT <= 0 && TT.view === 'top') { TT.ambT = 2.2 + Math.random() * 2.5; ttDm(EMON_COMMENTS[rnd(EMON_COMMENTS.length)], '#ffffff'); }
}
function ttDraw() {
  const g = TT.ctx; if (!g) return;
  const dpr = TT.dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, TT.w, TT.h);
  g.imageSmoothingEnabled = false;
  ttfxDrawBack(g);                                           // ライブ・ジオラマ（奥のダンジョン）・火の粉
  // 足もとの地面（奥ほど暗い帯）
  const top = TT.h - (TT.crowd.length ? TT.crowd[0].s * 2.6 : 160);
  const gr = g.createLinearGradient(0, top, 0, TT.h);
  gr.addColorStop(0, 'rgba(60,30,20,0)'); gr.addColorStop(0.35, 'rgba(60,30,20,.75)'); gr.addColorStop(1, 'rgba(30,14,10,.95)');
  g.fillStyle = gr; g.fillRect(0, top, TT.w, TT.h - top);
  let row = -1;
  for (const c of TT.crowd) {
    if (c.row !== row) { row = c.row; g.globalAlpha = c.dark; }
    const f = (c.ph | 0) % 2 ? FRAME_IDLE2 : FRAME_IDLE1;
    const im = ttSprite(c, f); if (!im) continue;
    const bob = -Math.abs(Math.sin(c.ph * 0.9)) * c.s * 0.12;   // ピョコピョコ
    const x = c.x, y = c.y - c.s + bob + c.jy;
    if (c.rot || c.flip) {
      g.save(); g.translate(x + c.s / 2, y + c.s / 2); g.rotate(c.rot); if (c.flip) g.scale(-1, 1);
      g.drawImage(im, -c.s / 2, -c.s / 2, c.s, c.s); g.restore();
    } else g.drawImage(im, x, y, c.s, c.s);
  }
  g.globalAlpha = 1;
  // 吹き出し（白・黒縁）
  for (const b of TT.bubbles) {
    const c = b.c, fs = Math.max(12, Math.min(18, TT.h * 0.028));
    g.font = `bold ${fs}px sans-serif`;
    const text = b.text.length > 26 ? b.text.slice(0, 25) + '…' : b.text;
    const w = g.measureText(text).width + fs * 1.2, h = fs * 1.9;
    let bx = c.x + c.s / 2 - w / 2; bx = Math.max(6, Math.min(TT.w - w - 6, bx));
    const by = c.y - c.s + c.jy - h - fs * 0.9;
    g.globalAlpha = Math.min(1, b.t * 3);
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3;
    roundBox(g, bx, by, w, h, h / 2.4); g.fill(); g.stroke();
    const tx = c.x + c.s / 2;
    g.beginPath(); g.moveTo(Math.max(bx + 10, Math.min(bx + w - 10, tx - 7)), by + h - 1); g.lineTo(tx, by + h + fs * 0.7); g.lineTo(Math.max(bx + 18, Math.min(bx + w - 2, tx + 7)), by + h - 1); g.closePath();
    g.fill(); g.stroke(); g.fillRect(Math.max(bx + 8, tx - 9), by + h - 4, 18, 3);
    g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, bx + w / 2, by + h / 2 + 1);
  }
  g.globalAlpha = 1;
  // 流れる弾幕（黒縁取り）
  g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  for (const d of TT.dms) {
    g.font = `bold ${d.fs}px sans-serif`;
    if (!d.wd) d.wd = g.measureText(d.text).width;
    g.lineWidth = 4; g.strokeStyle = '#000'; g.strokeText(d.text, d.x, d.y);
    g.fillStyle = d.color; g.fillText(d.text, d.x, d.y);
  }
  // 明るさ補正：CSSのfilterは画面に出すたびに全面の計算が要る → 絵を描いた時に1回だけ自分を薄く足して同じ明るさにする（電池対策）
  const up = typeof BRIGHT_V === 'number' ? BRIGHT_V - 1 : 0, own = BK.on && up >= 0;
  if (TT.fltOwn !== own) { TT.fltOwn = own; g.canvas.style.filter = own ? 'none' : ''; }
  if (own && up > 0.005) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = Math.min(1, up); g.globalCompositeOperation = 'lighter'; g.drawImage(g.canvas, 0, 0); g.restore(); }
}

// ----- タイトルの演出強化：ライブ・ジオラマ（動くダンジョン）・火の粉・祝賀弾幕・トロフィー -----
const TTFX_MONS = ['moss', 'bug', 'behemoth', 'lilith', 'cloud', 'dragon', 'lizardman', 'kraken', 'gigagoke', 'hercules'];
const TTFX_HEROES = ['hero_warrior_0', 'hero_mage_0', 'hero_priest_0', 'hero_p12_0', 'hero_p1_0', 'hero_knight_0'];
const TTFX_DM = ['神ゲーきたあああ', '88888888', '伝説の始まり'];
function ttfxInit() { TT.walk = []; TT.embers = []; TT.walkT = 0.2; TT.fxDmT = 1.5; for (let i = 0; i < 6; i++) ttfxSpawn(Math.random() * TT.w); }
function ttfxBand() { const top = TT.h * 0.5, h = Math.max(46, TT.h * 0.14); return { top, h, y: top + h * 0.78 }; }
function ttfxSpawn(x0) {
  const B = ttfxBand(), s = Math.max(28, Math.min(54, B.h * 0.66));
  const r = Math.random(), heroSide = r < 0.38;
  let id, dir;
  if (heroSide) { id = Math.random() < 0.18 ? 'hero_u8_0' : TTFX_HEROES[rnd(TTFX_HEROES.length)]; dir = -1; }   // 右側から勇者たち（ときどきライオネル光）
  else { id = TTFX_MONS[rnd(TTFX_MONS.length)]; dir = Math.random() < 0.5 ? -1 : 1; }
  const x = x0 !== undefined ? x0 : dir < 0 ? TT.w + 20 : -s - 20;
  TT.walk.push({ id, x, y: B.y, s, dir, v: (heroSide ? 46 : 22 + Math.random() * 26) * (B.h / 70), ph: Math.random() * 6, fly: id === 'cloud' || id === 'lilith', glow: id === 'hero_u8_0' });
}
function ttfxUpdate(dt) {
  if (!TT.walk) ttfxInit();
  for (const w of TT.walk) { w.x += w.dir * w.v * dt; w.ph += dt * 6; }
  TT.walk = TT.walk.filter(w => w.x > -120 && w.x < TT.w + 120);
  TT.walkT -= dt; if (TT.walkT <= 0 && TT.walk.length < 14) { TT.walkT = 0.9 + Math.random() * 1.4; ttfxSpawn(); }
  // 火の粉・光の粒子（ロゴの周りへ舞い上がる）
  if (!ECO.on || TT.embers.length < 18) for (let i = 0; i < (ECO.on ? 1 : 2); i++) if (Math.random() < 0.6) TT.embers.push({ x: TT.w * (0.15 + Math.random() * 0.7), y: TT.h * (0.42 + Math.random() * 0.12), vx: (Math.random() - 0.5) * 18, vy: -30 - Math.random() * 50, t: 1.6 + Math.random() * 1.4, c: Math.random() < 0.6 ? '#ffb030' : Math.random() < 0.5 ? '#ff4a2a' : '#fff6a0' });
  for (const e of TT.embers) { e.x += e.vx * dt + Math.sin(e.t * 5) * 0.4; e.y += e.vy * dt; e.t -= dt; }
  TT.embers = TT.embers.filter(e => e.t > 0).slice(-90);
  TT.fxDmT -= dt; if (TT.fxDmT <= 0 && TT.view === 'top') { TT.fxDmT = 3 + Math.random() * 3; ttDm(TTFX_DM[rnd(3)], ['#ffd84a', '#ffffff', '#ff9ad8'][rnd(3)]); }   // うっすら祝賀コメント
}
function ttfxDrawBack(g) {
  const B = ttfxBand();
  // 奥のダンジョン（土の断面と通路）
  g.fillStyle = 'rgba(40,24,14,.82)'; g.fillRect(0, B.top - 10, TT.w, B.h + 20);
  g.fillStyle = 'rgba(14,8,6,.9)'; g.fillRect(0, B.top + B.h * 0.18, TT.w, B.h * 0.68);
  g.fillStyle = 'rgba(90,60,30,.35)';
  for (let x = ((-performance.now() / 80) % 40) - 40; x < TT.w; x += 40) { g.fillRect(x, B.top - 6, 14, 4); g.fillRect(x + 20, B.top + B.h + 6, 10, 3); }
  for (let i = 0; i < 5; i++) { const tx = (i + 0.5) * TT.w / 5; g.fillStyle = 'rgba(255,140,40,.18)'; g.beginPath(); g.arc(tx, B.top + B.h * 0.3, 18, 0, 6.283); g.fill(); g.fillStyle = '#ffb040'; g.fillRect(tx - 2, B.top + B.h * 0.26 + Math.sin(performance.now() / 120 + i) * 1.5, 4, 6); }   // 松明
  // 歩き回る魔物・勇者
  for (const w of TT.walk) {
    const f = (w.ph | 0) % 2 ? FRAME_IDLE2 : FRAME_IDLE1, im = charFrame(w.id, f); if (!im) continue;
    const y = w.y - w.s - (w.fly ? 6 + Math.sin(w.ph) * 4 : Math.abs(Math.sin(w.ph * 0.8)) * 3);
    if (w.glow) { g.fillStyle = 'rgba(255,216,74,.35)'; g.beginPath(); g.arc(w.x + w.s / 2, y + w.s * 0.4, w.s * 0.6, 0, 6.283); g.fill();
      for (let j = 1; j <= 3; j++) { g.globalAlpha = 0.3 - j * 0.08; g.drawImage(im, w.x - w.dir * j * 8, y, w.s, w.s); } g.globalAlpha = 1; }
    if (w.dir > 0) { g.save(); g.translate(w.x + w.s, y); g.scale(-1, 1); g.drawImage(im, 0, 0, w.s, w.s); g.restore(); } else g.drawImage(im, w.x, y, w.s, w.s);
  }
  // 火の粉
  for (const e of TT.embers) { g.globalAlpha = Math.min(1, e.t); g.fillStyle = e.c; g.fillRect(e.x, e.y, 3, 3); }
  g.globalAlpha = 1;
}
// トロフィー（セーブデータ連動）：図鑑コンプ率（通常／総合）・第五編クリア・裏ストーリークリア
function ttTrophiesHTML() {
  const base = DEX.filter(d => !d.forbidden), bOk = base.filter(d => dex.has(d.id)).length;
  let all = base.length, allOk = bOk;
  try { const sl = specialSlots(), fus = DEX.filter(d => d.forbidden); all += sl.length + fus.length; allOk += sl.filter(([id, k]) => (variantStore[id] || {})[k]).length + fus.filter(d => dex.has(d.id)).length; } catch (e) {}
  const pb = Math.floor(bOk / base.length * 100), pa = Math.floor(allOk / Math.max(1, all) * 100);
  const e5 = !!loadJSON(STORE_E5_TITLE, false), ura = !!loadJSON(STORE_URA_TITLE, false);
  const tr = (on, icon, name, sub, sh) => `<div class="tr ${on ? 'on' : 'off'}" title="${name}"><i>${on ? icon : '🔒'}</i><span><b>${name}</b><em>${sh}</em><small>${sub}</small></span></div>`;
  return `<div class="tt-trophies">
    ${tr(pb > 0, pb >= 100 ? '🏆' : '📖', `図鑑 通常種 ${pb}%`, `${bOk}/${base.length}`, `通常${pb}%`)}
    ${tr(pa > 0, pa >= 100 ? '🏆' : '🧬', `図鑑 総合 ${pa}%`, `${allOk}/${all}`, `総合${pa}%`)}
    ${tr(e5, '🌋', '『生態系の創造主』', e5 ? '第五編クリア' : '第五編をクリアで獲得', '創造主')}
    ${tr(ura, '👑', '『裏世界の征服者』', ura ? '裏ストーリークリア' : '裏ストーリーをクリアで獲得', '征服者')}
    ${(() => { const T = typeof gloryBestTrophy === 'function' ? gloryBestTrophy() : null, s = typeof gloryStreak === 'function' ? gloryStreak() : { gloryMaxStreak: 0 };
      return `<div class="tr ${T ? 'on glory' : 'off'}" title="${T ? T.name + '：' + T.desc : '栄光の間で連勝すると獲得'}"><i>${T ? T.icon : '🔒'}</i><span><b>${T ? `『${T.title}』` : '栄光の間の称号'}</b><em>${T ? T.name.replace('トロフィー', '') : '栄光'}</em><small>${T ? `最高 ${s.gloryMaxStreak}連勝` : '栄光の間で1連勝で獲得'}</small></span></div>`; })()}</div>`;
}
bootGame();
window.__title = { TT, titleShow, titleHide, ttSetView, ttGo, ttStart, ttStartStage, ttModal, ttTapAt: (x, y) => ttTapCrowd({ clientX: x, clientY: y }), modes: () => TT.modes };

// ----- 章ごとの「勇者に勝てる魔物のLv」の目安 -----
// その章でいちばん強い勇者パーティ（全ウェーブ中の最大）を、魔物1体で倒せる最低Lvを系統ごとに計算する。
// 勝ち負け＝（魔物HP×魔物の毎秒ダメージ）と（パーティ合計HP×パーティ合計の毎秒ダメージ）の比較。僧侶の回復ぶん、パーティHPを少し上乗せ
function heroAvgFor(req, e, prog) {
  if (HERO_TYPES[req] && HERO_TYPES[req].persona) { const S = HERO_TYPES[req]; return { hp: S.hp, dps: S.atk / (S.atkInt / HERO_PACE), heal: S.role === 'healer' }; }
  const E = EDITIONS[e], maxTier = E.tierLo + Math.min(E.tierHi - E.tierLo, Math.floor(prog * (E.tierHi - E.tierLo + 1))), minTier = Math.max(1, E.tierLo - 1);
  const arches = REQ_ARCH[req] || [req];
  let pool = HERO_DATA.filter(d => !d.boss && arches.includes(d.arch) && d.tier <= maxTier && d.tier >= minTier);
  if (!pool.length) { const any = HERO_DATA.filter(d => !d.boss && arches.includes(d.arch)); if (!any.length) { const S = HERO_TYPES[req]; return S ? { hp: S.hp, dps: S.atk / (S.atkInt / HERO_PACE), heal: S.role === 'healer' } : null; }
    const mt = Math.min(...any.map(d => d.tier)); pool = any.filter(d => d.tier === mt); }
  let hp = 0, dps = 0, wt = 0, heal = 0;
  for (const d of pool) { const S = HERO_TYPES[personaId(d.no)], w = d.tier === maxTier ? 3 : 1; if (!S) continue; hp += S.hp * w; dps += S.atk / (S.atkInt / HERO_PACE) * w; heal += (S.role === 'healer' ? 1 : 0) * w; wt += w; }
  return wt ? { hp: hp / wt, dps: dps / wt, heal: heal / wt > 0.5 } : null;
}
function chapterThreat(e, ci) {
  const D = ED_DATA[e], C = D.chapters[ci], E = EDITIONS[e], dif = DIFF(), last = Math.max(1, D.stages.length - 1);
  let best = 0;
  for (let si = C.from; si <= C.to; si++) for (const wv of D.stages[si].waves || []) {
    const prog = si / last, scale = 1 + 0.06 * ci;
    let hp = 0, dps = 0, heals = 0;
    const party = [...wv.party]; for (let k = 0; k < (dif.extra || 0); k++) party.push('warrior');
    for (const r of party) { const a = heroAvgFor(r, e, prog); if (!a) continue; hp += a.hp; dps += a.dps; if (a.heal) heals++; }
    const bal = heroBalOf(e, ci, (G && G.diff) || 'normal');   // 章ごとの強さの表も目安に反映
    hp *= HERO_HP_MUL * scale * E.hpMul * bal * dif.heroHp * (1 + 0.15 * heals); dps *= scale * E.atkMul * bal * dif.heroAtk;
    best = Math.max(best, hp * dps);
  }
  const out = {};
  for (const g of Object.keys(EVO)) {
    const t = EVO[g].tree; out[g] = 0;
    for (let i = 0; i < t.length; i++) { const S = MONSTERS[t[i]]; if (!S) continue; if (S.hp * (S.atk / Math.max(0.2, S.atkInt || 1)) >= best) { out[g] = i + 1; break; } }
  }
  return out;
}
const isAdminView = () => window.YD_ADMIN === true || (typeof shopOp === 'function' && shopOp());
const THREAT_NAME = { moss: 'コケ', bug: 'ムシ', lizard: 'リザード', mana: 'デーモン', aqua: '水棲', turtle: 'カメ', element: '精霊', skel: 'ガイコツ', dragon: 'ドラゴン', lilith: 'リリス' };
function threatHTML(e, ci) {
  if (!isAdminView()) return '';   // 管理者（運営者モード／公開版の管理者アカウント）だけに表示
  const t = chapterThreat(e, ci);
  const chips = Object.keys(t).map(g => `<span class="thr ${t[g] ? '' : 'no'}" title="${EVO[g].name}">${(id => iconHTML('chr:' + id, 18))(EVO[g].tree[Math.max(0, (t[g] || EVO[g].tree.length) - 1)])}<b>${THREAT_NAME[g] || EVO[g].name.replace('系', '')}</b>${t[g] ? `Lv${t[g]}〜` : '✕'}</span>`).join('');
  return `<div class="st-thr"><small>🛡 管理者用｜この章の勇者パーティに<b>1体で勝てる</b>魔物の目安</small>${chips}</div>`;
}

// 公開版：管理者以外で「全キャラ図鑑完成」がONのまま残っていたら、ONにする前の図鑑に1回だけ戻す（ほかのデータには触れない）
try { if (!ydIsAdmin() && dexFullOn()) { dexRestore(); console.info('全キャラ図鑑完成をOFFにして、元の図鑑に戻しました'); } } catch (e) { console.warn('図鑑を元に戻せませんでした', e); }
