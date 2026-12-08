// 小さな共通UI部品。設定（音・振動）を見て動く。
let getSettings = () => ({ sound: true, haptics: true });
export function bindSettings(fn) { getSettings = fn; }

// 要素を作る: h('button', { class: 'btn', onclick: fn }, '撃破')
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  children.flat().forEach((c) => {
    if (c == null || c === false) return;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  });
  return el;
}

export function toast(text, ms = 1800) {
  const root = document.getElementById('toast');
  if (!root) return;
  const el = h('div', { class: 'toast' }, text);
  root.appendChild(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 400);
}

export function vibrate(pattern = 30) {
  if (!getSettings().haptics) return;
  try { navigator.vibrate && navigator.vibrate(pattern); } catch {}
}

// 効果音（外部ファイルなし。WebAudioで短い音を鳴らす）
let ctx;
const SOUNDS = {
  start:  [[440, 0.06], [660, 0.08]],
  defeat: [[523, 0.07], [659, 0.07], [784, 0.07], [1047, 0.14]],
  combo:  [[880, 0.05], [1175, 0.08]],
  tension:[[330, 0.08]],
  summit: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.3]],
};
export function sound(name) {
  if (!getSettings().sound || !SOUNDS[name]) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    let t = ctx.currentTime;
    for (const [freq, dur] of SOUNDS[name]) {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur);
      t += dur * 0.9;
    }
  } catch {}
}
