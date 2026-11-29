import {
  clamp,
  color,
  cos,
  float,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  time,
  uniform,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { AssetHandle, AssetManager } from '../assets/AssetManager';
import type { WaterWaveDetail } from '../config/EngineConfig';

export interface StylizedWaterOptions {
  readonly id?: string;
  readonly shallowColorHex?: number;
  readonly deepColorHex?: number;
  readonly foamColorHex?: number;
  readonly opacity?: number;
  readonly flowSpeed?: number;
  readonly waveDetail?: WaterWaveDetail;
}

export interface StylizedWaterController {
  readonly material: THREE.MeshStandardNodeMaterial;
  readonly handle: AssetHandle<THREE.MeshStandardNodeMaterial>;
  setRain(intensity: number): void;
  setWaveDetail(detail: WaterWaveDetail): void;
  setColors(shallowHex: number, deepHex: number): void;
}

/**
 * M2–M4 Reusable Stylized Anime Water Material Foundation.
 *
 * Supports:
 * - Animated TSL vertex surface waves + analytical perturbed wave normals
 * - Configurable shallow-turquoise to deep-cerulean depth/channel color ramp
 * - Animated river current ribbons & shoreline foam bands
 * - Translucent specular water reflection with preset-scalable wave amplitude
 */
export function createStylizedWaterMaterial(
  assetManager: AssetManager,
  options?: StylizedWaterOptions,
): StylizedWaterController {
  const id = options?.id ?? 'm2:mat:stylized-water';
  const uShallowColor = uniform(new THREE.Color(options?.shallowColorHex ?? 0x35d6c4));
  const uDeepColor = uniform(new THREE.Color(options?.deepColorHex ?? 0x0f568f));
  const uFoamColor = uniform(new THREE.Color(options?.foamColorHex ?? 0xf0fbff));
  const uBaseOpacity = uniform(options?.opacity ?? 0.84);
  const uFlowSpeed = uniform(options?.flowSpeed ?? 0.85);
  const uWaveAmp = uniform(waveAmpForDetail(options?.waveDetail ?? 'high'));
  const uFoamIntensity = uniform(foamForDetail(options?.waveDetail ?? 'high'));

  const t = time.mul(uFlowSpeed);
  const wx = positionWorld.x;
  const wz = positionWorld.z;

  // Multi-directional gentle surface ripple displacement
  const waveA = sin(wx.mul(0.55).add(t.mul(1.8))).mul(cos(wz.mul(0.42).sub(t.mul(1.4))));
  const waveB = sin(wz.mul(0.95).sub(t.mul(2.4)).add(wx.mul(0.32))).mul(0.5);
  const combinedHeight = waveA.add(waveB).mul(uWaveAmp);

  // Analytical surface normal perturbation for crisp sunlight glints
  const dHx = cos(wx.mul(0.55).add(t.mul(1.8)))
    .mul(0.11)
    .add(cos(wz.mul(0.95).sub(t.mul(2.4)).add(wx.mul(0.32))).mul(0.04));
  const dHz = sin(wz.mul(0.42).sub(t.mul(1.4)))
    .mul(-0.09)
    .add(cos(wz.mul(0.95).sub(t.mul(2.4)).add(wx.mul(0.32))).mul(0.08));
  const perturbedNormal = normalize(vec3(dHx.negate(), float(1.0), dHz.negate()));

  // UV.x runs [0..1] across river width: 0 and 1 are riverbanks, 0.5 is deep center channel
  const bankDist = clamp(float(1.0).sub(uv().x.sub(0.5).abs().mul(2.0)), 0.0, 1.0);
  const depthBlend = smoothstep(float(0.08), float(0.72), bankDist);
  const waterBodyColor = mix(uShallowColor, uDeepColor, depthBlend);

  // Shoreline foam + flowing surface caustic ribbons + plunge-pool turbulence near z = -142m
  const bankFoamWave = sin(uv().y.mul(48.0).sub(t.mul(3.1))).mul(0.04);
  const shorelineMask = smoothstep(float(0.22), float(0.02), bankDist.add(bankFoamWave));

  const currentStreak = sin(
    uv().x.mul(26.0).add(sin(uv().y.mul(18.0).sub(t.mul(2.2))).mul(1.6)),
  );
  const ribbonMask = smoothstep(float(0.86), float(0.98), currentStreak)
    .mul(smoothstep(float(0.1), float(0.45), bankDist))
    .mul(0.45);

  // Extra aerated plunge-pool foam ring right below Silverveil Waterfall (x ~ 12.3, z ~ -147)
  const plungeDx = wx.sub(12.3);
  const plungeDz = wz.add(147.5);
  const plungeDistSq = plungeDx.mul(plungeDx).add(plungeDz.mul(plungeDz));
  const plungeRings = sin(plungeDistSq.mul(0.18).sub(t.mul(5.2))).mul(0.5).add(0.5);
  const plungeFoam = smoothstep(float(85.0), float(4.0), plungeDistSq)
    .mul(plungeRings.mul(0.55).add(0.45));

  const totalFoam = clamp(
    shorelineMask.add(ribbonMask).add(plungeFoam).mul(uFoamIntensity),
    0.0,
    1.0,
  );

  const crestHighlight = smoothstep(float(0.45), float(1.15), waveA.add(waveB));
  const finalColor = mix(waterBodyColor, uFoamColor, totalFoam).add(
    color(0x7be8ff).mul(crestHighlight.mul(0.08)),
  );
  const finalOpacity = clamp(
    uBaseOpacity.add(totalFoam.mul(0.15)),
    0.55,
    0.98,
  );

  const material = new THREE.MeshStandardNodeMaterial({
    transparent: true,
    depthWrite: false,
    roughness: 0.09,
    metalness: 0.08,
    side: THREE.FrontSide,
  });

  material.positionNode = positionLocal.add(vec3(float(0.0), combinedHeight, float(0.0)));
  material.normalNode = perturbedNormal;
  material.colorNode = finalColor;
  material.opacityNode = finalOpacity;

  const handle = assetManager.registerImmediate(id, 'material', material, {
    bytes: 4096,
    dispose: (m) => m.dispose(),
  });

  return {
    material,
    handle,
    setRain(intensity: number): void { uFoamIntensity.value = 0.6 + intensity * 1.3; uWaveAmp.value = 0.07 + intensity * 0.09; },
    setWaveDetail(detail: WaterWaveDetail): void {
      uWaveAmp.value = waveAmpForDetail(detail);
      uFoamIntensity.value = foamForDetail(detail);
    },
    setColors(shallowHex: number, deepHex: number): void {
      uShallowColor.value.setHex(shallowHex);
      uDeepColor.value.setHex(deepHex);
    },
  };
}

/**
 * M4 Stylized Anime Waterfall Cascade Material (`uv().y`: 1 at crest -> 0 at plunge base).
 * Renders fast-scrolling aerated white-and-turquoise water curtains with plunge spray.
 */
export function createStylizedWaterfallMaterial(
  assetManager: AssetManager,
  id: string = 'm4:mat:silverveil-waterfall',
): AssetHandle<THREE.MeshStandardNodeMaterial> {
  const scrollT = time.mul(3.4);
  const ux = uv().x;
  const uy = uv().y;

  const streakA = sin(ux.mul(34.0).add(sin(uy.mul(9.0).add(scrollT)).mul(0.8)));
  const streakB = cos(ux.mul(58.0).sub(uy.mul(14.0).add(scrollT.mul(1.45))));
  const curtainNoise = streakA.mul(0.55).add(streakB.mul(0.45)).mul(0.5).add(0.5);

  const crestFoam = smoothstep(float(0.76), float(0.98), uy);
  const plungeMist = smoothstep(float(0.28), float(0.0), uy);
  const edgeSoft = smoothstep(float(0.0), float(0.14), ux).mul(
    smoothstep(float(1.0), float(0.86), ux),
  );

  const aquaCore = color(0x37d8d0);
  const whiteFroth = color(0xf4fcff);
  const foamWeight = clamp(
    smoothstep(float(0.42), float(0.84), curtainNoise).add(crestFoam).add(plungeMist),
    0.0,
    1.0,
  );

  const rippleZ = sin(uy.mul(22.0).add(scrollT.mul(1.8))).mul(0.14);

  const material = new THREE.MeshStandardNodeMaterial({
    transparent: true,
    depthWrite: false,
    roughness: 0.14,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  material.positionNode = positionLocal.add(vec3(float(0.0), float(0.0), rippleZ));
  material.colorNode = mix(aquaCore, whiteFroth, foamWeight);
  material.emissiveNode = color(0x88f0ff).mul(foamWeight.mul(0.22));
  material.opacityNode = clamp(edgeSoft.mul(float(0.78).add(foamWeight.mul(0.22))), 0.0, 0.96);

  return assetManager.registerImmediate(id, 'material', material, {
    bytes: 3072,
    dispose: (m) => m.dispose(),
  });
}

function waveAmpForDetail(detail: WaterWaveDetail): number {
  if (detail === 'low') return 0.03;
  if (detail === 'medium') return 0.055;
  return 0.075;
}

function foamForDetail(detail: WaterWaveDetail): number {
  if (detail === 'low') return 0.55;
  if (detail === 'medium') return 0.85;
  return 1.0;
}
