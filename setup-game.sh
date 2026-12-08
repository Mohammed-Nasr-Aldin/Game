#!/usr/bin/env bash
# Run from the project root: bash setup-game.sh
set -e
[ -f package.json ] || { echo "Run this inside your project folder (where package.json is)"; exit 1; }
mkdir -p src/game
cat > src/game/config.js <<'__END__'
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
__END__
cat > src/game/models.js <<'__END__'
// =====================================================================
//  models.js - 3D builders shared by the game and the menu preview
// =====================================================================
import * as THREE from 'three';

export const mat = (color, glow = 0) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.7, metalness: 0.2 });

function part(parent, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// Humanoid hero facing +Z. Limbs are stored in userData for animation.
export function buildHero(hero) {
  const g = new THREE.Group();
  const armor = mat(0x252a3d);
  const accent = mat(hero.color, 0.55);

  part(g, new THREE.BoxGeometry(1, 1.15, 0.6), armor, 0, 1.55, 0);
  part(g, new THREE.OctahedronGeometry(0.22), accent, 0, 1.65, 0.34);
  part(g, new THREE.SphereGeometry(0.4, 20, 16), armor, 0, 2.5, 0);
  part(g, new THREE.BoxGeometry(0.5, 0.12, 0.1), accent, 0, 2.52, 0.37);

  const limb = (x, y, w, h) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    part(pivot, new THREE.BoxGeometry(w, h, w), armor, 0, -h / 2, 0);
    part(pivot, new THREE.BoxGeometry(w * 1.15, 0.18, w * 1.15), accent, 0, -h + 0.1, 0);
    g.add(pivot);
    return pivot;
  };
  const armL = limb(-0.68, 2.0, 0.28, 0.95);
  const armR = limb(0.68, 2.0, 0.28, 0.95);
  const legL = limb(-0.27, 1.0, 0.34, 1.0);
  const legR = limb(0.27, 1.0, 0.34, 1.0);

  part(g, new THREE.SphereGeometry(0.2, 12, 10), accent, -0.68, 2.05, 0);
  part(g, new THREE.SphereGeometry(0.2, 12, 10), accent, 0.68, 2.05, 0);

  const halo = part(g, new THREE.TorusGeometry(0.62, 0.035, 8, 40), accent, 0, 3.15, 0);
  halo.rotation.x = Math.PI / 2;

  g.userData = { armL, armR, legL, legR, halo };
  return g;
}

// t = time, move = 0..1 walking amount, attack = 0..1 attack swing
export function animateHero(g, t, move, attack = 0) {
  const { armL, armR, legL, legR, halo } = g.userData;
  const swing = Math.sin(t * 11) * 0.7 * move;
  legL.rotation.x = swing;
  legR.rotation.x = -swing;
  armL.rotation.x = -swing + Math.sin(t * 2) * 0.06;
  armR.rotation.x = attack > 0 ? -1.5 - attack * 0.3 : swing;
  halo.rotation.z = t * 2;
  halo.position.y = 3.15 + Math.sin(t * 3) * 0.07;
}

export function disposeScene(scene) {
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) [].concat(o.material).forEach((m) => m.dispose());
  });
}
__END__
cat > src/game/world.js <<'__END__'
// =====================================================================
//  world.js - arena floor, walls, obstacles, hazards and the home house
// =====================================================================
import * as THREE from 'three';
import { ARENA, HOME } from './config.js';
import { mat } from './models.js';

function add(scene, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  return mesh;
}

// Small seeded random so each arena layout is stable
function seeded(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function buildHouse(scene) {
  const wall = mat(0x4a3b30);
  const roof = mat(0x5a2626);
  const { x, z } = HOME;
  // Back and side walls, open front facing the arena
  add(scene, new THREE.BoxGeometry(11, 4, 0.6), wall, x, 2, z + 5);
  add(scene, new THREE.BoxGeometry(0.6, 4, 8), wall, x - 5.5, 2, z + 1);
  add(scene, new THREE.BoxGeometry(0.6, 4, 8), wall, x + 5.5, 2, z + 1);
  const top = add(scene, new THREE.ConeGeometry(8.5, 3, 4), roof, x, 5.5, z + 2);
  top.rotation.y = Math.PI / 4;
  top.material.transparent = true;
  top.material.opacity = 0.35;
  add(scene, new THREE.BoxGeometry(2.2, 1.4, 0.2), mat(0xffc46b, 0.7), x, 2.2, z + 4.6);
  const ring = add(scene, new THREE.RingGeometry(HOME.r - 0.25, HOME.r, 48),
    new THREE.MeshBasicMaterial({ color: 0x2f8f6a, side: THREE.DoubleSide }), x, 0.04, z);
  ring.rotation.x = -Math.PI / 2;
  const lamp = new THREE.PointLight(0xffb866, 60, 22);
  lamp.position.set(x, 4, z);
  scene.add(lamp);
}

export function buildWorld(scene, map) {
  const rand = seeded(map.id.length * 7919);
  const size = ARENA * 2;

  const floor = add(scene, new THREE.PlaneGeometry(size, size), mat(map.floor), 0, 0, 0);
  floor.rotation.x = -Math.PI / 2;
  const grid = new THREE.GridHelper(size, 45, map.line, map.line);
  grid.position.y = 0.02;
  scene.add(grid);

  const wall = mat(map.prop);
  add(scene, new THREE.BoxGeometry(size + 4, 5, 2), wall, 0, 2.5, -ARENA - 1);
  add(scene, new THREE.BoxGeometry(size + 4, 5, 2), wall, 0, 2.5, ARENA + 1);
  add(scene, new THREE.BoxGeometry(2, 5, size), wall, -ARENA - 1, 2.5, 0);
  add(scene, new THREE.BoxGeometry(2, 5, size), wall, ARENA + 1, 2.5, 0);

  // Pick a random spot away from the house
  const spot = () => {
    let x, z;
    do {
      x = (rand() - 0.5) * (size - 16);
      z = (rand() - 0.5) * (size - 16);
    } while (Math.hypot(x - HOME.x, z - HOME.z) < HOME.r + 10);
    return { x, z };
  };

  const obstacles = [];
  const stone = mat(map.prop);
  for (let i = 0; i < 70; i++) {
    const p = spot();
    const r = 1 + rand() * 1.8;
    const h = 2 + rand() * 4;
    add(scene, new THREE.CylinderGeometry(r * 0.7, r, h, 6), stone, p.x, h / 2, p.z);
    obstacles.push({ ...p, r });
  }

  const hazards = [];
  const pool = mat(map.hazardColor, 0.45);
  for (let i = 0; i < 18; i++) {
    const p = spot();
    const r = 3 + rand() * 3.5;
    const disc = add(scene, new THREE.CircleGeometry(r, 32), pool, p.x, 0.05, p.z);
    disc.rotation.x = -Math.PI / 2;
    hazards.push({ ...p, r });
  }

  buildHouse(scene);
  return { obstacles, hazards };
}
__END__
cat > src/game/Preview.js <<'__END__'
// =====================================================================
//  Preview.js - rotating, animated hero shown in the main menu
// =====================================================================
import * as THREE from 'three';
import { HEROES } from './config.js';
import { buildHero, animateHero, disposeScene } from './models.js';

export class Preview {
  constructor(el, idx) {
    this.el = el;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    this.camera.position.set(0, 2.6, 8.5);
    this.camera.lookAt(0, 1.7, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x202040, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(3, 5, 6);
    this.scene.add(key);

    this.angle = 0;
    this.dragX = null;
    this.down = (e) => { this.dragX = e.clientX; };
    this.move = (e) => {
      if (this.dragX === null) return;
      this.angle += (e.clientX - this.dragX) * 0.012;
      this.dragX = e.clientX;
    };
    this.up = () => { this.dragX = null; };
    el.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);

    this.set(idx);
    this.clock = new THREE.Clock();
    this.time = 0;
    this.loop = this.loop.bind(this);
    this.loop();
  }

  set(idx) {
    if (this.model) {
      this.scene.remove(this.model);
      disposeScene(this.model);
    }
    this.model = buildHero(HEROES[idx]);
    this.scene.add(this.model);
    this.intro = 0;
  }

  loop() {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    this.intro = Math.min(1, this.intro + dt * 2);

    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    if (this.dragX === null) this.angle += dt * 0.5;
    const ease = 1 - Math.pow(1 - this.intro, 3);
    this.model.rotation.y = this.angle + (1 - ease) * Math.PI * 2;
    this.model.scale.setScalar(0.4 + ease * 0.6);
    // Show off an attack pose every few seconds
    const attack = this.time % 4 > 3 ? Math.sin((this.time % 1) * Math.PI) : 0;
    animateHero(this.model, this.time, 0.15, attack);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.el.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    disposeScene(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
__END__
cat > src/game/Game.js <<'__END__'
// =====================================================================
//  Game.js - main loop: input, combat, enemies, waves, pickups, HUD
// =====================================================================
import * as THREE from 'three';
import { HEROES, MAPS, DIFFS, ARENA, HOME } from './config.js';
import { buildHero, animateHero, disposeScene, mat } from './models.js';
import { buildWorld } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createGame(mount, cfg, ui) {
  const hero = HEROES[cfg.hero];
  const map = MAPS[cfg.map];
  const diff = DIFFS[cfg.dif];

  // ---------------- Scene, camera, lights ----------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(map.fog);
  scene.fog = new THREE.Fog(map.fog, 38, 75);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  mount.appendChild(renderer.domElement);

  // Dim world light + a soft light around the player only
  scene.add(new THREE.HemisphereLight(0x8090b0, 0x101018, 0.45));
  const lamp = new THREE.PointLight(0xfff1dc, 220, 34, 1.7);
  scene.add(lamp);

  const world = buildWorld(scene, map);

  // ---------------- State ----------------
  const model = buildHero(hero);
  scene.add(model);
  const P = {
    x: HOME.x, z: HOME.z, hp: hero.hp, max: hero.hp, speed: hero.speed,
    dmg: 1, rate: 1, face: Math.PI, xp: 0, need: 40, lv: 1,
    dash: 0, dashTime: 0, dx: 0, dz: -1, nova: 0, q: 0, ult: 0,
    shield: 0, boostSpeed: 0, boostPower: 0, fire: 0, hurt: 0,
  };
  const enemies = [];
  const shots = [];
  const enemyShots = [];
  const pickups = [];
  const effects = [];
  let wave = 0, score = 0, kills = 0, nextWave = 3, paused = false, dead = false;
  let charging = false, charge = 0, time = 0, hudTimer = 0, bannerKey = 0, hazard = '';

  const banner = (t, c) => ui.banner({ t, c, k: ++bannerKey });

  // Shared geometry and materials for frequently spawned objects
  const sphere = new THREE.SphereGeometry(1, 10, 8);
  const gem = new THREE.OctahedronGeometry(0.5);
  const shotMat = new THREE.MeshBasicMaterial({ color: hero.color });
  const foeShotMat = new THREE.MeshBasicMaterial({ color: 0xc0506a });
  const pickMats = { hp: mat(0x3fbf7a, 0.6), speed: mat(0xd0a83a, 0.6), power: mat(0x8a5fd0, 0.6) };

  // ---------------- Input ----------------
  const keys = {};
  const mouse = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
  const aimPoint = new THREE.Vector3();
  let mouseDown = false;
  const sticks = { move: null, aim: null };
  const canvas = renderer.domElement;

  const setMouse = (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);

  function showStick(els, s) {
    const [base, knob] = els;
    if (!base || !knob) return;
    base.style.display = knob.style.display = s ? 'block' : 'none';
    if (!s) return;
    base.style.left = s.ox + 'px';
    base.style.top = s.oy + 'px';
    knob.style.left = s.ox + s.x * 50 + 'px';
    knob.style.top = s.oy + s.y * 50 + 'px';
  }

  function updateStick(s, e) {
    let x = (e.clientX - s.ox) / 50, y = (e.clientY - s.oy) / 50;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    s.x = x; s.y = y;
  }

  const onPointerDown = (e) => {
    if (e.pointerType === 'touch') {
      const name = e.clientX < innerWidth / 2 ? 'move' : 'aim';
      sticks[name] = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      showStick(name === 'move' ? ui.jm : ui.ja, sticks[name]);
      return;
    }
    setMouse(e);
    if (e.button === 0) mouseDown = true;   // hold left button = normal attack
    if (e.button === 2) charging = true;    // hold right button = heavy attack
  };
  const onPointerMove = (e) => {
    if (e.pointerType !== 'touch') { setMouse(e); return; }
    for (const name of ['move', 'aim']) {
      const s = sticks[name];
      if (s && s.id === e.pointerId) {
        updateStick(s, e);
        showStick(name === 'move' ? ui.jm : ui.ja, s);
      }
    }
  };
  const onPointerUp = (e) => {
    if (e.pointerType === 'touch') {
      for (const name of ['move', 'aim']) {
        if (sticks[name]?.id === e.pointerId) {
          sticks[name] = null;
          showStick(name === 'move' ? ui.jm : ui.ja, null);
        }
      }
      return;
    }
    if (e.button === 0) mouseDown = false;
    if (e.button === 2) releaseHeavy();
  };
  const onKeyDown = (e) => {
    keys[e.code] = true;
    if (e.code === 'Space') { e.preventDefault(); dash(); }
    if (e.repeat) return;
    if (e.code === 'KeyQ') skill();
    if (e.code === 'KeyE') nova();
    if (e.code === 'KeyR') ultimate();
    if (e.code === 'KeyF') charging = true;
  };
  const onKeyUp = (e) => {
    keys[e.code] = false;
    if (e.code === 'KeyF') releaseHeavy();
  };
  const onBlur = () => {
    Object.keys(keys).forEach((k) => { keys[k] = false; });
    mouseDown = false; charging = false; charge = 0;
  };
  const noMenu = (e) => e.preventDefault();

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('contextmenu', noMenu);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // ---------------- Combat ----------------
  const power = () => P.dmg * (P.boostPower > 0 ? 1.6 : 1);

  function shoot(angle, dmg, speed, life, size, pierce) {
    const mesh = new THREE.Mesh(sphere, shotMat);
    mesh.scale.setScalar(size);
    mesh.position.set(P.x, 1.5, P.z);
    scene.add(mesh);
    shots.push({ mesh, x: P.x, z: P.z, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed,
      dmg: dmg * power(), life, size, pierce, hit: new Set() });
  }

  function basicAttack() {
    const a = hero.atk;
    for (let i = 0; i < a.count; i++) {
      shoot(P.face + (i - (a.count - 1) / 2) * a.spread, a.dmg, a.speed, a.life, a.size, a.pierce);
    }
    P.fire = a.rate / P.rate;
  }

  function releaseHeavy() {
    if (charging && charge > 0.25 && !paused && !dead) {
      shoot(P.face, hero.heavy.dmg * charge, 34, 1.2, 0.4 + charge * 0.8, hero.heavy.pierce);
    }
    charging = false;
    charge = 0;
  }

  function ringEffect(x, z, radius, color) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.3, z);
    scene.add(mesh);
    effects.push({ mesh, t: 0, radius });
  }

  function blast(radius, dmg) {
    ringEffect(P.x, P.z, radius, hero.color);
    for (const e of [...enemies]) {
      if (dist(P, e) < radius + e.r) damageEnemy(e, dmg * power());
    }
  }

  function dash() {
    if (paused || dead || P.dash > 0) return;
    P.dash = 1.4;
    P.dashTime = 0.18;
  }
  function nova() {
    if (paused || dead || P.nova > 0) return;
    P.nova = 7;
    blast(9, 45);
  }
  function ultimate() {
    if (paused || dead || P.ult < 1) return;
    P.ult = 0;
    banner('ULTIMATE', hero.css);
    blast(24, 180);
  }
  function skill() {
    if (paused || dead || P.q > 0) return;
    P.q = hero.q.cd;
    if (hero.q.type === 'blink') {
      movePlayer(Math.sin(P.face) * 10, Math.cos(P.face) * 10);
      blast(6, 40);
    } else if (hero.q.type === 'shield') {
      P.shield = 3;
    } else {
      for (let i = 0; i < 20; i++) shoot((i / 20) * Math.PI * 2, 30, 32, 0.9, 0.28, 3);
    }
  }

  // ---------------- Movement ----------------
  function collide(o, r) {
    for (const b of world.obstacles) {
      const d = dist(o, b), min = b.r + r;
      if (d < min && d > 0.001) {
        o.x = b.x + ((o.x - b.x) / d) * min;
        o.z = b.z + ((o.z - b.z) / d) * min;
      }
    }
    o.x = clamp(o.x, -ARENA + r, ARENA - r);
    o.z = clamp(o.z, -ARENA + r, ARENA - r);
  }
  function movePlayer(dx, dz) {
    P.x += dx;
    P.z += dz;
    collide(P, 0.8);
  }

  // ---------------- Enemies ----------------
  function spawnEnemy(kind) {
    let x, z;
    do {
      const a = Math.random() * Math.PI * 2;
      const d = 24 + Math.random() * 14;
      x = clamp(P.x + Math.cos(a) * d, -ARENA + 3, ARENA - 3);
      z = clamp(P.z + Math.sin(a) * d, -ARENA + 3, ARENA - 3);
    } while (Math.hypot(x - HOME.x, z - HOME.z) < HOME.r + 6);

    const T = {
      grunt: { hp: 30, speed: 5, r: 0.9, dmg: 9, color: 0x8a3348, xp: 10 },
      runner: { hp: 18, speed: 8, r: 0.65, dmg: 6, color: 0x8a5a2a, xp: 12 },
      gunner: { hp: 36, speed: 3.6, r: 0.9, dmg: 8, color: 0x4a3a80, xp: 18 },
      boss: { hp: 900, speed: 3.4, r: 3, dmg: 22, color: 0x6a1f6a, xp: 200 },
    }[kind];
    const hp = T.hp * diff.hp * (1 + wave * 0.12);
    const group = new THREE.Group();
    const material = mat(T.color, 0.2);
    const shape = kind === 'runner' ? new THREE.ConeGeometry(T.r, T.r * 2.4, 6)
      : kind === 'gunner' ? new THREE.BoxGeometry(T.r * 1.5, T.r * 1.8, T.r * 1.5)
        : new THREE.DodecahedronGeometry(T.r);
    const body = new THREE.Mesh(shape, material);
    body.position.y = T.r + 0.2;
    const eye = new THREE.Mesh(sphere, foeShotMat);
    eye.scale.setScalar(T.r * 0.22);
    eye.position.set(0, T.r + 0.4, T.r * 0.9);
    group.add(body, eye);
    group.position.set(x, 0, z);
    scene.add(group);
    enemies.push({ ...T, kind, hp, max: hp, x, z, group, material, hit: 0, cd: 1 + Math.random() * 2 });
  }

  function removeEnemy(e) {
    scene.remove(e.group);
    e.group.children[0].geometry.dispose();
    e.material.dispose();
    enemies.splice(enemies.indexOf(e), 1);
  }

  function damageEnemy(e, dmg) {
    if (e.hp <= 0) return;
    e.hp -= dmg;
    e.hit = 0.1;
    if (e.hp > 0) return;
    kills++;
    score += Math.round(e.xp * diff.score);
    P.ult = Math.min(1, P.ult + (e.kind === 'boss' ? 1 : 0.04));
    gainXp(e.xp);
    if (Math.random() < 0.12) dropPickup(e.x, e.z);
    ringEffect(e.x, e.z, e.r * 2.5, e.color);
    removeEnemy(e);
  }

  function hurt(dmg) {
    if (dead || P.shield > 0 || P.dashTime > 0) return;
    P.hp -= dmg;
    if (P.hurt <= 0) { ui.flash(time); P.hurt = 0.5; }
    if (P.hp > 0) return;
    P.hp = 0;
    dead = true;
    ui.over({ sc: score, wave, lv: P.lv, kills, df: diff.n });
  }

  function startWave() {
    wave++;
    banner('WAVE ' + wave, '#e0b040');
    const count = Math.min(6 + wave * 3, 40);
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      spawnEnemy(wave > 2 && roll < 0.22 ? 'gunner' : wave > 1 && roll < 0.45 ? 'runner' : 'grunt');
    }
    if (wave % 5 === 0) { spawnEnemy('boss'); banner('BOSS INCOMING', '#ff4fa3'); }
  }

  // ---------------- Pickups and upgrades ----------------
  function dropPickup(x, z) {
    const type = ['hp', 'speed', 'power'][Math.floor(Math.random() * 3)];
    const mesh = new THREE.Mesh(gem, pickMats[type]);
    mesh.position.set(x, 1, z);
    scene.add(mesh);
    pickups.push({ mesh, type, x, z, life: 15 });
  }

  const UPGRADES = [
    { n: 'POWER', d: '+20% damage', f: () => { P.dmg *= 1.2; } },
    { n: 'RAPID', d: '+15% attack speed', f: () => { P.rate *= 1.15; } },
    { n: 'VITALITY', d: '+30 max health', f: () => { P.max += 30; P.hp += 30; } },
    { n: 'SWIFT', d: '+10% move speed', f: () => { P.speed *= 1.1; } },
    { n: 'RESTORE', d: 'Heal to full', f: () => { P.hp = P.max; } },
    { n: 'CHARGE', d: 'Fill your ultimate', f: () => { P.ult = 1; } },
  ];

  function gainXp(amount) {
    P.xp += amount;
    if (P.xp < P.need || paused) return;
    P.xp -= P.need;
    P.need = Math.round(P.need * 1.35);
    P.lv++;
    paused = true;
    onBlur();
    sendHud();
    const choices = [...UPGRADES].sort(() => Math.random() - 0.5).slice(0, 3);
    ui.levelUp(choices.map((u) => ({ ...u, f: () => { u.f(); paused = false; } })));
  }

  // ---------------- HUD and minimap ----------------
  function sendHud() {
    const boss = enemies.find((e) => e.kind === 'boss');
    ui.hud({
      hp: P.hp, max: P.max, xp: Math.min(1, P.xp / P.need), lv: P.lv, wave, sc: score,
      d: 1 - P.dash / 1.4, n: 1 - P.nova / 7, q: 1 - P.q / hero.q.cd, u: P.ult, ch: charge,
      sh: P.shield, bs: P.boostSpeed, bp: P.boostPower, boss: boss ? boss.hp / boss.max : -1,
      home: dist(P, HOME) < HOME.r, hz: hazard,
    });
  }

  function drawMinimap() {
    const c = ui.mini.current;
    if (!c) return;
    const g = c.getContext('2d');
    const to = (v) => ((v + ARENA) / (ARENA * 2)) * c.width;
    const dot = (o, r, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(to(o.x), to(o.z), r, 0, Math.PI * 2);
      g.fill();
    };
    g.clearRect(0, 0, c.width, c.height);
    world.hazards.forEach((h) => dot(h, 5, 'rgba(160,80,120,.35)'));
    world.obstacles.forEach((o) => dot(o, 2, '#4a5270'));
    dot(HOME, 9, '#2f8f6a');
    enemies.forEach((e) => dot(e, e.kind === 'boss' ? 7 : 3, '#ff5a6a'));
    dot(P, 5, '#ffffff');
  }

  // ---------------- Update ----------------
  function update(dt) {
    time += dt;
    for (const k of ['dash', 'dashTime', 'nova', 'q', 'shield', 'boostSpeed', 'boostPower', 'fire', 'hurt']) {
      P[k] = Math.max(0, P[k] - dt);
    }
    if (charging) charge = Math.min(1, charge + dt * 1.1);

    const atHome = dist(P, HOME) < HOME.r;
    hazard = world.hazards.some((h) => dist(P, h) < h.r) ? map.hazard : '';
    if (atHome) P.hp = Math.min(P.max, P.hp + 18 * dt);
    if (hazard === 'lava' || hazard === 'plasma') hurt(10 * diff.dmg * dt);

    // Movement
    let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    let mz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    if (sticks.move) { mx = sticks.move.x; mz = sticks.move.y; }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    if (len > 0.1) { P.dx = mx; P.dz = mz; }
    let speed = P.speed;
    if (keys.ShiftLeft || keys.ShiftRight) speed *= 1.4;
    if (P.boostSpeed > 0) speed *= 1.35;
    if (hazard === 'ice') speed *= 0.55;
    if (P.dashTime > 0) movePlayer(P.dx * 45 * dt, P.dz * 45 * dt);
    else movePlayer(mx * speed * dt, mz * speed * dt);

    // Aiming and normal attack (no cooldown bar, just hold the button)
    const aim = sticks.aim;
    if (aim && Math.hypot(aim.x, aim.y) > 0.2) {
      P.face = Math.atan2(aim.x, aim.y);
    } else if (!matchMedia('(pointer:coarse)').matches) {
      ray.setFromCamera(mouse, camera);
      if (ray.ray.intersectPlane(ground, aimPoint)) P.face = Math.atan2(aimPoint.x - P.x, aimPoint.z - P.z);
    } else if (len > 0.1) {
      P.face = Math.atan2(mx, mz);
    }
    const attacking = mouseDown || keys.KeyJ || (aim && Math.hypot(aim.x, aim.y) > 0.35);
    if (attacking && !charging && P.fire <= 0) basicAttack();

    // Player shots
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.life -= dt;
      s.mesh.position.set(s.x, 1.5, s.z);
      let gone = s.life <= 0 || world.obstacles.some((o) => dist(s, o) < o.r * 0.8);
      for (const e of [...enemies]) {
        if (gone) break;
        if (!s.hit.has(e) && dist(s, e) < e.r + s.size) {
          s.hit.add(e);
          damageEnemy(e, s.dmg);
          if (s.pierce-- <= 0) gone = true;
        }
      }
      if (gone) { scene.remove(s.mesh); shots.splice(i, 1); }
    }

    // Enemies
    for (const e of enemies) {
      const d = dist(e, P) || 0.001;
      const dx = (P.x - e.x) / d, dz = (P.z - e.z) / d;
      const stop = e.kind === 'gunner' ? 14 : e.r + 0.7;
      if (d > stop && !(atHome && d < HOME.r + 4)) {
        e.x += dx * e.speed * dt;
        e.z += dz * e.speed * dt;
      }
      collide(e, e.r);
      // Enemies cannot enter the house
      const hd = dist(e, HOME), safe = HOME.r + e.r;
      if (hd < safe && hd > 0.001) {
        e.x = HOME.x + ((e.x - HOME.x) / hd) * safe;
        e.z = HOME.z + ((e.z - HOME.z) / hd) * safe;
      }
      e.group.position.set(e.x, Math.abs(Math.sin(time * 6 + e.max)) * 0.2, e.z);
      e.group.rotation.y = Math.atan2(dx, dz);
      e.hit = Math.max(0, e.hit - dt);
      e.material.emissiveIntensity = e.hit > 0 ? 1.2 : 0.2;
      if (!atHome && d < e.r + 1) hurt(e.dmg * diff.dmg * dt * 1.6);
      e.cd -= dt;
      if ((e.kind === 'gunner' || e.kind === 'boss') && e.cd <= 0 && d < 30 && !atHome) {
        e.cd = e.kind === 'boss' ? 1.4 : 2.4;
        const base = Math.atan2(dx, dz);
        const fan = e.kind === 'boss' ? [-0.5, -0.25, 0, 0.25, 0.5] : [0];
        for (const off of fan) {
          const mesh = new THREE.Mesh(sphere, foeShotMat);
          mesh.scale.setScalar(0.3);
          scene.add(mesh);
          enemyShots.push({ mesh, x: e.x, z: e.z, vx: Math.sin(base + off) * 16, vz: Math.cos(base + off) * 16, life: 2.5, dmg: e.dmg });
        }
      }
    }

    // Enemy shots
    for (let i = enemyShots.length - 1; i >= 0; i--) {
      const s = enemyShots[i];
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.life -= dt;
      s.mesh.position.set(s.x, 1.3, s.z);
      const hit = dist(s, P) < 1;
      if (hit) hurt(s.dmg * diff.dmg);
      if (hit || s.life <= 0 || dist(s, HOME) < HOME.r) { scene.remove(s.mesh); enemyShots.splice(i, 1); }
    }

    // Pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.life -= dt;
      p.mesh.rotation.y += dt * 3;
      const taken = dist(p, P) < 1.6;
      if (taken) {
        if (p.type === 'hp') P.hp = Math.min(P.max, P.hp + 35);
        if (p.type === 'speed') P.boostSpeed = 8;
        if (p.type === 'power') P.boostPower = 8;
      }
      if (taken || p.life <= 0) { scene.remove(p.mesh); pickups.splice(i, 1); }
    }

    // Ring effects
    for (let i = effects.length - 1; i >= 0; i--) {
      const f = effects[i];
      f.t += dt * 2.5;
      f.mesh.scale.setScalar(0.1 + f.t * f.radius);
      f.mesh.material.opacity = Math.max(0, 0.8 * (1 - f.t));
      if (f.t >= 1) {
        scene.remove(f.mesh);
        f.mesh.geometry.dispose();
        f.mesh.material.dispose();
        effects.splice(i, 1);
      }
    }

    // Waves
    if (enemies.length === 0) {
      nextWave -= dt;
      if (nextWave <= 0) { startWave(); nextWave = 4; }
    }
  }

  // ---------------- Loop ----------------
  const clock = new THREE.Clock();
  let raf = 0;
  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  function loop() {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!paused && !dead) update(dt);

    const moving = keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || sticks.move ? 1 : 0;
    model.position.set(P.x, 0, P.z);
    model.rotation.y = P.face;
    animateHero(model, time, moving, P.fire > 0 ? 0.5 : 0);
    lamp.position.set(P.x, 9, P.z + 2);
    camera.position.set(P.x, 24, P.z + 18);
    camera.lookAt(P.x, 0, P.z);
    renderer.render(scene, camera);

    hudTimer -= dt;
    if (hudTimer <= 0 && !dead) { hudTimer = 0.08; sendHud(); drawMinimap(); }
  }
  banner('LEAVE HOME TO FIGHT', hero.css);
  loop();

  // ---------------- Cleanup ----------------
  function dispose() {
    cancelAnimationFrame(raf);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('contextmenu', noMenu);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', resize);
    showStick(ui.jm, null);
    showStick(ui.ja, null);
    disposeScene(scene);
    [sphere, gem, shotMat, foeShotMat, ...Object.values(pickMats)].forEach((o) => o.dispose());
    renderer.dispose();
    canvas.remove();
  }

  return {
    dispose,
    api: {
      dash, nova, q: skill, ult: ultimate,
      charge: (on) => { if (on) charging = true; else releaseHeavy(); },
    },
  };
}
__END__
npm install three
echo "Done. Now run: npm run dev"
