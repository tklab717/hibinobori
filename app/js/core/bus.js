// イベントバス（契約）。イベント一覧は docs/architecture.md を参照。
export function createBus({ debug = false } = {}) {
  const handlers = new Map();
  return {
    on(type, fn) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(fn);
      return () => handlers.get(type)?.delete(fn);
    },
    emit(type, payload = {}) {
      if (debug) console.debug('[bus]', type, payload);
      (handlers.get(type) || []).forEach((fn) => {
        try { fn(payload); } catch (e) { console.error(`[bus] ${type} の処理でエラー`, e); }
      });
      (handlers.get('*') || []).forEach((fn) => {
        try { fn({ type, payload }); } catch (e) { console.error(e); }
      });
    },
  };
}
