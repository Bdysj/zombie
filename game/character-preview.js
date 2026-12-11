import { T, createCharacter3D, getPortrait3D, mat, glowMat, geometries, part, group } from './models3d-index.js';

const ASSETS = new URL('./assets/character-catalog/', import.meta.url);

async function loadJson(file) {
  const response = await fetch(new URL(file, ASSETS));
  if (!response.ok) throw new Error(`无法读取 ${file}`);
  return response.json();
}

export function loadPreviewCharacters() {
  return loadJson('characters.json');
}

export function characterPortrait(character) {
  const id = typeof character === 'string' ? character : character?.id;
  // Portraits are always baked from the live 3D model (render-to-texture); the legacy
  // 2D catalog portrait PNGs are intentionally never used.
  return id ? getPortrait3D(id) : '';
}

export class CharacterPreview {
  constructor(section) {
    this.section = section;
    this.name = section.querySelector('h3');
    this.canvas = section.querySelector('canvas');
    this.portrait = section.querySelector('img');
    this.status = section.querySelector('[role="status"]');
    this.actions = [...section.querySelectorAll('[data-preview-action]')];
    this.actionLabels = Object.fromEntries(
      this.actions.map((button) => [button.dataset.previewAction, button.textContent]),
    );
    this.character = null;
    this.meleeProfile = null;
    this.action = null;
    this.frame = 0;
    this.request = 0;
    this.model3d = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.turntable = null;
    this.pedestalRing = null;
    this.userYaw = 0;
    this.dragging = false;
    this.lastDragX = 0;
    this.startTime = 0;
    this.actionStart = 0;
    this.lastTick = 0;
    this.cameraFocus = new T.Vector3(0, 0.5, 0);
    this.cameraDist = 2.4;

    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion.addEventListener('change', () => {
      if (this.character && this.action) this.play(this.action);
    });

    for (const button of this.actions) {
      button.addEventListener('click', () => this.play(button.dataset.previewAction));
    }

    if (this.canvas) {
      this.canvas.style.cursor = 'grab';
      this.canvas.addEventListener('pointerdown', (e) => {
        this.dragging = true;
        this.lastDragX = e.clientX;
        this.canvas.style.cursor = 'grabbing';
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {}
      });
      this.canvas.addEventListener('pointermove', (e) => {
        if (!this.dragging) return;
        const dx = e.clientX - this.lastDragX;
        this.lastDragX = e.clientX;
        this.userYaw += dx * 0.014;
      });
      const stopDrag = () => {
        this.dragging = false;
        if (this.canvas) this.canvas.style.cursor = 'grab';
      };
      this.canvas.addEventListener('pointerup', stopDrag);
      this.canvas.addEventListener('pointercancel', stopDrag);
    }
  }

  ensureStage() {
    if (this.renderer !== null) return Boolean(this.renderer);
    if (!this.canvas || typeof document === 'undefined') {
      this.renderer = false;
      return false;
    }
    try {
      const renderer = new T.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      if ('outputColorSpace' in renderer && T.SRGBColorSpace) {
        renderer.outputColorSpace = T.SRGBColorSpace;
      }
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.14;

      const scene = new T.Scene();
      const hemi = new T.HemisphereLight(0xf3fff0, 0x1b3327, 1.35);
      const key = new T.DirectionalLight(0xfff2d2, 1.95);
      key.position.set(2.6, 4.2, 3.4);
      const rim = new T.DirectionalLight(0x74dcff, 1.05);
      rim.position.set(-2.8, 2.4, -2.5);
      const fill = new T.DirectionalLight(0xc2ffd0, 0.55);
      fill.position.set(-1.7, 1.1, 2.7);
      scene.add(hemi, key, rim, fill);

      const camera = new T.PerspectiveCamera(32, 1, 0.05, 50);

      const stageGroup = group();
      scene.add(stageGroup);

      // Subtle 3D diorama turntable disc
      const pedestal = group([0, -0.02, 0]);
      const disc = part(
        geometries.cyl,
        mat(0x1b3a2e, { roughness: 0.55, metalness: 0.18, opacity: 0.72, transparent: true }),
        [0, -0.018, 0],
        [0.48, 0.036, 0.48],
      );
      const rimRing = part(
        geometries.ring,
        glowMat(0x88f5b8, 0.9, 0.55),
        [0, 0.004, 0],
        [0.52, 0.52, 1],
        [-Math.PI * 0.5, 0, 0],
      );
      pedestal.add(disc, rimRing);
      stageGroup.add(pedestal);

      const turntable = group();
      stageGroup.add(turntable);

      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.pedestal = pedestal;
      this.pedestalRing = rimRing;
      this.turntable = turntable;
      return true;
    } catch {
      this.renderer = false;
      return false;
    }
  }

  resizeStage() {
    if (!this.renderer || !this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(180, Math.round(rect.width || this.canvas.width || 220));
    const h = Math.max(180, Math.round(rect.height || this.canvas.height || 220));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  mountCharacter(character) {
    if (!this.ensureStage()) return false;
    this.turntable.clear();
    const isPlant = character.category === 'plant';
    this.previewEntity = {
      id: 1,
      kind: isPlant ? character.id : undefined,
      type: !isPlant ? character.id : undefined,
      team: isPlant ? 'plants' : 'zombies',
      star: 3,
      hp: 100,
      maxHp: 100,
      shield: 100,
      maxShield: 100,
      direction: isPlant ? 1 : -1,
    };
    this.model3d = createCharacter3D(character.id, this.previewEntity);
    this.model3d.update?.({
      time: 0.25,
      visualTime: 0.25,
      dt: 0.016,
      action: 'idle',
      frame: 0.2,
      speed: 0,
      star: 3,
      hpRatio: 1,
      shieldRatio: 1,
      moving: false,
      attacking: false,
      casting: false,
      hiding: false,
      entity: this.previewEntity,
    });
    this.turntable.add(this.model3d.root);
    this.turntable.rotation.set(0, -0.42, 0);
    this.scene.updateMatrixWorld(true);

    const box = new T.Box3().setFromObject(this.model3d.root);
    const size = new T.Vector3();
    const center = new T.Vector3();
    if (box.isEmpty()) {
      center.set(0, 0.5, 0);
      size.set(0.7, 1.0, 0.7);
    } else {
      box.getSize(size);
      box.getCenter(center);
    }

    const maxDim = Math.max(0.42, size.x * 1.08, size.y * 1.12, size.z * 0.95);
    const halfFov = T.MathUtils.degToRad(this.camera.fov * 0.5);
    this.cameraDist = (maxDim * 0.66) / Math.tan(halfFov);
    this.cameraFocus.set(0, Math.max(0.14, center.y), 0);

    const footRadius = Math.max(0.38, Math.min(1.05, Math.max(size.x, size.z) * 0.68));
    this.pedestal.scale.set(footRadius / 0.48, 1, footRadius / 0.48);
    if (this.pedestalRing?.material?.color) {
      this.pedestalRing.material.color.setHex(isPlant ? 0x8ef5a8 : 0xb594ff);
      if (this.pedestalRing.material.emissive) {
        this.pedestalRing.material.emissive.setHex(isPlant ? 0x8ef5a8 : 0xb594ff);
      }
    }
    return true;
  }

  select(character, meleeProfile = null) {
    if (this.character === character) return;
    this.clear();
    this.character = character;
    this.meleeProfile = meleeProfile;
    this.userYaw = 0;
    this.name.textContent = character.name;
    this.section.hidden = false;

    const portraitUrl = characterPortrait(character);
    if (portraitUrl) {
      this.portrait.src = portraitUrl;
    }

    for (const button of this.actions) {
      const action = button.dataset.previewAction;
      const supported = character.clips
        ? Object.hasOwn(character.clips, action)
        : ['idle', 'walk', 'attack', 'death'].includes(action);
      button.hidden = !supported;
      button.textContent =
        action === 'attack' && meleeProfile
          ? '普攻'
          : character.actionLabels?.[action] ?? this.actionLabels[action];
    }

    if (this.mountCharacter(character)) {
      this.canvas.hidden = false;
      this.portrait.hidden = true;
      this.startTime = performance.now();
      this.play('idle');
    } else {
      this.canvas.hidden = true;
      this.portrait.hidden = !portraitUrl;
      if (!portraitUrl) this.setStatus('3D 预览不可用（WebGL 未启用）');
    }
  }

  clear() {
    if (!this.character) return;
    cancelAnimationFrame(this.frame);
    this.request += 1;
    this.character = null;
    this.action = null;
    this.model3d = null;
    if (this.turntable) this.turntable.clear();
    this.portrait.removeAttribute('src');
    this.canvas.hidden = true;
    this.section.hidden = true;
    this.setStatus('');
  }

  setStatus(message) {
    this.status.textContent = message;
    this.status.hidden = !message;
  }

  play(action) {
    const character = this.character;
    if (!character) return;
    if (character.clips && !Object.hasOwn(character.clips, action)) return;

    cancelAnimationFrame(this.frame);
    const request = ++this.request;
    this.action = action;
    for (const button of this.actions) {
      button.setAttribute('aria-pressed', String(button.dataset.previewAction === action));
    }

    if (!this.model3d && !this.mountCharacter(character)) return;

    this.setStatus('');
    this.canvas.hidden = false;
    this.portrait.hidden = true;
    this.resizeStage();

    const now0 = performance.now();
    this.actionStart = now0;
    this.lastTick = now0;
    const attackDuration = this.meleeProfile?.duration
      ? Math.max(0.75, this.meleeProfile.duration)
      : 1.15;
    const deathDuration = 1.1;

    // Reset armor visibility on replay
    this.model3d.setArmorVisible?.(true);

    const tick = (now) => {
      if (request !== this.request || !this.model3d || !this.renderer) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTick) / 1000));
      this.lastTick = now;

      const totalSec = (now - this.startTime) / 1000;
      const elapsed = (now - this.actionStart) / 1000;

      if (action === 'attack' && elapsed >= attackDuration * 2) {
        this.play('idle');
        return;
      }

      let frame = (elapsed * 1.1) % 1;
      if (action === 'attack') {
        frame = (elapsed % attackDuration) / attackDuration;
      } else if (action === 'death') {
        frame = Math.min(1, elapsed / deathDuration);
      } else if (action === 'walk') {
        frame = (elapsed * 1.4) % 1;
      }

      const reduced = this.reducedMotion.matches;
      this.model3d.update?.({
        time: totalSec,
        visualTime: reduced ? 0.25 : totalSec,
        dt,
        action,
        frame,
        speed: action === 'walk' ? 1.25 : 0,
        star: 3,
        hpRatio: action === 'death' ? 0 : 1,
        shieldRatio: 1,
        moving: action === 'walk',
        attacking: action === 'attack',
        casting: false,
        hiding: action === 'hide',
        dead: action === 'death',
        entity: this.previewEntity,
      });

      const autoSpin = reduced || this.dragging ? 0 : totalSec * 0.52;
      this.turntable.rotation.y = -0.44 + autoSpin + this.userYaw;

      this.camera.position.set(
        this.cameraFocus.x,
        this.cameraFocus.y + this.cameraDist * 0.22,
        this.cameraFocus.z + this.cameraDist,
      );
      this.camera.lookAt(this.cameraFocus);

      this.renderer.render(this.scene, this.camera);

      const deathDone = action === 'death' && elapsed >= deathDuration + 0.15 && reduced;
      if (!deathDone) {
        this.frame = requestAnimationFrame(tick);
      }
    };

    tick(now0);
  }
}
