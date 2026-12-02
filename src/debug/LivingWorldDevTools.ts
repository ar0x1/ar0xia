import type { LivingWorldEngine } from '../world/living/LivingWorldEngine';
import { ACTIVE_WEATHER_IDS, type WeatherId } from '../world/living/WorldState';
/** Constructed ONLY in import.meta.env.DEV; no permanent player controls. */
export class LivingWorldDevTools {
  private readonly root = document.createElement('details');
  private readonly output = document.createElement('pre');
  private elapsed = 0;
  public constructor(
    host: HTMLElement,
    private readonly engine: LivingWorldEngine,
    teleport: (x: number, z: number) => void,
  ) {
    this.root.className = 'ar0-world-dev';
    const label = document.createElement('summary');
    label.textContent = 'Living World · DEV';
    this.root.append(label);
    const hour = document.createElement('input');
    hour.type = 'number';
    hour.min = '0';
    hour.max = '23.99';
    hour.step = '0.5';
    hour.value = engine.clock.hour.toFixed(1);
    hour.setAttribute('aria-label', 'World hour');
    const timeButton = document.createElement('button');
    timeButton.textContent = 'Set hour';
    timeButton.onclick = () => engine.clock.setHour(Number(hour.value));
    const speed = document.createElement('select');
    speed.setAttribute('aria-label', 'World time speed');
    for (const n of [0, 1, 10, 60]) {
      const opt = document.createElement('option');
      opt.value = String(n);
      opt.textContent = `${n}× time`;
      speed.append(opt);
    }
    speed.value = '1';
    speed.onchange = () => {
      engine.clock.speed = Number(speed.value);
    };
    const weather = document.createElement('select');
    weather.setAttribute('aria-label', 'Weather');
    for (const id of ACTIVE_WEATHER_IDS) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id;
      weather.append(opt);
    }
    weather.value = engine.weather.target;
    weather.onchange = () => engine.selectWeather(weather.value as WeatherId);
    const save = document.createElement('button');
    save.textContent = 'Checkpoint';
    save.onclick = () => {
      void engine.save();
    };
    const visit = document.createElement('button');
    visit.textContent = 'Visit Hamlet';
    visit.onclick = () => teleport(72, 103);
    this.root.append(
      hour,
      timeButton,
      speed,
      weather,
      save,
      visit,
      this.output,
    );
    host.append(this.root);
  }
  public update(dt: number): void {
    this.elapsed += dt;
    if (this.elapsed < 0.5 || !this.root.open) return;
    this.elapsed = 0;
    const d = this.engine.getDiagnostics();
    this.output.textContent = `Day ${d.day} · ${d.hour.toFixed(2)}h · ${d.weather}\nNPC ${d.activeNpcs} / wildlife ${d.activeWildlife}\nFull ${d.full} · Mid ${d.simplified} · Visual ${d.loadedVisuals}\n${d.activeChunks.length}/81 chunks · ${d.pending} loads\n${d.stepMs.toFixed(2)}ms · ${d.save}\n${d.events
      .filter((e) => e.status === 'active')
      .map((e) => e.id)
      .join('\n')}`;
  }
  public dispose(): void {
    this.root.remove();
  }
}
