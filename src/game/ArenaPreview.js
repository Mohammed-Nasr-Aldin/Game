// =====================================================================
//  ArenaPreview.js - rotating 3D diorama of the selected arena
// =====================================================================
import * as THREE from 'three';
import { MAPS } from './config.js';
import { mat, disposeScene } from './models.js';
import { buildProp, floorTexture } from './world.js';
import { createWeather } from './weather.js';

export class ArenaPreview {
  constructor(el, idx) {
    this.el = el;
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(this.renderer.domElement);
    this.clock = new THREE.Clock();
    this.time = 0;
    this.set(idx);
    this.loop = this.loop.bind(this);
    this.loop();
  }

  set(idx) {
    if (this.scene) disposeScene(this.scene);
    const map = MAPS[idx];
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(map.sky, 0x101018, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.position.set(8, 20, 10);
    this.scene.add(sun);

    const island = new THREE.Group();
    this.scene.add(island);
    const tex = floorTexture(map, 2);
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(15, 12, 2, 48),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(map.floor).multiplyScalar(4), emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.6 }),
    );
    ground.position.y = -1;
    island.add(ground);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(15, 0.18, 8, 80), mat(map.glow[0], 1.5));
    rim.rotation.x = Math.PI / 2;
    island.add(rim);

    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const d = i % 2 ? 11.5 : 7.5;
      const prop = buildProp(map, map.glow[i % 3]);
      prop.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      prop.scale.setScalar(0.8 + (i % 3) * 0.25);
      island.add(prop);
    }
    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(1.6), mat(map.glow[1], 1.3));
    heart.position.y = 4;
    island.add(heart);

    this.island = island;
    this.heart = heart;
    this.weather = createWeather(this.scene, map, 260, 30);
  }

  loop() {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const far = w < h ? 52 : 38;
    this.camera.position.set(0, far * 0.6, far);
    this.camera.lookAt(0, 1, 0);
    this.island.rotation.y = this.time * 0.25;
    this.heart.position.y = 4 + Math.sin(this.time * 2) * 0.6;
    this.heart.rotation.y = this.time;
    this.weather.update(dt, this.time, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    disposeScene(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
