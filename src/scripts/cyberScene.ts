import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import gsap from 'gsap';
import { WORLDS, asset, type TrackId, type WorldConfig, type WorldId } from '../data/tracks';
import { createPostPipeline } from './postprocess';
import { MusicVideoEngine } from './audioEngine';
import {
  createFloatingParticles,
  createNeonPortalScreen,
  createVolumetricShafts,
  createWetFloor,
  prepareBlenderModel,
  type PortalScreenRig,
} from './worldHelpers';

interface SectorRuntime {
  config: WorldConfig;
  group: THREE.Group;
  screen: PortalScreenRig;
  particlesMat: THREE.ShaderMaterial;
  extraLights: THREE.PointLight[];
  animatedGroup?: THREE.Object3D;
}

function createSoftBackdropPlane(texture: THREE.Texture, w: number, h: number, tintHex: string): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMap: { value: texture },
      uTint: { value: new THREE.Color(tintHex) },
      uOpacity: { value: 0.72 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        float edgeX = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
        float edgeY = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
        float mask = clamp(edgeX * edgeY, 0.0, 1.0);
        vec3 col = mix(tex.rgb, tex.rgb * uTint * 1.45, 0.42);
        gl_FragColor = vec4(max(col, 0.0), mask * uOpacity);
      }
    `,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

function createCyberStreetPylons(accentHex: string, secondaryHex: string): THREE.Group {
  const group = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x0d111c, roughness: 0.35, metalness: 0.85 });
  const neonA = new THREE.MeshBasicMaterial({ color: new THREE.Color(accentHex).multiplyScalar(1.7), toneMapped: false });
  const neonB = new THREE.MeshBasicMaterial({ color: new THREE.Color(secondaryHex).multiplyScalar(1.6), toneMapped: false });

  const positions = [
    [-7.4, 2.2],
    [7.4, 2.2],
    [-8.8, -4.5],
    [8.8, -4.5],
  ];

  positions.forEach(([x, z], idx) => {
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 6.2, 0.16), darkMetal);
    pole.position.set(x, 3.1, z);
    group.add(pole);

    const armDir = x < 0 ? 1 : -1;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.12), darkMetal);
    arm.position.set(x + armDir * 0.75, 6.05, z);
    group.add(arm);

    const tube = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.06, 0.08),
      idx % 2 === 0 ? neonA : neonB
    );
    tube.position.set(x + armDir * 0.9, 5.96, z);
    group.add(tube);

    const verticalStrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 3.2, 0.04), idx % 2 === 0 ? neonB : neonA);
    verticalStrip.position.set(x + armDir * 0.09, 2.4, z + 0.09);
    group.add(verticalStrip);
  });

  return group;
}

export function initCyberMusicExperience(): () => void {
  const canvas = document.getElementById('webgl-canvas') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const initialCfg = WORLDS.home;
  scene.background = new THREE.Color(initialCfg.fogHex);
  scene.fog = new THREE.FogExp2(initialCfg.fogHex, initialCfg.fogDensity);

  const camera = new THREE.PerspectiveCamera(
    initialCfg.fov,
    window.innerWidth / window.innerHeight,
    0.1,
    180
  );

  const cameraRig = {
    basePos: new THREE.Vector3(
      initialCfg.sectorOrigin[0] + initialCfg.cameraOffset[0],
      initialCfg.sectorOrigin[1] + initialCfg.cameraOffset[1],
      initialCfg.sectorOrigin[2] + initialCfg.cameraOffset[2]
    ),
    lookAt: new THREE.Vector3(
      initialCfg.sectorOrigin[0] + initialCfg.lookAtOffset[0],
      initialCfg.sectorOrigin[1] + initialCfg.lookAtOffset[1],
      initialCfg.sectorOrigin[2] + initialCfg.lookAtOffset[2]
    ),
  };
  camera.position.copy(cameraRig.basePos);
  camera.lookAt(cameraRig.lookAt);

  // Global cinematic ambient + key fill
  const ambientLight = new THREE.AmbientLight(0x1b233a, 1.35);
  scene.add(ambientLight);
  const hemiLight = new THREE.HemisphereLight(0x4663a8, 0x070811, 0.9);
  scene.add(hemiLight);

  const post = createPostPipeline(renderer, scene, camera);
  const audioEngine = new MusicVideoEngine();
  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();

  const ruinasTex = texLoader.load(asset('/textures/ruinas.png'));
  ruinasTex.colorSpace = THREE.SRGBColorSpace;

  const sectors = new Map<WorldId, SectorRuntime>();

  const buildSector = (cfg: WorldConfig): SectorRuntime => {
    const group = new THREE.Group();
    group.position.set(...cfg.sectorOrigin);
    scene.add(group);

    // Wet reflective floor
    const floor = createWetFloor(48, 52, cfg.accentHex, cfg.id === 'home');
    group.add(floor);

    // Glowing 3D video portal screen
    const texKey: TrackId = cfg.id === 'home' ? audioEngine.getActiveTrackId() : cfg.id;
    const screen = createNeonPortalScreen(
      audioEngine.getTexture(texKey),
      cfg.screenSize,
      cfg.accentHex,
      cfg.secondaryHex
    );
    screen.group.position.set(...cfg.screenOffset);
    group.add(screen.group);

    // Volumetric light shafts
    const shafts = createVolumetricShafts(5, cfg.accentHex, 18, 13);
    shafts.position.set(0, 0, -2.2);
    group.add(shafts);

    // Atmospheric particles
    const { points, material: particlesMat } = createFloatingParticles(
      260,
      cfg.accentHex,
      cfg.secondaryHex,
      [26, 9, 24]
    );
    group.add(points);

    // Cyberpunk edge lighting
    const keySpot = new THREE.PointLight(cfg.accentHex, 26, 36, 1.5);
    keySpot.position.set(-7, 6.5, 4);
    const fillSpot = new THREE.PointLight(cfg.secondaryHex, 22, 36, 1.5);
    fillSpot.position.set(7, 5.8, 3);
    group.add(keySpot, fillSpot);

    const runtime: SectorRuntime = {
      config: cfg,
      group,
      screen,
      particlesMat,
      extraLights: [keySpot, fillSpot],
    };

    if (cfg.id === 'home') {
      // Street pylons + dramatic ruinas.png monolith backdrop behind portal
      group.add(createCyberStreetPylons(cfg.accentHex, cfg.secondaryHex));
      const ruinasPlane = createSoftBackdropPlane(ruinasTex, 26, 16, cfg.accentHex);
      ruinasPlane.position.set(0, 6.4, -10.5);
      group.add(ruinasPlane);
    }

    if (cfg.id === 'musica3') {
      // Dramatic volumetric ruins behind the neon flora
      const ruinasBackdrop = createSoftBackdropPlane(ruinasTex, 28, 17, cfg.secondaryHex);
      ruinasBackdrop.position.set(0, 6.8, -11.5);
      group.add(ruinasBackdrop);
    }

    return runtime;
  };

  (Object.values(WORLDS) as WorldConfig[]).forEach((cfg) => {
    sectors.set(cfg.id, buildSector(cfg));
  });

  // Load real Blender3D GLB assets into Música 1, Música 2, Música 3
  const modelSpecs: Array<{
    worldId: TrackId;
    url: string;
    setup: (raw: THREE.Object3D, sector: SectorRuntime) => void;
  }> = [
    {
      worldId: 'musica1',
      url: asset('/models/japan-house.glb'),
      setup(raw, sector) {
        const model = prepareBlenderModel(raw, {
          targetWidth: 22,
          accentHex: '#00f0ff',
          secondaryHex: '#ff007f',
          emissiveKeywords: ['lamp', 'lantern', 'emission', 'light', 'head'],
          focusRange: { maxAbsX: 28, minZ: -38, maxZ: 26 },
        });
        model.position.set(0, 0, -2.5);
        sector.group.add(model);
      },
    },
    {
      worldId: 'musica2',
      url: asset('/models/forest-landscape.glb'),
      setup(raw, sector) {
        const model = prepareBlenderModel(raw, {
          targetWidth: 24,
          accentHex: '#38bdf8',
          secondaryHex: '#f97316',
          emissiveKeywords: ['deer', 'leaf', 'leaves'],
        });
        model.position.set(0, 0, -1.5);
        sector.group.add(model);
      },
    },
    {
      worldId: 'musica3',
      url: asset('/models/flower-scattering.glb'),
      setup(raw, sector) {
        // Create mirrored glowing botanical clusters flanking the crimson stage
        const leftCluster = prepareBlenderModel(raw, {
          targetWidth: 6.8,
          accentHex: '#ff1e8a',
          secondaryHex: '#a855f7',
          emissiveKeywords: ['bluebell', 'flower', 'leaf', 'branch', 'plane'],
        });
        leftCluster.position.set(-6.4, 0.4, 0.2);
        leftCluster.rotation.y = 0.55;

        const rightCluster = leftCluster.clone();
        rightCluster.position.set(6.4, 0.4, 0.2);
        rightCluster.rotation.y = -0.55;

        const floatGroup = new THREE.Group();
        floatGroup.add(leftCluster, rightCluster);
        sector.group.add(floatGroup);
        sector.animatedGroup = floatGroup;
      },
    },
  ];

  let loadedCount = 0;
  const totalModels = modelSpecs.length;
  const preloaderCountEl = document.getElementById('preloader-count');
  const preloaderEl = document.getElementById('preloader');

  const progressObj = { val: 0 };
  const finishPreloader = () => {
    gsap.to(progressObj, {
      val: 100,
      duration: 0.75,
      ease: 'power2.out',
      onUpdate: () => {
        if (preloaderCountEl) {
          preloaderCountEl.textContent = String(Math.round(progressObj.val)).padStart(3, '0');
        }
      },
      onComplete: () => {
        preloaderEl?.classList.add('is-hidden');
        audioEngine.startInitialPreview();
        revealStageText('home');
      },
    });
  };

  gsap.to(progressObj, {
    val: 82,
    duration: 1.1,
    ease: 'power2.out',
    onUpdate: () => {
      if (preloaderCountEl) {
        preloaderCountEl.textContent = String(Math.round(progressObj.val)).padStart(3, '0');
      }
    },
  });

  Promise.allSettled(
    modelSpecs.map(
      (spec) =>
        new Promise<void>((resolve) => {
          gltfLoader.load(
            spec.url,
            (gltf) => {
              const sector = sectors.get(spec.worldId);
              if (sector) spec.setup(gltf.scene, sector);
              loadedCount++;
              resolve();
            },
            undefined,
            () => {
              loadedCount++;
              resolve();
            }
          );
        })
    )
  ).then(() => {
    if (loadedCount >= totalModels) finishPreloader();
  });

  // Safety fallback so preloader always completes smoothly
  window.setTimeout(() => {
    if (preloaderEl && !preloaderEl.classList.contains('is-hidden')) {
      finishPreloader();
    }
  }, 3200);

  // DOM HUD references
  const homeHeroEl = document.getElementById('home-hero-overlay');
  const statusPillEl = document.getElementById('status-pill');
  const deckTitleEl = document.getElementById('deck-track-title');
  const deckGenreEl = document.getElementById('deck-track-genre');
  const blenderSourceEl = document.getElementById('rail-blender-source');
  const playBtnEl = document.getElementById('deck-play-btn');
  const audioBtnEl = document.getElementById('audio-toggle-btn');
  const scrubberEl = document.getElementById('deck-scrubber') as HTMLInputElement | null;
  const timeCurrentEl = document.getElementById('time-current');
  const timeDurationEl = document.getElementById('time-duration');
  const eqBars = Array.from(document.querySelectorAll<HTMLElement>('.eq-bar'));
  const navButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-world]'));

  let currentWorld: WorldId = 'home';
  let activeTimeline: gsap.core.Timeline | null = null;
  let hasInteractedForAudio = false;

  const formatTime = (sec: number): string => {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  function updateCssPalette(cfg: WorldConfig): void {
    const root = document.documentElement;
    root.style.setProperty('--accent', cfg.accentHex);
    root.style.setProperty('--secondary', cfg.secondaryHex);
  }

  function revealStageText(worldId: WorldId): void {
    if (homeHeroEl) {
      gsap.to(homeHeroEl, {
        autoAlpha: worldId === 'home' ? 1 : 0,
        duration: 0.55,
        ease: 'power2.out',
      });
    }
  }

  function updateHudState(worldId: WorldId): void {
    const cfg = WORLDS[worldId];
    const activeTrackCfg = worldId === 'home' ? WORLDS[audioEngine.getActiveTrackId()] : cfg;

    navButtons.forEach((btn) => {
      const target = btn.dataset.world;
      btn.classList.toggle('is-active', target === worldId);
    });

    if (statusPillEl) statusPillEl.textContent = cfg.code;
    if (deckTitleEl) deckTitleEl.textContent = activeTrackCfg.title;
    if (deckGenreEl) deckGenreEl.textContent = activeTrackCfg.genre;
    if (blenderSourceEl) blenderSourceEl.textContent = cfg.blenderSource;
  }

  function syncAudioUi(): void {
    const muted = audioEngine.isMuted();
    if (audioBtnEl) {
      audioBtnEl.classList.toggle('is-live', !muted);
      audioBtnEl.textContent = muted ? 'AUDIO OFF' : 'AUDIO LIVE';
    }
    const v = audioEngine.getActiveVideo();
    if (playBtnEl) {
      playBtnEl.setAttribute('aria-label', v.paused ? 'Play' : 'Pause');
      playBtnEl.innerHTML = v.paused
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';
    }
  }

  /**
   * GSAP Cinematic Camera Transition (1.2s - 2.0s)
   * Smoothly flies camera position, lookAt target, FOV dolly warp, fog, bloom & UI.
   */
  async function navigateTo(worldId: WorldId, fromUserClick = true): Promise<void> {
    if (fromUserClick) hasInteractedForAudio = true;
    const isSame = worldId === currentWorld;
    currentWorld = worldId;
    const cfg = WORLDS[worldId];

    // If Home screen shares active track texture, swap its VideoTexture to the active track
    if (worldId !== 'home') {
      const homeSector = sectors.get('home');
      if (homeSector) {
        homeSector.screen.screenMat.map = audioEngine.getTexture(worldId);
        homeSector.screen.screenMat.needsUpdate = true;
      }
    }

    await audioEngine.switchToWorld(worldId, hasInteractedForAudio);
    updateHudState(worldId);
    updateCssPalette(cfg);
    syncAudioUi();

    if (isSame) return;

    activeTimeline?.kill();

    const destPos = new THREE.Vector3(
      cfg.sectorOrigin[0] + cfg.cameraOffset[0],
      cfg.sectorOrigin[1] + cfg.cameraOffset[1],
      cfg.sectorOrigin[2] + cfg.cameraOffset[2]
    );
    const destLook = new THREE.Vector3(
      cfg.sectorOrigin[0] + cfg.lookAtOffset[0],
      cfg.sectorOrigin[1] + cfg.lookAtOffset[1],
      cfg.sectorOrigin[2] + cfg.lookAtOffset[2]
    );

    const dur = Math.min(2.0, Math.max(1.2, cfg.transitionDuration));
    const targetFogColor = new THREE.Color(cfg.fogHex);
    const targetAccent = new THREE.Color(cfg.accentHex);

    const tl = gsap.timeline({
      onComplete: () => {
        revealStageText(worldId);
      },
    });

    // Camera flight & lookAt target with cinematic ease (1.5s - 1.8s)
    tl.to(
      cameraRig.basePos,
      {
        x: destPos.x,
        y: destPos.y,
        z: destPos.z,
        duration: dur,
        ease: 'power3.inOut',
      },
      0
    );

    tl.to(
      cameraRig.lookAt,
      {
        x: destLook.x,
        y: destLook.y,
        z: destLook.z,
        duration: dur * 0.94,
        ease: 'power3.inOut',
      },
      0
    );

    // Subtle cinematic FOV dolly breath & chromatic warp mid-flight
    tl.to(
      camera,
      {
        fov: cfg.fov + 11,
        duration: dur * 0.45,
        ease: 'power2.in',
        onUpdate: () => camera.updateProjectionMatrix(),
      },
      0
    ).to(
      camera,
      {
        fov: cfg.fov,
        duration: dur * 0.55,
        ease: 'power3.out',
        onUpdate: () => camera.updateProjectionMatrix(),
      },
      dur * 0.45
    );

    tl.to(
      post.cinemaPass.uniforms.uChroma,
      { value: 0.0072, duration: dur * 0.4, ease: 'power2.in' },
      0
    ).to(
      post.cinemaPass.uniforms.uChroma,
      { value: 0.0014, duration: dur * 0.6, ease: 'power3.out' },
      dur * 0.4
    );

    // Atmospheric fog, background, bloom & edge accent color morph
    const fog = scene.fog as THREE.FogExp2;
    const bg = scene.background as THREE.Color;
    tl.to(fog.color, { r: targetFogColor.r, g: targetFogColor.g, b: targetFogColor.b, duration: dur * 0.85, ease: 'sine.inOut' }, 0);
    tl.to(bg, { r: targetFogColor.r, g: targetFogColor.g, b: targetFogColor.b, duration: dur * 0.85, ease: 'sine.inOut' }, 0);
    tl.to(fog, { density: cfg.fogDensity, duration: dur * 0.85, ease: 'sine.inOut' }, 0);
    tl.to(post.bloomPass, { strength: cfg.bloomStrength, duration: dur * 0.85, ease: 'sine.inOut' }, 0);
    tl.to(
      post.cinemaPass.uniforms.uAccent.value,
      { r: targetAccent.r, g: targetAccent.g, b: targetAccent.b, duration: dur * 0.85, ease: 'sine.inOut' },
      0
    );

    activeTimeline = tl;
  }

  // Wire navigation buttons
  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.world as WorldId | undefined;
      if (target && target in WORLDS) {
        void navigateTo(target, true);
      }
    });
  });

  // Wire CTA button on Home -> flies into Música 1
  document.getElementById('cta-enter-music')?.addEventListener('click', () => {
    void navigateTo('musica1', true);
  });

  // First user gesture: if autoplay with sound was blocked, unmute automatically
  const onFirstGesture = async () => {
    await audioEngine.resumePendingAudio();
    syncAudioUi();
    window.removeEventListener('pointerdown', onFirstGesture);
    window.removeEventListener('keydown', onFirstGesture);
  };
  window.addEventListener('pointerdown', onFirstGesture);
  window.addEventListener('keydown', onFirstGesture);

  // Wire Play/Pause, Mute/Unmute, Scrubber, Fullscreen
  playBtnEl?.addEventListener('click', async () => {
    hasInteractedForAudio = true;
    await audioEngine.unlockAudio();
    await audioEngine.togglePlayPause();
    syncAudioUi();
  });

  audioBtnEl?.addEventListener('click', async () => {
    hasInteractedForAudio = true;
    await audioEngine.toggleMute();
    syncAudioUi();
  });

  scrubberEl?.addEventListener('input', () => {
    audioEngine.seekToNormalized(Number(scrubberEl.value) / 1000);
  });

  document.getElementById('fullscreen-btn')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });

  // Keyboard shortcuts (1, 2, 3, 0/Escape, Space)
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === '1') void navigateTo('musica1', true);
    else if (e.key === '2') void navigateTo('musica2', true);
    else if (e.key === '3') void navigateTo('musica3', true);
    else if (e.key === '0' || e.key === 'Escape') void navigateTo('home', true);
    else if (e.code === 'Space' && e.target === document.body) {
      e.preventDefault();
      playBtnEl?.click();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  // Mouse parallax tracking
  const mouse = { tx: 0, ty: 0, x: 0, y: 0 };
  const onPointerMove = (e: PointerEvent) => {
    mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
    mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2;
  };
  window.addEventListener('pointermove', onPointerMove);

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const curDpr = Math.min(window.devicePixelRatio || 1, 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(curDpr);
    renderer.setSize(w, h);
    post.resize(w, h, curDpr);
  };
  window.addEventListener('resize', onResize);

  updateHudState('home');
  updateCssPalette(WORLDS.home);
  syncAudioUi();

  // Render loop
  const clock = new THREE.Clock();
  const tempColorA = new THREE.Color();
  const tempColorB = new THREE.Color();
  let rafId = 0;

  const animate = () => {
    rafId = requestAnimationFrame(animate);
    const t = clock.getElapsedTime();

    // Smooth pointer parallax damping
    mouse.x += (mouse.tx - mouse.x) * 0.05;
    mouse.y += (mouse.ty - mouse.y) * 0.05;

    camera.position.set(
      cameraRig.basePos.x + mouse.x * 0.62,
      cameraRig.basePos.y - mouse.y * 0.28 + Math.sin(t * 0.8) * 0.04,
      cameraRig.basePos.z
    );
    camera.lookAt(
      cameraRig.lookAt.x + mouse.x * 0.22,
      cameraRig.lookAt.y - mouse.y * 0.12,
      cameraRig.lookAt.z
    );

    const audio = audioEngine.getAudioFrame(t);
    post.cinemaPass.uniforms.uTime.value = t;

    // Update active sector audio reactivity & animations
    for (const [id, sector] of sectors) {
      sector.particlesMat.uniforms.uTime.value = t;
      sector.particlesMat.uniforms.uEnergy.value = id === currentWorld ? audio.overall : 0.12;

      const isFocused = id === currentWorld || (currentWorld === 'home' && id === 'home');
      const energy = isFocused ? audio.bass : 0.08;
      tempColorA.set(sector.config.accentHex);
      tempColorB.set(sector.config.secondaryHex);

      // Subtle hue breathe on Home screen just like Active Theory's video-reactive rim
      if (id === 'home') {
        const hueShift = (Math.sin(t * 0.28) * 0.5 + 0.5) * 0.35;
        tempColorA.lerp(tempColorB, hueShift);
      }
      sector.screen.setAccent(tempColorA, tempColorB, energy);

      if (sector.animatedGroup) {
        sector.animatedGroup.position.y = Math.sin(t * 1.1) * 0.18 + audio.mid * 0.25;
      }
    }

    // Update HUD EQ bars & scrubber
    if (eqBars.length > 0) {
      for (let i = 0; i < eqBars.length; i++) {
        const binIdx = Math.min(audio.bins.length - 1, i * 3 + 1);
        const pct = Math.max(14, Math.min(100, (audio.bins[binIdx] / 255) * 100));
        eqBars[i].style.height = `${pct.toFixed(0)}%`;
      }
    }

    const activeVideo = audioEngine.getActiveVideo();
    if (scrubberEl && Number.isFinite(activeVideo.duration) && activeVideo.duration > 0) {
      scrubberEl.value = String(Math.round((activeVideo.currentTime / activeVideo.duration) * 1000));
      if (timeCurrentEl) timeCurrentEl.textContent = formatTime(activeVideo.currentTime);
      if (timeDurationEl) timeDurationEl.textContent = formatTime(activeVideo.duration);
    }

    post.composer.render();
  };

  rafId = requestAnimationFrame(animate);

  return () => {
    cancelAnimationFrame(rafId);
    activeTimeline?.kill();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('resize', onResize);
    audioEngine.dispose();
    post.dispose();
    renderer.dispose();
  };
}
