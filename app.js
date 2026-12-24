const STORAGE_KEY = 'financial-record-v2';
const DATA_KEY = 'financial-record-private-data-v2';
const $ = (selector) => document.querySelector(selector);
const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n || 0);
const moneyExact = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(n || 0);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
let data, transactions = [], page = 1, editingId = null, toastTimer;
let persistTimer;

function openDatabase() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('financial-record-v3',1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function readStoredPack() {
  const db=await openDatabase();
  return new Promise((resolve,reject) => {
    const request=db.transaction('state','readonly').objectStore('state').get('current');
    request.onsuccess=()=>{db.close();resolve(request.result || null);};
    request.onerror=()=>{db.close();reject(request.error);};
  });
}
async function writeStoredPack(pack) {
  const db=await openDatabase();
  return new Promise((resolve,reject) => {
    const transaction=db.transaction('state','readwrite');
    transaction.objectStore('state').put(pack,'current');
    transaction.oncomplete=()=>{db.close();resolve();};
    transaction.onerror=()=>{db.close();reject(transaction.error);};
  });
}
const EDITABLE_FIELDS=['date','description','vendorDescription','businessStatement','amount','kind','category','turbotaxCategory','expenseType','naicsCode','irsCode','account','entity','receiptStatus','sourceTaxLabel'];
function mergeUserRows(incoming,previous,baseline2026={}) {
  const merged=new Map(incoming.map(row=>[row.id,row]));
  for (const row of previous || []) {
    // Replace untouched v6 source rows with corrected v7 classifications. Keep edits.
    const baseline=baseline2026[row.id];
    if(merged.has(row.id)&&baseline&&!row.userEdited&&
       JSON.stringify(EDITABLE_FIELDS.map(field=>row[field]??null))===JSON.stringify(baseline))continue;
    if (merged.has(row.id) || row.source==='manual' || String(row.source).startsWith('import:')) merged.set(row.id,row);
  }
  return [...merged.values()];
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3400);
}
function save() {
  clearTimeout(persistTimer);
  persistTimer=setTimeout(async()=>{
    try { await writeStoredPack({...data,transactions}); }
    catch { showToast('Browser storage could not save. Export a backup now.'); }
  },350);
}
function formatLedgerDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? `${date.slice(5,7)}/${date.slice(8,10)}/${date.slice(0,4)}` : 'N/A';
}
function formatLedgerAmount(amount) {
  const value = Number(amount) || 0;
  return value < 0 ? `(${Math.abs(value).toFixed(2)})` : value.toFixed(2);
}
function normalizeAmount(raw) {
  const text = String(raw ?? '').trim();
  const negative = /^\(.*\)$/.test(text) || /^-/.test(text);
  const value = Number(text.replace(/[^\d.]/g, ''));
  return Number.isFinite(value) ? (negative ? -value : value) : NaN;
}
function normalizedDate(raw) {
  const value = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const match = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[1].padStart(2,'0')}-${match[2].padStart(2,'0')}` : '';
}
function fingerprint(row) {
  return [row.date, String(row.description).trim().toLowerCase(), Number(row.amount).toFixed(2), String(row.account).trim().toLowerCase()].join('|');
}
function duplicateKeys() {
  const counts = new Map();
  transactions.forEach(row => counts.set(fingerprint(row), (counts.get(fingerprint(row)) || 0) + 1));
  return new Set([...counts].filter(([,count]) => count > 1).map(([key]) => key));
}
function switchView(name) {
  document.querySelectorAll('.view').forEach(el => el.classList.toggle('active', el.id === `view-${name}`));
  document.querySelectorAll('.nav-link').forEach(el => el.classList.toggle('active', el.dataset.view === name));
  window.scrollTo({ top: 0, behavior: 'instant' });
}
function summary() {
  const current = transactions.filter(row => row.date?.startsWith('2026-'));
  const expenses = current.filter(row => row.kind === 'expense').reduce((sum,row) => sum + Math.abs(Number(row.amount) || 0), 0);
  const refunds = current.filter(row => row.kind === 'refund').reduce((sum,row) => sum + Math.abs(Number(row.amount) || 0), 0);
  const income = current.filter(row => row.kind === 'income').reduce((sum,row) => sum + Math.abs(Number(row.amount) || 0), 0);
  const duplicates = duplicateKeys();
  const review = current.filter(row => row.kind === 'review' || row.expenseType === 'Needs review' || row.categoryConfidence === 'low' || duplicates.has(fingerprint(row))).length;
  return { spend: expenses - refunds, income, review, count:current.length };
}
function renderCoverage() {
  const counts = Array.from({ length: 12 }, () => ({ checking:0, card:0 }));
  transactions.forEach(row => {
    if (!row.date?.startsWith('2026-')) return;
    const index = Number(row.date.slice(5,7)) - 1;
    if (index < 0 || index > 11) return;
    if (row.account.toLowerCase().includes('pnc')) counts[index].checking++;
    else counts[index].card++;
  });
  const max = Math.max(1, ...counts.map(item => item.checking + item.card));
  $('#coverageStrip').innerHTML = counts.map((item,i) => {
    const checking = item.checking ? Math.max(6, item.checking / max * 70) : 0;
    const card = item.card ? Math.max(5, item.card / max * 70) : 0;
    return `<div class="coverage-month" title="${monthNames[i]}: ${item.checking} checking, ${item.card} card rows"><div class="coverage-bar"><div class="coverage-card" style="height:${card}px"></div><div class="coverage-checking" style="height:${checking}px"></div></div><label>${monthNames[i]}</label></div>`;
  }).join('');
}
function barChart(target, items, options = {}) {
  const width = 1000, height = options.full ? 295 : 220;
  const left = 58, right = 20, top = 18, bottom = 38;
  const plotW = width-left-right, plotH = height-top-bottom;
  const max = Math.max(1, ...items.flatMap(item => [item.a, item.b || 0])) * 1.12;
  const y = value => top + plotH - value / max * plotH;
  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(options.label || 'Bar chart')}">`;
  for (let i=0;i<=3;i++) {
    const val = max * i / 3, yy = y(val);
    svg += `<line class="chart-grid" x1="${left}" x2="${width-right}" y1="${yy}" y2="${yy}"/><text class="chart-label" x="${left-11}" y="${yy+4}" text-anchor="end">${val >= 1000 ? '$'+Math.round(val/1000)+'k' : '$'+Math.round(val)}</text>`;
  }
  const step = plotW / items.length, groupW = Math.min(100, step*.66), dual = items.some(item => item.b !== undefined);
  items.forEach((item,i) => {
    const center = left + step * (i+.5), w = dual ? groupW*.42 : groupW*.65;
    const ax = dual ? center-w-3 : center-w/2, ay = y(item.a);
    svg += `<rect x="${ax}" y="${ay}" width="${w}" height="${top+plotH-ay}" rx="2" fill="#c52b32"><title>${escapeHtml(item.label)}: ${moneyExact(item.a)} ${dual ? 'income' : 'spending'}</title></rect>`;
    if (dual) {
      const by = y(item.b || 0);
      svg += `<rect x="${center+3}" y="${by}" width="${w}" height="${top+plotH-by}" rx="2" fill="#ee9d97"><title>${escapeHtml(item.label)}: ${moneyExact(item.b || 0)} expenses</title></rect>`;
    }
    svg += `<text class="chart-label" x="${center}" y="${height-10}" text-anchor="middle">${escapeHtml(item.label)}</text>`;
  });
  svg += '</svg>';
  if (dual) svg += '<div class="coverage-legend"><span><i class="key checking"></i> Income</span><span><i class="key card"></i> Expenses</span></div>';
  $(target).innerHTML = svg;
}
function renderHistory() {
  const items = data.historical.map(row => ({ label:String(row.year), a:row.income, b:row.expenses }));
  barChart('#historyMiniChart', items, { label:'Reported income and expenses by year' });
  barChart('#historyChart', items, { label:'Reported income and expenses from 2021 to 2025', full:true });
  $('#historyBody').innerHTML = data.historical.map(row => `<tr><td>${row.year}</td><td>${money(row.income)}</td><td>${money(row.expenses)}</td><td>${money(row.income-row.expenses)}</td></tr>`).join('');
  $('#budgetBody').innerHTML = data.annual_budget_reports.map(row => `<tr><td>${row.year}</td><td>${money(row.income)}</td><td>${money(row.expenses)}</td></tr>`).join('');
  const i = data.income_2025, e = data.expense_2025;
  $('#detail2025').innerHTML = [
    ['W-2 income', i.w2], ['Schedule C income',i.schedule_c],['Tax refunds',i.tax_refunds],['Reported income total',i.reported_total,'total'],
    ['',0,'divider'],['W-2 expense view',e.reported_w2_expense_total],['Schedule C expense view',e.reported_schedule_c_total]
  ].map(([label,value,cls]) => cls === 'divider' ? '<div class="divider"></div>' : `<div class="${cls || ''}"><span>${escapeHtml(label)}</span><strong>${money(value)}</strong></div>`).join('');
  $('#legacyAudit').textContent = `${(data.legacy2025?.staged || 0).toLocaleString()} dated 2025 workbook rows are staged in the ledger for review. Their source classifications are not verified and are not used for these totals.`;
  $('#reconcile').innerHTML = data.annual_budget_reports.map(budget => {
    const series = data.historical.find(row => row.year === budget.year);
    return `<div class="reconcile-item"><strong>${budget.year} expenses</strong><div><span>Annual budget summary</span><b>${money(budget.expenses)}</b></div><div><span>2025 worksheet history</span><b>${money(series.expenses)}</b></div><div><span>Difference</span><b>${money(budget.expenses-series.expenses)}</b></div></div>`;
  }).join('') + `<div class="reconcile-item"><strong>2025 expenses</strong><div><span>W-2 expense view</span><b>${money(e.reported_w2_expense_total)}</b></div><div><span>2025 worksheet history</span><b>${money(data.historical.find(row=>row.year===2025).expenses)}</b></div><div><span>Difference</span><b>${money(e.reported_w2_expense_total-data.historical.find(row=>row.year===2025).expenses)}</b></div></div>`
  + `<div class="reconcile-item"><strong>2025 income</strong><div><span>Component view including tax refunds</span><b>${money(i.reported_total)}</b></div><div><span>2025 worksheet history</span><b>${money(data.historical.find(row=>row.year===2025).income)}</b></div><div><span>Difference</span><b>${money(i.reported_total-data.historical.find(row=>row.year===2025).income)}</b></div></div>`;
}
function renderMonthly() {
  const monthly = monthNames.map((name,i) => ({ label:name, a:0, i }));
  transactions.forEach(row => {
    if (!row.date?.startsWith('2026-')) return;
    const i = Number(row.date.slice(5,7))-1;
    if (i < 0 || i > 11) return;
    if (row.kind === 'expense') monthly[i].a += Math.abs(Number(row.amount) || 0);
    if (row.kind === 'refund') monthly[i].a -= Math.abs(Number(row.amount) || 0);
  });
  barChart('#monthlyChart', monthly, { label:'Monthly tracked spending in 2026', full:true });
}
function renderSources() {
  $('#sourceList').innerHTML = data.sources.map(source => `<div class="source-item"><div><strong>${escapeHtml(source.name)}</strong><span class="source-status">${escapeHtml(source.status)}</span></div><p>${escapeHtml(source.scope)}</p>${source.url && /^https:\/\//i.test(source.url) ? `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">Open source</a>` : '<span style="color:#687368;font-size:12px">Local file</span>'}</div>`).join('');
}
function renderOverview() {
  const stats = summary();
  $('#trackedSpend').textContent = money(stats.spend);
  $('#trackedIncome').textContent = money(stats.income);
  $('#latestActivity').textContent = transactions.length ? transactions.reduce((latest,row) => row.date > latest ? row.date : latest, '').slice(5).replace('-', '/') : '—';
  $('#activitySpend').textContent = money(stats.spend);
  $('#activityIncome').textContent = money(stats.income);
  $('#activityCount').textContent = stats.count.toLocaleString();
  $('#activityReview').textContent = stats.review.toLocaleString();
  renderCoverage();
  renderMonthly();
}
function filteredRows() {
  const query = $('#searchInput').value.trim().toLowerCase();
  const kind = $('#kindFilter').value, month = $('#monthFilter').value;
  const dupes = duplicateKeys();
  const criteria=readLedgerCriteria();
  return transactions.filter(row =>
    (!query || Object.values(row).join(' ').toLowerCase().includes(query)) &&
    (kind === 'all' || (kind === 'review' ? (row.kind === 'review' || row.expenseType === 'Needs review' || row.categoryConfidence === 'low' || dupes.has(fingerprint(row))) : row.kind === kind)) &&
    (month === 'all' || row.date?.slice(5,7) === month) &&
    advancedFilter(row,criteria)
  ).sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}
function renderLedger() {
  const rows = filteredRows();
  const pageSize = 30, pages = Math.max(1, Math.ceil(rows.length/pageSize));
  page = Math.min(Math.max(1,page),pages);
  const dupes = duplicateKeys();
  $('#ledgerBody').innerHTML = rows.slice((page-1)*pageSize,page*pageSize).map(row => {
    const review = dupes.has(fingerprint(row)) || !row.category || row.category === 'N/A' || row.expenseType === 'Needs review' || row.categoryConfidence === 'low';
    const monthName=monthNames[Number(row.date?.slice(5,7))-1] || 'N/A';
    const quarter=`Q${Math.ceil(Number(row.date?.slice(5,7))/3)}`;
    const cells=[formatLedgerDate(row.date),monthName,quarter,row.date?.slice(0,4)||'N/A',row.description,row.vendorDescription||'N/A',row.businessStatement||'N/A',formatLedgerAmount(row.amount),row.account,row.category||'N/A',row.turbotaxCategory||'N/A',row.expenseType||'N/A',row.naicsCode||'N/A',row.irsCode||'N/A',row.entity||'Unassigned',`${row.source||'N/A'} · ${row.verified?'Verified':'Review'}${row.categoryMethod?` · category: ${row.categoryMethod} (${row.categoryConfidence})`:''}`];
    return `<tr class="${row.kind === 'transfer' ? 'muted-row' : ''}">${cells.map((value,i)=>`<td${i===4?` title="${escapeHtml(row.description)}"`:''}>${escapeHtml(value)}${i===4&&review?' <span title="Review possible duplicate or category" style="color:#8a631b">●</span>':''}</td>`).join('')}<td><button data-edit="${escapeHtml(row.id)}" aria-label="Edit transaction">Edit</button></td></tr>`;
  }).join('') || '<tr><td colspan="17">No transactions match these filters.</td></tr>';
  $('#tableCount').textContent = `${rows.length.toLocaleString()} transactions`;
  $('#pageLabel').textContent = `${page} of ${pages}`;
  $('#prevPage').disabled = page <= 1;
  $('#nextPage').disabled = page >= pages;
}
function renderStatements() {
  const selected=$('#statementCheckAccount').value;
  const checked=(data.statements || []).filter(row=>selected==='all'||row.account===selected);
  $('#statementList').innerHTML = checked.map(row => {
    if (row.kind === 'deposit') {
      const difference = Math.round((row.previous + row.additions - row.deductions - row.new_balance) * 100) / 100;
      return `<div class="source-item"><div><strong>${escapeHtml(row.account)}</strong><span class="source-status ${Math.abs(difference)<0.01?'status-ok':'status-open'}">${Math.abs(difference)<0.01?'Summary balances':'Difference to review'}</span></div><div><p>${escapeHtml(row.period)}</p><div class="statement-metrics"><span>Previous <b>${moneyExact(row.previous)}</b></span><span>Additions <b>${moneyExact(row.additions)}</b></span><span>Deductions <b>${moneyExact(row.deductions)}</b></span><span>New balance <b>${moneyExact(row.new_balance)}</b></span></div><p>${escapeHtml(row.coverage)}</p></div><span style="font-size:12px;color:#687368">${escapeHtml(row.source)}</span></div>`;
    }
    const calc = row.previous + row.purchases + row.fees + row.interest - row.payments_credits;
    const difference = Math.round((calc-row.new_balance)*100)/100;
    return `<div class="source-item"><div><strong>${escapeHtml(row.account)}</strong><span class="source-status ${Math.abs(difference)<0.01?'status-ok':'status-open'}">${Math.abs(difference)<0.01?'Summary balances':'Difference to review'}</span></div><div><p>${escapeHtml(row.period)}</p><div class="statement-metrics"><span>Previous <b>${moneyExact(row.previous)}</b></span><span>Purchases <b>${moneyExact(row.purchases)}</b></span><span>Fees and interest <b>${moneyExact(row.fees+row.interest)}</b></span><span>Payments and credits <b>${moneyExact(row.payments_credits)}</b></span><span>New balance <b>${moneyExact(row.new_balance)}</b></span></div><p>${escapeHtml(row.coverage)}</p></div><span style="font-size:12px;color:#687368">${escapeHtml(row.source)}</span></div>`;
  }).join('') || '<p>No statement summaries have been entered yet.</p>';
  $('#statementCheckCount').textContent=`${checked.length} of ${(data.statements||[]).length} account summaries shown. Balance arithmetic alone does not verify all transaction rows.`;
}
function renderAll() { populateAdvancedFilters(); renderOverview(); renderHistory(); renderStatements(); renderSources(); renderLedger(); renderAdvanced(); }

function openEditor(id = null) {
  editingId = id;
  const form = $('#editForm'); form.reset();
  const row = transactions.find(item => item.id === id);
  $('#dialogTitle').textContent = row ? 'Edit transaction' : 'Add transaction';
  $('#deleteButton').hidden = !row;
  form.elements.date.value = row?.date || new Date().toISOString().slice(0,10);
  form.elements.description.value = row?.description || '';
  form.elements.vendorDescription.value = row?.vendorDescription === 'N/A' ? '' : (row?.vendorDescription || '');
  form.elements.businessStatement.value = row?.businessStatement === 'N/A' ? '' : (row?.businessStatement || '');
  form.elements.amount.value = row?.amount ?? '';
  form.elements.kind.value = row?.kind || 'expense';
  form.elements.category.value = row?.category === 'N/A' ? '' : (row?.category || '');
  form.elements.account.value = row?.account || '';
  form.elements.entity.value = row?.entity || 'Unassigned';
  form.elements.receiptStatus.value = row?.receiptStatus || 'Unknown';
  form.elements.sourceTaxLabel.value = row?.sourceTaxLabel === 'N/A' ? '' : (row?.sourceTaxLabel || '');
  form.elements.expenseType.value = row?.expenseType && row.expenseType !== 'N/A' ? row.expenseType : 'Needs review';
  form.elements.turbotaxCategory.value = row?.turbotaxCategory === 'N/A' ? '' : (row?.turbotaxCategory || '');
  form.elements.naicsCode.value = row?.naicsCode === 'N/A' ? '' : (row?.naicsCode || '');
  form.elements.irsCode.value = row?.irsCode === 'N/A' ? '' : (row?.irsCode || '');
  $('#editDialog').showModal();
}
function parseCsv(text) {
  const output = []; let row = [], cell = '', quoted = false;
  for (let i=0;i<text.length;i++) {
    const c=text[i];
    if (c === '"') { if (quoted && text[i+1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(cell); cell=''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i+1] === '\n') i++; row.push(cell); if (row.some(x=>x.trim())) output.push(row); row=[]; cell=''; }
    else cell += c;
  }
  row.push(cell); if (row.some(x=>x.trim())) output.push(row);
  return output;
}
function csvRecordToTransaction(record, fileName) {
  const get = (...names) => { for (const name of names) if (record[name] !== undefined) return record[name]; return ''; };
  const filled = (value, fallback) => { const text=String(value ?? '').trim(); return text && !/^(n\/a|na|unknown)$/i.test(text) ? text : fallback; };
  const pnc = record['transaction description'] !== undefined && record['transaction date'] !== undefined && record['amount'] !== undefined;
  const apple = record['amount (usd)'] !== undefined && record['purchased by'] !== undefined;
  const date = normalizedDate(get('date','transaction date'));
  if (!date || !/^20(?:1[4-9]|2[0-6])-/.test(date)) return null;
  const rawAmount = get('amount','amount (usd)');
  const amount = normalizeAmount(rawAmount);
  if (!Number.isFinite(amount)) return null;
  const category = get('category').trim();
  const description = get('original description','description','transaction description').trim();
  if (!description) return null;
  const vendorDescription = filled(get('vendor description','standardized description','merchant'),description);
  const account = get('account').trim() || (pnc ? 'PNC checking export' : apple ? 'Apple Card October export' : fileName);
  let kind = get('type','kind').toLowerCase().trim();
  if (pnc) {
    if (/^(savings|transfers|credit card payments|loans)$/i.test(category)) kind='transfer';
    else if (/^(paychecks|other income)$/i.test(category) || amount > 0) kind='income';
    else kind='expense';
  } else if (apple) kind = kind === 'purchase' ? 'expense' : kind === 'return' ? 'refund' : 'review';
  else if (!['expense','income','transfer','refund','review','reimbursement','tax_refund','credit'].includes(kind)) kind = amount < 0 ? 'expense' : 'review';
  const suggestedCategory=filled(category,kind==='expense'?'Miscellaneous purchases':kind==='income'?'Other receipt':kind==='refund'?'Purchase refund':kind==='tax_refund'?'Prior-year tax refund':kind==='reimbursement'?'Reimbursement':kind==='credit'?'Card credit':'Balance transfer');
  return { id:crypto.randomUUID(), date, description, vendorDescription,
    businessStatement:filled(get('business statement','business purpose'),'Purpose not established; review source'),
    amount, category:suggestedCategory, turbotaxCategory:filled(get('turbotax category','schedule c category'),kind==='expense'?'Other expenses - review':'Excluded or income - review'),
    expenseType:filled(get('expense type'),kind==='expense'?'Needs review':kind==='income'?'Income':'Excluded'), naicsCode:filled(get('naics code'),'Industry review required'),
    irsCode:filled(get('irs code'),kind==='expense'?'Review - §162 business use or §262 personal expense':kind==='income'?'26 U.S.C. §61 - Gross income':'Excluded - Not an Expense'),
    account, kind, entity:get('entity','business entity').trim() || 'Unassigned',
    sourceTaxLabel:filled(get('source tax label','taxable category','tax description'),'Not provided by source'),
    receiptStatus:get('receipt status').trim() || 'Unknown', verified:false,
    source:'import:'+fileName, locked:false };
}
async function importCsv(file) {
  const records = parseCsv(await file.text());
  if (records.length < 2) { showToast('CSV has no transaction rows.'); return; }
  const headers = records[0].map((name,i) => i ? name.trim().toLowerCase() : name.replace(/^\uFEFF/,'').trim().toLowerCase());
  const existingKeys = new Set(transactions.map(fingerprint));
  let added=0, skipped=0;
  for (const cells of records.slice(1)) {
    const record = Object.fromEntries(headers.map((name,i) => [name,(cells[i] || '').trim()]));
    const row = csvRecordToTransaction(record,file.name);
    if (!row || existingKeys.has(fingerprint(row))) { skipped++; continue; }
    transactions.push(row); added++;
  }
  if (added) { save(); renderAll(); }
  showToast(`Imported ${added} rows. Skipped ${skipped} invalid, out-of-range, or matching rows.`);
}
function csvEscape(value) { const s=String(value ?? ''); return /[",\n\r]/.test(s) ? `"${s.replaceAll('"','""')}"` : s; }
function downloadCsv(name, rows) {
  const blob = new Blob([rows.map(row => row.map(csvEscape).join(',')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob), link=document.createElement('a'); link.href=url; link.download=name; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function setupEvents() {
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click',()=>switchView(button.dataset.view)));
  $('#searchInput').addEventListener('input',()=>{page=1;renderLedger();});
  $('#kindFilter').addEventListener('change',()=>{page=1;renderLedger();});
  $('#monthFilter').addEventListener('change',()=>{page=1;renderLedger();});
  $('#prevPage').addEventListener('click',()=>{page--;renderLedger();});
  $('#nextPage').addEventListener('click',()=>{page++;renderLedger();});
  $('#ledgerBody').addEventListener('click',event=>{const button=event.target.closest('[data-edit]');if(button)openEditor(button.dataset.edit);});
  $('#addButton').addEventListener('click',()=>openEditor());
  $('#closeDialog').addEventListener('click',()=>$('#editDialog').close());
  $('#editForm').addEventListener('submit',event=>{
    if (event.submitter?.value !== 'save') return;
    event.preventDefault(); const form=event.currentTarget, fields=form.elements;
    const next={id:editingId || crypto.randomUUID(),date:fields.date.value,description:fields.description.value.trim(),
      vendorDescription:fields.vendorDescription.value.trim() || fields.description.value.trim(),businessStatement:fields.businessStatement.value.trim() || 'Purpose not established; review source',
      amount:Number(fields.amount.value),kind:fields.kind.value,category:fields.category.value.trim() || 'Miscellaneous purchases',
      turbotaxCategory:fields.turbotaxCategory.value.trim() || 'Other expenses - review',expenseType:fields.expenseType.value,
      naicsCode:fields.naicsCode.value.trim() || 'Industry review required',irsCode:fields.irsCode.value.trim() || 'Review - tax treatment to confirm',
      account:fields.account.value.trim(),entity:fields.entity.value,
      receiptStatus:fields.receiptStatus.value,sourceTaxLabel:fields.sourceTaxLabel.value.trim() || 'Not provided by source',
      verified:false,userEdited:true,source:editingId ? (transactions.find(row=>row.id===editingId)?.source || 'manual') : 'manual',locked:false};
    const index=transactions.findIndex(row=>row.id===editingId);
    if(index>=0)transactions[index]=next;else transactions.push(next);
    save();renderAll();$('#editDialog').close();showToast(index>=0?'Transaction saved.':'Transaction added.');
  });
  $('#deleteButton').addEventListener('click',()=>{if(!editingId)return;transactions=transactions.filter(row=>row.id!==editingId);save();renderAll();$('#editDialog').close();showToast('Transaction deleted.');});
  $('#csvInput').addEventListener('change',async event=>{const file=event.target.files?.[0];if(file)await importCsv(file);event.target.value='';});
  $('#exportButton').addEventListener('click',()=>{
    const snapshot={...data,transactions};
    const blob=new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='financial-record-private-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  $('#taxExportButton').addEventListener('click',()=>downloadCsv('financial-record-14-column-ledger.csv',[
    ['Transaction Date','Month','Quarter','Year','Original Description','Vendor Description','Business Statement','Amount (USD)','Bank Account','Expense Category','TurboTax Category','Expense Type','NAICS Code','IRS Code'],
    ...transactions.map(row=>[formatLedgerDate(row.date),monthNames[Number(row.date?.slice(5,7))-1] || 'N/A',`Q${Math.ceil(Number(row.date?.slice(5,7))/3)}`,
      row.date?.slice(0,4) || 'N/A',row.description,row.vendorDescription || 'N/A',row.businessStatement || 'N/A',
      formatLedgerAmount(row.amount),row.account,row.category || 'N/A',row.turbotaxCategory || 'N/A',row.expenseType || 'N/A',row.naicsCode || 'N/A',row.irsCode || 'N/A'])]));
  $('#templateButton').addEventListener('click',()=>downloadCsv('financial-record-template.csv',[['date','original description','vendor description','business statement','amount','account','category','turbotax category','expense type','naics code','irs code','type'],['2026-11-13','Example purchase','Example vendor','Purpose not established; review source','25.00','Example card','Groceries','Personal expense - review','Needs review','Industry review required','Review - tax treatment to confirm','expense']]));
  $('#dataPackInput').addEventListener('change',async event=>{const file=event.target.files?.[0];if(file)await loadDataPack(file);event.target.value='';});
  setupAdvancedEvents();
}
async function loadDataPack(file) {
  try {
    const incoming=JSON.parse(await file.text());
    if(!Array.isArray(incoming.transactions)||!Array.isArray(incoming.historical)||!Array.isArray(incoming.sources)) throw Error('Invalid data pack structure');
    const nextRows=mergeUserRows(incoming.transactions,transactions,incoming.migrationBaseline2026||{});
    await writeStoredPack({...incoming,transactions:nextRows});
    data=incoming;transactions=nextRows;
    $('#onboarding').hidden=true;switchView('overview');renderAll();showToast('Private data pack loaded in this browser.');
  } catch(error) { showToast(`Data pack could not load: ${error.message}`); }
}
async function fetchSeed() {
  const compressed=await fetch('data/seed.json.gz');
  if(compressed.ok) {
    const bytes=new Uint8Array(await compressed.arrayBuffer());
    if(bytes[0]===0x1f && bytes[1]===0x8b) {
      if(typeof DecompressionStream==='undefined') throw Error('This browser cannot open the protected data pack. Use a current Chrome, Edge, Firefox, or Safari browser.');
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(stream).json();
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  const response=await fetch('data/seed.json');
  if(!response.ok)throw Error('Seed data could not be loaded');
  return response.json();
}
async function start() {
  try {
    const seed=await fetchSeed();
    let stored;
    try { stored=await readStoredPack(); } catch { stored=null; }
    if(!stored) {
      try {
        const old=JSON.parse(localStorage.getItem(DATA_KEY) || 'null');
        const edits=JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        if(old?.private) stored={...old,transactions:Array.isArray(edits)?edits:old.transactions};
      } catch { stored=null; }
    }
    if(seed.private && (!stored || Number(seed.version)>Number(stored.version))) {
      data=seed;
      transactions=mergeUserRows(seed.transactions,stored?.transactions,seed.migrationBaseline2026||{});
      if(stored?.taxPlan && typeof stored.taxPlan==='object') data.taxPlan=stored.taxPlan;
      if(stored) save();
    } else {
      data=stored || seed;
      transactions=data.transactions;
    }
    if(!Array.isArray(transactions))transactions=data.transactions;
    setupEvents();
    if(!data.private){document.querySelectorAll('.view').forEach(el=>el.classList.remove('active'));$('#onboarding').hidden=false;}
    else renderAll();
  } catch(error) {
    document.querySelector('.main').innerHTML=`<div class="section-block"><h1>Dashboard data could not load</h1><p>Start the local server from this folder with <code>python3 -m http.server 8765 --bind 127.0.0.1</code>, then open <code>http://127.0.0.1:8765/</code>.</p><p>${escapeHtml(error.message)}</p></div>`;
  }
}
document.addEventListener('DOMContentLoaded',start);
