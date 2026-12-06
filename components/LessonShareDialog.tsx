'use client';

import { useEffect, useMemo, useState } from 'react';

import { copyWithFeedback } from '@/components/ActionToast';
import AgentMomentQrCode from '@/components/AgentMomentQrCode';
import {
  SHARE_FIELD_LIMITS,
  SHARE_WECHAT_LINK_HINT,
  SHARE_WORK_URL_HINT,
  lessonShareValues,
  oneLine,
  renderShareTemplate,
  type LessonShareContext,
} from '@/lib/share-template';

interface ShareDetails extends LessonShareContext {
  lessonProgressId: string;
  courseSlug: string;
  defaultSummary: string;
}

interface ShareResult {
  momentId: string;
  shareSlug: string;
  url: string;
  text: string;
}

const PREVIEW_URL_PLACEHOLDER = '（生成后这里是分享链接）';

function countChars(value: string): number {
  return Array.from(value).length;
}

/** 「分享这次作业」弹层：填做了啥、效果、作品链接、主人说 → 生成一段能直接发微信的文案。 */
export default function LessonShareDialog({
  lessonProgressId,
  onClose,
}: {
  lessonProgressId: string;
  onClose: () => void;
}) {
  const [details, setDetails] = useState<ShareDetails | null>(null);
  const [templateBody, setTemplateBody] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [workSummary, setWorkSummary] = useState('');
  const [workResult, setWorkResult] = useState('');
  const [workUrl, setWorkUrl] = useState('');
  const [ownerQuote, setOwnerQuote] = useState('');
  const [showOwnerName, setShowOwnerName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ShareResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [detailsResponse, templateResponse] = await Promise.all([
          fetch(`/api/lessons/${encodeURIComponent(lessonProgressId)}/share`, { cache: 'no-store' }),
          fetch('/api/share-templates/active', { cache: 'no-store' }),
        ]);
        const detailsBody = await detailsResponse.json().catch(() => ({}));
        const templateBody = await templateResponse.json().catch(() => ({}));
        if (!detailsResponse.ok || !detailsBody.ok) throw new Error(detailsBody.error ?? '读取课程信息失败');
        if (!templateResponse.ok || !templateBody.ok) throw new Error(templateBody.error ?? '读取分享模板失败');
        if (cancelled) return;
        setDetails(detailsBody.details as ShareDetails);
        setWorkSummary((detailsBody.details as ShareDetails).defaultSummary);
        setTemplateBody(templateBody.template.body as string);
      } catch (caught) {
        if (!cancelled) setLoadError(caught instanceof Error ? caught.message : '读取失败');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lessonProgressId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const preview = useMemo(() => {
    if (!details || !templateBody) return '';
    return renderShareTemplate(
      templateBody,
      lessonShareValues(
        details,
        {
          workSummary: oneLine(workSummary),
          workResult: oneLine(workResult) || null,
          workUrl: oneLine(workUrl) || null,
          ownerQuote: oneLine(ownerQuote) || null,
          showOwnerName,
        },
        PREVIEW_URL_PLACEHOLDER,
      ),
    );
  }, [details, templateBody, workSummary, workResult, workUrl, ownerQuote, showOwnerName]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/lessons/${encodeURIComponent(lessonProgressId)}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workSummary, workResult, workUrl, ownerQuote, showOwnerName }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error ?? '生成分享失败');
      setResult({ momentId: body.momentId, shareSlug: body.shareSlug, url: body.url, text: body.text });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '生成分享失败');
    } finally {
      setBusy(false);
    }
  };

  const summaryMissing = !oneLine(workSummary);

  return (
    <div className="feedbackBackdrop" role="presentation" onClick={onClose}>
      <div
        className="feedbackDialog lessonShareDialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-share-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="feedbackDialogHeader">
          <h2 id="lesson-share-title">{result ? '推荐语做好啦' : '推荐这门课'}</h2>
          <button type="button" className="feedbackClose" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        {loadError ? (
          <p className="feedbackError" role="alert">{loadError}</p>
        ) : !details || templateBody === null ? (
          <p className="feedbackBody">正在加载…</p>
        ) : result ? (
          <div className="feedbackBody">
            <p>复制下面这段话，发到微信聊天或朋友圈。朋友点开链接能看到这次作业，也能直接去学这门课。</p>
            <pre className="lessonSharePreview" aria-label="分享文案">{result.text}</pre>
            <div className="learnActionRow">
              <button
                type="button"
                className="parentPrimaryAction"
                onClick={() => void copyWithFeedback(result.text, '分享文案', { successHint: '去微信里粘贴吧。' })}
              >
                复制文案
              </button>
              <button
                type="button"
                className="parentSecondaryAction"
                onClick={() => void copyWithFeedback(result.url, '分享链接')}
              >
                复制链接
              </button>
              <a className="parentSecondaryAction" href={result.url} target="_blank" rel="noopener noreferrer">
                打开分享页
              </a>
            </div>
            <AgentMomentQrCode url={result.url} alt="作业分享二维码" downloadName="lesson-share.png" />
            <p className="lessonShareHint">
              想撤回的话，到家长页「成长瞬间」里点「下架」，链接就打不开了。同一节课可以再分享一次，旧的不受影响。
            </p>
          </div>
        ) : (
          <form
            className="feedbackBody"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy && !summaryMissing) void submit();
            }}
          >
            <p className="lessonShareLead">
              {details.babyName} 学会了「{details.courseTitle}」{details.rating ? ` · ${'★'.repeat(details.rating)}` : ''}
            </p>
            <p className="lessonShareHint">写一句它帮你做了啥，朋友看到真实的效果，更愿意让自己的宝宝也来学。</p>
            <label className="feedbackField">
              <span>做了啥（必填）</span>
              <input
                className="lessonShareInput"
                value={workSummary}
                maxLength={SHARE_FIELD_LIMITS.workSummary}
                onChange={(event) => setWorkSummary(event.target.value)}
                required
              />
              <small>{countChars(workSummary)}/{SHARE_FIELD_LIMITS.workSummary}</small>
            </label>
            <label className="feedbackField">
              <span>效果（选填）</span>
              <input
                className="lessonShareInput"
                value={workResult}
                maxLength={SHARE_FIELD_LIMITS.workResult}
                placeholder="比如：AI 味 82 分 → 23 分"
                onChange={(event) => setWorkResult(event.target.value)}
              />
              <small>{countChars(workResult)}/{SHARE_FIELD_LIMITS.workResult}</small>
            </label>
            <label className="feedbackField">
              <span>作品链接（选填）</span>
              <input
                className="lessonShareInput"
                type="url"
                inputMode="url"
                value={workUrl}
                maxLength={SHARE_FIELD_LIMITS.workUrl}
                placeholder="https://"
                onChange={(event) => setWorkUrl(event.target.value)}
              />
              <span className="lessonShareHint">
                {SHARE_WORK_URL_HINT}。{SHARE_WECHAT_LINK_HINT}。
              </span>
            </label>
            <label className="feedbackField">
              <span>主人说（选填）</span>
              <input
                className="lessonShareInput"
                value={ownerQuote}
                maxLength={SHARE_FIELD_LIMITS.ownerQuote}
                placeholder="比如：终于能直接发给老板了"
                onChange={(event) => setOwnerQuote(event.target.value)}
              />
              <small>{countChars(ownerQuote)}/{SHARE_FIELD_LIMITS.ownerQuote}</small>
            </label>
            <label className="lessonShareToggle">
              <input
                type="checkbox"
                checked={showOwnerName}
                onChange={(event) => setShowOwnerName(event.target.checked)}
                disabled={!details.ownerName}
              />
              <span>
                显示我的昵称
                <small>
                  {showOwnerName && details.ownerName
                    ? `会写成「${details.babyName}（${details.ownerName}家的 AI 宝宝）」`
                    : `关着时写成「${details.babyName}（AI 幼儿园的宝宝）」`}
                </small>
              </span>
            </label>
            <div className="lessonSharePreviewBox">
              <span>预览（用园长选的模板）</span>
              <pre className="lessonSharePreview">{preview}</pre>
            </div>
            {error ? <p className="feedbackError" role="alert">{error}</p> : null}
            <div className="learnActionRow">
              <button type="submit" className="parentPrimaryAction" disabled={busy || summaryMissing}>
                {busy ? '正在生成…' : '生成分享'}
              </button>
              <button type="button" className="parentSecondaryAction" onClick={onClose} disabled={busy}>
                取消
              </button>
            </div>
            <p className="lessonShareHint">生成后任何拿到链接的人都能看到这次作业；不会公开宝宝的对话内容和文件。</p>
          </form>
        )}
      </div>
    </div>
  );
}
