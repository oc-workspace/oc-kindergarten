import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import {
  CLASSROOM_3D_DOOR,
  CLASSROOM_3D_FURNITURE,
  CLASSROOM_3D_ROOM,
  type Classroom3DFurnitureSpec,
} from './classroom-3d-layout';
import type { ClassroomSkyPhase, ResolvedClassroomLighting } from './classroom-3d-sunlight';
import {
  createBirchWoodPbr,
  createBlueTileWallPbr,
  createChalkboardTexture,
  createOutdoorCourtyardTexture,
  createReadingRugTexture,
  createWarmPlasterWallPbr,
  createWoodFloorPbr,
  createWoodSlatPbr,
} from './classroom-3d-textures';

/** Axis-aligned outdoor volume (world metres) used by skins for weather effects. */
export interface Classroom3DOutdoorRegion {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/** Attachment points that festive skins use to decorate the classroom. */
export interface Classroom3DSkinAnchors {
  backWallGroup: THREE.Group;
  leftWallGroup: THREE.Group;
  rightWallGroup: THREE.Group;
  frontWallGroup: THREE.Group;
  doorLeafPivot: THREE.Group;
  /** Back (door) wall window opening: x/y extent, inner face z and outer face z */
  backWindow: { minX: number; maxX: number; minY: number; maxY: number; innerZ: number; outerZ: number };
  /** Right picture window opening: z/y extent, inner face x and outer face x */
  rightWindow: { minZ: number; maxZ: number; minY: number; maxY: number; innerX: number; outerX: number };
  /** Outdoor volumes behind each window (snow etc. lives only here) */
  outdoorRegions: { back: Classroom3DOutdoorRegion; right: Classroom3DOutdoorRegion };
  /** Exterior ledges where snow can pile up: centre, length along wall, depth, top y */
  /** Tops of outdoor bushes where snow caps can pile up (radius in x / z, top y) */
  exteriorSnowCaps: Array<{
    parent: THREE.Group;
    x: number;
    topY: number;
    z: number;
    radiusX: number;
    radiusZ: number;
  }>;
  exteriorLedges: Array<{
    parent: THREE.Group;
    x: number;
    z: number;
    topY: number;
    length: number;
    depth: number;
    /** 'x' = ledge runs along X (back wall), 'z' = along Z (right wall) */
    axis: 'x' | 'z';
  }>;
}

export const CLASSROOM_3D_BACK_WINDOW = {
  minX: 2.12,
  maxX: 3.72,
  minY: 1.12,
  maxY: 2.3,
} as const;

export interface Classroom3DEnvironmentRig {
  root: THREE.Group;
  doorLeafPivot: THREE.Group;
  syncOrbMesh: THREE.Mesh;
  repairLampMesh: THREE.Mesh;
  interactiveMeshes: THREE.Object3D[];
  skinAnchors: Classroom3DSkinAnchors;
  updateCutaway(cameraPos: THREE.Vector3, forceEnclosed?: boolean): void;
  updateLighting(lighting: ResolvedClassroomLighting): void;
  /** Swap window scenery to the snowy winter landscape (used by festive skins). */
  setSnowyScenery(snowy: boolean): void;
  dispose(): void;
}

function tagInteractive(
  group: THREE.Object3D,
  spec: Classroom3DFurnitureSpec,
  bucket: THREE.Object3D[],
) {
  if (!spec.actionState) return;
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.userData.propId = spec.id;
      child.userData.actionState = spec.actionState;
      bucket.push(child);
    }
  });
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  radius = 0.015,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const geo =
    radius > 0
      ? new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, Math.min(w, h, d) * 0.4))
      : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function createSunbeamGradientTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, 'rgba(255, 244, 206, 0.0)');
    grad.addColorStop(0.14, 'rgba(255, 240, 194, 0.42)');
    grad.addColorStop(0.55, 'rgba(255, 232, 174, 0.16)');
    grad.addColorStop(1.0, 'rgba(255, 232, 174, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 256);

    // Soft horizontal falloff so beam edges never show sharp quads
    ctx.globalCompositeOperation = 'destination-in';
    const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
    hGrad.addColorStop(0.0, 'rgba(255,255,255,0)');
    hGrad.addColorStop(0.25, 'rgba(255,255,255,1)');
    hGrad.addColorStop(0.75, 'rgba(255,255,255,1)');
    hGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, 128, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addPottedPlant(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  potMat: THREE.Material,
  leafMat: THREE.Material,
  scale = 1.0,
  castShadow = true,
) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.065, 0.14, 14), potMat);
  pot.position.y = 0.07;
  pot.castShadow = castShadow;
  pot.receiveShadow = true;
  g.add(pot);

  const leafOffsets: Array<[number, number, number, number, number]> = [
    [0, 0.21, 0, 0.075, 0],
    [-0.065, 0.18, 0.03, 0.06, 0.4],
    [0.068, 0.19, -0.02, 0.062, -0.35],
    [0.015, 0.17, 0.065, 0.055, 0.2],
    [-0.03, 0.18, -0.06, 0.056, -0.25],
  ];
  for (const [lx, ly, lz, lr, rot] of leafOffsets) {
    const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(lr, 1), leafMat);
    leaf.position.set(lx, ly, lz);
    leaf.rotation.set(rot, rot * 1.4, 0);
    leaf.scale.set(1.15, 0.85, 0.9);
    leaf.castShadow = castShadow;
    leaf.receiveShadow = true;
    g.add(leaf);
  }
}

export function buildClassroom3DEnvironment(): Classroom3DEnvironmentRig {
  const root = new THREE.Group();
  root.name = 'ClassroomEnvironment';
  const interactiveMeshes: THREE.Object3D[] = [];
  const disposables: Array<{ dispose(): void }> = [];

  // Procedural zero-download PBR texture sets
  const woodPbr = createWoodFloorPbr();
  const wallTilePbr = createBlueTileWallPbr();
  const plasterPbr = createWarmPlasterWallPbr();
  const birchPbr = createBirchWoodPbr();
  const slatPbr = createWoodSlatPbr();
  const rugTex = createReadingRugTexture();
  const chalkboardTex = createChalkboardTexture();
  const courtyardTex = createOutdoorCourtyardTexture();
  const sunbeamTex = createSunbeamGradientTexture();
  disposables.push(
    woodPbr,
    wallTilePbr,
    plasterPbr,
    birchPbr,
    slatPbr,
    rugTex,
    chalkboardTex,
    courtyardTex,
    sunbeamTex,
  );

  // Materials calibrated for AgX tone mapping & strong natural sunlight contrast
  const floorMat = new THREE.MeshStandardMaterial({
    map: woodPbr.map,
    roughnessMap: woodPbr.roughnessMap,
    bumpMap: woodPbr.bumpMap,
    bumpScale: 0.014,
    roughness: 0.6,
    metalness: 0.04,
    envMapIntensity: 1.08,
  });
  const tileWallMat = new THREE.MeshStandardMaterial({
    map: wallTilePbr.map,
    roughnessMap: wallTilePbr.roughnessMap,
    bumpMap: wallTilePbr.bumpMap,
    bumpScale: 0.008,
    roughness: 0.62,
    metalness: 0.02,
    envMapIntensity: 0.9,
  });
  const plasterWallMat = new THREE.MeshStandardMaterial({
    map: plasterPbr.map,
    roughnessMap: plasterPbr.roughnessMap,
    bumpMap: plasterPbr.bumpMap,
    bumpScale: 0.005,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.45,
  });
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0xfbf7ef,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });
  const birchWoodMat = new THREE.MeshStandardMaterial({
    map: birchPbr.map,
    roughnessMap: birchPbr.roughnessMap,
    bumpMap: birchPbr.bumpMap,
    bumpScale: 0.009,
    roughness: 0.72,
    metalness: 0.02,
    envMapIntensity: 0.85,
  });
  const slatWallMat = new THREE.MeshStandardMaterial({
    map: slatPbr.map,
    roughnessMap: slatPbr.roughnessMap,
    bumpMap: slatPbr.bumpMap,
    bumpScale: 0.024,
    roughness: 0.76,
    metalness: 0.02,
    envMapIntensity: 0.7,
  });
  const baseboardMat = new THREE.MeshStandardMaterial({
    color: 0x4c96cd,
    roughness: 0.44,
    metalness: 0.04,
  });
  const wallCapMat = new THREE.MeshStandardMaterial({
    color: 0xf7f4ec,
    roughness: 0.46,
  });
  const tableTopMat = new THREE.MeshStandardMaterial({
    color: 0xf8c362,
    map: birchPbr.map,
    roughnessMap: birchPbr.roughnessMap,
    bumpMap: birchPbr.bumpMap,
    bumpScale: 0.008,
    roughness: 0.68,
    metalness: 0.02,
    envMapIntensity: 0.85,
  });
  const tableEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xe36d4a,
    roughness: 0.56,
    metalness: 0.02,
  });
  const whiteTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf8f8f5,
    roughness: 0.38,
    metalness: 0.02,
  });
  const blueTrimMat = new THREE.MeshStandardMaterial({
    color: 0x2b75c4,
    roughness: 0.42,
    metalness: 0.04,
  });
  const skyBlueMat = new THREE.MeshStandardMaterial({
    color: 0x67bde9,
    roughness: 0.44,
  });
  const coralMat = new THREE.MeshStandardMaterial({
    color: 0xe96058,
    roughness: 0.52,
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xf6c343,
    roughness: 0.46,
  });
  const mintMat = new THREE.MeshStandardMaterial({
    color: 0x58c290,
    roughness: 0.52,
  });
  const leafGreenMat = new THREE.MeshStandardMaterial({
    color: 0x53a86b,
    roughness: 0.46,
    metalness: 0.02,
  });
  const terracottaMat = new THREE.MeshStandardMaterial({
    color: 0xd97b59,
    roughness: 0.72,
    metalness: 0.02,
  });
  const corkMat = new THREE.MeshStandardMaterial({
    color: 0xcf9b63,
    roughness: 0.92,
    metalness: 0.0,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xc8d5e2,
    roughness: 0.24,
    metalness: 0.68,
    envMapIntensity: 1.2,
  });
  const darkHallMat = new THREE.MeshStandardMaterial({
    color: 0x1e354d,
    roughness: 0.92,
  });
  const chalkboardMat = new THREE.MeshStandardMaterial({
    map: chalkboardTex.map,
    roughnessMap: chalkboardTex.roughnessMap,
    roughness: 0.9,
    metalness: 0.0,
  });
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: 0xe9f8ff,
    emissive: 0xfff3d0,
    emissiveIntensity: 0.34,
    roughness: 0.14,
    metalness: 0.05,
  });
  const pictureGlassMat = new THREE.MeshStandardMaterial({
    color: 0xdff5ff,
    roughness: 0.08,
    metalness: 0.06,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const pendantGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff9ea,
    emissive: 0xffdf9e,
    emissiveIntensity: 1.35,
    roughness: 0.22,
  });
  const syncOrbMat = new THREE.MeshStandardMaterial({
    color: 0x4fd2ff,
    emissive: 0x20b8ff,
    emissiveIntensity: 0.95,
    roughness: 0.16,
    metalness: 0.05,
  });
  const repairLampMat = new THREE.MeshStandardMaterial({
    color: 0xffb338,
    emissive: 0xff8a1f,
    emissiveIntensity: 0.85,
    roughness: 0.24,
  });
  const rugMat = new THREE.MeshStandardMaterial({
    map: rugTex.map,
    roughnessMap: rugTex.roughnessMap,
    bumpMap: rugTex.bumpMap,
    bumpScale: 0.016,
    roughness: 0.95,
    metalness: 0.0,
  });
  // Window scenery is a painted view: unlit + not tone-mapped so the sky keeps its colours
  // (a lit material washed the view out to white under strong daylight exposure)
  const courtyardMat = new THREE.MeshBasicMaterial({
    map: courtyardTex.map,
    color: 0xf4f4f4,
    toneMapped: false,
    fog: false,
    side: THREE.FrontSide,
  });
  const sunbeamMat = new THREE.MeshBasicMaterial({
    map: sunbeamTex,
    color: 0xffe7aa,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Room dimensions
  const wallH = CLASSROOM_3D_ROOM.wallHeight;
  const wainscotH = 1.04;
  const upperH = wallH - wainscotH;
  const wallThick = 0.16;
  const floorDepth = CLASSROOM_3D_ROOM.frontEdgeZ - CLASSROOM_3D_ROOM.backWallZ;
  const floorCenterZ = (CLASSROOM_3D_ROOM.frontEdgeZ + CLASSROOM_3D_ROOM.backWallZ) / 2;

  // 1. Floor slab & warm diorama skirt plinth
  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(CLASSROOM_3D_ROOM.width, 0.16, floorDepth),
    floorMat,
  );
  floorMesh.position.set(0, -0.08, floorCenterZ);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0xd9b380,
    roughness: 0.72,
  });
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(CLASSROOM_3D_ROOM.width + 0.34, 0.14, floorDepth + 0.34),
    plinthMat,
  );
  plinth.position.set(0, -0.15, floorCenterZ);
  plinth.receiveShadow = true;
  root.add(plinth);

  // Dedicated cutaway groups for the 4 walls + ceiling
  const backWallGroup = new THREE.Group();
  backWallGroup.name = 'ClassroomBackWall';
  root.add(backWallGroup);

  const leftWallGroup = new THREE.Group();
  leftWallGroup.name = 'ClassroomLeftWall';
  root.add(leftWallGroup);

  const rightWallGroup = new THREE.Group();
  rightWallGroup.name = 'ClassroomRightWall';
  root.add(rightWallGroup);

  const frontWallGroup = new THREE.Group();
  frontWallGroup.name = 'ClassroomFrontWall';
  root.add(frontWallGroup);

  const ceilingGroup = new THREE.Group();
  ceilingGroup.name = 'ClassroomCeiling';
  root.add(ceilingGroup);

  // =========================================================================
  // 2. BACK WALL (z = backWallZ = -1.25): Blue tile wainscot + warm plaster +
  //    doorway cutout + chalkboard + clerestory window + festive bunting
  // =========================================================================
  const doorLeftX = CLASSROOM_3D_DOOR.centerX - CLASSROOM_3D_DOOR.width / 2;
  const doorRightX = CLASSROOM_3D_DOOR.centerX + CLASSROOM_3D_DOOR.width / 2;
  const backWallCenterZ = CLASSROOM_3D_ROOM.backWallZ - wallThick / 2;

  const leftSegW = doorLeftX - CLASSROOM_3D_ROOM.floorMinX;
  const rightSegW = CLASSROOM_3D_ROOM.floorMaxX - doorRightX;
  const headerH = wallH - CLASSROOM_3D_DOOR.height;

  // Lower sky-blue tile wainscot (left & right of doorway)
  // castShadow=false on opaque outer wall slabs so custom sunlight from any 360° direction enters cleanly
  addBox(
    backWallGroup,
    leftSegW,
    wainscotH,
    wallThick,
    tileWallMat,
    CLASSROOM_3D_ROOM.floorMinX + leftSegW / 2,
    wainscotH / 2,
    backWallCenterZ,
    0,
    false,
  );
  addBox(
    backWallGroup,
    rightSegW,
    wainscotH,
    wallThick,
    tileWallMat,
    doorRightX + rightSegW / 2,
    wainscotH / 2,
    backWallCenterZ,
    0,
    false,
  );
  // Upper warm cream plaster above wainscot & over doorway
  addBox(
    backWallGroup,
    leftSegW,
    upperH,
    wallThick,
    plasterWallMat,
    CLASSROOM_3D_ROOM.floorMinX + leftSegW / 2,
    wainscotH + upperH / 2,
    backWallCenterZ,
    0,
    false,
  );
  // Right upper plaster is split around the real back-wall window opening
  {
    const bw = CLASSROOM_3D_BACK_WINDOW;
    const leftPierW = bw.minX - doorRightX;
    const rightPierW = CLASSROOM_3D_ROOM.floorMaxX - bw.maxX;
    const openW = bw.maxX - bw.minX;
    addBox(backWallGroup, leftPierW, upperH, wallThick, plasterWallMat,
      doorRightX + leftPierW / 2, wainscotH + upperH / 2, backWallCenterZ, 0, false);
    addBox(backWallGroup, rightPierW, upperH, wallThick, plasterWallMat,
      bw.maxX + rightPierW / 2, wainscotH + upperH / 2, backWallCenterZ, 0, false);
    addBox(backWallGroup, openW, bw.minY - wainscotH, wallThick, plasterWallMat,
      (bw.minX + bw.maxX) / 2, wainscotH + (bw.minY - wainscotH) / 2, backWallCenterZ, 0, false);
    addBox(backWallGroup, openW, wallH - bw.maxY, wallThick, plasterWallMat,
      (bw.minX + bw.maxX) / 2, bw.maxY + (wallH - bw.maxY) / 2, backWallCenterZ, 0, false);
  }
  addBox(
    backWallGroup,
    CLASSROOM_3D_DOOR.width,
    headerH,
    wallThick,
    plasterWallMat,
    CLASSROOM_3D_DOOR.centerX,
    CLASSROOM_3D_DOOR.height + headerH / 2,
    backWallCenterZ,
    0,
    false,
  );

  // Back wall baseboards & warm birch chair rail
  addBox(
    backWallGroup,
    leftSegW,
    0.13,
    0.04,
    baseboardMat,
    CLASSROOM_3D_ROOM.floorMinX + leftSegW / 2,
    0.065,
    CLASSROOM_3D_ROOM.backWallZ + 0.01,
    0.005,
  );
  addBox(
    backWallGroup,
    rightSegW,
    0.13,
    0.04,
    baseboardMat,
    doorRightX + rightSegW / 2,
    0.065,
    CLASSROOM_3D_ROOM.backWallZ + 0.01,
    0.005,
  );
  addBox(
    backWallGroup,
    leftSegW,
    0.055,
    0.045,
    birchWoodMat,
    CLASSROOM_3D_ROOM.floorMinX + leftSegW / 2,
    wainscotH,
    CLASSROOM_3D_ROOM.backWallZ + 0.012,
    0.008,
  );
  addBox(
    backWallGroup,
    rightSegW,
    0.055,
    0.045,
    birchWoodMat,
    doorRightX + rightSegW / 2,
    wainscotH,
    CLASSROOM_3D_ROOM.backWallZ + 0.012,
    0.008,
  );
  // Top crown trim
  addBox(
    backWallGroup,
    CLASSROOM_3D_ROOM.width + 0.32,
    0.07,
    wallThick + 0.06,
    wallCapMat,
    0,
    wallH + 0.035,
    backWallCenterZ,
    0.012,
    false,
  );

  // Chalkboard with birch wood frame & chalk tray
  const boardGroup = new THREE.Group();
  boardGroup.position.set(-1.35, 1.78, CLASSROOM_3D_ROOM.backWallZ + 0.025);
  backWallGroup.add(boardGroup);
  addBox(boardGroup, 1.82, 0.74, 0.042, birchWoodMat, 0, 0, 0, 0.018);
  addBox(boardGroup, 1.66, 0.6, 0.05, chalkboardMat, 0, 0, 0.006, 0.006, false);
  // Chalk ledge & chalk sticks
  addBox(boardGroup, 1.72, 0.035, 0.075, birchWoodMat, 0, -0.37, 0.03, 0.008);
  addBox(boardGroup, 0.12, 0.016, 0.018, whiteTrimMat, -0.38, -0.345, 0.045, 0.004, false);
  addBox(boardGroup, 0.1, 0.016, 0.018, yellowMat, -0.22, -0.345, 0.045, 0.004, false);

  // Back (door) wall window: a real opening with casing, cross mullions, curtains,
  // birch sill inside, stone ledge outside and an outdoor scenery box behind it
  const backWin = CLASSROOM_3D_BACK_WINDOW;
  const backWinW = backWin.maxX - backWin.minX;
  const backWinH = backWin.maxY - backWin.minY;
  const backWinCX = (backWin.minX + backWin.maxX) / 2;
  const backWinCY = (backWin.minY + backWin.maxY) / 2;
  const backWallOuterZ = CLASSROOM_3D_ROOM.backWallZ - wallThick;
  {
    const casingDepth = wallThick + 0.05;
    // Jamb casing (head, sides) & interior architrave frame
    addBox(backWallGroup, backWinW + 0.12, 0.07, casingDepth, whiteTrimMat,
      backWinCX, backWin.maxY - 0.015, backWallCenterZ, 0.01);
    addBox(backWallGroup, 0.07, backWinH, casingDepth, whiteTrimMat,
      backWin.minX + 0.015, backWinCY, backWallCenterZ, 0.01);
    addBox(backWallGroup, 0.07, backWinH, casingDepth, whiteTrimMat,
      backWin.maxX - 0.015, backWinCY, backWallCenterZ, 0.01);
    const archZ = CLASSROOM_3D_ROOM.backWallZ + 0.018;
    addBox(backWallGroup, backWinW + 0.26, 0.09, 0.03, whiteTrimMat,
      backWinCX, backWin.maxY + 0.055, archZ, 0.008, false);
    addBox(backWallGroup, 0.09, backWinH + 0.1, 0.03, whiteTrimMat,
      backWin.minX - 0.055, backWinCY + 0.02, archZ, 0.008, false);
    addBox(backWallGroup, 0.09, backWinH + 0.1, 0.03, whiteTrimMat,
      backWin.maxX + 0.055, backWinCY + 0.02, archZ, 0.008, false);
    // Cross mullions: one vertical bar + a transom at 62% height (4 panes)
    addBox(backWallGroup, 0.05, backWinH, 0.06, whiteTrimMat,
      backWinCX, backWinCY, backWallCenterZ, 0.006);
    addBox(backWallGroup, backWinW, 0.05, 0.06, whiteTrimMat,
      backWinCX, backWin.minY + backWinH * 0.62, backWallCenterZ, 0.006);
    // Clear glass
    const backGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(backWinW - 0.06, backWinH - 0.06),
      pictureGlassMat,
    );
    backGlass.position.set(backWinCX, backWinCY, backWallCenterZ);
    backGlass.castShadow = false;
    backGlass.receiveShadow = false;
    backWallGroup.add(backGlass);
    // Interior birch sill with a little potted plant
    addBox(backWallGroup, backWinW + 0.2, 0.05, 0.2, birchWoodMat,
      backWinCX, backWin.minY - 0.02, CLASSROOM_3D_ROOM.backWallZ + 0.03, 0.012);
    addPottedPlant(backWallGroup, backWin.minX + 0.22, backWin.minY + 0.005,
      CLASSROOM_3D_ROOM.backWallZ + 0.05, terracottaMat, leafGreenMat, 0.62);
    // Exterior stone ledge (snow piles up here in winter skins)
    addBox(backWallGroup, backWinW + 0.14, 0.05, 0.14, whiteTrimMat,
      backWinCX, backWin.minY - 0.03, backWallOuterZ - 0.06, 0.01, false);

    // Curtain rod + soft wavy curtains tied back on both sides
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, backWinW + 0.5, 10),
      birchWoodMat,
    );
    rod.rotation.z = Math.PI / 2;
    rod.position.set(backWinCX, backWin.maxY + 0.16, CLASSROOM_3D_ROOM.backWallZ + 0.09);
    backWallGroup.add(rod);
    for (const end of [-1, 1]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), birchWoodMat);
      knob.position.set(backWinCX + end * (backWinW / 2 + 0.25), backWin.maxY + 0.16,
        CLASSROOM_3D_ROOM.backWallZ + 0.09);
      backWallGroup.add(knob);
    }
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0xf6b5a8,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const curtainH = backWinH + 0.28;
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(0.3, curtainH, 14, 10);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i += 1) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        // Gentle folds + pinch toward the tie-back at 35% height
        const tie = 1 - Math.exp(-Math.pow((py + curtainH * 0.15) / 0.18, 2)) * 0.45;
        pos.setX(i, px * tie);
        pos.setZ(i, Math.sin((px / 0.3) * Math.PI * 4) * 0.018);
      }
      geo.computeVertexNormals();
      const curtain = new THREE.Mesh(geo, curtainMat);
      const cx = side < 0 ? backWin.minX - 0.07 : backWin.maxX + 0.07;
      curtain.position.set(cx, backWinCY + 0.02, CLASSROOM_3D_ROOM.backWallZ + 0.07);
      curtain.castShadow = false;
      backWallGroup.add(curtain);
      const tieBack = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 14), yellowMat);
      tieBack.position.set(cx, backWinCY - curtainH * 0.15 + 0.02, CLASSROOM_3D_ROOM.backWallZ + 0.075);
      backWallGroup.add(tieBack);
    }
  }

  // Outdoor scenery box behind the back window (back plane + sky ceiling facing down)
  const backOutdoorRegion: Classroom3DOutdoorRegion = {
    minX: backWinCX - 1.8,
    maxX: backWinCX + 1.8,
    minY: 0.0,
    maxY: 2.5,
    minZ: backWallOuterZ - 0.72,
    maxZ: backWallOuterZ - 0.04,
  };
  const backBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(backOutdoorRegion.maxX - backOutdoorRegion.minX, 2.5),
    courtyardMat,
  );
  backBackdrop.position.set(backWinCX, 1.25, backOutdoorRegion.minZ - 0.02);
  backBackdrop.castShadow = false;
  backBackdrop.receiveShadow = false;
  backWallGroup.add(backBackdrop);
  const outdoorSkyCapMat = new THREE.MeshBasicMaterial({ color: 0x72b8ef, fog: false, toneMapped: false });
  const backSkyCap = new THREE.Mesh(
    new THREE.PlaneGeometry(backOutdoorRegion.maxX - backOutdoorRegion.minX, 0.76),
    outdoorSkyCapMat,
  );
  backSkyCap.rotation.x = Math.PI / 2;
  backSkyCap.position.set(backWinCX, 2.5, backWallOuterZ - 0.38);
  backWallGroup.add(backSkyCap);

  // Two warm indoor wall sconces high on the back wall (visible in Overview & Roam!)
  for (const [sconceX, sconceY] of [[-2.48, 2.1], [1.7, 1.74]] as const) {
    const bwSconce = new THREE.Group();
    bwSconce.position.set(sconceX, sconceY, CLASSROOM_3D_ROOM.backWallZ + 0.08);
    backWallGroup.add(bwSconce);
    addBox(bwSconce, 0.1, 0.14, 0.03, birchWoodMat, 0, 0, -0.06, 0.008, false);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.08, 8), metalMat);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(0, -0.02, -0.02);
    bwSconce.add(arm);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.115, 0.13, 18, 1, true), pendantGlowMat);
    shade.position.set(0, 0.04, 0.03);
    bwSconce.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 12), pendantGlowMat);
    bulb.position.set(0, 0.02, 0.03);
    bwSconce.add(bulb);
  }

  // Cozy tall standing floor lamp in front-left reading corner (synced with collider spec)
  {
    const lampSpec = CLASSROOM_3D_FURNITURE.find((s) => s.id === 'reading-floor-lamp');
    const lampX = lampSpec ? (lampSpec.minX + lampSpec.maxX) / 2 : -3.68;
    const lampZ = lampSpec ? (lampSpec.minZ + lampSpec.maxZ) / 2 : 1.62;
    const lampGroup = new THREE.Group();
    lampGroup.name = 'reading-floor-lamp';
    lampGroup.position.set(lampX, 0, lampZ);
    root.add(lampGroup);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.035, 18), birchWoodMat);
    base.position.y = 0.018;
    base.castShadow = true;
    base.receiveShadow = true;
    lampGroup.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.48, 12), birchWoodMat);
    pole.position.y = 0.76;
    pole.castShadow = true;
    lampGroup.add(pole);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.21, 0.24, 22), pendantGlowMat);
    shade.position.y = 1.54;
    shade.castShadow = false;
    lampGroup.add(shade);
  }

  // Cheerful pastel pennant bunting high above the doorway
  const pennantMats = [coralMat, yellowMat, skyBlueMat, mintMat];
  for (let i = 0; i < 7; i += 1) {
    const px = 0.28 + i * 0.28;
    const sag = Math.sin((i / 6) * Math.PI) * 0.08;
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.15, 3), pennantMats[i % 4]);
    flag.rotation.z = Math.PI;
    flag.position.set(px, 2.34 - sag, CLASSROOM_3D_ROOM.backWallZ + 0.05);
    backWallGroup.add(flag);
  }

  // Entrance door with real hinge pivot & cozy dark hallway backing
  const doorGroup = new THREE.Group();
  doorGroup.name = 'entrance-door';
  doorGroup.position.set(CLASSROOM_3D_DOOR.centerX, 0, CLASSROOM_3D_ROOM.backWallZ);
  backWallGroup.add(doorGroup);

  addBox(
    doorGroup,
    CLASSROOM_3D_DOOR.width + 0.08,
    CLASSROOM_3D_DOOR.height + 0.06,
    0.42,
    darkHallMat,
    0,
    (CLASSROOM_3D_DOOR.height + 0.06) / 2,
    -0.34,
    0,
  );
  addBox(
    doorGroup,
    0.08,
    CLASSROOM_3D_DOOR.height + 0.06,
    0.22,
    whiteTrimMat,
    -CLASSROOM_3D_DOOR.width / 2 - 0.02,
    (CLASSROOM_3D_DOOR.height + 0.06) / 2,
    -0.04,
    0.012,
  );
  addBox(
    doorGroup,
    0.08,
    CLASSROOM_3D_DOOR.height + 0.06,
    0.22,
    whiteTrimMat,
    CLASSROOM_3D_DOOR.width / 2 + 0.02,
    (CLASSROOM_3D_DOOR.height + 0.06) / 2,
    -0.04,
    0.012,
  );
  addBox(
    doorGroup,
    CLASSROOM_3D_DOOR.width + 0.18,
    0.09,
    0.24,
    whiteTrimMat,
    0,
    CLASSROOM_3D_DOOR.height + 0.045,
    -0.04,
    0.016,
  );

  const doorLeafPivot = new THREE.Group();
  doorLeafPivot.name = 'EntranceDoorLeafPivot';
  doorLeafPivot.position.set(-CLASSROOM_3D_DOOR.width / 2 + 0.02, 0, -0.04);
  doorGroup.add(doorLeafPivot);

  const leafW = CLASSROOM_3D_DOOR.width - 0.04;
  const leafH = CLASSROOM_3D_DOOR.height - 0.02;
  addBox(doorLeafPivot, leafW, leafH, 0.06, skyBlueMat, leafW / 2, leafH / 2, 0, 0.015);
  addBox(
    doorLeafPivot,
    leafW - 0.14,
    leafH * 0.36,
    0.072,
    whiteTrimMat,
    leafW / 2,
    leafH * 0.72,
    0,
    0.014,
  );
  const porthole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 0.085, 18),
    windowGlassMat,
  );
  porthole.rotation.x = Math.PI / 2;
  porthole.position.set(leafW / 2, leafH * 0.72, 0);
  doorLeafPivot.add(porthole);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), yellowMat);
  knob.position.set(leafW - 0.11, leafH * 0.45, 0.05);
  doorLeafPivot.add(knob);

  // =========================================================================
  // 3. LEFT WALL (x = floorMinX = -4.0): Full-height cozy reading corner wall
  //    with wood slat accent panel, framed pastel art, and warm reading sconce
  // =========================================================================
  const leftWallCenterX = CLASSROOM_3D_ROOM.floorMinX - wallThick / 2;
  addBox(
    leftWallGroup,
    wallThick,
    wainscotH,
    floorDepth + wallThick * 2,
    tileWallMat,
    leftWallCenterX,
    wainscotH / 2,
    floorCenterZ,
    0,
    false,
  );
  addBox(
    leftWallGroup,
    wallThick,
    upperH,
    floorDepth + wallThick * 2,
    plasterWallMat,
    leftWallCenterX,
    wainscotH + upperH / 2,
    floorCenterZ,
    0,
    false,
  );
  addBox(
    leftWallGroup,
    0.04,
    0.13,
    floorDepth,
    baseboardMat,
    CLASSROOM_3D_ROOM.floorMinX + 0.01,
    0.065,
    floorCenterZ,
    0.005,
  );
  addBox(
    leftWallGroup,
    0.045,
    0.055,
    floorDepth,
    birchWoodMat,
    CLASSROOM_3D_ROOM.floorMinX + 0.012,
    wainscotH,
    floorCenterZ,
    0.008,
  );
  addBox(
    leftWallGroup,
    wallThick + 0.06,
    0.07,
    floorDepth + wallThick * 2 + 0.04,
    wallCapMat,
    leftWallCenterX,
    wallH + 0.035,
    floorCenterZ,
    0.012,
    false,
  );

  // Vertical wood-slat accent panel behind the reading rug
  addBox(
    leftWallGroup,
    0.032,
    1.32,
    1.95,
    slatWallMat,
    CLASSROOM_3D_ROOM.floorMinX + 0.016,
    1.76,
    0.42,
    0.006,
  );
  // 3 framed geometric kindergarten art prints mounted over the slats
  const artConfigs: Array<{ z: number; accent: THREE.Material }> = [
    { z: -0.18, accent: coralMat },
    { z: 0.42, accent: yellowMat },
    { z: 1.02, accent: skyBlueMat },
  ];
  for (const art of artConfigs) {
    const fg = new THREE.Group();
    fg.position.set(CLASSROOM_3D_ROOM.floorMinX + 0.045, 1.78, art.z);
    leftWallGroup.add(fg);
    addBox(fg, 0.025, 0.46, 0.38, birchWoodMat, 0, 0, 0, 0.008);
    addBox(fg, 0.028, 0.38, 0.3, whiteTrimMat, 0.004, 0, 0, 0.004, false);
    addBox(fg, 0.03, 0.16, 0.16, art.accent, 0.007, 0.04, 0, 0.01, false);
    addBox(fg, 0.03, 0.06, 0.18, mintMat, 0.007, -0.09, 0, 0.005, false);
  }
  // Cozy warm reading sconce near front-left reading corner
  const sconceGroup = new THREE.Group();
  sconceGroup.position.set(CLASSROOM_3D_ROOM.floorMinX + 0.08, 1.74, 1.76);
  leftWallGroup.add(sconceGroup);
  addBox(sconceGroup, 0.03, 0.14, 0.1, birchWoodMat, -0.06, 0, 0, 0.008);
  const sconceGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 14), pendantGlowMat);
  sconceGlobe.position.set(0.04, 0.03, 0);
  sconceGroup.add(sconceGlobe);

  // =========================================================================
  // 4. RIGHT WALL (x = floorMaxX = +4.0): Full-height sunlit picture window
  //    wall with real open cutout so afternoon sun streams across the floor,
  //    plus birch sill, potted plants, outdoor courtyard garden & sunbeams
  // =========================================================================
  const rightWallCenterX = CLASSROOM_3D_ROOM.floorMaxX + wallThick / 2;
  const winMinZ = -0.44;
  const winMaxZ = 1.88;
  const winW = winMaxZ - winMinZ; // 2.32 m
  const winCenterZ = (winMinZ + winMaxZ) / 2; // +0.72 m
  const winMinY = 0.56;
  const winMaxY = 2.36;
  const winH = winMaxY - winMinY; // 1.80 m
  const winCenterY = (winMinY + winMaxY) / 2;

  const backPierMinZ = CLASSROOM_3D_ROOM.backWallZ - wallThick;
  const backPierD = winMinZ - backPierMinZ;
  const frontPierMaxZ = CLASSROOM_3D_ROOM.frontEdgeZ + wallThick;
  const frontPierD = frontPierMaxZ - winMaxZ;

  // Back pier (full height, tile wainscot + plaster upper)
  addBox(
    rightWallGroup,
    wallThick,
    wainscotH,
    backPierD,
    tileWallMat,
    rightWallCenterX,
    wainscotH / 2,
    backPierMinZ + backPierD / 2,
    0,
  );
  addBox(
    rightWallGroup,
    wallThick,
    upperH,
    backPierD,
    plasterWallMat,
    rightWallCenterX,
    wainscotH + upperH / 2,
    backPierMinZ + backPierD / 2,
    0,
  );

  // Front pier (full height, tile wainscot + plaster upper)
  addBox(
    rightWallGroup,
    wallThick,
    wainscotH,
    frontPierD,
    tileWallMat,
    rightWallCenterX,
    wainscotH / 2,
    winMaxZ + frontPierD / 2,
    0,
  );
  addBox(
    rightWallGroup,
    wallThick,
    upperH,
    frontPierD,
    plasterWallMat,
    rightWallCenterX,
    wainscotH + upperH / 2,
    winMaxZ + frontPierD / 2,
    0,
  );

  // Under-window knee wall (tiled wainscot) & top lintel (warm plaster)
  addBox(
    rightWallGroup,
    wallThick,
    winMinY,
    winW,
    tileWallMat,
    rightWallCenterX,
    winMinY / 2,
    winCenterZ,
    0,
  );
  addBox(
    rightWallGroup,
    wallThick,
    wallH - winMaxY,
    winW,
    plasterWallMat,
    rightWallCenterX,
    winMaxY + (wallH - winMaxY) / 2,
    winCenterZ,
    0,
  );

  // Baseboard & crown cap on right wall
  addBox(
    rightWallGroup,
    0.04,
    0.13,
    floorDepth,
    baseboardMat,
    CLASSROOM_3D_ROOM.floorMaxX - 0.01,
    0.065,
    floorCenterZ,
    0.005,
  );
  addBox(
    rightWallGroup,
    wallThick + 0.06,
    0.07,
    floorDepth + wallThick * 2 + 0.04,
    wallCapMat,
    rightWallCenterX,
    wallH + 0.035,
    floorCenterZ,
    0.012,
    false,
  );

  // Picture window casing, mullions (cast crisp sunlit shadows!) & birch wood sill
  addBox(
    rightWallGroup,
    0.2,
    0.065,
    winW + 0.14,
    whiteTrimMat,
    rightWallCenterX,
    winMaxY - 0.02,
    winCenterZ,
    0.01,
  );
  addBox(
    rightWallGroup,
    0.2,
    winH,
    0.065,
    whiteTrimMat,
    rightWallCenterX,
    winCenterY,
    winMinZ + 0.025,
    0.01,
  );
  addBox(
    rightWallGroup,
    0.2,
    winH,
    0.065,
    whiteTrimMat,
    rightWallCenterX,
    winCenterY,
    winMaxZ - 0.025,
    0.01,
  );
  // Two vertical mullions + one horizontal transom bar (6.5cm) for unmistakable floor sunpane shadows
  addBox(
    rightWallGroup,
    0.09,
    winH,
    0.065,
    whiteTrimMat,
    rightWallCenterX,
    winCenterY,
    winMinZ + winW / 3,
    0.006,
  );
  addBox(
    rightWallGroup,
    0.09,
    winH,
    0.065,
    whiteTrimMat,
    rightWallCenterX,
    winCenterY,
    winMinZ + (winW * 2) / 3,
    0.006,
  );
  addBox(
    rightWallGroup,
    0.09,
    0.065,
    winW,
    whiteTrimMat,
    rightWallCenterX,
    winMinY + winH * 0.58,
    winCenterZ,
    0.006,
  );

  // Clear low-opacity window glass (castShadow=false so sunlight floods in unhindered)
  const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(winW - 0.08, winH - 0.08), pictureGlassMat);
  glassPane.rotation.y = -Math.PI / 2;
  glassPane.position.set(rightWallCenterX, winCenterY, winCenterZ);
  glassPane.castShadow = false;
  glassPane.receiveShadow = false;
  rightWallGroup.add(glassPane);

  // Warm birch wood window sill & potted classroom plants
  addBox(
    rightWallGroup,
    0.26,
    0.055,
    winW + 0.16,
    birchWoodMat,
    CLASSROOM_3D_ROOM.floorMaxX + 0.04,
    winMinY - 0.01,
    winCenterZ,
    0.012,
  );
  addPottedPlant(
    rightWallGroup,
    CLASSROOM_3D_ROOM.floorMaxX - 0.01,
    winMinY + 0.018,
    winMinZ + 0.24,
    terracottaMat,
    leafGreenMat,
    0.85,
  );
  addPottedPlant(
    rightWallGroup,
    CLASSROOM_3D_ROOM.floorMaxX - 0.01,
    winMinY + 0.018,
    winMaxZ - 0.24,
    whiteTrimMat,
    leafGreenMat,
    0.78,
  );

  // Exterior sunlit courtyard backdrop & garden planter visible through the picture window
  const courtyardBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.1), courtyardMat);
  courtyardBackdrop.rotation.y = -Math.PI / 2;
  courtyardBackdrop.position.set(CLASSROOM_3D_ROOM.floorMaxX + 1.05, 1.48, winCenterZ);
  courtyardBackdrop.castShadow = false;
  courtyardBackdrop.receiveShadow = false;
  rightWallGroup.add(courtyardBackdrop);

  // Exterior planter box just outside the window sill
  addBox(
    rightWallGroup,
    0.26,
    0.22,
    winW - 0.1,
    whiteTrimMat,
    CLASSROOM_3D_ROOM.floorMaxX + 0.34,
    winMinY - 0.09,
    winCenterZ,
    0.015,
    false,
    false,
  );
  const bushSnowCaps: Classroom3DSkinAnchors['exteriorSnowCaps'] = [];
  for (let b = 0; b < 5; b += 1) {
    const bushR = 0.14 + (b % 2) * 0.03;
    bushSnowCaps.push({
      parent: rightWallGroup,
      x: CLASSROOM_3D_ROOM.floorMaxX + 0.35,
      topY: winMinY + 0.08 + (b % 2) * 0.03 + bushR * 1.05 * 0.86,
      z: winMinZ + 0.26 + b * 0.39,
      radiusX: bushR * 0.9 * 0.82,
      radiusZ: bushR * 1.15 * 0.82,
    });
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(bushR, 1), leafGreenMat);
    bush.position.set(
      CLASSROOM_3D_ROOM.floorMaxX + 0.35,
      winMinY + 0.08 + (b % 2) * 0.03,
      winMinZ + 0.26 + b * 0.39,
    );
    bush.scale.set(0.9, 1.05, 1.15);
    bush.castShadow = false;
    rightWallGroup.add(bush);
  }

  const rightOutdoorRegion: Classroom3DOutdoorRegion = {
    minX: CLASSROOM_3D_ROOM.floorMaxX + wallThick + 0.04,
    maxX: CLASSROOM_3D_ROOM.floorMaxX + 1.0,
    minY: 0.0,
    maxY: 3.0,
    minZ: winMinZ - 0.4,
    maxZ: winMaxZ + 0.4,
  };

  // Soft diagonal sunlit shafts streaming from the right picture window onto the floorboards
  const sunbeamMeshes: THREE.Mesh[] = [];
  for (const beamZ of [0.08, 0.72, 1.34]) {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 3.1), sunbeamMat);
    beam.position.set(2.35, 1.08, beamZ);
    beam.rotation.set(0.06, -0.14, -0.84);
    beam.renderOrder = 2;
    rightWallGroup.add(beam);
    sunbeamMeshes.push(beam);
  }

  // Invisible shadow-only roof caster: completely transparent to camera in Overview,
  // yet casts real interior roof shade into the sun shadow map so sunlight only pours
  // dramatically through the right picture window cutout (creating vivid sunlit floor pools!)
  const shadowOnlyMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shadowRoofCaster = new THREE.Mesh(
    new THREE.BoxGeometry(
      CLASSROOM_3D_ROOM.width + wallThick * 2 + 0.2,
      0.12,
      floorDepth + wallThick * 2 + 0.2,
    ),
    shadowOnlyMat,
  );
  shadowRoofCaster.name = "ClassroomShadowOnlyRoof";
  shadowRoofCaster.position.set(0, wallH + 0.06, floorCenterZ);
  shadowRoofCaster.castShadow = true;
  shadowRoofCaster.receiveShadow = false;
  shadowRoofCaster.renderOrder = -1;
  root.add(shadowRoofCaster);

  // =========================================================================
  // 5. FRONT WALL (z = frontEdgeZ = +2.25): 4th enclosed wall!
  //    Auto-hidden during exterior overview, visible inside Roam / Follow
  //    (castShadow = false so shadows never pop when toggling visibility)
  // =========================================================================
  const frontWallCenterZ = CLASSROOM_3D_ROOM.frontEdgeZ + wallThick / 2;
  addBox(
    frontWallGroup,
    CLASSROOM_3D_ROOM.width + wallThick * 2,
    wainscotH,
    wallThick,
    tileWallMat,
    0,
    wainscotH / 2,
    frontWallCenterZ,
    0,
    false,
    true,
  );
  addBox(
    frontWallGroup,
    CLASSROOM_3D_ROOM.width + wallThick * 2,
    upperH,
    wallThick,
    plasterWallMat,
    0,
    wainscotH + upperH / 2,
    frontWallCenterZ,
    0,
    false,
    true,
  );
  addBox(
    frontWallGroup,
    CLASSROOM_3D_ROOM.width,
    0.13,
    0.04,
    baseboardMat,
    0,
    0.065,
    CLASSROOM_3D_ROOM.frontEdgeZ - 0.01,
    0.005,
    false,
    true,
  );
  addBox(
    frontWallGroup,
    CLASSROOM_3D_ROOM.width,
    0.055,
    0.045,
    birchWoodMat,
    0,
    wainscotH,
    CLASSROOM_3D_ROOM.frontEdgeZ - 0.012,
    0.008,
    false,
    true,
  );
  addBox(
    frontWallGroup,
    CLASSROOM_3D_ROOM.width + 0.32,
    0.07,
    wallThick + 0.06,
    wallCapMat,
    0,
    wallH + 0.035,
    frontWallCenterZ,
    0.012,
    false,
    true,
  );

  // Front wall interior decor (high enough above floor so zero agent/roamer overlap):
  // Center wooden display shelf + cute potted plants & storybooks
  addBox(
    frontWallGroup,
    2.4,
    0.055,
    0.16,
    birchWoodMat,
    0,
    1.42,
    CLASSROOM_3D_ROOM.frontEdgeZ - 0.08,
    0.01,
    false,
    true,
  );
  addPottedPlant(
    frontWallGroup,
    -0.88,
    1.45,
    CLASSROOM_3D_ROOM.frontEdgeZ - 0.09,
    terracottaMat,
    leafGreenMat,
    0.76,
    false,
  );
  addPottedPlant(
    frontWallGroup,
    0.88,
    1.45,
    CLASSROOM_3D_ROOM.frontEdgeZ - 0.09,
    skyBlueMat,
    leafGreenMat,
    0.72,
    false,
  );
  const shelfBooks = [coralMat, yellowMat, blueTrimMat, mintMat, skyBlueMat];
  for (let b = 0; b < 5; b += 1) {
    addBox(
      frontWallGroup,
      0.065,
      0.18 + (b % 2) * 0.03,
      0.12,
      shelfBooks[b],
      -0.2 + b * 0.085,
      1.54,
      CLASSROOM_3D_ROOM.frontEdgeZ - 0.08,
      0.008,
      false,
      true,
    );
  }
  // Round kindergarten wall clock centered above front shelf
  const clockRim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 24), birchWoodMat);
  clockRim.rotation.x = Math.PI / 2;
  clockRim.position.set(0, 2.04, CLASSROOM_3D_ROOM.frontEdgeZ - 0.02);
  frontWallGroup.add(clockRim);
  const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.046, 24), whiteTrimMat);
  clockFace.rotation.x = Math.PI / 2;
  clockFace.position.set(0, 2.04, CLASSROOM_3D_ROOM.frontEdgeZ - 0.024);
  frontWallGroup.add(clockFace);
  addBox(frontWallGroup, 0.018, 0.09, 0.015, blueTrimMat, 0, 2.075, CLASSROOM_3D_ROOM.frontEdgeZ - 0.05, 0.004, false, false);
  addBox(frontWallGroup, 0.075, 0.018, 0.015, coralMat, 0.032, 2.04, CLASSROOM_3D_ROOM.frontEdgeZ - 0.05, 0.004, false, false);

  // Two student artwork corkboards flanking the front shelf
  for (const boardX of [-2.35, 2.35]) {
    const cg = new THREE.Group();
    cg.position.set(boardX, 1.72, CLASSROOM_3D_ROOM.frontEdgeZ - 0.025);
    frontWallGroup.add(cg);
    addBox(cg, 1.24, 0.72, 0.035, birchWoodMat, 0, 0, 0, 0.014, false, true);
    addBox(cg, 1.12, 0.6, 0.04, corkMat, 0, 0, -0.005, 0.006, false, true);
    // Pinned colorful kid drawings
    addBox(cg, 0.28, 0.34, 0.01, whiteTrimMat, -0.32, 0.04, -0.028, 0.002, false, false);
    addBox(cg, 0.24, 0.28, 0.01, yellowMat, 0.02, -0.04, -0.028, 0.002, false, false);
    addBox(cg, 0.28, 0.32, 0.01, skyBlueMat, 0.34, 0.05, -0.028, 0.002, false, false);
  }

  // =========================================================================
  // 6. CEILING WITH EXPOSED BIRCH BEAMS & WARM PENDANT GLOBES
  //    Visible whenever inside the room looking up; auto-hidden in overview
  // =========================================================================
  addBox(
    ceilingGroup,
    CLASSROOM_3D_ROOM.width + wallThick * 2,
    0.08,
    floorDepth + wallThick * 2,
    ceilingMat,
    0,
    wallH + 0.04,
    floorCenterZ,
    0,
    false,
    true,
  );
  for (const beamX of [-2.85, -0.95, 0.95, 2.85]) {
    addBox(
      ceilingGroup,
      0.13,
      0.14,
      floorDepth + 0.06,
      birchWoodMat,
      beamX,
      wallH - 0.06,
      floorCenterZ,
      0.01,
      false,
      true,
    );
  }
  // Two cozy warm ceiling pendant globes
  for (const [px, pz] of [
    [-1.7, 0.48],
    [1.55, 0.48],
  ]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8), metalMat);
    cord.position.set(px, wallH - 0.14, pz);
    ceilingGroup.add(cord);
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.04, 14), birchWoodMat);
    canopy.position.set(px, wallH - 0.03, pz);
    ceilingGroup.add(canopy);
    const shade = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), pendantGlowMat);
    shade.position.set(px, wallH - 0.3, pz);
    ceilingGroup.add(shade);
  }

  // =========================================================================
  // 7. Build the 8 classroom furniture specs matching exact collider coordinates
  // =========================================================================
  const specById = new Map(CLASSROOM_3D_FURNITURE.map((s) => [s.id, s]));

  // 7.1 Reading Bookshelf
  const shelfSpec = specById.get('reading-bookshelf')!;
  {
    const g = new THREE.Group();
    g.name = shelfSpec.id;
    const cx = (shelfSpec.minX + shelfSpec.maxX) / 2;
    const cz = (shelfSpec.minZ + shelfSpec.maxZ) / 2;
    const w = shelfSpec.maxX - shelfSpec.minX;
    const d = shelfSpec.maxZ - shelfSpec.minZ;
    const h = shelfSpec.topY;
    g.position.set(cx, 0, cz);
    root.add(g);

    addBox(g, w, 0.14, d, blueTrimMat, 0, 0.07, 0, 0.02);
    addBox(g, w, h - 0.14, 0.08, birchWoodMat, 0, 0.14 + (h - 0.14) / 2, -d / 2 + 0.04, 0.02);
    addBox(g, 0.09, h - 0.14, d, whiteTrimMat, -w / 2 + 0.045, 0.14 + (h - 0.14) / 2, 0, 0.02);
    addBox(g, 0.09, h - 0.14, d, whiteTrimMat, w / 2 - 0.045, 0.14 + (h - 0.14) / 2, 0, 0.02);
    addBox(g, w, 0.09, d, birchWoodMat, 0, h - 0.045, 0, 0.025);
    addBox(g, w - 0.14, 0.05, d - 0.06, skyBlueMat, 0, 0.44, 0.01, 0.01);

    const bookMats = [blueTrimMat, skyBlueMat, coralMat, yellowMat, mintMat];
    for (let i = 0; i < 10; i += 1) {
      const bx = -w / 2 + 0.17 + i * 0.125;
      const bh = 0.24 + (i % 3) * 0.03;
      const book = addBox(
        g,
        0.085,
        bh,
        d * 0.62,
        bookMats[i % bookMats.length],
        bx,
        0.47 + bh / 2,
        0.02,
        0.01,
      );
      if (i === 7) book.rotation.z = -0.18;
    }
    // Cute plant on top corner of bookshelf
    addPottedPlant(g, -w / 2 + 0.2, h, 0, terracottaMat, leafGreenMat, 0.8);
    tagInteractive(g, shelfSpec, interactiveMeshes);
  }

  // 7.2 Reading Book Bin
  const bookBinSpec = specById.get('reading-book-bin')!;
  {
    const g = new THREE.Group();
    g.name = bookBinSpec.id;
    const cx = (bookBinSpec.minX + bookBinSpec.maxX) / 2;
    const cz = (bookBinSpec.minZ + bookBinSpec.maxZ) / 2;
    const w = bookBinSpec.maxX - bookBinSpec.minX;
    const d = bookBinSpec.maxZ - bookBinSpec.minZ;
    const h = bookBinSpec.topY;
    g.position.set(cx, 0, cz);
    root.add(g);

    addBox(g, w, h, d, coralMat, 0, h / 2, 0, 0.03);
    addBox(g, w * 0.65, h * 0.45, 0.03, yellowMat, 0, h * 0.36, d / 2 + 0.005, 0.01);
    addBox(g, 0.14, 0.16, 0.24, blueTrimMat, -0.16, h + 0.04, -0.02, 0.012);
    addBox(g, 0.14, 0.19, 0.24, yellowMat, 0.04, h + 0.05, -0.02, 0.012);
    addBox(g, 0.13, 0.15, 0.22, skyBlueMat, 0.2, h + 0.035, 0.01, 0.012);
    tagInteractive(g, bookBinSpec, interactiveMeshes);
  }

  // 7.3 Reading Rug
  const rugSpec = specById.get('reading-rug')!;
  {
    const cx = (rugSpec.minX + rugSpec.maxX) / 2;
    const cz = (rugSpec.minZ + rugSpec.maxZ) / 2;
    const w = rugSpec.maxX - rugSpec.minX;
    const d = rugSpec.maxZ - rugSpec.minZ;
    const rug = addBox(root, w, rugSpec.topY, d, rugMat, cx, rugSpec.topY / 2, cz, 0.008, false, true);
    tagInteractive(rug, rugSpec, interactiveMeshes);
  }

  // Helper for Writing & Block tables (birch wood grain tabletops + rounded painted legs)
  const buildKindergartenTable = (spec: Classroom3DFurnitureSpec) => {
    const g = new THREE.Group();
    g.name = spec.id;
    const cx = (spec.minX + spec.maxX) / 2;
    const cz = (spec.minZ + spec.maxZ) / 2;
    const w = spec.maxX - spec.minX;
    const d = spec.maxZ - spec.minZ;
    const h = spec.topY;
    g.position.set(cx, 0, cz);
    root.add(g);

    addBox(g, w, 0.075, d, tableTopMat, 0, h - 0.0375, 0, 0.025);
    addBox(g, w - 0.06, 0.045, d - 0.06, tableEdgeMat, 0, h - 0.088, 0, 0.015);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.042, 0.038, h - 0.08, 12),
          tableEdgeMat,
        );
        leg.position.set(sx * (w / 2 - 0.12), (h - 0.08) / 2, sz * (d / 2 - 0.1));
        leg.castShadow = true;
        leg.receiveShadow = true;
        g.add(leg);
      }
    }
    return { g, h };
  };

  // 7.4 Writing Table + drawing paper + 3 crayons
  const writingSpec = specById.get('writing-table')!;
  {
    const { g, h } = buildKindergartenTable(writingSpec);
    addBox(g, 0.48, 0.01, 0.34, whiteTrimMat, -0.1, h + 0.005, 0, 0.003);
    const crayonMats = [mintMat, yellowMat, coralMat];
    crayonMats.forEach((mat, idx) => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 10), mat);
      c.rotation.x = Math.PI / 2;
      c.position.set(0.32 + idx * 0.075, h + 0.016, 0.01);
      c.castShadow = true;
      g.add(c);
    });
    tagInteractive(g, writingSpec, interactiveMeshes);
  }

  // 7.5 Block Table + colorful geometric blocks
  const blockSpec = specById.get('block-table')!;
  {
    const { g, h } = buildKindergartenTable(blockSpec);
    const pyr = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.14, 4), coralMat);
    pyr.position.set(-0.42, h + 0.07, 0);
    pyr.rotation.y = Math.PI / 4;
    pyr.castShadow = true;
    g.add(pyr);

    addBox(g, 0.14, 0.14, 0.14, blueTrimMat, -0.12, h + 0.07, -0.02, 0.018);

    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.14, 14), skyBlueMat);
    cyl.position.set(0.18, h + 0.07, 0.02);
    cyl.castShadow = true;
    g.add(cyl);

    const smallCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.11, 14), yellowMat);
    smallCyl.position.set(0.42, h + 0.055, -0.01);
    smallCyl.castShadow = true;
    g.add(smallCyl);

    tagInteractive(g, blockSpec, interactiveMeshes);
  }

  // 7.6 Toy Bin
  const toyBinSpec = specById.get('toy-bin')!;
  {
    const g = new THREE.Group();
    g.name = toyBinSpec.id;
    const cx = (toyBinSpec.minX + toyBinSpec.maxX) / 2;
    const cz = (toyBinSpec.minZ + toyBinSpec.maxZ) / 2;
    const w = toyBinSpec.maxX - toyBinSpec.minX;
    const d = toyBinSpec.maxZ - toyBinSpec.minZ;
    const h = toyBinSpec.topY;
    g.position.set(cx, 0, cz);
    root.add(g);

    addBox(g, w, h - 0.05, d, blueTrimMat, 0, (h - 0.05) / 2, 0, 0.03);
    addBox(g, w + 0.04, 0.07, d + 0.04, birchWoodMat, 0, h - 0.035, 0, 0.02);
    addBox(g, 0.14, 0.14, 0.14, coralMat, -0.1, h + 0.04, -0.04, 0.015);
    addBox(g, 0.12, 0.16, 0.12, yellowMat, 0.1, h + 0.05, 0.04, 0.015);
    tagInteractive(g, toyBinSpec, interactiveMeshes);
  }

  // 7.7 Diagnostic Repair Station
  let repairLampMesh!: THREE.Mesh;
  const repairSpec = specById.get('diagnostic-repair-station')!;
  {
    const g = new THREE.Group();
    g.name = repairSpec.id;
    const cx = (repairSpec.minX + repairSpec.maxX) / 2;
    const cz = (repairSpec.minZ + repairSpec.maxZ) / 2;
    const w = repairSpec.maxX - repairSpec.minX;
    const d = repairSpec.maxZ - repairSpec.minZ;
    const h = repairSpec.topY;
    g.position.set(cx, 0, cz);
    root.add(g);

    addBox(g, w - 0.06, h - 0.12, d - 0.04, skyBlueMat, 0, (h - 0.12) / 2 + 0.04, 0, 0.03);
    addBox(g, w, 0.08, d, coralMat, 0, h - 0.04, 0, 0.024);
    addBox(g, 0.24, 0.12, 0.04, blueTrimMat, 0, h * 0.45, d / 2 - 0.005, 0.015);
    for (const sx of [-0.34, 0.34]) {
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 14), blueTrimMat);
      dial.rotation.x = Math.PI / 2;
      dial.position.set(sx, h * 0.45, d / 2 - 0.005);
      g.add(dial);
    }
    addBox(g, 0.3, 0.03, 0.06, metalMat, -0.28, h + 0.015, 0.02, 0.01);
    addBox(g, 0.22, 0.026, 0.04, metalMat, 0.24, h + 0.013, -0.02, 0.01);
    addBox(g, 0.1, 0.04, 0.05, yellowMat, 0.42, h + 0.02, -0.02, 0.014);
    repairLampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), repairLampMat);
    repairLampMesh.position.set(0, h + 0.04, 0);
    g.add(repairLampMesh);

    tagInteractive(g, repairSpec, interactiveMeshes);
  }

  // 7.8 Sync Mail Station
  let syncOrbMesh!: THREE.Mesh;
  const syncSpec = specById.get('sync-mail-station')!;
  {
    const g = new THREE.Group();
    g.name = syncSpec.id;
    const cx = (syncSpec.minX + syncSpec.maxX) / 2;
    const cz = (syncSpec.minZ + syncSpec.maxZ) / 2;
    const w = syncSpec.maxX - syncSpec.minX;
    const d = syncSpec.maxZ - syncSpec.minZ;
    const h = syncSpec.topY;
    g.position.set(cx, 0, cz);
    root.add(g);

    addBox(g, w - 0.04, h - 0.1, d - 0.04, yellowMat, 0, (h - 0.1) / 2 + 0.04, 0, 0.03);
    addBox(g, w, 0.08, d, tableTopMat, 0, h - 0.04, 0, 0.024);
    addBox(g, w, 0.035, d, coralMat, 0, h - 0.085, 0, 0.012);
    for (const sx of [-0.34, 0, 0.34]) {
      addBox(g, 0.24, 0.12, 0.04, blueTrimMat, sx, h * 0.45, d / 2 - 0.005, 0.016);
      addBox(g, 0.24, 0.12, 0.04, blueTrimMat, sx, h * 0.45, -d / 2 + 0.005, 0.016);
    }
    syncOrbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 14), syncOrbMat);
    syncOrbMesh.position.set(0, h + 0.055, 0);
    g.add(syncOrbMesh);

    tagInteractive(g, syncSpec, interactiveMeshes);
  }

  // 7.x Little birch step ladder beside the right picture window (two climbable steps)
  {
    const stepSpec = specById.get('window-ladder-step')!;
    const topSpec = specById.get('window-ladder-top')!;
    const g = new THREE.Group();
    g.name = 'window-ladder';
    root.add(g);
    const zMin = Math.min(stepSpec.minZ, topSpec.minZ);
    const zMax = Math.max(stepSpec.maxZ, topSpec.maxZ);
    const cz = (zMin + zMax) / 2;
    const railMat = new THREE.MeshStandardMaterial({ color: 0xf6c343, roughness: 0.5 });
    // Treads (match collider tops exactly so feet land on the wood)
    addBox(g, stepSpec.maxX - stepSpec.minX, 0.045, stepSpec.maxZ - stepSpec.minZ - 0.06, birchWoodMat,
      (stepSpec.minX + stepSpec.maxX) / 2, stepSpec.topY - 0.0225, cz, 0.01);
    addBox(g, topSpec.maxX - topSpec.minX, 0.05, topSpec.maxZ - topSpec.minZ - 0.04, birchWoodMat,
      (topSpec.minX + topSpec.maxX) / 2, topSpec.topY - 0.025, cz, 0.012);
    // Side rails (A-frame legs) on both sides
    for (const side of [-1, 1]) {
      const zEdge = cz + side * ((zMax - zMin) / 2 - 0.02);
      const front = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.72, 0.035), railMat);
      front.position.set(stepSpec.minX + 0.16, 0.33, zEdge);
      front.rotation.z = -0.42;
      front.castShadow = true;
      g.add(front);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.64, 0.035), railMat);
      back.position.set(topSpec.maxX - 0.04, 0.31, zEdge);
      back.castShadow = true;
      g.add(back);
      // Little safety hand rail around the top platform
      addBox(g, topSpec.maxX - topSpec.minX, 0.03, 0.03, railMat,
        (topSpec.minX + topSpec.maxX) / 2, topSpec.topY + 0.2, zEdge, 0.008);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.03), railMat);
      post.position.set(topSpec.minX + 0.02, topSpec.topY + 0.1, zEdge);
      g.add(post);
    }
    // Under-step braces so the tiers read as a sturdy step stool
    addBox(g, stepSpec.maxX - stepSpec.minX, stepSpec.topY - 0.045, 0.03, birchWoodMat,
      (stepSpec.minX + stepSpec.maxX) / 2, (stepSpec.topY - 0.045) / 2, cz, 0.006);
    addBox(g, 0.03, topSpec.topY - 0.05, topSpec.maxZ - topSpec.minZ - 0.08, birchWoodMat,
      topSpec.maxX - 0.03, (topSpec.topY - 0.05) / 2, cz, 0.006);
  }

  // View-adaptive Dollhouse Cutaway:
  // - In indoor Roam / Follow mode (or when camera moves inside the room box), all 4 walls + ceiling are shown.
  // - In exterior Overview orbit, any wall sitting between the camera and the room interior automatically hides
  //   so the user has an unobstructed overview while preserving the full sunlit room enclosure behind.
  const updateCutaway = (cameraPos: THREE.Vector3, forceEnclosed = false) => {
    if (forceEnclosed) {
      backWallGroup.visible = true;
      leftWallGroup.visible = true;
      rightWallGroup.visible = true;
      frontWallGroup.visible = true;
      ceilingGroup.visible = true;
      return;
    }

    const wallMargin = 0.22;
    const insideX =
      cameraPos.x > CLASSROOM_3D_ROOM.floorMinX + wallMargin &&
      cameraPos.x < CLASSROOM_3D_ROOM.floorMaxX - wallMargin;
    const insideZ =
      cameraPos.z > CLASSROOM_3D_ROOM.backWallZ + wallMargin &&
      cameraPos.z < CLASSROOM_3D_ROOM.frontEdgeZ - wallMargin;
    const underCeiling = cameraPos.y < wallH - wallMargin;

    backWallGroup.visible = cameraPos.z > CLASSROOM_3D_ROOM.backWallZ + wallMargin;
    frontWallGroup.visible = cameraPos.z < CLASSROOM_3D_ROOM.frontEdgeZ - wallMargin;
    leftWallGroup.visible = cameraPos.x > CLASSROOM_3D_ROOM.floorMinX + wallMargin;
    rightWallGroup.visible = cameraPos.x < CLASSROOM_3D_ROOM.floorMaxX - wallMargin;
    ceilingGroup.visible = insideX && insideZ && underCeiling;
  };

  // Window scenery: phase (day / dusk / night) follows lighting, snowy follows skin
  const courtyardTexCache = new Map<string, { map: THREE.CanvasTexture; dispose(): void }>();
  courtyardTexCache.set('day|0', courtyardTex);
  let sceneryPhase: ClassroomSkyPhase = 'day';
  let scenerySnowy = false;
  const skyCapColor: Record<ClassroomSkyPhase, [number, number]> = {
    day: [0x72b8ef, 0x6fa8dc],
    dusk: [0x5f78b8, 0x5f78b8],
    night: [0x0b1633, 0x0b1633],
  };
  const applyOutdoorScenery = () => {
    const key = `${sceneryPhase}|${scenerySnowy ? 1 : 0}`;
    let tex = courtyardTexCache.get(key);
    if (!tex) {
      tex = createOutdoorCourtyardTexture({ phase: sceneryPhase, snowy: scenerySnowy });
      courtyardTexCache.set(key, tex);
    }
    if (courtyardMat.map !== tex.map) {
      courtyardMat.map = tex.map;
      courtyardMat.needsUpdate = true;
    }
    outdoorSkyCapMat.color.setHex(skyCapColor[sceneryPhase][scenerySnowy ? 1 : 0]);
  };
  const setSnowyScenery = (snowy: boolean) => {
    if (scenerySnowy === snowy) return;
    scenerySnowy = snowy;
    applyOutdoorScenery();
  };

  const updateLighting = (lighting: ResolvedClassroomLighting) => {
    if (lighting.skyPhase !== sceneryPhase) {
      sceneryPhase = lighting.skyPhase;
      applyOutdoorScenery();
    }
    sunbeamMat.opacity = lighting.sunbeamOpacity;
    sunbeamMat.color.setHex(lighting.sunColorHex);
    const beamTilt = -Math.max(0.35, Math.min(1.22, ((90 - lighting.effectiveElevationDeg) * Math.PI) / 180));
    for (let i = 0; i < sunbeamMeshes.length; i += 1) {
      sunbeamMeshes[i].visible = lighting.sunbeamOpacity > 0.015;
      sunbeamMeshes[i].rotation.z = beamTilt;
    }
    // Cast interior roof shade whenever sunlight enters from the right picture window arc
    // so the window projects a crisp golden pool of light across the shaded room floor
    const sunFromWindowSide = lighting.sunDirection[0] > 0.15;
    shadowRoofCaster.visible = sunFromWindowSide;

    pendantGlowMat.emissiveIntensity = lighting.pendantEmissiveIntensity;
    pendantGlowMat.color.setHex(lighting.indoorLightsActive ? 0xfff6dd : 0xdce2e8);
    pendantGlowMat.emissive.setHex(lighting.indoorLightsActive ? 0xffc864 : 0x000000);
    // Painted scenery already encodes day / dusk / night; only soften it slightly by brightness
    const viewBrightness =
      lighting.skyPhase === 'night'
        ? 1
        : Math.min(1, 0.78 + lighting.courtyardEmissiveIntensity * 0.3);
    courtyardMat.color.setScalar(viewBrightness);
    windowGlassMat.emissiveIntensity = Math.max(0.1, lighting.courtyardEmissiveIntensity * 0.85);
    windowGlassMat.emissive.setHex(lighting.sunColorHex);
  };

  return {
    root,
    doorLeafPivot,
    syncOrbMesh,
    repairLampMesh,
    interactiveMeshes,
    skinAnchors: {
      backWallGroup,
      leftWallGroup,
      rightWallGroup,
      frontWallGroup,
      doorLeafPivot,
      backWindow: {
        ...CLASSROOM_3D_BACK_WINDOW,
        innerZ: CLASSROOM_3D_ROOM.backWallZ,
        outerZ: backWallOuterZ,
      },
      rightWindow: {
        minZ: winMinZ,
        maxZ: winMaxZ,
        minY: winMinY,
        maxY: winMaxY,
        innerX: CLASSROOM_3D_ROOM.floorMaxX,
        outerX: CLASSROOM_3D_ROOM.floorMaxX + wallThick,
      },
      outdoorRegions: { back: backOutdoorRegion, right: rightOutdoorRegion },
      exteriorSnowCaps: bushSnowCaps,
      exteriorLedges: [
        {
          parent: backWallGroup,
          x: backWinCX,
          z: backWallOuterZ - 0.06,
          topY: CLASSROOM_3D_BACK_WINDOW.minY - 0.005,
          length: backWinW + 0.14,
          depth: 0.14,
          axis: 'x',
        },
        {
          parent: rightWallGroup,
          x: CLASSROOM_3D_ROOM.floorMaxX + 0.34,
          z: winCenterZ,
          topY: winMinY - 0.09 + 0.11,
          length: winW - 0.1,
          depth: 0.26,
          axis: 'z',
        },
      ],
    },
    updateCutaway,
    updateLighting,
    setSnowyScenery,
    dispose() {
      courtyardTexCache.forEach((tex, key) => {
        if (key !== 'day|0') tex.dispose();
      });
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (!disposedGeos.has(mesh.geometry)) {
            disposedGeos.add(mesh.geometry);
            mesh.geometry.dispose();
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (!disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        }
      });
      for (const item of disposables) item.dispose();
    },
  };
}
