// F12 修行の項目：画面（一覧・詳細・登録/編集シート）
import {
  skillList, makeSkill, addSkill, updateSkill, moveSkill, archiveSkill, deleteSkill,
  stackRecords, weekSummary, skillStats, findResumable, makeSkillTask,
  fmtMin, fmtHours, relDay, heatLevel,
} from './logic.js';
import { growCard } from './grow.js';

const SVG = 'http://www.w3.org/2000/svg';
const COLOR_LABEL = { cyan: 'シアン', violet: 'バイオレット', gold: 'ゴールド', hot: 'ローズ', ok: 'グリーン', warn: 'オレンジ' };
const WD = ['月', '火', '水', '木', '金', '土', '日'];

function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVG, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
}

// 週の目標のリング（0〜1）
function ring(ratio, label) {
  const svg = svgEl('svg', { viewBox: '0 0 44 44', class: 'sk-ring', 'aria-hidden': 'true' });
  const r = 18, c = 2 * Math.PI * r;
  svg.append(
    svgEl('circle', { cx: 22, cy: 22, r, class: 'sk-ring-bg' }),
    svgEl('circle', { cx: 22, cy: 22, r, class: 'sk-ring-fg' + (ratio >= 1 ? ' full' : ''), 'stroke-dasharray': `${(Math.min(1, ratio) * c).toFixed(1)} ${c.toFixed(1)}`, transform: 'rotate(-90 22 22)' }),
  );
  const t = svgEl('text', { x: 22, y: 26, 'text-anchor': 'middle', class: 'sk-ring-t' });
  t.textContent = label;
  svg.append(t);
  return svg;
}

export function renderSkills(el, ctx) {
  const { store, bus, time, config, ui } = ctx;
  const { h } = ui;
  const root = h('section', { class: 'sk' });
  el.appendChild(root);

  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const detailId = q.get('id');
  let sheetOpen = false;
  let greeted = false;
  let grown = false; // 積み上がりの動きは画面を開いたときの1回だけ

  const active = (s) => Object.values(s.tasks || {}).find((t) => t.status === 'active') || null;

  // ---------- ワンタップで修行開始 ----------
  function startSkill(skill) {
    const s = store.get();
    const act = active(s);
    if (act) {
      if (act.skillId === skill.id) { location.hash = '#/battle'; return; }
      ui.toast('ほかの敵と戦闘中です。終えてから始めよう');
      return;
    }
    let task = findResumable(s, skill.id, time.dateKey());
    if (!task) {
      store.update((d) => { task = makeSkillTask(skill, { now: time.now(), config }); d.tasks[task.id] = task; });
      bus.emit('task:created', { task });
    }
    ui.vibrate(15);
    location.hash = `#/battle?task=${encodeURIComponent(task.id)}&start=1`;
  }

  function render() {
    if (sheetOpen) return;
    if (!config.SKILL_RANKS) { root.innerHTML = ''; root.append(h('p', { class: 'empty' }, 'アプリの更新が途中です。⚙ の「最新版に更新する」をもう一度押してください')); return; }
    root.innerHTML = '';
    const s = store.get();
    const skill = detailId ? s.skills?.[detailId] : null;
    if (detailId && skill) renderDetail(s, skill);
    else renderList(s);
  }

  // ---------- 一覧 ----------
  function renderList(s) {
    const now = time.now();
    const today = time.dateKey(now);
    const skills = skillList(s);
    const ws = weekSummary(s, now);
    const act = active(s);

    // 今週のまとめ
    const diff = ws.totalMin - ws.lastWeekMin;
    const segs = [...ws.bySkill.map((b) => ({ min: b.min, color: s.skills[b.skillId]?.color || 'cyan', name: s.skills[b.skillId]?.name })),
      ...(ws.otherMin ? [{ min: ws.otherMin, color: 'other', name: 'その他' }] : [])];
    const bar = h('div', { class: 'sk-wbar', role: 'img', 'aria-label': '今週の項目別の内訳' },
      ws.totalMin ? segs.map((g) => h('i', { class: `c-${g.color}`, style: `flex:${g.min}`, title: `${g.name} ${fmtMin(g.min)}` })) : h('i', { class: 'empty' }));
    root.append(h('div', { class: 'sk-week card' },
      h('div', { class: 'sk-kicker' }, 'THIS WEEK'),
      h('div', { class: 'sk-week-row' },
        h('div', { class: 'sk-week-total num' }, fmtMin(ws.totalMin)),
        h('div', { class: 'sk-week-diff' + (diff > 0 ? ' up' : '') }, ws.lastWeekMin || ws.totalMin
          ? (diff >= 0 ? `先週より +${fmtMin(diff)}` : `先週 ${fmtMin(ws.lastWeekMin)}`) : '今週の修行を始めよう')),
      bar,
      segs.length ? h('div', { class: 'sk-legend' }, segs.map((g) => h('span', { class: `c-${g.color}` }, h('i'), `${g.name} ${fmtMin(g.min)}`))) : null));

    // 項目カード
    const grid = h('div', { class: 'sk-grid' });
    skills.forEach((k) => {
      const st = skillStats(s, k.id, { now, config });
      const res = findResumable(s, k.id, today);
      const running = act && act.skillId === k.id;
      const paused = res && (res.pausedSec || 0) > 0;
      const goal = k.weeklyGoalMin || 0;
      const card = h('div', {
        class: `sk-card c-${k.color}` + (running ? ' running' : ''), role: 'button', tabindex: '0',
        'aria-label': `${k.name}の修行を始める`,
        onclick: () => startSkill(k),
        onkeydown: (e) => { if (e.key === 'Enter') startSkill(k); },
      },
      h('div', { class: 'sk-card-top' },
        h('div', { class: 'sk-card-name' }, k.name),
        h('button', { type: 'button', class: 'sk-more', 'aria-label': `${k.name}の詳細`, onclick: (e) => { e.stopPropagation(); location.hash = `#/skills?id=${k.id}`; } }, '⋯')),
      h('div', { class: 'sk-card-mid' },
        h('div', {},
          h('div', { class: 'sk-card-week num' }, fmtMin(st.weekMin)),
          h('div', { class: 'sk-card-sub muted' }, goal ? `今週 / ${fmtMin(goal)}` : '今週')),
        goal ? ring(st.weekMin / goal, `${Math.min(999, Math.round((st.weekMin / goal) * 100))}%`) : null),
      h('div', { class: 'sk-card-foot' },
        h('span', { class: 'sk-rank' }, st.rank.label),
        h('span', { class: 'muted' }, `累計 ${fmtHours(st.totalMin)}h`),
        h('span', { class: 'muted' }, relDay(st.lastDate, today))),
      h('div', { class: 'sk-card-go' }, running ? '⏳ 修行中' : paused ? `▶ 続きから（${Math.floor(res.pausedSec / 60)}分）` : `▶ ${k.defaultMin}分 修行`));
      grid.append(card);
    });
    grid.append(h('button', { type: 'button', class: 'sk-add', onclick: () => openSheet(null) }, h('b', {}, '＋'), '項目を追加'));
    root.append(h('div', { class: 'sk-head' }, h('h2', {}, '修行の項目'), h('small', { class: 'muted' }, 'タップですぐ修行')), grid);

    // 積み上がり（全項目）
    const grow = growCard({ state: s, now, ui, time, animate: !grown });
    if (grow) { root.append(grow); grown = true; }

    // アーカイブ
    const arch = skillList(s, { archived: true });
    if (arch.length) {
      root.append(h('details', { class: 'sk-arch' }, h('summary', {}, `アーカイブ（${arch.length}）`),
        arch.map((k) => h('div', { class: 'sk-arch-row' },
          h('span', {}, k.name), h('span', { class: 'muted' }, `累計 ${fmtMin(skillStats(s, k.id, { now, config }).totalMin)}`),
          h('button', { type: 'button', class: 'sk-btn', onclick: () => { store.update((d) => archiveSkill(d, k.id, false)); ui.toast(`${k.name} を一覧に戻しました`); } }, '戻す')))));
    }

    if (!skills.length && !greeted) {
      greeted = true;
      bus.emit('dot:say', { text: '何を鍛える？ 項目を登録しよう', mood: 'guide' });
    }
  }

  // ---------- 詳細 ----------
  function renderDetail(s, k) {
    const now = time.now();
    const today = time.dateKey(now);
    const st = skillStats(s, k.id, { now, config });
    const grow = growCard({ state: s, skillId: k.id, now, ui, time, animate: !grown });
    if (grow) grown = true;
    root.append(...[
      h('div', { class: 'sk-dhead' },
        h('a', { class: 'sk-back', href: '#/skills' }, '‹ 修行'),
        h('button', { type: 'button', class: 'sk-btn', onclick: () => openSheet(k) }, '編集')),
      h('div', { class: `sk-hero card c-${k.color}` },
        h('div', { class: 'sk-kicker' }, k.name),
        h('div', { class: 'sk-hero-total' }, h('b', { class: 'num' }, fmtHours(st.totalMin)), h('span', {}, '時間')),
        h('div', { class: 'sk-hero-sub muted' }, `累計 ${fmtMin(st.totalMin)}・${st.count}回`),
        h('div', { class: 'sk-rankbar' },
          h('div', { class: 'sk-rankbar-top' }, h('span', { class: 'sk-rank' }, st.rank.label),
            h('small', { class: 'muted' }, st.rank.next ? `次の「${st.rank.next}」まで あと ${fmtMin(st.rank.toNextMin)}` : '最高段位')),
          h('div', { class: 'sk-prog' }, h('i', { style: `width:${Math.round(st.rank.ratio * 100)}%` }))),
        h('button', { type: 'button', class: 'sk-start', onclick: () => startSkill(k) }, `▶ ${k.defaultMin}分 修行する`)),
      h('div', { class: 'sk-stats' },
        stat('始めて', st.sinceDays ? `${st.sinceDays}日` : '—'),
        stat('積んだ日', `${st.activeDays}日`),
        stat('週平均', fmtMin(st.weeklyAvgMin)),
        stat('今週', fmtMin(st.weekMin))),
      grow && h('div', { class: `c-${k.color}` }, grow),
      h('div', { class: 'sk-sec card' }, h('div', { class: 'sk-sec-t' }, '週ごとの修行時間', h('small', { class: 'muted' }, `直近${config.SKILL_CHART_WEEKS}週`)), weekChart(st, k)),
      h('div', { class: 'sk-sec card' }, h('div', { class: 'sk-sec-t' }, '積んだ日', h('small', { class: 'muted' }, '濃いほど長く')), heatGrid(st, k, today)),
      h('div', { class: 'sk-sec card' }, h('div', { class: 'sk-sec-t' }, '最近の記録'),
        st.recent.length ? h('ul', { class: 'sk-recent' }, st.recent.map((r) => h('li', {},
          h('span', { class: 'muted' }, r.date.slice(5).replace('-', '/')),
          h('b', { class: 'num' }, fmtMin(r.min)),
          r.reached ? h('span', { class: 'sk-ok' }, '目標達成') : h('span'))))
          : h('p', { class: 'muted' }, 'まだ記録がありません。上のボタンで最初の修行を始めよう')),
    ].filter(Boolean)); // null を文字として出さない
  }

  function stat(label, value) {
    return h('div', { class: 'sk-stat' }, h('small', { class: 'muted' }, label), h('b', { class: 'num' }, value));
  }

  // 週ごとの棒グラフ（SVG）
  function weekChart(st, k) {
    const W = 320, H = 150, pad = { l: 8, r: 8, t: 18, b: 22 };
    const n = st.weekly.length;
    const goal = k.weeklyGoalMin || 0;
    const max = Math.max(60, goal, ...st.weekly.map((w) => w.min));
    const bw = (W - pad.l - pad.r) / n;
    const y = (m) => pad.t + (H - pad.t - pad.b) * (1 - m / max);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: `sk-chart c-${k.color}`, role: 'img', 'aria-label': '週ごとの修行時間' });
    svg.append(svgEl('line', { x1: pad.l, x2: W - pad.r, y1: y(0), y2: y(0), class: 'sk-axis' }));
    st.weekly.forEach((w, i) => {
      const x = pad.l + i * bw + bw * 0.18;
      const last = i === n - 1;
      if (w.min > 0) {
        const r = svgEl('rect', { x, y: y(w.min), width: bw * 0.64, height: Math.max(2, y(0) - y(w.min)), rx: 3, class: 'sk-bar' + (last ? ' now' : '') });
        const tt = svgEl('title'); tt.textContent = `${w.label}の週 ${fmtMin(w.min)}`; r.append(tt);
        svg.append(r);
      }
      if (last || w.min === Math.max(...st.weekly.map((v) => v.min)) && w.min > 0) {
        const t = svgEl('text', { x: x + bw * 0.32, y: y(w.min) - 4, 'text-anchor': 'middle', class: 'sk-bar-v' });
        t.textContent = w.min >= 60 ? `${(w.min / 60).toFixed(1)}h` : `${w.min}m`;
        svg.append(t);
      }
      if (i % 3 === (n - 1) % 3) {
        const t = svgEl('text', { x: x + bw * 0.32, y: H - 6, 'text-anchor': 'middle', class: 'sk-lbl' });
        t.textContent = last ? '今週' : w.label;
        svg.append(t);
      }
    });
    if (goal) {
      svg.append(svgEl('line', { x1: pad.l, x2: W - pad.r, y1: y(goal), y2: y(goal), class: 'sk-goal' }));
      const t = svgEl('text', { x: W - pad.r, y: y(goal) - 4, 'text-anchor': 'end', class: 'sk-goal-t' });
      t.textContent = `目標 ${fmtMin(goal)}`;
      svg.append(t);
    }
    return svg;
  }

  // 日ごとのマス目（列＝週、行＝曜日）
  function heatGrid(st, k, today) {
    const nW = config.SKILL_CHART_WEEKS;
    const start = new Date(st.gridStart + 'T00:00:00');
    const cells = [];
    for (let i = 0; i < nW * 7; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const key = time.dateKey(d);
      const min = st.daily[key] || 0;
      const future = key > today;
      cells.push(h('i', { class: `sk-cell l${heatLevel(min)}` + (future ? ' future' : '') + (key === today ? ' today' : ''), title: `${key.slice(5).replace('-', '/')} ${fmtMin(min)}` }));
    }
    return h('div', { class: `sk-heat c-${k.color}` },
      h('div', { class: 'sk-heat-wd' }, WD.map((w, i) => h('span', {}, i % 2 === 0 ? w : ''))),
      h('div', { class: 'sk-heat-grid', style: `grid-template-columns:repeat(${nW},1fr)` }, cells),
      h('div', { class: 'sk-heat-key muted' }, '少', [0, 1, 2, 3, 4].map((l) => h('i', { class: `sk-cell l${l}` })), '多'));
  }

  // ---------- 登録・編集シート ----------
  function openSheet(skill) {
    if (!Array.isArray(config.SKILL_COLORS)) {
      ui.toast('アプリの更新が途中です。⚙ の「最新版に更新する」をもう一度押してください');
      return;
    }
    sheetOpen = true;
    const s = store.get();
    const f = {
      name: skill?.name || '',
      color: skill?.color || config.SKILL_COLORS[Object.keys(s.skills || {}).length % config.SKILL_COLORS.length],
      defaultMin: skill?.defaultMin || config.SKILL_DEFAULT_MIN,
      weeklyGoalMin: skill?.weeklyGoalMin || 0,
    };
    const hasRecords = skill ? stackRecords(s).some((r) => r.skillId === skill.id) : false;
    const back = h('div', { class: 'sk-sheet-back', onclick: (e) => { if (e.target === back) close(); } });
    const sheet = h('form', { class: 'sk-sheet', autocomplete: 'off' });
    back.append(sheet);
    const name = h('input', { class: 'sk-input', type: 'text', maxlength: '30', placeholder: '例：統計検定、英語、ショートカット', value: f.name, 'aria-label': '項目名', enterkeyhint: 'done' });

    function seg(list, cur, fmt, onPick) {
      return h('div', { class: 'sk-seg' }, list.map((v) => h('button', {
        type: 'button', class: v === cur ? 'on' : '', onclick: () => { onPick(v); paint(); },
      }, fmt(v))));
    }
    function paint() {
      f.name = name.value;
      sheet.innerHTML = '';
      sheet.append(...[
        h('div', { class: 'sk-sheet-t' }, skill ? '項目を編集' : '修行の項目を追加'),
        h('label', { class: 'sk-field' }, h('span', {}, '名前'), name),
        h('div', { class: 'sk-field' }, h('span', {}, '色'),
          h('div', { class: 'sk-colors' }, config.SKILL_COLORS.map((c) => h('button', {
            type: 'button', class: `sk-color c-${c}` + (f.color === c ? ' on' : ''), 'aria-label': COLOR_LABEL[c] || c,
            onclick: () => { f.color = c; paint(); },
          })))),
        h('div', { class: 'sk-field' }, h('span', {}, 'ワンタップの目標'), seg(config.STACK_CHOICES, f.defaultMin, (m) => `${m}分`, (m) => { f.defaultMin = m; })),
        h('div', { class: 'sk-field' }, h('span', {}, '週の目標'), seg(config.SKILL_WEEKLY_GOALS, f.weeklyGoalMin, (m) => (m ? `${m / 60}h` : 'なし'), (m) => { f.weeklyGoalMin = m; })),
        skill ? h('div', { class: 'sk-sheet-tools' },
          h('button', { type: 'button', class: 'sk-btn', onclick: () => { store.update((d) => moveSkill(d, skill.id, -1)); ui.toast('上へ移動しました'); } }, '↑ 上へ'),
          h('button', { type: 'button', class: 'sk-btn', onclick: () => { store.update((d) => moveSkill(d, skill.id, 1)); ui.toast('下へ移動しました'); } }, '↓ 下へ'),
          h('button', { type: 'button', class: 'sk-btn', onclick: () => { store.update((d) => archiveSkill(d, skill.id, true)); ui.toast(`${skill.name} をアーカイブしました（記録は残ります）`); close('#/skills'); } }, 'アーカイブ'),
          hasRecords ? null : h('button', { type: 'button', class: 'sk-btn danger', onclick: () => { store.update((d) => deleteSkill(d, skill.id)); ui.toast('削除しました'); close('#/skills'); } }, '削除')) : null,
        h('div', { class: 'sk-sheet-actions' },
          h('button', { type: 'button', class: 'sk-btn', onclick: () => close() }, 'キャンセル'),
          h('button', { type: 'submit', class: 'sk-btn primary' }, skill ? '保存' : '追加')),
      ].filter(Boolean)); // null を文字として出さない
    }
    sheet.addEventListener('submit', (e) => {
      e.preventDefault();
      f.name = name.value;
      try {
        store.update((d) => {
          if (skill) updateSkill(d, skill.id, f);
          else addSkill(d, makeSkill(f, { state: d, now: time.now(), config }));
        });
      } catch (err) { ui.toast(err.message); return; }
      ui.vibrate(15);
      if (!skill) bus.emit('dot:say', { text: `${f.name.trim()}、いっしょに積もう`, mood: 'joy' });
      close();
    });
    function close(hash) {
      sheetOpen = false;
      back.remove();
      if (hash && location.hash !== hash) location.hash = hash; else render();
    }
    paint();
    root.append(back);
    if (!skill) setTimeout(() => name.focus(), 50);
  }

  render();
  const unsub = store.subscribe(render);
  const timer = setInterval(() => { if (!sheetOpen && !document.hidden) render(); }, 30000);
  return () => { unsub(); clearInterval(timer); };
}
