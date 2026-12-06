import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  autoSkyPhaseForHour,
  customSkyPhase,
  DEFAULT_SUNLIGHT_CONFIG,
  resolveClassroomLighting,
  SUNLIGHT_PRESETS,
} from '../lib/classroom-3d-sunlight';
import { CLASSROOM_2D_WINDOW } from '../lib/classroom-2d-scene';
import { createClassroom3DSim, RM_X, RM_Y, RM_Z } from '../lib/classroom-3d-sim';
import { CLASSROOM_3D_FURNITURE } from '../lib/classroom-3d-layout';
import { findPath, isTileWalkable, setDecorBlockedTiles } from '../lib/classroom-runtime';
import {
  CHRISTMAS_TREE_OBSTACLE,
  CLASSROOM_SKINS,
  getClassroomSkin,
  NEW_YEAR_BALLOONS_OBSTACLE,
  newYearBannerYear,
  parseSkinPreferenceInput,
  resolveClassroomSkin,
  sanitizeSkinPreference,
} from '../lib/classroom-skins';

function at(month: number, day: number, hour = 12): Date {
  return new Date(2026, month - 1, day, hour, 0, 0, 0);
}

// --- Skin registry & calendar resolution
assert.ok(CLASSROOM_SKINS.some((s) => s.id === 'default'), 'default skin exists');
const christmas = getClassroomSkin('christmas');
assert.equal(christmas.layers.indoor2D, true, 'christmas has 2D indoor decor');
assert.equal(christmas.layers.indoor3D, true, 'christmas has 3D indoor decor');
assert.equal(christmas.layers.outdoor3D?.snowfall, true, 'christmas 3D outdoor snowfall');
assert.equal(christmas.layers.outdoor3D?.sillSnow, true, 'christmas 3D sill snow');
assert.equal(getClassroomSkin('default').layers.outdoor3D, null, 'default skin has no weather');

assert.equal(resolveClassroomSkin('auto', at(12, 4)), 'christmas');
assert.equal(resolveClassroomSkin('auto', at(12, 1)), 'christmas');
assert.equal(resolveClassroomSkin('auto', at(12, 25)), 'christmas');
assert.equal(resolveClassroomSkin('auto', at(11, 30)), 'default');

// --- New Year (元旦): follows Christmas, runs across the year boundary
const newYear = getClassroomSkin('newyear');
assert.equal(newYear.layers.indoor2D, true, 'new year has 2D indoor decor');
assert.equal(newYear.layers.indoor3D, true, 'new year has 3D indoor decor');
assert.equal(newYear.layers.outdoor3D?.fireworks, true, 'new year 3D fireworks outside the windows');
assert.equal(newYear.layers.outdoor3D?.snowfall, false, 'new year has no snowfall');
for (const [m, d] of [[12, 26], [12, 31], [1, 1], [1, 3]] as const) {
  assert.equal(resolveClassroomSkin('auto', at(m, d)), 'newyear', `auto ${m}/${d} is New Year`);
}
assert.equal(resolveClassroomSkin('auto', at(1, 4)), 'default');
assert.equal(resolveClassroomSkin('newyear', at(7, 15)), 'newyear', 'manual New Year ignores season');
assert.equal(sanitizeSkinPreference('newyear'), 'newyear');
assert.equal(newYearBannerYear(at(12, 28)), 2027, 'December banner shows next year');
assert.equal(newYearBannerYear(new Date(2027, 0, 2)), 2027, 'January banner shows this year');
assert.deepEqual(newYear.obstacles, [NEW_YEAR_BALLOONS_OBSTACLE]);
assert.deepEqual(
  NEW_YEAR_BALLOONS_OBSTACLE.tiles2D,
  CHRISTMAS_TREE_OBSTACLE.tiles2D,
  'balloons block the same 2D corner as the tree (walking was already checked there)',
);
{
  const a = NEW_YEAR_BALLOONS_OBSTACLE.world3D;
  const b = CHRISTMAS_TREE_OBSTACLE.world3D;
  assert.deepEqual([a.minX, a.maxX, a.minZ, a.maxZ], [b.minX, b.maxX, b.minZ, b.maxZ], 'same 3D footprint as the tree');
  const scene2D = readFileSync('lib/classroom-2d-scene.ts', 'utf8');
  assert.ok(scene2D.includes("skinId === 'newyear'"), '2D scene draws New Year decor');
  const scene3D = readFileSync('lib/classroom-3d-skins.ts', 'utf8');
  assert.match(scene3D, /case 'newyear':\s*return buildNewYearLayer\(host\)/, '3D builder knows the New Year layer');
}
assert.equal(resolveClassroomSkin('auto', at(7, 15)), 'default');
assert.equal(resolveClassroomSkin('christmas', at(7, 15)), 'christmas', 'manual skin ignores season');
assert.equal(resolveClassroomSkin('default', at(12, 24)), 'default', 'manual default beats season');
assert.equal(sanitizeSkinPreference('bogus'), 'auto');
assert.equal(sanitizeSkinPreference(null), 'auto');
assert.equal(sanitizeSkinPreference('christmas'), 'christmas');

// --- Night theme drives the window scenery in both auto and custom mode
for (const h of [19, 20, 21, 22, 23, 0, 1, 2, 3, 4]) {
  assert.equal(autoSkyPhaseForHour(h), 'night', `auto ${h}:00 is night`);
}
for (const h of [5, 17, 18]) assert.equal(autoSkyPhaseForHour(h), 'dusk', `auto ${h}:00 is dusk`);
for (const h of [8, 12, 15]) assert.equal(autoSkyPhaseForHour(h), 'day', `auto ${h}:00 is day`);

const autoNight = resolveClassroomLighting({ ...DEFAULT_SUNLIGHT_CONFIG, mode: 'auto' }, at(12, 4, 22));
assert.equal(autoNight.skyPhase, 'night');
const autoNoon = resolveClassroomLighting({ ...DEFAULT_SUNLIGHT_CONFIG, mode: 'auto' }, at(12, 4, 12));
assert.equal(autoNoon.skyPhase, 'day');

const nightPreset = SUNLIGHT_PRESETS.find((p) => p.id === 'night');
assert.ok(nightPreset, 'night preset exists');
const customNight = resolveClassroomLighting(
  { ...DEFAULT_SUNLIGHT_CONFIG, mode: 'custom', ...nightPreset },
  at(12, 4, 12),
);
assert.equal(customNight.skyPhase, 'night', 'custom night preset shows night scenery even at noon');
assert.match(customNight.periodLabel, /夜|月光/);
assert.equal(customSkyPhase(0.85, 40), 'night');
assert.equal(customSkyPhase(3.2, 22), 'dusk');
assert.equal(customSkyPhase(4.0, 32), 'day');
const customDayAtMidnight = resolveClassroomLighting(
  { ...DEFAULT_SUNLIGHT_CONFIG, mode: 'custom', intensity: 4.0, elevationDeg: 40 },
  at(12, 4, 0),
);
assert.equal(customDayAtMidnight.skyPhase, 'day', 'custom bright sun stays day regardless of clock');

// --- 2D window sits on the top wall, right of the door (x 296..360), inside the canvas
assert.ok(CLASSROOM_2D_WINDOW.x > 360 + 8, '2D window clears the door');
assert.ok(CLASSROOM_2D_WINDOW.x + CLASSROOM_2D_WINDOW.w + 8 <= 512, '2D window fits the canvas');
assert.ok(CLASSROOM_2D_WINDOW.y + CLASSROOM_2D_WINDOW.h <= 60, '2D window stays on the wall band');

// --- Christmas tree is solid: 3D physics collider + 2D blocked tiles
assert.deepEqual(getClassroomSkin('christmas').obstacles, [CHRISTMAS_TREE_OBSTACLE]);
assert.equal(getClassroomSkin('default').obstacles.length, 0);

function roamerEntersTree(withCollider: boolean): boolean {
  const box = CHRISTMAS_TREE_OBSTACLE.world3D;
  const sim = createClassroom3DSim();
  sim.setDecorColliders(withCollider ? [box] : []);
  let entered = false;
  const inputs = [
    { moveX: 1, moveZ: 0 },
    { moveX: -1, moveZ: 0 },
    { moveX: 0, moveZ: 1 },
    { moveX: 0, moveZ: -1 },
    { moveX: 0.7, moveZ: 0.7 },
    { moveX: 0.7, moveZ: -0.7 },
  ];
  for (const start of [
    [box.minX - 0.45, (box.minZ + box.maxZ) / 2],
    [(box.minX + box.maxX) / 2, box.minZ - 0.45],
  ] as const) {
    for (const input of inputs) {
      sim.resetRoamer(start[0], start[1], 0);
      sim.setRoamerActive(true);
      for (let i = 0; i < 120; i += 1) {
        sim.setRoamerInput({ ...input, jumpPressed: false, cameraYaw: 0 });
        sim.stepFixed(1);
        const x = sim.roamer[RM_X];
        const z = sim.roamer[RM_Z];
        if (x > box.minX + 0.05 && x < box.maxX - 0.05 && z > box.minZ + 0.05 && z < box.maxZ - 0.05) {
          entered = true;
        }
      }
    }
  }
  return entered;
}
assert.equal(roamerEntersTree(false), true, 'sanity: without the collider the visitor can walk into the tree corner');
assert.equal(roamerEntersTree(true), false, 'with the collider the visitor cannot walk through the tree');

setDecorBlockedTiles([]);
for (const tile of CHRISTMAS_TREE_OBSTACLE.tiles2D) {
  assert.equal(isTileWalkable([tile[0], tile[1]]), true, 'tree tiles are walkable floor without the skin');
}
setDecorBlockedTiles(CHRISTMAS_TREE_OBSTACLE.tiles2D);
for (const tile of CHRISTMAS_TREE_OBSTACLE.tiles2D) {
  assert.equal(isTileWalkable([tile[0], tile[1]]), false, '2D tree tiles are blocked with the skin');
  assert.deepEqual(findPath([10, 8], [tile[0], tile[1]]), [], 'no path ends inside the tree');
}
const around = findPath([14, 8], [15, 6]);
assert.ok(around.length > 0, 'agents can still walk around the tree');
for (const step of around) {
  assert.ok(isTileWalkable(step) || (step[0] === 14 && step[1] === 8), 'path avoids tree tiles');
}
assert.ok(findPath([15, 8], [12, 8]).length > 0, 'a character caught on a tree tile can walk out');
setDecorBlockedTiles([]);

// --- Window step ladder: the visitor can hop up two steps to look out of the big window
{
  const step = CLASSROOM_3D_FURNITURE.find((f) => f.id === 'window-ladder-step');
  const top = CLASSROOM_3D_FURNITURE.find((f) => f.id === 'window-ladder-top');
  assert.ok(step && top, 'ladder colliders exist');
  assert.equal(step.colliderKind, 'jumpable');
  assert.equal(top.colliderKind, 'jumpable');
  assert.ok(top.topY > step.topY && top.topY - step.topY < 0.5, 'each ladder step is a hop apart');
  assert.ok(top.maxX <= 3.92, 'ladder stays clear of the window sill');
  let climbed = false;
  for (const input of [
    { moveX: 1, moveZ: 0 },
    { moveX: -1, moveZ: 0 },
    { moveX: 0, moveZ: 1 },
    { moveX: 0, moveZ: -1 },
  ]) {
    const sim = createClassroom3DSim();
    sim.resetRoamer(step.minX - 0.5, (step.minZ + step.maxZ) / 2, 0);
    sim.setRoamerActive(true);
    for (let i = 0; i < 360 && !climbed; i += 1) {
      sim.setRoamerInput({ ...input, jumpPressed: i % 40 === 0, cameraYaw: 0 });
      sim.stepFixed(1);
      const x = sim.roamer[RM_X];
      const y = sim.roamer[RM_Y];
      if (y >= top.topY - 0.02 && x >= top.minX && x <= top.maxX) climbed = true;
    }
  }
  assert.ok(climbed, 'visitor can climb onto the top of the window ladder');
}

// --- Admin-only skin setting: strict input parsing (no silent fallback)
assert.deepEqual(parseSkinPreferenceInput({ preference: 'auto' }), { ok: true, preference: 'auto' });
assert.deepEqual(parseSkinPreferenceInput({ preference: 'christmas' }), { ok: true, preference: 'christmas' });
assert.deepEqual(parseSkinPreferenceInput({ preference: 'newyear' }), { ok: true, preference: 'newyear' });
for (const bad of [{ preference: 'halloween' }, { preference: 1 }, {}, null, 'christmas']) {
  assert.equal(parseSkinPreferenceInput(bad).ok, false, `rejects ${JSON.stringify(bad)}`);
}
{
  const route = readFileSync('app/api/admin/classroom-skin/route.ts', 'utf8');
  assert.ok(route.includes('guardAdminRequest(request, { mutation: true })'), 'skin write route is admin-guarded');
  const publicRoute = readFileSync('app/api/classroom/skin/route.ts', 'utf8');
  assert.ok(!/export async function (PUT|POST|PATCH|DELETE)/.test(publicRoute), 'public skin route is read-only');
  const skins = readFileSync('lib/classroom-skins.ts', 'utf8');
  assert.ok(!skins.includes('localStorage.setItem'), 'skin is no longer a per-browser preference');
}

console.log('verify-classroom-skins: ok');
