import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { NEON_INTENSITY } from '../data/tracks';

export interface PortalScreenRig {
  group: THREE.Group;
  screenMat: THREE.MeshBasicMaterial;
  frameMat: THREE.MeshBasicMaterial;
  haloMat: THREE.ShaderMaterial;
  bounceLight: THREE.PointLight;
  rimLight: THREE.PointLight;
  setAccent: (accent: THREE.Color, secondary: THREE.Color, energy?: number) => void;
}

/** Creates a procedural wet-asphalt + cyber crosswalk canvas texture */
function createWetRoadTexture(accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070911';
  ctx.fillRect(0, 0, 512, 512);

  // Fine asphalt speckle
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 12 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgba(${v}, ${v + 4}, ${v + 12}, 0.25)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Faint cyber street grid lines
  ctx.strokeStyle = `${accentHex}24`;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

/** Builds a real planar mirror Reflector floor topped with translucent wet cyber-asphalt */
export function createWetFloor(
  width: number,
  depth: number,
  accentHex: string,
  includeCrosswalk = false
): THREE.Group {
  const group = new THREE.Group();

  const mirrorGeo = new THREE.PlaneGeometry(width, depth);
  const reflector = new Reflector(mirrorGeo, {
    clipBias: 0.003,
    textureWidth: 512,
    textureHeight: 512,
    color: 0x3b445e,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0;
  group.add(reflector);

  const roadTex = createWetRoadTexture(accentHex);
  const wetOverlayMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    color: 0x090c16,
    roughness: 0.18,
    metalness: 0.72,
    transparent: true,
    opacity: 0.68,
  });
  const wetOverlay = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), wetOverlayMat);
  wetOverlay.rotation.x = -Math.PI / 2;
  wetOverlay.position.y = 0.015;
  group.add(wetOverlay);

  if (includeCrosswalk) {
    // Active Theory inspired glowing wet crosswalk stripes in the foreground
    const stripeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#9ab4d6'),
      transparent: true,
      opacity: 0.18,
    });
    for (let i = -3; i <= 3; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 3.6), stripeMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(i * 1.45, 0.025, 5.2);
      group.add(stripe);
    }
  }

  return group;
}

/** Builds a glowing 3D video portal screen with HDR neon frame & dynamic bounce lighting */
export function createNeonPortalScreen(
  videoTexture: THREE.VideoTexture,
  size: [number, number],
  accentHex: string,
  secondaryHex: string
): PortalScreenRig {
  const [w, h] = size;
  const group = new THREE.Group();
  const accent = new THREE.Color(accentHex);
  const secondary = new THREE.Color(secondaryHex);

  // Main video screen surface (placed slightly in front of bezel)
  const screenMat = new THREE.MeshBasicMaterial({
    map: videoTexture,
    toneMapped: false,
  });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screenMat);
  screenMesh.position.z = 0.04;
  group.add(screenMesh);

  // Subtle dark glass bezel behind screen
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x060913,
    roughness: 0.3,
    metalness: 0.9,
  });
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, h + 0.24, 0.14), backMat);
  backPlate.position.z = -0.08;
  group.add(backPlate);

  // HDR glowing neon border bars (color > 1.0 triggers UnrealBloomPass)
  const frameMat = new THREE.MeshBasicMaterial({
    color: accent.clone().multiplyScalar(NEON_INTENSITY.frameBase),
    toneMapped: false,
  });
  const thickness = 0.055;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + thickness * 2, thickness, 0.08), frameMat);
  topBar.position.set(0, h / 2 + thickness / 2, 0.03);
  const botBar = topBar.clone();
  botBar.position.y = -h / 2 - thickness / 2;

  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(thickness, h, 0.08), frameMat);
  leftBar.position.set(-w / 2 - thickness / 2, 0, 0.03);
  const rightBar = leftBar.clone();
  rightBar.position.x = w / 2 + thickness / 2;

  group.add(topBar, botBar, leftBar, rightBar);

  // Volumetric halo glow behind screen
  const haloMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColorA: { value: accent.clone() },
      uColorB: { value: secondary.clone() },
      uIntensity: { value: 0.72 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = abs(vUv - 0.5) * 2.0;
        float box = max(p.x, p.y);
        float d = max(box - 0.48, 0.0);
        float ring = exp(-(d * d) * 7.5) * smoothstep(0.32, 0.55, box) * (1.0 - smoothstep(0.75, 1.0, box));
        vec3 col = mix(uColorA, uColorB, vUv.x * 0.65 + vUv.y * 0.35);
        float a = clamp(ring * uIntensity * 0.8, 0.0, 1.0);
        gl_FragColor = vec4(max(col * a, 0.0), a);
      }
    `,
  });
  const haloPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.65, h * 1.65), haloMat);
  haloPlane.position.z = -0.26;
  group.add(haloPlane);

  // Dynamic bounce lights illuminating surrounding 3D geometry and wet floor
  const bounceLight = new THREE.PointLight(accent, 34, 28, 1.6);
  bounceLight.position.set(0, -0.4, 3.2);
  group.add(bounceLight);

  const rimLight = new THREE.PointLight(secondary, 24, 30, 1.6);
  rimLight.position.set(0, h * 0.45, -2.5);
  group.add(rimLight);

  return {
    group,
    screenMat,
    frameMat,
    haloMat,
    bounceLight,
    rimLight,
    setAccent(nextAccent: THREE.Color, nextSecondary: THREE.Color, energy = 0) {
      const boost = NEON_INTENSITY.frameBase + energy * NEON_INTENSITY.frameAudioBoost;
      frameMat.color.copy(nextAccent).multiplyScalar(boost);
      haloMat.uniforms.uColorA.value.copy(nextAccent);
      haloMat.uniforms.uColorB.value.copy(nextSecondary);
      haloMat.uniforms.uIntensity.value = NEON_INTENSITY.haloBase + energy * NEON_INTENSITY.haloAudioBoost;
      bounceLight.color.copy(nextAccent);
      bounceLight.intensity = NEON_INTENSITY.lightBase + energy * NEON_INTENSITY.lightAudioBoost;
      rimLight.color.copy(nextSecondary);
      rimLight.intensity = NEON_INTENSITY.lightBase * 0.7 + energy * (NEON_INTENSITY.lightAudioBoost * 0.75);
    },
  };
}

/** Creates volumetric light shaft planes like the god rays in ruinas.png */
export function createVolumetricShafts(
  count: number,
  colorHex: string,
  spreadX: number,
  height = 14
): THREE.Group {
  const group = new THREE.Group();
  const color = new THREE.Color(colorHex);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: color },
      uOpacity: { value: 0.16 },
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
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float horiz = max(sin(vUv.x * 3.14159265), 0.0);
        float vert = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.2, 1.0, vUv.y));
        float a = clamp((horiz * horiz) * vert * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(max(uColor * a, 0.0), a);
      }
    `,
  });

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const width = 2.4 + (i % 3) * 1.1;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    plane.position.set((t - 0.5) * spreadX, height * 0.45, -2.5 - (i % 3) * 2.2);
    plane.rotation.z = -0.34 + (i % 2) * 0.08;
    plane.rotation.y = (t - 0.5) * 0.4;
    group.add(plane);
  }
  return group;
}

/** Creates drifting neon dust / ember particles */
export function createFloatingParticles(
  count: number,
  colorA: string,
  colorB: string,
  bounds: [number, number, number]
): { points: THREE.Points; material: THREE.ShaderMaterial } {
  const [bx, by, bz] = bounds;
  const positions = new Float32Array(count * 3);
  const mixes = new Float32Array(count);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * bx;
    positions[i * 3 + 1] = 0.2 + Math.random() * by;
    positions[i * 3 + 2] = (Math.random() - 0.5) * bz;
    mixes[i] = Math.random();
    phases[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aMix', new THREE.BufferAttribute(mixes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
    },
    vertexShader: /* glsl */ `
      attribute float aMix;
      attribute float aPhase;
      uniform float uTime;
      uniform float uEnergy;
      varying float vMix;
      varying float vAlpha;
      void main() {
        vMix = aMix;
        vec3 p = position;
        p.y += sin(uTime * 0.7 + aPhase) * 0.35;
        p.x += cos(uTime * 0.45 + aPhase * 1.3) * 0.28;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float sz = (22.0 + uEnergy * 18.0) * (0.6 + aMix * 0.8);
        gl_PointSize = clamp(sz / max(-mv.z, 1.0), 1.5, 11.0);
        vAlpha = 0.45 + 0.4 * sin(uTime * 1.4 + aPhase);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying float vMix;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = 1.0 - smoothstep(0.05, 0.5, d);
        vec3 col = mix(uColorA, uColorB, vMix);
        gl_FragColor = vec4(col * 1.4, clamp(soft * vAlpha, 0.0, 1.0));
      }
    `,
  });

  return { points: new THREE.Points(geo, material), material };
}

/**
 * Normalizes a loaded Blender GLB scene around (0, 0, 0) on ground y=0,
 * and enhances materials with cyberpunk night shading + selective neon emissives.
 */
export function prepareBlenderModel(
  root: THREE.Object3D,
  options: {
    targetWidth: number;
    accentHex: string;
    secondaryHex: string;
    emissiveKeywords: string[];
    focusRange?: { maxAbsX?: number; minZ?: number; maxZ?: number };
    materialBoost?: number;
  }
): THREE.Group {
  const wrapper = new THREE.Group();
  const accent = new THREE.Color(options.accentHex);
  const secondary = new THREE.Color(options.secondaryHex);

  root.updateMatrixWorld(true);

  // Compute bounding box from core meshes (ignoring ultra-far background buildings for centering)
  const coreBox = new THREE.Box3();
  const meshBox = new THREE.Box3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshBox.setFromObject(obj);
    const center = meshBox.getCenter(new THREE.Vector3());
    const fr = options.focusRange;
    const inCore =
      !fr ||
      ((fr.maxAbsX === undefined || Math.abs(center.x) <= fr.maxAbsX) &&
        (fr.minZ === undefined || center.z >= fr.minZ) &&
        (fr.maxZ === undefined || center.z <= fr.maxZ));
    if (inCore) {
      coreBox.union(meshBox);
    }

    // Stylize materials for atmospheric cyberpunk night
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nameL = (obj.name + ' ' + mats.map((m) => m?.name || '').join(' ')).toLowerCase();
    const isEmissive = options.emissiveKeywords.some((kw) => nameL.includes(kw));

    const styled = mats.map((m) => {
      const base = m && 'color' in m ? (m as THREE.MeshStandardMaterial).color.clone() : new THREE.Color(0x1f2638);
      if (isEmissive) {
        const neon = nameL.includes('lantern') || nameL.includes('flower') || nameL.includes('blossom') ? secondary : accent;
        return new THREE.MeshStandardMaterial({
          color: base.lerp(neon, 0.55),
          emissive: neon,
          emissiveIntensity: NEON_INTENSITY.blenderEmissive,
          roughness: 0.25,
          metalness: 0.2,
          side: THREE.DoubleSide,
        });
      }
      // Deep moody surface that catches neon bounce lighting cleanly
      base.multiplyScalar(options.materialBoost ?? 0.55);
      return new THREE.MeshStandardMaterial({
        color: base,
        roughness: 0.48,
        metalness: 0.42,
        side: THREE.DoubleSide,
      });
    });

    obj.material = styled.length === 1 ? styled[0] : styled;
  });

  if (coreBox.isEmpty()) {
    coreBox.setFromObject(root);
  }
  const size = coreBox.getSize(new THREE.Vector3());
  const center = coreBox.getCenter(new THREE.Vector3());
  const scale = options.targetWidth / Math.max(size.x, size.z, 0.001);

  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -coreBox.min.y * scale, -center.z * scale);
  wrapper.add(root);
  return wrapper;
}

