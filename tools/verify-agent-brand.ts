// 校验：宝宝 logo 品牌识别、教室功能区入口、Skill 来源文字。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';

import {
  AGENT_BRAND_ICONS,
  AGENT_BRANDS,
  brandForBinding,
  brandFromClientName,
  initializeClientName,
  preferBrand,
  sanitizeClientName,
} from '../lib/agent-brand';
import { CLASSROOM_3D_FURNITURE } from '../lib/classroom-3d-layout';
import { findPath, pointToTile, WALKABILITY } from '../lib/classroom-runtime';
import { CLASSROOM_ZONE_LINKS, zoneLinkForProp } from '../lib/classroom-zone-links';
import { skillSourceLabel } from '../lib/learning-labels';

// 品牌识别
assert.equal(brandForBinding('openclaw', null), 'openclaw');
assert.equal(brandForBinding('hermes', 'whatever'), 'hermes');
assert.equal(brandForBinding('mcp', 'WorkBuddy'), 'workbuddy');
assert.equal(brandForBinding('mcp', 'CodeBuddy IDE'), 'workbuddy');
assert.equal(brandFromClientName('qwen-code'), 'qwen');
assert.equal(brandFromClientName('通义千问'), 'qwen');
assert.equal(brandFromClientName('Doubao Desktop'), 'doubao');
assert.equal(brandFromClientName('腾讯元宝'), 'yuanbao');
assert.equal(brandFromClientName('codex-mcp-client'), 'mcp');
assert.equal(brandFromClientName('dsh-mcp-client'), 'deepseek');
assert.equal(brandFromClientName('dsh-mcp-probe'), 'deepseek');
assert.equal(brandFromClientName('DeepSeek Desktop'), 'deepseek');
assert.equal(brandFromClientName(null), 'mcp');
assert.equal(preferBrand('mcp', 'openclaw'), 'openclaw');
assert.equal(preferBrand('openclaw', 'mcp'), 'openclaw');
assert.equal(preferBrand(undefined, 'qwen'), 'qwen');

// clientInfo 只取 initialize，清理控制字符并限长
assert.equal(initializeClientName({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: ' WorkBuddy\n' } } }), 'WorkBuddy');
assert.equal(initializeClientName({ method: 'tools/call', params: { clientInfo: { name: 'x' } } }), null);
assert.equal(initializeClientName([{ method: 'initialize' }]), null);
assert.equal(initializeClientName({ method: 'initialize', params: {} }), null);
assert.equal(sanitizeClientName('a'.repeat(200))?.length, 64);
assert.equal(sanitizeClientName('   '), null);
assert.equal(sanitizeClientName(42), null);

// 每个品牌都有 logo 文件
for (const brand of AGENT_BRANDS) {
  const file = path.join(process.cwd(), 'public', AGENT_BRAND_ICONS[brand]);
  assert.ok(existsSync(file), `缺少 logo：${file}`);
}

// 功能区入口：书架 → 学习区，写画桌 → Skill 分享区，家具在 3D 里存在
assert.equal(zoneLinkForProp('reading-bookshelf')?.href, '/learn');
assert.equal(zoneLinkForProp('writing-table')?.href, '/skills');
assert.equal(zoneLinkForProp('block-table'), null);
assert.equal(zoneLinkForProp(undefined), null);
for (const zone of CLASSROOM_ZONE_LINKS) {
  assert.ok(CLASSROOM_3D_FURNITURE.some((item) => item.id === zone.propId && item.actionState), zone.propId);
  // 宝宝要站的格子可以走到：从教室中间出发能找到路
  const [col, row] = zone.standTile2d;
  assert.equal(WALKABILITY[row]?.[col], 1, `${zone.id} 站位不可走`);
  assert.ok(findPath(pointToTile({ x: 256, y: 200 }), [col, row]).length > 0, `${zone.id} 走不到`);
  assert.ok(zone.panelTitle.length > 0);
}

// 缩小后的两个站不高于宝宝的一半（宝宝约 0.56 m）
for (const id of ['diagnostic-repair-station', 'sync-mail-station']) {
  const spec = CLASSROOM_3D_FURNITURE.find((item) => item.id === id);
  assert.ok(spec && spec.topY <= 0.3, id);
}

// Skill 来源文字
assert.equal(
  skillSourceLabel('https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/docx'),
  'github.com/anthropics/skills · skills/docx',
);
assert.equal(skillSourceLabel('https://github.com/larashero3-dotcom/lieflat-less-ai-tone'), 'github.com/larashero3-dotcom/lieflat-less-ai-tone');
assert.equal(skillSourceLabel('/api/skills/error-explainer/files/SKILL.md'), 'AI 幼儿园提供下载');

console.log('agent brand & classroom zone verification passed');
