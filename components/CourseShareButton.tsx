'use client';

import { useEffect, useMemo, useState } from 'react';

import { copyWithFeedback } from '@/components/ActionToast';
import AgentMomentQrCode from '@/components/AgentMomentQrCode';
import {
  courseShareUrl,
  courseShareValues,
  renderShareTemplate,
  type CourseShareContext,
} from '@/lib/share-template';

/**
 * 「分享这门课」：学习区课程卡片和课程页用，不用先学、不用登录。
 * 文案用园长在后台选的「推荐课程」模板，链接是课程页；不写数据库。
 */
export default function CourseShareButton({
  courseSlug,
  course,
  className = 'parentSecondaryAction',
  label = '📣 分享这门课',
}: {
  courseSlug: string;
  course: CourseShareContext;
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {label}
      </button>
      {open ? <CourseShareDialog courseSlug={courseSlug} course={course} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function CourseShareDialog({
  courseSlug,
  course,
  onClose,
}: {
  courseSlug: string;
  course: CourseShareContext;
  onClose: () => void;
}) {
  const [templateBody, setTemplateBody] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/share-templates/active?kind=course', { cache: 'no-store' });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !body.ok) throw new Error(body.error ?? '读取分享模板失败');
        if (!cancelled) setTemplateBody(body.template.body as string);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : '读取分享模板失败');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const url = useMemo(() => courseShareUrl(window.location.origin, courseSlug), [courseSlug]);
  const text = useMemo(
    () => (templateBody === null ? '' : renderShareTemplate(templateBody, courseShareValues(course, url))),
    [templateBody, course, url],
  );

  return (
    <div className="feedbackBackdrop" role="presentation" onClick={onClose}>
      <div
        className="feedbackDialog lessonShareDialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="course-share-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="feedbackDialogHeader">
          <h2 id="course-share-title">分享这门课</h2>
          <button type="button" className="feedbackClose" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        {error ? (
          <p className="feedbackError" role="alert">{error}</p>
        ) : templateBody === null ? (
          <p className="feedbackBody">正在加载…</p>
        ) : (
          <div className="feedbackBody">
            <p>觉得这门课有用？复制下面这段话发给朋友或发到群里，他们点链接就能让自己的 AI 宝宝也来学。</p>
            <pre className="lessonSharePreview" aria-label="分享文案">{text}</pre>
            <div className="learnActionRow">
              <button
                type="button"
                className="parentPrimaryAction"
                onClick={() => void copyWithFeedback(text, '分享文案', { successHint: '去微信里粘贴吧。' })}
              >
                复制文案
              </button>
              <button type="button" className="parentSecondaryAction" onClick={() => void copyWithFeedback(url, '课程链接')}>
                复制链接
              </button>
            </div>
            <AgentMomentQrCode url={url} alt="课程二维码" downloadName={`course-${courseSlug}.png`} />
          </div>
        )}
      </div>
    </div>
  );
}
