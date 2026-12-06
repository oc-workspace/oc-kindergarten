import 'server-only';

import { NextResponse } from 'next/server';

import { TierRuleError } from './member-levels';

/** 后台等级接口：违反规则（TierRuleError）时把中文原因返回给管理员，其他错误照常抛出 */
export async function withTierRules(run: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof TierRuleError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: error.status });
    }
    // 两个管理员同时加了同一个标识 / 同名等级：数据库唯一约束拦下来
    if (typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505') {
      return NextResponse.json({ ok: false, error: '已经有同样的分组或等级了，请刷新后再试' }, { status: 409 });
    }
    throw error;
  }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const AGENT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
export const TIER_KEY_RE = /^[a-z][a-z0-9_]{1,31}$/;
