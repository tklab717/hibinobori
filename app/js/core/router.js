// 画面の切り替え（契約）。URL の #/<name> で画面を選ぶ。
// 各機能は router.register(name, { title, icon, order, render(el) }) で登録する。
// render は画面に入るたびに呼ばれ、関数を返すと画面を離れるときに呼ばれる（購読の解除など）。
export function createRouter({ viewEl, navEl, defaultRoute = 'today' }) {
  const routes = new Map();
  let cleanup = null;
  let current = null;

  function renderNav() {
    if (!navEl) return;
    navEl.innerHTML = '';
    [...routes.entries()]
      .filter(([, r]) => !r.hidden)
      .sort((a, b) => (a[1].order ?? 50) - (b[1].order ?? 50))
      .forEach(([name, r]) => {
        const a = document.createElement('a');
        a.href = `#/${name}`;
        a.className = 'tab' + (name === current ? ' on' : '');
        a.innerHTML = `<span class="tab-icon">${r.icon || '・'}</span><span class="tab-label">${r.title}</span>`;
        navEl.appendChild(a);
      });
  }

  function show() {
    const name = (location.hash.replace(/^#\//, '') || defaultRoute).split('?')[0];
    const route = routes.get(name) || routes.get(defaultRoute) || routes.values().next().value;
    if (!route) { viewEl.innerHTML = '<p class="empty">まだ画面がありません</p>'; return; }
    if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
    current = routes.get(name) ? name : defaultRoute;
    viewEl.innerHTML = '';
    viewEl.scrollTop = 0;
    try { cleanup = route.render(viewEl); } catch (e) {
      console.error(`[router] ${current} の描画でエラー`, e);
      viewEl.innerHTML = `<p class="empty">画面「${route.title}」の表示でエラーが起きました</p>`;
    }
    renderNav();
  }

  window.addEventListener('hashchange', show);

  return {
    register(name, route) { routes.set(name, route); renderNav(); },
    go(name) { location.hash = `#/${name}`; },
    current: () => current,
    start: show,
  };
}
