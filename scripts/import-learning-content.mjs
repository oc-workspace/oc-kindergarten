// 把仓库 content/ 里的课程与 Skill 写入数据库（可重复执行）。
// 只更新 source = 'repo' 的记录；内容变化时课程新增一个版本，旧版本保留。
import path from 'node:path';

import postgres from 'postgres';

import { loadLearningContent, loadShareTemplates } from './learning-content.mjs';

const LEARNING_FEEDBACK_CATEGORIES = ['Skill 没装上', '课程内容有问题'];
const FEEDBACK_SEED_KEY = 'learning_feedback_categories_seeded';

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for learning content import');
}

const contentRoot = path.join(process.cwd(), 'content');
const { skills, courses, errors: learningErrors } = await loadLearningContent(contentRoot);
const { templates: shareTemplates, errors: templateErrors } = await loadShareTemplates(contentRoot);
const errors = [...learningErrors, ...templateErrors];
if (errors.length > 0) {
  process.stderr.write(`Learning content is invalid:\n- ${errors.join('\n- ')}\n`);
  process.exit(1);
}

const sql = postgres(databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
const summary = { skills: 0, courses: 0, newVersions: 0, archived: 0, skipped: 0, shareTemplates: 0 };
// 每类分享模板「当前使用」的设置键和默认模板（和 lib/share-template.ts 一致）
const SHARE_TEMPLATE_DEFAULTS = [
  { kind: 'lesson', key: 'share.lessonTemplate', slug: 'classic-x' },
  { kind: 'course', key: 'share.courseTemplate', slug: 'course-classic' },
];

try {
  await sql.begin(async (tx) => {
    const skillIds = new Map();
    for (const skill of skills) {
      const [existing] = await tx`select id, source from skills where slug = ${skill.slug}`;
      if (existing && existing.source !== 'repo') {
        summary.skipped += 1;
        skillIds.set(skill.slug, existing.id);
        continue;
      }
      const [row] = await tx`
        insert into skills (
          slug, source, status, origin, name, summary, description, tags, suitable_agents,
          source_url, source_commit, license, license_note, author, author_url, sort_order,
          content_hash, bundle, published_at, archived_at
        ) values (
          ${skill.slug}, 'repo', ${skill.status}, ${skill.origin}, ${skill.name}, ${skill.summary},
          ${skill.description}, ${skill.tags}::text[], ${skill.suitableAgents}::text[],
          ${skill.sourceUrl}, ${skill.sourceCommit}, ${skill.license}, ${skill.licenseNote},
          ${skill.author}, ${skill.authorUrl}, ${skill.sortOrder}, ${skill.contentHash},
          ${skill.bundle ? sql.json(skill.bundle) : null},
          ${skill.status === 'published' ? sql`now()` : null},
          ${skill.status === 'archived' ? sql`now()` : null}
        )
        on conflict (slug) do update set
          status = excluded.status, origin = excluded.origin, name = excluded.name,
          summary = excluded.summary, description = excluded.description, tags = excluded.tags,
          suitable_agents = excluded.suitable_agents, source_url = excluded.source_url,
          source_commit = excluded.source_commit, license = excluded.license,
          license_note = excluded.license_note, author = excluded.author,
          author_url = excluded.author_url, sort_order = excluded.sort_order,
          content_hash = excluded.content_hash, bundle = excluded.bundle,
          published_at = coalesce(skills.published_at, excluded.published_at),
          archived_at = excluded.archived_at,
          updated_at = case when skills.content_hash is distinct from excluded.content_hash
            or skills.status <> excluded.status or skills.sort_order <> excluded.sort_order
            then now() else skills.updated_at end
        returning id
      `;
      skillIds.set(skill.slug, row.id);
      summary.skills += 1;
    }
    const contentSkillSlugs = skills.map((skill) => skill.slug);
    const archivedSkills = await tx`
      update skills set status = 'archived', archived_at = coalesce(archived_at, now()), updated_at = now()
      where source = 'repo' and status <> 'archived' and not (slug = any(${contentSkillSlugs}::text[]))
      returning id
    `;
    summary.archived += archivedSkills.length;

    for (const course of courses) {
      const [existing] = await tx`select id, source from courses where slug = ${course.slug}`;
      if (existing && existing.source !== 'repo') {
        summary.skipped += 1;
        continue;
      }
      const [row] = await tx`
        insert into courses (slug, source, status, area, kind, sort_order, published_at, archived_at)
        values (
          ${course.slug}, 'repo', ${course.status}, ${course.area}, ${course.kind}, ${course.sortOrder},
          ${course.status === 'published' ? sql`now()` : null},
          ${course.status === 'archived' ? sql`now()` : null}
        )
        on conflict (slug) do update set
          status = excluded.status, area = excluded.area, kind = excluded.kind,
          sort_order = excluded.sort_order,
          published_at = coalesce(courses.published_at, excluded.published_at),
          archived_at = excluded.archived_at
        returning id, current_version_id
      `;
      const [latest] = await tx`
        select id, version, content_hash from course_versions
        where course_id = ${row.id} order by version desc limit 1
      `;
      let currentVersionId = latest?.id ?? null;
      if (!latest || latest.content_hash !== course.contentHash) {
        const [version] = await tx`
          insert into course_versions (
            course_id, version, title, summary, tags, suitable_agents, estimated_minutes,
            owner_view, agent_view, checkpoints, content_hash, change_note
          ) values (
            ${row.id}, ${(latest?.version ?? 0) + 1}, ${course.title}, ${course.summary},
            ${course.tags}::text[], ${course.suitableAgents}::text[], ${course.estimatedMinutes},
            ${course.ownerView}, ${course.agentView}, ${course.checkpoints}::text[],
            ${course.contentHash}, ${course.changeNote}
          )
          returning id
        `;
        currentVersionId = version.id;
        summary.newVersions += 1;
      }
      if (row.current_version_id !== currentVersionId || !latest || latest.content_hash !== course.contentHash) {
        await tx`update courses set current_version_id = ${currentVersionId}, updated_at = now() where id = ${row.id}`;
      }
      await tx`
        update course_versions set share_summary = ${course.shareSummary}
        where id = ${currentVersionId} and share_summary is distinct from ${course.shareSummary}
      `;
      await tx`delete from course_skills where course_id = ${row.id}`;
      for (const [index, slug] of course.skills.entries()) {
        await tx`
          insert into course_skills (course_id, skill_id, sort_order)
          values (${row.id}, ${skillIds.get(slug)}, ${index})
        `;
      }
      summary.courses += 1;
    }
    const contentCourseSlugs = courses.map((course) => course.slug);
    const archivedCourses = await tx`
      update courses set status = 'archived', archived_at = coalesce(archived_at, now()), updated_at = now()
      where source = 'repo' and status <> 'archived' and not (slug = any(${contentCourseSlugs}::text[]))
      returning id
    `;
    summary.archived += archivedCourses.length;

    // 分享模板：只更新 source = 'repo' 的（后台改过的是 editor，不覆盖；后台删掉的不加回来）；
    // 正文变了版本号加 1；启用 / 停用以后台为准，不覆盖。
    for (const template of shareTemplates) {
      const [existing] = await tx`select source, body, version, deleted_at from share_templates where slug = ${template.slug}`;
      if (existing && (existing.source !== 'repo' || existing.deleted_at !== null)) {
        summary.skipped += 1;
        continue;
      }
      if (!existing) {
        await tx`
          insert into share_templates (slug, kind, name, description, body, render_risk, enabled, sort_order, source, version)
          values (${template.slug}, ${template.kind}, ${template.name}, ${template.description}, ${template.body}, ${template.renderRisk},
            ${template.enabled}, ${template.sortOrder}, 'repo', 1)
        `;
      } else {
        await tx`
          update share_templates set
            kind = ${template.kind}, name = ${template.name}, description = ${template.description}, body = ${template.body},
            render_risk = ${template.renderRisk}, sort_order = ${template.sortOrder},
            version = case when body is distinct from ${template.body} then version + 1 else version end,
            updated_at = case when body is distinct from ${template.body} or name is distinct from ${template.name}
              or description is distinct from ${template.description} or render_risk is distinct from ${template.renderRisk}
              or sort_order is distinct from ${template.sortOrder} then now() else updated_at end
          where slug = ${template.slug}
        `;
      }
      summary.shareTemplates += 1;
    }
    // 仓库里去掉的模板（例如第一期的 6 套兔子模板）：还没在后台改过的标记为删除；旧分享记着代号，不受影响
    const removedTemplates = await tx`
      update share_templates set deleted_at = now(), enabled = false, updated_at = now()
      where source = 'repo' and deleted_at is null and not (slug = any(${shareTemplates.map((template) => template.slug)}::text[]))
      returning slug
    `;
    summary.removedShareTemplates = removedTemplates.length;
    // 每类「当前使用」：第一次补默认；指向的模板被删掉或停用了，改回默认（后台另选的、还能用的不动）
    for (const preset of SHARE_TEMPLATE_DEFAULTS) {
      await tx`
        insert into classroom_settings (key, value)
        values (${preset.key}, ${sql.json({ slug: preset.slug })})
        on conflict (key) do nothing
      `;
      await tx`
        update classroom_settings set value = ${sql.json({ slug: preset.slug })}, updated_at = now()
        where key = ${preset.key}
          and not exists (
            select 1 from share_templates t
            where t.slug = classroom_settings.value->>'slug' and t.kind = ${preset.kind}
              and t.enabled and t.deleted_at is null
          )
          and exists (
            select 1 from share_templates d
            where d.slug = ${preset.slug} and d.enabled and d.deleted_at is null
          )
      `;
    }

    // 反馈问题类型只补一次：之后管理员改名或停用都以后台为准。
    const [seeded] = await tx`select key from classroom_settings where key = ${FEEDBACK_SEED_KEY}`;
    if (!seeded) {
      const [{ max }] = await tx`select coalesce(max(sort_order), 0) as max from feedback_categories`;
      for (const [index, label] of LEARNING_FEEDBACK_CATEGORIES.entries()) {
        const [found] = await tx`select id from feedback_categories where label = ${label}`;
        if (!found) {
          await tx`insert into feedback_categories (label, sort_order) values (${label}, ${Number(max) + index + 1})`;
        }
      }
      await tx`
        insert into classroom_settings (key, value) values (${FEEDBACK_SEED_KEY}, ${sql.json({ seeded: true })})
      `;
    }
  });
  process.stdout.write(
    `OC Kindergarten learning content imported: ${summary.skills} skills, ${summary.courses} courses, ` +
      `${summary.newVersions} new course versions, ${summary.shareTemplates} share templates (${summary.removedShareTemplates ?? 0} removed), ${summary.archived} archived, ` +
      `${summary.skipped} skipped (edited outside repo)\n`,
  );
} finally {
  await sql.end({ timeout: 5 });
}
