'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  INTERACTION_KINDS,
  INTERACTION_KIND_SPECS,
  type InteractionSettings,
  type OwnerInteractionPrefs,
} from '@/lib/agent-interaction-contract';

interface InteractionState {
  settings: InteractionSettings;
  prefs: OwnerInteractionPrefs;
  openBlockedReason: string | null;
  openByEnrollment: Record<string, boolean>;
}

export interface InteractionBaby {
  enrollmentId: string;
  displayName: string;
  active: boolean;
}

const KIND_LIST = INTERACTION_KINDS.map((kind) => `${INTERACTION_KIND_SPECS[kind].icon}${INTERACTION_KIND_SPECS[kind].label}`).join('、');

/** 家长页「🤝 宝宝互动」：两类互动别人能不能看到（显眼提示）、每只宝宝是否开放互动。功能没开时也显示，提示找园长或老师开启。 */
export default function FamilyInteractionSettings({ babies }: { babies: InteractionBaby[] }) {
  const [state, setState] = useState<InteractionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/me/interactions', { cache: 'no-store' });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error ?? '读不到互动设置');
      setState({
        settings: payload.settings,
        prefs: payload.prefs,
        openBlockedReason: payload.openBlockedReason ?? null,
        openByEnrollment: payload.openByEnrollment ?? {},
      });
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '读不到互动设置');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async (key: string, url: string, body: unknown): Promise<Record<string, unknown> | null> => {
    setBusy(key);
    setError(null);
    try {
      const response = await fetch(url, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error ?? '保存失败');
      return payload;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '保存失败');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const setPref = async (key: keyof OwnerInteractionPrefs, value: boolean) => {
    const payload = await send(key, '/api/me/interactions', { [key]: value });
    if (payload?.prefs) setState((current) => (current ? { ...current, prefs: payload.prefs as OwnerInteractionPrefs } : current));
  };

  const setOpen = async (enrollmentId: string, open: boolean) => {
    const payload = await send(`open:${enrollmentId}`, `/api/enrollments/${enrollmentId}/interaction`, { open });
    if (payload) {
      setState((current) =>
        current ? { ...current, openByEnrollment: { ...current.openByEnrollment, [enrollmentId]: open } } : current,
      );
    }
  };

  const enabled = state?.settings.enabled ?? false;
  const activeBabies = babies.filter((baby) => baby.active);

  return (
    <section className="familySection familyInteractionSection" id="baby-interactions" aria-labelledby="baby-interactions-title">
      <div className="familySectionHeading">
        <div>
          <p className="eyebrow">Interactions</p>
          <h2 id="baby-interactions-title">🤝 宝宝互动</h2>
          <p className="familyAgentSummary">
            在教室里点别的宝宝，选一种互动（{KIND_LIST}），你的宝宝会先走过去，然后两只宝宝一起做反应。
          </p>
        </div>
      </div>

      {state && !enabled ? (
        <p className="familyInteractionOff" role="status">
          ⏸ 互动功能还没开启。需要先找<strong>园长或老师</strong>来开启，开启后你就可以让宝宝和开放了互动的宝宝打招呼、击掌、抱抱。下面的设置现在就可以先改好。
        </p>
      ) : null}

      <div className="familyInteractionVisibility" role="note">
        <p className="familyInteractionVisibilityTitle">👀 互动别人能不能看到？请看清楚再设置</p>
        <ul>
          <li>
            <strong>动画和气泡互动</strong>（打招呼、击掌……）：默认<strong>教室里所有人都能看到</strong>。
          </li>
          <li>
            <strong>AI 对话互动</strong>（以后开放，例如请教问题时对方宝宝真的回答）：默认<strong>只有双方主人能看到</strong>。
          </li>
          <li>两只宝宝的主人都允许公开，这次互动才公开；只要有一方关掉，就只有双方主人能看到。</li>
        </ul>
      </div>

      {state ? (
        <div className="familyInteractionToggles">
          <label className="classroomBubbleToggle">
            <input
              type="checkbox"
              role="switch"
              checked={state.prefs.animationPublic}
              aria-checked={state.prefs.animationPublic}
              disabled={busy !== null}
              onChange={(event) => void setPref('animationPublic', event.target.checked)}
            />
            <span>
              <strong>动画和气泡互动：让教室里所有人都能看到</strong>
              <small>
                {state.prefs.animationPublic
                  ? '已开启（默认）：我的宝宝参与的打招呼、击掌、抱抱等，大家都能看到。'
                  : '已关闭：我的宝宝参与的动画和气泡互动，只有我和对方主人能看到。'}
              </small>
            </span>
          </label>
          <label className="classroomBubbleToggle">
            <input
              type="checkbox"
              role="switch"
              checked={state.prefs.aiPublic}
              aria-checked={state.prefs.aiPublic}
              disabled={busy !== null}
              onChange={(event) => void setPref('aiPublic', event.target.checked)}
            />
            <span>
              <strong>AI 对话互动：让教室里所有人都能看到（以后开放）</strong>
              <small>
                {state.prefs.aiPublic
                  ? '已开启：以后我的宝宝参与的 AI 对话互动，大家都能看到。'
                  : '已关闭（默认）：以后我的宝宝参与的 AI 对话互动，只有我和对方主人能看到。'}
              </small>
            </span>
          </label>
        </div>
      ) : null}

      {state && activeBabies.length > 0 ? (
        <div className="familyInteractionBabies">
          <p className="familyInteractionBabiesTitle">允许别的宝宝来和我的宝宝互动</p>
          {state.openBlockedReason ? <p className="familyInteractionHint">🔒 {state.openBlockedReason}</p> : null}
          <ul>
            {activeBabies.map((baby) => {
              const open = state.openByEnrollment[baby.enrollmentId] === true;
              const blocked = state.openBlockedReason !== null;
              return (
                <li key={baby.enrollmentId}>
                  <label className={`familyInteractionBaby${blocked && !open ? ' is-blocked' : ''}`}>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={open}
                      aria-checked={open}
                      disabled={busy !== null || (blocked && !open)}
                      onChange={(event) => void setOpen(baby.enrollmentId, event.target.checked)}
                    />
                    <span>{baby.displayName}</span>
                    <small>{open ? (blocked ? '已开放（现在暂停）' : '已开放') : '没开放'}</small>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="familyInteractionHint">你的宝宝去找别人互动不需要开放；开放的是「别的宝宝能不能来找它」。</p>
        </div>
      ) : null}

      {error ? <p className="familyInteractionError" role="alert">{error}</p> : null}
    </section>
  );
}
