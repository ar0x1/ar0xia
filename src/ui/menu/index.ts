import "./menu.css";
import { version } from "../../../package.json";
import type { EventBus } from "../../core/EventBus";
import type { EngineEventMap } from "../../core/EngineEvents";
import type { InputManager } from "../../core/input/InputManager";
import { Button, node } from "./components/Button";
import { Modal, type ModalHandle } from "./components/Modal";
import { Toggle } from "./components/Toggle";
import { MenuController, type MenuState } from "./MenuController";
import { MenuAudio } from "./MenuAudio";
import { MenuBackdrop } from "./MenuBackdrop";
import { SettingsStore, type MenuSettings } from "./SettingsStore";
import {
  SaveRepository,
  type MenuCheckpoint,
  type SaveSlot,
} from "./SaveRepository";
import type { Screen, ScreenContext, MenuPorts } from "./MenuTypes";
import { TitleScreen } from "./screens/TitleScreen";
import { PauseScreen } from "./screens/PauseScreen";
import { SavesScreen } from "./screens/SavesScreen";
import type { RpgRuntime } from "../../gameplay/rpg/RpgRuntime";
import type { PerspectiveCamera } from "three/webgpu";
export class MenuSystem {
  public readonly controller: MenuController;
  public readonly saves = new SaveRepository();
  public readonly backdrop: MenuBackdrop;
  public playSeconds = 0;
  public readonly root = node("div", "waterline-menu");
  private content = node("main", "menu-screen");
  private footer = node("footer", "menu-footer");
  private status = node("div", "menu-announcement");
  private flash = node("div", "menu-vista-fade");
  private audio = new MenuAudio();
  private screen: Screen | null = null;
  private checkpoint: MenuCheckpoint | null = null;
  private off: (() => void)[] = [];
  private revision = 0;
  private ownsInput = false;
  private disposed = false;
  private previousFocus: HTMLElement | null = null;
  private safety: ModalHandle | null = null;
  private revertTimer: ReturnType<typeof setTimeout> | null = null;
  private transitionTimer: ReturnType<typeof setTimeout> | null = null;
  private revertValue: MenuSettings | null = null;
  private gamepadNext = 0;
  private gamepadHeld = false;
  private menuTime = 0;
  private samples = new Float32Array(256);
  private sampleIndex = 0;
  private openMs = 0;
  private openCount = 0;
  public constructor(
    host: HTMLElement,
    private bus: EventBus<EngineEventMap>,
    private input: InputManager,
    public readonly settings: SettingsStore,
    private runtime: RpgRuntime,
    private ports: MenuPorts,
    camera: PerspectiveCamera,
  ) {
    this.controller = new MenuController(bus);
    this.backdrop = new MenuBackdrop(camera);
    this.root.hidden = true;
    this.status.setAttribute("role", "status");
    this.status.setAttribute("aria-live", "polite");
    const atmosphere = node("div", "menu-atmosphere");
    atmosphere.setAttribute("aria-hidden", "true");
    atmosphere.innerHTML =
      '<svg class="menu-grain" width="100%" height="100%"><filter id="menu-grain"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="2" stitchTiles="stitch"/></filter><rect width="100%" height="100%" filter="url(#menu-grain)"/></svg>';
    const motes = node("div", "menu-motes");
    for (let i = 0; i < 24; i++) {
      const mote = node("i");
      mote.style.setProperty("--i", String(i));
      motes.append(mote);
    }
    atmosphere.append(motes);
    const top = node("div", "menu-topline");
    top.append(
      node("span", "", "THE WATERLINE ARCHIVE"),
      node("span", "menu-live-label", "◉ LIVE WORLD / LOCAL JOURNEY"),
    );
    const link = node("a", "menu-support", "Support / GitHub ↗");
    link.href = "https://github.com/ar0x1/ar0xia";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    this.footer.append(
      node(
        "span",
        "menu-build",
        `v${version} · ${import.meta.env.VITE_BUILD_HASH || "local"} · PROTOTYPE`,
      ),
      node("span", "menu-input-hints", "↑ ↓ Navigate   ↵ Select   Esc Back"),
      link,
    );
    this.root.append(
      atmosphere,
      this.flash,
      top,
      this.content,
      this.footer,
      this.status,
    );
    host.append(this.root);
    window.addEventListener("keydown", this.key, true);
    window.addEventListener("keyup", this.keyUp, true);
    this.root.addEventListener("pointermove", this.pointer);
    this.root.addEventListener("pointerdown", this.pointerDown);
    this.root.addEventListener("focusin", this.focus);
    this.root.addEventListener("click", this.click);
    this.off.push(
      settings.subscribe((s) => {
        this.apply(s);
        this.bus.emit("settings:changed", { settings: s });
      }),
    );
    this.off.push(
      bus.on("config:preset-changed", (e) => {
        if (settings.value.preset !== e.preset.id)
          settings.set({ preset: e.preset.id });
      }),
    );
    this.off.push(
      bus.on("config:fov-changed", (e) => {
        if (settings.value.fov !== e.fovDeg) settings.set({ fov: e.fovDeg });
      }),
    );
    this.off.push(
      bus.on("debug:toggled", (e) => {
        if (settings.value.diagnostics !== e.visible)
          settings.set({ diagnostics: e.visible });
      }),
    );
    this.apply(settings.value);
  }
  public get state(): MenuState {
    return this.controller.state;
  }
  public get isTitle(): boolean {
    return (
      (!["Playing", "Paused"].includes(this.state) &&
        this.controller.returnTo !== "Paused") ||
      this.state === "Title"
    );
  }
  public async ready(): Promise<void> {
    try {
      const slots = await this.saves.list();
      this.checkpoint = slots.current ?? slots.backup;
      this.playSeconds = this.checkpoint?.playSeconds ?? 0;
    } catch {
      this.announce("Storage unavailable • this journey is session-only");
    }
    if (this.disposed) return;
    this.acquire();
    this.root.hidden = false;
    document.body.classList.add("menu-open");
    this.ports.title(true);
    this.content.append(
      node("small", "menu-kicker", "THE WORLD IS READY"),
      node("h1", "menu-gate-title", "A season waits\nto be sent."),
      Button("Press any key to begin", () => this.go("Title"), "menu-gate"),
      node(
        "p",
        "menu-gate-note",
        "Sound awakens with your first gesture. Headphones recommended.",
      ),
    );
    this.content.querySelector("button")?.focus();
  }
  private apply(s: MenuSettings): void {
    const doc = document.documentElement;
    doc.style.setProperty("--ui-scale", String(s.uiScale));
    doc.style.setProperty("--subtitle-scale", String(s.subtitleSize));
    doc.dataset.menuQuality = s.preset;
    doc.dataset.reduceMotion = String(s.reduceMotion);
    doc.dataset.contrast = String(s.highContrast);
    doc.dataset.safeAccent = String(s.safeAccent);
    doc.dataset.readableFont = String(s.readableFont);
    doc.dataset.damageNumbers = String(s.damageNumbers);
    doc.dataset.tutorialHints = String(s.hints);
    this.audio.gain = s.muted ? 0 : s.master * s.ui;
    this.ports.applySettings(s);
  }
  private acquire(): void {
    if (this.ownsInput) return;
    this.previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    this.ownsInput = true;
    this.input.pushContext("ui");
    this.input.resetAllStates();
    document.exitPointerLock?.();
    this.ports.pause();
  }
  private release(): void {
    if (!this.ownsInput) return;
    this.ownsInput = false;
    this.input.popContext();
    this.input.resetAllStates();
    if (this.previousFocus?.isConnected) this.previousFocus.focus();
    this.previousFocus = null;
  }
  public pause(): void {
    if (this.state !== "Playing") return;
    this.go("Paused");
  }
  public go(state: MenuState): void {
    if (this.disposed || !this.controller.transition(state)) return;
    if (state === "Playing") {
      this.screen?.dispose();
      this.screen = null;
      this.root.hidden = true;
      document.body.classList.remove("menu-open");
      this.root.inert = true;
      this.release();
      this.ports.title(false);
      this.ports.resume();
      this.revision++;
      return;
    }
    this.acquire();
    this.root.inert = false;
    this.root.hidden = false;
    document.body.classList.add("menu-open");
    this.ports.title(this.isTitle);
    if (state === "Title") this.backdrop.reset();
    void this.render();
  }
  private context(): ScreenContext {
    return {
      host: this.root,
      settings: this.settings,
      saves: this.saves,
      runtime: this.runtime,
      ports: this.ports,
      checkpoint: this.checkpoint,
      playSeconds: this.playSeconds,
      go: (s) => this.go(s),
      back: () => this.back(),
      start: (s) => this.start(s),
      save: () => this.save(),
      announce: (t) => this.announce(t),
      risky: (p) => this.risky(p),
    };
  }
  private async render(): Promise<void> {
    const start = performance.now(),
      revision = ++this.revision,
      state = this.state,
      c = this.context();
    this.screen?.dispose();
    this.screen = null;
    this.content.replaceChildren();
    this.root.dataset.state = state;
    let screen: Screen;
    try {
      if (state === "Title") {
        try {
          const slots = await this.saves.list();
          this.checkpoint = slots.current ?? slots.backup;
          c.checkpoint = this.checkpoint;
        } catch {
          /* session-only */
        }
        screen = TitleScreen(c);
      } else if (state === "Paused") screen = PauseScreen(c);
      else if (state === "Settings")
        screen = (await import("./screens/SettingsScreen")).SettingsScreen(c);
      else if (state === "Saves") screen = await SavesScreen(c);
      else if (state === "Codex")
        screen = (await import("./screens/CodexScreen")).CodexScreen(c);
      else if (state === "Credits")
        screen = (await import("./screens/CreditsScreen")).CreditsScreen(c);
      else if (state === "NewGameConfirm") {
        screen = TitleScreen(c);
        let keep = true;
        const d = Modal(
          this.root,
          "Begin a new journey?",
          "The current journey will be replaced. You can preserve its checkpoint in the backup slot.",
          () => {
            void this.ports
              .newJourney(keep)
              .catch((e) => this.announce(String(e)));
          },
          "Begin journey",
          () => {
            if (this.state === "NewGameConfirm") this.go("Title");
          },
        );
        d.root.querySelector(".menu-dialog-actions")?.before(
          Toggle("Keep current as backup", keep, (v) => {
            keep = v;
          }),
        );
      } else
        screen = {
          root: node("p", "menu-loading", "Returning to the light…"),
          dispose: () => {},
        };
    } catch (e) {
      this.announce(`Unable to open screen: ${String(e)}`);
      screen = { root: Button("Back", () => this.back()), dispose: () => {} };
    }
    if (revision !== this.revision || this.disposed) {
      screen.dispose();
      return;
    }
    this.screen = screen;
    this.content.replaceChildren(screen.root);
    this.openMs = Math.max(this.openMs, performance.now() - start);
    this.openCount++;
    if (!this.root.querySelector(".menu-modal-scrim")) this.focusFirst();
  }
  private focusFirst(): void {
    this.content
      .querySelector<HTMLElement>("button:not(:disabled),a,input,select")
      ?.focus();
  }
  private back(): void {
    this.audio.play("back");
    if (this.state === "Loading") {
      this.finishStart();
      return;
    }
    if (this.state === "Paused") this.go("Playing");
    else if (this.state !== "Title" && this.state !== "Boot")
      this.go(this.controller.returnTo);
  }
  private async start(slot?: SaveSlot): Promise<void> {
    try {
      if (slot) {
        await this.ports.load(await this.saves.load(slot));
        return;
      }
      this.go("Loading");
      this.backdrop.enter();
      this.root.classList.add("menu-departure");
      this.transitionTimer = setTimeout(
        () => this.finishStart(),
        this.reduced() ? 20 : 440,
      );
    } catch (e) {
      this.announce(`Could not load journey: ${String(e)}`);
    }
  }
  private finishStart(): void {
    if (this.transitionTimer) clearTimeout(this.transitionTimer);
    this.transitionTimer = null;
    this.root.classList.remove("menu-departure");
    if (this.state === "Loading") this.go("Playing");
  }
  public async save(): Promise<void> {
    try {
      await this.ports.save();
      const thumbnail = await new Promise<Blob | null>((resolve) => {
        const source = this.ports.canvas();
        if (!source) {
          resolve(null);
          return;
        }
        try {
          const small = document.createElement("canvas");
          small.width = 320;
          small.height = 180;
          small.getContext("2d")?.drawImage(source, 0, 0, 320, 180);
          small.toBlob(resolve, "image/jpeg", 0.7);
        } catch {
          resolve(null);
        }
      });
      this.checkpoint = {
        version: 1,
        rpg: structuredClone(this.runtime.service.state),
        living: null,
        thumbnail,
        playSeconds: this.playSeconds,
        savedAt: Date.now(),
      };
      const existing = await this.saves.load("current");
      this.checkpoint.living = existing.living;
      await this.saves.capture(this.checkpoint);
      this.announce("Journey saved • current checkpoint and backup updated");
    } catch (e) {
      this.announce(`Save failed: ${String(e)}`);
      throw e;
    }
  }
  public announce(text: string): void {
    this.status.textContent = text;
  }
  private risky(patch: Partial<MenuSettings>): void {
    if (!this.revertValue)
      this.revertValue = structuredClone(this.settings.value);
    this.settings.set(patch);
    if (this.revertTimer) clearTimeout(this.revertTimer);
    if (!this.safety) {
      this.safety = Modal(
        this.root,
        "Keep this view?",
        "Graphics preview active. Automatically reverts in 10 seconds unless kept.",
        () => {
          this.revertValue = null;
        },
        "Keep changes",
        () => {
          if (this.revertTimer) clearTimeout(this.revertTimer);
          this.revertTimer = null;
          this.safety = null;
          if (this.revertValue) {
            const old = this.revertValue;
            this.revertValue = null;
            this.settings.set(old);
            this.announce("Graphics changes reverted");
          }
        },
      );
      // Modal closes before invoking accept; mark acceptance before close runs.
      const keep =
        this.safety.root.querySelector<HTMLButtonElement>(".primary");
      if (keep)
        keep.onclick = () => {
          this.revertValue = null;
          this.safety?.close();
        };
    }
    this.revertTimer = setTimeout(() => {
      this.safety?.close();
      this.revertTimer = null;
    }, 10000);
  }
  private reduced(): boolean {
    return (
      this.settings.value.reduceMotion ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }
  private pointer = (e: PointerEvent): void => {
    if (this.reduced()) return;
    this.root.style.setProperty(
      "--parallax-x",
      `${(e.clientX / innerWidth - 0.5) * 12}px`,
    );
    this.root.style.setProperty(
      "--parallax-y",
      `${(e.clientY / innerHeight - 0.5) * 12}px`,
    );
    this.setDevice(false);
  };
  private pointerDown = (): void => {
    this.audio.unlock();
    if (this.state === "Boot") this.go("Title");
  };
  private focus = (e: FocusEvent): void => {
    if (e.target instanceof HTMLButtonElement) this.audio.play("hover");
  };
  private click = (e: MouseEvent): void => {
    if ((e.target as HTMLElement).closest("button")) {
      this.audio.unlock();
      this.audio.play("confirm");
    }
  };
  private setDevice(gamepad: boolean): void {
    const el = this.footer.querySelector(".menu-input-hints");
    const text = gamepad
      ? "D-pad Navigate   A Select   B Back   LB/RB Tabs"
      : "↑ ↓ Navigate   ↵ Select   Esc Back";
    if (el && el.textContent !== text) el.textContent = text;
  }
  private keyUp = (e: KeyboardEvent): void => {
    if (
      this.state !== "Playing" &&
      !this.root.querySelector(".menu-modal-scrim")
    )
      e.stopImmediatePropagation();
  };
  private key = (e: KeyboardEvent): void => {
    if (this.disposed || this.state === "Playing" || this.root.hidden) return;
    this.audio.unlock();
    this.setDevice(false);
    if (this.root.querySelector(".menu-modal-scrim")) return;
    if (this.state === "Boot") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.go("Title");
      return;
    }
    const target = e.target;
    if (
      e.code === "Escape" ||
      (e.code === "Backspace" && !(target instanceof HTMLInputElement))
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.back();
      return;
    }
    // Suppress the engine's immediate interface shortcuts, but leave native form controls intact.
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement
    ) {
      e.stopPropagation();
      return;
    }
    if (e.code === "Tab") {
      const nodes = this.focusables(),
        first = nodes[0],
        last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
      e.stopPropagation();
      return;
    }
    if (
      [
        "KeyQ",
        "KeyE",
        "BracketLeft",
        "BracketRight",
        "ArrowLeft",
        "ArrowRight",
      ].includes(e.code) &&
      this.state === "Settings"
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const tabs = [
          ...this.root.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
        ],
        i = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true"),
        dir = ["KeyQ", "BracketLeft", "ArrowLeft"].includes(e.code) ? -1 : 1,
        next = tabs[(i + dir + tabs.length) % tabs.length];
      next?.click();
      next?.focus();
      return;
    }
    if (["ArrowUp", "ArrowDown", "KeyW", "KeyS"].includes(e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const nodes = this.focusables(),
        i = nodes.indexOf(document.activeElement as HTMLElement),
        dir = ["ArrowUp", "KeyW"].includes(e.code) ? -1 : 1;
      nodes[(i + dir + nodes.length) % nodes.length]?.focus();
      return;
    }
    if (e.code === "Space" || e.code === "Enter") {
      if (this.state === "Credits") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      (document.activeElement as HTMLElement)?.click();
      return;
    }
    e.stopImmediatePropagation();
  };
  private focusables(): HTMLElement[] {
    return [
      ...this.root.querySelectorAll<HTMLElement>(
        "button:not(:disabled),a[href],input,select",
      ),
    ].filter((n) => n.getClientRects().length > 0 && !n.closest("[hidden]"));
  }
  /** Called by the existing render loop, never owns a second animation loop. */
  public update(dt: number, now: number): void {
    const begin = performance.now();
    if (this.state === "Playing") this.playSeconds += dt;
    else {
      if (this.isTitle) {
        this.backdrop.update(
          dt,
          this.settings.value.preset === "low" || this.reduced(),
        );
        this.flash.style.opacity = String(this.backdrop.fade);
      }
      this.menuTime += dt;
    }
    if (now >= this.gamepadNext) {
      this.gamepadNext = now + 120;
      const pad = navigator.getGamepads?.()[0];
      if (pad) {
        const direction =
          pad.buttons[13]?.pressed || (pad.axes[1] ?? 0) > 0.6
            ? 1
            : pad.buttons[12]?.pressed || (pad.axes[1] ?? 0) < -0.6
              ? -1
              : 0;
        if (this.state === "Boot" && pad.buttons.some((b) => b.pressed)) {
          this.audio.unlock();
          this.go("Title");
        } else if (this.state !== "Playing") {
          if (direction) {
            const nodes = this.focusables(),
              i = nodes.indexOf(document.activeElement as HTMLElement);
            nodes[(i + direction + nodes.length) % nodes.length]?.focus();
            this.setDevice(true);
          }
          const pressed =
            pad.buttons[0]?.pressed ||
            pad.buttons[1]?.pressed ||
            pad.buttons[4]?.pressed ||
            pad.buttons[5]?.pressed;
          if (!this.gamepadHeld) {
            if (pad.buttons[0]?.pressed)
              (document.activeElement as HTMLElement)?.click();
            if (pad.buttons[1]?.pressed) this.back();
            if (pad.buttons[4]?.pressed || pad.buttons[5]?.pressed) {
              const tabs = [
                  ...this.root.querySelectorAll<HTMLButtonElement>(
                    '[role="tab"]',
                  ),
                ],
                i = tabs.findIndex(
                  (t) => t.getAttribute("aria-selected") === "true",
                );
              tabs[
                (i + (pad.buttons[4]?.pressed ? -1 : 1) + tabs.length) %
                  tabs.length
              ]?.click();
            }
            if (pressed) this.setDevice(true);
          }
          this.gamepadHeld = !!pressed;
        } else if (pad.buttons[9]?.pressed && !this.gamepadHeld) {
          this.pause();
          this.gamepadHeld = true;
        }
      }
    }
    this.samples[this.sampleIndex++ % this.samples.length] =
      performance.now() - begin;
  }
  public diagnostics(): Record<string, unknown> {
    return {
      state: this.state,
      ownsInput: this.ownsInput,
      openCount: this.openCount,
      maxOpenMs: this.openMs,
      updateSamplesMs: Array.from(this.samples),
      playSeconds: this.playSeconds,
    };
  }
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.revision++;
    if (this.transitionTimer) clearTimeout(this.transitionTimer);
    this.safety?.close();
    if (this.revertTimer) clearTimeout(this.revertTimer);
    window.removeEventListener("keydown", this.key, true);
    window.removeEventListener("keyup", this.keyUp, true);
    this.root.removeEventListener("pointermove", this.pointer);
    this.root.removeEventListener("pointerdown", this.pointerDown);
    this.root.removeEventListener("focusin", this.focus);
    this.root.removeEventListener("click", this.click);
    for (const fn of this.off) fn();
    this.off = [];
    this.release();
    this.screen?.dispose();
    this.backdrop.dispose();
    this.audio.dispose();
    this.saves.dispose();
    this.root.remove();
    document.body.classList.remove("menu-open");
    void this.settings.dispose();
  }
}
