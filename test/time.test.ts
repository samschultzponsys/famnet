import test from 'node:test';
import assert from 'node:assert/strict';
import { folder, manifest, minutes, start } from './lib/harness.ts';
import { ageOn, contentAge, effective, GROUPS, groupForAge, previewMove } from '../shared/groups.ts';

test('ages and groups', () => {
  assert.equal(ageOn('2020-06-11', '2026-06-10'), 5); assert.equal(ageOn('2020-06-10', '2026-06-10'), 6); assert.equal(ageOn('2020-02-29', '2026-02-28'), 5); assert.equal(ageOn('2020-02-29', '2026-03-01'), 6);
  assert.deepEqual([2, 5, 6, 8, 10, 11, 14, 19].map((a) => groupForAge(a).id), ['g3', 'g3', 'g6', 'g8', 'g8', 'g11', 'g14', 'g14']);
  for (let i = 1; i < GROUPS.length; i++) assert.equal(GROUPS[i].min, GROUPS[i - 1].max + 1);
  assert.equal(contentAge('g6', effective('g6', {}), '2017-01-01', '2026-06-10'), 7); assert.equal(contentAge('g6', effective('g6', { contentAge: 12 }), '2017-01-01', '2026-06-10'), 12);
});

test('moving groups shows changes and never drops overrides', async (t) => {
  const p = previewMove('g6', 'g8', { dailyMinutes: 20 });
  assert.deepEqual(p.kept, [{ key: 'dailyMinutes', value: 20 }]); assert.ok(p.changes.some((c) => c.key === 'look')); assert.ok(!p.changes.some((c) => c.key === 'dailyMinutes'));
  const f = await start(); t.after(f.stop); const parent = await f.setup(), id = await f.kid(parent, 'Max', '2017-01-01', 'g6', { dailyMinutes: 20 }, '1234');
  const k = (await parent.get('/api/admin/overview')).json.kids[0]; assert.equal(k.age, 9); assert.equal(k.suggestedGroup, 'g8'); assert.equal(k.groupId, 'g6');
  const r = await parent.put(`/api/admin/profiles/${id}`, { nickname: 'Max', avatar: 'fox', birthday: '2017-01-01', groupId: 'g8', overrides: k.overrides });
  assert.equal(r.json.settings.dailyMinutes, 20); assert.equal(r.json.settings.look, 'g8'); assert.equal(r.json.suggestedGroup, null);
});

test('hours, pausing, ending the day and adding time', async (t) => {
  const f = await start(); t.after(f.stop); const parent = await f.setup(), id = await f.kid(parent, 'Pip', '2022-01-01', 'g3'), k = await f.enroll(parent, 'T', [id]); await k.post('/api/device/signin', { profileId: id });
  const st = async () => (await k.get('/api/kid/me')).json.state;
  assert.equal((await st()).allowed, true);
  await parent.post('/api/admin/pause', { paused: true }); assert.equal((await st()).reason, 'paused'); assert.equal((await k.get('/api/kid/home')).status, 403); await parent.post('/api/admin/pause', { paused: false });
  await parent.post(`/api/admin/profiles/${id}/end`); assert.equal((await st()).reason, 'ended');
  await k.post('/api/kid/signout'); await k.post('/api/device/signin', { profileId: id }); assert.equal((await st()).reason, 'ended', 'signing in again does not undo it');
  await parent.post(`/api/admin/profiles/${id}/add-time`, { minutes: 10 }); assert.equal((await st()).allowed, true);
  f.clock.now = new Date(2026, 5, 10, 18, 50).getTime(); assert.equal((await st()).remaining, 600);
  f.clock.now = new Date(2026, 5, 10, 19, 1).getTime(); const s = await st(); assert.equal(s.reason, 'hours'); assert.equal(s.opensAt, new Date(2026, 5, 11, 7, 0).getTime());
  await parent.post(`/api/admin/profiles/${id}/add-time`, { minutes: 10 }); assert.equal((await st()).remaining, 600);
  f.clock.now += minutes(11); assert.equal((await st()).reason, 'hours');
});

test('limits survive restarts, dropped connections and slow heartbeats; section limits apply', async (t) => {
  const f = await start(); t.after(f.stop); folder(f.builtin, manifest('game', 3, 16)); folder(f.builtin, manifest('paint', 3, 16, { section: 'studio' })); f.ctx.content.scan();
  const parent = await f.setup(), id = await f.kid(parent, 'Max', '2018-01-01', 'g8', { sectionLimits: { arcade: 5 } }, '1234'), k = await f.enroll(parent, 'T', [id]); await k.post('/api/device/signin', { profileId: id, secret: '1234' });
  let s = await f.socket(k), st; await s.next(); await s.beat('game');
  for (let i = 0; i < 12; i++) { f.clock.now += 30_000; if (i % 3 === 0) { s.ws.terminate(); s = await f.socket(k); await s.next(); } st = await s.beat('game'); }
  assert.equal(st.used, 360); assert.deepEqual(st.blockedSections, ['arcade']);
  assert.equal((await k.post('/api/kid/launch/game')).status, 403); assert.equal((await k.post('/api/kid/launch/paint')).status, 200);
  f.clock.now += 45_000; st = await s.beat('paint'); assert.equal(st.used, 370, 'a stretched gap still costs something');
  f.clock.now -= 100_000; st = await s.beat('paint'); assert.equal(st.used, 370, 'a clock going back never refunds time');
});

test('work can be saved for a moment after time runs out', async (t) => {
  const f = await start(); t.after(f.stop); folder(f.builtin, manifest('game', 3, 16)); f.ctx.content.scan();
  const parent = await f.setup(), id = await f.kid(parent, 'Pip', '2022-01-01', 'g3'), k = await f.enroll(parent, 'T', [id]); await k.post('/api/device/signin', { profileId: id });
  const s = await f.socket(k); await s.next(); await s.beat('game'); await parent.post(`/api/admin/profiles/${id}/end`);
  const save = () => k.post('/api/kid/save', { id: 'game', kind: 'slot', key: 'a', value: 'x' });
  assert.equal((await save()).status, 200); f.clock.now += 61_000; assert.equal((await save()).status, 403);
});
