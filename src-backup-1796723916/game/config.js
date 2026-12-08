// =====================================================================
//  config.js - all game data: heroes, arenas, difficulties, tuning
// =====================================================================

export const HEROES = [
  {
    id: 'volt', n: 'VOLT', title: 'STORM RUNNER',
    desc: 'Fast fighter who fires a rapid stream of lightning bolts.',
    css: '#4de2ff', color: 0x4de2ff,
    stat: { power: 55, speed: 95, health: 55, range: 75 },
    hp: 100, speed: 11,
    atk: { name: 'Spark Bolt', dmg: 11, rate: 0.14, speed: 38, count: 1, spread: 0, pierce: 0, life: 0.9, size: 0.22 },
    heavy: { name: 'Thunder Lance', dmg: 70, pierce: 6 },
    q: { name: 'Blink Strike', desc: 'Teleport forward and shock enemies around you', cd: 6, type: 'blink' },
  },
  {
    id: 'ember', n: 'EMBER', title: 'FLAME WARDEN',
    desc: 'Heavy hitter whose fire spreads in a wide fan.',
    css: '#ff8a3d', color: 0xff8a3d,
    stat: { power: 90, speed: 55, health: 90, range: 50 },
    hp: 150, speed: 8.5,
    atk: { name: 'Flame Fan', dmg: 10, rate: 0.28, speed: 28, count: 3, spread: 0.16, pierce: 0, life: 0.65, size: 0.28 },
    heavy: { name: 'Meteor', dmg: 95, pierce: 3 },
    q: { name: 'Fire Shield', desc: 'Block all damage for 3 seconds', cd: 10, type: 'shield' },
  },
  {
    id: 'nyx', n: 'NYX', title: 'VOID ARCHER',
    desc: 'Sniper with long-range shots that pierce through enemies.',
    css: '#b080ff', color: 0xb080ff,
    stat: { power: 75, speed: 70, health: 65, range: 95 },
    hp: 115, speed: 9.5,
    atk: { name: 'Void Arrow', dmg: 22, rate: 0.3, speed: 48, count: 1, spread: 0, pierce: 2, life: 1.1, size: 0.24 },
    heavy: { name: 'Black Star', dmg: 120, pierce: 20 },
    q: { name: 'Arrow Ring', desc: 'Fire arrows in every direction', cd: 8, type: 'ring' },
  },
];

// css = menu colors, the numbers = in-game colors (kept dark on purpose)
export const MAPS = [
  { id: 'neon', n: 'NIGHT CIRCUIT', d: 'Dark city floor with plasma pools.', css: ['#12204a', '#251046'],
    floor: 0x161c2e, line: 0x26324f, prop: 0x2a3350, fog: 0x03040a, hazard: 'plasma', hazardColor: 0x4a1e5c },
  { id: 'lava', n: 'ASH FOUNDRY', d: 'Burnt rock and slow-burning lava.', css: ['#4a1a0c', '#1c0a08'],
    floor: 0x231815, line: 0x3a251e, prop: 0x3b2a26, fog: 0x080302, hazard: 'lava', hazardColor: 0x7a2408 },
  { id: 'ice', n: 'FROST HOLLOW', d: 'Frozen ground that slows your steps.', css: ['#0e3a4a', '#0a1830'],
    floor: 0x17252e, line: 0x294250, prop: 0x2e4a58, fog: 0x02070a, hazard: 'ice', hazardColor: 0x2a5668 },
];

export const DIFFS = [
  { n: 'EASY', hp: 0.8, dmg: 0.6, score: 1 },
  { n: 'NORMAL', hp: 1, dmg: 1, score: 1.5 },
  { n: 'HARD', hp: 1.5, dmg: 1.6, score: 2.5 },
];

export const ARENA = 90;                       // half size of the arena (180 x 180)
export const HOME = { x: 0, z: 74, r: 9 };     // safe house near the south wall
