import { GrassInstanceBuffer } from "./GrassInstanceBuffer";
import {
  attribute,
  cameraPosition,
  clamp,
  color,
  cos,
  float,
  instanceColor,
  length,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AssetHandle, AssetManager } from "../assets/AssetManager";
import type { GraphicsPresetConfig } from "../config/EngineConfig";

export interface VegetationPlacementSampler {
  sampleHeight(x: number, z: number): number;
  sampleSlope(x: number, z: number): number;
  isExcludedFromGrass(x: number, z: number, height: number): boolean;
  isExcludedFromTrees(x: number, z: number, height: number): boolean;
}

export interface VegetationStats {
  readonly activeGrassInstances: number;
  readonly activeTreeInstances: number;
  readonly submittedGrassInstances?: number;
  readonly grassSourceBytes?: number;
}

/**
 * M2 Reusable Vegetation Foundation (§8).
 *
 * Renders up to 16,500 wind-animated anime grass clumps in 1 InstancedMesh draw call
 * and up to 110 multi-lobe anime canopy trees in 2 InstancedMesh draw calls (trunks + crowns).
 * Supports distance-based grass blade tapering and O(1) quality preset scaling.
 */
export class VegetationSystem {
  private readonly rootGroup = new THREE.Group();
  private readonly handles: AssetHandle<unknown>[] = [];

  private grassBuffer: GrassInstanceBuffer | null = null;
  private requestedGrassCount = 0;
  private grassFocusX = 0;
  private grassFocusZ = 0;
  private hasGrassFocus = false;
  private grassMesh: THREE.InstancedMesh | null = null;
  private trunkMesh: THREE.InstancedMesh | null = null;
  private canopyMesh: THREE.InstancedMesh | null = null;

  private maxGrassAllocated = 0;
  private maxTreesAllocated = 0;

  private readonly uWindStrength = uniform(1.0);
  private readonly uGrassMaxDistance = uniform(98.0);
  private disposed = false;

  public constructor(private readonly assetManager: AssetManager) {
    this.rootGroup.name = "M2_InstancedVegetation";
  }

  public init(
    parent: THREE.Object3D,
    sampler: VegetationPlacementSampler,
    initialPreset: GraphicsPresetConfig,
    maxGrassCapacity: number = 16500,
    maxTreeCapacity: number = 110,
    scatterRadiusM: number = 98,
    onTreePlaced?: (x: number, y: number, z: number, scale: number) => void,
  ): void {
    this.uGrassMaxDistance.value = initialPreset.grassDrawDistanceM;
    this.uWindStrength.value = initialPreset.windAnimationEnabled ? 1.0 : 0.0;

    this.buildInstancedGrass(
      sampler,
      maxGrassCapacity,
      initialPreset.grassInstanceCount,
      scatterRadiusM,
    );
    if (maxTreeCapacity > 0) this.buildInstancedTrees(
      sampler,
      maxTreeCapacity,
      initialPreset.treeInstanceCount,
      scatterRadiusM * 2.0,
      onTreePlaced,
    );

    parent.add(this.rootGroup);
  }

  public setWeatherWind(strength: number): void {
    this.uWindStrength.value = strength;
  }

  public applyGraphicsPreset(preset: GraphicsPresetConfig): void {
    this.uGrassMaxDistance.value = preset.grassDrawDistanceM;
    this.uWindStrength.value = preset.windAnimationEnabled ? 1.0 : 0.0;

    this.requestedGrassCount = Math.min(
      this.maxGrassAllocated,
      preset.grassInstanceCount,
    );
    if (this.grassBuffer && this.hasGrassFocus)
      this.grassBuffer.update(
        this.grassFocusX,
        this.grassFocusZ,
        preset.grassDrawDistanceM,
        this.requestedGrassCount,
      );
    else if (this.grassMesh) this.grassMesh.count = this.requestedGrassCount;
    if (this.trunkMesh) {
      this.trunkMesh.count = Math.min(
        this.maxTreesAllocated,
        preset.treeInstanceCount,
      );
    }
    if (this.canopyMesh) {
      this.canopyMesh.count = Math.min(
        this.maxTreesAllocated,
        preset.treeInstanceCount,
      );
    }
  }

  public updateFocus(x: number, z: number): void {
    this.hasGrassFocus = true;
    this.grassFocusX = x;
    this.grassFocusZ = z;
    this.grassBuffer?.update(
      x,
      z,
      this.uGrassMaxDistance.value,
      this.requestedGrassCount,
    );
  }

  public getStats(): VegetationStats {
    return {
      activeGrassInstances: this.requestedGrassCount,
      submittedGrassInstances: this.grassMesh?.count ?? 0,
      grassSourceBytes: this.grassBuffer?.sourceBytes ?? 0,
      activeTreeInstances: this.canopyMesh ? this.canopyMesh.count : 0,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.grassMesh?.dispose();
    this.trunkMesh?.dispose();
    this.canopyMesh?.dispose();
    this.grassMesh = null;
    this.grassBuffer = null;
    this.trunkMesh = null;
    this.canopyMesh = null;

    this.rootGroup.removeFromParent();
    this.rootGroup.clear();

    for (let i = this.handles.length - 1; i >= 0; i -= 1) {
      this.handles[i]!.release();
    }
    this.handles.length = 0;
  }

  private buildInstancedGrass(
    sampler: VegetationPlacementSampler,
    capacity: number,
    initialActiveCount: number,
    scatterRadiusM: number,
  ): void {
    const tuftGeo = this.createGrassTuftGeometry();
    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:geo:grass-tuft",
        "geometry",
        tuftGeo,
        {
          bytes: 4096 + capacity * 3 * Float32Array.BYTES_PER_ELEMENT,
          dispose: (g) => g.dispose(),
        },
      ),
    );

    const bladeHeightFactor = clamp(uv().y, 0.0, 1.0);
    const bendWeight = bladeHeightFactor.mul(bladeHeightFactor);

    // Distance-based LOD scale-down so distant grass melts smoothly into meadow shader
    const horizDelta = vec2(
      positionWorld.x.sub(cameraPosition.x),
      positionWorld.z.sub(cameraPosition.z),
    );
    const camDist = length(horizDelta);
    const distFade = float(1).sub(
      smoothstep(
        this.uGrassMaxDistance.mul(0.68),
        this.uGrassMaxDistance,
        camDist,
      ),
    );

    // Cohesive traveling wind waves across the valley
    const gustPhase = time
      .mul(2.15)
      .add(positionWorld.x.mul(0.13))
      .add(positionWorld.z.mul(0.095));
    const swayX = sin(gustPhase)
      .mul(0.22)
      .add(cos(gustPhase.mul(1.7)).mul(0.07));
    const swayZ = cos(gustPhase.mul(0.85)).mul(0.14);

    // Three r187 applies instanceMatrix before positionNode: positionLocal
    // already contains the terrain translation. Fade around the instance root,
    // never the world origin (which lifted/dragged whole clumps off the ground).
    const root = attribute("grassRoot", "vec3");
    const scaledLocal = root.add(positionLocal.sub(root).mul(distFade));
    const windOffset = vec3(
      swayX.mul(bendWeight).mul(this.uWindStrength).mul(distFade),
      float(0.0),
      swayZ.mul(bendWeight).mul(this.uWindStrength).mul(distFade),
    );

    const rootGreen = color(0x286b3a);
    const tipSunGreen = color(0x9ee35d);
    const gradient = mix(
      rootGreen,
      tipSunGreen,
      smoothstep(float(0.08), float(0.95), bladeHeightFactor),
    );
    const windHighlight = smoothstep(float(0.12), float(0.28), swayX)
      .mul(0.12)
      .mul(bladeHeightFactor);

    const grassMat = new THREE.MeshStandardNodeMaterial({
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.0,
    });
    grassMat.positionNode = scaledLocal.add(windOffset);
    // Upward normal aligns blade lighting seamlessly with the underlying terrain surface!
    grassMat.normalNode = normalize(vec3(float(0.0), float(1.0), float(0.0)));
    grassMat.colorNode = gradient
      .mul(instanceColor)
      .add(color(0xd9f99d).mul(windHighlight));

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:mat:instanced-grass",
        "material",
        grassMat,
        {
          bytes: 3072,
          dispose: (m) => m.dispose(),
        },
      ),
    );

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const validTransforms: THREE.Matrix4[] = [];
    const validColors: THREE.Color[] = [];

    let seed = 133742;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    const maxAttempts = capacity * 4;
    for (
      let attempt = 0;
      attempt < maxAttempts && validTransforms.length < capacity;
      attempt += 1
    ) {
      // Concentrate higher density near valley center while covering out to +-scatterRadiusM
      const angle = rand() * Math.PI * 2;
      const radius = Math.pow(rand(), 0.72) * scatterRadiusM;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      const h = sampler.sampleHeight(x, z);
      const slope = sampler.sampleSlope(x, z);
      if (slope > 0.42 || sampler.isExcludedFromGrass(x, z, h)) {
        continue;
      }

      const scaleXZ = 0.75 + rand() * 0.6;
      const scaleY = 0.68 + rand() * 0.78;
      dummy.position.set(x, h - 0.03, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.14,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.14,
      );
      dummy.scale.set(scaleXZ, scaleY, scaleXZ);
      dummy.updateMatrix();
      validTransforms.push(dummy.matrix.clone());

      // Subtle warm-emerald to clover-lime anime palette variation
      tint.setHSL(
        0.26 + (rand() - 0.5) * 0.055,
        0.18 + rand() * 0.12,
        0.86 + rand() * 0.22,
      );
      validColors.push(tint.clone());
    }

    const roots = new Float32Array(validTransforms.length * 3);
    validTransforms.forEach((matrix, i) => {
      roots[i * 3] = matrix.elements[12]!;
      roots[i * 3 + 1] = matrix.elements[13]!;
      roots[i * 3 + 2] = matrix.elements[14]!;
    });
    tuftGeo.setAttribute(
      "grassRoot",
      new THREE.InstancedBufferAttribute(roots, 3),
    );
    this.maxGrassAllocated = validTransforms.length;
    const instanced = new THREE.InstancedMesh(
      tuftGeo,
      grassMat,
      this.maxGrassAllocated,
    );
    instanced.name = "InstancedMeadowGrass";
    instanced.castShadow = false;
    instanced.receiveShadow = true;
    instanced.frustumCulled = true;

    for (let i = 0; i < this.maxGrassAllocated; i += 1) {
      instanced.setMatrixAt(i, validTransforms[i]!);
      instanced.setColorAt(i, validColors[i]!);
    }
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) {
      instanced.instanceColor.needsUpdate = true;
    }
    instanced.computeBoundingSphere();
    instanced.count = Math.min(this.maxGrassAllocated, initialActiveCount);

    this.requestedGrassCount = instanced.count;
    this.grassBuffer = new GrassInstanceBuffer(instanced);
    this.grassMesh = instanced;
    this.rootGroup.add(instanced);
  }

  private buildInstancedTrees(
    sampler: VegetationPlacementSampler,
    capacity: number,
    initialActiveCount: number,
    treeSpanM: number,
    onTreePlaced?: (x: number, y: number, z: number, scale: number) => void,
  ): void {
    const trunkGeo = this.createTreeTrunkGeometry();
    const canopyGeo = this.createStylizedCanopyGeometry();

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:geo:tree-trunk",
        "geometry",
        trunkGeo,
        {
          bytes: 8192,
          dispose: (g) => g.dispose(),
        },
      ),
      this.assetManager.registerImmediate(
        "m2:geo:tree-canopy",
        "geometry",
        canopyGeo,
        {
          bytes: 24576,
          dispose: (g) => g.dispose(),
        },
      ),
    );

    const trunkMat = new THREE.MeshStandardNodeMaterial({
      color: 0x6b4f3b,
      roughness: 0.9,
      metalness: 0.02,
    });

    // Fluffy anime canopy TSL shader: gentle breeze sway + sunlit top / cool teal underside
    const breeze = sin(
      time
        .mul(1.45)
        .add(positionWorld.x.mul(0.22))
        .add(positionWorld.z.mul(0.19)),
    )
      .mul(0.085)
      .mul(this.uWindStrength);
    const canopyHeightFactor = smoothstep(
      float(2.4),
      float(6.4),
      positionLocal.y,
    );
    const shadowFoliage = color(0x23684b);
    const litFoliage = color(0x6fd45b);

    const canopyMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.82,
      metalness: 0.0,
    });
    canopyMat.positionNode = positionLocal.add(
      vec3(
        breeze.mul(canopyHeightFactor),
        float(0.0),
        breeze.mul(0.65).mul(canopyHeightFactor),
      ),
    );
    canopyMat.colorNode = mix(
      shadowFoliage,
      litFoliage,
      canopyHeightFactor,
    ).mul(instanceColor);

    this.handles.push(
      this.assetManager.registerImmediate(
        "m2:mat:tree-trunk",
        "material",
        trunkMat,
        {
          bytes: 1024,
          dispose: (m) => m.dispose(),
        },
      ),
      this.assetManager.registerImmediate(
        "m2:mat:tree-canopy",
        "material",
        canopyMat,
        {
          bytes: 2048,
          dispose: (m) => m.dispose(),
        },
      ),
    );

    const placedPositions: { x: number; z: number }[] = [];
    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    let seed = 908172;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    const maxAttempts = capacity * 18;
    for (
      let attempt = 0;
      attempt < maxAttempts && matrices.length < capacity;
      attempt += 1
    ) {
      const x = (rand() - 0.5) * treeSpanM;
      const z = (rand() - 0.5) * treeSpanM;
      const h = sampler.sampleHeight(x, z);
      const slope = sampler.sampleSlope(x, z);

      if (slope > 0.34 || sampler.isExcludedFromTrees(x, z, h)) {
        continue;
      }

      // Minimum spacing check so canopies compose into natural groves
      let tooClose = false;
      for (let i = 0; i < placedPositions.length; i += 1) {
        const p = placedPositions[i]!;
        const dx = p.x - x;
        const dz = p.z - z;
        if (dx * dx + dz * dz < 42.0) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      placedPositions.push({ x, z });

      const uniformScale = 0.82 + rand() * 0.62;
      dummy.position.set(x, h - 0.12, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.08,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.08,
      );
      dummy.scale.set(
        uniformScale,
        uniformScale * (0.92 + rand() * 0.22),
        uniformScale,
      );
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
      onTreePlaced?.(x, h, z, uniformScale);

      // Occasional warm golden-Blossom / spring-jade accent tree among lush emerald groves
      const roll = rand();
      if (roll > 0.88) {
        tint.setHex(0xdcf26f); // sunlit spring-gold accent
      } else if (roll > 0.55) {
        tint.setHex(0x9ef084); // fresh highland emerald
      } else {
        tint.setHex(0x88db8c); // deep verdant jade
      }
      colors.push(tint.clone());
    }

    this.maxTreesAllocated = matrices.length;
    const trunks = new THREE.InstancedMesh(
      trunkGeo,
      trunkMat,
      this.maxTreesAllocated,
    );
    const canopies = new THREE.InstancedMesh(
      canopyGeo,
      canopyMat,
      this.maxTreesAllocated,
    );

    trunks.name = "InstancedTreeTrunks";
    canopies.name = "InstancedTreeCanopies";
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    canopies.castShadow = true;
    canopies.receiveShadow = true;

    for (let i = 0; i < this.maxTreesAllocated; i += 1) {
      trunks.setMatrixAt(i, matrices[i]!);
      canopies.setMatrixAt(i, matrices[i]!);
      canopies.setColorAt(i, colors[i]!);
    }

    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) {
      canopies.instanceColor.needsUpdate = true;
    }
    trunks.computeBoundingSphere();
    canopies.computeBoundingSphere();

    const active = Math.min(this.maxTreesAllocated, initialActiveCount);
    trunks.count = active;
    canopies.count = active;

    this.trunkMesh = trunks;
    this.canopyMesh = canopies;
    this.rootGroup.add(trunks, canopies);
  }

  private createGrassTuftGeometry(): THREE.BufferGeometry {
    // 3 intersecting tapered anime grass blades (9 triangles total per tuft)
    const blades: THREE.BufferGeometry[] = [];
    const bladeAngles = [0, Math.PI / 3, (2 * Math.PI) / 3];

    for (let b = 0; b < bladeAngles.length; b += 1) {
      const angle = bladeAngles[b]!;
      const tilt = (b - 1) * 0.08;
      const h = 0.72 + (b % 2) * 0.14;
      const halfBase = 0.065;
      const halfMid = 0.042;

      const positions = new Float32Array([
        // Lower quad (2 triangles)
        -halfBase,
        0.0,
        0.0,
        halfBase,
        0.0,
        0.0,
        halfMid,
        h * 0.52,
        tilt * 0.4,

        -halfBase,
        0.0,
        0.0,
        halfMid,
        h * 0.52,
        tilt * 0.4,
        -halfMid,
        h * 0.52,
        tilt * 0.4,

        // Tapered tip triangle
        -halfMid,
        h * 0.52,
        tilt * 0.4,
        halfMid,
        h * 0.52,
        tilt * 0.4,
        0.0,
        h,
        tilt,
      ]);

      const normals = new Float32Array([
        0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
        0, 1, 0,
      ]);

      const uvs = new Float32Array([
        0, 0, 1, 0, 1, 0.52, 0, 0, 1, 0.52, 0, 0.52, 0, 0.52, 1, 0.52, 0.5, 1.0,
      ]);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geo.rotateY(angle);
      blades.push(geo);
    }

    const merged = mergeGeometries(blades, false);
    for (const g of blades) g.dispose();
    return merged;
  }

  private createTreeTrunkGeometry(): THREE.BufferGeometry {
    const mainTrunk = new THREE.CylinderGeometry(0.18, 0.38, 3.4, 7);
    mainTrunk.translate(0, 1.7, 0);

    const branchLeft = new THREE.CylinderGeometry(0.09, 0.16, 1.5, 6);
    branchLeft.rotateZ(0.58);
    branchLeft.translate(-0.48, 2.85, 0);

    const branchRight = new THREE.CylinderGeometry(0.08, 0.15, 1.35, 6);
    branchRight.rotateZ(-0.52);
    branchRight.rotateY(1.1);
    branchRight.translate(0.32, 3.0, 0.28);

    const merged = mergeGeometries([mainTrunk, branchLeft, branchRight], false);
    mainTrunk.dispose();
    branchLeft.dispose();
    branchRight.dispose();
    return merged;
  }

  private createStylizedCanopyGeometry(): THREE.BufferGeometry {
    // 4 overlapping foliage lobes with outward-sphericalized normals for painterly anime shading
    const lobeSpecs: readonly [number, number, number, number][] = [
      [0.0, 4.75, 0.0, 1.95],
      [-1.15, 3.85, 0.35, 1.45],
      [1.08, 3.95, -0.32, 1.48],
      [0.12, 3.7, 1.02, 1.35],
    ];

    const parts: THREE.BufferGeometry[] = [];
    for (const [ox, oy, oz, radius] of lobeSpecs) {
      const lobe = new THREE.IcosahedronGeometry(radius, 2);
      lobe.scale(1.12, 0.82, 1.12);
      lobe.translate(ox, oy, oz);
      parts.push(lobe);
    }

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();

    // Sphericalize normals relative to crown center (0, 4.1, 0) for soft Ghibli/anime canopy lighting!
    const pos = merged.getAttribute("position");
    const norm = merged.getAttribute("normal");
    const center = new THREE.Vector3(0, 4.1, 0);
    const v = new THREE.Vector3();

    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).sub(center).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }
    norm.needsUpdate = true;
    return merged;
  }
}
