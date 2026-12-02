/** Offline GLB normalization, texture preservation and world-space retarget bake.
 * Invoked by ../import-kawaii.cjs; no retarget/conversion cost in the game.
 */
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

export async function convertKawaii() {
  const sourceModel = (
    await new GLTFLoader().loadAsync(
      "/assets/source/kawaii/anime-girl-kawaii.glb",
    )
  ).scene;
  // Keep the weighted character only; source also contains three presentation planes.
  const rename = {
    spine: "J_Bip_C_Hips",
    "spine.001": "J_Bip_C_Spine",
    "spine.002": "J_Bip_C_Chest",
    "spine.003": "J_Bip_C_UpperChest",
    Neck: "J_Bip_C_Neck",
    Head: "J_Bip_C_Head",
  };
  for (const side of ["L", "R"]) {
    for (const [src, dst] of Object.entries({
      thigh: "UpperLeg",
      shin: "LowerLeg",
      foot: "Foot",
      toe: "ToeBase",
      shoulder: "Shoulder",
      upper_arm: "UpperArm",
      forearm: "LowerArm",
      hand: "Hand",
    }))
      rename[`${src}.${side}`] = `J_Bip_${side}_${dst}`;
    for (const [src, dst] of Object.entries({
      f_index: "Index",
      f_middle: "Middle",
      f_ring: "Ring",
      f_pinky: "Little",
      thumb: "Thumb",
    }))
      for (let i = 1; i <= 3; i++)
        rename[`${src}.0${i}.${side}`] = `J_Bip_${side}_${dst}${i}`;
  }
  sourceModel.traverse((n) => {
    if (n.isBone) n.name = rename[n.userData.name || n.name] || n.name;
  });
  sourceModel.updateMatrixWorld(true);
  const meshes = [];
  sourceModel.traverse((n) => {
    if (n.isSkinnedMesh) meshes.push(n);
  });
  // Rebuild one normalized hierarchy from actual inverse binds. Geometry and
  // bones undergo the same transform; never bake a posed skeleton into the bind.
  const firstByName = new Map(),
    restByName = new Map();
  sourceModel.traverse((n) => {
    if (n.isBone && !firstByName.has(n.name)) firstByName.set(n.name, n);
  });
  for (const mesh of meshes)
    mesh.skeleton.bones.forEach((b, i) => {
      if (!restByName.has(b.name))
        restByName.set(b.name, mesh.skeleton.boneInverses[i].clone().invert());
    });
  // Preserve the existing playable visual height; physics/controller unchanged.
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
  rig.name = "Kawaii";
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
  // Normalize the new rig's palm frame: its original palm lies in YZ, not XY.
  // Reorient joint FRAMES only, preserving every world-space bind position.
  // Rebuilt inverse binds below preserve the authored mesh. This makes local
  // -X flexion curl toward the palm rather than sideways through the fingers.
  const wristRest = worldRest.get("J_Bip_R_Hand");
  const wristQ = new T.Quaternion().setFromRotationMatrix(wristRest);
  const dorsal = new T.Vector3(1, 0, 0).applyQuaternion(wristQ).normalize();
  const fingerFrame = (name, direction) => {
    const y = direction.normalize(),
      x = new T.Vector3().crossVectors(y, dorsal).normalize(),
      z = new T.Vector3().crossVectors(x, y).normalize(),
      m = worldRest.get(name),
      p = new T.Vector3().setFromMatrixPosition(m);
    m.makeBasis(x, y, z).setPosition(p);
  };
  fingerFrame("J_Bip_R_Hand", new T.Vector3(0, 1, 0).applyQuaternion(wristQ));
  for (const finger of ["Index", "Middle", "Ring", "Little", "Thumb"])
    for (let i = 1; i <= 3; i++) {
      const name = `J_Bip_R_${finger}${i}`,
        m = worldRest.get(name),
        next = worldRest.get(`J_Bip_R_${finger}${i + 1}`);
      const direction = next
        ? new T.Vector3()
            .setFromMatrixPosition(next)
            .sub(new T.Vector3().setFromMatrixPosition(m))
        : new T.Vector3(0, 1, 0).transformDirection(m);
      fingerFrame(name, direction);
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
      const m = original.clone();
      // Preserve the supplied unlit painted art, alpha and double-sided surfaces.
      if (m.map) {
        m.map.colorSpace = T.SRGBColorSpace;
        m.map.name = original.name + "_BaseColor";
      }
      materials.set(original.name, m);
    }
    const geo = mesh.geometry.clone();
    const transform = norm.clone().multiply(mesh.bindMatrix);
    geo.applyMatrix4(transform);
    // BufferGeometry.applyMatrix4 does not transform morph deltas.
    for (const a of geo.morphAttributes.position || []) {
      if (geo.morphTargetsRelative)
        a.applyMatrix3(new T.Matrix3().setFromMatrix4(transform));
      else a.applyMatrix4(transform);
    }
    for (const a of geo.morphAttributes.normal || []) {
      if (geo.morphTargetsRelative)
        a.applyMatrix3(
          new T.Matrix3().setFromMatrix4(
            new T.Matrix4().extractRotation(transform),
          ),
        );
      else a.applyNormalMatrix(new T.Matrix3().getNormalMatrix(transform));
    }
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
    out.morphTargetDictionary = { ...mesh.morphTargetDictionary };
    out.morphTargetInfluences = mesh.morphTargetInfluences?.slice();
    rig.add(out);
    out.bind(skeleton, new T.Matrix4());
    out.normalizeSkinWeights();
    out.frustumCulled = false;
  }
  rig.updateMatrixWorld(true);
  // Stable normalized right-hand socket (fit after inspecting the actual palm).
  const hand = bones.get("J_Bip_R_Hand");
  const socket = new T.Bone();
  socket.name = "HandR";
  hand.add(socket);
  socket.position.set(-0.008, 0.085, -0.02);
  // Retain the runtime weapon socket contract; the fit is baked offline.
  socket.rotation.set(-0.18, 0, 0);
  rig.updateMatrixWorld(true);
  skeleton.bones.push(socket);
  skeleton.calculateInverses();

  console.log("Rig repaired", bones.size);
  const source = await new GLTFLoader().loadAsync(
    "/.cache/kawaii-import/quaternius.glb",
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
    if (
      b.isBone &&
      map[b.name] &&
      !/(Index|Middle|Ring|Little|Thumb)/.test(b.name)
    )
      mapped.push(b);
  }); // parent-first
  const restLocal = new Map(
    boneList.map((b) => [
      b.name,
      { p: b.position.clone(), q: b.quaternion.clone() },
    ]),
  );
  // The supplied rig is A-posed, while the animation library reference is T-posed.
  // Build a target T reference by swinging segment directions, preserving each
  // bone's authored twist and the original inverse binds used for skinning.
  const referenceChildren = {
    J_Bip_C_Hips: "J_Bip_C_Spine",
    J_Bip_C_Spine: "J_Bip_C_Chest",
    J_Bip_C_Chest: "J_Bip_C_UpperChest",
    J_Bip_C_Neck: "J_Bip_C_Head",
  };
  for (const side of ["L", "R"])
    for (const [part, child] of Object.entries({
      UpperArm: "LowerArm",
      LowerArm: "Hand",
      UpperLeg: "LowerLeg",
      LowerLeg: "Foot",
      Foot: "ToeBase",
    }))
      referenceChildren[`J_Bip_${side}_${part}`] = `J_Bip_${side}_${child}`;
  for (const b of mapped) {
    const child = bones.get(referenceChildren[b.name]);
    if (!child) continue;
    rig.updateMatrixWorld(true);
    const from = child
      .getWorldPosition(new T.Vector3())
      .sub(b.getWorldPosition(new T.Vector3()))
      .normalize();
    const srcA = sourceRest.get(map[b.name]).p,
      srcB = sourceRest.get(map[child.name]).p;
    const to = srcB.clone().sub(srcA).normalize();
    const swing = new T.Quaternion().setFromUnitVectors(from, to);
    const world = swing.multiply(b.getWorldQuaternion(new T.Quaternion()));
    b.quaternion.copy(
      b.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(world),
    );
    b.updateMatrixWorld(true);
  }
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
    (n) => n.isMesh && n.name.includes("Low-heeled"),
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
    if (
      [
        "Idle",
        "Walk",
        "Run",
        "Sprint",
        "Airborne",
        "Swim",
        "CrouchIdle",
        "CrouchWalk",
      ].includes(name)
    ) {
      for (const values of quats.values())
        values.splice(values.length - 4, 4, ...values.slice(0, 4));
      positions.splice(positions.length - 3, 3, ...positions.slice(0, 3));
    }
    // A full left/right gait cycle covers approximately two heel-to-heel
    // excursions. Use this measured target-rig stride for playback scaling.
    if (["Walk", "Run", "Sprint", "CrouchWalk"].includes(name))
      locomotionReferenceMps[
        name === "CrouchWalk" ? "crouch-walk" : name.toLowerCase()
      ] = (2 * (maxFootZ - minFootZ)) / duration;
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
  // Consolidate only compatible surfaces; retain all authored facial morphs.
  const outputMeshes = rig.children.filter((n) => n.isSkinnedMesh);
  const batches = new Map();
  for (const mesh of outputMeshes) {
    const key =
      mesh.material.name + JSON.stringify(mesh.morphTargetDictionary || {});
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(mesh);
  }
  let meshCount = 0;
  for (const originals of batches.values()) {
    const geo = mergeVertices(
      mergeGeometries(originals.map((n) => n.geometry)),
      1e-5,
    );
    const mesh = new T.SkinnedMesh(geo, originals[0].material);
    mesh.name = "Kawaii_" + originals[0].name;
    mesh.morphTargetDictionary = { ...originals[0].morphTargetDictionary };
    mesh.morphTargetInfluences = originals[0].morphTargetInfluences?.slice();
    for (const original of originals) rig.remove(original);
    rig.add(mesh);
    mesh.bind(skeleton, new T.Matrix4());
    mesh.frustumCulled = false;
    meshCount++;
  }
  rig.userData = {
    source:
      "ar0x1/ar0x-assets Anime+Girl+Kawaii.glb (embedded Body/Hair/Clothes textures)",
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
      meshes: meshCount,
      materials: [...materials.keys()],
      animations: stats,
    },
  };
}
