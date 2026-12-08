// 小さなテスト関数。各 *.test.js は test() と assert を import して書く。
const results = [];
const queue = [];

export function test(name, fn) { queue.push({ name, fn }); }

export const assert = {
  ok(v, msg = '真であるべき') { if (!v) throw new Error(msg); },
  equal(a, b, msg) { if (a !== b) throw new Error(msg || `期待値 ${JSON.stringify(b)} / 実際 ${JSON.stringify(a)}`); },
  deepEqual(a, b, msg) {
    const sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error(msg || `期待値 ${sb} / 実際 ${sa}`);
  },
  throws(fn, msg = '例外が出るべき') { try { fn(); } catch { return; } throw new Error(msg); },
};

export async function run(files) {
  for (const f of files) {
    const before = queue.length;
    try { await import(f); } catch (e) { results.push({ file: f, name: '読み込み', ok: false, err: e }); continue; }
    const mine = queue.splice(before);
    for (const t of mine) {
      try { await t.fn(); results.push({ file: f, name: t.name, ok: true }); }
      catch (e) { results.push({ file: f, name: t.name, ok: false, err: e }); }
    }
  }
  return results;
}
