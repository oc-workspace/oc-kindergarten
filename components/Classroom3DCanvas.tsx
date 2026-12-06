'use client';

import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { nameTagBadgeRows, type ClassroomBadge } from '@/lib/member-level-contract';

/** 3D 名牌每多一行徽章，头顶气泡再往上让这么多（跟着「界面设置」里的名牌大小缩放） */
const NAME_TAG_3D_BADGE_ROW_PX = 22;
function nameTag3DBadgeLift(rows: number): string | undefined {
  return rows > 0 ? `${rows * NAME_TAG_3D_BADGE_ROW_PX}px * var(--ui-nametag-3d-scale, 1)` : undefined;
}
import {
  UI_SETTINGS_EVENT,
  UI_SETTINGS_STORAGE_KEY,
  loadUiSettings,
  type CharacterStyle3D,
} from '@/lib/classroom-ui-settings';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import AgentSpeechBubble from './AgentSpeechBubble';
import { sameNameTagLabels } from '@/lib/name-rules';
import VirtualJoystick from './VirtualJoystick';
import PortalOrInline from './PortalOrInline';
import type { AgentMessageVisibility } from '@/lib/agent-event-contract';
import type {
  AgentAppearancePreset,
  AgentCharacterVariant,
} from '@/lib/agent-registry-contract';
import {
  CHARACTER_3D_COLORWAYS,
  CHARACTER_GLB_URLS,
  SMOOTH_CHARACTER_GLB_URLS,
  gaitArmPhase,
  gaitHopPhase,
  CLASSROOM_3D_FURNITURE,
  CLASSROOM_3D_ROOM,
  pixelToWorld3D,
  world3DToPixel,
} from '@/lib/classroom-3d-layout';
import {
  type AvatarControlTarget,
  type AvatarPresenceTransport,
  MOVEMENT_GAIT_LABELS,
  type MovementGait,
  defaultMovementGaitForVariant,
  getControlledOwnedAgentId,
  isEditableEventTarget,
  resolveAgentMovementGait,
  resolveKeyboardControlAction,
  toggleMovementGait,
} from '@/lib/classroom-avatar-control';
import { buildClassroom3DEnvironment } from '@/lib/classroom-3d-furniture';
import {
  buildClassroom3DSkinLayer,
  type Classroom3DSkinLayer,
} from '@/lib/classroom-3d-skins';
import {
  type ClassroomSkinId,
  getClassroomSkin,
  loadSkinPreference,
  resolveClassroomSkin,
  subscribeSkinPreference,
} from '@/lib/classroom-skins';
import {
  type ClassroomSunlightConfig,
  DEFAULT_SUNLIGHT_CONFIG,
  loadSunlightConfig,
  msUntilNextHour,
  resolveClassroomLighting,
  type ResolvedClassroomLighting,
  SUNLIGHT_CHANGE_EVENT,
  SUNLIGHT_STORAGE_KEY,
} from '@/lib/classroom-3d-sunlight';
import {
  AG_PITCH_TILT,
  AG_ROLL_TILT,
  AG_SPRING_X,
  AG_SPRING_Z,
  AG_WHEEL_ANGLE,
  AG_X,
  AG_Y,
  AG_YAW,
  AG_Z,
  createClassroom3DSim,
  RM_GROUNDED,
  RM_PITCH_TILT,
  RM_SPRING_X,
  RM_SPRING_Z,
  RM_SQUASH,
  RM_VX,
  RM_VZ,
  RM_WHEEL_ANGLE,
  RM_X,
  RM_Y,
  RM_YAW,
  RM_Z,
  SIM_AGENT_STRIDE,
  SIM_MAX_AGENTS,
} from '@/lib/classroom-3d-sim';
import {
  createPixelArtPostPipeline,
  PIXEL_RENDER_HEIGHT,
  PIXEL_RENDER_WIDTH,
} from '@/lib/classroom-3d-pixel-pass';
import {
  applyRabbitCombedFur,
  disposeRabbitFur,
  type RabbitFurRigHandle,
  updateRabbitFurLighting,
  updateRabbitFurPalette,
} from '@/lib/classroom-3d-rabbit-fur';
import { getRabbitColorway } from '@/lib/rabbit-appearance';
import { AGENT_BRAND_ICONS, AGENT_BRAND_LABELS, type AgentBrand } from '@/lib/agent-brand';
import { CLASSROOM_ZONE_LINKS, zoneLinkForProp, type ClassroomZoneLink } from '@/lib/classroom-zone-links';
import {
  type CharacterMaterialTextures,
  createCharacterMaterialTextures,
  createTerminalFaceTextureSet,
  type TerminalFaceExpression,
} from '@/lib/classroom-3d-textures';
import {
  type AgentTaskState,
  type Direction,
  type Point,
  TILE_SIZE,
  WALKABILITY,
} from '@/lib/classroom-runtime';
import {
  GUEST_TOUR_HINT_PREFIX,
  GUEST_TOUR_HINT_SUFFIX,
  visitorRoamLabel,
  visitorRoamTitle,
} from '@/lib/classroom-visitor-copy';

export interface Classroom3DAgentState {
  id: string;
  character: AgentCharacterVariant;
  appearancePreset: AgentAppearancePreset;
  name: string;
  role: string;
  color: string;
  x: number;
  y: number;
  direction: Direction;
  moving: boolean;
  taskState: AgentTaskState;
  path: Point[];
  pathIndex: number;
  visible: boolean;
  /** 入园学号：教室里有同名宝宝时名牌显示 */
  studentNo?: number;
  /** 宝宝互动时原地跳一跳，到这个时间（performance.now()）为止 */
  emoteUntil?: number;
}

export interface Classroom3DDoorState {
  phase: 'closed' | 'opening' | 'open' | 'closing';
  phaseStartedAt: number;
}

export interface Classroom3DSpeechEntry {
  eventId: string;
  content: string;
  visibility: AgentMessageVisibility;
  scopeLabel?: string;
}

interface Classroom3DCanvasProps {
  agentsRef: MutableRefObject<Classroom3DAgentState[]>;
  doorRef: MutableRefObject<Classroom3DDoorState>;
  debugRef: MutableRefObject<boolean>;
  selectedAgentId: string;
  ownedAgentIds: readonly string[];
  /** 主人是否已登录：未登录时访客漫游按钮显示「游客参观」 */
  signedIn?: boolean;
  /** 手机端把控制栏挂到抽屉菜单里 */
  hudPortalTarget?: HTMLElement | null;
  controlTarget: AvatarControlTarget;
  presenceTransport: AvatarPresenceTransport;
  agentSpeech: Record<string, Classroom3DSpeechEntry>;
  canInteractProps: boolean;
  /** 宝宝 → Agent 品牌，用来在名牌前显示 logo */
  agentBrands?: Record<string, AgentBrand>;
  /** 不是普通「上学」的宝宝（例如小助教）的徽章，显示在名牌边框外面 */
  agentRoleBadges?: Record<string, ClassroomBadge[]>;
  /** 宝宝 → 还没看的新消息数，显示在名牌上 */
  agentUnread?: Record<string, number>;
  /** 点书架、写画桌或标识牌：让宝宝走过去并打开对应面板 */
  onOpenZone?: (zone: ClassroomZoneLink) => void;
  onSelectAgent: (agentId: string, point?: { clientX: number; clientY: number }) => void;
  onStartOwnedControl: (agentId: string) => void;
  onReleaseControl: (reason?: string) => void;
  onToggleVisitorRoam: () => void;
  onCycleOwnedAgent: () => void;
  onSyncControlledAgent2DPosition: (
    agentId: string,
    pixelX: number,
    pixelY: number,
    direction: Direction,
    moving: boolean,
  ) => void;
  onTriggerPropAction: (actionState: AgentTaskState) => void;
  onFallbackTo2D: (reason: string) => void;
}

interface CharacterRigInstance {
  variant: AgentCharacterVariant;
  appearancePreset: AgentAppearancePreset;
  root: THREE.Group;
  chassis: THREE.Object3D | null;
  torso: THREE.Object3D | null;
  torsoBaseY: number;
  head: THREE.Object3D | null;
  headBaseY: number;
  armL: THREE.Object3D | null;
  armR: THREE.Object3D | null;
  legL: THREE.Object3D | null;
  legR: THREE.Object3D | null;
  earL: THREE.Object3D | null;
  earR: THREE.Object3D | null;
  tail: THREE.Object3D | null;
  wheelL: THREE.Object3D | null;
  wheelR: THREE.Object3D | null;
  caster: THREE.Object3D | null;
  antennaPivot: THREE.Object3D | null;
  faceScreenMat: THREE.MeshStandardMaterial | null;
  rabbitFur: RabbitFurRigHandle | null;
  selectionRing: THREE.Mesh;
  contactShadow: THREE.Mesh;
  lastExpression: TerminalFaceExpression | null;
  /** 用的是哪套模型（例如 voxel:boy / smooth:boy），界面设置换风格时据此重建 */
  templateKey: string;
}

interface ZoneSignOverlay {
  zone: ClassroomZoneLink;
  xPercent: number;
  yPercent: number;
}

const ZONE_SIGN_ANCHORS = CLASSROOM_ZONE_LINKS.flatMap((zone) => {
  const spec = CLASSROOM_3D_FURNITURE.find((item) => item.id === zone.propId);
  if (!spec) return [];
  return [
    {
      zone,
      x: (spec.minX + spec.maxX) / 2,
      y: spec.topY + zone.liftY,
      z: (spec.minZ + spec.maxZ) / 2,
    },
  ];
});

interface ProjectedOverlayItem {
  id: string;
  name: string;
  color: string;
  xPercent: number;
  yPercent: number;
  selected: boolean;
  controlled?: boolean;
  owned?: boolean;
  speech?: Classroom3DSpeechEntry;
}

const DOOR_TRANSITION_MS = 360;
const GAIT_STORAGE_KEY = 'oc-kindergarten-gait-v1';

function loadGaitOverrides(): Record<string, MovementGait> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(GAIT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, MovementGait> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === 'walk' || v === 'hop') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}
const OVERVIEW_CAM_POS = new THREE.Vector3(-0.22, 3.62, 5.15);
const OVERVIEW_CAM_TARGET = new THREE.Vector3(0.0, 0.56, 0.12);
const VARIANTS: readonly AgentCharacterVariant[] = [
  'boy',
  'girl',
  'genderless',
  'rabbit',
];

const YAW_TO_DIRECTION_TABLE: readonly Direction[] = [
  'down',
  'down_right',
  'right',
  'up_right',
  'up',
  'up_left',
  'left',
  'down_left',
];

function yawToDirection(yaw: number): Direction {
  const step = Math.PI / 4;
  const idx = ((Math.round(yaw / step) % 8) + 8) % 8;
  return YAW_TO_DIRECTION_TABLE[idx] ?? 'down';
}

function directionToYaw(direction: Direction): number {
  switch (direction) {
    case 'down':
      return 0;
    case 'up':
      return Math.PI;
    case 'right':
      return Math.PI / 2;
    case 'left':
      return -Math.PI / 2;
    case 'down_right':
      return Math.PI / 4;
    case 'down_left':
      return -Math.PI / 4;
    case 'up_right':
      return (3 * Math.PI) / 4;
    case 'up_left':
      return -(3 * Math.PI) / 4;
    default:
      return 0;
  }
}

function desiredIdleYaw(state: AgentTaskState, direction: Direction): number {
  switch (state) {
    case 'writing':
    case 'executing':
      return Math.PI; // face the back-wall tables
    case 'syncing':
    case 'error':
      return 0; // face the front-row stations / camera
    case 'researching':
      return -Math.PI / 4;
    default:
      return directionToYaw(direction);
  }
}

/**
 * Adds a subtle sunlit Fresnel rim lift to character PBR materials so silhouettes
 * and voxel micro-bevels remain crisp and tactile under high-contrast afternoon lighting.
 */
function attachSunlitRimClarity(mat: THREE.MeshStandardMaterial, strength: number) {
  if (mat.userData.sunlitRimApplied) return;
  mat.userData.sunlitRimApplied = true;
  const clamped = Math.max(0.04, Math.min(0.28, strength));
  mat.customProgramCacheKey = () => `oc-char-rim-${clamped.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
        float ocRimDot = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        float ocRim = pow(1.0 - ocRimDot, 3.0);
        outgoingLight += diffuseColor.rgb * vec3(1.06, 0.99, 0.88) * ocRim * ${clamped.toFixed(3)};
        #include <opaque_fragment>
      `,
    );
  };
}

function applyColorwayToRig(
  root: THREE.Object3D,
  variant: AgentCharacterVariant,
  preset: AgentAppearancePreset,
  charTextures: CharacterMaterialTextures,
) {
  const palette = CHARACTER_3D_COLORWAYS[preset][variant];
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (!mat || !mat.name) return;

    switch (mat.name) {
      case 'Mat_OutfitPrimary':
        mat.color.set(palette.outfitPrimary);
        break;
      case 'Mat_OutfitAccent':
        mat.color.set(palette.outfitAccent);
        break;
      case 'Mat_Shirt':
        mat.color.set(palette.shirt);
        break;
      case 'Mat_Backpack':
        mat.color.set(palette.backpack);
        break;
      case 'Mat_BackpackAccent':
        mat.color.set(palette.backpackAccent);
        break;
      case 'Mat_AccessoryPrimary':
        mat.color.set(palette.accessoryPrimary);
        break;
      case 'Mat_AccessoryAccent':
        mat.color.set(palette.accessoryAccent);
        break;
      case 'Mat_ChassisAccent':
        mat.color.set(palette.chassisAccent);
        break;
      case 'Mat_WheelHub':
        mat.color.set(palette.wheelHub);
        break;
      case 'Mat_WheelCenter':
        mat.color.set(palette.wheelCenter);
        break;
      default:
        break;
    }

    // Material-differentiated PBR calibration (satin CRT shells vs woven cloth vs brushed metal vs matte rubber)
    switch (mat.name) {
      case 'Mat_Shell':
      case 'Mat_Chassis':
        mat.roughness = 0.36;
        mat.metalness = 0.04;
        mat.roughnessMap = charTextures.shellRoughness;
        mat.bumpMap = charTextures.shellBump;
        mat.bumpScale = 0.0022;
        mat.envMapIntensity = 1.18;
        mat.emissive.copy(mat.color);
        mat.emissiveIntensity = 0.035;
        attachSunlitRimClarity(mat, 0.14);
        break;
      case 'Mat_ShellAccent':
      case 'Mat_ChassisAccent':
        mat.roughness = 0.38;
        mat.metalness = 0.08;
        mat.roughnessMap = charTextures.shellRoughness;
        mat.bumpMap = charTextures.shellBump;
        mat.bumpScale = 0.0018;
        mat.envMapIntensity = 1.12;
        mat.emissive.copy(mat.color);
        mat.emissiveIntensity = 0.03;
        attachSunlitRimClarity(mat, 0.14);
        break;
      case 'Mat_OutfitPrimary':
      case 'Mat_OutfitAccent':
      case 'Mat_Shirt':
      case 'Mat_Backpack':
      case 'Mat_BackpackAccent':
        mat.roughness = 0.88;
        mat.metalness = 0.0;
        mat.roughnessMap = charTextures.fabricRoughness;
        mat.bumpMap = charTextures.fabricBump;
        mat.bumpScale = 0.0042;
        mat.envMapIntensity = 0.52;
        mat.emissive.copy(mat.color);
        mat.emissiveIntensity = 0.025;
        attachSunlitRimClarity(mat, 0.2);
        break;
      case 'Mat_Mitten':
        mat.roughness = 0.72;
        mat.metalness = 0.0;
        mat.bumpMap = charTextures.fabricBump;
        mat.bumpScale = 0.0024;
        mat.envMapIntensity = 0.65;
        mat.emissive.copy(mat.color);
        mat.emissiveIntensity = 0.04;
        attachSunlitRimClarity(mat, 0.15);
        break;
      case 'Mat_AccessoryPrimary':
        if (variant === 'genderless') {
          mat.roughness = 0.18;
          mat.metalness = 0.05;
          mat.emissive.set(palette.accessoryPrimary);
          mat.emissiveIntensity = 0.62;
        } else if (variant === 'girl') {
          mat.roughness = 0.32;
          mat.metalness = 0.04;
          mat.bumpMap = charTextures.shellBump;
          mat.bumpScale = 0.0018;
          mat.envMapIntensity = 1.15;
          mat.emissive.copy(mat.color);
          mat.emissiveIntensity = 0.03;
          attachSunlitRimClarity(mat, 0.18);
        } else {
          mat.roughness = 0.82;
          mat.metalness = 0.0;
          mat.roughnessMap = charTextures.fabricRoughness;
          mat.bumpMap = charTextures.fabricBump;
          mat.bumpScale = 0.0038;
          mat.emissive.copy(mat.color);
          mat.emissiveIntensity = 0.025;
          attachSunlitRimClarity(mat, 0.18);
        }
        break;
      case 'Mat_AccessoryAccent':
        mat.roughness = 0.42;
        mat.metalness = 0.08;
        mat.envMapIntensity = 1.05;
        mat.emissive.copy(mat.color);
        mat.emissiveIntensity = 0.03;
        attachSunlitRimClarity(mat, 0.14);
        break;
      case 'Mat_WheelHub':
      case 'Mat_WheelCenter':
        mat.roughness = 0.28;
        mat.metalness = 0.56;
        mat.envMapIntensity = 1.28;
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0.0;
        break;
      case 'Mat_Tire':
        mat.roughness = 0.92;
        mat.metalness = 0.0;
        mat.envMapIntensity = 0.35;
        break;
      case 'Mat_ScreenFrame':
        mat.roughness = 0.22;
        mat.metalness = 0.14;
        mat.envMapIntensity = 1.25;
        break;
      default:
        break;
    }
    mat.needsUpdate = true;
  });
}

function instantiateCharacterRig(
  template: THREE.Group,
  variant: AgentCharacterVariant,
  preset: AgentAppearancePreset,
  agentId: string,
  accentColor: string,
  charTextures: CharacterMaterialTextures,
): CharacterRigInstance {
  const root = template.clone(true);
  const clonedMaterials = new Map<THREE.Material, THREE.Material>();
  let faceScreenMat: THREE.MeshStandardMaterial | null = null;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    // Cast crisp ground/table shadows; disable voxel self-shadowing to avoid blocky shadow acne
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.userData.agentId = agentId;

    if (!Array.isArray(mesh.material)) {
      let cloned = clonedMaterials.get(mesh.material);
      if (!cloned) {
        cloned = mesh.material.clone();
        clonedMaterials.set(mesh.material, cloned);
      }
      mesh.material = cloned;
      if (mesh.name === 'FaceScreen') {
        faceScreenMat = cloned as THREE.MeshStandardMaterial;
        faceScreenMat.emissive.set(0xffffff);
        faceScreenMat.emissiveIntensity = 0.95;
      }
    }
  });

  let rabbitFur: RabbitFurRigHandle | null = null;
  if (variant === 'rabbit') {
    rabbitFur = applyRabbitCombedFur(root, getRabbitColorway(preset), agentId);
  } else {
    applyColorwayToRig(root, variant, preset, charTextures);
  }

  // Soft radial contact shadow decal grounding every character onto wood floor & tables
  const shadowGeo = new THREE.PlaneGeometry(0.46, 0.46);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: charTextures.contactShadow,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.007;
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  const ringGeo = new THREE.RingGeometry(0.18, 0.23, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  const selectionRing = new THREE.Mesh(ringGeo, ringMat);
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.013;
  selectionRing.visible = false;
  root.add(selectionRing);

  const torsoObj = root.getObjectByName('Torso') ?? null;
  const headObj = root.getObjectByName('Head') ?? null;

  return {
    variant,
    appearancePreset: preset,
    root,
    chassis: root.getObjectByName('Chassis') ?? null,
    torso: torsoObj,
    torsoBaseY: torsoObj ? torsoObj.position.y : 0.155,
    head: headObj,
    headBaseY: headObj ? headObj.position.y : 0.382,
    armL: root.getObjectByName('Arm_L') ?? null,
    armR: root.getObjectByName('Arm_R') ?? null,
    legL: root.getObjectByName('Leg_L') ?? null,
    legR: root.getObjectByName('Leg_R') ?? null,
    earL: root.getObjectByName('Ear_L') ?? null,
    earR: root.getObjectByName('Ear_R') ?? null,
    tail: root.getObjectByName('Tail') ?? null,
    wheelL: root.getObjectByName('Wheel_L') ?? null,
    wheelR: root.getObjectByName('Wheel_R') ?? null,
    caster: root.getObjectByName('Caster') ?? null,
    antennaPivot: root.getObjectByName('AntennaPivot') ?? null,
    faceScreenMat,
    rabbitFur,
    selectionRing,
    contactShadow,
    lastExpression: null,
    templateKey: '',
  };
}

function disposeCharacterRig(rig: CharacterRigInstance) {
  if (rig.rabbitFur) {
    disposeRabbitFur(rig.rabbitFur);
  }
  const mats = new Set<THREE.Material>();
  rig.root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (mesh === rig.selectionRing || mesh === rig.contactShadow) {
      mesh.geometry.dispose();
    }
    if (Array.isArray(mesh.material)) {
      for (const m of mesh.material) mats.add(m);
    } else if (mesh.material) {
      mats.add(mesh.material);
    }
  });
  mats.forEach((m) => m.dispose());
}

function clampOverviewCameraPosition(cam: THREE.PerspectiveCamera) {
  cam.position.x = Math.max(-6.8, Math.min(6.8, cam.position.x));
  cam.position.z = Math.max(-5.4, Math.min(6.4, cam.position.z));
  cam.position.y = Math.max(
    CLASSROOM_3D_ROOM.cameraMinY,
    Math.min(CLASSROOM_3D_ROOM.cameraMaxY, cam.position.y),
  );
}

/**
 * Keeps camera cleanly inside the 4 enclosed classroom walls & below ceiling beams
 * during WASD Roam and Close-Up Follow modes (matching fofr's indoor wall clamping).
 */
function clampIndoorCameraPosition(cam: THREE.PerspectiveCamera) {
  const margin = 0.26;
  cam.position.x = Math.max(
    CLASSROOM_3D_ROOM.floorMinX + margin,
    Math.min(CLASSROOM_3D_ROOM.floorMaxX - margin, cam.position.x),
  );
  cam.position.z = Math.max(
    CLASSROOM_3D_ROOM.backWallZ + margin,
    Math.min(CLASSROOM_3D_ROOM.frontEdgeZ - margin, cam.position.z),
  );
  cam.position.y = Math.max(
    CLASSROOM_3D_ROOM.cameraMinY,
    Math.min(CLASSROOM_3D_ROOM.wallHeight - 0.24, cam.position.y),
  );
}

/** Third-person follow camera zoom range (metres from the character) */
const FOLLOW_MIN_DISTANCE = 0.32;
const FOLLOW_MAX_DISTANCE = 4.6;
const FOLLOW_DEFAULT_DISTANCE = 1.45;

export default function Classroom3DCanvas({
  agentsRef,
  doorRef,
  debugRef,
  selectedAgentId,
  ownedAgentIds,
  signedIn = false,
  hudPortalTarget = null,
  controlTarget,
  presenceTransport,
  agentSpeech,
  canInteractProps,
  agentBrands = {},
  agentRoleBadges = {},
  agentUnread = {},
  onOpenZone,
  onSelectAgent,
  onStartOwnedControl,
  onReleaseControl,
  onToggleVisitorRoam,
  onCycleOwnedAgent,
  onSyncControlledAgent2DPosition,
  onTriggerPropAction,
  onFallbackTo2D,
}: Classroom3DCanvasProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  // 界面设置的 3D 宝宝风格；渲染循环每帧读这个 ref，变了就换模型
  const characterStyleRef = useRef<CharacterStyle3D>('smooth');
  useEffect(() => {
    characterStyleRef.current = loadUiSettings().characterStyle3D;
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ characterStyle3D?: CharacterStyle3D }>).detail;
      if (detail?.characterStyle3D === 'smooth' || detail?.characterStyle3D === 'voxel') {
        characterStyleRef.current = detail.characterStyle3D;
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === UI_SETTINGS_STORAGE_KEY) characterStyleRef.current = loadUiSettings().characterStyle3D;
    };
    window.addEventListener(UI_SETTINGS_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(UI_SETTINGS_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const [pixelStyle, setPixelStyle] = useState(false);
  const [roamVariant, setRoamVariant] = useState<AgentCharacterVariant>('genderless');
  const [gaitOverrides, setGaitOverrides] = useState<Record<string, MovementGait>>({});
  const [visitorGaitOverride, setVisitorGaitOverride] = useState<MovementGait | null>(null);
  const [followSelected, setFollowSelected] = useState(false);
  const [touchPadOpen, setTouchPadOpen] = useState(false);
  const [sunlightConfig, setSunlightConfig] = useState<ClassroomSunlightConfig>(
    DEFAULT_SUNLIGHT_CONFIG,
  );
  const [overlays, setOverlays] = useState<ProjectedOverlayItem[]>([]);
  const [zoneSigns, setZoneSigns] = useState<ZoneSignOverlay[]>([]);

  const ownedAgentIdSet = useMemo(() => new Set(ownedAgentIds), [ownedAgentIds]);
  const isPilotingOwned = controlTarget.kind === 'owned-agent';
  const isVisitorRoam = controlTarget.kind === 'visitor';
  const isPiloting = controlTarget.kind !== 'none';
  const controlledAgentId = getControlledOwnedAgentId(controlTarget);

  const pixelStyleRef = useRef(false);
  const controlTargetRef = useRef<AvatarControlTarget>(controlTarget);
  const ownedAgentIdSetRef = useRef<Set<string>>(ownedAgentIdSet);
  const presenceTransportRef = useRef<AvatarPresenceTransport>(presenceTransport);
  const roamVariantRef = useRef<AgentCharacterVariant>('genderless');
  const gaitOverridesRef = useRef<Record<string, MovementGait>>({});
  const visitorGaitOverrideRef = useRef<MovementGait | null>(null);
  const toggleActiveGaitFnRef = useRef<() => void>(() => {});
  const followSelectedRef = useRef(false);
  const sunlightConfigRef = useRef<ClassroomSunlightConfig>(DEFAULT_SUNLIGHT_CONFIG);
  const resolvedLightingRef = useRef<ResolvedClassroomLighting>(
    resolveClassroomLighting(DEFAULT_SUNLIGHT_CONFIG),
  );
  const applyLightingFnRef = useRef<(lighting: ResolvedClassroomLighting) => void>(() => {});
  const skinIdRef = useRef<ClassroomSkinId>('default');
  const applySkinFnRef = useRef<(skinId: ClassroomSkinId) => void>(() => {});
  const selectedAgentIdRef = useRef(selectedAgentId);
  const agentSpeechRef = useRef(agentSpeech);
  const canInteractPropsRef = useRef(canInteractProps);
  const onOpenZoneRef = useRef<(zone: ClassroomZoneLink) => void>((zone) => window.location.assign(zone.href));
  onOpenZoneRef.current = onOpenZone ?? ((zone) => window.location.assign(zone.href));
  const onSelectAgentRef = useRef(onSelectAgent);
  const onStartOwnedControlRef = useRef(onStartOwnedControl);
  const onReleaseControlRef = useRef(onReleaseControl);
  const onSyncControlledAgent2DPositionRef = useRef(onSyncControlledAgent2DPosition);
  const onTriggerPropActionRef = useRef(onTriggerPropAction);
  const onFallbackTo2DRef = useRef(onFallbackTo2D);

  const keysRef = useRef({
    w: false,
    a: false,
    s: false,
    d: false,
    space: false,
  });
  const touchInputRef = useRef({ moveX: 0, moveZ: 0, jump: false });
  const handleJoystickMove = useCallback((x: number, y: number) => {
    touchInputRef.current.moveX = x;
    touchInputRef.current.moveZ = -y;
  }, []);
  const handleJoystickJump = useCallback(() => {
    touchInputRef.current.jump = true;
  }, []);
  const resetCameraFnRef = useRef<() => void>(() => {});
  const recenterRoamerCameraFnRef = useRef<() => void>(() => {});

  useEffect(() => {
    selectedAgentIdRef.current = selectedAgentId;
  }, [selectedAgentId]);
  useEffect(() => {
    ownedAgentIdSetRef.current = ownedAgentIdSet;
  }, [ownedAgentIdSet]);
  useEffect(() => {
    controlTargetRef.current = controlTarget;
    if (controlTarget.kind === 'none') {
      keysRef.current = { w: false, a: false, s: false, d: false, space: false };
      touchInputRef.current = { moveX: 0, moveZ: 0, jump: false };
      setTouchPadOpen(false);
    } else if (
      controlTarget.kind === 'visitor' ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(max-width: 760px), (pointer: coarse)').matches)
    ) {
      setTouchPadOpen(true);
    }
  }, [controlTarget]);
  useEffect(() => {
    presenceTransportRef.current = presenceTransport;
  }, [presenceTransport]);
  useEffect(() => {
    agentSpeechRef.current = agentSpeech;
  }, [agentSpeech]);
  useEffect(() => {
    canInteractPropsRef.current = canInteractProps;
  }, [canInteractProps]);
  useEffect(() => {
    onSelectAgentRef.current = onSelectAgent;
  }, [onSelectAgent]);
  useEffect(() => {
    onStartOwnedControlRef.current = onStartOwnedControl;
  }, [onStartOwnedControl]);
  useEffect(() => {
    onReleaseControlRef.current = onReleaseControl;
  }, [onReleaseControl]);
  useEffect(() => {
    onSyncControlledAgent2DPositionRef.current = onSyncControlledAgent2DPosition;
  }, [onSyncControlledAgent2DPosition]);
  useEffect(() => {
    onTriggerPropActionRef.current = onTriggerPropAction;
  }, [onTriggerPropAction]);
  useEffect(() => {
    onFallbackTo2DRef.current = onFallbackTo2D;
  }, [onFallbackTo2D]);
  useEffect(() => {
    const loaded = loadGaitOverrides();
    gaitOverridesRef.current = loaded;
    setGaitOverrides(loaded);
  }, []);
  useEffect(() => {
    roamVariantRef.current = roamVariant;
  }, [roamVariant]);
  useEffect(() => {
    gaitOverridesRef.current = gaitOverrides;
  }, [gaitOverrides]);
  useEffect(() => {
    visitorGaitOverrideRef.current = visitorGaitOverride;
  }, [visitorGaitOverride]);
  useEffect(() => {
    followSelectedRef.current = followSelected;
  }, [followSelected]);
  useEffect(() => {
    pixelStyleRef.current = pixelStyle;
  }, [pixelStyle]);

  // Hydrate sunlight config from localStorage & sync real-time changes from /family or quick popover
  useEffect(() => {
    const syncSunlight = (nextConfig: ClassroomSunlightConfig) => {
      sunlightConfigRef.current = nextConfig;
      setSunlightConfig(nextConfig);
      const nextLighting = resolveClassroomLighting(nextConfig, new Date());
      resolvedLightingRef.current = nextLighting;
      applyLightingFnRef.current(nextLighting);
    };

    syncSunlight(loadSunlightConfig());

    const onCustomChange = (event: Event) => {
      const detail = (event as CustomEvent<ClassroomSunlightConfig>).detail;
      if (detail) syncSunlight(detail);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SUNLIGHT_STORAGE_KEY) {
        syncSunlight(loadSunlightConfig());
      }
    };
    window.addEventListener(SUNLIGHT_CHANGE_EVENT, onCustomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SUNLIGHT_CHANGE_EVENT, onCustomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Festive skin: follows the saved preference ("auto" = calendar season), re-checked hourly
  useEffect(() => {
    const refreshSkin = () => {
      const next = resolveClassroomSkin(loadSkinPreference(), new Date());
      skinIdRef.current = next;
      applySkinFnRef.current(next);
    };
    refreshSkin();
    const unsubscribe = subscribeSkinPreference(refreshSkin);
    const intervalId = window.setInterval(refreshSkin, 60 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshSkin();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Automatic 1-hour solar update timer synced to computer local clock hour
  useEffect(() => {
    if (sunlightConfig.mode !== 'auto') return;
    let timerId = 0;
    const refreshAuto = () => {
      const nextLighting = resolveClassroomLighting(sunlightConfigRef.current, new Date());
      resolvedLightingRef.current = nextLighting;
      applyLightingFnRef.current(nextLighting);
    };
    const scheduleNextHour = () => {
      const delay = msUntilNextHour(new Date());
      timerId = window.setTimeout(() => {
        refreshAuto();
        scheduleNextHour();
      }, delay);
    };
    scheduleNextHour();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshAuto();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sunlightConfig.mode]);

  const handleTogglePixelStyle = useCallback(() => {
    setPixelStyle((current) => !current);
  }, []);

  const handleCycleRoamVariant = useCallback(() => {
    setVisitorGaitOverride(null);
    setRoamVariant((current) => {
      const idx = VARIANTS.indexOf(current);
      return VARIANTS[(idx + 1) % VARIANTS.length];
    });
  }, []);

  const handleToggleGait = useCallback(() => {
    const target = controlTargetRef.current;
    if (target.kind === 'visitor') {
      setVisitorGaitOverride((current) => {
        const effective =
          current ?? defaultMovementGaitForVariant(roamVariantRef.current);
        return toggleMovementGait(effective);
      });
      return;
    }
    const agentId =
      target.kind === 'owned-agent' ? target.agentId : selectedAgentIdRef.current;
    if (!agentId || !ownedAgentIdSetRef.current.has(agentId)) return;
    const agent = agentsRef.current.find((a) => a.id === agentId);
    if (!agent) return;
    setGaitOverrides((current) => {
      const effective = resolveAgentMovementGait(agentId, agent.character, current);
      const next = {
        ...current,
        [agentId]: toggleMovementGait(effective),
      };
      gaitOverridesRef.current = next;
      try {
        window.localStorage.setItem(GAIT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, [agentsRef]);

  useEffect(() => {
    toggleActiveGaitFnRef.current = handleToggleGait;
  }, [handleToggleGait]);

  const handleToggleFollow = useCallback(() => {
    if (controlTargetRef.current.kind === 'visitor') {
      onReleaseControlRef.current();
    }
    setFollowSelected((current) => {
      const next = !current;
      followSelectedRef.current = next;
      if (next && controlTargetRef.current.kind === 'owned-agent') {
        recenterRoamerCameraFnRef.current();
      } else if (!next) {
        resetCameraFnRef.current();
      }
      return next;
    });
  }, []);

  const handleStartOwnedWithTouch = useCallback(
    (agentId: string) => {
      onStartOwnedControl(agentId);
      if (
        typeof window !== 'undefined' &&
        window.matchMedia('(max-width: 760px), (pointer: coarse)').matches
      ) {
        setTouchPadOpen(true);
      }
    },
    [onStartOwnedControl],
  );

  const handleResetView = useCallback(() => {
    const mode = controlTargetRef.current.kind;
    if (mode === 'visitor' || (mode === 'owned-agent' && followSelectedRef.current)) {
      recenterRoamerCameraFnRef.current();
    } else {
      followSelectedRef.current = false;
      setFollowSelected(false);
      resetCameraFnRef.current();
    }
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Verify WebGL 2 context availability before mounting Three.js
    const probeCanvas = document.createElement('canvas');
    const gl2 = probeCanvas.getContext('webgl2');
    if (!gl2) {
      onFallbackTo2DRef.current('当前浏览器不支持 WebGL 2，已自动切换回 2D 像素教室。');
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onFallbackTo2DRef.current('无法初始化 3D WebGL 渲染器，已自动切换回 2D 像素教室。');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.className = 'classroom3DCanvasElement';
    renderer.domElement.setAttribute(
      'aria-label',
      'OC Kindergarten Three.js 3D 实时教室，支持拖拽旋转观察与 WASD 自由漫游',
    );
    container.appendChild(renderer.domElement);

    const pixelPipeline = createPixelArtPostPipeline(
      PIXEL_RENDER_WIDTH,
      PIXEL_RENDER_HEIGHT,
    );

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdfeffa);
    scene.fog = new THREE.Fog(0xe6f3fc, 12, 26);

    // Procedural PMREM environment for crisp satin CRT shells, ceramic tiles & brushed alloy hubs
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.44;

    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.08, 40);
    camera.position.copy(OVERVIEW_CAM_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.copy(OVERVIEW_CAM_TARGET);
    controls.minDistance = 0.62;
    controls.maxDistance = 8.4;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minPolarAngle = 0.18;

    // Follow camera keeps following while the user orbits (drag) or zooms (wheel / pinch);
    // the user's chosen boom length is remembered separately from the wall-shortened one
    let userOrbiting = false;
    let followDistance = FOLLOW_DEFAULT_DISTANCE;
    let followIntroUntil = 0;
    let lastFollowKey: string | null = null;
    let lastFollowArmLength = FOLLOW_DEFAULT_DISTANCE;
    const onControlStart = () => {
      userOrbiting = true;
    };
    const onControlEnd = () => {
      userOrbiting = false;
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('end', onControlEnd);

    // =========================================================================
    // Sunlit Afternoon Kindergarten Lighting Rig (High-contrast warm key + cool
    // sky hemisphere + window sill bounce + cozy reading corner glow)
    // =========================================================================
    const hemiLight = new THREE.HemisphereLight(0xd2ebff, 0xf3cc94, 0.86);
    scene.add(hemiLight);

    // Primary afternoon sun slanting through the right picture window mullions
    const sunLight = new THREE.DirectionalLight(0xfff0d4, 2.18);
    sunLight.position.set(7.6, 5.2, 1.8);
    sunLight.target.position.set(-0.6, 0.2, 0.25);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 1.5;
    sunLight.shadow.camera.far = 16.5;
    sunLight.shadow.camera.left = -4.8;
    sunLight.shadow.camera.right = 4.8;
    sunLight.shadow.camera.top = 3.6;
    sunLight.shadow.camera.bottom = -3.6;
    sunLight.shadow.bias = -0.00035;
    sunLight.shadow.normalBias = 0.012;
    sunLight.shadow.radius = 1.6;
    scene.add(sunLight);
    scene.add(sunLight.target);

    // Restrained cool sky bounce fill from opposite side (preserves crisp shadow form)
    const fillLight = new THREE.DirectionalLight(0xcfe8ff, 0.34);
    fillLight.position.set(-5.2, 3.4, 3.6);
    scene.add(fillLight);

    // Warm 3-point indoor lamp rig (reading floor lamp + center ceiling pendants + right sconce)
    const readingCornerLight = new THREE.PointLight(0xffcf82, 4.5, 9.5, 1.45);
    readingCornerLight.position.set(-2.85, 1.72, 1.12);
    scene.add(readingCornerLight);

    const centerIndoorLight = new THREE.PointLight(0xffd896, 5.2, 10.5, 1.45);
    centerIndoorLight.position.set(0.0, 2.22, 0.42);
    scene.add(centerIndoorLight);

    const rightIndoorLight = new THREE.PointLight(0xffd088, 3.8, 9.0, 1.45);
    rightIndoorLight.position.set(2.2, 1.98, -0.35);
    scene.add(rightIndoorLight);

    // Warm sunlight bounce off the right birch window sill into the room
    const windowBounceLight = new THREE.PointLight(0xffe5ad, 2.4, 8.8, 1.4);
    windowBounceLight.position.set(3.35, 1.25, 0.72);
    scene.add(windowBounceLight);

    // Build 4-wall enclosed classroom (with view-adaptive cutaway) + 8 interactive furniture pieces
    const envRig = buildClassroom3DEnvironment();
    scene.add(envRig.root);
    envRig.updateCutaway(camera.position, false);
    let skinLayer: Classroom3DSkinLayer | null = null;

    // Debug overlay group (walkability tiles + colliders + dynamic paths)
    const debugGroup = new THREE.Group();
    debugGroup.visible = false;
    scene.add(debugGroup);

    const gridTileGroup = new THREE.Group();
    const walkableMat = new THREE.MeshBasicMaterial({
      color: 0x2aba7a,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    const blockedMat = new THREE.MeshBasicMaterial({
      color: 0xd3363f,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
    });
    const tileGeo = new THREE.PlaneGeometry(0.46, 0.46);
    for (let row = 2; row < WALKABILITY.length; row += 1) {
      for (let col = 0; col < WALKABILITY[row].length; col += 1) {
        const wPos = pixelToWorld3D((col + 0.5) * TILE_SIZE, (row + 0.5) * TILE_SIZE);
        const tile = new THREE.Mesh(
          tileGeo,
          WALKABILITY[row][col] === 1 ? walkableMat : blockedMat,
        );
        tile.rotation.x = -Math.PI / 2;
        tile.position.set(wPos.x, 0.015, wPos.z);
        gridTileGroup.add(tile);
      }
    }
    for (const furn of CLASSROOM_3D_FURNITURE) {
      const boxGeo = new THREE.BoxGeometry(
        furn.maxX - furn.minX,
        Math.max(0.03, furn.topY),
        furn.maxZ - furn.minZ,
      );
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(boxGeo),
        new THREE.LineBasicMaterial({
          color: furn.colliderKind === 'solid' ? 0xe14b4b : 0x6b4ce6,
        }),
      );
      edges.position.set(
        (furn.minX + furn.maxX) / 2,
        Math.max(0.03, furn.topY) / 2,
        (furn.minZ + furn.maxZ) / 2,
      );
      boxGeo.dispose();
      gridTileGroup.add(edges);
    }
    debugGroup.add(gridTileGroup);

    const dynamicPathsGroup = new THREE.Group();
    debugGroup.add(dynamicPathsGroup);

    // Stage 3 deterministic zero-allocation 60 Hz physics & spring kernel
    const sim = createClassroom3DSim();
    const faceTextures = createTerminalFaceTextureSet();
    const charTextures = createCharacterMaterialTextures();

    // Load modular GLB templates
    const loader = new GLTFLoader();
    const templates = new Map<AgentCharacterVariant, THREE.Group>();
    const agentRigs = new Map<string, CharacterRigInstance>();
    const agentSlotMap = new Map<string, number>();
    let roamerRig: CharacterRigInstance | null = null;
    let roamerRigVariant: AgentCharacterVariant = roamVariantRef.current;
    let roamerRigKey = '';

    // 「界面设置」里的 3D 宝宝风格：平滑模型等用户选了才下载，下载好之前先用像素块
    const smoothTemplates = new Map<AgentCharacterVariant, THREE.Group>();
    let smoothRequested = false;
    const requestSmoothTemplates = () => {
      if (smoothRequested) return;
      smoothRequested = true;
      for (const [variant, url] of Object.entries(SMOOTH_CHARACTER_GLB_URLS) as [AgentCharacterVariant, string][]) {
        loader.load(
          url,
          (gltf) => {
            if (!disposed) smoothTemplates.set(variant, gltf.scene);
          },
          undefined,
          () => {
            // 平滑模型载入失败就继续用像素块
          },
        );
      }
    };
    const templateFor = (variant: AgentCharacterVariant): { template: THREE.Group | undefined; key: string } => {
      if (characterStyleRef.current === 'smooth' && SMOOTH_CHARACTER_GLB_URLS[variant]) {
        requestSmoothTemplates();
        const smooth = smoothTemplates.get(variant);
        if (smooth) return { template: smooth, key: `smooth:${variant}` };
      }
      return { template: templates.get(variant), key: `voxel:${variant}` };
    };

    // Real-time lighting applier driven by auto hourly solar mode or custom /family sliders
    const applySceneLighting = (lighting: ResolvedClassroomLighting) => {
      sunLight.position.set(
        lighting.sunPosition[0],
        lighting.sunPosition[1],
        lighting.sunPosition[2],
      );
      sunLight.intensity = lighting.sunPhysicalIntensity;
      sunLight.color.setHex(lighting.sunColorHex);

      hemiLight.color.setHex(lighting.hemiSkyHex);
      hemiLight.groundColor.setHex(lighting.hemiGroundHex);
      hemiLight.intensity = lighting.hemiIntensity;

      fillLight.color.setHex(lighting.fillColorHex);
      fillLight.intensity = lighting.fillIntensity;

      readingCornerLight.intensity = lighting.indoorLampIntensity;
      centerIndoorLight.intensity = lighting.indoorCenterLampIntensity;
      rightIndoorLight.intensity = lighting.indoorRightLampIntensity;
      windowBounceLight.intensity = lighting.windowBounceIntensity;

      scene.environmentIntensity = lighting.envIntensity;
      if (scene.background instanceof THREE.Color) {
        scene.background.setHex(lighting.skyBgHex);
      }
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.setHex(lighting.fogHex);
      }
      renderer.toneMappingExposure = lighting.exposure;

      envRig.updateLighting(lighting);
      skinLayer?.updateLighting(lighting);

      agentRigs.forEach((rig) => {
        if (rig.rabbitFur) {
          updateRabbitFurLighting(rig.rabbitFur, lighting);
        }
      });
      if (roamerRig?.rabbitFur) {
        updateRabbitFurLighting(roamerRig.rabbitFur, lighting);
      }
    };
    applyLightingFnRef.current = applySceneLighting;
    applySceneLighting(resolvedLightingRef.current);

    // Festive skin layer (outdoor snow + indoor decor), swapped live when the skin changes
    const applySkin = (skinId: ClassroomSkinId) => {
      if ((skinLayer?.skinId ?? 'default') === skinId) return;
      skinLayer?.dispose();
      // Solid skin decorations (e.g. the Christmas tree) block agents & the WASD visitor
      sim.setDecorColliders(getClassroomSkin(skinId).obstacles.map((o) => o.world3D));
      skinLayer = buildClassroom3DSkinLayer(skinId, {
        root: envRig.root,
        anchors: envRig.skinAnchors,
        setSnowyScenery: envRig.setSnowyScenery,
      });
      skinLayer?.updateLighting(resolvedLightingRef.current);
    };
    applySkinFnRef.current = applySkin;
    applySkin(skinIdRef.current);

    let disposed = false;

    const rebuildRoamerRig = (variant: AgentCharacterVariant) => {
      const { template: tpl, key } = templateFor(variant);
      if (!tpl) return;
      if (roamerRig) {
        scene.remove(roamerRig.root);
        disposeCharacterRig(roamerRig);
      }
      roamerRig = instantiateCharacterRig(
        tpl,
        variant,
        'classic',
        '__visitor_roamer__',
        '#297db6',
        charTextures,
      );
      roamerRig.selectionRing.visible = true;
      roamerRig.root.visible = controlTargetRef.current.kind === 'visitor';
      if (roamerRig.rabbitFur) {
        updateRabbitFurLighting(roamerRig.rabbitFur, resolvedLightingRef.current);
      }
      if (roamerRig.faceScreenMat) {
        const tex = faceTextures.get('roamer');
        roamerRig.faceScreenMat.map = tex;
        roamerRig.faceScreenMat.emissiveMap = tex;
        roamerRig.faceScreenMat.needsUpdate = true;
      }
      roamerRigVariant = variant;
      roamerRig.templateKey = key;
      roamerRigKey = key;
      scene.add(roamerRig.root);
    };

    Promise.all(
      VARIANTS.map(
        (variant) =>
          new Promise<void>((resolve, reject) => {
            loader.load(
              CHARACTER_GLB_URLS[variant],
              (gltf) => {
                if (disposed) return resolve();
                templates.set(variant, gltf.scene);
                resolve();
              },
              undefined,
              (err) => reject(err),
            );
          }),
      ),
    )
      .then(() => {
        if (disposed) return;
        rebuildRoamerRig(roamVariantRef.current);
        setModelsLoaded(true);
      })
      .catch(() => {
        if (!disposed) {
          onFallbackTo2DRef.current('3D 角色模型载入失败，已自动切回 2D 像素教室。');
        }
      });

    // Camera helper callbacks exposed to HUD buttons
    resetCameraFnRef.current = () => {
      camera.position.copy(OVERVIEW_CAM_POS);
      controls.target.copy(OVERVIEW_CAM_TARGET);
      controls.update();
    };

    recenterRoamerCameraFnRef.current = () => {
      const rx = sim.roamer[RM_X];
      const ry = sim.roamer[RM_Y];
      const rz = sim.roamer[RM_Z];
      const yaw = sim.roamer[RM_YAW];
      const dist = 1.62;
      followDistance = dist;
      lastFollowArmLength = dist;
      camera.position.set(
        rx - Math.sin(yaw) * dist,
        ry + 0.96,
        rz - Math.cos(yaw) * dist,
      );
      clampIndoorCameraPosition(camera);
      controls.target.set(rx, ry + 0.36, rz);
      controls.update();
    };

    // Helper to resolve whether the currently selected agent is an owned visible baby
    const getSelectedOwnedAgentId = (): string | null => {
      const selId = selectedAgentIdRef.current;
      if (!selId || !ownedAgentIdSetRef.current.has(selId)) return null;
      const found = agentsRef.current.find(
        (candidate) => candidate.id === selId && candidate.visible,
      );
      return found ? found.id : null;
    };

    // Keyboard controls: WASD instantly takes over selected owned baby; Space/Arrows only intercepted while piloting
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.repeat && (event.code === 'ShiftLeft' || event.code === 'ShiftRight')) {
        return;
      }
      const action = resolveKeyboardControlAction({
        code: event.code,
        controlTarget: controlTargetRef.current,
        selectedOwnedAgentId: getSelectedOwnedAgentId(),
        allowJump: true,
        allowRecenter:
          controlTargetRef.current.kind === 'visitor' ||
          followSelectedRef.current,
        allowGaitToggle: true,
        isEditableTarget: isEditableEventTarget(event.target),
      });
      if (action.type === 'ignore') return;
      if (action.type === 'toggle-gait') {
        event.preventDefault();
        toggleActiveGaitFnRef.current();
        return;
      }
      if (action.type === 'release') {
        event.preventDefault();
        controlTargetRef.current = { kind: 'none' };
        keysRef.current = { w: false, a: false, s: false, d: false, space: false };
        touchInputRef.current = { moveX: 0, moveZ: 0, jump: false };
        onReleaseControlRef.current();
        return;
      }
      if (action.type === 'recenter') {
        event.preventDefault();
        recenterRoamerCameraFnRef.current();
        return;
      }
      event.preventDefault();
      if (action.autoTakeOverAgentId) {
        controlTargetRef.current = {
          kind: 'owned-agent',
          agentId: action.autoTakeOverAgentId,
        };
        onStartOwnedControlRef.current(action.autoTakeOverAgentId);
      }
      keysRef.current[action.key] = true;
    };

    const onKeyUp = (event: KeyboardEvent) => {
      switch (event.code) {
        case 'KeyW':
        case 'ArrowUp':
          keysRef.current.w = false;
          break;
        case 'KeyS':
        case 'ArrowDown':
          keysRef.current.s = false;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          keysRef.current.a = false;
          break;
        case 'KeyD':
        case 'ArrowRight':
          keysRef.current.d = false;
          break;
        case 'Space':
          keysRef.current.space = false;
          break;
        default:
          break;
      }
    };

    const onWindowBlur = () => {
      keysRef.current = { w: false, a: false, s: false, d: false, space: false };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    // Pointer click raycasting (distinguished from orbit drags)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const onPointerDown = (event: PointerEvent) => {
      pointerDownX = event.clientX;
      pointerDownY = event.clientY;
    };

    const onPointerUp = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY) > 6) {
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      // Check agents first
      const rigRoots = Array.from(agentRigs.values())
        .filter((r) => r.root.visible)
        .map((r) => r.root);
      const agentHits = raycaster.intersectObjects(rigRoots, true);
      if (agentHits.length > 0) {
        const hitAgentId = agentHits[0].object.userData.agentId as string | undefined;
        if (hitAgentId && hitAgentId !== '__visitor_roamer__') {
          onSelectAgentRef.current(hitAgentId, { clientX: event.clientX, clientY: event.clientY });
          return;
        }
      }

      // 平时点书架、写画桌直接进学习区和 Skill 分享区
      if (!canInteractPropsRef.current) {
        const zoneHits = raycaster.intersectObjects(envRig.interactiveMeshes, false);
        const zone = zoneLinkForProp(zoneHits[0]?.object.userData.propId as string | undefined);
        if (zone) onOpenZoneRef.current(zone);
        return;
      }

      // Check interactive furniture props when admin panel is active
      if (canInteractPropsRef.current) {
        const propHits = raycaster.intersectObjects(envRig.interactiveMeshes, false);
        if (propHits.length > 0) {
          const actionState = propHits[0].object.userData.actionState as
            | AgentTaskState
            | undefined;
          if (actionState) {
            onTriggerPropActionRef.current(actionState);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Responsive ResizeObserver
    const syncSize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      const pixelH = PIXEL_RENDER_HEIGHT;
      const pixelW = Math.max(160, Math.round(pixelH * (w / h)));
      pixelPipeline.setPixelSize(pixelW, pixelH);
    };
    syncSize();
    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(container);

    // Reusable scratch vectors (zero per-frame allocations)
    const projVec = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const deltaTarget = new THREE.Vector3();
    const desiredCamPos = new THREE.Vector3();
    const boomDir = new THREE.Vector3();
    const camDir = new THREE.Vector3();

    let animFrame = 0;
    let prevTime = performance.now();
    let lastOverlaySync = 0;
    let lastDebugSync = 0;
    let lastPosePublish = 0;
    let activePilotKey: string | null = null;
    let activePilotAgentId: string | null = null;

    const resetRigRoamerVisuals = (rig: CharacterRigInstance | undefined) => {
      if (!rig) return;
      rig.root.scale.set(1, 1, 1);
      const shadowMat = rig.contactShadow.material as THREE.MeshBasicMaterial;
      shadowMat.opacity = 0.9;
      rig.contactShadow.scale.setScalar(1.0);
      rig.contactShadow.position.y = 0.007;
    };

    const applyRoamerPhysicsToRig = (
      rig: CharacterRigInstance,
      elapsedSec: number,
      isVisitor: boolean,
      gait: MovementGait,
    ) => {
      const rx = sim.roamer[RM_X];
      const ry = sim.roamer[RM_Y];
      const rz = sim.roamer[RM_Z];
      const ryaw = sim.roamer[RM_YAW];
      const rwheel = sim.roamer[RM_WHEEL_ANGLE];
      const squash = sim.roamer[RM_SQUASH];
      const rpitch = sim.roamer[RM_PITCH_TILT];
      const rSpX = sim.roamer[RM_SPRING_X];
      const rSpZ = sim.roamer[RM_SPRING_Z];
      const grounded = sim.roamer[RM_GROUNDED] > 0.5;
      const horizSpeed = Math.hypot(sim.roamer[RM_VX], sim.roamer[RM_VZ]);
      const hopLift =
        grounded && gait === 'hop' && horizSpeed > 0.06
          ? Math.abs(Math.sin(gaitHopPhase(rwheel))) * 0.042
          : 0;

      rig.root.position.set(rx, ry + hopLift, rz);
      rig.root.rotation.set(0, ryaw, 0);
      const sy = Math.max(0.74, Math.min(1.24, 1 - squash));
      const sxz = 1 / Math.sqrt(sy);
      rig.root.scale.set(sxz, sy, sxz);

      const shadowMat = rig.contactShadow.material as THREE.MeshBasicMaterial;
      shadowMat.opacity = grounded ? 0.9 : 0.35;
      rig.contactShadow.scale.setScalar(
        grounded ? Math.max(0.82, 1 - hopLift * 3.5) : 0.75,
      );
      rig.contactShadow.position.y = grounded ? 0.007 - hopLift : 0.007;

      if (rig.wheelL) rig.wheelL.rotation.x = rwheel;
      if (rig.wheelR) rig.wheelR.rotation.x = rwheel;
      if (rig.caster) rig.caster.rotation.x = rwheel * 2.0;
      if (rig.torso) {
        rig.torso.position.y = rig.torsoBaseY;
        rig.torso.rotation.x = rpitch;
        rig.torso.rotation.z = 0;
      }
      if (rig.head) {
        rig.head.position.y = rig.headBaseY;
        rig.head.rotation.x = rpitch * 0.7;
        rig.head.rotation.z = 0;
      }
      if (rig.antennaPivot) {
        rig.antennaPivot.rotation.z = -rSpX * 1.1;
        rig.antennaPivot.rotation.x = rSpZ * 1.1;
      }
      if (rig.variant === 'rabbit') {
        const rStride = grounded
          ? horizSpeed > 0.06
            ? Math.sin(gaitHopPhase(rwheel)) * 0.42
            : 0
          : 0.35;
        if (rig.legL) rig.legL.rotation.x = rStride;
        if (rig.legR) rig.legR.rotation.x = grounded ? -rStride : 0.35;
        const rEarIdle = Math.sin(elapsedSec * 3.6) * 0.045;
        if (rig.earL) {
          rig.earL.rotation.x = rSpZ * 0.85 + rEarIdle + (grounded ? 0 : -0.22);
          rig.earL.rotation.z = 0.04 - rSpX * 0.75;
        }
        if (rig.earR) {
          rig.earR.rotation.x = rSpZ * 0.85 - rEarIdle + (grounded ? 0 : -0.22);
          rig.earR.rotation.z = -0.04 - rSpX * 0.75;
        }
        if (rig.tail) {
          rig.tail.rotation.y = Math.sin(elapsedSec * 6.5) * 0.16 - rSpX * 0.5;
        }
      }
      if (rig.armL && rig.armR) {
        if (!grounded) {
          rig.armL.rotation.set(-0.7, 0, 0.72);
          rig.armR.rotation.set(-0.7, 0, -0.72);
        } else {
          const sw = horizSpeed > 0.06 ? Math.sin(gaitArmPhase(rwheel)) * 0.22 : 0;
          rig.armL.rotation.set(sw, 0, 0.42);
          rig.armR.rotation.set(-sw, 0, -0.42);
        }
      }
      if (rig.faceScreenMat && !isVisitor) {
        const expr: TerminalFaceExpression =
          !grounded || horizSpeed > 0.08 ? 'roamer' : 'idle';
        if (rig.lastExpression !== expr) {
          const tex = faceTextures.get(expr);
          rig.faceScreenMat.map = tex;
          rig.faceScreenMat.emissiveMap = tex;
          rig.faceScreenMat.needsUpdate = true;
          rig.lastExpression = expr;
        }
      }
    };

    const animate = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0, (now - prevTime) / 1000));
      prevTime = now;
      const elapsedSec = now * 0.001;

      // Rebuild roamer rig if user switched visitor character variant
      if (
        templates.size === VARIANTS.length &&
        (roamerRigVariant !== roamVariantRef.current || roamerRigKey !== templateFor(roamVariantRef.current).key)
      ) {
        rebuildRoamerRig(roamVariantRef.current);
      }

      // 1. Reconcile live AI agents from shared ClassroomSimulation ref
      const currentAgents = agentsRef.current;
      const activeIds = new Set<string>();
      const desiredControlTarget = controlTargetRef.current;
      const desiredPilotKey =
        desiredControlTarget.kind === 'owned-agent'
          ? 'owned:' + desiredControlTarget.agentId
          : desiredControlTarget.kind === 'visitor'
            ? 'visitor'
            : null;

      // Ensure slots & rigs exist for all agents before handling pilot transitions
      for (const agent of currentAgents) {
        activeIds.add(agent.id);
        let slot = agentSlotMap.get(agent.id);
        if (slot === undefined) {
          const used = new Set(agentSlotMap.values());
          for (let candidate = 0; candidate < SIM_MAX_AGENTS; candidate += 1) {
            if (!used.has(candidate)) {
              slot = candidate;
              agentSlotMap.set(agent.id, candidate);
              break;
            }
          }
        }
        if (slot === undefined) continue;

        const isActivePilotSlot =
          activePilotKey !== null && activePilotAgentId === agent.id;
        if (!isActivePilotSlot) {
          const worldTarget = pixelToWorld3D(agent.x, agent.y);
          const yaw = agent.moving
            ? directionToYaw(agent.direction)
            : desiredIdleYaw(agent.taskState, agent.direction);
          sim.syncAgentSlot(slot, agent.visible, worldTarget.x, worldTarget.z, yaw, false);
        }

        // Instantiate / update 3D rig once GLBs are loaded
        const { template, key: templateKey } = templateFor(agent.character);
        if (template) {
          let rig = agentRigs.get(agent.id);
          if (rig && (rig.variant !== agent.character || rig.templateKey !== templateKey)) {
            scene.remove(rig.root);
            disposeCharacterRig(rig);
            agentRigs.delete(agent.id);
            rig = undefined;
          }
          if (!rig) {
            rig = instantiateCharacterRig(
              template,
              agent.character,
              agent.appearancePreset,
              agent.id,
              agent.color,
              charTextures,
            );
            rig.templateKey = templateKey;
            if (rig.rabbitFur) {
              updateRabbitFurLighting(rig.rabbitFur, resolvedLightingRef.current);
            }
            agentRigs.set(agent.id, rig);
            scene.add(rig.root);
          } else if (rig.appearancePreset !== agent.appearancePreset) {
            if (rig.variant === 'rabbit' && rig.rabbitFur) {
              updateRabbitFurPalette(
                rig.rabbitFur,
                getRabbitColorway(agent.appearancePreset),
              );
            } else {
              applyColorwayToRig(
                rig.root,
                agent.character,
                agent.appearancePreset,
                charTextures,
              );
            }
            rig.appearancePreset = agent.appearancePreset;
          }
          rig.root.visible = agent.visible;
          const ringMat = rig.selectionRing.material as THREE.MeshBasicMaterial;
          ringMat.color.set(agent.color);
          rig.selectionRing.visible = agent.visible && agent.id === selectedAgentIdRef.current;
        }
      }

      // Clean up removed agents
      for (const [id, rig] of Array.from(agentRigs.entries())) {
        if (!activeIds.has(id)) {
          scene.remove(rig.root);
          disposeCharacterRig(rig);
          agentRigs.delete(id);
          const slot = agentSlotMap.get(id);
          if (slot !== undefined) {
            sim.syncAgentSlot(slot, false, 0, 0, 0, true);
            agentSlotMap.delete(id);
          }
        }
      }

      // 1b. Reconcile pilot handoff (release previous -> acquire next) with zero frame gap
      if (activePilotKey !== desiredPilotKey) {
        const wasVisitor = activePilotKey === 'visitor';
        if (activePilotAgentId) {
          const prevAgent = currentAgents.find((a) => a.id === activePilotAgentId);
          const prevSlot = agentSlotMap.get(activePilotAgentId);
          resetRigRoamerVisuals(agentRigs.get(activePilotAgentId));
          if (prevSlot !== undefined && prevAgent && prevAgent.visible) {
            const hasPendingAiPath = prevAgent.path.length > 0 || prevAgent.moving;
            if (hasPendingAiPath) {
              const targetW = pixelToWorld3D(prevAgent.x, prevAgent.y);
              const targetYaw = desiredIdleYaw(prevAgent.taskState, prevAgent.direction);
              sim.releaseRoamerToAgentSlot(
                prevSlot,
                targetW.x,
                targetW.z,
                targetYaw,
              );
            } else {
              const resolved = sim.releaseRoamerToAgentSlot(prevSlot);
              const resolvedPx = world3DToPixel(resolved.x, resolved.z);
              onSyncControlledAgent2DPositionRef.current(
                prevAgent.id,
                resolvedPx.x,
                resolvedPx.y,
                yawToDirection(resolved.yaw),
                false,
              );
            }
          } else {
            sim.setRoamerActive(false);
          }
          presenceTransportRef.current.clearLocalPose(activePilotAgentId);
        } else if (wasVisitor) {
          sim.setRoamerActive(false);
          if (roamerRig) roamerRig.root.visible = false;
          if (!desiredPilotKey && !followSelectedRef.current) {
            resetCameraFnRef.current();
          }
        }

        activePilotKey = null;
        activePilotAgentId = null;

        if (desiredControlTarget.kind === 'owned-agent') {
          const nextAgent = currentAgents.find(
            (a) => a.id === desiredControlTarget.agentId && a.visible,
          );
          const nextSlot = agentSlotMap.get(desiredControlTarget.agentId);
          if (nextAgent && nextSlot !== undefined) {
            const base = nextSlot * SIM_AGENT_STRIDE;
            const hasSimPos =
              Number.isFinite(sim.agents[base + AG_X]) &&
              Number.isFinite(sim.agents[base + AG_Z]) &&
              (sim.agents[base + AG_X] !== 0 || sim.agents[base + AG_Z] !== 0);
            const fallbackW = pixelToWorld3D(nextAgent.x, nextAgent.y);
            const startX = hasSimPos ? sim.agents[base + AG_X] : fallbackW.x;
            const startZ = hasSimPos ? sim.agents[base + AG_Z] : fallbackW.z;
            const startYaw = hasSimPos
              ? sim.agents[base + AG_YAW]
              : directionToYaw(nextAgent.direction);
            sim.syncAgentSlot(nextSlot, false, 0, 0, 0, true);
            sim.resetRoamer(startX, startZ, startYaw);
            sim.setRoamerActive(true);
            if (roamerRig) roamerRig.root.visible = false;
            activePilotKey = desiredPilotKey;
            activePilotAgentId = nextAgent.id;
            if (followSelectedRef.current) {
              recenterRoamerCameraFnRef.current();
            }
          }
        } else if (desiredControlTarget.kind === 'visitor') {
          sim.resetRoamer(0, 0.55, Math.PI);
          sim.setRoamerActive(true);
          if (roamerRig) roamerRig.root.visible = true;
          recenterRoamerCameraFnRef.current();
          activePilotKey = 'visitor';
          activePilotAgentId = null;
        }
      }

      // Auto-release if piloted owned agent vanished/became invisible
      if (activePilotAgentId) {
        const pilotedAgent = currentAgents.find(
          (a) => a.id === activePilotAgentId && a.visible,
        );
        if (!pilotedAgent) {
          resetRigRoamerVisuals(agentRigs.get(activePilotAgentId));
          sim.setRoamerActive(false);
          presenceTransportRef.current.clearLocalPose(activePilotAgentId);
          activePilotKey = null;
          activePilotAgentId = null;
          onReleaseControlRef.current();
        }
      }

      // 2. Feed roamer keyboard/touch inputs relative to camera azimuth
      const pilotActive = activePilotKey !== null;
      if (pilotActive) {
        camera.getWorldDirection(camDir);
        const camYaw = Math.atan2(-camDir.x, -camDir.z);
        const moveX =
          (keysRef.current.d ? 1 : 0) -
          (keysRef.current.a ? 1 : 0) +
          touchInputRef.current.moveX;
        const moveZ =
          (keysRef.current.w ? 1 : 0) -
          (keysRef.current.s ? 1 : 0) +
          touchInputRef.current.moveZ;
        const jumpPressed = keysRef.current.space || touchInputRef.current.jump;
        if (touchInputRef.current.jump) touchInputRef.current.jump = false;
        sim.setRoamerInput({ moveX, moveZ, jumpPressed, cameraYaw: camYaw });
      }

      // 3. Step Stage 3 zero-allocation 60 Hz physics kernel
      sim.step(dt);

      // 4. Apply physics transforms & expressive task animations to AI agent rigs
      for (const agent of currentAgents) {
        if (agent.id === activePilotAgentId) continue;
        const rig = agentRigs.get(agent.id);
        const slot = agentSlotMap.get(agent.id);
        if (!rig || slot === undefined || !agent.visible) continue;

        const base = slot * SIM_AGENT_STRIDE;
        const ax = sim.agents[base + AG_X];
        const ay = sim.agents[base + AG_Y];
        const az = sim.agents[base + AG_Z];
        const yaw = sim.agents[base + AG_YAW];
        const wheelAngle = sim.agents[base + AG_WHEEL_ANGLE];
        const pitchTilt = sim.agents[base + AG_PITCH_TILT];
        const rollTilt = sim.agents[base + AG_ROLL_TILT];
        const springX = sim.agents[base + AG_SPRING_X];
        const springZ = sim.agents[base + AG_SPRING_Z];

        const agentGait = resolveAgentMovementGait(
          agent.id,
          rig.variant,
          gaitOverridesRef.current,
        );
        const emoteNow = performance.now();
        const hopLift =
          agent.emoteUntil !== undefined && agent.emoteUntil > emoteNow && !agent.moving
            ? Math.abs(Math.sin(emoteNow / 120)) * 0.07
            : agentGait === 'hop' && agent.moving
              ? Math.abs(Math.sin(gaitHopPhase(wheelAngle))) * 0.042
              : 0;
        rig.root.position.set(ax, ay + hopLift, az);
        rig.root.rotation.set(0, yaw, 0);

        // Keep grounded contact shadow flush on the floor during hops
        rig.contactShadow.position.y = 0.007 - hopLift;
        const hopShadowScale = Math.max(0.82, 1 - hopLift * 3.5);
        rig.contactShadow.scale.setScalar(hopShadowScale);

        if (rig.wheelL) rig.wheelL.rotation.x = wheelAngle;
        if (rig.wheelR) rig.wheelR.rotation.x = wheelAngle;
        if (rig.caster) rig.caster.rotation.x = wheelAngle * 2.0;

        // Gentle suspension bob & acceleration pitch/roll
        const phase = elapsedSec * 3.6 + slot * 1.3;
        const idleBob = Math.sin(phase) * 0.007;
        if (rig.torso) {
          rig.torso.position.y = rig.torsoBaseY + idleBob;
          rig.torso.rotation.x = pitchTilt;
          rig.torso.rotation.z = rollTilt;
        }
        if (rig.head) {
          rig.head.position.y = rig.headBaseY + idleBob * 1.35;
          rig.head.rotation.x =
            pitchTilt * 0.8 + (agent.taskState === 'writing' && !agent.moving ? 0.18 : 0);
          rig.head.rotation.z =
            rollTilt * 0.8 +
            (agent.taskState === 'error' && !agent.moving ? Math.sin(elapsedSec * 9) * 0.09 : 0);
        }
        if (rig.antennaPivot) {
          rig.antennaPivot.rotation.z = -springX * 0.9;
          rig.antennaPivot.rotation.x = springZ * 0.9;
        }
        if (rig.variant === 'rabbit') {
          const stride = agent.moving ? Math.sin(gaitHopPhase(wheelAngle)) * 0.42 : 0;
          if (rig.legL) rig.legL.rotation.x = stride;
          if (rig.legR) rig.legR.rotation.x = -stride;
          const earIdle = Math.sin(phase * 1.15) * 0.05;
          if (rig.earL) {
            rig.earL.rotation.x = springZ * 0.75 + earIdle;
            rig.earL.rotation.z = 0.04 - springX * 0.65;
          }
          if (rig.earR) {
            rig.earR.rotation.x = springZ * 0.75 - earIdle;
            rig.earR.rotation.z = -0.04 - springX * 0.65;
          }
          if (rig.tail) {
            rig.tail.rotation.y = Math.sin(phase * 1.9) * 0.14 - springX * 0.45;
          }
        }

        // Expressive arm poses per task state
        if (rig.armL && rig.armR) {
          if (agent.moving) {
            const swing = Math.sin(gaitArmPhase(wheelAngle)) * 0.25;
            rig.armL.rotation.set(swing, 0, 0.42);
            rig.armR.rotation.set(-swing, 0, -0.42);
          } else if (agent.taskState === 'writing') {
            rig.armR.rotation.set(-0.62 + Math.sin(elapsedSec * 9.5) * 0.18, 0, -0.22);
            rig.armL.rotation.set(-0.32, 0, 0.35);
          } else if (agent.taskState === 'researching') {
            rig.armL.rotation.set(-0.55 + Math.sin(elapsedSec * 3.2) * 0.06, 0, 0.24);
            rig.armR.rotation.set(-0.55 - Math.sin(elapsedSec * 3.2) * 0.06, 0, -0.24);
          } else if (agent.taskState === 'executing') {
            rig.armL.rotation.set(-0.52 + Math.sin(elapsedSec * 6.5) * 0.22, 0, 0.26);
            rig.armR.rotation.set(-0.52 - Math.sin(elapsedSec * 6.5) * 0.22, 0, -0.26);
          } else if (agent.taskState === 'syncing') {
            const pulse = -0.45 + Math.sin(elapsedSec * 5.2) * 0.14;
            rig.armL.rotation.set(pulse, 0, 0.55);
            rig.armR.rotation.set(pulse, 0, -0.55);
          } else if (agent.taskState === 'error') {
            const wiggle = Math.sin(elapsedSec * 12) * 0.24;
            rig.armL.rotation.set(-0.4 + wiggle, 0, 0.65);
            rig.armR.rotation.set(-0.4 - wiggle, 0, -0.65);
          } else {
            rig.armL.rotation.set(Math.sin(phase) * 0.06, 0, 0.42);
            rig.armR.rotation.set(-Math.sin(phase) * 0.06, 0, -0.42);
          }
        }

        // Dynamic pixel Terminal Face texture (with natural periodic blinking)
        if (rig.faceScreenMat) {
          const blinkCycle = (elapsedSec + slot * 0.73) % 3.8;
          const isBlinking =
            !agent.moving &&
            agent.taskState === 'idle' &&
            blinkCycle > 3.64;
          const expr: TerminalFaceExpression = isBlinking
            ? 'blink'
            : agent.moving
              ? 'moving'
              : agent.taskState;
          if (rig.lastExpression !== expr) {
            const tex = faceTextures.get(expr);
            rig.faceScreenMat.map = tex;
            rig.faceScreenMat.emissiveMap = tex;
            rig.faceScreenMat.needsUpdate = true;
            rig.lastExpression = expr;
          }
        }
      }

      // 5. Apply roamer physics transform to either owned baby rig or visitor roamer rig
      if (activePilotAgentId) {
        const ownedRig = agentRigs.get(activePilotAgentId);
        const ownedAgent = currentAgents.find((a) => a.id === activePilotAgentId);
        if (ownedRig && ownedAgent && ownedAgent.visible) {
          const ownedGait = resolveAgentMovementGait(
            ownedAgent.id,
            ownedRig.variant,
            gaitOverridesRef.current,
          );
          applyRoamerPhysicsToRig(ownedRig, elapsedSec, false, ownedGait);
          ownedRig.selectionRing.visible = true;
          const rx = sim.roamer[RM_X];
          const ry = sim.roamer[RM_Y];
          const rz = sim.roamer[RM_Z];
          const ryaw = sim.roamer[RM_YAW];
          const rvx = sim.roamer[RM_VX];
          const rvz = sim.roamer[RM_VZ];
          const horizSpeed = Math.hypot(rvx, rvz);
          const dir = yawToDirection(ryaw);
          const moving = horizSpeed > 0.06;
          const px = world3DToPixel(rx, rz);
          onSyncControlledAgent2DPositionRef.current(
            activePilotAgentId,
            px.x,
            px.y,
            dir,
            moving,
          );
          if (now - lastPosePublish > 50) {
            lastPosePublish = now;
            presenceTransportRef.current.publishLocalPose({
              agentId: activePilotAgentId,
              mode: presenceTransportRef.current.mode,
              x: rx,
              y: ry,
              z: rz,
              yaw: ryaw,
              vx: rvx,
              vz: rvz,
              grounded: sim.roamer[RM_GROUNDED] > 0.5,
              moving,
              gait: ownedGait,
              direction: dir,
              action: ownedAgent.taskState,
              updatedAt: Date.now(),
            });
          }
        }
      } else if (roamerRig && activePilotKey === 'visitor') {
        const visitorGait =
          visitorGaitOverrideRef.current ??
          defaultMovementGaitForVariant(roamerRig.variant);
        applyRoamerPhysicsToRig(roamerRig, elapsedSec, true, visitorGait);
      }

      // 6. Animate entrance door leaf & glowing station beacons
      const door = doorRef.current;
      const doorElapsed = Math.max(0, now - door.phaseStartedAt);
      const doorProgress = Math.min(1, doorElapsed / DOOR_TRANSITION_MS);
      const openAmount =
        door.phase === 'open'
          ? 1
          : door.phase === 'opening'
            ? doorProgress
            : door.phase === 'closing'
              ? 1 - doorProgress
              : 0;
      envRig.doorLeafPivot.rotation.y = -openAmount * (Math.PI * 0.46);
      skinLayer?.update(dt, elapsedSec);

      const syncMat = envRig.syncOrbMesh.material as THREE.MeshStandardMaterial;
      syncMat.emissiveIntensity = 0.75 + Math.sin(elapsedSec * 3.4) * 0.35;
      const repairMat = envRig.repairLampMesh.material as THREE.MeshStandardMaterial;
      repairMat.emissiveIntensity = 0.65 + Math.sin(elapsedSec * 5.2) * 0.35;

      // 7. Update camera (decoupled: overview stays open during owned-baby control unless followSelected is enabled)
      const isVisitorCamera = activePilotKey === 'visitor';
      const isOwnedFollowCamera =
        activePilotAgentId !== null && followSelectedRef.current;
      // Follow camera may leave the room: walls between camera and character hide (dollhouse
      // cutaway) exactly like the overview, instead of the walls pushing the camera in
      const indoorEnclosedMode = isVisitorCamera || followSelectedRef.current;
      controls.maxPolarAngle = indoorEnclosedMode ? Math.PI * 0.62 : Math.PI * 0.49;
      // Third-person follow camera (MMO style): the camera rides a boom around the followed
      // character. Drag orbits, wheel / pinch zooms, WASD moves relative to the camera, and
      // walls shorten the boom instead of letting the camera clip outside the room.
      let followKey: string | null = null;
      if (isVisitorCamera || isOwnedFollowCamera) {
        followKey = 'roamer';
        desiredTarget.set(sim.roamer[RM_X], sim.roamer[RM_Y] + 0.36, sim.roamer[RM_Z]);
      } else if (followSelectedRef.current && selectedAgentIdRef.current) {
        const selectedRig = agentRigs.get(selectedAgentIdRef.current);
        if (selectedRig && selectedRig.root.visible) {
          followKey = `agent:${selectedAgentIdRef.current}`;
          desiredTarget.set(
            selectedRig.root.position.x,
            selectedRig.root.position.y + 0.34,
            selectedRig.root.position.z,
          );
        }
      }
      const followMode = followKey !== null;
      controls.enablePan = !followMode;
      controls.minDistance = followMode ? FOLLOW_MIN_DISTANCE : 0.62;
      controls.maxDistance = followMode ? FOLLOW_MAX_DISTANCE : 8.4;
      if (followKey !== null) {
        if (followKey !== lastFollowKey) {
          followIntroUntil = now + 700;
          if (lastFollowKey === null && followKey !== 'roamer') {
            followDistance = FOLLOW_DEFAULT_DISTANCE;
          }
        }
        // Wheel / pinch zoom is applied by OrbitControls immediately inside its event handler,
        // so pick it up here as a ratio of the boom we left the camera on last frame.
        const liveDistance = camera.position.distanceTo(controls.target);
        if (
          followKey === lastFollowKey &&
          lastFollowArmLength > 1e-3 &&
          Math.abs(liveDistance - lastFollowArmLength) > 1e-3
        ) {
          const ratio = liveDistance / lastFollowArmLength;
          const base = ratio < 1 ? Math.min(followDistance, lastFollowArmLength) : followDistance;
          followDistance = Math.min(
            FOLLOW_MAX_DISTANCE,
            Math.max(FOLLOW_MIN_DISTANCE, base * ratio),
          );
        }
        // Restore the chosen boom length (the floor / outer bounds clamp may have moved it)
        boomDir.copy(camera.position).sub(controls.target);
        if (boomDir.lengthSq() < 1e-6) boomDir.set(0, 0.5, 1);
        boomDir.normalize();
        camera.position.copy(controls.target).addScaledVector(boomDir, followDistance);
        // Glide the pivot onto the character; the camera moves with it so the orbit angle is kept
        deltaTarget.copy(desiredTarget).sub(controls.target);
        const lerpAlpha = Math.min(1, 9 * dt);
        controls.target.addScaledVector(deltaTarget, lerpAlpha);
        camera.position.addScaledVector(deltaTarget, lerpAlpha);
        // Watching a baby: ease into a warm 3/4 view once, then the view is yours to orbit
        if (followKey !== 'roamer' && now < followIntroUntil && !userOrbiting) {
          desiredCamPos.set(
            controls.target.x + 0.48,
            controls.target.y + 0.68,
            controls.target.z + 1.24,
          );
          camera.position.lerp(desiredCamPos, Math.min(1, 6 * dt));
        }
      }
      lastFollowKey = followKey;

      controls.update();
      if (followMode) {
        followDistance = Math.min(
          FOLLOW_MAX_DISTANCE,
          Math.max(FOLLOW_MIN_DISTANCE, camera.position.distanceTo(controls.target)),
        );
      }
      if (indoorEnclosedMode && !followMode) {
        clampIndoorCameraPosition(camera);
      } else {
        clampOverviewCameraPosition(camera);
      }
      if (followMode) {
        lastFollowArmLength = camera.position.distanceTo(controls.target);
      }
      envRig.updateCutaway(camera.position, indoorEnclosedMode && !followMode);

      // 8. Debug grid & live A* paths
      debugGroup.visible = debugRef.current;
      if (debugRef.current && now - lastDebugSync > 200) {
        lastDebugSync = now;
        while (dynamicPathsGroup.children.length > 0) {
          const child = dynamicPathsGroup.children.pop() as THREE.Line;
          child.geometry.dispose();
          (child.material as THREE.Material).dispose();
        }
        for (const agent of currentAgents) {
          if (!agent.visible || agent.path.length <= agent.pathIndex) continue;
          const pts: THREE.Vector3[] = [];
          const curW = pixelToWorld3D(agent.x, agent.y);
          pts.push(new THREE.Vector3(curW.x, 0.04, curW.z));
          for (let i = agent.pathIndex; i < agent.path.length; i += 1) {
            const wp = pixelToWorld3D(agent.path[i].x, agent.path[i].y);
            pts.push(new THREE.Vector3(wp.x, 0.04, wp.z));
          }
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          const mat = new THREE.LineBasicMaterial({ color: agent.color });
          dynamicPathsGroup.add(new THREE.Line(geo, mat));
        }
      }

      if (pixelStyleRef.current) {
        pixelPipeline.render(renderer, scene, camera);
      } else {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      }

      // 9. Project floating 3D name tags & speech bubbles (throttled ~20 Hz for React efficiency)
      if (now - lastOverlaySync > 50) {
        lastOverlaySync = now;
        const nextOverlays: ProjectedOverlayItem[] = [];
        const sameNameLabels = sameNameTagLabels(currentAgents);
        for (const agent of currentAgents) {
          const rig = agentRigs.get(agent.id);
          if (!rig || !agent.visible) continue;
          projVec.set(
            rig.root.position.x,
            rig.root.position.y + 0.72,
            rig.root.position.z,
          );
          projVec.project(camera);
          if (projVec.z > 1) continue;
          const xPercent = (projVec.x * 0.5 + 0.5) * 100;
          const yPercent = (-projVec.y * 0.5 + 0.5) * 100;
          if (xPercent < -5 || xPercent > 105 || yPercent < -5 || yPercent > 105) {
            continue;
          }
          nextOverlays.push({
            id: agent.id,
            name: sameNameLabels.get(agent.id) ?? agent.name,
            color: agent.color,
            xPercent,
            yPercent,
            selected: agent.id === selectedAgentIdRef.current,
            controlled: agent.id === activePilotAgentId,
            owned: ownedAgentIdSetRef.current.has(agent.id),
            speech: agentSpeechRef.current[agent.id],
          });
        }
        if (activePilotKey === 'visitor' && roamerRig) {
          projVec.set(
            roamerRig.root.position.x,
            roamerRig.root.position.y + 0.74,
            roamerRig.root.position.z,
          );
          projVec.project(camera);
          if (projVec.z <= 1) {
            nextOverlays.push({
              id: '__visitor_roamer__',
              name: '访客漫游中',
              color: '#297db6',
              xPercent: (projVec.x * 0.5 + 0.5) * 100,
              yPercent: (-projVec.y * 0.5 + 0.5) * 100,
              selected: true,
              controlled: true,
            });
          }
        }
        setOverlays(nextOverlays);

        const nextZoneSigns: ZoneSignOverlay[] = [];
        for (const anchor of ZONE_SIGN_ANCHORS) {
          projVec.set(anchor.x, anchor.y, anchor.z);
          projVec.project(camera);
          if (projVec.z > 1) continue;
          const xPercent = (projVec.x * 0.5 + 0.5) * 100;
          const yPercent = (-projVec.y * 0.5 + 0.5) * 100;
          if (xPercent < 2 || xPercent > 98 || yPercent < 4 || yPercent > 98) continue;
          nextZoneSigns.push({ zone: anchor.zone, xPercent, yPercent });
        }
        setZoneSigns((current) =>
          current.length === nextZoneSigns.length &&
          current.every(
            (item, index) =>
              item.zone.id === nextZoneSigns[index].zone.id &&
              Math.abs(item.xPercent - nextZoneSigns[index].xPercent) < 0.05 &&
              Math.abs(item.yPercent - nextZoneSigns[index].yPercent) < 0.05,
          )
            ? current
            : nextZoneSigns,
        );
      }

      animFrame = window.requestAnimationFrame(animate);
    };

    animFrame = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      applyLightingFnRef.current = () => {};
      window.cancelAnimationFrame(animFrame);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('end', onControlEnd);
      controls.dispose();

      agentRigs.forEach((rig) => disposeCharacterRig(rig));
      agentRigs.clear();
      if (roamerRig) disposeCharacterRig(roamerRig);
      const allTemplates: THREE.Group[] = [];
      templates.forEach((tpl) => allTemplates.push(tpl));
      smoothTemplates.forEach((tpl) => allTemplates.push(tpl));
      allTemplates.forEach((tpl) => {
        tpl.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            (obj as THREE.Mesh).geometry.dispose();
          }
        });
      });
      templates.clear();
      smoothTemplates.clear();

      pixelPipeline.dispose();
      applySkinFnRef.current = () => {};
      skinLayer?.dispose();
      skinLayer = null;
      envRig.dispose();
      faceTextures.dispose();
      charTextures.dispose();
      tileGeo.dispose();
      walkableMat.dispose();
      blockedMat.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [agentsRef, debugRef, doorRef]);

  const selectedOverlay = useMemo(
    () =>
      overlays.find(
        (item) => item.id === selectedAgentId && item.id !== '__visitor_roamer__',
      ) ?? null,
    [overlays, selectedAgentId],
  );
  const selectedLabel = selectedOverlay?.name ?? null;
  const controlledLabel = useMemo(() => {
    if (!controlledAgentId) return null;
    const found = overlays.find((item) => item.id === controlledAgentId);
    if (found) return found.name;
    const raw = agentsRef.current.find((a) => a.id === controlledAgentId);
    return raw?.name ?? null;
  }, [agentsRef, controlledAgentId, overlays]);
  const ownedVisibleCount = useMemo(
    () =>
      agentsRef.current.filter(
        (agent) => agent.visible && ownedAgentIdSet.has(agent.id),
      ).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agentsRef, ownedAgentIdSet, overlays],
  );
  const selectedIsOwned = Boolean(
    selectedAgentId &&
      ownedAgentIdSet.has(selectedAgentId) &&
      selectedOverlay !== null,
  );
  const hasOwnedVisible = ownedVisibleCount > 0;
  const activeGait: MovementGait = useMemo(() => {
    if (isVisitorRoam) {
      return visitorGaitOverride ?? defaultMovementGaitForVariant(roamVariant);
    }
    const targetId = controlledAgentId ?? (selectedIsOwned ? selectedAgentId : null);
    if (!targetId) return 'walk';
    const targetAgent = agentsRef.current.find((a) => a.id === targetId);
    if (!targetAgent) return 'walk';
    return resolveAgentMovementGait(targetId, targetAgent.character, gaitOverrides);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    agentsRef,
    controlledAgentId,
    gaitOverrides,
    isVisitorRoam,
    overlays,
    roamVariant,
    selectedAgentId,
    selectedIsOwned,
    visitorGaitOverride,
  ]);
  const showHintBar =
    isPiloting || (selectedIsOwned && selectedLabel !== null);

  return (
    <div
      className="classroom3DRoot"
      data-3d-ready={modelsLoaded ? 'true' : 'false'}
      data-3d-roaming={isPiloting ? 'true' : 'false'}
      data-3d-control-mode={controlTarget.kind}
      data-3d-controlled-agent={controlledAgentId ?? ''}
      data-3d-pixel={pixelStyle ? 'true' : 'false'}
    >
      <div className="classroom3DMount" ref={mountRef} />

      <div className="classroom3DOverlayLayer" aria-live="polite">
        {zoneSigns.map((item) => (
          <a
            key={item.zone.id}
            className={`classroomZoneSign is3D is-${item.zone.id}`}
            href={item.zone.href}
            title={item.zone.title}
            onClick={(event) => {
              if (!onOpenZone || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
              event.preventDefault();
              onOpenZone(item.zone);
            }}
            style={{ left: `${item.xPercent}%`, top: `${item.yPercent}%` }}
          >
            {item.zone.label}
          </a>
        ))}
        {overlays.map((item) => (
          // 名牌分行：第一行名字 + AI 应用 logo，第二行园长 / 老师的宝宝，第三行宝宝自己的角色
          <div
            key={item.id}
            className="classroom3DNameTagStack"
            style={{ left: `${item.xPercent}%`, top: `${item.yPercent}%` }}
          >
          <div
            className={`classroom3DNameTag ${item.selected ? 'isSelected' : ''} ${item.controlled ? 'isControlled' : ''}`}
            style={{
              // 自己的宝宝名牌有宝宝颜色的描边，别人的宝宝没有，方便一眼区分
              borderColor: item.owned || item.id === '__visitor_roamer__' ? item.color : 'transparent',
            }}
            onClick={(event) => {
              if (item.id !== '__visitor_roamer__') {
                onSelectAgent(item.id, { clientX: event.clientX, clientY: event.clientY });
              }
            }}
          >
            {agentBrands[item.id] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className="classroom3DNameTagLogo"
                src={AGENT_BRAND_ICONS[agentBrands[item.id]]}
                alt={AGENT_BRAND_LABELS[agentBrands[item.id]]}
                title={AGENT_BRAND_LABELS[agentBrands[item.id]]}
                width={14}
                height={14}
              />
            ) : null}
            <span className="classroom3DNameTagText">{item.controlled && item.id !== '__visitor_roamer__' ? `${item.name} · 操控中` : item.name}</span>
            {(agentUnread[item.id] ?? 0) > 0 ? (
              <span className="classroom3DNameTagBadge" aria-label={`${agentUnread[item.id]} 条新动态`}>
                {(agentUnread[item.id] ?? 0) > 9 ? '9+' : agentUnread[item.id]}
              </span>
            ) : null}
          </div>
            {nameTagBadgeRows(agentRoleBadges[item.id]).map((row) => (
              <span key={row[0]!.kind} className="classroom3DNameTagRoles">
                {row.map((badge) => (
                  <span key={`${badge.kind}:${badge.text}`} className={`classroom3DNameTagRole is-${badge.kind}`}>
                    {badge.text}
                  </span>
                ))}
              </span>
            ))}
          </div>
        ))}
        {overlays.flatMap((item) => {
          if (!item.speech) return [];
          return [
            <AgentSpeechBubble
              key={`${item.id}:${item.speech.eventId}`}
              agentName={item.name}
              content={item.speech.content}
              accentColor={item.color}
              xPercent={item.xPercent}
              yPercent={Math.max(10, item.yPercent - 9)}
              lift={nameTag3DBadgeLift(nameTagBadgeRows(agentRoleBadges[item.id]).length)}
              visibility={item.speech.visibility}
              scopeLabel={item.speech.scopeLabel}
            />,
          ];
        })}
      </div>

      <PortalOrInline target={hudPortalTarget}>
      <div className="classroom3DHud" aria-label="3D 教室控制栏">
        <button
          type="button"
          className={`classroom3DHudButton ${pixelStyle ? 'isActive' : ''}`}
          onClick={handleTogglePixelStyle}
          title="切换高清抗锯齿体素 / 干净像素外轮廓模式"
        >
          {pixelStyle ? '像素轮廓：开' : '高清体素'}
        </button>

        {isPilotingOwned && (
          <>
            <button
              type="button"
              className="classroom3DHudButton isActive"
              onClick={() => onReleaseControl()}
              title="停止操控并留在原地，收到新 AI 任务时自动去干活 (Esc)"
            >
              松手停下 (Esc)
            </button>
            {ownedVisibleCount > 1 && (
              <button
                type="button"
                className="classroom3DHudButton"
                onClick={onCycleOwnedAgent}
                title="切换操控我的下一个宝宝"
              >
                切换宝宝
              </button>
            )}
            <button
              type="button"
              className="classroom3DHudButton"
              onClick={handleToggleGait}
              title="切换移动步态：平走 / 蹦跳（快捷键 Shift，Space 仍为高跳上桌）"
            >
              步态：{MOVEMENT_GAIT_LABELS[activeGait]}
            </button>
            <button
              type="button"
              className={`classroom3DHudButton ${followSelected ? 'isActive' : ''}`}
              onClick={handleToggleFollow}
              title="切换室内 360° 贴身跟随 / 娃娃屋全景视角"
            >
              {followSelected ? '全景视角' : '跟随视角'}
            </button>
            <button
              type="button"
              className={`classroom3DHudButton classroom3DMobileOnly ${touchPadOpen ? 'isActive' : ''}`}
              onClick={() => setTouchPadOpen((v) => !v)}
              title="展开或收起触控方向键"
            >
              {touchPadOpen ? '收起手柄' : '操控手柄'}
            </button>
          </>
        )}

        {isVisitorRoam && (
          <>
            <button
              type="button"
              className="classroom3DHudButton isActive"
              onClick={() => onReleaseControl()}
            >
              退出漫游 (Esc)
            </button>
            <button
              type="button"
              className="classroom3DHudButton"
              onClick={handleCycleRoamVariant}
              title="切换访客宝宝造型"
            >
              换造型：
              {roamVariant === 'boy'
                ? '男孩'
                : roamVariant === 'girl'
                  ? '女孩'
                  : roamVariant === 'rabbit'
                    ? '小兔子'
                    : '无性别'}
            </button>
            <button
              type="button"
              className="classroom3DHudButton"
              onClick={handleToggleGait}
              title="切换移动步态：平走 / 蹦跳（快捷键 Shift，Space 仍为高跳上桌）"
            >
              步态：{MOVEMENT_GAIT_LABELS[activeGait]}
            </button>
          </>
        )}

        {!isPiloting && hasOwnedVisible && selectedIsOwned && selectedLabel && (
          <>
            <button
              type="button"
              className="classroom3DHudButton"
              onClick={() => handleStartOwnedWithTouch(selectedAgentId)}
              title="直接按 W/A/S/D 也可立即操控当前选中的自家宝宝"
            >
              操控 {selectedLabel}
            </button>
            {ownedVisibleCount > 1 && (
              <button
                type="button"
                className="classroom3DHudButton"
                onClick={onCycleOwnedAgent}
                title="切换选中的我的宝宝"
              >
                换我的宝宝
              </button>
            )}
            <button
              type="button"
              className="classroom3DHudButton"
              onClick={handleToggleGait}
              title="切换该宝宝的移动步态：平走 / 蹦跳（手动与 AI 同步生效）"
            >
              步态：{MOVEMENT_GAIT_LABELS[activeGait]}
            </button>
            <button
              type="button"
              className={`classroom3DHudButton ${followSelected ? 'isActive' : ''}`}
              onClick={handleToggleFollow}
              title="切换室内近景跟随 / 娃娃屋全景视角"
            >
              {followSelected ? '全景视角' : `跟随 ${selectedLabel}`}
            </button>
            <button
              type="button"
              className="classroom3DHudButton"
              onClick={onToggleVisitorRoam}
              title="以临时访客身份体验不同造型"
            >
              访客试玩
            </button>
          </>
        )}

        {!isPiloting && hasOwnedVisible && !selectedIsOwned && (
          <>
            <button
              type="button"
              className="classroom3DHudButton"
              onClick={onCycleOwnedAgent}
              title="选中自己的宝宝（点击他人宝宝仅限查看或跟随）"
            >
              选我的宝宝
            </button>
            {selectedLabel && (
              <button
                type="button"
                className={`classroom3DHudButton ${followSelected ? 'isActive' : ''}`}
                onClick={handleToggleFollow}
                title="切换室内近景特写跟随视角（他人宝宝仅限查看/跟随）"
              >
                {followSelected ? `退出特写 ${selectedLabel}` : `近景跟随 ${selectedLabel}`}
              </button>
            )}
            <button
              type="button"
              className="classroom3DHudButton"
              onClick={onToggleVisitorRoam}
              title="以临时访客身份漫游教室"
            >
              访客试玩
            </button>
          </>
        )}

        {!isPiloting && !hasOwnedVisible && (
          <>
            <button
              type="button"
              className={`classroom3DHudButton${signedIn ? '' : ' isGuestTour'}`}
              onClick={onToggleVisitorRoam}
              title={visitorRoamTitle(signedIn)}
            >
              {visitorRoamLabel(signedIn)}
            </button>
            {selectedLabel && (
              <button
                type="button"
                className={`classroom3DHudButton ${followSelected ? 'isActive' : ''}`}
                onClick={handleToggleFollow}
                title="切换室内近景特写跟随视角"
              >
                {followSelected ? `退出特写 ${selectedLabel}` : `近景跟随 ${selectedLabel}`}
              </button>
            )}
          </>
        )}

        <button
          type="button"
          className="classroom3DHudButton"
          onClick={handleResetView}
        >
          {isVisitorRoam || (isPilotingOwned && followSelected)
            ? '回正视角 (F)'
            : '重置全景'}
        </button>
      </div>
      </PortalOrInline>

      {showHintBar && (
        <div
          className={`classroom3DRoamHint ${!isPiloting ? 'isSubtle' : ''}`}
          role="status"
        >
          <span>
            {isPilotingOwned
              ? `操控「${controlledLabel ?? '我的宝宝'}」· W/A/S/D 移动 · Shift 切步态 · Space 跳跃上桌 · 拖拽转视角 · 滚轮拉近拉远 · Esc 松手停下`
              : isVisitorRoam
                ? `${signedIn ? '' : GUEST_TOUR_HINT_PREFIX}W/A/S/D 移动 · Shift 切步态 · Space 跳跃上桌 · 拖拽转视角 · 滚轮/双指拉近拉远 · Esc 退出${signedIn ? '' : GUEST_TOUR_HINT_SUFFIX}`
                : `已选中「${selectedLabel}」· 直接按 W/A/S/D 即可操控游走，点自家宝宝可切换`}
          </span>
        </div>
      )}

      {isPiloting && touchPadOpen && (
        <VirtualJoystick onMove={handleJoystickMove} onJump={handleJoystickJump} />
      )}

      {!modelsLoaded && (
        <div className="sceneLoading">正在载入 3D 教室与角色模型…</div>
      )}
    </div>
  );
}
