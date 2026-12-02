import { importedSceneryResponse } from '../assets/ImportedSceneryFixture';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { EnemySystem } from '../../src/ai/enemy/EnemySystem';
import {
  COMBAT_PROVING_RING_CENTER,
  DEFAULT_REGION_01_ENEMY_SPAWNS,
  type EnemyAIStateId,
  HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
} from '../../src/ai/enemy/EnemyTypes';
import { AssetManager } from '../../src/assets/AssetManager';
import {
  ENVIRONMENT_ASSET_MANIFEST,
  EnvironmentAssetPipeline,
} from '../../src/assets/EnvironmentAssetPipeline';
import {
  CharacterControllerSystem,
  CharacterVisualSyncSystem,
} from '../../src/character/CharacterControllerSystem';
import { CharacterVisualRig } from '../../src/character/CharacterVisualRig';
import { ThirdPersonCameraSystem } from '../../src/character/ThirdPersonCameraSystem';
import { GRAPHICS_PRESETS, LIGHTING_MOODS } from '../../src/config/EngineConfig';
import { World } from '../../src/core/ecs/World';
import type { EngineEventMap } from '../../src/core/EngineEvents';
import { EventBus } from '../../src/core/EventBus';
import { InputManager } from '../../src/core/input/InputManager';
import { KeyboardMouseAdapter } from '../../src/core/input/KeyboardMouseAdapter';
import { RuntimeErrorReporter } from '../../src/core/RuntimeErrorReporter';
import { HealthComponent, HealthSystemService } from '../../src/gameplay/combat/HealthComponent';
import { HitDetectionService } from '../../src/gameplay/combat/HitDetectionService';
import { PlayerCombatSystem } from '../../src/gameplay/combat/PlayerCombatSystem';
import { TargetingSystem } from '../../src/gameplay/combat/TargetingSystem';
import {
  AETHER_ASTRAL_BLADE_WEAPON,
  WeaponVisualAttachment,
} from '../../src/gameplay/combat/WeaponTypes';
import { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import { AnimeEnvironmentScene } from '../../src/rendering/environment/AnimeEnvironmentScene';
import { TerrainHeightfield } from '../../src/rendering/environment/TerrainHeightfield';
import { MaterialLibrary } from '../../src/rendering/MaterialLibrary';
import { CombatVfxSystem } from '../../src/vfx/CombatVfxSystem';

interface NodeFsSubset {
  readFileSync(path: string): Uint8Array;
}

async function readBinaryFile(relPath: string): Promise<ArrayBuffer> {
  const fsSpecifier = 'node:fs';
  const fsMod = (await import(/* @vite-ignore */ fsSpecifier)) as unknown as NodeFsSubset;
  const bytes = fsMod.readFileSync(relPath);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

describe('M5 Original Rigged Enemy AI (All 9 States), Targeting, Weapon Socket & World Arena Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('loads rigged Hollow Aether Construct & Astral Blade .glbs, exercises all 9 AI states, telegraphs enemy attacks, supports Lock-On & Target Switching, and cleans up with zero leaks', async () => {
    const wayfarerGlb = await readBinaryFile(
      `public/${ENVIRONMENT_ASSET_MANIFEST.models.wayfarerPrototype.url.replace(/^\.\//, '')}`,
    );
    const bladeGlb = await readBinaryFile(
      `public/${ENVIRONMENT_ASSET_MANIFEST.models.aetherAstralBlade.url.replace(/^\.\//, '')}`,
    );
    const constructGlb = await readBinaryFile(
      `public/${ENVIRONMENT_ASSET_MANIFEST.models.hollowAetherConstruct.url.replace(/^\.\//, '')}`,
    );

    const world = new World();
    const bus = new EventBus<EngineEventMap>();
    const errorReporter = new RuntimeErrorReporter(bus);
    const assetManager = new AssetManager(bus);
    const assetPipeline = new EnvironmentAssetPipeline(assetManager, bus, errorReporter);
    const matLib = new MaterialLibrary(assetManager, assetPipeline);
    const scene = new THREE.Scene();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        const scenery = importedSceneryResponse(url); if (scenery) return scenery;
        const buf = url.includes('wayfarer')
          ? wayfarerGlb
          : url.includes('blade')
            ? bladeGlb
            : constructGlb;
        return new Response(buf.slice(0), {
          status: 200,
          headers: {
            'Content-Type': 'model/gltf-binary',
            'Content-Length': String(buf.byteLength),
          },
        });
      }),
    );

    const heightfield = new TerrainHeightfield();
    // Verify Sunbreeze Proving Ring is spacious and flat (`slope < 0.01`)
    expect(
      heightfield.sampleSlope(COMBAT_PROVING_RING_CENTER.x, COMBAT_PROVING_RING_CENTER.z),
    ).toBeLessThan(0.01);

    const physics = await PhysicsWorld.create(-24.0);
    physics.addTerrainCollider((x, z) => heightfield.sampleHeight(x, z), 160, 48);
    world.registerSystem(physics);

    const input = new InputManager(bus);
    const adapter = new KeyboardMouseAdapter();
    input.registerAdapter(adapter);

    const arenaX = COMBAT_PROVING_RING_CENTER.x;
    const arenaZ = COMBAT_PROVING_RING_CENTER.z;
    const arenaY = heightfield.sampleHeight(arenaX, arenaZ) + 0.05;

    const playerPhys = physics.createCharacterController({
      footX: arenaX,
      footY: arenaY,
      footZ: arenaZ + 18.0, // Initially 18m outside detectRangeM (13.5m) so enemy starts in idle -> patrol!
      radius: 0.32,
      totalHeight: 1.72,
    });
    physics.stepManual(1 / 60);

    const rig = new CharacterVisualRig(assetManager, assetPipeline, matLib);
    // This historical integration deliberately exercises the original M5 rig.
    await rig.init(scene, { assetId: "char:gltf:wayfarer-prototype", assetUrl: "./assets/models/ar0xia-wayfarer-prototype.glb" });
    expect(rig.isUsingFallbackPrototype).toBe(false);
    // Verify M5 combat clips exist on Wayfarer rig
    expect(rig.animationController?.hasNamedClip('Attack1')).toBe(true);
    expect(rig.animationController?.hasNamedClip('Attack2')).toBe(true);
    expect(rig.animationController?.hasNamedClip('Attack3')).toBe(true);
    expect(rig.animationController?.hasNamedClip('HeavyAttack')).toBe(true);
    expect(rig.animationController?.hasNamedClip('Dodge')).toBe(true);

    // Attach Astral Blade .glb to HandR bone socket
    const weaponAttach = new WeaponVisualAttachment(assetManager, assetPipeline);
    const handR = rig.findBoneByName(AETHER_ASTRAL_BLADE_WEAPON.attachBoneName);
    expect(handR).not.toBeNull();
    const bladeMat = matLib.createAnimeCharacterMaterial('test:mat:blade');
    await weaponAttach.equipToSocket(AETHER_ASTRAL_BLADE_WEAPON, handR!, bladeMat);
    expect(handR!.children).toContain(weaponAttach.socketGroup);

    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 500);
    const controller = new CharacterControllerSystem(world, input, playerPhys, bus, {
      spawnFootX: arenaX,
      spawnFootY: arenaY,
      spawnFootZ: arenaZ + 18.0,
      spawnYawRad: Math.PI,
      getCameraYawRad: () => 0,
    });
    physics.registerHurtboxCollider(playerPhys.collider, controller.entityId);

    const visualSync = new CharacterVisualSyncSystem(controller.entityId, rig);
    const tpCam = new ThirdPersonCameraSystem(camera, input, controller, physics, 0, 0.22);

    const healthService = new HealthSystemService(world, bus);
    const targeting = new TargetingSystem(controller.entityId, input, physics, bus, tpCam);

    let enemySystem!: EnemySystem;
    let playerCombat!: PlayerCombatSystem;

    const hitDetection = new HitDetectionService(
      world,
      physics,
      healthService,
      (targetId, outcome, kvx, kvz) => {
        if (targetId === controller.entityId) {
          playerCombat.notifyDamaged(outcome.causedStagger, outcome.causedDefeat, kvx, kvz);
        } else {
          enemySystem.notifyEnemyDamaged(targetId, outcome, kvx, kvz);
        }
      },
    );

    playerCombat = new PlayerCombatSystem(
      world,
      input,
      controller,
      rig,
      healthService,
      hitDetection,
      targeting,
      bus,
    );

    enemySystem = new EnemySystem(
      world,
      scene,
      physics,
      heightfield,
      assetManager,
      assetPipeline,
      matLib,
      healthService,
      hitDetection,
      bus,
      controller.entityId,
    );

    // Spawn 2 Hollow Aether Constructs in the Sunbreeze Proving Ring
    const enemy1Id = await enemySystem.spawnEnemy({
      spawnId: 'arena-construct-1',
      archetype: HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
      anchorX: arenaX,
      anchorZ: arenaZ,
      initialYawRad: 0,
      patrolOffsets: [
        [0, 0],
        [3.5, 0],
      ],
    });
    const enemy2Id = await enemySystem.spawnEnemy({
      spawnId: 'arena-construct-2',
      archetype: HOLLOW_AETHER_CONSTRUCT_ARCHETYPE,
      anchorX: arenaX + 4.5,
      anchorZ: arenaZ - 2.0,
      initialYawRad: 0,
      patrolOffsets: [
        [0, 0],
        [2.5, 2.5],
      ],
    });

    // Verify enemy model is a genuine multi-bone SkinnedMesh construct (NOT a simple cube!)
    let foundEnemySkinnedMesh = false;
    let enemyBoneCount = 0;
    scene.traverse((obj) => {
      if (obj.name.startsWith('Enemy_arena-construct-1')) {
        obj.traverse((child) => {
          const skinned = child as THREE.SkinnedMesh;
          if (skinned.isSkinnedMesh && skinned.skeleton) {
            foundEnemySkinnedMesh = true;
            enemyBoneCount = skinned.skeleton.bones.length;
          }
        });
      }
    });
    expect(foundEnemySkinnedMesh).toBe(true);
    expect(enemyBoneCount).toBeGreaterThanOrEqual(15);

    const vfx = new CombatVfxSystem(scene, assetManager, bus);

    world.registerSystem(playerCombat);
    world.registerSystem(controller);
    world.registerSystem(enemySystem);
    world.registerSystem(visualSync);
    world.registerSystem(enemySystem.renderSyncSystem);
    world.registerSystem(targeting);
    world.registerSystem(tpCam);
    world.registerSystem(vfx);

    let frame = 0;
    const enemyAttackFrames = new Map<number, number>();
    bus.on('combat:attack-started', (event) => {
      if (event.faction === 'enemy') enemyAttackFrames.set(event.attackerEntityId, frame);
    });
    bus.on('combat:damage-dealt', (event) => {
      if (event.targetFaction === 'player') {
        const start = enemyAttackFrames.get(event.attackerEntityId);
        expect(start).toBeDefined();
        expect((frame - start!) / 60).toBeGreaterThanOrEqual(0.44 - 1 / 60);
      }
    });
    const observedStates = new Set<EnemyAIStateId>();
    const fixedDt = 1 / 60;
    const stepFrame = () => {
      frame += 1;
      input.pollFrame();
      world.runPhase('fixedUpdate', fixedDt, 0, 1);
      bus.flush();
      world.runPhase('postUpdate', fixedDt, 1, 1);
      const st = enemySystem.getEnemyState(enemy1Id);
      if (st) observedStates.add(st);
    };

    // 1 & 2. Verify IDLE -> PATROL when player is outside detection radius
    stepFrame();
    expect(observedStates.has('idle')).toBe(true);
    for (let i = 0; i < 95; i += 1) stepFrame();
    expect(observedStates.has('patrol')).toBe(true);

    // 3, 4, 5, 6, 7. Teleport player to 8.5m inside detection radius -> DETECT -> ALERT -> APPROACH -> ATTACK -> RECOVER!
    playerPhys.teleportFootPosition(arenaX, arenaY, arenaZ + 8.5);
    let playerTookEnemyHit = false;
    bus.on('combat:damage-dealt', (e) => {
      if (e.targetEntityId === controller.entityId) playerTookEnemyHit = true;
    });

    for (let i = 0; i < 240; i += 1) {
      stepFrame();
    }

    expect(observedStates.has('detect')).toBe(true);
    expect(observedStates.has('alert')).toBe(true);
    expect(observedStates.has('approach')).toBe(true);
    expect(observedStates.has('attack')).toBe(true);
    expect(observedStates.has('recover')).toBe(true);
    expect(playerTookEnemyHit).toBe(true);
    expect(playerCombat.getTelemetry().currentHealth).toBeLessThan(120);

    // Verify Lock-On (`KeyU`) and Target Switching (`Tab`) between Enemy 1 & Enemy 2
    adapter.simulateKeyDown('KeyU');
    stepFrame();
    adapter.simulateKeyUp('KeyU');
    expect(targeting.isLockedOn).toBe(true);
    const firstLocked = targeting.lockedTargetEntityId;
    expect([enemy1Id, enemy2Id]).toContain(firstLocked);

    adapter.simulateKeyDown('Tab');
    stepFrame();
    adapter.simulateKeyUp('Tab');
    expect(targeting.lockedTargetEntityId).not.toBe(firstLocked);

    // Switch back to Enemy 1 and strike with Heavy Attacks -> 8. STAGGERED -> 9. DEFEATED!
    if (targeting.lockedTargetEntityId !== enemy1Id) {
      adapter.simulateKeyDown('Tab');
      stepFrame();
      adapter.simulateKeyUp('Tab');
    }
    expect(targeting.lockedTargetEntityId).toBe(enemy1Id);

    // Position player in melee range of Enemy 1 and execute Heavy Attacks until Enemy 1 is defeated
    const e1Snap = enemySystem.getHudSnapshots()[0]!;
    playerPhys.teleportFootPosition(e1Snap.worldX, arenaY, e1Snap.worldZ + 1.45);
    stepFrame();

    for (let strike = 0; strike < 4; strike += 1) {
      adapter.simulateKeyDown('KeyE');
      stepFrame();
      adapter.simulateKeyUp('KeyE');
      for (let t = 0; t < 75; t += 1) stepFrame();
      const hp1 = world.getComponent(enemy1Id, HealthComponent)!;
      if (hp1.defeated) break;
      const snapNow = enemySystem.getHudSnapshots()[0]!;
      playerPhys.teleportFootPosition(snapNow.worldX, arenaY, snapNow.worldZ + 1.45);
    }

    expect(observedStates.has('staggered')).toBe(true);
    expect(observedStates.has('defeated')).toBe(true);
    expect(enemySystem.getEnemyState(enemy1Id)).toBe('defeated');

    // Verify lock-on automatically handed off away from the defeated Enemy 1!
    expect(targeting.lockedTargetEntityId).not.toBe(enemy1Id);

    // Escape beyond aggro range: lock-on clears and remaining construct resumes patrol.
    playerPhys.teleportFootPosition(arenaX - 50, arenaY, arenaZ + 30);
    for (let i = 0; i < 100; i += 1) stepFrame();
    expect(targeting.isLockedOn).toBe(false);
    expect(['idle', 'patrol']).toContain(enemySystem.getEnemyState(enemy2Id));

    // Verify zero-leak disposal across all M5 assets & systems
    vfx.dispose();
    enemySystem.dispose();
    weaponAttach.dispose();
    rig.dispose();
    controller.dispose();
    playerPhys.dispose();
    physics.dispose();
    matLib.dispose();
    assetPipeline.dispose();
    assetManager.disposeAll();
    input.dispose();
    world.dispose();

    expect(assetManager.getDiagnostics().residentCount).toBe(0);
    expect(assetManager.getDiagnostics().accountedBytes).toBe(0);
  });

  it('spawns all 5 Region 01 open-world constructs across Aurelia Resonance Basin without breaking M4 world landmarks or CPU frame budget', async () => {
    const archGlb = await readBinaryFile(
      `public/${ENVIRONMENT_ASSET_MANIFEST.models.ancientWaystoneArch.url.replace(/^\.\//, '')}`,
    );
    const spireGlb = await readBinaryFile(
      `public/${ENVIRONMENT_ASSET_MANIFEST.models.heliosAetherSpire.url.replace(/^\.\//, '')}`,
    );
    const cottageGlb = await readBinaryFile(
      `public/${ENVIRONMENT_ASSET_MANIFEST.models.windchimeCottage.url.replace(/^\.\//, '')}`,
    );
    const constructGlb = await readBinaryFile(
      `public/${ENVIRONMENT_ASSET_MANIFEST.models.hollowAetherConstruct.url.replace(/^\.\//, '')}`,
    );

    const world = new World();
    const bus = new EventBus<EngineEventMap>();
    const errorReporter = new RuntimeErrorReporter(bus);
    const assetManager = new AssetManager(bus);
    const assetPipeline = new EnvironmentAssetPipeline(assetManager, bus, errorReporter);
    const scene = new THREE.Scene();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        const scenery = importedSceneryResponse(url); if (scenery) return scenery;
        const buf = url.includes('helios')
          ? spireGlb
          : url.includes('cottage')
            ? cottageGlb
            : url.includes('construct')
              ? constructGlb
              : archGlb;
        return new Response(buf.slice(0), {
          status: 200,
          headers: {
            'Content-Type': 'model/gltf-binary',
            'Content-Length': String(buf.byteLength),
          },
        });
      }),
    );

    const physics = await PhysicsWorld.create(-24.0);
    world.registerSystem(physics);

    const envScene = new AnimeEnvironmentScene(
      scene,
      world,
      assetManager,
      assetPipeline,
      GRAPHICS_PRESETS.high,
      LIGHTING_MOODS.morning,
      false,
    );
    await envScene.init(physics);

    const playerEntity = world.createEntity();
    const healthService = new HealthSystemService(world, bus);
    const hitDetection = new HitDetectionService(world, physics, healthService);
    const enemySystem = new EnemySystem(
      world,
      scene,
      physics,
      envScene.heightfield,
      assetManager,
      assetPipeline,
      envScene.materialLibrary,
      healthService,
      hitDetection,
      bus,
      playerEntity,
    );
    await enemySystem.initSpawns(DEFAULT_REGION_01_ENEMY_SPAWNS);
    world.registerSystem(enemySystem);
    world.registerSystem(enemySystem.renderSyncSystem);

    expect(enemySystem.totalSpawnedCount).toBe(5);
    expect(enemySystem.activeLivingCount).toBe(5);

    // Step 120 frames of full world + 5 enemy AI constructs and measure real step time
    const samples: number[] = [];
    const t0 = performance.now();
    for (let f = 0; f < 120; f += 1) {
      const start = performance.now();
      world.runPhase('fixedUpdate', 1 / 60, 0, f + 1);
      bus.flush();
      world.runPhase('postUpdate', 1 / 60, 1.0, f + 1);
      samples.push(performance.now() - start);
    }
    const avgStepMs = (performance.now() - t0) / 120;
    expect(avgStepMs).toBeLessThan(4.5);
    let meshes = 0;
    let instancedBatches = 0;
    let skinnedMeshes = 0;
    let effectiveTriangles = 0;
    scene.traverseVisible((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const instanced = mesh as THREE.InstancedMesh;
      if (instanced.isInstancedMesh && instanced.count <= 0) return;
      meshes += 1;
      if (instanced.isInstancedMesh) instancedBatches += 1;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshes += 1;
      const tris = (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
      effectiveTriangles += tris * (instanced.isInstancedMesh ? instanced.count : 1);
    });
    console.info('M5_HEADLESS_WORLD_METRICS', JSON.stringify({
      scope: 'High preset world + 5 patrolling enemies; no player/rendering/HUD/audio',
      samples: samples.length, meanStepMs: avgStepMs,
      p95StepMs: samples.sort((a, b) => a - b)[Math.floor(samples.length * 0.95)],
      visibleMeshBatches: meshes, instancedBatches, skinnedMeshes,
      effectiveTriangles: Math.round(effectiveTriangles), colliders: physics.colliderCount,
      assetDiagnostics: assetManager.getDiagnostics(),
    }));

    enemySystem.dispose();
    envScene.dispose();
    physics.dispose();
    assetPipeline.dispose();
    assetManager.disposeAll();
    world.dispose();

    expect(assetManager.getDiagnostics().residentCount).toBe(0);
    expect(assetManager.getDiagnostics().accountedBytes).toBe(0);
  });
});
