// =====================================================================
//  fx.js - glowing particles and synthesized sound effects
// =====================================================================
import * as THREE from 'three';

export function createParticles(scene, count = 500) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.3, 'rgba(255,255,255,.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(c);

  const materials = new Map();
  const material = (color) => {
    if (!materials.has(color)) {
      materials.set(color, new THREE.SpriteMaterial({ map: texture, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    }
    return materials.get(color);
  };

  const free = [];
  const live = [];
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(material(0xffffff));
    s.visible = false;
    scene.add(s);
    free.push(s);
  }

  function burst(x, y, z, color, amount = 10, speed = 8, size = 0.8) {
    for (let i = 0; i < amount && free.length; i++) {
      const s = free.pop();
      const a = Math.random() * Math.PI * 2;
      const v = (0.3 + Math.random() * 0.7) * speed;
      s.material = material(color);
      s.position.set(x, y, z);
      s.visible = true;
      s.userData = { vx: Math.cos(a) * v, vy: (Math.random() - 0.3) * v, vz: Math.sin(a) * v, t: 0, max: 0.25 + Math.random() * 0.45, size };
      live.push(s);
    }
  }

  function update(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i];
      const u = s.userData;
      u.t += dt;
      s.position.x += u.vx * dt;
      s.position.y += u.vy * dt;
      s.position.z += u.vz * dt;
      s.scale.setScalar(Math.max(0.01, u.size * (1 - u.t / u.max)));
      if (u.t >= u.max) {
        s.visible = false;
        live.splice(i, 1);
        free.push(s);
      }
    }
  }

  const dispose = () => { materials.forEach((m) => m.dispose()); texture.dispose(); };
  return { burst, update, dispose };
}

export function createSound() {
  let ctx;
  function play(freq, duration, type = 'square', volume = 0.03) {
    try {
      ctx = ctx || new AudioContext();
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.4), now + duration);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(now + duration);
    } catch { /* audio is optional */ }
  }
  const dispose = () => { ctx?.close(); };
  return { play, dispose };
}

// Soft pools of light left on the ground that fade out slowly
export function createLightTrail(scene, color, count = 70, life = 6) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(c);
  const geometry = new THREE.PlaneGeometry(16, 16);
  const pools = Array.from({ length: count }, () => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      map: texture, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, age: life };
  });
  let next = 0, lastX = Infinity, lastZ = Infinity;

  function update(dt, x, z) {
    if (Math.hypot(x - lastX, z - lastZ) > 3) {
      const p = pools[next];
      next = (next + 1) % count;
      p.age = 0;
      p.mesh.position.set(x, 0.08, z);
      p.mesh.visible = true;
      lastX = x;
      lastZ = z;
    }
    for (const p of pools) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      const fade = Math.max(0, 1 - p.age / life);
      p.mesh.material.opacity = 0.075 * fade * fade * Math.min(1, p.age * 3);
      if (fade <= 0) p.mesh.visible = false;
    }
  }

  const dispose = () => texture.dispose();
  return { update, dispose };
}
