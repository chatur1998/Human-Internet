import type { WorldConfig } from '@/types/world';
import { fantasyAssets } from './assets.generated';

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
  // Built by `npm run assets:build:fantasy` from the CC0 packs listed there.
  // Slots without a model (lamps) use placeholder geometry.
  assets: fantasyAssets,
  proceduralProps: ['cart', 'hay', 'haystack', 'trough'],
  laneSurface: 'dirt',
  colorGrade: { vignette: 1.6, saturation: 6, warmth: 14 },
  enchantments: 'fantasy',
  // Warm storybook palette through the day; lanterns light up at dusk.
  dayCycle: [
    { hour: 0, skyTop: '#120c36', skyHorizon: '#3a2c74', fogColor: '#2a2358', fogDensity: 0.0042, lightColor: '#c8bcff', lightIntensity: 0.85, ambientColor: '#8a7cc8', ambientIntensity: 0.88, lampGlow: 1, stars: 1 },
    { hour: 4.8, skyTop: '#140e36', skyHorizon: '#3a2a66', fogColor: '#2a2250', fogDensity: 0.0042, lightColor: '#c4baff', lightIntensity: 0.82, ambientColor: '#8a7ec0', ambientIntensity: 0.85, lampGlow: 1, stars: 0.9 },
    { hour: 6.2, skyTop: '#4a5f9c', skyHorizon: '#f0a07a', fogColor: '#c99a92', fogDensity: 0.0038, lightColor: '#ffae78', lightIntensity: 0.95, ambientColor: '#c7a8b8', ambientIntensity: 0.5, lampGlow: 0.6, stars: 0.15 },
    { hour: 8.5, skyTop: '#5d95dc', skyHorizon: '#d6e6f2', fogColor: '#d9e3ec', fogDensity: 0.0028, lightColor: '#fff0d6', lightIntensity: 1.45, ambientColor: '#dfe8f5', ambientIntensity: 0.62, lampGlow: 0, stars: 0 },
    { hour: 13, skyTop: '#4e8fe2', skyHorizon: '#cfe4f6', fogColor: '#d4e4f2', fogDensity: 0.0024, lightColor: '#fffaf0', lightIntensity: 1.6, ambientColor: '#e8f0fb', ambientIntensity: 0.66, lampGlow: 0, stars: 0 },
    { hour: 16.3, skyTop: '#5a92d8', skyHorizon: '#f1dcc0', fogColor: '#ead8c2', fogDensity: 0.0028, lightColor: '#ffe3b4', lightIntensity: 1.55, ambientColor: '#fbe7d0', ambientIntensity: 0.6, lampGlow: 0, stars: 0 },
    { hour: 18.2, skyTop: '#5d72b0', skyHorizon: '#f6ad6e', fogColor: '#eeb183', fogDensity: 0.0036, lightColor: '#ffae5a', lightIntensity: 1.45, ambientColor: '#ffcfa3', ambientIntensity: 0.55, lampGlow: 0.45, stars: 0 },
    { hour: 19.4, skyTop: '#2e2266', skyHorizon: '#e0785e', fogColor: '#7f5478', fogDensity: 0.004, lightColor: '#ffa070', lightIntensity: 0.9, ambientColor: '#b09ad0', ambientIntensity: 0.8, lampGlow: 1, stars: 0.3 },
    { hour: 20.6, skyTop: '#160f3e', skyHorizon: '#40307a', fogColor: '#2c245a', fogDensity: 0.0042, lightColor: '#c8bcff', lightIntensity: 0.85, ambientColor: '#8a7cc8', ambientIntensity: 0.88, lampGlow: 1, stars: 0.85 },
  ],
};
