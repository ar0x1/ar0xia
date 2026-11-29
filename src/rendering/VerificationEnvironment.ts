import * as THREE from 'three/webgpu';
import type { AssetHandle, AssetManager } from '../assets/AssetManager';
import type { GraphicsPresetConfig } from '../config/EngineConfig';
import { defineComponent } from '../core/ecs/ComponentStore';
import type { EntityId } from '../core/ecs/Entity';
import type { ISystem, SystemTickContext } from '../core/ecs/System';
import type { World } from '../core/ecs/World';

export interface InterpolatedTransformComponent {
  prevX: number;
  prevY: number;
  prevZ: number;
  currX: number;
  currY: number;
  currZ: number;
  prevRotY: number;
  currRotY: number;
  readonly object3d: THREE.Object3D;
}

export interface CalibrationMotionComponent {
  readonly mode: 'hover-spin' | 'orbit';
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly amplitude: number;
  readonly angularSpeedRad: number;
  readonly orbitRadius: number;
  phaseRad: number;
}

export const TransformComponent = defineComponent<InterpolatedTransformComponent>(
  'm1:interpolated-transform',
);
export const CalibrationMotion = defineComponent<CalibrationMotionComponent>(
  'm1:calibration-motion',
);

class CalibrationMotionFixedSystem implements ISystem {
  public readonly id = 'm1-calibration-motion-fixed';
  public readonly phase = 'fixedUpdate' as const;
  public readonly priority = 0;

  public execute(world: World, context: SystemTickContext): void {
    const dt = context.dtSec;
    world.each2(TransformComponent, CalibrationMotion, (_entity, transform, motion) => {
      transform.prevX = transform.currX;
      transform.prevY = transform.currY;
      transform.prevZ = transform.currZ;
      transform.prevRotY = transform.currRotY;

      motion.phaseRad += motion.angularSpeedRad * dt;

      if (motion.mode === 'hover-spin') {
        transform.currX = motion.baseX;
        transform.currY = motion.baseY + Math.sin(motion.phaseRad * 1.6) * motion.amplitude;
        transform.currZ = motion.baseZ;
        transform.currRotY = motion.phaseRad;
      } else {
        transform.currX = motion.baseX + Math.cos(motion.phaseRad) * motion.orbitRadius;
        transform.currY = motion.baseY + Math.sin(motion.phaseRad * 2.0) * motion.amplitude;
        transform.currZ = motion.baseZ + Math.sin(motion.phaseRad) * motion.orbitRadius;
        transform.currRotY = -motion.phaseRad + Math.PI * 0.5;
      }
    });
  }
}

class TransformInterpolationSystem implements ISystem {
  public readonly id = 'm1-transform-interpolation';
  public readonly phase = 'postUpdate' as const;
  public readonly priority = -10;

  public execute(world: World, context: SystemTickContext): void {
    const alpha = context.alpha;
    world.each(TransformComponent, (_entity, transform) => {
      const x = transform.prevX + (transform.currX - transform.prevX) * alpha;
      const y = transform.prevY + (transform.currY - transform.prevY) * alpha;
      const z = transform.prevZ + (transform.currZ - transform.prevZ) * alpha;
      const rotY = transform.prevRotY + (transform.currRotY - transform.prevRotY) * alpha;

      transform.object3d.position.set(x, y, z);
      transform.object3d.rotation.y = rotY;
    });
  }
}

/**
 * Disposable M1 Technical Verification Environment (Master Prompt 02 §5).
 *
 * Purpose: Verify sky/atmosphere, lighting, shadows, metric scale (64m chunk grid + 1.75m human scale),
 * fixed-step ECS simulation + render interpolation, and AssetManager GPU resource disposal.
 * This is strictly a self-contained runtime calibration fixture, NOT a permanent placeholder game world.
 */
export class VerificationEnvironment {
  private readonly rootGroup = new THREE.Group();
  private readonly referenceOverlayGroup = new THREE.Group();
  private readonly assetHandles: AssetHandle<unknown>[] = [];
  private readonly spawnedEntities: EntityId[] = [];

  private sunLight: THREE.DirectionalLight | null = null;
  private gridVisible = true;
  private disposed = false;

  public constructor(
    private readonly scene: THREE.Scene,
    private readonly world: World,
    private readonly assetManager: AssetManager,
  ) {
    this.rootGroup.name = 'M1_VerificationEnvironment';
    this.referenceOverlayGroup.name = 'M1_MetricReferenceOverlay';
  }

  public init(initialPreset: GraphicsPresetConfig, showReferenceGrid: boolean): void {
    this.gridVisible = showReferenceGrid;
    this.referenceOverlayGroup.visible = showReferenceGrid;

    // 1. Clean atmospheric background & distance fog
    this.scene.background = new THREE.Color(0x9bc2ea);
    this.scene.fog = new THREE.FogExp2(0xc4dcf4, initialPreset.fogDensity);
    this.buildSkyDome();

    // 2. Simple, clean stylized-friendly lighting setup (warm sun + cool sky/ground bounce)
    const hemiLight = new THREE.HemisphereLight(0xb5d8ff, 0x45584c, 0.9);
    hemiLight.position.set(0, 30, 0);
    this.rootGroup.add(hemiLight);

    const sun = new THREE.DirectionalLight(0xfff5e4, 2.35);
    sun.position.set(18, 28, 16);
    sun.castShadow = initialPreset.shadowsEnabled;
    sun.shadow.mapSize.set(initialPreset.shadowMapSize, initialPreset.shadowMapSize);
    sun.shadow.camera.near = 1.0;
    sun.shadow.camera.far = 80.0;
    const shadowExtent = 20;
    sun.shadow.camera.left = -shadowExtent;
    sun.shadow.camera.right = shadowExtent;
    sun.shadow.camera.top = shadowExtent;
    sun.shadow.camera.bottom = -shadowExtent;
    sun.shadow.bias = -0.0004;
    this.sunLight = sun;
    this.rootGroup.add(sun);

    // 3. Basic 64m × 64m ground surface (canonical 1-chunk AR0XIA metric footprint)
    this.buildGroundSurface();

    // 4. Visible coordinate triad, 64m grid, and 1.75m human-scale ruler
    this.buildCoordinateReference();
    this.rootGroup.add(this.referenceOverlayGroup);

    // 5. Basic calibration test objects + ECS fixed-step motion & interpolation systems
    this.world.registerSystem(new CalibrationMotionFixedSystem());
    this.world.registerSystem(new TransformInterpolationSystem());
    this.buildCalibrationObjects();

    this.scene.add(this.rootGroup);
  }

  public get isGridVisible(): boolean {
    return this.gridVisible;
  }

  public setGridVisible(visible: boolean): void {
    this.gridVisible = visible;
    this.referenceOverlayGroup.visible = visible;
  }

  public applyGraphicsPreset(preset: GraphicsPresetConfig): void {
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = preset.fogDensity;
    }
    if (this.sunLight) {
      this.sunLight.castShadow = preset.shadowsEnabled;
      if (
        this.sunLight.shadow.mapSize.x !== preset.shadowMapSize ||
        this.sunLight.shadow.mapSize.y !== preset.shadowMapSize
      ) {
        this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.spawnedEntities.length; i += 1) {
      this.world.destroyEntity(this.spawnedEntities[i]!);
    }
    this.spawnedEntities.length = 0;

    if (this.sunLight?.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.sunLight = null;

    this.scene.remove(this.rootGroup);
    this.rootGroup.clear();
    this.referenceOverlayGroup.clear();
    this.scene.fog = null;

    for (let i = this.assetHandles.length - 1; i >= 0; i -= 1) {
      this.assetHandles[i]!.release();
    }
    this.assetHandles.length = 0;
  }

  private buildSkyDome(): void {
    const skyGeo = this.trackGeometry(
      'm1:geo:skydome',
      new THREE.SphereGeometry(750, 32, 20),
    );

    const posAttr = skyGeo.getAttribute('position');
    const colors = new Float32Array(posAttr.count * 3);
    const nadirColor = new THREE.Color(0x9bbbd8);
    const horizonColor = new THREE.Color(0xdbeaf8);
    const midSkyColor = new THREE.Color(0x5b95dc);
    const zenithColor = new THREE.Color(0x1e3f78);
    const tempColor = new THREE.Color();

    for (let i = 0; i < posAttr.count; i += 1) {
      const y = posAttr.getY(i) / 750;
      if (y < 0) {
        tempColor.copy(horizonColor).lerp(nadirColor, Math.min(1, -y * 3));
      } else if (y < 0.28) {
        tempColor.copy(horizonColor).lerp(midSkyColor, y / 0.28);
      } else {
        tempColor.copy(midSkyColor).lerp(zenithColor, Math.min(1, (y - 0.28) / 0.72));
      }
      colors[i * 3] = tempColor.r;
      colors[i * 3 + 1] = tempColor.g;
      colors[i * 3 + 2] = tempColor.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const skyMat = this.trackMaterial(
      'm1:mat:skydome',
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );

    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.renderOrder = -100;
    skyMesh.frustumCulled = false;
    this.rootGroup.add(skyMesh);
  }

  private buildGroundSurface(): void {
    const texSize = 64;
    const pixels = new Uint8Array(texSize * texSize * 4);
    for (let z = 0; z < texSize; z += 1) {
      for (let x = 0; x < texSize; x += 1) {
        const isEven = (x + z) % 2 === 0;
        const isSectorBorder = x % 8 === 0 || z % 8 === 0;
        const idx = (z * texSize + x) * 4;
        if (isSectorBorder) {
          pixels[idx] = 86;
          pixels[idx + 1] = 104;
          pixels[idx + 2] = 118;
        } else if (isEven) {
          pixels[idx] = 104;
          pixels[idx + 1] = 124;
          pixels[idx + 2] = 136;
        } else {
          pixels[idx] = 96;
          pixels[idx + 1] = 115;
          pixels[idx + 2] = 128;
        }
        pixels[idx + 3] = 255;
      }
    }

    const checkerTex = new THREE.DataTexture(pixels, texSize, texSize, THREE.RGBAFormat);
    checkerTex.colorSpace = THREE.SRGBColorSpace;
    checkerTex.wrapS = THREE.RepeatWrapping;
    checkerTex.wrapT = THREE.RepeatWrapping;
    checkerTex.magFilter = THREE.NearestFilter;
    checkerTex.minFilter = THREE.LinearMipmapLinearFilter;
    checkerTex.generateMipmaps = true;
    checkerTex.needsUpdate = true;

    this.assetHandles.push(
      this.assetManager.registerImmediate('m1:tex:ground-checker', 'texture', checkerTex, {
        bytes: pixels.byteLength,
        dispose: (tex) => tex.dispose(),
      }),
    );

    const groundGeo = this.trackGeometry(
      'm1:geo:ground-chunk-64m',
      new THREE.PlaneGeometry(64, 64, 1, 1),
    );
    groundGeo.rotateX(-Math.PI * 0.5);

    const groundMat = this.trackMaterial(
      'm1:mat:ground-surface',
      new THREE.MeshStandardMaterial({
        map: checkerTex,
        roughness: 0.88,
        metalness: 0.04,
      }),
    );

    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.receiveShadow = true;
    groundMesh.name = 'GroundSurface_64x64m';
    this.rootGroup.add(groundMesh);
  }

  private buildCoordinateReference(): void {
    const minorGrid = new THREE.GridHelper(64, 64, 0x3b82f6, 0x334155);
    minorGrid.position.y = 0.012;
    (minorGrid.material as THREE.Material).transparent = true;
    (minorGrid.material as THREE.Material).opacity = 0.42;

    const majorGrid = new THREE.GridHelper(64, 8, 0x93c5fd, 0x60a5fa);
    majorGrid.position.y = 0.018;
    (majorGrid.material as THREE.Material).transparent = true;
    (majorGrid.material as THREE.Material).opacity = 0.65;

    this.assetHandles.push(
      this.assetManager.registerImmediate('m1:geo:grid-helpers', 'geometry', [minorGrid, majorGrid], {
        bytes: 16384,
        dispose: (grids) => {
          for (const g of grids) {
            g.geometry.dispose();
            if (Array.isArray(g.material)) {
              for (const m of g.material) m.dispose();
            } else {
              g.material.dispose();
            }
          }
        },
      }),
    );
    this.referenceOverlayGroup.add(minorGrid, majorGrid);

    // Color-coded XYZ origin axes (+X East Red, +Y Up Green, +Z South Blue, 4m each)
    const axisLength = 4.0;
    const axisRadius = 0.035;
    const axisGeo = this.trackGeometry(
      'm1:geo:axis-rod',
      new THREE.CylinderGeometry(axisRadius, axisRadius, axisLength, 10),
    );

    const matX = this.trackMaterial(
      'm1:mat:axis-x',
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    const matY = this.trackMaterial(
      'm1:mat:axis-y',
      new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    );
    const matZ = this.trackMaterial(
      'm1:mat:axis-z',
      new THREE.MeshBasicMaterial({ color: 0x3b82f6 }),
    );

    const rodX = new THREE.Mesh(axisGeo, matX);
    rodX.rotation.z = -Math.PI * 0.5;
    rodX.position.set(axisLength * 0.5, 0.05, 0);

    const rodY = new THREE.Mesh(axisGeo, matY);
    rodY.position.set(0, axisLength * 0.5, 0);

    const rodZ = new THREE.Mesh(axisGeo, matZ);
    rodZ.rotation.x = Math.PI * 0.5;
    rodZ.position.set(0, 0.05, axisLength * 0.5);

    this.referenceOverlayGroup.add(rodX, rodY, rodZ);

    // 1.75m human-height metric reference post at (+3.5m, 0, +2.5m) for M3 scale calibration
    const scalePostGeo = this.trackGeometry(
      'm1:geo:human-scale-post',
      new THREE.CylinderGeometry(0.18, 0.22, 1.75, 16),
    );
    const scalePostMat = this.trackMaterial(
      'm1:mat:human-scale-post',
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.55,
        metalness: 0.1,
      }),
    );
    const scalePost = new THREE.Mesh(scalePostGeo, scalePostMat);
    scalePost.position.set(3.5, 1.75 * 0.5, 2.5);
    scalePost.castShadow = true;
    scalePost.receiveShadow = true;
    this.referenceOverlayGroup.add(scalePost);
  }

  private buildCalibrationObjects(): void {
    // 1. Stepped stone pedestal at origin
    const plinthLowerGeo = this.trackGeometry(
      'm1:geo:plinth-lower',
      new THREE.CylinderGeometry(1.85, 2.1, 0.45, 8),
    );
    const plinthUpperGeo = this.trackGeometry(
      'm1:geo:plinth-upper',
      new THREE.CylinderGeometry(1.25, 1.45, 0.5, 8),
    );
    const stoneMat = this.trackMaterial(
      'm1:mat:calibration-stone',
      new THREE.MeshStandardMaterial({
        color: 0xd6dce5,
        roughness: 0.78,
        metalness: 0.08,
      }),
    );

    const plinthLower = new THREE.Mesh(plinthLowerGeo, stoneMat);
    plinthLower.position.set(0, 0.225, 0);
    plinthLower.castShadow = true;
    plinthLower.receiveShadow = true;

    const plinthUpper = new THREE.Mesh(plinthUpperGeo, stoneMat);
    plinthUpper.position.set(0, 0.7, 0);
    plinthUpper.castShadow = true;
    plinthUpper.receiveShadow = true;
    this.rootGroup.add(plinthLower, plinthUpper);

    // 2. Central hovering & rotating faceted crystal driven by ECS FixedUpdate + Render Interpolation
    const crystalGeo = this.trackGeometry(
      'm1:geo:aether-crystal',
      new THREE.OctahedronGeometry(0.95, 0),
    );
    crystalGeo.scale(0.78, 1.35, 0.78);
    const crystalMat = this.trackMaterial(
      'm1:mat:aether-crystal',
      new THREE.MeshStandardMaterial({
        color: 0x60a5fa,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.35,
        roughness: 0.22,
        metalness: 0.35,
        flatShading: true,
      }),
    );
    const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);
    crystalMesh.position.set(0, 2.55, 0);
    crystalMesh.castShadow = true;
    this.rootGroup.add(crystalMesh);

    const crystalEntity = this.world.createEntity();
    this.spawnedEntities.push(crystalEntity);
    this.world.addComponent(crystalEntity, TransformComponent, {
      prevX: 0,
      prevY: 2.55,
      prevZ: 0,
      currX: 0,
      currY: 2.55,
      currZ: 0,
      prevRotY: 0,
      currRotY: 0,
      object3d: crystalMesh,
    });
    this.world.addComponent(crystalEntity, CalibrationMotion, {
      mode: 'hover-spin',
      baseX: 0,
      baseY: 2.55,
      baseZ: 0,
      amplitude: 0.24,
      angularSpeedRad: 0.95,
      orbitRadius: 0,
      phaseRad: 0,
    });

    // 3. Two material-response calibration spheres (smooth metallic vs matte anime clay)
    const sphereGeo = this.trackGeometry(
      'm1:geo:calibration-sphere',
      new THREE.SphereGeometry(0.75, 32, 24),
    );
    const glossyMat = this.trackMaterial(
      'm1:mat:calibration-glossy',
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.16,
        metalness: 0.82,
      }),
    );
    const matteMat = this.trackMaterial(
      'm1:mat:calibration-matte',
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        roughness: 0.82,
        metalness: 0.05,
      }),
    );

    const glossySphere = new THREE.Mesh(sphereGeo, glossyMat);
    glossySphere.position.set(-4.2, 0.75, -2.2);
    glossySphere.castShadow = true;
    glossySphere.receiveShadow = true;

    const matteSphere = new THREE.Mesh(sphereGeo, matteMat);
    matteSphere.position.set(-2.0, 0.75, -3.6);
    matteSphere.castShadow = true;
    matteSphere.receiveShadow = true;
    this.rootGroup.add(glossySphere, matteSphere);

    // 4. Orbiting kinetic beacon cube proving continuous fixed-step trajectory interpolation
    const beaconGeo = this.trackGeometry(
      'm1:geo:kinetic-beacon',
      new THREE.BoxGeometry(0.65, 0.65, 0.65),
    );
    const beaconMat = this.trackMaterial(
      'm1:mat:kinetic-beacon',
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.25,
        roughness: 0.35,
        metalness: 0.45,
      }),
    );
    const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
    beaconMesh.position.set(5.5, 1.35, 0);
    beaconMesh.castShadow = true;
    this.rootGroup.add(beaconMesh);

    const beaconEntity = this.world.createEntity();
    this.spawnedEntities.push(beaconEntity);
    this.world.addComponent(beaconEntity, TransformComponent, {
      prevX: 5.5,
      prevY: 1.35,
      prevZ: 0,
      currX: 5.5,
      currY: 1.35,
      currZ: 0,
      prevRotY: 0,
      currRotY: 0,
      object3d: beaconMesh,
    });
    this.world.addComponent(beaconEntity, CalibrationMotion, {
      mode: 'orbit',
      baseX: 0,
      baseY: 1.35,
      baseZ: 0,
      amplitude: 0.18,
      angularSpeedRad: 0.65,
      orbitRadius: 5.5,
      phaseRad: 0,
    });
  }

  private trackGeometry<T extends THREE.BufferGeometry>(id: string, geometry: T): T {
    let bytes = 0;
    for (const attr of Object.values(geometry.attributes)) {
      if (attr instanceof THREE.BufferAttribute) {
        bytes += attr.array.byteLength;
      }
    }
    if (geometry.index) {
      bytes += geometry.index.array.byteLength;
    }

    this.assetHandles.push(
      this.assetManager.registerImmediate(id, 'geometry', geometry, {
        bytes,
        dispose: (geo) => geo.dispose(),
      }),
    );
    return geometry;
  }

  private trackMaterial<T extends THREE.Material>(id: string, material: T): T {
    this.assetHandles.push(
      this.assetManager.registerImmediate(id, 'material', material, {
        bytes: 1024,
        dispose: (mat) => mat.dispose(),
      }),
    );
    return material;
  }
}
