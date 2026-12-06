'use client';

import { useEffect, useState } from 'react';

import type { NameTagBadgeSettings } from '@/lib/member-level-contract';

const TOGGLES: Array<{ key: keyof NameTagBadgeSettings; label: string; hint: string }> = [
  {
    key: 'showPrincipal',
    label: '显示「🏫 园长的宝宝」',
    hint: '主人是园长的宝宝，教室名牌旁显示这个徽章。',
  },
  {
    key: 'showTeacher',
    label: '显示「🍎 带班老师的宝宝」',
    hint: '主人是老师的宝宝，教室名牌旁显示这个徽章（文字跟着老师的等级名，例如「带班老师」）。',
  },
];

/** 管理后台「宝宝管理」：教室名牌徽章，园长的宝宝和老师的宝宝各自开关 */
export default function AdminNameTagBadgeSettings() {
  const [settings, setSettings] = useState<NameTagBadgeSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch('/api/admin/name-tag-badges', { cache: 'no-store' })
      .then((response) => response.json())
      .then((payload) => {
        if (payload?.ok) setSettings(payload.settings);
        else setError(payload?.error ?? '读不到名牌徽章设置');
      })
      .catch(() => setError('读不到名牌徽章设置'));
  }, []);

  const save = async (patch: Partial<NameTagBadgeSettings>) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/name-tag-badges', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error ?? '保存失败');
      setSettings(payload.settings);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="familySection adminInteractionSection" aria-labelledby="admin-name-tag-badges-title">
      <h2 id="admin-name-tag-badges-title">🏷️ 名牌徽章</h2>
      <p className="familyInteractionHint">
        教室里宝宝名牌旁的徽章，方便大家知道有问题找谁。关掉后教室里刷新一下就看不到了；宝宝自己的角色徽章（例如「小助教」）不受影响。
      </p>
      {settings ? (
        <div className="familyInteractionToggles">
          {TOGGLES.map((toggle) => (
            <label key={toggle.key} className="classroomBubbleToggle">
              <input
                type="checkbox"
                role="switch"
                checked={settings[toggle.key]}
                aria-checked={settings[toggle.key]}
                disabled={busy}
                onChange={(event) => void save({ [toggle.key]: event.target.checked })}
              />
              <span>
                <strong>{toggle.label}</strong>
                <small>{toggle.hint}</small>
              </span>
            </label>
          ))}
        </div>
      ) : null}
      {error ? <p className="familyInteractionError" role="alert">{error}</p> : null}
    </section>
  );
}
