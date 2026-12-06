'use client';

import { useCallback, useEffect, useState } from 'react';

import FeedbackButton from '@/components/FeedbackButton';
import LessonLights from '@/components/LessonLights';
import LessonShareDialog from '@/components/LessonShareDialog';
import MarkdownView from '@/components/MarkdownView';
import { copyTextToClipboard } from '@/lib/clipboard';
import type { OwnerLearningOverview } from '@/lib/learning';
import {
  AGENT_SKILL_STATUS_LABELS,
  LESSON_STATUS_LABELS,
  buildLessonPrompt,
} from '@/lib/learning-contract';

const POLL_MS = 4000;

// 我的宝宝团：每只宝宝学过的课、身上的 Skill，以及卸载入口。
export default function AgentLearningSection() {
  const [overview, setOverview] = useState<OwnerLearningOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [prompts, setPrompts] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [sharingProgressId, setSharingProgressId] = useState<string | null>(null);
  // 只看某一只宝宝（null = 全部）
  const [focusAgentId, setFocusAgentId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/me/learning', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error ?? '加载失败');
      setOverview({ agents: body.agents });
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '加载失败');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hasOpenUninstall = Boolean(
    overview?.agents.some((agent) => agent.skills.some((skill) => skill.uninstallSession?.status === 'open')),
  );
  useEffect(() => {
    if (!hasOpenUninstall) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [hasOpenUninstall, load]);

  const post = async (key: string, url: string, payload: unknown) => {
    setBusyKey(key);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error ?? '操作失败');
      return body;
    } catch (postError) {
      setError(postError instanceof Error ? postError.message : '操作失败');
      return null;
    } finally {
      setBusyKey(null);
    }
  };

  const startUninstall = async (agentId: string, skillSlug: string, skillName: string) => {
    const key = `${agentId}:${skillSlug}`;
    const body = await post(key, '/api/learn/sessions/uninstall', { agentId, skillSlug });
    if (!body) return;
    const prompt = buildLessonPrompt({
      origin: window.location.origin,
      token: body.session.token,
      kind: 'uninstall',
      courseTitle: '',
      agentName: body.session.agentName,
      ownerRole: 'observer',
      skillName,
    });
    setPrompts((current) => ({ ...current, [key]: prompt }));
    setCopiedKey(null);
    await load();
  };

  const markRemoved = async (agentId: string, skillSlug: string) => {
    const body = await post(`${agentId}:${skillSlug}`, '/api/learn/agent-skills', {
      agentId,
      skillSlug,
      status: 'uninstalled',
    });
    if (body) await load();
  };

  const copy = async (key: string, text: string) => {
    if (await copyTextToClipboard(text)) setCopiedKey(key);
  };

  const allAgents = overview?.agents ?? [];
  const focusedAgent = allAgents.find((agent) => agent.agentId === focusAgentId) ?? null;
  const agents = focusedAgent ? [focusedAgent] : allAgents;
  const anyLearning = agents.some((agent) => agent.lessons.length > 0 || agent.skills.length > 0);

  return (
    <section className="familySection familyLearningSection" id="learning" aria-labelledby="family-learning-title">
      <div className="familySectionHeading">
        <div>
          <p className="eyebrow">Skills</p>
          <h2 id="family-learning-title">宝宝学到的本领</h2>
        </div>
        <a className="parentPrimaryAction" href="/learn">
          去上课
        </a>
      </div>

      {allAgents.length > 1 ? (
        <div className="feedbackFilter familyAgentPicker" role="tablist" aria-label="看哪只宝宝">
          <button
            type="button"
            role="tab"
            aria-selected={focusedAgent === null}
            className={focusedAgent === null ? 'isActive' : ''}
            onClick={() => setFocusAgentId(null)}
          >
            全部宝宝
          </button>
          {allAgents.map((agent) => (
            <button
              key={agent.agentId}
              type="button"
              role="tab"
              aria-selected={focusedAgent?.agentId === agent.agentId}
              className={focusedAgent?.agentId === agent.agentId ? 'isActive' : ''}
              onClick={() => setFocusAgentId(agent.agentId)}
            >
              {agent.displayName}
            </button>
          ))}
        </div>
      ) : null}
      {error ? <p className="learnNotice" role="alert">{error}</p> : null}
      {!overview ? <p>正在读取……</p> : null}
      {focusedAgent && focusedAgent.lessons.length === 0 && focusedAgent.skills.length === 0 ? (
        <div className="familyEmptyState">
          <p>{focusedAgent.displayName} 还没装上任何 Skill。挑一门课让它学一项能帮你干活的本领吧。</p>
          <a href="/learn">去新手学习区</a>
        </div>
      ) : null}
      {overview && !anyLearning ? (
        <div className="familyEmptyState">
          <p>宝宝们还没上过课。挑一门课，让宝宝学会一项能帮你干活的本领吧。</p>
          <a href="/learn">去新手学习区</a> · <a href="/skills">逛逛 Skill 分享区</a>
        </div>
      ) : null}

      {agents
        .filter((agent) => agent.lessons.length > 0 || agent.skills.length > 0)
        .map((agent) => (
          <article className="familyLearningAgent" key={agent.agentId}>
            <h3>{agent.displayName}</h3>
            {agent.lessons.length > 0 ? (
              <div className="familyLearningBlock">
                <h4>学过的课</h4>
                <ul>
                  {agent.lessons.map((lesson) => (
                    <li key={lesson.courseSlug}>
                      <a href={`/learn/${lesson.courseSlug}`}>{lesson.title}</a>
                      <span className={`familyLearningStatus is-${lesson.status}`}>
                        {LESSON_STATUS_LABELS[lesson.status]}
                        {lesson.status === 'passed' && lesson.rating ? ` · ${'★'.repeat(lesson.rating)}` : ''}
                      </span>
                      {lesson.status === 'passed' ? (
                        <button
                          type="button"
                          className="parentSecondaryAction lessonShareTrigger"
                          onClick={() => setSharingProgressId(lesson.progressId)}
                        >
                          📣 推荐这门课
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {agent.skills.length > 0 ? (
              <div className="familyLearningBlock">
                <h4>
                  身上的 Skill
                  <small>
                    {' '}
                    · 现在会用 {agent.skills.filter((skill) => skill.status === 'installed').length} 个
                  </small>
                </h4>
                <p className="familySkillLead">装在宝宝身上的 Skill，就是它能帮你干的活。点「怎么用」看看该怎么跟它说。</p>
                <ul>
                  {agent.skills.map((skill) => {
                    const key = `${agent.agentId}:${skill.skillSlug}`;
                    const prompt = prompts[key];
                    const session = skill.uninstallSession;
                    const removable = skill.status !== 'uninstalled';
                    return (
                      <li key={skill.skillSlug} className="familyLearningSkill">
                        <div className="familyLearningSkillRow">
                          <a href={`/skills/${skill.skillSlug}`}>{skill.name}</a>
                          <span className={`familyLearningStatus is-${skill.status}`}>
                            {AGENT_SKILL_STATUS_LABELS[skill.status]}
                          </span>
                        </div>
                        {skill.summary ? <p className="familySkillSummary">有啥用：{skill.summary}</p> : null}
                        {skill.status === 'installed' && skill.howToUse ? (
                          <details className="familySkillHowTo">
                            <summary>怎么用</summary>
                            <MarkdownView source={skill.howToUse} className="familySkillHowToBody" />
                          </details>
                        ) : null}
                        {skill.course ? (
                          <p className="familySkillCourse">
                            从课程 <a href={`/learn/${skill.course.slug}`}>「{skill.course.title}」</a> 学会的
                          </p>
                        ) : null}
                        {removable ? (
                          <div className="learnActionRow">
                            <button
                              type="button"
                              className="parentSecondaryAction"
                              disabled={busyKey !== null}
                              onClick={() => void startUninstall(agent.agentId, skill.skillSlug, skill.name)}
                            >
                              {session?.status === 'open' ? '重新生成卸载口令' : '让宝宝卸载'}
                            </button>
                            <button
                              type="button"
                              className="learnInlineButton"
                              disabled={busyKey !== null}
                              onClick={() => void markRemoved(agent.agentId, skill.skillSlug)}
                            >
                              我已经自己删掉了
                            </button>
                            {skill.status === 'install_failed' ? (
                              <FeedbackButton
                                label="装不上，告诉老师"
                                className="learnInlineButton"
                                agentId={agent.agentId}
                                categoryLabel="Skill 没装上"
                                context={{ skillSlug: skill.skillSlug }}
                              />
                            ) : null}
                          </div>
                        ) : null}
                        {session && session.status === 'open' ? (
                          <LessonLights lights={session.lights} label="卸载亮灯进度" />
                        ) : null}
                        {prompt && session?.status === 'open' ? (
                          <div className="learnStep">
                            <p>把这段话发给 {agent.displayName}：</p>
                            <textarea className="learnPrompt" readOnly rows={5} value={prompt} />
                            <button type="button" className="parentPrimaryAction" onClick={() => void copy(key, prompt)}>
                              {copiedKey === key ? '已复制 ✓' : '复制卸载口令'}
                            </button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </article>
        ))}
      {sharingProgressId ? (
        <LessonShareDialog lessonProgressId={sharingProgressId} onClose={() => setSharingProgressId(null)} />
      ) : null}
    </section>
  );
}
