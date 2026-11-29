import type { RpgState, Reward } from "./RpgTypes";
import type { InventoryService } from "./InventoryService";
import type { ProgressionService } from "./ProgressionService";
/** Claim key and all effects mutate synchronously before any asynchronous save. */
export class RewardService {
  public constructor(
    private state: RpgState,
    private inventory: InventoryService,
    private progression: ProgressionService,
    private changed: () => void,
  ) {}
  public grant(key: string, reward: Reward): boolean {
    if (
      !Number.isInteger(reward.xp) ||
      reward.xp < 0 ||
      !key ||
      this.state.claimed.includes(key) ||
      !this.inventory.canAdd(reward.items ?? [])
    )
      return false;
    this.state.claimed.push(key);
    this.inventory.add(reward.items ?? []);
    this.progression.addXp(reward.xp);
    this.changed();
    return true;
  }
}
