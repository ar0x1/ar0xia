import { regionAt } from "../WorldRegions";
import type { World } from "../../core/ecs/World";
import type { ISystem, SystemTickContext } from "../../core/ecs/System";
import type { EventBus } from "../../core/EventBus";
import type { EngineEventMap } from "../../core/EngineEvents";
import type { InputManager } from "../../core/input/InputManager";
import type { AssetManager } from "../../assets/AssetManager";
import type { EnvironmentAssetPipeline } from "../../assets/EnvironmentAssetPipeline";
import type { PhysicsWorld } from "../../physics/PhysicsWorld";
import type { AnimeEnvironmentScene } from "../../rendering/environment/AnimeEnvironmentScene";
import type * as THREE from "three/webgpu";
import {
  IndexedWorldSave,
  MemoryWorldSave,
  type SaveBackend,
} from "../../persistence/WorldSaveStore";
import { WorldAmbientAudio } from "../../audio/WorldAmbientAudio";
import { ActorResources } from "./ActorResources";
import { LivingActorSystem } from "./LivingActorSystem";
import { LIVING_ACTORS, type ActorDefinition } from "./LivingTypes";
import { LivingPersistence, type LivingSnapshot } from "./LivingPersistence";
import { WorldEventSystem } from "./WorldEvents";
import { WeatherSystem, WorldClock, type WeatherId } from "./WorldState";
import { WorldStreaming } from "./WorldStreaming";
import { WeatherPresentation } from "./WeatherPresentation";
export interface LivingWorldOptions {
  scene: THREE.Scene;
  world: World;
  assets: AssetManager;
  pipeline: EnvironmentAssetPipeline;
  physics: PhysicsWorld;
  environment: AnimeEnvironmentScene;
  input: InputManager;
  bus: EventBus<EngineEventMap>;
  getViewYaw?: () => number;
  getPlayer: (out: { x: number; y: number; z: number }) => boolean;
  backend?: SaveBackend;
  definitions?: readonly ActorDefinition[];
}
/** Coordinator only: clock/weather, actor behavior, presentation, streaming and save stores are independent. */
export class LivingWorldEngine implements ISystem {
  public readonly id = "m6-living-world";
  public readonly phase = "fixedUpdate" as const;
  public readonly priority = 5;
  public readonly clock = new WorldClock();
  public readonly weather = new WeatherSystem();
  public readonly events = new WorldEventSystem();
  public readonly streaming = new WorldStreaming();
  public readonly actors: LivingActorSystem;
  public readonly persistence: LivingPersistence;
  public readonly ambience: WorldAmbientAudio;
  public readonly precipitation: WeatherPresentation;
  public readonly renderSystem: ISystem;
  public nearbyNpcId: string | null = null;
  public enabled = true;
  public savingEnabled = true;
  public lastStepMs = 0;
  private readonly player = { x: 0, y: 0, z: 0 };
  private saveTimer = 0;
  private presentTimer = 0;
  private disposed = false;
  private readonly unsubscribe: () => void;
  private readonly detachSave: () => void;
  public constructor(private readonly options: LivingWorldOptions) {
    const o = options;
    this.streaming.registerExpansion();
    this.actors = new LivingActorSystem(
      o.world,
      o.environment.heightfield,
      o.physics,
      new ActorResources(o.assets, o.pipeline, o.scene),
      o.definitions ?? LIVING_ACTORS,
    );
    this.persistence = new LivingPersistence(
      o.backend ??
        (typeof indexedDB !== "undefined"
          ? new IndexedWorldSave()
          : new MemoryWorldSave()),
    );
    this.ambience = new WorldAmbientAudio(o.environment.heightfield, o.assets);
    this.precipitation = new WeatherPresentation(o.scene, o.assets);
    this.unsubscribe = o.bus.on("combat:attack-started", (e) =>
      this.actors.disturb(
        e.originX,
        e.originZ,
        e.faction === "player" ? 13 : 10,
      ),
    );
    this.renderSystem = {
      id: "m6-world-presentation",
      phase: "postUpdate",
      priority: 40,
      execute: (_w, ctx) => this.present(ctx.dtSec, ctx.alpha),
    };
    const checkpoint = () => {
      if (typeof document === "undefined" || document.hidden) void this.save();
    };
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", checkpoint);
    this.detachSave = () => {
      if (typeof document !== "undefined")
        document.removeEventListener("visibilitychange", checkpoint);
    };
  }
  public async init(): Promise<void> {
    const saved = await this.persistence.load();
    if (saved && !this.disposed) this.restore(saved);
  }
  public execute(_world: World, context: SystemTickContext): void {
    if (this.disposed) return;
    const start = performance.now();
    const dt = context.dtSec;
    this.clock.step(dt);
    this.weather.step(dt);
    this.events.step(dt, this.clock, this.weather);
    if (this.options.getPlayer(this.player)) {
      this.streaming.step(
        this.player.x,
        this.player.z,
        this.options.assets.getDiagnostics().accountedBytes,
      );
      this.actors.step(
        dt,
        this.player.x,
        this.player.z,
        this.clock,
        this.weather,
        this.events,
        this.streaming,
      );
      for (const a of this.actors.actors)
        this.streaming.observeActor(
          a.record.x,
          a.record.z,
          Boolean(a.visual),
          a.pending,
          Boolean(a.physics),
        );
    }
    this.saveTimer += dt;
    if (this.saveTimer >= 30) {
      this.saveTimer = 0;
      void this.save();
    }
    this.lastStepMs = performance.now() - start;
  }
  private present(dt: number, alpha: number): void {
    if (this.disposed) return;
    this.actors.render(dt, alpha);
    this.precipitation.update(
      dt,
      this.weather.current.rain,
      this.weather.current.wind,
      this.player.x,
      this.player.y,
      this.player.z,
    );
    this.presentTimer += dt;
    if (this.presentTimer >= 0.25) {
      this.presentTimer = 0;
      this.options.bus.emit("living:atmosphere", {
        hour: this.clock.hour,
        day: this.clock.day,
        weather: this.weather.target,
      });
      const w = this.weather.current;
      this.options.environment.applyWorldConditions(
        this.clock.hour,
        this.clock.daylight,
        w.cloud,
        w.rain,
        Math.min(1, w.fog + (regionAt(this.player.x, this.player.z)?.fog ?? 0)),
        Math.min(
          1,
          w.wind + (regionAt(this.player.x, this.player.z)?.wind ?? 0),
        ),
        w.wetness,
      );
      let nearestWildlife = Infinity;
      for (const a of this.actors.actors)
        if (a.def.kind !== "npc")
          nearestWildlife = Math.min(
            nearestWildlife,
            Math.hypot(a.record.x - this.player.x, a.record.z - this.player.z),
          );
      this.ambience.update(
        this.player.x,
        this.player.y,
        this.player.z,
        this.clock.daylight,
        w,
        nearestWildlife,
        this.options.getViewYaw?.() ?? 0,
      );
    }
    const nearby = this.enabled
      ? this.actors.actors.find(
          (a) =>
            a.def.kind === "npc" &&
            a.tier === "full" &&
            Math.hypot(a.record.x - this.player.x, a.record.z - this.player.z) <
              2.7 &&
            this.options.physics.hasLineOfSight(
              this.player.x,
              this.player.y + 1,
              this.player.z,
              a.record.x,
              a.record.y + 1,
              a.record.z,
            ),
        )
      : null;
    const id = nearby?.def.id ?? null;
    if (this.nearbyNpcId !== id) {
      this.nearbyNpcId = id;
      this.options.bus.emit("living:npc-prompt", {
        id,
        name: nearby?.def.name ?? null,
      });
    }
    if (nearby && this.options.input.state.interactJustPressed) {
      nearby.record.state = "talking";
      nearby.record.timer = 5;
      nearby.record.yaw = Math.atan2(
        this.player.x - nearby.record.x,
        this.player.z - nearby.record.z,
      );
      this.options.bus.emit("living:npc-interaction", {
        id: nearby.def.id,
        name: nearby.def.name,
        state: "greeting",
        message:
          this.weather.current.rain > 0.5
            ? "Take shelter, traveler. The basin paths will still be here after the rain."
            : this.clock.daylight < 0.3
              ? "Quiet steps tonight, traveler. The windchimes are keeping watch."
              : "Welcome, traveler. Follow the windchimes to our hamlet.",
      });
    }
  }
  /** Menu-only atmosphere adapter: no actors, events, quests, physics or autosaves. */
  public updateMenuAtmosphere(
    dt: number,
    x: number,
    y: number,
    z: number,
  ): void {
    this.clock.step(dt);
    this.weather.step(dt);
    const w = this.weather.current;
    this.options.environment.applyWorldConditions(
      this.clock.hour,
      this.clock.daylight,
      w.cloud,
      w.rain,
      w.fog,
      w.wind,
      w.wetness,
    );
    this.precipitation.update(dt, w.rain, w.wind, x, y, z);
    this.ambience.update(x, y, z, this.clock.daylight, w, Infinity, 0);
  }
  public selectWeather(id: WeatherId): void {
    this.weather.select(id);
    void this.save();
  }
  public snapshot(): LivingSnapshot {
    return {
      schemaVersion: 2,
      regionId: "ar0xia-world",
      elapsedDays: this.clock.elapsedDays,
      dayDurationSec: this.clock.dayDurationSec,
      weather: {
        target: this.weather.target,
        current: { ...this.weather.current },
        remainingSec: this.weather.remainingSec,
        seed: this.weather.seed,
      },
      actors: this.actors.actors.map((a) => ({ ...a.record })),
      events: this.events.records.map((e) => ({ ...e })),
      activeChunks: this.streaming.snapshot(),
    };
  }
  public restore(s: LivingSnapshot): void {
    this.clock.elapsedDays = s.elapsedDays;
    this.clock.dayDurationSec = s.dayDurationSec;
    this.weather.target = s.weather.target;
    this.weather.current = { ...s.weather.current };
    this.weather.remainingSec = s.weather.remainingSec;
    this.weather.seed = s.weather.seed;
    this.weather.removeRain();
    this.actors.restore(s.actors);
    this.events.records = s.events.map((e) => ({ ...e }));
    // Saved activation is historical; proximity is recomputed before live resources are loaded.
    for (const c of this.streaming.chunks.values())
      c.npc = c.wildlife = s.activeChunks.includes(c.key)
        ? "simplified"
        : "inactive";
  }
  public save(): Promise<void> {
    return this.savingEnabled
      ? this.persistence.save(this.snapshot())
      : Promise.resolve();
  }
  public getDiagnostics() {
    const all = this.actors.actors;
    return {
      hour: this.clock.hour,
      day: this.clock.day,
      daylight: this.clock.daylight,
      weather: this.weather.target,
      atmosphere: { ...this.weather.current },
      activeNpcs: all.filter(
        (a) => a.def.kind === "npc" && a.tier !== "inactive",
      ).length,
      activeWildlife: all.filter(
        (a) => a.def.kind !== "npc" && a.tier !== "inactive",
      ).length,
      full: all.filter((a) => a.tier === "full").length,
      simplified: all.filter((a) => a.tier === "simplified").length,
      loadedVisuals: all.filter((a) => a.visual).length,
      physics: all.filter((a) => a.physics).length,
      pending: this.actors.resources.pending,
      failures: this.actors.resources.failures,
      chunkStates: [...this.streaming.chunks.values()]
        .filter((c) => c.npc !== "inactive" || c.livingVisual !== "unloaded")
        .map((c) => ({ ...c })),
      activeChunks: this.streaming.snapshot(),
      region: "aurelia-basin",
      residentBaseWorld: true,
      memoryPressure: this.streaming.memoryPressure,
      distances: [
        this.streaming.fullDistance,
        this.streaming.simplifiedDistance,
        this.streaming.visualDistance,
        this.streaming.unloadDistance,
      ],
      events: this.events.records.map((e) => ({ ...e })),
      save: this.persistence.status,
      stepMs: this.lastStepMs,
      actors: all.map((a) => ({
        ...a.record,
        kind: a.def.kind,
        tier: a.tier,
        loaded: Boolean(a.visual),
      })),
    };
  }
  public dispose(): void {
    if (this.disposed) return;
    void this.save().then(() => this.persistence.close());
    this.disposed = true;
    this.unsubscribe();
    this.detachSave();
    this.actors.dispose();
    this.precipitation.dispose();
    this.ambience.dispose();
  }
}
