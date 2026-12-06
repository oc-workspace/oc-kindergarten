'use client';

import { babyRoleOptions, babyTierFor, type MembershipState } from './useMembership';

/**
 * 宝宝资料里的「角色/职责」：下拉框显示宝宝的分组（🎒 上学 / 🧑‍🏫 小助教）。
 * 默认上学，由管理员在后台「宝宝管理」里改；以后后台打开「家长可以自己选」的分组，这里就能选。
 */
export default function BabyRoleSelect({
  membership,
  enrollmentId,
  value,
  onChange,
}: {
  membership: MembershipState | null;
  enrollmentId?: string;
  /** 家长选的分组；没选过时为 undefined，显示现在的分组 */
  value: string | undefined;
  onChange: (groupKey: string) => void;
}) {
  const current = babyTierFor(membership, enrollmentId);
  const options = babyRoleOptions(membership, enrollmentId);
  const selected = value ?? current?.groupKey ?? '';
  const locked = options.length <= 1;
  return (
    <label>
      <span>角色／职责</span>
      <select
        value={selected}
        disabled={locked}
        onChange={(event) => onChange(event.target.value)}
        title={locked ? '由管理员设置' : undefined}
      >
        {options.length === 0 ? <option value="">🎒 上学</option> : null}
        {options.map((group) => (
          <option key={group.key} value={group.key}>
            {group.icon ? `${group.icon} ` : ''}
            {group.label}
          </option>
        ))}
      </select>
      {locked ? <small className="babyRoleHint">由管理员设置{current ? `，现在是「${current.badge}」` : ''}</small> : null}
    </label>
  );
}

/** 提交时要不要带上 babyGroupKey：只有家长改了才带 */
export function babyGroupChange(
  membership: MembershipState | null,
  enrollmentId: string | undefined,
  value: string | undefined,
): { babyGroupKey?: string } {
  const current = babyTierFor(membership, enrollmentId)?.groupKey;
  return value && value !== current ? { babyGroupKey: value } : {};
}
