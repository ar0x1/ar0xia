import {
  attribute,
  cameraPosition,
  color,
  float,
  instanceColor,
  length,
  mix,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  time,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AssetHandle, AssetManager } from '../assets/AssetManager';
import type { GraphicsPresetConfig } from '../config/EngineConfig';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { TerrainHeightfield } from '../rendering/environment/TerrainHeightfield';

export interface RegionFloraStats {
  readonly pineTrees: number;
  readonly blossomTrees: number;
  readonly bushes: number;
  readonly wildflowers: number;
  readonly ferns: number;
  readonly fallenLogs: number;
}

/**
 * M4 Art-Directed Multi-Species Regional Flora & Forest Detail System (§3B & §6).
 *
 * Complements M2's broadleaf canopy trees & meadow grass with:
 * - Whisperwood Tall Conifer Pines (dense forest & highland crags)
 * - Aurelia Spirit-Blossom Trees (sakura-rose & golden-amber hero groves)
 * - Wind-animated Wildflower clusters (grasslands, village & spirit glades)
 * - Trailside Bushes / Shrubs & shady Forest Ground Ferns
 * - Mossy Fallen Woodland Logs with walkable/jumpable Rapier colliders
 *
 * Every layer uses GPU `InstancedMesh` (8 total draw calls for thousands of plants!)
 * with O(1) quality preset scaling and deterministic `AssetManager` disposal.
 */
export class RegionFloraSystem {
  private readonly rootGroup = new THREE.Group();
  private readonly handles: AssetHandle<unknown>[] = [];

  private pineTrunks: THREE.InstancedMesh | null = null;
  private pineCrowns: THREE.InstancedMesh | null = null;
  private blossomTrunks: THREE.InstancedMesh | null = null;
  private blossomCrowns: THREE.InstancedMesh | null = null;
  private bushesMesh: THREE.InstancedMesh | null = null;
  private wildflowersMesh: THREE.InstancedMesh | null = null;
  private fernsMesh: THREE.InstancedMesh | null = null;
  private fallenLogsMesh: THREE.InstancedMesh | null = null;

  private maxPines = 0;
  private maxBlossoms = 0;
  private maxBushes = 0;
  private maxWildflowers = 0;
  private maxFerns = 0;
  private maxLogs = 0;

  private readonly uWindStrength = uniform(1.0);
  private readonly uFlowerMaxDist = uniform(110.0);
  private disposed = false;

  public constructor(private readonly assetManager: AssetManager) {
    this.rootGroup.name = 'M4_RegionMultiSpeciesFlora';
  }

  public init(
    parent: THREE.Object3D,
    heightfield: TerrainHeightfield,
    initialPreset: GraphicsPresetConfig,
    physicsWorld: PhysicsWorld | null,
  ): void {
    this.uWindStrength.value = initialPreset.windAnimationEnabled ? 1.0 : 0.0;
    this.uFlowerMaxDist.value = initialPreset.grassDrawDistanceM * 1.08;

    const placedTrees: { x: number; z: number }[] = [];

    this.buildSpiritBlossomGroves(heightfield, physicsWorld, placedTrees);
    this.buildWhisperwoodPines(heightfield, physicsWorld, placedTrees);
    this.buildFallenForestLogs(heightfield, physicsWorld);
    this.buildBushesAndFerns(heightfield);
    this.buildWildflowers(heightfield);

    this.applyGraphicsPreset(initialPreset);
    parent.add(this.rootGroup);
  }

  public applyGraphicsPreset(preset: GraphicsPresetConfig): void {
    this.uWindStrength.value = preset.windAnimationEnabled ? 1.0 : 0.0;
    this.uFlowerMaxDist.value = preset.grassDrawDistanceM * 1.08;

    const ratio =
      preset.id === 'low'
        ? 0.42
        : preset.id === 'medium'
          ? 0.68
          : preset.id === 'high'
            ? 0.88
            : 1.0;

    const pineCount = Math.round(this.maxPines * Math.max(0.55, ratio));
    const blossomCount = Math.round(this.maxBlossoms * Math.max(0.65, ratio));

    if (this.pineTrunks) this.pineTrunks.count = pineCount;
    if (this.pineCrowns) this.pineCrowns.count = pineCount;
    if (this.blossomTrunks) this.blossomTrunks.count = blossomCount;
    if (this.blossomCrowns) this.blossomCrowns.count = blossomCount;
    if (this.bushesMesh) this.bushesMesh.count = Math.round(this.maxBushes * ratio);
    if (this.wildflowersMesh) {
      this.wildflowersMesh.count = Math.round(this.maxWildflowers * ratio);
    }
    if (this.fernsMesh) this.fernsMesh.count = Math.round(this.maxFerns * ratio);
    if (this.fallenLogsMesh) this.fallenLogsMesh.count = this.maxLogs;
  }

  public getStats(): RegionFloraStats {
    return {
      pineTrees: this.pineCrowns?.count ?? 0,
      blossomTrees: this.blossomCrowns?.count ?? 0,
      bushes: this.bushesMesh?.count ?? 0,
      wildflowers: this.wildflowersMesh?.count ?? 0,
      ferns: this.fernsMesh?.count ?? 0,
      fallenLogs: this.fallenLogsMesh?.count ?? 0,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.pineTrunks?.dispose();
    this.pineCrowns?.dispose();
    this.blossomTrunks?.dispose();
    this.blossomCrowns?.dispose();
    this.bushesMesh?.dispose();
    this.wildflowersMesh?.dispose();
    this.fernsMesh?.dispose();
    this.fallenLogsMesh?.dispose();

    this.pineTrunks = null;
    this.pineCrowns = null;
    this.blossomTrunks = null;
    this.blossomCrowns = null;
    this.bushesMesh = null;
    this.wildflowersMesh = null;
    this.fernsMesh = null;
    this.fallenLogsMesh = null;

    this.rootGroup.removeFromParent();
    this.rootGroup.clear();

    for (let i = this.handles.length - 1; i >= 0; i -= 1) {
      this.handles[i]!.release();
    }
    this.handles.length = 0;
  }

  private buildWhisperwoodPines(
    hf: TerrainHeightfield,
    physicsWorld: PhysicsWorld | null,
    placedTrees: { x: number; z: number }[],
  ): void {
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.34, 4.6, 7);
    trunkGeo.translate(0, 2.3, 0);

    // 4-tiered conical anime evergreen pine needles
    const tiers: THREE.BufferGeometry[] = [];
    const specs: readonly [number, number, number][] = [
      [2.25, 2.8, 3.2],
      [1.85, 2.6, 4.9],
      [1.42, 2.4, 6.4],
      [0.95, 2.1, 7.8],
    ];
    for (const [rad, h, cy] of specs) {
      const cone = new THREE.ConeGeometry(rad, h, 7);
      cone.translate(0, cy, 0);
      tiers.push(cone);
    }
    const crownGeo = mergeGeometries(tiers, false);
    for (const t of tiers) t.dispose();

    const trunkMat = new THREE.MeshStandardNodeMaterial({
      color: 0x4e392c,
      roughness: 0.92,
      metalness: 0.02,
    });

    const sway = sin(
      time.mul(1.3).add(positionWorld.x.mul(0.18)).add(positionWorld.z.mul(0.15)),
    )
      .mul(0.09)
      .mul(this.uWindStrength);
    const heightWeight = smoothstep(float(2.2), float(8.5), positionLocal.y);
    const crownMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.84,
      metalness: 0.0,
      flatShading: true,
    });
    crownMat.positionNode = positionLocal.add(
      vec3(sway.mul(heightWeight), float(0.0), sway.mul(0.7).mul(heightWeight)),
    );
    crownMat.colorNode = mix(
      color(0x1b4d3e),
      color(0x3f8f63),
      heightWeight,
    ).mul(instanceColor);

    this.registerGeo('m4:geo:pine-trunk', trunkGeo, 4096);
    this.registerGeo('m4:geo:pine-crown', crownGeo, 12288);
    this.registerMat('m4:mat:pine-trunk', trunkMat);
    this.registerMat('m4:mat:pine-crown', crownMat);

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];

    let seed = 771239;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    const capacity = 138;
    for (let attempt = 0; attempt < 3200 && matrices.length < capacity; attempt += 1) {
      // Art-direct pines primarily into Whisperwood Forest, Crownpeak foothills, & northern rim
      let x: number;
      let z: number;
      const zoneRoll = rand();
      if (zoneRoll < 0.58) {
        // Dense Whisperwood Forest (-195..-35, +15..+175) with natural density variation
        x = -190 + rand() * 155;
        z = 16 + rand() * 158;
      } else if (zoneRoll < 0.84) {
        // Crownpeak foothills & northern waterfall ridge
        x = -185 + rand() * 255;
        z = -195 + rand() * 145;
      } else {
        // Outer basin alpine perimeter
        const ang = rand() * Math.PI * 2;
        const r = 175 + rand() * 72;
        x = Math.cos(ang) * r;
        z = Math.sin(ang) * r;
      }

      const h = hf.sampleHeight(x, z);
      const slope = hf.sampleSlope(x, z);
      if (slope > 0.38 || hf.isExcludedFromTrees(x, z, h)) continue;

      let tooClose = false;
      for (let i = 0; i < placedTrees.length; i += 1) {
        const p = placedTrees[i]!;
        if ((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < 30.0) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      placedTrees.push({ x, z });

      const scale = 0.85 + rand() * 0.65;
      dummy.position.set(x, h - 0.14, z);
      dummy.rotation.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
      dummy.scale.set(scale, scale * (0.94 + rand() * 0.24), scale);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      tint.setHSL(0.42 + (rand() - 0.5) * 0.05, 0.22 + rand() * 0.12, 0.82 + rand() * 0.2);
      colors.push(tint.clone());

      // Player-only trunk collider (occludesCamera = false prevents camera snapping in dense woods!)
      physicsWorld?.addStaticCylinder(x, h + 1.8 * scale, z, 2.0 * scale, 0.3 * scale, false);
    }

    this.maxPines = matrices.length;
    this.pineTrunks = this.createInstanced('InstancedPineTrunks', trunkGeo, trunkMat, matrices, null, true);
    this.pineCrowns = this.createInstanced('InstancedPineCrowns', crownGeo, crownMat, matrices, colors, true);
    this.rootGroup.add(this.pineTrunks, this.pineCrowns);
  }

  private buildSpiritBlossomGroves(
    hf: TerrainHeightfield,
    physicsWorld: PhysicsWorld | null,
    placedTrees: { x: number; z: number }[],
  ): void {
    // Graceful curved pale-bark trunk + wide umbrella blossom lobes
    const trunkBase = new THREE.CylinderGeometry(0.16, 0.36, 3.3, 7);
    trunkBase.rotateZ(0.08);
    trunkBase.translate(0.12, 1.65, 0);
    const boughA = new THREE.CylinderGeometry(0.09, 0.15, 1.7, 6);
    boughA.rotateZ(0.68);
    boughA.translate(-0.55, 2.85, 0.1);
    const boughB = new THREE.CylinderGeometry(0.09, 0.15, 1.6, 6);
    boughB.rotateZ(-0.62);
    boughB.translate(0.72, 2.95, -0.15);
    const trunkGeo = mergeGeometries([trunkBase, boughA, boughB], false);
    trunkBase.dispose();
    boughA.dispose();
    boughB.dispose();

    const lobes: THREE.BufferGeometry[] = [];
    for (const [ox, oy, oz, r] of [
      [0.05, 4.35, 0.0, 2.15],
      [-1.35, 3.75, 0.35, 1.55],
      [1.42, 3.85, -0.28, 1.58],
      [0.15, 3.65, 1.25, 1.42],
      [-0.2, 3.65, -1.18, 1.38],
    ] as const) {
      const g = new THREE.IcosahedronGeometry(r, 2);
      g.scale(1.18, 0.72, 1.18);
      g.translate(ox, oy, oz);
      lobes.push(g);
    }
    const crownGeo = mergeGeometries(lobes, false);
    for (const l of lobes) l.dispose();

    // Sphericalize blossom crown normals for soft anime cel-like illumination
    const pos = crownGeo.getAttribute('position');
    const norm = crownGeo.getAttribute('normal');
    const center = new THREE.Vector3(0, 3.9, 0);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).sub(center).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }

    const trunkMat = new THREE.MeshStandardNodeMaterial({
      color: 0x8b776c,
      roughness: 0.86,
      metalness: 0.02,
    });

    const sway = sin(time.mul(1.6).add(positionWorld.x.mul(0.24)).add(positionWorld.z.mul(0.2)))
      .mul(0.095)
      .mul(this.uWindStrength);
    const topFactor = smoothstep(float(2.6), float(5.4), positionLocal.y);
    const crownMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.72,
      metalness: 0.0,
    });
    crownMat.positionNode = positionLocal.add(
      vec3(sway.mul(topFactor), float(0.0), sway.mul(0.75).mul(topFactor)),
    );
    crownMat.colorNode = mix(color(0xd88fa8), color(0xfff0f5), topFactor).mul(instanceColor);
    crownMat.emissiveNode = instanceColor.mul(topFactor.mul(0.09));

    this.registerGeo('m4:geo:blossom-trunk', trunkGeo, 6144);
    this.registerGeo('m4:geo:blossom-crown', crownGeo, 20480);
    this.registerMat('m4:mat:blossom-trunk', trunkMat);
    this.registerMat('m4:mat:blossom-crown', crownMat);

    // Handcrafted focal rings around Heartwood Glade, Windchime Hamlet, Astral Ruins & Riverbanks
    const anchors: readonly [number, number, number, number][] = [
      // Ring around Whisperwood Heartwood Glade (-132, +92)
      [-132, 92, 12.5, 10],
      // Ring around Windchime Hamlet (+76, +104)
      [76, 104, 27.5, 10],
      // Ring around Astral Waystone Citadel (-46, -28)
      [-46, -28, 18.5, 8],
      // Scenic Mirrorpool & Waterfall blossoms
      [18, -124, 14.0, 6],
      [-4, 58, 19.0, 8],
    ];

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];

    let seed = 334455;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    for (const [cx, cz, baseR, count] of anchors) {
      for (let i = 0; i < count; i += 1) {
        const ang = (i / count) * Math.PI * 2 + rand() * 0.35;
        const rad = baseR + rand() * 7.5;
        const x = cx + Math.cos(ang) * rad;
        const z = cz + Math.sin(ang) * rad;
        const h = hf.sampleHeight(x, z);
        if (hf.sampleSlope(x, z) > 0.34 || hf.isExcludedFromTrees(x, z, h)) continue;

        placedTrees.push({ x, z });
        const scale = 0.88 + rand() * 0.45;
        dummy.position.set(x, h - 0.1, z);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());

        // Alternate sakura-rose blossoms and golden-amber spirit leaves
        if (rand() > 0.42) {
          tint.setHex(0xffb7d5);
        } else {
          tint.setHex(0xffe082);
        }
        colors.push(tint.clone());

        physicsWorld?.addStaticCylinder(x, h + 1.5 * scale, z, 1.6 * scale, 0.3 * scale, false);
      }
    }

    this.maxBlossoms = matrices.length;
    this.blossomTrunks = this.createInstanced(
      'InstancedBlossomTrunks',
      trunkGeo,
      trunkMat,
      matrices,
      null,
      true,
    );
    this.blossomCrowns = this.createInstanced(
      'InstancedBlossomCrowns',
      crownGeo,
      crownMat,
      matrices,
      colors,
      true,
    );
    this.rootGroup.add(this.blossomTrunks, this.blossomCrowns);
  }

  private buildFallenForestLogs(
    hf: TerrainHeightfield,
    physicsWorld: PhysicsWorld | null,
  ): void {
    const logCyl = new THREE.CylinderGeometry(0.32, 0.38, 4.4, 8);
    logCyl.rotateZ(Math.PI * 0.5);
    logCyl.translate(0, 0.28, 0);

    const logMat = new THREE.MeshStandardNodeMaterial({
      color: 0x5c4736,
      roughness: 0.9,
      metalness: 0.02,
    });

    this.registerGeo('m4:geo:fallen-log', logCyl, 3072);
    this.registerMat('m4:mat:fallen-log', logMat);

    const dummy = new THREE.Object3D();
    const matrices: THREE.Matrix4[] = [];

    let seed = 818283;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    for (let i = 0; i < 240 && matrices.length < 24; i += 1) {
      const x = -175 + rand() * 130;
      const z = 25 + rand() * 130;
      const h = hf.sampleHeight(x, z);
      if (hf.sampleSlope(x, z) > 0.22 || hf.isExcludedFromTrees(x, z, h)) continue;

      const yaw = rand() * Math.PI;
      const scale = 0.85 + rand() * 0.45;
      dummy.position.set(x, h - 0.04, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      physicsWorld?.addStaticBox(
        x,
        h + 0.24 * scale,
        z,
        2.15 * scale,
        0.28 * scale,
        0.34 * scale,
        { ry: yaw },
        false,
      );
    }

    this.maxLogs = matrices.length;
    this.fallenLogsMesh = this.createInstanced(
      'InstancedFallenLogs',
      logCyl,
      logMat,
      matrices,
      null,
      true,
    );
    this.rootGroup.add(this.fallenLogsMesh);
  }

  private buildBushesAndFerns(hf: TerrainHeightfield): void {
    // 1. Rounded anime foliage shrubs
    const b1 = new THREE.IcosahedronGeometry(0.68, 1);
    b1.scale(1.2, 0.78, 1.15);
    b1.translate(0, 0.45, 0);
    const b2 = new THREE.IcosahedronGeometry(0.5, 1);
    b2.translate(0.45, 0.35, 0.22);
    const bushGeo = mergeGeometries([b1, b2], false);
    b1.dispose();
    b2.dispose();

    const bushMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.82,
      metalness: 0.0,
      flatShading: true,
    });
    bushMat.colorNode = mix(
      color(0x246342),
      color(0x6ad15c),
      smoothstep(float(0.1), float(0.95), positionLocal.y),
    ).mul(instanceColor);

    // 2. 5-frond star forest ground fern
    const fronds: THREE.BufferGeometry[] = [];
    for (let f = 0; f < 5; f += 1) {
      const ang = (f / 5) * Math.PI * 2;
      const frond = new THREE.PlaneGeometry(0.24, 0.85, 1, 2);
      frond.translate(0, 0.42, 0);
      frond.rotateX(0.92);
      frond.rotateY(ang);
      fronds.push(frond);
    }
    const fernGeo = mergeGeometries(fronds, false);
    for (const f of fronds) f.dispose();

    const fernSway = sin(time.mul(1.9).add(positionWorld.x.mul(0.3))).mul(0.05).mul(this.uWindStrength);
    const fernMat = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.0,
    });
    fernMat.positionNode = positionLocal.add(vec3(fernSway, float(0.0), fernSway));
    fernMat.colorNode = instanceColor.mul(color(0x47a859));

    this.registerGeo('m4:geo:shrub-bush', bushGeo, 4096);
    this.registerGeo('m4:geo:forest-fern', fernGeo, 3072);
    this.registerMat('m4:mat:shrub-bush', bushMat);
    this.registerMat('m4:mat:forest-fern', fernMat);

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const bushMats: THREE.Matrix4[] = [];
    const bushCols: THREE.Color[] = [];
    const fernMats: THREE.Matrix4[] = [];
    const fernCols: THREE.Color[] = [];

    let seed = 556677;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    for (let i = 0; i < 2200 && bushMats.length < 360; i += 1) {
      const x = (rand() - 0.5) * 470;
      const z = (rand() - 0.5) * 470;
      const h = hf.sampleHeight(x, z);
      if (hf.sampleSlope(x, z) > 0.36 || hf.isExcludedFromGrass(x, z, h)) continue;
      // Keep bushes slightly further from road centerlines so trails stay clean
      if (hf.samplePathInfo(x, z).distanceM < 3.4) continue;

      const s = 0.7 + rand() * 0.85;
      dummy.position.set(x, h - 0.06, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s, s * (0.85 + rand() * 0.3), s);
      dummy.updateMatrix();
      bushMats.push(dummy.matrix.clone());

      tint.setHSL(0.31 + (rand() - 0.5) * 0.06, 0.25, 0.85 + rand() * 0.22);
      bushCols.push(tint.clone());
    }

    for (let i = 0; i < 3400 && fernMats.length < 900; i += 1) {
      // Concentrate ferns in Whisperwood Forest & along riverbanks/waterfall
      const inForest = rand() < 0.72;
      const x = inForest ? -190 + rand() * 160 : (rand() - 0.5) * 320;
      const z = inForest ? 15 + rand() * 160 : (rand() - 0.5) * 320;
      const h = hf.sampleHeight(x, z);
      if (!inForest && hf.distanceToRiverEdge(x, z) > 9.0) continue;
      if (hf.sampleSlope(x, z) > 0.42 || hf.isExcludedFromGrass(x, z, h)) continue;

      const s = 0.75 + rand() * 0.7;
      dummy.position.set(x, h + 0.02, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      fernMats.push(dummy.matrix.clone());

      tint.setHSL(0.34 + (rand() - 0.5) * 0.05, 0.3, 0.78 + rand() * 0.25);
      fernCols.push(tint.clone());
    }

    this.maxBushes = bushMats.length;
    this.maxFerns = fernMats.length;
    this.bushesMesh = this.createInstanced('InstancedShrubs', bushGeo, bushMat, bushMats, bushCols, true);
    this.fernsMesh = this.createInstanced('InstancedForestFerns', fernGeo, fernMat, fernMats, fernCols, false);
    this.rootGroup.add(this.bushesMesh, this.fernsMesh);
  }

  private buildWildflowers(hf: TerrainHeightfield): void {
    // Each blossom has a visible stem rooted in the terrain, not floating heads.
    const parts: THREE.BufferGeometry[] = [];
    for (const [ox, oy, oz, r] of [
      [0.0, 0.46, 0.0, 0.11],
      [0.14, 0.38, 0.09, 0.09],
      [-0.12, 0.41, -0.08, 0.095],
    ] as const) {
      const head = new THREE.OctahedronGeometry(r, 0);
      head.scale(1.35, 0.55, 1.35);
      head.translate(ox, oy, oz);
      head.setAttribute(
        'flowerPetal',
        new THREE.BufferAttribute(
          new Float32Array(head.getAttribute('position').count).fill(1),
          1,
        ),
      );
      const stemSource = new THREE.CylinderGeometry(0.012, 0.016, oy, 3);
      const stem = stemSource.toNonIndexed();
      stemSource.dispose();
      stem.translate(ox, oy * 0.5, oz);
      stem.setAttribute(
        'flowerPetal',
        new THREE.BufferAttribute(
          new Float32Array(stem.getAttribute('position').count),
          1,
        ),
      );
      parts.push(stem, head);
    }
    const flowerGeo = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();

    const horizDelta = vec2(
      positionWorld.x.sub(cameraPosition.x),
      positionWorld.z.sub(cameraPosition.z),
    );
    const distFade = smoothstep(
      this.uFlowerMaxDist,
      this.uFlowerMaxDist.mul(0.68),
      length(horizDelta),
    );
    const sway = sin(
      time
        .mul(2.3)
        .add(positionWorld.x.mul(0.2))
        .add(positionWorld.z.mul(0.17)),
    )
      .mul(0.14)
      .mul(this.uWindStrength)
      .mul(smoothstep(float(0), float(0.55), attribute('position', 'vec3').y))
      .mul(distFade);

    const flowerMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.55,
      metalness: 0.0,
    });
    // Instancing is applied before positionNode in Three r187. Distance fade
    // must shrink the plant around its own root, not move it toward world zero.
    const root = attribute('flowerRoot', 'vec3');
    flowerMat.positionNode = root
      .add(positionLocal.sub(root).mul(distFade))
      .add(vec3(sway, float(0.0), sway.mul(0.7)));
    const petal = attribute('flowerPetal', 'float');
    flowerMat.colorNode = mix(color(0x397343), instanceColor, petal);
    flowerMat.emissiveNode = instanceColor.mul(petal).mul(0.18);

    this.registerMat('m4:mat:wildflower-cluster', flowerMat);

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const mats: THREE.Matrix4[] = [];
    const cols: THREE.Color[] = [];

    let seed = 991122;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    const meadowPalette = [
      0xffe066, 0x74c0fc, 0xffffff, 0xffa8a8, 0xd0bfff,
    ] as const;
    const spiritPalette = [0x66f2ff, 0xe599f7, 0xffe066] as const;

    for (let i = 0; i < 14000 && mats.length < 4000; i += 1) {
      const ang = rand() * Math.PI * 2;
      const rad = Math.pow(rand(), 0.72) * 235;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const h = hf.sampleHeight(x, z);
      if (hf.sampleSlope(x, z) > 0.34 || hf.isExcludedFromGrass(x, z, h))
        continue;

      const s = 0.8 + rand() * 0.65;
      dummy.position.set(x, h - 0.02, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mats.push(dummy.matrix.clone());

      const forestW = hf.sampleForestWeight(x, z);
      if (forestW > 0.45) {
        tint.setHex(spiritPalette[Math.floor(rand() * spiritPalette.length)]!);
      } else {
        tint.setHex(meadowPalette[Math.floor(rand() * meadowPalette.length)]!);
      }
      cols.push(tint.clone());
    }

    const roots = new Float32Array(mats.length * 3);
    mats.forEach((matrix, i) => {
      roots[i * 3] = matrix.elements[12]!;
      roots[i * 3 + 1] = matrix.elements[13]!;
      roots[i * 3 + 2] = matrix.elements[14]!;
    });
    flowerGeo.setAttribute(
      'flowerRoot',
      new THREE.InstancedBufferAttribute(roots, 3),
    );
    const geometryBytes =
      Object.values(flowerGeo.attributes).reduce(
        (bytes, a) => bytes + a.array.byteLength,
        0,
      ) + (flowerGeo.index?.array.byteLength ?? 0);
    this.registerGeo('m4:geo:wildflower-cluster', flowerGeo, geometryBytes);
    this.maxWildflowers = mats.length;
    this.wildflowersMesh = this.createInstanced(
      'InstancedWildflowers',
      flowerGeo,
      flowerMat,
      mats,
      cols,
      false,
    );
    this.rootGroup.add(this.wildflowersMesh);
  }

  private createInstanced(
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    matrices: readonly THREE.Matrix4[],
    colors: readonly THREE.Color[] | null,
    castShadow: boolean,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;

    for (let i = 0; i < matrices.length; i += 1) {
      mesh.setMatrixAt(i, matrices[i]!);
      if (colors) {
        mesh.setColorAt(i, colors[i]!);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingSphere();
    return mesh;
  }

  private registerGeo(id: string, geo: THREE.BufferGeometry, bytes: number): void {
    this.handles.push(
      this.assetManager.registerImmediate(id, 'geometry', geo, {
        bytes,
        dispose: (g) => g.dispose(),
      }),
    );
  }

  private registerMat(id: string, mat: THREE.Material): void {
    this.handles.push(
      this.assetManager.registerImmediate(id, 'material', mat, {
        bytes: 2048,
        dispose: (m) => m.dispose(),
      }),
    );
  }
}
