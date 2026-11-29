/** Offline browser-side FBX repair, texture embedding and world-space retarget bake.
 * Invoked by ../import-sasha.cjs; no FBX loader/conversion cost in the game.
 */
import * as T from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

export async function convertSasha() {
  console.log("Starting conversion");
  const base = "/assets/source/sasha/";
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) =>
    /\.(png|jpg)$/i.test(url) ? base + url.split(/[\\/]/).pop() : url,
  );
  const ready = new Promise((resolve, reject) => {
    manager.onLoad = resolve;
    manager.onError = (url) => reject(Error("Missing source image: " + url));
  });
  const fbx = await new FBXLoader(manager).loadAsync(base + "Sasha.fbx");
  await ready;
  fbx.updateMatrixWorld(true);
  const meshes = [];
  fbx.traverse((n) => {
    if (n.isSkinnedMesh) meshes.push(n);
  });
  // FBX repeats every bone as a zero-transform chain once per mesh. Rebuild one
  // canonical hierarchy from inverse bind matrices, never from its posed nodes.
  const firstByName = new Map(),
    restByName = new Map();
  fbx.traverse((n) => {
    if (n.isBone && !firstByName.has(n.name)) firstByName.set(n.name, n);
  });
  for (const mesh of meshes)
    mesh.skeleton.bones.forEach((b, i) => {
      if (!restByName.has(b.name))
        restByName.set(b.name, mesh.skeleton.boneInverses[i].clone().invert());
    });
  // FBX bind geometry is centimetres; normalize to the existing 1.72m visual.
  const bounds = new T.Box3();
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox();
    bounds.union(
      mesh.geometry.boundingBox.clone().applyMatrix4(mesh.bindMatrix),
    );
  }
  const scale = 1.72 / (bounds.max.y - bounds.min.y);
  const norm = new T.Matrix4().makeScale(scale, scale, scale);
  norm.setPosition(
    -((bounds.max.x + bounds.min.x) / 2) * scale,
    -bounds.min.y * scale,
    0,
  );
  const rig = new T.Group();
  rig.name = "Sasha";
  const bones = new Map(),
    worldRest = new Map();
  for (const [name, matrix] of restByName) {
    const p = new T.Vector3(),
      q = new T.Quaternion(),
      s = new T.Vector3();
    norm.clone().multiply(matrix).decompose(p, q, s);
    const b = new T.Bone();
    b.name = name;
    bones.set(name, b);
    worldRest.set(
      name,
      new T.Matrix4().compose(p, q.normalize(), new T.Vector3(1, 1, 1)),
    );
  }
  for (const [name, b] of bones) {
    let parent = firstByName.get(name).parent;
    while (parent && (!bones.has(parent.name) || parent.name === name))
      parent = parent.parent;
    const pb = parent && bones.get(parent.name);
    (pb || rig).add(b);
    const local = worldRest.get(name).clone();
    if (pb) local.premultiply(worldRest.get(pb.name).clone().invert());
    local.decompose(b.position, b.quaternion, b.scale);
    b.scale.set(1, 1, 1);
  }
  rig.updateMatrixWorld(true);
  const boneList = [...bones.values()],
    skeleton = new T.Skeleton(boneList);
  const materials = new Map();
  for (const mesh of meshes) {
    const original = mesh.material;
    if (!materials.has(original.name)) {
      const outline = original.name === "Outline";
      const m = new T.MeshStandardMaterial({
        name: original.name,
        color: outline ? 0x080510 : 0xffffff,
        map: original.map || null,
        roughness: 0.85,
        metalness: 0,
        // Small texture-colored fill preserves painted facial details in hair shade.
        emissiveMap: original.map || null,
        emissive: original.map ? 0xffffff : 0x000000,
        emissiveIntensity: 0.12,
        alphaTest: original.map ? 0.45 : 0,
        side: T.FrontSide,
      });
      if (m.map) {
        m.map.colorSpace = T.SRGBColorSpace;
        m.map.name = original.name + "_BaseColor";
      }
      materials.set(original.name, m);
    }
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(norm.clone().multiply(mesh.bindMatrix));
    const indices = geo.attributes.skinIndex;
    for (let i = 0; i < indices.count; i++)
      for (let c = 0; c < 4; c++) {
        indices.setComponent(
          i,
          c,
          boneList.indexOf(
            bones.get(mesh.skeleton.bones[indices.getComponent(i, c)].name),
          ),
        );
      }
    const out = new T.SkinnedMesh(geo, materials.get(original.name));
    out.name = mesh.name;
    rig.add(out);
    out.bind(skeleton, new T.Matrix4());
    out.normalizeSkinWeights();
    out.frustumCulled = false;
  }
  rig.updateMatrixWorld(true);
  // Stable normalized hand socket: inherits wrist motion, not source FBX units.
  const hand = bones.get("J_Bip_R_Hand");
  const socket = new T.Bone();
  socket.name = "HandR";
  hand.add(socket);
  // Palm center is about +0.07m along wrist-local +Y; compensate the existing
  // weapon archetype's art/socket offset without changing its combat definition.
  socket.position.set(0, 0.105, -0.03);
  // Source wrist-local +Z points toward the thumb side of the curled fingers.
  // Cancel the prototype socket's 0.18rad art tilt here, not in shared weapon data.
  socket.rotation.set(-0.18, 0, 0);
  rig.updateMatrixWorld(true);
  skeleton.bones.push(socket);
  skeleton.calculateInverses();

  console.log("Rig repaired", bones.size);
  const source = await new GLTFLoader().loadAsync(
    "/.cache/sasha-import/quaternius.glb",
  );
  const sourceBones = new Map();
  source.scene.traverse((n) => {
    if (n.isBone) sourceBones.set(n.userData.name || n.name, n);
  });
  const mixer = new T.AnimationMixer(source.scene);
  const reference = mixer.clipAction(
    source.animations.find((c) => c.name === "A_TPose"),
  );
  reference.play();
  mixer.setTime(0);
  source.scene.updateMatrixWorld(true);
  const sourceRest = new Map(
    [...sourceBones].map(([n, b]) => [
      n,
      {
        q: b.getWorldQuaternion(new T.Quaternion()),
        p: b.getWorldPosition(new T.Vector3()),
      },
    ]),
  );
  mixer.stopAllAction();
  const map = {
    J_Bip_C_Hips: "DEF-hips",
    J_Bip_C_Spine: "DEF-spine.001",
    J_Bip_C_Chest: "DEF-spine.002",
    J_Bip_C_UpperChest: "DEF-spine.003",
    J_Bip_C_Neck: "DEF-neck",
    J_Bip_C_Head: "DEF-head",
  };
  for (const side of ["L", "R"]) {
    for (const [target, src] of Object.entries({
      UpperLeg: "thigh",
      LowerLeg: "shin",
      Foot: "foot",
      ToeBase: "toe",
      Shoulder: "shoulder",
      UpperArm: "upper_arm",
      LowerArm: "forearm",
      Hand: "hand",
    }))
      map[`J_Bip_${side}_${target}`] = `DEF-${src}.${side}`;
    for (const [target, src] of Object.entries({
      Index: "f_index",
      Middle: "f_middle",
      Ring: "f_ring",
      Little: "f_pinky",
      Thumb: "thumb",
    }))
      for (let i = 1; i <= 3; i++)
        map[`J_Bip_${side}_${target}${i}`] = `DEF-${src}.0${i}.${side}`;
  }
  const mapped = [];
  rig.traverse((b) => {
    if (b.isBone && map[b.name]) mapped.push(b);
  }); // parent-first
  const restLocal = new Map(
    boneList.map((b) => [
      b.name,
      { p: b.position.clone(), q: b.quaternion.clone() },
    ]),
  );
  const targetRestQ = new Map(
    boneList.map((b) => [b.name, b.getWorldQuaternion(new T.Quaternion())]),
  );
  const hips = bones.get("J_Bip_C_Hips");
  const hipScale =
    hips.getWorldPosition(new T.Vector3()).y / sourceRest.get("DEF-hips").p.y;
  const specifications = [
    ["Idle", "Sword_Idle"],
    ["CrouchIdle", "Crouch_Idle_Loop"],
    ["CrouchWalk", "Crouch_Fwd_Loop"],
    ["Walk", "Walk_Loop"],
    ["Run", "Jog_Fwd_Loop"],
    ["Sprint", "Sprint_Loop"],
    ["JumpStart", "Jump_Start", 0.22],
    ["Airborne", "Jump_Loop"],
    ["Land", "Jump_Land", 0.18],
    ["Dodge", "Roll", 0.5],
    ["Attack1", "Sword_Attack", 0.44 * 1.08],
    ["Attack2", "Sword_Attack", 0.46 * 1.08],
    ["Attack3", "Sword_Attack", 0.62 * 1.04],
    ["HeavyAttack", "Sword_Attack", 0.78],
    ["HitReact", "Hit_Chest", 0.38],
    ["Defeat", "Death01"],
    ["Interact", "Interact"],
    ["Skill", "Spell_Simple_Shoot"],
    ["Swim", "Swim_Fwd_Loop"],
  ];
  const clips = [],
    stats = [];
  const locomotionReferenceMps = {};
  const shoes = rig.children.filter(
    (n) => n.isMesh && /^Shoe(Left|Right)$/.test(n.name),
  );
  for (const [name, srcName, durationOverride] of specifications) {
    for (const b of boneList) {
      b.position.copy(restLocal.get(b.name).p);
      b.quaternion.copy(restLocal.get(b.name).q);
    }
    mixer.stopAllAction();
    const clip = source.animations.find((c) => c.name === srcName);
    const action = mixer.clipAction(clip);
    action.reset().setLoop(T.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const duration = durationOverride || clip.duration,
      frames = Math.ceil(duration * 60);
    let minFootZ = Infinity,
      maxFootZ = -Infinity;
    const times = [],
      quats = new Map(mapped.map((b) => [b.name, []])),
      positions = [];
    for (let frame = 0; frame <= frames; frame++) {
      const t = (frame / frames) * duration;
      times.push(t);
      mixer.setTime((t / duration) * clip.duration);
      source.scene.updateMatrixWorld(true);
      for (const b of mapped) {
        const srcName = map[b.name],
          src = sourceBones.get(srcName);
        const world = src
          .getWorldQuaternion(new T.Quaternion())
          .multiply(sourceRest.get(srcName).q.clone().invert())
          .multiply(targetRestQ.get(b.name));
        const parent = b.parent.getWorldQuaternion(new T.Quaternion());
        b.quaternion.copy(parent.invert().multiply(world)).normalize();
        b.updateMatrixWorld(true);
      }
      // In-place translation only: physics/controller owns all horizontal motion.
      const hipY = sourceBones
        .get("DEF-hips")
        .getWorldPosition(new T.Vector3()).y;
      hips.position.copy(restLocal.get(hips.name).p);
      hips.position.y += (hipY - sourceRest.get("DEF-hips").p.y) * hipScale;
      rig.updateMatrixWorld(true);
      skeleton.update();
      const airborne = ["JumpStart", "Airborne", "Swim"].includes(name);
      if (!airborne) {
        let footY = Infinity;
        const v = new T.Vector3();
        const contactMeshes = ["Dodge", "Defeat"].includes(name)
          ? rig.children.filter(
              (n) => n.isSkinnedMesh && n.material.name !== "Outline",
            )
          : shoes;
        for (const part of contactMeshes)
          for (let i = 0; i < part.geometry.attributes.position.count; i++) {
            part.getVertexPosition(i, v);
            footY = Math.min(footY, v.y);
          }
        hips.position.y -= footY;
        rig.updateMatrixWorld(true);
      }
      const footZ = bones
        .get("J_Bip_L_Foot")
        .getWorldPosition(new T.Vector3()).z;
      minFootZ = Math.min(minFootZ, footZ);
      maxFootZ = Math.max(maxFootZ, footZ);
      positions.push(...hips.position.toArray());
      for (const b of mapped) {
        const values = quats.get(b.name),
          q = b.quaternion.clone();
        if (
          values.length &&
          q.dot(new T.Quaternion().fromArray(values, values.length - 4)) < 0
        )
          q.set(-q.x, -q.y, -q.z, -q.w);
        values.push(...q.toArray());
      }
    }
    // Exact seam for continuously looped gaits and idles.
    if (["Idle", "Walk", "Run", "Sprint", "Airborne", "Swim", "CrouchIdle", "CrouchWalk"].includes(name)) {
      for (const values of quats.values())
        values.splice(values.length - 4, 4, ...values.slice(0, 4));
      positions.splice(positions.length - 3, 3, ...positions.slice(0, 3));
    }
    // A full left/right gait cycle covers approximately two heel-to-heel
    // excursions. Use this measured target-rig stride for playback scaling.
    if (["Walk", "Run", "Sprint"].includes(name))
      locomotionReferenceMps[name.toLowerCase()] =
        (2 * (maxFootZ - minFootZ)) / duration;
    console.log("Baked", name);
    const tracks = mapped.map(
      (b) =>
        new T.QuaternionKeyframeTrack(
          b.name + ".quaternion",
          times,
          quats.get(b.name),
        ),
    );
    tracks.push(
      new T.VectorKeyframeTrack(hips.name + ".position", times, positions),
    );
    const result = new T.AnimationClip(name, duration, tracks);
    result.optimize();
    clips.push(result);
    stats.push({ name, source: srcName, duration, tracks: tracks.length });
  }
  for (const b of boneList) {
    b.position.copy(restLocal.get(b.name).p);
    b.quaternion.copy(restLocal.get(b.name).q);
  }
  rig.updateMatrixWorld(true);
  // Consolidate skinned surfaces by source material (14 -> 4 draw submissions).
  const outputMeshes = rig.children.filter((n) => n.isSkinnedMesh);
  for (const [name, material] of materials) {
    const originals = outputMeshes.filter((n) => n.material === material);
    const geo = mergeVertices(
      mergeGeometries(originals.map((n) => n.geometry)),
      1e-5,
    );
    const mesh = new T.SkinnedMesh(geo, material);
    mesh.name = "Sasha_" + name;
    for (const original of originals) rig.remove(original);
    rig.add(mesh);
    mesh.bind(skeleton, new T.Matrix4());
    mesh.frustumCulled = false;
  }
  rig.userData = {
    source: "ar0x1/ar0x-assets Sasha.fbx + user-provided PNGs",
    animations: "Quaternius Universal Animation Library Standard (CC0)",
    heightMeters: 1.72,
    locomotionReferenceMps,
  };
  console.log("Exporting GLB");
  const output = await new GLTFExporter().parseAsync(rig, {
    binary: true,
    animations: clips,
    onlyVisible: true,
    maxTextureSize: 2048,
  });
  console.log("Export complete", output.byteLength);
  await fetch("/output.glb", { method: "POST", body: output });
  return {
    report: {
      height: 1.72,
      locomotionReferenceMps,
      scale,
      bones: boneList.length + 1,
      sourceMeshes: meshes.length,
      meshes: materials.size,
      materials: [...materials.keys()],
      animations: stats,
    },
  };
}
