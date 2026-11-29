import { describe, expect, it } from 'vitest';
import { InputManager } from '../../src/core/input/InputManager';
import { KeyboardMouseAdapter } from '../../src/core/input/KeyboardMouseAdapter';

describe('M3 Configurable Input Mappings & Focus-Loss Safety', () => {
  it('supports walk toggle, sprint priority, custom keybinding overrides, and complete reset on window blur', () => {
    const manager = new InputManager();
    const km = new KeyboardMouseAdapter();
    manager.registerAdapter(km);

    // 1. Toggle Walk mode with CapsLock
    km.simulateKeyDown('CapsLock');
    km.simulateKeyDown('KeyW');
    const snap1 = manager.pollFrame();
    expect(snap1.walkModifierActive).toBe(true);
    km.simulateKeyUp('CapsLock');

    // Walk stays toggled on next frame
    const snap2 = manager.pollFrame();
    expect(snap2.walkModifierActive).toBe(true);

    // Holding Sprint overrides Walk toggle
    km.simulateKeyDown('ShiftLeft');
    const snap3 = manager.pollFrame();
    expect(snap3.sprintHeld).toBe(true);
    expect(snap3.walkModifierActive).toBe(false);
    km.simulateKeyUp('ShiftLeft');

    // 2. Rebind Jump to KeyJ dynamically
    km.setKeyBindings({ jump: ['KeyJ'] });
    km.simulateKeyDown('KeyJ');
    const snap4 = manager.pollFrame();
    expect(snap4.jumpJustPressed).toBe(true);
    expect(snap4.jumpHeld).toBe(true);

    // 3. Simulate window focus loss (`resetAllStates`) -> zero stuck movement!
    manager.resetAllStates();
    const snapAfterBlur = manager.pollFrame();
    expect(snapAfterBlur.moveX).toBe(0);
    expect(snapAfterBlur.moveY).toBe(0);
    expect(snapAfterBlur.jumpHeld).toBe(false);

    manager.dispose();
  });
});
