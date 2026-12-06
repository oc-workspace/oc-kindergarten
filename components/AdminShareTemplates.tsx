'use client';

import { useCallback, useEffect, useState } from 'react';

import { copyWithFeedback, notifyError, notifySuccess } from '@/components/ActionToast';
import {
  SHARE_RENDER_RISK_LABELS,
  SHARE_SAMPLE_VALUES,
  renderShareTemplate,
  type ShareRenderRisk,
} from '@/lib/share-template';

interface TemplateRow {
  slug: string;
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
  configuredSlug: string | null;
  activeSlug: string | null;
}

/** 后台「分享模板」：看预览、设为当前使用、启用 / 停用。 */
export default function AdminShareTemplates() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/share-templates', { cache: 'no-store' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error ?? '读取失败');
      setOverview({ templates: body.templates, configuredSlug: body.configuredSlug, activeSlug: body.activeSlug });
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '读取失败');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const mutate = async (key: string, url: string, method: 'POST' | 'PATCH', payload: unknown, done: string) => {
    setBusy(key);
    try {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error ?? '操作失败');
      notifySuccess(done);
      await load();
    } catch (caught) {
      notifyError(caught, '操作失败');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="familySection adminShareTemplates" aria-labelledby="admin-share-templates-title">
      <h1 id="admin-share-templates-title">分享模板</h1>
      <p className="adminShareTemplatesLead">
        主人把课程标为合格后，可以一键生成「我用 AI 做了啥」分享文案，全部用这里选中的模板。
        <strong>换模板只影响之后生成的分享，已经生成的不变。</strong>
        标「需真机看对齐」的模板用三行字符拼兔子，换上之前请复制到微信「文件传输助手」，在 iPhone 和安卓上各看一次。
      </p>
      {error ? <p className="feedbackError" role="alert">{error}</p> : null}
      {!overview ? <p>正在读取……</p> : null}
      {overview && overview.templates.length === 0 ? <p>还没有模板。部署时的导入脚本会从 content/share-templates 导入。</p> : null}
      <ul className="adminShareTemplateList">
        {overview?.templates.map((template) => {
          const active = template.slug === overview.activeSlug;
          const preview = renderShareTemplate(template.body, SHARE_SAMPLE_VALUES);
          return (
            <li key={template.slug} className={active ? 'isActive' : undefined}>
              <div className="adminShareTemplateInfo">
                <h2>
                  {template.name}
                  {active ? <span className="adminShareTemplateBadge isActive">当前使用</span> : null}
                </h2>
                <p className="adminShareTemplateMeta">
                  <code>{template.slug}</code> · 第 {template.version} 版 ·{' '}
                  <span className={`adminShareTemplateBadge risk-${template.renderRisk}`}>
                    {SHARE_RENDER_RISK_LABELS[template.renderRisk]}
                  </span>{' '}
                  · {template.enabled ? '可选' : '已停用'}
                </p>
                <p>{template.description}</p>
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
                </div>
              </div>
              <pre className="lessonSharePreview adminShareTemplatePreview" aria-label={`${template.name} 预览`}>
                {preview}
              </pre>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
