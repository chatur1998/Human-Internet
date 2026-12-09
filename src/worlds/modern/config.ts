import type { WorldConfig } from '@/types/world';

export const modernWorld: WorldConfig = {
  id: 'modern',
  name: 'Linden Quarter',
  tagline: 'A modern walkable town',
  description:
    'Tree-lined pedestrian streets, glass fronts, cafés and bookshops around a sunny plaza. Familiar, welcoming and lively.',
  ui: { accent: '#4f8a8b', surface: '#eef1ee', text: '#1f2a2b' },
  environment: {
    skyColor: '#cfe3f0',
    groundColor: '#7fa364',
    pathColor: '#c9c4bb',
    plazaColor: '#dcd6cc',
    fogColor: '#d8e6ee',
    fogDensity: 0.006,
    ambientColor: '#ffffff',
    ambientIntensity: 0.7,
    sunColor: '#fff4e0',
    sunIntensity: 1.8,
    sunDirection: [-0.4, -1, -0.5],
    lampColor: '#fff1c9',
    foliageColor: '#4c8a3c',
    trunkColor: '#5b4a3b',
  },
  buildingStyle: {
    wallColor: '#f3f1ec',
    roofColor: '#3d4a52',
    trimColor: '#8fb3c4',
    roofShape: 'flat',
  },
  assets: [],
};
