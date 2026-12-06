import type { AgentAppearancePreset, AgentCharacterVariant } from './agent-registry-contract';
import { WORLD_SIZE, type AgentTaskState } from './classroom-runtime';

export const CLASSROOM_3D_ROOM = {
  width: 8.0,
  depth: 4.5,
  floorMinX: -4.0,
  floorMaxX: 4.0,
  backWallZ: -1.25,
  frontEdgeZ: 2.25,
  wallHeight: 2.55,
  tileMeters: 0.5,
  roamerRadius: 0.2,
  agentRadius: 0.2,
  characterHeight: 0.56,
  cameraMinY: 0.16,
  cameraMaxY: 5.4,
} as const;

export type ColliderKind = 'solid' | 'jumpable' | 'floor_detail';

export interface Classroom3DFurnitureSpec {
  id: string;
  label: string;
  actionState: AgentTaskState | null;
  colliderKind: ColliderKind;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
}

export function pixelToWorld3D(px: number, py: number): { x: number; z: number } {
  return {
    x: (px / WORLD_SIZE.width - 0.5) * CLASSROOM_3D_ROOM.width,
    z: (py / WORLD_SIZE.height - 0.5) * CLASSROOM_3D_ROOM.depth,
  };
}

export function world3DToPixel(wx: number, wz: number): { x: number; y: number } {
  return {
    x: (wx / CLASSROOM_3D_ROOM.width + 0.5) * WORLD_SIZE.width,
    y: (wz / CLASSROOM_3D_ROOM.depth + 0.5) * WORLD_SIZE.height,
  };
}

export const CLASSROOM_3D_DOOR = {
  id: 'entrance-door',
  centerX: pixelToWorld3D(328, 36).x, // +1.125 m
  z: CLASSROOM_3D_ROOM.backWallZ,
  width: 0.96,
  height: 1.18,
} as const;

export const CLASSROOM_3D_FURNITURE: readonly Classroom3DFurnitureSpec[] = [
  {
    id: 'reading-bookshelf',
    label: '阅读书架',
    actionState: 'researching',
    colliderKind: 'solid',
    minX: -3.62,
    maxX: -2.14,
    minZ: -1.24,
    maxZ: -0.78,
    topY: 0.84,
  },
  {
    id: 'reading-book-bin',
    label: '绘本箱',
    actionState: 'researching',
    colliderKind: 'jumpable',
    minX: -1.98,
    maxX: -1.28,
    minZ: -1.18,
    maxZ: -0.72,
    topY: 0.42,
  },
  {
    id: 'reading-rug',
    label: '阅读地毯',
    actionState: 'researching',
    colliderKind: 'floor_detail',
    minX: -3.52,
    maxX: -1.02,
    minZ: -0.26,
    maxZ: 1.24,
    topY: 0.018,
  },
  {
    id: 'writing-table',
    label: '写画桌',
    actionState: 'writing',
    colliderKind: 'jumpable',
    minX: -0.88,
    maxX: 0.62,
    minZ: -1.06,
    maxZ: -0.48,
    topY: 0.45,
  },
  {
    id: 'block-table',
    label: '积木桌',
    actionState: 'executing',
    colliderKind: 'jumpable',
    minX: 1.62,
    maxX: 3.12,
    minZ: -1.06,
    maxZ: -0.48,
    topY: 0.45,
  },
  {
    id: 'toy-bin',
    label: '玩具箱',
    actionState: 'executing',
    colliderKind: 'jumpable',
    minX: 3.24,
    maxX: 3.86,
    minZ: -1.04,
    maxZ: -0.46,
    topY: 0.48,
  },
  {
    // 2026-12-05 缩小：原来 0.48 m 高、1.46 m 宽，站在后面的宝宝会被挡住
    id: 'diagnostic-repair-station',
    label: '诊断修理站',
    actionState: 'error',
    colliderKind: 'jumpable',
    minX: -1.6,
    maxX: -0.5,
    minZ: 1.3,
    maxZ: 1.76,
    topY: 0.3,
  },
  {
    // 2026-12-05 缩小，理由同诊断修理站
    id: 'sync-mail-station',
    label: '同步邮件站',
    actionState: 'syncing',
    colliderKind: 'jumpable',
    minX: 0.9,
    maxX: 2.0,
    minZ: 1.3,
    maxZ: 1.76,
    topY: 0.3,
  },
  {
    id: 'reading-floor-lamp',
    label: '阅读角落地灯',
    actionState: null,
    colliderKind: 'solid',
    minX: -3.84,
    maxX: -3.52,
    minZ: 1.46,
    maxZ: 1.78,
    topY: 1.66,
  },
  {
    // Little step ladder by the right picture window: Space-jump onto the low step,
    // then onto the top platform to look out of the window
    id: 'window-ladder-step',
    label: '窗边小梯子（下层）',
    actionState: null,
    colliderKind: 'jumpable',
    minX: 3.2,
    maxX: 3.52,
    minZ: 0.28,
    maxZ: 0.82,
    topY: 0.31,
  },
  {
    id: 'window-ladder-top',
    label: '窗边小梯子（顶层）',
    actionState: null,
    colliderKind: 'jumpable',
    minX: 3.52,
    maxX: 3.9,
    minZ: 0.26,
    maxZ: 0.84,
    topY: 0.62,
  },
] as const;

export interface CharacterColorwayPalette {
  outfitPrimary: string;
  outfitAccent: string;
  shirt: string;
  backpack: string;
  backpackAccent: string;
  accessoryPrimary: string;
  accessoryAccent: string;
  chassisAccent: string;
  wheelHub: string;
  wheelCenter: string;
}

export const CHARACTER_3D_COLORWAYS: Record<
  AgentAppearancePreset,
  Record<AgentCharacterVariant, CharacterColorwayPalette>
> = {
  classic: {
    boy: {
      outfitPrimary: '#f7c948',
      outfitAccent: '#de9a1f',
      shirt: '#7dc9f4',
      backpack: '#f5be35',
      backpackAccent: '#2f7ed8',
      accessoryPrimary: '#2c79d6',
      accessoryAccent: '#f9c846',
      chassisAccent: '#3984d4',
      wheelHub: '#3480d4',
      wheelCenter: '#f9c846',
    },
    girl: {
      outfitPrimary: '#f7c948',
      outfitAccent: '#e29e20',
      shirt: '#7dc9f4',
      backpack: '#f5be35',
      backpackAccent: '#e49f22',
      accessoryPrimary: '#f0574a',
      accessoryAccent: '#ffd449',
      chassisAccent: '#4290dc',
      wheelHub: '#4694df',
      wheelCenter: '#dbeeff',
    },
    genderless: {
      outfitPrimary: '#f7c948',
      outfitAccent: '#de9a1f',
      shirt: '#7dc9f4',
      backpack: '#f5be35',
      backpackAccent: '#3682d6',
      accessoryPrimary: '#47c8ff',
      accessoryAccent: '#f2f6fb',
      chassisAccent: '#3e88d6',
      wheelHub: '#83c7f5',
      wheelCenter: '#2e6eb8',
    },
    rabbit: {
      outfitPrimary: '#f3d2cc',
      outfitAccent: '#fdf5f1',
      shirt: '#fdf5f1',
      backpack: '#f3d2cc',
      backpackAccent: '#d88e94',
      accessoryPrimary: '#e0342e',
      accessoryAccent: '#fdf5f1',
      chassisAccent: '#d88e94',
      wheelHub: '#f3d2cc',
      wheelCenter: '#d88e94',
    },
  },
  meadow: {
    boy: {
      outfitPrimary: '#63c69a',
      outfitAccent: '#389974',
      shirt: '#bcefe2',
      backpack: '#52b98e',
      backpackAccent: '#765dd4',
      accessoryPrimary: '#765dd4',
      accessoryAccent: '#b6a5f5',
      chassisAccent: '#3d9884',
      wheelHub: '#46a38d',
      wheelCenter: '#b6a5f5',
    },
    girl: {
      outfitPrimary: '#63c69a',
      outfitAccent: '#389974',
      shirt: '#bcefe2',
      backpack: '#52b98e',
      backpackAccent: '#3b9575',
      accessoryPrimary: '#ff7d6b',
      accessoryAccent: '#ffe270',
      chassisAccent: '#449e8a',
      wheelHub: '#4aa892',
      wheelCenter: '#dff8ef',
    },
    genderless: {
      outfitPrimary: '#63c69a',
      outfitAccent: '#389974',
      shirt: '#bcefe2',
      backpack: '#52b98e',
      backpackAccent: '#398878',
      accessoryPrimary: '#52e0d4',
      accessoryAccent: '#f2f8f6',
      chassisAccent: '#3d9685',
      wheelHub: '#86decb',
      wheelCenter: '#2f776a',
    },
    rabbit: {
      outfitPrimary: '#f3d2cc',
      outfitAccent: '#fdf5f1',
      shirt: '#fdf5f1',
      backpack: '#f3d2cc',
      backpackAccent: '#d88e94',
      accessoryPrimary: '#e0342e',
      accessoryAccent: '#fdf5f1',
      chassisAccent: '#d88e94',
      wheelHub: '#f3d2cc',
      wheelCenter: '#d88e94',
    },
  },
  berry: {
    boy: {
      outfitPrimary: '#f27280',
      outfitAccent: '#c9495c',
      shirt: '#ffd7dc',
      backpack: '#e96474',
      backpackAccent: '#f9c846',
      accessoryPrimary: '#c9495c',
      accessoryAccent: '#f9c846',
      chassisAccent: '#c95268',
      wheelHub: '#d95c72',
      wheelCenter: '#f9c846',
    },
    girl: {
      outfitPrimary: '#f27280',
      outfitAccent: '#c9495c',
      shirt: '#ffd7dc',
      backpack: '#e96474',
      backpackAccent: '#cc4c60',
      accessoryPrimary: '#ff5268',
      accessoryAccent: '#ffd966',
      chassisAccent: '#d65a70',
      wheelHub: '#de657a',
      wheelCenter: '#ffe5e9',
    },
    genderless: {
      outfitPrimary: '#f27280',
      outfitAccent: '#c9495c',
      shirt: '#ffd7dc',
      backpack: '#e96474',
      backpackAccent: '#c44a60',
      accessoryPrimary: '#ff8ea6',
      accessoryAccent: '#fff2f5',
      chassisAccent: '#cf566c',
      wheelHub: '#f7a6b6',
      wheelCenter: '#a83c52',
    },
    rabbit: {
      outfitPrimary: '#f3d2cc',
      outfitAccent: '#fdf5f1',
      shirt: '#fdf5f1',
      backpack: '#f3d2cc',
      backpackAccent: '#d88e94',
      accessoryPrimary: '#e0342e',
      accessoryAccent: '#fdf5f1',
      chassisAccent: '#d88e94',
      wheelHub: '#f3d2cc',
      wheelCenter: '#d88e94',
    },
  },
};

export const CHARACTER_GLB_URLS: Record<AgentCharacterVariant, string> = {
  boy: '/models/characters/boy.glb',
  girl: '/models/characters/girl.glb',
  genderless: '/models/characters/genderless.glb',
  rabbit: '/models/characters/rabbit.glb',
};

// 走路节奏：按走过的路程算（轮子转角 × 平均轮半径），像现实里的小朋友一样。
// 以前直接用轮子转角，宝宝平时走路（约 1.1 米/秒）每秒跳 6 下多、手臂每秒摆近 4 个来回，太快。
// 现在约每 0.6 米跳一下（平时走路每秒不到 2 下），手臂每走 1 米前后摆一个来回（每秒约 1 个来回）。
export const GAIT_WHEEL_RADIUS = 0.062;
export const GAIT_HOP_DISTANCE = 0.6;
export const GAIT_ARM_SWING_DISTANCE = 1.0;

/** 跳跃 / 兔子迈腿的相位：|sin| 每走 GAIT_HOP_DISTANCE 米完成一跳 */
export function gaitHopPhase(wheelAngle: number): number {
  return (wheelAngle * GAIT_WHEEL_RADIUS * Math.PI) / GAIT_HOP_DISTANCE;
}

/** 手臂前后摆的相位：sin 每走 GAIT_ARM_SWING_DISTANCE 米完成一个来回 */
export function gaitArmPhase(wheelAngle: number): number {
  return (wheelAngle * GAIT_WHEEL_RADIUS * Math.PI * 2) / GAIT_ARM_SWING_DISTANCE;
}

/** 「细腻平滑」风格的模型（scripts/build-smooth-characters.mjs 生成）；没有列出的形象只有一种样子 */
export const SMOOTH_CHARACTER_GLB_URLS: Partial<Record<AgentCharacterVariant, string>> = {
  boy: '/models/characters/smooth/boy.glb',
  girl: '/models/characters/smooth/girl.glb',
  genderless: '/models/characters/smooth/genderless.glb',
};
