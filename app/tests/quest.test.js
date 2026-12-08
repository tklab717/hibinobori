// F01 クエスト登録のテスト
import { test, assert } from './harness.js';
import { createStore, createMemoryStorage } from '../js/core/store.js';
import * as config from '../js/core/config.js';
import {
  makeTask, addTask, updateTask, deleteTask, postponeTask, tasksOfDate, capInfo,
  needsCapConfirm, generateFromTemplates, setRepeat, deleteTemplate, repeatLabel,
} from '../js/features/quest/logic.js';

const NOW = new Date(2026, 11, 8, 9, 0); // 2026-12-08（火）
const DATE = '2026-12-08';
let seq = 0;
const idFn = (p) => `${p}_${++seq}`;
const opt = { now: NOW, config, idFn };
const fresh = () => createStore(createMemoryStorage());

test('F01: 登録すると一覧に入り、再読み込みしても残る', () => {
  const mem = createMemoryStorage();
  const store = createStore(mem);
  store.update((d) => { addTask(d, makeTask({ title: '  週報を書く ', weight: 'M', date: DATE }, opt)); });
  const again = createStore(mem);
  const list = tasksOfDate(again.get(), DATE);
  assert.equal(list.length, 1);
  assert.equal(list[0].title, '週報を書く');
  assert.equal(list[0].status, 'todo');
  assert.equal(list[0].kind, 'quest');
});

test('F01: 見積り未入力なら重さの既定値、重さ不正ならM', () => {
  const t = makeTask({ title: 'a', weight: 'L' }, opt);
  assert.equal(t.estimateMin, config.DEFAULT_ESTIMATE.L);
  assert.equal(t.date, DATE);
  assert.equal(makeTask({ title: 'b', weight: 'XL' }, opt).weight, 'M');
  assert.throws(() => makeTask({ title: '   ' }, opt));
});

test('F01: 回復クエストを登録できる', () => {
  const t = makeTask({ title: '昼寝', kind: 'recovery', recoveryKind: 'sleep', weight: 'S' }, opt);
  assert.equal(t.kind, 'recovery');
  assert.equal(t.recoveryKind, 'sleep');
  const u = makeTask({ title: '休む', kind: 'recovery' }, opt);
  assert.equal(u.recoveryKind, 'rest');
});

test('F01: 編集（タイトル・重さ・見積り）', () => {
  const store = fresh();
  let t;
  store.update((d) => { t = addTask(d, makeTask({ title: '旧', weight: 'S', date: DATE }, opt)); });
  store.update((d) => { updateTask(d, t.id, { title: '新', weight: 'L', estimateMin: 45, status: 'done' }, config); });
  const x = store.get().tasks[t.id];
  assert.equal(x.title, '新');
  assert.equal(x.weight, 'L');
  assert.equal(x.estimateMin, 45);
  assert.equal(x.status, 'todo', 'status は F01 からは変えない');
  store.update((d) => { updateTask(d, t.id, { title: '   ' }, config); });
  assert.equal(store.get().tasks[t.id].title, '新', '空タイトルは無視');
});

test('F01: 削除', () => {
  const store = fresh();
  let t;
  store.update((d) => { t = addTask(d, makeTask({ title: 'x', date: DATE }, opt)); });
  store.update((d) => { deleteTask(d, t.id); });
  assert.equal(store.get().tasks[t.id], undefined);
  assert.equal(tasksOfDate(store.get(), DATE).length, 0);
});

test('F01: 翌日へ回す', () => {
  const store = fresh();
  let t;
  store.update((d) => { t = addTask(d, makeTask({ title: 'x', date: DATE }, opt)); d.tasks[t.id].planned = true; d.tasks[t.id].plannedStart = '19:00'; });
  store.update((d) => { postponeTask(d, t.id, opt); });
  const x = store.get().tasks[t.id];
  assert.equal(x.date, '2026-12-09');
  assert.equal(x.planned, false);
  assert.equal(x.plannedStart, undefined);
  // 月末・年末をまたぐ
  store.update((d) => { d.tasks[t.id].date = '2026-12-31'; postponeTask(d, t.id, opt); });
  assert.equal(store.get().tasks[t.id].date, '2027-01-01');
});

test('F01: 上限（Lv1は3件、回復クエストは数えない）と確認', () => {
  const store = fresh();
  store.update((d) => {
    ['a', 'b', 'c'].forEach((title) => addTask(d, makeTask({ title, date: DATE }, opt)));
    addTask(d, makeTask({ title: '休憩', kind: 'recovery', date: DATE }, opt));
  });
  const info = capInfo(store.get(), DATE, config);
  assert.equal(info.cap, 3);
  assert.equal(info.count, 3);
  assert.ok(info.full);
  assert.ok(needsCapConfirm(store.get(), DATE, 'quest', config), '4件目は確認');
  assert.ok(!needsCapConfirm(store.get(), DATE, 'recovery', config), '回復は確認なし');
  store.update((d) => { d.player.level = 4; });
  assert.ok(!needsCapConfirm(store.get(), DATE, 'quest', config), 'Lv4 は4件まで');
});

test('F01: 定期タスクは何回生成しても重複しない', () => {
  const store = fresh();
  store.update((d) => {
    d.templates = [
      { id: 'tpl_daily', type: 'task', title: '日報', weight: 'S', days: [1, 2, 3, 4, 5] },
      { id: 'tpl_weekend', type: 'task', title: '掃除', weight: 'M', days: [0, 6] },
      { id: 'tpl_sleep', type: 'block', title: '睡眠', blockType: 'sleep', start: '23:00', end: '06:30', days: [0, 1, 2, 3, 4, 5, 6] },
    ];
  });
  let first, second;
  store.update((d) => { first = generateFromTemplates(d, DATE, opt); });
  store.update((d) => { second = generateFromTemplates(d, DATE, opt); });
  assert.equal(first.length, 1, '火曜は平日の日報だけ（block は対象外）');
  assert.equal(first[0].title, '日報');
  assert.equal(first[0].templateId, 'tpl_daily');
  assert.equal(second.length, 0, '2回目は生成しない');
  assert.equal(tasksOfDate(store.get(), DATE).length, 1);
  let sat;
  store.update((d) => { sat = generateFromTemplates(d, '2026-12-12', opt); });
  assert.deepEqual(sat.map((t) => t.title), ['掃除']);
});

test('F01: 定期タスクを削除・翌日へ回しても、その日に再生成されない', () => {
  const store = fresh();
  store.update((d) => { d.templates = [{ id: 'tpl_d', type: 'task', title: '日報', weight: 'S', days: [2] }]; });
  let t;
  store.update((d) => { [t] = generateFromTemplates(d, DATE, opt); });
  store.update((d) => { deleteTask(d, t.id); });
  let again;
  store.update((d) => { again = generateFromTemplates(d, DATE, opt); });
  assert.equal(again.length, 0, '削除後も再生成しない');
  assert.equal(tasksOfDate(store.get(), DATE).length, 0, '一覧からは消える');

  store.update((d) => { d.tasks = {}; [t] = generateFromTemplates(d, DATE, opt); });
  let res;
  store.update((d) => { res = postponeTask(d, t.id, opt); });
  store.update((d) => { again = generateFromTemplates(d, DATE, opt); });
  assert.equal(again.length, 0, '翌日へ回した後も再生成しない');
  assert.equal(res.moved.date, '2026-12-09');
  assert.equal(res.moved.templateId, undefined);
  assert.equal(tasksOfDate(store.get(), '2026-12-09').length, 1);
});

test('F01: くり返し設定でテンプレートができ、解除・削除できる', () => {
  const store = fresh();
  let t;
  store.update((d) => { t = addTask(d, makeTask({ title: '筋トレ', weight: 'M', date: DATE }, opt)); });
  store.update((d) => { setRepeat(d, t.id, [1, 3, 5], opt); });
  let s = store.get();
  assert.equal(s.templates.length, 1);
  assert.deepEqual(s.templates[0].days, [1, 3, 5]);
  assert.equal(s.tasks[t.id].templateId, s.templates[0].id);
  // 今日のぶんがあるので、今日は追加生成されない
  let gen;
  store.update((d) => { gen = generateFromTemplates(d, '2026-12-09', opt); }); // 水曜
  assert.equal(gen.length, 1);
  store.update((d) => { setRepeat(d, t.id, [], opt); });
  s = store.get();
  assert.equal(s.templates.length, 0);
  assert.equal(s.tasks[t.id].templateId, undefined);
  store.update((d) => { setRepeat(d, t.id, [0, 6], opt); });
  const tplId = store.get().templates[0].id;
  store.update((d) => { deleteTemplate(d, tplId); });
  assert.equal(store.get().templates.length, 0);
});

test('F01: くり返しの表示名', () => {
  assert.equal(repeatLabel([0, 1, 2, 3, 4, 5, 6]), '毎日');
  assert.equal(repeatLabel([5, 4, 3, 2, 1]), '平日');
  assert.equal(repeatLabel([6, 0]), '週末');
  assert.equal(repeatLabel([1, 3]), '月・水');
});

test('F01: 並び順は 戦闘中 → 未着手 → 撃破済み', () => {
  const store = fresh();
  store.update((d) => {
    addTask(d, { ...makeTask({ title: 'done', date: DATE }, opt), status: 'done' });
    addTask(d, makeTask({ title: 'todo', date: DATE }, opt));
    addTask(d, { ...makeTask({ title: 'act', date: DATE }, opt), status: 'active' });
    addTask(d, { ...makeTask({ title: 'skip', date: DATE }, opt), status: 'skipped' });
  });
  assert.deepEqual(tasksOfDate(store.get(), DATE).map((t) => t.title), ['act', 'todo', 'done']);
});
