import {
  cameraPosition,
  clamp,
  cos,
  densityFogFactor,
  dot,
  float,
  fog,
  max,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  time,
  uniform,
} from "three/tsl";
import * as THREE from "three/webgpu";
import type { AssetHandle, AssetManager } from "../assets/AssetManager";
import type {
  GraphicsPresetConfig,
  LightingMoodConfig,
} from "../config/EngineConfig";

/** Keep distant atmosphere without letting Low/fog weather hide nearby terrain. */
export function atmosphereHazeDensity(
  base: number,
  fogAmount = 0,
  cloud = 0,
): number {
  return Math.min(
    0.0035,
    base *
      0.45 *
      (1 +
        Math.max(0, Math.min(1, fogAmount)) * 1.2 +
        Math.max(0, Math.min(1, cloud)) * 0.2),
  );
}
const ATMOSPHERE_PALETTE = {
  cffa06a: new THREE.Color(0xffa06a),
  cc8eaff: new THREE.Color(0xc8eaff),
  c286ab4: new THREE.Color(0x286ab4),
  c657384: new THREE.Color(0x657384),
  c79bce9: new THREE.Color(0x79bce9),
  c83909a: new THREE.Color(0x83909a),
  cd8eaff: new THREE.Color(0xd8eaff),
  cf9ab84: new THREE.Color(0xf9ab84),
  c93a1ac: new THREE.Color(0x93a1ac),
};
/**
 * M2 Flexible Lighting & Atmospheric Rendering Foundation (§3 & §5).
 *
 * Combines:
 * - Soft Anime Ambient Fill + Sky/Ground Hemisphere Bounce
 * - Primary Shadow-Casting Directional Sunlight + Secondary Cool Sky-Rim Backlight
 * - Procedural Sky Reflection Environment Probe (`scene.environment`)
 * - TSL Atmospheric Sky Dome (multi-band anime sky + solar disc + Mie golden halo + drifting cirrus wisps)
 * - TSL Atmospheric Haze (`scene.fogNode`: distance exponential haze + low river-valley mist + solar horizon scatter)
 *
 * All mood & preset transitions mutate live TSL uniforms — zero shader recompilation hitches.
 */
export class LightingAndAtmosphereSystem {
  public readonly sunDirection = new THREE.Vector3(0.45, 0.55, 0.7).normalize();

  private readonly lightGroup = new THREE.Group();
  private readonly ambientLight: THREE.AmbientLight;
  private readonly hemisphereLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;

  private readonly uZenithColor = uniform(new THREE.Color(0x1d4f9c));
  private readonly uMidSkyColor = uniform(new THREE.Color(0x5ca4eb));
  private readonly uHorizonColor = uniform(new THREE.Color(0xdff2ff));
  private readonly uSunHaloColor = uniform(new THREE.Color(0xffe4b5));
  private readonly uHazeColor = uniform(new THREE.Color(0xcbe6fa));
  private readonly uSunDir = uniform(new THREE.Vector3(0.45, 0.55, 0.7));
  private readonly uHazeDensity = uniform(0.0032);
  private readonly uCloudCover = uniform(0.0);

  private envTexture: THREE.DataTexture | null = null;
  private envPixels: Uint8Array | null = null;
  private skyMesh: THREE.Mesh | null = null;
  private readonly handles: AssetHandle<unknown>[] = [];

  private focusX = 0;
  private focusZ = 0;

  private currentPreset: GraphicsPresetConfig;
  private currentMood: LightingMoodConfig;
  private disposed = false;

  private static readonly SUN_DISTANCE = 155;
  private static readonly SHADOW_EXTENT = 108;

  public constructor(
    private readonly scene: THREE.Scene,
    private readonly assetManager: AssetManager,
    initialPreset: GraphicsPresetConfig,
    initialMood: LightingMoodConfig,
  ) {
    this.currentPreset = initialPreset;
    this.currentMood = initialMood;

    this.lightGroup.name = "M2_LightingAndAtmosphere";

    this.ambientLight = new THREE.AmbientLight(
      initialMood.ambientColorHex,
      initialMood.ambientIntensity,
    );

    this.hemisphereLight = new THREE.HemisphereLight(
      initialMood.hemiSkyColorHex,
      initialMood.hemiGroundColorHex,
      initialMood.hemiIntensity,
    );
    this.hemisphereLight.position.set(0, 65, 0);

    this.sunLight = new THREE.DirectionalLight(
      initialMood.sunColorHex,
      initialMood.sunIntensity,
    );
    this.sunLight.castShadow = initialPreset.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(
      initialPreset.shadowMapSize,
      initialPreset.shadowMapSize,
    );
    this.sunLight.shadow.camera.near = 8;
    this.sunLight.shadow.camera.far = 290;
    this.sunLight.shadow.camera.left =
      -LightingAndAtmosphereSystem.SHADOW_EXTENT;
    this.sunLight.shadow.camera.right =
      LightingAndAtmosphereSystem.SHADOW_EXTENT;
    this.sunLight.shadow.camera.top = LightingAndAtmosphereSystem.SHADOW_EXTENT;
    this.sunLight.shadow.camera.bottom =
      -LightingAndAtmosphereSystem.SHADOW_EXTENT;
    this.sunLight.shadow.bias = -0.00038;
    this.sunLight.shadow.normalBias = 0.04;

    this.rimLight = new THREE.DirectionalLight(
      initialMood.rimColorHex,
      initialMood.rimIntensity,
    );
    this.rimLight.castShadow = false;

    this.lightGroup.add(
      this.ambientLight,
      this.hemisphereLight,
      this.sunLight,
      this.sunLight.target,
      this.rimLight,
    );
  }

  public get mood(): LightingMoodConfig {
    return this.currentMood;
  }

  public get directionalSunLight(): THREE.DirectionalLight {
    return this.sunLight;
  }

  public init(): void {
    this.buildSkyDome();
    this.buildEnvironmentProbe();
    this.buildAtmosphericFogNode();
    this.applyLightingMood(this.currentMood);
    this.applyGraphicsPreset(this.currentPreset);
    this.scene.add(this.lightGroup);
  }

  public applyLightingMood(mood: LightingMoodConfig): void {
    this.currentMood = mood;

    const azRad = THREE.MathUtils.degToRad(mood.sunAzimuthDeg);
    const elRad = THREE.MathUtils.degToRad(mood.sunElevationDeg);
    const cosEl = Math.cos(elRad);

    this.sunDirection
      .set(Math.sin(azRad) * cosEl, Math.sin(elRad), Math.cos(azRad) * cosEl)
      .normalize();

    this.uSunDir.value.copy(this.sunDirection);
    this.updateShadowFrustumAnchor();

    // Rim light shines from the opposite horizontal azimuth to separate silhouettes.
    this.rimLight.position.set(
      -this.sunDirection.x * 80,
      36,
      -this.sunDirection.z * 80,
    );

    this.ambientLight.color.setHex(mood.ambientColorHex);
    this.ambientLight.intensity = mood.ambientIntensity;

    this.hemisphereLight.color.setHex(mood.hemiSkyColorHex);
    this.hemisphereLight.groundColor.setHex(mood.hemiGroundColorHex);
    this.hemisphereLight.intensity = mood.hemiIntensity;

    this.sunLight.color.setHex(mood.sunColorHex);
    this.sunLight.intensity = mood.sunIntensity;

    this.rimLight.color.setHex(mood.rimColorHex);
    this.rimLight.intensity = mood.rimIntensity;

    this.uZenithColor.value.setHex(mood.skyZenithHex);
    this.uMidSkyColor.value.setHex(mood.skyMidHex);
    this.uHorizonColor.value.setHex(mood.skyHorizonHex);
    this.uSunHaloColor.value.setHex(mood.sunHaloHex);
    this.uHazeColor.value.setHex(mood.hazeColorHex);
    this.uHazeDensity.value =
      atmosphereHazeDensity(this.currentPreset.fogDensity) *
      mood.hazeDensityMultiplier;

    this.scene.background = new THREE.Color(mood.hazeColorHex);
    this.refreshEnvironmentProbeColors(mood);
  }

  /** Central world-clock driven lighting; no independent clock in the renderer. */
  public applyWorldAtmosphere(
    hour: number,
    daylight: number,
    cloud: number,
    fogAmount: number,
  ): void {
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    this.sunDirection
      .set(Math.cos(sunAngle) * 0.75, Math.sin(sunAngle), 0.35)
      .normalize();
    this.uSunDir.value.copy(this.sunDirection);
    this.updateShadowFrustumAnchor();
    const dusk =
      Math.pow(1 - Math.min(1, Math.abs(Math.sin(sunAngle)) * 3), 2) * daylight;
    this.sunLight.intensity = daylight * (2.9 - cloud * 2.2);
    this.sunLight.color.setHex(0xfff1d5).lerp(ATMOSPHERE_PALETTE.cffa06a, dusk);
    this.ambientLight.intensity = 0.12 + daylight * (0.4 - cloud * 0.12);
    this.hemisphereLight.intensity = 0.22 + daylight * (0.8 - cloud * 0.3);
    this.rimLight.intensity = 0.15 + daylight * 0.3;
    this.hemisphereLight.color
      .setHex(0x829bcc)
      .lerp(ATMOSPHERE_PALETTE.cc8eaff, daylight);
    this.uZenithColor.value
      .setHex(0x080e29)
      .lerp(ATMOSPHERE_PALETTE.c286ab4, daylight)
      .lerp(ATMOSPHERE_PALETTE.c657384, cloud * 0.65 * daylight);
    this.uMidSkyColor.value
      .setHex(0x17233f)
      .lerp(ATMOSPHERE_PALETTE.c79bce9, daylight)
      .lerp(ATMOSPHERE_PALETTE.c83909a, cloud * 0.7 * daylight);
    this.uHorizonColor.value
      .setHex(0x30394d)
      .lerp(ATMOSPHERE_PALETTE.cd8eaff, daylight)
      .lerp(ATMOSPHERE_PALETTE.cf9ab84, dusk * (1 - cloud));
    this.uHazeColor.value
      .copy(this.uHorizonColor.value)
      .lerp(ATMOSPHERE_PALETTE.c93a1ac, cloud * 0.55);
    this.uSunHaloColor.value
      .setHex(0xffda9a)
      .multiplyScalar(daylight * (1 - cloud * 0.85));
    this.uCloudCover.value = cloud;
    this.uHazeDensity.value = atmosphereHazeDensity(
      this.currentPreset.fogDensity,
      fogAmount,
      cloud,
    );
    (this.scene.background as THREE.Color)?.copy(this.uHazeColor.value);
    this.scene.environmentIntensity = 0.1 + daylight * 0.42;
  }

  public applyGraphicsPreset(preset: GraphicsPresetConfig): void {
    this.currentPreset = preset;
    this.uHazeDensity.value =
      atmosphereHazeDensity(preset.fogDensity) *
      this.currentMood.hazeDensityMultiplier;

    this.sunLight.castShadow = preset.shadowsEnabled;
    if (
      this.sunLight.shadow.mapSize.x !== preset.shadowMapSize ||
      this.sunLight.shadow.mapSize.y !== preset.shadowMapSize
    ) {
      this.sunLight.shadow.mapSize.set(
        preset.shadowMapSize,
        preset.shadowMapSize,
      );
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.updateShadowFrustumAnchor();
  }

  /**
   * M4 Shadow Distance & Sky-Dome Follow:
   * Keeps the atmospheric sky dome centered on the viewer and texel-snaps the directional
   * shadow frustum around the active player/camera focal XZ so crisp shadows follow
   * across the entire 576m × 576m open-world region with zero shadow swimming.
   */
  public updateFocusTarget(x: number, _y: number, z: number): void {
    this.focusX = x;
    this.focusZ = z;
    if (this.skyMesh) {
      this.skyMesh.position.set(x, 0, z);
    }
    this.updateShadowFrustumAnchor();
  }

  private updateShadowFrustumAnchor(): void {
    const texelWorldSize =
      (LightingAndAtmosphereSystem.SHADOW_EXTENT * 2) /
      Math.max(512, this.currentPreset.shadowMapSize);
    const snappedX = Math.round(this.focusX / texelWorldSize) * texelWorldSize;
    const snappedZ = Math.round(this.focusZ / texelWorldSize) * texelWorldSize;

    this.sunLight.target.position.set(snappedX, 0, snappedZ);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position.set(
      snappedX + this.sunDirection.x * LightingAndAtmosphereSystem.SUN_DISTANCE,
      this.sunDirection.y * LightingAndAtmosphereSystem.SUN_DISTANCE,
      snappedZ + this.sunDirection.z * LightingAndAtmosphereSystem.SUN_DISTANCE,
    );
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }

    this.scene.fogNode = null;
    this.scene.environment = null;
    this.scene.remove(this.lightGroup);
    this.lightGroup.clear();

    for (let i = this.handles.length - 1; i >= 0; i -= 1) {
      this.handles[i]!.release();
    }
    this.handles.length = 0;
    this.envTexture = null;
    this.envPixels = null;
  }

  private buildSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(2200, 40, 24);
    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:geo:skydome",
        "geometry",
        skyGeo,
        {
          bytes: 48 * 1024,
          dispose: (g) => g.dispose(),
        },
      ),
    );

    const viewDir = normalize(positionLocal);
    const upFactor = clamp(viewDir.y, -0.25, 1.0);

    // Smooth 3-tier anime sky dome gradient
    const lowerBand = smoothstep(float(-0.08), float(0.24), upFactor);
    const upperBand = smoothstep(float(0.18), float(0.78), upFactor);
    const baseSky = mix(
      this.uHorizonColor,
      mix(this.uMidSkyColor, this.uZenithColor, upperBand),
      lowerBand,
    );

    // Directional solar disc + soft Mie atmospheric halo
    const sunAlignment = max(dot(viewDir, this.uSunDir), float(0.0));
    const wideHalo = pow(sunAlignment, float(7.0)).mul(0.48);
    const innerCorona = pow(sunAlignment, float(64.0)).mul(0.72);
    const sunDisc = smoothstep(float(0.9982), float(0.9994), sunAlignment).mul(
      1.65,
    );

    // Subtle high-altitude anime cirrus cloud bands drifting gently
    const cloudDrift = time.mul(0.018);
    const cloudCoordX = viewDir.x
      .div(max(viewDir.y.add(0.18), float(0.12)))
      .add(cloudDrift);
    const cloudCoordZ = viewDir.z
      .div(max(viewDir.y.add(0.18), float(0.12)))
      .sub(cloudDrift.mul(0.6));
    const cloudWave = sin(cloudCoordX.mul(2.1).add(sin(cloudCoordZ.mul(1.7))))
      .mul(cos(cloudCoordZ.mul(2.4).sub(cloudCoordX.mul(0.9))))
      .mul(0.5)
      .add(0.5);
    const cloudMask = smoothstep(float(0.64), float(0.92), cloudWave)
      .mul(smoothstep(float(0.06), float(0.32), viewDir.y))
      .mul(smoothstep(float(0.88), float(0.42), viewDir.y))
      .mul(this.uCloudCover.mul(0.6).add(0.24));

    const skyWithClouds = mix(baseSky, this.uHorizonColor.mul(1.08), cloudMask);
    const finalSkyColor = skyWithClouds.add(
      this.uSunHaloColor.mul(wideHalo.add(innerCorona).add(sunDisc)),
    );

    const skyMat = new THREE.MeshBasicNodeMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    skyMat.colorNode = finalSkyColor;

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:mat:skydome",
        "material",
        skyMat,
        {
          bytes: 2048,
          dispose: (m) => m.dispose(),
        },
      ),
    );

    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.name = "AtmosphericSkyDome";
    skyMesh.renderOrder = -100;
    skyMesh.frustumCulled = false;
    this.skyMesh = skyMesh;
    this.lightGroup.add(skyMesh);
  }

  private buildAtmosphericFogNode(): void {
    // Distance exponential fog + low river-valley mist + warm solar horizon scatter
    const baseDistFactor = densityFogFactor(this.uHazeDensity);
    const valleyMist = smoothstep(
      float(14.0),
      float(-2.2),
      positionWorld.y,
    ).mul(0.05);
    const combinedFactor = clamp(
      baseDistFactor.add(valleyMist.mul(baseDistFactor.mul(1.6).add(0.18))),
      0.0,
      0.94,
    );

    const fragViewDir = normalize(positionWorld.sub(cameraPosition));
    const sunForwardScatter = pow(
      max(dot(fragViewDir, this.uSunDir), float(0.0)),
      float(5.0),
    ).mul(0.38);

    const directionalHazeColor = mix(
      this.uHazeColor,
      this.uSunHaloColor,
      sunForwardScatter,
    );

    this.scene.fogNode = fog(directionalHazeColor, combinedFactor);
  }

  private buildEnvironmentProbe(): void {
    const width = 32;
    const height = 16;
    const pixels = new Uint8Array(width * height * 4);
    const tex = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;

    this.envPixels = pixels;
    this.envTexture = tex;
    this.scene.environment = tex;
    this.scene.environmentIntensity = 0.52;

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:tex:sky-env-probe",
        "texture",
        tex,
        {
          bytes: pixels.byteLength,
          dispose: (t) => t.dispose(),
        },
      ),
    );
  }

  private refreshEnvironmentProbeColors(mood: LightingMoodConfig): void {
    if (!this.envTexture || !this.envPixels) return;

    const width = 32;
    const height = 16;
    const zenith = new THREE.Color(mood.skyZenithHex);
    const horizon = new THREE.Color(mood.skyHorizonHex);
    const ground = new THREE.Color(mood.hemiGroundColorHex);
    const temp = new THREE.Color();

    for (let y = 0; y < height; y += 1) {
      const v = y / (height - 1); // 0 = bottom, 1 = top
      if (v < 0.48) {
        temp.copy(ground).lerp(horizon, v / 0.48);
      } else {
        temp.copy(horizon).lerp(zenith, (v - 0.48) / 0.52);
      }
      const r = Math.round(Math.min(1, temp.r) * 255);
      const g = Math.round(Math.min(1, temp.g) * 255);
      const b = Math.round(Math.min(1, temp.b) * 255);

      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        this.envPixels[idx] = r;
        this.envPixels[idx + 1] = g;
        this.envPixels[idx + 2] = b;
        this.envPixels[idx + 3] = 255;
      }
    }

    this.envTexture.needsUpdate = true;
  }
}
