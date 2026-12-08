// 日付・週・時刻の計算（契約）。端末のローカル時刻で扱う。
let fixedNow = null;

export function now() { return fixedNow ? new Date(fixedNow) : new Date(); }
// テスト用：現在時刻を固定する（null で解除）
export function setNow(d) { fixedNow = d ? new Date(d) : null; }

const pad = (n) => String(n).padStart(2, '0');

// 'YYYY-MM-DD'
export function dateKey(d = now()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d, n) {
  const x = new Date(d); x.setDate(x.getDate() + n); return x;
}

// ISO週（月曜始まり）'YYYY-Www'
export function weekKey(d = now()) {
  // 夏時間の影響を避けるため UTC で計算する
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = (t.getUTCDay() + 6) % 7;        // 月曜=0
  t.setUTCDate(t.getUTCDate() - day + 3);     // その週の木曜
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((t - firstThu) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return `${t.getUTCFullYear()}-W${pad(week)}`;
}

// その週の月曜日（Date）
export function weekStart(d = now()) {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  return t;
}

// 'HH:MM'
export function hm(d = now()) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }

// 'HH:MM' -> 0時からの分
export function minutesOf(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

// 分 -> 'HH:MM'
export function hmOfMinutes(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

// 2つの時刻の差（分）
export function diffMin(a, b) { return (new Date(b) - new Date(a)) / 60000; }
