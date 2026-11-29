import type { World } from "../../core/ecs/World";
import type { EntityId } from "../../core/ecs/Entity";
import type {
  PhysicsWorld,
  CharacterPhysicsController,
} from "../../physics/PhysicsWorld";
import {
  CollisionLayer,
  packInteractionGroups,
} from "../../physics/CollisionGroups";
import type { TerrainHeightfield } from "../../rendering/environment/TerrainHeightfield";
import type {
  ActorDefinition,
  ActorRecord,
  SimulationTier,
} from "./LivingTypes";
import { LivingIdentity } from "./LivingTypes";
import type { ActorResources, ActorVisual } from "./ActorResources";
import { LocalNavigation, type Waypoint } from "./LocalNavigation";
import { NpcBehavior } from "./NpcBehavior";
import { WildlifeBehavior } from "./WildlifeBehavior";
import type { WorldClock, WeatherSystem } from "./WorldState";
import type { WorldEventSystem } from "./WorldEvents";
import type { WorldStreaming } from "./WorldStreaming";
export interface ActorRuntime {
  def: ActorDefinition;
  record: ActorRecord;
  entity: EntityId;
  tier: SimulationTier;
  visual: ActorVisual | null;
  physics: CharacterPhysicsController | null;
  pending: boolean;
  debt: number;
  farSec: number;
  retrySec: number;
  path: Waypoint[];
  pathAge: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  animationDebt: number;
  navigationCooldown: number;
}
const MOVING_STATES = new Set([
  "walking",
  "running",
  "returning",
  "fleeing",
  "investigating",
]);
const NPC_CLIPS: Readonly<Record<string, string>> = {
  talking: "Talking",
  working: "Working",
  sitting: "Sitting",
  looking: "Looking",
  reacting: "Looking",
};
export class LivingActorSystem {
  private readonly npcRecords: ActorRecord[] = [];
  private routeBudget = 2;
  public readonly actors: ActorRuntime[] = [];
  public updateCount = 0;
  private readonly npc = new NpcBehavior();
  private readonly wildlife = new WildlifeBehavior();
  private readonly navigation: LocalNavigation;
  private disposed = false;
  public constructor(
    private readonly world: World,
    private readonly terrain: TerrainHeightfield,
    private readonly physics: PhysicsWorld,
    public readonly resources: ActorResources,
    definitions: readonly ActorDefinition[],
  ) {
    this.navigation = new LocalNavigation(terrain, physics);
    for (let i = 0; i < definitions.length; i++) {
      const def = definitions[i]!;
      const entity = world.createEntity();
      world.addComponent(entity, LivingIdentity, {
        persistentId: def.id,
        name: def.name,
        kind: def.kind,
      });
      const r: ActorRecord = {
        id: def.id,
        x: def.homeX,
        z: def.homeZ,
        y: terrain.sampleHeight(def.homeX, def.homeZ),
        yaw: 0,
        state: "idle",
        timer: i * 0.17,
        targetX: def.homeX,
        targetZ: def.homeZ,
        routineHour: -1,
        seed: 731 + i * 177,
      };
      if (def.kind === "npc") this.npcRecords.push(r);
      this.actors.push({
        def,
        entity,
        record: r,
        tier: "inactive",
        visual: null,
        physics: null,
        pending: false,
        debt: 0,
        farSec: 0,
        retrySec: 0,
        path: [],
        pathAge: 99,
        prevX: r.x,
        prevY: r.y,
        prevZ: r.z,
        animationDebt: 0,
        navigationCooldown: i * 0.02,
      });
    }
  }
  public disturb(x: number, z: number, radius: number): void {
    for (const a of this.actors) {
      const r = a.record;
      if (Math.hypot(r.x - x, r.z - z) > radius) continue;
      r.state = a.def.kind === "npc" ? "reacting" : "fleeing";
      r.timer = 3;
      const angle = Math.atan2(r.x - x, r.z - z);
      r.targetX = r.x + Math.sin(angle) * 10;
      r.targetZ = r.z + Math.cos(angle) * 10;
      a.pathAge = 99;
    }
  }
  public step(
    dt: number,
    px: number,
    pz: number,
    clock: WorldClock,
    weather: WeatherSystem,
    events: WorldEventSystem,
    streaming: WorldStreaming,
  ): void {
    this.updateCount = 0;
    this.routeBudget = 2;
    for (const a of this.actors) {
      const r = a.record,
        def = a.def,
        distance = Math.hypot(r.x - px, r.z - pz);
      a.prevX = r.x;
      a.prevY = r.y;
      a.prevZ = r.z;
      a.tier = streaming.tier(distance, a.tier);
      a.retrySec -= dt;
      a.navigationCooldown -= dt;
      if (
        distance < streaming.visualDistance &&
        !streaming.memoryPressure &&
        !a.visual &&
        !a.pending &&
        a.retrySec <= 0 &&
        this.resources.pending < 2
      ) {
        a.pending = true;
        void this.resources.load(def.kind, def.id).then((v) => {
          a.pending = false;
          if (this.disposed) {
            if (v) this.resources.release(v);
            return;
          }
          a.visual = v;
          a.retrySec = v ? 0 : 30;
          if (v) v.root.position.set(r.x, r.y, r.z);
        });
      }
      a.farSec =
        distance > streaming.unloadDistance ||
        (streaming.memoryPressure && distance > streaming.fullDistance)
          ? a.farSec + dt
          : 0;
      if (a.visual && a.farSec > streaming.graceSec) {
        this.resources.release(a.visual);
        a.visual = null;
      }
      const needsPhysics = a.tier === "full" && def.kind !== "bird";
      if (needsPhysics && !a.physics)
        a.physics = this.physics.createCharacterController({
          footX: r.x,
          footY: r.y + 0.04,
          footZ: r.z,
          radius: def.kind === "npc" ? 0.28 : 0.32,
          totalHeight: def.kind === "npc" ? 1.7 : 1.4,
          collisionGroups: packInteractionGroups(
            CollisionLayer.INTERACTABLE,
            CollisionLayer.ENVIRONMENT | CollisionLayer.PLAYER,
          ),
        });
      if (!needsPhysics && a.physics) {
        a.physics.dispose();
        a.physics = null;
      }
      if (a.tier === "inactive") {
        a.debt = 0;
        continue;
      }
      a.debt += dt;
      const interval = a.tier === "full" ? 0.1 : 1;
      if (a.debt >= interval) {
        const stepDt = Math.min(1.1, a.debt);
        a.debt = 0;
        this.updateCount++;
        if (def.kind === "npc")
          this.npc.step(
            r,
            def,
            stepDt,
            clock,
            weather,
            events,
            this.npcRecords,
          );
        else
          this.wildlife.step(
            r,
            def,
            stepDt,
            clock,
            weather,
            events,
            this.terrain,
            px,
            pz,
          );
      }
      // Locomotion on fixed ticks; mid-distance motion sampled at 1Hz, no physics bodies.
      if (a.tier === "full" || a.debt === 0)
        this.move(a, a.tier === "full" ? dt : 1);
    }
  }
  private move(a: ActorRuntime, dt: number): void {
    const r = a.record,
      def = a.def;
    const walking = MOVING_STATES.has(r.state);
    if (!walking) {
      if (a.physics) {
        const p = a.physics.move(0, -0.15 * dt, 0, true);
        r.y = p.footY;
      }
      return;
    }
    const speed =
      r.state === "fleeing"
        ? def.kind === "bird"
          ? 6
          : 5
        : r.state === "running"
          ? 3.2
          : def.kind === "bird"
            ? 2
            : 1.4;
    a.pathAge += dt;
    let goal = { x: r.targetX, z: r.targetZ };
    if (def.kind !== "bird") {
      if (a.pathAge > 3 && a.navigationCooldown <= 0 && this.routeBudget > 0) {
        this.routeBudget--;
        a.navigationCooldown = 0.75;
        a.path = this.navigation.route({ x: r.x, z: r.z }, goal);
        a.pathAge = 0;
      }
      goal = a.path[0] ?? { x: r.x, z: r.z };
      if (Math.hypot(goal.x - r.x, goal.z - r.z) < 0.45) {
        a.path.shift();
        goal = a.path[0] ?? goal;
      }
    }
    const dx = goal.x - r.x,
      dz = goal.z - r.z,
      dist = Math.hypot(dx, dz);
    if (dist < 0.15) return;
    const scale = Math.min(speed * dt, dist) / dist;
    const nx = r.x + dx * scale,
      nz = r.z + dz * scale;
    if (def.kind !== "bird" && !this.navigation.walkable(nx, nz)) {
      a.path = [];
      return;
    }
    r.yaw = Math.atan2(dx, dz);
    if (a.physics) {
      const p = a.physics.move(dx * scale, -0.4 * dt, dz * scale, true);
      if (Math.hypot(p.footX - r.x, p.footZ - r.z) < 0.002) a.pathAge = 99;
      r.x = p.footX;
      r.y = p.footY;
      r.z = p.footZ;
    } else {
      r.x = nx;
      r.z = nz;
      r.y = this.terrain.sampleHeight(nx, nz);
    }
  }
  public render(dt: number, alpha: number): void {
    for (const a of this.actors) {
      const v = a.visual;
      if (!v) continue;
      const r = a.record;
      v.opacity =
        a.farSec > 10
          ? Math.max(0.001, v.opacity - dt * 0.6)
          : Math.min(1, v.opacity + dt * 1.5);
      v.root.scale.setScalar(v.opacity * (a.def.kind === "npc" ? 0.95 : 1));
      v.root.visible = true;
      const offsetY =
        a.def.kind === "bird"
          ? r.state === "resting" || r.state === "grazing"
            ? 0.1
            : 2 + Math.sin(r.timer) * 0.4
          : r.state === "sitting"
            ? -0.35
            : 0;
      if (a.tier === "full")
        v.root.position.set(
          a.prevX + (r.x - a.prevX) * alpha,
          v.root.position.y +
            (a.prevY + (r.y - a.prevY) * alpha + offsetY - v.root.position.y) *
              (1 - Math.exp(-dt * 8)),
          a.prevZ + (r.z - a.prevZ) * alpha,
        );
      else {
        const blend = 1 - Math.exp(-dt * 3);
        v.root.position.x += (r.x - v.root.position.x) * blend;
        v.root.position.y += (r.y + offsetY - v.root.position.y) * blend;
        v.root.position.z += (r.z - v.root.position.z) * blend;
      }
      v.root.rotation.y = r.yaw;
      a.animationDebt += dt;
      if (a.tier === "inactive") {
        a.animationDebt = 0;
        continue;
      }
      if (a.tier === "simplified" && a.animationDebt < 0.25) continue;
      const moving = MOVING_STATES.has(r.state);
      const clip =
        a.def.kind === "npc"
          ? moving
            ? r.state === "running"
              ? "Run"
              : "Walk"
            : (NPC_CLIPS[r.state] ?? "Idle")
          : moving
            ? "Move"
            : r.state === "grazing" || r.state === "drinking"
              ? "Feed"
              : "Idle";
      this.resources.animate(v, clip, a.animationDebt);
      a.animationDebt = 0;
    }
  }
  public restore(records: readonly ActorRecord[]): void {
    for (const a of this.actors) {
      const saved = records.find((r) => r.id === a.def.id);
      if (!saved) continue;
      Object.assign(a.record, saved);
      a.prevX = saved.x;
      a.prevY = saved.y;
      a.prevZ = saved.z;
      a.physics?.teleportFootPosition(saved.x, saved.y, saved.z);
      a.path = [];
    }
  }
  public dispose(): void {
    this.disposed = true;
    for (const a of this.actors) {
      a.physics?.dispose();
      if (a.visual) this.resources.release(a.visual);
      this.world.destroyEntity(a.entity);
    }
    this.resources.dispose();
  }
}
