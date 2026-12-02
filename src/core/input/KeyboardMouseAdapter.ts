import {
  DEFAULT_KEY_BINDINGS,
  type IInputAdapter,
  type KeyBindingsConfig,
  type MutableInputSnapshot,
} from "./InputActions";

export interface KeyboardMouseAdapterOptions {
  readonly eventTargetWindow?: Window;
  readonly pointerElement?: HTMLElement;
  readonly keyBindings?: Partial<KeyBindingsConfig>;
  readonly requestPointerLockOnClick?: boolean;
  readonly onPointerLockChange?: (locked: boolean) => void;
}

/**
 * PC Keyboard + Mouse physical adapter (M1–M3).
 *
 * Features:
 * - Centralized configurable action keybindings (`setKeyBindings`)
 * - Click-to-Pointer-Lock for natural 360° action-RPG mouse camera rotation,
 *   plus seamless drag-to-orbit fallback when pointer is unlocked
 * - Hold-to-Walk (`Alt` / `Z`) and Toggle-Walk (`CapsLock`) and hold-to-crouch (`C`) modifier support
 * - Guaranteed state release on `blur` / `visibilitychange` so movement never sticks
 */
export class KeyboardMouseAdapter implements IInputAdapter {
  public readonly id = "keyboard-mouse";
  public readonly deviceKind = "keyboard-mouse" as const;

  private bindings: KeyBindingsConfig;
  private requestPointerLockOnClick: boolean;
  private readonly onPointerLockChangeCb?: (locked: boolean) => void;

  private readonly keysDown = new Set<string>();
  private readonly keysJustPressed = new Set<string>();
  private readonly keysJustReleased = new Set<string>();
  private readonly mouseButtonsDown = new Set<number>();
  private rightMouseDownTimeMs = 0;
  private rightMouseDragDistPx = 0;

  public invertY = false;
  public holdWalkKey = false;
  private walkToggledOn = false;
  private accumLookX = 0;
  private accumLookY = 0;
  private accumWheel = 0;
  private pointerX = 0;
  private pointerY = 0;
  private lastPointerX: number | null = null;
  private lastPointerY: number | null = null;
  private lastKeyCode = "—";
  private hadActivitySincePoll = false;

  private detachListeners: (() => void) | null = null;

  public constructor(options?: KeyboardMouseAdapterOptions) {
    this.bindings = {
      ...DEFAULT_KEY_BINDINGS,
      ...options?.keyBindings,
    };
    this.requestPointerLockOnClick =
      options?.requestPointerLockOnClick ?? false;
    this.onPointerLockChangeCb = options?.onPointerLockChange;

    if (options?.eventTargetWindow) {
      this.attach(options.eventTargetWindow, options.pointerElement);
    }
  }

  public getKeyBindings(): KeyBindingsConfig {
    return this.bindings;
  }

  public setKeyBindings(overrides: Partial<KeyBindingsConfig>): void {
    this.bindings = {
      ...this.bindings,
      ...overrides,
    };
  }

  public setPointerLockOnClick(enabled: boolean): void {
    this.requestPointerLockOnClick = enabled;
  }

  public attach(targetWindow: Window, pointerElement?: HTMLElement): void {
    this.dispose();

    const pointerTarget: GlobalEventHandlers = pointerElement ?? targetWindow;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      if (
        typeof HTMLElement !== "undefined" &&
        event.target instanceof HTMLElement &&
        (event.target.closest(".waterline-menu") ||
          ["INPUT", "SELECT", "TEXTAREA"].includes(event.target.tagName))
      )
        return;

      const code = event.code;
      if (
        code === "F3" ||
        code === "Space" ||
        code === "Tab" ||
        code === "AltLeft" ||
        code === "AltRight" ||
        code.startsWith("Arrow")
      ) {
        event.preventDefault();
      }

      if (!this.keysDown.has(code)) {
        this.keysJustPressed.add(code);
      }
      this.keysDown.add(code);
      this.lastKeyCode = code;
      this.hadActivitySincePoll = true;
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      const code = event.code;
      if (this.keysDown.delete(code)) {
        this.keysJustReleased.add(code);
      }
    };

    const onMouseDown = (event: MouseEvent): void => {
      const btnCode = `Mouse${event.button}`;
      const isPointerLocked =
        typeof document !== "undefined" && document.pointerLockElement !== null;

      this.mouseButtonsDown.add(event.button);
      this.keysDown.add(btnCode);
      if (event.button === 2 && !isPointerLocked) {
        // Defer unlocked Right-Click lock-on until mouseup so right-drag camera orbit never misfires
        this.rightMouseDownTimeMs = performance.now();
        this.rightMouseDragDistPx = 0;
      } else {
        this.keysJustPressed.add(btnCode);
      }

      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      this.pointerX = event.clientX;
      this.pointerY = event.clientY;
      this.lastKeyCode = btnCode;
      this.hadActivitySincePoll = true;

      if (
        this.requestPointerLockOnClick &&
        event.button === 0 &&
        pointerElement &&
        typeof pointerElement.requestPointerLock === "function" &&
        typeof document !== "undefined" &&
        document.pointerLockElement === null
      ) {
        try {
          const maybePromise = pointerElement.requestPointerLock() as unknown;
          if (maybePromise instanceof Promise) {
            void maybePromise.catch(() => {});
          }
        } catch {
          // Ignore sandboxed iframe pointer-lock restrictions; drag-orbit remains active.
        }
      }
    };

    const onMouseUp = (event: MouseEvent): void => {
      const btnCode = `Mouse${event.button}`;
      if (
        event.button === 2 &&
        this.rightMouseDownTimeMs > 0 &&
        performance.now() - this.rightMouseDownTimeMs < 250 &&
        this.rightMouseDragDistPx < 7
      ) {
        this.keysJustPressed.add("Mouse2");
        this.hadActivitySincePoll = true;
      }
      if (event.button === 2) {
        this.rightMouseDownTimeMs = 0;
        this.rightMouseDragDistPx = 0;
      }
      this.mouseButtonsDown.delete(event.button);
      if (this.keysDown.delete(btnCode)) {
        this.keysJustReleased.add(btnCode);
      }
      if (this.mouseButtonsDown.size === 0) {
        this.lastPointerX = null;
        this.lastPointerY = null;
      }
    };

    const onMouseMove = (event: MouseEvent): void => {
      this.pointerX = event.clientX;
      this.pointerY = event.clientY;

      const isPointerLocked =
        typeof document !== "undefined" && document.pointerLockElement !== null;
      const isDraggingOrbit =
        this.mouseButtonsDown.has(0) ||
        this.mouseButtonsDown.has(1) ||
        this.mouseButtonsDown.has(2);

      if (isPointerLocked) {
        this.accumLookX += event.movementX;
        this.accumLookY += event.movementY;
        this.hadActivitySincePoll = true;
      } else if (isDraggingOrbit) {
        const dx =
          this.lastPointerX !== null
            ? event.clientX - this.lastPointerX
            : event.movementX;
        const dy =
          this.lastPointerY !== null
            ? event.clientY - this.lastPointerY
            : event.movementY;
        this.accumLookX += dx;
        this.accumLookY += dy;
        if (this.mouseButtonsDown.has(2)) {
          this.rightMouseDragDistPx += Math.hypot(dx, dy);
        }
        this.lastPointerX = event.clientX;
        this.lastPointerY = event.clientY;
        this.hadActivitySincePoll = true;
      }
    };

    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const normalized =
        Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY) / 100, 2.5);
      this.accumWheel += normalized;
      this.hadActivitySincePoll = true;
    };

    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault();
    };

    const onBlur = (): void => {
      this.resetState();
    };

    const onVisibilityChange = (): void => {
      if (typeof document !== "undefined" && document.hidden) {
        this.resetState();
      }
    };

    const onPointerLockChange = (): void => {
      const locked =
        typeof document !== "undefined" && document.pointerLockElement !== null;
      this.lastPointerX = null;
      this.lastPointerY = null;
      this.onPointerLockChangeCb?.(locked);
    };

    targetWindow.addEventListener("keydown", onKeyDown);
    targetWindow.addEventListener("keyup", onKeyUp);
    targetWindow.addEventListener("mouseup", onMouseUp);
    targetWindow.addEventListener("mousemove", onMouseMove);
    targetWindow.addEventListener("blur", onBlur);
    pointerTarget.addEventListener("mousedown", onMouseDown);
    pointerTarget.addEventListener("wheel", onWheel, { passive: false });
    pointerTarget.addEventListener("contextmenu", onContextMenu);

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
      document.addEventListener("pointerlockchange", onPointerLockChange);
    }

    this.detachListeners = () => {
      targetWindow.removeEventListener("keydown", onKeyDown);
      targetWindow.removeEventListener("keyup", onKeyUp);
      targetWindow.removeEventListener("mouseup", onMouseUp);
      targetWindow.removeEventListener("mousemove", onMouseMove);
      targetWindow.removeEventListener("blur", onBlur);
      pointerTarget.removeEventListener("mousedown", onMouseDown);
      pointerTarget.removeEventListener("wheel", onWheel);
      pointerTarget.removeEventListener("contextmenu", onContextMenu);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
        document.removeEventListener("pointerlockchange", onPointerLockChange);
      }
      this.detachListeners = null;
    };
  }

  public isKeyDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  public simulateKeyDown(code: string): void {
    if (!this.keysDown.has(code)) {
      this.keysJustPressed.add(code);
    }
    this.keysDown.add(code);
    this.lastKeyCode = code;
    this.hadActivitySincePoll = true;
  }

  public simulateKeyUp(code: string): void {
    if (this.keysDown.delete(code)) {
      this.keysJustReleased.add(code);
    }
  }

  public simulateMouseDrag(
    deltaX: number,
    deltaY: number,
    wheelDelta: number = 0,
  ): void {
    this.mouseButtonsDown.add(2);
    this.accumLookX += deltaX;
    this.accumLookY += deltaY;
    this.accumWheel += wheelDelta;
    this.hadActivitySincePoll = true;
  }

  public simulateMouseButtonDown(button: number = 0): void {
    const code = `Mouse${button}`;
    if (!this.keysDown.has(code)) {
      this.keysJustPressed.add(code);
    }
    this.keysDown.add(code);
    this.mouseButtonsDown.add(button);
    this.lastKeyCode = code;
    this.hadActivitySincePoll = true;
  }

  public simulateMouseButtonUp(button: number = 0): void {
    const code = `Mouse${button}`;
    this.mouseButtonsDown.delete(button);
    if (this.keysDown.delete(code)) {
      this.keysJustReleased.add(code);
    }
  }

  public poll(
    out: MutableInputSnapshot,
    allowGameplayActions: boolean,
  ): boolean {
    let active =
      this.hadActivitySincePoll ||
      this.keysDown.size > 0 ||
      this.mouseButtonsDown.size > 0;

    out.pointerX = this.pointerX;
    out.pointerY = this.pointerY;
    out.lastKeyCode = this.lastKeyCode;
    out.pointerLocked =
      typeof document !== "undefined" && document.pointerLockElement !== null;

    // Global developer & rendering hotkeys work in any context.
    if (
      this.keysJustPressed.has("F3") ||
      this.keysJustPressed.has("Backquote")
    ) {
      out.toggleDebugJustPressed = true;
      active = true;
    }
    if (allowGameplayActions && this.keysJustPressed.has("KeyP")) {
      out.cyclePresetJustPressed = true;
      active = true;
    }
    if (allowGameplayActions && this.keysJustPressed.has("KeyT")) {
      out.cycleLightingJustPressed = true;
      active = true;
    }
    if (allowGameplayActions && this.keysJustPressed.has("KeyG")) {
      out.toggleGridJustPressed = true;
      active = true;
    }
    if (allowGameplayActions && this.keysJustPressed.has("KeyV")) {
      out.cycleViewpointJustPressed = true;
      active = true;
    }
    if (
      allowGameplayActions &&
      this.anyJustPressed(this.bindings.toggleCameraMode)
    ) {
      out.toggleCameraModeJustPressed = true;
      active = true;
    }
    if (allowGameplayActions && this.keysJustPressed.has("BracketLeft")) {
      out.fovStepDelta -= 1;
      active = true;
    }
    if (allowGameplayActions && this.keysJustPressed.has("BracketRight")) {
      out.fovStepDelta += 1;
      active = true;
    }

    if (allowGameplayActions) {
      let rawX = 0;
      let rawY = 0;
      let rawElevate = 0;

      if (this.anyDown(this.bindings.moveLeft)) rawX -= 1;
      if (this.anyDown(this.bindings.moveRight)) rawX += 1;
      if (this.anyDown(this.bindings.moveBackward)) rawY -= 1;
      if (this.anyDown(this.bindings.moveForward)) rawY += 1;
      if (this.keysDown.has("KeyQ")) rawElevate -= 1;
      if (this.keysDown.has("KeyE")) rawElevate += 1;

      if (!this.holdWalkKey && this.anyJustPressed(this.bindings.walkToggle)) {
        this.walkToggledOn = !this.walkToggledOn;
      }

      out.moveX += rawX;
      out.moveY += rawY;
      out.elevateY += rawElevate;
      out.lookDeltaX += this.accumLookX;
      out.lookDeltaY += this.accumLookY * (this.invertY ? -1 : 1);
      out.zoomDelta += this.accumWheel;

      if (this.anyDown(this.bindings.crouch)) out.crouchHeld = true;
      const sprintDown = this.anyDown(this.bindings.sprint);
      if (sprintDown) {
        out.sprintHeld = true;
      }

      const walkHeld = this.anyDown(this.bindings.walkHold);
      if (
        (walkHeld ||
          (this.holdWalkKey
            ? this.anyDown(this.bindings.walkToggle)
            : this.walkToggledOn)) &&
        !sprintDown
      ) {
        out.walkModifierActive = true;
      }

      if (this.anyDown(this.bindings.jump)) {
        out.jumpHeld = true;
      }
      if (this.anyJustPressed(this.bindings.jump)) {
        out.jumpJustPressed = true;
      }
      if (this.anyJustPressed(this.bindings.interact)) {
        out.interactJustPressed = true;
      }
      if (this.anyDown(this.bindings.basicAttack)) {
        out.basicAttackHeld = true;
      }
      if (this.anyJustPressed(this.bindings.basicAttack)) {
        out.basicAttackJustPressed = true;
      }
      if (this.anyDown(this.bindings.heavyAttack)) {
        out.heavyAttackHeld = true;
      }
      if (this.anyJustPressed(this.bindings.heavyAttack)) {
        out.heavyAttackJustPressed = true;
      }
      if (this.anyJustPressed(this.bindings.dodge)) {
        out.dodgeJustPressed = true;
      }
      out.lockOnHeld = this.anyDown(this.bindings.lockOn);
      if (this.anyJustPressed(this.bindings.lockOn)) {
        out.lockOnJustPressed = true;
      }
      if (this.anyJustPressed(this.bindings.switchTarget)) {
        out.switchTargetJustPressed = true;
      }
      if (this.anyJustPressed(this.bindings.resetCamera)) {
        out.resetCameraJustPressed = true;
      }
      if (this.mouseButtonsDown.has(0)) {
        out.primaryActionHeld = true;
      }
      if (
        this.mouseButtonsDown.has(0) ||
        this.mouseButtonsDown.has(1) ||
        this.mouseButtonsDown.has(2)
      ) {
        out.orbitCameraHeld = true;
      }
    }

    this.keysJustPressed.clear();
    this.keysJustReleased.clear();
    this.accumLookX = 0;
    this.accumLookY = 0;
    this.accumWheel = 0;
    this.hadActivitySincePoll = false;

    return active;
  }

  public resetState(): void {
    this.keysDown.clear();
    this.keysJustPressed.clear();
    this.keysJustReleased.clear();
    this.mouseButtonsDown.clear();
    this.rightMouseDownTimeMs = 0;
    this.rightMouseDragDistPx = 0;
    this.accumLookX = 0;
    this.accumLookY = 0;
    this.accumWheel = 0;
    this.lastPointerX = null;
    this.lastPointerY = null;
    this.hadActivitySincePoll = false;
  }

  public dispose(): void {
    if (this.detachListeners) {
      this.detachListeners();
    }
    this.resetState();
  }

  private anyDown(codes: readonly string[]): boolean {
    for (let i = 0; i < codes.length; i += 1) {
      if (this.keysDown.has(codes[i]!)) return true;
    }
    return false;
  }

  private anyJustPressed(codes: readonly string[]): boolean {
    for (let i = 0; i < codes.length; i += 1) {
      if (this.keysJustPressed.has(codes[i]!)) return true;
    }
    return false;
  }
}
