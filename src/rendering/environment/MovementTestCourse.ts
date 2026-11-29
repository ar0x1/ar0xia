import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AssetHandle, AssetManager } from '../../assets/AssetManager';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import type { MaterialLibrary } from '../MaterialLibrary';
import type { TerrainHeightfield } from './TerrainHeightfield';

export interface MovementTestSpawnInfo {
  readonly footX: number;
  readonly footY: number;
  readonly footZ: number;
  readonly initialYawRad: number;
}

type MaterialBucket = 'stone' | 'rock' | 'accent';

/**
 * M3 Dedicated Character Movement & Camera Testing Area (§10 & §12).
 *
 * Integrated into the Eastern Riverside Terrace of the M2 Anime Valley
 * (`x: 15..36m, z: -9..21m`), styled as weathered Wayfarer Ruin Training Grounds:
 * 1. Flat Calibration Stone Pad (`9m × 9m`) — spawn & omni-directional locomotion pad
 * 2. 4 Graded Slope Ramps (`16°` gentle, `30°` medium, `42°` steep walkable, `58°` cliff block)
 * 3. Autostep Stone Stairs (`0.26m` risers) + Elevated Jump Platforms (`+0.85m`, `+1.65m`, `+2.45m`)
 * 4. Obstacle Slalom Pillars, Camera-Occlusion Wall/Lintel Arch, Mossy Rocks & Ground Mounds
 *
 * Performance Optimization (§12): All static course visual meshes are pre-transformed and
 * merged by material into just 3 batched draw calls while maintaining exact individual
 * Rapier physics colliders.
 */
export class MovementTestCourse {
  private readonly rootGroup = new THREE.Group();
  private readonly bucketParts: Record<MaterialBucket, THREE.BufferGeometry[]> = {
    stone: [],
    rock: [],
    accent: [],
  };
  private mergedGeometries: THREE.BufferGeometry[] = [];
  private geoHandle: AssetHandle<readonly THREE.BufferGeometry[]> | null = null;
  private disposed = false;

  public static readonly SPAWN_X = 18.5;
  public static readonly SPAWN_Z = 4.0;
  /** Face west-northwest (-X/-Z) looking toward the Crystal River ford & Hilltop Sanctuary! */
  public static readonly SPAWN_YAW_RAD = -1.92;

  public constructor(
    private readonly assetManager: AssetManager,
    private readonly materialLibrary: MaterialLibrary,
    private readonly heightfield: TerrainHeightfield,
  ) {
    this.rootGroup.name = 'M3_WayfarerMovementTestCourse';
  }

  public init(parent: THREE.Object3D, physicsWorld: PhysicsWorld | null): MovementTestSpawnInfo {
    const stoneMat = this.materialLibrary.createStylizedAnimeStoneMaterial(
      'm3:mat:course-stonework',
    );
    const rockMat = this.materialLibrary.createStylizedRockMaterial(
      'm3:mat:course-rocks',
    );
    const accentMat = this.materialLibrary.createResonanceCrystalMaterial(
      'm3:mat:course-aether-trim',
    );

    const baseFloorY = this.heightfield.sampleHeight(
      MovementTestCourse.SPAWN_X,
      MovementTestCourse.SPAWN_Z,
    );

    // 1. Flat Calibration Courtyard Pad (9m x 0.24m x 9m, top at baseFloorY + 0.12m)
    const padHalfY = 0.12;
    const padCenterY = baseFloorY;
    const spawnSurfaceY = padCenterY + padHalfY;
    this.addBox(
      MovementTestCourse.SPAWN_X,
      padCenterY,
      MovementTestCourse.SPAWN_Z,
      4.5,
      padHalfY,
      4.5,
      'stone',
      physicsWorld,
      undefined,
      false,
    );

    // Subtle Aether corner beacons around the flat pad
    for (const [cx, cz] of [
      [-4.2, -4.2],
      [4.2, -4.2],
      [-4.2, 4.2],
      [4.2, 4.2],
    ] as const) {
      this.addBox(
        MovementTestCourse.SPAWN_X + cx,
        spawnSurfaceY + 0.18,
        MovementTestCourse.SPAWN_Z + cz,
        0.16,
        0.18,
        0.16,
        'accent',
        physicsWorld,
        undefined,
        false,
      );
    }

    // 2. Graded Slope Ramps Row (South side: z = -2.6m .. -8.5m, ascending +X)
    const slopeAnglesDeg = [16, 30, 42, 58] as const;
    for (let i = 0; i < slopeAnglesDeg.length; i += 1) {
      const deg = slopeAnglesDeg[i]!;
      const rad = (deg * Math.PI) / 180;
      const rampLength = 4.6;
      const rampHalfLen = rampLength * 0.5;
      const rampThick = 0.36;
      const zCenter = -2.6 - i * 1.95;
      const xStart = 24.0;

      const cx = xStart + Math.cos(rad) * rampHalfLen;
      const cy = baseFloorY + Math.sin(rad) * rampHalfLen - 0.12;

      this.addBox(
        cx,
        cy,
        zCenter,
        rampHalfLen,
        rampThick * 0.5,
        0.82,
        deg > 46 ? 'rock' : 'stone',
        physicsWorld,
        { rz: rad },
        true,
      );

      // Flat upper landing deck behind walkable slopes
      if (deg <= 46) {
        const topY = cy + Math.sin(rad) * rampHalfLen;
        const deckX = cx + Math.cos(rad) * rampHalfLen + 1.05;
        this.addBox(
          deckX,
          topY - 0.18,
          zCenter,
          1.15,
          0.18,
          0.82,
          'stone',
          physicsWorld,
          undefined,
          true,
        );
      }
    }

    // 3. Autostep Stone Staircase (3 risers of +0.26m each -> +0.78m deck)
    const stairBaseX = 25.5;
    const stairZ = 2.6;
    for (let s = 0; s < 3; s += 1) {
      const stepTop = baseFloorY + (s + 1) * 0.26;
      const stepHalfH = ((s + 1) * 0.26 + 0.2) * 0.5;
      this.addBox(
        stairBaseX + s * 0.95,
        stepTop - stepHalfH,
        stairZ,
        0.52,
        stepHalfH,
        1.25,
        'stone',
        physicsWorld,
        undefined,
        false,
      );
    }

    // 4. Ascending Elevated Jump Platforms (+0.85m -> +1.65m -> +2.45m)
    const platforms: readonly [number, number, number, number, number][] = [
      [29.2, 2.6, 0.85, 1.45, 1.45],
      [32.4, 5.8, 1.65, 1.45, 1.45],
      [30.8, 9.6, 2.45, 1.65, 1.65],
    ];

    for (let i = 0; i < platforms.length; i += 1) {
      const [px, pz, heightAboveFloor, hx, hz] = platforms[i]!;
      const groundAtP = this.heightfield.sampleHeight(px, pz);
      const topY = baseFloorY + heightAboveFloor;
      const totalH = Math.max(0.4, topY - (groundAtP - 0.3));
      const halfH = totalH * 0.5;

      this.addBox(
        px,
        topY - halfH,
        pz,
        hx,
        halfH,
        hz,
        'stone',
        physicsWorld,
        undefined,
        true,
      );
    }

    // 5. Camera & Movement Obstacle Slalom (Pillars, Occlusion Wall, Lintel Arch & Mounds)
    const archCenterX = 19.5;
    const archCenterZ = 14.2;
    const archFloorY = this.heightfield.sampleHeight(archCenterX, archCenterZ);

    this.addCylinder(archCenterX - 2.1, archFloorY + 1.6, archCenterZ, 1.7, 0.42, 'stone', physicsWorld);
    this.addCylinder(archCenterX + 2.1, archFloorY + 1.6, archCenterZ, 1.7, 0.42, 'stone', physicsWorld);
    this.addBox(
      archCenterX,
      archFloorY + 2.95,
      archCenterZ,
      2.65,
      0.38,
      0.55,
      'stone',
      physicsWorld,
      undefined,
      true,
    );

    const wallX = 24.5;
    const wallZ = 17.5;
    const wallGroundY = this.heightfield.sampleHeight(wallX, wallZ);
    this.addBox(
      wallX,
      wallGroundY + 1.45,
      wallZ,
      2.6,
      1.6,
      0.38,
      'stone',
      physicsWorld,
      { ry: 0.32 },
      true,
    );

    const moundsAndRocks: readonly [number, number, number, boolean][] = [
      [16.2, 10.6, 0.85, false],
      [22.6, 9.2, 1.15, true],
      [26.8, 13.4, 1.35, true],
    ];
    for (const [rx, rz, radius, occludesCam] of moundsAndRocks) {
      const gy = this.heightfield.sampleHeight(rx, rz);
      this.addBoulder(rx, gy - radius * 0.35, rz, radius, 'rock', physicsWorld, occludesCam);
    }

    // Merge static geometries per material into just 3 draw calls!
    const matMap: Record<MaterialBucket, THREE.Material> = {
      stone: stoneMat,
      rock: rockMat,
      accent: accentMat,
    };

    for (const bucket of ['stone', 'rock', 'accent'] as const) {
      const list = this.bucketParts[bucket];
      if (list.length === 0) continue;
      const merged = mergeGeometries(list, false);
      for (let i = 0; i < list.length; i += 1) {
        list[i]!.dispose();
      }
      list.length = 0;

      this.mergedGeometries.push(merged);
      const mesh = new THREE.Mesh(merged, matMap[bucket]);
      mesh.name = `MovementTestCourse_${bucket}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.rootGroup.add(mesh);
    }

    this.geoHandle = this.assetManager.registerImmediate(
      'm3:geo:movement-test-course-batched',
      'geometry',
      this.mergedGeometries,
      {
        bytes: 32768,
        dispose: (geos) => {
          for (let i = 0; i < geos.length; i += 1) {
            geos[i]!.dispose();
          }
        },
      },
    );

    parent.add(this.rootGroup);

    return {
      footX: MovementTestCourse.SPAWN_X,
      footY: spawnSurfaceY,
      footZ: MovementTestCourse.SPAWN_Z,
      initialYawRad: MovementTestCourse.SPAWN_YAW_RAD,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rootGroup.removeFromParent();
    this.rootGroup.clear();
    this.geoHandle?.release();
    this.geoHandle = null;
    this.mergedGeometries = [];
  }

  private pushPreparedPart(
    rawGeo: THREE.BufferGeometry,
    cx: number,
    cy: number,
    cz: number,
    euler: { readonly rx?: number; readonly ry?: number; readonly rz?: number } | undefined,
    bucket: MaterialBucket,
  ): void {
    const nonIndexed = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo;
    if (nonIndexed !== rawGeo) rawGeo.dispose();

    // Ensure every part has consistent position + normal + uv attributes for mergeGeometries
    if (!nonIndexed.getAttribute('uv')) {
      const count = nonIndexed.getAttribute('position').count;
      nonIndexed.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }

    const mat4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(euler?.rx ?? 0, euler?.ry ?? 0, euler?.rz ?? 0, 'XYZ'),
    );
    mat4.compose(new THREE.Vector3(cx, cy, cz), quat, new THREE.Vector3(1, 1, 1));
    nonIndexed.applyMatrix4(mat4);
    nonIndexed.computeVertexNormals();

    this.bucketParts[bucket].push(nonIndexed);
  }

  private addBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    bucket: MaterialBucket,
    physicsWorld: PhysicsWorld | null,
    euler?: { readonly rx?: number; readonly ry?: number; readonly rz?: number },
    occludesCamera: boolean = true,
  ): void {
    const geo = new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2);
    this.pushPreparedPart(geo, cx, cy, cz, euler, bucket);
    physicsWorld?.addStaticBox(cx, cy, cz, hx, hy, hz, euler, occludesCamera);
  }

  private addCylinder(
    cx: number,
    cy: number,
    cz: number,
    halfHeight: number,
    radius: number,
    bucket: MaterialBucket,
    physicsWorld: PhysicsWorld | null,
  ): void {
    const geo = new THREE.CylinderGeometry(radius * 0.92, radius, halfHeight * 2, 10);
    this.pushPreparedPart(geo, cx, cy, cz, undefined, bucket);
    physicsWorld?.addStaticCylinder(cx, cy, cz, halfHeight, radius, true);
  }

  private addBoulder(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    bucket: MaterialBucket,
    physicsWorld: PhysicsWorld | null,
    occludesCamera: boolean,
  ): void {
    const geo = new THREE.DodecahedronGeometry(radius, 1);
    this.pushPreparedPart(geo, cx, cy, cz, undefined, bucket);
    physicsWorld?.addStaticBall(cx, cy, cz, radius * 0.92, occludesCamera);
  }
}
