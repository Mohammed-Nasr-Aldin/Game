// =====================================================================
//  abilities.js - a unique Q, E and R for every champion
// =====================================================================
import * as THREE from 'three';

export function createAbilities(ctx) {
  const { scene, P, enemies, world, particles, sound, skin, hero, model } = ctx;
  const tasks = [];   // running effects: { t, life, tick(dt, t), end() }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const nearest = (from, range, skip) => {
    let found = null, best = range;
    for (const e of enemies) {
      const d = dist(from, e);
      if (d < best && !skip?.has(e)) { best = d; found = e; }
    }
    return found;
  };

  // Run something over time; it stops with the game when paused
  const run = (life, tick, end) => tasks.push({ t: 0, life, tick, end });
  const later = (delay, fn) => run(delay, null, fn);

  const glow = (color, opacity = 0.9) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

  const spawn = (geometry, material, x, y, z) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  };
  const kill = (mesh) => {
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  };

  // Damage everything inside a circle, optionally pushing or slowing it
  function area(center, radius, damage, { push = 0, slow = 0 } = {}) {
    for (const e of [...enemies]) {
      const d = dist(center, e);
      if (d > radius + e.r) continue;
      if (slow) e.slow = slow;
      if (push && d > 0.01) world.move(e, ((e.x - center.x) / d) * push, ((e.z - center.z) / d) * push, e.r);
      ctx.damage(e, damage * ctx.power());
    }
  }

  // Jagged lightning line between two points
  function bolt(a, b, color) {
    const points = [];
    for (let i = 0; i <= 8; i++) {
      const k = i / 8;
      const jitter = i === 0 || i === 8 ? 0 : 1.2;
      points.push(new THREE.Vector3(
        a.x + (b.x - a.x) * k + (Math.random() - 0.5) * jitter,
        a.y + (b.y - a.y) * k + (Math.random() - 0.5) * jitter,
        a.z + (b.z - a.z) * k + (Math.random() - 0.5) * jitter,
      ));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const mesh = spawn(new THREE.TubeGeometry(curve, 24, 0.14, 5), glow(color), 0, 0, 0);
    run(0.22, (dt, t) => { mesh.material.opacity = 1 - t / 0.22; }, () => kill(mesh));
  }

  // A ground zone that lasts a while
  function zone(x, z, radius, color, life, onTick, onEnd) {
    const disc = spawn(new THREE.CircleGeometry(radius, 48), glow(color, 0.18), x, 0.15, z);
    const rim = spawn(new THREE.TorusGeometry(radius, 0.18, 8, 64), glow(color), x, 0.25, z);
    disc.rotation.x = rim.rotation.x = Math.PI / 2;
    let timer = 0;
    run(life, (dt, t) => {
      rim.rotation.z += dt * 3;
      disc.material.opacity = 0.14 + Math.sin(t * 9) * 0.06;
      timer -= dt;
      if (timer <= 0) { timer = 0.3; onTick({ x, z }); }
    }, () => { kill(disc); kill(rim); onEnd?.({ x, z }); });
  }

  // Something falls from the sky and explodes
  function strike(x, z, color, damage, radius, shape) {
    const geometry = shape === 'arrow' ? new THREE.ConeGeometry(0.25, 3, 6) : new THREE.CylinderGeometry(0.25, 0.6, 18, 8);
    const mesh = spawn(geometry, glow(color), x, shape === 'arrow' ? 18 : 9, z);
    if (shape === 'arrow') mesh.rotation.x = Math.PI;
    const life = shape === 'arrow' ? 0.35 : 0.2;
    run(life, (dt, t) => {
      if (shape === 'arrow') mesh.position.y = 18 * (1 - t / life);
      else mesh.material.opacity = 1 - t / life;
    }, () => {
      kill(mesh);
      ctx.ring(x, z, radius, color);
      particles.burst(x, 0.8, z, color, 10, 9, 1);
      area({ x, z }, radius, damage);
    });
  }

  const forward = () => ({ x: Math.sin(P.face), z: Math.cos(P.face) });

  // ---------------------------------------------------------------- ASTRAEL
  const astrael = {
    q() {
      const f = forward();
      particles.burst(P.x, 1.6, P.z, skin.c2, 30, 10, 1.2);
      ctx.movePlayer(f.x * 11, f.z * 11);
      area(P, 6, 45);
      ctx.ring(P.x, P.z, 6, skin.c1);
      sound.play(900, 0.2, 'sine', 0.05);
    },
    e() {
      const hit = new Set();
      let from = { x: P.x, z: P.z };
      const jump = (left) => {
        const target = nearest(from, 18, hit);
        if (!target || left <= 0) return;
        hit.add(target);
        const to = { x: target.x, z: target.z };
        bolt({ ...from, y: 1.8 }, { ...to, y: 1.8 }, skin.c1);
        ctx.damage(target, 55 * ctx.power());
        sound.play(1200 - left * 60, 0.08, 'sawtooth', 0.02);
        from = to;
        later(0.07, () => jump(left - 1));
      };
      jump(10);
    },
    r() {
      let timer = 0;
      run(3.5, (dt) => {
        timer -= dt;
        if (timer > 0) return;
        timer = 0.09;
        const pool = enemies.filter((e) => dist(P, e) < 30);
        const e = pool[Math.floor(Math.random() * pool.length)];
        const x = e ? e.x : P.x + (Math.random() - 0.5) * 30;
        const z = e ? e.z : P.z + (Math.random() - 0.5) * 30;
        strike(x, z, skin.c1, 70, 3.5);
        sound.play(150 + Math.random() * 100, 0.18, 'sawtooth', 0.03);
      });
    },
  };

  // ---------------------------------------------------------------- VULKARR
  const vulkarr = {
    q() {
      const f = forward();
      const hit = new Set();
      P.shield = Math.max(P.shield, 1.2);
      sound.play(120, 0.4, 'sawtooth', 0.06);
      run(0.4, (dt) => {
        ctx.movePlayer(f.x * 42 * dt, f.z * 42 * dt);
        particles.burst(P.x, 1, P.z, skin.c1, 6, 5, 1.4);
        for (const e of [...enemies]) {
          if (!hit.has(e) && dist(P, e) < e.r + 2.5) {
            hit.add(e);
            world.move(e, f.x * 7, f.z * 7, e.r);
            ctx.damage(e, 70 * ctx.power());
          }
        }
      });
    },
    e() {
      [5, 9, 13].forEach((radius, i) => later(i * 0.22, () => {
        ctx.ring(P.x, P.z, radius, i % 2 ? skin.c2 : skin.c1);
        area(P, radius, 38, { push: 2.5, slow: 1.5 });
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          particles.burst(P.x + Math.cos(a) * radius, 0.5, P.z + Math.sin(a) * radius, skin.c2, 3, 6, 1.1);
        }
        sound.play(90 - i * 12, 0.3, 'square', 0.06);
      }));
    },
    r() {
      P.shield = Math.max(P.shield, 7);
      model.scale.setScalar(1.6);
      const aura = spawn(new THREE.TorusGeometry(6, 0.35, 8, 64), glow(skin.c1), P.x, 1, P.z);
      aura.rotation.x = Math.PI / 2;
      let timer = 0;
      sound.play(70, 0.9, 'sawtooth', 0.08);
      run(7, (dt, t) => {
        aura.position.set(P.x, 0.8 + Math.sin(t * 8) * 0.3, P.z);
        aura.rotation.z += dt * 5;
        particles.burst(P.x, 1, P.z, skin.c2, 2, 12, 1.3);
        timer -= dt;
        if (timer <= 0) { timer = 0.25; area(P, 7, 24); }
      }, () => { model.scale.setScalar(1); kill(aura); });
    },
  };

  // ---------------------------------------------------------------- NYXARA
  const nyxara = {
    q() {
      const f = forward();
      particles.burst(P.x, 1.6, P.z, skin.c1, 25, 8, 1.2);
      ctx.movePlayer(-f.x * 9, -f.z * 9);
      for (let i = -4; i <= 4; i++) ctx.shoot(P.face + i * 0.13, 32, 55, 0.8, 0.3, 3);
      sound.play(520, 0.2, 'triangle', 0.05);
    },
    e() {
      const f = forward();
      const x = P.x + f.x * 12, z = P.z + f.z * 12;
      const orb = spawn(new THREE.IcosahedronGeometry(1.4, 1), glow(skin.c2), x, 2, z);
      zone(x, z, 9, skin.c1, 2.6, (c) => {
        for (const e of [...enemies]) {
          const d = dist(c, e);
          if (d < 14 && d > 1) world.move(e, ((c.x - e.x) / d) * 2.4, ((c.z - e.z) / d) * 2.4, e.r);
        }
        area(c, 9, 7, { slow: 0.5 });
        orb.scale.multiplyScalar(1.08);
        particles.burst(x, 2, z, skin.c1, 8, 6, 0.9);
      }, (c) => {
        kill(orb);
        area(c, 11, 110);
        ctx.ring(x, z, 11, skin.c2);
        particles.burst(x, 2, z, skin.c2, 60, 18, 1.8);
        sound.play(60, 0.5, 'sine', 0.1);
      });
    },
    r() {
      const f = forward();
      const x = P.x + f.x * 15, z = P.z + f.z * 15;
      let timer = 0;
      zone(x, z, 13, skin.c1, 3.5, () => {});
      run(3.5, (dt) => {
        timer -= dt;
        if (timer > 0) return;
        timer = 0.05;
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 13;
        strike(x + Math.cos(a) * d, z + Math.sin(a) * d, Math.random() < 0.5 ? skin.c1 : skin.c2, 45, 3, 'arrow');
        sound.play(700 + Math.random() * 300, 0.06, 'triangle', 0.015);
      });
    },
  };

  // ---------------------------------------------------------------- VERDYN
  const verdyn = {
    q() {
      P.hp = Math.min(P.max, P.hp + P.max * 0.45);
      area(P, 10, 20, { push: 8 });
      ctx.ring(P.x, P.z, 10, skin.c1);
      run(1, () => particles.burst(P.x + (Math.random() - 0.5) * 3, 0.5, P.z + (Math.random() - 0.5) * 3, skin.c1, 3, 4, 1));
      sound.play(440, 0.5, 'sine', 0.06);
    },
    e() {
      const x = P.x, z = P.z;
      const thorns = [];
      for (let i = 0; i < 34; i++) {
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 10;
        const t = spawn(new THREE.ConeGeometry(0.28, 2.4, 5), glow(i % 3 ? skin.c1 : skin.c2), x + Math.cos(a) * d, -1.3, z + Math.sin(a) * d);
        thorns.push(t);
      }
      run(6, (dt, t) => thorns.forEach((m, i) => {
        m.position.y = Math.min(1.1, -1.3 + t * 8) + Math.sin(t * 5 + i) * 0.15;
      }), () => thorns.forEach(kill));
      zone(x, z, 10, skin.c1, 6, (c) => area(c, 10, 11, { slow: 0.6 }));
      sound.play(200, 0.6, 'triangle', 0.05);
    },
    r() {
      const head = spawn(new THREE.ConeGeometry(1.1, 3, 6), glow(skin.c1), P.x, 3, P.z);
      const body = Array.from({ length: 14 }, (_, i) =>
        spawn(new THREE.IcosahedronGeometry(1 - i * 0.055, 0), glow(i % 2 ? skin.c1 : skin.c2), P.x, 3, P.z));
      const trail = [];
      const pos = { x: P.x, z: P.z };
      let heading = P.face, bite = 0;
      sound.play(100, 1.2, 'sawtooth', 0.07);
      run(9, (dt, t) => {
        const target = nearest(pos, 40) || P;
        const want = Math.atan2(target.x - pos.x, target.z - pos.z);
        heading += Math.atan2(Math.sin(want - heading), Math.cos(want - heading)) * Math.min(1, dt * 5);
        pos.x += Math.sin(heading) * 24 * dt;
        pos.z += Math.cos(heading) * 24 * dt;
        const y = 3 + Math.sin(t * 7) * 0.8;
        head.position.set(pos.x, y, pos.z);
        head.rotation.set(Math.PI / 2, 0, -heading);
        trail.unshift({ x: pos.x, y, z: pos.z });
        trail.length = Math.min(trail.length, 60);
        body.forEach((m, i) => {
          const p = trail[Math.min(trail.length - 1, (i + 1) * 3)];
          m.position.set(p.x, p.y, p.z);
        });
        bite -= dt;
        if (bite <= 0) { bite = 0.18; area(pos, 4.5, 32); }
      }, () => { kill(head); body.forEach(kill); });
    },
  };

  const kit = { astrael, vulkarr, nyxara, verdyn }[hero.id];

  function update(dt) {
    for (let i = tasks.length - 1; i >= 0; i--) {
      const task = tasks[i];
      task.t += dt;
      task.tick?.(dt, task.t);
      if (task.t >= task.life) {
        tasks.splice(tasks.indexOf(task), 1);
        task.end?.();
      }
    }
  }

  return { q: kit.q, e: kit.e, r: kit.r, update };
}
