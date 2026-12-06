import type { AgentCharacterVariant } from './agent-registry-contract';
import type { AgentTaskState, Direction } from './classroom-runtime';

export type MovementGait = 'walk' | 'hop';

export const MOVEMENT_GAIT_LABELS: Record<MovementGait, string> = {
  walk: '平走',
  hop: '蹦跳',
};

export function defaultMovementGaitForVariant(
  variant: AgentCharacterVariant,
): MovementGait {
  return variant === 'rabbit' ? 'hop' : 'walk';
}

export function resolveAgentMovementGait(
  agentId: string,
  variant: AgentCharacterVariant,
  overrides: Readonly<Record<string, MovementGait>>,
): MovementGait {
  const override = overrides[agentId];
  if (override === 'walk' || override === 'hop') return override;
  return defaultMovementGaitForVariant(variant);
}

export function toggleMovementGait(current: MovementGait): MovementGait {
  return current === 'hop' ? 'walk' : 'hop';
}

/**
 * Classroom Avatar Control & Presence Transport Contract
 *
 * Today: `local` mode drives the owner's selected baby (or guest visitor)
 * strictly inside the local browser session without mutating AI task state.
 *
 * Future MMORPG Social Mode extension seam:
 * Implement `AvatarPresenceTransport` backed by a real-time room channel
 * (WebSocket / SSE) and toggle `mode` to `'social'` so nearby owners can
 * broadcast and interpolate live walking/jumping poses across viewers.
 */
export type AvatarControlMode = 'local' | 'social';

export type AvatarControlTarget =
  | { kind: 'none' }
  | { kind: 'owned-agent'; agentId: string }
  | { kind: 'visitor' };

export const CONTROL_TARGET_NONE: AvatarControlTarget = { kind: 'none' };

export interface AvatarPoseSnapshot {
  agentId: string;
  mode: AvatarControlMode;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  grounded: boolean;
  moving: boolean;
  gait?: MovementGait;
  direction: Direction;
  action: AgentTaskState;
  updatedAt: number;
}

export type RemotePosesListener = (
  poses: ReadonlyMap<string, AvatarPoseSnapshot>,
) => void;

export interface AvatarPresenceTransport {
  readonly mode: AvatarControlMode;
  readonly supportsSocialBroadcast: boolean;
  publishLocalPose(pose: AvatarPoseSnapshot): void;
  clearLocalPose(agentId: string): void;
  getLocalPose(agentId: string): AvatarPoseSnapshot | null;
  getRemotePoses(): ReadonlyMap<string, AvatarPoseSnapshot>;
  subscribeRemotePoses(listener: RemotePosesListener): () => void;
  dispose(): void;
}

export function createLocalAvatarPresenceTransport(): AvatarPresenceTransport {
  const localPoses = new Map<string, AvatarPoseSnapshot>();
  const emptyRemotePoses = new Map<string, AvatarPoseSnapshot>();

  return {
    mode: 'local',
    supportsSocialBroadcast: false,
    publishLocalPose(pose: AvatarPoseSnapshot) {
      localPoses.set(pose.agentId, { ...pose, mode: 'local' });
    },
    clearLocalPose(agentId: string) {
      localPoses.delete(agentId);
    },
    getLocalPose(agentId: string) {
      return localPoses.get(agentId) ?? null;
    },
    getRemotePoses() {
      return emptyRemotePoses;
    },
    subscribeRemotePoses() {
      return () => {};
    },
    dispose() {
      localPoses.clear();
    },
  };
}

export function isOwnedAgent(
  agentId: string | null | undefined,
  ownedAgentIds: ReadonlySet<string>,
): boolean {
  return Boolean(agentId && ownedAgentIds.has(agentId));
}

export function canTakeOverAgent(
  agentId: string | null | undefined,
  visible: boolean,
  ownedAgentIds: ReadonlySet<string>,
): boolean {
  return visible && isOwnedAgent(agentId, ownedAgentIds);
}

export function getControlledOwnedAgentId(
  target: AvatarControlTarget,
): string | null {
  return target.kind === 'owned-agent' ? target.agentId : null;
}

export function pickDefaultSelectedAgentId(
  visibleAgentIds: readonly string[],
  ownedAgentIds: ReadonlySet<string>,
  currentSelectedId: string,
  preferredAgentId?: string | null,
): string {
  if (preferredAgentId && visibleAgentIds.includes(preferredAgentId)) {
    return preferredAgentId;
  }
  if (currentSelectedId && visibleAgentIds.includes(currentSelectedId)) {
    return currentSelectedId;
  }
  const firstOwned = visibleAgentIds.find((id) => ownedAgentIds.has(id));
  if (firstOwned) return firstOwned;
  return visibleAgentIds[0] ?? '';
}

export function cycleOwnedAgentId(
  ownedVisibleAgentIds: readonly string[],
  currentAgentId: string | null | undefined,
): string | null {
  if (ownedVisibleAgentIds.length === 0) return null;
  if (!currentAgentId) return ownedVisibleAgentIds[0];
  const idx = ownedVisibleAgentIds.indexOf(currentAgentId);
  if (idx < 0) return ownedVisibleAgentIds[0];
  return ownedVisibleAgentIds[(idx + 1) % ownedVisibleAgentIds.length];
}

type AgentRuntimeEventType = 'agent.state' | 'agent.presence' | 'agent.message' | 'agent.interaction' | 'agent.flavor';

export interface ClassroomEventReleaseCheck {
  type: AgentRuntimeEventType;
  agentId: string;
  action?: 'enter' | 'leave';
}

/**
 * Live AI state transitions (or leave presence events) automatically hand
 * control back to the AI runtime so the baby smoothly walks to its new station.
 * Initial snapshots and speech messages do NOT interrupt manual control.
 */
export function shouldAutoReleaseOnEvent(
  target: AvatarControlTarget,
  event: ClassroomEventReleaseCheck,
  immediate: boolean,
): boolean {
  if (immediate || target.kind !== 'owned-agent') return false;
  if (target.agentId !== event.agentId) return false;
  if (event.type === 'agent.state') return true;
  if (event.type === 'agent.presence' && event.action === 'leave') return true;
  return false;
}

export type ControlDirectionKey = 'w' | 'a' | 's' | 'd' | 'space';

export type KeyboardControlAction =
  | { type: 'ignore' }
  | { type: 'release' }
  | { type: 'recenter' }
  | { type: 'toggle-gait' }
  | { type: 'move'; key: ControlDirectionKey; autoTakeOverAgentId: string | null };

export interface KeyboardControlContext {
  code: string;
  controlTarget: AvatarControlTarget;
  selectedOwnedAgentId: string | null;
  allowJump: boolean;
  allowRecenter: boolean;
  allowGaitToggle?: boolean;
  isEditableTarget: boolean;
}

/**
 * Resolves a keydown event cleanly:
 * - Never intercepts when focused inside inputs/textareas/contenteditable.
 * - While NOT actively piloting: ONLY W/A/S/D triggers instant takeover of the
 *   currently selected owned baby. Space & Arrow keys are left untouched so
 *   normal page scrolling is never hijacked.
 * - While actively piloting: W/A/S/D, Arrow keys, Space (in 3D), Esc, and F
 *   (in 3D) are handled cleanly.
 */
export function resolveKeyboardControlAction(
  ctx: KeyboardControlContext,
): KeyboardControlAction {
  if (ctx.isEditableTarget) return { type: 'ignore' };

  const isPiloting = ctx.controlTarget.kind !== 'none';

  if (isPiloting) {
    if (ctx.code === 'Escape') return { type: 'release' };
    if (ctx.code === 'KeyF' && ctx.allowRecenter) return { type: 'recenter' };
    if (
      ctx.allowGaitToggle &&
      (ctx.code === 'ShiftLeft' || ctx.code === 'ShiftRight')
    ) {
      return { type: 'toggle-gait' };
    }

    switch (ctx.code) {
      case 'KeyW':
      case 'ArrowUp':
        return { type: 'move', key: 'w', autoTakeOverAgentId: null };
      case 'KeyS':
      case 'ArrowDown':
        return { type: 'move', key: 's', autoTakeOverAgentId: null };
      case 'KeyA':
      case 'ArrowLeft':
        return { type: 'move', key: 'a', autoTakeOverAgentId: null };
      case 'KeyD':
      case 'ArrowRight':
        return { type: 'move', key: 'd', autoTakeOverAgentId: null };
      case 'Space':
        return ctx.allowJump
          ? { type: 'move', key: 'space', autoTakeOverAgentId: null }
          : { type: 'ignore' };
      default:
        return { type: 'ignore' };
    }
  }

  // Idle state: only WASD on a selected owned baby triggers seamless takeover
  if (!ctx.selectedOwnedAgentId) return { type: 'ignore' };

  switch (ctx.code) {
    case 'KeyW':
      return {
        type: 'move',
        key: 'w',
        autoTakeOverAgentId: ctx.selectedOwnedAgentId,
      };
    case 'KeyS':
      return {
        type: 'move',
        key: 's',
        autoTakeOverAgentId: ctx.selectedOwnedAgentId,
      };
    case 'KeyA':
      return {
        type: 'move',
        key: 'a',
        autoTakeOverAgentId: ctx.selectedOwnedAgentId,
      };
    case 'KeyD':
      return {
        type: 'move',
        key: 'd',
        autoTakeOverAgentId: ctx.selectedOwnedAgentId,
      };
    default:
      return { type: 'ignore' };
  }
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(el.isContentEditable)
  );
}
