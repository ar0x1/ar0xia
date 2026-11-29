#!/usr/bin/env node
/**
 * Deterministic M3 Character Asset Generator for AR0XIA.
 *
 * Generates `public/assets/models/ar0xia-wayfarer-prototype.glb`:
 * - 100% original stylized anime humanoid ("Aether Wayfarer" M3 Rigged Prototype)
 * - 1.72m tall, soles planted strictly at Y = 0.000, forward facing +Z
 * - Full 19-bone humanoid + hair/scarf Three.js Skeleton & GPU SkinnedMesh
 * - 7 embedded skeletal AnimationClips:
 *     Idle, Walk, Run, Sprint, JumpStart, Airborne, Land
 *
 * Designed so artist-authored anime .glb characters can replace this file via
 * ENVIRONMENT_ASSET_MANIFEST without changing physics, camera, or controller code.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class NodeFileReaderPolyfill {
    result = null;
    onloadend = null;
    onload = null;
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      if (this.onload) this.onload({ target: this });
      if (this.onloadend) this.onloadend({ target: this });
    }
    async readAsDataURL(blob) {
      const buf = Buffer.from(await blob.arrayBuffer());
      const mime = blob.type || 'application/octet-stream';
      this.result = `data:${mime};base64,${buf.toString('base64')}`;
      if (this.onload) this.onload({ target: this });
      if (this.onloadend) this.onloadend({ target: this });
    }
  };
}

// Palette (sRGB hex converted cleanly to linear vertex colors)
const PALETTE = {
  skin: 0xffdfd0,
  hairMain: 0xdbe6ff,
  hairTip: 0x9fb8f0,
  eyeDark: 0x172554,
  eyeHighlight: 0xffffff,
  coatDark: 0x1e2942,
  coatMid: 0x2d4066,
  coatTrimCyan: 0x38bdf8,
  aetherCore: 0x67e8f9,
  scarfIndigo: 0x3730a3,
  scarfTipCyan: 0x22d3ee,
  leggings: 0x192132,
  bootDark: 0x111827,
  bootSole: 0x334155,
  goldAccent: 0xfbbf24,
};

function createSkeleton() {
  const bones = [];
  const boneIndex = {};

  function makeBone(name, parent, x, y, z) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    const idx = bones.length;
    bones.push(b);
    boneIndex[name] = idx;
    if (parent) parent.add(b);
    return b;
  }

  // World bind positions computed cleanly via local offsets:
  // Hips at Y = 0.92m
  const root = makeBone('Root', null, 0, 0, 0);
  const hips = makeBone('Hips', root, 0, 0.92, 0);
  const spine = makeBone('Spine', hips, 0, 0.16, 0);        // world Y = 1.08
  const chest = makeBone('Chest', spine, 0, 0.20, 0);       // world Y = 1.28
  const neck = makeBone('Neck', chest, 0, 0.16, 0);         // world Y = 1.44
  const head = makeBone('Head', neck, 0, 0.07, 0);          // world Y = 1.51
  makeBone('HairTail', head, 0, 0.04, -0.09);               // world Y = 1.55, Z = -0.09
  makeBone('ScarfTail', chest, 0, 0.11, -0.08);             // world Y = 1.39, Z = -0.08

  // Left & Right Arms (bind in natural relaxed anime A-stance)
  const upperArmL = makeBone('UpperArmL', chest, 0.17, 0.11, 0);   // world (0.17, 1.39, 0)
  const lowerArmL = makeBone('LowerArmL', upperArmL, 0.05, -0.24, 0); // world (0.22, 1.15, 0)
  makeBone('HandL', lowerArmL, 0.03, -0.22, 0.01);                 // world (0.25, 0.93, 0.01)

  const upperArmR = makeBone('UpperArmR', chest, -0.17, 0.11, 0);  // world (-0.17, 1.39, 0)
  const lowerArmR = makeBone('LowerArmR', upperArmR, -0.05, -0.24, 0);
  makeBone('HandR', lowerArmR, -0.03, -0.22, 0.01);

  // Left & Right Legs (soles strictly at Y = 0.000)
  const upperLegL = makeBone('UpperLegL', hips, 0.095, -0.04, 0);  // world (0.095, 0.88, 0)
  const lowerLegL = makeBone('LowerLegL', upperLegL, 0, -0.42, 0); // world (0.095, 0.46, 0)
  makeBone('FootL', lowerLegL, 0, -0.39, 0.02);                    // world (0.095, 0.07, 0.02)

  const upperLegR = makeBone('UpperLegR', hips, -0.095, -0.04, 0); // world (-0.095, 0.88, 0)
  const lowerLegR = makeBone('LowerLegR', upperLegR, 0, -0.42, 0); // world (-0.095, 0.46, 0)
  makeBone('FootR', lowerLegR, 0, -0.39, 0.02);                    // world (-0.095, 0.07, 0.02)

  root.updateMatrixWorld(true);
  return { root, bones, boneIndex };
}

function paintAndSkinPart(geo, hexTop, hexBottom, primaryBoneIdx, secondaryBoneIdx = primaryBoneIdx, secondaryBlend = 0.0) {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  nonIndexed.deleteAttribute('uv');
  nonIndexed.computeVertexNormals();

  const pos = nonIndexed.getAttribute('position');
  const count = pos.count;

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.001, maxY - minY);

  const cTop = new THREE.Color(hexTop);
  const cBot = new THREE.Color(hexBottom);
  const cTmp = new THREE.Color();

  const colors = new Float32Array(count * 3);
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  for (let i = 0; i < count; i += 1) {
    const t = (pos.getY(i) - minY) / span;
    cTmp.copy(cBot).lerp(cTop, t);
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;

    const w2 = secondaryBlend * (1 - t);
    const w1 = 1 - w2;
    skinIndices[i * 4] = primaryBoneIdx;
    skinIndices[i * 4 + 1] = secondaryBoneIdx;
    skinWeights[i * 4] = w1;
    skinWeights[i * 4 + 1] = w2;
  }

  nonIndexed.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  nonIndexed.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  nonIndexed.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  return nonIndexed;
}

function buildAnimeWayfarerGeometry(bi) {
  const parts = [];

  // 1. Head & Anime Facial Structure (+Z forward)
  const cranium = new THREE.SphereGeometry(0.112, 16, 14);
  cranium.scale(0.95, 1.04, 0.96);
  cranium.translate(0, 1.575, 0.008);
  parts.push(paintAndSkinPart(cranium, PALETTE.skin, PALETTE.skin, bi.Head));

  // Tapered anime chin
  const chin = new THREE.ConeGeometry(0.078, 0.09, 12);
  chin.rotateX(Math.PI);
  chin.scale(0.92, 1.0, 0.85);
  chin.translate(0, 1.505, 0.025);
  parts.push(paintAndSkinPart(chin, PALETTE.skin, PALETTE.skin, bi.Head));

  // Neck
  const neckGeo = new THREE.CylinderGeometry(0.042, 0.048, 0.09, 10);
  neckGeo.translate(0, 1.455, 0);
  parts.push(paintAndSkinPart(neckGeo, PALETTE.skin, PALETTE.skin, bi.Neck, bi.Chest, 0.35));

  // Anime Eyes (+Z forward) + white specular catchlights
  for (const side of [-1, 1]) {
    const iris = new THREE.SphereGeometry(0.021, 10, 8);
    iris.scale(0.85, 1.25, 0.45);
    iris.translate(side * 0.041, 1.562, 0.101);
    parts.push(paintAndSkinPart(iris, PALETTE.coatTrimCyan, PALETTE.eyeDark, bi.Head));

    const highlight = new THREE.SphereGeometry(0.007, 6, 6);
    highlight.translate(side * 0.045, 1.571, 0.111);
    parts.push(paintAndSkinPart(highlight, PALETTE.eyeHighlight, PALETTE.eyeHighlight, bi.Head));
  }

  // Sculpted Anime Hair Dome, Front Bangs & Side Locks
  const hairCap = new THREE.SphereGeometry(0.123, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.66);
  hairCap.scale(1.02, 1.05, 1.06);
  hairCap.translate(0, 1.585, -0.005);
  parts.push(paintAndSkinPart(hairCap, PALETTE.hairMain, PALETTE.hairTip, bi.Head));

  // Swept Anime Bangs across forehead (+Z)
  for (let b = -2; b <= 2; b += 1) {
    const bang = new THREE.ConeGeometry(0.028, 0.105, 6);
    bang.rotateX(Math.PI * 0.92);
    bang.rotateZ(b * 0.11);
    bang.scale(1.0, 1.0, 0.48);
    bang.translate(b * 0.026, 1.615 - Math.abs(b) * 0.006, 0.098 - Math.abs(b) * 0.008);
    parts.push(paintAndSkinPart(bang, PALETTE.hairMain, PALETTE.hairTip, bi.Head));
  }

  // Side cheek hair locks
  for (const side of [-1, 1]) {
    const lock = new THREE.ConeGeometry(0.026, 0.16, 6);
    lock.rotateX(Math.PI);
    lock.rotateZ(side * -0.08);
    lock.scale(0.65, 1.0, 0.75);
    lock.translate(side * 0.096, 1.52, 0.042);
    parts.push(paintAndSkinPart(lock, PALETTE.hairMain, PALETTE.hairTip, bi.Head));
  }

  // Dynamic Back Twin Hair Tails (weighted to HairTail bone for secondary motion!)
  for (const side of [-1, 1]) {
    const tail = new THREE.ConeGeometry(0.046, 0.34, 8);
    tail.rotateX(Math.PI * 0.88);
    tail.rotateZ(side * 0.16);
    tail.scale(0.85, 1.0, 0.55);
    tail.translate(side * 0.055, 1.42, -0.125);
    parts.push(paintAndSkinPart(tail, PALETTE.hairMain, PALETTE.hairTip, bi.HairTail, bi.Head, 0.25));
  }

  // 2. Torso, High Collar, Aether Resonance Core & Tunic Skirt
  const chestGeo = new THREE.CylinderGeometry(0.135, 0.105, 0.25, 12);
  chestGeo.scale(1.08, 1.0, 0.74);
  chestGeo.translate(0, 1.29, 0.0);
  parts.push(paintAndSkinPart(chestGeo, PALETTE.coatMid, PALETTE.coatDark, bi.Chest, bi.Spine, 0.3));

  const waistGeo = new THREE.CylinderGeometry(0.105, 0.118, 0.18, 12);
  waistGeo.scale(1.04, 1.0, 0.72);
  waistGeo.translate(0, 1.09, 0.0);
  parts.push(paintAndSkinPart(waistGeo, PALETTE.coatDark, PALETTE.coatMid, bi.Spine, bi.Hips, 0.35));

  // Gold & Cyan Belt Sash
  const beltGeo = new THREE.CylinderGeometry(0.122, 0.126, 0.045, 12);
  beltGeo.scale(1.05, 1.0, 0.76);
  beltGeo.translate(0, 0.995, 0);
  parts.push(paintAndSkinPart(beltGeo, PALETTE.goldAccent, PALETTE.coatTrimCyan, bi.Hips));

  // Flared Anime Combat Tunic / Pleated Skirt
  const skirtGeo = new THREE.CylinderGeometry(0.122, 0.205, 0.22, 14, 1, false);
  skirtGeo.scale(1.04, 1.0, 0.84);
  skirtGeo.translate(0, 0.88, -0.005);
  parts.push(paintAndSkinPart(skirtGeo, PALETTE.coatMid, PALETTE.coatTrimCyan, bi.Hips, bi.UpperLegL, 0.15));

  // High Anime Coat Collar
  const collarGeo = new THREE.CylinderGeometry(0.088, 0.072, 0.075, 10, 1, true);
  collarGeo.translate(0, 1.43, -0.01);
  parts.push(paintAndSkinPart(collarGeo, PALETTE.coatTrimCyan, PALETTE.coatDark, bi.Chest));

  // Glowing Aether Chest Diamond Emblem (+Z front)
  const coreGeo = new THREE.OctahedronGeometry(0.036, 0);
  coreGeo.scale(0.85, 1.35, 0.45);
  coreGeo.translate(0, 1.32, 0.102);
  parts.push(paintAndSkinPart(coreGeo, PALETTE.eyeHighlight, PALETTE.aetherCore, bi.Chest));

  // Flowing Split Wayfarer Scarf / Coat-Tails (-Z back, skinned to ScarfTail!)
  for (const side of [-1, 1]) {
    const scarfWing = new THREE.BoxGeometry(0.085, 0.52, 0.018, 1, 4, 1);
    scarfWing.rotateX(0.16);
    scarfWing.rotateZ(side * 0.12);
    scarfWing.translate(side * 0.068, 1.14, -0.135);
    parts.push(paintAndSkinPart(scarfWing, PALETTE.scarfIndigo, PALETTE.scarfTipCyan, bi.ScarfTail, bi.Chest, 0.2));
  }

  // 3. Arms, Shoulder Pauldrons & Gloved Hands
  for (const [side, uArm, lArm, hand] of [
    [1, bi.UpperArmL, bi.LowerArmL, bi.HandL],
    [-1, bi.UpperArmR, bi.LowerArmR, bi.HandR],
  ]) {
    const pauldron = new THREE.SphereGeometry(0.058, 10, 8);
    pauldron.scale(1.15, 0.72, 0.92);
    pauldron.translate(side * 0.168, 1.405, 0);
    parts.push(paintAndSkinPart(pauldron, PALETTE.coatTrimCyan, PALETTE.coatMid, uArm, bi.Chest, 0.35));

    const upperArmGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.24, 9);
    upperArmGeo.rotateZ(side * -0.20);
    upperArmGeo.translate(side * 0.195, 1.27, 0);
    parts.push(paintAndSkinPart(upperArmGeo, PALETTE.coatDark, PALETTE.coatMid, uArm));

    const foreArmGeo = new THREE.CylinderGeometry(0.037, 0.031, 0.22, 9);
    foreArmGeo.rotateZ(side * -0.13);
    foreArmGeo.translate(side * 0.235, 1.04, 0.005);
    parts.push(paintAndSkinPart(foreArmGeo, PALETTE.coatMid, PALETTE.coatTrimCyan, lArm));

    const handGeo = new THREE.SphereGeometry(0.034, 8, 8);
    handGeo.scale(0.8, 1.25, 0.9);
    handGeo.translate(side * 0.252, 0.915, 0.012);
    parts.push(paintAndSkinPart(handGeo, PALETTE.bootDark, PALETTE.skin, hand));
  }

  // 4. Tapered Legs, Greaves & Traveler Boots (Soles strictly at Y = 0.000!)
  for (const [side, uLeg, lLeg, foot] of [
    [1, bi.UpperLegL, bi.LowerLegL, bi.FootL],
    [-1, bi.UpperLegR, bi.LowerLegR, bi.FootR],
  ]) {
    const x = side * 0.095;

    // Thigh (0.46 .. 0.88)
    const thighGeo = new THREE.CylinderGeometry(0.066, 0.048, 0.42, 10);
    thighGeo.translate(x, 0.67, 0);
    parts.push(paintAndSkinPart(thighGeo, PALETTE.leggings, PALETTE.skin, uLeg));

    // Calf / Traveler Boot Cuff (0.08 .. 0.46)
    const calfGeo = new THREE.CylinderGeometry(0.049, 0.040, 0.38, 10);
    calfGeo.translate(x, 0.27, 0);
    parts.push(paintAndSkinPart(calfGeo, PALETTE.coatTrimCyan, PALETTE.bootDark, lLeg));

    // Boot Foot & Sole (bottom strictly at Y = 0.000 .. 0.080, pointing +Z!)
    const bootUpper = new THREE.BoxGeometry(0.086, 0.058, 0.185);
    bootUpper.translate(x, 0.049, 0.036);
    parts.push(paintAndSkinPart(bootUpper, PALETTE.bootDark, PALETTE.coatMid, foot));

    const bootSole = new THREE.BoxGeometry(0.092, 0.020, 0.195);
    bootSole.translate(x, 0.010, 0.038);
    parts.push(paintAndSkinPart(bootSole, PALETTE.coatTrimCyan, PALETTE.bootSole, foot));
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function quatKeyframesFromEulerSamples(boneName, times, eulerSamplesXYZ) {
  const values = [];
  const e = new THREE.Euler(0, 0, 0, 'XYZ');
  const q = new THREE.Quaternion();
  for (const [rx, ry, rz] of eulerSamplesXYZ) {
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

function posKeyframes(boneName, times, vecSamplesXYZ) {
  const values = [];
  for (const [x, y, z] of vecSamplesXYZ) {
    values.push(x, y, z);
  }
  return new THREE.VectorKeyframeTrack(`${boneName}.position`, times, values);
}

function createLocomotionCycleClip(name, duration, opts) {
  const N = 8;
  const times = [];
  for (let i = 0; i <= N; i += 1) {
    times.push((i / N) * duration);
  }

  const {
    legSwing,
    kneeBend,
    armSwing,
    elbowBend,
    torsoLean,
    torsoTwist,
    hipBob,
    scarfLift,
    hairBounce,
  } = opts;

  const hipsPos = [];
  const hipsRot = [];
  const spineRot = [];
  const chestRot = [];
  const headRot = [];
  const hairRot = [];
  const scarfRot = [];
  const uLegL = [];
  const lLegL = [];
  const footL = [];
  const uLegR = [];
  const lLegR = [];
  const footR = [];
  const uArmL = [];
  const lArmL = [];
  const uArmR = [];
  const lArmR = [];

  for (let i = 0; i <= N; i += 1) {
    const phase = (i / N) * Math.PI * 2;
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const s2 = Math.sin(phase * 2);
    const c2 = Math.cos(phase * 2);

    // Hips double-frequency vertical bob (lowest at foot strike, highest mid-stride)
    hipsPos.push([0, 0.92 + c2 * hipBob, 0]);
    hipsRot.push([torsoLean * 0.35, -s * torsoTwist * 0.5, s * 0.035]);
    spineRot.push([torsoLean * 0.45, s * torsoTwist * 0.55, 0]);
    chestRot.push([torsoLean * 0.55, s * torsoTwist * 0.65, -s * 0.03]);
    // Counter-stabilize head so gaze stays level forward
    headRot.push([-torsoLean * 0.65 + s2 * 0.025, -s * torsoTwist * 0.45, 0]);

    hairRot.push([scarfLift * 0.55 + Math.abs(s2) * hairBounce, s * 0.08, 0]);
    scarfRot.push([scarfLift + s2 * hairBounce * 0.9, -s * 0.1, 0]);

    // In +Z forward space: negative X rotation swings thigh forward (+Z)!
    const swingL = -s * legSwing;
    const swingR = s * legSwing;
    // Knee bends backward (+X rotation) during recovery (when thigh moves from back to front, c > 0)
    const kneeL = Math.max(0.06, (Math.max(0, c) * 0.85 + 0.15) * kneeBend);
    const kneeR = Math.max(0.06, (Math.max(0, -c) * 0.85 + 0.15) * kneeBend);

    uLegL.push([swingL, 0, 0]);
    lLegL.push([kneeL, 0, 0]);
    footL.push([-swingL * 0.35 - kneeL * 0.25, 0, 0]);

    uLegR.push([swingR, 0, 0]);
    lLegR.push([kneeR, 0, 0]);
    footR.push([-swingR * 0.35 - kneeR * 0.25, 0, 0]);

    // Arms swing opposite to same-side leg; negative X swings forearm forward (+Z)
    uArmL.push([s * armSwing + torsoLean * 0.3, 0, 0.08]);
    lArmL.push([-elbowBend - Math.max(0, -s) * 0.25, 0, 0]);

    uArmR.push([-s * armSwing + torsoLean * 0.3, 0, -0.08]);
    lArmR.push([-elbowBend - Math.max(0, s) * 0.25, 0, 0]);
  }

  return new THREE.AnimationClip(name, duration, [
    posKeyframes('Hips', times, hipsPos),
    quatKeyframesFromEulerSamples('Hips', times, hipsRot),
    quatKeyframesFromEulerSamples('Spine', times, spineRot),
    quatKeyframesFromEulerSamples('Chest', times, chestRot),
    quatKeyframesFromEulerSamples('Head', times, headRot),
    quatKeyframesFromEulerSamples('HairTail', times, hairRot),
    quatKeyframesFromEulerSamples('ScarfTail', times, scarfRot),
    quatKeyframesFromEulerSamples('UpperLegL', times, uLegL),
    quatKeyframesFromEulerSamples('LowerLegL', times, lLegL),
    quatKeyframesFromEulerSamples('FootL', times, footL),
    quatKeyframesFromEulerSamples('UpperLegR', times, uLegR),
    quatKeyframesFromEulerSamples('LowerLegR', times, lLegR),
    quatKeyframesFromEulerSamples('FootR', times, footR),
    quatKeyframesFromEulerSamples('UpperArmL', times, uArmL),
    quatKeyframesFromEulerSamples('LowerArmL', times, lArmL),
    quatKeyframesFromEulerSamples('UpperArmR', times, uArmR),
    quatKeyframesFromEulerSamples('LowerArmR', times, lArmR),
  ]);
}

function buildAnimationClips() {
  // 1. Idle (2.4s calm anime breathing & subtle breeze in hair/scarf)
  const idleTimes = [0, 0.6, 1.2, 1.8, 2.4];
  const idleClip = new THREE.AnimationClip('Idle', 2.4, [
    posKeyframes('Hips', idleTimes, [
      [0, 0.92, 0],
      [0.004, 0.926, 0],
      [0, 0.932, 0],
      [-0.004, 0.926, 0],
      [0, 0.92, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', idleTimes, [
      [0, 0.02, 0],
      [-0.018, 0.01, 0],
      [-0.032, 0, 0],
      [-0.018, -0.01, 0],
      [0, 0.02, 0],
    ]),
    quatKeyframesFromEulerSamples('Chest', idleTimes, [
      [0, 0.03, 0],
      [-0.025, 0.015, 0],
      [-0.04, 0, 0],
      [-0.025, -0.015, 0],
      [0, 0.03, 0],
    ]),
    quatKeyframesFromEulerSamples('Head', idleTimes, [
      [0.01, -0.03, 0],
      [0.0, 0.0, 0.01],
      [-0.015, 0.03, 0],
      [0.0, 0.0, -0.01],
      [0.01, -0.03, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmL', idleTimes, [
      [0.03, 0, 0.05],
      [0.01, 0, 0.075],
      [-0.02, 0, 0.09],
      [0.01, 0, 0.075],
      [0.03, 0, 0.05],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', idleTimes, [
      [-0.02, 0, -0.05],
      [0.0, 0, -0.075],
      [0.03, 0, -0.09],
      [0.0, 0, -0.075],
      [-0.02, 0, -0.05],
    ]),
    quatKeyframesFromEulerSamples('LowerArmL', idleTimes, [
      [-0.18, 0, 0],
      [-0.22, 0, 0],
      [-0.25, 0, 0],
      [-0.22, 0, 0],
      [-0.18, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerArmR', idleTimes, [
      [-0.18, 0, 0],
      [-0.22, 0, 0],
      [-0.25, 0, 0],
      [-0.22, 0, 0],
      [-0.18, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('HairTail', idleTimes, [
      [0.06, 0, 0.02],
      [0.10, 0.03, -0.02],
      [0.13, 0, -0.03],
      [0.09, -0.03, 0.01],
      [0.06, 0, 0.02],
    ]),
    quatKeyframesFromEulerSamples('ScarfTail', idleTimes, [
      [0.08, 0, -0.02],
      [0.14, -0.04, 0.03],
      [0.18, 0, 0.04],
      [0.12, 0.04, -0.01],
      [0.08, 0, -0.02],
    ]),
  ]);

  // 2. Walk (1.0s relaxed rhythmic stride)
  const walkClip = createLocomotionCycleClip('Walk', 1.0, {
    legSwing: 0.46,
    kneeBend: 0.58,
    armSwing: 0.36,
    elbowBend: 0.28,
    torsoLean: 0.05,
    torsoTwist: 0.09,
    hipBob: 0.022,
    scarfLift: 0.22,
    hairBounce: 0.08,
  });

  // 3. Run (0.68s athletic open-world jog/run)
  const runClip = createLocomotionCycleClip('Run', 0.68, {
    legSwing: 0.78,
    kneeBend: 1.08,
    armSwing: 0.68,
    elbowBend: 0.82,
    torsoLean: 0.16,
    torsoTwist: 0.15,
    hipBob: 0.042,
    scarfLift: 0.52,
    hairBounce: 0.15,
  });

  // 4. Sprint (0.48s high-energy anime dash run!)
  const sprintClip = createLocomotionCycleClip('Sprint', 0.48, {
    legSwing: 1.04,
    kneeBend: 1.32,
    armSwing: 0.92,
    elbowBend: 1.05,
    torsoLean: 0.30,
    torsoTwist: 0.21,
    hipBob: 0.056,
    scarfLift: 0.88,
    hairBounce: 0.22,
  });

  // 5. JumpStart (0.22s crisp anticipation -> upward launch)
  const jsTimes = [0, 0.07, 0.22];
  const jumpStartClip = new THREE.AnimationClip('JumpStart', 0.22, [
    posKeyframes('Hips', jsTimes, [
      [0, 0.92, 0],
      [0, 0.81, 0],
      [0, 0.96, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', jsTimes, [
      [0.08, 0, 0],
      [0.24, 0, 0],
      [-0.10, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegL', jsTimes, [
      [-0.15, 0, 0],
      [-0.55, 0, 0],
      [-0.68, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegL', jsTimes, [
      [0.25, 0, 0],
      [0.95, 0, 0],
      [0.85, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegR', jsTimes, [
      [0.05, 0, 0],
      [-0.45, 0, 0],
      [0.22, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegR', jsTimes, [
      [0.15, 0, 0],
      [0.85, 0, 0],
      [0.35, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmL', jsTimes, [
      [0.2, 0, 0.1],
      [0.55, 0, 0.18],
      [-0.85, 0, 0.28],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', jsTimes, [
      [0.2, 0, -0.1],
      [0.55, 0, -0.18],
      [-0.75, 0, -0.28],
    ]),
    quatKeyframesFromEulerSamples('ScarfTail', jsTimes, [
      [0.2, 0, 0],
      [0.45, 0, 0],
      [0.75, 0, 0],
    ]),
  ]);

  // 6. Airborne (0.90s expressive mid-air hover/fall loop)
  const airTimes = [0, 0.45, 0.90];
  const airborneClip = new THREE.AnimationClip('Airborne', 0.90, [
    posKeyframes('Hips', airTimes, [
      [0, 0.94, 0],
      [0, 0.96, 0],
      [0, 0.94, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', airTimes, [
      [0.08, 0, 0],
      [0.12, 0, 0],
      [0.08, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegL', airTimes, [
      [-0.58, 0, 0.04],
      [-0.50, 0, 0.05],
      [-0.58, 0, 0.04],
    ]),
    quatKeyframesFromEulerSamples('LowerLegL', airTimes, [
      [0.88, 0, 0],
      [0.78, 0, 0],
      [0.88, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegR', airTimes, [
      [0.18, 0, -0.04],
      [0.25, 0, -0.05],
      [0.18, 0, -0.04],
    ]),
    quatKeyframesFromEulerSamples('LowerLegR', airTimes, [
      [0.48, 0, 0],
      [0.58, 0, 0],
      [0.48, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmL', airTimes, [
      [-0.45, 0, 0.48],
      [-0.55, 0, 0.56],
      [-0.45, 0, 0.48],
    ]),
    quatKeyframesFromEulerSamples('LowerArmL', airTimes, [
      [-0.45, 0, 0],
      [-0.35, 0, 0],
      [-0.45, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', airTimes, [
      [-0.38, 0, -0.48],
      [-0.48, 0, -0.56],
      [-0.38, 0, -0.48],
    ]),
    quatKeyframesFromEulerSamples('LowerArmR', airTimes, [
      [-0.45, 0, 0],
      [-0.35, 0, 0],
      [-0.45, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('HairTail', airTimes, [
      [0.65, 0.05, 0],
      [0.82, -0.05, 0],
      [0.65, 0.05, 0],
    ]),
    quatKeyframesFromEulerSamples('ScarfTail', airTimes, [
      [0.95, -0.06, 0],
      [1.12, 0.06, 0],
      [0.95, -0.06, 0],
    ]),
  ]);

  // 7. Land (0.24s cushioned anime knee-flex impact recovery)
  const landTimes = [0, 0.09, 0.24];
  const landClip = new THREE.AnimationClip('Land', 0.24, [
    posKeyframes('Hips', landTimes, [
      [0, 0.90, 0],
      [0, 0.76, 0],
      [0, 0.92, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', landTimes, [
      [0.14, 0, 0],
      [0.28, 0, 0],
      [0.02, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('Chest', landTimes, [
      [0.10, 0, 0],
      [0.22, 0, 0],
      [0.0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegL', landTimes, [
      [-0.32, 0, 0],
      [-0.68, 0, 0.04],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegL', landTimes, [
      [0.55, 0, 0],
      [1.12, 0, 0],
      [0.06, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('FootL', landTimes, [
      [-0.22, 0, 0],
      [-0.42, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegR', landTimes, [
      [-0.22, 0, 0],
      [-0.62, 0, -0.04],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegR', landTimes, [
      [0.45, 0, 0],
      [1.06, 0, 0],
      [0.06, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('FootR', landTimes, [
      [-0.20, 0, 0],
      [-0.40, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmL', landTimes, [
      [-0.15, 0, 0.35],
      [0.32, 0, 0.26],
      [0.02, 0, 0.06],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', landTimes, [
      [-0.15, 0, -0.35],
      [0.32, 0, -0.26],
      [-0.02, 0, -0.06],
    ]),
    quatKeyframesFromEulerSamples('ScarfTail', landTimes, [
      [0.75, 0, 0],
      [0.18, 0, 0],
      [0.08, 0, 0],
    ]),
  ]);

  // 8. Attack1 (0.46s crisp right-to-left diagonal anime sword slash)
  const a1Times = [0, 0.11, 0.24, 0.46];
  const attack1Clip = new THREE.AnimationClip('Attack1', 0.46, [
    posKeyframes('Hips', a1Times, [
      [0, 0.92, 0],
      [0, 0.88, -0.04],
      [0, 0.87, 0.14],
      [0, 0.92, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', a1Times, [
      [0, 0, 0],
      [0.12, -0.42, 0],
      [0.22, 0.54, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('Chest', a1Times, [
      [0, 0, 0],
      [0.08, -0.35, 0],
      [0.14, 0.46, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', a1Times, [
      [0, 0, 0],
      [-1.15, -0.55, -0.45],
      [-0.35, 1.08, 0.35],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerArmR', a1Times, [
      [0, 0, 0],
      [-0.85, 0, 0],
      [-0.18, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('HandR', a1Times, [
      [0, 0, 0],
      [-0.35, 0, 0],
      [0.52, 0.22, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmL', a1Times, [
      [0, 0, 0],
      [0.32, 0, 0.28],
      [0.52, -0.25, 0.42],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegR', a1Times, [
      [0, 0, 0],
      [0.24, 0, 0],
      [-0.48, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('ScarfTail', a1Times, [
      [0.08, 0, 0],
      [0.35, 0.38, 0],
      [0.68, -0.52, 0],
      [0.12, 0, 0],
    ]),
  ]);

  // 9. Attack2 (0.48s reverse upward-left-to-right cross slash)
  const a2Times = [0, 0.12, 0.26, 0.48];
  const attack2Clip = new THREE.AnimationClip('Attack2', 0.48, [
    posKeyframes('Hips', a2Times, [
      [0, 0.89, 0.04],
      [0, 0.86, 0.0],
      [0, 0.90, 0.16],
      [0, 0.92, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', a2Times, [
      [0.16, 0.42, 0],
      [0.18, 0.56, 0],
      [0.08, -0.58, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('Chest', a2Times, [
      [0.10, 0.36, 0],
      [0.12, 0.44, 0],
      [0.04, -0.48, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', a2Times, [
      [-0.35, 0.95, 0.25],
      [0.15, 1.18, 0.42],
      [-1.02, -0.82, -0.48],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerArmR', a2Times, [
      [-0.25, 0, 0],
      [-0.65, 0, 0],
      [-0.12, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('HandR', a2Times, [
      [0.35, 0, 0],
      [-0.28, -0.3, 0],
      [0.48, -0.22, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegL', a2Times, [
      [-0.18, 0, 0],
      [0.22, 0, 0],
      [-0.52, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('ScarfTail', a2Times, [
      [0.52, -0.4, 0],
      [0.42, -0.55, 0],
      [0.74, 0.58, 0],
      [0.10, 0, 0],
    ]),
  ]);

  // 10. Attack3 (0.64s high-commitment stepping wide horizontal Aether cleave finisher)
  const a3Times = [0, 0.16, 0.34, 0.48, 0.64];
  const attack3Clip = new THREE.AnimationClip('Attack3', 0.64, [
    posKeyframes('Hips', a3Times, [
      [0, 0.90, 0],
      [0, 0.80, -0.06],
      [0, 0.84, 0.24],
      [0, 0.86, 0.16],
      [0, 0.92, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', a3Times, [
      [0, -0.35, 0],
      [0.24, -0.85, 0],
      [0.28, 0.92, 0],
      [0.16, 0.48, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('Chest', a3Times, [
      [0, -0.25, 0],
      [0.18, -0.62, 0],
      [0.22, 0.72, 0],
      [0.10, 0.32, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', a3Times, [
      [-0.4, -0.4, -0.2],
      [-0.85, -0.95, -0.65],
      [-0.55, 1.25, 0.45],
      [-0.25, 0.65, 0.2],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerArmR', a3Times, [
      [-0.2, 0, 0],
      [-0.92, 0, 0],
      [-0.08, 0, 0],
      [-0.22, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('HandR', a3Times, [
      [0, 0, 0],
      [-0.45, 0, 0],
      [0.68, 0.28, 0],
      [0.28, 0.1, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegR', a3Times, [
      [0, 0, 0],
      [0.42, 0, 0],
      [-0.68, 0, 0],
      [-0.38, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegR', a3Times, [
      [0, 0, 0],
      [0.65, 0, 0],
      [0.82, 0, 0],
      [0.42, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('ScarfTail', a3Times, [
      [0.2, 0, 0],
      [0.58, 0.72, 0],
      [0.95, -0.85, 0],
      [0.52, -0.35, 0],
      [0.10, 0, 0],
    ]),
  ]);

  // 11. HeavyAttack (0.78s two-handed overhead charge -> crushing Aether slam)
  const hvTimes = [0, 0.26, 0.40, 0.56, 0.78];
  const heavyAttackClip = new THREE.AnimationClip('HeavyAttack', 0.78, [
    posKeyframes('Hips', hvTimes, [
      [0, 0.92, 0],
      [0, 0.99, -0.06],
      [0, 0.75, 0.22],
      [0, 0.79, 0.16],
      [0, 0.92, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', hvTimes, [
      [0, 0, 0],
      [-0.28, -0.18, 0],
      [0.46, 0.16, 0],
      [0.32, 0.08, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('Chest', hvTimes, [
      [0, 0, 0],
      [-0.24, -0.12, 0],
      [0.36, 0.12, 0],
      [0.22, 0.05, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', hvTimes, [
      [0, 0, 0],
      [-2.35, -0.15, -0.18],
      [-0.25, 0.12, -0.08],
      [-0.18, 0.08, -0.06],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerArmR', hvTimes, [
      [0, 0, 0],
      [-0.55, 0, 0],
      [-0.10, 0, 0],
      [-0.18, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('HandR', hvTimes, [
      [0, 0, 0],
      [-0.45, 0, 0],
      [0.78, 0, 0],
      [0.48, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmL', hvTimes, [
      [0, 0, 0],
      [-2.05, 0.25, 0.22],
      [0.35, 0, 0.32],
      [0.22, 0, 0.18],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegL', hvTimes, [
      [0, 0, 0],
      [-0.35, 0, 0],
      [-0.78, 0, 0],
      [-0.48, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegL', hvTimes, [
      [0, 0, 0],
      [0.48, 0, 0],
      [1.05, 0, 0],
      [0.65, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('ScarfTail', hvTimes, [
      [0.08, 0, 0],
      [0.85, 0, 0],
      [1.12, 0, 0],
      [0.45, 0, 0],
      [0.08, 0, 0],
    ]),
  ]);

  // 12. Dodge (0.40s low aerodynamic anime dash evade)
  const dgTimes = [0, 0.10, 0.26, 0.40];
  const dodgeClip = new THREE.AnimationClip('Dodge', 0.40, [
    posKeyframes('Hips', dgTimes, [
      [0, 0.92, 0],
      [0, 0.68, 0.08],
      [0, 0.72, 0.12],
      [0, 0.92, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', dgTimes, [
      [0, 0, 0],
      [0.52, 0, 0],
      [0.42, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('Chest', dgTimes, [
      [0, 0, 0],
      [0.28, 0, 0],
      [0.22, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegL', dgTimes, [
      [0, 0, 0],
      [-0.85, 0, 0],
      [-0.55, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegL', dgTimes, [
      [0, 0, 0],
      [1.25, 0, 0],
      [0.85, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegR', dgTimes, [
      [0, 0, 0],
      [0.58, 0, 0],
      [0.35, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegR', dgTimes, [
      [0, 0, 0],
      [0.75, 0, 0],
      [0.45, 0, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmL', dgTimes, [
      [0, 0, 0],
      [0.78, 0, 0.35],
      [0.55, 0, 0.25],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', dgTimes, [
      [0, 0, 0],
      [0.78, 0, -0.35],
      [0.55, 0, -0.25],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('ScarfTail', dgTimes, [
      [0.08, 0, 0],
      [1.18, 0, 0],
      [1.05, 0, 0],
      [0.12, 0, 0],
    ]),
  ]);

  // 13. HitReact (0.34s crisp upper-body recoil stagger)
  const hrTimes = [0, 0.08, 0.20, 0.34];
  const hitReactClip = new THREE.AnimationClip('HitReact', 0.34, [
    posKeyframes('Hips', hrTimes, [
      [0, 0.92, 0],
      [0, 0.86, -0.10],
      [0, 0.88, -0.06],
      [0, 0.92, 0],
    ]),
    quatKeyframesFromEulerSamples('Spine', hrTimes, [
      [0, 0, 0],
      [-0.36, 0.18, 0],
      [-0.18, 0.10, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('Head', hrTimes, [
      [0, 0, 0],
      [-0.28, 0.12, 0],
      [-0.12, 0.06, 0],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmL', hrTimes, [
      [0, 0, 0],
      [-0.45, 0, 0.45],
      [-0.25, 0, 0.25],
      [0, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', hrTimes, [
      [0, 0, 0],
      [-0.45, 0, -0.45],
      [-0.25, 0, -0.25],
      [0, 0, 0],
    ]),
  ]);

  // 14. Defeat (0.90s dramatic drop-to-one-knee collapse)
  const dfTimes = [0, 0.28, 0.58, 0.90];
  const defeatClip = new THREE.AnimationClip('Defeat', 0.90, [
    posKeyframes('Hips', dfTimes, [
      [0, 0.92, 0],
      [0, 0.78, -0.08],
      [0, 0.50, -0.04],
      [0, 0.46, -0.02],
    ]),
    quatKeyframesFromEulerSamples('Spine', dfTimes, [
      [0, 0, 0],
      [-0.22, 0.12, 0],
      [0.42, 0.06, 0],
      [0.56, 0.04, 0],
    ]),
    quatKeyframesFromEulerSamples('Head', dfTimes, [
      [0, 0, 0],
      [-0.2, 0, 0],
      [0.35, 0, 0],
      [0.48, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegL', dfTimes, [
      [0, 0, 0],
      [-0.35, 0, 0],
      [-1.12, 0, 0],
      [-1.18, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegL', dfTimes, [
      [0, 0, 0],
      [0.55, 0, 0],
      [1.42, 0, 0],
      [1.48, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperLegR', dfTimes, [
      [0, 0, 0],
      [0.15, 0, 0],
      [0.32, 0, 0],
      [0.38, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('LowerLegR', dfTimes, [
      [0, 0, 0],
      [0.65, 0, 0],
      [1.75, 0, 0],
      [1.82, 0, 0],
    ]),
    quatKeyframesFromEulerSamples('UpperArmL', dfTimes, [
      [0, 0, 0],
      [0.2, 0, 0.25],
      [-0.35, 0, 0.12],
      [-0.42, 0, 0.08],
    ]),
    quatKeyframesFromEulerSamples('UpperArmR', dfTimes, [
      [0, 0, 0],
      [0.2, 0, -0.25],
      [0.15, 0, -0.12],
      [0.22, 0, -0.08],
    ]),
  ]);

  return [
    idleClip,
    walkClip,
    runClip,
    sprintClip,
    jumpStartClip,
    airborneClip,
    landClip,
    attack1Clip,
    attack2Clip,
    attack3Clip,
    heavyAttackClip,
    dodgeClip,
    hitReactClip,
    eatOrKeepClip(defeatClip),
  ];
}

function eatOrKeepClip(clip) {
  return clip;
}

async function main() {
  const { root, bones, boneIndex } = createSkeleton();
  const geometry = buildAnimeWayfarerGeometry(boneIndex);
  geometry.computeBoundingBox();

  const material = new THREE.MeshStandardMaterial({
    name: 'WayfarerAnimePrototypeMat',
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.06,
  });

  const skinnedMesh = new THREE.SkinnedMesh(geometry, material);
  skinnedMesh.name = 'WayfarerBodyMesh';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;

  const rigGroup = new THREE.Group();
  rigGroup.name = 'AR0XIA_WayfarerPrototypeRig';
  rigGroup.add(root);
  rigGroup.add(skinnedMesh);

  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.bind(skeleton);

  const scene = new THREE.Scene();
  scene.name = 'WayfarerScene';
  scene.add(rigGroup);

  const animations = buildAnimationClips();
  const exporter = new GLTFExporter();
  const arrayBuffer = await exporter.parseAsync(scene, {
    binary: true,
    animations,
  });

  const outDir = resolve(ROOT, 'public/assets/models');
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, 'ar0xia-wayfarer-prototype.glb');
  writeFileSync(outPath, Buffer.from(arrayBuffer));

  const bbox = geometry.boundingBox;
  console.log(
    `[M3 Character Generator] Wrote ${outPath} (${arrayBuffer.byteLength} bytes) | ` +
      `Bones: ${bones.length} | Clips: ${animations.map((c) => c.name).join(', ')} | ` +
      `Height: [${bbox.min.y.toFixed(3)}m .. ${bbox.max.y.toFixed(3)}m]`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
