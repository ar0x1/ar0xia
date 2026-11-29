import * as THREE from "three/webgpu";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AssetHandle, AssetManager } from "../../assets/AssetManager";
import {
  ENVIRONMENT_ASSET_MANIFEST,
  type EnvironmentAssetPipeline,
} from "../../assets/EnvironmentAssetPipeline";
import type {
  GraphicsPresetConfig,
  LightingMoodConfig,
} from "../../config/EngineConfig";
import { defineComponent } from "../../core/ecs/ComponentStore";
import type { EntityId } from "../../core/ecs/Entity";
import type { ISystem, SystemTickContext } from "../../core/ecs/System";
import type { World } from "../../core/ecs/World";
import type { PhysicsWorld } from "../../physics/PhysicsWorld";
import { EnvironmentAudioPrep } from "../../world/EnvironmentAudioPrep";
import { REGION_01_CONFIG } from "../../world/RegionConfig";
import {
  RegionFloraSystem,
  type RegionFloraStats,
} from "../../world/RegionFloraSystem";
import { RegionLandmarksSystem } from "../../world/RegionLandmarksSystem";
import { LightingAndAtmosphereSystem } from "../LightingAndAtmosphereSystem";
import { MaterialLibrary } from "../MaterialLibrary";
import { VegetationSystem, type VegetationStats } from "../VegetationSystem";
import {
  createStylizedWaterMaterial,
  type StylizedWaterController,
} from "../WaterMaterial";
import {
  MovementTestCourse,
  type MovementTestSpawnInfo,
} from "./MovementTestCourse";
import { TerrainHeightfield } from "./TerrainHeightfield";

interface FloatingRelicTransform {
  prevY: number;
  currY: number;
  prevRotY: number;
  currRotY: number;
  readonly baseY: number;
  readonly amplitude: number;
  readonly speedRad: number;
  phaseRad: number;
  readonly object3d: THREE.Object3D;
}

const RelicTransformComponent = defineComponent<FloatingRelicTransform>(
  "m2:floating-relic-transform",
);

class FloatingRelicFixedSystem implements ISystem {
  public readonly id = "m2-floating-relic-fixed";
  public readonly phase = "fixedUpdate" as const;
  public readonly priority = 0;

  public execute(world: World, context: SystemTickContext): void {
    const dt = context.dtSec;
    world.each(RelicTransformComponent, (_entity, relic) => {
      relic.prevY = relic.currY;
      relic.prevRotY = relic.currRotY;
      relic.phaseRad += relic.speedRad * dt;
      relic.currY =
        relic.baseY + Math.sin(relic.phaseRad * 1.5) * relic.amplitude;
      relic.currRotY = relic.phaseRad;
    });
  }
}

class FloatingRelicInterpolationSystem implements ISystem {
  public readonly id = "m2-floating-relic-interpolation";
  public readonly phase = "postUpdate" as const;
  public readonly priority = -10;

  public execute(world: World, context: SystemTickContext): void {
    const alpha = context.alpha;
    world.each(RelicTransformComponent, (_entity, relic) => {
      relic.object3d.position.y =
        relic.prevY + (relic.currY - relic.prevY) * alpha;
      relic.object3d.rotation.y =
        relic.prevRotY + (relic.currRotY - relic.prevRotY) * alpha;
    });
  }
}

/**
 * AR0XIA Region 01 Open-World Scene (`Aurelia Resonance Basin` — M2–M4).
 *
 * Orchestrates all 7 interconnected geographic areas across a 576m × 576m (9×9 64m chunks)
 * playable basin while preserving 100% of M2 rendering & M3 movement compatibility:
 *  A. Sunbreeze Grasslands (central clover meadows, flowers, crossroads)
 *  B. Whisperwood Forest (multi-species woods, Heartwood Glade, fallen logs & trails)
 *  C. Crownpeak Highlands (elevated mountain switchbacks, cliff crags & +24.4m summit)
 *  D. Silverveil Falls & Mirrorpool (15m waterfall, plunge pool, river, stone bridge & fords)
 *  E. Astral Waystone Citadel (.glb sanctuary arches, upper acropolis, broken curtain walls)
 *  F. Helios Aether Relay Spire (.glb futuristic monolith, hex alloy deck & ECS gyro-rings)
 *  G. Windchime Hamlet (5 .glb timber cottages, wishing-well plaza, lanterns & fences)
 */
export class AnimeEnvironmentScene {
  public readonly heightfield = new TerrainHeightfield();
  public readonly lightingSystem: LightingAndAtmosphereSystem;
  public readonly materialLibrary: MaterialLibrary;
  public readonly audioPrep: EnvironmentAudioPrep;
  public spawnInfo: MovementTestSpawnInfo = {
    footX: MovementTestCourse.SPAWN_X,
    footY: 1.57,
    footZ: MovementTestCourse.SPAWN_Z,
    initialYawRad: MovementTestCourse.SPAWN_YAW_RAD,
  };

  private readonly rootGroup = new THREE.Group();
  private readonly gridOverlayGroup = new THREE.Group();
  private readonly vegetationSystem: VegetationSystem;
  private readonly regionFloraSystem: RegionFloraSystem;
  private readonly regionLandmarksSystem: RegionLandmarksSystem;
  private readonly movementTestCourse: MovementTestCourse;

  private waterController: StylizedWaterController | null = null;
  private terrainMesh: THREE.Mesh | null = null;
  private terrainMaterial: THREE.MeshStandardNodeMaterial | null = null;
  private terrainGeoHandle: AssetHandle<THREE.BufferGeometry> | null = null;
  private rockInstancedMesh: THREE.InstancedMesh | null = null;
  private maxRocksAllocated = 0;

  private readonly handles: AssetHandle<unknown>[] = [];
  private readonly spawnedEntities: EntityId[] = [];
  private currentPreset: GraphicsPresetConfig;
  private gridVisible: boolean;
  private disposed = false;

  public constructor(
    private readonly scene: THREE.Scene,
    private readonly world: World,
    private readonly assetManager: AssetManager,
    private readonly assetPipeline: EnvironmentAssetPipeline,
    initialPreset: GraphicsPresetConfig,
    initialMood: LightingMoodConfig,
    initialGridVisible: boolean,
  ) {
    this.currentPreset = initialPreset;
    this.gridVisible = initialGridVisible;
    this.rootGroup.name = "M4_AureliaResonanceBasin";
    this.gridOverlayGroup.name = "M4_MetricChunkReferenceGrid";
    this.gridOverlayGroup.visible = initialGridVisible;

    this.lightingSystem = new LightingAndAtmosphereSystem(
      scene,
      assetManager,
      initialPreset,
      initialMood,
    );
    this.materialLibrary = new MaterialLibrary(assetManager, assetPipeline);
    this.vegetationSystem = new VegetationSystem(assetManager);
    this.regionFloraSystem = new RegionFloraSystem(assetManager);
    this.regionLandmarksSystem = new RegionLandmarksSystem(
      world,
      assetManager,
      assetPipeline,
      this.materialLibrary,
      this.heightfield,
    );
    this.audioPrep = new EnvironmentAudioPrep(this.heightfield);
    this.movementTestCourse = new MovementTestCourse(
      assetManager,
      this.materialLibrary,
      this.heightfield,
    );
  }

  public async init(physicsWorld: PhysicsWorld | null = null): Promise<void> {
    this.lightingSystem.init();
    this.materialLibrary.initSharedTextures(this.currentPreset.anisotropy);
    this.materialLibrary.initRegionBiomeSplat(this.heightfield);

    this.world.registerSystem(new FloatingRelicFixedSystem());
    this.world.registerSystem(new FloatingRelicInterpolationSystem());

    // 1. 576m × 576m Region Terrain + 224×224 Rapier Terrain Trimesh + 1,750m Mountain Ring
    this.terrainMaterial = this.materialLibrary.createStylizedTerrainMaterial();
    this.rebuildTerrainGeometry(this.currentPreset.terrainSegments);
    if (physicsWorld) {
      physicsWorld.addTerrainCollider(
        (x, z) => this.heightfield.sampleHeight(x, z),
        REGION_01_CONFIG.playableSizeM,
        224,
      );
    }
    this.buildDistantMountainRing();

    // 2. Silverveil River & Mirrorpool Lake continuous water surface (z = -152m .. +288m)
    this.buildRiverWaterFeature();

    // 3. Instanced boulders & central riverside stepping stones (+ colliders)
    this.buildInstancedRockFormations(
      240,
      this.currentPreset.rockInstanceCount,
      physicsWorld,
    );

    // 4. Multi-species Art-Directed Vegetation (Grass, Broadleafs, Pines, Blossoms, Flowers, Shrubs, Ferns, Logs)
    this.vegetationSystem.init(
      this.rootGroup,
      this.heightfield,
      this.currentPreset,
      28000,
      265,
      244,
      physicsWorld
        ? (tx, ty, tz, scale) => {
            physicsWorld.addStaticCylinder(
              tx,
              ty + 1.6 * scale,
              tz,
              1.7 * scale,
              0.32 * scale,
              false,
            );
          }
        : undefined,
    );
    this.regionFloraSystem.init(
      this.rootGroup,
      this.heightfield,
      this.currentPreset,
      physicsWorld,
    );

    // 5. Ancient Sanctuary .glb Arches + M4 Regional Landmarks (Waterfall, Bridge, Spire .glb, Hamlet .glb, Summit)
    await this.buildAncientSanctuaryStructures(physicsWorld);
    await this.regionLandmarksSystem.init(this.rootGroup, physicsWorld);

    // 6. M3 Dedicated Wayfarer Ruin Training Courtyard (preserved 100% intact)
    this.spawnInfo = this.movementTestCourse.init(this.rootGroup, physicsWorld);

    // 7. Toggleable 64m-chunk developer coordinate & scale reference ([G])
    this.buildReferenceGridOverlay();
    this.rootGroup.add(this.gridOverlayGroup);

    this.scene.add(this.rootGroup);
  }

  public updateVegetationFocus(x: number, z: number): void {
    this.vegetationSystem.updateFocus(x, z);
  }

  public updatePlayerFocus(x: number, y: number, z: number): void {
    this.lightingSystem.updateFocusTarget(x, y, z);
    this.audioPrep.updateListenerPosition(x, y, z);
  }

  public markLandmarkAttuned(landmarkId: string): void {
    this.regionLandmarksSystem.markLandmarkAttuned(landmarkId);
  }

  public get isGridVisible(): boolean {
    return this.gridVisible;
  }

  public setGridVisible(visible: boolean): void {
    this.gridVisible = visible;
    this.gridOverlayGroup.visible = visible;
  }

  public applyWorldConditions(
    hour: number,
    daylight: number,
    cloud: number,
    rain: number,
    fog: number,
    wind: number,
    wetness: number,
  ): void {
    this.lightingSystem.applyWorldAtmosphere(hour, daylight, cloud, fog);
    this.materialLibrary.setWorldConditions(wetness, daylight);
    this.vegetationSystem.setWeatherWind(
      this.currentPreset.windAnimationEnabled ? 0.3 + wind * 1.8 : 0,
    );
    this.waterController?.setRain(rain);
  }

  public applyGraphicsPreset(preset: GraphicsPresetConfig): void {
    const prevSegments = this.currentPreset.terrainSegments;
    this.currentPreset = preset;

    this.assetPipeline.setDefaultAnisotropy(preset.anisotropy);
    this.lightingSystem.applyGraphicsPreset(preset);
    this.vegetationSystem.applyGraphicsPreset(preset);
    this.regionFloraSystem.applyGraphicsPreset(preset);
    this.waterController?.setWaveDetail(preset.waterWaveDetail);

    if (this.rockInstancedMesh) {
      this.rockInstancedMesh.count = Math.min(
        this.maxRocksAllocated,
        preset.rockInstanceCount,
      );
    }

    if (prevSegments !== preset.terrainSegments) {
      this.rebuildTerrainGeometry(preset.terrainSegments);
    }
  }

  public applyLightingMood(mood: LightingMoodConfig): void {
    this.lightingSystem.applyLightingMood(mood);
    if (mood.id === "twilight") {
      this.waterController?.setColors(0x2ca9c9, 0x0a2f5c);
    } else if (mood.id === "golden-hour") {
      this.waterController?.setColors(0x47c9bd, 0x184c7d);
    } else {
      this.waterController?.setColors(0x35d6c4, 0x0f568f);
    }
  }

  public getVegetationStats(): VegetationStats {
    const base = this.vegetationSystem.getStats();
    const regional = this.regionFloraSystem.getStats();
    return {
      activeGrassInstances: base.activeGrassInstances + regional.wildflowers,
      submittedGrassInstances: base.submittedGrassInstances,
      grassSourceBytes: base.grassSourceBytes,
      activeTreeInstances:
        base.activeTreeInstances + regional.pineTrees + regional.blossomTrees,
    };
  }

  public getRegionFloraBreakdown(): RegionFloraStats {
    return this.regionFloraSystem.getStats();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.spawnedEntities.length; i += 1) {
      this.world.destroyEntity(this.spawnedEntities[i]!);
    }
    this.spawnedEntities.length = 0;

    this.rockInstancedMesh?.dispose();
    this.rockInstancedMesh = null;

    this.terrainGeoHandle?.release();
    this.terrainGeoHandle = null;
    this.terrainMesh = null;

    this.waterController?.handle.release();
    this.waterController = null;

    this.regionLandmarksSystem.dispose();
    this.regionFloraSystem.dispose();
    this.movementTestCourse.dispose();
    this.vegetationSystem.dispose();
    this.materialLibrary.dispose();
    this.lightingSystem.dispose();

    this.scene.remove(this.rootGroup);
    this.rootGroup.clear();
    this.gridOverlayGroup.clear();

    for (let i = this.handles.length - 1; i >= 0; i -= 1) {
      this.handles[i]!.release();
    }
    this.handles.length = 0;
  }

  private rebuildTerrainGeometry(segments: number): void {
    if (!this.terrainMaterial) return;

    const size = REGION_01_CONFIG.playableSizeM;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI * 0.5);

    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.heightfield.sampleHeight(x, z));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    const byteEstimate = pos.array.byteLength * 3;
    const newHandle = this.assetManager.registerImmediate(
      `m4:geo:aurelia-terrain-${segments}`,
      "geometry",
      geo,
      {
        bytes: byteEstimate,
        dispose: (g) => g.dispose(),
      },
    );

    if (this.terrainMesh) {
      const prevHandle = this.terrainGeoHandle;
      this.terrainMesh.geometry = geo;
      this.terrainGeoHandle = newHandle;
      prevHandle?.release();
    } else {
      const mesh = new THREE.Mesh(geo, this.terrainMaterial);
      mesh.name = "AureliaBasinTerrain_576m";
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      this.terrainMesh = mesh;
      this.terrainGeoHandle = newHandle;
      this.rootGroup.add(mesh);
    }
  }

  private buildDistantMountainRing(): void {
    const radialSegs = 108;
    const ringBands = 10;
    const innerR = REGION_01_CONFIG.playableHalfExtentM - 6;
    const outerR = REGION_01_CONFIG.distantVistaOuterRadiusM;
    const halfExt = REGION_01_CONFIG.playableHalfExtentM;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let rIdx = 0; rIdx <= ringBands; rIdx += 1) {
      const tR = rIdx / ringBands;
      const radius = innerR + (outerR - innerR) * Math.pow(tR, 1.35);

      for (let aIdx = 0; aIdx <= radialSegs; aIdx += 1) {
        const theta = (aIdx / radialSegs) * Math.PI * 2;
        const x = Math.cos(theta) * radius;
        const z = Math.sin(theta) * radius;

        let y: number;
        if (rIdx === 0) {
          y =
            this.heightfield.sampleHeight(
              Math.max(-halfExt, Math.min(halfExt, x)),
              Math.max(-halfExt, Math.min(halfExt, z)),
            ) - 2.0;
        } else {
          const ridgeA = Math.abs(Math.sin(theta * 5.0 + 0.4)) * 68.0;
          const ridgeB =
            Math.abs(Math.cos(theta * 11.0 - 1.1 + tR * 2.2)) * 38.0;
          const ridgeC = Math.sin(theta * 3.0 - 0.8) * 24.0 + 28.0;
          const envelope = Math.sin(Math.min(1, tR * 1.25) * Math.PI * 0.85);
          y = 12.0 + (ridgeA + ridgeB + ridgeC) * envelope;
        }

        // M9: distant-only skirt must never occlude the authored extension terrain.
        if (
          (z < -270 && z > -950 && Math.abs(x) < 340) ||
          (x > 270 && x < 950 && Math.abs(z) < 340)
        )
          y = -35;
        positions.push(x, y, z);
        uvs.push(aIdx / radialSegs, tR);
      }
    }

    const stride = radialSegs + 1;
    for (let r = 0; r < ringBands; r += 1) {
      for (let a = 0; a < radialSegs; a += 1) {
        const i0 = r * stride + a;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }

    const mountainGeo = new THREE.BufferGeometry();
    mountainGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(positions), 3),
    );
    mountainGeo.setAttribute(
      "uv",
      new THREE.BufferAttribute(new Float32Array(uvs), 2),
    );
    mountainGeo.setIndex(indices);
    mountainGeo.computeVertexNormals();

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:geo:distant-mountains",
        "geometry",
        mountainGeo,
        {
          bytes: positions.length * 8,
          dispose: (g) => g.dispose(),
        },
      ),
    );

    const mountainMat = this.materialLibrary.createDistantMountainMaterial();
    const mountainMesh = new THREE.Mesh(mountainGeo, mountainMat);
    mountainMesh.name = "DistantMountainAmphitheater";
    mountainMesh.castShadow = false;
    mountainMesh.receiveShadow = false;
    this.rootGroup.add(mountainMesh);
  }

  private buildRiverWaterFeature(): void {
    const lengthSteps = 180;
    const widthSteps = 14;
    // Continuous lower river from the base of Silverveil Waterfall (-152m) through Mirrorpool to +288m!
    const zMin = TerrainHeightfield.WATERFALL_Z + 0.2;
    const zMax = REGION_01_CONFIG.playableHalfExtentM;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz <= lengthSteps; iz += 1) {
      const tz = iz / lengthSteps;
      const z = zMin + (zMax - zMin) * tz;
      const cx = this.heightfield.RiverCenterX(z);
      const halfWidth = this.heightfield.riverHalfWidth(z) + 2.5;

      for (let ix = 0; ix <= widthSteps; ix += 1) {
        const tx = ix / widthSteps;
        const x = cx + (tx - 0.5) * 2.0 * halfWidth;
        positions.push(x, TerrainHeightfield.WATER_LEVEL_Y, z);
        normals.push(0, 1, 0);
        uvs.push(tx, tz * 18.0);
      }
    }

    const rowStride = widthSteps + 1;
    for (let iz = 0; iz < lengthSteps; iz += 1) {
      for (let ix = 0; ix < widthSteps; ix += 1) {
        const a = iz * rowStride + ix;
        const b = a + 1;
        const c = a + rowStride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const riverGeo = new THREE.BufferGeometry();
    riverGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(positions), 3),
    );
    riverGeo.setAttribute(
      "normal",
      new THREE.BufferAttribute(new Float32Array(normals), 3),
    );
    riverGeo.setAttribute(
      "uv",
      new THREE.BufferAttribute(new Float32Array(uvs), 2),
    );
    riverGeo.setIndex(indices);

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:geo:river-ribbon",
        "geometry",
        riverGeo,
        {
          bytes: positions.length * 8,
          dispose: (g) => g.dispose(),
        },
      ),
    );

    this.waterController = createStylizedWaterMaterial(this.assetManager, {
      id: "m2:mat:crystal-river-water",
      waveDetail: this.currentPreset.waterWaveDetail,
    });

    const riverMesh = new THREE.Mesh(riverGeo, this.waterController.material);
    riverMesh.name = "CrystalRiverWaterSurface";
    riverMesh.receiveShadow = true;
    riverMesh.renderOrder = 2;
    this.rootGroup.add(riverMesh);
  }

  private buildInstancedRockFormations(
    capacity: number,
    initialActiveCount: number,
    physicsWorld: PhysicsWorld | null,
  ): void {
    const baseRockGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const pos = baseRockGeo.getAttribute("position");
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      const warp =
        1.0 +
        Math.sin(v.x * 3.1 + v.y * 2.2) * 0.16 +
        Math.cos(v.z * 2.7 - v.x * 1.9) * 0.12;
      pos.setXYZ(i, v.x * warp * 1.15, v.y * warp * 0.78, v.z * warp);
    }
    baseRockGeo.computeVertexNormals();

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:geo:stylized-boulder",
        "geometry",
        baseRockGeo,
        {
          bytes: 8192,
          dispose: (g) => g.dispose(),
        },
      ),
    );

    const rockMat = this.materialLibrary.createStylizedRockMaterial();
    const matrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    // 1. Hand-placed central riverside stepping stones across the shallow ford near z = +4.5m
    const fordZ = 4.5;
    const fordCenterX = this.heightfield.RiverCenterX(fordZ);
    for (let s = -3; s <= 3; s += 1) {
      const sx = fordCenterX + s * 1.95;
      const sz = fordZ + Math.sin(s * 1.3) * 0.65;
      const sy = TerrainHeightfield.WATER_LEVEL_Y - 0.06;
      dummy.position.set(sx, sy, sz);
      dummy.rotation.set(0, s * 0.7, 0);
      dummy.scale.set(0.95, 0.36, 0.85);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      physicsWorld?.addStaticCylinder(sx, sy, sz, 0.34, 0.92, false);
    }

    // 2. Deterministic riverbank boulders & hillside rock outcrops across the 576m basin
    let seed = 445566;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    for (let i = 0; i < capacity * 4 && matrices.length < capacity; i += 1) {
      const isRiverBankRock = i % 3 === 0;
      let x: number;
      let z: number;

      if (isRiverBankRock) {
        z = -146 + rand() * 380;
        const side = rand() > 0.5 ? 1 : -1;
        const edgeOffset =
          this.heightfield.riverHalfWidth(z) + 0.6 + rand() * 3.5;
        x = this.heightfield.RiverCenterX(z) + side * edgeOffset;
      } else {
        x = (rand() - 0.5) * 460;
        z = (rand() - 0.5) * 460;
      }

      // Keep exploration roads, landmark courtyards, and village plaza unobstructed
      if (this.heightfield.samplePathInfo(x, z).distanceM < 4.5) continue;
      if (
        Math.hypot(
          x - TerrainHeightfield.SANCTUARY_POS.x,
          z - TerrainHeightfield.SANCTUARY_POS.z,
        ) < 8.5
      ) {
        continue;
      }
      if (
        Math.hypot(
          x - TerrainHeightfield.UPPER_RUINS_POS.x,
          z - TerrainHeightfield.UPPER_RUINS_POS.z,
        ) < 12.0
      ) {
        continue;
      }
      if (
        Math.hypot(
          x - TerrainHeightfield.HAMLET_PLAZA_POS.x,
          z - TerrainHeightfield.HAMLET_PLAZA_POS.z,
        ) < 26.0
      ) {
        continue;
      }
      if (
        Math.hypot(
          x - TerrainHeightfield.HELIOS_SPIRE_POS.x,
          z - TerrainHeightfield.HELIOS_SPIRE_POS.z,
        ) < 20.0
      ) {
        continue;
      }
      if (
        Math.hypot(
          x - TerrainHeightfield.PROVING_RING_POS.x,
          z - TerrainHeightfield.PROVING_RING_POS.z,
        ) < 16.5
      ) {
        continue;
      }
      if (x >= 13.5 && x <= 37.5 && z >= -10.5 && z <= 22.0) continue;

      const y = this.heightfield.sampleHeight(x, z);
      if (!isRiverBankRock && y < TerrainHeightfield.WATER_LEVEL_Y + 0.25)
        continue;

      const scaleBase = isRiverBankRock
        ? 0.55 + rand() * 1.2
        : 0.85 + rand() * 2.5;
      const ry = y - scaleBase * 0.22;
      dummy.position.set(x, ry, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.4,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.4,
      );
      dummy.scale.set(
        scaleBase * (0.85 + rand() * 0.45),
        scaleBase * (0.65 + rand() * 0.55),
        scaleBase * (0.85 + rand() * 0.45),
      );
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      physicsWorld?.addStaticBall(x, ry, z, scaleBase * 0.78, scaleBase > 1.35);
    }

    this.maxRocksAllocated = matrices.length;
    const rocks = new THREE.InstancedMesh(
      baseRockGeo,
      rockMat,
      this.maxRocksAllocated,
    );
    rocks.name = "InstancedStylizedRocks";
    rocks.castShadow = true;
    rocks.receiveShadow = true;

    for (let i = 0; i < this.maxRocksAllocated; i += 1) {
      rocks.setMatrixAt(i, matrices[i]!);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.computeBoundingSphere();
    rocks.count = Math.min(this.maxRocksAllocated, initialActiveCount);

    this.rockInstancedMesh = rocks;
    this.rootGroup.add(rocks);
  }

  private async buildAncientSanctuaryStructures(
    physicsWorld: PhysicsWorld | null,
  ): Promise<void> {
    const stoneMat = this.materialLibrary.createStylizedAnimeStoneMaterial();
    const crystalMat = this.materialLibrary.createResonanceCrystalMaterial();

    let gltfHandle: AssetHandle<GLTF> | null = null;
    try {
      gltfHandle = await this.assetPipeline.loadGltf(
        ENVIRONMENT_ASSET_MANIFEST.models.ancientWaystoneArch.id,
        ENVIRONMENT_ASSET_MANIFEST.models.ancientWaystoneArch.url,
      );
      this.handles.push(gltfHandle);
    } catch {
      gltfHandle = null;
    }

    const sancPos = TerrainHeightfield.SANCTUARY_POS;
    const sancY = this.heightfield.sampleHeight(sancPos.x, sancPos.z);

    if (gltfHandle) {
      // 1. Lower Sanctuary Gate Arch (.glb)
      const mainArch = this.assetPipeline.instantiateGltfScene(
        gltfHandle,
        (meshName) =>
          meshName.includes("Resonance") || meshName.includes("Rune")
            ? crystalMat
            : stoneMat,
      );
      mainArch.name = "AncientWaystoneSanctuary_GLB";
      mainArch.position.set(sancPos.x, sancY - 0.08, sancPos.z);
      mainArch.rotation.y = 0.58;
      mainArch.scale.setScalar(1.22);
      this.rootGroup.add(mainArch);
      this.addWaystoneArchColliders(
        physicsWorld,
        sancPos.x,
        sancY - 0.08,
        sancPos.z,
        0.58,
        1.22,
      );

      // 2. Riverside Waystone Shrine (.glb clone)
      const ruinPos = TerrainHeightfield.RIVERSIDE_RUIN_POS;
      const ruinY = this.heightfield.sampleHeight(ruinPos.x, ruinPos.z);
      const riverShrine = this.assetPipeline.instantiateGltfScene(
        gltfHandle,
        (meshName) =>
          meshName.includes("Resonance") || meshName.includes("Rune")
            ? crystalMat
            : stoneMat,
      );
      riverShrine.name = "RiversideWaystoneShrine_GLBClone";
      riverShrine.position.set(ruinPos.x, ruinY - 0.08, ruinPos.z);
      riverShrine.rotation.y = -0.88;
      riverShrine.scale.setScalar(0.76);
      this.rootGroup.add(riverShrine);
      this.addWaystoneArchColliders(
        physicsWorld,
        ruinPos.x,
        ruinY - 0.08,
        ruinPos.z,
        -0.88,
        0.76,
      );

      // 3. Upper Astral Citadel Grand Gate (.glb clone on the upper ruin bluff)
      const upperPos = TerrainHeightfield.UPPER_RUINS_POS;
      const upperArchX = upperPos.x - 2.8;
      const upperArchZ = upperPos.z - 3.4;
      const upperArchY = this.heightfield.sampleHeight(upperArchX, upperArchZ);
      const upperCitadel = this.assetPipeline.instantiateGltfScene(
        gltfHandle,
        (meshName) =>
          meshName.includes("Resonance") || meshName.includes("Rune")
            ? crystalMat
            : stoneMat,
      );
      upperCitadel.name = "UpperAstralCitadel_GLBClone";
      upperCitadel.position.set(upperArchX, upperArchY + 0.18, upperArchZ);
      upperCitadel.rotation.y = 0.64;
      upperCitadel.scale.setScalar(1.38);
      this.rootGroup.add(upperCitadel);
      this.addWaystoneArchColliders(
        physicsWorld,
        upperArchX,
        upperArchY + 0.18,
        upperArchZ,
        0.64,
        1.38,
      );
    }

    // Merge the 4 Sanctuary colonnade pillars into 1 draw call + spawn 2 ECS floating crystals
    const pillarParts: THREE.BufferGeometry[] = [];
    const relicCrystalGeo = new THREE.OctahedronGeometry(0.42, 0);
    relicCrystalGeo.scale(0.72, 1.45, 0.72);

    const pillarOffsets: readonly [number, number, boolean, boolean][] = [
      [-5.2, 4.4, false, true],
      [5.2, 4.4, true, false],
      [-5.6, -4.2, true, false],
      [5.6, -4.2, false, true],
    ];

    for (let i = 0; i < pillarOffsets.length; i += 1) {
      const [ox, oz, broken, hasFloatingCrystal] = pillarOffsets[i]!;
      const wx = sancPos.x + ox;
      const wz = sancPos.z + oz;
      const wy = this.heightfield.sampleHeight(wx, wz);
      const height = broken ? 1.65 : 3.2;

      const cyl = new THREE.CylinderGeometry(0.36, 0.42, height, 8);
      const nonIdx = cyl.index ? cyl.toNonIndexed() : cyl;
      if (nonIdx !== cyl) cyl.dispose();
      nonIdx.translate(wx, wy + height * 0.5 - 0.1, wz);
      pillarParts.push(nonIdx);

      physicsWorld?.addStaticCylinder(
        wx,
        wy + height * 0.5 - 0.1,
        wz,
        height * 0.5,
        0.42,
        true,
      );

      if (hasFloatingCrystal) {
        const crystalBaseY = wy + height + 0.85;
        const crystalMesh = new THREE.Mesh(relicCrystalGeo, crystalMat);
        crystalMesh.position.set(wx, crystalBaseY, wz);
        crystalMesh.castShadow = true;
        this.rootGroup.add(crystalMesh);

        const entity = this.world.createEntity();
        this.spawnedEntities.push(entity);
        this.world.addComponent(entity, RelicTransformComponent, {
          prevY: crystalBaseY,
          currY: crystalBaseY,
          prevRotY: i * 1.1,
          currRotY: i * 1.1,
          baseY: crystalBaseY,
          amplitude: 0.22,
          speedRad: 0.85,
          phaseRad: i * 1.5,
          object3d: crystalMesh,
        });
      }
    }

    const mergedPillars = mergeGeometries(pillarParts, false);
    for (const p of pillarParts) p.dispose();

    const pillarsMesh = new THREE.Mesh(mergedPillars, stoneMat);
    pillarsMesh.name = "SanctuaryColonnadePillars_Batched";
    pillarsMesh.castShadow = true;
    pillarsMesh.receiveShadow = true;
    this.rootGroup.add(pillarsMesh);

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:geo:ruin-pillars-merged",
        "geometry",
        mergedPillars,
        {
          bytes: 8192,
          dispose: (g) => g.dispose(),
        },
      ),
      this.assetManager.registerImmediate(
        "m2:geo:relic-crystal",
        "geometry",
        relicCrystalGeo,
        {
          bytes: 2048,
          dispose: (g) => g.dispose(),
        },
      ),
    );
  }

  private buildReferenceGridOverlay(): void {
    // 576m × 576m grid subdivided into 9 × 9 M0-standard 64m streaming chunks!
    const grid = new THREE.GridHelper(
      REGION_01_CONFIG.playableSizeM,
      REGION_01_CONFIG.chunksPerAxis * 4,
      0x60a5fa,
      0x334155,
    );
    grid.position.y = 0.08;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.36;

    const axes = new THREE.AxesHelper(6.0);
    axes.position.set(0, this.heightfield.sampleHeight(0, 0) + 0.15, 0);

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:geo:reference-grid",
        "geometry",
        [grid, axes] as const,
        {
          bytes: 8192,
          dispose: ([g, a]) => {
            g.geometry.dispose();
            if (Array.isArray(g.material)) {
              for (const m of g.material) m.dispose();
            } else {
              g.material.dispose();
            }
            a.dispose();
          },
        },
      ),
    );

    this.gridOverlayGroup.add(grid, axes);
  }

  private addWaystoneArchColliders(
    physicsWorld: PhysicsWorld | null,
    baseX: number,
    baseY: number,
    baseZ: number,
    rotY: number,
    scale: number,
  ): void {
    if (!physicsWorld) return;

    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);

    physicsWorld.addStaticBox(
      baseX,
      baseY + 0.34 * scale,
      baseZ,
      3.3 * scale,
      0.34 * scale,
      1.75 * scale,
      { ry: rotY },
      false,
    );

    for (const side of [-1, 1] as const) {
      const localX = side * 2.05 * scale;
      const wx = baseX + localX * cosR;
      const wz = baseZ - localX * sinR;
      physicsWorld.addStaticBox(
        wx,
        baseY + 3.0 * scale,
        wz,
        0.55 * scale,
        2.35 * scale,
        0.55 * scale,
        { ry: rotY },
        true,
      );
    }

    physicsWorld.addStaticBox(
      baseX,
      baseY + 5.7 * scale,
      baseZ,
      3.25 * scale,
      0.52 * scale,
      0.68 * scale,
      { ry: rotY },
      true,
    );
  }
}
