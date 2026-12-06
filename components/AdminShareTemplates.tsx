'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { copyWithFeedback, notifyError, notifySuccess } from '@/components/ActionToast';
import {
  SHARE_PLACEHOLDERS_BY_KIND,
  SHARE_RENDER_RISK_LABELS,
  SHARE_TEMPLATE_BODY_MAX,
  SHARE_TEMPLATE_KINDS,
  SHARE_TEMPLATE_KIND_LABELS,
  renderShareTemplate,
  shareSampleValues,
  shareTemplateBodyError,
  type ShareRenderRisk,
  type ShareTemplateKind,
} from '@/lib/share-template';

interface TemplateRow {
  slug: string;
  kind: ShareTemplateKind;
  name: string;
  description: string;
  body: string;
  renderRisk: ShareRenderRisk;
  enabled: boolean;
  version: number;
  source: 'repo' | 'editor';
}

interface Overview {
  templates: TemplateRow[];
  activeSlugs: Record<ShareTemplateKind, string | null>;
}

interface Draft {
  slug: string;
  name: string;
  description: string;
  body: string;
}

const KIND_LEADS: Record<ShareTemplateKind, string> = {
  lesson: '宝宝学会一门课、主人点了「合格」以后，主人可以「推荐这门课」，文案里带上宝宝交的作业，链接打开是这次作业的公开页（页面上有「我也想让宝宝学这门课」）。',
  course: '学习区的课程卡片和课程页上有「分享这门课」，不用先学，谁都能用；链接打开是课程页。',
};

/** 编辑 / 新建模板的表单：左边填，右边用示例数据实时预览。 */
function TemplateEditor({
  kind,
  initial,
  isNew,
  busy,
  onSave,
  onCancel,
}: {
  kind: ShareTemplateKind;
  initial: Draft;
  isNew: boolean;
  busy: boolean;
  onSave: (draft: Draft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(initial);
  const bodyError = shareTemplateBodyError(draft.body, kind);
  const preview = useMemo(() => renderShareTemplate(draft.body, shareSampleValues(kind)), [draft.body, kind]);
  const set = (key: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((current) => ({ ...current, [key]: event.target.value }));

  return (
    <form
      className="adminShareTemplateEditor"
      onSubmit={(event) => {
        event.preventDefault();
        if (!bodyError && draft.name.trim()) onSave(draft);
      }}
    >
      <div className="adminShareTemplateEditorFields">
        {isNew ? (
          <label className="feedbackField">
            <span>代号（小写字母、数字、连字符，建好后不能改）</span>
            <input value={draft.slug} onChange={set('slug')} placeholder="例如 my-template" required />
          </label>
        ) : null}
        <label className="feedbackField">
          <span>名字</span>
          <input value={draft.name} onChange={set('name')} maxLength={40} required />
        </label>
        <label className="feedbackField">
          <span>说明（给园长看，可以不填）</span>
          <input value={draft.description} onChange={set('description')} maxLength={200} />
        </label>
        <label className="feedbackField">
          <span>
            正文 <small>{Array.from(draft.body).length}/{SHARE_TEMPLATE_BODY_MAX}</small>
          </span>
          <textarea className="adminShareTemplateBody" value={draft.body} onChange={set('body')} rows={14} spellCheck={false} />
        </label>
        <details className="adminShareTemplatePlaceholders">
          <summary>能用的占位符</summary>
          <p>
            <code>{'{{x}}'}</code> 直接换成内容；<code>{'{{?x}}'}</code> 没有内容时<strong>整行删掉</strong>（适合选填项）。
          </p>
          <ul>
            {SHARE_PLACEHOLDERS_BY_KIND[kind].map((item) => (
              <li key={item.name}>
                <code>{`{{${item.name}}}`}</code> {item.label}
              </li>
            ))}
          </ul>
        </details>
        {bodyError ? <p className="feedbackError" role="alert">{bodyError}</p> : null}
        <div className="learnActionRow">
          <button type="submit" className="parentPrimaryAction" disabled={busy || Boolean(bodyError) || !draft.name.trim()}>
            {busy ? '正在保存…' : isNew ? '建好' : '保存'}
          </button>
          <button type="button" className="parentSecondaryAction" onClick={onCancel} disabled={busy}>
            取消
          </button>
        </div>
      </div>
      <div className="adminShareTemplateEditorPreview">
        <span>预览（示例数据）</span>
        <pre className="lessonSharePreview adminShareTemplatePreview">{preview}</pre>
      </div>
    </form>
  );
}

/** 后台「分享模板」：两类模板各选一套当前使用；可以预览、编辑、新建、启用 / 停用、删除。 */
export default function AdminShareTemplates() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // 正在编辑的模板代号；`new:<kind>` 表示正在新建
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/share-templates', { cache: 'no-store' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error ?? '读取失败');
      setOverview({ templates: body.templates, activeSlugs: body.activeSlugs });
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '读取失败');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const mutate = async (
    key: string,
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    payload: unknown,
    done: string,
  ): Promise<boolean> => {
    setBusy(key);
    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error ?? '操作失败');
      notifySuccess(done);
      await load();
      return true;
    } catch (caught) {
      notifyError(caught, '操作失败');
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="familySection adminShareTemplates" aria-labelledby="admin-share-templates-title">
      <h1 id="admin-share-templates-title">分享模板</h1>
      <p className="adminShareTemplatesLead">
        分享文案分两类，每类选一套「当前使用」。<strong>改模板、换模板只影响之后生成的分享，已经生成的不变。</strong>
        改过的模板以这里为准，以后部署不会被仓库里的版本覆盖。删掉的模板不会再出现，旧分享不受影响。
      </p>
      {error ? <p className="feedbackError" role="alert">{error}</p> : null}
      {!overview ? <p>正在读取……</p> : null}
      {overview
        ? SHARE_TEMPLATE_KINDS.map((kind) => {
            const templates = overview.templates.filter((template) => template.kind === kind);
            const activeSlug = overview.activeSlugs[kind];
            const activeBody = templates.find((template) => template.slug === activeSlug)?.body ?? '';
            const creating = editing === `new:${kind}`;
            return (
              <div key={kind} className="adminShareTemplateKind">
                <div className="familySectionHeading">
                  <h2>{SHARE_TEMPLATE_KIND_LABELS[kind]}</h2>
                  <button
                    type="button"
                    className="parentSecondaryAction"
                    disabled={busy !== null || creating}
                    onClick={() => setEditing(`new:${kind}`)}
                  >
                    ＋ 新建模板
                  </button>
                </div>
                <p className="adminShareTemplatesLead">{KIND_LEADS[kind]}</p>
                {creating ? (
                  <TemplateEditor
                    kind={kind}
                    isNew
                    busy={busy === `create:${kind}`}
                    initial={{ slug: '', name: '', description: '', body: activeBody || '「{{courseTitle}}」\n{{url}}' }}
                    onCancel={() => setEditing(null)}
                    onSave={(draft) =>
                      void mutate(`create:${kind}`, '/api/admin/share-templates', 'POST', { ...draft, kind }, `已新建：${draft.name}`).then(
                        (ok) => ok && setEditing(null),
                      )
                    }
                  />
                ) : null}
                {templates.length === 0 ? <p>这一类还没有模板。</p> : null}
                <ul className="adminShareTemplateList">
                  {templates.map((template) => {
                    const active = template.slug === activeSlug;
                    const preview = renderShareTemplate(template.body, shareSampleValues(kind));
                    if (editing === template.slug) {
                      return (
                        <li key={template.slug} className={active ? 'isActive' : undefined}>
                          <TemplateEditor
                            kind={kind}
                            isNew={false}
                            busy={busy === `edit:${template.slug}`}
                            initial={{ slug: template.slug, name: template.name, description: template.description, body: template.body }}
                            onCancel={() => setEditing(null)}
                            onSave={(draft) =>
                              void mutate(
                                `edit:${template.slug}`,
                                `/api/admin/share-templates/${template.slug}`,
                                'PATCH',
                                { name: draft.name, description: draft.description, body: draft.body },
                                `已保存：${draft.name}`,
                              ).then((ok) => ok && setEditing(null))
                            }
                          />
                        </li>
                      );
                    }
                    return (
                      <li key={template.slug} className={active ? 'isActive' : undefined}>
                        <div className="adminShareTemplateInfo">
                          <h3>
                            {template.name}
                            {active ? <span className="adminShareTemplateBadge isActive">当前使用</span> : null}
                          </h3>
                          <p className="adminShareTemplateMeta">
                            <code>{template.slug}</code> · 第 {template.version} 版 ·{' '}
                            {template.source === 'editor' ? '后台改过' : '仓库自带'}
                            {template.renderRisk === 'medium' ? (
                              <>
                                {' · '}
                                <span className="adminShareTemplateBadge risk-medium">{SHARE_RENDER_RISK_LABELS.medium}</span>
                              </>
                            ) : null}
                            {' · '}
                            {template.enabled ? '可选' : '已停用'}
                          </p>
                          {template.description ? <p>{template.description}</p> : null}
                          <div className="learnActionRow">
                            <button
                              type="button"
                              className="parentPrimaryAction"
                              disabled={active || !template.enabled || busy !== null}
                              onClick={() =>
                                void mutate(
                                  `active:${template.slug}`,
                                  '/api/admin/share-templates/active',
                                  'POST',
                                  { slug: template.slug },
                                  `已设为当前使用：${template.name}`,
                                )
                              }
                            >
                              {active ? '正在使用' : '设为当前使用'}
                            </button>
                            <button
                              type="button"
                              className="parentSecondaryAction"
                              disabled={busy !== null || editing !== null}
                              onClick={() => setEditing(template.slug)}
                            >
                              编辑
                            </button>
                            <button
                              type="button"
                              className="parentSecondaryAction"
                              disabled={(active && template.enabled) || busy !== null}
                              title={active ? '正在使用的模板不能停用' : undefined}
                              onClick={() =>
                                void mutate(
                                  `enabled:${template.slug}`,
                                  `/api/admin/share-templates/${template.slug}`,
                                  'PATCH',
                                  { enabled: !template.enabled },
                                  template.enabled ? `已停用：${template.name}` : `已启用：${template.name}`,
                                )
                              }
                            >
                              {template.enabled ? '停用' : '启用'}
                            </button>
                            <button
                              type="button"
                              className="parentSecondaryAction"
                              onClick={() => void copyWithFeedback(preview, '示例文案', { successHint: '发到自己微信里看看效果。' })}
                            >
                              复制示例
                            </button>
                            <button
                              type="button"
                              className="learnInlineButton adminShareTemplateDelete"
                              disabled={active || busy !== null}
                              title={active ? '正在使用的模板不能删除' : undefined}
                              onClick={() => {
                                if (!window.confirm(`删除模板「${template.name}」？删除后不能恢复，已经生成的分享不受影响。`)) return;
                                void mutate(
                                  `delete:${template.slug}`,
                                  `/api/admin/share-templates/${template.slug}`,
                                  'DELETE',
                                  undefined,
                                  `已删除：${template.name}`,
                                );
                              }}
                            >
                              删除
                            </button>
                          </div>
                        </div>
                        <pre className="lessonSharePreview adminShareTemplatePreview" aria-label={`${template.name} 预览`}>
                          {preview}
                        </pre>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })
        : null}
    </section>
  );
}
