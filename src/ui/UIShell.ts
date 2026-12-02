import { LoadingProgress } from "./LoadingProgress";
import type {
  CameraModeId,
  GraphicsPresetConfig,
  LightingMoodConfig,
} from "../config/EngineConfig";
import type { EngineEventMap, RuntimeErrorRecord } from "../core/EngineEvents";
import type { EventBus } from "../core/EventBus";

export interface UIShellActions {
  onToggleCameraMode: () => void;
  onCyclePreset: () => void;
  onCycleLighting: () => void;
  onCycleViewpoint: () => void;
  onToggleGrid: () => void;
  onResetCharacterOrCamera: () => void;
  onToggleDebug: () => void;
}

/**
 * Lightweight DOM/CSS UI Shell layered above the 3D viewport (ADR-06 — M4 Upgraded).
 * Handles boot asset progress bar, M4 region zone discovery banner, `[F]` landmark
 * interaction prompt, worldbuilding lore toast, toolbar controls, and error display.
 */
export class UIShell {
  public readonly topRightSlot: HTMLDivElement;

  private readonly bootOverlay: HTMLDivElement;
  private readonly bootSubtitle: HTMLDivElement;
  private loreTimer: ReturnType<typeof setInterval> | null = null;
  private readonly bootProgressFill: HTMLDivElement;
  private readonly errorBanner: HTMLDivElement;
  private readonly errorText: HTMLSpanElement;
  private readonly zonePill: HTMLSpanElement;
  private readonly zoneBanner: HTMLDivElement;
  private readonly zoneBannerTitle: HTMLDivElement;
  private readonly zoneBannerSub: HTMLDivElement;
  private readonly interactPrompt: HTMLDivElement;
  private readonly loreToast: HTMLDivElement;
  private readonly loreToastHeader: HTMLDivElement;
  private readonly loreToastBody: HTMLDivElement;

  private readonly cameraModeBtn: HTMLButtonElement;
  private readonly presetBtn: HTMLButtonElement;
  private readonly lightingBtn: HTMLButtonElement;
  private readonly vistaBtn: HTMLButtonElement;
  private readonly gridBtn: HTMLButtonElement;
  private readonly debugBtn: HTMLButtonElement;

  private readonly unsubscribers: (() => void)[] = [];
  private readonly bootProgress = new LoadingProgress();
  private retryButton: HTMLButtonElement | null = null;
  private bootHideTimer: number | null = null;
  private zoneBannerTimer: number | null = null;
  private loreToastTimer: number | null = null;

  public constructor(
    private readonly hostElement: HTMLElement,
    private readonly eventBus: EventBus<EngineEventMap>,
    initialCameraMode: CameraModeId,
    initialPreset: GraphicsPresetConfig,
    initialMood: LightingMoodConfig,
    initialVistaLabel: string,
    initialGridVisible: boolean,
    initialDebugVisible: boolean,
    actions: UIShellActions,
  ) {
    this.hostElement.replaceChildren();

    // Boot Splash with Progress Bar
    this.bootOverlay = document.createElement("div");
    this.bootOverlay.className = "ar0-boot-overlay";
    const bootTitle = document.createElement("div");
    bootTitle.className = "ar0-boot-title";
    bootTitle.textContent = "AR0XIA";
    this.bootSubtitle = document.createElement("div");
    this.bootSubtitle.className = "ar0-boot-subtitle";
    this.bootSubtitle.textContent = "Initializing Aurelia Resonance Basin…";

    const progressTrack = document.createElement("div");
    progressTrack.className = "ar0-boot-progress-track";
    this.bootProgressFill = document.createElement("div");
    this.bootProgressFill.className = "ar0-boot-progress-fill";
    this.bootProgressFill.setAttribute("role", "progressbar");
    this.bootProgressFill.setAttribute("aria-label", "Preparing Aurelia Basin");
    this.bootProgressFill.setAttribute("aria-valuemin", "0");
    this.bootProgressFill.setAttribute("aria-valuemax", "100");
    progressTrack.append(this.bootProgressFill);
    const tip = document.createElement("p");
    tip.className = "ar0-boot-lore";
    const tips = [
      "Moonharts gather along the dry riverbank at dawn…",
      "The bells of Nacreveil remember the rain.",
      "Beyond the eastern relay road, Driftglass keeps a light.",
      "Some seasons arrive as letters. Others arrive as you.",
    ];
    let tipIndex = 0;
    tip.textContent = tips[0] ?? "";
    this.loreTimer = setInterval(() => {
      tipIndex = (tipIndex + 1) % tips.length;
      tip.textContent = tips[tipIndex] ?? "";
    }, 5000);
    this.bootOverlay.append(bootTitle, this.bootSubtitle, progressTrack, tip);

    // M4 Center-Top Geographic Zone Discovery Banner
    this.zoneBanner = document.createElement("div");
    this.zoneBanner.className = "ar0-zone-banner";
    const zoneKicker = document.createElement("div");
    zoneKicker.className = "ar0-zone-region-kicker";
    zoneKicker.textContent = "The Waterline Territories";
    this.zoneBannerTitle = document.createElement("div");
    this.zoneBannerTitle.className = "ar0-zone-title";
    this.zoneBannerSub = document.createElement("div");
    this.zoneBannerSub.className = "ar0-zone-subtitle";
    this.zoneBanner.append(
      zoneKicker,
      this.zoneBannerTitle,
      this.zoneBannerSub,
    );

    // Top Row
    const topRow = document.createElement("div");
    topRow.className = "ar0-top-row";

    const leftColumn = document.createElement("div");
    const brandBar = document.createElement("div");
    brandBar.className = "ar0-card ar0-brand-bar";

    const header = document.createElement("div");
    header.className = "ar0-brand-header";
    const title = document.createElement("span");
    title.className = "ar0-brand-title";
    title.textContent = "AR0XIA";
    this.zonePill = document.createElement("span");
    this.zonePill.className = "ar0-milestone-pill";
    this.zonePill.textContent = "Aurelia Basin";
    header.append(title, this.zonePill);

    const toolbar = document.createElement("div");
    toolbar.className = "ar0-toolbar";

    this.cameraModeBtn = this.makeButton(
      this.formatCameraLabel(initialCameraMode),
      actions.onToggleCameraMode,
    );
    this.presetBtn = this.makeButton(
      `Quality: ${initialPreset.id.toUpperCase()} [P]`,
      actions.onCyclePreset,
    );
    this.lightingBtn = this.makeButton(
      `Lighting: ${initialMood.label} [T]`,
      actions.onCycleLighting,
    );
    this.vistaBtn = this.makeButton(
      `Vista: ${initialVistaLabel} [V]`,
      actions.onCycleViewpoint,
    );
    this.gridBtn = this.makeButton(
      `Grid: ${initialGridVisible ? "ON" : "OFF"} [G]`,
      actions.onToggleGrid,
    );
    const resetCamBtn = this.makeButton(
      "Respawn [R]",
      actions.onResetCharacterOrCamera,
    );
    this.debugBtn = this.makeButton(
      `HUD: ${initialDebugVisible ? "ON" : "OFF"} [F3]`,
      actions.onToggleDebug,
    );

    toolbar.append(
      this.cameraModeBtn,
      this.presetBtn,
      this.lightingBtn,
      this.vistaBtn,
      this.gridBtn,
      resetCamBtn,
      this.debugBtn,
    );
    brandBar.append(header, toolbar);

    // Error Banner
    this.errorBanner = document.createElement("div");
    this.errorBanner.className = "ar0-error-banner";
    this.errorBanner.hidden = true;
    this.errorText = document.createElement("span");
    const dismissBtn = this.makeButton("Dismiss", () => {
      this.errorBanner.hidden = true;
    });
    this.errorBanner.append(this.errorText, dismissBtn);

    leftColumn.append(brandBar, this.errorBanner);
    this.topRightSlot = document.createElement("div");
    topRow.append(leftColumn, this.topRightSlot);

    // Bottom Wrapper: Exploration Prompt / Lore Toast + Controls Legend
    const bottomStack = document.createElement("div");
    const explorationHud = document.createElement("div");
    explorationHud.className = "ar0-exploration-hud";

    this.loreToast = document.createElement("div");
    this.loreToast.className = "ar0-lore-toast";
    this.loreToast.hidden = true;
    this.loreToastHeader = document.createElement("div");
    this.loreToastHeader.className = "ar0-lore-toast-header";
    this.loreToastBody = document.createElement("div");
    this.loreToast.append(this.loreToastHeader, this.loreToastBody);

    this.interactPrompt = document.createElement("div");
    this.interactPrompt.className = "ar0-interact-prompt";
    this.interactPrompt.setAttribute("role", "status");
    this.interactPrompt.hidden = true;

    explorationHud.append(this.loreToast, this.interactPrompt);

    const bottomRow = document.createElement("div");
    bottomRow.className = "ar0-bottom-row";
    const hint = document.createElement("div");
    hint.className = "ar0-card ar0-controls-hint";
    hint.innerHTML =
      "<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move</span>" +
      "<span><kbd>LMB</kbd>/<kbd>J</kbd> Combo</span>" +
      "<span><kbd>E</kbd>/<kbd>Hold LMB</kbd> Heavy</span>" +
      "<span><kbd>Q</kbd>/<kbd>X</kbd> Dodge</span>" +
      "<span><kbd>RMB</kbd>/<kbd>U</kbd> Lock-On</span>" +
      "<span><kbd>Tab</kbd> Target</span>" +
      "<span><kbd>Shift</kbd> Sprint</span>" +
      "<span><kbd>Space</kbd> Jump</span>" +
      "<span><kbd>F</kbd> Attune</span>" +
      "<span><kbd>R</kbd> Respawn</span>";
    bottomRow.append(hint);
    bottomStack.append(explorationHud, bottomRow);

    this.hostElement.append(
      this.bootOverlay,
      this.zoneBanner,
      topRow,
      bottomStack,
    );
    this.bindEvents();
  }

  public setBootStage(label: string, fraction: number): void {
    if (!this.bootProgress.advance(fraction)) return;
    this.bootSubtitle.textContent = label;
    // Stages are labels, not fabricated download percentages.
    this.bootProgressFill.removeAttribute("aria-valuenow");
    this.bootProgressFill.setAttribute("aria-valuetext", label);
    this.bootProgressFill.style.width = "100%";
    this.bootProgressFill.style.transform = "scaleX(0.08)";
  }

  public markBootComplete(): void {
    if (this.loreTimer) clearInterval(this.loreTimer);
    this.loreTimer = null;
    this.bootProgress.finish();
    this.bootProgressFill.style.transform = "scaleX(1)";
    this.bootProgressFill.style.width = "100%";
    this.bootProgressFill.setAttribute("aria-valuenow", "100");
    this.bootOverlay.dataset["ready"] = "true";
    this.bootHideTimer = window.setTimeout(() => {
      this.bootOverlay.remove();
      this.bootHideTimer = null;
    }, 260);
  }

  public showFatalStartupError(message: string): void {
    if (!this.retryButton) {
      this.retryButton = this.makeButton("Reload game", () =>
        window.location.reload(),
      );
      this.bootOverlay.append(this.retryButton);
    }
    this.bootSubtitle.textContent = `Startup Error: ${message}`;
    this.bootSubtitle.style.color = "#fca5a5";
    this.showErrorBanner({
      id: 0,
      severity: "fatal",
      source: "Bootstrap",
      message,
      timestampMs: 0,
    });
  }

  public dispose(): void {
    if (this.loreTimer) clearInterval(this.loreTimer);
    this.loreTimer = null;
    if (this.bootHideTimer !== null) {
      window.clearTimeout(this.bootHideTimer);
      this.bootHideTimer = null;
    }
    if (this.zoneBannerTimer !== null) {
      window.clearTimeout(this.zoneBannerTimer);
      this.zoneBannerTimer = null;
    }
    if (this.loreToastTimer !== null) {
      window.clearTimeout(this.loreToastTimer);
      this.loreToastTimer = null;
    }
    for (let i = 0; i < this.unsubscribers.length; i += 1) {
      this.unsubscribers[i]!();
    }
    this.unsubscribers.length = 0;
    this.hostElement.replaceChildren();
  }

  private formatCameraLabel(mode: CameraModeId): string {
    return mode === "third-person"
      ? "Cam: 3RD PERSON [M]"
      : "Cam: FREE VISTA [M]";
  }

  private bindEvents(): void {
    this.unsubscribers.push(
      this.eventBus.on("camera:mode-changed", ({ mode }) => {
        this.cameraModeBtn.textContent = this.formatCameraLabel(mode);
      }),
      this.eventBus.on("config:preset-changed", ({ preset }) => {
        this.presetBtn.textContent = `Quality: ${preset.id.toUpperCase()} [P]`;
      }),
      this.eventBus.on("living:atmosphere", ({ hour, weather }) => {
        this.lightingBtn.textContent = `World: ${String(Math.floor(hour)).padStart(2, "0")}:${String(Math.floor((hour % 1) * 60)).padStart(2, "0")} · ${weather} [T]`;
      }),
      this.eventBus.on("config:lighting-changed", ({ mood }) => {
        this.lightingBtn.textContent = `Lighting: ${mood.label} [T]`;
      }),
      this.eventBus.on("camera:viewpoint-changed", ({ label }) => {
        this.vistaBtn.textContent = `Vista: ${label} [V]`;
      }),
      this.eventBus.on("config:grid-toggled", ({ visible }) => {
        this.gridBtn.textContent = `Grid: ${visible ? "ON" : "OFF"} [G]`;
      }),
      this.eventBus.on("debug:toggled", ({ visible }) => {
        this.debugBtn.textContent = `HUD: ${visible ? "ON" : "OFF"} [F3]`;
      }),
      this.eventBus.on("world:zone-entered", ({ title, subtitle }) => {
        this.zonePill.textContent = title;
        this.zoneBannerTitle.textContent = title;
        this.zoneBannerSub.textContent = subtitle;
        this.zoneBanner.dataset["visible"] = "true";
        if (this.zoneBannerTimer !== null) {
          window.clearTimeout(this.zoneBannerTimer);
        }
        this.zoneBannerTimer = window.setTimeout(() => {
          this.zoneBanner.dataset["visible"] = "false";
          this.zoneBannerTimer = null;
        }, 3200);
      }),
      this.eventBus.on("world:interaction-prompt", ({ promptText }) => {
        if (promptText) {
          this.interactPrompt.textContent = promptText;
          this.interactPrompt.hidden = false;
        } else {
          this.interactPrompt.hidden = true;
        }
      }),
      this.eventBus.on(
        "world:landmark-attuned",
        ({ title, loreText, attunedCount, totalCount }) => {
          this.loreToastHeader.textContent = `${title} · Landmarks Attuned (${attunedCount}/${totalCount})`;
          this.loreToastBody.textContent = loreText;
          this.loreToast.hidden = false;
          if (this.loreToastTimer !== null) {
            window.clearTimeout(this.loreToastTimer);
          }
          this.loreToastTimer = window.setTimeout(() => {
            this.loreToast.hidden = true;
            this.loreToastTimer = null;
          }, 6200);
        },
      ),
      this.eventBus.on("assets:progress", (progress) => {
        if (this.bootProgress.complete) return;
        this.bootSubtitle.textContent = `Loading ${progress.assetId} · ${progress.totalBytes > 0 ? `${Math.round(progress.loadedBytes / 1024)} / ${Math.round(progress.totalBytes / 1024)} KiB` : "size unknown"}`;
        if (progress.totalBytes > 0) {
          this.bootProgressFill.style.width = "100%";
          this.bootProgressFill.style.transform = `scaleX(${Math.max(0, Math.min(1, progress.fraction))})`;
          this.bootProgressFill.setAttribute(
            "aria-valuenow",
            String(Math.round(progress.fraction * 100)),
          );
          this.bootProgressFill.setAttribute(
            "aria-valuetext",
            `${progress.assetId}: ${Math.round(progress.fraction * 100)} percent`,
          );
        } else this.bootProgressFill.removeAttribute("aria-valuenow");
      }),
      this.eventBus.on("engine:error", (record) => {
        if (record.severity === "error" || record.severity === "fatal") {
          this.showErrorBanner(record);
        }
      }),
    );
  }

  private showErrorBanner(record: RuntimeErrorRecord): void {
    this.errorText.textContent = `[${record.severity.toUpperCase()}] ${record.source}: ${record.message}`;
    this.errorBanner.hidden = false;
  }

  private makeButton(label: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ar0-btn";
    btn.textContent = label;
    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      onClick();
      btn.blur();
    });
    return btn;
  }
}
