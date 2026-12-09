// =====================================================================
//  models.js - champion and monster models with animations
// =====================================================================
import * as THREE from 'three';

export const mat = (color, glow = 0, metal = 0.6, rough = 0.35) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, metalness: metal, roughness: rough });

const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  ball: (r) => new THREE.SphereGeometry(r, 18, 14),
  oct: (r) => new THREE.OctahedronGeometry(r),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  cone: (r, h, s = 8) => new THREE.ConeGeometry(r, h, s),
  cyl: (a, b, h, s = 10) => new THREE.CylinderGeometry(a, b, h, s),
  torus: (r, t) => new THREE.TorusGeometry(r, t, 8, 48),
};

function add(parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------------
//  Champions (facing +Z)
// ---------------------------------------------------------------------
export function buildHero(hero, skinIndex = 0) {
  const skin = hero.skins[skinIndex] || hero.skins[0];
  const root = new THREE.Group();
  const body = group(root);

  const armor = mat(0x141a30, 0, 0.85, 0.3);
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0b04a, emissive: 0x3a2800, metalness: 0.95, roughness: 0.22 });
  const glowA = mat(skin.c1, 1.7, 0.2, 0.4);
  const glowB = mat(skin.c2, 1.5, 0.2, 0.4);

  const spin = [];   // rings that rotate
  const orbit = [];  // floating shards
  const wings = [];  // flapping blades

  // Torso, waist and chest core
  add(body, G.cyl(0.58, 0.34, 0.95, 8), armor, 0, 1.78, 0);
  add(body, G.cyl(0.36, 0.42, 0.35, 8), gold, 0, 1.18, 0);
  const core = add(body, G.ico(0.17), glowA, 0, 1.88, 0.52);
  add(body, G.torus(0.25, 0.035), gold, 0, 1.88, 0.5);
  add(body, G.box(0.1, 0.55, 0.06), glowB, 0, 1.45, 0.45);

  // Head, visor and neck guard
  add(body, G.ico(0.32, 1), armor, 0, 2.6, 0);
  add(body, G.box(0.38, 0.07, 0.12), glowA, 0, 2.62, 0.28);
  add(body, G.cyl(0.3, 0.42, 0.2, 8), gold, 0, 2.3, 0);

  // Limbs with pivots at the shoulder and hip
  const arm = (side) => {
    const p = group(body, side * 0.72, 2.12, 0);
    add(p, G.oct(0.34), gold, side * 0.04, 0.08, 0).scale.set(1.15, 0.8, 1.15);
    add(p, G.oct(0.14), glowB, side * 0.14, 0.36, 0);
    add(p, G.cyl(0.13, 0.11, 0.55), armor, 0, -0.3, 0);
    add(p, G.cyl(0.19, 0.13, 0.55), gold, 0, -0.78, 0);
    add(p, G.ball(0.14), glowA, 0, -1.1, 0);
    return p;
  };
  const leg = (side) => {
    const p = group(body, side * 0.27, 1.12, 0);
    p.rotation.order = 'YXZ';   // turn the leg first, then swing it
    add(p, G.cyl(0.19, 0.15, 0.55), armor, 0, -0.28, 0);
    add(p, G.oct(0.15), gold, 0, -0.55, 0.1);
    // The shin hangs from the knee so it can bend
    const shin = group(p, 0, -0.55, 0);
    add(shin, G.cyl(0.15, 0.2, 0.55), armor, 0, -0.23, 0);
    add(shin, G.box(0.3, 0.18, 0.5), gold, 0, -0.47, 0.08);
    add(shin, G.box(0.06, 0.4, 0.04), glowB, 0, -0.23, 0.19);
    p.userData.shin = shin;
    return p;
  };
  const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1);

  // Cape made of separate strips so it can wave
  const cape = [];
  for (let i = -2; i <= 2; i++) {
    const strip = group(body, i * 0.2, 2.15, -0.4);
    add(strip, G.box(0.19, 1.7 - Math.abs(i) * 0.15, 0.04), mat(skin.c2, 0.25), 0, -0.85, 0);
    add(strip, G.box(0.19, 0.09, 0.06), glowA, 0, -1.65 + Math.abs(i) * 0.15, 0);
    cape.push(strip);
  }

  const weapon = group(armR, 0, -1.1, 0.1);

  if (hero.style === 'mage') {
    add(weapon, G.cyl(0.05, 0.05, 2.4), gold, 0, 0.3, 0);
    add(weapon, G.oct(0.28), glowA, 0, 1.7, 0).scale.y = 1.6;
    spin.push(add(weapon, G.torus(0.42, 0.03), glowB, 0, 1.7, 0));
    add(body, G.cone(0.34, 0.7, 6), armor, 0, 3.02, -0.04, -0.2);
    spin.push(add(body, G.torus(0.62, 0.035), glowA, 0, 2.95, -0.2));
    for (let i = 0; i < 4; i++) orbit.push(add(body, G.oct(0.16), i % 2 ? glowA : glowB));
  } else if (hero.style === 'knight') {
    add(weapon, G.cyl(0.07, 0.07, 0.6), armor, 0, 0, 0);
    add(weapon, G.box(0.7, 0.14, 0.2), gold, 0, 0.35, 0);
    add(weapon, G.box(0.34, 2, 0.08), armor, 0, 1.4, 0);
    add(weapon, G.box(0.09, 1.95, 0.11), glowA, 0, 1.4, 0);
    add(weapon, G.cone(0.2, 0.45, 4), glowA, 0, 2.6, 0);
    for (const s of [-1, 1]) {
      add(body, G.cone(0.13, 0.85, 5), gold, s * 0.34, 3.0, 0, 0, 0, -s * 0.55);
      add(body, G.cone(0.2, 0.8, 4), gold, s * 0.95, 2.55, 0, 0, 0, -s * 0.8);
      add(body, G.cone(0.09, 0.5, 4), glowA, s * 1.15, 2.4, -0.2, 0, 0, -s * 1.1);
    }
    const shield = group(armL, -0.15, -0.75, 0.3);
    add(shield, G.cyl(0.62, 0.62, 0.12, 6), armor, 0, 0, 0, Math.PI / 2);
    add(shield, G.torus(0.62, 0.05), gold, 0, 0, 0.08);
    add(shield, G.oct(0.24), glowB, 0, 0, 0.14);
  } else if (hero.style === 'hunter') {
    add(weapon, new THREE.TorusGeometry(0.95, 0.06, 8, 32, Math.PI), gold, 0, 0, 0, 0, -Math.PI / 2, -Math.PI / 2);
    add(weapon, G.cyl(0.015, 0.015, 1.9), glowA, 0, 0, 0);
    add(body, G.cone(0.44, 0.65, 7), armor, 0, 2.92, -0.08, -0.25);
    for (const s of [-1, 1]) {
      const wing = group(body, s * 0.3, 2.15, -0.45);
      for (let i = 0; i < 6; i++) {
        const blade = add(wing, G.cone(0.1, 1.2 + i * 0.16, 4), i % 2 ? glowA : glowB,
          s * (0.4 + i * 0.28), 0.5 - i * 0.17, 0, 0, 0, -s * (0.7 + i * 0.2));
        blade.scale.z = 0.25;
      }
      wings.push({ g: wing, s });
    }
  } else {
    add(weapon, G.ico(0.3, 1), glowA, 0, -0.1, 0.25);
    spin.push(add(weapon, G.torus(0.45, 0.03), gold, 0, -0.1, 0.25));
    add(body, G.cone(0.72, 1.1, 10), mat(skin.c2, 0.18), 0, 0.85, 0).material.side = THREE.DoubleSide;
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 2.2;
      add(body, G.cone(0.08, 0.75, 4), i % 2 ? gold : glowA, Math.sin(a) * 0.75, 2.75 + Math.cos(a) * 0.55, -0.25, 0, 0, -a);
    }
    spin.push(add(body, G.torus(1.15, 0.04), glowB, 0, 1.9, -0.55));
    for (let i = 0; i < 6; i++) orbit.push(add(body, G.ico(0.13), i % 2 ? glowA : glowB));
  }

  // Ground aura
  const aura = group(root, 0, 0.08, 0);
  const flat = (r, t, m) => add(aura, G.torus(r, t), m, 0, 0, 0, Math.PI / 2);
  flat(1.35, 0.04, glowA);
  flat(1.0, 0.02, glowB);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(aura, G.oct(0.11), glowA, Math.cos(a) * 1.35, 0, Math.sin(a) * 1.35);
  }

  root.userData = { body, armL, armR, legL, legR, core, cape, spin, orbit, wings, aura, glowA, glowB, skin };
  return root;
}

// t = time, move = 0..1 walking amount, attack = 0..1 swing, stride = walk phase
export function animateHero(g, t, move, attack = 0, stride = t * 10, moveYaw = 0) {
  const u = g.userData;
  // moveYaw = walking direction relative to where the body faces.
  // Legs turn toward it, so strafing and backpedaling look natural.
  let rel = moveYaw, dir = 1;
  if (Math.abs(rel) > Math.PI / 2) { rel -= Math.sign(rel) * Math.PI; dir = -1; }
  const swing = Math.sin(stride) * 0.95 * move * dir;
  for (const [leg, sign] of [[u.legL, 1], [u.legR, -1]]) {
    const phase = stride + (sign > 0 ? 0 : Math.PI);
    leg.rotation.y = rel * 0.85 * move;
    leg.rotation.x = Math.sin(phase) * 0.95 * move * dir;
    // The knee bends while the leg swings forward, lifting the foot off the ground
    leg.userData.shin.rotation.x = Math.max(0, -Math.cos(phase) * dir) * 1.25 * move;
  }
  u.armL.rotation.x = -swing * 0.8 + Math.sin(t * 2) * 0.05;
  u.armL.rotation.z = -0.12;
  u.armR.rotation.x = attack > 0 ? -1.25 - attack * 0.4 : swing * 0.8;
  u.armR.rotation.z = 0.12;
  u.body.position.y = Math.abs(Math.cos(stride)) * 0.16 * move + Math.sin(t * 2) * 0.04;
  u.body.rotation.x = move * 0.13 * Math.cos(moveYaw);
  u.body.rotation.z = -move * 0.1 * Math.sin(moveYaw);
  u.core.scale.setScalar(1 + Math.sin(t * 5) * 0.25);
  u.cape.forEach((c, i) => { c.rotation.x = 0.12 + move * 0.7 + Math.sin(t * 4 + i * 0.7) * 0.09; });
  u.spin.forEach((s, i) => { s.rotation.x = Math.sin(t + i) * 0.4; s.rotation.y = t * (1 + i * 0.4); });
  u.orbit.forEach((o, i) => {
    const a = t * 1.6 + (i / u.orbit.length) * Math.PI * 2;
    o.position.set(Math.cos(a) * 1.25, 1.9 + Math.sin(a * 2) * 0.35, Math.sin(a) * 1.25);
    o.rotation.y = a * 2;
  });
  u.wings.forEach(({ g: w, s }) => { w.rotation.y = s * (0.25 + Math.sin(t * 3) * 0.25); });
  u.aura.rotation.y = t * 1.2;

  if (u.skin.prism) {
    const hue = (t * 0.12) % 1;
    for (const [m, h] of [[u.glowA, hue], [u.glowB, (hue + 0.35) % 1]]) {
      m.color.setHSL(h, 1, 0.58);
      m.emissive.setHSL(h, 1, 0.58);
    }
  }
}

// ---------------------------------------------------------------------
//  Monsters
// ---------------------------------------------------------------------
export function buildEnemy(kind) {
  const root = new THREE.Group();
  const body = group(root);
  let animate = () => {};
  let skinMat;

  if (kind === 'runner') {
    skinMat = mat(0xff2ea6, 0.5);
    const eye = mat(0xffffff, 1.5);
    add(body, G.oct(0.6), skinMat, 0, 0.75, 0).scale.set(0.95, 0.65, 1.5);
    add(body, G.ball(0.15), eye, 0, 0.82, 0.8);
    const legs = [];
    for (let i = 0; i < 6; i++) {
      const s = i % 2 ? 1 : -1;
      legs.push(add(body, G.cone(0.08, 1.1, 5), skinMat, s * 0.6, 0.45, (i >> 1) * 0.45 - 0.45, 0, 0, -s * 2.1));
    }
    for (let i = 0; i < 3; i++) add(body, G.cone(0.13, 0.5, 5), skinMat, 0, 1.15, -0.35 + i * 0.35);
    animate = (t) => legs.forEach((l, i) => { l.rotation.x = Math.sin(t * 18 + i * 2) * 0.5; });
  } else if (kind === 'gunner') {
    skinMat = mat(0x27c8ff, 0.5);
    add(body, G.oct(0.65), skinMat, 0, 1.6, 0).scale.set(0.8, 1.5, 0.8);
    add(body, G.ball(0.2), mat(0xffffff, 1.5), 0, 1.75, 0.55);
    const ring = add(body, G.torus(1.05, 0.06), skinMat, 0, 1.6, 0);
    const bits = [0, 1, 2].map(() => add(body, G.oct(0.22), skinMat));
    animate = (t) => {
      body.position.y = Math.sin(t * 3) * 0.25;
      ring.rotation.set(t * 2, t, 0);
      bits.forEach((b, i) => {
        const a = t * 2.5 + (i * Math.PI * 2) / 3;
        b.position.set(Math.cos(a) * 1.15, 1.6 + Math.sin(a * 2) * 0.3, Math.sin(a) * 1.15);
      });
    };
  } else if (kind === 'boss') {
    skinMat = mat(0xff2ea6, 0.35, 0.85, 0.25);
    const glow = mat(0xff2ea6, 1.8);
    add(body, G.ico(2.3), skinMat, 0, 3.4, 0);
    const heart = add(body, G.ico(1.2, 1), glow, 0, 3.4, 1.4);
    const rings = [0, 1, 2].map((i) => add(body, G.torus(3.2 + i * 0.5, 0.1), glow, 0, 3.4, 0, i, i, 0));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      add(body, G.cone(0.38, 2.2, 6), skinMat, Math.cos(a) * 2.6, 3.4, Math.sin(a) * 2.6, Math.sin(a) * 1.57, 0, -Math.cos(a) * 1.57);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(body, G.cone(0.28, 1.4, 6), glow, Math.cos(a), 5.9, Math.sin(a));
    }
    animate = (t) => {
      rings.forEach((r, i) => { r.rotation.x = t * (0.5 + i * 0.3); r.rotation.y = t * (0.9 - i * 0.2); });
      heart.scale.setScalar(1 + Math.sin(t * 4) * 0.1);
    };
  } else {
    skinMat = mat(0x8a4bff, 0.35, 0.8, 0.3);
    const glow = mat(0x2dff8f, 1.4);
    add(body, G.ico(1, 1), skinMat, 0, 1.5, 0).scale.set(1.1, 0.95, 0.9);
    add(body, G.ball(0.48), skinMat, 0, 2.55, 0.25);
    add(body, G.box(0.55, 0.12, 0.15), glow, 0, 2.6, 0.7);
    const fists = [-1, 1].map((s) => {
      add(body, G.cone(0.22, 0.9, 5), glow, s * 0.9, 2.45, 0, 0, 0, -s * 0.7);
      add(body, G.cyl(0.25, 0.32, 0.8), skinMat, s * 0.45, 0.45, 0);
      return add(body, G.ico(0.55), skinMat, s * 1.35, 1.1, 0.3);
    });
    animate = (t) => fists.forEach((f, i) => { f.position.z = 0.3 + Math.sin(t * 6 + i * Math.PI) * 0.45; });
  }

  root.userData = { body, animate, skinMat };
  return root;
}

export function disposeScene(scene) {
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); });
  });
}

// Floating name tag shown above a champion
export function makeLabel(text, color = '#ffffff') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.font = '700 58px Orbitron, Rajdhani, sans-serif';
  const width = Math.min(480, g.measureText(text).width + 56);
  const x = (512 - width) / 2;
  g.fillStyle = 'rgba(5,7,16,.72)';
  g.beginPath();
  g.roundRect(x, 24, width, 80, 24);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 66, 440);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(4.4, 1.1, 1);
  sprite.renderOrder = 20;
  return sprite;
}

// Quarter-transparent body: used while a player is hidden in a menu or on the map
export function setGhost(root, on) {
  const seen = new Set();
  root.traverse((o) => {
    if (o.isSprite) { o.material.opacity = on ? 0.45 : 1; return; }
    if (!o.material) return;
    for (const material of [].concat(o.material)) {
      if (seen.has(material)) continue;
      seen.add(material);
      material.transparent = on;
      material.opacity = on ? 0.25 : 1;
      material.depthWrite = !on;
      material.needsUpdate = true;
    }
  });
}
