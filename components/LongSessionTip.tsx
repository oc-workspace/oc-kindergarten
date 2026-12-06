'use client';

import { useEffect, useState } from 'react';

/** 页面开了这么久以后才提醒（毫秒） */
export const LONG_SESSION_TIP_AFTER_MS = 60 * 60 * 1000;

/**
 * 教室页开久了，浏览器里积累的东西会让刷新、跳转变慢。开满 1 小时后在教室下方的提示区轻轻提醒一下，
 * 不挡教室画面；点 ✕ 后这次打开的页面里不再显示。
 */
export default function LongSessionTip() {
  const [openedAt] = useState(() => Date.now());
  const [elapsedMs, setElapsedMs] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsedMs(Date.now() - openedAt), 60_000);
    return () => window.clearInterval(timer);
  }, [openedAt]);

  if (dismissed || elapsedMs < LONG_SESSION_TIP_AFTER_MS) return null;
  const hours = Math.floor(elapsedMs / (60 * 60 * 1000));
  return (
    <p className="classroomPrivacyTip classroomLongSessionTip" role="note">
      <span>⏱ 这个页面已经开了 {hours} 小时多。页面开久了，刷新或跳转可能会变慢；觉得卡的时候，刷新一下或关掉标签页重新打开就好。</span>
      <button type="button" className="classroomPrivacyTipLink" onClick={() => window.location.reload()}>
        刷新页面
      </button>
      <button
        type="button"
        className="classroomPrivacyTipClose"
        onClick={() => setDismissed(true)}
        aria-label="这次不再提醒"
      >
        ✕
      </button>
    </p>
  );
}
