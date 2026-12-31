import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import gsap from 'gsap';
import { WORLDS, asset, type TrackId, type WorldConfig, type WorldId } from '../data/tracks';
import { createPostPipeline } from './postprocess';
import { MusicVideoEngine } from './audioEngine';
import {
  createAnimatedRainFromMesh,
  createDampRoadReflection,
  createFloatingParticles,
  createNeonPortalScreen,
  createVideoAmbilightBackdrop,
  createVideoColorSampler,
  createVolumetricShafts,
  createWetCobbleReflection,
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
  onUpdate?: (t: number) => void;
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
    260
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
  const baseHemiSky = new THREE.Color(0x4663a8);
  const hemiLight = new THREE.HemisphereLight(baseHemiSky.getHex(), 0x070811, 0.9);
  scene.add(hemiLight);

  const post = createPostPipeline(renderer, scene, camera);
  const audioEngine = new MusicVideoEngine();
  const videoColorSampler = createVideoColorSampler();
  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();

  const ruinasTex = texLoader.load(asset('/textures/ruinas.png'));
  ruinasTex.colorSpace = THREE.SRGBColorSpace;

  const sectors = new Map<WorldId, SectorRuntime>();

  const createSceneAmbilight = (
    worldId: TrackId,
    size: [number, number],
    pos: [number, number, number],
    initialHex: string,
    strength = 0.46
  ) => {
    const ambilight = createVideoAmbilightBackdrop(WORLDS[worldId].fogHex, size[0], size[1]);
    ambilight.mesh.position.set(...pos);
    ambilight.material.uniforms.uStrength.value = strength;

    const baseFog = new THREE.Color(WORLDS[worldId].fogHex);
    const sampledVideoColor = new THREE.Color(initialHex);
    const tintedBg = new THREE.Color();

    return {
      mesh: ambilight.mesh,
      update(activeWorld: WorldId) {
        if (activeWorld !== worldId) return;
        videoColorSampler.sample(audioEngine.getActiveVideo(), sampledVideoColor, performance.now());
        ambilight.material.uniforms.uVideoColor.value.copy(sampledVideoColor);

        if (!activeTimeline?.isActive()) {
          tintedBg.copy(baseFog).lerp(sampledVideoColor, 0.24);
          const fog = scene.fog as THREE.FogExp2;
          const bg = scene.background as THREE.Color;
          fog.color.lerp(tintedBg, 0.08);
          bg.lerp(tintedBg, 0.08);
          hemiLight.color.copy(baseHemiSky).lerp(sampledVideoColor, 0.28);
        }
      },
    };
  };

  const buildSector = (cfg: WorldConfig): SectorRuntime => {
    const group = new THREE.Group();
    group.position.set(...cfg.sectorOrigin);
    scene.add(group);

    // Wet reflective floor (skip on scenes that include their own ground/water geometry)
    if (cfg.id !== 'musica1' && cfg.id !== 'musica2' && cfg.id !== 'musica3' && cfg.id !== 'musica4') {
      const floor = createWetFloor(48, 52, cfg.accentHex, cfg.id === 'home');
      group.add(floor);
    }

    // Glowing 3D video portal screen
    const texKey: TrackId = cfg.id === 'home' ? audioEngine.getActiveTrackId() : cfg.id;
    const screen = createNeonPortalScreen(
      audioEngine.getTexture(texKey),
      cfg.screenSize,
      cfg.accentHex,
      cfg.secondaryHex
    );
    screen.group.position.set(...cfg.screenOffset);
    if (cfg.id === 'musica4') {
      screen.group.rotation.y = 0.18;
    }
    group.add(screen.group);

    const hasCustomAnchor = cfg.id === 'musica2' || cfg.id === 'musica3' || cfg.id === 'musica4';
    const focusX = cfg.id === 'musica4' ? cfg.screenOffset[0] : 0;
    const focusZ = hasCustomAnchor ? cfg.screenOffset[2] : 0;

    // Volumetric light shafts
    const shafts = createVolumetricShafts(5, cfg.accentHex, 18, 13);
    shafts.position.set(focusX, 0, focusZ - 2.2);
    group.add(shafts);

    // Atmospheric particles
    const { points, material: particlesMat } = createFloatingParticles(
      260,
      cfg.accentHex,
      cfg.secondaryHex,
      [26, 9, 24]
    );
    if (hasCustomAnchor) {
      points.position.set(focusX, 0, focusZ + 5);
    }
    group.add(points);

    // Cyberpunk edge lighting
    const isSnowScene = cfg.id === 'musica2';
    const keySpot = new THREE.PointLight(cfg.accentHex, isSnowScene ? 5 : 26, 36, 1.5);
    keySpot.position.set(focusX - 7, isSnowScene ? 9.0 : 6.5, focusZ + 4);
    const fillSpot = new THREE.PointLight(cfg.secondaryHex, isSnowScene ? 5 : 22, 36, 1.5);
    fillSpot.position.set(focusX + 7, isSnowScene ? 8.5 : 5.8, focusZ + 3);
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
      url: asset('/models/01pasoCebra.glb'),
      setup(raw, sector) {
        // glTF no exporta volúmenes: "Volumen_Niebla" llega como un cubo opaco
        // que taparía toda la calle.
        raw.getObjectByName('Volumen_Niebla')?.removeFromParent();

        // Materiales procedurales de Blender pierden el baseColor al exportar a
        // glTF y llegan blancos; les aplicamos tonos nocturnos conservando el
        // resto de materiales y emisivos originales de la escena.
        const proceduralFallbacks: Record<string, { color: number; roughness: number; metalness?: number }> = {
          Asfalto: { color: 0x11151f, roughness: 0.22, metalness: 0.35 },
          Acera: { color: 0x1a1f2d, roughness: 0.34, metalness: 0.2 },
          Edificio: { color: 0x1b202e, roughness: 0.72, metalness: 0.18 },
          Pintura_Via: { color: 0xcbd5e1, roughness: 0.38, metalness: 0.08 },
        };

        let rainMesh: THREE.Mesh | null = null;
        let asphaltObj: THREE.Object3D | null = null;

        // Separa las ventanas/comercios/persianas de los muros (x = ±7, z = -14.4)
        // para eliminar el Z-fighting que hacía parpadear las ventanas al moverse la cámara.
        const pushFromWalls = (mesh: THREE.Mesh, offset: number) => {
          const geom = mesh.geometry;
          const pos = geom.getAttribute('position');
          if (!pos) return;
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const z = pos.getZ(i);
            if (Math.abs(x + 7) < 0.04) pos.setX(i, -7 + offset);
            else if (Math.abs(x - 7) < 0.04) pos.setX(i, 7 - offset);
            if (Math.abs(z + 14.4) < 0.04) pos.setZ(i, -14.4 + offset);
          }
          pos.needsUpdate = true;
          geom.computeBoundingSphere();
        };

        const litWindowMaterials = new Set([
          'Ventana_Ambar',
          'Ventana_Calida',
          'Ventana_Fria',
          'Ventana_Rosa',
          'Local_Calido',
          'Local_Frio',
        ]);
        const glassMeshNames = new Set([
          'Ventanas_Cristal_Noche',
          'Ventanas_Luz_Ambar',
          'Ventanas_Luz_Calida',
          'Ventanas_Luz_Fria',
          'Ventanas_Luz_Rosa',
          'Comercios_Luz_local_calido',
          'Comercios_Luz_local_frio',
          'Letrero_Cafe',
        ]);
        const blindMeshNames = new Set([
          'Ventanas_Persianas',
          'Comercios_Persianas',
          'Comercios_Persianas_Metal',
        ]);

        raw.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          if (obj.name === 'Lluvia') rainMesh = obj;
          if (obj.name === 'Asfalto') asphaltObj = obj;

          if (glassMeshNames.has(obj.name)) pushFromWalls(obj, 0.02);
          else if (blindMeshNames.has(obj.name)) pushFromWalls(obj, 0.034);

          const isBuilding = obj.name.startsWith('Edificio_');
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const nextMats = mats.map((m) => {
            if (!(m instanceof THREE.MeshStandardMaterial)) return m;
            const fallback = proceduralFallbacks[m.name];
            if (fallback) {
              m.color.setHex(fallback.color);
              m.roughness = fallback.roughness;
              if (fallback.metalness !== undefined) m.metalness = fallback.metalness;
            }
            if (litWindowMaterials.has(m.name)) {
              // Solo el color de luz constante, sin parpadeo por iluminación ni Z-fighting
              return new THREE.MeshBasicMaterial({
                name: m.name,
                color: m.emissive.clone().multiplyScalar(1.15),
                toneMapped: false,
                side: THREE.DoubleSide,
                polygonOffset: true,
                polygonOffsetFactor: -2,
                polygonOffsetUnits: -2,
              });
            }
            if (m.name !== 'Lluvia' && m.emissiveIntensity > 3.5) {
              // Evita que emisivos extremos de Blender (p. ej. Farol_Luz = 60) saturen el bloom
              m.emissiveIntensity = 3.5;
            }
            if (isBuilding) {
              m.polygonOffset = true;
              m.polygonOffsetFactor = 2;
              m.polygonOffsetUnits = 2;
              m.side = THREE.FrontSide;
            } else if (blindMeshNames.has(obj.name)) {
              m.polygonOffset = true;
              m.polygonOffsetFactor = -4;
              m.polygonOffsetUnits = -4;
              m.side = THREE.DoubleSide;
            } else if (glassMeshNames.has(obj.name)) {
              m.polygonOffset = true;
              m.polygonOffsetFactor = -2;
              m.polygonOffsetUnits = -2;
              m.side = THREE.DoubleSide;
            } else {
              m.side = THREE.DoubleSide;
            }
            return m;
          });
          obj.material = nextMats.length === 1 ? nextMats[0] : nextMats;
        });

        // Baja ligeramente el asfalto base y añade espejo damp con reflejo del video + ondas de lluvia
        if (asphaltObj) (asphaltObj as THREE.Object3D).position.y -= 0.008;
        const dampRoad = createDampRoadReflection(11, 34, '#00f0ff');
        sector.group.add(dampRoad.group);

        // Sustituye la lluvia estática por una animada con el 40% de las gotas (60% menos)
        let rainMat: THREE.ShaderMaterial | null = null;
        if (rainMesh) {
          const animatedRain = createAnimatedRainFromMesh(rainMesh, 0.4);
          if (animatedRain) {
            (rainMesh as THREE.Mesh).removeFromParent();
            raw.add(animatedRain.mesh);
            rainMat = animatedRain.material;
          }
        }

        // Fondo atmosférico detrás de toda la calle que adopta ligeramente el color del video musical
        const ambilight = createSceneAmbilight('musica1', [86, 46], [0, 11.5, -24.5], '#00a6c7');
        sector.group.add(ambilight.mesh);

        sector.onUpdate = (t: number) => {
          dampRoad.overlayMat.uniforms.uTime.value = t;
          if (rainMat) rainMat.uniforms.uTime.value = t;
          ambilight.update(currentWorld);
        };

        sector.group.add(raw);
      },
    },
    {
      worldId: 'musica2',
      url: asset('/models/02snow_landscape.glb'),
      setup(raw, sector) {
        // glTF no exporta volúmenes: "Bruma_Volumen" llega como un cubo opaco
        // gigante que taparía toda la escena.
        raw.getObjectByName('Bruma_Volumen')?.removeFromParent();

        const branchSnowMeshes = new Set<THREE.Mesh>();
        raw.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          if (mats.some((m) => m?.name === 'Nieve_Rama')) {
            branchSnowMeshes.add(obj);
          }
        });

        // Escena a escala real (carretera de 6 m): se anula el recentrado del
        // helper para conservar las coordenadas y la composición de Blender.
        const landscape = prepareBlenderModel(raw, {
          targetWidth: 70,
          accentHex: '#dff3ff',
          secondaryHex: '#38bdf8',
          emissiveKeywords: ['luces'],
          focusRange: { maxAbsX: 15, minZ: -62, maxZ: 12 },
          materialBoost: 1,
        });
        landscape.position.set(-raw.position.x, -raw.position.y, -raw.position.z);

        // Materiales difusos sin reflejo especular Fresnel para evitar que el
        // bounceLight de la pantalla borre la carretera con un destello blanco.
        const roadMat = new THREE.MeshLambertMaterial({
          color: 0x151922,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        const lineMat = new THREE.MeshLambertMaterial({
          color: 0xcbd5e1,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const snowMat = new THREE.MeshLambertMaterial({
          color: 0x8ea3bf,
          side: THREE.DoubleSide,
        });
        const branchSnowMat = new THREE.MeshLambertMaterial({
          color: 0x8fa5c4,
          side: THREE.DoubleSide,
        });

        raw.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          if (obj.name === 'Carretera') {
            obj.position.y += 0.03;
            obj.frustumCulled = false;
            obj.material = roadMat;
          } else if (obj.name === 'Linea_Central') {
            obj.position.y += 0.035;
            obj.frustumCulled = false;
            obj.material = lineMat;
          } else if (obj.name === 'Campo_Nieve') {
            obj.material = snowMat;
          } else if (branchSnowMeshes.has(obj)) {
            obj.material = branchSnowMat;
          }
        });

        const ambilight = createSceneAmbilight('musica2', [220, 95], [0, 22, -155], '#38bdf8', 0.42);
        sector.onUpdate = () => {
          ambilight.update(currentWorld);
        };

        const treeFill = new THREE.PointLight('#cfe8ff', 14, 34, 1.4);
        treeFill.position.set(8, 10, -37);
        sector.group.add(ambilight.mesh, landscape, treeFill);
      },
    },
    {
      worldId: 'musica3',
      url: asset('/models/03bridge.glb'),
      setup(raw, sector) {
        // glTF no exporta volúmenes: "Volumen" llega como un cubo opaco gigante.
        raw.getObjectByName('Volumen')?.removeFromParent();

        const haloShaderMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: {
            uColor: { value: new THREE.Color('#a5f3fc') },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uColor;
            varying vec2 vUv;
            void main() {
              vec2 d = (vUv - vec2(0.5, 0.44)) * vec2(1.9, 2.1);
              float glow = exp(-dot(d, d) * 3.4);
              float edge = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x))
                         * smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
              float a = clamp(glow * edge * 0.65, 0.0, 1.0);
              gl_FragColor = vec4(uColor * a * 1.4, a);
            }
          `,
        });

        raw.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          if (obj.name === 'Halo') {
            obj.material = haloShaderMat;
            return;
          }

          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const nextMats = mats.map((m) => {
            if (!(m instanceof THREE.MeshStandardMaterial)) return m;
            m.side = THREE.DoubleSide;

            if (m.name === 'Glow_Core') {
              m.emissiveIntensity = Math.min(m.emissiveIntensity, 2.8);
            } else if (m.name.startsWith('Losa_')) {
              // Efecto de adoquines húmedos con clearcoat marcado
              m.roughness = 0.18;
              m.metalness = 0.06;
              if (m instanceof THREE.MeshPhysicalMaterial) {
                m.clearcoat = 0.9;
                m.clearcoatRoughness = 0.09;
                m.specularIntensity = 0.85;
              }
            } else if (m.name === 'Bordillo') {
              m.roughness = 0.22;
              if (m instanceof THREE.MeshPhysicalMaterial) {
                m.clearcoat = 0.65;
                m.clearcoatRoughness = 0.12;
              }
            } else if (m.name === 'Agua') {
              m.roughness = 0.12;
              m.metalness = 0.25;
            }
            return m;
          });
          obj.material = nextMats.length === 1 ? nextMats[0] : nextMats;
        });

        // Ligero reflejo del video sobre el pavimento mojado de adoquines
        const wetCobble = createWetCobbleReflection(9.6, 74);
        wetCobble.mesh.position.set(0, 0.052, -9);

        // Fondo atmosférico detrás del puente que adopta los colores del video
        const ambilight = createSceneAmbilight('musica3', [220, 95], [0, 18, -78], '#7dd3fc', 0.44);

        const bridgeFill = new THREE.PointLight('#cfe8ff', 10, 40, 1.4);
        bridgeFill.position.set(0, 7.5, 16);

        sector.onUpdate = (t: number) => {
          wetCobble.material.uniforms.uTime.value = t;
          ambilight.update(currentWorld);
        };

        sector.group.add(ambilight.mesh, raw, wetCobble.mesh, bridgeFill);
      },
    },
    {
      worldId: 'musica4',
      url: asset('/models/04pavilion.glb'),
      setup(raw, sector) {
        // glTF no exporta volúmenes: Niebla_Valle y Nube_* llegan como cajas opacas.
        const toRemove: THREE.Object3D[] = [];
        raw.traverse((obj) => {
          if (
            obj.name === 'Niebla_Valle' ||
            obj.name.startsWith('Nube_') ||
            obj.name.startsWith('Nubes_Base')
          ) {
            toRemove.push(obj);
          }
        });
        toRemove.forEach((obj) => obj.removeFromParent());

        // Materiales procedurales de Blender que pierden el baseColor al exportar a glTF
        const proceduralFallbacks: Record<string, { color: number; roughness: number; metalness?: number }> = {
          Madera_Columna_Z: { color: 0x351715, roughness: 0.38, metalness: 0.05 },
          Madera_Tallada: { color: 0x2b1513, roughness: 0.44, metalness: 0.05 },
          Madera_Viga_X: { color: 0x261412, roughness: 0.46, metalness: 0.05 },
          Madera_Viga_Y: { color: 0x281412, roughness: 0.46, metalness: 0.05 },
          Madera_Poste_Z: { color: 0x2e1614, roughness: 0.42, metalness: 0.05 },
          Madera_Suelo_A: { color: 0x261a14, roughness: 0.52, metalness: 0.04 },
          Madera_Suelo_B: { color: 0x1f1510, roughness: 0.52, metalness: 0.04 },
          Madera_Suelo_C: { color: 0x2d1f18, roughness: 0.52, metalness: 0.04 },
          Madera_Techo: { color: 0x1b1411, roughness: 0.62, metalness: 0.04 },
          Piedra_Plataforma: { color: 0x222731, roughness: 0.68, metalness: 0.06 },
          Piedra_Molduras: { color: 0x2d3340, roughness: 0.64, metalness: 0.06 },
          Teja_Ceramica_Oscura: { color: 0x11151d, roughness: 0.32, metalness: 0.14 },
          Teja_Cresta: { color: 0x171d28, roughness: 0.28, metalness: 0.18 },
          Teja_Remate: { color: 0x1e2532, roughness: 0.3, metalness: 0.16 },
          Montana_C: { color: 0x151e2c, roughness: 0.95, metalness: 0 },
          Montana_B: { color: 0x101826, roughness: 0.95, metalness: 0 },
          Montana_A: { color: 0x0c1320, roughness: 0.95, metalness: 0 },
        };

        raw.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (!(m instanceof THREE.MeshStandardMaterial)) return;
            m.side = THREE.DoubleSide;

            const fallback = proceduralFallbacks[m.name];
            if (fallback) {
              m.color.setHex(fallback.color);
              m.roughness = fallback.roughness;
              if (fallback.metalness !== undefined) m.metalness = fallback.metalness;
            }
            if (m.name.startsWith('Farol_')) {
              m.emissiveIntensity = Math.min(m.emissiveIntensity || 1.8, 2.4);
            } else if (m.name === 'Agua_Nocturna') {
              m.roughness = 0.08;
              m.metalness = 0.18;
              if (m instanceof THREE.MeshPhysicalMaterial) {
                m.clearcoat = 0.85;
                m.clearcoatRoughness = 0.08;
              }
            }
          });
        });

        // Fondo atmosférico detrás de las montañas/lago que adopta los colores del video
        const ambilight = createSceneAmbilight('musica4', [280, 120], [-4, 24, -185], '#ff6b4a', 0.44);

        const pavilionWarmLight = new THREE.PointLight('#ffb085', 14, 34, 1.4);
        pavilionWarmLight.position.set(-1, 5.5, -5);

        sector.onUpdate = () => {
          ambilight.update(currentWorld);
        };

        sector.group.add(ambilight.mesh, raw, pavilionWarmLight);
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
    tl.to(hemiLight.color, { r: baseHemiSky.r, g: baseHemiSky.g, b: baseHemiSky.b, duration: dur * 0.85, ease: 'sine.inOut' }, 0);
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
    else if (e.key === '4') void navigateTo('musica4', true);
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

    const parallaxBoost = 1.09 * 1.09 * 1.15 * 1.1 * 1.2;
    camera.position.set(
      cameraRig.basePos.x + mouse.x * (0.62 * parallaxBoost),
      cameraRig.basePos.y - mouse.y * (0.28 * parallaxBoost) + Math.sin(t * 0.8) * 0.04,
      cameraRig.basePos.z
    );
    camera.lookAt(
      cameraRig.lookAt.x + mouse.x * (0.22 * parallaxBoost),
      cameraRig.lookAt.y - mouse.y * (0.12 * parallaxBoost),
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
      if (id === 'musica2') {
        sector.screen.bounceLight.intensity *= 0.22;
        sector.screen.rimLight.intensity *= 0.35;
      }

      if (sector.animatedGroup) {
        sector.animatedGroup.position.y = Math.sin(t * 1.1) * 0.18 + audio.mid * 0.25;
      }
      sector.onUpdate?.(t);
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
