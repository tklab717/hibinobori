// F09 オフライン対応のテスト：sw.js の ASSETS に、アプリが読み込むファイルが全部入っているか
// main.js から import / import() / new URL('…', import.meta.url) をたどって照らし合わせる。
import { test, assert } from './harness.js';

const ROOT = new URL('../', import.meta.url);

async function text(path) {
  const r = await fetch(new URL(path, ROOT), { cache: 'no-store' });
  if (!r.ok) throw new Error(`${path} を読めません（${r.status}）`);
  return r.text();
}

async function assetsOfSw() {
  const src = await text('sw.js');
  const body = src.slice(src.indexOf('const ASSETS = ['), src.indexOf('];', src.indexOf('const ASSETS = [')));
  return new Set([...body.matchAll(/'([^']+)'/g)].map((m) => m[1]));
}

// ルートからの './…' の形にそろえる
function rel(url) { return './' + new URL(url).href.slice(ROOT.href.length); }

async function crawl(start) {
  const seen = new Set();
  const stack = [new URL(start, ROOT).href];
  while (stack.length) {
    const href = stack.pop();
    if (seen.has(href)) continue;
    seen.add(href);
    if (!href.endsWith('.js')) continue;
    const src = await (await fetch(href, { cache: 'no-store' })).text();
    const refs = [
      ...[...src.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => m[1]),
      ...[...src.matchAll(/new URL\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*,\s*import\.meta\.url\s*\)/g)].map((m) => m[1]),
    ];
    refs.forEach((r) => stack.push(new URL(r, href).href));
  }
  return [...seen].map(rel);
}

test('sw: main.js からたどれるファイルが全部 ASSETS に入っている', async () => {
  const assets = await assetsOfSw();
  const used = await crawl('js/main.js');
  const missing = used.filter((p) => !assets.has(p));
  assert.ok(used.length > 20, 'たどれたファイルが少なすぎる');
  assert.ok(!missing.length, `ASSETS に足りない：${missing.join(', ')}`);
});

test('sw: index.html と manifest が参照するファイルが ASSETS に入っている', async () => {
  const assets = await assetsOfSw();
  const html = await text('index.html');
  const fromHtml = [...html.matchAll(/(?:href|src)="([^"#:]+)"/g)].map((m) => './' + m[1].replace(/^\.\//, ''));
  const mf = JSON.parse(await text('manifest.webmanifest'));
  const fromMf = mf.icons.map((i) => './' + i.src.replace(/^\.\//, ''));
  const missing = [...fromHtml, ...fromMf].filter((p) => !assets.has(p));
  assert.ok(!missing.length, `ASSETS に足りない：${missing.join(', ')}`);
});

test('sw: ASSETS のファイルが全部実在する（install が失敗しない）', async () => {
  const assets = [...(await assetsOfSw())];
  const bad = [];
  for (const p of assets) {
    const r = await fetch(new URL(p, ROOT), { cache: 'no-store' });
    if (!r.ok) bad.push(`${p}(${r.status})`);
  }
  assert.ok(!bad.length, `見つからない：${bad.join(', ')}`);
});
