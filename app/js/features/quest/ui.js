// F01 クエスト登録：画面部品
// F03（1日マップ）からは mountQuestPanel(el, { date }) を呼んで埋め込む。
import {
  makeTask, tasksOfDate, capInfo, needsCapConfirm, addTask, updateTask, deleteTask,
  postponeTask, setRepeat, deleteTemplate, repeatLabel, suggestStack, isStack, matchSkill,
  RECOVERY_KINDS, RECOVERY_LABEL, WEEKDAY_LABEL,
} from './logic.js';

let ctx = null;
export function setContext(c) { ctx = c; }

const WEIGHT_HINT = { S: 'すぐ終わる', M: 'ふつう', L: '重め' };
const RECOVERY_ICON = { rest: '☕', sleep: '🌙', meal: '🍙' };

// クエストパネルを el の中に作る。戻り値は解除関数（画面を離れるときに呼ぶ）
export function mountQuestPanel(el, { date } = {}) {
  if (!ctx) throw new Error('quest: init 前に mountQuestPanel が呼ばれました');
  const { store, bus, time, config, ui } = ctx;
  const { h } = ui;
  const day = () => date || time.dateKey();

  // 入力中の状態（保存しない）
  // mode: 'sprint'（討伐）/'stack'（修行）。auto＝タイトルからの自動提案で修行にしている。touched＝手で切り替えた（以後は提案しない）
  const draft = { weight: 'M', kind: 'quest', recoveryKind: 'rest', mode: 'sprint', stackMin: config.STACK_NEW_DEFAULT_MIN, auto: false, touched: false, skillId: null, skillAuto: false, skillTouched: false };
  let editingId = null;
  let pendingTitle = null; // 上限確認待ちのタイトル

  const root = h('section', { class: 'qp' });
  const head = h('div', { class: 'qp-head' });
  const form = h('form', { class: 'qp-form', autocomplete: 'off' });
  const confirmBar = h('div', { class: 'qp-confirm', hidden: true });
  const list = h('div', { class: 'qp-list' });
  const tplBox = h('details', { class: 'qp-tpl' });
  root.append(head, form, confirmBar, list, tplBox);
  el.appendChild(root);

  // ---------- 入力フォーム ----------
  const input = h('input', {
    class: 'qp-input', type: 'text', enterkeyhint: 'done', maxlength: '60',
    placeholder: 'クエストを入力して Enter', 'aria-label': 'クエスト名',
  });
  const addBtn = h('button', { class: 'qp-add', type: 'submit', 'aria-label': '追加' }, '＋');
  const chips = h('div', { class: 'qp-chips' });
  form.append(h('div', { class: 'qp-row' }, input, addBtn), chips);

  // タイトルから修行型を提案（勝手に確定はしない。入力欄の下に「自動提案」と出し、ワンタップで外せる）
  input.addEventListener('input', () => {
    const before = JSON.stringify(draft);
    syncSkill();
    if (!draft.touched && draft.kind !== 'recovery' && !draft.skillAuto) {
      const sg = suggestStack(input.value, config);
      if (sg) Object.assign(draft, { mode: 'stack', stackMin: sg.targetMin, auto: true });
      else if (draft.auto) Object.assign(draft, { mode: 'sprint', auto: false });
    }
    if (JSON.stringify(draft) !== before) renderChips();
  });

  // F12：タイトルに修行の項目名があれば自動で選ぶ（手で選んだ／外したら以後は触らない）
  function syncSkill() {
    if (draft.skillTouched) return;
    const k = matchSkill(input.value, store.get().skills);
    if (k) {
      const changed = draft.skillId !== k.id;
      Object.assign(draft, { skillId: k.id, skillAuto: true });
      if (changed && draft.kind !== 'recovery' && !draft.touched) Object.assign(draft, { mode: 'stack', stackMin: k.defaultMin || draft.stackMin, auto: true });
    } else if (draft.skillAuto) Object.assign(draft, { skillId: null, skillAuto: false }); // 修行の型は下の提案ロジックが決め直す
  }

  // F12：修行の項目チップ（項目があるときだけ）
  function skillChips() {
    const skills = Object.values(store.get().skills || {}).filter((k) => !k.archived)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (!skills.length) return null;
    return h('div', { class: 'qp-skills', role: 'radiogroup', 'aria-label': '修行の項目' },
      skills.map((k) => {
        const on = draft.skillId === k.id;
        return h('button', {
          type: 'button', class: `qp-skill c-${k.color}` + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on),
          onclick: () => {
            draft.skillTouched = true; draft.skillAuto = false;
            draft.skillId = on ? null : k.id;
            if (!on && k.defaultMin) { draft.stackMin = k.defaultMin; draft.touched = true; draft.auto = false; }
            renderChips(); input.focus();
          },
        }, on && draft.skillAuto ? [k.name, h('small', { class: 'qp-auto' }, '自動 ✕')] : k.name);
      }));
  }

  function renderChips() {
    chips.innerHTML = '';
    const stackOn = draft.mode === 'stack' && draft.kind !== 'recovery';
    const stackBtn = draft.kind === 'recovery' ? null : h('button', {
      type: 'button', class: 'qp-stk' + (stackOn ? ' on' : ''), 'aria-pressed': String(stackOn),
      title: '時間を積み上げるクエスト（勉強・練習など）',
      onclick: () => { draft.mode = stackOn ? 'sprint' : 'stack'; draft.auto = false; draft.touched = true; renderChips(); input.focus(); },
    }, '⏳ 修行', stackOn && draft.auto ? h('small', { class: 'qp-auto' }, '自動提案 ✕') : null);
    if (stackOn) {
      chips.append(stackBtn, h('div', { class: 'qp-seg qp-seg-stk', role: 'radiogroup', 'aria-label': '積み上げ目標' },
        config.STACK_CHOICES.map((m) => h('button', {
          type: 'button', class: 'qp-sm' + (draft.stackMin === m ? ' on' : ''), role: 'radio', 'aria-checked': String(draft.stackMin === m),
          onclick: () => { draft.stackMin = m; draft.touched = true; draft.auto = false; renderChips(); input.focus(); },
        }, `${m}分`))),
      skillChips(),
      h('div', { class: 'qp-stk-hint muted' }, '積んだ時間が増えていく修行。目標前に終えても積んだぶんのごほうび'));
      return;
    }
    const weightSeg = h('div', { class: 'qp-seg', role: 'radiogroup', 'aria-label': '重さ' },
      config.WEIGHTS.map((w) => h('button', {
        type: 'button', class: `qp-w w-${w}` + (draft.weight === w ? ' on' : ''),
        role: 'radio', 'aria-checked': String(draft.weight === w), title: WEIGHT_HINT[w],
        onclick: () => { draft.weight = w; renderChips(); input.focus(); },
      }, w)));
    const recBtn = h('button', {
      type: 'button', class: 'qp-rec' + (draft.kind === 'recovery' ? ' on' : ''),
      'aria-pressed': String(draft.kind === 'recovery'),
      onclick: () => {
        draft.kind = draft.kind === 'recovery' ? 'quest' : 'recovery';
        if (draft.kind === 'recovery') Object.assign(draft, { weight: 'S', mode: 'sprint', auto: false });
        renderChips(); input.focus();
      },
    }, '🔋 回復');
    chips.append(weightSeg, recBtn);
    if (stackBtn) chips.append(stackBtn);
    if (draft.kind === 'recovery') {
      chips.append(h('div', { class: 'qp-seg qp-seg-rec' },
        RECOVERY_KINDS.map((k) => h('button', {
          type: 'button', class: 'qp-rk' + (draft.recoveryKind === k ? ' on' : ''),
          onclick: () => {
            draft.recoveryKind = k;
            if (!input.value.trim()) input.value = RECOVERY_LABEL[k];
            renderChips(); input.focus();
          },
        }, `${RECOVERY_ICON[k]} ${RECOVERY_LABEL[k]}`))));
    }
  }

  function commitAdd(title, { force = false } = {}) {
    const s = store.get();
    if (!force && needsCapConfirm(s, day(), draft.kind, config)) {
      pendingTitle = title;
      renderConfirm();
      return;
    }
    let created;
    store.update((d) => {
      const stack = draft.mode === 'stack' && draft.kind !== 'recovery';
      created = addTask(d, makeTask({
        title, weight: draft.weight, kind: draft.kind, recoveryKind: draft.recoveryKind, date: day(),
        ...(stack ? { mode: 'stack', estimateMin: draft.stackMin, skillId: draft.skillId || undefined } : {}),
      }, { now: time.now(), config }));
    });
    pendingTitle = null;
    renderConfirm();
    input.value = '';
    // 次の入力は初期値（M・通常クエスト）から
    Object.assign(draft, { weight: 'M', kind: 'quest', mode: 'sprint', auto: false, touched: false, skillId: null, skillAuto: false, skillTouched: false });
    renderChips();
    ui.vibrate(15);
    bus.emit('task:created', { task: created });
    // 新しい行を一瞬光らせる
    requestAnimationFrame(() => list.querySelector(`[data-id="${created.id}"]`)?.classList.add('qp-new'));
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = input.value.trim();
    if (!title) { input.focus(); return; }
    commitAdd(title);
  });

  // ---------- 上限の確認 ----------
  function renderConfirm() {
    confirmBar.innerHTML = '';
    confirmBar.hidden = !pendingTitle;
    if (!pendingTitle) return;
    const { cap } = capInfo(store.get(), day(), config);
    confirmBar.append(
      h('p', {}, `今日の上限 ${cap} 件に達しています。`, h('br'), h('small', { class: 'muted' }, '上限はレベルで広がります。それでも追加しますか？')),
      h('div', { class: 'qp-confirm-btns' },
        h('button', { type: 'button', class: 'btn', onclick: () => { pendingTitle = null; renderConfirm(); input.focus(); } }, 'やめる'),
        h('button', { type: 'button', class: 'btn qp-force', onclick: () => commitAdd(pendingTitle, { force: true }) }, '追加する')),
    );
  }

  // ---------- 見出し（件数と上限） ----------
  function renderHead(s) {
    const { cap, count } = capInfo(s, day(), config);
    const all = tasksOfDate(s, day());
    const done = all.filter((t) => t.status === 'done').length;
    const pips = h('div', { class: 'qp-pips', 'aria-label': `上限 ${cap} 件中 ${count} 件` },
      Array.from({ length: Math.max(cap, count) }, (_, i) => h('span', {
        class: 'pip' + (i < count ? ' fill' : '') + (i >= cap ? ' over' : ''),
      })));
    head.innerHTML = '';
    head.append(
      h('div', {},
        h('h2', { class: 'qp-title' }, day() === time.dateKey() ? '今日のクエスト' : `${day()} のクエスト`),
        h('div', { class: 'qp-sub muted' }, `撃破 `, h('b', { class: 'num' }, done), ` / ${all.length}`)),
      h('div', { class: 'qp-capbox' }, pips, h('div', { class: 'qp-cap num' }, `${count}`, h('small', {}, ` / ${cap}`))),
    );
  }

  // ---------- 一覧 ----------
  function row(t) {
    const isEdit = editingId === t.id;
    const badge = t.kind === 'recovery'
      ? h('span', { class: 'qp-badge rec' }, RECOVERY_ICON[t.recoveryKind] || '🔋')
      : isStack(t) ? h('span', { class: 'qp-badge stk', title: '修行' }, '⏳')
      : h('span', { class: `qp-badge w-${t.weight}` }, t.weight);
    const meta = [];
    if (t.status === 'active') meta.push(h('span', { class: 'qp-tag act' }, '⚔ 戦闘中'));
    if (t.plannedStart) meta.push(h('span', { class: 'qp-tag' }, `🕒 ${t.plannedStart}`));
    if (isStack(t)) meta.push(h('span', { class: 'qp-tag stk' }, `⏳ 目標${t.estimateMin}分`));
    else meta.push(h('span', { class: 'qp-tag' }, `${t.estimateMin || config.DEFAULT_ESTIMATE[t.weight]}分`));
    if (t.status === 'done' && isStack(t) && t.stackedMin != null) meta.push(h('span', { class: 'qp-tag' }, `${t.stackedMin}分 積んだ`));
    const tpl = t.templateId && store.get().templates.find((x) => x.id === t.templateId);
    if (tpl) meta.push(h('span', { class: 'qp-tag' }, `↻ ${repeatLabel(tpl.days)}`));

    const r = h('div', { class: `qp-item st-${t.status}` + (isEdit ? ' editing' : ''), 'data-id': t.id },
      h('button', {
        class: 'qp-main', type: 'button', 'aria-expanded': String(isEdit),
        onclick: () => { if (t.status === 'done') return; editingId = isEdit ? null : t.id; renderList(store.get()); },
      },
        t.status === 'done' ? h('span', { class: 'qp-badge done' }, '✓') : badge,
        h('span', { class: 'qp-body' }, h('span', { class: 'qp-name' }, t.title), h('span', { class: 'qp-meta' }, meta)),
        t.status === 'done' ? null : h('span', { class: 'qp-more', 'aria-hidden': 'true' }, isEdit ? '▴' : '⋯')),
    );
    if (isEdit) r.appendChild(editor(t, tpl));
    return r;
  }

  function editor(t, tpl) {
    const emitUpdated = () => bus.emit('task:updated', { task: store.get().tasks[t.id] });
    const patch = (p) => { store.update((d) => { updateTask(d, t.id, p, config); if (d.tasks[t.id]?.templateId) syncTemplate(d, t.id); }); emitUpdated(); };
    const title = h('input', { class: 'qp-edit-title', type: 'text', value: t.title, maxlength: '60', 'aria-label': 'タイトル' });
    const saveTitle = () => { if (title.value.trim() && title.value.trim() !== t.title) patch({ title: title.value }); };
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
    title.addEventListener('blur', saveTitle);

    const stack = isStack(t);
    const est = t.estimateMin || config.DEFAULT_ESTIMATE[t.weight];
    const estChoices = [...new Set([...(stack ? config.STACK_CHOICES : config.TARGET_CHOICES), est])].sort((a, b) => a - b);
    const days = tpl ? tpl.days : [];

    return h('div', { class: 'qp-editor' },
      title,
      t.kind === 'recovery' ? null : h('div', { class: 'qp-erow' }, h('span', { class: 'qp-elabel' }, '型'),
        h('div', { class: 'qp-seg' },
          h('button', { type: 'button', class: !stack ? 'on' : '', onclick: () => { if (stack) patch({ mode: 'sprint' }); } }, '⚔ 討伐'),
          h('button', { type: 'button', class: 'qp-sm' + (stack ? ' on' : ''), onclick: () => { if (!stack) patch({ mode: 'stack' }); } }, '⏳ 修行'))),
      stack
        ? h('div', { class: 'qp-erow' }, h('span', { class: 'qp-elabel' }, '重さ'), h('span', { class: 'qp-stk-hint muted' }, '積んだ時間で決まる（〜20分 S・〜50分 M・それ以上 L）'))
        : h('div', { class: 'qp-erow' }, h('span', { class: 'qp-elabel' }, '重さ'),
          h('div', { class: 'qp-seg' }, config.WEIGHTS.map((w) => h('button', {
            type: 'button', class: `qp-w w-${w}` + (t.weight === w ? ' on' : ''), onclick: () => patch({ weight: w }),
          }, w)))),
      h('div', { class: 'qp-erow' }, h('span', { class: 'qp-elabel' }, stack ? '目標' : '見積り'),
        h('div', { class: 'qp-seg qp-wrap' }, estChoices.map((m) => h('button', {
          type: 'button', class: 'qp-est' + (m === est ? ' on' : ''), onclick: () => patch({ estimateMin: m }),
        }, `${m}分`)))),
      h('div', { class: 'qp-erow' }, h('span', { class: 'qp-elabel' }, 'くり返し'),
        h('div', { class: 'qp-seg qp-days' }, WEEKDAY_LABEL.map((lbl, i) => h('button', {
          type: 'button', class: 'qp-day' + (days.includes(i) ? ' on' : ''),
          onclick: () => {
            const next = days.includes(i) ? days.filter((x) => x !== i) : [...days, i];
            store.update((d) => { setRepeat(d, t.id, next); });
            emitUpdated();
          },
        }, lbl)))),
      h('div', { class: 'qp-eactions' },
        h('button', { type: 'button', class: 'btn qp-del', onclick: () => {
          let res; store.update((d) => { res = deleteTask(d, t.id); });
          editingId = null; ui.toast('削除しました');
          if (res.skipped) bus.emit('task:updated', { task: res.skipped }); else bus.emit('task:deleted', { taskId: t.id });
        } }, '削除'),
        h('button', { type: 'button', class: 'btn', onclick: () => {
          let res; store.update((d) => { res = postponeTask(d, t.id, { now: time.now() }); });
          editingId = null;
          if (!res) return;
          ui.toast('明日へ回しました');
          if (res.skipped) { bus.emit('task:updated', { task: res.skipped }); bus.emit('task:created', { task: res.moved }); }
          else bus.emit('task:updated', { task: res.moved });
        } }, '明日へ →'),
        h('button', { type: 'button', class: 'btn qp-close', onclick: () => { editingId = null; renderList(store.get()); } }, '閉じる')),
    );
  }

  function renderList(s) {
    const all = tasksOfDate(s, day());
    const open = all.filter((t) => t.status !== 'done');
    const done = all.filter((t) => t.status === 'done');
    if (editingId && !open.some((t) => t.id === editingId)) editingId = null;
    list.innerHTML = '';
    if (!all.length) {
      list.append(h('div', { class: 'qp-empty' }, h('b', {}, 'まだクエストがありません'), h('span', {}, 'まず1体、気軽に登録しよう')));
    }
    open.forEach((t) => list.append(row(t)));
    if (done.length) {
      list.append(h('div', { class: 'section-title' }, `撃破済み ${done.length}`));
      done.forEach((t) => list.append(row(t)));
    }
  }

  // ---------- くり返しタスク一覧 ----------
  function renderTemplates(s) {
    const tpls = (s.templates || []).filter((x) => x.type === 'task');
    const wasOpen = tplBox.open;
    tplBox.innerHTML = '';
    tplBox.hidden = !tpls.length;
    tplBox.open = wasOpen;
    tplBox.append(h('summary', {}, `↻ くり返しクエスト ${tpls.length}`));
    tpls.forEach((tpl) => tplBox.append(h('div', { class: 'qp-tpl-row' },
      h('span', { class: `qp-badge w-${tpl.weight || 'S'}` + (tpl.mode === 'stack' ? ' stk' : '') }, tpl.kind === 'recovery' ? (RECOVERY_ICON[tpl.recoveryKind] || '🔋') : tpl.mode === 'stack' ? '⏳' : (tpl.weight || 'S')),
      h('span', { class: 'qp-body' }, h('span', { class: 'qp-name' }, tpl.title), h('span', { class: 'qp-meta' }, h('span', { class: 'qp-tag' }, repeatLabel(tpl.days)))),
      h('button', { type: 'button', class: 'qp-x', 'aria-label': `${tpl.title} のくり返しをやめる`, onclick: () => {
        store.update((d) => { deleteTemplate(d, tpl.id); });
        ui.toast('くり返しをやめました');
      } }, '×'))));
  }

  function renderAll(s = store.get()) { renderHead(s); renderList(s); renderTemplates(s); }

  renderChips();
  renderAll();
  const off = store.subscribe(renderAll);
  return () => { off(); root.remove(); };
}

// テンプレートに紐づくタスクを編集したら、テンプレート側も合わせる
function syncTemplate(d, taskId) {
  const t = d.tasks[taskId];
  const tpl = d.templates.find((x) => x.id === t.templateId);
  if (!tpl) return;
  Object.assign(tpl, { title: t.title, weight: t.weight, estimateMin: t.estimateMin });
  if (t.mode === 'stack') tpl.mode = 'stack'; else delete tpl.mode;
}
