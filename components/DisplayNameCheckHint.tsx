'use client';

import { useEffect, useState } from 'react';

import { isReservedName, nameKey } from '@/lib/name-rules';

/** 改昵称时实时检查能不能用（停止输入 0.6 秒后问服务器）。和现在的昵称一样时不检查。 */
export default function DisplayNameCheckHint({ name, currentName }: { name: string; currentName: string }) {
  const [hint, setHint] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const trimmed = name.trim();
    if (!trimmed || nameKey(trimmed) === nameKey(currentName)) {
      setHint(null);
      return;
    }
    if (isReservedName(trimmed)) {
      setHint({ ok: false, text: '这个昵称是保留词，不能用，换一个吧' });
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      void fetch(`/api/me/name-check?name=${encodeURIComponent(trimmed)}`, { cache: 'no-store' })
        .then((response) => response.json())
        .then((payload: { ok?: boolean; available?: boolean; reason?: string | null }) => {
          if (!active || !payload?.ok) return;
          setHint(payload.available ? { ok: true, text: '✓ 这个昵称可以用' } : { ok: false, text: payload.reason ?? '这个昵称不能用' });
        })
        .catch(() => undefined);
    }, 600);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [name, currentName]);

  if (!hint) return null;
  return (
    <small className={`displayNameCheckHint ${hint.ok ? 'is-ok' : 'is-bad'}`} role="status">
      {hint.text}
    </small>
  );
}
