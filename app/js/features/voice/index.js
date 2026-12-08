// F11 ドットの声（音声のお知らせ）
// 仕様: docs/features/F11-voice.md
// クエスト中、残り時間の節目をドットが声で知らせる。左下の「🔊 残り」をタップすると今の時間を答える。
// iPhone では、ヒビノボリが画面に出ている間だけ話せる（別のアプリに切り替えると OS に止められる）。
// 他の機能とは bus のイベントと store だけでつながる。
import {
  activeOf, elapsedOf, silentTask, voiceOn, cuesOf, dueCue, passedIds, createPicker,
  startLine, cueLine, defeatLine, askLine, BUBBLE_KINDS, MOOD_OF, chooseVoice,
} from './logic.js';

function loadCss() {
  if (document.querySelector('link[data-feature="voice"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./voice.css', import.meta.url).href;
  link.dataset.feature = 'voice';
  document.head.appendChild(link);
}

// 端末の読み上げ（Web Speech API）。外部ファイル・ネット不要
function createSpeaker(config, enabled) {
  const synth = window.speechSynthesis;
  const supported = !!synth && typeof window.SpeechSynthesisUtterance === 'function';
  let voice = null;
  let unlocked = false;
  const alive = new Set();   // iOS で読み上げ途中に回収されないよう参照を持っておく

  function loadVoice() { try { voice = chooseVoice(synth.getVoices()); } catch {} }
  if (supported) {
    loadVoice();
    synth.addEventListener?.('voiceschanged', loadVoice);
  }

  function utter(text, volume = 1) {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    if (voice) u.voice = voice;
    u.rate = config.VOICE_RATE;
    u.pitch = config.VOICE_PITCH;   // 小さな球体ロボットらしく少し高め
    u.volume = volume;
    alive.add(u);
    u.onend = u.onerror = () => alive.delete(u);
    return u;
  }

  // iOS は「タップの中で一度話す」までは声が出ないので、最初のタップで無音を流しておく
  function unlock() {
    if (!supported || unlocked) return;
    unlocked = true;
    try { synth.speak(utter(' ', 0)); } catch {}
  }

  function say(text, { interrupt = false } = {}) {
    if (!supported || !text || !enabled()) return false;
    if (document.visibilityState !== 'visible') return false;
    try {
      if (synth.paused) synth.resume();
      const u = utter(text);
      // Safari は cancel 直後の speak を落とすことがあるので、話している最中だけ少し待つ
      if (interrupt && (synth.speaking || synth.pending)) {
        synth.cancel();
        setTimeout(() => { try { synth.speak(u); } catch {} }, 80);
      } else synth.speak(u);
      return true;
    } catch { return false; }
  }

  function stop() { try { supported && synth.cancel(); } catch {} }

  return { supported, say, unlock, stop };
}

export function init(ctx) {
  const { store, bus, time, config, ui } = ctx;
  const { h } = ui;
  loadCss();

  const enabled = () => voiceOn(store.get().settings);
  const speaker = createSpeaker(config, enabled);
  const pick = createPicker();
  document.addEventListener('pointerdown', speaker.unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') speaker.stop(); });

  // ---------- 時刻の知らせ（毎秒チェック） ----------
  // 読んだ知らせ：キーは「敵ID:目標分」（延長で目標が変わったら、新しい目標で数え直す）
  const sentMap = new Map();
  const keyOf = (t) => `${t.id}:${t.targetMin}`;
  function sentFor(t, elapsed, cues) {
    const k = keyOf(t);
    if (!sentMap.has(k)) sentMap.set(k, new Set(passedIds(cues, elapsed)));   // 起動・再開の直後は済んだ分を出し直さない
    return sentMap.get(k);
  }
  function forget(taskId) {
    for (const k of [...sentMap.keys()]) if (k.startsWith(`${taskId}:`)) sentMap.delete(k);
  }

  function check() {
    const t = activeOf(store.get());
    if (!t || silentTask(t)) return;
    const elapsed = elapsedOf(t, time.now());
    const cues = cuesOf(t, config);
    const sent = sentFor(t, elapsed, cues);
    const { cue, done } = dueCue(cues, elapsed, sent, config.VOICE_STALE_SEC);
    done.forEach((id) => sent.add(id));
    if (!cue || !enabled()) return;
    const text = cueLine(cue, t, elapsed, pick);
    speaker.say(text);
    if (BUBBLE_KINDS.has(cue.kind)) bus.emit('dot:say', { text, mood: MOOD_OF[cue.kind] || 'normal' });
  }
  setInterval(check, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  bus.on('app:ready', () => { const t = activeOf(store.get()); if (t) sentFor(t, elapsedOf(t, time.now()), cuesOf(t, config)); });

  // ---------- 出来事に合わせたひとこと ----------
  bus.on('task:started', ({ task, resumed }) => {
    if (!task) return;
    forget(task.id);
    if (silentTask(task)) return;
    const elapsed = elapsedOf(task, time.now());
    sentFor(task, elapsed, cuesOf(task, config));
    speaker.say(startLine(task, { resumed, elapsedSec: elapsed, hour: time.now().getHours(), config, pick }), { interrupt: true });
  });
  bus.on('task:defeated', (p) => {
    if (p?.task) forget(p.task.id);
    if (silentTask(p?.task)) return;
    speaker.say(defeatLine(p, pick), { interrupt: true });
  });
  bus.on('level:up', ({ level }) => speaker.say(pick('levelup', { level })));
  bus.on('task:paused', ({ task }) => { if (!silentTask(task)) speaker.say(pick('pause'), { interrupt: true }); });
  bus.on('task:retreated', ({ task }) => { if (task) forget(task.id); if (!silentTask(task)) speaker.say(pick('retreat'), { interrupt: true }); });
  bus.on('settings:changed', ({ key, value }) => {
    if (key !== 'voice') return;
    if (value) { speaker.unlock(); speaker.say(pick('hello'), { interrupt: true }); }
    else speaker.stop();
  });

  // ---------- 左下の「🔊 残り」ボタン：タップで今の時間を答える ----------
  const btn = h('button', { type: 'button', class: 'vc-ask', 'aria-label': '残り時間をドットに聞く', hidden: true },
    h('span', { class: 'vc-ask-icon', 'aria-hidden': 'true' }, '🔊'), h('span', {}, '残り'));
  btn.addEventListener('click', () => {
    const text = askLine(store.get(), time.now(), pick);
    btn.classList.remove('talking'); void btn.offsetWidth; btn.classList.add('talking');
    if (!speaker.say(text, { interrupt: true })) ui.toast(text);   // 声が出せない端末では文字で
    bus.emit('dot:say', { text, mood: 'guide' });
  });
  document.getElementById('overlay')?.appendChild(btn);
  function syncButton() {
    const t = activeOf(store.get());
    btn.hidden = !(enabled() && t && !silentTask(t));
  }
  store.subscribe(syncButton);
  bus.on('app:ready', syncButton);
}
