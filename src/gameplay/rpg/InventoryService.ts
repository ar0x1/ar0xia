import { ITEMS } from "./RpgContent";
import type {
  EquipmentSlot,
  ItemCategory,
  ItemStack,
  RpgState,
  Stats,
} from "./RpgTypes";
/** Equipment owns no duplicate items: slotted references point to owned inventory stacks. */
export class InventoryService {
  public readonly capacity = 24;
  public constructor(
    private state: RpgState,
    private changed: () => void,
  ) {}
  public quantity(id: string): number {
    return this.state.inventory.find((s) => s.id === id)?.quantity ?? 0;
  }
  public canAdd(items: readonly ItemStack[]): boolean {
    const copy = this.state.inventory.map((s) => ({ ...s }));
    for (const s of items) {
      const def = ITEMS[s.id];
      if (!def || !Number.isInteger(s.quantity) || s.quantity < 1) return false;
      const old = copy.find((i) => i.id === s.id);
      if ((old?.quantity ?? 0) + s.quantity > def.stack) return false;
      if (old) old.quantity += s.quantity;
      else copy.push({ ...s });
    }
    return copy.length <= this.capacity;
  }
  public add(items: readonly ItemStack[]): boolean {
    if (!this.canAdd(items)) return false;
    for (const s of items) {
      const old = this.state.inventory.find((i) => i.id === s.id);
      if (old) old.quantity += s.quantity;
      else this.state.inventory.push({ ...s });
    }
    this.changed();
    return true;
  }
  public remove(id: string, quantity: number): boolean {
    if (
      !Number.isInteger(quantity) ||
      quantity <= 0 ||
      this.quantity(id) < quantity ||
      Object.values(this.state.equipment).includes(id)
    )
      return false;
    const i = this.state.inventory.findIndex((s) => s.id === id);
    this.state.inventory[i]!.quantity -= quantity;
    if (!this.state.inventory[i]!.quantity) this.state.inventory.splice(i, 1);
    this.changed();
    return true;
  }
  public equip(id: string): boolean {
    const slot = ITEMS[id]?.slot;
    if (!slot || !this.quantity(id) || this.state.equipment[slot] === id)
      return false;
    this.state.equipment[slot] = id;
    this.changed();
    return true;
  }
  public unequip(slot: EquipmentSlot): boolean {
    if (!this.state.equipment[slot]) return false;
    delete this.state.equipment[slot];
    this.changed();
    return true;
  }
  public bonuses(): Stats {
    const stats: Stats = { maxHealth: 0, attack: 0, defense: 0 };
    for (const id of Object.values(this.state.equipment)) {
      const bonus = ITEMS[id]?.stats;
      if (bonus)
        for (const key of ["maxHealth", "attack", "defense"] as const)
          stats[key] += bonus[key] ?? 0;
    }
    return stats;
  }
  public list(
    category?: ItemCategory,
    sort: "name" | "category" = "name",
  ): ItemStack[] {
    return this.state.inventory
      .filter((s) => !category || ITEMS[s.id]?.category === category)
      .slice()
      .sort(
        (a, b) =>
          (sort === "category"
            ? ITEMS[a.id]!.category.localeCompare(ITEMS[b.id]!.category)
            : 0) || ITEMS[a.id]!.name.localeCompare(ITEMS[b.id]!.name),
      );
  }
}
