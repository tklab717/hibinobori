// F11 ドットの声（音声のお知らせ）のテスト
import { test, assert } from './harness.js';
import { defaultState } from '../js/core/store.js';
import * as config from '../js/core/config.js';
import {
  spoken, cuesOf, dueCue, passedIds, createPicker, startLine, cueLine, defeatLine, askLine,
  speakableTitle, silentTask, voiceOn, chooseVoice, fill, elapsedOf,
} from '../js/features/voice/logic.js';
import { VOICE_LINES } from '../js/features/voice/lines.js';

const at = (h, m = 0, s = 0) => new Date(2026, 11, 9, h, m, s);
const first = () => 0;   // いつも最初のセリフを選ぶ
const sprint = (min, extra = {}) => ({ id: 't1', title: '資料づくり', kind: 'quest', status: 'active', targetMin: min, startedAt: at(9).toISOString(), ...extra });
const ids = (cues) => cues.map((c) => c.id);

test('F11: 耳で聞く長さ（秒・分・半・時間）', () => {
  assert.equal(spoken(40), '40秒');
  assert.equal(spoken(0), '1秒');
  assert.equal(spoken(60), '1分');
  assert.equal(spoken(12 * 60 + 35), '12分半');
  assert.equal(spoken(12 * 60 + 10), '12分');
  assert.equal(spoken(3600), '1時間');
  assert.equal(spoken(3900 + 40), '1時間5分半');
});

test('F11: 25分の討伐は「半分・あと5分・あと1分・時間だよ・延長」の順', () => {
  assert.deepEqual(ids(cuesOf(sprint(25), config)), ['half', 'left5', 'left1', 'end', 'over:5', 'over:15', 'over:30']);
});

test('F11: 短い目標では重なる知らせを省く（5分→あと1分と終了／2分ジャブ→終了だけ）', () => {
  assert.deepEqual(ids(cuesOf(sprint(5), config)).slice(0, 2), ['left1', 'end']);
  assert.deepEqual(ids(cuesOf(sprint(2), config)).slice(0, 1), ['end']);
  assert.ok(!ids(cuesOf(sprint(10), config)).includes('left5'), '10分では「あと5分」と「半分」が同時になるので省く');
});

test('F11: 修行60分は15分ごとの節目・目標5分前・達成・おかわり満タン', () => {
  const cues = cuesOf(sprint(60, { mode: 'stack' }), config);
  assert.deepEqual(ids(cues), ['mile:900', 'mile:1800', 'mile:2700', 'goal5', 'goal', 'cap']);
  assert.equal(cues.find((c) => c.id === 'cap').at, 5400);
});

test('F11: 休憩はあと1分と終了だけ。睡眠は声を出さない', () => {
  assert.deepEqual(ids(cuesOf(sprint(15, { kind: 'recovery', recoveryKind: 'rest' }), config)), ['left1', 'end']);
  const sleep = sprint(420, { kind: 'recovery', recoveryKind: 'sleep' });
  assert.ok(silentTask(sleep));
  assert.equal(cuesOf(sleep, config).length, 0);
});

test('F11: 過ぎた知らせは一番新しい1つだけ読み、古すぎたら読まない', () => {
  const cues = cuesOf(sprint(25), config);
  const sent = new Set();
  let r = dueCue(cues, 24 * 60 + 5, sent, 60);       // 画面に戻ったら「あと1分」を過ぎた直後
  assert.equal(r.cue.id, 'left1');
  assert.deepEqual(r.done, ['half', 'left5', 'left1']);
  r.done.forEach((id) => sent.add(id));
  assert.equal(dueCue(cues, 24 * 60 + 30, sent, 60).cue, null, '同じ知らせを二度読まない');
  r = dueCue(cues, 27 * 60, sent, 60);                // 終了から2分後に戻った
  assert.equal(r.cue, null, '古い「時間だよ」は読まない');
  assert.deepEqual(r.done, ['end']);
});

test('F11: 起動・再開の直後は、もう過ぎた知らせを読んだ扱いにする', () => {
  assert.deepEqual(passedIds(cuesOf(sprint(25), config), 21 * 60), ['half', 'left5']);
});

test('F11: START のひとこと（名前入り・ジャブ・修行・再開・休憩）', () => {
  const pick = createPicker(first);
  const noSpice = () => 0.9;
  assert.equal(startLine(sprint(25), { hour: 14, config, pick, rnd: noSpice }), '資料づくり、25分で倒そう。いくよ！');
  assert.ok(startLine(sprint(2), { hour: 14, config, pick, rnd: noSpice }).includes('2分'));
  assert.ok(startLine(sprint(60, { mode: 'stack' }), { hour: 14, config, pick, rnd: noSpice }).includes('60分'));
  assert.ok(startLine(sprint(25), { resumed: true, elapsedSec: 600, hour: 14, config, pick, rnd: noSpice }).includes('15分'));
  assert.ok(startLine(sprint(10, { kind: 'recovery', recoveryKind: 'rest' }), { hour: 14, config, pick, rnd: noSpice }).includes('休憩10分'));
});

test('F11: 朝と夜はときどき時間帯のひとことが付く', () => {
  const pick = createPicker(first);
  assert.ok(startLine(sprint(25), { hour: 7, config, pick, rnd: () => 0.1 }).startsWith('おはよう。'));
  assert.ok(startLine(sprint(25), { hour: 23, config, pick: createPicker(first), rnd: () => 0.1 }).startsWith('夜おそくまで'));
});

test('F11: 長い・記号だらけのクエスト名は読まない', () => {
  assert.equal(speakableTitle('メール返信'), 'メール返信');
  assert.equal(speakableTitle('四半期レビュー資料の最終チェックと関係者への送付'), '');
});

test('F11: 時刻の知らせのセリフに残り時間・経過が入る', () => {
  const pick = createPicker(first);
  const t = sprint(25);
  assert.equal(cueLine({ kind: 'half', at: 750 }, t, 750, pick), '半分きたよ。残り12分半、いいペース');
  assert.ok(cueLine({ kind: 'over', overMin: 5 }, t, 1800, pick).includes('延長5分'));
  assert.ok(cueLine({ kind: 'mile', at: 1800 }, sprint(60, { mode: 'stack' }), 1800, pick).includes('30分'));
});

test('F11: 撃破のセリフ（時間内・コンボ・修行・回復）', () => {
  const pick = createPicker(first);
  assert.equal(defeatLine({ task: sprint(25), inTime: true, combo: 1 }, pick), '時間内に撃破！さすがだね');
  assert.ok(defeatLine({ task: sprint(25), inTime: false, combo: 3 }, pick).includes('3コンボ'));
  assert.ok(defeatLine({ task: sprint(60, { mode: 'stack' }), mode: 'stack', inTime: false, stackedMin: 40, combo: 0 }, pick).includes('40分'));
  assert.ok(defeatLine({ task: sprint(10, { kind: 'recovery', recoveryKind: 'rest' }), combo: 0 }, pick).includes('回復'));
});

test('F11: 「残り」をタップしたときの答え', () => {
  const pick = createPicker(first);
  const s = defaultState();
  assert.ok(askLine(s, at(9, 10), pick).includes('出撃してない'));
  s.tasks.t1 = sprint(25);
  assert.equal(askLine(s, at(9, 10), pick), '残り15分だよ');
  assert.ok(askLine(s, at(9, 32), pick).includes('延長7分'));
  s.tasks.t1 = sprint(60, { mode: 'stack' });
  assert.ok(askLine(s, at(9, 20), pick).includes('20分') && askLine(s, at(9, 20), pick).includes('40分'));
});

test('F11: 中断していた分も経過に入る', () => {
  assert.equal(elapsedOf(sprint(25, { pausedSec: 300 }), at(9, 1)), 360);
});

test('F11: 同じ場面で直前と同じセリフを続けない', () => {
  const pick = createPicker(first);
  const a = pick('left1'), b = pick('left1');
  assert.ok(a !== b);
});

test('F11: 声の設定は未設定ならON。OFFにできる', () => {
  assert.ok(voiceOn({}));
  assert.ok(voiceOn(undefined));
  assert.ok(!voiceOn({ voice: false }));
});

test('F11: 日本語の声を選ぶ（高品質版を優先、なければ null）', () => {
  assert.equal(chooseVoice([{ name: 'Samantha', lang: 'en-US' }]), null);
  const v = chooseVoice([{ name: 'Kyoko', lang: 'ja-JP' }, { name: 'Kyoko (拡張)', lang: 'ja-JP' }, { name: 'Daniel', lang: 'en-GB' }]);
  assert.equal(v.name, 'Kyoko (拡張)');
});

test('F11: セリフは責めない言葉を使わない・差し込みが残らない', () => {
  const NG = ['遅い', 'ダメ', 'サボ', '失敗', 'まだ終わらない', '急げ'];
  for (const [scene, list] of Object.entries(VOICE_LINES)) {
    for (const line of list) {
      NG.forEach((w) => assert.ok(!line.includes(w), `${scene}: 「${w}」を含む`));
      const filled = fill(line, { m: 25, r: '3分', e: '10分', n: 2, level: 3, title: 'x' });
      assert.ok(!/\{\w+\}/.test(filled), `${scene}: 差し込み漏れ`);
    }
  }
});
