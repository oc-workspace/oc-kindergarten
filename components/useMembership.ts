'use client';

import { useEffect, useState } from 'react';

import type { CharacterAvailability, MemberView } from '@/lib/member-level-contract';

export interface MembershipState {
  member: MemberView;
  characters: CharacterAvailability[];
}

/** 当前登录用户的身份徽章和每个宝宝形象能不能用（来自 /api/me）。没登录或读不到时为 null。 */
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

/** 形象选项是否锁住：当前宝宝已经在用的形象不锁 */
export function characterLock(
  membership: MembershipState | null,
  variant: string,
  currentVariant?: string,
): { locked: boolean; label: string } {
  const item = membership?.characters.find((entry) => entry.variant === variant);
  if (!item || item.allowed || variant === currentVariant) return { locked: false, label: '' };
  return { locked: true, label: item.lockLabel };
}
