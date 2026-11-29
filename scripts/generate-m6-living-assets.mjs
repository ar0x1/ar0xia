/** Original AR0XIA prototype wildlife and civilian clips. No third-party content. */
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
if (!globalThis.FileReader)
  globalThis.FileReader = class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend?.();
    }
    async readAsDataURL(blob) {
      this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
      this.onloadend?.();
    }
  };
function angleTrack(name, axis, times, values) {
  const flat = [];
  const axisV = new THREE.Vector3(
    axis === 'x' ? 1 : 0,
    axis === 'y' ? 1 : 0,
    axis === 'z' ? 1 : 0,
  );
  for (const value of values)
    new THREE.Quaternion()
      .setFromAxisAngle(axisV, value)
      .toArray(flat, flat.length);
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, flat);
}
const exporter = new GLTFExporter();
async function save(name, scene, animations) {
  const data = await exporter.parseAsync(scene, {
    binary: true,
    animations,
    onlyVisible: false,
  });
  writeFileSync(`public/assets/models/${name}.glb`, Buffer.from(data));
  console.log(
    name,
    data.byteLength,
    animations.map((a) => a.name),
  );
}
const b = readFileSync('public/assets/models/ar0xia-wayfarer-prototype.glb');
const npc = await new GLTFLoader().parseAsync(
  b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
  '',
);
const names = [];
npc.scene.traverse((o) => {
  if (o.isBone) names.push(o.name);
});
console.log('civilian bones', names);
const bone = (part) =>
  names.find((n) => n.toLowerCase() === part.toLowerCase()) ?? names[0];
const rot = (name, values) => angleTrack(bone(name), 'z', [0, 1, 2], values);
const extras = [
  new THREE.AnimationClip('Talking', 2, [
    rot('UpperArmR', [-0.3, -0.7, -0.3]),
    rot('Head', [-0.08, 0.08, -0.08]),
  ]),
  new THREE.AnimationClip('Working', 2, [
    rot('UpperArmR', [-0.7, -1.3, -0.7]),
    rot('UpperArmL', [0.7, 1.3, 0.7]),
  ]),
  new THREE.AnimationClip('Looking', 2, [
    angleTrack(bone('Head'), 'y', [0, 1, 2], [-0.5, 0.5, -0.5]),
  ]),
  new THREE.AnimationClip('Sitting', 2, [
    angleTrack(bone('UpperLegL'), 'x', [0, 2], [-1.3, -1.3]),
    angleTrack(bone('UpperLegR'), 'x', [0, 2], [-1.3, -1.3]),
  ]),
];
await save('windchime-civilian', npc.scene, [
  ...npc.animations.filter((a) => ['Idle', 'Walk', 'Run'].includes(a.name)),
  ...extras,
]);

function animal(kind) {
  const bird = kind === 'skyfinch';
  const scene = new THREE.Scene(),
    root = new THREE.Bone();
  root.name = 'Root';
  const bones = [root];
  const parts = [];
  function joint(name, x, y, z) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    root.add(b);
    bones.push(b);
    return bones.length - 1;
  }
  function ellipsoid(x, y, z, sx, sy, sz, color, index = 0) {
    const g = new THREE.SphereGeometry(1, bird ? 10 : 12, 8).toNonIndexed();
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    const count = g.attributes.position.count;
    const c = new THREE.Color(color);
    const cols = new Float32Array(count * 3);
    const ids = new Uint16Array(count * 4);
    const weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      c.toArray(cols, i * 3);
      ids[i * 4] = index;
      weights[i * 4] = 1;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    parts.push(g);
  }
  const tracks = [];
  if (!bird) {
    ellipsoid(0, 0.9, 0, 0.35, 0.4, 0.67, 0xb7c7ba);
    const head = joint('Head', 0, 1.3, 0.55);
    ellipsoid(0, 1.35, 0.6, 0.2, 0.33, 0.23, 0xe5e4cd, head);
    ellipsoid(0, 1.27, 0.82, 0.12, 0.11, 0.2, 0x596764, head);
    for (const x of [-0.13, 0.13]) {
      ellipsoid(x, 1.52, 0.55, 0.11, 0.19, 0.05, 0x72d6b9, head);
      ellipsoid(x * 1.3, 1.43, 0.74, 0.025, 0.034, 0.025, 0x162b37, head);
    }
    for (const x of [-0.21, 0.21])
      for (const z of [-0.4, 0.4]) {
        const i = joint(`Leg${bones.length}`, x, 0.82, z);
        ellipsoid(x, 0.43, z, 0.065, 0.42, 0.07, 0x647f7b, i);
        tracks.push(
          angleTrack(
            bones[i].name,
            'x',
            [0, 0.25, 0.5, 0.75, 1],
            [0, 0.55 * Math.sign(x * z), 0, -0.55 * Math.sign(x * z), 0],
          ),
        );
      }
    ellipsoid(0, 1, -0.65, 0.1, 0.13, 0.22, 0xe4e7d6);
  } else {
    ellipsoid(0, 0.18, 0, 0.13, 0.15, 0.26, 0x41aab9);
    ellipsoid(0, 0.3, 0.18, 0.11, 0.12, 0.13, 0xe9d298);
    ellipsoid(0, 0.28, 0.33, 0.04, 0.04, 0.09, 0xeeb45a);
    for (const x of [-1, 1]) {
      const i = joint(x < 0 ? 'WingL' : 'WingR', x * 0.1, 0.2, 0);
      ellipsoid(x * 0.3, 0.19, -0.05, 0.28, 0.035, 0.17, 0x304e91, i);
      ellipsoid(x * 0.08, 0.33, 0.23, 0.018, 0.023, 0.018, 0x162b37);
      tracks.push(
        angleTrack(
          bones[i].name,
          'z',
          [0, 0.15, 0.3, 0.45, 0.6],
          [0, 0.9 * x, 0, -0.9 * x, 0],
        ),
      );
    }
    ellipsoid(0, 0.2, -0.31, 0.07, 0.035, 0.2, 0x304e91);
  }
  const geo = mergeGeometries(parts);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
  });
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = bird ? 'CrestedSkyfinch' : 'AureliaMoonhart';
  mesh.add(root);
  mesh.bind(new THREE.Skeleton(bones));
  scene.add(mesh);
  const dur = bird ? 0.6 : 1;
  const animations = [
    new THREE.AnimationClip('Move', dur, tracks),
    new THREE.AnimationClip('Idle', 2, [
      new THREE.VectorKeyframeTrack(
        'Root.scale',
        [0, 1, 2],
        [1, 1, 1, 1, 1.025, 1, 1, 1, 1],
      ),
    ]),
  ];
  if (!bird)
    animations.push(
      new THREE.AnimationClip('Feed', 2, [
        angleTrack('Head', 'x', [0, 1, 2], [0, 0.85, 0]),
      ]),
    );
  return save(
    bird ? 'crested-skyfinch' : 'aurelia-moonhart',
    scene,
    animations,
  );
}
await animal('moonhart');
await animal('skyfinch');
