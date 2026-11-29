import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { AssetManager } from '../../src/assets/AssetManager';
import { EnvironmentAssetPipeline } from '../../src/assets/EnvironmentAssetPipeline';
import { CharacterControllerSystem } from '../../src/character/CharacterControllerSystem';
import { CharacterVisualRig } from '../../src/character/CharacterVisualRig';
import { World } from '../../src/core/ecs/World';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { DEFAULT_KEY_BINDINGS } from '../../src/core/input/InputActions';
import { InputManager } from '../../src/core/input/InputManager';
import { KeyboardMouseAdapter } from '../../src/core/input/KeyboardMouseAdapter';
import { RuntimeErrorReporter } from '../../src/core/RuntimeErrorReporter';
import { CombatantComponent } from '../../src/gameplay/combat/CombatTypes';
import {
  createHealthData,
  HealthComponent,
  HealthSystemService,
} from '../../src/gameplay/combat/HealthComponent';
import { HitDetectionService } from '../../src/gameplay/combat/HitDetectionService';
import { PlayerCombatSystem } from '../../src/gameplay/combat/PlayerCombatSystem';
import { TargetingSystem } from '../../src/gameplay/combat/TargetingSystem';
import {
  AETHER_ASTRAL_BLADE_WEAPON,
  HOLLOW_GLAIVE_ATTACK_MOVE,
} from '../../src/gameplay/combat/WeaponTypes';
import { GROUPS_ENEMY_CHARACTER } from '../../src/physics/CollisionGroups';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { MaterialLibrary } from '../../src/rendering/MaterialLibrary';

describe('M5 Modular Combat Engine — Combo, Heavy Attack, Active Windows, Dodge I-Frames & Health', () => {
  it('supports centralized configurable M5 combat keybindings while preserving all M1–M4 bindings', () => {
    expect(DEFAULT_KEY_BINDINGS.basicAttack).toContain('Mouse0');
    expect(DEFAULT_KEY_BINDINGS.basicAttack).toContain('KeyJ');
    expect(DEFAULT_KEY_BINDINGS.heavyAttack).toContain('KeyE');
    expect(DEFAULT_KEY_BINDINGS.dodge).toContain('KeyQ');
    expect(DEFAULT_KEY_BINDINGS.lockOn).toContain('Mouse2');
    expect(DEFAULT_KEY_BINDINGS.switchTarget).toContain('Tab');

    // M3/M4 bindings remain intact
    expect(DEFAULT_KEY_BINDINGS.sprint).toContain('ShiftLeft');
    expect(DEFAULT_KEY_BINDINGS.interact).toContain('KeyF');
    expect(DEFAULT_KEY_BINDINGS.walkHold).toContain('AltLeft');

    const bus = new EventBus<EngineEventMap>();
    const input = new InputManager(bus);
    const adapter = new KeyboardMouseAdapter({
      keyBindings: {
        heavyAttack: ['KeyV'],
        dodge: ['Space'],
      },
    });
    input.registerAdapter(adapter);

    adapter.simulateMouseButtonDown(0);
    let snap = input.pollFrame();
    expect(snap.basicAttackJustPressed).toBe(true);
    expect(snap.basicAttackHeld).toBe(true);
    adapter.simulateMouseButtonUp(0);

    adapter.simulateKeyDown('KeyV');
    snap = input.pollFrame();
    expect(snap.heavyAttackJustPressed).toBe(true);
    adapter.simulateKeyUp('KeyV');

    input.dispose();
  });

  it('distinguishes unlocked RMB clicks from drag/hold and clears pending clicks on blur', () => {
    const target = new EventTarget();
    const input = new InputManager();
    const adapter = new KeyboardMouseAdapter({ eventTargetWindow: target as unknown as Window });
    input.registerAdapter(adapter);
    let now = 100;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const send = (type: string, values: Record<string, number | string> = {}) => {
      const event = Object.assign(new Event(type, { cancelable: true }), {
        button: 2, clientX: 20, clientY: 20, movementX: 0, movementY: 0, ...values,
      });
      target.dispatchEvent(event);
      return event;
    };
    try {
      send('mousedown');
      expect(input.pollFrame().lockOnJustPressed).toBe(false);
      now += 80;
      send('mouseup');
      expect(input.pollFrame().lockOnJustPressed).toBe(true);
      expect(input.pollFrame().lockOnJustPressed).toBe(false);

      send('mousedown');
      send('mousemove', { clientX: 45 });
      send('mouseup', { clientX: 45 });
      const dragged = input.pollFrame();
      expect(dragged.lookDeltaX).toBe(25);
      expect(dragged.lockOnJustPressed).toBe(false);

      send('mousedown');
      now += 300;
      send('mouseup');
      expect(input.pollFrame().lockOnJustPressed).toBe(false);

      send('mousedown');
      send('blur');
      send('mouseup');
      expect(input.pollFrame().lockOnJustPressed).toBe(false);
      expect(send('keydown', { code: 'Tab' }).defaultPrevented).toBe(true);
      expect(input.pollFrame().switchTargetJustPressed).toBe(true);
    } finally {
      input.dispose();
      clock.mockRestore();
    }
  });

  it('applies resistance before shields, rejects friendly fire/grace hits, and emits defeat only once', () => {
    const world = new World();
    const bus = new EventBus<EngineEventMap>();
    const service = new HealthSystemService(world, bus);
    const id = world.createEntity();
    world.addComponent(id, CombatantComponent, {
      faction: 'enemy', archetypeId: 'dummy', displayName: 'Dummy',
      x: 0, y: 0, z: 1, yawRad: 0, hurtboxHeightM: 2, hurtboxRadiusM: 0.4,
      targetable: true, activePhase: 'idle',
    });
    const hp = createHealthData({ maxHealth: 100, resistances: { aether: 0.5 }, postHitGraceDurationSec: 0.1 });
    hp.shieldAmount = 15;
    world.addComponent(id, HealthComponent, hp);
    const request = {
      attackerEntityId: 999, attackerFaction: 'player' as const, targetEntityId: id,
      moveId: 'test', isHeavy: false, rawDamage: 50, element: 'aether' as const,
      poiseDamage: 10, knockbackDirX: 0, knockbackDirZ: 1, knockbackSpeedMps: 0,
      hitX: 0, hitY: 1, hitZ: 1,
    };
    expect(service.applyDamage({ ...request, attackerFaction: 'enemy' }).applied).toBe(false);
    expect(service.applyDamage(request).finalDamage).toBe(10);
    expect(hp.shieldAmount).toBe(0);
    expect(hp.currentHealth).toBe(90);
    expect(service.applyDamage(request).blockedByGraceOrDefeat).toBe(true);
    service.tickEntityTimers(id, 0.2);
    let defeats = 0;
    bus.on('combat:entity-defeated', () => { defeats += 1; });
    expect(service.applyDamage({ ...request, rawDamage: 1000 }).causedDefeat).toBe(true);
    expect(service.applyDamage(request).applied).toBe(false);
    bus.flush();
    expect(defeats).toBe(1);
    expect(world.getComponent(id, CombatantComponent)?.targetable).toBe(false);
    world.dispose();
  });

  it('executes 3-stage buffered light combo, strictly enforces active attack windows, prevents duplicate per-swing hits, and cleaves multiple targets', async () => {
    const world = new World();
    const bus = new EventBus<EngineEventMap>();
    const errorReporter = new RuntimeErrorReporter(bus);
    const assetManager = new AssetManager(bus);
    const assetPipeline = new EnvironmentAssetPipeline(assetManager, bus, errorReporter);
    const matLib = new MaterialLibrary(assetManager, assetPipeline);
    const scene = new THREE.Scene();

    const physics = await PhysicsWorld.create(-24.0);
    physics.addTerrainCollider(() => 0, 80, 16);
    world.registerSystem(physics);

    const input = new InputManager(bus);
    const adapter = new KeyboardMouseAdapter();
    input.registerAdapter(adapter);

    const playerPhys = physics.createCharacterController({
      footX: 0,
      footY: 0.05,
      footZ: 0,
      radius: 0.32,
      totalHeight: 1.72,
    });
    physics.stepManual(1 / 60);

    const rig = new CharacterVisualRig(assetManager, assetPipeline, matLib);
    // Offline fallback rig is sufficient to test authoritative combat window synchronization
    await rig.init(scene);

    const controller = new CharacterControllerSystem(world, input, playerPhys, bus, {
      spawnFootX: 0,
      spawnFootY: 0.05,
      spawnFootZ: 0,
      spawnYawRad: 0,
      getCameraYawRad: () => Math.PI,
    });
    physics.registerHurtboxCollider(playerPhys.collider, controller.entityId);

    const healthService = new HealthSystemService(world, bus);
    const hitDetection = new HitDetectionService(world, physics, healthService);
    const targeting = new TargetingSystem(controller.entityId, input, physics, bus, null);
    const playerCombat = new PlayerCombatSystem(
      world,
      input,
      controller,
      rig,
      healthService,
      hitDetection,
      targeting,
      bus,
    );

    world.registerSystem(playerCombat);
    world.registerSystem(controller);
    world.registerSystem(targeting);

    // Spawn TWO enemy hurtboxes side-by-side at z = +1.55m directly in front of player (+Z)
    const spawnDummyEnemy = (x: number, z: number) => {
      const id = world.createEntity();
      world.addComponent(id, CombatantComponent, {
        faction: 'enemy',
        archetypeId: 'test-construct',
        displayName: 'Test Construct',
        x,
        y: 0.05,
        z,
        yawRad: Math.PI,
        hurtboxHeightM: 1.9,
        hurtboxRadiusM: 0.4,
        targetable: true,
        activePhase: 'idle',
      });
      world.addComponent(id, HealthComponent, createHealthData({ maxHealth: 250, maxPoise: 60 }));
      const ec = physics.createCharacterController({
        footX: x,
        footY: 0.05,
        footZ: z,
        radius: 0.4,
        totalHeight: 1.9,
        collisionGroups: GROUPS_ENEMY_CHARACTER,
      });
      physics.registerHurtboxCollider(ec.collider, id);
      return { id, ec };
    };

    const enemyA = spawnDummyEnemy(-0.35, 1.55);
    const enemyB = spawnDummyEnemy(0.35, 1.55);
    physics.stepManual(1 / 60);

    const damageEvents: EngineEventMap['combat:damage-dealt'][] = [];
    bus.on('combat:damage-dealt', (ev) => damageEvents.push(ev));

    const fixedDt = 1 / 60;
    const stepTick = () => {
      input.pollFrame();
      world.runPhase('fixedUpdate', fixedDt, 0, 1);
      bus.flush();
      world.runPhase('postUpdate', fixedDt, 1, 1);
    };

    // Press Basic Attack (`Mouse0`) to initiate Stage 1 (`activeStartSec = 0.11s`, ~7 ticks)
    adapter.simulateMouseButtonDown(0);
    stepTick();
    adapter.simulateMouseButtonUp(0);

    expect(playerCombat.getTelemetry().combatPhase).toBe('attack-windup');
    expect(playerCombat.getTelemetry().comboStage).toBe(1);
    // CRITICAL §12 CHECK: Zero damage on attack start / windup frames!
    stepTick();
    stepTick();
    expect(damageEvents.length).toBe(0);

    // Advance through Stage 1 active window (`0.11s .. 0.24s` = ~10 more ticks)
    for (let i = 0; i < 12; i += 1) {
      stepTick();
    }

    // Both adjacent enemies should be hit ONCE each during Stage 1 (strictly no duplicate multi-frame hits!)
    const hitsOnAStage1 = damageEvents.filter((e) => e.targetEntityId === enemyA.id);
    const hitsOnBStage1 = damageEvents.filter((e) => e.targetEntityId === enemyB.id);
    expect(hitsOnAStage1.length).toBe(1);
    expect(hitsOnBStage1.length).toBe(1);
    expect(hitsOnAStage1[0]!.moveId).toBe(AETHER_ASTRAL_BLADE_WEAPON.lightCombo[0].id);

    // Buffer Stage 2 during Stage 1 combo window (`t ~ 0.25s`)
    adapter.simulateKeyDown('KeyJ');
    stepTick();
    adapter.simulateKeyUp('KeyJ');

    for (let i = 0; i < 16; i += 1) {
      stepTick();
    }
    expect(damageEvents.some((e) => e.moveId === AETHER_ASTRAL_BLADE_WEAPON.lightCombo[1].id)).toBe(
      true,
    );

    // Buffer Stage 3 finisher during Stage 2 combo window!
    adapter.simulateKeyDown('KeyJ');
    stepTick();
    adapter.simulateKeyUp('KeyJ');

    for (let i = 0; i < 38; i += 1) {
      stepTick();
    }
    expect(damageEvents.some((e) => e.moveId === AETHER_ASTRAL_BLADE_WEAPON.lightCombo[2].id)).toBe(
      true,
    );

    // Verify player recovers cleanly back to 'idle' (never stuck!)
    for (let i = 0; i < 20; i += 1) {
      stepTick();
    }
    expect(playerCombat.getTelemetry().combatPhase).toBe('idle');

    // Now execute Heavy Attack (`KeyE`) and verify higher damage + poise break (`causedStagger: true`)
    const countBeforeHeavy = damageEvents.length;
    adapter.simulateKeyDown('KeyE');
    stepTick();
    adapter.simulateKeyUp('KeyE');

    for (let i = 0; i < 55; i += 1) {
      stepTick();
    }
    const heavyHits = damageEvents.slice(countBeforeHeavy);
    expect(heavyHits.length).toBeGreaterThanOrEqual(2);
    expect(heavyHits[0]!.isHeavy).toBe(true);
    expect(heavyHits[0]!.amount).toBeGreaterThan(hitsOnAStage1[0]!.amount);
    expect(heavyHits[0]!.causedStagger).toBe(true);
    expect(playerCombat.getTelemetry().combatPhase).toBe('idle');

    enemyA.ec.dispose();
    enemyB.ec.dispose();
    rig.dispose();
    controller.dispose();
    playerPhys.dispose();
    physics.dispose();
    matLib.dispose();
    assetPipeline.dispose();
    assetManager.disposeAll();
    input.dispose();
    world.dispose();
  });

  it('reliably evades incoming enemy attacks during directional dodge i-frames, enforces 2-charge cooldown, and handles defeat/revive', async () => {
    const world = new World();
    const bus = new EventBus<EngineEventMap>();
    const errorReporter = new RuntimeErrorReporter(bus);
    const assetManager = new AssetManager(bus);
    const assetPipeline = new EnvironmentAssetPipeline(assetManager, bus, errorReporter);
    const matLib = new MaterialLibrary(assetManager, assetPipeline);
    const scene = new THREE.Scene();

    const physics = await PhysicsWorld.create(-24.0);
    physics.addTerrainCollider(() => 0, 80, 16);
    world.registerSystem(physics);

    const input = new InputManager(bus);
    const adapter = new KeyboardMouseAdapter();
    input.registerAdapter(adapter);

    const playerPhys = physics.createCharacterController({
      footX: 0,
      footY: 0.05,
      footZ: 0,
      radius: 0.32,
      totalHeight: 1.72,
    });
    physics.stepManual(1 / 60);

    const rig = new CharacterVisualRig(assetManager, assetPipeline, matLib);
    await rig.init(scene);

    const controller = new CharacterControllerSystem(world, input, playerPhys, bus, {
      spawnFootX: 0,
      spawnFootY: 0.05,
      spawnFootZ: 0,
      spawnYawRad: 0,
      getCameraYawRad: () => Math.PI,
    });
    physics.registerHurtboxCollider(playerPhys.collider, controller.entityId);

    const healthService = new HealthSystemService(world, bus);
    const hitDetection = new HitDetectionService(world, physics, healthService);
    const targeting = new TargetingSystem(controller.entityId, input, physics, bus, null);
    const playerCombat = new PlayerCombatSystem(
      world,
      input,
      controller,
      rig,
      healthService,
      hitDetection,
      targeting,
      bus,
    );

    world.registerSystem(playerCombat);
    world.registerSystem(controller);

    let evadedEvents = 0;
    bus.on('combat:attack-evaded', () => {
      evadedEvents += 1;
    });

    const fixedDt = 1 / 60;
    const stepTick = () => {
      input.pollFrame();
      world.runPhase('fixedUpdate', fixedDt, 0, 1);
      bus.flush();
    };

    // Trigger directional rightward dodge (`KeyD` + `KeyQ`)
    adapter.simulateKeyDown('KeyD');
    adapter.simulateKeyDown('KeyQ');
    stepTick();
    adapter.simulateKeyUp('KeyQ');

    // Step 3 ticks (`0.05s`) so we are squarely inside dodge i-frames (`0.02s .. 0.28s`)
    stepTick();
    stepTick();
    stepTick();
    adapter.simulateKeyUp('KeyD');

    const playerTfMidDodge = controller.getTransformSnapshot()!;
    // Enemy swings directly onto the player's current world position during active dodge i-frames!
    const swingRecord = { swingId: 1, hitEntities: new Set<number>() };
    hitDetection.beginNewSwing(swingRecord);
    const summary = hitDetection.evaluateActiveMeleeWindow(
      {
        attackerEntityId: 999,
        attackerFaction: 'enemy',
        footX: playerTfMidDodge.currX,
        footY: playerTfMidDodge.currY,
        footZ: playerTfMidDodge.currZ - 1.15,
        yawRad: 0,
        baseAttackPower: 30,
      },
      HOLLOW_GLAIVE_ATTACK_MOVE,
      swingRecord,
    );
    bus.flush();

    expect(summary.evadedCount).toBe(1);
    expect(summary.hitsLanded).toBe(0);
    expect(evadedEvents).toBe(1);
    expect(playerCombat.getTelemetry().currentHealth).toBe(120);
    expect(playerCombat.getTelemetry().dodgeChargesAvailable).toBe(1);

    // Finish Dodge #1, then trigger Dodge #2 immediately -> charges drop to 0 (prevents infinite spam!)
    for (let i = 0; i < 24; i += 1) stepTick();
    adapter.simulateKeyDown('KeyQ');
    stepTick();
    adapter.simulateKeyUp('KeyQ');
    expect(playerCombat.getTelemetry().dodgeChargesAvailable).toBe(0);

    for (let i = 0; i < 24; i += 1) stepTick();
    // Attempt 3rd consecutive dodge before chain cooldown finishes -> blocked!
    adapter.simulateKeyDown('KeyQ');
    stepTick();
    adapter.simulateKeyUp('KeyQ');
    expect(playerCombat.getTelemetry().combatPhase).toBe('idle');

    // Verify defeat & full revive via resetAndRevive()
    let defeatEmitted = false;
    bus.on('combat:entity-defeated', (e) => {
      if (e.entityId === controller.entityId) defeatEmitted = true;
    });
    const fatalOutcome = healthService.applyDamage({
      attackerEntityId: 999,
      attackerFaction: 'enemy',
      targetEntityId: controller.entityId,
      moveId: 'construct-glaive-slash',
      isHeavy: true,
      rawDamage: 500,
      element: 'aether',
      poiseDamage: 80,
      hitX: 0,
      hitY: 1,
      hitZ: 0,
      knockbackDirX: 0,
      knockbackDirZ: 1,
      knockbackSpeedMps: 2.0,
    });
    bus.flush();
    expect(fatalOutcome.causedDefeat).toBe(true);
    expect(defeatEmitted).toBe(true);
    expect(playerCombat.getTelemetry().currentHealth).toBe(0);

    playerCombat.resetAndRevive();
    expect(playerCombat.getTelemetry().currentHealth).toBe(120);

    rig.dispose();
    controller.dispose();
    playerPhys.dispose();
    physics.dispose();
    matLib.dispose();
    assetPipeline.dispose();
    assetManager.disposeAll();
    input.dispose();
    world.dispose();
  });
});
