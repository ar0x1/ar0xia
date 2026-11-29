import * as THREE from 'three/webgpu';
import type { CharacterActionStateId } from '../character/CharacterStates';

export interface AnimationStateDescriptor {
  readonly stateId: CharacterActionStateId;
  readonly clipAliases: readonly string[];
  readonly loop: boolean;
  readonly crossFadeSec: number;
  /** Reference horizontal speed (m/s) at playback rate 1.0 (0 = unscaled by ground speed). */
  readonly referenceSpeedMps: number;
  readonly minTimeScale: number;
  readonly maxTimeScale: number;
}

export const DEFAULT_ANIMATION_STATE_TABLE: readonly AnimationStateDescriptor[] = [
  {
    stateId: 'crouch-idle',
    clipAliases: ['CrouchIdle'],
    loop: true,
    crossFadeSec: 0.18,
    referenceSpeedMps: 0,
    minTimeScale: 1,
    maxTimeScale: 1,
  },
  {
    stateId: 'crouch-walk',
    clipAliases: ['CrouchWalk'],
    loop: true,
    crossFadeSec: 0.16,
    referenceSpeedMps: 1.4,
    minTimeScale: 0.6,
    maxTimeScale: 1.5,
  },
  {
    stateId: 'idle',
    clipAliases: ['Idle', 'idle', 'Stand', 'BreathingIdle'],
    loop: true,
    crossFadeSec: 0.2,
    referenceSpeedMps: 0,
    minTimeScale: 1.0,
    maxTimeScale: 1.0,
  },
  {
    stateId: 'walk',
    clipAliases: ['Walk', 'walk', 'Walking', 'WalkForward'],
    loop: true,
    crossFadeSec: 0.18,
    referenceSpeedMps: 2.4,
    minTimeScale: 0.65,
    maxTimeScale: 1.35,
  },
  {
    stateId: 'run',
    clipAliases: ['Run', 'run', 'Running', 'Jog'],
    loop: true,
    crossFadeSec: 0.16,
    referenceSpeedMps: 5.8,
    minTimeScale: 0.68,
    maxTimeScale: 1.32,
  },
  {
    stateId: 'sprint',
    clipAliases: ['Sprint', 'sprint', 'FastRun', 'DashRun'],
    loop: true,
    crossFadeSec: 0.14,
    referenceSpeedMps: 8.8,
    minTimeScale: 0.78,
    maxTimeScale: 1.35,
  },
  {
    stateId: 'jump',
    clipAliases: ['JumpStart', 'Jump', 'jump_start', 'jump'],
    loop: false,
    crossFadeSec: 0.09,
    referenceSpeedMps: 0,
    minTimeScale: 1.0,
    maxTimeScale: 1.0,
  },
  {
    stateId: 'fall',
    clipAliases: ['Airborne', 'Fall', 'Falling', 'InAir', 'fall'],
    loop: true,
    crossFadeSec: 0.16,
    referenceSpeedMps: 0,
    minTimeScale: 1.0,
    maxTimeScale: 1.0,
  },
  {
    stateId: 'land',
    clipAliases: ['Land', 'Landing', 'JumpLand', 'land'],
    loop: false,
    crossFadeSec: 0.09,
    referenceSpeedMps: 0,
    minTimeScale: 1.1,
    maxTimeScale: 1.1,
  },
  // Pre-wired expandable slots for M4–M6 action-RPG states (§9)
  {
    stateId: 'dodge',
    clipAliases: ['Dodge', 'Dash', 'Evade'],
    loop: false,
    crossFadeSec: 0.06,
    referenceSpeedMps: 0,
    minTimeScale: 1.0,
    maxTimeScale: 1.0,
  },
  {
    stateId: 'climb',
    clipAliases: ['Climb', 'Climbing'],
    loop: true,
    crossFadeSec: 0.15,
    referenceSpeedMps: 1.8,
    minTimeScale: 0.5,
    maxTimeScale: 1.4,
  },
  {
    stateId: 'swim',
    clipAliases: ['Swim', 'Swimming'],
    loop: true,
    crossFadeSec: 0.22,
    referenceSpeedMps: 3.0,
    minTimeScale: 0.7,
    maxTimeScale: 1.3,
  },
  {
    stateId: 'combat',
    clipAliases: ['Attack1', 'LightAttack', 'CombatSlash'],
    loop: false,
    crossFadeSec: 0.08,
    referenceSpeedMps: 0,
    minTimeScale: 1.0,
    maxTimeScale: 1.0,
  },
  {
    stateId: 'ability',
    clipAliases: ['Skill', 'ResonanceSkill', 'SpecialAbility'],
    loop: false,
    crossFadeSec: 0.08,
    referenceSpeedMps: 0,
    minTimeScale: 1.0,
    maxTimeScale: 1.0,
  },
  {
    stateId: 'interact',
    clipAliases: ['Interact', 'Activate'],
    loop: false,
    crossFadeSec: 0.15,
    referenceSpeedMps: 0,
    minTimeScale: 1.0,
    maxTimeScale: 1.0,
  },
  {
    stateId: 'stunned',
    clipAliases: ['Stunned', 'HitStagger'],
    loop: true,
    crossFadeSec: 0.08,
    referenceSpeedMps: 0,
    minTimeScale: 1.0,
    maxTimeScale: 1.0,
  },
  {
    stateId: 'knockback',
    clipAliases: ['Knockback', 'HitLaunch'],
    loop: false,
    crossFadeSec: 0.06,
    referenceSpeedMps: 0,
    minTimeScale: 1.0,
    maxTimeScale: 1.0,
  },
];

interface BoundStateEntry {
  readonly descriptor: AnimationStateDescriptor;
  readonly action: THREE.AnimationAction;
  readonly clipName: string;
}

/**
 * Reusable Skeletal Character Animation Controller (M0 Doc 03 System #07).
 *
 * Wraps Three.js `AnimationMixer` with:
 * - State-driven clip resolution (case-insensitive alias matching for drop-in artist .glbs)
 * - Smooth cross-fading (`crossFadeTo`) without blend popping
 * - Ground-speed-synchronized playback scaling to prevent foot sliding
 * - One-shot `LoopOnce` clamp handling (`jump` -> `fall` handoff)
 * - Deterministic cleanup on character teardown
 */
export class CharacterAnimationController {
  public readonly mixer: THREE.AnimationMixer;

  private readonly stateEntries = new Map<CharacterActionStateId, BoundStateEntry>();
  private readonly allClipsByLowerName = new Map<
    string,
    { readonly action: THREE.AnimationAction; readonly clipName: string }
  >();
  private readonly resolvedClipMap: Record<string, string> = {};
  private activeStateId: CharacterActionStateId | null = null;
  private activeEntry: BoundStateEntry | null = null;
  private activeOverrideAction: THREE.AnimationAction | null = null;
  private activeOverrideClipName: string | null = null;
  private pendingOverrideFade: THREE.AnimationAction | null = null;
  private disposed = false;

  private readonly onActionFinished = (event: { action: THREE.AnimationAction }): void => {
    if (
      this.activeStateId === 'jump' &&
      this.activeEntry &&
      event.action === this.activeEntry.action
    ) {
      // Seamless automatic blend from JumpStart launch into Airborne loop if still ascending
      this.transitionTo('fall', 0);
    }
  };

  public constructor(
    private readonly rootObject: THREE.Object3D,
    clips: readonly THREE.AnimationClip[],
    descriptors: readonly AnimationStateDescriptor[] = DEFAULT_ANIMATION_STATE_TABLE,
  ) {
    this.mixer = new THREE.AnimationMixer(rootObject);
    this.mixer.addEventListener('finished', this.onActionFinished);

    this.bindClips(clips, descriptors);
  }

  public get hasAnimations(): boolean {
    return this.stateEntries.size > 0;
  }

  public get currentState(): CharacterActionStateId | null {
    return this.activeStateId;
  }

  public get activeClipName(): string {
    return this.activeOverrideClipName ?? this.activeEntry?.clipName ?? 'none';
  }

  public hasNamedClip(alias: string): boolean {
    return this.allClipsByLowerName.has(alias.trim().toLowerCase());
  }

  /**
   * Plays a specific combat/reaction AnimationClip by alias (e.g. `Attack2`, `Attack3`,
   * `HeavyAttack`, `Dodge`, `HitReact`, `Defeat`) with smooth cross-fading.
   */
  public playClipOverride(
    clipAliases: readonly string[],
    options?: {
      readonly crossFadeSec?: number;
      readonly timeScale?: number;
      readonly loop?: boolean;
    },
  ): boolean {
    if (this.disposed) return false;

    let found: { readonly action: THREE.AnimationAction; readonly clipName: string } | undefined;
    for (let i = 0; i < clipAliases.length; i += 1) {
      const candidate = this.allClipsByLowerName.get(clipAliases[i]!.trim().toLowerCase());
      if (candidate) {
        found = candidate;
        break;
      }
    }
    if (!found) return false;

    const prevAction =
      this.activeOverrideAction ?? this.pendingOverrideFade ?? this.activeEntry?.action ?? null;
    this.pendingOverrideFade = null;
    const nextAction = found.action;
    const loop = options?.loop ?? false;
    const fadeSec = options?.crossFadeSec ?? 0.07;
    const timeScale = options?.timeScale ?? 1.0;

    if (loop) {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.clampWhenFinished = false;
    } else {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    }

    nextAction.enabled = true;
    nextAction.reset();
    nextAction.setEffectiveWeight(1.0);
    nextAction.setEffectiveTimeScale(timeScale);
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, fadeSec, false);
    }

    this.activeOverrideAction = nextAction;
    this.activeOverrideClipName = found.clipName;
    return true;
  }

  public clearClipOverride(): void {
    if (!this.activeOverrideAction) return;
    // Keep the outgoing action until the next locomotion transition can crossfade
    // it. Dropping this reference alone leaves a clamped attack at full weight.
    this.pendingOverrideFade = this.activeOverrideAction;
    this.activeOverrideAction = null;
    this.activeOverrideClipName = null;
    this.activeEntry = null;
    this.activeStateId = null;
  }

  public get boundStates(): readonly CharacterActionStateId[] {
    return Array.from(this.stateEntries.keys());
  }

  public getResolvedClipMap(): Readonly<Record<string, string>> {
    return this.resolvedClipMap;
  }

  public hasStateClip(stateId: CharacterActionStateId): boolean {
    return this.stateEntries.has(stateId);
  }

  /**
   * Synchronizes the skeletal animation state and playback speed with the character's
   * authoritative locomotion state and horizontal speed, then advances the mixer.
   */
  public syncAndStep(
    targetState: CharacterActionStateId,
    planarSpeedMps: number,
    dtSec: number,
  ): void {
    if (this.disposed || this.stateEntries.size === 0) return;

    if (this.activeOverrideAction) {
      // If controller returned to a standard grounded/airborne locomotion state, hand off smoothly
      const isLocomotionState =
        targetState === 'crouch-idle' || targetState === 'crouch-walk' ||
        targetState === 'idle' ||
        targetState === 'walk' ||
        targetState === 'run' ||
        targetState === 'sprint' ||
        targetState === 'jump' ||
        targetState === 'fall' ||
        targetState === 'land';
      if (isLocomotionState) {
        this.clearClipOverride();
        this.transitionTo(targetState, planarSpeedMps);
      } else {
        this.activeStateId = targetState;
        this.mixer.update(dtSec);
        return;
      }
    }

    // Keep JumpStart -> Airborne handoff smooth if JumpStart already finished
    if (
      targetState === 'jump' &&
      this.activeStateId === 'fall' &&
      this.stateEntries.get('jump')?.action.paused
    ) {
      // Already completed JumpStart clip and transitioned into Airborne
    } else if (targetState !== this.activeStateId) {
      this.transitionTo(targetState, planarSpeedMps);
    }

    if (this.activeEntry) {
      const desc = this.activeEntry.descriptor;
      if (desc.referenceSpeedMps > 0) {
        const rawScale = planarSpeedMps / desc.referenceSpeedMps;
        const clampedScale = Math.max(desc.minTimeScale, Math.min(desc.maxTimeScale, rawScale));
        this.activeEntry.action.setEffectiveTimeScale(
          THREE.MathUtils.damp(
            this.activeEntry.action.getEffectiveTimeScale(),
            clampedScale,
            14,
            Math.max(0, dtSec),
          ),
        );
      } else {
        this.activeEntry.action.setEffectiveTimeScale(desc.minTimeScale);
      }
    }

    this.mixer.update(dtSec);
  }

  public transitionTo(
    stateId: CharacterActionStateId,
    planarSpeedMps: number = 0,
  ): boolean {
    let nextEntry = this.stateEntries.get(stateId);
    if (!nextEntry) {
      // Fallback hierarchy if an external asset omits e.g. Sprint or Land
      if (stateId === 'sprint') nextEntry = this.stateEntries.get('run');
      else if (stateId === 'walk') nextEntry = this.stateEntries.get('run');
      else if (stateId === 'jump' || stateId === 'land') {
        nextEntry = this.stateEntries.get('fall') ?? this.stateEntries.get('idle');
      } else {
        nextEntry = this.stateEntries.get('idle');
      }
    }
    if (!nextEntry) return false;

    const prevEntry = this.activeEntry;
    const prevAction = this.pendingOverrideFade ?? prevEntry?.action ?? null;
    this.pendingOverrideFade = null;
    this.activeStateId = stateId;
    this.activeEntry = nextEntry;

    if (prevEntry === nextEntry) {
      if (!nextEntry.descriptor.loop) {
        nextEntry.action.reset().play();
      }
      return true;
    }

    const nextAction = nextEntry.action;
    nextAction.enabled = true;
    nextAction.reset();
    nextAction.setEffectiveWeight(1.0);

    if (nextEntry.descriptor.referenceSpeedMps > 0) {
      const initScale = Math.max(
        nextEntry.descriptor.minTimeScale,
        Math.min(
          nextEntry.descriptor.maxTimeScale,
          planarSpeedMps / nextEntry.descriptor.referenceSpeedMps,
        ),
      );
      nextAction.setEffectiveTimeScale(initScale);
    } else {
      nextAction.setEffectiveTimeScale(nextEntry.descriptor.minTimeScale);
    }

    // Preserve footfall phase across walk/run/sprint instead of resetting both
    // feet to frame zero at every gait change.
    if (
      prevEntry &&
      ['walk', 'run', 'sprint'].includes(prevEntry.descriptor.stateId) &&
      ['walk', 'run', 'sprint'].includes(nextEntry.descriptor.stateId)
    ) {
      const phase = (prevEntry.action.time / prevEntry.action.getClip().duration) % 1;
      nextAction.time = phase * nextAction.getClip().duration;
    }
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, nextEntry.descriptor.crossFadeSec, false);
    }

    return true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.removeEventListener('finished', this.onActionFinished);
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.rootObject);
    this.stateEntries.clear();
    this.allClipsByLowerName.clear();
    this.activeEntry = null;
    this.activeStateId = null;
    this.activeOverrideAction = null;
    this.activeOverrideClipName = null;
    this.pendingOverrideFade = null;
  }

  private bindClips(
    clips: readonly THREE.AnimationClip[],
    descriptors: readonly AnimationStateDescriptor[],
  ): void {
    if (clips.length === 0) return;

    const lowerLookup = new Map<string, THREE.AnimationClip>();
    for (let i = 0; i < clips.length; i += 1) {
      const clip = clips[i]!;
      const lower = clip.name.trim().toLowerCase();
      lowerLookup.set(lower, clip);
      this.allClipsByLowerName.set(lower, {
        action: this.mixer.clipAction(clip),
        clipName: clip.name,
      });
    }

    for (let i = 0; i < descriptors.length; i += 1) {
      const desc = descriptors[i]!;
      let matchedClip: THREE.AnimationClip | undefined;

      for (let a = 0; a < desc.clipAliases.length; a += 1) {
        const alias = desc.clipAliases[a]!.toLowerCase();
        const exact = lowerLookup.get(alias);
        if (exact) {
          matchedClip = exact;
          break;
        }
      }

      if (!matchedClip) continue;

      const cached = this.allClipsByLowerName.get(matchedClip.name.trim().toLowerCase());
      const action = cached ? cached.action : this.mixer.clipAction(matchedClip);
      if (desc.loop) {
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.clampWhenFinished = false;
      } else {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }

      this.stateEntries.set(desc.stateId, {
        descriptor: desc,
        action,
        clipName: matchedClip.name,
      });
      this.resolvedClipMap[desc.stateId] = matchedClip.name;
    }
  }
}
