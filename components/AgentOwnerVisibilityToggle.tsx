'use client';

import { useState } from 'react';

import AgentOwnerVisibilityField from '@/components/AgentOwnerVisibilityField';
import { notifyError, notifySuccess } from '@/components/ActionToast';

/** 家长页：入园以后随时修改「是否公开主人」。 */
export default function AgentOwnerVisibilityToggle({
  enrollmentId,
  initialOwnerVisible,
  ownerName,
}: {
  enrollmentId: string;
  initialOwnerVisible: boolean;
  ownerName?: string;
}) {
  const [ownerVisible, setOwnerVisible] = useState(initialOwnerVisible);
  const [saving, setSaving] = useState(false);

  const update = async (next: boolean) => {
    setSaving(true);
    try {
      const response = await fetch(`/api/enrollments/${encodeURIComponent(enrollmentId)}/owner-visibility`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerVisible: next }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; ownerVisible?: boolean; error?: string };
      if (!response.ok || !body.ok || typeof body.ownerVisible !== 'boolean') {
        throw new Error(body.error ?? '保存失败');
      }
      setOwnerVisible(body.ownerVisible);
      notifySuccess(body.ownerVisible ? '已公开主人：别人会在宝宝档案里看到你的昵称。' : '已改为神秘人：别人看不到这只宝宝的主人是谁。');
    } catch (error) {
      notifyError(error, '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="agentOwnerVisibilitySection" aria-label="宝宝档案里是否显示主人">
      <strong>宝宝档案里显示主人吗？</strong>
      <AgentOwnerVisibilityField
        checked={ownerVisible}
        disabled={saving}
        ownerName={ownerName}
        onChange={(next) => void update(next)}
      />
    </section>
  );
}
