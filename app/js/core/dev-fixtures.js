// 開発用のサンプルデータ。他の機能が未完成でも画面やロジックを試せるようにする。
// 使い方（ブラウザのコンソール）:
//   const m = await import('./js/core/dev-fixtures.js'); m.loadSample(window.hibinobori.store)
import { id } from './store.js';
import { dateKey, weekKey, now } from './time.js';

export function sampleTasks(date = dateKey()) {
  const mk = (title, weight, extra = {}) => ({
    id: id('t'), title, weight, kind: 'quest', date, status: 'todo', planned: false,
    createdAt: now().toISOString(), ...extra,
  });
  return [
    mk('メール返信', 'S', { status: 'done', doneAt: now().toISOString(), inTime: true }),
    mk('資料レビュー', 'M', { planned: true, plannedStart: '10:00', estimateMin: 25 }),
    mk('週報を書く', 'M', { estimateMin: 15 }),
    mk('企画書のたたき台', 'L', { estimateMin: 50 }),
    mk('休憩（散歩）', 'S', { kind: 'recovery', recoveryKind: 'rest' }),
  ];
}

export function sampleTemplates() {
  return [
    { id: 'tpl_sleep', type: 'block', title: '睡眠', blockType: 'sleep', start: '23:00', end: '06:30', days: [0,1,2,3,4,5,6] },
    { id: 'tpl_commute_am', type: 'block', title: '通勤', blockType: 'commute', start: '07:30', end: '08:30', days: [1,2,3,4,5] },
    { id: 'tpl_lunch', type: 'block', title: '昼食', blockType: 'meal', start: '12:00', end: '13:00', days: [0,1,2,3,4,5,6] },
    { id: 'tpl_commute_pm', type: 'block', title: '通勤', blockType: 'commute', start: '18:00', end: '19:00', days: [1,2,3,4,5] },
    { id: 'tpl_daily', type: 'task', title: '日報', weight: 'S', days: [1,2,3,4,5] },
  ];
}

export function loadSample(store) {
  store.update((s) => {
    sampleTasks().forEach((t) => { s.tasks[t.id] = t; });
    s.templates = sampleTemplates();
    s.player.xp = 180; s.player.level = 2;
    s.weeks[weekKey()] = { weekKey: weekKey(), mountainId: 'takao', targetPoints: 10, points: 4, campsReached: 2, summitedAt: null, recoveryPoints: 0 };
    s.mountains.currentId = 'takao';
  });
}
