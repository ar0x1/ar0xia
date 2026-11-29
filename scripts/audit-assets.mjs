// Lossless inspection only. Keep original authored GLBs; no quality-reducing re-encode.
import fs from "node:fs";
import crypto from "node:crypto";
const dir = "public/assets/models",
  assets = [];
for (const filename of fs
  .readdirSync(dir)
  .filter((x) => x.endsWith(".glb"))
  .sort()) {
  const buffer = fs.readFileSync(`${dir}/${filename}`);
  if (buffer.toString("ascii", 0, 4) !== "glTF")
    throw Error("Invalid GLB " + filename);
  const json = JSON.parse(
    buffer.toString("utf8", 20, 20 + buffer.readUInt32LE(12)).trim(),
  );
  assets.push({
    filename,
    fileBytes: buffer.length,
    sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
    meshes: json.meshes?.length || 0,
    primitives: (json.meshes || []).reduce(
      (n, m) => n + m.primitives.length,
      0,
    ),
    materials: json.materials?.length || 0,
    textures: json.textures?.length || 0,
    images: json.images?.length || 0,
    skins: json.skins?.length || 0,
    animations: json.animations?.map((a) => a.name) || [],
    extensions: json.extensionsUsed || [],
    source: "Original AR0XIA deterministic generator in scripts/",
    status:
      "Prototype art; not claimed final production character/environment art",
  });
}
const duplicates = assets.filter((a, i) =>
  assets.some((b, j) => i !== j && b.sha256 === a.sha256),
);
const report = {
  assets,
  totalBytes: assets.reduce((n, a) => n + a.fileBytes, 0),
  duplicateWholeFiles: duplicates.map((a) => a.filename),
  compressionDecision:
    "Nine small vertex-colored local GLBs. No embedded image textures. Existing Meshopt/KTX2 loading support retained; no lossy re-encoding or extra decoder justified by current bytes. Geometry/render submission was a measured cost, not download size.",
  licensing:
    "Original generated AR0XIA art; dependency/basis decoder licenses remain in public asset documentation. No new external art.",
};
fs.mkdirSync("docs/M8-verification", { recursive: true });
fs.writeFileSync(
  "docs/M8-verification/asset-audit.json",
  JSON.stringify(report, null, 2),
);
console.log(
  JSON.stringify({
    models: assets.length,
    totalBytes: report.totalBytes,
    duplicates: duplicates.length,
  }),
);
