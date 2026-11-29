/**
 * Core M3 locomotion states (§4 Character Movement).
 */
export type LocomotionStateId =
  | 'crouch-idle'
  | 'crouch-walk'
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'fall'
  | 'land';

/**
 * Planned future action-RPG states (§9 Animation & Movement State Architecture).
 * Defined as typed extension slots so M4–M6 combat, traversal, and reaction
 * modules plug into the controller and animation table without refactoring.
 */
export type FutureCharacterStateId =
  | 'dodge'
  | 'climb'
  | 'swim'
  | 'combat'
  | 'ability'
  | 'interact'
  | 'stunned'
  | 'knockback';

export type CharacterActionStateId = LocomotionStateId | FutureCharacterStateId;

export interface CharacterStateMetadata {
  readonly id: CharacterActionStateId;
  readonly label: string;
  readonly category: 'grounded' | 'airborne' | 'traversal' | 'action' | 'reaction';
  readonly allowsStandardMovement: boolean;
  readonly allowsJump: boolean;
}

export const CHARACTER_STATE_METADATA: Readonly<
  Record<CharacterActionStateId, CharacterStateMetadata>
> = {
  'crouch-idle': {
    id: 'crouch-idle', label: 'Crouching', category: 'grounded',
    allowsStandardMovement: true, allowsJump: false,
  },
  'crouch-walk': {
    id: 'crouch-walk', label: 'Crouch walking', category: 'grounded',
    allowsStandardMovement: true, allowsJump: false,
  },
  idle: {
    id: 'idle',
    label: 'Idle',
    category: 'grounded',
    allowsStandardMovement: true,
    allowsJump: true,
  },
  walk: {
    id: 'walk',
    label: 'Walking',
    category: 'grounded',
    allowsStandardMovement: true,
    allowsJump: true,
  },
  run: {
    id: 'run',
    label: 'Running',
    category: 'grounded',
    allowsStandardMovement: true,
    allowsJump: true,
  },
  sprint: {
    id: 'sprint',
    label: 'Sprinting',
    category: 'grounded',
    allowsStandardMovement: true,
    allowsJump: true,
  },
  jump: {
    id: 'jump',
    label: 'Jumping',
    category: 'airborne',
    allowsStandardMovement: true,
    allowsJump: false,
  },
  fall: {
    id: 'fall',
    label: 'Falling',
    category: 'airborne',
    allowsStandardMovement: true,
    allowsJump: false,
  },
  land: {
    id: 'land',
    label: 'Landing',
    category: 'grounded',
    allowsStandardMovement: true,
    allowsJump: true,
  },
  // Future M4–M6 state descriptors (not active in M3 gameplay)
  dodge: {
    id: 'dodge',
    label: 'Dodging',
    category: 'action',
    allowsStandardMovement: false,
    allowsJump: false,
  },
  climb: {
    id: 'climb',
    label: 'Climbing',
    category: 'traversal',
    allowsStandardMovement: false,
    allowsJump: true,
  },
  swim: {
    id: 'swim',
    label: 'Swimming',
    category: 'traversal',
    allowsStandardMovement: false,
    allowsJump: false,
  },
  combat: {
    id: 'combat',
    label: 'Combat',
    category: 'action',
    allowsStandardMovement: false,
    allowsJump: false,
  },
  ability: {
    id: 'ability',
    label: 'Resonance Skill',
    category: 'action',
    allowsStandardMovement: false,
    allowsJump: false,
  },
  interact: {
    id: 'interact',
    label: 'Interacting',
    category: 'action',
    allowsStandardMovement: false,
    allowsJump: false,
  },
  stunned: {
    id: 'stunned',
    label: 'Stunned',
    category: 'reaction',
    allowsStandardMovement: false,
    allowsJump: false,
  },
  knockback: {
    id: 'knockback',
    label: 'Knockback',
    category: 'reaction',
    allowsStandardMovement: false,
    allowsJump: false,
  },
};

/**
 * Optional extension hook allowing future M4–M6 systems (dodge, climb, combat)
 * to override standard locomotion cleanly for the duration of a custom state.
 */
export interface ICharacterStateOverrideHandler {
  readonly stateId: FutureCharacterStateId;
  updateFixed(dtSec: number): {
    readonly finished: boolean;
    readonly desiredVelX: number;
    readonly desiredVelY: number;
    readonly desiredVelZ: number;
    readonly desiredYawRad?: number;
  };
}
