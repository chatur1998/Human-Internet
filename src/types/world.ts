/**
 * World configuration types.
 *
 * A world is *data*, not code: every world runs on the same engine, avatar,
 * camera, collision, interaction and UI systems. A world only supplies its
 * look and feel (colours, lighting, materials, models, ambience, music).
 * Adding a new world = adding a new config object to the registry.
 */

/** Hex colour string, e.g. "#ffcc88". */
export type HexColor = `#${string}`;

export type WorldId = 'fantasy' | 'modern' | 'futuristic';

export interface WorldEnvironment {
  skyColor: HexColor;
  groundColor: HexColor;
  pathColor: HexColor;
  plazaColor: HexColor;
  fogColor: HexColor;
  /** Exponential fog density. ~0.005 is light haze, ~0.02 is thick. */
  fogDensity: number;
  ambientColor: HexColor;
  ambientIntensity: number;
  sunColor: HexColor;
  sunIntensity: number;
  /** Direction the sunlight travels (normalised by the engine). */
  sunDirection: readonly [number, number, number];
  /** Colour of decorative lights (lanterns, streetlights, neon strips). */
  lampColor: HexColor;
  foliageColor: HexColor;
  trunkColor: HexColor;
}

export interface WorldBuildingStyle {
  wallColor: HexColor;
  roofColor: HexColor;
  trimColor: HexColor;
  /** Roof silhouette used by the procedural placeholder buildings. */
  roofShape: 'gable' | 'flat' | 'dome';
  /** Optional glow applied to trims (used by the futuristic world). */
  trimEmissive?: HexColor;
}

/** Colours used by 2D UI when this world is selected or previewed. */
export interface WorldUiTheme {
  accent: HexColor;
  surface: HexColor;
  text: HexColor;
}

/**
 * Reference to a licensed 3D asset. Empty in Milestone 1 (all geometry is
 * procedural); populated from Milestone 2 onwards.
 */
export interface WorldAssetRef {
  key: string;
  url: string;
  licence: string;
  source: string;
}

export interface WorldConfig {
  id: WorldId;
  name: string;
  tagline: string;
  description: string;
  ui: WorldUiTheme;
  environment: WorldEnvironment;
  buildingStyle: WorldBuildingStyle;
  assets: readonly WorldAssetRef[];
  /** Content ID of the ambient/background track (Milestone 5+). */
  ambienceTrackId?: string;
}
