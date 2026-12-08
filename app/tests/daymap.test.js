// F03 1日マップのテスト
import { test, assert } from './harness.js';
import { createStore, createMemoryStorage } from '../js/core/store.js';
import * as config from '../js/core/config.js';
import {
  templateBlocksFor, ensureDay, syncTaskBlocks, findConflict, freeSlots, nextFreeSlot, fitAfter,
  placeTask, unplaceTask, unplacedTasks, addBlock, removeBlock, layoutLanes, addStarterTemplates,
  logStart, logEnd, logCancel, logIntervals, idleIntervals, slotLine, toHM, toMin,
  adhocTaskLogs, doneMinOf,
} from '../js/features/daymap/logic.js';

const DATE = '2026-12-08'; // 火曜
let seq = 0;
const idFn = (p) => `${p}_${++seq}`;
const opt = { config, idFn };
const at = (hm, date = DATE) => { const [y, m, d] = date.split('-').map(Number); const [hh, mm] = hm.split(':').map(Number); return new Date(y, m - 1, d, hh, mm); };
const blk = (start, end, type = 'meal', extra = {}) => ({ id: idFn('b'), type, start, end, label: type, ...extra });
const task = (extra = {}) => ({ id: idFn('t'), title: '週報', weight: 'M', kind: 'quest', date: DATE, status: 'todo', planned: false, estimateMin: 30, createdAt: at('08:00').toISOString(), ...extra });
function fresh(tasks = [], templates = []) {
  const store = createStore(createMemoryStorage());
  store.update((d) => { tasks.forEach((t) => { d.tasks[t.id] = t; }); d.templates = templates; });
  return store;
}

test('F03: 時刻の変換（24:00 も扱える）', () => {
  assert.equal(toMin('07:30'), 450);
  assert.equal(toHM(1440), '24:00');
  assert.equal(toHM(65), '01:05');
});

test('F03: テンプレートから予定を置く。日をまたぐ睡眠は夜と翌朝に分ける', () => {
  const tpls = [
    { id: 'tpl_s', type: 'block', title: '睡眠', blockType: 'sleep', start: '23:00', end: '06:30', days: [0, 1, 2, 3, 4, 5, 6] },
    { id: 'tpl_c', type: 'block', title: '通勤', blockType: 'commute', start: '07:30', end: '08:30', days: [1, 2, 3, 4, 5] },
    { id: 'tpl_x', type: 'block', title: '土曜だけ', blockType: 'family', start: '10:00', end: '12:00', days: [6] },
    { id: 'tpl_t', type: 'task', title: '日報', weight: 'S', days: [2] },
  ];
  const bs = templateBlocksFor(tpls, DATE, { idFn });
  assert.deepEqual(bs.map((b) => `${b.type} ${b.start}-${b.end}`), ['sleep 00:00-06:30', 'commute 07:30-08:30', 'sleep 23:00-24:00']);
  assert.equal(bs[0].templateId, 'tpl_s');
  // 土曜：通勤なし・家族あり
  const sat = templateBlocksFor(tpls, '2026-12-12', { idFn });
  assert.deepEqual(sat.map((b) => b.type), ['sleep', 'family', 'sleep']);
});

test('F03: blocks が未定義の日だけテンプレートから作る（他機能が作った日でも）', () => {
  const d = { tasks: {}, templates: [{ id: 'tpl', type: 'block', blockType: 'meal', title: '昼食', start: '12:00', end: '13:00' }], days: { [DATE]: { date: DATE, closed: false } } };
  const day = ensureDay(d, DATE, { idFn });
  assert.equal(day.blocks.length, 1);
  assert.ok(Array.isArray(day.log));
  day.blocks = [];
  ensureDay(d, DATE, { idFn });
  assert.equal(d.days[DATE].blocks.length, 0, '一度作った日は作り直さない（消した予定が戻らない）');
});

test('F03: ブロックの重なり判定（仕事の時間には重ねられる）', () => {
  const bs = [blk('12:00', '13:00', 'meal'), blk('09:00', '18:00', 'work'), blk('15:00', '15:30', 'task', { taskId: 't_x' })];
  assert.equal(findConflict(bs, toMin('12:30'), toMin('13:30'))?.type, 'meal');
  assert.equal(findConflict(bs, toMin('13:00'), toMin('14:00')), null, '終わりと始まりが接するのは重なりではない');
  assert.equal(findConflict(bs, toMin('10:00'), toMin('11:00')), null, '仕事は入れ物');
  assert.equal(findConflict(bs, toMin('15:00'), toMin('15:20'), { ignoreTaskId: 't_x' }), null, '自分自身は無視');
  assert.equal(findConflict(bs, toMin('15:10'), toMin('15:20'))?.taskId, 't_x');
});

test('F03: 空き枠の検出', () => {
  const bs = [blk('00:00', '06:30', 'sleep'), blk('07:30', '08:30', 'commute'), blk('08:30', '08:40', 'meal'), blk('12:00', '13:00'), blk('23:00', '24:00', 'sleep')];
  const slots = freeSlots(bs).map((x) => `${toHM(x.start)}-${toHM(x.end)}`);
  assert.deepEqual(slots, ['06:30-07:30', '08:40-12:00', '13:00-23:00']);
  assert.deepEqual(freeSlots(bs, { minLen: 120 }).map((x) => toHM(x.start)), ['08:40', '13:00']);
  const next = nextFreeSlot(bs, toMin('11:52'));
  assert.equal(toHM(next.start), '13:00', '11:55〜12:00 は短すぎるので次へ');
  assert.equal(next.minutes, 600);
  assert.equal(toHM(nextFreeSlot(bs, toMin('09:02')).start), '09:05', '開始は5分刻みに切り上げ');
  assert.equal(slotLine({ start: 19 * 60, minutes: 30 }), '19時に30分空いてるよ');
  assert.equal(slotLine({ start: 13 * 60 + 15, minutes: 90 }), '13時15分に1時間30分空いてるよ');
});

test('F03: 重なるところに落としたら、次に入る空きへずらす', () => {
  const bs = [blk('12:00', '13:00'), blk('13:15', '13:30', 'rest')];
  assert.equal(toHM(fitAfter(bs, toMin('12:10'), 30)), '13:30');
  assert.equal(toHM(fitAfter(bs, toMin('12:10'), 15)), '13:00');
  assert.equal(fitAfter([blk('00:00', '24:00', 'sleep')], 0, 15), null);
});

test('F03: クエストを置くと planned:true・plannedStart になり、予定ブロックができる', () => {
  const t = task();
  const store = fresh([t]);
  let res;
  store.update((d) => { res = placeTask(d, t.id, toMin('19:07'), opt); });
  const x = store.get().tasks[t.id];
  assert.ok(res.ok);
  assert.equal(x.planned, true);
  assert.equal(x.plannedStart, '19:00', '15分刻みに合わせる');
  const b = store.get().days[DATE].blocks.find((y) => y.taskId === t.id);
  assert.equal(`${b.start}-${b.end}`, '19:00-19:30');
  assert.equal(b.type, 'task');
  assert.equal(unplacedTasks(store.get(), DATE).length, 0);
  // 動かしてもブロックは1つ
  store.update((d) => { placeTask(d, t.id, toMin('20:00'), opt); });
  assert.equal(store.get().days[DATE].blocks.filter((y) => y.taskId === t.id).length, 1);
  // 外す
  store.update((d) => { unplaceTask(d, t.id, opt); });
  assert.equal(store.get().tasks[t.id].planned, false);
  assert.equal(store.get().tasks[t.id].plannedStart, undefined);
  assert.equal(store.get().days[DATE].blocks.length, 0);
});

test('F03: 重なる時刻に置くとずれる。回復クエストは休憩ブロックになる', () => {
  const a = task({ estimateMin: 60 });
  const r = task({ title: '散歩', kind: 'recovery', recoveryKind: 'rest', weight: 'S', estimateMin: 15 });
  const store = fresh([a, r], [{ id: 'tpl', type: 'block', blockType: 'meal', title: '昼食', start: '12:00', end: '13:00' }]);
  let res;
  store.update((d) => { res = placeTask(d, a.id, toMin('11:30'), opt); });
  assert.ok(res.shifted);
  assert.equal(store.get().tasks[a.id].plannedStart, '13:00');
  store.update((d) => { res = placeTask(d, r.id, toMin('11:45'), opt); });
  assert.equal(res.shifted, false);
  assert.equal(store.get().days[DATE].blocks.find((b) => b.taskId === r.id).type, 'rest');
  assert.throws(() => store.update((d) => { d.tasks[a.id].status = 'done'; placeTask(d, a.id, 600, opt); }));
});

test('F03: タスクの削除・翌日送り（plannedStart が消える）でブロックも消える', () => {
  const t = task({ planned: true, plannedStart: '10:00' });
  const store = fresh([t]);
  store.update((d) => { syncTaskBlocks(d, DATE, opt); });
  assert.equal(store.get().days[DATE].blocks.length, 1);
  store.update((d) => { delete d.tasks[t.id].plannedStart; syncTaskBlocks(d, DATE, opt); });
  assert.equal(store.get().days[DATE].blocks.length, 0);
});

test('F03: 余白などの予定を足す・毎日くり返す・消す', () => {
  const store = fresh();
  let b;
  store.update((d) => { b = addBlock(d, DATE, { type: 'free', start: '21:00', end: '22:00' }, { idFn }); });
  assert.equal(b.label, '余白');
  assert.equal(store.get().templates.length, 0);
  store.update((d) => { b = addBlock(d, DATE, { type: 'family', start: '19:00', end: '20:30', repeat: true }, { idFn }); });
  assert.equal(store.get().templates.length, 1);
  assert.ok(b.templateId);
  // 翌日にも出る
  const tomorrow = templateBlocksFor(store.get().templates, '2026-12-09', { idFn });
  assert.equal(tomorrow[0].start, '19:00');
  store.update((d) => { removeBlock(d, DATE, b.id, { everyDay: true }); });
  assert.equal(store.get().templates.length, 0);
  assert.equal(store.get().days[DATE].blocks.length, 1);
  assert.throws(() => store.update((d) => { addBlock(d, DATE, { type: 'task', start: '10:00', end: '11:00' }, { idFn }); }));
});

test('F03: 定番の予定（睡眠・食事）を入れる', () => {
  const store = fresh();
  store.update((d) => { addStarterTemplates(d, DATE, { idFn }); });
  const types = store.get().days[DATE].blocks.map((b) => b.type);
  assert.equal(store.get().templates.filter((t) => t.type === 'block').length, 4);
  assert.deepEqual(types, ['sleep', 'meal', 'meal', 'meal', 'sleep']);
});

test('F03: 重なった予定は横に並べる', () => {
  const a = blk('10:00', '11:00'), b = blk('10:30', '11:30'), c = blk('11:00', '12:00'), d = blk('13:00', '14:00'), w = blk('09:00', '18:00', 'work');
  const out = layoutLanes([a, b, c, d, w]);
  const of = (x) => out.find((o) => o.block === x);
  assert.equal(out.length, 4, '仕事（入れ物）は並べない');
  assert.deepEqual([of(a).lane, of(b).lane, of(c).lane], [0, 1, 0]);
  assert.equal(of(a).lanes, 2);
  assert.equal(of(d).lanes, 1);
});

test('F03: START〜撃破で実績が記録される', () => {
  const t = task({ startedAt: at('10:00').toISOString() });
  const store = fresh([t]);
  store.update((d) => { logStart(d, t, at('10:00').toISOString(), { idFn }); });
  let log = store.get().days[DATE].log;
  assert.equal(log.length, 1);
  assert.equal(log[0].end, null, '記録中');
  assert.equal(log[0].type, 'task');
  // 記録中は今まで伸びる
  const iv = logIntervals(store.get().days[DATE], DATE, at('10:20'));
  assert.equal(Math.round(iv[0].e - iv[0].s), 20);
  store.update((d) => { logEnd(d, t, at('10:25').toISOString(), { idFn }); });
  log = store.get().days[DATE].log;
  assert.equal(log.length, 1);
  assert.equal(log[0].end, at('10:25').toISOString());
  // 2回目の撃破イベント（recovery:done など）でも重複しない
  store.update((d) => { logEnd(d, t, at('10:30').toISOString(), { idFn }); });
  assert.equal(store.get().days[DATE].log.length, 1);
});

test('F03: 撤退で記録中の実績を取り消す。START を取り逃しても撃破で記録', () => {
  const t = task();
  const store = fresh([t]);
  store.update((d) => { logStart(d, t, at('09:00').toISOString(), { idFn }); });
  store.update((d) => { logCancel(d, t.id); });
  assert.equal(store.get().days[DATE].log.length, 0);
  const u = task({ kind: 'recovery', recoveryKind: 'sleep', startedAt: at('13:00').toISOString() });
  store.update((d) => { d.tasks[u.id] = u; logEnd(d, u, at('13:20').toISOString(), { idFn }); });
  const e = store.get().days[DATE].log[0];
  assert.equal(e.type, 'sleep');
  assert.equal(e.start, u.startedAt);
});

test('F03: なんとなく過ぎた時間（実績にも予定にもない時間）', () => {
  const day = { blocks: [blk('00:00', '07:00', 'sleep'), blk('12:00', '13:00'), blk('09:00', '09:30', 'task', { taskId: 't_z' })], log: [{ type: 'task', start: at('08:00').toISOString(), end: at('09:00').toISOString(), taskId: 't_y' }] };
  const idle = idleIntervals(day, DATE, at('12:30')).map(([s, e]) => `${toHM(s)}-${toHM(e)}`);
  assert.deepEqual(idle, ['07:00-08:00', '09:00-12:00'], 'タスクの予定は「過ごした」に数えない');
  assert.deepEqual(idleIntervals(day, '2026-12-09', at('12:30')), [], '未来の日はなし');
});

test('F03: マップに置かずにこなしたクエストを「撃破の印」として拾う／撃破時刻', () => {
  const log = (taskId, s, e) => ({ type: 'task', start: at(s).toISOString(), end: e ? at(e).toISOString() : null, taskId });
  const day = {
    blocks: [blk('09:00', '09:30', 'task', { taskId: 't_placed' }), blk('12:00', '13:00')],
    log: [log('t_placed', '09:05', '09:40'), log('t_free', '10:00', '10:20'), log('t_now', '11:00', null), { type: 'rest', start: at('15:00').toISOString(), end: at('15:10').toISOString() }],
  };
  const ids = adhocTaskLogs(day, DATE, at('11:30')).map((x) => x.entry.taskId);
  assert.deepEqual(ids, ['t_free', 't_now'], '置いたタスクとタスクでない記録は含めない。記録中は含める');
  assert.equal(toHM(doneMinOf(day, DATE, at('11:30'), 't_placed')), '09:40');
  assert.equal(doneMinOf(day, DATE, at('11:30'), 't_now'), null, '記録中は撃破時刻なし');
});
