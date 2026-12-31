export type TrackId = 'musica1' | 'musica2' | 'musica3';
export type WorldId = 'home' | TrackId;

const base = import.meta.env.BASE_URL;
export const asset = (path: string): string => `${base}${path.replace(/^\//, '')}`;

/**
 * Control centralizado de intensidad de las luces neón de los videos y escenas 3D.
 * Puedes ajustar estos valores libremente a tu gusto:
 */
export const NEON_INTENSITY = {
  /** Brillo base del marco neón alrededor de cada video (ej: 0.8 suave, 1.35 equilibrado, 2.2 intenso) */
  frameBase: 0.95,
  /** Pulso extra del marco neón al ritmo del bajo de la música */
  frameAudioBoost: 0.6,
  /** Intensidad del halo luminoso detrás de cada pantalla (0.0 a 1.0+) */
  haloBase: 0.29,
  /** Pulso extra del halo trasero con el audio */
  haloAudioBoost: 0.27,
  /** Fuerza de las luces reales (PointLight) que iluminan el suelo húmedo y el modelo 3D */
  lightBase: 12.6,
  /** Pulso extra de las luces reales con el bajo */
  lightAudioBoost: 16.8,
  /** Brillo neón de lámparas/flores/emisiones dentro de los modelos Blender 3D */
  blenderEmissive: 0.88,
};

export interface WorldConfig {
  id: WorldId;
  navLabel: string;
  code: string;
  title: string;
  headlineLines: string[];
  subtitle: string;
  genre: string;
  blenderSource: string;
  videoUrl: string;
  modelUrl?: string;
  accentHex: string;
  secondaryHex: string;
  fogHex: string;
  fogDensity: number;
  bloomStrength: number;
  sectorOrigin: [number, number, number];
  cameraOffset: [number, number, number];
  lookAtOffset: [number, number, number];
  screenOffset: [number, number, number];
  screenSize: [number, number];
  fov: number;
  transitionDuration: number;
}

export const WORLDS: Record<WorldId, WorldConfig> = {
  home: {
    id: 'home',
    navLabel: 'INICIO',
    code: '00 // HUB',
    title: 'NEON SONIC',
    headlineLines: ['NEON', 'SONIC', 'ARCHIVE'],
    subtitle: 'PORTAL AUDIOVISUAL 3D // ELIGE UNA FRECUENCIA',
    genre: 'CYBERPUNK AUDIO STAGE',
    blenderSource: 'ruinas.png + Street Portal',
    videoUrl: asset('/videos/musica1.mp4'),
    accentHex: '#00f0ff',
    secondaryHex: '#ff007f',
    fogHex: '#050711',
    fogDensity: 0.026,
    bloomStrength: 0.48,
    sectorOrigin: [0, 0, 0],
    cameraOffset: [0, 2.35, 11.4],
    lookAtOffset: [0, 2.35, 0],
    screenOffset: [0, 2.55, -0.8],
    screenSize: [8.2, 4.6],
    fov: 45,
    transitionDuration: 1.5,
  },
  musica1: {
    id: 'musica1',
    navLabel: 'MÚSICA 1',
    code: '01 // TRACK',
    title: 'MÚSICA 1',
    headlineLines: ['TUNDRA', 'FALCON', 'NOCTURNE'],
    subtitle: 'NEO-TOKYO RAIN // PASO DE CEBRA 3D',
    genre: 'DARK SYNTHWAVE · 1080P',
    blenderSource: '01pasoCebra.blend',
    videoUrl: asset('/videos/musica1.mp4'),
    modelUrl: asset('/models/01pasoCebra.glb'),
    accentHex: '#00f0ff',
    secondaryHex: '#7c3aed',
    fogHex: '#040914',
    fogDensity: 0.024,
    bloomStrength: 0.50,
    sectorOrigin: [88, 0, -24],
    cameraOffset: [0, 2.6, 12.2],
    lookAtOffset: [0, 2.4, -1.5],
    screenOffset: [0, 2.85, -3.5],
    screenSize: [8.8, 4.95],
    fov: 46,
    transitionDuration: 1.65,
  },
  musica2: {
    id: 'musica2',
    navLabel: 'MÚSICA 2',
    code: '02 // TRACK',
    title: 'MÚSICA 2',
    headlineLines: ['STARLIT', 'DEER', 'DRIFT'],
    subtitle: 'BIOLUMINESCENT GROVE // FOREST 3D',
    genre: 'INDIE ELECTRONIC · NIGHT WALK',
    blenderSource: 'Forest+landscape.blend',
    videoUrl: asset('/videos/musica2.mp4'),
    modelUrl: asset('/models/forest-landscape.glb'),
    accentHex: '#38bdf8',
    secondaryHex: '#f97316',
    fogHex: '#040816',
    fogDensity: 0.025,
    bloomStrength: 0.49,
    sectorOrigin: [-88, 0, -24],
    cameraOffset: [0, 2.5, 11.8],
    lookAtOffset: [0, 2.4, -1.5],
    screenOffset: [0, 2.85, -3.2],
    screenSize: [8.6, 4.85],
    fov: 46,
    transitionDuration: 1.7,
  },
  musica3: {
    id: 'musica3',
    navLabel: 'MÚSICA 3',
    code: '03 // TRACK',
    title: 'MÚSICA 3',
    headlineLines: ['ANGEL VOX', 'CRIMSON', 'ECHO'],
    subtitle: 'SNOWY PINES & FROZEN ROAD',
    genre: 'CYBER ANIME WAVE · RETROWAVE',
    blenderSource: 'snow_landscape.blend',
    videoUrl: asset('/videos/musica3.mp4'),
    modelUrl: asset('/models/snow_landscape.glb'),
    accentHex: '#dff3ff',
    secondaryHex: '#38bdf8',
    fogHex: '#0d0414',
    fogDensity: 0.01,
    bloomStrength: 0.53,
    sectorOrigin: [0, 0, -108],
    cameraOffset: [0, 2.55, 11.6],
    lookAtOffset: [0, 2.45, -1.5],
    screenOffset: [0, 2.85, -3.2],
    screenSize: [8.6, 4.85],
    fov: 46,
    transitionDuration: 1.8,
  },
};

export const MENU_TRACKS: TrackId[] = ['musica1', 'musica2', 'musica3'];
