import { REGIONAL_ACTORS } from "../ExpansionContent";
import { defineComponent } from "../../core/ecs/ComponentStore";
export type ActorKind = "npc" | "deer" | "bird";
export type ActorState =
  | "idle"
  | "walking"
  | "running"
  | "talking"
  | "working"
  | "sitting"
  | "looking"
  | "investigating"
  | "reacting"
  | "returning"
  | "grazing"
  | "drinking"
  | "resting"
  | "fleeing";
export type SimulationTier = "full" | "simplified" | "inactive";
export interface RoutineEntry {
  hour: number;
  x: number;
  z: number;
  activity: ActorState;
}
export interface ActorDefinition {
  id: string;
  name: string;
  kind: ActorKind;
  homeX: number;
  homeZ: number;
  group: string;
  schedule: readonly RoutineEntry[];
  nocturnal?: boolean;
}
export interface ActorRecord {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: ActorState;
  timer: number;
  targetX: number;
  targetZ: number;
  routineHour: number;
  seed: number;
}
export const LivingIdentity = defineComponent<{
  persistentId: string;
  name: string;
  kind: ActorKind;
}>("LivingIdentity");
export function routineAt(
  schedule: readonly RoutineEntry[],
  hour: number,
): RoutineEntry {
  if (schedule.length === 0) throw new Error("NPC schedule cannot be empty");
  let selected = schedule[schedule.length - 1]!;
  for (const entry of schedule) if (entry.hour <= hour) selected = entry;
  return selected;
}
const npc = (
  id: string,
  name: string,
  x: number,
  z: number,
  work: ActorState,
  night = false,
): ActorDefinition => ({
  id,
  name,
  kind: "npc",
  homeX: x,
  homeZ: z,
  group: "hamlet",
  nocturnal: night,
  schedule: [
    { hour: 0, x, z, activity: night ? "working" : "sitting" },
    { hour: 6, x: x - 2, z: z - 3, activity: "looking" },
    {
      hour: 8,
      x: 70 + (x % 7),
      z:
        Math.hypot(70 + (x % 7) - 76, 98 + (z % 7) - 104) < 3.5
          ? 99
          : 98 + (z % 7),
      activity: work,
    },
    { hour: 17, x: 72 + (x % 6), z: 109, activity: "talking" },
    { hour: 20, x, z, activity: night ? "working" : "sitting" },
  ],
});
export const LIVING_ACTORS: readonly ActorDefinition[] = [
  npc("mira", "Mira · Windchime Cartographer", 65, 97, "working"),
  npc("oren", "Oren · Chimewright", 86, 99, "working"),
  npc("lumi", "Lumi · Herb Keeper", 87, 112, "idle"),
  npc("tavi", "Tavi · Courier", 76, 117, "looking"),
  npc("sena", "Sena · Night Watch", 65, 111, "working", true),
  {
    id: "elio",
    name: "Elio · Basin Surveyor",
    kind: "npc",
    homeX: 24,
    homeZ: 6,
    group: "crossroads",
    schedule: [
      { hour: 0, x: 24, z: 6, activity: "sitting" },
      { hour: 6, x: 23, z: 3, activity: "looking" },
      { hour: 12, x: 29, z: 8, activity: "working" },
      { hour: 19, x: 24, z: 6, activity: "sitting" },
    ],
  },
  ...Array.from(
    { length: 8 },
    (_, i): ActorDefinition => ({
      id: `moonhart-${i}`,
      name: "Aurelia Moonhart",
      kind: "deer",
      homeX: -25 - (i % 4) * 3,
      homeZ: 53 + Math.floor(i / 4) * 5,
      group: "mirrorpool-herd",
      schedule: [],
    }),
  ),
  ...Array.from(
    { length: 10 },
    (_, i): ActorDefinition => ({
      id: `skyfinch-${i}`,
      name: "Crested Skyfinch",
      kind: "bird",
      homeX: 33 + (i % 5) * 3,
      homeZ: 23 + Math.floor(i / 5) * 5,
      group: "skyfinch-flock",
      schedule: [],
    }),
  ),
  ...REGIONAL_ACTORS,
];
