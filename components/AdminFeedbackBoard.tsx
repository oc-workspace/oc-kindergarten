'use client';

import { useCallback, useEffect, useState, useMemo } from 'react';

import FeedbackScreenshots from '@/components/FeedbackScreenshots';
import {
  FEEDBACK_CATEGORY_LABEL_MAX,
  FEEDBACK_REPLY_MAX,
  FEEDBACK_STATUS_LABELS,
  FEEDBACK_STATUSES,
} from '@/lib/parent-feedback-contract';
import type {
  FeedbackContext,
  FeedbackScreenshot,
  FeedbackStatus,
} from '@/lib/parent-feedback-contract';
import { notifyError, notifySuccess } from '@/components/ActionToast';
import { formatStudentNo, matchesAdminSearch } from '@/lib/name-rules';

interface AdminFeedbackItem {
  id: string;
  parentDisplayName: string | null;
  parentEmail: string | null;
  categoryLabel: string;
  agentId: string | null;
  agentName: string | null;
  agentStudentNo: number | null;
  message: string;
  context: FeedbackContext;
  screenshots: FeedbackScreenshot[];
  status: FeedbackStatus;
  teacherReply: string | null;
  internalNote: string | null;
  createdAt: string;
}

interface CategoryItem {
  id: string;
  label: string;
  sortOrder: number;
  enabled: boolean;
  usageCount?: number;
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

async function sendJson(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error(result.error ?? '操作失败');
  return result;
}

export default function AdminFeedbackBoard() {
  const [filter, setFilter] = useState<FeedbackStatus | 'all'>('open');
  const [items, setItems] = useState<AdminFeedbackItem[] | null>(null);
  const [openCount, setOpenCount] = useState(0);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [uploadEnabled, setUploadEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const shownItems = useMemo(
    () =>
      items?.filter((item) =>
        matchesAdminSearch(search, item.agentStudentNo, [
          item.agentName,
          item.agentId,
          item.parentDisplayName,
          item.parentEmail,
          item.message,
        ]),
      ) ?? null,
    [items, search],
  );

  const load = useCallback(async () => {
    try {
      const query = filter === 'all' ? '' : `?status=${filter}`;
      const response = await fetch(`/api/admin/feedback${query}`, { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.error ?? '加载失败');
      setItems(body.items);
      setOpenCount(body.openCount);
      setCategories(body.categories);
      setUploadEnabled(Boolean(body.uploadEnabled));
      setError(null);
    } catch (caught) {
      setError(notifyError(caught, '加载失败'));
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <section className="familySection" aria-labelledby="admin-feedback-title">
        <div className="familySectionHeading">
          <div>
            <p className="eyebrow">Teacher</p>
            <h1 id="admin-feedback-title">家长反馈</h1>
          </div>
          <span className="feedbackOpenBadge">{openCount} 条待处理</span>
        </div>
        {!uploadEnabled ? (
          <p className="agentHelpTip">截图上传未开启（未配置 Cloudflare R2），家长目前只能粘贴截图链接。</p>
        ) : null}
        <div className="feedbackFilter" role="tablist" aria-label="按状态筛选">
          {(['open', 'in_progress', 'resolved', 'all'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              className={filter === value ? 'isActive' : ''}
              onClick={() => setFilter(value)}
            >
              {value === 'all' ? '全部' : FEEDBACK_STATUS_LABELS[value]}
            </button>
          ))}
        </div>
        <label className="adminListSearch">
          <span>搜索</span>
          <input
            value={search}
            placeholder="按宝宝名、学号（#12）、宝宝 ID、家长或反馈内容搜索"
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        {error ? <p className="feedbackError">{error}</p> : null}
        {items === null && !error ? <p>正在加载…</p> : null}
        {items && items.length === 0 ? <p className="familyEmptyState">这里没有反馈。</p> : null}
        {items && items.length > 0 && shownItems?.length === 0 ? (
          <p className="familyEmptyState">没有符合「{search.trim()}」的反馈。</p>
        ) : null}
        {shownItems && shownItems.length > 0 ? (
          <ul className="adminFeedbackList">
            {shownItems.map((item) => (
              <AdminFeedbackCard key={item.id} item={item} onSaved={() => void load()} />
            ))}
          </ul>
        ) : null}
      </section>
      <CategoryManager categories={categories} onChanged={() => void load()} />
    </>
  );
}

function AdminFeedbackCard({ item, onSaved }: { item: AdminFeedbackItem; onSaved: () => void }) {
  const [status, setStatus] = useState<FeedbackStatus>(item.status);
  const [reply, setReply] = useState(item.teacherReply ?? '');
  const [note, setNote] = useState(item.internalNote ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const dirty =
    status !== item.status ||
    reply.trim() !== (item.teacherReply ?? '') ||
    note.trim() !== (item.internalNote ?? '');

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await sendJson(`/api/admin/feedback/${item.id}`, 'PATCH', {
        status,
        teacherReply: reply,
        internalNote: note,
      });
      setMessage('已保存');
      notifySuccess('反馈处理结果已保存。');
      onSaved();
    } catch (caught) {
      setMessage(notifyError(caught, '保存失败'));
    } finally {
      setBusy(false);
    }
  };

  const contextLines = [
    item.context.path ? `页面：${item.context.path}` : null,
    item.context.viewMode ? `教室：${item.context.viewMode.toUpperCase()}` : null,
    item.context.enrollmentStatus ? `入园状态：${item.context.enrollmentStatus}` : null,
    item.context.readiness ? `进度灯：${item.context.readiness}` : null,
    item.context.action ? `操作：${item.context.action}` : null,
    item.context.errorDetail ? `错误信息：${item.context.errorDetail}` : null,
    item.context.courseSlug ? `课程：${item.context.courseSlug}` : null,
    item.context.skillSlug ? `Skill：${item.context.skillSlug}` : null,
    item.agentId ? `宝宝 ID：${item.agentId}` : null,
    item.context.userAgent ? `浏览器：${item.context.userAgent}` : null,
  ].filter(Boolean);

  return (
    <li className="adminFeedbackCard">
      <div className="myFeedbackMeta">
        <span className={`feedbackStatus status-${item.status}`}>{FEEDBACK_STATUS_LABELS[item.status]}</span>
        <strong>{item.categoryLabel}</strong>
        {item.agentName ? (
          <span>
            · {item.agentName}
            {item.agentStudentNo ? <span className="adminStudentNo"> {formatStudentNo(item.agentStudentNo)}</span> : null}
          </span>
        ) : null}
        <span>· {item.parentDisplayName ?? '未知家长'}{item.parentEmail ? `（${item.parentEmail}）` : ''}</span>
        <time dateTime={item.createdAt}>{formatTime(item.createdAt)}</time>
      </div>
      <p className="myFeedbackMessage">{item.message}</p>
      <FeedbackScreenshots shots={item.screenshots} />
      {contextLines.length > 0 ? (
        <details className="feedbackContextNote">
          <summary>排查信息</summary>
          <ul>
            {contextLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
      ) : null}
      <div className="adminFeedbackEditor">
        <label className="feedbackField">
          <span>状态</span>
          <select value={status} onChange={(event) => setStatus(event.target.value as FeedbackStatus)}>
            {FEEDBACK_STATUSES.map((value) => (
              <option key={value} value={value}>
                {FEEDBACK_STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="feedbackField">
          <span>回复家长（家长能看到）</span>
          <textarea value={reply} rows={3} maxLength={FEEDBACK_REPLY_MAX} onChange={(event) => setReply(event.target.value)} />
        </label>
        <label className="feedbackField">
          <span>内部备注（只有老师能看到）</span>
          <textarea value={note} rows={2} maxLength={FEEDBACK_REPLY_MAX} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="feedbackActions">
          {message ? <span className="agentHelpTip">{message}</span> : null}
          <button type="button" className="parentPrimaryAction" disabled={busy || !dirty} onClick={() => void save()}>
            {busy ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </li>
  );
}

function CategoryManager({ categories, onChanged }: { categories: CategoryItem[]; onChanged: () => void }) {
  const [newLabel, setNewLabel] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (caught) {
      setError(notifyError(caught, '操作失败'));
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, delta: number) => {
    const target = categories[index + delta];
    const current = categories[index];
    if (!target || !current) return;
    void run(async () => {
      // 交换排序值；排序值相同时按位置重新编号，保证交换生效。
      const currentOrder = target.sortOrder === current.sortOrder ? (index + delta) * 10 : target.sortOrder;
      const targetOrder = target.sortOrder === current.sortOrder ? index * 10 : current.sortOrder;
      await sendJson(`/api/admin/feedback-categories/${current.id}`, 'PATCH', { sortOrder: currentOrder });
      await sendJson(`/api/admin/feedback-categories/${target.id}`, 'PATCH', { sortOrder: targetOrder });
    });
  };

  return (
    <section className="familySection" aria-labelledby="feedback-categories-title">
      <h2 id="feedback-categories-title">问题类型</h2>
      <p className="agentHelpTip">家长提交反馈时从这里选择。停用后家长看不到，但历史反馈保留原来的类型名；已有反馈在用的类型不能删除，只能停用。</p>
      <ul className="feedbackCategoryAdminList">
        {categories.map((category, index) => {
          const draft = drafts[category.id] ?? category.label;
          return (
            <li key={category.id} className={category.enabled ? '' : 'isDisabled'}>
              <input
                value={draft}
                maxLength={FEEDBACK_CATEGORY_LABEL_MAX}
                aria-label="类型名称"
                onChange={(event) => setDrafts((current) => ({ ...current, [category.id]: event.target.value }))}
              />
              <span className="agentHelpTip">{category.usageCount ?? 0} 条</span>
              <button type="button" className="parentTextLink" disabled={busy || index === 0} onClick={() => move(index, -1)} aria-label="上移">↑</button>
              <button type="button" className="parentTextLink" disabled={busy || index === categories.length - 1} onClick={() => move(index, 1)} aria-label="下移">↓</button>
              <button
                type="button"
                className="parentTextLink"
                disabled={busy || draft.trim() === category.label || !draft.trim()}
                onClick={() => void run(() => sendJson(`/api/admin/feedback-categories/${category.id}`, 'PATCH', { label: draft }))}
              >
                改名
              </button>
              <button
                type="button"
                className="parentTextLink"
                disabled={busy}
                onClick={() => void run(() => sendJson(`/api/admin/feedback-categories/${category.id}`, 'PATCH', { enabled: !category.enabled }))}
              >
                {category.enabled ? '停用' : '启用'}
              </button>
              <button
                type="button"
                className="parentTextLink"
                disabled={busy || (category.usageCount ?? 0) > 0}
                title={(category.usageCount ?? 0) > 0 ? '已有反馈在用，只能停用' : undefined}
                onClick={() => {
                  if (window.confirm(`删除问题类型「${category.label}」？`)) {
                    void run(() => sendJson(`/api/admin/feedback-categories/${category.id}`, 'DELETE'));
                  }
                }}
              >
                删除
              </button>
            </li>
          );
        })}
      </ul>
      <div className="feedbackLinkRow">
        <input
          value={newLabel}
          maxLength={FEEDBACK_CATEGORY_LABEL_MAX}
          placeholder="新的问题类型，例如：宝宝动作不对"
          onChange={(event) => setNewLabel(event.target.value)}
        />
        <button
          type="button"
          className="parentSecondaryAction"
          disabled={busy || !newLabel.trim()}
          onClick={() =>
            void run(async () => {
              await sendJson('/api/admin/feedback-categories', 'POST', { label: newLabel });
              setNewLabel('');
            })
          }
        >
          添加类型
        </button>
      </div>
      {error ? <p className="feedbackError">{error}</p> : null}
    </section>
  );
}
