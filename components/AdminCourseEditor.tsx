'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { notifyError, notifySuccess } from '@/components/ActionToast';
import MarkdownView from '@/components/MarkdownView';
import {
  COURSE_AREA_LABELS,
  COURSE_EDITOR_AREAS,
  COURSE_EDITOR_KINDS,
  COURSE_EDITOR_LIMITS,
  COURSE_KIND_LABELS,
  COURSE_STATUS_LABELS,
  EDITABLE_COURSE_CHECKPOINTS,
  courseCheckpointLabel,
  defaultCourseCheckpoints,
  splitCourseList,
  type CourseAdminStatus,
  type CourseEditorArea,
  type CourseEditorKind,
} from '@/lib/course-editor-contract';

interface SkillOption {
  slug: string;
  name: string;
  status: string;
}

interface FormState {
  slug: string;
  title: string;
  summary: string;
  kind: CourseEditorKind;
  area: CourseEditorArea;
  sortOrder: string;
  estimatedMinutes: string;
  tags: string;
  suitableAgents: string;
  skills: string[];
  customCheckpoints: boolean;
  checkpoints: string[];
  ownerView: string;
  agentView: string;
  changeNote: string;
}

interface CourseMeta {
  status: string;
  source: string;
  version: number | null;
  lastChangeNote: string | null;
  learnerCount: number;
}

const OWNER_TEMPLATE = `## 这节课学什么

用一两句话告诉主人：学完以后，宝宝能帮你做什么。

## 上课怎么做

1. 在课程页选好宝宝，点「生成上课口令」。
2. 把口令复制给宝宝，它会自己读课程、做练习。
3. 灯全亮了，就让宝宝帮你做一件真实的事来验收。

## 怎么验收

写清楚主人怎么判断宝宝学会了。
`;

const AGENT_TEMPLATE = `## 这节课的目标

用一两句话说明这节课要你学会什么。

## 练习

1. 第一步要做什么。
2. 做完后，回报 \`practice_done\`，note 写一句你做了什么。

## 规则

- 不要读取或上传主人的隐私文件。
- 遇到不确定的事情，先问主人。
`;

function emptyForm(): FormState {
  return {
    slug: '',
    title: '',
    summary: '',
    kind: 'foundation',
    area: 'beginner',
    sortOrder: '100',
    estimatedMinutes: '10',
    tags: '',
    suitableAgents: '所有宝宝',
    skills: [],
    customCheckpoints: false,
    checkpoints: [],
    ownerView: OWNER_TEMPLATE,
    agentView: AGENT_TEMPLATE,
    changeNote: '',
  };
}

function toPayload(form: FormState) {
  return {
    slug: form.slug.trim(),
    title: form.title,
    summary: form.summary,
    kind: form.kind,
    area: form.area,
    sortOrder: form.sortOrder.trim() === '' ? 0 : form.sortOrder,
    estimatedMinutes: form.estimatedMinutes.trim() === '' ? null : form.estimatedMinutes,
    tags: splitCourseList(form.tags),
    suitableAgents: splitCourseList(form.suitableAgents),
    skills: form.skills,
    checkpoints: form.customCheckpoints ? form.checkpoints : [],
    ownerView: form.ownerView,
    agentView: form.agentView,
    changeNote: form.changeNote,
  };
}

async function sendJson(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) {
    const errors: string[] = Array.isArray(result.errors) ? result.errors : [result.error ?? '保存失败'];
    throw Object.assign(new Error(errors[0]), { errors });
  }
  return result;
}

function charCount(value: string): number {
  return Array.from(value.trim()).length;
}

export default function AdminCourseEditor({ slug }: { slug: string | null }) {
  const isNew = slug === null;
  const [form, setForm] = useState<FormState>(emptyForm);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() => JSON.stringify(emptyForm()));
  const [meta, setMeta] = useState<CourseMeta | null>(null);
  const [skillOptions, setSkillOptions] = useState<SkillOption[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [previewTab, setPreviewTab] = useState<'owner' | 'agent'>('owner');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const url = isNew ? '/api/admin/courses' : `/api/admin/courses/${encodeURIComponent(slug)}`;
      const response = await fetch(url, { cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error ?? '课程读取失败');
      setSkillOptions(result.skills as SkillOption[]);
      if (!isNew) {
        const course = result.course;
        const draft = course.draft;
        const next: FormState = {
          slug: draft.slug,
          title: draft.title,
          summary: draft.summary,
          kind: draft.kind,
          area: draft.area,
          sortOrder: String(draft.sortOrder),
          estimatedMinutes: draft.estimatedMinutes === null ? '' : String(draft.estimatedMinutes),
          tags: draft.tags.join('，'),
          suitableAgents: draft.suitableAgents.join('，'),
          skills: draft.skills,
          customCheckpoints: draft.checkpoints.length > 0,
          checkpoints: draft.checkpoints.filter((key: string) => key !== 'read'),
          ownerView: draft.ownerView,
          agentView: draft.agentView,
          changeNote: '',
        };
        setForm(next);
        setSavedSnapshot(JSON.stringify(next));
        setMeta({
          status: course.status,
          source: course.source,
          version: course.version,
          lastChangeNote: course.lastChangeNote,
          learnerCount: course.learnerCount,
        });
      }
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : '课程读取失败');
    } finally {
      setLoading(false);
    }
  }, [isNew, slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = JSON.stringify(form) !== savedSnapshot;

  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const effectiveCheckpoints = useMemo(
    () => (form.customCheckpoints ? ['read', ...form.checkpoints] : defaultCourseCheckpoints(form.kind)),
    [form.customCheckpoints, form.checkpoints, form.kind],
  );

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function toggle(key: 'skills' | 'checkpoints', value: string) {
    setForm((current) => {
      const list = current[key];
      return {
        ...current,
        [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value],
      };
    });
  }

  async function save(status?: CourseAdminStatus) {
    setSaving(true);
    setErrors([]);
    try {
      const payload = toPayload(form);
      if (isNew) {
        const result = await sendJson('/api/admin/courses', 'POST', {
          ...payload,
          publish: status === 'published',
        });
        setSavedSnapshot(JSON.stringify(form));
        notifySuccess(status === 'published' ? '课程已发布，主人现在就能学了' : '草稿已保存');
        window.location.assign(`/admin/courses/${encodeURIComponent(result.slug)}`);
        return;
      }
      const result = await sendJson(`/api/admin/courses/${encodeURIComponent(slug)}`, 'PUT', {
        ...payload,
        ...(status ? { status } : {}),
      });
      notifySuccess(
        result.versionCreated
          ? `已保存为第 ${result.version} 版${result.status === 'published' ? '，主人马上就能看到' : ''}`
          : '已保存（内容没变，没有新增版本）',
      );
      await load();
    } catch (error) {
      const list = (error as { errors?: string[] }).errors ?? [
        error instanceof Error ? error.message : '保存失败',
      ];
      setErrors(list);
      notifyError(error, '保存失败');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <section className="familySection"><p className="familyEmptyState">正在读取课程…</p></section>;
  if (loadError) {
    return (
      <section className="familySection">
        <p className="feedbackError">{loadError}</p>
        <a className="parentTextLink" href="/admin/courses">← 回到课程管理</a>
      </section>
    );
  }

  const isPublished = meta?.status === 'published';
  const previewSource = previewTab === 'owner' ? form.ownerView : form.agentView;

  return (
    <section className="familySection adminCourseEditor" aria-labelledby="admin-course-editor-title">
      <a className="parentTextLink" href="/admin/courses">← 回到课程管理</a>
      <div className="familySectionHeading">
        <div>
          <p className="eyebrow">Teacher</p>
          <h1 id="admin-course-editor-title">{isNew ? '新建课程' : `编辑：${form.title || slug}`}</h1>
        </div>
        {meta ? (
          <span className={`adminCourseStatus status-${meta.status}`}>
            {COURSE_STATUS_LABELS[meta.status] ?? meta.status} · 第 {meta.version ?? 0} 版
          </span>
        ) : null}
      </div>

      {meta?.source === 'repo' ? (
        <p className="agentHelpTip">
          这门课来自代码仓库。在这里保存或改状态后，它就改由后台管理，以后仓库里的同名课程不会再覆盖它。
        </p>
      ) : null}
      {isPublished ? (
        <p className="agentHelpTip">
          这门课正在上架中，保存后立即生效。{meta && meta.learnerCount > 0 ? `已经有 ${meta.learnerCount} 只宝宝学过，他们的学习记录不受影响。` : ''}
        </p>
      ) : null}

      <form
        className="adminCourseForm"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset className="adminCourseFieldset">
          <legend>基本信息</legend>
          <div className="adminCourseGrid">
            <label className="feedbackField">
              <span>课程标识（网址里用）</span>
              <input
                value={form.slug}
                disabled={!isNew}
                placeholder="例如 make-ppt"
                onChange={(event) => update('slug', event.target.value.toLowerCase())}
              />
              <small>{isNew ? '小写字母、数字、连字符；保存后不能改' : '标识不能改'}</small>
            </label>
            <label className="feedbackField">
              <span>课程标题</span>
              <input value={form.title} placeholder="例如：让宝宝帮你做 PPT" onChange={(event) => update('title', event.target.value)} />
              <small>{charCount(form.title)} / {COURSE_EDITOR_LIMITS.title}</small>
            </label>
          </div>
          <label className="feedbackField">
            <span>一句话简介（课程卡片上显示）</span>
            <textarea rows={2} value={form.summary} onChange={(event) => update('summary', event.target.value)} />
            <small>{charCount(form.summary)} / {COURSE_EDITOR_LIMITS.summary}</small>
          </label>
          <div className="adminCourseGrid">
            <label className="feedbackField">
              <span>课程类型</span>
              <select value={form.kind} onChange={(event) => update('kind', event.target.value as CourseEditorKind)}>
                {COURSE_EDITOR_KINDS.map((kind) => (
                  <option key={kind} value={kind}>{COURSE_KIND_LABELS[kind]}</option>
                ))}
              </select>
              <small>{form.kind === 'capability' ? '特色能力课要装 Skill' : '基础课不装 Skill，练习上课流程'}</small>
            </label>
            <label className="feedbackField">
              <span>所在区域</span>
              <select value={form.area} onChange={(event) => update('area', event.target.value as CourseEditorArea)}>
                {COURSE_EDITOR_AREAS.map((area) => (
                  <option key={area} value={area}>{COURSE_AREA_LABELS[area]}</option>
                ))}
              </select>
            </label>
            <label className="feedbackField">
              <span>排序（小的在前）</span>
              <input inputMode="numeric" value={form.sortOrder} onChange={(event) => update('sortOrder', event.target.value)} />
            </label>
            <label className="feedbackField">
              <span>预计时长（分钟）</span>
              <input inputMode="numeric" value={form.estimatedMinutes} onChange={(event) => update('estimatedMinutes', event.target.value)} />
            </label>
          </div>
          <div className="adminCourseGrid">
            <label className="feedbackField">
              <span>标签（用逗号隔开）</span>
              <input value={form.tags} placeholder="入门，办公" onChange={(event) => update('tags', event.target.value)} />
            </label>
            <label className="feedbackField">
              <span>适合的宝宝（用逗号隔开）</span>
              <input value={form.suitableAgents} placeholder="所有宝宝" onChange={(event) => update('suitableAgents', event.target.value)} />
            </label>
          </div>
        </fieldset>

        <fieldset className="adminCourseFieldset">
          <legend>Skill 和亮灯</legend>
          <div className="feedbackField">
            <span>关联的 Skill{form.kind === 'capability' ? '（至少选一个）' : '（基础课可以不选）'}</span>
            {skillOptions.length === 0 ? (
              <p className="familyEmptyState">还没有可用的 Skill。</p>
            ) : (
              <div className="adminCourseChecks">
                {skillOptions.map((skill) => (
                  <label key={skill.slug} className={skill.status !== 'published' ? 'isMuted' : undefined}>
                    <input type="checkbox" checked={form.skills.includes(skill.slug)} onChange={() => toggle('skills', skill.slug)} />
                    {skill.name} <code>{skill.slug}</code>
                    {skill.status !== 'published' ? `（${COURSE_STATUS_LABELS[skill.status] ?? skill.status}）` : null}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div className="feedbackField">
            <span>亮灯点（宝宝每完成一步，课程页亮一盏灯）</span>
            <label className="adminCourseInline">
              <input type="checkbox" checked={form.customCheckpoints} onChange={(event) => update('customCheckpoints', event.target.checked)} />
              自己挑亮灯点（不勾就用{COURSE_KIND_LABELS[form.kind]}的默认亮灯）
            </label>
            {form.customCheckpoints ? (
              <div className="adminCourseChecks">
                {EDITABLE_COURSE_CHECKPOINTS.map((key) => (
                  <label key={key}>
                    <input type="checkbox" checked={form.checkpoints.includes(key)} onChange={() => toggle('checkpoints', key)} />
                    {courseCheckpointLabel(key)} <code>{key}</code>
                  </label>
                ))}
              </div>
            ) : null}
            <small className="adminCourseLights">
              现在会亮：{effectiveCheckpoints.map(courseCheckpointLabel).join(' → ')}
            </small>
          </div>
        </fieldset>

        <fieldset className="adminCourseFieldset">
          <legend>课程内容（Markdown）</legend>
          <div className="adminCourseContent">
            <div className="adminCourseEditors">
              <label className="feedbackField">
                <span>给主人看（课程页显示）</span>
                <textarea
                  rows={14}
                  value={form.ownerView}
                  onFocus={() => setPreviewTab('owner')}
                  onChange={(event) => update('ownerView', event.target.value)}
                />
              </label>
              <label className="feedbackField">
                <span>给宝宝看（宝宝上课时读到的内容）</span>
                <textarea
                  rows={14}
                  value={form.agentView}
                  onFocus={() => setPreviewTab('agent')}
                  onChange={(event) => update('agentView', event.target.value)}
                />
                <small>练习做完要让宝宝回报 <code>practice_done</code>，课程才能全亮。</small>
              </label>
            </div>
            <div className="adminCoursePreview">
              <div className="feedbackFilter" role="tablist" aria-label="预览">
                <button type="button" className={previewTab === 'owner' ? 'isActive' : undefined} onClick={() => setPreviewTab('owner')}>
                  预览：给主人看
                </button>
                <button type="button" className={previewTab === 'agent' ? 'isActive' : undefined} onClick={() => setPreviewTab('agent')}>
                  预览：给宝宝看
                </button>
              </div>
              <div className="adminCoursePreviewBody">
                {previewSource.trim() ? <MarkdownView source={previewSource} /> : <p className="familyEmptyState">还没有内容</p>}
              </div>
            </div>
          </div>
          <label className="feedbackField">
            <span>修改说明（可选，记在版本里）</span>
            <input
              value={form.changeNote}
              placeholder={meta?.lastChangeNote ? `上一版：${meta.lastChangeNote}` : '例如：补充了验收步骤'}
              onChange={(event) => update('changeNote', event.target.value)}
            />
          </label>
        </fieldset>

        {errors.length > 0 ? (
          <ul className="adminCourseErrors" role="alert">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        ) : null}

        <div className="adminCourseSaveBar">
          <span className="adminCourseDirty">{dirty ? '有未保存的修改' : '已保存'}</span>
          {isNew ? (
            <>
              <button type="button" className="parentSecondaryAction" disabled={saving} onClick={() => void save('draft')}>
                保存草稿
              </button>
              <button type="button" className="parentPrimaryAction" disabled={saving} onClick={() => void save('published')}>
                保存并发布
              </button>
            </>
          ) : isPublished ? (
            <button type="submit" className="parentPrimaryAction" disabled={saving || !dirty}>
              保存（立即生效）
            </button>
          ) : (
            <>
              <button type="submit" className="parentSecondaryAction" disabled={saving}>
                保存
              </button>
              <button type="button" className="parentPrimaryAction" disabled={saving} onClick={() => void save('published')}>
                {meta?.status === 'archived' ? '保存并重新上架' : '保存并发布'}
              </button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}
