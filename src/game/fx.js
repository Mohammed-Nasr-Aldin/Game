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

// ---------------------------------------------------------------------
//  Sound engine: layered effects, echo, and a music loop for each arena
// ---------------------------------------------------------------------
export function createSound() {
  let ctx, master, echo, noiseBuffer, musicTimer, muted = false;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new AudioContext();
    const compressor = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(compressor);
    compressor.connect(ctx.destination);

    echo = ctx.createDelay();
    echo.delayTime.value = 0.19;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    echo.connect(feedback);
    feedback.connect(echo);
    echo.connect(wet);
    wet.connect(master);

    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  // Smooth envelope so nothing clicks or sounds harsh
  function voice(source, { dur, vol, cutoff, at = 0, attack = 0.008, wet = false }) {
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const start = ctx.currentTime + at;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(vol, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    if (wet) gain.connect(echo);
    source.start(start);
    source.stop(start + dur + 0.05);
  }

  function tone(freq, end, dur, type, vol, opts = {}) {
    const osc = ctx.createOscillator();
    const start = ctx.currentTime + (opts.at || 0);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, end), start + dur);
    voice(osc, { dur, vol, cutoff: 4000, ...opts });
  }

  function noise(dur, vol, cutoff, opts = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    voice(src, { dur, vol, cutoff, ...opts });
  }

  const safe = (fn) => (...args) => {
    try { init(); if (!muted) fn(...args); } catch { /* audio is optional */ }
  };

  const SHOTS = {
    astrael: () => { tone(1500, 300, 0.09, 'sawtooth', 0.045, { cutoff: 3200 }); noise(0.05, 0.03, 6000); },
    vulkarr: () => { noise(0.16, 0.09, 900); tone(150, 50, 0.16, 'triangle', 0.09); },
    nyxara: () => { tone(500, 1300, 0.07, 'triangle', 0.05, { wet: true }); noise(0.08, 0.03, 2500); },
    verdyn: () => { tone(660, 880, 0.14, 'sine', 0.06, { wet: true }); tone(990, 1320, 0.1, 'sine', 0.025); },
  };

  let lastHit = 0;
  return {
    // Generic effect used by abilities
    play: safe((freq, dur, type = 'sine', vol = 0.04) => {
      tone(freq, freq * 0.45, dur * 1.3, type, vol * 1.4, { cutoff: 2600, wet: true });
      if (dur > 0.15) noise(dur, vol * 0.8, freq * 4);
    }),
    shot: safe((heroId) => SHOTS[heroId]?.()),
    hit: safe(() => {
      if (ctx.currentTime - lastHit < 0.05) return;
      lastHit = ctx.currentTime;
      noise(0.05, 0.05, 1800);
    }),
    boom: safe((big) => {
      tone(big ? 110 : 190, 35, big ? 0.8 : 0.22, 'sine', big ? 0.35 : 0.1);
      noise(big ? 0.7 : 0.16, big ? 0.2 : 0.05, big ? 700 : 1200, { wet: big });
    }),
    hurt: safe(() => { tone(220, 70, 0.25, 'square', 0.06, { cutoff: 900 }); }),
    level: safe(() => {
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.45, 'triangle', 0.09, { at: i * 0.08, wet: true }));
    }),
    music: safe((track) => {
      let step = 0;
      clearInterval(musicTimer);
      musicTimer = setInterval(() => {
        if (muted || ctx.state !== 'running') return;
        const root = track.notes[Math.floor(step / 16) % track.notes.length];
        if (step % 16 === 0) {
          for (const k of [1, 1.5, track.third]) {
            tone(root * 2 * k, root * 2 * k, track.beat * 16, 'sawtooth', 0.016, { cutoff: 700, attack: 0.8 });
          }
        }
        if (step % 4 === 0) tone(root, root * 0.98, track.beat * 3, 'triangle', 0.08, { cutoff: 500 });
        if (track.kick !== false && step % 8 === 0) tone(120, 40, 0.18, 'sine', 0.12);
        if (step % track.hat === 2) noise(0.04, 0.012, 9000);
        if (step % 6 === 3) tone(root * 8 * (step % 12 === 3 ? 1.5 : 1), root * 8, 0.3, 'sine', 0.018, { wet: true });
        step++;
      }, track.beat * 1000);
    }),
    toggle: () => { muted = !muted; },
    setMuted: (value) => { muted = !!value; },
    dispose: () => { clearInterval(musicTimer); ctx?.close(); ctx = null; },
  };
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
  const geometry = new THREE.PlaneGeometry(15, 15);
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
    if (Math.hypot(x - lastX, z - lastZ) > 2.5) {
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
      // Linear fade: the light dies out slowly over the full 10 seconds
      p.mesh.material.opacity = 0.1 * fade * Math.min(1, p.age * 3);
      if (fade <= 0) p.mesh.visible = false;
    }
  }

  const dispose = () => texture.dispose();
  return { update, dispose };
}
