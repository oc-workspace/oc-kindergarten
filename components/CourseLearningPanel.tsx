'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import CasdoorSignInButton from '@/components/CasdoorSignInButton';
import FeedbackButton from '@/components/FeedbackButton';
import LessonLights from '@/components/LessonLights';
import LessonShareDialog from '@/components/LessonShareDialog';
import { copyTextToClipboard } from '@/lib/clipboard';
import type { AgentLessonState } from '@/lib/learning';
import {
  CHECKPOINT_CATALOG,
  type CourseKind,
  LESSON_STATUS_LABELS,
  OWNER_ROLE_DESCRIPTIONS,
  OWNER_ROLE_LABELS,
  OWNER_ROLES,
  type OwnerRole,
  RATING_MAX,
  RATING_MIN,
  buildLessonPrompt,
} from '@/lib/learning-contract';

interface Props {
  signedIn: boolean;
  courseSlug: string;
  courseTitle: string;
  courseKind: CourseKind;
  skillSlug: string | null;
  skillName: string | null;
}

const POLL_MS = 4000;

function RatingStars({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const stars = [];
  for (let score = RATING_MIN; score <= RATING_MAX; score += 1) {
    stars.push(
      <button
        key={score}
        type="button"
        className={`learnStar${value !== null && score <= value ? ' isOn' : ''}`}
        aria-label={`${score} 分`}
        aria-pressed={value === score}
        disabled={disabled}
        onClick={() => onChange(score)}
      >
        ★
      </button>,
    );
  }
  return <span className="learnStars">{stars}</span>;
}

export default function CourseLearningPanel({
  signedIn,
  courseSlug,
  courseTitle,
  courseKind,
  skillSlug,
  skillName,
}: Props) {
  const [agents, setAgents] = useState<AgentLessonState[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [role, setRole] = useState<OwnerRole>('observer');
  const [prompts, setPrompts] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingRating, setPendingRating] = useState<number | null>(null);
  const [sharingProgressId, setSharingProgressId] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/learn/courses/${encodeURIComponent(courseSlug)}/state`, {
        cache: 'no-store',
      });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error ?? '加载失败');
      setAgents(body.agents);
      setLoadError(null);
      setSelectedAgentId((current) =>
        current && body.agents.some((agent: AgentLessonState) => agent.agentId === current)
          ? current
          : body.agents[0]?.agentId ?? null,
      );
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '加载失败');
    }
  }, [courseSlug]);

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  const selected = useMemo(
    () => agents?.find((agent) => agent.agentId === selectedAgentId) ?? null,
    [agents, selectedAgentId],
  );
  const openSessionId = selected?.session?.status === 'open' ? selected.session.sessionId : null;

  // 上课进行中：轮询亮灯；有结果后重新拉一次课程状态。
  useEffect(() => {
    if (!openSessionId) return;
    let stopped = false;
    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const response = await fetch(`/api/learn/sessions/${openSessionId}`, { cache: 'no-store' });
        const body = await response.json();
        if (stopped || !response.ok || !body.ok) return;
        if (body.session.status !== 'open') {
          void load();
          return;
        }
        setAgents((current) =>
          current?.map((agent) =>
            agent.session?.sessionId === openSessionId ? { ...agent, session: body.session } : agent,
          ) ?? current,
        );
      } catch {
        // 下次再试。
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [openSessionId, load]);

  const post = async (url: string, payload: unknown) => {
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error ?? '操作失败');
      return body;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '操作失败');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const startLesson = async () => {
    if (!selected) return;
    const body = await post('/api/learn/sessions', {
      courseSlug,
      agentId: selected.agentId,
      ownerRole: role,
    });
    if (!body) return;
    const prompt = buildLessonPrompt({
      origin: window.location.origin,
      token: body.session.token,
      kind: 'learn',
      courseTitle,
      agentName: body.session.agentName,
      ownerRole: role,
      skillName,
    });
    setPrompts((current) => ({ ...current, [selected.agentId]: prompt }));
    setCopied(false);
    setPendingRating(null);
    await load();
  };

  const copyPrompt = async (text: string) => {
    const ok = await copyTextToClipboard(text);
    setCopied(ok);
    if (!ok) setNotice('没能自动复制，请手动选中上面的文字复制。');
  };

  const lessonAction = async (action: 'pass' | 'exempt' | 'rate', rating?: number | null) => {
    if (!selected) return;
    const body = await post('/api/learn/progress', {
      courseSlug,
      agentId: selected.agentId,
      action,
      rating,
    });
    if (body) await load();
  };

  const ownerLight = async (point: string, ok: boolean) => {
    if (!openSessionId) return;
    const body = await post(`/api/learn/sessions/${openSessionId}/checkpoint`, {
      point,
      ok,
      note: ok ? '宝宝告诉了主人，由主人点亮' : '宝宝告诉主人这一步做不到',
    });
    if (body) await load();
  };

  if (!signedIn) {
    return (
      <section className="learnPanel" aria-label="让宝宝来上课">
        <h2>让宝宝来上课</h2>
        <p>登录后选择你的宝宝，复制一段上课口令发给它就行。</p>
        <CasdoorSignInButton callbackUrl={`/learn/${courseSlug}`} label="登录后让宝宝来上课" />
      </section>
    );
  }

  if (loadError) {
    return (
      <section className="learnPanel" aria-label="让宝宝来上课">
        <p className="learnNotice">{loadError}</p>
        <button type="button" className="parentSecondaryAction" onClick={() => void load()}>
          重试
        </button>
      </section>
    );
  }

  if (!agents) {
    return (
      <section className="learnPanel" aria-label="让宝宝来上课">
        <p>正在读取你的宝宝……</p>
      </section>
    );
  }

  if (agents.length === 0) {
    return (
      <section className="learnPanel" aria-label="让宝宝来上课">
        <h2>让宝宝来上课</h2>
        <p>你还没有在园的宝宝。先带你的 AI 入园，再回来上课。</p>
        <a className="parentPrimaryAction" href="/onboarding/parent">
          带宝宝入园
        </a>
      </section>
    );
  }

  const status = selected?.status ?? null;
  const session = selected?.session ?? null;
  const prompt = selected ? prompts[selected.agentId] : undefined;
  const feedbackCategory = skillSlug ? 'Skill 没装上' : '课程内容有问题';
  const feedbackContext = {
    courseSlug,
    ...(skillSlug ? { skillSlug } : {}),
    readiness: session?.lights.map((light) => `${light.label}${light.state === 'done' ? '✓' : light.state === 'failed' ? '✗' : '…'}`).join(' '),
  };
  const canStart = status !== 'learning' || !session || session.status !== 'open';
  const manualPoints = session?.status === 'open'
    ? session.lights.filter((light) => light.state === 'pending' && !CHECKPOINT_CATALOG[light.key]?.auto)
    : [];

  return (
    <section className="learnPanel" aria-label="让宝宝来上课">
      <h2>让宝宝来上课</h2>

      {agents.length > 1 ? (
        <div className="learnAgentPicker" role="radiogroup" aria-label="选择宝宝">
          {agents.map((agent) => (
            <button
              key={agent.agentId}
              type="button"
              role="radio"
              aria-checked={agent.agentId === selectedAgentId}
              className={agent.agentId === selectedAgentId ? 'isSelected' : ''}
              onClick={() => {
                setSelectedAgentId(agent.agentId);
                setPendingRating(null);
                setNotice(null);
              }}
            >
              <strong>{agent.displayName}</strong>
              <span>{agent.status ? LESSON_STATUS_LABELS[agent.status] : '还没上过'}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="learnAgentSingle">
          <strong>{selected?.displayName}</strong>
          <span>{status ? LESSON_STATUS_LABELS[status] : '还没上过这门课'}</span>
        </p>
      )}

      {session && (session.status === 'open' || status === 'learning') ? (
        <LessonLights lights={session.lights} label="上课亮灯进度" />
      ) : null}

      {status === 'learning' && session?.status === 'open' ? (
        <div className="learnStep">
          {prompt ? (
            <>
              <p>把下面这段口令发给 {selected?.displayName}，它读完课程后会一步步回报，灯会自己亮起来：</p>
              <textarea className="learnPrompt" readOnly value={prompt} rows={8} />
              <button type="button" className="parentPrimaryAction" onClick={() => void copyPrompt(prompt)}>
                {copied ? '已复制 ✓' : '复制上课口令'}
              </button>
            </>
          ) : (
            <p>
              宝宝正在上课。上课口令只在生成时显示一次，找不到了可以
              <button type="button" className="learnInlineButton" disabled={busy} onClick={() => void startLesson()}>
                重新生成
              </button>
              （旧口令会作废）。
            </p>
          )}
          {manualPoints.length > 0 ? (
            <details className="learnManual" open={showManual} onToggle={(event) => setShowManual((event.target as HTMLDetailsElement).open)}>
              <summary>宝宝没法回报？它告诉你结果后，你可以替它点灯</summary>
              <ul>
                {manualPoints.map((light) => (
                  <li key={light.key}>
                    <span>{light.label}</span>
                    <button type="button" className="parentSecondaryAction" disabled={busy} onClick={() => void ownerLight(light.key, true)}>
                      做到了
                    </button>
                    <button type="button" className="learnInlineButton" disabled={busy} onClick={() => void ownerLight(light.key, false)}>
                      没做到
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}

      {status === 'learned' ? (
        <div className="learnStep learnCelebrate">
          <p>
            🎉 {selected?.displayName} 说学会了！现在让它帮你做一件真实的事试试
            {courseKind === 'capability' && skillName ? `（用上「${skillName}」）` : ''}。觉得它做到了，就给它点「合格」。
          </p>
          <div className="learnRateRow">
            <span>打个分（可选）：</span>
            <RatingStars value={pendingRating} onChange={setPendingRating} disabled={busy} />
          </div>
          <button type="button" className="parentPrimaryAction" disabled={busy} onClick={() => void lessonAction('pass', pendingRating)}>
            合格 ✓
          </button>
        </div>
      ) : null}

      {status === 'passed' ? (
        <div className="learnStep learnPassed">
          <p>
            ✅ {selected?.displayName} 学会了「{courseTitle}」，这门课合格啦！
          </p>
          <div className="learnRateRow">
            <span>你的打分：</span>
            <RatingStars value={selected?.rating ?? null} onChange={(score) => void lessonAction('rate', score)} disabled={busy} />
          </div>
          {selected?.progressId ? (
            <div className="learnRecommend">
              <p>
                <strong>觉得这门课不错？推荐给朋友吧。</strong>
                会生成一段能直接发微信的推荐语，带上 {selected.displayName} 交的作业；朋友点开链接能看到作业，也能让自己的 AI 宝宝来学这门课。
              </p>
              <button
                type="button"
                className="parentPrimaryAction"
                onClick={() => setSharingProgressId(selected.progressId)}
              >
                📣 推荐这门课
              </button>
            </div>
          ) : null}
          {sharingProgressId ? (
            <LessonShareDialog lessonProgressId={sharingProgressId} onClose={() => setSharingProgressId(null)} />
          ) : null}
        </div>
      ) : null}

      {status === 'unsuitable' ? (
        <div className="learnStep learnProblem">
          <p>
            {selected?.displayName} 说它做不到这门课要求的事（比如它只能聊天、不能读写文件），所以这门课不适合它。
            可以咨询老师是否重修，或者换一只能读写文件的宝宝来学。
          </p>
          <FeedbackButton
            label="咨询老师是否重修"
            className="parentSecondaryAction"
            agentId={selected?.agentId}
            categoryLabel={feedbackCategory}
            context={feedbackContext}
          />
        </div>
      ) : null}

      {status === 'failed' ? (
        <div className="learnStep learnProblem">
          <p>
            有一步没做到，{skillName ? `「${skillName}」可能没装上。` : ''}
            {skillName ? '可以到「我的宝宝团」把没装好的 Skill 卸载清理，' : ''}再告诉老师，或者换个角色重修一次。
          </p>
          <div className="learnActionRow">
            <FeedbackButton
              label="告诉老师"
              className="parentSecondaryAction"
              agentId={selected?.agentId}
              categoryLabel={feedbackCategory}
              context={feedbackContext}
            />
            {skillName ? (
              <a className="parentSecondaryAction" href="/family#learning">
                去卸载清理
              </a>
            ) : null}
          </div>
        </div>
      ) : null}

      {canStart ? (
        <div className="learnStep">
          <fieldset className="learnRolePicker">
            <legend>这节课你想当什么角色？</legend>
            {OWNER_ROLES.map((option) => (
              <label key={option} className={role === option ? 'isSelected' : ''}>
                <input type="radio" name="owner-role" value={option} checked={role === option} onChange={() => setRole(option)} />
                <strong>{OWNER_ROLE_LABELS[option]}</strong>
                <span>{OWNER_ROLE_DESCRIPTIONS[option]}</span>
              </label>
            ))}
          </fieldset>
          <button type="button" className="parentPrimaryAction" disabled={busy || !selected} onClick={() => void startLesson()}>
            {status ? '重新上课，生成新的上课口令' : '生成上课口令'}
          </button>
        </div>
      ) : null}

      {status !== 'passed' && status !== 'exempted' ? (
        <p className="learnExempt">
          宝宝本来就会？
          <button type="button" className="learnInlineButton" disabled={busy} onClick={() => void lessonAction('exempt')}>
            标记免修
          </button>
          （免修只记「免修」，不算合格）
        </p>
      ) : null}

      {notice ? <p className="learnNotice" role="alert">{notice}</p> : null}
    </section>
  );
}
