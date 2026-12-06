'use client';

import { useEffect, useState } from 'react';

import type { CharacterAvailability, TierView } from '@/lib/member-level-contract';

/** /api/me 返回的等级信息（和 lib/member-levels.ts 的 MembershipState 一致） */
export interface MembershipState {
  member: TierView | null;
  isPrincipal: boolean;
  babyGroups: Array<{ key: string; label: string; icon: string; userSelectable: boolean }>;
  newBaby: TierView | null;
  characters: CharacterAvailability[];
  byEnrollment: Record<string, { baby: TierView | null; characters: CharacterAvailability[] }>;
}

/** 当前登录用户的身份徽章、每只宝宝的分组和能用的形象（来自 /api/me）。没登录或读不到时为 null。 */
export function useMembership(): MembershipState | null {
  const [membership, setMembership] = useState<MembershipState | null>(null);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const response = await fetch('/api/me', { cache: 'no-store' });
        if (!response.ok) return;
        const body = (await response.json()) as { membership?: MembershipState };
        if (active && body.membership) setMembership(body.membership);
      } catch {
        // 读不到时不锁任何形象，服务器保存时仍会检查
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  return membership;
}

/** 这只宝宝（还没入园的按新宝宝）现在的分组和等级 */
export function babyTierFor(membership: MembershipState | null, enrollmentId?: string): TierView | null {
  if (!membership) return null;
  return (enrollmentId ? membership.byEnrollment[enrollmentId]?.baby : null) ?? membership.newBaby;
}

/**
 * 「角色/职责」下拉框的选项：这只宝宝现在的分组 + 后台打开了「家长可以自己选」的分组。
 * 现在所有分组都没打开，所以只有一个选项（只能看，由管理员改）。
 */
export function babyRoleOptions(membership: MembershipState | null, enrollmentId?: string) {
  const current = babyTierFor(membership, enrollmentId)?.groupKey ?? null;
  const groups = membership?.babyGroups ?? [];
  return groups.filter((group) => group.key === current || group.userSelectable);
}

/** 形象选项是否锁住：按这只宝宝的分组和等级判断；当前宝宝已经在用的形象不锁 */
export function characterLock(
  membership: MembershipState | null,
  variant: string,
  currentVariant?: string,
  enrollmentId?: string,
): { locked: boolean; label: string } {
  const characters = (enrollmentId ? membership?.byEnrollment[enrollmentId]?.characters : null) ?? membership?.characters;
  const item = characters?.find((entry) => entry.variant === variant);
  if (!item || item.allowed || variant === currentVariant) return { locked: false, label: '' };
  return { locked: true, label: item.lockLabel };
}
