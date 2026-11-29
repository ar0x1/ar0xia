export type InputContext = "gameplay" | "ui";

export type InputDeviceKind = "none" | "keyboard-mouse" | "touch" | "gamepad";

/**
 * Configurable PC action keybindings (§8 Input System).
 * Each semantic action maps to one or more KeyboardEvent.code strings.
 */
export interface KeyBindingsConfig {
  readonly moveForward: readonly string[];
  readonly moveBackward: readonly string[];
  readonly moveLeft: readonly string[];
  readonly moveRight: readonly string[];
  readonly walkHold: readonly string[];
  readonly walkToggle: readonly string[];
  readonly crouch: readonly string[];
  readonly sprint: readonly string[];
  readonly jump: readonly string[];
  readonly interact: readonly string[];
  readonly basicAttack: readonly string[];
  readonly heavyAttack: readonly string[];
  readonly dodge: readonly string[];
  readonly lockOn: readonly string[];
  readonly switchTarget: readonly string[];
  readonly resetCamera: readonly string[];
  readonly toggleCameraMode: readonly string[];
}

export const DEFAULT_KEY_BINDINGS: KeyBindingsConfig = {
  moveForward: ["KeyW", "ArrowUp"],
  moveBackward: ["KeyS", "ArrowDown"],
  moveLeft: ["KeyA", "ArrowLeft"],
  moveRight: ["KeyD", "ArrowRight"],
  walkHold: ["AltLeft", "AltRight", "KeyZ"],
  walkToggle: ["CapsLock"],
  crouch: ["KeyC"],
  sprint: ["ShiftLeft", "ShiftRight"],
  jump: ["Space"],
  interact: ["KeyF"],
  basicAttack: ["Mouse0", "KeyJ"],
  heavyAttack: ["KeyE", "KeyK"],
  dodge: ["KeyQ", "KeyX"],
  lockOn: ["Mouse2", "Mouse1", "KeyU"],
  switchTarget: ["Tab", "KeyN"],
  resetCamera: ["KeyR"],
  toggleCameraMode: ["KeyM"],
};

export interface MutableInputSnapshot {
  /** Normalized horizontal movement in [-1, 1] (A/Left = -1, D/Right = +1). */
  moveX: number;
  /** Normalized forward movement in [-1, 1] (S/Down = -1, W/Up = +1). */
  moveY: number;
  /** Normalized vertical elevation in [-1, 1] (Q = -1, E = +1, diagnostic camera). */
  elevateY: number;
  /** Pointer / touch / stick horizontal look delta for the current frame. */
  lookDeltaX: number;
  /** Pointer / touch / stick vertical look delta for the current frame. */
  lookDeltaY: number;
  /** Normalized zoom wheel / pinch delta for the current frame. */
  zoomDelta: number;
  /** Stepwise FOV adjustment (-1 = narrow '[', +1 = widen ']'). */
  fovStepDelta: number;
  /** Pointer X in viewport CSS pixels. */
  pointerX: number;
  /** Pointer Y in viewport CSS pixels. */
  pointerY: number;
  /** True when walk modifier is held (Alt/Z) or walk-mode toggle (CapsLock) is active. */
  walkModifierActive: boolean;
  crouchHeld: boolean;
  sprintHeld: boolean;
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  interactJustPressed: boolean;
  basicAttackJustPressed: boolean;
  basicAttackHeld: boolean;
  heavyAttackJustPressed: boolean;
  heavyAttackHeld: boolean;
  dodgeJustPressed: boolean;
  lockOnJustPressed: boolean;
  lockOnHeld: boolean;
  switchTargetJustPressed: boolean;
  primaryActionHeld: boolean;
  orbitCameraHeld: boolean;
  pointerLocked: boolean;
  resetCameraJustPressed: boolean;
  toggleCameraModeJustPressed: boolean;
  cycleViewpointJustPressed: boolean;
  cycleLightingJustPressed: boolean;
  toggleDebugJustPressed: boolean;
  cyclePresetJustPressed: boolean;
  toggleGridJustPressed: boolean;
  activeContext: InputContext;
  activeDevice: InputDeviceKind;
  lastKeyCode: string;
}

export type InputSnapshot = Readonly<MutableInputSnapshot>;

export function createEmptyInputSnapshot(): MutableInputSnapshot {
  return {
    moveX: 0,
    moveY: 0,
    elevateY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    zoomDelta: 0,
    fovStepDelta: 0,
    pointerX: 0,
    pointerY: 0,
    walkModifierActive: false,
    crouchHeld: false,
    sprintHeld: false,
    jumpHeld: false,
    jumpJustPressed: false,
    interactJustPressed: false,
    basicAttackJustPressed: false,
    basicAttackHeld: false,
    heavyAttackJustPressed: false,
    heavyAttackHeld: false,
    dodgeJustPressed: false,
    lockOnJustPressed: false,
    lockOnHeld: false,
    switchTargetJustPressed: false,
    primaryActionHeld: false,
    orbitCameraHeld: false,
    pointerLocked: false,
    resetCameraJustPressed: false,
    toggleCameraModeJustPressed: false,
    cycleViewpointJustPressed: false,
    cycleLightingJustPressed: false,
    toggleDebugJustPressed: false,
    cyclePresetJustPressed: false,
    toggleGridJustPressed: false,
    activeContext: "gameplay",
    activeDevice: "none",
    lastKeyCode: "—",
  };
}

export function resetFrameInputSnapshot(
  target: MutableInputSnapshot,
  activeContext: InputContext,
): void {
  target.moveX = 0;
  target.moveY = 0;
  target.elevateY = 0;
  target.lookDeltaX = 0;
  target.lookDeltaY = 0;
  target.zoomDelta = 0;
  target.fovStepDelta = 0;
  target.walkModifierActive = false;
  target.crouchHeld = false;
  target.sprintHeld = false;
  target.jumpHeld = false;
  target.jumpJustPressed = false;
  target.interactJustPressed = false;
  target.basicAttackJustPressed = false;
  target.basicAttackHeld = false;
  target.heavyAttackJustPressed = false;
  target.heavyAttackHeld = false;
  target.dodgeJustPressed = false;
  target.lockOnJustPressed = false;
  target.lockOnHeld = false;
  target.switchTargetJustPressed = false;
  target.primaryActionHeld = false;
  target.orbitCameraHeld = false;
  target.resetCameraJustPressed = false;
  target.toggleCameraModeJustPressed = false;
  target.cycleViewpointJustPressed = false;
  target.cycleLightingJustPressed = false;
  target.toggleDebugJustPressed = false;
  target.cyclePresetJustPressed = false;
  target.toggleGridJustPressed = false;
  target.activeContext = activeContext;
}

/**
 * Pluggable physical input source contract.
 * PC KeyboardMouseAdapter is active now; future Android TouchVirtualControlsAdapter
 * and GamepadAdapter implement this exact contract without modifying gameplay systems.
 */
export interface IInputAdapter {
  readonly id: string;
  readonly deviceKind: InputDeviceKind;
  setKeyBindings?(bindings: Partial<KeyBindingsConfig>): void;
  poll(out: MutableInputSnapshot, allowGameplayActions: boolean): boolean;
  resetState(): void;
  dispose(): void;
}
