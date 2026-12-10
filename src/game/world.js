// =====================================================================
//  world.js - huge arena, solid colliders, crystals, dust, sanctuary
// =====================================================================
import * as THREE from 'three';
import { ARENA, makeHomes } from './config.js';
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

export function buildWorld(scene, map, homeCount = 1, A = 285) {
  const HOMES = makeHomes(A);
  const density = (A / 285) * (A / 285);   // smaller arenas get proportionally fewer things
  const rand = seeded(map.id.length * 7919 + 13);
  const size = A * 2;
  // Washed-out neon: pull each glow color toward gray so it is not blinding
  const calm = (c) => new THREE.Color(c).lerp(new THREE.Color(0x8a90a4), 0.4);
  const glowMats = map.glow.map((c) => mat(calm(c), 0.55));

  // Floor
  const tex = floorTexture(map, A / 16);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(map.floor).multiplyScalar(3.5), emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.08, roughness: 0.8, metalness: 0.2 }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Walls with neon edges
  const stone = mat(map.stone, 0, 0.7, 0.4);
  for (const [x, z, w, d] of [[0, -A - 1, size + 4, 2], [0, A + 1, size + 4, 2], [-A - 1, 0, 2, size], [A + 1, 0, 2, size]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 6, d), stone);
    wall.position.set(x, 3, z);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d + 0.2), glowMats[1]);
    edge.position.set(x, 6.1, z);
    scene.add(wall, edge);
  }

  const obstacles = [];   // circles
  const boxes = [];       // rectangles (house walls)
  const hazards = [];

  const shrines = [];
  const spot = (radius) => {
    for (let tries = 0; tries < 60; tries++) {
      const x = (rand() - 0.5) * (size - 24);
      const z = (rand() - 0.5) * (size - 24);
      if (HOMES.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + radius + 14)) continue;
      if (shrines.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + radius + 6)) continue;
      // Keep a wide gap between solid things so nobody gets wedged
      if (obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + radius + 7)) continue;
      return { x, z };
    }
    return null;
  };

  // Crystal pillars, drawn with instancing for speed
  for (let i = 0; i < Math.round(650 * density); i++) {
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

  // Upgrade shrines: green circles, few and spread out. Standing inside one hides
  // you from monsters and ESC opens the shop.
  const shrineGlow = mat(calm(0x2dff8f), 0.8);
  const shrineDisc = new THREE.MeshBasicMaterial({ color: 0x2dff8f, transparent: true, opacity: 0.12, depthWrite: false });
  const shrineBeam = new THREE.MeshBasicMaterial({ color: 0x2dff8f, transparent: true, opacity: 0.1, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  const shrineSpin = [];
  for (let tries = 0; tries < 2500 && shrines.length < 30; tries++) {
    const p = spot(9);
    if (!p) continue;
    // Far from every other shrine so they are well distributed
    if (shrines.some((s) => Math.hypot(p.x - s.x, p.z - s.z) < 72)) continue;
    const shrine = { ...p, r: 4.5 };
    shrines.push(shrine);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(shrine.r, 40), shrineDisc);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, 0.07, p.z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(shrine.r, 0.14, 8, 64), shrineGlow);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(p.x, 0.12, p.z);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 26, 20, 1, true), shrineBeam);
    beam.position.set(p.x, 15, p.z);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1), shrineGlow);
    crystal.position.set(p.x, 2.6, p.z);
    crystal.scale.y = 1.7;
    scene.add(disc, rim, beam, crystal);
    shrineSpin.push(crystal);
  }

  // Hazard pools
  const hazardMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.16, depthWrite: false });
  const hazardRim = mat(0xff3030, 0.9);
  for (let i = 0; i < Math.round(110 * density); i++) {
    const r = 4 + rand() * 5;
    const p = spot(r);
    if (!p) continue;
    hazards.push({ ...p, r });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40), hazardMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, 0.06, p.z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.08, 6, 64), hazardRim);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(p.x, 0.1, p.z);
    scene.add(disc, rim);
  }

  // Space-time rifts: step in and you come out of another rift, never predictably
  const portals = [];
  const portalSpin = [];
  const riftColor = 0xb45bff;
  const riftRing = new THREE.MeshBasicMaterial({ color: riftColor, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const riftDisc = new THREE.MeshBasicMaterial({ color: 0x6a2fd0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
  const riftCount = Math.max(4, Math.round(12 * density));
  for (let tries = 0; tries < 800 && portals.length < riftCount; tries++) {
    const p = spot(3.6);
    if (!p) continue;
    if (portals.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < 60)) continue;
    if (shrines.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < 25)) continue;
    if (hazards.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < o.r + 8)) continue;
    const portal = { ...p, r: 3.4 };
    portals.push(portal);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(portal.r, 40), riftDisc);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, 0.12, p.z);
    const outer = new THREE.Mesh(new THREE.TorusGeometry(portal.r, 0.16, 8, 64), riftRing);
    outer.rotation.x = Math.PI / 2;
    outer.position.set(p.x, 0.25, p.z);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(portal.r * 0.55, 0.1, 8, 48), riftRing);
    inner.rotation.x = Math.PI / 2;
    inner.position.set(p.x, 0.3, p.z);
    const swirl = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), riftRing);
    swirl.position.set(p.x, 2.2, p.z);
    scene.add(disc, outer, inner, swirl);
    portalSpin.push({ outer, inner, swirl });
  }

  // Sanctuaries: every wall is solid and the front is open
  const wallMat = mat(0x1d2340, 0, 0.8, 0.3);
  const addWall = (x, z, width, depth) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 4.5, depth), wallMat);
    mesh.position.set(x, 2.25, z);
    const top = new THREE.Mesh(new THREE.BoxGeometry(width + 0.15, 0.2, depth + 0.15), glowMats[0]);
    top.position.set(x, 4.6, z);
    scene.add(mesh, top);
    boxes.push({ x, z, hw: width / 2, hd: depth / 2 });
  };

  const homes = HOMES.slice(0, homeCount);
  const spinners = [...shrineSpin];
  for (const home of homes) {
    // dir flips the house so its back wall always faces the arena edge
    addWall(home.x, home.z + 7 * home.dir, 16, 1.2);
    addWall(home.x - 8, home.z + 2 * home.dir, 1.2, 10);
    addWall(home.x + 8, home.z + 2 * home.dir, 1.2, 10);

    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(1.4), glowMats[2]);
    heart.position.set(home.x, 8, home.z + 7 * home.dir);
    heart.scale.y = 1.8;
    scene.add(heart);
    spinners.push(heart);
    for (const [r, material] of [[home.r, glowMats[0]], [home.r - 1.2, glowMats[2]]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.12, 8, 80), material);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(home.x, 0.12, home.z);
      scene.add(ring);
    }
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
    o.x = Math.max(-A + r, Math.min(A - r, o.x));
    o.z = Math.max(-A + r, Math.min(A - r, o.z));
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
    portalSpin.forEach((p, i) => {
      p.outer.rotation.z = t * 1.4 + i;
      p.inner.rotation.z = -t * 2.2;
      p.swirl.rotation.y = t * 3;
      p.swirl.position.y = 2.2 + Math.sin(t * 2 + i) * 0.4;
    });
    motes.forEach((m, i) => {
      m.position.set(Math.sin(t * 0.6 + i * 2) * 0.7, Math.sin(t * 1.1 + i) * 0.25, Math.cos(t * 0.5 + i * 2) * 0.7);
    });
    glowMats.forEach((m, i) => { m.emissiveIntensity = 0.55 + Math.sin(t * 2 + i * 2) * 0.2; });
    hazardMat.opacity = 0.11 + Math.sin(t * 3) * 0.03;
  }

  return { obstacles, hazards, shrines, portals, arena: A, homes, collide, move, blocked, animate };
}
