/** Offline LOD conversion of the self-contained, flat-colored source meshes.
 * Textured gallery extras and empty/export-display planes are deliberately excluded.
 * Run: node scripts/import-scenery.mjs (no new runtime/tool dependencies).
 */
import fs from "node:fs";
import crypto from "node:crypto";
import * as T from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { SimplifyModifier } from "three/examples/jsm/modifiers/SimplifyModifier.js";
import { embedSceneryDetail } from "./asset-tools/scenery-detail.mjs";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
globalThis.window = { URL };
// These external textures belong only to the two excluded gallery models.
// Never export a placeholder texture or silently substitute it onto a selected mesh.
globalThis.document = {
  createElementNS: () => ({
    addEventListener() {},
    removeEventListener() {},
    set src(_v) {},
  }),
};
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
  async readAsDataURL(blob) {
    this.result =
      "data:" +
      blob.type +
      ";base64," +
      Buffer.from(await blob.arrayBuffer()).toString("base64");
    this.onloadend?.();
  }
};
const input = "assets/source/scenery/tree.fbx",
  raw = fs.readFileSync(input);
const source = new FBXLoader().parse(
  raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength),
  "",
);
source.updateMatrixWorld(true);
const selection = {
  broadleafA: ["LowPoly_Tree_009", 8],
  broadleafB: ["LowPoly_Tree_013", 9],
  coniferA: ["LowPoly_Tree_027", 10],
  coniferB: ["LowPoly_Tree_035", 9],
  coastal: ["LowPoly_Tree_003", 7],
  blossom: ["LowPoly_Tree_033", 8],
  autumn: ["LowPoly_Tree_004", 8],
  deadwood: ["LowPoly_Tree_023", 4],
  log: ["LowPoly_Tree_048", 0.8],
  bushA: ["bush", 1.0],
  bushB: ["bush002", 0.7],
  rockA: ["rock", 0.8],
  rockB: ["rock002", 1.4],
  rockC: ["rock001", 0.4],
  purpleFlower: ["tulip002", 0.45],
  whiteFlower: ["tulip001", 0.4],
  yellowFlower: ["tulip003", 0.5],
  redFlower: ["tulip004", 0.4],
  meadowFlower: ["flower", 0.35],
  mushroom: ["mushroom001", 0.2],
  reeds: ["reeds", 1.2],
  grassClump: ["grass002", 0.4],
  cactus: ["cactus003", 1.5],
};
const out = new T.Group();
out.name = "ImportedSceneryKit";
const material = new T.MeshStandardMaterial({
  name: "Scenery_AuthoredVertexColors",
  vertexColors: true,
  roughness: 1,
  emissive: 0x000000,
});
const report = [];
for (const [id, [name, height]] of Object.entries(selection)) {
  const mesh = source.getObjectByName(name);
  if (!mesh?.isMesh) throw Error("Missing selected mesh " + name);
  const mats = [mesh.material].flat();
  if (mats.some((m) => m.map))
    throw Error("Selected mesh requires unavailable textures: " + name);
  let geo = mesh.geometry.index
    ? mesh.geometry.toNonIndexed()
    : mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);
  const colors = new Float32Array(geo.attributes.position.count * 3);
  for (const group of geo.groups) {
    const m = mats[group.materialIndex];
    for (let i = group.start; i < group.start + group.count; i++) {
      colors[i * 3] = m.color.r;
      colors[i * 3 + 1] = m.color.g;
      colors[i * 3 + 2] = m.color.b;
    }
  }
  geo.setAttribute("color", new T.BufferAttribute(colors, 3));
  geo.clearGroups();
  geo.deleteAttribute("uv");
  geo.computeBoundingBox();
  const box = geo.boundingBox,
    size = box.getSize(new T.Vector3()),
    scale = height / size.y;
  geo.translate(
    -(box.min.x + box.max.x) / 2,
    -box.min.y,
    -(box.min.z + box.max.z) / 2,
  );
  geo.scale(scale, scale, scale);
  // Weld flat-shaded duplicate normals before offline simplification. Preserve
  // vertex palette boundaries; recompute flat normals after reducing topology.
  geo.deleteAttribute("normal");
  geo = mergeVertices(geo, 1e-4);
  const tree = [
    "broadleafA",
    "broadleafB",
    "coniferA",
    "coniferB",
    "coastal",
    "blossom",
    "autumn",
    "deadwood",
  ].includes(id);
  const target = tree
    ? 1500
    : id.startsWith("bush")
      ? 300
      : id.startsWith("rock")
        ? 240
        : id === "log" || id === "cactus"
          ? 300
          : 180;
  const sourceTriangles = geo.index.count / 3;
  const reduce = async (g, limit) =>
    new SimplifyModifier().modify(
      g,
      Math.max(
        0,
        g.attributes.position.count * (1 - limit / (g.index.count / 3)),
      ),
    );
  const near = await reduce(geo, target);
  const far = await reduce(geo, tree ? 300 : id.startsWith("rock") ? 72 : 48);
  for (const [suffix, reduced] of [
    ["", near],
    ["_LOD", far],
  ]) {
    // Flat normals retain the source's low-poly silhouette and save normal seams
    // from limiting the topology reducer. A tiny embedded atlas adds actual detail.
    let final = reduced.toNonIndexed();
    final.computeVertexNormals();
    const pos = final.attributes.position,
      col = final.attributes.color;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i += 3) {
      const r = col.getX(i),
        g = col.getY(i),
        b = col.getZ(i);
      const warmFoliage =
        (id === "blossom" || id === "autumn") && Math.max(r, g, b) > 0.04;
      const slot = warmFoliage
        ? 1
        : r > g * 1.25 && r > b * 1.2
          ? 0
          : g > r * 1.15
            ? 1
            : 2;
      const coords = [
        [0.025, 0.05],
        [0.305, 0.05],
        [0.165, 0.95],
      ];
      for (let k = 0; k < 3; k++) {
        uv[(i + k) * 2] = slot / 3 + coords[k][0];
        uv[(i + k) * 2 + 1] = coords[k][1];
        // The source palette is extremely dark. Lift albedo, never white emission.
        if (tree || id.startsWith("bush")) {
          const c = new T.Color().setRGB(
            col.getX(i + k),
            col.getY(i + k),
            col.getZ(i + k),
          );
          c.multiplyScalar(2.4);
          const max = Math.max(c.r, c.g, c.b);
          if (max > 0 && max < 0.08) c.multiplyScalar(0.08 / max);
          if (id === "blossom" && warmFoliage)
            c.lerp(new T.Color(0xf2a7d7), 0.35);
          col.setXYZ(
            i + k,
            Math.min(1, c.r),
            Math.min(1, c.g),
            Math.min(1, c.b),
          );
        }
      }
    }
    final.setAttribute("uv", new T.BufferAttribute(uv, 2));
    final = mergeVertices(final, 1e-5);
    final.computeBoundingBox();
    final.translate(0, -final.boundingBox.min.y, 0);
    final.computeBoundingBox();
    final.computeBoundingSphere();
    const converted = new T.Mesh(final, material);
    converted.name = id + suffix;
    converted.userData = {
      sourceMesh: name,
      heightMeters: height,
      lod: suffix ? "far" : "near",
    };
    out.add(converted);
    report.push({
      id: id + suffix,
      sourceMesh: name,
      height,
      sourceTriangles,
      vertices: final.attributes.position.count,
      triangles: final.index.count / 3,
    });
  }
}
const output = embedSceneryDetail(
  Buffer.from(await new GLTFExporter().parseAsync(out, { binary: true })),
);
fs.writeFileSync("public/assets/models/scenery-kit.glb", output);
const hash = (b) => crypto.createHash("sha256").update(b).digest("hex");
const provenance = {
  sourceUrl:
    "https://github.com/ar0x1/ar0x-assets/blob/main/3D%20models/tree.fbx",
  sourceGitBlob: "9446b1456cb19bb0651dbbf358d82356fce821ba",
  sourceFile: input,
  sourceSha256: hash(raw),
  runtimeFile: "public/assets/models/scenery-kit.glb",
  runtimeBytes: output.length,
  runtimeSha256: hash(output),
  models: report,
  textureSupplement:
    "Embedded deterministic 192x64 bark/foliage/stone detail atlas generated by scripts/asset-tools/scenery-detail.mjs, multiplied by lifted source vertex palette. Not original/recovered source textures. White emissive fill removed. Offline meshoptimizer near/far topology reduction; source FBX unchanged.",
  excluded:
    "Plan and Plane007 require unavailable external image files (Bobs/Foot/List maps). Empty meshes, gallery floor grass008 and unused variants are not exported. Selected source variants have solid-color materials, not source texture maps. See textureSupplement for the added detail atlas and palette lift.",
  license:
    "User-selected FBX. No model license verified; confirm distribution rights before public/commercial release.",
};
fs.writeFileSync(
  "public/assets/models/scenery-kit.source.json",
  JSON.stringify(provenance, null, 2) + "\n",
);
console.log("Converted", report.length, "models;", output.length, "bytes");
