/** Deterministic, tile-sized bark/leaf/stone detail supplement, not recovered source art. */
import { deflateSync } from "node:zlib";
export function sceneryDetailPng() {
  const width = 192,
    height = 64,
    raw = Buffer.alloc((width * 3 + 1) * height);
  const hash = (x, y) => {
    let h = Math.imul(x + 71, 374761393) ^ Math.imul(y + 19, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const local = x % 64,
        noise = hash(local, y),
        slot = Math.floor(x / 64);
      const grooves = Math.sin(local * 0.72 + Math.sin(y * 0.14) * 1.2);
      const leaves =
        Math.sin(local * 0.52 + Math.sin(y * 0.43) * 2) * Math.cos(y * 0.42);
      const v = Math.round(
        slot === 0
          ? 228 + grooves * 8 + noise * 12
          : slot === 1
            ? 232 + leaves * 4 + noise * 10
            : 235 + noise * 15,
      );
      const i = y * (width * 3 + 1) + 1 + x * 3;
      raw[i] = raw[i + 1] = raw[i + 2] = Math.min(255, v);
    }
  const crc = (b) => {
    let c = 0xffffffff;
    for (const v of b) {
      c ^= v;
      for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type),
      out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length);
    t.copy(out, 4);
    data.copy(out, 8);
    out.writeUInt32BE(crc(Buffer.concat([t, data])), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
export function embedSceneryDetail(glb) {
  const j = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12))),
    start = 20 + glb.readUInt32LE(12),
    bin = glb.subarray(start + 8, start + 8 + glb.readUInt32LE(start)),
    png = sceneryDetailPng();
  const offset = (bin.length + 3) & ~3,
    payload = Buffer.alloc((offset + png.length + 3) & ~3);
  bin.copy(payload);
  png.copy(payload, offset);
  const view = j.bufferViews.length;
  j.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: png.length });
  j.images = [
    {
      bufferView: view,
      mimeType: "image/png",
      name: "Supplemental_Bark_Foliage_Stone_Detail",
    },
  ];
  j.samplers = [
    { magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 },
  ];
  j.textures = [{ sampler: 0, source: 0 }];
  j.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 };
  j.buffers[0].byteLength = payload.length;
  const json = Buffer.from(JSON.stringify(j)),
    padded = Buffer.alloc((json.length + 3) & ~3, 32);
  json.copy(padded);
  const out = Buffer.alloc(12 + 8 + padded.length + 8 + payload.length);
  out.write("glTF");
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(padded.length, 12);
  out.write("JSON", 16);
  padded.copy(out, 20);
  const end = 20 + padded.length;
  out.writeUInt32LE(payload.length, end);
  out.write("BIN\0", end + 4);
  payload.copy(out, end + 8);
  return out;
}
