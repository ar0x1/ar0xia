import { REGIONAL_QUESTS } from "../../world/ExpansionContent";
import type { ItemDefinition, QuestDefinition } from "./RpgTypes";
export const ITEMS: Readonly<Record<string, ItemDefinition>> =
  Object.fromEntries(
    (
      [
        {
          id: "tidecoat",
          name: "Driftglass mantle",
          category: "equipment",
          icon: "♜",
          description:
            "Ilyan’s weatherproof salvage coat. Prototype equipment: existing costume mesh retained.",
          stack: 1,
          slot: "body",
          stats: { maxHealth: 40, defense: 7 },
        },
        {
          id: "floodedge",
          name: "Rainkeeper edge",
          category: "equipment",
          icon: "⚔",
          description:
            "The bell court’s ceremonial short blade. Uses the approved sword rig.",
          stack: 1,
          slot: "weapon",
          stats: { attack: 18 },
        },
        {
          id: "nacre-case",
          name: "Dry pages of Loomrest",
          category: "collectible",
          icon: "≋",
          description:
            "An original survey of houses emptied safely before the old flood.",
          stack: 1,
        },
        {
          id: "tide-record",
          name: "Lowtide civilian record",
          category: "collectible",
          icon: "≋",
          description:
            "The last listening station operator’s sealed instructions.",
          stack: 1,
        },
        {
          id: "dew",
          name: "Dawnleaf infusion",
          category: "consumable",
          icon: "❧",
          description:
            "A warm, bitter Windchime remedy. Restores 90 HP. Cannot be used at full health or while defeated.",
          stack: 20,
          heal: 90,
        },
        {
          id: "alloy",
          name: "Quiet alloy",
          category: "material",
          icon: "⬡",
          description:
            "Salvaged from a stilled construct. Its inner grain points toward the relay.",
          stack: 99,
        },
        {
          id: "chime",
          name: "Glasswing chime",
          category: "collectible",
          icon: "◇",
          description:
            "A tiny prism found in the basin. A record of a place, not a currency.",
          stack: 20,
        },
        {
          id: "seed",
          name: "The Unsent Seed",
          category: "quest",
          icon: "✧",
          description:
            "A sealed memory from the Helios terminal. It carries the sound of rainfall before it happens. Kept after the expedition as evidence.",
          stack: 1,
        },
        {
          id: "blade",
          name: "Azure Dragon Katana",
          category: "equipment",
          icon: "†",
          description:
            "A blue-and-silver katana fitted to your right-hand grip. Uses the existing sword moves and starting attack bonus.",
          stack: 1,
          slot: "weapon",
          stats: { attack: 6 },
        },
        {
          id: "needle",
          name: "Chimekeeper blade",
          category: "equipment",
          icon: "⚔",
          description:
            "Mira’s balanced relay-era blade. Same shortsword rig, stronger edge.",
          stack: 1,
          slot: "weapon",
          stats: { attack: 16 },
        },
        {
          id: "hood",
          name: "Surveyor circlet",
          category: "equipment",
          icon: "♧",
          description:
            "A light instrument band. +20 maximum HP and +3 defense. Prototype: no separate worn mesh.",
          stack: 1,
          slot: "head",
          stats: { maxHealth: 20, defense: 3 },
        },
        {
          id: "coat",
          name: "Windwoven coat",
          category: "equipment",
          icon: "♜",
          description:
            "A padded travel lining. +35 maximum HP and +6 defense. Uses the current character costume silhouette.",
          stack: 1,
          slot: "body",
          stats: { maxHealth: 35, defense: 6 },
        },
        {
          id: "letter",
          name: "Mira’s field note",
          category: "misc",
          icon: "≋",
          description:
            "“Roads are agreements between strangers. Leave yours kinder than you found it.”",
          stack: 1,
        },
      ] satisfies ItemDefinition[]
    ).map((i) => [i.id, i]),
  );
export const QUESTS: readonly QuestDefinition[] = [
  ...REGIONAL_QUESTS,
  {
    id: "unsent",
    title: "A Signal Beneath the Chimes",
    category: "main",
    prerequisites: [],
    description:
      "Mira has traced an impossible weather signal to the Helios relay. Cross the basin, still a wandering construct, and recover the memory before bringing it home. You are the Wayfarer: a traveler carrying a blank survey book, not a prophesied savior.",
    objectives: [
      {
        id: "promise",
        kind: "talk",
        target: "mira",
        count: 1,
        label: "Accept Mira’s survey",
      },
      {
        id: "crossing",
        kind: "reach",
        target: "proving-ring",
        count: 1,
        label: "Reach the Sunbreeze crossing",
        after: "promise",
        marker: [42, -16],
      },
      {
        id: "sentinel",
        kind: "defeat",
        target: "construct",
        count: 1,
        label: "Still a Hollow construct",
        after: "crossing",
        marker: [42, -16],
      },
      {
        id: "terminal",
        kind: "interact",
        target: "landmark-helios-terminal",
        count: 1,
        label: "Read the Helios terminal [F]",
        after: "sentinel",
        marker: [109, -42],
      },
      {
        id: "memory",
        kind: "collect",
        target: "seed",
        count: 1,
        label: "Recover the Unsent Seed",
        after: "terminal",
        marker: [109, -42],
      },
    ],
    turnIn: "mira",
    reward: {
      xp: 180,
      items: [
        { id: "needle", quantity: 1 },
        { id: "hood", quantity: 1 },
        { id: "dew", quantity: 2 },
        { id: "letter", quantity: 1 },
      ],
    },
  },
  {
    id: "well",
    title: "Water Has a Memory",
    category: "side",
    prerequisites: [],
    description:
      "Oren wants a second pair of ears at the old well. Listen, then return with your reading.",
    objectives: [
      {
        id: "listen",
        kind: "interact",
        target: "landmark-windchime-well",
        count: 1,
        label: "Listen at the Windchime well [F]",
        marker: [76, 104],
      },
    ],
    turnIn: "oren",
    reward: { xp: 65, items: [{ id: "coat", quantity: 1 }] },
  },
  {
    id: "atlas",
    title: "Margins of the Atlas",
    category: "exploration",
    prerequisites: ["unsent"],
    description:
      "The blank pages are yours now. Attune three different landmarks to begin a shared atlas of the basin.",
    objectives: [
      {
        id: "places",
        kind: "discover",
        target: "*",
        count: 3,
        label: "Attune three distinct basin landmarks",
      },
    ],
    reward: { xp: 100, items: [{ id: "chime", quantity: 1 }] },
  },
  {
    id: "circle",
    title: "An Evening Without Alarms",
    category: "side",
    prerequisites: ["unsent"],
    description:
      "Join the Windchime evening circle in clear weather, between 17:00 and 19:00. Some discoveries are made by staying.",
    objectives: [
      {
        id: "gather",
        kind: "event",
        target: "windchime-evening-circle",
        count: 1,
        label: "Attend the evening circle",
        marker: [74, 109],
      },
    ],
    reward: { xp: 60, items: [{ id: "dew", quantity: 2 }] },
  },
];
export const QUEST_BY_ID = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
export const STORY = {
  title: "The Unsent Season",
  history:
    "The Star-Singers mapped water through song-shaped circuits. When their observatories fell silent, Windchime grew around a maintenance well. Its people mend roads and instruments, not empires.",
  mystery:
    "Helios was built later, over the old survey network. Its terminal is receiving a rainfall report dated tomorrow. The Unsent Seed is a memory capsule, not a weapon.",
  conclusion:
    "The recovered message is a request to keep the valley’s water paths open. Mira chooses to publish the warning with your account, or preserve the untouched record if you ask. The first route is charted; the source remains unknown.",
};
