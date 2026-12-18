// F12 修行の項目（スキルアップ時間の見える化）
// 仕様: docs/features/F12-skills.md
// 項目をワンタップ → 修行（F10）がすぐ始まる。項目ごとに今週・累計・期間・週の推移・段位を見せる。
// 集計はタスクから毎回計算し、保存するのは項目（state.skills）だけ。
import { skillStats, rankOf, fmtMin } from './logic.js';
import { renderSkills } from './ui.js';

function loadCss() {
  if (document.querySelector('link[data-feature="skills"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./skills.css', import.meta.url).href;
  link.dataset.feature = 'skills';
  document.head.appendChild(link);
}

export function init(ctx) {
  const { store, bus, router, time, config, ui } = ctx;
  loadCss();

  // 項目の修行を終えたら：段位が上がればお祝い、そうでなければ積んだ時間を知らせる（撃破演出のあとに）
  bus.on('task:defeated', ({ task, mode, stackedMin }) => {
    if (mode !== 'stack' || !task?.skillId) return;
    const skill = store.get().skills?.[task.skillId];
    if (!skill) return;
    const st = skillStats(store.get(), skill.id, { now: time.now(), config });
    const before = rankOf(Math.max(0, st.totalMin - (stackedMin || 0)), config);
    setTimeout(() => {
      if (st.rank.index > before.index) {
        ui.sound('summit');
        ui.vibrate([40, 60, 40, 60, 120]);
        bus.emit('dot:say', { text: `${skill.name}、「${st.rank.label}」に昇段！`, mood: 'joy', ms: 3000 });
        ui.toast(`昇段！ ${skill.name}：${st.rank.label}（累計 ${fmtMin(st.totalMin)}）`);
      } else {
        ui.toast(`${skill.name}　今週 ${fmtMin(st.weekMin)}・累計 ${fmtMin(st.totalMin)}`);
      }
    }, 1900);
  });

  router.register('skills', {
    title: '修行', icon: '⏳', order: 25,
    render: (el) => renderSkills(el, ctx),
  });
}
