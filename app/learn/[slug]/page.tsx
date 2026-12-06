import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import AgentViewToggle from '@/components/AgentViewToggle';
import CourseLearningPanel from '@/components/CourseLearningPanel';
import CourseShareButton from '@/components/CourseShareButton';
import LearningTopbar from '@/components/LearningTopbar';
import MarkdownView from '@/components/MarkdownView';
import { getPublishedCourse } from '@/lib/learning';
import { COURSE_KIND_BADGES, skillSourceLabel } from '@/lib/learning-labels';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const course = await getPublishedCourse(params.slug);
  return course
    ? { title: `${course.title} · OC Kindergarten`, description: course.summary }
    : { title: '找不到这门课 · OC Kindergarten' };
}

export default async function CoursePage({ params }: { params: { slug: string } }) {
  const [signedIn, course] = await Promise.all([
    authenticatedParentUserId().then(Boolean),
    getPublishedCourse(params.slug),
  ]);
  if (!course) notFound();

  return (
    <main className="learnShell">
      <LearningTopbar signedIn={signedIn} active="learn" callbackUrl={`/learn/${course.slug}`} />
      <article className="learnCourse" aria-labelledby="course-title">
        <header className="learnCourseHeader">
          <a className="learnBack" href="/learn">
            ← 新手学习区
          </a>
          <span className={`learnKindBadge is-${course.kind}`}>{COURSE_KIND_BADGES[course.kind]}</span>
          <h1 id="course-title">{course.title}</h1>
          <p>{course.summary}</p>
          <p className="learnCourseMeta">
            {course.estimatedMinutes ? `约 ${course.estimatedMinutes} 分钟` : null}
            {course.suitableAgents.length > 0 ? ` · 适合：${course.suitableAgents.join('、')}` : ''}
          </p>
          <div className="learnCourseShareRow">
            <CourseShareButton
              courseSlug={course.slug}
              course={{
                title: course.title,
                summary: course.summary,
                skillName: course.skills[0]?.name ?? null,
                skillSummary: course.skills[0]?.summary ?? null,
              }}
            />
            <span>觉得有用？推荐给朋友，让他们的 AI 宝宝也来学。</span>
          </div>
          {course.skills.length > 0 ? (
            <div className="learnCourseSkills">
              <span>配套 Skill：</span>
              <ul className="learnCourseSkillList">
                {course.skills.map((skill) => (
                  <li key={skill.slug}>
                    <a href={`/skills/${skill.slug}`}>{skill.name}</a>
                    <span className="learnSkillSource">
                      来源：
                      <a href={skill.sourceUrl} target="_blank" rel="noopener noreferrer">
                        {skillSourceLabel(skill.sourceUrl)} ↗
                      </a>
                      {skill.author ? ` · 作者 ${skill.author}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </header>

        <div className="learnCourseBody">
          <MarkdownView source={course.ownerView} className="learnOwnerView" />
          <AgentViewToggle>
            <MarkdownView source={course.agentView} className="learnAgentMarkdown" />
          </AgentViewToggle>
        </div>

        <CourseLearningPanel
          signedIn={signedIn}
          courseSlug={course.slug}
          courseTitle={course.title}
          courseKind={course.kind}
          skillSlug={course.skills[0]?.slug ?? null}
          skillName={course.skills[0]?.name ?? null}
        />
      </article>
    </main>
  );
}
