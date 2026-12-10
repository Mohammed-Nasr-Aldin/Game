// =====================================================================
//  Game.js - main loop: input, combat, enemies, waves, pickups, HUD
// =====================================================================
import * as THREE from 'three';
import { HEROES, MAPS, DIFFS, ARENA, makeHomes, PLAYER_RADIUS, PVP_SCALE } from './config.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildHero, buildEnemy, animateHero, disposeScene, mat, makeLabel, setGhost } from './models.js';
import { createParticles, createSound, createLightTrail } from './fx.js';
import { buildWorld } from './world.js';
import { createAbilities } from './abilities.js';
import { createWeather } from './weather.js';

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Monster stats, shared by the host (real monsters) and the guest (copies)
const ENEMY_TYPES = {
  grunt: { hp: 34, speed: 5, r: 1.25, dmg: 9, color: 0x8a4bff, xp: 10 },
  runner: { hp: 18, speed: 8, r: 0.8, dmg: 6, color: 0xff2ea6, xp: 12 },
  gunner: { hp: 36, speed: 3.6, r: 0.9, dmg: 8, color: 0x27c8ff, xp: 18 },
  boss: { hp: 900, speed: 3.4, r: 3, dmg: 22, color: 0xff2ea6, xp: 200 },
};
const KINDS = ['grunt', 'runner', 'gunner', 'boss'];
const PICKUP_TYPES = ['hp', 'speed', 'power'];

export function createGame(mount, cfg, ui) {
  const hero = HEROES[cfg.hero];
  const map = MAPS[cfg.map];
  const diff = DIFFS[cfg.dif];
  const skin = hero.skins[cfg.skin] || hero.skins[0];

  // Co-op: the host simulates the monsters, the guest shows copies of them
  // These can change while the game runs: a friend may join a game that was started alone
  let net = cfg.net || null;
  let isHost = net?.role === 'host';
  let isGuest = net?.role === 'guest';
  let peerInfo = cfg.peer || null;
  let peerHero = net && peerInfo ? HEROES[peerInfo.hero] : null;
  const versus = cfg.mode === 'versus';
  const A = cfg.arena || ARENA;   // half size of the arena (versus rooms are smaller)
  const HOMES = makeHomes(A);
  const myName = cfg.name || 'PLAYER';
  const feed = (text, color) => ui.feed?.(text, color || '#ffffff');
  const limit = (cfg.limit || 0) * 60;   // match length in seconds (0 = open ended)
  let roomCode = cfg.code || '';
  // In versus every player has a house of their own
  const myHome = HOMES[versus && isGuest ? 1 : 0];
  let peerSkin = peerHero ? (peerHero.skins[peerInfo.skin] || peerHero.skins[0]) : null;

  // ---------------- Scene, camera, lights ----------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(map.fog);
  scene.fog = new THREE.Fog(map.fog, map.fogNear, map.fogFar);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  mount.appendChild(renderer.domElement);

  // Bloom makes every neon part glow
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.4, 0.4, 0.45);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const particles = createParticles(scene);
  const sound = createSound();
  const trail = createLightTrail(scene, new THREE.Color(skin.c1).lerp(new THREE.Color(0x8890a8), 0.5), 130, 10);

  // Dim world light + a soft light around the player only
  scene.add(new THREE.HemisphereLight(map.sky, 0x202038, 0.28));
  const moon = new THREE.DirectionalLight(0xb8d0ff, 0.12);
  moon.position.set(-20, 40, 20);
  scene.add(moon);
  const lamp = new THREE.PointLight(new THREE.Color(skin.c1).lerp(new THREE.Color(0xffffff), 0.15), 140, 24, 1.8);
  scene.add(lamp);

  const world = buildWorld(scene, map, versus ? 2 : 1, A);
  // Places monsters cannot enter: the houses and the green upgrade shrines
  const safeZones = [...world.homes, ...world.shrines];
  const zoneAt = (o) => safeZones.find((z) => dist(o, z) < z.r);
  const shrineAt = (o) => world.shrines.find((z) => dist(o, z) < z.r);
  // The shop opens in a green shrine and also inside your own house
  const shopAt = (o) => shrineAt(o) || (dist(o, myHome) < myHome.r ? myHome : null);
  const weather = createWeather(scene, map);
  sound.music(map.music);

  // ---------------- State ----------------
  const model = buildHero(hero, cfg.skin);
  scene.add(model);
  if (cfg.name) {
    const tag = makeLabel(cfg.name, '#' + skin.c1.toString(16).padStart(6, '0'));
    tag.position.y = 4.4;
    model.add(tag);
  }
  const P = {
    self: true, x: myHome.x + (isHost ? -3 : isGuest ? 3 : 0), z: myHome.z, hp: hero.hp, max: hero.hp, speed: hero.speed,
    dmg: 1, rate: 1, face: Math.PI, vis: Math.PI, rel: 0, lv: 1,
    pk: 0, deaths: 0, coins: 0, mk: 0, armor: 0, regen: 0, vamp: 0, cdr: 0, fortune: 1, reach: 1, dcd: 1.4,
    dash: 0, dashTime: 0, dx: 0, dz: -1, nova: 0, q: 0, ult: 0,
    shield: 0, boostSpeed: 0, boostPower: 0, fire: 0, hurt: 0,
    vx: 0, vz: 0, stride: 0, swing: 0, combo: 0,
  };
  const enemies = [];
  const shots = [];
  const enemyShots = [];
  const pickups = [];
  const effects = [];
  let wave = 0, score = 0, kills = 0, nextWave = 3, paused = false, dead = false;
  let spawnTimer = 0, levelGlow = 0;
  let portalCool = 0, lastPvpOut = -99, away = false, userMuted = false, pvpOut = 0, lastPvp = -99, inputLock = false, mapOpen = false, respawn = 0, spectateIdx = 0, ghostShown = false, enemyId = 0, pickId = 0;   // inputLock: menus open while the world keeps running (co-op)
  let charging = false, charge = 0, time = 0, hudTimer = 0, bannerKey = 0, hazard = '';

  const banner = (t, c) => ui.banner({ t, c, k: ++bannerKey });
  const bannerAll = (t, c) => { banner(t, c); net?.send({ t: 'b', x: t, c }); };
  const locked = () => paused || inputLock || dead;
  // Hidden = invisible to monsters and shown quarter-transparent to everyone (menu or map open)
  const ghost = () => manualPause || mapOpen || away;

  // Shared geometry and materials for frequently spawned objects
  const sphere = new THREE.SphereGeometry(1, 10, 8);
  const gem = new THREE.OctahedronGeometry(0.5);
  const shotMat = new THREE.MeshBasicMaterial({ color: skin.c1 });
  const foeShotMat = new THREE.MeshBasicMaterial({ color: 0xc0506a });
  const peerShotMat = new THREE.MeshBasicMaterial({ color: peerSkin ? peerSkin.c1 : 0xffffff });
  const pickMats = { hp: mat(0x3fbf7a, 0.6), speed: mat(0xd0a83a, 0.6), power: mat(0x8a5fd0, 0.6) };

  // ---------------- Input ----------------
  const keys = {};
  const mouse = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
  const aimPoint = new THREE.Vector3();
  let mouseDown = false;
  let autoAttack = false;   // permanent attack toggle (key T or on-screen button)
  let clicked = false;
  let attackHeld = false;   // on-screen attack button
  const sticks = { move: null, aim: null };
  const canvas = renderer.domElement;

  const tint = '#' + skin.c1.toString(16).padStart(6, '0');
  const cursor = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" fill="none" stroke="${tint}" stroke-width="2">` +
    '<circle cx="16" cy="16" r="9"/><path d="M16 1v9M16 22v9M1 16h9M22 16h9"/><circle cx="16" cy="16" r="2" fill="#fff" stroke="none"/></svg>';
  canvas.style.cursor = `url("data:image/svg+xml,${encodeURIComponent(cursor)}") 16 16, crosshair`;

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
    if (e.target?.closest?.('button')) return;
    if (e.pointerType !== 'touch') return;
    {
      const name = e.clientX < innerWidth / 2 ? 'move' : 'aim';
      sticks[name] = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      showStick(name === 'move' ? ui.jm : ui.ja, sticks[name]);
      return;
    }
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
  };

  // Mouse events (not pointer events) report each button even while others are held
  const onMouseDown = (e) => {
    if (e.target?.closest?.('button')) return;
    e.preventDefault();
    setMouse(e);
    if (locked()) return;
    if (e.button === 0) { mouseDown = true; clicked = true; }
    if (e.button === 2) dash();            // right click = dash (same as Shift)
    if (e.button === 1) charging = true;   // middle click = heavy attack
  };
  const onMouseUp = (e) => {
    if (e.button === 0) mouseDown = false;
    if (e.button === 1) releaseHeavy();
  };
  // ESC opens the pause menu, or the upgrade shop when standing in a green shrine.
  // In co-op the world cannot stop, so the player is locked and hidden instead.
  let manualPause = false;
  function togglePause() {
    if (away) return;
    if (mapOpen) { toggleMap(); return; }
    if (dead && !net) return;
    if (manualPause) {
      manualPause = false;
      paused = false;
      inputLock = false;
      ui.pause?.(false, null);
    } else if (!paused && !inputLock) {
      manualPause = true;
      if (net) inputLock = true; else paused = true;
      onBlur();
      ui.pause?.(true, menuInfo());
    }
  }

  // M opens the full map. The player is hidden and locked while it is open.
  function toggleMap() {
    if (away || dead || manualPause) return;
    mapOpen = !mapOpen;
    inputLock = mapOpen;
    onBlur();
  }

  const onKeyDown = (e) => {
    if (away) return;   // the lobby is open on top of the running game
    keys[e.code] = true;
    if (e.ctrlKey || e.altKey) e.preventDefault();
    if (e.code === 'KeyN' && !e.repeat) { userMuted = !userMuted; sound.setMuted(userMuted); }
    if (e.code === 'Space') e.preventDefault();
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) dash();
    if (e.repeat) return;
    if (e.code === 'Escape') togglePause();
    if (e.code === 'KeyM') toggleMap();
    if (e.code === 'KeyQ') skill();
    if (e.code === 'KeyE') nova();
    if (e.code === 'KeyR') ultimate();
    if (e.code === 'KeyF') charging = true;
    if (e.code === 'KeyT') autoAttack = !autoAttack;
  };
  const onKeyUp = (e) => {
    keys[e.code] = false;
    if (e.code === 'KeyF') releaseHeavy();
  };
  const onBlur = () => {
    Object.keys(keys).forEach((k) => { keys[k] = false; });
    mouseDown = false; attackHeld = false; charging = false; charge = 0;
  };
  const noMenu = (e) => e.preventDefault();

  window.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('contextmenu', noMenu);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // ---------------- Combat ----------------
  const power = () => P.dmg * (P.boostPower > 0 ? 1.6 : 1);

  // fake = a visual copy of the partner's shot: it never hurts anything
  function spawnShot(x, z, angle, dmg, speed, life, size, pierce, fake) {
    const mesh = new THREE.Mesh(sphere, fake ? peerShotMat : shotMat);
    mesh.scale.setScalar(size);
    mesh.position.set(x, 1.5, z);
    scene.add(mesh);
    shots.push({ mesh, x, z, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed,
      dmg, life, size, pierce, fake, hit: new Set() });
  }

  function shoot(angle, dmg, speed, life, size, pierce) {
    const range = life * P.reach;
    spawnShot(P.x, P.z, angle, dmg * power(), speed, range, size, pierce, false);
    net?.send({ t: 's', x: +P.x.toFixed(2), z: +P.z.toFixed(2), a: +angle.toFixed(3), sp: speed, li: range, sz: size });
  }

  function basicAttack() {
    const a = hero.atk;
    P.combo = (P.combo + 1) % 3;
    const finisher = P.combo === 0;
    for (let i = 0; i < a.count; i++) {
      shoot(P.face + (i - (a.count - 1) / 2) * a.spread, a.dmg * (finisher ? 1.6 : 1), a.speed, a.life,
        a.size * (finisher ? 1.6 : 1), a.pierce + (finisher ? 1 : 0));
    }
    particles.burst(P.x + Math.sin(P.face) * 1.3, 1.6, P.z + Math.cos(P.face) * 1.3, skin.c1, finisher ? 9 : 4, 5, 0.7);
    sound.shot(hero.id);
    P.swing = 0.16;
    P.fire = a.rate / P.rate;
  }

  function releaseHeavy() {
    if (charging && charge > 0.25 && !locked()) {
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

  function dash() {
    if (locked() || P.dash > 0) return;
    P.dash = P.dcd * (1 - P.cdr);
    P.dashTime = 0.18;
  }
  // Q, E and R are different for every champion (see abilities.js)
  // Abilities hit monsters, and in versus also the other player
  const remoteFoe = { pvp: true, x: 0, z: 0, r: PLAYER_RADIUS, hp: 1, max: 1, id: -1, kind: 'player', hit: 0 };
  const abilityFoes = [];
  const pvpOk = () => versus && remote && !remote.dead && !remote.ghost && !zoneAt(remote);
  function refreshFoes() {
    abilityFoes.length = 0;
    abilityFoes.push(...enemies);
    if (pvpOk()) { remoteFoe.x = remote.x; remoteFoe.z = remote.z; abilityFoes.push(remoteFoe); }
  }
  // Damage to the other player is collected here and sent a few times per second
  function hitPlayer(amount) {
    pvpOut += amount * PVP_SCALE;
    lastPvpOut = performance.now() / 1000;
    sound.hit();
    particles.burst(remote.x, 2, remote.z, skin.c1, 4, 8, 0.7);
  }
  const abilities = createAbilities({
    scene, P, enemies: abilityFoes, world, particles, sound, skin, hero, model,
    damage: (e, amount) => (e.pvp ? hitPlayer(amount) : damageEnemy(e, amount)),
    power: () => power(),
    ring: (x, z, radius, color) => ringEffect(x, z, radius, color),
    shoot: (...args) => shoot(...args),
    movePlayer: (dx, dz) => movePlayer(dx, dz),
  });

  function nova() {
    if (locked() || P.nova > 0) return;
    refreshFoes();
    P.nova = hero.e.cd * (1 - P.cdr);
    abilities.e();
  }
  function ultimate() {
    if (locked() || P.ult < 1) return;
    refreshFoes();
    P.ult = 0;
    banner(hero.r.name.toUpperCase(), hero.css);
    abilities.r();
  }
  function skill() {
    if (locked() || P.q > 0) return;
    refreshFoes();
    P.q = hero.q.cd * (1 - P.cdr);
    abilities.q();
  }

  // ---------------- Movement ----------------
  function movePlayer(dx, dz) {
    world.move(P, dx, dz, PLAYER_RADIUS);
    // Versus: the other player's house is closed to us
    if (versus) {
      const fh = HOMES[isGuest ? 0 : 1];
      const d = dist(P, fh), lim = fh.r + PLAYER_RADIUS + 0.5;
      if (d < lim && d > 0.001) {
        P.x = fh.x + ((P.x - fh.x) / d) * lim;
        P.z = fh.z + ((P.z - fh.z) / d) * lim;
      }
    }
  }

  // Step into a rift and come out of a different, randomly chosen one
  function useRifts() {
    if (portalCool > 0 || inputLock || dead || !world.portals.length) return;
    const from = world.portals.find((p) => dist(P, p) < p.r);
    if (!from) return;
    const others = world.portals.filter((p) => p !== from);
    const to = others[Math.floor(Math.random() * others.length)];
    if (!to) return;
    let nx = to.x, nz = to.z;
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * Math.PI * 2;
      nx = to.x + Math.cos(a) * (to.r + 3);
      nz = to.z + Math.sin(a) * (to.r + 3);
      if (!world.blocked(nx, nz, PLAYER_RADIUS + 0.5)) break;
    }
    particles.burst(P.x, 2, P.z, 0xb45bff, 40, 12, 1.2);
    ringEffect(P.x, P.z, 6, 0xb45bff);
    P.x = clamp(nx, -A + 2, A - 2);
    P.z = clamp(nz, -A + 2, A - 2);
    P.vx = P.vz = 0;
    portalCool = 1.5;
    particles.burst(P.x, 2, P.z, 0xb45bff, 40, 12, 1.2);
    ringEffect(P.x, P.z, 6, 0xb45bff);
    sound.level();
    banner('RIFT', '#b45bff');
  }

  // ---------------- Enemies ----------------
  function spawnEnemy(kind, center = P) {
    let x, z, tries = 0;
    do {
      const a = Math.random() * Math.PI * 2;
      const d = 28 + Math.random() * 22;
      x = clamp(center.x + Math.cos(a) * d, -A + 3, A - 3);
      z = clamp(center.z + Math.sin(a) * d, -A + 3, A - 3);
    tries++;
    } while (tries < 30 && (safeZones.some((zn) => Math.hypot(x - zn.x, z - zn.z) < zn.r + 6) || world.blocked(x, z, 3)));

    const T = ENEMY_TYPES[kind];
    const minutes = time / 60;
    const grow = kind === 'boss' ? { hp: 1, dmg: 1, speed: 1 } : {
      hp: 1 + minutes * 0.14,
      dmg: 1 + Math.min(minutes, 20) * 0.06,
      speed: 1 + Math.min(minutes, 10) * 0.03,
    };
    const hp = T.hp * diff.hp * map.foe.hp * grow.hp * (1 + wave * 0.12);
    const group = buildEnemy(kind);
    group.position.set(x, 0, z);
    scene.add(group);
    const material = group.userData.skinMat;
    enemies.push({ ...T, id: ++enemyId, speed: T.speed * map.foe.speed * grow.speed, dmg: T.dmg * map.foe.dmg * grow.dmg, kind, hp, max: hp, x, z, group, material, hit: 0, cd: 1 + Math.random() * 2 });
  }

  function removeEnemy(e) {
    scene.remove(e.group);
    disposeScene(e.group);
    enemies.splice(enemies.indexOf(e), 1);
  }

  function damageEnemy(e, dmg, fromRemote = false) {
    if (e.hp <= 0) return;
    // Vampire upgrade: heal a share of the damage this player deals
    if (!fromRemote && !dead && P.vamp > 0) P.hp = Math.min(P.max, P.hp + Math.min(dmg, 40) * P.vamp);
    if (isGuest) {
      // The host owns the monsters: just report the hit
      e.hit = 0.1;
      sound.hit();
      particles.burst(e.x, e.r + 0.8, e.z, skin.c1, 3, 7, 0.6);
      net.send({ t: 'dmg', id: e.id, v: dmg });
      return;
    }
    e.hp -= dmg;
    e.hit = 0.1;
    sound.hit();
    particles.burst(e.x, e.r + 0.8, e.z, skin.c1, 3, 7, 0.6);
    if (e.hp > 0) return;
    kills++;
    // Coins: the killer gets them all, the partner gets a smaller share
    const coin = Math.round(e.xp * 0.9);
    net?.send({ t: 'k', x: +e.x.toFixed(1), z: +e.z.toFixed(1), k: e.kind, coin, by: fromRemote ? 1 : 0, c: e.color });
    score += Math.round(e.xp * diff.score);
    const bump = e.kind === 'boss' ? 1 : 0.04;
    if (fromRemote) {
      if (!versus) gainCoins(Math.round(coin * 0.3));
      P.ult = Math.min(1, P.ult + bump / 2);
    } else {
      gainCoins(coin);
      P.mk++;
      P.ult = Math.min(1, P.ult + bump);
    }
    if (e.kind === 'boss') feed((fromRemote ? remote?.name : myName) + ' slayed the COLOSSUS', '#ffd24a');
    if (Math.random() < 0.12) dropPickup(e.x, e.z);
    ringEffect(e.x, e.z, e.r * 2.5, e.color);
    particles.burst(e.x, e.r + 0.8, e.z, e.color, e.kind === 'boss' ? 90 : 18, 12, e.kind === 'boss' ? 2 : 1);
    sound.boom(e.kind === 'boss');
    removeEnemy(e);
  }

  function hurt(dmg) {
    if (dead || finished || ghost() || P.shield > 0 || P.dashTime > 0) return;
    P.hp -= dmg * (1 - P.armor);
    if (P.hurt <= 0) { ui.flash(time); sound.hurt(); P.hurt = 0.5; }
    if (P.hp > 0) return;
    P.hp = 0;
    if (!net) {
      dead = true;
      finishMatch('wipe');
      return;
    }
    fall();
  }

  // Co-op: a fallen player watches the others and comes back after 10 seconds
  function fall() {
    dead = true;
    P.deaths++;
    // Versus: tell the other player that they eliminated us
    if (versus && performance.now() / 1000 - lastPvp < 5) {
      net?.send({ t: 'pk' });
      feed((remote?.name || 'ENEMY') + ' killed ' + myName, '#ff4fa3');
    } else {
      feed(myName + ' was killed by monsters', '#ff9a4a');
    }
    respawn = 10;
    spectateIdx = 0;
    model.visible = false;
    banner('YOU FELL', '#ff4fa3');
    particles.burst(P.x, 2, P.z, skin.c1, 60, 12, 1.4);
    ringEffect(P.x, P.z, 8, skin.c1);
    sound.boom(true);
    checkMatchEnd();
  }

  function revive() {
    dead = false;
    P.hp = P.max;
    P.x = myHome.x;
    P.z = myHome.z;
    P.vx = P.vz = 0;
    P.shield = 2;
    model.visible = true;
    banner('BACK IN THE FIGHT', '#2dff8f');
    particles.burst(P.x, 2, P.z, 0x2dff8f, 50, 12, 1.3);
    ringEffect(P.x, P.z, 9, 0x2dff8f);
    sound.level();
  }

  function checkMatchEnd() {
    // Co-op ends when everyone is down. In versus a fallen player simply respawns.
    if (isHost && dead && (!remote || (!versus && remote.dead))) finishMatch('wipe');
  }

  // Per-player results shown at the end: the host builds them and sends them to the guest
  function buildResults() {
    const players = [{ n: cfg.name || 'PLAYER', hero: hero.id, pk: P.pk, mk: P.mk, d: P.deaths }];
    if (remote) players.push({ n: remote.name, hero: remote.heroId, pk: remote.pk, mk: remote.mk, d: remote.deaths });
    const key = (p) => (versus ? p.pk * 10000 + p.mk : p.mk);
    let mvp = 0;
    players.forEach((p, i) => { if (key(p) > key(players[mvp])) mvp = i; });
    return { players, mvp };
  }

  function finishMatch(reason = 'wipe') {
    if (finished) return;
    finished = true;
    const stats = { time, sc: score, wave, kills, df: diff.n, mode: versus ? 'versus' : 'coop', reason, ...buildResults() };
    net?.send({ t: 'over', s: stats });
    ui.over({ ...stats, lv: P.lv, you: 0 });
  }

  // A random player to spawn monsters around
  function randomTarget() {
    const list = targets();
    return list[Math.floor(Math.random() * list.length)] || P;
  }

  function startWave() {
    wave++;
    bannerAll('WAVE ' + wave, '#e0b040');
    const count = Math.min(6 + wave * 3, 40);
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      spawnEnemy(wave > 2 && roll < 0.22 ? 'gunner' : wave > 1 && roll < 0.45 ? 'runner' : 'grunt', randomTarget());
    }
    if (wave % 5 === 0) { spawnEnemy('boss', randomTarget()); bannerAll('BOSS INCOMING', '#ff4fa3'); }
  }

  // ---------------- Pickups and upgrades ----------------
  function dropPickup(x, z) {
    const type = PICKUP_TYPES[Math.floor(Math.random() * 3)];
    const mesh = new THREE.Mesh(gem, pickMats[type]);
    mesh.position.set(x, 1, z);
    scene.add(mesh);
    pickups.push({ mesh, id: ++pickId, type, x, z, life: 15 });
  }

  // ---------------- Coins and the upgrade shop ----------------
  // Every upgrade has levels. The price grows with each level bought and with time.
  const SHOP = [
    { id: 'power', n: 'POWER', d: 'Damage', base: 60, max: 12, show: (l) => Math.round((1 + 0.15 * l) * 100) + '%' },
    { id: 'rapid', n: 'RAPID', d: 'Attack speed', base: 70, max: 10, show: (l) => Math.round((1 + 0.12 * l) * 100) + '%' },
    { id: 'vitality', n: 'VITALITY', d: 'Max health', base: 50, max: 12, show: (l) => String(hero.hp + 25 * l) },
    { id: 'swift', n: 'SWIFT', d: 'Move speed', base: 55, max: 8, show: (l) => Math.round((1 + 0.06 * l) * 100) + '%' },
    { id: 'armor', n: 'ARMOR', d: 'Damage reduction', base: 80, max: 10, show: (l) => l * 5 + '%' },
    { id: 'regen', n: 'REGEN', d: 'Health per second', base: 65, max: 8, show: (l) => (1.2 * l).toFixed(1) },
    { id: 'vampire', n: 'VAMPIRE', d: 'Heal from damage dealt', base: 90, max: 8, show: (l) => l * 2 + '%' },
    { id: 'haste', n: 'HASTE', d: 'Cooldown reduction', base: 85, max: 7, show: (l) => l * 6 + '%' },
    { id: 'fortune', n: 'FORTUNE', d: 'More coins from kills', base: 75, max: 10, show: (l) => '+' + l * 10 + '%' },
    { id: 'reach', n: 'REACH', d: 'Shot range', base: 45, max: 8, show: (l) => '+' + l * 8 + '%' },
  ];
  const up = Object.fromEntries(SHOP.map((s) => [s.id, 0]));
  let bought = 0;

  const priceOf = (item) => Math.round(item.base * Math.pow(1.4, up[item.id]) * (1 + (time / 60) * 0.05));

  // Rebuild every stat from the levels bought
  function recompute() {
    P.dmg = 1 + 0.15 * up.power;
    P.rate = 1 + 0.12 * up.rapid;
    P.speed = hero.speed * (1 + 0.06 * up.swift);
    const newMax = hero.hp + 25 * up.vitality;
    P.hp += newMax - P.max;
    P.max = newMax;
    P.armor = 0.05 * up.armor;
    P.regen = 1.2 * up.regen;
    P.vamp = 0.02 * up.vampire;
    P.cdr = 0.06 * up.haste;
    P.fortune = 1 + 0.1 * up.fortune;
    P.reach = 1 + 0.08 * up.reach;
    P.lv = 1 + bought;
  }

  function gainCoins(amount) {
    P.coins += Math.round(amount * P.fortune);
  }

  function shopList() {
    return SHOP.map((s) => {
      const level = up[s.id];
      const maxed = level >= s.max;
      const cost = priceOf(s);
      return {
        id: s.id, n: s.n, d: s.d, level, max: s.max, maxed,
        now: s.show(level), next: maxed ? '' : s.show(level + 1), cost, can: !maxed && P.coins >= cost,
      };
    });
  }

  function statsList() {
    return [
      ['DAMAGE', Math.round(power() * 100) + '%' + (P.boostPower > 0 ? ' (boosted)' : '')],
      ['ATTACK SPEED', Math.round(P.rate * 100) + '%'],
      ['MOVE SPEED', Math.round((P.speed / hero.speed) * (P.boostSpeed > 0 ? 1.35 : 1) * 100) + '%' + (P.boostSpeed > 0 ? ' (boosted)' : '')],
      ['MAX HEALTH', String(P.max)],
      ['ARMOR', Math.round(P.armor * 100) + '%'],
      ['REGEN', P.regen.toFixed(1) + ' / s'],
      ['VAMPIRE', Math.round(P.vamp * 100) + '%'],
      ['COOLDOWN', '-' + Math.round(P.cdr * 100) + '%'],
      ['COIN BONUS', '+' + Math.round((P.fortune - 1) * 100) + '%'],
      ['SHOT RANGE', '+' + Math.round((P.reach - 1) * 100) + '%'],
      ['MONSTER KILLS', String(P.mk)],
      ['PLAYER KILLS', String(P.pk)],
    ];
  }

  // What the pause menu shows: stats always, the shop only inside a green shrine
  function menuInfo() {
    return { coins: P.coins, stats: statsList(), shop: shopAt(P) ? shopList() : null, code: net?.code || roomCode, finish: !isGuest };
  }

  function buy(id) {
    const item = SHOP.find((s) => s.id === id);
    if (!item || !manualPause || !shopAt(P)) return;
    const cost = priceOf(item);
    if (up[id] >= item.max || P.coins < cost) return;
    P.coins -= cost;
    up[id]++;
    bought++;
    recompute();
    sound.level();
    levelGlow = 1.2;
    ringEffect(P.x, P.z, 7, 0x2dff8f);
    particles.burst(P.x, 2, P.z, 0x2dff8f, 30, 10, 1.1);
    ui.pause?.(true, menuInfo());
  }

  // ---------------- HUD and minimap ----------------
  function sendHud() {
    const boss = enemies.find((e) => e.kind === 'boss');
    ui.hud({
      hp: P.hp, max: P.max, coins: P.coins, lv: P.lv, wave, sc: score, mk: P.mk,
      d: 1 - P.dash / (P.dcd * (1 - P.cdr)), n: 1 - P.nova / (hero.e.cd * (1 - P.cdr)), q: 1 - P.q / (hero.q.cd * (1 - P.cdr)), u: P.ult, ch: charge,
      sh: P.shield, bs: P.boostSpeed, bp: P.boostPower, boss: boss ? boss.hp / boss.max : -1,
      home: isHome(P) ? 'home' : shrineAt(P) ? 'shrine' : '', hz: hazard,
      pk: P.pk, dth: P.deaths, lim: limit, vs: versus, pkp: remote ? remote.pk : 0, rn: remote ? remote.name : '',
      aa: autoAttack, ak: !!keys.Space, tm: time, mp: mapOpen, ghost: ghost(),
      pr: remote ? remote.hp / remote.max : -1, pl: remote ? remote.lv : 1, pd: remote ? remote.dead : false,
      rs: dead && net ? Math.max(0, Math.ceil(respawn)) : 0,
      po: remote ? [{ n: remote.name, h: remote.heroId, dead: remote.dead, pk: remote.pk }] : [], ps: spectateIdx,
    });
  }

  // While down, the camera follows the player being spectated
  const others = () => (remote ? [remote] : []);
  const focus = () => {
    if (dead) {
      const target = others()[spectateIdx];
      if (target && !target.dead) return target;
    }
    return P;
  };

  function drawMinimap() {
    const c = ui.mini.current;
    if (!c) return;
    const g = c.getContext('2d');
    const f = focus();
    const range = 80;
    const k = c.width / (range * 2);
    const dot = (o, r, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc((o.x - f.x + range) * k, (o.z - f.z + range) * k, r, 0, Math.PI * 2);
      g.fill();
    };
    g.clearRect(0, 0, c.width, c.height);
    world.hazards.forEach((h) => dot(h, h.r * k, 'rgba(255,40,40,.4)'));
    world.obstacles.forEach((o) => dot(o, o.r * k, '#5a6aa0'));
    world.shrines.forEach((s) => dot(s, s.r * k, 'rgba(45,255,143,.45)'));
    world.portals.forEach((s) => dot(s, Math.max(3, s.r * k), 'rgba(180,91,255,.8)'));
    world.homes.forEach((h) => dot(h, h.r * k, '#27c8ff'));
    // Arrow pointing to the nearest shrine when none is in view
    let near = null;
    for (const s of world.shrines) if (!near || dist(f, s) < dist(f, near)) near = s;
    if (near && dist(f, near) > range) {
      const d = dist(f, near);
      dot({ x: f.x + ((near.x - f.x) / d) * 72, z: f.z + ((near.z - f.z) / d) * 72 }, 6, '#2dff8f');
    }
    enemies.forEach((e) => dot(e, e.kind === 'boss' ? 7 : 3, '#ff5a6a'));
    if (remote && !remote.dead) dot(remote, 5, '#' + remote.color.toString(16).padStart(6, '0'));
    if (!dead) dot(P, 5, '#ffffff');
  }

  // The whole arena on one big canvas (opened with M or the map button)
  function drawFullMap() {
    const c = ui.full?.current;
    if (!c) return;
    const g = c.getContext('2d');
    const k = c.width / (A * 2);
    const px = (v) => (v + A) * k;
    g.fillStyle = 'rgba(5,8,18,.94)';
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = 'rgba(255,255,255,.25)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, c.width - 2, c.height - 2);
    const disc = (o, r, fill, stroke) => {
      g.beginPath();
      g.arc(px(o.x), px(o.z), Math.max(r, 1.5), 0, Math.PI * 2);
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
    };
    world.hazards.forEach((h) => disc(h, h.r * k, 'rgba(255,40,40,.4)'));
    world.obstacles.forEach((o) => disc(o, o.r * k, '#4a587f'));
    world.shrines.forEach((s) => disc(s, s.r * k + 3, 'rgba(45,255,143,.3)', '#2dff8f'));
    world.portals.forEach((s) => disc(s, s.r * k + 2, 'rgba(180,91,255,.5)', '#b45bff'));
    world.homes.forEach((h) => disc(h, h.r * k + 3, 'rgba(39,200,255,.3)', '#27c8ff'));
    enemies.forEach((e) => disc(e, e.kind === 'boss' ? 6 : 2, '#ff5a6a'));
    if (remote && !remote.dead) {
      disc(remote, 6, '#' + remote.color.toString(16).padStart(6, '0'), '#fff');
      g.fillStyle = '#fff';
      g.font = '12px Orbitron, sans-serif';
      g.fillText(remote.name || 'PARTNER', px(remote.x) + 9, px(remote.z) - 9);
    }
    if (!dead) {
      disc(P, 7, '#ffffff', '#27c8ff');
      g.fillStyle = '#fff';
      g.font = '12px Orbitron, sans-serif';
      g.fillText(cfg.name || 'YOU', px(P.x) + 10, px(P.z) - 10);
    }
  }

  // ---------------- Co-op state ----------------
  let remote = null;
  function makeRemote() {
    const body = buildHero(peerHero, peerInfo.skin);
    // The partner's name floats above their head
    const mark = makeLabel(peerInfo.name || 'PARTNER', '#' + peerSkin.c1.toString(16).padStart(6, '0'));
    mark.position.y = 4.4;
    body.add(mark);
    scene.add(body);
    const oh = versus ? HOMES[isHost ? 1 : 0] : myHome;   // where the partner starts
    const startX = oh.x + (versus ? 0 : isHost ? 3 : -3);
    remote = {
      self: false, model: body, mark, color: peerSkin.c1, name: peerInfo.name || 'PARTNER', heroId: peerHero.id,
      ghost: false, ghostShown: false,
      x: startX, z: oh.z, tx: startX, tz: oh.z, pk: 0, mk: 0, deaths: 0,
      vis: Math.PI, tvis: Math.PI, rel: 0, trel: 0,
      stride: 0, swing: 0, speedNow: 0,
      hp: peerHero.hp, max: peerHero.hp, lv: 1, dead: false,
    };
  }
  if (net && peerHero) makeRemote();
  let remoteHurt = 0, hurtTimer = 0, netTimer = 0, snapTimer = 0, finished = false;
  const proxyById = new Map();   // guest: monster copies by id
  const foeMeshes = [];          // guest: monster projectiles
  const pickMeshes = new Map();  // guest: pickups by id

  // ---------------- Update ----------------
  const isHome = (o) => dist(o, myHome) < myHome.r;   // healing sanctuary

  // Everyone the monsters can chase: this player and the partner, while alive
  function targets() {
    const list = [];
    if (!dead && !ghost()) list.push(P);
    if (remote && !remote.dead && !remote.ghost) list.push(remote);
    return list;
  }

  function damagePlayer(target, amount) {
    if (target.self) hurt(amount);
    else remoteHurt += amount;   // sent to the partner in small batches
  }

  function applyPickup(type) {
    if (type === 'hp') P.hp = Math.min(P.max, P.hp + 35);
    if (type === 'speed') P.boostSpeed = 8;
    if (type === 'power') P.boostPower = 8;
  }

  // Movement, aiming and attacking for the local player
  function updatePlayer(dt) {
    const atHome = isHome(P);
    hazard = world.hazards.some((h) => dist(P, h) < h.r) ? 'lava' : '';   // red circles hurt on every arena
    if (atHome) P.hp = Math.min(P.max, P.hp + 18 * dt);
    if (hazard === 'lava' || hazard === 'plasma') hurt(10 * diff.dmg * dt);

    // While a menu is open (co-op) the player cannot move or attack
    const frozen = inputLock;
    let mx = frozen ? 0 : (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    let mz = frozen ? 0 : (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    if (sticks.move && !frozen) { mx = sticks.move.x; mz = sticks.move.y; }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    if (len > 0.1) { P.dx = mx; P.dz = mz; }
    let speed = P.speed;
    if (P.boostSpeed > 0) speed *= 1.35;
    if (hazard === 'ice') speed *= 0.55;
    const ease = 1 - Math.exp(-14 * dt);
    P.vx += (mx * speed - P.vx) * ease;
    P.vz += (mz * speed - P.vz) * ease;
    const bx = P.x, bz = P.z;
    if (P.dashTime > 0) {
      movePlayer(P.dx * 48 * dt, P.dz * 48 * dt);
      particles.burst(P.x, 1.4, P.z, skin.c2, 3, 3, 1);
    } else {
      movePlayer(P.vx * dt, P.vz * dt);
    }
    // Walk animation follows the real distance covered, so no sliding feet
    P.stride += Math.hypot(P.x - bx, P.z - bz) * 1.15;
    P.swing = Math.max(0, P.swing - dt);

    const aim = sticks.aim;
    const aiming = !frozen && aim && Math.hypot(aim.x, aim.y) > 0.2;
    const manual = !frozen && (mouseDown || clicked || attackHeld || keys.Space || keys.KeyJ || aiming);
    const attacking = !frozen && (manual || autoAttack);
    let want = null;
    if (aiming) {
      want = Math.atan2(aim.x, aim.y);
    } else if ((attacking || charging) && !matchMedia('(pointer:coarse)').matches) {
      // Desktop: every attack goes where the cursor points
      // (aimed by the player, never auto-locked to an enemy)
      ray.setFromCamera(mouse, camera);
      if (ray.ray.intersectPlane(ground, aimPoint)) want = Math.atan2(aimPoint.x - P.x, aimPoint.z - P.z);
    } else if (attacking) {
      // Touch only: with no aim stick, lock on to the closest enemy
      let best = 30;
      for (const e of enemies) {
        const d = dist(P, e);
        if (d < best) { best = d; want = Math.atan2(e.x - P.x, e.z - P.z); }
      }
    }
    if (want === null && len > 0.1) want = Math.atan2(mx, mz);
    if (want !== null) {
      const diffAngle = Math.atan2(Math.sin(want - P.face), Math.cos(want - P.face));
      P.face += attacking || charging ? diffAngle : diffAngle * Math.min(1, dt * 16);
    }
    if (attacking && P.fire <= 0) { basicAttack(); clicked = false; }
  }

  // Shots fly the same way everywhere; only real shots can hit monsters
  function updateShots(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.life -= dt;
      s.mesh.position.set(s.x, 1.5, s.z);
      let gone = s.life <= 0 || world.blocked(s.x, s.z, 0.1);
      if (!s.fake) {
        particles.burst(s.x, 1.5, s.z, skin.c2, 1, 1, s.size * 2);
        for (const e of [...enemies]) {
          if (gone) break;
          if (!s.hit.has(e) && dist(s, e) < e.r + s.size) {
            s.hit.add(e);
            damageEnemy(e, s.dmg);
            if (s.pierce-- <= 0) gone = true;
          }
        }
        // Versus: shots can hit the other player
        if (!gone && pvpOk() && !s.hit.has(remote) && dist(s, remote) < PLAYER_RADIUS + s.size) {
          s.hit.add(remote);
          hitPlayer(s.dmg);
          if (s.pierce-- <= 0) gone = true;
        }
      }
      if (gone) { scene.remove(s.mesh); shots.splice(i, 1); }
    }
  }

  // The host runs the monsters, their shots, pickups and waves
  function updateHost(dt) {
    const list = targets();
    // Everyone alive, hidden or not (used for spawning and cleanup)
    const present = [];
    if (!dead) present.push(P);
    if (remote && !remote.dead) present.push(remote);

    for (const e of enemies) {
      if (!list.length) break;
      // Chase whoever is closest
      let tgt = list[0];
      let d = dist(e, tgt);
      for (let i = 1; i < list.length; i++) {
        const other = dist(e, list[i]);
        if (other < d) { d = other; tgt = list[i]; }
      }
      d = d || 0.001;
      const zone = zoneAt(tgt);
      const tHome = !!zone;
      const dx = (tgt.x - e.x) / d, dz = (tgt.z - e.z) / d;
      const stop = e.kind === 'gunner' ? 14 : e.r + 0.7;
      if (d > stop && !(zone && d < zone.r + 4)) {
        const pace = e.slow > 0 ? 0.4 : 1;
        // If a rock is straight ahead, steer around it
        let heading = Math.atan2(dx, dz);
        for (const off of [0, 0.7, -0.7, 1.4, -1.4]) {
          const a = heading + off;
          if (!world.blocked(e.x + Math.sin(a) * 2, e.z + Math.cos(a) * 2, e.r)) { heading = a; break; }
        }
        world.move(e, Math.sin(heading) * e.speed * pace * dt, Math.cos(heading) * e.speed * pace * dt, e.r);
      }
      // Keep monsters from stacking on top of each other
      for (const o of enemies) {
        const gap = dist(e, o), min = (e.r + o.r) * 0.85;
        if (o !== e && gap < min && gap > 0.001) {
          e.x += ((e.x - o.x) / gap) * (min - gap) * 0.5;
          e.z += ((e.z - o.z) / gap) * (min - gap) * 0.5;
        }
      }
      world.collide(e, e.r);
      // Monsters cannot enter the houses or the shrines
      for (const zn of safeZones) {
        const hd = dist(e, zn), safe = zn.r + e.r;
        if (hd < safe && hd > 0.001) {
          e.x = zn.x + ((e.x - zn.x) / hd) * safe;
          e.z = zn.z + ((e.z - zn.z) / hd) * safe;
        }
      }
      e.group.position.set(e.x, 0, e.z);
      e.group.userData.animate(time + e.max);
      e.group.rotation.y = Math.atan2(dx, dz);
      e.hit = Math.max(0, e.hit - dt);
      e.slow = Math.max(0, (e.slow || 0) - dt);
      e.group.userData.body.scale.setScalar(e.hit > 0 ? 1.14 : 1);
      if (!tHome && d < e.r + 1) damagePlayer(tgt, e.dmg * diff.dmg * dt * 1.6);
      e.cd -= dt;
      if ((e.kind === 'gunner' || e.kind === 'boss') && e.cd <= 0 && d < 30 && !tHome) {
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

    // Monster shots can hit either player
    for (let i = enemyShots.length - 1; i >= 0; i--) {
      const s = enemyShots[i];
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.life -= dt;
      s.mesh.position.set(s.x, 1.3, s.z);
      let hit = false;
      for (const t of list) {
        if (dist(s, t) < 1) { damagePlayer(t, s.dmg * diff.dmg); hit = true; break; }
      }
      if (hit || s.life <= 0 || zoneAt(s)) { scene.remove(s.mesh); enemyShots.splice(i, 1); }
    }

    // Pickups: whoever touches one first gets it
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.life -= dt;
      p.mesh.rotation.y += dt * 3;
      let taken = false;
      for (const t of list) {
        if (dist(p, t) < 1.6) {
          if (t.self) applyPickup(p.type);
          else net?.send({ t: 'pick', type: p.type });
          taken = true;
          break;
        }
      }
      if (taken || p.life <= 0) { scene.remove(p.mesh); pickups.splice(i, 1); }
    }

    // Roaming monsters: keep the area around every player busy
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTimer = 0.35;
      const crowd = list.length > 1 ? 1.5 : 1;
      const target = Math.min(22 + wave * 3, 48) * crowd;
      for (const t of list) {
        if (zoneAt(t)) continue;
        const close = enemies.filter((e) => dist(t, e) < 60).length;
        for (let i = 0; i < Math.min(3, target - close); i++) {
          const roll = Math.random();
          spawnEnemy(wave > 2 && roll < 0.18 ? 'gunner' : roll < 0.45 ? 'runner' : 'grunt', t);
        }
      }
    }
    // Forget monsters that were left far behind everybody
    for (const e of [...enemies]) {
      if (e.kind !== 'boss' && present.length && present.every((t) => dist(t, e) > 110)) removeEnemy(e);
    }

    // Waves
    if (present.length) {
      nextWave -= dt;
      if (nextWave <= 0) { startWave(); nextWave = 30; }
    }
  }

  // ---------------- Guest: copies of the host's monsters ----------------
  function createProxy(id, kind, x, z) {
    const T = ENEMY_TYPES[kind];
    const group = buildEnemy(kind);
    group.position.set(x, 0, z);
    scene.add(group);
    const e = { ...T, id, kind, x, z, tx: x, tz: z, hp: 100, max: 100, group, material: group.userData.skinMat, hit: 0 };
    enemies.push(e);
    proxyById.set(id, e);
    return e;
  }

  function applySnapshot(m) {
    time = m.tm;
    wave = m.w;
    score = m.sc;
    kills = m.k;

    const seen = new Set();
    for (const [id, kindIndex, x, z, ratio, hit] of m.e) {
      const e = proxyById.get(id) || createProxy(id, KINDS[kindIndex], x, z);
      e.tx = x;
      e.tz = z;
      e.hp = ratio * 100;
      if (hit) e.hit = 0.1;
      seen.add(id);
    }
    for (const [id, e] of proxyById) {
      if (seen.has(id)) continue;
      proxyById.delete(id);
      removeEnemy(e);
    }

    // Monster projectiles
    while (foeMeshes.length < m.es.length) {
      const mesh = new THREE.Mesh(sphere, foeShotMat);
      mesh.scale.setScalar(0.3);
      scene.add(mesh);
      foeMeshes.push(mesh);
    }
    while (foeMeshes.length > m.es.length) scene.remove(foeMeshes.pop());
    m.es.forEach(([x, z], i) => foeMeshes[i].position.set(x, 1.3, z));

    // Pickups
    const present = new Set();
    for (const [id, typeIndex, x, z] of m.pk) {
      present.add(id);
      if (!pickMeshes.has(id)) {
        const mesh = new THREE.Mesh(gem, pickMats[PICKUP_TYPES[typeIndex]]);
        mesh.position.set(x, 1, z);
        scene.add(mesh);
        pickMeshes.set(id, mesh);
      }
    }
    for (const [id, mesh] of pickMeshes) {
      if (present.has(id)) continue;
      scene.remove(mesh);
      pickMeshes.delete(id);
    }
  }

  function updateProxies(dt) {
    const k = Math.min(1, dt * 14);
    for (const e of enemies) {
      const ox = e.x, oz = e.z;
      e.x += (e.tx - e.x) * k;
      e.z += (e.tz - e.z) * k;
      if (Math.hypot(e.x - ox, e.z - oz) > 0.003) e.group.rotation.y = Math.atan2(e.x - ox, e.z - oz);
      e.group.position.set(e.x, 0, e.z);
      e.group.userData.animate(time + e.id);
      e.hit = Math.max(0, e.hit - dt);
      e.group.userData.body.scale.setScalar(e.hit > 0 ? 1.14 : 1);
    }
    for (const mesh of pickMeshes.values()) mesh.rotation.y += dt * 3;
  }

  function updateEffects(dt) {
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
  }

  // ---------------- Network ----------------
  function snapshot() {
    return {
      t: 'snap', tm: +time.toFixed(2), w: wave, sc: score, k: kills,
      e: enemies.map((e) => [e.id, KINDS.indexOf(e.kind), +e.x.toFixed(1), +e.z.toFixed(1), +(e.hp / e.max).toFixed(2), e.hit > 0 ? 1 : 0]),
      es: enemyShots.map((s) => [+s.x.toFixed(1), +s.z.toFixed(1)]),
      pk: pickups.map((p) => [p.id, PICKUP_TYPES.indexOf(p.type), +p.x.toFixed(1), +p.z.toFixed(1)]),
    };
  }

  function syncNet(dt) {
    netTimer -= dt;
    if (netTimer <= 0) {
      netTimer = 0.05;
      net.send({
        t: 'p', x: +P.x.toFixed(2), z: +P.z.toFixed(2), v: +P.vis.toFixed(2), r: +P.rel.toFixed(2),
        a: P.swing > 0 || charging ? 1 : 0, h: Math.ceil(P.hp), H: P.max, l: P.lv, d: dead ? 1 : 0, g: ghost() ? 1 : 0, K: P.pk, M: P.mk, D: P.deaths,
      });
    }
    if (pvpOut > 0.001) { net.send({ t: 'pvp', v: +pvpOut.toFixed(2) }); pvpOut = 0; }
    if (!isHost) return;
    snapTimer -= dt;
    if (snapTimer <= 0) { snapTimer = 0.066; net.send(snapshot()); }
    hurtTimer -= dt;
    if (hurtTimer <= 0) {
      hurtTimer = 0.1;
      if (remoteHurt > 0) { net.send({ t: 'hurt', d: +remoteHurt.toFixed(2) }); remoteHurt = 0; }
    }
  }

  function onNet(m) {
    if (!m) return;
    switch (m.t) {
      case 'p': {
        if (!remote) break;
        remote.tx = m.x; remote.tz = m.z; remote.tvis = m.v; remote.trel = m.r;
        remote.swing = m.a; remote.hp = m.h; remote.max = m.H; remote.lv = m.l;
        remote.ghost = !!m.g;
        remote.pk = m.K | 0; remote.mk = m.M | 0; remote.deaths = m.D | 0;
        if (m.d && !remote.dead) {
          remote.dead = true;
          banner(remote.name + ' FELL', '#ff4fa3');
          if (!(versus && performance.now() / 1000 - lastPvpOut < 5)) feed(remote.name + ' was killed by monsters', '#ff9a4a');
          particles.burst(remote.x, 2, remote.z, remote.color, 50, 12, 1.4);
          checkMatchEnd();
        } else if (!m.d && remote.dead) {
          remote.dead = false;
          banner(remote.name + ' IS BACK', '#2dff8f');
        }
        break;
      }
      case 's': spawnShot(m.x, m.z, m.a, 0, m.sp, m.li, m.sz, 0, true); break;
      case 'dmg': {
        if (!isHost) break;
        const e = enemies.find((o) => o.id === m.id);
        if (e) damageEnemy(e, m.v, true);
        break;
      }
      case 'snap': if (isGuest) applySnapshot(m); break;
      case 'k': {
        if (!isGuest) break;
        // The killer gets all the coins, the partner a smaller share
        const mine = m.by === 1;
        if (mine) gainCoins(m.coin); else if (!versus) gainCoins(Math.round(m.coin * 0.3));
        if (mine) P.mk++;
        if (m.k === 'boss') feed((mine ? myName : remote?.name || 'PARTNER') + ' slayed the COLOSSUS', '#ffd24a');
        const bump = m.k === 'boss' ? 1 : 0.04;
        P.ult = Math.min(1, P.ult + (mine ? bump : bump / 2));
        ringEffect(m.x, m.z, (ENEMY_TYPES[m.k]?.r || 1) * 2.5, m.c);
        particles.burst(m.x, 1.5, m.z, m.c, m.k === 'boss' ? 90 : 18, 12, m.k === 'boss' ? 2 : 1);
        sound.boom(m.k === 'boss');
        break;
      }
      case 'hurt': hurt(m.d); break;
      case 'pvp':
        // Damage from the other player (versus). Houses and shrines protect.
        if (!versus || zoneAt(P)) break;
        lastPvp = performance.now() / 1000;
        hurt(m.v);
        break;
      case 'pk':
        P.pk++;
        gainCoins(400);   // killing a player pays much more than a monster
        feed(myName + ' killed ' + (remote?.name || 'ENEMY'), '#ffd24a');
        P.ult = Math.min(1, P.ult + 0.3);
        banner('YOU ELIMINATED ' + (remote?.name || 'THEM'), '#ffd24a');
        sound.level();
        break;
      case 'pick': applyPickup(m.type); break;
      case 'b': banner(m.x, m.c); break;
      case 'over': {
        if (finished) break;
        finished = true;
        ui.over({ ...m.s, lv: P.lv, you: 1 });
        break;
      }
      default: break;
    }
  }

  function onPartnerLeft() {
    if (finished) return;
    banner(isHost ? 'PARTNER LEFT' : 'HOST LEFT', '#ff4fa3');
    if (remote) {
      scene.remove(remote.model);
      disposeScene(remote.model);
      remote = null;
    }
    if (isGuest) {
      finished = true;
      ui.over({ time, sc: score, wave, lv: P.lv, kills, df: diff.n });
    } else {
      checkMatchEnd();
    }
  }

  function update(dt) {
    time += dt;
    for (const k of ['dash', 'dashTime', 'nova', 'q', 'shield', 'boostSpeed', 'boostPower', 'fire', 'hurt']) {
      P[k] = Math.max(0, P[k] - dt);
    }
    portalCool = Math.max(0, portalCool - dt);
    abilities.update(dt);
    if (charging) charge = Math.min(1, charge + dt * 1.1);

    if (!dead) { updatePlayer(dt); useRifts(); }
    updateShots(dt);
    if (isGuest) updateProxies(dt); else updateHost(dt);
    updateEffects(dt);
    if (net) syncNet(dt);

    if (limit > 0 && !isGuest && time >= limit) finishMatch('time');
    if (!dead && P.regen > 0) P.hp = Math.min(P.max, P.hp + P.regen * dt);
    if (dead && net && !finished) {
      respawn -= dt;
      if (respawn <= 0) revive();
    }
  }

  // The partner's body follows the last position that arrived, smoothed
  function renderRemote(dt, t) {
    if (!remote) return;
    const k = Math.min(1, dt * 12);
    const ox = remote.x, oz = remote.z;
    remote.x += (remote.tx - remote.x) * k;
    remote.z += (remote.tz - remote.z) * k;
    const step = Math.hypot(remote.x - ox, remote.z - oz);
    remote.stride += step * 1.15;
    remote.speedNow += ((dt > 0 ? step / dt : 0) - remote.speedNow) * Math.min(1, dt * 10);
    remote.vis += wrapAngle(remote.tvis - remote.vis) * Math.min(1, dt * 14);
    remote.rel += wrapAngle(remote.trel - remote.rel) * Math.min(1, dt * 10);
    remote.model.visible = !remote.dead;
    remote.model.position.set(remote.x, 0, remote.z);
    remote.model.rotation.y = remote.vis;
    remote.mark.position.y = 4.4 + Math.sin(t * 3) * 0.12;
    if (remote.ghost !== remote.ghostShown) {
      remote.ghostShown = remote.ghost;
      setGhost(remote.model, remote.ghost);
    }
    animateHero(remote.model, t, Math.min(1, remote.speedNow / peerHero.speed), remote.swing ? 0.6 : 0, remote.stride, remote.rel);
  }

  // Pillar of light shown while levelling up
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.8, 1.8, 18, 32, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x2dff8f, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  scene.add(pillar);

  // ---------------- Evolution ----------------
  // Stages unlock at levels 4, 8 and 12: more shards, a crown, then giant halos
  const evo = new THREE.Group();
  model.add(evo);
  const evoMats = [mat(skin.c1, 0.8), mat(skin.c2, 0.8)];
  let evoStage = -1, evoOrbit = null, evoHalo = null;

  function applyEvolution() {
    const stage = P.lv >= 12 ? 3 : P.lv >= 8 ? 2 : P.lv >= 4 ? 1 : 0;
    if (stage === evoStage) return;
    const evolved = evoStage >= 0;
    evoStage = stage;
    [...evo.children].forEach((c) => { evo.remove(c); disposeScene(c); });
    evoOrbit = new THREE.Group();
    evoHalo = new THREE.Group();
    evo.add(evoOrbit, evoHalo);
    if (stage >= 1) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), evoMats[i % 2]);
        shard.position.set(Math.cos(a) * 1.9, 1.5, Math.sin(a) * 1.9);
        shard.scale.y = 1.8;
        evoOrbit.add(shard);
      }
    }
    if (stage >= 2) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.6, 5), evoMats[0]);
        spike.position.set(Math.cos(a) * 0.36, 3.05, Math.sin(a) * 0.36);
        evo.add(spike);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.04, 8, 48), evoMats[1]);
      ring.position.y = 1;
      ring.rotation.x = Math.PI / 2;
      evoHalo.add(ring);
    }
    if (stage >= 3) {
      for (const s of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.06, 8, 48, Math.PI), evoMats[s > 0 ? 0 : 1]);
        wing.position.set(0, 2.2, -0.7);
        wing.rotation.set(0, 0, s > 0 ? -0.4 : Math.PI + 0.4);
        wing.rotation.z += s * 0.2;
        evo.add(wing);
      }
    }
    if (evolved) {
      banner('EVOLVED', skin.c1 === 0 ? '#fff' : '#' + skin.c1.toString(16).padStart(6, '0'));
      [5, 9, 13].forEach((r) => ringEffect(P.x, P.z, r, skin.c2));
      particles.burst(P.x, 2.5, P.z, skin.c1, 70, 15, 1.5);
      sound.level();
    }
  }

  function evoUpdate(t) {
    applyEvolution();
    const size = 1 + Math.min(P.lv, 16) * 0.02;
    model.userData.body.scale.setScalar(size);
    evo.scale.setScalar(size);
    if (evoOrbit) evoOrbit.rotation.y = t * 1.8;
    if (evoHalo) evoHalo.rotation.y = -t * 1.2;
  }

  // ---------------- Loop ----------------
  const clock = new THREE.Clock();
  let raf = 0;
  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  function loop() {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!paused && (!dead || net)) update(dt);

    const moving = paused ? 0 : Math.min(1, Math.hypot(P.vx, P.vz) / P.speed);
    model.position.set(P.x, 0, P.z);
    // The body turns smoothly toward the aim; the feet step while it turns
    const turnStep = wrapAngle(P.face - P.vis) * Math.min(1, dt * 18);
    P.vis += turnStep;
    if (!paused) P.stride += Math.abs(turnStep) * 2.2 * (1 - moving);
    const turning = dt > 0 ? Math.min(1, Math.abs(turnStep) / dt / 5) : 0;
    // Walking direction relative to the body (keeps the old value when standing still)
    if (P.vx * P.vx + P.vz * P.vz > 1) {
      const target = wrapAngle(Math.atan2(P.vx, P.vz) - P.vis);
      P.rel += wrapAngle(target - P.rel) * Math.min(1, dt * 14);
    }
    model.rotation.y = P.vis;
    model.visible = !dead;
    if (ghost() !== ghostShown) {
      ghostShown = ghost();
      setGhost(model, ghostShown);
    }
    evoUpdate(performance.now() / 1000);
    animateHero(model, performance.now() / 1000, Math.max(moving, turning * 0.7), P.swing > 0 || charging ? 0.6 : 0, P.stride, P.rel);
    renderRemote(dt, performance.now() / 1000);
    world.animate(performance.now() / 1000);
    const f = focus();
    particles.update(dt);
    weather.update(dt, performance.now() / 1000, f.x, f.z);
    lamp.position.set(f.x, 10, f.z + 3);
    levelGlow = Math.max(0, levelGlow - (paused ? 0 : dt));
    pillar.position.set(P.x, 9, P.z);
    pillar.material.opacity = Math.min(0.45, levelGlow * 0.6);
    pillar.scale.x = pillar.scale.z = 1 + (1.2 - levelGlow) * 0.7;
    pillar.visible = levelGlow > 0;
    trail.update(paused ? 0 : dt, P.x, P.z);
    const zoom = 1 - Math.sin((Math.min(levelGlow, 1.2) / 1.2) * Math.PI) * 0.12;
    camera.position.set(f.x, 27 * zoom, f.z + 20 * zoom);
    camera.lookAt(f.x, 0, f.z);
    if (!away) composer.render();

    hudTimer -= dt;
    if (hudTimer <= 0 && !away && (!dead || net)) { hudTimer = 0.08; sendHud(); drawMinimap(); if (mapOpen) drawFullMap(); }
  }
  let unlisten = net ? net.listen(onNet) : null;
  let unclose = net ? net.onClose(onPartnerLeft) : null;
  banner(net ? (versus ? 'VERSUS: MOST KILLS WINS' : 'FIGHT TOGETHER') : 'LEAVE HOME TO FIGHT', hero.css);

  // A friend joins a game that is already running (or comes back after leaving)
  function attach(link, info) {
    if (finished || remote || (net && net !== link)) return false;
    const first = !net;
    net = link;
    isHost = link.role === 'host';
    isGuest = !isHost;
    peerInfo = info;
    peerHero = HEROES[info.hero];
    peerSkin = peerHero.skins[info.skin] || peerHero.skins[0];
    peerShotMat.color.setHex(peerSkin.c1);
    makeRemote();
    if (first) {
      unlisten = net.listen(onNet);
      unclose = net.onClose(onPartnerLeft);
    }
    if (paused && manualPause) { paused = false; inputLock = true; }
    banner(remote.name + ' JOINED', '#2dff8f');
    sound.level();
    return true;
  }

  // The lobby can be opened on top of a running game: the world keeps going, the player hides
  function setAway(value) {
    if (value === away) return;
    if (value) {
      if (manualPause) togglePause();
      if (mapOpen) toggleMap();
    }
    away = value;
    inputLock = value;
    onBlur();
    if (!net) paused = value;
    sound.setMuted(value || userMuted);
  }
  recompute();
  loop();

  // ---------------- Cleanup ----------------
  function dispose() {
    cancelAnimationFrame(raf);
    unlisten?.();
    unclose?.();
    window.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('contextmenu', noMenu);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', resize);
    showStick(ui.jm, null);
    showStick(ui.ja, null);
    particles.dispose();
    trail.dispose();
    sound.dispose();
    bloom.dispose();
    composer.dispose();
    disposeScene(scene);
    [sphere, gem, shotMat, peerShotMat, foeShotMat, ...Object.values(pickMats)].forEach((o) => o.dispose());
    renderer.dispose();
    canvas.remove();
  }

  return {
    dispose,
    api: {
      dash, nova, q: skill, ult: ultimate,
      attack: (on) => { attackHeld = !!on; },
      auto: () => { autoAttack = !autoAttack; },
      pause: togglePause,
      buy,
      map: toggleMap,
      spectate: (i) => { spectateIdx = i; },
      attach,
      away: setAway,
      finish: () => { if (!isGuest) finishMatch('finish'); },
      setRoom: (code) => { roomCode = code || ''; },
      charge: (on) => { if (on) charging = true; else releaseHeavy(); },
    },
  };
}
