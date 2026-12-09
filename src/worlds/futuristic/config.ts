import type { WorldConfig } from '@/types/world';

export const futuristicWorld: WorldConfig = {
  id: 'futuristic',
  name: 'Meridian',
  tagline: 'A futuristic settlement',
  description:
    'Geometric architecture, illuminated walkways and soft holographic light under a dusk sky. Exploratory and imaginative.',
  ui: { accent: '#7cf0e0', surface: '#0e1226', text: '#e4ecff' },
  environment: {
    skyColor: '#1b2347',
    groundColor: '#1d2236',
    pathColor: '#2f3a5c',
    plazaColor: '#283252',
    fogColor: '#232c55',
    fogDensity: 0.014,
    ambientColor: '#8fa4ff',
    ambientIntensity: 0.45,
    sunColor: '#b9c6ff',
    sunIntensity: 0.9,
    sunDirection: [0.5, -1, 0.3],
    lampColor: '#7cf0e0',
    foliageColor: '#5b4fd1',
    trunkColor: '#3a3f5c',
  },
  buildingStyle: {
    wallColor: '#c9d2ea',
    roofColor: '#3a4470',
    trimColor: '#7cf0e0',
    roofShape: 'dome',
    trimEmissive: '#3fd8c6',
  },
  assets: [],
};
