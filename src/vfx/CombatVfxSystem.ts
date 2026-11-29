import * as THREE from "three/webgpu";
import type { AssetHandle, AssetManager } from "../assets/AssetManager";
import type { ISystem, SystemTickContext } from "../core/ecs/System";
import type { World } from "../core/ecs/World";
import type { EngineEventMap } from "../core/EngineEvents";
import type { EventBus } from "../core/EventBus";

interface SparkParticle {
  active: boolean;
  ageSec: number;
  lifeSec: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  r: number;
  g: number;
  b: number;
}

/**
 * Lightweight Anime Combat Visual Feedback System (§7 Combat Feedback, M0 System #16).
 *
 * Uses strictly pre-allocated GPU pools (max 3 draw calls when active, 0 when idle,
 * zero per-frame heap allocations, and full `AssetManager` ref-counted disposal):
 * 1. Stylized crescent sword/glaive slash arc mesh synchronized to attack swings.
 * 2. 48-instance `InstancedMesh` diamond Aether spark pool for hit impacts, perfect
 *    dodge evasions, and construct defeat bursts.
 * 3. Ground ripple ring for directional dashes and heavy slams.
 */
export class CombatVfxSystem implements ISystem {
  public readonly id = "combat-vfx-post";
  public readonly phase = "postUpdate" as const;
  public readonly priority = 36;

  private static readonly MAX_SPARKS = 48;

  private readonly rootGroup = new THREE.Group();
  private readonly slashPivot = new THREE.Group();
  private readonly slashMesh: THREE.Mesh;
  private readonly slashMat: THREE.MeshBasicNodeMaterial;

  private readonly ringMesh: THREE.Mesh;
  private readonly ringMat: THREE.MeshBasicNodeMaterial;

  private readonly sparkInstanced: THREE.InstancedMesh;
  private readonly sparks: SparkParticle[] = [];
  private sparkCursor = 0;

  private slashAgeSec = 99;
  private slashDurationSec = 0.22;
  private slashStartSpinRad = 0;
  private slashEndSpinRad = 0;

  private ringAgeSec = 99;
  private ringDurationSec = 0.34;
  private ringMaxScale = 2.0;

  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly sparkForward = new THREE.Vector3(0, 0, 1);
  private readonly sparkVelocity = new THREE.Vector3();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly dummyColor = new THREE.Color();
  private readonly zeroScaleMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  private readonly handles: AssetHandle<unknown>[] = [];
  private readonly unsubscribers: Array<() => void> = [];
  private disposed = false;

  public constructor(
    scene: THREE.Scene,
    assetManager: AssetManager,
    eventBus: EventBus<EngineEventMap>,
  ) {
    this.rootGroup.name = "M5_CombatVfxRoot";

    // 1. Stylized anime crescent slash arc (`RingGeometry` sector)
    const slashGeo = new THREE.RingGeometry(
      0.72,
      1.38,
      20,
      1,
      -Math.PI * 0.42,
      Math.PI * 0.84,
    );
    slashGeo.rotateX(-Math.PI * 0.5);
    this.slashMat = new THREE.MeshBasicNodeMaterial({
      color: 0x67e8f9,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.slashMesh = new THREE.Mesh(slashGeo, this.slashMat);
    this.slashPivot.add(this.slashMesh);
    this.slashPivot.visible = false;
    this.rootGroup.add(this.slashPivot);

    // 2. Dash / Evade / Heavy-slam ground ripple ring
    const ringGeo = new THREE.RingGeometry(0.45, 0.62, 24);
    ringGeo.rotateX(-Math.PI * 0.5);
    this.ringMat = new THREE.MeshBasicNodeMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    });
    this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
    this.ringMesh.visible = false;
    this.rootGroup.add(this.ringMesh);

    // 3. Pooled 48-shard diamond Aether spark InstancedMesh
    const sparkGeo = new THREE.OctahedronGeometry(0.085, 0);
    sparkGeo.scale(0.55, 0.55, 2.2);
    const sparkMat = new THREE.MeshBasicNodeMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });

    this.sparkInstanced = new THREE.InstancedMesh(
      sparkGeo,
      sparkMat,
      CombatVfxSystem.MAX_SPARKS,
    );
    this.sparkInstanced.name = "InstancedCombatImpactSparks";
    this.sparkInstanced.frustumCulled = false;

    for (let i = 0; i < CombatVfxSystem.MAX_SPARKS; i += 1) {
      this.sparks.push({
        active: false,
        ageSec: 0,
        lifeSec: 0.25,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 1,
        r: 1,
        g: 1,
        b: 1,
      });
      this.sparkInstanced.setMatrixAt(i, this.zeroScaleMatrix);
      this.sparkInstanced.setColorAt(i, this.dummyColor.setRGB(1, 1, 1));
    }
    this.sparkInstanced.instanceMatrix.needsUpdate = true;
    if (this.sparkInstanced.instanceColor) {
      this.sparkInstanced.instanceColor.needsUpdate = true;
    }
    this.rootGroup.add(this.sparkInstanced);

    this.handles.push(
      assetManager.registerImmediate("m5:geo:slash-arc", "geometry", slashGeo, {
        bytes: 2048,
        dispose: (g) => g.dispose(),
      }),
      assetManager.registerImmediate(
        "m5:mat:slash-arc",
        "material",
        this.slashMat,
        {
          bytes: 512,
          dispose: (m) => m.dispose(),
        },
      ),
      assetManager.registerImmediate(
        "m5:geo:combat-ring",
        "geometry",
        ringGeo,
        {
          bytes: 1024,
          dispose: (g) => g.dispose(),
        },
      ),
      assetManager.registerImmediate(
        "m5:mat:combat-ring",
        "material",
        this.ringMat,
        {
          bytes: 512,
          dispose: (m) => m.dispose(),
        },
      ),
      assetManager.registerImmediate(
        "m5:geo:impact-spark",
        "geometry",
        sparkGeo,
        {
          bytes: 1024,
          dispose: (g) => g.dispose(),
        },
      ),
      assetManager.registerImmediate(
        "m5:mat:impact-spark",
        "material",
        sparkMat,
        {
          bytes: 512,
          dispose: (m) => m.dispose(),
        },
      ),
    );

    // Subscribe to typed combat events
    this.unsubscribers.push(
      eventBus.on("combat:attack-started", (e) => {
        this.triggerSlashArc(
          e.originX,
          e.originY,
          e.originZ,
          e.yawRad,
          e.attackKind,
          e.faction,
        );
      }),
      eventBus.on("combat:damage-dealt", (e) => {
        const isEnemyHit = e.targetFaction === "enemy";
        const hex = e.isHeavy ? 0xfbbf24 : isEnemyHit ? 0x67e8f9 : 0xf43f5e;
        this.spawnSparkBurst(
          e.hitX,
          e.hitY,
          e.hitZ,
          e.isHeavy ? 14 : 8,
          hex,
          5.8,
        );
      }),
      eventBus.on("combat:dodge-triggered", (e) => {
        this.triggerGroundRing(e.x, e.y + 0.05, e.z, 0x38bdf8, 1.75, 0.28);
      }),
      eventBus.on("combat:attack-evaded", (e) => {
        this.triggerGroundRing(e.x, e.y - 0.92, e.z, 0xfbbf24, 2.5, 0.42);
        this.spawnSparkBurst(e.x, e.y, e.z, 10, 0xfde047, 4.4);
      }),
      eventBus.on("combat:entity-defeated", (e) => {
        const hex = e.faction === "enemy" ? 0xc084fc : 0x38bdf8;
        this.spawnSparkBurst(e.x, e.y + 1.0, e.z, 18, hex, 6.5);
      }),
    );

    scene.add(this.rootGroup);
  }

  public execute(_world: World, context: SystemTickContext): void {
    if (this.disposed) return;
    const dt = context.dtSec;

    // 1. Update active crescent slash arc
    if (this.slashPivot.visible) {
      this.slashAgeSec += dt;
      if (this.slashAgeSec >= this.slashDurationSec) {
        this.slashPivot.visible = false;
      } else {
        const u = this.slashAgeSec / this.slashDurationSec;
        this.slashMesh.rotation.y =
          this.slashStartSpinRad +
          (this.slashEndSpinRad - this.slashStartSpinRad) * u;
        this.slashMat.opacity = Math.sin(u * Math.PI) * 0.85;
      }
    }

    // 2. Update ground ripple ring
    if (this.ringMesh.visible) {
      this.ringAgeSec += dt;
      if (this.ringAgeSec >= this.ringDurationSec) {
        this.ringMesh.visible = false;
      } else {
        const u = this.ringAgeSec / this.ringDurationSec;
        const s = 0.5 + (this.ringMaxScale - 0.5) * (1 - (1 - u) * (1 - u));
        this.ringMesh.scale.setScalar(s);
        this.ringMat.opacity = (1 - u) * 0.72;
      }
    }

    // 3. Update pooled impact sparks
    let anyActive = false;
    for (let i = 0; i < CombatVfxSystem.MAX_SPARKS; i += 1) {
      const p = this.sparks[i]!;
      if (!p.active) continue;

      p.ageSec += dt;
      if (p.ageSec >= p.lifeSec) {
        p.active = false;
        this.sparkInstanced.setMatrixAt(i, this.zeroScaleMatrix);
        anyActive = true;
        continue;
      }

      anyActive = true;
      p.vy -= 9.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const rem = 1 - p.ageSec / p.lifeSec;
      this.dummyPos.set(p.x, p.y, p.z);
      const speed = Math.hypot(p.vx, p.vy, p.vz);
      if (speed > 0.05) {
        this.dummyQuat.setFromUnitVectors(
          this.sparkForward,
          this.sparkVelocity.set(p.vx / speed, p.vy / speed, p.vz / speed),
        );
      }
      this.dummyScale.setScalar(p.scale * rem);
      this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.sparkInstanced.setMatrixAt(i, this.dummyMatrix);
    }

    if (anyActive) {
      this.sparkInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = 0; i < this.unsubscribers.length; i += 1) {
      this.unsubscribers[i]!();
    }
    this.unsubscribers.length = 0;

    this.sparkInstanced.dispose();
    this.rootGroup.removeFromParent();
    this.rootGroup.clear();

    for (let i = this.handles.length - 1; i >= 0; i -= 1) {
      this.handles[i]!.release();
    }
    this.handles.length = 0;
  }

  private triggerSlashArc(
    x: number,
    y: number,
    z: number,
    yawRad: number,
    kind: string,
    faction: "player" | "enemy",
  ): void {
    this.slashPivot.position.set(
      x + Math.sin(yawRad) * 0.35,
      y + 1.05,
      z + Math.cos(yawRad) * 0.35,
    );

    let tiltZ = 0.32;
    let tiltX = 0;
    let scale = 1.0;
    let hex = 0x67e8f9;

    if (faction === "enemy") {
      hex = 0xf43f5e;
      tiltZ = -0.38;
      scale = 1.18;
      this.slashDurationSec = 0.34;
      this.slashStartSpinRad = -0.9;
      this.slashEndSpinRad = 0.9;
    } else if (kind === "light-2") {
      hex = 0x38bdf8;
      tiltZ = -0.42;
      this.slashDurationSec = 0.22;
      this.slashStartSpinRad = 0.95;
      this.slashEndSpinRad = -0.95;
    } else if (kind === "light-3") {
      hex = 0xa5f3fc;
      tiltZ = 0.08;
      scale = 1.28;
      this.slashDurationSec = 0.28;
      this.slashStartSpinRad = -1.35;
      this.slashEndSpinRad = 1.35;
    } else if (kind === "heavy") {
      hex = 0xfbbf24;
      tiltZ = Math.PI * 0.48;
      tiltX = 0.15;
      scale = 1.42;
      this.slashDurationSec = 0.34;
      this.slashStartSpinRad = -1.1;
      this.slashEndSpinRad = 1.1;
    } else {
      this.slashDurationSec = 0.21;
      this.slashStartSpinRad = -0.95;
      this.slashEndSpinRad = 0.95;
    }

    this.slashMat.color.setHex(hex);
    this.slashPivot.rotation.set(tiltX, yawRad + Math.PI * 0.5, tiltZ);
    this.slashPivot.scale.setScalar(scale);
    this.slashAgeSec = 0;
    this.slashPivot.visible = true;
  }

  private triggerGroundRing(
    x: number,
    y: number,
    z: number,
    hex: number,
    maxScale: number,
    durationSec: number,
  ): void {
    this.ringMesh.position.set(x, y, z);
    this.ringMat.color.setHex(hex);
    this.ringMaxScale = maxScale;
    this.ringDurationSec = durationSec;
    this.ringAgeSec = 0;
    this.ringMesh.scale.setScalar(0.5);
    this.ringMesh.visible = true;
  }

  private spawnSparkBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    hex: number,
    speed: number,
  ): void {
    this.dummyColor.setHex(hex);
    for (let k = 0; k < count; k += 1) {
      const idx = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % CombatVfxSystem.MAX_SPARKS;
      const p = this.sparks[idx]!;

      const theta = ((k + 0.37) / count) * Math.PI * 2;
      const elev = 0.25 + (k % 3) * 0.35;
      p.active = true;
      p.ageSec = 0;
      p.lifeSec = 0.24 + (k % 4) * 0.05;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(theta) * speed * (0.65 + (k % 3) * 0.2);
      p.vy = elev * speed;
      p.vz = Math.sin(theta) * speed * (0.65 + (k % 3) * 0.2);
      p.scale = 0.9 + (k % 3) * 0.28;
      p.r = this.dummyColor.r;
      p.g = this.dummyColor.g;
      p.b = this.dummyColor.b;

      this.sparkInstanced.setColorAt(idx, this.dummyColor);
    }
    if (this.sparkInstanced.instanceColor) {
      this.sparkInstanced.instanceColor.needsUpdate = true;
    }
  }
}
