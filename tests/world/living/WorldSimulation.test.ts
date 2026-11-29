import { describe, expect, it } from 'vitest';
import {
  WorldClock,
  WeatherSystem,
} from '../../../src/world/living/WorldState';
import { WorldEventSystem } from '../../../src/world/living/WorldEvents';
import { WorldStreaming } from '../../../src/world/living/WorldStreaming';
import {
  LIVING_ACTORS,
  routineAt,
  type ActorRecord,
} from '../../../src/world/living/LivingTypes';
import { NpcBehavior } from '../../../src/world/living/NpcBehavior';
import { WildlifeBehavior } from '../../../src/world/living/WildlifeBehavior';
import { TerrainHeightfield } from '../../../src/rendering/environment/TerrainHeightfield';
import {
  LivingPersistence,
  validateLivingSnapshot,
  type LivingSnapshot,
} from '../../../src/world/living/LivingPersistence';
import {
  MemoryWorldSave,
  packSave,
  unpackSave,
} from '../../../src/persistence/WorldSaveStore';
import { WorldAmbientAudio } from '../../../src/audio/WorldAmbientAudio';
const actor = (): ActorRecord => ({
  id: 'mira',
  x: 70,
  y: 3.2,
  z: 100,
  yaw: 0,
  state: 'idle',
  timer: 0,
  targetX: 70,
  targetZ: 100,
  routineHour: -1,
  seed: 8,
});
const snapshot = (): LivingSnapshot => ({
  schemaVersion: 1,
  regionId: 'aurelia-basin',
  elapsedDays: 1.25,
  dayDurationSec: 1440,
  weather: {
    target: 'rain',
    current: { cloud: 0.4, rain: 0.3, fog: 0.2, wind: 0.5, wetness: 0.3 },
    remainingSec: 200,
    seed: 127,
  },
  actors: [actor()],
  events: [
    {
      id: 'mirrorpool-drinking-herd',
      day: 1,
      status: 'completed',
      remainingSec: 0,
    },
  ],
  activeChunks: ['0:0', '1:2'],
});

describe('M6 centralized time, weather, routines, wildlife, events, streaming and persistence', () => {
  it('advances a configurable clock, wraps days, and smoothly crosses sunrise/sunset/night', () => {
    const c = new WorldClock(120);
    c.elapsedDays = 0;
    c.step(60);
    expect(c.hour).toBeCloseTo(12);
    c.step(60);
    expect(c.day).toBe(1);
    expect(c.hour).toBeCloseTo(0);
    c.setHour(5.95);
    const before = c.daylight;
    c.setHour(6.05);
    expect(Math.abs(c.daylight - before)).toBeLessThan(0.15);
    c.setHour(18);
    const dusk = c.daylight;
    expect(dusk).toBeGreaterThan(0);
    expect(dusk).toBeLessThan(1);
    c.setHour(0);
    expect(c.daylight).toBe(0);
    c.setHour(12);
    expect(c.daylight).toBe(1);
    c.speed = 0;
    const t = c.elapsedDays;
    c.step(100);
    expect(c.elapsedDays).toBe(t);
  });
  it('crossfades dry weather and normalizes legacy storms without rain or wetness', () => {
    const w = new WeatherSystem();
    w.select('heavy-rain');
    expect(w.target).toBe('cloudy');
    w.step(1);
    expect(w.current.cloud).toBeGreaterThan(0);
    expect(w.current.cloud).toBeLessThan(0.1);
    for (let i = 0; i < 60; i++) w.step(1);
    expect(w.current.cloud).toBeGreaterThan(0.69);
    expect(w.current.rain).toBe(0);
    expect(w.current.wetness).toBe(0);
    w.select('clear');
    w.step(12);
    expect(w.current.cloud).toBeLessThan(0.3);
    w.select('fog');
    w.step(60);
    expect(w.current.fog).toBeGreaterThan(0.99);
    w.target = 'rain';
    w.current.rain = 1;
    w.current.wetness = 1;
    w.step(0);
    expect(w.target).toBe('cloudy');
    expect(w.current.rain).toBe(0);
    expect(w.current.wetness).toBe(0);
    for (let i = 0; i < 100; i++) {
      w.step(500);
      expect(['clear', 'cloudy', 'fog']).toContain(w.target);
      expect(w.current.rain).toBe(0);
      expect(w.current.wetness).toBe(0);
    }
  });
  it('selects configurable daily routines and recovers after reaction, rain shelter and conversations', () => {
    const c = new WorldClock(),
      w = new WeatherSystem(),
      events = new WorldEventSystem();
    const def = LIVING_ACTORS[0]!,
      a = actor(),
      npc = new NpcBehavior();
    expect(routineAt(def.schedule, 7).hour).toBe(6);
    expect(routineAt(def.schedule, 23).activity).toBe('sitting');
    c.setHour(9);
    npc.step(a, def, 0.1, c, w, events, []);
    expect(a.state).toBe('returning');
    a.x = a.targetX;
    a.z = a.targetZ;
    npc.step(a, def, 0.1, c, w, events, []);
    expect(a.state).toBe('working');
    a.state = 'reacting';
    a.timer = 1;
    npc.step(a, def, 0.1, c, w, events, []);
    expect(a.state).toBe('reacting');
    npc.step(a, def, 2, c, w, events, []);
    expect(a.state).toBe('investigating');
    npc.step(a, def, 3, c, w, events, []);
    w.current.rain = 0.9;
    npc.step(a, def, 1, c, w, events, []);
    expect(a.targetX).toBe(def.homeX);
    expect(a.state).toBe('running');
    a.x = def.homeX;
    a.z = def.homeZ;
    npc.step(a, def, 1, c, w, events, []);
    expect(a.state).toBe('sitting');
    w.current.rain = 0;
    c.setHour(17);
    events.step(0.1, c, w);
    a.timer = -1;
    npc.step(a, def, 1, c, w, events, []);
    expect(a.targetZ).toBe(109);
  });
  it('supports two animated species behavior types, bank drinking, fear, rest and weather response', () => {
    const c = new WorldClock(),
      w = new WeatherSystem(),
      e = new WorldEventSystem(),
      terrain = new TerrainHeightfield();
    const behavior = new WildlifeBehavior();
    for (const kind of ['deer', 'bird']) {
      const def = LIVING_ACTORS.find((d) => d.kind === kind)!;
      const a = actor();
      a.id = def.id;
      a.x = def.homeX;
      a.z = def.homeZ;
      behavior.step(a, def, 1, c, w, e, terrain, a.x + 1, a.z);
      expect(a.state).toBe('fleeing');
      c.setHour(0);
      a.timer = 0;
      behavior.step(a, def, 1, c, w, e, terrain, 250, 250);
      expect(a.state).toBe('resting');
    }
    c.setHour(8);
    e.step(0.1, c, w);
    const def = LIVING_ACTORS.find((d) => d.kind === 'deer')!;
    const a = actor();
    a.id = def.id;
    behavior.step(a, def, 1, c, w, e, terrain, 250, 250);
    expect(a.state).toBe('walking');
    expect(terrain.distanceToRiverEdge(a.targetX, a.targetZ)).toBeGreaterThan(
      2,
    );
    a.x = a.targetX;
    a.z = a.targetZ;
    a.timer = 0;
    behavior.step(a, def, 1, c, w, e, terrain, 250, 250);
    expect(a.state).toBe('drinking');
  });
  it('triggers functional events once per day, completes them and retains completion deltas', () => {
    const c = new WorldClock(),
      w = new WeatherSystem(),
      e = new WorldEventSystem();
    c.setHour(8);
    e.step(1, c, w);
    expect(e.active('mirrorpool-drinking-herd')).toBe(true);
    e.step(101, c, w);
    expect(e.active('mirrorpool-drinking-herd')).toBe(false);
    e.step(1, c, w);
    expect(e.records).toHaveLength(1);
    c.setHour(17);
    e.step(1, c, w);
    expect(e.active('windchime-evening-circle')).toBe(true);
    w.current.rain = 0.9;
    e.step(1, c, w);
    expect(e.active('storm-shelter')).toBe(true);
    c.elapsedDays += 1;
    c.setHour(8);
    e.step(1, c, w);
    expect(
      e.records.filter((r) => r.id === 'mirrorpool-drinking-herd'),
    ).toHaveLength(1);
    w.current.rain = 0;
    e.step(1, c, w);
    expect(
      e.records.filter((r) => r.id === 'mirrorpool-drinking-herd'),
    ).toHaveLength(2);
  });
  it('uses M4 chunk coordinates and separates simulation tiers from resident base terrain', () => {
    const s = new WorldStreaming();
    s.step(0, 0, 100);
    expect(s.chunks).toHaveLength(81);
    expect(s.chunkKey(0, 0)).toBe('0:0');
    expect(s.tier(30)).toBe('full');
    expect(s.tier(100)).toBe('simplified');
    expect(s.tier(240)).toBe('inactive');
    expect(s.chunks.get('0:0')?.npc).toBe('full');
    expect(s.chunks.get('4:4')?.npc).toBe('inactive');
    s.step(240, 240, 1e9);
    expect(s.memoryPressure).toBe(true);
    expect(s.chunks.get('0:0')?.npc).toBe('inactive');
    expect(s.chunks.get('0:0')?.visual).toBe('resident-base');
  });
  it('roundtrips versioned state, rejects corruption/unknown versions and recovers from a backup', async () => {
    const backend = new MemoryWorldSave(),
      store = new LivingPersistence(backend);
    const s = snapshot();
    expect(validateLivingSnapshot(s)).toBe(true);
    await store.save(s);
    const loaded = await store.load();
    expect(loaded).toEqual(s);
    expect(validateLivingSnapshot({ ...s, schemaVersion: 9 })).toBe(false);
    const broken = structuredClone(s);
    broken.actors[0]!.x = Infinity;
    expect(validateLivingSnapshot(broken)).toBe(false);
    const packed = packSave(s);
    expect(unpackSave({ ...packed, json: packed.json + 'x' })).toBeNull();
    const fallback = new LivingPersistence({
      read: async () => ({ current: { json: 'broken' }, backup: packSave(s) }),
      write: async () => {},
      close: () => {},
    });
    expect(await fallback.load()).toEqual(s);
    const unavailable = new LivingPersistence({
      read: async () => {
        throw Error('blocked');
      },
      write: async () => {
        throw Error('quota');
      },
      close: () => {},
    });
    expect(await unavailable.load()).toBeNull();
    await unavailable.save(s);
    expect(unavailable.status).toBe('save-error');
    await store.close();
  });
  it('crossfades distance/time/weather audio intent without requiring audio hardware', () => {
    const audio = new WorldAmbientAudio(new TerrainHeightfield());
    audio.update(
      76,
      3.2,
      104,
      1,
      { cloud: 0, rain: 0, fog: 0, wind: 0.3, wetness: 0 },
      10,
    );
    expect(audio.weights.settlement).toBeGreaterThan(0.9);
    expect(audio.weights.birds).toBeGreaterThan(0);
    expect(audio.weights.rain).toBe(0);
    audio.update(
      250,
      3,
      250,
      0,
      { cloud: 1, rain: 1, fog: 0.4, wind: 1, wetness: 1 },
      100,
    );
    expect(audio.weights.settlement).toBe(0);
    expect(audio.weights.birds).toBe(0);
    expect(audio.weights.night).toBeGreaterThan(0);
    expect(audio.weights.rain).toBe(0);
    audio.dispose();
  });
});
