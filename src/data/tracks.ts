export type TrackId = 'musica1' | 'musica2' | 'musica3' | 'musica4';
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
    subtitle: 'SNOWY PINES & FROZEN ROAD',
    genre: 'INDIE ELECTRONIC · NIGHT WALK',
    blenderSource: '02snow_landscape.blend',
    videoUrl: asset('/videos/musica2.mp4'),
    modelUrl: asset('/models/02snow_landscape.glb'),
    accentHex: '#dff3ff',
    secondaryHex: '#38bdf8',
    fogHex: '#0b1424',
    fogDensity: 0.0095,
    bloomStrength: 0.52,
    sectorOrigin: [-88, 0, -24],
    cameraOffset: [0, 1.75, -14.5],
    lookAtOffset: [0, 2.35, -30.5],
    screenOffset: [0, 2.75, -30.5],
    screenSize: [7.6, 4.28],
    fov: 40,
    transitionDuration: 1.7,
  },
  musica3: {
    id: 'musica3',
    navLabel: 'MÚSICA 3',
    code: '03 // TRACK',
    title: 'MÚSICA 3',
    headlineLines: ['ANGEL VOX', 'CRIMSON', 'ECHO'],
    subtitle: 'WET COBBLESTONE BRIDGE // MISTY WATER',
    genre: 'CYBER ANIME WAVE · RETROWAVE',
    blenderSource: '03bridge.blend',
    videoUrl: asset('/videos/musica3.mp4'),
    modelUrl: asset('/models/03bridge.glb'),
    accentHex: '#7dd3fc',
    secondaryHex: '#f97316',
    fogHex: '#0c161c',
    fogDensity: 0.014,
    bloomStrength: 0.48,
    sectorOrigin: [0, 0, -108],
    cameraOffset: [0, 1.95, 24.5],
    lookAtOffset: [0, 2.25, 8.0],
    screenOffset: [0, 2.7, 8.0],
    screenSize: [8.0, 4.5],
    fov: 44,
    transitionDuration: 1.8,
  },
  musica4: {
    id: 'musica4',
    navLabel: 'MÚSICA 4',
    code: '04 // TRACK',
    title: 'MÚSICA 4',
    headlineLines: ['CRIMSON', 'PAVILION', 'LAKE'],
    subtitle: 'NIGHT LAKE PAVILION // LANTERN BRIDGE',
    genre: 'ORIENTAL SYNTH · NIGHT LAKE',
    blenderSource: '04pavilion.blend',
    videoUrl: asset('/videos/musica4.mp4'),
    modelUrl: asset('/models/04pavilion.glb'),
    accentHex: '#ff6b4a',
    secondaryHex: '#38bdf8',
    fogHex: '#070b14',
    fogDensity: 0.0085,
    bloomStrength: 0.5,
    sectorOrigin: [220, 0, -108],
    cameraOffset: [-10.0, 3.2, 13.5],
    lookAtOffset: [-7.4, 3.4, -2.5],
    screenOffset: [-9.8, 2.8, -1.0],
    screenSize: [4.6, 2.59],
    fov: 45,
    transitionDuration: 1.8,
  },
};

export const MENU_TRACKS: TrackId[] = ['musica1', 'musica2', 'musica3', 'musica4'];
