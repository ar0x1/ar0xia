import type { AssetDiagnosticsSnapshot } from '../assets/AssetManager';
import type { LoopMetricsSnapshot } from '../core/FixedStepLoop';
import type { InputSnapshot } from '../core/input/InputActions';
import type { RenderDiagnosticsSnapshot } from '../rendering/RendererService';
import type { VegetationStats } from '../rendering/VegetationSystem';

export interface CharacterTelemetrySummary {
  readonly stateLabel: string;
  readonly planarSpeedMps: number;
  readonly grounded: boolean;
  readonly activeClip: string;
  readonly cameraMode: string;
  readonly cameraDistM: number;
  readonly physicsStepMs: number;
  readonly colliderCount: number;
}

export interface DiagnosticsTelemetrySource {
  getLoopMetrics(): LoopMetricsSnapshot;
  getRenderDiagnostics(): RenderDiagnosticsSnapshot;
  getAssetDiagnostics(): AssetDiagnosticsSnapshot;
  getVegetationStats(): VegetationStats;
  getCharacterTelemetry(): CharacterTelemetrySummary | null;
  getRegionSummary?(): string | null;
  getLivingSummary?(): string | null;
  getCombatSummary?(): string | null;
  getLightingLabel(): string;
  getShadowSummary(): string;
  getEntityCount(): number;
  getInputSnapshot(): InputSnapshot;
}

/**
 * Developer Telemetry & Performance HUD (Document 03 System #20 — M3 Upgraded).
 * Updates DOM text nodes at a throttled 4 Hz interval so diagnostics never introduce
 * per-frame layout reflows or string garbage.
 */
export class PerfDebugOverlay {
  private readonly panel: HTMLDivElement;
  private readonly backendBadge: HTMLSpanElement;
  private readonly valueCells: Record<string, HTMLSpanElement> = {};

  private visible: boolean;
  private lastRefreshMs = -Infinity;
  private readonly refreshIntervalMs = 250;

  public constructor(
    mountSlot: HTMLElement,
    initialVisible: boolean,
    private readonly source: DiagnosticsTelemetrySource,
  ) {
    this.visible = initialVisible;

    this.panel = document.createElement('div');
    this.panel.className = 'ar0-card ar0-debug-panel';
    this.panel.hidden = !initialVisible;

    const header = document.createElement('div');
    header.className = 'ar0-debug-header';
    const title = document.createElement('span');
    title.className = 'ar0-debug-title';
    title.textContent = 'Runtime & Character HUD';

    this.backendBadge = document.createElement('span');
    this.backendBadge.className = 'ar0-backend-badge';
    this.backendBadge.dataset['backend'] = 'webgl2';
    this.backendBadge.textContent = 'INIT';
    header.append(title, this.backendBadge);

    const grid = document.createElement('div');
    grid.className = 'ar0-debug-grid';

    const rows: readonly [string, string][] = [
      ['fps', 'FPS / Frame'],
      ['p95', 'P95 / Split'],
      ['region', 'Zone / Chunk'],
      ['combat', 'Combat / AI'],
      ['living', 'Living World'],
      ['charState', 'State / Speed'],
      ['charAnimCam', 'Anim / Cam'],
      ['physics', 'Rapier Phys'],
      ['draws', 'Draws / Tris'],
      ['shadows', 'Light / Shdw'],
      ['foliage', 'Flora / Trees'],
      ['ecsAssets', 'ECS / Assets'],
      ['inputMove', 'Input / Key'],
    ];

    for (const [key, labelText] of rows) {
      const label = document.createElement('span');
      label.className = 'ar0-debug-label';
      textAssign(label, labelText);

      const value = document.createElement('span');
      value.className = 'ar0-debug-value';
      textAssign(value, '—');

      this.valueCells[key] = value;
      grid.append(label, value);
    }

    this.panel.append(header, grid);
    mountSlot.replaceChildren(this.panel);
  }

  public get isVisible(): boolean {
    return this.visible;
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.panel.hidden = !visible;
    if (visible) {
      this.refreshNow();
    }
  }

  public poll(nowMs: number): void {
    if (!this.visible) return;
    if (nowMs - this.lastRefreshMs < this.refreshIntervalMs) return;
    this.lastRefreshMs = nowMs;
    this.refreshNow();
  }

  public refreshNow(): void {
    const loop = this.source.getLoopMetrics();
    const render = this.source.getRenderDiagnostics();
    const assets = this.source.getAssetDiagnostics();
    const veg = this.source.getVegetationStats();
    const charTel = this.source.getCharacterTelemetry();
    const entities = this.source.getEntityCount();
    const input = this.source.getInputSnapshot();

    this.backendBadge.dataset['backend'] = render.activeBackend;
    textAssign(
      this.backendBadge,
      `${render.activeBackend.toUpperCase()} · ${render.presetId.toUpperCase()}`,
    );

    this.setCell('fps', `${loop.fps.toFixed(1)} fps (${loop.avgFrameMs.toFixed(2)} ms)`);
    this.setCell(
      'p95',
      `${loop.p95FrameMs.toFixed(1)}ms · ${loop.lastUpdateMs.toFixed(1)}/${loop.lastRenderMs.toFixed(1)}`,
    );
    this.setCell('region', this.source.getRegionSummary?.() ?? 'Calibration');
    this.setCell('living', this.source.getLivingSummary?.() ?? 'Inactive');
    this.setCell('combat', this.source.getCombatSummary?.() ?? 'Passive');

    if (charTel) {
      this.setCell(
        'charState',
        `${charTel.stateLabel.toUpperCase()} · ${charTel.planarSpeedMps.toFixed(1)}m/s · ${
          charTel.grounded ? 'GND' : 'AIR'
        }`,
      );
      this.setCell(
        'charAnimCam',
        `${charTel.activeClip} · ${charTel.cameraMode} (${charTel.cameraDistM.toFixed(1)}m)`,
      );
      this.setCell(
        'physics',
        `${charTel.physicsStepMs.toFixed(2)}ms · ${charTel.colliderCount} col`,
      );
    } else {
      this.setCell('charState', 'Calibration Mode');
      this.setCell('charAnimCam', `${render.viewport.fovDeg}° FOV`);
      this.setCell('physics', 'OFF');
    }

    this.setCell(
      'draws',
      `${render.drawCalls} dc · ${(render.triangles / 1000).toFixed(1)}k tri`,
    );
    this.setCell(
      'shadows',
      `${this.source.getLightingLabel()} · ${this.source.getShadowSummary()}`,
    );
    this.setCell(
      'foliage',
      `${veg.activeGrassInstances} grs · ${veg.activeTreeInstances} tree`,
    );

    const kb = (assets.accountedBytes / 1024).toFixed(0);
    this.setCell(
      'ecsAssets',
      `${entities} ent · ${assets.residentCount} hdl (${kb} KB)`,
    );
    this.setCell(
      'inputMove',
      `(${input.moveX.toFixed(1)},${input.moveY.toFixed(1)}) · ${input.lastKeyCode}`,
    );
  }

  public dispose(): void {
    this.panel.remove();
  }

  private setCell(key: string, text: string): void {
    const el = this.valueCells[key];
    if (el) {
      textAssign(el, text);
    }
  }
}

function textAssign(el: HTMLElement, next: string): void {
  if (el.textContent !== next) {
    el.textContent = next;
  }
}
