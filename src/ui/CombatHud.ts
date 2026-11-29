import * as THREE from "three/webgpu";
import type { EnemyHudSnapshot } from "../ai/enemy/EnemySystem";
import type { EntityId } from "../core/ecs/Entity";
import type { EngineEventMap } from "../core/EngineEvents";
import type { EventBus } from "../core/EventBus";
import type { PlayerCombatTelemetry } from "../gameplay/combat/PlayerCombatSystem";

interface FloatingPopupItem {
  readonly el: HTMLDivElement;
  active: boolean;
  ageSec: number;
  durationSec: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  offsetPxX: number;
}

interface EnemyBarSlot {
  readonly root: HTMLDivElement;
  readonly nameEl: HTMLDivElement;
  readonly hpFill: HTMLDivElement;
  readonly poiseFill: HTMLDivElement;
  readonly telegraphBadge: HTMLSpanElement;
}

/**
 * Lightweight Pooled Anime Action-RPG Combat HUD (§7 UI Feedback).
 *
 * Pre-allocates all DOM nodes once at boot (player HP + dodge pips, 5 enemy world-space
 * health/stagger bars, lock-on diamond reticle, combo counter, and 12 floating damage /
 * evade popups) so combat produces zero runtime DOM node creation/destruction churn.
 */
export class CombatHud {
  private static readonly MAX_POPUPS = 12;
  private static readonly MAX_ENEMY_BARS = 5;

  private readonly layerRoot: HTMLDivElement;

  // Player vitality & dodge pips (bottom-center)
  private readonly playerPanel: HTMLDivElement;
  private readonly weaponLabel: HTMLSpanElement;
  private readonly hpText: HTMLSpanElement;
  private readonly hpFill: HTMLDivElement;
  private readonly hpLagFill: HTMLDivElement;
  private readonly dodgePips: HTMLSpanElement[] = [];

  // Rolling combo hit counter
  private readonly comboBadge: HTMLDivElement;
  private readonly comboCountEl: HTMLSpanElement;
  private readonly comboLabelEl: HTMLSpanElement;

  // Lock-on diamond reticle
  private readonly lockReticle: HTMLDivElement;

  // Pre-allocated enemy floating bars & damage popups
  private readonly enemyBars: EnemyBarSlot[] = [];
  private readonly popups: FloatingPopupItem[] = [];
  private popupCursor = 0;

  private displayedLagRatio = 1.0;
  private readonly projScratch = new THREE.Vector3();
  private readonly unsubscribers: Array<() => void> = [];

  public constructor(
    hostLayer: HTMLElement,
    eventBus: EventBus<EngineEventMap>,
  ) {
    this.layerRoot = document.createElement("div");
    this.layerRoot.className = "ar0-combat-hud-layer";

    // 1. Lock-on Diamond Reticle
    this.lockReticle = document.createElement("div");
    this.lockReticle.className = "ar0-lock-reticle";
    this.lockReticle.hidden = true;
    this.layerRoot.append(this.lockReticle);

    // 2. Pooled Enemy World-Space Health & Poise Bars
    for (let i = 0; i < CombatHud.MAX_ENEMY_BARS; i += 1) {
      const root = document.createElement("div");
      root.className = "ar0-enemy-bar";
      root.hidden = true;

      const topLine = document.createElement("div");
      topLine.className = "ar0-enemy-bar-header";
      const nameEl = document.createElement("div");
      nameEl.className = "ar0-enemy-bar-name";
      const telegraphBadge = document.createElement("span");
      telegraphBadge.className = "ar0-enemy-telegraph";
      telegraphBadge.textContent = "STRIKE";
      telegraphBadge.hidden = true;
      topLine.append(nameEl, telegraphBadge);

      const hpTrack = document.createElement("div");
      hpTrack.className = "ar0-enemy-hp-track";
      const hpFill = document.createElement("div");
      hpFill.className = "ar0-enemy-hp-fill";
      hpTrack.append(hpFill);

      const poiseTrack = document.createElement("div");
      poiseTrack.className = "ar0-enemy-poise-track";
      const poiseFill = document.createElement("div");
      poiseFill.className = "ar0-enemy-poise-fill";
      poiseTrack.append(poiseFill);

      root.append(topLine, hpTrack, poiseTrack);
      this.layerRoot.append(root);
      this.enemyBars.push({ root, nameEl, hpFill, poiseFill, telegraphBadge });
    }

    // 3. Pooled Floating Damage / Evade Popups
    for (let i = 0; i < CombatHud.MAX_POPUPS; i += 1) {
      const el = document.createElement("div");
      el.className = "ar0-dmg-popup";
      el.hidden = true;
      this.layerRoot.append(el);
      this.popups.push({
        el,
        active: false,
        ageSec: 0,
        durationSec: 0.82,
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        offsetPxX: 0,
      });
    }

    // 4. Right-Center Combo Counter
    this.comboBadge = document.createElement("div");
    this.comboBadge.className = "ar0-combo-badge";
    this.comboBadge.hidden = true;
    this.comboCountEl = document.createElement("span");
    this.comboCountEl.className = "ar0-combo-count";
    this.comboLabelEl = document.createElement("span");
    this.comboLabelEl.className = "ar0-combo-label";
    this.comboBadge.append(this.comboCountEl, this.comboLabelEl);
    this.layerRoot.append(this.comboBadge);

    // 5. Player Vitality & Dodge Charge Bar
    this.playerPanel = document.createElement("div");
    this.playerPanel.className = "ar0-player-vitality";

    const metaRow = document.createElement("div");
    metaRow.className = "ar0-player-vitality-meta";
    this.weaponLabel = document.createElement("span");
    this.weaponLabel.className = "ar0-player-weapon-tag";
    this.weaponLabel.textContent = "Wayfarer · Astral Blade";

    const rightMeta = document.createElement("div");
    rightMeta.className = "ar0-player-dodge-row";
    for (let i = 0; i < 2; i += 1) {
      const pip = document.createElement("span");
      pip.className = "ar0-dodge-pip";
      pip.dataset["ready"] = "true";
      pip.title = "Directional Dodge Charge [Q / X]";
      this.dodgePips.push(pip);
      rightMeta.append(pip);
    }
    this.hpText = document.createElement("span");
    this.hpText.className = "ar0-player-hp-text";
    this.hpText.textContent = "120 / 120";
    rightMeta.append(this.hpText);
    metaRow.append(this.weaponLabel, rightMeta);

    const barTrack = document.createElement("div");
    barTrack.className = "ar0-player-hp-track";
    this.hpLagFill = document.createElement("div");
    this.hpLagFill.className = "ar0-player-hp-lag";
    this.hpFill = document.createElement("div");
    this.hpFill.className = "ar0-player-hp-fill";
    barTrack.append(this.hpLagFill, this.hpFill);

    this.playerPanel.append(metaRow, barTrack);
    this.layerRoot.append(this.playerPanel);

    hostLayer.append(this.layerRoot);

    // Subscribe to combat events for floating numbers & combo counter
    this.unsubscribers.push(
      eventBus.on("combat:damage-dealt", (e) => {
        const variant =
          e.targetFaction === "player"
            ? "player-hit"
            : e.isHeavy
              ? "heavy"
              : "normal";
        const text = e.isHeavy ? `${e.amount}!` : `${e.amount}`;
        this.spawnPopup(text, variant, e.hitX, e.hitY + 0.35, e.hitZ);
      }),
      eventBus.on("combat:attack-evaded", (e) => {
        this.spawnPopup("EVADE!", "evade", e.x, e.y + 0.45, e.z);
      }),
      eventBus.on("combat:combo-updated", ({ hitCount, stageLabel }) => {
        if (hitCount <= 0) {
          this.comboBadge.hidden = true;
        } else {
          this.comboBadge.hidden = false;
          this.comboCountEl.textContent = `${hitCount}x`;
          this.comboLabelEl.textContent = stageLabel;
        }
      }),
    );
  }

  public setVisible(visible: boolean): void {
    this.layerRoot.hidden = !visible;
  }

  public update(
    dtSec: number,
    camera: THREE.PerspectiveCamera,
    viewportWidth: number,
    viewportHeight: number,
    playerTelemetry: PlayerCombatTelemetry | null,
    enemySnapshots: readonly EnemyHudSnapshot[],
    lockedTargetId: EntityId | null,
  ): void {
    if (!playerTelemetry) {
      this.playerPanel.hidden = true;
      return;
    }
    this.playerPanel.hidden = false;
    const weaponLabel = `Wayfarer · ${playerTelemetry.equippedWeaponName}`;
    if (this.weaponLabel.textContent !== weaponLabel)
      this.weaponLabel.textContent = weaponLabel;

    // 1. Update player HP bar & smooth trailing damage bar
    const hpRatio = Math.max(
      0,
      Math.min(
        1,
        playerTelemetry.currentHealth / Math.max(1, playerTelemetry.maxHealth),
      ),
    );
    if (this.displayedLagRatio > hpRatio) {
      this.displayedLagRatio = Math.max(
        hpRatio,
        this.displayedLagRatio - dtSec * 0.55,
      );
    } else {
      this.displayedLagRatio = hpRatio;
    }

    this.hpFill.style.width = `${(hpRatio * 100).toFixed(1)}%`;
    this.hpLagFill.style.width = `${(this.displayedLagRatio * 100).toFixed(1)}%`;
    const hpStr = `${playerTelemetry.currentHealth} / ${playerTelemetry.maxHealth}`;
    if (this.hpText.textContent !== hpStr) {
      this.hpText.textContent = hpStr;
    }

    for (let i = 0; i < this.dodgePips.length; i += 1) {
      const ready =
        i < playerTelemetry.dodgeChargesAvailable ? "true" : "false";
      if (this.dodgePips[i]!.dataset["ready"] !== ready) {
        this.dodgePips[i]!.dataset["ready"] = ready;
      }
    }

    // 2. Project active enemy health bars & lock-on diamond reticle
    let slotIdx = 0;
    let reticlePlaced = false;

    for (let i = 0; i < enemySnapshots.length; i += 1) {
      const snap = enemySnapshots[i]!;
      const isLocked = snap.entityId === lockedTargetId;

      if (isLocked && snap.aiState !== "defeated") {
        if (
          this.projectToScreen(
            camera,
            snap.worldX,
            snap.worldY - 0.95,
            snap.worldZ,
            viewportWidth,
            viewportHeight,
          )
        ) {
          this.lockReticle.hidden = false;
          this.lockReticle.style.transform = `translate3d(${this.projScratch.x.toFixed(1)}px, ${this.projScratch.y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(45deg)`;
          reticlePlaced = true;
        }
      }

      const isBoss = snap.encounterRole === "boss";
      if (
        (snap.visibleOnHud || isLocked) &&
        snap.aiState !== "defeated" &&
        slotIdx < CombatHud.MAX_ENEMY_BARS
      ) {
        if (
          isBoss ||
          this.projectToScreen(
            camera,
            snap.worldX,
            snap.worldY,
            snap.worldZ,
            viewportWidth,
            viewportHeight,
          )
        ) {
          const slot = this.enemyBars[slotIdx]!;
          slotIdx += 1;
          slot.root.hidden = false;
          slot.root.dataset["locked"] = isLocked ? "true" : "false";
          slot.root.dataset["boss"] = isBoss ? "true" : "false";
          slot.root.style.transform = isBoss
            ? `translate3d(${viewportWidth / 2}px, 188px, 0) translate(-50%, -100%)`
            : `translate3d(${this.projScratch.x.toFixed(1)}px, ${this.projScratch.y.toFixed(1)}px, 0) translate(-50%, -100%)`;

          const label = isLocked ? `◆ ${snap.displayName}` : snap.displayName;
          if (slot.nameEl.textContent !== label) {
            slot.nameEl.textContent = label;
          }
          const eRatio = Math.max(
            0,
            Math.min(1, snap.currentHealth / Math.max(1, snap.maxHealth)),
          );
          slot.hpFill.style.width = `${(eRatio * 100).toFixed(1)}%`;
          slot.poiseFill.style.width = `${(snap.poiseRatio * 100).toFixed(1)}%`;
          slot.telegraphBadge.hidden = !snap.isTelegraphingAttack;
        }
      }
    }

    if (!reticlePlaced) {
      this.lockReticle.hidden = true;
    }
    for (let s = slotIdx; s < CombatHud.MAX_ENEMY_BARS; s += 1) {
      this.enemyBars[s]!.root.hidden = true;
    }

    // 3. Animate pooled floating damage & evade popups
    for (let i = 0; i < CombatHud.MAX_POPUPS; i += 1) {
      const p = this.popups[i]!;
      if (!p.active) continue;

      p.ageSec += dtSec;
      if (p.ageSec >= p.durationSec) {
        p.active = false;
        p.el.hidden = true;
        continue;
      }

      const u = p.ageSec / p.durationSec;
      const riseY = p.worldY + u * 0.95;
      if (
        this.projectToScreen(
          camera,
          p.worldX,
          riseY,
          p.worldZ,
          viewportWidth,
          viewportHeight,
        )
      ) {
        p.el.hidden = false;
        const px = this.projScratch.x + p.offsetPxX;
        const py = this.projScratch.y;
        const scale =
          u < 0.16 ? 0.8 + (u / 0.16) * 0.35 : 1.15 - (u - 0.16) * 0.22;
        const alpha = u < 0.65 ? 1.0 : 1.0 - (u - 0.65) / 0.35;
        p.el.style.opacity = alpha.toFixed(2);
        p.el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(2)})`;
      } else {
        p.el.hidden = true;
      }
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.unsubscribers.length; i += 1) {
      this.unsubscribers[i]!();
    }
    this.unsubscribers.length = 0;
    this.layerRoot.remove();
  }

  private spawnPopup(
    text: string,
    variant: "normal" | "heavy" | "player-hit" | "evade",
    worldX: number,
    worldY: number,
    worldZ: number,
  ): void {
    const idx = this.popupCursor;
    this.popupCursor = (this.popupCursor + 1) % CombatHud.MAX_POPUPS;
    const p = this.popups[idx]!;
    p.active = true;
    p.ageSec = 0;
    p.durationSec = variant === "heavy" || variant === "evade" ? 0.95 : 0.78;
    p.worldX = worldX;
    p.worldY = worldY;
    p.worldZ = worldZ;
    p.offsetPxX = ((idx % 5) - 2) * 11;
    p.el.dataset["variant"] = variant;
    p.el.textContent = text;
    p.el.hidden = false;
  }

  private projectToScreen(
    camera: THREE.PerspectiveCamera,
    wx: number,
    wy: number,
    wz: number,
    vw: number,
    vh: number,
  ): boolean {
    this.projScratch.set(wx, wy, wz).project(camera);
    if (this.projScratch.z < -1 || this.projScratch.z > 1) {
      return false;
    }
    this.projScratch.x = (this.projScratch.x * 0.5 + 0.5) * vw;
    this.projScratch.y = (-this.projScratch.y * 0.5 + 0.5) * vh;
    return (
      this.projScratch.x >= -60 &&
      this.projScratch.x <= vw + 60 &&
      this.projScratch.y >= -60 &&
      this.projScratch.y <= vh + 60
    );
  }
}
