// 状態の読み書き・保存（契約）。localStorage は必ずここ経由で使う。
export const STORAGE_KEY = 'hibinobori:v1';
export const SCHEMA_VERSION = 1;

export function defaultState() {
  return {
    version: SCHEMA_VERSION,
    player: {
      xp: 0, level: 1, hp: 100, hpMax: 100, combo: 0,
      streak: 0, lastActiveDate: null, restTickets: 1, restTicketWeek: null,
      hpDate: null, sleepStartAt: null, lastSleep: null,
    },
    tasks: {},
    templates: [],
    days: {},
    weeks: {},
    mountains: { currentId: null, climbed: [] },
    skills: {},          // F12 修行の項目 { [id]: Skill }
    settings: { sound: true, haptics: true, dotLines: true },
  };
}

// 古い形のデータを最新の形に直す。形を変えたら SCHEMA_VERSION を上げてここに足す。
export function migrate(raw) {
  if (!raw || typeof raw !== 'object') return defaultState();
  const base = defaultState();
  const s = { ...base, ...raw };
  s.player = { ...base.player, ...(raw.player || {}) };
  s.settings = { ...base.settings, ...(raw.settings || {}) };
  s.mountains = { ...base.mountains, ...(raw.mountains || {}) };
  s.skills = raw.skills && typeof raw.skills === 'object' ? { ...raw.skills } : {};
  // 例: if (raw.version < 2) { ... }
  s.version = SCHEMA_VERSION;
  return s;
}

// テスト用の記憶領域（localStorage と同じ形）
export function createMemoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

export function createStore(storage = globalThis.localStorage) {
  const subs = new Set();
  let state = load();

  function load() {
    try {
      const raw = storage && storage.getItem(STORAGE_KEY);
      return raw ? migrate(JSON.parse(raw)) : defaultState();
    } catch (e) {
      console.warn('[store] 読み込み失敗。初期状態で起動します', e);
      return defaultState();
    }
  }

  function save() {
    try { storage && storage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { console.warn('[store] 保存失敗', e); }
  }

  function notify() {
    subs.forEach((fn) => { try { fn(state); } catch (e) { console.error(e); } });
  }

  return {
    get: () => state,
    // 下書きを直接書き換える。戻り値を返した場合はそれを新しい状態にする。
    update(fn) {
      const draft = structuredClone(state);
      const ret = fn(draft);
      state = ret === undefined ? draft : ret;
      save();
      notify();
      return state;
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    reset() { state = defaultState(); save(); notify(); },
  };
}

// 一意なIDを作る（例: id('t') -> 't_lq3k9x2a'）
export function id(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
