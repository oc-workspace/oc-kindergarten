// 宝宝互动（像《模拟人生》那样）：点别人的宝宝，在菜单里选一个互动，自己的宝宝走过去，两只宝宝一起做反应。
// 前后端共用的纯函数：互动种类和台词、两类互动（动画气泡 / 以后的 AI 对话）、可见范围、谁能开放互动。

/** 互动的两类：现在只有动画和气泡；AI 对话（例如请教问题时对方宝宝真的回答）先预留，见 docs/todo */
export const INTERACTION_CATEGORIES = ['animation', 'ai'] as const;
export type InteractionCategory = (typeof INTERACTION_CATEGORIES)[number];

export const INTERACTION_CATEGORY_LABELS: Record<InteractionCategory, string> = {
  animation: '动画和气泡互动（打招呼、击掌、抱抱……）',
  ai: 'AI 对话互动（以后开放：比如请教问题时，对方宝宝真的回答）',
};

export const INTERACTION_KINDS = ['greet', 'highfive', 'hug', 'ask', 'play'] as const;
export type InteractionKind = (typeof INTERACTION_KINDS)[number];

export interface InteractionKindSpec {
  icon: string;
  label: string;
  category: InteractionCategory;
  /** 发起的宝宝说的话；{target} 换成对方名字 */
  actorLine: string;
  /** 对方宝宝的反应；{actor} 换成发起者名字 */
  targetLine: string;
  /** 教室提示，例如「A 向 B 打招呼」 */
  notice: string;
}

export const INTERACTION_KIND_SPECS: Record<InteractionKind, InteractionKindSpec> = {
  greet: {
    icon: '👋',
    label: '打招呼',
    category: 'animation',
    actorLine: '👋 你好呀，{target}！',
    targetLine: '👋 你好，{actor}！',
    notice: '{actor} 向 {target} 打招呼',
  },
  highfive: {
    icon: '✋',
    label: '击掌',
    category: 'animation',
    actorLine: '✋ {target}，来击个掌！',
    targetLine: '✋ 啪！耶～',
    notice: '{actor} 和 {target} 击掌',
  },
  hug: {
    icon: '🤗',
    label: '抱抱',
    category: 'animation',
    actorLine: '🤗 {target}，抱抱～',
    targetLine: '🤗 抱抱！好温暖～',
    notice: '{actor} 抱了抱 {target}',
  },
  ask: {
    icon: '🙋',
    label: '请教问题',
    // 现在只有动画和气泡；以后改成 'ai'，让对方宝宝真的回答
    category: 'animation',
    actorLine: '🙋 {target}，可以请教你一个问题吗？',
    targetLine: '😊 当然可以，慢慢说～',
    notice: '{actor} 向 {target} 请教问题',
  },
  play: {
    icon: '🧸',
    label: '一起玩',
    category: 'animation',
    actorLine: '🧸 {target}，我们一起玩吧！',
    targetLine: '🎉 好呀，一起玩！',
    notice: '{actor} 找 {target} 一起玩',
  },
};

export function isInteractionKind(value: unknown): value is InteractionKind {
  return typeof value === 'string' && (INTERACTION_KINDS as readonly string[]).includes(value);
}

const NAME_MAX = 24;
function shortName(name: string): string {
  const chars = Array.from(name.trim());
  return chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX).join('')}…` : chars.join('');
}

export function fillInteractionText(template: string, actorName: string, targetName: string): string {
  return template.split('{actor}').join(shortName(actorName)).split('{target}').join(shortName(targetName));
}

/**
 * 互动的可见范围：
 * - public：教室里所有人都能看到
 * - participants：只有双方主人能看到
 */
export const INTERACTION_VISIBILITIES = ['public', 'participants'] as const;
export type InteractionVisibility = (typeof INTERACTION_VISIBILITIES)[number];

/** 主人对两类互动的公开设置：动画气泡默认公开，AI 对话默认只有双方 */
export interface OwnerInteractionPrefs {
  animationPublic: boolean;
  aiPublic: boolean;
}

export const DEFAULT_OWNER_INTERACTION_PREFS: OwnerInteractionPrefs = { animationPublic: true, aiPublic: false };

/** 两边主人都允许公开时才公开；只要有一方关掉，就只有双方主人能看到 */
export function interactionVisibility(
  category: InteractionCategory,
  actorOwner: OwnerInteractionPrefs,
  targetOwner: OwnerInteractionPrefs,
): InteractionVisibility {
  const allow = (prefs: OwnerInteractionPrefs) => (category === 'animation' ? prefs.animationPublic : prefs.aiPublic);
  return allow(actorOwner) && allow(targetOwner) ? 'public' : 'participants';
}

export function parseOwnerInteractionPrefsPatch(
  input: unknown,
): { ok: true; value: Partial<OwnerInteractionPrefs> } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, error: '请求体必须是对象' };
  const record = input as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0 || keys.some((key) => key !== 'animationPublic' && key !== 'aiPublic')) {
    return { ok: false, error: '只能修改 animationPublic 和 aiPublic' };
  }
  const value: Partial<OwnerInteractionPrefs> = {};
  for (const key of keys as Array<keyof OwnerInteractionPrefs>) {
    if (typeof record[key] !== 'boolean') return { ok: false, error: `${key} 必须是布尔值` };
    value[key] = record[key] as boolean;
  }
  return { ok: true, value };
}

/** 全站互动设置（园长在管理后台改）：是否开启互动功能；老师的宝宝能不能开放互动（暂时关，以后园长可以打开） */
export interface InteractionSettings {
  enabled: boolean;
  teachersCanOpen: boolean;
}

export const DEFAULT_INTERACTION_SETTINGS: InteractionSettings = { enabled: false, teachersCanOpen: false };

export function sanitizeInteractionSettings(value: unknown): InteractionSettings {
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    enabled: record.enabled === true,
    teachersCanOpen: record.teachersCanOpen === true,
  };
}

export function parseInteractionSettingsPatch(
  input: unknown,
): { ok: true; value: Partial<InteractionSettings> } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, error: '请求体必须是对象' };
  const record = input as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0 || keys.some((key) => key !== 'enabled' && key !== 'teachersCanOpen')) {
    return { ok: false, error: '只能修改 enabled 和 teachersCanOpen' };
  }
  const value: Partial<InteractionSettings> = {};
  for (const key of keys as Array<keyof InteractionSettings>) {
    if (typeof record[key] !== 'boolean') return { ok: false, error: `${key} 必须是布尔值` };
    value[key] = record[key] as boolean;
  }
  return { ok: true, value };
}

/**
 * 这个主人的宝宝能不能开放互动：功能要先开启；园长的宝宝可以；老师的宝宝要园长打开「允许老师开放」；家长的宝宝暂时不行。
 * 返回 null 表示可以，否则是给主人看的原因。
 */
export function interactionOpenBlockedReason(ownerGroupKey: string | null | undefined, settings: InteractionSettings): string | null {
  if (!settings.enabled) return '互动功能还没开启，需要先找园长或老师来开启。';
  if (ownerGroupKey === 'principal') return null;
  if (ownerGroupKey === 'teacher') {
    return settings.teachersCanOpen ? null : '老师的宝宝暂时还不能开放互动，需要园长在管理后台打开「允许老师开放互动」。';
  }
  return '目前只有园长和老师的宝宝可以开放互动，有需要请找园长或老师。';
}

/** 发起互动的请求：{ actorAgentId, targetAgentId, kind } */
export interface InteractionRequest {
  actorAgentId: string;
  targetAgentId: string;
  kind: InteractionKind;
}

const AGENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export function parseInteractionRequest(input: unknown): { ok: true; value: InteractionRequest } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, error: '请求体必须是对象' };
  const record = input as Record<string, unknown>;
  if (Object.keys(record).some((key) => !['actorAgentId', 'targetAgentId', 'kind'].includes(key))) {
    return { ok: false, error: '只能传 actorAgentId、targetAgentId 和 kind' };
  }
  if (typeof record.actorAgentId !== 'string' || !AGENT_ID_RE.test(record.actorAgentId)) return { ok: false, error: '要选一只你自己的宝宝' };
  if (typeof record.targetAgentId !== 'string' || !AGENT_ID_RE.test(record.targetAgentId)) return { ok: false, error: '找不到要互动的宝宝' };
  if (record.actorAgentId === record.targetAgentId) return { ok: false, error: '宝宝不能和自己互动' };
  if (!isInteractionKind(record.kind)) return { ok: false, error: '没有这种互动' };
  return { ok: true, value: { actorAgentId: record.actorAgentId, targetAgentId: record.targetAgentId, kind: record.kind } };
}

/** 同一只宝宝两次发起互动至少隔这么久（毫秒），免得刷屏 */
export const INTERACTION_COOLDOWN_MS = 6_000;
