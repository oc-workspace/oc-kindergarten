'use client';

import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  AGENT_ACTION_LOCATIONS,
  agentActionNotice,
} from '@/lib/agent-action-notice';
import type {
  AgentAppearancePreset,
  AgentCharacterVariant,
} from '@/lib/agent-registry-contract';
import {
  buildBatchLeaveInstructions,
  buildLeaveInstructions,
  providerLabel,
} from '@/lib/agent-provider-catalog';
import type { AgentProvider } from '@/lib/provider-binding-contract';
import {
  PARENT_LANGUAGE_OPTIONS,
  PARENT_TIMEZONE_OPTIONS,
  parentLanguageLabel,
  parentLanguageValue,
  parentTimezoneLabel,
  parentTimezoneValue,
} from '@/lib/parent-profile-options';
import AgentAppearancePicker, {
  appearancePresetLabelForVariant,
} from './AgentAppearancePicker';
import AgentActivityTimeline from './AgentActivityTimeline';
import AgentMomentLibrary from './AgentMomentLibrary';
import AgentShareSettings from './AgentShareSettings';
import AgentOwnerVisibilityToggle from './AgentOwnerVisibilityToggle';
import AgentClientAppSelect from './AgentClientAppSelect';
import BabyRoleSelect, { babyGroupChange } from './BabyRoleSelect';
import DisplayNameCheckHint from './DisplayNameCheckHint';
import FamilyInteractionSettings from './FamilyInteractionSettings';
import { formatStudentNo } from '@/lib/name-rules';
import { babyTierFor, characterLock, useMembership } from './useMembership';
import CasdoorSignInButton from './CasdoorSignInButton';
import MyFeedbackList from './MyFeedbackList';
import ClassroomSunlightControls from './ClassroomSunlightControls';
import ClassroomBubbleToggle from './ClassroomBubbleToggle';
import FamilyBetaMigrationSection from './FamilyBetaMigrationSection';
import AgentLearningSection from './AgentLearningSection';
import { notifyError, notifySuccess, notifyWarning } from '@/components/ActionToast';
import { copyTextToClipboard } from '@/lib/clipboard';

type EnrollmentStatus =
  | 'draft'
  | 'awaiting_pairing'
  | 'pending_parent_confirmation'
  | 'active'
  | 'suspended'
  | 'archived';

type AgentAction =
  | 'idle'
  | 'writing'
  | 'researching'
  | 'executing'
  | 'syncing'
  | 'error';

type CharacterVariant = AgentCharacterVariant;

interface ParentProfile {
  id: string;
  email?: string;
  displayName: string;
  /** 昵称撞名被自动改过时，原来的名字 */
  autoRenamedFrom?: string;
  avatarUrl?: string;
  timezone?: string;
  language?: string;
}

interface ParentProfileDraft {
  displayName: string;
  avatarUrl: string;
  timezone: string;
  language: string;
}

interface EnrollmentAgent {
  agentId: string;
  displayName: string;
  /** 入园学号 */
  studentNo?: number;
  characterVariant: CharacterVariant;
  appearancePreset?: AgentAppearancePreset;
  role?: string;
  personalitySummary?: string;
  capabilities?: string[];
  color?: string;
}

interface AgentProfileDraft {
  displayName: string;
  role: string;
  /** 「角色/职责」下拉框选的宝宝分组；没动过为 undefined */
  babyGroupKey?: string;
  personalitySummary: string;
  capabilities: string;
  characterVariant: CharacterVariant;
  appearancePreset: AgentAppearancePreset;
  color: string;
}

interface Enrollment {
  id: string;
  status: EnrollmentStatus;
  provider?: AgentProvider;
  runtimeInstanceId?: string;
  nativeAgentId?: string;
  pairingExpired?: boolean;
  ownerVisible?: boolean;
  clientApp?: string;
  updatedAt: string;
  agent?: EnrollmentAgent;
}

type DashboardState =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'ready'; parent: ParentProfile; enrollments: Enrollment[] }
  | { kind: 'error'; message: string };

const ACTIONS: readonly { id: AgentAction; label: string; location: string }[] = [
  { id: 'idle', label: '休息', location: AGENT_ACTION_LOCATIONS.idle },
  { id: 'writing', label: '写画', location: AGENT_ACTION_LOCATIONS.writing },
  { id: 'researching', label: '阅读', location: AGENT_ACTION_LOCATIONS.researching },
  { id: 'executing', label: '手工', location: AGENT_ACTION_LOCATIONS.executing },
  { id: 'syncing', label: '交流', location: AGENT_ACTION_LOCATIONS.syncing },
  { id: 'error', label: '检查', location: AGENT_ACTION_LOCATIONS.error },
] as const;

const STATUS_LABELS: Record<EnrollmentStatus, string> = {
  draft: '待生成配对码',
  awaiting_pairing: '等待配对',
  pending_parent_confirmation: '等待确认',
  active: '在园',
  suspended: '已暂停',
  archived: '已归档',
};

const VARIANT_LABELS: Record<EnrollmentAgent['characterVariant'], string> = {
  boy: '男孩角色',
  girl: '女孩角色',
  genderless: '无性别角色',
  rabbit: '毛绒小兔子',
};

function requestId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `family-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function profileDraftFor(agent: EnrollmentAgent): AgentProfileDraft {
  return {
    displayName: agent.displayName,
    role: agent.role ?? '',
    personalitySummary: agent.personalitySummary ?? '',
    capabilities: agent.capabilities?.join(', ') ?? '',
    characterVariant: agent.characterVariant,
    appearancePreset: agent.appearancePreset ?? 'classic',
    color: agent.color ?? '#297db6',
  };
}

function parentProfileDraftFor(parent: ParentProfile): ParentProfileDraft {
  return {
    displayName: parent.displayName,
    avatarUrl: parent.avatarUrl ?? '',
    timezone: parentTimezoneValue(parent.timezone),
    language: parentLanguageValue(parent.language),
  };
}

export default function FamilyDashboard() {
  const membership = useMembership();
  // 宝宝卡片默认收起，只显示名字、状态和角色；点开再看详细信息和各种设置
  const [expandedAgentIds, setExpandedAgentIds] = useState<Record<string, boolean>>({});
  const toggleAgentCard = (enrollmentId: string) =>
    setExpandedAgentIds((current) => ({ ...current, [enrollmentId]: !current[enrollmentId] }));
  const [state, setState] = useState<DashboardState>({ kind: 'loading' });
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** 成功提示：写进页面提示区，同时在屏幕底部弹出。 */
  const announce = (message: string) => {
    setNotice(message);
    notifySuccess(message);
  };
  /** 家长可以自己处理的提醒。 */
  const warn = (message: string) => {
    setNotice(message);
    notifyWarning(message);
  };
  const [pageOrigin, setPageOrigin] = useState('');
  const [copiedLeaveId, setCopiedLeaveId] = useState<string | null>(null);

  useEffect(() => {
    setPageOrigin(window.location.origin);
  }, []);

  const copyLeaveMessage = async (enrollmentId: string, text: string) => {
    if (await copyTextToClipboard(text)) {
      setCopiedLeaveId(enrollmentId);
      notifySuccess('转学/毕业消息已复制，发给你的 AI 就行。');
      window.setTimeout(
        () => setCopiedLeaveId((current) => (current === enrollmentId ? null : current)),
        2000,
      );
    } else {
      setNotice('无法自动复制，请手动选中转学/毕业消息复制。');
      notifyWarning('转学/毕业消息没能自动复制（浏览器不允许），请手动选中文字复制。');
    }
  };
  const [lastActions, setLastActions] = useState<Record<string, AgentAction>>({});
  const [activityRefreshes, setActivityRefreshes] = useState<
    Record<string, number>
  >({});
  const [momentRefreshes, setMomentRefreshes] = useState<
    Record<string, number>
  >({});
  const [editingEnrollmentId, setEditingEnrollmentId] = useState<string | null>(
    null,
  );
  const [profileDrafts, setProfileDrafts] = useState<
    Record<string, AgentProfileDraft>
  >({});
  const [editingParentProfile, setEditingParentProfile] = useState(false);
  const [parentProfileDraft, setParentProfileDraft] =
    useState<ParentProfileDraft | null>(null);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const [profileResponse, enrollmentsResponse] = await Promise.all([
        fetch('/api/me', { cache: 'no-store' }),
        fetch('/api/enrollments', { cache: 'no-store' }),
      ]);
      if (profileResponse.status === 401 || enrollmentsResponse.status === 401) {
        setState({ kind: 'signed-out' });
        return;
      }
      const profileBody = (await profileResponse.json()) as {
        parent?: ParentProfile;
        error?: string;
      };
      const enrollmentBody = (await enrollmentsResponse.json()) as {
        enrollments?: Enrollment[];
        error?: string;
      };
      if (!profileResponse.ok || !profileBody.parent) {
        throw new Error(profileBody.error ?? '无法读取主人资料');
      }
      if (!enrollmentsResponse.ok || !enrollmentBody.enrollments) {
        throw new Error(enrollmentBody.error ?? '无法读取家庭 Agent');
      }
      setState({
        kind: 'ready',
        parent: profileBody.parent,
        enrollments: enrollmentBody.enrollments,
      });
    } catch (error) {
      setState({
        kind: 'error',
        message: notifyError(error, '家庭页载入失败'),
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => {
    const enrollments = state.kind === 'ready' ? state.enrollments : [];
    return {
      managed: enrollments.filter(
        (item) => item.status === 'active' || item.status === 'suspended',
      ),
      pending: enrollments.filter(
        (item) =>
          item.status === 'draft' ||
          item.status === 'awaiting_pairing' ||
          item.status === 'pending_parent_confirmation',
      ),
      archived: enrollments.filter((item) => item.status === 'archived'),
    };
  }, [state]);

  const replaceEnrollment = (next: Enrollment) => {
    setState((current) =>
      current.kind !== 'ready'
        ? current
        : {
            ...current,
            enrollments: current.enrollments.map((item) =>
              item.id === next.id ? next : item,
            ),
          },
    );
  };

  const refreshAgentMoments = (enrollmentId: string) => {
    setMomentRefreshes((current) => ({
      ...current,
      [enrollmentId]: (current[enrollmentId] ?? 0) + 1,
    }));
    setActivityRefreshes((current) => ({
      ...current,
      [enrollmentId]: (current[enrollmentId] ?? 0) + 1,
    }));
  };

  const removeEnrollment = (enrollmentId: string) => {
    setState((current) =>
      current.kind !== 'ready'
        ? current
        : {
            ...current,
            enrollments: current.enrollments.filter(
              (item) => item.id !== enrollmentId,
            ),
          },
    );
  };

  const toggleParentProfileEditor = () => {
    if (editingParentProfile) {
      setEditingParentProfile(false);
      return;
    }
    if (state.kind !== 'ready') return;
    setParentProfileDraft(parentProfileDraftFor(state.parent));
    setEditingParentProfile(true);
    setNotice(null);
  };

  const updateParentProfileDraft = (patch: Partial<ParentProfileDraft>) => {
    setParentProfileDraft((current) =>
      current ? { ...current, ...patch } : current,
    );
  };

  const saveParentProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!parentProfileDraft?.displayName.trim()) {
      warn('主人展示名不能为空。');
      return;
    }

    setBusyKey('parent:profile');
    setNotice(null);
    try {
      const response = await fetch('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: parentProfileDraft.displayName,
          avatarUrl: parentProfileDraft.avatarUrl || null,
          timezone: parentProfileDraft.timezone || null,
          language: parentProfileDraft.language || null,
        }),
      });
      const body = (await response.json()) as {
        parent?: ParentProfile;
        error?: string;
      };
      if (!response.ok || !body.parent) {
        throw new Error(body.error ?? '无法更新主人资料');
      }
      setState((current) =>
        current.kind === 'ready'
          ? { ...current, parent: body.parent! }
          : current,
      );
      setParentProfileDraft(parentProfileDraftFor(body.parent));
      setEditingParentProfile(false);
      announce('主人资料已更新。');
    } catch (error) {
      setNotice(notifyError(error, '无法更新主人资料'));
    } finally {
      setBusyKey(null);
    }
  };

  const changeLifecycle = async (
    enrollment: Enrollment,
    action: 'suspend' | 'resume' | 'archive' | 'restore',
    confirmArchive = true,
  ) => {
    if (
      action === 'archive' &&
      confirmArchive &&
      !window.confirm(
        enrollment.agent
          ? '归档这个 Agent？归档后它会离开教室并停止接收事件，你之后可以从已归档列表恢复。\n\n小提示：从已归档列表恢复时，宝宝的角色/职责和年级（例如「🎒 上学 · 中班」「🧑‍🏫 小助教 · 初级」）会保留；如果彻底删除后重新入园，就会从默认的「🎒 上学 · 托班」重新开始。'
          : '撤销这个入园申请？此操作不可撤销。',
      )
    ) {
      return;
    }
    const key = `${enrollment.id}:${action}`;
    setBusyKey(key);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/enrollments/${encodeURIComponent(enrollment.id)}/${action}`,
        { method: 'POST' },
      );
      const body = (await response.json()) as {
        enrollment?: Enrollment;
        error?: string;
      };
      if (!response.ok || !body.enrollment) {
        throw new Error(body.error ?? '无法更新 Agent 状态');
      }
      replaceEnrollment(body.enrollment);
      announce(
        action === 'suspend'
          ? 'Agent 已暂停。'
          : action === 'resume'
            ? 'Agent 已恢复，下一条运行事件会让它重新入场。'
            : action === 'restore'
              ? 'Agent 已恢复到暂停状态，请确认后再恢复入园。'
              : enrollment.agent
                ? 'Agent 已归档，可从已归档列表恢复。如需清理你电脑上的配对，可在已归档列表里点「清理本机配对」。'
                : '入园申请已撤销。如需清理你电脑上的配对，可在已归档列表里点「清理本机配对」。',
      );
    } catch (error) {
      setNotice(notifyError(error, '无法更新 Agent 状态'));
    } finally {
      setBusyKey(null);
    }
  };

  const cancelPendingEnrollment = async (enrollment: Enrollment) => {
    if (!window.confirm('撤销这个入园申请？此操作不可撤销。')) return;

    if (enrollment.status === 'pending_parent_confirmation') {
      await changeLifecycle(enrollment, 'archive', false);
      return;
    }

    const key = `${enrollment.id}:delete`;
    setBusyKey(key);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/enrollments/${encodeURIComponent(enrollment.id)}`,
        { method: 'DELETE' },
      );
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(body.error ?? '无法撤销入园申请');
      }
      removeEnrollment(enrollment.id);
      announce('入园申请已删除。');
    } catch (error) {
      setNotice(notifyError(error, '无法撤销入园申请'));
    } finally {
      setBusyKey(null);
    }
  };

  const issueAction = async (enrollment: Enrollment, action: AgentAction) => {
    if (!enrollment.agent) return;
    const key = `${enrollment.id}:action:${action}`;
    setBusyKey(key);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/agents/${encodeURIComponent(enrollment.agent.agentId)}/actions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            schemaVersion: 1,
            action,
            requestId: requestId(),
          }),
        },
      );
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? '行为指令发送失败');
      setLastActions((current) => ({
        ...current,
        [enrollment.agent!.agentId]: action,
      }));
      setActivityRefreshes((current) => ({
        ...current,
        [enrollment.id]: (current[enrollment.id] ?? 0) + 1,
      }));
      announce(agentActionNotice(enrollment.agent.displayName, action));
    } catch (error) {
      setNotice(notifyError(error, '行为指令发送失败'));
    } finally {
      setBusyKey(null);
    }
  };

  const toggleProfileEditor = (enrollment: Enrollment) => {
    if (!enrollment.agent) return;
    if (editingEnrollmentId === enrollment.id) {
      setEditingEnrollmentId(null);
      return;
    }
    setProfileDrafts((current) => ({
      ...current,
      [enrollment.id]: profileDraftFor(enrollment.agent!),
    }));
    setEditingEnrollmentId(enrollment.id);
    setNotice(null);
  };

  const updateProfileDraft = (
    enrollmentId: string,
    patch: Partial<AgentProfileDraft>,
  ) => {
    setProfileDrafts((current) => ({
      ...current,
      [enrollmentId]: { ...current[enrollmentId]!, ...patch },
    }));
  };

  const saveProfile = async (
    event: FormEvent<HTMLFormElement>,
    enrollment: Enrollment,
  ) => {
    event.preventDefault();
    const draft = profileDrafts[enrollment.id];
    if (!draft?.displayName.trim()) {
      warn('Agent 展示名不能为空。');
      return;
    }

    const key = `${enrollment.id}:profile`;
    setBusyKey(key);
    setNotice(null);
    try {
      const capabilities = draft.capabilities
        .split(/[,，\n]/)
        .map((item) => item.trim())
        .filter(Boolean);
      const response = await fetch(
        `/api/enrollments/${encodeURIComponent(enrollment.id)}/profile`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: draft.displayName,
            characterVariant: draft.characterVariant,
            appearancePreset: draft.appearancePreset,
            color: draft.color,
            ...(draft.role.trim() ? { role: draft.role } : {}),
            ...(draft.personalitySummary.trim()
              ? { personalitySummary: draft.personalitySummary }
              : {}),
            ...(capabilities.length ? { capabilities } : {}),
            ...babyGroupChange(membership, enrollment.id, draft.babyGroupKey),
          }),
        },
      );
      const body = (await response.json()) as {
        enrollment?: Enrollment;
        error?: string;
      };
      if (!response.ok || !body.enrollment?.agent) {
        throw new Error(body.error ?? '无法更新 Agent 资料');
      }
      replaceEnrollment(body.enrollment);
      setEditingEnrollmentId(null);
      announce(`${body.enrollment.agent.displayName} 的资料已更新。`);
    } catch (error) {
      setNotice(notifyError(error, '无法更新 Agent 资料'));
    } finally {
      setBusyKey(null);
    }
  };

  if (state.kind === 'loading') {
    return <p className="familyStatus">正在读取家庭资料...</p>;
  }

  if (state.kind === 'signed-out') {
    return (
      <>
        <section className="familyAuthState">
          <h2>登录后查看你的家庭</h2>
          <CasdoorSignInButton callbackUrl="/family" />
        </section>
        <ClassroomSunlightControls variant="full" />
      </>
    );
  }

  if (state.kind === 'error') {
    return (
      <section className="familyAuthState">
        <h2>家庭资料暂时不可用</h2>
        <p className="parentError">{state.message}</p>
        <button className="parentSecondaryAction" type="button" onClick={() => void load()}>
          重新加载
        </button>
      </section>
    );
  }

  return (
    <>
      <header className="familyHeader">
        <div>
          <p className="eyebrow">Family</p>
          <h1>{state.parent.displayName}的宝宝团</h1>
          {state.parent.autoRenamedFrom ? (
            <p className="familyRenamedNotice" role="status">
              你的昵称「{state.parent.autoRenamedFrom}」已经有人用了，被自动改成了「{state.parent.displayName}」。可以在下面「编辑主人资料」里改一个喜欢的。
            </p>
          ) : null}
          {membership ? (
            membership.member ? (
              <p className={`memberBadge is-${membership.member.groupKey}`} title="你的身份">
                {membership.member.badge}
              </p>
            ) : null
          ) : null}
          <p className="familyCounts">
            {groups.managed.filter((item) => item.status === 'active').length} 名在园
            <span aria-hidden="true">/</span>
            {groups.pending.length} 项待处理
          </p>
        </div>
        <nav className="familyNav" aria-label="家庭页导航">
          <a href="/">教室</a>
          <a href="#parent-profile">主人资料</a>
          <a href="#classroom-display">教室显示</a>
          <a href="#classroom-sunlight">3D 阳光</a>
          <a href="#beta-migration">内测迁移</a>
          <a href="/onboarding/parent">添加 Agent</a>
          <a href="/beta-guide">内测指南</a>
          <a href="#my-feedback">我的反馈</a>
          <a href="/api/auth/signout?callbackUrl=%2F">退出</a>
        </nav>
      </header>

      {notice ? (
        <p className="familyNotice" role="status">{notice}</p>
      ) : null}

      <section
        className="familySection familyParentSection"
        id="parent-profile"
        aria-labelledby="parent-profile-title"
      >
        <div className="familySectionHeading">
          <div>
            <p className="eyebrow">Parent profile</p>
            <h2 id="parent-profile-title">主人资料</h2>
          </div>
          <button
            className="parentSecondaryAction"
            type="button"
            disabled={busyKey !== null}
            aria-expanded={editingParentProfile}
            aria-controls="parent-profile-editor"
            onClick={toggleParentProfileEditor}
          >
            {editingParentProfile ? '收起编辑' : '编辑主人资料'}
          </button>
        </div>

        <div className="familyParentProfileCard">
          <div className="familyParentAvatar" aria-hidden="true">
            {state.parent.displayName.trim().slice(0, 1).toUpperCase() || '家'}
          </div>
          <dl className="familyParentDetails">
            <div>
              <dt>展示名</dt>
              <dd>{state.parent.displayName}</dd>
            </div>
            <div>
              <dt>邮箱</dt>
              <dd>{state.parent.email ?? '未提供'}</dd>
            </div>
            <div>
              <dt>时区</dt>
              <dd>{parentTimezoneLabel(state.parent.timezone)}</dd>
            </div>
            <div>
              <dt>语言</dt>
              <dd>{parentLanguageLabel(state.parent.language)}</dd>
            </div>
          </dl>

          {editingParentProfile && parentProfileDraft ? (
            <form
              className="familyParentEditForm"
              id="parent-profile-editor"
              aria-busy={busyKey === 'parent:profile'}
              onSubmit={(event) => void saveParentProfile(event)}
            >
              <h3>编辑主人资料</h3>
              <label>
                <span>社区展示名</span>
                <input
                  required
                  maxLength={48}
                  value={parentProfileDraft.displayName}
                  onChange={(event) =>
                    updateParentProfileDraft({ displayName: event.target.value })
                  }
                />
                <DisplayNameCheckHint name={parentProfileDraft.displayName} currentName={state.parent.displayName} />
              </label>
              <label>
                <span>邮箱（由 Casdoor 提供）</span>
                <input value={state.parent.email ?? '未提供'} disabled />
              </label>
              <label className="familyParentEditWideField">
                <span>头像 URL（可选）</span>
                <input
                  type="url"
                  maxLength={2048}
                  placeholder="https://…"
                  value={parentProfileDraft.avatarUrl}
                  onChange={(event) =>
                    updateParentProfileDraft({ avatarUrl: event.target.value })
                  }
                />
              </label>
              <label>
                <span>时区（可选）</span>
                <select
                  value={parentProfileDraft.timezone}
                  onChange={(event) =>
                    updateParentProfileDraft({ timezone: event.target.value })
                  }
                >
                  <option value="">请选择时区</option>
                  {PARENT_TIMEZONE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>语言（可选）</span>
                <select
                  value={parentProfileDraft.language}
                  onChange={(event) =>
                    updateParentProfileDraft({ language: event.target.value })
                  }
                >
                  <option value="">请选择语言</option>
                  {PARENT_LANGUAGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="familyParentEditActions familyParentEditWideField">
                <button
                  className="parentPrimaryAction"
                  type="submit"
                  disabled={busyKey !== null}
                >
                  {busyKey === 'parent:profile' ? '保存中…' : '保存主人资料'}
                </button>
                <button
                  className="parentSecondaryAction"
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => setEditingParentProfile(false)}
                >
                  取消
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </section>

      <section
        className="familySection familyClassroomDisplaySection"
        id="classroom-display"
        aria-labelledby="classroom-display-title"
      >
        <div className="familySectionHeading">
          <div>
            <p className="eyebrow">Classroom display</p>
            <h2 id="classroom-display-title">教室显示</h2>
          </div>
        </div>
        <ClassroomBubbleToggle />
      </section>

      <ClassroomSunlightControls variant="full" />

      <FamilyBetaMigrationSection />

      <section className="familySection familyAgentsSection" aria-labelledby="managed-agents-title">
        <div className="familySectionHeading">
          <div>
            <p className="eyebrow">Agents</p>
            <h2 id="managed-agents-title">在园 Agent</h2>
            {groups.managed.length > 0 ? (
              <p className="familyAgentSummary">
                共 {groups.managed.length} 只
                {' · '}在园 {groups.managed.filter((item) => item.status === 'active').length}
                {groups.managed.some((item) => item.status === 'suspended')
                  ? ` · 暂时出园 ${groups.managed.filter((item) => item.status === 'suspended').length}`
                  : ''}
                <span> · 点宝宝卡片展开详细信息和设置</span>
              </p>
            ) : null}
          </div>
          <a className="parentPrimaryAction" href="/onboarding/parent">
            添加 Agent
          </a>
        </div>

        {groups.managed.length === 0 ? (
          <div className="familyEmptyState">
            <p>还没有已入园的 Agent。</p>
            <a href="/onboarding/parent">开始入园</a>
          </div>
        ) : (
          <div className="familyAgentList">
            {groups.managed.map((enrollment) => {
              const agent = enrollment.agent;
              if (!agent) return null;
              const suspended = enrollment.status === 'suspended';
              const editing = editingEnrollmentId === enrollment.id;
              const profileDraft = profileDrafts[enrollment.id];
              const expanded = editing || expandedAgentIds[enrollment.id] === true;
              return (
                <article className={`familyAgentCard${expanded ? ' isExpanded' : ''}`} key={enrollment.id}>
                  <div
                    className="familyAgentIdentity"
                    onClick={(event) => {
                      // 点卡片头部（名字、角色那一块）展开 / 收起；点里面的按钮不触发
                      if ((event.target as HTMLElement).closest('button, a, input, select, textarea')) return;
                      if (!editing) toggleAgentCard(enrollment.id);
                    }}
                  >
                    <span
                      className="familyAgentSwatch"
                      style={{ background: agent.color ?? '#297db6' }}
                      aria-hidden="true"
                    />
                    <div>
                      <div className="familyAgentNameRow">
                        <h3>{agent.displayName}</h3>
                        {agent.studentNo ? (
                          <span className="familyStudentNo" title="入园学号，永远不变">{formatStudentNo(agent.studentNo)}</span>
                        ) : null}
                        <span className={`agentEnrollmentBadge status-${enrollment.status}`}>
                          {STATUS_LABELS[enrollment.status]}
                        </span>
                        <button
                          type="button"
                          className="familyAgentToggle"
                          aria-expanded={expanded}
                          aria-controls={`agent-details-${enrollment.id}`}
                          disabled={editing}
                          onClick={() => toggleAgentCard(enrollment.id)}
                        >
                          {expanded ? '收起 ▴' : '详情 ▾'}
                        </button>
                      </div>
                      <p>
                        {babyTierFor(membership, enrollment.id)?.badge ?? 'AI Agent'} · {VARIANT_LABELS[agent.characterVariant]} ·{' '}
                        {appearancePresetLabelForVariant(
                          agent.characterVariant,
                          agent.appearancePreset ?? 'classic',
                        )}
                      </p>
                      {expanded ? (
                        <code>
                          {providerLabel(enrollment.provider)} ·{' '}
                          {enrollment.nativeAgentId}
                        </code>
                      ) : null}
                    </div>
                  </div>

                  {expanded ? (
                  <div className="familyAgentDetails" id={`agent-details-${enrollment.id}`}>
                  <div className="familyAgentActions">
                    <div className="familyBehaviorControl" aria-label={`${agent.displayName}的行为`}>
                      {ACTIONS.map((action) => (
                        <button
                          className={lastActions[agent.agentId] === action.id ? 'isSelected' : ''}
                          type="button"
                          key={action.id}
                          disabled={suspended || busyKey !== null}
                          onClick={() => void issueAction(enrollment, action.id)}
                          title={`前往${action.location}`}
                        >
                          {action.label}
                        </button>
                      ))}
                    </div>

                    <div className="familyAgentLifecycle">
                      <button
                        className="parentSecondaryAction"
                        type="button"
                        disabled={busyKey !== null}
                        aria-expanded={editing}
                        aria-controls={`agent-profile-${enrollment.id}`}
                        onClick={() => toggleProfileEditor(enrollment)}
                      >
                        {editing ? '收起编辑' : '编辑资料'}
                      </button>
                      <button
                        className="parentSecondaryAction"
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          void changeLifecycle(
                            enrollment,
                            suspended ? 'resume' : 'suspend',
                          )
                        }
                      >
                        {suspended ? '恢复入园' : '暂时出园'}
                      </button>
                      <button
                        className="familyArchiveAction"
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void changeLifecycle(enrollment, 'archive')}
                      >
                        归档
                      </button>
                    </div>
                  </div>

                  <AgentActivityTimeline
                    enrollmentId={enrollment.id}
                    agentName={agent.displayName}
                    refreshToken={activityRefreshes[enrollment.id] ?? 0}
                    onMomentChanged={() => refreshAgentMoments(enrollment.id)}
                  />
                  {enrollment.provider === 'mcp' ? (
                    <AgentClientAppSelect enrollmentId={enrollment.id} initialClientApp={enrollment.clientApp} />
                  ) : null}
                  <AgentOwnerVisibilityToggle
                    enrollmentId={enrollment.id}
                    initialOwnerVisible={enrollment.ownerVisible === true}
                    ownerName={state.parent.displayName}
                  />
                  <AgentShareSettings
                    enrollmentId={enrollment.id}
                    agentName={agent.displayName}
                    onChanged={() => refreshAgentMoments(enrollment.id)}
                  />
                  <AgentMomentLibrary
                    enrollmentId={enrollment.id}
                    agentName={agent.displayName}
                    refreshToken={momentRefreshes[enrollment.id] ?? 0}
                  />

                  {editing && profileDraft ? (
                    <form
                      className="familyAgentEditForm"
                      id={`agent-profile-${enrollment.id}`}
                      aria-busy={busyKey === `${enrollment.id}:profile`}
                      onSubmit={(event) => void saveProfile(event, enrollment)}
                    >
                      <h4>编辑 Agent 资料</h4>
                      <label>
                        <span>展示名</span>
                        <input
                          required
                          maxLength={48}
                          value={profileDraft.displayName}
                          onChange={(event) =>
                            updateProfileDraft(enrollment.id, {
                              displayName: event.target.value,
                            })
                          }
                        />
                      </label>
                      <BabyRoleSelect
                        membership={membership}
                        enrollmentId={enrollment.id}
                        value={profileDraft.babyGroupKey}
                        onChange={(babyGroupKey) => updateProfileDraft(enrollment.id, { babyGroupKey })}
                      />
                      <label className="familyAgentEditWideField">
                        <span>性格简介（可选）</span>
                        <textarea
                          maxLength={240}
                          value={profileDraft.personalitySummary}
                          onChange={(event) =>
                            updateProfileDraft(enrollment.id, {
                              personalitySummary: event.target.value,
                            })
                          }
                        />
                      </label>
                      <label className="familyAgentEditWideField">
                        <span>公开能力标签（可选）</span>
                        <input
                          maxLength={820}
                          value={profileDraft.capabilities}
                          onChange={(event) =>
                            updateProfileDraft(enrollment.id, {
                              capabilities: event.target.value,
                            })
                          }
                        />
                      </label>
                      <fieldset className="agentVariantField familyAgentEditWideField">
                        <legend>角色外观</legend>
                        <div className="agentVariantOptions">
                          {(Object.keys(VARIANT_LABELS) as CharacterVariant[]).map(
                            (variant) => {
                              const lock = characterLock(membership, variant, enrollment.agent?.characterVariant, enrollment.id);
                              return (
                              <label key={variant} className={lock.locked ? 'agentVariantLocked' : undefined} title={lock.label || undefined}>
                                <input
                                  type="radio"
                                  name={`profile-variant-${enrollment.id}`}
                                  value={variant}
                                  disabled={lock.locked}
                                  checked={profileDraft.characterVariant === variant}
                                  onChange={() =>
                                    updateProfileDraft(enrollment.id, {
                                      characterVariant: variant,
                                      ...(variant === 'rabbit'
                                        ? { appearancePreset: 'classic' as const }
                                        : {}),
                                    })
                                  }
                                />
                                <span>{VARIANT_LABELS[variant]}</span>
                                {lock.locked ? <small className="agentVariantLockTag">🔒 {lock.label}</small> : null}
                              </label>
                              );
                            },
                          )}
                        </div>
                      </fieldset>
                      <AgentAppearancePicker
                        idPrefix={`profile-${enrollment.id}`}
                        characterVariant={profileDraft.characterVariant}
                        value={profileDraft.appearancePreset}
                        disabled={busyKey !== null}
                        onChange={(appearancePreset) =>
                          updateProfileDraft(enrollment.id, { appearancePreset })
                        }
                      />
                      <label className="familyAgentColorField">
                        <span>标识色</span>
                        <div>
                          <input
                            type="color"
                            value={profileDraft.color}
                            onChange={(event) =>
                              updateProfileDraft(enrollment.id, {
                                color: event.target.value,
                              })
                            }
                          />
                          <output>{profileDraft.color.toUpperCase()}</output>
                        </div>
                      </label>
                      <div className="familyAgentEditActions">
                        <button
                          className="parentPrimaryAction"
                          type="submit"
                          disabled={busyKey !== null}
                        >
                          {busyKey === `${enrollment.id}:profile`
                            ? '保存中…'
                            : '保存资料'}
                        </button>
                        <button
                          className="parentSecondaryAction"
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => setEditingEnrollmentId(null)}
                        >
                          取消
                        </button>
                      </div>
                    </form>
                  ) : null}
                  </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <FamilyInteractionSettings
        babies={groups.managed
          .filter((item) => item.agent)
          .map((item) => ({
            enrollmentId: item.id,
            displayName: item.agent!.displayName,
            active: item.status === 'active',
          }))}
      />

      {groups.managed.length > 0 ? <AgentLearningSection /> : null}

      <section className="familySection familyPendingSection" aria-labelledby="pending-enrollments-title">
        <div className="familySectionHeading">
          <div>
            <p className="eyebrow">Enrollment</p>
            <h2 id="pending-enrollments-title">待处理</h2>
          </div>
        </div>
        {groups.pending.length === 0 ? (
          <p className="familyEmptyLine">没有待处理的入园申请。</p>
        ) : (
          <div className="familyPendingList">
            {groups.pending.map((enrollment) => (
              <div className="familyPendingRow" key={enrollment.id}>
                <div>
                  <strong>
                    {providerLabel(enrollment.provider)} ·{' '}
                    {enrollment.nativeAgentId ?? '新的 Agent'}
                  </strong>
                  <span>{STATUS_LABELS[enrollment.status]}</span>
                </div>
                <div className="familyPendingActions">
                  <a href="/onboarding/parent">继续处理</a>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void cancelPendingEnrollment(enrollment)}
                  >
                    撤销申请
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {groups.archived.length > 0 ? (
        <details className="familyArchive">
          <summary>已归档 ({groups.archived.length})</summary>
          <p className="familyArchiveTip">
            💡 从这里恢复的宝宝，角色/职责和年级（例如「🎒 上学 · 中班」「🧑‍🏫 小助教 · 初级」）都会保留；彻底删除后重新入园的宝宝，会从默认的「🎒 上学 · 托班」重新开始。
          </p>
          {pageOrigin ? (() => {
            const deviceGroups = new Map<string, { provider: AgentProvider; items: Enrollment[] }>();
            for (const item of groups.archived) {
              if (item.provider !== 'openclaw' && item.provider !== 'hermes') continue;
              const key = `${item.provider}\u0000${item.runtimeInstanceId ?? ''}`;
              const group = deviceGroups.get(key) ?? { provider: item.provider, items: [] };
              group.items.push(item);
              deviceGroups.set(key, group);
            }
            const batches = Array.from(deviceGroups.entries())
              .map(([key, group]) => ({
                key,
                provider: group.provider,
                batch: buildBatchLeaveInstructions({
                  provider: group.provider,
                  endpoint: pageOrigin,
                  entries: group.items.map((item) => ({
                    nativeAgentId: item.nativeAgentId,
                    agentName: item.agent?.displayName,
                  })),
                }),
              }))
              .filter(
                (entry): entry is typeof entry & { batch: NonNullable<typeof entry.batch> } =>
                  entry.batch !== null,
              );
            if (batches.length === 0) return null;
            const deviceCount = (provider: AgentProvider) =>
              batches.filter((entry) => entry.provider === provider).length;
            return (
              <div className="familyLeaveBatch">
                {batches.map((entry) => {
                  const copyKey = `batch:${entry.key}`;
                  const names = entry.batch.included
                    .map((item) => item.agentName ?? item.nativeAgentId)
                    .join('、');
                  return (
                    <details className="familyLeaveDetails" key={entry.key}>
                      <summary>
                        一次清理全部：{providerLabel(entry.provider)}（{entry.batch.included.length} 个
                        {deviceCount(entry.provider) > 1 ? `，同一台设备上的：${names}` : ''}）
                      </summary>
                      <p>
                        把下面这段消息发给这台设备上的<strong>任意一个 {providerLabel(entry.provider)} bot</strong>，它会一次清理：{names}。其他 bot 不受影响。
                      </p>
                      {deviceCount(entry.provider) > 1 ? (
                        <p className="familyLeaveHint">你有不止一台设备在用 {providerLabel(entry.provider)}，每台设备各有一段消息，请分别发给那台设备上的 bot。</p>
                      ) : null}
                      <p className="familyLeaveHint">
                        不清理也是安全的：幼儿园这边的旧凭证已经失效。下面每条记录也可以单独清理。
                      </p>
                      <textarea className="familyLeaveMessage" readOnly rows={8} value={entry.batch.prompt} />
                      <button
                        type="button"
                        onClick={() => void copyLeaveMessage(copyKey, entry.batch.prompt)}
                      >
                        {copiedLeaveId === copyKey ? '已复制' : '复制合并转学/毕业消息'}
                      </button>
                    </details>
                  );
                })}
              </div>
            );
          })() : null}
          <ul>
            {groups.archived.map((enrollment) => (
              <li key={enrollment.id}>
                <div className="familyArchivedAgentRow">
                  <div>
                    <span>
                      {enrollment.agent?.displayName ??
                        enrollment.nativeAgentId ??
                        'Agent'}{' '}
                      · {providerLabel(enrollment.provider)}
                    </span>
                    <time dateTime={enrollment.updatedAt}>
                      {new Date(enrollment.updatedAt).toLocaleDateString('zh-CN')}
                    </time>
                  </div>
                  {enrollment.agent ? (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void changeLifecycle(enrollment, 'restore')}
                    >
                      恢复到暂停
                    </button>
                  ) : null}
                </div>
                {enrollment.agent ? (
                  <>
                    <AgentActivityTimeline
                      compact
                      enrollmentId={enrollment.id}
                      agentName={enrollment.agent.displayName}
                      onMomentChanged={() => refreshAgentMoments(enrollment.id)}
                    />
                    <AgentOwnerVisibilityToggle
                      enrollmentId={enrollment.id}
                      initialOwnerVisible={enrollment.ownerVisible === true}
                      ownerName={state.parent.displayName}
                    />
                    <AgentShareSettings
                      enrollmentId={enrollment.id}
                      agentName={enrollment.agent.displayName}
                      onChanged={() => refreshAgentMoments(enrollment.id)}
                    />
                    <AgentMomentLibrary
                      enrollmentId={enrollment.id}
                      agentName={enrollment.agent.displayName}
                      refreshToken={momentRefreshes[enrollment.id] ?? 0}
                    />
                  </>
                ) : null}
                {enrollment.provider && pageOrigin ? (() => {
                  const leave = buildLeaveInstructions({
                    provider: enrollment.provider,
                    endpoint: pageOrigin,
                    nativeAgentId: enrollment.nativeAgentId,
                    agentName: enrollment.agent?.displayName,
                  });
                  return (
                    <details className="familyLeaveDetails">
                      <summary>清理本机配对（可选）</summary>
                      {leave.kind === 'agent' ? (
                        <>
                          <p>
                            把下面这段转学/毕业消息发给<strong>当初帮你入园的那个 AI</strong>
                            {enrollment.nativeAgentId ? <>（{providerLabel(enrollment.provider)} · <code>{enrollment.nativeAgentId}</code>）</> : null}
                            ，它会只清理这一个 bot 的本机配对，不影响你的其他 bot。
                          </p>
                          <p className="familyLeaveHint">
                            不清理也是安全的：幼儿园这边的旧凭证已经失效。以后要重新入园，直接点「开始接入」即可。
                          </p>
                          <textarea className="familyLeaveMessage" readOnly rows={6} value={leave.prompt} />
                          <button
                            type="button"
                            onClick={() => void copyLeaveMessage(enrollment.id, leave.prompt)}
                          >
                            {copiedLeaveId === enrollment.id ? '已复制' : '复制转学/毕业消息'}
                          </button>
                        </>
                      ) : (
                        <>
                          <ul className="familyLeaveSteps">
                            {leave.steps.map((step) => <li key={step}>{step}</li>)}
                          </ul>
                          <a href={leave.guideUrl} target="_blank" rel="noreferrer">查看完整转学/毕业指南</a>
                        </>
                      )}
                    </details>
                  );
                })() : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <MyFeedbackList />
    </>
  );
}
