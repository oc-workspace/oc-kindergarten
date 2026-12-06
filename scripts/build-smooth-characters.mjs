// 用法：node scripts/build-smooth-characters.mjs（读 public/models/characters/*.glb，写到 public/models/characters/smooth/）
// 按 2D 概念图（assets/design/concepts/kindergarten-ai-agent-trio/kindergarten-ai-agent-trio-concept-v2-wheelbase.png）
// 生成「细腻平滑」版 3D 宝宝：圆润胖嘟嘟的几何体，节点名字 / 层级 / 材质名沿用体素模型，动画和换色代码不用改。
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((r) => { this.result = r; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }); }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((r) => {
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(r).toString('base64')}`;
      this.onload?.({ target: this }); this.onloadend?.({ target: this });
    });
  }
};

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const inDir = args.in ?? 'public/models/characters';
const outDir = args.out ?? 'public/models/characters/smooth';
const names = (args.names ?? 'boy,girl,genderless').split(',');
const AXIS = { x: 0, y: 1, z: 2 };

// 平面投影 UV（布料 / 外壳的凹凸贴图要用 UV）：按法线主方向选投影面
function finish(geometry) {
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  const merged = mergeVertices(geometry, 1e-6);
  merged.computeVertexNormals();
  const p = merged.attributes.position, n = merged.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  const k = 1 / 0.08;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * k; uv[i * 2 + 1] = v * k;
  }
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return merged;
}

// 超椭球：axis 方向的指数 s 决定上下 / 两端有多平，横截面指数 r 决定截面有多方（2 = 正圆）
function shape(h, { axis = 'y', r = 2.4, s = 2.5, seg = 20, clipBelow = null } = {}) {
  const g = new THREE.SphereGeometry(1, Math.round(seg * 1.5), seg);
  const p = g.attributes.position;
  const ai = AXIS[axis];
  const [a, b] = [0, 1, 2].filter((i) => i !== ai);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const u = v.toArray();
    const f = Math.pow(Math.pow(Math.abs(u[a]), r) + Math.pow(Math.abs(u[b]), r), s / r) + Math.pow(Math.abs(u[ai]), s);
    const t = Math.pow(f, -1 / s);
    const out = u.map((c, k) => c * t * h[k]);
    if (clipBelow !== null) out[1] = Math.max(out[1], clipBelow);
    p.setXYZ(i, out[0], out[1], out[2]);
  }
  return finish(g);
}

// 轮胎：圆角矩形截面绕 X 轴旋转
function tire(ro, ri, halfW, corner) {
  const pts = [];
  const arc = (cx, cy, a0, a1) => { for (let i = 0; i <= 6; i++) { const a = a0 + ((a1 - a0) * i) / 6; pts.push(new THREE.Vector2(cx + corner * Math.cos(a), cy + corner * Math.sin(a))); } };
  arc(ri + corner, -halfW + corner, Math.PI, Math.PI * 1.5);
  arc(ro - corner, -halfW + corner, -Math.PI / 2, 0);
  arc(ro - corner, halfW - corner, 0, Math.PI / 2);
  arc(ri + corner, halfW - corner, Math.PI / 2, Math.PI);
  pts.push(pts[0].clone());
  const g = new THREE.LatheGeometry(pts, 32);
  g.rotateZ(-Math.PI / 2);
  return finish(g);
}

function lathe(points, segments = 40) {
  // 从下往上给点，法线朝外
  return finish(new THREE.LatheGeometry(points.slice().reverse().map(([x, y]) => new THREE.Vector2(x, y)), segments));
}

function torus(R, tube) {
  const g = new THREE.TorusGeometry(R, tube, 10, 32);
  g.rotateX(Math.PI / 2);
  return finish(g);
}

function capsule(radius, length) {
  return finish(new THREE.CapsuleGeometry(radius, length, 8, 16));
}

async function build(name) {
  const buf = fs.readFileSync(path.join(inDir, `${name}.glb`));
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
  const scene = gltf.scene;
  const materials = new Map();
  const doomed = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    materials.set(o.material.name, o.material);
    if (o.name !== 'FaceScreen') doomed.push(o);
  });
  for (const m of doomed) { m.parent.remove(m); m.geometry.dispose(); }
  const mat = (n, color = 0x1c3148) => {
    if (!materials.has(n)) materials.set(n, new THREE.MeshStandardMaterial({ name: n, color, roughness: 0.6, metalness: 0.04 }));
    return materials.get(n);
  };
  const node = (n) => { const o = scene.getObjectByName(n); if (!o) throw new Error(`${name}: missing ${n}`); return o; };
  let count = 0;
  const add = (groupName, matName, geometry, at = [0, 0, 0], rot = null) => {
    const mesh = new THREE.Mesh(geometry, mat(matName));
    mesh.name = `${groupName}_${matName.replace(/^Mat_/, '')}_${count++}`;
    mesh.position.set(...at);
    if (rot) mesh.rotation.set(...rot);
    node(groupName).add(mesh);
    return mesh;
  };

  // ---------- 头：圆滚滚的白色大头 + 深色屏幕 + 两侧圆耳机 ----------
  add('HeadVoxels', 'Mat_Shell', shape([0.164, 0.142, 0.118], { r: 2.2, s: 2.3, seg: 36 }), [0, 0.012, -0.008]);
  add('HeadVoxels', 'Mat_Shell', shape([0.034, 0.02, 0.02], { r: 2.6, s: 2.6 }), [0, 0.062, 0.1]);
  // 屏幕四周的白色面板：让屏幕像嵌在圆脸里（概念图的样子），侧面看不到黑色的盒子
  add('HeadVoxels', 'Mat_Shell', shape([0.13, 0.092, 0.05], { axis: 'z', r: 3.4, s: 3.2, seg: 32 }), [0, -0.024, 0.066]);
  add('HeadVoxels', 'Mat_ScreenFrame', shape([0.108, 0.068, 0.018], { axis: 'z', r: 4.5, s: 5, seg: 28 }), [0, -0.026, 0.101]);
  for (const sx of [1, -1]) {
    add('HeadVoxels', 'Mat_ShellAccent', shape([0.026, 0.054, 0.05], { axis: 'x', r: 2, s: 3.2 }), [sx * 0.156, -0.002, -0.006]);
    add('HeadVoxels', 'Mat_Shell', shape([0.012, 0.04, 0.037], { axis: 'x', r: 2, s: 2.6 }), [sx * 0.18, -0.002, -0.006]);
  }

  // ---------- 身体 ----------
  add('TorsoVoxels', 'Mat_Shirt', shape([0.09, 0.05, 0.085], { r: 2.3, s: 2.5 }), [0, 0.085, 0]);
  if (name === 'boy') {
    add('TorsoVoxels', 'Mat_OutfitPrimary', shape([0.104, 0.064, 0.096], { r: 2.3, s: 2.5 }), [0, 0.018, 0]);
    add('TorsoVoxels', 'Mat_OutfitPrimary', shape([0.062, 0.042, 0.02], { r: 3, s: 3 }), [0, 0.074, 0.072]);
    for (const sx of [1, -1]) add('TorsoVoxels', 'Mat_OutfitAccent', shape([0.011, 0.011, 0.007], { r: 2, s: 2 }), [sx * 0.04, 0.098, 0.092]);
    add('TorsoVoxels', 'Mat_OutfitAccent', shape([0.04, 0.024, 0.008], { r: 3, s: 3 }), [0, 0.004, 0.09]);
    add('TorsoVoxels', 'Mat_Shirt', torus(0.056, 0.014), [0, 0.128, 0]);
  } else if (name === 'girl') {
    add('TorsoVoxels', 'Mat_OutfitPrimary', shape([0.088, 0.046, 0.084], { r: 2.3, s: 2.5 }), [0, 0.06, 0]);
    add('TorsoVoxels', 'Mat_OutfitPrimary', lathe([[0, 0.07], [0.082, 0.07], [0.1, 0.04], [0.125, 0.0], [0.146, -0.03], [0.152, -0.042], [0.146, -0.05], [0.12, -0.052], [0, -0.05]]), [0, 0, 0]);
    for (const sx of [1, -1]) {
      add('TorsoVoxels', 'Mat_Shell', shape([0.036, 0.011, 0.028], { r: 2, s: 2.2 }), [sx * 0.032, 0.13, 0.05], [0.25, 0, -sx * 0.2]);
      add('TorsoVoxels', 'Mat_OutfitAccent', shape([0.01, 0.01, 0.007], { r: 2, s: 2 }), [sx * 0.036, 0.075, 0.084]);
    }
  } else {
    add('TorsoVoxels', 'Mat_OutfitPrimary', shape([0.106, 0.07, 0.098], { r: 2.3, s: 2.5 }), [0, 0.034, 0]);
    for (const y of [0.07, 0.035]) add('TorsoVoxels', 'Mat_ChassisAccent', shape([0.012, 0.012, 0.008], { r: 2, s: 2 }), [0, y, 0.092]);
    for (const sx of [1, -1]) add('TorsoVoxels', 'Mat_OutfitAccent', shape([0.03, 0.02, 0.007], { r: 3, s: 3 }), [sx * 0.05, 0.0, 0.094]);
    add('TorsoVoxels', 'Mat_Shirt', torus(0.056, 0.014), [0, 0.128, 0]);
  }
  for (const arm of ['Arm_L', 'Arm_R']) {
    add(arm, 'Mat_Shirt', shape([0.034, 0.042, 0.034], { r: 2.1, s: 2.3 }), [0, -0.022, 0]);
    add(arm, 'Mat_Mitten', shape([0.031, 0.032, 0.031], { r: 2, s: 2 }), [0, -0.074, 0]);
  }
  add('Backpack', 'Mat_Backpack', shape([0.074, 0.074, 0.042], { r: 2.5, s: 2.5 }), [0, 0, 0]);
  add('Backpack', 'Mat_BackpackAccent', shape([0.048, 0.03, 0.014], { r: 3, s: 3 }), [0, -0.02, -0.04]);
  add('Backpack', 'Mat_OutfitAccent', finish(new THREE.TorusGeometry(0.022, 0.007, 10, 32, Math.PI)), [0, 0.068, 0]);

  // ---------- 底座和轮子 ----------
  if (name === 'boy') {
    add('ChassisHull', 'Mat_Chassis', shape([0.106, 0.046, 0.092], { r: 2.4, s: 2.8 }), [0, 0.084, 0]);
    add('ChassisHull', 'Mat_ChassisAccent', shape([0.09, 0.012, 0.078], { r: 3, s: 3 }), [0, 0.126, 0]);
    add('ChassisHull', 'Mat_Led', shape([0.034, 0.009, 0.008], { axis: 'z', r: 4, s: 4 }), [0, 0.09, 0.09]);
  } else {
    const lower = name === 'girl' ? [0.122, 0.03, 0.122, 0.052] : [0.122, 0.036, 0.122, 0.06];
    add('ChassisHull', 'Mat_ChassisAccent', shape(lower.slice(0, 3), { r: 2.3, s: 2.8 }), [0, lower[3], 0]);
    add('ChassisHull', 'Mat_Chassis', shape([0.11, 0.03, 0.108], { r: 2.3, s: 2.8 }), [0, 0.1, 0]);
    if (name === 'girl') add('ChassisHull', 'Mat_Led', shape([0.026, 0.01, 0.008], { axis: 'z', r: 4, s: 4 }), [0, 0.09, 0.11]);
    else add('ChassisHull', 'Mat_Led', shape([0.017, 0.017, 0.012], { axis: 'z', r: 2, s: 2.5 }), [0, 0.086, 0.104]);
  }
  const wheelR = name === 'boy' ? 0.072 : 0.058;
  for (const w of ['Wheel_L', 'Wheel_R']) {
    add(w, 'Mat_Tire', tire(wheelR, wheelR * 0.5, 0.026, 0.014), [0, 0, 0]);
    add(w, 'Mat_WheelHub', shape([0.024, wheelR * 0.62, wheelR * 0.62], { axis: 'x', r: 2, s: 4 }), [0, 0, 0]);
    add(w, 'Mat_WheelCenter', shape([0.03, wheelR * 0.27, wheelR * 0.27], { axis: 'x', r: 2, s: 3 }), [0, 0, 0]);
  }
  add('Caster', 'Mat_Tire', tire(0.026, 0.012, 0.014, 0.008), [0, 0, 0]);
  add('Caster', 'Mat_WheelHub', shape([0.016, 0.014, 0.014], { axis: 'x', r: 2, s: 3 }), [0, 0, 0]);
  add('Caster', 'Mat_ShellAccent', shape([0.022, 0.016, 0.016], { r: 2.5, s: 2.5 }), [0, 0.026, 0]);

  // ---------- 头上的配件 ----------
  if (name === 'boy') {
    add('Cap', 'Mat_AccessoryPrimary', shape([0.17, 0.102, 0.134], { r: 2.2, s: 2.2, seg: 32, clipBelow: -0.022 }), [0, 0.062, -0.012]);
    add('Cap', 'Mat_AccessoryAccent', shape([0.112, 0.078, 0.064], { r: 2.3, s: 2.3, clipBelow: -0.02 }), [0, 0.066, 0.066]);
    add('Cap', 'Mat_AccessoryAccent', shape([0.116, 0.012, 0.064], { r: 2.2, s: 4 }), [0, 0.05, 0.126], [-0.12, 0, 0]);
    for (const sx of [1, -1]) add('Cap', 'Mat_DarkDetail', shape([0.012, 0.015, 0.008], { r: 2, s: 2 }), [sx * 0.036, 0.104, 0.12]);
    add('Cap', 'Mat_AccessoryPrimary', shape([0.022, 0.012, 0.022], { r: 2, s: 2.4 }), [0, 0.164, -0.012]);
  } else if (name === 'girl') {
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i * Math.PI * 2) / 5;
      add('Flower', 'Mat_AccessoryPrimary', shape([0.022, 0.022, 0.011], { r: 2, s: 2 }), [Math.cos(a) * 0.027, Math.sin(a) * 0.027, 0]);
    }
    add('Flower', 'Mat_AccessoryAccent', shape([0.015, 0.015, 0.013], { r: 2, s: 2 }), [0, 0, 0.006]);
  } else {
    add('AntennaTip', 'Mat_ShellAccent', shape([0.024, 0.012, 0.024], { r: 2, s: 2.5 }), [0, 0, 0]);
    add('AntennaTip', 'Mat_AccessoryAccent', capsule(0.008, 0.06), [0, 0.042, 0]);
    add('AntennaTip', 'Mat_AccessoryPrimary', shape([0.034, 0.034, 0.034], { r: 2, s: 2 }), [0, 0.102, 0]);
  }

  let tris = 0;
  scene.traverse((o) => { if (o.isMesh) tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; });
  const glb = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true }));
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${name}.glb`), glb);
  console.log(`${name}: ${tris} triangles, ${glb.length} bytes`);
}

for (const name of names) await build(name);
