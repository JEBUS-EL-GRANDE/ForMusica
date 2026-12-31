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

/**
 * Converts a static Blender crossed-quad rain mesh (8 verts / 12 indices per drop)
 * into a GPU-animated rain shader, keeping only `keepRatio` of the drops.
 */
export function createAnimatedRainFromMesh(
  sourceMesh: THREE.Mesh,
  keepRatio = 0.4
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } | null {
  const srcGeom = sourceMesh.geometry;
  const posAttr = srcGeom.getAttribute('position');
  const idxAttr = srcGeom.getIndex();
  if (!posAttr || !idxAttr) return null;

  const vertsPerDrop = 8;
  const indicesPerDrop = 12;
  const totalDrops = Math.floor(posAttr.count / vertsPerDrop);
  if (totalDrops === 0 || idxAttr.count < totalDrops * indicesPerDrop) return null;

  // Deterministic pseudo-random shuffle so kept drops stay evenly distributed
  let seed = 0x5f3759df;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const order = Array.from({ length: totalDrops }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  const keepCount = Math.max(1, Math.round(totalDrops * keepRatio));
  const kept = order.slice(0, keepCount);

  const newPos = new Float32Array(keepCount * vertsPerDrop * 3);
  const newCenter = new Float32Array(keepCount * vertsPerDrop * 3);
  const newPhase = new Float32Array(keepCount * vertsPerDrop);
  const newSpeed = new Float32Array(keepCount * vertsPerDrop);
  const newIsTop = new Float32Array(keepCount * vertsPerDrop);
  const newAlpha = new Float32Array(keepCount * vertsPerDrop);
  const newIndices = new Uint32Array(keepCount * indicesPerDrop);

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  for (let k = 0; k < kept.length; k++) {
    const srcDrop = kept[k];
    const srcVBase = srcDrop * vertsPerDrop;
    const dstVBase = k * vertsPerDrop;

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let v = 0; v < vertsPerDrop; v++) {
      cx += posAttr.getX(srcVBase + v);
      cy += posAttr.getY(srcVBase + v);
      cz += posAttr.getZ(srcVBase + v);
    }
    cx /= vertsPerDrop;
    cy /= vertsPerDrop;
    cz /= vertsPerDrop;

    const phase = rand();
    const speed = 7.4 + rand() * 5.2;
    const alpha = 0.24 + rand() * 0.28;

    for (let v = 0; v < vertsPerDrop; v++) {
      const si = srcVBase + v;
      const di = dstVBase + v;
      const vx = posAttr.getX(si);
      const vy = posAttr.getY(si);
      const vz = posAttr.getZ(si);

      newPos[di * 3] = vx;
      newPos[di * 3 + 1] = vy;
      newPos[di * 3 + 2] = vz;

      newCenter[di * 3] = cx;
      newCenter[di * 3 + 1] = cy;
      newCenter[di * 3 + 2] = cz;

      newPhase[di] = phase;
      newSpeed[di] = speed;
      newIsTop[di] = vy >= cy ? 1.0 : 0.0;
      newAlpha[di] = alpha;
    }

    const srcIBase = srcDrop * indicesPerDrop;
    const dstIBase = k * indicesPerDrop;
    for (let idx = 0; idx < indicesPerDrop; idx++) {
      newIndices[dstIBase + idx] = dstVBase + (idxAttr.getX(srcIBase + idx) - srcVBase);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
  geom.setAttribute('aCenter', new THREE.BufferAttribute(newCenter, 3));
  geom.setAttribute('aPhase', new THREE.BufferAttribute(newPhase, 1));
  geom.setAttribute('aSpeed', new THREE.BufferAttribute(newSpeed, 1));
  geom.setAttribute('aIsTop', new THREE.BufferAttribute(newIsTop, 1));
  geom.setAttribute('aAlpha', new THREE.BufferAttribute(newAlpha, 1));
  geom.setIndex(new THREE.BufferAttribute(newIndices, 1));

  const height = Math.max(maxY - minY, 1.0);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uMinY: { value: minY },
      uMaxY: { value: maxY },
      uHeight: { value: height },
      uColor: { value: new THREE.Color('#a8cbff') },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCenter;
      attribute float aPhase;
      attribute float aSpeed;
      attribute float aIsTop;
      attribute float aAlpha;

      uniform float uTime;
      uniform float uMaxY;
      uniform float uHeight;

      varying float vIsTop;
      varying float vAlpha;

      void main() {
        float p = fract(aPhase + (uTime * aSpeed) / uHeight);
        float baseY = uMaxY - p * uHeight;
        vec3 local = position - aCenter;

        // Slight slanted fall matching Blender's rain streak tilt + gentle breeze sway
        float swayX = sin(uTime * 0.9 + aPhase * 6.2831853) * 0.045;
        vec3 animated = vec3(
          aCenter.x + (p - 0.5) * 0.72 + local.x + swayX,
          baseY + local.y,
          aCenter.z - (p - 0.5) * 0.28 + local.z
        );

        float edgeFade = smoothstep(0.0, 0.11, p) * smoothstep(1.0, 0.87, p);
        vIsTop = aIsTop;
        vAlpha = aAlpha * edgeFade;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(animated, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vIsTop;
      varying float vAlpha;

      void main() {
        float streakGrad = mix(1.0, 0.18, vIsTop);
        float a = clamp(vAlpha * streakGrad, 0.0, 1.0);
        gl_FragColor = vec4(uColor * a * 1.35, a);
      }
    `,
  });

  const mesh = new THREE.Mesh(geom, material);
  mesh.name = 'Lluvia_Animada';
  mesh.frustumCulled = false;
  return { mesh, material };
}

/**
 * Adds a slightly wet reflective asphalt surface (with planar mirror video/light reflections
 * and faint animated raindrop ripple rings) sized for the 01pasoCebra street corridor.
 */
export function createDampRoadReflection(
  width: number,
  depth: number,
  accentHex: string
): { group: THREE.Group; overlayMat: THREE.ShaderMaterial } {
  const group = new THREE.Group();

  const reflector = new Reflector(new THREE.PlaneGeometry(width, depth), {
    clipBias: 0.003,
    textureWidth: 1024,
    textureHeight: 1024,
    color: 0x62728f,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0.001;
  group.add(reflector);

  const overlayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uAccent: { value: new THREE.Color(accentHex) },
      uSize: { value: new THREE.Vector2(width, depth) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uAccent;
      uniform vec2 uSize;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float rainRipple(vec2 wp, float t, float scale) {
        vec2 gv = fract(wp * scale) - 0.5;
        vec2 id = floor(wp * scale);
        float h = hash21(id);
        float life = fract(t * (0.65 + h * 0.45) + h * 7.13);
        vec2 offset = vec2(hash21(id + 3.1), hash21(id + 9.7)) - 0.5;
        float d = length(gv - offset * 0.42);
        float radius = life * 0.42;
        float ring = smoothstep(0.045, 0.0, abs(d - radius)) * (1.0 - life) * smoothstep(0.0, 0.08, life);
        return ring;
      }

      void main() {
        vec2 wp = (vUv - 0.5) * uSize;

        // Subtle asphalt grain + damp puddle variation
        float grain = noise(wp * 14.0) * 0.6 + noise(wp * 36.0) * 0.4;
        float puddleN = noise(wp * 0.48) * 0.65 + noise(wp * 1.15 + 4.2) * 0.35;
        float dampMask = smoothstep(0.32, 0.72, puddleN);

        // Keep the center road corridor slightly damper so the video reflects cleanly
        float centerLane = 1.0 - smoothstep(1.8, 5.4, abs(wp.x));
        float wetness = clamp(dampMask * 0.65 + centerLane * 0.38, 0.0, 1.0);

        // Animated raindrop ripple rings concentrated in damper spots
        float rippleA = rainRipple(wp, uTime, 0.95);
        float rippleB = rainRipple(wp + vec2(3.7, 1.9), uTime * 0.9, 1.35);
        float ripple = (rippleA * 0.6 + rippleB * 0.4) * (0.35 + wetness * 0.65);

        vec3 asphaltCol = mix(vec3(0.042, 0.048, 0.068), vec3(0.018, 0.023, 0.036), wetness);
        asphaltCol += (grain - 0.5) * 0.016;
        asphaltCol += mix(vec3(0.32, 0.42, 0.58), uAccent, 0.35) * ripple * 0.32;

        // Lower alpha = more planar video reflection visible through the damp road
        float alpha = mix(0.84, 0.56, wetness);
        alpha = clamp(alpha - ripple * 0.14, 0.38, 0.9);

        gl_FragColor = vec4(asphaltCol, alpha);
      }
    `,
  });

  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), overlayMat);
  overlay.rotation.x = -Math.PI / 2;
  overlay.position.y = 0.003;
  group.add(overlay);

  return { group, overlayMat };
}

/**
 * Adds a translucent wet-puddle Reflector film over 3D cobblestones so the
 * stones stay visible while showing a subtle video & neon reflection.
 */
export function createWetCobbleReflection(
  width: number,
  depth: number
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const cobbleReflectorShader = {
    name: 'WetCobbleReflectorShader',
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uSize: { value: new THREE.Vector2(width, depth) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix;
      varying vec4 vProjUv;
      varying vec2 vLocalUv;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vLocalUv = uv;
        vProjUv = textureMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform vec2 uSize;
      uniform float uTime;
      varying vec4 vProjUv;
      varying vec2 vLocalUv;
      #include <logdepthbuf_pars_fragment>

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec2 wp = (vLocalUv - 0.5) * uSize;

        // Organic puddle distribution + center bridge corridor dampness
        float puddleN = noise(wp * 0.42) * 0.65 + noise(wp * 1.15 + 3.7) * 0.35;
        float puddle = smoothstep(0.28, 0.72, puddleN);
        float centerBoost = 1.0 - smoothstep(1.8, 4.8, abs(wp.x));
        float wetness = clamp(0.16 + puddle * 0.56 + centerBoost * 0.28, 0.0, 1.0);

        // Subtle stone micro-distortion + gentle water shimmer
        vec2 micro = (vec2(
          noise(wp * 5.5 + uTime * 0.12),
          noise(wp * 5.5 + 17.3 - uTime * 0.1)
        ) - 0.5) * 0.022 * (1.0 - puddle * 0.55);

        vec4 projUv = vProjUv;
        projUv.xy += micro * projUv.w;
        vec4 refl = texture2DProj(tDiffuse, projUv);

        float luma = dot(refl.rgb, vec3(0.2126, 0.7152, 0.0722));
        float reflAlpha = wetness * (0.06 + smoothstep(0.05, 0.68, luma) * 0.28);

        // Soften reflection near bridge edges so curbs stay clean
        float edgeFade = 1.0 - smoothstep(0.42, 0.5, abs(vLocalUv.x - 0.5));
        float alpha = clamp(reflAlpha * edgeFade, 0.0, 0.38);
        vec3 col = mix(color * 0.28, refl.rgb, smoothstep(0.03, 0.35, luma));

        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  };

  const reflector = new Reflector(new THREE.PlaneGeometry(width, depth), {
    clipBias: 0.004,
    textureWidth: 1024,
    textureHeight: 1024,
    color: 0x3b4856,
    shader: cobbleReflectorShader,
  });

  const material = reflector.material as THREE.ShaderMaterial;
  material.transparent = true;
  material.depthWrite = false;

  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0.052;
  reflector.name = 'Wet_Cobble_Reflection';
  return { mesh: reflector, material };
}

/**
 * Samples the dominant ambient color of an HTMLVideoElement at a low cadence
 * using a tiny offscreen canvas, weighting saturated pixels slightly higher so
 * dark music videos still yield a tasteful, colorful Ambilight tint.
 */
export function createVideoColorSampler(): {
  sample: (video: HTMLVideoElement, out: THREE.Color, nowMs: number, intervalMs?: number) => THREE.Color;
} {
  const w = 16;
  const h = 9;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const raw = new THREE.Color('#0b1730');
  const smoothed = new THREE.Color('#0b1730');
  let lastMs = -Infinity;

  return {
    sample(video, out, nowMs, intervalMs = 90) {
      if (ctx && video.readyState >= 2 && nowMs - lastMs >= intervalMs) {
        lastMs = nowMs;
        try {
          ctx.drawImage(video, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let sumW = 0;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i] / 255;
            const g = data[i + 1] / 255;
            const b = data[i + 2] / 255;
            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const sat = maxC - minC;
            const lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
            // Favor mid-bright saturated tones so the sky doesn't turn muddy gray
            const weight = 0.25 + sat * 2.4 + lum * 0.45;
            sumR += r * weight;
            sumG += g * weight;
            sumB += b * weight;
            sumW += weight;
          }
          if (sumW > 0) {
            raw.setRGB(sumR / sumW, sumG / sumW, sumB / sumW);
          }
        } catch {
          // Keep previous color if frame cannot be read
        }
      }
      smoothed.lerp(raw, 0.06);
      out.copy(smoothed);
      return out;
    },
  };
}

/**
 * Large misty sky glow placed behind the street corridor so the background
 * subtly adopts the live color palette of the playing music video.
 */
export function createVideoAmbilightBackdrop(
  baseHex: string,
  width = 86,
  height = 46
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uBaseColor: { value: new THREE.Color(baseHex) },
      uVideoColor: { value: new THREE.Color('#00a6c7') },
      uStrength: { value: 0.46 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uVideoColor;
      uniform float uStrength;
      varying vec2 vUv;

      void main() {
        // Broad radial atmosphere centered behind the end of the street
        vec2 p = (vUv - vec2(0.5, 0.36)) * vec2(1.45, 1.35);
        float glow = exp(-dot(p, p) * 2.2);

        // Soft vertical horizon wash fading smoothly into deep night sky
        float horizon = exp(-abs(vUv.y - 0.24) * 3.1) * 0.55;
        float topFade = 1.0 - smoothstep(0.65, 1.0, vUv.y);
        float sideFade = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));

        float mask = clamp((glow * 0.85 + horizon) * sideFade, 0.0, 1.0);
        vec3 tinted = mix(uBaseColor, uVideoColor * 0.85, clamp(mask * uStrength, 0.0, 0.72));
        float alpha = clamp(mask * 0.78 * (0.35 + 0.65 * topFade), 0.0, 0.82);

        gl_FragColor = vec4(tinted, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.name = 'Video_Ambilight_Backdrop';
  mesh.renderOrder = -1;
  return { mesh, material };
}

