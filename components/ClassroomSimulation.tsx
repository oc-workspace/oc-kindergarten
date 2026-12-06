'use client';

import dynamic from 'next/dynamic';
import {
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import foundationUrl from '@/assets/design/maps/classroom-corner/art/v1/classroom-corner-foundation-512x288.png';
import blockTableUrl from '@/assets/design/maps/classroom-corner/props/block-table/v2/block-table-96x56-left-to-right.png';
import diagnosticRepairStationUrl from '@/assets/design/maps/classroom-corner/props/diagnostic-repair-station/v1/diagnostic-repair-station-96x48.png';
import entranceDoorClosedUrl from '@/assets/design/maps/classroom-corner/props/entrance-door/v1/entrance-door-closed-64x72.png';
import entranceDoorOpenUrl from '@/assets/design/maps/classroom-corner/props/entrance-door/v1/entrance-door-open-64x72.png';
import readingBookBinUrl from '@/assets/design/maps/classroom-corner/props/reading-book-bin/v1/reading-book-bin-48x40.png';
import readingBookshelfUrl from '@/assets/design/maps/classroom-corner/props/reading-bookshelf/v1/reading-bookshelf-96x44.png';
import syncMailStationUrl from '@/assets/design/maps/classroom-corner/props/sync-mail-station/v1/sync-mail-station-96x48.png';
import toyBinUrl from '@/assets/design/maps/classroom-corner/props/toy-bin/v2/toy-bin-40x48-left-to-right.png';
import writingTableUrl from '@/assets/design/maps/classroom-corner/props/writing-table/v1/writing-table-96x56.png';
import boyIdleUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-boy/idle/boy-child-idle-wheelbase-v2-strip-48x64.png';
import boyMoveUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-boy/moving/v1/boy-child-move-8dir-4frame-wheelbase-v2-48x64.png';
import boyExecutingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-boy/actions/v1/executing/boy-child-executing-4frame-wheelbase-v2-strip-48x64.png';
import boyErrorUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-boy/actions/v1/error/boy-child-error-4frame-wheelbase-v2-strip-48x64.png';
import boyResearchingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-boy/actions/v1/researching/boy-child-researching-4frame-wheelbase-v2-strip-48x64.png';
import boySyncingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-boy/actions/v1/syncing/boy-child-syncing-4frame-wheelbase-v2-strip-48x64.png';
import boyWritingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-boy/actions/v1/writing/boy-child-writing-4frame-wheelbase-v2-strip-48x64.png';
import genderlessIdleUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-genderless/idle/genderless-child-idle-wheelbase-v2-strip-48x64.png';
import genderlessMoveUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-genderless/moving/v1/genderless-child-move-8dir-4frame-wheelbase-v2-48x64.png';
import genderlessExecutingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-genderless/actions/v1/executing/genderless-child-executing-4frame-wheelbase-v2-strip-48x64.png';
import genderlessErrorUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-genderless/actions/v1/error/genderless-child-error-4frame-wheelbase-v2-strip-48x64.png';
import genderlessResearchingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-genderless/actions/v1/researching/genderless-child-researching-4frame-wheelbase-v2-strip-48x64.png';
import genderlessSyncingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-genderless/actions/v1/syncing/genderless-child-syncing-4frame-wheelbase-v2-strip-48x64.png';
import genderlessWritingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-genderless/actions/v1/writing/genderless-child-writing-4frame-wheelbase-v2-strip-48x64.png';
import girlIdleUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-girl/idle/girl-child-idle-wheelbase-v2-strip-48x64.png';
import girlMoveUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-girl/moving/v1/girl-child-move-8dir-4frame-wheelbase-v2-48x64.png';
import girlExecutingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-girl/actions/v1/executing/girl-child-executing-4frame-wheelbase-v2-strip-48x64.png';
import girlErrorUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-girl/actions/v1/error/girl-child-error-4frame-wheelbase-v2-strip-48x64.png';
import girlResearchingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-girl/actions/v1/researching/girl-child-researching-4frame-wheelbase-v2-strip-48x64.png';
import girlSyncingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-girl/actions/v1/syncing/girl-child-syncing-4frame-wheelbase-v2-strip-48x64.png';
import girlWritingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-girl/actions/v1/writing/girl-child-writing-4frame-wheelbase-v2-strip-48x64.png';
import meadowBoyIdleUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-boy/idle/boy-child-idle-meadow-v1-strip-48x64.png';
import meadowBoyMoveUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-boy/moving/v1/boy-child-move-8dir-4frame-meadow-v1-48x64.png';
import meadowBoyExecutingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-boy/actions/v1/executing/boy-child-executing-meadow-v1-strip-48x64.png';
import meadowBoyErrorUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-boy/actions/v1/error/boy-child-error-meadow-v1-strip-48x64.png';
import meadowBoyResearchingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-boy/actions/v1/researching/boy-child-researching-meadow-v1-strip-48x64.png';
import meadowBoySyncingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-boy/actions/v1/syncing/boy-child-syncing-meadow-v1-strip-48x64.png';
import meadowBoyWritingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-boy/actions/v1/writing/boy-child-writing-meadow-v1-strip-48x64.png';
import meadowGenderlessIdleUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-genderless/idle/genderless-child-idle-meadow-v1-strip-48x64.png';
import meadowGenderlessMoveUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-genderless/moving/v1/genderless-child-move-8dir-4frame-meadow-v1-48x64.png';
import meadowGenderlessExecutingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-genderless/actions/v1/executing/genderless-child-executing-meadow-v1-strip-48x64.png';
import meadowGenderlessErrorUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-genderless/actions/v1/error/genderless-child-error-meadow-v1-strip-48x64.png';
import meadowGenderlessResearchingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-genderless/actions/v1/researching/genderless-child-researching-meadow-v1-strip-48x64.png';
import meadowGenderlessSyncingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-genderless/actions/v1/syncing/genderless-child-syncing-meadow-v1-strip-48x64.png';
import meadowGenderlessWritingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-genderless/actions/v1/writing/genderless-child-writing-meadow-v1-strip-48x64.png';
import meadowGirlIdleUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-girl/idle/girl-child-idle-meadow-v1-strip-48x64.png';
import meadowGirlMoveUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-girl/moving/v1/girl-child-move-8dir-4frame-meadow-v1-48x64.png';
import meadowGirlExecutingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-girl/actions/v1/executing/girl-child-executing-meadow-v1-strip-48x64.png';
import meadowGirlErrorUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-girl/actions/v1/error/girl-child-error-meadow-v1-strip-48x64.png';
import meadowGirlResearchingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-girl/actions/v1/researching/girl-child-researching-meadow-v1-strip-48x64.png';
import meadowGirlSyncingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-girl/actions/v1/syncing/girl-child-syncing-meadow-v1-strip-48x64.png';
import meadowGirlWritingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/meadow/ai-agent-child-girl/actions/v1/writing/girl-child-writing-meadow-v1-strip-48x64.png';
import berryBoyIdleUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-boy/idle/boy-child-idle-berry-v1-strip-48x64.png';
import berryBoyMoveUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-boy/moving/v1/boy-child-move-8dir-4frame-berry-v1-48x64.png';
import berryBoyExecutingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-boy/actions/v1/executing/boy-child-executing-berry-v1-strip-48x64.png';
import berryBoyErrorUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-boy/actions/v1/error/boy-child-error-berry-v1-strip-48x64.png';
import berryBoyResearchingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-boy/actions/v1/researching/boy-child-researching-berry-v1-strip-48x64.png';
import berryBoySyncingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-boy/actions/v1/syncing/boy-child-syncing-berry-v1-strip-48x64.png';
import berryBoyWritingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-boy/actions/v1/writing/boy-child-writing-berry-v1-strip-48x64.png';
import berryGenderlessIdleUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-genderless/idle/genderless-child-idle-berry-v1-strip-48x64.png';
import berryGenderlessMoveUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-genderless/moving/v1/genderless-child-move-8dir-4frame-berry-v1-48x64.png';
import berryGenderlessExecutingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-genderless/actions/v1/executing/genderless-child-executing-berry-v1-strip-48x64.png';
import berryGenderlessErrorUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-genderless/actions/v1/error/genderless-child-error-berry-v1-strip-48x64.png';
import berryGenderlessResearchingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-genderless/actions/v1/researching/genderless-child-researching-berry-v1-strip-48x64.png';
import berryGenderlessSyncingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-genderless/actions/v1/syncing/genderless-child-syncing-berry-v1-strip-48x64.png';
import berryGenderlessWritingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-genderless/actions/v1/writing/genderless-child-writing-berry-v1-strip-48x64.png';
import berryGirlIdleUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-girl/idle/girl-child-idle-berry-v1-strip-48x64.png';
import berryGirlMoveUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-girl/moving/v1/girl-child-move-8dir-4frame-berry-v1-48x64.png';
import berryGirlExecutingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-girl/actions/v1/executing/girl-child-executing-berry-v1-strip-48x64.png';
import berryGirlErrorUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-girl/actions/v1/error/girl-child-error-berry-v1-strip-48x64.png';
import berryGirlResearchingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-girl/actions/v1/researching/girl-child-researching-berry-v1-strip-48x64.png';
import berryGirlSyncingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-girl/actions/v1/syncing/girl-child-syncing-berry-v1-strip-48x64.png';
import berryGirlWritingUrl from '@/assets/design/sprites/characters/v2/colorways/v1/berry/ai-agent-child-girl/actions/v1/writing/girl-child-writing-berry-v1-strip-48x64.png';
import rabbitIdleUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-rabbit/idle/rabbit-child-idle-plush-v1-strip-48x64.png';
import rabbitMoveUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-rabbit/moving/v1/rabbit-child-move-8dir-4frame-plush-v1-48x64.png';
import rabbitExecutingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-rabbit/actions/v1/executing/rabbit-child-executing-4frame-plush-v1-strip-48x64.png';
import rabbitErrorUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-rabbit/actions/v1/error/rabbit-child-error-4frame-plush-v1-strip-48x64.png';
import rabbitResearchingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-rabbit/actions/v1/researching/rabbit-child-researching-4frame-plush-v1-strip-48x64.png';
import rabbitSyncingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-rabbit/actions/v1/syncing/rabbit-child-syncing-4frame-plush-v1-strip-48x64.png';
import rabbitWritingUrl from '@/assets/design/sprites/characters/v2/ai-agent-child-rabbit/actions/v1/writing/rabbit-child-writing-4frame-plush-v1-strip-48x64.png';
import { recolorRabbitSpriteSheet } from '@/lib/rabbit-appearance';
import AgentSpeechBubble from './AgentSpeechBubble';
import type { Classroom3DAgentState } from './Classroom3DCanvas';
import ClassroomSunlightControls from './ClassroomSunlightControls';
import CasdoorSignInButton from './CasdoorSignInButton';
import VirtualJoystick from './VirtualJoystick';
import PortalOrInline from './PortalOrInline';
import { MOBILE_CLASSROOM_QUERY, useMediaQuery } from '@/lib/use-media-query';
import {
  GUEST_TOUR_HINT_PREFIX,
  GUEST_TOUR_HINT_SUFFIX,
  visitorRoamLabel,
  visitorRoamTitle,
} from '@/lib/classroom-visitor-copy';
import ClassroomInfoPanel from './ClassroomInfoPanel';
import {
  loadShowChatBubbles,
  subscribeShowChatBubbles,
} from '@/lib/classroom-bubble-preference';
import { notifyError } from '@/components/ActionToast';

const Classroom3DCanvas = dynamic(() => import('./Classroom3DCanvas'), {
  ssr: false,
  loading: () => <div className="sceneLoading">正在载入 3D 渲染引擎…</div>,
});

const VIEW_MODE_STORAGE_KEY = 'oc-kindergarten-view-mode';
type SceneViewMode = '2d' | '3d';
import { agentActionNotice } from '@/lib/agent-action-notice';
import { agentRuntimeStateNotice } from '@/lib/agent-runtime-notice';
import {
  AgentEventAdapter,
  AgentEventSource,
  AgentPresenceEvent,
  AgentRuntimeEvent,
  AgentStateEvent,
  createMockAgentEventAdapter,
  parseAgentRuntimeEvent,
} from '@/lib/agent-event-contract';
import { agentIncomingMessageNotice } from '@/lib/agent-message-presentation';
import AgentRingMenu, { type AgentRingMenuItem } from '@/components/AgentRingMenu';
import type { AgentInteractionEvent } from '@/lib/agent-event-contract';
import { formatStudentNo, matchesAdminSearch, nameKey, sameNameTagLabels } from '@/lib/name-rules';
import {
  INTERACTION_KINDS,
  INTERACTION_KIND_SPECS,
  type InteractionKind,
} from '@/lib/agent-interaction-contract';
import AgentProfilePanel from '@/components/AgentProfilePanel';
import LongSessionTip from '@/components/LongSessionTip';
import {
  isClassroomBadge,
  type ClassroomBadge,
  type ClassroomBadgeKind,
  nameTagBadgeRows,
} from '@/lib/member-level-contract';
import {
  UI_SETTINGS_EVENT,
  UI_SETTINGS_STORAGE_KEY,
  applyUiSettings,
  loadUiSettings,
} from '@/lib/classroom-ui-settings';
import AgentRecentLogPanel from '@/components/AgentRecentLogPanel';
import {
  isAgentRecentLogUnreadCandidate,
  type AgentRecentLogItem,
} from '@/lib/agent-recent-log-contract';
import {
  agentMessageVisibility,
  PRIVATE_BUBBLE_LABEL,
  PRIVATE_BUBBLE_TIP,
} from '@/lib/agent-message-visibility';
import type { AgentMessageVisibility } from '@/lib/agent-event-contract';
import { resolveAgentStateLiveness } from '@/lib/agent-state-liveness';
import { pixelToWorld3D } from '@/lib/classroom-3d-layout';
import {
  type AvatarControlTarget,
  type AvatarPresenceTransport,
  CONTROL_TARGET_NONE,
  canTakeOverAgent,
  createLocalAvatarPresenceTransport,
  cycleOwnedAgentId,
  getControlledOwnedAgentId,
  isEditableEventTarget,
  pickDefaultSelectedAgentId,
  resolveKeyboardControlAction,
  shouldAutoReleaseOnEvent,
} from '@/lib/classroom-avatar-control';
import {
  CLASSROOM_SNAPSHOT_END_EVENT,
  CLASSROOM_SNAPSHOT_EVENT,
} from '@/lib/classroom-snapshot-protocol';
import {
  AgentAppearancePreset,
  AgentProfile,
  parseAgentProfile,
} from '@/lib/agent-registry-contract';
import {
  enqueueActivityWaiter,
  removeAgentFromActivityWaitQueues,
  shiftActivityWaiter,
} from '@/lib/activity-wait-queue';
import {
  moveSelectedLayerToFront,
  selectSceneAgentAtPoint,
  type SceneAgentHitLayer,
} from '@/lib/scene-agent-selection';
import {
  ACTIVITY_REGIONS,
  ActivityRegionFullError,
  AGENT_GROUND_OCCUPANCY,
  AGENT_TASK_STATES,
  AgentTaskState,
  activityPointsOverlap,
  activityRegionTargets,
  CharacterId,
  DIRECTION_ORDER,
  Direction,
  directionFromDelta,
  findPath,
  pointToTile,
  Point,
  PLAYER_ENTRY_LANDING,
  PLAYER_ENTRY_LANDING_TILE,
  PLAYER_JOIN_SPAWN,
  PLAYER_JOIN_SPAWN_TILE,
  STATE_CONFIG,
  selectActivityTarget,
  TILE_SIZE,
  tileToAnchor,
  WALKABILITY,
  isTileWalkable,
  setDecorBlockedTiles,
  WORLD_SIZE,
} from '@/lib/classroom-runtime';
import { CLASSROOM_NOT_MINE_TIP } from '@/lib/help-tips';
import FeedbackButton from '@/components/FeedbackButton';
import { AGENT_BRAND_ICONS, isAgentBrand, type AgentBrand } from '@/lib/agent-brand';
import { CLASSROOM_ZONE_LINKS, zoneLinkForProp, type ClassroomZoneLink } from '@/lib/classroom-zone-links';
import ClassroomZonePanel from '@/components/ClassroomZonePanel';
import ClassroomSkinPicker from '@/components/ClassroomSkinPicker';
import {
  drawClassroom2DSkinWallDecor,
  drawClassroom2DWindow,
  getClassroom2DSkinFloorDecor,
} from '@/lib/classroom-2d-scene';
import {
  type ClassroomSkyPhase,
  loadSunlightConfig,
  resolveClassroomLighting,
  SUNLIGHT_CHANGE_EVENT,
  SUNLIGHT_STORAGE_KEY,
} from '@/lib/classroom-3d-sunlight';
import {
  type ClassroomSkinId,
  getClassroomSkin,
  loadSkinPreference,
  resolveClassroomSkin,
  subscribeSkinPreference,
} from '@/lib/classroom-skins';

const FRAME_SIZE = { width: 48, height: 64 } as const;
const MOVE_FRAME_MS = 125;
const MOVE_SPEED_PX_PER_SECOND = 70;
const ROAM_2D_SPEED_PX_PER_SECOND = 86;
const ROAM_2D_SPAWN: Point = { x: 256, y: 168 };
const ROAM_2D_VARIANTS: readonly CharacterId[] = [
  'rabbit',
  'boy',
  'girl',
  'genderless',
];
const ROAM_2D_VARIANT_LABELS: Record<CharacterId, string> = {
  boy: '男孩',
  girl: '女孩',
  genderless: '无性别',
  rabbit: '小兔子',
};
const DOOR_POSITION = { x: 296, y: 0 } as const;
const DOOR_TRANSITION_MS = 360;
const DOOR_OPEN_HOLD_MS = 1500;
const JOIN_STAGGER_MS = 2700;
const LEAVE_STAGGER_MS = 4200;
const NAME_TAG_FONT = '700 9px ui-sans-serif, system-ui, sans-serif';
const NAME_TAG_HEIGHT = 15;
const NAME_TAG_MAX_TEXT_WIDTH = 96;
const NAME_TAG_HORIZONTAL_PADDING = 6;
const NAME_TAG_VERTICAL_GAP = 3;
const NAME_TAG_EDGE_MARGIN = 2;
const NAME_TAG_ICON_SIZE = 10;
const NAME_TAG_ICON_GAP = 2;

const brandImageCache = new Map<AgentBrand, HTMLImageElement>();

/** 名牌前的 Agent logo；图片还没加载好时返回 null，名牌先不留位置。 */
function brandImage(brand: AgentBrand | undefined): HTMLImageElement | null {
  if (!brand || typeof Image === 'undefined') return null;
  let image = brandImageCache.get(brand);
  if (!image) {
    image = new Image();
    image.decoding = 'async';
    image.src = AGENT_BRAND_ICONS[brand];
    brandImageCache.set(brand, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}
const SPEECH_BUBBLE_DURATION_MS = 12_000;
const ADMIN_ONLY_TEST_AGENT_IDS = new Set([
  'agent-scout',
  'agent-bloom',
  'agent-spark',
]);

const TEST_AGENT_PURGE_CONFIRMATION = '确认删除';

interface PurgeableAgentView {
  agentId: string;
  displayName: string;
  studentNo?: number;
  source: string;
  providers: string[];
  parentDisplayName: string | null;
  parentEmail: string | null;
  enrollmentStatus: string | null;
  presence: string | null;
  state: string | null;
  archived: boolean;
  purgeEligible: boolean;
}

interface PurgeableEnrollmentView {
  enrollmentId: string;
  status: string;
  provider: string | null;
  nativeAgentId: string | null;
  draftDisplayName: string | null;
  parentDisplayName: string | null;
  parentEmail: string | null;
  purgeEligible: boolean;
  updatedAt: string;
}

const PURGE_ENROLLMENT_STATUS_LABELS: Record<string, string> = {
  draft: '待生成配对码',
  awaiting_pairing: '等待配对',
  pending_parent_confirmation: '等待确认',
  active: '在园（无档案）',
  suspended: '已暂停（无档案）',
  archived: '已归档',
};

function purgeOwnerLabel(name: string | null, email: string | null): string {
  if (name && email) return `${name}（${email}）`;
  return name ?? email ?? '未知家长';
}

function isAdminOnlyTestAgent(agentId: string): boolean {
  return ADMIN_ONLY_TEST_AGENT_IDS.has(agentId);
}

const RUNTIME_STEPS = [
  ['State', '任务状态转换为明确的场景目标'],
  ['Route', '在 32px 网格上用 8 邻域 A* 计算路径'],
  ['Move', '按路径向量切换 8 方向移动动画'],
  ['Render', '通过轮底锚点和实时 Y-sort 完成遮挡'],
] as const;

type DoorPhase = 'closed' | 'opening' | 'open' | 'closing';

interface DoorState {
  phase: DoorPhase;
  phaseStartedAt: number;
}

const STATE_FRAME_MS: Record<AgentTaskState, number> = {
  idle: 320,
  writing: 200,
  researching: 220,
  executing: 180,
  syncing: 200,
  error: 240,
};

const REGION_CAPACITIES = Object.fromEntries(
  AGENT_TASK_STATES.map((state) => [state, activityRegionTargets(state).length]),
) as Record<AgentTaskState, number>;

type ImageKey =
  | 'foundation'
  | 'entranceDoorClosed'
  | 'entranceDoorOpen'
  | 'readingBookshelf'
  | 'readingBookBin'
  | 'blockTable'
  | 'diagnosticRepairStation'
  | 'toyBin'
  | 'writingTable'
  | 'syncMailStation'
  | 'boyIdle'
  | 'boyMove'
  | 'boyResearching'
  | 'boyWriting'
  | 'boyExecuting'
  | 'boyError'
  | 'boySyncing'
  | 'girlIdle'
  | 'girlMove'
  | 'girlResearching'
  | 'girlWriting'
  | 'girlExecuting'
  | 'girlError'
  | 'girlSyncing'
  | 'genderlessIdle'
  | 'genderlessMove'
  | 'genderlessResearching'
  | 'genderlessWriting'
  | 'genderlessExecuting'
  | 'genderlessError'
  | 'genderlessSyncing'
  | 'meadowBoyIdle'
  | 'meadowBoyMove'
  | 'meadowBoyResearching'
  | 'meadowBoyWriting'
  | 'meadowBoyExecuting'
  | 'meadowBoyError'
  | 'meadowBoySyncing'
  | 'meadowGirlIdle'
  | 'meadowGirlMove'
  | 'meadowGirlResearching'
  | 'meadowGirlWriting'
  | 'meadowGirlExecuting'
  | 'meadowGirlError'
  | 'meadowGirlSyncing'
  | 'meadowGenderlessIdle'
  | 'meadowGenderlessMove'
  | 'meadowGenderlessResearching'
  | 'meadowGenderlessWriting'
  | 'meadowGenderlessExecuting'
  | 'meadowGenderlessError'
  | 'meadowGenderlessSyncing'
  | 'berryBoyIdle'
  | 'berryBoyMove'
  | 'berryBoyResearching'
  | 'berryBoyWriting'
  | 'berryBoyExecuting'
  | 'berryBoyError'
  | 'berryBoySyncing'
  | 'berryGirlIdle'
  | 'berryGirlMove'
  | 'berryGirlResearching'
  | 'berryGirlWriting'
  | 'berryGirlExecuting'
  | 'berryGirlError'
  | 'berryGirlSyncing'
  | 'berryGenderlessIdle'
  | 'berryGenderlessMove'
  | 'berryGenderlessResearching'
  | 'berryGenderlessWriting'
  | 'berryGenderlessExecuting'
  | 'berryGenderlessError'
  | 'berryGenderlessSyncing'
  | 'rabbitIdle'
  | 'rabbitMove'
  | 'rabbitResearching'
  | 'rabbitWriting'
  | 'rabbitExecuting'
  | 'rabbitError'
  | 'rabbitSyncing';

interface AgentSpec {
  id: string;
  character: CharacterId;
  appearancePreset: AgentAppearancePreset;
  name: string;
  /** 入园学号：教室里有同名宝宝时名牌显示 */
  studentNo?: number;
  role: string;
  color: string;
  spawn: Point;
  footprint: readonly [number, number];
  movingImage: ImageKey;
  stateImages: Record<AgentTaskState, ImageKey>;
}

interface RuntimeAgent extends AgentSpec {
  x: number;
  y: number;
  direction: Direction;
  moving: boolean;
  taskState: AgentTaskState;
  path: Point[];
  pathIndex: number;
  routeLength: number;
  visible: boolean;
  targetPoint: Point | null;
  waitingForState: AgentTaskState | null;
  onArrival: (() => void) | null;
  /** 宝宝互动时原地跳一跳，到这个时间（performance.now()）为止 */
  emoteUntil?: number;
}

interface AgentView {
  id: string;
  name: string;
  role: string;
  color: string;
  taskState: AgentTaskState;
  direction: Direction;
  moving: boolean;
  routeLength: number;
  visible: boolean;
  targetPoint: Point | null;
  waitingForState: AgentTaskState | null;
  x: number;
  y: number;
}

const PRIVACY_TIP_DISMISSED_KEY = 'oc-kindergarten:bubble-privacy-tip-dismissed-v1';

interface AgentSpeechView {
  eventId: string;
  content: string;
  visibility: AgentMessageVisibility;
  /** 宝宝互动的气泡标签，例如「🤝 只有双方主人能看到」 */
  scopeLabel?: string;
}

const INTERACTION_TARGET_DELAY_MS = 900;
// 同名打招呼：等新来的宝宝走进门再冒气泡
const FLAVOR_NEWCOMER_DELAY_MS = 1_500;
const FLAVOR_RESIDENT_DELAY_MS = 2_500;
const INTERACTION_EMOTE_MS = 1_600;
const INTERACTION_WALK_TIMEOUT_MS = 9_000;
const NEIGHBOR_OFFSETS: Array<[number, number]> = [[-1, 0], [1, 0], [0, 1], [0, -1], [-1, 1], [1, 1]];

/** 让 a 面向 b（只用上下左右，互动时看起来像面对面） */
function faceToward(a: { x: number; y: number }, b: { x: number; y: number }): Direction {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'down' : 'up';
}

interface EventStatusView {
  eventId: string;
  type: AgentRuntimeEvent['type'];
  source: AgentEventSource;
  sequence: number;
  agentId: string;
  detail: string;
}

interface Roamer2DState {
  active: boolean;
  x: number;
  y: number;
  direction: Direction;
  moving: boolean;
  variant: CharacterId;
  action: AgentTaskState;
}

function isRoam2DPointWalkable(x: number, y: number): boolean {
  if (x < 18 || x > WORLD_SIZE.width - 18 || y < 72 || y > WORLD_SIZE.height - 6) {
    return false;
  }
  const [col, row] = pointToTile({ x, y });
  return isTileWalkable([col, row]);
}

function snapPointToWalkable2D(x: number, y: number): Point {
  if (isRoam2DPointWalkable(x, y)) return { x, y };
  const [startCol, startRow] = pointToTile({ x, y });
  const maxRow = WALKABILITY.length - 1;
  const maxCol = WALKABILITY[0].length - 1;
  let best: Point | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (let radius = 0; radius <= 10; radius += 1) {
    for (let dr = -radius; dr <= radius; dr += 1) {
      for (let dc = -radius; dc <= radius; dc += 1) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue;
        const r = startRow + dr;
        const c = startCol + dc;
        if (r < 0 || r > maxRow || c < 0 || c > maxCol) continue;
        if (!isTileWalkable([c, r])) continue;
        const anchor = tileToAnchor([c, r]);
        if (!isRoam2DPointWalkable(anchor.x, anchor.y)) continue;
        const dx = anchor.x - x;
        const dy = anchor.y - y;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          best = anchor;
        }
      }
    }
    if (best) return best;
  }
  return { ...ROAM_2D_SPAWN };
}

interface AgentNameTagLayout {
  label: string;
  x: number;
  y: number;
  width: number;
  pointerX: number;
}

function fitCanvasText(
  context: CanvasRenderingContext2D,
  value: string,
  maxWidth: number,
): string {
  if (context.measureText(value).width <= maxWidth) return value;

  const characters = Array.from(value);
  const ellipsis = '…';
  let lower = 0;
  let upper = characters.length;

  while (lower < upper) {
    const middle = Math.ceil((lower + upper) / 2);
    const candidate = `${characters.slice(0, middle).join('')}${ellipsis}`;
    if (context.measureText(candidate).width <= maxWidth) lower = middle;
    else upper = middle - 1;
  }

  return `${characters.slice(0, lower).join('')}${ellipsis}`;
}

function agentNameTagLayout(
  context: CanvasRenderingContext2D,
  agent: RuntimeAgent,
  icon: HTMLImageElement | null = null,
): AgentNameTagLayout {
  context.font = NAME_TAG_FONT;
  const label = fitCanvasText(
    context,
    agent.name,
    NAME_TAG_MAX_TEXT_WIDTH,
  );
  const width = Math.ceil(context.measureText(label).width) +
    NAME_TAG_HORIZONTAL_PADDING * 2 +
    (icon ? NAME_TAG_ICON_SIZE + NAME_TAG_ICON_GAP : 0);
  const preferredX = Math.round(agent.x - width / 2);
  const x = Math.max(
    NAME_TAG_EDGE_MARGIN,
    Math.min(
      WORLD_SIZE.width - width - NAME_TAG_EDGE_MARGIN,
      preferredX,
    ),
  );
  const y = Math.max(
    NAME_TAG_EDGE_MARGIN,
    Math.round(
      agent.y - FRAME_SIZE.height - NAME_TAG_VERTICAL_GAP - NAME_TAG_HEIGHT,
    ),
  );
  const pointerX = Math.max(x + 6, Math.min(x + width - 6, agent.x));
  return { label, x, y, width, pointerX };
}

function drawAgentNameTag(
  context: CanvasRenderingContext2D,
  agent: RuntimeAgent,
  icon: HTMLImageElement | null = null,
  layout = agentNameTagLayout(context, agent, icon),
  /** 自己的宝宝名牌有宝宝颜色的描边，别人的宝宝没有，方便一眼区分 */
  outlined = true,
  /** 名牌下面还有徽章行时不画指向头顶的小三角（徽章行紧贴在头顶上） */
  withPointer = true,
) {
  context.save();
  context.font = NAME_TAG_FONT;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const { label, x, y, width, pointerX } = layout;

  context.fillStyle = 'rgba(255, 255, 255, 0.94)';
  context.strokeStyle = agent.color;
  context.lineWidth = 1;
  context.beginPath();
  context.roundRect(x + 0.5, y + 0.5, width - 1, NAME_TAG_HEIGHT - 1, 4);
  context.fill();
  if (outlined) context.stroke();

  if (withPointer) {
    context.beginPath();
    context.moveTo(pointerX - 3, y + NAME_TAG_HEIGHT - 1);
    context.lineTo(pointerX, y + NAME_TAG_HEIGHT + 2);
    context.lineTo(pointerX + 3, y + NAME_TAG_HEIGHT - 1);
    context.closePath();
    context.fill();
    if (outlined) context.stroke();
  }

  const iconSpace = icon ? NAME_TAG_ICON_SIZE + NAME_TAG_ICON_GAP : 0;
  if (icon) {
    context.drawImage(
      icon,
      x + NAME_TAG_HORIZONTAL_PADDING - 1,
      y + (NAME_TAG_HEIGHT - NAME_TAG_ICON_SIZE) / 2,
      NAME_TAG_ICON_SIZE,
      NAME_TAG_ICON_SIZE,
    );
  }
  context.fillStyle = '#17324a';
  context.fillText(label, x + (width + iconSpace) / 2, y + NAME_TAG_HEIGHT / 2 + 0.5);
  context.restore();
}

/** 宝宝互动时原地跳一跳：2D 精灵往上抬几像素 */
function emoteLift2D(agent: { emoteUntil?: number; moving: boolean }): number {
  if (agent.emoteUntil === undefined || agent.moving) return 0;
  const now = performance.now();
  if (agent.emoteUntil <= now) return 0;
  return Math.round(Math.abs(Math.sin(now / 120)) * 7);
}

/** 按「界面设置」放大 / 缩小名牌：以名牌下方小三角的尖为中心，名牌仍然指着宝宝头顶 */
function withNameTagScale(
  context: CanvasRenderingContext2D,
  layout: { y: number; pointerX: number },
  scale: number,
  draw: () => void,
) {
  if (Math.abs(scale - 1) < 0.001) {
    draw();
    return;
  }
  const anchorX = layout.pointerX;
  const anchorY = layout.y + NAME_TAG_HEIGHT + 2;
  context.save();
  context.translate(anchorX, anchorY);
  context.scale(scale, scale);
  context.translate(-anchorX, -anchorY);
  draw();
  context.restore();
}

const NAME_TAG_ROLE_FONT = '900 8px ui-sans-serif, system-ui, sans-serif';

/** 名牌徽章的颜色：园长紫底金边、老师苹果红、小助教暖黄，一眼能认出来 */
const ROLE_BADGE_COLORS: Record<ClassroomBadgeKind, { fill: string; stroke: string; text: string }> = {
  principal: { fill: '#6b3fa0', stroke: '#f5c542', text: '#ffffff' },
  teacher: { fill: '#d9472b', stroke: '#ffffff', text: '#ffffff' },
  role: { fill: '#ffe08a', stroke: '#d99a1e', text: '#6b4200' },
};

/** 名牌下面每行徽章的高度和行距（世界坐标） */
const NAME_TAG_BADGE_ROW_HEIGHT = 12;
const NAME_TAG_BADGE_ROW_GAP = 2;

/** 名牌下面有几行徽章，名牌就往上抬多少，整叠的底仍然贴着宝宝头顶 */
function nameTagBadgeLift(rows: number): number {
  return rows * (NAME_TAG_BADGE_ROW_HEIGHT + NAME_TAG_BADGE_ROW_GAP);
}

/**
 * 名牌下面的徽章行（负责人 2026-12-06）：第二行「园长的宝宝 / 带班老师的宝宝」，第三行宝宝自己的角色（例如小助教）。
 * 每行以名牌中间为中心，超出教室边缘时往里挪。家长的普通上学宝宝没有。
 */
function drawRoleBadgeRows(
  context: CanvasRenderingContext2D,
  tagLayout: AgentNameTagLayout,
  rows: ClassroomBadge[][],
) {
  if (rows.length === 0) return;
  context.save();
  context.font = NAME_TAG_ROLE_FONT;
  const height = NAME_TAG_BADGE_ROW_HEIGHT;
  const gap = 3;
  const centerX = tagLayout.x + tagLayout.width / 2;
  rows.forEach((row, rowIndex) => {
    const widths = row.map((badge) => Math.ceil(context.measureText(badge.text).width) + 10);
    const total = widths.reduce((sum, width) => sum + width, 0) + gap * (row.length - 1);
    let x = Math.round(centerX - total / 2);
    x = Math.max(NAME_TAG_EDGE_MARGIN, Math.min(WORLD_SIZE.width - NAME_TAG_EDGE_MARGIN - total, x));
    const y = tagLayout.y + NAME_TAG_HEIGHT + NAME_TAG_BADGE_ROW_GAP + rowIndex * (height + NAME_TAG_BADGE_ROW_GAP);
    row.forEach((badge, index) => {
      const width = widths[index]!;
      const colors = ROLE_BADGE_COLORS[badge.kind];
      context.shadowColor = 'rgba(23, 50, 74, 0.35)';
      context.shadowBlur = 3;
      context.shadowOffsetY = 1;
      context.fillStyle = colors.fill;
      context.beginPath();
      context.roundRect(x + 0.5, y + 0.5, width - 1, height - 1, height / 2);
      context.fill();
      context.shadowColor = 'transparent';
      context.strokeStyle = colors.stroke;
      context.lineWidth = 1.2;
      context.stroke();
      context.fillStyle = colors.text;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(badge.text, x + width / 2, y + height / 2 + 0.5);
      x += width + gap;
    });
  });
  context.restore();
}

const NAME_TAG_BADGE_FONT = '800 7px ui-sans-serif, system-ui, sans-serif';

/** 名牌右上角的红色未读数：宝宝说了话但主人还没在「最近动态」里看过。 */
function drawUnreadBadge(
  context: CanvasRenderingContext2D,
  layout: AgentNameTagLayout,
  count: number,
) {
  if (count <= 0) return;
  const label = count > 9 ? '9+' : String(count);
  context.save();
  context.font = NAME_TAG_BADGE_FONT;
  const radius = 5.5;
  const width = Math.max(radius * 2, context.measureText(label).width + 6);
  const centerX = layout.x + layout.width - 1;
  const centerY = layout.y;
  context.fillStyle = '#e5484d';
  context.strokeStyle = '#ffffff';
  context.lineWidth = 1.2;
  context.beginPath();
  context.roundRect(centerX - width / 2, centerY - radius, width, radius * 2, radius);
  context.fill();
  context.stroke();
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, centerX, centerY + 0.5);
  context.restore();
}

/** 每只宝宝「最近动态」看到哪儿了，只存在这台电脑的浏览器里。 */
const AGENT_LOG_SEEN_STORAGE_KEY = 'oc-kindergarten-agent-log-seen';

function readAgentLogSeen(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(AGENT_LOG_SEEN_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function markAgentLogSeen(agentId: string) {
  try {
    const seen = readAgentLogSeen();
    seen[agentId] = new Date().toISOString();
    window.localStorage.setItem(AGENT_LOG_SEEN_STORAGE_KEY, JSON.stringify(seen));
  } catch {
    // 存不了就算了，下次打开页面未读数可能偏多
  }
}

const CHARACTER_ASSETS: Record<
  AgentAppearancePreset,
  Record<CharacterId, Pick<AgentSpec, 'movingImage' | 'stateImages'>>
> = {
  classic: {
    boy: {
      movingImage: 'boyMove',
      stateImages: {
        idle: 'boyIdle',
        writing: 'boyWriting',
        researching: 'boyResearching',
        executing: 'boyExecuting',
        syncing: 'boySyncing',
        error: 'boyError',
      },
    },
    girl: {
      movingImage: 'girlMove',
      stateImages: {
        idle: 'girlIdle',
        writing: 'girlWriting',
        researching: 'girlResearching',
        executing: 'girlExecuting',
        syncing: 'girlSyncing',
        error: 'girlError',
      },
    },
    genderless: {
      movingImage: 'genderlessMove',
      stateImages: {
        idle: 'genderlessIdle',
        writing: 'genderlessWriting',
        researching: 'genderlessResearching',
        executing: 'genderlessExecuting',
        syncing: 'genderlessSyncing',
        error: 'genderlessError',
      },
    },
    rabbit: {
      movingImage: 'rabbitMove',
      stateImages: {
        idle: 'rabbitIdle',
        writing: 'rabbitWriting',
        researching: 'rabbitResearching',
        executing: 'rabbitExecuting',
        syncing: 'rabbitSyncing',
        error: 'rabbitError',
      },
    },
  },
  meadow: {
    boy: {
      movingImage: 'meadowBoyMove',
      stateImages: {
        idle: 'meadowBoyIdle',
        writing: 'meadowBoyWriting',
        researching: 'meadowBoyResearching',
        executing: 'meadowBoyExecuting',
        syncing: 'meadowBoySyncing',
        error: 'meadowBoyError',
      },
    },
    girl: {
      movingImage: 'meadowGirlMove',
      stateImages: {
        idle: 'meadowGirlIdle',
        writing: 'meadowGirlWriting',
        researching: 'meadowGirlResearching',
        executing: 'meadowGirlExecuting',
        syncing: 'meadowGirlSyncing',
        error: 'meadowGirlError',
      },
    },
    genderless: {
      movingImage: 'meadowGenderlessMove',
      stateImages: {
        idle: 'meadowGenderlessIdle',
        writing: 'meadowGenderlessWriting',
        researching: 'meadowGenderlessResearching',
        executing: 'meadowGenderlessExecuting',
        syncing: 'meadowGenderlessSyncing',
        error: 'meadowGenderlessError',
      },
    },
    rabbit: {
      movingImage: 'rabbitMove',
      stateImages: {
        idle: 'rabbitIdle',
        writing: 'rabbitWriting',
        researching: 'rabbitResearching',
        executing: 'rabbitExecuting',
        syncing: 'rabbitSyncing',
        error: 'rabbitError',
      },
    },
  },
  berry: {
    boy: {
      movingImage: 'berryBoyMove',
      stateImages: {
        idle: 'berryBoyIdle',
        writing: 'berryBoyWriting',
        researching: 'berryBoyResearching',
        executing: 'berryBoyExecuting',
        syncing: 'berryBoySyncing',
        error: 'berryBoyError',
      },
    },
    girl: {
      movingImage: 'berryGirlMove',
      stateImages: {
        idle: 'berryGirlIdle',
        writing: 'berryGirlWriting',
        researching: 'berryGirlResearching',
        executing: 'berryGirlExecuting',
        syncing: 'berryGirlSyncing',
        error: 'berryGirlError',
      },
    },
    genderless: {
      movingImage: 'berryGenderlessMove',
      stateImages: {
        idle: 'berryGenderlessIdle',
        writing: 'berryGenderlessWriting',
        researching: 'berryGenderlessResearching',
        executing: 'berryGenderlessExecuting',
        syncing: 'berryGenderlessSyncing',
        error: 'berryGenderlessError',
      },
    },
    rabbit: {
      movingImage: 'rabbitMove',
      stateImages: {
        idle: 'rabbitIdle',
        writing: 'rabbitWriting',
        researching: 'rabbitResearching',
        executing: 'rabbitExecuting',
        syncing: 'rabbitSyncing',
        error: 'rabbitError',
      },
    },
  },
};

function colorFromAgentId(agentId: string): string {
  let hash = 0;
  for (let index = 0; index < agentId.length; index += 1) {
    hash = (hash * 31 + agentId.charCodeAt(index)) >>> 0;
  }
  const hue = hash % 360;
  return `hsl(${hue} 55% 48%)`;
}

function profileToAgentSpec(profile: AgentProfile): AgentSpec {
  const assets = CHARACTER_ASSETS[profile.appearancePreset][
    profile.characterVariant
  ];
  return {
    id: profile.agentId,
    character: profile.characterVariant,
    appearancePreset: profile.appearancePreset,
    name: profile.displayName,
    ...(profile.studentNo === undefined ? {} : { studentNo: profile.studentNo }),
    role: profile.role ?? 'AI agent',
    color: profile.color ?? colorFromAgentId(profile.agentId),
    spawn: PLAYER_JOIN_SPAWN,
    footprint: [AGENT_GROUND_OCCUPANCY.width, AGENT_GROUND_OCCUPANCY.height],
    movingImage: assets.movingImage,
    stateImages: assets.stateImages,
  };
}

const PROP_SPECS = [
  {
    id: 'reading-bookshelf',
    image: 'readingBookshelf' as const,
    x: 24,
    y: 40,
    sortY: 84,
    stableOrder: 10,
    width: 96,
    height: 44,
    actionState: 'researching' as const,
  },
  {
    id: 'reading-book-bin',
    image: 'readingBookBin' as const,
    x: 128,
    y: 44,
    sortY: 84,
    stableOrder: 20,
    width: 48,
    height: 40,
    actionState: 'researching' as const,
  },
  {
    id: 'writing-table',
    image: 'writingTable' as const,
    x: 200,
    y: 56,
    sortY: 112,
    stableOrder: 30,
    width: 96,
    height: 56,
    actionState: 'writing' as const,
  },
  {
    id: 'block-table',
    image: 'blockTable' as const,
    x: 360,
    y: 56,
    sortY: 112,
    stableOrder: 40,
    width: 96,
    height: 56,
    actionState: 'executing' as const,
  },
  {
    id: 'toy-bin',
    image: 'toyBin' as const,
    x: 464,
    y: 64,
    sortY: 112,
    stableOrder: 50,
    width: 40,
    height: 48,
    actionState: 'executing' as const,
  },
  {
    id: 'diagnostic-repair-station',
    image: 'diagnosticRepairStation' as const,
    x: 144,
    y: 200,
    sortY: 248,
    stableOrder: 60,
    width: 96,
    height: 48,
    actionState: 'error' as const,
  },
  {
    id: 'sync-mail-station',
    image: 'syncMailStation' as const,
    x: 304,
    y: 200,
    sortY: 248,
    stableOrder: 70,
    width: 96,
    height: 48,
    actionState: 'syncing' as const,
  },
] as const;

const IMAGE_URLS: Record<ImageKey, string> = {
  foundation: foundationUrl.src,
  entranceDoorClosed: entranceDoorClosedUrl.src,
  entranceDoorOpen: entranceDoorOpenUrl.src,
  readingBookshelf: readingBookshelfUrl.src,
  readingBookBin: readingBookBinUrl.src,
  blockTable: blockTableUrl.src,
  diagnosticRepairStation: diagnosticRepairStationUrl.src,
  toyBin: toyBinUrl.src,
  writingTable: writingTableUrl.src,
  syncMailStation: syncMailStationUrl.src,
  boyIdle: boyIdleUrl.src,
  boyMove: boyMoveUrl.src,
  boyResearching: boyResearchingUrl.src,
  boyWriting: boyWritingUrl.src,
  boyExecuting: boyExecutingUrl.src,
  boyError: boyErrorUrl.src,
  boySyncing: boySyncingUrl.src,
  girlIdle: girlIdleUrl.src,
  girlMove: girlMoveUrl.src,
  girlResearching: girlResearchingUrl.src,
  girlWriting: girlWritingUrl.src,
  girlExecuting: girlExecutingUrl.src,
  girlError: girlErrorUrl.src,
  girlSyncing: girlSyncingUrl.src,
  genderlessIdle: genderlessIdleUrl.src,
  genderlessMove: genderlessMoveUrl.src,
  genderlessResearching: genderlessResearchingUrl.src,
  genderlessWriting: genderlessWritingUrl.src,
  genderlessExecuting: genderlessExecutingUrl.src,
  genderlessError: genderlessErrorUrl.src,
  genderlessSyncing: genderlessSyncingUrl.src,
  meadowBoyIdle: meadowBoyIdleUrl.src,
  meadowBoyMove: meadowBoyMoveUrl.src,
  meadowBoyResearching: meadowBoyResearchingUrl.src,
  meadowBoyWriting: meadowBoyWritingUrl.src,
  meadowBoyExecuting: meadowBoyExecutingUrl.src,
  meadowBoyError: meadowBoyErrorUrl.src,
  meadowBoySyncing: meadowBoySyncingUrl.src,
  meadowGirlIdle: meadowGirlIdleUrl.src,
  meadowGirlMove: meadowGirlMoveUrl.src,
  meadowGirlResearching: meadowGirlResearchingUrl.src,
  meadowGirlWriting: meadowGirlWritingUrl.src,
  meadowGirlExecuting: meadowGirlExecutingUrl.src,
  meadowGirlError: meadowGirlErrorUrl.src,
  meadowGirlSyncing: meadowGirlSyncingUrl.src,
  meadowGenderlessIdle: meadowGenderlessIdleUrl.src,
  meadowGenderlessMove: meadowGenderlessMoveUrl.src,
  meadowGenderlessResearching: meadowGenderlessResearchingUrl.src,
  meadowGenderlessWriting: meadowGenderlessWritingUrl.src,
  meadowGenderlessExecuting: meadowGenderlessExecutingUrl.src,
  meadowGenderlessError: meadowGenderlessErrorUrl.src,
  meadowGenderlessSyncing: meadowGenderlessSyncingUrl.src,
  berryBoyIdle: berryBoyIdleUrl.src,
  berryBoyMove: berryBoyMoveUrl.src,
  berryBoyResearching: berryBoyResearchingUrl.src,
  berryBoyWriting: berryBoyWritingUrl.src,
  berryBoyExecuting: berryBoyExecutingUrl.src,
  berryBoyError: berryBoyErrorUrl.src,
  berryBoySyncing: berryBoySyncingUrl.src,
  berryGirlIdle: berryGirlIdleUrl.src,
  berryGirlMove: berryGirlMoveUrl.src,
  berryGirlResearching: berryGirlResearchingUrl.src,
  berryGirlWriting: berryGirlWritingUrl.src,
  berryGirlExecuting: berryGirlExecutingUrl.src,
  berryGirlError: berryGirlErrorUrl.src,
  berryGirlSyncing: berryGirlSyncingUrl.src,
  berryGenderlessIdle: berryGenderlessIdleUrl.src,
  berryGenderlessMove: berryGenderlessMoveUrl.src,
  berryGenderlessResearching: berryGenderlessResearchingUrl.src,
  berryGenderlessWriting: berryGenderlessWritingUrl.src,
  berryGenderlessExecuting: berryGenderlessExecutingUrl.src,
  berryGenderlessError: berryGenderlessErrorUrl.src,
  berryGenderlessSyncing: berryGenderlessSyncingUrl.src,
  rabbitIdle: rabbitIdleUrl.src,
  rabbitMove: rabbitMoveUrl.src,
  rabbitResearching: rabbitResearchingUrl.src,
  rabbitWriting: rabbitWritingUrl.src,
  rabbitExecuting: rabbitExecutingUrl.src,
  rabbitError: rabbitErrorUrl.src,
  rabbitSyncing: rabbitSyncingUrl.src,
};

function createAgents(profiles: readonly AgentProfile[]): RuntimeAgent[] {
  return profiles.map((profile) => ({
    ...profileToAgentSpec(profile),
    x: PLAYER_JOIN_SPAWN.x,
    y: PLAYER_JOIN_SPAWN.y,
    direction: 'down',
    moving: false,
    taskState: 'idle',
    path: [],
    pathIndex: 0,
    routeLength: 0,
    visible: false,
    targetPoint: null,
    waitingForState: null,
    onArrival: null,
  }));
}

function updateAgentFromProfile(agent: RuntimeAgent, profile: AgentProfile) {
  const spec = profileToAgentSpec(profile);
  agent.character = spec.character;
  agent.appearancePreset = spec.appearancePreset;
  agent.name = spec.name;
  agent.studentNo = spec.studentNo;
  agent.role = spec.role;
  agent.color = spec.color;
  agent.footprint = spec.footprint;
  agent.movingImage = spec.movingImage;
  agent.stateImages = spec.stateImages;
}

function toAgentViews(agents: RuntimeAgent[]): AgentView[] {
  return agents.map((agent) => ({
    id: agent.id,
    name: agent.name,
    role: agent.role,
    color: agent.color,
    taskState: agent.taskState,
    direction: agent.direction,
    moving: agent.moving,
    routeLength: agent.routeLength,
    visible: agent.visible,
    targetPoint: agent.targetPoint,
    waitingForState: agent.waitingForState,
    x: agent.x,
    y: agent.y,
  }));
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`无法载入场景资源：${url}`));
    image.src = url;
  });
}

interface ClassroomSimulationProps {
  initialIsAdmin: boolean;
  initialOwnedAgentIds?: string[];
  initialSignedIn?: boolean;
  /** classroom：首页教室；admin：管理后台（调试面板常驻 + 可收起的教室预览） */
  mode?: 'classroom' | 'admin';
  stressRunId?: string;
  welcomeAgentId?: string;
}

export default function ClassroomSimulation({
  initialIsAdmin,
  initialOwnedAgentIds = [],
  initialSignedIn = false,
  mode = 'classroom',
  stressRunId,
  welcomeAgentId,
}: ClassroomSimulationProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // 2D 教室的文字（名牌、未读数）单独画在这层，按屏幕实际分辨率绘制，画面仍是像素风
  const textCanvasRef = useRef<HTMLCanvasElement>(null);
  const profilesRef = useRef(new Map<string, AgentProfile>());
  const agentsRef = useRef<RuntimeAgent[]>([]);
  const imagesRef = useRef<Partial<Record<ImageKey, HTMLImageElement>>>({});
  const debugRef = useRef(false);
  const doorRef = useRef<DoorState>({ phase: 'closed', phaseStartedAt: 0 });
  // 2D window scenery phase (same day / dusk / night theme as the 3D sunlight setting) & festive skin
  const skyPhase2DRef = useRef<ClassroomSkyPhase>('day');
  const skin2DRef = useRef<ClassroomSkinId>('default');
  useEffect(() => {
    const refreshScene = () => {
      const now = new Date();
      skyPhase2DRef.current = resolveClassroomLighting(loadSunlightConfig(), now).skyPhase;
      skin2DRef.current = resolveClassroomSkin(loadSkinPreference(), now);
      // Solid skin decorations (e.g. the Christmas tree) block 2D walking & pathfinding
      setDecorBlockedTiles(
        getClassroomSkin(skin2DRef.current).obstacles.flatMap((o) => o.tiles2D),
      );
    };
    refreshScene();
    const onStorage = (event: StorageEvent) => {
      if (event.key === SUNLIGHT_STORAGE_KEY) refreshScene();
    };
    window.addEventListener(SUNLIGHT_CHANGE_EVENT, refreshScene);
    window.addEventListener('storage', onStorage);
    const unsubscribeSkin = subscribeSkinPreference(refreshScene);
    const intervalId = window.setInterval(refreshScene, 60 * 1000);
    return () => {
      window.removeEventListener(SUNLIGHT_CHANGE_EVENT, refreshScene);
      window.removeEventListener('storage', onStorage);
      unsubscribeSkin();
      window.clearInterval(intervalId);
    };
  }, []);
  const eventTimersRef = useRef<number[]>([]);
  const speechTimersRef = useRef(new Map<string, number>());
  const stateExpiryTimersRef = useRef(new Map<string, number>());
  const latestStateEventIdsRef = useRef(new Map<string, string>());
  const requestedTestAgentIdsRef = useRef(new Set<string>());
  const waitQueuesRef = useRef(new Map<AgentTaskState, string[]>());
  const drainingQueuesRef = useRef(false);
  const applyAgentStateRef = useRef<
    (agentId: string, state: AgentTaskState) => boolean
  >(() => false);
  const drainWaitQueuesRef = useRef<() => void>(() => {});
  const mockAdapterRef = useRef<AgentEventAdapter | null>(null);
  const dispatchEventRef = useRef<(input: unknown) => boolean>(() => false);
  const snapshotEventsRef = useRef<unknown[]>([]);
  const lastSequenceRef = useRef(new Map<string, number>());
  const seenEventIdsRef = useRef(new Set<string>());
  const pendingStateRef = useRef(new Map<string, AgentStateEvent>());
  const externalPresenceAgentsRef = useRef(new Set<string>());
  const externalStateAgentsRef = useRef(new Set<string>());
  const taskStatesRef = useRef(new Map<string, Set<AgentTaskState>>());
  const welcomeHandledRef = useRef(false);
  if (!mockAdapterRef.current) {
    mockAdapterRef.current = createMockAgentEventAdapter();
  }
  const [agentViews, setAgentViews] = useState<AgentView[]>(() =>
    toAgentViews(agentsRef.current),
  );
  const [profilesReady, setProfilesReady] = useState(false);
  const agentBrandsRef = useRef<Record<string, AgentBrand>>({});
  const [agentBrands, setAgentBrands] = useState<Record<string, AgentBrand>>({});
  // 不是普通「上学」的宝宝（例如小助教）的徽章，名牌旁边显示，方便知道有问题找谁
  const agentRoleBadgesRef = useRef<Record<string, ClassroomBadge[]>>({});
  // 宝宝互动：现在可以被互动的宝宝（功能开着 + 主人开放了），从 /api/classroom/agent-brands 读
  const [interactiveAgentIds, setInteractiveAgentIds] = useState<ReadonlySet<string>>(() => new Set());
  // 环形菜单的第二层：选互动种类 → 有几只自己的宝宝时再选派谁去
  const [ringMenuMode, setRingMenuMode] = useState<
    { kind: 'main' } | { kind: 'interact' } | { kind: 'pick-actor'; interaction: InteractionKind }
  >({ kind: 'main' });
  const interactionTripsRef = useRef<Map<string, number>>(new Map());
  const [agentRoleBadges, setAgentRoleBadges] = useState<Record<string, ClassroomBadge[]>>({});
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [eventError, setEventError] = useState<string | null>(null);
  const [eventStatus, setEventStatus] = useState<EventStatusView | null>(null);
  const [eventStreamStatus, setEventStreamStatus] = useState<
    'connecting' | 'live' | 'retrying' | 'unsupported'
  >('connecting');
  const [registryStreamStatus, setRegistryStreamStatus] = useState<
    'connecting' | 'live' | 'retrying' | 'unsupported'
  >('connecting');
  const [debug, setDebug] = useState(false);
  const [autoMode, setAutoMode] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const selectedAgentIdRef = useRef('');
  const [sceneActionStatus, setSceneActionStatus] = useState<string | null>(null);
  const [classroomNotice, setClassroomNotice] = useState('教室正在自由活动。');
  const [agentSpeech, setAgentSpeech] = useState<
    Record<string, AgentSpeechView>
  >({});
  const [requestedTestAgentIds, setRequestedTestAgentIds] = useState<
    Set<string>
  >(() => new Set());
  const [presenceTransition, setPresenceTransition] = useState<
    'joining' | 'leaving' | null
  >(null);
  const [isAdmin, setIsAdmin] = useState(initialIsAdmin);
  const isAdminConsole = mode === 'admin';
  const [adminPanelOpen, setAdminPanelOpen] = useState(
    () => mode === 'admin' && initialIsAdmin,
  );
  const [adminPreviewOpen, setAdminPreviewOpen] = useState(true);
  const isMobileLayout = useMediaQuery(MOBILE_CLASSROOM_QUERY);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [drawerHudSlot, setDrawerHudSlot] = useState<HTMLDivElement | null>(null);
  const [mobileNoticeExpanded, setMobileNoticeExpanded] = useState(false);
  const [adminPromptOpen, setAdminPromptOpen] = useState(
    () => mode === 'admin' && !initialIsAdmin,
  );
  const [adminToken, setAdminToken] = useState('');
  const [adminAuthBusy, setAdminAuthBusy] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [purgeAgents, setPurgeAgents] = useState<PurgeableAgentView[]>([]);
  const [purgeSearch, setPurgeSearch] = useState('');
  const [purgeSelected, setPurgeSelected] = useState<Set<string>>(() => new Set());
  const [purgeEnrollments, setPurgeEnrollments] = useState<PurgeableEnrollmentView[]>([]);
  const [purgeEnrollmentSelected, setPurgeEnrollmentSelected] = useState<Set<string>>(() => new Set());
  const [purgeConfirmText, setPurgeConfirmText] = useState('');
  const [purgeBusy, setPurgeBusy] = useState(false);
  const [purgeEnabled, setPurgeEnabled] = useState<boolean | null>(null);
  const [purgeStatus, setPurgeStatus] = useState<string | null>(null);
  const [purgeError, setPurgeError] = useState<string | null>(null);
  const [ownedAgentIds, setOwnedAgentIds] = useState<string[]>(
    () => initialOwnedAgentIds,
  );
  const ownedAgentIdSet = useMemo(() => new Set(ownedAgentIds), [ownedAgentIds]);
  const ownedAgentIdsRef = useRef<Set<string>>(ownedAgentIdSet);
  useEffect(() => {
    ownedAgentIdsRef.current = ownedAgentIdSet;
  }, [ownedAgentIdSet]);
  const refreshOwnedAgentIds = useCallback(async () => {
    try {
      const response = await fetch('/api/me/owned-agents', { cache: 'no-store' });
      if (!response.ok) return;
      const body = (await response.json()) as { agentIds?: unknown };
      if (!Array.isArray(body.agentIds)) return;
      const next = body.agentIds
        .filter((id): id is string => typeof id === 'string')
        .sort();
      setOwnedAgentIds((current) => {
        const sorted = current.slice().sort();
        return sorted.length === next.length &&
          sorted.every((id, index) => id === next[index])
          ? current
          : next;
      });
    } catch {
      // 网络抖动时保留现有名单，下次触发再刷新。
    }
  }, []);
  // 页面打开后才入园（或刚归档）的宝宝：教室名单变化、标签页重新可见时刷新归属。
  const agentIdsKey = agentViews
    .map((agent) => agent.id)
    .sort()
    .join('|');
  useEffect(() => {
    if (!agentIdsKey) return;
    const timer = window.setTimeout(() => {
      void refreshOwnedAgentIds();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [agentIdsKey, refreshOwnedAgentIds]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshOwnedAgentIds();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refreshOwnedAgentIds]);

  const presenceTransportRef = useRef<AvatarPresenceTransport | null>(null);
  if (!presenceTransportRef.current) {
    presenceTransportRef.current = createLocalAvatarPresenceTransport();
  }
  useEffect(() => {
    const transport = presenceTransportRef.current;
    return () => {
      transport?.dispose();
    };
  }, []);

  const [viewMode, setViewMode] = useState<SceneViewMode>('2d');
  const viewModeRef = useRef<SceneViewMode>('2d');
  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  const [sunlightPanelOpen, setSunlightPanelOpen] = useState(false);
  const [infoPanelOpen, setInfoPanelOpen] = useState(false);
  // 点自己的宝宝弹出的环形菜单，以及宝宝的「最近动态」面板
  const [agentRingMenu, setAgentRingMenu] = useState<{ agentId: string; x: number; y: number } | null>(null);
  const [logPanelAgentId, setLogPanelAgentId] = useState<string | null>(null);
  const [profilePanelAgentId, setProfilePanelAgentId] = useState<string | null>(null);
  // 「界面设置」里的名牌大小：2D 画在文字层上按这个比例缩放；3D 用 CSS 变量（applyUiSettings 写入）
  const nameTag2DScaleRef = useRef(1);
  useEffect(() => {
    const sync = () => {
      const settings = loadUiSettings();
      nameTag2DScaleRef.current = settings.nameTag2DScale;
      applyUiSettings(settings);
    };
    sync();
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ nameTag2DScale?: number }>).detail;
      if (typeof detail?.nameTag2DScale === 'number') nameTag2DScaleRef.current = detail.nameTag2DScale;
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === UI_SETTINGS_STORAGE_KEY) sync();
    };
    window.addEventListener(UI_SETTINGS_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(UI_SETTINGS_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const closeAgentProfile = useCallback(() => setProfilePanelAgentId(null), []);
  const logPanelAgentIdRef = useRef<string | null>(null);
  const [logRefreshToken, setLogRefreshToken] = useState(0);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const unreadCountsRef = useRef<Record<string, number>>({});
  useEffect(() => {
    unreadCountsRef.current = unreadCounts;
  }, [unreadCounts]);
  const openAgentLog = useCallback((agentId: string) => {
    setAgentRingMenu(null);
    logPanelAgentIdRef.current = agentId;
    setLogPanelAgentId(agentId);
    markAgentLogSeen(agentId);
    setUnreadCounts((current) => (current[agentId] ? { ...current, [agentId]: 0 } : current));
  }, []);
  const closeAgentLog = useCallback(() => {
    const agentId = logPanelAgentIdRef.current;
    if (agentId) markAgentLogSeen(agentId);
    logPanelAgentIdRef.current = null;
    setLogPanelAgentId(null);
  }, []);
  const closeAgentRingMenu = useCallback(() => setAgentRingMenu(null), []);
  // 打开页面时，按上次看到的位置算出每只自己宝宝的未读数
  const unreadOwnedKey = [...ownedAgentIds].sort().join('|');
  useEffect(() => {
    if (!initialSignedIn || !unreadOwnedKey) return;
    let cancelled = false;
    const seen = readAgentLogSeen();
    void Promise.all(
      unreadOwnedKey.split('|').slice(0, 10).map(async (agentId) => {
        try {
          const response = await fetch(
            `/api/classroom/agents/${encodeURIComponent(agentId)}/recent-log?limit=100`,
            { cache: 'no-store' },
          );
          if (!response.ok) return [agentId, 0] as const;
          const payload = (await response.json()) as { items?: AgentRecentLogItem[] };
          const since = seen[agentId] ? Date.parse(seen[agentId]) : 0;
          const count = (payload.items ?? []).filter(
            (item) => isAgentRecentLogUnreadCandidate(item) && Date.parse(item.at) > since,
          ).length;
          return [agentId, count] as const;
        } catch {
          return [agentId, 0] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      setUnreadCounts((current) => {
        const next = { ...current };
        for (const [agentId, count] of entries) {
          if (logPanelAgentIdRef.current === agentId) continue;
          next[agentId] = Math.max(next[agentId] ?? 0, count);
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [initialSignedIn, unreadOwnedKey]);
  // 电脑版首页左上角的菜单：默认收起，避免一排按钮挡住教室画面。
  const [siteMenuOpen, setSiteMenuOpen] = useState(false);
  const siteMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!siteMenuOpen) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      if (siteMenuRef.current && !siteMenuRef.current.contains(event.target as Node)) {
        setSiteMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSiteMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [siteMenuOpen]);
  // 主人自己的显示偏好：关掉后不再显示自家宝宝的对话气泡和主人消息通知
  const showChatBubblesRef = useRef(true);
  useEffect(() => {
    showChatBubblesRef.current = loadShowChatBubbles();
    return subscribeShowChatBubbles((show) => {
      showChatBubblesRef.current = show;
      if (!show) setAgentSpeech({});
    });
  }, []);
  // 气泡隐私提示：首次进入教室时显示在通知栏下方，点 × 后在这个浏览器里不再显示
  const [privacyTipVisible, setPrivacyTipVisible] = useState(false);
  useEffect(() => {
    try {
      setPrivacyTipVisible(window.localStorage.getItem(PRIVACY_TIP_DISMISSED_KEY) !== '1');
    } catch {
      setPrivacyTipVisible(true);
    }
  }, []);
  const dismissPrivacyTip = useCallback(() => {
    setPrivacyTipVisible(false);
    try {
      window.localStorage.setItem(PRIVACY_TIP_DISMISSED_KEY, '1');
    } catch {
      // Ignore private-mode storage errors
    }
  }, []);
  const [controlTarget, setControlTarget] =
    useState<AvatarControlTarget>(CONTROL_TARGET_NONE);
  const controlTargetRef = useRef<AvatarControlTarget>(CONTROL_TARGET_NONE);
  const [touchPadOpen2D, setTouchPadOpen2D] = useState(false);
  const [roam2DVariant, setRoam2DVariant] = useState<CharacterId>('rabbit');
  const [roam2DAction, setRoam2DAction] = useState<AgentTaskState>('idle');
  const roam2DRef = useRef<Roamer2DState>({
    active: false,
    x: ROAM_2D_SPAWN.x,
    y: ROAM_2D_SPAWN.y,
    direction: 'down',
    moving: false,
    variant: 'rabbit',
    action: 'idle',
  });
  const roam2DKeysRef = useRef({
    w: false,
    a: false,
    s: false,
    d: false,
  });
  const roam2DTouchRef = useRef({ moveX: 0, moveY: 0 });
  const handleJoystickMove2D = useCallback((x: number, y: number) => {
    roam2DTouchRef.current = { moveX: x, moveY: y };
  }, []);
  const last2DPosePublishRef = useRef(0);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const paramView = params.get('view');
      if (paramView === '3d' || paramView === '2d') {
        setViewMode(paramView);
        return;
      }
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === '3d' || saved === '2d') {
        setViewMode(saved);
      }
    } catch {
      // Ignore storage restrictions in private browsing modes.
    }
  }, []);

  const releaseControlInternal = useCallback(
    (options?: { notice?: string }) => {
      const prev = controlTargetRef.current;
      roam2DKeysRef.current = { w: false, a: false, s: false, d: false };
      roam2DTouchRef.current = { moveX: 0, moveY: 0 };
      setTouchPadOpen2D(false);

      if (prev.kind === 'none') return;

      controlTargetRef.current = CONTROL_TARGET_NONE;
      setControlTarget(CONTROL_TARGET_NONE);

      if (prev.kind === 'visitor') {
        roam2DRef.current.active = false;
        roam2DRef.current.moving = false;
        return;
      }

      presenceTransportRef.current?.clearLocalPose(prev.agentId);
      const prevAgent = agentsRef.current.find(
        (candidate) => candidate.id === prev.agentId,
      );
      if (prevAgent) {
        if (viewModeRef.current === '2d') {
          const walkable = snapPointToWalkable2D(prevAgent.x, prevAgent.y);
          prevAgent.x = walkable.x;
          prevAgent.y = walkable.y;
        }
        prevAgent.moving = false;
        prevAgent.path = [];
        prevAgent.pathIndex = 0;
        prevAgent.routeLength = 0;
        prevAgent.onArrival = null;
        prevAgent.targetPoint = { x: prevAgent.x, y: prevAgent.y };
        setAgentViews(toAgentViews(agentsRef.current));
        if (options?.notice) {
          setClassroomNotice(options.notice);
        }
      }
    },
    [],
  );

  const handleReleaseControl = useCallback(
    (reason?: string) => {
      releaseControlInternal({ notice: reason });
    },
    [releaseControlInternal],
  );

  const handleStartOwnedControl = useCallback(
    (agentId: string) => {
      const targetAgent = agentsRef.current.find(
        (candidate) => candidate.id === agentId,
      );
      if (
        !targetAgent ||
        !canTakeOverAgent(agentId, targetAgent.visible, ownedAgentIdsRef.current)
      ) {
        return;
      }

      const prev = controlTargetRef.current;
      if (prev.kind === 'owned-agent' && prev.agentId === agentId) {
        selectedAgentIdRef.current = agentId;
        setSelectedAgentId(agentId);
        return;
      }

      if (prev.kind === 'owned-agent') {
        releaseControlInternal();
      } else if (prev.kind === 'visitor') {
        roam2DRef.current.active = false;
        roam2DRef.current.moving = false;
      }

      if (viewModeRef.current === '2d') {
        const walkable = snapPointToWalkable2D(targetAgent.x, targetAgent.y);
        targetAgent.x = walkable.x;
        targetAgent.y = walkable.y;
      }
      targetAgent.path = [];
      targetAgent.pathIndex = 0;
      targetAgent.routeLength = 0;
      targetAgent.moving = false;
      targetAgent.onArrival = null;

      selectedAgentIdRef.current = agentId;
      setSelectedAgentId(agentId);
      const nextTarget: AvatarControlTarget = { kind: 'owned-agent', agentId };
      controlTargetRef.current = nextTarget;
      setControlTarget(nextTarget);
      setClassroomNotice(`正在本地操控「${targetAgent.name}」（按 Esc 松手停下）。`);
    },
    [releaseControlInternal],
  );

  const handleToggleVisitorRoam = useCallback(() => {
    if (controlTargetRef.current.kind === 'visitor') {
      releaseControlInternal();
      return;
    }
    if (controlTargetRef.current.kind === 'owned-agent') {
      releaseControlInternal();
    }
    roam2DKeysRef.current = { w: false, a: false, s: false, d: false };
    roam2DTouchRef.current = { moveX: 0, moveY: 0 };
    roam2DRef.current.active = viewModeRef.current === '2d';
    roam2DRef.current.moving = false;
    roam2DRef.current.x = ROAM_2D_SPAWN.x;
    roam2DRef.current.y = ROAM_2D_SPAWN.y;
    roam2DRef.current.direction = 'down';
    const nextTarget: AvatarControlTarget = { kind: 'visitor' };
    controlTargetRef.current = nextTarget;
    setControlTarget(nextTarget);
    setTouchPadOpen2D(true);
  }, [releaseControlInternal]);

  const handleCycleOwnedAgent = useCallback(() => {
    const ownedVisibleIds = agentsRef.current
      .filter((a) => a.visible && ownedAgentIdsRef.current.has(a.id))
      .map((a) => a.id);
    const nextId = cycleOwnedAgentId(ownedVisibleIds, selectedAgentIdRef.current);
    if (!nextId) return;

    if (controlTargetRef.current.kind === 'owned-agent') {
      handleStartOwnedControl(nextId);
      return;
    }
    if (controlTargetRef.current.kind === 'visitor') {
      releaseControlInternal();
    }
    selectedAgentIdRef.current = nextId;
    setSelectedAgentId(nextId);
    const nextAgent = agentsRef.current.find((a) => a.id === nextId);
    if (nextAgent) {
      setClassroomNotice(`已选中「${nextAgent.name}」，直接按 W/A/S/D 即可操控。`);
    }
  }, [handleStartOwnedControl, releaseControlInternal]);

  const handleSyncControlledAgent2DPosition = useCallback(
    (
      agentId: string,
      pixelX: number,
      pixelY: number,
      direction: Direction,
      moving: boolean,
    ) => {
      const agent = agentsRef.current.find((candidate) => candidate.id === agentId);
      if (!agent) return;
      agent.x = Math.max(18, Math.min(WORLD_SIZE.width - 18, pixelX));
      agent.y = Math.max(72, Math.min(WORLD_SIZE.height - 6, pixelY));
      agent.direction = direction;
      agent.moving = moving;
      agent.path = [];
      agent.pathIndex = 0;
      agent.onArrival = null;
    },
    [],
  );

  const handleViewModeChange = useCallback(
    (nextMode: SceneViewMode) => {
      setViewMode(nextMode);
      viewModeRef.current = nextMode;
      roam2DKeysRef.current = { w: false, a: false, s: false, d: false };
      roam2DTouchRef.current = { moveX: 0, moveY: 0 };
      // 界面设置在 2D / 3D 都能用，切换视图时不再自动关闭
      if (controlTargetRef.current.kind === 'visitor') {
        roam2DRef.current.active = nextMode === '2d';
        roam2DRef.current.moving = false;
        if (nextMode !== '2d') {
          releaseControlInternal();
        }
      } else {
        roam2DRef.current.active = false;
        roam2DRef.current.moving = false;
        const activeOwnedId = getControlledOwnedAgentId(controlTargetRef.current);
        if (nextMode === '2d' && activeOwnedId) {
          const agent = agentsRef.current.find(
            (candidate) => candidate.id === activeOwnedId,
          );
          if (agent) {
            const walkable = snapPointToWalkable2D(agent.x, agent.y);
            agent.x = walkable.x;
            agent.y = walkable.y;
          }
        }
      }
      try {
        window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextMode);
      } catch {
        // Ignore storage quota / privacy errors.
      }
    },
    [releaseControlInternal],
  );

  const handleCycleRoam2DVariant = useCallback(() => {
    setRoam2DVariant((current) => {
      const idx = ROAM_2D_VARIANTS.indexOf(current);
      const next = ROAM_2D_VARIANTS[(idx + 1) % ROAM_2D_VARIANTS.length];
      roam2DRef.current.variant = next;
      return next;
    });
  }, []);

  const handleCycleRoam2DAction = useCallback(() => {
    setRoam2DAction((current) => {
      const idx = AGENT_TASK_STATES.indexOf(current);
      const next = AGENT_TASK_STATES[(idx + 1) % AGENT_TASK_STATES.length];
      roam2DRef.current.action = next;
      return next;
    });
  }, []);

  useEffect(() => {
    roam2DRef.current.variant = roam2DVariant;
  }, [roam2DVariant]);

  useEffect(() => {
    roam2DRef.current.action = roam2DAction;
  }, [roam2DAction]);

  // 2D keyboard listener: always ready for WASD on selected owned baby; Arrows/Esc only intercepted while piloting
  useEffect(() => {
    if (viewMode !== '2d') return;

    const getSelectedOwnedAgentId = (): string | null => {
      const selId = selectedAgentIdRef.current;
      if (!selId || !ownedAgentIdsRef.current.has(selId)) return null;
      const found = agentsRef.current.find(
        (candidate) => candidate.id === selId && candidate.visible,
      );
      return found ? found.id : null;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const action = resolveKeyboardControlAction({
        code: event.code,
        controlTarget: controlTargetRef.current,
        selectedOwnedAgentId: getSelectedOwnedAgentId(),
        allowJump: false,
        allowRecenter: false,
        isEditableTarget: isEditableEventTarget(event.target),
      });
      if (action.type === 'ignore') return;
      if (action.type === 'release') {
        event.preventDefault();
        releaseControlInternal();
        return;
      }
      if (action.type === 'move' && action.key !== 'space') {
        event.preventDefault();
        if (action.autoTakeOverAgentId) {
          handleStartOwnedControl(action.autoTakeOverAgentId);
        }
        roam2DKeysRef.current[action.key] = true;
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      switch (event.code) {
        case 'KeyW':
        case 'ArrowUp':
          roam2DKeysRef.current.w = false;
          break;
        case 'KeyS':
        case 'ArrowDown':
          roam2DKeysRef.current.s = false;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          roam2DKeysRef.current.a = false;
          break;
        case 'KeyD':
        case 'ArrowRight':
          roam2DKeysRef.current.d = false;
          break;
        default:
          break;
      }
    };

    const onBlur = () => {
      roam2DKeysRef.current = { w: false, a: false, s: false, d: false };
      roam2DTouchRef.current = { moveX: 0, moveY: 0 };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleStartOwnedControl, releaseControlInternal, viewMode]);

  const handleFallbackTo2D = useCallback((reason: string) => {
    setViewMode('2d');
    setClassroomNotice(reason);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, '2d');
    } catch {
      // Ignore storage errors.
    }
  }, []);

  useEffect(() => {
    debugRef.current = debug;
  }, [debug]);

  useEffect(() => {
    selectedAgentIdRef.current = selectedAgentId;
  }, [selectedAgentId]);

  const showAgentSpeech = useCallback(
    (agentId: string, speech: AgentSpeechView) => {
      const currentTimer = speechTimersRef.current.get(agentId);
      if (currentTimer !== undefined) window.clearTimeout(currentTimer);
      setAgentSpeech((current) => ({ ...current, [agentId]: speech }));
      const timer = window.setTimeout(() => {
        setAgentSpeech((current) => {
          if (current[agentId]?.eventId !== speech.eventId) return current;
          const next = { ...current };
          delete next[agentId];
          return next;
        });
        speechTimersRef.current.delete(agentId);
      }, SPEECH_BUBBLE_DURATION_MS);
      speechTimersRef.current.set(agentId, timer);
    },
    [],
  );

  useEffect(
    () => () => {
      speechTimersRef.current.forEach((timer) => window.clearTimeout(timer));
      speechTimersRef.current.clear();
      stateExpiryTimersRef.current.forEach((timer) => window.clearTimeout(timer));
      stateExpiryTimersRef.current.clear();
      latestStateEventIdsRef.current.clear();
    },
    [],
  );

  const reconcileProfiles = useCallback((profiles: readonly AgentProfile[]) => {
    const existingById = new Map(
      agentsRef.current.map((agent) => [agent.id, agent] as const),
    );
    const registeredIds = new Set(profiles.map((profile) => profile.agentId));
    for (const agentId of Array.from(existingById.keys())) {
      if (!registeredIds.has(agentId)) {
        removeAgentFromActivityWaitQueues(waitQueuesRef.current, agentId);
        const timer = stateExpiryTimersRef.current.get(agentId);
        if (timer !== undefined) window.clearTimeout(timer);
        stateExpiryTimersRef.current.delete(agentId);
        latestStateEventIdsRef.current.delete(agentId);
        taskStatesRef.current.delete(agentId);
      }
    }
    profilesRef.current = new Map(
      profiles.map((profile) => [profile.agentId, profile] as const),
    );
    agentsRef.current = profiles.map((profile) => {
      const existing = existingById.get(profile.agentId);
      if (existing) {
        updateAgentFromProfile(existing, profile);
        return existing;
      }
      return createAgents([profile])[0];
    });
    setSelectedAgentId((current) => {
      const next = pickDefaultSelectedAgentId(
        profiles.map((profile) => profile.agentId),
        ownedAgentIdsRef.current,
        current,
        welcomeAgentId,
      );
      selectedAgentIdRef.current = next;
      return next;
    });
    setAgentViews(toAgentViews(agentsRef.current));
    queueMicrotask(() => drainWaitQueuesRef.current());
  }, [welcomeAgentId]);

  useEffect(() => {
    let cancelled = false;

    const loadProfiles = async () => {
      const response = await fetch('/api/agents', { cache: 'no-store' });
      if (!response.ok) throw new Error('无法读取 Agent Registry');
      const payload = (await response.json()) as { profiles?: unknown };
      if (!Array.isArray(payload.profiles)) {
        throw new Error('Agent Registry 返回格式无效');
      }
      const profiles: AgentProfile[] = [];
      for (const candidate of payload.profiles) {
        const parsed = parseAgentProfile(candidate);
        if (!parsed.ok) throw new Error(parsed.error);
        profiles.push(parsed.profile);
      }
      if (cancelled) return;
      reconcileProfiles(profiles);
      setProfilesReady(true);
    };

    void loadProfiles().catch((error: unknown) => {
      if (cancelled) return;
      setLoadError(
        notifyError(error, '教室名单载入失败'),
      );
    });

    if (typeof EventSource === 'undefined') {
      setRegistryStreamStatus('unsupported');
      return () => {
        cancelled = true;
      };
    }

    const stream = new EventSource('/api/agents/stream');
    // 第一次连上时名单刚拉过（上面的 loadProfiles），推送连接还会再发一遍完整名单，不用再拉；
    // 断线重连时才整份重拉一次，防止漏掉重连期间被移除的宝宝（轮询性能优化方案第三步）
    let registryOpenedBefore = false;
    stream.onopen = () => {
      setRegistryStreamStatus('live');
      if (!registryOpenedBefore) {
        registryOpenedBefore = true;
        return;
      }
      void loadProfiles().catch(() => setRegistryStreamStatus('retrying'));
    };
    stream.onmessage = (message) => {
      try {
        const change = JSON.parse(message.data) as {
          type?: unknown;
          agentId?: unknown;
          profile?: unknown;
        };
        const nextProfiles = new Map(profilesRef.current);
        if (change.type === 'agent.profile.upserted') {
          const parsed = parseAgentProfile(change.profile);
          if (!parsed.ok) throw new Error(parsed.error);
          const current = nextProfiles.get(parsed.profile.agentId);
          if (!current || parsed.profile.revision >= current.revision) {
            nextProfiles.set(parsed.profile.agentId, parsed.profile);
          }
        } else if (
          change.type === 'agent.profile.removed' &&
          typeof change.agentId === 'string'
        ) {
          nextProfiles.delete(change.agentId);
        } else {
          return;
        }
        reconcileProfiles(
          Array.from(nextProfiles.values()).sort((first, second) =>
            first.agentId.localeCompare(second.agentId),
          ),
        );
      } catch {
        setRegistryStreamStatus('retrying');
      }
    };
    stream.onerror = () => setRegistryStreamStatus('retrying');
    return () => {
      cancelled = true;
      stream.close();
    };
  }, [reconcileProfiles]);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      (Object.entries(IMAGE_URLS) as [ImageKey, string][]).map(
        async ([key, url]) => [key, await loadImage(url)] as const,
      ),
    )
      .then((entries) => {
        if (cancelled) return;
        imagesRef.current = Object.fromEntries(entries) as Record<
          ImageKey,
          HTMLImageElement
        >;
        setReady(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(notifyError(error, '场景资源载入失败'));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const clearEventTimers = useCallback(() => {
    for (const timer of eventTimersRef.current) window.clearTimeout(timer);
    eventTimersRef.current = [];
  }, []);

  const scheduleEventTimer = useCallback((delay: number, action: () => void) => {
    eventTimersRef.current.push(window.setTimeout(action, delay));
  }, []);

  const applyAgentState = useCallback((agentId: string, state: AgentTaskState) => {
    const agent = agentsRef.current.find((candidate) => candidate.id === agentId);
    if (!agent || !agent.visible) return false;

    const safeOrigin = snapPointToWalkable2D(agent.x, agent.y);
    agent.x = safeOrigin.x;
    agent.y = safeOrigin.y;
    const start = pointToTile(safeOrigin);
    const occupiedTargets = agentsRef.current
      .filter(
        (candidate) =>
          candidate.id !== agent.id &&
          candidate.visible &&
          candidate.targetPoint !== null,
      )
      .map((candidate) => candidate.targetPoint)
      .filter((point): point is Point => point !== null);
    let target: ReturnType<typeof selectActivityTarget>;
    try {
      target = selectActivityTarget(state, occupiedTargets);
    } catch (error) {
      if (error instanceof ActivityRegionFullError) {
        enqueueActivityWaiter(waitQueuesRef.current, state, agent.id);
        agent.waitingForState = state;
        setRouteError(null);
        setAgentViews(toAgentViews(agentsRef.current));
        return true;
      }
      setRouteError(error instanceof Error ? error.message : '活动区域没有可用坐标');
      return false;
    }
    const goal = target.tile;
    const route = findPath(start, goal);
    if (route.length === 0) {
      setRouteError(`${agent.name} 无法到达${STATE_CONFIG[state].location}`);
      return false;
    }

    const finalTarget = target.point;

    const waypoints = route.slice(1).map(tileToAnchor);
    if (waypoints.length > 0) {
      waypoints[waypoints.length - 1] = finalTarget;
    }

    removeAgentFromActivityWaitQueues(waitQueuesRef.current, agent.id);
    agent.waitingForState = null;
    agent.taskState = state;
    agent.targetPoint = finalTarget;
    agent.path = waypoints;
    agent.pathIndex = 0;
    agent.routeLength = Math.max(0, route.length - 1);
    agent.moving = waypoints.length > 0;
    agent.onArrival = null;
    if (!agent.moving) {
      agent.x = finalTarget.x;
      agent.y = finalTarget.y;
    }
    setRouteError(null);
    setAgentViews(toAgentViews(agentsRef.current));
    queueMicrotask(() => drainWaitQueuesRef.current());
    return true;
  }, []);

  applyAgentStateRef.current = applyAgentState;

  const placeAgentImmediately = useCallback(
    (agentId: string, state: AgentTaskState) => {
      const agent = agentsRef.current.find((candidate) => candidate.id === agentId);
      if (!agent) return false;
      const occupiedTargets = agentsRef.current
        .filter(
          (candidate) =>
            candidate.id !== agent.id &&
            candidate.visible &&
            candidate.targetPoint !== null,
        )
        .map((candidate) => candidate.targetPoint)
        .filter((point): point is Point => point !== null);
      try {
        const target = selectActivityTarget(state, occupiedTargets);
        removeAgentFromActivityWaitQueues(waitQueuesRef.current, agent.id);
        agent.x = target.point.x;
        agent.y = target.point.y;
        agent.moving = false;
        agent.visible = true;
        agent.taskState = state;
        agent.path = [];
        agent.pathIndex = 0;
        agent.routeLength = 0;
        agent.targetPoint = target.point;
        agent.waitingForState = null;
        agent.onArrival = null;
        return true;
      } catch (error) {
        if (!(error instanceof ActivityRegionFullError)) {
          setRouteError(
            error instanceof Error ? error.message : '活动区域没有可用坐标',
          );
          return false;
        }
        enqueueActivityWaiter(waitQueuesRef.current, state, agent.id);
        let fallback: ReturnType<typeof selectActivityTarget>;
        try {
          fallback = selectActivityTarget('idle', occupiedTargets);
        } catch {
          agent.visible = false;
          agent.waitingForState = state;
          return true;
        }
        agent.x = fallback.point.x;
        agent.y = fallback.point.y;
        agent.visible = true;
        agent.taskState = 'idle';
        agent.moving = false;
        agent.path = [];
        agent.pathIndex = 0;
        agent.routeLength = 0;
        agent.targetPoint = fallback.point;
        agent.waitingForState = state;
        agent.onArrival = null;
        return true;
      }
    },
    [],
  );

  const drainWaitQueues = useCallback(() => {
    if (drainingQueuesRef.current) return;
    drainingQueuesRef.current = true;
    try {
      for (const state of AGENT_TASK_STATES) {
        while (true) {
          const queue = waitQueuesRef.current.get(state);
          const agentId = queue?.[0];
          if (!agentId) break;
          const agent = agentsRef.current.find(
            (candidate) => candidate.id === agentId,
          );
          if (!agent || !agent.visible || agent.waitingForState !== state) {
            shiftActivityWaiter(waitQueuesRef.current, state);
            continue;
          }
          const applied = applyAgentStateRef.current(agentId, state);
          if (!applied || agent.waitingForState === state) break;
        }
      }
    } finally {
      drainingQueuesRef.current = false;
    }
  }, []);

  drainWaitQueuesRef.current = drainWaitQueues;

  const applyPresenceEvent = useCallback(
    (event: AgentPresenceEvent, immediate = false) => {
      const agent = agentsRef.current.find(
        (candidate) => candidate.id === event.agentId,
      );
      if (!agent) {
        setRouteError(`未知 Agent：${event.agentId}`);
        return false;
      }

      if (event.action === 'enter') {
        if (agent.visible) {
          setRouteError(null);
          return true;
        }
        if (immediate) {
          const pendingState = pendingStateRef.current.get(agent.id);
          pendingStateRef.current.delete(agent.id);
          const placed = placeAgentImmediately(
            agent.id,
            pendingState?.state ?? 'idle',
          );
          setRouteError(placed ? null : `无法放置 ${agent.name}`);
          setAgentViews(toAgentViews(agentsRef.current));
          return placed;
        }
        doorRef.current = { phase: 'opening', phaseStartedAt: performance.now() };
        scheduleEventTimer(DOOR_TRANSITION_MS, () => {
          doorRef.current = { phase: 'open', phaseStartedAt: performance.now() };
          const route = findPath(
            PLAYER_JOIN_SPAWN_TILE,
            PLAYER_ENTRY_LANDING_TILE,
          );
          if (route.length === 0) {
            setRouteError(`${agent.name} 无法从入口到达教室落脚点`);
            return;
          }
          const waypoints = route.slice(1).map(tileToAnchor);
          waypoints[waypoints.length - 1] = PLAYER_ENTRY_LANDING;
          agent.x = PLAYER_JOIN_SPAWN.x;
          agent.y = PLAYER_JOIN_SPAWN.y;
          agent.targetPoint = null;
          agent.waitingForState = null;
          agent.direction = 'down';
          agent.path = waypoints;
          agent.pathIndex = 0;
          agent.routeLength = route.length - 1;
          agent.moving = true;
          agent.visible = true;
          agent.onArrival = null;
          setRouteError(null);
          setAgentViews(toAgentViews(agentsRef.current));
          const pendingState = pendingStateRef.current.get(agent.id);
          if (pendingState) {
            pendingStateRef.current.delete(agent.id);
            applyAgentState(agent.id, pendingState.state);
          }
        });
        scheduleEventTimer(DOOR_TRANSITION_MS + DOOR_OPEN_HOLD_MS, () => {
          doorRef.current = { phase: 'closing', phaseStartedAt: performance.now() };
        });
        scheduleEventTimer(DOOR_TRANSITION_MS * 2 + DOOR_OPEN_HOLD_MS, () => {
          doorRef.current = { phase: 'closed', phaseStartedAt: performance.now() };
        });
        return true;
      }

      if (!agent.visible) {
        pendingStateRef.current.delete(agent.id);
        removeAgentFromActivityWaitQueues(waitQueuesRef.current, agent.id);
        agent.waitingForState = null;
        setRouteError(null);
        return true;
      }
      pendingStateRef.current.delete(agent.id);

      const routeToLanding = findPath(
        pointToTile({ x: agent.x, y: agent.y }),
        PLAYER_ENTRY_LANDING_TILE,
      );
      if (routeToLanding.length === 0) {
        setRouteError(`${agent.name} 无法到达教室出口`);
        return false;
      }
      removeAgentFromActivityWaitQueues(waitQueuesRef.current, agent.id);
      agent.waitingForState = null;
      agent.targetPoint = null;
      queueMicrotask(() => drainWaitQueuesRef.current());
      const landingWaypoints = routeToLanding.slice(1).map(tileToAnchor);
      if (landingWaypoints.length > 0) {
        landingWaypoints[landingWaypoints.length - 1] = PLAYER_ENTRY_LANDING;
      }
      agent.path = landingWaypoints;
      agent.pathIndex = 0;
      agent.routeLength = routeToLanding.length - 1;
      agent.moving = landingWaypoints.length > 0;
      agent.onArrival = () => {
        doorRef.current = { phase: 'opening', phaseStartedAt: performance.now() };
        scheduleEventTimer(DOOR_TRANSITION_MS, () => {
          doorRef.current = { phase: 'open', phaseStartedAt: performance.now() };
          const routeToSpawn = findPath(
            PLAYER_ENTRY_LANDING_TILE,
            PLAYER_JOIN_SPAWN_TILE,
          );
          if (routeToSpawn.length === 0) {
            setRouteError(`${agent.name} 无法通过教室出口`);
            return;
          }
          const spawnWaypoints = routeToSpawn.slice(1).map(tileToAnchor);
          spawnWaypoints[spawnWaypoints.length - 1] = PLAYER_JOIN_SPAWN;
          agent.path = spawnWaypoints;
          agent.pathIndex = 0;
          agent.routeLength = routeToSpawn.length - 1;
          agent.moving = true;
          agent.onArrival = () => {
            agent.visible = false;
            agent.moving = false;
            agent.targetPoint = null;
            agent.waitingForState = null;
            agent.path = [];
            agent.pathIndex = 0;
            agent.onArrival = null;
            doorRef.current = {
              phase: 'closing',
              phaseStartedAt: performance.now(),
            };
            scheduleEventTimer(DOOR_TRANSITION_MS, () => {
              doorRef.current = {
                phase: 'closed',
                phaseStartedAt: performance.now(),
              };
            });
            setAgentViews(toAgentViews(agentsRef.current));
          };
          setAgentViews(toAgentViews(agentsRef.current));
        });
      };
      if (!agent.moving) agent.onArrival();
      setRouteError(null);
      setAgentViews(toAgentViews(agentsRef.current));
      return true;
    },
    [applyAgentState, placeAgentImmediately, scheduleEventTimer],
  );

  /**
   * 宝宝互动（服务器推来的 role=actor 事件）：发起的宝宝先走到对方旁边，两只面对面，
   * 发起方先冒气泡、跳一跳，过一会儿对方回应。只有双方能看到的互动，服务器本来就只推给双方主人。
   */
  const playInteraction = useCallback(
    (event: AgentInteractionEvent) => {
      const actor = agentsRef.current.find((candidate) => candidate.id === event.actorAgentId);
      const target = agentsRef.current.find((candidate) => candidate.id === event.targetAgentId);
      const scopeLabel = event.visibility === 'participants' ? '🤝 只有双方主人能看到' : '🤝 互动';
      setClassroomNotice(
        event.visibility === 'participants' ? `🤝 ${event.notice}（只有双方主人能看到）` : `🤝 ${event.notice}`,
      );
      const react = () => {
        const previous = interactionTripsRef.current.get(event.actorAgentId);
        if (previous !== undefined) window.clearTimeout(previous);
        interactionTripsRef.current.delete(event.actorAgentId);
        const now = performance.now();
        if (actor?.visible) {
          if (target?.visible) actor.direction = faceToward(actor, target);
          actor.emoteUntil = now + INTERACTION_EMOTE_MS;
          showAgentSpeech(actor.id, {
            eventId: `${event.eventId}:actor`,
            content: event.actorLine,
            visibility: 'public',
            scopeLabel,
          });
        }
        window.setTimeout(() => {
          const currentTarget = agentsRef.current.find((candidate) => candidate.id === event.targetAgentId);
          if (!currentTarget?.visible) return;
          if (actor?.visible && !currentTarget.moving) currentTarget.direction = faceToward(currentTarget, actor);
          currentTarget.emoteUntil = performance.now() + INTERACTION_EMOTE_MS;
          showAgentSpeech(currentTarget.id, {
            eventId: `${event.eventId}:target`,
            content: event.targetLine,
            visibility: 'public',
            scopeLabel,
          });
          setAgentViews(toAgentViews(agentsRef.current));
        }, actor?.visible ? INTERACTION_TARGET_DELAY_MS : 0);
        setAgentViews(toAgentViews(agentsRef.current));
      };

      if (!actor?.visible || !target?.visible) {
        react();
        return;
      }
      // 主人正在操控这只宝宝时，交还给 AI，让它走过去
      if (getControlledOwnedAgentId(controlTargetRef.current) === actor.id) {
        releaseControlInternal({});
      }
      const origin = snapPointToWalkable2D(actor.x, actor.y);
      const startTile = pointToTile(origin);
      const targetTile = pointToTile(snapPointToWalkable2D(target.x, target.y));
      const candidates = NEIGHBOR_OFFSETS.map(([dx, dy]) => [targetTile[0] + dx, targetTile[1] + dy] as [number, number])
        .map((tile) => ({ tile, distance: Math.hypot(tile[0] - startTile[0], tile[1] - startTile[1]) }))
        .sort((a, b) => a.distance - b.distance);
      let route: ReturnType<typeof findPath> = [];
      let goal: [number, number] | null = null;
      for (const candidate of candidates) {
        if (candidate.tile[0] === startTile[0] && candidate.tile[1] === startTile[1]) {
          goal = candidate.tile;
          route = [];
          break;
        }
        const found = findPath(startTile, candidate.tile);
        if (found.length > 0) {
          route = found;
          goal = candidate.tile;
          break;
        }
      }
      if (!goal) {
        react();
        return;
      }
      const waypoints = route.slice(1).map(tileToAnchor);
      actor.x = origin.x;
      actor.y = origin.y;
      removeAgentFromActivityWaitQueues(waitQueuesRef.current, actor.id);
      actor.waitingForState = null;
      actor.targetPoint = tileToAnchor(goal);
      actor.path = waypoints;
      actor.pathIndex = 0;
      actor.routeLength = Math.max(0, route.length - 1);
      actor.moving = waypoints.length > 0;
      let done = false;
      const arrive = () => {
        if (done) return;
        done = true;
        if (actor.onArrival === arrive) actor.onArrival = null;
        react();
      };
      actor.onArrival = arrive;
      const previous = interactionTripsRef.current.get(actor.id);
      if (previous !== undefined) window.clearTimeout(previous);
      interactionTripsRef.current.set(actor.id, window.setTimeout(arrive, INTERACTION_WALK_TIMEOUT_MS));
      setAgentViews(toAgentViews(agentsRef.current));
      if (!actor.moving) arrive();
    },
    [releaseControlInternal, showAgentSpeech],
  );

  useEffect(
    () => () => {
      interactionTripsRef.current.forEach((timer) => window.clearTimeout(timer));
      interactionTripsRef.current.clear();
    },
    [],
  );

  const dispatchAgentEvent = useCallback(
    (input: unknown, immediate = false) => {
      const parsed = parseAgentRuntimeEvent(input);
      if (!parsed.ok) {
        setEventError(`Agent Event API v1 拒绝事件：${parsed.error}`);
        return false;
      }

      const event = parsed.event;
      if (seenEventIdsRef.current.has(event.eventId)) {
        setEventError(null);
        return false;
      }
      const sequenceKey = `${event.source}:${event.agentId}`;
      const lastSequence = lastSequenceRef.current.get(sequenceKey) ?? 0;
      if (event.sequence <= lastSequence) {
        setEventError(null);
        return false;
      }
      seenEventIdsRef.current.add(event.eventId);
      lastSequenceRef.current.set(sequenceKey, event.sequence);
      if (
        event.type === 'agent.presence' &&
        event.action === 'enter' &&
        isAdminOnlyTestAgent(event.agentId) &&
        !requestedTestAgentIdsRef.current.has(event.agentId)
      ) {
        setEventError(null);
        return true;
      }
      if (event.source !== 'mock' && event.type === 'agent.state') {
        externalStateAgentsRef.current.add(event.agentId);
      }
      if (event.source !== 'mock' && event.type === 'agent.presence') {
        if (event.action === 'enter') {
          externalPresenceAgentsRef.current.add(event.agentId);
        } else {
          externalPresenceAgentsRef.current.delete(event.agentId);
          externalStateAgentsRef.current.delete(event.agentId);
          taskStatesRef.current.delete(event.agentId);
          const timer = stateExpiryTimersRef.current.get(event.agentId);
          if (timer !== undefined) window.clearTimeout(timer);
          stateExpiryTimersRef.current.delete(event.agentId);
          latestStateEventIdsRef.current.delete(event.agentId);
        }
      }

      if (shouldAutoReleaseOnEvent(controlTargetRef.current, event, immediate)) {
        releaseControlInternal();
      }

      let applied: boolean;
      if (event.type === 'agent.state') {
        const currentTimer = stateExpiryTimersRef.current.get(event.agentId);
        if (currentTimer !== undefined) window.clearTimeout(currentTimer);
        stateExpiryTimersRef.current.delete(event.agentId);
        latestStateEventIdsRef.current.set(event.agentId, event.eventId);

        const liveness = resolveAgentStateLiveness(event);
        if (liveness.expiresInMs !== null && liveness.expiresInMs > 0) {
          const timer = window.setTimeout(() => {
            if (
              latestStateEventIdsRef.current.get(event.agentId) !== event.eventId
            ) {
              return;
            }
            stateExpiryTimersRef.current.delete(event.agentId);
            const agent = agentsRef.current.find(
              (candidate) => candidate.id === event.agentId,
            );
            if (agent?.visible) {
              applyAgentStateRef.current(event.agentId, 'idle');
            } else {
              pendingStateRef.current.set(event.agentId, {
                ...event,
                state: 'idle',
                taskSummary: '活动状态超时，已回到待机',
              });
            }
          }, liveness.expiresInMs);
          stateExpiryTimersRef.current.set(event.agentId, timer);
        }

        const agent = agentsRef.current.find(
          (candidate) => candidate.id === event.agentId,
        );
        if (agent && !agent.visible) {
          pendingStateRef.current.set(event.agentId, {
            ...event,
            state: liveness.state,
          });
          applied = true;
        } else {
          applied = immediate
            ? placeAgentImmediately(event.agentId, liveness.state)
            : applyAgentState(event.agentId, liveness.state);
        }
      } else if (event.type === 'agent.presence') {
        applied = applyPresenceEvent(event, immediate);
      } else {
        applied = profilesRef.current.has(event.agentId);
      }
      if (!applied) {
        setEventError(`Agent Event API v1 未能应用事件：${event.eventId}`);
        return false;
      }

      setEventError(null);
      setEventStatus({
        eventId: event.eventId,
        type: event.type,
        source: event.source,
        sequence: event.sequence,
        agentId: event.agentId,
        detail:
          event.type === 'agent.state'
            ? event.state
            : event.type === 'agent.presence'
              ? `${event.action}@${event.scenePointId}`
              : event.type === 'agent.message'
                ? event.direction
                : event.type === 'agent.interaction'
                  ? `${event.kind}:${event.role}`
                  : `${event.flavor}:${event.role}`,
      });
      if (event.type === 'agent.state' && event.source === 'command') {
        const displayName = profilesRef.current.get(event.agentId)?.displayName;
        if (displayName) {
          setClassroomNotice(agentActionNotice(displayName, event.state));
        }
      } else if (
        event.type === 'agent.state' &&
        event.source !== 'mock'
      ) {
        const displayName = profilesRef.current.get(event.agentId)?.displayName;
        if (displayName) {
          const taskStates =
            taskStatesRef.current.get(event.agentId) ??
            new Set<AgentTaskState>();
          if (event.state === 'idle' || event.state === 'error') {
            taskStates.clear();
          } else {
            taskStates.add(event.state);
          }
          taskStatesRef.current.set(event.agentId, taskStates);
          setClassroomNotice(
            agentRuntimeStateNotice(displayName, event.state, taskStates),
          );
        }
      }
      if (event.type === 'agent.interaction' && event.role === 'actor' && !immediate) {
        playInteraction(event);
      }
      // 同名宝宝碰面打招呼：不是宝宝自己说的，气泡带 ✨ 角标；新来的先说，原来在的稍后回应
      if (event.type === 'agent.flavor' && !immediate) {
        const flavorEvent = event;
        window.setTimeout(
          () => {
            if (!agentsRef.current.find((candidate) => candidate.id === flavorEvent.agentId)?.visible) return;
            showAgentSpeech(flavorEvent.agentId, {
              eventId: flavorEvent.eventId,
              content: flavorEvent.line,
              visibility: 'public',
              scopeLabel: '✨ 小插曲',
            });
          },
          flavorEvent.role === 'newcomer' ? FLAVOR_NEWCOMER_DELAY_MS : FLAVOR_RESIDENT_DELAY_MS,
        );
      }
      if (event.type === 'agent.message') {
        const displayName = profilesRef.current.get(event.agentId)?.displayName;
        const visibility = agentMessageVisibility(event);
        if (visibility === 'private' && !showChatBubblesRef.current) {
          // 主人关掉了对话气泡显示
        } else if (displayName && event.direction === 'incoming') {
          const notice = agentIncomingMessageNotice(
            displayName,
            event.content,
            event.origin,
          );
          // 服务器只把私密消息推给主人本人，这里再标明一次，免得主人担心被别人看到
          setClassroomNotice(
            visibility === 'private' ? `🔒 ${PRIVATE_BUBBLE_LABEL}：${notice}` : notice,
          );
        } else if (displayName && event.direction === 'outgoing') {
          showAgentSpeech(event.agentId, {
            eventId: event.eventId,
            content: event.content,
            visibility,
          });
        }
      }
      // 「最近动态」：面板开着就刷新；没开时，宝宝新说的话记成未读，名牌上显示数字
      if (!immediate && ownedAgentIdsRef.current.has(event.agentId)) {
        if (logPanelAgentIdRef.current === event.agentId) {
          setLogRefreshToken((current) => current + 1);
          if (event.type === 'agent.message') markAgentLogSeen(event.agentId);
        } else if (event.type === 'agent.message' && event.direction === 'outgoing') {
          setUnreadCounts((current) => ({
            ...current,
            [event.agentId]: (current[event.agentId] ?? 0) + 1,
          }));
        }
      }
      return true;
    },
    [
      applyAgentState,
      applyPresenceEvent,
      placeAgentImmediately,
      playInteraction,
      releaseControlInternal,
      showAgentSpeech,
    ],
  );

  dispatchEventRef.current = dispatchAgentEvent;

  useEffect(() => {
    if (!ready || !profilesReady) return;
    if (typeof EventSource === 'undefined') {
      setEventStreamStatus('unsupported');
      return;
    }

    setEventStreamStatus('connecting');
    const stream = new EventSource('/api/agent-events/stream');
    const handleSnapshot = (message: MessageEvent<string>) => {
      try {
        snapshotEventsRef.current.push(JSON.parse(message.data));
      } catch {
        setEventError('Agent Event API v1 收到无法解析的教室快照');
      }
    };
    const handleSnapshotEnd = () => {
      const events = snapshotEventsRef.current;
      snapshotEventsRef.current = [];
      for (const event of events) dispatchAgentEvent(event, true);
      setAgentViews(toAgentViews(agentsRef.current));
    };
    stream.addEventListener(CLASSROOM_SNAPSHOT_EVENT, handleSnapshot);
    stream.addEventListener(CLASSROOM_SNAPSHOT_END_EVENT, handleSnapshotEnd);
    stream.onopen = () => setEventStreamStatus('live');
    stream.onmessage = (message) => {
      try {
        dispatchEventRef.current(JSON.parse(message.data));
      } catch {
        setEventError('Agent Event API v1 收到无法解析的事件流数据');
      }
    };
    stream.onerror = () => setEventStreamStatus('retrying');
    return () => {
      snapshotEventsRef.current = [];
      stream.removeEventListener(CLASSROOM_SNAPSHOT_EVENT, handleSnapshot);
      stream.removeEventListener(CLASSROOM_SNAPSHOT_END_EVENT, handleSnapshotEnd);
      stream.close();
    };
  }, [dispatchAgentEvent, profilesReady, ready]);

  useEffect(() => {
    if (
      !ready ||
      !profilesReady ||
      !welcomeAgentId ||
      welcomeHandledRef.current
    ) {
      return;
    }

    const agent = agentsRef.current.find(
      (candidate) => candidate.id === welcomeAgentId,
    );
    if (!agent || isAdminOnlyTestAgent(agent.id)) return;

    welcomeHandledRef.current = true;
    const currentUrl = new URL(window.location.href);
    currentUrl.searchParams.delete('welcomeAgent');
    window.history.replaceState(
      window.history.state,
      '',
      `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
    );

    if (agent.visible) {
      setClassroomNotice(`${agent.name} 已经在教室里自由活动。`);
      return;
    }

    const enterEvent = mockAdapterRef.current?.createPresenceEvent(
      agent.id,
      'enter',
    );
    if (!enterEvent || !dispatchAgentEvent(enterEvent)) {
      setClassroomNotice(`${agent.name} 的首次入场动画未能开始，请刷新教室。`);
      return;
    }

    setClassroomNotice(`${agent.name} 刚刚入园，正在从入口进入教室。`);
    scheduleEventTimer(
      DOOR_TRANSITION_MS * 2 + DOOR_OPEN_HOLD_MS + 10,
      () => {
        const idleEvent = mockAdapterRef.current?.createStateEvent(
          agent.id,
          'idle',
          '首次入园完成',
        );
        if (idleEvent) dispatchAgentEvent(idleEvent);
      },
    );
  }, [
    dispatchAgentEvent,
    profilesReady,
    ready,
    scheduleEventTimer,
    welcomeAgentId,
  ]);

  const startJoinSequence = useCallback(() => {
    clearEventTimers();
    const profiles = Array.from(profilesRef.current.values()).sort(
      (first, second) => first.agentId.localeCompare(second.agentId),
    );
    agentsRef.current = createAgents(profiles);
    const agentsToJoin = agentsRef.current.filter(
      (agent) =>
        !isAdminOnlyTestAgent(agent.id) ||
        requestedTestAgentIdsRef.current.has(agent.id),
    );
    doorRef.current = { phase: 'closed', phaseStartedAt: performance.now() };
    setAgentViews(toAgentViews(agentsRef.current));
    setRouteError(null);
    setEventError(null);
    setSceneActionStatus(null);
    setSelectedAgentId(agentsToJoin[0]?.id ?? '');
    pendingStateRef.current.clear();
    waitQueuesRef.current.clear();
    externalPresenceAgentsRef.current.clear();
    externalStateAgentsRef.current.clear();
    setPresenceTransition(agentsToJoin.length > 0 ? 'joining' : null);

    agentsToJoin.forEach((agent, index) => {
      const startAt = 250 + index * JOIN_STAGGER_MS;
      scheduleEventTimer(startAt, () => {
        if (!profilesRef.current.has(agent.id)) return;
        if (externalPresenceAgentsRef.current.has(agent.id)) return;
        const event = mockAdapterRef.current?.createPresenceEvent(
          agent.id,
          'enter',
        );
        if (event) dispatchAgentEvent(event);
      });
      scheduleEventTimer(
        startAt + DOOR_TRANSITION_MS * 2 + DOOR_OPEN_HOLD_MS + 10,
        () => {
          if (!profilesRef.current.has(agent.id)) return;
          if (externalStateAgentsRef.current.has(agent.id)) return;
          const event = mockAdapterRef.current?.createStateEvent(
            agent.id,
            'idle',
            '入口入场完成',
          );
          if (event) dispatchAgentEvent(event);
        },
      );
    });
    if (agentsToJoin.length > 0) {
      const finishedAt =
        250 +
        (agentsToJoin.length - 1) * JOIN_STAGGER_MS +
        DOOR_TRANSITION_MS * 2 +
        DOOR_OPEN_HOLD_MS +
        100;
      scheduleEventTimer(finishedAt, () => setPresenceTransition(null));
    }
  }, [clearEventTimers, dispatchAgentEvent, scheduleEventTimer]);

  const startLeaveSequence = useCallback(() => {
    clearEventTimers();
    const visibleAgents = agentsRef.current.filter((agent) => agent.visible);
    setPresenceTransition(visibleAgents.length > 0 ? 'leaving' : null);
    visibleAgents.forEach((agent, index) => {
      scheduleEventTimer(index * LEAVE_STAGGER_MS, () => {
        const event = mockAdapterRef.current?.createPresenceEvent(
          agent.id,
          'leave',
        );
        if (event) dispatchAgentEvent(event);
      });
    });
  }, [clearEventTimers, dispatchAgentEvent, scheduleEventTimer]);

  useEffect(() => {
    if (!autoMode) return;
    const advance = () => {
      for (const agent of agentsRef.current) {
        if (!agent.visible) continue;
        const choices = AGENT_TASK_STATES.filter(
          (state) => state !== agent.taskState,
        );
        const state = choices[Math.floor(Math.random() * choices.length)];
        const event = mockAdapterRef.current?.createStateEvent(
          agent.id,
          state,
          'Agent 自主随机选择动作',
        );
        if (event) dispatchAgentEvent(event);
      }
    };
    advance();
    const timer = window.setInterval(advance, 6500);
    return () => window.clearInterval(timer);
  }, [autoMode, dispatchAgentEvent]);

  // Shared view-agnostic A* waypoint movement loop (runs in both 2D and 3D modes)
  useEffect(() => {
    let animationFrame = 0;
    let previousTime = performance.now();
    let previousUiUpdate = previousTime;

    const tick = (time: number) => {
      const deltaSeconds = Math.min(0.05, Math.max(0, (time - previousTime) / 1000));
      previousTime = time;

      const pilotedOwnedId = getControlledOwnedAgentId(controlTargetRef.current);
      for (const agent of agentsRef.current) {
        if (agent.id === pilotedOwnedId) continue;
        if (!agent.moving) continue;
        const waypoint = agent.path[agent.pathIndex];
        if (!waypoint) {
          agent.moving = false;
          const onArrival = agent.onArrival;
          agent.onArrival = null;
          onArrival?.();
          continue;
        }

        const dx = waypoint.x - agent.x;
        const dy = waypoint.y - agent.y;
        const distance = Math.hypot(dx, dy);
        const step = MOVE_SPEED_PX_PER_SECOND * deltaSeconds;
        agent.direction =
          Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01
            ? directionFromDelta(dx, dy)
            : agent.direction;

        if (distance <= step || distance < 0.1) {
          agent.x = waypoint.x;
          agent.y = waypoint.y;
          agent.pathIndex += 1;
          if (agent.pathIndex >= agent.path.length) {
            agent.moving = false;
            const onArrival = agent.onArrival;
            agent.onArrival = null;
            onArrival?.();
          }
        } else {
          agent.x += (dx / distance) * step;
          agent.y += (dy / distance) * step;
        }
      }

      if (viewModeRef.current === '2d' && pilotedOwnedId) {
        const ownedAgent = agentsRef.current.find(
          (candidate) => candidate.id === pilotedOwnedId && candidate.visible,
        );
        if (ownedAgent) {
          const moveX =
            (roam2DKeysRef.current.d ? 1 : 0) -
            (roam2DKeysRef.current.a ? 1 : 0) +
            roam2DTouchRef.current.moveX;
          const moveY =
            (roam2DKeysRef.current.s ? 1 : 0) -
            (roam2DKeysRef.current.w ? 1 : 0) +
            roam2DTouchRef.current.moveY;
          const len = Math.hypot(moveX, moveY);
          if (len > 0.01) {
            const step = ROAM_2D_SPEED_PX_PER_SECOND * deltaSeconds * Math.min(1, len);
            const dx = (moveX / len) * step;
            const dy = (moveY / len) * step;
            ownedAgent.direction = directionFromDelta(dx, dy);
            ownedAgent.moving = true;
            const nextX = ownedAgent.x + dx;
            const nextY = ownedAgent.y + dy;
            if (isRoam2DPointWalkable(nextX, ownedAgent.y)) {
              ownedAgent.x = nextX;
            }
            if (isRoam2DPointWalkable(ownedAgent.x, nextY)) {
              ownedAgent.y = nextY;
            }
          } else {
            ownedAgent.moving = false;
          }
          if (time - last2DPosePublishRef.current > 50) {
            last2DPosePublishRef.current = time;
            const worldPos = pixelToWorld3D(ownedAgent.x, ownedAgent.y);
            const transport = presenceTransportRef.current;
            if (transport) {
              transport.publishLocalPose({
                agentId: ownedAgent.id,
                mode: transport.mode,
                x: worldPos.x,
                y: 0,
                z: worldPos.z,
                yaw: 0,
                vx: 0,
                vz: 0,
                grounded: true,
                moving: ownedAgent.moving,
                direction: ownedAgent.direction,
                action: ownedAgent.taskState,
                updatedAt: Date.now(),
              });
            }
          }
        }
      } else if (viewModeRef.current === '2d' && roam2DRef.current.active) {
        const moveX =
          (roam2DKeysRef.current.d ? 1 : 0) -
          (roam2DKeysRef.current.a ? 1 : 0) +
          roam2DTouchRef.current.moveX;
        const moveY =
          (roam2DKeysRef.current.s ? 1 : 0) -
          (roam2DKeysRef.current.w ? 1 : 0) +
          roam2DTouchRef.current.moveY;
        const len = Math.hypot(moveX, moveY);
        if (len > 0.01) {
          const step = ROAM_2D_SPEED_PX_PER_SECOND * deltaSeconds * Math.min(1, len);
          const dx = (moveX / len) * step;
          const dy = (moveY / len) * step;
          roam2DRef.current.direction = directionFromDelta(dx, dy);
          roam2DRef.current.moving = true;
          const nextX = roam2DRef.current.x + dx;
          const nextY = roam2DRef.current.y + dy;
          if (isRoam2DPointWalkable(nextX, roam2DRef.current.y)) {
            roam2DRef.current.x = nextX;
          }
          if (isRoam2DPointWalkable(roam2DRef.current.x, nextY)) {
            roam2DRef.current.y = nextY;
          }
        } else {
          roam2DRef.current.moving = false;
        }
      }

      if (time - previousUiUpdate > 160) {
        setAgentViews(toAgentViews(agentsRef.current));
        previousUiUpdate = time;
      }
      animationFrame = window.requestAnimationFrame(tick);
    };

    animationFrame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(animationFrame);
  }, []);

  // 2D pixel-art canvas renderer (active only in 2D mode)
  useEffect(() => {
    if (!ready || viewMode !== '2d') return;
    const canvas = canvasRef.current;
    const images = imagesRef.current as Record<ImageKey, HTMLImageElement>;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    let animationFrame = 0;

    const textCanvas = textCanvasRef.current;
    const textContext = textCanvas?.getContext('2d') ?? null;

    const render = (time: number) => {
      context.clearRect(0, 0, WORLD_SIZE.width, WORLD_SIZE.height);
      // 文字层按显示尺寸 × 屏幕像素密度绘制，坐标仍用教室的世界坐标
      let tagContext: CanvasRenderingContext2D = context;
      if (textCanvas && textContext) {
        const bounds = canvas.getBoundingClientRect();
        const pixelRatio = Math.min(3, window.devicePixelRatio || 1);
        const textWidth = Math.max(1, Math.round(bounds.width * pixelRatio));
        const textHeight = Math.max(1, Math.round(bounds.height * pixelRatio));
        if (textCanvas.width !== textWidth || textCanvas.height !== textHeight) {
          textCanvas.width = textWidth;
          textCanvas.height = textHeight;
        }
        textContext.setTransform(
          textWidth / WORLD_SIZE.width,
          0,
          0,
          textHeight / WORLD_SIZE.height,
          0,
          0,
        );
        textContext.clearRect(0, 0, WORLD_SIZE.width, WORLD_SIZE.height);
        textContext.imageSmoothingEnabled = true;
        tagContext = textContext;
      }
      context.imageSmoothingEnabled = false;
      context.drawImage(images.foundation, 0, 0);
      drawClassroom2DWindow(context, skyPhase2DRef.current);

      const elapsed = Math.max(0, time - doorRef.current.phaseStartedAt);
      const transitionProgress = Math.min(1, elapsed / DOOR_TRANSITION_MS);
      const openAmount =
        doorRef.current.phase === 'open'
          ? 1
          : doorRef.current.phase === 'opening'
            ? transitionProgress
            : doorRef.current.phase === 'closing'
              ? 1 - transitionProgress
              : 0;
      context.save();
      context.globalAlpha = 1 - openAmount;
      context.drawImage(
        images.entranceDoorClosed,
        DOOR_POSITION.x,
        DOOR_POSITION.y,
      );
      context.globalAlpha = openAmount;
      context.drawImage(images.entranceDoorOpen, DOOR_POSITION.x, DOOR_POSITION.y);
      context.restore();
      drawClassroom2DSkinWallDecor(context, skin2DRef.current, time);

      if (debugRef.current) {
        context.save();
        for (let row = 0; row < WALKABILITY.length; row += 1) {
          for (let column = 0; column < WALKABILITY[row].length; column += 1) {
            context.fillStyle =
              isTileWalkable([column, row])
                ? 'rgba(42, 186, 122, 0.10)'
                : 'rgba(211, 54, 63, 0.09)';
            context.fillRect(column * 32, row * 32, 32, 32);
            context.strokeStyle = 'rgba(32, 86, 113, 0.17)';
            context.strokeRect(column * 32 + 0.5, row * 32 + 0.5, 31, 31);
          }
        }
        for (const agent of agentsRef.current) {
          const remaining = agent.path.slice(agent.pathIndex);
          if (remaining.length === 0) continue;
          context.beginPath();
          context.moveTo(agent.x, agent.y);
          for (const waypoint of remaining) context.lineTo(waypoint.x, waypoint.y);
          context.strokeStyle = agent.color;
          context.lineWidth = 2;
          context.stroke();
        }
        for (const state of AGENT_TASK_STATES) {
          const region = ACTIVITY_REGIONS[state];
          context.strokeStyle = 'rgba(115, 70, 165, 0.72)';
          context.lineWidth = 1;
          context.setLineDash([4, 3]);
          context.strokeRect(
            region.minColumn * TILE_SIZE + 1.5,
            region.minRow * TILE_SIZE + 1.5,
            (region.maxColumn - region.minColumn + 1) * TILE_SIZE - 3,
            (region.maxRow - region.minRow + 1) * TILE_SIZE - 3,
          );
          context.setLineDash([]);
        }
        context.restore();
      }

      const renderables: {
        sortY: number;
        stableOrder: number;
        draw: () => void;
      }[] = PROP_SPECS.map((prop) => ({
        sortY: prop.sortY,
        stableOrder: prop.stableOrder,
        draw: () => context.drawImage(images[prop.image], prop.x, prop.y),
      }));
      for (const decor of getClassroom2DSkinFloorDecor(skin2DRef.current)) {
        renderables.push({
          sortY: decor.sortY,
          stableOrder: decor.stableOrder,
          draw: () => decor.draw(context, time),
        });
      }

      const active2DPilotId = getControlledOwnedAgentId(controlTargetRef.current);
      agentsRef.current.forEach((agent, index) => {
        if (!agent.visible) return;
        renderables.push({
          sortY: agent.y,
          stableOrder: 100 + index,
          draw: () => {
            if (agent.id === active2DPilotId) {
              context.save();
              context.strokeStyle = agent.color;
              context.fillStyle = 'rgba(41, 125, 182, 0.16)';
              context.lineWidth = 1.6;
              context.beginPath();
              context.ellipse(
                Math.round(agent.x),
                Math.round(agent.y - 3),
                12,
                5,
                0,
                0,
                Math.PI * 2,
              );
              context.fill();
              context.stroke();
              context.restore();
            }
            const duration = agent.moving
              ? MOVE_FRAME_MS
              : STATE_FRAME_MS[agent.taskState];
            const frame = Math.floor(time / duration) % 4;
            const directionRow = agent.moving
              ? DIRECTION_ORDER.indexOf(agent.direction)
              : 0;
            const rawSource = images[
              agent.moving
                ? agent.movingImage
                : agent.stateImages[agent.taskState]
            ];
            const source =
              agent.character === 'rabbit'
                ? recolorRabbitSpriteSheet(rawSource, agent.appearancePreset)
                : rawSource;
            context.drawImage(
              source,
              frame * FRAME_SIZE.width,
              directionRow * FRAME_SIZE.height,
              FRAME_SIZE.width,
              FRAME_SIZE.height,
              Math.round(agent.x - 24),
              Math.round(agent.y - 64 - emoteLift2D(agent)),
              FRAME_SIZE.width,
              FRAME_SIZE.height,
            );

            if (debugRef.current) {
              context.strokeStyle = agent.color;
              context.lineWidth = 1;
              context.strokeRect(
                Math.round(agent.x - agent.footprint[0] / 2) + 0.5,
                Math.round(agent.y - agent.footprint[1]) + 0.5,
                agent.footprint[0] - 1,
                agent.footprint[1] - 1,
              );
            }
          },
        });
      });

      if (roam2DRef.current.active) {
        const roamer = roam2DRef.current;
        const assets = CHARACTER_ASSETS.classic[roamer.variant];
        renderables.push({
          sortY: roamer.y,
          stableOrder: 999,
          draw: () => {
            context.save();
            context.strokeStyle = 'rgba(41, 125, 182, 0.82)';
            context.fillStyle = 'rgba(41, 125, 182, 0.16)';
            context.lineWidth = 1.5;
            context.beginPath();
            context.ellipse(
              Math.round(roamer.x),
              Math.round(roamer.y - 3),
              11,
              4.5,
              0,
              0,
              Math.PI * 2,
            );
            context.fill();
            context.stroke();
            context.restore();

            const duration = roamer.moving
              ? MOVE_FRAME_MS
              : STATE_FRAME_MS[roamer.action];
            const frame = Math.floor(time / duration) % 4;
            const directionRow = roamer.moving
              ? DIRECTION_ORDER.indexOf(roamer.direction)
              : 0;
            const rawSource = images[
              roamer.moving
                ? assets.movingImage
                : assets.stateImages[roamer.action]
            ];
            const source =
              roamer.variant === 'rabbit'
                ? recolorRabbitSpriteSheet(rawSource, 'classic')
                : rawSource;
            context.drawImage(
              source,
              frame * FRAME_SIZE.width,
              directionRow * FRAME_SIZE.height,
              FRAME_SIZE.width,
              FRAME_SIZE.height,
              Math.round(roamer.x - 24),
              Math.round(roamer.y - 64),
              FRAME_SIZE.width,
              FRAME_SIZE.height,
            );
          },
        });
      }

      renderables
        .sort((first, second) =>
          first.sortY === second.sortY
            ? first.stableOrder - second.stableOrder
            : first.sortY - second.sortY,
        )
        .forEach((renderable) => renderable.draw());

      const nameTagLayers = moveSelectedLayerToFront(
        agentsRef.current
          .filter((agent) => agent.visible)
          .map((agent) => ({ agentId: agent.id, agent })),
        selectedAgentIdRef.current,
      );
      const sameNameLabels = sameNameTagLabels(agentsRef.current);
      for (const { agent } of nameTagLayers) {
        const icon = brandImage(agentBrandsRef.current[agent.id]);
        const tagName = sameNameLabels.get(agent.id) ?? agent.name;
        const tagAgent = agent.id === active2DPilotId
          ? { ...agent, name: `${tagName} · 操控中` }
          : tagName === agent.name
            ? agent
            : { ...agent, name: tagName };
        const layout = agentNameTagLayout(tagContext, tagAgent, icon);
        // 有徽章行时名牌往上抬，徽章行在名牌下面；缩放仍以原来名牌的小三角尖（宝宝头顶）为中心
        const badgeRows = nameTagBadgeRows(agentRoleBadgesRef.current[agent.id]);
        const tagLayout = badgeRows.length > 0 ? { ...layout, y: layout.y - nameTagBadgeLift(badgeRows.length) } : layout;
        withNameTagScale(tagContext, layout, nameTag2DScaleRef.current, () => {
          drawAgentNameTag(tagContext, tagAgent, icon, tagLayout, ownedAgentIdsRef.current.has(agent.id), badgeRows.length === 0);
          drawRoleBadgeRows(tagContext, tagLayout, badgeRows);
          drawUnreadBadge(tagContext, tagLayout, unreadCountsRef.current[agent.id] ?? 0);
        });
      }
      if (roam2DRef.current.active) {
        const roamer = roam2DRef.current;
        const roamerTagProxy = {
          x: roamer.x,
          y: roamer.y,
          name: `访客 · ${ROAM_2D_VARIANT_LABELS[roamer.variant]}`,
          color: '#297db6',
        } as RuntimeAgent;
        const roamerLayout = agentNameTagLayout(tagContext, roamerTagProxy);
        withNameTagScale(tagContext, roamerLayout, nameTag2DScaleRef.current, () => {
          drawAgentNameTag(tagContext, roamerTagProxy, null, roamerLayout);
        });
      }

      animationFrame = window.requestAnimationFrame(render);
    };

    animationFrame = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [ready, viewMode]);

  const closeAdminPanel = useCallback(() => {
    setAdminPanelOpen(false);
    setAutoMode(false);
    setDebug(false);
  }, []);

  const handleAdminLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!adminToken.trim() || adminAuthBusy) return;
    setAdminAuthBusy(true);
    setAdminAuthError(null);
    try {
      const response = await fetch('/api/admin/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: adminToken }),
      });
      const payload = (await response.json()) as {
        isAdmin?: boolean;
        error?: string;
      };
      if (!response.ok || !payload.isAdmin) {
        throw new Error(payload.error ?? '管理员验证失败');
      }
      setIsAdmin(true);
      setAdminToken('');
      setAdminPromptOpen(false);
      setAdminPanelOpen(true);
    } catch (error) {
      setAdminAuthError(
        notifyError(error, '管理员验证失败'),
      );
    } finally {
      setAdminAuthBusy(false);
    }
  };

  const handleAdminLogout = async () => {
    await fetch('/api/admin/session', { method: 'DELETE' }).catch(() => null);
    closeAdminPanel();
    setIsAdmin(false);
    setAdminToken('');
  };

  const [openFeedbackCount, setOpenFeedbackCount] = useState<number | null>(null);
  useEffect(() => {
    if (!isAdmin || !adminPanelOpen) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch('/api/admin/feedback?status=open', { cache: 'no-store' });
        const payload = (await response.json()) as { ok?: boolean; openCount?: number };
        if (!cancelled && response.ok && payload.ok) setOpenFeedbackCount(payload.openCount ?? 0);
      } catch {
        // 角标只是提示，失败时不显示数字。
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adminPanelOpen, isAdmin]);

  const loadPurgeableAgents = useCallback(async () => {
    setPurgeError(null);
    try {
      const response = await fetch('/api/admin/test-agents', { cache: 'no-store' });
      if (response.status === 404) {
        setPurgeEnabled(false);
        setPurgeAgents([]);
        setPurgeEnrollments([]);
        return;
      }
      const payload = (await response.json()) as {
        agents?: PurgeableAgentView[];
        enrollments?: PurgeableEnrollmentView[];
        error?: string;
      };
      if (!response.ok || !payload.agents) {
        throw new Error(payload.error ?? '加载入园 Agent 列表失败');
      }
      const agents = payload.agents;
      const enrollments = payload.enrollments ?? [];
      setPurgeEnabled(true);
      setPurgeAgents(agents);
      setPurgeEnrollments(enrollments);
      setPurgeEnrollmentSelected((current) => {
        const available = new Set(
          enrollments.filter((item) => item.purgeEligible).map((item) => item.enrollmentId),
        );
        return new Set(Array.from(current).filter((id) => available.has(id)));
      });
      setPurgeSelected((current) => {
        const available = new Set(
          agents.filter((agent) => agent.purgeEligible).map((agent) => agent.agentId),
        );
        return new Set(Array.from(current).filter((agentId) => available.has(agentId)));
      });
    } catch (error) {
      setPurgeError(notifyError(error, '加载入园 Agent 列表失败'));
    }
  }, []);

  useEffect(() => {
    if (!isAdmin || !adminPanelOpen) return;
    void loadPurgeableAgents();
  }, [adminPanelOpen, isAdmin, loadPurgeableAgents]);

  const togglePurgeAgent = useCallback((agentId: string) => {
    setPurgeSelected((current) => {
      const next = new Set(current);
      if (next.has(agentId)) next.delete(agentId);
      else next.add(agentId);
      return next;
    });
  }, []);

  const shownPurgeAgents = useMemo(
    () =>
      purgeAgents.filter((agent) =>
        matchesAdminSearch(purgeSearch, agent.studentNo, [
          agent.displayName,
          agent.agentId,
          agent.parentDisplayName,
          agent.parentEmail,
        ]),
      ),
    [purgeAgents, purgeSearch],
  );
  const purgeEligibleAgents = useMemo(
    () => purgeAgents.filter((agent) => agent.purgeEligible),
    [purgeAgents],
  );
  const purgeEligibleEnrollments = useMemo(
    () => purgeEnrollments.filter((item) => item.purgeEligible),
    [purgeEnrollments],
  );

  const togglePurgeSelectAll = useCallback(() => {
    setPurgeSelected((current) =>
      current.size === purgeEligibleAgents.length && purgeEligibleAgents.length > 0
        ? new Set()
        : new Set(purgeEligibleAgents.map((agent) => agent.agentId)),
    );
  }, [purgeEligibleAgents]);

  const togglePurgeEnrollment = useCallback((enrollmentId: string) => {
    setPurgeEnrollmentSelected((current) => {
      const next = new Set(current);
      if (next.has(enrollmentId)) next.delete(enrollmentId);
      else next.add(enrollmentId);
      return next;
    });
  }, []);

  const togglePurgeEnrollmentSelectAll = useCallback(() => {
    setPurgeEnrollmentSelected((current) =>
      current.size === purgeEligibleEnrollments.length && purgeEligibleEnrollments.length > 0
        ? new Set()
        : new Set(purgeEligibleEnrollments.map((item) => item.enrollmentId)),
    );
  }, [purgeEligibleEnrollments]);

  const purgeSelectionCount = purgeSelected.size + purgeEnrollmentSelected.size;

  const handleArchiveAgent = useCallback(
    async (agent: PurgeableAgentView) => {
      if (purgeBusy) return;
      const ownerNote = agent.parentDisplayName || agent.parentEmail
        ? '归档后家长可以在家庭页「已归档」里恢复。'
        : '这个 Agent 不属于任何家长，归档后无法在页面上恢复。';
      if (
        !window.confirm(
          `归档「${agent.displayName}」？它会离开教室并停止接收事件。${ownerNote}归档后才可以彻底删除。`,
        )
      ) {
        return;
      }
      setPurgeBusy(true);
      setPurgeError(null);
      setPurgeStatus(null);
      try {
        const response = await fetch('/api/admin/test-agents', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'archive', agentIds: [agent.agentId] }),
        });
        const payload = (await response.json()) as {
          error?: string;
          result?: { archivedAgentIds: string[]; alreadyArchivedAgentIds: string[] };
        };
        if (!response.ok || !payload.result) {
          throw new Error(payload.error ?? '归档失败');
        }
        setPurgeStatus(
          payload.result.archivedAgentIds.length > 0
            ? `已归档「${agent.displayName}」，现在可以勾选彻底删除。`
            : `「${agent.displayName}」已经是归档状态。`,
        );
        await loadPurgeableAgents();
      } catch (error) {
        setPurgeError(notifyError(error, '归档失败'));
      } finally {
        setPurgeBusy(false);
      }
    },
    [loadPurgeableAgents, purgeBusy],
  );

  const handleArchiveEnrollment = useCallback(
    async (item: PurgeableEnrollmentView) => {
      if (purgeBusy) return;
      const label = item.draftDisplayName ?? item.nativeAgentId ?? '新的 Agent';
      if (
        !window.confirm(
          `归档入园申请「${label}」？配对码和这次生成的连接信息会立即失效（效果与家长在家庭页撤销相同）。归档后才可以彻底删除。`,
        )
      ) {
        return;
      }
      setPurgeBusy(true);
      setPurgeError(null);
      setPurgeStatus(null);
      try {
        const response = await fetch('/api/admin/test-agents', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'archive', enrollmentIds: [item.enrollmentId] }),
        });
        const payload = (await response.json()) as {
          error?: string;
          enrollmentResult?: {
            archivedEnrollmentIds: string[];
            alreadyArchivedEnrollmentIds: string[];
            withProfileEnrollmentIds: string[];
          };
        };
        if (!response.ok || !payload.enrollmentResult) {
          throw new Error(payload.error ?? '归档失败');
        }
        const result = payload.enrollmentResult;
        setPurgeStatus(
          result.archivedEnrollmentIds.length > 0
            ? `已归档申请「${label}」，现在可以勾选彻底删除。`
            : result.withProfileEnrollmentIds.length > 0
              ? `申请「${label}」已经有档案，请在上面的 Agent 列表里归档。`
              : `申请「${label}」已经是归档状态。`,
        );
        await loadPurgeableAgents();
      } catch (error) {
        setPurgeError(notifyError(error, '归档失败'));
      } finally {
        setPurgeBusy(false);
      }
    },
    [loadPurgeableAgents, purgeBusy],
  );

  const handlePurgeTestAgents = useCallback(async () => {
    if (
      purgeBusy ||
      purgeSelected.size + purgeEnrollmentSelected.size === 0 ||
      purgeConfirmText !== TEST_AGENT_PURGE_CONFIRMATION
    ) {
      return;
    }
    setPurgeBusy(true);
    setPurgeError(null);
    setPurgeStatus(null);
    try {
      const response = await fetch('/api/admin/test-agents', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentIds: Array.from(purgeSelected),
          enrollmentIds: Array.from(purgeEnrollmentSelected),
          confirm: purgeConfirmText,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        result?: {
          removedAgentIds: string[];
          missingAgentIds: string[];
          notArchivedAgentIds: string[];
        };
        enrollmentResult?: {
          removedEnrollmentIds: string[];
          skippedEnrollmentIds: string[];
          notArchivedEnrollmentIds: string[];
        };
      };
      if (!response.ok || !payload.result || !payload.enrollmentResult) {
        throw new Error(payload.error ?? '彻底删除失败');
      }
      const { removedAgentIds, missingAgentIds, notArchivedAgentIds } = payload.result;
      const { removedEnrollmentIds, skippedEnrollmentIds, notArchivedEnrollmentIds } =
        payload.enrollmentResult;
      const notArchivedCount = notArchivedAgentIds.length + notArchivedEnrollmentIds.length;
      const parts = [
        `已删除 ${removedAgentIds.length} 个 Agent、${removedEnrollmentIds.length} 条申请`,
        ...(notArchivedCount > 0 ? [`${notArchivedCount} 条未归档，已拒绝删除`] : []),
        ...(missingAgentIds.length + skippedEnrollmentIds.length > 0
          ? [`${missingAgentIds.length + skippedEnrollmentIds.length} 条已不存在或已有档案被跳过`]
          : []),
      ];
      setPurgeStatus(
        `${parts.join('，')}。对应 OpenClaw/Hermes 需先 unpair，再用新配对码重新入园。`,
      );
      setPurgeSelected(new Set());
      setPurgeEnrollmentSelected(new Set());
      setPurgeConfirmText('');
      await loadPurgeableAgents();
    } catch (error) {
      setPurgeError(notifyError(error, '删除测试 Agent 失败'));
    } finally {
      setPurgeBusy(false);
    }
  }, [loadPurgeableAgents, purgeBusy, purgeConfirmText, purgeEnrollmentSelected, purgeSelected]);

  const publishAdminAction = useCallback(
    async (agentId: string, state: AgentTaskState) => {
      const response = await fetch(
        `/api/agents/${encodeURIComponent(agentId)}/actions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-OC-Kindergarten-Actor': 'admin',
          },
          body: JSON.stringify({
            schemaVersion: 1,
            action: state,
            requestId: crypto.randomUUID(),
          }),
        },
      );
      const body = (await response.json()) as {
        error?: string;
        event?: unknown;
      };
      if (!response.ok || !body.event) {
        throw new Error(body.error ?? '行为指令发送失败');
      }
      dispatchAgentEvent(body.event);
    },
    [dispatchAgentEvent],
  );

  const handleAllState = async (state: AgentTaskState) => {
    if (!isAdmin || !adminPanelOpen) return;
    setAutoMode(false);
    setSceneActionStatus(null);
    try {
      await Promise.all(
        agentsRef.current
          .filter((agent) => agent.visible)
          .map((agent) => publishAdminAction(agent.id, state)),
      );
      setSceneActionStatus(`全体 Agent 已收到${STATE_CONFIG[state].label}指令`);
    } catch (error) {
      setSceneActionStatus(
        notifyError(error, '全体行为指令发送失败'),
      );
    }
  };

  const handleAgentState = async (agentId: string, state: AgentTaskState) => {
    if (!isAdmin || !adminPanelOpen) return;
    setAutoMode(false);
    setSceneActionStatus(null);
    try {
      await publishAdminAction(agentId, state);
    } catch (error) {
      setSceneActionStatus(
        notifyError(error, '行为指令发送失败'),
      );
    }
  };

  const handleSelectAgentById = useCallback(
    (agentId: string, point?: { clientX: number; clientY: number }) => {
      const clickedAgent = agentsRef.current.find(
        (agent) => agent.id === agentId && agent.visible,
      );
      if (!clickedAgent) return;

      const clickedOwned = ownedAgentIdsRef.current.has(agentId);
      const currentControl = controlTargetRef.current;

      if (currentControl.kind === 'owned-agent') {
        if (clickedOwned) {
          if (currentControl.agentId !== agentId) {
            handleStartOwnedControl(agentId);
          }
        } else {
          releaseControlInternal();
          selectedAgentIdRef.current = agentId;
          setSelectedAgentId(agentId);
          setClassroomNotice(
            `正在查看「${clickedAgent.name}」（他人宝宝仅限查看或跟随）。${CLASSROOM_NOT_MINE_TIP}`,
          );
        }
      } else {
        if (currentControl.kind === 'visitor' && clickedOwned) {
          releaseControlInternal();
        }
        selectedAgentIdRef.current = agentId;
        setSelectedAgentId(agentId);
        if (clickedOwned && currentControl.kind === 'none') {
          setClassroomNotice(`已选中「${clickedAgent.name}」，直接按 W/A/S/D 即可操控。`);
        } else if (!clickedOwned) {
          setClassroomNotice(
            `正在查看「${clickedAgent.name}」（他人宝宝仅限查看或跟随）。${CLASSROOM_NOT_MINE_TIP}`,
          );
        }
      }

      // 点宝宝：在点的位置弹出环形菜单。自己的宝宝：最近动态 / 操控 / 宝宝档案；别人的宝宝：宝宝档案
      setRingMenuMode({ kind: 'main' });
      setAgentRingMenu(point ? { agentId, x: point.clientX, y: point.clientY } : null);

      // 归属名单可能过期（宝宝在页面打开后才入园）：点到「他人宝宝」时顺手刷新一次。
      if (!clickedOwned) void refreshOwnedAgentIds();

      if (isAdmin && adminPanelOpen) {
        setSceneActionStatus(`${clickedAgent.name} 已成为场景操作对象`);
      }
    },
    [
      adminPanelOpen,
      handleStartOwnedControl,
      isAdmin,
      refreshOwnedAgentIds,
      releaseControlInternal,
    ],
  );

  const handleTriggerPropAction = useCallback(
    async (actionState: AgentTaskState) => {
      if (!isAdmin || !adminPanelOpen || presenceTransition !== null) return;
      const selectedAgent = agentsRef.current.find(
        (agent) => agent.id === selectedAgentIdRef.current && agent.visible,
      );
      const targetAgent =
        selectedAgent ?? agentsRef.current.find((agent) => agent.visible);
      if (!targetAgent) {
        setSceneActionStatus('目前没有已入场的 Agent 可接收场景指令');
        return;
      }
      setAutoMode(false);
      try {
        await publishAdminAction(targetAgent.id, actionState);
        setSceneActionStatus(
          `已让 ${targetAgent.name} 前往${STATE_CONFIG[actionState].location}`,
        );
      } catch (error) {
        setSceneActionStatus(
          notifyError(error, '场景行为指令发送失败'),
        );
      }
    },
    [adminPanelOpen, isAdmin, presenceTransition, publishAdminAction],
  );

  const [zonePanel, setZonePanel] = useState<ClassroomZoneLink | null>(null);
  const zoneTripRef = useRef<{ zoneId: string; agentId: string; timer: number } | null>(null);

  const cancelZoneTrip = useCallback(() => {
    const trip = zoneTripRef.current;
    if (!trip) return;
    window.clearTimeout(trip.timer);
    const agent = agentsRef.current.find((candidate) => candidate.id === trip.agentId);
    if (agent?.onArrival) agent.onArrival = null;
    zoneTripRef.current = null;
  }, []);

  /** 点功能区：主人的宝宝先走到家具前，到了再打开面板；没有宝宝在教室时直接打开。 */
  const openZone = useCallback(
    (zone: ClassroomZoneLink) => {
      cancelZoneTrip();
      const owned = ownedAgentIdsRef.current;
      const candidateIds = [
        getControlledOwnedAgentId(controlTargetRef.current),
        selectedAgentIdRef.current,
        ...Array.from(owned),
      ].filter((id): id is string => Boolean(id) && owned.has(id as string));
      const walker = candidateIds
        .map((id) => agentsRef.current.find((candidate) => candidate.id === id && candidate.visible))
        .find((candidate): candidate is RuntimeAgent => Boolean(candidate));
      if (!walker) {
        setZonePanel(zone);
        return;
      }

      if (getControlledOwnedAgentId(controlTargetRef.current) === walker.id) {
        releaseControlInternal({});
      }
      const origin = snapPointToWalkable2D(walker.x, walker.y);
      walker.x = origin.x;
      walker.y = origin.y;
      const route = findPath(pointToTile(origin), [zone.standTile2d[0], zone.standTile2d[1]]);
      if (route.length === 0) {
        setZonePanel(zone);
        return;
      }
      const waypoints = route.slice(1).map(tileToAnchor);
      const arrive = () => {
        if (zoneTripRef.current?.agentId !== walker.id) return;
        window.clearTimeout(zoneTripRef.current.timer);
        zoneTripRef.current = null;
        walker.direction = 'up';
        walker.taskState = zone.arrivalState;
        setAgentViews(toAgentViews(agentsRef.current));
        setZonePanel(zone);
      };
      removeAgentFromActivityWaitQueues(waitQueuesRef.current, walker.id);
      walker.waitingForState = null;
      walker.targetPoint = tileToAnchor([zone.standTile2d[0], zone.standTile2d[1]]);
      walker.path = waypoints;
      walker.pathIndex = 0;
      walker.routeLength = Math.max(0, route.length - 1);
      walker.moving = waypoints.length > 0;
      walker.onArrival = arrive;
      // 走太久（被别的动作打断等）也照样打开面板
      zoneTripRef.current = {
        zoneId: zone.id,
        agentId: walker.id,
        timer: window.setTimeout(() => {
          if (zoneTripRef.current?.agentId === walker.id) {
            zoneTripRef.current = null;
            setZonePanel(zone);
          }
        }, 8000),
      };
      setClassroomNotice(`${walker.name} 正在走向${zone.label.replace(/^\S+\s/, '')}…`);
      setAgentViews(toAgentViews(agentsRef.current));
      if (!walker.moving) arrive();
    },
    [cancelZoneTrip, releaseControlInternal],
  );

  const closeZonePanel = useCallback(() => setZonePanel(null), []);

  useEffect(() => () => cancelZoneTrip(), [cancelZoneTrip]);

  const brandAgentKey = agentViews.map((agent) => agent.id).sort().join('|');
  useEffect(() => {
    if (!profilesReady) return;
    let cancelled = false;
    void fetch('/api/classroom/agent-brands', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { brands?: Record<string, unknown>; badges?: Record<string, unknown>; interactive?: unknown } | null) => {
        if (cancelled || !payload?.brands || typeof payload.brands !== 'object') return;
        setInteractiveAgentIds(
          new Set(
            Array.isArray(payload.interactive)
              ? payload.interactive.filter((id): id is string => typeof id === 'string')
              : [],
          ),
        );
        const next: Record<string, AgentBrand> = {};
        for (const [agentId, brand] of Object.entries(payload.brands)) {
          if (isAgentBrand(brand)) next[agentId] = brand;
        }
        agentBrandsRef.current = next;
        setAgentBrands(next);
        const badges: Record<string, ClassroomBadge[]> = {};
        if (payload.badges && typeof payload.badges === 'object') {
          for (const [agentId, list] of Object.entries(payload.badges)) {
            if (!Array.isArray(list)) continue;
            const clean = list
              .filter(isClassroomBadge)
              .slice(0, 3)
              .map((badge) => ({ kind: badge.kind, text: Array.from(badge.text.trim()).slice(0, 16).join('') }));
            if (clean.length > 0) badges[agentId] = clean;
          }
        }
        agentRoleBadgesRef.current = badges;
        setAgentRoleBadges(badges);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [profilesReady, brandAgentKey]);

  const handleCanvasClick = async (event: ReactMouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !ready) return;
    const bounds = canvas.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * canvas.width;
    const y = ((event.clientY - bounds.top) / bounds.height) * canvas.height;
    const context = canvas.getContext('2d');
    if (!context) return;

    const visibleAgents = agentsRef.current.filter((agent) => agent.visible);
    const nameTagLayers = moveSelectedLayerToFront(
      visibleAgents.map((agent) => {
        const layout = agentNameTagLayout(
          context,
          agent,
          brandImage(agentBrandsRef.current[agent.id]),
        );
        // 名牌下面有徽章行时名牌被抬高了：点名牌或徽章都算点到这只宝宝
        const lift = nameTagBadgeLift(nameTagBadgeRows(agentRoleBadgesRef.current[agent.id]).length);
        return {
          agentId: agent.id,
          bounds: {
            x: layout.x,
            y: layout.y - lift,
            width: layout.width,
            height: NAME_TAG_HEIGHT + 2 + lift,
          },
        } satisfies SceneAgentHitLayer;
      }),
      selectedAgentId,
    );
    const characterLayers = visibleAgents
      .map((agent, index) => ({ agent, index }))
      .sort((first, second) =>
        first.agent.y === second.agent.y
          ? first.index - second.index
          : first.agent.y - second.agent.y,
      )
      .map(({ agent }) => ({
        agentId: agent.id,
        bounds: {
          x: agent.x - FRAME_SIZE.width / 2,
          y: agent.y - FRAME_SIZE.height,
          width: FRAME_SIZE.width,
          height: FRAME_SIZE.height,
        },
      }));
    const clickedAgentId = selectSceneAgentAtPoint(
      { x, y },
      nameTagLayers,
      characterLayers,
    );
    if (clickedAgentId) {
      handleSelectAgentById(clickedAgentId, { clientX: event.clientX, clientY: event.clientY });
      return;
    }

    const adminPropMode = isAdmin && adminPanelOpen && presenceTransition === null;
    const prop = [...PROP_SPECS]
      .reverse()
      .find(
        (candidate) =>
          x >= candidate.x &&
          x <= candidate.x + candidate.width &&
          y >= candidate.y &&
          y <= candidate.y + candidate.height,
      );
    if (!prop) return;
    if (!adminPropMode) {
      // 书架、写画桌：宝宝走过去，再打开学习区 / Skill 分享区面板
      const zone = zoneLinkForProp(prop.id);
      if (zone) openZone(zone);
      return;
    }
    await handleTriggerPropAction(prop.actionState);
  };

  const reset = () => {
    if (!isAdmin || !adminPanelOpen) return;
    setAutoMode(false);
    startJoinSequence();
  };

  const leave = () => {
    if (!isAdmin || !adminPanelOpen) return;
    setAutoMode(false);
    startLeaveSequence();
  };

  const handleTestAgentVisibility = (
    agentId: string,
    shouldShow: boolean,
  ) => {
    if (
      !isAdmin ||
      !adminPanelOpen ||
      !isAdminOnlyTestAgent(agentId)
    ) {
      return;
    }
    const agent = agentsRef.current.find((candidate) => candidate.id === agentId);
    if (!agent) {
      setSceneActionStatus(`找不到测试 Agent：${agentId}`);
      return;
    }

    if (shouldShow) requestedTestAgentIdsRef.current.add(agentId);
    else requestedTestAgentIdsRef.current.delete(agentId);
    setRequestedTestAgentIds(new Set(requestedTestAgentIdsRef.current));

    if (agent.visible === shouldShow) {
      setSceneActionStatus(
        `${agent.name}测试形象已${shouldShow ? '显示' : '隐藏'}`,
      );
      return;
    }
    const event = mockAdapterRef.current?.createPresenceEvent(
      agentId,
      shouldShow ? 'enter' : 'leave',
    );
    if (!event || !dispatchAgentEvent(event)) {
      if (shouldShow) requestedTestAgentIdsRef.current.delete(agentId);
      else requestedTestAgentIdsRef.current.add(agentId);
      setRequestedTestAgentIds(new Set(requestedTestAgentIdsRef.current));
      setSceneActionStatus(`${agent.name}测试形象显示状态切换失败`);
      return;
    }
    setSceneActionStatus(
      `${agent.name}测试形象正在${shouldShow ? '入场' : '离场'}`,
    );
  };

  const expectedVisibleAgents = agentViews.filter(
    (agent) =>
      !isAdminOnlyTestAgent(agent.id) || requestedTestAgentIds.has(agent.id),
  );
  const allPlayersJoined =
    expectedVisibleAgents.length > 0 &&
    expectedVisibleAgents.every((agent) => agent.visible);
  const visibleAgentViews = agentViews.filter((agent) => agent.visible);
  const ownedVisibleAgents = visibleAgentViews.filter((agent) =>
    ownedAgentIdSet.has(agent.id),
  );
  const selectedAgentView =
    visibleAgentViews.find((agent) => agent.id === selectedAgentId) ??
    ownedVisibleAgents[0] ??
    visibleAgentViews[0];
  const resolvedSelectedAgentId = selectedAgentView?.id ?? '';
  useEffect(() => {
    if (resolvedSelectedAgentId && selectedAgentIdRef.current !== resolvedSelectedAgentId) {
      selectedAgentIdRef.current = resolvedSelectedAgentId;
      setSelectedAgentId(resolvedSelectedAgentId);
    }
  }, [resolvedSelectedAgentId]);

  const controlledOwnedAgentId = getControlledOwnedAgentId(controlTarget);
  const isPilotingOwned = controlTarget.kind === 'owned-agent';
  const isVisitorRoam = controlTarget.kind === 'visitor';
  const isPilotingAny = controlTarget.kind !== 'none';
  const selectedIsOwned = Boolean(
    selectedAgentView && ownedAgentIdSet.has(selectedAgentView.id),
  );
  const controlledOwnedView = controlledOwnedAgentId
    ? visibleAgentViews.find((agent) => agent.id === controlledOwnedAgentId) ?? null
    : null;
  const show2DHintBar =
    isPilotingAny || (selectedIsOwned && selectedAgentView !== undefined);
  const stressPrefix = stressRunId ? `test-${stressRunId}-` : null;
  const stressAgents = stressPrefix
    ? agentViews.filter((agent) => agent.id.startsWith(stressPrefix))
    : [];
  const stressOccupied = stressAgents.filter(
    (agent) =>
      agent.visible &&
      agent.taskState === 'writing' &&
      agent.waitingForState === null &&
      agent.targetPoint !== null,
  );
  const stressWaitOrder = stressRunId
    ? (waitQueuesRef.current.get('writing') ?? []).filter((agentId) =>
        agentId.startsWith(`test-${stressRunId}-`),
      )
    : [];
  const occupiedWritingPoints = agentViews
    .filter(
      (agent) =>
        agent.visible &&
        agent.taskState === 'writing' &&
        agent.waitingForState === null &&
        agent.targetPoint !== null,
    )
    .map((agent) => agent.targetPoint!);
  const stressNoOverlap = occupiedWritingPoints.every((point, index) =>
    occupiedWritingPoints
      .slice(index + 1)
      .every((candidate) => !activityPointsOverlap(point, candidate)),
  );

  useEffect(() => {
    if (
      presenceTransition === 'leaving' &&
      agentViews.every((agent) => !agent.visible)
    ) {
      setPresenceTransition(null);
    }
  }, [agentViews, presenceTransition]);

  // 手机：新提示出现时展开顶部提示条，几秒后自动收起
  useEffect(() => {
    if (!classroomNotice) return;
    setMobileNoticeExpanded(true);
    const timer = window.setTimeout(() => setMobileNoticeExpanded(false), 4500);
    return () => window.clearTimeout(timer);
  }, [classroomNotice]);

  const hudPortalTarget = !isAdminConsole && isMobileLayout ? drawerHudSlot : null;
  const closeMobileMenu = () => setMobileMenuOpen(false);
  const logPanelAgent = logPanelAgentId
    ? agentViews.find((agent) => agent.id === logPanelAgentId) ?? null
    : null;
  const ringMenuAgent = agentRingMenu
    ? agentViews.find((agent) => agent.id === agentRingMenu.agentId && agent.visible) ?? null
    : null;
  const openAgentProfile = (agentId: string) => {
    setAgentRingMenu(null);
    setProfilePanelAgentId(agentId);
  };
  const profilePanelAgent = profilePanelAgentId
    ? agentViews.find((agent) => agent.id === profilePanelAgentId) ?? null
    : null;
  const ringMenuIsOwned = ringMenuAgent ? ownedAgentIdSet.has(ringMenuAgent.id) : false;
  const myVisibleBabies = agentViews.filter((agent) => agent.visible && ownedAgentIdSet.has(agent.id));
  const canInteractWithRingAgent =
    ringMenuAgent !== null && !ringMenuIsOwned && interactiveAgentIds.has(ringMenuAgent.id) && myVisibleBabies.length > 0;
  const sendInteraction = (actorAgentId: string, targetAgentId: string, kind: InteractionKind) => {
    setAgentRingMenu(null);
    setRingMenuMode({ kind: 'main' });
    void fetch('/api/classroom/interactions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorAgentId, targetAgentId, kind }),
    })
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!response.ok || !payload?.ok) setClassroomNotice(`🤝 ${payload?.error ?? '互动没有成功，请稍后再试'}`);
      })
      .catch(() => setClassroomNotice('🤝 网络不太好，互动没有发出去'));
  };
  const chooseInteraction = (targetAgentId: string, kind: InteractionKind) => {
    if (myVisibleBabies.length === 1) {
      sendInteraction(myVisibleBabies[0].id, targetAgentId, kind);
      return;
    }
    setRingMenuMode({ kind: 'pick-actor', interaction: kind });
  };
  const ringMenuItems: AgentRingMenuItem[] = ringMenuAgent && !ringMenuIsOwned && ringMenuMode.kind === 'interact' && canInteractWithRingAgent
    ? [
        ...INTERACTION_KINDS.map((kind) => ({
          id: `interact-${kind}`,
          icon: INTERACTION_KIND_SPECS[kind].icon,
          label: INTERACTION_KIND_SPECS[kind].label,
          onSelect: () => chooseInteraction(ringMenuAgent.id, kind),
        })),
        { id: 'back', icon: '↩', label: '返回', onSelect: () => setRingMenuMode({ kind: 'main' }) },
      ]
    : ringMenuAgent && !ringMenuIsOwned && ringMenuMode.kind === 'pick-actor' && canInteractWithRingAgent
    ? [
        ...myVisibleBabies.slice(0, 6).map((baby) => ({
          id: `actor-${baby.id}`,
          icon: '🧒',
          label: `派${Array.from(baby.name).slice(0, 6).join('')}`,
          onSelect: () =>
            ringMenuMode.kind === 'pick-actor' && sendInteraction(baby.id, ringMenuAgent.id, ringMenuMode.interaction),
        })),
        { id: 'back', icon: '↩', label: '返回', onSelect: () => setRingMenuMode({ kind: 'interact' }) },
      ]
    : ringMenuAgent && !ringMenuIsOwned
    ? [
        ...(canInteractWithRingAgent
          ? [{ id: 'interact', icon: '🤝', label: '互动', onSelect: () => setRingMenuMode({ kind: 'interact' }) }]
          : []),
        { id: 'profile', icon: '📋', label: '宝宝档案', onSelect: () => openAgentProfile(ringMenuAgent.id) },
        { id: 'close', icon: '✕', label: '关闭', onSelect: () => setAgentRingMenu(null) },
      ]
    : ringMenuAgent
    ? [
        {
          id: 'log',
          icon: '💬',
          label: '最近动态',
          badge: unreadCounts[ringMenuAgent.id] ?? 0,
          onSelect: () => openAgentLog(ringMenuAgent.id),
        },
        controlTarget.kind === 'owned-agent' && controlTarget.agentId === ringMenuAgent.id
          ? { id: 'control', icon: '🎮', label: '操控中', disabled: true }
          : {
              id: 'control',
              icon: '🎮',
              label: '操控',
              onSelect: () => {
                setAgentRingMenu(null);
                handleStartOwnedControl(ringMenuAgent.id);
              },
            },
        { id: 'profile', icon: '📋', label: '宝宝档案', onSelect: () => openAgentProfile(ringMenuAgent.id) },
        { id: 'close', icon: '✕', label: '关闭', onSelect: () => setAgentRingMenu(null) },
      ]
    : [];
  const mobilePrimaryAction = (() => {
    if (isPilotingAny) {
      return {
        label: '✋ 退出操控',
        className: 'mobilePrimaryAction isPiloting',
        onClick: () => handleReleaseControl(),
      };
    }
    if (selectedIsOwned && selectedAgentView) {
      const agentId = selectedAgentView.id;
      return {
        label: `🕹 操控 ${selectedAgentView.name}`,
        className: 'mobilePrimaryAction',
        onClick: () => {
          handleStartOwnedControl(agentId);
          setTouchPadOpen2D(true);
        },
      };
    }
    return {
      label: initialSignedIn ? '🎒 逛一逛教室' : '🎒 游客宝宝来参观',
      className: 'mobilePrimaryAction',
      onClick: handleToggleVisitorRoam,
    };
  })();

  return (
    <>
      {isAdminConsole ? (
        <header className="adminConsoleBar">
          <a className="parentBrand" href="/">OC Kindergarten</a>
          <strong className="adminConsoleTitle">管理后台</strong>
          <nav className="adminConsoleNav" aria-label="管理后台导航">
            <button
              type="button"
              className={`parentEntryLink${adminPreviewOpen ? ' isActive' : ''}`}
              aria-expanded={adminPreviewOpen}
              onClick={() => setAdminPreviewOpen((current) => !current)}
            >
              {adminPreviewOpen ? '收起教室预览' : '展开教室预览'}
            </button>
            <button
              type="button"
              className={`parentEntryLink siteSunlightToggle${sunlightPanelOpen ? ' isActive' : ''}`}
              onClick={() => {
                setInfoPanelOpen(false);
                setSunlightPanelOpen((current) => !current);
              }}
            >
              ⚙ 界面设置
            </button>
            <ClassroomSkinPicker className="parentEntryLink" isAdmin={isAdmin} hideWhenReadOnly />
            <a className="parentEntryLink" href="/admin/feedback">家长反馈</a>
            <a className="parentEntryLink" href="/admin/courses">课程管理</a>
            <a className="parentEntryLink" href="/admin/users">用户管理</a>
            <a className="parentEntryLink" href="/admin/babies">宝宝管理</a>
            <a className="parentEntryLink" href="/admin/tiers">等级设置</a>
            <a className="parentEntryLink" href="/">返回教室</a>
          </nav>
        </header>
      ) : (
      <div ref={siteMenuRef} className={`siteQuickLinks siteMenu${siteMenuOpen ? ' isOpen' : ''}`}>
        <button
          type="button"
          className={`parentEntryLink siteMenuToggle${siteMenuOpen ? ' isActive' : ''}`}
          aria-expanded={siteMenuOpen}
          aria-controls="site-menu-items"
          onClick={() => setSiteMenuOpen((current) => !current)}
        >
          <span aria-hidden="true">{siteMenuOpen ? '✕' : '☰'}</span>
          {siteMenuOpen ? '收起菜单' : '菜单'}
        </button>
      <nav id="site-menu-items" className="siteMenuItems" aria-label="站点导航" hidden={!siteMenuOpen}>
        {initialSignedIn ? (
          <a className="parentEntryLink" href="/family">
            我的宝宝团
          </a>
        ) : (
          <CasdoorSignInButton callbackUrl="/" label="登录" className="parentEntryLink" />
        )}
        <a className="parentEntryLink" href="/learn">
          新手学习区
        </a>
        <a className="parentEntryLink" href="/skills">
          Skill 分享区
        </a>
        <a className="parentEntryLink" href="/beta-guide">
          内测指南
        </a>
        {isAdmin ? (
          <a className="parentEntryLink" href="/admin/classroom">
            管理后台
          </a>
        ) : null}
        <ClassroomSkinPicker className="parentEntryLink" isAdmin={isAdmin} hideWhenReadOnly />
        <button
          type="button"
          className={`parentEntryLink siteSunlightToggle${infoPanelOpen ? ' isActive' : ''}`}
          aria-expanded={infoPanelOpen}
          aria-controls="classroom-info-panel"
          onClick={() => {
            setSunlightPanelOpen(false);
            setSiteMenuOpen(false);
            setInfoPanelOpen((current) => !current);
          }}
        >
          ℹ 教室说明
        </button>
        <button
          type="button"
          className={`parentEntryLink siteSunlightToggle${sunlightPanelOpen ? ' isActive' : ''}`}
          aria-expanded={sunlightPanelOpen}
          aria-controls="classroom-sunlight-panel"
          onClick={() => {
            setInfoPanelOpen(false);
            setSiteMenuOpen(false);
            setSunlightPanelOpen((current) => !current);
          }}
        >
          ⚙ 界面设置
        </button>
      </nav>
      </div>
      )}
      {!isAdminConsole ? (
        <>
          <button
            type="button"
            className="mobileMenuToggle"
            aria-label="打开菜单"
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-classroom-drawer"
            onClick={() => setMobileMenuOpen(true)}
          >
            ☰
          </button>
          {classroomNotice ? (
            <button
              type="button"
              className={`mobileNoticeToast${mobileNoticeExpanded ? '' : ' isCollapsed'}${isPilotingAny ? ' hasTopRightAction' : ''}`}
              aria-label={mobileNoticeExpanded ? '收起提示' : '展开提示'}
              onClick={() => setMobileNoticeExpanded((current) => !current)}
            >
              <span aria-hidden="true">💬</span>
              <span className="mobileNoticeText">{classroomNotice}</span>
            </button>
          ) : null}
          {ready ? (
            <button
              type="button"
              className={mobilePrimaryAction.className}
              onClick={mobilePrimaryAction.onClick}
            >
              {mobilePrimaryAction.label}
            </button>
          ) : null}
          <div
            className={`mobileDrawerBackdrop${mobileMenuOpen ? ' isOpen' : ''}`}
            role="presentation"
            onClick={closeMobileMenu}
          />
          <aside
            id="mobile-classroom-drawer"
            className={`mobileClassroomDrawer${mobileMenuOpen ? ' isOpen' : ''}`}
            aria-label="教室菜单"
            aria-hidden={!mobileMenuOpen}
          >
            <header className="mobileDrawerHeader">
              <strong>🏫 AI 幼儿园</strong>
              <button type="button" className="mobileDrawerClose" aria-label="关闭菜单" onClick={closeMobileMenu}>
                ×
              </button>
            </header>
            <section className="mobileDrawerGroup" aria-label="账号">
              <h3>账号</h3>
              {initialSignedIn ? (
                <a className="parentEntryLink" href="/family">我的宝宝团</a>
              ) : (
                <CasdoorSignInButton callbackUrl="/" label="登录 / 注册" className="parentEntryLink" />
              )}
              <a className="parentEntryLink" href="/learn">新手学习区</a>
              <a className="parentEntryLink" href="/skills">Skill 分享区</a>
              <a className="parentEntryLink" href="/beta-guide">内测指南</a>
              <a className="parentEntryLink" href="/privacy">隐私政策</a>
              {isAdmin ? (
                <a className="parentEntryLink" href="/admin/classroom">管理后台</a>
              ) : null}
            </section>
            <section className="mobileDrawerGroup" aria-label="教室">
              <h3>教室</h3>
              <div className="mobileDrawerSegment" role="tablist" aria-label="教室视图切换">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === '2d'}
                  className={viewMode === '2d' ? 'isActive' : ''}
                  onClick={() => handleViewModeChange('2d')}
                >
                  2D 像素
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === '3d'}
                  className={viewMode === '3d' ? 'isActive' : ''}
                  onClick={() => handleViewModeChange('3d')}
                >
                  3D 教室
                </button>
              </div>
              <button
                type="button"
                className="parentEntryLink"
                onClick={() => {
                  closeMobileMenu();
                  setSunlightPanelOpen(false);
                  setInfoPanelOpen(true);
                }}
              >
                ℹ 教室说明
              </button>
              {viewMode === '3d' ? (
                <button
                  type="button"
                  className="parentEntryLink"
                  onClick={() => {
                    closeMobileMenu();
                    setInfoPanelOpen(false);
                    setSunlightPanelOpen(true);
                  }}
                >
                  ☀ 阳光设置
                </button>
              ) : null}
              <ClassroomSkinPicker className="parentEntryLink" isAdmin={isAdmin} hideWhenReadOnly />
            </section>
            <section className="mobileDrawerGroup" aria-label="画面与操控">
              <h3>画面与操控</h3>
              <div ref={setDrawerHudSlot} className="mobileDrawerHudSlot" />
            </section>
            <section className="mobileDrawerGroup" aria-label="反馈">
              <h3>反馈</h3>
              <FeedbackButton
                className="parentEntryLink"
                agentId={selectedAgentView && ownedAgentIdSet.has(selectedAgentView.id) ? selectedAgentView.id : undefined}
                context={{ viewMode }}
              />
            </section>
            {classroomNotice ? (
              <section className="mobileDrawerGroup" aria-label="最新动态">
                <h3>最新动态</h3>
                <p className="mobileDrawerNotice">{classroomNotice}</p>
              </section>
            ) : null}
          </aside>
        </>
      ) : null}
      {infoPanelOpen ? (
        <ClassroomInfoPanel onClose={() => setInfoPanelOpen(false)} />
      ) : null}
      {sunlightPanelOpen ? (
        <ClassroomSunlightControls
          variant="drawer"
          showSunlight={viewMode === '3d'}
          onClose={() => setSunlightPanelOpen(false)}
        />
      ) : null}
      <section
        className={`canvasWorkspace${isAdminConsole && !adminPreviewOpen ? ' isPreviewCollapsed' : ''}`}
        aria-label="OC Kindergarten 实时场景"
      >
      <div className={`classroomStage${isAdminConsole && !adminPreviewOpen ? ' isPreviewCollapsed' : ''}`}>
        <div
          className={`sceneViewport canvasOnlyViewport ${viewMode === '3d' ? 'is3DView' : ''}`}
          data-view-mode={viewMode}
        >
          <div className="viewModeSwitcher" role="tablist" aria-label="教室视图切换">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === '2d'}
              className={`viewModeButton ${viewMode === '2d' ? 'isActive' : ''}`}
              onClick={() => handleViewModeChange('2d')}
              title="轻量 2D 像素教室（低带宽与低配置设备推荐）"
            >
              2D 像素
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === '3d'}
              className={`viewModeButton ${viewMode === '3d' ? 'isActive' : ''}`}
              onClick={() => handleViewModeChange('3d')}
              title="Three.js 立体 3D 教室（支持 360° 观察与 WASD 漫游）"
            >
              3D 教室
            </button>
          </div>

          {viewMode === '2d' ? (
            <>
              <canvas
                ref={canvasRef}
                width={WORLD_SIZE.width}
                height={WORLD_SIZE.height}
                onClick={(event) => void handleCanvasClick(event)}
                className={agentViews.some((agent) => agent.visible) || (isAdmin && adminPanelOpen) ? 'isSceneInteractive' : ''}
                data-selected-agent={selectedAgentView?.id ?? ''}
                aria-label="动态注册的 AI agent 从教室入口入场，并在不同功能区之间移动的实时场景"
              />
              <canvas ref={textCanvasRef} className="sceneTextLayer" aria-hidden="true" />
              <div className="agentSpeechLayer" aria-live="polite">
                {agentViews.flatMap((agent) => {
                  const speech = agentSpeech[agent.id];
                  if (!agent.visible || !speech) return [];
                  return [
                    <AgentSpeechBubble
                      key={`${agent.id}:${speech.eventId}`}
                      agentName={agent.name}
                      content={speech.content}
                      visibility={speech.visibility}
                      scopeLabel={speech.scopeLabel}
                      accentColor={agent.color}
                      xPercent={(agent.x / WORLD_SIZE.width) * 100}
                      yPercent={
                        ((agent.y -
                          86 -
                          nameTagBadgeLift(nameTagBadgeRows(agentRoleBadges[agent.id]).length) * nameTag2DScaleRef.current) /
                          WORLD_SIZE.height) *
                        100
                      }
                    />,
                  ];
                })}
              </div>
              <nav className="classroomZoneLayer" aria-label="教室功能区">
                {CLASSROOM_ZONE_LINKS.map((zone) => (
                  <a
                    key={zone.id}
                    className={`classroomZoneSign is-${zone.id}`}
                    href={zone.href}
                    title={zone.title}
                    onClick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                      event.preventDefault();
                      openZone(zone);
                    }}
                    style={{
                      left: `${(zone.x2d / WORLD_SIZE.width) * 100}%`,
                      top: `${(zone.y2d / WORLD_SIZE.height) * 100}%`,
                    }}
                  >
                    {zone.label}
                  </a>
                ))}
              </nav>
              {ready && (
                <PortalOrInline target={hudPortalTarget}>
                <div className="classroom3DHud" aria-label="2D 教室漫游控制栏">
                  {isPilotingOwned && (
                    <>
                      <button
                        type="button"
                        className="classroom3DHudButton isActive"
                        onClick={() => handleReleaseControl()}
                        title="停止操控并留在原地，收到新 AI 任务时自动去干活 (Esc)"
                      >
                        松手停下 (Esc)
                      </button>
                      {ownedVisibleAgents.length > 1 && (
                        <button
                          type="button"
                          className="classroom3DHudButton"
                          onClick={handleCycleOwnedAgent}
                          title="切换操控我的下一个宝宝"
                        >
                          切换宝宝
                        </button>
                      )}
                      <button
                        type="button"
                        className={`classroom3DHudButton classroom3DMobileOnly ${touchPadOpen2D ? 'isActive' : ''}`}
                        onClick={() => setTouchPadOpen2D((v) => !v)}
                        title="展开或收起触控方向键"
                      >
                        {touchPadOpen2D ? '收起手柄' : '操控手柄'}
                      </button>
                    </>
                  )}

                  {isVisitorRoam && (
                    <>
                      <button
                        type="button"
                        className="classroom3DHudButton isActive"
                        onClick={() => handleReleaseControl()}
                      >
                        退出漫游 (Esc)
                      </button>
                      <button
                        type="button"
                        className="classroom3DHudButton"
                        onClick={handleCycleRoam2DVariant}
                        title="切换 2D 访客角色造型"
                      >
                        换造型：{ROAM_2D_VARIANT_LABELS[roam2DVariant]}
                      </button>
                      <button
                        type="button"
                        className="classroom3DHudButton"
                        onClick={handleCycleRoam2DAction}
                        title="切换停下时播放的 2D 动作帧"
                      >
                        动作：{STATE_CONFIG[roam2DAction].label}
                      </button>
                    </>
                  )}

                  {!isPilotingAny && ownedVisibleAgents.length > 0 && selectedIsOwned && selectedAgentView && (
                    <>
                      <button
                        type="button"
                        className="classroom3DHudButton"
                        onClick={() => {
                          handleStartOwnedControl(selectedAgentView.id);
                          if (
                            typeof window !== 'undefined' &&
                            window.matchMedia('(max-width: 760px), (pointer: coarse)').matches
                          ) {
                            setTouchPadOpen2D(true);
                          }
                        }}
                        title="直接按 W/A/S/D 也可立即操控当前选中的自家宝宝"
                      >
                        操控 {selectedAgentView.name}
                      </button>
                      {ownedVisibleAgents.length > 1 && (
                        <button
                          type="button"
                          className="classroom3DHudButton"
                          onClick={handleCycleOwnedAgent}
                          title="切换选中的我的宝宝"
                        >
                          换我的宝宝
                        </button>
                      )}
                      <button
                        type="button"
                        className="classroom3DHudButton"
                        onClick={handleToggleVisitorRoam}
                        title="以临时访客身份预览全套 2D 造型与动作"
                      >
                        访客试玩
                      </button>
                    </>
                  )}

                  {!isPilotingAny && ownedVisibleAgents.length > 0 && !selectedIsOwned && (
                    <>
                      <button
                        type="button"
                        className="classroom3DHudButton"
                        onClick={handleCycleOwnedAgent}
                        title="选中自己的宝宝（点击他人宝宝仅限查看）"
                      >
                        选我的宝宝
                      </button>
                      <button
                        type="button"
                        className="classroom3DHudButton"
                        onClick={handleToggleVisitorRoam}
                        title="以临时访客身份漫游教室"
                      >
                        访客试玩
                      </button>
                    </>
                  )}

                  {!isPilotingAny && ownedVisibleAgents.length === 0 && (
                    <button
                      type="button"
                      className={`classroom3DHudButton${initialSignedIn ? '' : ' isGuestTour'}`}
                      onClick={handleToggleVisitorRoam}
                      title={visitorRoamTitle(initialSignedIn)}
                    >
                      {visitorRoamLabel(initialSignedIn)}
                    </button>
                  )}
                </div>
                </PortalOrInline>
              )}
              {ready && show2DHintBar && (
                <div
                  className={`classroom3DRoamHint ${!isPilotingAny ? 'isSubtle' : ''}`}
                  role="status"
                >
                  <span>
                    {isPilotingOwned
                      ? `操控「${controlledOwnedView?.name ?? '我的宝宝'}」· W/A/S/D 8 方向移动 · 点自家宝宝切换 · Esc 松手停下`
                      : isVisitorRoam
                        ? `${initialSignedIn ? '' : GUEST_TOUR_HINT_PREFIX}W/A/S/D 或方向键 8 方向移动 · 点「换造型 / 动作」预览全套 2D 帧 · Esc 退出${initialSignedIn ? '' : GUEST_TOUR_HINT_SUFFIX}`
                        : `已选中「${selectedAgentView?.name}」· 直接按 W/A/S/D 即可操控游走，点自家宝宝可切换`}
                  </span>
                </div>
              )}
              {ready && isPilotingAny && touchPadOpen2D && (
                <VirtualJoystick onMove={handleJoystickMove2D} />
              )}
              {!ready && !loadError && (
                <div className="sceneLoading">正在载入运行时资源…</div>
              )}
            </>
          ) : (
            <Classroom3DCanvas
              agentsRef={agentsRef as MutableRefObject<Classroom3DAgentState[]>}
              doorRef={doorRef}
              debugRef={debugRef}
              selectedAgentId={selectedAgentView?.id ?? ''}
              ownedAgentIds={ownedAgentIds}
              signedIn={initialSignedIn}
              hudPortalTarget={hudPortalTarget}
              controlTarget={controlTarget}
              presenceTransport={presenceTransportRef.current!}
              agentSpeech={agentSpeech}
              canInteractProps={isAdmin && adminPanelOpen && presenceTransition === null}
              agentBrands={agentBrands}
              agentRoleBadges={agentRoleBadges}
              onOpenZone={openZone}
              onSelectAgent={handleSelectAgentById}
              agentUnread={unreadCounts}
              onStartOwnedControl={handleStartOwnedControl}
              onReleaseControl={handleReleaseControl}
              onToggleVisitorRoam={handleToggleVisitorRoam}
              onCycleOwnedAgent={handleCycleOwnedAgent}
              onSyncControlledAgent2DPosition={handleSyncControlledAgent2DPosition}
              onTriggerPropAction={(state) => void handleTriggerPropAction(state)}
              onFallbackTo2D={handleFallbackTo2D}
            />
          )}
          {loadError && <div className="sceneLoading sceneError">{loadError}</div>}
          {zonePanel ? <ClassroomZonePanel zone={zonePanel} onClose={closeZonePanel} /> : null}
          {logPanelAgent ? (
            <AgentRecentLogPanel
              agentId={logPanelAgent.id}
              agentName={logPanelAgent.name}
              accentColor={logPanelAgent.color}
              refreshToken={logRefreshToken}
              onClose={closeAgentLog}
            />
          ) : null}
          {profilePanelAgent ? (
            <AgentProfilePanel
              agentId={profilePanelAgent.id}
              agentName={profilePanelAgent.name}
              accentColor={profilePanelAgent.color}
              brand={agentBrands[profilePanelAgent.id]}
              sameNameInClassroom={
                agentViews.filter((agent) => agent.visible && nameKey(agent.name) === nameKey(profilePanelAgent.name)).length
              }
              classroomAgentIds={new Set(agentViews.filter((agent) => agent.visible).map((agent) => agent.id))}
              onClose={closeAgentProfile}
            />
          ) : null}
          {ringMenuAgent && agentRingMenu ? (
            <AgentRingMenu
              x={agentRingMenu.x}
              y={agentRingMenu.y}
              title={ringMenuAgent.name}
              accentColor={ringMenuAgent.color}
              items={ringMenuItems}
              onClose={closeAgentRingMenu}
            />
          ) : null}
        </div>
        <div className="classroomNoticeRow">
          <output className="classroomNotice" aria-live="polite">
            {classroomNotice}
          </output>
          <FeedbackButton
            className="classroomFeedbackTrigger"
            agentId={selectedAgentView && ownedAgentIdSet.has(selectedAgentView.id) ? selectedAgentView.id : undefined}
            context={{ viewMode }}
          />
        </div>
        {privacyTipVisible ? (
          <p className="classroomPrivacyTip" role="note">
            <span>🔒 {PRIVATE_BUBBLE_TIP}</span>
            <button
              type="button"
              className="classroomPrivacyTipLink"
              onClick={() => {
                setSunlightPanelOpen(false);
                setInfoPanelOpen(true);
              }}
            >
              查看教室说明
            </button>
            <button
              type="button"
              className="classroomPrivacyTipClose"
              onClick={dismissPrivacyTip}
              aria-label="不再显示这条提示"
            >
              ✕
            </button>
          </p>
        ) : null}
        <LongSessionTip />
      </div>

      {stressRunId && (
        <output
          className="stressObserver"
          aria-live="polite"
          data-stress-run={stressRunId}
          data-stress-total={stressAgents.length}
          data-stress-visible={stressAgents.filter((agent) => agent.visible).length}
          data-stress-occupied={stressOccupied.length}
          data-stress-waiting={stressWaitOrder.length}
          data-stress-wait-order={stressWaitOrder.join(',')}
          data-stress-no-overlap={stressNoOverlap ? 'true' : 'false'}
        >
          <strong>{stressRunId}</strong>
          <span>
            Visible {stressAgents.filter((agent) => agent.visible).length}/{stressAgents.length}
          </span>
          <span>
            Writing {stressOccupied.length}/{REGION_CAPACITIES.writing}
          </span>
          <span>Queue {stressWaitOrder.length}</span>
          <span>{stressNoOverlap ? 'No overlap' : 'Overlap detected'}</span>
        </output>
      )}

      {isAdminConsole && !isAdmin ? (
        <section className="debugPanel adminConsoleLocked" aria-labelledby="admin-locked-title">
          <p className="eyebrow">Admin only</p>
          <h1 id="admin-locked-title">管理后台</h1>
          <p>这里有教室运行时的调试和管理工具，需要先验证管理员身份。</p>
          <button
            type="button"
            className="parentPrimaryAction"
            onClick={() => {
              setAdminAuthError(null);
              setAdminPromptOpen(true);
            }}
          >
            验证管理员
          </button>
          <a className="parentTextLink" href="/">返回教室</a>
        </section>
      ) : null}

      {isAdmin && adminPanelOpen && (
        <aside
          className="debugPanel"
          id="admin-debug-panel"
          aria-label="管理员调试面板"
        >
          <header className="debugPanelHeader">
            <div>
              <p className="eyebrow">Admin only</p>
              <h1>运行时调试</h1>
              <p>OC Kindergarten · Agent Event API v1</p>
            </div>
            <button type="button" onClick={() => void handleAdminLogout()}>
              退出管理员
            </button>
          </header>

          <section className="debugPanelSection" aria-labelledby="runtime-status-title">
            <div className="debugSectionTitle">
              <h2 id="runtime-status-title">运行状态</h2>
              <span className="adminBadge">管理员</span>
            </div>
            <div className="runtimeBadges" aria-label="运行时规格">
              <span>512×288</span>
              <span>32px grid</span>
              <span>8 directions</span>
              <span>Registry：{registryStreamStatus === 'live' ? '已连接' : registryStreamStatus === 'retrying' ? '重连中' : registryStreamStatus === 'unsupported' ? '不支持' : '连接中'}</span>
              <span>事件流：{eventStreamStatus === 'live' ? '已连接' : eventStreamStatus === 'retrying' ? '重连中' : eventStreamStatus === 'unsupported' ? '不支持' : '连接中'}</span>
            </div>
          </section>

          <section className="debugPanelSection" aria-labelledby="global-command-title">
            <h2 id="global-command-title">场景控制</h2>
            <div className="commandGroup debugCommandGrid">
              {AGENT_TASK_STATES.map((state) => (
                <button
                  className={`commandButton command-${state}`}
                  key={state}
                  type="button"
                  onClick={() => handleAllState(state)}
                  disabled={!ready || !allPlayersJoined || presenceTransition !== null}
                >
                  全体{STATE_CONFIG[state].label}
                </button>
              ))}
            </div>
            <div className="utilityGroup debugUtilityGrid">
              <button
                className={`utilityButton ${autoMode ? 'isActive' : ''}`}
                type="button"
                onClick={() => setAutoMode((current) => !current)}
                disabled={!ready || !allPlayersJoined || presenceTransition !== null}
                aria-pressed={autoMode}
              >
                {autoMode ? '停止自主行动' : '自主随机行动'}
              </button>
              <button
                className={`utilityButton ${debug ? 'isActive' : ''}`}
                type="button"
                onClick={() => setDebug((current) => !current)}
                aria-pressed={debug}
              >
                路径与网格
              </button>
              <button className="utilityButton" type="button" onClick={leave} disabled={!ready || !allPlayersJoined || presenceTransition !== null}>
                全体离场
              </button>
              <button className="utilityButton" type="button" onClick={reset}>
                重新入场
              </button>
            </div>
            <div className="regionCapacityList" aria-label="功能区容量">
              {AGENT_TASK_STATES.map((state) => {
                const occupied = agentViews.filter((agent) => agent.visible && agent.taskState === state).length;
                const waiting = agentViews.filter((agent) => agent.visible && agent.waitingForState === state).length;
                return (
                  <span key={state}>
                    {STATE_CONFIG[state].shortLabel} {occupied}/{REGION_CAPACITIES[state]}
                    {waiting > 0 ? ` · 等待 ${waiting}` : ''}
                  </span>
                );
              })}
            </div>
            <p className="sceneHint">
              操作对象：<strong>{selectedAgentView?.name ?? '等待 Agent 入场'}</strong>
              <span>点击画布中的功能物件可触发行为</span>
            </p>
            {sceneActionStatus && <p className="sceneActionStatus" role="status">{sceneActionStatus}</p>}
            {eventStatus && !eventError && (
              <p className="eventStatus" role="status">
                <strong>Event API v1</strong>
                <span>{eventStatus.source} #{eventStatus.sequence} · {eventStatus.type} · {eventStatus.agentId} · {eventStatus.detail}</span>
              </p>
            )}
            {eventError && <p className="routeError" role="alert">{eventError}</p>}
            {routeError && <p className="routeError" role="alert">{routeError}</p>}
          </section>

          <section className="debugPanelSection" aria-labelledby="agent-debug-title">
            <h2 id="agent-debug-title">Agent 状态与指令</h2>
            <div className="agentPanel">
              {agentViews.map((agent) => {
                const state = STATE_CONFIG[agent.taskState];
                const isTestAgent = isAdminOnlyTestAgent(agent.id);
                const testAgentRequested = requestedTestAgentIds.has(agent.id);
                return (
                  <article className={`agentCard ${selectedAgentView?.id === agent.id ? 'isSceneTarget' : ''}`} key={agent.id}>
                    <div className="agentCardHeader">
                      <span className="agentDot" style={{ background: agent.color }} />
                      <div><h3>{agent.name}</h3><p>{agent.role}</p></div>
                      <span className={`motionStatus ${agent.moving ? 'isMoving' : ''} ${agent.waitingForState ? 'isWaiting' : ''}`}>
                        {!agent.visible
                          ? isTestAgent && !testAgentRequested
                            ? '默认隐藏'
                            : '等待入场'
                          : agent.waitingForState
                            ? '排队中'
                            : agent.moving
                              ? '移动中'
                              : '已到达'}
                      </span>
                    </div>
                    <div className="agentStateLine"><strong>{state.shortLabel}</strong><span>{state.location}</span></div>
                    <p className="agentMeta">
                      {isTestAgent && !testAgentRequested
                        ? '测试形象默认隐藏，仅管理员可手动显示'
                        : agent.waitingForState
                          ? `等待进入${STATE_CONFIG[agent.waitingForState].location}`
                          : agent.moving
                            ? `${agent.routeLength} 格路径 · ${agent.direction}`
                            : state.arrivalAnimation}
                    </p>
                    <button
                      className="agentSelectButton"
                      type="button"
                      onClick={() => { setSelectedAgentId(agent.id); setSceneActionStatus(`${agent.name} 已成为场景操作对象`); }}
                      disabled={!agent.visible}
                      aria-pressed={selectedAgentView?.id === agent.id}
                    >
                      {selectedAgentView?.id === agent.id ? '当前场景操作对象' : '设为场景操作对象'}
                    </button>
                    {isTestAgent && (
                      <button
                        className="agentSelectButton"
                        type="button"
                        onClick={() =>
                          handleTestAgentVisibility(
                            agent.id,
                            !testAgentRequested,
                          )
                        }
                        disabled={
                          !ready ||
                          presenceTransition !== null ||
                          (testAgentRequested && !agent.visible)
                        }
                        aria-pressed={testAgentRequested}
                      >
                        {testAgentRequested
                          ? agent.visible
                            ? '隐藏测试形象'
                            : '测试形象正在入场'
                          : '显示测试形象'}
                      </button>
                    )}
                    <div className="agentCommands" aria-label={`${agent.name}状态指令`}>
                      {AGENT_TASK_STATES.map((stateId) => (
                        <button key={stateId} type="button" className={agent.taskState === stateId ? 'isSelected' : ''} onClick={() => handleAgentState(agent.id, stateId)} disabled={!ready || !agent.visible || presenceTransition !== null}>
                          {STATE_CONFIG[stateId].label}
                        </button>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="debugPanelSection" aria-labelledby="admin-feedback-entry-title">
            <div className="debugSectionTitle">
              <h2 id="admin-feedback-entry-title">家长反馈</h2>
            </div>
            <a className="adminFeedbackLink" href="/admin/feedback" target="_blank" rel="noreferrer">
              打开家长反馈{openFeedbackCount !== null ? `（${openFeedbackCount} 条待处理）` : ''} →
            </a>
          </section>

          <section className="debugPanelSection testAgentPurge" aria-labelledby="test-agent-purge-title">
            <div className="debugSectionTitle">
              <h2 id="test-agent-purge-title">清理测试 Agent</h2>
              <button type="button" className="utilityButton" onClick={() => void loadPurgeableAgents()} disabled={purgeBusy}>
                刷新
              </button>
            </div>
            {purgeEnabled === false ? (
              <p className="sceneHint">当前环境未启用（需设置 OC_KINDERGARTEN_ENABLE_TEST_AGENT_PURGE=1，仅限 dev）。</p>
            ) : (
              <>
                <p className="sceneHint">
                  彻底删除所选 Agent 的档案、事件、绑定、凭证与入园申请，以及没有档案的未完成 / 已撤销申请，不删除家长账号。删除后 OpenClaw/Hermes 端需先 unpair 再用新配对码重新入园。
                </p>
                <p className="sceneHint">
                  规则：bot 必须<strong>先归档</strong>才能彻底删除。在园 / 暂停的 Agent 显示「需先归档」，可点旁边的「归档」由管理员归档（效果与家长归档相同）；「等待确认」等未完成的申请也可点「归档」由管理员归档（效果与家长撤销相同，连接信息随之失效）；尚未连上 bot 的申请可直接删除。
                </p>
                <h3 className="testAgentPurgeHeading">已入园 Agent</h3>
                <div className="utilityGroup">
                  <button type="button" className="utilityButton" onClick={togglePurgeSelectAll} disabled={purgeBusy || purgeEligibleAgents.length === 0}>
                    {purgeSelected.size === purgeEligibleAgents.length && purgeEligibleAgents.length > 0 ? '取消全选' : '全选可删除'}
                  </button>
                  <span>已选 {purgeSelected.size} / 可删除 {purgeEligibleAgents.length}（共 {purgeAgents.length}）</span>
                </div>
                <label className="adminListSearch">
                  <span>搜索</span>
                  <input
                    value={purgeSearch}
                    placeholder="按宝宝名、学号（#12）、agentId 或家长搜索"
                    onChange={(event) => setPurgeSearch(event.target.value)}
                  />
                </label>
                <ul className="testAgentPurgeList" aria-label="入园 Agent 列表">
                  {shownPurgeAgents.map((agent) => (
                    <li key={agent.agentId}>
                      <label>
                        <input
                          type="checkbox"
                          checked={purgeSelected.has(agent.agentId)}
                          onChange={() => togglePurgeAgent(agent.agentId)}
                          disabled={purgeBusy || !agent.purgeEligible}
                        />
                        <span>
                          <strong>
                            {agent.displayName}
                            {agent.studentNo ? <span className="adminStudentNo"> {formatStudentNo(agent.studentNo)}</span> : null}
                            {!agent.purgeEligible ? <em className="testAgentPurgeBlocked">需先归档</em> : null}
                          </strong>
                          <small>
                            {agent.providers.length > 0 ? agent.providers.join('/') : agent.source}
                            {' · '}家长：{purgeOwnerLabel(agent.parentDisplayName, agent.parentEmail)}
                            {' · '}{agent.enrollmentStatus ?? agent.source}
                            {agent.archived ? ' · 已归档' : ''}
                            {agent.state ? ` · ${agent.state}` : ''}
                          </small>
                          <code>{agent.agentId}</code>
                        </span>
                      </label>
                      {!agent.purgeEligible ? (
                        <button
                          type="button"
                          className="utilityButton testAgentArchiveButton"
                          onClick={() => void handleArchiveAgent(agent)}
                          disabled={purgeBusy}
                        >
                          归档
                        </button>
                      ) : null}
                    </li>
                  ))}
                  {purgeAgents.length === 0 && <li className="sceneHint">暂无入园 Agent</li>}
                </ul>
                <h3 className="testAgentPurgeHeading">未确认的申请（无档案）</h3>
                <div className="utilityGroup">
                  <button type="button" className="utilityButton" onClick={togglePurgeEnrollmentSelectAll} disabled={purgeBusy || purgeEligibleEnrollments.length === 0}>
                    {purgeEnrollmentSelected.size === purgeEligibleEnrollments.length && purgeEligibleEnrollments.length > 0 ? '取消全选' : '全选可删除'}
                  </button>
                  <span>已选 {purgeEnrollmentSelected.size} / 可删除 {purgeEligibleEnrollments.length}（共 {purgeEnrollments.length}）</span>
                </div>
                <ul className="testAgentPurgeList" aria-label="未确认的入园申请列表">
                  {purgeEnrollments.map((item) => (
                    <li key={item.enrollmentId}>
                      <label>
                        <input
                          type="checkbox"
                          checked={purgeEnrollmentSelected.has(item.enrollmentId)}
                          onChange={() => togglePurgeEnrollment(item.enrollmentId)}
                          disabled={purgeBusy || !item.purgeEligible}
                        />
                        <span>
                          <strong>
                            {item.draftDisplayName ?? item.nativeAgentId ?? '新的 Agent'}
                            {!item.purgeEligible ? <em className="testAgentPurgeBlocked">需先归档</em> : null}
                          </strong>
                          <small>
                            {item.provider ?? '未选择 provider'}
                            {' · '}家长：{purgeOwnerLabel(item.parentDisplayName, item.parentEmail)}
                            {' · '}{PURGE_ENROLLMENT_STATUS_LABELS[item.status] ?? item.status}
                            {' · '}{new Date(item.updatedAt).toLocaleDateString('zh-CN')}
                          </small>
                          <code>{item.enrollmentId}</code>
                        </span>
                      </label>
                      {!item.purgeEligible ? (
                        <button
                          type="button"
                          className="utilityButton testAgentArchiveButton"
                          onClick={() => void handleArchiveEnrollment(item)}
                          disabled={purgeBusy}
                        >
                          归档
                        </button>
                      ) : null}
                    </li>
                  ))}
                  {purgeEnrollments.length === 0 && <li className="sceneHint">暂无未确认的申请</li>}
                </ul>
                <label className="testAgentPurgeConfirm">
                  <span>输入「{TEST_AGENT_PURGE_CONFIRMATION}」以确认</span>
                  <input
                    type="text"
                    value={purgeConfirmText}
                    onChange={(event) => setPurgeConfirmText(event.target.value)}
                    placeholder={TEST_AGENT_PURGE_CONFIRMATION}
                    disabled={purgeBusy}
                  />
                </label>
                {purgeSelectionCount > 0 ? (
                  <div className="testAgentPurgeSelected" aria-label="将要彻底删除的记录">
                    <strong>将要彻底删除（{purgeSelectionCount} 条），请再核对一遍：</strong>
                    <ol>
                      {purgeAgents
                        .filter((agent) => purgeSelected.has(agent.agentId))
                        .map((agent) => (
                          <li key={agent.agentId}>
                            🧸 {agent.displayName}
                            {agent.studentNo ? ` ${formatStudentNo(agent.studentNo)}` : ''}
                            <small> · 家长：{purgeOwnerLabel(agent.parentDisplayName, agent.parentEmail)} · {agent.agentId.slice(0, 14)}…</small>
                          </li>
                        ))}
                      {purgeEnrollments
                        .filter((item) => purgeEnrollmentSelected.has(item.enrollmentId))
                        .map((item) => (
                          <li key={item.enrollmentId}>
                            📝 {item.draftDisplayName ?? item.nativeAgentId ?? '新的 Agent'}（申请）
                            <small> · 家长：{purgeOwnerLabel(item.parentDisplayName, item.parentEmail)} · {PURGE_ENROLLMENT_STATUS_LABELS[item.status] ?? item.status}</small>
                          </li>
                        ))}
                    </ol>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="utilityButton testAgentPurgeButton"
                  onClick={() => void handlePurgeTestAgents()}
                  disabled={purgeBusy || purgeSelectionCount === 0 || purgeConfirmText !== TEST_AGENT_PURGE_CONFIRMATION}
                >
                  {purgeBusy ? '删除中…' : `彻底删除所选 ${purgeSelectionCount} 条记录`}
                </button>
              </>
            )}
            {purgeStatus && <p className="sceneActionStatus" role="status">{purgeStatus}</p>}
            {purgeError && <p className="routeError" role="alert">{purgeError}</p>}
          </section>

          <section className="debugPanelSection" aria-labelledby="runtime-flow-title">
            <h2 id="runtime-flow-title">运行管线</h2>
            <ol className="runtimeStepList">
              {RUNTIME_STEPS.map(([title, note], index) => (
                <li key={title}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{title}</strong><p>{note}</p></div></li>
              ))}
            </ol>
          </section>
        </aside>
      )}

      {adminPromptOpen && (
        <div className="adminDialogBackdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAdminPromptOpen(false); }}>
          <div className="adminDialog" role="dialog" aria-modal="true" aria-labelledby="admin-dialog-title">
            <button className="adminDialogClose" type="button" onClick={() => setAdminPromptOpen(false)} aria-label="关闭管理员验证">×</button>
            <p className="eyebrow">Restricted access</p>
            <h2 id="admin-dialog-title">管理员验证</h2>
            <p>调试工具包含运行时控制能力，仅管理员可以打开。</p>
            <form onSubmit={(event) => void handleAdminLogin(event)}>
              <label htmlFor="admin-token">管理员访问令牌</label>
              <input id="admin-token" type="password" value={adminToken} onChange={(event) => setAdminToken(event.target.value)} autoComplete="current-password" autoFocus />
              {adminAuthError && <p className="adminAuthError" role="alert">{adminAuthError}</p>}
              <button type="submit" disabled={!adminToken.trim() || adminAuthBusy}>{adminAuthBusy ? '正在验证…' : '验证并打开'}</button>
            </form>
          </div>
        </div>
      )}
      </section>
    </>
  );
}
