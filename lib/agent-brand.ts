// 宝宝是用哪种 Agent 程序接进来的（用于在名字前显示 logo）。前后端共用，不依赖 Node 模块。
import type { AgentProvider } from './provider-binding-contract';

export const AGENT_BRANDS = ['openclaw', 'hermes', 'workbuddy', 'qwen', 'deepseek', 'doubao', 'yuanbao', 'mcp'] as const;
export type AgentBrand = (typeof AGENT_BRANDS)[number];

export const AGENT_BRAND_LABELS: Record<AgentBrand, string> = {
  openclaw: 'OpenClaw（龙虾）',
  hermes: 'Hermes',
  workbuddy: 'WorkBuddy',
  qwen: '千问',
  deepseek: 'DeepSeek',
  doubao: '豆包',
  yuanbao: '元宝',
  mcp: '其他 AI 应用',
};

// 矢量 logo 取自 thesvg.org（MIT，商标归各品牌所有，仅用于标识宝宝是哪种 AI）；
// thesvg 没有 Nous Research 的 Hermes，Hermes 仍用原来的图。
export const AGENT_BRAND_ICONS: Record<AgentBrand, string> = {
  openclaw: '/brands/openclaw.svg',
  hermes: '/brands/hermes.png',
  workbuddy: '/brands/workbuddy.svg',
  qwen: '/brands/qwen.svg',
  deepseek: '/brands/deepseek.svg',
  doubao: '/brands/doubao.svg',
  yuanbao: '/brands/yuanbao.svg',
  mcp: '/brands/mcp.svg',
};

export const CLIENT_NAME_MAX = 64;

/** MCP initialize 里的 clientInfo.name 只保留可显示的短文本，不保存版本号以外的任何信息。 */
export function sanitizeClientName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, CLIENT_NAME_MAX);
  return cleaned.length > 0 ? cleaned : null;
}

/** 从 MCP JSON-RPC 请求体里取出 initialize 的 clientInfo.name；不是 initialize 时返回 null。 */
export function initializeClientName(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const request = body as { method?: unknown; params?: unknown };
  if (request.method !== 'initialize') return null;
  const params = request.params as { clientInfo?: { name?: unknown } } | undefined;
  return sanitizeClientName(params?.clientInfo?.name);
}

const CLIENT_NAME_RULES: { brand: AgentBrand; pattern: RegExp }[] = [
  { brand: 'workbuddy', pattern: /work\s*buddy|codebuddy/i },
  { brand: 'qwen', pattern: /qwen|qianwen|tongyi|千问|通义/i },
  // DeepSeek Harness 的 MCP 客户端自报 dsh-mcp-client（测试连接时是 dsh-mcp-probe）
  { brand: 'deepseek', pattern: /deepseek|^dsh-mcp-/i },
  { brand: 'doubao', pattern: /doubao|豆包/i },
  { brand: 'yuanbao', pattern: /yuanbao|元宝/i },
  { brand: 'hermes', pattern: /hermes/i },
  { brand: 'openclaw', pattern: /openclaw/i },
];

export function brandFromClientName(clientName: string | null | undefined): AgentBrand {
  if (!clientName) return 'mcp';
  return CLIENT_NAME_RULES.find((rule) => rule.pattern.test(clientName))?.brand ?? 'mcp';
}

/** 主人在入园页选的 AI 应用对应的品牌；Codex、「其他应用」没有专门的 logo，返回 null 再看客户端名字 */
const CLIENT_APP_BRANDS: Record<string, AgentBrand> = {
  workbuddy: 'workbuddy',
  qwenwork: 'qwen',
  deepseek: 'deepseek',
  doubao: 'doubao',
};

export function brandFromClientApp(clientApp: string | null | undefined): AgentBrand | null {
  return clientApp ? CLIENT_APP_BRANDS[clientApp] ?? null : null;
}

/**
 * 判断宝宝的 logo：OpenClaw / Hermes 看接入方式；其他 AI 应用优先看主人入园时选的应用，
 * 没选过再看宝宝连接时自报的客户端名字（这个名字可能是应用内部组件的名字，不一定可靠）。
 */
export function brandForBinding(
  provider: AgentProvider | string,
  clientName: string | null | undefined,
  clientApp?: string | null,
): AgentBrand {
  if (provider === 'openclaw') return 'openclaw';
  if (provider === 'hermes') return 'hermes';
  return brandFromClientApp(clientApp) ?? brandFromClientName(clientName);
}

const BRAND_PRIORITY: Record<AgentBrand, number> = {
  openclaw: 0,
  hermes: 0,
  workbuddy: 1,
  qwen: 1,
  deepseek: 1,
  doubao: 1,
  yuanbao: 1,
  mcp: 2,
};

/** 同一只宝宝有多条接入记录时，优先显示更具体的品牌。 */
export function preferBrand(current: AgentBrand | undefined, next: AgentBrand): AgentBrand {
  if (!current) return next;
  return BRAND_PRIORITY[next] < BRAND_PRIORITY[current] ? next : current;
}

export function isAgentBrand(value: unknown): value is AgentBrand {
  return typeof value === 'string' && (AGENT_BRANDS as readonly string[]).includes(value);
}
