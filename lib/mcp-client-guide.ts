// 「其他 AI 应用」入园时，主人具体用哪个应用（只影响页面上显示哪套步骤）。
export const MCP_CLIENTS = ['workbuddy', 'qwenwork', 'deepseek', 'codex', 'other'] as const;
export type McpClient = (typeof MCP_CLIENTS)[number];

export const MCP_CLIENT_LABELS: Record<McpClient, string> = {
  workbuddy: 'WorkBuddy（桌面版）',
  qwenwork: '千问办公 QwenWork（电脑客户端）',
  deepseek: 'DeepSeek（DeepSeek Harness 电脑端）',
  codex: 'Codex（命令行或 ChatGPT 桌面端）',
  other: '其他应用（豆包、元宝、Cursor 等）',
};

export function isMcpClient(value: unknown): value is McpClient {
  return typeof value === 'string' && (MCP_CLIENTS as readonly string[]).includes(value);
}
