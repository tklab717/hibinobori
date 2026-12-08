// F08 ドットの見た目（SVG＋吹き出し）
export function createDotEl(h) {
  const svg = `
<svg class="dot-svg" viewBox="-30 -34 60 64" aria-hidden="true">
  <defs>
    <radialGradient id="dotBodyGrad" cx="40%" cy="35%" r="70%">
      <stop offset="0" style="stop-color:var(--dot-light)"/>
      <stop offset="1" style="stop-color:var(--dot-body)"/>
    </radialGradient>
  </defs>
  <ellipse class="dot-shadow" cx="0" cy="26" rx="14" ry="3"/>
  <g class="dot-body">
    <circle class="dot-ring" r="24"/>
    <circle r="21" fill="url(#dotBodyGrad)"/>
    <rect class="dot-visor" x="-15" y="-8" width="30" height="14" rx="7"/>
    <g class="dot-eyes-round"><circle class="dot-eye" cx="-6" cy="-1" r="2.8"/><circle class="dot-eye" cx="6" cy="-1" r="2.8"/></g>
    <g class="dot-eyes-happy"><path class="dot-eye-line" d="M-9 0 Q-6 -4.5 -3 0"/><path class="dot-eye-line" d="M3 0 Q6 -4.5 9 0"/></g>
    <g class="dot-eyes-closed"><path class="dot-eye-line" d="M-9 0 Q-6 2 -3 0"/><path class="dot-eye-line" d="M3 0 Q6 2 9 0"/></g>
    <path class="dot-sweat" d="M17 -14 q3 5 0 7 q-3 -2 0 -7z"/>
    <text class="dot-zzz" x="14" y="-18">z</text>
    <g class="dot-flag"><line x1="-18" y1="-10" x2="-18" y2="-30"/><path d="M-18 -30 L-8 -26 L-18 -22z"/></g>
  </g>
</svg>`;
  const bubble = h('div', { class: 'dot-bubble', role: 'status', 'aria-live': 'polite' });
  const root = h('div', { class: 'dot-root', 'data-mood': 'normal' }, bubble);
  root.insertAdjacentHTML('beforeend', svg);
  return { root, bubble };
}
