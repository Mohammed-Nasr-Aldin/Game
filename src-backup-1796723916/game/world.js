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
