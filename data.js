// 勇者のくせに… ダンジョン生態系シミュレーション（外部ファイル不要・Web Audio API／Canvasのみ）
// data.js：静的マスターデータ（勇者82名・掛け合い15ペア・見物衆コメント300種・魔界カード120種・10段階進化・図鑑）
'use strict';
// ----- 保存データの読み書き（壊れたデータ・保存できない環境でもエラーにしない） -----
function loadJSON(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できない環境では無視 */ } }
// =====================================================================
//  ゲーム設定（数値はここでまとめて調整できます）
// =====================================================================
const W = 40, H = 50, CS = 32, SPR = 16;        // マップ 40×50マス、1マス32px（16×16ドットを2倍表示）
const VW = 30, VH = 17;                         // 画面に映るのは 30×17マス（カメラでスクロール）
const ENTRANCE = { x: 20, y: 0 };
const THRONE   = { x: 20, y: 45 };
const INITIAL_POWER = 150;
const POWER_REGEN_SEC = 2.0;          // この秒数ごとに掘パワー+1
const STALL_LIMIT = 200;               // 新しいマスを踏まない歩数がこれを超えると、勇者は直接魔王を探しに行く
const WATER_INTERVAL = 0.15;          // 魔水・粘液・蒸気・ハス判定の固定タイムステップ（秒）。描画は毎フレーム、重い計算はこの間隔でまとめて行う
const WATER_CAP = 10;                 // 1マスの標準満タン水量（本家の「100」に相当）
const WATER_OVER = 15;                // 水圧で一時的に溜められる最大水量（「150」に相当）。超えた分は真上へ押し上がる
const SPRING_TOTAL = 150;             // 水源1つから湧き出る総水量（出し切ると枯れる）
const SPRING_RATE = 3.75;             // 水源から1回の計算で湧き出る量
const WET_LEVEL = 0.5;                // この水量以上のマスを「魔水がある」とみなす
const WATER_SLOW = 1 / 0.6;           // 魔水の中では移動速度0.6倍（移動間隔×1.67、水棲魔物は除く）
const WATER_FIRE = 0.5;               // 魔水の中の相手には火属性の攻撃が半減
const FIRE_RE = /サラマンダー|ドラゴン|イフリート|フェニックス|ファイア|炎|レッド|バハムート/;   // 火属性の魔物（名前で判定）
const TURTLE_BREED_BONUS = 1.2;       // 亀系：毎秒の繁殖ゲージ加算（産卵を多めに）
const FALL_SLOW = 3.0;                // 勇者が滝を通る時は移動間隔×3（押し戻される）
const SWAMP_SLOW = 2.5;               // 泥沼の上の勇者は移動間隔×2.5
const CARRY_SLOW = 2.0;               // 魔王を運んでいる間は移動速度が半分
const AURA_RANGE = 2, AURA_MULT = 1.5;
const MIMIC_COST = 10, SWAMP_COST = 5, MIMIC_DMG = 70, MIMIC_SIGHT = 3;
const SHOCK_RANGE = 3, SHOCK_STUN = 2.0, SHOCK_DMG = 5;
const SHOCK_CD = [20, 14, 9];         // 魔王の衝撃波クールタイム（強化Lv1〜3）
const PICK_BONUS = [100, 160, 220];   /* 強化1回ごとの増加量を倍に（以前+30） */      // 次ステージ開始時の掘パワー補充（ツルハシLv1〜3）
// 勇者の行動速度：移動・攻撃とも従来の0.75倍（観察・介入の猶予を作る）。減速が重なっても1歩の間隔は HERO_MAX_STEP 秒まで
const HERO_PACE = 0.75, HERO_MAX_STEP = 2.5;
const HERO_SPEED = 1.4;               // 勇者の探索移動を1.4倍速に（広いマップ向け）
const MONSTER_SPEED = 0.65;           // 魔物の基本移動速度（観察しやすいよう従来の0.5倍）。種族ごとの速さの個性は SPEED_MUL で付ける
const HUNGER_MULT = 0.5;              // 満腹度の減り方を半分に
const SEARCH_RANGE = 6;               // ムシ→コケ、トカゲ→ムシを探す範囲（マス）
// 地層ごとの土の配合（養分率・魔分率と、それぞれのLv1/2/3の割合）
const LAYERS = [
  { to: 15, nut: 0.12, nutLv: [0.8, 0.95], mana: 0.05, manaLv: [0.85, 0.98], pillars: 0 },     // 浅い層
  { to: 35, nut: 0.30, nutLv: [0.45, 0.85], mana: 0.14, manaLv: [0.6, 0.9], pillars: 0 },      // 中部：水脈もここ
  { to: 49, nut: 0.30, nutLv: [0.2, 0.6],  mana: 0.18, manaLv: [0.3, 0.7], pillars: 0.035 },   // 深部：岩盤の柱
];
const LEVEL_MULT = [1, 1.3, 1.6];     // 種族Lv1〜3のHP・攻撃力倍率
const UPG_COST = [10, 20];            // Lv1→2、Lv2→3 に必要な魔界ポイント

// 難易度（タイトルで選ぶ）
const DIFFICULTIES = {
  easy:   { name: 'かんたん', sub: '見習い破壊神モード', desc: '掘パワー1.5倍・補充1.3倍、魔物の空腹がゆっくり、勇者のHP・攻撃力0.8倍',
            power: 1.5, refill: 1.3, hunger: 0.7, heroHp: 0.8, heroAtk: 0.8, heroSpeed: 1, extra: 0, statusRecover: 1, score: 1 },
  normal: { name: 'ふつう', sub: '一人前の破壊神モード', desc: '標準バランス。原作に近い歯ごたえ',
            power: 1, refill: 1, hunger: 1, heroHp: 1, heroAtk: 1, heroSpeed: 1, extra: 0, statusRecover: 1, score: 1 },
  hard:   { name: '破壊神モード', sub: '激ムズ・上級者向け', desc: '掘パワー0.8倍、勇者パーティが1人増え、HP1.8倍・攻撃力1.8倍・移動速度1.3倍、状態異常から早く回復。スコア×1.5',
            power: 0.8, refill: 1, hunger: 1, heroHp: 1.8, heroAtk: 1.8, heroSpeed: 1.3, extra: 1, statusRecover: 0.6, score: 1.5 },
};
// 全3章・全10ステージ。同じ章の中ではダンジョンを引き継ぎ、新しい章では新しい地形へ引っ越す
// 全8章（各章の最後のステージをクリアすると次の章が解放される）
//  sealed：最初から土の奥に眠っている「封印された異常種」の数（第3章〜）／gifts：高濃度ブロックの数／tactic：勇者が使い始める特殊行動
const CHAPTERS_E1 = [
  { name: '第1章 はじまりの洞窟',       map: 'cave',  from: 0,  to: 2,  sealed: 0, gifts: 3,  hint: 'まずは養分の土を掘ってコケを増やそう', tactic: '基本の勇者だけ' },
  { name: '第2章 地下水脈の迷宮',       map: 'water', from: 3,  to: 4,  sealed: 0, gifts: 5,  hint: '水源を掘ると魔水が湧く。水棲系の出番', tactic: '光の精霊・蘇生・お宝掘りが解禁' },
  { name: '第3章 蓮咲く地底湖',         map: 'water', from: 5,  to: 6,  sealed: 1, gifts: 7,  hint: '土の奥に異常種が封印されている（隣を掘ると赤く光る）', tactic: '大魔法の詠唱が解禁' },
  { name: '第4章 魔界の門',             map: 'abyss', from: 7,  to: 8,  sealed: 2, gifts: 9,  hint: '魔分が濃い。魔法陣で大悪魔を狙え', tactic: 'セーブクリスタルが解禁' },
  { name: '第5章 灼熱の溶岩洞',         map: 'lava',  from: 9,  to: 10, sealed: 3, gifts: 11, hint: 'マグマが多い。地熱でトカゲ系が育つ', tactic: '勇者パーティが1人増える' },
  { name: '第6章 盗賊ギルドの抜け道',   map: 'maze',  from: 11, to: 12, sealed: 4, gifts: 13, hint: '岩盤だらけの迷路。宝箱を盗賊に奪われるな', tactic: 'クリスタル設置率アップ' },
  { name: '第7章 天空の聖騎士団',       map: 'sky',   from: 13, to: 14, sealed: 5, gifts: 15, hint: '聖騎士の竜特攻に注意。異常種を盾にしよう', tactic: '大魔法の間隔が短くなる' },
  { name: '第8章 魔界最深部・最終決戦', map: 'abyss', from: 15, to: 15, sealed: 6, gifts: 18, hint: '伝説の勇者が来る。総力戦だ', tactic: 'すべての特殊行動が最大に' },
];
const STAGES_E1 = [
  { name: 'はじまりの洞窟',     waves: [ { t: 40, party: ['warrior', 'priest'] } ] },
  { name: 'ひんやり坑道',       waves: [ { t: 40, party: ['warrior', 'mage', 'priest'] } ] },
  { name: '騎士団の襲来',       boss: true, waves: [ { t: 45, party: ['knight', 'warrior', 'priest'] } ] },
  { name: '水脈の入口',         waves: [ { t: 40, party: ['warrior', 'priest'] }, { t: 70, party: ['thief', 'mage'] } ] },
  { name: 'しずくの回廊',       waves: [ { t: 40, party: ['warrior', 'mage', 'priest'] }, { t: 75, party: ['thief', 'thief'] } ] },
  { name: '蓮咲く地底湖',       waves: [ { t: 40, party: ['warrior', 'mage', 'priest'] }, { t: 70, party: ['knight', 'priest'] }, { t: 100, party: ['thief', 'mage'] } ] },
  { name: '大魔導士と聖騎士',   boss: true, waves: [ { t: 45, party: ['paladin', 'archmage', 'warrior', 'priest'] } ] },
  { name: '魔界の門',           waves: [ { t: 40, party: ['thief', 'thief', 'thief'] }, { t: 70, party: ['knight', 'mage', 'priest'] } ] },
  { name: '盗賊団の夜',         waves: [ { t: 35, party: ['thief', 'thief', 'thief', 'thief'] }, { t: 60, party: ['paladin', 'archmage', 'priest'] } ] },
  { name: '溶岩の吹き抜け',     waves: [ { t: 40, party: ['knight', 'mage', 'priest', 'warrior'] }, { t: 75, party: ['thief', 'thief', 'archmage'] } ] },
  { name: '炎の騎士団',         boss: true, waves: [ { t: 45, party: ['paladin', 'knight', 'archmage', 'priest'] }, { t: 90, party: ['warrior', 'warrior', 'mage', 'priest'] } ] },
  { name: '盗賊ギルド',         waves: [ { t: 35, party: ['thief', 'thief', 'thief', 'thief', 'mage'] }, { t: 70, party: ['knight', 'sage', 'warrior'] } ] },
  { name: '影の工兵隊',         waves: [ { t: 40, party: ['warrior', 'warrior', 'knight', 'priest'] }, { t: 75, party: ['thief', 'archmage', 'priest', 'buddy'] } ] },
  { name: '天空の聖騎士団',     waves: [ { t: 40, party: ['paladin', 'paladin', 'priest', 'archmage'] }, { t: 80, party: ['knight', 'knight', 'sage'] } ] },
  { name: '賢者の塔',           boss: true, waves: [ { t: 45, party: ['sage', 'archmage', 'paladin', 'buddy'] }, { t: 90, party: ['hero', 'priest', 'mage', 'thief'] } ] },
  { name: 'グランドフィナーレ', boss: true, waves: [ { t: 45, party: ['hero', 'sage', 'paladin', 'buddy'] }, { t: 95, party: ['hero', 'sage', 'paladin', 'buddy'] } ] },
];
// 章ごとの地形（養分・魔分の配合、岩盤の柱、水源の数）
const MAPS = {
  cave:  { layers: null, pillarsFrom: 36, pillars: 0.035, springs: 3 },
  water: { layers: [ { to: 15, nut: 0.14, nutLv: [0.7, 0.93], mana: 0.05, manaLv: [0.85, 0.98] },
                     { to: 35, nut: 0.28, nutLv: [0.45, 0.85], mana: 0.12, manaLv: [0.6, 0.9] },
                     { to: 49, nut: 0.26, nutLv: [0.3, 0.7],  mana: 0.14, manaLv: [0.4, 0.8] } ],
           pillarsFrom: 16, pillars: 0.05, springs: 12, springsFrom: 16, springsTo: 44 },
  abyss: { layers: [ { to: 15, nut: 0.07, nutLv: [0.7, 0.95], mana: 0.18, manaLv: [0.4, 0.8] },
                     { to: 35, nut: 0.08, nutLv: [0.5, 0.9],  mana: 0.24, manaLv: [0.25, 0.6] },
                     { to: 49, nut: 0.10, nutLv: [0.4, 0.8],  mana: 0.28, manaLv: [0.15, 0.45] } ],
           pillarsFrom: 8, pillars: 0.06, springs: 2 },
  lava:  { layers: [ { to: 15, nut: 0.16, nutLv: [0.6, 0.9],  mana: 0.08, manaLv: [0.7, 0.95] },
                     { to: 35, nut: 0.20, nutLv: [0.4, 0.8],  mana: 0.12, manaLv: [0.5, 0.85] },
                     { to: 49, nut: 0.18, nutLv: [0.3, 0.7],  mana: 0.16, manaLv: [0.4, 0.8] } ],
           pillarsFrom: 20, pillars: 0.04, springs: 3, magma: 12, magmaFrom: 14 },
  maze:  { layers: null, pillarsFrom: 6, pillars: 0.11, springs: 4, magma: 3 },
  sky:   { layers: [ { to: 15, nut: 0.20, nutLv: [0.5, 0.85], mana: 0.16, manaLv: [0.5, 0.85] },
                     { to: 35, nut: 0.22, nutLv: [0.4, 0.8],  mana: 0.20, manaLv: [0.4, 0.75] },
                     { to: 49, nut: 0.20, nutLv: [0.3, 0.7],  mana: 0.24, manaLv: [0.3, 0.65] } ],
           pillarsFrom: 12, pillars: 0.05, springs: 8, springsFrom: 10, springsTo: 40 },
};


// 勇者ジョブ（hand: 右手法/左手法、role: melee=近接 / mage=魔法弾 / healer=回復）
const HERO_TYPES = {
  warrior: { name: '見習いせんし', color: '#3a7bff', hp: 100, atk: 10, atkInt: 0.7, moveInt: 0.45, hand: 'right', role: 'melee',  pts: 10, greedy: true },
  thief:   { name: 'とうぞく',     color: '#e0a020', hp: 70,  atk: 8,  atkInt: 0.5, moveInt: 0.22, hand: 'left',  role: 'melee',  pts: 10, greedy: true },
  mage:    { name: 'まほうつかい', color: '#a040e0', hp: 60,  atk: 25, atkInt: 1.5, moveInt: 0.75, hand: 'right', role: 'mage',   pts: 10, range: 2, area: 1 },
  priest:  { name: 'そうりょ',     color: '#e8e8a0', hp: 80,  atk: 5,  atkInt: 0.7, moveInt: 0.45, hand: 'left',  role: 'healer', pts: 10, heal: 20, healInt: 2.0, healBelow: 0.75 },
  hero:    { name: 'ゆうしゃ',     color: '#ff4060', hp: 300, atk: 35, atkInt: 0.7, moveInt: 0.4,  hand: 'right', role: 'melee',  pts: 30, greedy: true },
  knight:  { name: '騎士団長',     color: '#c0c0d0', hp: 180, atk: 16, atkInt: 0.7, moveInt: 0.45, hand: 'right', role: 'melee',  pts: 20, greedy: true },
  archmage:{ name: '大魔導士',     color: '#6020c0', hp: 90,  atk: 35, atkInt: 1.6, moveInt: 0.7,  hand: 'right', role: 'mage',   pts: 20, range: 3, area: 1 },
  paladin: { name: '聖騎士',       color: '#f0e0a0', hp: 260, atk: 14, atkInt: 0.8, moveInt: 0.5,  hand: 'left',  role: 'melee',  pts: 20, def: 0.6 },
  sage:    { name: 'けんじゃ',     color: '#40c0a0', hp: 120, atk: 28, atkInt: 1.5, moveInt: 0.5,  hand: 'left',  role: 'healer', pts: 25, heal: 25, healInt: 2.5, healBelow: 0.8, healAll: true, range: 3, area: 1 },
  buddy:   { name: 'ゆうしゃの仲間', color: '#ff9040', hp: 200, atk: 25, atkInt: 0.7, moveInt: 0.42, hand: 'right', role: 'melee', pts: 20, greedy: true },
};

// 魔物（group は種族の系統。進化ツリーは EVO を参照）
const MONSTERS = {
  // コケ系
  moss:       { name: 'ニジリゴケ',     group: 'moss',   hp: 15,  atk: 3,  atkInt: 1.0, moveInt: 0.9,  hungerDecay: 1.2, cap: 100, life: 150, mossLike: true, carryMax: 5 },
  yawaragoke: { name: 'ヤワラカゴケ',   group: 'moss',   hp: 25,  atk: 4,  atkInt: 1.0, moveInt: 0.7,  hungerDecay: 1.1, cap: 100, life: 170, mossLike: true, carryMax: 8, depositBoost: true },
  megamoss:   { name: 'メガゴケ',       group: 'moss',   hp: 60,  atk: 6,  atkInt: 1.0, moveInt: 1.0,  hungerDecay: 1.0, cap: 100, life: 220, mossLike: true, carryMax: 12, slime: true, big: true },
  manamoss:   { name: '魔分ゴケ',       group: 'moss',   hp: 20,  atk: 3,  atkInt: 1.0, moveInt: 0.9,  hungerDecay: 1.2, cap: 100, life: 150, mossLike: true, carriesMana: true, carryMax: 5 },
  // ムシ系
  bug:        { name: 'ガジガジムシ',   group: 'bug',    hp: 30,  atk: 6,  atkInt: 0.8, moveInt: 0.6,  hungerDecay: 2.2, cap: 50, herb: true, breedGain: 40, manaDrop: 3 },
  oogaji:     { name: 'オオガジガジムシ', group: 'bug',  hp: 50,  atk: 9,  atkInt: 0.8, moveInt: 0.55, hungerDecay: 2.0, cap: 50, herb: true, breedGain: 60, manaDrop: 6 },
  ganesha:    { name: 'ガネーシャ',     group: 'bug',    hp: 260, atk: 8,  atkInt: 1.0, moveInt: 0.9,  hungerDecay: 1.6, cap: 50, herb: true, breedGain: 0, manaDrop: 4, def: 0.5, taunt: 2, skill: 'guard', big: true },
  // トカゲ系
  lizard:     { name: 'トカゲおとこ',   group: 'lizard', hp: 100, atk: 18, atkInt: 0.8, moveInt: 0.55, hungerDecay: 1.6, cap: 40, carn: true, breeds: true },
  lizardman:  { name: 'リザードマン',   group: 'lizard', hp: 150, atk: 15, atkInt: 0.8, moveInt: 0.45, hungerDecay: 1.6, cap: 40, carn: true, breeds: true, double: true },
  dragon:     { name: 'ドラゴン',       group: 'lizard', hp: 300, atk: 24, atkInt: 1.1, moveInt: 0.8,  hungerDecay: 1.4, cap: 40, carn: true, skill: 'breath', big: true },
  // 魔分系
  skel:       { name: 'スケルトン',     group: 'mana',   hp: 80,  atk: 12, atkInt: 0.8, moveInt: 0.7,  hungerDecay: 0.7, cap: 40, manaEater: true, manaDrop: 2 },
  deathknight:{ name: 'デスナイト',     group: 'mana',   hp: 180, atk: 16, atkInt: 0.9, moveInt: 0.75, hungerDecay: 0.7, cap: 40, manaEater: true, manaDrop: 3, def: 0.6 },
  demonlord:  { name: 'デーモンロード', group: 'mana',   hp: 220, atk: 20, atkInt: 1.2, moveInt: 0.7,  hungerDecay: 0.9, cap: 40, manaEater: true, manaDrop: 5, skill: 'meteor', big: true },
  lilith:     { name: 'リリス',         group: 'mana',   hp: 50,  atk: 12, atkInt: 1.1, moveInt: 0.6,  hungerDecay: 0.8, cap: 40, manaEater: true, manaDrop: 3, range: 3 },
  element:    { name: 'エレメント',     group: 'mana',   hp: 40,  atk: 15, atkInt: 1.6, moveInt: 0.6,  hungerDecay: 0.8, cap: 40, manaEater: true, manaDrop: 3, range: 3, areaAtk: true },
  // 水棲系
  mizugoke:   { name: 'ミズゴケ',       group: 'aqua',   hp: 12,  atk: 2,  atkInt: 1.0, moveWater: 0.5, moveLand: 2.0, hungerDecay: 1.0, cap: 60, life: 150, aquatic: true },
  tadpole:    { name: 'オタマジャクシ', group: 'aqua',   hp: 25,  atk: 4,  atkInt: 0.9, moveWater: 0.35, moveLand: 1.8, hungerDecay: 2.0, cap: 40, aquatic: true },
  lore:       { name: 'ローレライ',     group: 'aqua',   hp: 40,  atk: 6,  atkInt: 0.9, moveWater: 0.25, moveLand: 1.2, hungerDecay: 1.0, cap: 40, aquatic: true, aqHunter: true, breeds: true, aura: 2 },
  siren:      { name: 'セイレーン',     group: 'aqua',   hp: 70,  atk: 9,  atkInt: 0.9, moveWater: 0.25, moveLand: 1.0, hungerDecay: 1.0, cap: 40, aquatic: true, aqHunter: true, breeds: true, aura: 3, skill: 'lullaby' },
  // 水棲ガメ系（甲羅が硬い。ミズゴケを食べ、産卵の時だけ上陸する）
  kappagame:  { name: 'カッパガメ',     group: 'turtle', hp: 70,  atk: 5,  atkInt: 1.0, moveWater: 0.5, moveLand: 1.4, hungerDecay: 1.0, cap: 30, aquatic: true, turtle: true, def: 0.5, physRes: true },
  yoroigame:  { name: 'ヨロイガメ',     group: 'turtle', hp: 120, atk: 8,  atkInt: 1.0, moveWater: 0.5, moveLand: 1.4, hungerDecay: 1.0, cap: 30, aquatic: true, turtle: true, def: 0.45, physRes: true },
  iwayamagame:{ name: 'イワヤマガメ',   group: 'turtle', hp: 240, atk: 12, atkInt: 1.1, moveWater: 0.55, moveLand: 1.5, hungerDecay: 0.9, cap: 30, aquatic: true, turtle: true, def: 0.4, physRes: true, big: true },
  kraken:     { name: 'クラーケン',     group: 'aqua',   hp: 200, atk: 16, atkInt: 1.3, moveWater: 0.5, moveLand: 1.6, hungerDecay: 0.8, cap: 40, aquatic: true, aqHunter: true, range: 2, areaAtk: true, skill: 'maelstrom', big: true },
};
// 種族進化ツリー：強化画面で系統のLvを上げると、次のステージから掘った瞬間に上位種が生まれる
const EVO = {
  moss:   { name: 'コケ系',   from: '養分Lv1の土', tree: ['moss', 'yawaragoke', 'megamoss'],
            skills: ['養分を運んで土に配る', '移動が速く、運ぶ養分が1.5倍', '【粘液トラップ散布】通った床に金色の粘液。踏んだ勇者は鈍足。2マス同時に養分を配る'] },
  bug:    { name: 'ムシ系',   from: '養分Lv2の土', tree: ['bug', 'oogaji', 'ganesha'],
            skills: ['コケを食べて増え、死ぬと魔分を放つ', '繁殖が1.5倍速く、死亡時の魔分が2倍', '【鉄壁の甲羅ガード＆挑発】周囲2マスの勇者を引きつけ、受けるダメージ50%カット。隣の仲間も守る'] },
  lizard: { name: 'トカゲ系', from: '養分Lv3の土', tree: ['lizard', 'lizardman', 'dragon'],
            skills: ['ムシを食べて増える主力', '【疾風二連撃】毎回2連続で斬りつける。足も速い', '【ヘルファイア・ブレス】前方4マスに炎の息。大ダメージ＋炎上'] },
  mana:   { name: '魔分系',   from: '魔分の土', tree: ['skel', 'deathknight', 'demonlord'],
            skills: ['魔分を吸って生きる骨の戦士', '盾持ち。受けるダメージ40%カット', '【ダークメテオ】離れた後衛の頭上に闇の魔力球を落として爆発'] },
  turtle: { name: '水棲ガメ系', from: '水気＋魔分寄りの土', tree: ['kappagame', 'yoroigame', 'iwayamagame'], skills: [] },
  aqua:   { name: '水棲系',   from: '水気を含んだ土', tree: ['lore', 'siren', 'kraken'],
            skills: ['歌で周囲2マスの仲間の攻撃1.5倍', '歌の範囲3マス＋【魅惑のララバイ】周囲の勇者を眠らせる', '【メイルシュトローム】水中で大渦を起こし、連続ダメージ＋鈍足。水中では攻撃1.5倍'] },
};
const EVO_COST = [10, 20];            // Lv1→2、Lv2→3 に必要な魔界ポイント（BP）
// 勇者の状態異常
const BURN_TIME = 4, BURN_DPS = 5, SLEEP_TIME = 3, SLOW_TIME = 3, SLOW_MULT = 2, SLIME_TIME = 6;
// 上位種のスキル（cd=クールタイム秒、windup=発動前の白フラッシュ秒）
const SKILLS = {
  breath:    { cd: 6, windup: 0.15, range: 4, mult: 1.5 },
  meteor:    { cd: 5, windup: 0.15, range: 6, mult: 1.4, delay: 0.45 },
  lullaby:   { cd: 7, windup: 0.15, range: 3, chance: 0.6 },
  maelstrom: { cd: 6, windup: 0.15, range: 2, hits: 3, mult: 0.6 },
  guard:     { cd: 8, windup: 0.15, range: 2, time: 4 },
};
const GROUP_NAMES = { turtle: '水棲ガメ系', moss: 'コケ系', bug: 'ムシ系', lizard: 'トカゲおとこ', mana: '魔分系（スケルトン・リリス・ドラゴン）', aqua: '水棲系（ミズゴケ・オタマジャクシ・ローレライ・クラーケン）' };

// つつき進化：ツルハシで魔物をクリックすると、掘パワーを払ってその場で変異する
const MUTATIONS = {
  moss:       { cost: 15, to: ['yawaragoke', 'manamoss'] },
  yawaragoke: { cost: 25, to: ['megamoss'] },
  bug:        { cost: 15, to: ['oogaji'] },
  oogaji:     { cost: 25, to: ['ganesha'] },
  lizard:     { cost: 20, to: ['lizardman'] },
  lizardman:  { cost: 30, to: ['dragon'] },
  skel:       { cost: 20, to: ['deathknight'] },
  deathknight:{ cost: 30, to: ['demonlord'] },
  mizugoke:   { cost: 15, to: ['tadpole'] },
  tadpole:    { cost: 20, to: ['lore'] },
  lore:       { cost: 20, to: ['siren'] },
  siren:      { cost: 30, to: ['kraken'] },
};
// 蓮（ハス）：水面に養分が溜まると咲く。上を通った魔物は「知能アップ」
const LOTUS_WN = 6, SMART_TIME = 15, SMART_SPEED = 1.5, SMART_ATK = 0.6;
// 勇者の撤退
const RETREAT_TIME = 120, RETREAT_HP = 0.2;
const FLEE_HP = 0.1, FLEE_ALONE = 4;     // 勇者が逃げるのは HP10%以下 かつ 4マス以内に味方がいない時だけ
// ----- 環境ギミック -----
const DEMON = { needMp: 100, perMote: 8, range: 4 };                     // デーモン召喚核：魔分100以上の土の上下左右を掘り抜く
const SAVE_INTEREST = 0.2, SAVE_INTEREST_MAX = 150;                        // 節約ボーナス：クリア時に残った掘パワーの20%（1回の上限150）
const CAMP = { calm: 18, hp: 0.7, heal: 0.03, end: 0.95 };                 // 勇者のキャンプ（焚き火）
const MAOU_TAP = { cost: 20, max: 2, range: 3, stun: 3 };                   // 魔王タップの衝撃波（1ウェーブ2回）
const CRACK = { count: 8, cost: 15, costPick: 5 };                          // ひび割れた岩盤（ツルハシ強化で安く砕ける）
const MAGMA = { count: 4, from: 34, geo: 2, steam: 3, steamTime: 12 };      // マグマ・地熱帯・蒸気
const FILL_COST = 15;                                                      // 埋め戻し
const CONFUSE_TIME = 4;                                                    // 混乱（同士討ち）
const TOTEM = { count: 3, hp: 400, range: 3 };                              // 古代の呪い石像
const TOTEM_RANGE = TOTEM.range, TOTEM_ATK = 0.6;
const PREP_TIME = 60;                 // 準備フェーズ（掘る・育てる）の秒数。過ぎると「魔王設置ターン」へ
// 個別自律AI
const HERO_ENTER_GAP = 1.5;           // 侵入の時間差（秒）
const FOOT_TIME = 25;                 // 仲間の足跡が残る秒数
const HELP_HP = 0.5, HELP_TIME = 6, HELP_RANGE = 8;   // 救援要請：HP50%以下・6秒間・8マス以内の仲間が駆けつける
const CHARGE_RANGE = 4;               // せんし系が突撃する距離
const HEAL_RANGE = 3;                 // 回復が届く距離
const HUNCH_TIME = 60;                // 侵入から60秒たっても魔王を見つけられないと、勘で最短経路を進む
const RANK_TITLES = {
  warrior: ['見習いせんし', 'ベテランせんし', '歴戦のけんごう'],
  thief:   ['とうぞく', '怪盗', '伝説の大怪盗'],
  mage:    ['まほうつかい', '大魔導士', '大賢者'],
  priest:  ['そうりょ', '司祭', '大司教'],
  hero:    ['ゆうしゃ', '英雄', '伝説の勇者'],
  knight:  ['騎士団長', '歴戦の騎士団長', '王国最強の騎士団長'],
  archmage:['大魔導士', '星詠みの大魔導士', '魔導の極み'],
  paladin: ['聖騎士', '聖騎士長', '不落の聖騎士'],
  sage:    ['けんじゃ', '大賢者', '伝説のけんじゃ'],
  buddy:   ['ゆうしゃの仲間', '英雄の仲間', '伝説の仲間'],
};
const HERO_NAMES = ['アルバ', 'ベルク', 'カナン', 'ディノ', 'エルマ', 'フィン', 'グラム', 'ハルト', 'イリス', 'ジード',
                    'クオン', 'ルカ', 'ミロ', 'ネル', 'オルグ', 'ポポ', 'リタ', 'セナ', 'トア', 'ユーリ'];
// 魔王のセリフ
const MAOU_LINES = {
  prep:    ['さあ破壊神よ、ダンジョンを掘ってワシの居場所を決めるのだ！', '準備はじっくりでよいぞ。勇者はワシを置くまで来ぬからな。'],
  placed:  ['よし、ここに陣取るぞ！勇者ども、いつでもかかってこい！'],
  evolve:  ['おおっ、種族が進化したぞ！ これは頼もしい！'],
  fusion:  ['おおっ！？魔物たちが合体してとんでもない化け物が誕生したぞ！！'],
  circle:  ['床に魔法陣が刻まれたぞ。魔分を集めれば大爆発じゃ！'],
  gate:    ['フハハ！ヘルズゲートじゃ！地獄の門へようこそ！'],
  idle:    ['破壊神よ、さっさと掘るのだ。', 'ワシは玉座で昼寝でもしておるか……', '魔物の数が力じゃ。生態系を育てるのだ！'],
  enter:   ['おい破壊神！勇者が来たぞ！なんとかしろ！'],
  birth:   ['おおっ、いい魔物が生まれたな！', 'よしよし、立派に育つのじゃぞ。'],
  mutate:  ['なんと！つついたら姿が変わったぞ！', 'ツルハシでつつくとは、乱暴な破壊神じゃのう。'],
  carried: ['ぎゃあああ！連れ去られるーっ！早く助けろー！'],
  freed:   ['ふう、助かった……腰が痛いわい。'],
  win:     ['フハハハ！当然の結果だな！'],
  lose:    ['ぐぬぬ……地上の空気はまずいのう……'],
  flee:    ['おい！あいつ逃げようとしてるぞ！絶対に生かして帰すな！'],
  escaped: ['やられた！あいつにダンジョンの地図を持ち帰られたぞ！次は手強くなるぞ…'],
  lotus:   ['ほう、蓮が咲いたか。風流じゃのう。'],
  water:   ['水じゃ水じゃ！水棲の魔物が育つぞ。'],
};


// エンドレスモードの魔界カード

// 図鑑データ（解説文・誕生条件・勇者のAI傾向と攻略ヒント）
const DEX = [
  { id: 'moss', kind: 'monster', cond: 'コケ系Lv1で養分Lv1の土を掘る',
    text: 'ただ這い回るだけの存在だが、彼がいなければ魔界の経済は回らない。養分を土に配って歩く働き者……と言いたいところだが、本人は何も考えていない。' },
  { id: 'bug', kind: 'monster', cond: 'ムシ系Lv1で養分Lv2の土を掘る',
    text: 'コケを見ると我を忘れてかじりつく食いしん坊。死に際に魔分をまき散らすので、勇者に倒されても実はちょっと得をしている。本人は損をしている。' },
  { id: 'lizard', kind: 'monster', cond: 'トカゲ系Lv1で養分Lv3の土を掘る',
    text: 'ダンジョンの用心棒。ムシを数匹平らげると気が大きくなって増える。勇者が来ると食事を放り出して駆けつける、意外と仕事熱心な男。' },
  { id: 'skel', kind: 'monster', cond: '魔分系Lv1で魔分の土を掘る',
    text: '魔分で組み上がった骨の戦士。食事は要らないが、魔分の匂いがしない所に長くいると、だんだん自分の骨の数がわからなくなる。' },
  { id: 'yawaragoke', kind: 'monster', cond: 'コケ系Lv2で養分Lv1の土を掘る／ニジリゴケをつつく',
    text: 'ふにゃふにゃで弾力のあるコケ。体が柔らかいぶん狭い所もスイスイ進み、養分も多めに抱えられる。押すとちょっと気持ちいい。' },
  { id: 'megamoss', kind: 'monster', cond: 'コケ系Lv3で養分Lv1の土を掘る／ヤワラカゴケをつつく',
    text: '金色に輝く巨大なコケ。歩いた跡にベタベタの粘液を残し、踏んだ勇者は靴が脱げそうになって足が遅くなる。本人に悪気はない。' },
  { id: 'manamoss', kind: 'monster', cond: 'ニジリゴケをツルハシでつつく（掘パワー15）',
    text: '養分の代わりに魔分を運ぶ紫色のコケ。通った跡の土に魔分がたまり、スケルトン畑ができあがる。魔界の農家の味方。' },
  { id: 'oogaji', kind: 'monster', cond: 'ムシ系Lv2で養分Lv2の土を掘る／ガジガジムシをつつく',
    text: '真っ赤な殻をまとった大食いのムシ。増えるのも早いが、死に際の魔分も2倍。生きても死んでもダンジョンのためになる、えらい虫。' },
  { id: 'ganesha', kind: 'monster', cond: 'ムシ系Lv3で養分Lv2の土を掘る／オオガジガジムシをつつく',
    text: '紫金の甲羅を持つ鉄壁の守護神。わざと目立って勇者の攻撃を引きつけ、仲間をかばう。攻撃はからきしだが、本人は「守るのが仕事」と言い張っている。' },
  { id: 'lizardman', kind: 'monster', cond: 'トカゲ系Lv2で養分Lv3の土を掘る／トカゲおとこをつつく',
    text: '青い鱗の剣士。目にも止まらぬ二連撃が自慢で、一撃目を外しても二撃目で格好をつける。毎朝、鱗のツヤを確認するのが日課。' },
  { id: 'element', kind: 'monster', cond: '魔分Lv2の土を掘る（ときどき）',
    text: 'ふわふわ浮かぶ魔力の塊。3マス先にまとめて魔法を落とすが、本人は狙いをつけるのが苦手。蓮の上で頭が良くなると連発してくる。' },
  { id: 'mizugoke', kind: 'monster', cond: '水気を含んだ養分Lv1の土を掘る',
    text: '水の中を漂いながら水に養分を溶かしていくコケ。彼女たちのおかげで水面に蓮が咲く。陸に上がると干からびそうな顔をする。' },
  { id: 'tadpole', kind: 'monster', cond: '水気を含んだ養分Lv2の土を掘る',
    text: 'ミズゴケをちゅるちゅる吸って増える。死ぬと水に魔分を溶かし、周りの土を魔分まみれにする。カエルにはならない。なぜかは誰も知らない。' },
  { id: 'deathknight', kind: 'monster', cond: '魔分系Lv2で魔分の土を掘る／スケルトンをつつく',
    text: '盾を手に入れて急に態度が大きくなったスケルトン。攻撃をがっちり受け止めるが、重い鎧のせいで歩くたびにガシャガシャうるさい。' },
  { id: 'demonlord', kind: 'monster', cond: '魔分系Lv3で魔分の土を掘る／デスナイトをつつく',
    text: '魔分の頂点に立つ闇の王。遠くの回復役を見つけては頭上に闇の隕石を落とす。性格は陰湿だが、魔王にだけは頭が上がらない。' },
  { id: 'lilith', kind: 'monster', cond: '魔分Lv2の土を掘る（ときどき）',
    text: '離れた所から魔力の矢を撃ってくる夜の魔女。勇者と目が合うと3マス先から嫌味のように撃ち込む。泥沼で足止めされた勇者は格好の的。' },
  { id: 'dragon', kind: 'monster', cond: 'トカゲ系Lv3で養分Lv3の土を掘る／リザードマンをつつく',
    text: 'ダンジョンの最終兵器。一直線に吐くヘルファイア・ブレスは勇者をまとめて火だるまにする。ただし燃費が悪く、ムシをたらふく食べないとすぐお腹が鳴る。' },
  { id: 'lore', kind: 'monster', cond: '水棲系Lv1で水気を含んだ土（養分Lv3か養分なし）を掘る',
    text: '魔水の中ではスイスイ泳ぐが、陸に上がった途端にのろくなる歌姫。彼女の歌を聞いた魔物は張り切りすぎて攻撃力が上がる。勇者には不評。' },
  { id: 'siren', kind: 'monster', cond: '水棲系Lv2で水気を含んだ土を掘る／ローレライをつつく',
    text: '歌声で勇者を夢の世界へ誘う水辺の歌姫。子守歌を聞いた勇者はその場で寝落ちする。本人は真剣にライブをしているつもりなので、寝られると少し傷つく。' },
  { id: 'kraken', kind: 'monster', cond: '水棲系Lv3で水気を含んだ土を掘る／セイレーンをつつく（水気＋魔分の土なら1段上）',
    text: '水たまりサイズの住処で満足している大物。水中で勇者に触れると大渦を巻き起こし、パーティをまとめて洗濯機のように回す。' },
  { id: 'kappagame', kind: 'monster', cond: '水棲ガメ系Lv1で「水気＋魔分寄り」の土を掘る',
    text: '頭のお皿が自慢のカメ。ミズゴケをもぐもぐ食べて甲羅を硬くする。卵を産む時だけ、こっそり陸に上がってくる。剣はほとんど効かないが、魔法は苦手。' },
  { id: 'yoroigame', kind: 'monster', cond: '水棲ガメ系Lv2で「水気＋魔分寄り」の土を掘る／カッパガメをつつく',
    text: '甲羅が鎧のように分厚くなったカメ。勇者のせんしが斬りかかると、剣がカーンと跳ね返る。本人は昼寝していて気づいていない。' },
  { id: 'iwayamagame', kind: 'monster', cond: '水棲ガメ系Lv3で「水気＋魔分寄り」の土を掘る／ヨロイガメをつつく',
    text: '背中に小さな岩山を背負った巨大ガメ。甲羅に閉じこもって攻撃をしのぐ。そばを泳ぐローレライが安心して歌うので、水場の守り神と呼ばれている。' },
  { id: 'mimic', kind: 'trap', cond: '罠「偽の宝箱」を設置する（勇者が開けると登録）',
    text: '「開けたら負け」の代名詞。勇者の欲深さを信じて、今日も口を開けて待っている。一度噛むと満足して帰ってしまう。' },
  { id: 'maou', kind: 'boss', cond: '最初から登録済み',
    text: 'このダンジョンの主にして最大のお荷物。自分では戦わず、捕まると勇者に担がれて運ばれていく。衝撃波だけは撃てる。偉い。' },
  { id: 'warrior', kind: 'hero',
    text: '剣を振るうことしか考えていない新人。地図は読めないので、壁に右手をついて歩く。宝箱を見ると目の色が変わる。',
    ai: '右手法（右→前→左→後ろ）。行き止まりで引き返すと、その道を記憶して二度と入らない。',
    hint: '右手側に袋小路を作ると時間を稼げる。視界3マスに偽の宝箱を置くと寄り道する。' },
  { id: 'thief', kind: 'hero',
    text: '足は速いが手癖も悪い。宝箱を見ると職業病で飛びつく。魔王を担いでも足が速いので要注意。',
    ai: '左手法（左→前→右→後ろ）。せんしとは逆側の道を選びやすい。',
    hint: '左側の分岐に魔物の巣を作る。偽の宝箱が特によく効く。' },
  { id: 'mage', kind: 'hero',
    text: '後ろからチクチクと炎と氷を撃ってくる。打たれ弱いが、コケの群れを一瞬で焼き払う環境破壊の常習犯。',
    ai: '隊列の後ろから、2マス以内の魔物に範囲魔法弾を撃つ（歩きながらでも撃つ）。リーダーになると右手法で歩く。',
    hint: '前衛を足止めしている間に、横道からトカゲを回り込ませる。泥沼で止めて囲むのも有効。' },
  { id: 'priest', kind: 'hero',
    text: '仲間のHPが減ると祈り始める。本人はあまり強くないので、真っ先に狙われると泣きそうな顔をする。',
    ai: 'パーティの仲間のHPが75%を切ると、攻撃より回復を優先する。リーダーになると左手法。',
    hint: '回復役を先に倒すとパーティが崩れる。射程の広いクラーケンが有効。' },
  { id: 'hero', kind: 'hero',
    text: '本物の勇者。HPも攻撃力も桁違いで、魔王を連れ去ることに人生を懸けている。たぶんこの物語の主人公。',
    ai: '右手法＋圧倒的な戦闘力。宝箱にも一応ひっかかる。',
    hint: '魔王の衝撃波で足止めし、トカゲとスケルトンで一斉に囲む。正面からは勝てない。' },
  { id: 'knight', kind: 'hero',
    text: '部下の前では絶対に引かない騎士団長。兜の羽飾りの手入れに毎朝30分かける。宝箱を見ると「部下のために」と言いながら真っ先に開ける。',
    ai: '右手法。HP・攻撃力ともに高い前衛。', hint: '正面から受け止めず、横道から挟み撃ちに。ミミックもよく効く。' },
  { id: 'archmage', kind: 'hero',
    text: '星の動きから迷路の答えを読む……と自称する大魔導士。実際は右手で壁を触って歩いている。3マス先から極大魔法を撃ち込んでくる。',
    ai: '隊列の後ろから3マス以内に範囲魔法。', hint: 'デーモンロードのメテオやセイレーンの子守歌で、後ろから先に崩す。' },
  { id: 'paladin', kind: 'hero',
    text: '分厚い鎧に身を包んだ聖騎士。受けるダメージを大きく減らす。重すぎて歩くのは遅いが、本人は「重厚感」と言い張る。',
    ai: '左手法の重装前衛。受けるダメージ40%カット。', hint: 'ドラゴンのブレスの炎上やクラーケンの連続ヒットで、鎧の上からじわじわ削る。' },
  { id: 'sage', kind: 'hero',
    text: 'パーティ全員を一度に癒やし、そのうえ攻撃魔法も撃てる何でも屋。ただし本を読みながら歩くので、よく壁にぶつかる。',
    ai: '仲間のHPが80%を切るとパーティ全体を回復。余裕があれば3マス先に魔法。左手法。', hint: '最優先で倒す。眠らせるか、メテオで狙い撃ちに。' },
  { id: 'buddy', kind: 'hero',
    text: 'ゆうしゃと幼なじみの力自慢。ゆうしゃの影に隠れがちだが、腕っぷしはほぼ互角。最近ちょっと出番に不満がある。',
    ai: '右手法の重戦士。宝箱に弱い。', hint: 'ゆうしゃと同時に相手をしないよう、通路を分けて分断する。' },
];

// 合体進化：同じ系統が半径4マスに20体以上集まると、確率で1体に合体して「キング」になる
const FUSION = { need: 20, needCrawl: 50, radius: 4, chance: 0.003, mult: 4,   /* 0.3%に（0.01→0.003） */ size: 1.8,   // chance：合体の確率（1秒ごと）。0.12 → 0.03（4分の1）
  passive: {
    moss:   '歩くだけで周りの土に高レベル（Lv3）の養分を撒き散らす',
    bug:    '歩くだけで周りの土に魔分を撒き散らす',
    lizard: '攻撃が周囲1マスの範囲攻撃になる',
    mana:   '周囲3マスの味方の攻撃力を常に1.5倍にする',
    aqua:   '周囲2マスの味方のHPを少しずつ回復する',
  } };

// =====================================================================
//  10段階進化ツリー（Lv1〜Lv10）
//  行動のしかた（歩き方・エサ・繁殖・勇者への反応）は系統ごとに完全に同じ。
//  Lvが1上がるごとにHP・攻撃力が約1.42倍になり、Lv帯ごとに見た目と特技が増えていく
// =====================================================================
const LV_GROWTH = 1.35;
const EVO_IDS = {
  moss:   ['moss', 'yawaragoke', 'megamoss', 'gigagoke', 'teragoke', 'ougongoke', 'kenjagoke', 'maougoke', 'sekaijugoke', 'yggdrasil'],
  bug:    ['bug', 'oogaji', 'ganesha', 'hercules', 'behemoth', 'adamant', 'makouchu', 'kokuu', 'apocalypse', 'worldeater'],
  lizard: ['lizard', 'lizardman', 'dragon', 'wyvern', 'salamander', 'reddragon', 'ancientdragon', 'bahamut', 'tiamat', 'ouroboros'],
  mana:   ['skel', 'deathknight', 'demonlord', 'lich', 'archdemon', 'dullahan', 'satan', 'lucifer', 'azathoth', 'abyssgod'],
  turtle: ['kappagame', 'yoroigame', 'iwayamagame', 'gouragame', 'suishougame', 'raikougame', 'ryuuguugame', 'genbu', 'shingenbu', 'genbushin'],
  aqua:   ['lore', 'siren', 'kraken', 'undine', 'poseidon', 'leviathan', 'shinkaihime', 'cthulhu', 'neptune', 'starseadragon'],
};
const EVO_NAMES = {
  moss:   ['ニジリゴケ', 'ヤワラカゴケ', 'メガゴケ', 'ギガゴケ', 'テラゴケ', '黄金ゴケ', '賢者ゴケ', '魔王ゴケ', '世界樹ゴケ', 'ユグドラシル・スライム'],
  bug:    ['ガジガジムシ', 'オオガジガジムシ', 'ガネーシャ', 'ヘラクレス', 'ベヒーモス', 'アダマンタイト', '魔甲虫王', '虚空喰らい', 'アポカリプス', 'ワールドイーター'],
  lizard: ['トカゲおとこ', 'リザードマン', 'ドラゴン', 'ワイバーン', 'サラマンダー', 'レッドドラゴン', 'エンシェントドラゴン', 'バハムート', 'ティアマト', '創世竜ウロボロス'],
  mana:   ['スケルトン', 'デスナイト', 'デーモンロード', 'リッチ', 'アークデーモン', 'デュラハン', 'サタン', 'ルシファー', 'アザトース', '深淵の魔王神'],
  turtle: ['カッパガメ', 'ヨロイガメ', 'イワヤマガメ', 'ゴウラガメ', 'スイショウガメ', 'ライコウガメ', 'リュウグウガメ', '玄武', '真・玄武', '玄武神'],
  aqua:   ['ローレライ', 'セイレーン', 'クラーケン', 'ウンディーネ', 'ポセイドン', 'リヴァイアサン', '深海姫', 'クトゥルフ', '海神ネプチューン', '星海竜ティアマット'],
};
// Lvごとに増えていく特技（そのLvで持っている特技の説明）
function skillText(g, lv) {
  const t = {
    moss:   [[3, '鈍足粘液散布'], [6, '癒やしの胞子（周囲の味方を自動回復）'], [9, '通り道に最高Lvの養分を生成＋ツタで勇者を拘束']],
    bug:    [[3, '鉄壁ガード＆挑発'], [6, 'ダメージ反射トゲ'], [9, '勇者を吸い寄せて噛み砕く広範囲捕食']],
    lizard: [[2, '疾風二連撃'], [3, '炎ブレス（直線4マス）'], [6, '広角メガブレイズ（扇状5マス＋強炎上）'], [9, '超広範囲メテオブレス（極大ダメージ＋即死判定）']],
    mana:   [[3, 'ダークメテオ'], [6, '貫通レーザー＋呪い（勇者の攻撃力半減）'], [9, '広範囲ブラックホール（同時攻撃＋魔分吸収）']],
    turtle: [[1, '硬い甲羅（物理半減・魔法に弱い）'], [3, '甲羅ガード'], [6, '大渦巻き'], [9, '津波']],
    aqua:   [[1, '歌で味方の攻撃1.5倍'], [2, '睡眠音波'], [3, '大渦巻き'], [6, '応援歌（味方の攻撃・速度2倍）＋全体睡眠'], [9, '津波（全勇者に大ダメージ＋入り口方向へ押し流す）']],
  }[g];
  const base = { moss: '養分を運ぶ', bug: 'コケを食べて増え、死ぬと魔分を放つ', lizard: 'ムシを食べて増える主力', mana: '魔分を吸って生きる', aqua: '水中を泳ぎ回る', turtle: '硬い甲羅（物理半減・魔法に弱い）' }[g];
  const own = t.filter(([l]) => lv >= l).map(([, s]) => s);
  return own.length ? own.join('／') : base;
}
(function buildEvolutionTrees() {
  for (const g in EVO_IDS) {
    const ids = EVO_IDS[g], tier3 = MONSTERS[ids[2]];
    // 繁殖のしかたを系統内で統一（行動ロジックを全Lv共通にする）
    const breedFlags = g === 'bug' ? { herb: true, breedGain: 40 } : g === 'lizard' ? { carn: true, breeds: true } : g === 'aqua' ? { aqHunter: true, breeds: true } : g === 'turtle' ? { turtle: true, aquatic: true, physRes: true } : {};
    ids.forEach((id, i) => {
      const lv = i + 1;
      if (i >= 3) {
        const k = Math.pow(LV_GROWTH, lv - 3);
        MONSTERS[id] = { ...tier3, name: EVO_NAMES[g][i], hp: Math.round(tier3.hp * k), atk: Math.round(tier3.atk * k), cap: tier3.cap, big: true };
      }
      Object.assign(MONSTERS[id], breedFlags, { lvl: lv, group: g });
      if (g === 'bug' && lv >= 3) Object.assign(MONSTERS[id], { def: 0.5, taunt: 2 });
      delete MONSTERS[id].skill; delete MONSTERS[id].double; delete MONSTERS[id].slime;   // 特技はLvから決める
    });
    EVO[g].tree = ids;
    EVO[g].skills = ids.map((_, i) => skillText(g, i + 1));
    // つつき進化：1段ずつLv10まで（コケLv1は魔分ゴケにも変異できる）
    ids.forEach((id, i) => { if (i < 9) MUTATIONS[id] = { cost: 15 + i * 10, to: [ids[i + 1]] }; else delete MUTATIONS[id]; });
  }
  MUTATIONS.moss.to.push('manamoss');
})();
EVO_COST.length = 0; EVO_COST.push(10, 15, 20, 25, 30, 40, 50, 60, 80);   // Lv1→2 … Lv9→10 の魔界ポイント
// 上位の特技
Object.assign(SKILLS, {
  vines:      { cd: 7, windup: 0.15, range: 2, time: 2 },
  devour:     { cd: 8, windup: 0.15, range: 3, mult: 2.5 },
  megaflare:  { cd: 7, windup: 0.15, range: 5, mult: 1.8 },
  meteorBreath: { cd: 10, windup: 0.2, range: 6, radius: 3, mult: 3, kill: 0.1 },
  laser:      { cd: 6, windup: 0.15, range: 6, mult: 1.6, curse: 6 },
  blackhole:  { cd: 9, windup: 0.2, range: 5, radius: 3, hits: 4, mult: 0.8 },
  cheer:      { cd: 9, windup: 0.15, range: 4, time: 6 },
  tsunami:    { cd: 14, windup: 0.2, mult: 2, push: 3 },
});
// その系統・Lvで使える特技（能動スキル）と、常に効いている特性
function activeSkills(g, lv) {
  const a = [];
  if (g === 'moss')   { if (lv >= 9) a.push('vines'); }
  if (g === 'bug')    { if (lv >= 3) a.push('guard'); if (lv >= 9) a.push('devour'); }
  if (g === 'lizard') { if (lv >= 9) a.push('meteorBreath'); if (lv >= 6) a.push('megaflare'); else if (lv >= 3) a.push('breath'); }
  if (g === 'mana')   { if (lv >= 9) a.push('blackhole'); if (lv >= 6) a.push('laser'); if (lv >= 3) a.push('meteor'); }
  if (g === 'turtle') { if (lv >= 9) a.push('tsunami'); if (lv >= 6) a.push('maelstrom'); if (lv >= 3) a.push('guard'); }
  if (g === 'aqua')   { if (lv >= 9) a.push('tsunami'); if (lv >= 6) a.push('cheer'); else if (lv >= 2) a.push('lullaby'); if (lv >= 3) a.push('maelstrom'); }
  return a;
}
const passive = (m, name) => {
  const S = MONSTERS[m.kind], lv = S.lvl || 0, g = S.group;
  if (!lv) return false;
  switch (name) {
    case 'slime':  return g === 'moss' && lv >= 3;
    case 'spores': return g === 'moss' && lv >= 6;
    case 'maxnut': return g === 'moss' && lv >= 9;
    case 'thorns': return g === 'bug' && lv >= 6;
    case 'double': return g === 'lizard' && lv >= 2;
  }
  return false;
};
// 10段階進化で増えた種族の図鑑解説
const EVO_DEX_TEXT = {
  gigagoke: '体積だけで勝負するコケ。通路に詰まりかけるたびに「ちょっと痩せようかな」とつぶやくが、実行したことはない。',
  teragoke: 'ついにテラの領域に達したコケ。何がテラなのかは本人もよく分かっていないが、響きが気に入っている。',
  ougongoke: '金色に輝くありがたいコケ。まき散らす胞子で仲間の傷を癒やす。拝むと少しだけ掘パワーが増える気がする（気のせい）。',
  kenjagoke: '長く生きすぎて悟りを開いたコケ。養分の配り方に哲学がある。話しかけると三時間は帰してもらえない。',
  maougoke: '魔王の玉座の苔むしたクッションから生まれたという噂のコケ。魔王本人は認めていない。',
  sekaijugoke: '根が魔界中につながっているコケ。通った跡がすべて最高級の土になる。勇者の足にツタを絡める悪戯好き。',
  yggdrasil: '世界樹そのものになったスライム状のコケ。ダンジョンの生態系は、もはや彼女の手のひらの上にある。',
  hercules: '巨大な角を持つ甲虫。勇者を角で持ち上げて満足げに鳴くが、投げ飛ばすところまでは考えていない。',
  behemoth: '歩くたびに天井から土が落ちる重量級のムシ。好物はコケ。体のわりに食が細いのが悩み。',
  adamant: '殻が伝説の金属になったムシ。斬りかかった勇者の剣のほうが欠ける。トゲに触れると痛い目を見る。',
  makouchu: '魔界の甲虫の王。家来のムシたちに威張っているが、ガジガジムシにコケを横取りされても怒れない優しい王様。',
  kokuu: '空間ごとエサを食べてしまう恐ろしいムシ。たまにうっかり自分のしっぽも食べかけて慌てる。',
  apocalypse: '世界の終わりを告げる甲虫……と名乗っているが、実際に告げたことはない。周りの勇者を吸い寄せてかみ砕く。',
  worldeater: '世界を食べ尽くすと言われる究極のムシ。今のところダンジョンのコケで十分おなかいっぱい。',
  wyvern: '翼を手に入れたが、天井が低くて飛べないドラゴン。代わりに全力で歩く。',
  salamander: '全身が燃えている火トカゲ。水たまりの近くでは少し機嫌が悪い。',
  reddragon: '真紅の鱗を持つ竜。扇状に広がるメガブレイズで、勇者パーティをまとめてこんがり焼き上げる。',
  ancientdragon: '何千年も眠っていた古代竜。起きてすぐ勇者に出くわし、寝ぼけたままブレスを吐く。',
  bahamut: '竜の王。威厳たっぷりだが、トカゲおとこ時代のあだ名で呼ばれると照れる。',
  tiamat: '五つの首を持つと言われるが、ドット絵の都合で一つにまとめている。空からメテオのようなブレスを降らせる。',
  ouroboros: '自分のしっぽをくわえた創世の竜。始まりも終わりもない……ので、ご飯の時間も分からない。',
  lich: '不死の魔導士になったスケルトン。研究熱心で、勇者の装備の値段まで鑑定してくる。',
  archdemon: '上級悪魔。礼儀正しく自己紹介してから魔法を撃つので、毎回少し出遅れる。',
  dullahan: '首なしの騎士。貫通レーザーで勇者を呪うが、本人は自分の首をよく置き忘れる。',
  satan: '魔分系の大物。勇者の攻撃力を呪いで半減させる。魔王とは仲が悪いが、ダンジョンのためなら協力する。',
  lucifer: '堕ちた明けの明星。光と闇の魔法を自在に操るが、暗い通路では自分の光で目がくらむ。',
  azathoth: '宇宙の中心でまどろむ魔分の神。ブラックホールで勇者も魔分もまとめて吸い込む。寝相が悪い。',
  abyssgod: '深淵そのものとなった魔王神。この姿になると魔王より偉そうに見えるので、魔王がちょっと気にしている。',
  undine: '水の精霊。水たまりから水たまりへ一瞬で移る……と言いたいが、普通に泳いでいる。',
  poseidon: '三叉の槍を持つ海の王。地下の水たまりを「わが海」と呼んで大切にしている。',
  leviathan: '巨大な海蛇。応援歌で仲間を2倍の速さで動かし、周りの勇者を眠らせる。歌は意外とうまい。',
  shinkaihime: '深海のお姫さま。ダンジョンの地底湖を気に入って住み着いた。蓮の花を育てるのが趣味。',
  cthulhu: '名状しがたい何か。図鑑の説明文を書こうとすると、書き手のペンがなぜか止まる。',
  neptune: '海神。地下のすべての水を従え、勇者を入り口まで押し流す津波を起こす。',
  gouragame: '甲羅の模様が渦を巻くカメ。何百年も生きると甲羅に年輪のような線が増える……らしいが、本人はまだ若い。',
  suishougame: '甲羅が水晶になったカメ。地底湖の光を受けてキラキラ光る。勇者がお宝と間違えて近寄ってくる。',
  raikougame: '甲羅に雷を溜めるカメ。水の中で大渦を起こし、勇者をぐるぐる回す。自分も少し目が回る。',
  ryuuguugame: '竜宮から来たと言い張るカメ。勇者を背中に乗せて連れていく……のではなく、甲羅で押し返す。',
  genbu: '北の守り神と同じ名を持つ大亀。尻尾の蛇がよく勝手にしゃべる。',
  shingenbu: '真の名を得た玄武。甲羅の上に小さな森ができている。そこにコケが住みついている。',
  genbushin: '神となった亀。津波で勇者を押し流す。卵を産むために陸へ上がる姿だけは、昔と変わらない。',
  starseadragon: '星の海を泳ぐ竜。この姿になったら、もはやダンジョンが狭すぎる。勇者を見ると津波で帰り道へ送り出す。',
};
for (const g in EVO_IDS) EVO_IDS[g].forEach((id, i) => {
  if (i < 3) return;
  DEX.splice(DEX.findIndex(d => d.kind === 'trap'), 0,
    { id, kind: 'monster', cond: `${EVO[g].name}Lv${i + 1}で${EVO[g].from}を掘る／Lv${i}をつつく／合体進化`, text: EVO_DEX_TEXT[id] });
});

// 系統ごとの同時存在数の上限（種族が増えても全体が増えすぎないように）
const GROUP_CAP = { moss: 150, bug: 75, lizard: 60, mana: 60, aqua: 60, turtle: 45 };   // 系統ごとの上限（以前の1.5倍）
// 過密ストレス：この数を超えると繁殖ゲージの溜まりが遅くなる
const CROWD = { moss: 80, bug: 40, lizard: 25, mana: 99, aqua: 30, turtle: 20 }, CROWD_MULT = 0.35;
// 生態ルール
const DROWN_DPS = 0.08, DROWN_MIN = 3, DROWN_SLOW = 3;     // 陸の魔物が魔水に沈むと毎秒（最大HP×8%＋3）ダメージ・移動3倍遅い
const DRY_DPS = 0.03;                                      // 水棲が干上がった陸にいると毎秒最大HP×3%
const PUPA_EAT = 12,   /* 羽化（変態）を3分の1に（4→12回） */ PUPA_TIME = 6, PUPA_DEF = 0.3, ADULT_SPEED = 1.4, ADULT_BREED = 1.5;   // ムシの変態
const EGG_TIME = { bug: 5, liz: 8, turtle: 6 };            // 卵が孵るまでの秒数
const NEST_SEARCH = 20;                                     // トカゲが巣の場所を探す距離
const MOSS_RESCUE = 15;                                     // コケ絶滅時の自然発生間隔（秒）
const REGEN_CALM = 5, REGEN_RATE = 0.04, REGEN_HUNGER = 0.6;   // 非戦闘5秒で毎秒4%回復（満腹度を消費）
const PRIEST_CD = 5, PRIEST_MP = 5;                         // そうりょの回復：5秒に1回・1ウェーブ5回まで
const PHYS_RES = 0.5, MAGIC_WEAK = 1.5, VS_CASTER = 1.5;    // 相性

// 魔法陣：魔分Lv3ブロックを掘る／同じマスに魔分が100たまる／魔分系上位種が描く、で出現
// 魔法陣：魔分は青天井（上限999）。蓄積量でランクが上がり、召喚される悪魔・色・オーラが豪華になる
const CIRCLE_CAP = 999, CIRCLE_GATE = 100;          // 勇者が踏むとヘルズゲートになる量（威力は蓄積量に比例・最大5倍）
const CIRCLE_RANKS = [                               // idx = 魔分系の進化表（EVO.mana.tree）の何段目を呼ぶか
  { need: 30,  name: 'インプ級',             idx: 1, col: '#a060ff', col2: '#ff60a0' },
  { need: 80,  name: 'ガーゴイル級',         idx: 3, col: '#5a80ff', col2: '#80e0ff' },
  { need: 150, name: 'レッサーデーモン級',   idx: 5, col: '#ff3050', col2: '#ffa040' },
  { need: 300, name: 'グレーターデーモン級', idx: 7, col: '#ffb020', col2: '#fff060' },
  { need: 500, name: '魔王級デーモン',       idx: 9, col: '#ffffff', col2: '#ff40ff' },
];
const CIRCLE = { max: 12, absorbRange: 3, perMote: 10, gateRange: 3, gateBase: 120, gatePerLv: 40, curse: 8, rare: 0.1, cellNeed: 100, detonateMin: 25 };

// =====================================================================
//  流れるコメント（弾幕）：視聴者・勇者・魔物のセリフ
// =====================================================================
const DM_COLORS = { viewer: '#FFFFFF', pinch: ['#FF4040', '#FFEE55'], heroA: '#4DF0FF', heroB: '#FFEE55', monA: '#77FF77', monB: '#E088FF' };
// 視聴者（見物衆）コメントの場面別プール：中身は EMON_COMMENTS（全300種）の番号で指定する（data の b4_heroes で文字列に変換）
const DM_VIEWER_NUMS = {
  prep: [[1, 12], 20, [26, 40]],
  idle: [[13, 18], [21, 25], [41, 50], 117, [120, 127], [143, 145], 149, 150, 155, [157, 160]],
  idleWater: [114, [151, 154]],
  praise: [[51, 100]],
  combo: [55, 56, 64, 67, 68, 69, 81, 82, 83],
  birth: [101, 103, 104],
  evolve: [101, 103, 106, 108, 134, 135, 156],
  fusion: [102, 107, 108, 130, 104, 90],
  dragon: [105, 121, 136],
  egg: [109, 129, 146, 148],
  drown: [110, 141, 142],
  flee: [111, 112, 144],
  nonest: [113],
  lotus: [114],
  circle: [115, 116, 140, 75],
  bugLow: [118, 119],
  crush: [147],
  pupa: [128],
  emerge: [106, 148],
  rescue: [117, 127],
  demon: [131],
  conc: [132, 133],
  sleep: [137, 138],
  slime: [139],
  kraken: [151],
  split: [225, 226, 228],
  enter: [161, 162, 19, 165, 169, 170, 171, 187, 180, 223],
  parody: [[163, 189], [221, 224]],
  bossEnter: [[163, 170], 172, 174, 187],
  lost: [[190, 193], 225, 228, 208],
  trap: [194, 195, 175],
  swamp: [196],
  fight: [[197, 200], [220, 222], 226, 227, [231, 240], 269, 270],
  kill: [201, 202, 116, 199, 200],
  help: [229, 230],
  retreat: [203, 204],
  escape: [205, 206],
  rally: [227, 256, 257, 258, 203, 271, 272],
  crossTalk: [180, 186, 219, 222, 223, 171, 182, 188],
  steam: [231, 233, 236],
  gaba: [[241, 245], [261, 266]],
  carry: [[246, 260], [264, 268]],
  freed: [[273, 279]],
  clear: [207, [277, 285], [287, 300], 89, 91, 92, 93],
  lose: [246, 247, 252, 254, 255, 259, 260, 286],
  ss: [76, 187],
  mutant: [101, 104, 135, 134, 106, 158, 102],
  sss: [76],
};
// 依頼文で指定された追加の視聴者コメント（SSSカード・混乱）
const DM_VIEWER_EXTRA = { sss: ['SSSきたあああああ！', '神引きすぎて草'], confuse: ['仲間割れしてて草', '裏切りきたあああ'] };
// 勇者ごとの専用ツッコミ（勇者番号 → 見物衆番号）
const PERSONA_EMON = { 1: [172, 178], 2: [175], 3: [173, 177, 181], 4: [173, 185], 12: [212, 213], 14: [179], 25: [219], 26: [215], 33: [214],
  41: [174, 176, 184], 42: [164, 166, 174, 183, 209], 43: [174], 44: [181], 48: [166], 52: [174], 53: [174], 55: [188, 224], 56: [188, 224], 58: [173, 181, 216],
  64: [181], 65: [181], 67: [224], 68: [224], 71: [219], 75: [210, 224], 76: [210, 224], 77: [211, 224], 78: [208, 224], 79: [224], 80: [217, 224], 81: [218, 224], 82: [189] };
const DM_VIEWER = {};
// 弾幕扱い（赤・黄・大きめ）にするカテゴリ
const DM_PINCH = { carry: 1, gaba: 1, rally: 1, lose: 1 };
const DM_SPEEDS = [0.5, 1.0, 1.5, 2.0];
// 魔王を運ぶ勇者が疲れてきた時の視聴者コメント
DM_VIEWER_EXTRA.carryTired = ['魔王おもいwww', '腕ぷるぷるで草', 'あと少しで落とすぞ、がんばれ魔物！', '魔王ダイエットしろｗ'];
// 勇者のセリフ：ジョブ別（なければ role 別 → any）
const DM_HERO = {
  enter:   { hero: ['このダンジョンの構造は見切った！覚悟しろ魔王！'], thief: ['お宝の匂いがするぜ…！'], priest: ['みんな、はぐれないでくださいね！'], mage: ['魔力の流れを感じるわ…'], any: ['魔王はどこだ！', 'いざ、ダンジョンへ！'] },
  explore: { warrior: ['右手法が基本だな！よし右だ！', '魔物どもめ、かかってこい！'], thief: ['お宝の匂いがするぜ…！', 'へへっ、こっちの道が怪しいな'], mage: ['まっすぐ進むのが一番効率的よ', '魔力の流れを感じるわ…'],
             priest: ['みんな、はぐれないでくださいね！', '神のご加護を…'], hero: ['このダンジョンの構造は見切った！覚悟しろ魔王！', '魔王の気配がする…'], knight: ['隊列を乱すな！'], paladin: ['聖なる盾がある限り負けん！'],
             archmage: ['この程度の迷路、魔法で解析済みよ'], sage: ['焦らず進みましょう'], any: ['どっちに行けばいいんだ…', '魔王はどこだ？'] },
  split:   { warrior: ['俺はこっちを調べる！'], thief: ['おれは一人で行くぜ！'], mage: ['私はまっすぐ行くわ'], priest: ['待ってください〜！'], any: ['手分けして探そう！'] },
  dead:    { warrior: ['なにっ！？行き止まりだと！？'], thief: ['ちぇっ、ハズレかよ'], mage: ['計算が狂ったわ…'], priest: ['道に迷ってしまいました…'], any: ['また行き止まりか…', 'ここは右に行くべきだったか…？'] },
  mimic:   { thief: ['うわっ！この宝箱、噛みついてきたぞ！！'], any: ['いてて！宝箱が噛んだ！？', 'ミミックだと！？'] },
  swamp:   { mage: ['足場がドロドロで進みづらいわ…'], any: ['くっ、足が沼に…！'] },
  help:    { warrior: ['くそっ、魔物が多すぎる！誰か救援を！'], priest: ['た、助けてください！'], any: ['助けてくれー！', 'まずい、囲まれた！'] },
  rescue:  { any: ['今行くぞ！', '持ちこたえろ！'] },
  rally:   { any: ['魔王を見つけたぞ！みんな集まれ！'] },
  carry:   { thief: ['魔王を確保したぞ！入り口まで一気に逃げるぜ！'], any: ['魔王を捕まえた！撤収だ！', '入り口まで走れ！'] },
  tired:   { any: ['お、重い…！ 魔王って意外と重いぞ…', '腕がしびれてきた…誰か代わってくれ…', 'はぁ、はぁ…もう足が動かない…'] },
  escort:  { any: ['運び手を守れ！', '援護する！'] },
  retreat: { any: ['ここは一旦引くぞ！', '撤退だ！'] },
  fight:   { warrior: ['うおおおっ！'], thief: ['すばやさなら負けないぜ'], mage: ['燃え尽きなさい！'], priest: ['回復します！'], any: ['くらえ！'] },
};
// 魔物の心の声：種族別（なければ系統別）
const DM_MON = {
  moss:     { idle: ['モゾモゾ…養分ヲ運ブノダ…'], birth: ['モゾモゾ…'] },
  megamoss: { evolve: ['デカくなったぞ！勇者の足を止めてやる！'], idle: ['ドッシリ…'] },
  bug:      { hungry: ['グゥ〜…お腹すいた…コケどこだ…', 'ハラヘッタ…コケ食いたい…'], eat: ['コケうまー'] },
  kappagame:{ egg: ['産卵のためにちょっと陸に上がるぞ〜'], eat: ['ミズゴケうまい…甲羅が硬くなる…'], idle: ['のんびり泳ぐのが一番'] },
  lizard:   { eat: ['ムシうめぇ！力が湧いてきたぜ！'], hungry: ['ムシ…ムシはどこだ…'], nonest: ['4マス以上の広い部屋がないと卵産めないぜ…'] },
  dragon:   { evolve: ['グオオオオ！すべて焼き尽くしてやる！'], fight: ['グオオオオ！すべて焼き尽くしてやる！'], skill: ['燃えろおおお！'] },
  siren:    { skill: ['私の歌で眠りなさい…♪'], idle: ['ラ〜ララ〜♪'] },
  lore:     { lotus: ['ハスの葉のおかげで頭が冴えてきたわ！'], idle: ['水の中は気持ちいいわ'] },
  skel:     { fight: ['カタカタ…魔王様ニハ指一本触レサセヌ…'], idle: ['カタカタ…'] },
  lilith:   { fight: ['あら、生意気な勇者ね。お仕置きしてあげる♪'] },
  g_moss:   { drown: ['ゴボゴボ…養分ガ…流レル…'], flee: ['ヒィ…食ベナイデ…'], rescue: ['…ワタシ、マタ生エテキタ'], idle: ['ジワジワ…', '養分…養分…'], evolve: ['ナンカ…大キクナッタ…'], fight: ['ネバネバ攻撃ダ…'], birth: ['ウマレタ…'] },
  g_bug:    { drown: ['ガボガボ…溺れる…！'], flee: ['トカゲだ！逃げろー！'], pupa: ['…ねむい…（サナギになる）'], emerge: ['羽化完了！羽がはえたぞ！'], idle: ['カサカサ…'], hungry: ['ハラヘッタ…'], eat: ['ムシャムシャ'], evolve: ['ツヨクナッタ！'], fight: ['カジッテヤル！'], birth: ['ピキッ'] },
  g_lizard: { drown: ['ガボッ…泳げねえ…！'], nonest: ['4マス以上の広い部屋がないと卵産めないぜ…'], nest: ['いい広場だ、ここに巣を作るぜ！'], full: ['腹いっぱいだ、見回りでもするか'], idle: ['シャー…'], hungry: ['エサが足りねえ…'], eat: ['うめぇ！'], evolve: ['力がみなぎるぜ！'], fight: ['かかってこい勇者ども！'], birth: ['シャーッ！'] },
  g_mana:   { drown: ['ゴボゴボ…骨ガ…沈ム…'], flee: ['トカゲに齧られる…！'], idle: ['魔王様のために…'], evolve: ['魔力が満ちる…'], fight: ['魔王様ノ敵ハ排除スル'], birth: ['…目覚メタ'] },
  g_turtle: { idle: ['ぷかぷか…', '甲羅干ししたい'], eat: ['ミズゴケもぐもぐ'], egg: ['産卵のためにちょっと陸に上がるぞ〜'], back: ['ふう、水の中が一番だ'], hatch: ['水…水はどこ…！'], fight: ['甲羅に剣は効かんぞ！'], evolve: ['甲羅がさらに硬くなった！'], birth: ['ぷはっ'], dry: ['水…水がない…干からびる…'] },
  g_aqua:   { dry: ['水…水がない…干からびる…'], idle: ['ちゃぷちゃぷ♪'], evolve: ['水の力を感じる…'], fight: ['溺れなさい！'], lotus: ['ハスの上は落ち着くわ'], birth: ['ぷくぷく…'] },
};

// =====================================================================
//  ツルハシのスキン（やり込み報酬）：撃退数（累計）・図鑑の登録数で解放
// =====================================================================
const PICK_SKINS = [
  { id: 'wood', name: '木のツルハシ',       need: {},             icon: '⛏', desc: '最初から使える、手になじむ木のツルハシ。' },
  { id: 'gold', name: '黄金のツルハシ',     need: { kills: 100 }, icon: '✨', desc: '【節約】掘る時の掘りパワー消費が20%の確率でゼロになる。' },
  { id: 'bone', name: '魔界の骨ツルハシ',   need: { dex: 40 },    icon: '💀', desc: '【死霊術】勇者の骨をつついて起こすスケルトンが1段階強くなる。' },
  { id: 'pico', name: 'ピコピコハンマー',   need: { kills: 300, dex: 60 }, icon: '🔨', desc: '【ピコッと気絶】勇者をタップで叩くと1.5秒気絶（同じ勇者は10秒に1回）。' },
  { id: 'quake', name: '地震のツルハシ',    need: { shop: 1 }, icon: '🌋', desc: '【地割れ】掘った土の養分・魔分は消えずに、となりの土へすべて移る。' },
  { id: 'mana',  name: '魔分のツルハシ',    need: { shop: 1 }, icon: '🔮', desc: '【魔分の水脈】魔分の土を掘ると、周りの土に魔分+20ずつ。' },
  { id: 'nut',   name: '養分のツルハシ',    need: { shop: 1 }, icon: '🌱', desc: '【豊穣】養分の土を掘ると、周りの土に養分+20ずつ。' },
  { id: 'water', name: '水のツルハシ',      need: { shop: 1 }, icon: '💧', desc: '【水脈探し】土の中の水源がうっすら光って見える＋水源を掘ると湧く水の量1.5倍。' },
  { id: 'king',  name: '率いる王のツルハシ', need: { shop: 1 }, icon: '👑', desc: '【王の号令】魔物をつついて進化させる時の掘りパワーが半分。' },
  { id: 'bloom', name: '花咲かのツルハシ',  need: { shop: 1 }, icon: '🌸', desc: '【花咲か】蓮のつぼみが生まれる速さと育つ速さが2倍。' },
  { id: 'dragon', name: '竜笑いのツルハシ', need: { shop: 1 }, icon: '🐲', desc: '【竜笑い】ドラゴンの土が上下左右4マスを掘るだけで開く（斜めは不要）＋ドラゴンの卵の孵化が2倍速。' },
  { id: 'glory', name: '栄光の大地のツルハシ', need: { shop: 1, glory: 1 }, icon: '🏆', desc: '【栄光の大地】掘る時の掘りパワー消費がいつも半分。' },
  { id: 'luck',  name: '幸運のツルハシ',    need: { shop: 1 }, icon: '🍀', desc: '【幸運】新種・亜種が生まれる確率が2倍。' },
];
// =====================================================================
//  ランダム天候：基本は快晴。75〜90秒ごとにたまに切り替わる
// =====================================================================
const WEATHERS = {
  clear: { name: '快晴',             icon: '☀',  rate: 0.78, evap: 1, aquaBreed: 1,   evo: 1,   variant: 1,   circle: 1,   msg: '空が晴れわたった。いつも通りの穏やかな一日。' },
  rain:  { name: '恵みの雨',         icon: '☔', rate: 0.02,   /* 雨はごく稀に（以前0.15） */ evap: 1, aquaBreed: 1.3, evo: 1,   variant: 1,   circle: 1,   msg: '恵みの雨が降り出した！ 入り口や天井から水滴が落ち、魔水が少しずつ増える（水棲系の繁殖1.3倍）。' },
  heat:  { name: '灼熱・日照り',     icon: '🔥', rate: 0.14, evap: 2, aquaBreed: 1,   evo: 1.3, variant: 1,   circle: 1,   msg: '灼熱の日照り！ 魔水の蒸発が2倍に。その代わり養分の吸収と進化が1.3倍速。' },
  storm: { name: '魔界の嵐・赤い月', icon: '🌙', rate: 0.06, evap: 1, aquaBreed: 1,   evo: 1,   variant: 2.5, circle: 1.5, msg: '魔界の嵐、赤い月が昇った…！ 異常種の発生率2.5倍、魔法陣の魔分吸収も加速！' },
};
const WEATHER_MIN = 75, WEATHER_MAX = 90;      // 切り替え判定の間隔（秒）
const RAIN_DRIP_EVERY = 0.6, RAIN_WATER = 3;    // 雨：0.6秒ごとに水滴、1滴で魔水+3
const HEAT_DRY = 0.08;                          // 日照り：浅い水たまり（水量1.5未満）が0.2秒ごとに乾く量

// =====================================================================
//  勇者追跡（カメラロックオン）中の実況コメント（{n}＝追跡中の勇者の名前）
// =====================================================================
const FOLLOW_TALK = {
  start:   ['{n}カメラきた！', 'こいつの動き見てみよう', '{n}に密着取材ｗ', '推しカメラ助かる'],
  water:   ['水没して足遅くなってて草', '溺れるぞー！', '{n}びしょ濡れｗ'],
  danger:  ['うわヤバい色の出た！', '{n}逃げろ！！', 'これは死んだか？'],
  cast:    ['詠唱始まったぞ叩け叩け！', '{n}の大魔法くるぞ！', 'ツルハシ連打しろ！'],
  crystal: ['セーブさせんな！', '{n}がセーブしようとしてる！', 'クリスタル割れ割れ！'],
  camp:    ['{n}のんきに焚き火してて草', '上から水流して消そうぜ'],
  carry:   ['{n}が魔王持ってったー！', '追え追え！'],
  pair:    ['このコンビの掛け合い好き', '漫才始まったｗ', '{n}の相方きた！'],
  dead:    ['{n}散る…！', '養分回収お疲れ様でした', '{n}ーーー！'],
  home:    ['{n}生還しちゃった…', '次は強くなって戻ってくるぞ'],
};
const FOLLOW_COLORS = { start: '#FFFFFF', water: '#9FE0FF', danger: '#FF5050', cast: '#FF5050', crystal: '#FF5050', camp: '#FFB060', carry: '#FF4040', pair: '#FFD700', dead: '#FFD700', home: '#C0C0C0' };

// =====================================================================
//  マスターデータ（勇者82名・特殊掛け合い15ペア・見物衆コメント300種）
//  ※添付の原文から機械的に抽出して一字一句そのまま書き込んでいます（創作・省略なし）
// =====================================================================
// arch = 能力の元になるジョブ型（攻撃方法・AI）、boss = ボス勇者（41〜82）
const HERO_DATA = [
  {"no": 1, "name": "見習いせんし・トマス", "line": "初めての冒険だ！魔王を倒して村に帰るぞ！", "arch": "warrior", "boss": false},
  {"no": 2, "name": "かりうど・ヒューイ", "line": "ヒャッホー！草むらには何が隠れてるかな！", "arch": "hunter", "boss": false},
  {"no": 3, "name": "赤い鍛冶屋・ボルト", "line": "ハンマー一本で道を作ってやるぜ！", "arch": "fighter", "boss": false},
  {"no": 4, "name": "緑の弟子・ニコル", "line": "し、師匠〜…ここ、ちょっと暗すぎませんか…？", "arch": "fighter", "boss": false},
  {"no": 5, "name": "青い砲手・ブラスト", "line": "腕の大砲、充填完了！撃ち抜くぞ！", "arch": "hunter", "boss": false},
  {"no": 6, "name": "見習い騎士・オスカー", "line": "家の名にかけて、一歩も引かない！", "arch": "knight", "boss": false},
  {"no": 7, "name": "道着の拳士・ガンジ", "line": "己を鍛えるため、強い魔物を探している！", "arch": "fighter", "boss": false},
  {"no": 8, "name": "おてんば姫・フィオナ", "line": "お城は退屈なの！ちょっと暴れさせて！", "arch": "fighter", "boss": false},
  {"no": 9, "name": "怪力看板娘・ミレイ", "line": "酒場の看板娘をなめないでよね！", "arch": "fighter", "boss": false},
  {"no": 10, "name": "荒野の拳王・ドルガ", "line": "この拳ひとつで、ダンジョンごと叩き割る！", "arch": "fighter", "boss": false},
  {"no": 11, "name": "ちびっこ魔道士・ピコ", "line": "ぼくの火の玉、ちゃんと当たるかな…？", "arch": "mage", "boss": false},
  {"no": 12, "name": "爆裂魔法使い・ボマリィ", "line": "最大火力の大爆発、お見舞いするわ！", "arch": "mage", "boss": false},
  {"no": 13, "name": "氷の小妖精・フリル", "line": "凍らせちゃうもんね！覚悟しなさい！", "arch": "mage", "boss": false},
  {"no": 14, "name": "白魔道士・リリア", "line": "ケガしたらすぐ言ってね、全部治すから！", "arch": "priest", "boss": false},
  {"no": 15, "name": "義賊・ラッセル", "line": "お宝の匂いがするぜ！ちょっと借りていくだけさ！", "arch": "thief", "boss": false},
  {"no": 16, "name": "宝探し屋・ジャック", "line": "泥棒じゃない！宝探しの専門家だ！", "arch": "thief", "boss": false},
  {"no": 17, "name": "忍びの者・カゲマル", "line": "拙者の忍法、見破れるものなら見破ってみよ！", "arch": "thief", "boss": false},
  {"no": 18, "name": "仮面怪盗・ノワール", "line": "予告状どおり、魔王のお宝をいただきに参上！", "arch": "thief", "boss": false},
  {"no": 19, "name": "行商人・ポンタ", "line": "おや、ここにも売れそうな物が落ちてますねぇ！", "arch": "merchant", "boss": false},
  {"no": 20, "name": "遊び人・ケロット", "line": "なんだか楽しくなってきたぞー！", "arch": "merchant", "boss": false},
  {"no": 21, "name": "吟遊詩人・セレナード", "line": "この旋律で、魔物たちを夢の中へ…♪", "arch": "bard", "boss": false},
  {"no": 22, "name": "踊り子・ルビア", "line": "あたしのステップ、目で追えるかしら♪", "arch": "dancer", "boss": false},
  {"no": 23, "name": "獣使い・ダリオ", "line": "どんな魔物でも、なでれば仲良くなれるさ！", "arch": "warrior", "boss": false},
  {"no": 24, "name": "祈りの召喚士・ミナリ", "line": "精霊さん、お願い…力を貸して！", "arch": "mage", "boss": false},
  {"no": 25, "name": "錬金術師・アルト", "line": "足りない分は錬成で補う！それが錬金術だ！", "arch": "mage", "boss": false},
  {"no": 26, "name": "竜騎士・ヴァレン", "line": "空高く跳んで、上から突き刺す！", "arch": "knight", "boss": false},
  {"no": 27, "name": "影の騎士・ノクス", "line": "闇の力を背負ってでも、仲間を守る！", "arch": "knight", "boss": false},
  {"no": 28, "name": "流れの侍・ゲンサイ", "line": "我が刀の錆になりたい者から前に出よ！", "arch": "warrior", "boss": false},
  {"no": 29, "name": "機械工・ギアス", "line": "特製からくり、起動！さあ暴れろ！", "arch": "hunter", "boss": false},
  {"no": 30, "name": "重装歩兵・ガルド", "line": "この盾がある限り、誰も通しはしない！", "arch": "knight", "boss": false},
  {"no": 31, "name": "森の弓使い・エルウィン", "line": "百歩先の魔物も、この矢からは逃げられない！", "arch": "hunter", "boss": false},
  {"no": 32, "name": "鈴の忍者・スズカ", "line": "鈴の音が聞こえたら、もう手遅れよ！", "arch": "thief", "boss": false},
  {"no": 33, "name": "新米僧侶・ベネット", "line": "いきます！聖なる光を…あれ、出ない！？", "arch": "priest", "boss": false},
  {"no": 34, "name": "魔法剣士・アイリス", "line": "剣と魔法、両方まとめてお見舞いするわ！", "arch": "buddy", "boss": false},
  {"no": 35, "name": "大物狩り・ハンス", "line": "でかい魔物ほど燃えるぜ！素材はいただきだ！", "arch": "hunter", "boss": false},
  {"no": 36, "name": "考古学者・ハワード", "line": "この迷宮の遺物は、学会に持ち帰らせてもらう！", "arch": "thief", "boss": false},
  {"no": 37, "name": "勇者見習い・ピピン", "line": "必殺の一撃！…まだ練習中だけど！", "arch": "hero", "boss": false},
  {"no": 38, "name": "聖職者・マリエル", "line": "神の怒りの大爆発、受けてみなさい！", "arch": "mage", "boss": false},
  {"no": 39, "name": "二刀の剣士・カイル", "line": "二本の剣の連撃、見切れるかな！", "arch": "fighter", "boss": false},
  {"no": 40, "name": "赤毛の冒険家・ロッソ", "line": "未知の迷宮こそ、冒険家の生きる場所だ！", "arch": "warrior", "boss": false},
  {"no": 41, "name": "無愛想な傭兵・ザイン", "line": "…仕事だからな（と言いつつ宝箱は全部開ける）", "arch": "hero", "boss": true},
  {"no": 42, "name": "銀髪の黒剣士・ヴェルグ", "line": "絶望の色に、このダンジョンを染めてやろう…", "arch": "hero", "boss": true},
  {"no": 43, "name": "光の戦士・ルミナ", "line": "光の導きに従い、闇を討つ！", "arch": "paladin", "boss": true},
  {"no": 44, "name": "時を渡る勇者・トキワ", "line": "時の剣の輝き、受けてみよ！", "arch": "hero", "boss": true},
  {"no": 45, "name": "聖樹の勇者・シルヴァ", "line": "聖なる樹の剣よ、今こそ力を！", "arch": "hero", "boss": true},
  {"no": 46, "name": "竜殺し・グンター", "line": "竜はどこだ！俺の剣が竜を求めている！", "arch": "knight", "boss": true},
  {"no": 47, "name": "蒼天の剣聖・アルヴィス", "line": "この剣技に、見切れぬものはない！", "arch": "hero", "boss": true},
  {"no": 48, "name": "大賢者・オルドリン", "line": "古代の禁呪で、この洞窟ごと消してしまおう", "arch": "archmage", "boss": true},
  {"no": 49, "name": "聖女・セラフィナ", "line": "光の加護よ、皆に勝利を与えたまえ！", "arch": "sage", "boss": true},
  {"no": 50, "name": "伝説の勇者・アストラ", "line": "この戦いで、すべてを終わらせる！", "arch": "hero", "boss": true},
  {"no": 51, "name": "天空の勇者・ソレイユ", "line": "天空の剣が闇を切り裂く！", "arch": "hero", "boss": true},
  {"no": 52, "name": "幻影の剣士・クロウ", "line": "この記憶が偽物でも、剣だけは本物だ！", "arch": "hero", "boss": true},
  {"no": 53, "name": "寡黙な剣士・リオン", "line": "…別に、戦いたくて来たわけじゃない", "arch": "hero", "boss": true},
  {"no": 54, "name": "閃光の剣姫・ライラ", "line": "立ち止まっている暇はない！道を開けて！", "arch": "fighter", "boss": true},
  {"no": 55, "name": "蒼き機甲兵・ゼクス", "line": "暴走した魔王は、僕が必ず止める！", "arch": "hunter", "boss": true},
  {"no": 56, "name": "紅の機甲剣士・ゼファー", "line": "守るべきもののために、この光刃を振るう！", "arch": "fighter", "boss": true},
  {"no": 57, "name": "宇宙の賞金稼ぎ・ステラ", "line": "賞金首として、この巣窟は殲滅させてもらう", "arch": "hunter", "boss": true},
  {"no": 58, "name": "ふわふわ雲の旅人・モコ", "line": "ふわ〜！（雲に乗ったまま侵入）", "arch": "fighter", "boss": true},
  {"no": 59, "name": "黄金の暴君・ゴルディオ", "line": "下々の者どもが…我の財宝に触れるな！", "arch": "archmage", "boss": true},
  {"no": 60, "name": "聖剣の王・アルベルト", "line": "聖剣よ、勝利の光を示せ！", "arch": "paladin", "boss": true},
  {"no": 61, "name": "焔の錬金術師・グレン", "line": "炎の錬成陣、展開！すべて灰にしてやる！", "arch": "archmage", "boss": true},
  {"no": 62, "name": "白狼の魔物狩り・ヴォルク", "line": "魔物狩りは仕事だ…さあ、始めようか", "arch": "hero", "boss": true},
  {"no": 63, "name": "灰の傭兵教師・グレイ", "line": "戦場の流れは、すでに読めている", "arch": "hero", "boss": true},
  {"no": 64, "name": "蒼炎の傭兵・ガイウス", "line": "仲間のために戦う！全力でいくぞ！", "arch": "knight", "boss": true},
  {"no": 65, "name": "若き英雄王・アレン", "line": "みんな、力を貸してくれ！僕たちは負けない！", "arch": "hero", "boss": true},
  {"no": 66, "name": "怒れる戦神・ドラグノフ", "line": "神だろうと魔王だろうと、立ちはだかる者は砕く！", "arch": "fighter", "boss": true},
  {"no": 67, "name": "炎の悪魔狩り・ロイド", "line": "派手にいこうぜ！狩りの時間だ！", "arch": "fighter", "boss": true},
  {"no": 68, "name": "氷の剣鬼・ヴァイス", "line": "力こそすべてだ…お前たちに力はあるか？", "arch": "fighter", "boss": true},
  {"no": 69, "name": "港の用心棒・ジン", "line": "かかってこい！俺が相手になってやる！", "arch": "fighter", "boss": true},
  {"no": 70, "name": "気まぐれ剣客・マッド", "line": "おーいジンさーん！…って、ここ魔王の城かいな！", "arch": "fighter", "boss": true},
  {"no": 71, "name": "大鎧の少年・アルス", "line": "兄さん、後ろは僕が守るよ！", "arch": "knight", "boss": true},
  {"no": 72, "name": "氷結の魔導師・シエラ", "line": "私の氷魔法で、すべてを静止させてあげる", "arch": "archmage", "boss": true},
  {"no": 73, "name": "雷剣の老剣士・ライゼン", "line": "全剣技の極み、雷の力を見せてやろう", "arch": "paladin", "boss": true},
  {"no": 74, "name": "白銀の聖騎士・セイル", "line": "聖なる光よ、闇の眷属を浄化したまえ！", "arch": "paladin", "boss": true},
  {"no": 75, "name": "誇り高き戦闘民・ザルド", "line": "この俺が最強の戦士だ！雑魚どもめ！", "arch": "fighter", "boss": true},
  {"no": 76, "name": "山育ちの武道家・カズマ", "line": "強い魔物がいるって聞いてきたぞ！楽しみだ！", "arch": "fighter", "boss": true},
  {"no": 77, "name": "陽気な冒険船長・ルーク", "line": "魔王をぶっ飛ばして、宝は俺がいただく！", "arch": "fighter", "boss": true},
  {"no": 78, "name": "方向音痴の剣豪・ゾルト", "line": "…入口から真っ直ぐ来たはずなんだが", "arch": "fighter", "boss": true},
  {"no": 79, "name": "心優しい剣士・タケル", "line": "魔王の悪い匂いがする…俺が斬る！", "arch": "hero", "boss": true},
  {"no": 80, "name": "余裕の大術師・シン", "line": "大丈夫、僕が一番強いから。まとめて片づけようか", "arch": "archmage", "boss": true},
  {"no": 81, "name": "城壁の兵士・レオン", "line": "魔物は一匹残らず追い出してやる！", "arch": "fighter", "boss": true},
  {"no": 82, "name": "真・伝説の勇者・アステリオン", "line": "これが最後の戦いだ！魔王よ、覚悟しろ！", "arch": "hero", "boss": true},
];
// 特定の2人が同時にダンジョンにいる時、1ウェーブ1回だけ流れる掛け合い
const HERO_CROSS_TALKS = [
  {"no": 1, "a": "赤い鍛冶屋・ボルト", "b": "緑の弟子・ニコル", "lines": [{"who": "ボルト", "text": "【赤い鍛冶屋・ボルト】いくぞニコル！このダンジョン、いい鉄の匂いがするぜ！"}, {"who": "ニコル", "text": "【緑の弟子・ニコル】し、師匠…匂いより魔物の気配のほうが強いです…！"}]},
  {"no": 2, "a": "道着の拳士・ガンジ", "b": "おてんば姫・フィオナ", "lines": [{"who": "ガンジ", "text": "【道着の拳士・ガンジ】押忍！姫、ここは危険です、下がってください！"}, {"who": "フィオナ", "text": "【おてんば姫・フィオナ】いやよ！わたしだって拳で語りたいの！"}]},
  {"no": 3, "a": "怪力看板娘・ミレイ", "b": "荒野の拳王・ドルガ", "lines": [{"who": "ミレイ", "text": "【怪力看板娘・ミレイ】あなたの拳、なかなかやるじゃない！"}, {"who": "ドルガ", "text": "【荒野の拳王・ドルガ】…酒場の看板娘に負けるわけにはいかん。"}]},
  {"no": 4, "a": "ちびっこ魔道士・ピコ", "b": "爆裂魔法使い・ボマリィ", "lines": [{"who": "ピコ", "text": "【ちびっこ魔道士・ピコ】ボマリィさん、それ撃ったら天井が…"}, {"who": "ボマリィ", "text": "【爆裂魔法使い・ボマリィ】細かいことは気にしない！大爆発よー！"}]},
  {"no": 5, "a": "義賊・ラッセル", "b": "宝探し屋・ジャック", "lines": [{"who": "ラッセル", "text": "【義賊・ラッセル】そのお宝、半分こってことで手を打たねえか？"}, {"who": "ジャック", "text": "【宝探し屋・ジャック】地図を持ってきたのは俺だ！七三でどうだ！"}]},
  {"no": 6, "a": "忍びの者・カゲマル", "b": "鈴の忍者・スズカ", "lines": [{"who": "カゲマル", "text": "【忍びの者・カゲマル】スズカ殿、その鈴…忍ぶ気がござらんな？"}, {"who": "スズカ", "text": "【鈴の忍者・スズカ】いいの！可愛いは正義なんだから！"}]},
  {"no": 7, "a": "行商人・ポンタ", "b": "遊び人・ケロット", "lines": [{"who": "ポンタ", "text": "【行商人・ポンタ】ケロットさん、その罠は売り物なんですから踏まないで！"}, {"who": "ケロット", "text": "【遊び人・ケロット】えー、踏んだら楽しそうだったんだもん！"}]},
  {"no": 8, "a": "吟遊詩人・セレナード", "b": "踊り子・ルビア", "lines": [{"who": "セレナード", "text": "【吟遊詩人・セレナード】ルビア、次の曲に合わせて踊ってくれるかい？"}, {"who": "ルビア", "text": "【踊り子・ルビア】もちろん！魔物たちも一緒に踊らせちゃうわ♪"}]},
  {"no": 9, "a": "竜騎士・ヴァレン", "b": "影の騎士・ノクス", "lines": [{"who": "ヴァレン", "text": "【竜騎士・ヴァレン】ノクス、俺が上から、お前が正面からだ！"}, {"who": "ノクス", "text": "【影の騎士・ノクス】了解だ。…天井に頭をぶつけるなよ。"}]},
  {"no": 10, "a": "白魔道士・リリア", "b": "新米僧侶・ベネット", "lines": [{"who": "リリア", "text": "【白魔道士・リリア】ベネット、落ち着いて唱えれば大丈夫よ！"}, {"who": "ベネット", "text": "【新米僧侶・ベネット】は、はい！…あれ、また光っただけでした！"}]},
  {"no": 11, "a": "無愛想な傭兵・ザイン", "b": "銀髪の黒剣士・ヴェルグ", "lines": [{"who": "ザイン", "text": "【無愛想な傭兵・ザイン】…またお前か。仕事の邪魔だ。"}, {"who": "ヴェルグ", "text": "【銀髪の黒剣士・ヴェルグ】ふっ、その割には宝箱を全部開けているようだが？"}]},
  {"no": 12, "a": "炎の悪魔狩り・ロイド", "b": "氷の剣鬼・ヴァイス", "lines": [{"who": "ロイド", "text": "【炎の悪魔狩り・ロイド】よう、ヴァイス！ダンジョンでも決着をつけるか？"}, {"who": "ヴァイス", "text": "【氷の剣鬼・ヴァイス】望むところだ…魔物ごと斬り伏せる。"}]},
  {"no": 13, "a": "港の用心棒・ジン", "b": "気まぐれ剣客・マッド", "lines": [{"who": "マッド", "text": "【気まぐれ剣客・マッド】ジンさーん！こんな地下まで来て勝負しよや！"}, {"who": "ジン", "text": "【港の用心棒・ジン】…お前、どうやってここまで先回りしたんだ。"}]},
  {"no": 14, "a": "誇り高き戦闘民・ザルド", "b": "山育ちの武道家・カズマ", "lines": [{"who": "ザルド", "text": "【誇り高き戦闘民・ザルド】カズマ、どちらが先に魔王を倒すか勝負だ！"}, {"who": "カズマ", "text": "【山育ちの武道家・カズマ】おう！楽しみになってきたぞ！"}]},
  {"no": 15, "a": "陽気な冒険船長・ルーク", "b": "方向音痴の剣豪・ゾルト", "lines": [{"who": "ルーク", "text": "【陽気な冒険船長・ルーク】ゾルト！魔王の部屋はこっちだぞ！"}, {"who": "ゾルト", "text": "【方向音痴の剣豪・ゾルト】…おかしいな、俺は真っ直ぐ進んでいたはずなんだが。"}]}
];
// 見物衆（視聴者）コメント 全300種（EMON_COMMENTS[0] が 1番）
const EMON_COMMENTS = [
  "わこつ",   // 1
  "8888888888",   // 2
  "始まったな",   // 3
  "今日は神回の予感",   // 4
  "破壊神きたああああ",   // 5
  "腕見せろよ",   // 6
  "変な迷路作るなよｗ",   // 7
  "性格出るなこのゲーム",   // 8
  "指示厨わくぞ〜",   // 9
  "そこ掘れそこ！",   // 10
  "いやそこじゃねえよｗ",   // 11
  "センスあるわ",   // 12
  "今日の飯なに？",   // 13
  "魔物かわいすぎだろ",   // 14
  "コケ応援してるわ",   // 15
  "生態系ガチ勢で草",   // 16
  "なんだこの神ゲー",   // 17
  "ずっと見てられるわ",   // 18
  "空気読めよ勇者",   // 19
  "そろそろ来るぞ構えろ",   // 20
  "時間溶けるわこのゲーム",   // 21
  "気づいたら深夜で草",   // 22
  "あと1ウェーブだけ…（5回目）",   // 23
  "伝説の配信を見届けた",   // 24
  "画面見てるだけで楽しい",   // 25
  "待機中wktk",   // 26
  "どこに魔王置くんだ？",   // 27
  "入り口の目の前に置けｗ",   // 28
  "勇気あるなら最深部以外に置け",   // 29
  "1分短すぎて草",   // 30
  "急げ急げ急げ！",   // 31
  "手際よすぎだろｗ",   // 32
  "職人の朝は早い",   // 33
  "魔界の建築士",   // 34
  "建築センス抜群で草",   // 35
  "変な形になっててワロタ",   // 36
  "これで勝てるのか？",   // 37
  "いつものガバ建築",   // 38
  "安心と信頼の配信者",   // 39
  "今日の引きはどうかな",   // 40
  "音量バランス神",   // 41
  "ピコピコ音癒やされるわ",   // 42
  "懐かしすぎて涙出た",   // 43
  "完全に本家超えてて草",   // 44
  "睡眠用BGMに最高",   // 45
  "寝ようと思ったのに寝れねえｗ",   // 46
  "仕事行きたくなくなるからやめろ",   // 47
  "神ゲー認定",   // 48
  "毎日やってくれ",   // 49
  "視聴率100%で草",   // 50
  "うおおおおおおお！",   // 51
  "神！！！！！",   // 52
  "天才かよ",   // 53
  "今の判断神すぎる",   // 54
  "気持ちよすぎだろｗｗｗ",   // 55
  "音気持ちいいいいい",   // 56
  "うますぎて草",   // 57
  "掌返しました",   // 58
  "疑ってすまんかった",   // 59
  "これが破壊神の力か…",   // 60
  "芸術点高すぎ",   // 61
  "計算通り（震え声）",   // 62
  "完璧な導線で草",   // 63
  "脳汁ドバドバで草",   // 64
  "プロの犯行",   // 65
  "さすが俺たちの破壊神",   // 66
  "コンボ気持ちいいｗ",   // 67
  "掘り師の鑑",   // 68
  "ゾーン入ってるわ",   // 69
  "鳥肌立ったわ",   // 70
  "IQ200の掘り方",   // 71
  "完全に未来見えてるわ",   // 72
  "この人プロゲーマーだろ",   // 73
  "芸術的な水路で草",   // 74
  "魔法陣のタイミング神かよ",   // 75
  "SSS引き当てる豪運ｗｗ",   // 76
  "これが本物の破壊神",   // 77
  "見事すぎて言葉が出ない",   // 78
  "完璧な包囲網で草",   // 79
  "神ゲーを神プレイで見せる男",   // 80
  "ドレミファソラシド気持ちいい",   // 81
  "一筆書きうますぎだろ",   // 82
  "指さばきエグすぎて草",   // 83
  "迷路の魔術師",   // 84
  "誘導完璧すぎてワロタ",   // 85
  "これが頭脳プレイか",   // 86
  "教科書に載せたい掘り方",   // 87
  "完全に掌握してて草",   // 88
  "負ける気がしねえ",   // 89
  "勝ったなガハハ",   // 90
  "余裕すぎて草",   // 91
  "圧倒的じゃないか",   // 92
  "拍手喝采888888",   // 93
  "配信者の鏡",   // 94
  "魅せプまでしてて草",   // 95
  "華麗すぎる立ち回り",   // 96
  "今の見ました？神です",   // 97
  "解説完璧すぎて草",   // 98
  "もう何も言えねえ",   // 99
  "最高に気持ちいい瞬間",   // 100
  "キターーーーーーー！！",   // 101
  "デカすぎｗｗｗｗｗ",   // 102
  "強そう（小並感）",   // 103
  "バケモン生まれてて草",   // 104
  "ドラゴンきたああああ！",   // 105
  "進化キタコレ！！",   // 106
  "合体ロマンすぎるだろ",   // 107
  "魔王軍最強！魔王軍最強！",   // 108
  "カメ産卵してて草",   // 109
  "溺死で魔分稼ぎは鬼畜ｗ",   // 110
  "弱肉強食すぎて草",   // 111
  "共食いしててワロタ",   // 112
  "4マス部屋ちゃんと作れよ",   // 113
  "蓮バフうますぎ",   // 114
  "魔法陣ドッカーン！",   // 115
  "オーバーキルで草",   // 116
  "生態系回ってきたな",   // 117
  "ムシ絶滅しそうで草",   // 118
  "餌やれ餌！",   // 119
  "コケちゃん頑張ってえええ！",   // 120
  "ドラゴン様マジイケメン",   // 121
  "セイレーンたん結婚してくれ",   // 122
  "ガネーシャ硬すぎて草",   // 123
  "ウロボロス神々しすぎる",   // 124
  "魔王軍しか勝たん",   // 125
  "魔物たちの絆に泣いた",   // 126
  "生態系の勝利や！",   // 127
  "サナギ頑張れ超頑張れ",   // 128
  "カメの産卵見守る枠",   // 129
  "20体合体ロマン砲きたあああ",   // 130
  "1マス囲みデーモン召喚職人",   // 131
  "魔分1000の輝きやばすぎｗ",   // 132
  "養分1000の大地で草",   // 133
  "Lv10神話形態エグすぎｗｗ",   // 134
  "後光さしててワロタ",   // 135
  "ブレスの火力おかしいだろｗ",   // 136
  "睡眠音波チートすぎて草",   // 137
  "勇者全員寝てて大草原",   // 138
  "粘液でツルツル滑ってて草",   // 139
  "魔法陣連鎖気持ちよすぎ",   // 140
  "水没トラップ鬼畜すぎて好き",   // 141
  "陸魔物溺れさせて魔分にする外道ｗ",   // 142
  "魔界のSDGs",   // 143
  "完璧な食物連鎖",   // 144
  "ビオトープ完成してて草",   // 145
  "トカゲの巣穴かわいい",   // 146
  "卵踏まれるぞ守れ！",   // 147
  "孵化キターーー！",   // 148
  "親の顔より見たニジリゴケ",   // 149
  "リリス様お美しいです",   // 150
  "クラーケンの渦巻きエグい",   // 151
  "滝で押し戻されてて草",   // 152
  "水棲軍団強すぎだろ",   // 153
  "ローレライの歌癒やされる",   // 154
  "魔分パーティクル綺麗すぎ",   // 155
  "突っつき進化ナイス！",   // 156
  "図鑑埋まっていくの楽しい",   // 157
  "レジェンド枠キラキラで草",   // 158
  "完全に魔界の生態系マスター",   // 159
  "もう勇者勝てないだろこれｗ",   // 160
  "生意気なの来たぞ",   // 161
  "帰れ！帰れ！",   // 162
  "うわあああああトラウマ蘇るｗｗｗ",   // 163
  "これ昔のゲームのトラウマ枠じゃねえか！",   // 164
  "ラスボスより強いやつ来て草",   // 165
  "やめてくれメテオだけは勘弁してくれ！",   // 166
  "子供の時ここで詰んだわｗｗｗ",   // 167
  "BGM変わってて大草原",   // 168
  "キターーーーーーー！！伝説の勇者！！",   // 169
  "これは勝てない（確信）",   // 170
  "主役級ばっか集めてて草",   // 171
  "勇者のテーマ脳内再生余裕でした",   // 172
  "勇者ギルドに怒られろｗｗｗ",   // 173
  "王様から呼び出しくるぞｗｗｗ",   // 174
  "ツボ割るなツボｗｗｗ",   // 175
  "仕事だからな（超ノリノリ）",   // 176
  "ポーション飲んで回復する前に潰せ！",   // 177
  "セーブデータ消える音やめろｗｗｗ",   // 178
  "蘇生の羽根使われる前に僧侶やれ！",   // 179
  "夢の共演きたあああ！",   // 180
  "大乱闘かな？",   // 181
  "勇者オールスターで草",   // 182
  "天井から来るぞ気をつけろ！",   // 183
  "宝石奪われる前に倒せ！",   // 184
  "緑の弟ビビりすぎててワロタ",   // 185
  "どっちが主役か分からんｗｗ",   // 186
  "神回確定演出",   // 187
  "これもう勇者大戦だろ",   // 188
  "主役級の暴力で草",   // 189
  "そっち行き止まりｗｗｗ",   // 190
  "迷子で草",   // 191
  "右手法にハメられててワロタ",   // 192
  "完全にカモで草",   // 193
  "ミミックに噛まれてて大草原",   // 194
  "引っかかりすぎだろｗｗｗ",   // 195
  "泥沼で足取られてて草",   // 196
  "僧侶から落とせ！",   // 197
  "後ろの魔法使いやれ！",   // 198
  "袋叩きで草",   // 199
  "容赦なくてワロタ",   // 200
  "ざまぁｗｗｗｗｗ",   // 201
  "経験値あざっす！",   // 202
  "逃がすな！入り口塞げ！",   // 203
  "地図持ち帰られるぞ！",   // 204
  "あっ逃げられたｗ",   // 205
  "次強くなって来るぞ…",   // 206
  "完封勝利で草",   // 207
  "ゾルト案の定迷子で草",   // 208
  "銀髪の黒剣士ヤバすぎｗｗｗ",   // 209
  "戦闘民族来てて大草原",   // 210
  "船長は帰れｗｗｗ",   // 211
  "大爆発撃たせるな！",   // 212
  "撃ったら倒れるから放置しろｗ",   // 213
  "呪文外してて草",   // 214
  "竜騎士ジャンプ滞空時間長すぎｗ",   // 215
  "吸い込まれる前に倒せ！",   // 216
  "最強術師の大技くるぞ逃げろ！",   // 217
  "追い出されるのはお前だ！",   // 218
  "兄弟の絆に草",   // 219
  "勝手にタンス開けるな犯罪者！",   // 220
  "勇者という名の強盗団",   // 221
  "どっちが悪役か分からんｗ",   // 222
  "ヒーロー勢揃いで胸熱",   // 223
  "勇者協会も怒るぞｗ",   // 224
  "バラバラに散開してて草",   // 225
  "各個撃破チャンス！",   // 226
  "集合ラッパ吹かれる前に叩け！",   // 227
  "孤立しててワロタ",   // 228
  "救援間に合わなくて草",   // 229
  "勇者パーティ崩壊ｗｗｗ",   // 230
  "画面カオスすぎて何起きてるか分からんｗｗ",   // 231
  "大渋滞で草",   // 232
  "カオスｗｗｗｗｗｗｗ",   // 233
  "処理落ちするほど暴れろ！",   // 234
  "地獄絵図でワロタ",   // 235
  "もうめちゃくちゃｗｗｗ",   // 236
  "誰が誰を殴ってるんだこれ",   // 237
  "祭りだあああああ！",   // 238
  "腹筋崩壊するわこんなん",   // 239
  "最高に頭悪い戦いで好き",   // 240
  "あ",   // 241
  "おいｗｗｗｗｗ",   // 242
  "ガバったあああああ",   // 243
  "何やってんだよｗｗｗ",   // 244
  "掘る場所ミスってて草",   // 245
  "終わったな…",   // 246
  "オワタ＼(^o^)／",   // 247
  "あああああああ魔王が！！",   // 248
  "連れて行かれてて草",   // 249
  "誰か止めろおおおおお！",   // 250
  "魔王軽すぎてワロタ",   // 251
  "もうダメだおしまいだ",   // 252
  "戦犯破壊神",   // 253
  "解散！解散！",   // 254
  "いつもの流れで草",   // 255
  "ここから逆転あるか？",   // 256
  "奇跡起きろおおおお！",   // 257
  "諦めるな！",   // 258
  "まあそうなるな",   // 259
  "次いこう次！",   // 260
  "掘りすぎて防衛線スカスカで草",   // 261
  "掘パワー切れワロタ",   // 262
  "計算ミスってて草",   // 263
  "魔王丸裸でワロタ",   // 264
  "入り口近すぎだろｗｗｗ",   // 265
  "そりゃ一瞬で着くわｗ",   // 266
  "勇者足速すぎて草",   // 267
  "僧侶の回復追いついてねえｗ",   // 268
  "ドラゴン寝てて草",   // 269
  "起きろドラゴン！！",   // 270
  "今こそ魔法陣起爆しろ！",   // 271
  "突っつき進化で無理やり作れ！",   // 272
  "まだだ！まだ終わらんよ！",   // 273
  "ギリギリ耐えたああああ！",   // 274
  "紙一重すぎて草",   // 275
  "心臓に悪いわこのゲームｗ",   // 276
  "逆転勝利キターーーーー！",   // 277
  "諦めなくてよかったな！",   // 278
  "感動をありがとう",   // 279
  "888888888888888",   // 280
  "おつかれさまでした！",   // 281
  "次回作も期待してるぞ",   // 282
  "また明日もやれよ！",   // 283
  "破壊神ランクSおめでとう！",   // 284
  "伝説の破壊神爆誕",   // 285
  "へっぽこ破壊神で草",   // 286
  "最高の配信だったわ",   // 287
  "涙出てきた",   // 288
  "魔界に平和が戻った（？）",   // 289
  "勇者たちも満足そう（白目）",   // 290
  "今日もいい酒が飲めるわ",   // 291
  "神回保存した",   // 292
  "切り抜き職人よろしく",   // 293
  "笑いすぎて腹痛い",   // 294
  "完璧なエンディング",   // 295
  "スタッフロールまだ？ｗ",   // 296
  "終わらないでくれえええ",   // 297
  "もう1周いこうぜ！",   // 298
  "おつおつー！",   // 299
  "88888888888888888888",   // 300
];

// =====================================================================
//  勇者82名（HERO_DATA）をゲームのジョブ型に組み込む
//  ・arch（ジョブ型）が攻撃方法とAIを決める。新しいジョブ型：かりうど系（遠距離・物理）、格闘家系、商人系、詩人系、踊り子系
//  ・通常勇者は番号が大きいほど後半に登場（tier 1〜4）、ボス（41〜82）は章ボス・エンドレスの節目に登場
//  ・生還すると「上位ジョブ」へクラスチェンジして再登場（見習いせんし → 騎士 → 聖騎士 など）
// =====================================================================
Object.assign(HERO_TYPES, {
  hunter:   { name: 'かりうど',   color: '#60a040', hp: 70,  atk: 12, atkInt: 0.9,  moveInt: 0.42, hand: 'left',  role: 'ranged', pts: 12, range: 3, area: 0 },
  fighter:  { name: 'ぶとうか',   color: '#e05030', hp: 110, atk: 13, atkInt: 0.45, moveInt: 0.32, hand: 'right', role: 'melee',  pts: 12 },
  merchant: { name: 'しょうにん', color: '#c0a060', hp: 95,  atk: 7,  atkInt: 0.8,  moveInt: 0.5,  hand: 'left',  role: 'melee',  pts: 10, greedy: true },
  bard:     { name: '吟遊詩人',   color: '#60c0e0', hp: 70,  atk: 4,  atkInt: 0.8,  moveInt: 0.45, hand: 'left',  role: 'healer', pts: 12, heal: 12, healInt: 2.5, healBelow: 0.8 },
  dancer:   { name: 'おどりこ',   color: '#ff70b0', hp: 70,  atk: 9,  atkInt: 0.5,  moveInt: 0.26, hand: 'left',  role: 'melee',  pts: 12, dodge: 0.25 },
});
Object.assign(RANK_TITLES, {
  hunter: ['かりうど', '狙撃手', '天弓'], fighter: ['ぶとうか', '拳聖', '覇王'], merchant: ['しょうにん', '大商人', '豪商'],
  bard: ['吟遊詩人', '宮廷詩人', '伝説の詩人'], dancer: ['おどりこ', '舞姫', '天舞の姫'],
});
// 上位ジョブ（生還するたびに1段階クラスチェンジ）
const PROMOTION = {
  warrior: ['騎士', '聖騎士'], thief: ['忍者', '影の王'], mage: ['大魔導士', '賢者'], priest: ['司祭', '大司教'],
  hero: ['勇者', '真の勇者'], knight: ['騎士団長', '聖騎士団長'], archmage: ['大魔導士', '魔導王'], paladin: ['聖騎士', '聖王'],
  sage: ['賢者', '大賢者'], buddy: ['勇者の仲間', '英雄'], hunter: ['狙撃手', '天弓'], fighter: ['拳聖', '覇王'],
  merchant: ['大商人', '豪商'], bard: ['宮廷詩人', '伝説の詩人'], dancer: ['舞姫', '天舞の姫'],
};
// ボス勇者の特技（ジョブ型ごと）
const BOSS_SKILL = { hero: 'slash', fighter: 'slash', knight: 'slash', paladin: 'slash', buddy: 'slash', archmage: 'meteor', mage: 'meteor', sage: 'heal', priest: 'heal', hunter: 'pierce', thief: 'slash' };
const BOSS_SKILL_TEXT = { slash: '大旋風斬り（周囲の魔物に大ダメージ）', meteor: '禁呪メテオ（離れた魔物の群れを爆撃）', heal: '大いなる癒やし（仲間全員を回復）', pierce: '貫通の一撃（直線5マス）' };
// ボスの強さは登場時の進行度で決まる（序盤 HP×1.6・攻撃×1.2 → 終盤 HP×3.2・攻撃×1.8）
const BOSS_HP = [1.6, 3.2], BOSS_ATK = [1.2, 1.8];
const personaId = no => 'p' + no;
// 勇者82名をジョブとして登録（p1〜p82）
for (const d of HERO_DATA) {
  const base = HERO_TYPES[d.arch], cut = d.name.lastIndexOf('・');
  d.job = d.name.slice(0, cut); d.pname = d.name.slice(cut + 1);
  d.tier = d.boss ? 5 : Math.ceil(d.no / 10);                        // 通常は10人ごとに強さの段階が上がる
  const k = d.boss ? 1 : 1 + 0.12 * (d.tier - 1);
  HERO_TYPES[personaId(d.no)] = { ...base, name: d.job, persona: d.no, arch: d.arch, tier: d.tier, boss: d.boss,
    hp: Math.round(base.hp * k), atk: base.atk * k, pts: Math.round(base.pts * (d.boss ? 5 : 1 + 0.2 * (d.tier - 1))),
    bossSkill: d.boss ? (BOSS_SKILL[d.arch] || 'slash') : null };
  RANK_TITLES[personaId(d.no)] = d.boss ? [d.job, `覚醒せし${d.job}`, `極・${d.job}`] : [d.job, ...PROMOTION[d.arch]];   // ボスは二つ名がさらに強くなる
}
// 図鑑：82名を登録（解説は登場セリフ、AIはジョブ型の説明）
const ARCH_AI = {
  warrior: ['右手法で探索し、近くの魔物に突撃する', '右手側に袋小路を作ると時間を稼げる'], thief: ['足が速く、左手法と気まぐれで散らばる。宝箱に目がない', '偽の宝箱がよく効く'],
  mage: ['まっすぐな道を好み、射程内で立ち止まって魔法を撃つ', '前衛を足止めして横から回り込む'], priest: ['傷ついた仲間についていき回復する（5秒に1回・5回まで）', '最優先で倒すと隊が崩れる'],
  hero: ['右手法で突き進む強者', '強い魔物を集めて正面から迎え撃つ'], knight: ['硬くて粘り強い前衛', '泥沼で止めて囲む'],
  archmage: ['遠くから強力な魔法を撃つ', '曲がり角の先で待ち伏せる'], paladin: ['受けるダメージが少ない聖なる盾', '魔法系の魔物で削る'],
  sage: ['仲間全員を回復しながら魔法も撃つ', '真っ先に狙う'], buddy: ['勇者に負けない腕自慢', '数で押し切る'],
  hunter: ['離れた所から矢を放つ（物理）', '甲羅の魔物には効きにくい'], fighter: ['素早い連撃の格闘家', '硬い魔物で受け止める'],
  merchant: ['宝箱に寄り道しがちな商人', 'ミミックで足止め'], bard: ['小さな回復を何度も行う', '後ろから狙う'], dancer: ['身軽で攻撃をかわすことがある', '範囲攻撃で捕まえる'],
};
for (const d of HERO_DATA) {
  const a = ARCH_AI[d.arch] || ['', ''];
  DEX.splice(DEX.findIndex(e => e.kind === 'trap'), 0, { id: personaId(d.no), kind: 'hero', text: `「${d.line}」`,
    ai: a[0] + (d.boss ? `。ボス特技：${BOSS_SKILL_TEXT[BOSS_SKILL[d.arch] || 'slash']}` : ''), hint: a[1] });
}
// 視聴者コメントの場面別プールを、見物衆コメント（全300種）の番号から作る
for (const cat in DM_VIEWER_NUMS) {
  const nums = [];
  for (const v of DM_VIEWER_NUMS[cat]) if (Array.isArray(v)) { for (let i = v[0]; i <= v[1]; i++) nums.push(i); } else nums.push(v);
  DM_VIEWER[cat] = nums.map(i => EMON_COMMENTS[i - 1]).concat(DM_VIEWER_EXTRA[cat] || []);
}
for (const cat in DM_VIEWER_EXTRA) if (!DM_VIEWER[cat]) DM_VIEWER[cat] = DM_VIEWER_EXTRA[cat].slice();

// =====================================================================
//  第四編「大配信時代・異世界侵攻編」：ユーザー提供の配信者風オリジナル勇者61名・応援／実況民コメント
//  ※ 名前・登録者数・役割・台詞・コメントは提供データを1文字も変えずに格納（追記は push で行う）
// =====================================================================
const STREAMER_DATA = [];
const STREAM_FAN = [];      // ファン応援コメント（水色・ピンク・金）
const STREAM_JIKKYO = [];   // 実況民・煽りコメント（白・赤・黄）
// ----- 第1回（前半）：動画クリエイター系勇者31名 -----
STREAMER_DATA.push(
  {"no": 1, "name": "ゴキゲン大王", "subscribers": 18000000, "subsText": "1800万人", "role": "万能王者", "lines": ["ゴキゲンこんにちは、魔界のみんな！", "本日のダンジョンはこちら！", "毎日冒険エブリデイ！", "うわあああ魔水ヤバすぎ！"]},
  {"no": 2, "name": "黄金ボイスの長兄", "subscribers": 4800000, "subsText": "480万人", "role": "聖騎士", "lines": ["弟たちよ、ここは俺が守る！", "黄金の歌声よ響け！", "兄弟の絆は誰にも壊せない！", "ぐわっ、養分にされる…！"]},
  {"no": 3, "name": "検証魔導師ラボ", "subscribers": 11000000, "subsText": "1100万人", "role": "魔導師", "lines": ["本日の検証は、魔物100体と戦ってみた！", "スライム風呂作ってみた結果ｗ", "検証結果：このダンジョン痛すぎる！"]},
  {"no": 4, "name": "鬼ごっこ団長マッスル", "subscribers": 8500000, "subsText": "850万人", "role": "戦士", "lines": ["よっしゃ、魔界攻略スタート！", "鬼ごっこなら誰にも負けねぇ！", "筋肉で壁ごとぶち抜くぜ！", "くそっ、足場が悪すぎる！"]},
  {"no": 5, "name": "港町の赤バンダナ", "subscribers": 7100000, "subsText": "710万人", "role": "狂戦士", "lines": ["どうも、港町の勇者団です！", "罰ゲームで魔王倒しに来ました！", "気合いと根性だけで突破する！", "ちょ、虫多すぎ無理無理！"]},
  {"no": 6, "name": "金ピカ商人ゴルド", "subscribers": 4900000, "subsText": "490万人", "role": "大商人・勇者", "lines": ["お金とひらめきで解決します", "このダンジョン買い取ったるわ！", "大逆転劇、見せたろやないか！", "計算外や、撤退や！"]},
  {"no": 7, "name": "白マスクの影法師", "subscribers": 1750000, "subsText": "175万人", "role": "暗殺者", "lines": ["影の中から一撃で仕留めてやろう", "サプライズ大成功…とはいかんか", "このマスクの下は、魔物にも見せん"]},
  {"no": 8, "name": "流星の風雲児", "subscribers": 3800000, "subsText": "380万人", "role": "指揮官", "lines": ["道を開けろ、俺たちが時代を創る！", "勢いだけで魔王まで駆け上がるぜ！", "全部まとめて燃やし尽くす！", "おいカメラ止めろ！"]},
  {"no": 9, "name": "真夜中の怪人", "subscribers": 4400000, "subsText": "440万人", "role": "超特攻戦士", "lines": ["ぐぬぬ、むかつくー！", "一回の伝説を作りに来た！", "一言物申す！魔王出てこい！", "まだまだいけるぞー！"]},
  {"no": 10, "name": "物申すトゲトゲ男", "subscribers": 1200000, "subsText": "120万人", "role": "挑発者", "lines": ["おい魔王！ちょっと言わせてもらうぞ！", "騒ぎを起こして仲間を呼び込むぜ！", "やっぱ無理！ごめんなさいすいません！"]},
  {"no": 11, "name": "包丁使いのシェフ", "subscribers": 12000000, "subsText": "1200万人", "role": "重戦士", "lines": ["さあ、さばいていこう！", "魔物も新鮮なうちに下ごしらえだ！", "今日の料理に乾杯といこうか！", "うわ、ヌメリが凄すぎる！"]},
  {"no": 12, "name": "はらぺこ姫モグモ", "subscribers": 1000000, "subsText": "100万人", "role": "捕食者", "lines": ["魔物さん全部食べちゃうぞ〜♡", "まだまだ別腹でいけちゃいます！", "ごちそうさまでしたっ！", "お腹いっぱいで動けない〜！"]},
  {"no": 13, "name": "怪談探検隊", "subscribers": 1600000, "subsText": "160万人", "role": "探検家", "lines": ["今、後ろに何か見えませんでした…？", "最恐の怪談スポット・魔王城に潜入！", "ガチでヤバい空気がしてます撤収！"]},
  {"no": 14, "name": "疾風のドリフト剣士", "subscribers": 4900000, "subsText": "490万人", "role": "高速剣士", "lines": ["どうもー！全速力で突撃だ！", "うわあああ何だこのキモい虫は！", "俺の圧倒的テクニックを見ろ！", "嘘だろおい待て待て！"]},
  {"no": 15, "name": "冷静実況の策士", "subscribers": 2500000, "subsText": "250万人", "role": "策士", "lines": ["こんにちは、のんびり攻略していきます", "いやこれ絶対罠でしょ！", "ほら言わんこっちゃない！", "華麗にスルーしていきます"]},
  {"no": 16, "name": "物知りクイズ賢者", "subscribers": 2200000, "subsText": "220万人", "role": "賢者", "lines": ["正解は…この壁の裏に水脈がある！", "知識こそ最強の武器である！", "想定外の生態系だ、データ修正が必要！"]},
  {"no": 17, "name": "鋼鉄の筋トレ魔神", "subscribers": 1100000, "subsText": "110万人", "role": "格闘家", "lines": ["魔王ごと持ち上げてやる！", "プロテイン補給タイムだ！", "パンプアップ完了、物理で粉砕する！"]},
  {"no": 18, "name": "口笛リズム魔術師", "subscribers": 1800000, "subsText": "180万人", "role": "吟遊詩人", "lines": ["ブンツクパッ！音の波で揺らしてやる！", "リズムに乗ってパーティー全体加速！", "喉が枯れたら終わりだ…！"]},
  {"no": 19, "name": "からくり発明家", "subscribers": 6500000, "subsText": "650万人", "role": "工兵", "lines": ["魔物を吹っ飛ばす巨大装置作ってみた！", "爆破実験スタート！", "ちょっと火薬の量間違えました！！"]},
  {"no": 20, "name": "変身メイク術師", "subscribers": 1850000, "subsText": "185万人", "role": "幻術師", "lines": ["メイクの力でパワーアップ！", "かわいい魔法で近づく魔物は全部撃退！", "湿気で前髪崩れるから水はNG！"]},
  {"no": 21, "name": "さすらいの旅人", "subscribers": 600000, "subsText": "60万人", "role": "レンジャー", "lines": ["魔界行きの片道切符でやってきました！", "現地の名物を食べ歩きします！", "コスパ最悪のダンジョンですねここ"]},
  {"no": 22, "name": "ひそひそ噂の語り部", "subscribers": 1300000, "subsText": "130万人", "role": "予言者", "lines": ["これはあくまで噂なんですが…", "この壁の向こうに秘密の罠がある…！", "すでに魔界の計画は始まっているんです"]},
  {"no": 23, "name": "早打ちの射手", "subscribers": 900000, "subsText": "90万人", "role": "連撃射手", "lines": ["一秒で十本の矢を叩き込む！", "ミスなし、ノーミス撃破！", "指がつったあああ！"]},
  {"no": 24, "name": "リフォーム職人", "subscribers": 1400000, "subsText": "140万人", "role": "開拓者", "lines": ["このボロいダンジョンをリフォームします！", "まずは日当たりを良くしよう！", "シロアリ（虫魔物）が多すぎる！"]},
  {"no": 25, "name": "激辛チャレンジャー", "subscribers": 1350000, "subsText": "135万人", "role": "炎魔導師", "lines": ["激辛の炎を食らえ！", "辛さで痛みを感じないからダメージ無効！", "胃が燃えるううう！"]},
  {"no": 26, "name": "鉄道好きの旅人", "subscribers": 1250000, "subsText": "125万人", "role": "長距離走者", "lines": ["本日は始発列車で魔王城まで乗り通します！", "時刻表通りの正確な進軍ルートです", "遅延が発生しております！"]},
  {"no": 27, "name": "二つの言葉の外交官", "subscribers": 1500000, "subsText": "150万人", "role": "外交官", "lines": ["ハロー魔物さん、話し合いで解決しましょう！", "きれいな発音の呪文詠唱！", "言葉が通じないです！"]},
  {"no": 28, "name": "もふもふ獣使い", "subscribers": 2100000, "subsText": "210万人", "role": "ビーストテイマー", "lines": ["うちのワンちゃんの方が魔物より可愛い！", "おやつあげるから大人しくして〜！", "噛み癖がひどすぎる！"]},
  {"no": 29, "name": "のんびり料理人", "subscribers": 4800000, "subsText": "480万人", "role": "錬金術師", "lines": ["とっておきの魔物料理を作ります！", "飲みながら戦うのが一番うまい！", "手抜きレシピで魔力を節約！"]},
  {"no": 30, "name": "一分勝負の覇王", "subscribers": 3400000, "subsText": "340万人", "role": "覇王拳士", "lines": ["一分で決着をつけてやるよ", "腕自慢の仲間を連れてきたぜ！", "伝説を魔界でも見せてやる"]},
  {"no": 31, "name": "駆け出しの新人勇者", "subscribers": 10000, "subsText": "1万人", "role": "見習い勇者", "lines": ["誰か応援お願いします…！", "一度でいいから有名になりたい！", "誰か一人でもいいから見てくれええ！"]},
);
// ----- 第1回（前半）：弾幕コメント前半 -----
STREAM_FAN.push(...["ゴキゲン大王きたあああ！", "さすが大人気の冒険家！", "ゴキゲンこんにちは！", "実験魔導師の企画好きｗ", "団長の筋肉なら余裕！", "赤髪リーダー気合い入ってる！", "金髪商人の金策えぐいｗ", "真夜中の怪人、伝説作れ！", "ドリフト剣士速すぎｗｗ", "シェフ、さばいちゃって！", "スパチャ1万円投げました！", "推しを守れえええ！", "リスナー団結するぞ！", "神回確定すぎる！", "登録者数の暴力最高！", "今日もイケメン！", "推しが一番強い！", "回復投げ銭連打！", "絶対勝てるよ！", "魔王なんて余裕余裕！", "名台詞きたー！", "生配信で見れて幸せ！", "同接爆伸びしてて草", "リスナー全員で突撃だ！", "ここで勝ったら伝説！", "推しの勇姿目に焼き付ける！", "高評価押しました！", "メンバーシップ加入した！", "負けるな頑張れ！", "最強パーティーすぎる！", "怪人最高ｗｗ", "兄者頼もしい！", "クイズ賢者の頭脳戦！", "料理人酔っ払ってて草", "爆破しろー！", "一分で終わらせろ！", "新人勇者応援してるぞ！", "再生数伸びろー！", "赤スパ投下！", "奇跡の逆転劇見せて！"]);
STREAM_JIKKYO.push(...["リスナー盾にしてて草", "登録者数だけで中身スカスカｗ", "はい養分決定", "数字の暴力ダサすぎて草", "さっさと真打ち出せや", "お前らじゃ魔王に勝てんよ", "また炎上案件か？ｗ", "過疎配信お疲れ様です", "水没しててメシウマｗｗｗ", "ツルハシの餌食で草", "企画倒れ確定ｗｗ", "再生数稼ぎの末路", "はい撤退撤退〜ｗ", "リスナーごと溶けてて草", "登録者1万人で来るなｗ", "オワコン集団で草", "ドッキリ大失敗ｗｗｗ", "カメラ止めろやｗ", "魔物のエサが増えて助かる", "投げ銭無駄遣いで草", "口だけ番長ばっかやん", "罠にハマってて大草原", "弱すぎて視聴者離脱ｗ", "実況民の飯がうまい", "はい解散解散！", "泥沼に足取られてて草", "その程度の実力でイキるなｗ", "露払いお疲れ様", "虫に食われてて草", "編集でカットしとけｗ", "謝罪動画まだですか？", "数字買いだろこれｗ", "全然進めてなくて草", "低評価押しました", "オワコン軍団", "はい養分吸収〜", "リスナーの財布が泣いてるぞ", "見せ場ゼロで終了ｗ", "さっさと帰れやｗ", "雑魚すぎてコメント欄冷えてる"]);
// ----- 第2回（後半）：仮想ライバー系勇者29名＋最終章ラスボス1名 -----
STREAMER_DATA.push(
  {"no": 32, "name": "紅の海賊女帝・スカーレット", "subscribers": 3500000, "subsText": "350万人", "role": "海賊王", "lines": ["荒波を越えてお宝をいただきに来たわ！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 33, "name": "白兎の爆弾娘・ラビィ", "subscribers": 2600000, "subsText": "260万人", "role": "爆撃手", "lines": ["特製ニンジン爆弾、発射するぴょん！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 34, "name": "白銀の妖狐術師・コハク", "subscribers": 2400000, "subsText": "240万人", "role": "妖狐術師", "lines": ["コンコン！狐火の術でお相手するわよ！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 35, "name": "星屑の清楚聖女・ソラリス", "subscribers": 1250000, "subsText": "125万人", "role": "聖女", "lines": ["星の導きが皆さんにありますように！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 36, "name": "蒼月の斧歌姫・ステラ", "subscribers": 2500000, "subsText": "250万人", "role": "斧戦士", "lines": ["私の歌と斧、どっちが欲しいのかしら？", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 37, "name": "桜色のエリート巫女・ツバキ・ツバキ", "subscribers": 2200000, "subsText": "220万人", "role": "炎巫女", "lines": ["お祓いなら任せるのじゃ！…あれ、転んだ！？", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 38, "name": "深海のゲーマーメイド・ルリ・ルリ", "subscribers": 2150000, "subsText": "215万人", "role": "高速暗殺者", "lines": ["人見知りだけど…戦闘なら負けないよ！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 39, "name": "番犬のパン屋拳闘士・ブリオ", "subscribers": 2150000, "subsText": "215万人", "role": "拳闘士", "lines": ["焼きたてパンのパワーで殴り飛ばすよ！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 40, "name": "化け猫のおにぎり幻惑師・タマモ", "subscribers": 1900000, "subsText": "190万人", "role": "幻惑師", "lines": ["もぐもぐ…おにぎり食べたら本気出すにゃ", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 41, "name": "青空の太陽騎士・ヒナタ", "subscribers": 1800000, "subsText": "180万人", "role": "ツッコミ騎士", "lines": ["ちわっす！太陽パワーで突撃っす！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 42, "name": "銀鎧の重装甲団長・ブランカ", "subscribers": 1950000, "subsText": "195万人", "role": "重装甲騎士", "lines": ["この盾とメイスで、みんなを守り抜きます！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 43, "name": "陽炎の精霊弓使い・リーフ", "subscribers": 1150000, "subsText": "115万人", "role": "弓使い", "lines": ["炎の精霊よ、私の矢に宿りなさい！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 44, "name": "跳ね兎の砲撃手・ポップ", "subscribers": 950000, "subsText": "95万人", "role": "砲撃手", "lines": ["親分に続いてド派手にぶっ放すぜ！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 45, "name": "紫紺の天才黒魔導師・ルナリア", "subscribers": 1300000, "subsText": "130万人", "role": "黒魔導師", "lines": ["天才の魔法、とくと味わいなさい！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 46, "name": "鬼灯の二刀流鬼神・カエデ", "subscribers": 1600000, "subsText": "160万人", "role": "二刀流剣士", "lines": ["鬼神の二刀流、見切れるかのう？", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 47, "name": "天輪の怪力天使・セレス", "subscribers": 1550000, "subsText": "155万人", "role": "怪力天使", "lines": ["握力なら誰にも負けません！おりゃあ！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 48, "name": "宵闇の悪魔っ娘・ネム", "subscribers": 1400000, "subsText": "140万人", "role": "闇射手", "lines": ["悪魔の恐ろしさ、思い知らせてやるんだから！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 49, "name": "氷花の氷酒豪エルフ・フロスティ", "subscribers": 1300000, "subsText": "130万人", "role": "氷魔導師", "lines": ["氷の魔法で、まとめて凍らせてあげますわ", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 50, "name": "白獅子のスナイパー・レオナ", "subscribers": 1500000, "subsText": "150万人", "role": "狙撃手", "lines": ["狙った獲物は逃がさないよ〜", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 51, "name": "道化のサーカス座長・ピエロッタ", "subscribers": 1250000, "subsText": "125万人", "role": "道化師", "lines": ["さあさあ、夢のサーカス開演の時間だ！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 52, "name": "深淵の掃除屋シャチ・オルカ・オルカ", "subscribers": 1350000, "subsText": "135万人", "role": "暗殺掃除人", "lines": ["お掃除の時間ですよ〜！綺麗にしましょ！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 53, "name": "白衣の頭脳派化学者・フラスカ", "subscribers": 1250000, "subsText": "125万人", "role": "化学者", "lines": ["新開発の特製ポーション、試してみます？", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 54, "name": "疾風の忠義侍・ツムギ", "subscribers": 1050000, "subsText": "105万人", "role": "侍", "lines": ["拙者がお守りいたす！いざ尋常に勝負！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 55, "name": "月影の清楚委員長・シズク", "subscribers": 1450000, "subsText": "145万人", "role": "サブカル賢者", "lines": ["起立！気をつけ！ダンジョン攻略を始めます！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 56, "name": "夜霧の吸血貴族・クロノ", "subscribers": 1900000, "subsText": "190万人", "role": "吸血貴族", "lines": ["ふっ、財力と魔力の違いを見せてやろう", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 57, "name": "白雲の癒やし幻影師・ユメ", "subscribers": 1400000, "subsText": "140万人", "role": "幻影術師", "lines": ["こんにちは〜、のんびり倒しちゃおうか", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 58, "name": "満月の貴族令嬢・ロゼッタ", "subscribers": 1850000, "subsText": "185万人", "role": "貴族令嬢", "lines": ["皆様〜！お上品に攻略いたしますわよ〜！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 59, "name": "虚空の鋭利剣士・カイト・カイト", "subscribers": 1100000, "subsText": "110万人", "role": "虚空剣士", "lines": ["その戦法、すべて論理的に破綻しているよ", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 60, "name": "不夜城のホスト剣士・ルイ・ルイ", "subscribers": 1150000, "subsText": "115万人", "role": "魅了戦士", "lines": ["最高のパーティーにしようぜ！盛り上がっていこう！", "行くよ！魔王を連れ出すまで止まらない！", "まだまだ、ここからが本番！", "くっ…みんな、あとは頼んだ…！"]},
  {"no": 61, "name": "伝説の配信王・ライオネル", "subscribers": 12500000, "subsText": "1250万人", "role": "最終章ラスボス（覇王）", "lines": ["どうもー！伝説の配信王です！", "おい実況民ども！全員ついてこい！", "見物人十万の力を見せてやるよ！", "最強！最強！俺が魔界の王だ！", "こんなダンジョン俺一人で更地にしてやる！", "お前ら俺の背中だけ見てろ！", "ぐおおお！まだだ、まだ終わらんぞ！", "最高に楽しい冒険だったぜ…！"]},
);
// ----- 第2回（後半）：弾幕コメント後半（ラスボス決戦コメントを含む） -----
STREAM_FAN.push(...["船長かわいいよおおお！", "爆破しろー！", "歌姫は今日もかわいい！", "巫女さんマグマだ！", "拳闘士頑張れ！", "お嬢様お上品ですわ〜！", "吸血貴族パワーえぐい！", "委員長流石のサバイバル力！", "聖女様浄化しちゃって！", "重装甲団長頼もしすぎる！", "赤スパチャ10連発！", "推しのために財布捧げます！", "妖狐ちゃんの氷魔法綺麗！", "黒魔法きたー！", "鬼神ちゃん可愛い〜！", "怪力天使握力で粉砕して！", "悪魔っ娘やっぱり天使ｗ", "白獅子のエイム神すぎる！", "掃除屋お風呂回避しろｗ", "侍殿かっこいいでござる！", "満月お嬢様最高ですわ！", "幻影師の笑顔が怖いｗ", "ホスト剣士シャンパンコール！", "仮想ライバー軍団強すぎて草", "推しが生き残ればそれでいい！", "限界オタク投げ銭投下！", "神配信ありがとう！", "尊い絡みきたああ！", "推しの悲鳴が助かる！", "みんな無事に帰ってきて！", "全肯定リスナー参上！", "投げ銭の雨降らせるぞ！", "魔王なんて推しの前座！", "推ししか勝たん！", "尊すぎて昇天する！", "頑張れ頑張れ負けるな！", "最強のライバー軍団だ！", "ファンアート描きます！", "同接お祭り状態で草", "最後まで応援し続けるぞ！"]);
STREAM_JIKKYO.push(...["うおおおおお！配信王ライオネルきたああああ！", "本物の王降臨ｗｗｗ", "最強！最強！最強！", "実況民大行進で草", "他枠の奴ら全員道を開けろ！", "これが本物の同接パワーよ", "オタク共震えてて草", "投げ銭の金額で勝てると思うなよｗ", "王の帰還だああああ！", "配信王後ろ後ろ！！", "魔水にはまってて大草原", "お上品にしてる場合かｗ", "鋭いツッコミで壁掘ってて草", "お風呂嫌いで水没死ｗｗｗ", "船酔いで撤退する船長で草", "脳筋騎士が沈んでてメシウマ", "投げ銭する金で飯食えｗ", "推し活（笑）の末路", "実況民の団結力見せつけろ！", "ライオネルなら単騎でクリアできる！", "お前ら雑魚配信者とは格が違うんだよ", "画面が弾幕で見えなくて草", "ラスボス戦熱すぎるｗｗｗ", "ここで負けたら一生ネタにされるぞ！", "伝説の配信になるか養分になるか！", "全視聴者が注目してるぞ！", "魔王も配信王の前では霞むなｗ", "おいツルハシ使ってる奴、配信王を止められるか？", "神回すぎて鳥肌立った", "最強の男が最深部に来たぞ！", "実況民コメントで画面埋め尽くせ！", "888888888888", "オタク共の悲鳴が心地いいｗ", "これがインターネットの頂点だ！", "いけえええ配信王！！", "まさかの相打ち展開ｗ", "歴史に残る神配信確定！", "お疲れ様でした！最高だったぞ！"]);

// =====================================================================
//  全3編キャンペーン（第一編 地下迷宮防衛編／第二編 魔界深淵侵攻編／第三編 神界最終決戦編）
//  ・各編は全8章。第一編は元の16ステージをそのまま残し、各章に1ステージずつ追加（全24）
//  ・第二編・第三編のステージは決まった乱数（毎回同じ）で生成し、編が進むほどステージ数・テンポ・勇者の強さが上がる
//  ・CHAPTERS / STAGES は「いま遊んでいる編」の表に切り替わる（setEdition）
// =====================================================================
const EDITIONS = [
  { name: '第一編', title: '地下迷宮防衛編', sub: 'はじまりの物語', color: '#7dff7d',
    hpMul: 1, atkMul: 1, party: 0, tac: 0, sealedAdd: 0, giftsAdd: 0, buryAdd: 0, tierLo: 1, tierHi: 2, boss: [41, 54], gap: 30, upper: null,
    desc: '地下迷宮で勇者を迎え撃つ。全8章・各章に追加ステージ' },
  { name: '第二編', title: '魔界深淵侵攻編', sub: '魔界の奥へ', color: '#c060ff',
    hpMul: 1.6, atkMul: 1.4, party: 1, tac: 2, sealedAdd: 2, giftsAdd: 4, buryAdd: 2, tierLo: 2, tierHi: 3, boss: [55, 68], gap: 26, upper: 'abyss',
    desc: '勇者HP 約1.6倍・攻撃 約1.4倍・パーティ+1。深淵変異が出現' },
  { name: '第三編', title: '神界最終決戦編', sub: '最終決戦', color: '#ffe070',
    hpMul: 2.9, atkMul: 2.1, party: 2, tac: 4, sealedAdd: 4, giftsAdd: 8, buryAdd: 4, tierLo: 3, tierHi: 4, boss: [69, 81], gap: 22, upper: 'holy',
    desc: '勇者HP 約1.9倍・攻撃 約1.4倍・パーティ+2。神威変異と伝説の勇者' },
  { name: '第四編', title: '大配信時代・異世界侵攻編', sub: '配信者勇者の大侵攻', color: '#ff70c0', stream: true,
    hpMul: 3.8, atkMul: 2.3, party: 0, tac: 4, sealedAdd: 4, giftsAdd: 8, buryAdd: 4, tierLo: 3, tierHi: 4, boss: [69, 81], gap: 30, upper: 'holy',
    desc: '配信者勇者61名が登録者数に応じたリスナーを連れて侵攻。応援弾幕と実況民弾幕が対立' },
  { name: '第五編', title: '神魔激突・終焉の生態系', sub: '本編クリア後の高難易度', color: '#ff5030', e5: true,
    hpMul: 4.1, atkMul: 2.45, party: 0, tac: 4, sealedAdd: 4, giftsAdd: 10, buryAdd: 4, tierLo: 3, tierHi: 4, boss: [69, 81], gap: 24, upper: 'abyss',
    desc: '特殊変異・禁断合体・新魔物・対抗ジョブが総出演する高難易度キャンペーン（全3ステージ）' },
];
// ----- 章ごとの勇者の強さ（HP・攻撃力の倍率）。自動プレイで勝率を測って、急な壁と手ごたえのない章をならした -----
//  「かんたん」では1.0を超えた分を3割だけ反映する（heroBal）。イベント・裏世界・栄光の間・エンドレスには効かない
const HERO_BAL = [
  [1.05, 1.40, 1.22, 1.35, 1.52, 1.70, 2.00, 1.55],   // 第一編
  [0.80, 1.35, 1.00, 0.82, 0.74, 1.36, 0.70, 0.82],   // 第二編
  [0.44, 0.45, 1.50, 0.38, 0.60, 0.50, 0.62, 0.72],   // 第三編
  [0.95, 0.95, 1.10, 1.20, 1.15, 1.10, 1.05, 1.05],   // 第四編
  [0.72, 1.00, 0.56],                                  // 第五編
];
// ----- 第五編『神魔激突・終焉の生態系』全3ステージ（1章＝1ステージ） -----
const E5_DEF = [
  { name: '第1章 深淵の魔界編', map: 'lava', stage: '紅蓮の血月と暴走の巣窟', e5: 1, theme: 'blood',
    hint: '🌙常時「赤い月の夜」：凶禍種の発生率3倍／🌋マグマの間欠泉：噴き上がりに触れた魔物が低確率で凶禍種へ強制変異',
    tactic: '🛡異端審問官と⚗アルケミストが大量に押し寄せ、後半は✝エクソシスト部隊',
    rec: '推奨変異：🔴凶禍種・⚡禁断合体（終焉の魔王）／おすすめ系統：🦎トカゲ系・💀魔分系',
    waves: [['inquisitor', 'alchemist', 'inquisitor'], ['alchemist', 'inquisitor', 'priest'], ['inquisitor', 'inquisitor', 'alchemist', 'priest'], ['alchemist', 'alchemist', 'inquisitor', 'knight'], ['exorcist', 'exorcist', 'inquisitor', 'priest'], ['exorcist', 'exorcist', 'exorcist', 'inquisitor', 'alchemist']] },
  { name: '第2章 雲上の天空海編', map: 'sky', stage: '雷鳴轟く浮遊大陸とクラウドの群れ', e5: 2, theme: 'sky',
    hint: '☁雲の海：通路の多くが水場（地上の魔物は通りにくく、浮遊する魔物は自由に飛べる）／⛈一定時間ごとの豪雨と落雷：水棲系の繁殖2倍・移動1.4倍',
    tactic: '🐉浮遊魔物キラー「ドラグーン」が主力として大量に出現',
    rec: '推奨変異：☁クラウド・🐍ヒドラ・🦎オオサンショウウオで地上ルートを固める／おすすめ系統：🌊水棲系・🐢水棲ガメ系',
    waves: [['dragoon', 'dragoon', 'priest'], ['dragoon', 'archmage', 'dragoon'], ['dragoon', 'dragoon', 'dragoon', 'priest'], ['dragoon', 'inquisitor', 'dragoon', 'sage'], ['dragoon', 'dragoon', 'exorcist', 'priest'], ['dragoon', 'dragoon', 'dragoon', 'tamer', 'sage']] },
  { name: '第3章 天界侵攻編（最終決戦）', map: 'abyss', stage: '聖域の崩壊・神々の黄昏（ラグナロク）', e5: 3, theme: 'heaven',
    hint: '✨極上土壌：養分・魔分が最大級（堕天種・禁断合体が誕生しやすい）／☀30秒ごとに天界の「浄化の光」（勇者の状態異常解除・魔物の強化を打ち消す）',
    tactic: '⚔全ジョブの精鋭パーティー10ウェーブ＋最終ボス「天界の最高神・セラフィム」',
    rec: '推奨変異：🟡堕天種・⚡禁断合体すべて＋最強デッキ総動員／おすすめ系統：全系統（特に魔分系・水棲系）',
    waves: [['exorcist', 'dragoon', 'priest'], ['inquisitor', 'alchemist', 'tamer'], ['exorcist', 'inquisitor', 'dragoon', 'priest'], ['tamer', 'alchemist', 'exorcist', 'sage'], ['dragoon', 'dragoon', 'inquisitor', 'priest'],
            ['exorcist', 'exorcist', 'alchemist', 'sage'], ['inquisitor', 'inquisitor', 'tamer', 'dragoon'], ['exorcist', 'dragoon', 'alchemist', 'inquisitor', 'priest'], ['tamer', 'exorcist', 'dragoon', 'inquisitor', 'sage'],
            ['exorcist', 'dragoon', 'inquisitor', 'alchemist', 'tamer'], ['seraphim', 'exorcist', 'dragoon', 'inquisitor']] },
];
function genE5Edition(e) {
  const chapters = [], stages = [], E = EDITIONS[e];
  E5_DEF.forEach((D, ci) => {
    const from = stages.length;
    stages.push({ name: D.stage, e5: D.e5, theme: D.theme, waves: D.waves.map((party, w) => ({ t: 40 + w * (D.e5 === 3 ? 20 : E.gap), party: party.slice() })) });
    chapters.push({ name: D.name, map: D.map, from, to: stages.length - 1, sealed: 3, gifts: 14 + E.giftsAdd, hint: D.hint, tactic: D.tactic, rec: D.rec, legend: null });
  });
  return { chapters, stages };
}
// 最終ボス：天界の最高神・セラフィム
HERO_TYPES.seraphim = { name: '天界の最高神・セラフィム', color: '#fff6c0', hp: 2600, atk: 55, atkInt: 0.7, moveInt: 0.55, hand: 'right', role: 'melee', pts: 400, boss: true, bossSkill: 'meteor', aura: true, tier: 6, job: 'seraphim' };
RANK_TITLES.seraphim = ['天界の最高神・セラフィム', '天界の最高神・セラフィム', '天界の最高神・セラフィム'];
DEX.splice(DEX.findIndex(d => d.kind === 'trap'), 0, { id: 'seraphim', kind: 'hero', text: '天界の頂点に立つ六枚翼の最高神。聖なる結界で周りの勇者を守り、禁呪の光で魔物の群れを焼き払う。第五編・ラグナロクの最終ウェーブに降臨する。',
  ai: 'ボス特技：禁呪メテオ（上下左右へ一直線に焼き払う）。周囲3マスの勇者の被ダメ−25%のオーラ', hint: '禁断合体と堕天種のオーラで押し切る', cond: '第五編・ラグナロクの最終ウェーブで出会う' });
// 第一編の各章に追加するステージ（章の最後＝ボス戦の直前に入る）
const E1_EXTRA = [
  { name: 'コケむす小部屋',     waves: [ { t: 40, party: ['warrior', 'mage'] }, { t: 70, party: ['thief', 'priest'] } ] },
  { name: '水音の分かれ道',     waves: [ { t: 40, party: ['warrior', 'mage', 'priest'] }, { t: 70, party: ['thief', 'thief'] } ] },
  { name: '睡蓮の浅瀬',         waves: [ { t: 40, party: ['knight', 'mage', 'priest'] }, { t: 70, party: ['thief', 'warrior'] } ] },
  { name: '魔分だまり',         waves: [ { t: 40, party: ['knight', 'archmage', 'priest'] }, { t: 70, party: ['thief', 'thief', 'mage'] } ] },
  { name: '火の粉の通路',       waves: [ { t: 40, party: ['paladin', 'mage', 'priest', 'warrior'] }, { t: 75, party: ['thief', 'archmage'] } ] },
  { name: '抜け穴の罠部屋',     waves: [ { t: 35, party: ['thief', 'thief', 'thief', 'priest'] }, { t: 65, party: ['knight', 'sage', 'warrior'] } ] },
  { name: '雲の吹き抜け',       waves: [ { t: 40, party: ['paladin', 'knight', 'priest', 'archmage'] }, { t: 80, party: ['sage', 'buddy', 'thief'] } ] },
  { name: '決戦前夜',           waves: [ { t: 40, party: ['hero', 'paladin', 'priest', 'archmage'] }, { t: 85, party: ['sage', 'buddy', 'knight', 'thief'] } ] },
];
// 第二編・第三編の章（地形・恵み・勇者の特殊行動の説明）
const ED_CHAPTER_DEF = [
  null,
  [ { name: '第1章 深淵への降下',       map: 'abyss', key: '深淵の縁',   hint: '魔分が濃い。深淵変異が目覚め始める', tactic: '精霊・蘇生・お宝掘りが最初から' },
    { name: '第2章 血の地底湖',         map: 'water', key: '血の湖',     hint: '水源が多い。魔水変異と深淵変異を育てよう', tactic: '大魔法が解禁' },
    { name: '第3章 黒炎の溶岩帯',       map: 'lava',  key: '黒炎',       hint: 'マグマが多い。トカゲ系を古代竜へ', tactic: 'セーブクリスタルが解禁' },
    { name: '第4章 骸の迷宮',           map: 'maze',  key: '骸の迷路',   hint: '岩盤だらけ。宝箱と封印を守れ', tactic: '勇者パーティがさらに増える' },
    { name: '第5章 魔王軍の古戦場',     map: 'abyss', key: '古戦場',     hint: '封印された異常種が多い', tactic: 'クリスタル設置率アップ' },
    { name: '第6章 堕天の吊り橋',       map: 'sky',   key: '堕天の橋',   hint: '聖騎士が多い。異常種を盾にしよう', tactic: '大魔法の間隔が短くなる' },
    { name: '第7章 アークデーモンの玉座', map: 'abyss', key: '黒き玉座', hint: '伝説の勇者アルヴァンが来る（2回行動）', tactic: 'すべての特殊行動が最大に', legend: 'L1' },
    { name: '第8章 深淵の主',           map: 'abyss', key: '深淵の底',   hint: '伝説の勇者ゼファルが来る（範囲オーラ）', tactic: 'すべての特殊行動が最大に', legend: 'L2' } ],
  [ { name: '第1章 天への階段',         map: 'sky',   key: '天の階段',   hint: '神威変異が現れ始める', tactic: '大魔法が最初から' },
    { name: '第2章 雲海の水宮',         map: 'water', key: '雲海',       hint: '水源が多い。水棲の上位変異を狙え', tactic: 'セーブクリスタルが解禁' },
    { name: '第3章 太陽炉の回廊',       map: 'lava',  key: '太陽炉',     hint: '灼熱。神竜を育てよう', tactic: 'クリスタル設置率アップ' },
    { name: '第4章 天使の迷い園',       map: 'maze',  key: '迷い園',     hint: '迷路の奥に封印がたくさん眠る', tactic: '大魔法の間隔が短くなる' },
    { name: '第5章 神々の古戦場',       map: 'sky',   key: '神々の戦場', hint: '高濃度ブロックが多い', tactic: 'すべての特殊行動が最大に' },
    { name: '第6章 星霜の大書庫',       map: 'cave',  key: '大書庫',     hint: '静かな洞窟。総力を蓄えよ', tactic: 'すべての特殊行動が最大に' },
    { name: '第7章 熾天使の神殿',       map: 'sky',   key: '神殿',       hint: '伝説の勇者セラフィナが来る（属性結界）', tactic: 'すべての特殊行動が最大に', legend: 'L3' },
    { name: '第8章 天上の玉座・最終決戦', map: 'sky', key: '天上の玉座', hint: '天上の勇者王オリオンが来る（全パッシブ）', tactic: 'すべての特殊行動が最大に', legend: 'L4' } ],
];
const ED_STAGE_COUNT = [null, [5, 4, 4, 4, 5, 5, 5, 4], [6, 5, 5, 6, 7, 7, 7, 6]];
const ED_STAGE_SUFFIX = ['入口', '回廊', '奥の間', '見張り塔', '大広間', '試練', '抜け道'];
// 勇者のジョブ構成のプール（段階が上がるほど上位職が混ざる）
const ED_PARTY_POOL = [
  ['warrior', 'priest', 'mage', 'thief', 'knight'],
  ['warrior', 'priest', 'mage', 'thief', 'knight', 'paladin', 'archmage'],
  ['knight', 'priest', 'paladin', 'archmage', 'thief', 'sage', 'buddy'],
  ['paladin', 'archmage', 'sage', 'buddy', 'hero', 'knight', 'priest'],
];
function edRand(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function genEdition(e) {
  if (EDITIONS[e].stream) return genStreamEdition(e);
  if (EDITIONS[e].e5) return genE5Edition(e);
  const chapters = [], stages = [];
  if (e === 0) {
    CHAPTERS_E1.forEach((C, ci) => {
      const from = stages.length, base = STAGES_E1.slice(C.from, C.to + 1);
      base.slice(0, -1).forEach(s => stages.push(s));
      stages.push(E1_EXTRA[ci]);
      stages.push(base[base.length - 1]);
      chapters.push({ ...C, from, to: stages.length - 1 });
    });
    return { chapters, stages };
  }
  const E = EDITIONS[e], R = edRand(7919 * (e + 1));
  ED_CHAPTER_DEF[e].forEach((D, ci) => {
    const n = ED_STAGE_COUNT[e][ci], from = stages.length;
    for (let si = 0; si < n; si++) {
      const last = si === n - 1, lvl = Math.min(3, Math.floor((e * 8 + ci) / 6) + (last ? 1 : 0));
      const pool = ED_PARTY_POOL[Math.min(3, lvl)];
      const nw = (e === 1 ? 2 : 3) + (si % 2) + (last ? 1 : 0);
      const size = Math.min(4, 3 + Math.floor(ci / 3));            // 編ボーナス（+1〜+2人）は出撃時に足される
      const waves = [];
      for (let w = 0; w < nw; w++) {
        const party = [pool[Math.floor(R() * pool.length)]];
        if (R() < 0.7) party.push('priest');
        while (party.length < size) party.push(pool[Math.floor(R() * pool.length)]);
        waves.push({ t: 40 + w * (E.gap - Math.min(8, ci)), party });
      }
      const st = { name: last ? `${D.key}の決戦` : `${D.key}の${ED_STAGE_SUFFIX[si % ED_STAGE_SUFFIX.length]}`, waves };
      if (last) st.boss = true;
      if (last && D.legend) st.legend = D.legend;
      stages.push(st);
    }
    if (e === 2 && ci === 7) stages[stages.length - 1].waves[1].party.unshift(personaId(82));   // 最終決戦：真・伝説の勇者も参戦
    const base = CHAPTERS_E1[ci];
    chapters.push({ name: D.name, map: D.map, from, to: stages.length - 1, sealed: base.sealed + E.sealedAdd + 1, gifts: base.gifts + E.giftsAdd,
                    hint: D.hint, tactic: D.tactic, legend: D.legend || null });
  });
  return { chapters, stages };
}
// ----- 第四編：配信者勇者（STREAMER_DATA の番号順に出撃。1〜31は第1〜4章、32〜60は第5〜8章、ラスボスは第8章の最後） -----
const STREAM_CHAPTERS = [
  { name: '第1章 配信開始！異世界ゲート', map: 'cave',  hint: '動画クリエイター勢の先陣。リスナーごと迎え撃て' },
  { name: '第2章 企画だらけの地下水路',   map: 'water', hint: '水が多い。リスナーを溺れさせよう' },
  { name: '第3章 炎上の溶岩洞',           map: 'lava',  hint: '投げ銭の回復役（リスナー）から倒すと崩れる' },
  { name: '第4章 バズりの大迷宮',         map: 'maze',  hint: '岩盤だらけの迷路で分断せよ' },
  { name: '第5章 仮想ライバー降臨',       map: 'sky',   hint: '仮想ライバー勢の侵攻開始' },
  { name: '第6章 同接祭りの地底湖',       map: 'water', hint: '推しをかばうリスナーを先に削れ' },
  { name: '第7章 深夜配信の魔界門',       map: 'abyss', hint: '魔分が濃い。上位変異で迎え撃て' },
  { name: '第8章 配信王の最終決戦',       map: 'abyss', hint: '最終章ラスボス戦。応援と煽りの弾幕が最高潮' },
];
const STREAM_BOSS_RE = /ラスボス/;
// 役割の言葉からジョブ型（攻撃方法・AI）を決める（上から順に判定）
const STREAM_ARCH = [
  [/ラスボス|覇王（|万能王者|見習い勇者/, 'hero'], [/聖騎士|重装甲|団長|指揮官|ツッコミ騎士|騎士/, 'knight'],
  [/賢者/, 'sage'], [/聖女|外交官/, 'priest'], [/吟遊詩人/, 'bard'], [/黒魔導師|魔導師|術師|幻惑師|予言者|化学者|錬金術師/, 'mage'],
  [/弓|狙撃|射手|砲撃|爆撃|レンジャー/, 'hunter'], [/拳|格闘|怪力/, 'fighter'], [/暗殺|掃除人|高速/, 'thief'],
  [/商人|令嬢|貴族/, 'merchant'], [/道化師|魅了/, 'dancer'], [/.*/, 'warrior'],
];
const streamArch = role => STREAM_ARCH.find(([re]) => re.test(role))[1];
const streamPow = subs => 1 + 0.25 * Math.max(0, Math.log10(Math.max(1, subs) / 10000));   // 1万人=1.0／100万人=1.5／1000万人=1.75
const listenerCount = subs => Math.max(1, Math.min(5, 1 + Math.floor(Math.log10(Math.max(1, subs) / 10000))));   // 1万人=1／10万人=2／100万人=3／1000万人=4
const streamId = no => 's' + no;
function genStreamEdition(e) {
  const chapters = [], stages = [];
  const boss = STREAMER_DATA.filter(d => STREAM_BOSS_RE.test(d.role));
  const normal = STREAMER_DATA.filter(d => !STREAM_BOSS_RE.test(d.role));
  const firstHalf = normal.filter(d => d.no <= 31), secondHalf = normal.filter(d => d.no > 31);
  const split = (arr, n) => { const out = [], per = Math.ceil(arr.length / n); for (let i = 0; i < n; i++) out.push(arr.slice(i * per, (i + 1) * per)); return out; };
  const groups = split(firstHalf, 4).concat(split(secondHalf, 4));
  groups.forEach((g, ci) => {
    const D = STREAM_CHAPTERS[ci], from = stages.length;
    for (let i = 0; i < g.length; i += 2) {
      const pair = g.slice(i, i + 2);
      stages.push({ name: pair.map(d => d.name).join('＆'), stream: pair.map(d => d.no),
        waves: pair.map((d, w) => ({ t: 40 + w * EDITIONS[e].gap, party: [streamId(d.no)] })) });
    }
    if (!g.length) stages.push({ name: '（データ待ち）', waves: [ { t: 40, party: ['warrior', 'priest'] } ] });
    if (ci === 7) for (const d of boss) stages.push({ name: `最終章ラスボス戦：${d.name}`, boss: true, legend: streamId(d.no), stream: [d.no],
      waves: [ { t: 40, party: [] } ] });
    const base = CHAPTERS_E1[ci];
    chapters.push({ name: D.name, map: D.map, from, to: stages.length - 1, sealed: base.sealed + EDITIONS[e].sealedAdd + 1, gifts: base.gifts + EDITIONS[e].giftsAdd,
                    hint: D.hint, tactic: 'リスナーがかばう・投げ銭で回復', stream: true });
  });
  return { chapters, stages };
}
// 配信者勇者を勇者のジョブとして登録（s1〜s61）
for (const d of STREAMER_DATA) {
  const arch = streamArch(d.role), base = HERO_TYPES[arch], k = streamPow(d.subscribers), isBoss = STREAM_BOSS_RE.test(d.role);
  HERO_TYPES[streamId(d.no)] = { ...base, name: d.name, sname: d.name, streamer: d.no, arch, tier: isBoss ? 6 : 4, boss: isBoss,
    hp: Math.round(base.hp * k * (isBoss ? 2.5 : 1.2)), atk: base.atk * k * (isBoss ? 1.4 : 1), pts: Math.round(base.pts * k * (isBoss ? 10 : 2)),
    bossSkill: isBoss ? (BOSS_SKILL[arch] || 'slash') : null, aura: isBoss, dbl: false, barrier: false };
  RANK_TITLES[streamId(d.no)] = [d.name, `覚醒・${d.name}`, `真・${d.name}`];
  DEX.splice(DEX.findIndex(x => x.kind === 'trap'), 0, { id: streamId(d.no), kind: 'hero', text: d.lines.map(l => `「${l}」`).join(''),
    ai: `配信者勇者（${d.role}）。登録者${d.subsText}：リスナー${listenerCount(d.subscribers)}人が随伴し、かばう・投げ銭で回復＆強化`, hint: 'リスナーを先に倒すと推しが無防備になる' });
}
// リスナー（応援団）：推しに随伴するユニット
HERO_TYPES.listener = { ...HERO_TYPES.warrior, name: 'リスナー', hp: 45, atk: 5, pts: 4, listener: true };
RANK_TITLES.listener = ['リスナー', '古参リスナー', '最古参リスナー'];
// リスナーの種類（強さ＝ふつうのリスナーの何倍か／出やすさ）。見た目は色違い
const LISTENER_KINDS = [
  { id: 'lsyuno',  name: '有能見物衆',     mul: 4,   w: 5 },
  { id: 'lsemon',  name: '見物衆',         mul: 1,   w: 50 },
  { id: 'lsyama',  name: '山の民',       mul: 0.5, w: 25 },
  { id: 'lsari',   name: 'クロアリ部隊', mul: 2,   w: 8 },
  { id: 'lskosan', name: '古参見物衆',     mul: 1.1, w: 12 },
];
for (const K of LISTENER_KINDS) { HERO_TYPES[K.id] = { ...HERO_TYPES.listener, name: K.name, lsMul: K.mul }; RANK_TITLES[K.id] = [K.name, K.name, K.name]; }
DEX.splice(DEX.findIndex(x => x.kind === 'trap'), 0, { id: 'listener', kind: 'hero', text: '推しに随伴する応援団。',
  ai: '推しのそばを離れず、攻撃を半分かばう。数秒ごとに投げ銭（推しを回復、または攻撃力アップ）', hint: '数が多いほど推しが硬くなる。範囲攻撃でまとめて倒そう' });
const ED_DATA = EDITIONS.map((_, e) => genEdition(e));
let EDITION = 0;
let CHAPTERS = ED_DATA[0].chapters;
let STAGES = ED_DATA[0].stages;
function setEdition(e) { EDITION = Math.max(0, Math.min(EDITIONS.length - 1, e | 0)); CHAPTERS = ED_DATA[EDITION].chapters; STAGES = ED_DATA[EDITION].stages; }
const ED = () => EDITIONS[EDITION];

// ----- 伝説の勇者（第二編・第三編の終盤の章ボス）：特別な二つ名とパッシブ -----
//  dbl … 2回行動（攻撃間隔が半分・移動も速い・ボス特技の回転も2倍）
//  aura … 範囲オーラ（周囲3マスの勇者が受けるダメージ−25%）
//  barrier … 属性結界（受けるダメージ−35%・やけど／呪い／鈍足の時間が3割に）
const LEGENDS = {
  L1: { title: '深淵を断つ者', pname: 'アルヴァン', arch: 'hero',     dbl: true,  aura: false, barrier: false, hp: 3.2,
        line: '深淵の底まで、この剣で断ち切ってみせよう！', pal: { H: '#3a2a6a', h: '#b090ff', B: '#20184a', b: '#100828', S: '#e0c0a0', z: '#ffe040', y: '#ffe040' } },
  L2: { title: '魔界の征伐者', pname: 'ゼファル',   arch: 'paladin',  dbl: false, aura: true,  barrier: false, hp: 3.6,
        line: '我が光の下に集え。魔界の闇など恐るるに足らず！', pal: { H: '#a02040', h: '#ff90a0', B: '#601020', b: '#300810', S: '#f0d0b0', z: '#ffe040', y: '#ffe040' } },
  L3: { title: '神界の使徒', pname: 'セラフィナ', arch: 'sage',     dbl: false, aura: false, barrier: true,  hp: 6.5,
        line: '炎も呪いも、この結界の前では無力です。', pal: { H: '#f0f0ff', h: '#ffffff', B: '#80c0ff', b: '#305080', S: '#ffe0c8', z: '#ffe040', y: '#80ffff' } },
  L4: { title: '天上の勇者王', pname: 'オリオン',   arch: 'hero',     dbl: true,  aura: true,  barrier: true,  hp: 4.5,
        line: '天上の王として命ずる。魔王よ、ここで終わりだ！', pal: { H: '#ffd040', h: '#fff8c0', B: '#c08000', b: '#604000', S: '#ffe0c0', z: '#ffffff', y: '#ffffff' } },
};
for (const id in LEGENDS) {
  const L = LEGENDS[id], base = HERO_TYPES[L.arch];
  HERO_TYPES[id] = { ...base, name: `${L.title}・${L.pname}`, legend: id, pname: L.pname, arch: L.arch, tier: 6, boss: true, dbl: L.dbl, aura: L.aura, barrier: L.barrier,
    hp: Math.round(base.hp * L.hp), atk: base.atk * 1.2, pts: Math.round(base.pts * 8), bossSkill: BOSS_SKILL[L.arch] || 'slash',
    atkInt: L.dbl ? base.atkInt / 2 : base.atkInt, moveInt: L.dbl ? base.moveInt * 0.7 : base.moveInt };
  RANK_TITLES[id] = [L.title, `覚醒せし${L.title}`, `極・${L.title}`];
  const pas = [L.dbl ? '2回行動' : '', L.aura ? '範囲オーラ（周囲3マスの勇者の被ダメ−25%）' : '', L.barrier ? '属性結界（被ダメ−35%・状態異常の時間3割）' : ''].filter(Boolean).join('・');
  DEX.splice(DEX.findIndex(e => e.kind === 'trap'), 0, { id, kind: 'hero', text: `「${L.line}」`,
    ai: `伝説の勇者。パッシブ：${pas}。ボス特技：${BOSS_SKILL_TEXT[BOSS_SKILL[L.arch] || 'slash']}`, hint: L.aura ? 'オーラの範囲から仲間を引きはがして各個撃破' : L.barrier ? '状態異常より純粋な火力で押す' : '硬い魔物で受け止め、数で囲む' });
}

// =====================================================================
//  魔界カード（エンドレス）：5段階レアリティ × 全120種
//  [番号, レア度, カテゴリ, 名前, 効果]
// =====================================================================
const RARITY = {
  C:   { rate: 40, name: 'コモン' },
  R:   { rate: 30, name: 'レア' },
  S:   { rate: 18, name: 'スーパーレア' },
  SS:  { rate: 9,  name: 'ダブルスーパーレア' },
  SSS: { rate: 3,  name: 'トリプルスーパーレア' },
};
const CARD_CATS = ['', '掘パワー＆資源', 'コケ＆ムシ', 'トカゲ＆ドラゴン', '魔分・水棲', 'トラップ・魔王', 'コンボ＆採掘', '生態系シナジー', '水棲・魔水・魔法陣', '勇者妨害', 'ギャンブル'];
const CARDS = [
  [1, 'C', 1, '応急ツルハシ', '掘パワー +15 回復'],
  [2, 'C', 1, '養分の肥料', 'ランダムな土5マスに養分Lv1を付与'],
  [3, 'C', 1, '魔分の結晶片', 'ランダムな土5マスに魔分Lv1を付与'],
  [4, 'R', 1, '熟練のツルハシ', '掘パワー +35 回復'],
  [5, 'R', 1, '豊穣の大地', 'ダンジョン内のすべての養分ブロックのLvが +1 される'],
  [6, 'R', 1, '呪われた地脈', 'ダンジョン内のすべての魔分ブロックのLvが +1 される'],
  [7, 'R', 1, '新たな水脈', 'マップ中層に新しい「水源ブロック」を2個生成する'],
  [8, 'S', 1, '破壊神の剛腕', '掘パワー +70 回復 ＋ 連続掘りコンボの受付時間が2倍になる'],
  [9, 'S', 1, '養分ビッグバン', 'ダンジョン内の土20マスが一気に養分Lv3に変化する'],
  [10, 'S', 1, '魔分オーバーフロー', '通路全体に大量の紫魔分パーティクルを散布する'],
  [11, 'SS', 1, '黄金のツルハシ', '現在と次のウェーブ中、掘パワーの消費量がすべて半分になる'],
  [12, 'SSS', 1, '創世の天地創造', '掘パワー +150 回復 ＋ マップ内の全資源（養分・魔分・水源）が大幅増殖する'],
  [13, 'C', 2, 'コケの栄養剤', 'すべてのコケの満腹度を全快にする'],
  [14, 'C', 2, 'ムシの活力剤', 'すべてのムシの満腹度を全快にする'],
  [15, 'C', 2, '野生の群れ', '入り口付近にニジリゴケを5体即座に召喚する'],
  [16, 'R', 2, '高速光合成', 'コケの移動速度と養分生成スピードが +25% 上昇'],
  [17, 'R', 2, '爆速繁殖', 'ムシの繁殖ゲージの溜まりやすさが +30% 上昇'],
  [18, 'R', 2, '硬質キチン質', 'ムシ系の最大HPと防御力が +30% 上昇'],
  [19, 'S', 2, '粘液増量', 'メガゴケ以上の粘液トラップの鈍足効果と持続時間が1.5倍になる'],
  [20, 'S', 2, '黄金のサナギ', 'ダンジョン内のすべてのムシが即座にサナギ化し、1段階進化して羽化する'],
  [21, 'S', 2, '巨大コケの王', '現在のコケ系種族ベースレベルを即座に +1 上げる'],
  [22, 'SS', 2, '魔甲虫の進撃', '現在のムシ系種族ベースレベルを即座に +2 上げる'],
  [23, 'SS', 2, 'ユグドラシルの恵み', 'コケ系が歩くだけで周囲の味方魔物のHPを毎秒回復するようになる'],
  [24, 'SSS', 2, 'ワールドイーター降臨', '最深部にLv10神話形態のムシ「ワールドイーター」を1体直接召喚する'],
  [25, 'C', 3, '鋭い爪', 'トカゲ系の攻撃力が +15% 上昇'],
  [26, 'C', 3, '竜の鱗', 'トカゲ系の最大HPが +20% 上昇'],
  [27, 'C', 3, '肉食の本能', 'トカゲ系の移動速度が +15% 上昇'],
  [28, 'R', 3, '炎の肺活量', 'ドラゴン系の炎ブレスの射程とダメージが +25% 上昇'],
  [29, 'R', 3, '安産祈願の巣', 'トカゲの卵の孵化時間が半分になり、狭い2マス通路でも産卵可能になる'],
  [30, 'R', 3, '狩りの達人', 'トカゲ系がエサを食べた時の回復量と繁殖ゲージ上昇量が1.5倍になる'],
  [31, 'S', 3, '猛火の業火', '炎上状態にした勇者への継続ダメージが2倍になる'],
  [32, 'S', 3, '竜族の覚醒', '現在のトカゲ系種族ベースレベルを即座に +1 上げる'],
  [33, 'S', 3, '双竜の卵', '魔王の周囲に「孵化するといきなりLv5サラマンダーになる特別な卵」を2個産み落とす'],
  [34, 'SS', 3, '覇竜の血統', '現在のトカゲ系種族ベースレベルを即座に +2 上げる'],
  [35, 'SS', 3, '龍王の咆哮', 'トカゲ系全員の攻撃速度とクリティカル率が大幅に上昇する'],
  [36, 'SSS', 3, '創世竜の目覚め', '魔王の目の前にLv10最終形態「創世竜ウロボロス」を1体直接召喚する'],
  [37, 'C', 4, '骨の補強', '魔分系（スケルトン等）の最大HPが +25% 上昇'],
  [38, 'C', 4, '澄んだ魔水', '水棲系の移動速度と攻撃力が +20% 上昇'],
  [39, 'C', 4, 'ハスの種', 'ダンジョン内の魔水エリアに「蓮（ハス）」を3つ即座に開花させる'],
  [40, 'R', 4, '魅惑の歌声', 'セイレーン系の睡眠音波の範囲と睡眠成功率が +30% 上昇'],
  [41, 'R', 4, '魔力増幅', '魔分系の魔法攻撃ダメージが +30% 上昇'],
  [42, 'R', 4, '亀甲の守り', '水棲ガメ系の防御力がさらに上昇し、陸上で産卵するスピードが2倍になる'],
  [43, 'S', 4, '蓮の知恵熱', '蓮バフを受けた魔物のスキルクールタイムが半分になる'],
  [44, 'S', 4, '深海の呼び声', '現在の水棲系種族ベースレベルを即座に +1 上げる'],
  [45, 'S', 4, '闇の契約', '現在の魔分系種族ベースレベルを即座に +1 上げる'],
  [46, 'SS', 4, 'アビスの支配者', '魔分系と水棲系の両方の種族ベースレベルを +1 ずつ上げる'],
  [47, 'SS', 4, '魔法陣マスター', 'ダンジョン内にチャージ100%の「魔法陣」を2つ即座に生成する'],
  [48, 'SSS', 4, '深淵と星海の神々', 'Lv10「深淵の魔王神」とLv10「星海竜ティアマット」を1体ずつ召喚する'],
  [49, 'C', 5, 'ミミック補充', '偽の宝箱（ミミック）を掘パワー消費なしで2個ストック獲得'],
  [50, 'C', 5, '泥沼セット', '魔界の泥沼を掘パワー消費なしで3個ストック獲得'],
  [51, 'C', 5, '魔王の威圧', '次のウェーブの勇者の初期移動速度を -15% 低下させる'],
  [52, 'R', 5, '猛毒ミミック', 'ミミックが噛みついた際、勇者に「猛毒（継続ダメージ）」と「鈍足」を追加で与える'],
  [53, 'R', 5, '底なし泥沼', '泥沼の減速効果がさらに強まり、勇者の防御力を少し下げる'],
  [54, 'R', 5, '健忘症の霧', '生還した勇者が持ち帰った「ダンジョンの地図（行き止まり学習）」をすべてリセットする'],
  [55, 'S', 5, '魔王の魔力波', '魔王が周囲3マスに近づいた勇者を定期的に吹き飛ばす自動バリアを獲得する'],
  [56, 'S', 5, '悪夢の迷宮', '次のウェーブ中、勇者の状態異常（睡眠・炎上・鈍足）の持続時間が1.5倍になる'],
  [57, 'S', 5, '僧侶のMP枯渇', '次のウェーブに出現する勇者パーティの「そうりょ」の回復使用回数を1回に制限する'],
  [58, 'SS', 5, '魔界の総力戦', 'ダンジョン内にいるすべての魔物のHPを全快し、次のウェーブ中攻撃力を1.5倍にする'],
  [59, 'SS', 5, '奇跡の合体誘発', 'マップ内のランダムな1種族が即座に「20体合体進化（+3段階アップ）」を起こす'],
  [60, 'SSS', 5, '破壊神の降臨（チート級）', 'すべての種族ベースレベルを +1 上げ、掘パワー +100、さらに次のウェーブの勇者のHPを半減させる'],
  [61, 'C', 6, '軽量の柄', '1マス掘るごとのツルハシのモーション速度が1.3倍になる'],
  [62, 'C', 6, '掘り出し物', '土ブロックを10マス掘るごとに、掘パワーが +2 自動還元される'],
  [63, 'R', 6, '連続掘りの極意', '5コンボ以上繋げた時の掘パワー還元ボーナスが2倍になる'],
  [64, 'R', 6, '変異のツルハシ', '掘った時に誕生する魔物が、低確率（20%）で現在レベルより +1 高い状態で生まれる'],
  [65, 'R', 6, '養分濃縮掘り', '養分ブロックを掘った際、隣接する未掘削の土4マスにも養分を飛び散らせる'],
  [66, 'S', 6, '魔分抽出掘り', '魔分ブロックを掘った際、周囲に大量の魔分パーティクルを放出して魔法陣を即チャージする'],
  [67, 'S', 6, '突っつきマスター', '魔物のステータス画面からの「突然変異（進化）」に必要な消費掘パワーが30%割引される'],
  [68, 'S', 6, '奇跡の10コンボ', '10コンボ達成するたびに、マップ内のランダムな魔物1体が即座に1段階進化する'],
  [69, 'SS', 6, '破壊神の連撃', '次のウェーブ中、コンボ受付時間が無制限になり、連続掘りすると必ず上位種が生まれる'],
  [70, 'SS', 6, '鉱脈発見', 'マップ内のランダムな岩盤ブロック5個が、最高濃度の「魔分Lv3ブロック」に変化する'],
  [71, 'SSS', 6, '黄金の採掘王', '以降すべての掘パワー消費が永続的に -20% され、さらに掘パワー +100 を獲得する'],
  [72, 'SSS', 6, '創造と破壊の理', '土を掘るたびに周囲の全魔物のHPと満腹度が少し回復するようになる'],
  [73, 'C', 7, '食欲旺盛', 'すべての魔物の満腹度上限が +30% 増加する'],
  [74, 'C', 7, 'プチ分裂', 'コケ系が分裂する際、20%の確率で一度に2体同時に分裂する'],
  [75, 'R', 7, '共生の絆', '同じ部屋（4マス以上の空間）にコケ・ムシ・トカゲが揃っていると全員の攻撃力 +25%'],
  [76, 'R', 7, 'サナギの殻強化', '変態中のサナギが無敵になり、羽化した瞬間に周囲の勇者を吹き飛ばす衝撃波を出す'],
  [77, 'R', 7, '卵の温め', 'トカゲやカメの卵の近くに味方魔物がいると、孵化スピードが2倍になる'],
  [78, 'S', 7, '弱肉強食の覚醒', 'トカゲ系がムシを捕食するたび、そのトカゲの攻撃力が永続的に +5% ずつ累積アップする'],
  [79, 'S', 7, '魔分還元効率アップ', 'ムシ系や陸魔物が死亡・溺死した際に放出する魔分パーティクルの量が2倍になる'],
  [80, 'S', 7, '過密ストレス無効', '個体数上限による繁殖ペナルティを無効化し、上限の1.5倍まで魔物が増殖できるようになる'],
  [81, 'SS', 7, '突然変異の嵐', 'ダンジョン内にいるすべての魔物のうち、ランダムな5体が即座に1〜2段階進化する'],
  [82, 'SS', 7, '合体条件緩和', '「20体密集」で発生する合体進化が、半分の「10体密集」で発動するようになる'],
  [83, 'SSS', 7, '生命の樹の暴走', '全系統の繁殖スピードが2倍になり、さらに全種族のベースレベルが +1 される'],
  [84, 'SSS', 7, '魔王軍大行進', 'ダンジョン内のすべての魔物が即座に1段階進化し、HPが全快する'],
  [85, 'C', 8, '水かさの増加', 'ダンジョン内の既存の水たまりの水量がすべて最大まで補充される'],
  [86, 'C', 8, '蓮の開花促進', '魔水エリアに蓮（ハス）が自然発生する確率が2倍になる'],
  [87, 'R', 8, '滝の激流', '滝マスを通過する勇者の押し戻し力と移動減速効果が1.5倍になる'],
  [88, 'R', 8, '水陸両用適応', '水棲魔物が陸地に上がってもスリップダメージを受けなくなり、陸でも少し戦えるようになる'],
  [89, 'R', 8, '魔法陣の磁石', '魔法陣が魔分パーティクルを吸い込む範囲が2倍（周囲6マス）に広がる'],
  [90, 'S', 8, '呪いの魔水', '魔水に入った勇者が「鈍足」だけでなく「攻撃力ダウン」も受けるようになる'],
  [91, 'S', 8, '蓮の極楽浄土', '蓮バフを受けた魔物が、スキル発動時に自身のHPも20%回復するようになる'],
  [92, 'S', 8, '連鎖爆発魔法陣', '魔法陣が爆発した際、近くの別の魔法陣も連鎖して同時に大爆発を起こす'],
  [93, 'SS', 8, '大洪水イベント', 'マップ上部に巨大な水源が3つ出現し、ダンジョン全体に魔水が流れ落ちる'],
  [94, 'SS', 8, '竜宮城の祝福', '水棲系の攻撃力とスキル威力が +50% 上昇し、ハスが5つ即座に咲く'],
  [95, 'SSS', 8, 'アトランティスの再臨', '魔法陣のチャージ速度が3倍になり、魔水エリアにいる味方全員が無敵のバリア（1回無効）を得る'],
  [96, 'SSS', 8, '深海神の怒り', 'ウェーブ開始時、ダンジョン内のすべての魔水マスから大津波が発生し、勇者全員に大ダメージを与える'],
  [97, 'C', 9, '重たい鎧', '次のウェーブの勇者パーティ全員の移動速度を -10% 低下させる'],
  [98, 'C', 9, '方向音痴の呪い', '勇者が交差点で「すでに探索済みの行き止まり」に再び迷い込む確率を20%付与する'],
  [99, 'R', 9, '仲間割れ', '勇者パーティの「そうりょ」が味方を回復する際、たまに間違えて回復量が半減する'],
  [100, 'R', 9, '錆びついた剣', '次のウェーブの勇者全員の攻撃力を -20% 低下させる'],
  [101, 'R', 9, 'トラップ増設', '通路のランダムな場所に「ミミック」2個と「泥沼」3個を自動配置する'],
  [102, 'S', 9, '孤立無援', '勇者の「救援コール（ピンチ時に仲間が駆けつける範囲）」を半分に狭める'],
  [103, 'S', 9, '眠りの霧', 'ウェーブ開始から20秒間、入り口付近に勇者を眠らせる「睡眠の霧」が発生する'],
  [104, 'S', 9, '魔王の重みアップ', '勇者が魔王を担いで逃げる際の移動速度を通常の「半分」から「3分の1」に遅くする'],
  [105, 'SS', 9, '忘却のダンジョン', 'これまで生還した勇者のレベルアップ強化と学習済みマップデータを完全に消去する'],
  [106, 'SS', 9, '恐怖の絶叫', '魔王が最初に勇者に発見された瞬間、勇者全員が3秒間「恐怖（動けなくなる）」状態になる'],
  [107, 'SSS', 9, '勇者パーティ弱体化結界', '次のウェーブに出現するすべての勇者の最大HP・攻撃力・移動速度を -30% 低下させる'],
  [108, 'SSS', 9, '絶望の迷宮', '勇者の「集合ラッパ（魔王発見時の全軍突撃）」を無効化し、勇者が最後までバラバラに行動するようになる'],
  [109, 'C', 10, '博打のツルハシ', '掘パワーがランダムで「+5 〜 +40」の間で増減する'],
  [110, 'C', 10, '腹ペコ大行進', '全魔物の満腹度が半分になる代わりに、移動速度と攻撃力が +25% 上昇'],
  [111, 'R', 10, '魔分の代償', 'すべての養分ブロックが「魔分ブロック」に変化し、掘パワー +20 を得る'],
  [112, 'R', 10, '養分の代償', 'すべての魔分ブロックが「養分ブロック」に変化し、掘パワー +20 を得る'],
  [113, 'R', 10, '諸刃の剣', '次のウェーブ中、味方魔物と勇者の「両方」の攻撃力が1.5倍になる（超短期決戦）'],
  [114, 'S', 10, '狂戦士の血', '魔物のHPが減るほど攻撃力が最大2倍まで上昇するパッシブを全魔物に付与する'],
  [115, 'S', 10, '魔王の身を削る魔力', '魔王の連行耐性（HP）が半分になる代わりに、全魔物の攻撃力が +40% 上昇'],
  [116, 'S', 10, '一発逆転の落盤', 'ダンジョン内のランダムな空き通路10マスが土ブロックに戻り（勇者の進路を塞ぐ）、掘パワー +30 を得る'],
  [117, 'SS', 10, '進化のギャンブル', 'マップ内の魔物全員が50%の確率で「+2段階進化」、50%の確率で「満腹度10%に低下」する'],
  [118, 'SS', 10, 'タイムリミット短縮', '次のウェーブの勇者が撤退（タイムアップ帰還）するまでの時間が半分（45秒）になり、耐えきれば勝利扱いになる'],
  [119, 'SSS', 10, '混沌のルーレット', 'ランダムなSSSカードの効果が2つ同時に発動し、さらに掘パワー +100 を得る'],
  [120, 'SSS', 10, '破壊神の究極覚醒', '全種族のベースレベルが +2 上がるが、次のウェーブから勇者も全員エリート化する（スコア倍率永続2倍）'],
].map(([no, r, cat, title, text]) => ({ no, id: 'card' + no, r, cat, title, text }));
// 永続の強化（G.mods の初期値）
const MODS_DEFAULT = {
  mossBreed: 1, lizAtk: 1, skelHp: 1, shockCd: 1, bugHunger: 1,
  digCost: 1, comboWin: 1, comboBonus: 1, digRefund: 0, mutUp: 0, nutSplash: 0, manaDig: 0, pokeCost: 1, combo10: 0, digHeal: 0,
  mossSpeed: 1, bugBreed: 1, bugHp: 1, slime: 1, sporeWalk: 0,
  lizHp: 1, lizSpeed: 1, breath: 1, lizEgg: 1, nest2: 0, hunter: 1, burn: 1, lizRage: 0,
  aquaMul: 1, lullaby: 1, manaAtk: 1, turtleDef: 0, turtleEgg: 1, lotusCd: 0,
  mimicPoison: 0, swampDeep: 0, barrier: 0,
  hungerDecay: 1, mossDouble: 0, symb: 0, pupaShield: 0, eggWarm: 0, lizStack: 0, manaDrop: 1, noCrowd: 0, fuseNeed: 20, breedAll: 1,
  lotusRate: 1, fall: 1, amphib: 0, circleRange: 1, curseWater: 0, lotusHeal: 0, chain: 0, circleCharge: 1, waterShield: 0, deepWrath: 0,
  confuse: 0, fumble: 0, helpHalf: 0, carry3: 0, fear: 0, noRally: 0,
  allAtk: 1, allSpeed: 1, berserk: 0, maouFrail: 0, scoreMul: 1, elite: 0,
};

// =====================================================================
//  裏ストーリー専用：王国軍・3択カードガチャ KINGDOM_CARD_POOL（全120種）
//  経済・働きネコ系25／出撃・クールダウン系25／職業・タイプ別強化系30／王国魔導砲・奇跡・指揮棒系25／レジェンド・特殊ルール系15
//  fx：名前が Mul で終わる値・atk_／hp_ は掛け算で累積、それ以外は足し算で累積
// =====================================================================
const KINGDOM_CARD_POOL = [
  {"no": 1, "name": "王国の小金庫", "r": "N", "cat": "econ", "desc": "階層開始時の王国予算+500G", "fx": {"startGold": 500}},
  {"no": 2, "name": "貴族の寄付金", "r": "R", "cat": "econ", "desc": "階層開始時の王国予算+1000G", "fx": {"startGold": 1000}},
  {"no": 3, "name": "王家の隠し財宝", "r": "SR", "cat": "econ", "desc": "階層開始時の王国予算+2000G", "fx": {"startGold": 2000}},
  {"no": 4, "name": "値切り上手の会計士", "r": "N", "cat": "econ", "desc": "財務レベルアップ費用-10%", "fx": {"finCostMul": 0.9}},
  {"no": 5, "name": "財務官の手腕", "r": "R", "cat": "econ", "desc": "財務レベルアップ費用-20%", "fx": {"finCostMul": 0.8}},
  {"no": 6, "name": "錬金術の財政改革", "r": "SR", "cat": "econ", "desc": "財務レベルアップ費用-35%", "fx": {"finCostMul": 0.65}},
  {"no": 7, "name": "働き者の徴税人", "r": "N", "cat": "econ", "desc": "予算の自動回復速度+10%", "fx": {"goldRegenMul": 1.1}},
  {"no": 8, "name": "王都の朝市", "r": "N", "cat": "econ", "desc": "予算の自動回復速度+12%", "fx": {"goldRegenMul": 1.12}},
  {"no": 9, "name": "交易路の開拓", "r": "R", "cat": "econ", "desc": "予算の自動回復速度+20%", "fx": {"goldRegenMul": 1.2}},
  {"no": 10, "name": "黄金の麦畑", "r": "SR", "cat": "econ", "desc": "予算の自動回復速度+35%", "fx": {"goldRegenMul": 1.35}},
  {"no": 11, "name": "魔物の素材買取", "r": "N", "cat": "econ", "desc": "魔物撃破ごとに+30G", "fx": {"killGold": 30}},
  {"no": 12, "name": "討伐報奨金", "r": "R", "cat": "econ", "desc": "魔物撃破ごとに+60G", "fx": {"killGold": 60}},
  {"no": 13, "name": "魔物ハンター組合", "r": "SR", "cat": "econ", "desc": "魔物撃破ごとに+100G", "fx": {"killGold": 100}},
  {"no": 14, "name": "大きな金庫", "r": "N", "cat": "econ", "desc": "予算の最大所持上限+15%", "fx": {"goldCapMul": 1.15}},
  {"no": 15, "name": "宝物庫の増築", "r": "R", "cat": "econ", "desc": "予算の最大所持上限+30%", "fx": {"goldCapMul": 1.3}},
  {"no": 16, "name": "王国中央銀行", "r": "SR", "cat": "econ", "desc": "予算の最大所持上限+50%", "fx": {"goldCapMul": 1.5}},
  {"no": 17, "name": "お宝鑑定士", "r": "N", "cat": "econ", "desc": "勇者が宝箱・埋蔵物を回収すると+400G", "fx": {"chestGold": 400}},
  {"no": 18, "name": "トレジャーギルド", "r": "R", "cat": "econ", "desc": "勇者が宝箱・埋蔵物を回収すると+800G", "fx": {"chestGold": 800}},
  {"no": 19, "name": "古代遺跡の地図", "r": "SR", "cat": "econ", "desc": "勇者が宝箱・埋蔵物を回収すると+1500G", "fx": {"chestGold": 1500}},
  {"no": 20, "name": "階層攻略手当", "r": "N", "cat": "econ", "desc": "階層クリアごとに次の階層の初期予算+600G", "fx": {"floorGold": 600}},
  {"no": 21, "name": "戦勝祝賀会", "r": "R", "cat": "econ", "desc": "階層クリアごとに次の階層の初期予算+1200G", "fx": {"floorGold": 1200}},
  {"no": 22, "name": "王の凱旋パレード", "r": "SR", "cat": "econ", "desc": "階層クリアごとに次の階層の初期予算+2200G", "fx": {"floorGold": 2200}},
  {"no": 23, "name": "国営宝くじ", "r": "R", "cat": "econ", "desc": "予算の自動回復速度+15%、階層開始時の王国予算+600G", "fx": {"goldRegenMul": 1.15, "startGold": 600}},
  {"no": 24, "name": "豊穣の女神の加護", "r": "LR", "cat": "econ", "desc": "予算の自動回復速度+50%", "fx": {"goldRegenMul": 1.5}},
  {"no": 25, "name": "大富豪の後ろ盾", "r": "LR", "cat": "econ", "desc": "階層開始時の王国予算+3000G、予算の最大所持上限+30%", "fx": {"startGold": 3000, "goldCapMul": 1.3}},
  {"no": 26, "name": "兵站の効率化", "r": "N", "cat": "deploy", "desc": "全キャラの出撃コスト-5%", "fx": {"costMul": 0.95}},
  {"no": 27, "name": "徴兵制度", "r": "R", "cat": "deploy", "desc": "全キャラの出撃コスト-10%", "fx": {"costMul": 0.9}},
  {"no": 28, "name": "王国総動員令", "r": "SR", "cat": "deploy", "desc": "全キャラの出撃コスト-18%", "fx": {"costMul": 0.82}},
  {"no": 29, "name": "素早い支度", "r": "N", "cat": "deploy", "desc": "再出撃クールダウン-8%", "fx": {"cdMul": 0.92}},
  {"no": 30, "name": "早馬の伝令", "r": "R", "cat": "deploy", "desc": "再出撃クールダウン-15%", "fx": {"cdMul": 0.85}},
  {"no": 31, "name": "転移魔法陣の門", "r": "SR", "cat": "deploy", "desc": "再出撃クールダウン-28%", "fx": {"cdMul": 0.72}},
  {"no": 32, "name": "量産型の鍛錬", "r": "N", "cat": "deploy", "desc": "低コスト（500G以下）キャラの攻撃力+15%", "fx": {"cheapAtkMul": 1.15}},
  {"no": 33, "name": "新兵訓練所", "r": "R", "cat": "deploy", "desc": "低コスト（500G以下）キャラの攻撃力+30%", "fx": {"cheapAtkMul": 1.3}},
  {"no": 34, "name": "見習いの鎧", "r": "N", "cat": "deploy", "desc": "低コスト（500G以下）キャラのHP+15%", "fx": {"cheapHpMul": 1.15}},
  {"no": 35, "name": "量産型の盾", "r": "R", "cat": "deploy", "desc": "低コスト（500G以下）キャラのHP+30%", "fx": {"cheapHpMul": 1.3}},
  {"no": 36, "name": "量産の極意", "r": "SR", "cat": "deploy", "desc": "低コスト（500G以下）キャラの攻撃力+40%、低コスト（500G以下）キャラのHP+40%", "fx": {"cheapAtkMul": 1.4, "cheapHpMul": 1.4}},
  {"no": 37, "name": "大手事務所の契約", "r": "R", "cat": "deploy", "desc": "登録者1000万人以上の配信者の出撃コスト-20%", "fx": {"bigCostMul": 0.8}},
  {"no": 38, "name": "千万人の後押し", "r": "SR", "cat": "deploy", "desc": "登録者1000万人以上の配信者の出撃コスト-40%", "fx": {"bigCostMul": 0.6}},
  {"no": 39, "name": "サブ垢の応援団", "r": "N", "cat": "deploy", "desc": "配信者に随伴するリスナー+1人", "fx": {"listenerAdd": 1}},
  {"no": 40, "name": "切り抜き班の拡散", "r": "R", "cat": "deploy", "desc": "配信者に随伴するリスナー+1人、リスナーの投げ銭（スパチャ）回復量+20%", "fx": {"listenerAdd": 1, "tipHealMul": 1.2}},
  {"no": 41, "name": "公式ファンクラブ", "r": "SR", "cat": "deploy", "desc": "配信者に随伴するリスナー+2人", "fx": {"listenerAdd": 2}},
  {"no": 42, "name": "同接爆伸び", "r": "LR", "cat": "deploy", "desc": "配信者に随伴するリスナー+3人", "fx": {"listenerAdd": 3}},
  {"no": 43, "name": "配信機材の新調", "r": "N", "cat": "deploy", "desc": "配信者・ライバー本人のHP+15%", "fx": {"streamerHpMul": 1.15}},
  {"no": 44, "name": "防音スタジオ", "r": "R", "cat": "deploy", "desc": "配信者・ライバー本人のHP+30%", "fx": {"streamerHpMul": 1.3}},
  {"no": 45, "name": "ボス勇者の招聘状", "r": "R", "cat": "deploy", "desc": "ボス勇者の出撃コスト-20%", "fx": {"bossCostMul": 0.8}},
  {"no": 46, "name": "伝説の英雄招集", "r": "SR", "cat": "deploy", "desc": "ボス勇者の出撃コスト-35%", "fx": {"bossCostMul": 0.65}},
  {"no": 47, "name": "出陣の太鼓", "r": "N", "cat": "deploy", "desc": "全勇者の移動速度+8%", "fx": {"moveMul": 1.08}},
  {"no": 48, "name": "軍馬の配備", "r": "R", "cat": "deploy", "desc": "全勇者の移動速度+15%", "fx": {"moveMul": 1.15}},
  {"no": 49, "name": "王国騎兵隊", "r": "SR", "cat": "deploy", "desc": "全勇者の移動速度+25%、再出撃クールダウン-10%", "fx": {"moveMul": 1.25, "cdMul": 0.9}},
  {"no": 50, "name": "軍師の采配", "r": "LR", "cat": "deploy", "desc": "全キャラの出撃コスト-25%、再出撃クールダウン-30%", "fx": {"costMul": 0.75, "cdMul": 0.7}},
  {"no": 51, "name": "剣の手入れ", "r": "N", "cat": "job", "desc": "剣士・戦士系の攻撃力+12%", "fx": {"atk_melee": 1.12}},
  {"no": 52, "name": "騎士の鍛錬", "r": "R", "cat": "job", "desc": "剣士・戦士系の攻撃力+25%", "fx": {"atk_melee": 1.25}},
  {"no": 53, "name": "聖剣の祝福", "r": "SR", "cat": "job", "desc": "剣士・戦士系の攻撃力+40%", "fx": {"atk_melee": 1.4}},
  {"no": 54, "name": "厚い鎧", "r": "N", "cat": "job", "desc": "剣士・戦士系のHP+15%", "fx": {"hp_melee": 1.15}},
  {"no": 55, "name": "王国騎士の盾", "r": "R", "cat": "job", "desc": "剣士・戦士系のHP+30%", "fx": {"hp_melee": 1.3}},
  {"no": 56, "name": "魔導書の写本", "r": "N", "cat": "job", "desc": "魔法使い系の攻撃力+12%", "fx": {"atk_magic": 1.12}},
  {"no": 57, "name": "賢者の杖", "r": "R", "cat": "job", "desc": "魔法使い系の攻撃力+25%", "fx": {"atk_magic": 1.25}},
  {"no": 58, "name": "早口詠唱", "r": "N", "cat": "job", "desc": "大魔法の詠唱時間-15%", "fx": {"castTimeMul": 0.85}},
  {"no": 59, "name": "高速詠唱の秘術", "r": "R", "cat": "job", "desc": "大魔法の詠唱時間-30%", "fx": {"castTimeMul": 0.7}},
  {"no": 60, "name": "大魔導の極意", "r": "SR", "cat": "job", "desc": "大魔法の詠唱時間-40%、魔法使い系の攻撃力+25%", "fx": {"castTimeMul": 0.6, "atk_magic": 1.25}},
  {"no": 61, "name": "良い矢羽根", "r": "N", "cat": "job", "desc": "弓・射手系の攻撃力+12%", "fx": {"atk_ranged": 1.12}},
  {"no": 62, "name": "鷹の目", "r": "R", "cat": "job", "desc": "弓・射手系の攻撃力+25%", "fx": {"atk_ranged": 1.25}},
  {"no": 63, "name": "千本の矢", "r": "SR", "cat": "job", "desc": "弓・射手系の攻撃力+45%", "fx": {"atk_ranged": 1.45}},
  {"no": 64, "name": "よく切れる短剣", "r": "N", "cat": "job", "desc": "盗賊・工兵系の攻撃力+15%", "fx": {"atk_thief": 1.15}},
  {"no": 65, "name": "工兵のスコップ", "r": "N", "cat": "job", "desc": "通路突破の速さ（全勇者の移動速度）+12%", "fx": {"digMul": 0.8}},
  {"no": 66, "name": "工兵隊の削岩機", "r": "R", "cat": "job", "desc": "通路突破の速さ（全勇者の移動速度）+33%", "fx": {"digMul": 0.6}},
  {"no": 67, "name": "地底探検家の勘", "r": "SR", "cat": "job", "desc": "通路突破の速さ（全勇者の移動速度）+50%", "fx": {"digMul": 0.5}},
  {"no": 68, "name": "盗賊ギルドの訓練", "r": "R", "cat": "job", "desc": "盗賊・工兵系の攻撃力+30%、盗賊・工兵系のHP+20%", "fx": {"atk_thief": 1.3, "hp_thief": 1.2}},
  {"no": 69, "name": "癒やしの聖水", "r": "N", "cat": "job", "desc": "僧侶・回復役の回復量+20%", "fx": {"healMul": 1.2}},
  {"no": 70, "name": "大司教の祈り", "r": "R", "cat": "job", "desc": "僧侶・回復役の回復量+40%", "fx": {"healMul": 1.4}},
  {"no": 71, "name": "女神の奇跡", "r": "SR", "cat": "job", "desc": "僧侶・回復役の回復量+70%、僧侶・回復系のHP+30%", "fx": {"healMul": 1.7, "hp_healer": 1.3}},
  {"no": 72, "name": "僧侶の加護", "r": "N", "cat": "job", "desc": "僧侶・回復系のHP+20%", "fx": {"hp_healer": 1.2}},
  {"no": 73, "name": "投げ銭の上乗せ", "r": "N", "cat": "job", "desc": "リスナーの投げ銭（スパチャ）回復量+25%", "fx": {"tipHealMul": 1.25}},
  {"no": 74, "name": "赤スパの嵐", "r": "R", "cat": "job", "desc": "リスナーの投げ銭（スパチャ）回復量+50%", "fx": {"tipHealMul": 1.5}},
  {"no": 75, "name": "推し活の力", "r": "SR", "cat": "job", "desc": "リスナーの投げ銭（スパチャ）回復量+80%、配信者・ライバーの攻撃力+20%", "fx": {"tipHealMul": 1.8, "atk_streamer": 1.2}},
  {"no": 76, "name": "配信者の根性", "r": "N", "cat": "job", "desc": "配信者・ライバーの攻撃力+12%", "fx": {"atk_streamer": 1.12}},
  {"no": 77, "name": "神回の予感", "r": "R", "cat": "job", "desc": "配信者・ライバーの攻撃力+25%", "fx": {"atk_streamer": 1.25}},
  {"no": 78, "name": "王国の軍旗", "r": "R", "cat": "job", "desc": "全勇者の攻撃力+10%", "fx": {"atk_all": 1.1}},
  {"no": 79, "name": "不屈の勇者魂", "r": "SR", "cat": "job", "desc": "全勇者の受けるダメージ-15%", "fx": {"guardMul": 0.85}},
  {"no": 80, "name": "聖騎士団の加護", "r": "LR", "cat": "job", "desc": "全勇者の受けるダメージ-25%、全勇者の攻撃力+15%", "fx": {"guardMul": 0.75, "atk_all": 1.15}},
  {"no": 81, "name": "魔導砲の燃料", "r": "N", "cat": "cannon", "desc": "王国魔導砲のチャージ速度+15%", "fx": {"cannonChargeMul": 1.15}},
  {"no": 82, "name": "魔導炉の改良", "r": "R", "cat": "cannon", "desc": "王国魔導砲のチャージ速度+30%", "fx": {"cannonChargeMul": 1.3}},
  {"no": 83, "name": "永久魔導炉", "r": "SR", "cat": "cannon", "desc": "王国魔導砲のチャージ速度+50%", "fx": {"cannonChargeMul": 1.5}},
  {"no": 84, "name": "砲身の強化", "r": "N", "cat": "cannon", "desc": "王国魔導砲の威力×1.25", "fx": {"cannonDmgMul": 1.25}},
  {"no": 85, "name": "魔導砲の二連装", "r": "R", "cat": "cannon", "desc": "王国魔導砲の威力×1.5", "fx": {"cannonDmgMul": 1.5}},
  {"no": 86, "name": "聖なる大魔導砲", "r": "SR", "cat": "cannon", "desc": "王国魔導砲の威力×2.0", "fx": {"cannonDmgMul": 2.0}},
  {"no": 87, "name": "凍てつく砲弾", "r": "R", "cat": "cannon", "desc": "王国魔導砲が当たった魔物を2秒凍結", "fx": {"cannonFreeze": 2}},
  {"no": 88, "name": "絶対零度ビーム", "r": "SR", "cat": "cannon", "desc": "王国魔導砲が当たった魔物を4秒凍結", "fx": {"cannonFreeze": 4}},
  {"no": 89, "name": "拡散レンズ", "r": "R", "cat": "cannon", "desc": "王国魔導砲のビーム幅+1マス（左右）", "fx": {"cannonWidth": 1}},
  {"no": 90, "name": "満充填スタート", "r": "N", "cat": "cannon", "desc": "階層開始時に魔導砲が50%チャージ済み", "fx": {"cannonStart": 50}},
  {"no": 91, "name": "雷神の太鼓", "r": "N", "cat": "cannon", "desc": "⚡聖なる落雷のクールタイム-15%", "fx": {"boltCdMul": 0.85}},
  {"no": 92, "name": "天罰の連撃", "r": "R", "cat": "cannon", "desc": "⚡聖なる落雷のクールタイム-30%", "fx": {"boltCdMul": 0.7}},
  {"no": 93, "name": "神雷の極み", "r": "SR", "cat": "cannon", "desc": "⚡聖なる落雷の威力+60%、⚡聖なる落雷の範囲が5×5に拡大", "fx": {"boltDmgMul": 1.6, "boltSize": 1}},
  {"no": 94, "name": "落雷の増幅器", "r": "R", "cat": "cannon", "desc": "⚡聖なる落雷の威力+40%", "fx": {"boltDmgMul": 1.4}},
  {"no": 95, "name": "日照りの祈祷", "r": "N", "cat": "cannon", "desc": "☀️干ばつの祈りのクールタイム-15%", "fx": {"dryCdMul": 0.85}},
  {"no": 96, "name": "太陽神の加護", "r": "R", "cat": "cannon", "desc": "☀️干ばつの祈りの効果時間+6秒", "fx": {"dryTimeAdd": 6}},
  {"no": 97, "name": "大干ばつ", "r": "SR", "cat": "cannon", "desc": "☀️干ばつの祈りのクールタイム-40%、☀️干ばつの祈りの効果時間+8秒", "fx": {"dryCdMul": 0.6, "dryTimeAdd": 8}},
  {"no": 98, "name": "スパチャの雨雲", "r": "N", "cat": "cannon", "desc": "💸赤スパチャの雨のクールタイム-15%", "fx": {"spaCdMul": 0.85}},
  {"no": 99, "name": "長時間配信", "r": "R", "cat": "cannon", "desc": "💸赤スパチャの雨の効果時間+5秒", "fx": {"spaTimeAdd": 5}},
  {"no": 100, "name": "ゴールデンスパチャ", "r": "SR", "cat": "cannon", "desc": "💸赤スパチャの雨の強化量+30%、💸赤スパチャの雨の効果時間+5秒", "fx": {"spaPower": 0.3, "spaTimeAdd": 5}},
  {"no": 101, "name": "担ぎ手の鍛錬", "r": "N", "cat": "cannon", "desc": "魔王を担いでいる時の移動速度+15%", "fx": {"carrySpeedMul": 1.15}},
  {"no": 102, "name": "魔王運搬用の荷車", "r": "R", "cat": "cannon", "desc": "魔王を担いでいる時の移動速度+30%", "fx": {"carrySpeedMul": 1.3}},
  {"no": 103, "name": "凱旋の早馬", "r": "SR", "cat": "cannon", "desc": "魔王を担いでいる時の移動速度+50%", "fx": {"carrySpeedMul": 1.5}},
  {"no": 104, "name": "奇跡の連発", "r": "LR", "cat": "cannon", "desc": "⚡聖なる落雷のクールタイム-40%、☀️干ばつの祈りのクールタイム-40%、💸赤スパチャの雨のクールタイム-40%", "fx": {"boltCdMul": 0.6, "dryCdMul": 0.6, "spaCdMul": 0.6}},
  {"no": 105, "name": "王国魔導砲・極", "r": "LR", "cat": "cannon", "desc": "王国魔導砲の威力×2.0、王国魔導砲のチャージ速度+50%", "fx": {"cannonDmgMul": 2.0, "cannonChargeMul": 1.5}},
  {"no": 106, "name": "双子の英雄", "r": "SR", "cat": "legend", "desc": "出撃時に20%の確率で同じキャラがもう1体出撃", "fx": {"twinChance": 0.2}},
  {"no": 107, "name": "分身の秘術", "r": "LR", "cat": "legend", "desc": "出撃時に40%の確率で同じキャラがもう1体出撃", "fx": {"twinChance": 0.4}},
  {"no": 108, "name": "不死鳥の羽", "r": "SR", "cat": "legend", "desc": "倒されても20%の確率でその場でHP50%復活（1回）", "fx": {"reviveChance": 0.2}},
  {"no": 109, "name": "女神の再臨", "r": "LR", "cat": "legend", "desc": "倒されても40%の確率でその場でHP50%復活（1回）", "fx": {"reviveChance": 0.4}},
  {"no": 110, "name": "覚醒の儀式", "r": "LR", "cat": "legend", "desc": "全キャラが常に覚醒（第2形態）で出撃", "fx": {"allAwaken": 1}},
  {"no": 111, "name": "時の砂時計", "r": "SR", "cat": "legend", "desc": "各階層の制限時間+1分", "fx": {"timeAdd": 60}},
  {"no": 112, "name": "時を止める懐中時計", "r": "LR", "cat": "legend", "desc": "各階層の制限時間+2分", "fx": {"timeAdd": 120}},
  {"no": 113, "name": "魔王の寝坊", "r": "SR", "cat": "legend", "desc": "魔王AIが掘り広げる速さ-30%", "fx": {"aiSlowMul": 0.7}},
  {"no": 114, "name": "魔王の風邪", "r": "LR", "cat": "legend", "desc": "魔王AIが掘り広げる速さ-50%", "fx": {"aiSlowMul": 0.5}},
  {"no": 115, "name": "異常種封じの結界", "r": "SR", "cat": "legend", "desc": "魔王AIの異常種（突然変異）の発生-50%", "fx": {"variantMul": 0.5}},
  {"no": 116, "name": "全軍突撃の号令", "r": "LR", "cat": "legend", "desc": "全勇者の攻撃力+30%、全勇者の移動速度+20%", "fx": {"atk_all": 1.3, "moveMul": 1.2}},
  {"no": 117, "name": "黄金の時代", "r": "LR", "cat": "legend", "desc": "予算の自動回復速度+40%、全キャラの出撃コスト-15%", "fx": {"goldRegenMul": 1.4, "costMul": 0.85}},
  {"no": 118, "name": "王国の守護天使", "r": "LR", "cat": "legend", "desc": "全勇者の受けるダメージ-30%", "fx": {"guardMul": 0.7}},
  {"no": 119, "name": "千客万来", "r": "SR", "cat": "legend", "desc": "配信者に随伴するリスナー+2人、出撃時に10%の確率で同じキャラがもう1体出撃", "fx": {"listenerAdd": 2, "twinChance": 0.1}},
  {"no": 120, "name": "伝説の軍師", "r": "LR", "cat": "legend", "desc": "再出撃クールダウン-40%、王国魔導砲のチャージ速度+40%", "fx": {"cdMul": 0.6, "cannonChargeMul": 1.4}},
];
const KINGDOM_CATS = { econ: '経済・働きネコ', deploy: '出撃・クールダウン', job: '職業・タイプ別強化', cannon: '魔導砲・奇跡・指揮棒', legend: 'レジェンド・特殊ルール' };
const KINGDOM_CAT_ICON = { econ: '💰', deploy: '🏰', job: '⚔️', cannon: '🔱', legend: '👑' };
const KINGDOM_RARITY = { N: { name: 'ノーマル', w: 55, css: 'C' }, R: { name: 'レア', w: 28, css: 'R' }, SR: { name: 'スーパーレア', w: 13, css: 'SS' }, LR: { name: 'レジェンド', w: 4, css: 'SSS' } };

// =====================================================================
//  裏ストーリー：組み合わせコンボ（全40種）とコンボ専用弾幕コメント
//  ・name／members／cond／effect／raw は提供データを1文字も変えずに格納（raw＝提供された1行そのまま）
//  ・fx はゲーム内での効果（KINGDOM_CARD_POOL と同じ累積ルール）、need は人数条件のコンボ
// =====================================================================
const KINGDOM_COMBOS = [
  {"no": 1, "name": "黄金の兄弟", "members": ["ゴキゲン大王", "黄金ボイスの長兄"], "cond": "", "effect": "初期財務レベル ＋1", "raw": "黄金の兄弟（ゴキゲン大王 ＋ 黄金ボイスの長兄）：初期財務レベル ＋1", "fx": {"finStart": 1}},
  {"no": 2, "name": "頂上配信者同盟", "members": ["伝説の配信王・ライオネル", "疾風のドリフト剣士"], "cond": "", "effect": "随伴リスナー召喚数 ＋2", "raw": "頂上配信者同盟（伝説の配信王・ライオネル ＋ 疾風のドリフト剣士）：随伴リスナー召喚数 ＋2", "fx": {"listenerAdd": 2}},
  {"no": 3, "name": "海賊と爆弾兎", "members": ["紅の海賊女帝・スカーレット", "白兎の爆弾娘・ラビィ"], "cond": "", "effect": "全キャラ攻撃力 ＋15%", "raw": "海賊と爆弾兎（紅の海賊女帝・スカーレット ＋ 白兎の爆弾娘・ラビィ）：全キャラ攻撃力 ＋15%", "fx": {"atk_all": 1.15}},
  {"no": 4, "name": "白銀の絆", "members": ["銀鎧の重装甲団長・ブランカ", "陽炎の精霊弓使い・リーフ"], "cond": "", "effect": "全キャラ最大HP ＋18%", "raw": "白銀の絆（銀鎧の重装甲団長・ブランカ ＋ 陽炎の精霊弓使い・リーフ）：全キャラ最大HP ＋18%", "fx": {"hp_all": 1.18}},
  {"no": 5, "name": "吸血鬼と幻影師", "members": ["夜霧の吸血貴族・クロノ", "白雲の癒やし幻影師・ユメ"], "cond": "", "effect": "全キャラ移動速度 ＋15%", "raw": "吸血鬼と幻影師（夜霧の吸血貴族・クロノ ＋ 白雲の癒やし幻影師・ユメ）：全キャラ移動速度 ＋15%", "fx": {"moveMul": 1.15}},
  {"no": 6, "name": "実験と爆破", "members": ["検証魔導師ラボ", "からくり発明家"], "cond": "", "effect": "王国魔導砲チャージ速度 ＋25%", "raw": "実験と爆破（検証魔導師ラボ ＋ からくり発明家）：王国魔導砲チャージ速度 ＋25%", "fx": {"cannonChargeMul": 1.25}},
  {"no": 7, "name": "美食と料理人", "members": ["包丁使いのシェフ", "はらぺこ姫モグモ"], "cond": "", "effect": "魔物撃破時の獲得予算 ＋25%", "raw": "美食と料理人（包丁使いのシェフ ＋ はらぺこ姫モグモ）：魔物撃破時の獲得予算 ＋25%", "fx": {"killGoldMul": 1.25}},
  {"no": 8, "name": "絶叫実況コンビ", "members": ["疾風のドリフト剣士", "冷静実況の策士"], "cond": "", "effect": "再出撃クールダウン －12%", "raw": "絶叫実況コンビ（疾風のドリフト剣士 ＋ 冷静実況の策士）：再出撃クールダウン －12%", "fx": {"cdMul": 0.88}},
  {"no": 9, "name": "炎上と物申す", "members": ["真夜中の怪人", "物申すトゲトゲ男"], "cond": "", "effect": "全キャラ攻撃力 ＋20%（被ダメ＋10%）", "raw": "炎上と物申す（真夜中の怪人 ＋ 物申すトゲトゲ男）：全キャラ攻撃力 ＋20%（被ダメ＋10%）", "fx": {"atk_all": 1.2, "guardMul": 1.1}},
  {"no": 10, "name": "清楚とサイコ", "members": ["星屑の清楚聖女・ソラリス", "蒼月の斧歌姫・ステラ"], "cond": "", "effect": "大魔法の詠唱時間 －25%", "raw": "清楚とサイコ（星屑の清楚聖女・ソラリス ＋ 蒼月の斧歌姫・ステラ）：大魔法の詠唱時間 －25%", "fx": {"castTimeMul": 0.75}},
  {"no": 11, "name": "猫と犬の仲良し", "members": ["番犬のパン屋拳闘士・ブリオ", "化け猫のおにぎり幻惑師・タマモ"], "cond": "", "effect": "低コストキャラ出撃コスト －15%", "raw": "猫と犬の仲良し（番犬のパン屋拳闘士・ブリオ ＋ 化け猫のおにぎり幻惑師・タマモ）：低コストキャラ出撃コスト －15%", "fx": {"cheapCostMul": 0.85}},
  {"no": 12, "name": "鬼と天使と悪魔", "members": ["鬼灯の二刀流鬼神・カエデ", "天輪の怪力天使・セレス", "宵闇の悪魔っ娘・ネム"], "cond": "", "effect": "全キャラ攻撃力・HP ＋15%", "raw": "鬼と天使と悪魔（鬼灯の二刀流鬼神・カエデ ＋ 天輪の怪力天使・セレス ＋ 宵闇の悪魔っ娘・ネム）：全キャラ攻撃力・HP ＋15%", "fx": {"atk_all": 1.15, "hp_all": 1.15}},
  {"no": 13, "name": "巫女と太陽", "members": ["桜色のエリート巫女・ツバキ", "青空の太陽騎士・ヒナタ"], "cond": "", "effect": "火属性ダメージ ＋30%・水場減速無効", "raw": "巫女と太陽（桜色のエリート巫女・ツバキ ＋ 青空の太陽騎士・ヒナタ）：火属性ダメージ ＋30%・水場減速無効", "fx": {"fireMul": 1.3, "noWaterSlow": 1}},
  {"no": 14, "name": "頭脳派トリオ", "members": ["物知りクイズ賢者", "白衣の頭脳派化学者・フラスカ", "月影の清楚委員長・シズク"], "cond": "", "effect": "財務レベルアップ費用 －20%", "raw": "頭脳派トリオ（物知りクイズ賢者 ＋ 白衣の頭脳派化学者・フラスカ ＋ 月影の清楚委員長・シズク）：財務レベルアップ費用 －20%", "fx": {"finCostMul": 0.8}},
  {"no": 15, "name": "悪魔の笑い声", "members": ["白兎の爆弾娘・ラビィ", "紫紺の天才黒魔導師・ルナリア"], "cond": "", "effect": "魔法使い系の範囲 ＋1マス拡大", "raw": "悪魔の笑い声（白兎の爆弾娘・ラビィ ＋ 紫紺の天才黒魔導師・ルナリア）：魔法使い系の範囲 ＋1マス拡大", "fx": {"magicArea": 1}},
  {"no": 16, "name": "貴族とホスト", "members": ["満月の貴族令嬢・ロゼッタ", "不夜城のホスト剣士・ルイ"], "cond": "", "effect": "初期王国予算 ＋500G", "raw": "貴族とホスト（満月の貴族令嬢・ロゼッタ ＋ 不夜城のホスト剣士・ルイ）：初期王国予算 ＋500G", "fx": {"startGold": 500}},
  {"no": 17, "name": "刃の極み", "members": ["疾風の忠義侍・ツムギ", "虚空の鋭利剣士・カイト"], "cond": "", "effect": "会心（クリティカル）発生率 ＋20%", "raw": "刃の極み（疾風の忠義侍・ツムギ ＋ 虚空の鋭利剣士・カイト）：会心（クリティカル）発生率 ＋20%", "fx": {"crit": 0.2}},
  {"no": 18, "name": "氷と酒の宴", "members": ["氷花の氷酒豪エルフ・フロスティ", "のんびり料理人"], "cond": "", "effect": "魔水を凍結させて足場化する確率UP", "raw": "氷と酒の宴（氷花の氷酒豪エルフ・フロスティ ＋ のんびり料理人）：魔水を凍結させて足場化する確率UP", "fx": {"iceChance": 0.3}},
  {"no": 19, "name": "狙撃と掃除", "members": ["白獅子のスナイパー・レオナ", "深淵の掃除屋シャチ・オルカ"], "cond": "", "effect": "異常種（レア魔物）への特攻ダメージ ＋35%", "raw": "狙撃と掃除（白獅子のスナイパー・レオナ ＋ 深淵の掃除屋シャチ・オルカ）：異常種（レア魔物）への特攻ダメージ ＋35%", "fx": {"variantDmgMul": 1.35}},
  {"no": 20, "name": "サーカスと道化", "members": ["道化のサーカス座長・ピエロッタ", "変身メイク術師"], "cond": "", "effect": "回避率・移動速度 ＋15%", "raw": "サーカスと道化（道化のサーカス座長・ピエロッタ ＋ 変身メイク術師）：回避率・移動速度 ＋15%", "fx": {"dodge": 0.15, "moveMul": 1.15}},
  {"no": 21, "name": "新世代の覇権", "members": ["流星の風雲児", "金ピカ商人ゴルド"], "cond": "", "effect": "王国予算の自動回復速度 ＋20%", "raw": "新世代の覇権（流星の風雲児 ＋ 金ピカ商人ゴルド）：王国予算の自動回復速度 ＋20%", "fx": {"goldRegenMul": 1.2}},
  {"no": 22, "name": "東海と魚群", "members": ["港町の赤バンダナ", "鬼ごっこ団長マッスル"], "cond": "", "effect": "壁掘り速度 ＋40%", "raw": "東海と魚群（港町の赤バンダナ ＋ 鬼ごっこ団長マッスル）：壁掘り速度 ＋40%", "fx": {"digMul": 0.714}},
  {"no": 23, "name": "路上の筋トレ", "members": ["一分勝負の覇王", "鋼鉄の筋トレ魔神"], "cond": "", "effect": "前衛（戦士・格闘家）のHP ＋25%", "raw": "路上の筋トレ（一分勝負の覇王 ＋ 鋼鉄の筋トレ魔神）：前衛（戦士・格闘家）のHP ＋25%", "fx": {"hp_melee": 1.25}},
  {"no": 24, "name": "都市伝説オカルト", "members": ["怪談探検隊", "ひそひそ噂の語り部"], "cond": "", "effect": "トラップ・ミミックを事前無効化", "raw": "都市伝説オカルト（怪談探検隊 ＋ ひそひそ噂の語り部）：トラップ・ミミックを事前無効化", "fx": {"trapImmune": 1}},
  {"no": 25, "name": "激辛とリフォーム", "members": ["激辛チャレンジャー", "リフォーム職人"], "cond": "", "effect": "魔法陣の魔分吸収を妨害・破壊力UP", "raw": "激辛とリフォーム（激辛チャレンジャー ＋ リフォーム職人）：魔法陣の魔分吸収を妨害・破壊力UP", "fx": {"sumSlowMul": 0.6, "boltDmgMul": 1.3}},
  {"no": 26, "name": "旅と鉄道", "members": ["さすらいの旅人", "鉄道好きの旅人"], "cond": "", "effect": "魔王連行時の帰還移動速度 ＋30%", "raw": "旅と鉄道（さすらいの旅人 ＋ 鉄道好きの旅人）：魔王連行時の帰還移動速度 ＋30%", "fx": {"carrySpeedMul": 1.3}},
  {"no": 27, "name": "世界へ羽ばたく", "members": ["二つの言葉の外交官", "早打ちの射手"], "cond": "", "effect": "再出撃クールダウン －15%", "raw": "世界へ羽ばたく（二つの言葉の外交官 ＋ 早打ちの射手）：再出撃クールダウン －15%", "fx": {"cdMul": 0.85}},
  {"no": 28, "name": "動物大好き王国", "members": ["もふもふ獣使い", "白銀の妖狐術師・コハク", "番犬のパン屋拳闘士・ブリオ"], "cond": "", "effect": "獣・精霊召喚ユニットの性能 ＋40%", "raw": "動物大好き王国（もふもふ獣使い ＋ 白銀の妖狐術師・コハク ＋ 番犬のパン屋拳闘士・ブリオ）：獣・精霊召喚ユニットの性能 ＋40%", "fx": {"summonMul": 1.4}},
  {"no": 29, "name": "闇の暗殺集団", "members": ["白マスクの影法師", "深海のゲーマーメイド・ルリ", "深淵の掃除屋シャチ・オルカ"], "cond": "", "effect": "ステルス（最初の攻撃まで魔物に狙われない）付与", "raw": "闇の暗殺集団（白マスクの影法師 ＋ 深海のゲーマーメイド・ルリ ＋ 深淵の掃除屋シャチ・オルカ）：ステルス（最初の攻撃まで魔物に狙われない）付与", "fx": {"stealth": 1}},
  {"no": 30, "name": "底辺からの下剋上", "members": ["駆け出しの新人勇者", "伝説の配信王・ライオネル"], "cond": "", "effect": "低コストキャラの攻撃力 ＋50%", "raw": "底辺からの下剋上（駆け出しの新人勇者 ＋ 伝説の配信王・ライオネル）：低コストキャラの攻撃力 ＋50%", "fx": {"cheapAtkMul": 1.5}},
  {"no": 31, "name": "聖騎士団の誓い", "members": ["黄金ボイスの長兄", "銀鎧の重装甲団長・ブランカ", "青空の太陽騎士・ヒナタ"], "cond": "", "effect": "全味方の防御力 ＋20%", "raw": "聖騎士団の誓い（黄金ボイスの長兄 ＋ 銀鎧の重装甲団長・ブランカ ＋ 青空の太陽騎士・ヒナタ）：全味方の防御力 ＋20%", "fx": {"guardMul": 0.8}},
  {"no": 32, "name": "氷雪の支配者", "members": ["白銀の妖狐術師・コハク", "氷花の氷酒豪エルフ・フロスティ"], "cond": "", "effect": "魔導砲に「3秒間凍結効果」を付与", "raw": "氷雪の支配者（白銀の妖狐術師・コハク ＋ 氷花の氷酒豪エルフ・フロスティ）：魔導砲に「3秒間凍結効果」を付与", "fx": {"cannonFreeze": 3}},
  {"no": 33, "name": "爆発オチ担当", "members": ["検証魔導師ラボ", "からくり発明家", "白兎の爆弾娘・ラビィ", "桜色のエリート巫女・ツバキ"], "cond": "", "effect": "撃破された瞬間に自爆ダメージ発生", "raw": "爆発オチ担当（検証魔導師ラボ ＋ からくり発明家 ＋ 白兎の爆弾娘・ラビィ ＋ 桜色のエリート巫女・ツバキ）：撃破された瞬間に自爆ダメージ発生", "fx": {"deathBomb": 1}},
  {"no": 34, "name": "1000万人の壁", "members": ["ゴキゲン大王", "検証魔導師ラボ", "包丁使いのシェフ", "伝説の配信王・ライオネル"], "cond": "", "effect": "全キャラの最大HP ＋30%", "raw": "1000万人の壁（ゴキゲン大王 ＋ 検証魔導師ラボ ＋ 包丁使いのシェフ ＋ 伝説の配信王・ライオネル）：全キャラの最大HP ＋30%", "fx": {"hp_all": 1.3}},
  {"no": 35, "name": "癒やしの聖域", "members": ["星屑の清楚聖女・ソラリス", "白雲の癒やし幻影師・ユメ", "宵闇の悪魔っ娘・ネム"], "cond": "", "effect": "焚き火および蘇生の回復量 ＋50%", "raw": "癒やしの聖域（星屑の清楚聖女・ソラリス ＋ 白雲の癒やし幻影師・ユメ ＋ 宵闇の悪魔っ娘・ネム）：焚き火および蘇生の回復量 ＋50%", "fx": {"healMul": 1.5, "campMul": 1.5}},
  {"no": 36, "name": "音速の連撃隊", "members": ["口笛リズム魔術師", "早打ちの射手", "疾風のドリフト剣士"], "cond": "", "effect": "全キャラ攻撃速度 ＋20%", "raw": "音速の連撃隊（口笛リズム魔術師 ＋ 早打ちの射手 ＋ 疾風のドリフト剣士）：全キャラ攻撃速度 ＋20%", "fx": {"atkSpdMul": 1.2}},
  {"no": 37, "name": "迷宮の開拓団", "members": ["リフォーム職人", "鬼ごっこ団長マッスル", "銀鎧の重装甲団長・ブランカ"], "cond": "", "effect": "土壁の破壊スピード ＋50%", "raw": "迷宮の開拓団（リフォーム職人 ＋ 鬼ごっこ団長マッスル ＋ 銀鎧の重装甲団長・ブランカ）：土壁の破壊スピード ＋50%", "fx": {"digMul": 0.667}},
  {"no": 38, "name": "奇跡の節約術", "members": [], "cond": "神の奇跡「落雷・干ばつ・赤スパチャ」クールタイム －25%／デッキに賢者系2体以上", "effect": "奇跡連発ビルド解放", "raw": "奇跡の節約術（神の奇跡「落雷・干ばつ・赤スパチャ」クールタイム －25%／デッキに賢者系2体以上）：奇跡連発ビルド解放", "fx": {"boltCdMul": 0.75, "dryCdMul": 0.75, "spaCdMul": 0.75}, "need": {"type": "sage", "n": 2}},
  {"no": 39, "name": "狂乱の征服者", "members": [], "cond": "狂乱ユニットをデッキに2体以上編成", "effect": "全キャラ攻撃力 ＋25%", "raw": "狂乱の征服者（狂乱ユニットをデッキに2体以上編成）：全キャラ攻撃力 ＋25%", "fx": {"atk_all": 1.25}, "need": {"type": "frenzy", "n": 2}},
  {"no": 40, "name": "魔界の覇王軍団", "members": [], "cond": "狂乱ユニットをデッキに4体以上編成", "effect": "全ステータス ＋20% ＋ 初期予算 ＋1000G", "raw": "魔界の覇王軍団（狂乱ユニットをデッキに4体以上編成）：全ステータス ＋20% ＋ 初期予算 ＋1000G", "fx": {"atk_all": 1.2, "hp_all": 1.2, "moveMul": 1.2, "startGold": 1000}, "need": {"type": "frenzy", "n": 4}},
];
const COMBO_COMMENTS = ["コンボ発動きたあああ！", "この組み合わせは熱いｗｗ", "黄金の兄弟揃い踏み！", "頂上配信者同盟エグすぎ！", "海賊と爆弾兎の火力ヤバいｗ", "白銀の絆てぇてぇ…", "吸血鬼と幻影師のコンビ最高！", "爆発オチ確定メンバーで草", "1000万人の壁とか絶望だろ魔王ｗ", "底辺からの下剋上熱すぎる！", "暗殺集団ガチ構成で草", "氷雪コンボで魔水凍ってて草", "頭脳派トリオの金策うますぎ！", "鬼と天使と悪魔のバランス最強", "聖騎士団カッチカチで草", "美食コンビが魔物食い尽くしてるｗ", "路上の筋トレ軍団ゴリ押しすぎｗ", "オカルト隊のおかげで罠効かなくて草", "鉄道と旅人の帰還スピード速すぎｗｗ", "このシナジー考えた奴天才か？", "デッキ編成ガチ勢きたな", "バフ盛り盛りで魔物溶けてて草", "掛け合いもコンボも最高すぎる", "これがにゃんこ式コンボの力よ！", "お前ら仲良すぎだろｗｗ", "ファン歓喜の夢の共演！", "実況民も認める神編成", "魔王涙目のガチパで草", "予算の増え方おかしくて草", "クールダウン一瞬で量産止まらんｗ", "魔導砲の回転率バグってて草", "奇跡連発ビルド楽しすぎｗ", "狂乱ユニット混ぜるの反則だろｗ", "組み合わせ探すの面白すぎる", "全40種コンボ制覇したい！", "推しと推しを並べる幸せ", "火力インフレしてて大草原", "壁掘り一瞬で直通ルート完成ｗ", "このパーティーならB100Fいける！", "最高に熱いドリームチーム！"];

// =====================================================================
//  イベントストーリー「狂乱・降臨戦」全12ステージ・狂乱ユニット12体・イベント専用弾幕コメント
//  ・title／kind／stars／stageRaw／feature／unit／unitCost／unitRole／unitRaw は提供データを1文字も変えずに格納
// =====================================================================
const EVENT_STAGES = [
  {"no": 1, "title": "狂乱のコケ大発生！", "kind": "防衛戦", "stars": "★", "stageRaw": "狂乱のコケ大発生！【防衛戦・★】", "feature": "無限増殖する「狂乱ニジリゴケ軍団」と暴走レンジャー部隊の混成進軍。", "unit": "狂乱のコケ使い", "unitCost": 150, "unitRole": "超低コスト量産壁・毒霧散布", "unitRaw": "『狂乱のコケ使い』（コスト150 / 役割：超低コスト量産壁・毒霧散布）"},
  {"no": 2, "title": "大狂乱の甲羅要塞", "kind": "攻城戦", "stars": "★★", "stageRaw": "大狂乱の甲羅要塞【攻城戦・★★】", "feature": "ダンジョン全体が魔水で水没し、水辺に無数の「狂乱ガメ」が陣取る水棲迷宮。", "unit": "狂乱の甲羅騎士", "unitCost": 450, "unitRole": "水場高速移動・超防御タンク", "unitRaw": "『狂乱の甲羅騎士』（コスト450 / 役割：水場高速移動・超防御タンク）"},
  {"no": 3, "title": "暴走！炎上チューバー連合", "kind": "防衛戦", "stars": "★★", "stageRaw": "暴走！炎上チューバー連合【防衛戦・★★】", "feature": "真夜中の怪人＆炎上系・爆破系クリエイターが常時倍速で突撃してくるお祭りステージ。", "unit": "狂乱の炎上煽り師", "unitCost": 550, "unitRole": "高速突撃・敵魔物を挑発して防御ダウン", "unitRaw": "『狂乱の炎上煽り師』（コスト550 / 役割：高速突撃・敵魔物を挑発して防御ダウン）"},
  {"no": 4, "title": "大魔法学園の禁忌実験", "kind": "防衛戦", "stars": "★★★", "stageRaw": "大魔法学園の禁忌実験【防衛戦・★★★】", "feature": "賢者・黒魔導師・巫女軍団が次々と大魔法を同時詠唱してくる魔法弾幕ステージ。", "unit": "狂乱の大魔導師", "unitCost": 1100, "unitRole": "詠唱時間半減の広範囲メテオ使い", "unitRaw": "『狂乱の大魔導師』（コスト1100 / 役割：詠唱時間半減の広範囲メテオ使い）"},
  {"no": 5, "title": "深淵の暗殺メイド隊", "kind": "防衛戦", "stars": "★★★", "stageRaw": "深淵の暗殺メイド隊【防衛戦・★★★】", "feature": "深海のゲーマーメイド・ルリ＆掃除屋＆白仮面が超高速ステルスで魔王部屋へ直行するステージ。", "unit": "狂乱の暗殺メイド", "unitCost": 850, "unitRole": "超高速連撃・罠完全無効", "unitRaw": "『狂乱の暗殺メイド』（コスト850 / 役割：超高速連撃・罠完全無効）"},
  {"no": 6, "title": "狂乱の黄金ドラゴン巣窟", "kind": "攻城戦", "stars": "★★★★", "stageRaw": "狂乱の黄金ドラゴン巣窟【攻城戦・★★★★】", "feature": "養分ダムから誕生した「狂乱カオスドラゴン」3体が炎のブレスで通路を焼き尽くす深層迷宮。", "unit": "狂乱の竜騎士団長", "unitCost": 1600, "unitRole": "ドラゴン・異常種への超特攻＆炎耐性", "unitRaw": "『狂乱の竜騎士団長』（コスト1600 / 役割：ドラゴン・異常種への超特攻＆炎耐性）"},
  {"no": 7, "title": "海賊と爆弾兎の無限砲撃", "kind": "防衛戦", "stars": "★★★★", "stageRaw": "海賊と爆弾兎の無限砲撃【防衛戦・★★★★】", "feature": "紅の海賊女帝＆白兎の爆弾娘が無限に爆弾と砲撃を撃ち込みながら進軍してくるステージ。", "unit": "狂乱の爆撃海賊", "unitCost": 1450, "unitRole": "通路ごと敵を吹き飛ばす範囲爆破攻撃", "unitRaw": "『狂乱の爆撃海賊』（コスト1450 / 役割：通路ごと敵を吹き飛ばす範囲爆破攻撃）"},
  {"no": 8, "title": "吸血貴族と聖女の狂宴", "kind": "防衛戦", "stars": "★★★★", "stageRaw": "吸血貴族と聖女の狂宴【防衛戦・★★★★】", "feature": "夜霧の吸血貴族・クロノが不死身の回復力で暴れ、後ろから清楚聖女が蘇生を連発する難関。", "unit": "狂乱の吸血王", "unitCost": 1800, "unitRole": "攻撃するたびHP吸収回復・夜間無双", "unitRaw": "『狂乱の吸血王』（コスト1800 / 役割：攻撃するたびHP吸収回復・夜間無双）"},
  {"no": 9, "title": "大狂乱のグレーターデーモン降臨", "kind": "攻城戦", "stars": "★★★★★", "stageRaw": "大狂乱のグレーターデーモン降臨【攻城戦・★★★★★】", "feature": "魔分999の魔法陣が5つ並び、大悪魔軍団が絶え間なく召喚される悪夢のダンジョン。", "unit": "狂乱の契約悪魔", "unitCost": 2200, "unitRole": "味方の魔物系・悪魔系を召喚して戦う召喚士", "unitRaw": "『狂乱の契約悪魔』（コスト2200 / 役割：味方の魔物系・悪魔系を召喚して戦う召喚士）"},
  {"no": 10, "title": "奇跡の1000万人オールスターズ", "kind": "防衛戦", "stars": "★★★★★", "stageRaw": "奇跡の1000万人オールスターズ【防衛戦・★★★★★】", "feature": "ゴキゲン大王・ハジメ・シェフ・海賊女帝・歌姫が一斉に押し寄せる豪華絢爛総力戦。", "unit": "狂乱のミリオン覇王", "unitCost": 2600, "unitRole": "大量の精鋭リスナーを召喚＆全体バフ", "unitRaw": "『狂乱のミリオン覇王』（コスト2600 / 役割：大量の精鋭リスナーを召喚＆全体バフ）"},
  {"no": 11, "title": "裏・魔王城の鏡合わせ", "kind": "攻城戦", "stars": "★★★★★", "stageRaw": "裏・魔王城の鏡合わせ【攻城戦・★★★★★】", "feature": "自分と全く同じ10体デッキの「狂乱ミラー軍団」がダンジョン最深部で待ち受ける鏡像決戦。", "unit": "狂乱の鏡像勇者", "unitCost": 2000, "unitRole": "敵のステータスをコピーして戦う万能型", "unitRaw": "『狂乱の鏡像勇者』（コスト2000 / 役割：敵のステータスをコピーして戦う万能型）"},
  {"no": 12, "title": "最終降臨・覚醒配信王ライオネル", "kind": "防衛戦", "stars": "★★★★★（極）", "stageRaw": "最終降臨・覚醒配信王ライオネル【防衛戦・★★★★★（極）】", "feature": "最初から同接10万オーラを纏った「覚醒・伝説の配信王ライオネル」と実況民3,000人が総攻撃を仕掛けてくる最高難度ステージ。", "unit": "狂乱の配信神ライオネル", "unitCost": 3500, "unitRole": "全キャラ中最高峰のステータス＋無限実況民召喚＋広範囲咆哮", "unitRaw": "『狂乱の配信神ライオネル』（コスト3500 / 役割：全キャラ中最高峰のステータス＋無限実況民召喚＋広範囲咆哮）"},
];
const EVENT_COMMENTS = ["狂乱ステージきたあああ！", "難易度バグってて草", "これは無理ゲーだろｗｗ", "狂乱のオーラやばすぎ！", "初見殺しすぎて大草原", "これクリアしたら仲間になるの熱すぎる！", "狂乱ユニット強すぎワロタ", "コケの量おかしいだろｗｗ", "水没しすぎて息できんｗ", "大魔法の同時詠唱エグすぎ！", "メイド速すぎて見えんｗ", "ドラゴン3体は反則だろ！", "爆弾の雨でダンジョン消滅してて草", "吸血鬼全然死ななくて草", "魔法陣5個とか地獄絵図ｗｗ", "1000万人オールスターズ豪華すぎ！", "ミラー戦とか胸熱すぎる展開！", "覚醒ライオネルオーラやばあああ！", "最強！最強！降臨神きたー！", "ツルハシの限界に挑戦する回", "神プレイすぎて震える", "ここで勝ったら真のマスターだぞ！", "実況民も息を呑む死闘", "狂乱ライオネル味方にしたら無敵やんｗ", "全12ステージ制覇目指すぞ！", "なんだこの絶望感最高すぎるｗ", "魔水と落石フル活用しろ！", "コンボ組んで挑まないと無理だこれ", "あと少し！耐えろ魔王！！", "伝説の瞬間を目撃した！", "888888888888", "鳥肌止まらんｗｗｗ", "これぞエンドコンテンツ！", "狂乱ユニット4体コンボ最強すぎ！", "実況弾幕で画面が見えないｗ", "奇跡の防衛成功きたあああ！", "感動のあまりスパチャ投げた", "お前がナンバーワンだ！", "難易度★5極は伊達じゃないｗ", "心臓バクバクするわこんなん", "リトライ何回目だよｗｗ", "諦めない心が勝利を呼ぶ！", "狂乱シリーズ全部かっこいい！", "黒オーラ纏ってて厨二心くすぐるｗ", "最強の矛と最強の盾の激突", "歴史に残る神バトル！", "もう指が限界ですｗｗ", "クリア報告おめでとう！！", "次はどの狂乱行く？", "最高のゲーム体験ありがとう！"];
// ----- 狂乱ユニット（イベントのクリア報酬・裏ストーリーのデッキで使える）：f1〜f12 -----
//  能力の数値はゲーム内の実装（役割の文章は提供データそのまま）
const FRENZY_DEF = {
  1:  { arch: 'warrior',  hp: 260,  atk: 6,  moveK: 1,    poison: true },                           // 超低コスト量産壁・毒霧散布
  2:  { arch: 'knight',   hp: 900,  atk: 14, moveK: 1,    noWaterSlow: true, waterFast: true, guardSelf: 0.5 },   // 水場高速移動・超防御タンク
  3:  { arch: 'fighter',  hp: 520,  atk: 22, moveK: 0.6,  taunt: true },                            // 高速突撃・挑発して防御ダウン
  4:  { arch: 'archmage', hp: 420,  atk: 40, moveK: 1,    castHalf: true, areaAdd: 2 },             // 詠唱時間半減の広範囲メテオ
  5:  { arch: 'thief',    hp: 420,  atk: 30, moveK: 0.55, atkSpd: 2, trapImmune: true },            // 超高速連撃・罠完全無効
  6:  { arch: 'paladin',  hp: 1200, atk: 38, moveK: 1,    dragonSlayer: 2.5, guardSelf: 0.7 },      // ドラゴン・異常種への超特攻＆炎耐性
  7:  { arch: 'hunter',   hp: 700,  atk: 34, moveK: 1,    areaAdd: 2, wallBlast: true },            // 範囲爆破（周りの魔物を巻き込む。地形は壊さない）
  8:  { arch: 'fighter',  hp: 1300, atk: 44, moveK: 0.9,  lifesteal: 0.35 },                        // 攻撃するたびHP吸収回復・夜間無双
  9:  { arch: 'sage',     hp: 900,  atk: 30, moveK: 1,    summonImp: true },                        // 魔物系・悪魔系を召喚して戦う召喚士
  10: { arch: 'hero',     hp: 1800, atk: 50, moveK: 1,    listeners: 8, buffAura: true },           // 大量の精鋭リスナー＆全体バフ
  11: { arch: 'hero',     hp: 1000, atk: 36, moveK: 1,    mirror: true },                           // 敵のステータスをコピーして戦う万能型
  12: { arch: 'hero',     hp: 5000, atk: 90, moveK: 0.85, listeners: 10, summonListeners: true, roar: true, aura: true },   // 最高峰ステータス＋無限実況民召喚＋広範囲咆哮
};
const frenzyId = no => 'f' + no;
for (const e of EVENT_STAGES) {
  const D = FRENZY_DEF[e.no], base = HERO_TYPES[D.arch];
  HERO_TYPES[frenzyId(e.no)] = { ...base, name: e.unit, sname: e.unit, frenzy: e.no, frenzyCost: e.unitCost, arch: D.arch, tier: 7, boss: false,
    hp: D.hp, atk: D.atk, pts: Math.round(e.unitCost / 20), moveInt: base.moveInt * D.moveK, atkInt: base.atkInt / (D.atkSpd || 1), fz: D };
  RANK_TITLES[frenzyId(e.no)] = [e.unit, `覚醒・${e.unit}`, `極・${e.unit}`];
  DEX.splice(DEX.findIndex(x => x.kind === 'trap'), 0, { id: frenzyId(e.no), kind: 'hero', text: e.unitRole,
    ai: `狂乱ユニット（コスト${e.unitCost}）。イベント「${e.title}」の初回クリアでスカウト`, hint: `イベントストーリー「${e.title}」をクリアすると裏ストーリーで使える` });
}
// 契約悪魔が呼び出す小悪魔（味方ユニット）
HERO_TYPES.imp = { ...HERO_TYPES.warrior, name: '小悪魔', hp: 120, atk: 12, pts: 0, listener: true };
RANK_TITLES.imp = ['小悪魔', '小悪魔', '小悪魔'];

// =====================================================================
//  裏ストーリー専用イベント（狂乱・大狂乱・破壊神モード）全9ステージ＆クリア特典キャラ9体
//  ※ステージ名・敵特徴・特典キャラ名・コスト・役割は提供データそのまま（省略なし）
// =====================================================================
const URA_EVENT_SERIES = [
  { id: 'kyoran', name: '狂乱シリーズ', icon: '🔥' },
  { id: 'daikyoran', name: '大狂乱シリーズ', icon: '💥' },
  { id: 'hakai', name: '破壊神モード', icon: '⛏️' },
];
const URA_EVENTS = [
  { no: 1, series: 'kyoran', title: '【狂乱】無限増殖の緑地獄',
    feature: '開始時からダンジョン全体が養分MAXで覆われ、超高速繁殖する「狂乱コケ＆狂乱ムシ」の波が途切れないステージ。',
    unit: '狂乱の生態学者・ダウィン', cost: 420, role: '毒・胞子無効＋魔物への特攻ダメージ＋40%' },
  { no: 2, series: 'kyoran', title: '【狂乱】深海の水没迷宮',
    feature: 'ダンジョン全体が水圧MAXの魔水で満たされ、水場高速移動の「狂乱カメ＆水棲軍団」が待ち受ける水没ステージ。',
    unit: '狂乱の深海提督・ネプチューン', cost: 780, role: '水場減速完全無効＋周囲の味方にも水場歩行バフ付与' },
  { no: 3, series: 'kyoran', title: '【狂乱】絶え間なき悪魔召喚陣',
    feature: '魔分999の魔法陣が3つ配置され、定期的に「狂乱グレーターデーモン」が湧き出す総力戦。',
    unit: '狂乱の退魔聖騎士・ミカエル', cost: 1150, role: '悪魔・デーモン系への2.5倍特攻＋広範囲聖なる直線波動' },
  { no: 4, series: 'daikyoran', title: '【大狂乱】歴戦ドラゴンの巣窟',
    feature: '捕食を重ねた「歴戦・大狂乱カオスドラゴン」4体が通路に陣取り、長い直線炎ブレスを放つ難関。',
    unit: '大狂乱の竜王スレイヤー・ジーク', cost: 1350, role: 'ドラゴン系一撃大ダメージ＋炎ダメージ80%軽減' },
  { no: 5, series: 'daikyoran', title: '【大狂乱】突然変異のカーニバル',
    feature: '登場する魔物すべてが「異常個体（変異種）」で構成され、魔王の3段階防衛フェーズが超高速で発動するステージ。',
    unit: '大狂乱の変異ハンター・クロノス', cost: 1480, role: '異常個体への超特攻＋攻撃時に確率で敵を2秒間時間停止' },
  { no: 6, series: 'daikyoran', title: '【大狂乱】鉄壁の養分ダム要塞',
    feature: '複雑なクランク迷路と養分ダムが張り巡らされ、残り5分で最強クラスの異常種が一斉孵化して襲いかかる頭脳戦ステージ。',
    unit: '大狂乱の迷宮攻略王・テセウス', cost: 1200, role: '移動速度超高速＋魔王捕獲後の帰還速度2倍' },
  { no: 7, series: 'hakai', title: '【破壊神】神のツルハシの洗礼',
    feature: '敵の「破壊神AI」が介入してくる特別戦。進軍中に上空から落石（ダメージ＋ノックバック）や魔水決壊トラップをピンポイントで仕掛けてくる。',
    unit: '破壊神殺しの反逆勇者・カイン', cost: 1850, role: '落石・トラップ完全無効＋全ステータス超高水準の万能エース' },
  { no: 8, series: 'hakai', title: '【破壊神】大配信者vs魔界オールスター',
    feature: '敵側に「狂乱配信王ライオネル（魔界闇落ちVer）」と異常種ドラゴン・デーモンが手を組んで立ちはだかる夢のドリームマッチ。',
    unit: '覚醒・銀河配信神ライオネル（光）', cost: 2400, role: '精鋭リスナー5体同時召喚＋味方全体の攻撃速度・財務回復を常時ブースト' },
  { no: 9, series: 'hakai', title: '【破壊神】終焉の真・魔王城（極限）',
    feature: 'すべての防衛フェーズ・異常種・大魔法・破壊神の妨害が襲いかかる裏ストーリー最高峰の最終試練。',
    unit: '真・創世の破壊神（アバター）', cost: 2800, role: '通路を貫通する極太直線レーザー攻撃＋一定時間ごとに全味方を完全蘇生・全回復' },
];
// 裏イベント専用弾幕コメント（提供された全20種そのまま）
const URA_EVENT_COMMENTS = ['裏イベントきたあああ！', '狂乱ステージの敵エグすぎて草', '特典キャラ性能バグっててワロタ', '破壊神AIがツルハシで妨害してくるの草', '落石うざすぎて大草原', '水没迷宮とかネプチューン必須やん', '闇落ちライオネル強すぎだろｗｗ', '光ライオネル味方にしたら無敵すぎる！', '破壊神アバター手に入れた奴おる？', '大狂乱ドラゴン4体とか絶望で草', '制限時間10分ギリギリの死闘！', '帰還速度2倍のテセウス神すぎる', 'ミカエルの悪魔特攻気持ちよすぎｗ', 'これクリアしたら真の勇者だわ', 'コメント欄も阿鼻叫喚で草', '奇跡の魔王連行成功きたあああ！', '888888888888', '鳥肌止まらん神バトル！', '特典キャラ全部並べてデッキ組みたい！', '破壊神モード制覇おめでとう！！'];
// 特典キャラの能力（ゲーム内の実装値。役割の文章は上の提供データそのまま）
const URA_EV_DEF = {
  1: { arch: 'sage',    hp: 700,  atk: 30, moveK: 1,    dmgAll: 1.4, statusImmune: ['sleep', 'slow', 'curse'], sporeBlock: 2 },
  2: { arch: 'knight',  hp: 1400, atk: 30, moveK: 1,    noWaterSlow: true, waterFast: true, waterAura: 3 },
  3: { arch: 'paladin', hp: 1600, atk: 42, moveK: 1,    demonSlayer: 2.5, holyWave: 8 },
  4: { arch: 'paladin', hp: 1900, atk: 55, moveK: 1,    dragonSlayer: 4, fireRes: 0.2, statusImmune: ['burn'] },
  5: { arch: 'hunter',  hp: 1500, atk: 48, moveK: 0.9,  variantSlayer: 3, timeStop: 0.2 },
  6: { arch: 'thief',   hp: 1300, atk: 40, moveK: 0.45, carryFast: 2, trapImmune: true },
  7: { arch: 'hero',    hp: 3200, atk: 75, moveK: 0.85, trapImmune: true, rockImmune: true, statusImmune: ['sleep', 'slow', 'curse', 'burn'] },
  8: { arch: 'hero',    hp: 4200, atk: 80, moveK: 1,    listeners: 5, allySpd: 1.25, goldBoost: 1.3, aura: true },
  9: { arch: 'archmage', hp: 5000, atk: 95, moveK: 1,   laser: 6, rebirth: 30, aura: true },
};
const uraEvId = no => 'u' + no;
for (const e of URA_EVENTS) {
  const D = URA_EV_DEF[e.no], base = HERO_TYPES[D.arch];
  HERO_TYPES[uraEvId(e.no)] = { ...base, name: e.unit, sname: e.unit, uraEv: e.no, frenzyCost: e.cost, arch: D.arch, tier: 8, boss: false,
    hp: D.hp, atk: D.atk, pts: Math.round(e.cost / 20), moveInt: base.moveInt * D.moveK, atkInt: base.atkInt, fz: D };
  RANK_TITLES[uraEvId(e.no)] = [e.unit, `覚醒・${e.unit}`, `極・${e.unit}`];
  DEX.splice(DEX.findIndex(x => x.kind === 'trap'), 0, { id: uraEvId(e.no), kind: 'hero', text: e.role,
    ai: `裏イベント特典キャラ（コスト${e.cost}G）。「${e.title}」の初回クリアで獲得`, hint: `裏ストーリーのイベント「${e.title}」をクリアすると使える` });
}

// =====================================================================
//  新モンスター（魔分系：リリス・エレメンタル／水棲系：オオサンショウウオ・アンコウ・ヒドラ・クラウド）
//  特殊変異（怪異種・凶禍種・堕天種・退化種）／禁断合体（神話・災厄級）／勇者の新ジョブ5種
// =====================================================================
// ----- 亜種（系統の進化ツリーとは別に、条件を満たした土から生まれる） -----
//  ステータスは同じ系統・同じLvの進化ツリーの種をもとに倍率をかける
(function addSideSpecies() {
  const at = (g, lv) => MONSTERS[EVO[g].tree[lv - 1]];
  const make = (id, g, lv, hpK, atkK, extra) => {
    const b = at(g, lv);
    MONSTERS[id] = { ...b, hp: Math.round(b.hp * hpK), atk: Math.round(b.atk * atkK * 10) / 10, lvl: lv, group: g, side: true, big: lv >= 4, ...extra };
    delete MONSTERS[id].skill;
  };
  // リリス：高レベル帯（Lv6）の魔分系。魅了（同士討ち）・足止め・魔分を効率よく吸収
  make('lilith', 'mana', 6, 0.85, 1.0, { name: 'リリス', range: 3, manaEater: true, manaDrop: 4, charm: 0.25, bind: 0.2, manaGain: 2, cap: 40 });
  // エレメンタル：魔分が極限まで凝縮した精霊型（Lv8）。周囲の魔物を強化するオーラ＋広範囲の属性魔法
  make('elemental', 'mana', 8, 0.8, 1.15, { name: 'エレメンタル', range: 3, areaAtk: true, manaEater: true, manaDrop: 5, aura: 2, cap: 30 });
  // オオサンショウウオ：両生類・再生型（Lv3）。高HP＋自己再生、水場から這い出して壁役
  make('oosansho', 'aqua', 3, 2.0, 0.6, { name: 'オオサンショウウオ', amphib: true, regen: 0.03, moveLand: 0.9, aura: 0, def: 0.85 });
  // アンコウ：待ち伏せ・捕食型（Lv5）。提灯で勇者をおびき寄せ、クリティカル＋鈍足
  make('ankou', 'aqua', 5, 1.1, 1.2, { name: 'アンコウ', lure: 3, crit: 0.3, critMul: 2.5, slowHit: true, aura: 0 });
  // ヒドラ：多頭・連続攻撃型（Lv7）。周囲の勇者すべてに2連続の噛みつき＋毒（やけど）
  make('hydra', 'aqua', 7, 1.2, 1.1, { name: 'ヒドラ', areaAtk: true, multiBite: 2, poison: true, range: 1, aura: 0 });
  // クラウド：水棲系の特殊高レベル枠（Lv9）。水蒸気から生まれて浮遊し、近接攻撃を受けにくく、雷撃で広範囲攻撃
  make('cloud', 'aqua', 9, 0.9, 1.0, { name: 'クラウド', fly: true, aquatic: false, moveInt: 0.45, range: 3, areaAtk: true, thunder: true, aura: 0, breeds: false, aqHunter: false, hungerDecay: 0.3 });
})();
// 誕生のしかた（掘った土・水蒸気から）
const SIDE_SPAWN = {
  lilith:    { need: ['mana', 5], text: '魔分系Lv6以上で魔分Lv2〜3の土を掘る（25%）' },
  elemental: { need: ['mana', 7], text: '魔分系Lv8以上で魔分Lv3（濃縮）の土を掘る（30%）' },
  oosansho:  { need: ['aqua', 2], text: '水棲系Lv3以上で水気を含んだ土を掘る（20%）' },
  ankou:     { need: ['aqua', 4], text: '水棲系Lv5以上で水気＋魔分の土を掘る（20%）' },
  hydra:     { need: ['aqua', 6], text: '水棲系Lv7以上で水気を含んだ土を掘る（15%）' },
  cloud:     { need: ['aqua', 8], text: '水棲系Lv9以上の時、魔水の蒸発で生まれた水蒸気が昇華して誕生' },
};
const SIDE_SKILL = {
  lilith: '射程3の魔力の矢。25%で魅了（同士討ちさせる混乱）、20%で1秒の足止め。攻撃するたび魔分を吸って満腹度が回復',
  elemental: '射程3の範囲魔法。周囲2マスの味方の攻撃力アップのオーラ',
  oosansho: 'HPが高く、毎秒3%再生。陸に上がっても干からびない（壁役）',
  ankou: '4秒ごとに3マス以内の勇者を1マスおびき寄せる。30%でクリティカル（2.5倍）、当てた勇者は鈍足',
  hydra: '隣の勇者すべてに噛みつき、さらにもう1回噛む連続攻撃。毒で体を焼く（やけど）',
  cloud: '浮遊：近接攻撃を50%かわし、水の上も平気。射程3の雷撃で範囲攻撃',
  manamoss: '養分の代わりに魔分を運ぶ', mizugoke: '水に養分を溶かす', tadpole: 'ミズゴケを食べて増える', element: '射程3の範囲魔法',
};
const SIDE_DEX_TEXT = {
  lilith: '夜の魔女が魔分を吸って成熟した姿。目が合った勇者は魅了されて仲間に斬りかかり、足元を魔力の鎖で縛られる。吸い上げた魔分をため込むのが上手い。',
  elemental: '魔分が極限まで凝縮して意思を持った精霊。そばにいる魔物は力がみなぎり、本人は3マス先に属性魔法を雨のように降らせる。',
  oosansho: '魔水から這い出してきた巨大な両生類。ちぎれた手足もすぐに生えてくる再生力で、通路をふさぐ壁役になる。陸でも干からびない。',
  ankou: '頭の提灯でふらふらと勇者をおびき寄せ、近づいた獲物を大きな口で一撃。噛まれた勇者は足がすくんで遅くなる。',
  hydra: 'いくつもの首を持つ海蛇。周りの勇者すべてに次々と噛みつき、毒で体を焼く。首の数を数えた勇者はまだいない。',
  cloud: '魔水の蒸気が昇華して生まれた雷雲。ふわふわ浮かんでいるので剣が届きにくく、3マス先まで雷を落とす。地上の争いには興味がなさそう。',
};
for (const id in SIDE_SPAWN) {
  const i = DEX.findIndex(d => d.id === id);
  const e = { id, kind: 'monster', cond: SIDE_SPAWN[id].text, text: SIDE_DEX_TEXT[id] };
  if (i >= 0) DEX[i] = { ...DEX[i], cond: e.cond, text: e.text };
  else DEX.splice(DEX.findIndex(d => d.kind === 'trap'), 0, e);
}
const elementDex = DEX.find(d => d.id === 'element'); if (elementDex) elementDex.cond = '魔分Lv2の土を掘る（ときどき）';

// ----- 特殊変異：怪異種・凶禍種・堕天種・退化種 -----
//  ・怪異／凶禍／堕天：それ以上は進化しない終着点（各Lvの種ごとに3つの派生）
//  ・退化：変異種が進化する時、ごくまれに1段階下がって生まれる（進化すると通常種に戻る）
//  ・ツルハシでつついて進化させた個体は、必ず通常種
const SPECIAL = {
  kaii:  { name: '怪異種', tag: '怪', col: '#b040ff', hp: 0.85, atk: 1.1, spd: 1.3, terminal: true, rate: 0.005,   /* 10分の1に */
           text: 'トリッキーな異常特化。状態異常の付与・スキル発動率が大幅アップ', cond: '周囲に魔物が密集、または3系統以上が混在するカオスな生態系で誕生・進化' },
  kyoka: { name: '凶禍種', tag: '凶', col: '#ff2030', hp: 1.2, atk: 1.8, spd: 1.1, terminal: true, rate: 0.004,   /* 10分の1に */
           text: '超攻撃・暴走特化。攻撃が周りの勇者すべてに当たり、防御を貫通する', cond: '「赤い月の夜（魔界の嵐）」や、勇者との戦闘が激しく魔分に偏った土で誕生・進化' },
  daten: { name: '堕天種', tag: '堕', col: '#ffd040', hp: 2.0, atk: 1.5, spd: 0.8, terminal: true, rate: 0.003,   /* 10分の1に */
           text: 'ボス級のオーラ特化。周囲2マスの味方の攻撃+25%、近くの勇者に呪い', cond: '最高濃度（900以上）の養分・魔分の土から誕生、または日照り・恵みの雨の日にまれに降臨' },
  taika: { name: '退化種', tag: '退', col: '#80e8ff', hp: 0.6, atk: 0.6, spd: 1.5, terminal: false, rate: 0,
           text: 'レアな資源特化。繁殖力2倍、倒れると養分・魔分を2倍まき散らす', cond: '変異種が次の段階へ進む時、ごくまれに1段階下がって生まれる（空腹・環境悪化で起きやすい）' },
};
const SPECIAL_KEYS = Object.keys(SPECIAL);
const isTerminal = m => !!(m && m.variant && SPECIAL[m.variant] && SPECIAL[m.variant].terminal);

// ----- 禁断合体（特殊種どうしが隣り合い、周りの土が濃い時に発生） -----
(function addFusionBeasts() {
  const top = g => MONSTERS[EVO[g].tree[9]];
  const make = (id, g, base, hpK, atkK, extra) => { MONSTERS[id] = { ...base, hp: Math.round(base.hp * hpK), atk: Math.round(base.atk * atkK), lvl: 10, group: g, side: true, forbidden: true, big: true, breeds: false, hungerDecay: 0, life: 0, ...extra }; delete MONSTERS[id].skill; };
  make('apocalypse2', 'mana', top('mana'), 3.0, 2.0, { name: '終焉の魔王・アポカリプス', range: 2, areaAtk: true, doomAura: 3 });
  make('chimera', 'lizard', top('lizard'), 1.8, 1.4, { name: '混沌のキメラ', chaos: 6, carn: false });
  make('worldelemental', 'mana', MONSTERS.elemental, 3.0, 1.8, { name: '大精霊王ワールド・エレメンタル', range: 3, areaAtk: true, aura: 3, manaKeep: true });
  make('genshislime', 'moss', MONSTERS[EVO.moss.tree[0]], 12, 3, { name: '始原のスライム', split: true, gen: true, mossLike: true, life: 0 });
  make('tensaileviathan', 'aqua', top('aqua'), 2.6, 1.6, { name: '天災・リヴァイアサン', storm: true, aquatic: true, range: 2, areaAtk: true });
})();
const FUSION_RECIPES = [
  { id: 'kokuryuou', a: m => m.variant === 'kaii', b: m => MONSTERS[m.kind].group === 'dragon', text: '怪異種 × ドラゴン系', fx: '4秒ごとに左右の通路を8マスずつ焼き払い、勇者をやけど状態にする（上下には攻撃しない）' },
  { id: 'boneemperor', a: m => m.variant === 'daten', b: m => MONSTERS[m.kind].group === 'skel', text: '堕天種 × スケルトン系', fx: '6秒ごとにとなりへスケルトンを1体呼び出す（スケルトン系の上限まで）' },
  { id: 'gaia', a: m => m.variant === 'taika', b: m => MONSTERS[m.kind].group === 'turtle', text: '退化種 × 水棲ガメ系', fx: 'その場から一歩も動かず、勇者はガイアのいるマスを通り抜けられない（道をふさぐ山になる）。勇者は叩いて倒せば通れる' },
  { id: 'nightqueen', a: m => m.variant === 'kyoka', b: m => MONSTERS[m.kind].group === 'lilith', text: '凶禍種 × リリス系', fx: '与えたダメージの半分を、自分と周り2マスの味方のHPに変える' },
  { id: 'mushikou', a: m => m.variant === 'kaii', b: m => MONSTERS[m.kind].group === 'bug', text: '怪異種 × ムシ系', fx: '攻撃が周り1マスの範囲攻撃になり、攻撃するたびに満腹になってHPも回復する' },
  { id: 'tensaileviathan', a: m => m.variant === 'kyoka' && (MONSTERS[m.kind].group === 'aqua' || m.kind === 'cloud'), b: m => m.variant === 'daten', text: '凶禍種（水棲系／クラウド）× 堕天種', fx: 'ダンジョン全体に豪雨と落雷を起こし、水棲系の繁殖を爆発的に高める' },
  { id: 'worldelemental', a: m => m.variant === 'daten' && MONSTERS[m.kind].group === 'mana', b: m => m.kind === 'elemental' || m.kind === 'element', text: '堕天種（魔分系）× エレメンタル系', fx: '周りの魔分濃度を常に最大級に保ち、味方の全魔物の攻撃+30%（永続）' },
  { id: 'apocalypse2', a: m => m.variant === 'kyoka', b: m => m.variant === 'daten', text: '凶禍種 × 堕天種', fx: '圧倒的なHP。3秒ごとに周囲3マスの勇者すべてに大ダメージのオーラ' },
  { id: 'chimera', a: m => m.variant === 'kaii', b: m => m.variant === 'kaii', text: '怪異種 × 怪異種', fx: '予測不能なランダムスキルを連発し、近くの勇者全員に複数の状態異常をばらまく' },
  { id: 'genshislime', a: m => m.variant === 'taika', b: m => m.variant === 'taika', text: '退化種 × 退化種', fx: '倒されても分裂し続け、周りの土に養分と魔分を生み出し続ける生態系の核' },
];
const FUSION_NEED_PTS = 800;                   // 周り2マスの土の養分・魔分の最大値がこれ以上で合体が起きる
const FUSION_CHANCE = 0.01;   /* 半分に（0.02→0.01） */                    // 2秒ごとの判定で合体する確率
const FUSION_DEX_TEXT = {
  apocalypse2: '凶禍と堕天、二つの禁忌が溶け合って生まれた終焉の化身。立っているだけで周りの勇者を焼き尽くす。魔王ですら目を合わせない。',
  chimera: '怪異種どうしが混ざり合った混沌の獣。次に何をするのか本人にもわからない。勇者の状態異常の数を数えるのが趣味。',
  worldelemental: '堕天した魔分の王と精霊がひとつになった大精霊王。そこにいるだけでダンジョンの魔分が満ちあふれ、すべての魔物がみなぎる。',
  genshislime: '退化を重ねた果てに生命の始まりへ還ったスライム。倒しても倒しても分かれて増え、その足跡から養分と魔分がわき出す。',
  kokuryuou: '怪異に呑まれた竜の王。横にしか火を吐かないのは、首が固くて上下を向けないかららしい。本人はそれを「美学」と呼んでいる。',
  boneemperor: '天から堕ちた光が骨に宿った皇帝。家臣はみんな骨なので、会議のたびにカタカタうるさい。',
  gaia: '退化を重ねて大地そのものになった巨大ガメ。一歩も動かないのは、動くと地形が変わってしまうから。勇者からは「通行止め」と呼ばれている。',
  nightqueen: '凶禍の夜をまとったリリスの女帝。勇者の生気を吸って仲間に分け与える。肌のツヤの秘訣は聞かないほうがいい。',
  mushikou: '怪異に目覚めたガジガジムシの皇帝。食べても食べてもお腹がすくが、食べるたびに元気になるので本人は幸せそう。',
  tensaileviathan: '凶禍の雷雲と堕天の海が交わって生まれた天災。現れるとダンジョンに豪雨と落雷が降りそそぎ、水棲系が爆発的に増える。',
};
for (const r of FUSION_RECIPES) DEX.splice(DEX.findIndex(d => d.kind === 'trap'), 0, { id: r.id, kind: 'monster', forbidden: true, cond: `禁断合体：${r.text}（隣り合い、周りの土の濃度${FUSION_NEED_PTS}以上で発生）`, text: FUSION_DEX_TEXT[r.id] });

// ----- 勇者の新ジョブ5種（対特殊種・新魔物カウンター） -----
Object.assign(HERO_TYPES, {
  exorcist:   { name: 'エクソシスト',     color: '#e8e8ff', hp: 90,  atk: 22, atkInt: 1.3, moveInt: 0.6,  hand: 'right', role: 'mage',   pts: 18, range: 3, area: 1, job: 'exorcist', tier: 3 },
  tamer:      { name: 'モンスターテイマー', color: '#a0c040', hp: 120, atk: 12, atkInt: 0.9, moveInt: 0.5,  hand: 'left',  role: 'ranged', pts: 16, range: 2, area: 0, job: 'tamer', tier: 3 },
  alchemist:  { name: 'アルケミスト',     color: '#40a0a0', hp: 80,  atk: 10, atkInt: 1.2, moveInt: 0.55, hand: 'left',  role: 'mage',   pts: 16, range: 2, area: 1, job: 'alchemist', tier: 3 },
  dragoon:    { name: 'ドラグーン',       color: '#3050c0', hp: 170, atk: 20, atkInt: 0.8, moveInt: 0.42, hand: 'right', role: 'melee',  pts: 18, job: 'dragoon', tier: 3 },
  inquisitor: { name: '異端審問官',       color: '#602030', hp: 260, atk: 14, atkInt: 0.8, moveInt: 0.5,  hand: 'left',  role: 'melee',  pts: 20, def: 0.75, job: 'inquisitor', tier: 3 },
});
const NEW_JOBS = ['exorcist', 'tamer', 'alchemist', 'dragoon', 'inquisitor'];
Object.assign(RANK_TITLES, {
  exorcist: ['エクソシスト', '高位退魔師', '大退魔卿'], tamer: ['モンスターテイマー', '魔獣使い', '万獣の王'], alchemist: ['アルケミスト', '大錬金術師', '賢者の石の主'],
  dragoon: ['ドラグーン', '竜騎兵長', '天翔ける竜騎士'], inquisitor: ['異端審問官', '審問騎士', '大審問官'],
});
Object.assign(PROMOTION, { exorcist: ['高位退魔師', '大退魔卿'], tamer: ['魔獣使い', '万獣の王'], alchemist: ['大錬金術師', '賢者の石の主'], dragoon: ['竜騎兵長', '天翔ける竜騎士'], inquisitor: ['審問騎士', '大審問官'] });
const JOB_DEX = {
  exorcist:   ['退魔の聖印を掲げる後衛の魔法使い。魔分系（リリス・エレメンタル）と堕天種・凶禍種に特効ダメージ。近くの魔物の強化オーラを打ち消す。', '射程3の聖なる魔法で、魔分系・堕天種・凶禍種に2倍ダメージ。周囲3マスの魔物のオーラ・バフを無効化', '数で押すか、物理型の魔物で迎え撃つ'],
  tamer:      ['鞭と口笛で魔物を手なずける中衛。Lv3以下の弱い魔物や退化種を魅了して、しばらく味方として戦わせる。', '6秒ごとに周囲2マスのLv3以下・退化種の魔物を35%で魅了（10秒間、他の魔物を攻撃する）', 'Lv4以上の魔物で守る'],
  alchemist:  ['ダンジョンの濃い土から薬を作ってしまう厄介者。通り道の養分・魔分を吸い取り、魔物の誕生や特殊変異を起きにくくする。', '3秒ごとに周囲2マスの土の養分・魔分を半分にして仲間を回復。生きている間、異常種・特殊変異の発生率半減・繁殖力−25%', '最優先で倒す'],
  dragoon:    ['空を舞うように跳ぶ竜騎兵。浮遊するクラウドなどの飛行モンスターにジャンプ攻撃で必中・大ダメージを与える。', '浮遊する魔物（クラウド）へは2マス先までジャンプして必中・3倍ダメージ', '地上の重い魔物で受け止める'],
  inquisitor: ['異端を許さない重装の審問官。毒・混乱・魅了・睡眠などの状態異常を一切受けつけず、仕掛けてきた魔物に反撃する。', '状態異常・混乱・魅了を完全無効。状態異常を付与してきた魔物に攻撃×2のカウンター', '状態異常に頼らず、純粋な火力でしとめる'],
};
for (const j of NEW_JOBS) DEX.splice(DEX.findIndex(d => d.kind === 'trap'), 0, { id: j, kind: 'hero', newJob: true, text: JOB_DEX[j][0], ai: JOB_DEX[j][1], hint: JOB_DEX[j][2], cond: '特殊種や新しい魔物が増えると、対策として勇者パーティーに加わる' });

// =====================================================================
//  視聴者（見物衆）コメント弾幕：場面別の辞書（提供データそのまま：PART1・PART2）
//  ・語尾・リアクションとの組み合わせで1,000種類以上に広げる（組み合わせは game.js の emonBuild）
// =====================================================================
const EMON_COMMENTS_PART1 = {
  // 1. 開幕・平常時・雑談ノリ（約130個）
  normal: [
    "おっ始まったな", "待機してたぞ", "今日も頼むぞ大将", "画質良くなってて草", "また変なゲームやってる",
    "初見です（古参）", "コメント欄の民度ｗ", "神ゲーの予感", "BGM良すぎだろ", "腕組んで見てるわ",
    "よっ！配信王！", "待ってました", "今日も元気そうで何より", "顔色良くて草", "音割れしてね？",
    "マイク近すぎだろｗ", "設定画面だけで30分使いそう", "説明書読まないスタイル好き", "チュートリアル飛ばすなｗ", "また寝落ち枠か？",
    "アーカイブ勢に謝れｗ", "同接えぐくて草", "平日だぞお前ら", "仕事しろニート共", "学校サボって見てます",
    "飯食いながら見てるわ", "風呂入ってくるから進めとけ", "トイレ行ってくるわ", "今来た産業", "ここまでのあらすじ頼む",
    "なんやこのゲーム", "懐かしすぎて涙出た", "ドット絵いい味出してんな", "こういうのでいいんだよ", "結局こういうゲームが一番面白い",
    "神ゲー発掘師", "案件じゃないのにこの熱量", "目バキバキで草", "今日も喉調子良さそうだな", "声デカすぎて親起きたわ",
    "音量注意", "鼓膜破れるｗ", "笑い方つられるわ", "ガハハハハ！", "顔真っ赤で草",
    "鼻息荒すぎだろ", "マウスカチカチ音うるさくて草", "台パン待機", "キーボード壊れるぞ", "机が悲鳴上げてる",
    "また変な縛りプレイしてる", "効率厨イライラで草", "指示厨沸いてきたな", "好きにやらせろや", "見守る会会員です",
    "保護者目線で見てる", "なんかもう実家みたいな安心感", "永遠に見てられるわ", "睡眠導入剤", "作業用BGM助かる",
    "画面の圧が強い", "情報量多すぎだろ", "UIごちゃごちゃで草", "どこ見ればいいんだよ", "目がチカチカするｗ",
    "センスの塊", "天才の発想", "凡人には理解できない領域", "哲学だな", "深い（浅い）",
    "適当すぎて草", "ノープランすぎる", "行き当たりばったり配信", "それがいい", "安定のクオリティ",
    "今日も今日とて", "いつもの流れ", "予定調和で草", "知ってた", "様式美",
    "草", "ｗｗｗ", "ｗｗｗｗｗｗｗ", "大草原", "森生えた",
    "ニコニコのノリ好き", "弾幕薄くね？", "もっと盛り上げてけ", "初見さんいらっしゃい（嘘）", "古参アピールやめろ",
    "2015年から見てます", "ニコ生時代からずっと見てる", "歴史を感じる", "レジェンドすぎる", "日本の宝",
    "世界のライオネル", "配信界の帝王", "王の帰還", "風格が違う", "オーラが溢れてる",
    "今日は何時までやるんだ？", "耐久配信の予感", "寝るタイミング失ったわ", "明日早いのにどうしてくれんだよ", "責任取れｗ",
    "目が冴えてきた", "アドレナリン出てるわ", "テンション高すぎだろ", "エナドリ何本飲んだんだ？", "水飲めよ",
    "喉お大事に", "無理すんなよ", "楽しそうで何より", "こっちまで笑顔になるわ", "最高の時間",
    "休日の過ごし方として完璧", "人生の勝ち組", "贅沢な時間だわ", "無料で見れていいのかこれ", "スパチャ投げさせてくれ",
    "金払わせろ", "赤スパ待機", "メンバーシップ入りました", "スタンプ連打タイム", "絵文字草"
  ],

  // 2. 魔物誕生・進化・特殊変異時（約120個）
  mutation: [
    "うおおおおお！", "キタコレ！！", "なんだこれｗｗｗ", "デカすぎだろ！", "色ヤバくて草",
    "神引ききたな", "天才の生態系", "これもうバイオハザードだろ", "突然変異えぐい", "見た目グロすぎて草",
    "進化したあああ！", "カッコよすぎだろ！", "強そう（小並感）", "悪魔合体かな？", "禍々しすぎて草",
    "オーラがチガウ", "なんか生まれたぞ！", "新種発見！", "図鑑埋まったな", "コンプ勢歓喜",
    "レア個体きたあああ！", "確率何パーセントだよこれ", "豪運すぎるだろ", "引き強すぎワロタ", "運営に愛されてる男",
    "乱数調整してんのか？", "乱数神", "確率破壊神", "持ってる男は違うわ", "これがスターの引きか",
    "怪異種きたー！", "凶禍種ヤバすぎだろ！", "堕天種降臨！！", "退化種で草", "退化しててワロタ",
    "弱くなってて草", "なんで退化するんだよｗ", "かわいそうで草", "でも愛着湧くわ", "マスコット枠だな",
    "リリスきたあああ！", "エレメンタル強そう", "クラウド浮いてて草", "サンショウウオでかすぎｗ", "深海魚キモくて草",
    "ヒドラの頭多すぎだろ", "画面占有率ヤバい", "重くなりそうで草", "PCスペック試されてる", "処理落ちするぞｗ",
    "生態系壊れるｗ", "食物連鎖の頂点", "もうこれ魔王軍だろ", "勇者かわいそうになってきた", "オーバーキルすぎる",
    "デザイン神がかってる", "ドット職人仕事しすぎ", "カッコよすぎて鳥肌", "厨二心くすぐられる", "闇落ちしてて草",
    "完全にヴィランの見た目", "ラスボスの風格", "強者の貫禄", "勝てる気しねえｗ", "絶望感すごい",
    "色違い個体かな？", "厳選完了", "6V個体きたな", "理想個体すぎて草", "育成論どうすんのこれ",
    "名前が厨二病すぎる", "漢字読めなくて草", "なんて読むんだよそれ", "読めないけど強いのはわかる", "雰囲気で理解した",
    "養分吸いすぎだろ", "魔分濃すぎワロタ", "環境汚染で草", "カオスすぎるダンジョン", "地獄絵図で草",
    "もう誰も止められない", "暴走機関車", "制御不能で草", "飼い主噛まれそう", "反乱起きるぞこれ",
    "すごい勢いで増えてる", "繁殖力えぐい", "画面が魔物で埋まるｗ", "密です", "ソーシャルディスタンスしろ",
    "ぎゅうぎゅう詰めで草", "満員電車かよ", "どこタップしても魔物", "クリック判定どうなってんだ", "重なりすぎて見えないｗ",
    "一体どうなってるんだ", "カオス理論", "奇跡のバランス", "神の采配", "創造主の遊び",
    "いいぞもっとやれ", "どんどん進化させろ", "限界突破しろ", "どこまで強くなるんだ", "インフレが止まらない",
    "数値の暴力", "倍率おかしいだろｗ", "桁がバグってる", "計算式どうなってんだ", "バランス崩壊で草"
  ],

  // 3. 禁断合体・ライオネル出撃・大技発動時（約100個）
  ultimate: [
    "伝説始まったな", "最強！！最強！！", "これが配信王の力か", "鳥肌立ったわ", "画面壊れるｗｗｗ",
    "オーバーキルで草", "はい神回決定", "勝ち確演出きたな", "桁が違いすぎる", "脳汁ドバドバで草",
    "ライオネルきたああああ！", "大将出陣！！", "真打ち登場", "待ってましたこの瞬間", "主役は遅れてやってくる",
    "禁断の合体きたあああ！", "演出派手すぎて草", "目が潰れるｗｗｗ", "フラッシュ注意", "映画のクライマックスかよ",
    "アポカリプス降臨！！", "終焉の始まり", "世界が終わるｗ", "これもう災害だろ", "天変地異で草",
    "BGM変わったあああ！", "処刑用BGMきたな", "勝ったなガハハ", "もう終わりだよこの勇者", "合掌",
    "南無三", "チーン", "跡形もなくて草", "蒸発したんだがｗ", "ワンパンでワロタ",
    "火力インフレの極み", "ダメージ表記バグってる", "カンストダメージｗ", "99999999", "宇宙の真理",
    "天才の所業", "神の一手", "完璧すぎるタイミング", "芸術点高い", "100点満点",
    "スタンディングオベーション", "拍手喝采", "8888888888", "ブラボー！！", "世界一ィィィ！",
    "鳥肌止まらん", "震えてきた", "感動して泣いた", "名シーン誕生", "切り抜き確定演出",
    "再生数100万いくぞこれ", "急上昇1位間違いなし", "伝説の1ページ", "歴史が動いた", "目撃者になれて光栄です",
    "これが見たかったんだよ", "期待を裏切らない男", "魅せるプレイするなぁ", "エンターテイナーすぎる", "配信者の鑑",
    "かっこよすぎて惚れる", "抱いてくれ", "男でも惚れるわ", "一生ついていきます", "信者になります",
    "興奮して寝れなくなった", "アドレナリン全開", "テンションMAX", "うおおおおおおお！！", "いけえええええ！！",
    "やっちまえ！！", "ぶっ飛ばせ！！", "粉砕しろ！！", "木っ端微塵にしろ！！", "容赦なくて草",
    "大人げなさすぎるｗ", "手加減という文字はない", "全力全開", "本気出したな", "ギア上がったわ",
    "ゾーン入ったな", "覚醒状態", "無双モード突入", "誰も触れられない", "無敵時間"
  ]
};
const EMON_COMMENTS_PART2 = {
  // 4. 勇者襲来・ピンチ・防衛ライン突破されそうな時（約170個）
  pinch: [
    "あ", "オワタ", "これマズくね？", "おいおいおい！", "指示厨沸いてて草",
    "そこ掘れって！", "マジでやばいぞ", "フラグ回収早すぎだろ", "頼む耐えてくれ！", "ガチ焦りで草",
    "うわあああああ！", "やばいやばいやばい", "終わったなこれ", "詰んだｗｗｗ", "防衛ライン突破されるぞ！",
    "誰か止めろ！", "魔物何やってんだよｗ", "サボるな働け！", "ニート魔物ばっかで草", "給料泥棒",
    "勇者強すぎだろｗ", "チート使ってるだろこれ", "バランス調整ミスってね？", "運営出てこいｗ", "理不尽すぎて草",
    "エクソシストうざすぎｗ", "アルケミスト養分吸うな！", "ドラグーンがクラウド狩ってるぞ", "相性最悪で草", "対策しろって言ったのにｗ",
    "だから言ったじゃん！", "ほら見ろ", "言わんこっちゃない", "油断しすぎたな", "慢心王",
    "調子乗るからこうなるｗ", "フラグ建築士", "一級建築士で草", "伏線回収が鮮やかすぎる", "綺麗なオチだな",
    "心臓バクバクで草", "手汗ヤバい", "胃が痛くなってきた", "寿命縮むわ", "ホラーゲームより怖い",
    "パニック状態で草", "マウス震えてるぞｗ", "操作ミスってて草", "落ち着け深呼吸しろ", "冷静になれ！",
    "そこタップしろ！", "早く出せ早く！", "金足りなくて草", "破産寸前", "自転車操業すぎてワロタ",
    "借金地獄", "もう終わりだぁ！", "さようならダンジョン", "魔王様逃げてー！", "土下座の準備しろ",
    "命乞いタイム", "詫び石待機", "リセットボタンどこ？", "タスクキルしろｗ", "見なかったことにしよう",
    "夢オチにしろ", "タイムリープ頼む", "巻き戻し機能ないんか？", "セーブデータどこだよ", "オートセーブの罠",
    "絶体絶命", "四面楚歌", "背水の陣", "崖っぷちすぎる", "首の皮一枚",
    "まだだ！まだ終わらんよ！", "諦めるな！", "奇跡を信じろ", "ここから逆転したら神", "逆転劇見せてくれ",
    "主人公補正頼む", "覚醒イベントまだ？", "乱数神降臨しろ", "回避しろ回避！", "耐えろおおおお！",
    "ミリ残しで耐えろ", "1ミリ残った！", "神回避きたｗ", "紙一重すぎて草", "寿命10年縮んだわ",
    "助かったのか…？", "いやまだ油断するな", "第二波くるぞ！", "増援はやめろって！", "連戦キツすぎだろ",
    "回復させろや！", "ブラック企業かよ", "労基案件で草", "過労死するぞ魔物共", "休憩時間くれ",
    "マジで頼む", "祈るしかない", "神社行ってくる", "お祈りゲー", "運ゲーすぎて草",
    "顔面蒼白で草", "無言になっててワロタ", "喋れｗｗｗ", "余裕なさすぎだろ", "声震えてるぞ",
    "テンパりすぎてて好き", "人間味あっていいわ", "こういうピンチが一番面白い", "配信映えするなぁ", "神展開すぎる",
    "どう切り抜けるんだこれ", "腕の見せ所だぞ", "見せてやれ配信王の意地", "ここで勝ったら本物", "応援してるぞ！",
    "がんばれええええ！", "負けるなああああ！", "押し返せ！！", "ライン上げろ！", "前線崩壊してるぞｗ",
    "後ろガラ空きで草", "ザル警備", "セキュリティガバガバ", "フリーパスで草", "観光気分で歩かれてるぞ",
    "魔王城まであと一歩", "ドアノックされてるぞｗ", "玄関開けたら勇者", "不法侵入で通報しろ", "警察呼べ！",
    "もうダメかもわからんね", "走馬灯見えてきた", "いい人生だった", "今までありがとう", "葬式の準備するか"
  ],

  // 5. 勇者撃退・全滅させた時（大勝利）（約160個）
  victory: [
    "ナイスゥ！！", "うますぎるだろ！", "はい論破", "余裕すぎて草", "勇者さんお疲れ様でしたｗ",
    "完璧な采配", "これにはアンチもニッコリ", "プロゲーマーのそれ", "気持ちよすぎだろ", "88888888",
    "完全勝利！！", "圧勝すぎて草", "赤子の手をひねるよう", "鎧袖一触", "格が違ったな",
    "これが魔王の力だ", "勇者弱すぎワロタ", "出直してこいｗ", "レベル上げてから来いよ", "装備整えてから来い",
    "返り討ちで草", "ミイラ取りがミイラに", "養分になれｗ", "いい肥やしになったな", "ダンジョンの栄養ありがとう",
    "脳汁ヤバい", "快感すぎる", "ストレス発散になるわ", "最高にスッキリした", "スカッとするな",
    "神プレイきたあああ！", "IQ200の立ち回り", "将棋の棋士かよ", "先読みが完璧すぎる", "すべて計算通り",
    "計画通り（ゲス顔）", "手のひらの上で踊らされてるｗ", "勇者かわいそう（笑）", "容赦ない蹂躙", "オーバーキル最高",
    "うおおおおお勝ったあああ！", "やったぜ！！", "最高！！", "天才！！", "神！！",
    "拍手！！", "パチパチパチパチ", "感動した", "涙出てきた", "鳥肌ヤバい",
    "信じてたぞ大将！", "さすが俺たちの配信王", "一生ついていきます", "アンチ息してる？", "アンチ完全敗北で草",
    "手のひらクルー", "最初から勝つと思ってたわ（掌返し）", "疑ってすみませんでした", "土下座します", "神様仏様ライオネル様",
    "ノーダメージクリアはえぐい", "パーフェクトゲーム", "教科書に載せるべきプレイ", "芸術的な防衛", "美しい生態系だった",
    "魔物たち優秀すぎて草", "MVPは間違いなくあいつ", "ボーナス出してやれ", "今日は焼肉だな", "祝勝会だあああ！",
    "乾杯！！", "酒がうまい", "飯がうまい", "最高の気分", "今日一日幸せに過ごせるわ",
    "気持ちよく寝れる", "安眠確定", "いい夢見れそう", "ありがとう大将", "お前がナンバーワンだ",
    "世界最強の魔王", "伝説達成", "偉業成し遂げたな", "歴史に名を刻んだ", "殿堂入り確定",
    "切り抜き職人仕事しろ", "神回確定演出", "永久保存版", "100回見直すわ", "高評価押した",
    "チャンネル登録しました", "通知オンにしました", "メンバー更新しました", "スパチャ不可避", "お布施タイム",
    "余裕の表情で草", "ドヤ顔ヤバすぎｗ", "鼻高々でワロタ", "調子乗ってて好き", "もっとイキっていいぞ",
    "イキり散らかしてて草", "王者の風格", "誰も文句言えない", "ぐうの音も出ない", "完全論破",
    "次もこの調子で頼む", "連勝記録伸ばしていけ", "無敗伝説", "どこまで行けるか見ものだ", "まだまだ通過点",
    "本番はここから", "次のステージも余裕だな", "雑魚狩り楽しかったｗ", "経験値うまああ！", "ゴールドがっぽがぽで草",
    "大金持ちになっちまった", "成金魔王", "豪遊しようぜ", "ガチャ回しまくれ", "強化し放題で草",
    "脳が溶ける", "ドーパミン全開", "幸せホルモン出てる", "健康に良い配信", "寿命延びたわ"
  ],

  // 6. 失敗・ゲームオーバー・やり直し時（約150個）
  gameover: [
    "知ってた", "ですよねー", "おつかれさん", "これは切り抜き案件", "なんでそうなるんだよｗｗ",
    "フラグ建築士", "もう一回遊べるドン", "ドンマイ！次いこう", "伝説のクソプレイ", "ｗｗｗｗｗｗｗｗｗ",
    "大草原不可避", "腹筋崩壊したｗ", "笑いすぎて腹痛い", "涙出るほど笑った", "芸術的な負け方",
    "期待を裏切らない男", "完璧なオチ", "お笑い芸人かよ", "バラエティの才能あるわ", "台本通りで草",
    "プロレス最高", "わざと負けたんだよね？", "接待プレイお疲れ様です", "勇者に花を持たせる優しさ", "聖人かよ",
    "さっきのイキり顔どこいったｗ", "手のひら返し早すぎて草", "顔真っ赤でワロタ", "台パンきたあああ！", "机が粉砕されるｗ",
    "マイク吹っ飛んでて草", "絶叫助かる", "いい悲鳴だ", "断末魔の叫び", "鼓膜無事か？",
    "言い訳タイムスタート", "環境のせいにするなｗ", "マウスのせいにするな", "ラグかった（嘘）", "バグだろこれ（バグではない）",
    "仕様ですｗ", "実力不足で草", "プレミのデパート", "ミス多すぎだろｗ", "どこ見てたんだよ",
    "慢心が生んだ悲劇", "油断大敵", "驕れる平家は久しからず", "諸行無常", "歴史は繰り返す",
    "また同じミスしてて草", "学習能力ゼロ", "鳥頭でワロタ", "3歩歩いたら忘れる男", "記憶喪失かな？",
    "指示厨の言うこと聞いとけばｗ", "ほら見ろだから言ったのに", "ドヤ顔指示厨湧いてて草", "反省会会場はこちら", "朝まで反省会な",
    "敗因分析しろ", "なぜ負けたか明日までに考えといてください", "本田圭佑で草", "伸びしろですね！", "次は勝てる（フラグ）",
    "泣きのもう一回", "ラスト1回（5回目）", "終わらない配信", "寝れないじゃねえかｗ", "朝チュン確定",
    "太陽昇ってくるぞ", "鳥が鳴き始めた", "健全な朝活配信", "おはよう日本", "いってきます（出社）",
    "おつかれさまでしたー", "88888888", "楽しかったぞ！", "神配信だった", "笑い疲れたわ",
    "こういう回が一番記憶に残る", "伝説の敗北", "負けてなお輝く男", "愛すべきポンコツ", "憎めないんだよなぁ",
    "ドンマイドンマイ！", "切り替え大事", "次でぶっ潰そう", "リベンジマッチだ！", "倍返ししてやれ",
    "経験値積めたから実質勝ち", "データは取れた", "下見完了だな", "ここからが本番", "本気出すのは次から",
    "まだウォームアップだから", "指が冷えてただけ", "エンジンかかってきたな", "さあ行こうぜ！", "リスタートボタン連打ｗ"
  ],

  // 7. Twitch・スパチャ・ネタ弾幕系（レア出現・約170個）
  special: [
    "ナイスパ！", "¥10,000（赤スパ）：今日も最高に面白いです！体調に気をつけて頑張ってください！", "¥50,000（赤スパ）：伝説の瞬間を見れました！ビール代にしてください！",
    "¥1,000（黄スパ）：草", "¥500（緑スパ）：指示厨うるさくて草", "¥200（青スパ）：あ",
    "LUL", "PogChamp", "GG", "GGWP", "KEKW", "OMEGALUL", "BibleThump", "Kappa", "monkaS", "PepeHands",
    "草", "草草の草", "大草原", "アマゾン川", "サバンナ", "森", "ジャングル", "光合成", "二酸化炭素吸収",
    "？？？？", "？？？", "！？", "！！？？", "なん…だと…", "理解不能", "脳が理解を拒んでいる",
    "それな", "ほんこれ", "わかる", "わかりみ深い", "首もげるほど頷いた", "赤べこ状態", "同意しかない",
    "天才か？", "ノーベル賞受賞", "国民栄誉賞もの", "教科書に載る男", "偉人伝", "銅像建てよう",
    "切り抜き待機", "タイムスタンプ職人頼む", "ここテストに出ます", "赤線引いとけ", "メモ取れメモ",
    "神回", "神配信", "伝説", "レジェンド", "覇王", "帝王", "魔王", "破壊神", "創造神",
    "愛してる", "結婚してくれ", "抱いて", "好きすぎる", "推し変しません", "一生推す", "沼にハマった",
    "ニコニコ動画", "Twitch", "YouTube", "同接10万人", "世界トレンド1位", "日本のトレンド独占",
    "お前らが一番面白い", "コメント欄が本体", "コメ欄優秀すぎて草", "大喜利会場", "センスあるコメ多くて好き",
    "一体感やばい", "この空間が好き", "青春だな", "祭りの始まりだ", "ワッショイ！ワッショイ！",
    "そいや！そいや！", "うおおおおおおお！", "ああああああああ！", "ええええええええ！", "おおおおおおおお！",
    "キターーーーー！", "ヨッシャーーーー！", "マジー－－－－－！？", "ウソダロ－－－－！", "ヤバすぎーーーー！",
    "88888888888888", "wwwwwwwwwwwwwwww", "草草草草草草草草", "神神神神神神神神", "最強最強最強最強",
    "（ ´∀｀）", "（´・ω・｀）", "（ ＾ω＾）", "m9(^Д^)", "orz", "＼(^o^)／", "ｷﾀ━(ﾟ∀ﾟ)━!",
    "時代が追いついた", "時代先取りしすぎ", "未来から来た男", "タイムトラベラー", "予言者",
    "すべてはここから始まった", "第一章完結", "次回予告待機", "劇場版決定", "アニメ化まだ？",
    "グッズ化希望", "アクスタ出してくれ", "LINEスタンプ作って", "サントラ発売しろ", "円盤買います",
    "最高のエンタメ", "これぞエンターテインメント", "人生の教科書", "生きる活力", "明日も頑張れるわ"
  ]
};

// =====================================================================
//  図鑑のフレーバーテキスト（ブラックユーモアと哀愁）
//  ・元の説明文（DEX[].text）はマスターデータとしてそのまま残し、図鑑の表示だけこちらを優先する
//  ・FUNNY_HERO_DESCRIPTIONS はいただいた原文そのまま（一字一句）
// =====================================================================
const FUNNY_HERO_DESCRIPTIONS = {
  // === 基本・定番勇者ジョブ ===
  "戦士 / ソルジャー": "「とりあえず一番前に立てばいいんですよね？」と軽い気持ちで応募した新人。装備のローンがまだ35年残っているため、死ぬに死ねない切実な事情を抱えている。",
  "魔法使い / メイジ": "MPが切れると急に無口になり、杖で物理的に殴りかかるインテリ。自宅の魔導書コレクションの9割は表紙買いで、実はまだ読んでいない。",
  "僧侶 / プリースト": "仲間の傷を癒やす聖職者だが、回復魔法をかけるたびに「はい、治療費3000Gね」と心の中で領収書を切っている。一番怒らせてはいけないタイプ。",
  "盗賊 / シーフ": "ダンジョンの罠解除を任されているが、実際は宝箱の鍵を開けることしか頭にない。本人は「トレジャーハンターと呼んでくれ」と履歴書に書いている。",
  "勇者 / ヒーロー": "王様から「旅費は現地調達で」と渡されたのが銅の剣1本だけだった悲劇の主人公。他人の家のツボを割ることに一切の罪悪感を持たない。",
  "吟遊詩人（ギルバート）": "戦場のど真ん中で空気を読まずにリュートをかき鳴らす男。仲間からは「うるさい」と不評だが、本人は自分の歌で世界が救えると本気で信じている。",

  // === 新規追加した対抗勇者ジョブ5種 ===
  "エクソシスト（退魔師）": "悪霊や魔物のオーラを打ち消すプロフェッショナル。ただし職業病のせいで、休日にカフェで注文する時も「このラテアートの邪気を祓う！」と叫んでしまい出禁になった。",
  "モンスターテイマー（魔物使い）": "「ほら、怖くないよ〜」と魔物を手懐ける動物好きの青年。実家のワンルームマンションには内緒で飼っているスライムが40匹おり、敷金返還を完全に諦めている。",
  "アルケミスト（錬金術師）": "ダンジョンの養分や魔分をフラスコに詰めて持ち帰るマッドサイエンティスト。白衣のポケットからはいつも謎の紫色の煙が出ており、洗濯機が3台壊れた。",
  "ドラグーン（竜騎士）": "空飛ぶクラウドを撃ち落とすためだけに、毎日スクワット1万回を欠かさないジャンプ馬鹿。天井が低いダンジョンでは頭をぶつけるため、ヘルメットの下に低反発クッションを仕込んでいる。",
  "異端審問官（インクィジター）": "怪異種の毒も混乱も「気合と信仰心」だけで無効化する頑固オヤジ。胃薬と栄養ドリンクを聖水だと信じ込んで毎日ガブ飲みしている。",

  // === スクリーンショット登場の固有勇者・特殊枠 ===
  "宝探し屋・ジャック": "古地図を集めるのが趣味の宝探し屋。地図の九割は偽物だが、残り一割を信じて今日も掘り進む。",
  "爆裂魔法使い・ボマリィ": "大爆発の魔法しか覚えていない魔法使い。撃つたびに魔力切れで座り込むため、仲間が交代でおんぶしている。",
  "伝説の配信王・ライオネル": "異世界でもマイクとモニターを持ち歩き、魔物と戦いながら見物人と喋り続ける豪快な王。声が大きすぎて、ダンジョンの奥まで響き渡る。",
  "天界の最高神・セラフィム": "天界からクレーム処理のために降臨した超エリート天使長。完璧超人に見えるが、実は極度の方向音痴で、ダンジョンの入り口にたどり着くまでに3回ほど別の魔界に迷い込んでいる。"
};

// いただいた見出し → 図鑑ID
const FUNNY_HERO_KEYMAP = {
  '戦士 / ソルジャー': 'warrior', '魔法使い / メイジ': 'mage', '僧侶 / プリースト': 'priest', '盗賊 / シーフ': 'thief', '勇者 / ヒーロー': 'hero',
  '吟遊詩人（ギルバート）': 'p21', 'エクソシスト（退魔師）': 'exorcist', 'モンスターテイマー（魔物使い）': 'tamer', 'アルケミスト（錬金術師）': 'alchemist',
  'ドラグーン（竜騎士）': 'dragoon', '異端審問官（インクィジター）': 'inquisitor', '宝探し屋・ジャック': '古地図を集めるのが趣味の宝探し屋。地図の九割は偽物だが、残り一割を信じて今日も掘り進む。', '爆裂魔法使い・ボマリィ': '大爆発の魔法しか覚えていない魔法使い。撃つたびに魔力切れで座り込むため、仲間が交代でおんぶしている。',
  '伝説の配信王・ライオネル': '異世界でもマイクとモニターを持ち歩き、魔物と戦いながら見物人と喋り続ける豪快な王。声が大きすぎて、ダンジョンの奥まで響き渡る。', '天界の最高神・セラフィム': 'seraphim',
};
// ----- 魔物（全系統）・ミミック・魔王 -----
const FUNNY_MONSTER = {
  // コケ系
  moss: 'ダンジョンの物流を一手に担う縁の下の力持ち。ただし時給はゼロで、有給休暇という概念も知らない。最近、勇者に踏まれても「まあ慣れたし」と言うようになった。',
  yawaragoke: '体が柔らかいことだけが取り柄のコケ。ヨガ教室では先生より曲がるが、勇者の剣の前ではその柔軟性もあまり役に立たない。',
  megamoss: '歩いた跡がベタベタになるため、魔王から「廊下を歩くな」と言われている金色のコケ。本人は高級感のある粘液だと思っている。',
  manamoss: '養分ではなく魔分を運ぶ変わり者。畑にスケルトンが生えてくるので、ご近所のコケからは「あの家の庭、夜こわい」と噂されている。',
  mizugoke: '水に溶け込みながら漂う涼しげなコケ。陸に上がると5秒で干物の顔になるので、遠足の日はいつも欠席している。',
  gigagoke: '体積だけで出世したコケ。通路に詰まるたび「明日から本気出す」と言うが、明日はまだ一度も来ていない。',
  teragoke: '「テラ」の意味を誰も知らないまま昇進したコケ。名刺の肩書きがかっこいいので、本人は満足している。',
  ougongoke: '金色に光るありがたいコケ。拝まれすぎて休む暇がなく、最近は胞子に「ご利益は個人の感想です」と注意書きを添えている。',
  kenjagoke: '長生きしすぎて悟りを開いたコケ。若いコケに養分の配り方を語り出すと止まらず、聞いた方が先に枯れる。',
  maougoke: '魔王の玉座のクッションから生えたと噂されるコケ。魔王は全力で否定しているが、玉座は最近ちょっとしっとりしている。',
  sekaijugoke: '根っこが魔界中につながっているため、どこにいても家に帰った気がしないコケ。勇者の足にツタを絡めるのが唯一の息抜き。',
  yggdrasil: '世界樹にまで成り上がったコケ。生態系の頂点に立ったが、結局やっていることは養分を配ることなので、昔と仕事内容が変わっていない。',
  // ムシ系
  bug: 'コケを見ると我を忘れる食いしん坊。勇者に倒されても魔分をまき散らせるので「死んでも黒字」が座右の銘。保険の営業マンからは嫌われている。',
  oogaji: '真っ赤な殻の大食い虫。食費が家計を圧迫しているが、死ぬと魔分を2倍返しするので、魔王の経理担当は彼の死を密かに待っている。',
  ganesha: '「守るのが仕事なので」と言い張って一度も攻撃しない守護神。仲間をかばって殴られるたび、労災の申請書を書いている。まだ一度も通っていない。',
  hercules: '巨大な角で勇者を持ち上げるのが得意。ただし持ち上げたあとの予定は何も考えていないので、しばらく二人で見つめ合う時間が流れる。',
  behemoth: '歩くたびに天井から土が降ってくる重量級。本人は小食なのに、見た目のせいで食堂ではいつも大盛りを出される。',
  adamant: '殻が伝説の金属になったムシ。勇者の剣を次々に刃こぼれさせるため、町の鍛冶屋からは「お得意様」として年賀状が届く。',
  makouchu: '甲虫の王を名乗るが、ガジガジムシにエサを横取りされても怒れない優しい王様。王冠の手入れより、部下の顔色をうかがう方が忙しい。',
  kokuu: '空間ごとエサを食べる恐ろしいムシ。うっかり自分のしっぽまで食べかけた日から、食事中は鏡を置くようにしている。',
  apocalypse: '世界の終わりを告げると名乗っているが、告げるタイミングを毎回逃している。今年の目標は「ちゃんと告げる」。',
  worldeater: '世界を食べ尽くすと恐れられる究極のムシ。ただ最近は健康診断で引っかかり、コケ中心の食生活に切り替えた。',
  // トカゲ系
  lizard: 'ダンジョンの用心棒。ムシを数匹食べただけで気が大きくなり、勇者に向かって「表に出ろ」と言う。ここはダンジョンなので表はない。',
  lizardman: '二連撃が自慢の剣士。一撃目を外しても二撃目で決めポーズを取るため、実は一撃目は毎回わざと外しているという噂がある。',
  wyvern: '翼を手に入れたが、天井が低くて飛べないドラゴン。代わりに全力で歩く。翼はもっぱら、夏場にうちわとして活躍している。',
  salamander: '全身が燃えている火トカゲ。水たまりのそばを通るたびジュッと音が鳴るので、本人は「ため息みたいでイヤ」と気にしている。',
  dragon: 'ダンジョンの最終兵器。ブレス一発で勇者をまとめて焼くが、燃費が最悪でムシを何十匹も食べないと次が撃てない。魔王の食費の大半は彼が消している。',
  reddragon: '扇状のメガブレイズで勇者をこんがり焼く真紅の竜。焼き加減にはうるさく、レアを好む勇者には少しだけ手加減する。',
  ancientdragon: '何千年も眠っていた古代竜。起きたら知らない勇者がいて、とりあえず寝ぼけたままブレスを吐いた。今も状況はよく分かっていない。',
  bahamut: '竜の王。威厳たっぷりだが、トカゲ時代の同期に「あだ名で呼んでいい？」と聞かれると断れない。宴会ではいつも幹事をやらされる。',
  tiamat: '五つの首を持つはずの竜。ドット絵の都合で一つにまとめられ、残り四つの首の行方は現在も調査中。本人も少し寂しい。',
  ouroboros: '自分のしっぽをくわえた創世の竜。始まりも終わりもないので、ご飯の時間も分からない。お腹が空いたら、とりあえずしっぽをかじる。',
  // 魔分系
  skel: '魔分で組み上がった骨の戦士。魔分の薄い場所に長くいると、自分の骨の数が分からなくなる。たまに他人の骨が混ざっているが、気づいていない。',
  deathknight: '盾を手に入れて急に態度が大きくなったスケルトン。鎧が重すぎて歩くたびガシャガシャ鳴るので、夜勤の日は同僚に嫌がられる。',
  element: 'ふわふわ浮かぶ魔力の塊。3マス先に魔法を落とすが、狙いをつけるのが苦手で、たまに味方の昼寝を邪魔してしまう。',
  demonlord: '遠くの回復役に隕石を落とす陰湿な闇の王。部下には厳しいが魔王には頭が上がらず、帰り道でこっそり胃薬を飲んでいる。',
  lilith: '勇者を魅了する絶世の美女だが、実はすっぴんになるとただの魔分の塊。朝はメイクに2時間かかるため、早朝の奇襲にはめっぽう弱い。',
  elemental: '魔分が限界まで凝縮して意思を持った精霊。そばにいる魔物は力がみなぎるが、本人は魔分が濃すぎて常に軽い頭痛に悩まされている。',
  lich: '不死の魔導士。研究熱心すぎて、勇者の装備を鑑定しては「これローン何年？」と余計なことまで聞いてしまう。',
  archdemon: '礼儀正しすぎる上級悪魔。必ず名刺を渡して自己紹介してから魔法を撃つので、毎回勇者に先手を取られている。',
  dullahan: '首なしの騎士。貫通レーザーで勇者を呪うが、本人は自分の首をよく置き忘れる。忘れ物センターの常連である。',
  satan: '勇者の攻撃力を半減させる大物。魔王とは犬猿の仲だが、給料日だけは機嫌よく協力する。',
  lucifer: '光と闇を自在に操る堕ちた明けの明星。暗い通路では自分の光で目がくらむので、実はサングラスが手放せない。',
  azathoth: '宇宙の中心でまどろむ魔分の神。寝返りを打つだけでブラックホールが発生するため、隣で寝てくれる相手がいない。',
  abyssgod: '深淵そのものになった魔王神。魔王より偉そうに見えてしまうため、会議ではわざと末席に座って気を遣っている。',
  // 水棲ガメ系
  kappagame: '頭のお皿が自慢のカメ。お皿の水が切れると元気がなくなるので、勇者との戦闘中も3分おきに水分補給タイムをはさむ。',
  yoroigame: '甲羅が鎧のように分厚いカメ。勇者の剣がカーンと跳ね返っても気づかず昼寝している。目覚まし時計も跳ね返す。',
  iwayamagame: '背中に岩山を背負った巨大ガメ。その上でローレライが毎晩ライブをするので、慢性的な寝不足に悩まされている。',
  gouragame: '甲羅の渦模様を年輪だと思われがちなカメ。実はまだ若いのに、いつも「おじいちゃん」と呼ばれてちょっと傷ついている。',
  suishougame: '甲羅が水晶になったカメ。キラキラ光るせいで、勇者にお宝と間違えられて毎日誰かに持ち上げられそうになる。',
  raikougame: '甲羅に雷を溜めるカメ。大渦で勇者をぐるぐる回すが、自分も一緒に目を回すので、戦闘後はしばらく横になっている。',
  ryuuguugame: '竜宮から来たと言い張るカメ。勇者を背中に乗せて連れていく……のではなく、甲羅で押し返す。玉手箱は開けたことがない。',
  genbu: '北の守り神と同じ名を持つ大亀。尻尾の蛇が勝手にしゃべって余計なことまで言うので、本人はいつも謝っている。',
  shingenbu: '甲羅の上に小さな森ができた玄武。住みついたコケたちから家賃を取ろうか、最近ちょっと真剣に悩んでいる。',
  genbushin: '神となった亀。津波で勇者を押し流す力を得たが、卵を産むときだけは昔と同じく、こっそり陸に上がる。そこだけは譲れない。',
  // 水棲系
  tadpole: 'ミズゴケをちゅるちゅる吸って増えるオタマジャクシ。カエルになれる日を夢見ているが、このダンジョンでカエルになった者はまだいない。',
  lore: '水中ではスイスイ泳ぐが、陸に上がった途端にのろくなる歌姫。ライブ会場が水たまり限定なので、チケットはいつも10枚しか売れない。',
  siren: '子守歌で勇者を寝落ちさせる歌姫。本人は真剣にライブをしているので、客席が全員寝ているのを見るたび少し泣いている。',
  kraken: '水たまりサイズの住処で満足している大物。勇者を洗濯機のように回すのが得意で、なぜか勇者の服が少しきれいになって帰っていく。',
  undine: '水たまりから水たまりへ一瞬で移る……と言いたいが、普通に泳いでいる水の精霊。見栄を張るのに疲れてきた。',
  poseidon: '三叉の槍を持つ海の王。地下の水たまりを「わが海」と呼んで溺愛している。水たまりが干上がる夏場は、毎日ため息が深い。',
  leviathan: '応援歌で仲間を2倍速にする巨大な海蛇。歌は上手いが選曲が古く、若い魔物からは「それ何の曲？」と言われている。',
  shinkaihime: '地底湖に住み着いた深海のお姫さま。趣味の蓮づくりが高じて、最近は勇者にまで「肥料にならない？」と聞いている。',
  cthulhu: '名状しがたい何か。図鑑の説明文を書こうとすると、書き手のペンがなぜか止まる。この文章も三回書き直した。',
  neptune: '地下のすべての水を従える海神。勇者を入り口まで押し流す津波を起こせるが、自宅の風呂の水加減だけはいつも失敗する。',
  starseadragon: '星の海を泳ぐ竜。ダンジョンが狭すぎて常に背中を丸めているため、慢性的な腰痛持ち。勇者を見ると津波で帰り道へ送り出してあげる。',
  oosansho: '魔水から這い出した巨大な両生類。手足がちぎれてもすぐ生えるので、本人は「爪切りいらずで便利」と前向きにとらえている。',
  ankou: '頭の提灯で勇者をおびき寄せる。最近は提灯の電池代がかさむので、暗い通路ではこっそり消灯して節約している。',
  hydra: 'いくつもの首を持つ海蛇。首ごとに好みが違うため、晩ごはんのメニューを決めるだけで毎晩1時間かかる。',
  cloud: '水蒸気が集まって空を飛ぶ雲の魔物。見た目はフワフワで可愛いが、近づくと静電気でバチッとくるため、他の魔物からは冬場に敬遠されている。',
  // 禁断合体
  tensaileviathan: '凶禍の雷雲と堕天の海が混ざって生まれた天災。現れるたびに豪雨を降らせるので、ダンジョンの洗濯物は二度と乾かない。',
  worldelemental: '精霊と魔分の王がひとつになった大精霊王。存在するだけで魔分があふれ、近くの魔物は全員テンションが上がりすぎて眠れなくなる。',
  apocalypse2: '二つの禁忌が溶け合った終焉の化身。魔王ですら目を合わせないため、本人は会話の相手がいなくて少し寂しい。',
  chimera: '怪異どうしが混ざり合った混沌の獣。次に何をするのか本人にも分からないので、毎朝の第一声が「今日の自分、どうする？」。',
  genshislime: '退化を重ねて生命の始まりまで戻ったスライム。倒しても分かれて増えるので、本人もどれが本体なのか分からなくなっている。',
  // その他
  mimic: '「開けたら負け」の代名詞。勇者の欲深さを信じて今日も口を開けて待つが、最近の勇者は慎重で、あごが疲れてきた。',
  maou: 'このダンジョンの主にして最大のお荷物。自分では戦わず、捕まると勇者に担がれていく。担がれ慣れすぎて、最近は運ばれ方にこだわりが出てきた。',
};
// ----- 勇者（いただいた15件以外。同じトーンで書き足し） -----
const FUNNY_HERO_EXTRA = {
  // 基本ジョブ
  knight: '部下の前では絶対に引かない騎士団長。兜の羽飾りの手入れに毎朝30分かけるため、出陣はいつも30分遅れる。部下は全員それに慣れている。',
  archmage: '星の動きから迷宮の答えを読むと自称する大魔導士。実際は右手で壁を触って歩いている。星占いの結果は毎回「北」。',
  paladin: '分厚い鎧の聖騎士。重すぎて歩くのが遅く、パーティが魔王の部屋に着いた頃に、まだ入口で靴ひもを結んでいる。',
  sage: '回復も攻撃もこなす何でも屋。ただし本を読みながら歩くので、罠にはだいたい全部かかる。しおりの位置だけは絶対に見失わない。',
  buddy: 'ゆうしゃの幼なじみの力自慢。腕っぷしは互角なのに、王様の謁見ではいつも廊下で待たされる。最近、自伝の執筆を始めた。',
  listener: '推しの勇者についてくる応援団。戦闘力はほぼないが、声援の熱量だけは魔王軍の誰にも負けない。帰りの交通費は自腹。',
  // 第一編〜の勇者たち
  p1: '村いちばんの力持ちという理由だけで勇者に選ばれた青年。地図を逆さに持ったまま入口から入ってくる。',
  p2: '茂みを見ると突っ込まずにいられない狩人。ダンジョンのコケにも頭から飛び込み、毎回ベタベタになって出てくる。',
  p3: '陽気な鍛冶屋。魔物の甲羅を見るたびに「いい鉄が取れそうだ」と目を輝かせ、戦闘より素材集めに夢中になる。',
  p4: '鍛冶屋ボルトの弟子。怖がりで常に師匠の背中に隠れているが、なぜか一番長く生き残る。',
  p5: '片腕に小型大砲を仕込んだ少年。充填に時間がかかるため、撃つ頃には魔物がどこかへ行っている。',
  p6: '名門騎士家の三男。家訓を全部暗記しているが、その長さのせいで名乗りの途中に魔物に襲われがち。',
  p7: '山ごもり帰りの拳士。修行のしすぎで会話の半分が「押忍」になっており、仲間との意思疎通に難がある。',
  p8: '城を抜け出してきた拳法好きの王女。家臣が必死に後を追ってくるため、パーティーが勝手に大所帯になる。',
  p9: '酒樽を片手で運ぶ酒場の看板娘。岩盤も素手で砕けるが、虫系の魔物だけはどうしても触れない。',
  p10: '荒野を一人で歩いてきた無口な拳法家。拳ひとつで岩を割ると豪語するが、実際はけっこう痛がっている。',
  p11: 'とんがり帽子が体より大きい小さな魔道士。詠唱は完璧だが、帽子で前が見えず明後日の方向へ撃つ。',
  p13: '自信だけは誰にも負けない氷の妖精。凍らせた魔物の上で胸を張っているうちに、自分も足元から凍っていく。',
  p14: 'とても優しい白魔道士。回復が早すぎて、仲間は自分が攻撃を受けたことに気づかないまま進んでいく。',
  p15: '金持ちからしか盗まないと言い張る義賊。ダンジョンの宝箱が誰の物なのか、ずっと悩んでいる。',
  p17: '影に溶け込む若き忍者。気配を消すのがうますぎて、仲間にも置いていかれることが多い。',
  p18: '黒いマントの怪盗。必ず予告状を出してから侵入するため、魔物たちはいつも準備万端で待ち構えている。',
  p19: '大きな背負い袋の行商人。魔物の抜け殻まで値踏みしており、戦闘中も電卓を手放さない。',
  p20: '毎日を遊んで暮らす気ままな若者。ダンジョンを巨大な遊び場だと思っており、罠にかかるたびに大喜びする。',
  p22: '情熱的な踊り子。華麗に回りすぎて、自分がどっちを向いているのか分からなくなることがある。',
  p23: '動物に好かれやすい獣使い。コケにまで頬ずりするため、いつも服が緑色に染まっている。',
  p24: '精霊と心を通わせる召喚士。呼び出した精霊のほうが強いので、本人はいつも後ろで応援している。',
  p25: '旅の若き錬金術師。ダンジョンの土を見るたびに成分を分析し始め、なかなか先へ進まない。',
  p26: 'ジャンプ攻撃が得意な竜騎士。天井の低いダンジョンでは毎回頭をぶつけている。',
  p27: '黒い鎧の騎士。見た目は怖いが中身は誰よりも礼儀正しく、魔物にも名乗ってから斬りかかる。',
  p28: '無口な流浪の侍。格好よく刀を抜くまでに時間がかかり、その間に戦闘が終わっていることがある。',
  p29: 'からくり人形を操る機械工。人形の整備に夢中で、本人は戦場のど真ん中で工具を広げている。',
  p30: '分厚い鎧の歩兵。鎧が重すぎて一歩進むのに三秒かかるが、そのぶん誰よりも頑丈。',
  p31: '森育ちの弓の名手。暗いダンジョンでは的が見えず、勘だけで射っているのに妙に当たる。',
  p32: '鈴を鳴らしながら走る忍者。忍ぶ気がまったくないので、魔物にも最初から居場所がバレている。',
  p33: 'まだ修行中の僧侶。呪文を唱える順番を時々間違え、回復のつもりで仲間を光らせるだけで終わる。',
  p34: '剣に魔法をまとわせて戦う才女。どっちも中途半端と言われるのが嫌で、両方を毎日倍練習している。',
  p35: '巨大な魔物を狩ることに命をかける狩人。倒した後の素材剥ぎ取りに時間をかけすぎて、次の魔物に襲われる。',
  p36: '分厚い眼鏡の学者冒険家。遺物を見つけるたびにスケッチを始めるので、進むのがとても遅い。',
  p37: '勇者に憧れる元気な少年。必殺技の名前を毎日考えているが、技そのものはまだできていない。',
  p38: '聖職者なのに攻撃魔法のほうが得意な女性。祈りの言葉がいつのまにか爆発の呪文に変わっている。',
  p39: '二刀流の若き剣士。両手がふさがっているので、宝箱を開けるたびに剣をいったん床に置く。',
  p40: '世界中の迷宮を巡る冒険家。日誌を書くのが趣味だが、内容の半分は食べた物の感想。',
  p41: 'クールを装う傭兵。仲間の話を聞いていないふりをして、実は全部メモしている。',
  p42: '長い銀髪をなびかせる孤高の剣士。登場の演出にこだわりすぎて、入口で毎回ポーズを取る。',
  p43: '光の加護を受けた戦士。全身が少し光っているので、暗いダンジョンでは明かり係として重宝されている。',
  p44: '時を行き来する若き勇者。過去と未来を行き来しすぎて、今日が何曜日か分からなくなっている。',
  p45: '聖なる大樹に選ばれた少年。コケ系の魔物とは妙に気が合い、ついつい話し込んでしまう。',
  p46: '竜を倒すことだけを夢見る戦士。ドラゴン以外の魔物には目もくれず、スライムに足を取られて転ぶ。',
  p47: '剣の道を極めた剣聖。見切りが鋭すぎて、落ちてくる水滴まで全部斬ってしまう。',
  p48: '白ひげの大賢者。禁呪を唱えようとするたびに、長すぎる呪文の途中で居眠りしてしまう。',
  p49: '人々に慕われる聖女。祈りの力は本物だが、方向音痴なのでいつも違う通路で祈っている。',
  p50: '数々の伝説を残した勇者。武勇伝が長すぎて、仲間は途中から聞き流している。',
  p51: '空の神殿で育った勇者。地下が苦手で、天井が低いとすぐに息苦しそうにする。',
  p52: '記憶をなくした剣士。自分の名前すら時々忘れるが、魔王を倒すことだけは覚えている。',
  p53: '無口でクールな剣士。本当は寂しがりやで、仲間がはぐれるとすぐに探しに行く。',
  p54: '光の速さで駆ける剣姫。速すぎて、仲間を置き去りにしたまま魔王の前に着いてしまうことがある。',
  p55: '鎧と一体化した機甲兵。雨や水に弱く、魔水の多いダンジョンでは歩き方が慎重になる。',
  p56: '赤い鎧の機甲剣士。光の刃は格好いいが、充電が切れると普通の棒になる。',
  p57: '全身鎧の賞金稼ぎ。どこから来たのか誰も知らず、兜を脱いだ姿を見た者もいない。',
  p58: '雲に乗って旅する小さな旅人。眠くなると雲ごと地面に降りてきて、その場で昼寝を始める。',
  p59: '全身金ぴかの自信家の王。宝石の数を数えるのに夢中で、戦いの合図を聞き逃してばかりいる。',
  p60: '聖剣に選ばれた若き王。剣が光るたびに眩しくて、本人も目を細めて戦っている。',
  p61: '炎の錬成が得意な錬金術師。湿ったダンジョンでは火がつかず、錬成陣を描き直すたびに気まずい沈黙が流れる。',
  p62: '白髪の魔物狩り。報酬の交渉が細かく、魔物を倒す前に必ず見積もりを出す。',
  p63: '元傭兵の教師。戦闘中でも生徒（仲間）の成績をつけていて、評価が辛い。',
  p64: '大剣をかつぐ傭兵団長。腹が減ると力が出ないので、戦闘前には必ず肉を一皿食べる。',
  p65: '仲間思いの若き王。全員の名前と誕生日を覚えていて、魔王城でもお祝いを欠かさない。',
  p66: '怒りっぽい戦神。壁を殴って八つ当たりするので、ダンジョンが勝手に広がっていく。',
  p67: '陽気な悪魔狩り。決めポーズにこだわって、いつも戦闘を一拍遅らせる。',
  p68: '冷たい目をした剣士。ロイドとは昔からのライバルで、ダンジョンでも何かと張り合っている。',
  p69: '人情に厚い港町の用心棒。倒した魔物にもなぜか説教をしてしまう。',
  p70: 'どこからともなく現れて勝負を挑んでくる気まぐれな剣客。魔物よりも神出鬼没。',
  p71: '大きな鎧に身を包んだ心優しい少年。鎧の中に拾った子猫を隠しているのは、兄には内緒。',
  p72: 'クールな氷の魔導師。冷え性なので、自分の魔法で寒くなってマフラーを巻いている。',
  p73: '雷をまとう老剣士。若い頃の武勇伝を話し始めると止まらず、雷が三回落ちるまで続く。',
  p74: '白銀の鎧の聖騎士。鎧を磨くのが趣味で、泥だらけのダンジョンに来ると露骨に嫌そうな顔をする。',
  p75: '誇り高い戦闘民族の王子。負けず嫌いで、コケに負けた日は一晩中修行している。',
  p76: '山で育った天然の武道家。強い相手を見ると目が輝き、魔王にも笑顔で握手を求める。',
  p77: '陽気な冒険船長。腹が減ると戦えないので、ポケットはいつも干し肉でいっぱい。',
  p78: '刀の腕は一流だが、極度の方向音痴の剣豪。ダンジョンに入るとまず迷子になる。',
  p79: '鼻が利く心優しい剣士。魔物の気持ちまで匂いで分かってしまい、斬るたびにちょっと泣いている。',
  p80: '余裕たっぷりの術師。強すぎて退屈なので、わざとハンデをつけて戦っている。',
  p81: '城壁を守ってきた兵士。ロープを使ってダンジョンの天井を跳び回る。',
  p82: 'あらゆる伝説の頂点に立つ勇者。登場するだけで魔物たちがざわつくが、本人はいたって腰が低い。',
  // 配信者ふうの勇者たち（架空の人物）
  s1: 'どんな場所でも明るく挨拶する万能冒険家。視聴者の数より魔物の数のほうが多くても、まったく気にせず笑顔で進む。',
  s2: '歌声で仲間を鼓舞する聖騎士。高音を出しすぎてコウモリ系の魔物を呼び寄せてしまうのが悩み。',
  s3: '何でも試してみたい実験好きの魔導師。罠を見つけると必ず自分で踏んで確かめる。',
  s4: '仲間たちと鬼ごっこをしながらダンジョンを攻略する筋肉自慢の団長。魔物も遊びに誘おうとする。',
  s5: '港町から来た勇者団のリーダー。罰ゲームで来たはずなのに、いつのまにか誰よりも本気になっている。',
  s6: '金色の服をまとった大商人。ダンジョンの土地の値段を計算しながら戦い、儲からないと分かると即撤退する。',
  s7: '白いマスクで素顔を隠した暗殺者。マスクの下が実はとても優しい顔だという噂がある。',
  s8: '勢いだけで突っ走る若きリーダー。作戦会議は三秒で終わる。',
  s9: '夜になると元気になる謎の怪人。昼間のダンジョンでは常に眠そうにしている。',
  s10: 'とにかく文句を言いたい挑発者。強気な割に引き際が早く、謝る速さはダンジョン一。',
  s11: '包丁一本で戦うシェフ。倒した魔物の調理法をつい考えてしまい、メモ帳がレシピでいっぱい。',
  s12: '底なしの胃袋を持つお姫様。コケも水も全部おいしそうに見えている。',
  s13: '怖い話が大好きな探検隊。本物の怪異種に出会うと、全員そろって気絶する。',
  s14: 'スピード自慢の剣士。曲がり角でいつも曲がりきれず、壁に激突してから進む。',
  s15: '落ち着いた解説が得意な策士。罠を見抜くのは上手だが、仲間が言うことを聞かない。',
  s16: '何でも知っている賢者。魔物の名前をすべて言えるが、出会うと緊張して全部忘れる。',
  s17: '筋肉を信じる格闘家。ダンジョンの岩も重りの代わりにしてトレーニングしている。',
  s18: '口から色々な音を出せる魔術師。魔物の鳴き声までまねできるので、仲間によく誤解される。',
  s19: '大がかりな装置を作るのが大好きな発明家。完成した頃には戦いが終わっている。',
  s20: 'メイクで姿を変える幻術師。湿ったダンジョンが天敵で、常に鏡をチェックしている。',
  s21: '世界中を旅するバックパッカー。どこでも寝られるのが特技で、ダンジョンでも昼寝を始める。',
  s22: '噂話が大好きな語り部。根拠のない話ばかりするが、たまに本当に当たる。',
  s23: '目にも止まらぬ早さで矢を撃つ射手。撃ちすぎて矢がすぐ足りなくなる。',
  s24: '古い建物を直すのが生きがいの職人。魔王城の間取りにも勝手に口を出す。',
  s25: '辛いものを食べると強くなる炎の魔導師。食べすぎてよく倒れる。',
  s26: '時間に正確な長距離走者。一秒でも遅れると落ち込むので、罠にかかると立ち直るまで長い。',
  s27: 'どんな相手ともまず話し合おうとする外交官。コケには話が通じないことに毎回驚く。',
  s28: '動物が大好きな獣使い。魔物をなでようとして、よくかじられている。',
  s29: 'ゆるい料理が得意な錬金術師。材料が足りなくても、なんとなく美味しく仕上げてしまう。',
  s30: '短期決戦が信条の拳士。一分を過ぎると急に疲れて動きが鈍くなる。',
  s31: '冒険を始めたばかりの新人。仲間からの応援があると、急に強くなる。',
  s32: '七つの海を股にかけると自称する女海賊。地下ダンジョンでも船長帽を手放さないが、実はかなりの船酔い体質。',
  s33: 'ウサギの耳をつけた元気いっぱいの爆破技師。自作の爆弾で壁を吹き飛ばすのが大好きで、たまに自分も煤だらけになる。',
  s34: '九つの尾を持つ気まぐれな妖狐の術師。イタズラ好きだが仲間思いで、ピンチの時は幻想的な狐火でパーティーを守る。',
  s35: '夜空の星々から力を授かった清らかな聖女。あまりにも眩しい笑顔を向けるため、闇属性の魔物たちは目を細めて後ずさる。',
  s36: '美しい歌声と巨大な戦斧を同時に操る異色の歌姫。軽やかなメロディに乗せて重たい一撃を叩き込むギャップの持ち主。',
  s37: '由緒ある神社のエリート巫女を自称する少女。神聖な御札を操るが、自分の仕掛けた罠に自分が真っ先に引っかかるドジっ子。',
  s38: '深海の宮殿からやってきた内気なメイド。魔物と目を合わせるのは苦手だが、武器を握ると超一流の反射神経を発揮する。',
  s39: '実家のパン屋を手伝いながら拳法を極めた元気娘。驚異的なスタミナを誇り、戦いが長引くほどなぜかテンションが上がっていく。',
  s40: 'いつも大きなおにぎりを頬張っているマイペースな猫又。殺気がまったく感じられないため、トラップすら彼女を素通りしてしまう。',
  s41: '体育会系の爽やかな挨拶がトレードマークの騎士。どんな泥沼にハマっても「いいトレーニングっす！」と笑顔で突き進む。',
  s42: '白銀のフルプレートアーマーに身を包んだ怪力団長。巨大なメイスを片手で軽々と振り回すが、中身は乙女チックで優しい性格。',
  s43: '森の精霊と心を通わせるエルフの弓使い。百発百中の腕前を持つが、ダンジョン内のコケが燃えすぎないかいつも心配している。',
  s44: 'ラビィを慕ってついてきた陽気な砲撃手。大砲の反動でよく後ろに吹っ飛んでいくが、すぐに起き上がって笑い飛ばすタフガイ。',
  s45: '大きな三角帽子をかぶった自称・天才魔導師。魔法の威力は本物だが、大技を放った直後に必ず足をつってうずくまるのが弱点。',
  s46: '二振りの妖刀を華麗に舞わせる鬼族の剣士。戦闘の腕前は達人級だが極度の方向音痴で、気づけばいつも別の通路を歩いている。',
  s47: '天使の輪を輝かせながら、魔法ではなく圧倒的な握力で魔物をねじ伏せるパワー系天使。岩盤すら素手で握り潰す怪力の持ち主。',
  s48: '悪い悪魔を気取ってダンジョンに乗り込んできた少女。しかし根が真面目すぎるため、ついゴミを拾ったり仲間を回復したりしてしまう。',
  s49: '涼しげな氷魔法を操る気品あふれるエルフ。腰に下げたお気に入りの水筒（中身は秘密）を一口飲むと、魔法の威力が倍増する。',
  s50: 'どんな激戦の中でも笑顔を絶やさない百獣の王の狙撃手。ピンチになればなるほど楽しそうに笑いながら的確に急所を撃ち抜く。',
  s51: '賑やかな音楽とともに現れる旅のサーカス団長。ジャグリングのように爆弾やアイテムを投げまくり、戦場をドタバタ劇場に変える。',
  s52: '黒と白の衣装に身を包んだ深海の掃除屋。魔物を綺麗に片付けるのは得意だが、自分自身がお風呂に入ることだけは頑なに拒む。',
  s53: '白衣を翻して戦場を駆け回る早口の化学者。自作の薬品で味方を強化するが、たまに副作用で全員の髪が爆発することがある。',
  s54: '武士道を重んじる礼儀正しい侍の少女。どんな強敵に対しても真っ向勝負を挑み、倒した魔物にも丁寧にお辞儀を欠かさない。',
  s55: '学級委員長のような口調でパーティーを仕切る少女。ポケットに忍ばせた謎のアイテムで、ダンジョンの生態系を予想外の方向へ狂わせる。',
  s56: '高貴なマントを羽織った吸血鬼の貴族。高級回復薬を湯水のように使いながらゴリ押しする現代的な戦法を得意とする。',
  s57: '穏やかな笑顔と優しい口調で仲間を癒やす幻影師。しかし怒らせると誰よりも容赦ない広範囲魔法を笑顔のまま連発する。',
  s58: '縦ロールの髪と扇子がトレードマークのお嬢様。優雅な挨拶とは裏腹に、分厚いダンジョンの壁を力技で粉砕する豪快さを秘めている。',
  s59: '鋭い観察眼とキレのあるツッコミで魔物の弱点を暴く学生剣士。戦意を言葉で削りながら、隙を見せた瞬間に鋭い一閃を叩き込む。',
  s60: '華やかなステップと軽快なトークで仲間のテンションを最高潮に引き上げる剣士。ノリと勢いだけでどんなピンチも乗り切ってしまう。',
  // 伝説の勇者
  L1: '深淵まで断ち切ると誓う剣士。深淵が思ったより深く、最近は帰り道のロープの長さが心配になってきた。',
  L2: '光の下に仲間を集める征伐者。集まりすぎた仲間の名前を覚えきれず、点呼のたびに冷や汗をかいている。',
  L3: '炎も呪いも跳ね返す結界の使徒。結界が強すぎて、差し入れのお弁当まで跳ね返してしまう。',
  L4: '天上の王として命じる勇者王。命令口調が抜けないので、ダンジョンの魔物にまで「整列！」と言ってしまう。',
  // 狂乱イベントの勇者
  f1: '安いコケを大量に並べて壁にする狂乱の使い手。毒の霧を撒くたびに自分でもむせている。',
  f2: '水場を高速で泳ぐ甲羅の騎士。陸に上がると急に遅くなるが、本人はそれを「緩急」と呼んでいる。',
  f3: '魔物を挑発して怒らせるのが得意な煽り師。煽りすぎて魔物より先に味方を怒らせることもある。',
  f4: '詠唱半分でメテオを降らせる大魔導師。早口すぎて呪文を噛み、たまに自分の頭上に落とす。',
  f5: '超高速で連撃するメイド。罠は完全に見抜くが、仕事が早すぎて休憩時間を持て余している。',
  f6: 'ドラゴン退治の専門家。炎に強い鎧を着ているが、夏場はただ暑いだけなので脱ぎたがっている。',
  f7: '通路ごと吹き飛ばす爆撃海賊。爆破が派手すぎて、お宝まで一緒に吹き飛ばしてしまう。',
  f8: '攻撃するたびに回復する吸血王。夜は無敵だが、朝日が差すダンジョンの入口付近では急にやる気をなくす。',
  f9: '悪魔と契約して仲間を召喚する。契約書の細かい字を読まずにサインしたので、毎月なにかを引き落とされている。',
  f10: 'リスナーを大量に召喚する覇王。呼んだ人数が多すぎて、ダンジョンの通路が満員電車になる。',
  f11: '相手のステータスをコピーして戦う鏡の勇者。コケをコピーした日はさすがに後悔した。',
  f12: '狂乱の配信神。叫ぶたびに実況民が無限にわいてくるので、魔物たちは誰が本体なのか毎回分からなくなる。',
  // 裏ストーリーの特典勇者
  u1: '生態系を研究する学者。魔物を倒すたびに「貴重なサンプルが……」と嘆くので、勝っているのにいつも悲しそう。',
  u2: '水場を自在に進む深海の提督。陸の上でも船長帽を外さないので、ダンジョンの天井によくぶつけている。',
  u3: '悪魔系を浄化する退魔聖騎士。聖なる波動が強すぎて、味方の魔王まで少しまぶしそうにしている。',
  u4: 'ドラゴンを一撃で倒す竜王殺し。ドラゴン以外にはわりと普通なので、ムシに苦戦している姿はあまり見せたくない。',
  u5: '時を止める変異ハンター。止めた時間のあいだに毎回お茶を飲んでいるので、実はあまり戦っていない。',
  u6: '迷宮攻略のプロ。足が速すぎて、魔王を担いで帰る時も一人だけ先にゴールしてしまう。',
  u7: '破壊神に反逆する勇者。全ステータスが高すぎて、「たまには苦戦してみたい」が最近の悩み。',
  u8: '覚醒した銀河の配信神。リスナーを5体同時に召喚するが、全員が勝手にしゃべり出すので収拾がつかない。',
  u9: '創世の破壊神（の分身）。全員を蘇生できるほどの力を持つが、分身なので本体からの指示待ちで動きが一瞬遅い。',
};
// 図鑑で表示する勇者の説明文（いただいた文を優先）
const FUNNY_HERO = Object.assign({}, FUNNY_HERO_EXTRA);
for (const [k, id] of Object.entries(FUNNY_HERO_KEYMAP)) if (FUNNY_HERO_DESCRIPTIONS[k]) FUNNY_HERO[id] = FUNNY_HERO_DESCRIPTIONS[k];
// ----- 変異の枠（派生・変異個体一覧に添える一言） -----
const FUNNY_VARIANT = {
  kaii: '何を考えているか分からない不気味な個体。本人も分かっていないので、毎朝起きるたびに「今日のわたし、何の種？」と鏡に聞いている。',
  kyoka: '赤い月の夜に生まれた、怒りっぽさが限界突破した個体。攻撃力は高いが、自分の影にまでケンカを売るので、いつも疲れている。',
  daten: '天から落ちてきたと言い張る個体。オーラで周りを強くするが、プライドが高すぎて、ほかの魔物と同じ食堂に並ぶのを嫌がる。',
  taika: '進化の階段を踏み外して元の姿に戻ってしまった悲しき個体。本人も「まあ、こっちの方が肩こりしないし…」と強がっている。',
  aqua: '魔水に浸かりすぎてふやけた個体。泳ぎは得意になったが、指先がずっとシワシワのまま戻らない。',
  fury: 'ちょっと気が立っている個体。原因は朝ごはんを食べ損ねたことだと言われている。',
  gold: '体が金色に光る個体。勇者にお宝と勘違いされて狙われるので、本人はあまりうれしくない。',
  abyss: '深い土の底で育った個体。日光を浴びたことがないので、地上の話を聞くとちょっとおびえる。',
  holy: '神々しい光をまとった個体。神聖すぎて、ほかの魔物から仕事を頼まれにくくなった。',
};
// ----- いただいた勇者の説明文（名前で引く。原文そのまま。PART2以降も HERO_DESC_PARTS に足すだけで反映） -----
const HERO_DESCRIPTIONS_PART1 = {
  "見習いせんし・トマス": "村いちばんの力持ちという理由だけで勇者に選ばれた青年。地図を逆さに持ったまま入口から入ってくる。",
  "かりうど・ヒューイ": "茂みを見ると突っ込まずにいられない狩人。ダンジョンのコケにも頭から飛び込み、毎回ベタベタになって出てくる。",
  "赤い鍛冶屋・ボルト": "陽気な鍛冶屋。魔物の甲羅を見るたびに「いい鉄が取れそうだ」と目を輝かせ、戦闘より素材集めに夢中になる。",
  "緑の弟子・ニコル": "鍛冶屋ボルトの弟子。怖がりで常に師匠の背中に隠れているが、なぜか一番長く生き残る。",
  "青い砲手・ブラスト": "片腕に小型大砲を仕込んだ少年。充填に時間がかかるため、撃つ頃には魔物がどこかへ行っている。",
  "見習い騎士・オスカー": "名門騎士家の三男。家訓を全部暗記しているが、その長さのせいで名乗りの途中に魔物に襲われがち。",
  "道着の拳士・ガンジ": "山ごもり帰りの拳士。修行のしすぎで会話の半分が「押忍」になっており、仲間との意思疎通に難がある。",
  "おてんば姫・フィオナ": "城を抜け出してきた拳法好きの王女。家臣が必死に後を追ってくるため、パーティーが勝手に大所帯になる。",
  "怪力看板娘・ミレイ": "酒樽を片手で運ぶ酒場の看板娘。岩盤も素手で砕けるが、虫系の魔物だけはどうしても触れない。",
  "荒野の拳王・ドルガ": "荒野を一人で歩いてきた無口な拳法家。拳ひとつで岩を割ると豪語するが、実際はけっこう痛がっている。",
  "ちびっこ魔道士・ピコ": "とんがり帽子が体より大きい小さな魔道士。詠唱は完璧だが、帽子で前が見えず明後日の方向へ撃つ。",
  "爆裂魔法使い・ボマリィ": "大爆発の魔法しか覚えていない魔法使い。撃つたびに魔力切れで座り込むため、仲間が交代でおんぶしている。",
  "氷の小妖精・フリル": "自信だけは誰にも負けない氷の妖精。凍らせた魔物の上で胸を張っているうちに、自分も足元から凍っていく。",
  "白魔道士・リリア": "とても優しい白魔道士。回復が早すぎて、仲間は自分が攻撃を受けたことに気づかないまま進んでいく。",
  "義賊・ラッセル": "金持ちからしか盗まないと言い張る義賊。ダンジョンの宝箱が誰の物なのか、ずっと悩んでいる。",
  "宝探し屋・ジャック": "古地図を集めるのが趣味の宝探し屋。地図の九割は偽物だが、残り一割を信じて今日も掘り進む。",
  "忍びの者・カゲマル": "影に溶け込む若き忍者。気配を消すのがうますぎて、仲間にも置いていかれることが多い。",
  "仮面怪盗・ノワール": "黒いマントの怪盗。必ず予告状を出してから侵入するため、魔物たちはいつも準備万端で待ち構えている。",
  "行商人・ポンタ": "大きな背負い袋の行商人。魔物の抜け殻まで値踏みしており、戦闘中も電卓を手放さない。",
  "遊び人・ケロット": "毎日を遊んで暮らす気ままな若者。ダンジョンを巨大な遊び場だと思っており、罠にかかるたびに大喜びする。",
  "吟遊詩人・セレナード": "竪琴を抱えた吟遊詩人。演奏が美しすぎて、味方まで一緒に眠ってしまうのが悩み。",
  "踊り子・ルビア": "情熱的な踊り子。華麗に回りすぎて、自分がどっちを向いているのか分からなくなることがある。",
  "獣使い・ダリオ": "動物に好かれやすい獣使い。コケにまで頬ずりするため、いつも服が緑色に染まっている。",
  "祈りの召喚士・ミナリ": "精霊と心を通わせる召喚士。呼び出した精霊のほうが強いので、本人はいつも後ろで応援している。",
  "錬金術師・アルト": "旅の若き錬金術師。ダンジョンの土を見るたびに成分を分析し始め、なかなか先へ進まない。",
  "竜騎士・ヴァレン": "ジャンプ攻撃が得意な竜騎士。天井の低いダンジョンでは毎回頭をぶつけている。",
  "影の騎士・ノクス": "黒い鎧の騎士。見た目は怖いが中身は誰よりも礼儀正しく、魔物にも名乗ってから斬りかかる。",
  "流れの侍・ゲンサイ": "無口な流浪の侍。格好よく刀を抜くまでに時間がかかり、その間に戦闘が終わっていることがある。",
  "機械工・ギアス": "からくり人形を操る機械工。人形の整備に夢中で、本人は戦場のど真ん中で工具を広げている。",
  "重装歩兵・ガルド": "分厚い鎧の歩兵。鎧が重すぎて一歩進むのに三秒かかるが、そのぶん誰よりも頑丈。",
  "森の弓使い・エルウィン": "森育ちの弓の名手。暗いダンジョンでは的が見えず、勘だけで射っているのに妙に当たる。",
  "鈴の忍者・スズカ": "鈴を鳴らしながら走る忍者。忍ぶ気がまったくないので、魔物にも最初から居場所がバレている。",
  "新米僧侶・ベネット": "まだ修行中の僧侶。呪文を唱える順番を時々間違え、回復のつもりで仲間を光らせるだけで終わる。",
  "魔法剣士・アイリス": "剣に魔法をまとわせて戦う才女。どっちも中途半端と言われるのが嫌で、両方を毎日倍練習している。",
  "大物狩り・ハンス": "巨大な魔物を狩ることに命をかける狩人。倒した後の素材剥ぎ取りに時間をかけすぎて、次の魔物に襲われる。",
  "考古学者・ハワード": "分厚い眼鏡の学者冒険家。遺物を見つけるたびにスケッチを始めるので、進むのがとても遅い。",
  "勇者見習い・ピピン": "勇者に憧れる元気な少年。必殺技の名前を毎日考えているが、技そのものはまだできていない。",
  "聖職者・マリエル": "聖職者なのに攻撃魔法のほうが得意な女性。祈りの言葉がいつのまにか爆発の呪文に変わっている。",
  "二刀の剣士・カイル": "二刀流の若き剣士。両手がふさがっているので、宝箱を開けるたびに剣をいったん床に置く。",
  "赤毛の冒険家・ロッソ": "世界中の迷宮を巡る冒険家。日誌を書くのが趣味だが、内容の半分は食べた物の感想。",
  "無愛想な傭兵・ザイン": "クールを装う傭兵。仲間の話を聞いていないふりをして、実は全部メモしている。",
  "銀髪の黒剣士・ヴェルグ": "長い銀髪をなびかせる孤高の剣士。登場の演出にこだわりすぎて、入口で毎回ポーズを取る。",
  "光の戦士・ルミナ": "光の加護を受けた戦士。全身が少し光っているので、暗いダンジョンでは明かり係として重宝されている。",
  "時を渡る勇者・トキワ": "時を行き来する若き勇者。過去と未来を行き来しすぎて、今日が何曜日か分からなくなっている。"
};
const HERO_DESCRIPTIONS_PART2 = {
  "聖樹の勇者・シルヴァ": "聖なる大樹に選ばれた少年。コケ系の魔物とは妙に気が合い、ついつい話し込んでしまう。",
  "竜殺し・グンター": "竜を倒すことだけを夢見る戦士。ドラゴン以外の魔物には目もくれず、スライムに足を取られて転ぶ。",
  "蒼天の剣聖・アルヴィス": "剣の道を極めた剣聖。見切りが鋭すぎて、落ちてくる水滴まで全部斬ってしまう。",
  "大賢者・オルドリン": "白ひげの大賢者。禁呪を唱えようとするたびに、長すぎる呪文の途中で居眠りしてしまう。",
  "聖女・セラフィナ": "人々に慕われる聖女。祈りの力は本物だが、方向音痴なのでいつも違う通路で祈っている。",
  "伝説の勇者・アストラ": "数々の伝説を残した勇者。武勇伝が長すぎて、仲間は途中から聞き流している。",
  "天空の勇者・ソレイユ": "空の神殿で育った勇者。地下が苦手で、天井が低いとすぐに息苦しそうにする。",
  "幻影の剣士・クロウ": "記憶をなくした剣士。自分の名前すら時々忘れるが、魔王を倒すことだけは覚えている。",
  "寡黙な剣士・リオン": "無口でクールな剣士。本当は寂しがりやで、仲間がはぐれるとすぐに探しに行く。",
  "閃光の剣姫・ライラ": "光の速さで駆ける剣姫。速すぎて、仲間を置き去りにしたまま魔王の前に着いてしまうことがある。",
  "蒼き機甲兵・ゼクス": "鎧と一体化した機甲兵。雨や水に弱く、魔水の多いダンジョンでは歩き方が慎重になる。",
  "紅の機甲剣士・ゼファー": "赤い鎧の機甲剣士。光の刃は格好いいが、充電が切れると普通の棒になる。",
  "宇宙の賞金稼ぎ・ステラ": "全身鎧の賞金稼ぎ。どこから来たのか誰も知らず、兜を脱いだ姿を見た者もいない。",
  "ふわふわ雲の旅人・モコ": "雲に乗って旅する小さな旅人。眠くなると雲ごと地面に降りてきて、その場で昼寝を始める。",
  "黄金の暴君・ゴルディオ": "全身金ぴかの自信家の王。宝石の数を数えるのに夢中で、戦いの合図を聞き逃してばかりいる。",
  "聖剣の王・アルベルト": "聖剣に選ばれた若き王。剣が光るたびに眩しくて、本人も目を細めて戦っている。",
  "焔の錬金術師・グレン": "炎の錬成が得意な錬金術師。湿ったダンジョンでは火がつかず、錬成陣を描き直すたびに気まずい沈黙が流れる。",
  "白狼の魔物狩り・ヴォルク": "白髪の魔物狩り。報酬の交渉が細かく、魔物を倒す前に必ず見積もりを出す。",
  "灰の傭兵教師・グレイ": "元傭兵の教師。戦闘中でも生徒（仲間）の成績をつけていて、評価が辛い。",
  "蒼炎の傭兵・ガイウス": "大剣をかつぐ傭兵団長。腹が減ると力が出ないので、戦闘前には必ず肉を一皿食べる。",
  "若き英雄王・アレン": "仲間思いの若き王。全員の名前と誕生日を覚えていて、魔王城でもお祝いを欠かさない。",
  "怒れる戦神・ドラグノフ": "怒りっぽい戦神。壁を殴って八つ当たりするので、ダンジョンが勝手に広がっていく。",
  "炎の悪魔狩り・ロイド": "陽気な悪魔狩り。決めポーズにこだわって、いつも戦闘を一拍遅らせる。",
  "氷の剣鬼・ヴァイス": "冷たい目をした剣士。ロイドとは昔からのライバルで、ダンジョンでも何かと張り合っている。",
  "港の用心棒・ジン": "人情に厚い港町の用心棒。倒した魔物にもなぜか説教をしてしまう。",
  "気まぐれ剣客・マッド": "どこからともなく現れて勝負を挑んでくる気まぐれな剣客。魔物よりも神出鬼没。",
  "大鎧の少年・アルス": "大きな鎧に身を包んだ心優しい少年。鎧の中に拾った子猫を隠しているのは、兄には内緒。",
  "氷結の魔導師・シエラ": "クールな氷の魔導師。冷え性なので、自分の魔法で寒くなってマフラーを巻いている。",
  "雷剣の老剣士・ライゼン": "雷をまとう老剣士。若い頃の武勇伝を話し始めると止まらず、雷が三回落ちるまで続く。",
  "白銀の聖騎士・セイル": "白銀の鎧の聖騎士。鎧を磨くのが趣味で、泥だらけのダンジョンに来ると露骨に嫌そうな顔をする。",
  "誇り高き戦闘民・ザルド": "誇り高い戦闘民族の王子。負けず嫌いで、コケに負けた日は一晩中修行している。",
  "山育ちの武道家・カズマ": "山で育った天然の武道家。強い相手を見ると目が輝き、魔王にも笑顔で握手を求める。",
  "陽気な冒険船長・ルーク": "陽気な冒険船長。腹が減ると戦えないので、ポケットはいつも干し肉でいっぱい。",
  "方向音痴の剣豪・ゾルト": "刀の腕は一流だが、極度の方向音痴の剣豪。ダンジョンに入るとまず迷子になる。",
  "心優しい剣士・タケル": "鼻が利く心優しい剣士。魔物の気持ちまで匂いで分かってしまい、斬るたびにちょっと泣いている。",
  "余裕の大術師・シン": "余裕たっぷりの術師。強すぎて退屈なので、わざとハンデをつけて戦っている。",
  "城壁の兵士・レオン": "城壁を守ってきた兵士。ロープを使ってダンジョンの天井を跳び回る。",
  "真・伝説の勇者・アステリオン": "あらゆる伝説の頂点に立つ勇者。登場するだけで魔物たちがざわつくが、本人はいたって腰が低い。"
};
const EXTRA_DESCRIPTIONS_PART_A = {
  "天界の最高神・セラフィム": "天界の秩序を守る最高位の天使長…のはずが、部下の天使たちが全員サボっているため自らクレーム処理に出張してきた中間管理職。翼が立派すぎて狭いダンジョンの通路ではカニ歩きになる。",
  "ゴキゲン大王": "どんな場所でも明るく挨拶する万能冒険家。視聴者の数より魔物の数のほうが多くても、まったく気にせず笑顔で進む。",
  "黄金ボイスの長兄": "歌声で仲間を鼓舞する聖騎士。高音を出しすぎてコウモリ系の魔物を呼び寄せてしまうのが悩み。",
  "検証魔導師ラボ": "何でも試してみたい実験好きの魔導師。罠を見つけると必ず自分で踏んで確かめる。",
  "鬼ごっこ団長マッスル": "仲間たちと鬼ごっこをしながらダンジョンを攻略する筋肉自慢の団長。魔物も遊びに誘おうとする。",
  "港町の赤バンダナ": "港町から来た勇者団のリーダー。罰ゲームで来たはずなのに、いつのまにか誰よりも本気になっている。",
  "金ピカ商人ゴルド": "金色の服をまとった大商人。ダンジョンの土地の値段を計算しながら戦い、儲からないと分かると即撤退する。",
  "白マスクの影法師": "白いマスクで素顔を隠した暗殺者。マスクの下が実はとても優しい顔だという噂がある。",
  "流星の風雲児": "勢いだけで突っ走る若きリーダー。作戦会議は三秒で終わる。",
  "真夜中の怪人": "夜になると元気になる謎の怪人。昼間のダンジョンでは常に眠そうにしている。",
  "物申すトゲトゲ男": "とにかく文句を言いたい挑発者。強気な割に引き際が早く、謝る速さはダンジョン一。",
  "包丁使いのシェフ": "包丁一本で戦うシェフ。倒した魔物の調理法をつい考えてしまい、メモ帳がレシピでいっぱい。",
  "はらぺこ姫モグモ": "底なしの胃袋を持つお姫様。コケも水も全部おいしそうに見えている。",
  "怪談探検隊": "怖い話が大好きな探検隊。本物の怪異種に出会うと、全員そろって気絶する。",
  "疾風のドリフト剣士": "スピード自慢の剣士。曲がり角でいつも曲がりきれず、壁に激突してから進む。",
  "冷静実況の策士": "落ち着いた解説が得意な策士。罠を見抜くのは上手だが、仲間が言うことを聞かない。",
  "物知りクイズ賢者": "何でも知っている賢者。魔物の名前をすべて言えるが、出会うと緊張して全部忘れる。",
  "鋼鉄の筋トレ魔神": "筋肉を信じる格闘家。ダンジョンの岩も重りの代わりにしてトレーニングしている。",
  "口笛リズム魔術師": "口から色々な音を出せる魔術師。魔物の鳴き声までまねできるので、仲間によく誤解される。",
  "からくり発明家": "大がかりな装置を作るのが大好きな発明家。完成した頃には戦いが終わっている。",
  "変身メイク術師": "メイクで姿を変える幻術師。湿ったダンジョンが天敵で、常に鏡をチェックしている。",
  "さすらいの旅人": "世界中を旅するバックパッカー。どこでも寝られるのが特技で、ダンジョンでも昼寝を始める。",
  "ひそひそ噂の語り部": "噂話が大好きな語り部。根拠のない話ばかりするが、たまに本当に当たる。",
  "早打ちの射手": "目にも止まらぬ早さで矢を撃つ射手。撃ちすぎて矢がすぐ足りなくなる。",
  "リフォーム職人": "古い建物を直すのが生きがいの職人。魔王城の間取りにも勝手に口を出す。",
  "激辛チャレンジャー": "辛いものを食べると強くなる炎の魔導師。食べすぎてよく倒れる。",
  "鉄道好きの旅人": "時間に正確な長距離走者。一秒でも遅れると落ち込むので、罠にかかると立ち直るまで長い。",
  "二つの言葉の外交官": "どんな相手ともまず話し合おうとする外交官。コケには話が通じないことに毎回驚く。",
  "もふもふ獣使い": "動物が大好きな獣使い。魔物をなでようとして、よくかじられている。",
  "のんびり料理人": "ゆるい料理が得意な錬金術師。材料が足りなくても、なんとなく美味しく仕上げてしまう。",
  "一分勝負の覇王": "短期決戦が信条の拳士。一分を過ぎると急に疲れて動きが鈍くなる。",
  "駆け出しの新人勇者": "冒険を始めたばかりの新人。仲間からの応援があると、急に強くなる。",
  "紅の海賊女帝・スカーレット": "七つの海を股にかけると自称する女海賊。地下ダンジョンでも船長帽を手放さないが、実はかなりの船酔い体質。",
  "白兎の爆弾娘・ラビィ": "ウサギの耳をつけた元気いっぱいの爆破技師。自作の爆弾で壁を吹き飛ばすのが大好きで、たまに自分も煤だらけになる。",
  "白銀の妖狐術師・コハク": "九つの尾を持つ気まぐれな妖狐の術師。イタズラ好きだが仲間思いで、ピンチの時は幻想的な狐火でパーティーを守る。",
  "星屑の清楚聖女・ソラリス": "夜空の星々から力を授かった清らかな聖女。あまりにも眩しい笑顔を向けるため、闇属性の魔物たちは目を細めて後ずさる。",
  "蒼月の斧歌姫・ステラ": "美しい歌声と巨大な戦斧を同時に操る異色の歌姫。軽やかなメロディに乗せて重たい一撃を叩き込むギャップの持ち主。",
  "桜色のエリート巫女・ツバキ": "由緒ある神社のエリート巫女を自称する少女。神聖な御札を操るが、自分の仕掛けた罠に自分が真っ先に引っかかるドジっ子。",
  "深海のゲーマーメイド・ルリ": "深海の宮殿からやってきた内気なメイド。魔物と目を合わせるのは苦手だが、武器を握ると超一流の反射神経を発揮する。",
  "番犬のパン屋拳闘士・ブリオ": "実家のパン屋を手伝いながら拳法を極めた元気娘。驚異的なスタミナを誇り、戦いが長引くほどなぜかテンションが上がっていく。",
  "化け猫のおにぎり幻惑師・タマモ": "いつも大きなおにぎりを頬張っているマイペースな猫又。殺気がまったく感じられないため、トラップすら彼女を素通りしてしまう。",
  "青空の太陽騎士・ヒナタ": "体育会系の爽やかな挨拶がトレードマークの騎士。どんな泥沼にハマっても「いいトレーニングっす！」と笑顔で突き進む。",
  "銀鎧の重装甲団長・ブランカ": "白銀のフルプレートアーマーに身を包んだ怪力団長。巨大なメイスを片手で軽々と振り回すが、中身は乙女チックで優しい性格。",
  "陽炎の精霊弓使い・リーフ": "森の精霊と心を通わせるエルフの弓使い。百発百中の腕前を持つが、ダンジョン内のコケが燃えすぎないかいつも心配している。",
  "跳ね兎の砲撃手・ポップ": "ラビィを慕ってついてきた陽気な砲撃手。大砲の反動でよく後ろに吹っ飛んでいくが、すぐに起き上がって笑い飛ばすタフガイ。",
  "紫紺の天才黒魔導師・ルナリア": "大きな三角帽子をかぶった自称・天才魔導師。魔法の威力は本物だが、大技を放った直後に必ず足をつってうずくまるのが弱点。",
  "鬼灯の二刀流鬼神・カエデ": "二振りの妖刀を華麗に舞わせる鬼族の剣士。戦闘の腕前は達人級だが極度の方向音痴で、気づけばいつも別の通路を歩いている。",
  "天輪の怪力天使・セレス": "天使の輪を輝かせながら、魔法ではなく圧倒的な握力で魔物をねじ伏せるパワー系天使。岩盤すら素手で握り潰す怪力の持ち主。",
  "宵闇の悪魔っ娘・ネム": "悪い悪魔を気取ってダンジョンに乗り込んできた少女。しかし根が真面目すぎるため、ついゴミを拾ったり仲間を回復したりしてしまう。",
  "氷花の氷酒豪エルフ・フロスティ": "涼しげな氷魔法を操る気品あふれるエルフ。腰に下げたお気に入りの水筒（中身は秘密）を一口飲むと、魔法の威力が倍増する。",
  "白獅子のスナイパー・レオナ": "どんな激戦の中でも笑顔を絶やさない百獣の王の狙撃手。ピンチになればなるほど楽しそうに笑いながら的確に急所を撃ち抜く。",
  "道化のサーカス座長・ピエロッタ": "賑やかな音楽とともに現れる旅のサーカス団長。ジャグリングのように爆弾やアイテムを投げまくり、戦場をドタバタ劇場に変える。",
  "深淵の掃除屋シャチ・オルカ": "黒と白の衣装に身を包んだ深海の掃除屋。魔物を綺麗に片付けるのは得意だが、自分自身がお風呂に入ることだけは頑なに拒む。"
};
const EXTRA_DESCRIPTIONS_PART_B = {
  // === 配信者枠（No.136〜144） ===
  "白衣の頭脳派化学者・フラスカ": "白衣を翻して戦場を駆け回る早口の化学者。自作の薬品で味方を強化するが、たまに副作用で全員の髪が爆発することがある。",
  "疾風の忠義侍・ツムギ": "武士道を重んじる礼儀正しい侍の少女。どんな強敵に対しても真っ向勝負を挑み、倒した魔物にも丁寧にお辞儀を欠かさない。",
  "月影の清楚委員長・シズク": "学級委員長のような口調でパーティーを仕切る少女。ポケットに忍ばせた謎のアイテムで、ダンジョンの生態系を予想外の方向へ狂わせる。",
  "夜霧の吸血貴族・クロノ": "高貴なマントを羽織った吸血鬼の貴族。高級回復薬を湯水のように使いながらゴリ押しする現代的な戦法を得意とする。",
  "白雲の癒やし幻影師・ユメ": "穏やかな笑顔と優しい口調で仲間を癒やす幻影師。しかし怒らせると誰よりも容赦ない広範囲魔法を笑顔のまま連発する。",
  "満月の貴族令嬢・ロゼッタ": "縦ロールの髪と扇子がトレードマークのお嬢様。優雅な挨拶とは裏腹に、分厚いダンジョンの壁を力技で粉砕する豪快さを秘めている。",
  "虚空の鋭利剣士・カイト": "鋭い観察眼とキレのあるツッコミで魔物の弱点を暴く学生剣士。戦意を言葉で削りながら、隙を見せた瞬間に鋭い一閃を叩き込む。",
  "不夜城のホスト剣士・ルイ": "華やかなステップと軽快なトークで仲間のテンションを最高潮に引き上げる剣士。ノリと勢いだけでどんなピンチも乗り切ってしまう。",
  "伝説の配信王・ライオネル": "異世界でもマイクとモニターを持ち歩き、魔物と戦いながら見物人と喋り続ける豪快な王。声が大きすぎて、ダンジョンの奥まで響き渡る。",

  // === リスナー・伝説の勇者枠（No.145〜149） ===
  "リスナー": "配信者の後ろをゾロゾロとついてくる一般人の群れ。一人ひとりはスライムにも負けるほど弱いが、数だけは無限に湧いてくるため、人海戦術とコメントの野次だけで魔王軍のメンタルを削り取る。",
  "深淵を断つ者・アルヴァン": "「深淵の底まで断ち切る！」と重厚なセリフで現れる歴戦の英雄。あまりにも深淵を断ち切ることにこだわりすぎて、ダンジョンの水たまりや小さな穴を見つけるたびに全力で剣を振り下ろす。",
  "魔界の征伐者・ゼファル": "「我が光の下に集え！」と神々しいオーラを放つカリスマ勇者。眩しすぎる光のせいでダンジョン内の暗闇がすべて照らし出されてしまい、隠れていた魔物たちが「眩しい！」と目を押さえて逃げていく。",
  "神界の使徒・セラフィナ": "「炎も呪いも無力です」と涼しい顔で状態異常を無効化する鉄壁の使徒。完璧超人に見えるが、実は極度の潔癖症で、ダンジョンの泥沼やコケを踏むとテンションが急降下する。",
  "天上の勇者王・オリオン": "「天上の王として命ずる！」と圧倒的な威厳でダンジョンを制圧する王の中の王。王様すぎて自分では一歩も歩きたがらないため、戦闘以外の移動はすべて部下に神輿を担がせて進軍する。",

  // === 狂乱イベント枠（No.150〜161） ===
  "狂乱のコケ使い": "「右手法が基本だな！よし右だ！」と叫びながら、目が完全にイッてしまっている狂乱の戦士。コケに対する執着が異常で、魔物よりも先にダンジョン中のコケをすべて踏み潰そうと暴れ回る。",
  "狂乱の甲羅騎士": "「隊列を乱すな！」と怒鳴りながら、自分が一番隊列を乱して暴走している重装騎士。亀の甲羅のように硬い装甲を身にまとっているが、一度ひっくり返ると自力では起き上がれない。",
  "狂乱の炎上煽り師": "「どっちに行けばいいんだ…」と迷子になりながらも、口だけは達者でダンジョン内の魔物同士の仲を裂くような悪口を叫び続けるトラブルメーカー。自分が一番迷子になっている自覚はない。",
  "狂乱の大魔導師": "「魔力の流れを感じるわ…」と不気味に微笑みながら、制御不能な超高火力魔法を周囲見境なくぶっ放す暴走魔導師。味方すら巻き込むため、勇者パーティーからも一番近づきたくない存在とされている。",
  "狂乱の暗殺メイド": "「お宝の匂いがするぜ…！」とメイド服の裾を翻しながら物騒なナイフを振り回す狂気のメイド。お掃除と称して魔物もトラップも宝箱もすべて粉微塵に解体してしまう。",
  "狂乱の竜騎士団長": "「聖なる盾がある限り負けん！」と叫びながら、盾で魔物を殴り倒す脳筋スタイルの竜騎士。ジャンプ攻撃の着地地点を毎回間違えて、味方の頭の上に落ちてくるのが悩みの種。",
  "狂乱の爆撃海賊": "「魔王はどこだ？」と目が血走った状態で爆弾を投げまくる危険な海賊。視力が悪すぎて、魔王城の柱やただの岩を「魔王だ！」と勘違いして全力で爆撃し続ける。",
  "狂乱の吸血王": "「手分けして探そう！」と言いつつ、自分だけは一番安全で涼しい日陰の通路を選んで優雅に散歩している吸血鬼の王。夜になると急に元気になり、昼間の分まで暴れ回る。",
  "狂乱の契約悪魔": "「焦らず進みましょう」と丁寧な敬語で喋りながら、戦うたびに勇者たちの寿命やステータスをこっそり契約書で吸い取っている腹黒悪魔。笑顔が一番怖いタイプ。",
  "狂乱のミリオン覇王": "「このダンジョンの構造は見切った！」と豪語しながら、壁をすべて破壊して最短距離を無理やり作り出す暴君。迷路の意味を根本から否定するパワープレイの化身。",
  "狂乱の鏡像勇者": "「魔王の気配がする…」と呟きながら、戦場にいる最強の魔物や勇者の動きをそのままコピーして襲いかかってくる不気味なドッペルゲンガー。たまに自分の動きまでコピーして混乱する。",
  "狂乱の配信神ライオネル": "「このダンジョンの構造は見切った！」と目がバキバキの状態で叫び続ける狂乱モードの配信王。声量が限界突破しており、喋るだけでダンジョンの天井から土砂が崩れ落ちてくる。",

  // === 裏イベント特典枠（No.162〜170） ===
  "狂乱の生態学者・ダウィン": "「焦らず進みましょう」と言いながら、珍種の魔物を見つけると目を輝かせて捕獲網を振り回す狂気の学者。戦闘よりも生態調査とサンプル採取を優先するマッドサイエンティスト。",
  "狂乱の深海提督・ネプチューン": "「隊列を乱すな！」と号令をかけながら、地下ダンジョンに無理やり津波を呼び起こす規格外の提督。水棲系モンスターにとっては恵みの雨だが、他の魔物からするとただの水害である。",
  "狂乱の退魔聖騎士・ミカエル": "「聖なる盾がある限り負けん！」と圧倒的な神聖オーラを放つ大天使級の聖騎士。邪悪な魔分を浄化する力が強すぎて、彼が通ったあとのダンジョンはマイナスイオンあふれる森林浴スポットになる。",
  "大狂乱の竜王スレイヤー・ジーク": "「聖なる盾がある限り負けん！」と竜殺しの大剣を軽々と振り回す伝説の戦士。トカゲ系モンスターの天敵であり、遠くからドラゴンの鳴き声が聞こえただけで目が赤く光り出す。",
  "大狂乱の変異ハンター・クロノス": "「また行き止まりか…」とボヤきながらも、怪異種や凶禍種などの特殊変異個体だけを狙い撃ちにして狩り尽くす冷徹なハンター。図鑑埋めを邪魔する魔物界の天敵。",
  "大狂乱の迷宮攻略王・テセウス": "「へへっ、こっちの道が怪しいな」と野生の勘だけで隠し通路や裏ルートをすべて見破ってしまう迷宮の天敵。どんなに複雑な迷路を作っても、最短ルートで真っ直ぐ魔王の元へたどり着く。",
  "破壊神殺しの反逆勇者・カイン": "「覚悟しろ魔王！」と神すらも恐れぬ殺気を放つ反逆の英雄。禁断合体で生まれた災厄級の魔物と真正面から殴り合って互角以上に渡り合う、バグじみた戦闘力の持ち主。",
  "覚醒・銀河配信神ライオネル（光）": "視聴者（見物衆）たちの膨大なコメントエネルギーを吸収し、黄金のオーラをまとって神の領域へと覚醒した配信王の最終形態。彼の放つ言葉すべてが物理的な光の矢となって魔物を貫く。",
  "真・創世の破壊神（アバター）": "「この程度の迷路、魔法で解析済みよ」と涼しい顔でダンジョンの法則そのものを書き換えてしまう創世神の化身。もはや勇者という枠を超えた存在で、彼が現れるとBGMすら神々しく変化する。",

  // === 新ジョブ・職業勇者枠（No.171〜185） ===
  "エクソシスト": "「まっすぐ進むのが一番効率的よ」とクールに言い放ち、魔分系や堕天種の強化オーラを容赦なく打ち消す退魔のスペシャリスト。職業病で普段の食事にも必ずお清めの塩を振りかける。",
  "モンスターテイマー": "「ここは右に行くべきだったか…？」と方向音痴を発揮しつつも、低レベルの魔物を手懐けて仲間に引き入れてしまう魔物使い。自宅の部屋は飼いきれないスライムで床が抜けかけている。",
  "アルケミスト": "「私はまっすぐ行くわ」と宣言し、ダンジョン内の濃い養分や魔分をフラスコに吸い取って無力化する錬金術師。魔物たちの繁殖を邪魔する厄介な存在だが、たまに調合を失敗して自分が毒状態になる。",
  "ドラグーン": "「いてて！宝箱が噛んだ！？」とミミックに引っかかるお茶目な一面を持ちつつ、空を飛ぶクラウド（雲型）を驚異的なジャンプ力で撃ち落とす対空のエキスパート。",
  "異端審問官": "「ミミックだと！？」と驚きながらも、怪異種がばらまく毒や混乱を「気合と信仰心」だけで完全に無効化する頑固な審問官。胃薬を聖水だと信じ込んで毎日ガブ飲みしている。",
  "見習いせんし": "「魔物どもめ、かかってこい！」と元気よく剣を構える新人戦士。装備はすべて格安の量産品だが、若さと勢いだけで一番最初にダンジョンへ飛び込んでいく勇気あるチャレンジャー。",
  "とうぞく": "「おれは一人で行くぜ！」とカッコよく単独行動を始めるが、だいたい仲間の援護がないまま袋小路でスライムに囲まれて泣きを見るお調子者の盗賊。",
  "まほうつかい": "「計算が狂ったわ…」と眼鏡を直しながら呟く頭脳派の魔法使い。MPの燃費計算は完璧だが、想定外のトラップや突然変異が起きるとパニックになって杖で殴りかかる。",
  "そうりょ": "「みんな、はぐれないでくださいね！」と迷子になりがちなパーティーメンバーを必死にまとめる保護者役。戦闘よりも「勝手な行動をする仲間のケア」で一番MPを消費している。",
  "ゆうしゃ": "「このダンジョンの構造は見切った！覚悟しろ魔王！」と王道のセリフを決める冒険者の代表。バランスよく何でもこなすが、個性豊かな他の勇者たちに囲まれて少し影が薄くなりがちな真面目人間。",
  "騎士団長": "「部下のために」と重い鎧を身にまとい、前線で仲間を守り抜く頼れる指揮官。部下からの信頼は厚いが、鎧が重すぎて一度泥沼にハマると自力で抜け出せないのが弱点。",
  "大魔導士": "「足場がドロドロで進みづらいわ…」と高級なローブの裾が汚れるのを気にしながら歩くベテラン魔導士。広範囲の強力な呪文を操るが、足元のぬかるみにはめっぽう弱い。",
  "聖騎士": "「重厚感」と一言だけ呟くほど、全身を分厚い神聖装甲で固めた鉄壁の守護神。あまりの硬さに魔物の攻撃をほとんど弾き返すが、移動速度がカメ並みに遅い。",
  "けんじゃ": "「焦らず進みましょう」と落ち着いた声で仲間を導く老練な賢者。攻撃魔法も回復魔法も使いこなす万能タイプだが、たまに腰を痛めてその場で休憩を挟むことがある。",
  "ゆうしゃの仲間": "「くっ、足が沼に…！」と毎回のように泥沼やトラップの犠牲になる名もなき冒険者たち。主役の勇者を引き立てるために今日も全力で罠にかかり、ダンジョンの養分となっていく。"
};
const HERO_DESC_PARTS = [EXTRA_DESCRIPTIONS_PART_B, EXTRA_DESCRIPTIONS_PART_A, HERO_DESCRIPTIONS_PART1, HERO_DESCRIPTIONS_PART2];   // 新しく届いたものを先に（同名なら新しい方を優先）
// 表記ゆれ対策：空白・中黒・記号・全角半角の違いを無視して照合（完全一致を優先）
const descNorm = n => String(n || '').normalize('NFKC').replace(/[\s・･\.．·　「」『』（）()]/g, '').toLowerCase();
let DESC_NORM_MAP = null;
const heroDescByName = n => {
  if (!n) return null;
  for (const P of HERO_DESC_PARTS) if (P && P[n]) return P[n];
  if (!DESC_NORM_MAP) { DESC_NORM_MAP = new Map(); for (const P of HERO_DESC_PARTS.slice().reverse()) for (const [k, v] of Object.entries(P || {})) DESC_NORM_MAP.set(descNorm(k), v); }
  return DESC_NORM_MAP.get(descNorm(n)) || null;
};
const funnyDex = id => SAFE_DESC_BY_ID[id] || FUNNY_MONSTER[id] || (typeof dexName === 'function' && !FUNNY_MONSTER[id] ? heroDescByName(dexName(id)) : null) || FUNNY_HERO[id] || null;

// =====================================================================
//  配信者枠（No.32〜60）の完全オリジナル化・合体コメント40件・変異コレクター
// =====================================================================
// いただいたデータ（原文そのまま）
const SAFE_ORIGINAL_ADVENTURERS = [
  { name: "紅の海賊女帝・スカーレット", greeting: "「荒波を越えてお宝をいただきに来たわ！」", desc: "七つの海を股にかけると自称する女海賊。地下ダンジョンでも船長帽を手放さないが、実はかなりの船酔い体質。" },
  { name: "白兎の爆弾娘・ラビィ", greeting: "「特製ニンジン爆弾、発射するぴょん！」", desc: "ウサギの耳をつけた元気いっぱいの爆破技師。自作の爆弾で壁を吹き飛ばすのが大好きで、たまに自分も煤だらけになる。" },
  { name: "白銀の妖狐術師・コハク", greeting: "「コンコン！狐火の術でお相手するわよ！」", desc: "九つの尾を持つ気まぐれな妖狐の術師。イタズラ好きだが仲間思いで、ピンチの時は幻想的な狐火でパーティーを守る。" },
  { name: "星屑の清楚聖女・ソラリス", greeting: "「星の導きが皆さんにありますように！」", desc: "夜空の星々から力を授かった清らかな聖女。あまりにも眩しい笑顔を向けるため、闇属性の魔物たちは目を細めて後ずさる。" },
  { name: "蒼月の斧歌姫・ステラ", greeting: "「私の歌と斧、どっちが欲しいのかしら？」", desc: "美しい歌声と巨大な戦斧を同時に操る異色の歌姫。軽やかなメロディに乗せて重たい一撃を叩き込むギャップの持ち主。" },
  { name: "桜色のエリート巫女・ツバキ", greeting: "「お祓いなら任せるのじゃ！…あれ、転んだ！？」", desc: "由緒ある神社のエリート巫女を自称する少女。神聖な御札を操るが、自分の仕掛けた罠に自分が真っ先に引っかかるドジっ子。" },
  { name: "深海のゲーマーメイド・ルリ", greeting: "「人見知りだけど…戦闘なら負けないよ！」", desc: "深海の宮殿からやってきた内気なメイド。魔物と目を合わせるのは苦手だが、武器を握ると超一流の反射神経を発揮する。" },
  { name: "番犬のパン屋拳闘士・ブリオ", greeting: "「焼きたてパンのパワーで殴り飛ばすよ！」", desc: "実家のパン屋を手伝いながら拳法を極めた元気娘。驚異的なスタミナを誇り、戦いが長引くほどなぜかテンションが上がっていく。" },
  { name: "化け猫のおにぎり幻惑師・タマモ", greeting: "「もぐもぐ…おにぎり食べたら本気出すにゃ」", desc: "いつも大きなおにぎりを頬張っているマイペースな猫又。殺気がまったく感じられないため、トラップすら彼女を素通りしてしまう。" },
  { name: "青空の太陽騎士・ヒナタ", greeting: "「ちわっす！太陽パワーで突撃っす！」", desc: "体育会系の爽やかな挨拶がトレードマークの騎士。どんな泥沼にハマっても「いいトレーニングっす！」と笑顔で突き進む。" },
  { name: "銀鎧の重装甲団長・ブランカ", greeting: "「この盾とメイスで、みんなを守り抜きます！」", desc: "白銀のフルプレートアーマーに身を包んだ怪力団長。巨大なメイスを片手で軽々と振り回すが、中身は乙女チックで優しい性格。" },
  { name: "陽炎の精霊弓使い・リーフ", greeting: "「炎の精霊よ、私の矢に宿りなさい！」", desc: "森の精霊と心を通わせるエルフの弓使い。百発百中の腕前を持つが、ダンジョン内のコケが燃えすぎないかいつも心配している。" },
  { name: "跳ね兎の砲撃手・ポップ", greeting: "「親分に続いてド派手にぶっ放すぜ！」", desc: "ラビィを慕ってついてきた陽気な砲撃手。大砲の反動でよく後ろに吹っ飛んでいくが、すぐに起き上がって笑い飛ばすタフガイ。" },
  { name: "紫紺の天才黒魔導師・ルナリア", greeting: "「天才の魔法、とくと味わいなさい！」", desc: "大きな三角帽子をかぶった自称・天才魔導師。魔法の威力は本物だが、大技を放った直後に必ず足をつってうずくまるのが弱点。" },
  { name: "鬼灯の二刀流鬼神・カエデ", greeting: "「鬼神の二刀流、見切れるかのう？」", desc: "二振りの妖刀を華麗に舞わせる鬼族の剣士。戦闘の腕前は達人級だが極度の方向音痴で、気づけばいつも別の通路を歩いている。" },
  { name: "天輪の怪力天使・セレス", greeting: "「握力なら誰にも負けません！おりゃあ！」", desc: "天使の輪を輝かせながら、魔法ではなく圧倒的な握力で魔物をねじ伏せるパワー系天使。岩盤すら素手で握り潰す怪力の持ち主。" },
  { name: "宵闇の悪魔っ娘・ネム", greeting: "「悪魔の恐ろしさ、思い知らせてやるんだから！」", desc: "悪い悪魔を気取ってダンジョンに乗り込んできた少女。しかし根が真面目すぎるため、ついゴミを拾ったり仲間を回復したりしてしまう。" },
  { name: "氷花の氷酒豪エルフ・フロスティ", greeting: "「氷の魔法で、まとめて凍らせてあげますわ」", desc: "涼しげな氷魔法を操る気品あふれるエルフ。腰に下げたお気に入りの水筒（中身は秘密）を一口飲むと、魔法の威力が倍増する。" },
  { name: "白獅子のスナイパー・レオナ", greeting: "「狙った獲物は逃がさないよ〜」", desc: "どんな激戦の中でも笑顔を絶やさない百獣の王の狙撃手。ピンチになればなるほど楽しそうに笑いながら的確に急所を撃ち抜く。" },
  { name: "道化のサーカス座長・ピエロッタ", greeting: "「さあさあ、夢のサーカス開演の時間だ！」", desc: "賑やかな音楽とともに現れる旅のサーカス団長。ジャグリングのように爆弾やアイテムを投げまくり、戦場をドタバタ劇場に変える。" },
  { name: "深淵の掃除屋シャチ・オルカ", greeting: "「お掃除の時間ですよ〜！綺麗にしましょ！」", desc: "黒と白の衣装に身を包んだ深海の掃除屋。魔物を綺麗に片付けるのは得意だが、自分自身がお風呂に入ることだけは頑なに拒む。" },
  { name: "白衣の頭脳派化学者・フラスカ", greeting: "「新開発の特製ポーション、試してみます？」", desc: "白衣を翻して戦場を駆け回る早口の化学者。自作の薬品で味方を強化するが、たまに副作用で全員の髪が爆発することがある。" },
  { name: "疾風の忠義侍・ツムギ", greeting: "「拙者がお守りいたす！いざ尋常に勝負！」", desc: "武士道を重んじる礼儀正しい侍の少女。どんな強敵に対しても真っ向勝負を挑み、倒した魔物にも丁寧にお辞儀を欠かさない。" },
  { name: "月影の清楚委員長・シズク", greeting: "「起立！気をつけ！ダンジョン攻略を始めます！」", desc: "学級委員長のような口調でパーティーを仕切る少女。ポケットに忍ばせた謎のアイテムで、ダンジョンの生態系を予想外の方向へ狂わせる。" },
  { name: "夜霧の吸血貴族・クロノ", greeting: "「ふっ、財力と魔力の違いを見せてやろう」", desc: "高貴なマントを羽織った吸血鬼の貴族。高級回復薬を湯水のように使いながらゴリ押しする現代的な戦法を得意とする。" },
  { name: "白雲の癒やし幻影師・ユメ", greeting: "「こんにちは〜、のんびり倒しちゃおうか」", desc: "穏やかな笑顔と優しい口調で仲間を癒やす幻影師。しかし怒らせると誰よりも容赦ない広範囲魔法を笑顔のまま連発する。" },
  { name: "満月の貴族令嬢・ロゼッタ", greeting: "「皆様〜！お上品に攻略いたしますわよ〜！」", desc: "縦ロールの髪と扇子がトレードマークのお嬢様。優雅な挨拶とは裏腹に、分厚いダンジョンの壁を力技で粉砕する豪快さを秘めている。" },
  { name: "虚空の鋭利剣士・カイト", greeting: "「その戦法、すべて論理的に破綻しているよ」", desc: "鋭い観察眼とキレのあるツッコミで魔物の弱点を暴く学生剣士。戦意を言葉で削りながら、隙を見せた瞬間に鋭い一閃を叩き込む。" },
  { name: "不夜城のホスト剣士・ルイ", greeting: "「最高のパーティーにしようぜ！盛り上がっていこう！」", desc: "華やかなステップと軽快なトークで仲間のテンションを最高潮に引き上げる剣士。ノリと勢いだけでどんなピンチも乗り切ってしまう。" }
];
const ADDITIONAL_FUSION_COMMENTS = [
  "禁断の扉が開いたな…！",
  "これもうラスボスだろｗｗｗ",
  "画面の圧がすごすぎる",
  "生態系の頂点爆誕！！",
  "合体演出カッコよすぎて鳥肌",
  "魔王軍の本気きたあああ！",
  "こんなの勝てるわけねえだろｗ",
  "悪魔合体成功おめでとう！",
  "オーラの色がヤバすぎる",
  "神話級のモンスター降臨！！",
  "勇者たち逃げろおおお！",
  "最強の矛と盾が合わさったな",
  "奇跡の配合きたこれ！！",
  "この瞬間を待っていたんだ",
  "図鑑の枠が虹色に輝いてるｗ",
  "バランスブレイカー誕生で草",
  "伝説の目撃者になれて幸せです",
  "もはや災害レベルでワロタ",
  "これぞダンジョン運営の醍醐味",
  "切り抜きサムネ確定の瞬間"
];
// 実在の配信者の名前（姓・名）がそのまま残っている部分だけ、オリジナルの名前に置き換える（あいさつ・説明文はいただいた原文のまま）
const SAFE_NAME_FIX = {
};
const SAFE_LINES_EXTRA = ['行くよ！魔王を連れ出すまで止まらない！', 'まだまだ、ここからが本番！', 'くっ…みんな、あとは頼んだ…！'];
const SAFE_DESC_BY_ID = {};
const SAFE_RENAME = {};                                       // 旧名 → 新名（コンボのメンバー名などの付け替え用）
SAFE_ORIGINAL_ADVENTURERS.forEach((a, i) => {
  const no = 32 + i, d = STREAMER_DATA.find(o => o.no === no); if (!d) return;
  const id = streamId(no), name = SAFE_NAME_FIX[a.name] || a.name, greet = a.greeting.replace(/^「|」$/g, '');
  SAFE_RENAME[d.name] = name;
  d.name = name; d.lines = [greet, ...SAFE_LINES_EXTRA];
  if (HERO_TYPES[id]) { HERO_TYPES[id].name = name; HERO_TYPES[id].sname = name; }
  RANK_TITLES[id] = [name, `覚醒・${name}`, `真・${name}`];
  const dx = DEX.find(o => o.id === id); if (dx) dx.text = d.lines.map(l => `「${l}」`).join('');
  SAFE_DESC_BY_ID[id] = a.desc;
});
// コンボのメンバー名・説明文を新しい名前へ
if (typeof KINGDOM_COMBOS !== 'undefined') for (const c of KINGDOM_COMBOS) {
  c.members = c.members.map(n => SAFE_RENAME[n] || n);
  for (const [o, n] of Object.entries(SAFE_RENAME)) { if (c.raw) c.raw = c.raw.split(o).join(n); }
}
// 応援コメントの中の実在の決め台詞を外す
if (typeof STREAM_FAN !== 'undefined') { const R = { '巫女さんマグマだ！': '巫女さんマグマだ！', '拳闘士頑張れ！': '拳闘士頑張れ！', 'お嬢様お上品ですわ〜！': 'お嬢様お上品ですわ〜！', '満月お嬢様最高ですわ！': 'お嬢様最高ですわ！' }; for (let i = 0; i < STREAM_FAN.length; i++) if (R[STREAM_FAN[i]]) STREAM_FAN[i] = R[STREAM_FAN[i]]; }
// 合体・特殊変異の時に流れるコメント（既存20件＋追加20件＝40件）
const FUSION_DM_POOL = [...(DM_VIEWER.fusion || []), ...(DM_VIEWER.mutant || []), ...(DM_VIEWER.sss || []), ...(DM_VIEWER.evolve || []).slice(0, 4), ...ADDITIONAL_FUSION_COMMENTS];
function fusionComments(n = 4) { for (let i = 0; i < n; i++) dmPush(FUSION_DM_POOL[rnd(FUSION_DM_POOL.length)], ['#ffd84a', '#ff9ad8', '#8ad8ff', '#ffffff'][i % 4], i === 0 ? 1 : 0, 'viewer', true); }

// =====================================================================
//  本家仕様の生態系（段階②）
//  ・魔分ブロック：魔分60〜99＝エレメント／100〜499＝リリス／500以上＝ドラゴン（1〜59は魔物が生まれず、魔分が漂うだけ）
//  ・エレメント系（Lv10）：コケのように這い回り、土の魔分を吸ってLv5まで自然に進化。Lv6以上はステージクリア時に掘りパワーで進化
//  ・スケルトン系（Lv7）：倒れた勇者の骨をつつくと生まれる。エレメントを吸収した時だけ進化し、吸収した場所に魔法陣が刻まれる
//  ・デーモン系（Lv10）：魔法陣の悪魔召喚でだけ生まれる
//  ・ドラゴン系（Lv10）：横にだけゆっくり歩き、勇者を食べる。食べた後につつくと卵になり、食べた数だけLvが上がって生まれ変わる
//  ・リザードマン系（Lv10）：養分Lv3の土から生まれる別系統（ドラゴンにはならない）
//  ・リリス系（Lv10）：遠距離攻撃だけ。7マス先の勇者を感知し、0.5秒ごとに魔力弾。弾は勇者か壁に当たるまで飛び続ける
// =====================================================================
const HONKE = {
  mana: { elem: 60, lilith: 100, dragon: 500 },   // 魔分ブロックの濃度しきい値（本家の10分の1スケール：エレメント6〜9・リリス10〜49・ドラゴン50以上）
  elemNatMax: 5, elemAbsorb: 30,   /* 自然進化を3分の1に（10→30回） */                   // エレメントが自然に進化できる上限Lvと、1段階に必要な魔分の吸収回数
  boneCost: 0, boneLife: 240,                      // 骨をつつくのに掘りパワーは使わない                      // 骨をつつく掘りパワー・骨が残る秒数
  skelMax: 7,
  dragonEatHp: 0.35, dragonEatCd: 2.5, dragonEggTime: 4,   // HP35%以下の隣の勇者を丸のみ・卵から生まれ変わるまでの秒数
  lilithSense: 7, lilithInt: 0.5, lilithSpeed: 7, lilithDmg: 0.6,   // 感知マス・発射間隔・弾の速さ（マス/秒）・1発の威力（攻撃力に対する倍率）
  clearEvoCost: lv => 10 + lv * 10,                // クリア時進化の掘りパワー（今のLv×10＋10）
  lv8: { atk: 2.0, hp: 1.5, scatter: 14 },         // コケ・エレメントLv8以上：攻撃2倍・HP1.5倍・歩くたび養分（魔分）を撒く
  dragonBlocks: 2, dragonBlkFrom: 0.55,            // 1マップあたりの白黒ドラゴンブロック（下の方45%にだけ・2個）
};
(function buildHonkeLines() {
  const L = {
    element: { name: 'エレメント系', from: '魔分60〜99の魔分ブロック', gr: 1.35, bigFrom: 5,
      ids: ['element', 'hielement', 'wisp', 'spirit', 'granelement', 'arcelement', 'aether', 'nova', 'seireiou', 'genso'],
      names: ['エレメント', 'ハイエレメント', 'ウィスプ', 'スピリット', 'グランエレメント', 'アークエレメント', 'エーテル', 'ノヴァ', '精霊王', '元素神'],
      base: { hp: 40, atk: 9, atkInt: 1.6, moveInt: 0.9, hungerDecay: 0.8, cap: 40, manaEater: true, manaDrop: 3, range: 3, areaAtk: true, mossMove: true } },
    skel: { name: 'スケルトン系', from: '勇者の骨', gr: 1.45, bigFrom: 4,
      ids: ['skel', 'deathknight', 'dullahan', 'lich', 'boneking', 'shinigami', 'meiou'],
      names: ['スケルトン', 'デスナイト', 'デュラハン', 'リッチ', 'ボーンキング', '死神', '冥王'],
      base: { hp: 80, atk: 12, atkInt: 0.8, moveInt: 0.7, hungerDecay: 0.6, cap: 30, manaEater: true, manaDrop: 2, elemHunter: true } },
    mana: { name: 'デーモン系', from: '魔法陣（悪魔召喚）', gr: 1.35, bigFrom: 4,
      ids: ['mimp', 'gargoyle', 'lesserdemon', 'demonlord', 'greaterdemon', 'archdemon', 'satan', 'lucifer', 'azathoth', 'abyssgod'],
      names: ['インプ', 'ガーゴイル', 'レッサーデーモン', 'デーモンロード', 'グレーターデーモン', 'アークデーモン', 'サタン', 'ルシファー', 'アザトース', '深淵の魔王神'],
      base: { hp: 90, atk: 10, atkInt: 1.0, moveInt: 0.7, hungerDecay: 0.8, cap: 40, manaEater: true, manaDrop: 4 } },
    dragon: { name: 'ドラゴン系', from: '魔分500以上の魔分ブロック', gr: 1.3, bigFrom: 1,
      ids: ['dragon', 'wyvern', 'salamander', 'reddragon', 'blackdragon', 'ancientdragon', 'holydragon', 'bahamut', 'tiamat', 'ouroboros'],
      names: ['ドラゴン', 'ワイバーン', 'サラマンダー', 'レッドドラゴン', 'ブラックドラゴン', 'エンシェントドラゴン', 'ホーリードラゴン', 'バハムート', 'ティアマト', '創世竜ウロボロス'],
      base: { hp: 300, atk: 24, atkInt: 1.1, moveInt: 1.4, hungerDecay: 0, cap: 6, horiz: true, heroEater: true, manaDrop: 6 } },
    lizard: { name: 'リザードマン系', from: '養分Lv3の土', gr: 1.35, bigFrom: 4,
      ids: ['lizard', 'lizardman', 'lizknight', 'lizberserk', 'basilisk', 'komodo', 'lizgeneral', 'dragonewt', 'ryuujin', 'lizgod'],
      names: ['トカゲおとこ', 'リザードマン', 'リザードナイト', 'リザードバーサーカー', 'バジリスク', 'コモドキング', 'リザード将軍', 'ドラゴニュート', '竜人王', '蜥蜴神'],
      base: { hp: 100, atk: 16, atkInt: 0.8, moveInt: 0.5, hungerDecay: 1.6, cap: 40, carn: true, breeds: true } },
    lilith: { name: 'リリス系', from: '魔分100〜499の魔分ブロック', gr: 1.35, bigFrom: 5,
      ids: ['lilith', 'succubus', 'nightmare', 'vampire', 'lamia', 'yamajo', 'tsukikage', 'yoiyami', 'hecate', 'shinso'],
      names: ['リリス', 'サキュバス', 'ナイトメア', 'ヴァンパイア', 'ラミア', '夜魔の女王', '月影の魔女', '宵闇の女帝', '魔女神ヘカテー', '真祖リリス'],
      base: { hp: 50, atk: 10, atkInt: 0.5, moveInt: 0.6, hungerDecay: 0.8, cap: 30, manaEater: true, manaDrop: 3, range: 1, shooter: true } },
  };
  for (const g in L) {
    const d = L[g];
    d.ids.forEach((id, i) => {
      const k = Math.pow(d.gr, i);
      MONSTERS[id] = { ...d.base, name: d.names[i], hp: Math.round(d.base.hp * k), atk: Math.round(d.base.atk * k * 10) / 10, lvl: i + 1, group: g, big: i + 1 >= d.bigFrom };
      if (g === 'skel' && i >= 1) MONSTERS[id].def = 0.7;            // デスナイト以降は盾で受ける
    });
    const fixed = g !== 'mana' && g !== 'lizard' && g !== 'element' && g !== 'lilith' && g !== 'dragon';   // ドラゴンもクリア後の強化画面でレベルアップできる   // 強化画面で上げない系統（本家仕様の成長だけで進化）。エレメントは強化画面で上げられる
    EVO[g] = { ...(EVO[g] || {}), name: d.name, from: d.from, tree: d.ids.slice(), fixed };
    // つつき進化：エレメント・スケルトン・ドラゴンは本家仕様の進化だけ（つついても進化しない）
    d.ids.forEach((id, i) => { if ((!fixed || g === 'dragon') && g !== 'element' && i < d.ids.length - 1) MUTATIONS[id] = { cost: 15 + i * 10, to: [d.ids[i + 1]] }; else delete MUTATIONS[id]; });
  }
  // リリス系はつつき進化あり（強化画面でも上げられる）
  L.lilith.ids.forEach((id, i) => { if (i < 9) MUTATIONS[id] = { cost: 20 + i * 10, to: [L.lilith.ids[i + 1]] }; });
  MUTATIONS.moss.to = MUTATIONS.moss.to.filter(k => MONSTERS[k]);
  Object.assign(GROUP_CAP, { element: 40, skel: 30, dragon: 6, lilith: 30 });
  Object.assign(CROWD, { element: 30, skel: 99, dragon: 99, lilith: 99 });
  Object.assign(GROUP_NAMES, { mana: 'デーモン系（魔法陣から）', lizard: 'リザードマン系', element: 'エレメント系', skel: 'スケルトン系', dragon: 'ドラゴン系', lilith: 'リリス系' });
  Object.assign(FUSION.passive, { element: '歩くだけで周りの土に魔分を撒き散らす', skel: '周囲2マスの勇者の攻撃力を下げる', dragon: '攻撃が周囲1マスの範囲攻撃になる', lilith: '魔力弾が2発同時になる' });
  // 悪魔召喚のランク名と呼ばれる悪魔をそろえる（インプ級＝インプ … 魔王級＝深淵の魔王神）
  [0, 1, 2, 4, 9].forEach((idx, i) => { CIRCLE_RANKS[i].idx = idx; CIRCLE_RANKS[i].need = [30, 150, 400, 700, 1000][i]; });   // 必要な魔分：30/150/400/700/1000（Lv10は魔分1000＝最大の時だけ）
})();
// 追加の禁断合体（5種）：ドラゴン・スケルトン・リリスの系統が出そろってから作る
(function addFusionBeasts2() {
  const top = g => MONSTERS[EVO[g].tree[EVO[g].tree.length - 1]];
  const make = (id, g, base, hpK, atkK, extra) => { MONSTERS[id] = { ...base, hp: Math.round(base.hp * hpK), atk: Math.round(base.atk * atkK), lvl: 10, group: g, side: true, forbidden: true, big: true, breeds: false, hungerDecay: 0, life: 0, ...extra }; delete MONSTERS[id].skill; };
  make('kokuryuou', 'dragon', top('dragon'), 2.4, 1.8, { name: '冥府の黒竜王', hellRow: 8 });                       // 獄炎の横薙ぎ
  make('boneemperor', 'skel', top('skel'), 2.5, 1.5, { name: '骸骨皇帝', raiseDead: 6 });   // 不死の軍勢
  make('gaia', 'turtle', top('turtle'), 3.0, 1.2, { name: '大地母神ガイア', mountain: true });                       // 動かぬ山
  make('nightqueen', 'lilith', top('lilith'), 2.0, 2.0, { name: '夜の女帝ノクス', drain: 0.5 });                    // 吸血の接吻
  make('mushikou', 'bug', top('bug'), 2.0, 1.6, { name: '蟲皇ベルゼブブ', areaAtk: true, glutton: true });          // 食い尽くし
})();
// 系統ツリーのi段目（ツリーの長さが10未満の系統でも範囲外にならない）
function treeAt(g, i) { const t = EVO[g] && EVO[g].tree; return t ? t[Math.max(0, Math.min(t.length - 1, i))] : null; }
// 特技（能動スキル）：新しい系統の分
const _honkeActive = activeSkills;
activeSkills = function (g, lv) {
  if (g === 'dragon') { const a = []; if (lv >= 9) a.push('meteorBreath'); if (lv >= 5) a.push('megaflare'); a.push('breath'); return a; }
  if (g === 'skel') { const a = []; if (lv >= 5) a.push('laser'); if (lv >= 3) a.push('guard'); return a; }
  if (g === 'element' || g === 'lilith') return [];
  return _honkeActive(g, lv);
};
const _honkeSkillText = skillText;
skillText = function (g, lv) {
  const T = {
    element: ['土の魔分を吸って這い回る。射程3の範囲魔法', '魔分を吸うほど成長（Lv5まで自然に進化）', '魔分を吸うほど成長（Lv5まで自然に進化）', '魔分を吸うほど成長（Lv5まで自然に進化）', '自然進化の上限。ここから先は強化画面で掘りパワーを使って進化',
              'クリア時に掘りパワーで進化', 'クリア時に掘りパワーで進化', '【戦闘特化】攻撃2倍・HP1.5倍＋歩くたび魔分を撒く', '【戦闘特化】攻撃2倍・HP1.5倍＋歩くたび魔分を撒く', '【戦闘特化】攻撃2倍・HP1.5倍＋歩くたび魔分を撒く'],
    skel: ['勇者の骨から生まれる。エレメントを吸収した時だけ進化', '盾で受ける（ダメージ30%カット）', '鉄壁ガード＆挑発', '鉄壁ガード＆挑発', '貫通レーザー＋呪い', '貫通レーザー＋呪い', '貫通レーザー＋呪い（最終形態）'],
    dragon: ['横にだけゆっくり歩く。上下には攻撃できない。左右の炎ブレス（直線6マス）。HP35%以下の勇者を丸のみ。トカゲ・ムシ・スケルトンも食べる', '炎ブレス＋勇者を丸のみ', '炎ブレス＋勇者を丸のみ', '炎ブレス＋勇者を丸のみ', '広角メガブレイズ（扇状5マス）＋丸のみ',
             '広角メガブレイズ＋丸のみ', '広角メガブレイズ＋丸のみ', '広角メガブレイズ＋丸のみ', '超広範囲メテオブレス＋丸のみ', '超広範囲メテオブレス＋丸のみ（最終形態）'],
    lilith: ['7マス先の勇者を感知し、0.5秒ごとに魔力弾。弾は勇者か壁に当たるまで消えない（近接攻撃はしない）。エレメントを2体食べると分裂する'],
  }[g];
  if (T) return T[Math.min(T.length - 1, lv - 1)];
  if (g === 'mana') return _honkeSkillText(g, lv) + '／リリスとエレメントを食べて満腹になる';
  return _honkeSkillText(g, lv);
};
for (const g of ['element', 'skel', 'dragon', 'lilith', 'mana', 'lizard']) EVO[g].skills = EVO[g].tree.map((_, i) => skillText(g, i + 1));
// ----- 図鑑：誕生条件と解説 -----
const HONKE_DEX_TEXT = {
  hielement: '魔分をたらふく吸って一回り大きくなったエレメント。光がまぶしくなったぶん、勇者にすぐ見つかる。',
  wisp: '青白くゆらめく鬼火のようなエレメント。ふらふら漂っているだけなのに、なぜか通路の真ん中に陣取る。',
  spirit: '意思を持ちはじめた魔力の精。スケルトンの姿を見ると少しだけ逃げ足が速くなる（気がする）。',
  granelement: '自然に育つエレメントの到達点。ここから先は破壊神の掘りパワーがなければ大きくなれない。',
  arcelement: '破壊神の力を受けて殻を破ったエレメント。魔力の弧がいつも体のまわりを回っている。',
  aether: '空気そのものが魔力に変わった存在。近くにいるだけで勇者の髪の毛が逆立つ。',
  nova: '小さな星のように輝くエレメント。歩いた跡の土がうっすら紫色に染まっていく。',
  seireiou: '精霊たちの王。戦いになると急に本気を出し、魔分を撒き散らしながら勇者を押し返す。',
  genso: '元素そのものの神。本人はただ這い回っているだけのつもりだが、周りの土がどんどん豊かになる。',
  boneking: '骨の王冠をかぶったスケルトンの親玉。王冠も骨なので、ときどき自分の頭と区別がつかなくなる。',
  shinigami: '大鎌を持った死の使い。エレメントを吸うたびに鎌の刃が少しずつ伸びている。',
  meiou: '冥界を治めるスケルトンの終着点。勇者の骨を見つけると、昔の自分を思い出して少ししんみりする。',
  blackdragon: '黒い鱗に覆われた竜。暗い通路では目だけが光って見えるので、勇者がよく悲鳴を上げる。',
  holydragon: '白く輝く聖なる竜。勇者を食べるたびに「いただきます」と言うので、妙に礼儀正しい。',
  succubus: '甘い声で勇者を惑わす夢魔。魔力弾にはハートの形をつけているが、当たると普通に痛い。',
  nightmare: '悪夢を運ぶ魔女。遠くの勇者を見つけると、目を細めて弾をまっすぐ撃ち込む。',
  vampire: '夜の貴族。魔分を血の代わりにすすって生きている。日の当たらないダンジョンは天国。',
  lamia: '蛇の下半身を持つ魔女。じっと待ち伏せて、通路の向こうまで魔力弾を通す名手。',
  yamajo: '夜の魔物たちを従える女王。弾幕の美しさにこだわりがあり、外すと少し不機嫌になる。',
  tsukikage: '月の影から生まれた魔女。壁に当たるまで消えない弾は、月光のように静かに飛ぶ。',
  yoiyami: '宵闇の帝国を名乗る魔女。七マス先の気配も逃さず、近づかれる前に撃ち落とす。',
  hecate: '魔女たちの神。魔力弾の一発一発が、ほかの魔女の全力より重いと噂されている。',
  shinso: 'すべてのリリスの始まりとされる真祖。遠くからでも勇者の足音を数えている。',
  lizknight: '鎧と盾を身につけたリザードマン。ムシを食べたあとは、きちんと口をぬぐってから戦う。',
  lizberserk: '怒ると止まらないリザードマン。しっぽで床を叩いて気合いを入れるのが癖。',
  basilisk: '鋭い目つきのトカゲの戦士。にらまれた勇者は足がすくむ……と本人は思っている。',
  komodo: '巨体のトカゲの王。のっそり歩くが、ムシを見つけた時だけ異常に素早い。',
  lizgeneral: 'リザードマン軍団の将軍。号令をかける声が大きすぎて、ムシが逃げてしまうのが悩み。',
  dragonewt: '竜の血を引くと言い張るトカゲの戦士。ドラゴンには一度もなれたことがない。',
  ryuujin: '竜人の王。ムシしか食べない質素な暮らしを、なぜか誇りにしている。',
  lizgod: 'トカゲの神。しっぽが切れてもすぐ生えるので、勇者はどこを斬ればいいか迷う。',
  mimp: '魔法陣から一番最初に呼ばれる小さな悪魔。いたずら好きで、勇者の靴ひもをほどいて回る。',
  gargoyle: '石の翼を持つ悪魔。普段は像のふりをしているが、くしゃみで正体がばれる。',
  lesserdemon: '下級とはいえ立派な悪魔。上司のデーモンロードに頭が上がらない。',
  greaterdemon: '上位の悪魔。魔法陣にたっぷり魔分がたまっていないと呼び出しに応じない、こだわり派。',
};
(function honkeDex() {
  const line = (g, i) => {
    const lv = i + 1;
    if (g === 'element') return lv === 1 ? '魔分60〜99の魔分ブロックを掘る' : lv <= HONKE.elemNatMax ? `エレメント系Lv${lv - 1}が土の魔分を吸って自然に進化／強化画面でエレメント系をLv${lv}にする` : `強化画面でエレメント系をLv${lv}にする`;
    if (g === 'skel') return lv === 1 ? '勇者が倒れた跡の骨をツルハシでつつく' : `スケルトン系Lv${lv - 1}がエレメントを吸収して進化`;
    if (g === 'dragon') return lv === 1 ? '魔分500以上の魔分ブロックを掘る' : `ドラゴン系Lv${lv - 1}をつつき進化（掘りパワー）／ステージクリア時に掘りパワーで進化（進化後は、魔分500以上のブロックからこのLvで生まれる）`;
    if (g === 'lilith') return lv <= 4 ? `魔分${lv * 100}〜${lv * 100 + 99}の魔分ブロックを掘る${lv > 1 ? `／Lv${lv - 1}をつつく` : ''}` : `リリス系Lv${lv - 1}をつつく`;
    if (g === 'mana') { const r = CIRCLE_RANKS.find(R => R.idx === i); return `魔法陣の悪魔召喚${r ? `（${r.name}）` : ''}${lv > 1 ? `／デーモン系Lv${lv - 1}をつつき進化（掘りパワー）／ステージクリア時に掘りパワーで進化（進化後は、魔分の少ない魔法陣からもこのLvで呼ばれる）` : ''}`; }
    if (g === 'lizard') return lv === 1 ? 'リザードマン系Lv1で養分Lv3の土を掘る' : `リザードマン系Lv${lv}で養分Lv3の土を掘る／Lv${lv - 1}をつつく／合体進化`;
    return '';
  };
  const TXT = {
    element: 'ふわふわ浮かぶ魔力の塊。コケのようにのんびり這い回りながら土の魔分を吸い、吸った分だけ育つ。スケルトンに見つかると吸い込まれてしまう。',
    skel: '倒れた勇者の骨をツルハシでつついたら起き上がった骨の戦士。エレメントを吸い込んだ時だけ強くなり、吸い込んだ跡には魔法陣が残る。',
    dragon: '魔分がとびきり濃いブロックから生まれる本物の竜。横にしか歩けないが、弱った勇者を丸のみにする。強くなるのは破壊神がつついた時と、ステージをクリアした時だけという、意外と他力本願な生き物。',
    lilith: '離れた所から魔力の弾を撃ってくる夜の魔女。7マス先の勇者まで感知し、弾は勇者か壁に当たるまで飛び続ける。近づかれても殴り合いはしない主義。',
    lizard: 'ダンジョンの用心棒。ムシを数匹平らげると気が大きくなって増える。勇者が来ると食事を放り出して駆けつける、意外と仕事熱心な男。',
  };
  for (const g of ['element', 'skel', 'dragon', 'lilith', 'mana', 'lizard']) EVO[g].tree.forEach((id, i) => {
    const j = DEX.findIndex(d => d.id === id);
    const text = (i === 0 && TXT[g]) || (j >= 0 && DEX[j].text) || HONKE_DEX_TEXT[id] || EVO_DEX_TEXT[id] || '';
    const e = { id, kind: 'monster', cond: line(g, i), text };
    if (j >= 0) DEX[j] = { ...DEX[j], ...e }; else DEX.splice(DEX.findIndex(d => d.kind === 'trap'), 0, e);
  });
  // 旧仕様の亜種：リリスは独立した系統に。エレメンタルはデーモン系Lv8以上で魔分250〜499のブロックから
  delete SIDE_SPAWN.lilith;
  SIDE_SPAWN.elemental = { need: ['mana', 7], text: 'デーモン系Lv8以上で魔分250〜499の魔分ブロックを掘る（30%）' };
  const el = DEX.find(d => d.id === 'elemental'); if (el) el.cond = SIDE_SPAWN.elemental.text;
  SIDE_SKILL.lilith = skillText('lilith', 1);
  if (MONSTERS.elemental) MONSTERS.elemental.group = 'element';
})();

// =====================================================================
//  亜種（段階③）：体型の違う系統違い。各系統に3種（まんまる型・巨大型・ながなが型）×4形態
//  ・生まれるのは各系統のLv1が生まれる時だけ（まれに亜種の第1形態になる）
//  ・生まれて50秒ごと（おなかが満ちている時）に次の形態へ育つ／つつき進化もできる
//  ・最終形態（第4形態）の強さは、その系統の通常種Lv8くらい
// =====================================================================
const SUB = { rate: 0.003,   /* 6分の1に */ growT: 150,   /* 成長を3分の1に（50→150秒） */ growHunger: 40,
  types: {
    fat:   { name: 'まんまる型', hp: 1.3, atk: 0.85, spd: 0.8, N: 20, sw: 1.4, sh: 1.12, l: 0.1, s: 0.6, pat: 'dots' },
    giant: { name: '巨大型',     hp: 1.15, atk: 1.1, spd: 0.7, N: 24, sw: 1.45, sh: 1.45, l: -0.1, s: 0.5, pat: 'plates' },
    long:  { name: 'ながなが型', hp: 0.85, atk: 1.1, spd: 1.35, N: 20, sw: 0.8, sh: 1.28, l: 0, s: 0.85, pat: 'stripes' },
    toge:  { name: 'とげとげ型', hp: 1.1, atk: 1.0, spd: 0.9, N: 22, sw: 1.12, sh: 1.12, l: 0.34, s: 0.14, pat: 'spikes', fixH: 200, accH: 226, accS: 0.65, accL: [0.36, 0.2], reflect: 0.2 },   // 氷の白＋紺のトゲ：受けたダメージの2割を返す
    fuwa:  { name: 'ふわふわ型', hp: 0.95, atk: 0.95, spd: 1.0, N: 22, sw: 1.25, sh: 1.05, l: 0.3, s: 0.6, pat: 'fluff', fixH: 345, accH: 44, accS: 0.6, accL: [0.8, 0.62], dodge: 0.3 },   // 桜色＋生成りの山吹：30%でふわっと回避
  },
  formName: ['{n}', '大{n}', '{n}王', '{n}帝'],
};
const SUB_NAMES = {
  moss:    ['マンマルゴケ', 'ダイダラゴケ', 'ヒモゴケ', 'トゲゴケ', 'フワゴケ'],
  bug:     ['ブクブクムシ', 'オオヨロイムシ', 'ムカデムシ', 'ハリネズミムシ', 'ワタムシ'],
  lizard:  ['ポッチャリザード', 'ギガリザード', 'ヘビトカゲ', 'トゲトカゲ', 'フワリザード'],
  mana:    ['ブヨデーモン', 'タイタンデーモン', 'ヒョロデーモン', 'トゲデーモン', 'モフデーモン'],
  aqua:    ['プクプクヒメ', 'オオウミヒメ', 'ウナギヒメ', 'ハリセンヒメ', 'フワクラゲヒメ'],
  turtle:  ['マンマルガメ', 'ヤマセオイガメ', 'クビナガガメ', 'トゲコウラガメ', 'ワタボウシガメ'],
  element: ['プックリエレメント', 'キョダイエレメント', 'ナガレボシエレメント', 'トゲエレメント', 'フワエレメント'],
  skel:    ['フトッチョスケルトン', 'ガシャドクロ', 'ナガホネ', 'トゲホネ', 'フワホネ'],
  dragon:  ['マンマルドラゴン', 'タイタンドラゴン', 'ナガリュウ', 'トゲドラゴン', 'モフドラゴン'],
  lilith:  ['ポッチャリリス', 'オオリリス', 'スラリリス', 'トゲリリス', 'フワリリス'],
};
const SUB_LINES = {};                 // 系統 → [[第1〜第4形態のid]×3]
const SUB_FAMS = Object.keys(SUB_NAMES);
(function buildSubspecies() {
  const TXT = {
    fat: (fam, n) => `${fam}の中でも食いしん坊な体つきの亜種。まんまるな体で通路をふさぎ、少々たたかれてもびくともしない。動きはのんびり。`,
    giant: (fam, n) => `${fam}の体が桁外れに大きく育った亜種。重たい体でゆっくり歩くが、一撃が重く、勇者が見上げて固まる。`,
    long: (fam, n) => `${fam}の体がひょろりと長く伸びた亜種。打たれ弱いかわりに素早く、細い体で勇者の脇をすり抜けて攻撃する。`,
    toge: (fam, n) => `${fam}の背中に紺色のトゲが生えそろった亜種。氷のように白い体で、殴った勇者は自分の手を痛める（受けたダメージの2割を返す）。`,
    fuwa: (fam, n) => `${fam}の体がわたあめのようにふくらんだ亜種。桜色の毛がふわふわで、勇者の攻撃をふわっとかわす（30%で回避）。`,
  };
  const FORM_TXT = ['', '育って一回り大きくなった姿。', '亜種の群れを率いる王の姿。角が生えた。', '亜種の頂点に立つ姿。強さは通常種のLv8に並ぶ。'];
  SUB_FAMS.forEach((g, fi) => {
    const E = EVO[g]; if (!E) return;
    const base = MONSTERS[E.tree[0]];
    SUB_LINES[g] = [];
    Object.keys(SUB.types).forEach((ty, ti) => {
      const T = SUB.types[ty], ids = [];
      for (let f = 0; f < 4; f++) {
        const id = `sub_${g}_${ty}_${f + 1}`, ref = MONSTERS[treeAt(g, f * 2 + 1)] || base;   // 第k形態 ≒ 通常種Lv2k
        const name = SUB.formName[f].replace('{n}', SUB_NAMES[g][ti]);
        MONSTERS[id] = { ...base, name, hp: Math.round(ref.hp * T.hp), atk: Math.round(ref.atk * T.atk * 10) / 10, lvl: f * 2 + 2, group: g, side: true, big: ty === 'giant' || f >= 2,
                         sub: { type: ty, form: f + 1, fam: fi, ti, first: `sub_${g}_${ty}_1` } };
        delete MONSTERS[id].skill;
        ids.push(id);
        DEX.splice(DEX.findIndex(d => d.kind === 'trap'), 0, { id, kind: 'monster', sub: true,
          cond: f === 0 ? `${E.name}Lv1が生まれる時、まれに（${Math.round(SUB.rate * 100)}%）この体型で生まれる` : `「${MONSTERS[ids[f - 1]].name}」が育つ（生まれて${SUB.growT}秒ごと・おなかが満ちている時）／つつき進化`,
          text: TXT[ty](E.name.replace('系', '')) + (FORM_TXT[f] ? FORM_TXT[f] : '') });
      }
      ids.forEach((id, f) => { if (f < 3) MUTATIONS[id] = { cost: 20 + f * 15, to: [ids[f + 1]] }; });
      SUB_LINES[g].push(ids);
    });
  });
})();
const isSub = k => !!(MONSTERS[k] && MONSTERS[k].sub);

// =====================================================================
//  亜種（体型）120種の図鑑解説：その系統の通常種の解説をもとに、1種ずつ違う一言
// =====================================================================
const SUB_TEXT = {
  moss: {
    fat: ['養分を配るはずが、配る前に自分で食べてしまうので丸くなった。本人は「味見」と言い張っている。',
          '転がった方が早いと気づいたが、止まり方をまだ知らない。坂のないダンジョンで本当によかった。',
          '王になって最初の仕事は、玉座に座ることではなく、玉座から転げ落ちないことだった。',
          '何も考えていない点はニジリゴケ時代と同じ。ただ、何も考えていない量が帝国級になった。'],
    giant: ['一歩ごとに通路を養分まみれにする大きなコケ。本人は小さく這っているつもりなので、勇者を踏んでも気づかない。',
            '育ちすぎて自分のしっぽ側の様子がわからない。後ろの方に別のコケが住みついていても気にしない。',
            '角が生えたが、天井に刺さるたびに少し反省する。そして三歩這うと忘れる。',
            '魔界の経済を一体で回せるほどの巨体。ただし頭の中は、ニジリゴケ時代から一度も更新されていない。'],
    long: ['細く伸びすぎて、頭が養分を配り終えた頃にしっぽがやっと到着する。配達の効率はたぶん悪い。',
           '勇者に「ロープの代わりになる」と拾われかけてから、少しだけ警戒心を覚えた。',
           '縦に長いので王冠をかぶると天井につっかえる。だから角で我慢している。',
           '端から端まで伸ばすとダンジョンを一周できるらしい。誰も測ったことはないし、本人も測られたくない。'],
  },
  bug: {
    fat: ['コケをかじるのが好きすぎて、かじる前から膨らんでいる。死に際の魔分も体積の分だけ多い……気がする。',
          '丸すぎて仰向けに転がると起き上がれない。勇者が起こしてくれるのを待っているが、たいてい斬られる。',
          '王になっても食いしん坊は治らない。家来のおやつのコケまで食べるので、人望はあまりない。',
          '一口でコケを三匹まとめて食べる大食いの帝王。倒されても魔分をたっぷりまくので、最後まで得をしている。'],
    giant: ['殻が分厚すぎて、中の本体は意外と小さいという噂。本人は鎧を脱いだことがないので確かめようがない。',
            '歩くたびにガシャンガシャンうるさいので、こっそりコケに近づけたためしがない。',
            '角が生えて王らしくなったが、重すぎて振り向くのに三秒かかる。後ろからの勇者には無防備。',
            '鎧の上に鎧を重ねた甲虫の帝王。もはや自分でも本体がどこにあるのかわからない。'],
    long: ['足が多すぎて、どの足から出すか毎回迷う。迷っている間にコケに逃げられる。',
           '体が長いので、頭がコケをかじっている時、しっぽはまだ前の部屋にいる。',
           '足の数を数えると王の威厳が下がるので、家来には数えることを禁止している。',
           '勇者を見つけた頭と、まだ気づいていないしっぽで、いつも意見が割れる長さの帝王。'],
  },
  lizard: {
    fat: ['ムシを数匹どころか数十匹平らげて、気が大きくなる前に体が大きくなった用心棒。',
          '勇者が来ると食事を放り出して駆けつける……つもりだが、お腹がつかえて二番目に着く。',
          '腹太鼓で仲間を鼓舞する王。叩くたびにいい音がするので、本人もかなり気に入っている。',
          '一番乗りはできないが、通路に立つだけで勇者が通れない。ポッチャリは最強の盾である。'],
    giant: ['用心棒の中の用心棒。仕事熱心に駆けつけるたび、壁ごとダンジョンが揺れる。',
            'しっぽをひと振りするだけで勇者が転ぶ。本人はただ機嫌がいいだけである。',
            '角が生えて威圧感が増した。小さなトカゲおとこたちに「アニキ」と呼ばれ、まんざらでもない。',
            '天井に頭がつくほどの巨体の帝王。ムシを食べる時だけ、なぜか小さく丁寧にかじる。'],
    long: ['胴が伸びすぎてヘビと間違えられるトカゲ。足があることを毎回説明している。',
           '細い体で勇者の脇をすり抜けるのが自慢。ただし曲がり角でよく自分の胴に引っかかる。',
           'とぐろを巻いて玉座の代わりにする王。座り心地はいいが、ほどくのに時間がかかる。',
           '「ヘビではない」と言い続けて幾星霜。最終形態になっても、やっぱりヘビと呼ばれている。'],
  },
  mana: {
    fat: ['勇者の靴ひもをほどくいたずらが好きだが、かがむとお腹が邪魔で手が届かない。',
          '魔法陣から出てくる時、いつもお腹が引っかかってしばらくもがく。召喚の儀式が長引く原因。',
          '角は立派だが、それより目立つのはお腹。勇者もつい角よりお腹を見てしまう。',
          'たぷたぷの体で攻撃を受け流す悪魔の帝王。魔王より貫禄があると噂され、魔王が少しすねている。'],
    giant: ['魔法陣が小さすぎて、片足ずつしか出てこられない悪魔。全身が出るまで少し待ってほしい。',
            '大きすぎて上司のデーモンロードを見下ろしてしまう。会議では常にしゃがんでいる。',
            '角が天井を削るので、歩いた跡がそのまま新しい通路になる。破壊神が少し嫉妬している。',
            '魔界の門番級の巨体。いたずらの規模も大きくなり、今は勇者の城の門をほどこうとしている。'],
    long: ['ひょろひょろの悪魔。長い腕で、遠くから勇者の靴ひもをほどける便利な体型。',
           '細すぎて魔法陣の線と見分けがつかない。勇者が踏んでから気づくので、ある意味罠。',
           '影のように長い王。日の当たらないダンジョンでは、どこまでが本体かよくわからない。',
           '細長い体で勇者の背後に回り込む悪魔の帝王。去り際に、勇者のマントを裏返して帰る。'],
  },
  aqua: {
    fat: ['歌の合間に息を吸いすぎて、ふくらんだままの歌姫。声量だけは一族で一番。',
          '水に浮きすぎて潜れない。歌うと浮き上がるので、いつも水面ライブになる。',
          '角が生えた歌姫。マイクスタンド代わりに使えるので重宝している。',
          'ひと息で三曲歌える肺活量の帝王。聞いた魔物は張り切りすぎ、勇者は耳をふさぎすぎる。'],
    giant: ['地底湖からはみ出しそうな歌姫。陸に上がると、のろいどころか一歩も動けない。',
            '歌声が大きすぎて、ダンジョンの反対側の魔物まで張り切ってしまう。勇者にはますます不評。',
            '彼女が入ると水たまりの水位が上がる。水棲ガメたちから苦情が来ている。',
            '一曲歌えばダンジョン中が奮い立つ、と本人は思っている。実際は湖の波で勇者が船酔いする。'],
    long: ['ウナギのように細長い歌姫。泳ぐ速さは一族一だが、陸ではのたうつしかない。',
           '長い体で水路をふさいで歌う。勇者が泳いで逃げると、だいたい彼女の上を泳いでいる。',
           '体をくねらせる振り付けが人気の王。勇者には何をしているのかあまり伝わっていない。',
           '水路すべてが彼女のステージ。どこで歌っているのか、本人の端と端でも把握できていない。'],
  },
  turtle: {
    fat: ['お皿の手入れより食事を優先した結果、甲羅に収まりきらなくなったカメ。剣は効かないが、少しはみ出ている。',
          '甲羅ごと転がって移動する方法を編み出した。止まる方法はまだ研究中。',
          '頭のお皿が大きくなりすぎて、雨の日は水が溜まる。本人は便利だと思っている。',
          'まんまるな甲羅に剣も魔法もつるりと滑る帝王。唯一の弱点は、転がって行方不明になること。'],
    giant: ['背中に山を背負っていると言われるが、実は小さな岩にコケが生えただけ。本人は山だと信じている。',
            '甲羅の上でコケやムシが暮らし始めた。家賃は取っていない。',
            '動くたびに背中の住人が文句を言うので、なるべく動かない。結果、守りは鉄壁になった。',
            '背中の山に小さな生態系がまるごと乗っている帝王。卵を産む時だけ、住人に引っ越しをお願いする。'],
    long: ['首が長すぎて、甲羅にしまうのに時間がかかるカメ。しまい終わる前に斬られることもある。',
           '長い首で遠くのミズゴケを食べられる。そのぶん食べすぎて、甲羅がきつくなってきた。',
           '頭のお皿が高い所にあるので、天井から落ちる水滴で勝手に潤う。手入れいらずで快適。',
           '角の向こうまで首を伸ばせる帝王。勇者の気配に一番早く気づくが、伝える前に首を引っ込める。'],
  },
  element: {
    fat: ['魔分を吸いすぎてプックリふくらんだエレメント。スケルトンに吸い込まれかけても、口に入りきらない。',
          'のんびり這っていたら、いつの間にか転がっていた。速さは変わらないので誰も気づいていない。',
          '光が体の中にこもり、ランプ代わりに重宝されている王。本人はちょっと嬉しい。',
          '吸った魔分の量なら帝国一。スケルトンたちには「食べ放題の看板」と呼ばれ、警戒されている。'],
    giant: ['通路いっぱいに広がる魔力の塊。のんびり這い回るだけで、通路が渋滞する。',
            'スケルトンが吸い込もうとしたら、逆にスケルトンが包み込まれた。気まずい空気が流れた。',
            '光りすぎて、近くの勇者が昼だと勘違いしてお弁当を広げる。',
            '天井まで届く魔力の塔のような帝王。ただし移動速度はコケと同じなので、威厳はあまりない。'],
    long: ['流れ星のように尾を引く細長いエレメント。尾の先だけ魔分を吸い忘れている。',
           '素早く這い回るので、スケルトンも追いつけない。ただし曲がるたびに尾が壁に当たる。',
           '願いごとを三回唱えると叶う、という噂が広まり、勇者が足を止める。罠としては優秀。',
           '光の尾で通路を一筆書きにする帝王。どこから来てどこへ行くのか、本人もよく知らない。'],
  },
  skel: {
    fat: ['骨しかないはずなのに太っているスケルトン。何がついているのかは、本人も怖くて調べていない。',
          '骨の数を数えるたびに増えている。エレメントを吸うと、余計な骨まで生えてくるらしい。',
          '鎧の留め具が閉まらなかった王。仕方なく角で威厳を出している。',
          '太った骨の帝王。勇者の骨から生まれた身として、勇者に「もっとカルシウムを取れ」と説教する。'],
    giant: ['勇者の骨を何人分も集めて起き上がった大骸骨。たまに、どの骨が誰のものかで言い争いが起こる。',
            'ガシャガシャどころかガッシャンガッシャン鳴る。夜中に歩くと魔王に怒られる。',
            '角が生えた……と本人は思っているが、よく見ると誰かの骨が刺さっているだけ。',
            '天井に届く骸骨の帝王。エレメントを吸い込むと、肋骨の間がぼんやり光ってちょっときれい。'],
    long: ['背骨がやたら長いスケルトン。自分の骨の数がわからなくなるのは、一族でこの体型が一番早い。',
           '細長い体で勇者の脇をすり抜け、すれ違いざまにカルシウムの差を見せつける。',
           '王の証の角が生えたが、背が高すぎて誰にも見えていない。',
           '背骨だけで通路を一本埋める帝王。自分が何本の骨でできているか数えるのは、とっくにあきらめた。'],
  },
  dragon: {
    fat: ['勇者を丸のみにしすぎて、まんまるになったドラゴン。横にしか歩けないのは、縦に通れないからかもしれない。',
          'ブレスを吐こうとすると、先にげっぷが出る。勇者には「ひるみ効果」として恐れられている。',
          '翼はあるが、この体型では飛べない。本人は「飛ばない主義」と言っている。',
          'まるいお腹の帝王。横歩きの速さは、たぶん一族で一番遅い。でも誰も追い越せない（通路がふさがるので）。'],
    giant: ['横に歩くだけで壁を削っていく大きなドラゴン。破壊神の仕事を勝手に手伝っている。',
            '勇者を丸のみにしても、まだ小腹がすいているらしい。お腹の音がブレスより大きい。',
            '角が天井に刺さって動けなくなってから、頭を少し低くして歩くようになった。',
            '通路の横幅いっぱいの竜の帝王。前にしか進めない……ではなく、横にしか進めない。'],
    long: ['東洋の龍のように細長いドラゴン。横にしか歩けないので、長い体で通路を一本ふさいでしまう。',
           '頭が勇者を丸のみにしている間、しっぽは別の部屋で昼寝している。',
           '長い体をくねらせる横歩きが、魔界ではダンスとして流行りはじめた。',
           'ダンジョンの横一列を自分の体で埋める帝王。曲がり角は大の苦手。'],
  },
  lilith: {
    fat: ['殴り合いはしない主義を貫いた結果、まったく動かなくなった魔女。弾は今日も元気に飛んでいく。',
          '魔力弾が体型に合わせて大きくなった。当たりやすくなったが、速さは変わらない。',
          '玉座から一歩も動かずに撃ち続ける女王。家来には「動かざる魔女」と呼ばれている。',
          '7マス先の勇者も目の前のおやつも見逃さない帝王。弾も食欲も、壁に当たるまで止まらない。'],
    giant: ['天井に頭がつきそうな大きな魔女。かがんで撃つので、弾がいつも少し下向き。',
            '大きな手で魔力弾を投げるように撃つ。勇者には弾というより岩に見えている。',
            '大きすぎて、近づかれても殴り合いにならない。勇者のほうが見上げて首を痛める。',
            '一発で盾ごと押し返す魔女の帝王。それでも本人は「遠くから撃つ主義」をやめない。'],
    long: ['スラリと細長い魔女。7マス先どころか、もう少し先まで見えている気がしている。',
           '細い体で通路の陰に隠れて撃つ。勇者には弾だけが飛んでくるように見えて、毎回びっくりされる。',
           'しなやかに弾をよけながら撃つ女王。近づかれたら殴る代わりに、すっと逃げる。',
           'すらりとした影の帝王。弾は勇者か壁に当たるまで消えないが、本人の姿は先に消える。'],
  },
};
for (const g in SUB_LINES) SUB_LINES[g].forEach(ids => ids.forEach((id, f) => {
  const u = MONSTERS[id].sub, t = SUB_TEXT[g] && SUB_TEXT[g][u.type] && SUB_TEXT[g][u.type][f];
  const d = DEX.find(e => e.id === id); if (d && t) d.text = t;
}));

// ----- 名前・説明の色を、実際の見た目（Lv色）に合わせる -----
//  Lv2赤・Lv3ピンク・Lv4紫・Lv5青・Lv6水色・Lv7緑・Lv8黄・Lv9橙
(function fixColorNames() {
  const FIX = {
    megamoss:    { text: ['金色に輝く巨大なコケ', '桃色に輝く巨大なコケ'] },
    ougongoke:   { name: '空色ゴケ', text: ['金色に輝くありがたいコケ', '空色に輝くありがたいコケ'] },
    ganesha:     { text: ['紫金の甲羅', '桃色の甲羅'] },
    lizardman:   { text: ['青い鱗の剣士', '赤い鱗の剣士'] },
    wisp:        { text: ['青白くゆらめく鬼火', '桃色にゆらめく鬼火'] },
    reddragon:   { name: 'パープルドラゴン', text: ['真紅の鱗を持つ竜', '紫紺の鱗を持つ竜'] },
    blackdragon: { name: 'ブルードラゴン', text: ['黒い鱗に覆われた竜', '青い鱗に覆われた竜'] },
    holydragon:  { name: 'エメラルドドラゴン', text: ['白く輝く聖なる竜', '緑に輝く聖なる竜'] },
  };
  for (const id in FIX) {
    const f = FIX[id], d = DEX.find(e => e.id === id);
    if (f.name && MONSTERS[id]) MONSTERS[id].name = f.name;
    if (f.text && d && d.text) d.text = d.text.replace(f.text[0], f.text[1]);
  }
  // 図鑑に表示される説明（FUNNY_MONSTER）の色も合わせる
  const FF = { megamoss: ['金色のコケ', '桃色のコケ'], ougongoke: ['金色に光る', '空色に光る'], reddragon: ['真紅の竜', '紫紺の竜'] };
  for (const id in FF) if (typeof FUNNY_MONSTER !== 'undefined' && FUNNY_MONSTER[id]) FUNNY_MONSTER[id] = FUNNY_MONSTER[id].replace(FF[id][0], FF[id][1]);
  for (const g in EVO) EVO[g].skills = EVO[g].tree.map((_, i) => skillText(g, i + 1));
})();

// =====================================================================
//  変異の一言（図鑑の黄色い文）：魔物ごとに全部ちがう文にする
//  「書き出し（変異ごと6種・名前入り）」×「オチ（変異ごと6種・系統のくせ入り）」を、同じ系統の中で重ならない組み合わせで割り当てる
// =====================================================================
const VAR_FAM = {
  moss: { a: '養分を配る', h: '通路を這い回ること', o: 'コケ' }, bug: { a: 'コケをかじる', h: '殻みがき', o: 'ムシ' },
  lizard: { a: 'ムシを追いかける', h: '鱗の手入れ', o: 'トカゲ' }, mana: { a: '魔法陣から出てくる', h: '勇者へのいたずら', o: '悪魔' },
  aqua: { a: '歌う', h: 'ボイストレーニング', o: '歌姫' }, turtle: { a: '甲羅にこもる', h: '頭のお皿の手入れ', o: 'カメ' },
  element: { a: '魔分を吸う', h: 'ふわふわ漂うこと', o: '魔力の塊' }, skel: { a: '骨の数を数える', h: 'カルシウム補給', o: '骸骨' },
  dragon: { a: '横歩きする', h: '勇者の丸のみ', o: '竜' }, lilith: { a: '魔力弾を撃つ', h: '遠くからの見張り', o: '魔女' },
};
const VAR_TXT = {
  kaii: { op: ['朝起きるたびに鏡へ「今日のわたし、何の種？」と聞いている。', '図鑑の絵と本人が、たまに一致しない。', '影だけが一拍遅れてついてくる。', '名前を呼ぶと、三回に一回だけ違う名前で返事をする。', '誰も見ていない時だけ、少し形が変わるらしい。', '仲間からは「たぶん親戚」とだけ思われている。'],
          pu: ['{a}時も、なぜか逆回りでやっている。', '{h}が趣味だが、やり方が毎回ちがうので上達しない。', '本人いわく「{o}の気持ちはよく分からない」。', '{a}たびに、どこからか拍手が聞こえる。', '{h}の最中に急に真顔になるので、仲間がちょっと怖がっている。', '勇者に「目を合わせたら負け」と言われているが、本人もどこを見ているか分かっていない。'] },
  kyoka: { op: ['赤い月の夜に生まれ、怒りっぽさが限界突破している。', '朝ごはんの量が気に入らないと一日中暴れる。', '自分の影にまでケンカを売る。', '目が合っただけで「なんだコラ」と言う（勇者以外にも）。', '攻撃力は高いが、怒りすぎて毎日へとへと。', '壁にぶつかると、壁に謝らせようとする。'],
           pu: ['{a}時も全力すぎて、いつも息切れしている。', '{h}に集中している時だけ静かなので、仲間は邪魔しないよう気をつけている。', '本当は「{o}らしく穏やかに生きたい」と日記に書いている。', '{a}たびに地面が少しへこむ。', '怒った後は必ず{h}で気持ちを落ち着ける。', '勇者が謝ると許してくれる……ことは今のところ一度もない。'] },
  daten: { op: ['天から落ちてきたと言い張っている。', '頭上の光の輪は自前だと主張するが、よく見ると少し傾いている。', 'オーラで仲間を強くするが、お礼を言われるまでその場を動かない。', 'ほかの魔物と同じ食堂に並ぶのを嫌がる。', '自己紹介はいつも「元・天界の偉い者です」から始まる。', '落ちた時に打った腰を、今でも少し気にしている。'],
           pu: ['{a}時も、スポットライトの位置を確かめてから始める。', '{h}も「天界ではもっと上品にやっていた」と言う。', 'でも心の底では、ただの{o}として褒められたい。', '{a}たびに、本人にだけ聞こえる讃美歌が流れているらしい。', '{h}の腕前は普通だが、ポーズだけは一流。', '勇者に呪いをかける時も、ちゃんと名乗りを上げてからかける律儀さがある。'] },
  taika: { op: ['進化の階段を踏み外して、元の姿に戻ってしまった。', '「こっちの方が肩こりしないし」と強がっている。', '繁殖力だけは2倍なので、家族写真がいつも撮りきれない。', '昔の写真を見せると、そっと目をそらす。', '倒れると資源を2倍まくので、魔王の経理担当には人気がある。', '小さくなったぶん、狭い通路の近道に詳しくなった。'],
           pu: ['{a}時の手際は、なぜか前より良くなっている。', '{h}に打ち込むことで、過去を忘れようとしている。', '本人は「これが本当の{o}の姿」と言い張る。', '{a}たびに「昔はもっとすごかった」とつぶやく。', '最近は{h}の才能に目覚めたらしい。', '勇者に弱そうと思われているが、本人もそう思っているので腹は立たない。'] },
  aqua: { op: ['魔水に浸かりすぎて、ずっとふやけている。', '指先のシワシワがずっと戻らない。', '泳ぎは得意になったが、乾くとちょっと縮む。', '歩くたびにチャプチャプ音がする。', '湿度が80%を切ると機嫌が悪くなる。', 'くしゃみをすると小さな虹が出る。'],
          pu: ['{a}時も、まず水たまりを探してから始める。', '{h}の合間に、こまめな水分補給を欠かさない。', '仲間の{o}からは「水っぽい」と言われているが、気にしていない。', '{a}たびに足跡が水びたしになる。', '{h}は水中のほうがはかどるらしい。', '勇者の火の魔法をくらっても、ジュッと言うだけで済む。'] },
  fury: { op: ['ちょっと気が立っている。', '機嫌が悪い原因は、たいてい朝ごはんを食べ損ねたこと。', '体が赤いのは怒っているからではなく日焼けだと言い張る。', '足が速いのは、だいたい何かに腹を立てて走っているから。', '仲間が多すぎる場所にいるとイライラしてくる。', '食べた直後だけ、少し機嫌がいい。'],
          pu: ['{a}時も、つい力が入りすぎる。', '{h}で気を紛らわせようとするが、だいたい失敗する。', '本当は穏やかな{o}になりたいと思っている。', '{a}たびに「ふんっ」と鼻を鳴らす。', '{h}を邪魔されると、勇者より先に仲間を追いかける。', '勇者を見ると八つ当たりできるので、ちょっとうれしそう。'] },
  gold: { op: ['体が金色に光る。', '勇者にお宝と勘違いされて、よく狙われる。', '光りすぎて、夜は仲間に「まぶしい」と言われる。', '濃い土から生まれたので、本人は「生まれつきのセレブ」と思っている。', '磨くとさらに光るので、暇さえあれば自分を磨いている。', '周りの仲間をちょっと強くするので、いつも人だかりができる。'],
          pu: ['{a}時も、光の当たり方を気にしている。', '{h}の道具まで金色にそろえている。', 'でも中身は、ごく普通の{o}である。', '{a}たびに金粉が落ちるので、後ろをムシがついて回る。', '{h}の時だけは光を消して集中する。', '勇者に「売ったらいくら？」と聞かれて、本気で傷ついた過去がある。'] },
  abyss: { op: ['深い土の底で育った。', '日光を浴びたことがないので、地上の話を聞くとおびえる。', '暗い所ではやたら強いが、明るい所では少し恥ずかしがる。', '傷がすぐ治るのは、深い土の栄養のおかげらしい。', '地下何階の生まれか聞くと、うれしそうに語りだす。', '地上に出る夢を見て、うなされて起きる。'],
           pu: ['{a}時も、なるべく暗い場所を選ぶ。', '{h}は明かりなしでやるのがこだわり。', '本人いわく「本当の{o}は地下にいる」。', '{a}たびに、地底の歌をハミングしている。', '{h}の腕前は、暗いほど上がる。', '勇者のたいまつを見ると、ちょっとだけ涙目になる。'] },
  holy: { op: ['神々しい光をまとっている。', '神聖すぎて、ほかの魔物から仕事を頼まれにくい。', 'そばにいるだけで仲間の傷が治るので、休憩所あつかいされている。', '勇者がたまに拝んでから斬りかかってくる。', '後光がまぶしすぎて、本人が一番前を見えていない。', '魔王より神々しいので、魔王が少し複雑な気持ちでいる。'],
          pu: ['{a}時も、なぜか周りに花が咲く。', '{h}をしていると、誰かがそっとお賽銭を置いていく。', 'でも本人は、普通の{o}として扱ってほしい。', '{a}たびに、小さな鐘の音が鳴る。', '{h}の最中も後光が消えないので、こっそりできない。', '勇者に斬られると「ありがたい痛みだ」とつぶやく。'] },
};
const VAR_NAME = { kaii: '怪異種', kyoka: '凶禍種', daten: '堕天種', taika: '退化種', aqua: '蒼', fury: '紅', gold: '金', abyss: '深', holy: '神' };
const VAR_IDX = {};                                   // 同じ系統の中での通し番号（組み合わせが重ならないように）
{ const cnt = {}; for (const id in MONSTERS) { const g = MONSTERS[id].group || '?'; VAR_IDX[id] = cnt[g] = (cnt[g] === undefined ? 0 : cnt[g] + 1); } }
function funnyVariant(id, v) {
  const T = VAR_TXT[v], S = MONSTERS[id]; if (!T || !S) return typeof FUNNY_VARIANT !== 'undefined' ? FUNNY_VARIANT[v] : '';
  const F = VAR_FAM[S.group] || { a: '働く', h: '昼寝', o: '魔物' }, k = (VAR_IDX[id] || 0) + Object.keys(VAR_FAM).indexOf(S.group) * 7;   // 系統ごとに組み合わせをずらす
  const op = T.op[k % 6], pu = T.pu[(k + Math.floor(k / 6)) % 6];
  const kind = ['kaii', 'kyoka', 'daten', 'taika'].includes(v) ? VAR_NAME[v] : `${VAR_NAME[v]}の個体`;
  return `${S.name}の${kind}。${op}${pu.replace('{a}', F.a).replace('{h}', F.h).replace('{o}', F.o)}`;
}

// =====================================================================
//  系統ごとの攻撃の個性（1発の重さ × 攻撃の間隔）
//  コケ・エレメント＝弱い／ガジガジ・水棲（ウンディーネ系）＝1発は軽いが手数がすごく多い（DPSは高い）
//  リザードマン・カメ＝物理特化で1発が重い／スケルトン＝普通／ドラゴン・デーモン＝1発がめっぽう重いが遅い
// =====================================================================
const ATK_STYLE = {
  moss: { atk: 0.5, int: 1 }, element: { atk: 0.5, int: 1 },
  bug: { atk: 0.5, int: 0.125 }, aqua: { atk: 0.5, int: 0.125 },   // 攻撃の間隔を短くしてDPS＋20%（0.15→0.125）
  lizard: { atk: 1.8, int: 1 }, turtle: { atk: 1.8, int: 1 },
  skel: { atk: 1, int: 1 },
  dragon: { atk: 3, int: 2.5 }, mana: { atk: 3, int: 2.5 },
};
for (const id in MONSTERS) {
  const S = MONSTERS[id], st = ATK_STYLE[S.group];
  if (!st || S.atkStyled) continue;
  S.atk = Math.round(S.atk * st.atk * 10) / 10; S.atkInt = Math.round((S.atkInt || 1) * st.int * 100) / 100; S.atkStyled = true;
}
// 系統ごとの強さの調整：カメ＝HP3倍／デーモン（インプ系）＝HP・攻撃3倍／ドラゴン＝HP・攻撃2倍（亜種も同じ系統なら同じ）
const STAT_BOOST = { turtle: { hp: 3, atk: 1 }, mana: { hp: 3, atk: 3 }, dragon: { hp: 2, atk: 2 } };
for (const id in MONSTERS) {
  const S = MONSTERS[id], b = STAT_BOOST[S.group];
  if (!b || S.statBoosted) continue;
  S.hp = Math.round(S.hp * b.hp); S.atk = Math.round(S.atk * b.atk * 10) / 10; S.statBoosted = true;
}

// =====================================================================
//  新種（希少種・終末種・古代種・未来種・宇宙種・次元種）：各8系統に1体ずつ＝48体
//  ・系統のLv5の姿をもとに、カテゴリごとの色と模様（虹の縁／錆び／化石の縞／ネオン線／星／ノイズ）で描き分ける
//  ・進化しない（終着点）。繁殖・分裂・卵から生まれる子は通常種（シールドジェムガメの卵だけ10%で希少種）
// =====================================================================
const NM_GROUPS = ['moss', 'bug', 'lizard', 'turtle', 'aqua', 'dragon', 'lilith', 'mana'];
const NM_CATS = {
  rare:    { name: '希少種', tag: '希', col: '#f4ecff', hp: 1.4, atk: 1.2, cond: 'どこでも、魔物が生まれる時にごくまれ（0.3%）', rate: 0.003 },
  doom:    { name: '終末種', tag: '終', col: '#c04a30', hp: 1.8, atk: 1.8, cond: '魔王がピンチの時（勇者が魔王の5マス以内にいる・運ばれている）に生まれると0.3%', rate: 0.003 },
  ancient: { name: '古代種', tag: '古', col: '#d89a30', hp: 1.6, atk: 1.4, cond: '最下層10段で生まれると0.3%／埋蔵化石を掘り当てると必ず（化石の卵から）', rate: 0.003 },
  future:  { name: '未来種', tag: '未', col: '#60f0ff', hp: 1.5, atk: 1.5, cond: 'その系統の強化Lv5以上で生まれると0.3%', rate: 0.003 },
  space:   { name: '宇宙種', tag: '宇', col: '#6070ff', hp: 1.6, atk: 1.6, cond: 'ときどき降ってくる隕石の落ちた場所に生まれる', rate: 0 },
  dim:     { name: '次元種', tag: '次', col: '#ff40d0', hp: 1.6, atk: 1.5, cond: '魔法陣から3マス以内で生まれると0.3%', rate: 0.003 },
};
const NM_DOOM_DRAIN = 0.01;          // 終末種：周り2マスの味方のHPが毎秒1%ずつ減る
const NM_MAX_ALIVE = 6;              // 新種は同時に6体まで（増えすぎ防止）
// [id, 系統, カテゴリ, 名前, 能力キー, 能力名, 能力の説明, 色[暗H,暗S,明H,明S,最暗L,最明L], 図鑑の一言]
const NM_LIST = [
  // ----- 希少種：真珠色＋虹の縁 -----
  ['pearlmoss', 'moss', 'rare', 'パールゴケ', 'treasure', '宝の粒', '倒されると掘りパワー+30', [40, .12, 30, .18, .55, .97], '体の中で小さな真珠を育てるコケ。倒されるとその粒がこぼれて、破壊神の掘りパワーになる。'],
  ['opalbug', 'bug', 'rare', 'オパールガジガジ', 'halfDmg', '宝石の甲羅', '受けるダメージが半分', [200, .45, 300, .35, .5, .95], '見る角度で色が変わる甲羅を持つガジガジ。勇者が見とれているうちにかじる。'],
  ['goldlizard', 'lizard', 'rare', 'ゴールデンリザード', 'kingAura', '王者の風格', '周り2マスのリザード系の攻撃+20%', [45, .45, 50, .25, .55, .96], '白金のうろこのリザード。そばにいるだけで仲間のトカゲが胸を張る。'],
  ['gemturtle', 'turtle', 'rare', 'シールドジェムガメ', 'gemEgg', '宝の卵', '産んだ卵から10%で希少種が生まれる', [160, .55, 145, .4, .3, .85], '翡翠の甲羅を背負ったカメ。産む卵もほんのり緑に光っている。'],
  ['moonsiren', 'aqua', 'rare', 'ムーンストーンセイレーン', 'tideHeal', '潮の恵み', '水の中の味方（3マス以内）を毎秒回復', [220, .45, 200, .3, .55, .96], '月長石の青白い鱗を持つ人魚。歌うと水が少しだけ温かくなる。'],
  ['diamonddragon', 'dragon', 'rare', 'ダイヤモンドドラゴン', 'halfDmg', '金剛の鱗', '受けるダメージが半分', [190, .2, 180, .08, .65, .99], '透きとおる白い鱗の竜。ブレスの光が鱗に反射して、通路がまぶしい。'],
  ['rosequartz', 'lilith', 'rare', 'ローズクォーツリリス', 'gemSplit', '宝石の分裂', 'エレメントを1体食べるだけで分裂', [345, .55, 350, .45, .6, .94], '淡い桃色の石の肌を持つリリス。おなかがすくとすぐ分裂してしまう。'],
  ['onyximp', 'mana', 'rare', 'ブラックオニキスインプ', 'shadowPact', '影の契約', '倒されるとその場に魔分300の魔法陣を残す', [250, .15, 260, .1, .08, .42], '黒い石でできた小悪魔。倒れても影の契約で魔法陣だけは残していく。'],
  // ----- 終末種：灰と錆びた赤 -----
  ['ashmoss', 'moss', 'doom', '灰燼ゴケ', 'ashWall', '灰の壁', 'となりの勇者を鈍足にする', [15, .6, 30, .04, .25, .78], '燃え尽きた灰が固まって動き出したコケ。触れた勇者の足が重くなる。'],
  ['rustbug', 'bug', 'doom', '錆蝕のガジガジ', 'rustFang', '錆びの牙', '攻撃した勇者に呪い', [20, .75, 25, .08, .2, .7], '錆びた牙でかじるガジガジ。かじられた鎧はその日のうちに赤茶ける。'],
  ['doomlizard', 'lizard', 'doom', '終焉の蜥蜴将', 'lastCharge', '最後の突撃', 'HP3割以下で攻撃2倍・速さ2倍', [5, .7, 210, .05, .22, .72], '滅びゆく軍団の最後の将。追い詰められてからが本番だと言い張る。'],
  ['doomturtle', 'turtle', 'doom', '滅びの岩甲', 'steamWall', '湯気の壁', '5秒ごとに周り2マスへ蒸気（勇者が混乱）', [10, .55, 40, .06, .2, .68], 'ひび割れた岩の甲羅から熱い湯気を噴くカメ。勇者が道に迷う。'],
  ['doommermaid', 'aqua', 'doom', '没落の人魚', 'mudFlow', '濁流', '同じ水の中（4マス以内）の勇者を毎秒削る', [355, .6, 200, .08, .25, .75], '沈んだ王国の人魚。にごった水をかき回して、溺れる勇者を眺めている。'],
  ['ashdragon', 'dragon', 'doom', '終末の灰竜', 'ashBreath', '灰のブレス', '当たった勇者は5秒間回復できない', [12, .65, 0, .0, .25, .82], '灰をまき散らす竜。灰をかぶった勇者には、どんな回復魔法も届かない。'],
  ['twilightwitch', 'lilith', 'doom', '黄昏の魔女', 'curseShot', '黄昏の呪い弾', '魔力弾が当たった勇者に呪い', [25, .7, 280, .08, .22, .74], '日が沈む瞬間にだけ笑う魔女。弾には黄昏色の呪いがこもっている。'],
  ['herald', 'mana', 'doom', '終末の宣告者', 'doomCall', '終末の宣告', '10秒ごとに一番HPの低い勇者へ大ダメージ', [0, .8, 0, .03, .12, .6], '終わりを告げに来た悪魔。宣告された勇者は、どこにいても逃げられない。'],
  // ----- 古代種：琥珀と化石の茶 -----
  ['ambermoss', 'moss', 'ancient', '琥珀ゴケ', 'amber', '太古の養分', '吸う・吐く量が3倍（1回30）', [30, .45, 40, .9, .25, .85], '琥珀の中で何万年も眠っていたコケ。吸い込む量も吐き出す量も桁違い。'],
  ['trilobite', 'bug', 'ancient', '三葉虫ガジガジ', 'fossil', '生きた化石', '寿命なし・空腹で弱らない', [25, .35, 35, .6, .2, .75], '太古の海から生き残ったガジガジ。何も食べなくても平気な顔をしている。'],
  ['raptor', 'lizard', 'ancient', 'ラプトル古竜兵', 'packHunt', '群れの狩り', '3マス以内の仲間1体ごとに攻撃+10%', [20, .4, 45, .75, .22, .8], '群れで狩りをした古代のトカゲ兵。仲間が多いほど牙が鋭くなる。'],
  ['archelon', 'turtle', 'ancient', 'アーケロン', 'ancientSea', '太古の海', '周り2マスの通路にゆっくり水がわき出す', [35, .3, 30, .7, .2, .78], '太古の海を泳いだ巨大ガメ。いる場所が少しずつ海に戻っていく。'],
  ['ammonite', 'aqua', 'ancient', 'アンモナイトの巫女', 'ancientPray', '太古の祈り', '水の中にいる時、3マス以内の水棲系の繁殖2倍', [28, .5, 38, .55, .3, .88], '巻き貝の冠をかぶった巫女。祈りを捧げると、水の仲間がどんどん増える。'],
  ['tyranno', 'dragon', 'ancient', '太古竜ティラノ', 'bigBite', '大地の召喚', 'HP50%以下の勇者を丸のみできる（通常35%）', [18, .45, 32, .8, .18, .75], '大地を揺らして歩く太古の竜。大きな口で、まだ元気な勇者まで丸のみにする。'],
  ['ancientprincess', 'lilith', 'ancient', '古王国の巫女姫', 'oldWords', '太古の言霊', '8秒ごとに3マス以内の勇者を眠らせる', [33, .35, 45, .85, .3, .9], '滅びた王国の言葉を話す巫女姫。その声を聞いた勇者はまぶたが重くなる。'],
  ['stele', 'mana', 'ancient', '石碑の魔神', 'petrify', '石化', '10秒ごとにとなりの勇者を3秒間動けなくする', [30, .15, 38, .35, .25, .78], '古い石碑に封じられていた魔神。にらまれた勇者は石のように固まる。'],
  // ----- 未来種：銀色の金属＋ネオン -----
  ['nanoslime', 'moss', 'future', 'ナノスライム', 'selfCopy', '自己複製', '繁殖が10秒ごと（通常20秒）', [210, .06, 210, .1, .35, .92, 120], '無数の小さな機械でできたスライム。蛍光グリーンの光を点滅させて増え続ける。'],
  ['mechabug', 'bug', 'future', 'メカガジガジMk-II', 'drill', 'ドリルアーム', '勇者の防御（結界・オーラ）を無視する', [215, .08, 205, .12, .33, .9, 30], 'ドリルの腕を持つ機械のガジガジ。オレンジのランプが回ると、どんな鎧にも穴があく。'],
  ['cyberlizard', 'lizard', 'future', 'サイバーリザード', 'camo', '光学迷彩', '受ける攻撃の50%が外れる', [205, .06, 215, .1, .35, .92, 185], 'シアンの光をまとうトカゲ。光学迷彩で、勇者の剣がよく空を切る。'],
  ['turtletank', 'turtle', 'future', 'タートルタンク', 'cannon', '砲塔', '4秒ごとに上下左右4マス先の勇者へ砲撃', [220, .07, 210, .1, .32, .9, 55], '甲羅が砲塔になったカメ。黄色いランプが光ったら砲撃の合図。'],
  ['aquadrone', 'aqua', 'future', 'アクアドローン', 'torpedo', '魚雷', '5秒ごとに水の中の勇者（6マス以内）へ魚雷で大ダメージ', [200, .07, 215, .1, .35, .92, 320], 'ピンクのライトで水中を照らす無人機。魚雷は水の中なら必ず当たる。'],
  ['mechadragonz', 'dragon', 'future', 'メカドラゴンZ', 'beam', 'ビームブレス', '5秒ごとに左右へ、壁に当たるまで届くビーム', [225, .07, 210, .1, .3, .9, 275], '紫のビームを吐く機械の竜。ビームは壁にぶつかるまでまっすぐ伸びる。'],
  ['androidlilith', 'lilith', 'future', 'アンドロイド・リリス', 'homing', '追尾ミサイル', '魔力弾が勇者を追いかける', [210, .05, 220, .1, .36, .93, 85], '黄緑のセンサーで勇者を捉えるアンドロイド。撃った弾は曲がって追いかける。'],
  ['biodemon', 'mana', 'future', 'バイオデーモン', 'overclock', 'オーバークロック', '攻撃の速さ2倍・おなかが減るのが速い', [215, .08, 205, .1, .3, .88, 0], '赤い回路が脈打つ改造悪魔。全力で動くので、いつもおなかをすかせている。'],
  // ----- 宇宙種：紺色にまたたく星 -----
  ['nebulaslime', 'moss', 'space', '星雲スライム', 'starDrop', '星のしずく', '吐く時に養分と魔分を両方吐く', [235, .6, 290, .5, .08, .55], '星雲のかけらから生まれたスライム。吐き出すしずくには養分も魔分も入っている。'],
  ['spacebug', 'bug', 'space', 'スペースガジガジ', 'warp', 'ワープ', '8秒ごとに一番近い勇者のとなりへワープ', [225, .65, 200, .5, .08, .5], '宇宙を渡ってきたガジガジ。目を離したすきに、勇者のすぐ横にいる。'],
  ['cosmolizard', 'lizard', 'space', 'コスモリザード', 'meteorClaw', '流星の爪', '4回に1回の攻撃が3倍のクリティカル', [230, .6, 250, .55, .1, .5], '爪に流れ星を宿したトカゲ。4回目のひっかきは隕石のように重い。'],
  ['planetturtle', 'turtle', 'space', '惑星ガメ', 'satellite', '衛星軌道', 'まわりを回る衛星が、2マス以内の勇者を叩く', [220, .55, 30, .4, .1, .55], '甲羅が小さな惑星になったカメ。まわりを小さな衛星が回っている。'],
  ['galaxysiren', 'aqua', 'space', 'ギャラクシーセイレーン', 'milkyWay', '天の川の歌', '6秒ごとに水の中の勇者（4マス以内）を眠らせる', [240, .6, 180, .45, .1, .6], '天の川の歌を歌う人魚。水の中で聞いた勇者は星を数えながら眠ってしまう。'],
  ['stareater', 'dragon', 'space', '星喰いの天竜', 'blackHole', 'ブラックホール', '10秒ごとに左右の勇者を自分のとなりへ引き寄せる', [245, .7, 260, .4, .05, .45], '星を食べて育った天の竜。口の奥のブラックホールが、勇者を引きずり込む。'],
  ['luna', 'lilith', 'space', '月の女王ルナ', 'moonPhase', '満ち欠け', '攻撃力が10秒ごとに1倍→2倍→1倍と満ち欠けする', [230, .5, 50, .3, .12, .75], '月の満ち欠けとともに力が変わる女王。満月の10秒間は手がつけられない。'],
  ['voidone', 'mana', 'space', '虚空の外なるもの', 'voidHole', '虚空の穴', '倒されるとその場に30秒間の穴。踏んだ勇者は入り口へ戻される', [255, .5, 270, .2, .03, .35], '宇宙の外側からやって来た何か。消えた後にも、ぽっかりと虚空の穴が残る。'],
  // ----- 次元種：色が反転し、体の縁がノイズのようにずれる -----
  ['bugmoss', 'moss', 'dim', 'バグゴケ', 'dataBake', 'データ化け', '吸った養分を魔分に変えて吐く', [320, .7, 300, .6, .2, .9], '世界のデータがずれて生まれたコケ。吸った養分が、吐く時には魔分に化けている。'],
  ['uragaeri', 'bug', 'dim', 'うらがえりガジガジ', 'reverseHeal', '逆転ダメージ', '2マス以内の勇者が受ける回復が、ダメージに変わる', [175, .7, 165, .6, .2, .9], '裏返った次元から来たガジガジ。影の向きが逆で、近くでは回復魔法まで裏返る。'],
  ['fractallizard', 'lizard', 'dim', 'フラクタルリザード', 'fractal', '自己相似分裂', 'HPが半分を切ると、HP半分の分身を1体生む（1回だけ）', [28, .85, 35, .7, .2, .9], '鱗が幾何学模様に分かれたトカゲ。追い詰められると、小さな自分を生み出す。'],
  ['mobius', 'turtle', 'dim', 'メビウスガメ', 'rewind', '時間の巻き戻し', 'HPが0になると1回だけ満タンで復活', [80, .7, 70, .6, .2, .9], '甲羅に∞の模様があるカメ。倒されても、時間が巻き戻ってまた起き上がる。'],
  ['mirrorsiren', 'aqua', 'dim', '鏡像セイレーン', 'mirror', '鏡の水面', '水の中で受けた攻撃の30%を攻撃した勇者に返す', [8, .85, 15, .75, .2, .9], '水面に左右逆の姿が映る人魚。水の中で斬りつけると、鏡の自分に斬り返される。'],
  ['zerodragon', 'dragon', 'dim', '虚数竜ゼロ', 'rift', '次元の裂け目', '左右のブレスの通り道に3秒間の裂け目。触れた勇者に継続ダメージ', [190, .7, 195, .6, .2, .9], '鱗が格子状にずれた竜。ブレスが通った後には、次元の裂け目がしばらく残る。'],
  ['parallellilith', 'lilith', 'dim', '並行世界のリリス', 'twin', 'もう一人の私', '魔力弾を撃つ時、並行世界の自分ももう1発撃つ（2発）', [100, .6, 95, .5, .2, .9], 'ときどき半透明の別の姿が重なるリリス。弾は必ず2発飛んでくる。'],
  ['janus', 'mana', 'dim', '次元の門番ヤヌス', 'gate', '次元の門', '20秒ごとに魔法陣の近くの仲間を、勇者のそばの魔法陣へワープさせる', [48, .4, 50, .2, .2, .9], '前と後ろに顔を持つ門番。魔法陣と魔法陣をつなぎ、仲間を勇者の目の前へ送り込む。'],
];
const NM = {};                       // id → 定義
(function buildNewMonsters() {
  for (const [id, g, cat, name, ab, abName, abText, col, flavor] of NM_LIST) {
    const E = EVO[g]; if (!E) continue;
    const base = MONSTERS[E.tree[4]], C = NM_CATS[cat];
    MONSTERS[id] = { ...base, name, hp: Math.round(base.hp * C.hp), atk: Math.round(base.atk * C.atk * 10) / 10, lvl: 5, group: g, side: true, nm: cat, nmab: ab, breeds: base.breeds };
    delete MONSTERS[id].skill;
    if (ab === 'fossil') { MONSTERS[id].life = 0; MONSTERS[id].hungerDecay = 0; }
    NM[id] = { id, g, cat, name, ab, abName, abText, col, flavor };
    SIDE_SKILL[id] = `【${C.name}】${abName}：${abText}`;
    DEX.splice(DEX.findIndex(d => d.kind === 'trap'), 0, { id, kind: 'monster', nm: true, cond: `${C.name}：${C.cond}`, text: flavor });
  }
})();
const NM_BY = {};                    // カテゴリ → 系統 → id
for (const id in NM) { const n = NM[id]; (NM_BY[n.cat] ||= {})[n.g] = id; }
// ----- 図鑑の説明（クスッと笑える版）：新種48体 -----
const NM_FUNNY = {
  pearlmoss: '体の中で真珠を育てている高級志向のコケ。倒されると粒がこぼれて掘りパワーになるので、魔王からは「歩く貯金箱」と呼ばれている。本人はあまりうれしくない。',
  opalbug: '見る角度で色が変わる甲羅が自慢のガジガジ。勇者が「きれい…」と見とれている間にかじるのが必勝パターン。かじられた勇者は二度と宝石店に行けなくなる。',
  goldlizard: '白金のうろこを持つリザード。そばにいるだけで仲間のトカゲが急に背筋を伸ばし、攻撃力まで上がる。本人は特に何もしておらず、ただ立っているだけである。',
  gemturtle: '翡翠の甲羅を背負ったカメ。産む卵の10個に1個が宝石入りなので、卵を温めながら毎回ガチャを引いている気分らしい。ハズレの子にも分け隔てなく優しい。',
  moonsiren: '月長石の鱗を持つ人魚。水の中の仲間を毎秒回復してくれるが、本人いわく「ただのぬるま湯」。魔物たちの間では、ダンジョンで一番予約の取れない温泉と言われている。',
  diamonddragon: '透きとおった鱗の竜。どんな攻撃も半分しか通らないが、ブレスを吐くと鱗に反射して自分が一番まぶしい。目を細めて戦うので、表情が常に不機嫌そうに見える。',
  rosequartz: '淡い桃色の石の肌を持つリリス。エレメントを1体食べただけで分裂するので、ダイエットという言葉とは無縁の人生を送っている。食後は必ず家族が一人増える。',
  onyximp: '黒い石でできた小悪魔。倒されても影の契約で魔法陣だけはきっちり残していく。退職届のかわりに引き継ぎ資料を完璧に残していく、几帳面なタイプ。',
  ashmoss: '燃え尽きた灰が固まって動き出したコケ。触れた勇者は足が重くなる。本人もずっと「燃え尽きた」と言っているが、繁殖だけはしっかり続けている。',
  rustbug: '錆びた牙でかじるガジガジ。かじられた鎧はその日のうちに赤茶けて呪われる。鍛冶屋の売り上げに一番貢献している魔物として、町では密かに感謝されている。',
  doomlizard: '滅びゆく軍団の最後の将。HPが3割を切ると攻撃も速さも2倍になる。「追い詰められてからが本番」が口ぐせで、夏休みの宿題も最終日に全部終わらせるタイプ。',
  doomturtle: 'ひび割れた甲羅から熱い湯気を噴くカメ。湯気に包まれた勇者は道に迷う。本人は「サウナです」と言い張っており、整った勇者を何人も見送ってきた。',
  doommermaid: '沈んだ王国の人魚。にごった水をかき回して、同じ水の中の勇者をじわじわ削る。昔はきれいな水が好きだったが、今は「にごっている方が落ち着く」らしい。',
  ashdragon: '灰をまき散らす竜。灰をかぶった勇者は5秒間どんな回復も受けつけない。僧侶たちの間では「一番相手にしたくない竜」ランキングで毎年1位を取っている。',
  twilightwitch: '日が沈む瞬間にだけ笑う魔女。撃つ弾には黄昏色の呪いがこもっている。朝は極端に弱く、午前中に話しかけると返事が三文字しか返ってこない。',
  herald: '終わりを告げに来た悪魔。10秒ごとに一番弱っている勇者を名指しで宣告する。宣告の文面は毎回ていねいに考えているので、読み上げる前に少し咳払いをする。',
  ambermoss: '琥珀の中で何万年も眠っていたコケ。一度に吸う量も吐く量も3倍。長い眠りのせいで時代感覚がずれており、いまだに勇者を「若いの」と呼ぶ。',
  trilobite: '太古の海から生き残ったガジガジ。寿命もなく、何も食べなくても平気な顔をしている。仲間が「おなかすいた」と騒ぐたびに、遠い目をして三億年前の話を始める。',
  raptor: '群れで狩りをした古代のトカゲ兵。仲間が近くにいるほど強くなるが、一人になると急に口数が減る。休み時間はいつも誰かの隣にいる。',
  archelon: '太古の海を泳いだ巨大ガメ。いる場所の通路に少しずつ水がわいてくる。本人は「ちょっと海を持ってきただけ」と言うが、掃除する側の身にもなってほしい。',
  ammonite: '巻き貝の冠をかぶった巫女。水の中で祈ると仲間の水棲系が2倍の勢いで増える。祈りの内容は毎回「にぎやかになりますように」だけで、願いがかなうたびに水槽が狭くなる。',
  tyranno: '大地を揺らして歩く太古の竜。HP半分の勇者まで丸のみにできる。「まだ元気なのに！」という抗議は、口の中なので誰にも届かない。',
  ancientprincess: '滅びた王国の言葉を話す巫女姫。8秒ごとに話しかけてくるが、内容が難しすぎて聞いた勇者はみんな眠ってしまう。本人は熱心な歴史の授業のつもりでいる。',
  stele: '古い石碑に封じられていた魔神。にらまれた勇者は3秒間石のように固まる。自分もずっと石碑だったので、固まっている時間の過ごし方にはやたら詳しい。',
  nanoslime: '無数の小さな機械でできたスライム。10秒ごとに自分を複製する。複製された側も自分が本物だと思っているので、毎朝の点呼が長い。',
  mechabug: 'ドリルの腕を持つ機械のガジガジ。どんな結界も鎧も気にせず穴をあける。オレンジのランプが回り出したら、勇者は防具の保証書を探し始める。',
  cyberlizard: '光学迷彩をまとうトカゲ。攻撃の半分は空を切る。迷彩の調子がいい日は自分でも自分の手が見えず、ご飯をよくこぼす。',
  turtletank: '甲羅が砲塔になったカメ。4秒ごとに上下左右へ砲撃する。動きは相変わらずカメなので、狙いを定めている間に勇者が横を通り過ぎていくこともある。',
  aquadrone: 'ピンクのライトで水中を照らす無人機。水の中の勇者には魚雷が必ず当たる。操縦しているのが誰なのかは、本人も含めて誰も知らない。',
  mechadragonz: '紫のビームを吐く機械の竜。ビームは壁にぶつかるまでまっすぐ伸びる。「Z」の意味を聞かれるたびに説明が長くなるので、最近は誰も聞かない。',
  androidlilith: '黄緑のセンサーで勇者を捉えるアンドロイド。撃った弾は曲がり角まで追いかけていく。説明書の注意書きに「逃げても無駄です」と小さく書いてある。',
  biodemon: '赤い回路が脈打つ改造悪魔。攻撃の速さは2倍だが、おなかの減る速さも2倍。戦っている時間より、何か食べている時間の方が長い。',
  nebulaslime: '星雲のかけらから生まれたスライム。吐き出すしずくには養分も魔分も入っている。お得なセット商品のようなコケとして、土壁たちから大人気。',
  spacebug: '宇宙を渡ってきたガジガジ。8秒ごとに一番近い勇者のとなりへワープする。振り向くとそこにいるので、勇者からは「ホラー映画の撮り方」と言われている。',
  cosmolizard: '爪に流れ星を宿したトカゲ。4回目のひっかきは隕石のように重い。勇者が回数を数え始めたことに気づいてからは、3回目のあとに少し間を空けるようになった。',
  planetturtle: '甲羅が小さな惑星になったカメ。まわりを衛星が回っていて、近づいた勇者をコツンと叩く。衛星には名前があるらしいが、教えてもらえた者はいない。',
  galaxysiren: '天の川の歌を歌う人魚。水の中で聞いた勇者は星を数えながら眠ってしまう。本人は観客がみんな寝るので、自分の歌が下手なのではないかと少し悩んでいる。',
  stareater: '星を食べて育った天の竜。10秒ごとに左右の勇者を自分のとなりまで引き寄せる。好き嫌いはないが、星の次に勇者を食べると「味が薄い」と文句を言う。',
  luna: '月の満ち欠けとともに力が変わる女王。10秒ごとに攻撃力が1倍と2倍を行き来する。満月の10秒間は機嫌もいいが、そのぶん手加減もしない。',
  voidone: '宇宙の外側からやって来た何か。倒されても虚空の穴を残し、踏んだ勇者を入り口まで送り返す。勇者がスタート地点に戻されるたび、どこからか拍手が聞こえる。',
  bugmoss: '世界のデータがずれて生まれたコケ。吸った養分が、吐く時には魔分に化けている。本人も仕組みはわかっておらず、聞かれると「仕様です」とだけ答える。',
  uragaeri: '裏返った次元から来たガジガジ。近くにいると勇者の回復魔法まで裏返り、ダメージになる。僧侶が一番泣きたくなる瞬間を作るのが、唯一の特技にして趣味。',
  fractallizard: '鱗が幾何学模様に分かれたトカゲ。HPが半分を切ると、小さな自分を一体生み出す。分身にも分身ができそうな顔をしているが、それは一回だけと決まっている。',
  mobius: '甲羅に∞の模様があるカメ。倒されても一度だけ時間が巻き戻り、満タンで起き上がる。勇者の「やったか！？」というセリフを、いちばん多く聞いてきた魔物。',
  mirrorsiren: '水面に左右逆の姿が映る人魚。水の中で斬りつけると、攻撃の3割が鏡から返ってくる。鏡の中の自分のほうが性格がきついらしく、本人はたまに謝っている。',
  zerodragon: '鱗が格子状にずれた竜。ブレスの通り道に次元の裂け目がしばらく残る。名前の「ゼロ」は、計算すると答えがいつも合わないことから付いたらしい。',
  parallellilith: 'ときどき半透明の別の姿が重なるリリス。弾を撃つと、並行世界の自分ももう1発撃ってくれる。どちらが本物かでたまにケンカになるが、弾はどちらも本物。',
  janus: '前と後ろに顔を持つ門番。魔法陣と魔法陣をつなぎ、仲間を勇者の目の前へ送り込む。送られた仲間は毎回「心の準備をさせて」と言うが、聞き入れられたことはない。',
};
for (const id in NM_FUNNY) { const d = DEX.find(e => e.id === id); if (d) d.text = NM_FUNNY[id]; if (NM[id]) NM[id].flavor = NM_FUNNY[id]; }
// ----- 図鑑の説明（クスッと笑える版）：亜種の新体型（とげとげ・ふわふわ）×10系統×4形態 -----
const SUB_TEXT2 = {
  moss: {
    toge: ['背中に紺のトゲが生えたコケ。這うたびにトゲが壁に引っかかるので、移動速度はいつもより少し遅い。', 'トゲが増えて、殴った勇者の手まで痛くなった。本人は「スキンシップが苦手なだけ」と主張している。', '王になったが、玉座にトゲが刺さって座れない。仕方なく立ったまま政務をこなしている。', 'トゲの数はダンジョン一。ただ、寝返りを打つたびに自分のトゲで目が覚めるので、慢性的に寝不足。'],
    fuwa: ['わたあめのようにふくらんだコケ。殴ってもふわっとかわされるので、勇者がだんだん自信をなくしていく。', 'ふわふわが増して、風が吹くと少し浮く。養分を配りに行ったはずが、たまに隣の部屋に着地する。', '王になってもふわふわ。家来たちが謁見のたびに撫でていくので、威厳が積み上がらない。', 'ダンジョン一ふわふわな帝王。勇者の剣も三割は空を切るが、本人は撫でられたと思って喜んでいる。'],
  },
  bug: {
    toge: ['殻に紺のトゲを生やしたガジガジ。コケをかじろうとすると自分のトゲが先に刺さるので、食事にやたら時間がかかる。', 'トゲで殴り返すのが得意になった。勇者が手を押さえてうずくまるのを見て、少しだけ申し訳なさそうにする。', '王になったら家来がトゲをよけて歩くようになり、なぜか行列が自然にできるようになった。', 'トゲに覆われた甲虫の帝王。誰にも抱きしめてもらえないのが、唯一の悩み。'],
    fuwa: ['綿毛のような毛をまとったガジガジ。かじる姿までなんとなくかわいいので、勇者が攻撃をためらう。', 'ふわふわすぎて足が毛に埋もれ、どれが足なのか自分でもわからない。', '王になって毛並みの手入れ係を三匹雇った。その三匹はすぐにコケに食べられた（逆ではない）。', '綿の帝王。勇者の攻撃をふわりとかわし、毛玉だけを残して去っていく。'],
  },
  lizard: {
    toge: ['背中にトゲの列が生えたリザード。ムシを食べる時にトゲが邪魔で、いつも少し前かがみ。', '殴った勇者に痛みを返すので、勇者の間では「素手厳禁」の札が配られている。', '王になってトゲの手入れに一日二時間かけている。そのぶん訓練の時間が減った。', 'トゲの鎧をまとったトカゲの帝王。抱きつき攻撃ができないことだけが心残り。'],
    fuwa: ['ふかふかの毛が生えた、トカゲにしては珍しいリザード。仲間からは「本当にトカゲ？」と毎日聞かれる。', 'ふわふわのしっぽで勇者の剣をいなす。本人は武術のつもりだが、見た目はただ揺れている。', '王になってからは昼寝の時間が倍に増えた。毛布がいらない体質なので、どこでも寝られる。', 'ふわふわの帝王。勇者の攻撃をかわすたびに毛が舞い、通路がいつも少しほこりっぽい。'],
  },
  mana: {
    toge: ['トゲだらけのデーモン。魔法陣から呼ばれて出てくる時、毎回どこかに引っかかる。', '殴った勇者に痛みを返す悪魔。いたずらも痛いので、仲間の悪魔からも少し距離を置かれている。', '王になったらマントにトゲが刺さって脱げなくなった。夏場はつらい。', 'トゲの魔王帝。拍手をすると手が痛いので、勝利の宴ではうなずくだけにしている。'],
    fuwa: ['もふもふの毛におおわれたデーモン。悪魔なのに、子どもの勇者に抱っこをせがまれて困っている。', 'ふわっと攻撃をかわすたびに毛が舞う。本人は華麗な回避のつもりだが、見た目はほぼ毛布。', '王になっても威圧感が出ない。にらんでも「かわいい」と言われるので、最近は目を閉じている。', 'もふもふの魔王帝。触れた勇者の三割は戦意を失う……というのは噂で、実際は攻撃がよく外れるだけ。'],
  },
  aqua: {
    toge: ['ハリセンボンのようにトゲを立てる人魚。水中で殴ると痛い思いをするのは殴った方。', 'トゲが増えて、泳ぐと水がザワザワ鳴る。かくれんぼでは毎回すぐ見つかる。', '女王になってからトゲに真珠を飾っている。勇者には痛くて見えていない。', 'トゲの海の帝王。仲間の魚たちはその周りだけ大きく回り道して泳ぐ。'],
    fuwa: ['クラゲのようにふわふわ漂う人魚。殴ろうとすると水と一緒にふわっと流れていく。', 'ふわふわすぎて水に溶けかけている。本人いわく「まだ大丈夫」。', '女王になってからは、ふわふわの冠を水に浮かべている。たまに流されて取りに行く。', 'ふわふわの海の帝王。攻撃をかわしながら漂っているうちに、たまに部屋を一周してしまう。'],
  },
  turtle: {
    toge: ['甲羅にトゲを生やしたカメ。物理には強いうえに殴った手も痛い。勇者の拳には二重につらい。', 'トゲの甲羅で寝返りが打てない。いつも同じ向きで寝ている。', '王になって甲羅のトゲを数えたら百本あった。数え終わった頃には夜が明けていた。', 'トゲ甲羅の帝王。卵を温める時だけは、トゲを全部寝かせる優しさがある。'],
    fuwa: ['甲羅に綿帽子をかぶったようなカメ。ふわっと攻撃をかわすが、そもそも動きは遅い。', '綿帽子が大きくなり、前が見えない。水辺を目指して歩くと、たまに壁に着く。', '王になってから綿帽子を毎朝ととのえている。それで午前中が終わる。', 'ふわふわの甲羅の帝王。勇者の剣が綿に吸いこまれて、たまに抜けなくなる。'],
  },
  element: {
    toge: ['光のトゲを生やしたエレメント。魔分を吸うたびにチクチクする。', '殴った勇者に痛みを返す。触れるなと言っているのに触る勇者が多くて困っている。', '王になったらトゲの光が強くなり、自分でもまぶしい。', 'トゲの元素帝。歩いた跡の土に小さなトゲ模様が残るので、どこを通ったか一目でわかる。'],
    fuwa: ['ふわふわの光をまとったエレメント。そもそも軽いのに、さらに軽くなった。', '風が吹くと漂ってしまうので、魔分を吸う場所を決めるのに苦労している。', '王になってもふわふわ。家来のエレメントにつかまえてもらわないと、玉座にとどまれない。', 'ふわふわの元素帝。勇者の攻撃をかわすたびに光の綿毛が舞い、ちょっとした幻想的な景色になる。'],
  },
  skel: {
    toge: ['骨にトゲが生えたスケルトン。もともと尖っていた骨が、さらに尖った。', '殴ると痛いので、勇者は骨を折る前に心が折れる。', '王になってトゲの骨の冠をかぶった。頭蓋骨に刺さらないよう、毎朝の調整が欠かせない。', 'トゲの骨の帝王。誰かと肩を組むと相手がケガをするので、宴ではいつも一人で踊る。'],
    fuwa: ['骨なのにふわふわの毛が生えたスケルトン。本人も「どこから生えているのか」わかっていない。', 'ふわっと攻撃をかわす。骨の隙間に毛が詰まって、たまにカタカタ鳴らない。', '王になって毛皮のマントを手に入れた。もともとふわふわなので、正直いらなかった。', 'ふわふわの骨の帝王。勇者に「かわいい骸骨」と言われるたび、少しだけ生前を思い出す。'],
  },
  dragon: {
    toge: ['背中にトゲを並べたドラゴン。横にしか歩けないうえにトゲが壁に引っかかるので、移動はさらにゆっくり。', '殴った勇者に痛みを返す竜。丸のみにした勇者からも、腹の中から「痛い」と言われる。', '王になってトゲを磨くのが日課になった。ブレスで磨くので、すぐ焦げる。', 'トゲの竜帝。巣の寝床はトゲの形にくぼんでいて、そこ以外では眠れない。'],
    fuwa: ['もふもふの毛におおわれたドラゴン。ブレスを吐くと毛が焦げるので、本人はいつも少し迷っている。', 'ふわっと攻撃をかわす竜。毛の中に勇者の剣が迷子になることがある。', '王になってからは毛並みのつやを保つため、ブレスは一日三回までと決めている。', 'もふもふの竜帝。丸のみにされた勇者の最後の感想は、たいてい「意外とふかふか」。'],
  },
  lilith: {
    toge: ['ドレスにトゲの飾りをつけたリリス。近寄った勇者が痛い思いをするので、遠くから撃つ必要がなくなりつつある。', '殴られると痛みを返す。そもそも殴られる距離まで近づかれたことがほとんどない。', '女王になってトゲの扇を持つようになった。あおぐと自分の髪に刺さる。', 'トゲの魔女帝。魔力弾にもトゲを生やそうとしたが、弾が重くなって飛ばなかったのでやめた。'],
    fuwa: ['ふわふわの毛皮をまとったリリス。弾を撃つたびに毛がなびいて、少し狙いがぶれる。', 'ふわっと攻撃をかわす魔女。本人は「優雅な身のこなし」と言うが、たいてい毛が当たり判定を吸っているだけ。', '女王になってからは毛皮の手入れに夢中で、勇者が来るまで気づかないこともある。', 'ふわふわの魔女帝。弾の命中率は落ちたが、なぜかファンは増えた。'],
  },
};
for (const g in SUB_LINES) SUB_LINES[g].forEach(ids => ids.forEach((id, f) => {
  const u = MONSTERS[id].sub, t = SUB_TEXT2[g] && SUB_TEXT2[g][u.type] && SUB_TEXT2[g][u.type][f];
  const d = DEX.find(e => e.id === id); if (d && t) d.text = t;
}));
// =====================================================================
//  章の特色（第二編から）：章ごとに1つの系統が、Lv2・新種・亜種のどれかの状態に固定されて生まれる
// =====================================================================
const TWIST_GROUPS = ['moss', 'lizard', 'lilith', 'bug', 'turtle', 'aqua', 'mana', 'dragon', 'skel', 'element'];
const CH_TWIST = {};                 // 編 → 章 → { type, g, id, cat, sub, text }
(function buildTwists() {
  const cats = Object.keys(NM_CATS), subs = Object.keys(SUB.types);
  let n = 0;
  for (let e = 1; e < ED_DATA.length; e++) {
    CH_TWIST[e] = [];
    ED_DATA[e].chapters.forEach((C, ci) => {
      const type = ['lv2', 'nm', 'sub'][n % 3];
      let g = TWIST_GROUPS[(n * 7 + (n / 10 | 0)) % TWIST_GROUPS.length];
      if (e === 1 && ci === 0) g = 'moss'; if (e === 1 && ci === 1) g = 'lizard'; if (e === 1 && ci === 2) g = 'lilith';   // 例：コケLv2／リザード希少種／リリスまんまる亜種
      if (type === 'nm' && !NM_GROUPS.includes(g)) g = NM_GROUPS[n % NM_GROUPS.length];
      const T = { type, g };
      if (type === 'lv2') { T.id = EVO[g].tree[1]; T.text = `${EVO[g].name}がLv2「${MONSTERS[T.id].name}」から生まれる`; }
      if (type === 'nm') { T.cat = e === 1 && ci === 1 ? 'rare' : cats[(n / 3 | 0) % cats.length]; T.id = NM_BY[T.cat][g]; T.text = `${EVO[g].name}がすべて${NM_CATS[T.cat].name}「${MONSTERS[T.id].name}」で生まれる（${NM[T.id].abName}：${NM[T.id].abText}）`; }
      if (type === 'sub') { T.sub = e === 1 && ci === 2 ? 'fat' : subs[(n / 3 | 0) % subs.length]; const ti = subs.indexOf(T.sub); T.id = SUB_LINES[g][ti][0]; T.text = `${EVO[g].name}がすべて${SUB.types[T.sub].name}の亜種「${MONSTERS[T.id].name}」で生まれる（強化するたびに次の形態で生まれる・第4形態まで。生まれた後も育つと次の形態へ）`; }
      CH_TWIST[e][ci] = T;
      C.twist = T;
      n++;
    });
  }
})();

// =====================================================================
//  完全体・究極・超生命体・神：強化でLv10に達した系統の数（2・3・4・5種類以上）で解禁。系統ごとに4段階＝36体
//  ・強化画面の「合成」で掘りパワーを使って生み出し、次のステージの開始時に魔王のそばに現れる（1ステージ1体・倒されなければ次も残る）
//  ・強さはその系統のLv10の 2・4・8・16倍。見た目はLv10の姿＋段階のオーラ（銀の光輪／金の翼／虹の結晶／後光）と大きさ
// =====================================================================
const APEX_GROUPS = ['moss', 'bug', 'lizard', 'mana', 'turtle', 'aqua', 'element', 'dragon', 'lilith'];
const APEX_TIERS = [
  { key: 'perfect',  name: '完全体',   need: 2, mul: 2,  cost: 5000,  col: '#d8e4ff', scale: 1.3, aura: '銀の光輪' },
  { key: 'ultimate', name: '究極',     need: 3, mul: 4,  cost: 10000, col: '#ffd040', scale: 1.6,  aura: '金の翼' },
  { key: 'super',    name: '超生命体', need: 4, mul: 8,  cost: 20000, col: '#ff70f0', scale: 2.0,  aura: '虹色の結晶' },
  { key: 'god',      name: '神',       need: 5, mul: 16, cost: 40000, col: '#fff6c0', scale: 2.2,  aura: '後光と光の輪' },
];
// [id, 系統, 段階, 名前, 能力キー, 能力の説明, 図鑑の一言]
const APEX_LIST = [
  ['ax_greenmother', 'moss', 0, '完全体グリーンマザー', 'greenMother', '10秒ごとにLv10のコケを産む（上限まで）', '子だくさんのコケの母。産んだ子の名前を全部覚えているが、全員「コケ」なので覚えるのは簡単。'],
  ['ax_foresteater', 'moss', 1, '究極フォレストイーター', 'forestEater', '触れた勇者の攻撃力を1割ずつ吸い取り、自分の攻撃力にする', '森ひとつ分を食べたコケ。勇者の力まで少しずつ吸うので、戦うほど勇者の剣がふにゃふにゃになる。'],
  ['ax_hivemind', 'moss', 2, '超生命体ハイブマインド', 'hiveMind', 'いる間、すべてのコケ系が賢くなる（満開の蓮と同じ知能）', 'コケたちの頭脳。全員の考えがつながっているので、会議はいつも一瞬で終わる。'],
  ['ax_arbre', 'moss', 3, '世界樹神アルブル', 'arbre', 'いる間、すべての魔物の最大HPが1.5倍＋毎秒少しずつ回復', '世界樹そのものになったコケの神。枝の一本一本に、昔はニジリゴケだった頃の記憶が宿っている。'],
  ['ax_queengaji', 'bug', 0, '完全体クイーンガジガジ', 'queenGaji', '8秒ごとにムシの卵を産む（Lv10が孵る）', 'ガジガジ帝国の女王。卵を産むたびに「今度こそ礼儀正しい子に」と願うが、全員かじる子に育つ。'],
  ['ax_armoremperor', 'bug', 1, '究極アーマーエンペラー', 'armorEmperor', '周り2マスの仲間が受けるダメージを代わりに受ける（自分は半分しか食らわない）', '鎧の皇帝。仲間をかばうのが生きがいで、かばう相手がいないと少し寂しそうにする。'],
  ['ax_metamorph', 'bug', 2, '超生命体メタモルフ', 'metamorph', 'HPが半分になると繭になり、5秒後に全回復して攻撃力2倍で羽化（1回）', '完全変態を極めたムシ。羽化した後は、繭だった頃の話をされると照れる。'],
  ['ax_inagod', 'bug', 3, '蝗神イナゴッド', 'inaGod', 'いる間ずっと、勇者は回復もMPも使えない', 'あらゆるものを食べ尽くす蝗の神。勇者の薬草も、魔力も、お弁当も残さない。'],
  ['ax_newtking', 'lizard', 0, '完全体ドラゴンニュートキング', 'newtKing', '4秒ごとに左右へ炎のブレス（直線6マス）', 'ついに竜の血に目覚めたトカゲの王。ブレスを吐けた日、嬉しくて一晩中火を吹いていた。'],
  ['ax_saintlizard', 'lizard', 1, '究極セイントリザード', 'saintLizard', '状態異常が効かず、聖騎士・竜騎士の特攻も効かない', '聖なる光をまとったリザード。聖騎士に「仲間じゃないの？」と聞かれ、毎回困った顔をする。'],
  ['ax_reptileorigin', 'lizard', 2, '超生命体レプタイル・オリジン', 'reptileOrigin', '近く（3マス）で倒れた勇者から、リザードの卵が生まれる（Lv10が孵る）', 'すべての爬虫類の始まり。倒れた勇者まで卵に変えてしまうので、勇者ギルドでは出禁扱い。'],
  ['ax_urokogear', 'lizard', 3, '蜥蜴神ウロコギア', 'urokoGear', '物理攻撃を完全にかわす（魔法だけ当たる）', '鱗が歯車のように噛み合った蜥蜴の神。剣をかわす時、カチッといい音がする。'],
  ['ax_hellgate', 'mana', 0, '完全体ヘルゲートキーパー', 'hellGate', '倒されると周りにLv10のデーモンを3体呼ぶ', '地獄の門番。自分が倒れても後輩が3人来るので、門番の仕事に穴が開いたことはない。'],
  ['ax_chaosbringer', 'mana', 1, '究極カオスブリンガー', 'chaosBringer', '攻撃した勇者に、呪い・鈍足・眠りのどれかが必ずかかる', '混沌を運ぶ悪魔。何が起こるかは本人にも分からないので、毎回ちょっと楽しそう。'],
  ['ax_diabolos', 'mana', 2, '超生命体ディアボロス', 'diabolos', '魔王が運ばれると、運んでいる勇者のそばへワープして攻撃する（3秒ごと）', '魔王の影。魔王が連れ去られると誰よりも早く駆けつけるが、着く頃にはだいたい息が切れている。'],
  ['ax_asmodeus', 'mana', 3, '魔神アスモデウス', 'asmodeus', '5秒ごとに、すべての勇者へ七つの罪（呪い・鈍足・混乱・眠り・やけど…）を順番にかける', '七つの大罪を司る魔神。どの罪から配るか、毎朝くじ引きで決めているらしい。'],
  ['ax_eggmother', 'turtle', 0, '完全体エッグマザー', 'eggMother', '15秒ごとに卵を3つ産む（Lv10のカメが孵る）', '大家族のカメの母。卵の数を数えるのが趣味だが、途中でだいたい寝てしまう。'],
  ['ax_spinturtle', 'turtle', 1, '究極スピンタートル', 'spinTurtle', '8秒ごとに甲羅にこもって一直線に突進し、勇者をはね飛ばす', '回転を極めたカメ。突進の後はしばらく目が回っていて、まっすぐ歩けない。'],
  ['ax_aspido', 'turtle', 2, '超生命体アスピドケロン', 'aspido', '動かない。甲羅に蓮が咲き続け、蓮の知能効果がいつも最大', '島と間違えられるほど大きなカメ。背中の蓮畑の手入れで忙しく、移動する暇がない。'],
  ['ax_lifespring', 'turtle', 3, '亀神ライフスプリング', 'lifeSpring', '甲羅から水が湧き続け、水の中の仲間は倒されてもその場で1回蘇る', '不老の泉を背負った亀の神。湧き水は飲むと少し甘いらしいが、勇者は誰も確かめられていない。'],
  ['ax_sirenqueen', 'aqua', 0, '完全体セイレーンクイーン', 'sirenQueen', '8秒ごとに、周り4マスの勇者1人を水の中へ引き寄せる', '人魚たちの女王。歌声で勇者を呼び寄せるが、本人はただ歌の練習をしているつもり。'],
  ['ax_leviathan', 'aqua', 1, '究極リヴァイアサン', 'leviathan', '水の中のとなりの勇者を、HP50%以下なら丸のみにする', '海の王。水の中では無敵だが、陸に上がると急に無口になる。'],
  ['ax_mermaidclone', 'aqua', 2, '超生命体マーメイドクローン', 'mermaidClone', '水の中にいる時、5秒ごとに分身（HP1割・10秒で消える）を出す', '自分をいくらでも増やせる人魚。分身どうしで歌うと、きれいなハモりになる。'],
  ['ax_rlyeh', 'aqua', 3, '海神ルルイエ', 'rlyeh', '水に入った勇者を眠らせ、眠っている勇者へのダメージが3倍になる', '深淵の都で眠る海の神。眠りながら戦っているので、本人は全部夢だと思っている。'],
  ['ax_manareactor', 'element', 0, '完全体マナリアクター', 'manaReactor', '触れている壁の魔分を毎秒増やす（リリス・ドラゴンの土が育つ）', '魔力の炉になったエレメント。近くにいると壁がほんのり温かくなり、冬でも快適。'],
  ['ax_elemcore', 'element', 1, '究極エレメンタル・コア', 'elemCore', '倒されると大爆発（周り3マスの勇者に大ダメージ）＋周りの土の魔分が900に', '元素の核。倒されても周りを魔分だらけにして去っていく、立つ鳥跡を濁すタイプ。'],
  ['ax_astral', 'element', 2, '超生命体アストラルボディ', 'astral', '物理攻撃が効かない（魔法だけ当たる）。6秒ごとに壁をすり抜けて近くの通路へ移る', '霊体になったエレメント。壁をすり抜けられるので、迷路で迷ったことが一度もない。'],
  ['ax_aethernoah', 'element', 3, '虚空神エーテルノア', 'aetherNoah', 'いる間、勇者の魔法・特技のMP消費がすべて2倍', '虚空の神。静かすぎて、近くにいる勇者は呪文を唱えるのに倍の気合いがいる。'],
  ['ax_dragonmother', 'dragon', 0, '完全体ドラゴンマザー', 'dragonMother', '20秒ごとにドラゴンの卵を産む（Lv10のドラゴンが孵る）', '竜の母。卵を温めるのが上手すぎて、たまに卵がゆで卵になりかける。'],
  ['ax_bahamut', 'dragon', 1, '究極バハムート', 'bahamut', '15秒ごとに左右の通路を壁まで焼き払う（やけど）', '竜の王。メガブレイズを吐いた後、通路がきれいに焼けているのを見て満足そうにうなずく。'],
  ['ax_chaosdragon', 'dragon', 2, '超生命体カオスドラゴン', 'chaosDragon', '同じ種類の攻撃（物理・魔法）を受けるたびに1割ずつ効きにくくなる（最大7割）', '混沌の鱗を持つ竜。同じ技を二度見せると、もう飽きたという顔をする。'],
  ['ax_typhon', 'dragon', 3, '竜神テュポン', 'typhon', 'いる間ずっと嵐。3秒ごとに落雷が勇者を狙う', '嵐そのものの竜神。洗濯物が乾かないと、魔王から苦情が来ている。'],
  ['ax_ensemble', 'lilith', 0, '完全体リリス・アンサンブル', 'ensemble', '魔力弾を扇状に3発同時に撃つ', '三人分の声で歌うリリス。弾も三重奏で飛んでくるので、勇者はどれをよければいいか迷う。'],
  ['ax_bullethell', 'lilith', 1, '究極リリス・バレットヘル', 'bulletHell', '10秒ごとに上下左右へ弾の雨（12発）', '弾幕の女王。弾の並びにこだわりがあり、きれいに並ばないと撃ち直す。'],
  ['ax_eve', 'lilith', 2, '超生命体リリス・イヴ', 'eve', 'いる間、すべてのリリス系がエレメントを食べなくても20秒ごとに分裂する', 'すべてのリリスの母。家族が増えすぎて、全員の誕生日を覚えるのをあきらめた。'],
  ['ax_selene', 'lilith', 3, '月神セレーネ', 'selene', '20秒ごとに仲間をすべて全回復＋最近倒れた仲間を1体蘇らせる', '月の女神。満月の光を浴びせると仲間が元気になるが、勇者はなぜか眠くなるだけ。'],
];
const APEX = {};                     // id → 定義
const APEX_BY = {};                  // 系統 → [4段階のid]
(function buildApex() {
  for (const [id, g, ti, name, ab, abText, flavor] of APEX_LIST) {
    const E = EVO[g]; if (!E) continue;
    const top = MONSTERS[E.tree[E.tree.length - 1]], T = APEX_TIERS[ti];
    MONSTERS[id] = { ...top, name, hp: Math.round(top.hp * T.mul), atk: Math.round(top.atk * T.mul * 10) / 10, lvl: 10, group: g, side: true, apex: ti, apexab: ab, apexScale: T.scale,
                     big: true, breeds: false, life: 0, hungerDecay: 0 };
    if (ab === 'aspido') MONSTERS[id].mountain = false;
    APEX[id] = { id, g, ti, name, ab, abText, flavor };
    (APEX_BY[g] ||= [])[ti] = id;
    SIDE_SKILL[id] = `【${T.name}】${abText}`;
    DEX.splice(DEX.findIndex(d => d.kind === 'trap'), 0, { id, kind: 'monster', apex: true, cond: `強化でLv10に達した系統が${T.need}種類以上（${E.name}もLv10）の時、強化画面の「合成」で生み出す（掘りパワー${T.cost.toLocaleString()}）`, text: flavor });
  }
})();

// 公開版：勇者の説明文をオリジナルに
Object.assign(SAFE_DESC_BY_ID, {"p1": "村いちばんの力持ちという理由だけで勇者に選ばれた青年。地図を逆さに持ったまま入口から入ってくる。", "p2": "茂みを見ると突っ込まずにいられない狩人。ダンジョンのコケにも頭から飛び込み、毎回ベタベタになって出てくる。", "p3": "陽気な鍛冶屋。魔物の甲羅を見るたびに「いい鉄が取れそうだ」と目を輝かせ、戦闘より素材集めに夢中になる。", "p4": "鍛冶屋ボルトの弟子。怖がりで常に師匠の背中に隠れているが、なぜか一番長く生き残る。", "p5": "片腕に小型大砲を仕込んだ少年。充填に時間がかかるため、撃つ頃には魔物がどこかへ行っている。", "p6": "名門騎士家の三男。家訓を全部暗記しているが、その長さのせいで名乗りの途中に魔物に襲われがち。", "p7": "山ごもり帰りの拳士。修行のしすぎで会話の半分が「押忍」になっており、仲間との意思疎通に難がある。", "p8": "城を抜け出してきた拳法好きの王女。家臣が必死に後を追ってくるため、パーティーが勝手に大所帯になる。", "p9": "酒樽を片手で運ぶ酒場の看板娘。岩盤も素手で砕けるが、虫系の魔物だけはどうしても触れない。", "p10": "荒野を一人で歩いてきた無口な拳法家。拳ひとつで岩を割ると豪語するが、実際はけっこう痛がっている。", "p11": "とんがり帽子が体より大きい小さな魔道士。詠唱は完璧だが、帽子で前が見えず明後日の方向へ撃つ。", "p12": "大爆発の魔法しか覚えていない魔法使い。撃つたびに魔力切れで座り込むため、仲間が交代でおんぶしている。", "p13": "自信だけは誰にも負けない氷の妖精。凍らせた魔物の上で胸を張っているうちに、自分も足元から凍っていく。", "p14": "とても優しい白魔道士。回復が早すぎて、仲間は自分が攻撃を受けたことに気づかないまま進んでいく。", "p15": "金持ちからしか盗まないと言い張る義賊。ダンジョンの宝箱が誰の物なのか、ずっと悩んでいる。", "p16": "古地図を集めるのが趣味の宝探し屋。地図の九割は偽物だが、残り一割を信じて今日も掘り進む。", "p17": "影に溶け込む若き忍者。気配を消すのがうますぎて、仲間にも置いていかれることが多い。", "p18": "黒いマントの怪盗。必ず予告状を出してから侵入するため、魔物たちはいつも準備万端で待ち構えている。", "p19": "大きな背負い袋の行商人。魔物の抜け殻まで値踏みしており、戦闘中も電卓を手放さない。", "p20": "毎日を遊んで暮らす気ままな若者。ダンジョンを巨大な遊び場だと思っており、罠にかかるたびに大喜びする。", "p21": "竪琴を抱えた吟遊詩人。演奏が美しすぎて、味方まで一緒に眠ってしまうのが悩み。", "p22": "情熱的な踊り子。華麗に回りすぎて、自分がどっちを向いているのか分からなくなることがある。", "p23": "動物に好かれやすい獣使い。コケにまで頬ずりするため、いつも服が緑色に染まっている。", "p24": "精霊と心を通わせる召喚士。呼び出した精霊のほうが強いので、本人はいつも後ろで応援している。", "p25": "旅の若き錬金術師。ダンジョンの土を見るたびに成分を分析し始め、なかなか先へ進まない。", "p26": "ジャンプ攻撃が得意な竜騎士。天井の低いダンジョンでは毎回頭をぶつけている。", "p27": "黒い鎧の騎士。見た目は怖いが中身は誰よりも礼儀正しく、魔物にも名乗ってから斬りかかる。", "p28": "無口な流浪の侍。格好よく刀を抜くまでに時間がかかり、その間に戦闘が終わっていることがある。", "p29": "からくり人形を操る機械工。人形の整備に夢中で、本人は戦場のど真ん中で工具を広げている。", "p30": "分厚い鎧の歩兵。鎧が重すぎて一歩進むのに三秒かかるが、そのぶん誰よりも頑丈。", "p31": "森育ちの弓の名手。暗いダンジョンでは的が見えず、勘だけで射っているのに妙に当たる。", "p32": "鈴を鳴らしながら走る忍者。忍ぶ気がまったくないので、魔物にも最初から居場所がバレている。", "p33": "まだ修行中の僧侶。呪文を唱える順番を時々間違え、回復のつもりで仲間を光らせるだけで終わる。", "p34": "剣に魔法をまとわせて戦う才女。どっちも中途半端と言われるのが嫌で、両方を毎日倍練習している。", "p35": "巨大な魔物を狩ることに命をかける狩人。倒した後の素材剥ぎ取りに時間をかけすぎて、次の魔物に襲われる。", "p36": "分厚い眼鏡の学者冒険家。遺物を見つけるたびにスケッチを始めるので、進むのがとても遅い。", "p37": "勇者に憧れる元気な少年。必殺技の名前を毎日考えているが、技そのものはまだできていない。", "p38": "聖職者なのに攻撃魔法のほうが得意な女性。祈りの言葉がいつのまにか爆発の呪文に変わっている。", "p39": "二刀流の若き剣士。両手がふさがっているので、宝箱を開けるたびに剣をいったん床に置く。", "p40": "世界中の迷宮を巡る冒険家。日誌を書くのが趣味だが、内容の半分は食べた物の感想。", "p41": "クールを装う傭兵。仲間の話を聞いていないふりをして、実は全部メモしている。", "p42": "長い銀髪をなびかせる孤高の剣士。登場の演出にこだわりすぎて、入口で毎回ポーズを取る。", "p43": "光の加護を受けた戦士。全身が少し光っているので、暗いダンジョンでは明かり係として重宝されている。", "p44": "時を行き来する若き勇者。過去と未来を行き来しすぎて、今日が何曜日か分からなくなっている。", "p45": "聖なる大樹に選ばれた少年。コケ系の魔物とは妙に気が合い、ついつい話し込んでしまう。", "p46": "竜を倒すことだけを夢見る戦士。ドラゴン以外の魔物には目もくれず、スライムに足を取られて転ぶ。", "p47": "剣の道を極めた剣聖。見切りが鋭すぎて、落ちてくる水滴まで全部斬ってしまう。", "p48": "白ひげの大賢者。禁呪を唱えようとするたびに、長すぎる呪文の途中で居眠りしてしまう。", "p49": "人々に慕われる聖女。祈りの力は本物だが、方向音痴なのでいつも違う通路で祈っている。", "p50": "数々の伝説を残した勇者。武勇伝が長すぎて、仲間は途中から聞き流している。", "p51": "空の神殿で育った勇者。地下が苦手で、天井が低いとすぐに息苦しそうにする。", "p52": "記憶をなくした剣士。自分の名前すら時々忘れるが、魔王を倒すことだけは覚えている。", "p53": "無口でクールな剣士。本当は寂しがりやで、仲間がはぐれるとすぐに探しに行く。", "p54": "光の速さで駆ける剣姫。速すぎて、仲間を置き去りにしたまま魔王の前に着いてしまうことがある。", "p55": "鎧と一体化した機甲兵。雨や水に弱く、魔水の多いダンジョンでは歩き方が慎重になる。", "p56": "赤い鎧の機甲剣士。光の刃は格好いいが、充電が切れると普通の棒になる。", "p57": "全身鎧の賞金稼ぎ。どこから来たのか誰も知らず、兜を脱いだ姿を見た者もいない。", "p58": "雲に乗って旅する小さな旅人。眠くなると雲ごと地面に降りてきて、その場で昼寝を始める。", "p59": "全身金ぴかの自信家の王。宝石の数を数えるのに夢中で、戦いの合図を聞き逃してばかりいる。", "p60": "聖剣に選ばれた若き王。剣が光るたびに眩しくて、本人も目を細めて戦っている。", "p61": "炎の錬成が得意な錬金術師。湿ったダンジョンでは火がつかず、錬成陣を描き直すたびに気まずい沈黙が流れる。", "p62": "白髪の魔物狩り。報酬の交渉が細かく、魔物を倒す前に必ず見積もりを出す。", "p63": "元傭兵の教師。戦闘中でも生徒（仲間）の成績をつけていて、評価が辛い。", "p64": "大剣をかつぐ傭兵団長。腹が減ると力が出ないので、戦闘前には必ず肉を一皿食べる。", "p65": "仲間思いの若き王。全員の名前と誕生日を覚えていて、魔王城でもお祝いを欠かさない。", "p66": "怒りっぽい戦神。壁を殴って八つ当たりするので、ダンジョンが勝手に広がっていく。", "p67": "陽気な悪魔狩り。決めポーズにこだわって、いつも戦闘を一拍遅らせる。", "p68": "冷たい目をした剣士。ロイドとは昔からのライバルで、ダンジョンでも何かと張り合っている。", "p69": "人情に厚い港町の用心棒。倒した魔物にもなぜか説教をしてしまう。", "p70": "どこからともなく現れて勝負を挑んでくる気まぐれな剣客。魔物よりも神出鬼没。", "p71": "大きな鎧に身を包んだ心優しい少年。鎧の中に拾った子猫を隠しているのは、兄には内緒。", "p72": "クールな氷の魔導師。冷え性なので、自分の魔法で寒くなってマフラーを巻いている。", "p73": "雷をまとう老剣士。若い頃の武勇伝を話し始めると止まらず、雷が三回落ちるまで続く。", "p74": "白銀の鎧の聖騎士。鎧を磨くのが趣味で、泥だらけのダンジョンに来ると露骨に嫌そうな顔をする。", "p75": "誇り高い戦闘民族の王子。負けず嫌いで、コケに負けた日は一晩中修行している。", "p76": "山で育った天然の武道家。強い相手を見ると目が輝き、魔王にも笑顔で握手を求める。", "p77": "陽気な冒険船長。腹が減ると戦えないので、ポケットはいつも干し肉でいっぱい。", "p78": "刀の腕は一流だが、極度の方向音痴の剣豪。ダンジョンに入るとまず迷子になる。", "p79": "鼻が利く心優しい剣士。魔物の気持ちまで匂いで分かってしまい、斬るたびにちょっと泣いている。", "p80": "余裕たっぷりの術師。強すぎて退屈なので、わざとハンデをつけて戦っている。", "p81": "城壁を守ってきた兵士。ロープを使ってダンジョンの天井を跳び回る。", "p82": "あらゆる伝説の頂点に立つ勇者。登場するだけで魔物たちがざわつくが、本人はいたって腰が低い。", "s1": "どんな場所でも明るく挨拶する万能冒険家。視聴者の数より魔物の数のほうが多くても、まったく気にせず笑顔で進む。", "s2": "歌声で仲間を鼓舞する聖騎士。高音を出しすぎてコウモリ系の魔物を呼び寄せてしまうのが悩み。", "s3": "何でも試してみたい実験好きの魔導師。罠を見つけると必ず自分で踏んで確かめる。", "s4": "仲間たちと鬼ごっこをしながらダンジョンを攻略する筋肉自慢の団長。魔物も遊びに誘おうとする。", "s5": "港町から来た勇者団のリーダー。罰ゲームで来たはずなのに、いつのまにか誰よりも本気になっている。", "s6": "金色の服をまとった大商人。ダンジョンの土地の値段を計算しながら戦い、儲からないと分かると即撤退する。", "s7": "白いマスクで素顔を隠した暗殺者。マスクの下が実はとても優しい顔だという噂がある。", "s8": "勢いだけで突っ走る若きリーダー。作戦会議は三秒で終わる。", "s9": "夜になると元気になる謎の怪人。昼間のダンジョンでは常に眠そうにしている。", "s10": "とにかく文句を言いたい挑発者。強気な割に引き際が早く、謝る速さはダンジョン一。", "s11": "包丁一本で戦うシェフ。倒した魔物の調理法をつい考えてしまい、メモ帳がレシピでいっぱい。", "s12": "底なしの胃袋を持つお姫様。コケも水も全部おいしそうに見えている。", "s13": "怖い話が大好きな探検隊。本物の怪異種に出会うと、全員そろって気絶する。", "s14": "スピード自慢の剣士。曲がり角でいつも曲がりきれず、壁に激突してから進む。", "s15": "落ち着いた解説が得意な策士。罠を見抜くのは上手だが、仲間が言うことを聞かない。", "s16": "何でも知っている賢者。魔物の名前をすべて言えるが、出会うと緊張して全部忘れる。", "s17": "筋肉を信じる格闘家。ダンジョンの岩も重りの代わりにしてトレーニングしている。", "s18": "口から色々な音を出せる魔術師。魔物の鳴き声までまねできるので、仲間によく誤解される。", "s19": "大がかりな装置を作るのが大好きな発明家。完成した頃には戦いが終わっている。", "s20": "メイクで姿を変える幻術師。湿ったダンジョンが天敵で、常に鏡をチェックしている。", "s21": "世界中を旅するバックパッカー。どこでも寝られるのが特技で、ダンジョンでも昼寝を始める。", "s22": "噂話が大好きな語り部。根拠のない話ばかりするが、たまに本当に当たる。", "s23": "目にも止まらぬ早さで矢を撃つ射手。撃ちすぎて矢がすぐ足りなくなる。", "s24": "古い建物を直すのが生きがいの職人。魔王城の間取りにも勝手に口を出す。", "s25": "辛いものを食べると強くなる炎の魔導師。食べすぎてよく倒れる。", "s26": "時間に正確な長距離走者。一秒でも遅れると落ち込むので、罠にかかると立ち直るまで長い。", "s27": "どんな相手ともまず話し合おうとする外交官。コケには話が通じないことに毎回驚く。", "s28": "動物が大好きな獣使い。魔物をなでようとして、よくかじられている。", "s29": "ゆるい料理が得意な錬金術師。材料が足りなくても、なんとなく美味しく仕上げてしまう。", "s30": "短期決戦が信条の拳士。一分を過ぎると急に疲れて動きが鈍くなる。", "s31": "冒険を始めたばかりの新人。仲間からの応援があると、急に強くなる。", "s61": "異世界でもマイクとモニターを持ち歩き、魔物と戦いながら見物人と喋り続ける豪快な王。声が大きすぎて、ダンジョンの奥まで響き渡る。", "s32": "七つの海を股にかけると自称する女海賊。地下ダンジョンでも船長帽を手放さないが、実はかなりの船酔い体質。", "s33": "ウサギの耳をつけた元気いっぱいの爆破技師。自作の爆弾で壁を吹き飛ばすのが大好きで、たまに自分も煤だらけになる。", "s34": "九つの尾を持つ気まぐれな妖狐の術師。イタズラ好きだが仲間思いで、ピンチの時は幻想的な狐火でパーティーを守る。", "s35": "夜空の星々から力を授かった清らかな聖女。あまりにも眩しい笑顔を向けるため、闇属性の魔物たちは目を細めて後ずさる。", "s36": "美しい歌声と巨大な戦斧を同時に操る異色の歌姫。軽やかなメロディに乗せて重たい一撃を叩き込むギャップの持ち主。", "s37": "由緒ある神社のエリート巫女を自称する少女。神聖な御札を操るが、自分の仕掛けた罠に自分が真っ先に引っかかるドジっ子。", "s38": "深海の宮殿からやってきた内気なメイド。魔物と目を合わせるのは苦手だが、武器を握ると超一流の反射神経を発揮する。", "s39": "実家のパン屋を手伝いながら拳法を極めた元気娘。驚異的なスタミナを誇り、戦いが長引くほどなぜかテンションが上がっていく。", "s40": "いつも大きなおにぎりを頬張っているマイペースな猫又。殺気がまったく感じられないため、トラップすら彼女を素通りしてしまう。", "s41": "体育会系の爽やかな挨拶がトレードマークの騎士。どんな泥沼にハマっても「いいトレーニングっす！」と笑顔で突き進む。", "s42": "白銀のフルプレートアーマーに身を包んだ怪力団長。巨大なメイスを片手で軽々と振り回すが、中身は乙女チックで優しい性格。", "s43": "森の精霊と心を通わせるエルフの弓使い。百発百中の腕前を持つが、ダンジョン内のコケが燃えすぎないかいつも心配している。", "s44": "ラビィを慕ってついてきた陽気な砲撃手。大砲の反動でよく後ろに吹っ飛んでいくが、すぐに起き上がって笑い飛ばすタフガイ。", "s45": "大きな三角帽子をかぶった自称・天才魔導師。魔法の威力は本物だが、大技を放った直後に必ず足をつってうずくまるのが弱点。", "s46": "二振りの妖刀を華麗に舞わせる鬼族の剣士。戦闘の腕前は達人級だが極度の方向音痴で、気づけばいつも別の通路を歩いている。", "s47": "天使の輪を輝かせながら、魔法ではなく圧倒的な握力で魔物をねじ伏せるパワー系天使。岩盤すら素手で握り潰す怪力の持ち主。", "s48": "悪い悪魔を気取ってダンジョンに乗り込んできた少女。しかし根が真面目すぎるため、ついゴミを拾ったり仲間を回復したりしてしまう。", "s49": "涼しげな氷魔法を操る気品あふれるエルフ。腰に下げたお気に入りの水筒（中身は秘密）を一口飲むと、魔法の威力が倍増する。", "s50": "どんな激戦の中でも笑顔を絶やさない百獣の王の狙撃手。ピンチになればなるほど楽しそうに笑いながら的確に急所を撃ち抜く。", "s51": "賑やかな音楽とともに現れる旅のサーカス団長。ジャグリングのように爆弾やアイテムを投げまくり、戦場をドタバタ劇場に変える。", "s52": "黒と白の衣装に身を包んだ深海の掃除屋。魔物を綺麗に片付けるのは得意だが、自分自身がお風呂に入ることだけは頑なに拒む。", "s53": "白衣を翻して戦場を駆け回る早口の化学者。自作の薬品で味方を強化するが、たまに副作用で全員の髪が爆発することがある。", "s54": "武士道を重んじる礼儀正しい侍の少女。どんな強敵に対しても真っ向勝負を挑み、倒した魔物にも丁寧にお辞儀を欠かさない。", "s55": "学級委員長のような口調でパーティーを仕切る少女。ポケットに忍ばせた謎のアイテムで、ダンジョンの生態系を予想外の方向へ狂わせる。", "s56": "高貴なマントを羽織った吸血鬼の貴族。高級回復薬を湯水のように使いながらゴリ押しする現代的な戦法を得意とする。", "s57": "穏やかな笑顔と優しい口調で仲間を癒やす幻影師。しかし怒らせると誰よりも容赦ない広範囲魔法を笑顔のまま連発する。", "s58": "縦ロールの髪と扇子がトレードマークのお嬢様。優雅な挨拶とは裏腹に、分厚いダンジョンの壁を力技で粉砕する豪快さを秘めている。", "s59": "鋭い観察眼とキレのあるツッコミで魔物の弱点を暴く学生剣士。戦意を言葉で削りながら、隙を見せた瞬間に鋭い一閃を叩き込む。", "s60": "華やかなステップと軽快なトークで仲間のテンションを最高潮に引き上げる剣士。ノリと勢いだけでどんなピンチも乗り切ってしまう。"});
