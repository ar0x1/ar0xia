/**
 * Deterministic generator for AR0XIA's original M2 environment .glb test asset:
 *   public/assets/models/ancient-waystone-arch.glb
 *
 * Produces a spec-compliant binary glTF 2.0 (.glb) model containing a multi-part
 * stepped ancient stone archway, weathered side pillars, and a central resonance crystal.
 * 100% original procedural geometry owned by the AR0XIA project (zero external IP).
 */
import { mkdirSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function createBoxGeometry(width, height, depth, offsetX = 0, offsetY = 0, offsetZ = 0) {
  const hx = width * 0.5;
  const hy = height * 0.5;
  const hz = depth * 0.5;

  // 6 faces * 4 vertices = 24 vertices
  const faces = [
    // +Z front
    { n: [0, 0, 1], v: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    // -Z back
    { n: [0, 0, -1], v: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    // +X right
    { n: [1, 0, 0], v: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    // -X left
    { n: [-1, 0, 0], v: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    // +Y top
    { n: [0, 1, 0], v: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    // -Y bottom
    { n: [0, -1, 0], v: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
  ];

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  let baseVertex = 0;
  for (const face of faces) {
    for (let i = 0; i < 4; i += 1) {
      positions.push(
        face.v[i][0] + offsetX,
        face.v[i][1] + offsetY,
        face.v[i][2] + offsetZ,
      );
      normals.push(face.n[0], face.n[1], face.n[2]);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(
      baseVertex,
      baseVertex + 1,
      baseVertex + 2,
      baseVertex,
      baseVertex + 2,
      baseVertex + 3,
    );
    baseVertex += 4;
  }

  return { positions, normals, uvs, indices };
}

function createOctahedronGeometry(radiusX, radiusY, radiusZ, offsetX = 0, offsetY = 0, offsetZ = 0) {
  const top = [0, radiusY, 0];
  const bottom = [0, -radiusY, 0];
  const ring = [
    [radiusX, 0, 0],
    [0, 0, -radiusZ],
    [-radiusX, 0, 0],
    [0, 0, radiusZ],
  ];

  const tris = [];
  for (let i = 0; i < 4; i += 1) {
    const curr = ring[i];
    const next = ring[(i + 1) % 4];
    tris.push([top, curr, next]);
    tris.push([bottom, next, curr]);
  }

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  let idx = 0;
  for (const [a, b, c] of tris) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = ab[1] * ac[2] - ab[2] * ac[1];
    const ny = ab[2] * ac[0] - ab[0] * ac[2];
    const nz = ab[0] * ac[1] - ab[1] * ac[0];
    const len = Math.hypot(nx, ny, nz) || 1;
    const n = [nx / len, ny / len, nz / len];

    for (const v of [a, b, c]) {
      positions.push(v[0] + offsetX, v[1] + offsetY, v[2] + offsetZ);
      normals.push(n[0], n[1], n[2]);
    }
    uvs.push(0.5, 1.0, 0.0, 0.0, 1.0, 0.0);
    indices.push(idx, idx + 1, idx + 2);
    idx += 3;
  }

  return { positions, normals, uvs, indices };
}

function mergeParts(parts) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vertexOffset = 0;

  for (const p of parts) {
    positions.push(...p.positions);
    normals.push(...p.normals);
    uvs.push(...p.uvs);
    for (const i of p.indices) {
      indices.push(i + vertexOffset);
    }
    vertexOffset += p.positions.length / 3;
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    minX = Math.min(minX, positions[i]);
    minY = Math.min(minY, positions[i + 1]);
    minZ = Math.min(minZ, positions[i + 2]);
    maxX = Math.max(maxX, positions[i]);
    maxY = Math.max(maxY, positions[i + 1]);
    maxZ = Math.max(maxZ, positions[i + 2]);
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
  };
}

function buildAncientWaystoneArchGlb() {
  // Mesh 0: Ancient Stone Structure (stepped plinth + twin tapered-step pillars + lintel + keystone)
  const stoneMesh = mergeParts([
    // Stepped sanctuary foundation
    createBoxGeometry(6.8, 0.36, 3.6, 0, 0.18, 0),
    createBoxGeometry(5.9, 0.32, 2.8, 0, 0.52, 0),
    // Left & right pillar bases
    createBoxGeometry(1.15, 0.55, 1.15, -2.05, 0.955, 0),
    createBoxGeometry(1.15, 0.55, 1.15, 2.05, 0.955, 0),
    // Left & right main shafts
    createBoxGeometry(0.86, 3.6, 0.86, -2.05, 3.03, 0),
    createBoxGeometry(0.86, 3.6, 0.86, 2.05, 3.03, 0),
    // Pillar capitals
    createBoxGeometry(1.22, 0.42, 1.22, -2.05, 5.04, 0),
    createBoxGeometry(1.22, 0.42, 1.22, 2.05, 5.04, 0),
    // Spanning architrave lintel & upper cornice
    createBoxGeometry(6.1, 0.62, 1.18, 0, 5.56, 0),
    createBoxGeometry(6.65, 0.32, 1.42, 0, 6.03, 0),
    // Central keystone & altar dais
    createBoxGeometry(0.95, 1.05, 1.48, 0, 5.75, 0),
    createBoxGeometry(1.5, 0.52, 1.5, 0, 0.94, 0),
  ]);

  // Mesh 1: Emissive Resonance Core & Rune Inlays
  const runeMesh = mergeParts([
    createOctahedronGeometry(0.46, 0.92, 0.46, 0, 2.35, 0),
    // Vertical rune inlay strips on pillars
    createBoxGeometry(0.14, 2.6, 0.9, -2.05, 3.05, 0),
    createBoxGeometry(0.14, 2.6, 0.9, 2.05, 3.05, 0),
    // Keystone glowing emblem
    createOctahedronGeometry(0.26, 0.42, 0.2, 0, 5.75, 0.72),
  ]);

  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let byteOffset = 0;

  function appendTypedArray(typedArray, target) {
    const raw = Buffer.from(
      typedArray.buffer,
      typedArray.byteOffset,
      typedArray.byteLength,
    );
    const pad = (4 - (raw.byteLength % 4)) % 4;
    const padded = pad > 0 ? Buffer.concat([raw, Buffer.alloc(pad)]) : raw;

    const viewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: raw.byteLength,
      target,
    });
    chunks.push(padded);
    byteOffset += padded.byteLength;
    return viewIndex;
  }

  function addMeshPrimitive(meshData, materialIndex) {
    const posView = appendTypedArray(meshData.positions, 34962);
    const normView = appendTypedArray(meshData.normals, 34962);
    const uvView = appendTypedArray(meshData.uvs, 34962);
    const idxView = appendTypedArray(meshData.indices, 34963);

    const posAcc = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: meshData.positions.length / 3,
      type: 'VEC3',
      min: meshData.min,
      max: meshData.max,
    });

    const normAcc = accessors.length;
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: meshData.normals.length / 3,
      type: 'VEC3',
    });

    const uvAcc = accessors.length;
    accessors.push({
      bufferView: uvView,
      componentType: 5126,
      count: meshData.uvs.length / 2,
      type: 'VEC2',
    });

    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: 5123,
      count: meshData.indices.length,
      type: 'SCALAR',
    });

    return {
      attributes: {
        POSITION: posAcc,
        NORMAL: normAcc,
        TEXCOORD_0: uvAcc,
      },
      indices: idxAcc,
      material: materialIndex,
    };
  }

  const stonePrim = addMeshPrimitive(stoneMesh, 0);
  const runePrim = addMeshPrimitive(runeMesh, 1);

  const gltfJson = {
    asset: {
      version: '2.0',
      generator: 'AR0XIA M2 Procedural Asset Builder',
      copyright: 'AR0XIA Original Project Asset (MIT/CC0)',
    },
    scene: 0,
    scenes: [{ name: 'AncientWaystoneArch', nodes: [0] }],
    nodes: [
      {
        name: 'AncientWaystoneArchRoot',
        children: [1, 2],
      },
      {
        name: 'SanctuaryStonework',
        mesh: 0,
      },
      {
        name: 'ResonanceRuneCore',
        mesh: 1,
      },
    ],
    materials: [
      {
        name: 'AncientCarvedStone',
        pbrMetallicRoughness: {
          baseColorFactor: [0.83, 0.84, 0.81, 1.0],
          metallicFactor: 0.06,
          roughnessFactor: 0.82,
        },
      },
      {
        name: 'AetherResonanceCrystal',
        pbrMetallicRoughness: {
          baseColorFactor: [0.35, 0.85, 0.98, 1.0],
          metallicFactor: 0.25,
          roughnessFactor: 0.18,
        },
        emissiveFactor: [0.16, 0.68, 0.92],
      },
    ],
    meshes: [
      { name: 'SanctuaryStoneworkMesh', primitives: [stonePrim] },
      { name: 'ResonanceRuneCoreMesh', primitives: [runePrim] },
    ],
    buffers: [{ byteLength: byteOffset }],
    bufferViews,
    accessors,
  };

  const jsonBytes = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonChunkData =
    jsonPad > 0 ? Buffer.concat([jsonBytes, Buffer.alloc(jsonPad, 0x20)]) : jsonBytes;

  const binChunkData = Buffer.concat(chunks);
  const totalByteLength = 12 + 8 + jsonChunkData.byteLength + 8 + binChunkData.byteLength;

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4); // version 2
  header.writeUInt32LE(totalByteLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunkData.byteLength, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunkData.byteLength, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return Buffer.concat([header, jsonHeader, jsonChunkData, binHeader, binChunkData]);
}

// 1. Write original .glb asset
const modelsDir = resolve(ROOT, 'public/assets/models');
mkdirSync(modelsDir, { recursive: true });
const glbBuffer = buildAncientWaystoneArchGlb();
const glbOutPath = resolve(modelsDir, 'ancient-waystone-arch.glb');
writeFileSync(glbOutPath, glbBuffer);
console.log(`Generated ${glbOutPath} (${glbBuffer.byteLength} bytes)`);

// 2. Copy Three.js MIT Basis Universal transcoder files for offline/local KTX2Loader support
const basisSrcDir = resolve(ROOT, 'node_modules/three/examples/jsm/libs/basis');
const basisDestDir = resolve(ROOT, 'public/assets/transcoders/basis');
if (existsSync(basisSrcDir)) {
  mkdirSync(basisDestDir, { recursive: true });
  for (const filename of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
    const srcFile = resolve(basisSrcDir, filename);
    if (existsSync(srcFile)) {
      copyFileSync(srcFile, resolve(basisDestDir, filename));
      console.log(`Copied ${filename} -> public/assets/transcoders/basis/`);
    }
  }
}
