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
