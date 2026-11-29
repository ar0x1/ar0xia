import * as THREE from 'three/webgpu';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AssetHandle, AssetManager } from '../assets/AssetManager';
import {
  ENVIRONMENT_ASSET_MANIFEST,
  type EnvironmentAssetPipeline,
} from '../assets/EnvironmentAssetPipeline';
import { defineComponent } from '../core/ecs/ComponentStore';
import type { EntityId } from '../core/ecs/Entity';
import type { ISystem, SystemTickContext } from '../core/ecs/System';
import type { World } from '../core/ecs/World';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { TerrainHeightfield } from '../rendering/environment/TerrainHeightfield';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import {
  createStylizedWaterMaterial,
  createStylizedWaterfallMaterial,
  type StylizedWaterController,
} from '../rendering/WaterMaterial';
import { EXPLORATION_LANDMARKS } from './RegionConfig';

interface KineticRingState {
  prevRotX: number;
  currRotX: number;
  prevRotY: number;
  currRotY: number;
  readonly speedX: number;
  readonly speedY: number;
  readonly object3d: THREE.Object3D;
}

const KineticRingComponent = defineComponent<KineticRingState>('m4:helios-kinetic-ring');

class HeliosKineticFixedSystem implements ISystem {
  public readonly id = 'm4-helios-kinetic-fixed';
  public readonly phase = 'fixedUpdate' as const;
  public readonly priority = 5;

  public execute(world: World, context: SystemTickContext): void {
    const dt = context.dtSec;
    world.each(KineticRingComponent, (_entity, ring) => {
      ring.prevRotX = ring.currRotX;
      ring.prevRotY = ring.currRotY;
      ring.currRotX += ring.speedX * dt;
      ring.currRotY += ring.speedY * dt;
    });
  }
}

class HeliosKineticInterpSystem implements ISystem {
  public readonly id = 'm4-helios-kinetic-interp';
  public readonly phase = 'postUpdate' as const;
  public readonly priority = -8;

  public execute(world: World, context: SystemTickContext): void {
    const alpha = context.alpha;
    world.each(KineticRingComponent, (_entity, ring) => {
      ring.object3d.rotation.x = ring.prevRotX + (ring.currRotX - ring.prevRotX) * alpha;
      ring.object3d.rotation.y = ring.prevRotY + (ring.currRotY - ring.prevRotY) * alpha;
    });
  }
}

type LandmarkBatchBucket = 'stone' | 'settlement' | 'alloy' | 'crystal' | 'lantern';

/**
 * M4 Regional Landmarks, Architecture, Waterfall & Exploration Props System (§3C–G, §7, §11).
 *
 * Constructs & registers physics colliders for:
 * - Silverveil 15m Waterfall Curtain, Upper Headwater Stream, Central Stone Bridge & South Ford
 * - Deep-water boundary colliders around Mirrorpool Lake & Waterfall Plunge Pool
 * - Expanded Astral Waystone Citadel (broken curtain walls, upper acropolis, colonnade)
 * - Helios Aether Relay Spire (.glb futuristic monolith + hex alloy deck + ECS gyro-rings)
 * - Windchime Hamlet (5 .glb timber cottages + wishing-well belfry plaza + fences & lanterns)
 * - Crownpeak Highlands cliff crags (`InstancedMesh`) & summit Sky-Cairn monument
 * - 7 Interactive Resonance Waypoint Steles across all 7 geographic zones
 *
 * Performance: Static architectural meshes across the entire region are merged by shared
 * material into just 5 batched draw calls + 1 InstancedMesh crag batch + 2 animated gyro-rings.
 */
export class RegionLandmarksSystem {
  private readonly rootGroup = new THREE.Group();
  private readonly handles: AssetHandle<unknown>[] = [];
  private readonly entities: EntityId[] = [];
  private readonly buckets: Record<LandmarkBatchBucket, THREE.BufferGeometry[]> = {
    stone: [],
    settlement: [],
    alloy: [],
    crystal: [],
    lantern: [],
  };

  private cragsMesh: THREE.InstancedMesh | null = null;
  private beaconCrystalsMesh: THREE.InstancedMesh | null = null;
  private readonly beaconBaseTransforms = new Map<
    string,
    { index: number; x: number; y: number; z: number }
  >();
  private upperWaterController: StylizedWaterController | null = null;
  private disposed = false;

  public constructor(
    private readonly world: World,
    private readonly assetManager: AssetManager,
    private readonly assetPipeline: EnvironmentAssetPipeline,
    private readonly materialLibrary: MaterialLibrary,
    private readonly heightfield: TerrainHeightfield,
  ) {
    this.rootGroup.name = 'M4_RegionLandmarksAndArchitecture';
  }

  public async init(
    parent: THREE.Object3D,
    physicsWorld: PhysicsWorld | null,
  ): Promise<void> {
    this.world.registerSystem(new HeliosKineticFixedSystem());
    this.world.registerSystem(new HeliosKineticInterpSystem());

    this.buildSilverveilWaterfallAndBridges(physicsWorld);
    this.buildDeepWaterBoundaryColliders(physicsWorld);
    this.buildExpandedAstralCitadel(physicsWorld);
    await this.buildHeliosAetherSpire(physicsWorld);
    await this.buildWindchimeHamlet(physicsWorld);
    this.buildCrownpeakHighlandCragsAndSummit(physicsWorld);
    this.buildExplorationWaypointSteles(physicsWorld);
    this.buildSunbreezeProvingRing(physicsWorld);

    this.flushMaterialBatches();
    parent.add(this.rootGroup);
  }

  /**
   * Visually brightens/scales a landmark's resonance crystal when the player attunes it with [F].
   */
  public markLandmarkAttuned(landmarkId: string): void {
    const entry = this.beaconBaseTransforms.get(landmarkId);
    if (entry && this.beaconCrystalsMesh) {
      const m4 = new THREE.Matrix4().compose(
        new THREE.Vector3(entry.x, entry.y + 0.18, entry.z),
        new THREE.Quaternion(),
        new THREE.Vector3(1.42, 1.65, 1.42),
      );
      this.beaconCrystalsMesh.setMatrixAt(entry.index, m4);
      this.beaconCrystalsMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.entities.length; i += 1) {
      this.world.destroyEntity(this.entities[i]!);
    }
    this.entities.length = 0;

    this.cragsMesh?.dispose();
    this.cragsMesh = null;
    this.beaconCrystalsMesh?.dispose();
    this.beaconCrystalsMesh = null;
    this.beaconBaseTransforms.clear();

    this.upperWaterController?.handle.release();
    this.upperWaterController = null;

    this.rootGroup.removeFromParent();
    this.rootGroup.clear();

    for (let i = this.handles.length - 1; i >= 0; i -= 1) {
      this.handles[i]!.release();
    }
    this.handles.length = 0;
  }

  private buildSilverveilWaterfallAndBridges(physicsWorld: PhysicsWorld | null): void {
    const wfCenterX = this.heightfield.RiverCenterX(TerrainHeightfield.WATERFALL_Z);
    const wfTopY = TerrainHeightfield.UPPER_WATER_LEVEL_Y + 0.1;
    const wfBottomY = TerrainHeightfield.WATER_LEVEL_Y - 0.35;
    const wfHeight = wfTopY - wfBottomY;

    // 1. Vertical rushing Silverveil Waterfall Curtain (11.5m wide × 15.4m tall)
    const curtainGeo = new THREE.PlaneGeometry(11.6, wfHeight, 16, 20);
    // Curve the waterfall curtain slightly forward in a natural parabolic arc
    const cPos = curtainGeo.getAttribute('position');
    for (let i = 0; i < cPos.count; i += 1) {
      const lx = cPos.getX(i);
      const ly = cPos.getY(i);
      const normY = (ly + wfHeight * 0.5) / wfHeight; // 0 = base, 1 = crest
      const forwardArc = Math.sin(normY * Math.PI) * 1.45 - Math.abs(lx) * 0.08;
      cPos.setZ(i, forwardArc);
    }
    curtainGeo.computeVertexNormals();

    this.handles.push(
      this.assetManager.registerImmediate('m4:geo:waterfall-curtain', 'geometry', curtainGeo, {
        bytes: 8192,
        dispose: (g) => g.dispose(),
      }),
    );

    const wfMatHandle = createStylizedWaterfallMaterial(this.assetManager);
    this.handles.push(wfMatHandle);

    const wfMesh = new THREE.Mesh(curtainGeo, wfMatHandle.data);
    wfMesh.name = 'SilverveilWaterfallCascade';
    wfMesh.position.set(
      wfCenterX,
      wfBottomY + wfHeight * 0.5,
      TerrainHeightfield.WATERFALL_Z + 1.4,
    );
    wfMesh.renderOrder = 3;
    this.rootGroup.add(wfMesh);

    // Framing mossy cliff boulders flanking the waterfall crest & plunge pool
    for (const side of [-1, 1] as const) {
      const bx = wfCenterX + side * 7.2;
      const bz = TerrainHeightfield.WATERFALL_Z + 0.8;
      this.pushPart(
        new THREE.DodecahedronGeometry(3.8, 1),
        bx,
        8.2,
        bz,
        0x64748b,
        'stone',
        0,
        side * 0.4,
        0,
        1.1,
        2.4,
        1.1,
      );
      physicsWorld?.addStaticBox(bx, 8.2, bz, 3.6, 8.5, 3.6, undefined, true);
    }

    // 2. Upper Headwater Stream Water Ribbon (z = -286m .. -151.5m at y = +14.85m)
    const upperGeo = this.createRiverRibbonGeometry(
      -286,
      TerrainHeightfield.WATERFALL_Z + 0.8,
      36,
      TerrainHeightfield.UPPER_WATER_LEVEL_Y,
    );
    this.handles.push(
      this.assetManager.registerImmediate('m4:geo:upper-headwater-ribbon', 'geometry', upperGeo, {
        bytes: 8192,
        dispose: (g) => g.dispose(),
      }),
    );
    this.upperWaterController = createStylizedWaterMaterial(this.assetManager, {
      id: 'm4:mat:upper-headwater',
      flowSpeed: 1.15,
    });
    const upperMesh = new THREE.Mesh(upperGeo, this.upperWaterController.material);
    upperMesh.name = 'SilverveilUpperHeadwaterStream';
    upperMesh.renderOrder = 2;
    this.rootGroup.add(upperMesh);

    // 3. Silverveil Central Stone Bridge (spans river at z = +0.5m, north of z = +4.5m stepping stones)
    const bridgeZ = -2.2;
    const bridgeCx = this.heightfield.RiverCenterX(bridgeZ);
    const deckY = 1.38;
    const spanHalfX = 9.4;

    // Approach ramps on West & East riverbanks (gentle 11 deg autostep/walkable transition!)
    this.pushPart(
      new THREE.BoxGeometry(4.4, 0.36, 3.8),
      bridgeCx - spanHalfX - 1.8,
      deckY - 0.36,
      bridgeZ,
      0xd6dad2,
      'stone',
      0,
      0,
      0.18,
    );
    physicsWorld?.addStaticBox(
      bridgeCx - spanHalfX - 1.8,
      deckY - 0.36,
      bridgeZ,
      2.2,
      0.18,
      1.9,
      { rz: 0.18 },
      false,
    );

    this.pushPart(
      new THREE.BoxGeometry(4.4, 0.36, 3.8),
      bridgeCx + spanHalfX + 1.8,
      deckY - 0.36,
      bridgeZ,
      0xd6dad2,
      'stone',
      0,
      0,
      -0.18,
    );
    physicsWorld?.addStaticBox(
      bridgeCx + spanHalfX + 1.8,
      deckY - 0.36,
      bridgeZ,
      2.2,
      0.18,
      1.9,
      { rz: -0.18 },
      false,
    );

    // Main bridge stone deck + twin carved parapets + central piers
    this.pushPart(
      new THREE.BoxGeometry(spanHalfX * 2, 0.42, 3.8),
      bridgeCx,
      deckY,
      bridgeZ,
      0xe2e4dc,
      'stone',
    );
    physicsWorld?.addStaticBox(bridgeCx, deckY, bridgeZ, spanHalfX, 0.21, 1.9, undefined, false);

    for (const sideZ of [-1.72, 1.72] as const) {
      this.pushPart(
        new THREE.BoxGeometry(spanHalfX * 2, 0.62, 0.32),
        bridgeCx,
        deckY + 0.5,
        bridgeZ + sideZ,
        0xcfd4cb,
        'stone',
      );
      physicsWorld?.addStaticBox(
        bridgeCx,
        deckY + 0.5,
        bridgeZ + sideZ,
        spanHalfX,
        0.32,
        0.16,
        undefined,
        false,
      );
    }
    for (const pierX of [-4.6, 4.6] as const) {
      this.pushPart(
        new THREE.CylinderGeometry(0.55, 0.68, 3.2, 8),
        bridgeCx + pierX,
        deckY - 1.6,
        bridgeZ,
        0xbec4bb,
        'stone',
      );
    }

    // 4. Southern Mirrorpool Stepping-Stone Ford (z = +88.0m, connecting Forest & Hamlet)
    const southFordZ = 88.0;
    const southCx = this.heightfield.RiverCenterX(southFordZ);
    for (let s = -4; s <= 4; s += 1) {
      const sx = southCx + s * 2.05;
      const sz = southFordZ + Math.sin(s * 1.1) * 0.55;
      const sy = TerrainHeightfield.WATER_LEVEL_Y - 0.04;
      this.pushPart(
        new THREE.CylinderGeometry(0.95, 1.08, 0.44, 8),
        sx,
        sy,
        sz,
        0x9aa6b2,
        'stone',
      );
      physicsWorld?.addStaticCylinder(sx, sy, sz, 0.24, 0.98, false);
    }
  }

  private buildDeepWaterBoundaryColliders(physicsWorld: PhysicsWorld | null): void {
    if (!physicsWorld) return;
    // Block wading into chest-deep lake/plunge basins while keeping all shallow shores,
    // bridges (z = -2.2), central ford (z = +4.5), and south ford (z = +88.0) 100% open!
    const deepSegments: readonly [number, number][] = [
      [-149.0, -133.0], // Waterfall deep plunge basin
      [-85.0, -12.0], // Northern deep river channel
      [14.0, 78.0], // Mirrorpool Lake deep basin
      [98.0, 220.0], // Southern canyon deep outflow
    ];

    for (const [zStart, zEnd] of deepSegments) {
      const steps = Math.max(2, Math.ceil((zEnd - zStart) / 10.0));
      const dz = (zEnd - zStart) / steps;
      for (let i = 0; i < steps; i += 1) {
        const zMid = zStart + (i + 0.5) * dz;
        const cx = this.heightfield.RiverCenterX(zMid);
        const deepHalfW = Math.max(2.2, this.heightfield.riverHalfWidth(zMid) - 2.4);
        physicsWorld.addStaticBox(
          cx,
          TerrainHeightfield.WATER_LEVEL_Y + 0.85,
          zMid,
          deepHalfW,
          1.25,
          dz * 0.56,
          undefined,
          false,
        );
      }
    }
  }

  private buildExpandedAstralCitadel(physicsWorld: PhysicsWorld | null): void {
    const ux = TerrainHeightfield.UPPER_RUINS_POS.x;
    const uz = TerrainHeightfield.UPPER_RUINS_POS.z;
    const uy = this.heightfield.sampleHeight(ux, uz);

    // Circular ancient star-compass stone dais on the Upper Citadel bluff (-54, -36)
    this.pushPart(
      new THREE.CylinderGeometry(6.8, 7.4, 0.38, 12),
      ux,
      uy + 0.14,
      uz,
      0xdfe3da,
      'stone',
    );
    physicsWorld?.addStaticCylinder(ux, uy + 0.14, uz, 0.19, 7.1, false);

    // Broken ancient curtain wall arcs & colonnade pillars framing the western vista
    const wallSpecs: readonly [number, number, number, number, number][] = [
      [-8.5, -5.2, 4.2, 3.1, 0.52],
      [7.8, -6.4, 3.6, 2.2, -0.48],
      [-9.2, 5.8, 3.4, 1.9, 1.15],
    ];
    for (const [ox, oz, w, h, rotY] of wallSpecs) {
      const wx = ux + ox;
      const wz = uz + oz;
      const wy = this.heightfield.sampleHeight(wx, wz);
      this.pushPart(
        new THREE.BoxGeometry(w, h, 0.72),
        wx,
        wy + h * 0.5 - 0.15,
        wz,
        0xd4d8cf,
        'stone',
        0,
        rotY,
        0,
      );
      physicsWorld?.addStaticBox(
        wx,
        wy + h * 0.5 - 0.15,
        wz,
        w * 0.5,
        h * 0.5,
        0.36,
        { ry: rotY },
        true,
      );
    }

    // 6 tall & broken fluted columns around the Upper Citadel perimeter
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 1.65 - 1.2;
      const px = ux + Math.cos(ang) * 9.6;
      const pz = uz + Math.sin(ang) * 9.6;
      const py = this.heightfield.sampleHeight(px, pz);
      const tall = i % 2 === 0;
      const colH = tall ? 4.4 : 2.1;
      this.pushPart(
        new THREE.CylinderGeometry(0.42, 0.48, colH, 8),
        px,
        py + colH * 0.5 - 0.1,
        pz,
        0xdcded6,
        'stone',
      );
      physicsWorld?.addStaticCylinder(px, py + colH * 0.5 - 0.1, pz, colH * 0.5, 0.48, true);
    }
  }

  private async buildHeliosAetherSpire(physicsWorld: PhysicsWorld | null): Promise<void> {
    const hx = TerrainHeightfield.HELIOS_SPIRE_POS.x;
    const hz = TerrainHeightfield.HELIOS_SPIRE_POS.z;
    const hy = this.heightfield.sampleHeight(hx, hz);

    const alloyMat = this.materialLibrary.createFuturisticAlloyMaterial(
      'm4:mat:helios-spire-alloy',
    );
    const crystalMat = this.materialLibrary.createResonanceCrystalMaterial(
      'm4:mat:helios-spire-core',
    );

    // Load real futuristic .glb spire via EnvironmentAssetPipeline
    let spireHandle: AssetHandle<GLTF> | null = null;
    try {
      spireHandle = await this.assetPipeline.loadGltf(
        ENVIRONMENT_ASSET_MANIFEST.models.heliosAetherSpire.id,
        ENVIRONMENT_ASSET_MANIFEST.models.heliosAetherSpire.url,
      );
      this.handles.push(spireHandle);
    } catch {
      spireHandle = null;
    }

    if (spireHandle) {
      const spireObj = this.assetPipeline.instantiateGltfScene(spireHandle, (meshName) =>
        meshName.includes('Core') || meshName.includes('Resonance') ? crystalMat : alloyMat,
      );
      spireObj.name = 'HeliosAetherSpire_GLB';
      spireObj.position.set(hx, hy - 0.05, hz);
      spireObj.scale.setScalar(1.25);
      this.rootGroup.add(spireObj);
    } else {
      // Offline test fallback monolith
      this.pushPart(
        new THREE.CylinderGeometry(0.85, 1.65, 14.0, 6),
        hx,
        hy + 7.0,
        hz,
        0xf0f5fa,
        'alloy',
      );
    }

    // Spire solid physics collider (stepped hex dais + central monolith shaft)
    physicsWorld?.addStaticCylinder(hx, hy + 0.35, hz, 0.38, 4.1, false);
    physicsWorld?.addStaticCylinder(hx, hy + 8.5, hz, 8.5, 1.85, true);

    // Hexagonal Titanium Observation Deck & 6 Perimeter Energy Pylons
    this.pushPart(
      new THREE.CylinderGeometry(13.5, 14.2, 0.32, 6),
      hx - 3.0,
      hy + 0.08,
      hz + 2.0,
      0xdce4ee,
      'alloy',
    );
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + 0.25;
      const px = hx - 3.0 + Math.cos(ang) * 12.2;
      const pz = hz + 2.0 + Math.sin(ang) * 12.2;
      const py = this.heightfield.sampleHeight(px, pz);
      // Leave western ramp entrance open
      if (Math.cos(ang) < -0.65) continue;

      this.pushPart(
        new THREE.BoxGeometry(0.55, 2.8, 0.55),
        px,
        py + 1.4,
        pz,
        0x283548,
        'alloy',
        0,
        ang,
        0,
      );
      this.pushPart(
        new THREE.OctahedronGeometry(0.32, 0),
        px,
        py + 3.15,
        pz,
        0x5cecff,
        'crystal',
      );
      physicsWorld?.addStaticBox(px, py + 1.4, pz, 0.32, 1.4, 0.32, { ry: ang }, true);
    }

    // 2 ECS-Animated Counter-Rotating Levitating Gyroscopic Containment Rings!
    const outerRingGeo = new THREE.TorusGeometry(3.8, 0.14, 8, 32);
    const innerRingGeo = new THREE.TorusGeometry(2.75, 0.11, 8, 28);
    this.handles.push(
      this.assetManager.registerImmediate('m4:geo:helios-ring-outer', 'geometry', outerRingGeo, {
        bytes: 4096,
        dispose: (g) => g.dispose(),
      }),
      this.assetManager.registerImmediate('m4:geo:helios-ring-inner', 'geometry', innerRingGeo, {
        bytes: 4096,
        dispose: (g) => g.dispose(),
      }),
    );

    for (const [geo, ringY, sx, sy] of [
      [outerRingGeo, hy + 11.8, 0.32, 0.65],
      [innerRingGeo, hy + 14.6, -0.48, -0.82],
    ] as const) {
      const mesh = new THREE.Mesh(geo, crystalMat);
      mesh.position.set(hx, ringY, hz);
      this.rootGroup.add(mesh);

      const ent = this.world.createEntity();
      this.entities.push(ent);
      this.world.addComponent(ent, KineticRingComponent, {
        prevRotX: 0.4,
        currRotX: 0.4,
        prevRotY: 0,
        currRotY: 0,
        speedX: sx,
        speedY: sy,
        object3d: mesh,
      });
    }
  }

  private async buildWindchimeHamlet(physicsWorld: PhysicsWorld | null): Promise<void> {
    const px = TerrainHeightfield.HAMLET_PLAZA_POS.x;
    const pz = TerrainHeightfield.HAMLET_PLAZA_POS.z;
    const py = this.heightfield.sampleHeight(px, pz);

    // 1. Central Village Wishing-Well & Tall Wooden Windchime Belfry Marker
    this.pushPart(
      new THREE.CylinderGeometry(5.6, 6.0, 0.24, 12),
      px,
      py + 0.06,
      pz,
      0xcbd0c6,
      'settlement',
    );
    this.pushPart(
      new THREE.CylinderGeometry(1.25, 1.38, 1.05, 10),
      px,
      py + 0.62,
      pz,
      0x9aa4b0,
      'settlement',
    );
    // Belfry timber frame + pitched roof + glowing brass windchime lantern
    this.pushPart(
      new THREE.CylinderGeometry(0.12, 0.14, 4.4, 6),
      px - 1.05,
      py + 2.3,
      pz,
      0x583a28,
      'settlement',
    );
    this.pushPart(
      new THREE.CylinderGeometry(0.12, 0.14, 4.4, 6),
      px + 1.05,
      py + 2.3,
      pz,
      0x583a28,
      'settlement',
    );
    this.pushPart(
      new THREE.ConeGeometry(1.75, 1.25, 4),
      px,
      py + 4.95,
      pz,
      0x36536e,
      'settlement',
      0,
      Math.PI / 4,
      0,
    );
    this.pushPart(
      new THREE.CylinderGeometry(0.24, 0.18, 0.55, 6),
      px,
      py + 3.95,
      pz,
      0xffcf70,
      'lantern',
    );
    physicsWorld?.addStaticCylinder(px, py + 1.2, pz, 1.2, 1.38, false);

    // 2. Load real .glb Windchime Cottage & instantiate 5 houses around the plaza crescent
    let cottageHandle: AssetHandle<GLTF> | null = null;
    try {
      cottageHandle = await this.assetPipeline.loadGltf(
        ENVIRONMENT_ASSET_MANIFEST.models.windchimeCottage.id,
        ENVIRONMENT_ASSET_MANIFEST.models.windchimeCottage.url,
      );
      this.handles.push(cottageHandle);
    } catch {
      cottageHandle = null;
    }

    const cottagePlacements: readonly [number, number, number, number][] = [
      [px - 15.5, pz - 11.0, 0.72, 1.0],
      [px + 15.8, pz - 9.5, -0.82, 1.06],
      [px + 17.5, pz + 8.5, -1.95, 0.96],
      [px + 2.5, pz + 17.8, 3.08, 1.08],
      [px - 15.8, pz + 10.5, 1.88, 0.98],
    ];

    // Marker group for scene-graph inspection tests
    const hamletMarker = new THREE.Group();
    hamletMarker.name = 'WindchimeHamlet_Settlement';
    hamletMarker.position.set(px, py, pz);
    this.rootGroup.add(hamletMarker);

    for (const [cx, cz, rotY, scale] of cottagePlacements) {
      const cy = this.heightfield.sampleHeight(cx, cz);

      if (cottageHandle) {
        cottageHandle.data.scene.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          const clonedGeo = mesh.geometry.index
            ? mesh.geometry.toNonIndexed()
            : mesh.geometry.clone();
          const m4 = new THREE.Matrix4().compose(
            new THREE.Vector3(cx, cy - 0.08, cz),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
            new THREE.Vector3(scale, scale, scale),
          );
          clonedGeo.applyMatrix4(m4);
          clonedGeo.computeVertexNormals();

          const isLantern = mesh.name.includes('Lantern');
          this.normalizeBucketGeometry(clonedGeo, isLantern ? 0xffcf70 : 0xf3ead8);

          if (isLantern) {
            this.buckets.lantern.push(clonedGeo);
          } else {
            this.buckets.settlement.push(clonedGeo);
          }
        });
      } else {
        this.pushPart(
          new THREE.BoxGeometry(5.2 * scale, 3.8 * scale, 4.4 * scale),
          cx,
          cy + 1.9 * scale,
          cz,
          0xf3ead8,
          'settlement',
          0,
          rotY,
          0,
        );
      }

      // Solid building & camera collision box (`occludesCamera = true` prevents camera clipping inside houses!)
      physicsWorld?.addStaticBox(
        cx,
        cy + 2.5 * scale,
        cz,
        2.75 * scale,
        2.6 * scale,
        2.35 * scale,
        { ry: rotY },
        true,
      );
    }

    // 3. Village Timber Rail Fences, Market Crates & Warm Street Lantern Posts
    const lanternPosts: readonly [number, number][] = [
      [px - 7.5, pz - 7.5],
      [px + 7.8, pz - 7.2],
      [px + 8.2, pz + 7.6],
      [px - 7.8, pz + 7.2],
      [62.0, 82.0],
      [44.0, 52.0],
    ];
    for (const [lx, lz] of lanternPosts) {
      const ly = this.heightfield.sampleHeight(lx, lz);
      this.pushPart(
        new THREE.CylinderGeometry(0.09, 0.12, 3.1, 6),
        lx,
        ly + 1.5,
        lz,
        0x543828,
        'settlement',
      );
      this.pushPart(
        new THREE.BoxGeometry(0.32, 0.42, 0.32),
        lx,
        ly + 3.1,
        lz,
        0xffcf70,
        'lantern',
      );
      physicsWorld?.addStaticCylinder(lx, ly + 1.5, lz, 1.55, 0.16, false);
    }

    // Wooden fence segments & supply crates along village edge
    for (const [fx, fz, fyaw] of [
      [px - 22.0, pz - 1.5, 0.12],
      [px + 22.5, pz - 0.5, -0.15],
      [px + 10.5, pz + 21.5, 1.45],
    ] as const) {
      const fy = this.heightfield.sampleHeight(fx, fz);
      this.pushPart(
        new THREE.BoxGeometry(0.16, 0.95, 5.4),
        fx,
        fy + 0.55,
        fz,
        0x6e4b34,
        'settlement',
        0,
        fyaw,
        0,
      );
      physicsWorld?.addStaticBox(fx, fy + 0.5, fz, 0.14, 0.55, 2.7, { ry: fyaw }, false);
    }
  }

  private buildCrownpeakHighlandCragsAndSummit(physicsWorld: PhysicsWorld | null): void {
    // 1. Crownpeak Summit Sky-Cairn Overlook Monument (-95, +24.4m, -146)
    const sx = TerrainHeightfield.CROWNPEAK_SUMMIT_POS.x;
    const sz = TerrainHeightfield.CROWNPEAK_SUMMIT_POS.z;
    const sy = this.heightfield.sampleHeight(sx, sz);

    this.pushPart(
      new THREE.CylinderGeometry(4.2, 4.8, 0.34, 10),
      sx,
      sy + 0.12,
      sz,
      0xd8ddd6,
      'stone',
    );
    // Ancient Wind-Dial Stone Arch on the mountain summit
    this.pushPart(
      new THREE.TorusGeometry(2.3, 0.32, 8, 20, Math.PI),
      sx - 1.8,
      sy + 0.3,
      sz - 1.8,
      0xdde2da,
      'stone',
      0,
      0.75,
      0,
    );

    // 2. Instanced Towering Stratified Alpine Cliff Spires framing Crownpeak & Outer Rim
    const spireGeo = new THREE.ConeGeometry(1.0, 1.0, 6);
    spireGeo.translate(0, 0.45, 0);
    this.handles.push(
      this.assetManager.registerImmediate('m4:geo:alpine-crag-spire', 'geometry', spireGeo, {
        bytes: 2048,
        dispose: (g) => g.dispose(),
      }),
    );

    const rockMat = this.materialLibrary.createStylizedRockMaterial('m4:mat:alpine-crags');
    const dummy = new THREE.Object3D();
    const matrices: THREE.Matrix4[] = [];

    let seed = 606070;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    for (let i = 0; i < 650 && matrices.length < 72; i += 1) {
      let x: number;
      let z: number;
      if (i % 2 === 0) {
        // Crownpeak & northern waterfall cliffs
        x = -195 + rand() * 240;
        z = -235 + rand() * 135;
      } else {
        // Natural outer mountain perimeter crags (r = 225..278m)
        const ang = rand() * Math.PI * 2;
        const rad = 225 + rand() * 52;
        x = Math.cos(ang) * rad;
        z = Math.sin(ang) * rad;
      }

      // Keep crags completely clear of trails, river, and summit platform!
      if (this.heightfield.samplePathInfo(x, z).distanceM < 7.5) continue;
      if (this.heightfield.distanceToRiverEdge(x, z) < 7.0) continue;
      if (Math.hypot(x - sx, z - sz) < 14.0) continue;

      const y = this.heightfield.sampleHeight(x, z);
      const radiusW = 2.6 + rand() * 4.5;
      const heightH = 6.5 + rand() * 14.0;

      dummy.position.set(x, y - 1.2, z);
      dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
      dummy.scale.set(radiusW, heightH, radiusW * (0.75 + rand() * 0.45));
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      physicsWorld?.addStaticCylinder(x, y + heightH * 0.35, z, heightH * 0.45, radiusW * 0.72, true);
    }

    const crags = new THREE.InstancedMesh(spireGeo, rockMat, matrices.length);
    crags.name = 'InstancedMountainCrags';
    crags.castShadow = true;
    crags.receiveShadow = true;
    for (let i = 0; i < matrices.length; i += 1) {
      crags.setMatrixAt(i, matrices[i]!);
    }
    crags.instanceMatrix.needsUpdate = true;
    crags.computeBoundingSphere();
    this.cragsMesh = crags;
    this.rootGroup.add(crags);
  }

  private buildExplorationWaypointSteles(physicsWorld: PhysicsWorld | null): void {
    const crystalMat = this.materialLibrary.createResonanceCrystalMaterial(
      'm4:mat:waypoint-beacon-crystal',
    );
    const beaconGeo = new THREE.OctahedronGeometry(0.34, 0);
    beaconGeo.scale(0.75, 1.45, 0.75);
    this.handles.push(
      this.assetManager.registerImmediate('m4:geo:waypoint-crystal', 'geometry', beaconGeo, {
        bytes: 2048,
        dispose: (g) => g.dispose(),
      }),
    );

    const instanced = new THREE.InstancedMesh(
      beaconGeo,
      crystalMat,
      EXPLORATION_LANDMARKS.length,
    );
    instanced.name = 'InstancedLandmarkBeacons';
    const dummy = new THREE.Object3D();

    for (let i = 0; i < EXPLORATION_LANDMARKS.length; i += 1) {
      const lm = EXPLORATION_LANDMARKS[i]!;
      const y = this.heightfield.sampleHeight(lm.x, lm.z);
      const isTech = lm.zoneId === 'helios-relay-mesa';

      this.pushPart(
        new THREE.CylinderGeometry(0.32, 0.44, 1.35, 6),
        lm.x,
        y + 0.65,
        lm.z,
        isTech ? 0xdde6f0 : 0xdadfd8,
        isTech ? 'alloy' : 'stone',
      );
      physicsWorld?.addStaticCylinder(lm.x, y + 0.65, lm.z, 0.68, 0.42, false);

      const cy = y + 1.85;
      dummy.position.set(lm.x, cy, lm.z);
      dummy.rotation.set(0, i * 0.6, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
      this.beaconBaseTransforms.set(lm.id, { index: i, x: lm.x, y: cy, z: lm.z });
    }

    instanced.instanceMatrix.needsUpdate = true;
    instanced.computeBoundingSphere();
    this.beaconCrystalsMesh = instanced;
    this.rootGroup.add(instanced);
  }

  /**
   * M5 Designated Combat Testing Area (§13): **Sunbreeze Proving Ring**.
   * Broad, flat, camera-friendly 28m stone-ringed combat clearing in Sunbreeze Grasslands.
   */
  private buildSunbreezeProvingRing(physicsWorld: PhysicsWorld | null): void {
    const cx = TerrainHeightfield.PROVING_RING_POS.x;
    const cz = TerrainHeightfield.PROVING_RING_POS.z;
    const floorY = this.heightfield.sampleHeight(cx, cz);

    // Flush inlaid central emblem & outer ring curb (purely walkable, zero camera/dodge snagging)
    this.pushPart(
      new THREE.CylinderGeometry(3.4, 3.6, 0.08, 16),
      cx,
      floorY - 0.01,
      cz,
      0xdadfd8,
      'stone',
    );
    this.pushPart(
      new THREE.RingGeometry(10.4, 11.2, 28),
      cx,
      floorY + 0.02,
      cz,
      0xd3dad2,
      'stone',
      -Math.PI * 0.5,
    );

    // 8 weathered outer ring boundary markers at r = 14.6m (leaving wide entrance gaps)
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2 + 0.38;
      // Leave Southwest approach from spawn courtyard completely wide open
      if (Math.cos(ang + 2.35) > 0.72) continue;

      const px = cx + Math.cos(ang) * 14.6;
      const pz = cz + Math.sin(ang) * 14.6;
      const py = this.heightfield.sampleHeight(px, pz);

      this.pushPart(
        new THREE.BoxGeometry(1.15, 1.45, 0.65),
        px,
        py + 0.68,
        pz,
        0xd6dcd4,
        'stone',
        0,
        -ang + Math.PI * 0.5,
        0,
      );
      physicsWorld?.addStaticBox(
        px,
        py + 0.68,
        pz,
        0.58,
        0.72,
        0.34,
        { ry: -ang + Math.PI * 0.5 },
        false,
      );

      if (i % 2 === 0) {
        this.pushPart(
          new THREE.OctahedronGeometry(0.24, 0),
          px,
          py + 1.66,
          pz,
          0x67e8f9,
          'crystal',
        );
      }
    }
  }

  private flushMaterialBatches(): void {
    const mats: Record<LandmarkBatchBucket, THREE.Material> = {
      stone: this.materialLibrary.createStylizedAnimeStoneMaterial('m4:mat:batch-ruin-stone'),
      settlement: this.materialLibrary.createSettlementArchitectureMaterial('m4:mat:batch-settlement'),
      alloy: this.materialLibrary.createFuturisticAlloyMaterial('m4:mat:batch-tech-alloy'),
      crystal: this.materialLibrary.createResonanceCrystalMaterial('m4:mat:batch-aether-crystal'),
      lantern: this.materialLibrary.createWarmLanternMaterial('m4:mat:batch-warm-lantern'),
    };

    const mergedGeos: THREE.BufferGeometry[] = [];
    for (const key of ['stone', 'settlement', 'alloy', 'crystal', 'lantern'] as const) {
      const list = this.buckets[key];
      if (list.length === 0) continue;

      const merged = mergeGeometries(list, false);
      for (let i = 0; i < list.length; i += 1) {
        list[i]!.dispose();
      }
      list.length = 0;
      mergedGeos.push(merged);

      const mesh = new THREE.Mesh(merged, mats[key]);
      mesh.name = `M4_RegionBatch_${key}`;
      mesh.castShadow = key !== 'lantern' && key !== 'crystal';
      mesh.receiveShadow = true;
      this.rootGroup.add(mesh);
    }

    this.handles.push(
      this.assetManager.registerImmediate('m4:geo:landmark-batches', 'geometry', mergedGeos, {
        bytes: 98304,
        dispose: (geos) => {
          for (const g of geos) g.dispose();
        },
      }),
    );
  }

  private pushPart(
    rawGeo: THREE.BufferGeometry,
    px: number,
    py: number,
    pz: number,
    hexColor: number,
    bucket: LandmarkBatchBucket,
    rx: number = 0,
    ry: number = 0,
    rz: number = 0,
    sx: number = 1,
    sy: number = 1,
    sz: number = 1,
  ): void {
    const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
    if (g !== rawGeo) rawGeo.dispose();

    const pos = g.getAttribute('position');
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
    }

    const col = new THREE.Color(hexColor);
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i += 1) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const m4 = new THREE.Matrix4().compose(
      new THREE.Vector3(px, py, pz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ')),
      new THREE.Vector3(sx, sy, sz),
    );
    g.applyMatrix4(m4);
    g.computeVertexNormals();
    this.normalizeBucketGeometry(g, hexColor);

    this.buckets[bucket].push(g);
  }

  private normalizeBucketGeometry(g: THREE.BufferGeometry, fallbackHex: number): void {
    const pos = g.getAttribute('position');
    const count = pos.count;

    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }

    const existingColor = g.getAttribute('color');
    if (!existingColor) {
      const col = new THREE.Color(fallbackHex);
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    } else if (existingColor.itemSize !== 3 || !(existingColor.array instanceof Float32Array)) {
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        colors[i * 3] = existingColor.getX(i);
        colors[i * 3 + 1] = existingColor.getY(i);
        colors[i * 3 + 2] = existingColor.getZ(i);
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }

    for (const attrName of Object.keys(g.attributes)) {
      if (
        attrName !== 'position' &&
        attrName !== 'normal' &&
        attrName !== 'uv' &&
        attrName !== 'color'
      ) {
        g.deleteAttribute(attrName);
      }
    }
  }

  private createRiverRibbonGeometry(
    zMin: number,
    zMax: number,
    lengthSteps: number,
    waterY: number,
  ): THREE.BufferGeometry {
    const widthSteps = 10;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz <= lengthSteps; iz += 1) {
      const tz = iz / lengthSteps;
      const z = zMin + (zMax - zMin) * tz;
      const cx = this.heightfield.RiverCenterX(z);
      const halfWidth = this.heightfield.riverHalfWidth(z) + 2.2;

      for (let ix = 0; ix <= widthSteps; ix += 1) {
        const tx = ix / widthSteps;
        const x = cx + (tx - 0.5) * 2.0 * halfWidth;
        positions.push(x, waterY, z);
        normals.push(0, 1, 0);
        uvs.push(tx, tz * 6.0);
      }
    }

    const stride = widthSteps + 1;
    for (let iz = 0; iz < lengthSteps; iz += 1) {
      for (let ix = 0; ix < widthSteps; ix += 1) {
        const a = iz * stride + ix;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geo.setIndex(indices);
    return geo;
  }
}
