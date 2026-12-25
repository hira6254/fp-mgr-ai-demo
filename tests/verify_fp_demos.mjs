import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const ROOT = path.resolve(import.meta.dirname, '..');
const PAGES = ['proposals.html', 'expense.html', 'leave.html', 'index.html'];

function extractInlineScripts(html) {
  const scripts = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (!/\bsrc\s*=/i.test(m[1])) {
      scripts.push(m[2]);
    }
  }
  return scripts;
}

function extractHtmlIds(html) {
  const ids = new Set();
  const re = /\bid\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    ids.add(m[1]);
  }
  return ids;
}

function extractGetElementByIds(scriptText) {
  const refs = [];
  const re = /document\.getElementById\(\s*['"]([^'"]+)['"]\s*\)/g;
  let m;
  while ((m = re.exec(scriptText)) !== null) {
    refs.push(m[1]);
  }
  return refs;
}

const FORBIDDEN_PATTERNS = [
  { name: 'Google API key', re: /AIza[0-9A-Za-z\-_]{20,}/ },
  { name: 'GitHub token', re: /ghp_[0-9A-Za-z]{20,}/ },
  { name: 'Private key block', re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'Private FX term (kotsukotsu)', re: /コツコツ手法/ },
  { name: 'Private FX term (Pine-A/B)', re: /Pine-[AB]/ },
  { name: 'Private FX term (MT5)', re: /\bMT[45]\b/ },
  { name: 'Private FX term (TradingView)', re: /TradingView/i },
  { name: 'Query key URL', re: /\?key=[A-Za-z0-9\-_]{10,}/ },
  { name: 'Broken root-absolute local link', re: /href\s*=\s*["']\/(?!\/)[^"']*\.html["']/i },
  { name: 'External fetch() call', re: /\bfetch\s*\(/ }
];

const results = [];

for (const page of PAGES) {
  const fullPath = path.join(ROOT, page);
  assert.ok(fs.existsSync(fullPath), `Missing file: ${page}`);
  const html = fs.readFileSync(fullPath, 'utf8');

  // 1. Forbidden patterns check
  for (const rule of FORBIDDEN_PATTERNS) {
    assert.ok(!rule.re.test(html), `[${page}] Forbidden pattern detected: ${rule.name}`);
  }

  // 2. Script syntax check
  const scripts = extractInlineScripts(html);
  assert.ok(scripts.length >= 1, `[${page}] Expected at least 1 inline <script>`);
  const combinedScript = scripts.join('\n;\n');
  for (let i = 0; i < scripts.length; i++) {
    new vm.Script(scripts[i], { filename: `${page}:script-${i + 1}` });
  }

  // 3. DOM ID match check
  const htmlIds = extractHtmlIds(html);
  const refs = extractGetElementByIds(combinedScript);
  const missingIds = [...new Set(refs.filter((id) => !htmlIds.has(id)))];
  assert.deepEqual(missingIds, [], `[${page}] Missing HTML IDs referenced by JS: ${missingIds.join(', ')}`);

  // 4. Relative link target existence check
  const linkRe = /href\s*=\s*["']\.\/([^"'?#]+)["']/gi;
  let lm;
  while ((lm = linkRe.exec(html)) !== null) {
    const target = path.join(ROOT, lm[1]);
    assert.ok(fs.existsSync(target), `[${page}] Broken relative link: ./${lm[1]}`);
  }

  results.push({ page, scripts: scripts.length, htmlIds: htmlIds.size, refs: refs.length });
}

// 5. Feature-specific assertions for each page
const expenseHtml = fs.readFileSync(path.join(ROOT, 'expense.html'), 'utf8');
assert.match(expenseHtml, /sanitizeCell/, '[expense.html] Missing sanitizeCell formula-injection guard');
assert.match(expenseHtml, /IC/, '[expense.html] Missing IC screenshot flow');
assert.match(expenseHtml, /FPスマイル/, '[expense.html] Missing FP Smile receipt sample');
assert.match(expenseHtml, /会社指定/, '[expense.html] Missing company Excel preview/export');
assert.match(expenseHtml, /expense-view-ic/, '[expense.html] Missing IC intake view');
assert.match(expenseHtml, /excel-preview-modal-root/, '[expense.html] Missing Excel preview modal');

const leaveHtml = fs.readFileSync(path.join(ROOT, 'leave.html'), 'utf8');
assert.match(leaveHtml, /sanitizeCell/, '[leave.html] Missing sanitizeCell formula-injection guard');
assert.match(leaveHtml, /公式LINE/, '[leave.html] Missing Official LINE entry');
assert.match(leaveHtml, /FP-1052/, '[leave.html] Missing demo staff CODE FP-1052');
assert.match(leaveHtml, /0415/, '[leave.html] Missing demo birthday 0415');
assert.match(leaveHtml, /4桁PIN/, '[leave.html] Missing 4-digit PIN comparison');
assert.match(leaveHtml, /差戻し|日程相談/, '[leave.html] Missing manager return/consult flow');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.match(indexHtml, /no-copy-zone/, '[index.html] Missing preserved no-copy-zone guard');
assert.match(indexHtml, /allow-input-zone/, '[index.html] Missing preserved allow-input-zone');
assert.match(indexHtml, /answer-latest-badge/, '[index.html] Missing latest official rule badge');
assert.match(indexHtml, /answer-judge-badge/, '[index.html] Missing AI-MGR escalation judge badge');
assert.match(indexHtml, /data-cat="apply"/, '[index.html] Missing apply category tab');
assert.match(indexHtml, /cast-work-injury/, '[index.html] Missing cast work injury Q&A');
assert.match(indexHtml, /client-contract-inquiry/, '[index.html] Missing client contract inquiry Q&A');
assert.match(indexHtml, /expense-apply-rule/, '[index.html] Missing expense apply rule Q&A');
assert.match(indexHtml, /leave-apply-rule/, '[index.html] Missing leave apply rule Q&A');
assert.match(indexHtml, /parttime-income-tax/, '[index.html] Missing preserved income tax Q&A');
assert.match(indexHtml, /\.\/expense\.html/, '[index.html] Missing relative link to expense.html');
assert.match(indexHtml, /\.\/leave\.html/, '[index.html] Missing relative link to leave.html');

const proposalsHtml = fs.readFileSync(path.join(ROOT, 'proposals.html'), 'utf8');
assert.match(proposalsHtml, /\.\/expense\.html/, '[proposals.html] Missing link to expense.html');
assert.match(proposalsHtml, /\.\/leave\.html/, '[proposals.html] Missing link to leave.html');
assert.match(proposalsHtml, /\.\/index\.html/, '[proposals.html] Missing link to index.html');

console.log('=== FP 3-Demo Verification Summary ===');
for (const r of results) {
  console.log(`PASS  ${r.page}  (scripts=${r.scripts}, ids=${r.htmlIds}, domRefs=${r.refs})`);
}
console.log('ALL CHECKS PASSED');
