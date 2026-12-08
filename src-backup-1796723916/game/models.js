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
