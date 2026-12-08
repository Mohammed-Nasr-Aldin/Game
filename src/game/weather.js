// =====================================================================
//  weather.js - moving weather that belongs to the ground, not the screen
// =====================================================================
import * as THREE from 'three';

export function createWeather(scene, map, count = 700, box = 90) {
  const { rise, sway, size, colors } = map.weather;
  const layers = colors.map((color, k) => {
    const pos = new Float32Array(Math.floor(count / colors.length) * 3);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = (Math.random() - 0.5) * box;
      pos[i + 1] = Math.random() * 16;
      pos[i + 2] = (Math.random() - 0.5) * box;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.85, depthWrite: false }));
    points.frustumCulled = false;
    scene.add(points);
    return { geometry, pos, k };
  });

  // Keep every flake near the player by wrapping it, without dragging it along
  const wrap = (v, center) => center + ((((v - center + box / 2) % box) + box) % box) - box / 2;

  function update(dt, t, x, z) {
    for (const { geometry, pos, k } of layers) {
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] = wrap(pos[i] + Math.sin(t + i + k) * sway * dt, x);
        pos[i + 1] += rise * (1 + (i % 5) * 0.15) * dt;
        pos[i + 2] = wrap(pos[i + 2] + Math.cos(t * 0.8 + i) * sway * dt, z);
        if (pos[i + 1] > 16) pos[i + 1] = 0;
        if (pos[i + 1] < 0) pos[i + 1] = 16;
      }
      geometry.attributes.position.needsUpdate = true;
    }
  }

  return { update };
}
