// =====================================================================
//  world.js - huge arena, solid colliders, crystals, dust, sanctuary
// =====================================================================
import * as THREE from 'three';
import { ARENA, HOME } from './config.js';
import { mat } from './models.js';

const CELL = 16;
const keyOf = (i, j) => i + ':' + j;

function seeded(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

export function floorTexture(map, repeat = ARENA / 16) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = map.line;
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    g.beginPath();
    g.moveTo(i * 128, 0); g.lineTo(i * 128, 512);
    g.moveTo(0, i * 128); g.lineTo(512, i * 128);
    g.stroke();
  }
  g.strokeStyle = map.rune;
  g.lineWidth = 4;
  for (const r of [130, 100, 36]) {
    g.beginPath();
    g.arc(256, 256, r, 0, Math.PI * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

// Parts of one prop, sized for a collider of radius 1 and height 5
function propParts(map) {
  if (map.prop === 'tree') {
    return [
      { geo: new THREE.CylinderGeometry(0.45, 1, 1, 7), y: 0.5, sy: 1, solid: true },
      { geo: new THREE.ConeGeometry(1.7, 0.55, 8), y: 0.85, sy: 1, glow: true },
      { geo: new THREE.ConeGeometry(1.25, 0.5, 8), y: 1.15, sy: 1, glow: true },
    ];
  }
  if (map.prop === 'spike') {
    return [
      { geo: new THREE.ConeGeometry(1, 1.4, 5), y: 0.7, sy: 1, solid: true },
      { geo: new THREE.TetrahedronGeometry(0.45), y: 1.65, sy: 0.4, glow: true },
    ];
  }
  return [
    { geo: new THREE.CylinderGeometry(0.75, 1, 1, 8), y: 0.5, sy: 1, solid: true },
    { geo: new THREE.OctahedronGeometry(0.4), y: 1.25, sy: 0.4, glow: true },
  ];
}

export function buildProp(map, color) {
  const group = new THREE.Group();
  const solid = mat(map.stone, 0.05);
  const glow = mat(color, map.prop === 'tree' ? 0.45 : 1.2);
  for (const part of propParts(map)) {
    const mesh = new THREE.Mesh(part.geo, part.solid ? solid : glow);
    mesh.position.y = part.y * 4;
    mesh.scale.set(1, part.sy * 4, 1);
    group.add(mesh);
  }
  return group;
}

export function buildWorld(scene, map) {
  const rand = seeded(map.id.length * 7919 + 13);
  const size = ARENA * 2;
  // Washed-out neon: pull each glow color toward gray so it is not blinding
  const calm = (c) => new THREE.Color(c).lerp(new THREE.Color(0x8a90a4), 0.4);
  const glowMats = map.glow.map((c) => mat(calm(c), 0.55));

  // Floor
  const tex = floorTexture(map);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(map.floor).multiplyScalar(3.5), emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.08, roughness: 0.8, metalness: 0.2 }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Walls with neon edges
  const stone = mat(map.stone, 0, 0.7, 0.4);
  for (const [x, z, w, d] of [[0, -ARENA - 1, size + 4, 2], [0, ARENA + 1, size + 4, 2], [-ARENA - 1, 0, 2, size], [ARENA + 1, 0, 2, size]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 6, d), stone);
    wall.position.set(x, 3, z);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d + 0.2), glowMats[1]);
    edge.position.set(x, 6.1, z);
    scene.add(wall, edge);
  }

  const obstacles = [];   // circles
  const boxes = [];       // rectangles (house walls)
  const hazards = [];

  const spot = (radius) => {
    for (let tries = 0; tries < 60; tries++) {
      const x = (rand() - 0.5) * (size - 24);
      const z = (rand() - 0.5) * (size - 24);
      if (Math.hypot(x - HOME.x, z - HOME.z) < HOME.r + radius + 14) continue;
      // Keep a wide gap between solid things so nobody gets wedged
      if (obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + radius + 7)) continue;
      return { x, z };
    }
    return null;
  };

  // Crystal pillars, drawn with instancing for speed
  for (let i = 0; i < 650; i++) {
    const r = 1.2 + rand() * 1.8;
    const p = spot(r);
    if (p) obstacles.push({ ...p, r, h: 3 + rand() * 5 });
  }
  const dummy = new THREE.Object3D();
  const instanced = (geometry, material, list, place) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((o, i) => {
      dummy.rotation.set(0, i, 0);
      place(o, dummy);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  // The visual base is exactly as wide as the collider
  const parts = propParts(map);
  const place = (part) => (o, d) => {
    d.position.set(o.x, o.h * part.y, o.z);
    d.scale.set(o.r, o.h * part.sy, o.r);
  };
  parts.filter((p) => p.solid).forEach((p) => instanced(p.geo, stone, obstacles, place(p)));
  glowMats.forEach((m, k) => {
    const list = obstacles.filter((_, i) => i % glowMats.length === k);
    parts.filter((p) => p.glow).forEach((p) => instanced(p.geo, m, list, place(p)));
    instanced(new THREE.TorusGeometry(1, 0.05, 6, 32), m, list, (o, d) => {
      d.position.set(o.x, 0.12, o.z);
      d.rotation.set(Math.PI / 2, 0, 0);
      d.scale.setScalar(o.r * 1.05);
    });
  });

  // Hazard pools
  const hazardMat = new THREE.MeshBasicMaterial({ color: map.glow[1], transparent: true, opacity: 0.12, depthWrite: false });
  for (let i = 0; i < 110; i++) {
    const r = 4 + rand() * 5;
    const p = spot(r);
    if (!p) continue;
    hazards.push({ ...p, r });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40), hazardMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, 0.06, p.z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 6, 64), glowMats[1]);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(p.x, 0.1, p.z);
    scene.add(disc, rim);
  }

  // Sanctuary: every wall is solid and the front is open
  const wallMat = mat(0x1d2340, 0, 0.8, 0.3);
  const addWall = (x, z, w, d) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 4.5, d), wallMat);
    m.position.set(x, 2.25, z);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.15, 0.2, d + 0.15), glowMats[0]);
    top.position.set(x, 4.6, z);
    scene.add(m, top);
    boxes.push({ x, z, hw: w / 2, hd: d / 2 });
  };
  addWall(HOME.x, HOME.z + 7, 16, 1.2);
  addWall(HOME.x - 8, HOME.z + 2, 1.2, 10);
  addWall(HOME.x + 8, HOME.z + 2, 1.2, 10);

  const spinners = [];
  const heart = new THREE.Mesh(new THREE.OctahedronGeometry(1.4), glowMats[2]);
  heart.position.set(HOME.x, 8, HOME.z + 7);
  heart.scale.y = 1.8;
  scene.add(heart);
  spinners.push(heart);
  for (const [r, m] of [[HOME.r, glowMats[0]], [HOME.r - 1.2, glowMats[2]]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.12, 8, 80), m);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(HOME.x, 0.12, HOME.z);
    scene.add(ring);
  }

  // Motes anchored to the ground across the whole arena, drifting gently
  const motes = [0, 1, 2].map((k) => {
    const pos = new Float32Array(4500 * 3);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = (rand() - 0.5) * size;
      pos[i + 1] = 0.25 + rand() * 1.8;
      pos[i + 2] = (rand() - 0.5) * size;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ color: map.glow[k], size: 0.2, transparent: true, opacity: 0.5, depthWrite: false }));
    scene.add(points);
    return points;
  });

  // Spatial grid so collision checks stay fast on a huge map
  const grid = new Map();
  for (const o of obstacles) {
    const k = keyOf(Math.floor(o.x / CELL), Math.floor(o.z / CELL));
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(o);
  }
  const near = (x, z) => {
    const out = [];
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) out.push(...(grid.get(keyOf(i, j)) || []));
    }
    return out;
  };

  // Push a circle (position o, radius r) out of every solid object
  function collide(o, r) {
    for (const b of near(o.x, o.z)) {
      const dx = o.x - b.x, dz = o.z - b.z;
      const d = Math.hypot(dx, dz) || 0.001;
      if (d < b.r + r) {
        o.x = b.x + (dx / d) * (b.r + r);
        o.z = b.z + (dz / d) * (b.r + r);
      }
    }
    for (const b of boxes) {
      const px = b.hw + r - Math.abs(o.x - b.x);
      const pz = b.hd + r - Math.abs(o.z - b.z);
      if (px > 0 && pz > 0) {
        if (px < pz) o.x += o.x < b.x ? -px : px;
        else o.z += o.z < b.z ? -pz : pz;
      }
    }
    o.x = Math.max(-ARENA + r, Math.min(ARENA - r, o.x));
    o.z = Math.max(-ARENA + r, Math.min(ARENA - r, o.z));
  }

  // Move in small steps so dashes and blinks cannot tunnel through walls
  function move(o, dx, dz, r) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.4));
    for (let i = 0; i < steps; i++) {
      o.x += dx / steps;
      o.z += dz / steps;
      collide(o, r);
    }
  }

  const blocked = (x, z, r) =>
    near(x, z).some((b) => Math.hypot(x - b.x, z - b.z) < b.r + r) ||
    boxes.some((b) => Math.abs(x - b.x) < b.hw + r && Math.abs(z - b.z) < b.hd + r);

  function animate(t) {
    spinners.forEach((s) => { s.rotation.y = t; });
    motes.forEach((m, i) => {
      m.position.set(Math.sin(t * 0.6 + i * 2) * 0.7, Math.sin(t * 1.1 + i) * 0.25, Math.cos(t * 0.5 + i * 2) * 0.7);
    });
    glowMats.forEach((m, i) => { m.emissiveIntensity = 0.55 + Math.sin(t * 2 + i * 2) * 0.2; });
    hazardMat.opacity = 0.11 + Math.sin(t * 3) * 0.03;
  }

  return { obstacles, hazards, collide, move, blocked, animate };
}
