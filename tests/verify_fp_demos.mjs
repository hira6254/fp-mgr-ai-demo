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

function extractVisibleText(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ');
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

  for (const rule of FORBIDDEN_PATTERNS) {
    assert.ok(!rule.re.test(html), `[${page}] Forbidden pattern detected: ${rule.name}`);
  }

  const scripts = extractInlineScripts(html);
  assert.ok(scripts.length >= 1, `[${page}] Expected at least 1 inline <script>`);
  const combinedScript = scripts.join('\n;\n');
  for (let i = 0; i < scripts.length; i++) {
    new vm.Script(scripts[i], { filename: `${page}:script-${i + 1}` });
  }

  const htmlIds = extractHtmlIds(html);
  const refs = extractGetElementByIds(combinedScript);
  const missingIds = [...new Set(refs.filter((id) => !htmlIds.has(id)))];
  assert.deepEqual(missingIds, [], `[${page}] Missing HTML IDs referenced by JS: ${missingIds.join(', ')}`);

  const linkRe = /href\s*=\s*["']\.\/([^"'?#]+)["']/gi;
  let lm;
  while ((lm = linkRe.exec(html)) !== null) {
    const target = path.join(ROOT, lm[1]);
    assert.ok(fs.existsSync(target), `[${page}] Broken relative link: ./${lm[1]}`);
  }

  results.push({ page, scripts: scripts.length, htmlIds: htmlIds.size, refs: refs.length });
}

// Simplicity & feature assertions
const expenseHtml = fs.readFileSync(path.join(ROOT, 'expense.html'), 'utf8');
const expenseVisible = extractVisibleText(expenseHtml);
assert.match(expenseHtml, /sanitizeCell/, '[expense.html] Missing sanitizeCell formula-injection guard');
assert.match(expenseHtml, /FPスマイル/, '[expense.html] Missing FP Smile receipt sample');
assert.match(expenseHtml, /IC/, '[expense.html] Missing IC screenshot flow');
assert.match(expenseHtml, /expense-view-intake/, '[expense.html] Missing unified intake view');
assert.match(expenseHtml, /excel-preview-modal-root/, '[expense.html] Missing Excel preview modal');
assert.match(expenseHtml, /select-target-month/, '[expense.html] Missing home target month selector');
assert.match(expenseHtml, /btn-prev-month/, '[expense.html] Missing previous month button');
assert.match(expenseHtml, /btn-next-month/, '[expense.html] Missing next month button');
assert.match(expenseHtml, /select-preview-target-month/, '[expense.html] Missing preview target month selector');
assert.match(expenseHtml, /expense_template_data\.js/, '[expense.html] Missing clean xlsx template script include');
assert.match(expenseHtml, /buildCompanyXlsxBytes/, '[expense.html] Missing pure-JS xlsx builder');
assert.match(expenseHtml, /triggerBinaryDownload/, '[expense.html] Missing BOM-free binary download helper');
assert.ok(!/\bTSV\b/.test(expenseVisible), '[expense.html] Visible UI must not contain TSV jargon');
assert.ok(!/\bCSV\b/.test(expenseVisible), '[expense.html] Visible UI must not contain CSV jargon');

// Sanitized company Excel template JS assertions
const tplPath = path.join(ROOT, 'expense_template_data.js');
assert.ok(fs.existsSync(tplPath), 'Missing file: expense_template_data.js');
const tplJs = fs.readFileSync(tplPath, 'utf8');
new vm.Script(tplJs, { filename: 'expense_template_data.js' });
const TPL_FORBIDDEN = [
  'TATSUYA',
  'FS250311',
  'DB(',
  '奈良',
  '大坂',
  '静岡',
  '菱大路',
  '大浜公園',
  'Desktop',
  '11月分経費精算'
];
for (const word of TPL_FORBIDDEN) {
  assert.ok(!tplJs.includes(word), `[expense_template_data.js] Forbidden leftover detected: ${word}`);
}

const leaveHtml = fs.readFileSync(path.join(ROOT, 'leave.html'), 'utf8');
assert.match(leaveHtml, /sanitizeCell/, '[leave.html] Missing sanitizeCell formula-injection guard');
assert.match(leaveHtml, /公式LINE/, '[leave.html] Missing Official LINE entry');
assert.match(leaveHtml, /FP-1052/, '[leave.html] Missing demo staff CODE FP-1052');
assert.match(leaveHtml, /0415/, '[leave.html] Missing demo birthday 0415');
assert.match(leaveHtml, /承認する/, '[leave.html] Missing manager approve action');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.ok(!/autoMaskedReason/.test(indexHtml), '[index.html] Old auto-mask lock bloat must be removed');
assert.ok(!/watermark-layer/.test(indexHtml), '[index.html] Old watermark overlay bloat must be removed');
assert.ok(!/admin-drawer-root/.test(indexHtml), '[index.html] Old admin drawer bloat must be removed');
const catTabMatches = indexHtml.match(/data-cat="[^"]+"/g) || [];
assert.ok(catTabMatches.length <= 4 && catTabMatches.length >= 3, `[index.html] Expected <=4 category tabs, got ${catTabMatches.length}`);
assert.match(indexHtml, /cast-work-injury/, '[index.html] Missing cast work injury Q&A');
assert.match(indexHtml, /client-contract-inquiry/, '[index.html] Missing client contract inquiry Q&A');
assert.match(indexHtml, /parttime-income-tax/, '[index.html] Missing income tax Q&A');
assert.match(indexHtml, /expense-apply-rule/, '[index.html] Missing expense apply rule Q&A');
assert.match(indexHtml, /leave-apply-rule/, '[index.html] Missing leave apply rule Q&A');

const proposalsHtml = fs.readFileSync(path.join(ROOT, 'proposals.html'), 'utf8');
assert.match(proposalsHtml, /\.\/expense\.html/, '[proposals.html] Missing link to expense.html');
assert.match(proposalsHtml, /\.\/leave\.html/, '[proposals.html] Missing link to leave.html');
assert.match(proposalsHtml, /\.\/index\.html/, '[proposals.html] Missing link to index.html');

console.log('=== FP Minimalist 3-Demo Verification Summary ===');
for (const r of results) {
  console.log(`PASS  ${r.page}  (scripts=${r.scripts}, ids=${r.htmlIds}, domRefs=${r.refs})`);
}
console.log(`PASS  expense_template_data.js  (bytes=${Buffer.byteLength(tplJs)}, privacyScan=CLEAN)`);
console.log('ALL CHECKS PASSED');
