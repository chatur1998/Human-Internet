import type { WorldConfig } from '@/types/world';

export const fantasyWorld: WorldConfig = {
  id: 'fantasy',
  name: 'Lanternhollow',
  tagline: 'A medieval fantasy town',
  description:
    'Cobblestone lanes, timber-framed houses and lantern light around an old town square. Warm, a little mysterious, a little whimsical.',
  ui: { accent: '#e0a458', surface: '#2a1f1a', text: '#f5e9d7' },
  environment: {
    skyColor: '#f2c48d',
    groundColor: '#5f7a3a',
    pathColor: '#9a8b78',
    plazaColor: '#a89a86',
    fogColor: '#e8b98a',
    fogDensity: 0.012,
    ambientColor: '#ffe2bd',
    ambientIntensity: 0.55,
    sunColor: '#ffc98a',
    sunIntensity: 1.6,
    sunDirection: [-0.6, -1, 0.4],
    lampColor: '#ffb347',
    foliageColor: '#3f6b2a',
    trunkColor: '#5a3d26',
  },
  buildingStyle: {
    wallColor: '#e6d3b3',
    roofColor: '#8c3b2a',
    trimColor: '#4a3426',
    roofShape: 'gable',
  },
  assets: [],
};
