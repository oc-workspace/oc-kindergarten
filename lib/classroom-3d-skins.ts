import * as THREE from 'three';

import type {
  Classroom3DOutdoorRegion,
  Classroom3DSkinAnchors,
} from './classroom-3d-furniture';
import { CLASSROOM_3D_DOOR, CLASSROOM_3D_ROOM } from './classroom-3d-layout';
import type { ResolvedClassroomLighting } from './classroom-3d-sunlight';
import {
  CHRISTMAS_TREE_OBSTACLE,
  type ClassroomSkinId,
  getClassroomSkin,
  NEW_YEAR_BALLOONS_OBSTACLE,
  newYearBannerYear,
} from './classroom-skins';

/**
 * 3D festive skin layers. A layer owns every object it adds and removes them on dispose,
 * so switching skins never leaves decorations behind.
 */
export interface Classroom3DSkinLayer {
  skinId: ClassroomSkinId;
  update(dt: number, elapsedSec: number): void;
  updateLighting(lighting: ResolvedClassroomLighting): void;
  dispose(): void;
}

export interface Classroom3DSkinHost {
  root: THREE.Group;
  anchors: Classroom3DSkinAnchors;
  setSnowyScenery(snowy: boolean): void;
}

/** Snow on exterior ledges grows to this height (metres) and then stops. */
export const SILL_SNOW_MAX_HEIGHT = 0.07;
/** Seconds of snowfall until the ledge snow reaches its maximum height. */
export const SILL_SNOW_ACCUMULATION_SECONDS = 180;

/** Ease-out accumulation curve, capped at SILL_SNOW_MAX_HEIGHT. */
export function sillSnowHeightAt(elapsedSec: number): number {
  const t = Math.min(1, Math.max(0, elapsedSec / SILL_SNOW_ACCUMULATION_SECONDS));
  const eased = 1 - Math.pow(1 - t, 2);
  return Math.max(0.004, SILL_SNOW_MAX_HEIGHT * eased);
}

interface LayerScope {
  added: Array<{ parent: THREE.Object3D; obj: THREE.Object3D }>;
  disposables: Array<{ dispose(): void }>;
  add(parent: THREE.Object3D, obj: THREE.Object3D): void;
}

function createScope(): LayerScope {
  const scope: LayerScope = {
    added: [],
    disposables: [],
    add(parent, obj) {
      parent.add(obj);
      scope.added.push({ parent, obj });
    },
  };
  return scope;
}

function disposeScope(scope: LayerScope) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  for (const { parent, obj } of scope.added) {
    parent.remove(obj);
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) geos.add(mesh.geometry);
      if (mesh.material) {
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mats.add(m);
      }
    });
  }
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  scope.disposables.forEach((d) => d.dispose());
}

function canvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create 2D canvas for skin texture');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSnowflakeDotTexture() {
  return canvasTexture(32, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

function createSnowflakeStickerTexture() {
  return canvasTexture(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.translate(s / 2, s / 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    for (let arm = 0; arm < 6; arm += 1) {
      ctx.save();
      ctx.rotate((arm * Math.PI) / 3);
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -54);
      ctx.stroke();
      ctx.lineWidth = 5;
      for (const [y, len] of [[-22, 16], [-38, 12]] as const) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(-len, y - len);
        ctx.moveTo(0, y);
        ctx.lineTo(len, y - len);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
  });
}

interface Snowfall {
  points: THREE.Points;
  material: THREE.PointsMaterial;
  step(dt: number, elapsedSec: number): void;
}

function createSnowfall(
  scope: LayerScope,
  parent: THREE.Object3D,
  region: Classroom3DOutdoorRegion,
  count: number,
  dotTex: THREE.Texture,
): Snowfall {
  const maxY = Math.min(region.maxY, 2.6);
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const phases = new Float32Array(count);
  const rand = (min: number, max: number) => min + Math.random() * (max - min);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = rand(region.minX, region.maxX);
    positions[i * 3 + 1] = rand(region.minY, maxY);
    positions[i * 3 + 2] = rand(region.minZ, region.maxZ);
    speeds[i] = rand(0.22, 0.48);
    phases[i] = rand(0, Math.PI * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    map: dotTex,
    color: 0xffffff,
    size: 0.065,
    sizeAttenuation: true,
    transparent: true,
    depthWrite: false,
    alphaTest: 0.02,
  });
  const points = new THREE.Points(geo, material);
  points.name = 'SkinSnowfall';
  points.frustumCulled = false;
  points.renderOrder = 3;
  scope.add(parent, points);

  const attr = geo.attributes.position as THREE.BufferAttribute;
  return {
    points,
    material,
    step(dt, elapsedSec) {
      if (dt <= 0) return;
      for (let i = 0; i < count; i += 1) {
        const ix = i * 3;
        const ph = phases[i];
        positions[ix + 1] -= speeds[i] * dt;
        positions[ix] += Math.sin(elapsedSec * 0.9 + ph) * 0.09 * dt;
        positions[ix + 2] += Math.cos(elapsedSec * 0.7 + ph) * 0.06 * dt;
        if (positions[ix + 1] < region.minY) {
          positions[ix] = rand(region.minX, region.maxX);
          positions[ix + 1] = maxY;
          positions[ix + 2] = rand(region.minZ, region.maxZ);
        }
      }
      attr.needsUpdate = true;
    },
  };
}

interface TwinkleSet {
  materials: THREE.MeshStandardMaterial[];
  base: number;
}

function buildChristmasLayer(host: Classroom3DSkinHost): Classroom3DSkinLayer {
  const skin = getClassroomSkin('christmas');
  const scope = createScope();
  const { anchors, root } = host;
  const outdoor = skin.layers.outdoor3D;

  // ---------------------------------------------------------------- outdoor
  const dotTex = createSnowflakeDotTexture();
  scope.disposables.push(dotTex);
  const snowfalls: Snowfall[] = [];
  if (outdoor?.snowfall) {
    snowfalls.push(createSnowfall(scope, anchors.backWallGroup, anchors.outdoorRegions.back, 280, dotTex));
    snowfalls.push(createSnowfall(scope, anchors.rightWallGroup, anchors.outdoorRegions.right, 320, dotTex));
  }
  if (outdoor?.snowyScenery) host.setSnowyScenery(true);

  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdfe9ff,
    emissiveIntensity: 0.18,
    roughness: 0.92,
    metalness: 0.0,
  });
  const ledgeSnow: Array<{ group: THREE.Group }> = [];
  if (outdoor?.sillSnow) {
    for (const ledge of anchors.exteriorLedges) {
      const group = new THREE.Group();
      group.name = 'SkinLedgeSnow';
      group.position.set(ledge.x, ledge.topY, ledge.z);
      if (ledge.axis === 'z') group.rotation.y = Math.PI / 2;
      // Main snow slab (unit height, scaled in update) + soft rounded mounds on top
      const slab = new THREE.Mesh(new THREE.BoxGeometry(ledge.length, 1, ledge.depth * 0.94), snowMat);
      slab.position.y = 0.5;
      group.add(slab);
      const moundCount = Math.max(3, Math.round(ledge.length / 0.28));
      for (let m = 0; m < moundCount; m += 1) {
        const mound = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), snowMat);
        const u = (m + 0.5) / moundCount - 0.5;
        mound.position.set(u * ledge.length * 0.96, 1, ((m % 3) - 1) * ledge.depth * 0.12);
        mound.scale.set((ledge.length / moundCount) * 1.5, 0.7, ledge.depth * 0.9);
        group.add(mound);
      }
      group.scale.y = sillSnowHeightAt(0);
      scope.add(ledge.parent, group);
      ledgeSnow.push({ group });
    }
  }

  // Snow caps on the outdoor bushes (half-domes that thicken with the same accumulation)
  if (outdoor?.sillSnow) {
    const capGeo = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    for (const cap of anchors.exteriorSnowCaps) {
      const group = new THREE.Group();
      group.name = 'SkinBushSnowCap';
      group.position.set(cap.x, cap.topY, cap.z);
      const dome = new THREE.Mesh(capGeo, snowMat);
      dome.scale.set(cap.radiusX, 1, cap.radiusZ);
      group.add(dome);
      group.scale.y = sillSnowHeightAt(0);
      scope.add(cap.parent, group);
      ledgeSnow.push({ group });
    }
  }

  // ----------------------------------------------------------------- indoor
  const twinkles: TwinkleSet[] = [];
  const bulbColors = [0xff4d4d, 0xffd34d, 0x4dd88a, 0x5ab4ff, 0xff8ad8];
  const bulbMats = bulbColors.map(
    (c) =>
      new THREE.MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 1.2,
        roughness: 0.3,
      }),
  );
  twinkles.push({ materials: bulbMats, base: 1.2 });
  const bulbGeo = new THREE.SphereGeometry(0.022, 8, 6);
  const addBulb = (parent: THREE.Object3D, x: number, y: number, z: number, i: number) => {
    const bulb = new THREE.Mesh(bulbGeo, bulbMats[i % bulbMats.length]);
    bulb.position.set(x, y, z);
    parent.add(bulb);
  };

  const pineMat = new THREE.MeshStandardMaterial({ color: 0x2f7d4a, roughness: 0.8 });
  const darkPineMat = new THREE.MeshStandardMaterial({ color: 0x256a3d, roughness: 0.82 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.9 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd45a,
    emissive: 0xffc23a,
    emissiveIntensity: 0.9,
    roughness: 0.35,
    metalness: 0.3,
  });
  twinkles.push({ materials: [goldMat], base: 0.9 });
  const ornamentMats = [0xd63a3a, 0xf2b630, 0x3a7fd6, 0xe9e2ff].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.28, metalness: 0.35 }),
  );

  // 1. Christmas tree in the front-right corner (beside the picture window)
  const tree = new THREE.Group();
  tree.name = 'SkinChristmasTree';
  // Placed at the centre of its physics collider so what you see is what blocks you
  const treeBox = CHRISTMAS_TREE_OBSTACLE.world3D;
  tree.position.set(
    (treeBox.minX + treeBox.maxX) / 2 + 0.03,
    0,
    (treeBox.minZ + treeBox.maxZ) / 2 - 0.02,
  );
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 10), trunkMat);
  trunk.position.y = 0.09;
  trunk.castShadow = true;
  tree.add(trunk);
  const tiers = [
    { r: 0.4, h: 0.5, y: 0.18 },
    { r: 0.32, h: 0.44, y: 0.48 },
    { r: 0.23, h: 0.38, y: 0.76 },
  ];
  tiers.forEach((tier, ti) => {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(tier.r, tier.h, 16),
      ti % 2 === 0 ? pineMat : darkPineMat,
    );
    cone.position.y = tier.y + tier.h / 2;
    cone.castShadow = true;
    tree.add(cone);
    // Ornaments & light bulbs on the cone surface
    const n = 7 - ti;
    for (let k = 0; k < n; k += 1) {
      const a = (k / n) * Math.PI * 2 + ti * 0.5;
      const f = 0.25;
      const rr = tier.r * (1 - f) * 0.98;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), ornamentMats[(k + ti) % ornamentMats.length]);
      ball.position.set(Math.cos(a) * rr, tier.y + tier.h * f, Math.sin(a) * rr);
      tree.add(ball);
      const b = a + Math.PI / n;
      const rb = tier.r * 0.55;
      addBulb(tree, Math.cos(b) * rb, tier.y + tier.h * 0.5, Math.sin(b) * rb, k + ti);
    }
  });
  // Star topper
  const starShape = new THREE.Shape();
  for (let p = 0; p < 10; p += 1) {
    const r = p % 2 === 0 ? 0.1 : 0.045;
    const a = (p / 10) * Math.PI * 2 + Math.PI / 2;
    if (p === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  starShape.closePath();
  const star = new THREE.Mesh(
    new THREE.ExtrudeGeometry(starShape, { depth: 0.025, bevelEnabled: false }),
    goldMat,
  );
  star.position.set(0, 1.22, -0.012);
  tree.add(star);
  // Gift boxes under the tree
  const gifts = [
    { w: 0.18, h: 0.14, d: 0.16, x: -0.28, z: 0.12, c: 0xe0483f, rib: 0xffe27a },
    { w: 0.14, h: 0.18, d: 0.14, x: -0.05, z: 0.3, c: 0x3a8fd6, rib: 0xffffff },
    { w: 0.2, h: 0.1, d: 0.14, x: 0.22, z: 0.26, c: 0xf2c440, rib: 0xd63a3a },
  ];
  for (const g of gifts) {
    const giftGroup = new THREE.Group();
    giftGroup.position.set(g.x, 0, g.z);
    giftGroup.rotation.y = g.x * 1.6;
    const boxMat = new THREE.MeshStandardMaterial({ color: g.c, roughness: 0.6 });
    const ribMat = new THREE.MeshStandardMaterial({ color: g.rib, roughness: 0.5 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), boxMat);
    box.position.y = g.h / 2;
    box.castShadow = true;
    giftGroup.add(box);
    const rib1 = new THREE.Mesh(new THREE.BoxGeometry(g.w + 0.004, g.h + 0.004, 0.025), ribMat);
    rib1.position.y = g.h / 2;
    giftGroup.add(rib1);
    const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, g.h + 0.004, g.d + 0.004), ribMat);
    rib2.position.y = g.h / 2;
    giftGroup.add(rib2);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.009, 6, 12), ribMat);
    bow.position.y = g.h + 0.02;
    giftGroup.add(bow);
    tree.add(giftGroup);
  }
  scope.add(root, tree);

  // 2. Garland swags with fairy lights along the back wall (left of the window) & left wall
  const garlandMat = new THREE.MeshStandardMaterial({ color: 0x2e7a46, roughness: 0.85 });
  const buildGarland = (
    parent: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    swags: number,
    sag: number,
  ) => {
    const pts: THREE.Vector3[] = [];
    const steps = swags * 10;
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const local = (t * swags) % 1;
      const p = from.clone().lerp(to, t);
      p.y -= Math.sin(local * Math.PI) * sag;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, steps * 2, 0.026, 6, false), garlandMat);
    const group = new THREE.Group();
    group.add(tube);
    const bulbs = swags * 5;
    for (let b = 0; b <= bulbs; b += 1) {
      const p = curve.getPoint(b / bulbs);
      addBulb(group, p.x, p.y - 0.03, p.z, b);
    }
    // Red bows at swag joints
    const bowMat = new THREE.MeshStandardMaterial({ color: 0xd63a3a, roughness: 0.5 });
    for (let j = 0; j <= swags; j += 1) {
      const p = from.clone().lerp(to, j / swags);
      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), bowMat);
      bow.scale.set(1.4, 0.8, 0.6);
      bow.position.copy(p);
      group.add(bow);
    }
    scope.add(parent, group);
  };
  const backInnerZ = CLASSROOM_3D_ROOM.backWallZ + 0.05;
  buildGarland(
    anchors.backWallGroup,
    new THREE.Vector3(CLASSROOM_3D_ROOM.floorMinX + 0.12, 2.47, backInnerZ),
    new THREE.Vector3(0.2, 2.47, backInnerZ),
    5,
    0.1,
  );
  buildGarland(
    anchors.leftWallGroup,
    new THREE.Vector3(CLASSROOM_3D_ROOM.floorMinX + 0.05, 2.47, CLASSROOM_3D_ROOM.backWallZ + 0.1),
    new THREE.Vector3(CLASSROOM_3D_ROOM.floorMinX + 0.05, 2.47, CLASSROOM_3D_ROOM.frontEdgeZ - 0.1),
    4,
    0.1,
  );

  // 3. Wreath above the entrance door
  {
    const wreath = new THREE.Group();
    wreath.position.set(CLASSROOM_3D_DOOR.centerX, CLASSROOM_3D_DOOR.height + 0.4, CLASSROOM_3D_ROOM.backWallZ + 0.04);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 10, 28), pineMat);
    wreath.add(ring);
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), ornamentMats[0]);
      berry.position.set(Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0.04);
      wreath.add(berry);
    }
    const bowMat = new THREE.MeshStandardMaterial({ color: 0xd63a3a, roughness: 0.5 });
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), bowMat);
      loop.scale.set(1.3, 0.75, 0.5);
      loop.position.set(side * 0.05, -0.15, 0.05);
      wreath.add(loop);
    }
    scope.add(anchors.backWallGroup, wreath);
  }

  // 4. Stockings hanging under the chalkboard ledge
  {
    const cuffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const sockColors = [0xd63a3a, 0x2e8a52, 0xd63a3a];
    [-2.0, -1.35, -0.7].forEach((sx, i) => {
      const sock = new THREE.Group();
      sock.position.set(sx, 1.3, CLASSROOM_3D_ROOM.backWallZ + 0.04);
      sock.rotation.z = (i - 1) * 0.08;
      const sockMat = new THREE.MeshStandardMaterial({ color: sockColors[i], roughness: 0.85 });
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.17, 0.03), sockMat);
      leg.position.y = -0.1;
      sock.add(leg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.03), sockMat);
      foot.position.set(0.025, -0.19, 0);
      sock.add(foot);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.036), cuffMat);
      cuff.position.y = -0.01;
      sock.add(cuff);
      scope.add(anchors.backWallGroup, sock);
    });
  }

  // 5. Fairy lights framing both windows + snowflake stickers on the glass
  {
    const bw = anchors.backWindow;
    const z = bw.innerZ + 0.045;
    const perimeter: Array<[number, number]> = [];
    const stepsX = 14;
    const stepsY = 8;
    for (let s = 0; s <= stepsX; s += 1) perimeter.push([bw.minX - 0.1 + (s / stepsX) * (bw.maxX - bw.minX + 0.2), bw.maxY + 0.11]);
    for (let s = 1; s <= stepsY; s += 1) perimeter.push([bw.minX - 0.1, bw.maxY + 0.11 - (s / stepsY) * (bw.maxY - bw.minY) * 0.85]);
    for (let s = 1; s <= stepsY; s += 1) perimeter.push([bw.maxX + 0.1, bw.maxY + 0.11 - (s / stepsY) * (bw.maxY - bw.minY) * 0.85]);
    const lightsGroup = new THREE.Group();
    perimeter.forEach(([x, y], i) => addBulb(lightsGroup, x, y, z, i));
    scope.add(anchors.backWallGroup, lightsGroup);

    const rw = anchors.rightWindow;
    const rightLights = new THREE.Group();
    const rx = rw.innerX - 0.06;
    for (let s = 0; s <= 18; s += 1) {
      const t = s / 18;
      const zPos = rw.minZ + t * (rw.maxZ - rw.minZ);
      addBulb(rightLights, rx, rw.maxY + 0.05 - Math.sin(((t * 3) % 1) * Math.PI) * 0.08, zPos, s);
    }
    scope.add(anchors.rightWallGroup, rightLights);

    const stickerTex = createSnowflakeStickerTexture();
    scope.disposables.push(stickerTex);
    const stickerMat = new THREE.MeshBasicMaterial({
      map: stickerTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    const stickerGeo = new THREE.PlaneGeometry(1, 1);
    const backStickers: Array<[number, number, number]> = [
      [bw.minX + 0.3, bw.maxY - 0.22, 0.16],
      [bw.maxX - 0.34, bw.maxY - 0.3, 0.2],
      [bw.minX + 0.55, bw.minY + 0.3, 0.12],
      [bw.maxX - 0.6, bw.minY + 0.22, 0.14],
    ];
    for (const [x, y, s] of backStickers) {
      const st = new THREE.Mesh(stickerGeo, stickerMat);
      st.position.set(x, y, bw.innerZ - 0.07);
      st.scale.setScalar(s);
      st.rotation.z = x * 2.1;
      scope.add(anchors.backWallGroup, st);
    }
    const rightStickers: Array<[number, number, number]> = [
      [rw.minZ + 0.35, rw.maxY - 0.3, 0.2],
      [rw.minZ + 1.15, rw.maxY - 0.45, 0.14],
      [rw.maxZ - 0.4, rw.maxY - 0.25, 0.18],
      [rw.minZ + 0.7, rw.minY + 0.45, 0.13],
      [rw.maxZ - 0.75, rw.minY + 0.55, 0.16],
    ];
    for (const [zPos, y, s] of rightStickers) {
      const st = new THREE.Mesh(stickerGeo, stickerMat);
      st.position.set(rw.innerX + 0.075, y, zPos);
      st.rotation.y = -Math.PI / 2;
      st.scale.setScalar(s);
      scope.add(anchors.rightWallGroup, st);
    }
  }

  // ----------------------------------------------------------------- runtime
  let accumulatedSec = 0;
  let nightBoost = 1;
  return {
    skinId: 'christmas',
    update(dt, elapsedSec) {
      accumulatedSec += dt;
      for (const s of snowfalls) s.step(dt, elapsedSec);
      const h = sillSnowHeightAt(accumulatedSec);
      for (const ls of ledgeSnow) ls.group.scale.y = h;
      twinkles.forEach((set, si) => {
        set.materials.forEach((m, mi) => {
          const wave = 0.55 + 0.45 * Math.sin(elapsedSec * (2.2 + mi * 0.37) + mi * 1.7 + si);
          m.emissiveIntensity = set.base * nightBoost * (0.45 + wave * 0.75);
        });
      });
    },
    updateLighting(lighting) {
      const night = lighting.skyPhase === 'night';
      nightBoost = night ? 1.7 : lighting.skyPhase === 'dusk' ? 1.3 : 1;
      // Pure white on a bright day sky, cool silver at night
      const flakeColor = night ? 0xd6def0 : 0xfdfdff;
      for (const s of snowfalls) s.material.color.setHex(flakeColor);
      snowMat.emissiveIntensity = night ? 0.32 : 0.18;
      snowMat.emissive.setHex(night ? 0x9fb4e0 : 0xdfe9ff);
    },
    dispose() {
      if (outdoor?.snowyScenery) host.setSnowyScenery(false);
      bulbGeo.dispose();
      snowMat.dispose();
      disposeScope(scope);
    },
  };
}

// ------------------------------------------------------------- New Year (元旦)

function createPaperCutTexture() {
  // Red paper-cut window flower (窗花): a red disc with symmetric cut-outs
  return canvasTexture(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.translate(s / 2, s / 2);
    ctx.fillStyle = '#d93030';
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 8; k += 1) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 4);
      ctx.beginPath();
      ctx.ellipse(0, -34, 7, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -53, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(Math.PI / 8);
      ctx.beginPath();
      ctx.arc(0, -20, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#d93030';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();
  });
}

function createNewYearBannerTexture(year: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create 2D canvas for skin texture');
  ctx.fillStyle = '#d42f2f';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#f2c440';
  ctx.lineWidth = 5;
  ctx.strokeRect(9, 9, 494, 78);
  ctx.fillStyle = '#ffd75a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 50px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  ctx.fillText(`${year} 元旦快乐`, 256, 50);
  for (const x of [40, 472]) {
    ctx.save();
    ctx.translate(x, 48);
    ctx.fillStyle = '#ffe9a0';
    for (let p = 0; p < 4; p += 1) {
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-2.5, -16, 5, 32);
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const FIREWORK_COLORS = [0xff5a5a, 0xffd34d, 0x6fe3ff, 0xff8ad8, 0x9dff7a, 0xffffff, 0xffa64d];

interface FireworkBurst {
  step(dt: number): void;
  /** 1 at night; lower in daylight where fireworks wash out */
  setBrightness(value: number): void;
}

/**
 * One firework that loops forever: a spark rises, bursts into a sphere of particles that
 * slow down, fall and fade, then waits a moment and launches again somewhere else.
 * Bursts are flattened against the wall so they stay behind the window glass.
 */
function createFireworkBurst(
  scope: LayerScope,
  parent: THREE.Object3D,
  area: { minA: number; maxA: number; minY: number; maxY: number; depth: number },
  axis: 'x' | 'z',
  dotTex: THREE.Texture,
  count: number,
  startDelay: number,
): FireworkBurst {
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    map: dotTex,
    color: 0xffffff,
    size: 0.095,
    sizeAttenuation: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
  });
  const points = new THREE.Points(geo, material);
  points.name = 'SkinFirework';
  points.frustumCulled = false;
  points.renderOrder = 3;
  scope.add(parent, points);
  const attr = geo.attributes.position as THREE.BufferAttribute;
  const rand = (min: number, max: number) => min + Math.random() * (max - min);

  // Phases: waiting -> rising -> bursting
  let phase: 'waiting' | 'rising' | 'bursting' = 'waiting';
  let timer = startDelay;
  let a = 0;
  let y = 0;
  let targetY = 0;
  let age = 0;
  const life = 1.7;
  let brightness = 1;

  const setAll = (pa: number, py: number) => {
    for (let i = 0; i < count; i += 1) {
      const ix = i * 3;
      if (axis === 'x') {
        positions[ix] = pa;
        positions[ix + 2] = area.depth;
      } else {
        positions[ix] = area.depth;
        positions[ix + 2] = pa;
      }
      positions[ix + 1] = py;
    }
    attr.needsUpdate = true;
  };

  return {
    step(dt) {
      if (dt <= 0) return;
      timer -= dt;
      if (phase === 'waiting') {
        material.opacity = 0;
        if (timer > 0) return;
        phase = 'rising';
        a = rand(area.minA, area.maxA);
        targetY = rand(area.minY + (area.maxY - area.minY) * 0.45, area.maxY);
        y = area.minY;
        timer = 0.55;
        material.color.setHex(0xffe6a8);
        material.size = 0.06;
        setAll(a, y);
        return;
      }
      if (phase === 'rising') {
        const t = 1 - Math.max(0, timer) / 0.55;
        y = area.minY + (targetY - area.minY) * (1 - (1 - t) * (1 - t));
        material.opacity = 0.9 * brightness;
        setAll(a, y);
        if (timer > 0) return;
        phase = 'bursting';
        age = 0;
        material.color.setHex(FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)]);
        material.size = 0.095;
        const speed = rand(0.55, 0.85);
        for (let i = 0; i < count; i += 1) {
          // Even directions on a sphere (golden spiral), flattened against the wall
          const k = i + 0.5;
          const phi = Math.acos(1 - (2 * k) / count);
          const theta = Math.PI * (1 + Math.sqrt(5)) * k;
          const sx = Math.cos(theta) * Math.sin(phi);
          const sy = Math.cos(phi);
          const sz = Math.sin(theta) * Math.sin(phi) * 0.2;
          const ix = i * 3;
          const v = speed * rand(0.85, 1.05);
          if (axis === 'x') {
            velocities[ix] = sx * v;
            velocities[ix + 2] = sz * v;
          } else {
            velocities[ix] = sz * v;
            velocities[ix + 2] = sx * v;
          }
          velocities[ix + 1] = sy * v;
        }
        return;
      }
      age += dt;
      const drag = Math.pow(0.18, dt);
      for (let i = 0; i < count; i += 1) {
        const ix = i * 3;
        velocities[ix] *= drag;
        velocities[ix + 1] = velocities[ix + 1] * drag - 0.28 * dt;
        velocities[ix + 2] *= drag;
        positions[ix] += velocities[ix] * dt;
        positions[ix + 1] += velocities[ix + 1] * dt;
        positions[ix + 2] += velocities[ix + 2] * dt;
      }
      attr.needsUpdate = true;
      const fade = Math.max(0, 1 - age / life);
      // Crackle near the end
      const flicker = age > life * 0.6 ? 0.65 + 0.35 * Math.sin(age * 40) : 1;
      material.opacity = fade * flicker * brightness;
      if (age >= life) {
        phase = 'waiting';
        timer = rand(0.3, 1.8);
      }
    },
    setBrightness(value) {
      brightness = value;
    },
  };
}

function buildNewYearLayer(host: Classroom3DSkinHost): Classroom3DSkinLayer {
  const skin = getClassroomSkin('newyear');
  const scope = createScope();
  const { anchors, root } = host;
  const outdoor = skin.layers.outdoor3D;

  // ---------------------------------------------------------------- outdoor
  const dotTex = createSnowflakeDotTexture();
  scope.disposables.push(dotTex);
  const fireworks: FireworkBurst[] = [];
  if (outdoor?.fireworks) {
    const back = anchors.outdoorRegions.back;
    const bw = anchors.backWindow;
    for (let i = 0; i < 3; i += 1) {
      fireworks.push(
        createFireworkBurst(
          scope,
          anchors.backWallGroup,
          {
            minA: bw.minX + 0.2,
            maxA: bw.maxX - 0.2,
            minY: bw.minY - 0.1,
            maxY: bw.maxY + 0.1,
            depth: back.minZ + (back.maxZ - back.minZ) * 0.35,
          },
          'x',
          dotTex,
          90,
          0.3 + i * 0.9,
        )
      );
    }
    const right = anchors.outdoorRegions.right;
    const rw = anchors.rightWindow;
    for (let i = 0; i < 4; i += 1) {
      fireworks.push(
        createFireworkBurst(
          scope,
          anchors.rightWallGroup,
          {
            minA: rw.minZ + 0.25,
            maxA: rw.maxZ - 0.25,
            minY: rw.minY + 0.1,
            maxY: rw.maxY + 0.15,
            depth: right.minX + (right.maxX - right.minX) * 0.7,
          },
          'z',
          dotTex,
          110,
          0.6 + i * 0.8,
        )
      );
    }
  }

  // ----------------------------------------------------------------- indoor
  const twinkles: TwinkleSet[] = [];
  const lightColors = [0xff4d4d, 0xffd34d, 0xff9a3c];
  const bulbMats = lightColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: 0.3 }),
  );
  twinkles.push({ materials: bulbMats, base: 1.2 });
  const bulbGeo = new THREE.SphereGeometry(0.022, 8, 6);
  const addBulb = (parent: THREE.Object3D, x: number, y: number, z: number, i: number) => {
    const bulb = new THREE.Mesh(bulbGeo, bulbMats[i % bulbMats.length]);
    bulb.position.set(x, y, z);
    parent.add(bulb);
  };
  const redMat = new THREE.MeshStandardMaterial({ color: 0xd93030, roughness: 0.55 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf2c440,
    emissive: 0xc9901e,
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.4,
  });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xe03a3a,
    emissive: 0xff4a2a,
    emissiveIntensity: 0.55,
    roughness: 0.6,
  });
  twinkles.push({ materials: [lanternGlowMat], base: 0.55 });
  const stringMat = new THREE.MeshStandardMaterial({ color: 0x9a6b2f, roughness: 0.9 });

  // 1. Balloon bundle with gifts in the front-right corner (same spot as the Christmas tree)
  const balloons: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  {
    const corner = new THREE.Group();
    corner.name = 'SkinNewYearBalloons';
    const box = NEW_YEAR_BALLOONS_OBSTACLE.world3D;
    corner.position.set((box.minX + box.maxX) / 2, 0, (box.minZ + box.maxZ) / 2);
    const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.08, 14), goldMat);
    weight.position.y = 0.04;
    weight.castShadow = true;
    corner.add(weight);
    const balloonSpecs = [
      { x: -0.12, y: 1.28, z: 0.02, c: 0xe53935 },
      { x: 0.1, y: 1.38, z: -0.08, c: 0xffcf3f },
      { x: 0.02, y: 1.5, z: 0.1, c: 0xff8ad8 },
      { x: -0.2, y: 1.44, z: -0.12, c: 0xffffff },
      { x: 0.2, y: 1.22, z: 0.12, c: 0xe53935 },
      { x: -0.04, y: 1.18, z: -0.18, c: 0xffcf3f },
    ];
    const balloonGeo = new THREE.SphereGeometry(0.11, 18, 14);
    const knotGeo = new THREE.ConeGeometry(0.018, 0.03, 8);
    balloonSpecs.forEach((b, i) => {
      const mat = new THREE.MeshStandardMaterial({ color: b.c, roughness: 0.25, metalness: 0.05 });
      const group = new THREE.Group();
      group.position.set(b.x, b.y, b.z);
      const body = new THREE.Mesh(balloonGeo, mat);
      body.scale.set(1, 1.18, 1);
      body.castShadow = true;
      group.add(body);
      const knot = new THREE.Mesh(knotGeo, mat);
      knot.position.y = -0.135;
      group.add(knot);
      // String from the knot down to the weight
      const from = new THREE.Vector3(0, -0.15, 0);
      const to = new THREE.Vector3(-b.x, 0.08 - b.y, -b.z);
      const len = from.distanceTo(to);
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, len, 4), stringMat);
      string.position.copy(from).add(to).multiplyScalar(0.5);
      string.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      group.add(string);
      corner.add(group);
      balloons.push({ group, baseY: b.y, phase: i * 1.3 });
    });
    const gifts = [
      { w: 0.2, h: 0.16, d: 0.18, x: -0.24, z: 0.16, c: 0xd93030, rib: 0xf2c440 },
      { w: 0.16, h: 0.12, d: 0.16, x: 0.2, z: 0.24, c: 0xf2c440, rib: 0xd93030 },
    ];
    for (const g of gifts) {
      const giftGroup = new THREE.Group();
      giftGroup.position.set(g.x, 0, g.z);
      giftGroup.rotation.y = g.x * 1.6;
      const boxMat = new THREE.MeshStandardMaterial({ color: g.c, roughness: 0.6 });
      const ribMat = new THREE.MeshStandardMaterial({ color: g.rib, roughness: 0.5 });
      const giftBox = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), boxMat);
      giftBox.position.y = g.h / 2;
      giftBox.castShadow = true;
      giftGroup.add(giftBox);
      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(g.w + 0.004, g.h + 0.004, 0.025), ribMat);
      rib1.position.y = g.h / 2;
      giftGroup.add(rib1);
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.025, g.h + 0.004, g.d + 0.004), ribMat);
      rib2.position.y = g.h / 2;
      giftGroup.add(rib2);
      corner.add(giftGroup);
    }
    scope.add(root, corner);
  }

  // 2. "YYYY 元旦快乐" banner above the chalkboard
  {
    const bannerTex = createNewYearBannerTexture(newYearBannerYear());
    scope.disposables.push(bannerTex);
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.28),
      new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.7, emissive: 0x401010, emissiveIntensity: 0.25 }),
    );
    banner.name = 'SkinNewYearBanner';
    banner.position.set(-1.35, 2.31, CLASSROOM_3D_ROOM.backWallZ + 0.035);
    scope.add(anchors.backWallGroup, banner);
  }

  // 3. Red / gold pennant bunting with warm lights (back wall left of the banner, left wall)
  const pennantGeo = new THREE.ConeGeometry(0.07, 0.14, 3);
  const buildBunting = (
    parent: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    swags: number,
    sag: number,
    facing: 'z' | 'x',
  ) => {
    const pts: THREE.Vector3[] = [];
    const steps = swags * 10;
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const p = from.clone().lerp(to, t);
      p.y -= Math.sin(((t * swags) % 1) * Math.PI) * sag;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, steps * 2, 0.008, 5, false), stringMat));
    const flags = swags * 5;
    for (let f = 0; f < flags; f += 1) {
      const p = curve.getPoint((f + 0.5) / flags);
      const flag = new THREE.Mesh(pennantGeo, f % 2 === 0 ? redMat : goldMat);
      flag.rotation.z = Math.PI;
      if (facing === 'x') flag.rotation.y = Math.PI / 2;
      flag.scale.set(1, 1, 0.25);
      flag.position.set(p.x, p.y - 0.075, p.z);
      group.add(flag);
      if (f % 2 === 1) addBulb(group, p.x, p.y - 0.01, p.z, f);
    }
    scope.add(parent, group);
  };
  const backInnerZ = CLASSROOM_3D_ROOM.backWallZ + 0.05;
  buildBunting(
    anchors.backWallGroup,
    new THREE.Vector3(CLASSROOM_3D_ROOM.floorMinX + 0.12, 2.47, backInnerZ),
    new THREE.Vector3(-2.2, 2.47, backInnerZ),
    3,
    0.1,
    'z',
  );
  buildBunting(
    anchors.leftWallGroup,
    new THREE.Vector3(CLASSROOM_3D_ROOM.floorMinX + 0.05, 2.47, CLASSROOM_3D_ROOM.backWallZ + 0.1),
    new THREE.Vector3(CLASSROOM_3D_ROOM.floorMinX + 0.05, 2.47, CLASSROOM_3D_ROOM.frontEdgeZ - 0.1),
    4,
    0.1,
    'x',
  );

  // 4. Red lanterns that sway gently
  const lanterns: Array<{ pivot: THREE.Group; phase: number }> = [];
  {
    const bodyGeo = new THREE.SphereGeometry(0.13, 18, 14);
    const capGeo = new THREE.CylinderGeometry(0.06, 0.075, 0.035, 14);
    const ribGeo = new THREE.TorusGeometry(0.132, 0.004, 4, 24);
    const tasselGeo = new THREE.CylinderGeometry(0.008, 0.03, 0.14, 8);
    const backZ = CLASSROOM_3D_ROOM.backWallZ + 0.3;
    const spots: Array<{ parent: THREE.Object3D; x: number; z: number; drop: number }> = [
      { parent: anchors.backWallGroup, x: -3.15, z: backZ, drop: 0.32 },
      { parent: anchors.backWallGroup, x: 1.87, z: backZ, drop: 0.42 },
      { parent: anchors.leftWallGroup, x: CLASSROOM_3D_ROOM.floorMinX + 0.3, z: 0.95, drop: 0.36 },
    ];
    spots.forEach((spot, i) => {
      const pivot = new THREE.Group();
      pivot.name = 'SkinLantern';
      pivot.position.set(spot.x, CLASSROOM_3D_ROOM.wallHeight - 0.02, spot.z);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, spot.drop, 4), stringMat);
      cord.position.y = -spot.drop / 2;
      pivot.add(cord);
      const lantern = new THREE.Group();
      lantern.position.y = -spot.drop - 0.13;
      const body = new THREE.Mesh(bodyGeo, lanternGlowMat);
      body.scale.set(1.12, 0.88, 1.12);
      body.castShadow = true;
      lantern.add(body);
      for (let r = 0; r < 4; r += 1) {
        const rib = new THREE.Mesh(ribGeo, goldMat);
        rib.rotation.y = (r * Math.PI) / 4;
        rib.scale.set(1.12, 0.88, 1.12);
        lantern.add(rib);
      }
      const topCap = new THREE.Mesh(capGeo, goldMat);
      topCap.position.y = 0.12;
      lantern.add(topCap);
      const bottomCap = new THREE.Mesh(capGeo, goldMat);
      bottomCap.position.y = -0.12;
      bottomCap.rotation.x = Math.PI;
      lantern.add(bottomCap);
      const tassel = new THREE.Mesh(tasselGeo, goldMat);
      tassel.position.y = -0.21;
      lantern.add(tassel);
      pivot.add(lantern);
      scope.add(spot.parent, pivot);
      lanterns.push({ pivot, phase: i * 1.9 });
    });
  }

  // 5. Warm lights over both windows + red paper cuts on the glass
  {
    const bw = anchors.backWindow;
    const z = bw.innerZ + 0.045;
    const lightsGroup = new THREE.Group();
    const stepsX = 14;
    for (let s = 0; s <= stepsX; s += 1) {
      addBulb(lightsGroup, bw.minX - 0.1 + (s / stepsX) * (bw.maxX - bw.minX + 0.2), bw.maxY + 0.11, z, s);
    }
    scope.add(anchors.backWallGroup, lightsGroup);

    const rw = anchors.rightWindow;
    const rightLights = new THREE.Group();
    const rx = rw.innerX - 0.06;
    for (let s = 0; s <= 18; s += 1) {
      const t = s / 18;
      addBulb(rightLights, rx, rw.maxY + 0.05 - Math.sin(((t * 3) % 1) * Math.PI) * 0.08, rw.minZ + t * (rw.maxZ - rw.minZ), s);
    }
    scope.add(anchors.rightWallGroup, rightLights);

    const cutTex = createPaperCutTexture();
    scope.disposables.push(cutTex);
    const cutMat = new THREE.MeshBasicMaterial({
      map: cutTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    const cutGeo = new THREE.PlaneGeometry(1, 1);
    // Only on the upper corners so the fireworks stay visible
    for (const [x, y, s] of [
      [bw.minX + 0.28, bw.maxY - 0.24, 0.24],
      [bw.maxX - 0.28, bw.maxY - 0.24, 0.24],
    ] as const) {
      const cut = new THREE.Mesh(cutGeo, cutMat);
      cut.position.set(x, y, bw.innerZ - 0.07);
      cut.scale.setScalar(s);
      scope.add(anchors.backWallGroup, cut);
    }
    for (const [zPos, y, s] of [
      [rw.minZ + 0.3, rw.maxY - 0.3, 0.26],
      [rw.maxZ - 0.3, rw.maxY - 0.3, 0.26],
    ] as const) {
      const cut = new THREE.Mesh(cutGeo, cutMat);
      cut.position.set(rw.innerX + 0.075, y, zPos);
      cut.rotation.y = -Math.PI / 2;
      cut.scale.setScalar(s);
      scope.add(anchors.rightWallGroup, cut);
    }
  }

  // ----------------------------------------------------------------- runtime
  let nightBoost = 1;
  return {
    skinId: 'newyear',
    update(dt, elapsedSec) {
      for (const f of fireworks) f.step(dt);
      for (const b of balloons) b.group.position.y = b.baseY + Math.sin(elapsedSec * 1.1 + b.phase) * 0.025;
      for (const l of lanterns) {
        l.pivot.rotation.z = Math.sin(elapsedSec * 0.9 + l.phase) * 0.05;
        l.pivot.rotation.x = Math.cos(elapsedSec * 0.7 + l.phase) * 0.03;
      }
      twinkles.forEach((set, si) => {
        set.materials.forEach((m, mi) => {
          const wave = 0.55 + 0.45 * Math.sin(elapsedSec * (2.0 + mi * 0.41) + mi * 1.7 + si);
          m.emissiveIntensity = set.base * nightBoost * (si === 1 ? 0.8 + wave * 0.3 : 0.45 + wave * 0.75);
        });
      });
    },
    updateLighting(lighting) {
      const phase = lighting.skyPhase;
      nightBoost = phase === 'night' ? 1.7 : phase === 'dusk' ? 1.3 : 1;
      // Fireworks wash out in daylight; they are the main show at night
      const brightness = phase === 'night' ? 1 : phase === 'dusk' ? 0.85 : 0.6;
      for (const f of fireworks) f.setBrightness(brightness);
    },
    dispose() {
      bulbGeo.dispose();
      pennantGeo.dispose();
      disposeScope(scope);
    },
  };
}

/** Builds the 3D layer for a skin, or null when the skin has no 3D decorations. */
export function buildClassroom3DSkinLayer(
  skinId: ClassroomSkinId,
  host: Classroom3DSkinHost,
): Classroom3DSkinLayer | null {
  const skin = getClassroomSkin(skinId);
  if (!skin.layers.indoor3D && !skin.layers.outdoor3D) return null;
  switch (skinId) {
    case 'christmas':
      return buildChristmasLayer(host);
    case 'newyear':
      return buildNewYearLayer(host);
    default:
      return null;
  }
}
