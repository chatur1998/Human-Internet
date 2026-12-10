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

/**
 * How the world looks at one hour of the day. The engine blends between
 * keyframes (wrapping past midnight) and follows the visitor's local time.
 */
export interface SkyKeyframe {
  /** 0..24 */
  hour: number;
  skyTop: HexColor;
  skyHorizon: HexColor;
  fogColor: HexColor;
  /** Exponential (EXP2) fog density. */
  fogDensity: number;
  /** Colour/intensity of the main directional light (the sun, or the moon at night). */
  lightColor: HexColor;
  lightIntensity: number;
  ambientColor: HexColor;
  ambientIntensity: number;
  /** 0 = lanterns off, 1 = fully lit. */
  lampGlow: number;
  /** 0 = no stars, 1 = full starry sky. */
  stars: number;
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
 * Asset slots the shared town knows how to fill. Placement is shared (see
 * townLayout); each world only says which model goes in which slot. A slot
 * with no model, or whose file is missing, falls back to procedural geometry.
 */
export type AssetKey =
  // Player and the three enterable buildings + the square's centrepiece
  | 'avatar'
  | 'building-library'
  | 'building-music-room'
  | 'building-gallery'
  | 'landmark'
  // Scenery buildings (not enterable)
  | 'house'
  | 'inn'
  | 'workshop'
  | 'tower'
  | 'windmill'
  | 'castle'
  | 'construction'
  | 'field'
  | 'wall'
  | 'wall-gate'
  | 'wall-tower'
  | 'fence'
  // Props and people
  | 'market-stall'
  | 'barrel'
  | 'crate'
  | 'sack'
  | 'lumber'
  | 'wheelbarrow'
  | 'bucket'
  | 'flag'
  | 'lamp'
  | 'villager'
  // Farm life
  | 'cart'
  | 'hay'
  | 'haystack'
  | 'trough'
  | 'crop'
  | 'animal'
  // Nature and backdrop
  | 'tree'
  | 'pine'
  | 'forest-tree'
  | 'forest-pine'
  | 'bush'
  | 'flowers'
  | 'grass'
  | 'rock'
  | 'hill'
  | 'mountain'
  | 'cloud';

/**
 * Reference to a licensed GLB model that fills one asset slot. Several refs
 * with the same key are variants: each placement picks one deterministically.
 */
export interface WorldAssetRef {
  key: AssetKey;
  /** Path under /public, e.g. "/assets/worlds/fantasy/tree.glb". */
  url: string;
  licence: string;
  /** Where the model came from (pack name + author/site), for attribution records. */
  source: string;
  /**
   * Extra yaw (radians) so the model faces local +z: the avatar's forward,
   * or a building's door side. Packs differ, so this is set per model.
   */
  rotationY?: number;
  /**
   * Multiplier applied after automatic fitting. Buildings are fitted to their
   * footprint, the avatar to 1.8 m tall and props to a typical height.
   */
  scale?: number;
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
  /**
   * Lighting through the day. Worlds without one keep a fixed look built
   * from `environment`.
   */
  dayCycle?: readonly SkyKeyframe[];
  /**
   * Scenery kinds this world draws with built-in procedural models when it
   * has no GLB for them (e.g. carts and hay in a medieval town). Kinds not
   * listed and without a model are simply left out, so a modern town
   * doesn't get haystacks.
   */
  proceduralProps?: readonly AssetKey[];
  /**
   * Optional film look: vignette strength (~0.5–2), saturation (−100..100,
   * negative = muted) and warmth (0..100, a sepia-ish push in the shadows).
   */
  colorGrade?: { vignette: number; saturation: number; warmth: number };
  /** Ground surface for the outer lanes/ring road ('dirt' feels older). */
  laneSurface?: 'cobble' | 'dirt' | 'paving';
  /**
   * Procedural look for worlds without (enough) models: 'storybook' builds
   * pastel townhouses, puffy trees, cafés, a carousel and a Ferris wheel.
   */
  look?: 'storybook' | 'solarpunk';
  /** The enchantment layer: magic, lights and moving things that bring the town to life. */
  enchantments?: 'fantasy' | 'storybook' | 'solarpunk';
  /** Content ID of the ambient/background track (Milestone 5+). */
  ambienceTrackId?: string;
}
