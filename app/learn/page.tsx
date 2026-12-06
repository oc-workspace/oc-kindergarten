import type { Metadata } from 'next';

import CourseShareButton from '@/components/CourseShareButton';
import LearningTopbar from '@/components/LearningTopbar';
import { listPublishedCourses } from '@/lib/learning';
import { COURSE_KIND_BADGES, WELCOME_COURSE_SLUG } from '@/lib/learning-labels';
import { authenticatedParentUserId } from '@/lib/parent-session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '新手学习区 · OC Kindergarten',
  description: '带着你的 AI 宝宝来上课：学会一项本领，装到宝宝身上，回到工作和生活里帮你做事。',
};

export default async function LearnPage({ searchParams }: { searchParams: { q?: string } }) {
  const query = typeof searchParams.q === 'string' ? searchParams.q.trim().slice(0, 40) : '';
  const [signedIn, courses] = await Promise.all([
    authenticatedParentUserId().then(Boolean),
    listPublishedCourses(query),
  ]);
  const welcome = query ? null : courses.find((course) => course.slug === WELCOME_COURSE_SLUG) ?? null;
  const others = courses.filter((course) => course !== welcome);

  return (
    <main className="learnShell">
      <LearningTopbar signedIn={signedIn} active="learn" callbackUrl="/learn" />
      <section className="learnIntro" aria-labelledby="learn-title">
        <p className="eyebrow">新手学习区</p>
        <h1 id="learn-title">今天想让宝宝学会什么？</h1>
        <p>
          挑一门课，复制一段「上课口令」发给你的宝宝。宝宝自己去学、去装本领，网页上的灯会一盏盏亮起来。
          学会以后，让它帮你做一件真实的事，满意就给它点个「合格」。
        </p>
        <form className="learnSearch" action="/learn" role="search">
          <input
            type="search"
            name="q"
            defaultValue={query}
            maxLength={40}
            placeholder="搜一搜：报错、去 AI 味、小程序……"
            aria-label="搜索课程"
          />
          <button type="submit" className="parentPrimaryAction">
            搜索
          </button>
          {query ? (
            <a className="parentSecondaryAction" href="/learn">
              清除
            </a>
          ) : null}
        </form>
      </section>

      {welcome ? (
        <a className="learnWelcomeCard" href={`/learn/${welcome.slug}`}>
          <span className="learnWelcomeBadge">第一次来？先上这一课</span>
          <strong>{welcome.title}</strong>
          <span>{welcome.summary}</span>
        </a>
      ) : null}

      {others.length === 0 ? (
        <p className="learnEmpty">
          {query ? `没有找到和「${query}」有关的课。` : '课程正在准备中。'}
          {' '}
          <a href="/skills">去 Skill 分享区看看</a>
        </p>
      ) : (
        <ul className="learnCourseGrid">
          {others.map((course) => (
            <li key={course.slug} className="learnCourseItem">
              <a className="learnCourseCard" href={`/learn/${course.slug}`}>
                <span className={`learnKindBadge is-${course.kind}`}>{COURSE_KIND_BADGES[course.kind]}</span>
                <strong>{course.title}</strong>
                <span className="learnCourseSummary">{course.summary}</span>
                <span className="learnCourseMeta">
                  {course.estimatedMinutes ? `约 ${course.estimatedMinutes} 分钟` : null}
                  {course.skills.length > 0 ? ` · 配套 Skill：${course.skills.map((skill) => skill.name).join('、')}` : ''}
                </span>
                {course.tags.length > 0 ? (
                  <span className="learnTags">
                    {course.tags.map((tag) => (
                      <span key={tag}>#{tag}</span>
                    ))}
                  </span>
                ) : null}
              </a>
              <CourseShareButton
                courseSlug={course.slug}
                className="learnCourseShare"
                label="📣 分享"
                course={{
                  title: course.title,
                  summary: course.summary,
                  skillName: course.skills[0]?.name ?? null,
                  skillSummary: course.skills[0]?.summary ?? null,
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
