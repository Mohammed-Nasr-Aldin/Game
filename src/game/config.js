// =====================================================================
//  config.js - champions, skins, arenas, difficulties, tuning
// =====================================================================

// Each skin is [primary, secondary]. "prism" skins cycle through colors.
const skins = (a, b, c) => [
  { n: a[0], c1: a[1], c2: a[2] },
  { n: b[0], c1: b[1], c2: b[2] },
  { n: c[0], c1: c[1], c2: c[2], prism: true },
];

export const HEROES = [
  {
    id: 'astrael', n: 'ASTRAEL', title: 'THE STORM SOVEREIGN', style: 'mage',
    desc: 'A celestial duelist who rains rapid lightning and blinks through danger.',
    css: '#27c8ff',
    skins: skins(['Skyforged', 0x27c8ff, 0x8a5bff], ['Rose Tempest', 0xff2ea6, 0x27c8ff], ['Prismatic God', 0x27c8ff, 0xff2ea6]),
    stat: { power: 60, speed: 90, health: 55, range: 80 },
    hp: 110, speed: 13,
    atk: { name: 'Arc Bolt', dmg: 13, rate: 0.14, speed: 46, count: 1, spread: 0, pierce: 0, life: 0.8, size: 0.26 },
    heavy: { name: 'Heaven Lance', dmg: 90, pierce: 8 },
    q: { name: 'Rift Step', desc: 'Blink forward and shock everything nearby', cd: 5 },
    e: { name: 'Chain Storm', desc: 'Lightning that jumps across 10 enemies', cd: 8 },
    r: { name: "Heaven's Wrath", desc: 'Call a thunderstorm around you' },
  },
  {
    id: 'vulkarr', n: 'VULKARR', title: 'THE CRIMSON COLOSSUS', style: 'knight',
    desc: 'An armored warlord with a wide burning volley and an unbreakable guard.',
    css: '#ff2ea6',
    skins: skins(['Rose Infernal', 0xff2ea6, 0xffb02e], ['Emerald Tyrant', 0x2dff8f, 0xffd24a], ['Chroma Warlord', 0xff2ea6, 0x2dff8f]),
    stat: { power: 90, speed: 50, health: 95, range: 50 },
    hp: 170, speed: 10.5,
    atk: { name: 'Ruin Fan', dmg: 11, rate: 0.26, speed: 34, count: 4, spread: 0.13, pierce: 0, life: 0.6, size: 0.3 },
    heavy: { name: 'World Breaker', dmg: 130, pierce: 5 },
    q: { name: 'Titan Charge', desc: 'Rush forward, throwing enemies aside', cd: 6 },
    e: { name: 'Magma Slam', desc: 'Three shockwaves that push and slow', cd: 9 },
    r: { name: 'Inferno Avatar', desc: 'Grow huge, immune, burning all around' },
  },
  {
    id: 'nyxara', n: 'NYXARA', title: 'THE VOID HUNTRESS', style: 'hunter',
    desc: 'A winged marksman whose arrows pierce entire lines of enemies.',
    css: '#b45bff',
    skins: skins(['Nightbloom', 0xb45bff, 0xff2ea6], ['Frost Seraph', 0x6fe8ff, 0xffffff], ['Astral Prism', 0xb45bff, 0x27c8ff]),
    stat: { power: 80, speed: 70, health: 60, range: 95 },
    hp: 115, speed: 12,
    atk: { name: 'Void Arrow', dmg: 24, rate: 0.28, speed: 60, count: 1, spread: 0, pierce: 3, life: 0.95, size: 0.26 },
    heavy: { name: 'Singularity', dmg: 150, pierce: 30 },
    q: { name: 'Shadow Leap', desc: 'Leap back while firing a fan of arrows', cd: 5 },
    e: { name: 'Void Well', desc: 'Pull enemies together, then explode', cd: 10 },
    r: { name: 'Arrow Eclipse', desc: 'Rain arrows on a wide area ahead' },
  },
  {
    id: 'verdyn', n: 'VERDYN', title: 'THE JADE ORACLE', style: 'oracle',
    desc: 'A life weaver who fires twin spirit orbs and restores their own health.',
    css: '#2dff8f',
    skins: skins(['Jade Dynasty', 0x2dff8f, 0x27c8ff], ['Blossom Spirit', 0xff6ec7, 0x2dff8f], ['Aurora Eternal', 0x2dff8f, 0xb45bff]),
    stat: { power: 65, speed: 70, health: 75, range: 70 },
    hp: 135, speed: 11.5,
    atk: { name: 'Spirit Twins', dmg: 12, rate: 0.22, speed: 40, count: 2, spread: 0.09, pierce: 1, life: 0.85, size: 0.3 },
    heavy: { name: 'Jade Dragon', dmg: 110, pierce: 15 },
    q: { name: 'Renewal', desc: 'Heal 45% health and push enemies away', cd: 11 },
    e: { name: 'Thorn Garden', desc: 'Grow thorns that damage and slow', cd: 10 },
    r: { name: 'Jade Dragon', desc: 'Summon a dragon that hunts enemies' },
  },
];

export const MAPS = [
  { id: 'rift', n: 'ECLIPSE RIFT', d: 'Neon storm. Faster monsters.', css: ['#12204a', '#2b0f4d'],
    sky: 0x7080ff, fogNear: 42, fogFar: 95, prop: 'crystal', foe: { hp: 1, speed: 1.08, dmg: 1 },
    weather: { rise: 0.9, sway: 0.6, size: 0.2, colors: [0x27c8ff, 0xff2ea6] },
    music: { beat: 0.14, hat: 4, third: 1.2, notes: [55, 43.65, 65.41, 49] },
    floor: 0x0a0d18, line: '#1d4f8f', rune: '#6a2f8f', stone: 0x1a2036, glow: [0x27c8ff, 0xff2ea6, 0xb45bff], fog: 0x03040a, hazard: 'plasma' },
  { id: 'ember', n: 'EMBER THRONE', d: 'Burning ruins. Monsters hit harder.', css: ['#4a1224', '#1c0a10'],
    sky: 0xff7050, fogNear: 36, fogFar: 82, prop: 'spike', foe: { hp: 1, speed: 1, dmg: 1.3 },
    weather: { rise: 3, sway: 1.4, size: 0.26, colors: [0xff7a2e, 0xffd24a, 0xff2ea6] },
    music: { beat: 0.125, hat: 4, third: 1.19, notes: [41.2, 43.65, 41.2, 36.71] },
    floor: 0x120a0c, line: '#7a2440', rune: '#8a4a18', stone: 0x2a181c, glow: [0xff2ea6, 0xff7a2e, 0xffd24a], fog: 0x070203, hazard: 'lava' },
  { id: 'jade', n: 'JADE WILDS', d: 'Spirit forest with ice. Tougher monsters.', css: ['#0c4a36', '#0a2030'],
    sky: 0x60ffb0, fogNear: 40, fogFar: 90, prop: 'tree', foe: { hp: 1.35, speed: 0.9, dmg: 1 },
    weather: { rise: -1.1, sway: 2, size: 0.3, colors: [0x2dff8f, 0xffffff, 0x27c8ff] },
    music: { beat: 0.19, hat: 8, third: 1.26, notes: [65.41, 49, 55, 43.65] },
    floor: 0x07120f, line: '#1a7a52', rune: '#1d5f7a', stone: 0x142a26, glow: [0x2dff8f, 0x27c8ff, 0xb4ff4a], fog: 0x020706, hazard: 'ice' },
];

export const DIFFS = [
  { n: 'EASY', hp: 0.8, dmg: 0.6, score: 1 },
  { n: 'NORMAL', hp: 1, dmg: 1, score: 1.5 },
  { n: 'HARD', hp: 1.5, dmg: 1.6, score: 2.5 },
];

export const ARENA = 285;                      // half size: 10x the area of the old 90
// Two sanctuaries, one near each end of the arena (versus mode uses both)
export const makeHomes = (arena) => [
  { x: 0, z: arena - 23, r: 11, dir: 1 },
  { x: 0, z: -(arena - 23), r: 11, dir: -1 },
];
export const HOMES = makeHomes(ARENA);

// Versus rooms use a smaller arena: a quarter of the area for two players, growing with the head count
export const arenaFor = (mode, players) =>
  mode === 'versus' ? Math.round(ARENA * Math.min(1, 0.5 * Math.sqrt(Math.max(2, players) / 2))) : ARENA;
export const HOME = HOMES[0];

// Player versus player: shots and abilities deal only this share of their damage to other players
export const PVP_SCALE = 0.25;
export const PLAYER_RADIUS = 1.05;
