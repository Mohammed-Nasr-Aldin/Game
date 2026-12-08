// =====================================================================
//  Preview.js - rotating, animated hero shown in the main menu
// =====================================================================
import * as THREE from 'three';
import { HEROES } from './config.js';
import { buildHero, animateHero, disposeScene } from './models.js';

export class Preview {
  constructor(el, idx, skin = 0) {
    this.el = el;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.camera.position.set(0, 2.8, 9.5);
    this.camera.lookAt(0, 1.7, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x202040, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2);
    key.position.set(3, 5, 6);
    this.scene.add(key);

    this.angle = 0;
    this.dragX = null;
    this.down = (e) => { this.dragX = e.clientX; };
    this.move = (e) => {
      if (this.dragX === null) return;
      this.angle += (e.clientX - this.dragX) * 0.012;
      this.dragX = e.clientX;
    };
    this.up = () => { this.dragX = null; };
    el.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);

    this.set(idx, skin);
    this.clock = new THREE.Clock();
    this.time = 0;
    this.loop = this.loop.bind(this);
    this.loop();
  }

  set(idx, skin = 0) {
    if (this.model) {
      this.scene.remove(this.model);
      disposeScene(this.model);
    }
    this.model = buildHero(HEROES[idx], skin);
    this.scene.add(this.model);
    this.intro = 0;
  }

  loop() {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    this.intro = Math.min(1, this.intro + dt * 2);

    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    if (this.dragX === null) this.angle += dt * 0.5;
    const ease = 1 - Math.pow(1 - this.intro, 3);
    this.model.rotation.y = this.angle + (1 - ease) * Math.PI * 2;
    this.model.scale.setScalar(0.4 + ease * 0.6);
    // Show off an attack pose every few seconds
    const attack = this.time % 4 > 3 ? Math.sin((this.time % 1) * Math.PI) : 0;
    animateHero(this.model, this.time, 0.15, attack);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.el.removeEventListener('pointerdown', this.down);
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    disposeScene(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
