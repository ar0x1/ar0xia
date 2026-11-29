import { describe, expect, it } from 'vitest';
import type { IInputAdapter, MutableInputSnapshot } from '../../src/core/input/InputActions';
import { InputManager } from '../../src/core/input/InputManager';
import { KeyboardMouseAdapter } from '../../src/core/input/KeyboardMouseAdapter';

describe('InputManager & KeyboardMouseAdapter', () => {
  it('normalizes diagonal WASD movement and tracks edge-triggered key presses', () => {
    const manager = new InputManager();
    const km = new KeyboardMouseAdapter();
    manager.registerAdapter(km);

    km.simulateKeyDown('KeyW');
    km.simulateKeyDown('KeyD');
    km.simulateKeyDown('Space');

    const frame1 = manager.pollFrame();
    const magnitude = Math.hypot(frame1.moveX, frame1.moveY);
    expect(magnitude).toBeCloseTo(1.0, 5);
    expect(frame1.moveX).toBeGreaterThan(0.7);
    expect(frame1.moveY).toBeGreaterThan(0.7);
    expect(frame1.jumpHeld).toBe(true);
    expect(frame1.jumpJustPressed).toBe(true);

    // Next frame while still held: jumpHeld stays true, jumpJustPressed resets to false
    const frame2 = manager.pollFrame();
    expect(frame2.jumpHeld).toBe(true);
    expect(frame2.jumpJustPressed).toBe(false);

    km.simulateKeyUp('Space');
    const frame3 = manager.pollFrame();
    expect(frame3.jumpHeld).toBe(false);
  });

  it('suppresses gameplay axes in UI context while allowing global F3 debug hotkey', () => {
    const manager = new InputManager();
    const km = new KeyboardMouseAdapter();
    manager.registerAdapter(km);

    manager.pushContext('ui');
    km.simulateKeyDown('KeyW');
    km.simulateMouseDrag(40, -20, 1.0);
    km.simulateKeyDown('F3');

    const snap = manager.pollFrame();
    expect(snap.activeContext).toBe('ui');
    expect(snap.moveY).toBe(0);
    expect(snap.lookDeltaX).toBe(0);
    expect(snap.zoomDelta).toBe(0);
    expect(snap.toggleDebugJustPressed).toBe(true);

    manager.popContext();
    expect(manager.currentContext).toBe('gameplay');
  });

  it('supports future mobile Touch adapter coexistence via IInputAdapter contract', () => {
    const manager = new InputManager();
    const km = new KeyboardMouseAdapter();

    const mockTouchAdapter: IInputAdapter = {
      id: 'touch-virtual-stick',
      deviceKind: 'touch',
      poll(out: MutableInputSnapshot, allowGameplayActions: boolean): boolean {
        if (!allowGameplayActions) return false;
        out.moveX += -0.5;
        out.moveY += 0.8;
        return true;
      },
      resetState() {},
      dispose() {},
    };

    manager.registerAdapter(km);
    manager.registerAdapter(mockTouchAdapter);

    const snap = manager.pollFrame();
    expect(snap.activeDevice).toBe('touch');
    expect(snap.moveX).toBeCloseTo(-0.5);
    expect(snap.moveY).toBeCloseTo(0.8);
  });
});
