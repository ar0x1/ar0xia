import { acesFilmicToneMapping, saturation, uniform } from "three/tsl";
import * as THREE from "three/webgpu";
import type {
  ActiveRenderBackend,
  GraphicsPresetConfig,
  RenderBackendPreference,
} from "../config/EngineConfig";
import type { EngineEventMap, ViewportMetrics } from "../core/EngineEvents";
import type { EventBus } from "../core/EventBus";
import type { RuntimeErrorReporter } from "../core/RuntimeErrorReporter";

export interface RenderDiagnosticsSnapshot {
  readonly activeBackend: ActiveRenderBackend;
  readonly presetId: string;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly lines: number;
  readonly geometries: number;
  readonly textures: number;
  readonly programs: number;
  readonly gpuMemoryBytes: number;
  readonly viewport: ViewportMetrics;
}

export interface RendererServiceOptions {
  readonly container: HTMLElement;
  readonly backendPreference: RenderBackendPreference;
  readonly initialPreset: GraphicsPresetConfig;
  readonly initialFovDeg?: number;
  readonly enableShaderErrorChecks: boolean;
  readonly eventBus: EventBus<EngineEventMap>;
  readonly errorReporter: RuntimeErrorReporter;
}

/**
 * Encapsulates Three.js WebGPURenderer (with automatic and defensive WebGL2 fallback),
 * main Scene, configurable PerspectiveCamera, resolution-aware DPI management,
 * TSL anime color-graded tone mapping, and per-frame rendering diagnostics.
 */
export class RendererService {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private renderer: THREE.WebGPURenderer | null = null;
  private activeBackend: ActiveRenderBackend = "webgl2";
  private usedFallback = false;
  private currentPreset: GraphicsPresetConfig;
  private exposureMultiplier = 1.0;
  private resolutionScaleOverride: number | null = null;

  private readonly saturationUniform = uniform(1.12);
  private readonly container: HTMLElement;
  private readonly backendPreference: RenderBackendPreference;
  private readonly enableShaderErrorChecks: boolean;
  private readonly eventBus: EventBus<EngineEventMap>;
  private readonly errorReporter: RuntimeErrorReporter;

  private resizeObserver: ResizeObserver | null = null;
  private detachWindowResize: (() => void) | null = null;
  private initialized = false;
  private disposed = false;

  private viewportMetrics: ViewportMetrics;

  private readonly diagnosticsOut: {
    activeBackend: ActiveRenderBackend;
    presetId: string;
    drawCalls: number;
    triangles: number;
    lines: number;
    geometries: number;
    textures: number;
    programs: number;
    gpuMemoryBytes: number;
    viewport: ViewportMetrics;
  };

  public constructor(options: RendererServiceOptions) {
    this.container = options.container;
    this.backendPreference = options.backendPreference;
    this.currentPreset = options.initialPreset;
    this.enableShaderErrorChecks = options.enableShaderErrorChecks;
    this.eventBus = options.eventBus;
    this.errorReporter = options.errorReporter;

    const initialFov = Math.max(38, Math.min(85, options.initialFovDeg ?? 55));
    this.saturationUniform.value = options.initialPreset.colorGradingSaturation;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      initialFov,
      16 / 9,
      0.3,
      options.initialPreset.cameraFar,
    );
    this.camera.position.set(28, 16, 42);
    this.camera.lookAt(0, 3, 0);

    this.viewportMetrics = {
      cssWidth: 1,
      cssHeight: 1,
      pixelRatio: 1,
      resolutionScale: options.initialPreset.resolutionScale,
      renderWidth: 1,
      renderHeight: 1,
      fovDeg: initialFov,
    };

    this.diagnosticsOut = {
      activeBackend: "webgl2",
      presetId: options.initialPreset.id,
      drawCalls: 0,
      triangles: 0,
      lines: 0,
      geometries: 0,
      textures: 0,
      programs: 0,
      gpuMemoryBytes: 0,
      viewport: this.viewportMetrics,
    };
  }

  public get isInitialized(): boolean {
    return this.initialized && !this.disposed;
  }

  public get backend(): ActiveRenderBackend {
    return this.activeBackend;
  }

  public get preset(): GraphicsPresetConfig {
    return this.currentPreset;
  }

  public get viewport(): ViewportMetrics {
    return this.viewportMetrics;
  }

  public get domElement(): HTMLCanvasElement | null {
    return this.renderer ? this.renderer.domElement : null;
  }

  public get rawRenderer(): THREE.WebGPURenderer | null {
    return this.renderer;
  }

  public async init(): Promise<void> {
    if (this.disposed) {
      throw new Error("Cannot initialize a disposed RendererService.");
    }
    if (this.initialized) return;

    const forceWebGLInitially = this.backendPreference === "webgl2";

    try {
      this.renderer = await this.createAndInitRenderer(forceWebGLInitially);
    } catch (primaryError) {
      if (!forceWebGLInitially) {
        this.usedFallback = true;
        this.errorReporter.report(
          "warning",
          "RendererService",
          `Primary WebGPU initialization failed (${
            primaryError instanceof Error
              ? primaryError.message
              : String(primaryError)
          }); retrying with explicit WebGL2 fallback.`,
        );
        this.renderer = await this.createAndInitRenderer(true);
      } else {
        throw primaryError;
      }
    }

    const backendObj = this.renderer.backend as unknown as {
      isWebGPUBackend?: boolean;
      isWebGLBackend?: boolean;
    };
    this.activeBackend =
      backendObj.isWebGPUBackend === true ? "webgpu" : "webgl2";
    if (this.backendPreference === "auto" && this.activeBackend === "webgl2") {
      this.usedFallback = true;
    }

    this.configureRendererDefaults(this.renderer, this.currentPreset);

    const canvas = this.renderer.domElement;
    canvas.className = "ar0xia-viewport-canvas";
    canvas.tabIndex = 0;
    this.container.replaceChildren(canvas);

    this.updateViewportSize(false);
    this.attachResizeHandlers();

    this.initialized = true;
    this.diagnosticsOut.activeBackend = this.activeBackend;

    this.eventBus.emit("renderer:ready", {
      activeBackend: this.activeBackend,
      requestedBackend: this.backendPreference,
      usedFallback: this.usedFallback,
      viewport: this.viewportMetrics,
    });
  }

  public async compileSceneAsync(): Promise<void> {
    if (!this.renderer || !this.initialized) return;
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch (err) {
      this.errorReporter.report(
        "warning",
        "RendererService.compileAsync",
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  public async setAnimationLoop(
    callback: ((timestampMs: number) => void) | null,
  ): Promise<void> {
    if (!this.renderer) return;
    await this.renderer.setAnimationLoop(callback);
  }

  public renderFrame(): void {
    if (!this.renderer || !this.initialized || this.disposed) return;

    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);

    const renderInfo = this.renderer.info.render;
    const memoryInfo = this.renderer.info.memory;

    this.diagnosticsOut.activeBackend = this.activeBackend;
    this.diagnosticsOut.presetId = this.currentPreset.id;
    this.diagnosticsOut.drawCalls = renderInfo.drawCalls;
    this.diagnosticsOut.triangles = renderInfo.triangles;
    this.diagnosticsOut.lines = renderInfo.lines;
    this.diagnosticsOut.geometries = memoryInfo.geometries;
    this.diagnosticsOut.textures = memoryInfo.textures;
    this.diagnosticsOut.programs = memoryInfo.programs;
    this.diagnosticsOut.gpuMemoryBytes = memoryInfo.total;
    this.diagnosticsOut.viewport = this.viewportMetrics;
  }

  public setFov(fovDeg: number): number {
    const clamped = Math.max(38, Math.min(85, Math.round(fovDeg)));
    if (this.camera.fov !== clamped) {
      this.camera.fov = clamped;
      this.camera.updateProjectionMatrix();
      this.viewportMetrics = {
        ...this.viewportMetrics,
        fovDeg: clamped,
      };
      this.diagnosticsOut.viewport = this.viewportMetrics;
      this.eventBus.emit("config:fov-changed", { fovDeg: clamped });
    }
    return clamped;
  }

  public setExposureMultiplier(multiplier: number): void {
    this.exposureMultiplier = Math.max(0.4, Math.min(2.2, multiplier));
    if (this.renderer) {
      this.renderer.toneMappingExposure =
        this.currentPreset.toneMappingExposure * this.exposureMultiplier;
    }
  }

  public setResolutionScaleOverride(scale: number | null): void {
    this.resolutionScaleOverride =
      scale === null ? null : Math.max(0.5, Math.min(1.25, scale));
    this.updateViewportSize(true);
  }

  public applyGraphicsPreset(preset: GraphicsPresetConfig): void {
    this.currentPreset = preset;
    this.saturationUniform.value = preset.colorGradingSaturation;
    this.camera.far = preset.cameraFar;
    this.camera.updateProjectionMatrix();

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = preset.fogDensity;
    }

    if (this.renderer) {
      this.renderer.toneMappingExposure =
        preset.toneMappingExposure * this.exposureMultiplier;
      this.renderer.shadowMap.enabled = preset.shadowsEnabled;
      this.updateViewportSize(true);
    }

    this.eventBus.emit("config:preset-changed", { preset });
  }

  public updateViewportSize(emitEvent: boolean = true): void {
    if (!this.renderer) return;

    const rect = this.container.getBoundingClientRect();
    const cssWidth = Math.max(
      1,
      Math.floor(rect.width || window.innerWidth || 1),
    );
    const cssHeight = Math.max(
      1,
      Math.floor(rect.height || window.innerHeight || 1),
    );
    const deviceDpr =
      typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const clampedDpr = Math.min(
      Math.max(1, deviceDpr),
      this.currentPreset.maxPixelRatio,
    );
    const resScale =
      this.resolutionScaleOverride ?? this.currentPreset.resolutionScale;
    const effectiveRatio = Math.max(0.5, clampedDpr * resScale);

    this.renderer.setPixelRatio(effectiveRatio);
    this.renderer.setSize(cssWidth, cssHeight, true);

    this.camera.aspect = cssWidth / cssHeight;
    this.camera.updateProjectionMatrix();

    this.viewportMetrics = {
      cssWidth,
      cssHeight,
      pixelRatio: clampedDpr,
      resolutionScale: resScale,
      renderWidth: Math.max(1, Math.round(cssWidth * effectiveRatio)),
      renderHeight: Math.max(1, Math.round(cssHeight * effectiveRatio)),
      fovDeg: this.camera.fov,
    };
    this.diagnosticsOut.viewport = this.viewportMetrics;

    if (emitEvent) {
      this.eventBus.emit("renderer:resize", this.viewportMetrics);
    }
  }

  public getDiagnostics(): RenderDiagnosticsSnapshot {
    return this.diagnosticsOut;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.initialized = false;

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.detachWindowResize) {
      this.detachWindowResize();
      this.detachWindowResize = null;
    }

    if (this.renderer) {
      void this.renderer.setAnimationLoop(null);
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }

    this.scene.clear();
  }

  private async createAndInitRenderer(
    forceWebGL: boolean,
  ): Promise<THREE.WebGPURenderer> {
    const instance = new THREE.WebGPURenderer({
      antialias: this.currentPreset.antialias,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: "high-performance",
      forceWebGL,
    });

    instance.info.autoReset = false;

    instance.onDeviceLost = (info) => {
      const msg = `GPU device lost (${info.api}): ${info.message || info.reason || "unknown reason"}`;
      this.errorReporter.report("fatal", "RendererService.onDeviceLost", msg);
      this.eventBus.emit("renderer:device-lost", {
        api: info.api,
        message: msg,
      });
    };

    instance.onError = (errorMessage) => {
      this.errorReporter.report(
        "error",
        "RendererService.onError",
        errorMessage,
      );
    };

    try {
      await instance.init();
      return instance;
    } catch (error) {
      instance.dispose();
      throw error;
    }
  }

  private configureRendererDefaults(
    renderer: THREE.WebGPURenderer,
    preset: GraphicsPresetConfig,
  ): void {
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Register zero-extra-pass Anime Color Grading + ACES Filmic ToneMapping via TSL.
    renderer.library.addToneMapping((col, exposure) => {
      const mapped = acesFilmicToneMapping(col, exposure);
      return saturation(mapped, this.saturationUniform);
    }, THREE.CustomToneMapping);

    renderer.toneMapping = THREE.CustomToneMapping;
    renderer.toneMappingExposure =
      preset.toneMappingExposure * this.exposureMultiplier;
    renderer.shadowMap.enabled = preset.shadowsEnabled;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.debug.checkShaderErrors = this.enableShaderErrorChecks;
  }

  private attachResizeHandlers(): void {
    const onResize = (): void => {
      this.updateViewportSize(true);
    };

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        onResize();
      });
      this.resizeObserver.observe(this.container);
    }

    window.addEventListener("resize", onResize);
    this.detachWindowResize = () => {
      window.removeEventListener("resize", onResize);
    };
  }
}
