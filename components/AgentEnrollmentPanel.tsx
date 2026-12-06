'use client';

import AgentOwnerVisibilityField from '@/components/AgentOwnerVisibilityField';
import BabyRoleSelect, { babyGroupChange } from '@/components/BabyRoleSelect';
import { characterLock, useMembership } from '@/components/useMembership';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  AgentAppearancePreset,
  AgentCharacterVariant,
} from '@/lib/agent-registry-contract';
import {
  AGENT_DEPLOYMENTS,
  AGENT_PROVIDER_CATALOG,
  buildJoinGuideUrl,
  ACCOUNT_TOKEN_WARNING,
  buildOnboardingPrompt,
  normalizeHostLogin,
  normalizeTargetBotId,
  buildPluginInstallCommand,
  buildRuntimeInspectionCommand,
  buildRuntimePairingCommand,
  deploymentLabel,
  providerLabel,
} from '@/lib/agent-provider-catalog';
import type {
  AgentDeployment,
  RuntimeCommandSettings,
} from '@/lib/agent-provider-catalog';
import type { AgentEnrollmentReadiness } from '@/lib/agent-enrollment-contract';
import type { AgentProvider } from '@/lib/provider-binding-contract';
import { welcomeAgentHref } from '@/lib/classroom-welcome';
import FeedbackButton from '@/components/FeedbackButton';
import McpClientGuide, { type CopyRenderer } from '@/components/McpClientGuide';
import { OWNERSHIP_REFRESH_TIP, STUCK_REFRESH_TIP } from '@/lib/help-tips';
import styles from './ParentOnboarding.module.css';
import AgentAppearancePicker, {
  appearancePresetLabelForVariant,
} from './AgentAppearancePicker';
import { notifyError, notifySuccess, notifyWarning } from '@/components/ActionToast';
import { copyTextToClipboard } from '@/lib/clipboard';
import { PRIVATE_BUBBLE_TIP } from '@/lib/agent-message-visibility';
import { enrollmentPollDelayMs, enrollmentsToWatch } from '@/lib/enrollment-polling';

type CharacterVariant = AgentCharacterVariant;
type CliProvider = 'hermes' | 'openclaw';
type EnrollmentStatus =
  | 'draft'
  | 'awaiting_pairing'
  | 'pending_parent_confirmation'
  | 'active'
  | 'suspended'
  | 'archived';

interface AgentDraft {
  displayName?: string;
  role?: string;
  personalitySummary?: string;
  capabilities?: string[];
  characterVariant?: CharacterVariant;
  appearancePreset?: AgentAppearancePreset;
  color?: string;
}

interface AgentEnrollment {
  id: string;
  status: EnrollmentStatus;
  draftProfile?: AgentDraft;
  provider?: AgentProvider;
  runtimeInstanceId?: string;
  nativeAgentId?: string;
  pairingExpiresAt?: string;
  pairingExpired?: boolean;
  pairedAt?: string;
  createdAt: string;
  updatedAt: string;
  agent?: AgentDraft & {
    agentId: string;
    displayName: string;
    characterVariant: CharacterVariant;
    revision: number;
  };
  readiness?: AgentEnrollmentReadiness;
}

interface PairingSecret {
  code: string;
  expiresAt: string;
}

interface McpConnectionSecret {
  token: string;
  tokenType: 'Bearer';
  endpointPath: string;
  runtimeInstanceId: string;
  nativeAgentId: string;
}

interface ActivationDraft {
  displayName: string;
  role: string;
  /** 「角色/职责」下拉框选的宝宝分组；没动过为 undefined */
  babyGroupKey?: string;
  personalitySummary: string;
  capabilities: string;
  characterVariant: '' | CharacterVariant;
  appearancePreset: AgentAppearancePreset;
  color: string;
  /** 是否允许别人看到主人是谁，默认不允许 */
  ownerVisible: boolean;
}

interface RuntimeCommandFormState {
  composeDirectory: string;
  composeFiles: string;
  gatewayService: string;
  cliService: string;
  hermesHostHome: string;
  hermesDockerHome: string;
}

const PROVIDER_ORDER: readonly AgentProvider[] = ['mcp', 'hermes', 'openclaw'];

const PROVIDER_SUBTITLES: Record<AgentProvider, string> = {
  mcp: 'WorkBuddy、千问办公、DeepSeek（DeepSeek Harness），按页面步骤添加连接（暂不支持 Claude、Antigravity、ChatGPT 对话模式）',
  hermes: '发一段话给它，它自己装好',
  openclaw: '含 QClaw，发一段话给它，它自己装好',
};

const BEGINNER_PROVIDER_ORDER: readonly AgentProvider[] = ['openclaw', 'hermes', 'mcp'];

const BEGINNER_PROVIDER_LABELS: Record<AgentProvider, string> = {
  openclaw: 'OpenClaw / QClaw',
  hermes: 'Hermes',
  mcp: '其他 AI 应用（WorkBuddy、千问办公、DeepSeek）',
};

const DEFAULT_COMMAND_FORMS: Record<CliProvider, RuntimeCommandFormState> = {
  hermes: {
    composeDirectory: '',
    composeFiles: '',
    gatewayService: 'gateway',
    cliService: '',
    hermesHostHome: '',
    hermesDockerHome: '/opt/data',
  },
  openclaw: {
    composeDirectory: '',
    composeFiles: '',
    gatewayService: 'openclaw-gateway',
    cliService: 'openclaw-cli',
    hermesHostHome: '',
    hermesDockerHome: '',
  },
};

const COMPOSE_SERVICE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

function isCliProvider(provider: AgentProvider): provider is CliProvider {
  return provider === 'hermes' || provider === 'openclaw';
}

function commandSettings(
  provider: CliProvider,
  deployment: AgentDeployment,
  form: RuntimeCommandFormState,
): RuntimeCommandSettings {
  return {
    composeDirectory: form.composeDirectory.trim(),
    composeFiles: form.composeFiles
      .split('\n')
      .map((file) => file.trim())
      .filter(Boolean),
    gatewayService: form.gatewayService.trim(),
    cliService: form.cliService.trim(),
    hermesHome:
      provider === 'hermes'
        ? deployment === 'docker'
          ? form.hermesDockerHome.trim()
          : form.hermesHostHome.trim()
        : undefined,
  };
}

function commandSettingsError(
  provider: CliProvider,
  deployment: AgentDeployment,
  form: RuntimeCommandFormState,
): string {
  if (deployment === 'host') {
    if (
      provider === 'hermes' &&
      form.hermesHostHome.trim() &&
      !form.hermesHostHome.trim().startsWith('/')
    ) {
      return '命名 profile 的 HERMES_HOME 请填写容器或宿主机中的绝对路径。';
    }
    return '';
  }
  if (!form.composeDirectory.trim()) {
    return '请填写 Docker Compose 目录，生成的命令会先进入该目录。';
  }
  if (!COMPOSE_SERVICE_PATTERN.test(form.gatewayService.trim())) {
    return 'Gateway 服务名格式不正确。';
  }
  if (
    provider === 'openclaw' &&
    !COMPOSE_SERVICE_PATTERN.test(form.cliService.trim())
  ) {
    return 'OpenClaw CLI 服务名格式不正确。';
  }
  if (
    provider === 'hermes' &&
    !form.hermesDockerHome.trim().startsWith('/')
  ) {
    return 'Docker 内的 HERMES_HOME 必须是绝对路径。';
  }
  return '';
}

const VARIANT_LABELS: Record<CharacterVariant, string> = {
  boy: '男孩外观',
  girl: '女孩外观',
  genderless: '无性别孩子外观',
  rabbit: '毛绒小兔子',
};

function draftForActivation(enrollment: AgentEnrollment): ActivationDraft {
  const draft = enrollment.draftProfile;
  return {
    displayName: draft?.displayName ?? enrollment.nativeAgentId ?? '',
    role: draft?.role ?? '',
    personalitySummary: draft?.personalitySummary ?? '',
    capabilities: draft?.capabilities?.join(', ') ?? '',
    characterVariant: '',
    appearancePreset: 'classic',
    color: draft?.color ?? '#6576d8',
    ownerVisible: false,
  };
}

function currentOrigin(): string {
  return typeof window === 'undefined'
    ? 'https://YOUR_KINDERGARTEN_HOST'
    : window.location.origin;
}

async function responseBody(response: Response) {
  const body = (await response.json()) as {
    ok?: boolean;
    error?: string;
    enrollments?: AgentEnrollment[];
    enrollment?: AgentEnrollment;
    pairingCode?: string;
    pairingExpiresAt?: string;
    connection?: McpConnectionSecret;
  };
  if (!response.ok) throw new Error(body.error || '操作失败');
  return body;
}

export default function AgentEnrollmentPanel({
  beginner,
  showOriginalGuide,
}: {
  beginner: boolean;
  showOriginalGuide: () => void;
}) {
  const membership = useMembership();
  const [enrollments, setEnrollments] = useState<AgentEnrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [selectedProvider, setNewProvider] = useState<AgentProvider | null>(null);
  const newProvider = selectedProvider ?? 'mcp';
  const [beginnerEnrollmentId, setBeginnerEnrollmentId] = useState('');
  const [startAnother, setStartAnother] = useState(false);
  const [activationNotice, setActivationNotice] = useState('');
  const connectionHeading = useRef<HTMLHeadingElement>(null);
  const [deployment, setDeployment] = useState<AgentDeployment>('docker');
  const [commandForms, setCommandForms] = useState(DEFAULT_COMMAND_FORMS);
  const [pairingSecrets, setPairingSecrets] = useState<
    Record<string, PairingSecret>
  >({});
  const [mcpSecrets, setMcpSecrets] = useState<
    Record<string, McpConnectionSecret>
  >({});
  const [nativeAgentIds, setNativeAgentIds] = useState<Record<string, string>>(
    {},
  );
  const [shareReplies, setShareReplies] = useState<Record<string, boolean>>({});
  const [hostLogins, setHostLogins] = useState<Record<string, string>>({});
  const [activationDrafts, setActivationDrafts] = useState<
    Record<string, ActivationDraft>
  >({});
  const [editedDraftIds, setEditedDraftIds] = useState<Record<string, boolean>>(
    {},
  );

  const loadEnrollments = useCallback(
    async (quiet = false, forceSyncDraftId?: string) => {
      if (!quiet) setLoading(true);
      try {
        const body = await responseBody(
          await fetch('/api/enrollments', { cache: 'no-store' }),
        );
        const nextEnrollments = (body.enrollments ?? []).filter(
          (enrollment) => enrollment.status !== 'archived',
        );
        setEnrollments(nextEnrollments);
        setActivationDrafts((current) => {
          const next = { ...current };
          for (const enrollment of nextEnrollments) {
            if (enrollment.status !== 'pending_parent_confirmation') continue;
            const shouldOverwrite =
              !next[enrollment.id] ||
              forceSyncDraftId === enrollment.id ||
              (enrollment.provider === 'mcp' && !editedDraftIds[enrollment.id]);
            if (shouldOverwrite) {
              const incoming = draftForActivation(enrollment);
              next[enrollment.id] = next[enrollment.id]
                ? {
                    ...incoming,
                    characterVariant: next[enrollment.id]!.characterVariant,
                    appearancePreset: next[enrollment.id]!.appearancePreset,
                    color: next[enrollment.id]!.color,
                  }
                : incoming;
            }
          }
          return next;
        });
      } catch (error) {
        if (!quiet) {
          setNotice(
            notifyError(error, '无法读取入园申请'),
          );
        }
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [editedDraftIds],
  );

  useEffect(() => {
    void loadEnrollments();
  }, [loadEnrollments]);

  // 轮询只盯正在办的申请（见 lib/enrollment-polling.ts）：越等越慢，切到别的标签页就暂停，15 分钟后停下改成手动刷新
  const watchKey = useMemo(
    () => enrollmentsToWatch(enrollments, Date.now()).join('|'),
    [enrollments],
  );
  const [pollStopped, setPollStopped] = useState(false);
  const [pollRound, setPollRound] = useState(0);
  // 入园状态推送（方案第二步）：连上时轮询退成 30 秒一次兜底；断开时回到上面的退避轮询
  const [streamLive, setStreamLive] = useState(false);
  const streamLiveRef = useRef(false);
  const loadEnrollmentsRef = useRef(loadEnrollments);
  loadEnrollmentsRef.current = loadEnrollments;

  useEffect(() => {
    if (!watchKey || typeof EventSource === 'undefined') return;
    let source: EventSource | null = null;
    let refreshTimer: number | null = null;
    const setLive = (live: boolean) => {
      streamLiveRef.current = live;
      setStreamLive(live);
    };
    const open = () => {
      if (source || document.visibilityState === 'hidden') return;
      source = new EventSource('/api/enrollments/stream');
      source.onopen = () => setLive(true);
      source.onerror = () => setLive(false); // 浏览器会自己重连；断开期间靠轮询
      source.addEventListener('enrollment.updated', () => {
        // 同一时刻可能连着来几条（例如确认入园 + 第一个事件），合成一次重拉
        if (refreshTimer !== null) return;
        refreshTimer = window.setTimeout(() => {
          refreshTimer = null;
          void loadEnrollmentsRef.current(true);
        }, 300);
      });
    };
    const shut = () => {
      source?.close();
      source = null;
      setLive(false);
    };
    // 切到别的标签页就断开，回来再连（回来时轮询那边会立刻刷新一次）
    const onVisibility = () => (document.visibilityState === 'hidden' ? shut() : open());
    document.addEventListener('visibilitychange', onVisibility);
    open();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      shut();
    };
  }, [watchKey]);

  useEffect(() => {
    if (!watchKey) {
      setPollStopped(false);
      return;
    }
    setPollStopped(false);
    const startedAt = Date.now();
    let timer: number | null = null;
    let cancelled = false;
    const schedule = () => {
      if (cancelled) return;
      const delay = enrollmentPollDelayMs(Date.now() - startedAt, streamLiveRef.current);
      if (delay === null) {
        setPollStopped(true);
        return;
      }
      timer = window.setTimeout(() => {
        timer = null;
        if (document.visibilityState === 'hidden') return; // 回到页面时再继续
        void loadEnrollments(true).finally(schedule);
      }, delay);
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || cancelled || timer !== null) return;
      void loadEnrollments(true).finally(schedule);
    };
    document.addEventListener('visibilitychange', onVisible);
    schedule();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadEnrollments, watchKey, pollRound]);

  const refreshEnrollmentStatus = () => {
    setPollStopped(false);
    setPollRound((current) => current + 1);
    void loadEnrollments(true);
  };

  /** 成功提示：写进页面提示区，同时在屏幕底部弹出，避免看不到。 */
  const announce = (message: string) => {
    setNotice(message);
    notifySuccess(message);
  };
  /** 家长可以自己处理的提醒（没填好、格式不对等）。 */
  const warn = (message: string) => {
    setNotice(message);
    notifyWarning(message);
  };

  const copyText = async (text: string, successMessage: string) => {
    if (await copyTextToClipboard(text)) {
      announce(successMessage);
    } else {
      warn(beginner
        ? '复制没有成功（浏览器不允许自动复制）。请点开对应内容下方的「手动复制」，选中文字再复制。'
        : '浏览器无法自动复制，请展开「手动复制」后手动选中复制。');
    }
  };

  const issueCode = async (enrollmentId: string) => {
    setBusyId(enrollmentId);
    setNotice('');
    try {
      const body = await responseBody(
        await fetch(`/api/enrollments/${enrollmentId}/pairing-code`, {
          method: 'POST',
        }),
      );
      if (!body.enrollment || !body.pairingCode || !body.pairingExpiresAt) {
        throw new Error('服务器没有返回完整配对码');
      }
      setPairingSecrets((current) => ({
        ...current,
        [enrollmentId]: {
          code: body.pairingCode!,
          expiresAt: body.pairingExpiresAt!,
        },
      }));
      setEnrollments((current) =>
        current.map((item) =>
          item.id === enrollmentId ? body.enrollment! : item,
        ),
      );
      const provider = body.enrollment.provider ?? 'openclaw';
      announce(beginner
        ? '入园消息准备好了。按下面的提示发给你的 AI。'
        : `已生成入园消息（15 分钟有效）。直接复制发给你的 ${providerLabel(provider)} 即可自动完成配对。`);
    } catch (error) {
      setNotice(notifyError(error, '生成配对码失败'));
    } finally {
      setBusyId(null);
    }
  };

  const issueMcpSecret = async (
    enrollmentId: string,
    isRotation = false,
  ) => {
    if (
      isRotation &&
      !window.confirm(beginner
        ? '原来的连接密钥会失效。如果已经填到 AI 应用里，需要换成新的。要重新生成吗？'
        : '重新生成后，旧的连接密钥会立即失效。确定继续吗？')
    ) {
      return;
    }
    setBusyId(enrollmentId);
    setNotice('');
    try {
      const body = await responseBody(
        await fetch(`/api/enrollments/${enrollmentId}/mcp-connection`, {
          method: 'POST',
        }),
      );
      if (!body.enrollment || !body.connection) {
        throw new Error('服务器没有返回完整的连接密钥');
      }
      setMcpSecrets((current) => ({
        ...current,
        [enrollmentId]: body.connection!,
      }));
      setEnrollments((current) =>
        current.map((item) =>
          item.id === enrollmentId ? body.enrollment! : item,
        ),
      );
      setActivationDrafts((current) => ({
        ...current,
        [enrollmentId]:
          current[enrollmentId] ?? draftForActivation(body.enrollment!),
      }));
      announce(
        beginner
          ? '连接信息准备好了。请按下方顺序填写。'
          : isRotation
            ? '已生成新的连接密钥，旧的已失效。密钥只显示这一次，请马上复制。'
            : '连接信息已生成。填进 AI 应用后发送入园消息，或者直接在下方起名、选造型确认入园。',
      );
    } catch (error) {
      setNotice(notifyError(error, '生成连接信息失败'));
    } finally {
      setBusyId(null);
    }
  };

  const createEnrollment = async (provider: AgentProvider) => {
    setBusyId('new');
    setNotice('');
    try {
      const body = await responseBody(
        await fetch('/api/enrollments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider }),
        }),
      );
      if (!body.enrollment) throw new Error('服务器没有返回入园申请');
      setEnrollments((current) => [body.enrollment!, ...current]);
      setBeginnerEnrollmentId(body.enrollment.id);
      setStartAnother(false);
      if (provider === 'mcp') {
        await issueMcpSecret(body.enrollment.id, false);
      } else {
        await issueCode(body.enrollment.id);
      }
    } catch (error) {
      setNotice(notifyError(error, '创建入园申请失败'));
      setBusyId(null);
    }
  };

  const deleteEnrollment = async (enrollment: AgentEnrollment) => {
    if (!window.confirm('确定删除这条入园申请吗？')) return;
    setBusyId(enrollment.id);
    setNotice('');
    try {
      await responseBody(
        await fetch(`/api/enrollments/${enrollment.id}`, { method: 'DELETE' }),
      );
      setEnrollments((current) =>
        current.filter((item) => item.id !== enrollment.id),
      );
      setPairingSecrets((current) => {
        const next = { ...current };
        delete next[enrollment.id];
        return next;
      });
      setMcpSecrets((current) => {
        const next = { ...current };
        delete next[enrollment.id];
        return next;
      });
      setNativeAgentIds((current) => {
        const next = { ...current };
        delete next[enrollment.id];
        return next;
      });
      setShareReplies((current) => {
        const next = { ...current };
        delete next[enrollment.id];
        return next;
      });
      setActivationDrafts((current) => {
        const next = { ...current };
        delete next[enrollment.id];
        return next;
      });
      announce('入园申请已删除。');
    } catch (error) {
      setNotice(notifyError(error, '删除入园申请失败'));
    } finally {
      setBusyId(null);
    }
  };

  const archivePendingEnrollment = async (enrollment: AgentEnrollment) => {
    if (
      !window.confirm(
        '确定撤销这条待确认的入园申请吗？它的连接会立即失效。',
      )
    ) {
      return;
    }
    setBusyId(enrollment.id);
    setNotice('');
    try {
      await responseBody(
        await fetch(`/api/enrollments/${enrollment.id}/archive`, {
          method: 'POST',
        }),
      );
      setEnrollments((current) =>
        current.filter((item) => item.id !== enrollment.id),
      );
      setMcpSecrets((current) => {
        const next = { ...current };
        delete next[enrollment.id];
        return next;
      });
      announce('已撤销这条入园申请，它的连接已失效。');
    } catch (error) {
      setNotice(notifyError(error, '撤销入园申请失败'));
    } finally {
      setBusyId(null);
    }
  };

  const copyCommand = async (enrollment: AgentEnrollment) => {
    const enrollmentId = enrollment.id;
    const secret = pairingSecrets[enrollmentId];
    const nativeAgentId = nativeAgentIds[enrollmentId]?.trim();
    const provider = enrollment.provider ?? 'openclaw';
    if (!isCliProvider(provider)) return;
    const form = commandForms[provider];
    const settingsError = commandSettingsError(provider, deployment, form);
    if (settingsError) {
      warn(settingsError);
      return;
    }
    if (!secret || (provider === 'openclaw' && !nativeAgentId)) return;
    if (
      provider === 'openclaw' &&
      !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(nativeAgentId ?? '')
    ) {
      warn('OpenClaw Agent ID 格式不正确，只能用字母、数字和 . _ : -。');
      return;
    }
    await copyText(
      buildRuntimePairingCommand({
        provider,
        deployment,
        pairingCode: secret.code,
        endpoint: currentOrigin(),
        nativeAgentId,
        shareReplies: shareReplies[enrollmentId] ?? true,
        settings: commandSettings(provider, deployment, form),
      }),
      `手动配对命令已复制。请在 ${deploymentLabel(deployment)} 的正确终端执行。`,
    );
  };

  const copyPluginInstallCommand = async (provider: CliProvider) => {
    const form = commandForms[provider];
    const settingsError = commandSettingsError(provider, deployment, form);
    if (settingsError) {
      warn(settingsError);
      return;
    }
    await copyText(
      buildPluginInstallCommand({
        provider,
        deployment,
        settings: commandSettings(provider, deployment, form),
      }),
      `${providerLabel(provider)} · ${deploymentLabel(deployment)} 插件安装命令已复制。`,
    );
  };

  const updateActivation = (
    enrollmentId: string,
    patch: Partial<ActivationDraft>,
  ) => {
    setEditedDraftIds((current) => current[enrollmentId] ? current : { ...current, [enrollmentId]: true });
    setActivationDrafts((current) => ({
      ...current,
      [enrollmentId]: {
        ...(current[enrollmentId] ??
          draftForActivation(
            enrollments.find((item) => item.id === enrollmentId)!,
          )),
        ...patch,
      },
    }));
  };

  const activate = async (
    event: FormEvent<HTMLFormElement>,
    enrollment: AgentEnrollment,
  ) => {
    event.preventDefault();
    const showNotice = beginner ? setActivationNotice : setNotice;
    const draft = activationDrafts[enrollment.id];
    if (!draft?.displayName.trim() || !draft.characterVariant) {
      showNotice('请填写展示名并亲自选择一个角色外观。');
      notifyWarning('请填写展示名并亲自选择一个角色外观。');
      return;
    }
    setBusyId(enrollment.id);
    showNotice('');
    try {
      const capabilities = draft.capabilities
        .split(/[,，\n]/)
        .map((item) => item.trim())
        .filter(Boolean);
      const body = await responseBody(
        await fetch(`/api/enrollments/${enrollment.id}/activate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: draft.displayName,
            characterVariant: draft.characterVariant,
            appearancePreset: draft.appearancePreset,
            ...(draft.role.trim() ? { role: draft.role } : {}),
            ...(draft.personalitySummary.trim()
              ? { personalitySummary: draft.personalitySummary }
              : {}),
            ...(capabilities.length ? { capabilities } : {}),
            ...(draft.color.trim() ? { color: draft.color } : {}),
            ownerVisible: draft.ownerVisible === true,
            ...babyGroupChange(membership, enrollment.id, draft.babyGroupKey),
          }),
        }),
      );
      if (!body.enrollment) throw new Error('服务器没有返回已激活 Agent');
      setEnrollments((current) =>
        current.map((item) =>
          item.id === enrollment.id ? body.enrollment! : item,
        ),
      );
      const agentId = body.enrollment.agent?.agentId;
      showNotice('已确认入园，正在带它从门口走进教室。');
      notifySuccess('已确认入园，正在带它从门口走进教室。');
      if (agentId) {
        window.location.assign(welcomeAgentHref(agentId));
      }
    } catch (error) {
      showNotice(notifyError(error, '确认入园失败'));
    } finally {
      setBusyId(null);
    }
  };

  const origin = currentOrigin();
  const providerDetails = AGENT_PROVIDER_CATALOG[newProvider];
  const selectedCliProvider: CliProvider | null = isCliProvider(newProvider)
    ? newProvider
    : null;
  const selectedCommandForm = selectedCliProvider
    ? commandForms[selectedCliProvider]
    : null;
  const selectedSettingsError =
    selectedCliProvider && selectedCommandForm
      ? commandSettingsError(
          selectedCliProvider,
          deployment,
          selectedCommandForm,
        )
      : '';
  const selectedInstallCommand =
    selectedCliProvider && selectedCommandForm
      ? buildPluginInstallCommand({
          provider: selectedCliProvider,
          deployment,
          settings: commandSettings(
            selectedCliProvider,
            deployment,
            selectedCommandForm,
          ),
        })
      : '';
  const selectedInspectionCommand =
    selectedCliProvider && selectedCommandForm
      ? buildRuntimeInspectionCommand({
          provider: selectedCliProvider,
          deployment,
          settings: commandSettings(
            selectedCliProvider,
            deployment,
            selectedCommandForm,
          ),
        })
      : '';

  const updateCommandForm = (patch: Partial<RuntimeCommandFormState>) => {
    if (!selectedCliProvider) return;
    setCommandForms((current) => ({
      ...current,
      [selectedCliProvider]: { ...current[selectedCliProvider], ...patch },
    }));
  };

  const renderReadinessLights = (enrollment: AgentEnrollment) => {
    const readiness = enrollment.readiness;
    if (!readiness) return null;
    const steps = [
      { key: 'credential', label: '① 已生成', done: readiness.credentialIssued },
      { key: 'connected', label: '② AI 已连上', done: readiness.agentConnected },
      { key: 'confirmed', label: '③ 你已确认', done: readiness.ownerConfirmed },
      { key: 'live', label: '④ 宝宝动起来了', done: readiness.liveEventReceived },
    ];
    return (
      <div className="agentReadinessTrack" aria-label="入园实时进度灯">
        <ol className="agentReadinessLights">
          {steps.map((step) => (
            <li
              key={step.key}
              className={
                step.done
                  ? 'agentReadinessStep isDone'
                  : 'agentReadinessStep'
              }
            >
              <span className="agentReadinessDot" aria-hidden="true" />
              <span>{step.label}</span>
            </li>
          ))}
        </ol>
        <p className="agentReadinessNext">{readiness.nextStep}</p>
        {steps.some((step) => !step.done) ? (
          <p className="agentReadinessRefresh">
            {pollStopped && !streamLive ? <span>已经等了一阵子，自动刷新先停了。</span> : null}
            <button type="button" className="parentSecondaryAction" onClick={refreshEnrollmentStatus}>
              🔄 刷新状态
            </button>
          </p>
        ) : null}
        <p className="agentHelpTip">
          💡 {STUCK_REFRESH_TIP}{' '}
          <FeedbackButton
            className="feedbackInlineTrigger"
            agentId={enrollment.agent?.agentId}
            context={{
              enrollmentStatus: enrollment.status,
              readiness: steps.map((step) => `${step.label}${step.done ? '✓' : '✗'}`).join(' '),
            }}
          />
        </p>
      </div>
    );
  };

  const renderMcpConnectionBox = (
    enrollmentId: string,
    secret: McpConnectionSecret,
  ) => {
    const renderAdvancedCopy: CopyRenderer = (label, text, copyLabel, description) => (
      <div className="agentMcpField">
        <span>{label}</span>
        <small>{description}</small>
        <pre className="agentPromptPreview">{text}</pre>
        <div className="agentPairingActions">
          <button className="parentSecondaryAction" type="button" onClick={() => void copyText(text, `${label}已复制。`)}>
            {copyLabel}
          </button>
        </div>
      </div>
    );
    return (
      <div className="agentPairingBox agentPromptBox">
        <div>
          <span className="agentPluginStep">一次性显示 · 刷新页面后不再明文返回</span>
          <h4>把连接信息填进 AI 应用，再发一句入园消息</h4>
        </div>
        <p role="note"><strong>安全提示：</strong>{ACCOUNT_TOKEN_WARNING}想知道幼儿园能看到什么、看不到什么，请看 <a href="/beta-guide#safety-title">安全与隐私说明</a>。</p>
        <p role="note"><strong>对话气泡：</strong>{PRIVATE_BUBBLE_TIP}你和 AI 的对话会以「🔒 仅你可见」的虚线气泡出现在教室里，别的主人和访客都看不到。以后不同主人的 AI 之间的对话会用公开气泡，所有人都能看到。</p>
        <McpClientGuide origin={origin} token={secret.token} renderCopy={renderAdvancedCopy} enrollmentId={enrollmentId} />
        <div className="agentPairingActions">
          <button
            className="parentSecondaryAction"
            type="button"
            onClick={() => void loadEnrollments(false, enrollmentId)}
          >
            刷新 AI 的自我介绍
          </button>
        </div>
      </div>
    );
  };

  const renderActivationForm = (enrollment: AgentEnrollment, activation: ActivationDraft) => {
    const provider = enrollment.provider ?? 'openclaw';
    const providerCatalog = AGENT_PROVIDER_CATALOG[provider];
    const optionalProfileFields = (
      <>
        <BabyRoleSelect
          membership={membership}
          enrollmentId={enrollment.id}
          value={activation.babyGroupKey}
          onChange={(babyGroupKey) => updateActivation(enrollment.id, { babyGroupKey })}
        />
        <label className="parentFullField">
          <span>性格简介（可选）</span>
          <textarea
            maxLength={240}
            value={activation.personalitySummary}
            onChange={(event) =>
              updateActivation(enrollment.id, {
                personalitySummary: event.target.value,
              })
            }
          />
        </label>
        <label className="parentFullField">
          <span>公开能力标签（用逗号分隔，可选）</span>
          <input
            value={activation.capabilities}
            onChange={(event) =>
              updateActivation(enrollment.id, {
                capabilities: event.target.value,
              })
            }
          />
        </label>
      </>
    );
    const colorField = (
      <label>
        <span>标识色（可选）</span>
        <input
          type="color"
          value={activation.color}
          onChange={(event) =>
            updateActivation(enrollment.id, {
              color: event.target.value,
            })
          }
        />
      </label>
    );
    return (
      <form
        className="agentConfirmForm"
        onSubmit={(event) => void activate(event, enrollment)}
      >
        {beginner ? (
          <p>名字和造型会显示在教室里。选好后点「确认入园」。</p>
        ) : <p>
          {providerCatalog.label} · {providerCatalog.identityLabel}：
          <strong>{enrollment.nativeAgentId}</strong>。
          {provider === 'mcp'
            ? '可以等 AI 自我介绍后自动填好，也可以现在直接填写并确认入园。'
            : '请检查并决定哪些资料公开。'}
        </p>}
        <label>
          <span>{beginner ? '在教室里叫什么名字？' : '在教室里的名字'}</span>
          <input
            required
            maxLength={48}
            value={activation.displayName}
            onChange={(event) =>
              updateActivation(enrollment.id, {
                displayName: event.target.value,
              })
            }
          />
        </label>
        {beginner ? (
          <details className={styles.optionalProfile}>
            <summary>查看其他会公开的资料（可选）</summary>
            <div className="agentConfirmForm">
              {optionalProfileFields}
              {colorField}
            </div>
          </details>
        ) : optionalProfileFields}
        <fieldset className="agentVariantField parentFullField">
          <legend>{beginner ? '选一个你喜欢的造型' : '由主人选择角色外观'}</legend>
          {enrollment.draftProfile?.characterVariant ? (
            <p>
              AI 建议：
              {VARIANT_LABELS[enrollment.draftProfile.characterVariant]}
              。建议不会自动选中。
            </p>
          ) : null}
          <div className="agentVariantOptions">
            {(Object.keys(VARIANT_LABELS) as CharacterVariant[]).map(
              (variant) => {
                const lock = characterLock(membership, variant, undefined, enrollment.id);
                return (
                <label key={variant} className={lock.locked ? 'agentVariantLocked' : undefined} title={lock.label || undefined}>
                  <input
                    type="radio"
                    name={`variant-${enrollment.id}`}
                    value={variant}
                    disabled={lock.locked}
                    checked={activation.characterVariant === variant}
                    onChange={() =>
                      updateActivation(enrollment.id, {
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
          idPrefix={`activation-${enrollment.id}`}
          characterVariant={activation.characterVariant}
          value={activation.appearancePreset}
          disabled={busyId !== null}
          onChange={(appearancePreset) =>
            updateActivation(enrollment.id, { appearancePreset })
          }
        />
        {!beginner && colorField}
        <AgentOwnerVisibilityField
          checked={activation.ownerVisible === true}
          disabled={busyId !== null}
          onChange={(ownerVisible) => updateActivation(enrollment.id, { ownerVisible })}
        />
        <div className="agentConfirmActions">
          <button
            className="parentPrimaryAction"
            type="submit"
            disabled={busyId !== null || !activation.characterVariant}
          >
            {busyId === enrollment.id ? '确认中…' : beginner ? '确认入园' : '确认资料并入园'}
          </button>
        </div>
        {beginner && activationNotice ? (
          <p className="parentNotice parentFullField" role="status">{activationNotice}</p>
        ) : null}
      </form>
    );
  };

  if (beginner) {
    const unfinished = enrollments.filter((item) =>
      item.status === 'draft' || item.status === 'awaiting_pairing' || item.status === 'pending_parent_confirmation',
    );
    const enrollment = startAnother ? undefined :
      unfinished.find((item) => item.id === beginnerEnrollmentId) ?? unfinished[0];
    const provider = enrollment?.provider ?? (enrollment ? "openclaw" : selectedProvider);
    const pairing = enrollment && pairingSecrets[enrollment.id];
    const connection = enrollment && mcpSecrets[enrollment.id];
    const activation = enrollment && activationDrafts[enrollment.id];
    const readyToConfirm = enrollment?.status === 'pending_parent_confirmation';

    const copyItem = (label: string, text: string, copyLabel: string, description: string) => (
      <div className={styles.copyItem}>
        <div className={styles.copyRow}>
          <div><strong>{label}</strong><p>{description}</p></div>
          <button className="parentPrimaryAction" type="button"
            onClick={() => void copyText(text, label + '已复制。' + description)}>
            {copyLabel}
          </button>
        </div>
        <details className={styles.copyFallback}>
          <summary aria-label={"手动复制" + label}>手动复制</summary>
          <pre className="agentPromptPreview">{text}</pre>
        </details>
      </div>
    );

    const selection = (
      <fieldset className={styles.providerChoices}>
        <legend>你平时用的是哪个 AI？</legend>
        {BEGINNER_PROVIDER_ORDER.map((option) => (
          <label key={option}>
            <input type="radio" name="beginner-provider" value={option}
              checked={selectedProvider === option} onChange={() => setNewProvider(option)}
              disabled={busyId !== null} />
            <span>{BEGINNER_PROVIDER_LABELS[option]}</span>
          </label>
        ))}
        <p>如果不确定，先看看你平时打开的 AI 应用叫什么。</p>
      </fieldset>
    );

    return (
      <ol className={styles.stepList}>
        <li className={"parentCard " + styles.step}>
          <div>
            <h2>选你的 AI</h2>
            {enrollment ? (
              <div className={styles.stepBody}>
                {unfinished.length > 1 ? (
                  <label className={styles.enrollmentChoice}>
                    <span>继续哪次接入？</span>
                    <select value={enrollment.id} disabled={busyId !== null}
                      onChange={(event) => { setBeginnerEnrollmentId(event.target.value); setActivationNotice(''); setNotice(''); }}>
                      {unfinished.map((item, index) => (
                        <option key={item.id} value={item.id}>
                          {BEGINNER_PROVIDER_LABELS[item.provider ?? 'openclaw']}
                          {item.draftProfile?.displayName ? " · " + item.draftProfile.displayName : " · 申请 " + (unfinished.length - index)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : <p>已选择 <strong>{provider && BEGINNER_PROVIDER_LABELS[provider]}</strong></p>}
                <button className="parentTextLink" type="button" disabled={busyId !== null}
                  onClick={() => { setStartAnother(true); setNewProvider(null); setActivationNotice(''); setNotice(''); }}>
                  添加另一个 AI
                </button>
              </div>
            ) : loading && !enrollments.length ? (
              <p role="status">正在查看你有没有未完成的申请…</p>
            ) : (
              <div className={styles.stepBody}>
                {selection}
                <div className="parentFormActions">
                  <button className="parentPrimaryAction" type="button"
                    disabled={busyId !== null || !selectedProvider}
                    onClick={async () => {
                      if (!selectedProvider) return;
                      await createEnrollment(selectedProvider);
                      connectionHeading.current?.focus();
                    }}>
                    {busyId !== null ? '正在准备…' : '开始接入'}
                  </button>
                  {unfinished.length ? (
                    <button className="parentSecondaryAction" type="button" onClick={() => setStartAnother(false)} disabled={busyId !== null}>
                      继续已有申请
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </li>
        <li className={"parentCard " + styles.step}>
          <div>
            <h2 ref={connectionHeading} tabIndex={-1}>连上你的 AI</h2>
            <div className={styles.stepBody}>
              {enrollment ? renderReadinessLights(enrollment) : null}
              {enrollment ? <><p role="note"><strong>安全提示：</strong>{ACCOUNT_TOKEN_WARNING}想知道幼儿园能看到什么、看不到什么，请看 <a href="/beta-guide#safety-title">安全与隐私说明</a>。</p><p role="note"><strong>对话气泡：</strong>{PRIVATE_BUBBLE_TIP}你和 AI 的对话会以「🔒 仅你可见」的虚线气泡出现在教室里，别的主人和访客都看不到。以后不同主人的 AI 之间的对话会用公开气泡，所有人都能看到。</p></> : null}
              {!enrollment ? <p>先在上一步选好 AI，接入信息会出现在这里。</p> :
                provider === 'mcp' ? (
                  connection ? (
                    <>
                      <McpClientGuide origin={origin} token={connection.token} renderCopy={copyItem} enrollmentId={enrollment.id} />
                    </>
                  ) : (
                    <>
                      <p>{readyToConfirm ? '如果已经在 AI 应用里保存了连接，可以继续第三步。还没填完的话，可以重新生成连接信息。' : '先准备好要填进 AI 应用的信息。'}</p>
                      <button className="parentPrimaryAction" type="button" disabled={busyId !== null}
                        onClick={() => void issueMcpSecret(enrollment.id, readyToConfirm)}>
                        {readyToConfirm ? '重新生成连接信息' : '准备连接信息'}
                      </button>
                    </>
                  )
                ) : readyToConfirm ? (
                  <p role="status">你的 AI 已经连上了。继续下一步，给它选名字和造型。</p>
                ) : pairing && !enrollment.pairingExpired && provider ? (
                  <>
                    <p>打开你平时和这个 AI 聊天的窗口。复制下面的消息，粘贴进去并发送，然后等它回复。</p>
                    {provider === 'openclaw' || provider === 'hermes' ? (
                      <label className={styles.promptField}>
                        <span className={styles.promptFieldLabel}>要接入的 bot<em>选填</em></span>
                        <input
                          className={styles.promptFieldInput}
                          value={nativeAgentIds[enrollment.id] ?? ''}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={provider === 'openclaw' ? '例如 main 或 longbao' : '例如 default 或 longbao'}
                          maxLength={64}
                          onChange={(event) =>
                            setNativeAgentIds((current) => ({
                              ...current,
                              [enrollment.id]: event.target.value,
                            }))
                          }
                        />
                        <small>
                          {provider === 'openclaw'
                            ? <>你有多个 bot 时填写：<code>openclaw agents list</code> 的 ID 列（不是展示名）。填了会写进下面的消息，AI 就只会配对这个 bot。</>
                            : <>你有多个 profile 时填写：<code>hermes profile list</code> 里的 profile 名。填了会写进下面的消息，AI 就只会配对这个 profile。</>}
                          {(nativeAgentIds[enrollment.id] ?? '').trim() && !normalizeTargetBotId(nativeAgentIds[enrollment.id]) ? <span className={styles.promptFieldError} role="alert">格式不对：只能用字母、数字和 . _ : -，不会写进消息。</span> : null}
                        </small>
                      </label>
                    ) : null}
                    {provider === 'openclaw' || provider === 'hermes' ? (
                      <label className={styles.promptField}>
                        <span className={styles.promptFieldLabel}>AI 装在哪台电脑上<em>选填</em></span>
                        <input
                          className={styles.promptFieldInput}
                          value={hostLogins[enrollment.id] ?? ''}
                          placeholder="例如 ssh winnie@winnie.local"
                          maxLength={200}
                          autoComplete="off"
                          spellCheck={false}
                          onChange={(event) =>
                            setHostLogins((current) => ({
                              ...current,
                              [enrollment.id]: event.target.value,
                            }))
                          }
                        />
                        <small>
                          如果帮你操作的 AI 和要入园的 AI 不在同一台电脑上（比如用笔记本上的 AI 帮家里小主机上的 bot 入园），就把登录那台电脑的方式填在这里，格式是 <code>ssh 用户名@电脑名</code>。填了会写进下面的消息，提醒它先登录那台电脑再动手。不填的话，消息里也会提醒它先确认电脑，不确定就来问你。<strong>不要填密码。</strong>
                          {(hostLogins[enrollment.id] ?? '').trim() && !normalizeHostLogin(hostLogins[enrollment.id]) ? <span className={styles.promptFieldError} role="alert">格式不对：请写成 ssh 用户名@电脑名（可加 -p 端口），不会写进消息。</span> : null}
                        </small>
                      </label>
                    ) : null}
                    {copyItem('入园消息', buildOnboardingPrompt({ provider, endpoint: origin, pairingCode: pairing.code, shareReplies: shareReplies[enrollment.id] ?? true, targetBotId: nativeAgentIds[enrollment.id], hostLogin: hostLogins[enrollment.id] }), '复制入园消息', '只发到你自己 AI 的私聊。消息里的入园码 15 分钟内有效。')}
                    <button className="parentTextLink" type="button" disabled={busyId !== null} onClick={() => void issueCode(enrollment.id)}>重新生成入园消息</button>
                  </>
                ) : (
                  <>
                    {enrollment.pairingExpired ? (
                      <p className="pairingExpiredNotice" role="alert">
                        <strong>⚠️ 原来的入园消息过期了，请生成一条新的。</strong>
                        <span>发到原来的聊天窗口就行，AI 会接着做，不会从头来。</span>
                      </p>
                    ) : (
                      <p>准备一条消息，稍后直接发给你的 AI。</p>
                    )}
                    <button className="parentPrimaryAction" type="button" disabled={busyId !== null} onClick={() => void issueCode(enrollment.id)}>
                      生成入园消息
                    </button>
                  </>
                )
              }
              {enrollment && !(readyToConfirm && provider !== "mcp") ? (
                <p>找不到设置，或者 AI 说它无法继续？
                  <button className="parentTextLink" type="button" onClick={showOriginalGuide}>打开原版指南</button>
                </p>
              ) : null}
              {notice ? <p className="parentNotice" role="status">{notice}</p> : null}
            </div>
          </div>
        </li>
        <li className={"parentCard " + styles.step}>
          <div>
            <h2>选造型，确认入园</h2>
            {readyToConfirm && enrollment && activation ? (
              <>
                {provider === 'mcp' ? <p>等 AI 回复准备好了，再确认入园。</p> : null}
                {renderActivationForm(enrollment, activation)}
              </>
            ) : <p>等 AI 连上后，名字和造型选项会自动出现。请留着这个页面。</p>}
          </div>
        </li>
      </ol>
    );
  }

  return (
    <section className="parentCard agentEnrollmentPanel">
      <div className="parentCardHeading">
        <div>
          <p className="eyebrow">Agent enrollment</p>
          <h2>带一个 AI 入园</h2>
        </div>
        <button
          className="parentPrimaryAction"
          type="button"
          disabled={busyId !== null}
          onClick={() => void createEnrollment(newProvider)}
        >
          {busyId === 'new'
            ? '生成中…'
            : newProvider === 'mcp'
              ? '准备连接信息'
              : '添加 AI'}
        </button>
      </div>
      <p className="parentIntro">
        选你用的 AI，点右上角按钮，把生成的内容交给它，再回来起名、选造型。你确认之前，它不会出现在教室里。
      </p>

      <fieldset className="agentVariantField">
        <legend>你用的是哪个 AI？</legend>
        <div className="agentProviderCards">
          {PROVIDER_ORDER.map((provider) => (
            <label
              key={provider}
              className={
                newProvider === provider
                  ? 'agentProviderCard isSelected'
                  : 'agentProviderCard'
              }
            >
              <input
                type="radio"
                name="new-agent-provider"
                value={provider}
                checked={newProvider === provider}
                onChange={() => setNewProvider(provider)}
              />
              <span>
                <strong>{providerLabel(provider)}</strong>
                <small>{PROVIDER_SUBTITLES[provider]}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {newProvider === 'mcp' ? (
        <div className="agentPairingBox agentPluginSetup">
          <div>
            <span className="agentPluginStep">不用装东西 · 约 1 分钟</span>
            <h3>其他 AI 应用：填好连接就能入园</h3>
          </div>
          <p>
            点上方「准备连接信息」，把页面给出的连接地址和连接密钥填进 AI 应用的「连接器」设置，再把入园消息发给它。
          </p>
          <p>
            给 AI 看的详细步骤：
            <a
              href={buildJoinGuideUrl('mcp', origin)}
              target="_blank"
              rel="noreferrer"
            >
              <code>/join/mcp.md</code>
            </a>
          </p>
        </div>
      ) : (
        <>
          <div className="agentPairingBox agentPluginSetup">
            <div>
              <span className="agentPluginStep">推荐 · 约 2 分钟</span>
              <h3>发一段话，让 {providerDetails.label} 自己配好</h3>
            </div>
            <p>
              点上方「添加 AI」生成入园消息，复制发给你的{' '}
              {providerDetails.label}。它会按{' '}
              <a
                href={buildJoinGuideUrl(newProvider, origin)}
                target="_blank"
                rel="noreferrer"
              >
                <code>{`/join/${newProvider}.md`}</code>
              </a>
              里的步骤自己装好插件、完成配对。
            </p>
          </div>

          <details className="agentManualDetails">
            <summary>
              手动 / 排障模式：在服务器终端亲自安装插件与配置 Docker 参数
            </summary>
            <div className="agentManualBody">
              <fieldset className="agentVariantField">
                <legend>它安装在哪里？</legend>
                <div className="agentVariantOptions agentDeploymentOptions">
                  {AGENT_DEPLOYMENTS.map((candidate) => (
                    <label key={candidate}>
                      <input
                        type="radio"
                        name="new-agent-deployment"
                        value={candidate}
                        checked={deployment === candidate}
                        onChange={() => setDeployment(candidate)}
                      />
                      <span>{deploymentLabel(candidate)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {selectedCliProvider && selectedCommandForm ? (
                <fieldset className="agentVariantField agentCommandSettings">
                  <legend>手动终端命令参数</legend>
                  <p>
                    只在浏览器本地拼接终端命令，不会把服务器路径或服务名提交给幼儿园。
                  </p>
                  {deployment === 'docker' ? (
                    <div className="agentCommandSettingsGrid">
                      <label>
                        <span>Docker Compose 目录（手动模式必填）</span>
                        <input
                          value={selectedCommandForm.composeDirectory}
                          placeholder={
                            selectedCliProvider === 'hermes'
                              ? '/opt/docker/hermes-agent'
                              : '/opt/docker/openclaw'
                          }
                          onChange={(event) =>
                            updateCommandForm({
                              composeDirectory: event.target.value,
                            })
                          }
                        />
                        <small>
                          获取：执行下方第 1 段，复制目标 runtime 那一行的{' '}
                          <code>dir=</code> 值。
                        </small>
                      </label>
                      <label>
                        <span>Gateway 服务名</span>
                        <input
                          value={selectedCommandForm.gatewayService}
                          onChange={(event) =>
                            updateCommandForm({
                              gatewayService: event.target.value,
                            })
                          }
                        />
                        <small>
                          获取：复制 Gateway 容器所在行的 <code>service=</code> 值。
                        </small>
                      </label>
                      {selectedCliProvider === 'openclaw' ? (
                        <label>
                          <span>OpenClaw CLI 服务名</span>
                          <input
                            value={selectedCommandForm.cliService}
                            onChange={(event) =>
                              updateCommandForm({
                                cliService: event.target.value,
                              })
                            }
                          />
                          <small>
                            获取：复制 CLI 容器所在行的 <code>service=</code> 值。
                          </small>
                        </label>
                      ) : (
                        <label>
                          <span>容器内 HERMES_HOME</span>
                          <input
                            value={selectedCommandForm.hermesDockerHome}
                            placeholder="/opt/data 或 /opt/data/profiles/YOUR_PROFILE"
                            onChange={(event) =>
                              updateCommandForm({
                                hermesDockerHome: event.target.value,
                              })
                            }
                          />
                          <small>
                            获取：执行下方第 2 段，复制 <code>HERMES_HOME=</code> 值。
                          </small>
                        </label>
                      )}
                      <label className="agentCommandSettingsWide">
                        <span>Compose 文件列表（可选，每行一个）</span>
                        <textarea
                          value={selectedCommandForm.composeFiles}
                          placeholder={
                            'docker-compose.yml\ndocker-compose.override.yml'
                          }
                          onChange={(event) =>
                            updateCommandForm({
                              composeFiles: event.target.value,
                            })
                          }
                        />
                        <small>
                          留空使用 Docker Compose 自动发现；多个文件按原顺序每行一个。
                        </small>
                      </label>
                    </div>
                  ) : selectedCliProvider === 'hermes' ? (
                    <label>
                      <span>命名 profile 的 HERMES_HOME（可选）</span>
                      <input
                        value={selectedCommandForm.hermesHostHome}
                        placeholder="/home/hermes/.hermes/profiles/YOUR_PROFILE"
                        onChange={(event) =>
                          updateCommandForm({
                            hermesHostHome: event.target.value,
                          })
                        }
                      />
                      <small>默认 profile 请留空；命名 profile 填绝对路径。</small>
                    </label>
                  ) : (
                    <p>
                      OpenClaw 宿主机插件安装命令无需替换部署参数；手动配对时只需填写
                      Agent ID。
                    </p>
                  )}
                  {selectedSettingsError ? (
                    <p className="agentCommandSettingsError">
                      {selectedSettingsError}
                    </p>
                  ) : null}
                  <div className="agentCommandLookup">
                    <strong>环境检查命令</strong>
                    <code className="agentPairingCommand agentInspectionCommand">
                      {selectedInspectionCommand}
                    </code>
                  </div>
                  <div className="agentCommandLookup">
                    <strong>
                      手动插件安装命令（{providerDetails.label} ·{' '}
                      {deploymentLabel(deployment)}）
                    </strong>
                    <code className="agentPairingCommand">
                      {selectedInstallCommand}
                    </code>
                    <div className="agentPairingActions">
                      <button
                        className="parentSecondaryAction"
                        type="button"
                        disabled={Boolean(selectedSettingsError)}
                        onClick={() =>
                          void copyPluginInstallCommand(selectedCliProvider)
                        }
                      >
                        复制插件安装命令
                      </button>
                    </div>
                  </div>
                </fieldset>
              ) : null}
            </div>
          </details>
        </>
      )}

      {loading ? <p className="parentStatus">正在读取你的 AI…</p> : null}
      {!loading && enrollments.length === 0 ? (
        <div className="agentEmptyState">
          <span aria-hidden="true">🤖</span>
          <p>
            还没有入园申请。点上方“
            {newProvider === 'mcp' ? '准备连接信息' : '添加 AI'}”开始。
          </p>
        </div>
      ) : null}

      <div className="agentEnrollmentList">
        {enrollments.map((enrollment, index) => {
          const secret = pairingSecrets[enrollment.id];
          const mcpSecret = mcpSecrets[enrollment.id];
          const nativeAgentId = nativeAgentIds[enrollment.id] ?? '';
          const provider = enrollment.provider ?? 'openclaw';
          const providerCatalog = AGENT_PROVIDER_CATALOG[provider];
          const cliProvider = isCliProvider(provider) ? provider : null;
          const enrollmentCommandForm = cliProvider
            ? commandForms[cliProvider]
            : null;
          const enrollmentSettingsError =
            cliProvider && enrollmentCommandForm
              ? commandSettingsError(
                  cliProvider,
                  deployment,
                  enrollmentCommandForm,
                )
              : '';
          const manualCommand =
            secret && cliProvider && enrollmentCommandForm
              ? buildRuntimePairingCommand({
                  provider: cliProvider,
                  deployment,
                  pairingCode: secret.code,
                  endpoint: origin,
                  nativeAgentId: nativeAgentId.trim() || undefined,
                  shareReplies: shareReplies[enrollment.id] ?? true,
                  settings: commandSettings(
                    cliProvider,
                    deployment,
                    enrollmentCommandForm,
                  ),
                })
              : '';
          const onboardingPrompt =
            secret && cliProvider
              ? buildOnboardingPrompt({
                  provider: cliProvider,
                  endpoint: origin,
                  pairingCode: secret.code,
                  shareReplies: shareReplies[enrollment.id] ?? true,
                  targetBotId: nativeAgentId,
                })
              : '';
          const activation = activationDrafts[enrollment.id];

          return (
            <article className="agentEnrollmentCard" key={enrollment.id}>
              <div className="agentEnrollmentTitle">
                <strong>
                  {enrollment.agent?.displayName ??
                    enrollment.draftProfile?.displayName ??
                    `AI Agent ${index + 1}`}
                </strong>
                <div className="agentEnrollmentTitleActions">
                  <span
                    className={`agentEnrollmentBadge status-${enrollment.status}`}
                  >
                    {enrollment.status === 'draft'
                      ? '准备接入'
                      : enrollment.status === 'awaiting_pairing'
                        ? `等待 ${providerCatalog.label}`
                        : enrollment.status === 'pending_parent_confirmation'
                          ? '等待主人确认'
                          : enrollment.status === 'active'
                            ? '已入园'
                            : enrollment.status}
                  </span>
                  {enrollment.status === 'draft' ||
                  enrollment.status === 'awaiting_pairing' ? (
                    <button
                      className="agentEnrollmentDelete"
                      type="button"
                      disabled={busyId !== null}
                      aria-label={`删除 ${enrollment.agent?.displayName ?? enrollment.draftProfile?.displayName ?? `AI Agent ${index + 1}`} 入园申请`}
                      onClick={() => void deleteEnrollment(enrollment)}
                    >
                      {busyId === enrollment.id ? '删除中…' : '删除'}
                    </button>
                  ) : enrollment.status === 'pending_parent_confirmation' ? (
                    <button
                      className="agentEnrollmentDelete"
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void archivePendingEnrollment(enrollment)}
                    >
                      {busyId === enrollment.id ? '撤销中…' : '撤销'}
                    </button>
                  ) : null}
                </div>
              </div>

              {renderReadinessLights(enrollment)}

              {enrollment.status === 'draft' ? (
                provider === 'mcp' ? (
                  <button
                    className="parentPrimaryAction"
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void issueMcpSecret(enrollment.id, false)}
                  >
                    准备连接信息
                  </button>
                ) : (
                  <button
                    className="parentSecondaryAction"
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void issueCode(enrollment.id)}
                  >
                    生成入园消息
                  </button>
                )
              ) : null}

              {enrollment.status === 'awaiting_pairing' && cliProvider ? (
                <div className="agentPairingBox agentPromptBox">
                  {secret ? (
                    <>
                      <div className="agentPairingHeaderRow">
                        <div>
                          <span className="agentPluginStep">
                            推荐 · 复制发给你的 {providerCatalog.label}
                          </span>
                          <div className="agentPairingCode">{secret.code}</div>
                        </div>
                        <p>
                          有效期至{' '}
                          {new Date(secret.expiresAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>

                      {cliProvider === 'hermes' ? (
                        <label className="agentCheckboxRow">
                          <input
                            type="checkbox"
                            checked={shareReplies[enrollment.id] ?? true}
                            onChange={(event) =>
                              setShareReplies((current) => ({
                                ...current,
                                [enrollment.id]: event.target.checked,
                              }))
                            }
                          />
                          <span>
                            在教室里显示它的回复气泡（清洗并截断到 280 字，只有你自己看得到，默认开启）
                          </span>
                        </label>
                      ) : null}

                      <pre className="agentPromptPreview">
                        {onboardingPrompt}
                      </pre>
                      <div className="agentPairingActions">
                        <button
                          className="parentPrimaryAction"
                          type="button"
                          onClick={() =>
                            void copyText(
                              onboardingPrompt,
                              `入园消息已复制，直接发给你的 ${providerCatalog.label} 即可。`,
                            )
                          }
                        >
                          复制入园消息
                        </button>
                        <button
                          className="parentSecondaryAction"
                          type="button"
                          onClick={() => void loadEnrollments()}
                        >
                          检查配对状态
                        </button>
                      </div>

                      <details className="agentManualDetails">
                        <summary>
                          手动在终端执行配对命令（{deploymentLabel(deployment)}）
                        </summary>
                        <div className="agentManualBody">
                          {providerCatalog.needsNativeAgentId ? (
                            <label>
                              <span>要配对的 {providerCatalog.identityLabel}</span>
                              <input
                                value={nativeAgentId}
                                placeholder="例如 main、design 或 frontend"
                                onChange={(event) =>
                                  setNativeAgentIds((current) => ({
                                    ...current,
                                    [enrollment.id]: event.target.value,
                                  }))
                                }
                              />
                              <small>
                                复制 <code>openclaw agents list</code> 的 ID 列，不要填写展示名。
                              </small>
                            </label>
                          ) : null}
                          {enrollmentSettingsError ? (
                            <p className="agentCommandSettingsError">
                              {enrollmentSettingsError}
                            </p>
                          ) : null}
                          <code className="agentPairingCommand">
                            {manualCommand}
                          </code>
                          <div className="agentPairingActions">
                            <button
                              className="parentSecondaryAction"
                              type="button"
                              disabled={
                                Boolean(enrollmentSettingsError) ||
                                (providerCatalog.needsNativeAgentId &&
                                  !nativeAgentId.trim())
                              }
                              onClick={() => void copyCommand(enrollment)}
                            >
                              复制手动配对命令
                            </button>
                          </div>
                        </div>
                      </details>
                    </>
                  ) : (
                    <>
                      <p>
                        原配对码只显示一次，刷新后不会从服务器取回。
                        {enrollment.pairingExpired ? '它已经过期。' : ''}
                      </p>
                      <button
                        className="parentSecondaryAction"
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => void issueCode(enrollment.id)}
                      >
                        重新生成入园消息
                      </button>
                    </>
                  )}
                </div>
              ) : null}

              {provider === 'mcp' && mcpSecret
                ? renderMcpConnectionBox(enrollment.id, mcpSecret)
                : null}

              {provider === 'mcp' &&
              !mcpSecret &&
              enrollment.status === 'pending_parent_confirmation' ? (
                <div className="agentPairingBox">
                  <p>
                    连接密钥只显示一次，刷新后就看不到了。还没复制的话可以重新生成（旧的会失效），或者先在下方确认入园。
                  </p>
                  <div className="agentPairingActions">
                    <button
                      className="parentSecondaryAction"
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void issueMcpSecret(enrollment.id, true)}
                    >
                      重新生成连接密钥
                    </button>
                    <button
                      className="parentSecondaryAction"
                      type="button"
                      onClick={() => void loadEnrollments(false, enrollment.id)}
                    >
                      刷新 AI 的自我介绍
                    </button>
                  </div>
                </div>
              ) : null}

              {enrollment.status === 'pending_parent_confirmation' && activation
                ? renderActivationForm(enrollment, activation)
                : null}

              {enrollment.status === 'active' && enrollment.agent ? (
                <div className="agentActiveSummary">
                  <span aria-hidden="true">✅</span>
                  <div>
                    <strong>{enrollment.agent.displayName} 已入园</strong>
                    <p>
                      {providerCatalog.label} · {providerCatalog.identityLabel}：
                      {enrollment.nativeAgentId} · 外观：
                      {VARIANT_LABELS[enrollment.agent.characterVariant]} ·{' '}
                      {appearancePresetLabelForVariant(
                        enrollment.agent.characterVariant,
                        enrollment.agent.appearancePreset ?? 'classic',
                      )}
                    </p>
                    <p>
                      {provider === 'mcp'
                        ? '已在园。AI 每次报告自己在忙什么，教室里的宝宝都会跟着动。'
                        : '已在园。打开教室就能看到它现在在做什么。'}
                    </p>
                    <p className="agentHelpTip">
                      💡 {OWNERSHIP_REFRESH_TIP}{' '}
                      <FeedbackButton
                        className="feedbackInlineTrigger"
                        agentId={enrollment.agent.agentId}
                        context={{ enrollmentStatus: enrollment.status }}
                      />
                    </p>
                    {provider === 'mcp' ? (
                      <div className="agentPairingActions">
                        <button
                          className="parentSecondaryAction"
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void issueMcpSecret(enrollment.id, true)}
                        >
                          更换连接密钥
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      {notice ? (
        <p
          className={
            notice.includes('失败') || notice.includes('错误')
              ? 'parentError'
              : 'parentNotice'
          }
        >
          {notice}
        </p>
      ) : null}
    </section>
  );
}
