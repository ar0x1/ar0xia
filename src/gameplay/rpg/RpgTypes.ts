export type ItemCategory =
  | "consumable"
  | "material"
  | "collectible"
  | "quest"
  | "equipment"
  | "misc";
export type EquipmentSlot = "weapon" | "head" | "body";
export interface Stats {
  maxHealth: number;
  attack: number;
  defense: number;
}
export interface ItemDefinition {
  id: string;
  name: string;
  category: ItemCategory;
  icon: string;
  description: string;
  stack: number;
  slot?: EquipmentSlot;
  stats?: Partial<Stats>;
  heal?: number;
}
export interface ItemStack {
  id: string;
  quantity: number;
}
export interface Reward {
  xp: number;
  items?: readonly ItemStack[];
}
export type ObjectiveKind =
  | "talk"
  | "reach"
  | "defeat"
  | "collect"
  | "interact"
  | "discover"
  | "event";
export interface ObjectiveDefinition {
  id: string;
  kind: ObjectiveKind;
  target: string;
  label: string;
  count: number;
  after?: string;
  marker?: readonly [number, number];
}
export interface QuestDefinition {
  id: string;
  title: string;
  category: "main" | "side" | "exploration";
  description: string;
  prerequisites: readonly string[];
  objectives: readonly ObjectiveDefinition[];
  reward: Reward;
  turnIn?: string;
}
export type QuestStatus =
  | "available"
  | "active"
  | "ready"
  | "completed"
  | "failed";
export interface QuestRecord {
  status: QuestStatus;
  progress: Record<string, number>;
  history: string[];
}
export interface RpgState {
  schemaVersion: 2;
  inventory: ItemStack[];
  equipment: Partial<Record<EquipmentSlot, string>>;
  xp: number;
  quests: Record<string, QuestRecord>;
  pinned: string | null;
  claimed: string[];
  discoveries: string[];
  choices: Record<string, string>;
  position: { x: number; z: number } | null;
}
export type InterfacePage =
  | "menu"
  | "character"
  | "inventory"
  | "equipment"
  | "quests"
  | "map"
  | "settings";
export type FeedbackKind =
  | "quest"
  | "item"
  | "equip"
  | "level"
  | "dialogue"
  | "menu";
