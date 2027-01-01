// 勇者のくせに… ダンジョン生態系シミュレーション（外部ファイル不要・Web Audio API／Canvasのみ）
// render.js：ドット絵スプライトのキャッシュ・オートタイル描画・カメラカリング・パーティクル・弾幕コメント描画
'use strict';
// =====================================================================
//  ドット絵データ（'.' は透明。文字ごとにパレットで色を決める）
// =====================================================================
const TEX = {
  soil: [
  [
    "ccccccacbccccacc",
    "cabaabaacbabbdcb",
    "ccaaabcbdabbbacd",
    "cbbecaabaaaaacad",
    "cabdcdaaadeaaaad",
    "caabebabbadcdcad",
    "caaaaaaaaaadbaad",
    "aeaaaaaacaaebabd",
    "ebaaacbcaacecccd",
    "caaaabeadeeaaaad",
    "dabcabdccaacaced",
    "daaadcacebabaaed",
    "cdcaaaabaaadaabd",
    "cbbaaaacaacbaabd",
    "cacabcdabaababad",
    "cbddddbbdbbdbddd"
  ],
  [
    "ccccaccacacabccb",
    "ccadaabdaabaaaad",
    "aaaaaaaacbaadacd",
    "cabeacbbaaaaacad",
    "cbaaaaaaaeebaead",
    "caaaaaaaaaaabbcb",
    "caeacbacdbccabab",
    "cdbbaaaaacbbbbab",
    "cbbacaaacaceaaab",
    "baaacabaaabbbaad",
    "aaedaaceaaadabab",
    "aadbadaaaaaaaaad",
    "cadbdaaaebaaaaad",
    "caaaaedcbddbbacb",
    "cadaaaaceababaad",
    "cbddddbddddddddd"
  ],
  [
    "ecaccacccbdbcaac",
    "abaabbaabaaaebdd",
    "abaaabaabdaaaabb",
    "caeacaacaeaaaabd",
    "ceaaaaddcedaadcd",
    "caaaaaeaeaaccaad",
    "cadaaccaaadacdab",
    "cbaaacdbdaaaeead",
    "aaccccbaaacaacad",
    "cedeaaaabaaabbcd",
    "aabacaaaadbaaeab",
    "baaccdaaaaebdadd",
    "cabbaaaaabbaaabd",
    "abaaabbaabaaaead",
    "aeaacaadacadaaad",
    "dddbdbdbdddddbdd"
  ]
  ],
  rock: [
  [
    "llmmmlmlddlkmmdk",
    "ddmmmmmmddlkmmdk",
    "ddmmllmmdddkddmk",
    "ddmmllmmddkdddmk",
    "mmddmmddmmkmmmdk",
    "mmddmmddmmmkmmdk",
    "ddmmddddddmkddmk",
    "ddmmddddddkmddmk",
    "mmmmmmmmddmkddmk",
    "mmmmmmmmddmkddmk",
    "ddddddmmddmmkkmk",
    "ddddddmmddmmkkmk",
    "llkkddllmmkkkdkk",
    "llkkddllmmkkkdkk",
    "kkmmddkkmmmmkdmk",
    "kkkkkkkkkkkkkkkk"
  ],
  [
    "mmkllllmkdlmkldk",
    "mmkkddmkddmmkkdk",
    "mmddmmkmddmmllmk",
    "mmddmkmmddmmllmk",
    "ddkkkdddmmmmmmmk",
    "ddkkddddmmmmmmmk",
    "ddkmddllmmmmddmk",
    "ddmkddllmmmmddmk",
    "mmmmkmmmmmddddmk",
    "mmmmmkmmmmddddmk",
    "ddddkmkkmmmmmmdk",
    "dddkmmkkmmmmmmdk",
    "lldkmmmmmmddddmk",
    "llkdmmmmmmddddmk",
    "ddmkkkddmmkkmmdk",
    "kkkkkkkkkkkkkkkk"
  ]
  ],
  floor: [
  [
    "ffgfgfffffffffff",
    "ffffgfffffffffff",
    "fffffffffffffgfh",
    "ggffhggffffgffff",
    "fgfffgfggffffffg",
    "gffffgfffffffffg",
    "ffffffffgfhgfffg",
    "fffffffffffffgfg",
    "ffffffffgfgfffff",
    "fffffffffhfffhff",
    "fhfffffffhhfffhf",
    "fffgfgfffffffgff",
    "gffffffhffffffff",
    "fffffffffffgffff",
    "fffffffffffffgfh",
    "fffgffffffffffff"
  ],
  [
    "fhffgffgffffffff",
    "fffffhffffffffff",
    "ffffhffffffffgff",
    "fffffffffgfffhff",
    "ggfffghfffhffhff",
    "ffffffffffffffhf",
    "gfhffffgffffffff",
    "gffgffffffffgfff",
    "ffffffffffffffff",
    "fffffffffgfffgfg",
    "ffffffffffffffff",
    "gfgfffffffffffff",
    "fgfggffffgffffff",
    "gffhggfhfgfhgfff",
    "fgffffgfffffffgg",
    "ffgffhffgffffhff"
  ]
  ],
  wall: [
  [
    "ccccbcamcdbccccm",
    "adababamadddbaam",
    "aabadadmdaadadam",
    "mmmmmmmmmmmmmmmm",
    "accmdccccaamccda",
    "ssdmssdassamasss",
    "abamadabdaamddaa",
    "mmmmmmmmmmmmmmmm",
    "badcamaacacbcmcc",
    "aaaabmaaddbbbmaa",
    "adbdambabadaambd",
    "mmmmmmmmmmmmmmmm",
    "bmbadaccbmadccaa",
    "ambaababdmaaabaa",
    "dmbadabaamdddaba",
    "mmmmmmmmmmmmmmmm"
  ],
  [
    "bccbcccmaabcacam",
    "abbaaabmadadadbm",
    "aadaaadmabbadaam",
    "mmmmmmmmmmmmmmmm",
    "cdcmccdacccmcccb",
    "addmabadbbbmabdb",
    "aadmabddbaamaaaa",
    "mmmmmmmmmmmmmmmm",
    "ccaacmaaccadcmca",
    "sasssmssaabdsmss",
    "dabdbmadaaaabmad",
    "mmmmmmmmmmmmmmmm",
    "cmaccacccmcbcaac",
    "dmddaabbdmaaaaaa",
    "bmbabaaaamaaabaa",
    "mmmmmmmmmmmmmmmm"
  ]
  ],
  };

const PAL = {
  soil:   { a: '#7a4f2a', b: '#69421f', c: '#8a5c33', d: '#4f3016', e: '#a07448' },
  rock:   { k: '#08080a', d: '#25252b', m: '#383840', l: '#54545e' },
  floor:  { f: '#cdb48c', g: '#b99f76', h: '#dcc8a2' },
  wall:   { m: '#1c120a', a: '#4a2f1b', b: '#43291a', c: '#5e3d24', d: '#38220f', s: '#5a4630' },
  stairs: { k: '#0a0a0a', 1: '#a8a8b0', 2: '#88888f', 3: '#68686f', 4: '#48484f', s: '#c8c8d0' },
  src:    { b: '#2050c0', B: '#50a0ff', W: '#e0f4ff' },
  wet:    { t: '#1a8a9a', T: '#80e8f0' },
  slime:  { k: '#0b3d0b', g: '#3cc43c', W: '#c8ffc8', e: '#0a1a0a', m: '#1a5a1a', d: '#249024' },
  bug:    { k: '#2a1405', O: '#c07020', Y: '#f0c040', e: '#ffffff' },
  lizard: { k: '#0a2a0a', L: '#3a9a3a', l: '#c8e070', e: '#ff2020', w: '#ffffff' },
  egg:    { k: '#3a2a10', E: '#f0e8c0', s: '#a08040' },
  skel:   { k: '#222226', w: '#f4f4f0', s: '#b8b8b0', r: '#ff3030' },
  lore:   { k: '#0a1a3a', B: '#3a7bff', f: '#f8c8a8', e: '#102040', m: '#d04060', p: '#ff80a0', T: '#20b0c0', t: '#80f0ff' },
  kraken: { k: '#200818', R: '#c03060', r: '#ff80a0', e: '#ffffff', w: '#ffffff', m: '#601030' },
  lilith: { k: '#1a0a20', H: '#6a1a8a', f: '#f0c0d0', e: '#200020', m: '#e03070', w: '#3a1050', W: '#8a40c0', D: '#c040a0', d: '#ff80d0' },
  dragon: { k: '#2a0505', R: '#b01020', e: '#ffff40', w: '#700810', W: '#ff5030', Y: '#f0c040' },
  megamoss: { k: '#4a3000', g: '#e0b020', W: '#fff4b0', e: '#201000', m: '#8a6000', d: '#b08010' },
  yawaragoke: { k: '#2a4a06', g: '#9ad02a', W: '#e8ffb0', e: '#102000', m: '#4a7010', d: '#70a018' },
  oogaji:   { k: '#2a0505', O: '#c02a20', Y: '#ff8060', e: '#ffffff' },
  lizardman:{ k: '#05102a', L: '#2a6ad0', l: '#a0d0ff', e: '#ffe040', w: '#ffffff' },
  siren:    { k: '#2a0a2a', B: '#c040c0', f: '#f8d0e8', e: '#200020', m: '#d04060', p: '#ffe080', T: '#e060a0', t: '#ffc0e0' },
  deathknight: { k: '#0a0a14', A: '#3a3a5a', a: '#7a7aa0', r: '#ff3030', w: '#e8e8e0', S: '#6a6a80', s: '#c0a040', g: '#c0a040' },
  demonlord: { h: '#e0d0a0', k: '#0a0010', D: '#5a1a6a', r: '#ff4040', w: '#ffffff', W: '#2a0a3a', P: '#3a1050', o: '#c060ff' },
  manamoss: { k: '#2a0a3a', g: '#9040c0', W: '#d0a0ff', e: '#100010', m: '#501070', d: '#6a2a90' },
  mizugoke: { k: '#053030', g: '#20a0a0', W: '#a0ffff', e: '#001010', m: '#0a5050', d: '#107878' },
  ganesha:  { k: '#1a0a20', O: '#6a3a8a', Y: '#e0c040', e: '#ff4040' },
  tadpole:  { k: '#102030', T: '#3050a0', e: '#ffffff' },
  oosansho: { k: '#1a1408', G: '#6a5a30', g: '#a08a50', e: '#ffe080', m: '#3a2a10', B: '#4a3a20' },
  ankou:    { k: '#060a18', N: '#283860', n: '#5a6a98', e: '#ffffa0', w: '#f0f0f0', L: '#fff080' },
  hydra:    { k: '#061810', H: '#208a60', h: '#80e0a0', e: '#ff3030' },
  cloud:    { k: '#303848', C: '#e0e8f8', c: '#a8b8d0', e: '#203048', m: '#405070', Y: '#fff040' },
  elemental:{ k: '#201040', O: '#e080ff', C: '#ffffff', W: '#ffe060', e: '#300060', m: '#a040e0' },
  // 禁断合体（既存のドット絵を専用カラーで）
  fApoc:  { h: '#ffd040', k: '#000000', D: '#1a1008', r: '#ff2020', w: '#ffe060', W: '#3a2800', P: '#2a1a00', o: '#ffb020' },
  fChim:  { k: '#100018', R: '#7040b0', e: '#40ff80', w: '#300050', W: '#e080ff', Y: '#40e0a0' },
  fWorld: { k: '#200830', O: '#ffe080', c: '#ffffff', C: '#80ffff', W: '#ff80ff', e: '#301000', m: '#ff8040' },
  fSlime: { k: '#103040', g: '#c0fff0', W: '#ffffff', e: '#204060', m: '#80c0ff', d: '#ffc0ff' },
  fLevi:  { k: '#000820', R: '#1040a0', r: '#80c0ff', e: '#ffff60', w: '#ffffff', m: '#002060' },
  element:  { k: '#103040', O: '#40c0e0', c: '#a0f0ff', C: '#ffffff', W: '#ffff80', e: '#002030', m: '#2080a0' },
  lotus:    { p: '#e04080', P: '#ff90c0', w: '#ffffff', y: '#ffe040', g: '#1a7a3a', G: '#40c060' },
  bulb:     { y: '#c0a000', Y: '#ffe040', W: '#ffffff', k: '#808080' },
  pick:     { k: '#202020', S: '#c0c0d0', W: '#a06030' },
  maou:   { h: '#f0d050', k: '#1a0a1a', f: '#8fb08a', r: '#ff3030', w: '#ffffff', p: '#5a1890', P: '#8a48c8', y: '#f0c030', d: '#303050' },
  chest:  { k: '#2a1405', W: '#8a4a1a', w: '#b0682a', y: '#f0c030', Y: '#fff080', d: '#5a2a0a' },
  mimicOpen: { k: '#2a1405', W: '#8a4a1a', w: '#b0682a', y: '#f0c030', r: '#c01818', R: '#ff5050', t: '#ffffff', e: '#ffff00' },
  swamp1: { a: '#5a2a7a', b: '#7a3aa0', c: '#a060d0', d: '#3a1a50' },
  bubbleEx: { k: '#000000', w: '#ffffff', r: '#e02020' },
  bubbleQ:  { k: '#000000', w: '#ffffff', b: '#2040c0' },
  sweat: { b: '#60b0ff', W: '#e0f4ff' },
  leaf:  { g: '#30a030', G: '#80e060' },
  meat:  { R: '#c03020', r: '#ff8060', w: '#f4f0e0' },
  note:  { k: '#ffe060' },
  fire:  { y: '#fff060', o: '#ff9020', r: '#ff4010', R: '#ffffff' },
  ice:   { c: '#40a0ff', C: '#c0f0ff', W: '#ffffff' },
  heal:  { k: '#106010', G: '#60ff60' },
  bite:  { k: '#000000', w: '#ffffff' },
};
// 養分・魔分はレベルごとに表示する文字を増やす
const NUT_PAL = [null,
  { a: '#2fae2f', A: '#5fe05f' },
  { a: '#2fae2f', A: '#5fe05f', b: '#3fcf6f', B: '#7dffa0', W: '#e8fff0' },
  { a: '#2fae2f', A: '#5fe05f', b: '#3fcf6f', B: '#7dffa0', W: '#e8fff0', c: '#a0e020', C: '#e0ff60' }];
const MANA_PAL = [null,
  { p: '#7a2fc0', P: '#c070ff', W: '#f0d8ff' },
  { p: '#7a2fc0', P: '#c070ff', W: '#f0d8ff', q: '#a040ff', Q: '#e0a0ff' },
  { p: '#7a2fc0', P: '#c070ff', W: '#f0d8ff', q: '#a040ff', Q: '#e0a0ff', w: '#e8e0f0', k: '#1a0a20' }];

// 勇者は共通の形をジョブごとの色に塗り分ける（兜 H/h・鎧 B・ブーツ b・盾 S/z・ベルト y）
const HERO_BASE_PAL = { k: '#111111', f: '#f0c090', e: '#000000', w: '#e8e8f8', g: '#c08020' };
const HERO_PAL = {
  warrior: { H: '#3a7bff', h: '#a8c8ff', B: '#2a5ad8', b: '#1a3080', S: '#c8c8d0', z: '#f0c030', y: '#f0c030' },
  thief:   { H: '#e0a020', h: '#ffe080', B: '#8a6a20', b: '#4a3a10', S: '#8a6040', z: '#c8c8d0', y: '#c8c8d0' },
  mage:    { H: '#a040e0', h: '#d8a8ff', B: '#7020b0', b: '#401060', S: '#8040c0', z: '#f0c030', y: '#f0c030' },
  priest:  { H: '#f4f4f4', h: '#ffffff', B: '#e0e0a0', b: '#a09060', S: '#f4f4f4', z: '#e03030', y: '#e03030' },
  hero:    { H: '#ff4060', h: '#ffb0c0', B: '#c02040', b: '#600018', S: '#f0c030', z: '#c02040', y: '#ffe060' },
  knight:  { H: '#c0c0d0', h: '#ffffff', B: '#4a5a8a', b: '#202a4a', S: '#c0c0d0', z: '#3a7bff', y: '#f0c030' },
  archmage:{ H: '#6020c0', h: '#c090ff', B: '#401090', b: '#200850', S: '#6020c0', z: '#ffe040', y: '#ffe040' },
  paladin: { H: '#f0e0a0', h: '#ffffff', B: '#d0d0e0', b: '#808090', S: '#f0e0a0', z: '#e03030', y: '#f0c030' },
  sage:    { H: '#40c0a0', h: '#b0ffe0', B: '#208070', b: '#104038', S: '#40c0a0', z: '#ffffff', y: '#f0c030' },
  buddy:   { H: '#ff9040', h: '#ffd0a0', B: '#a05020', b: '#502810', S: '#c0c0d0', z: '#ff9040', y: '#ffe060' },
};

const SPRITES = {
  nutOverlay: [
    "................",
    "..a.........c...",
    ".aAa.......cCc..",
    "..a.........c...",
    "................",
    "......b.........",
    ".....bWb........",
    "....bBWBb...a...",
    ".....bBb...aAa..",
    "......b.....a...",
    "..........c.....",
    ".c.......cWc....",
    "cCc.....cCCCc...",
    ".c.......cWc....",
    "..........c.....",
    "................",
  ],
  manaOverlay: [
    "................",
    "..p.............",
    ".pPp............",
    ".pWp.......q....",
    "pPPPp.....qQq...",
    ".pPp......qWq...",
    "..p......qQQQq..",
    "..........qQq...",
    "...........q....",
    "................",
    "....www.........",
    "...wkwkw........",
    "...wwwww........",
    "....wkw.........",
    "................",
    "................",
  ],
  srcOverlay: [
    "................",
    "...b............",
    "..bBb.......b...",
    "..bWb......bBb..",
    ".bBBBb.....bWb..",
    "..bBb.....bBBBb.",
    "...b.......bBb..",
    "............b...",
    "................",
    "......b.........",
    ".....bBb........",
    ".....bWb........",
    "....bBBBb.......",
    ".....bBb........",
    "......b.........",
    "................",
  ],
  wetOverlay: [
    "................",
    "..t.........t...",
    ".tTt.......tTt..",
    ".tTt.......tTt..",
    "..t.........t...",
    "................",
    "......t.........",
    ".....tTt........",
    ".....tTt....t...",
    "......t....tTt..",
    "...........tTt..",
    "..t.........t...",
    ".tTt............",
    ".tTt.....t......",
    "..t.....tTt.....",
    ".........t......",
  ],
  stairs: [
    "kkkkkkkkkkkkkkkk",
    "ks111111111111sk",
    "k11111111111111k",
    "kkkkkkkkkkkkkkkk",
    "k22222222222222k",
    "k22222222222222k",
    "k22222222222222k",
    "kkkkkkkkkkkkkkkk",
    "k33333333333333k",
    "k33333333333333k",
    "k33333333333333k",
    "kkkkkkkkkkkkkkkk",
    "k44444444444444k",
    "k44444444444444k",
    "k44444444444444k",
    "kkkkkkkkkkkkkkkk",
  ],
  slime1: [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "......kkkk......",
    "....kkggggkk....",
    "...kgWWgggggk...",
    "..kgWWgggggggk..",
    "..kggggggggggk..",
    "..kggeggggeggk..",
    "..kggggmmggggk..",
    "..kdggggggggdk..",
    "...kkddddddkk...",
    "................",
  ],
  slime2: [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "......kkkk......",
    "....kkggggkk....",
    "..kkgWWgggggkk..",
    ".kgWWgggggggggk.",
    ".kggggeggeggggk.",
    ".kgggggmmgggggk.",
    ".kdggggggggggdk.",
    "..kkddddddddkk..",
  ],
  bug: [
    "................",
    "................",
    "................",
    ".....k....k.....",
    "......k..k......",
    "....kkkkkkkk....",
    "...kOOOOOOOOk...",
    "..kOeOOOOOOeOk..",
    "..kOOOOOOOOOOk..",
    "..kYYkYYkYYkYk..",
    "..kOOOOOOOOOOk..",
    "..kYYkYYkYYkYk..",
    "...kOOOOOOOOk...",
    "..k.kkkkkkkk.k..",
    ".k..k......k..k.",
    "................",
  ],
  lizard: [
    "................",
    "....kkkkk.......",
    "...kLLLLLk......",
    "...kLeLLLLkk....",
    "...kLLLLLLLLk...",
    "...kLLLkwkwkk...",
    "....kLLLLLLk....",
    "..kkLLLLLLLLkk..",
    ".kLkLlllllLkLk..",
    ".kLkLlllllLkLk..",
    "..k.kLllllLk.k..",
    "....kLLLLLLk....",
    "....kLLkkLLk..LL",
    "...kLLk..kLLkLLk",
    "...kLLk..kLLLk..",
    "..kkkk...kkkk...",
  ],
  egg: [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "......kkkk......",
    ".....kEEEEk.....",
    "....kEEsEEEk....",
    "....kEEEEsEk....",
    "....kEsEEEEk....",
    "....kEEEEEEk....",
    ".....kEEEEk.....",
    "......kkkk......",
    "................",
  ],
  skel: [
    "................",
    ".....kkkkkk.....",
    "....kwwwwwwk....",
    "...kwwwwwwwwk...",
    "...kwrrwwrrwk...",
    "...kwrrwwrrwk...",
    "...kwwwkkwwwk...",
    "....kwwwwwwk....",
    "....kwkwkwwk....",
    ".....kkkkkk.....",
    "......kwwk......",
    "..kwkwwwwwwkwk..",
    "..kw.kswwsk.wk..",
    "..ww.wwwwww.ww..",
    "......w..w......",
    ".....ww..ww.....",
  ],
  lore: [
    "................",
    ".....kkkkk......",
    "....kBBBBBk.....",
    "...kBBffffBk....",
    "...kBfeffefk....",
    "...kBBffmfBk....",
    "..kBBkffffkBk...",
    "..kBkppffppkBk..",
    "..kBkffffffkBk..",
    "...kkTTTTTTkk...",
    "....kTTtTTTk....",
    ".....kTTtTTk....",
    "......kTTTk.....",
    ".......kTTk.....",
    "......kTTkTTk...",
    ".....kTTk.kTTk..",
  ],
  kraken: [
    "................",
    "................",
    ".....kkkkkk.....",
    "....kRRRRRRk....",
    "...kRRrRRRRRk...",
    "...kRRRRRRRRk...",
    "..kRReeRRReeRk..",
    "..kRRwkRRRwkRk..",
    "..kRRRRRRRRRRk..",
    "...kRRRmmRRRk...",
    "..kRkRRkkRRkRk..",
    ".kRk.kRkkRk.kRk.",
    ".kRk.kRk.kRk.kRk",
    "kRk..kRk.kRk.kRk",
    "kk...kk...kk..kk",
    "................",
  ],
  lilith: [
    "................",
    ".....kkkkk......",
    "....kHHHHHk.....",
    "...kHHffffHk....",
    "...kHfeffefk....",
    "...kHHffmfHk....",
    "ww..kkffffkk..ww",
    "wWw.kDDDDDDk.wWw",
    "wWWwkDdDDdDkwWWw",
    ".wWWkDDDDDDkWWw.",
    "..wwkDDDDDDkww..",
    "....kDDDDDDk....",
    ".....kDDDDk.....",
    ".....kD..Dk.....",
    ".....kf..fk.....",
    ".....kk..kk.....",
  ],
  dragon: [
    "................",
    "..kk......kk....",
    "..kRk....kRk....",
    "...kRkkkkRk.....",
    "...kRRRRRRk.....",
    "..kRReRReRRk....",
    "..kRRRRRRRRk.ww.",
    "..kRkwkwkRRkwWw.",
    "...kRRRRRRkwWWw.",
    "..kRRYYYYRRkWWw.",
    ".kRRYYYYYYRRkw..",
    ".kRRYYYYYYRRk...",
    "..kRRRRRRRRk.kk.",
    "..kRRk..kRRkkRk.",
    "..kkk...kkk.kk..",
    "................",
  ],
  deathknight: [
    "................",
    ".....kkkkkk.....",
    "....kAAAAAAk....",
    "...kAAaAAAAAk...",
    "...kAAkrkkrkAk..",
    "...kAAAAAAAAk...",
    "....kAwwwwAk....",
    "..SSkkAAAAkk.w..",
    ".SsSkAAaAAAAkw..",
    ".SsSkAAAAAAAkw..",
    ".SsSkAAAAAAAkw..",
    "..SSkkAAAAAkkg..",
    "....kAAkkAAk....",
    "....kAAk.kAAk...",
    "...kAAAk.kAAAk..",
    "...kkkkk.kkkkk..",
  ],
  demonlord: [
    ".h............h.",
    ".hh..kkkkkk..hh.",
    "..hhkDDDDDDkhh..",
    "W...kDrDDrDk...W",
    "WW..kDDDDDDk..WW",
    "WWW.kDkwwkDk.WWW",
    "WWWWkkDDDDkkWWWW",
    "WWWkPPkDDkPPkWWW",
    ".WWkPPPDDPPPkWW.",
    "..WkPPPPPPPPkW..",
    "...kPPPooPPPk...",
    "...kPPPooPPPk...",
    "....kPPPPPPk....",
    "....kPPkkPPk....",
    "...kPPk..kPPk...",
    "...kkk....kkk...",
  ],
  maou: [
    "..h..........h..",
    "..hh........hh..",
    "...hhkkkkkkhh...",
    "....kffffffk....",
    "...kfrrffrrfk...",
    "...kffffffffk...",
    "...kffwkkwffk...",
    "..ppkffffffkpp..",
    ".pPPpkyyyykpPPp.",
    ".pPppkkyykkppPp.",
    "pPpppkkkkkkpppPp",
    "pPpppkddddkpppPp",
    "pPpppkddddkpppPp",
    "pPppkddddddkppPp",
    "ppppkkkkkkkkpppp",
    ".pppp.kk.kk.ppp.",
  ],
  hero: [
    "......kkkk......",
    ".w...kHHHHk.....",
    ".w..kHHhHHHk....",
    ".w..kHHHHHHk....",
    ".w..kHffffHk....",
    ".w..kfeffefk....",
    ".w...kffffk.....",
    "ggg.kBBBBBBkSSS.",
    ".f.kBBhBBBBkSzSk",
    ".fkkBBhBBBBkSzzS",
    "..kBBBhBBBBkSzSk",
    "...kyyyyyyykSSk.",
    "....kBBkBBk.kk..",
    "....kBBkBBk.....",
    "...kbbbkbbbk....",
    "...kkkkkkkkk....",
  ],
  tadpole: [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "......kkkk......",
    ".....kTTTTk.....",
    "....kTeTTeTk....",
    "....kTTTTTTk....",
    ".....kTTTTkk....",
    "......kkkkTTk...",
    "...........kTk..",
    "............kTk.",
    "............k...",
    "................",
  ],
  element: [
    "................",
    ".......c........",
    "......cCc.......",
    ".....cCWCc......",
    "....kOOOOOk.....",
    "...kOOOOOOOk....",
    "..kOOeOOOeOOk...",
    "..kOOOOOOOOOk...",
    "..kOOOOmmOOOk...",
    "...kOOOOOOOk....",
    "....kOOOOOk.....",
    ".....kkkkk......",
    "......c..c......",
    ".....c....c.....",
    "....c......c....",
    "................",
  ],
  // ----- 新モンスター（水棲系の亜種・エレメンタル） -----
  oosansho: [
    "................",
    "................",
    "................",
    "................",
    "....kkkkkk......",
    "...kGGGGGGkk....",
    "..kGgGGGGGGGk...",
    ".kGGeGGGeGGGGk..",
    ".kGGGGGGGGGGGGk.",
    ".kGmmmmmGGGgGGk.",
    "..kGGGGGGGGGGGGk",
    "..kBBkkBBBBkkGGk",
    "..kBk.kBk.kBk.kk",
    "..kk..kk..kk....",
    "................",
    "................",
  ],
  ankou: [
    "........L.......",
    "........kL......",
    ".........k......",
    "....kkkkkkk.....",
    "...kNNNNNNNk....",
    "..kNNeNNNNNNk...",
    ".kNNNNNNNNNNNk..",
    ".kNwkwkwkwkNNNk.",
    ".kNkkkkkkkkNNNNk",
    ".kNwkwkwkwkNNNk.",
    "..kNNNNNNNNNNk..",
    "...knnnnnnnnk.kk",
    "....kkkkkkkk.knk",
    "..............kk",
    "................",
    "................",
  ],
  hydra: [
    ".kk......kk.....",
    "kHHk....kHHk..kk",
    "kHeHk..kHeHk.kHk",
    ".kHHk..kHHk.kHeH",
    "..kHk..kHk..kHHk",
    "..kHk..kHk.kHHk.",
    "..kHHkkHHk.kHk..",
    "...kHHHHHkkHHk..",
    "...kHhHhHHHHk...",
    "..kHHHHHHHHHk...",
    "..kHhHhHhHHk....",
    "...kHHHHHHk.....",
    "....kkHHHk......",
    "......kHHk......",
    ".......kk.......",
    "................",
  ],
  cloud: [
    "................",
    "................",
    ".....kkkk.......",
    "....kCCCCk.kk...",
    "..kkCCCCCCkCCk..",
    ".kCCCCCCCCCCCCk.",
    "kCCcCeCCCeCCCcCk",
    "kCCCCCCCCCCCCCCk",
    ".kcCCCmmmCCCCck.",
    "..kkcccccccckk..",
    "....kkkkkkkk....",
    "......Y...Y.....",
    ".....Y...Y......",
    "......Y...Y.....",
    ".......Y...Y....",
    "................",
  ],
  elemental: [
    ".......W........",
    "......WOW.......",
    ".....kOWOk......",
    "....kOOOOOk.....",
    "...kOOCOCOOk....",
    "..kOOeOOOeOOk...",
    "..kOOOOOOOOOk...",
    "W.kOOOOmmOOOk.W.",
    ".WkOOOOOOOOOkW..",
    "..WkOOOOOOOkW...",
    "....kOOOOOk.....",
    ".....kOOOk......",
    "......kOk.......",
    ".....W.k.W......",
    "....W.....W.....",
    "................",
  ],
  lotus: [
    "................",
    "................",
    "................",
    "................",
    "......pp........",
    ".....pPPp.......",
    "....pPwPPp......",
    "....pPPyPp......",
    "..ggpPPPPpgg....",
    ".gGGgppppgGGg...",
    "gGGGGGgggGGGGGg.",
    ".gGGGGGGGGGGGg..",
    "..ggggggggggg...",
    "................",
    "................",
    "................",
  ],
  pick: [
    "................",
    "....kkkkkk......",
    "..kkSSSSSSkk....",
    ".kSSkkkkkkSSk...",
    "kSk...kk...kSk..",
    "kk....kk....kk..",
    "......kk........",
    "......kWk.......",
    "......kWk.......",
    "......kWk.......",
    "......kWk.......",
    "......kWk.......",
    "......kWk.......",
    "......kWk.......",
    "......kWk.......",
    "......kkk.......",
  ],
  bulb: [
    "..yyy...",
    ".yYYYy..",
    ".yYWYy..",
    ".yYYYy..",
    "..yYy...",
    "..kkk...",
    "..kkk...",
    "........",
  ],
  chest: [
    "................",
    "................",
    "................",
    "..kkkkkkkkkkkk..",
    ".kwwwwwwwwwwwwk.",
    ".kwWWWWWWWWWWwk.",
    ".kWWWWWWWWWWWWk.",
    ".kyyyyyyyyyyyyk.",
    ".kyYyyykkyyyYyk.",
    ".kWWWWWkYkWWWWk.",
    ".kWWWWWWkWWWWWk.",
    ".kwWWWWWWWWWWwk.",
    ".kyyyyyyyyyyyyk.",
    ".kddddddddddddk.",
    "..kkkkkkkkkkkk..",
    "................",
  ],
  mimicOpen: [
    "..kkkkkkkkkkkk..",
    ".kwwwwwwwwwwwwk.",
    ".kWWeWWWWWWeWWk.",
    ".kyyyyyyyyyyyyk.",
    ".krtrtrtrtrtrtk.",
    ".krRRRRRRRRRRrk.",
    ".krRRRRRRRRRRrk.",
    ".krRRRRRRRRRRrk.",
    ".ktrtrtrtrtrtrk.",
    ".kyyyyyyyyyyyyk.",
    ".kWWWWWWWWWWWWk.",
    ".kwWWWWWWWWWWwk.",
    ".kyyyyyyyyyyyyk.",
    ".kWWWWWWWWWWWWk.",
    "..kkkkkkkkkkkk..",
    "................",
  ],
  swamp1: [
    "aaabaaaaaabaaaaa",
    "abaaaaccaaaaabaa",
    "aaaaacddcaaaaaaa",
    "aabaaccccaaabaaa",
    "aaaaaaaaaaaaaaaa",
    "aaaaaaaaaabaaaaa",
    "abaaaaaaacccaaba",
    "aaaabaaacddddcaa",
    "aaaaaaaaaccccaaa",
    "aaaaaaaaaaaaaaaa",
    "aacccaaabaaaaaaa",
    "acddcaaaaaaaabaa",
    "aacccaaaaaaaaaaa",
    "aaaaaaabaaaaccaa",
    "abaaaaaaaaaacdca",
    "aaaaabaaaaaaacca",
  ],
  swamp2: [
    "aaabaaaaaabaaaaa",
    "abaaaaaaaaaaabaa",
    "aaaaaccaaaaaaaaa",
    "aabaacdcaaaabaaa",
    "aaaaaccaaaaaaaaa",
    "aaaaaaaaaabaaaaa",
    "abaaaaaaaaaaaaba",
    "aaaabaaaaccccaaa",
    "aaaaaaaaacddddca",
    "aaaaaaaaaaccccaa",
    "aaaaaaaabaaaaaaa",
    "aacccaaaaaaaabaa",
    "acdddcaaaaaaaaaa",
    "aacccaaabaaaacca",
    "abaaaaaaaaaaacda",
    "aaaaabaaaaaaaaaa",
  ],
  bubbleEx: [
    "kkkkkkk.",
    "kwwrwwk.",
    "kwwrwwk.",
    "kwwrwwk.",
    "kwwwwwk.",
    "kwwrwwk.",
    "kkkkkkk.",
    "..kk....",
  ],
  bubbleQ: [
    "kkkkkkk.",
    "kwbbbwk.",
    "kwwwbwk.",
    "kwwbbwk.",
    "kwwwwwk.",
    "kwwbwwk.",
    "kkkkkkk.",
    "..kk....",
  ],
  sweat: [
    "...b....",
    "...b....",
    "..bWb...",
    "..bbb...",
    ".bbWbb..",
    ".bbbbb..",
    "..bbb...",
    "........",
  ],
  leaf: [
    ".....gg.",
    "...gggg.",
    "..gGgg..",
    ".gGgg...",
    ".ggg....",
    "g.......",
    "........",
    "........",
  ],
  meat: [
    "....RR..",
    "...RRRR.",
    "..RRrRR.",
    "..RRRR..",
    ".wRRR...",
    "ww......",
    "w.......",
    "........",
  ],
  note: [
    "....kk..",
    "....kkk.",
    "....k.kk",
    "....k...",
    "..kkk...",
    ".kkkk...",
    ".kkk....",
    "........",
  ],
  fire: [
    "...y....",
    "..yoy...",
    ".yoroy..",
    ".orRro..",
    ".orRro..",
    "..oro...",
    "...o....",
    "........",
  ],
  ice: [
    "...c....",
    "..cWc...",
    ".cWCWc..",
    "cWCCCWc.",
    ".cWCWc..",
    "..cWc...",
    "...c....",
    "........",
  ],
  heal: [
    "..kkk...",
    "..kGk...",
    "kkkGkkk.",
    "kGGGGGk.",
    "kkkGkkk.",
    "..kGk...",
    "..kkk...",
    "........",
  ],
  biteTop: [
    "kkkkkkkkkkkkkkkk",
    "kwwwwwwwwwwwwwwk",
    ".kwk.kwk.kwk.kw.",
    "..k...k...k...k.",
  ],
};

// ---------------------------------------------------------------------
//  スプライト描画関数：2次元配列を1ドットずつ fillRect で描く
// ---------------------------------------------------------------------
function drawSprite(c, sprite, palette, x, y, scale = 1) {
  for (let row = 0; row < sprite.length; row++) {
    const line = sprite[row];
    for (let col = 0; col < line.length; col++) {
      const color = palette[line[col]];
      if (!color) continue;                  // '.' やパレットにない文字は透明
      c.fillStyle = color;
      c.fillRect(x + col * scale, y + row * scale, scale, scale);
    }
  }
}
// 毎フレーム数万回 fillRect しないよう、一度だけ小さなキャンバスに焼き付けて使い回す
const spriteCache = new Map();
function bake(name, sprite, palette) {
  if (spriteCache.has(name)) return spriteCache.get(name);
  const oc = document.createElement('canvas');
  oc.width = sprite[0].length; oc.height = sprite.length;
  drawSprite(oc.getContext('2d'), sprite, palette, 0, 0, 1);
  spriteCache.set(name, oc);
  return oc;
}
// 図鑑の「未発見」用シルエット（全ドットを黒で塗る）
function silhouettePal(pal) { const p = {}; for (const k in pal) p[k] = '#1a1a1a'; return p; }

// 生還してランクが上がった勇者は兜と盾の色が変わる（銀→金）
const RANK_PAL = [{}, { H: '#c8c8d8', h: '#ffffff', S: '#c8c8d8' }, { H: '#f0c030', h: '#fff0a0', S: '#f0c030', z: '#c02020' }];
function heroPal(type, rank = 0) { return { ...HERO_BASE_PAL, ...DECOR_PAL, ...HERO_PAL[type], ...RANK_PAL[rank] }; }
const SIMPLE = {
  slime1: 'slime', slime2: 'slime', bug: 'bug', lizard: 'lizard', egg: 'egg', skel: 'skel', lilith: 'lilith', dragon: 'dragon', lore: 'lore', kraken: 'kraken',
  maou: 'maou', deathknight: 'deathknight', demonlord: 'demonlord', stairs: 'stairs', chest: 'chest', mimicOpen: 'mimicOpen', swamp1: 'swamp1', swamp2: 'swamp1',
  bubbleEx: 'bubbleEx', bubbleQ: 'bubbleQ', sweat: 'sweat', leaf: 'leaf', meat: 'meat', note: 'note',
  fire: 'fire', ice: 'ice', heal: 'heal', biteTop: 'bite', tadpole: 'tadpole', element: 'element', lotus: 'lotus', pick: 'pick', bulb: 'bulb',
};
function img(name) {
  if (SIMPLE[name]) return bake(name, SPRITES[name], PAL[SIMPLE[name]]);
  if (name.startsWith('hero_')) { const [, t, r] = name.split('_'); return bake(name, heroSprite(t, +(r || 0)), heroPal(t, +(r || 0))); }
  const sw = { megamoss1: ['slime1', 'megamoss'], megamoss2: ['slime2', 'megamoss'], manamoss1: ['slime1', 'manamoss'], manamoss2: ['slime2', 'manamoss'],
               mizugoke1: ['slime1', 'mizugoke'], mizugoke2: ['slime2', 'mizugoke'], ganesha: ['bug', 'ganesha'] }[name];
  if (sw) return bake(name, SPRITES[sw[0]], PAL[sw[1]]);
  if (name === 'src') return bake(name, SPRITES.srcOverlay, PAL.src);
  if (name === 'wet') return bake(name, SPRITES.wetOverlay, PAL.wet);
  let m = name.match(/^nut(\d)$/);  if (m) return bake(name, SPRITES.nutOverlay, NUT_PAL[+m[1]]);
  m = name.match(/^mana(\d)$/);     if (m) return bake(name, SPRITES.manaOverlay, MANA_PAL[+m[1]]);
  m = name.match(/^(soil|rock|floor|wall)(\d)$/); if (m) return bake(name, TEX[m[1]][+m[2]], PAL[m[1]]);
  return null;
}
// 図鑑・凡例用：キャラクターIDから代表スプライトを得る（silhouette=trueなら黒塗り）
const chrLvCache = new Map();
function charSprite(id, silhouette) {
  if (!silhouette && LVCOL.on) { const t = lvTierOf(id); if (t >= 1 && t <= 8) { let c = chrLvCache.get(id); if (!c) { c = lvRecolor(charSpriteRaw(id, false), LVCOL.cols[t - 1]); chrLvCache.set(id, c); } return c; } }   // 図鑑・デッキのアイコンもLv色
  return charSpriteRaw(id, silhouette);
}
function charSpriteRaw(id, silhouette) {
  if (!CHAR_DEF[id] && MONSTERS[id] && MONSTERS[id].lvl >= 4) { const e = evoDef(id); return bake((silhouette ? 'sil_' : 'chr_') + id, e.frames[0], silhouette ? silhouettePal(e.pal) : e.pal); }
  if (CHAR_DEF[id]) { const d = CHAR_DEF[id]; const pal = PAL[d[1]]; return bake((silhouette ? 'sil_' : 'chr_') + id, SPRITES[d[0]], silhouette ? silhouettePal(pal) : pal); }
  const map = { moss: ['slime1', 'slime'], bug: ['bug', 'bug'], lizard: ['lizard', 'lizard'], skel: ['skel', 'skel'], lilith: ['lilith', 'lilith'], dragon: ['dragon', 'dragon'],
                lore: ['lore', 'lore'], kraken: ['kraken', 'kraken'],
                megamoss: ['slime1', 'megamoss'], manamoss: ['slime1', 'manamoss'], mizugoke: ['slime1', 'mizugoke'], ganesha: ['bug', 'ganesha'],
                tadpole: ['tadpole', 'tadpole'], element: ['element', 'element'], mimic: ['mimicOpen', 'mimicOpen'], maou: ['maou', 'maou'] };
  let spr, pal;
  if (map[id]) { spr = SPRITES[map[id][0]]; pal = PAL[map[id][1]]; }
  else { spr = SPRITES.hero; pal = heroPal(id); }
  return bake((silhouette ? 'sil_' : 'chr_') + id, spr, silhouette ? silhouettePal(pal) : pal);
}

// ---------------------------------------------------------------------
//  キャラクターのアニメーションフレーム（待機2・歩行2・攻撃1）
//  元の2次元配列を行単位でずらして、呼吸・足踏み・前のめりの各コマを作る
// ---------------------------------------------------------------------
function shiftRows(spr, r0, r1, dx, dy) {
  const h = spr.length, w = spr[0].length;
  const out = spr.map(r => r.split(''));
  // 対象行をいったん消してから、ずらして書き戻す
  for (let r = r0; r <= r1; r++) out[r] = new Array(w).fill('.');
  for (let r = r0; r <= r1; r++) {
    const tr = r + dy;
    if (tr < 0 || tr >= h) continue;
    for (let c = 0; c < w; c++) {
      const ch = spr[r][c];
      if (ch === '.') continue;
      const tc = c + dx;
      if (tc >= 0 && tc < w) out[tr][tc] = ch;
    }
  }
  return out.map(r => r.join(''));
}
const FRAME_IDLE1 = 0, FRAME_IDLE2 = 1, FRAME_WALK1 = 2, FRAME_WALK2 = 3, FRAME_ATK = 4;
function makeFrames(base, base2) {
  const N = base.length, L = Math.round(N * 0.75), s = N >= 32 ? 2 : 1;   // 16ドット・32ドットどちらの絵にも対応
  if (base2) {   // スライム系：伸び縮みの2コマを組み合わせる
    return [base, base2, base2, base, shiftRows(base2, 0, N - 1, 2 * s, 0)];
  }
  const idle2 = shiftRows(base, 0, L - 1, 0, s);                         // 呼吸：上半身が1ドット沈む
  const walk1 = shiftRows(shiftRows(base, L, N - 1, -s, 0), 0, L - 1, 0, -s); // 足を後ろへ・体が浮く
  const walk2 = shiftRows(base, L, N - 1, s, 0);                        // 足を前へ
  const atk = shiftRows(shiftRows(base, 0, L - 1, N >= 32 ? s : 2 * s, 0), L, N - 1, s, 0);  // 前のめりで攻撃（細かい絵は少しだけ）
  return [base, idle2, walk1, walk2, atk];
}
const CHAR_DEF = {
  moss: ['slime1', 'slime', 'slime2'], megamoss: ['slime1', 'megamoss', 'slime2'], manamoss: ['slime1', 'manamoss', 'slime2'],
  yawaragoke: ['slime1', 'yawaragoke', 'slime2'], oogaji: ['bug', 'oogaji'], lizardman: ['lizard', 'lizardman'], siren: ['lore', 'siren'],
  deathknight: ['deathknight', 'deathknight'], demonlord: ['demonlord', 'demonlord'],
  mizugoke: ['slime1', 'mizugoke', 'slime2'], bug: ['bug', 'bug'], ganesha: ['bug', 'ganesha'], lizard: ['lizard', 'lizard'],
  skel: ['skel', 'skel'], lilith: ['lilith', 'lilith'], dragon: ['dragon', 'dragon'], element: ['element', 'element'],
  lore: ['lore', 'lore'], kraken: ['kraken', 'kraken'], tadpole: ['tadpole', 'tadpole'], maou: ['maou', 'maou'],
};
const frameCache = new Map();
function charFrame(id, f) {
  const k = id + '#' + f;
  if (frameCache.has(k)) return frameCache.get(k);
  let frames, pal;
  if (id.startsWith('hero_')) {
    const [, t, r] = id.split('_');
    frames = makeFrames(heroSprite(t, +(r || 0))); pal = heroPal(t, +(r || 0));
  } else if (!CHAR_DEF[id] && MONSTERS[id] && MONSTERS[id].lvl >= 4) {
    const e = evoDef(id); frames = e.frames; pal = e.pal;
  } else {
    const d = CHAR_DEF[id];
    frames = makeFrames(SPRITES[d[0]], d[2] && SPRITES[d[2]]); pal = PAL[d[1]];
  }
  let im = bake('frm_' + k, frames[f], pal);
  const tier = lvTierOf(id); if (tier >= 1 && tier <= 8 && LVCOL.on) im = lvRecolor(im, LVCOL.cols[tier - 1]);   // Lv.2〜9：全系統共通のLv色
  frameCache.set(k, im);
  return im;
}
// ----- Lv色（Lv.2〜9 を全系統共通の色に・③少し濃い） -----
const LVCOL = { on: true, cols: ['#e04848', '#e860a8', '#9858e0', '#4a6ae8', '#30b0d8', '#40b050', '#e0c020', '#f08a28'] };   // 赤→ピンク→紫→青→水→緑→黄→橙
function lvTierOf(id) {
  if (typeof EVO === 'undefined' || !MONSTERS[id]) return -1;
  const e = EVO[MONSTERS[id].group]; return e ? e.tree.indexOf(id) : -1;
}
function lvRecolor(src, hex) {
  try {
    const n = parseInt(hex.slice(1), 16), T = rgbHsl(n >> 16 & 255, n >> 8 & 255, n & 255);
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const g = c.getContext('2d'); g.drawImage(src, 0, 0);
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data, memo = new Map();
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 10) continue;
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      let px = memo.get(key);
      if (!px) {
        const [h, s, l] = rgbHsl(d[i], d[i + 1], d[i + 2]);
        if (l < 0.13 || l > 0.9 || s < 0.18) px = [d[i], d[i + 1], d[i + 2]];                     // 輪郭・目・白・灰色は残す
        else px = hslRgb(T[0], Math.max(0.3, Math.min(0.95, T[1] * 0.85)), Math.max(0.2, Math.min(0.94, T[2] + (l - 0.5) * 0.95)));
        memo.set(key, px);
      }
      d[i] = px[0]; d[i + 1] = px[1]; d[i + 2] = px[2];
    }
    g.putImageData(im, 0, 0); return c;
  } catch (e) { return src; }
}
function rgbHsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
function hslRgb(h, s, l) { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)]; }

// ---------------------------------------------------------------------
//  光（加算合成用の丸いグロー）を色・半径ごとに作り置きする
// ---------------------------------------------------------------------
const glowCache = new Map();
function glow(color, r) {
  const k = color + r;
  if (glowCache.has(k)) return glowCache.get(k);
  const c = document.createElement('canvas');
  c.width = c.height = r * 2;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2);
  glowCache.set(k, c);
  return c;
}

// スキル発動前の白フラッシュ用：同じコマを真っ白に塗ったもの
const whiteCache = new Map();
function whiteFrame(id, f) {
  const k = id + '#' + f;
  if (whiteCache.has(k)) return whiteCache.get(k);
  const src = charFrame(id, f);
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
  whiteCache.set(k, c);
  return c;
}

// ---------------------------------------------------------------------
//  10段階進化の見た目：Lv3の形をもとに、Lv帯ごとに色・飾りを変える
//   Lv4〜6：色相をずらす＋角とトゲ　／　Lv7〜9：燃えるような色＋王冠とマント　／　Lv10：特別色＋王冠と角
// ---------------------------------------------------------------------
const DECOR = {
  horns: [
    "................",
    "................",
    "..1..........1..",
    "..21........12..",
    "...21......12...",
  ],
  crown: [
    "....3..33..3....",
    "....33333333....",
    "....34333343....",
    "....33333333....",
  ],
  cape: [
    "................", "................", "................", "................",
    "................", "................", "................", "................",
    "77............77",
    "787..........787",
    "787..........787",
    "7887........7887",
    "7887........7887",
    "78887......78887",
    ".7777......7777.",
    "................",
  ],
};
const DECOR_PAL = { 1: '#f4ecd8', 2: '#8a7050', 3: '#ffd040', 4: '#ff3060', 7: '#5a0818', 8: '#b02030' };
// 32ドットの絵には飾りを2倍に拡大して重ねる
function decoFor(deco, n) { if (n < 32) return deco; const out = []; for (const r of deco) { const w = r.split('').map(c => c + c).join(''); out.push(w, w); } return out; }
function overlayRows(base, deco) {
  return base.map((row, r) => {
    const d = deco[r];
    if (!d) return row;
    return row.split('').map((ch, c) => d[c] && d[c] !== '.' ? d[c] : ch).join('');
  });
}
function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const f = n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255); };
  return '#' + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, '0')).join('');
}
const LV10_TONE = { moss: [48, 0.35, 1.25], bug: [45, 0.9, 0.55], lizard: [210, 0.12, 1.35], mana: [275, 0.8, 0.5], aqua: [205, 0.95, 1.05] };
function evoPalette(pal, g, lv) {
  const out = {};
  for (const k in pal) {
    const [h, s, l] = hexToHsl(pal[k]);
    if (l < 0.12) { out[k] = pal[k]; continue; }                     // 輪郭の黒はそのまま
    let nh = h, ns = s, nl = l;
    if (lv <= 6) nh = h + 28 * (lv - 3);                              // 上位形態：色相をずらす
    else if (lv <= 9) { const f = 0.35 + 0.2 * (lv - 7); nh = h + (20 - h) * f; ns = Math.min(1, s + 0.3); nl = Math.min(0.85, l * 1.05); }   // 覇王形態：燃える色
    else { const [th, ts, tl] = LV10_TONE[g]; nh = th; ns = ts; nl = Math.min(0.95, l * tl); }   // 神話形態：特別色
    out[k] = hslToHex(nh, ns, nl);
  }
  const cape = lv === 8 ? { 7: '#0a1850', 8: '#2a5ad0' } : lv === 9 ? { 7: '#1a0830', 8: '#7a2ad0', 3: '#ffe680' } : {};   // マント：Lv7＝赤／Lv8＝青／Lv9＝紫（王冠も明るい金）
  return { ...out, ...DECOR_PAL, ...cape };
}
const EVO_BASE = { moss: ['slime1', 'megamoss', 'slime2'], bug: ['bug', 'ganesha'], lizard: ['dragon', 'dragon'], mana: ['demonlord', 'demonlord'], aqua: ['kraken', 'kraken'] };
function evoDef(id) {
  const S = MONSTERS[id], g = S.group, lv = S.lvl, b = EVO_BASE[g];
  const D = k => decoFor(DECOR[k], SPRITES[b[0]].length);
  const decorate = spr => lv <= 6 ? overlayRows(spr, D('horns')) : lv <= 9 ? overlayRows(overlayRows(spr, D('cape')), D('crown')) : overlayRows(overlayRows(spr, D('horns')), D('crown'));
  const base = decorate(SPRITES[b[0]]), base2 = b[2] ? decorate(SPRITES[b[2]]) : null;
  return { frames: makeFrames(base, base2), pal: evoPalette(PAL[b[1]], g, lv) };
}

// ---------------------------------------------------------------------
//  水棲ガメ・サナギ・トカゲの巣・種類別の卵
// ---------------------------------------------------------------------
const pad16 = rows => rows.map(r => (r + '................').slice(0, 16));
Object.assign(PAL, {
  turtle:  { k: '#08200e', H: '#60c060', e: '#ffffff', F: '#4aa84a', S: '#2a7a50', s: '#a0e070', T: '#4aa84a', p: '#e0e0a0' },
  turtle2: { k: '#101420', H: '#6ab0a0', e: '#ffffff', F: '#509080', S: '#5a6478', s: '#c8d0e0', T: '#509080', p: '#e0e0a0' },
  turtle3: { k: '#1a1008', H: '#80a050', e: '#ffff80', F: '#6a8a40', S: '#7a5a3a', s: '#c8a870', T: '#6a8a40', p: '#a0a0a0' },
  pupa:    { k: '#2a1a08', C: '#c8a060', c: '#806030', h: '#f0d8a0' },
  eggLiz:  { k: '#1a3010', E: '#d8f0a8', s: '#5a8a3a' },
  eggTurtle: { k: '#303030', E: '#fafaf0', s: '#b8b8a8' },
  // 進化の卵：ドラゴン（赤〜橙のウロコ柄）・デーモン（深紫の魔紋）。異常個体は色違い
  eggDragon:  { k: '#3a0a00', E: '#ff6a20', s: '#ffd040' },
  eggDragonV: { k: '#2a1800', E: '#ffe060', s: '#ff2040' },
  eggDemon:   { k: '#0a0010', E: '#5a1a80', s: '#d050ff' },
  eggDemonV:  { k: '#000000', E: '#1a0820', s: '#ff40c0' },
  nest:    { Y: '#c8a040', y: '#8a6a20', B: '#f0ece0', b: '#a8a498' },
});
Object.assign(SPRITES, {
  turtle: pad16([
    "................",
    "......kkkk......",
    ".....kHppHk.....",
    ".....kHeeHk.....",
    "......kHHk......",
    "...kk.kkkk.kk...",
    "..kFFkSSSSkFFk..",
    "...kkSsSSsSkk...",
    "....kSSssSSk....",
    "...kSsSSSSsSk...",
    "...kSSSssSSSk...",
    "....kSsSSsSk....",
    "...kkkSSSSkkk...",
    "..kFFk.kk.kFFk..",
    "...kk..kTk.kk...",
    "........k.......",
  ]),
  pupa: pad16([
    "................",
    "......kkk.......",
    ".....kChCk......",
    "....kCcCCCk.....",
    "....kChCcCk.....",
    "...kCCcCCCCk....",
    "...kChCCcCCk....",
    "...kCcCCCChk....",
    "...kCCCCcCCk....",
    "...kChcCCCCk....",
    "....kCCCCcCk....",
    "....kCcChCk.....",
    ".....kCCCk......",
    "......kkk.......",
    "................",
    "................",
  ]),
  nest: pad16([
    "................", "................", "................", "................", "................", "................",
    "................", "................", "................",
    "...y.YY..YY.y...",
    ".YyYyyYBbyYyYy..",
    "YyBByYyyYyyYbBY.",
    ".YyyYyYYyYyyYy..",
    "..YYyyYbBYyYY...",
    "....YYyyYYy.....",
    "................",
  ]),
});
SPRITES.eggLiz = SPRITES.egg; SPRITES.eggTurtle = SPRITES.egg;
SPRITES.eggDragon = SPRITES.egg; SPRITES.eggDragonV = SPRITES.egg; SPRITES.eggDemon = SPRITES.egg; SPRITES.eggDemonV = SPRITES.egg;
Object.assign(SIMPLE, { pupa: 'pupa', nest: 'nest', eggLiz: 'eggLiz', eggTurtle: 'eggTurtle', eggDragon: 'eggDragon', eggDragonV: 'eggDragonV', eggDemon: 'eggDemon', eggDemonV: 'eggDemonV' });
Object.assign(CHAR_DEF, { oosansho: ['oosansho', 'oosansho'], ankou: ['ankou', 'ankou'], hydra: ['hydra', 'hydra'], cloud: ['cloud', 'cloud'], elemental: ['elemental', 'elemental'],
  apocalypse2: ['demonlord', 'fApoc'], chimera: ['dragon', 'fChim'], worldelemental: ['elemental', 'fWorld'], genshislime: ['slime1', 'fSlime', 'slime2'], tensaileviathan: ['kraken', 'fLevi'] });
Object.assign(CHAR_DEF, { kappagame: ['turtle', 'turtle'], yoroigame: ['turtle', 'turtle2'], iwayamagame: ['turtle', 'turtle3'] });
EVO_BASE.turtle = ['turtle', 'turtle3'];
LV10_TONE.turtle = [160, 0.7, 1.15];


// ---------------------------------------------------------------------
//  勇者82名の色分け＋上位ジョブの見た目（マント・王冠）
// ---------------------------------------------------------------------
Object.assign(HERO_PAL, {
  hunter:   { H: '#4a8a30', h: '#a0e080', B: '#3a6a28', b: '#203a10', S: '#a07040', z: '#e0d080', y: '#c08040' },
  fighter:  { H: '#e05030', h: '#ffb090', B: '#a03018', b: '#501808', S: '#e0e0e0', z: '#f0c030', y: '#202020' },
  merchant: { H: '#c0a060', h: '#fff0c0', B: '#806030', b: '#403018', S: '#a08060', z: '#f0d040', y: '#f0d040' },
  bard:     { H: '#40a0d0', h: '#b0e8ff', B: '#2a6aa0', b: '#183850', S: '#d0a060', z: '#ffffff', y: '#f0c030' },
  dancer:   { H: '#ff70b0', h: '#ffd0e8', B: '#d04080', b: '#702040', S: '#ffe080', z: '#ffffff', y: '#ffe080' },
});
function shiftPal(pal, dh, ds = 0, dl = 0) {
  const out = {};
  for (const k in pal) { const [h, s, l] = hexToHsl(pal[k]); out[k] = l < 0.12 || s < 0.08 ? pal[k] : hslToHex(h + dh, Math.min(1, Math.max(0, s + ds)), Math.min(0.9, Math.max(0.1, l + dl))); }
  return out;
}
for (const d of HERO_DATA) {
  const base = HERO_PAL[d.arch], dh = ((d.no * 47) % 90) - 45;
  HERO_PAL[personaId(d.no)] = d.boss ? { ...shiftPal(base, dh, 0.15, 0.02), y: '#ffe040', z: '#ffe040' } : shiftPal(base, dh * 0.6);
}
for (const id in LEGENDS) HERO_PAL[id] = { ...HERO_PAL[LEGENDS[id].arch], ...LEGENDS[id].pal };   // 伝説の勇者（第二編・第三編）
for (const d of STREAMER_DATA) {   // 第四編の配信者勇者：ジョブの色をもとに番号ごとに色相をずらす（ラスボスは金）
  const id = streamId(d.no), base = HERO_PAL[HERO_TYPES[id].arch], dh = ((d.no * 67) % 180) - 90;
  HERO_PAL[id] = HERO_TYPES[id].boss ? { ...shiftPal(base, dh, 0.2, 0.05), y: '#ffe040', z: '#ff40c0' } : { ...shiftPal(base, dh, 0.1, 0.03), y: '#ff70c0' };
}
for (const e of EVENT_STAGES) {   // 狂乱ユニット：黒と赤の狂乱カラー
  const id = frenzyId(e.no), base = HERO_PAL[HERO_TYPES[id].arch];
  HERO_PAL[id] = { ...shiftPal(base, (e.no * 29) % 60 - 30, 0.2, -0.12), y: '#ff2040', z: '#ff3050' };
}
for (const e of URA_EVENTS) {   // 裏イベント特典キャラ：狂乱は赤金、大狂乱は紫金、破壊神は白金
  const id = uraEvId(e.no), base = HERO_PAL[HERO_TYPES[id].arch], t = URA_EVENT_SERIES.findIndex(s => s.id === e.series);
  HERO_PAL[id] = { ...shiftPal(base, [10, 270, 50][t] - 30 + (e.no * 17) % 40, [0.25, 0.2, 0.1][t], [-0.05, -0.1, 0.12][t]), y: ['#ffd84a', '#ffb0ff', '#ffffff'][t], z: ['#ff3050', '#c060ff', '#ffe060'][t] };
}
// 勇者の新ジョブ5種
HERO_PAL.exorcist   = { ...HERO_PAL.priest,  H: '#f0f0ff', h: '#ffffff', B: '#e8e8f8', b: '#a0a0c0', y: '#ffd040', z: '#c02030' };
HERO_PAL.tamer      = { ...HERO_PAL.hunter,  H: '#8a5a20', h: '#c08a40', B: '#6a8a30', b: '#3a5a18', y: '#ff9040', z: '#e03070' };
HERO_PAL.alchemist  = { ...HERO_PAL.mage,    H: '#2a7a7a', h: '#60c0c0', B: '#305a5a', b: '#183030', y: '#a0ff60', z: '#60ff90' };
HERO_PAL.dragoon    = { ...HERO_PAL.knight,  H: '#2040a0', h: '#6080e0', B: '#203070', b: '#101838', y: '#c0d0ff', z: '#40a0ff' };
HERO_PAL.inquisitor = { ...HERO_PAL.paladin, H: '#401018', h: '#802030', B: '#2a0a10', b: '#140408', y: '#e0c080', z: '#ffffff' };
HERO_PAL.seraphim = { ...HERO_PAL.paladin, H: '#fff6d0', h: '#ffffff', B: '#f0e8c0', b: '#c0a050', y: '#ffd040', z: '#ffe060', S: '#ffffff' };   // 天界の最高神
HERO_PAL.imp = { ...HERO_PAL.mage, H: '#5a2080', h: '#c070ff', B: '#301040', b: '#180820', y: '#ff40c0', z: '#ff40c0' };
HERO_PAL.listener = { ...HERO_PAL.bard, H: '#80d8ff', h: '#e0f8ff', B: '#ff8fd0', b: '#803060', z: '#ffd84a', y: '#ffd84a' };
// リスナーの種類ごとの色：有能見物衆＝金とオレンジ／見物衆＝いつもの水色と桃色／山の民＝草色と土色／クロアリ部隊＝黒と赤／古参見物衆＝銀と紫
Object.assign(HERO_PAL, {
  lsyuno:  { ...HERO_PAL.listener, H: '#ffd040', h: '#fff4b0', B: '#ff7a00', b: '#7a3000', z: '#ffffff', y: '#ffffff' },
  lsemon:  { ...HERO_PAL.listener },
  lsyama:  { ...HERO_PAL.listener, H: '#6a8a3a', h: '#c8e0a0', B: '#8a6a40', b: '#4a3420', z: '#d0c080', y: '#d0c080' },
  lsari:   { ...HERO_PAL.listener, H: '#2a2a2e', h: '#70707a', B: '#26262c', b: '#0c0a0a', z: '#ff3030', y: '#ff3030' },
  lskosan: { ...HERO_PAL.listener, H: '#c0c0d4', h: '#ffffff', B: '#7a4ac0', b: '#3a1a60', z: '#e0d0ff', y: '#e0d0ff' },
});
// 上位ジョブはマント（ランク1）、最上位とボスは王冠も
const heroSpriteCache = new Map();
function heroSprite(type, rank) {
  const boss = HERO_TYPES[type] && HERO_TYPES[type].boss, key = type + rank;
  if (heroSpriteCache.has(key)) return heroSpriteCache.get(key);
  let spr = SPRITES.hero;
  if (rank >= 1 || boss) spr = overlayRows(spr, DECOR.cape);
  if (rank >= 2 || boss) spr = overlayRows(spr, DECOR.crown);
  heroSpriteCache.set(key, spr);
  return spr;
}

// ---------------------------------------------------------------------
//  異常種：通常のフレーム画像をもとに、色相シフト・輝度変換（パレットスワップ）した画像を一度だけ作ってキャッシュ
//  描画時は通常と同じ drawImage 1回（追加の負荷なし）
// ---------------------------------------------------------------------
const variantCache = new Map();
function variantPixel(v, r, g, b) {
  const [h, s, l] = hexToHsl('#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join(''));
  if (l < 0.1) return [r, g, b];                                         // 輪郭の黒はそのまま
  let nh = h, ns = s, nl = l;
  if (v === 'aqua') { nh = 195 + (h % 60); ns = Math.min(1, s * 0.6 + 0.25); nl = Math.min(0.9, l * 1.1 + 0.1); }        // 蒼白〜紫
  else if (v === 'fury') { nh = 355 + (h % 20) * 0.5; ns = Math.min(1, s + 0.35); nl = Math.max(0.08, l * 0.55); }      // 赤黒
  else if (v === 'abyss') { nh = 275 + (h % 40) * 0.6; ns = Math.min(1, s * 0.5 + 0.5); nl = Math.max(0.1, l * 0.5); }   // 漆黒〜紫（深淵）
  else if (v === 'holy') { nh = 48 + (h % 30) * 0.4; ns = Math.min(1, s * 0.3 + 0.25); nl = Math.min(0.96, l * 0.6 + 0.42); } // 白金（神威）
  else if (v === 'kaii') { nh = 280 + ((h * 3) % 80); ns = Math.min(1, s * 0.7 + 0.45); nl = Math.min(0.85, Math.abs(0.95 - l) * 0.8 + 0.1); }   // 怪異：反転した紫〜青緑
  else if (v === 'kyoka') { nh = (350 + (h % 30)) % 360; ns = 1; nl = l > 0.55 ? 0.42 : Math.max(0.05, l * 0.35); }                 // 凶禍：赤と黒のまだら
  else if (v === 'daten') { const hi = l > 0.5; nh = hi ? 45 : 270; ns = hi ? 0.95 : 0.35; nl = hi ? Math.min(0.85, l * 0.9 + 0.1) : Math.max(0.08, l * 0.4); }   // 堕天：金と黒
  else if (v === 'taika') { nh = 185 + (h % 30); ns = Math.min(1, s * 0.4 + 0.3); nl = Math.min(0.95, l * 0.5 + 0.5); }             // 退化：淡い水色
  else { nh = 46; ns = 0.95; nl = Math.min(0.93, l * 1.15 + 0.06); }                                                      // 黄金
  const hx = hslToHex(nh, ns, nl);
  return [parseInt(hx.slice(1, 3), 16), parseInt(hx.slice(3, 5), 16), parseInt(hx.slice(5, 7), 16)];
}
function variantFrame(id, f, v) {
  const k = id + '#' + f + '#' + v;
  if (variantCache.has(k)) return variantCache.get(k);
  const base = charFrame(id, f);
  let out = base;
  try {
    const c = document.createElement('canvas'); c.width = base.width; c.height = base.height;
    const g = c.getContext('2d'); g.drawImage(base, 0, 0);
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
    const memo = new Map();
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      let px = memo.get(key); if (!px) { px = variantPixel(v, d[i], d[i + 1], d[i + 2]); memo.set(key, px); }
      d[i] = px[0]; d[i + 1] = px[1]; d[i + 2] = px[2];
    }
    g.putImageData(im, 0, 0); out = c; c.smooth = !!base.smooth;
  } catch (e) { /* 画像を読めない環境では通常の色で描く */ }
  variantCache.set(k, out);
  return out;
}

// ---------------------------------------------------------------------
//  本家仕様の系統（段階②）：本家風ドラゴン・各系統の基本スプライト
// ---------------------------------------------------------------------
PAL.hdragon = { k: '#241004', R: '#a8582a', r: '#dc9058', Y: '#f2dc98', W: '#6a3018', e: '#ffffff' };   // Lv1は銅色（Lv2以降のLv色と見分けやすく）
SPRITES.hdragon = [
  "................",
  "..kk........kk..",
  "..kYk......kYk..",
  "...kRkkkkkkRk...",
  "..kRRRRRRRRRRk..",
  ".kRRekRRRRekRRk.",
  ".kRRkkRRRRkkRRk.",
  ".kRRRRrrrrRRRRk.",
  "kWk.kRRYYRRk.kWk",
  "kWWkRRYYYYRRkWWk",
  "kWWkRYYYYYYRkWWk",
  ".kWkRYYYYYYRkWk.",
  "..kkRRYYYYRRkk..",
  "...kRRkkkkRRk...",
  "..kRRk....kRRk..",
  "..kkk......kkk..",
];
SIMPLE.hdragon = 'hdragon';
CHAR_DEF.dragon = ['hdragon', 'hdragon'];
Object.assign(EVO_BASE, { lizard: ['lizard', 'lizardman'], dragon: ['hdragon', 'hdragon'], element: ['element', 'element'], skel: ['skel', 'skel'], lilith: ['lilith', 'lilith'], mana: ['demonlord', 'demonlord'] });
Object.assign(LV10_TONE, { lizard: [140, 0.55, 1.15], dragon: [46, 0.95, 1.15], element: [190, 0.9, 1.1], skel: [0, 0, 1.2], lilith: [320, 0.85, 1.0], mana: [275, 0.8, 0.5] });
(function honkeCharDefs() {
  const palOf = { lizard: 'lizardman', dragon: 'hdragon', element: 'element', skel: 'skel', lilith: 'lilith', mana: 'demonlord' };
  for (const g in EVO) {
    const b = EVO_BASE[g]; if (!b) continue;
    EVO[g].tree.forEach(id => { const S = MONSTERS[id]; if (S && (S.lvl || 0) < 4 && !CHAR_DEF[id]) CHAR_DEF[id] = [b[0], palOf[g] || b[1], b[2]].filter(Boolean); });
  }
  if (CHAR_DEF.dullahan) CHAR_DEF.dullahan = ['deathknight', 'deathknight'];
})();
// ドラゴンの卵：生まれ変わるLvの色（Lv2〜9はLv色、Lv10は金）
const eggLvCache = new Map();
function eggLvImg(tier) {
  if (eggLvCache.has(tier)) return eggLvCache.get(tier);
  const base = img('eggDragon'), col = tier >= 1 && tier <= 8 ? LVCOL.cols[tier - 1] : '#ffe060';
  const im = lvRecolor(base, col); eggLvCache.set(tier, im); return im;
}

// ---------------------------------------------------------------------
//  亜種（段階③）：体型（まんまる・巨大・ながなが）と2色＋模様の配色。形態が進むと模様・角・王冠が増える
// ---------------------------------------------------------------------
const subDefCache = new Map();
const subHueHd = (a, b) => { const d = Math.abs(((a - b) % 360 + 360) % 360); return Math.min(d, 360 - d); };
// 30種の亜種に、すべて違う主色（12°刻み）を割り当てる：自分の系統の通常種の色から60°以上離し、同じ体型どうしはなるべく離す
let SUB_HUE = null;
function subHueOf(id) {
  if (!SUB_HUE) {
    SUB_HUE = {};
    const famH = {}, used = new Set(), byType = {};
    for (const g in SUB_LINES) { const d = CHAR_DEF[EVO[g].tree[0]], P = PAL[d[1]], cnt = {};
      for (const r of SPRITES[d[0]]) for (const ch of r) if (P[ch]) { const [h, s2, l] = hexToHsl(P[ch]); if (l >= 0.13 && l <= 0.86 && s2 >= 0.12) cnt[ch] = (cnt[ch] || 0) + 1; }
      const dom = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0]; famH[g] = dom ? hexToHsl(P[dom])[0] : 0; }
    const order = []; Object.keys(SUB.types).forEach((ty, ti) => { if (SUB.types[ty].fixH !== undefined) return; Object.keys(SUB_LINES).forEach(g => order.push([g, ti])); });   // 色が決まっている体型（とげとげ・ふわふわ）は除く
    for (const [g, ti] of order) {
      const id1 = SUB_LINES[g][ti][0], same = byType[ti] || (byType[ti] = []);
      let best = null, bs = -1;
      const sib = Object.keys(SUB_HUE).filter(i => MONSTERS[i].group === g).map(i => SUB_HUE[i]);
      for (let k = 0; k < 30; k++) { const h = k * 12 + 6; if (used.has(h) || subHueHd(h, famH[g]) < 60 || sib.some(o => subHueHd(o, h) < 72)) continue;
        const sc = same.length ? Math.min(...same.map(o => subHueHd(o, h))) : 180; if (sc > bs) { bs = sc; best = h; } }
      if (best === null) for (let k = 0; k < 30; k++) { const h = k * 12 + 6; if (!used.has(h)) { best = h; break; } }
      used.add(best); same.push(best);
      for (const id of SUB_LINES[g][ti]) SUB_HUE[id] = best;
    }
  }
  return SUB_HUE[id] || 0;
}
function subDef(id) {
  if (subDefCache.has(id)) return subDefCache.get(id);
  const S = MONSTERS[id], u = S.sub, T = SUB.types[u.type], g = S.group, d = CHAR_DEF[EVO[g].tree[0]];
  let spr = SPRITES[d[0]].slice();
  const n0 = spr.length;
  if (u.form >= 3) spr = overlayRows(spr, decoFor(DECOR.horns, n0));
  if (u.form >= 4) spr = overlayRows(spr, decoFor(DECOR.crown, n0));
  const basePal = { ...PAL[d[1]], ...DECOR_PAL };
  // 体の色（輪郭・白目・飾りを除く）
  const bodyKeys = new Set(Object.keys(PAL[d[1]]).filter(k => { const [h, s, l] = hexToHsl(PAL[d[1]][k]); return l >= 0.13 && l <= 0.86 && s >= 0.12; }));
  { let px = 0, bp = 0; for (const r of spr) for (const ch of r) if (PAL[d[1]][ch]) { px++; if (bodyKeys.has(ch)) bp++; }
    if (bp < px * 0.3) for (const k of Object.keys(PAL[d[1]])) { const [h, s, l] = hexToHsl(PAL[d[1]][k]); if (k !== 'e' && l >= 0.3) bodyKeys.add(k); } }   // 白っぽい系統（スケルトン）は白い体も染める
  // 主色：系統×体型で色相をずらす（系統ごとに36°、体型ごとに120°）。差し色は反対側
  const cnt = {}; for (const r of spr) for (const ch of r) if (bodyKeys.has(ch)) cnt[ch] = (cnt[ch] || 0) + 1;
  const dom = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  const domH = dom ? hexToHsl(basePal[dom])[0] : 0;
  const mainH = T.fixH !== undefined ? T.fixH : subHueOf(id);
  const accH = T.accH !== undefined ? T.accH : (mainH + 150 + u.ti * 30) % 360;
  const pal = { ...basePal };
  for (const k of bodyKeys) {
    const [h, s, l] = hexToHsl(basePal[k]);
    pal[k] = hslToHex(mainH + (h - domH) * (T.fixH !== undefined ? 0.05 : 0.25), Math.min(0.95, T.s + u.form * 0.03), Math.max(0.18, Math.min(T.fixH !== undefined ? 0.93 : 0.82, l + T.l)));   // 色が決まっている体型は明るめまで
  }
  pal.Q = hslToHex(accH, T.accS || 0.8, T.accL ? T.accL[0] : 0.62); pal.q = hslToHex(accH, (T.accS || 0.7) * 0.95, T.accL ? T.accL[1] : 0.36);
  // 模様（第2形態から）：まんまる＝水玉、巨大＝鎧の板、ながなが＝ななめ縞
  const grid = spr.map(r => r.split(''));
  if (u.form >= 2) for (let y = 0; y < n0; y++) for (let x = 0; x < n0; x++) {
    if (!bodyKeys.has(grid[y][x])) continue;
    const nbOk = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => grid[y + dy] && (bodyKeys.has(grid[y + dy][x + dx]) || 'Qq'.includes(grid[y + dy][x + dx])));
    if (!nbOk) continue;                                                   // 縁は残して内側だけ
    const p = T.pat, px = n0 >= 32 ? x >> 1 : x, py = n0 >= 32 ? y >> 1 : y;   // 32ドットの絵は模様も2倍の大きさ
    if (p === 'dots' && ((px + (py % 4 < 2 ? 0 : 2)) % 4 === 1) && py % 2 === 1) grid[y][x] = 'Q';
    else if (p === 'plates' && (py % 4 === 0 || (px % 5 === 0 && py % 4 !== 0))) grid[y][x] = 'q';
    else if (p === 'stripes' && (px + py) % 4 === 0) grid[y][x] = 'Q';
    else if (p === 'spikes' && (px * 3 + py * 5) % 11 === 0) grid[y][x] = 'q';             // とげとげ：紺の斑点
    else if (p === 'fluff' && ((px * 7 + py * 3) % 9 === 0 || (px * 7 + py * 3) % 9 === 1)) grid[y][x] = 'Q';   // ふわふわ：山吹のふくらみ
  }
  // とげとげ型：第1形態から、上と左右の縁に紺のトゲ（外側に1〜2ドット）
  if (T.pat === 'spikes') {
    const st = n0 >= 32 ? 2 : 1, isB = (x, y) => grid[y] && grid[y][x] && grid[y][x] !== '.' && pal[grid[y][x]];
    const add = [];
    for (let x = 0; x < n0; x++) { let y = 0; while (y < n0 && !isB(x, y)) y++; if (y >= n0 || y > n0 * 0.7) continue; if (((x / st) | 0) % 3 === 1) for (let k = 1; k <= 2 * st; k++) if (y - k >= 0) add.push([x, y - k]); }
    for (let y = 0; y < n0 * 0.7; y++) { if (((y / st) | 0) % 3 !== 1) continue; let x = 0; while (x < n0 && !isB(x, y)) x++; if (x < n0 && x - st >= 0) for (let k = 1; k <= st; k++) add.push([x - k, y]); x = n0 - 1; while (x >= 0 && !isB(x, y)) x--; if (x >= 0 && x + st < n0) for (let k = 1; k <= st; k++) add.push([x + k, y]); }
    for (const [x, y] of add) if (grid[y][x] === '.') grid[y][x] = 'q';
  }
  // ふわふわ型：縁のまわりに生成りの綿毛（外側に1ドット、まだらに）
  if (T.pat === 'fluff') {
    const isB = (x, y) => grid[y] && grid[y][x] && grid[y][x] !== '.' && pal[grid[y][x]];
    const add = [];
    for (let y = 0; y < n0; y++) for (let x = 0; x < n0; x++) if (grid[y][x] === '.' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isB(x + dx, y + dy)) && (x * 5 + y * 3) % 4 !== 0 && y < n0 - 2) add.push([x, y]);
    for (const [x, y] of add) grid[y][x] = 'Q';
  }
  // 体型：外接矩形を拡大・縮小して N×N のキャンバスの下中央に置く
  let x0 = n0, y0 = n0, x1 = -1, y1 = -1;
  grid.forEach((r, y) => r.forEach((ch, x) => { if (ch !== '.' && pal[ch]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }));
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, N = T.N * (n0 >= 32 ? 2 : 1);   // 32ドットの絵は亜種も2倍の細かさ
  const w = Math.min(N, Math.round(bw * T.sw)), h = Math.min(N, Math.round(bh * T.sh));
  const out = Array.from({ length: N }, () => new Array(N).fill('.'));
  const ox = Math.floor((N - w) / 2), oy = N - h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[oy + y][ox + x] = grid[y0 + Math.min(bh - 1, Math.floor(y * bh / h))][x0 + Math.min(bw - 1, Math.floor(x * bw / w))];
  const base = out.map(r => r.join(''));
  const legs = Math.round(N * 0.75);
  const frames = [base, shiftRows(base, 0, legs - 1, 0, 1), shiftRows(shiftRows(base, legs, N - 1, -1, 0), 0, legs - 1, 0, -1), shiftRows(base, legs, N - 1, 1, 0), shiftRows(shiftRows(base, 0, legs - 1, 2, 0), legs, N - 1, 1, 0)];
  const def = { N, frames, pal };
  subDefCache.set(id, def);
  return def;
}
// 亜種のアイコン・フレーム
const _subCharFrame = charFrame;
charFrame = function (id, f) {
  if (MONSTERS[id] && MONSTERS[id].sub) { const k = 'sub#' + id + '#' + f; if (frameCache.has(k)) return frameCache.get(k); const D = subDef(id); const im = bake('frm_' + k, D.frames[f], D.pal); frameCache.set(k, im); return im; }
  return _subCharFrame(id, f);
};
const _subCharSpriteRaw = charSpriteRaw;
charSpriteRaw = function (id, silhouette) {
  if (MONSTERS[id] && MONSTERS[id].sub) { const D = subDef(id); return bake((silhouette ? 'sil_' : 'chr_') + id, D.frames[0], silhouette ? silhouettePal(D.pal) : D.pal); }
  return _subCharSpriteRaw(id, silhouette);
};

// ----- エレメント：いただいたドット絵（紫の炎の精）に差し替え -----
PAL.element = { A: '#6852ff', B: '#9170ff', C: '#cd94ff', D: '#ffdcff', E: '#ffbdff', F: '#1e1620', W: '#ffffff' };
SPRITES.element = [
  "................",
  "......A...A.....",
  "...........A....",
  "..........BA....",
  ".........BA.....",
  "......A.BA......",
  ".....A.BCBA.....",
  ".....ABCCBA.....",
  "....ABCDDCBA....",
  "....ABEDWCBA....",
  "....AEFWWFCA....",
  "....AEFWWFCA....",
  "....ABEDDEBA....",
  ".....BBBBBA.....",
  "......AAAA......",
  "................",
];

// ----- いただいたドット絵に差し替え：リリス（16ドット）・ドラゴン／デーモン（32ドット） -----
PAL.lilith = { A: '#085490', B: '#143864', C: '#d8d8d8', D: '#986800', E: '#f0a400', F: '#a80074', G: '#046acc', H: '#050505', I: '#f0fcf8', J: '#d024a0', K: '#c074a8', L: '#808080', M: '#f8c838', N: '#e054a8' };
SPRITES.lilith = [
".GA.........AA..",
"GAAB..MME..ABBB.",
"..BBBNMEEEBBB...",
"....MFNEDDD.....",
"...MMEFDCCDD....",
"...MEHDCCHCDC...",
"....EHICCHCDIGA.",
"....EIIICCDIGAB.",
"...EEFICCFDDIB..",
"....CJFLFFLIIH..",
".CGLFKKKJJFLAIL.",
"..GGKKJJJJFAAIL.",
"..GBAAKJKAABAH..",
"...ABA...ABA.H..",
"....AA...AA..H..",
"................",
];
PAL.hdragon2 = { A: '#00a844', B: '#008636', C: '#005824', D: '#a0976c', E: '#edd97c', F: '#63d491', G: '#efecde', H: '#800000', I: '#354550', J: '#ff0000', K: '#bfbfbf', L: '#ffffff', M: '#6a6447' };
SPRITES.hdragon2 = [
"................................",
"................................",
"................................",
"................................",
"................................",
"................................",
"........G....G..................",
".......GE..A.E..................",
".......GDFABGD..................",
".......FAABGED..................",
"......AAHABED...................",
"FFAA.AAHJABD........AAAAABB.....",
"FAAAAAAAAAAB......AACCCCC.......",
".HLHHAAAABBB.....ACCCCC.........",
"..HHHJAABBBB.....ACCBBB.........",
"...JJBBBBBBA.....ACBBBBB........",
"..BBBB.MMBBAA...ACCBB..........A",
"........DMBAA...ACBB..........A.",
"........DDAAAA.ABBLLAAAAA....AB.",
".........EEAAAAABBAAAAAAAAA.AAB.",
".........GEAAAAAAAAAAAAAAAAAAB..",
".........DDDAAAAAAAAAAAAAAAAAB..",
"..........GEAAAAAAAAAAAAAAAAAB..",
"..........GEEAAAAAAAAAAAAAAAAB..",
"..........DDDAAAAAAAAAAAAAAAAB..",
"..........BEFAABAAAAAAAAABAAB...",
"..........CFAAABCBBAAAABBAABB...",
"..........CFAAABCCBBBBBCAAABC...",
"...........FAAABI....CCCCAAABC..",
"...........FAABCI.......IAAABBC.",
"...........KABBCI........KBBBCC.",
"...........KABBCI........KBBBCC.",
];
PAL.hdemon = { A: '#8531bf', B: '#6f289f', C: '#5b2183', D: '#392555', E: '#285f81', F: '#b071da', G: '#8147a9', H: '#f6fefc', I: '#11001a', J: '#b8c2e0' };
SPRITES.hdemon = [
"................................",
"................................",
"................................",
"................................",
"................................",
"................................",
"................................",
"................................",
"................................",
"................................",
"...........FFFFF................",
"..........GAAAAAFF..FF..........",
"..........BAAAAAA..AAAFF........",
".......GGEBAAAAAAFCAAAAAFF......",
"......GBCEBAAAAAAFCBAAAAAAF.....",
".....GBBCEJHIIIHHFCBAAAAAAAF....",
"....GBBBCEJHIIIHHFCBAAAAAAAF....",
"....GBBBCEJHIIIHHFCBAAABBBAAF...",
"...GBBBBCEBHHHHHAFCBAAABBCCBF...",
"...GBBBBCEBAAAAAAFCBAAABCGECAF..",
"..GBBCBBCEBAAAAAFDCBAAABCG.EAF..",
"..GBBCCBCDEBBBBBFDCBAABBCG..EF..",
"..GBCCCBBCDEEEEEDCBBAABCG...EF..",
"..GAAEDCBCCDDDDDCCBAABBCG....E..",
"..GAG.EDCBCCDDDCBBAAABBCG....E..",
"..GAG.EDDCBCCCCBBAAAABCG........",
"..GG...EDDCBBAAAAAAABBCG........",
"..GG...EDDDCCCCCCCBBBBCG........",
"..EG....EDDDDDDDDDCCBCG.........",
".........EDDDEEEEEDCCCG.........",
"..........EDG.....EDCG..........",
".........EDDG......EDCG.........",
];
Object.assign(SIMPLE, { hdragon2: 'hdragon2', hdemon: 'hdemon' });
// 32ドットの絵は、動いても端が切れないよう周りに余白（左右2・上4）をつけた36ドットにする。ドラゴンは右向きにそろえる（左右反転は進む向きで行う）
const padArt = (rows, mirror) => { const r = rows.map(x => '..' + (mirror ? x.split('').reverse().join('') : x) + '..'); const e = '.'.repeat(r[0].length); return [e, e, e, e, ...r]; };
SPRITES.hdragon2 = padArt(SPRITES.hdragon2, true); SPRITES.hdemon = padArt(SPRITES.hdemon, false);
EVO_BASE.dragon = ['hdragon2', 'hdragon2']; EVO_BASE.mana = ['hdemon', 'hdemon'];
for (const g of ['dragon', 'mana']) EVO[g].tree.forEach(id => { if ((MONSTERS[id].lvl || 0) < 4 || CHAR_DEF[id]) CHAR_DEF[id] = [EVO_BASE[g][0], EVO_BASE[g][1]]; });

// ----- ガジガジムシ：いただいたドット絵（白い縞の体・赤い目・触角）に差し替え。Lv色が乗るように白はごく薄いクリーム色 -----
PAL.bug = { A: '#ece6da', B: '#2b2b2b', C: '#cfc3a8', D: '#94845e', E: '#7a6e58', F: '#d01818' };
SPRITES.bug = [
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  "................",
  ".........A......",
  ".........A......",
  "..ABA.A.AAC.....",
  "..ADADADAAAC....",
  ".EADABADAFAA....",
  "..CDCBCBCCA.....",
  "...A..A..A......",
  "..A..A..A..A....",
  "................",
];
// ムシ系の上位（オオガジガジムシ・ガネーシャ・Lv4〜）も同じ絵にそろえる（違いはLv色と飾り）
PAL.oogaji = { ...PAL.bug }; PAL.ganesha = { ...PAL.bug };
EVO_BASE.bug = ['bug', 'bug'];

// =====================================================================
//  キャラの画質：ドット絵を「Scale2x を2回」で4倍に補完してギザギザを整え、描く時はなめらかに縮小する
// =====================================================================
const PIX_SMOOTH = { on: true, k: 4 };
function scale2x(src) {
  const w = src.width, h = src.height, sg = src.getContext ? src.getContext('2d') : null;
  let sd; if (sg) sd = sg.getImageData(0, 0, w, h); else { const t = document.createElement('canvas'); t.width = w; t.height = h; const tg = t.getContext('2d'); tg.drawImage(src, 0, 0); sd = tg.getImageData(0, 0, w, h); }
  const S = new Uint32Array(sd.data.buffer), out = document.createElement('canvas'); out.width = w * 2; out.height = h * 2;
  const og = out.getContext('2d'), od = og.createImageData(w * 2, h * 2), O = new Uint32Array(od.data.buffer), W2 = w * 2;
  const at = (x, y) => S[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const P = S[y * w + x], A = at(x, y - 1), B = at(x + 1, y), C = at(x - 1, y), D = at(x, y + 1);
    const o = y * 2 * W2 + x * 2;
    O[o] = C === A && C !== D && A !== B ? A : P;
    O[o + 1] = A === B && A !== C && B !== D ? B : P;
    O[o + W2] = D === C && D !== B && C !== A ? C : P;
    O[o + W2 + 1] = B === D && B !== A && D !== C ? D : P;
  }
  og.putImageData(od, 0, 0);
  return out;
}
// 似た色の見分け：エレメントLv4（スピリット）は銀色、ドラゴンLv7（ホーリードラゴン）は白金色にする
const FORBID_ALIAS = { kokuryuou: () => EVO.dragon.tree[9], boneemperor: () => EVO.skel.tree[EVO.skel.tree.length - 1], gaia: () => EVO.turtle.tree[9], nightqueen: () => EVO.lilith.tree[9], mushikou: () => EVO.bug.tree[9] };
const RECOLOR = { kokuryuou: (h, s, l) => [h > 30 && h < 330 ? 0 : 355, 0.75, l * 0.42], boneemperor: (h, s, l) => [44, 0.85, Math.min(0.88, l * 1.05)], gaia: (h, s, l) => [80 + (l - 0.5) * 60, 0.55, l], nightqueen: (h, s, l) => [330 - l * 40, 0.85, l * 0.8], mushikou: (h, s, l) => [150, 0.9, l * 0.85],
  spirit: (h, s, l) => [h, s * 0.12, Math.min(0.92, l * 1.08 + 0.06)], holydragon: (h, s, l) => [46, s * 0.4, Math.min(0.94, l * 1.2 + 0.14)] };
function recolorFrame(src, fn) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); let h = 0, s = 0; const l = (mx + mn) / 2;
    if (l < 0.13) continue;                                // 輪郭の黒はそのまま
    if (mx !== mn) { const dd = mx - mn; s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn); h = mx === r ? ((gg - b) / dd + (gg < b ? 6 : 0)) : mx === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4; h *= 60; }
    const [H2, S2, L2] = fn(h, s, l), hex = hslToHex(H2, Math.max(0, Math.min(1, S2)), Math.max(0, Math.min(1, L2))), n = parseInt(hex.slice(1), 16); d[i] = n >> 16 & 255; d[i + 1] = n >> 8 & 255; d[i + 2] = n & 255; }
  g.putImageData(im, 0, 0); return c;
}
function pixSmooth(im, id) {
  if (!PIX_SMOOTH.on || !im || im.smooth) return im;
  try {
    const g = HD_ART.on ? hdGroup(id) : null;
    if (g && im.width <= 16 && HD_ART.level === 128) { const d = hdDetail(scale2x(hdDetail(scale2x(hdDetail(scale2x(im), g, 2)), g, 2)), g, 2); const o = smoothSoft(id) ? smoothRound(d, 1) : d; o.smooth = true; return o; }   // 試験：128ドット相当
    if (g && im.width <= 16 && HD_ART.level === 64) { const d = hdDetail(scale2x(hdDetail(scale2x(im), g, 2)), g, 2); const o = smoothSoft(id) ? smoothRound(d, 1) : d; o.smooth = true; return o; }   // 試験：64ドット相当（32ドット相当をもう一段細かく）
    if (g && im.width <= 16) { const d = hdDetail(scale2x(im), g, 2); const o = smoothSoft(id) ? smoothRound(d, PIX_SMOOTH.k / 2) : scale2x(d); o.smooth = true; return o; }   // 16ドット → 32ドット相当に描き直してから補完
    if (g) im = hdDetail(im, g, 1);                                                                                               // 32ドットの絵も影と模様を描き足す
    const o = smoothSoft(id) ? smoothRound(im) : scale2x(scale2x(im)); o.smooth = true; return o;
  } catch (e) { return im; }
}
// =====================================================================
//  魔物の絵の高精細化（32ドット相当）：2倍に拡大した絵に、細い輪郭・左上からの光と影・系統ごとの模様・目の光を描き足す
// =====================================================================
const HD_ART = { on: true, level: 32, hi: 0.2, lo: 0.2 };   // level：32＝32ドット相当（採用中）／64・128＝64・128ドット相当（試験）
function hdGroup(id) {
  if (!id || typeof MONSTERS === 'undefined') return null;
  const base = String(id).replace(/^var:/, '').split(/[|#]/)[0];
  if (base.startsWith('hero_')) return null;
  const S = MONSTERS[base]; return S && S.group ? S.group : null;
}
const hdHash = (x, y, k) => { let h = (x * 73856093 ^ y * 19349663 ^ k * 83492791) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function hdDetail(src, g, sc) {
  const w = src.width, h = src.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const cg = c.getContext('2d'); cg.drawImage(src, 0, 0);
  const im = cg.getImageData(0, 0, w, h), d = im.data, o = new Uint8ClampedArray(d);
  const idx = (x, y) => (y * w + x) * 4;
  const op = (x, y) => x >= 0 && y >= 0 && x < w && y < h && o[idx(x, y) + 3] > 40;
  const lum = i => (Math.max(o[i], o[i + 1], o[i + 2]) + Math.min(o[i], o[i + 1], o[i + 2])) / 510;
  const sat = i => { const mx = Math.max(o[i], o[i + 1], o[i + 2]), mn = Math.min(o[i], o[i + 1], o[i + 2]); return mx === 0 ? 0 : (mx - mn) / mx; };
  const dark = (x, y) => op(x, y) && lum(idx(x, y)) < 0.15;
  const white = (x, y) => op(x, y) && lum(idx(x, y)) > 0.86 && sat(idx(x, y)) < 0.18;
  // 縁からの距離（透明マスから4方向に数えて）
  const dist = new Uint8Array(w * h).fill(99), q = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!op(x, y)) { dist[y * w + x] = 0; q.push(y * w + x); }
  for (let k = 0; k < q.length; k++) { const p = q[k], x = p % w, y = (p / w) | 0, dv = dist[p] + 1; if (dv > 8) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const n = ny * w + nx; if (dist[n] > dv) { dist[n] = dv; q.push(n); } } }
  const D = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : dist[y * w + x];
  const mixTo = (i, t, a) => { for (let k = 0; k < 3; k++) d[i + k] = d[i + k] + (t - d[i + k]) * a; };
  const light = (i, a) => a > 0 ? mixTo(i, 255, a) : mixTo(i, 0, -a);
  // ① 輪郭を細く：外側の輪郭（2ドット幅）の内側1ドットを、となりの体の色の暗いトーンに
  if (sc >= 2) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!dark(x, y) || D(x, y) !== 2) continue;
    let best = -1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (op(nx, ny) && !dark(nx, ny) && D(nx, ny) >= 3) { best = idx(nx, ny); break; } }
    if (best < 0) continue;
    const i = idx(x, y); for (let k = 0; k < 3; k++) d[i + k] = o[best + k] * 0.55;
  }
  // 体の中心（エレメントの光・コケのつや用）
  let sx = 0, sy = 0, n = 0, y0 = h, y1 = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (op(x, y)) { sx += x; sy += y; n++; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = n ? sx / n : w / 2, cy = n ? sy / n : h / 2, bh = Math.max(1, y1 - y0);
  const s1 = sc;   // 模様の大きさの単位
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!op(x, y) || dark(x, y) || white(x, y)) continue;
    const i = idx(x, y), dd = D(x, y);
    if (dd >= 3 || sc < 2) {
      // ② 立体の陰影：縁からの距離を「ふくらみの高さ」とみなし、左上からの光で4段階に塗り分ける（ドット絵の陰影）
      const Hh = (xx, yy) => Math.sqrt(Math.min(D(xx, yy), 5 * s1));
      const gx = Hh(x + s1, y) - Hh(x - s1, y), gy = Hh(x, y + s1) - Hh(x, y - s1);
      const nl = Math.hypot(gx, gy, 0.9), lam = (gx * 0.55 + gy * 0.7 + 0.9 * 0.45) / nl;   // 光：左上手前から
      let a = Math.round((lam - 0.5) * 2.2 * 4) / 4 * 0.2;
      if (D(x - s1, y - s1) === 0 && D(x, y - s1) <= 1) a += 0.12;   // 左上の縁のハイライト
      a += (0.5 - (y - y0) / bh) * 0.08;
      // ③ 系統ごとの模様（体の内側だけ）
      const same = (xx, yy) => { if (!op(xx, yy)) return false; const j = idx(xx, yy); return Math.abs(o[j] - o[i]) + Math.abs(o[j + 1] - o[i + 1]) + Math.abs(o[j + 2] - o[i + 2]) < 24; };
      const flat = same(x - s1, y) && same(x + s1, y) && same(x, y - s1) && same(x, y + s1);   // 目・ほっぺ・小さな飾りには模様を入れない
      if (lum(i) > 0.68) a *= 0.5;                                                              // 顔・おなか・白い部分は陰影を控えめに
      const inner = flat && dd >= 2 + s1, px = (x / s1) | 0, py = (y / s1) | 0;
      if (inner) switch (g) {
        case 'moss': { const ex = (x - (cx - (w * 0.12))) / (w * 0.13), ey = (y - (y0 + bh * 0.28)) / (bh * 0.12); if (ex * ex + ey * ey < 1) a += 0.38; else if (hdHash(px, py, 3) < 0.035) a += 0.22; break; }   // ぷるんとしたつやと小さな気泡
        case 'bug': if (py % 3 === 0 && y % s1 === 0) a -= 0.16; else if (hdHash(px, py, 5) < 0.05) a -= 0.1; break;   // 甲殻の節と細かな点
        case 'lizard': case 'dragon': if ((px + py) % 3 === 0 && (px - py + 99) % 3 === 0) a -= 0.13; else if ((px + py) % 3 === 1 && (px - py + 99) % 3 === 1) a += 0.06; break;   // うろこ
        case 'turtle': if ((px + py) % 4 === 0 && (px - py + 100) % 4 === 0) a -= 0.1; else if ((px + py) % 4 === 2 && (px - py + 100) % 4 === 2) a += 0.06; break;   // 甲羅の六角模様
        case 'aqua': if ((px - py + 99) % 5 === 0) a += 0.16; else if ((px - py + 99) % 5 === 1) a += 0.06; break;   // 水のきらめき
        case 'mana': if (hdHash(px, py, 7) < 0.06) a -= 0.08; if (y > y0 + bh * 0.7) a -= 0.05; break;   // ごつごつした肌
        case 'lilith': if (y > y0 + bh * 0.55 && px % 3 === 0) a -= 0.12; else if (y < y0 + bh * 0.35 && (px + py) % 4 === 0) a += 0.1; break;   // 衣のひだと髪のつや
        case 'element': { const r = Math.hypot(x - cx, y - cy) / (bh * 0.5 + 1); a += Math.max(0, 0.32 * (1 - r)); break; }   // 中心の光
        case 'skel': if (hdHash(px, (py / 2) | 0, 9) < 0.1 && x % s1 === 0) a -= 0.18; break;   // 骨のひび
      }
      if (a) light(i, Math.max(-0.45, Math.min(0.5, a)));
    }
  }
  // ④ 目の光：白目に囲まれた2×2の黒目の左上を白く
  const eyes = [];
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    if (!dark(x, y) || !dark(x + 1, y) || !dark(x, y + 1) || !dark(x + 1, y + 1)) continue;
    let wc = 0; for (let k = -1; k <= 2; k++) { if (white(x + k, y - 1)) wc++; if (white(x + k, y + 2)) wc++; if (white(x - 1, y + k)) wc++; if (white(x + 2, y + k)) wc++; }
    if (wc >= 4 && !(dark(x - 1, y) && dark(x, y - 1))) { const i = idx(x, y); d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; if (g === 'bug' || g === 'aqua') eyes.push([x, y]); }
  }
  // ⑤ 虫系・人魚系：見分けやすく。目のまわりの白目を1ドット広げ、体の外側に濃い輪郭線を1ドット足す
  if (g === 'bug' || g === 'aqua') {
    for (const [ex, ey] of eyes) for (let yy = ey - 2; yy <= ey + 3; yy++) for (let xx = ex - 2; xx <= ex + 3; xx++) {
      if ((xx === ex - 2 || xx === ex + 3) && (yy === ey - 2 || yy === ey + 3)) continue;   // 角は丸める
      if (!op(xx, yy) || dark(xx, yy) || lum(idx(xx, yy)) > 0.55) continue; const i = idx(xx, yy); d[i] = 250; d[i + 1] = 250; d[i + 2] = 245;
    }
    const oc = g === 'bug' ? [40, 18, 6] : [6, 22, 48];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (op(x, y)) continue;
      if (!(op(x + 1, y) || op(x - 1, y) || op(x, y + 1) || op(x, y - 1))) continue;
      const i = idx(x, y); d[i] = oc[0]; d[i + 1] = oc[1]; d[i + 2] = oc[2]; d[i + 3] = 235;
    }
  }
  cg.putImageData(im, 0, 0);
  return c;
}
// ムシ系（ガジガジムシ）：16ドットで細い線が多いので、Scale2x では段々が残る。
//  → 4倍に拡大してから少しぼかし、輪郭だけをくっきり戻す（丸みのある滑らかな形）。中の色は元の色を保つ
const smoothSoft = id => { if (!id || typeof MONSTERS === 'undefined') return false; const base = String(id).replace(/^var:/, '').split(/[|#]/)[0], S = MONSTERS[base]; return (S && S.group === 'bug') || base.startsWith('sub_bug'); };
function smoothRound(src, k = PIX_SMOOTH.k) {
  const w = src.width, h = src.height, W2 = w * k, H2 = h * k;
  const up = document.createElement('canvas'); up.width = W2; up.height = H2; const ug = up.getContext('2d'); ug.imageSmoothingEnabled = false; ug.drawImage(src, 0, 0, W2, H2);
  const bl = document.createElement('canvas'); bl.width = W2; bl.height = H2; const bg = bl.getContext('2d'); bg.filter = `blur(${k * 0.6}px)`; bg.drawImage(up, 0, 0);
  const bl2 = document.createElement('canvas'); bl2.width = W2; bl2.height = H2; const b2 = bl2.getContext('2d'); b2.filter = `blur(${k * 0.38}px)`; b2.drawImage(up, 0, 0);
  const U = ug.getImageData(0, 0, W2, H2).data, B = bg.getImageData(0, 0, W2, H2).data, C = b2.getImageData(0, 0, W2, H2).data;
  const out = document.createElement('canvas'); out.width = W2; out.height = H2; const og = out.getContext('2d'), od = og.createImageData(W2, H2), O = od.data;
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < O.length; i += 4) {
    const a = ss(0.28, 0.58, B[i + 3] / 255);              // 輪郭：ぼかした形をなめらかに切り出す
    if (a <= 0) continue;
    const inside = U[i + 3] > 0, mix = inside ? 0.6 : 1;
    for (let c = 0; c < 3; c++) O[i + c] = (inside ? U[i + c] : C[i + c]) * (1 - mix) + C[i + c] * mix;   // 色の境目だけ少しなじませる
    if (C[i + 3] === 0) for (let c = 0; c < 3; c++) O[i + c] = B[i + c];
    O[i + 3] = 255 * a;
  }
  og.putImageData(od, 0, 0);
  return out;
}
// ----- 新種（希少・終末・古代・未来・宇宙・次元）の絵：系統Lv5の姿を、1体ずつ違う2色＋カテゴリの模様で塗り分ける -----
const nmHash = (x, y, k) => { let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function nmPaint(src, n, f) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const W0 = c.width, H0 = c.height, im = g.getImageData(0, 0, W0, H0), d = im.data, orig = new Uint8ClampedArray(d);
  const [dH, dS, lH, lS, lo, hi, neon] = n.col, cat = n.cat, sc = W0 >= 32 ? 2 : 1;
  const A = (x, y) => x >= 0 && y >= 0 && x < W0 && y < H0 && orig[(y * W0 + x) * 4 + 3] > 40;
  const setHsl = (i, h, s2, l2) => { const hex = hslToHex(((h % 360) + 360) % 360, Math.max(0, Math.min(1, s2)), Math.max(0, Math.min(1, l2))), v = parseInt(hex.slice(1), 16); d[i] = v >> 16 & 255; d[i + 1] = v >> 8 & 255; d[i + 2] = v & 255; };
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
    const i = (y * W0 + x) * 4; if (orig[i + 3] <= 40) continue;
    let [h, s2, l] = rgbHsl(orig[i], orig[i + 1], orig[i + 2]);
    if (l < 0.13) continue;                                 // 輪郭の黒は残す
    if (l > 0.9 && s2 < 0.12) { if (neon !== undefined) setHsl(i, neon, 1, 0.62); continue; }   // 白目（未来種はネオンの目）
    let L = cat === 'dim' ? 1 - l : l;                       // 次元種：明るさが反転
    const t = Math.max(0, Math.min(1, (L - 0.25) / 0.6)), mix = t * t * (3 - 2 * t);
    setHsl(i, mix < 0.5 ? dH : lH, mix < 0.5 ? dS : lS, lo + (hi - lo) * L);   // 色相は2色のどちらか（混ぜると別の色相を通ってしまうため）
  }
  const edge = (x, y) => !A(x - 1, y) || !A(x + 1, y) || !A(x, y - 1) || !A(x, y + 1);
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
    const i = (y * W0 + x) * 4; if (orig[i + 3] <= 40) continue;
    const [, , l0] = rgbHsl(orig[i], orig[i + 1], orig[i + 2]); if (l0 < 0.13) { if (cat === 'rare' && edge(x, y)) setHsl(i, ((x + y) * 24 + f * 40) % 360, 0.85, 0.66); continue; }   // 希少種：虹色に光る縁
    const px = (x / sc) | 0, py = (y / sc) | 0, inner = !edge(x, y);
    if (cat === 'doom' && inner && nmHash(px, py, 7) < 0.16) setHsl(i, 14, 0.7, 0.3);                       // 終末種：錆びの斑
    if (cat === 'ancient' && inner && py % 4 === 0) { d[i] *= 0.72; d[i + 1] *= 0.64; d[i + 2] *= 0.5; }      // 古代種：化石の縞
    if (cat === 'ancient' && inner && nmHash(px, py, 3) < 0.05) setHsl(i, 40, 0.95, 0.72);                    // 琥珀のきらめき
    if (cat === 'future' && inner && (px % 5 === 2 && nmHash(px, py >> 1, 5) < 0.6 || py % 6 === 3 && nmHash(px >> 1, py, 9) < 0.5)) setHsl(i, neon, 1, 0.58);   // 未来種：ネオンの回路
    if (cat === 'space' && inner) { const r = nmHash(px, py, 11 + f); if (r < 0.06) setHsl(i, 55, 0.3, 0.97); else if (r < 0.085) setHsl(i, 200, 0.8, 0.85); }   // 宇宙種：またたく星（コマごとに変わる）
  }
  if (cat === 'dim') {                                     // 次元種：縁のずれ（シアン／マゼンタ）＋横ノイズ（コマごとに変わる）
    const out = new Uint8ClampedArray(d);
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) { const i = (y * W0 + x) * 4; if (orig[i + 3] > 40) continue;
      if (A(x + 1, y)) { out[i] = 40; out[i + 1] = 240; out[i + 2] = 255; out[i + 3] = 200; } else if (A(x - 1, y)) { out[i] = 255; out[i + 1] = 40; out[i + 2] = 220; out[i + 3] = 200; } }
    const rows = [((nmHash(f, 1, 21) * H0) | 0), ((nmHash(f, 2, 23) * H0) | 0)], sh = (nmHash(f, 3, 27) < 0.5 ? -1 : 1) * sc * 2;
    for (const ry of rows) for (let yy = ry; yy < Math.min(H0, ry + sc); yy++) { const row = out.slice(yy * W0 * 4, (yy + 1) * W0 * 4); for (let x = 0; x < W0; x++) { const sx = x - sh, j = (yy * W0 + x) * 4; if (sx < 0 || sx >= W0) { out[j + 3] = 0; continue; } for (let k = 0; k < 4; k++) out[j + k] = row[sx * 4 + k]; } }
    d.set(out);
  }
  g.putImageData(im, 0, 0); return c;
}
// ----- 完全体〜神の絵：段階ごとの体の色（白銀／黄金／玉虫色／白光）＋描き込んだ飾り（光輪・翼・結晶・後光）。飾りの分だけ余白を広げる -----
const APEX_PAD = 1.5;
function apexPaint(src, ti, f) {
  const w0 = src.width, h0 = src.height, N = Math.round(w0 * APEX_PAD), ox = Math.round((N - w0) / 2), oy = N - h0, u = Math.max(1, Math.round(w0 / 16));
  const body = document.createElement('canvas'); body.width = w0; body.height = h0; const bg = body.getContext('2d'); bg.drawImage(src, 0, 0);
  const im = bg.getImageData(0, 0, w0, h0), d = im.data;
  const setHsl = (i, h, s2, l2) => { const hex = hslToHex(((h % 360) + 360) % 360, Math.max(0, Math.min(1, s2)), Math.max(0, Math.min(1, l2))), v = parseInt(hex.slice(1), 16); d[i] = v >> 16 & 255; d[i + 1] = v >> 8 & 255; d[i + 2] = v & 255; };
  for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) {
    const i = (y * w0 + x) * 4; if (d[i + 3] <= 40) continue;
    const [, s0, l] = rgbHsl(d[i], d[i + 1], d[i + 2]);
    if (l < 0.13) { if (ti === 3) setHsl(i, 44, 0.9, 0.42); else if (ti === 1) setHsl(i, 28, 0.8, 0.16); continue; }   // 輪郭：神は金、究極は焦げ茶
    if (l > 0.9 && s0 < 0.12) continue;                                                                                 // 白目
    if (ti === 0) setHsl(i, 215, 0.14, 0.35 + l * 0.62);                       // 完全体：白銀
    else if (ti === 1) setHsl(i, l < 0.45 ? 34 : 48, 0.9, 0.28 + l * 0.6);     // 究極：黄金
    else if (ti === 2) setHsl(i, (x * 22 + y * 14 + f * 30) % 360, 0.85, 0.4 + l * 0.4);   // 超生命体：玉虫色（コマごとに色が流れる）
    else setHsl(i, 50, 0.35, 0.72 + l * 0.27);                                 // 神：白く光る体
  }
  bg.putImageData(im, 0, 0);
  const c = document.createElement('canvas'); c.width = N; c.height = N; const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const px = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
  const cx = N / 2, midY = oy + h0 * 0.45;
  if (ti >= 3) {                                                             // 神：後光の円盤と光の筋（体の後ろ）
    const R = w0 * 0.6; g.globalAlpha = 0.28; g.fillStyle = '#ffdf70'; g.beginPath(); g.arc(cx, midY, R, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 0.9; g.strokeStyle = '#ffd040'; g.lineWidth = u; g.beginPath(); g.arc(cx, midY, R, 0, Math.PI * 2); g.stroke();
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + f * 0.2; px(cx + Math.cos(a) * (R + 2 * u) - u / 2, midY + Math.sin(a) * (R + 2 * u) - u / 2, u * 1.5, u * 1.5, '#fff6c0'); }
    g.globalAlpha = 1;
  }
  if (ti >= 1) {                                                             // 究極〜：背中の翼（体の後ろ）
    const wy = oy + h0 * 0.18, flap = f % 2 ? u : 0;
    for (const s of [-1, 1]) for (let r = 0; r < 5; r++) {
      const len = (5 - r) * 1.0 * u + u, x0 = s < 0 ? ox + w0 * 0.2 - len : ox + w0 * 0.8, y0 = wy + r * 1.4 * u - flap;
      px(x0, y0, len, u * 1.3, r % 2 ? '#ffe680' : '#ffc830'); px(s < 0 ? x0 : x0 + len - u, y0, u, u * 1.3, '#a06a10');
    }
  }
  g.drawImage(body, ox, oy);                                                 // 体
  if (ti >= 2) {                                                             // 超生命体〜：体から生える虹色の結晶
    const spots = [[0.12, 0.35], [0.88, 0.4], [0.3, 0.05], [0.72, 0.08], [0.5, 0.92]];
    spots.forEach(([sx, sy], k) => { const x = ox + w0 * sx, y = oy + h0 * sy, col = `hsl(${(k * 72 + f * 40) % 360},90%,65%)`;
      px(x - u, y - 2 * u, 2 * u, 4 * u, col); px(x - 2 * u, y - u, 4 * u, 2 * u, col); px(x - u / 2, y - 2 * u, u, u, '#ffffff'); });
  }
  { const hy = Math.max(0, oy - 3 * u + 1), hw = w0 * 0.42;                    // 全段階：頭上の光輪（神は金、他は白銀）
    const col = ti >= 3 ? '#ffd040' : ti === 1 ? '#ffe680' : '#e8f0ff';
    px(cx - hw / 2, hy, hw, u, col); px(cx - hw / 2, hy + 2 * u, hw, u, col); px(cx - hw / 2 - u, hy + u, u, u, col); px(cx + hw / 2, hy + u, u, u, col); }
  return c;
}
const nmBase = id => typeof NM !== 'undefined' && NM[id] ? EVO[NM[id].g].tree[4] : typeof APEX !== 'undefined' && APEX[id] ? EVO[APEX[id].g].tree[EVO[APEX[id].g].tree.length - 1] : null;   // 新種はLv5、完全体〜神はLv10の姿がもと
// キャラのコマ（勇者・魔物・亜種・変異）はすべて補完した絵にする
{ const _cf = charFrame; const sc = new Map();
  charFrame = function (id, f) { const k = id + '#' + f; let im = sc.get(k); if (!im) { const nb = nmBase(id); im = nb ? _cf(nb, f) : FORBID_ALIAS[id] ? _cf(FORBID_ALIAS[id](), f) : _cf(id, f); { const base = String(id).replace(/^var:/, '').split(/[|#]/)[0]; if (im && RECOLOR[base]) im = recolorFrame(im, RECOLOR[base]); } if (im && nb && NM[id]) im = nmPaint(im, NM[id], f); if (im && nb && typeof APEX !== 'undefined' && APEX[id]) im = apexPaint(im, APEX[id].ti, f); im = pixSmooth(im, nb || id); sc.set(k, im); } return im; }; }
{ const _cs = charSprite; charSprite = function (id, silhouette) { if (nmBase(id)) { const im = charFrame(id, 0); if (!silhouette) return im; const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); return c; } return _cs(id, silhouette); }; }

// =====================================================================
//  画面・カメラ・入力
// =====================================================================
const $ = id => document.getElementById(id);
const cv = $('cv');
let ctx = cv.getContext('2d');                       // ワイプ画面（PiP）の描画中だけ一時的に差し替える
// 描画の細かさ：画面の座標（cv.lw × cv.lh）はそのままに、実際のCanvasはRS.s倍の画素で描く（高解像度画面でくっきり）
const RS = { s: 1, hd: loadJSON('dungeonEcoHD_v1', false) === true, max: 2, cap: 2100000, minFps: 50, lowT: 0 };   // hd：高画質（最大2倍の細かさ）。初期はOFF＝1倍（電池節約）
{ const st = ctx.setTransform.bind(ctx);
  ctx.setTransform = function (a, b, c, d, e, f) { if (typeof a === 'object') return st(a); const s = RS.s; return st(a * s, b * s, c * s, d * s, e * s, f * s); };
  ctx.resetTransform = function () { return ctx.setTransform(1, 0, 0, 1, 0, 0); }; }
cv.lw = cv.width; cv.lh = cv.height;
const RV = { w: cv.width, h: cv.height };           // 描画先の大きさ（通常はメイン画面）
const mini = $('mini'), mctx = mini.getContext('2d');
const MINI_S = 4;                                   // ミニマップ 1マス=4px
const miniTiles = document.createElement('canvas');
miniTiles.width = W; miniTiles.height = H;
const mtctx = miniTiles.getContext('2d');
// カメラ：目標位置(tx,ty)へ毎フレーム少しずつ近づく（慣性つき）。zoom も同様
const cam = { x: 0, y: 0, tx: 0, ty: 0, zoom: 1, tz: 1 };
const ZOOM_MIN = 0.5, ZOOM_MAX = 2;
const keys = new Set();
let speed = 1;
let hover = null, mouseIn = false, mousePx = { x: 0, y: 0 };
let drag = null;
let jumpToHero = true;
let miniT = 0, statusT = 0;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const viewW = (z = cam.zoom) => RV.w / z, viewH = (z = cam.zoom) => RV.h / z;
function clampPos(x, y, z) {
  const vw = viewW(z), vh = viewH(z), ww = W * CS, wh = H * CS;
  const top = -SKY_ROWS * CS;                          // 一番上までスクロールすると地上（お城・草原）が見える
  const pT = (HUD.top || 0) / z, pB = (HUD.bottom || 0) / z, pR = (HUD.right || 0) / z;   // 上下のバー・右パネルに隠れる分だけ余分に動ける
  return { x: ww + pR <= vw ? (ww - vw) / 2 : clamp(x, 0, ww - vw + pR), y: wh - top + pT + pB <= vh ? (wh + top - vh) / 2 : clamp(y, top - pT, wh - vh + pB) };
}
function clampCam() { const p = clampPos(cam.tx, cam.ty, cam.tz); cam.tx = p.x; cam.ty = p.y; }
function centerOn(x, y, instant) {
  cam.tx = x * CS + CS / 2 - viewW(cam.tz) / 2; cam.ty = y * CS + CS / 2 - viewH(cam.tz) / 2; clampCam();
  if (instant) { cam.x = cam.tx; cam.y = cam.ty; }
}
function jumpCamera(target) {
  followOff('jump');
  const hs = allHeroes();
  const leader = hs.find(h => h.carrying) || hs[0] || null;
  const marching = !leader && surfHeroes()[0];
  if (target === 'hero' && marching) centerOn(marching.surf.px / CS, -2);   // まだ地上を歩いている：地上を映す
  else if (target === 'hero' && leader) centerOn(leader.x, leader.y);
  else if (target === 'hero') msg('ダンジョン内に勇者はいません。');
  else if (G.maou.placed) centerOn(G.maou.x, G.maou.y);
  else msg('魔王はまだ設置されていません。');
}
function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 12);                 // 線形補間（Lerp）で目標へ近づく
  const z0 = cam.zoom; let kp = k;
  cam.zoom += (cam.tz - cam.zoom) * k;
  if (Math.abs(cam.tz - cam.zoom) < 0.0008) cam.zoom = cam.tz;
  if (cam.zoom !== z0) kp = 1 - (1 / cam.zoom - 1 / cam.tz) / (1 / z0 - 1 / cam.tz);   // 拡大・縮小の途中で、押さえた場所が横へ泳がないように位置も倍率に合わせて動かす
  cam.x += (cam.tx - cam.x) * kp; cam.y += (cam.ty - cam.y) * kp;
  const p = clampPos(cam.x, cam.y, cam.zoom); cam.x = p.x; cam.y = p.y;
}
// 1マスが画面の整数ドットになる、いちばん近い倍率（2本指ズームのあと半端な倍率で止まると、ドットの太さがばらつき、動かすとちらつく）
function neatZoom(z) {
  const s = RS.s || 1, q = Math.round(z * 4) / 4, u = CS * s, n = clamp(Math.round(z * u), Math.ceil(ZOOM_MIN * u - 1e-6), Math.floor(ZOOM_MAX * u + 1e-6)) / u;
  const ok = Math.abs(q * CS * s - Math.round(q * CS * s)) < 1e-6;
  return clamp(ok && Math.abs(q - z) < 0.035 * z ? q : n, ZOOM_MIN, ZOOM_MAX);
}
function settleZoom(px = RV.w / 2, py = RV.h / 2) {      // 指を離した時・画面の細かさが変わった時：きりの良い倍率へなめらかに寄せる
  const nz = neatZoom(cam.tz); if (Math.abs(nz - cam.tz) < 1e-9) return;
  const wx = cam.tx + px / cam.tz, wy = cam.ty + py / cam.tz;
  cam.tz = nz; cam.tx = wx - px / nz; cam.ty = wy - py / nz; clampCam();
}
function zoomAt(px, py, factor) {
  // マウス位置の下にある地点が動かないように拡大・縮小
  const nz = neatZoom(clamp(Math.round(cam.tz * factor * 4) / 4, ZOOM_MIN, ZOOM_MAX));
  if (Math.abs(nz - cam.tz) < 0.004) return;
  const wx = cam.tx + px / cam.tz, wy = cam.ty + py / cam.tz;
  cam.tz = nz; cam.tx = wx - px / nz; cam.ty = wy - py / nz; clampCam();
}

// ----- 描画座標の補間（グリッドの瞬間移動をやめ、1フレームずつ滑らかに動かす） -----
function ensureR(o) { if (o.rx === undefined) { o.rx = o.x * CS; o.ry = o.y * CS; o.walk = 0; o.faceR = true; } return o; }
function glide(o, dt) {
  const tx = o.x * CS, ty = o.y * CS;
  ensureR(o);
  const dx = tx - o.rx, dy = ty - o.ry, d = Math.hypot(dx, dy);
  if (d > CS * 2.5) { o.rx = tx; o.ry = ty; o.moving = false; return; }   // 遠すぎる時はワープ
  if (d < 0.5) { o.rx = tx; o.ry = ty; o.moving = false; return; }
  const v = Math.max(CS * 3.4 * speed, d * 4) * dt;          // 歩く間隔とほぼ同じ速さで隣のマスへ
  const step = Math.min(d, v);
  o.rx += dx / d * step; o.ry += dy / d * step;
  o.moving = true;
  o.walk += dt * 9 * speed;
  if (Math.abs(dx) > 0.5) o.faceR = dx > 0;
}
// 魔物：次の一歩までの時間（stepDur）をかけて、隣のマスへ1ピクセル単位で連続移動（止まらずに歩き続ける）
function monGlide(m, dt) {
  const tx = m.x * CS, ty = m.y * CS;
  ensureR(m);
  const dx = tx - m.rx, dy = ty - m.ry, d = Math.hypot(dx, dy);
  if (d > CS * 6) { m.rx = tx; m.ry = ty; m.moving = false; return; }   // ワープなど大きく離れた時だけ一瞬で移る
  if (d < 0.25) { m.rx = tx; m.ry = ty; m.moving = false; return; }
  const dur = Math.max(0.12, Math.min(6, m.stepDur || 0.8));
  const v = CS / dur * speed * (d > CS ? (d / CS) * (d / CS) : 1) * dt;   // 遅れるほど速く追いつく（瞬間移動に見えないように）
  const step = Math.min(d, Math.max(v, 0.02 * speed * dt * CS));
  m.rx += dx / d * step; m.ry += dy / d * step;
  m.moving = true;
  const k = step / CS;
  m.walkD = (m.walkD || 0) + k;                               // 歩いた距離（マス）：歩行モーションの位相
  m.walk += k * 4;                                            // 1マスで2歩（足のコマ切り替え）
  if (Math.abs(dx) > 0.5) m.faceR = dx > 0;
  m.dirX = d ? dx / d : 0; m.dirY = d ? dy / d : 0;
}
// 系統ごとの歩き方：moss＝プルプル伸縮／hop＝ピョコピョコ・トコトコ／float＝フワフワ浮遊／swim＝水中でゆらゆら
function monMotion(m) {
  const S = MONSTERS[m.kind];
  if (S.mossLike) return 'moss';
  if (S.group === 'mana' || m.kind === 'cloud' || m.kind === 'element' || m.kind === 'elemental' || m.kind === 'lilith' || S.fly || S.float) return 'float';
  if ((S.group === 'aqua' || S.aquatic) && isWater(m.x, m.y)) return 'swim';
  if (S.group === 'dragon') return 'walk';                  // ドラゴン：ドスドスと歩く（跳ねない・傾かない）
  return 'hop';
}
function monPose(m) {
  const mo = monMotion(m), w = m.walkD || 0, ph = (m.phase || 0) * 6, mv = m.moving;
  let dy = 0, sx = 1, sy = 1, rot = 0, sh = 20;
  if (mo === 'moss') {
    const s = mv ? Math.sin(w * Math.PI * 3) : Math.sin(animClock * 2.2 + ph) * 0.35;
    sx = 1 + 0.12 * s; sy = 1 - 0.13 * s;                   // 地面を這うようにプルプル伸び縮み
  } else if (mo === 'hop') {
    if (mv) { const s = Math.sin(w * Math.PI * 2); dy = -Math.abs(s) * 5; rot = s * 0.08; sy = 1 - 0.06 * (1 - Math.abs(s)); }   // ピョコピョコ・左右にトコトコ
  } else if (mo === 'walk') {
    if (mv) dy = -Math.round(Math.abs(Math.sin(w * Math.PI * 2)) * 2);   // 一歩ごとに体が少し上下するだけ
  } else if (mo === 'float') {
    dy = -5 + Math.sin(animClock * 3 + ph) * 3; rot = mv ? (m.dirX || 0) * 0.07 + Math.sin(animClock * 2 + ph) * 0.03 : Math.sin(animClock * 1.6 + ph) * 0.03; sh = 14;   // 浮いてフワフワ滑空
  } else {
    dy = Math.sin(animClock * 2.5 + ph) * 2; rot = Math.sin(animClock * 2 + ph) * 0.05;   // 水中ゆらゆら
  }
  if (m.gulp) { const g2 = Math.sin(Math.min(1, Math.abs(m.gulp) / 0.35) * Math.PI) * 0.18; if (m.gulp > 0) { sx *= 1 + g2; sy *= 1 + g2 * 0.7; } else { sx *= 1 - g2 * 0.6; sy *= 1 + g2 * 0.5; } }   // 吸うとふくらみ、吐くとすぼまる
  return { mo, dy: Math.round(dy), sx, sy, rot, sh };
}
// 変形つきで描く（足元中央を支点にスケール・回転・左右反転）
function putPose(im, px, py, size, flip, P) {
  if (typeof im === 'string') im = img(im);
  if (!im) return;
  if (P.sx === 1 && P.sy === 1 && !P.rot) { put(im, px, py + P.dy, size, flip); return; }
  ctx.save(); ctx.translate(px + size / 2, py + size + P.dy); if (P.rot) ctx.rotate(P.rot); ctx.scale(flip ? -P.sx : P.sx, P.sy);
  if (im.smooth) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }
  ctx.drawImage(im, -size / 2, -size, size, size); ctx.restore(); ctx.imageSmoothingEnabled = false;
}
// ----- 高Lvの強調：輪郭（Lv4〜1段・Lv7〜2段・Lv10は金の3段）とほんのり光る（Lv5〜）・きらめき（Lv8〜） -----
const LV_OUT = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3], LV_GLOW = [0, 0, 0, 0, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
const silCache = new Map();
function silOf(im, col) {
  let m = silCache.get(im); if (!m) { m = new Map(); silCache.set(im, m); }
  let c = m.get(col); if (c) return c;
  c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height);
  m.set(col, c); return c;
}
const lvColOf = t => t >= 9 ? '#ffd84a' : t >= 1 ? LVCOL.cols[t - 1] : null;
const shadeHex = (h, k) => { const n = parseInt(h.slice(1), 16); const f = v => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16 & 255)},${f(n >> 8 & 255)},${f(n & 255)})`; };
function lvAuraBack(m, im, x, y, S, P) {
  if (!LVCOL.on || ECO.on) return;
  const t = lvTierOf(m.kind); if (t < 3) return;
  const lc = lvColOf(t), ow = LV_OUT[t], gl = LV_GLOW[t];
  if (gl > 0) {
    const cx = x + S / 2, cy = y + S * 0.58;
    ctx.globalAlpha = 0.18 + gl * 0.3; ctx.drawImage(glow(lc, Math.round(S * (0.55 + gl * 0.2))), cx - S * (0.55 + gl * 0.2), cy - S * (0.55 + gl * 0.2)); ctx.globalAlpha = 1;
  }
  const flip = !m.faceR;
  // 発熱対策：8方向にずらした輪郭は、1枚に作り置きして1回で描く（以前は1体あたり最大16回描いていた）
  if (ow >= 2) { const o = ringOf(silOf(im, lc), ow * 0.75 / 16, 0.9); putPoseRing(o, x, y, S, flip, P); }
  const o2 = ringOf(silOf(im, shadeHex(lc, 0.35)), Math.min(ow, 1.6) * 0.5 / 16, 1);
  putPoseRing(o2, x, y, S, flip, P);
}
// 輪郭の作り置き：シルエットを8方向へ k×絵の幅 ずらして重ねた絵（余白つき）。重ねる濃さ a も元と同じに
const ringCache = new Map();
function ringOf(sil, k, a) {
  let m = ringCache.get(sil); if (!m) { m = new Map(); ringCache.set(sil, m); }
  const key = k.toFixed(4) + '|' + a; let c = m.get(key); if (c) return c;
  const d = sil.width * k, pad = Math.ceil(d) + 1;
  const cv2 = document.createElement('canvas'); cv2.width = sil.width + pad * 2; cv2.height = sil.height + pad * 2;
  const g = cv2.getContext('2d'); g.imageSmoothingEnabled = !!sil.smooth; if (sil.smooth) g.imageSmoothingQuality = 'high'; g.globalAlpha = a; cv2.smooth = sil.smooth;
  for (const [dx, dy] of LV_DIRS) g.drawImage(sil, pad + dx * d, pad + dy * d);
  c = { cv: cv2, pad, w: sil.width, smooth: sil.smooth }; m.set(key, c); return c;
}
// putPose と同じ支点・変形で、余白つきの作り置きを描く
function putPoseRing(o, px, py, size, flip, P) {
  const e = o.pad * size / o.w, full = size + e * 2;
  if (P.sx === 1 && P.sy === 1 && !P.rot) { put(o.cv, px - e, py + P.dy - e, full, flip); return; }
  ctx.save(); ctx.translate(px + size / 2, py + size + P.dy); if (P.rot) ctx.rotate(P.rot); ctx.scale(flip ? -P.sx : P.sx, P.sy);
  if (o.smooth) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }
  ctx.drawImage(o.cv, -size / 2 - e, -size - e, full, full); ctx.restore(); ctx.imageSmoothingEnabled = false;
}
const LV_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
function lvAuraFront(m, x, y, S) {
  if (!LVCOL.on || ECO.on) return;
  const t = lvTierOf(m.kind); if (t < 7) return;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < (t >= 8 ? 3 : 2); i++) {
    const a = i * 2.1 + (m.phase || 0) * 6 + animClock * 0.8, tw = (Math.sin(animClock * 4 + i * 1.7 + (m.phase || 0) * 9) + 1) / 2; if (tw < 0.35) continue;
    const sx = x + S * (0.15 + 0.7 * ((Math.sin(a * 1.3) + 1) / 2)), sy = y + S * (0.1 + 0.5 * ((Math.cos(a * 0.9) + 1) / 2)), r = S * 0.07 * tw;
    ctx.beginPath(); ctx.moveTo(sx, sy - r); ctx.lineTo(sx + r * 0.25, sy - r * 0.25); ctx.lineTo(sx + r, sy); ctx.lineTo(sx + r * 0.25, sy + r * 0.25); ctx.lineTo(sx, sy + r); ctx.lineTo(sx - r * 0.25, sy + r * 0.25); ctx.lineTo(sx - r, sy); ctx.lineTo(sx - r * 0.25, sy - r * 0.25); ctx.closePath(); ctx.fill();
  }
}
// ----- 禁断合体：Lv10より豪華な見た目 -----
const hueCol = (h, l = 60) => `hsl(${Math.round(((h % 360) + 360) % 360 / 30) * 30},100%,${l}%)`;   // 30度刻み（作り置きの数を抑える）
function fusionBack(m, im, x, y, S, P) {
  const cx = x + S / 2, cy = y + S * 0.55, t = animClock, ph = (m.phase || 0) * 6, flip = !m.faceR;
  // 足元の魔法陣（回る虹の輪）
  ctx.save(); ctx.translate(cx, y + S * 0.95); ctx.scale(1, 0.42);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2 + t * 1.4; ctx.fillStyle = hueCol(i * 15 + t * 120); ctx.fillRect(Math.cos(a) * S * 0.62 - 2, Math.sin(a) * S * 0.62 - 2, 4, 4); }
  ctx.strokeStyle = hueCol(t * 90, 75); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, S * 0.48, 0, 7); ctx.stroke(); ctx.restore();
  // 後光：回転する光の筋
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.5 + ph); ctx.globalAlpha = 0.28;
  for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.fillStyle = hueCol(i * 45 + t * 60, 70); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-S * 0.08, -S * 0.95); ctx.lineTo(S * 0.08, -S * 0.95); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  ctx.globalAlpha = 0.55; ctx.drawImage(glow(hueCol(t * 80, 65), Math.round(S * 0.8)), cx - S * 0.8, cy - S * 0.8); ctx.globalAlpha = 1;
  // 虹の輪郭（3重：外ほど色相がずれる）
  const px = S / 16;
  for (let k = 3; k >= 1; k--) { const sil = silOf(im, hueCol(t * 140 + k * 70, 62)); for (const [dx, dy] of LV_DIRS) putPose(sil, x + dx * px * k * 0.7, y + dy * px * k * 0.7, S, flip, P); }
  const dk = silOf(im, '#1a0e24'); for (const [dx, dy] of LV_DIRS) putPose(dk, x + dx * px * 0.5, y + dy * px * 0.5, S, flip, P);
}
function fusionFront(m, im, x, y, S, P) {
  const t = animClock;
  ctx.globalAlpha = 0.18 + 0.14 * Math.sin(t * 5); putPose(silOf(im, '#ffffff'), x, y, S, !m.faceR, P); ctx.globalAlpha = 1;   // 全身のきらめき
  for (let i = 0; i < 6; i++) {   // 立ちのぼる光の粒
    const k = (t * 0.6 + i / 6 + (m.phase || 0)) % 1, sx = x + S * (0.1 + 0.8 * ((i * 37 % 10) / 10)), sy = y + S * (1 - k * 1.2);
    ctx.globalAlpha = 1 - k; ctx.fillStyle = hueCol(i * 60 + t * 100, 70); ctx.fillRect(sx, sy, 3, 3); }
  ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 4; i++) { const a = t * 1.2 + i * 1.57, r = S * 0.12 * (0.5 + 0.5 * Math.sin(t * 6 + i)), sx = x + S / 2 + Math.cos(a) * S * 0.55, sy = y + S * 0.45 + Math.sin(a) * S * 0.4;
    ctx.beginPath(); ctx.moveTo(sx, sy - r); ctx.lineTo(sx + r * 0.25, sy - r * 0.25); ctx.lineTo(sx + r, sy); ctx.lineTo(sx + r * 0.25, sy + r * 0.25); ctx.lineTo(sx, sy + r); ctx.lineTo(sx - r * 0.25, sy + r * 0.25); ctx.lineTo(sx - r, sy); ctx.lineTo(sx - r * 0.25, sy - r * 0.25); ctx.closePath(); ctx.fill(); }
}
// ----- 変異ごとの見た目（色だけでなく演出で見分ける） -----
function varFxBack(m, im, x, y, S, P) {
  const v = m.variant, t = animClock + (m.phase || 0) * 6, cx = x + S / 2, flip = !m.faceR;
  if (v === 'fury') {   // 凶暴：足元から揺らめく炎
    for (let i = 0; i < 5; i++) { const fx0 = x + S * (0.12 + i * 0.19), hh = S * (0.28 + 0.14 * Math.sin(t * 9 + i * 1.7)); ctx.fillStyle = i % 2 ? 'rgba(255,90,20,0.7)' : 'rgba(255,190,40,0.65)';
      ctx.beginPath(); ctx.moveTo(fx0 - S * 0.08, y + S); ctx.quadraticCurveTo(fx0, y + S - hh * 1.2, fx0 + S * 0.08, y + S); ctx.fill(); }
  } else if (v === 'abyss') {   // 深淵：黒紫の渦
    ctx.save(); ctx.translate(cx, y + S * 0.6); ctx.rotate(-t * 1.5);
    for (let i = 0; i < 10; i++) { ctx.rotate(Math.PI / 5); ctx.fillStyle = `rgba(${60 + i * 8},0,${110 + i * 10},0.45)`; ctx.fillRect(S * 0.3, -2, S * 0.24, 4); }
    ctx.restore();
  } else if (v === 'holy') {   // 神威：頭上の光輪と光の筋
    ctx.globalAlpha = 0.35; ctx.drawImage(glow('#fff6d0', Math.round(S * 0.7)), cx - S * 0.7, y + S * 0.5 - S * 0.7); ctx.globalAlpha = 1;
  } else if (v === 'daten') {   // 堕天：黒い翼
    ctx.fillStyle = 'rgba(20,10,30,0.85)';
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx, y + S * 0.45); ctx.quadraticCurveTo(cx + sd * S * 0.75, y + S * (0.05 + 0.05 * Math.sin(t * 3)), cx + sd * S * 0.62, y + S * 0.62); ctx.quadraticCurveTo(cx + sd * S * 0.4, y + S * 0.52, cx, y + S * 0.6); ctx.fill(); }
  } else if (v === 'kyoka') {   // 凶禍：赤い棘の輪郭が脈打つ
    const k = 0.5 + 0.5 * Math.sin(t * 6), sil = silOf(im, '#ff1020'); ctx.globalAlpha = 0.5 + 0.5 * k;
    for (const [dx, dy] of LV_DIRS) putPose(sil, x + dx * S / 16 * (1 + k), y + dy * S / 16 * (1 + k), S, flip, P); ctx.globalAlpha = 1;
  } else if (v === 'aqua') {   // 蒼：足元の波紋
    ctx.strokeStyle = 'rgba(120,210,255,0.7)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 2; i++) { const k = (t * 0.7 + i * 0.5) % 1; ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.ellipse(cx, y + S * 0.95, S * (0.2 + k * 0.4), S * (0.07 + k * 0.12), 0, 0, 7); ctx.stroke(); } ctx.globalAlpha = 1;
  } else if (v === 'gold') {   // 黄金：金の後光
    ctx.globalAlpha = 0.4; ctx.drawImage(glow('#ffd84a', Math.round(S * 0.6)), cx - S * 0.6, y + S * 0.55 - S * 0.6); ctx.globalAlpha = 1;
  }
}
function varFxFront(m, im, x, y, S, P) {
  const v = m.variant, t = animClock + (m.phase || 0) * 6, cx = x + S / 2, flip = !m.faceR;
  if (v === 'gold') {   // 金属のツヤが走る
    const k = (t * 0.6) % 1.6; if (k < 1) { ctx.globalAlpha = 0.55 * Math.sin(k * Math.PI); putPose(silOf(im, '#fffbe0'), x, y, S, flip, P); ctx.globalAlpha = 1; }
  } else if (v === 'holy') { ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, y + S * 0.02, S * 0.22, S * 0.07, 0, 0, 7); ctx.stroke(); }
  else if (v === 'daten') { ctx.strokeStyle = '#d0a020'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, y + S * 0.02, S * 0.22, S * 0.07, 0, 0.3, 5.2); ctx.stroke(); }   // 欠けた光輪
  else if (v === 'kaii') {   // 怪異：ときどきノイズでずれる
    if (((t * 7) | 0) % 5 === 0) { ctx.globalAlpha = 0.55; putPose(silOf(im, '#00f0ff'), x - 3, y, S, flip, P); putPose(silOf(im, '#ff00c8'), x + 3, y + 1, S, flip, P); ctx.globalAlpha = 1; }
  } else if (v === 'aqua') { ctx.fillStyle = 'rgba(200,240,255,0.85)'; for (let i = 0; i < 3; i++) { const k = (t * 0.8 + i / 3) % 1; ctx.beginPath(); ctx.arc(x + S * (0.25 + i * 0.25), y + S * (0.8 - k * 0.9), 2 + i * 0.5, 0, 7); ctx.fill(); } }
  else if (v === 'abyss') { ctx.fillStyle = 'rgba(160,60,255,0.9)'; for (let i = 0; i < 4; i++) { const k = (t * 0.5 + i / 4) % 1; ctx.globalAlpha = 1 - k; ctx.fillRect(x + S * ((i * 0.27 + 0.1) % 1), y + S * (0.9 - k), 2, 2); } ctx.globalAlpha = 1; }
  else if (v === 'taika') { ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 3); putPose(silOf(im, '#e8f8ff'), x, y - 2, S, flip, P); ctx.globalAlpha = 1; }   // 退化：ぼんやり透ける
}
function frameOf(o) {
  if (o.biteSeq && typeof biteFrac === 'function') { const k = biteFrac(o); if (k >= 0) return k < BITE_SEQ.hit ? FRAME_ATK : FRAME_IDLE1; }
  if (o.atkAnim > 0) return FRAME_ATK;
  if (o.moving) return ((o.walk | 0) % 2) ? FRAME_WALK2 : FRAME_WALK1;
  return (((animClock * 2 + (o.phase || 0)) | 0) % 2) ? FRAME_IDLE2 : FRAME_IDLE1;
}
const bounceOf = o => o.moving ? Math.round(Math.abs(Math.sin(o.walk * Math.PI / 2)) * 4 / 2) * 2 : 0;   // ピョコピョコ

// ----- 描画ヘルパ -----
function put(im, px, py, size = CS, flip = false) {
  if (typeof im === 'string') im = img(im);
  if (!im) return;
  if (im.smooth) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; }   // 補完したキャラ絵はなめらかに描く
  if (!flip) { ctx.drawImage(im, px, py, size, size); if (im.smooth) ctx.imageSmoothingEnabled = false; return; }
  ctx.save(); ctx.translate(px + size, py); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, size, size); ctx.restore(); if (im.smooth) ctx.imageSmoothingEnabled = false;
}
function drawBar(px, py, ratio, col) {
  ctx.fillStyle = '#000'; ctx.fillRect(px + 4, py, CS - 8, 4);
  ctx.fillStyle = col || (ratio > .5 ? '#40e040' : ratio > .25 ? '#f0d020' : '#f03030');
  ctx.fillRect(px + 4, py, Math.max(0, Math.round((CS - 8) * ratio / 2) * 2), 4);
}
function shadow(px, py, w) {   // 足元のドロップシャドウ（ドット状の楕円）
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillRect(px + CS / 2 - w / 2 + 2, py + CS - 4, w - 4, 2);
  ctx.fillRect(px + CS / 2 - w / 2, py + CS - 2, w, 2);
}
const variant = (x, y, n) => ((x * 7 + y * 13 + x * y) % n + n) % n;
const openAt = (x, y) => inB(x, y) && tile(x, y).t === 'path';

// ----- オートタイル：通路に面した土・岩盤の縁に岩肌・影・角の丸みを描く -----
const EDGE = {
  soil: { rim: '#2a170a', lit: '#b5824f', face: '#6b4424', faceDark: '#4a2c14', drip: '#3a2210' },
  rock: { rim: '#000000', lit: '#6a6a78', face: '#2c2c34', faceDark: '#18181e', drip: '#101014' },
};
const WALL_BG = '#43291a';
function drawEdges(x, y, kind) {
  if (DIO.on) { dioDrawEdges(x, y); return; }
  const px = x * CS, py = y * CS;
  const up = openAt(x, y - 1), dn = openAt(x, y + 1), lf = openAt(x - 1, y), rt = openAt(x + 1, y);
  if (!(up || dn || lf || rt)) return;
  drawBlockEdges(x, y, kind, up, dn, lf, rt);          // 立体ベベル＋根っこ・小石・苔（オートタイル・作り置き）
  // 2方向が開いている角を丸く削る（有機的な洞窟の形）
  // 削った部分には奥の地層（背景）が見える
  const r = (x0, y0, w, h) => bgRect(w < 0 ? x0 + w : x0, h < 0 ? y0 + h : y0, Math.abs(w), Math.abs(h));
  const corner = (cx, cy, sx, sy) => { r(cx, cy, 6 * sx, 2 * sy); r(cx, cy, 2 * sx, 6 * sy); r(cx, cy, 4 * sx, 4 * sy); };
  if (up && lf) corner(px, py, 1, 1);
  if (up && rt) corner(px + CS, py, -1, 1);
  if (dn && lf) corner(px, py + CS, 1, -1);
  if (dn && rt) corner(px + CS, py + CS, -1, -1);
}
// 濃度300超えの土：結晶がきらめく（濃いほど数が増え、強く光る）
function drawCrystal(px, py, pts, seed, col, rgb) {
  const k = (pts - 300) / 700, n = 1 + Math.floor(k * 6);
  ctx.fillStyle = `rgba(${rgb},${(0.08 + k * 0.22) * (0.7 + 0.3 * Math.sin(animClock * 3 + seed))})`;
  ctx.fillRect(px + 2, py + 2, CS - 4, CS - 4);
  for (let i = 0; i < n; i++) {
    const h = (seed * 31 + i * 97) % 997, cx = px + 4 + (h % 22), cy = py + 4 + ((h / 22 | 0) % 18);
    const tw = Math.sin(animClock * 5 + h) > 0.3;
    ctx.fillStyle = tw ? '#ffffff' : col;
    ctx.fillRect(cx, cy, 2, 2);
    if (tw && k > 0.4) { ctx.fillRect(cx - 1, cy, 4, 1); ctx.fillRect(cx, cy - 1, 1, 4); ctx.fillRect(cx + 1, cy - 1, 1, 4); }
  }
}
function drawTile(x, y) {
  const t = tile(x, y), px = x * CS, py = y * CS;
  if (t.t === 'rock' && t.dragon) { honkeDrawDragonBlk(x, y, px, py); return; }   // 白黒のドラゴンブロック
  if (t.t === 'rock') { if (DIO.on) dioDrawRock(x, y, px, py); else ctx.drawImage(BLK.rock[blkVar(x, y, BLK_VARS)], px, py); return; }
  if (t.t === 'crack' && !t.crackSeen) { if (DIO.on) dioDrawSoil({ np: 0, mp: 0 }, x, y, px, py); else drawBlockSoil({ np: 0, mp: 0 }, x, y, px, py); return; }   // 隠しブロック：1回目を掘るまでは土と同じ見た目
  if (t.t === 'crack') {   // ひび割れた岩盤：岩の上に白いひびと、中身の色がにじむ
    if (DIO.on) dioDrawRock(x, y, px, py); else ctx.drawImage(BLK.rock[blkVar(x, y, BLK_VARS)], px, py);
    ctx.fillStyle = '#e8e8f0';
    for (const [a, b, w, h] of [[6, 4, 2, 8], [8, 11, 6, 2], [13, 12, 2, 7], [18, 6, 2, 6], [19, 11, 7, 2], [22, 17, 2, 9], [9, 20, 2, 7]]) ctx.fillRect(px + a, py + b, w, h);
    const hc = t.hide && t.hide.mp ? '200,90,255' : t.hide && t.hide.src ? '80,170,255' : '110,255,110';
    ctx.fillStyle = `rgba(${hc},${0.15 + 0.1 * Math.sin(animClock * 2 + x)})`; ctx.fillRect(px + 4, py + 4, CS - 8, CS - 8);
    return;
  }
  if (t.t === 'magma') {   // マグマ：赤く明滅する
    const f = 0.5 + 0.5 * Math.sin(animClock * 3 + x * 1.7 + y);
    ctx.fillStyle = '#5a0a00'; ctx.fillRect(px, py, CS, CS);
    ctx.fillStyle = `rgb(${200 + f * 55 | 0},${60 + f * 70 | 0},10)`;
    for (let i = 0; i < 6; i++) { const h = (x * 13 + y * 7 + i * 31) % 97; ctx.fillRect(px + 2 + (h % 24), py + 2 + ((h * 3) % 24), 6, 5); }
    ctx.fillStyle = `rgba(255,230,120,${0.3 + f * 0.5})`; ctx.fillRect(px + 10 + (f * 6 | 0), py + 12, 6, 4);
    return;
  }
  if (t.t === 'soil') {
    if (DIO.on) dioDrawSoil(t, x, y, px, py); else drawBlockSoil(t, x, y, px, py);   // ジオラマ質感／従来の高精細テクスチャ
    const fl = (x + y) % 2 === 1;
    if (t.src) ctx.drawImage(BLK.vein[((animClock * 2) | 0) & 1], px, py);   // 水脈：透き通る水の層・波・気泡
    const nl = lvOfPts(t.np), ml = lvOfPts(t.mp);
    if (!DIO.on) drawBlockRes(t, x, y, px, py);         // 養分＝根・葉・胞子／魔分＝魔晶石／濃縮＝亀裂（ジオラマ質感では色と結晶で表す）
    if (t.cond > 0) drawSoilExtras(t, x, y, px, py);   // 結露の水滴（埋蔵物・封印は掘るまで見えない）   // 結露の水滴・埋蔵物のかすかな光
    if (t.wet && !DIO.on) {
      ctx.drawImage(BLK.wet, px, py);                   // 水気を含んだ土：下に水の層と水滴
      ctx.fillStyle = '#20b0c0';
      for (let i = 0; i < CS; i += 6) { ctx.fillRect(px + i, py, 3, 2); ctx.fillRect(px + i, py + CS - 2, 3, 2); ctx.fillRect(px, py + i, 2, 3); ctx.fillRect(px + CS - 2, py + i, 2, 3); }
    }
    if (!DIO.on) { ctx.fillStyle = '#7dff7d'; for (let i = 0; i < nl; i++) ctx.fillRect(px + 3 + i * 4, py + CS - 12, 3, 3);
    ctx.fillStyle = '#d090ff'; for (let i = 0; i < ml; i++) ctx.fillRect(px + CS - 6 - i * 4, py + CS - 12, 3, 3); }   // ジオラマ質感では色・水位・泡で表すので小さな点は出さない
    if (t.core !== undefined) {   // デーモン召喚核：脈動する紫の魔石
      const k = t.core / 100, pu = 0.5 + 0.5 * Math.sin(animClock * (3 + k * 5));
      ctx.fillStyle = `rgba(60,0,90,0.75)`; ctx.fillRect(px + 2, py + 2, CS - 4, CS - 4);
      ctx.fillStyle = `rgba(200,80,255,${0.4 + pu * 0.5})`;
      ctx.fillRect(px + 12, py + 6, 8, 20); ctx.fillRect(px + 8, py + 10, 16, 12);
      ctx.fillStyle = '#ffe0ff'; ctx.fillRect(px + 14, py + 9, 3, 5);
      ctx.fillStyle = '#000'; ctx.fillRect(px + 3, py + CS - 6, CS - 6, 3);
      ctx.fillStyle = k >= 1 ? '#f0c0ff' : '#d060ff'; ctx.fillRect(px + 3, py + CS - 6, Math.round((CS - 6) * k), 3);
    }
    if (t.np > 300) drawCrystal(px, py, t.np, x * 7 + y * 13, '#b0ff90', '125,255,125');
    if (t.mp > 300 && !(typeof manaKindOf === 'function' && manaKindOf(t) === 'dragon' && dragonSoilOpen(x, y))) drawCrystal(px, py, t.mp, x * 11 + y * 5 + 3, '#f0b0ff', '200,110,255');   // ドラゴンの土はマーブル模様だけ
    return;
  }
  // 通路：奥の壁（レンガと地層）＋天井・左右の土が落とす影
  const solid = (ax, ay) => inB(ax, ay) && tile(ax, ay).t !== 'path';
  if (DIO.on) dioDrawFloor(x, y, px, py);
  else if (solid(x, y - 1)) { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(px, py, CS, 4); ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(px, py + 4, CS, 6); }
  if (!DIO.on && solid(x - 1, y)) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px, py, 4, CS); }
  if (!DIO.on && solid(x, y + 1)) { ctx.fillStyle = 'rgba(255,220,170,0.08)'; ctx.fillRect(px, py + CS - 6, CS, 6); }
  if (t.trap === 'swamp') put(((animClock * 2) | 0) % 2 ? 'swamp2' : 'swamp1', px, py);
  const sl = G.slime[y][x];
  if (sl > 0) {   // メガゴケの金色の粘液
    ctx.globalAlpha = Math.min(1, sl / 2) * 0.85;
    ctx.fillStyle = '#d0a020'; ctx.fillRect(px + 2, py + CS - 6, CS - 4, 4);
    ctx.fillStyle = '#ffe070'; ctx.fillRect(px + 6, py + CS - 6, 6, 2); ctx.fillRect(px + 20, py + CS - 5, 4, 2);
    ctx.fillStyle = '#d0a020'; ctx.fillRect(px + 10, py + CS - 10, 4, 4);
    ctx.globalAlpha = 1;
  }
}
// 魔法陣：紫と赤の幾何学模様。チャージ量で輝きが増し、100%で回転して紫の炎を上げる
function drawCircle(c) {
  const cx = c.x * CS + 16, cy = c.y * CS + 18, k = Math.min(1, c.charge / 100), full = c.charge >= CIRCLE_GATE;
  const ri = circleRankIdx(c), R = CIRCLE_RANKS[Math.max(0, ri)];
  const rot = full ? animClock * (2.2 + ri * 0.4) : c.phase;
  if (ri >= 2) {                                       // レッサーデーモン級〜：外側の2重リング（ランクの色）
    ctx.globalAlpha = 0.8; ctx.fillStyle = R.col2;
    for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 - rot * 0.6; ctx.fillRect(Math.round(cx + Math.cos(a) * 18) - 1, Math.round(cy + Math.sin(a) * 12) - 1, 2, 2); }
  }
  if (ri >= 3 && FXS.on) {                             // グレーターデーモン級〜：立ち上る光の柱
    ctx.save();
    ctx.globalAlpha = 0.14 + 0.06 * Math.sin(animClock * 4 + c.phase); ctx.drawImage(glow(ri >= 4 ? 'rgba(255,255,255,0.9)' : 'rgba(255,190,40,0.9)', 26), cx - 26, cy - 34);
    ctx.fillStyle = R.col2; for (let i = 0; i < 6; i++) { const kk = (animClock * 1.2 + i / 6) % 1; ctx.globalAlpha = 1 - kk; ctx.fillRect(cx - 10 + ((i * 9) % 20), cy - 6 - kk * 40, 2, 5); }
    ctx.restore();
  }
  ctx.globalAlpha = 0.35 + 0.65 * k;
  ctx.fillStyle = ri >= 1 ? R.col : '#7a20c0';
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2 + rot; ctx.fillRect(Math.round(cx + Math.cos(a) * 14) - 1, Math.round(cy + Math.sin(a) * 9) - 1, 3, 2); }
  ctx.fillStyle = ri >= 1 ? R.col2 : '#ff3060';
  for (let j = 0; j < 5; j++) {   // 五芒星
    const a1 = rot * -1 + j * Math.PI * 2 / 5 - Math.PI / 2, a2 = a1 + Math.PI * 4 / 5;
    for (let t = 0; t <= 1; t += 0.12) ctx.fillRect(Math.round(cx + (Math.cos(a1) + (Math.cos(a2) - Math.cos(a1)) * t) * 10) - 1, Math.round(cy + (Math.sin(a1) + (Math.sin(a2) - Math.sin(a1)) * t) * 6.5) - 1, 2, 2);
  }
  ctx.fillStyle = '#e0a0ff';
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 - rot * 1.5; ctx.fillRect(Math.round(cx + Math.cos(a) * 5) - 1, Math.round(cy + Math.sin(a) * 3) - 1, 2, 2); }
  ctx.globalAlpha = 1;
  if (full && FXS.on) {   // 激しい紫の炎
    for (let i = 0; i < 8; i++) {
      const kk = (animClock * 1.6 + i / 8 + c.phase) % 1;
      ctx.globalAlpha = 1 - kk; ctx.fillStyle = i % 2 ? '#c040ff' : '#ff60a0';
      ctx.fillRect(cx - 12 + ((i * 7) % 24), cy - kk * 26, 3, 4);
    }
    ctx.globalAlpha = 1;
  }
  // 次のランクまでの小さなゲージ（ランク色）と魔分量
  const nx = nextRank(c), prevNeed = ri >= 0 ? R.need : 0, kk2 = nx ? (c.charge - prevNeed) / (nx.need - prevNeed) : 1;
  ctx.fillStyle = '#000'; ctx.fillRect(c.x * CS + 6, c.y * CS + CS - 4, 20, 3);
  ctx.fillStyle = ri >= 0 ? R.col : '#a040ff'; ctx.fillRect(c.x * CS + 6, c.y * CS + CS - 4, Math.round(20 * Math.max(0, Math.min(1, ri < 0 ? c.charge / CIRCLE_RANKS[0].need : kk2))), 3);
  if (c.charge >= CIRCLE_RANKS[0].need) { ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; outlineText(String(c.charge), cx, c.y * CS + 3, ri >= 3 ? '#ffe060' : '#e0b0ff'); }
}
// 魔水：いただいたイメージの青緑（ティール）。通路にたっぷり溜まり、小さな波紋ときらめきが流れる
const WCOL = { base: [38, 146, 160], deep: [24, 112, 128], rim: '#9aeef2', hi: '#7cd6de', lo: '#1e7e8c', foam: '#e8ffff' };
// 見た目用の水位：計算（0.15秒ごと）の水量へ毎フレームなめらかに近づける。滝も同様にふわっと出て消える
function waterVisTick() {
  const now = performance.now(), dt = Math.min(0.1, (now - (G._wvT || now)) / 1000); G._wvT = now;
  if (!G.wqv || G.wqv.length !== H || G.wqv[0].length !== W) { G.wqv = G.wq.map(r => Float32Array.from(r)); G.fallv = G.wq.map(r => new Float32Array(r.length)); G.wflow = G.wq.map(r => new Float32Array(r.length)); G.wph = G.wq.map(r => new Float32Array(r.length)); return; }
  // 前回の計算→今回の計算を経過時間で線形補間（0.15秒ごとの段差をなくす）＋ゆるい追従でゆらぎを吸収
  const P = G.wqPrev && G.wqPrev.length === H ? G.wqPrev : G.wq, al = Math.max(0, Math.min(1, (G.waterT || 0) / WATER_INTERVAL));
  const k = 1 - Math.exp(-dt * 10), kf = 1 - Math.exp(-dt * 4), kw = 1 - Math.exp(-dt * 3);
  for (let y = 0; y < H; y++) { const q = G.wq[y], q0 = P[y], v = G.wqv[y], f = G.fall[y], fv = G.fallv[y], fl = G.wflow[y], ph = G.wph[y];
    for (let x = 0; x < W; x++) {
      const tg = q0[x] + (q[x] - q0[x]) * al; v[x] += (tg - v[x]) * k; if (v[x] < 0.002 && q[x] === 0) v[x] = 0;
      fv[x] += ((f[x] ? 1 : 0) - fv[x]) * kf;
      // 流れの向き：左右の水位差（高い方→低い方）。表面の波紋をその向きに流す
      if (v[x] > 0.05) { const l = x > 0 ? v[x - 1] : v[x], r = x < W - 1 ? v[x + 1] : v[x], hold = (xx) => typeof canHoldWater !== 'function' || canHoldWater(xx, y);
        const gl = hold(x - 1) ? l : v[x], gr = hold(x + 1) ? r : v[x], tgt = Math.max(-1, Math.min(1, (gl - gr) * 0.6));
        fl[x] += (tgt - fl[x]) * kw; ph[x] += (0.25 + Math.abs(fl[x]) * 2.2) * dt * (fl[x] < 0 ? -1 : 1);
      } else { fl[x] *= 1 - kw; }
    } }
}
// 1マスの水の高さ（ピクセル）。-1＝水を置けないマス、0＝水を置けるが今は乾いている
function waterLevelPx(x, y) {
  if (x < 0 || x >= W || y < 1 || y >= H) return -1;
  if (!(typeof canHoldWater !== 'function' || canHoldWater(x, y))) return -1;
  const v = G.wqv ? G.wqv[y][x] : G.wq[y][x];
  if (v < 0.05) return 0;
  const up = G.wqv ? G.wqv[y - 1][x] : G.wq[y - 1][x];
  if (up >= WET_LEVEL) return CS;
  return Math.max(1, Math.min(1, v / WATER_CAP) * CS);
}
// 水の色（B案：深い青緑）：水面からの深さ d（ピクセル）で、明るい青緑 → 濃い青緑
const WB = { lt: [72, 192, 202], dk: [10, 66, 88], la: 0.9, da: 0.97, fall: CS * 1.8 };
function wbCol(d, press) { const k = Math.min(1, 1 - Math.exp(-d / WB.fall) + press * 0.25), c = WB.lt.map((v, i) => Math.round(v + (WB.dk[i] - v) * k)); return `rgba(${c},${(WB.la + (WB.da - WB.la) * k).toFixed(3)})`; }
const wbHash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
function drawWater(x, y) {
  const q = G.wqv ? G.wqv[y][x] : G.wq[y][x], fv = G.fallv ? G.fallv[y][x] : (G.fall[y][x] ? 1 : 0);
  if (q < 0.05 && fv < 0.05) return;
  const px = x * CS, py = y * CS, t = animClock;
  if (fv > 0.02) {                                        // 滝：明るい青緑の柱＋両ふちの光＋流れ落ちる白いすじ＋滝つぼの泡
    ctx.globalAlpha = Math.min(1, fv);
    const wob = Math.sin(t * 6 + x) * 1.0, fx0 = px + 7 + wob, fw = CS - 14;
    const g = ctx.createLinearGradient(fx0, 0, fx0 + fw, 0); g.addColorStop(0, 'rgba(150,235,240,0.92)'); g.addColorStop(0.35, 'rgba(60,175,190,0.9)'); g.addColorStop(1, 'rgba(20,110,130,0.92)');
    ctx.fillStyle = g; ctx.fillRect(fx0, py, fw, CS);
    ctx.fillStyle = 'rgba(235,255,255,0.75)'; ctx.fillRect(fx0, py, 1.5, CS);
    ctx.fillStyle = 'rgba(235,255,255,0.85)';
    for (let c = 0; c < 4; c++) { const sp = 80 + c * 14, off = (t * sp + c * 11 + x * 7) % 20; for (let k = -1; k < 2; k++) ctx.fillRect(fx0 + 3 + c * (fw - 6) / 3.5, py + off + k * 20, 1.6, 7 + (c & 1) * 3); }
    const below = y + 1 < H && G.wqv && G.wqv[y + 1][x] >= WET_LEVEL && !(G.fallv && G.fallv[y + 1][x] > 0.5);
    if (below) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; for (let i = 0; i < 6; i++) { const k = (t * 1.6 + i / 6) % 1, ang = i * 1.7 + x; ctx.globalAlpha = Math.min(1, fv) * (1 - k); ctx.beginPath(); ctx.arc(px + CS / 2 + Math.cos(ang) * k * 13, py + CS - 2 - Math.abs(Math.sin(ang)) * k * 8, 1 + (1 - k) * 2, 0, 7); ctx.fill(); } }
    ctx.globalAlpha = 1;
    if (fv > 0.97) return;
    ctx.globalAlpha = 1 - fv;
  }
  const h = waterLevelPx(x, y);
  if (h <= 0) { ctx.globalAlpha = 1; return; }
  const full = h >= CS - 0.01;
  const press = Math.max(0, Math.min(1, (q - WATER_CAP) / (WATER_OVER - WATER_CAP)));   // 水圧（満タン超え）ほど深い色
  // 水面：となりのマスと高さをならして斜めにつなぎ、ゆるい波を立てる
  const hl = waterLevelPx(x - 1, y), hr = waterLevelPx(x + 1, y);
  const edge = (hn) => full ? CS : hn < 0 ? h : hn === 0 ? h * 0.15 : (h + Math.min(hn, CS)) / 2;
  const eL = edge(hl), eR = edge(hr), fl = G.wflow ? G.wflow[y][x] : 0, ph = G.wph ? G.wph[y][x] : t * 0.3;
  const rs = G.rise ? G.rise[y][x] : 0, amp = full ? 0 : (rs > 0 ? 1.8 : 0.7 + Math.abs(fl) * 0.9), N = 12, pts = [];
  const sm = (a0, b0, u) => a0 + (b0 - a0) * (u * u * (3 - 2 * u));
  for (let i = 0; i <= N; i++) { const u = i / N, hh = u < 0.5 ? sm(eL, h, u * 2) : sm(h, eR, (u - 0.5) * 2);
    const wx = px + u * CS, wave = amp * Math.sin(t * 2.6 + wx * 0.35 - ph * 6) + amp * 0.5 * Math.sin(t * 4.1 - wx * 0.6);
    pts.push([wx, Math.max(py, py + CS - Math.min(CS, hh) + (full ? 0 : wave))]); }
  const hh0 = Math.min(h, eL, eR), top = py + CS - Math.max(h, eL, eR);
  // 深さ：上に続く水マスの数（水面からの距離）
  let n = 0; if (full) for (let yy = y - 1; yy >= 1 && n < 6 && G.wqv && G.wqv[yy][x] >= WET_LEVEL; yy--) n++;
  const d0 = full ? n * CS : 0, d1 = d0 + (py + CS - top);
  const path = new Path2D(); path.moveTo(px, py + CS); for (const [X, Y] of pts) path.lineTo(X, Y); path.lineTo(px + CS, py + CS); path.closePath();
  const gr = ctx.createLinearGradient(0, top, 0, py + CS); gr.addColorStop(0, wbCol(d0, press)); gr.addColorStop(1, wbCol(d1, press));
  ctx.fillStyle = gr; ctx.fill(path);
  ctx.save(); ctx.clip(path);
  const ga = ctx.globalAlpha, near = Math.exp(-n * 0.55);   // 水面に近いほど光の模様が強い
  // ① 斜めの反射の帯（世界座標でつながり、ゆっくり流れる）
  const S = 0.62, P = 74, o = (t * 5 + ph * 18) % P, c0 = px + py * S, c1 = px + CS + (py + CS) * S;
  for (let c = Math.floor((c0 - 30 - o) / P) * P + o; c < c1 + 30; c += P) {
    const w = 9 + 5 * wbHash(Math.round((c - o) / P), 3);
    ctx.globalAlpha = ga * (0.10 + 0.05 * Math.sin(t * 0.9 + c * 0.01)) * (0.35 + 0.65 * near);
    ctx.fillStyle = '#d8ffff'; ctx.beginPath(); ctx.moveTo(c - py * S, py); ctx.lineTo(c + w - py * S, py); ctx.lineTo(c + w - (py + CS) * S, py + CS); ctx.lineTo(c - (py + CS) * S, py + CS); ctx.fill();
  }
  // ② ゆれる光の筋（短い横線が流れの向きへ流れる）
  ctx.fillStyle = '#a8f4f6';
  for (let i = 0; i < 5; i++) { const r1 = wbHash(x * 5 + i, y * 3), r2 = wbHash(x + i * 7, y + 11);
    const wx = (((r1 * CS + ph * CS + t * 3) % (CS + 10)) + CS + 10) % (CS + 10) - 10, wy = top + 3 + r2 * Math.max(1, (py + CS - top) - 5);
    ctx.globalAlpha = ga * (0.25 + 0.35 * Math.max(0, Math.sin(t * 1.7 + i * 2 + x))) * (0.4 + 0.6 * near); ctx.fillRect(px + wx, wy, 6 + r1 * 7, 1); }
  // ③ 暗いゆらぎ（深い所の影）
  ctx.fillStyle = 'rgba(6,40,56,0.35)';
  for (let i = 0; i < 2; i++) { const r1 = wbHash(x * 3 + i, y * 9 + 1), wx = (((r1 * CS - ph * CS * 0.6) % (CS + 14)) + CS + 14) % (CS + 14) - 14, wy = top + 8 + wbHash(x + i, y * 2) * Math.max(1, (py + CS - top) - 10);
    ctx.globalAlpha = ga * (0.5 + 0.5 * (1 - near)); ctx.beginPath(); ctx.ellipse(px + wx + 7, wy, 8, 2.2, 0, 0, 7); ctx.fill(); }
  // ④ 泡：底から昇る小さな輪（深い水ほど多い）
  ctx.strokeStyle = 'rgba(225,255,255,0.8)'; ctx.lineWidth = 1;
  const nb = 1 + (full ? 1 : 0) + (rs > 0 || press > 0.2 ? 2 : 0);
  for (let i = 0; i < nb; i++) { const r1 = wbHash(x * 13 + i, y * 7 + 2), sp = 0.25 + r1 * 0.25, k = (t * sp + r1 + i * 0.37) % 1, by = py + CS - 3 - k * ((py + CS - top) - 4);
    ctx.globalAlpha = ga * (k > 0.85 ? (1 - k) / 0.15 : 0.85); ctx.beginPath(); ctx.arc(px + 6 + r1 * (CS - 12) + Math.sin(t * 4 + i * 2) * 1.5, by, 1.2 + r1 * 1.8, 0, 7); ctx.stroke(); }
  ctx.globalAlpha = ga;
  // ⑤ 水面のすぐ下の明るみ
  if (!full) { const sg = ctx.createLinearGradient(0, top, 0, top + 9); sg.addColorStop(0, 'rgba(255,255,255,0.32)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sg; ctx.fillRect(px, top - 2, CS, 11); }
  ctx.restore();
  if (!full) {                                            // 水面の縁どり（明るい線＋細い白）と、流れに乗るきらめき
    ctx.strokeStyle = 'rgba(190,250,250,0.95)'; ctx.lineWidth = 1.4; ctx.beginPath(); pts.forEach(([X, Y], i) => i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y)); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.8; ctx.beginPath(); pts.forEach(([X, Y], i) => i ? ctx.lineTo(X, Y + 2) : ctx.moveTo(X, Y + 2)); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < (rs > 0 ? 3 : 1 + (Math.abs(fl) > 0.15 ? 2 : 0)); i++) { const u = ((((rs > 0 ? t * 0.8 : ph) + i * 0.33 + x * 0.17) % 1) + 1) % 1, j = Math.min(N - 1, Math.floor(u * N)), P0 = pts[j], P1 = pts[j + 1], fr = u * N - j;
      ctx.globalAlpha = ga * (0.6 + 0.4 * Math.sin(t * 3 + i)); ctx.fillRect(P0[0] + (P1[0] - P0[0]) * fr - 2.5, P0[1] + (P1[1] - P0[1]) * fr - 0.6, 5, 1.2); }
  }
  ctx.globalAlpha = 1;
  void hh0;
}

const S0sub = m => { const u = MONSTERS[m.kind].sub; return u ? SUB.types[u.type].N : 0; };
function drawMonster(m) {
  ensureR(m);
  const shk = m.shakeUntil && performance.now() < m.shakeUntil ? (((performance.now() / 30) | 0) % 2 ? 2 : -2) : 0;   // 連打の「ピキッ」
  const bk = typeof biteFrac === 'function' ? biteFrac(m) : -1;   // ドラゴンの噛みつき：頭を前へ突き出して戻す（なめらかに4回）
  const bite = bk >= 0 ? Math.sin(bk * Math.PI) : m.gulpD > 0 ? Math.sin((1 - m.gulpD / 0.45) * Math.PI) * 2 : 0;
  const px = snapPx(m.rx + (m.faceR ? 1 : -1) * bite * BITE_SEQ.lunge) + shk, py = snapPx(m.ry - bite * 2);   // 画面の1ドット単位で置く（拡大中もなめらかに歩く）
  const lvl = MONSTERS[m.kind].lvl || 0;
  // 本家仕様：進化段階・異常種・キングでも描画サイズは1マス固定（違いはドット絵とパレットで表す）
  const subN = S0sub(m), fw = subN ? 0 : (im0 => im0.smooth ? im0.width / PIX_SMOOTH.k : im0.width)(charFrame(m.kind, 0)), size = (subN ? subN * 2 : MONSTERS[m.kind].apexScale ? Math.max(CS, fw / APEX_PAD) * APEX_PAD * MONSTERS[m.kind].apexScale : fw > CS ? fw : CS), big = false,   /* 完全体〜神：飾りの余白（1.5倍）を差し引いた体の大きさで計算 */ off = (CS - size) / 2, offY = CS - size;   // 亜種・細かい絵（36ドット）は1ドット＝1画素で描く   // 亜種：体型（まんまる・巨大・ながなが）の分だけ大きく描く
  const hop = m.hop > 0 ? Math.round(Math.sin((m.hop / 0.35) * Math.PI) * 10) : 0;   // つついた時のピョコン

  const S = MONSTERS[m.kind];
  const float = m.kind === 'element' || m.kind === 'lilith' ? Math.round(Math.sin(animClock * 3 + m.phase * 6) * 2) * 1 - 2 : 0;
  const P = monPose(m);
  if (!(S.aquatic && isWater(m.x, m.y))) shadow(px, py, P.mo === 'float' ? 14 : P.mo === 'moss' ? Math.round(20 * P.sx) : 20);
  const f = frameOf(m);
  const fast = m.moving && (m.spdMul || 1) >= 1.6 && m.pupa <= 0;
  if (fast) {   // 高レベル個体のダッシュ：うっすら残像と足元の土煙
    const dir = m.faceR ? 1 : -1, wd = m.walkD || 0;
    /* 残像は歩き出し・止まりでチラつくのでやめた（足元の土煙だけ） */
    for (let i = 0; i < 3; i++) { const k = (wd * 2 + i / 3) % 1, r = 2 + k * 3; ctx.fillStyle = `rgba(190,160,120,${(0.4 * (1 - k)).toFixed(2)})`; ctx.fillRect(Math.round(px + 16 - dir * (6 + k * 14) - r), Math.round(py + CS - 4 - k * 5 - r / 2), Math.round(r * 2), Math.round(r)); }
  }
  if (m.pupa > 0) {     // サナギ：ゆらゆら揺れ、羽化が近いとピクピク震える
    const k = m.pupa / (m.pupaMax || PUPA_TIME), jit = k < 0.35 ? (((animClock * 20) | 0) % 2 ? 1 : -1) : Math.round(Math.sin(animClock * 2 + m.phase * 6));
    put('pupa', px + jit, py, CS);
    drawBar(px, py - 6, 1 - k, '#e0c080');
    if (m.inspectHi) { ctx.strokeStyle = '#ffd76a'; ctx.strokeRect(px + 0.5, py + 0.5, CS - 1, CS - 1); }
    return;
  }
  if (m.adult) {        // 羽化した成虫：背中で羽がはばたく
    const w = ((animClock * 12 + m.phase * 10) | 0) % 2 ? 7 : 4;
    ctx.fillStyle = 'rgba(220,240,255,0.65)';
    ctx.fillRect(px + 16 - w - 3, py + 6, w, 9); ctx.fillRect(px + 19, py + 6, w, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(px + 16 - w - 3, py + 6, w, 1); ctx.fillRect(px + 19, py + 6, w, 1);
  }
  if (!S.aquatic && isWater(m.x, m.y) && ((animClock * 6 + m.phase * 4) | 0) % 2) {   // 溺れている：泡
    ctx.fillStyle = '#c0f0ff'; ctx.fillRect(px + 8, py - 2, 3, 3); ctx.fillRect(px + 20, py - 6, 2, 2); ctx.fillRect(px + 14, py - 10, 3, 3);
  }
  if (m.fleeT > 0) { m.fleeT -= 0.016; put('sweat', px + 22, py - 2, 10); }
  if (m.guardT > 0) { ctx.fillStyle = 'rgba(224,192,64,0.30)'; ctx.fillRect(px, py, CS, CS); }   // ガネーシャのシールド（静止した色だけ）
  const mImg = m.variant ? variantFrame(m.kind, f, m.variant) : charFrame(m.kind, f), mx = px + off, my = py + offY + (P.mo === 'float' ? 0 : float) - hop;
  const fusion = !!S.forbidden && !ECO.on;
  if (fusion) fusionBack(m, mImg, mx, my, size, P);      // 禁断合体：Lv10より豪華（虹の輪・虹の輪郭・後光）
  else { lvAuraBack(m, mImg, mx, my, size, P); if (m.variant && !ECO.on) varFxBack(m, mImg, mx, my, size, P); }   // Lv色の輪郭・光／変異ごとの演出
  putPose(mImg, mx, my, size, !m.faceR, P);
  if (fusion) fusionFront(m, mImg, mx, my, size, P);
  else { lvAuraFront(m, mx, my, size); if (m.variant && !ECO.on) varFxFront(m, mImg, mx, my, size, P); }
  if (m.variant) {   // 異常種のしるし（小さな菱形）
    ctx.fillStyle = '#000'; ctx.fillRect(px + 1, py + 1, 8, 8);
    ctx.fillStyle = VARIANT_COL[m.variant] || '#90c8ff'; ctx.fillRect(px + 2, py + 2, 6, 6);
  }
  if (m.evoReady) {   // 進化可能（ドラゴン系・デーモン系）：右下の小さな上向き矢印（静止）
    const c = MONSTERS[m.kind].group === 'lizard' ? '#ff8030' : '#d050ff';
    ctx.fillStyle = '#000'; ctx.fillRect(px + 23, py + 21, 9, 10); ctx.fillStyle = c;
    ctx.fillRect(px + 27, py + 23, 2, 7); ctx.fillRect(px + 25, py + 25, 6, 2); ctx.fillRect(px + 26, py + 24, 4, 1);
  }
  if (m.king) {   // 合体キング：小さな王冠のしるし（静止）
    ctx.fillStyle = '#000'; ctx.fillRect(px + 21, py, 10, 7);
    ctx.fillStyle = '#ffd030'; ctx.fillRect(px + 22, py + 3, 8, 3); ctx.fillRect(px + 22, py + 1, 2, 2); ctx.fillRect(px + 25, py + 1, 2, 2); ctx.fillRect(px + 28, py + 1, 2, 2);
  }
  if (G.cullMark && G.cullMark.m === m && performance.now() - G.cullMark.t < CULL_CONFIRM * 1000) {   // 間引きの確認マーク
    ctx.strokeStyle = '#ff3030'; ctx.lineWidth = 2;
    ctx.strokeRect(px + 1, py + 1, CS - 2, CS - 2); ctx.beginPath(); ctx.moveTo(px + 6, py + 6); ctx.lineTo(px + CS - 6, py + CS - 6); ctx.moveTo(px + CS - 6, py + 6); ctx.lineTo(px + 6, py + CS - 6); ctx.stroke(); ctx.lineWidth = 1;
  }
  if (m.flash > 0 || m.cast) {   // スキル発動前の白フラッシュ
    ctx.globalAlpha = m.cast ? 0.25 + 0.15 * Math.sin(animClock * 5) : Math.min(0.75, (m.flash || 0) * 1.6);   // 点滅させず、ふわっと白く光って消える
    putPose(whiteFrame(m.kind, f), px + off, py + offY + (P.mo === 'float' ? 0 : float) - hop, size, !m.faceR, P);
    ctx.globalAlpha = 1;
  }
  drawBar(px, py - 2 + (m.king ? offY : 0), m.hp / m.maxHp);
  if (G.inspect === m) {   // ステータスを見ている魔物のターゲットカーソル
    const b = ((animClock * 4) | 0) % 2 ? 0 : 2, x0 = px - 4 - b, y0 = py - 4 - b, w = CS + 8 + b * 2;
    ctx.fillStyle = '#ffe040';
    for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x0 + w, y0, -1, 1], [x0, y0 + w, 1, -1], [x0 + w, y0 + w, -1, -1]]) { ctx.fillRect(cx, cy, 8 * sx, 2 * sy); ctx.fillRect(cx, cy, 2 * sx, 8 * sy); }
  }
  const blink = true;   // アイコンは点滅させず、出しっぱなし
  if (m.hunger < 30 && blink) {
    const S = MONSTERS[m.kind];
    const ic = S.herb || m.kind === 'tadpole' ? 'leaf' : S.carn || S.aqHunter ? 'meat' : 'sweat';
    put(ic, px + 18, py - 10, 16);
  }
  if (m.smart > 0) put('bulb', px - 2, py - 10, 16);
  if (m.buffed && blink) put('note', px + 20, py + 4, 12);
  if (m.scared > 0) put('bubbleEx', px + 18, py - 12, 14);
}
// Lv帯ごとのオーラ：4〜6は足元の光の輪、7〜9は立ちのぼる炎・魔力の粒、10は背後で回る後光（魔法陣）
const AURA_COL = { moss: ['#b0ff80', '#ffe080'], bug: ['#ffd040', '#c080ff'], lizard: ['#ff6020', '#ffd040'], mana: ['#c060ff', '#ff4080'], aqua: ['#60d0ff', '#ffffff'], turtle: ['#60e0a0', '#e0ffe0'] };
function drawLvAura(m, px, py, lvl, size) {
  if (lvl < 4) return;
  const cols = AURA_COL[MONSTERS[m.kind].group], cx = px + 16, base = py + CS - 3;
  if (lvl >= 10) {
    const r1 = size * 0.62, r2 = size * 0.45, cy = py + CS - size / 2;
    for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2 + animClock * 1.2; ctx.fillStyle = i % 2 ? '#fff6c0' : cols[0]; ctx.fillRect(cx + Math.cos(a) * r1 - 2, cy + Math.sin(a) * r1 - 2, 4, 4); }
    for (let i = 0; i < 12; i++) { const a = -i / 12 * Math.PI * 2 - animClock * 1.8; ctx.fillStyle = cols[1]; ctx.fillRect(cx + Math.cos(a) * r2 - 2, cy + Math.sin(a) * r2 - 2, 3, 3); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + animClock * 0.6; ctx.fillStyle = '#ffffff'; ctx.fillRect(cx + Math.cos(a) * (r1 + 6) - 1, cy + Math.sin(a) * (r1 + 6) - 1, 2, 6); }
  }
  if (lvl >= 7) {
    for (let i = 0; i < 7; i++) {
      const k = ((animClock * 0.9 + i / 7 + m.phase) % 1);
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = cols[i % 2];
      ctx.fillRect(cx - size / 2 + ((i * 37 + (m.phase * 100 | 0)) % size), base - k * size * 1.1, 3, 3);
    }
    ctx.globalAlpha = 1;
  }
  // 足元の輪：24コマを一度だけオフスクリーンに描いてキャッシュし、毎フレームは drawImage 1回
  const fr = Math.floor(((animClock * 2) % (Math.PI * 2)) / (Math.PI * 2) * 24) % 24;
  const img = auraRing(cols[0], size, fr);
  ctx.drawImage(img, cx - img.width / 2, base - 6);
}
const auraCache = new Map();
function auraRing(col, size, fr) {
  const k = col + size + '|' + fr;
  let c = auraCache.get(k);
  if (c) return c;
  c = document.createElement('canvas'); c.width = Math.ceil(size * 0.9) + 8; c.height = 12;
  const g = c.getContext('2d'), ph = fr / 24 * Math.PI * 2;
  if (g && g.fillRect) {
    g.fillStyle = col;
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2 + ph;
      g.globalAlpha = 0.45 + 0.35 * Math.sin(a * 2 + ph * 2);
      g.fillRect(c.width / 2 + Math.cos(a) * size * 0.45 - 2, 6 + Math.sin(a) * 4 - 1, 4, 2);
    }
  }
  auraCache.set(k, c);
  return c;
}
function drawHero(h, isLeader) {
  ensureR(h);
  const px = snapPx(h.rx), py = snapPx(h.ry);
  const HP_ = (typeof HERO_POSE !== 'undefined' && HERO_POSE) || null;
  if (HP_) SH_LIFT = HP_.dy - ultFloat(h);
  shadow(px, py, 20);
  if (h.ult) drawUltBack(h, px, py - ultFloat(h));            // 奥義キャラの常時オーラ
  { const hid = 'hero_' + h.type + '_' + h.rank, hfr = charFrame(hid, frameOf(h));
    if (HP_) { const P2 = { dy: HP_.dy - ultFloat(h), sx: HP_.sx, sy: HP_.sy, rot: HP_.rot }; putPose(hfr, px, py, CS, !h.faceR, P2);
      const hf = typeof hurtFlash === 'function' && hurtFlash(h); if (hf) { ctx.globalAlpha = hf.a; putPose(tintFrame(hfr, hf.col), px, py, CS, !h.faceR, P2); ctx.globalAlpha = 1; } }
    else put(hfr, px, py - bounceOf(h) - ultFloat(h), CS, !h.faceR); }
  if (h.carrying) put(charFrame('maou', FRAME_IDLE1), px + 12, py - 14 - bounceOf(h), 22);
  if (h.lockon && !h.carrying) { const b = Math.sin(animClock * 8) * 2; ctx.font = '13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('🎯', px + CS / 2, py - 8 + b - ultFloat(h)); ctx.textAlign = 'left'; }   // 魔王ロックオン追撃中
  if (h.camp) {   // 焚き火
    const f = ((animClock * 10) | 0) % 2;
    ctx.fillStyle = '#5a3010'; ctx.fillRect(px + 22, py + 26, 10, 3);
    ctx.fillStyle = '#ff5010'; ctx.fillRect(px + 24, py + 20 - f, 6, 6);
    ctx.fillStyle = '#ffb020'; ctx.fillRect(px + 25, py + 17 + f, 4, 5);
    ctx.fillStyle = '#fff080'; ctx.fillRect(px + 26, py + 19, 2, 3);
  }
  if (h.st && h.st.confuse > 0) {   // 混乱：頭上をピンクの星が回る
    ctx.fillStyle = '#ff80ff';
    for (let i = 0; i < 4; i++) { const a = -animClock * 5 + i * 1.57; ctx.fillRect(px + 14 + Math.cos(a) * 11, py - 6 + Math.sin(a) * 4, 4, 4); ctx.fillStyle = i % 2 ? '#ff80ff' : '#ffff80'; }
  }
  if (h.stun > 0) {
    ctx.fillStyle = '#ffff60';
    for (let i = 0; i < 3; i++) { const a = animClock * 6 + i * 2.1; ctx.fillRect(px + 14 + Math.cos(a) * 10, py - 2 + Math.sin(a) * 4, 3, 3); }
  }
  if (isLeader) { ctx.fillStyle = h.party.retreating ? '#ffffff' : '#ffd700'; ctx.fillRect(px + 2, py + 2, 4, 4); }
  if (h.help > 0) { ctx.strokeStyle = `rgba(255,64,64,${(0.55 + 0.3 * Math.sin(animClock * 4)).toFixed(2)})`; ctx.lineWidth = 2; ctx.strokeRect(px + 1, py - 1, CS - 2, CS); }
  const st = h.st || {};
  if (st.burn > 0) {   // 炎上：頭上に揺れる炎
    const f2 = ((animClock * 10) | 0) % 2;
    ctx.fillStyle = '#ff3010'; ctx.fillRect(px + 22, py - 12, 6, 6);
    ctx.fillStyle = '#ffa020'; ctx.fillRect(px + 23, py - 16 + f2, 4, 6);
    ctx.fillStyle = '#ffe060'; ctx.fillRect(px + 24, py - 18 + f2 * 2, 2, 4);
  }
  if (st.sleep > 0) {  // 睡眠：Zzz のドット文字が上っていく
    ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < 3; i++) {
      const k = (animClock * 0.8 + i / 3) % 1;
      ctx.globalAlpha = 1 - k; ctx.fillStyle = '#c0e0ff';
      ctx.fillText(i === 0 ? 'Z' : 'z', px + 18 + i * 5 + k * 6, py - 4 - i * 4 - k * 10);
    }
    ctx.globalAlpha = 1;
  }
  if (st.curse > 0) {  // 呪い：紫のドクロ
    ctx.fillStyle = '#b040ff'; ctx.fillRect(px - 2, py - 12, 8, 6); ctx.fillRect(px, py - 6, 4, 2);
    ctx.fillStyle = '#000'; ctx.fillRect(px, py - 10, 2, 2); ctx.fillRect(px + 3, py - 10, 2, 2);
  }
  if (st.slow > 0) {   // 鈍足：足元に粘液と氷のドット
    ctx.fillStyle = '#a0e0ff';
    for (let i = 0; i < 5; i++) ctx.fillRect(px + 4 + i * 6, py + CS - 3 + (i % 2), 4, 2);
  }
  drawBar(px, py - 6, h.hp / h.maxHp);
  if (h.maxMp > 0) { ctx.fillStyle = '#000'; ctx.fillRect(px + 4, py - 2, CS - 8, 3); ctx.fillStyle = h.mp >= (h.mpMin || 1) ? '#4a90ff' : '#2a3a70'; ctx.fillRect(px + 4, py - 2, Math.max(0, Math.round((CS - 8) * h.mp / h.maxMp)), 3); }   // MPバー（青）。使える技がない量は暗い青
  if (h.bubble) {
    const k = h.bubble.kind;
    if (k === 'ex2') { put('bubbleEx', px + 12, py - 24, 16); put('bubbleEx', px + 24, py - 24, 16); }   // ！！
    else if (k === 'help') {                                       // 「助けて！」吹き出し
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const bx = px + 16, by = py - 22;
      roundBox(ctx, bx - 30, by - 9, 60, 18, 5);                       // 半透明の黒い座布団＋金枠
      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#FFD700'; ctx.stroke();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)'; ctx.fillRect(bx - 3, by + 9, 6, 4);
      outlineText('助けて！', bx, by + 1, '#FFE600', 3);
    } else put(k === 'ex' ? 'bubbleEx' : 'bubbleQ', px + 20, py - 20, 16);
  }
}
// 演出OFF時：派手な技の代わりに、攻撃範囲のマスを一瞬だけ半透明の色で光らせる
const SIMPLE_FX = {
  hellfire: e => ({ col: '255,80,40', cells: Array.from({ length: e.len }, (_, i) => ({ x: e.x + e.dx * (i + 1), y: e.y + e.dy * (i + 1) })), T: 0.8 }),
  laser:    e => ({ col: '190,80,255', cells: Array.from({ length: e.len }, (_, i) => ({ x: e.x + e.dx * (i + 1), y: e.y + e.dy * (i + 1) })), T: 0.5 }),
  flare:    e => ({ col: '255,110,30', cells: e.cells, T: 0.9 }),
  bigmeteor:e => ({ col: '255,150,40', r: SKILLS.meteorBreath.radius, T: 0.6 }),
  meteor:   e => ({ col: '170,60,255', r: 1, T: SKILLS.meteor.delay, manhattan: true }),
  darkboom: e => ({ col: e.c ? '255,140,40' : '170,60,255', r: e.big ? 3 : 1, T: e.big ? 0.6 : 0.5, manhattan: !e.big }),
  blackhole:e => ({ col: '120,40,200', r: SKILLS.blackhole.radius, T: 1.3 }),
  vortex:   e => ({ col: '60,140,255', r: SKILLS.maelstrom.range, T: 1.0, manhattan: true }),
  lullaby:  e => ({ col: e.cheer ? '255,210,80' : '255,140,220', r: e.cheer ? SKILLS.cheer.range : SKILLS.lullaby.range, T: 1.0, manhattan: true }),
  devour:   e => ({ col: '255,80,80', r: SKILLS.devour.range, T: 0.9, manhattan: true }),
  vines:    e => ({ col: '80,220,80', r: SKILLS.vines.range, T: 1.2, manhattan: true }),
  shock:    e => ({ col: '255,230,100', r: SHOCK_RANGE, T: 0.6, manhattan: true }),
  breath:   e => ({ col: '255,120,20', r: 2, T: 0.4, manhattan: true }),
  magic:    e => ({ col: e.c === 'fire' ? '255,120,30' : '120,200,255', cells: [{ x: e.x, y: e.y }], T: 0.3 }),
  pillar:   e => ({ col: '255,240,160', cells: [{ x: e.x, y: e.y }], T: 1.6 }),
  hellgate: e => ({ col: '170,40,255', r: CIRCLE.gateRange, T: 1.0 }),
};
const SKIP_WHEN_OFF = new Set(['absorb', 'landing', 'aura', 'shieldHit', 'slashArc', 'vineBind', 'heart', 'bulb']);
function drawSimpleFx(e) {
  const d = SIMPLE_FX[e.kind](e);
  const a = Math.max(0, Math.min(1, e.life / d.T)) * 0.4;
  ctx.fillStyle = `rgba(${d.col},${a.toFixed(2)})`;
  if (d.cells) { for (const c of d.cells) ctx.fillRect(c.x * CS, c.y * CS, CS, CS); return; }
  for (let dy = -d.r; dy <= d.r; dy++) for (let dx = -d.r; dx <= d.r; dx++) {
    if (d.manhattan ? Math.abs(dx) + Math.abs(dy) > d.r : Math.hypot(dx, dy) > d.r) continue;
    const x = e.x + dx, y = e.y + dy;
    if (isPath(x, y)) ctx.fillRect(x * CS, y * CS, CS, CS);
  }
}
function drawEffect(e) {
  if (!FXS.on) {
    if (SIMPLE_FX[e.kind]) { drawSimpleFx(e); return; }
    if (SKIP_WHEN_OFF.has(e.kind)) return;
  }
  const px = e.x * CS, py = e.y * CS;
  switch (e.kind) {
    case 'hit':
      ctx.fillStyle = e.c;
      ctx.fillRect(px + 2, py + 2, 6, 2); ctx.fillRect(px + 2, py + 2, 2, 6);
      ctx.fillRect(px + CS - 8, py + CS - 4, 6, 2); ctx.fillRect(px + CS - 4, py + CS - 8, 2, 6);
      ctx.fillRect(px + CS / 2 - 2, py + CS / 2 - 2, 4, 4); break;
    case 'magic':
      ctx.fillStyle = e.c === 'fire' ? 'rgba(255,120,30,0.5)' : 'rgba(120,200,255,0.5)';
      for (let i = 0; i < CS; i += 8) for (let j = 0; j < CS; j += 8) if (((i + j) / 8) % 2 === 0) ctx.fillRect(px + i, py + j, 8, 8);
      break;
    case 'heal': put('heal', px + 8, py - (0.7 - e.life) * 30, 16); break;
    case 'note': put('note', e.px, e.py - (1 - e.life) * 24, 12); break;
    case 'bulb': put('bulb', px + 8, py - 10 - (1 - e.life) * 16, 16); break;
    case 'heart': ctx.fillStyle = '#ff80b0'; for (let i = 0; i < 3; i++) ctx.fillRect(px + 6 + i * 9, py + 8 - (0.8 - e.life) * 30 - i * 3, 4, 4); break;
    case 'bite': {
      const k = Math.min(1, (0.35 - e.life) / 0.2), top = img('biteTop'), gap = Math.round((1 - k) * 10);
      ctx.drawImage(top, px, py + 4 - gap, CS, 8);
      ctx.save(); ctx.translate(px, py + CS - 4 + gap); ctx.scale(1, -1); ctx.drawImage(top, 0, 0, CS, 8); ctx.restore();
      break;
    }
    case 'aura': case 'shock': {
      const max = e.kind === 'shock' ? (e.big ? SHOCK_RANGE * CS : CS * 0.5) : CS * 1.5;   // 衝撃の輪は1マス内（召喚演出のみ従来サイズ）
      const r = (1 - e.life / (e.kind === 'shock' ? 0.6 : 0.8)) * max;
      ctx.fillStyle = e.kind === 'shock' ? '#ffe060' : e.c;
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; ctx.fillRect(px + CS / 2 + Math.cos(a) * r - 2, py + CS / 2 + Math.sin(a) * r - 2, 4, 4); }
      break;
    }
    case 'mimic': put('mimicOpen', px - 4, py - 8, CS + 8); break;
    case 'pick': {
      const k = 1 - e.life / 0.22;
      ctx.save(); ctx.translate(px + CS - 4, py + CS - 6); ctx.rotate(-1.1 + k * 1.4);
      ctx.drawImage(e.hero ? img('pick') : pickImg(), -20, -26, 28, 28); ctx.restore(); break;   // プレイヤーはスキンのツルハシ
    }
    case 'scare': put('bubbleEx', px + 8, py - 14, 16); break;
    case 'bolt': {
      ctx.fillStyle = '#e070ff';
      for (let i = 0; i <= 6; i++) { const t = i / 6; ctx.fillRect((e.x0 + (e.x - e.x0) * t) * CS + CS / 2 - 2, (e.y0 + (e.y - e.y0) * t) * CS + CS / 2 - 2, 4, 4); }
      break;
    }
    case 'flare': {   // 広角メガブレイズ：扇状に広がる炎
      const cols = ['#ff2008', '#ff6a10', '#ffb020', '#fff060'];
      for (const c of e.cells) {
        const j = (c.x * 7 + c.y * 3 + ((animClock * 18) | 0)) % 4;
        ctx.fillStyle = cols[j]; ctx.globalAlpha = 0.75;
        ctx.fillRect(c.x * CS + 4 + (j % 2) * 4, c.y * CS + 4 + ((j >> 1) % 2) * 4, CS - 12, CS - 12);
      }
      ctx.globalAlpha = 1; break;
    }
    case 'bigmeteor': {   // メテオブレス：空から巨大な火球
      const k = 1 - e.life / 0.6, my = py - 220 + k * 220;
      for (let i = 0; i < 6; i++) { ctx.fillStyle = ['#fff6a0', '#ffd040', '#ff8020', '#ff3010', '#b01010', '#600808'][i]; const r = 26 - i * 3; ctx.fillRect(px + 16 - r + i * 2, my - r + 16 + i * 2, r * 2 - i * 4, r * 2 - i * 4); }
      ctx.fillStyle = 'rgba(255,140,40,0.5)'; for (let i = 1; i < 6; i++) ctx.fillRect(px + 10, my - i * 18, 12, 10);
      break;
    }
    case 'laser': {   // 貫通レーザー
      const w = Math.round(6 + Math.sin(animClock * 60) * 2);
      const x0 = px + 16, y0 = py + 16, x1 = x0 + e.dx * e.len * CS, y1 = y0 + e.dy * e.len * CS;
      ctx.fillStyle = '#b040ff'; ctx.fillRect(Math.min(x0, x1) - (e.dy ? w : 0), Math.min(y0, y1) - (e.dx ? w : 0), Math.abs(x1 - x0) + (e.dy ? w * 2 : 0), Math.abs(y1 - y0) + (e.dx ? w * 2 : 0));
      ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.min(x0, x1) - (e.dy ? 2 : 0), Math.min(y0, y1) - (e.dx ? 2 : 0), Math.abs(x1 - x0) + (e.dy ? 4 : 0), Math.abs(y1 - y0) + (e.dx ? 4 : 0));
      break;
    }
    case 'blackhole': {   // ブラックホール
      for (let arm = 0; arm < 4; arm++) for (let i = 0; i < 16; i++) {
        const t = i / 16, a = -animClock * 8 + arm * 1.57 + t * 6, r = (1 - t) * SKILLS.blackhole.radius * CS;
        ctx.fillStyle = i % 3 === 0 ? '#e0a0ff' : i % 3 === 1 ? '#6020a0' : '#100018';
        ctx.fillRect(px + 16 + Math.cos(a) * r - 3, py + 16 + Math.sin(a) * r - 3, 6, 6);
      }
      ctx.fillStyle = '#000'; ctx.fillRect(px + 6, py + 6, 20, 20);
      break;
    }
    case 'vines': case 'vineBind': {   // ツタ
      ctx.fillStyle = '#2a8a20';
      const n = e.kind === 'vines' ? 10 : 4, r = e.kind === 'vines' ? SKILLS.vines.range * CS : 10;
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + animClock; for (let j = 0; j < 4; j++) ctx.fillRect(px + 16 + Math.cos(a + j * 0.3) * r * (j + 1) / 4 - 2, py + 20 + Math.sin(a + j * 0.3) * r * 0.5 * (j + 1) / 4 - 2, 4, 4); }
      ctx.fillStyle = '#80e060'; ctx.fillRect(px + 10, py + 24, 12, 4);
      break;
    }
    case 'devour': {   // 捕食：巨大なあご
      const k = 1 - e.life / 0.9, top = img('biteTop'), gap = Math.round((1 - Math.min(1, k * 2)) * 30);
      ctx.drawImage(top, px - 32, py - 10 - gap, CS * 3, 20);
      ctx.save(); ctx.translate(px - 32, py + 42 + gap); ctx.scale(1, -1); ctx.drawImage(top, 0, 0, CS * 3, 20); ctx.restore();
      break;
    }
    case 'hellgate': {   // ヘルズゲート：闇の超爆発
      const k = 1 - e.life / 1.0, r = 6 + k * CIRCLE.gateRange * CS;
      ctx.fillStyle = 'rgba(20,0,30,0.55)'; ctx.fillRect(px + 16 - r * 0.6, py + 16 - r * 0.6, r * 1.2, r * 1.2);
      for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 24; i++) {
        const a = i / 24 * Math.PI * 2 + animClock * (ring ? -4 : 4), rr = r * (ring ? 0.65 : 1);
        ctx.fillStyle = i % 3 === 0 ? '#ff3060' : i % 3 === 1 ? '#c040ff' : '#000';
        ctx.fillRect(px + 16 + Math.cos(a) * rr - 4, py + 16 + Math.sin(a) * rr - 4, 8, 8);
      }
      break;
    }
    case 'absorb': {   // 合体：仲間が中心へ吸い込まれる
      const k = 1 - e.life / 0.8, sc = 1 - k * 0.75;
      ctx.globalAlpha = 1 - k * 0.6;
      const ex = e.sx + (e.tx - e.sx) * k * k, ey = e.sy + (e.ty - e.sy) * k * k;
      ctx.drawImage(charFrame(e.id, FRAME_IDLE1), ex + CS * (1 - sc) / 2, ey + CS * (1 - sc) / 2, CS * sc, CS * sc);
      ctx.globalAlpha = 1;
      break;
    }
    case 'pillar': {   // 合体：巨大な光の柱
      const k = e.life / 1.6, w = Math.round((0.4 + Math.sin(animClock * 20) * 0.1) * CS * (k > 0.8 ? (1 - k) * 5 : 1));
      ctx.fillStyle = 'rgba(255,240,160,0.55)'; ctx.fillRect(px + 16 - w, py - CS * 7, w * 2, CS * 8);
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(px + 16 - w / 3, py - CS * 7, (w * 2) / 3, CS * 8);
      break;
    }
    case 'slashArc': {   // 疾風二連撃：白い弧
      const k = 1 - e.life / 0.18;
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 7; i++) {
        const a = (e.flip ? 0.6 : -2.4) + (i / 6) * 1.8 * (0.4 + k);
        ctx.fillRect(px + 16 + Math.cos(a) * 18 - 2, py + 16 + Math.sin(a) * 18 - 2, 4, 4);
      }
      break;
    }
    case 'hellfire': {   // ヘルファイア・ブレス：一直線に渦巻く炎
      const cols = ['#ff2008', '#ff6a10', '#ffb020', '#fff060'];
      for (let i = 1; i <= e.len; i++) {
        const cx = (e.x + e.dx * i) * CS + 16, cy = (e.y + e.dy * i) * CS + 16;
        for (let j = 0; j < 8; j++) {
          const a = animClock * 14 + j * 0.8 + i;
          const r = 6 + (j % 3) * 4;
          ctx.fillStyle = cols[(j + i + ((animClock * 20) | 0)) % 4];
          ctx.fillRect(Math.round(cx + Math.cos(a) * r) - 3, Math.round(cy + Math.sin(a) * r) - 3, 6, 6);
        }
      }
      break;
    }
    case 'meteor': {   // ダークメテオ：頭上から落ちてくる闇の魔力球
      const k = 1 - e.life / SKILLS.meteor.delay;
      const my = py - 120 + k * 120;
      ctx.fillStyle = '#200030'; ctx.fillRect(px + 6, my + 4, 20, 20);
      ctx.fillStyle = '#8a30d0'; ctx.fillRect(px + 9, my + 7, 14, 14);
      ctx.fillStyle = '#e0a0ff'; ctx.fillRect(px + 12, my + 9, 5, 5);
      ctx.fillStyle = 'rgba(160,60,255,0.5)'; for (let i = 1; i < 4; i++) ctx.fillRect(px + 13, my - i * 10, 6, 6);
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(px + 4, py + 26, 24 * k, 4);
      break;
    }
    case 'darkboom': {
      const k = 1 - e.life / 0.5;
      ctx.fillStyle = e.c ? (k < 0.5 ? '#fff0a0' : e.c) : k < 0.5 ? '#e0a0ff' : '#6020a0';
      for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; const r = 8 + k * (e.big ? 100 : 40); ctx.fillRect(px + 16 + Math.cos(a) * r - 3, py + 16 + Math.sin(a) * r - 3, 6, 6); }
      break;
    }
    case 'lullaby': {   // 魅惑のララバイ：ピンクと水色の輪
      for (let ring = 0; ring < 3; ring++) {
        const k = ((1 - e.life) + ring * 0.25) % 1;
        const r = k * (e.cheer ? SKILLS.cheer.range : SKILLS.lullaby.range) * CS;
        ctx.globalAlpha = 1 - k; ctx.fillStyle = e.cheer ? (ring % 2 ? '#ffe060' : '#ff9040') : ring % 2 ? '#80e0ff' : '#ff90d0';
        for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; ctx.fillRect(px + 16 + Math.cos(a) * r - 2, py + 16 + Math.sin(a) * r * 0.8 - 2, 4, 4); }
      }
      ctx.globalAlpha = 1;
      put('note', px + 8, py - 18 - (1 - e.life) * 12, 14);
      break;
    }
    case 'vortex': {   // メイルシュトローム：青い大渦
      for (let arm = 0; arm < 3; arm++) for (let i = 0; i < 14; i++) {
        const t = i / 14, a = animClock * 9 + arm * 2.1 + t * 5, r = t * SKILLS.maelstrom.range * CS;
        ctx.fillStyle = i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#60b0ff' : '#2050e0';
        ctx.fillRect(px + 16 + Math.cos(a) * r - 3, py + 16 + Math.sin(a) * r * 0.7 - 3, 6, 6);
      }
      break;
    }
    case 'shieldHit': {
      ctx.fillStyle = '#ffe080';
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ctx.fillRect(px + 16 + Math.cos(a) * 18 - 2, py + 16 + Math.sin(a) * 18 - 2, 4, 4); }
      break;
    }
    case 'landing': {   // 魔王の着地：土煙
      const k = 1 - e.life / 0.7;
      ctx.fillStyle = `rgba(200,170,130,${(0.8 * (1 - k)).toFixed(2)})`;
      for (let i = -3; i <= 3; i++) ctx.fillRect(px + 16 + i * (6 + k * 14) - 4, py + CS - 6 - Math.abs(i) * 2 * (1 - k), 8, 6);
      break;
    }
    case 'breath': {
      ctx.fillStyle = 'rgba(255,120,20,0.45)';
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(dy) <= 2 && (dx + dy + ((animClock * 10) | 0)) % 2 === 0) ctx.fillRect(px + dx * CS + 4, py + dy * CS + 4, CS - 8, CS - 8);
      break;
    }
  }
}

// ----- ライティング：暗がりの上に光源を重ねる（白飛び防止：加算合成をやめて通常合成・中心の濃さ0.22以下・半径0.6倍） -----
const LIGHT_K = 0.35, LIGHT_R = 0.6, LIGHT_MAX_A = 0.22;
const lightA = new Map();
function colorAlpha(c) { let a = lightA.get(c); if (a === undefined) { const m = /rgba\([^)]*,\s*([\d.]+)\)/.exec(c); a = m ? +m[1] : 1; lightA.set(c, a); } return a; }
let vignette = null;
// 縦長の画面用：四隅へ向かって暗くする楕円のグラデーション（r＝1 が上下左右の辺、1.41 が四隅）
function edgeDark(g, r0, r1, col) {
  g.save(); g.translate(cv.lw / 2, cv.lh / 2); g.scale(cv.lw / 2, cv.lh / 2);
  const gr = g.createRadialGradient(0, 0, r0, 0, 0, r1); gr.addColorStop(0, col.replace(/[\d.]+\)$/, '0)')); gr.addColorStop(1, col);
  g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore();
}
function getVignette() {
  if (vignette) return vignette;
  vignette = document.createElement('canvas');
  vignette.width = cv.lw; vignette.height = cv.lh;
  const g = vignette.getContext('2d');
  if (cv.lw < cv.lh) { edgeDark(g, 0.72, 1.45, 'rgba(0,0,8,0.62)'); return vignette; }   // 縦長：画面の形に合わせた楕円（丸だと上下が暗くなりすぎる）
  const mn = Math.min(cv.lw, cv.lh), mx = Math.hypot(cv.lw, cv.lh) / 2;
  const gr = g.createRadialGradient(cv.lw / 2, cv.lh / 2, mn * 0.42, cv.lw / 2, cv.lh / 2, Math.max(mn * 0.6, mx));
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,8,0.62)');
  g.fillStyle = gr; g.fillRect(0, 0, cv.lw, cv.lh);
  return vignette;
}
function light(cx, cy, color, r, alpha = 1) {
  const ca = colorAlpha(color);
  ctx.globalAlpha = Math.max(0, Math.min(alpha * LIGHT_K, LIGHT_MAX_A / Math.max(0.05, ca), 1));
  r = Math.max(8, Math.round(r * LIGHT_R));
  ctx.drawImage(glow(color, r), cx - r, cy - r);
}
const TILE_GLOW_MAX = 50;
function drawLights(x0, y0, x1, y1, vis) {
  ctx.globalCompositeOperation = 'source-over';
  const flick = 0.85 + Math.sin(animClock * 7) * 0.05 + Math.sin(animClock * 13) * 0.04;
  light(ENTRANCE.x * CS + 16, ENTRANCE.y * CS + 20, 'rgba(255,240,200,0.45)', 100);           // 地上から差す光
  TORCHES().forEach((t, i) => {                                                                    // たいまつ：橙色に明滅
    const f = 0.75 + Math.sin(animClock * 9 + i * 2) * 0.12 + Math.sin(animClock * 23 + i) * 0.08 + Math.random() * 0.05;
    light(t.x + 1, t.y - 4, 'rgba(255,140,40,0.75)', Math.round(88 + f * 14), f);
    light(t.x + 1, t.y - 6, 'rgba(255,220,120,0.6)', 26, f);
  });
  const mo = ensureR(G.maou);
  if (mo.placed && !mo.carried) light(mo.rx + 16, mo.ry + 16, 'rgba(200,60,255,0.6)', 96, flick);          // 魔王のオーラ
  // 土の光（養分・魔分）：数が多すぎる時は間引いて描く（養分MAXのステージでも60fpsを保つ）
  let nGlow = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = tile(x, y); if (t.t === 'soil' && (t.nut >= 2 || t.mana >= 2)) nGlow++; }
  const stride = Math.max(1, Math.ceil(nGlow / TILE_GLOW_MAX));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = tile(x, y);
    if (t.t === 'soil') {
      if (stride > 1 && (x + y * 2) % stride) continue;
      if (t.nut >= 2) light(x * CS + 16, y * CS + 16, 'rgba(80,255,120,0.30)', 22 + t.nut * 4, flick);
      if (t.mana >= 2) light(x * CS + 16, y * CS + 16, 'rgba(190,90,255,0.35)', 22 + t.mana * 4, flick);
      if (t.src) light(x * CS + 16, y * CS + 16, 'rgba(80,160,255,0.35)', 26);
    } else if (G.wq[y][x] >= WET_LEVEL || G.fall[y][x]) light(x * CS + 16, y * CS + 20, 'rgba(60,190,200,0.18)', 30);
  }
  for (const k of G.lotus) { const x = k % W, y = (k / W) | 0; if (vis({ x, y }) && lotusStage(k) >= 3) light(x * CS + 16, y * CS + 10, 'rgba(255,120,190,0.45)', lotusStage(k) >= 4 ? 52 : 30, flick); }
  // 埋蔵物（お宝・化石・卵・封印）は掘るまでどこにあるか分からない：光も出さない
  for (const c of G.circles) if (vis(c) && c.charge > 0) light(c.x * CS + 16, c.y * CS + 18, circleRankIdx(c) >= 3 ? 'rgba(255,190,60,0.6)' : 'rgba(180,60,255,0.6)', Math.round(24 + Math.min(c.charge, 300) * 0.25), c.charge >= CIRCLE_GATE ? flick : 0.5 + c.charge / 200);
  for (const k of G.crystals || []) if (vis(k)) light(k.x * CS + 16, k.y * CS + 12, 'rgba(120,220,255,0.75)', 70, flick);   // セーブクリスタルの光
  for (const s of G.springs) if (s.left > 0 && vis(s)) light(s.x * CS + 16, s.y * CS + 16, 'rgba(90,170,255,0.5)', 54, flick);
  for (const mg of G.magmaList || []) if (vis(mg)) light(mg.x * CS + 16, mg.y * CS + 16, 'rgba(255,90,20,0.6)', 70, flick);   // マグマの照り返し
  for (const h of allHeroes()) if (h.camp && vis(h)) light(h.x * CS + 28, h.y * CS + 22, 'rgba(255,150,40,0.6)', 60, flick);   // 焚き火
  for (const h of allHeroes()) if (vis(h) && ensureR(h)) light(h.rx + 16, h.ry + 16, 'rgba(255,200,120,0.35)', 70, flick);   // 勇者のたいまつ
  if (FXS.on) for (const pr of G.projectiles) {
    const t = Math.min(1, pr.t / pr.dur);
    light(pr.x0 + (pr.tx * CS + 16 - pr.x0) * t, pr.y0 + (pr.ty * CS + 16 - pr.y0) * t, pr.kind === 'fire' ? 'rgba(255,140,40,0.8)' : pr.kind === 'arrow' ? 'rgba(255,230,180,0.3)' : 'rgba(120,220,255,0.8)', pr.kind === 'arrow' ? 20 : 48);
  }
  if (FXS.on) for (const e of G.effects) {
    if (e.kind === 'magic') light(e.x * CS + 16, e.y * CS + 16, e.c === 'fire' ? 'rgba(255,120,30,0.5)' : 'rgba(120,200,255,0.5)', 36);
    else if (e.kind === 'breath') light(e.x * CS + 16, e.y * CS + 16, 'rgba(255,120,20,0.6)', 90);
    else if (e.kind === 'shock') light(e.x * CS + 16, e.y * CS + 16, 'rgba(255,230,100,0.5)', e.big ? 110 : 30);
    else if (e.kind === 'hellfire') for (let i = 1; i <= e.len; i++) light((e.x + e.dx * i) * CS + 16, (e.y + e.dy * i) * CS + 16, 'rgba(255,110,20,0.7)', 70);
    else if (e.kind === 'darkboom') light(e.x * CS + 16, e.y * CS + 16, 'rgba(170,60,255,0.7)', 90);
    else if (e.kind === 'meteor') light(e.x * CS + 16, e.y * CS - 40, 'rgba(170,60,255,0.5)', 50);
    else if (e.kind === 'vortex') light(e.x * CS + 16, e.y * CS + 16, 'rgba(60,150,255,0.6)', 90);
    else if (e.kind === 'flare') { for (const c of e.cells) if ((c.x + c.y) % 2 === 0) light(c.x * CS + 16, c.y * CS + 16, 'rgba(255,120,30,0.5)', 50); }
    else if (e.kind === 'bigmeteor') light(e.x * CS + 16, e.y * CS - 60, 'rgba(255,160,60,0.8)', 150);
    else if (e.kind === 'laser') for (let i = 0; i <= e.len; i++) light((e.x + e.dx * i) * CS + 16, (e.y + e.dy * i) * CS + 16, 'rgba(190,80,255,0.6)', 44);
    else if (e.kind === 'blackhole') light(e.x * CS + 16, e.y * CS + 16, 'rgba(150,60,255,0.6)', 110);
    else if (e.kind === 'hellgate') light(e.x * CS + 16, e.y * CS + 16, 'rgba(200,60,255,0.8)', 150);
    else if (e.kind === 'pillar') { light(e.x * CS + 16, e.y * CS - 40, 'rgba(255,240,160,0.8)', 140); light(e.x * CS + 16, e.y * CS + 16, 'rgba(255,255,255,0.7)', 70); }
    else if (e.kind === 'lullaby') light(e.x * CS + 16, e.y * CS + 16, 'rgba(255,140,220,0.45)', 100);
  }
  for (const p of G.motes) light(p.x, p.y, 'rgba(200,110,255,0.6)', 18);
  for (const m of G.monsters) if (m.smart > 0 && vis(m) && ensureR(m)) light(m.rx + 16, m.ry, 'rgba(255,240,120,0.4)', 28);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// =====================================================================
//  背景の地層（深さで変化）＋パララックス
// =====================================================================
const BG_S = 2;                 // 背景は2px単位のドット
const BG_T = 128;               // 繰り返し模様1枚の大きさ（背景ドット）
const PARALLAX = 0.35;          // 背景は前景の65%の速さで動く
// 層ごとに、上下左右がつながる模様を作る（浅層：赤土と木の根／中層：青い岩盤と化石／深層：赤黒いマグマ層）
const LAYER_BG = [
  { base: [118, 62, 36], kind: 'roots' },
  { base: [50, 66, 96], kind: 'fossil' },
  { base: [74, 20, 16], kind: 'magma' },
];
let bgTiles = null;
function seeded(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function buildLayerTile(L, rand) {
  const T = BG_T, c = document.createElement('canvas');
  c.width = T; c.height = T;
  const g = c.getContext('2d');
  const im = g.createImageData(T, T), d = im.data;
  const bands = []; for (let i = 0; i < T / 4; i++) bands.push(0.9 + rand() * 0.18);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = bands[(y / 4) | 0] * (0.92 + rand() * 0.14) * 0.92, i = (y * T + x) * 4;
    d[i] = L.base[0] * k; d[i + 1] = L.base[1] * k; d[i + 2] = L.base[2] * k; d[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const dot = (x, y, col) => { g.fillStyle = col; g.fillRect(((x % T) + T) % T, ((y % T) + T) % T, 1, 1); };   // 端をまたぐ時は反対側へ
  if (L.kind === 'roots') {
    for (let i = 0; i < 18; i++) {
      let x = rand() * T | 0, y = rand() * T | 0; const len = 10 + rand() * 24 | 0;
      for (let j = 0; j < len; j++) { dot(x, y, j % 3 ? '#2a1608' : '#5a3418'); y++; if (rand() < 0.35) x += rand() < 0.5 ? -1 : 1; if (rand() < 0.07) { dot(x + 1, y, '#3a2010'); dot(x + 2, y, '#3a2010'); } }
    }
  } else if (L.kind === 'fossil') {
    const AMMO = ['.###.', '#...#', '#.#.#', '#..##', '.##..'];
    for (let i = 0; i < 9; i++) {
      const x = rand() * T | 0, y = rand() * T | 0, col = rand() < 0.5 ? '#a8b4c8' : '#8894a8';
      if (rand() < 0.55) AMMO.forEach((r, ry) => [...r].forEach((ch, rx) => { if (ch === '#') dot(x + rx, y + ry, col); }));
      else { const l = 5 + (rand() * 5 | 0); for (let k = 0; k < l; k++) dot(x + k, y, col); for (const e of [0, l - 1]) { dot(x + e, y - 1, col); dot(x + e, y + 1, col); } }
    }
  } else {
    for (let i = 0; i < 12; i++) {
      let x = rand() * T | 0, y = rand() * T | 0; const len = 12 + rand() * 26 | 0;
      for (let j = 0; j < len; j++) { dot(x, y, rand() < 0.3 ? '#ff9a3a' : '#c8400e'); x++; if (rand() < 0.4) y += rand() < 0.5 ? -1 : 1; }
    }
  }
  // 2×2に並べた画像にしておくと、どこから切り出しても端で途切れない
  const c2 = document.createElement('canvas'); c2.width = T * 2; c2.height = T * 2;
  const g2 = c2.getContext('2d');
  for (let i = 0; i < 4; i++) g2.drawImage(c, (i % 2) * T, (i >> 1) * T);
  return c2;
}
function getBgTiles() {
  if (!bgTiles) { const rand = seeded(20261115); bgTiles = LAYER_BG.map(L => buildLayerTile(L, rand)); }
  return bgTiles;
}
// マスの本当の深さで層を選び、境目（数行）は2つの層を重ねて滑らかに変える
function layerMix(row) {
  if (row <= 13) return [[0, 1]];
  if (row < 18) { const t = (row - 13) / 5; return [[0, 1], [1, t]]; }
  if (row <= 33) return [[1, 1]];
  if (row < 38) { const t = (row - 33) / 5; return [[1, 1], [2, t]]; }
  return [[2, 1]];
}
const mod = (a, n) => ((a % n) + n) % n;
// 通路のマス（または角の欠け）に、パララックスでずらした奥の地層を描く
// 地層の模様は「繰り返しパターン」にして、1回の fillRect で広い範囲を塗る（マスごとの drawImage をやめて軽量化）
let bgPats = null;
function bgPatterns() {
  if (!bgPats) { const tiles = getBgTiles(); bgPats = tiles.map(t => ctx.createPattern(t, 'repeat')); }
  return bgPats;
}
function syncBgPatterns() {   // 毎フレーム1回：パララックスのずれをパターンの変換行列に反映
  if (typeof DOMMatrix === 'undefined') return;
  const m = new DOMMatrix([BG_S, 0, 0, BG_S, cam.x * PARALLAX, cam.y * PARALLAX]);
  for (const p of bgPatterns()) if (p && p.setTransform) p.setTransform(m);
}
function bgRect(px, py, w, h) {
  const pats = bgPatterns();
  const row = (py + h / 2) / CS;
  for (const [li, a] of layerMix(row)) {
    ctx.globalAlpha = a;
    ctx.fillStyle = pats[li]; ctx.fillRect(px, py, w, h);
  }
  ctx.globalAlpha = 1;
  // 同じ層の中でも、深いほど少し暗く
  const dk = clamp((row % 20) / 20 * 0.18, 0, 0.18);
  if (dk > 0.01) { ctx.fillStyle = `rgba(0,0,0,${dk.toFixed(2)})`; ctx.fillRect(px, py, w, h); }
}

// =====================================================================
//  生きているダンジョン：たいまつ・水滴と波紋・漂う塵
// =====================================================================
const env = { drops: [], ripples: [], dust: [], dropT: 0 };
const TORCHES = () => [
  { x: (ENTRANCE.x - 1) * CS + 18, y: ENTRANCE.y * CS + 10 }, { x: (ENTRANCE.x + 1) * CS + 10, y: ENTRANCE.y * CS + 10 },
  ...(G.maou.placed ? [{ x: (maouHome().x - 1) * CS + 14, y: maouHome().y * CS + 4 }, { x: (maouHome().x + 1) * CS + 14, y: maouHome().y * CS + 4 }] : []),
];
function drawTorch(t, i) {
  const x = Math.round(t.x), y = Math.round(t.y);
  ctx.fillStyle = '#2a1608'; ctx.fillRect(x - 2, y + 4, 6, 14);     // 柄
  ctx.fillStyle = '#6a4020'; ctx.fillRect(x, y + 4, 2, 14);
  ctx.fillStyle = '#505058'; ctx.fillRect(x - 4, y + 12, 10, 2);    // 金具
  const f = ((animClock * 11 + i * 1.7) | 0) % 3;
  const sway = [0, 2, -2][f];
  ctx.fillStyle = '#c02810'; ctx.fillRect(x - 4, y - 2, 10, 6);     // 炎（3コマで揺らめく）
  ctx.fillStyle = '#ff7a1a'; ctx.fillRect(x - 2 + sway / 2, y - 8 + f, 6, 10 - f);
  ctx.fillStyle = '#ffd040'; ctx.fillRect(x + sway / 2, y - 12 + f * 2, 2, 12 - f * 2);
  ctx.fillStyle = '#fff6c0'; ctx.fillRect(x + sway, y - 4, 2, 4);
}
function inView(px, py, pad = 40) {
  return px > cam.x - pad && px < cam.x + viewW() + pad && py > cam.y - pad && py < cam.y + viewH() + pad;
}
function waterTopPx(cx, cy) {
  const q = G.wq[cy]?.[cx] || 0;
  if (q < WET_LEVEL) return null;
  const full = cy > 0 && G.wq[cy - 1][cx] >= WET_LEVEL;
  return cy * CS + CS - (full ? CS : Math.max(4, Math.min(1, q / WATER_CAP) * CS));
}
function updateEnv(dt) {
  if (!G) return;
  // 水滴：画面内の「天井が土の通路」からたまに落ちる
  env.dropT -= dt;
  if (env.dropT <= 0) {
    env.dropT = 0.15 + Math.random() * 0.35;
    const x0 = Math.floor(cam.x / CS), y0 = Math.floor(cam.y / CS);
    for (let k = 0; k < 12; k++) {
      const x = x0 + rnd(Math.ceil(viewW() / CS)), y = y0 + rnd(Math.ceil(viewH() / CS));
      if (isPath(x, y) && inB(x, y - 1) && tile(x, y - 1).t === 'soil') {
        env.drops.push({ x: x * CS + 6 + rnd(20), y: y * CS + 1, vy: 0, hang: 0.5 + Math.random() * 0.6 }); break;
      }
    }
  }
  for (const d of env.drops) {
    if (d.hang > 0) { d.hang -= dt; continue; }               // 天井で膨らんでから落ちる
    d.vy += 900 * dt; const ny = d.y + d.vy * dt;
    const cx = Math.floor(d.x / CS), cy = Math.floor(ny / CS);
    const top = waterTopPx(cx, cy);
    if (top !== null && ny >= top) { env.ripples.push({ x: d.x, y: top, t: 0, water: true }); d.done = true; continue; }
    if (!inB(cx, cy) || tile(cx, cy).t !== 'path') {
      const fy = cy * CS;
      env.ripples.push({ x: d.x, y: fy, t: 0, water: false });
      for (let i = 0; i < 3; i++) addParticle({ x: d.x, y: fy - 2, vx: (Math.random() - 0.5) * 80, vy: -60 - Math.random() * 60, life: 0.35, max: 0.35, size: 2, color: '#a0d0ff' });
      d.done = true; continue;
    }
    d.y = ny;
  }
  env.drops = env.drops.filter(d => !d.done && d.y < H * CS);
  for (const r of env.ripples) r.t += dt;
  env.ripples = env.ripples.filter(r => r.t < 0.7);
  // 塵と胞子：画面内に常に約60粒をふわふわ漂わせる
  while (env.dust.length < 60) env.dust.push(newDust(true));
  for (const p of env.dust) {
    p.x += (p.vx + Math.sin(animClock * 0.8 + p.ph) * 5) * dt;
    p.y += (p.vy + Math.cos(animClock * 0.6 + p.ph) * 3) * dt;
    if (!inView(p.x, p.y, 60)) Object.assign(p, newDust(false));
  }
}
function newDust(anywhere) {
  const x = cam.x + Math.random() * viewW(), y = cam.y + Math.random() * viewH();
  const cols = ['#fff4c0', '#e8e0ff', '#b8ffb0', '#ffffff'];
  return { x, y, vx: (Math.random() - 0.5) * 8, vy: -2 - Math.random() * 6, ph: Math.random() * 7, a: 0.25 + Math.random() * 0.35,
           c: cols[rnd(cols.length)], s: Math.random() < 0.2 ? 3 : 2 };
}
function drawEnvBack() {
  if (ECO.on) return;                                  // 省エネ：背景の装飾アニメーションは描かない
  for (const d of env.drops) {
    ctx.fillStyle = '#a8d8ff';
    if (d.hang > 0) { const g = d.hang < 0.3 ? 4 : 2; ctx.fillRect(Math.round(d.x), Math.round(d.y), 2, g); }
    else { ctx.fillRect(Math.round(d.x), Math.round(d.y), 2, 4); ctx.fillStyle = 'rgba(200,235,255,0.5)'; ctx.fillRect(Math.round(d.x), Math.round(d.y) - 4, 2, 4); }
  }
  for (const r of env.ripples) {
    const k = r.t / 0.7, rad = 3 + k * (r.water ? 16 : 9);
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = r.water ? '#e0f4ff' : '#a0c8e8';
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      ctx.fillRect(Math.round(r.x + Math.cos(a) * rad), Math.round(r.y + Math.sin(a) * rad * 0.3) - 1, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}
function drawDust() {
  if (ECO.on) return;                                  // 省エネ：土煙・漂う粒は描かない
  for (const p of env.dust) {
    const cx = Math.floor(p.x / CS), cy = Math.floor(p.y / CS);
    if (!inB(cx, cy) || tile(cx, cy).t !== 'path') continue;   // 壁の中には描かない
    ctx.globalAlpha = p.a * (0.7 + 0.3 * Math.sin(animClock * 2 + p.ph));
    ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
  }
  ctx.globalAlpha = 1;
}

// =====================================================================
//  CRT・液晶風ポストエフェクト（ON/OFF）
// =====================================================================
let crtOn = loadJSON('dungeonEcoCRT_v1', true);
let crtLayer = null;
function getCrtLayer() {
  if (crtLayer) return crtLayer;
  crtLayer = document.createElement('canvas');
  crtLayer.width = cv.lw; crtLayer.height = cv.lh;
  const g = crtLayer.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.13)';
  for (let y = 0; y < cv.lh; y += 2) g.fillRect(0, y, cv.lw, 1);          // 極薄の走査線
  g.fillStyle = 'rgba(255,255,255,0.025)';
  for (let x = 0; x < cv.lw; x += 3) g.fillRect(x, 0, 1, cv.lh);          // 液晶のごく薄い縦のマス目
  if (cv.lw < cv.lh * 1.15) { edgeDark(g, 0.95, 1.5, 'rgba(0,0,0,0.45)'); return crtLayer; }   // 縦長では半径が逆転して、画面の真ん中まで45%暗くなっていた
  const gr = g.createRadialGradient(cv.lw / 2, cv.lh / 2, cv.lh * 0.55, cv.lw / 2, cv.lh / 2, cv.lw * 0.6);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.45)');   // 四隅を少し暗く
  g.fillStyle = gr; g.fillRect(0, 0, cv.lw, cv.lh);
  return crtLayer;
}
const crtFlick = { base: null, list: [] };
function drawCrt() {
  if (!crtOn) return;
  const base = getCrtLayer();
  if (crtFlick.base !== base) {                        // わずかなちらつき：白さを変えた3枚を先に焼き込んでおき、毎フレーム切り替える（全画面の塗りが1回減る）
    crtFlick.base = base; crtFlick.list = [0.014, 0.018, 0.022].map((a, i) => { const c = crtFlick.list[i] || document.createElement('canvas'); c.width = base.width; c.height = base.height; const g = c.getContext('2d'); g.drawImage(base, 0, 0); g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(0, 0, c.width, c.height); return c; });
  }
  ctx.drawImage(crtFlick.list[(Math.random() * 3) | 0], 0, 0);
}
function setCrt(on) {
  crtOn = on; saveJSON('dungeonEcoCRT_v1', on);
  const b = document.getElementById('crtBtn');
  if (b) { b.textContent = on ? '📺ON' : '📺OFF'; b.classList.toggle('off', !on); }
  document.getElementById('wrap').classList.toggle('crt', on);
}

// ----- 発熱対策：画面の明るさ（標準115%）は、CSSの全画面フィルタではなく、描き終えたキャンバスに1回だけかける -----
//  明るく：暗い灰色を「覆い焼き（color-dodge）」で1回塗る＝色×明るさ／暗く：黒を薄く重ねる
let BRIGHT_V = 1.15;
function brightPass(g, cvs) {
  const b = BRIGHT_V; if (!g || !cvs || Math.abs(b - 1) < 0.01) return;
  g.save(); if (g.resetTransform) g.resetTransform(); else g.setTransform(1, 0, 0, 1, 0, 0);
  if (b > 1) { const k = Math.round(255 * (1 - 1 / b)); g.globalCompositeOperation = 'color-dodge'; g.fillStyle = `rgb(${k},${k},${k})`; g.fillRect(0, 0, cvs.width, cvs.height); }   // 覆い焼き：色÷(1−k)＝色×明るさ（自分自身を写さないので軽い）
  else { g.globalCompositeOperation = 'source-over'; g.globalAlpha = Math.min(1, 1 - b); g.fillStyle = '#000'; g.fillRect(0, 0, cvs.width, cvs.height); }
  g.restore();
}
function draw(dt) {
  if (!G) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.lw, cv.lh); return; }
  const lift = BK.on && BRIGHT_V > 1.01 && BRIGHT_V <= 2;
  if (lift) {                                          // 明るさ補正：裏の板に描いて、画面へ「貼る」＋「同じ絵を少し足す」。全画面の覆い焼きと同じ結果で、ずっと軽い
    if (!BK.wk) { BK.wk = document.createElement('canvas'); BK.wg = scaledCtx(BK.wk.getContext('2d', { alpha: false })); }
    if (BK.wk.width !== cv.width || BK.wk.height !== cv.height) { BK.wk.width = cv.width; BK.wk.height = cv.height; }
    ctx = mainCtx = BK.wg;
  }
  try { drawWorld(dt); drawHud(dt); }
  finally { if (lift) ctx = mainCtx = screenCtx; }
  if (lift) {
    const g = screenCtx; g.save(); g.resetTransform(); g.globalAlpha = 1; g.imageSmoothingEnabled = false; g.globalCompositeOperation = 'copy'; g.drawImage(BK.wk, 0, 0, cv.width, cv.height, 0, 0, cv.lw, cv.lh);
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 / (1 - Math.round(255 * (1 - 1 / BRIGHT_V)) / 255) - 1; g.drawImage(BK.wk, 0, 0, cv.width, cv.height, 0, 0, cv.lw, cv.lh); g.restore();
  }
  if (pip.on && !(ECO.on && pip.snap) && (!pip.snap || (pip.sk = !pip.sk))) { renderPip(); pip.snap = true; }   // ワイプ画面（省エネ時はイベント発生瞬間の1コマだけ描いて静止画に）
  if (!lift) brightPass(ctx, cv);
}
// ----- 発熱対策：止まっている土・岩のマスは8×8マスずつ作り置きし、中身が変わったまとまりだけ描き直す -----
//  ・時間で動くマス（水気・水脈・魔石・結晶・魔分の紋章・ドラゴン岩・ひび割れ）と通路は、これまで通り毎フレーム描く
//  ・作り置きは描く倍率（1倍／2倍）ごとに分けて持つ（ワイプ画面と本画面で取り合わない）
const TC = { on: true, N: 8, maps: new Map(), tmp: null, redraws: 0, max: 40, tick: 0, budget: 3 };
function tcSig(t) {                                  // 0＝作り置きしない
  if (t.t === 'rock') return t.dragon ? 0 : 1;
  if (t.t === 'crack') return t.crackSeen ? 0 : 2;
  if (t.t !== 'soil') return 0;
  if (t.src || t.wet || t.core !== undefined || t.cond > 0 || t.np > 300 || t.mp > 300 || manaKindOf(t)) return 0;
  return 3 + (isDryTile(t) ? 4 : 0) + lvOfPts(t.np) * 8 + lvOfPts(t.mp) * 256;
}
function tcChunk(cx, cy, sc) {
  const N = TC.N; let M = TC.maps.get(sc); if (!M) { M = new Map(); TC.maps.set(sc, M); }
  const key = cx + cy * 64; let c = M.get(key);
  if (!c) {
    const cap = sc >= 2 ? 24 : TC.max;   // 2倍の作り置きは1枚1MBなので24枚まで（iPadのキャンバスのメモリを使いすぎない）
    if (M.size >= cap) { let ok = null, ot = Infinity; for (const [k, v] of M) if (v.used < ot) { ot = v.used; ok = k; } if (ok !== null) { const o = M.get(ok); if (o && o.cv) { o.cv.width = o.cv.height = 0; } M.delete(ok); } }   // 一番長く使っていないものを、メモリを空けてから捨てる
    c = { cv: document.createElement('canvas'), sig: new Int32Array(N * N).fill(-1), used: 0, mapId: null }; c.cv.width = c.cv.height = N * CS * sc; c.g = c.cv.getContext('2d'); M.set(key, c);
  }
  c.used = ++TC.tick;
  const sig = TC.tmp || (TC.tmp = new Int32Array(N * N));
  let dirty = c.mapId !== G.map;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = cx * N + i, y = cy * N + j, v = x < W && y < H ? tcSig(G.map[y][x]) : 0; sig[j * N + i] = v; if (v !== c.sig[j * N + i]) dirty = true; }
  if (dirty && TC.budget <= 0) return null;   // このフレームの作り直しの上限に達した → このまとまりは今回だけ1マスずつ描く（カクつき防止）
  if (dirty) {
    TC.budget--;
    const g = c.g, saved = ctx;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.cv.width, c.cv.height);
    g.setTransform(sc, 0, 0, sc, -cx * N * CS * sc, -cy * N * CS * sc); g.imageSmoothingEnabled = false;
    try { ctx = g; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (sig[j * N + i] > 0) drawTile(cx * N + i, cy * N + j); }
    finally { ctx = saved; }
    c.sig.set(sig); c.mapId = G.map; TC.redraws++;
  }
  return c;
}
// 作り置きを貼ってから、作り置きに入らないマスだけを描く。使えない時は false（従来どおり全部描く）
function tcDraw(x0, y0, x1, y1) {
  if (!TC.on || !DIO.on || typeof document === 'undefined' || !document.createElement) return false;
  const N = TC.N, sc = Math.min(2, Math.max(1, Math.ceil(cam.zoom * (typeof RS !== 'undefined' && RS.s ? RS.s : 1) - 0.05)));
  const cx0 = Math.floor(x0 / N), cy0 = Math.floor(y0 / N), cx1 = Math.floor(x1 / N), cy1 = Math.floor(y1 / N);
  TC.budget = 1;                                       // 1フレームに作り直すまとまりは1つまで（拡大・縮小の切り替わりで引っかからないように）
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const c = tcChunk(cx, cy, sc);
    const ya = Math.max(y0, cy * N), yb = Math.min(y1, cy * N + N - 1), xa = Math.max(x0, cx * N), xb = Math.min(x1, cx * N + N - 1);
    if (!c) { for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) drawTile(x, y); continue; }
    ctx.drawImage(c.cv, cx * N * CS, cy * N * CS, N * CS, N * CS);
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) if (c.sig[(y - cy * N) * N + (x - cx * N)] <= 0) drawTile(x, y);
  }
  return true;
}
// キャラの位置：拡大している時は、ゲームの1ドットより細かい「画面の1ドット」単位で置く（ゆっくり歩く時のカクつきを減らす）
let SNZ = 1;
const snapPx = v => Math.round(v * SNZ) / SNZ;
// =====================================================================
//  電池・発熱対策（2026-12-30）：見た目となめらかさはそのままで、描く量を減らす
//   ① groundDraw：土・岩・床・縁・汚れを1マスずつ作り置きし、変わったマスと新しく見えたマスだけ描く（カメラが動いても使い回す）
//      時間で動くマス（水気・魔石・水脈・粘液など）は1秒15回だけ描き直す
//   ② worldBack：カメラが止まっている間、背面の全部を1秒30回だけ作り、間のフレームは貼るだけ。キャラクター・弾・弾幕は毎フレーム描く
// =====================================================================
let mainCtx = ctx;                                     // 本画面の描き先（明るさ補正がある時は裏の板）
const screenCtx = ctx;
const BK = { on: true, fr: 0, key: '', valid: false, cv: null, g: null, main: null, pip: null, inS2: false, budget: 120, soft: 60, ANIM: 0.06,
  pick() { return !BK.on ? null : ctx === mainCtx || ctx === BK.g || ctx === BK.zg ? (BK.main = BK.main || groundNew()) : pip.ctx && ctx === pip.ctx ? (BK.pip = BK.pip || groundNew()) : null; } };
function jaCtx(g) { try { g.canvas.lang = 'ja'; if ('lang' in g) g.lang = 'ja'; } catch (e) {} return g; }   // 画面に付けていない板にも日本語の書体を使わせる
function scaledCtx(g) {                                 // 本画面と同じ座標（RS.s倍）で描ける裏の板
  jaCtx(g);
  const st = g.setTransform.bind(g); g.setTransform = function (a, b, c, d, e, f) { if (typeof a === 'object') return st(a); const s = RS.s; return st(a * s, b * s, c * s, d * s, e * s, f * s); }; g.resetTransform = function () { return g.setTransform(1, 0, 0, 1, 0, 0); }; return g;
}
function groundNew() { return { cv: document.createElement('canvas'), g: null, key: '', nx: 0, ny: 0, id: null, sig: null, at: null }; }
let wetBase = null;                                    // 深い場所のもともとの湿り（場所だけで決まるので1回だけ計算）
function wetBit(x, y) {
  if (!wetBase || wetBase.length !== W * H) { wetBase = new Uint8Array(W * H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) wetBase[j * W + i] = (j / H) > 0.55 && hsh(i, j, 61) < 0.3 ? 1 : 0; }
  if (wetBase[y * W + x]) return 1; const q = G.wq; if (!q) return 0;
  return q[y][x] > 0 || (x + 1 < W && q[y][x + 1] > 0) || (x > 0 && q[y][x - 1] > 0) || (y + 1 < H && q[y + 1][x] > 0) || (y > 0 && q[y - 1][x] > 0) ? 1 : 0;
}
let gkAnim = false;                                    // groundSig が「時間で動くマス」と判断したか
const gkOpen = (x, y) => x >= 0 && y >= 0 && x < W && y < H && G.map[y][x].t === 'path' ? 1 : 0;
const gkFloorN = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return 0; const t = G.map[y][x], k = t.t; return k === 'path' || k === 'magma' ? 0 : k === 'crack' ? (t.crackSeen ? 2 : 3) : k === 'soil' ? (t.src ? 4 : 1) : 2; };
function groundSig(x, y) {
  const t = G.map[y][x], wet = wetBit(x, y); gkAnim = false;
  if (t.t === 'path') {                                // 床：まわりの壁の影・汚れ
    if (t.trap === 'swamp' || G.slime[y][x] > 0 || (wet && hsh(x, y, 79) < 0.5)) gkAnim = true;
    return 1 + wet * 2 + gkFloorN(x, y - 1) * 4 + (gkFloorN(x - 1, y) ? 32 : 0) + (gkFloorN(x + 1, y) ? 64 : 0) + (gkFloorN(x, y + 1) ? 128 : 0) + (gkFloorN(x - 1, y - 1) ? 256 : 0) + (y + 1 < H && G.map[y + 1][x].src ? 512 : 0) + (t.trap ? 1024 : 0);
  }
  const c = tcSig(t); if (!c) gkAnim = true;
  return (2 + wet * 4 + gkOpen(x, y - 1) * 8 + gkOpen(x, y + 1) * 16 + gkOpen(x - 1, y) * 32 + gkOpen(x + 1, y) * 64 + (y + 1 < H && G.map[y + 1][x].src ? 128 : 0)) + c * 256 + (c ? 0 : (t.t.charCodeAt(0) & 15) * 65536 * 16);
}
// 縮小表示（100%未満）のマスは、2〜4倍の大きさで描いてからきれいに縮める。そのまま小さく描くと、細い線や点が抜けてザラザラし、動かすとちらつく
let gBig = null;
function groundBig(cs) {
  const k = cs >= CS * 0.5 ? 2 : 4; if (!gBig) { gBig = { cv: document.createElement('canvas') }; gBig.cv.width = gBig.cv.height = 128; gBig.g = jaCtx(gBig.cv.getContext('2d')); }
  gBig.k = k; return cs * k <= 128 ? gBig : null;
}
function groundCell(C, x, y, k, cs, a) {               // 1マスを作り直す（土・床 → 縁 → 汚れ の順。隣からはみ出す水脈の結晶も重ねる）
  const big = a < 0.999 ? groundBig(cs) : null, g = big ? big.g : C.g, t = G.map[y][x], up = y + 1 < H && G.map[y + 1][x].src, clip = !big && (up || t.src || t.bury === 'sealed');
  let sx = (x % C.nx) * cs, sy = (y % C.ny) * cs; const dx = sx, dy = sy, cs0 = cs; if (big) { sx = sy = 0; cs *= big.k; a *= big.k; ctx = g; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  if (clip) { g.save(); g.beginPath(); g.rect(sx, sy, cs, cs); g.clip(); }
  g.fillStyle = '#000'; g.fillRect(sx, sy, cs, cs);
  g.setTransform(a, 0, 0, a, sx - x * cs, sy - y * cs); g.imageSmoothingEnabled = false;
  drawTile(x, y); if (up) drawTile(x, y + 1);
  if (t.t !== 'path') drawEdges(x, y, t.t === 'soil' ? 'soil' : 'rock');
  if (y >= 1 && C.dark) grimeCell(x, y);
  if (clip) g.restore();
  if (big) { ctx = C.g; C.g.setTransform(1, 0, 0, 1, 0, 0); C.g.globalAlpha = 1; C.g.globalCompositeOperation = 'source-over'; C.g.imageSmoothingEnabled = true; C.g.imageSmoothingQuality = 'high'; C.g.drawImage(big.cv, 0, 0, cs, cs, dx, dy, cs0, cs0); }
}
function groundDirect(x, y, dark) {                     // 作り置きを通さずに1マスを画面へ直接描く
  const t = G.map[y][x], up = y + 1 < H && G.map[y + 1][x].src, clip = up || t.src || t.bury === 'sealed';
  if (clip) { ctx.save(); ctx.beginPath(); ctx.rect(x * CS, y * CS, CS, CS); ctx.clip(); }
  ctx.fillStyle = '#000'; ctx.fillRect(x * CS, y * CS, CS, CS);
  drawTile(x, y); if (up) drawTile(x, y + 1);
  if (t.t !== 'path') drawEdges(x, y, t.t === 'soil' ? 'soil' : 'rock');
  if (y >= 1 && dark) grimeCell(x, y);
  if (clip) ctx.restore();
}
function groundDraw(C) {
  if (!C || !DIO.on || !ctx.getTransform) return false;
  const T = ctx.getTransform(), cs = CS * T.a, tx = T.e, ty = T.f;
  if (Math.abs(cs - Math.round(cs)) > 1e-6 || Math.abs(tx - Math.round(tx)) > 1e-3 || Math.abs(ty - Math.round(ty)) > 1e-3) return false;   // 1マスが画面の整数ドットでない時（拡大の途中）は使わない
  const vw = ctx === BK.zg ? BK.zw : ctx.canvas.width, vh = ctx === BK.zg ? BK.zh : ctx.canvas.height, c = Math.round(cs), ox = -Math.round(tx), oy = -Math.round(ty);
  const ax = Math.max(0, Math.floor(ox / c)), ay = Math.max(0, Math.floor(oy / c)), bx = Math.min(W - 1, Math.floor((ox + vw - 1) / c)), by = Math.min(H - 1, Math.floor((oy + vh - 1) / c));
  if (bx < ax || by < ay) return true;
  const dark = darkActive(), zk = ctx === pip.ctx ? 1 : 1.47, need = [Math.min(W, Math.ceil(vw / c) + 1), Math.min(H, Math.ceil(vh / c) + 1)], key = c + ',' + dark;
  if (C.key && C.dark === dark && (C.c !== c || C.nx < need[0] || C.ny < need[1])) {           // 1マスの大きさが変わった：前の大きさの板を下敷きに残す（作り直しを数コマに分けられる＝引っかからない）
    if (C.full || !C.prev) { const P = C.prev || groundNew(); for (const k of ['cv', 'g', 'key', 'nx', 'ny', 'id', 'sig', 'at', 'c', 'dark']) { const t = C[k]; C[k] = P[k]; P[k] = t; } C.prev = P; }   // まだ作りかけの板は下敷きにせず、最後にそろっていた板を使い続ける
    C.key = ''; C.full = false;
  } else if (C.key !== key) C.prev = null;
  if (C.key !== key || C.nx < need[0] || C.ny < need[1]) {   // 1マスの大きさが同じで、板が足りていれば使い回す（拡大の途中と止まった後で作り直さない）
    const nx = Math.min(W, Math.max(need[0], Math.ceil(cv.width * zk / c) + 1)), ny = Math.min(H, Math.max(need[1], Math.ceil(cv.height * zk / c) + 1));   // 縮小の途中は、見える範囲が広がる分を先に取っておく
    const cw = Math.max(C.cv.width, nx * c), ch = Math.max(C.cv.height, ny * c);
    if (!C.g || C.cv.width !== cw || C.cv.height !== ch) { C.cv.width = cw; C.cv.height = ch; C.g = C.g || C.cv.getContext('2d'); }
    C.key = key; C.c = c; C.nx = nx; C.ny = ny; C.dark = dark; C.id = new Int32Array(nx * ny).fill(-1); C.sig = new Int32Array(nx * ny); C.at = new Float64Array(nx * ny); if (dark) grimeBuild();
  }
  const nx = C.nx, ny = C.ny, now = animClock, saved = ctx, rest = [], soft = [], P = C.prev, zo = ctx === BK.zg, bud = zo ? 40 : BK.budget, sb = zo ? 30 : BK.soft; let n = 0, ns = 0;
  try {
    ctx = C.g;
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
      const i = (y % ny) * nx + x % nx, id = y * W + x, sg = groundSig(x, y), an = gkAnim, miss = C.id[i] !== id || C.sig[i] !== sg;
      if (!miss && !(an && (now - C.at[i] >= BK.ANIM || now < C.at[i]))) continue;
      if (miss && P) { const j = (y % P.ny) * P.nx + x % P.nx; if (P.id[j] === id && P.sig[j] === sg) { soft.push(x, y, i, sg, an); continue; } }   // 前の板にある分は急がない
      if (miss && n >= bud) { rest.push(x, y); continue; }
      groundCell(C, x, y, i, c, T.a); n++; C.id[i] = id; C.sig[i] = sg; C.at[i] = miss ? now - ((x * 7 + y * 13) % 5) * 0.012 : now;   // 動くマスの描き直しは、マスごとに時間をずらして1フレームに集めない
    }
    for (; ns < soft.length && n < sb; ns += 5) { const x = soft[ns], y = soft[ns + 1], i = soft[ns + 2]; groundCell(C, x, y, i, c, T.a); n++; C.id[i] = y * W + x; C.sig[i] = soft[ns + 3]; C.at[i] = now - ((x * 7 + y * 13) % 5) * 0.012; }
  } finally { ctx = saved; }
  BK.cells = n; C.full = !rest.length && ns >= soft.length;
  for (let y = ay; y <= by;) {                          // 端で折り返して使い回す板なので、最大4つに分けて貼る
    const ye = Math.min(by, y + ny - 1 - y % ny);
    for (let x = ax; x <= bx;) { const xe = Math.min(bx, x + nx - 1 - x % nx), w = xe - x + 1, h = ye - y + 1; ctx.drawImage(C.cv, (x % nx) * c, (y % ny) * c, w * c, h * c, x * CS, y * CS, w * CS, h * CS); x = xe + 1; }
    y = ye + 1;
  }
  if (ns < soft.length) {                               // まだ差し替えていないマスは、前の大きさの絵を伸び縮みさせて見せる
    const pc = P.c; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
    for (let q = ns; q < soft.length; q += 5) { const x = soft[q], y = soft[q + 1]; ctx.drawImage(P.cv, (x % P.nx) * pc, (y % P.ny) * pc, pc, pc, x * CS, y * CS, CS, CS); }
    ctx.imageSmoothingEnabled = false;
  }
  if (rest.length) { ctx.imageSmoothingEnabled = false; for (let i = 0; i < rest.length; i += 2) groundDirect(rest[i], rest[i + 1], dark); }   // 一度に作り切れない分（倍率を変えた直後など）は、今回だけ直接描いて埋める
  return true;
}
function backSurfBusy() { return surfaceVisible() && ((G.walkers && G.walkers.length > 0) || G.parties.some(p => p.members.some(h => h.surf && h.surf.ph !== 'gate' && h.surf.ph !== 'gone'))); }   // 地上を勇者が歩いている間は毎フレーム
const fracCell = z => { const c = CS * z * RS.s; return Math.abs(c - Math.round(c)) > 1e-6; };   // 拡大の途中：1マスが画面の整数ドットにならない
// 拡大・縮小の途中：背面を「整数ドットの大きさ」で別の板に描いてから、まとめて伸び縮みさせる。1マスずつ半端な位置に貼ると、継ぎ目の線やドットのちらつきが出るため
function zoomBack(x0, y0, x1, y1, vis, z, ox, oy) {
  const s = RS.s, cs = CS * z * s; let c = BK.zc || 0;
  if (!(c / cs >= 0.94 && c / cs <= 1.45)) c = BK.zc = Math.max(8, Math.ceil(cs * 0.98 / 8) * 8);
  const z0 = c / (CS * s), k = z / z0, wx = Math.floor(ox / k * s), wy = Math.floor(oy / k * s), bw = Math.ceil(RV.w / k * s) + 2, bh = Math.ceil(RV.h / k * s) + 2;
  if (!BK.zcv) { BK.zcv = document.createElement('canvas'); BK.zcv.width = BK.zcv.height = 8; BK.zg = scaledCtx(BK.zcv.getContext('2d', { alpha: false })); }
  if (BK.zcv.width < bw || BK.zcv.height < bh) { BK.zcv.width = Math.max(BK.zcv.width, bw + 64); BK.zcv.height = Math.max(BK.zcv.height, bh + 64); }
  BK.zw = bw; BK.zh = bh;
  const sv = { ctx, w: RV.w, h: RV.h, x: cam.x, y: cam.y, z: cam.zoom };
  try {
    ctx = BK.zg; RV.w = bw / s; RV.h = bh / s; cam.zoom = z0; cam.x = wx / s / z0; cam.y = wy / s / z0;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, RV.w, RV.h); ctx.setTransform(z0, 0, 0, z0, -wx / s, -wy / s); drawBack(x0, y0, x1, y1, vis);
  } finally { ctx = sv.ctx; RV.w = sv.w; RV.h = sv.h; cam.x = sv.x; cam.y = sv.y; cam.zoom = sv.z; }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
  ctx.drawImage(BK.zcv, 0, 0, bw, bh, wx / s * k - ox, wy / s * k - oy, bw / s * k, bh / s * k);
  ctx.imageSmoothingEnabled = false; ctx.setTransform(z, 0, 0, z, -ox, -oy);
}
function worldBack(x0, y0, x1, y1, vis, z, ox, oy) {
  const black = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, RV.w, RV.h); ctx.setTransform(z, 0, 0, z, -ox, -oy); };
  if (ctx !== mainCtx) { drawBack(x0, y0, x1, y1, vis); return; }
  if (!BK.on) { black(); drawBack(x0, y0, x1, y1, vis); return; }
  if (DIO.on && fracCell(z)) { BK.valid = false; BK.key = ''; zoomBack(x0, y0, x1, y1, vis, z, ox, oy); return; }
  const key = ox + ',' + oy + ',' + z + ',' + cv.width + ',' + cv.height + ',' + RS.s + ',' + G.phase + ',' + G.stageIdx, still = key === BK.key && !backSurfBusy();
  BK.key = key;
  if (!still) { BK.valid = false; black(); drawBack(x0, y0, x1, y1, vis); return; }
  if (!BK.valid || (BK.fr ^= 1)) {
    if (!BK.cv) { BK.cv = document.createElement('canvas'); BK.g = scaledCtx(BK.cv.getContext('2d', { alpha: false })); }
    if (BK.cv.width !== cv.width || BK.cv.height !== cv.height) { BK.cv.width = cv.width; BK.cv.height = cv.height; }
    if (!BK.valid) BK.fr = 0;
    const saved = ctx;
    try {
      ctx = BK.g; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, RV.w, RV.h); ctx.setTransform(z, 0, 0, z, -ox, -oy); drawBack(x0, y0, x1, y1, vis);
    } finally { ctx = saved; }
    BK.valid = true;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(BK.cv, 0, 0, cv.width, cv.height, 0, 0, RV.w, RV.h); ctx.setTransform(z, 0, 0, z, -ox, -oy);
}
function drawBack(x0, y0, x1, y1, vis) {
  // 奥の地層は1行ずつ帯でまとめて塗り（通路が1マスもない行は省略）、その上に土・岩のブロックを重ねる
  drawSurface();                                       // 地上エリア（画面外なら何もしない）
  if (!groundDraw(BK.pick())) {                         // 変わったマスだけ描き直す作り置き。使えない時（拡大の途中など）は、これまで通り全部描く
    if (!DIO.on) syncBgPatterns();
    if (!DIO.on) for (let y = y0; y <= y1; y++) {       // ジオラマ質感の床は不透明なので、奥の地層は見えない＝描かない
      let a = -1, b = -1;
      for (let x = x0; x <= x1; x++) if (G.map[y][x].t === 'path') { if (a < 0) a = x; b = x; }
      if (a >= 0) bgRect(a * CS, y * CS, (b - a + 1) * CS, CS);
    }
    if (!tcDraw(x0, y0, x1, y1)) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) drawTile(x, y);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = tile(x, y).t; if (k !== 'path') drawEdges(x, y, k === 'soil' ? 'soil' : 'rock'); }
    if (typeof drawGrime === 'function') drawGrime(x0, y0, x1, y1);   // ひび割れ・苔・湿り
  }
  waterVisTick();
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) drawWater(x, y);
  drawVaporDrops(vis);                                 // 水循環：上昇する蒸気・天井から落ちる水滴
  for (const k of G.lotus) { const x = k % W, y = (k / W) | 0, P = G.lotusPos && G.lotusPos.get(k); if (vis({ x, y })) drawLotusStage(P ? P.x : x, P ? P.y : y, lotusStage(k)); }   // 蓮：漂う位置になめらかに   // 蓮：4段階で咲く
  for (const c of G.circles) if (vis(c)) drawCircle(c);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (tile(x, y).trap === 'mimic') { shadow(x * CS, y * CS, 26); put('chest', x * CS, y * CS); }
  for (const s of G.springs) if (vis(s)) {
    if (s.left > 0) { const b = ((animClock * 4) | 0) % 2; put('src', s.x * CS + 8, s.y * CS + 8 - b, 16); }
    else { ctx.fillStyle = '#666'; ctx.fillRect(s.x * CS + 12, s.y * CS + 24, 8, 4); }
  }
  put('stairs', ENTRANCE.x * CS, ENTRANCE.y * CS);
  TORCHES().forEach((t, i) => drawTorch(t, i));
  if (G.maou.placed) {
    const th = maouHome();
    ctx.fillStyle = '#c02020';
    ctx.beginPath();
    for (let i = 0; i < CS; i += 4) {
      ctx.rect(th.x * CS + i, th.y * CS, 2, 2); ctx.rect(th.x * CS + i, th.y * CS + CS - 2, 2, 2);
      if (i > 0 && i < CS - 2) { ctx.rect(th.x * CS, th.y * CS + i, 2, 2); ctx.rect(th.x * CS + CS - 2, th.y * CS + i, 2, 2); }
    }
    ctx.fill();
  }
  if (G.nests) for (const k of G.nests) { const x = k % W, y = (k / W) | 0; if (vis({ x, y })) put('nest', x * CS, y * CS + 4); }   // トカゲの巣（ワラと骨）
  drawTacticsFloor(vis);                               // セーブクリスタル・光の精霊
  honkeDrawFloor(vis);                                 // 魔法陣ブロック・勇者の骨
  for (const e of G.eggs) if (vis(e)) {
    // 孵化が近い卵はピクピク揺れる
    const near = e.t < 2.5, jit = near ? (((animClock * 16 + e.x) | 0) % 2 ? 1 : -1) * (e.t < 1 ? 2 : 1) : 0;
    shadow(e.x * CS, e.y * CS, 14);
    const ek = e.type === 'dragon' ? (e.variant ? 'eggDragonV' : 'eggDragon') : e.type === 'demon' ? (e.variant ? 'eggDemonV' : 'eggDemon') : e.type === 'liz' ? 'eggLiz' : e.type === 'turtle' ? 'eggTurtle' : 'egg';
    const ej = e.shakeUntil && performance.now() < e.shakeUntil ? (((performance.now() / 30) | 0) % 2 ? 2 : -2) : 0;   // つついた時のブルッ
    if (e.type === 'dragon' && e.tier >= 1 && !e.variant) ctx.drawImage(eggLvImg(e.tier), e.x * CS + jit + ej, e.y * CS - (near && e.t < 1 ? 1 : 0), CS, CS);   // ドラゴンの卵：生まれ変わるLvの色
    else put(ek, e.x * CS + jit + ej, e.y * CS - (near && e.t < 1 ? 1 : 0));
    if (e.hp !== undefined && e.hp < e.maxHp) drawBar(e.x * CS, e.y * CS - 2, e.hp / e.maxHp, '#f0e0a0');   // 勇者に叩かれた卵の耐久
  }
  // 古代の呪い石像（周囲3マスの勇者の攻撃力ダウン）
  for (const t of G.totems || []) {
    if (!vis(t)) continue;
    const px = t.x * CS, py = t.y * CS, glowA = 0.25 + 0.15 * Math.sin(animClock * 2 + t.phase);
    ctx.strokeStyle = `rgba(120,255,120,${glowA})`; ctx.strokeRect((t.x - TOTEM.range) * CS + 0.5, (t.y - TOTEM.range) * CS + 0.5, (TOTEM.range * 2 + 1) * CS - 1, (TOTEM.range * 2 + 1) * CS - 1);
    shadow(px, py, 20);
    ctx.fillStyle = '#6a6a60'; ctx.fillRect(px + 9, py + 6, 14, 22); ctx.fillStyle = '#8a8a80'; ctx.fillRect(px + 11, py + 4, 10, 10); ctx.fillRect(px + 7, py + 14, 18, 4);
    ctx.fillStyle = '#4a4a44'; ctx.fillRect(px + 9, py + 26, 14, 4);
    ctx.fillStyle = `rgba(120,255,120,${0.6 + glowA})`; ctx.fillRect(px + 12, py + 8, 3, 2); ctx.fillRect(px + 17, py + 8, 3, 2);
    drawBar(px, py - 4, t.hp / t.maxHp, '#a0a0a0');
  }
  // 蒸気（霧）
  if (G.steam && G.steam.size) {
    for (const [k, v] of G.steam) {
      const x = k % W, y = (k / W) | 0; if (!vis({ x, y })) continue;
      const a = Math.min(1, v / 3) * 0.45;
      ctx.fillStyle = `rgba(235,240,245,${a})`; ctx.fillRect(x * CS, y * CS, CS, CS);
      ctx.fillStyle = `rgba(255,255,255,${a})`; const o = (animClock * 10 + x * 7) % 16; ctx.fillRect(x * CS + o, y * CS + 6, 12, 6); ctx.fillRect(x * CS + 16 - o / 2, y * CS + 18, 10, 5);
    }
  }
  // 仲間の足跡（時間とともに薄くなる）
  if (G.foot && G.foot.size) {
    ctx.fillStyle = '#d8c8a0';
    for (const [k, f] of G.foot) {
      const age = G.stageTime - f.t; if (age > FOOT_TIME) continue;
      const x = k % W, y = (k / W) | 0; if (!vis({ x, y })) continue;
      ctx.globalAlpha = 0.35 * (1 - age / FOOT_TIME);
      const o = (f.id % 3) * 3;
      ctx.fillRect(x * CS + 9 + o, y * CS + 12, 3, 4); ctx.fillRect(x * CS + 18 + o, y * CS + 18, 3, 4);
    }
    ctx.globalAlpha = 1;
  }
  // 暗がり → 光源：床・壁の直後（キャラクターの背面）に描き、ドット絵が光で白く潰れないようにする
  ctx.fillStyle = DIO.on ? 'rgba(20,10,30,0.16)' : 'rgba(6,2,18,0.40)';   // ジオラマ質感は明るいジオラマ風に（暗がりを薄く）
  ctx.fillRect(x0 * CS, y0 * CS, (x1 - x0 + 1) * CS, (y1 - y0 + 1) * CS);
  drawLights(x0, y0, x1, y1, vis);
}
// ワールド（地上・ブロック・キャラ・光）：メイン画面とワイプ画面の共通部分
function drawWorld(dt) {
  if (!BLK.ready) buildBlocks();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  const z = cam.zoom;
  // 画面揺れ
  let sx = 0, sy = 0;
  if (G.shake) {
    const k = G.shake.t / G.shake.T;
    sx = Math.round((Math.random() * 2 - 1) * G.shake.mag * k); sy = Math.round((Math.random() * 2 - 1) * G.shake.mag * k);
  }
  const dq = ctx === mainCtx && RS.s > 1 ? RS.s : 1;   // 高画質の時は、実際のドットの細かさでカメラを合わせる（ずれるとにじむ・作り置きが使えない）
  const fz = ctx === mainCtx && BK.on && DIO.on && fracCell(z);   // 拡大の途中は端数のまま（丸めると画面全体が1ドットずつ震える）
  const ox = (fz ? cam.x * z : Math.round(cam.x * z * dq) / dq) - sx, oy = (fz ? cam.y * z : Math.round(cam.y * z * dq) / dq) - sy;
  ctx.setTransform(z, 0, 0, z, -ox, -oy);
  SNZ = Math.max(1, z * (typeof RS !== 'undefined' && RS.s ? RS.s : 1));   // 1ゲームドットが画面の何ドットか（キャラの位置をこの細かさで置く）
  ctx.imageSmoothingEnabled = false;
  // ----- カリング：カメラに映る範囲だけ描く -----
  const x0 = Math.max(0, Math.floor(cam.x / CS) - 2), y0 = Math.max(0, Math.floor(cam.y / CS) - 2);   // カリング：可視範囲±2マス
  const x1 = Math.min(W - 1, Math.ceil((cam.x + viewW()) / CS) + 1), y1 = Math.min(H - 1, Math.ceil((cam.y + viewH()) / CS) + 1);
  const vis = o => o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1;
  if (ctx !== mainCtx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, RV.w, RV.h); ctx.setTransform(z, 0, 0, z, -ox, -oy); }
  // 背面（地上・土・床・水・光：キャラクターより後ろの全部）。カメラが止まっている間は1フレームおきに作り直し、間のフレームは貼るだけ
  worldBack(x0, y0, x1, y1, vis, z, ox, oy);
  if (typeof drawWaveCells === 'function') drawWaveCells(vis);   // 大技の通路伝播エフェクト（1マス単位・キャラの背面）
  // キャラクターは奥（上）から手前（下）の順に描いて重なりを自然にする
  const chars = [];
  const mo = ensureR(G.maou);
  if (mo.placed && !mo.carried && vis(mo)) chars.push({ y: mo.ry, f: () => { if (typeof uraMaouStyled === 'function' && uraMaouStyled()) { drawMaouUra(mo); return; } shadow(Math.round(mo.rx), Math.round(mo.ry), 22); put(charFrame('maou', frameOf(mo)), Math.round(mo.rx), Math.round(mo.ry) - bounceOf(mo), CS, !mo.faceR); } });
  for (const m of G.monsters) if (vis(m)) chars.push({ y: m.ry, f: () => drawMonster(m) });
  for (const h of allHeroes()) if (vis(h)) chars.push({ y: h.ry + 0.1, f: () => drawHero(h, h.carrying) });
  chars.sort((a, b) => a.y - b.y);
  for (const c of chars) c.f();
  if (typeof motionBack === 'function') motionBack(x0, y0, x1, y1);   // 水しぶき・土のかけら・煙
  for (const pr of G.projectiles) {
    const t = Math.min(1, pr.t / pr.dur);
    const px2 = pr.x0 + (pr.tx * CS + CS / 2 - pr.x0) * t, py2 = pr.y0 + (pr.ty * CS + CS / 2 - pr.y0) * t;
    if (pr.kind === 'arrow') {   // かりうど系の矢
      const ang = Math.atan2(pr.ty * CS + CS / 2 - pr.y0, pr.tx * CS + CS / 2 - pr.x0);
      ctx.save(); ctx.translate(px2, py2); ctx.rotate(ang);
      ctx.fillStyle = '#c08040'; ctx.fillRect(-8, -1, 12, 2); ctx.fillStyle = '#e0e0e0'; ctx.fillRect(4, -2, 4, 4); ctx.fillStyle = '#ffffff'; ctx.fillRect(-9, -2, 3, 4);
      ctx.restore();
    } else put(pr.kind, px2 - 8, py2 - 8, 16);
  }
  honkeDrawBullets(vis);                                // リリスの魔力弾
  if (typeof honkeDrawDevour === 'function') honkeDrawDevour();   // 捕食・吸収のモーション
  drawSuckFx(vis);                                      // コケ・エレメントが吸う／吐くモーション
  for (const e of G.effects) if (e.px !== undefined || vis(e)) drawEffect(e);
  if (typeof drawFoodLines === 'function') drawFoodLines(vis);   // 調査モード：捕食相性ライン
  if (typeof drawDarkness === 'function') { pfxTick(dt); drawPfxBack(); drawDarkness(x0, y0, x1, y1, vis); }   // 土煙 → 暗闇（光源の外は闇に沈む）
  // カーソル
  if (hover && (G.phase === 'play' || G.phase === 'prep') && !G.paused && ((animClock * 4) | 0) % 2 === 0) {
    const mon = G.monsters.find(m => same(m, hover));
    let col = null;
    if (G.tool === 'maou') col = isPath(hover.x, hover.y) && hover.y > 0 && Math.hypot(hover.x - ENTRANCE.x, hover.y - ENTRANCE.y) > 5 ? '#ff60ff' : '#ff3030';
    else if (G.tool === 'dig') col = canDig(hover.x, hover.y) ? '#ffffff' : mon ? (MUTATIONS[mon.kind] ? '#ffe040' : '#ff8080') : isPath(hover.x, hover.y) ? '#80c0ff' : null;
    else if (isPath(hover.x, hover.y) && !tile(hover.x, hover.y).trap) col = '#c070ff';
    if (col) {
      const px = hover.x * CS, py = hover.y * CS;
      ctx.fillStyle = col;
      ctx.fillRect(px, py, CS, 2); ctx.fillRect(px, py + CS - 2, CS, 2); ctx.fillRect(px, py, 2, CS); ctx.fillRect(px + CS - 2, py, 2, CS);
    }
  }
  // 長押し中：虫眼鏡と調査ゲージ
  if (drag && (drag.mode === 'hold' || drag.mode === 'inspectBlock') && drag.cell) {
    const k = drag.mode === 'hold' ? Math.min(1, (performance.now() - drag.holdStart) / 350) : 1;
    const px = drag.cell.x * CS, py = drag.cell.y * CS;
    if (k > 0.15) {
      ctx.fillStyle = '#ffffff';
      const n = Math.round(16 * k);
      for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i / 16 * Math.PI * 2; ctx.fillRect(px + 16 + Math.cos(a) * 18 - 2, py + 16 + Math.sin(a) * 18 - 2, 4, 4); }
      ctx.fillStyle = '#9fd8ff'; ctx.fillRect(px + 10, py + 6, 10, 2); ctx.fillRect(px + 10, py + 16, 10, 2); ctx.fillRect(px + 8, py + 8, 2, 8); ctx.fillRect(px + 20, py + 8, 2, 8);
      ctx.fillStyle = '#c08040'; ctx.fillRect(px + 20, py + 18, 4, 4); ctx.fillRect(px + 23, py + 21, 4, 4);
    }
  }
  drawBlockMarkers(x0, y0, x1, y1);                    // 水脈・埋蔵物・封印の目印（光の後＝暗くならない）
  if (G.legendAura !== undefined) drawLegendMarks();     // 伝説の勇者のオーラ・結界（光の後）
  // 光の後に描くもの（明るく見せたい粒・数字）
  for (const p of G.motes) {
    const f = ((animClock * 8 + p.x) | 0) % 2;
    ctx.fillStyle = f ? '#f0c0ff' : '#b060ff'; ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 4, 4);
  }
  drawEnvBack();
  drawDust();
  for (const p of particles) {
    if (p.phys && p.life < 0.35) ctx.globalAlpha = Math.max(0, p.life / 0.35);   // 着地した破片はフェードアウト
    ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x / 2) * 2, Math.round(p.y / 2) * 2, p.size, p.size);
    if (p.star) { ctx.fillRect(Math.round(p.x) - 3, Math.round(p.y) + 1, p.size + 6, 2); ctx.fillRect(Math.round(p.x) + 1, Math.round(p.y) - 3, 2, p.size + 6); }   // 星（ピコピコハンマー）
    ctx.globalAlpha = 1;
  }  if (typeof drawPfxFront === 'function') drawPfxFront(dt, x0, y0, x1, y1);
  if (typeof motionFront === 'function') motionFront();   // 炎・冷気・闇の粒（光る）   // 火花・光の中を舞うホコリ（暗闇の後＝光って見える）

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  drawPops();
  drawSays();
  drawStreamWorld(); drawUraWorld();                                    // 第四編：撃破時の名台詞・投げ銭
  drawTacticsTop(vis);
  drawFollowMarker();                                  // 追跡中の勇者のロックオンマーカー                                 // 詠唱ゲージと魔法陣・壁掘り・設置ゲージ
  if (G.comboPop) {
    const c = G.comboPop;
    const tx = c.x * CS + CS / 2, ty = c.y * CS - 6 - (1 - c.t) * 20, k = textK();
    ctx.save(); ctx.translate(Math.round(tx), Math.round(ty)); ctx.scale(k, k); ctx.font = 'bold 18px monospace';
    outlineText(c.text, 0, 0, '#FFE600'); ctx.restore();
  }

}
const ZOOM_SHOW = { z: null, t: 0 };
// 大きな帯の文字：画面の幅に合わせて縮める。補足の文は、小さくなりすぎる時だけ2行に折り返す（スマホで左右が切れていた）
function fitText(text, x, y, size, minSize) {
  const max = cv.lw - 20; ctx.font = `bold ${size}px monospace`; let w = ctx.measureText(text).width;
  const px = Math.min(size, Math.floor(size * max / Math.max(1, w)));
  if (px >= (minSize || 0) || !minSize) { ctx.font = `bold ${px}px monospace`; ctx.fillText(text, x, y); return 1; }
  const T = [...String(text)], mid = T.length / 2; let cut = Math.ceil(mid), bd = 1e9;   // 句読点・カッコ・区切りに近い所で折る
  T.forEach((c, i) => { const p = '！？。、・／】）：'.includes(c) ? i + 1 : '【（'.includes(c) ? i : -1; if (p > 0 && p < T.length && Math.abs(p - mid) < bd && Math.abs(p - mid) < T.length * 0.3) { bd = Math.abs(p - mid); cut = p; } });
  const L = [T.slice(0, cut).join(''), T.slice(cut).join('')]; ctx.font = `bold ${size}px monospace`; w = Math.max(...L.map(t => ctx.measureText(t).width));
  const q = Math.max(9, Math.min(size, Math.floor(size * max / Math.max(1, w)))); ctx.font = `bold ${q}px monospace`; ctx.fillText(L[0], x, y - q * 0.62); ctx.fillText(L[1], x, y + q * 0.62); return 2;
}
// 画面固定の表示（メイン画面だけ）
function drawHud(dt) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(getVignette(), 0, 0);
  drawE5Theme();                                             // 第五編の背景テーマ
  if (G.flashT > 0) { ctx.fillStyle = `rgba(255,230,255,${(Math.min(1, G.flashT / 0.35) * 0.35).toFixed(3)})`; ctx.fillRect(0, 0, cv.lw, cv.lh); }   // 禁断合体のカットイン（短いフラッシュ）
  drawRivalMeter();                                    // 第四編：応援 vs 実況民ゲージ
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  // 上の情報バーのすぐ下に出す（前は画面の一番下で、パネルや操作バーの裏に隠れていた）
  const hy = Math.round(HUD.top + (HUD.progH || 0)) + 8;
  if (G.phase === 'prep' && G.prepStage !== 'place') {   // 準備時間のカウントダウン（魔王設置ターンの案内は #placeBanner）
    const k = Math.max(0, G.prepT) / PREP_TIME, low = G.prepT <= 10, blink = Math.sin(animClock * 2) > 0;   // 枠の色だけ（文字は点滅しない）
    const bw = Math.min(420, cv.lw - 136 * HUD.q), bx = Math.round((cv.lw - bw) / 2);
    ctx.fillStyle = 'rgba(20,10,40,0.82)'; roundBox(ctx, bx, hy, bw, 30, 8); ctx.fill();
    ctx.strokeStyle = low && blink ? '#ff6060' : '#ffd76a'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = low ? '#ff8080' : '#ffd76a'; ctx.font = `bold ${bw < 280 ? 13 : 15}px monospace`;
    ctx.fillText(`準備時間：残り ${Math.max(0, G.prepT).toFixed(1)} 秒`, cv.lw / 2, hy + 12);
    ctx.fillStyle = '#000'; ctx.fillRect(bx + 12, hy + 22, bw - 24, 4);
    ctx.fillStyle = low ? '#ff5050' : '#ffd040'; ctx.fillRect(bx + 12, hy + 22, Math.round((bw - 24) * k), 4);
  }
  // 倍率：変えた時だけ1.6秒出して消える（2倍速・3倍速の間は出したまま）
  if (ZOOM_SHOW.z !== cam.tz) { if (ZOOM_SHOW.z !== null) ZOOM_SHOW.t = 1.6; ZOOM_SHOW.z = cam.tz; } else if (ZOOM_SHOW.t > 0) ZOOM_SHOW.t -= dt || 0;
  if (speed > 1 || ZOOM_SHOW.t > 0) {
    const txt = [speed > 1 ? '▶▶x' + speed : '', ZOOM_SHOW.t > 0 ? `🔍${Math.round(cam.tz * 100)}%` : ''].filter(Boolean).join(' '), zy = hy + 38;
    ctx.font = 'bold 13px monospace'; const tw = ctx.measureText(txt).width + 16;
    ctx.globalAlpha = speed > 1 ? 1 : Math.min(1, ZOOM_SHOW.t / 0.3); ctx.fillStyle = 'rgba(0,0,0,0.55)'; roundBox(ctx, 8, zy, tw, 22, 6); ctx.fill();
    ctx.fillStyle = '#ffd76a'; ctx.fillText(txt, 8 + tw / 2, zy + 12); ctx.globalAlpha = 1;
  }
  drawDanmaku();   // 大きな帯の文字より後ろに流す（帯が読めなくなっていた）
  // 横向きスマホ（背の低い画面）では、帯を上の情報バーのすぐ下へ（お知らせ・道具ボタンに重なっていた）
  const low = cv.lh < 520 * HUD.q; ctx.save(); if (low) ctx.translate(0, hy + 32 - 200);
  if (G.warning > 0) {   // WARNING!! 勇者パーティ侵入！
    const k = G.warning, slide = Math.min(1, (2.4 - k) * 5);
    ctx.fillStyle = 'rgba(160,0,0,0.75)'; ctx.fillRect(0, 214, cv.lw, 92);
    ctx.fillStyle = '#ffdd00';
    for (let i = -1; i < 22; i++) { const x = ((i * 48 + animClock * 160) % (cv.lw + 48)) - 48; ctx.fillRect(x, 214, 24, 8); ctx.fillRect(cv.lw - x - 24, 298, 24, 8); }
    if (((animClock * 8) | 0) % 4) {
      ctx.fillStyle = '#ffffff'; fitText('WARNING!!', cv.lw / 2 + (1 - slide) * 600, 250, 46);
      ctx.fillStyle = '#ffe060'; fitText(G.mode === 'endless' ? `WAVE ${G.wave} 開始！ 勇者パーティ侵入！` : '勇者パーティ侵入！', cv.lw / 2 - (1 - slide) * 600, 285, 22);
    }
  }
  if (G.banner) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 200, cv.lw, 110);
    ctx.fillStyle = '#ffd76a'; fitText(G.banner.text, cv.lw / 2, 238, 44);
    ctx.fillStyle = '#fff'; if (G.banner.sub) fitText(G.banner.sub, cv.lw / 2, 284, 20, 14);
  }
  if (G.phase === 'clear') {
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, 210, cv.lw, 100);
    ctx.fillStyle = '#ffd76a';
    fitText(G.mode === 'story' ? (STAGES[G.stageIdx].boss ? 'BOSS CLEAR!' : 'STAGE CLEAR!') : `WAVE ${G.wave} CLEAR!`, cv.lw / 2, 260, 48);
  }
  ctx.restore();
  if (G.toast && !G.toast.logged) { G.toast.logged = true; msg(G.toast.text, 'hl'); }   // 中央のトーストは廃止 → 右下ログへ（強調色）
  drawCrt();
}
// 描画用の時間経過（補間・攻撃コマ・ダメージ数字・揺れ）。ゲーム速度に合わせる
function animate(dt) {
  dmUpdate(dt);
  const gdt = G.paused ? 0 : dt;
  const fxT = o => { if (o.hitStop > 0) o.hitStop -= gdt; else if (o.hurtT > 0) o.hurtT -= gdt; if (o.munchT > 0) o.munchT -= gdt; };
  for (const m of G.monsters) { fxT(m); if (!(m.hitStop > 0)) monGlide(m, gdt); if (m.atkAnim > 0 && !(m.hitStop > 0)) m.atkAnim -= gdt * speed; if (m.hop > 0) m.hop -= dt; }
  for (const h of allHeroes()) { fxT(h); if (!(h.hitStop > 0)) glide(h, gdt); if (h.atkAnim > 0 && !(h.hitStop > 0)) h.atkAnim -= gdt * speed; }
  if (G.maou.placed && !G.maou.uraWalk) glide(G.maou, gdt);   // 裏ストーリーの徒歩移動中は自前でトコトコ歩かせる
  for (const p of G.pops) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt; p.t -= dt; }
  G.pops = G.pops.filter(p => p.t > 0);
  if (G.shake) { G.shake.t -= dt; if (G.shake.t <= 0) G.shake = null; }
}

// ----- ミニマップ -----
function updateMiniTiles() {
  const img2 = mtctx.createImageData(W, H), d = img2.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = tile(x, y), i = (y * W + x) * 4;
    let c = t.t === 'rock' ? [45, 45, 52] : t.t === 'soil' ? (t.mana === 3 ? [110, 50, 130] : t.nut >= 2 ? [80, 90, 30] : [95, 62, 32]) : [0, 0, 0];
    if (t.t === 'path' && G.wq[y][x] >= WET_LEVEL) c = [38, 146, 160];   // ミニマップの水も青緑
    else if (t.t === 'path' && t.trap === 'swamp') c = [90, 40, 120];
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  mtctx.putImageData(img2, 0, 0);
}
function drawMini() {
  mctx.imageSmoothingEnabled = false;
  mctx.drawImage(miniTiles, 0, 0, W * MINI_S, H * MINI_S);
  mctx.fillStyle = '#40e040';
  for (const m of G.monsters) mctx.fillRect(m.x * MINI_S, m.y * MINI_S, 3, 3);
  mctx.fillStyle = '#ff3030';
  for (const h of allHeroes()) mctx.fillRect(h.x * MINI_S - 1, h.y * MINI_S - 1, 5, 5);
  mctx.fillStyle = '#d040ff';
  if (G.maou.placed) mctx.fillRect(G.maou.x * MINI_S - 1, G.maou.y * MINI_S - 1, 6, 6);
  mctx.strokeStyle = '#ffffff'; mctx.lineWidth = 1;
  const rx0 = clamp(cam.x / CS * MINI_S, 0, W * MINI_S), ry0 = clamp(cam.y / CS * MINI_S, 0, H * MINI_S);
  const rx1 = clamp((cam.x + viewW()) / CS * MINI_S, 0, W * MINI_S), ry1 = clamp((cam.y + viewH()) / CS * MINI_S, 0, H * MINI_S);
  mctx.strokeRect(rx0 + 0.5, ry0 + 0.5, rx1 - rx0 - 1, ry1 - ry0 - 1);
}

// ----- ステータス表示 -----
// アイコン：魔物は高精細の絵（32ドット相当）をそのまま使えるよう、大きいアイコンほど細かいキャンバスに描く
function iconHTML(id, size = 24) { const r = size >= 40 ? 64 : 32; return `<canvas class="ic" data-ic="${id}" width="${r}" height="${r}" style="width:${size}px;height:${size}px"></canvas>`; }
function paintIcons(root) {
  for (const c of root.querySelectorAll('canvas.ic')) {
    const id = c.dataset.ic, g = c.getContext('2d'), R = c.width;
    g.imageSmoothingEnabled = false; g.clearRect(0, 0, R, R);
    let im;
    if (id.startsWith('var:')) { const [k, v] = id.slice(4).split('|'); im = variantFrame(k, 0, v); }
    else if (id.startsWith('sil:')) im = charSprite(id.slice(4), true);
    else if (id.startsWith('chr:')) { const k = id.slice(4); im = MONSTERS[k] && MONSTERS[k].group ? charFrame(k, 0) : charSprite(k, false); }
    else if (id === 'nutTile' || id === 'manaTile' || id === 'wetTile' || id === 'srcTile') {
      g.drawImage(img('soil0'), 0, 0, R, R);
      im = img({ nutTile: 'nut2', manaTile: 'mana3', wetTile: 'wet', srcTile: 'src' }[id]);
    } else im = img(id);
    if (im) { if (im.smooth) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; } g.drawImage(im, 0, 0, R, R); }
  }
}
let lastHeroHTML = '', lastTools = '';
// 魔王設置の案内バナー：「魔王設置モード（設置ターン or 魔王設置ツール）」かつ魔王が未設置の時だけ表示
function updatePlaceBanner() {
  const pb = $('placeBanner'); if (!pb || !pb.classList) return;
  const want = G && G.phase === 'prep' && !G.maou.placed && (G.prepStage === 'place' || G.tool === 'maou') && !TT.on && !G.paused;
  pb.classList.toggle('show', !!want && !(G.maou && G.maou.placed));      // 魔王がマップ上にいれば必ず隠す
}
function maouStatusText() {
  const mo = G.maou;
  return G.phase === 'result' && !G.result?.cleared ? '連れ去られた' : !mo.placed ? (G.phase === 'prep' && G.prepStage === 'dig' ? '未設置（準備中）' : '未設置') : mo.carried ? '連れ去られ中！' : same(mo, maouHome()) ? '陣地（配置済み）' : '帰還中';
}
// 魔王を置いた瞬間：バナーを消し、ステータスを「陣地（配置済み）」にし、ツルハシへ戻す
function onMaouPlaced() {
  G.tool = 'dig'; lastTools = '';
  const pb = $('placeBanner'); if (pb && pb.classList) pb.classList.remove('show');
  const sm = $('sMaou'); if (sm) sm.textContent = maouStatusText();
  if (document.querySelectorAll) document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === 'dig'));
}
// 値が変わった時だけDOMを書き換える（差分更新）
const uiTxt = (el, v) => { if (el && el._t !== v) { el._t = v; el.textContent = v; } };
const uiHtml = (el, v) => { if (el && el._h !== v) { el._h = v; el.innerHTML = v; } };
function updateStatus() {
  const st = G.mode === 'story' && G.phase !== 'title' ? `${ED().name} ${CHAPTERS[chapterOf(G.stageIdx)].name.split(' ')[0]} STAGE ${G.stageIdx + 1}/${STAGES.length}「${STAGES[G.stageIdx].name}」${G.phase === 'prep' ? '［準備中］' : ''}`
           : G.mode === 'endless' ? `${G.hunt ? '突然変異ハント' : 'エンドレス'} WAVE ${G.wave}` : G.mode === 'ura' && G.ura ? (G.ura.glory ? `栄光の間 第${G.ura.floor}戦` : `裏ストーリー『魔王のくせになまいきだ。』 B${G.ura.floor}F`) : 'タイトル';
  uiTxt($('sStage'), st);
  // 安全ガード：勇者が侵入している（play）のに設置フラグが落ちていたら、マップ上の魔王の位置から復元する
  if (G.phase === 'play' && !G.maou.placed && G.maou.x >= 0 && G.maou.y > 0 && inB(G.maou.x, G.maou.y)) G.maou.placed = true;
  updatePlaceBanner();
  const sy = document.querySelector && document.querySelector('#ticker .say'); if (sy) sy.classList.toggle('idle', !G.speech);
  const wxEl = $('sWx'); if (wxEl) { const w = G.phase === 'title' ? null : WEATHERS[G.weather || 'clear']; uiTxt(wxEl, w ? `${w.icon} ${w.name}` : ''); { const wc = 'wx wx-' + (G.weather || 'clear'); if (wxEl.className !== wc) wxEl.className = wc; } }
  uiTxt($('sPower'), G.power);
  const prepNow = G.phase === 'prep';
  uiTxt($('sTimeL'), prepNow ? (G.prepStage === 'place' ? '魔王設置ターン' : '準備時間：残り') : '時間');
  uiTxt($('sTime'), prepNow ? (G.prepStage === 'place' ? '' : Math.max(0, G.prepT).toFixed(1)) : G.stageTime.toFixed(0));
  $('sTimeBox').classList.toggle('prep', prepNow);
  uiTxt($('sTimeU'), prepNow && G.prepStage === 'place' ? '' : '秒');
  const mo = G.maou;
  uiTxt($('sMaou'), maouStatusText());
  const alive = allHeroes().length;
  let hs = `侵入${alive} 撃破${G.stats.killed} 生還${G.stats.escaped}`;
  if (G.phase === 'play') {
    if (G.mode === 'story') { const ws = STAGES[G.stageIdx].waves, w = ws[G.waveIdx]; if (w) hs += ` / 次の隊まで${Math.max(0, w.t - ws[0].t + 3 - G.stageTime).toFixed(0)}秒`; }
    else if (G.mode === 'ura' && G.ura) hs += ` / 予算${Math.floor(G.ura.gold)}G`;
    else if (G.mode === 'endless' && !G.waveSpawned) hs += ` / 次まで${Math.max(0, G.waveEnterAt - G.stageTime).toFixed(0)}秒`;
  }
  uiTxt($('sHero'), hs);
  const c = countKinds();
  const grp = { moss: 0, bug: 0, lizard: 0, mana: 0, aqua: 0, turtle: 0, element: 0, skel: 0, dragon: 0, lilith: 0 };
  for (const k in c) grp[MONSTERS[k].group] = (grp[MONSTERS[k].group] || 0) + c[k];
  const lv = g => G.levels[g] ? `<i>Lv${G.levels[g] + 1}</i>` : '';
  uiHtml($('sEco'), `コケ${lv('moss')}<b>${grp.moss}</b> ムシ${lv('bug')}<b>${grp.bug}</b>${G.eggs.length ? `(卵${G.eggs.length})` : ''} リザード${lv('lizard')}<b>${grp.lizard}</b> エレメント<b>${grp.element}</b> 骨<b>${grp.skel}</b> リリス<b>${grp.lilith}</b> 竜<b>${grp.dragon}</b> デーモン${lv('mana')}<b>${grp.mana}</b> 水棲${lv('aqua')}<b>${grp.aqua}</b> カメ${lv('turtle')}<b>${grp.turtle}</b> 計<b>${G.monsters.length}</b>`);
  uiTxt($('sSay'), G.speech ? G.speech.text : '……');
  renderHeroPanel();
  renderHud2();
  const tools = `${G.lureLv | 0}|${G.tool}|${G.stock.mimic}|${G.stock.swamp}|${G.phase}|${G.prepStage}|${G.maou.home ? G.maou.home.x + ',' + G.maou.home.y : ''}`;
  if (tools !== lastTools) {
    lastTools = tools;
    const place = G.phase === 'prep' && G.prepStage === 'place';
    $('tMaou').disabled = !place;
    const h = G.maou.home;
    $('tMaouSame').disabled = !(G.phase === 'prep' && h && isPath(h.x, h.y) && !tile(h.x, h.y).trap);   // 準備中でも押せば設置ターンへ進んで即設置
    $('tMaou').classList.toggle('pulse', place);
    $('tReady').disabled = !(G.phase === 'prep' && G.prepStage === 'dig');
    $('tReady').classList.toggle('pulse', G.phase === 'prep' && G.prepStage === 'dig');
    { const lb = $('tLure'); if (lb) lb.style.display = G.lureLv > 0 ? '' : 'none'; if (G.tool === 'lure' && !(G.lureLv > 0)) G.tool = 'dig'; }
    document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === G.tool));
    uiTxt($('tMimic'), G.stock.mimic ? `（無料×${G.stock.mimic}）` : `（${MIMIC_COST}）`);
    uiTxt($('tSwamp'), G.stock.swamp ? `（無料×${G.stock.swamp}）` : `（${SWAMP_COST}）`);
  }
}

// ----- 画面下：魔物総合力（左下）と 生態系モニター（割合バー＋進行報告） -----
const ECO_COLS = [['moss', 'コケ', '#3cc43c'], ['bug', 'ムシ', '#e0a020'], ['lizard', 'リザード', '#e04848'], ['element', 'エレメント', '#70e0ff'], ['skel', '骨', '#d8d8d0'], ['lilith', 'リリス', '#ff60c0'], ['dragon', '竜', '#ff8a20'], ['mana', 'デーモン', '#a050e0'], ['aqua', '水棲', '#3a7bff'], ['turtle', 'カメ', '#40c0a0']];
const ARMY_RANKS = [[80000, 'SSS'], [35000, 'SS'], [15000, 'S'], [6000, 'A'], [2500, 'B'], [800, 'C'], [0, 'D']];
let hud2T = 0;
function armyPower() {
  let p = 0;
  for (const m of G.monsters) if (!m.dead) { const v = (m.maxHp * 0.5 + m.atk * 10) * (1 + 0.2 * (MONSTERS[m.kind].lvl || 0)) * (m.king ? 2 : 1); if (isFinite(v) && v > 0) p += v; }
  return Math.round(p);
}
function ecoReport(cnt, total) {
  const r = [];
  const liz = G.monsters.filter(m => !m.dead && MONSTERS[m.kind].group === 'lizard');
  const hungry = liz.length && liz.reduce((a, m) => a + m.hunger, 0) / liz.length < 35;
  let manaHi = 0, nutHi = 0;
  for (const row of G.map) for (const t of row) if (t.t === 'soil') { if (t.mp >= 300) manaHi++; if (t.np >= 400) nutHi++; }
  const drown = G.monsters.filter(m => !m.dead && !MONSTERS[m.kind].aquatic && isWater(m.x, m.y)).length;
  if (!total) r.push(['bad', 'ダンジョンに魔物がいません。養分の土を掘って魔物を生み出そう']);
  if (hungry) r.push(['bad', 'トカゲが飢餓状態です！ ムシを繁殖させよ']);
  if (cnt.lizard && !cnt.bug) r.push(['bad', 'ムシが絶滅しています！ 養分Lv2の土を掘ってムシを増やそう']);
  if (total && cnt.moss < 5 && (cnt.bug || cnt.lizard)) r.push(['warn', 'コケが減少中！ 養分を増やそう']);
  for (const [g, nm] of ECO_COLS) if ((cnt[g] || 0) >= (CROWD[g] || 999)) r.push(['warn', `${nm}が過密状態！ 繁殖が鈍っている`]);
  if (drown) r.push(['info', `陸の魔物${drown}体が溺れています（溺れると魔分が増える）`]);
  if (manaHi >= 3) r.push(['good', `魔分が濃くなっています！ 500以上でドラゴンが生まれる（濃度300超え ${manaHi}マス）`]);
  if (nutHi >= 3) r.push(['good', `養分が濃縮中！ 掘ると高レベルの魔物が生まれる（${nutHi}マス）`]);
  if (G.eggs.length) r.push(['good', `卵 ${G.eggs.length}個が孵化を待っています`]);
  if (!r.length || (r.length && r.every(x => x[0] === 'good' || x[0] === 'info'))) r.unshift(['good', '生態系は安定しています']);
  return r.slice(0, 2);
}
function renderHud2() {
  const now = performance.now();
  if (now - hud2T < 250) return;
  hud2T = now;
  const cnt = {}; let total = 0;
  for (const m of G.monsters) if (!m.dead) { const g = MONSTERS[m.kind].group; cnt[g] = (cnt[g] || 0) + 1; total++; }
  const pw = armyPower(), rk = (ARMY_RANKS.find(([v]) => pw >= v) || ARMY_RANKS[ARMY_RANKS.length - 1])[1];
  uiTxt($('armyPow'), pw.toLocaleString());   // 発熱対策：変わった時だけ書き換える
  const re = $('armyRank'); uiTxt(re, rk); if (re.className !== 'rk r' + rk) re.className = 'rk r' + rk;
  uiTxt($('armySub'), `魔物 ${total}体 ／ 次のランクまで ${(() => { const i = ARMY_RANKS.findIndex(([, r]) => r === rk); return i > 0 ? (ARMY_RANKS[i - 1][0] - pw).toLocaleString() : '—'; })()}`);
  uiTxt($('ecoTotal'), `（計 ${total}体）`);
  uiHtml($('ecoBar'), total ? ECO_COLS.filter(([g]) => cnt[g]).map(([g, nm, col]) => `<i style="width:${(cnt[g] / total * 100).toFixed(1)}%;background-color:${col}" title="${nm} ${cnt[g]}体"></i>`).join('') : '<i class="empty" style="width:100%"></i>');
  uiHtml($('ecoLegend'), ECO_COLS.filter(([g]) => cnt[g] || ['moss', 'bug', 'lizard', 'aqua'].includes(g)).map(([g, nm, col])   /* 10系統：いない系統は凡例を省く */ => `<span><i style="background:${col}"></i>${nm} ${cnt[g] || 0}${total ? `（${Math.round((cnt[g] || 0) / total * 100)}%）` : ''}</span>`).join(''));
  uiHtml($('ecoReport'), ecoReport(cnt, total).map(([k, t]) => `<span class="${k}">${k === 'bad' ? '⚠' : k === 'warn' ? '△' : k === 'info' ? 'ⓘ' : '◎'} ${t}</span>`).join(''));
}
// ----- 右上：勇者パーティ一覧（リアルタイムHPバー） -----
const hpCol = r => r > 0.5 ? '#40e040' : r > 0.25 ? '#f0d020' : '#f03030';
function heroTag(h) {
  if (h.hp <= 0) return '<em class="dead">撃破済</em>' + (h.boss ? '<em class="boss">BOSS</em>' : '');
  if (h.escaped) return '<em class="esc">生還</em>';
  if (!h.entered) return h.surf && h.surf.ph === 'gate' ? '<em>城内</em>' : h.surf && h.surf.ph === 'home' ? '<em>帰還中</em>' : h.surf ? '<em>進軍中</em>' : '<em>待機</em>';
  if (h.boss && !h.carrying && !(h.help > 0)) return '<em class="boss">BOSS</em>';
  if (h.carrying) return h.tired ? '<em class="c">疲労</em>' : '<em class="c">運搬</em>';
  if (h.help > 0) return '<em class="h">助けて</em>';
  if (h.party && h.party.retreating) return '<em class="r">撤退</em>';
  return '';
}
function statIcons(h) {
  const st = h.st || {}, r = [];
  if (st.sleep > 0) r.push('<i class="si sl">Zzz</i>');
  if (st.burn > 0) r.push('<i class="si bu">炎</i>');
  if (st.slow > 0) r.push('<i class="si sw">鈍</i>');
  if (st.curse > 0) r.push('<i class="si cu">呪</i>');
  if (st.confuse > 0) r.push('<i class="si cf">混</i>');
  if (h.camp) r.push('<i class="si cp">休</i>');
  if (h.stun > 0) r.push('<i class="si st">★</i>');
  return r.join('');
}
let lastHeroKey = '';
function upcomingHeroes() {
  if (G.mode !== 'story' || !(G.phase === 'play' || G.phase === 'prep')) return G.mode === 'endless' && G.phase === 'prep' ? -1 : 0;
  const ws = STAGES[G.stageIdx].waves;
  let n = 0; for (let i = G.waveIdx; i < ws.length; i++) n += ws[i].party.length + DIFF().extra;
  return n;
}
let heroPanelT = 0;
function renderHeroPanel() {
  const now = performance.now(); if (now - heroPanelT < 120) return; heroPanelT = now;
  const bc = document.body.classList; if (bc && bc.contains('fsl') && !bc.contains('sideOpen')) { lastHeroKey = ''; return; }   // 発熱対策：勇者一覧を閉じている間は書き換えない（開いた瞬間に作り直す）
  const ro = G.roster || [];
  const alive = ro.filter(h => h.hp > 0 && !h.escaped).length, up = upcomingHeroes();
  const hh = ro.length ? `勇者：残り <b>${alive}</b> / ${ro.length} 人` : '勇者パーティ'; if ($('heroHead').__h !== hh) { $('heroHead').innerHTML = hh; $('heroHead').__h = hh; }
  const key = ro.map(h => h.uid + heroTag(h) + h.type + h.rank).join('|') + '|' + up;
  if (key !== lastHeroKey) {
    lastHeroKey = key;
    $('heroList').innerHTML = (ro.length ? ro.map((h, i) => `<div class="hr${h.hp <= 0 ? ' gone' : h.escaped ? ' left' : !h.entered ? ' wait' : ''}" data-i="${i}">
        ${iconHTML('hero_' + h.type + '_' + h.rank, 22)}
        <div class="hn"><span class="nm">${h.pname}${heroTag(h)}</span><span class="jb">${RANK_TITLES[h.type][h.rank]}${h.rank ? '（上位職）' : ''}${h.esc ? `・生還${h.esc}回` : ''}</span></div>
        <div class="hv"><span class="hb2"><i></i></span><span class="hp"></span><span class="sts"></span></div></div>`).join('')
      : '<div class="none">侵入者なし</div>') +
      (up > 0 ? `<div class="up">このあと <b>${up}</b> 人が侵入予定</div>` : up < 0 ? '<div class="up">魔王を設置すると勇者が侵入してくる</div>' : '');
    paintIcons($('heroList'));
  }
  $('heroList').querySelectorAll('.hr').forEach(el => {
    const h = ro[+el.dataset.i]; if (!h) return;
    const r = Math.max(0, h.hp / h.maxHp);
    const bar = el.querySelector('.hb2 i'); bar.style.width = (r * 100) + '%'; bar.style.background = h.hp <= 0 ? '#555' : hpCol(r);
    el.querySelector('.hp').textContent = h.hp <= 0 ? '0' : `${Math.ceil(h.hp)}/${h.maxHp}`;
    el.querySelector('.sts').innerHTML = h.hp > 0 ? statIcons(h) : '';
  });
}
// ----- 勇者の詳細ステータス（ツルハシで長押し） -----
function heroActionText(h) {
  if (h.hp <= 0) return '倒れている';
  if (!h.entered) return !h.surf ? '入り口で突入の順番を待っている' : h.surf.ph === 'gate' ? 'お城の中で出撃の準備をしている' : h.surf.ph === 'home' ? '入る前に引き返し、お城へ帰っている' : h.surf.ph === 'down' ? '入り口の階段を下りている' : `地上を進軍中（入り口まであと${Math.max(0, Math.ceil(ENTRANCE.x - h.surf.px / CS))}マス）`;
  if (h.stun > 0) return 'しびれて（すくんで）動けない';
  if (h.st && h.st.confuse > 0) return '混乱して仲間に襲いかかっている！';
  if (h.camp) return '焚き火で休憩中（HP回復中）';
  if (inSteam(h.x, h.y)) return '蒸気で方向感覚を失って迷走中';
  if (isAsleep(h)) return '眠っている';
  if (h.carrying) return h.tired ? '魔王が重くて疲れている（体力が減っていく）' : '魔王を連行中！（入り口へ向かっている）';
  if (h.party && h.party.retreating) return '入り口へ撤退中';
  if (h.fleeing) return '絶体絶命！ 入り口へ逃走中';
  if (h.help > 0) return '仲間に救援を求めている';
  if (h.rescuing && h.rescuing.hp > 0) return `救援に向かっている（${h.rescuing.pname}のもとへ）`;
  if (G.maou.carried) return '魔王を運ぶ仲間を護衛中';
  if (G.rally && !G.mods.noRally) return '魔王の元へ集結中';
  if (G.monsters.some(m => !m.dead && manhattan(m, h) <= (h.range || 1))) return '魔物と交戦中';
  if (h.chest) return '宝箱に引き寄せられている';
  if (h.role === 'healer') return '仲間について回って護衛中';
  if (h.mode === 'bfs') return '最短経路で魔王を目指している';
  if (h.mode === 'tunnel') return '別の通路を探している';
  if (h.role === 'mage') return 'まっすぐな道を選んで探索中';
  if (h.type === 'thief') return '左手法（気まぐれ）で探索中';
  return h.hand === 'right' ? '右手法で探索中' : '左手法で探索中';
}
function openHeroInspect(h) {
  if (G.inspect) closeInspect();
  G.inspectHero = h;   // 本家仕様：調査中も時間は止めない
  renderHeroInspect();
  (tipRefreshing || Sound.play('pikon'));
}
let heroInsT = 0;
function renderHeroInspect() {
  const h = G.inspectHero; if (!h) return;
  const st = h.st || {}, sts = [];
  if (st.sleep > 0) sts.push(`睡眠 ${st.sleep.toFixed(1)}秒`); if (st.burn > 0) sts.push(`炎上 ${st.burn.toFixed(1)}秒`);
  if (st.slow > 0) sts.push(`鈍足 ${st.slow.toFixed(1)}秒`); if (st.curse > 0) sts.push(`呪い ${st.curse.toFixed(1)}秒（攻撃半減）`);
  if (h.stun > 0) sts.push(`しびれ ${h.stun.toFixed(1)}秒`);
  const job = RANK_TITLES[h.type][h.rank] + (h.rank ? '（上位職）' : ''), def = h.def ? `硬い（受けるダメージ×${h.def}）` : h.dodge ? `身軽（${Math.round(h.dodge * 100)}%で回避）` : 'ふつう';
  const pd = h.persona ? HERO_DATA[h.persona - 1] : null;
  inspectEl.innerHTML = `<div class="ih">${iconHTML('hero_' + h.type + '_' + h.rank, 64)}
      <div><b>${h.name}</b><br><small>${job}　Lv${h.rank + 1}${h.esc ? `　生還 ${h.esc}回` : '　生還 0回'}</small></div>
      <button class="ix" data-ins="close">×</button></div>
    <table>
      <tr><td>HP</td><td>${Math.max(0, Math.ceil(h.hp))} / ${h.maxHp} ${bar(h.hp, h.maxHp, hpCol(h.hp / h.maxHp))}</td></tr>
      <tr><td>攻撃力</td><td>${Math.round(h.atk)}${h.role === 'mage' ? `（魔法・射程${h.range || 2}）` : h.role === 'healer' ? `（回復${h.heal}）` : '（物理）'}</td></tr>
      ${h.maxMp > 0 ? `<tr><td>MP</td><td>${Math.max(0, Math.floor(h.mp))} / ${h.maxMp} ${bar(h.mp, h.maxMp, '#4a90ff')}<small>（${mpSkillText(h)}）</small></td></tr>` : ''}
      <tr><td>防御力</td><td>${def}</td></tr>
      <tr><td>移動速度</td><td>${speedLabel(h.moveInt)}</td></tr>
      ${pd ? `<tr><td>${pd.boss ? 'ボス特技' : 'セリフ'}</td><td class="sk">${pd.boss ? BOSS_SKILL_TEXT[h.bossSkill] : '「' + pd.line + '」'}</td></tr>` : ''}
      <tr><td>行動</td><td class="sk">${heroActionText(h)}</td></tr>
      <tr><td>状態異常</td><td>${sts.length ? sts.join('／') : 'なし'}</td></tr>
      <tr><td>特殊能力</td><td>${traitText(h)}${h.cast ? `<br><b style="color:#ffd0ff">詠唱中！ ツルハシで${CAST_HITS}回叩くと中断</b>` : ''}</td></tr>
      <tr><td>生還回数</td><td>${h.esc || 0}回（生還するたびにランクが上がり強くなる）</td></tr>
    </table>
    <div class="ib"><button data-ins="close" class="cl">閉じる</button></div>`;
  paintIcons(inspectEl); inspectEl.classList.add('show');
}


// ----- 流れるコメント（弾幕）：ニコニコ風の多段レーン（画面の上から5%〜55%に6〜12段）。右→左へ同じ速さで流す -----
//  ・視聴者／魔物のコメント＝弾幕レイヤー（準備中は濃く0.95、勇者侵攻中は半透明0.5）
//  ・勇者のセリフ・登場メッセージ＝別枠のテロップ（#heroTelop、常に不透明でくっきり）
let DM_LANES = 11, DM_LH = 24; const DM_SPEED = 75, DM_WAIT = 6;   // コメントの速さ：通常（1.0x）を以前の0.5倍に
let DM_TOP = 8;                                      // fitLayout が更新
const dmMax = () => (G && G.phase === 'prep' ? 11 : G && (G.dmHype > 0 || (G.maou && G.maou.carried)) ? 34 : 22);   // 準備フェーズは控えめ（盤面確認・ツルハシ操作の邪魔をしない）   // 同時に流れる上限：平常22件（15〜25件が絶えず流れる）／盛り上がり時34件（弾幕の嵐）
const dmPhaseAlpha = () => (G && G.phase === 'play' ? 0.5 : 0.95);   // 戦闘中だけ透けさせる
// 文字サイズ（CSSピクセル換算）：通常14px・大きめ17px・特大20px。レーンの高さを超えないように縮める
const dmPx = c => Math.max(10, Math.min(Math.round((c.big === 2 ? 20 : c.big ? 17 : 14) * (HUD.q || 1)), Math.floor(DM_LH * (c.big ? 0.95 : 0.8))));
const dmFont = c => `700 ${dmPx(c)}px "DotGothic16","Hiragino Kaku Gothic ProN","Meiryo","MS Gothic",monospace`;
const DM_OFS8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
// 配列から要素を取り除く（末尾と入れ替えて pop：新しい配列を作らないのでGC負荷が小さい）
function swapRemove(arr, i) { arr[i] = arr[arr.length - 1]; arr.pop(); }
// 角丸の四角（Path2D 相当）
function roundBox(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
// 太い黒縁取り（lineJoin=round・lineWidth=4）→ 塗り。shadowBlur は使わない
function outlineText(text, x, y, color, lw = 4) {
  ctx.lineJoin = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = '#000000'; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y); ctx.lineWidth = 1;
}
// ぼかし無しの8方向の黒縁取り（1〜1.5px）→ 塗り。出現時に1回だけオフスクリーンへ焼き込む
const dmPool = [];
function dmBake(c) {
  ctx.font = dmFont(c);
  const h = DM_LH, o = c.big === 2 ? 1.5 : 1.2;
  c.w = Math.ceil(ctx.measureText(c.text).width) + 8; c.h = h;
  const img = dmPool.pop() || document.createElement('canvas'); img.width = c.w + 6; img.height = h;   // 画面から出たコメントの板を使い回す（幅・高さを決め直すと中身は消える）
  const g2 = img.getContext('2d');
  if (g2 && g2.fillText) {
    g2.font = dmFont(c); g2.textAlign = 'left'; g2.textBaseline = 'middle';
    g2.fillStyle = '#000';
    for (const [dx, dy] of DM_OFS8) g2.fillText(c.text, 3 + dx * o, h / 2 + dy * o);
    g2.fillStyle = c.color; g2.fillText(c.text, 3, h / 2);
    c.img = img;
  }
}
// 空いているレーン（先行コメントの尻尾が画面に入りきった段）からランダムに選ぶ → 上下に散らばる
const dmFree = [];
function dmPlace(c, tail) {
  if (DM.list.length >= dmMax()) return false;
  dmFree.length = 0;
  for (let l = 0; l < DM_LANES; l++) if (tail[l] < cv.lw - 24) dmFree.push(l);
  if (!dmFree.length) return false;
  const l = dmFree[rnd(dmFree.length)];
  c.x = cv.lw + 2 + rnd(30); c.lane = l; tail[l] = c.x + c.w;
  DM.list.push(c);
  return true;
}
const dmTail = [];
function dmUpdate(dt) {
  if (!DM.on) { DM.list.length = 0; DM.queue.length = 0; DM.heroQ.length = 0; DM.monQ.length = 0; telopHide(); return; }
  dmAmbient(dt); emonAmbient(dt);
  const v = DM_SPEED * (DM.speed || 1) * dmMoodSpeed() * dt;   // コメント速度 0.5x〜2.0x（ピンチ時は1.5倍）
  for (let i = DM.list.length - 1; i >= 0; i--) { const c = DM.list[i]; c.x -= v * (c.vk || 1); if (c.x + c.w < -8) { if (c.img && dmPool.length < 48) { dmPool.push(c.img); c.img = null; } swapRemove(DM.list, i); } }
  const now = Date.now() / 1000;
  const expire = q => { for (let i = q.length - 1; i >= 0; i--) if (q[i].t0 && now - q[i].t0 > (q[i].prio ? 40 : q === DM.queue ? DM_WAIT : 12)) q.splice(i, 1); };
  expire(DM.queue); expire(DM.heroQ); expire(DM.monQ);
  dmTail.length = DM_LANES; dmTail.fill(-Infinity);
  let monOn = false;
  for (const c of DM.list) {
    if (c.lane < DM_LANES) dmTail[c.lane] = Math.max(dmTail[c.lane], c.x + c.w);
    if (c.kind === 'mon') monOn = true;
  }
  telopUpdate(dt);                                     // 勇者のセリフは別枠テロップへ
  if (!monOn && DM.monQ.length) { const c = DM.monQ[0]; if (!c.img) dmBake(c); if (dmPlace(c, dmTail)) DM.monQ.shift(); }
  while (DM.queue.length) {
    const c = DM.queue[0]; if (!c.img) dmBake(c);
    c.vk = 0.9 + Math.random() * 0.25;                 // ほんの少し速さをばらつかせて、ニコニコらしい追い越し感
    if (!dmPlace(c, dmTail)) break;
    DM.queue.shift();
  }
}
// 流れるコメントは画面の中央の「円」の中でふわっと消え、円を抜けるとまた現れる（戦闘の真ん中を隠さない）
//  ・円の大きさは画面の短い辺に比例し、ズームしているほど少し大きく（拡大した魔物・勇者を隠さない）
const DM_GAP = { r: 0.30, fade: 0.55, zoomK: 0.35, zMin: 0.85, zMax: 1.45 };
let dmLayer = null, dmMaskKey = '', dmMask = null, dmCirc = null;
function dmLayerCtx() {
  if (typeof document === 'undefined' || !document.createElement) return null;
  if (!dmLayer) { dmLayer = document.createElement('canvas'); dmLayer.ctx = dmLayer.getContext && dmLayer.getContext('2d'); }
  if (!dmLayer.ctx) return null;
  if (dmLayer.width !== cv.width || dmLayer.height !== cv.height) { dmLayer.width = cv.width; dmLayer.height = cv.height; dmMaskKey = ''; }
  const z = (typeof cam !== 'undefined' && (cam.zoom || cam.tz)) || 1;
  const zk = Math.max(DM_GAP.zMin, Math.min(DM_GAP.zMax, 1 + (z - 1) * DM_GAP.zoomK));
  const key = cv.width + 'x' + cv.height + '@' + zk.toFixed(2);
  if (dmMaskKey !== key) {
    const cx = cv.width / 2, cy = cv.height / 2, r0 = Math.min(cv.width, cv.height) * DM_GAP.r * zk, r1 = r0 * (1 + DM_GAP.fade);
    const g = dmLayer.ctx.createRadialGradient(cx, cy, 0, cx, cy, r1);
    const k = r0 / r1;
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(k * 0.85, 'rgba(0,0,0,1)'); g.addColorStop(k, 'rgba(0,0,0,0.85)');
    g.addColorStop(k + (1 - k) * 0.5, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dmMask = g; dmMaskKey = key; dmCirc = { cx, cy, r1 };
  }
  return dmLayer.ctx;
}
function drawDanmaku() {
  if (!DM.on || !DM.list.length) return;
  const a = dmPhaseAlpha();
  const L = dmLayerCtx(), C = dmCirc;
  // 発熱対策：中央の円にかからないコメントは画面に直接描く。円にかかるものだけ別の板に描き、円のまわりの四角だけを抜いて貼る
  const kq = cv.width / Math.max(1, cv.lw);
  const cxl = C ? C.cx / kq : 0, cyl = C ? C.cy / kq : 0, rl = C ? C.r1 / kq : 0;
  const hit = dmHit; hit.length = 0;
  ctx.globalAlpha = a;
  let nEco = 0;
  for (const c of DM.list) {
    if (ECO.on && ++nEco > 18) break;                  // 省エネ：同時に描くコメント数を絞る
    if (c.lane >= DM_LANES) continue;
    const x = Math.round(c.x), y = DM_TOP + c.lane * DM_LH;
    if (!c.img) dmBake(c);
    if (!c.img) continue;
    const x0 = x - 3, x1 = x0 + c.img.width, y1 = y + c.img.height;
    if (L && C && x1 > cxl - rl && x0 < cxl + rl && y1 > cyl - rl && y < cyl + rl) hit.push(c.img, x0, y);
    else ctx.drawImage(c.img, x0, y);
  }
  if (hit.length) {
    let xa = Infinity, xb = -Infinity, ya = Infinity, yb = -Infinity;   // 円にかかるコメント全体を囲む四角（円の外は抜いても変わらない）
    for (let i = 0; i < hit.length; i += 3) { xa = Math.min(xa, hit[i + 1]); xb = Math.max(xb, hit[i + 1] + hit[i].width); ya = Math.min(ya, hit[i + 2]); yb = Math.max(yb, hit[i + 2] + hit[i].height); }
    const bx = Math.max(0, Math.floor(xa * kq) - 2), bx2 = Math.min(cv.width, Math.ceil(xb * kq) + 2);
    const by = Math.max(0, Math.floor(ya * kq) - 2), by2 = Math.min(cv.height, Math.ceil(yb * kq) + 2);
    if (bx2 > bx && by2 > by) {
      L.setTransform(1, 0, 0, 1, 0, 0); L.globalCompositeOperation = 'source-over'; L.globalAlpha = 1; L.clearRect(bx, by, bx2 - bx, by2 - by);
      L.setTransform(ctx.getTransform ? ctx.getTransform() : new DOMMatrix());
      for (let i = 0; i < hit.length; i += 3) L.drawImage(hit[i], hit[i + 1], hit[i + 2]);
      L.setTransform(1, 0, 0, 1, 0, 0); L.globalCompositeOperation = 'destination-out'; L.fillStyle = dmMask; L.fillRect(bx, by, bx2 - bx, by2 - by); L.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.drawImage(dmLayer, bx, by, bx2 - bx, by2 - by, bx / kq, by / kq, (bx2 - bx) / kq, (by2 - by) / kq); ctx.restore();
    }
  }
  ctx.globalAlpha = 1; ctx.lineWidth = 1;
}
const dmHit = [];
// ----- 勇者のセリフ・登場メッセージ：専用テロップ（不透明・濃紺の座布団＋金枠／登場は赤枠） -----
const TELOP = { el: null, cur: null, t: 0 };
function telopEl() {
  if (TELOP.el || !document.createElement || !document.body || !document.body.appendChild) return TELOP.el;
  const el = document.createElement('div'); el.id = 'heroTelop'; el.setAttribute && el.setAttribute('aria-live', 'polite');
  document.body.appendChild(el); TELOP.el = el; return el;
}
function telopHide() { if (TELOP.cur) { TELOP.cur = null; const el = TELOP.el; if (el && el.classList) el.classList.remove('show'); } }
function telopShow(c) {
  const el = telopEl(); TELOP.cur = c;
  const len = (c.text || '').length, busy = DM.heroQ.length > 2 ? 0.6 : 1;
  TELOP.t = Math.max(2.4, Math.min(5.5, 1.6 + len * 0.07)) * busy;
  if (!el || !el.classList) return;
  const big = c.big === 2;
  const esc = s => String(s).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  el.className = big ? 'big' : '';
  el.style.color = c.color || '#FFD700';
  el.innerHTML = `<span class="tl-tag">${big ? '⚔ 登場' : '🗡 勇者'}</span><span class="tl-txt">${esc(c.text)}</span>`;
  void el.offsetWidth; el.classList.add('show'); if (typeof telopPlace === 'function') telopPlace();
}
function telopUpdate(dt) {
  if (TELOP.cur) {
    TELOP.t -= dt;
    if (TELOP.t <= 0) { TELOP.cur = null; if (TELOP.el && TELOP.el.classList) TELOP.el.classList.remove('show'); TELOP.gap = 0.25; }
    return;
  }
  if (TELOP.gap > 0) { TELOP.gap -= dt; return; }
  if (DM.heroQ.length) telopShow(DM.heroQ.shift());
}

// ----- 🔋 省エネモードの状態（描画側からも参照するので最初に定義） -----
const ECO_STORE = 'dungeonEcoSaver_v1', ECO_FRAME = 1000 / 30, RENDER_PIXELS_ECO = 380000;
const ECO = { on: loadJSON(ECO_STORE, false) === true, lastDraw: 0, drawDt: 0, hidden: false, raf: 0, fxPrev: null };

// =====================================================================
//  地上エリアの描画（青空・山並み・お城・草原・入り口の階段）
//   ・静止背景は初回に 640×64 ドットのオフスクリーンCanvasへ1回だけ描き、以後は drawImage 1回で2倍表示
//   ・動くもの（雲・旗・勇者・吹き出し）だけ毎フレーム描く。地上が画面外ならまるごと省略
// =====================================================================
const SKY_DOT = 2;                       // 1ドット＝2px（マップのドット絵と同じ倍率）
let skyCache = null, cloudCache = null;
const skyTop = () => -SKY_ROWS * CS;
// 地上の風景（高精細・写実）：空・遠くの雪山・森の丘・草原・土の道・木・入り口の石門。光は左上から、影は右下へ
const SKY_S = 4;                                     // 1ドット＝4ピクセルで1回だけ描く（ズームしても粗くならない）
const sHs = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const sVn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const A = sHs(ix, iy), B = sHs(ix + 1, iy), C = sHs(ix, iy + 1), D = sHs(ix + 1, iy + 1); return A + (B - A) * fx + (C + (D - C) * fx - (A + (B - A) * fx)) * fy; };
const sFbm = (x, y, o = 4) => { let v = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { v += sVn(x, y) * a; t += a; a *= 0.5; x *= 2.03; y *= 2.03; } return v / t; };
function buildSkyCache() {
  const DW = W * CS / SKY_DOT, DH = SKY_ROWS * CS / SKY_DOT, S = SKY_S, Wc = DW * S, Hc = DH * S, GY = 56;
  const c = document.createElement('canvas'); c.width = Wc; c.height = Hc; const g = c.getContext('2d');
  const X = u => u * S, Y = v => v * S;
  // --- 空：上は深い青、地平線ほど白く霞む。左上に太陽の光 ---
  const sk = g.createLinearGradient(0, 0, 0, Y(GY)); sk.addColorStop(0, '#2a66c8'); sk.addColorStop(0.45, '#5a98e2'); sk.addColorStop(0.8, '#a8cdf0'); sk.addColorStop(1, '#e2eef6');
  g.fillStyle = sk; g.fillRect(0, 0, Wc, Hc);
  const sun = g.createRadialGradient(X(DW * 0.06), Y(4), 0, X(DW * 0.06), Y(4), Y(70)); sun.addColorStop(0, 'rgba(255,250,225,0.75)'); sun.addColorStop(0.25, 'rgba(255,240,200,0.25)'); sun.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = sun; g.fillRect(0, 0, Wc, Hc);
  const im = g.getImageData(0, 0, Wc, Hc), d = im.data;
  const skyAt = (j) => { const k = Math.min(1, j / Y(GY)); return [42 + (226 - 42) * k, 102 + (238 - 102) * k, 200 + (246 - 200) * k]; };
  // --- 遠くの雪山（青く霞む）：尾根のギザギザ、左向きの斜面は明るく右向きは陰る、雪の筋 ---
  const hFar = u => 22 + 9 * Math.sin(u * 0.031) + 6 * Math.sin(u * 0.083 + 1.3) + 3 * Math.sin(u * 0.21) + (1 - Math.abs(2 * sFbm(u * 0.09, 3.3) - 1)) * 5;
  const hMid = u => 10 + 5 * Math.sin(u * 0.05 + 2) + 3 * Math.sin(u * 0.13) + sFbm(u * 0.07, 8.1) * 4;
  for (let i = 0; i < Wc; i++) {
    const u = i / S, hf = hFar(u), slope = (hFar(u + 0.5) - hFar(u - 0.5)), top = GY - hf, hm = hMid(u), mslope = hMid(u + 0.5) - hMid(u - 0.5), mtop = GY - hm;
    for (let j = Math.floor(Y(top)); j < Hc && j < Y(GY); j++) {
      const v = j / S, q = (j * Wc + i) * 4;
      if (v >= mtop) {                                         // 手前の丘：森と草地のまだら、斜面の陰影
        const depth = (v - mtop) / Math.max(1, hm), lit = 0.78 + Math.max(-0.3, Math.min(0.35, mslope * 0.35));
        const forest = sFbm(u * 0.35, v * 0.5 + 20) > 0.52, tex = 0.86 + 0.22 * sFbm(u * 3, v * 3, 3);
        let col = forest ? [44, 96, 52] : [92, 150, 74]; col = col.map(x => x * lit * tex * (0.92 + 0.15 * depth));
        if (forest && sHs(Math.floor(u * 2), Math.floor(v * 2)) > 0.6) col = col.map(x => x * 1.15);   // 木の頭の光
        const sk2 = skyAt(j), haze = 0.16; for (let k = 0; k < 3; k++) d[q + k] = col[k] * (1 - haze) + sk2[k] * haze;
        continue;
      }
      const alt = (v - top) / Math.max(1, hf), lit = 0.72 + Math.max(-0.35, Math.min(0.4, slope * 0.25));
      const rock = 0.8 + 0.3 * sFbm(u * 1.6 + v * 0.8, v * 1.2, 4);
      let col = [118 * lit * rock, 134 * lit * rock, 168 * lit * rock];
      const snowLine = 0.32 + 0.18 * sFbm(u * 0.6, 1.7) - (hf > 30 ? 0.12 : 0);
      if (alt < snowLine && hf > 25) { const sn = alt < snowLine - 0.06 || sFbm(u * 2.5, v * 2.5) > 0.45; if (sn) col = slope >= -0.2 ? [244, 248, 255] : [176, 192, 222]; }
      const sk2 = skyAt(j), haze = 0.42; for (let k = 0; k < 3; k++) d[q + k] = col[k] * (1 - haze) + sk2[k] * haze;
    }
  }
  // --- 草原：なだらかな明暗、草の筋、手前ほど濃い ---
  for (let j = Y(GY); j < Hc; j++) for (let i = 0; i < Wc; i++) {
    const u = i / S, v = j / S, q = (j * Wc + i) * 4, k = (v - GY) / (DH - GY);
    const n = sFbm(u * 0.4, v * 0.9, 3), blade = sHs(Math.floor(i / 2), Math.floor(j / 3)) > 0.7 ? 1.12 : sHs(Math.floor(i / 2) + 5, Math.floor(j / 3)) > 0.82 ? 0.82 : 1;
    const t = (0.82 + 0.3 * n) * blade * (1.08 - k * 0.25);
    d[q] = 86 * t; d[q + 1] = 160 * t; d[q + 2] = 66 * t;
  }
  g.putImageData(im, 0, 0);
  // 丘のすそと草原の境目の霞
  const hz = g.createLinearGradient(0, Y(GY - 3), 0, Y(GY + 1)); hz.addColorStop(0, 'rgba(230,240,245,0)'); hz.addColorStop(1, 'rgba(230,240,245,0.25)'); g.fillStyle = hz; g.fillRect(0, Y(GY - 3), Wc, Y(4));
  // --- 土の道（お城の門 → 入り口）：わだち・小石・ふちの草 ---
  const gateX = CASTLE_GATE_X * 16, entX = ENTRANCE.x * 16, rx0 = Math.min(gateX, entX) - 6, rx1 = Math.max(gateX, entX) + 14;
  const rd = g.createLinearGradient(0, Y(58), 0, Y(62)); rd.addColorStop(0, '#d9bc88'); rd.addColorStop(0.5, '#c9a670'); rd.addColorStop(1, '#a8885a');
  g.fillStyle = rd; g.beginPath(); g.moveTo(X(rx0), Y(58.2)); for (let u = rx0; u <= rx1; u += 2) g.lineTo(X(u), Y(58 + Math.sin(u * 0.2) * 0.25)); for (let u = rx1; u >= rx0; u -= 2) g.lineTo(X(u), Y(62 + Math.sin(u * 0.17) * 0.3)); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(120,90,50,0.45)'; g.lineWidth = S * 0.35; for (const vv of [59.3, 60.8]) { g.beginPath(); g.moveTo(X(rx0 + 2), Y(vv)); g.lineTo(X(rx1 - 2), Y(vv)); g.stroke(); }   // わだち
  for (let u = rx0; u < rx1; u += 1.3) { const r1 = sHs(u, 7); if (r1 < 0.6) continue; g.fillStyle = r1 > 0.85 ? 'rgba(240,225,190,0.9)' : 'rgba(110,85,55,0.7)'; g.fillRect(X(u), Y(58.5 + sHs(u, 3) * 3), S * 0.5, S * 0.35); }
  g.fillStyle = 'rgba(60,110,40,0.5)'; for (let u = rx0; u < rx1; u += 0.7) { g.fillRect(X(u), Y(57.8) + sHs(u, 1) * S, S * 0.25, S * 0.8); g.fillRect(X(u), Y(61.7) + sHs(u, 2) * S, S * 0.25, S * 0.8); }
  // --- 木：葉のかたまりを重ねた丸い樹冠、左上が明るく右下が陰る。地面に右へのびる影 ---
  const tree = (tx, sc = 1) => {
    const baseY = Y(GY + 1.5), R = S * 5.2 * sc, cx = X(tx), cy = baseY - S * 9 * sc;
    g.save(); g.filter = `blur(${S * 0.8}px)`; g.fillStyle = 'rgba(20,50,15,0.38)'; g.beginPath(); g.ellipse(cx + R * 1.1, baseY + S * 0.4, R * 1.5, S * 1.3, 0, 0, 7); g.fill(); g.restore();   // 地面の影
    const tg = g.createLinearGradient(cx - S, 0, cx + S, 0); tg.addColorStop(0, '#8a6038'); tg.addColorStop(1, '#4a2e18'); g.fillStyle = tg; g.fillRect(cx - S * 0.9 * sc, cy, S * 1.8 * sc, baseY - cy);
    for (let k = 0; k < 16; k++) {
      const a = sHs(tx, k) * Math.PI * 2, rr = R * (0.25 + 0.55 * sHs(k, tx)), bx = cx + Math.cos(a) * rr, by = cy + Math.sin(a) * rr * 0.8 - R * 0.15, br = R * (0.35 + 0.25 * sHs(tx + k, 3));
      const lg = g.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br); lg.addColorStop(0, '#8fd06a'); lg.addColorStop(0.55, '#3f8a3a'); lg.addColorStop(1, '#1f4a22');
      g.fillStyle = lg; g.beginPath(); g.arc(bx, by, br, 0, 7); g.fill();
    }
    const sh = g.createRadialGradient(cx - R * 0.4, cy - R * 0.5, R * 0.2, cx, cy, R * 1.25); sh.addColorStop(0, 'rgba(255,255,220,0.12)'); sh.addColorStop(0.6, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,20,0,0.35)');
    g.fillStyle = sh; g.beginPath(); g.arc(cx, cy, R * 1.15, 0, 7); g.fill();
  };
  for (const tx of [22, 48, 70, 230, 262, 286, 372, 410, 452, 498, 540, 586, 620]) if (Math.abs(tx - gateX) > 62 && Math.abs(tx - entX) > 22 && tx < DW - 4) tree(tx, 0.85 + sHs(tx, 9) * 0.3);
  // --- 入り口：切り石の柱と梁、ドクロの飾り、奥へ暗くなる下り階段、右下へ落ちる影 ---
  const ex = entX, ey = 44;
  g.save(); g.filter = `blur(${S * 1.2}px)`; g.fillStyle = 'rgba(15,30,10,0.4)'; g.beginPath(); g.moveTo(X(ex + 24), Y(GY)); g.lineTo(X(ex + 34), Y(GY + 2.5)); g.lineTo(X(ex + 2), Y(GY + 2.5)); g.lineTo(X(ex - 6), Y(GY)); g.fill(); g.restore();
  const stoneBlock = (u0, v0, w, h, seed, side) => {
    for (let vv = v0; vv < v0 + h; vv += 2) for (let uu = u0 + ((vv - v0) / 2 % 2) * 1.5 - 1.5; uu < u0 + w; uu += 3) {
      const x0 = Math.max(u0, uu), x1 = Math.min(u0 + w, uu + 3), y1 = Math.min(v0 + h, vv + 2); if (x1 <= x0) continue;
      const t = 0.82 + 0.25 * sHs(Math.floor(uu * 3) + seed, Math.floor(vv)), base = side ? 0.72 : 1;
      const gr = g.createLinearGradient(0, Y(vv), 0, Y(y1)); gr.addColorStop(0, `rgb(${[168, 164, 156].map(c => Math.round(c * t * base * 1.08))})`); gr.addColorStop(1, `rgb(${[168, 164, 156].map(c => Math.round(c * t * base * 0.82))})`);
      g.fillStyle = gr; g.fillRect(X(x0) + 1, Y(vv) + 1, X(x1 - x0) - 2, Y(y1 - vv) - 2);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(X(x0) + 1, Y(vv) + 1, X(x1 - x0) - 2, S * 0.3);
    }
    g.fillStyle = 'rgba(40,36,34,0.55)';   // 目地
  };
  g.fillStyle = '#4a4440'; g.fillRect(X(ex - 8), Y(ey), X(6), Y(DH - ey)); g.fillRect(X(ex + 18), Y(ey), X(6), Y(DH - ey));
  stoneBlock(ex - 8, ey, 6, DH - ey, 1, false); stoneBlock(ex + 18, ey, 6, DH - ey, 2, true);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(X(ex - 2.5), Y(ey), S * 0.5, Y(DH - ey)); g.fillRect(X(ex + 22.5), Y(ey), S * 1.5, Y(DH - ey));
  // 階段の穴：奥ほど暗く、段の縁だけ光る
  const hole = g.createLinearGradient(0, Y(ey + 1), 0, Y(DH)); hole.addColorStop(0, '#060404'); hole.addColorStop(1, '#1c140e'); g.fillStyle = hole; g.fillRect(X(ex - 2), Y(ey + 1), X(20), Y(DH - ey - 1));
  [[50, 18], [54, 16], [58, 14], [62, 12]].forEach(([vv, w], i) => { const k = 1 - i * 0.2; g.fillStyle = `rgb(${Math.round(110 * k)},${Math.round(104 * k)},${Math.round(98 * k)})`; g.fillRect(X(ex + 8 - w / 2), Y(vv), X(w), Y(2)); g.fillStyle = `rgba(255,240,220,${0.35 * k})`; g.fillRect(X(ex + 8 - w / 2), Y(vv), X(w), S * 0.35); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(X(ex + 8 - w / 2), Y(vv + 1.6), X(w), S * 0.4); });
  const inner = g.createLinearGradient(X(ex - 2), 0, X(ex + 4), 0); inner.addColorStop(0, 'rgba(0,0,0,0.6)'); inner.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = inner; g.fillRect(X(ex - 2), Y(ey + 1), X(6), Y(DH - ey));
  // 梁（まぐさ石）とドクロ
  stoneBlock(ex - 10, ey - 5, 36, 5, 3, false);
  g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(X(ex - 10), Y(ey - 5), X(36), S * 0.4); g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(X(ex - 10), Y(ey) - S * 0.5, X(36), S * 0.6);
  const sk3 = g.createRadialGradient(X(ex + 7.5), Y(ey - 3.2), S * 0.3, X(ex + 8), Y(ey - 2.5), S * 2.6); sk3.addColorStop(0, '#fffaf0'); sk3.addColorStop(1, '#b8b0a0');
  g.fillStyle = sk3; g.beginPath(); g.ellipse(X(ex + 8), Y(ey - 2.6), S * 2.4, S * 2.1, 0, 0, 7); g.fill();
  g.fillStyle = '#2a2020'; g.beginPath(); g.arc(X(ex + 7), Y(ey - 2.8), S * 0.6, 0, 7); g.arc(X(ex + 9), Y(ey - 2.8), S * 0.6, 0, 7); g.fill(); g.fillRect(X(ex + 7.6), Y(ey - 1.6), S * 0.8, S * 0.5);
  // 柱の足もとの苔と接地の影
  g.fillStyle = 'rgba(70,120,50,0.55)'; for (let k = 0; k < 20; k++) { const uu = (k % 2 ? ex + 18 : ex - 8) + sHs(k, 4) * 6; g.beginPath(); g.arc(X(uu), Y(DH - 0.5 - sHs(k, 5) * 2), S * (0.4 + sHs(k, 6) * 0.5), 0, 7); g.fill(); }
  return c;
}
// =====================================================================
//  写実的なお城（高精細）：切り石の積み方・丸い塔の陰影・瓦屋根・窓の灯り・跳ね上げ格子・苔と雨だれ・地面に落ちる影
//   ・地上のドット座標（1ドット＝2px）で門を中心に左右64ドット、高さ64ドットの範囲を、1ドット＝CASTLE_S ピクセルで1回だけ描く
// =====================================================================
const CASTLE_S = 6;
let castleCache = null;
function buildCastleHD() {
  const S = CASTLE_S, DW = 128, DH = 64, GY = 56, Wc = DW * S, Hc = DH * S;
  const c = document.createElement('canvas'); c.width = Wc; c.height = Hc; const g = c.getContext('2d');
  const hs = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const A = hs(ix, iy), B = hs(ix + 1, iy), C = hs(ix, iy + 1), D = hs(ix + 1, iy + 1); return A + (B - A) * fx + (C + (D - C) * fx - (A + (B - A) * fx)) * fy; };
  const fbm = (x, y) => (vn(x, y) * 0.5 + vn(x * 2.1, y * 2.1) * 0.3 + vn(x * 4.3, y * 4.3) * 0.2);
  const TW = [{ uc: -44, roof: [168, 52, 44] }, { uc: 44, roof: [56, 78, 150] }];
  // 形：u＝門からの横位置（ドット）、v＝上からの高さ（ドット）
  const towerBody = (u, v, T) => Math.abs(u - T.uc) <= 8 && v >= 22 && v <= GY;
  const towerMerlon = (u, v, T) => Math.abs(u - T.uc) <= 9 && v >= 19 && v < 22 && (Math.floor((u - T.uc + 9) / 3) % 2 === 0) || (Math.abs(u - T.uc) <= 9 && v >= 21.2 && v < 22);
  const towerRoof = (u, v, T) => v >= 7 && v < 19.5 && Math.abs(u - T.uc) <= 10 * (v - 7) / 12.5;
  const wall = (u, v) => Math.abs(u) <= 36 && v >= 31 && v <= GY;
  const wallMerlon = (u, v) => Math.abs(u) <= 36 && v >= 27.5 && v < 31 && (Math.floor((u + 36) / 4) % 2 === 0 || v >= 30);
  const keep = (u, v) => Math.abs(u) <= 17 && v >= 15 && v < 31;
  const keepMerlon = (u, v) => Math.abs(u) <= 18 && v >= 12.5 && v < 15 && (Math.floor((u + 18) / 3) % 2 === 0 || v >= 14.2);
  const keepRoof = (u, v) => v >= 1.5 && v < 13 && Math.abs(u) <= 16 * (v - 1.5) / 11.5;
  const gate = (u, v) => Math.abs(u) <= 8 && v >= 42 + (Math.abs(u) > 0 ? 8 - Math.sqrt(Math.max(0, 64 - u * u)) : 0) && v <= GY;
  const im = g.createImageData(Wc, Hc), d = im.data;
  const put = (i, col, a = 255) => { d[i] = Math.max(0, Math.min(255, col[0])); d[i + 1] = Math.max(0, Math.min(255, col[1])); d[i + 2] = Math.max(0, Math.min(255, col[2])); d[i + 3] = a; };
  const stoneAt = (u, v, bu, part, dif) => {
    // 切り石：2ドットの段、横4ドット（段ごとに半分ずらす）。石ごとの色むら・目地・面取り・ざらつき
    const row = Math.floor(v / 2), fv = v / 2 - row, off = (row % 2) * 2, bx = (bu + off) / 4, col = Math.floor(bx), fu = bx - col;
    const id = hs(col * 3.1 + part * 17, row * 1.7), tone = 0.82 + id * 0.26, warm = hs(col, row + 9) - 0.5;
    let k = tone;
    const mu = Math.min(fu, 1 - fu) * 4, mv = Math.min(fv, 1 - fv) * 2;               // 目地までの距離（ドット）
    if (mu < 0.16 || mv < 0.14) k *= 0.55;                                              // 目地（モルタルの溝）
    else { if (fv < 0.2) k *= 1.1; if (fv > 0.82) k *= 0.86; if (fu < 0.06) k *= 1.05; }   // 面取り：上は明るく下は陰る
    k *= 0.9 + 0.22 * fbm(u * 2.3 + part, v * 2.3);                                    // ざらつき
    k *= 0.93 + 0.1 * vn(u * 9, v * 9);
    const streak = Math.max(0, fbm(u * 1.7 + 40, v * 0.18) - 0.55) * 1.4;              // 雨だれの黒ずみ
    k *= 1 - streak * 0.5;
    k *= dif;
    k *= v > GY - 4 ? 0.72 + 0.28 * (GY - v) / 4 : 1;                                   // 地面ぎわの陰り
    const moss = Math.max(0, (v - (GY - 6)) / 6) * Math.max(0, fbm(u * 1.3, v * 1.3) - 0.45) * 2.2;
    let r = (176 + warm * 14) * k, gg = (170 + warm * 6) * k, b = (160 - warm * 10) * k;
    r += (70 - r) * moss * 0.6; gg += (100 - gg) * moss * 0.6; b += (52 - b) * moss * 0.6;
    return [r, gg, b];
  };
  const roofAt = (u, v, base, uc, half, v0) => {
    const nx = half > 0 ? Math.max(-1, Math.min(1, (u - uc) / half)) : 0, nz = Math.sqrt(1 - nx * nx);
    const dif = 0.35 + 0.75 * Math.max(0, -0.62 * nx + 0.78 * nz);
    const row = (v - v0) / 1.15, fr = row - Math.floor(row), ang = Math.asin(nx) * 3.2, tile = Math.floor(ang + Math.floor(row) * 0.5), ft = ang + Math.floor(row) * 0.5 - tile;
    let k = dif * (0.86 + 0.2 * hs(tile, Math.floor(row)));
    if (fr > 0.78) k *= 0.62; else if (fr < 0.25) k *= 1.08;                           // 瓦の段の影
    if (ft < 0.06 || ft > 0.94) k *= 0.8;
    k *= 0.9 + 0.18 * vn(u * 6, v * 6);
    const spec = Math.pow(Math.max(0, -0.5 * nx + 0.5), 6) * 60 * (1 - fr);
    return [base[0] * k + spec, base[1] * k + spec, base[2] * k + spec];
  };
  for (let j = 0; j < Hc; j++) for (let i = 0; i < Wc; i++) {
    const u = (i + 0.5) / S - 64, v = (j + 0.5) / S, q = (j * Wc + i) * 4;
    let done = false;
    for (const T of TW) {
      if (towerRoof(u, v, T)) { put(q, roofAt(u, v, T.roof, T.uc, 10 * (v - 7) / 12.5, 7)); done = true; break; }
      if (towerMerlon(u, v, T) || towerBody(u, v, T)) {
        const nx = Math.max(-1, Math.min(1, (u - T.uc) / 9)), nz = Math.sqrt(1 - nx * nx), dif = 0.38 + 0.78 * Math.max(0, -0.62 * nx + 0.78 * nz);
        let col = stoneAt(u, v, Math.asin(nx) * 9 + T.uc, 1 + (T.uc > 0), dif);
        if (v >= 19.5 && v < 23.5 && !towerMerlon(u, v, T)) col = col.map(x => x * 0.55);   // 屋根の下の濃い影
        if (v >= 22 && v < 24.5) col = col.map(x => x * (0.55 + 0.45 * (v - 22) / 2.5));      // 狭間の下の影
        put(q, col); done = true; break;
      }
    }
    if (done) continue;
    if (gate(u, v)) { const k = 0.25 + 0.2 * (1 - Math.abs(u) / 8) * Math.min(1, (v - 42) / 10); put(q, [42 * k * 2, 30 * k * 2, 24 * k * 2]); continue; }
    if (wall(u, v) || wallMerlon(u, v)) {
      let col = stoneAt(u, v, u, 3, 0.95 - Math.max(0, u) * 0.004);
      if (v >= 31 && v < 33.5) col = col.map(x => x * (0.6 + 0.4 * (v - 31) / 2.5));        // 狭間の下の影
      if (Math.abs(u) <= 10 && v >= 39 && v < 42 + (8 - Math.sqrt(Math.max(0, 64 - Math.min(64, u * u)))) && Math.abs(u) > 0) {}
      if (Math.abs(u) < 21 && v < 34 && v >= 31) col = col.map(x => x * 0.82);                // 天守の落とす影
      put(q, col); continue;
    }
    if (keepRoof(u, v)) { put(q, roofAt(u, v, [160, 46, 40], 0, 16 * (v - 1.5) / 11.5, 1.5)); continue; }
    if (keep(u, v) || keepMerlon(u, v)) {
      let col = stoneAt(u, v, u, 4, 0.88 - Math.max(0, u) * 0.006 + (u < -12 ? 0.06 : 0));
      if (v >= 13 && v < 16.5 && !keepMerlon(u, v)) col = col.map(x => x * 0.6);
      if (v >= 15 && v < 17) col = col.map(x => x * (0.6 + 0.4 * (v - 15) / 2));
      put(q, col); continue;
    }
    d[q + 3] = 0;
  }
  g.putImageData(im, 0, 0);
  const X = u => (u + 64) * S, Y = v => v * S;
  // 門：アーチの縁石と跳ね上げ格子・奥の暗がり
  g.save(); g.lineWidth = S * 1.1;
  for (let k = 0; k <= 10; k++) { const a = Math.PI + k / 10 * Math.PI; g.strokeStyle = k % 2 ? '#a8a294' : '#c2bcae'; g.beginPath(); g.arc(X(0), Y(50), S * 8.6, a, a + Math.PI / 10); g.stroke(); }
  g.restore();
  const gg = g.createLinearGradient(0, Y(42), 0, Y(56)); gg.addColorStop(0, 'rgba(0,0,0,0.75)'); gg.addColorStop(1, 'rgba(30,20,14,0.2)');
  g.save(); g.beginPath(); g.moveTo(X(-8), Y(56)); g.lineTo(X(-8), Y(50)); g.arc(X(0), Y(50), S * 8, Math.PI, 0); g.lineTo(X(8), Y(56)); g.closePath(); g.clip();
  g.fillStyle = gg; g.fillRect(X(-8), Y(42), S * 16, S * 14);
  for (let u = -7; u <= 7; u += 2.2) { g.fillStyle = '#2c2a2a'; g.fillRect(X(u) - S * 0.35, Y(42), S * 0.7, S * 9.5); g.fillStyle = 'rgba(200,200,210,0.45)'; g.fillRect(X(u) - S * 0.35, Y(42), S * 0.2, S * 9.5); }
  for (let v = 43.5; v < 52; v += 2.2) { g.fillStyle = '#2c2a2a'; g.fillRect(X(-8), Y(v), S * 16, S * 0.6); g.fillStyle = 'rgba(200,200,210,0.35)'; g.fillRect(X(-8), Y(v), S * 16, S * 0.15); }
  for (let u = -7; u <= 7; u += 2.2) { g.fillStyle = '#5a5a60'; g.beginPath(); g.moveTo(X(u) - S * 0.5, Y(51.5)); g.lineTo(X(u) + S * 0.5, Y(51.5)); g.lineTo(X(u), Y(53)); g.fill(); }   // 格子の先の鉄の歯
  g.restore();
  // 窓：アーチ形の窓枠・暗い室内・天守の中央は暖かい灯り
  const win = (u, v, w, h, lit) => {
    g.fillStyle = '#d8d2c4'; g.beginPath(); g.moveTo(X(u - w / 2 - 0.5), Y(v + h + 0.4)); g.lineTo(X(u - w / 2 - 0.5), Y(v)); g.arc(X(u), Y(v), S * (w / 2 + 0.5), Math.PI, 0); g.lineTo(X(u + w / 2 + 0.5), Y(v + h + 0.4)); g.fill();
    const wg = g.createLinearGradient(0, Y(v - w / 2), 0, Y(v + h)); if (lit) { wg.addColorStop(0, '#ffe9a0'); wg.addColorStop(1, '#d07818'); } else { wg.addColorStop(0, '#141420'); wg.addColorStop(1, '#2a2a3a'); }
    g.fillStyle = wg; g.beginPath(); g.moveTo(X(u - w / 2), Y(v + h)); g.lineTo(X(u - w / 2), Y(v)); g.arc(X(u), Y(v), S * w / 2, Math.PI, 0); g.lineTo(X(u + w / 2), Y(v + h)); g.fill();
    g.fillStyle = lit ? 'rgba(120,60,10,0.7)' : 'rgba(255,255,255,0.12)'; g.fillRect(X(u) - S * 0.15, Y(v - w / 2), S * 0.3, S * (h + w / 2));
    if (lit) { const gl = g.createRadialGradient(X(u), Y(v + h / 2), 0, X(u), Y(v + h / 2), S * 6); gl.addColorStop(0, 'rgba(255,200,90,0.35)'); gl.addColorStop(1, 'rgba(255,200,90,0)'); g.fillStyle = gl; g.fillRect(X(u - 6), Y(v - 6), S * 12, S * 14); }
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(X(u - w / 2 - 0.5), Y(v + h + 0.4), S * (w + 1), S * 0.5);   // 窓台の影
  };
  for (const T of TW) { win(T.uc - 1, 28, 2.2, 3.5, false); win(T.uc - 1, 40, 2.2, 3.5, false); }
  win(-9, 20, 2.6, 4, false); win(9, 20, 2.6, 4, false); win(0, 19.5, 3, 5, true);
  // 垂れ幕：赤い布に金の縁、ひだの陰影
  const banner = (u0) => { const w = 6, h = 11, v0 = 33; const bg = g.createLinearGradient(X(u0), 0, X(u0 + w), 0);
    for (let k = 0; k <= 6; k++) bg.addColorStop(k / 6, k % 2 ? '#8a1424' : '#c42838');
    g.fillStyle = bg; g.beginPath(); g.moveTo(X(u0), Y(v0)); g.lineTo(X(u0 + w), Y(v0)); g.lineTo(X(u0 + w), Y(v0 + h)); g.lineTo(X(u0 + w / 2), Y(v0 + h - 2)); g.lineTo(X(u0), Y(v0 + h)); g.closePath(); g.fill();
    g.strokeStyle = '#e8c050'; g.lineWidth = S * 0.5; g.stroke();
    g.fillStyle = '#f0d060'; g.beginPath(); g.arc(X(u0 + w / 2), Y(v0 + 4), S * 1.4, 0, 7); g.fill(); g.fillStyle = '#8a1424'; g.beginPath(); g.arc(X(u0 + w / 2), Y(v0 + 4), S * 0.7, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(X(u0 + w), Y(v0), S * 0.8, S * (h - 1));
    g.fillStyle = '#5a3a20'; g.fillRect(X(u0 - 0.6), Y(v0 - 0.6), S * (w + 1.2), S * 0.8); };
  banner(-15); banner(9);
  // 地面に落ちる影：お城の形を右へ倒してぼかす（光は左上から）
  const sh = document.createElement('canvas'); sh.width = Wc; sh.height = Hc; const sg = sh.getContext('2d');
  sg.drawImage(c, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#000'; sg.fillRect(0, 0, Wc, Hc);
  g.save(); g.globalCompositeOperation = 'destination-over'; g.globalAlpha = 0.38; g.filter = `blur(${S * 1.2}px)`;
  g.setTransform(1, 0, -0.9, -0.15, 0.9 * Y(GY), Y(GY) * 1.15); g.drawImage(sh, 0, 0);
  g.restore();
  // 接地の影（壁の足もと）
  g.save(); g.globalCompositeOperation = 'destination-over'; const ag = g.createLinearGradient(0, Y(GY), 0, Y(GY + 3)); ag.addColorStop(0, 'rgba(10,20,8,0.55)'); ag.addColorStop(1, 'rgba(10,20,8,0)');
  g.fillStyle = ag; g.fillRect(X(-54), Y(GY), S * 108, S * 3); g.restore();
  return c;
}
// 雲：ふんわりした積雲（上は明るく、下は灰色の陰）
function buildClouds() {
  return [[30, 11], [44, 14], [22, 9]].map(([w, h], idx) => {
    const S = SKY_S, c = document.createElement('canvas'); c.width = (w + 8) * S; c.height = (h + 6) * S; const g = c.getContext('2d');
    const blobs = []; for (let i = 0; i < 14; i++) { const t = i / 13; blobs.push([4 + t * w + (sHs(i, idx) - 0.5) * 4, h * 0.75 - Math.sin(t * Math.PI) * h * 0.45 + (sHs(idx, i) - 0.5) * 2, (2.5 + Math.sin(t * Math.PI) * h * 0.35) * (0.8 + sHs(i + 3, idx) * 0.4)]); }
    g.filter = `blur(${S * 0.9}px)`;
    for (const [x, y, r] of blobs) { g.fillStyle = 'rgba(150,165,190,0.9)'; g.beginPath(); g.arc(x * S + S * 0.8, (y + 1.6) * S, r * S, 0, 7); g.fill(); }
    for (const [x, y, r] of blobs) { const gr = g.createRadialGradient((x - r * 0.35) * S, (y - r * 0.45) * S, 0, x * S, y * S, r * S); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#f2f6fb'); gr.addColorStop(1, '#d6dfea'); g.fillStyle = gr; g.beginPath(); g.arc(x * S, y * S, r * S, 0, 7); g.fill(); }
    c.dw = w + 8; c.dh = h + 6; return c;
  });
}
// ----- 毎フレーム：地上（画面に入っている時だけ） -----
function surfaceVisible() { return cam.y < 0; }
const fitCache = {};
// 小さな絵（影・★◆の印）を今の倍率で1枚に描いておき、等倍で貼る。(x,y)が中心、rx・ryは余白込みの半分の大きさ
const stampC = new Map(); let stampK = 0;
function stamp(key, x, y, rx, ry, paint, snap) {   // snap：画面の点にぴったり合わせる（文字の印をぼかさない）
  if (!ctx.getTransform) return false;
  const T = ctx.getTransform(), k = T.a; if (T.b || T.c || k !== T.d || !(k > 0.2 && k < 12)) return false;
  if (stampK !== k && stampC.size > 160) stampC.clear(); stampK = k;
  const id = key + '@' + k.toFixed(3); let c = stampC.get(id);
  if (!c) { if (stampC.size > 400) stampC.clear();
    const hw = Math.ceil(rx * k) + 1, hh = Math.ceil(ry * k) + 1; c = newCv(hw * 2, hh * 2); const g = jaCtx(c.getContext('2d')); g.setTransform(k, 0, 0, k, hw, hh); paint(g); c.hw = hw / k; c.hh = hh / k; stampC.set(id, c); }
  if (snap) { x = (Math.round(x * k + T.e) - T.e) / k; y = (Math.round(y * k + T.f) - T.f) / k; }
  const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = !snap; ctx.imageSmoothingQuality = 'low'; ctx.drawImage(c, x - c.hw, y - c.hh, c.hw * 2, c.hh * 2); ctx.imageSmoothingEnabled = sm; return true;
}
function fitImg(name, im, x, y, w, h) {                // 大きな絵を今の倍率に縮めて取っておき、等倍で貼る（なめらかな縮小を毎コマやり直さない）
  if (!BK.on || (ctx !== mainCtx && ctx !== BK.g && ctx !== BK.zg) || !ctx.getTransform) return false;
  const T = ctx.getTransform(), dw = w * T.a, dh = h * T.d, dx = x * T.a + T.e, dy = y * T.d + T.f, it = v => Math.abs(v - Math.round(v)) < 1e-3;
  if (!it(dw) || !it(dh) || !it(dx) || !it(dy) || dw * dh > 3e6) return false;
  let c = fitCache[name]; if (!c) c = fitCache[name] = { cv: newCv(1, 1), k: '' }; const k = Math.round(dw) + 'x' + Math.round(dh);
  if (c.k !== k) { c.k = k; c.cv.width = Math.round(dw); c.cv.height = Math.round(dh); const g = c.cv.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.cv.width, c.cv.height); }
  const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false; ctx.drawImage(c.cv, x, y, w, h); ctx.imageSmoothingEnabled = sm; return true;
}
function drawSurface() {
  if (!surfaceVisible()) return;
  if (!skyCache) { skyCache = buildSkyCache(); cloudCache = buildClouds(); }
  const top = skyTop(), WW = W * CS;
  if (!fitImg('sky', skyCache, 0, top, WW, SKY_ROWS * CS)) { const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(skyCache, 0, top, WW, SKY_ROWS * CS); ctx.imageSmoothingEnabled = sm; }
  const edge = cam.x < 0 || cam.x + viewW() > WW; if (edge) { ctx.save(); ctx.beginPath(); ctx.rect(0, top, WW, SKY_ROWS * CS); ctx.clip(); }   // 大きく縮めた時、雲や天気が世界の外（黒い所）へはみ出さないように
  if (!ECO.on) drawWeatherSky(top);                     // 天候（雨・日照り・赤い月）／省エネ時は省略
  // 流れる雲（省エネ時は止める）
  const clouds = [[0, 6, 7], [1, 1, 11], [2, 14, 5], [0, 20, 9], [1, 9, 6], [2, 3, 13]];
  clouds.forEach(([k, dy, v], i) => {
    const im = cloudCache[k], w = (im.dw || im.width) * SKY_DOT, span = WW + w + 200;
    const x = ((i * 397 + (ECO.on ? 0 : animClock) * v * 3) % span) - w - 100;
    { const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true; ctx.drawImage(im, x, top + dy * SKY_DOT, w, (im.dh || im.height) * SKY_DOT); ctx.imageSmoothingEnabled = sm; }
  });
  if (edge) ctx.restore();
  if (!castleCache) castleCache = buildCastleHD();
  if (!fitImg('castle', castleCache, (CASTLE_GATE_X * 16 - 64) * SKY_DOT, top, 128 * SKY_DOT, 64 * SKY_DOT)) { const sm = ctx.imageSmoothingEnabled, q = ctx.imageSmoothingQuality; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(castleCache, (CASTLE_GATE_X * 16 - 64) * SKY_DOT, top, 128 * SKY_DOT, 64 * SKY_DOT); ctx.imageSmoothingEnabled = sm; ctx.imageSmoothingQuality = q; }   // 写実的なお城
  // はためく旗（左右の塔）
  const gx = CASTLE_GATE_X * 16;
  [[gx - 44, '#ffd040', '#d03a3a'], [gx + 44, '#ffffff', '#3a5ad0']].forEach(([px, c1, c2], i) => {
    const X = px * SKY_DOT, Y = top + 1 * SKY_DOT;
    ctx.fillStyle = "#5a4030"; ctx.fillRect(X, Y, SKY_DOT, 7 * SKY_DOT);
    for (let c = 0; c < 9; c++) {
      const off = Math.round(Math.sin(animClock * 7 + c * 0.9 + i) * 1.2);
      ctx.fillStyle = c < 2 ? c2 : (c % 3 === 0 ? c2 : c1);
      ctx.fillRect(X + (c + 1) * SKY_DOT, Y + (1 + off) * SKY_DOT, SKY_DOT, 4 * SKY_DOT);
    }
  });
  // 勇者（進軍・階段・帰還）
  for (const p of G.parties) for (const h of p.members) if (h.surf && h.surf.ph !== 'gate' && h.surf.ph !== 'gone') drawSurfHero(h, h.surf, h.surf.ph === 'home' ? false : true);
  for (const w of G.walkers || []) drawSurfHero(w, w, false);
}
// 地上の勇者1人（phase: walk/down=入り口へ、up/run/in=お城へ、home=引き返し）
function surfPos(o, s) {
  const base = -CS - 4;
  if (s.ph === 'down') return base + (1 - s.t / SURF_DOWN) * (CS + 6);
  if (s.ph === 'up') return base + (s.t / SURF_UP) * (CS + 6);
  return base;
}
function drawSurfHero(o, s, faceR) {
  const px = Math.round(s.px), py = Math.round(surfPos(o, s));
  const id = 'hero_' + o.type + '_' + (o.rank || 0);
  const moving = s.ph !== 'down' && s.ph !== 'up' ? true : ((s.walk | 0) % 2 === 0);
  const fr = moving ? (((s.walk | 0) % 2) ? FRAME_WALK2 : FRAME_WALK1) : FRAME_IDLE1;
  const bob = moving ? (((s.walk * 2) | 0) % 2) * 2 : 0;
  const stairs = s.ph === 'down' || s.ph === 'up';
  ctx.save();
  ctx.globalAlpha = Math.min(1, s.a ?? 1) * (stairs ? 0.55 + 0.45 * (1 - Math.min(1, (py + CS + 4) / (CS + 6))) : 1);
  if (stairs) { ctx.beginPath(); ctx.rect(px - 20, skyTop(), CS + 40, SKY_ROWS * CS - 1); ctx.clip(); }   // 地面より下は隠れる＝階段を下りていく
  if (o.surfFaceR !== undefined) faceR = o.surfFaceR;
  if (!stairs) {                          // 足もとのやわらかい影（光は左上から → 少し右へ）
    const sg = ctx.createRadialGradient(px + CS / 2 + 3, -4, 1, px + CS / 2 + 3, -4, CS * 0.45); sg.addColorStop(0, 'rgba(10,25,5,0.45)'); sg.addColorStop(1, 'rgba(10,25,5,0)');
    ctx.fillStyle = sg; ctx.save(); ctx.translate(px + CS / 2 + 3, -4); ctx.scale(1, 0.28); ctx.translate(-(px + CS / 2 + 3), 4); ctx.fillRect(px - 8, -4 - CS * 0.45, CS + 22, CS * 0.9); ctx.restore();
  }
  if (o.carrying && !stairs) {            // 走る足もとの土煙
    for (let i = 0; i < 4; i++) { const k = ((s.walk || 0) * 0.7 + i / 4) % 1, r = 2 + k * 5, bx = px + CS / 2 - (faceR ? 1 : -1) * (6 + k * 18); ctx.fillStyle = `rgba(200,175,130,${(0.45 * (1 - k)).toFixed(2)})`; ctx.beginPath(); ctx.arc(bx, -5 - k * 6, r, 0, 7); ctx.fill(); }
  }
  put(charFrame(id, fr), px, py - bob, CS, !faceR);      // ボス勇者も1マス基準の大きさ（王冠のドット絵で区別）
  if (o.carrying) {                       // 魔王を肩に担いで走る：横向きに担がれ、手足をばたつかせて泣いている
    const t = animClock, kick = Math.sin(t * 14) * 0.18, cx = px + CS / 2 + (faceR ? -3 : 3), cy = py - 13 - bob;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate((faceR ? -1 : 1) * (1.35 + kick)); ctx.imageSmoothingEnabled = true;
    const mi = charFrame('maou', ((t * 6) | 0) % 2 ? FRAME_IDLE1 : FRAME_IDLE2); ctx.drawImage(mi, -17, -17, 34, 34); ctx.restore();
    ctx.fillStyle = 'rgba(120,190,255,0.9)';   // 涙のしずく（後ろへ飛び散る）
    for (let i = 0; i < 4; i++) { const k = (t * 1.6 + i / 4) % 1, dx = (faceR ? -1 : 1) * (6 + k * 16), dy = -18 + k * k * 22; ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.ellipse(cx + dx, cy + dy - bob, 1.6, 2.4, 0, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
// ----- 浮かぶ文字（ダメージ・状態・歴戦個体など） -----
// 文字の大きさ：拡大しても巨大にならず、縮小しても読めるように、画面の上では倍率の平方根で変わる
const textK = () => 1 / Math.sqrt(Math.max(0.35, cam.zoom || 1));
const POP_FADE = 0.22, POP_IN = 0.1, POP_NUM = /^[\d,.\-+!]+$/;
function drawPops() {
  const k0 = textK();
  for (const p of G.pops) {
    const fs = p.huge ? 24 : p.big ? 20 : 13;
    if (p.t0 === undefined) {                               // 出た瞬間に1回だけ：同じ場所の言葉と重なるなら上へずらす（数字はそのまま）
      p.t0 = p.t; p.oy = 0; p.w = p.text.length * fs * (POP_NUM.test(p.text) ? 0.6 : 0.95);
      if (!POP_NUM.test(p.text)) for (let n = 0; n < 4; n++) {
        const y = p.y + p.oy, q = G.pops.find(o => o !== p && o.w && o.oy !== undefined && !POP_NUM.test(o.text) && Math.abs(o.x - p.x) < (o.w + p.w) * 0.5 * k0 && Math.abs(o.y + o.oy - y) < fs * 1.1 * k0);
        if (!q) break; p.oy -= fs * 1.15 * k0;
      }
    }
    const age = p.t0 - p.t, k = k0 * (age < POP_IN ? 0.6 + 0.5 * (age / POP_IN) : age < POP_IN * 2 ? 1.1 - 0.1 * ((age - POP_IN) / POP_IN) : 1);   // ぽんっと出る
    ctx.save(); if (p.t < POP_FADE) ctx.globalAlpha = Math.max(0, p.t / POP_FADE);                                                          // すっと消える
    ctx.translate(Math.round(p.x), Math.round(p.y + p.oy)); ctx.scale(k, k); ctx.font = `bold ${fs}px monospace`;
    outlineText(p.text, 0, 0, p.color, p.huge ? 7 : 4); ctx.restore();
  }
}
// ----- 吹き出し（金文字＋黒縁取り、黒い半透明の角丸ボックス＋金の枠） -----
const SAY_FONT = 'bold 12px sans-serif', SAY_MAXW = 210;
function wrapSay(say) {
  if (say.lines) return say.lines;
  ctx.font = SAY_FONT;
  const out = []; let cur = '';
  for (const ch of say.text) { if (ctx.measureText(cur + ch).width > SAY_MAXW && cur) { out.push(cur); cur = ch; } else cur += ch; }
  if (cur) out.push(cur);
  say.lines = out.slice(0, 4);
  if (out.length > 4) say.lines[3] = say.lines[3].slice(0, -1) + '…';
  return say.lines;
}
// 左の道具ボタンの位置（画面の座標→キャンバスの座標）。吹き出しが出ている間だけ、1秒に1回測る
const QKR = { t: -1e9, r: null };
function quickRect() {
  const now = performance.now(); if (now - QKR.t < 1000) return QKR.r;
  QKR.t = now; QKR.r = null; const u = $('hgUra'), e = u && u.classList.contains('show') && u.offsetHeight > u.offsetWidth ? u : $('hgQuick');   // 裏世界では特技のボタン（縦並びの時）
  if (e && e.classList.contains('show')) { const q = e.getBoundingClientRect(); if (q.width > 0) QKR.r = { r: q.right * HUD.q, t: q.top * HUD.q, b: q.bottom * HUD.q }; }
  QKR.low = [];   // 下のパネル（魔物総合力・生態系モニター・お知らせ）。ホロの「画面を広く」の時だけ画面に重なっている
  if (document.body.classList.contains('hgWide')) for (const id of ['hud2', 'logPanel']) { const p = $(id); if (!p || !p.offsetHeight) continue; const q = p.getBoundingClientRect(); if (q.width > 0 && q.top > innerHeight * 0.5) QKR.low.push([q.left * HUD.q, q.top * HUD.q, q.right * HUD.q]); }
  return QKR.r;
}
function drawSayBox(say, cx, headY) {
  if (!say) return;
  const lines = wrapSay(say);
  ctx.font = SAY_FONT;
  const k = textK(), w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 14, h = lines.length * 15 + 10, W2 = w * k, H2 = h * k;   // k：拡大時に巨大にならない大きさ
  let bx = Math.round(cx - W2 / 2), by = Math.round(headY - H2 - 10 * k);
  // 画面の左の道具ボタン（ホロの #hgQuick）と高さが重なる時は、ボタンの右へずらす（セリフが隠れない）
  const qk = quickRect(), vz = viewW() / cv.lw; let lx = cam.x + 4;
  if (qk && (by + H2 + 7 * k - cam.y) / vz > qk.t && (by - cam.y) / vz < qk.b) lx = cam.x + (qk.r + 6) * vz;
  bx = Math.max(lx, Math.min(cam.x + viewW() - W2 - 4, bx));
  if (QKR.low && ctx !== pip.ctx) for (const q of QKR.low) { const l = (bx - cam.x) / vz, rr = (bx + W2 - cam.x) / vz; if (rr > q[0] && l < q[2]) { const lim = cam.y + (q[1] - 4) * vz - H2 - 7 * k, feet = headY + 40; if (by > lim && feet < cam.y + viewH()) by = Math.round(lim); } }   // 下のパネルに隠れるセリフは、パネルのすぐ上に出す
  say.box = [bx, by, W2, H2];
  const tx = Math.max(12, Math.min(w - 12, (cx - bx) / k));          // しっぽは箱の中に収める
  ctx.save();
  ctx.globalAlpha = Math.min(1, say.t / 0.3); ctx.translate(bx, by); ctx.scale(k, k);
  ctx.fillStyle = 'rgba(0,0,0,0.78)'; roundBox(ctx, 0, 0, w, h, 6); ctx.fill();
  ctx.strokeStyle = '#FFD700'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(tx - 5, h); ctx.lineTo(tx, h + 7); ctx.lineTo(tx + 5, h); ctx.closePath(); ctx.fillStyle = 'rgba(0,0,0,0.78)'; ctx.fill();
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#FFE600';
  lines.forEach((l, i) => { const ty = 12 + i * 15; ctx.strokeText(l, 7, ty); ctx.fillText(l, 7, ty); });
  ctx.restore();
}
function drawSays() {
  const vy0 = cam.y - 80, vy1 = cam.y + viewH() + 40;
  for (const p of G.parties) for (const h of p.members) {
    if (!h.say) continue;
    let cx, hy;
    if (h.surf) { if (h.surf.ph === 'gate' || h.surf.ph === 'gone') continue; cx = h.surf.px + CS / 2; hy = surfPos(h, h.surf) - (h.boss ? 10 : 0); }
    else if (h.entered && h.rx !== undefined) { cx = h.rx + CS / 2; hy = h.ry - 8; }
    else continue;
    if (hy < vy0 || hy > vy1) continue;
    drawSayBox(h.say, cx, hy);
  }
  for (const w of G.walkers || []) if (w.say && w.ph !== 'up') drawSayBox(w.say, w.px + CS / 2, surfPos(w, w));
}


// =====================================================================
//  重要イベントのワイプ画面（ピクチャー・イン・ピクチャー）
//   ・画面外（遠方）でイベントが起きたら、画面の右下に約120×90pxのテレビ中継風ワイプを3.5秒スライド表示
//   ・中身はメインと同じ drawWorld() を、描画先・カメラだけ差し替えて現場の周辺3×3マスを拡大描画
//   ・ワイプをタップ（クリック）するとメインカメラが現場へジャンプ
// =====================================================================
const PIP_W = 240, PIP_H = 180, PIP_TIME = 3.5;          // 内部解像度（表示は 120×90 CSS px＝高精細）
const PIP_Z = Math.min(PIP_W, PIP_H) / (3 * CS);         // 3×3マスがちょうど収まる拡大率
const pip = { on: false, t: 0, x: 0, y: 0, follow: null, label: '', kind: '', el: null, cv: null, ctx: null };
function pipInit() {
  if (pip.el || typeof document === 'undefined' || !document.body || !document.body.appendChild) return;
  const el = document.createElement('div'); el.id = 'pip';
  el.innerHTML = '<div class="pip-in"><canvas width="' + PIP_W + '" height="' + PIP_H + '"></canvas></div>';
  document.body.appendChild(el);
  pip.el = el; pip.cv = el.querySelector ? el.querySelector('canvas') : null;
  pip.ctx = pip.cv && pip.cv.getContext ? pip.cv.getContext('2d') : null;
  el.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); pipJump(); });
}
const pipVisibleOnMain = (x, y) => {
  const px = x * CS + CS / 2, py = y * CS + CS / 2, m = CS * 1.5;
  return px > cam.x + m && px < cam.x + viewW() - m && py > cam.y + m && py < cam.y + viewH() - m;
};
// イベント発生（kind: crystal / cast / variant / carry）
function pipEvent(kind, x, y, label, follow) {
  if (!G || (G.phase !== 'play' && G.phase !== 'prep')) return;
  scoopEvent(kind === 'crystal' && /リベンジ/.test(label) ? 'revenge' : kind, x, y, label);   // 新聞のスクープ写真の候補
  if (pipVisibleOnMain(x, y) && kind !== 'crystal') return;   // メイン画面に映っているならワイプは出さない（セーブポイント設置は必ず知らせる）
  pipInit(); if (!pip.el) return;
  if (pip.on && PIP_BIG.has(pip.kind) && !PIP_BIG.has(kind) && pip.t > 1) return;   // 変異・進化の大ワイプ中は小さな知らせで上書きしない
  Object.assign(pip, { on: true, t: PIP_BIG.has(kind) ? 4.5 : PIP_TIME, x, y, follow: follow || null, label, kind, snap: false });
  pip.el.classList.toggle('big', PIP_BIG.has(kind)); pip.el.classList.toggle('fusion', kind === 'fusion');   // 省エネ時はこの瞬間の1コマを静止画で表示
  pipPlace();
  pip.el.classList.remove('show'); void pip.el.offsetWidth; pip.el.classList.add('show');
  Sound.play('alert');
}
// メインのゲーム画面の右下に合わせて置く（スマホで縮小表示されていても約120×90pxのまま）
const PIP_BIG = new Set(['variant', 'evolve', 'fusion', 'demon', 'crystal']);   // セーブポイント設置も大きく知らせる   // 変異・進化・禁断合体・悪魔召喚：2倍の大きさ＋キラキラの枠
function pipPlace() {
  if (!pip.el || !cv.getBoundingClientRect) return;
  const r = cv.getBoundingClientRect(), bigK = pip.el.classList.contains('big') ? (innerHeight < 520 ? 1.5 : 2) : 1, w = 128 * bigK, h = 98 * bigK;
  pip.el.style.setProperty('--pk', bigK);
  const small = r.height < 260;
  // 右下はイベントログ、下は出撃ドックなので、ワイプは上部HUDのすぐ下・右端に置く
  const topPx = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h')) || 40;
  const utB = document.body.classList.contains('ura') && $('uraTop') ? $('uraTop').getBoundingClientRect().bottom : 0;
  // ホロの「画面を広く」では右端にメニューのつまみ（hgDock）があるので、その分だけ左へ（つまみを隠さない）
  const dk = document.body.classList.contains('hgWide') && $('hgDock'), dkL = dk ? dk.getBoundingClientRect().left : 0, dkPad = dk && dkL > 0 && dkL < innerWidth ? innerWidth - dkL + 4 : 0;
  pip.el.style.left = Math.round(small ? r.left + 8 : r.right - w - 8 - dkPad) + 'px';
  // 右上の全画面ボタン（#fsFab）が見えていて横に重なるなら、その下に置く（ボタンを隠さない）
  let fabB = 0; const fb = $('fsFab');
  if (fb && getComputedStyle(fb).display !== 'none') { const q = fb.getBoundingClientRect(), L = small ? r.left + 8 : r.right - w - 8 - dkPad; if (q.bottom > 0 && q.left < L + w && q.right > L) fabB = q.bottom + 6; }
  pip.el.style.top = Math.round(Math.max(small ? r.top + 8 : Math.max(topPx, utB) + 28, fabB)) + 'px';
}
function pipUpdate(dt) {
  if (!pip.on) return;
  pip.t -= dt;
  if (pip.follow && !pip.follow.dead && (pip.follow.hp === undefined || pip.follow.hp > 0)) { pip.x = pip.follow.x; pip.y = pip.follow.y; }
  if (pip.t <= 0) pipHide();
}
function pipHide() {
  pip.on = false;
  if (pip.el) pip.el.classList.remove('show');
}
function pipJump() {
  if (!pip.on) return;
  Sound.play('pikon'); followOff('pip');
  centerOn(pip.x, pip.y, true);
  pipHide();
}
function renderPip() {
  if (!pip.ctx) return;
  const saved = { ctx, w: RV.w, h: RV.h, x: cam.x, y: cam.y, z: cam.zoom, shake: G.shake };
  try {
    ctx = pip.ctx; RV.w = PIP_W; RV.h = PIP_H; cam.zoom = PIP_Z; G.shake = null;
    cam.x = pip.x * CS + CS / 2 - PIP_W / PIP_Z / 2; cam.y = pip.y * CS + CS / 2 - PIP_H / PIP_Z / 2;
    drawWorld(0);
    // テレビ中継風のラベル（黒縁取り文字）と LIVE ランプ
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.62)'; ctx.fillRect(0, PIP_H - 36, PIP_W, 36);
    const fsz = Math.min(22, Math.floor((PIP_W - 12) / Math.max(1, pip.label.length)));   // 長いラベルは文字を小さく
    ctx.font = `bold ${fsz}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 6; ctx.strokeStyle = '#000'; ctx.strokeText(pip.label, PIP_W / 2, PIP_H - 18);
    ctx.fillStyle = pip.kind === 'carry' ? '#ff6060' : '#FFE600'; ctx.fillText(pip.label, PIP_W / 2, PIP_H - 18);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(PIP_W - 66, 6, 60, 22);
    { ctx.fillStyle = `rgba(255,32,48,${(0.6 + 0.4 * Math.sin(animClock * 3)).toFixed(2)})`; ctx.beginPath(); ctx.arc(PIP_W - 54, 17, 6, 0, Math.PI * 2); ctx.fill(); }
    ctx.font = 'bold 15px monospace'; ctx.fillStyle = '#fff'; ctx.fillText('LIVE', PIP_W - 26, 18);
    // 残り時間のバー
    ctx.fillStyle = '#FFD700'; ctx.fillRect(0, 0, Math.round(PIP_W * Math.max(0, pip.t) / PIP_TIME), 4);
  } finally {
    ctx = saved.ctx; RV.w = saved.w; RV.h = saved.h; cam.x = saved.x; cam.y = saved.y; cam.zoom = saved.z; G.shake = saved.shake;
  }
}

// =====================================================================
//  勇者の戦術の描画：セーブクリスタル・光の精霊・詠唱の魔法陣とゲージ・壁掘り・設置ゲージ
// =====================================================================
function gauge(px, py, w, k, col) {
  ctx.fillStyle = '#000'; ctx.fillRect(px - 1, py - 1, w + 2, 6);
  ctx.fillStyle = col; ctx.fillRect(px, py, Math.round(w * Math.max(0, Math.min(1, k))), 4);
}
const r0Revive = k => (G.revives || []).some(o => o.k === k);
function drawTacticsFloor(vis) {
  drawLoot(vis);
  for (const k of G.crystals || []) {
    if (!vis(k)) continue;
    const px = k.x * CS, py = k.y * CS, bob = Math.sin(animClock * 3 + k.phase * 6) * 2;
    if (k.flash > 0) k.flash -= 1 / 60;
    shadow(px, py, 18);
    // キラキラ：床の光の輪・光の柱・大きな後光（遠くからでも分かるように）
    { const t = animClock, pulse = 0.5 + 0.5 * Math.sin(t * 3 + k.phase * 6);
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.25 * pulse; ctx.strokeStyle = '#80e0ff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(px + 16, py + 27, 13 + pulse * 3, 4 + pulse, 0, 0, Math.PI * 2); ctx.stroke();
      const gr = ctx.createLinearGradient(0, py - 40, 0, py + 28); gr.addColorStop(0, 'rgba(160,230,255,0)'); gr.addColorStop(1, 'rgba(160,230,255,0.45)');
      ctx.globalAlpha = 0.6 + 0.3 * pulse; ctx.fillStyle = gr; ctx.fillRect(px + 10, py - 40, 12, 68);
      ctx.globalAlpha = 0.35 + 0.15 * pulse; ctx.drawImage(glow('rgba(110,210,255,1)', 40), px + 16 - 40, py + 10 - 40 + bob);
      ctx.restore(); }
    // 菱形のクリスタル（ドット・台座つき）
    const cx = px + 16, cy = py + 12 + bob;
    ctx.fillStyle = '#5a5a6a'; ctx.fillRect(px + 8, py + 24, 16, 4); ctx.fillStyle = '#8a8a9a'; ctx.fillRect(px + 8, py + 24, 16, 1);
    const col = k.flash > 0 ? '#ffffff' : '#60c8ff';
    ctx.fillStyle = col; for (let i = 0; i < 11; i++) ctx.fillRect(cx - i, cy - 14 + i, i * 2, 1);
    ctx.fillStyle = k.flash > 0 ? '#ffffff' : '#2a70d0'; for (let i = 0; i < 10; i++) ctx.fillRect(cx - 10 + i, cy - 3 + i, (10 - i) * 2, 1);
    ctx.fillStyle = '#e0f8ff'; ctx.fillRect(cx - 4, cy - 10, 2, 6); ctx.fillRect(cx - 2, cy - 12, 2, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(cx, cy - 14, 1, 20);
    if (k.hp < CRYSTAL_HP) { ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - 1, cy - 6, 1, 6); if (k.hp < CRYSTAL_HP - 1) ctx.fillRect(cx + 2, cy - 3, 1, 5); }   // ひび
    for (let i = 0; i < CRYSTAL_HP; i++) { ctx.fillStyle = i < k.hp ? '#80e0ff' : '#333'; ctx.fillRect(px + 7 + i * 7, py + 28, 5, 3); }
    // まわりを回る星のきらめき＋「SAVE」の文字
    for (let i = 0; i < 5; i++) {
      const a = animClock * 1.6 + i * Math.PI * 2 / 5 + k.phase * 6, r = 15 + 3 * Math.sin(animClock * 2 + i), sx = Math.round(cx + Math.cos(a) * r), sy = Math.round(cy - 4 + Math.sin(a) * r * 0.55);
      const tw = (Math.sin(animClock * 6 + i * 1.7) + 1) / 2;
      ctx.globalAlpha = 0.45 + 0.55 * tw; ctx.fillStyle = i % 2 ? '#fff6b0' : '#ffffff';
      ctx.fillRect(sx - 1, sy - 1, 2, 2); if (tw > 0.6) { ctx.fillRect(sx - 3, sy, 6, 1); ctx.fillRect(sx, sy - 3, 1, 6); }
    }
    ctx.globalAlpha = 1;
    if (!r0Revive(k)) { ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; outlineText('SAVE', cx, py - 8 + bob, '#a0ecff'); }
    const r = (G.revives || []).find(o => o.k === k);
    if (r) { ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; outlineText(`復活まで${Math.ceil(r.t)}`, cx, py - 8, '#ff8080'); }
  }
  for (const d of G.decoys || []) {
    if (!vis(d)) continue;
    const px = d.x * CS, py = d.y * CS, bob = Math.sin(animClock * 5 + d.phase * 6) * 3;
    ctx.save(); ctx.globalAlpha = 0.25;
    ctx.drawImage(glow('rgba(255,250,200,0.95)', 20), px + 16 - 20, py + 12 - 20 + bob); ctx.restore();
    const f = ((animClock * 8) | 0) % 2;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(px + 12, py + 8 + bob, 8, 8);
    ctx.fillStyle = '#fff6a0'; ctx.fillRect(px + (f ? 4 : 6), py + 6 + bob, 6, 4); ctx.fillRect(px + (f ? 22 : 20), py + 6 + bob, 6, 4);   // 羽
    ctx.fillStyle = '#4080c0'; ctx.fillRect(px + 14, py + 11 + bob, 1, 1); ctx.fillRect(px + 17, py + 11 + bob, 1, 1);
    drawBar(px, py - 4, d.hp / d.maxHp, '#fff6a0');
  }
}
function drawTacticsTop(vis) {
  for (const h of allHeroes()) {
    if (!vis(h)) continue;
    const px = Math.round(h.rx ?? h.x * CS), py = Math.round(h.ry ?? h.y * CS);
    if (h.cast) {
      const k = 1 - h.cast.t / h.cast.T, R = CAST_RANGE * CS + CS / 2, cx = px + CS / 2, cy = py + CS / 2;
      // 足元の魔法陣（回転）と効果範囲
      ctx.save();
      ctx.globalAlpha = 0.25 + 0.25 * k; ctx.strokeStyle = '#c080ff'; ctx.lineWidth = 2;
      ctx.strokeRect(cx - R, cy - R, R * 2, R * 2);
      ctx.translate(cx, cy + 10); ctx.rotate(animClock * 2); ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#e0b0ff';
      ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i <= 5; i++) { const a = i * Math.PI * 4 / 5; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 15, Math.sin(a) * 15); } ctx.stroke();
      ctx.restore();
      gauge(px, py - 14, CS, k, k > 0.75 ? '#ff4040' : '#c080ff');
      ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      outlineText(h.cast.hits ? `叩け！ ${h.cast.hits}/${CAST_HITS}` : '詠唱中', cx, py - 22, '#ffd0ff');
    }
    if (h.digging) { gauge(px, py - 14, CS, 1 - h.digging.t / h.digging.T, '#e0b060'); }
    if (h.crystalSet) { gauge(px, py - 14, CS, 1 - h.crystalSet.t / CRYSTAL_SET_TIME, '#60c8ff'); }
  }
}

// ----- 新聞のスクープ写真：現場を小さなオフスクリーンCanvasに1枚だけ撮影（ワイプと同じ描画エンジン） -----
const SCOOP_W = 240, SCOOP_H = 168;
let scoopCv = null;
function takeScoop(x, y) {
  if (typeof document === 'undefined' || !document.body || !document.body.appendChild) return;
  if (!scoopCv) { scoopCv = document.createElement('canvas'); scoopCv.width = SCOOP_W; scoopCv.height = SCOOP_H; }
  const g = scoopCv.getContext('2d'); if (!g) return;
  const saved = { ctx, w: RV.w, h: RV.h, x: cam.x, y: cam.y, z: cam.zoom, shake: G.shake }, z = SCOOP_H / (3.6 * CS);
  try {
    ctx = g; RV.w = SCOOP_W; RV.h = SCOOP_H; cam.zoom = z; G.shake = null;
    cam.x = x * CS + CS / 2 - SCOOP_W / z / 2; cam.y = y * CS + CS / 2 - SCOOP_H / z / 2;
    drawWorld(0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 新聞写真らしく：少しセピアがかった網点
    ctx.fillStyle = 'rgba(120,90,40,0.18)'; ctx.fillRect(0, 0, SCOOP_W, SCOOP_H);
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let yy = 0; yy < SCOOP_H; yy += 3) ctx.fillRect(0, yy, SCOOP_W, 1);
    G.news.img = null;                                   // 画像化はリザルト表示時に1回だけ
    G.news.hasShot = true;
  } catch (e) { /* 撮影に失敗してもゲームは続ける */ }
  finally { ctx = saved.ctx; RV.w = saved.w; RV.h = saved.h; cam.x = saved.x; cam.y = saved.y; cam.zoom = saved.z; G.shake = saved.shake; }
}
function scoopDataURL() {
  if (!G.news || !G.news.hasShot || !scoopCv) return '';
  if (!G.news.img) { try { G.news.img = scoopCv.toDataURL('image/png'); } catch (e) { G.news.img = ''; } }
  return G.news.img;
}
// ----- 勇者の落とし物（装備）の描画 -----
function drawLoot(vis) {
  for (const L of G.loot || []) {
    ctx.globalAlpha = 1; if (!vis(L)) continue;
    const px = L.x * CS, py = L.y * CS, bob = Math.sin(animClock * 3 + L.ph) * 2, blink = false;
    if (L.life < 10) ctx.globalAlpha = 0.35 + 0.65 * (L.life / 10);   // 消える前は点滅せず薄くなる
    ctx.save(); ctx.globalAlpha = 0.2; ctx.drawImage(glow('rgba(255,230,140,0.9)', 14), px + 2, py + 6 + bob); ctx.restore();
    const r = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(px + x, py + y + bob, w, h); };
    if (L.type === 'sword') { r(14, 8, 4, 12, '#e8e8f0'); r(14, 8, 2, 12, '#ffffff'); r(10, 20, 12, 3, '#d0a020'); r(14, 23, 4, 5, '#8a5020'); r(17, 12, 3, 2, '#606070'); }
    else if (L.type === 'tome') { r(9, 12, 14, 12, '#6030a0'); r(10, 13, 12, 10, '#8040c0'); r(21, 12, 2, 12, '#f0e8d0'); r(13, 16, 6, 4, '#ffd060'); }
    else if (L.type === 'amulet') { r(15, 8, 2, 6, '#d0a020'); r(11, 14, 10, 10, '#d0a020'); r(13, 16, 6, 6, '#60e0ff'); r(14, 17, 2, 2, '#ffffff'); }
    else if (L.type === 'dagger') { r(15, 9, 3, 10, '#c0c8d0'); r(15, 9, 1, 10, '#ffffff'); r(12, 19, 9, 2, '#806040'); r(15, 21, 3, 5, '#503020'); }
    else { r(10, 10, 12, 14, '#8a8a98'); r(11, 11, 10, 12, '#a8a8b8'); r(15, 11, 2, 12, '#d0a020'); r(18, 14, 3, 3, '#6a6a78'); }
  }
  ctx.globalAlpha = 1;
}


// =====================================================================
//  ブロック質感（高精細ドット絵テクスチャ）
//   ・深さで 赤土 → 茶土 → 岩混じり → 魔界の黒曜石 へ8段階で色が変わる（境目はディザで自然に混ざる）
//   ・通路に面したフチ：上辺のハイライト・下辺の落ち影・垂れ下がる根っこ／小石／苔／魔晶のしずく（オートタイル）
//   ・養分＝緑の胞子・根・葉、魔分＝紫〜青の魔晶石、濃縮＝結晶の輝き＋表面の亀裂
//   ・すべて起動後の最初の描画で 32×32（＋はみ出し）のオフスクリーンCanvasへ作り置きし、毎フレームは drawImage だけ
// =====================================================================
const BLK_BANDS = 8, BLK_VARS = 4, BLK_OVER = 8;           // 深さ8段階×4柄、フチ飾りのはみ出し8px
const BLK_KEYS = [                                          // 上（地表近く）→ 深層
  { b: [138, 74, 44], d: [104, 52, 30], l: [172, 104, 64], g: [92, 40, 24], acc: [196, 130, 80] },     // 赤土
  { b: [112, 76, 46], d: [82, 54, 32], l: [146, 104, 66], g: [70, 44, 26], acc: [170, 132, 90] },      // 茶土
  { b: [92, 84, 80], d: [64, 58, 56], l: [124, 116, 110], g: [52, 48, 46], acc: [150, 146, 140] },     // 岩混じり
  { b: [40, 28, 54], d: [22, 14, 32], l: [76, 52, 104], g: [16, 10, 24], acc: [150, 96, 220] },        // 魔界の黒曜石
];
const ROCK_KEY = { b: [52, 52, 62], d: [30, 30, 38], l: [96, 96, 110], g: [22, 22, 28], acc: [130, 130, 146] };
const hsh = (a, b, c = 0) => { let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const rgbS = (c, k = 1) => `rgb(${Math.max(0, Math.min(255, c[0] * k)) | 0},${Math.max(0, Math.min(255, c[1] * k)) | 0},${Math.max(0, Math.min(255, c[2] * k)) | 0})`;
const mixC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function bandPal(i) {
  const f = i / (BLK_BANDS - 1) * (BLK_KEYS.length - 1), k = Math.min(BLK_KEYS.length - 2, Math.floor(f)), t = f - k;
  const A = BLK_KEYS[k], B = BLK_KEYS[k + 1];
  return { b: mixC(A.b, B.b, t), d: mixC(A.d, B.d, t), l: mixC(A.l, B.l, t), g: mixC(A.g, B.g, t), acc: mixC(A.acc, B.acc, t), deep: f };
}
const newCv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const BLK = { ready: false, soil: [], rock: [], edge: {}, nut: [], mana: [], crack: [] };

// ----- 土ブロックの本体（1ドット＝2px の16×16ドット） -----
function makeBlock(P, seed, isRock) {
  const c = newCv(CS, CS), g = c.getContext('2d');
  const d = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x * 2, y * 2, w * 2, h * 2); };
  g.fillStyle = rgbS(P.b); g.fillRect(0, 0, CS, CS);
  // 地層ノイズ（明暗の粒）
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const r = hsh(x, y, seed);
    if (r < 0.16) d(x, y, rgbS(P.d));
    else if (r > 0.9) d(x, y, rgbS(P.l));
    else if (r > 0.82) d(x, y, rgbS(P.b, 1.08));
  }
  // 地層の筋（横に流れる薄い帯）
  for (let s = 0; s < 2; s++) {
    const sy = 3 + Math.floor(hsh(s, 7, seed) * 11);
    for (let x = 0; x < 16; x++) if (hsh(x, sy, seed + s) > 0.25) d(x, sy, rgbS(P.g));
    for (let x = 0; x < 16; x++) if (hsh(x, sy + 1, seed + s) > 0.7) d(x, sy + 1, rgbS(P.d));
  }
  // 小石（明るい面＋下の影）
  const nPeb = isRock ? 2 : 3 + Math.floor(hsh(3, 3, seed) * 3);
  for (let i = 0; i < nPeb; i++) {
    const x = 1 + Math.floor(hsh(i, 11, seed) * 13), y = 1 + Math.floor(hsh(i, 13, seed) * 13), w = 1 + (hsh(i, 17, seed) > 0.5 ? 1 : 0);
    d(x, y, rgbS(P.acc)); if (w > 1) d(x + 1, y, rgbS(P.acc, 0.9));
    d(x, y + 1, rgbS(P.g), w, 1);
  }
  // 深層：黒曜石のガラス質の反射と紫の微光
  if (P.deep > 2.2) {
    for (let i = 0; i < 2; i++) { const x = Math.floor(hsh(i, 21, seed) * 12), y = Math.floor(hsh(i, 23, seed) * 12); for (let k = 0; k < 4; k++) d(x + k, y + k, 'rgba(200,170,255,0.35)'); }
    for (let i = 0; i < 4; i++) d(Math.floor(hsh(i, 29, seed) * 16), Math.floor(hsh(i, 31, seed) * 16), rgbS(P.acc));
  }
  return c;
}
// ----- フチ飾り（通路に面した辺）：dn=下が通路（天井）／up=上が通路（床）／lf／rt -----
function makeEdge(P, side, seed, isRock) {
  const O = BLK_OVER, c = newCv(CS + (side === 'lf' || side === 'rt' ? 0 : 0), CS + O), g = c.getContext('2d');
  const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const oy = side === 'up' ? O : 0;                       // up は上に8pxはみ出す（草・苔の房）
  const rim = rgbS(P.g, 0.55), lit = rgbS(P.l, 1.12), face = rgbS(P.d), faceD = rgbS(P.d, 0.7);
  if (side === 'dn') {
    r(0, CS - 9, CS, 5, face); r(0, CS - 4, CS, 2, faceD); r(0, CS - 2, CS, 2, rim);   // 落ち影の段（下辺）
    for (let x = 0; x < CS; x += 2) if (hsh(x, 1, seed) > 0.55) r(x, CS - 10, 2, 1, rgbS(P.d, 0.85));
    // 垂れ下がる飾り
    const n = 3 + Math.floor(hsh(2, 2, seed) * 3);
    for (let i = 0; i < n; i++) {
      const x = 2 + Math.floor(hsh(i, 3, seed) * 14) * 2, len = 2 + Math.floor(hsh(i, 5, seed) * (O - 2));
      const kind = P.deep > 2.4 ? 'shard' : P.deep > 1.6 ? 'pebble' : hsh(i, 7, seed) > 0.4 ? 'root' : 'moss';
      if (kind === 'root') { r(x, CS - 2, 2, len, 'rgb(70,44,24)'); if (len > 4) r(x + 2, CS + len - 4, 2, 2, 'rgb(70,44,24)'); r(x, CS + len - 2, 2, 1, 'rgb(110,74,40)'); }
      else if (kind === 'moss') { r(x - 2, CS - 2, 6, 2, 'rgb(70,140,60)'); r(x, CS, 2, Math.min(4, len), 'rgb(90,170,70)'); }
      else if (kind === 'pebble') { r(x, CS - 1, 4, 3, rgbS(P.acc)); r(x, CS + 2, 4, 1, rgbS(P.g)); }
      else { r(x, CS - 2, 2, len, 'rgba(170,110,255,0.85)'); r(x, CS + len - 2, 2, 2, 'rgb(230,200,255)'); }
    }
  } else if (side === 'up') {
    r(0, oy, CS, 2, rim); r(0, oy + 2, CS, 2, lit); r(0, oy + 4, CS, 2, rgbS(P.l, 0.95));   // 光が当たる上辺
    for (let x = 0; x < CS; x += 2) if (hsh(x, 9, seed) > 0.6) r(x, oy + 6, 2, 2, rgbS(P.l, 0.85));
    const n = 2 + Math.floor(hsh(4, 4, seed) * 3);
    for (let i = 0; i < n; i++) {
      const x = 2 + Math.floor(hsh(i, 41, seed) * 13) * 2;
      if (!isRock && P.deep < 1.4) { r(x, oy - 4, 2, 4, 'rgb(84,160,64)'); r(x + 2, oy - 2, 2, 2, 'rgb(120,200,90)'); r(x - 2, oy - 2, 2, 2, 'rgb(70,140,60)'); }   // 苔・草の房
      else if (P.deep > 2.4) { r(x, oy - 4, 2, 4, 'rgba(170,110,255,0.9)'); r(x, oy - 6, 2, 2, 'rgb(230,200,255)'); }       // 魔晶の芽
      else { r(x, oy - 2, 4, 2, rgbS(P.acc)); }                                                                                 // 小石
    }
  } else if (side === 'lf') {
    r(0, 0, 2, CS, rim); r(2, 2, 2, CS - 4, lit);
    for (let y = 4; y < CS - 4; y += 2) if (hsh(3, y, seed) > 0.7) r(4, y, 2, 2, rgbS(P.l, 0.9));
  } else if (side === 'rt') {
    r(CS - 2, 0, 2, CS, rim); r(CS - 4, 2, 2, CS - 4, faceD);
    for (let y = 4; y < CS - 4; y += 2) if (hsh(5, y, seed) > 0.7) r(CS - 6, y, 2, 2, face);
  }
  return c;
}
// ----- 養分（緑の胞子・根・葉）と魔分（紫〜青の魔晶石）、濃縮の亀裂 -----
function makeNut(lv, seed) {
  const c = newCv(CS, CS), g = c.getContext('2d'), r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  if (lv >= 2) { g.fillStyle = `rgba(40,230,120,${0.10 + lv * 0.06})`; g.fillRect(2, 2, CS - 4, CS - 4); }   // うっすら緑に染まる
  const roots = lv;
  for (let i = 0; i < roots; i++) {                          // 根：輪郭つきのエメラルド
    let x = 4 + Math.floor(hsh(i, 1, seed) * 12) * 2, y = 2 + Math.floor(hsh(i, 2, seed) * 4) * 2;
    const len = lv === 1 ? 4 : lv === 2 ? 7 : 11;
    for (let k = 0; k < len; k++) { r(x - 1, y, 4, 2, '#05351a'); r(x, y, 2, 2, lv >= 3 ? '#7dffb0' : '#30e080'); y += 2; if (hsh(i, k, seed) > 0.6) x += hsh(k, i, seed) > 0.5 ? 2 : -2; if (y > CS - 4) break; }
  }
  const sp = lv === 1 ? 3 : lv === 2 ? 6 : 10;               // 胞子（明るい緑の粒・黒縁）
  for (let i = 0; i < sp; i++) { const x = 2 + Math.floor(hsh(i, 51, seed) * 13) * 2, y = 2 + Math.floor(hsh(i, 53, seed) * 13) * 2; r(x - 1, y - 1, 4, 4, '#05351a'); r(x, y, 2, 2, i % 3 ? '#60ff9a' : '#e0ffe8'); }
  const leaves = lv === 1 ? 1 : lv === 2 ? 2 : 3;            // 大きな葉っぱ（黒縁＋明るい葉脈）
  for (let i = 0; i < leaves; i++) {
    const x = 4 + Math.floor(hsh(i, 61, seed) * 8) * 2, y = 6 + Math.floor(hsh(i, 63, seed) * 8) * 2;
    r(x - 1, y - 3, 12, 8, '#05351a'); r(x, y - 2, 10, 6, '#18c060'); r(x + 2, y - 2, 6, 2, '#5cff9a'); r(x + 1, y, 8, 1, '#a0ffc8');
  }
  return c;
}
function makeMana(lv, seed) {
  const c = newCv(CS, CS), g = c.getContext('2d'), r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  if (lv >= 2) { g.fillStyle = `rgba(200,60,255,${0.08 + lv * 0.06})`; g.fillRect(2, 2, CS - 4, CS - 4); }
  const n = lv === 1 ? 1 : lv === 2 ? 2 : 4;
  for (let i = 0; i < n; i++) {
    const x = 4 + Math.floor(hsh(i, 71, seed) * 10) * 2, y = 10 + Math.floor(hsh(i, 73, seed) * 8) * 2, h = 6 + lv * 2 + Math.floor(hsh(i, 75, seed) * 2) * 2;
    const blue = hsh(i, 77, seed) > 0.7;
    const A = blue ? '#5aa0ff' : '#d040ff', B = blue ? '#2a50c0' : '#8a10c0', Lt = blue ? '#d8f0ff' : '#ffb0ff';
    r(x - 3, y - h, 8, h + 3, '#000000');                    // 黒い輪郭
    r(x, y - h - 2, 2, 2, '#000000');
    r(x - 2, y - h + 2, 6, h - 1, A); r(x + 2, y - h + 2, 2, h - 1, B);   // 柱状の結晶（右は影）
    r(x, y - h, 2, 2, Lt); r(x - 2, y - h + 2, 2, Math.max(2, h - 4), Lt);   // マゼンタ紫の明るいハイライト
    r(x - 3, y + 1, 8, 2, 'rgba(20,0,40,0.7)');
  }
  return c;
}
// 水脈ブロック：透き通る水の層・波・気泡（2コマで揺れる）。縁の光沢枠は光の後に描く
function makeVein(frame) {
  const c = newCv(CS, CS), g = c.getContext('2d'), r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  r(2, 2, CS - 4, CS - 4, 'rgba(20,90,180,0.35)');
  for (let x = 2; x < CS - 2; x += 2) { const wy = 10 + Math.round(Math.sin((x + frame * 6) * 0.4) * 2); r(x, wy, 2, CS - 2 - wy, 'rgba(60,170,255,0.75)'); r(x, wy, 2, 2, '#bff4ff'); }
  r(4, 16, CS - 8, 2, 'rgba(255,255,255,0.35)'); r(6, 22, CS - 14, 1, 'rgba(255,255,255,0.25)');   // 波紋
  for (const [bx, by] of frame ? [[8, 24], [20, 19], [14, 14]] : [[10, 20], [22, 24], [16, 26]]) { r(bx, by, 3, 3, '#e8fbff'); r(bx + 1, by + 1, 1, 1, 'rgba(60,170,255,0.8)'); }   // 気泡
  return c;
}
function makeWet() {
  const c = newCv(CS, CS), g = c.getContext('2d'), r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  r(2, 18, CS - 4, CS - 20, 'rgba(70,180,255,0.35)'); for (let x = 4; x < CS - 4; x += 6) r(x, 18, 3, 2, '#9fe8ff');
  for (const [x, y] of [[7, 9], [20, 6], [14, 12], [24, 13]]) { r(x, y, 2, 3, '#7fd8ff'); r(x, y, 2, 1, '#e8fbff'); }   // 水滴
  return c;
}
// 埋蔵物のシンボル（宝箱・化石・卵・封印）
function makeSym(type) {
  const c = newCv(20, 20), g = c.getContext('2d'), r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  if (type === 'chest') { r(1, 6, 18, 12, '#000'); r(2, 7, 16, 10, '#a86020'); r(2, 7, 16, 3, '#d8902c'); r(2, 11, 16, 1, '#5a2a08'); r(8, 9, 4, 5, '#ffd040'); r(9, 11, 2, 2, '#000'); }
  else if (type === 'fossil') { r(2, 8, 16, 4, '#000'); r(3, 9, 14, 2, '#f0e8d0'); r(1, 5, 5, 10, '#000'); r(2, 6, 3, 3, '#f0e8d0'); r(2, 11, 3, 3, '#f0e8d0'); r(14, 5, 5, 10, '#000'); r(15, 6, 3, 3, '#f0e8d0'); r(15, 11, 3, 3, '#f0e8d0'); }
  else if (type === 'egg') { r(5, 2, 10, 16, '#000'); r(6, 4, 8, 13, '#a0ffd8'); r(4, 6, 12, 10, '#000'); r(5, 7, 10, 8, '#a0ffd8'); r(7, 7, 3, 3, '#ffffff'); r(9, 12, 4, 2, '#40c090'); }
  else { r(2, 2, 16, 16, '#000'); r(3, 3, 14, 14, '#ff4060'); r(5, 5, 10, 10, '#300010'); r(9, 4, 2, 12, '#ffd0d8'); r(4, 9, 12, 2, '#ffd0d8'); }
  return c;
}
function makeCrack(level, rgb, seed) {
  const c = newCv(CS, CS), g = c.getContext('2d'), r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  const lines = level + 1;
  for (let i = 0; i < lines; i++) {
    let x = 4 + Math.floor(hsh(i, 81, seed) * 12) * 2, y = 2 + Math.floor(hsh(i, 83, seed) * 4) * 2;
    for (let k = 0; k < 9 + level * 3; k++) {
      r(x, y, 2, 2, 'rgba(10,6,4,0.9)'); r(x + 2, y, 2, 2, `rgba(${rgb},0.85)`);   // 黒い割れ目＋中から漏れる光
      y += 2; if (hsh(k, i, seed) > 0.5) x += hsh(i, k, seed) > 0.5 ? 2 : -2;
      if (y > CS - 4 || x < 2 || x > CS - 6) break;
    }
  }
  return c;
}
function buildBlocks() {
  if (BLK.ready || typeof document === 'undefined') return;
  for (let b = 0; b < BLK_BANDS; b++) {
    const P = bandPal(b);
    BLK.soil[b] = Array.from({ length: BLK_VARS }, (_, v) => makeBlock(P, b * 31 + v * 7 + 1, false));
    for (const s of ['dn', 'up', 'lf', 'rt']) BLK.edge['s' + b + s] = [0, 1].map(v => makeEdge(P, s, b * 17 + v * 5 + 3, false));
  }
  BLK.rock = Array.from({ length: BLK_VARS }, (_, v) => makeBlock({ ...ROCK_KEY, deep: 2 }, 900 + v, true));
  for (const s of ['dn', 'up', 'lf', 'rt']) BLK.edge['r' + s] = [0, 1].map(v => makeEdge({ ...ROCK_KEY, deep: 2 }, s, 950 + v, true));
  for (let lv = 1; lv <= 3; lv++) { BLK.nut[lv] = [0, 1].map(v => makeNut(lv, lv * 13 + v)); BLK.mana[lv] = [0, 1].map(v => makeMana(lv, lv * 19 + v)); }
  BLK.vein = [0, 1].map(makeVein); BLK.wet = makeWet(); BLK.sym = { chest: makeSym('chest'), fossil: makeSym('fossil'), egg: makeSym('egg'), sealed: makeSym('sealed') };
  BLK.crack = { nut: [1, 2].map(l => makeCrack(l, '140,255,120', l * 3)), mana: [1, 2].map(l => makeCrack(l, '210,130,255', l * 5 + 1)) };
  BLK.ready = true;
}
// 深さの段階（境目はマスごとの乱数で混ぜてディザ状に）
const bandOf = (x, y) => Math.max(0, Math.min(BLK_BANDS - 1, Math.floor(y / H * BLK_BANDS + (hsh(x, y, 5) - 0.5) * 0.9)));
const blkVar = (x, y, n) => Math.floor(hsh(x, y, 9) * n);
function drawBlockSoil(t, x, y, px, py) {
  if (typeof isDryTile === 'function' && isDryTile(t)) { ctx.drawImage(dioDry((x * 7 + y * 13) % 6, Math.min(2, Math.floor(y / H * 3))), px, py, CS, CS); dioDetailAt(x, y, px, py); return; }   // 何もない土：乾いたひび割れの土壁
  ctx.drawImage(BLK.soil[bandOf(x, y)][blkVar(x, y, BLK_VARS)], px, py);
}
function drawBlockRes(t, x, y, px, py) {
  if (typeof isDryTile === "function" && isDryTile(t)) return;   // 何も生まれない土は色をつけない
  const nl = lvOfPts(t.np), ml = lvOfPts(t.mp), v = (x + y) & 1;
  const manaRich = ml && t.mp > t.np;   // 多く含んでいる方のブロックになる（同じ量なら養分）
  if (nl && !manaRich) ctx.drawImage(BLK.nut[nl][v], px, py);
  if (manaRich) ctx.drawImage(BLK.mana[ml][v ^ 1], px, py);
  if (typeof drawManaEmblem === 'function') drawManaEmblem(t, px, py);
  // 濃縮：表面に亀裂（濃度300〜599で細い亀裂、600以上で大きな亀裂）
  const top = Math.max(t.np, t.mp);
  if (top > 300) ctx.drawImage(BLK.crack[t.mp > t.np ? 'mana' : 'nut'][top >= 600 ? 1 : 0], px, py);
}
function drawBlockEdges(x, y, kind, up, dn, lf, rt) {
  const pre = kind === 'soil' ? 's' + bandOf(x, y) : 'r', v = (x * 3 + y) & 1, px = x * CS, py = y * CS;
  if (dn) ctx.drawImage(BLK.edge[pre + 'dn'][v], px, py);
  if (up) ctx.drawImage(BLK.edge[pre + 'up'][v], px, py - BLK_OVER);
  if (lf) ctx.drawImage(BLK.edge[pre + 'lf'][v], px, py);
  if (rt) ctx.drawImage(BLK.edge[pre + 'rt'][v], px, py);
}

// 光の後に描く目印：水脈の水色の光沢枠、埋蔵物・封印の点滅オーラ枠とシンボル（暗い土の中でも見逃さない）
function drawBlockMarkers(x0, y0, x1, y1) {
  const blink = 0.55 + 0.45 * Math.sin(animClock * 5);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = G.map[y][x]; if (t.t !== 'soil' || !t.src) continue;   // 埋蔵物・封印の目印は出さない（掘った時に初めて分かる）
    const px = x * CS, py = y * CS;
    if (t.src) {
      ctx.strokeStyle = `rgba(127,232,255,${0.65 + 0.35 * blink})`; ctx.lineWidth = 2; ctx.strokeRect(px + 2, py + 2, CS - 4, CS - 4);
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(px + 4, py + 4, 10, 2); ctx.fillRect(px + 4, py + 4, 2, 6);   // 光沢
    }
    if (t.bury && sealShown(t, x, y)) {
      const col = BURY_TYPES[t.bury].col;
      ctx.globalAlpha = 0.45 + 0.55 * blink; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.strokeRect(px + 1, py + 1, CS - 2, CS - 2);
      ctx.globalAlpha = 0.75 + 0.25 * blink; ctx.drawImage(BLK.sym[t.bury], px + 6, py + 6, 20, 20); ctx.globalAlpha = 1;
    }
  }
  for (const c of G.circles) {                         // 魔法陣：ランク色の点滅枠＋六芒の目印
    if (c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
    const ri = circleRankIdx(c), col = ri >= 0 ? CIRCLE_RANKS[ri].col : '#c040ff', px = c.x * CS, py = c.y * CS;
    ctx.globalAlpha = 0.4 + 0.6 * blink; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.strokeRect(px + 1, py + 1, CS - 2, CS - 2);
    ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + animClock; ctx.lineTo(px + 16 + Math.cos(a) * 6, py + 7 + Math.sin(a) * 3); } ctx.closePath(); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.lineWidth = 1;
}


// =====================================================================
//  水循環・埋蔵物・ツルハシスキン・天候の描画
// =====================================================================
// 蒸気（上昇する白いもや）と水滴（天井から落ちる雨粒）
function drawVaporDrops(vis) {
  for (const v of G.vapor || []) {
    if (!vis(v)) continue;
    const px = v.x * CS, py = v.y * CS, k = (animClock * 1.5 + v.ph) % 1;
    ctx.fillStyle = `rgba(240,245,255,${0.18 + Math.min(0.3, v.a * 0.05)})`;
    ctx.fillRect(px + 6 + Math.sin(animClock * 2 + v.ph) * 3, py + 20 - k * 18, 10, 6);
    ctx.fillRect(px + 14 - Math.sin(animClock * 2 + v.ph) * 3, py + 26 - k * 14, 8, 4);
  }
  for (const d of G.drops || []) {
    if (!vis({ x: d.x, y: d.y0 }) && !vis({ x: d.x, y: d.y1 })) continue;
    const fallT = 0.08 * (d.y1 - d.y0) + 0.17, k = Math.min(1, d.t / fallT);
    const py = (d.y0 + (d.y1 - d.y0 + 0.7) * k) * CS, px = d.x * CS + 15;
    if (k < 1) { ctx.fillStyle = '#9fd8ff'; ctx.fillRect(px, py, 2, 6); ctx.fillStyle = '#ffffff'; ctx.fillRect(px, py, 2, 2); }
    else { ctx.fillStyle = 'rgba(160,215,255,0.8)'; const s = (d.t - fallT) * 40; ctx.fillRect(px - s, d.y1 * CS + 26, 2, 2); ctx.fillRect(px + s, d.y1 * CS + 26, 2, 2); }
  }
}
// 結露した天井の土（下辺に水滴が並ぶ）と、埋蔵物のかすかな光
function drawSoilExtras(t, x, y, px, py) {
  if (t.cond > 0 && isPath(x, y + 1)) {
    const n = Math.min(4, 1 + Math.floor(t.cond / 2));
    ctx.fillStyle = '#7fc8ff';
    for (let i = 0; i < n; i++) { const dx = 4 + ((x * 7 + i * 9) % 22), wob = ((animClock * 2 + i + x) | 0) % 3 === 0 ? 1 : 0; ctx.fillRect(px + dx, py + CS - 2 + wob, 2, 3); }
  }
  if (t.bury === 'sealed') {                           // 封印された異常種：赤く脈打つ封印の紋と鎖
    if (!sealShown(t, x, y)) return;   // 隣（上下左右）が掘られるまでは、ふつうの土に見える
    const pu = Math.sin(animClock * 3 + x + y) * 0.5 + 0.5;
    ctx.save(); ctx.globalAlpha = 0.14 + pu * 0.12; ctx.drawImage(glow('rgba(255,40,80,0.9)', 18), px - 2, py - 2); ctx.restore();
    ctx.strokeStyle = `rgba(255,${60 + pu * 120 | 0},100,0.95)`; ctx.lineWidth = 2; ctx.strokeRect(px + 3, py + 3, CS - 6, CS - 6); ctx.lineWidth = 1;
    ctx.fillStyle = '#ffd0d8'; for (let i = 0; i < 5; i++) { ctx.fillRect(px + 6 + i * 4, py + 6 + i * 4, 3, 3); ctx.fillRect(px + 22 - i * 4, py + 6 + i * 4, 3, 3); }   // 鎖の×印
    return;
  }
  if (t.bury) {
    const b = BURY_TYPES[t.bury], tw = Math.sin(animClock * 2.4 + x * 1.7 + y) * 0.5 + 0.5;
    ctx.globalAlpha = 0.18 + tw * 0.22;
    ctx.fillStyle = b.col; ctx.fillRect(px + 6, py + 6, CS - 12, CS - 12);
    ctx.globalAlpha = 1;
  }
}
// ツルハシのスキン画像（作り置き）：元のドット絵を色替え、ピコピコハンマーは描き起こし
const pickImgCache = {};
function pickImg(id = pickSkin) {
  if (pickImgCache[id]) return pickImgCache[id];
  const base = img('pick');
  if (id === 'wood' || !base) return base;
  const c = document.createElement('canvas'); c.width = 16; c.height = 16; const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  if (id === 'pico') {
    const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    r(7, 6, 2, 9, '#f0d040'); r(7, 6, 1, 9, '#fff080');               // 黄色い柄
    r(2, 1, 12, 6, '#ff3040'); r(2, 1, 12, 1, '#ff9aa0'); r(2, 6, 12, 1, '#a01020');   // 赤いハンマー頭
    r(1, 2, 1, 4, '#ffffff'); r(14, 2, 1, 4, '#ffffff');
  } else {
    g.drawImage(base, 0, 0, 16, 16);
    try {
      const d = g.getImageData(0, 0, 16, 16), a = d.data;
      for (let i = 0; i < a.length; i += 4) {
        if (!a[i + 3]) continue;
        const L = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255;
        const [R, G2, B] = id === 'gold' ? [255 * (0.55 + L * 0.5), 200 * (0.45 + L * 0.6), 60 * (0.3 + L)] : [210 * (0.4 + L * 0.7), 190 * (0.4 + L * 0.6), 255 * (0.5 + L * 0.5)];
        a[i] = Math.min(255, R); a[i + 1] = Math.min(255, G2); a[i + 2] = Math.min(255, B);
      }
      g.putImageData(d, 0, 0);
    } catch (e) { /* 色替えできない環境では元の絵のまま */ }
  }
  return (pickImgCache[id] = c);
}
// 天候：地上の空の色・雨・稲妻・赤い月（地上が映っている時だけ）
function drawWeatherSky(top) {
  const w = G.weather || 'clear'; if (w === 'clear') return;
  const WW = W * CS, HH = SKY_ROWS * CS;
  if (w === 'rain') {
    ctx.fillStyle = 'rgba(40,60,90,0.42)'; ctx.fillRect(0, top, WW, HH);
    ctx.fillStyle = 'rgba(190,220,255,0.75)';
    const x0 = Math.max(0, cam.x - 40), x1 = Math.min(WW, cam.x + viewW() + 40);
    for (let i = 0; i < 70; i++) {
      const sx = x0 + ((i * 97.13 + animClock * 60) % (x1 - x0)), sy = top + ((i * 53.7 + animClock * 420) % HH);
      ctx.fillRect(Math.round(sx - (sy - top) * 0.15), Math.round(sy), 2, 8);
    }
  } else if (w === 'heat') {
    ctx.fillStyle = 'rgba(255,140,30,0.32)'; ctx.fillRect(0, top, WW, HH);
    const sx = cam.x + viewW() * 0.78, sy = top + 26;
    ctx.save(); ctx.globalAlpha = 0.3; ctx.drawImage(glow('rgba(255,220,120,0.9)', 40), sx - 40, sy - 40); ctx.restore();
    ctx.fillStyle = '#fff4c0'; ctx.fillRect(sx - 10, sy - 10, 20, 20); ctx.fillStyle = '#ffd040'; ctx.fillRect(sx - 12, sy - 6, 24, 12); ctx.fillRect(sx - 6, sy - 12, 12, 24);
  } else if (w === 'storm') {
    ctx.fillStyle = 'rgba(70,0,40,0.55)'; ctx.fillRect(0, top, WW, HH);
    const mx = cam.x + viewW() * 0.8, my = top + 28;                        // 赤い月
    ctx.save(); ctx.globalAlpha = 0.28; ctx.drawImage(glow('rgba(255,40,60,0.9)', 36), mx - 36, my - 36); ctx.restore();
    ctx.fillStyle = '#ff3040'; ctx.fillRect(mx - 12, my - 8, 24, 16); ctx.fillRect(mx - 8, my - 12, 16, 24); ctx.fillStyle = '#c01828'; ctx.fillRect(mx + 2, my - 4, 6, 6);
    if (G.bolt > 0) {                                                       // 稲妻
      ctx.fillStyle = `rgba(255,240,255,${G.bolt * 1.6})`; ctx.fillRect(0, top, WW, HH);
      ctx.fillStyle = '#ffffff'; let bx = cam.x + viewW() * 0.35, by = top;
      for (let i = 0; i < 8; i++) { const nx = bx + (((i * 37) % 5) - 2) * 6; ctx.fillRect(Math.min(bx, nx), by, Math.abs(nx - bx) + 3, 16); bx = nx; by += 14; }
    }
  }
}

// =====================================================================
//  ジオラマ質感（見下ろし2Dのまま、3Dジオラマ風の質感に寄せる）
//  ・土の壁：粒・凹凸の陰影・ボロノイのひび・苔の染み／深さで土色→紫がかった岩色へ
//  ・岩盤：割れた石の上面・レンガ積みの側面（ラベンダーグレー）
//  ・通路：明るい石畳（1マス2×2の敷石・目地・石ごとのムラ・ひび）
//  ・通路の上側（北）の壁：手前を向いた壁の「側面」を帯で描き、床に落ち影 → 立体に見える
//  ・壁と通路の境目に太い主線（濃い茶紫）
//  ・魔力鉱脈（魔分Lv3）＝暗い岩肌＋紫の結晶クラスター／養分の鉱脈（養分Lv3）＝暗い緑の岩肌＋緑の結晶
//  ・64pxで作り置きして32マスに貼る（ズームしても細部が見える）。4×4マス周期でつながる模様
// =====================================================================
const DIO = { on: loadJSON('dungeonEcoDiorama_v1', true) !== false, R: 64, P: 4, pat: null, cache: new Map(), side: new Map(), floor: [], xtal: {} };
const DIO_C = {
  soilTop: [0x8e, 0x78, 0x66], soilDeep: [0x62, 0x58, 0x70], nut: [0x76, 0x92, 0x6a], mana: [0x8a, 0x78, 0xb8],
  veinRock: [0x3a, 0x33, 0x46], veinRockG: [0x33, 0x40, 0x2f], src: [0x2c, 0x3e, 0x56],
  rock: [0x7e, 0x78, 0x94], floorA: [0xdd, 0xd4, 0xca], floorB: [0xd0, 0xc6, 0xbc], line: [43, 31, 33],
};
const dioMix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const dioH = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
const dioSS = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const dioMod = (a, n) => ((a % n) + n) % n;
// 周期つきの値ノイズ（4マスでつながる）
function dioVN(px, py, per) {
  const ix = Math.floor(px), iy = Math.floor(py); let fx = px - ix, fy = py - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => dioH(dioMod(a, per), dioMod(b, per));
  const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}
// 土の上面の模様（明るさの倍率と苔の量）を 4×4 マスぶん作り置き
function dioBuildPattern() {
  const R = DIO.R, P = DIO.P, out = [];
  for (let vy = 0; vy < P; vy++) for (let vx = 0; vx < P; vx++) {
    const k = new Float32Array(R * R), m = new Float32Array(R * R);
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const fx = vx + (i + 0.5) / R, fy = vy + (j + 0.5) / R;
      // 粒と小石
      const c10x = Math.floor(fx * 10), c10y = Math.floor(fy * 10), nz = dioH(dioMod(c10x, 40), dioMod(c10y, 40)) - 0.5;
      let v = 1 + nz * 0.2; if (dioH(dioMod(c10x, 40) + 7.3, dioMod(c10y, 40) + 7.3) > 0.92) v *= 0.72; if (dioH(dioMod(c10x, 40) + 3.1, dioMod(c10y, 40) + 3.1) > 0.95) v *= 1.18;
      v *= 1 + (dioH(dioMod(Math.floor(fx * 48), 192), dioMod(Math.floor(fy * 48), 192)) - 0.5) * 0.14;   // ザラつき
      const g0 = dioVN(fx * 6, fy * 6, 24), gx = dioVN(fx * 6 + 0.12, fy * 6, 24) - g0, gy = dioVN(fx * 6, fy * 6 + 0.12, 24) - g0;
      v *= Math.max(0.78, Math.min(1.22, 1 + (gy - gx) * 2.6));                                        // 凹凸の陰影
      v *= 0.9 + 0.2 * dioVN(fx * 2 + 17, fy * 2 + 17, 8);                                               // 大きなムラ
      // ひび割れ（ボロノイの境目）
      const qx = fx * 3, qy = fy * 3, idx = Math.floor(qx), idy = Math.floor(qy); let d1 = 9, d2 = 9, c1x = 0, c1y = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const cx = idx + ox, cy = idy + oy, hx = dioMod(cx, 12), hy = dioMod(cy, 12);
        const ptx = cx + dioH(hx, hy), pty = cy + dioH(hx + 4.1, hy + 4.1), dd = Math.hypot(qx - ptx, qy - pty);
        if (dd < d1) { d2 = d1; d1 = dd; c1x = hx; c1y = hy; } else if (dd < d2) d2 = dd;
      }
      if (dioH(c1x + 9.3, c1y + 9.3) > 0.45) v *= 0.55 + 0.45 * dioSS(0.015, 0.06, d2 - d1);
      k[j * R + i] = v;
      m[j * R + i] = dioSS(0.68, 0.82, dioVN(fx * 3 + 5, fy * 3 + 5, 12)) * 0.45;                    // 苔の染み
    }
    out.push({ k, m });
  }
  DIO.pat = out;
}
function dioCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// 壁の上面（色×模様）
function dioTop(col, vx, vy, brick) {
  const key = (brick ? 'r' : 's') + col.map(v => Math.round(v / 6)).join(',') + ':' + vx + vy;
  let c = DIO.cache.get(key); if (c) return c;
  if (!DIO.pat) dioBuildPattern();
  const R = DIO.R, P = DIO.pat[vy * DIO.P + vx]; c = dioCanvas(R, R);
  const g = c.getContext('2d'), im = g.createImageData(R, R), d = im.data, light = 1.32;
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
    const p = j * R + i; let k = P.k[p], mk = P.m[p];
    if (brick) {   // 岩盤：割れた石（2×2）
      const sx = ((i / R) * 2) % 1, sy = ((j / R) * 2) % 1, sid = Math.floor((i / R) * 2) + Math.floor((j / R) * 2) * 2;
      k = Math.min(sx, sy) < 0.05 ? 0.68 : (0.9 + 0.14 * dioH(vx * 4 + sid, vy * 4 + sid)) * (0.92 + (k - 1) * 0.5 + 0.08); mk *= 0.4;
    }
    let r = col[0] * k * light, gg = col[1] * k * light, b = col[2] * k * light;
    r = r + (r * 0.62 + 5 - r) * mk; gg = gg + (gg * 0.95 + 13 - gg) * mk; b = b + (b * 0.5 - b) * mk;
    d[p * 4] = Math.min(255, r); d[p * 4 + 1] = Math.min(255, gg); d[p * 4 + 2] = Math.min(255, b); d[p * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  g.strokeStyle = 'rgba(43,31,33,0.55)'; g.lineWidth = 2; g.strokeRect(1, 1, R - 2, R - 2);   // ブロックごとのふち（ジオラマの立方体の線）
  g.strokeStyle = 'rgba(255,245,235,0.10)'; g.lineWidth = 2; g.beginPath(); g.moveTo(3, R - 3); g.lineTo(3, 3); g.lineTo(R - 3, 3); g.stroke();
  DIO.cache.set(key, c);
  if (DIO.cache.size > 900) DIO.cache.delete(DIO.cache.keys().next().value);
  return c;
}
// 手前を向いた壁の側面（通路の上端に帯で描く）：土＝地層、岩盤＝レンガ積み
const DIO_FACE = 12;   // 側面の高さ（マスの 12/32）
function dioSide(col, v, brick) {
  const key = (brick ? 'r' : 's') + col.map(c => Math.round(c / 6)).join(',') + ':' + v;
  let c = DIO.side.get(key); if (c) return c;
  const R = DIO.R, Hh = Math.round(R * DIO_FACE / 32); c = dioCanvas(R, Hh);
  const g = c.getContext('2d'), im = g.createImageData(R, Hh), d = im.data;
  for (let j = 0; j < Hh; j++) for (let i = 0; i < R; i++) {
    const fx = v + (i + 0.5) / R, fy = (j + 0.5) / Hh;   // fy: 0=上（壁の上端）〜1=床
    let k;
    if (brick) {
      const row = Math.floor(fy * 2), bx = (fx * 2 + (row % 2) * 0.5) % 1, by = (fy * 2) % 1;
      k = bx < 0.07 || by < 0.14 ? 0.6 : (0.92 + 0.14 * dioH(row, Math.floor(fx * 2 + (row % 2) * 0.5))) * (1 + (dioH(Math.floor(fx * 10), Math.floor(fy * 10)) - 0.5) * 0.08);
    } else {
      const band = Math.floor(fy * 3.2), nz = dioH(Math.floor(fx * 10), Math.floor(fy * 10) + 3) - 0.5;
      k = (0.86 + 0.16 * dioH(band, Math.floor(fx * 1.5))) * (1 + nz * 0.12); if ((fy * 3.2) % 1 < 0.12) k *= 0.8;
      k *= 1 + (dioH(Math.floor(fx * 48), Math.floor(fy * 24)) - 0.5) * 0.12;
    }
    k *= 0.8 - fy * 0.16;                                  // 手前の面は上面より暗く、床に近いほど陰る
    const mk = brick ? 0 : dioSS(0.5, 0.75, dioVN(fx * 3.1 + 5, fy * 1.2, 12)) * dioSS(0.2, 1, fy) * 0.55;   // 側面の下の方に苔
    let r = col[0] * k, gg = col[1] * k, b = col[2] * k;
    r = r + (r * 0.62 + 5 - r) * mk; gg = gg + (gg * 0.95 + 13 - gg) * mk; b = b + (b * 0.5 - b) * mk;
    const p = (j * R + i) * 4; d[p] = r; d[p + 1] = gg; d[p + 2] = b; d[p + 3] = 255;
  }
  g.putImageData(im, 0, 0); DIO.side.set(key, c);
  return c;
}
// 通路の床：明るい石畳（1マス2×2の敷石・目地・石ごとのムラ・ひび）
function dioFloorTex(par, v) {
  const key = par * 4 + v; if (DIO.floor[key]) return DIO.floor[key];
  const R = DIO.R, c = dioCanvas(R, R), g = c.getContext('2d'), im = g.createImageData(R, R), d = im.data, col = par ? DIO_C.floorA : DIO_C.floorB;
  const vx = v & 1, vy = v >> 1;
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
    const fx = vx + (i + 0.5) / R, fy = vy + (j + 0.5) / R, sx = (fx * 2) % 1, sy = (fy * 2) % 1, idx = Math.floor(fx * 2), idy = Math.floor(fy * 2);
    const nz = dioH(Math.floor(fx * 10), Math.floor(fy * 10)) - 0.5;
    let k;
    if (Math.min(sx, sy) < 0.055) k = 0.66;
    else {
      k = (0.9 + 0.16 * dioH(idx + par * 7, idy)) * (1 + nz * 0.1);
      if (dioH(idx + 11, idy + 11 + par) > 0.8 && Math.abs(sy - 0.3 - sx * 0.4) < 0.025) k *= 0.7;   // ひび
      k *= 1 + (dioH(Math.floor(fx * 48), Math.floor(fy * 48)) - 0.5) * 0.07;
      k *= 0.94 + 0.12 * dioVN(fx * 3, fy * 3, 6);
    }
    const p = (j * R + i) * 4; d[p] = Math.min(255, col[0] * k * 1.04); d[p + 1] = Math.min(255, col[1] * k * 1.04); d[p + 2] = Math.min(255, col[2] * k * 1.04); d[p + 3] = 255;
  }
  g.putImageData(im, 0, 0); DIO.floor[key] = c; return c;
}
// 結晶クラスター（魔力鉱脈＝紫、養分の鉱脈＝緑、水脈＝青）
function dioXtal(kind) {
  if (DIO.xtal[kind]) return DIO.xtal[kind];
  const C = { P: ['#d8b0ff', '#7a48c8', 'rgba(200,140,255,0.8)'], G: ['#b8ff9a', '#3a9a4a', 'rgba(150,255,120,0.75)'], B: ['#b8e8ff', '#3a7ac8', 'rgba(120,200,255,0.8)'] }[kind];
  const c = dioCanvas(64, 64), g = c.getContext('2d');
  g.translate(32, 50);
  const gr = g.createRadialGradient(0, 0, 2, 0, 0, 26); gr.addColorStop(0, C[2]); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(-32, -40, 64, 54);
  g.fillStyle = 'rgba(30,24,40,0.85)'; g.beginPath(); g.ellipse(0, 2, 18, 5, 0, 0, Math.PI * 2); g.fill();
  for (const [bx, h, w, a] of [[-12, 24, 5, -0.42], [11, 22, 5, 0.4], [-3, 38, 7, -0.1], [5, 30, 6, 0.15]]) {
    g.save(); g.translate(bx, 0); g.rotate(a);
    g.fillStyle = C[0]; g.beginPath(); g.moveTo(-w, 0); g.lineTo(-w * 0.9, -h * 0.7); g.lineTo(0, -h); g.lineTo(0, 0); g.fill();
    g.fillStyle = C[1]; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -h); g.lineTo(w * 0.9, -h * 0.7); g.lineTo(w, 0); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -h); g.lineTo(0, -h * 0.3); g.stroke();
    g.strokeStyle = '#1e1828'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-w, 0); g.lineTo(-w * 0.9, -h * 0.7); g.lineTo(0, -h); g.lineTo(w * 0.9, -h * 0.7); g.lineTo(w, 0); g.stroke();
    g.restore();
  }
  DIO.xtal[kind] = c; return c;
}
// 土の色（深さ・養分・魔分）
function dioSoilCol(t, x, y) {
  if (t.src) return DIO_C.src;
  let c = dioMix(DIO_C.soilTop, DIO_C.soilDeep, y / H);
  return c;   // 養分・魔分の色は dioDrawSoil の B案の色で重ねる
}
const DIO_TINT = {
  n: ['rgba(190,240,120,0.42)', 'rgba(90,200,70,0.50)', 'rgba(20,90,30,0.62)'],     // 養分 Lv1 黄緑 → Lv2 緑 → Lv3 深緑
  m: ['rgba(220,190,255,0.42)', 'rgba(160,90,230,0.50)', 'rgba(80,20,140,0.62)'],    // 魔分 Lv1 藤色 → Lv2 紫 → Lv3 濃紫
};
const DIO_WET = { n: ['#a8e060', '#40b040', '#1a6a2a'], m: ['#d8b8ff', '#9a50e0', '#5a1aa0'] };
const DIO_BUB = [[0.5, 0.78, 0.1], [0.28, 0.6, 0.11], [0.7, 0.42, 0.13]];
function dioDrawWet(px, py, nl, ml, x, y) {
  // 水気を含んだ土（B案）：乾いた土の壁の中に、深い青緑の水が溜まって見える。水の高さ＝Lv、泡の色＝養分（緑）／魔分（紫）
  const mana = ml > nl, lv = mana ? ml : nl, S = CS, t = animClock;
  ctx.drawImage(dioDry((x * 7 + y * 13) % 6, Math.min(2, Math.floor(y / H * 3))), px, py, S, S);
  const h = lv ? S * (0.3 + 0.22 * lv) : S * 0.22, top = py + S - h;
  const pts = []; for (let i = 0; i <= 8; i++) { const wx = px + i / 8 * S; pts.push([wx, top + Math.sin(t * 2.4 + wx * 0.35 + y) * 0.8]); }
  const path = new Path2D(); path.moveTo(px, py + S); for (const [X, Y] of pts) path.lineTo(X, Y); path.lineTo(px + S, py + S); path.closePath();
  const gr = ctx.createLinearGradient(0, top, 0, py + S); gr.addColorStop(0, typeof wbCol === 'function' ? wbCol(0, 0) : 'rgba(72,192,202,0.9)'); gr.addColorStop(1, typeof wbCol === 'function' ? wbCol(S * 1.6, 0) : 'rgba(10,66,88,0.97)');
  ctx.fillStyle = gr; ctx.fill(path);
  ctx.save(); ctx.clip(path);
  ctx.globalAlpha = 0.12; ctx.fillStyle = '#d8ffff'; const o = (t * 5 + x * 17) % 40; ctx.beginPath(); ctx.moveTo(px + o - 12, top); ctx.lineTo(px + o - 4, top); ctx.lineTo(px + o - 18, py + S); ctx.lineTo(px + o - 26, py + S); ctx.fill();   // 斜めの反射
  ctx.globalAlpha = 1;
  const P = mana ? DIO_WET.m : DIO_WET.n, bc = lv ? P[Math.min(2, lv - 1)] : '#bff4f8';
  for (let i = 0; i < Math.max(1, lv); i++) {                 // 泡：Lvの数だけ。色で養分（緑）か魔分（紫）かがわかる
    const r1 = dioH(x + i * 3, y + 7), k = (t * (0.22 + r1 * 0.15) + r1 + i * 0.37) % 1, by = py + S - 3 - k * (h - 5), rr = S * (0.07 + 0.03 * i);
    ctx.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 0.95; ctx.fillStyle = bc; ctx.beginPath(); ctx.arc(px + S * (0.25 + 0.25 * i) + Math.sin(t * 3 + i) * 1.2, by, rr, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 0.8; ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(px + S * (0.25 + 0.25 * i) - rr * 0.4, by - rr * 0.5, 1.2, 1.2);
  }
  ctx.globalAlpha = 1; ctx.restore();
  ctx.strokeStyle = 'rgba(190,250,250,0.95)'; ctx.lineWidth = 1.2; ctx.beginPath(); pts.forEach(([X, Y], i) => i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y)); ctx.stroke();   // 水面
  ctx.strokeStyle = 'rgba(95,200,210,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, S - 1, S - 1);   // 水気の土の目印（細い青緑の枠）
  dioDetailAt(x, y, px, py);
}
const dioRockCol = (x, y) => [34, 31, 42];   // 黒い岩盤（側面の色）
const dioVar = (x, y) => [dioMod(x, DIO.P), dioMod(y, DIO.P)];
// ----- 描画（drawTile から呼ぶ） -----
// 何もない土（養分も魔分も0）：色をつけず、カラカラに乾いてひび割れた土壁の質感
function dioDry(v, deep) {
  const key = 'dry' + v + ':' + deep; let c = DIO.cache.get(key); if (c) return c;
  const R = DIO.R; c = dioCanvas(R, R); const g = c.getContext('2d');
  let s = 9301 + v * 49297; const rn = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const top = [168 - deep * 40, 146 - deep * 38, 116 - deep * 34], bot = [138 - deep * 40, 116 - deep * 36, 90 - deep * 30];
  const gr = g.createLinearGradient(0, 0, R, R); gr.addColorStop(0, `rgb(${top})`); gr.addColorStop(1, `rgb(${bot})`); g.fillStyle = gr; g.fillRect(0, 0, R, R);
  for (let i = 0; i < 90; i++) { g.fillStyle = rn() < 0.5 ? 'rgba(255,240,215,0.10)' : 'rgba(60,40,25,0.12)'; g.fillRect(rn() * R, rn() * R, 1 + rn() * 3, 1 + rn() * 2); }   // ざらつき
  // ひび：中心から枝分かれする暗い線（影）＋明るい縁
  const crack = (x, y, a, len, w) => { for (let k = 0; k < len; k++) { const nx = x + Math.cos(a) * 3, ny = y + Math.sin(a) * 3;
      g.strokeStyle = `rgba(45,30,18,${0.75})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      g.strokeStyle = 'rgba(255,235,200,0.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 1, y + 1); g.lineTo(nx + 1, ny + 1); g.stroke();
      x = nx; y = ny; a += (rn() - 0.5) * 0.9; if (rn() < 0.12 && w > 1) crack(x, y, a + (rn() < 0.5 ? 1 : -1) * (0.8 + rn() * 0.6), len - k, Math.max(1, w - 1)); } };
  for (let i = 0; i < 1; i++) crack(R * (0.2 + rn() * 0.6), R * (0.2 + rn() * 0.6), rn() * Math.PI * 2, 4 + (rn() * 5 | 0), 1);   // 乾きの細いひび（岩肌の割れ目は dioRockA）
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, R - 3, R, 3); g.fillStyle = 'rgba(255,240,210,0.12)'; g.fillRect(0, 0, R, 2);   // 立体感
  DIO.cache.set(key, c); return c;
}
// 土ブロックの立体感（色は変えず、明るさと影だけを重ねる）：面取りの縁・小石の凹凸・細かい砂・ひび・角の陰り
function dioDetail(v) {
  const key = 'det' + v; let c = DIO.cache.get(key); if (c) return c;
  const R = DIO.R; c = dioCanvas(R, R); const g = c.getContext('2d');
  let s = 7919 + v * 104729; const rn = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // 面取り：上と左は明るく、下と右は暗く
  const b = Math.max(3, R * 0.07);
  let gr = g.createLinearGradient(0, 0, 0, b); gr.addColorStop(0, 'rgba(255,245,225,0.38)'); gr.addColorStop(1, 'rgba(255,245,225,0)'); g.fillStyle = gr; g.fillRect(0, 0, R, b);
  gr = g.createLinearGradient(0, 0, b, 0); gr.addColorStop(0, 'rgba(255,245,225,0.22)'); gr.addColorStop(1, 'rgba(255,245,225,0)'); g.fillStyle = gr; g.fillRect(0, 0, b, R);
  gr = g.createLinearGradient(0, R - b * 1.4, 0, R); gr.addColorStop(0, 'rgba(15,8,4,0)'); gr.addColorStop(1, 'rgba(15,8,4,0.5)'); g.fillStyle = gr; g.fillRect(0, R - b * 1.4, R, b * 1.4);
  gr = g.createLinearGradient(R - b, 0, R, 0); gr.addColorStop(0, 'rgba(15,8,4,0)'); gr.addColorStop(1, 'rgba(15,8,4,0.35)'); g.fillStyle = gr; g.fillRect(R - b, 0, b, R);
  // 細かい砂粒
  for (let i = 0; i < R * R / 18; i++) { g.fillStyle = rn() < 0.5 ? `rgba(255,250,235,${0.06 + rn() * 0.1})` : `rgba(10,5,0,${0.08 + rn() * 0.12})`; g.fillRect(rn() * R | 0, rn() * R | 0, 1, 1); }
  // 埋まった小石：上が光って下に影
  const n = 5 + (rn() * 5 | 0);
  for (let i = 0; i < n; i++) {
    const x = b + rn() * (R - b * 2), y = b + rn() * (R - b * 2), rx = 1.5 + rn() * R * 0.07, ry = rx * (0.6 + rn() * 0.3);
    g.fillStyle = 'rgba(10,5,0,0.32)'; g.beginPath(); g.ellipse(x + 1, y + 1.5, rx, ry, 0, 0, Math.PI * 2); g.fill();
    const pg = g.createRadialGradient(x - rx * 0.4, y - ry * 0.5, 0, x, y, rx * 1.2); pg.addColorStop(0, 'rgba(255,248,230,0.42)'); pg.addColorStop(0.6, 'rgba(255,248,230,0.08)'); pg.addColorStop(1, 'rgba(30,20,10,0.2)');
    g.fillStyle = pg; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
  }
  // 細いひび（影＋明るい縁）
  for (let k = 0; k < 2; k++) { let x = rn() * R, y = rn() * R, a = rn() * Math.PI * 2;
    for (let i = 0; i < 6 + rn() * 6; i++) { const nx = x + Math.cos(a) * 2.5, ny = y + Math.sin(a) * 2.5;
      g.strokeStyle = 'rgba(20,10,5,0.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      g.strokeStyle = 'rgba(255,240,210,0.18)'; g.beginPath(); g.moveTo(x + 0.8, y + 0.8); g.lineTo(nx + 0.8, ny + 0.8); g.stroke(); x = nx; y = ny; a += (rn() - 0.5) * 1.1; } }
  // 角の陰り
  const ao = g.createRadialGradient(R / 2, R / 2, R * 0.35, R / 2, R / 2, R * 0.75); ao.addColorStop(0, 'rgba(0,0,0,0)'); ao.addColorStop(1, 'rgba(10,5,0,0.22)'); g.fillStyle = ao; g.fillRect(0, 0, R, R);
  DIO.cache.set(key, c); return c;
}
// 候補A：岩肌リアル（地層の筋＋割れ目の岩壁）。色は変えず「光と影」だけを重ねる板を8種作り置き
function dioRockA(v) {
  const key = 'rkA' + v; let c = DIO.cache.get(key); if (c) return c;
  const R = DIO.R, N = R * R; c = dioCanvas(R, R); const g = c.getContext('2d'), im = g.createImageData(R, R), d = im.data;
  let s = 4241 + v * 7919; const rn = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // 値ノイズ（マス内で周期）
  const vn = (sc, seed) => { const gw = Math.ceil(R / sc), gr = []; for (let i = 0; i < gw * gw; i++) gr.push(dioH(i * 1.37 + seed, seed * 0.71 + v));
    const o = new Float32Array(N); for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) { const fx = x / sc, fy = y / sc, ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const G = (a, b) => gr[(b % gw) * gw + (a % gw)], a = G(ix, iy), b = G(ix + 1, iy), cc = G(ix, iy + 1), dd = G(ix + 1, iy + 1); o[y * R + x] = (a + (b - a) * sx) + ((cc + (dd - cc) * sx) - (a + (b - a) * sx)) * sy; } return o; };
  const f = new Float32Array(N); { let amp = 1, sum = 0; for (const sc of [16, 8, 4, 2]) { const n = vn(sc, sc * 13 + v * 3); for (let i = 0; i < N; i++) f[i] += n[i] * amp; sum += amp; amp *= 0.5; } for (let i = 0; i < N; i++) f[i] /= sum; }
  // ボロノイの割れ目（マスの端で折り返してつながる）
  const P = []; for (let i = 0; i < 5; i++) P.push([rn() * R, rn() * R]);
  const H = new Float32Array(N);
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    let a = 1e9, b = 1e9; for (const p of P) for (const ox of [-R, 0, R]) for (const oy of [-R, 0, R]) { const dx = p[0] + ox - x, dy = p[1] + oy - y, dd = Math.sqrt(dx * dx + dy * dy); if (dd < a) { b = a; a = dd; } else if (dd < b) b = dd; }
    const i = y * R + x, layer = Math.sin((y + f[i] * 12) / 3.7) * 0.5 + 0.5, crack = Math.min(1, (b - a) / 2);
    H[i] = f[i] * 0.55 + layer * 0.25 + crack * 0.35 - (1 - crack) * 0.2;
  }
  // 左上からの光
  const L = [-0.6, -0.7, 0.6], ln = Math.hypot(...L), V = new Float32Array(N); let mean = 0;
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    const i = y * R + x, hx = H[y * R + (x + 1) % R] - H[y * R + (x + R - 1) % R], hy = H[((y + 1) % R) * R + x] - H[((y + R - 1) % R) * R + x];
    let nx = -hx * 4, ny = -hy * 4, nz = 1; const nl = Math.hypot(nx, ny, nz);
    const dif = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / nl / ln), ao = 0.55 + 0.45 * Math.min(1, H[i] * 1.3);
    V[i] = (0.35 + 0.85 * dif) * ao * (0.85 + 0.3 * H[i]); mean += V[i];
  }
  mean /= N;
  for (let i = 0; i < N; i++) { const k = V[i] / mean, q = i * 4;
    if (k >= 1) { d[q] = 255; d[q + 1] = 246; d[q + 2] = 228; d[q + 3] = Math.min(150, (k - 1) * 230); }
    else { d[q] = 18; d[q + 1] = 10; d[q + 2] = 6; d[q + 3] = Math.min(215, (1 - k) * 255); } }
  g.putImageData(im, 0, 0);
  // ブロックの面取り（上・左が明るく、下・右が暗い）
  g.fillStyle = 'rgba(255,245,225,0.22)'; g.fillRect(0, 0, R, 2); g.fillRect(0, 0, 2, R);
  g.fillStyle = 'rgba(12,6,2,0.38)'; g.fillRect(0, R - 3, R, 3); g.fillRect(R - 3, 0, 3, R);
  DIO.cache.set(key, c); return c;
}
const dioDetailAt = (x, y, px, py) => ctx.drawImage(dioRockA((x * 5 + y * 11 + ((x * y) & 3)) % 8), px, py, CS, CS);
// 何も生まれない土は、色をつけず乾いた土壁に見せる（掘った時のルールと同じ判定）
//  ・魔分が多い土（魔分Lv＞養分Lv）は、魔分60未満だと何も生まれない → 乾いた土
//  ・それ以外は養分Lv1以上なら何か生まれる（コケ・ムシ・トカゲ）
const soilManaSide = t => lvOfPts(t.mp) > lvOfPts(t.np);
const soilBreeds = t => soilManaSide(t) ? t.mp >= (typeof HONKE !== 'undefined' ? HONKE.mana.elem : 60) : lvOfPts(t.np) >= 1;
const isDryTile = t => t.t === 'soil' && !t.src && !t.wet && !soilBreeds(t);
// 魔分の土から生まれる系統の目印（色分けはそのまま、右上に小さな紋章）：エレメント＝水色の菱形／リリス＝桃色の三日月／ドラゴン＝橙の炎
function manaKindOf(t) { if (!soilManaSide(t)) return null; const H2 = HONKE.mana; return t.mp >= H2.dragon ? 'dragon' : t.mp >= H2.lilith ? 'lilith' : t.mp >= H2.elem ? 'elem' : null; }
const MK_COL = { elem: ['#e8ffff', '#5fe0f0', '#1a7a90'], lilith: ['#ffe0f4', '#ff6ac8', '#8a1060'], dragon: ['#fff0b0', '#ff9a30', '#8a3010'] };
function manaEmblem(kind) {
  const key = 'emb' + kind; let c = DIO.cache.get(key); if (c) return c;
  const R = 32; c = dioCanvas(R, R); const g = c.getContext('2d'), C = MK_COL[kind], cx = R / 2, cy = R / 2;
  const gl = g.createRadialGradient(cx, cy, 1, cx, cy, R / 2); gl.addColorStop(0, C[1] + 'cc'); gl.addColorStop(1, C[1] + '00'); g.fillStyle = gl; g.fillRect(0, 0, R, R);
  g.lineJoin = 'round'; g.lineWidth = 2.2; g.strokeStyle = C[2];
  g.beginPath();
  if (kind === 'elem') { g.moveTo(cx, 5); g.lineTo(cx + 7, cy); g.lineTo(cx, R - 5); g.lineTo(cx - 7, cy); g.closePath(); }
  else if (kind === 'lilith') { g.arc(cx, cy, 9, Math.PI * 0.35, Math.PI * 1.65); g.arc(cx + 5, cy - 1, 7, Math.PI * 1.45, Math.PI * 0.55, true); g.closePath(); }
  else { g.moveTo(cx, 4); g.bezierCurveTo(cx + 9, 12, cx + 9, 22, cx, R - 5); g.bezierCurveTo(cx - 9, 22, cx - 7, 14, cx - 2, 11); g.bezierCurveTo(cx - 1, 15, cx + 1, 15, cx, 4); g.closePath(); }
  const fg = g.createLinearGradient(0, 4, 0, R - 4); fg.addColorStop(0, C[0]); fg.addColorStop(1, C[1]); g.fillStyle = fg; g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(cx - 2, 9, 2, 3);
  DIO.cache.set(key, c); return c;
}
// ドラゴンが眠る土：白と黒のマーブル模様（大理石のような流れる縞・細い金の筋・磨いたつや）。4種類を作り置き
function dioMarble(v) {
  const key = 'marble' + v; let c = DIO.cache.get(key); if (c) return c;
  const R = DIO.R; c = dioCanvas(R, R); const g = c.getContext('2d'), im = g.createImageData(R, R), d = im.data;
  const tb = (x, y) => 0.5 + 0.22 * Math.sin(x * 0.061 + y * 0.023 + v * 1.7) + 0.16 * Math.sin(x * 0.017 - y * 0.083 + v * 2.9) + 0.08 * Math.sin(x * 0.13 + y * 0.11 + v * 4.1) + 0.04 * Math.sin(x * 0.29 - y * 0.21 + v);   // なめらかなゆらぎ（ざらつかない）
  const blk = v % 2 === 1;                                  // 白地に黒い筋／黒地に白い筋を交互に
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    const n = tb(x, y), n2 = tb(x + 31, y + 17);
    const wide = Math.pow(1 - Math.abs(Math.sin(x * 0.07 + y * 0.045 + n * 6 + v)), 3);          // 太い流れ
    const thin = Math.pow(1 - Math.abs(Math.sin(x * 0.13 - y * 0.08 + n2 * 9 + v * 2)), 9);     // 細い筋
    const hair = Math.pow(1 - Math.abs(Math.sin(x * 0.05 + y * 0.12 + n * 11 + v * 3)), 16);     // 髪の毛のような筋
    let k = 0.86 + 0.12 * n2 - wide * 0.45 - thin * 0.7 - hair * 0.5; k = Math.max(0.04, Math.min(1, k));
    if (blk) k = 1.04 - k;                                    // 黒い大理石
    const gold = Math.pow(1 - Math.abs(Math.sin(x * 0.13 - y * 0.08 + n2 * 9 + v * 2 + 0.35)), 22) * 0.45;
    let r = 238 * k, gg = 236 * k, b = 232 * k + 4;
    r += gold * 130; gg += gold * 95; b += gold * 25;
    const q = (y * R + x) * 4; d[q] = Math.min(255, r); d[q + 1] = Math.min(255, gg); d[q + 2] = Math.min(255, b); d[q + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const sh = g.createLinearGradient(0, 0, R, R); sh.addColorStop(0.15, 'rgba(255,255,255,0)'); sh.addColorStop(0.3, 'rgba(255,255,255,0.28)'); sh.addColorStop(0.4, 'rgba(255,255,255,0)'); g.fillStyle = sh; g.fillRect(0, 0, R, R);   // 磨いたつや
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, 0, R, 2); g.fillRect(0, 0, 2, R); g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, R - 3, R, 3); g.fillRect(R - 3, 0, 3, R);
  DIO.cache.set(key, c); return c;
}
function drawManaEmblem(t, px, py) {
  const k = manaKindOf(t); if (!k) return;
  if (k === 'dragon' && typeof dragonSoilOpen === 'function' && dragonSoilOpen(Math.round(px / CS), Math.round(py / CS))) { ctx.drawImage(dioMarble(Math.floor(dioH(Math.round(px / CS), Math.round(py / CS)) * 4)), px, py, CS, CS); const s2 = CS * 0.38; ctx.globalAlpha = 0.9; ctx.drawImage(manaEmblem('dragon'), px + CS - s2 - 1, py + 1, s2, s2); ctx.globalAlpha = 1; return; }   // ドラゴンの土は白黒のマーブル（紫の色の代わり）
  const s = CS * 0.42, pu = 0.85 + 0.15 * Math.sin(animClock * 2.4 + px * 0.05 + py * 0.03);
  ctx.globalAlpha = pu; ctx.drawImage(manaEmblem(k), px + CS - s - 1, py + 1, s, s); ctx.globalAlpha = 1;
}
function dioDrawSoil(t, x, y, px, py) {
  if (isDryTile(t)) { ctx.drawImage(dioDry((x * 7 + y * 13) % 6, Math.min(2, Math.floor(y / H * 3))), px, py, CS, CS); dioDetailAt(x, y, px, py); return; }
  const [vx, vy] = dioVar(x, y);
  if (t.src) ctx.drawImage(dioTop(dioSoilCol(t, x, y), vx, vy, false), px, py, CS, CS);
  else { const c0 = dioSoilCol(t, x, y); ctx.fillStyle = `rgb(${c0.map(v => Math.round(v * 1.2))})`; ctx.fillRect(px, py, CS, CS); }   // 岩肌Aの光と影を上に重ねる
  const h0 = dioH(x, y);
  // B案：養分・魔分のLvを土の色の濃さではっきり表す（掘って生まれるものは「魔分＞養分」なら魔分側）
  const nl = lvOfPts(t.np), ml = lvOfPts(t.mp);
  if (t.wet && !t.src) { dioDrawWet(px, py, nl, ml, x, y); return; }   // 水気を含んだ土：CD案1（色つき水の高さ＋泡の数＝Lv）
  if (!t.src && (nl || ml)) {
    const mana = ml > nl, lv = mana ? ml : nl;   // 掘った時のルールと同じ：魔分Lvが養分Lvより大きい時だけ魔分の色
    if (!(mana && manaKindOf(t) === 'dragon' && dragonSoilOpen(x, y))) { ctx.fillStyle = mana ? DIO_TINT.m[lv - 1] : DIO_TINT.n[lv - 1]; ctx.fillRect(px, py, CS, CS); }
  }
  if (!t.src && !(manaKindOf(t) === 'dragon' && dragonSoilOpen(x, y))) dioDetailAt(x, y, px, py);   // 色の上から立体感（明るさと影だけ）を重ねる
  if (!t.src) drawManaEmblem(t, px, py);   // エレメント・リリス・ドラゴンのどれが生まれるかの目印
  if (t.src && h0 > 0.6) ctx.drawImage(dioXtal('B'), px, py - 6, CS, CS);
}
function dioDrawRock(x, y, px, py) {
  ctx.drawImage(dioObsidian(dioMod(x, 2) + dioMod(y, 2) * 2), px, py, CS, CS);
}
// 掘れない岩盤：光沢のある黒い石（黒曜石風）。ふちのハイライト・斜めの照り・細い反射線
function dioObsidian(v) {
  const key = 'obs' + v; let c = DIO.cache.get(key); if (c) return c;
  const R = DIO.R; c = dioCanvas(R, R); const g = c.getContext('2d');
  const base = g.createLinearGradient(0, 0, R, R); base.addColorStop(0, '#3a3644'); base.addColorStop(0.5, '#18161e'); base.addColorStop(1, '#0a090e');
  g.fillStyle = base; g.fillRect(0, 0, R, R);
  // 面のゆらぎ（わずかな凹凸）
  for (let j = 0; j < R; j += 4) for (let i = 0; i < R; i += 4) { const n = dioH(i + v * 17, j + v * 31); if (n > 0.8) { g.fillStyle = `rgba(255,255,255,${(n - 0.8) * 0.12})`; g.fillRect(i, j, 4, 4); } }
  // 斜めの照り（光沢）
  const sh = g.createLinearGradient(0, 0, R, R); sh.addColorStop(0.18, 'rgba(255,255,255,0)'); sh.addColorStop(0.3, 'rgba(220,225,255,0.38)'); sh.addColorStop(0.36, 'rgba(255,255,255,0.06)'); sh.addColorStop(0.55, 'rgba(255,255,255,0)');
  g.fillStyle = sh; g.fillRect(0, 0, R, R);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(R * 0.14, R * 0.42); g.lineTo(R * 0.42, R * 0.14); g.stroke();   // 反射線
  g.fillStyle = '#ffffff'; g.fillRect(R * 0.18, R * 0.16, 3, 3);
  // ベベル：上・左は明るく、下・右は暗く
  g.fillStyle = 'rgba(160,150,190,0.55)'; g.fillRect(0, 0, R, 3); g.fillRect(0, 0, 3, R);
  g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, R - 4, R, 4); g.fillRect(R - 4, 0, 4, R);
  g.strokeStyle = '#000'; g.lineWidth = 2; g.strokeRect(1, 1, R - 2, R - 2);
  DIO.cache.set(key, c); return c;
}
// 通路：石畳＋北の壁の側面＋落ち影
function dioDrawFloor(x, y, px, py) {
  ctx.drawImage(dioFloorTex((x + y) & 1, dioMod(x, 2) + dioMod(y, 2) * 2), px, py, CS, CS);
  const T = (a, b) => inB(a, b) ? tile(a, b) : null, solid = t => !!t && t.t !== 'path' && t.t !== 'magma';
  const n = T(x, y - 1), w = T(x - 1, y), e = T(x + 1, y), s = T(x, y + 1), nw = T(x - 1, y - 1);
  const sN = solid(n), sW = solid(w), sE = solid(e), sS = solid(s), sNW = solid(nw);
  const fN = sN ? DIO_FACE : 0;                            // 北の壁は側面ぶん下から影が始まる
  // 光は左上から：壁の影は床の上側・左側に落ちる。壁ぎわほど濃く、離れるほどやわらかく消える
  const sh = (x0, y0, x1, y1, a0) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, `rgba(26,14,22,${a0})`); g.addColorStop(0.35, `rgba(26,14,22,${a0 * 0.45})`); g.addColorStop(1, 'rgba(26,14,22,0)'); return g; };
  if (sW) { ctx.fillStyle = sh(px, 0, px + 15, 0, 0.5); ctx.fillRect(px, py + fN, 15, CS - fN); }
  if (sN) {
    const col = (() => { const fake = n.t === 'crack' && !n.crackSeen, brick = n.t !== 'soil' && !fake; return [brick, brick ? dioRockCol(x, y - 1) : dioSoilCol(fake ? { np: 0, mp: 0 } : n, x, y - 1)]; })();
    ctx.drawImage(dioSide(col[1], dioMod(x, DIO.P), col[0]), px, py, CS, DIO_FACE);
    ctx.fillStyle = sh(0, py + DIO_FACE, 0, py + DIO_FACE + 17, 0.55); ctx.fillRect(px, py + DIO_FACE, CS, 17);
    if (!sW) { ctx.fillStyle = 'rgba(26,14,22,0.22)'; ctx.beginPath(); ctx.moveTo(px, py + DIO_FACE); ctx.lineTo(px + 6, py + DIO_FACE); ctx.lineTo(px, py + DIO_FACE + 10); ctx.fill(); }   // 壁の角から斜めにのびる影
    ctx.fillStyle = 'rgb(43,31,33)'; ctx.fillRect(px, py + DIO_FACE - 1, CS, 1.5);   // 側面と床の境目の主線
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px, py + DIO_FACE + 0.5, CS, 1.2);   // 接地の濃い影
  }
  if (!sN && !sW && sNW) {                                 // 斜め左上の壁の角が落とす影
    const g = ctx.createRadialGradient(px, py, 0, px, py, 16); g.addColorStop(0, 'rgba(26,14,22,0.42)'); g.addColorStop(1, 'rgba(26,14,22,0)'); ctx.fillStyle = g; ctx.fillRect(px, py, 16, 16);
  }
  if (sN && sW) {                                          // 入り隅（北と西が壁）：光が届かず一番暗い
    const g = ctx.createRadialGradient(px, py + DIO_FACE, 0, px, py + DIO_FACE, 20); g.addColorStop(0, 'rgba(20,10,18,0.45)'); g.addColorStop(1, 'rgba(20,10,18,0)'); ctx.fillStyle = g; ctx.fillRect(px, py + DIO_FACE, 20, 20);
  }
  if (sE) { const g = ctx.createLinearGradient(px + CS, 0, px + CS - 6, 0); g.addColorStop(0, 'rgba(26,14,22,0.22)'); g.addColorStop(1, 'rgba(26,14,22,0)'); ctx.fillStyle = g; ctx.fillRect(px + CS - 6, py + fN, 6, CS - fN); }   // 壁ぎわのくすみ（環境光の遮り）
  if (sS) { const g = ctx.createLinearGradient(0, py + CS, 0, py + CS - 5); g.addColorStop(0, 'rgba(26,14,22,0.25)'); g.addColorStop(1, 'rgba(26,14,22,0)'); ctx.fillStyle = g; ctx.fillRect(px, py + CS - 5, CS, 5); }
}
// 壁の上面のふち（通路に面した辺）に太い主線と、上・左のふちに淡いハイライト
function dioDrawEdges(x, y) {
  const px = x * CS, py = y * CS, o = (a, b) => inB(a, b) && tile(a, b).t === 'path';
  const up = o(x, y - 1), dn = o(x, y + 1), lf = o(x - 1, y), rt = o(x + 1, y);
  if (!(up || dn || lf || rt)) return;
  ctx.fillStyle = 'rgba(255,240,225,0.16)';
  if (up) ctx.fillRect(px, py + 1.5, CS, 2); if (lf) ctx.fillRect(px + 1.5, py, 2, CS);
  ctx.fillStyle = 'rgb(43,31,33)';
  if (up) ctx.fillRect(px, py, CS, 1.6); if (dn) ctx.fillRect(px, py + CS - 1.6, CS, 1.6);
  if (lf) ctx.fillRect(px, py, 1.6, CS); if (rt) ctx.fillRect(px + CS - 1.6, py, 1.6, CS);
}
function setDiorama(on) { DIO.on = !!on; saveJSON('dungeonEcoDiorama_v1', DIO.on); }
window.__dio = { DIO, set: v => setDiorama(v) };

// =====================================================================
//  本家仕様の描画（段階②）：白黒のドラゴンブロック・魔法陣ブロック・勇者の骨・リリスの魔力弾
// =====================================================================
// 白黒のひび割れブロック：黒い岩に白い甲殻が割れて並ぶ（本家のドラゴンブロック風）
function honkeDrawDragonBlk(x, y, px, py) {
  ctx.fillStyle = '#101014'; ctx.fillRect(px, py, CS, CS);
  const plates = [[2, 2, 12, 9], [16, 2, 14, 7], [2, 13, 9, 9], [13, 11, 10, 11], [25, 11, 5, 9], [2, 24, 14, 6], [18, 24, 12, 6]];
  for (const [a, b, w, h] of plates) {
    ctx.fillStyle = '#e8e8ec'; ctx.fillRect(px + a, py + b, w, h);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(px + a, py + b, w, 2);
    ctx.fillStyle = '#9a9aa4'; ctx.fillRect(px + a, py + b + h - 2, w, 2);
  }
  ctx.fillStyle = '#101014';                                   // ひび
  for (const [a, b, w, h] of [[7, 4, 1, 5], [8, 8, 3, 1], [21, 4, 1, 4], [5, 16, 4, 1], [17, 14, 1, 6], [18, 19, 3, 1], [8, 26, 1, 3], [24, 26, 4, 1]]) ctx.fillRect(px + a, py + b, w, h);
  const k = 0.35 + 0.25 * Math.sin(animClock * 2.2 + x * 1.7 + y);   // 中で眠る竜の気配（赤い目のような光）
  ctx.fillStyle = `rgba(255,70,40,${k})`; ctx.fillRect(px + 12, py + 12, 2, 2); ctx.fillRect(px + 18, py + 12, 2, 2);
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, CS - 1, CS - 1);
}
function honkeDrawFloor(vis) {
  // 魔法陣ブロック：床に浮かぶ未起動の紋様（勇者が踏むと魔法陣になる）
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = G.map[y][x]; if (!t.circleBlk || !vis({ x, y })) continue;
    const cx = x * CS + CS / 2, cy = y * CS + CS / 2 + 2, a = 0.55 + 0.3 * Math.sin(animClock * 3 + x);
    ctx.save();
    ctx.strokeStyle = `rgba(200,80,255,${a})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, cy, 13, 9, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = `rgba(255,140,255,${a})`;
    ctx.beginPath(); ctx.ellipse(cx, cy, 8, 5.5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = `rgba(255,200,255,${a})`;
    for (let i = 0; i < 6; i++) { const r = animClock * 0.8 + i * Math.PI / 3; ctx.fillRect(Math.round(cx + Math.cos(r) * 13) - 1, Math.round(cy + Math.sin(r) * 9) - 1, 2, 2); }
    ctx.fillStyle = '#ffffff'; ctx.fillRect(cx - 1, cy - 1, 2, 2);
    ctx.restore();
  }
  // 勇者の骨（エレメントを吸うと色が変わる・つつくとスケルトン）：どくろと骨＋吸収値の光
  for (const b of G.bones || []) {
    if (!vis(b)) continue;
    const px = b.x * CS, py = b.y * CS, fade = b.t < 20 ? 0.45 + 0.55 * (b.t / 20) : 1;   // 消える前は点滅せず、だんだん薄くなる
    const tier = typeof boneTier === 'function' ? boneTier(b) : 0, col = typeof BONE !== 'undefined' ? BONE.cols[tier] : '#e8e4d8', pu = Math.max(0, b.pulse || 0) / 0.6;
    const sc = 1 + Math.sin(pu * Math.PI) * 0.18;
    ctx.save(); ctx.globalAlpha = fade;
    if (tier > 0) {                                        // 吸収値に応じた色の光
      const r = 13 + tier * 1.5 + Math.sin(animClock * 3 + b.seed) * 1.5 + pu * 6;
      const gl = ctx.createRadialGradient(px + 16, py + 20, 1, px + 16, py + 20, r); gl.addColorStop(0, col + 'aa'); gl.addColorStop(1, col + '00');
      ctx.fillStyle = gl; ctx.fillRect(px + 16 - r, py + 20 - r, r * 2, r * 2);
    }
    ctx.translate(px + 16, py + 24); ctx.scale(sc, sc); ctx.translate(-(px + 16), -(py + 24));
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px + 7, py + 25, 18, 3);
    ctx.fillStyle = col;
    ctx.fillRect(px + 6, py + 21, 20, 3); ctx.fillRect(px + 5, py + 20, 3, 5); ctx.fillRect(px + 24, py + 20, 3, 5);   // 骨
    ctx.fillRect(px + 11, py + 12, 10, 9); ctx.fillRect(px + 12, py + 21, 8, 2);                                     // どくろ
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(px + 12, py + 12, 8, 2); ctx.fillRect(px + 6, py + 21, 18, 1);
    ctx.fillStyle = tier >= 4 ? '#ff3040' : '#2a2a2e'; ctx.fillRect(px + 12, py + 15, 3, 3); ctx.fillRect(px + 17, py + 15, 3, 3); ctx.fillStyle = '#2a2a2e'; ctx.fillRect(px + 15, py + 19, 2, 1);
    ctx.restore(); ctx.save(); ctx.globalAlpha = fade;
    if (b.v > 0) { ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; if (typeof outlineText === 'function') outlineText(String(b.v), px + 16, py + 8, col); ctx.textAlign = 'left'; }
    if (b.n > 1) { ctx.fillStyle = '#ffffff'; ctx.font = 'bold 9px sans-serif'; ctx.fillText('×' + b.n, px + 22, py + 12); }
    ctx.restore();
  }
}
// 捕食・吸収のモーション：獲物が弧を描いて相手の口へ吸い込まれる（小さく・のびて・色づいて消える）
function honkeDrawDevour() {
  for (const d of G.devour || []) {
    const k = Math.min(1, d.t / d.dur), P = devourPos(d, k), e = P.e;
    const cx = P.x + CS / 2, cy = P.y + CS / 2, ang = Math.atan2(P.ty - P.y, P.tx - P.x);
    const sc = Math.max(0.05, 1 - 0.9 * e), st = Math.sin(Math.min(1, k * 1.2) * Math.PI) * 0.55;
    ctx.save();
    // 吸い込み口のうず（捕食側）
    const tx = P.tx + CS / 2, ty = P.ty + CS / 2, sw = Math.sin(k * Math.PI);
    ctx.globalAlpha = 0.55 * sw; ctx.strokeStyle = d.col; ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) { const a0 = -animClock * 9 + i * 2.1; ctx.beginPath(); ctx.arc(tx, ty, 6 + i * 3 + (1 - k) * 4, a0, a0 + 1.6); ctx.stroke(); }
    // 獲物の後ろの光の尾
    ctx.globalAlpha = 0.35 * (1 - e); const gl = ctx.createRadialGradient(cx, cy, 0, cx, cy, CS * 0.6 * sc + 4); gl.addColorStop(0, d.col); gl.addColorStop(1, d.col + '00');
    ctx.fillStyle = gl; ctx.fillRect(cx - CS, cy - CS, CS * 2, CS * 2);
    // 獲物：進む向きにのびて小さくなる（最後は色に溶ける）
    ctx.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1;
    ctx.translate(cx, cy); ctx.rotate(ang); ctx.scale(sc * (1 + st), sc * (1 - st * 0.45)); ctx.rotate(-ang + Math.sin(k * 9) * 0.15 * (1 - k));
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(d.img, -CS / 2, -CS / 2, CS, CS);
    if (e > 0.4) { ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha *= (e - 0.4) / 0.6 * 0.8; ctx.fillStyle = d.col; ctx.fillRect(-CS / 2, -CS / 2, CS, CS); }
    ctx.restore();
  }
}
// リリスの魔力弾：ピンク紫の光弾（尾を引く）
function honkeDrawBullets(vis) {
  for (const b of G.lbul || []) {
    if (!vis({ x: Math.round(b.x), y: Math.round(b.y) })) continue;
    const x = b.x * CS + CS / 2, y = b.y * CS + CS / 2, sp = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / sp, uy = b.vy / sp;
    const r = 3 + Math.min(3, (b.lv - 1) * 0.35);
    ctx.save();
    const ga = b.ghost ? 0.55 : 1, c1 = b.curse ? '#ff7a30' : b.home ? '#a0ff40' : '#ff60c0', c2 = b.curse ? '#802080' : b.home ? '#40a0ff' : '#c040ff';   // 黄昏の呪い弾・追尾ミサイル・並行世界の弾
    for (let i = 3; i >= 1; i--) { ctx.globalAlpha = 0.18 * (4 - i) * ga; ctx.fillStyle = c1; ctx.beginPath(); ctx.arc(x - ux * i * 4, y - uy * i * 4, r * (1 - i * 0.15), 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 0.5 * ga; ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(x, y, r + 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = ga; ctx.fillStyle = '#ffd0f4'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
    ctx.restore();
  }
}

// 蓮の4段階：①つぼみ（緑）→②ふくらみ（桃色）→③半開き→④満開（今までの蓮の絵＋きらめき）
// 蓮（A案：写実）：花びらを1枚ずつグラデーションで描き、中心の花托と雄しべ、葉脈と切れ込みのある浮き葉、水面への映り込み。段階ごとに作り置き
const LOTUS_IMG = {};
function lotusImg(st) {
  if (LOTUS_IMG[st]) return LOTUS_IMG[st];
  const S = 150, c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d');
  const cx = S / 2, cy = S * 0.66;
  const pad = (px, py, r) => { g.save(); g.translate(px, py); g.scale(1, 0.42);
    g.fillStyle = 'rgba(0,30,40,0.35)'; g.beginPath(); g.arc(4, 8, r, 0.25, Math.PI * 2 - 0.05); g.lineTo(4, 8); g.fill();
    const lg = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r); lg.addColorStop(0, '#8fd06a'); lg.addColorStop(0.7, '#3f8a3a'); lg.addColorStop(1, '#245a26');
    g.fillStyle = lg; g.beginPath(); g.arc(0, 0, r, 0.25, Math.PI * 2 - 0.05); g.lineTo(0, 0); g.fill();
    g.strokeStyle = 'rgba(200,240,160,0.45)'; g.lineWidth = 1.2; for (let i = 0; i < 11; i++) { const a = 0.4 + i * 0.53; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92); g.stroke(); }
    g.strokeStyle = '#1a4a1c'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r, 0.25, Math.PI * 2 - 0.05); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(-r * 0.35, -r * 0.45, r * 0.18, r * 0.08, -0.4, 0, 7); g.fill(); g.restore(); };
  const petal = (len, wid, c1, c2, c3) => { const pg = g.createLinearGradient(0, 0, 0, -len); pg.addColorStop(0, c3); pg.addColorStop(0.45, c2); pg.addColorStop(1, c1);
    g.fillStyle = pg; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(wid, -len * 0.3, wid * 0.8, -len * 0.85, 0, -len); g.bezierCurveTo(-wid * 0.8, -len * 0.85, -wid, -len * 0.3, 0, 0); g.fill();
    g.strokeStyle = 'rgba(180,40,100,0.35)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, -2); g.lineTo(0, -len * 0.9); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-wid * 0.3, -len * 0.25); g.quadraticCurveTo(-wid * 0.45, -len * 0.6, -wid * 0.1, -len * 0.9); g.stroke(); };
  pad(cx + 18, cy + 10, 44);
  g.fillStyle = '#3a7a3a'; g.fillRect(cx - 1.5, cy - 8, 3, 18);
  const open = [0, 0.15, 0.45, 1][st - 1], len = [22, 30, 34, 36][st - 1], n = st === 4 ? 12 : 8;
  g.save(); g.globalAlpha = 0.25; g.translate(cx, cy + 30); g.scale(1, -0.35); for (let i = 0; i < n; i++) { g.save(); g.rotate((i / n - 0.5) * (0.4 + open * 2.4)); petal(len, 11, '#ffd0e4', '#ff8fbe', '#c02a70'); g.restore(); } g.restore();   // 水面への映り込み
  g.save(); g.translate(cx, cy);
  const layers = st === 4 ? [[1, 1.0], [0.75, 0.8], [0.45, 0.55]] : [[1, 1]];
  for (const [L, k] of layers) for (let i = 0; i < n; i++) { g.save(); g.rotate((i / (n - 1) - 0.5) * (0.25 + open * 2.6 * L)); petal(len * k, (st === 1 ? 7 : 11) * k, '#fff0f6', '#ff9ac4', '#d0306e'); g.restore(); }
  if (st >= 3) { const pc = g.createRadialGradient(0, -len * 0.35, 1, 0, -len * 0.35, 9); pc.addColorStop(0, '#fff4a0'); pc.addColorStop(1, '#d8a020'); g.fillStyle = pc; g.beginPath(); g.ellipse(0, -len * 0.35, 9, 5, 0, 0, 7); g.fill();
    g.fillStyle = '#ffd040'; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; g.fillRect(Math.cos(a) * 10 - 1, -len * 0.35 + Math.sin(a) * 5 - 3, 2, 4); }
    g.fillStyle = '#a07010'; for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * 4, -len * 0.35 + Math.sin(a) * 2 - 1, 1, 0, 7); g.fill(); } }
  g.restore();
  if (st === 4) { const gl = g.createRadialGradient(cx, cy - 18, 2, cx, cy - 18, 50); gl.addColorStop(0, 'rgba(255,220,240,0.35)'); gl.addColorStop(1, 'rgba(255,220,240,0)'); g.fillStyle = gl; g.fillRect(0, 0, S, S); }
  LOTUS_IMG[st] = c; return c;
}
function drawLotusStage(x, y, st) {
  const px = x * CS, py = y * CS, t = animClock, bob = Math.sin(t * 2 + x * 1.3 + y) * 1, sz = CS * 1.15;
  const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(lotusImg(Math.max(1, Math.min(4, st))), px + CS / 2 - sz / 2, py + CS / 2 - sz / 2 - 4 + bob, sz, sz);
  ctx.imageSmoothingEnabled = sm;
  if (st >= 4) for (let i = 0; i < 3; i++) { const k = (t * 0.6 + i / 3 + x * 0.1) % 1; ctx.globalAlpha = (1 - k) * 0.8; ctx.fillStyle = i % 2 ? '#fff6b0' : '#ffffff'; ctx.beginPath(); ctx.arc(px + 9 + i * 7, py + 4 - k * 12 + bob, 1.2, 0, 7); ctx.fill(); }   // 満開：ふわっと昇る光の粒
  ctx.globalAlpha = 1;
}

// =====================================================================
//  魔王が連れ去られた時の演出：夕焼けのお城（写真風に描き込んだ背景）に吊るされて、泣いているところまで見せる
// =====================================================================
function hangBuildBg(Wd, Hd) {
  const c = document.createElement('canvas'); c.width = Wd; c.height = Hd; const g = c.getContext('2d');
  let seed = 12345; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // 空：夕焼けのグラデーション＋太陽の光
  const sky = g.createLinearGradient(0, 0, 0, Hd * 0.75);
  sky.addColorStop(0, '#1b2a56'); sky.addColorStop(0.35, '#4a4f86'); sky.addColorStop(0.62, '#c9737a'); sky.addColorStop(0.82, '#f2a65e'); sky.addColorStop(1, '#ffd89a');
  g.fillStyle = sky; g.fillRect(0, 0, Wd, Hd);
  const sun = g.createRadialGradient(Wd * 0.78, Hd * 0.62, 0, Wd * 0.78, Hd * 0.62, Hd * 0.55);
  sun.addColorStop(0, 'rgba(255,244,210,0.95)'); sun.addColorStop(0.12, 'rgba(255,214,140,0.7)'); sun.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = sun; g.fillRect(0, 0, Wd, Hd);
  // 雲：やわらかい楕円を重ねる
  for (let i = 0; i < 26; i++) {
    const x = R() * Wd, y = Hd * (0.08 + R() * 0.4), r = Hd * (0.04 + R() * 0.09);
    for (let k = 0; k < 6; k++) { const cg = g.createRadialGradient(x + (R() - 0.5) * r * 2, y + (R() - 0.5) * r * 0.5, 0, x, y, r * 1.4);
      cg.addColorStop(0, `rgba(255,${200 + R() * 40 | 0},${170 + R() * 50 | 0},0.18)`); cg.addColorStop(1, 'rgba(255,200,180,0)'); g.fillStyle = cg; g.fillRect(x - r * 2, y - r, r * 4, r * 2); }
  }
  // 遠くの山：かすみがかった3層
  [['#6a5a7a', 0.62, 0.05], ['#54496a', 0.68, 0.07], ['#3d3555', 0.74, 0.09]].forEach(([col, base, amp]) => {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, Hd);
    for (let x = 0; x <= Wd; x += 8) g.lineTo(x, Hd * base - Math.abs(Math.sin(x * 0.006 + base * 9) * Hd * amp) - Math.sin(x * 0.02) * Hd * 0.01);
    g.lineTo(Wd, Hd); g.fill();
  });
  // お城：地上と同じ写実的なお城（夕焼けの色に染めて置く）
  const gx = Wd * 0.5, gy = Hd * 0.84, unit = Math.min(Hd * 0.05, Wd * 0.042);   // 縦長の画面でもお城全体が入る大きさ
  { if (!castleCache) castleCache = buildCastleHD();
    const k = unit * 22 / 108, cw = 128 * k, ch = 64 * k, tmp = document.createElement('canvas'); tmp.width = Math.ceil(cw); tmp.height = Math.ceil(ch);
    const tg = tmp.getContext('2d'); tg.imageSmoothingEnabled = true; tg.imageSmoothingQuality = 'high'; tg.drawImage(castleCache, 0, 0, cw, ch);
    tg.globalCompositeOperation = 'source-atop'; const tint = tg.createLinearGradient(0, 0, cw, 0); tint.addColorStop(0, 'rgba(255,170,110,0.22)'); tint.addColorStop(1, 'rgba(60,40,110,0.30)'); tg.fillStyle = tint; tg.fillRect(0, 0, cw, ch);
    g.imageSmoothingEnabled = true; g.drawImage(tmp, gx - 64 * k, gy - 56 * k); }
  // 吊るす梁（天守のバルコニーから突き出た木の梁）
  g.fillStyle = '#4a2e18'; g.fillRect(gx - unit * 0.3, gy - unit * 8.2, unit * 5.2, unit * 0.45); g.fillStyle = '#6b4424'; g.fillRect(gx - unit * 0.3, gy - unit * 8.2, unit * 5.2, unit * 0.12);
  g.fillStyle = '#3a2412'; g.save(); g.translate(gx + unit * 0.3, gy - unit * 7.75); g.rotate(0.7); g.fillRect(0, 0, unit * 2.2, unit * 0.3); g.restore();
  // 地面（石畳の広場）
  const gr = g.createLinearGradient(0, gy, 0, Hd); gr.addColorStop(0, '#7b6a5a'); gr.addColorStop(1, '#3a3028'); g.fillStyle = gr; g.fillRect(0, gy, Wd, Hd - gy);
  for (let i = 0; i < 400; i++) { const x = R() * Wd, y = gy + R() * (Hd - gy); g.fillStyle = `rgba(${R() < 0.5 ? '255,230,200' : '20,15,10'},${0.05 + R() * 0.08})`; g.fillRect(x, y, 6 + R() * 18, 2 + R() * 3); }
  // 光の筋・周辺減光・粒子（写真っぽさ）
  g.save(); g.globalCompositeOperation = 'screen';
  for (let i = 0; i < 5; i++) { const a = -0.9 - i * 0.12; g.fillStyle = 'rgba(255,210,150,0.05)'; g.beginPath(); g.moveTo(Wd * 0.78, Hd * 0.62); g.lineTo(Wd * 0.78 + Math.cos(a) * Wd, Hd * 0.62 + Math.sin(a) * Wd); g.lineTo(Wd * 0.78 + Math.cos(a - 0.05) * Wd, Hd * 0.62 + Math.sin(a - 0.05) * Wd); g.fill(); }
  g.restore();
  const vg = g.createRadialGradient(Wd / 2, Hd / 2, Hd * 0.3, Wd / 2, Hd / 2, Hd * 0.95); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,5,20,0.65)'); g.fillStyle = vg; g.fillRect(0, 0, Wd, Hd);
  const img = g.getImageData(0, 0, Wd, Hd), d = img.data; for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(img, 0, 0);
  return { c, gx, gy, unit };
}
function playHangScene(done) {
  const old = document.getElementById('hangScene'); if (old) old.remove();
  const cv2 = document.createElement('canvas'); cv2.id = 'hangScene';
  cv2.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:9000;background:#000;cursor:pointer;';
  document.body.appendChild(cv2);
  const dpr = Math.min(2, window.devicePixelRatio || 1), Wd = Math.round(innerWidth * dpr), Hd = Math.round(innerHeight * dpr);
  cv2.width = Wd; cv2.height = Hd;
  const g = cv2.getContext('2d'); g.imageSmoothingEnabled = false;
  const B = hangBuildBg(Wd, Hd), mao = charFrame('maou', 0), u = B.unit;
  const crowd = Array.from({ length: 14 }, (_, i) => ({ x: Wd * (0.08 + i * 0.065) + (i % 3) * 6, t: ['warrior', 'thief', 'mage', 'priest', 'hero', 'knight'][i % 6], ph: i * 0.7 }));
  const tears = [];
  let t0 = performance.now(), fin = false;
  const LEN = 7.5;
  const end = () => { if (fin) return; fin = true; cv2.style.transition = 'opacity .5s'; cv2.style.opacity = '0'; setTimeout(() => { cv2.remove(); done && done(); }, 520); };
  cv2.addEventListener('pointerdown', () => { if ((performance.now() - t0) / 1000 > 2.5) end(); });
  const frame = () => {
    if (fin) return;
    const t = (performance.now() - t0) / 1000;
    const zoom = 1 + Math.min(1, t / 6) * 0.12, cx = Wd / 2, cy = Hd / 2;   // ゆっくり寄っていくカメラ
    g.setTransform(zoom, 0, 0, zoom, cx - cx * zoom, cy - cy * zoom * 0.95);
    g.drawImage(B.c, 0, 0);
    // 吊るされる魔王：梁の先からロープ。最初は引き上げられ、その後ぶらぶら揺れる
    const ax = B.gx + u * 4.6, ay = B.gy - u * 7.9, up = Math.min(1, Math.max(0, (t - 0.6) / 1.6));
    const len = u * (6.2 - 2.6 * up), sw = Math.sin(t * 1.6) * 0.16 * (0.3 + up * 0.7);
    const mx = ax + Math.sin(sw) * len, my = ay + Math.cos(sw) * len;
    g.strokeStyle = '#d8c090'; g.lineWidth = Math.max(2, u * 0.08); g.beginPath(); g.moveTo(ax, ay); g.lineTo(mx, my); g.stroke();
    const S2 = u * 3.4;
    g.save(); g.translate(mx, my); g.rotate(-sw * 0.8);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(0, S2 * 1.02, S2 * 0.3, S2 * 0.06, 0, 0, Math.PI * 2); g.fill();
    g.drawImage(mao, -S2 / 2, 0, S2, S2);
    g.strokeStyle = '#d8c090'; g.lineWidth = Math.max(2, u * 0.1); g.beginPath(); g.ellipse(0, S2 * 0.55, S2 * 0.38, S2 * 0.08, 0, 0, Math.PI * 2); g.stroke();   // 体に巻かれたロープ
    // 涙：2.2秒から目からぽろぽろ・滝のように
    if (t > 2.2) {
      const ex = [-S2 * 0.16, S2 * 0.16], ey = S2 * 0.3;
      if (Math.random() < 0.6) for (const e of ex) tears.push({ x: e, y: ey, vy: S2 * 0.2, vx: (Math.random() - 0.5) * S2 * 0.15, life: 1.2 });
      g.fillStyle = 'rgba(120,200,255,0.85)'; for (const e of ex) g.fillRect(e - S2 * 0.03, ey, S2 * 0.06, S2 * 0.25 + Math.sin(t * 8) * S2 * 0.03);
    }
    for (const d of tears) { d.vy += S2 * 1.6 / 60; d.x += d.vx / 60; d.y += d.vy / 60; d.life -= 1 / 60; g.fillStyle = `rgba(140,210,255,${Math.max(0, d.life)})`; g.beginPath(); g.ellipse(d.x, d.y, S2 * 0.025, S2 * 0.045, 0, 0, Math.PI * 2); g.fill(); }
    while (tears.length && tears[0].life <= 0) tears.shift();
    g.restore();
    // 広場で喜ぶ勇者たち
    for (const p of crowd) { const im = charFrame('hero_' + p.t + '_0', ((t * 4 + p.ph) | 0) % 2 ? 2 : 3), s = u * 1.6, jy = Math.abs(Math.sin(t * 5 + p.ph)) * u * 0.4;
      g.drawImage(im, p.x, B.gy + u * 0.8 - jy, s, s); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    // 字幕
    const fs = Math.round(Math.min(Wd, Hd) * 0.045);
    g.font = `bold ${fs}px sans-serif`; g.textAlign = 'center'; g.lineWidth = fs * 0.18; g.strokeStyle = 'rgba(0,0,0,0.85)';
    const say = (txt, y, col, a) => { g.globalAlpha = a; g.strokeText(txt, Wd / 2, y); g.fillStyle = col; g.fillText(txt, Wd / 2, y); g.globalAlpha = 1; };
    if (t > 0.3) say('魔王は勇者のお城に連れて行かれた……', Hd * 0.12, '#ffe6b0', Math.min(1, (t - 0.3) * 2));
    if (t > 2.4) { const zx = cx - cx * zoom + mx * zoom, zy = cy - cy * zoom * 0.95 + my * zoom;   /* 画面上の魔王の位置 */ g.font = `bold ${Math.round(fs * 0.9)}px sans-serif`; g.textAlign = 'left';
      const lines = ['うえ〜ん！', 'おろしてくれ〜〜！'], wdt = Math.max(...lines.map(l => g.measureText(l).width)) + fs;
      let bx = zx + u * 2.4 * zoom, by = zy - u * 0.5;
      if (bx + wdt > Wd - 8) bx = Math.max(8, zx - wdt - u * 0.6);                 // 右にはみ出す時は左側に出す
      if (bx < 8) { bx = Math.max(8, Wd / 2 - wdt / 2); by = zy - u * 1.2 - fs; }   // それでも入らない時は頭の上
      g.globalAlpha = Math.min(1, (t - 2.4) * 3); g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 3;
      g.beginPath(); g.roundRect ? g.roundRect(bx * 1, by - fs * 1.4, wdt, fs * 2.6, fs * 0.4) : g.rect(bx, by - fs * 1.4, wdt, fs * 2.6); g.fill(); g.stroke();
      g.fillStyle = '#203070'; lines.forEach((l, i) => g.fillText(l, bx + fs * 0.5, by - fs * 0.35 + i * fs * 1.05)); g.globalAlpha = 1; g.textAlign = 'center'; }
    if (t > 4.2) say('（城門の上で、一晩中泣きつづけたという）', Hd * 0.93, '#ffffff', Math.min(1, (t - 4.2) * 2));
    if (t > 3) { g.font = `${Math.round(fs * 0.55)}px sans-serif`; g.globalAlpha = 0.7; g.fillStyle = '#fff'; g.fillText('タップで次へ', Wd - fs * 2.5, Hd - fs * 0.6); g.globalAlpha = 1; }
    if (t >= LEN) { end(); return; }
    requestAnimationFrame(frame);
  };
  try { Sound.play('lose'); } catch (e) { }
  requestAnimationFrame(frame);
}

// 吸う・吐くのモーション：土マスが光り、光の粒が土→魔物（吸う）／魔物→土（吐く）へ流れる
let suckLast = 0;
function drawSuckFx(vis) {
  const now = performance.now() / 1000, dt = Math.min(0.05, suckLast ? now - suckLast : 0.016) * (typeof speed === 'number' ? speed : 1); suckLast = now;
  if (!G.suckFx || !G.suckFx.length) return;
  for (const f of G.suckFx) {
    f.t += dt; const k = Math.min(1, f.t / f.dur), m = f.m;
    if (m.dead || !vis({ x: f.x0, y: f.y0 })) continue;
    const tx = (m.rx ?? m.x * CS) + CS / 2, ty = (m.ry ?? m.y * CS) + CS / 2, sx = f.x0 * CS + CS / 2, sy = f.y0 * CS + CS / 2;
    const col = f.mana ? ['#d090ff', '#a040e0', '#ffffff'] : ['#a0ff80', '#40c040', '#ffffff'];
    ctx.save();
    ctx.globalAlpha = 0.45 * (1 - k); ctx.strokeStyle = col[0]; ctx.lineWidth = 2; ctx.strokeRect(f.x0 * CS + 2, f.y0 * CS + 2, CS - 4, CS - 4);   // 吸われる（撒かれる）土マスが光る
    for (let i = 0; i < 7; i++) {
      const p = Math.min(1, Math.max(0, k * 1.5 - i * 0.08)), q = f.suck ? p : 1 - p;
      const x = sx + (tx - sx) * q + Math.sin((k * 6 + i) * 2) * 3, y = sy + (ty - sy) * q - Math.sin(q * Math.PI) * 6;
      ctx.globalAlpha = 0.9 * (1 - Math.abs(0.5 - p) * 0.8); ctx.fillStyle = col[i % 3]; const z = i % 3 === 2 ? 4 : 6; ctx.fillRect(Math.round(x) - z / 2, Math.round(y) - z / 2, z, z);
    }
    ctx.restore();
  }
  G.suckFx = G.suckFx.filter(f => f.t < f.dur);
  for (const m of G.monsters) if (m.gulp) { const s = Math.sign(m.gulp); m.gulp -= s * dt; if (Math.sign(m.gulp) !== s) m.gulp = 0; }
}

// =====================================================================
//  ダークファンタジー演出
//   ① 石壁・床の汚れ（ひび割れ・苔・湿り・水たまり）を、マスごとに焼き付けた画像で重ねる
//   ② 暗闇ライティング：光源（松明・入口・魔王・勇者の松明・魔法陣…）の外は闇に沈む
//   ③ 壁掛け松明：通路の壁ぎわに一定の間隔で自動で灯る（揺らめく橙の光）
//   ④ 粒子：攻撃の火花・土煙・掘った時の土ぼこり・光の中を舞うホコリ
//   省エネ中・「暗闇演出 OFF」のときは①〜④を描かない（電池・fps優先）
// =====================================================================
const DARK = { on: loadJSON('dungeonEcoDark_v1', true), base: 0.86, k: 4, pathAmb: 0.36, reach: 5 };   // reach：灯の届く範囲の倍率
function darkActive() { return DARK.on && !(typeof ECO !== 'undefined' && ECO.on); }
function setDark(on) { DARK.on = !!on; saveJSON('dungeonEcoDark_v1', DARK.on); const b = document.getElementById('darkBtn'); if (b) b.textContent = `🔥暗闇演出 ${DARK.on ? 'ON' : 'OFF'}`; }

// ---------- ① 汚れの焼き付け画像 ----------
const GRIME = { wall: [], wallWet: [], floor: [], floorWet: [], ready: false };
function grimeMake(kind, wet, seed) {
  const c = newCv(CS, CS), g = c.getContext('2d');
  const r = i => hsh(i, seed, 311);
  const px = (x, y, col) => { if (x < 0 || y < 0 || x > 15 || y > 15) return; g.fillStyle = col; g.fillRect(x * 2, y * 2, 2, 2); };
  const crack = (sx, sy, len) => {   // ひび：暗い線＋片側に光る縁
    let x = sx, y = sy;
    for (let i = 0; i < len; i++) {
      px(x, y, 'rgba(8,5,3,0.62)'); px(x + 1, y, 'rgba(255,236,200,0.10)');
      const d = r(i * 7 + sx * 3 + sy);
      if (d < 0.45) y++; else if (d < 0.7) { x++; y++; } else if (d < 0.9) { x--; y++; } else x += d < 0.95 ? 1 : -1;
      if (r(i + 99 + sx) < 0.12) { px(x + 1, y, 'rgba(8,5,3,0.5)'); }   // 枝分かれ
    }
  };
  const moss = (cx, cy, n) => {      // 苔：濃淡3色の塊
    const cols = ['#1e3214', '#35561c', '#557e26', '#7aa236', '#9cc24a'];
    for (let i = 0; i < n; i++) {
      const a = r(i * 3 + cx) * Math.PI * 2, d = r(i * 5 + cy) * 3.2;
      const x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d * 0.7);
      px(x, y, cols[Math.min(4, (r(i * 11 + cx) * 5) | 0)]); if (r(i * 13 + cy) < 0.3) px(x, y + 1, cols[0]);
    }
  };
  if (kind === 'wall') {
    const nC = 1 + (r(1) < 0.55 ? 1 : 0);
    for (let i = 0; i < nC; i++) crack(2 + ((r(10 + i) * 12) | 0), (r(20 + i) * 5) | 0, 6 + ((r(30 + i) * 8) | 0));
    // 湿った筋：上から垂れる暗い帯と水の光
    const nS = wet ? 2 : (r(40) < 0.4 ? 1 : 0);
    for (let i = 0; i < nS; i++) {
      const sx = 1 + ((r(41 + i) * 13) | 0), len = 5 + ((r(43 + i) * 10) | 0);
      for (let y = 0; y < len; y++) { px(sx, y, `rgba(4,12,22,${(0.22 * (1 - y / len)).toFixed(2)})`); if (y % 3 === 1) px(sx, y, 'rgba(170,215,255,0.16)'); }
      if (wet) px(sx, len, 'rgba(190,230,255,0.45)');   // 垂れる直前の水滴
    }
    if (wet || r(50) < 0.45) moss((r(51) * 14) | 0, 12 + ((r(52) * 3) | 0), wet ? 34 : 18);   // 足元の苔
    if (wet && r(53) < 0.6) moss((r(54) * 14) | 0, (r(55) * 3) | 0, 10);                         // 天井ぎわの苔
  } else {
    // 床：石畳の継ぎ目（2〜3枚の石）
    const sy = 5 + ((r(60) * 6) | 0), sx = 4 + ((r(61) * 8) | 0);
    for (let x = 0; x < 16; x++) { px(x, sy, 'rgba(6,4,2,0.42)'); px(x, sy + 1, 'rgba(255,240,210,0.07)'); }
    for (let y = 0; y < sy; y++) px(sx, y, 'rgba(6,4,2,0.38)');
    const sx2 = 2 + ((r(62) * 12) | 0); for (let y = sy + 2; y < 16; y++) px(sx2, y, 'rgba(6,4,2,0.38)');
    if (r(63) < 0.5) crack((r(64) * 14) | 0, (r(65) * 8) | 0, 4 + ((r(66) * 5) | 0));
    if (wet || r(67) < 0.35) { moss(sx, sy, wet ? 14 : 7); if (wet) moss(sx2, 15, 10); }    // 継ぎ目に生える苔
    if (wet) {   // 水たまり：暗い水面と光の筋（光の筋は描画時に揺らす）
      const cx = 3 + ((r(70) * 9) | 0), cy = 9 + ((r(71) * 4) | 0), w = 4 + ((r(72) * 4) | 0);
      for (let y = -1; y <= 1; y++) for (let x = -w / 2; x <= w / 2; x++) if (Math.abs(x) / (w / 2) + Math.abs(y) < 1.3) px(Math.round(cx + x), cy + y, 'rgba(10,28,44,0.55)');
      px(cx - 1, cy - 1, 'rgba(200,230,255,0.35)');
    }
  }
  return c;
}
function grimeBuild() {
  if (GRIME.ready || typeof document === 'undefined') return;
  for (let v = 0; v < 8; v++) { GRIME.wall.push(grimeMake('wall', false, 100 + v)); GRIME.wallWet.push(grimeMake('wall', true, 200 + v)); GRIME.floor.push(grimeMake('floor', false, 300 + v)); GRIME.floorWet.push(grimeMake('floor', true, 400 + v)); }
  GRIME.ready = true;
}
const wetNear = (x, y) => { const q = G.wq; if (!q) return false; for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const yy = y + b, xx = x + a; if (q[yy] && q[yy][xx] > 0) return true; } return (y / H) > 0.55 && hsh(x, y, 61) < 0.3; };
function drawGrime(x0, y0, x1, y1) {
  if (!darkActive()) return;
  grimeBuild();
  for (let y = Math.max(1, y0); y <= y1; y++) for (let x = x0; x <= x1; x++) grimeCell(x, y);
}
function grimeCell(x, y) {
  { const t = tile(x, y), v = (hsh(x, y, 77) * 8) | 0;
    if (t.t === 'path') { const wet = wetNear(x, y); ctx.drawImage((wet ? GRIME.floorWet : GRIME.floor)[v], x * CS, y * CS);
      if (wet && hsh(x, y, 79) < 0.5) { ctx.fillStyle = `rgba(200,230,255,${(0.10 + 0.08 * Math.sin(animClock * 2.2 + x * 1.3 + y)).toFixed(3)})`; ctx.fillRect(x * CS + 8 + (hsh(x, y, 80) * 10 | 0), y * CS + 20, 6, 2); } }
    else if (t.t === 'soil' || t.t === 'rock') { if (hsh(x, y, 78) < 0.55) ctx.drawImage((wetNear(x, y) ? GRIME.wallWet : GRIME.wall)[v], x * CS, y * CS); }
  }
}

// ---------- ③ 壁掛け松明 ----------
// 通路のマスで、上が壁、左右の少なくとも片方も通路のとき、7マスおきくらいに1本（場所はマスの位置で決まるので毎回同じ）
function sconceAt(x, y) {
  if (y < 2 || !isPath(x, y)) return false;
  const up = tile(x, y - 1).t; if (up !== 'soil' && up !== 'rock') return false;
  if (!(isPath(x - 1, y) || isPath(x + 1, y))) return false;
  return ((x + y * 3) % 6 === 0) && hsh(x, y, 91) < 0.8;
}
let scCache = { key: '', list: [] };
function wallSconces(x0, y0, x1, y1) { const key = x0 + ',' + y0 + ',' + x1 + ',' + y1 + ',' + (G.digCount || 0) + ',' + G.stageIdx + ',' + (animClock * 2 | 0); if (scCache.key === key) return scCache.list; const out = []; for (let y = Math.max(2, y0); y <= y1; y++) for (let x = x0; x <= x1; x++) if (sconceAt(x, y)) out.push({ x: x * CS + 16, y: y * CS + 2, i: x * 13 + y }); scCache = { key, list: out }; return out; }
function drawSconce(s) {
  const x = Math.round(s.x), y = Math.round(s.y);
  ctx.fillStyle = '#1a120a'; ctx.fillRect(x - 3, y + 6, 6, 3); ctx.fillRect(x - 1, y + 2, 2, 6);   // 鉄の受け
  ctx.fillStyle = '#4a3a2a'; ctx.fillRect(x - 4, y + 5, 8, 1);
  const f = ((animClock * 10 + s.i * 0.7) | 0) % 3, fl = [[4, 6], [3, 7], [5, 5]][f];
  ctx.fillStyle = '#ff6a10'; ctx.fillRect(x - 2, y - fl[1] + 3, 4, fl[1]);
  ctx.fillStyle = '#ffc040'; ctx.fillRect(x - 1, y - fl[0] + 3, 2, fl[0] - 1);
  ctx.fillStyle = '#fff2c0'; ctx.fillRect(x - 1, y + 1, 2, 1);
}
const torchFlick = (i) => 0.86 + Math.sin(animClock * 8.3 + i * 2.1) * 0.06 + Math.sin(animClock * 21.7 + i) * 0.05 + Math.sin(animClock * 3.1 + i * 0.5) * 0.04;

// ---------- ② 暗闇 ----------
let dkCv = null, dkG = null, lightStamp = null;
function makeStamp() {
  const s = newCv(128, 128), g = s.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.35, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return s;
}
let dkPip = [null, null], dkBig = null, dkBigG = null;
function drawDarkness(x0, y0, x1, y1, vis) {
  if (!darkActive() || !ctx.getTransform) return;
  const T = ctx.getTransform(), S = DARK.k;
  const pad = ctx === mainCtx ? 10 : 0, w = Math.ceil(cv.width / S) + pad * 2, h = Math.ceil(cv.height / S) + pad * 2;   // pad：カメラが動いた分だけずらして使い回すための余白
  const own = ctx === mainCtx; if (!own) { const t = [dkCv, dkG]; dkCv = dkPip[0]; dkG = dkPip[1]; dkPip = t; }   // ワイプ画面は別の板に作る（本画面の板を壊さない）
  const keepK = own ? null : [DARK.tk, DARK.te, DARK.tf, DARK.fr];
  if (!dkCv) { dkCv = newCv(w, h); dkG = dkCv.getContext('2d'); lightStamp = lightStamp || makeStamp(); }
  if (dkCv.width !== w || dkCv.height !== h) { dkCv.width = w; dkCv.height = h; }
  const g = dkG;
  const tk = T.a + ',' + T.d + ',' + w + ',' + h + ',' + pad, lim = (pad - 2) * S, near = pad ? Math.abs(T.e - DARK.te) < lim && Math.abs(T.f - DARK.tf) < lim : Math.round(T.e) === Math.round(DARK.te) && Math.round(T.f) === Math.round(DARK.tf);
  const zm = own && BK.on && Math.abs(CS * T.a - Math.round(CS * T.a)) > 1e-6, bx = -T.e / T.a, by = -T.f / T.d;   // zm：拡大・縮小の途中
  let keep = DARK.tk === tk && near;
  if (!keep && own && BK.on && DARK.ta && DARK.tw === w + ',' + h && (zm || DARK.zm) && Math.abs(T.a / DARK.ta - 1) < 0.16) {   // 倍率が少し変わっただけなら、前の暗闇を伸び縮みさせて使う（画面をおおえている間だけ）
    const u = S / DARK.ta, lx = (-DARK.te - pad * S) / DARK.ta + u, ly = (-DARK.tf - pad * S) / DARK.ta + u;
    keep = bx >= lx && by >= ly && bx + cv.width / T.a <= lx + (w - 2) * u && by + cv.height / T.d <= ly + (h - 2) * u;
  }
  DARK.fr = (DARK.fr || 0) + 1;
  if (ctx !== mainCtx || !(DARK.fr < ((G.projectiles || []).length ? 2 : 4) && keep)) {   // 光はもともとぼやけているので1秒15回で十分なめらか（飛び道具が光る間は30回。カメラが動いた分はずらして貼る）
  DARK.fr = 0;
  DARK.tk = tk; DARK.te = T.e; DARK.tf = T.f; if (own) { DARK.up = true; DARK.ta = T.a; DARK.tw = w + ',' + h; DARK.zm = zm; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, w, h);
  g.fillStyle = `rgba(3,2,8,${DARK.base})`; g.fillRect(0, 0, w, h);
  g.setTransform(T.a / S, T.b / S, T.c / S, T.d / S, T.e / S + pad, T.f / S + pad);
  g.globalCompositeOperation = 'destination-out';
  // 地上は明るいまま、地下へ入るほど暗く
  const wx0 = (x0 - 4) * CS, ww = (x1 - x0 + 9) * CS;
  g.fillStyle = '#000'; g.fillRect(wx0, -CS * 60, ww, CS * 61);
  const gr = g.createLinearGradient(0, CS, 0, CS * 3.5); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(wx0, CS, ww, CS * 2.5);
  const ga = T.a / S, ge = T.e / S + pad, gf = T.f / S + pad;
  const hole = (x, y, r, a) => { r *= DARK.reach; g.globalAlpha = Math.max(0, Math.min(1, a)); if (!own || !BK.on) { g.drawImage(lightStamp, x - r, y - r, r * 2, r * 2); return; }
    const im = holeAt(r * ga, zm), R = im.width / 2; holes.push(im, Math.round(x * ga + ge) - R, Math.round(y * ga + gf) - R, g.globalAlpha); };   // 大きさごとに焼いた光を等倍で重ねる（引き伸ばしながら重ねるより10倍以上軽い）
  const holes = []; if (own) trimSizes(holeSizes, 60);
  // 通路はうっすら見える（自分の掘った道筋は分かるように）
  g.globalAlpha = DARK.pathAmb; g.fillStyle = '#000';
  for (let y = Math.max(1, y0); y <= y1; y++) { let a = -1; for (let x = x0; x <= x1 + 1; x++) { const p = x <= x1 && isPath(x, y); if (p && a < 0) a = x; if (!p && a >= 0) { g.fillRect(a * CS, y * CS, (x - a) * CS, CS); a = -1; } } }
  // 光源
  TORCHES().forEach((t, i) => hole(t.x + 1, t.y, 150 * torchFlick(i), 1));
  for (const s of wallSconces(x0, y0, x1, y1)) hole(s.x, s.y + 8, 125 * torchFlick(s.i), 0.95);
  hole(ENTRANCE.x * CS + 16, ENTRANCE.y * CS + 24, 170, 1);
  const mo = G.maou; if (mo && mo.placed && !mo.carried && mo.rx != null) hole(mo.rx + 16, mo.ry + 16, 130, 0.9);
  for (const hr of allHeroes()) if (hr.rx != null && vis(hr)) hole(hr.rx + 16, hr.ry + 14, (hr.camp ? 130 : 105) * torchFlick(hr.x + hr.y), 0.95);   // 勇者の松明
  let n = 0; for (const m of G.monsters) { if (m.dead || m.rx == null || !vis(m)) continue; if (++n > 160) break; hole(m.rx + 16, m.ry + 16, MONSTERS[m.kind] && MONSTERS[m.kind].apexScale ? 90 : 42, 0.6); }   // 魔物の気配（自分の魔物は見える）
  for (const c of G.circles) if (vis(c)) hole(c.x * CS + 16, c.y * CS + 18, 40 + Math.min(c.charge || 0, 300) * 0.25, 0.8);
  for (const k of G.crystals || []) if (vis(k)) hole(k.x * CS + 16, k.y * CS + 12, 95, 0.9);
  for (const s of G.springs || []) if (s.left > 0 && vis(s)) hole(s.x * CS + 16, s.y * CS + 16, 70, 0.7);
  for (const mg of G.magmaList || []) if (vis(mg)) hole(mg.x * CS + 16, mg.y * CS + 16, 95, 0.9);
  for (const k of G.lotus || []) { const x = k % W, y = (k / W) | 0; if (vis({ x, y }) && lotusStage(k) >= 3) hole(x * CS + 16, y * CS + 10, 60, 0.7); }
  for (const pr of G.projectiles || []) { const tt = Math.min(1, pr.t / pr.dur); hole(pr.x0 + (pr.tx * CS + 16 - pr.x0) * tt, pr.y0 + (pr.ty * CS + 16 - pr.y0) * tt, pr.kind === 'arrow' ? 26 : 70, 0.9); }
  for (const e of G.effects) { if (e.x == null) continue; const big = { breath: 110, shock: e.big ? 120 : 50, hellfire: 90, darkboom: 110, bigmeteor: 160, vortex: 100, magic: 60, flare: 80, hit: 40 }[e.kind]; if (big) hole(e.x * CS + 16, e.y * CS + 16, big, 0.85); }
  for (const p of PFX.list) if (p.k === 'spark' && p.life > 0.15) hole(p.x, p.y, 16, 0.5);
  if (typeof hover !== 'undefined' && hover && (G.phase === 'play' || G.phase === 'prep')) hole(hover.x * CS + 16, hover.y * CS + 16, 60, 0.55);   // カーソルの周りは少し見える（掘る場所が分かるように）
  if (holes.length) { g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; for (let i = 0; i < holes.length; i += 4) { const im = holes[i], hx = holes[i + 1], hy = holes[i + 2]; if (hx > w || hy > h || hx + im.width < 0 || hy + im.height < 0) continue; g.globalAlpha = holes[i + 3]; g.drawImage(im, hx, hy); } g.imageSmoothingEnabled = true; }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  // 画面へ（ぼかして広げる＝柔らかい影）
  const ta = own && DARK.ta ? DARK.ta : T.a, ix = (-DARK.te - pad * S) / ta, iy = (-DARK.tf - pad * S) / ta;   // 作った時のカメラ位置に貼る
  if (own && BK.on && (zm || ta !== T.a)) { ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low'; ctx.drawImage(dkCv, 0, 0, w, h, ix, iy, w * S / ta, h * S / ta); ctx.restore(); DARK.up = true; }
  else if (own && BK.on) {                              // なめらかな引き伸ばしは1コマで一番重い処理だった → 作り直した時だけ伸ばして取っておき、普段は等倍で貼る
    if (!dkBig) { dkBig = newCv(w * S, h * S); dkBigG = dkBig.getContext('2d'); DARK.up = true; }
    if (dkBig.width !== w * S || dkBig.height !== h * S) { dkBig.width = w * S; dkBig.height = h * S; DARK.up = true; }
    if (DARK.up) { DARK.up = false; dkBigG.globalCompositeOperation = 'copy'; dkBigG.imageSmoothingEnabled = true; dkBigG.drawImage(dkCv, 0, 0, w, h, 0, 0, w * S, h * S); }
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(dkBig, 0, 0, w * S, h * S, ix, iy, w * S / T.a, h * S / T.d); ctx.restore();
  } else { ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(dkCv, 0, 0, w, h, ix, iy, w * S / T.a, h * S / T.d); ctx.restore(); }
  if (keepK) { [DARK.tk, DARK.te, DARK.tf, DARK.fr] = keepK; const t = [dkCv, dkG]; dkCv = dkPip[0]; dkG = dkPip[1]; dkPip = t; }
  // 松明の暖かい照り返し（加算）
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  if (!warmStamp) { warmStamp = newCv(64, 64); const wg = warmStamp.getContext('2d'), gg = wg.createRadialGradient(32, 32, 0, 32, 32, 32); gg.addColorStop(0, 'rgba(255,140,50,1)'); gg.addColorStop(1, 'rgba(255,90,20,0)'); wg.fillStyle = gg; wg.fillRect(0, 0, 64, 64); }
  ctx.imageSmoothingEnabled = true; if (own) trimSizes(warmSizes, 50);
  const warm = (x, y, r, a) => { r *= Math.min(DARK.reach, 2) * 0.8; ctx.globalAlpha = Math.min(1, a);
    if (!own || !BK.on || r * T.a > 260) { ctx.drawImage(warmStamp, x - r, y - r, r * 2, r * 2); return; }
    const R = Math.max(4, Math.round(r * T.a / 3) * 3), im = warmAt(R); ctx.drawImage(im, (Math.round(x * T.a + T.e) - R - T.e) / T.a, (Math.round(y * T.d + T.f) - R - T.f) / T.d, R * 2 / T.a, R * 2 / T.d); };   // 照り返しは焼き付けた画像を広げて描く（毎回グラデーションを作らない）
  TORCHES().forEach((t, i) => warm(t.x + 1, t.y, 70 * torchFlick(i), 0.16 * torchFlick(i)));
  for (const s of wallSconces(x0, y0, x1, y1)) { drawSconce(s); warm(s.x, s.y + 4, 60 * torchFlick(s.i), 0.14 * torchFlick(s.i)); }
  ctx.globalAlpha = 1; ctx.restore();
}
let warmStamp = null;
const holeSizes = new Map();
// 古い大きさの絵を片付ける。描いている途中で消すと「これから貼る絵」まで消えるので、1コマの始めにだけ呼ぶ
function trimSizes(m, max) { while (m.size > max) { const k = m.keys().next().value; m.get(k).width = 0; m.delete(k); } }
function holeAt(r, zm) {                                   // 光の穴：半径（1/4の細かさでのドット）ごとに1回だけ焼く。大きい光ほど刻みを粗く
  const st = zm && r > 20 ? 8 : r > 48 ? 4 : r > 20 ? 2 : 1, R = Math.max(2, Math.round(r / st) * st); let c = holeSizes.get(R); if (c) return c;
  c = newCv(R * 2, R * 2); const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(lightStamp, 0, 0, R * 2, R * 2); holeSizes.set(R, c); return c;
}
const warmSizes = new Map();
function warmAt(R) {                                   // 松明の照り返し：半径（画面のドット）ごとに1回だけ焼く
  let c = warmSizes.get(R); if (c) return c;
  c = newCv(R * 2, R * 2); const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(warmStamp, 0, 0, R * 2, R * 2); warmSizes.set(R, c); return c;
}

// ---------- ④ 粒子 ----------
const PFX = { list: [], max: 420, motes: [] };
function pfxAdd(p) { if (PFX.list.length >= PFX.max) PFX.list.shift(); PFX.list.push(p); }
function pfxSparks(x, y, n, hot) {
  if (!darkActive()) return;
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 60 + Math.random() * 140; pfxAdd({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.35 + Math.random() * 0.35, max: 0.7, c: hot || (Math.random() < 0.5 ? '#ffd060' : '#ff8a20') }); }
}
function pfxPuff(x, y, n, col) {
  if (!darkActive()) return;
  for (let i = 0; i < n; i++) pfxAdd({ k: 'puff', x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 8, vx: (Math.random() - 0.5) * 30, vy: -8 - Math.random() * 18, r: 4 + Math.random() * 4, life: 0.6 + Math.random() * 0.5, max: 1.1, c: col || '120,96,70' });
}
function pfxChips(x, y, n, col) {
  if (!darkActive()) return;
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, v = 50 + Math.random() * 90; pfxAdd({ k: 'chip', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.4, max: 0.9, c: col || '#5a4632', s: Math.random() < 0.5 ? 2 : 3 }); }
}
function pfxTick(dt) {
  dt = Math.min(0.05, dt || 0.016);
  for (const p of PFX.list) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.k === 'spark') { p.vy += 380 * dt; p.vx *= 0.985; }
    else if (p.k === 'chip') { p.vy += 420 * dt; }
    else { p.vx *= 0.96; p.vy *= 0.96; p.r += 10 * dt; }
  }
  PFX.list = PFX.list.filter(p => p.life > 0);
}
// 暗闇の前：土煙・破片（闇に沈む）
function drawPfxBack() {
  if (!darkActive() || !PFX.list.length) return;
  for (const p of PFX.list) {
    const a = Math.max(0, p.life / p.max);
    if (p.k === 'puff') { ctx.fillStyle = `rgba(${p.c},${(0.42 * a).toFixed(3)})`; const r = Math.round(p.r); ctx.fillRect(Math.round(p.x - r), Math.round(p.y - r / 2), r * 2, r); ctx.fillRect(Math.round(p.x - r / 2), Math.round(p.y - r), r, r * 2); }
    else if (p.k === 'chip') { ctx.globalAlpha = Math.min(1, a * 2); ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s); ctx.globalAlpha = 1; }
  }
}
// 暗闇の後：火花（自分で光る）・光の中を舞うホコリ
function drawPfxFront(dt, x0, y0, x1, y1) {
  if (!darkActive()) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const p of PFX.list) if (p.k === 'spark') {
    const a = Math.max(0, p.life / p.max); ctx.globalAlpha = Math.min(1, a * 1.6); ctx.strokeStyle = p.c; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); ctx.stroke();
  }
  // 舞うホコリ：光源の近くにだけ、ゆっくり漂う粒（光を受けてチラッと光る）
  const src = TORCHES().concat(wallSconces(x0, y0, x1, y1)).concat([{ x: ENTRANCE.x * CS + 16, y: ENTRANCE.y * CS + 30 }]);
  while (PFX.motes.length < Math.min(70, src.length * 9)) { const s = src[(Math.random() * src.length) | 0]; PFX.motes.push({ x: s.x + (Math.random() - 0.5) * 150 * DARK.reach, y: s.y + (Math.random() - 0.3) * 110 * DARK.reach, vx: (Math.random() - 0.5) * 6, vy: -2 - Math.random() * 5, ph: Math.random() * 6, life: 4 + Math.random() * 6, sx: s.x, sy: s.y }); }
  const mb = [];
  for (const m of PFX.motes) {
    m.life -= dt; m.x += (m.vx + Math.sin(animClock * 0.9 + m.ph) * 4) * dt; m.y += m.vy * dt;
    const d = Math.hypot(m.x - m.sx, m.y - m.sy), near = Math.max(0, 1 - d / (150 * DARK.reach));
    const tw = 0.35 + 0.65 * Math.max(0, Math.sin(animClock * 2.4 + m.ph));
    const al = Math.round(Math.min(1, m.life) * near * tw * 0.8 * 20); if (al > 0) (mb[al] = mb[al] || []).push(m);
  }
  ctx.fillStyle = '#ffe2b0'; mb.forEach((L, al) => { ctx.globalAlpha = al / 20; ctx.beginPath(); for (const m of L) ctx.rect(Math.round(m.x), Math.round(m.y), 1.5, 1.5); ctx.fill(); });
  PFX.motes = PFX.motes.filter(m => m.life > 0);
  ctx.restore();
}

// =====================================================================
//  キャラの見た目と動き（60fps の補間で毎フレーム計算）
//   ・輪郭線と立体感：ドット絵の外側に濃い縁、上側にハイライト、下側に陰（焼き付けてキャッシュ）
//   ・接地影：足元に半透明の楕円。跳ねると小さく薄くなる
//   ・待機：呼吸で上下にゆれ、ときどきキョロキョロ振り向く（全キャラ）
//   ・歩行：勇者はピョコピョコ弾む／コケ・スライムは伸び縮み（既存の monPose に上乗せ）
//   ・攻撃：一瞬ためてから前へ踏み込む／捕食：モグモグ＋ハート・音符／被弾：ヒットストップ＋白→赤フラッシュ＋ノックバック
// =====================================================================
const ANIM = { lookEvery: 4.5, lookDur: 0.7, breath: 0.035, lunge: 8, kb: 7 };

// ---------- 輪郭線・ハイライト・陰 ----------
const CRISP = new WeakMap();
function crispen(src) {
  if (!src || !src.getContext && !(src instanceof HTMLCanvasElement)) return src;
  let c = CRISP.get(src); if (c) return c;
  const w = src.width, h = src.height; if (!w || !h) return src;
  c = document.createElement('canvas'); c.width = w; c.height = h;
  for (const k of Object.keys(src)) c[k] = src[k];                 // smooth などの印を引き継ぐ
  const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  let im; try { im = g.getImageData(0, 0, w, h); } catch (e) { CRISP.set(src, src); return src; }
  const d = im.data, o = new Uint8ClampedArray(d), t = src.smooth ? (PIX_SMOOTH.k | 0) : 1;
  const A = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : o[(y * w + x) * 4 + 3];
  const L = i => (o[i] * 0.299 + o[i + 1] * 0.587 + o[i + 2] * 0.114) / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = o[i + 3];
    if (a < 100) {   // 透明な所：隣に明るめの体があれば濃い輪郭を置く（もともと黒縁の絵には足さない）
      let near = false;
      for (const [ax, ay] of [[t, 0], [-t, 0], [0, t], [0, -t]]) { const j = ((y + ay) * w + (x + ax)) * 4; if (A(x + ax, y + ay) > 160 && L(j) > 0.2) { near = true; break; } }
      if (near) { d[i] = 22; d[i + 1] = 12; d[i + 2] = 18; d[i + 3] = 235; }
      continue;
    }
    if (L(i) < 0.2) continue;
    const up = A(x, y - t) < 100, dn = A(x, y + t) < 100, rt = A(x + t, y) < 100, lf = A(x - t, y) < 100;
    if (up || (lf && !dn)) { d[i] = d[i] + (255 - d[i]) * 0.32; d[i + 1] = d[i + 1] + (255 - d[i + 1]) * 0.32; d[i + 2] = d[i + 2] + (240 - d[i + 2]) * 0.28; }   // 上・左の縁にハイライト
    else if (dn || rt) { d[i] *= 0.7; d[i + 1] *= 0.68; d[i + 2] *= 0.75; }                                                                            // 下・右の縁に陰
  }
  g.putImageData(im, 0, 0);
  CRISP.set(src, c); return c;
}
{ const _cf = charFrame; charFrame = function (id, f) { return crispen(_cf(id, f)); }; }
if (typeof variantFrame === 'function') { const _vf = variantFrame; variantFrame = function (...a) { return crispen(_vf(...a)); }; }

// ---------- 接地影 ----------
let SH_LIFT = 0;
shadow = function (px, py, w) {
  const lift = Math.max(0, -SH_LIFT); SH_LIFT = 0;
  const k = Math.max(0.55, 1 - lift / 18), rw = w * 0.62 * k, rh = 3.6 * k;
  if (BK.on && stamp('sh' + w + '|' + k.toFixed(2), px + CS / 2, py + CS - 2.5, 24, 6, g => {   // 電池対策：同じ形の影は1枚に作り置き
    g.fillStyle = `rgba(0,0,0,${(0.42 * k).toFixed(3)})`; g.beginPath(); g.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = `rgba(0,0,0,${(0.22 * k).toFixed(3)})`; g.beginPath(); g.ellipse(0, 0, rw * 0.55, rh * 0.6, 0, 0, Math.PI * 2); g.fill(); })) return;
  ctx.save(); ctx.fillStyle = `rgba(0,0,0,${(0.42 * k).toFixed(3)})`;
  ctx.beginPath(); ctx.ellipse(px + CS / 2, py + CS - 2.5, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(0,0,0,${(0.22 * k).toFixed(3)})`;
  ctx.beginPath(); ctx.ellipse(px + CS / 2, py + CS - 2.5, rw * 0.55, rh * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
};

// ---------- 共通の動き ----------
const isBusy = o => o.moving || o.atkAnim > 0 || o.hurtT > 0 || o.munchT > 0 || o.stun > 0 || o.pupa > 0 || o.biteSeq;
function lookAway(o) {   // 待機中、ときどき反対を向いて様子をうかがう
  if (isBusy(o) || (o.st && o.st.sleep > 0)) return false;
  const ph = (o.phase || ((o.uid || o.x * 7 + o.y) % 97) / 97);
  const k = ((animClock + ph * 13) % ANIM.lookEvery) / ANIM.lookEvery;
  return k > 1 - ANIM.lookDur / ANIM.lookEvery;
}
function atkLunge(o) {   // 0→1 の攻撃の進み具合から、ためて踏み込む量（前向きが＋）
  if (!(o.atkAnim > 0) || o.biteSeq) { o._atkMax = 0; return 0; }
  if (!o._atkMax || o.atkAnim > o._atkMax) o._atkMax = o.atkAnim;
  const p = 1 - o.atkAnim / o._atkMax;
  return p < 0.25 ? -p / 0.25 * 2 : Math.sin((p - 0.25) / 0.75 * Math.PI) * ANIM.lunge;
}
function kbOff(o) {      // ノックバック：吹き飛んで戻る（最初の一瞬は止まって小刻みに震える）
  if (!(o.hurtT > 0)) return [0, 0];
  const p = 1 - o.hurtT / (o.hurtMax || 0.32);
  if (o.hitStop > 0) return [((animClock * 60) | 0) % 2 ? 1 : -1, 0];
  const s = Math.sin(Math.min(1, p * 1.4) * Math.PI) * ANIM.kb;
  return [o.kbDir * s, -s * 0.35];
}
function hurtFlash(o) {  // 0〜1：はじめは白、あとは赤
  if (!(o.hurtT > 0)) return null;
  const p = 1 - o.hurtT / (o.hurtMax || 0.32);
  return p < 0.25 ? { col: '#ffffff', a: 0.85 } : { col: '#ff2a2a', a: 0.6 * (1 - (p - 0.25) / 0.75) };
}
const redCache = new WeakMap();
function tintFrame(im, col) {
  let m = redCache.get(im); if (!m) { m = {}; redCache.set(im, m); }
  if (m[col]) return m[col];
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; for (const k of Object.keys(im)) c[k] = im[k];
  const g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height);
  return (m[col] = c);
}

// ---------- 魔物：待機・捕食・被弾のポーズを既存の歩き方に上乗せ ----------
{ const _mp = monPose; monPose = function (m) {
    const P = _mp(m);
    if (!m.moving && P.mo !== 'float' && P.mo !== 'swim') {   // 呼吸：ゆっくり膨らんで縮む
      const b = Math.sin(animClock * 2.4 + (m.phase || 0) * 6);
      if (P.mo === 'moss') { P.sy *= 1 + b * 0.04; P.sx *= 1 - b * 0.03; }
      else { P.sy *= 1 + b * ANIM.breath; P.sx *= 1 - b * ANIM.breath * 0.6; P.dy += Math.round(b * 0.8); }
    }
    if (m.moving && P.mo === 'moss') {   // 這うたびに前へ伸びて縮む（スクワッシュ＆ストレッチを強めに）
      const s = Math.sin((m.walkD || 0) * Math.PI * 3);
      P.sx *= 1 + 0.06 * s; P.sy *= 1 - 0.06 * s; P.rot = (m.dirX || 0) * 0.05 * s;
    }
    if (m.munchT > 0) {                  // モグモグ：口を動かすように縦にリズムよく潰れる
      const s = Math.sin(animClock * 22);
      P.sy *= 1 - 0.09 * Math.max(0, s); P.sx *= 1 + 0.07 * Math.max(0, s);
    }
    if (m.hurtT > 0 && !(m.hitStop > 0)) { const p = 1 - m.hurtT / (m.hurtMax || 0.32); const q = Math.sin(Math.min(1, p * 2) * Math.PI) * 0.12; P.sx *= 1 + q; P.sy *= 1 - q; P.rot += -m.kbDir * q * 0.6; }   // 被弾：ぐしゃっと潰れる
    SH_LIFT = P.dy;
    return P;
  }; }
{ const _dm = drawMonster; drawMonster = function (m) {
    ensureR(m);
    const look = lookAway(m), lg = atkLunge(m), [kx, ky] = kbOff(m), dir = m.faceR ? 1 : -1;
    const ox = Math.round(dir * lg + kx), oy = Math.round(-Math.max(0, lg) * 0.25 + ky);
    const fr0 = m.faceR, fl0 = m.flash, wf0 = whiteFrame;
    if (look) m.faceR = !m.faceR;
    const hf = hurtFlash(m);
    if (hf) { m.flash = Math.max(m.flash || 0, hf.a / 1.6); if (hf.col !== '#ffffff') whiteFrame = (id, f) => tintFrame(charFrame(id, f), hf.col); }
    m.rx += ox; m.ry += oy;
    try { _dm(m); } finally { m.rx -= ox; m.ry -= oy; m.faceR = fr0; m.flash = fl0; whiteFrame = wf0; }
    if (m.munchT > 0) drawMunch(m);
  }; }
// 捕食のハートと音符：口元からふわっと上がる
function drawMunch(m) {
  const k = 1.1 - m.munchT, cx = m.rx + 16;
  for (let i = 0; i < 3; i++) {
    const t = k - i * 0.22; if (t < 0 || t > 0.8) continue;
    const a = 1 - t / 0.8, x = cx + (i - 1) * 9 + Math.sin(t * 9 + i) * 3, y = m.ry + 2 - t * 26;
    ctx.globalAlpha = a;
    if (i === 1) put('note', Math.round(x - 6), Math.round(y - 6), 12);
    else { ctx.fillStyle = '#ff5c9a'; const X = Math.round(x), Y = Math.round(y); ctx.fillRect(X - 3, Y - 2, 2, 2); ctx.fillRect(X + 1, Y - 2, 2, 2); ctx.fillRect(X - 4, Y - 1, 8, 2); ctx.fillRect(X - 3, Y + 1, 6, 1); ctx.fillRect(X - 2, Y + 2, 4, 1); ctx.fillRect(X - 1, Y + 3, 2, 1); ctx.fillStyle = '#ffd0e4'; ctx.fillRect(X - 3, Y - 2, 1, 1); }
  }
  ctx.globalAlpha = 1;
  if (((animClock * 8) | 0) % 2 && m.munchT > 0.3) { ctx.fillStyle = 'rgba(255,240,200,0.8)'; ctx.fillRect(Math.round(cx + (m.faceR ? 9 : -11)), Math.round(m.ry + 18), 2, 2); }   // 食べかすの粒
}

// ---------- 勇者：歩くリズムで弾む・呼吸・キョロキョロ・踏み込み・被弾 ----------
function heroPose(h) {
  let dy = 0, sx = 1, sy = 1, rot = 0;
  if (h.moving) {
    const s = Math.sin(h.walk * Math.PI / 2), a = Math.abs(s);
    dy = -a * 4; rot = s * 0.07;
    const land = 1 - a; if (land > 0.75) { sy = 1 - (land - 0.75) * 0.32; sx = 1 + (land - 0.75) * 0.24; }   // 着地でちょっと潰れる
  } else if (!(h.st && h.st.sleep > 0)) {
    const b = Math.sin(animClock * 2.2 + ((h.uid || h.x) % 7));
    sy = 1 + b * ANIM.breath; sx = 1 - b * ANIM.breath * 0.6; dy = Math.round(b * 0.6);
  }
  if (h.hurtT > 0 && !(h.hitStop > 0)) { const p = 1 - h.hurtT / (h.hurtMax || 0.32); const q = Math.sin(Math.min(1, p * 2) * Math.PI) * 0.1; sx *= 1 + q; sy *= 1 - q; rot += -h.kbDir * q * 0.7; }
  if (h.atkAnim > 0 && !h.moving) { const p = 1 - h.atkAnim / (h._atkMax || 0.25); if (p > 0.25) rot += (h.faceR ? 1 : -1) * Math.sin((p - 0.25) / 0.75 * Math.PI) * 0.12; }   // 振りかぶって前のめり
  return { dy: Math.round(dy), sx, sy, rot };
}
{ const _dh = drawHero; drawHero = function (h, isLeader) {
    ensureR(h);
    const look = lookAway(h), lg = atkLunge(h), [kx, ky] = kbOff(h), dir = h.faceR ? 1 : -1;
    const ox = Math.round(dir * lg + kx), oy = Math.round(ky);
    const fr0 = h.faceR; if (look) h.faceR = !h.faceR;
    h.rx += ox; h.ry += oy;
    HERO_POSE = heroPose(h);
    try { _dh(h, isLeader); } finally { h.rx -= ox; h.ry -= oy; h.faceR = fr0; HERO_POSE = null; }
  }; }
let HERO_POSE = null;

// =====================================================================
//  自然な動きの演出（60fps で毎フレーム計算）
//   ① 水：滝つぼのしぶき・波紋、流れに乗る泡、滝の上からこぼれる水滴
//   ② 壁が壊れる：ひびが走って、土のかけらが回転しながら飛び散り、床で跳ねて消える＋土煙
//   ③ 養分・魔分：土が脈打つように光り、光の玉が弧を描いて尾を引きながら流れる（吸う＝加速して吸い込まれる／吐く＝ふわっと広がって土へ沈む）
//   ④ 魔法・ブレス：炎は揺らめきながら立ち上り、冷気はきらめき、闇は渦を巻いて広がる。飛ぶ魔法弾は尾を引く
//   演出OFF（FXS.on=false）の時は今までの簡易表示
// =====================================================================
const FX2 = { list: [], max: 600, last: 0, waterT: 0 };
function fx2Add(p) { if (FX2.list.length >= FX2.max) FX2.list.splice(0, 40); FX2.list.push(p); return p; }
const rr = (a, b) => a + Math.random() * (b - a);

// ---------- 光の玉（加算で描く柔らかい丸） ----------
const orbCache = new Map();
function orbStamp(col) {
  let c = orbCache.get(col); if (c) return c;
  c = newCv(32, 32); const g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, col); gr.addColorStop(0.55, col.replace(/[\d.]+\)$/, '0.35)')); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32); orbCache.set(col, c); return c;
}
function orb(x, y, r, col, a = 1) { ctx.globalAlpha = Math.max(0, Math.min(1, a)); ctx.drawImage(orbStamp(col), x - r, y - r, r * 2, r * 2); }

// ---------- 粒子の種類 ----------
// flame：揺らぎながら上へ。色は 白→黄→橙→赤→煙
// frost：ゆっくり落ちるきらめき／dark：渦を巻いて外へ／drop：放物線で落ちる水滴／ring：広がる波紋／foam：流れに乗る泡
// chunk：回転しながら飛んで床で跳ねる土のかけら／smoke：ふくらみながら薄れる煙
const FLAME_COL = [[255, 255, 230], [255, 236, 120], [255, 170, 50], [240, 80, 20], [150, 30, 20], [60, 40, 40]];
function flameCol(k) { const f = Math.min(FLAME_COL.length - 1.001, k * (FLAME_COL.length - 1)), i = f | 0, u = f - i, a = FLAME_COL[i], b = FLAME_COL[i + 1]; return `rgba(${Math.round(a[0] + (b[0] - a[0]) * u)},${Math.round(a[1] + (b[1] - a[1]) * u)},${Math.round(a[2] + (b[2] - a[2]) * u)},0.9)`; }
function fx2Flames(x, y, n, spread, up, big) {
  for (let i = 0; i < n; i++) fx2Add({ k: 'flame', x: x + rr(-spread, spread), y: y + rr(-spread * 0.5, spread * 0.5), vx: rr(-14, 14), vy: -rr(up * 0.5, up), life: 0, max: rr(0.35, 0.7) * (big || 1), s: rr(4, 8) * (big || 1), ph: Math.random() * 6 });
}
function fx2Frost(x, y, n, spread) { for (let i = 0; i < n; i++) fx2Add({ k: 'frost', x: x + rr(-spread, spread), y: y + rr(-spread, spread), vx: rr(-10, 10), vy: rr(-20, 10), life: 0, max: rr(0.4, 0.9), s: rr(2, 4) }); }
function fx2Dark(x, y, n, r0) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; fx2Add({ k: 'dark', cx: x, cy: y, a, r: r0 * rr(0.2, 0.6), vr: rr(40, 90), va: rr(3, 6) * (Math.random() < 0.5 ? 1 : -1), life: 0, max: rr(0.5, 0.9), s: rr(3, 6) }); } }
function fx2Chunks(x, y, cols, n) {
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + rr(-1.3, 1.3), v = rr(60, 150); fx2Add({ k: 'chunk', x: x + rr(-8, 8), y: y + rr(-8, 8), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, rot: rr(0, 6), vrot: rr(-12, 12), life: 0, max: rr(0.6, 0.95), s: (rr(4, 9) | 0), c: cols[i % cols.length], floor: y + 14 + rr(-2, 2), b: 0 }); }
}
function fx2Smoke(x, y, n, col, big) { for (let i = 0; i < n; i++) fx2Add({ k: 'smoke', x: x + rr(-10, 10), y: y + rr(-6, 6), vx: rr(-25, 25), vy: rr(-30, -6), life: 0, max: rr(0.6, 1.1), s: rr(5, 9) * (big || 1), c: col || '130,104,78' }); }

function fx2Tick(dt) {
  for (const p of FX2.list) {
    p.life += dt;
    switch (p.k) {
      case 'flame': p.x += (p.vx + Math.sin(p.life * 14 + p.ph) * 18) * dt; p.y += p.vy * dt; p.vy -= 30 * dt; break;
      case 'frost': p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 25 * dt; break;
      case 'dark': p.a += p.va * dt; p.r += p.vr * dt; p.vr *= 0.97; break;
      case 'drop': p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; if (p.floor && p.y > p.floor) { p.life = p.max; fx2Add({ k: 'ring', x: p.x, y: p.floor, life: 0, max: 0.45, s: 3 }); } break;
      case 'ring': break;
      case 'foam': p.x += p.vx * dt; p.y += Math.sin(p.life * 5 + p.ph) * 4 * dt; break;
      case 'chunk': p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.rot += p.vrot * dt;
        if (p.y > p.floor && p.vy > 0) { p.y = p.floor; if (p.b < 2) { p.vy *= -0.38; p.vx *= 0.6; p.vrot *= 0.5; p.b++; } else { p.vy = 0; p.vx *= 0.8; p.vrot = 0; } } break;
      case 'smoke': p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96; p.s += 9 * dt; break;
    }
  }
  FX2.list = FX2.list.filter(p => p.life < p.max);
}
function drawFx2Back() {   // 闇の前：土のかけら・煙・水滴・波紋・泡（光らないもの）
  for (const p of FX2.list) {
    const k = p.life / p.max, a = 1 - k;
    if (p.k === 'chunk') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = Math.min(1, a * 2.5);
      ctx.fillStyle = p.c[0]; ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s);
      ctx.fillStyle = p.c[1]; ctx.fillRect(-p.s / 2, -p.s / 2, p.s, 2); ctx.fillRect(-p.s / 2, -p.s / 2, 2, p.s);       // 光の当たる面
      ctx.fillStyle = p.c[2]; ctx.fillRect(-p.s / 2, p.s / 2 - 2, p.s, 2);                                           // 陰
      ctx.restore();
    } else if (p.k === 'smoke') { ctx.globalAlpha = 0.38 * a * Math.min(1, p.life * 8); ctx.fillStyle = `rgb(${p.c})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 7); ctx.fill(); }
    else if (p.k === 'drop') { ctx.globalAlpha = 0.85; ctx.fillStyle = '#d8ffff'; ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 3); }
    else if (p.k === 'ring') { ctx.globalAlpha = 0.7 * a; ctx.strokeStyle = '#e8ffff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.s + k * 9, (p.s + k * 9) * 0.32, 0, 0, 7); ctx.stroke(); }
    else if (p.k === 'foam') { ctx.globalAlpha = 0.75 * Math.min(1, a * 3) * Math.min(1, p.life * 4); ctx.fillStyle = '#f0ffff'; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, 1); }
  }
  ctx.globalAlpha = 1;
}
function drawFx2Front() {  // 闇の後・加算：炎・冷気・闇の粒（自分で光る）
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const p of FX2.list) {
    const k = p.life / p.max, a = 1 - k;
    if (p.k === 'flame') { const s = p.s * (1 - k * 0.6); orb(p.x, p.y, s * 1.6, flameCol(k), a * 0.9); }
    else if (p.k === 'frost') { orb(p.x, p.y, p.s * 2, 'rgba(150,220,255,0.9)', a); if (((p.life * 20) | 0) % 3 === 0) { ctx.globalAlpha = a; ctx.fillStyle = '#ffffff'; ctx.fillRect(p.x - 2, p.y, 5, 1); ctx.fillRect(p.x, p.y - 2, 1, 5); } }
    else if (p.k === 'dark') { const x = p.cx + Math.cos(p.a) * p.r, y = p.cy + Math.sin(p.a) * p.r * 0.75; orb(x, y, p.s * 1.8, 'rgba(170,70,255,0.9)', a * 0.9); }
  }
  ctx.restore(); ctx.globalAlpha = 1;
}

// ---------- ① 水 ----------
function waterMotion(x0, y0, x1, y1, dt) {
  if (!G.fall || !G.wq) return;
  FX2.waterT += dt; if (FX2.waterT < 0.06) return; const step = FX2.waterT; FX2.waterT = 0;
  for (let y = Math.max(1, y0); y <= Math.min(H - 2, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
    const fv = G.fallv ? G.fallv[y][x] : (G.fall[y][x] ? 1 : 0);
    if (fv > 0.5) {
      const belowWet = G.wqv && G.wqv[y + 1][x] >= WET_LEVEL && !(G.fallv && G.fallv[y + 1][x] > 0.5);
      const belowFloor = !isPath(x, y + 1);
      if ((belowWet || belowFloor) && Math.random() < step * 14) {   // 滝つぼ：しぶきと波紋
        const bx = x * CS + 16, by = (y + 1) * CS - (belowFloor ? 2 : CS - Math.max(4, waterLevelPx(x, y + 1)) + 2);
        for (let i = 0; i < 2; i++) fx2Add({ k: 'drop', x: bx + rr(-9, 9), y: by, vx: rr(-60, 60), vy: rr(-130, -60), life: 0, max: 0.8, floor: by + 2 });
        if (Math.random() < 0.5) fx2Add({ k: 'ring', x: bx + rr(-6, 6), y: by + 1, life: 0, max: 0.6, s: 4 });
      }
      if (!(G.fallv && G.fallv[y - 1] && G.fallv[y - 1][x] > 0.5) && Math.random() < step * 5)   // 滝の落ち口から水滴がこぼれる
        fx2Add({ k: 'drop', x: x * CS + rr(8, 24), y: y * CS + 2, vx: rr(-8, 8), vy: rr(0, 30), life: 0, max: 0.5, floor: y * CS + CS });
    }
    const q = G.wqv ? G.wqv[y][x] : 0, fl = G.wflow ? G.wflow[y][x] : 0;
    if (q > 0.3 && Math.abs(fl) > 0.12 && Math.random() < step * 2.5 * Math.abs(fl)) {   // 流れに乗る泡
      const h = waterLevelPx(x, y); if (h > 4) fx2Add({ k: 'foam', x: x * CS + rr(0, CS), y: (y + 1) * CS - h + rr(1, 3), vx: fl * rr(25, 45), life: 0, max: rr(0.8, 1.6), s: rr(2, 4) | 0, ph: Math.random() * 6 });
    }
  }
}

// ---------- ② 壁が壊れる ----------
const CRUMBLE = [];
function crumbleCols(t) {
  if (t.t === 'rock') return [['#3a3a44', '#6a6a78', '#18181e'], ['#2c2c34', '#55556a', '#101014']];
  if ((t.mp || 0) >= 20 || t.mana >= 2) return [['#5a3a78', '#a070d0', '#2a1638'], ['#6b4424', '#b5824f', '#3a2210']];
  if ((t.np || 0) >= 20 || t.nut >= 2) return [['#4a5a24', '#8aa848', '#24300e'], ['#6b4424', '#b5824f', '#3a2210']];
  return [['#6b4424', '#b5824f', '#3a2210'], ['#7a5230', '#c8965e', '#4a2c14'], ['#5a381c', '#9a6a3e', '#2a170a']];
}
function crumbleAt(x, y, t) {
  if (!FXS.on) return;
  CRUMBLE.push({ x, y, life: 0, max: 0.14 });
  const cx = x * CS + 16, cy = y * CS + 16;
  fx2Chunks(cx, cy, crumbleCols(t), 9);
  fx2Smoke(cx, cy + 6, 4, t.t === 'rock' ? '110,110,120' : '130,104,78');
}
function drawCrumble(dt) {   // 壊れる瞬間：白いひびが走る
  for (const c of CRUMBLE) {
    c.life += dt; const k = c.life / c.max, px = c.x * CS, py = c.y * CS;
    ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#fff6dc'; ctx.lineWidth = 1.5; ctx.beginPath();
    const h = (i) => hsh(c.x, c.y, i);
    ctx.moveTo(px + 16, py + 16);
    for (let a = 0; a < 5; a++) { const ang = a * 1.26 + h(a) * 0.8, L = (8 + h(a + 9) * 10) * Math.min(1, k * 3); ctx.moveTo(px + 16, py + 16); ctx.lineTo(px + 16 + Math.cos(ang) * L * 0.5 + h(a + 3) * 3, py + 16 + Math.sin(ang) * L * 0.5); ctx.lineTo(px + 16 + Math.cos(ang) * L, py + 16 + Math.sin(ang) * L); }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (let i = CRUMBLE.length - 1; i >= 0; i--) if (CRUMBLE[i].life >= CRUMBLE[i].max) CRUMBLE.splice(i, 1);
}

// ---------- ③ 養分・魔分の流れ（既存の吸う／吐くを置きかえ） ----------
drawSuckFx = function (vis) {
  const now = performance.now() / 1000, dt = Math.min(0.05, FX2.sl ? now - FX2.sl : 0.016) * (typeof speed === 'number' ? speed : 1); FX2.sl = now;
  for (const m of G.monsters) if (m.gulp) { const s = Math.sign(m.gulp); m.gulp -= s * dt; if (Math.sign(m.gulp) !== s) m.gulp = 0; }
  if (!G.suckFx || !G.suckFx.length) return;
  ctx.save();
  for (const f of G.suckFx) {
    f.dur = Math.max(f.dur, 0.75); f.t += dt; const k = Math.min(1, f.t / f.dur), m = f.m;
    if (!m || m.dead || !vis({ x: f.x0, y: f.y0 })) continue;
    const tx = (m.rx ?? m.x * CS) + CS / 2, ty = (m.ry ?? m.y * CS) + CS / 2 - 2, sx = f.x0 * CS + CS / 2, sy = f.y0 * CS + CS / 2;
    const col = f.mana ? 'rgba(190,110,255,0.95)' : 'rgba(120,255,110,0.95)', core = f.mana ? '#f0d8ff' : '#e4ffd8';
    // 土が脈打って光る（吸われる時は強く→弱く、撒かれる時は弱く→強く）
    ctx.globalCompositeOperation = 'lighter';
    const pulse = f.suck ? (1 - k) : Math.sin(k * Math.PI);
    orb(sx, sy, 22 + pulse * 6, col, 0.45 * pulse);
    // 光の玉：弧を描き、尾を引く。吸う時は加速、吐く時は減速
    const mx = (sx + tx) / 2 + (sy - ty) * 0.25, my = (sy + ty) / 2 - Math.abs(tx - sx) * 0.3 - 8;   // 弧の頂点
    for (let i = 0; i < 6; i++) {
      const p0 = Math.min(1, Math.max(0, k * 1.6 - i * 0.12)); if (p0 <= 0 || p0 >= 1) continue;
      const e = f.suck ? p0 * p0 : 1 - (1 - p0) * (1 - p0);
      const q = f.suck ? e : 1 - e;
      for (let tl = 0; tl < 4; tl++) {   // 尾
        const qq = Math.max(0, Math.min(1, q - (f.suck ? 1 : -1) * tl * 0.045)), u = 1 - qq;
        const x = u * u * sx + 2 * u * qq * mx + qq * qq * tx + Math.sin((k * 7 + i) * 2.2) * 2, y = u * u * sy + 2 * u * qq * my + qq * qq * ty;
        orb(x, y, (tl ? 5 - tl : 6) * (i % 2 ? 0.8 : 1), col, (tl ? 0.45 / tl : 0.95) * Math.sin(p0 * Math.PI));
      }
    }
    // 届いた瞬間：魔物の体がふわっと光る（吸う）／土に沈むきらめき（吐く）
    if (k > 0.75) { const z = (k - 0.75) / 0.25; if (f.suck) orb(tx, ty, 14 + z * 8, col, 0.5 * (1 - z)); else { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1 - z; ctx.fillStyle = core; for (let i = 0; i < 4; i++) ctx.fillRect(sx - 8 + i * 5, sy + 6 - z * 6 - (i % 2) * 4, 2, 2); ctx.globalCompositeOperation = 'lighter'; } }
  }
  ctx.restore(); ctx.globalAlpha = 1;
  G.suckFx = G.suckFx.filter(f => f.t < f.dur);
};

// ---------- ④ 魔法・ブレス ----------
const SMOOTH_FX = new Set(['magic', 'breath', 'darkboom', 'meteor', 'hit', 'shock', 'hellfire', 'flare', 'vortex']);
{ const _de = drawEffect; drawEffect = function (e) {
    if (!FXS.on || !SMOOTH_FX.has(e.kind)) return _de(e);
    const px = e.x * CS, py = e.y * CS, cx = px + 16, cy = py + 16;
    const first = !e._s; e._s = true; e._t0 = e._t0 ?? e.life; const k = 1 - e.life / Math.max(0.01, e._t0);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    switch (e.kind) {
      case 'magic': {
        const fire = e.c === 'fire';
        if (first) fire ? fx2Flames(cx, cy + 6, 14, 10, 70) : fx2Frost(cx, cy, 14, 12);
        orb(cx, cy, 18 + k * 14, fire ? 'rgba(255,140,40,0.9)' : 'rgba(120,200,255,0.9)', 0.8 * (1 - k));
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = (1 - k) * 0.9; ctx.strokeStyle = fire ? '#ffd080' : '#d0f0ff'; ctx.lineWidth = 2;   // 魔法陣の輪がひらく
        ctx.beginPath(); ctx.ellipse(cx, py + CS - 4, 6 + k * 14, (6 + k * 14) * 0.35, 0, 0, 7); ctx.stroke();
        break;
      }
      case 'breath': {   // 炎のブレス：中心から外へ吹き出す炎の波
        if (((animClock * 60) | 0) % 2 === 0) for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28, d = rr(0, 2.2) * CS; fx2Add({ k: 'flame', x: cx + Math.cos(a) * d * 0.3, y: cy + Math.sin(a) * d * 0.3, vx: Math.cos(a) * rr(60, 120), vy: Math.sin(a) * rr(60, 120) - 20, life: 0, max: rr(0.35, 0.6), s: rr(6, 10), ph: Math.random() * 6 }); }
        orb(cx, cy, 2.4 * CS, 'rgba(255,110,30,0.7)', 0.35);
        break;
      }
      case 'hellfire': {
        if (((animClock * 60) | 0) % 2 === 0) for (let i = 1; i <= e.len; i++) fx2Flames((e.x + e.dx * i) * CS + 16, (e.y + e.dy * i) * CS + 20, 2, 10, 60);
        for (let i = 1; i <= e.len; i++) orb((e.x + e.dx * i) * CS + 16, (e.y + e.dy * i) * CS + 16, 22, 'rgba(255,90,20,0.8)', 0.35);
        break;
      }
      case 'flare': {
        if (first) for (const c of e.cells) fx2Flames(c.x * CS + 16, c.y * CS + 20, 3, 10, 70, 1.2);
        for (const c of e.cells) orb(c.x * CS + 16, c.y * CS + 16, 26, 'rgba(255,120,30,0.8)', 0.4 * (1 - k));
        break;
      }
      case 'darkboom': {   // 闇の爆発：渦を巻いて外へ広がる
        if (first) fx2Dark(cx, cy, e.big ? 40 : 18, e.big ? 30 : 10);
        const R = 8 + k * (e.big ? 100 : 40);
        orb(cx, cy, R * 0.9, e.c ? 'rgba(255,220,120,0.9)' : 'rgba(150,60,255,0.9)', 0.5 * (1 - k));
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1 - k; ctx.strokeStyle = e.c || '#e0a0ff'; ctx.lineWidth = 4 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
        break;
      }
      case 'meteor': {   // 闇の魔力球が尾を引いて落ちる
        const my = py - 120 + k * 120 + 14;
        fx2Add({ k: 'dark', cx: cx + rr(-4, 4), cy: my, a: Math.random() * 6.28, r: 2, vr: 20, va: 4, life: 0, max: 0.4, s: 4 });
        orb(cx, my, 16, 'rgba(160,60,255,0.9)', 0.9); orb(cx, my, 7, 'rgba(255,220,255,0.95)', 0.9);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.35 * k; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(cx, py + CS - 4, 6 + k * 8, 3 + k * 2, 0, 0, 7); ctx.fill();
        break;
      }
      case 'vortex': {   // 大渦：白いしぶきが回りながら中心へ
        const R = SKILLS.maelstrom.range * CS;
        for (let arm = 0; arm < 3; arm++) for (let i = 0; i < 18; i++) { const t = i / 18, a = animClock * 7 + arm * 2.1 + t * 5.5, r = (1 - t) * R; orb(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7, 5 + t * 4, i % 4 ? 'rgba(80,160,255,0.9)' : 'rgba(230,250,255,0.95)', 0.55); }
        break;
      }
      case 'hit': {      // 打撃：はじける光と小さな星
        const a = 1 - k; orb(cx, cy, 10 + k * 8, 'rgba(255,240,200,0.9)', 0.7 * a);
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a; ctx.fillStyle = e.c || '#ffffff';
        for (let i = 0; i < 4; i++) { const ang = i * 1.57 + 0.78, r = 6 + k * 10; ctx.fillRect(cx + Math.cos(ang) * r - 1, cy + Math.sin(ang) * r - 1, 3, 3); }
        break;
      }
      case 'shock': {    // 衝撃波：なめらかに広がる輪
        const max = e.big ? SHOCK_RANGE * CS : CS * 0.6, R = 4 + k * max;
        orb(cx, cy, R, 'rgba(255,230,120,0.9)', 0.35 * (1 - k));
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffe890'; ctx.lineWidth = 3 * (1 - k) + 1; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
        break;
      }
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }; }

// 飛ぶ魔法弾：尾を引く（火は炎の粒、氷は冷気のきらめき）
function projectileTrails() {
  if (!FXS.on) return;
  for (const pr of G.projectiles) {
    if (pr.kind === 'arrow') continue;
    const t = Math.min(1, pr.t / pr.dur), x = pr.x0 + (pr.tx * CS + 16 - pr.x0) * t, y = pr.y0 + (pr.ty * CS + 16 - pr.y0) * t;
    if (pr.kind === 'fire') fx2Add({ k: 'flame', x: x + rr(-3, 3), y: y + rr(-3, 3), vx: rr(-10, 10), vy: rr(-30, -10), life: 0, max: rr(0.2, 0.35), s: rr(4, 6), ph: Math.random() * 6 });
    else fx2Add({ k: 'frost', x: x + rr(-3, 3), y: y + rr(-3, 3), vx: rr(-8, 8), vy: rr(-8, 8), life: 0, max: rr(0.25, 0.4), s: rr(2, 3) });
  }
}

// ---------- 描画の入口（drawWorld から呼ぶ） ----------
function motionBack(x0, y0, x1, y1) {
  const now = performance.now() / 1000, dt = Math.min(0.05, FX2.last ? now - FX2.last : 0.016) * (G.paused ? 0 : (typeof speed === 'number' ? speed : 1)); FX2.last = now;
  FX2.dt = dt;
  if (FXS.on) { waterMotion(x0, y0, x1, y1, dt); projectileTrails(); }
  fx2Tick(dt); drawFx2Back(); drawCrumble(dt);
}
function motionFront() { drawFx2Front(); }
// ----- 土の模様（約60ms）は、タイトル画面の空き時間に先に作っておく（ステージ開始やズーム時の引っかかりを無くす） -----
(() => {
  const pre = () => { try { if (DIO.on && !DIO.pat) dioBuildPattern(); } catch (e) {} };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(pre, { timeout: 4000 }); else setTimeout(pre, 1500);
})();
