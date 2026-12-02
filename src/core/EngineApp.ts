import { freshRpgState } from "../gameplay/rpg/RpgPersistence";
import type { LivingSnapshot } from "../world/living/LivingPersistence";
import { MenuSystem } from "../ui/menu";
import { SettingsStore, type MenuSettings } from "../ui/menu/SettingsStore";
import { SaveRepository } from "../ui/menu/SaveRepository";
import { regionAt } from "../world/WorldRegions";
import { QUEST_BY_ID } from "../gameplay/rpg/RpgContent";
import { RegionalWorldSystem } from "../world/RegionalWorldSystem";
import { REGIONAL_ENEMIES } from "../ai/enemy/RegionalEnemies";
import { MaterialLibrary } from "../rendering/MaterialLibrary";
import { CharacterPreview } from "../rendering/CharacterPreview";
import { browserSettingsStore } from "../persistence/ClientSettings";
import { RpgRuntime } from "../gameplay/rpg/RpgRuntime";
import { RpgInterface } from "../ui/RpgInterface";
import { RpgFeedbackAudio } from "../audio/RpgFeedbackAudio";
import { ITEMS } from "../gameplay/rpg/RpgContent";
import { LivingWorldEngine } from "../world/living/LivingWorldEngine";
import { LivingWorldHud } from "../ui/LivingWorldHud";
import { LivingWorldDevTools } from "../debug/LivingWorldDevTools";
import { EnemySystem } from "../ai/enemy/EnemySystem";
import { AssetManager } from "../assets/AssetManager";
import { EnvironmentAssetPipeline } from "../assets/EnvironmentAssetPipeline";
import { CombatAudioService } from "../audio/CombatAudioService";
import {
  CharacterControllerSystem,
  CharacterVisualSyncSystem,
  wrapAnglePi,
} from "../character/CharacterControllerSystem";
import { CharacterVisualRig } from "../character/CharacterVisualRig";
import { ThirdPersonCameraSystem } from "../character/ThirdPersonCameraSystem";
import {
  type CameraModeId,
  type EngineConfig,
  getNextGraphicsPreset,
  getNextLightingMood,
  GRAPHICS_PRESETS,
  type GraphicsPresetId,
  LIGHTING_MOODS,
  type LightingMoodId,
} from "../config/EngineConfig";
import { PerfDebugOverlay } from "../debug/PerfDebugOverlay";
import {
  HealthComponent,
  HealthSystemService,
} from "../gameplay/combat/HealthComponent";
import { HitDetectionService } from "../gameplay/combat/HitDetectionService";
import { PlayerCombatSystem } from "../gameplay/combat/PlayerCombatSystem";
import { TargetingSystem } from "../gameplay/combat/TargetingSystem";
import {
  DARK_NIGHT_SAMURAI_WEAPON,
  WeaponVisualAttachment,
} from "../gameplay/combat/WeaponTypes";
import {
  type CharacterPhysicsController,
  PhysicsWorld,
} from "../physics/PhysicsWorld";
import {
  DEFAULT_CALIBRATION_VIEWPOINT,
  DiagnosticCameraSystem,
  ENVIRONMENT_SCENIC_VIEWPOINTS,
} from "../rendering/DiagnosticCameraSystem";
import { AnimeEnvironmentScene } from "../rendering/environment/AnimeEnvironmentScene";
import { RendererService } from "../rendering/RendererService";
import { VerificationEnvironment } from "../rendering/VerificationEnvironment";
import { CombatHud } from "../ui/CombatHud";
import { UIShell } from "../ui/UIShell";
import { CombatVfxSystem } from "../vfx/CombatVfxSystem";
import { ExplorationSystem } from "../world/ExplorationSystem";
import { World } from "./ecs/World";
import type { EngineEventMap, EngineLifecycleState } from "./EngineEvents";
import { EventBus } from "./EventBus";
import { FixedStepLoop } from "./FixedStepLoop";
import { InputManager } from "./input/InputManager";
import { KeyboardMouseAdapter } from "./input/KeyboardMouseAdapter";
import { RuntimeErrorReporter } from "./RuntimeErrorReporter";

export interface EngineAppMountTargets {
  readonly menuSettings?: SettingsStore;
  readonly canvasHost: HTMLElement;
  readonly uiHost: HTMLElement;
}

/**
 * Top-level AR0XIA Core, Rendering, Physics & Playable Character Coordinator (M1–M3).
 *
 * Preserves 100% of M1 (`?scene=calibration`) and M2 (`[V]` scenic vistas, `[T]` moods,
 * `[P]` presets) while orchestrating M3's Rapier SIMD PhysicsWorld, Playable Anime
 * Character, Skeletal Animation Controller, and Spring-Arm Third-Person Camera.
 */
export class EngineApp {
  public readonly config: EngineConfig;
  public readonly eventBus = new EventBus<EngineEventMap>();
  public readonly errorReporter: RuntimeErrorReporter;
  public readonly world = new World();
  public readonly assetManager: AssetManager;
  public readonly assetPipeline: EnvironmentAssetPipeline;
  public readonly inputManager: InputManager;
  public readonly rendererService: RendererService;

  public menu: MenuSystem | null = null;
  private menuSettings: SettingsStore;
  private menuFrameDt = 0;
  private menuTitleActive = false;
  private initialLivingSnapshot: LivingSnapshot | null = null;
  private returnToPause = false;
  private bindingsKey = "";
  private readonly loop: FixedStepLoop;
  private readonly keyboardMouseAdapter: KeyboardMouseAdapter;
  private readonly uiShell: UIShell;
  private readonly debugOverlay: PerfDebugOverlay;
  private readonly diagnosticCameraSystem: DiagnosticCameraSystem;

  private environmentScene: AnimeEnvironmentScene | null = null;
  private calibrationEnv: VerificationEnvironment | null = null;

  private physicsWorld: PhysicsWorld | null = null;
  private characterPhysics: CharacterPhysicsController | null = null;
  private characterController: CharacterControllerSystem | null = null;
  private characterVisualRig: CharacterVisualRig | null = null;
  private thirdPersonCamera: ThirdPersonCameraSystem | null = null;
  private explorationSystem: ExplorationSystem | null = null;

  // M5 Combat, Weapon, Targeting, Enemy AI, VFX & Audio Systems
  private healthService: HealthSystemService | null = null;
  private hitDetection: HitDetectionService | null = null;
  private weaponAttachment: WeaponVisualAttachment | null = null;
  private targetingSystem: TargetingSystem | null = null;
  private playerCombatSystem: PlayerCombatSystem | null = null;
  private enemySystem: EnemySystem | null = null;
  private regionalWorld: RegionalWorldSystem | null = null;
  private combatVfxSystem: CombatVfxSystem | null = null;
  private combatAudioService: CombatAudioService | null = null;
  private combatHud: CombatHud | null = null;
  private readonly uiHostElement: HTMLElement;
  private readonly focusProbe = { x: 0, y: 0, z: 0 };

  private readonly settingsStore = browserSettingsStore();
  private readonly clientSettings = this.settingsStore.load();
  private audioMuted = this.clientSettings?.muted ?? false;
  private resolutionScale = this.clientSettings?.resolutionScale ?? null;
  private rpg: RpgRuntime | null = null;
  private rpgInterface: RpgInterface | null = null;
  private rpgAudio: RpgFeedbackAudio | null = null;
  private rpgHudElapsed = 0;
  private livingWorld: LivingWorldEngine | null = null;
  private livingHud: LivingWorldHud | null = null;
  private livingDevTools: LivingWorldDevTools | null = null;
  private lifecycleState: EngineLifecycleState = "uninitialized";
  private currentPresetId: GraphicsPresetId;
  private currentMoodId: LightingMoodId;
  private currentCameraMode: CameraModeId;
  private detachVisibilityListener: (() => void) | null = null;

  public constructor(config: EngineConfig, targets: EngineAppMountTargets) {
    this.config = config;
    this.menuSettings = targets.menuSettings ?? new SettingsStore();
    this.uiHostElement = targets.uiHost;
    this.currentPresetId = config.initialPreset;
    this.currentMoodId = config.initialLightingMood;
    this.currentCameraMode = config.initialCameraMode;

    const initialPreset = GRAPHICS_PRESETS[this.currentPresetId];
    const initialMood = LIGHTING_MOODS[this.currentMoodId];
    const isCalibration = config.sceneMode === "calibration";

    this.errorReporter = new RuntimeErrorReporter(this.eventBus);
    this.assetManager = new AssetManager(this.eventBus);
    this.assetPipeline = new EnvironmentAssetPipeline(
      this.assetManager,
      this.eventBus,
      this.errorReporter,
    );
    this.inputManager = new InputManager(this.eventBus);
    this.keyboardMouseAdapter = new KeyboardMouseAdapter({
      requestPointerLockOnClick:
        !isCalibration && this.currentCameraMode === "third-person",
      onPointerLockChange: (locked) => {
        this.eventBus.emit("input:pointer-lock-changed", { locked });
      },
    });
    this.inputManager.registerAdapter(this.keyboardMouseAdapter);

    this.rendererService = new RendererService({
      container: targets.canvasHost,
      backendPreference: config.backendPreference,
      initialPreset,
      initialFovDeg: config.runtime.initialCameraFovDeg,
      enableShaderErrorChecks: config.development.enableShaderErrorChecks,
      eventBus: this.eventBus,
      errorReporter: this.errorReporter,
    });

    const viewpoints = isCalibration
      ? [DEFAULT_CALIBRATION_VIEWPOINT]
      : ENVIRONMENT_SCENIC_VIEWPOINTS;
    this.diagnosticCameraSystem = new DiagnosticCameraSystem(
      this.rendererService.camera,
      this.inputManager,
      viewpoints,
    );

    if (isCalibration) {
      this.calibrationEnv = new VerificationEnvironment(
        this.rendererService.scene,
        this.world,
        this.assetManager,
      );
    } else {
      this.environmentScene = new AnimeEnvironmentScene(
        this.rendererService.scene,
        this.world,
        this.assetManager,
        this.assetPipeline,
        initialPreset,
        initialMood,
        config.development.showEnvironmentGrid,
      );
      this.diagnosticCameraSystem.setGroundHeightSampler((x, z) =>
        this.environmentScene!.heightfield.sampleHeight(x, z),
      );
    }

    const initialGridOn = isCalibration
      ? config.development.showReferenceGrid
      : config.development.showEnvironmentGrid;

    this.uiShell = new UIShell(
      targets.uiHost,
      this.eventBus,
      this.currentCameraMode,
      initialPreset,
      initialMood,
      this.diagnosticCameraSystem.currentViewpoint.label,
      initialGridOn,
      config.development.debugOverlayVisible,
      {
        onToggleCameraMode: () => this.toggleCameraMode(),
        onCyclePreset: () => this.cycleGraphicsPreset(),
        onCycleLighting: () => this.cycleLightingMood(),
        onCycleViewpoint: () => this.cycleCameraViewpoint(),
        onToggleGrid: () => this.toggleReferenceGrid(),
        onResetCharacterOrCamera: () => this.resetCharacterOrCamera(),
        onToggleDebug: () => this.toggleDebugOverlay(),
      },
    );

    this.debugOverlay = new PerfDebugOverlay(
      this.uiShell.topRightSlot,
      config.development.debugOverlayVisible,
      {
        getLoopMetrics: () => this.loop.getMetricsSnapshot(),
        getRenderDiagnostics: () => this.rendererService.getDiagnostics(),
        getAssetDiagnostics: () => this.assetManager.getDiagnostics(),
        getVegetationStats: () =>
          this.environmentScene
            ? this.environmentScene.getVegetationStats()
            : { activeGrassInstances: 0, activeTreeInstances: 0 },
        getCharacterTelemetry: () => {
          if (!this.characterController || !this.physicsWorld) return null;
          const st = this.characterController.getStateSnapshot();
          return {
            stateLabel: st?.state ?? "idle",
            planarSpeedMps: st?.planarSpeedMps ?? 0,
            grounded: st?.grounded ?? true,
            activeClip:
              this.characterVisualRig?.animationController?.activeClipName ??
              "none",
            cameraMode:
              this.currentCameraMode === "third-person" ? "3P" : "FREE",
            cameraDistM: this.thirdPersonCamera?.activeDistanceM ?? 0,
            physicsStepMs: this.physicsWorld.lastStepMs,
            colliderCount: this.physicsWorld.colliderCount,
          };
        },
        getRegionSummary: () => {
          if (!this.explorationSystem || !this.environmentScene) return null;
          const exp = this.explorationSystem.getSnapshot();
          const audio = this.environmentScene.audioPrep.getDominantCategory();
          return `[${exp.currentChunkKey}] ${exp.attunedCount}/${exp.totalLandmarks} · ${audio}`;
        },
        getLivingSummary: () => {
          if (!this.livingWorld) return null;
          const d = this.livingWorld.getDiagnostics();
          return `${d.hour.toFixed(1)}h ${d.weather} · ${d.activeNpcs} NPC / ${d.activeWildlife} wild · ${d.loadedVisuals} vis · ${d.stepMs.toFixed(2)}ms`;
        },
        getCombatSummary: () => {
          if (!this.playerCombatSystem || !this.enemySystem) return null;
          const ct = this.playerCombatSystem.getTelemetry();
          const lockTag = this.targetingSystem?.isLockedOn ? "LOCK" : "FREE";
          return `HP ${ct.currentHealth}/${ct.maxHealth} · ${ct.activeMoveLabel} · ${lockTag} · ${this.enemySystem.activeLivingCount}/${this.enemySystem.totalSpawnedCount} foe`;
        },
        getLightingLabel: () => LIGHTING_MOODS[this.currentMoodId].id,
        getShadowSummary: () => {
          const preset = GRAPHICS_PRESETS[this.currentPresetId];
          return preset.shadowsEnabled ? `${preset.shadowMapSize}px` : "OFF";
        },
        getEntityCount: () => this.world.entityCount,
        getInputSnapshot: () => this.inputManager.state,
      },
    );

    this.loop = new FixedStepLoop(
      {
        fixedTimestepHz: config.runtime.fixedTimestepHz,
        maxSubSteps: config.runtime.maxSubSteps,
        maxFrameDeltaSec: config.runtime.maxFrameDeltaSec,
      },
      {
        onIdleUpdate: (dt) => {
          this.menuFrameDt = dt;
        },
        onPreUpdate: (frameDtSec) => {
          this.menuFrameDt = frameDtSec;
          const snap = this.inputManager.pollFrame();
          if (this.menuSettings.value.lockHold && !snap.lockOnHeld)
            this.targetingSystem?.clearLockOn();
          if (snap.toggleDebugJustPressed) {
            this.toggleDebugOverlay();
          }
          if (snap.toggleCameraModeJustPressed) {
            this.toggleCameraMode();
          }
          if (snap.cyclePresetJustPressed) {
            this.cycleGraphicsPreset();
          }
          if (snap.cycleLightingJustPressed) {
            this.cycleLightingMood();
          }
          if (snap.cycleViewpointJustPressed) {
            this.cycleCameraViewpoint();
          }
          if (snap.toggleGridJustPressed) {
            this.toggleReferenceGrid();
          }
          if (
            snap.resetCameraJustPressed &&
            this.currentCameraMode === "third-person"
          ) {
            this.resetCharacterOrCamera();
          }
          if (snap.fovStepDelta !== 0) {
            this.rendererService.setFov(
              this.rendererService.camera.fov + snap.fovStepDelta * 5,
            );
          }
          this.world.runPhase("preUpdate", frameDtSec, 0, 0);
        },
        onFixedUpdate: (fixedDtSec, tickCount) => {
          this.world.runPhase("fixedUpdate", fixedDtSec, 0, tickCount);
          this.eventBus.flush();
        },
        onPostUpdate: (frameDtSec, alpha) => {
          this.world.runPhase("postUpdate", frameDtSec, alpha, 0);
          this.livingHud?.update(
            frameDtSec,
            this.currentCameraMode === "third-person",
          );
          this.livingDevTools?.update(frameDtSec);
          this.rpgHudElapsed += frameDtSec;
          if (this.rpgHudElapsed >= 0.3) {
            this.rpgHudElapsed = 0;
            this.rpgInterface?.updateHud();
          }
          if (this.environmentScene) {
            if (
              this.currentCameraMode === "third-person" &&
              this.characterController
            ) {
              this.characterController.getInterpolatedFootPosition(
                this.focusProbe,
              );
              this.environmentScene.updatePlayerFocus(
                this.focusProbe.x,
                this.focusProbe.y,
                this.focusProbe.z,
              );
            } else {
              const camPos = this.rendererService.camera.position;
              this.environmentScene.updatePlayerFocus(
                camPos.x,
                camPos.y,
                camPos.z,
              );
            }
          }

          if (this.combatHud && this.currentCameraMode === "third-person") {
            const vp = this.rendererService.getDiagnostics().viewport;
            this.combatHud.update(
              frameDtSec,
              this.rendererService.camera,
              vp.cssWidth,
              vp.cssHeight,
              this.playerCombatSystem
                ? this.playerCombatSystem.getTelemetry()
                : null,
              [
                ...(this.enemySystem?.getHudSnapshots() ?? []),
                ...(this.regionalWorld?.getHudSnapshots() ?? []),
              ],
              this.targetingSystem
                ? this.targetingSystem.lockedTargetEntityId
                : null,
            );
          }
        },
        onRender: (alpha) => {
          this.menu?.update(this.menuFrameDt, performance.now());
          const camera = this.rendererService.camera;
          if (this.menuTitleActive)
            this.livingWorld?.updateMenuAtmosphere(
              this.menuFrameDt,
              camera.position.x,
              camera.position.y,
              camera.position.z,
            );
          this.environmentScene?.updateVegetationFocus(
            camera.position.x,
            camera.position.z,
          );
          this.world.runPhase("render", 0, alpha, 0);
          this.rendererService.renderFrame();
          this.debugOverlay.poll(performance.now());
        },
      },
    );
  }

  public get state(): EngineLifecycleState {
    return this.lifecycleState;
  }

  public async bootAndStart(): Promise<void> {
    if (this.lifecycleState !== "uninitialized") return;
    this.transitionState("booting");

    try {
      this.errorReporter.attachWindowListeners(window);
      this.uiShell.setBootStage("Initializing WebGPU / WebGL2 Renderer…", 0.14);
      await this.rendererService.init();
      this.rendererService.setResolutionScaleOverride(this.resolutionScale);

      if (this.rendererService.rawRenderer) {
        const initialPreset = GRAPHICS_PRESETS[this.currentPresetId];
        this.assetPipeline.attachRenderer(
          this.rendererService.rawRenderer,
          initialPreset.anisotropy,
        );
      }

      const canvas = this.rendererService.domElement ?? undefined;
      this.keyboardMouseAdapter.attach(window, canvas);
      this.world.registerSystem(this.diagnosticCameraSystem);

      const initialPreset = GRAPHICS_PRESETS[this.currentPresetId];
      const initialMood = LIGHTING_MOODS[this.currentMoodId];
      this.rendererService.setExposureMultiplier(
        initialMood.exposureMultiplier,
      );

      if (this.environmentScene) {
        this.uiShell.setBootStage(
          "Initializing Rapier SIMD Physics Engine…",
          0.28,
        );
        this.physicsWorld = await PhysicsWorld.create(-24.0);
        this.world.registerSystem(this.physicsWorld);

        this.uiShell.setBootStage(
          "Building Anime Environment & Colliders…",
          0.45,
        );
        await this.environmentScene.init(this.physicsWorld);

        this.uiShell.setBootStage("Loading Playable Anime Wayfarer Rig…", 0.68);
        await this.initPlayableCharacterSystems();
      } else if (this.calibrationEnv) {
        this.uiShell.setBootStage("Building M1 Calibration Scene…", 0.55);
        this.calibrationEnv.init(
          initialPreset,
          this.config.development.showReferenceGrid,
        );
      }

      this.applyCameraModeState();

      this.uiShell.setBootStage("Pre-compiling TSL Shaders…", 0.88);
      await this.rendererService.compileSceneAsync();
      this.attachVisibilityGuard();

      if (this.rpg && this.config.sceneMode !== "calibration") this.initMenu();
      await this.menu?.ready();
      await this.resume();
      this.debugOverlay.refreshNow();
      this.uiShell.markBootComplete();
    } catch (err) {
      this.transitionState("error");
      const record = this.errorReporter.report(
        "fatal",
        "EngineApp.bootAndStart",
        err,
      );
      this.uiShell.showFatalStartupError(record.message);
      throw err;
    }
  }

  public async pause(): Promise<void> {
    if (this.lifecycleState !== "running") return;
    this.loop.simulationPaused = true;
    this.loop.resetAccumulator();
    this.inputManager.resetAllStates();
    this.transitionState("paused");
  }

  public async resume(): Promise<void> {
    if (this.lifecycleState !== "booting" && this.lifecycleState !== "paused")
      return;
    this.loop.simulationPaused =
      this.inputManager.currentContext !== "gameplay";
    this.loop.resetAccumulator();
    this.loop.start();
    this.transitionState(this.loop.simulationPaused ? "paused" : "running");
    await this.rendererService.setAnimationLoop(this.loop.onAnimationFrame);
  }

  public setCameraMode(mode: CameraModeId): void {
    if (!this.thirdPersonCamera || this.config.sceneMode === "calibration") {
      this.currentCameraMode = "free-orbit";
      return;
    }
    if (this.currentCameraMode === mode) return;
    this.currentCameraMode = mode;
    this.applyCameraModeState();
    this.eventBus.emit("camera:mode-changed", { mode });
    this.debugOverlay.refreshNow();
  }

  public toggleCameraMode(): CameraModeId {
    const next: CameraModeId =
      this.currentCameraMode === "third-person" ? "free-orbit" : "third-person";
    this.setCameraMode(next);
    return this.currentCameraMode;
  }

  private saveClientSettings(): void {
    this.settingsStore.save({
      version: 1,
      preset: this.currentPresetId,
      muted: this.audioMuted,
      resolutionScale: this.resolutionScale,
    });
  }

  public setGraphicsPreset(presetId: GraphicsPresetId): void {
    this.currentPresetId = presetId;
    this.saveClientSettings();
    const preset = GRAPHICS_PRESETS[presetId];
    this.environmentScene?.applyGraphicsPreset(preset);
    this.calibrationEnv?.applyGraphicsPreset(preset);
    this.rendererService.applyGraphicsPreset(preset);
    this.debugOverlay.refreshNow();
  }

  public cycleGraphicsPreset(): GraphicsPresetId {
    const next = getNextGraphicsPreset(this.currentPresetId);
    this.setGraphicsPreset(next);
    return next;
  }

  public setLightingMood(moodId: LightingMoodId): void {
    this.currentMoodId = moodId;
    const mood = LIGHTING_MOODS[moodId];
    this.rendererService.setExposureMultiplier(mood.exposureMultiplier);
    this.environmentScene?.applyLightingMood(mood);
    this.livingWorld?.clock.setHour(
      { morning: 8, midday: 12, "golden-hour": 18, twilight: 20 }[mood.id],
    );
    this.eventBus.emit("config:lighting-changed", { mood });
    this.debugOverlay.refreshNow();
  }

  public cycleLightingMood(): LightingMoodId {
    const next = getNextLightingMood(this.currentMoodId);
    this.setLightingMood(next);
    return next;
  }

  public cycleCameraViewpoint(): string {
    if (this.currentCameraMode === "third-person" && this.environmentScene) {
      this.setCameraMode("free-orbit");
    }
    const vp = this.diagnosticCameraSystem.cycleViewpoint();
    this.eventBus.emit("camera:viewpoint-changed", {
      index: this.diagnosticCameraSystem.currentViewpointIndex,
      label: vp.label,
    });
    return vp.label;
  }

  public toggleReferenceGrid(): boolean {
    let next = false;
    if (this.environmentScene) {
      next = !this.environmentScene.isGridVisible;
      this.environmentScene.setGridVisible(next);
    } else if (this.calibrationEnv) {
      next = !this.calibrationEnv.isGridVisible;
      this.calibrationEnv.setGridVisible(next);
    }
    this.eventBus.emit("config:grid-toggled", { visible: next });
    return next;
  }

  public toggleDebugOverlay(): boolean {
    const next = !this.debugOverlay.isVisible;
    this.debugOverlay.setVisible(next);
    this.eventBus.emit("debug:toggled", { visible: next });
    return next;
  }

  public resetCharacterOrCamera(): void {
    if (
      this.currentCameraMode === "third-person" &&
      this.characterController &&
      this.thirdPersonCamera
    ) {
      this.characterController.respawnAtOrigin();
      this.playerCombatSystem?.resetAndRevive();
      this.targetingSystem?.clearLockOn();
      const tf = this.characterController.getTransformSnapshot();
      this.thirdPersonCamera.resetBehindYaw(tf?.currYawRad ?? 0);
      this.thirdPersonCamera.snapToTarget(
        wrapAnglePi((tf?.currYawRad ?? 0) + Math.PI),
        0.22,
      );
    } else {
      this.diagnosticCameraSystem.resetView();
    }
  }

  public getRuntimeInspectionSnapshot(): Record<string, unknown> {
    return {
      menu: this.menu?.diagnostics() ?? null,
      lifecycleState: this.lifecycleState,
      milestone: this.config.milestone,
      version: this.config.appVersion,
      sceneMode: this.config.sceneMode,
      cameraMode: this.currentCameraMode,
      lightingMood: this.currentMoodId,
      character: this.characterController
        ? {
            state: this.characterController.getStateSnapshot(),
            transform: this.characterController.getTransformSnapshot(),
            bones: this.characterVisualRig?.skeletonBoneCount ?? 0,
            clips:
              this.characterVisualRig?.animationController?.getResolvedClipMap() ??
              {},
            combat: this.playerCombatSystem?.getTelemetry() ?? null,
          }
        : null,
      enemies: this.enemySystem
        ? {
            living: this.enemySystem.activeLivingCount,
            total: this.enemySystem.totalSpawnedCount,
          }
        : null,
      livingWorld: this.livingWorld?.getDiagnostics() ?? null,
      regions: this.regionalWorld?.getDiagnostics() ?? null,
      rpg: this.rpg
        ? {
            level: this.rpg.service.progression.level,
            xp: this.rpg.service.state.xp,
            stats: this.rpg.service.stats,
            pinnedQuest: this.rpg.service.state.pinned,
            saveStatus: this.rpg.persistence.status,
          }
        : null,
      physics: this.physicsWorld
        ? {
            colliders: this.physicsWorld.colliderCount,
            lastStepMs: this.physicsWorld.lastStepMs,
          }
        : null,
      loop: this.loop.getMetricsSnapshot(),
      renderer: this.rendererService.getDiagnostics(),
      vegetation: this.environmentScene?.getVegetationStats() ?? null,
      assets: this.assetManager.getDiagnostics(),
      entities: this.world.entityCount,
      input: { ...this.inputManager.state },
      errors: this.errorReporter.getRecords(),
    };
  }

  public shutdown(): void {
    if (this.lifecycleState === "disposed") return;

    this.loop.stop();
    if (this.detachVisibilityListener) {
      this.detachVisibilityListener();
      this.detachVisibilityListener = null;
    }

    this.menu?.dispose();
    this.menu = null;
    this.rpgInterface?.dispose();
    this.rpgInterface = null;
    this.rpg?.dispose();
    this.rpg = null;
    this.rpgAudio?.dispose();
    this.rpgAudio = null;
    this.livingDevTools?.dispose();
    this.livingDevTools = null;
    this.livingHud?.dispose();
    this.livingHud = null;
    this.livingWorld?.dispose();
    this.livingWorld = null;
    if (import.meta.env.DEV && typeof window !== "undefined")
      delete (window as unknown as Record<string, unknown>)["__AR0XIA_DEV__"];
    this.combatHud?.dispose();
    this.combatHud = null;
    this.combatAudioService?.dispose();
    this.combatAudioService = null;
    this.combatVfxSystem?.dispose();
    this.combatVfxSystem = null;
    this.regionalWorld?.dispose();
    this.regionalWorld = null;
    this.enemySystem?.dispose();
    this.enemySystem = null;
    this.weaponAttachment?.dispose();
    this.weaponAttachment = null;
    this.playerCombatSystem = null;
    this.targetingSystem = null;
    this.hitDetection = null;
    this.healthService = null;

    if (this.characterPhysics && this.physicsWorld) {
      this.physicsWorld.unregisterHurtboxCollider(
        this.characterPhysics.collider,
      );
    }
    this.characterVisualRig?.dispose();
    this.characterVisualRig = null;
    this.characterController?.dispose();
    this.characterController = null;
    this.characterPhysics?.dispose();
    this.characterPhysics = null;
    this.thirdPersonCamera = null;

    this.environmentScene?.dispose();
    this.environmentScene = null;
    this.calibrationEnv?.dispose();
    this.calibrationEnv = null;

    this.physicsWorld?.dispose();
    this.physicsWorld = null;

    this.world.dispose();
    this.inputManager.dispose();
    this.debugOverlay.dispose();
    this.uiShell.dispose();
    this.rendererService.dispose();
    this.assetPipeline.dispose();
    this.assetManager.disposeAll();
    this.errorReporter.dispose();
    this.eventBus.clear();

    this.transitionState("disposed");
  }

  private async initPlayableCharacterSystems(): Promise<void> {
    if (!this.environmentScene || !this.physicsWorld) return;

    const spawn = this.environmentScene.spawnInfo;

    this.characterPhysics = this.physicsWorld.createCharacterController({
      footX: spawn.footX,
      footY: spawn.footY,
      footZ: spawn.footZ,
      radius: 0.32,
      totalHeight: 1.72,
    });
    // Settle initial physics world step so spatial query BVH includes all static colliders
    this.physicsWorld.stepManual(1 / 60);

    this.characterVisualRig = new CharacterVisualRig(
      this.assetManager,
      this.assetPipeline,
      this.environmentScene.materialLibrary,
    );
    await this.characterVisualRig.init(this.rendererService.scene);

    // Camera starts behind the character looking in the character's forward (+Z rotated by initialYawRad) direction
    const initialCameraYaw = wrapAnglePi(spawn.initialYawRad + Math.PI);

    this.characterController = new CharacterControllerSystem(
      this.world,
      this.inputManager,
      this.characterPhysics,
      this.eventBus,
      {
        spawnFootX: spawn.footX,
        spawnFootY: spawn.footY,
        spawnFootZ: spawn.footZ,
        spawnYawRad: spawn.initialYawRad,
        getCameraYawRad: () =>
          this.thirdPersonCamera
            ? this.thirdPersonCamera.yawRad
            : initialCameraYaw,
      },
    );

    const visualSyncSystem = new CharacterVisualSyncSystem(
      this.characterController.entityId,
      this.characterVisualRig,
    );

    this.thirdPersonCamera = new ThirdPersonCameraSystem(
      this.rendererService.camera,
      this.inputManager,
      this.characterController,
      this.physicsWorld,
      initialCameraYaw,
      0.22,
      {
        mouseSensitivity: this.config.runtime.mouseSensitivity,
        wheelZoomSensitivity: this.config.runtime.wheelZoomSensitivity,
      },
    );
    this.thirdPersonCamera.setGroundHeightSampler((x, z) =>
      this.environmentScene!.heightfield.sampleHeight(x, z),
    );

    // Sync initial visual pose before shader pre-compile
    this.characterVisualRig.syncTransformAndAnimation(
      spawn.footX,
      spawn.footY,
      spawn.footZ,
      spawn.initialYawRad,
      "idle",
      0,
      true,
      0,
    );

    this.world.registerSystem(this.characterController);
    this.world.registerSystem(visualSyncSystem);
    this.world.registerSystem(this.thirdPersonCamera);

    // M5: Register player hurtbox & initialize Weapon, Combat, Targeting, Enemy AI, VFX, Audio & Combat HUD
    this.physicsWorld.registerHurtboxCollider(
      this.characterPhysics.collider,
      this.characterController.entityId,
    );

    this.healthService = new HealthSystemService(this.world, this.eventBus);
    this.hitDetection = new HitDetectionService(
      this.world,
      this.physicsWorld,
      this.healthService,
      (targetEntityId, outcome, knockbackVx, knockbackVz) => {
        if (targetEntityId === this.characterController?.entityId) {
          this.playerCombatSystem?.notifyDamaged(
            outcome.causedStagger,
            outcome.causedDefeat,
            knockbackVx,
            knockbackVz,
          );
        } else {
          this.regionalWorld?.notifyDamaged(
            targetEntityId,
            outcome,
            knockbackVx,
            knockbackVz,
          );
          this.enemySystem?.notifyEnemyDamaged(
            targetEntityId,
            outcome,
            knockbackVx,
            knockbackVz,
          );
        }
      },
    );

    this.weaponAttachment = new WeaponVisualAttachment(
      this.assetManager,
      this.assetPipeline,
    );
    const bladeSocket =
      this.characterVisualRig.findBoneByName(
        DARK_NIGHT_SAMURAI_WEAPON.attachBoneName,
      ) ?? this.characterVisualRig.rootGroup;
    const bladeMaterial =
      this.environmentScene.materialLibrary.createAnimeCharacterMaterial(
        "m5:mat:astral-wayfarer-blade",
        { vertexColors: true, rimColorHex: 0x67e8f9 },
      );
    await this.weaponAttachment.equipToSocket(
      DARK_NIGHT_SAMURAI_WEAPON,
      bladeSocket,
      bladeMaterial,
    );
    this.characterVisualRig.setSwordCarry(
      true, this.weaponAttachment.socketGroup,
    );

    this.targetingSystem = new TargetingSystem(
      this.characterController.entityId,
      this.inputManager,
      this.physicsWorld,
      this.eventBus,
      this.thirdPersonCamera,
    );

    this.playerCombatSystem = new PlayerCombatSystem(
      this.world,
      this.inputManager,
      this.characterController,
      this.characterVisualRig,
      this.healthService,
      this.hitDetection,
      this.targetingSystem,
      this.eventBus,
    );

    this.uiShell.setBootStage("Awakening Hollow Aether Constructs…", 0.78);
    this.enemySystem = new EnemySystem(
      this.world,
      this.rendererService.scene,
      this.physicsWorld,
      this.environmentScene.heightfield,
      this.assetManager,
      this.assetPipeline,
      this.environmentScene.materialLibrary,
      this.healthService,
      this.hitDetection,
      this.eventBus,
      this.characterController.entityId,
    );
    await this.enemySystem.initSpawns();

    this.combatVfxSystem = new CombatVfxSystem(
      this.rendererService.scene,
      this.assetManager,
      this.eventBus,
    );
    this.combatAudioService = new CombatAudioService(this.eventBus);
    this.combatHud = new CombatHud(this.uiHostElement, this.eventBus);

    this.world.registerSystem(this.playerCombatSystem);
    this.world.registerSystem(this.enemySystem);
    this.world.registerSystem(this.enemySystem.renderSyncSystem);
    this.world.registerSystem(this.targetingSystem);
    this.world.registerSystem(this.combatVfxSystem);

    this.livingWorld = new LivingWorldEngine({
      scene: this.rendererService.scene,
      world: this.world,
      assets: this.assetManager,
      pipeline: this.assetPipeline,
      physics: this.physicsWorld,
      environment: this.environmentScene,
      input: this.inputManager,
      bus: this.eventBus,
      getViewYaw: () => this.thirdPersonCamera?.yawRad ?? 0,
      getPlayer: (out) => {
        if (!this.characterController) return false;
        this.characterController.getInterpolatedFootPosition(out);
        return true;
      },
    });
    this.initialLivingSnapshot = this.livingWorld.snapshot();
    this.initialLivingSnapshot.elapsedDays = 0.75;
    await this.livingWorld.init();
    if (this.livingWorld.persistence.status !== "restored")
      this.livingWorld.clock.setHour(18);
    this.world.registerSystem(this.livingWorld);
    this.world.registerSystem(this.livingWorld.renderSystem);
    this.livingHud = new LivingWorldHud(this.uiHostElement, this.eventBus);
    if (import.meta.env.DEV) {
      const teleport = (x: number, z: number) => {
        this.regionalWorld?.ensureAt(x, z);
        const y = this.environmentScene!.heightfield.sampleHeight(x, z) + 0.08;
        this.characterController?.teleportTo(x, y, z);
        this.thirdPersonCamera?.snapToTarget(0, 0.3);
      };
      this.livingDevTools = new LivingWorldDevTools(
        this.uiHostElement,
        this.livingWorld,
        teleport,
      );
      (window as unknown as Record<string, unknown>)["__AR0XIA_DEV__"] = {
        living: this.livingWorld,
        teleport,
        diagnostics: () => this.getRuntimeInspectionSnapshot(),
        player: () => this.characterController?.getTransformSnapshot(),
        combat: () => this.playerCombatSystem?.getTelemetry(),
      };
    }

    this.explorationSystem = new ExplorationSystem(
      this.environmentScene.heightfield,
      this.inputManager,
      this.eventBus,
      (out) => {
        if (!this.characterController) return false;
        this.characterController.getInterpolatedFootPosition(out);
        return true;
      },
      (landmarkId) => {
        this.environmentScene?.markLandmarkAttuned(landmarkId);
        this.regionalWorld?.markDiscovered(landmarkId);
      },
      () =>
        this.livingWorld?.nearbyNpcId !== null &&
        this.livingWorld?.nearbyNpcId !== undefined,
    );
    this.world.registerSystem(this.explorationSystem);
    const playerId = this.characterController.entityId;
    this.rpg = new RpgRuntime(this.eventBus, {
      position: () => {
        const tf = this.characterController?.getTransformSnapshot();
        return { x: tf?.currX ?? 0, z: tf?.currZ ?? 0 };
      },
      teleport: (x, z) => {
        this.regionalWorld?.ensureAt(x, z);
        const y = this.environmentScene!.heightfield.sampleHeight(x, z) + 0.12;
        this.characterController?.teleportTo(x, y, z);
        this.thirdPersonCamera?.snapToTarget(0, 0.3);
      },
      applyStats: (stats, weaponId) => {
        const hp = this.world.getComponent(playerId, HealthComponent);
        if (hp) {
          hp.maxHealth = stats.maxHealth;
          hp.currentHealth = Math.min(hp.currentHealth, hp.maxHealth);
          const reduction = stats.defense / (100 + stats.defense);
          hp.resistances = {
            physical: reduction,
            aether: reduction,
            resonance: reduction,
          };
          this.eventBus.emit("combat:health-changed", {
            entityId: playerId,
            faction: "player",
            currentHealth: hp.currentHealth,
            maxHealth: hp.maxHealth,
          });
        }
        this.playerCombatSystem?.setWeapon({
          ...DARK_NIGHT_SAMURAI_WEAPON,
          id: weaponId ?? "unarmed",
          displayName: weaponId ? ITEMS[weaponId]!.name : "Unarmed",
          baseAttackPower: stats.attack,
        });
        if (this.weaponAttachment) {
          this.weaponAttachment.socketGroup.visible = !!weaponId;
          this.characterVisualRig?.setSwordCarry(
            !!weaponId, this.weaponAttachment.socketGroup,
          );
          this.weaponAttachment.socketGroup.scale.setScalar(
            weaponId === "needle" ? 1.08 : 1,
          );
        }
      },
      heal: (amount) => {
        const hp = this.world.getComponent(playerId, HealthComponent);
        if (!hp || hp.defeated || hp.currentHealth >= hp.maxHealth)
          return false;
        hp.currentHealth = Math.min(hp.maxHealth, hp.currentHealth + amount);
        this.eventBus.emit("combat:health-changed", {
          entityId: playerId,
          faction: "player",
          currentHealth: hp.currentHealth,
          maxHealth: hp.maxHealth,
        });
        return true;
      },
      enemyKey: (id) => {
        return (
          this.enemySystem?.getSpawnId(id) ??
          this.regionalWorld?.enemyKey(id) ??
          null
        );
      },
      activeEvents: () =>
        this.livingWorld?.events.records
          .filter((e) => e.status === "active")
          .map((e) => e.id) ?? [],
    });
    this.regionalWorld = new RegionalWorldSystem({
      sceneryKit: this.environmentScene.sceneryKit,
      scene: this.rendererService.scene,
      assets: this.assetManager,
      physics: this.physicsWorld,
      terrain: this.environmentScene.heightfield,
      streaming: this.livingWorld.streaming,
      position: () => this.rpg!.ports.position(),
      transition: (fromRegionId, toRegionId) =>
        this.eventBus.emit("world:region-transition", {
          fromRegionId,
          toRegionId,
        }),
      wind: () => this.livingWorld?.weather.current.wind ?? 0.2,
      quality: () => this.rendererService.preset.id,
      isDiscovered: (id) => this.rpg!.service.state.discoveries.includes(id),
      discoverRegion: (id) => {
        const key = `region:${id}`,
          service = this.rpg!.service;
        if (!service.state.discoveries.includes(key)) {
          service.state.discoveries.push(key);
          service.changed();
        }
      },
      enemyPlacements: (regionId) =>
        (REGIONAL_ENEMIES[regionId] ?? []).filter(
          (spawn) =>
            spawn.spawnId !== "nacre-warden" ||
            !this.rpg!.service.state.claimed.includes("boss:nacre-warden"),
        ),
      makeEnemies: () => {
        const library = new MaterialLibrary(
          this.assetManager,
          this.assetPipeline,
        );
        const enemies = new EnemySystem(
          this.world,
          this.rendererService.scene,
          this.physicsWorld!,
          this.environmentScene!.heightfield,
          this.assetManager,
          this.assetPipeline,
          library,
          this.healthService!,
          this.hitDetection!,
          this.eventBus,
          playerId,
          true,
        );
        return enemies;
      },
    });
    this.rpg.persistence.setSavingEnabled(false);
    this.livingWorld.savingEnabled = false;
    await this.rpg.load();
    // RPG equipment/level sets the final max HP after the base combat body.
    // Start each loaded journey full, not at the old 120 HP out of 240+.
    this.healthService?.reviveFullHealth(playerId);
    const regionalPosition = this.rpg.ports.position();
    this.regionalWorld.ensureAt(regionalPosition.x, regionalPosition.z);
    this.world.registerSystem(this.regionalWorld);
    this.world.registerSystem(this.regionalWorld.fixedSystem);
    this.world.registerSystem(this.regionalWorld.renderSystem);
    this.explorationSystem.restoreAttuned(this.rpg.service.state.discoveries);
    this.world.registerSystem(this.rpg);
    this.rpgAudio = new RpgFeedbackAudio(this.eventBus);
    this.rpgAudio.muted = this.audioMuted;
    this.combatAudioService?.setMuted(this.audioMuted);
    this.livingWorld.ambience.setMuted(this.audioMuted);
    const characterPreview = new CharacterPreview(
      this.rendererService.scene,
      this.rendererService.camera,
      this.characterVisualRig.rootGroup,
      () => this.rendererService.renderFrame(),
    );
    this.rpgInterface = new RpgInterface(
      this.uiHostElement,
      this.eventBus,
      this.inputManager,
      this.rpg,
      {
        navigate: (page, source) => {
          if (!this.menu) return false;
          if (page === "menu") {
            if (source === "shortcut" && this.rpgInterface?.currentPage)
              return false;
            this.rpgInterface?.close();
            this.menu.pause();
            return true;
          }
          if (page === "settings" || page === "title") {
            this.rpgInterface?.close();
            if (this.menu.state === "Playing") this.menu.pause();
            this.menu.go(page === "title" ? "Title" : "Settings");
            return true;
          }
          return this.menu.state !== "Playing";
        },
        pause: () => {
          void this.pause();
        },
        resume: () => {
          if (this.returnToPause && this.menu?.state === "Playing") {
            this.returnToPause = false;
            this.menu.pause();
          } else void this.resume();
        },
        isRunning: () => this.state === "running",
        quality: () => this.currentPresetId,
        cycleQuality: () => this.cycleGraphicsPreset(),
        muted: () => this.audioMuted,
        settingsStatus: () => this.settingsStore.status,
        scale: () => this.resolutionScale,
        setScale: (scale) => {
          this.resolutionScale = scale;
          this.rendererService.setResolutionScaleOverride(scale);
          this.saveClientSettings();
        },
        mute: (muted) => {
          this.audioMuted = muted;
          this.saveClientSettings();
          this.combatAudioService?.setMuted(muted);
          this.livingWorld?.ambience.setMuted(muted);
          if (this.rpgAudio) this.rpgAudio.muted = muted;
        },
        previewCharacter: (active) => characterPreview.setActive(active),
        npcPosition: (id) => {
          const actor = this.livingWorld?.actors.actors.find(
            (a) => a.def.id === id,
          );
          return actor ? { x: actor.record.x, z: actor.record.z } : null;
        },
      },
    );
  }

  private initMenu(): void {
    const runtime = this.rpg;
    if (!runtime) return;
    this.menu = new MenuSystem(
      this.uiHostElement,
      this.eventBus,
      this.inputManager,
      this.menuSettings,
      runtime,
      {
        pause: () => {
          void this.pause();
        },
        resume: () => {
          void this.resume();
        },
        applySettings: (s) => this.applyMenuSettings(s),
        gameplayPage: (page) => {
          this.menu?.go("Playing");
          this.returnToPause = true;
          this.rpgInterface?.open(page);
        },
        summary: () => {
          const p = runtime.ports.position(),
            q = runtime.service.state.pinned;
          return {
            region: regionAt(p.x, p.z)?.name ?? "Aurelia Resonance Basin",
            hour: this.livingWorld?.clock.hour ?? 18,
            weather: this.livingWorld?.weather.target ?? "clear",
            quest: q
              ? (QUEST_BY_ID[q]?.title ?? "The Unsent Season")
              : "Find Mira in Windchime Hamlet",
          };
        },
        backend: () => this.rendererService.getDiagnostics().activeBackend,
        canvas: () => {
          this.rendererService.renderFrame();
          return this.rendererService.domElement;
        },
        save: async () => {
          runtime.persistence.setSavingEnabled(true);
          if (this.livingWorld) this.livingWorld.savingEnabled = true;
          runtime.checkpoint();
          await runtime.persistence.flush();
          if (!runtime.persistence.status.includes("saved"))
            throw new Error(runtime.persistence.status);
          await this.livingWorld?.save();
          if (this.livingWorld?.persistence.status === "save-error")
            throw new Error(
              "World checkpoint failed • progress is still in memory",
            );
        },
        load: async (value) => {
          await this.restartForMenu(async (repo) => {
            await repo.importJSON(
              JSON.stringify({ ...value, thumbnail: null }),
            );
            await repo.capture(value);
          });
        },
        newJourney: (keep) =>
          this.restartForMenu(async (repo) => {
            await repo.wipe(keep);
            await repo.seed(freshRpgState(), this.initialLivingSnapshot);
          }),
        importJourney: async (text) => {
          const repo = new SaveRepository();
          try {
            repo.validateImport(text);
          } finally {
            repo.dispose();
          }
          await this.restartForMenu(async (r) => r.importJSON(text));
        },
        title: (active) => {
          if (this.menuTitleActive === active) return;
          this.menuTitleActive = active;
          runtime.persistence.setSavingEnabled(!active);
          if (this.livingWorld) this.livingWorld.savingEnabled = !active;
          if (!active) {
            this.thirdPersonCamera?.snapToTarget(
              this.thirdPersonCamera.yawRad,
              0.22,
            );
          }
        },
      },
      this.rendererService.camera,
    );
  }
  /** Flush and detach old autosaves before replacing checkpoints; never race pagehide. */
  private async restartForMenu(
    operation: (repo: SaveRepository) => Promise<void>,
  ): Promise<void> {
    const rpg = this.rpg,
      living = this.livingWorld;
    if (!rpg) return;
    await rpg.persistence.flush();
    await living?.save();
    this.shutdown();
    await rpg.persistence.flush();
    const repo = new SaveRepository();
    try {
      await operation(repo);
    } catch (error) {
      // A storage error after teardown must not leave a permanently blank disposed app.
      try {
        sessionStorage.removeItem("ar0xia-menu-resume");
        sessionStorage.setItem(
          "ar0xia-menu-error",
          `Checkpoint replacement failed: ${String(error)}. The best available local checkpoint was restored.`,
        );
      } catch {
        /* Storage may be denied too; the main menu still recovers. */
      }
      location.reload();
      return;
    } finally {
      repo.dispose();
    }
    try {
      sessionStorage.setItem("ar0xia-menu-resume", "1");
    } catch {
      /* Reload returns to the main menu if session storage is denied. */
    }
    location.reload();
  }
  private applyMenuSettings(s: MenuSettings): void {
    if (this.currentPresetId !== s.preset) this.setGraphicsPreset(s.preset);
    if (this.resolutionScale !== s.resolutionScale) {
      this.resolutionScale = s.resolutionScale;
      this.rendererService.setResolutionScaleOverride(s.resolutionScale);
    }
    if (this.rendererService.camera.fov !== s.fov)
      this.rendererService.setFov(s.fov);
    this.loop.fpsCap = s.fpsCap;
    this.debugOverlay.setVisible(s.diagnostics);
    this.audioMuted = s.muted;
    this.combatAudioService?.setMuted(s.muted);
    if (this.combatAudioService)
      this.combatAudioService.volume = s.master * s.sfx;
    if (this.rpgAudio) {
      this.rpgAudio.muted = s.muted;
      this.rpgAudio.volume = s.master * s.ui;
    }
    if (this.livingWorld) {
      this.livingWorld.ambience.setMuted(s.muted);
      this.livingWorld.ambience.volume = s.master * s.ambience;
      this.livingWorld.clock.dayDurationSec = s.dayMinutes * 60;
    }
    this.thirdPersonCamera?.setSensitivity(s.sensitivity);
    this.keyboardMouseAdapter.invertY = s.invertY;
    this.keyboardMouseAdapter.holdWalkKey = s.walkHold;
    const key = JSON.stringify(s.bindings);
    if (key !== this.bindingsKey) {
      this.bindingsKey = key;
      this.inputManager.setKeyBindings(s.bindings);
    }
    this.saveClientSettings();
  }

  private applyCameraModeState(): void {
    const isThirdPerson =
      this.currentCameraMode === "third-person" &&
      this.thirdPersonCamera !== null &&
      this.characterController !== null;

    this.characterController?.setEnabled(isThirdPerson);
    this.thirdPersonCamera?.setEnabled(isThirdPerson);
    this.combatHud?.setVisible(isThirdPerson);
    if (this.livingWorld) this.livingWorld.enabled = isThirdPerson;
    this.diagnosticCameraSystem.setEnabled(!isThirdPerson);
    this.keyboardMouseAdapter.setPointerLockOnClick(isThirdPerson);

    if (
      !isThirdPerson &&
      typeof document !== "undefined" &&
      document.pointerLockElement !== null &&
      typeof document.exitPointerLock === "function"
    ) {
      document.exitPointerLock();
    }
  }

  private attachVisibilityGuard(): void {
    if (!this.config.runtime.pauseOnHidden || typeof document === "undefined")
      return;

    const onVisibilityChange = (): void => {
      if (document.hidden) {
        void this.pause();
      } else if (
        this.lifecycleState === "paused" &&
        this.inputManager.currentContext === "gameplay"
      ) {
        void this.resume();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    this.detachVisibilityListener = () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }

  private transitionState(next: EngineLifecycleState): void {
    const previous = this.lifecycleState;
    if (previous === next) return;
    this.lifecycleState = next;
    if (next !== "disposed") {
      this.eventBus.emit("engine:lifecycle", { previous, current: next });
    }
  }
}
