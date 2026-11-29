/** Offline conversion of the self-contained, flat-colored meshes in the supplied kit.
 * Textured gallery extras and empty/export-display planes are deliberately excluded.
 * Run: node scripts/import-scenery.mjs (no new runtime/tool dependencies).
 */
import fs from "node:fs";
import crypto from "node:crypto";
import * as T from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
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
  emissive: 0xffffff,
  emissiveIntensity: 0.15,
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
  geo = mergeVertices(geo, 1e-5);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const converted = new T.Mesh(geo, material);
  converted.name = id;
  converted.userData = { sourceMesh: name, heightMeters: height };
  out.add(converted);
  report.push({
    id,
    sourceMesh: name,
    height,
    vertices: geo.attributes.position.count,
    triangles: geo.index.count / 3,
  });
}
const output = Buffer.from(
  await new GLTFExporter().parseAsync(out, { binary: true }),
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
  excluded:
    "Plan and Plane007 require unavailable external image files (Bobs/Foot/List maps). Empty meshes, gallery floor grass008 and unused variants are not exported. All selected variants are solid-colored source geometry; authored material colors are baked to linear vertex colors, not replacement art.",
  license:
    "User-selected FBX. No model license verified; confirm distribution rights before public/commercial release.",
};
fs.writeFileSync(
  "public/assets/models/scenery-kit.source.json",
  JSON.stringify(provenance, null, 2) + "\n",
);
console.log("Converted", report.length, "models;", output.length, "bytes");
