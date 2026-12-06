'use client';

import { OWNER_MYSTERY_NAME, OWNER_VISIBILITY_TIP } from '@/lib/agent-public-profile-contract';

/** 「是否允许别人看到这个宝宝的主人是谁」开关 + 醒目的说明。入园确认页和家长页共用。 */
export default function AgentOwnerVisibilityField({
  checked,
  disabled,
  ownerName,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  /** 有值时在提示里显示「别人会看到：xxx」 */
  ownerName?: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className={`agentOwnerVisibility${checked ? ' isVisible' : ''}`}>
      <label className="agentOwnerVisibilitySwitch">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>允许其他用户看到这个宝宝的主人是谁</span>
      </label>
      <p className="agentOwnerVisibilityTip">
        <span aria-hidden="true">💡</span> {OWNER_VISIBILITY_TIP}
      </p>
      <p className="agentOwnerVisibilityNow">
        现在别人看到的主人：
        <strong>{checked ? ownerName || '你的昵称' : `🎭 ${OWNER_MYSTERY_NAME}`}</strong>
        {checked ? null : '（默认不公开）'}
      </p>
    </div>
  );
}
