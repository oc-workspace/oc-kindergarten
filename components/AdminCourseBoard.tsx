'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { notifyError, notifySuccess } from '@/components/ActionToast';
import {
  COURSE_AREA_LABELS,
  COURSE_KIND_LABELS,
  COURSE_STATUS_LABELS,
  type CourseAdminStatus,
  type CourseEditorArea,
  type CourseEditorKind,
} from '@/lib/course-editor-contract';

interface AdminCourseItem {
  slug: string;
  title: string;
  summary: string;
  kind: string;
  area: string;
  status: string;
  source: string;
  sortOrder: number;
  version: number | null;
  skillCount: number;
  learnerCount: number;
  updatedAt: string;
}

type Filter = 'all' | 'published' | 'draft' | 'archived';
const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'published', label: '已发布' },
  { value: 'draft', label: '草稿' },
  { value: 'archived', label: '已下架' },
];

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

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

export default function AdminCourseBoard() {
  const [items, setItems] = useState<AdminCourseItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/admin/courses', { cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error ?? '课程列表读取失败');
      setItems(result.courses as AdminCourseItem[]);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '课程列表读取失败');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const result: Record<Filter, number> = { all: 0, published: 0, draft: 0, archived: 0 };
    for (const item of items ?? []) {
      result.all += 1;
      if (item.status === 'published' || item.status === 'draft' || item.status === 'archived') {
        result[item.status] += 1;
      }
    }
    return result;
  }, [items]);

  const visible = (items ?? []).filter((item) => filter === 'all' || item.status === filter);

  async function changeStatus(item: AdminCourseItem, status: CourseAdminStatus) {
    const verb = status === 'published' ? '发布' : status === 'archived' ? '下架' : '改回草稿';
    if (status !== 'published' && item.status === 'published') {
      const tip =
        item.learnerCount > 0 ? `已经有 ${item.learnerCount} 只宝宝学过，学习记录会保留。` : '';
      if (!window.confirm(`${verb}「${item.title}」？主人在新手学习区就看不到这门课了。${tip}`)) return;
    }
    setBusySlug(item.slug);
    try {
      await sendJson(`/api/admin/courses/${encodeURIComponent(item.slug)}/status`, 'POST', { status });
      notifySuccess(`已${verb}「${item.title}」`);
      await load();
    } catch (statusError) {
      notifyError(statusError, `${verb}失败`);
    } finally {
      setBusySlug(null);
    }
  }

  async function remove(item: AdminCourseItem) {
    const keep = item.learnerCount > 0 || item.source === 'repo';
    const message = keep
      ? `「${item.title}」${item.learnerCount > 0 ? '已经有宝宝学过' : '是仓库自带的课程'}，不能彻底删除，将改为「已下架」，学习记录保留。继续吗？`
      : `彻底删除「${item.title}」？删除后无法恢复。`;
    if (!window.confirm(message)) return;
    setBusySlug(item.slug);
    try {
      const result = await sendJson(`/api/admin/courses/${encodeURIComponent(item.slug)}`, 'DELETE');
      notifySuccess(result.mode === 'deleted' ? `已删除「${item.title}」` : `「${item.title}」已下架`);
      await load();
    } catch (deleteError) {
      notifyError(deleteError, '删除失败');
    } finally {
      setBusySlug(null);
    }
  }

  return (
    <section className="familySection adminCourseBoard" aria-labelledby="admin-course-title">
      <div className="familySectionHeading">
        <div>
          <p className="eyebrow">Teacher</p>
          <h1 id="admin-course-title">课程管理</h1>
        </div>
        <a className="parentPrimaryAction" href="/admin/courses/new">＋ 新建课程</a>
      </div>
      <p className="agentHelpTip">
        已发布的课程会出现在新手学习区，主人马上就能带宝宝去学。草稿只有老师能看到。
        改过的内容会存成新版本，已经学过的宝宝的学习记录不受影响。
      </p>
      <div className="feedbackFilter" role="tablist" aria-label="按状态筛选">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={filter === option.value}
            className={filter === option.value ? 'isActive' : undefined}
            onClick={() => setFilter(option.value)}
          >
            {option.label}（{counts[option.value]}）
          </button>
        ))}
      </div>
      {error ? <p className="feedbackError">{error}</p> : null}
      {items === null && !error ? <p className="familyEmptyState">正在读取课程…</p> : null}
      {items !== null && visible.length === 0 ? (
        <p className="familyEmptyState">这里还没有课程。点右上角「新建课程」写第一门吧。</p>
      ) : null}
      <ul className="adminCourseList">
        {visible.map((item) => {
          const busy = busySlug === item.slug;
          return (
            <li key={item.slug} className={`adminCourseCard status-${item.status}`}>
              <div className="adminCourseCardMain">
                <div className="adminCourseCardMeta">
                  <span className={`adminCourseStatus status-${item.status}`}>
                    {COURSE_STATUS_LABELS[item.status] ?? item.status}
                  </span>
                  <span>{COURSE_KIND_LABELS[item.kind as CourseEditorKind] ?? item.kind}</span>
                  <span>{COURSE_AREA_LABELS[item.area as CourseEditorArea] ?? item.area}</span>
                  <span>排序 {item.sortOrder}</span>
                  {item.source === 'repo' ? <span className="adminCourseRepoTag">仓库自带</span> : null}
                </div>
                <h2>{item.title}</h2>
                {item.summary ? <p>{item.summary}</p> : null}
                <p className="adminCourseCardStats">
                  <code>{item.slug}</code>
                  <span>第 {item.version ?? 0} 版</span>
                  <span>{item.skillCount} 个 Skill</span>
                  <span>{item.learnerCount} 只宝宝学过</span>
                  <time>更新于 {formatTime(item.updatedAt)}</time>
                </p>
              </div>
              <div className="adminCourseActions">
                <a className="parentSecondaryAction" href={`/admin/courses/${encodeURIComponent(item.slug)}`}>编辑</a>
                {item.status === 'published' ? (
                  <a className="parentTextLink" href={`/learn/${encodeURIComponent(item.slug)}`} target="_blank" rel="noreferrer">
                    看看主人视角
                  </a>
                ) : null}
                {item.status !== 'published' ? (
                  <button type="button" className="parentPrimaryAction" disabled={busy} onClick={() => void changeStatus(item, 'published')}>
                    {item.status === 'archived' ? '重新上架' : '发布'}
                  </button>
                ) : (
                  <button type="button" className="parentSecondaryAction" disabled={busy} onClick={() => void changeStatus(item, 'archived')}>
                    下架
                  </button>
                )}
                {item.status === 'published' ? (
                  <button type="button" className="parentTextLink" disabled={busy} onClick={() => void changeStatus(item, 'draft')}>
                    改回草稿
                  </button>
                ) : null}
                <button type="button" className="parentTextLink adminCourseDanger" disabled={busy} onClick={() => void remove(item)}>
                  删除
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
