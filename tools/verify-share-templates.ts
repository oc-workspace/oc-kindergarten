import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { buildPublicAgentMoment } from '../lib/agent-moments';
import { publicMomentContainsBannedField } from '../lib/agent-moment-contract';
import { pickActiveTemplate, type ShareTemplateRecord } from '../lib/share-templates';
import {
  DEFAULT_SHARE_TEMPLATE_SLUGS,
  SHARE_PLACEHOLDERS_BY_KIND,
  SHARE_SAMPLE_VALUES,
  SHARE_TEMPLATE_KINDS,
  courseShareUrl,
  courseShareValues,
  isShareTemplateKind,
  shareSampleValues,
  shareTemplateBodyError,
  type ShareTemplateKind,
  cleanShareText,
  defaultShareSummary,
  formatBabyIntro,
  formatShareStars,
  lessonShareValues,
  normalizeWorkUrl,
  oneLine,
  parseLessonShareInput,
  renderShareTemplate,
  unknownPlaceholders,
} from '../lib/share-template';

const read = (path: string) => readFileSync(path, 'utf8');

async function main() {
  // 1. 占位符替换、{{?x}} 整行删除、空行合并、首尾空行去掉
  assert.equal(renderShareTemplate('A {{babyName}}\n{{?workResult}}\n\n\n\nB {{url}}\n\n', { babyName: '小橘', url: 'u' }), 'A 小橘\n\nB u');
  assert.equal(renderShareTemplate('\n\n作品：{{?workUrl}}\n主人说：「{{?ownerQuote}}」\nX', {}), 'X');
  assert.equal(renderShareTemplate('{{workResult}}|', {}), '|', '{{x}} 为空时替换成空字符串');
  // 行首空格、全角空格、反斜杠原样保留；CRLF 统一成 \n
  assert.equal(renderShareTemplate('(\\_/)\r\n( •ω•)  AI\r\n　全角', {}), '(\\_/)\n( •ω•)  AI\n　全角');
  assert.equal(renderShareTemplate('(\\ /)\nc(")(")', {}), '(\\ /)\nc(")(")');
  // 用户输入里的换行变成空格，不能插入多行
  assert.equal(renderShareTemplate('「{{ownerQuote}}」', { ownerQuote: '第一行\n第二行\r\n第三行' }), '「第一行 第二行 第三行」');
  // 不认识的占位符原样保留，并能被找出来；$ 不会被当成替换模式
  assert.equal(renderShareTemplate('{{unknown}} {{babyName}}', { babyName: '$& $1' }), '{{unknown}} $& $1');
  assert.deepEqual(unknownPlaceholders('{{unknown}} {{?nope}} {{url}}'), ['{{unknown}}', '{{?nope}}']);
  assert.equal(formatShareStars(4), '★★★★☆');
  assert.equal(formatShareStars(null), '');
  assert.equal(formatBabyIntro('小汤圆', '阿树'), '小汤圆（阿树家的 AI 宝宝）');
  assert.equal(formatBabyIntro('小汤圆', null), '小汤圆（AI 幼儿园的宝宝）');
  assert.equal(defaultShareSummary('写文档去 AI 味', null), '学会了「写文档去 AI 味」');
  assert.equal(defaultShareSummary('x', ' 帮主人改文章 '), '帮主人改文章');
  assert.equal(oneLine(' a b '), 'a b');

  // 2. 主人填的文字：超长截断、敏感信息拒绝、必填
  const long = cleanShareText('一'.repeat(80), { field: '「做了啥」', maximum: 40, required: true });
  assert.ok(long.ok && Array.from(long.text!).length === 40);
  assert.equal(cleanShareText('key sk-abcdefghijklmnopqrstuvwxyz', { field: '「效果」', maximum: 40 }).ok, false);
  assert.equal(cleanShareText('联系 me@example.com', { field: '「主人说」', maximum: 60 }).ok, false);
  assert.equal(cleanShareText('  ', { field: '「做了啥」', maximum: 40, required: true }).ok, false);
  assert.deepEqual(cleanShareText(undefined, { field: '「效果」', maximum: 40 }), { ok: true, text: null });

  // 3. 作品链接规则
  const bad = [
    'http://example.com/a',
    'javascript:alert(1)',
    'data:text/html,hi',
    'https://localhost/x',
    'https://127.0.0.1/x',
    'https://10.0.0.2/x',
    'https://[::1]/x',
    'https://intranet/x',
    'https://example.com/a?token=abc',
    'https://example.com/a?access_token=abc',
    'https://example.com/a?X-Amz-Signature=abc',
    'https://example.com/a?api_key=abc',
    'https://example.com/a?code=abc',
    'https://example.com/a#access_token=abc',
    'https://example.com/sk-abcdefghijklmnopqrstuvwxyz',
    `https://example.com/${'a'.repeat(300)}`,
    'https://example.com/a b',
  ];
  for (const url of bad) assert.equal(normalizeWorkUrl(url).ok, false, url);
  assert.deepEqual(normalizeWorkUrl('https://user:pass@example.com/doc'), { ok: true, url: 'https://example.com/doc' });
  assert.deepEqual(normalizeWorkUrl('https://github.com/xxx/my-first-miniapp'), {
    ok: true,
    url: 'https://github.com/xxx/my-first-miniapp',
  });
  // 文档地址里的长串 ID 不算密钥
  const feishu = 'https://abc.feishu.cn/docx/AbCdEf1234567890AbCdEf1234567890xyz';
  assert.deepEqual(normalizeWorkUrl(feishu), { ok: true, url: feishu });
  assert.deepEqual(normalizeWorkUrl(''), { ok: true, url: null });

  // 4. 解析弹层提交
  const parsed = parseLessonShareInput({ workSummary: ' 帮主人改周报\n', workResult: '', workUrl: ' https://example.com/r ', showOwnerName: true });
  assert.deepEqual(parsed, {
    ok: true,
    value: { workSummary: '帮主人改周报', workResult: null, workUrl: 'https://example.com/r', ownerQuote: null, showOwnerName: true },
  });
  assert.equal(parseLessonShareInput({ workSummary: '' }).ok, false);
  assert.equal(parseLessonShareInput({ workSummary: 'x', workUrl: 'http://a.com' }).ok, false);
  assert.equal(parseLessonShareInput({ workSummary: 'x', showOwnerName: 'yes' }).ok, false);
  assert.equal(parseLessonShareInput({ workSummary: 'x' }).ok && (parseLessonShareInput({ workSummary: 'x' }) as any).value.showOwnerName, false, '默认不显示昵称');

  // 5. 仓库自带的两套模板（lesson：classic-x；course：course-classic）：字段全有、只有必填，和快照比对
  // 编译成 CommonJS 后 import() 会变成 require()，读不了 .mjs，所以用原生 import。
  const nativeImport = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<any>;
  const { loadShareTemplates, SHARE_TEMPLATE_PLACEHOLDERS_BY_KIND } = await nativeImport(
    pathToFileURL(join(process.cwd(), 'scripts/learning-content.mjs')).href,
  );
  // 导入脚本和网站用的占位符清单一致
  for (const kind of SHARE_TEMPLATE_KINDS) {
    assert.deepEqual([...SHARE_TEMPLATE_PLACEHOLDERS_BY_KIND[kind]].sort(), SHARE_PLACEHOLDERS_BY_KIND[kind].map((item) => item.name).sort(), kind);
  }
  const { templates, errors } = await loadShareTemplates('content');
  assert.deepEqual(errors, []);
  assert.deepEqual(
    (templates as Array<{ slug: string; kind: string }>).map((template) => `${template.kind}:${template.slug}`).sort(),
    ['course:course-classic', 'lesson:classic-x'],
  );
  assert.equal(DEFAULT_SHARE_TEMPLATE_SLUGS.lesson, 'classic-x');
  assert.equal(DEFAULT_SHARE_TEMPLATE_SLUGS.course, 'course-classic');
  const snapshots = JSON.parse(read('tools/fixtures/share-template-snapshots.json')) as Record<string, { full: string; minimal: string }>;
  const minimal = lessonShareValues(
    { babyName: '小汤圆', ownerName: '阿树', courseTitle: '写文档去 AI 味', skillName: null, rating: null },
    { workSummary: '帮主人把一篇周报改得不像 AI 写的', workResult: null, workUrl: null, ownerQuote: null, showOwnerName: false },
    'https://kindergarten.rococo.dev/moments/k7Qx2m',
  );
  const courseMinimal = courseShareValues(
    { title: '看懂 429 这类报错', summary: '让宝宝学会把报错翻译成大白话。' },
    courseShareUrl('https://kindergarten.rococo.dev/', 'read-error-codes'),
  );
  assert.equal(courseMinimal.url, 'https://kindergarten.rococo.dev/learn/read-error-codes');
  const SIGNATURE = '૮꒰ ˶ᵔ ᵕ ᵔ˶ ꒱ა AI 幼儿园';
  for (const template of templates as Array<{ slug: string; kind: ShareTemplateKind; body: string }>) {
    assert.deepEqual(unknownPlaceholders(template.body, template.kind), [], template.slug);
    assert.equal(shareTemplateBodyError(template.body, template.kind), null, template.slug);
    const full = renderShareTemplate(template.body, shareSampleValues(template.kind));
    const small = renderShareTemplate(template.body, template.kind === 'course' ? courseMinimal : minimal);
    assert.equal(full, snapshots[template.slug]?.full, `${template.slug} full`);
    assert.equal(small, snapshots[template.slug]?.minimal, `${template.slug} minimal`);
    assert.ok(!small.includes('{{'), template.slug);
    // 只有落款有颜文字（负责人 2026-12-06）
    const lines = full.split('\n');
    assert.equal(lines[lines.length - 1], SIGNATURE, template.slug);
    assert.ok(!lines.slice(0, -1).some((line) => /[ヽノ꒰꒱ᵔ･＼／ω]/.test(line)), `${template.slug} 正文里不要颜文字`);
  }
  // 示例逐字一致
  const classic = (templates as Array<{ slug: string; body: string }>).find((template) => template.slug === 'classic-x')!;
  assert.equal(
    renderShareTemplate(classic.body, SHARE_SAMPLE_VALUES),
    [
      '小汤圆（阿树家的 AI 宝宝）学会了一门课：「写文档去 AI 味」',
      '【合格】★★★★★',
      '',
      '交的作业：帮主人把一篇周报改得不像 AI 写的',
      '效果：AI 味 82 分 → 23 分',
      '作品：https://docs.example.com/weekly-report',
      '主人说：「终于能直接发给老板了」',
      '',
      '这门课挺有用，推荐你家的 AI 宝宝也来学：',
      'https://kindergarten.rococo.dev/moments/k7Qx2m',
      '',
      SIGNATURE,
    ].join('\n'),
  );
  // 只填「做了啥」、没打分：选填三行整行删掉
  assert.ok(!renderShareTemplate(classic.body, minimal).includes('作品：'));
  assert.ok(!renderShareTemplate(classic.body, minimal).includes('效果：'));

  // 5b. 后台编辑模板的检查
  assert.equal(shareTemplateBodyError('「{{courseTitle}}」\n{{url}}', 'course'), null);
  assert.match(shareTemplateBodyError('「{{courseTitle}}」', 'course') ?? '', /\{\{url\}\}/);
  assert.match(shareTemplateBodyError('{{url}}', 'lesson') ?? '', /courseTitle/);
  assert.match(shareTemplateBodyError('「{{courseTitle}}」{{workSummary}}\n{{url}}', 'course') ?? '', /不认识/, 'course 模板不能用作业字段');
  assert.match(shareTemplateBodyError('「{{courseTitle}}」{{nope}}\n{{url}}', 'lesson') ?? '', /不认识/);
  assert.match(shareTemplateBodyError(' ', 'lesson') ?? '', /不能为空/);
  assert.match(shareTemplateBodyError(`{{courseTitle}}{{url}}${'x'.repeat(2001)}`, 'lesson') ?? '', /最多/);
  assert.ok(isShareTemplateKind('course') && !isShareTemplateKind('diary'));

  // 6. 当前使用：按类挑；没设置或停用时回退这一类的默认模板，再不行用这一类第一套启用的
  const record = (slug: string, enabled = true, kind: ShareTemplateKind = 'lesson'): ShareTemplateRecord => ({
    slug, kind, name: slug, description: '', body: '{{url}}', renderRisk: 'low', enabled, sortOrder: 0, source: 'repo', version: 1, updatedAt: '',
  });
  assert.equal(pickActiveTemplate([record('a'), record('classic-x')], null)?.slug, 'classic-x');
  assert.equal(pickActiveTemplate([record('a'), record('classic-x')], 'a')?.slug, 'a');
  assert.equal(pickActiveTemplate([record('a', false), record('classic-x')], 'a')?.slug, 'classic-x');
  assert.equal(pickActiveTemplate([record('a'), record('classic-x', false)], 'zzz')?.slug, 'a');
  assert.equal(pickActiveTemplate([record('a', false)], null), null);
  // 另一类的模板不会被选中
  assert.equal(pickActiveTemplate([record('course-classic', true, 'course'), record('classic-x')], 'course-classic', 'lesson')?.slug, 'classic-x');
  assert.equal(pickActiveTemplate([record('course-classic', true, 'course'), record('classic-x')], null, 'course')?.slug, 'course-classic');
  assert.equal(pickActiveTemplate([record('classic-x')], null, 'course'), null);

  // 7. 公开页的课程作业卡片：没有动态条目也能显示；不泄露内部字段；不是 https 的链接不放出
  const base = {
    shareSlug: 'A'.repeat(32),
    displayName: '小汤圆',
    studentNo: 12,
    characterVariant: 'girl',
    appearancePreset: 'classic',
    color: null,
    title: '学会了「写文档去 AI 味」',
    ownerCaption: '终于能直接发给老板了',
    template: 'achievement',
    visibility: 'unlisted',
    publishedAt: new Date('2026-12-06T08:00:00Z'),
    items: [],
  };
  const lesson = {
    courseSlug: 'less-ai-tone',
    courseTitle: '写文档去 AI 味',
    skillName: 'lieflat-less-ai-tone',
    workSummary: '帮主人把一篇周报改得不像 AI 写的',
    workResult: 'AI 味 82 分 → 23 分',
    workUrl: 'https://docs.example.com/weekly-report',
    rating: 5,
    ownerName: null,
  };
  const moment = buildPublicAgentMoment({ ...base, lesson });
  assert.ok(moment?.lesson);
  assert.equal(moment!.agent.studentNo, 12);
  assert.equal(moment!.lesson!.ownerName, undefined, '默认不显示主人昵称');
  assert.equal(publicMomentContainsBannedField(moment), false);
  assert.equal(buildPublicAgentMoment({ ...base, lesson: { ...lesson, workUrl: 'javascript:alert(1)' } })?.lesson?.workUrl, undefined);
  assert.equal(buildPublicAgentMoment({ ...base, lesson: { ...lesson, workSummary: null } }), null);
  assert.equal(buildPublicAgentMoment({ ...base, lesson: null }), null, '动态类成长瞬间仍然要 1–2 条动态');

  // 8. 接线
  const card = read('components/PublicAgentMomentCard.tsx');
  assert.match(card, /我也想让宝宝学这门课/);
  assert.match(card, /rel="noopener noreferrer nofollow ugc"/);
  assert.match(card, /外部链接，由主人提供/);
  assert.match(read('lib/agent-moments.ts'), /eq\(agentMoments\.source, 'lesson'\)/);
  assert.match(read('lib/lesson-share.ts'), /'主人把这节课标为合格以后才能分享'/);
  assert.match(read('lib/lesson-share.ts'), /visibility: 'unlisted'/);
  assert.match(read('scripts/import-learning-content.mjs'), /on conflict \(key\) do nothing/);
  assert.match(read('components/AdminNav.tsx'), /\/admin\/share-templates/);
  assert.match(read('components/LessonShareDialog.tsx'), /SHARE_WORK_URL_HINT/);
  assert.match(read('components/CourseLearningPanel.tsx'), /📣 推荐这门课/);
  assert.match(read('app/learn/page.tsx'), /<CourseShareButton/);
  assert.match(read('app/learn/[slug]/page.tsx'), /<CourseShareButton/);
  assert.match(read('app/api/share-templates/active/route.ts'), /kind === 'lesson' && !\(await authenticatedParentUserId\(\)\)/);
  assert.match(read('scripts/import-learning-content.mjs'), /source = 'repo' and deleted_at is null and not \(slug = any/);
  const kindMigration = read('drizzle/0024_share_template_kinds.sql');
  assert.match(kindMigration, /ADD COLUMN IF NOT EXISTS "kind"/);
  assert.match(kindMigration, /ADD COLUMN IF NOT EXISTS "deleted_at"/);
  const migration = read('drizzle/0023_lesson_share.sql');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "share_templates"/);
  assert.match(migration, /agent_moments_lesson_fields_check/);
  for (const slug of ['welcome', 'word-pdf-images', 'read-error-codes', 'buy-tokens', 'less-ai-tone', 'wechat-miniprogram']) {
    const course = JSON.parse(read(`content/courses/${slug}/course.json`));
    assert.ok(typeof course.shareSummary === 'string' && Array.from(course.shareSummary as string).length <= 40, slug);
  }

  console.log('verify-share-templates: ok');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
