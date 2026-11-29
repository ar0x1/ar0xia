export type GraphicsPresetId = 'low' | 'medium' | 'high' | 'ultra';

export type RenderBackendPreference = 'auto' | 'webgpu' | 'webgl2';

export type ActiveRenderBackend = 'webgpu' | 'webgl2';

export type LightingMoodId = 'morning' | 'midday' | 'golden-hour' | 'twilight';

export type SceneModeId = 'environment' | 'calibration';

export type CameraModeId = 'third-person' | 'free-orbit';

export type WaterWaveDetail = 'low' | 'medium' | 'high';

export interface GraphicsPresetConfig {
  readonly id: GraphicsPresetId;
  readonly label: string;
  readonly maxPixelRatio: number;
  readonly resolutionScale: number;
  readonly antialias: boolean;
  readonly anisotropy: number;
  readonly shadowsEnabled: boolean;
  readonly shadowMapSize: number;
  readonly toneMappingExposure: number;
  readonly colorGradingSaturation: number;
  readonly fogDensity: number;
  readonly cameraFar: number;
  readonly terrainSegments: number;
  readonly grassInstanceCount: number;
  readonly grassDrawDistanceM: number;
  readonly treeInstanceCount: number;
  readonly rockInstanceCount: number;
  readonly waterWaveDetail: WaterWaveDetail;
  readonly windAnimationEnabled: boolean;
}

export interface LightingMoodConfig {
  readonly id: LightingMoodId;
  readonly label: string;
  readonly sunAzimuthDeg: number;
  readonly sunElevationDeg: number;
  readonly sunColorHex: number;
  readonly sunIntensity: number;
  readonly rimColorHex: number;
  readonly rimIntensity: number;
  readonly ambientColorHex: number;
  readonly ambientIntensity: number;
  readonly hemiSkyColorHex: number;
  readonly hemiGroundColorHex: number;
  readonly hemiIntensity: number;
  readonly skyZenithHex: number;
  readonly skyMidHex: number;
  readonly skyHorizonHex: number;
  readonly sunHaloHex: number;
  readonly hazeColorHex: number;
  readonly hazeDensityMultiplier: number;
  readonly exposureMultiplier: number;
}

export interface RuntimeConfig {
  readonly fixedTimestepHz: number;
  readonly maxSubSteps: number;
  readonly maxFrameDeltaSec: number;
  readonly pauseOnHidden: boolean;
  readonly initialCameraFovDeg: number;
  readonly mouseSensitivity: number;
  readonly wheelZoomSensitivity: number;
}

export interface DevelopmentConfig {
  readonly debugOverlayVisible: boolean;
  readonly showReferenceGrid: boolean;
  readonly showEnvironmentGrid: boolean;
  readonly enableShaderErrorChecks: boolean;
}

export interface EngineConfig {
  readonly appVersion: string;
  readonly milestone: string;
  readonly sceneMode: SceneModeId;
  readonly initialCameraMode: CameraModeId;
  readonly backendPreference: RenderBackendPreference;
  readonly initialPreset: GraphicsPresetId;
  readonly initialLightingMood: LightingMoodId;
  readonly runtime: RuntimeConfig;
  readonly development: DevelopmentConfig;
}

export const GRAPHICS_PRESET_ORDER: readonly GraphicsPresetId[] = [
  'low',
  'medium',
  'high',
  'ultra',
];

export const LIGHTING_MOOD_ORDER: readonly LightingMoodId[] = [
  'morning',
  'midday',
  'golden-hour',
  'twilight',
];

export const GRAPHICS_PRESETS: Readonly<Record<GraphicsPresetId, GraphicsPresetConfig>> = {
  low: {
    id: 'low',
    label: 'Low (Mobile / Min PC)',
    maxPixelRatio: 1.25,
    resolutionScale: 0.85,
    antialias: false,
    anisotropy: 1,
    shadowsEnabled: false,
    shadowMapSize: 1024,
    toneMappingExposure: 1.04,
    colorGradingSaturation: 1.08,
    fogDensity: 0.0029,
    cameraFar: 1650,
    terrainSegments: 112,
    grassInstanceCount: 4200,
    grassDrawDistanceM: 58,
    treeInstanceCount: 85,
    rockInstanceCount: 75,
    waterWaveDetail: 'low',
    windAnimationEnabled: true,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    maxPixelRatio: 1.5,
    resolutionScale: 1.0,
    antialias: true,
    anisotropy: 2,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    toneMappingExposure: 1.06,
    colorGradingSaturation: 1.12,
    fogDensity: 0.0024,
    cameraFar: 2100,
    terrainSegments: 160,
    grassInstanceCount: 10500,
    grassDrawDistanceM: 86,
    treeInstanceCount: 145,
    rockInstanceCount: 130,
    waterWaveDetail: 'medium',
    windAnimationEnabled: true,
  },
  high: {
    id: 'high',
    label: 'High (Recommended PC)',
    maxPixelRatio: 1.75,
    resolutionScale: 1.0,
    antialias: true,
    anisotropy: 4,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    toneMappingExposure: 1.08,
    colorGradingSaturation: 1.14,
    fogDensity: 0.0019,
    cameraFar: 2600,
    terrainSegments: 216,
    grassInstanceCount: 20000,
    grassDrawDistanceM: 114,
    treeInstanceCount: 210,
    rockInstanceCount: 185,
    waterWaveDetail: 'high',
    windAnimationEnabled: true,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra (High-End PC)',
    maxPixelRatio: 2.0,
    resolutionScale: 1.0,
    antialias: true,
    anisotropy: 8,
    shadowsEnabled: true,
    shadowMapSize: 4096,
    toneMappingExposure: 1.09,
    colorGradingSaturation: 1.15,
    fogDensity: 0.0016,
    cameraFar: 3100,
    terrainSegments: 256,
    grassInstanceCount: 28000,
    grassDrawDistanceM: 142,
    treeInstanceCount: 265,
    rockInstanceCount: 240,
    waterWaveDetail: 'high',
    windAnimationEnabled: true,
  },
};

export const LIGHTING_MOODS: Readonly<Record<LightingMoodId, LightingMoodConfig>> = {
  morning: {
    id: 'morning',
    label: 'Crisp Morning',
    sunAzimuthDeg: 52,
    sunElevationDeg: 28,
    sunColorHex: 0xfff1d6,
    sunIntensity: 2.55,
    rimColorHex: 0x7cc4ff,
    rimIntensity: 0.52,
    ambientColorHex: 0x6b86a8,
    ambientIntensity: 0.36,
    hemiSkyColorHex: 0xa6d8ff,
    hemiGroundColorHex: 0x4b6b4a,
    hemiIntensity: 0.88,
    skyZenithHex: 0x1d4f9c,
    skyMidHex: 0x5ca4eb,
    skyHorizonHex: 0xdff2ff,
    sunHaloHex: 0xffe4b5,
    hazeColorHex: 0xcbe6fa,
    hazeDensityMultiplier: 1.0,
    exposureMultiplier: 1.02,
  },
  midday: {
    id: 'midday',
    label: 'Highland Midday',
    sunAzimuthDeg: 24,
    sunElevationDeg: 56,
    sunColorHex: 0xfff9ec,
    sunIntensity: 2.75,
    rimColorHex: 0x8ad0ff,
    rimIntensity: 0.42,
    ambientColorHex: 0x748fb3,
    ambientIntensity: 0.38,
    hemiSkyColorHex: 0xb0dcff,
    hemiGroundColorHex: 0x51734d,
    hemiIntensity: 0.92,
    skyZenithHex: 0x16438c,
    skyMidHex: 0x4b94e6,
    skyHorizonHex: 0xd4ecff,
    sunHaloHex: 0xfff3d1,
    hazeColorHex: 0xc5e2fa,
    hazeDensityMultiplier: 0.82,
    exposureMultiplier: 1.0,
  },
  'golden-hour': {
    id: 'golden-hour',
    label: 'Golden Sunset',
    sunAzimuthDeg: -62,
    sunElevationDeg: 14,
    sunColorHex: 0xffb36b,
    sunIntensity: 2.45,
    rimColorHex: 0x8fa8ff,
    rimIntensity: 0.58,
    ambientColorHex: 0x6e5e8a,
    ambientIntensity: 0.34,
    hemiSkyColorHex: 0xffcfa3,
    hemiGroundColorHex: 0x4a4656,
    hemiIntensity: 0.78,
    skyZenithHex: 0x282c66,
    skyMidHex: 0x7b639e,
    skyHorizonHex: 0xffba82,
    sunHaloHex: 0xff9e54,
    hazeColorHex: 0xf2bf9b,
    hazeDensityMultiplier: 1.18,
    exposureMultiplier: 1.04,
  },
  twilight: {
    id: 'twilight',
    label: 'Aether Twilight',
    sunAzimuthDeg: -125,
    sunElevationDeg: 22,
    sunColorHex: 0x8ec5ff,
    sunIntensity: 1.35,
    rimColorHex: 0x38bdf8,
    rimIntensity: 0.62,
    ambientColorHex: 0x30446e,
    ambientIntensity: 0.44,
    hemiSkyColorHex: 0x5c87c4,
    hemiGroundColorHex: 0x223244,
    hemiIntensity: 0.68,
    skyZenithHex: 0x0b1633,
    skyMidHex: 0x1c3a6e,
    skyHorizonHex: 0x4d79a8,
    sunHaloHex: 0x99d5ff,
    hazeColorHex: 0x3b5f8c,
    hazeDensityMultiplier: 1.12,
    exposureMultiplier: 0.96,
  },
};

function parsePresetId(raw: string | null): GraphicsPresetId | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === 'low' ||
    normalized === 'medium' ||
    normalized === 'high' ||
    normalized === 'ultra'
  ) {
    return normalized;
  }
  return null;
}

function parseLightingMood(raw: string | null): LightingMoodId | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === 'morning' ||
    normalized === 'midday' ||
    normalized === 'golden-hour' ||
    normalized === 'twilight'
  ) {
    return normalized;
  }
  return null;
}

function parseSceneMode(raw: string | null): SceneModeId {
  if (!raw) return 'environment';
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'calibration' || normalized === 'm1') {
    return 'calibration';
  }
  return 'environment';
}

function parseBackendPreference(raw: string | null): RenderBackendPreference {
  if (!raw) return 'auto';
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'webgpu' || normalized === 'webgl2' || normalized === 'auto') {
    return normalized;
  }
  if (normalized === 'webgl') {
    return 'webgl2';
  }
  return 'auto';
}

function parseBooleanParam(raw: string | null, fallback: boolean): boolean {
  if (raw === null) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on') {
    return true;
  }
  if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off') {
    return false;
  }
  return fallback;
}

function parseClampedFov(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(38, Math.min(85, parsed));
}

function parseClampedSensitivity(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0.2, Math.min(3.0, parsed));
}

function parseCameraMode(raw: string | null, sceneMode: SceneModeId): CameraModeId {
  if (sceneMode === 'calibration') return 'free-orbit';
  if (!raw) return 'third-person';
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'free' || normalized === 'free-orbit' || normalized === 'orbit') {
    return 'free-orbit';
  }
  return 'third-person';
}

export function getNextGraphicsPreset(current: GraphicsPresetId): GraphicsPresetId {
  const index = GRAPHICS_PRESET_ORDER.indexOf(current);
  const nextIndex = (index + 1) % GRAPHICS_PRESET_ORDER.length;
  return GRAPHICS_PRESET_ORDER[nextIndex] ?? 'high';
}

export function getNextLightingMood(current: LightingMoodId): LightingMoodId {
  const index = LIGHTING_MOOD_ORDER.indexOf(current);
  const nextIndex = (index + 1) % LIGHTING_MOOD_ORDER.length;
  return LIGHTING_MOOD_ORDER[nextIndex] ?? 'morning';
}

export function resolveEngineConfig(
  searchString: string = typeof window !== 'undefined' ? window.location.search : '',
  isCoarsePointerDevice: boolean = false,
  savedPreset?: GraphicsPresetId,
): EngineConfig {
  const params = new URLSearchParams(searchString);
  const defaultPreset: GraphicsPresetId = isCoarsePointerDevice ? 'medium' : 'high';
  const initialPreset = parsePresetId(params.get('preset')) ?? savedPreset ?? defaultPreset;
  const initialLightingMood = parseLightingMood(params.get('mood')) ?? 'morning';
  const sceneMode = parseSceneMode(params.get('scene'));
  const initialCameraMode = parseCameraMode(params.get('camera'), sceneMode);
  const backendPreference = parseBackendPreference(params.get('backend'));
  const debugOverlayVisible = parseBooleanParam(params.get('debug'), false);
  const showReferenceGrid = parseBooleanParam(params.get('grid'), true);
  const showEnvironmentGrid = parseBooleanParam(params.get('grid'), false);
  const initialCameraFovDeg = parseClampedFov(params.get('fov'), 55);
  const mouseSensitivity = parseClampedSensitivity(params.get('sens'), 1.0);

  return {
    appVersion: '0.9.0',
    milestone: 'M9 — The Waterline Territories / Connected World Expansion',
    sceneMode,
    initialCameraMode,
    backendPreference,
    initialPreset,
    initialLightingMood,
    runtime: {
      fixedTimestepHz: 60,
      maxSubSteps: 4,
      maxFrameDeltaSec: 0.1,
      pauseOnHidden: true,
      initialCameraFovDeg,
      mouseSensitivity,
      wheelZoomSensitivity: 1.0,
    },
    development: {
      debugOverlayVisible,
      showReferenceGrid,
      showEnvironmentGrid,
      enableShaderErrorChecks: import.meta.env.DEV,
    },
  };
}
