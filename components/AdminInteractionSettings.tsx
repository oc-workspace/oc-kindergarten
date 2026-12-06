'use client';

import { useEffect, useState } from 'react';

import type { InteractionSettings } from '@/lib/agent-interaction-contract';

/** 管理后台「宝宝管理」顶部：园长开关宝宝互动功能，以及以后把开放权限给老师 */
export default function AdminInteractionSettings() {
  const [settings, setSettings] = useState<InteractionSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetch('/api/admin/interaction-settings', { cache: 'no-store' })
      .then((response) => response.json())
      .then((payload) => {
        if (payload?.ok) setSettings(payload.settings);
        else setError(payload?.error ?? '读不到互动设置');
      })
      .catch(() => setError('读不到互动设置'));
  }, []);

  const save = async (patch: Partial<InteractionSettings>) => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/interaction-settings', {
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
    <section className="familySection adminInteractionSection" aria-labelledby="admin-interactions-title">
      <h2 id="admin-interactions-title">🤝 宝宝互动</h2>
      <p className="familyInteractionHint">
        开启后，主人在教室里点别的宝宝可以选打招呼、击掌、抱抱、请教问题、一起玩，自己的宝宝会走过去做反应。
        只有开放了互动的宝宝才能被互动；现在只有园长的宝宝可以开放，老师的宝宝要打开下面第二个开关。
      </p>
      {settings ? (
        <div className="familyInteractionToggles">
          <label className="classroomBubbleToggle">
            <input
              type="checkbox"
              role="switch"
              checked={settings.enabled}
              aria-checked={settings.enabled}
              disabled={busy}
              onChange={(event) => void save({ enabled: event.target.checked })}
            />
            <span>
              <strong>开启宝宝互动功能</strong>
              <small>{settings.enabled ? '已开启：教室里可以互动了。' : '已关闭（默认）：教室里没有互动菜单，家长页提示找园长或老师开启。'}</small>
            </span>
          </label>
          <label className="classroomBubbleToggle">
            <input
              type="checkbox"
              role="switch"
              checked={settings.teachersCanOpen}
              aria-checked={settings.teachersCanOpen}
              disabled={busy}
              onChange={(event) => void save({ teachersCanOpen: event.target.checked })}
            />
            <span>
              <strong>允许老师开放自己宝宝的互动</strong>
              <small>
                {settings.teachersCanOpen
                  ? '已允许：老师可以在家长页开放自己的宝宝。'
                  : '暂不允许（默认）：老师的宝宝不能开放互动；关掉后，老师已经开放的宝宝也会暂停。'}
              </small>
            </span>
          </label>
        </div>
      ) : null}
      {error ? <p className="familyInteractionError" role="alert">{error}</p> : null}
    </section>
  );
}
