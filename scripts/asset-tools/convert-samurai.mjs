import * as T from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
export async function convertSamurai() {
  const manager = new T.LoadingManager();
  manager.onError = (url) => {
    throw Error("Missing sword texture: " + url);
  };
  const loaded = new Promise((resolve, reject) => {
    manager.onLoad = resolve;
    manager.onError = reject;
  });
  const model = await new FBXLoader(manager).loadAsync(
    "/assets/source/dark-night-samurai/source.fbx",
  );
  await loaded;
  model.updateMatrixWorld(true);
  const original = model.getObjectByName("Dark_Night_Samurai");
  const geometry = original.geometry.clone().applyMatrix4(original.matrixWorld);
  // The sword points +Y. The guard begins ~85 source units from the pommel;
  // center the usable lower grip at y=44, not at the mesh's bounding-box center.
  const scale = 1.12 / (459.482051 - -3.450601);
  geometry.translate(0, -44, 0);
  geometry.scale(scale, scale, scale);
  const materials = [...original.material];
  const surfaces = [];
  for (let index = 0; index < materials.length; index++) {
    const mat = materials[index];
    if (!mat.map) throw Error("Missing embedded base color map: " + mat.name);
    await mat.map.image.decode();
    const source = mat.map.image;
    // Cap tiny weapon maps at 512 without dropping authored color/alpha.
    const canvas = document.createElement("canvas"),
      ratio = Math.min(
        1,
        512 / Math.max(source.naturalWidth, source.naturalHeight),
      );
    canvas.width = Math.round(source.naturalWidth * ratio);
    canvas.height = Math.round(source.naturalHeight * ratio);
    canvas
      .getContext("2d")
      .drawImage(source, 0, 0, canvas.width, canvas.height);
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.flipY = mat.map.flipY;
    const output = new T.MeshStandardMaterial({
      name: "Samurai_" + mat.name,
      map: texture,
      color: 0xffffff,
      roughness: mat.name === "Blade" ? 0.32 : 0.65,
      metalness: mat.name === "Blade" ? 0.7 : 0.2,
      side: T.DoubleSide,
    });
    const arrays = {};
    for (const [name, a] of Object.entries(geometry.attributes))
      arrays[name] = [];
    for (const group of geometry.groups) {
      if (group.materialIndex !== index) continue;
      for (let i = group.start; i < group.start + group.count; i++)
        for (const [name, a] of Object.entries(geometry.attributes))
          for (let c = 0; c < a.itemSize; c++)
            arrays[name].push(a.getComponent(i, c));
    }
    const g = new T.BufferGeometry();
    for (const [name, data] of Object.entries(arrays))
      if (name !== "color")
        g.setAttribute(
          name,
          new T.Float32BufferAttribute(
            data,
            geometry.attributes[name].itemSize,
          ),
        );
    const mesh = new T.Mesh(mergeVertices(g, 1e-5), output);
    mesh.name = "Samurai_" + mat.name.replaceAll(" ", "_");
    mesh.castShadow = true;
    surfaces.push(mesh);
  }
  const root = new T.Group();
  root.name = "DarkNightSamurai";
  root.add(...surfaces);
  root.userData = { gripAtOrigin: true, bladeAxis: "+Y", lengthMeters: 1.12 };
  const buffer = await new GLTFExporter().parseAsync(root, {
    binary: true,
    maxTextureSize: 512,
  });
  const report = surfaces.map((m) => ({
    name: m.name,
    triangles: m.geometry.index.count / 3,
    map: [m.material.map.image.width, m.material.map.image.height],
  }));
  await fetch("/output.glb", { method: "POST", body: buffer });
  return {
    sourceGripY: 44,
    sourceScale: scale,
    lengthMeters: 1.12,
    surfaces: report,
  };
}
