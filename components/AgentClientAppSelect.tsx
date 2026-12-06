'use client';

import { useState } from 'react';

import { notifyError, notifySuccess } from '@/components/ActionToast';
import { MCP_CLIENT_LABELS, VISIBLE_MCP_CLIENTS, type McpClient } from '@/lib/mcp-client-guide';

/** 家长页：「其他 AI 应用」接入的宝宝，主人可以改「用的是哪个 AI」，名牌 logo 跟着变。 */
export default function AgentClientAppSelect({
  enrollmentId,
  initialClientApp,
}: {
  enrollmentId: string;
  initialClientApp?: string;
}) {
  const [value, setValue] = useState(initialClientApp ?? '');
  const [saving, setSaving] = useState(false);
  const options: McpClient[] = [...VISIBLE_MCP_CLIENTS];
  if (initialClientApp && !options.includes(initialClientApp as McpClient)) options.push(initialClientApp as McpClient);

  const save = async (next: string) => {
    setSaving(true);
    try {
      const response = await fetch(`/api/enrollments/${encodeURIComponent(enrollmentId)}/client-app`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientApp: next }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !body.ok) throw new Error(body.error ?? '保存失败');
      setValue(next);
      notifySuccess('已更新，教室名牌上的 logo 刷新后就会变。');
    } catch (error) {
      notifyError(error, '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <label className="agentClientAppSelect">
      <span>用的是哪个 AI（决定名牌 logo）</span>
      <select value={value} disabled={saving} onChange={(event) => void save(event.target.value)}>
        {value === '' ? <option value="">还没选</option> : null}
        {options.map((option) => (
          <option key={option} value={option}>
            {MCP_CLIENT_LABELS[option]}
          </option>
        ))}
      </select>
    </label>
  );
}
