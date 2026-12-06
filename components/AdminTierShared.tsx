'use client';

import { useState } from 'react';

import {
  findGroup,
  groupLevels,
  scopeGroups,
  type TierConfig,
  type TierRef,
  type TierScope,
} from '@/lib/member-level-contract';

/** 后台等级相关页面共用：发请求、页面之间的导航、分组 + 等级下拉框 */

export async function sendJson(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error(result.error ?? '保存失败');
  return result;
}

export async function getJson(url: string, fallbackError: string) {
  const response = await fetch(url, { cache: 'no-store' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.ok) throw new Error(body.error ?? fallbackError);
  return body;
}

const ADMIN_TIER_PAGES = [
  { href: '/admin/users', label: '👥 用户管理' },
  { href: '/admin/babies', label: '🧸 宝宝管理' },
  { href: '/admin/tiers', label: '🏷 等级设置' },
] as const;

export function AdminTierNav({ current }: { current: (typeof ADMIN_TIER_PAGES)[number]['href'] }) {
  return (
    <nav className="adminTierNav" aria-label="用户和宝宝管理">
      <a href="/admin/classroom">← 管理后台</a>
      {ADMIN_TIER_PAGES.map((page) =>
        page.href === current ? (
          <strong key={page.href} aria-current="page">{page.label}</strong>
        ) : (
          <a key={page.href} href={page.href}>{page.label}</a>
        ),
      )}
    </nav>
  );
}

/**
 * 分组 + 等级两个下拉框。停用的分组和等级不能新选，但如果正在用，仍然显示出来（标「已停用」）。
 * 换分组时自动选那个分组的默认等级。
 */
export function TierPicker({
  config,
  scope,
  value,
  onChange,
}: {
  config: TierConfig;
  scope: TierScope;
  value: TierRef;
  onChange: (next: TierRef) => void;
}) {
  const groups = scopeGroups(config, scope, true).filter((group) => !group.archived || group.key === value.groupKey);
  const levels = groupLevels(config, value.groupKey, true).filter((level) => !level.archived || level.id === value.levelId);
  return (
    <span className="adminTierPicker">
      <select
        value={value.groupKey}
        aria-label={scope === 'user' ? '用户分组' : '宝宝分组'}
        onChange={(event) => {
          const groupKey = event.target.value;
          const next = groupLevels(config, groupKey);
          const level = next.find((item) => item.isDefault) ?? next[0];
          onChange({ groupKey, levelId: level?.id ?? '' });
        }}
      >
        {groups.map((group) => (
          <option key={group.key} value={group.key}>
            {group.icon} {group.label}
            {group.archived ? '（已停用）' : ''}
          </option>
        ))}
      </select>
      <select
        value={value.levelId}
        aria-label="等级"
        disabled={levels.length <= 1}
        onChange={(event) => onChange({ groupKey: value.groupKey, levelId: event.target.value })}
      >
        {levels.map((level) => (
          <option key={level.id} value={level.id}>
            {level.label}
            {level.archived ? '（已停用）' : ''}
          </option>
        ))}
      </select>
    </span>
  );
}

/** 一行「改分组和等级」：下拉框 + 保存按钮 */
export function TierAssignControl({
  config,
  scope,
  current,
  saveUrl,
  confirmText,
  onSaved,
}: {
  config: TierConfig;
  scope: TierScope;
  current: TierRef;
  saveUrl: string;
  /** 返回要二次确认的文字，或 null 不用确认 */
  confirmText?: (next: TierRef) => string | null;
  onSaved: (badge: string) => void;
}) {
  const [value, setValue] = useState<TierRef>(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = value.groupKey !== current.groupKey || value.levelId !== current.levelId;
  const save = async () => {
    const question = confirmText?.(value);
    if (question && !window.confirm(question)) return;
    setSaving(true);
    setError(null);
    try {
      const result = await sendJson(saveUrl, 'PATCH', value);
      onSaved(result.tier?.badge ?? '');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };
  return (
    <span className="adminTierAssign">
      <TierPicker config={config} scope={scope} value={value} onChange={setValue} />
      <button type="button" className="parentPrimaryAction" disabled={!dirty || saving} onClick={() => void save()}>
        {saving ? '保存中…' : '保存'}
      </button>
      {error ? <small className="feedbackError">{error}</small> : null}
    </span>
  );
}

export function groupClass(config: TierConfig, groupKey: string | undefined): string {
  const group = groupKey ? findGroup(config, groupKey) : undefined;
  return group ? `is-${group.key}` : '';
}
