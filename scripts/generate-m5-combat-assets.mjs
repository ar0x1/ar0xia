#!/usr/bin/env node
/**
 * Deterministic M5 Combat Asset Generator for AR0XIA.
 *
 * Generates two 100% original binary glTF 2.0 (.glb) assets in `public/assets/models/`:
 *   1. `aether-astral-blade.glb` — Temporary M5 melee test sword archetype
 *      ("Astral Resonance Shortsword": grip origin at (0,0,0), blade along +Z,
 *       dark-titanium fuller, gold harmonic guard, luminous cyan Aether edge).
 *   2. `hollow-aether-construct.glb` — First playable original AR0XIA enemy archetype
 *      ("Hollow Aether Construct — Dissonant Sentinel": 1.92m tall, 15-bone rigged
 *       SkinnedMesh humanoid construct with fractured obsidian armor, horned white
 *       porcelain mask, crimson-violet dissonant core, crystalline arm-glaive, and
 *       7 embedded skeletal AnimationClips: Idle, Walk, Run, Alert, EnemySlash,
 *       Stagger, Defeat).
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

function paintGeometry(rawGeo, hexColor) {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  if (rawGeo !== geo) rawGeo.dispose();
  if (!geo.getAttribute('normal')) geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  if (!geo.getAttribute('uv')) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  const col = new THREE.Color(hexColor).convertSRGBToLinear();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i += 1) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

// ============================================================================
// 1. AETHER ASTRAL BLADE (Temporary M5 Melee Sword Archetype)
// ============================================================================
async function generateAstralBladeGlb(exporter, outDir) {
  const parts = [];

  // Pommel crystal (-Z end of grip)
  const pommel = paintGeometry(new THREE.OctahedronGeometry(0.038, 0), 0x38bdf8);
  pommel.translate(0, 0, -0.15);
  parts.push(pommel);

  // Wrapped hilt grip centered at (0, 0, -0.05) -> hand grasps (0,0,0)
  const grip = paintGeometry(new THREE.CylinderGeometry(0.018, 0.02, 0.19, 8), 0x1e293b);
  grip.rotateX(Math.PI / 2);
  grip.translate(0, 0, -0.05);
  parts.push(grip);

  // Gold harmonic crossguard wing at z = +0.055
  const guardCenter = paintGeometry(new THREE.BoxGeometry(0.19, 0.034, 0.044), 0xfbbf24);
  guardCenter.translate(0, 0, 0.055);
  parts.push(guardCenter);

  const guardCore = paintGeometry(new THREE.OctahedronGeometry(0.03, 0), 0x67e8f9);
  guardCore.scale(1.1, 0.7, 1.3);
  guardCore.translate(0, 0, 0.062);
  parts.push(guardCore);

  // Dark-titanium central blade spine (z = +0.08 .. +0.76)
  const fuller = paintGeometry(new THREE.BoxGeometry(0.034, 0.016, 0.68), 0x334155);
  fuller.translate(0, 0, 0.42);
  parts.push(fuller);

  // Luminous cyan Aether cutting edge & tapered tip (z = +0.08 .. +0.96)
  const edgeBody = paintGeometry(new THREE.BoxGeometry(0.068, 0.008, 0.72), 0x67e8f9);
  edgeBody.translate(0, 0, 0.44);
  parts.push(edgeBody);

  const tip = paintGeometry(new THREE.ConeGeometry(0.036, 0.22, 4), 0xa5f3fc);
  tip.scale(1.0, 0.24, 1.0);
  tip.rotateX(Math.PI / 2);
  tip.translate(0, 0, 0.91);
  parts.push(tip);

  const bladeGeo = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();

  const mat = new THREE.MeshStandardMaterial({
    name: 'AstralBladeMat',
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.55,
  });

  const mesh = new THREE.Mesh(bladeGeo, mat);
  mesh.name = 'AstralResonanceBladeMesh';

  const scene = new THREE.Scene();
  scene.name = 'AstralBladeScene';
  scene.add(mesh);

  const buf = await exporter.parseAsync(scene, { binary: true });
  const outPath = resolve(outDir, 'aether-astral-blade.glb');
  writeFileSync(outPath, Buffer.from(buf));
  console.log(`[M5 Asset Generator] Wrote ${outPath} (${buf.byteLength} bytes)`);
}

// ============================================================================
// 2. HOLLOW AETHER CONSTRUCT (15-Bone Rigged Enemy Sentinel + 7 Clips)
// ============================================================================
function createConstructSkeleton() {
  const bones = [];
  const boneIndex = {};

  function addBone(name, parent, x, y, z) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    const idx = bones.length;
    bones.push(b);
    boneIndex[name] = idx;
    if (parent) parent.add(b);
    return b;
  }

  const root = addBone('Root', null, 0, 0, 0);
  const hips = addBone('Hips', root, 0, 0.98, 0);
  const spine = addBone('Spine', hips, 0, 0.22, 0);          // Y = 1.20
  const chest = addBone('Chest', spine, 0, 0.24, 0);         // Y = 1.44
  const head = addBone('Head', chest, 0, 0.26, 0);           // Y = 1.70
  addBone('HaloRing', chest, 0, 0.18, -0.18);                // Floating back dissonance ring

  const upperArmL = addBone('UpperArmL', chest, 0.26, 0.12, 0);
  const lowerArmL = addBone('LowerArmL', upperArmL, 0.08, -0.32, 0.04);

  const upperArmR = addBone('UpperArmR', chest, -0.26, 0.12, 0);
  const lowerArmR = addBone('LowerArmR', upperArmR, -0.08, -0.30, 0.04);
  addBone('GlaiveR', lowerArmR, -0.02, -0.22, 0.18);         // Integrated arm-glaive

  const upperLegL = addBone('UpperLegL', hips, 0.13, -0.06, 0);
  const lowerLegL = addBone('LowerLegL', upperLegL, 0, -0.46, 0);

  const upperLegR = addBone('UpperLegR', hips, -0.13, -0.06, 0);
  const lowerLegR = addBone('LowerLegR', upperLegR, 0, -0.46, 0);

  root.updateMatrixWorld(true);
  return { root, bones, boneIndex };
}

function buildConstructSkinnedGeometry(boneIndex) {
  const parts = [];

  function pushSkinnedPart(rawGeo, hexColor, boneName, wx, wy, wz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const geo = paintGeometry(rawGeo, hexColor);
    const m4 = new THREE.Matrix4().compose(
      new THREE.Vector3(wx, wy, wz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
    geo.applyMatrix4(m4);
    geo.computeVertexNormals();

    const count = geo.getAttribute('position').count;
    const skinIndices = new Uint16Array(count * 4);
    const skinWeights = new Float32Array(count * 4);
    const bIdx = boneIndex[boneName] ?? 0;
    for (let i = 0; i < count; i += 1) {
      skinIndices[i * 4] = bIdx;
      skinWeights[i * 4] = 1.0;
    }
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));
    parts.push(geo);
  }

  const C_OBSIDIAN = 0x1e2230;
  const C_SLATE = 0x363d52;
  const C_PORCELAIN = 0xeae6df;
  const C_CRIMSON = 0xf43f5e;
  const C_VIOLET = 0xa855f7;
  const C_GOLD_TRIM = 0xd97706;

  // Pelvis & armored tassets
  pushSkinnedPart(new THREE.OctahedronGeometry(0.19, 0), C_OBSIDIAN, 'Hips', 0, 0.98, 0, 0, 0, 0, 1.2, 0.85, 0.95);
  pushSkinnedPart(new THREE.BoxGeometry(0.12, 0.28, 0.18), C_SLATE, 'Hips', 0.19, 0.88, 0, 0, 0, -0.18);
  pushSkinnedPart(new THREE.BoxGeometry(0.12, 0.28, 0.18), C_SLATE, 'Hips', -0.19, 0.88, 0, 0, 0, 0.18);

  // Dissonant glowing core in abdomen/spine + armored rib-plates
  pushSkinnedPart(new THREE.OctahedronGeometry(0.14, 0), C_CRIMSON, 'Spine', 0, 1.22, 0.02, 0, 0, 0, 1.0, 1.25, 0.9);
  pushSkinnedPart(new THREE.CylinderGeometry(0.24, 0.16, 0.30, 6), C_OBSIDIAN, 'Chest', 0, 1.46, 0, 0, Math.PI / 6, 0);
  pushSkinnedPart(new THREE.BoxGeometry(0.18, 0.10, 0.26), C_CRIMSON, 'Chest', 0, 1.47, 0.04);

  // Floating fractured dissonance halo behind shoulders
  pushSkinnedPart(new THREE.TorusGeometry(0.34, 0.028, 6, 12), C_VIOLET, 'HaloRing', 0, 1.62, -0.20);
  pushSkinnedPart(new THREE.OctahedronGeometry(0.06, 0), C_CRIMSON, 'HaloRing', 0, 1.98, -0.20);

  // Horned porcelain sentinel mask + glowing crimson visor eye
  pushSkinnedPart(new THREE.DodecahedronGeometry(0.14, 0), C_OBSIDIAN, 'Head', 0, 1.74, -0.02);
  pushSkinnedPart(new THREE.BoxGeometry(0.18, 0.22, 0.08), C_PORCELAIN, 'Head', 0, 1.74, 0.09);
  pushSkinnedPart(new THREE.BoxGeometry(0.13, 0.035, 0.04), C_CRIMSON, 'Head', 0, 1.75, 0.13);
  pushSkinnedPart(new THREE.ConeGeometry(0.036, 0.24, 4), C_GOLD_TRIM, 'Head', 0.10, 1.90, 0.05, -0.2, 0, -0.28);
  pushSkinnedPart(new THREE.ConeGeometry(0.036, 0.24, 4), C_GOLD_TRIM, 'Head', -0.10, 1.90, 0.05, -0.2, 0, 0.28);

  // Left Shoulder Pauldron & Shield-Gauntlet Arm
  pushSkinnedPart(new THREE.ConeGeometry(0.16, 0.24, 5), C_SLATE, 'UpperArmL', 0.29, 1.58, 0, 0, 0, -0.65);
  pushSkinnedPart(new THREE.CylinderGeometry(0.065, 0.055, 0.30, 6), C_OBSIDIAN, 'UpperArmL', 0.30, 1.40, 0);
  pushSkinnedPart(new THREE.BoxGeometry(0.11, 0.32, 0.16), C_SLATE, 'LowerArmL', 0.34, 1.08, 0.06);

  // Right Shoulder Pauldron, Arm & Integrated Crimson-Aether Glaive Blade!
  pushSkinnedPart(new THREE.ConeGeometry(0.17, 0.26, 5), C_SLATE, 'UpperArmR', -0.29, 1.58, 0, 0, 0, 0.65);
  pushSkinnedPart(new THREE.CylinderGeometry(0.065, 0.055, 0.30, 6), C_OBSIDIAN, 'UpperArmR', -0.30, 1.40, 0);
  pushSkinnedPart(new THREE.CylinderGeometry(0.06, 0.05, 0.28, 6), C_SLATE, 'LowerArmR', -0.34, 1.10, 0.05);
  // Long crystalline arm-glaive extending forward (+Z) from GlaiveR bone
  pushSkinnedPart(new THREE.BoxGeometry(0.045, 0.10, 0.78), C_CRIMSON, 'GlaiveR', -0.36, 0.96, 0.52);
  pushSkinnedPart(new THREE.ConeGeometry(0.06, 0.28, 4), C_VIOLET, 'GlaiveR', -0.36, 0.96, 1.02, Math.PI / 2, 0, 0, 0.45, 1.0, 1.0);

  // Left & Right Digitigrade Construct Legs (soles planted cleanly at Y = 0.000!)
  pushSkinnedPart(new THREE.CylinderGeometry(0.095, 0.072, 0.44, 6), C_OBSIDIAN, 'UpperLegL', 0.13, 0.70, 0);
  pushSkinnedPart(new THREE.CylinderGeometry(0.075, 0.042, 0.48, 6), C_SLATE, 'LowerLegL', 0.13, 0.25, 0);
  pushSkinnedPart(new THREE.BoxGeometry(0.11, 0.05, 0.18), C_GOLD_TRIM, 'LowerLegL', 0.13, 0.025, 0.03);

  pushSkinnedPart(new THREE.CylinderGeometry(0.095, 0.072, 0.44, 6), C_OBSIDIAN, 'UpperLegR', -0.13, 0.70, 0);
  pushSkinnedPart(new THREE.CylinderGeometry(0.075, 0.042, 0.48, 6), C_SLATE, 'LowerLegR', -0.13, 0.25, 0);
  pushSkinnedPart(new THREE.BoxGeometry(0.11, 0.05, 0.18), C_GOLD_TRIM, 'LowerLegR', -0.13, 0.025, 0.03);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function posTrack(boneName, times, samples) {
  const vals = [];
  for (const s of samples) vals.push(s[0], s[1], s[2]);
  return new THREE.VectorKeyframeTrack(`${boneName}.position`, times, vals);
}

function quatTrack(boneName, times, eulerSamples) {
  const vals = [];
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  for (const s of eulerSamples) {
    e.set(s[0], s[1], s[2], 'XYZ');
    q.setFromEuler(e);
    vals.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, vals);
}

function buildConstructClips() {
  // 1. Idle (2.0s ominous sentinel hover-breathe + rotating halo)
  const idleT = [0, 1.0, 2.0];
  const idleClip = new THREE.AnimationClip('Idle', 2.0, [
    posTrack('Hips', idleT, [[0, 0.98, 0], [0, 1.02, 0], [0, 0.98, 0]]),
    quatTrack('Chest', idleT, [[0.03, 0, 0], [-0.03, 0, 0], [0.03, 0, 0]]),
    quatTrack('UpperArmR', idleT, [[-0.18, 0, 0], [-0.26, 0, -0.05], [-0.18, 0, 0]]),
    quatTrack('HaloRing', idleT, [[0, 0, 0], [0, 0, Math.PI], [0, 0, Math.PI * 2]]),
  ]);

  // 2. Walk (1.0s heavy patrol stride)
  const walkT = [0, 0.25, 0.5, 0.75, 1.0];
  const walkClip = new THREE.AnimationClip('Walk', 1.0, [
    posTrack('Hips', walkT, [[0, 0.98, 0], [0, 1.01, 0], [0, 0.98, 0], [0, 1.01, 0], [0, 0.98, 0]]),
    quatTrack('UpperLegL', walkT, [[-0.38, 0, 0], [0, 0, 0], [0.38, 0, 0], [0, 0, 0], [-0.38, 0, 0]]),
    quatTrack('LowerLegL', walkT, [[0.18, 0, 0], [0.52, 0, 0], [0.12, 0, 0], [0.08, 0, 0], [0.18, 0, 0]]),
    quatTrack('UpperLegR', walkT, [[0.38, 0, 0], [0, 0, 0], [-0.38, 0, 0], [0, 0, 0], [0.38, 0, 0]]),
    quatTrack('LowerLegR', walkT, [[0.12, 0, 0], [0.08, 0, 0], [0.18, 0, 0], [0.52, 0, 0], [0.12, 0, 0]]),
    quatTrack('UpperArmL', walkT, [[0.24, 0, 0], [0, 0, 0], [-0.24, 0, 0], [0, 0, 0], [0.24, 0, 0]]),
    quatTrack('UpperArmR', walkT, [[-0.32, 0, 0], [-0.20, 0, 0], [-0.08, 0, 0], [-0.20, 0, 0], [-0.32, 0, 0]]),
  ]);

  // 3. Run (0.66s aggressive pursuit stride with glaive poised)
  const runT = [0, 0.165, 0.33, 0.495, 0.66];
  const runClip = new THREE.AnimationClip('Run', 0.66, [
    posTrack('Hips', runT, [[0, 0.94, 0], [0, 1.00, 0], [0, 0.94, 0], [0, 1.00, 0], [0, 0.94, 0]]),
    quatTrack('Spine', runT, [[0.24, -0.1, 0], [0.24, 0, 0], [0.24, 0.1, 0], [0.24, 0, 0], [0.24, -0.1, 0]]),
    quatTrack('UpperLegL', runT, [[-0.68, 0, 0], [0, 0, 0], [0.68, 0, 0], [0, 0, 0], [-0.68, 0, 0]]),
    quatTrack('LowerLegL', runT, [[0.32, 0, 0], [0.85, 0, 0], [0.22, 0, 0], [0.12, 0, 0], [0.32, 0, 0]]),
    quatTrack('UpperLegR', runT, [[0.68, 0, 0], [0, 0, 0], [-0.68, 0, 0], [0, 0, 0], [0.68, 0, 0]]),
    quatTrack('LowerLegR', runT, [[0.22, 0, 0], [0.12, 0, 0], [0.32, 0, 0], [0.85, 0, 0], [0.22, 0, 0]]),
    quatTrack('UpperArmR', runT, [[-0.45, -0.25, -0.2], [-0.50, -0.25, -0.2], [-0.45, -0.25, -0.2], [-0.50, -0.25, -0.2], [-0.45, -0.25, -0.2]]),
  ]);

  // 4. Alert (0.45s glaive raise threat posture)
  const alT = [0, 0.20, 0.45];
  const alertClip = new THREE.AnimationClip('Alert', 0.45, [
    quatTrack('Spine', alT, [[0, 0, 0], [-0.18, -0.25, 0], [0.10, -0.15, 0]]),
    quatTrack('UpperArmR', alT, [[-0.18, 0, 0], [-1.45, -0.35, -0.35], [-0.55, -0.2, -0.15]]),
    quatTrack('Head', alT, [[0, 0, 0], [-0.15, 0, 0], [0.05, 0, 0]]),
  ]);

  // 5. EnemySlash (0.98s: 0.00-0.44s high-visibility overhead telegraph -> 0.44-0.62s sweeping strike -> 0.62-0.98s recovery)
  const slT = [0, 0.36, 0.44, 0.58, 0.98];
  const slashClip = new THREE.AnimationClip('EnemySlash', 0.98, [
    posTrack('Hips', slT, [
      [0, 0.98, 0],
      [0, 1.04, -0.10],
      [0, 1.02, -0.06],
      [0, 0.84, 0.22],
      [0, 0.98, 0],
    ]),
    quatTrack('Spine', slT, [
      [0, 0, 0],
      [-0.26, -0.58, 0],
      [-0.22, -0.52, 0],
      [0.36, 0.62, 0],
      [0, 0, 0],
    ]),
    quatTrack('UpperArmR', slT, [
      [-0.2, 0, 0],
      [-1.95, -0.55, -0.42],
      [-1.85, -0.48, -0.38],
      [-0.15, 0.95, 0.25],
      [-0.2, 0, 0],
    ]),
    quatTrack('LowerArmR', slT, [
      [0, 0, 0],
      [-0.45, 0, 0],
      [-0.38, 0, 0],
      [-0.05, 0, 0],
      [0, 0, 0],
    ]),
    quatTrack('UpperArmL', slT, [
      [0, 0, 0],
      [0.45, 0, 0.35],
      [0.42, 0, 0.32],
      [-0.25, 0, 0.25],
      [0, 0, 0],
    ]),
  ]);

  // 6. Stagger (0.48s impact flinch recoil)
  const stT = [0, 0.10, 0.28, 0.48];
  const staggerClip = new THREE.AnimationClip('Stagger', 0.48, [
    posTrack('Hips', stT, [
      [0, 0.98, 0],
      [0, 0.90, -0.16],
      [0, 0.92, -0.10],
      [0, 0.98, 0],
    ]),
    quatTrack('Spine', stT, [
      [0, 0, 0],
      [-0.44, 0.24, 0],
      [-0.22, 0.12, 0],
      [0, 0, 0],
    ]),
    quatTrack('UpperArmR', stT, [
      [-0.2, 0, 0],
      [0.35, 0, -0.55],
      [0.12, 0, -0.25],
      [-0.2, 0, 0],
    ]),
  ]);

  // 7. Defeat (0.95s core shutdown & forward collapse)
  const dfT = [0, 0.32, 0.68, 0.95];
  const defeatClip = new THREE.AnimationClip('Defeat', 0.95, [
    posTrack('Hips', dfT, [
      [0, 0.98, 0],
      [0, 0.72, -0.08],
      [0, 0.34, 0.06],
      [0, 0.24, 0.10],
    ]),
    quatTrack('Spine', dfT, [
      [0, 0, 0],
      [-0.32, 0.15, 0],
      [0.85, 0.08, 0],
      [1.22, 0.05, 0],
    ]),
    quatTrack('UpperLegL', dfT, [
      [0, 0, 0],
      [-0.45, 0, 0],
      [-1.15, 0, 0],
      [-1.25, 0, 0],
    ]),
    quatTrack('LowerLegL', dfT, [
      [0, 0, 0],
      [0.75, 0, 0],
      [1.65, 0, 0],
      [1.75, 0, 0],
    ]),
    quatTrack('UpperLegR', dfT, [
      [0, 0, 0],
      [-0.35, 0, 0],
      [-0.95, 0, 0],
      [-1.10, 0, 0],
    ]),
    quatTrack('LowerLegR', dfT, [
      [0, 0, 0],
      [0.65, 0, 0],
      [1.55, 0, 0],
      [1.68, 0, 0],
    ]),
    quatTrack('UpperArmR', dfT, [
      [-0.2, 0, 0],
      [0.25, 0, -0.4],
      [-0.85, 0, -0.2],
      [-1.05, 0, -0.15],
    ]),
  ]);

  return [idleClip, walkClip, runClip, alertClip, slashClip, staggerClip, defeatClip];
}

async function generateConstructGlb(exporter, outDir) {
  const { root, bones, boneIndex } = createConstructSkeleton();
  const geometry = buildConstructSkinnedGeometry(boneIndex);
  geometry.computeBoundingBox();

  const mat = new THREE.MeshStandardMaterial({
    name: 'HollowConstructMat',
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.28,
  });

  const skinnedMesh = new THREE.SkinnedMesh(geometry, mat);
  skinnedMesh.name = 'HollowConstructMesh';

  const rigGroup = new THREE.Group();
  rigGroup.name = 'AR0XIA_HollowConstructRig';
  rigGroup.add(root);
  rigGroup.add(skinnedMesh);

  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.bind(skeleton);

  const scene = new THREE.Scene();
  scene.name = 'HollowConstructScene';
  scene.add(rigGroup);

  const animations = buildConstructClips();
  const buf = await exporter.parseAsync(scene, { binary: true, animations });
  const outPath = resolve(outDir, 'hollow-aether-construct.glb');
  writeFileSync(outPath, Buffer.from(buf));

  const bbox = geometry.boundingBox;
  console.log(
    `[M5 Asset Generator] Wrote ${outPath} (${buf.byteLength} bytes) | ` +
      `Bones: ${bones.length} | Clips: ${animations.map((c) => c.name).join(', ')} | ` +
      `Height: [${bbox.min.y.toFixed(3)}m .. ${bbox.max.y.toFixed(3)}m]`,
  );
}

async function main() {
  const outDir = resolve(ROOT, 'public/assets/models');
  mkdirSync(outDir, { recursive: true });
  const exporter = new GLTFExporter();
  await generateAstralBladeGlb(exporter, outDir);
  await generateConstructGlb(exporter, outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
