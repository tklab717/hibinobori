// F09 設定・データの書き出し／読み込み（ロジック。DOMを触らない）
import { SCHEMA_VERSION, migrate } from '../../core/store.js';

export const APP_VERSION = '1.0.0';
export const EXPORT_APP = 'hibinobori';

// 設定画面のスイッチ（並び順＝表示順）
export const TOGGLES = [
  { key: 'sound', label: '効果音', note: '撃破・コンボ・登頂の音', def: true },
  { key: 'haptics', label: '振動', note: '撃破したときの手応え（対応端末のみ）', def: true },
  { key: 'dotLines', label: 'ドットのセリフ', note: 'OFFでも表情は変わります', def: true },
  { key: 'voice', label: 'ドットの声', note: 'クエスト中に「あと1分」などを声で知らせる（アプリを開いている間）', def: true },
  { key: 'stackKeepAwake', label: '修行中も画面を点けたまま', note: 'ドットの声がONなら常に点けたまま。OFFでも時間は正しく積まれます', def: false },
];

export function toggleValue(settings, key) {
  const t = TOGGLES.find((x) => x.key === key);
  const v = settings?.[key];
  return v === undefined ? !!t?.def : !!v;
}

// 書き出すJSON（包んで、どのアプリ・いつ・どの形かを残す）
export function buildExport(state, now = new Date()) {
  return {
    app: EXPORT_APP,
    appVersion: APP_VERSION,
    schema: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    data: state,
  };
}

export function exportFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `hibinobori-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

// 読み込み：文字列を受け取り { ok, state, summary } か { ok:false, error } を返す
export function parseImport(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'JSONとして読めませんでした' }; }
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'データの形が違います' };
  if (raw.app && raw.app !== EXPORT_APP) return { ok: false, error: 'ヒビノボリのデータではありません' };
  const data = raw.app ? raw.data : raw;   // 包んでいない生の状態も受け付ける
  if (!data || typeof data !== 'object' || typeof data.player !== 'object' || typeof data.tasks !== 'object' || !data.player || !data.tasks) {
    return { ok: false, error: 'ヒビノボリのデータではありません' };
  }
  if (typeof data.version === 'number' && data.version > SCHEMA_VERSION) {
    return { ok: false, error: '新しい版のアプリで書き出したデータです。アプリを最新にしてから読み込んでください' };
  }
  const state = migrate(structuredClone(data));
  return { ok: true, state, summary: summarize(state), exportedAt: raw.exportedAt || null };
}

export function summarize(state) {
  const tasks = Object.values(state.tasks || {});
  return {
    level: state.player?.level ?? 1,
    xp: state.player?.xp ?? 0,
    tasks: tasks.length,
    defeated: tasks.filter((t) => t && t.status === 'done').length,
    days: Object.keys(state.days || {}).length,
    climbed: (state.mountains?.climbed || []).length,
  };
}
