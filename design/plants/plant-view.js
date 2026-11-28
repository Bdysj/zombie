import * as THREE from './vendor/three/three.module.js';

export class PeashooterView {
  constructor(host, config) {
    this.host = host;
    this.config = config;
    const css = getComputedStyle(document.documentElement);
    const color = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(color('--card', '#18291f'));
    this.camera = new THREE.OrthographicCamera(-7, 7, 3.4, -3.4, .1, 60);
    this.camera.position.set(0, 3.3, 15);
    this.camera.lookAt(0, -.1, 0);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    this.renderer.domElement.setAttribute('aria-label', 'Three.js豌豆射手单次攻击场景');
    this.renderer.domElement.setAttribute('role', 'img');
    host.append(this.renderer.domElement);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x34472b, 2.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(-4, 7, 6);
    this.scene.add(sun);
    this.materials = {};
    for (const [key, name, fallback] of [
      ['green', '--ok', '#91c65d'], ['light', '--accent', '#c6e78a'],
      ['dark', '--bg', '#0c1712'], ['gold', '--warn', '#edcf85'],
      ['gray', '--muted', '#a7b6a0'], ['soil', '--border', '#41583e'],
      ['white', '--text', '#eef3e2']
    ]) this.materials[key] = new THREE.MeshStandardMaterial({ color: color(name, fallback), roughness: .8 });
    const ball = () => new THREE.SphereGeometry(1, 20, 14);
    this.ballGeometry = ball();
    this.mesh = (geometry, material, parent, position, scale) => {
      const mesh = new THREE.Mesh(geometry, this.materials[material]);
      if (position) mesh.position.set(...position);
      if (scale) mesh.scale.set(...scale);
      parent.add(mesh);
      return mesh;
    };
    this.ball = (parent, material, position, scale) => this.mesh(this.ballGeometry, material, parent, position, scale);
    this.mesh(new THREE.BoxGeometry(14, .24, 4), 'soil', this.scene, [0, -2, 0]);
    this.plant = new THREE.Group();
    this.plant.position.x = -4.5;
    this.scene.add(this.plant);
    this.mesh(new THREE.CylinderGeometry(.11, .14, 1.7, 12), 'green', this.plant, [0, -.85, 0]);
    this.ball(this.plant, 'green', [-.4, -1.5, 0], [.65, .15, .38]).rotation.z = -.2;
    this.ball(this.plant, 'light', [.4, -1.55, 0], [.65, .15, .38]).rotation.z = .2;
    this.head = new THREE.Group();
    this.plant.add(this.head);
    this.ball(this.head, 'green', [0, .3, 0], [.65, .62, .6]);
    const muzzle = this.mesh(new THREE.CylinderGeometry(.3, .4, .65, 20), 'light', this.head, [.57, .3, 0]);
    muzzle.rotation.z = -Math.PI / 2;
    this.ball(this.head, 'dark', [.9, .3, .07], [.045, .23, .24]);
    this.ball(this.head, 'dark', [-.16, .55, .54], [.075, .09, .045]);
    this.crown = new THREE.Group();
    this.head.add(this.crown);
    for (let i = -1; i <= 1; i++) this.mesh(new THREE.ConeGeometry(.16, .38, 4), 'gold', this.crown, [i * .25, 1.1, 0]);
    this.target = new THREE.Group();
    this.target.position.x = 3.5;
    this.scene.add(this.target);
    this.mesh(new THREE.BoxGeometry(.65, 1.2, .45), 'soil', this.target, [0, -.55, 0]);
    this.ball(this.target, 'gray', [0, .5, 0], [.48, .55, .4]);
    for (const x of [-.2, .2]) {
      this.mesh(new THREE.CylinderGeometry(.11, .13, .65, 10), 'gray', this.target, [x, -1.5, 0]);
      this.ball(this.target, 'white', [x, .59, .36], [.12, .14, .065]);
      this.ball(this.target, 'dark', [x - .035, .59, .42], [.045, .06, .025]);
    }
    const arm = this.mesh(new THREE.CylinderGeometry(.1, .1, .85, 10), 'gray', this.target, [-.6, -.45, 0]);
    arm.rotation.z = -.8;
    this.projectile = this.ball(this.scene, 'light', [-3.5, .3, 0], [.16, .16, .16]);
    this.tracePoints = Array.from({ length: 49 }, (_, i) => new THREE.Vector3(-4.5 + i / 48 * 8, -1.82, .35));
    const traceGeometry = new THREE.BufferGeometry().setFromPoints(this.tracePoints);
    this.trace = new THREE.Line(traceGeometry, new THREE.LineBasicMaterial({ color: this.materials.gold.color }));
    this.scene.add(this.trace);
    this.pulse = this.ball(this.scene, 'gold', [-4.5, -1.8, .35], [.13, .13, .13]);
    this.ring = this.mesh(new THREE.TorusGeometry(1.2, .025, 6, 40), 'gold', this.scene, [3.5, -1.82, 0]);
    this.ring.rotation.x = Math.PI / 2;
    this.pod = new THREE.Group();
    this.pod.position.set(3.5, -1.8, .25);
    this.scene.add(this.pod);
    this.upper = new THREE.Group();
    this.pod.add(this.upper);
    this.ball(this.upper, 'light', [0, 0, 0], [1.15, .45, .7]);
    this.ball(this.upper, 'dark', [-.8, .14, .55], [.075, .1, .05]);
    this.lower = this.ball(this.pod, 'green', [0, .35, 0], [1.2, .35, .72]);
    this.mouth = this.ball(this.pod, 'dark', [0, .85, .07], [.96, .6, .6]);
    for (let i = -2; i <= 2; i++) {
      const tooth = this.mesh(new THREE.ConeGeometry(.1, .27, 3), 'white', this.upper, [i * .35, -.4, .45]);
      tooth.rotation.z = Math.PI;
    }
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }
  resize() {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    const aspect = width / height;
    this.camera.left = -3.4 * aspect;
    this.camera.right = 3.4 * aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.camera);
  }
  update(state) {
    const five = state.star === 5;
    const timing = this.config.fiveStarTrait.timelineSeconds;
    const reduced = state.systemReduced || state.userReduced;
    const impact = five ? timing.biteAndDealDamage : this.config.preview.normalDemoImpactSeconds;
    this.crown.visible = five;
    this.head.position.x = !reduced && state.t > 0 && state.t < .18 ? -.1 : 0;
    this.projectile.visible = !five && state.t > 0 && !state.hit;
    this.projectile.position.x = -3.5 + Math.min(1, state.t / impact) * 7;
    const traceVisible = five && state.t >= timing.undergroundTrace;
    this.trace.visible = traceVisible;
    const traceProgress = Math.min(1, state.t / timing.undergroundTrace);
    this.trace.geometry.setDrawRange(0, Math.max(2, Math.floor(49 * traceProgress)));
    this.pulse.visible = five && state.t > 0 && state.t < timing.emerge;
    this.pulse.position.x = -4.5 + traceProgress * 8;
    this.ring.visible = traceVisible && !state.hit;
    const staticResult = reduced && state.done;
    this.pod.visible = five && state.t >= timing.emerge && (state.t < timing.ready || staticResult);
    let rise = Math.min(1, Math.max(0, (state.t - timing.emerge) / .1));
    if (state.t >= timing.retract) rise = Math.max(0, (timing.ready - state.t) / (timing.ready - timing.retract));
    if (staticResult) rise = 1;
    this.pod.scale.y = Math.max(.001, rise);
    this.upper.position.y = state.hit ? 1.05 : 1.75;
    this.lower.position.y = state.hit ? .52 : .25;
    this.mouth.scale.y = state.hit ? .08 : .6;
    this.renderer.render(this.scene, this.camera);
  }
  dispose() {
    this.resizeObserver.disconnect();
    const geometries = new Set();
    const materials = new Set();
    this.scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) materials.add(object.material);
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
