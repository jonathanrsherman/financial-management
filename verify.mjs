import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';

const root = new URL('.', import.meta.url);
const seed = JSON.parse(fs.readFileSync(new URL('data/seed.json', root), 'utf8'));
const appCode = fs.readFileSync(new URL('app.js', root), 'utf8').replace(/\ndocument\.addEventListener\('DOMContentLoaded',start\);\s*$/, '\n');
const context = vm.createContext({ crypto, Intl, setTimeout, clearTimeout });
vm.runInContext(appCode, context);
vm.runInContext(fs.readFileSync(new URL('advanced.js', root), 'utf8'), context);
const fn = name => vm.runInContext(name, context);
const parseCsv = fn('parseCsv');
const toRow = fn('csvRecordToTransaction');
const fingerprint = fn('fingerprint');
const formatLedgerDate = fn('formatLedgerDate');
const formatLedgerAmount = fn('formatLedgerAmount');
const existing = new Set(seed.transactions.map(fingerprint));
const oldSeed=JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('data/seed-v6-migration.json.gz',root))));
const mergeUserRows=fn('mergeUserRows');
const oldCurrent=oldSeed.transactions.filter(row=>row.date.startsWith('2026-'));
const merged=mergeUserRows(currentOrSeed(seed),oldCurrent,seed.migrationBaseline2026);
function currentOrSeed(pack){return pack.transactions.filter(row=>row.date.startsWith('2026-'));}
assert.equal(merged.filter(row=>row.category==='N/A').length,0,'v6 browser rows must receive v7 classifications');
const edited={...oldCurrent[0],category:'User category'};
const mergedEdited=mergeUserRows(currentOrSeed(seed),[edited],seed.migrationBaseline2026);
assert.equal(mergedEdited.find(row=>row.id===edited.id).category,'User category','browser edits must survive migration');

function verifySource(path, expected) {
  const text = fs.readFileSync(path, 'utf8');
  const records = parseCsv(text);
  const headers = records[0].map((name, i) => i ? name.trim().toLowerCase() : name.replace(/^\uFEFF/, '').trim().toLowerCase());
  let matched = 0;
  for (const cells of records.slice(1)) {
    const record = Object.fromEntries(headers.map((name, i) => [name, (cells[i] || '').trim()]));
    const row = toRow(record, path.split('/').at(-1));
    if (!row) continue;
    assert(existing.has(fingerprint(row)), `Import would duplicate seed row: ${row.date} ${row.description}`);
    matched++;
  }
  assert.equal(matched, expected);
}

verifySource('/Users/jonathanrsherman/Downloads/Expense Reports/PNC Bank/accountActivityExport.csv', 251);
verifySource('/Users/jonathanrsherman/Downloads/Expense Reports/Goldman Sachs/Apple Card Transactions Oct 01 2026 - Oct 15 2026.csv', 27);
const current=seed.transactions.filter(row=>row.date.startsWith('2026-'));
assert.equal(current.filter(row=>row.kind==='expense').length,794);
assert.equal(current.filter(row=>row.kind==='income').length,35);
assert.equal(current.filter(row=>row.kind==='transfer').length,207);
assert.equal(current.filter(row=>row.kind==='refund').length,9);
assert.equal(current.filter(row=>row.kind==='tax_refund').length,2);
assert.equal(seed.categorization_2026.uncategorized,0);
const classFields=['vendorDescription','businessStatement','category','turbotaxCategory','expenseType','naicsCode','irsCode','sourceTaxLabel'];
assert(current.every(row=>classFields.every(field=>row[field]&&row[field]!=='N/A')));
assert(current.every(row=>Object.values(row).every(value=>value!==null && (typeof value!=='string'||value.trim().toUpperCase()!=='N/A'))),'No 2026 field may contain N/A or null');
assert(current.every(row=>{
  const old=seed.migrationBaseline2026[row.id];
  return old&&row.date===old[0]&&row.description===old[1]&&row.amount===old[4]&&row.account===old[11];
}), '2026 source dates, descriptions, amounts, and accounts must be preserved');
assert(current.filter(row=>/BANK OF AMERICA PAYMENT/i.test(row.description)).every(row=>row.kind==='transfer'));
assert(current.filter(row=>/NYSTTAXRFD|IRS TREAS 310 TAX REF/i.test(row.description)).every(row=>row.kind==='tax_refund'));
assert.equal(seed.transactions.length,25933);
assert.equal(seed.boa_pdf_rows,135);
assert.equal(seed.chase_pdf_rows,148);
assert.equal(seed.fnbo_pdf_rows,39);
assert.equal(seed.apple_pdf_rows,480);
assert.equal(seed.statements.length,39);
assert.equal(seed.year_coverage.length,13);
assert.equal(seed.year_coverage.find(row=>row.year===2017).rows,0);
assert.equal(seed.version,9);
assert.deepEqual(seed.entities.map(row=>row.name),[
  'Russell Remix LLC','J.R. Sherman and Company','Return Records Retail and Entertainment',
  'Records Return Publishing Group','J. Sherman and Company']);
const candidateChargeRows=fn('candidateChargeRows');
const chartTotal=year=>candidateChargeRows(seed.transactions.filter(row=>row.date.startsWith(year+'-')))
  .reduce((sum,row)=>sum+Math.abs(Number(row.amount)||0),0);
assert(Math.abs(chartTotal('2023')-83829.15)<0.01,'2023 chart must exclude payroll, payments, and duplicate workbook rows');
assert(Math.abs(chartTotal('2025')-104499.11)<0.01,'2025 chart must exclude transfers and likely duplicate workbook rows');
const taxModel=fn('autoTaxModel')(seed.tax_evidence,seed.transactions);
assert.equal(seed.tax_evidence.business_use_claim_2026.percent,100);
assert(Math.abs(taxModel.totalIncome-110219.37)<0.01);
assert(Math.abs(taxModel.incomeTax-15418.2614)<0.01);
assert(Math.abs(taxModel.knownWithholding-6126.99)<0.01);
assert(Math.abs(taxModel.businessExpenses.grossExpenses-42329.02)<0.01);
assert(Math.abs(taxModel.businessExpenses.refundOffsets-346.65)<0.01);
assert(Math.abs(taxModel.businessExpenses.meals-9145.07)<0.01);
assert(Math.abs(taxModel.businessExpenses.netExpenses-41982.37)<0.01);
assert(Math.abs(taxModel.deductionScenarios[1].results[1]-9021.7693)<0.01);
assert(Math.abs(taxModel.deductionScenarios[2].results[1]-10027.727)<0.01);
const staged2025 = seed.transactions.filter(row => row.source?.startsWith('2025 expense workbook'));
assert.equal(staged2025.length, 2488);
assert.equal(seed.legacy2025.skipped, 291);
assert(staged2025.every(row => row.date.startsWith('2025-') && row.kind === 'review' && row.verified === false));
assert.equal(new Set(staged2025.map(row => row.id)).size, staged2025.length);
const spend = current.filter(row=>row.kind==='expense').reduce((sum,row)=>sum+Math.abs(row.amount),0)-current.filter(row=>row.kind==='refund').reduce((sum,row)=>sum+Math.abs(row.amount),0);
const income = current.filter(row=>row.kind==='income').reduce((sum,row)=>sum+Math.abs(row.amount),0);
assert(Math.abs(spend-41982.37)<0.001);
assert(Math.abs(income-65183.01)<0.001);
assert(Math.abs(seed.expense_2025.categories.reduce((sum,row)=>sum+row.amount,0)-seed.expense_2025.reported_w2_expense_total)<0.001);
assert.equal(formatLedgerDate('2026-10-14'),'10/14/2026');
assert.equal(formatLedgerAmount(-40),'(40.00)');
assert(seed.transactions.every(row => ['description','vendorDescription','businessStatement','amount','account','category','turbotaxCategory','expenseType','naicsCode','irsCode','kind'].every(key => row[key] !== undefined)));
for (const row of seed.statements) {
  const calculated = row.kind === 'deposit'
    ? row.previous + row.additions - row.deductions
    : row.previous + row.purchases + row.fees + row.interest - row.payments_credits;
  assert(Math.abs(calculated-row.new_balance)<0.001);
}
const pncStatementRows=seed.transactions.filter(row=>row.source==='pnc-csv' && row.date>='2026-09-09' && row.date<='2026-10-07');
assert.equal(pncStatementRows.length,20);
assert(Math.abs(pncStatementRows.filter(row=>row.amount>0).reduce((sum,row)=>sum+row.amount,0)-10415.97)<0.001);
assert(Math.abs(-pncStatementRows.filter(row=>row.amount<0).reduce((sum,row)=>sum+row.amount,0)-2439.75)<0.001);
console.log('Verified source reimport matching, ledger fields, tracked spend, reported category total, and statement arithmetic.');
