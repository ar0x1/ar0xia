/**
 * Deterministic M4 Original Environmental .glb Asset Generator
 *
 * Generates two original binary glTF 2.0 (.glb) architectural assets for
 * AR0XIA Region 01 (Aurelia Resonance Basin):
 *  1. public/assets/models/helios-aether-spire.glb  (Futuristic Structure Landmark)
 *  2. public/assets/models/windchime-cottage.glb    (Settlement Building Kit)
 *
 * 100% original procedural geometry — zero external copyrighted IP.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const OUT_DIR = path.resolve('public/assets/models');
fs.mkdirSync(OUT_DIR, { recursive: true });

function tintPart(geo, hexColor, matrix4) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix4) g.applyMatrix4(matrix4);
  g.computeVertexNormals();

  const pos = g.getAttribute('position');
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  }

  const col = new THREE.Color(hexColor);
  const colors = new Float32Array(pos.count * 3);
  const norm = g.getAttribute('normal');
  for (let i = 0; i < pos.count; i += 1) {
    // Subtle vertical ambient-occlusion gradient baked into vertex colors for crisp anime depth
    const ny = norm ? norm.getY(i) : 0.5;
    const shade = 0.88 + Math.max(0, ny) * 0.14;
    colors[i * 3] = Math.min(1, col.r * shade);
    colors[i * 3 + 1] = Math.min(1, col.g * shade);
    colors[i * 3 + 2] = Math.min(1, col.b * shade);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function matCompose(px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
  m.compose(new THREE.Vector3(px, py, pz), q, new THREE.Vector3(sx, sy, sz));
  return m;
}

/**
 * Minimal, rock-solid binary glTF 2.0 (.glb) writer for multi-node static meshes
 * with POSITION, NORMAL, TEXCOORD_0, and COLOR_0 attributes.
 */
function exportMeshesToGlb(namedGeometries, outFile) {
  const bufferChunks = [];
  let byteOffset = 0;

  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];

  function appendFloat32Accessor(array, itemSize, typeStr, computeMinMax = false) {
    const f32 = array instanceof Float32Array ? array : new Float32Array(array);
    const bytes = Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength);
    bufferChunks.push(bytes);

    const viewIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: bytes.byteLength,
      target: 34962, // ARRAY_BUFFER
    });
    byteOffset += bytes.byteLength;
    while (byteOffset % 4 !== 0) {
      bufferChunks.push(Buffer.alloc(1));
      byteOffset += 1;
    }

    const count = f32.length / itemSize;
    const acc = {
      bufferView: viewIdx,
      componentType: 5126, // FLOAT
      count,
      type: typeStr,
    };

    if (computeMinMax) {
      const min = new Array(itemSize).fill(Infinity);
      const max = new Array(itemSize).fill(-Infinity);
      for (let i = 0; i < count; i += 1) {
        for (let c = 0; c < itemSize; c += 1) {
          const v = f32[i * itemSize + c];
          if (v < min[c]) min[c] = v;
          if (v > max[c]) max[c] = v;
        }
      }
      acc.min = min;
      acc.max = max;
    }

    const accIdx = accessors.length;
    accessors.push(acc);
    return accIdx;
  }

  for (const { name, geometry, roughness = 0.45, metalness = 0.25 } of namedGeometries) {
    const posAttr = geometry.getAttribute('position');
    const normAttr = geometry.getAttribute('normal');
    const uvAttr = geometry.getAttribute('uv');
    const colAttr = geometry.getAttribute('color');

    const posAcc = appendFloat32Accessor(posAttr.array, 3, 'VEC3', true);
    const normAcc = appendFloat32Accessor(normAttr.array, 3, 'VEC3', false);
    const uvAcc = appendFloat32Accessor(uvAttr.array, 2, 'VEC2', false);
    const colAcc = appendFloat32Accessor(colAttr.array, 3, 'VEC3', false);

    const meshIdx = meshes.length;
    meshes.push({
      name,
      primitives: [
        {
          attributes: {
            POSITION: posAcc,
            NORMAL: normAcc,
            TEXCOORD_0: uvAcc,
            COLOR_0: colAcc,
          },
          mode: 4, // TRIANGLES
        },
      ],
    });

    nodes.push({
      name,
      mesh: meshIdx,
      extras: { roughness, metalness },
    });
  }

  const binBody = Buffer.concat(bufferChunks);
  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'AR0XIA-M4-WorldAssetGenerator',
      copyright: 'Original AR0XIA Procedural Asset (CC0 / Project-Owned)',
    },
    scene: 0,
    scenes: [
      {
        name: path.basename(outFile, '.glb'),
        nodes: nodes.map((_, idx) => idx),
      },
    ],
    nodes,
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBody.byteLength }],
  };

  let jsonBytes = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  while (jsonBytes.byteLength % 4 !== 0) {
    jsonBytes = Buffer.concat([jsonBytes, Buffer.from(' ')]);
  }

  let paddedBin = binBody;
  while (paddedBin.byteLength % 4 !== 0) {
    paddedBin = Buffer.concat([paddedBin, Buffer.alloc(1)]);
  }

  const totalLength = 12 + 8 + jsonBytes.byteLength + 8 + paddedBin.byteLength;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBytes.byteLength, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(paddedBin.byteLength, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  const glbBuffer = Buffer.concat([header, jsonHeader, jsonBytes, binHeader, paddedBin]);
  fs.writeFileSync(outFile, glbBuffer);
  return glbBuffer.byteLength;
}

// ============================================================================
// 1. HELIOS AETHER RELAY SPIRE (Futuristic Structure Landmark — ~14.6m tall)
// ============================================================================
function buildHeliosAetherSpireGlb() {
  const alloyParts = [];
  const coreParts = [];

  // Hexagonal stepped titanium-ceramic foundation dais (radius 3.4m, height 0.65m)
  alloyParts.push(
    tintPart(new THREE.CylinderGeometry(3.1, 3.55, 0.45, 6), 0xdde5ef, matCompose(0, 0.225, 0)),
    tintPart(new THREE.CylinderGeometry(2.35, 2.75, 0.35, 6), 0x263244, matCompose(0, 0.62, 0)),
  );

  // Glowing hexagonal Aether conduit trim at base
  coreParts.push(
    tintPart(new THREE.CylinderGeometry(2.85, 2.88, 0.08, 6), 0x45e6ff, matCompose(0, 0.46, 0)),
  );

  // Central tapered sleek white-titanium monolith shaft (y: 0.8m -> 11.6m)
  alloyParts.push(
    tintPart(new THREE.CylinderGeometry(0.68, 1.32, 10.8, 6), 0xf0f5fa, matCompose(0, 6.2, 0)),
    // Upper spearhead crown (y: 11.6m -> 14.6m)
    tintPart(new THREE.ConeGeometry(0.76, 3.0, 6), 0xf4f8fc, matCompose(0, 13.1, 0)),
  );

  // 3 radial swept obsidian-and-gold futuristic stabilizer fins around the spire
  for (let i = 0; i < 3; i += 1) {
    const angle = (i * Math.PI * 2) / 3;
    const rLower = 1.65;
    const lx = Math.sin(angle) * rLower;
    const lz = Math.cos(angle) * rLower;

    // Lower angled obsidian buttress leg
    alloyParts.push(
      tintPart(
        new THREE.BoxGeometry(0.36, 5.4, 1.05),
        0x1e293b,
        matCompose(lx, 3.1, lz, -0.14, angle, 0),
      ),
    );
    // Gold-anodized precision trim blade on outer edge
    alloyParts.push(
      tintPart(
        new THREE.BoxGeometry(0.14, 7.6, 0.28),
        0xeab308,
        matCompose(Math.sin(angle) * 1.48, 5.6, Math.cos(angle) * 1.48, -0.06, angle, 0),
      ),
    );
    // Floating upper Tuning Fork wing fin (y: 8.2m .. 12.6m)
    alloyParts.push(
      tintPart(
        new THREE.BoxGeometry(0.22, 4.4, 0.68),
        0xe2e8f0,
        matCompose(Math.sin(angle) * 1.32, 10.2, Math.cos(angle) * 1.32, 0.05, angle, 0),
      ),
    );
    // Luminous vertical Aether energy vein recessed along each face
    coreParts.push(
      tintPart(
        new THREE.BoxGeometry(0.16, 9.4, 0.22),
        0x38bdf8,
        matCompose(Math.sin(angle + Math.PI / 3) * 0.96, 6.0, Math.cos(angle + Math.PI / 3) * 0.96, 0, angle + Math.PI / 3, 0),
      ),
    );
  }

  // Radiant suspended apex Aether prism core
  coreParts.push(
    tintPart(new THREE.OctahedronGeometry(0.62, 0), 0x7ef4ff, matCompose(0, 14.95, 0, 0, 0, 0, 0.75, 1.45, 0.75)),
  );

  const alloyMerged = mergeGeometries(alloyParts, false);
  const coreMerged = mergeGeometries(coreParts, false);

  const outPath = path.join(OUT_DIR, 'helios-aether-spire.glb');
  const bytes = exportMeshesToGlb(
    [
      { name: 'HeliosAlloyStructure', geometry: alloyMerged, roughness: 0.28, metalness: 0.65 },
      { name: 'HeliosResonanceCore', geometry: coreMerged, roughness: 0.15, metalness: 0.2 },
    ],
    outPath,
  );
  console.log(`Generated ${outPath} (${bytes} bytes)`);
}

// ============================================================================
// 2. WINDCHIME HAMLET COTTAGE (Stylized Anime Settlement Building — ~6.4m tall)
// ============================================================================
function buildWindchimeCottageGlb() {
  const stonePlasterParts = [];
  const timberRoofParts = [];
  const lanternWindowParts = [];

  // 1. Weathered stone plinth foundation (5.6m x 0.55m x 4.8m) + front porch steps (+Z front)
  stonePlasterParts.push(
    tintPart(new THREE.BoxGeometry(5.6, 0.56, 4.8), 0x8f9aa5, matCompose(0, 0.28, 0)),
    tintPart(new THREE.BoxGeometry(2.1, 0.28, 0.85), 0x9aa5b1, matCompose(0, 0.14, 2.75)),
    tintPart(new THREE.BoxGeometry(1.85, 0.48, 0.48), 0xa3adb8, matCompose(0, 0.24, 2.45)),
  );

  // Stone chimney on -X side wall
  stonePlasterParts.push(
    tintPart(new THREE.BoxGeometry(0.78, 5.8, 0.88), 0x7c8794, matCompose(-2.85, 3.05, -0.65)),
    tintPart(new THREE.BoxGeometry(0.96, 0.26, 1.06), 0x64707d, matCompose(-2.85, 6.02, -0.65)),
  );

  // 2. Warm cream anime plaster main walls (5.2m x 3.1m x 4.4m) + gable triangle walls
  stonePlasterParts.push(
    tintPart(new THREE.BoxGeometry(5.2, 3.1, 4.4), 0xf3ead8, matCompose(0, 2.1, 0)),
    // Upper gable infill blocks
    tintPart(new THREE.BoxGeometry(3.4, 1.05, 4.32), 0xefe4ce, matCompose(0, 4.15, 0)),
    tintPart(new THREE.BoxGeometry(1.7, 0.85, 4.30), 0xefe4ce, matCompose(0, 5.05, 0)),
  );

  // 3. Half-timbered dark cedar framing posts & crossbeams
  const timberHex = 0x543828;
  for (const sx of [-2.62, 2.62]) {
    for (const sz of [-2.22, 0, 2.22]) {
      timberRoofParts.push(
        tintPart(new THREE.BoxGeometry(0.18, 3.2, 0.18), timberHex, matCompose(sx, 2.12, sz)),
      );
    }
  }
  // Horizontal eaves & mid-wall waist beams
  timberRoofParts.push(
    tintPart(new THREE.BoxGeometry(5.36, 0.18, 4.56), timberHex, matCompose(0, 3.62, 0)),
    tintPart(new THREE.BoxGeometry(5.34, 0.14, 4.54), timberHex, matCompose(0, 1.95, 0)),
    // Front arched timber door + frame (+Z)
    tintPart(new THREE.BoxGeometry(1.18, 2.18, 0.16), 0x6b442a, matCompose(0, 1.62, 2.22)),
    tintPart(new THREE.BoxGeometry(2.35, 0.16, 1.05), timberHex, matCompose(0, 2.95, 2.68)),
    tintPart(new THREE.CylinderGeometry(0.08, 0.08, 2.38, 6), timberHex, matCompose(-0.98, 1.76, 3.05)),
    tintPart(new THREE.CylinderGeometry(0.08, 0.08, 2.38, 6), timberHex, matCompose(0.98, 1.76, 3.05)),
  );

  // 4. Stylized Cel-Slate Pitched Gable Roof (left & right slopes + ridge beam + finials)
  const roofSlateHex = 0x36536e;
  const roofPitch = 0.62;
  timberRoofParts.push(
    tintPart(
      new THREE.BoxGeometry(3.65, 0.22, 5.35),
      roofSlateHex,
      matCompose(-1.42, 4.62, 0, 0, 0, roofPitch),
    ),
    tintPart(
      new THREE.BoxGeometry(3.65, 0.22, 5.35),
      roofSlateHex,
      matCompose(1.42, 4.62, 0, 0, 0, -roofPitch),
    ),
    // Ornamental ridge beam & upturned anime eaves finials
    tintPart(new THREE.BoxGeometry(0.32, 0.30, 5.65), 0xd4a359, matCompose(0, 5.72, 0)),
    tintPart(new THREE.ConeGeometry(0.24, 0.65, 4), 0xeab308, matCompose(0, 6.12, 2.75)),
    tintPart(new THREE.ConeGeometry(0.24, 0.65, 4), 0xeab308, matCompose(0, 6.12, -2.75)),
  );

  // 5. Warm glowing cottage windows & hanging porch lantern
  const warmGlowHex = 0xffcf70;
  lanternWindowParts.push(
    // Front left & right windows (+Z)
    tintPart(new THREE.BoxGeometry(0.76, 0.88, 0.12), warmGlowHex, matCompose(-1.58, 2.32, 2.21)),
    tintPart(new THREE.BoxGeometry(0.76, 0.88, 0.12), warmGlowHex, matCompose(1.58, 2.32, 2.21)),
    // Back & side windows
    tintPart(new THREE.BoxGeometry(0.86, 0.88, 0.12), warmGlowHex, matCompose(0, 2.32, -2.21)),
    tintPart(new THREE.BoxGeometry(0.12, 0.88, 0.86), warmGlowHex, matCompose(2.61, 2.32, 0.2)),
    // Upper gable round/diamond attic window
    tintPart(new THREE.BoxGeometry(0.56, 0.56, 0.14), warmGlowHex, matCompose(0, 4.35, 2.18, 0, 0, Math.PI / 4)),
    // Hanging warm amber porch lantern
    tintPart(new THREE.CylinderGeometry(0.16, 0.13, 0.34, 6), 0xffb84d, matCompose(0.98, 2.58, 3.22)),
  );

  const outPath = path.join(OUT_DIR, 'windchime-cottage.glb');
  const bytes = exportMeshesToGlb(
    [
      {
        name: 'CottageStoneAndPlaster',
        geometry: mergeGeometries(stonePlasterParts, false),
        roughness: 0.85,
        metalness: 0.02,
      },
      {
        name: 'CottageTimberAndRoof',
        geometry: mergeGeometries(timberRoofParts, false),
        roughness: 0.68,
        metalness: 0.08,
      },
      {
        name: 'CottageWarmLanterns',
        geometry: mergeGeometries(lanternWindowParts, false),
        roughness: 0.25,
        metalness: 0.1,
      },
    ],
    outPath,
  );
  console.log(`Generated ${outPath} (${bytes} bytes)`);
}

buildHeliosAetherSpireGlb();
buildWindchimeCottageGlb();
