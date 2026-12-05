// 教室里可以点进去的功能区：书架 → 新手学习区，写画桌 → Skill 分享区（2D / 3D 共用）。
// 点击后，主人的宝宝先走到家具前（standTile2d），到了再弹出面板。
import type { AgentTaskState } from './classroom-runtime';

export interface ClassroomZoneLink {
  id: 'learn' | 'skills';
  /** 对应的家具 id（2D PROP_SPECS 与 3D CLASSROOM_3D_FURNITURE 共用） */
  propId: 'reading-bookshelf' | 'writing-table';
  label: string;
  title: string;
  href: string;
  /** 2D 画布像素坐标：标识牌底部中心 */
  x2d: number;
  y2d: number;
  /** 3D：标识牌离家具顶面的高度（米） */
  liftY: number;
  /** 宝宝走过去站的格子（2D 寻路网格 [列, 行]） */
  standTile2d: readonly [number, number];
  /** 走到后摆出的动作 */
  arrivalState: AgentTaskState;
  panelTitle: string;
}

export const CLASSROOM_ZONE_LINKS: readonly ClassroomZoneLink[] = [
  {
    id: 'learn',
    propId: 'reading-bookshelf',
    label: '📚 新手学习区',
    title: '点一下进入新手学习区：挑课程，让宝宝学本领',
    href: '/learn',
    x2d: 72,
    y2d: 38,
    liftY: 0.42,
    standTile2d: [3, 3],
    arrivalState: 'researching',
    panelTitle: '📚 新手学习区',
  },
  {
    id: 'skills',
    propId: 'writing-table',
    label: '🎨 Skill 分享区',
    title: '点一下进入 Skill 分享区：看看大家推荐的本领',
    href: '/skills',
    x2d: 248,
    y2d: 54,
    liftY: 0.5,
    standTile2d: [8, 4],
    arrivalState: 'writing',
    panelTitle: '🎨 Skill 分享区',
  },
];

export function zoneLinkForProp(propId: string | undefined): ClassroomZoneLink | null {
  if (!propId) return null;
  return CLASSROOM_ZONE_LINKS.find((zone) => zone.propId === propId) ?? null;
}
