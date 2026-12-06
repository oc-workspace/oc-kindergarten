// 「其他 AI 应用」入园时，主人具体用哪个应用（只影响页面上显示哪套步骤）。
export const MCP_CLIENTS = ['workbuddy', 'qwenwork', 'deepseek', 'doubao', 'codex', 'other'] as const;
export type McpClient = (typeof MCP_CLIENTS)[number];

export const MCP_CLIENT_LABELS: Record<McpClient, string> = {
  workbuddy: 'WorkBuddy（桌面版）',
  qwenwork: '千问办公 QwenWork（电脑客户端）',
  deepseek: 'DeepSeek（DeepSeek Harness 电脑端）',
  doubao: '豆包（电脑版 / 豆包工作）',
  codex: 'Codex（命令行或 ChatGPT 桌面端）',
  other: '其他应用（元宝、Cursor 等）',
};

/**
 * 入园页上能选的应用。Codex 和「其他应用」的步骤还没完善，先不显示（代码保留，之后再开放）。
 */
export const VISIBLE_MCP_CLIENTS: readonly McpClient[] = ['workbuddy', 'qwenwork', 'deepseek', 'doubao'];

export function isVisibleMcpClient(value: unknown): value is McpClient {
  return typeof value === 'string' && (VISIBLE_MCP_CLIENTS as readonly string[]).includes(value);
}

export function isMcpClient(value: unknown): value is McpClient {
  return typeof value === 'string' && (MCP_CLIENTS as readonly string[]).includes(value);
}
