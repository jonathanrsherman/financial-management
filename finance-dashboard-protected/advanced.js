const TAX_BRACKETS_2026 = {
  single:[[12400,.10],[50400,.12],[105700,.22],[201775,.24],[256225,.32],[640600,.35],[Infinity,.37]],
  joint:[[24800,.10],[100800,.12],[211400,.22],[403550,.24],[512450,.32],[768700,.35],[Infinity,.37]],
};
const STANDARD_2026 = {single:16100,joint:32200};
const DONUT_COLORS = ['#c52b32','#ee9d97','#302f3c','#8d5065','#f0c8bb','#586487','#dcdce2'];
const TAX_FIELDS = ['taxFiling','taxWages','taxSsWages','taxScheduleC','taxK1','taxOtherIncome','taxItemized','taxAboveLine','taxCredits','taxWithheld','taxPayments'];
let accountingPage = 1;

function setSelectOptions(id,values,label,display) {
  const element=$(id), old=element.value;
  element.innerHTML=`<option value="all">${escapeHtml(label)}</option>` + values.map(value=>`<option value="${escapeHtml(value)}">${escapeHtml(display(value))}</option>`).join('');
  element.value=values.map(String).includes(old)?old:'all';
}
function populateAdvancedFilters() {
  const years=(data.year_coverage||[]).map(row=>row.year);
  setSelectOptions('#yearFilter',years,'All years',String);
  setSelectOptions('#historyYear',years,'All years',String);
  setSelectOptions('#overviewYear',years,'All years',String);
  setSelectOptions('#accountingYear',years,'All years',String);
  if ($('#overviewYear').value==='all') $('#overviewYear').value=years.includes(2025)?'2025':String(years.at(-1)||'all');
  if ($('#historyYear').value==='all') $('#historyYear').value=years.includes(2025)?'2025':String(years.at(-1)||'all');
  setSelectOptions('#monthFilter',Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0')),'All months',v=>monthNames[Number(v)-1]);
  const entities=['Unassigned',...(data.entities||[]).map(row=>row.name)];
  setSelectOptions('#entityFilter',entities,'All entities',String);
  setSelectOptions('#accountingEntity',entities,'All entities',String);
  const edit=$('#editEntity'), oldEntity=edit.value;
  edit.innerHTML=entities.map(name=>`<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  edit.value=entities.includes(oldEntity)?oldEntity:'Unassigned';
  const providers=[...new Set((data.source_files||[]).map(row=>row.provider))].sort();
  setSelectOptions('#statementProvider',providers,'All providers',String);
  const accounts=[...new Set((data.statements||[]).map(row=>row.account))].sort();
  setSelectOptions('#statementCheckAccount',accounts,'All checked accounts',String);
  const fileYears=[...new Set((data.source_files||[]).map(row=>row.year).filter(Boolean))].sort();
  setSelectOptions('#statementYear',fileYears,'All years',String);
}
function relativeCutoff(value) {
  if(value==='all') return '';
  const date=new Date(); date.setHours(0,0,0,0);
  if(value==='180') date.setMonth(date.getMonth()-6);
  else if(value==='365') date.setFullYear(date.getFullYear()-1);
  else date.setDate(date.getDate()-Number(value));
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function readLedgerCriteria() {
  return {year:$('#yearFilter').value,quarter:$('#quarterFilter').value,entity:$('#entityFilter').value,
    field:$('#fieldFilter').value,needle:$('#fieldQuery').value.trim().toLowerCase(),
    from:$('#dateFrom').value,to:$('#dateTo').value,cutoff:relativeCutoff($('#periodFilter').value),
    min:$('#amountMin').value,max:$('#amountMax').value};
}
function advancedFilter(row,{year,quarter,entity,field,needle,from,to,cutoff,min,max}) {
  return (year==='all'||row.date?.slice(0,4)===year) &&
    (quarter==='all'||String(Math.ceil(Number(row.date?.slice(5,7))/3))===quarter) &&
    (entity==='all'||(row.entity||'Unassigned')===entity) &&
    (!needle||(field==='all'?Object.values(row).join(' '):String(row[field]||'')).toLowerCase().includes(needle)) &&
    (!from||row.date>=from) && (!to||row.date<=to) && (!cutoff||row.date>=cutoff) &&
    (min===''||Number(row.amount)>=Number(min)) && (max===''||Number(row.amount)<=Number(max));
}
function chartGroupValue(row,field) {
  if(field==='year') return row.date?.slice(0,4)||'Unknown';
  if(field==='quarter') return `Q${Math.ceil(Number(row.date?.slice(5,7))/3)}`;
  if(field==='month') return monthNames[Number(row.date?.slice(5,7))-1]||'Unknown';
  const value=String(row[field]||'N/A').trim();
  return value||'N/A';
}
// Historical workbooks stage income, card payments, transfers, and duplicate-looking
// records as review rows. Keep every row in the ledger; limit visual cost charts
// to candidate charges and collapse only likely repeated workbook entries.
function candidateChargeRows(rows) {
  const excludedCategory=/income|payroll|payment|transfer|retirement|investment|loan|refund|reimburs|credit card|principal|savings|deposits|withdrawal|balance|asset|cash advance/i;
  const excludedDescription=/card payment|online payment|epay|ach pmt|web pmt|payment thank|transferin|transferout|payroll|direct deposit|bank atm deposit|credit crd|buyer credit payment|electronic payment/i;
  const seen=new Map(), result=[];
  for(const row of rows) {
    if(row.kind!=='expense'&&row.kind!=='review') continue;
    if(row.kind==='review'&&(excludedCategory.test(row.category||'')||excludedDescription.test(row.description||''))) continue;
    const amount=Math.abs(Number(row.amount)||0);
    if(!amount) continue;
    const key=[row.date,row.account,amount.toFixed(2)].join('|');
    const description=String(row.description||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const previous=seen.get(key)||[];
    if(row.kind==='review'&&amount>=100&&description.length>=15&&previous.some(item=>item.kind==='review'&&item.description.slice(0,15)===description.slice(0,15))) continue;
    previous.push({kind:row.kind,description});seen.set(key,previous);
    result.push(row);
  }
  return result;
}
function groupedAmounts(rows,field) {
  const groups=new Map();
  for(const row of rows) {
    const key=chartGroupValue(row,field), prev=groups.get(key)||{label:key,amount:0,count:0};
    prev.amount+=Math.abs(Number(row.amount)||0); prev.count++; groups.set(key,prev);
  }
  return [...groups.values()].sort((a,b)=>b.amount-a.amount||b.count-a.count);
}
function drawBreakdown(target,groups,maxRows=12) {
  const top=groups.slice(0,maxRows),max=Math.max(1,...top.map(row=>row.amount));
  $(target).innerHTML=top.map(row=>`<div class="breakdown-row" title="${escapeHtml(row.label)}"><span>${escapeHtml(row.label)}</span><span class="breakdown-track"><i style="width:${(row.amount/max*100).toFixed(1)}%"></i></span><strong>${money(row.amount)}</strong><small>${row.count.toLocaleString()} rows</small></div>`).join('')||'<p>No dated rows for this selection.</p>';
}
function renderCountChart(target) {
  const items=(data.year_coverage||[]),width=1000,height=205,left=44,right=12,top=15,bottom=42;
  const max=Math.max(1,...items.map(row=>row.rows)),step=(width-left-right)/items.length;
  let svg=`<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Dated source rows by year, 2014 to 2026">`;
  items.forEach((row,i)=>{
    const barH=row.rows/max*(height-top-bottom), x=left+i*step+step*.2, y=height-bottom-barH;
    svg+=`<rect x="${x}" y="${y}" width="${step*.6}" height="${barH}" fill="${row.rows?'#c52b32':'#e3e4e8'}"><title>${row.year}: ${row.rows.toLocaleString()} dated rows</title></rect><text class="chart-label" x="${left+i*step+step*.5}" y="${height-18}" text-anchor="middle">${String(row.year).slice(2)}</text>`;
  });
  svg+='</svg>';$(target).innerHTML=svg;
}
function renderDonut() {
  const year=$('#overviewYear').value,field=$('#overviewGroup').value;
  const rows=candidateChargeRows(transactions.filter(row=>year==='all'||row.date?.startsWith(year+'-')));
  const groups=groupedAmounts(rows,field),top=groups.slice(0,6);
  if(groups.length>6) top.push({label:'Other',amount:groups.slice(6).reduce((sum,row)=>sum+row.amount,0),count:groups.slice(6).reduce((sum,row)=>sum+row.count,0)});
  const total=top.reduce((sum,row)=>sum+row.amount,0);
  if(!total){$('#overviewDonut').innerHTML='<p>No source rows for this selection.</p>';return;}
  let progress=0;
  const segments=top.map((row,i)=>{const start=progress;progress+=row.amount/total*100;return `${DONUT_COLORS[i]} ${start.toFixed(2)}% ${progress.toFixed(2)}%`;});
  $('#overviewDonut').innerHTML=`<div class="donut-ring" role="img" aria-label="Candidate charges by ${escapeHtml(field)}" style="background:conic-gradient(${segments.join(',')})"><div class="donut-hole"><strong>${money(total)}</strong><span>candidate charges</span></div></div><div class="donut-legend">${top.map((row,i)=>`<div><i style="background:${DONUT_COLORS[i]}"></i><span title="${escapeHtml(row.label)}">${escapeHtml(row.label)}</span><strong>${money(row.amount)}</strong></div>`).join('')}</div>`;
}
function renderRecent() {
  const cutoff=relativeCutoff($('#overviewRecentPeriod').value);
  const rows=transactions.filter(row=>row.date>=cutoff).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id)).slice(0,30);
  $('#recentBody').innerHTML=rows.map(row=>`<tr><td>${escapeHtml(formatLedgerDate(row.date))}</td><td>${escapeHtml(row.description)}</td><td>${escapeHtml(row.account)}</td><td>${escapeHtml(row.category||'N/A')}</td><td>${escapeHtml(formatLedgerAmount(row.amount))}</td></tr>`).join('')||'<tr><td colspan="5">No loaded transactions in this period.</td></tr>';
}
function renderYearCoverage() {
  renderCountChart('#yearCountChart');renderCountChart('#coverageChart');
  const twelve=(data.year_coverage||[]).filter(row=>row.year>=2014&&row.year<=2025),withRows=twelve.filter(row=>row.rows>0).length;
  const percent=twelve.length?withRows/twelve.length*100:0;
  $('#coverageCircle').innerHTML=`<div class="coverage-ring" style="background:conic-gradient(#c52b32 0 ${percent.toFixed(1)}%,#e3e4e8 ${percent.toFixed(1)}% 100%)"><div><strong>${withRows}/${twelve.length}</strong><span>years</span></div></div><p>Years with dated source rows. A year with rows may still be incomplete or unreconciled.</p>`;
  $('#yearCoverageBody').innerHTML=(data.year_coverage||[]).filter(row=>row.year<=2025).map(row=>`<tr><td>${row.year}</td><td>${row.rows.toLocaleString()}</td><td>${money(candidateChargeRows(transactions.filter(item=>item.date?.startsWith(row.year+'-'))).reduce((sum,item)=>sum+Math.abs(Number(item.amount)||0),0))}</td><td>${escapeHtml(row.status)}</td></tr>`).join('');
  $('#budgetPlanNotes').textContent=(data.budget_plans||[]).map(row=>`${row.year}: ${row.months} projected months; planned income ${money(row.projected_income)} and planned costs ${money(row.projected_costs)}. These are not actual results.`).join(' ');
  const year=$('#historyYear').value,field=$('#historyGroup').value;
  drawBreakdown('#historyBreakdown',groupedAmounts(candidateChargeRows(transactions.filter(row=>year==='all'||row.date?.startsWith(year+'-'))),field),18);
}
function renderClassificationAudit() {
  const rows=transactions.filter(row=>row.date?.startsWith('2026-'));
  const baseline=Object.values(data.migrationBaseline2026||{});
  const previousSpend=baseline.filter(row=>row[5]==='expense').reduce((sum,row)=>sum+Math.abs(Number(row[4])||0),0)-baseline.filter(row=>row[5]==='refund').reduce((sum,row)=>sum+Math.abs(Number(row[4])||0),0);
  const previousIncome=baseline.filter(row=>row[5]==='income').reduce((sum,row)=>sum+Math.abs(Number(row[4])||0),0);
  const current=summary();
  const blankFields=['vendorDescription','businessStatement','category','turbotaxCategory','expenseType','naicsCode','irsCode','sourceTaxLabel'];
  const blanks=rows.reduce((sum,row)=>sum+blankFields.filter(field=>!row[field]||String(row[field]).toUpperCase()==='N/A').length,0);
  const low=rows.filter(row=>row.categoryConfidence==='low').length;
  const byAccount=new Map();
  for(const row of rows){const item=byAccount.get(row.account)||{count:0,expenses:0,refunds:0,income:0};item.count++;
    if(row.kind==='expense')item.expenses+=Math.abs(Number(row.amount)||0);
    if(row.kind==='refund')item.refunds+=Math.abs(Number(row.amount)||0);
    if(row.kind==='income')item.income+=Math.abs(Number(row.amount)||0);
    byAccount.set(row.account,item);}
  const accountRows=[...byAccount].sort((a,b)=>a[0].localeCompare(b[0])).map(([name,item])=>`<tr><td>${escapeHtml(name)}</td><td>${item.count.toLocaleString()}</td><td>${moneyExact(item.expenses)}</td><td>${moneyExact(item.refunds)}</td><td>${moneyExact(item.expenses-item.refunds)}</td><td>${moneyExact(item.income)}</td></tr>`).join('');
  const excluded=kind=>rows.filter(row=>row.kind===kind).reduce((sum,row)=>sum+Math.abs(Number(row.amount)||0),0);
  $('#classificationAudit').innerHTML=`<p>The earlier view counted ${moneyExact(previousSpend)} in spending and ${moneyExact(previousIncome)} in income because most card charges were still labeled “review,” while some card payments and tax refunds were counted incorrectly. Reclassifying the same ${rows.length.toLocaleString()} source rows produces <strong>${moneyExact(current.spend)} recorded spending</strong> and <strong>${moneyExact(current.income)} payroll, interest, and royalty receipts</strong>. No transaction amounts or dates were changed.</p><div class="table-scroller"><table class="history-table"><thead><tr><th>Account</th><th>Rows</th><th>Charges and fees</th><th>Purchase refunds</th><th>Net recorded spending</th><th>Receipts</th></tr></thead><tbody>${accountRows}</tbody></table></div><p class="audit-note">Outside these totals: ${moneyExact(excluded('tax_refund'))} prior-year tax refunds, ${moneyExact(excluded('reimbursement'))} reimbursements, ${moneyExact(excluded('credit'))} card credits, and internal transfers or debt payments. The ${blankFields.length} classification fields have <strong>${blanks} N/A or blank values</strong> across 2026 rows; ${low} rows use a broad fallback category. All new categories remain provisional, and bank/card coverage is incomplete.</p>`;
}
function renderAccounting() {
  const entities=data.entities||[];
  $('#entityCards').innerHTML=entities.map(entity=>{
    const count=transactions.filter(row=>row.entity===entity.name).length;
    return `<div class="entity-card"><h3>${escapeHtml(entity.name)}</h3><p>${escapeHtml(entity.type)}</p><p>${count.toLocaleString()} attributed rows</p><span class="source-status">${escapeHtml(entity.status)}</span></div>`;
  }).join('');
  const selected=$('#accountingEntity').value,year=$('#accountingYear').value;
  const rows=transactions.filter(row=>(selected==='all'||(row.entity||'Unassigned')===selected)&&(year==='all'||row.date?.startsWith(year+'-'))).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
  const pageSize=60,pages=Math.max(1,Math.ceil(rows.length/pageSize));
  accountingPage=Math.max(1,Math.min(accountingPage,pages));
  const attributed=rows.filter(row=>(row.entity||'Unassigned')!=='Unassigned').length;
  $('#entitySummary').innerHTML=`<div><span>Source rows</span><strong>${rows.length.toLocaleString()}</strong></div><div><span>Attributed to an entity</span><strong>${attributed.toLocaleString()}</strong></div><div><span>Verified classifications</span><strong>${rows.filter(row=>row.verified).length.toLocaleString()}</strong></div>`;
  $('#accountingBody').innerHTML=rows.slice((accountingPage-1)*pageSize,accountingPage*pageSize).map(row=>{
    const cells=[formatLedgerDate(row.date),monthNames[Number(row.date?.slice(5,7))-1]||'N/A',`Q${Math.ceil(Number(row.date?.slice(5,7))/3)}`,row.date?.slice(0,4)||'N/A',row.description,row.vendorDescription||'N/A',row.businessStatement||'N/A',formatLedgerAmount(row.amount),row.account,row.category||'N/A',row.turbotaxCategory||'N/A',row.expenseType||'N/A',row.naicsCode||'N/A',row.irsCode||'N/A',row.entity||'Unassigned',row.kind,row.sourceTaxLabel||'N/A',row.receiptStatus||'Unknown',row.source||'N/A',row.verified?'Yes':'No'];
    return `<tr>${cells.map(value=>`<td>${escapeHtml(value)}</td>`).join('')}</tr>`;
  }).join('')||'<tr><td colspan="20">No rows for this entity and year.</td></tr>';
  const first=rows.length?(accountingPage-1)*pageSize+1:0,last=Math.min(rows.length,accountingPage*pageSize);
  $('#accountingCount').textContent=`Showing ${first.toLocaleString()}–${last.toLocaleString()} of ${rows.length.toLocaleString()} rows. Use the Activity ledger to search and edit a row.`;
  $('#accountingPageLabel').textContent=`${accountingPage} of ${pages}`;
  $('#accountingPrev').disabled=accountingPage<=1;
  $('#accountingNext').disabled=accountingPage>=pages;
}
function renderStatementInventory() {
  const provider=$('#statementProvider').value,year=$('#statementYear').value,query=$('#statementSearch').value.toLowerCase().trim();
  const files=(data.source_files||[]).filter(row=>(provider==='all'||row.provider===provider)&&(year==='all'||String(row.year)===year)&&(!query||`${row.provider} ${row.file}`.toLowerCase().includes(query)));
  $('#statementInventoryBody').innerHTML=files.map(row=>`<tr><td>${escapeHtml(row.provider)}</td><td>${row.url&&/^https:\/\//i.test(row.url)?`<a href="${escapeHtml(row.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(row.file)}</a>`:escapeHtml(row.file)}</td><td>${row.year||'Unknown'}</td><td>${escapeHtml(row.location||'Local')}</td><td>${escapeHtml(row.status)}</td></tr>`).join('')||'<tr><td colspan="5">No matching files in the source inventory.</td></tr>';
  $('#statementInventoryCount').textContent=`${files.length.toLocaleString()} matching local and connected Drive files. This inventory does not mean that each statement has been extracted or reconciled.`;
}
function renderSourceCoverage() {
  const coverage=data.year_coverage||[];
  const max=Math.max(1,...coverage.map(row=>row.rows));
  $('#sourceCoverage').innerHTML=coverage.map(row=>`<div class="breakdown-row"><span>${row.year} · ${escapeHtml(row.status)}</span><span class="breakdown-track"><i style="width:${(row.rows/max*100).toFixed(1)}%"></i></span><strong>${row.rows.toLocaleString()} rows</strong><small>${row.rows?'staged':'gap'}</small></div>`).join('');
  const without=coverage.filter(row=>row.rows===0||row.rows<100).map(row=>`${row.year}: ${row.status}; ${row.rows} dated rows.`);
  const missing=(data.entities||[]).filter(entity=>!transactions.some(row=>row.entity===entity.name)).map(entity=>`${entity.name}: no transactions attributed to this legal entity yet.`);
  const inventory=(data.source_files||[]);
  const needed=['Fidelity Investments','Revolut','Square','Synchrony Bank','TD Bank','The Orchard','TuneCore','United Healthcare','Vanguard','Venmo','Nordstrom'].filter(name=>!inventory.some(row=>row.provider.toLowerCase()===name.toLowerCase()));
  const gaps=[...without,...(data.import_gaps||[]),...missing,`Indexed local and connected Drive files: ${inventory.length}. Most have not been reconciled to transaction rows.`,...needed.map(name=>`${name}: no source file found in the current local or connected Drive inventory.`)];
  $('#sourceGaps').innerHTML=gaps.map(gap=>`<li>${escapeHtml(gap)}</li>`).join('');
}
function progressiveTax(income,brackets) {
  let lower=0,total=0;
  for(const [upper,rate] of brackets){const slice=Math.max(0,Math.min(income,upper)-lower);total+=slice*rate;lower=upper;if(income<=upper)break;}
  return total;
}
function businessExpenseModel(rows) {
  const current=rows.filter(row=>row.date?.startsWith('2026-'));
  const expenses=current.filter(row=>row.kind==='expense');
  const refunds=current.filter(row=>row.kind==='refund');
  const grossExpenses=expenses.reduce((sum,row)=>sum+Math.abs(Number(row.amount)||0),0);
  const refundOffsets=refunds.reduce((sum,row)=>sum+Math.abs(Number(row.amount)||0),0);
  const meals=expenses.filter(row=>/dining|meals/i.test(row.category||''))
    .reduce((sum,row)=>sum+Math.abs(Number(row.amount)||0),0);
  return {expenseRows:expenses.length,refundRows:refunds.length,grossExpenses,refundOffsets,
    netExpenses:Math.max(0,grossExpenses-refundOffsets),meals,
    mealsAdjusted:Math.max(0,grossExpenses-refundOffsets-meals*.5)};
}
function autoTaxModel(evidence,rows=transactions) {
  const p=evidence.employment_projection_2026,stub=evidence.thread_paystub;
  const wages=p.wef.projected_wages+p.thread.projected_wages+p.densu.projected_wages;
  const unemployment=p.unemployment.projected_income;
  const knownBusinessReceipts=Number(evidence.groover_deposit)||0;
  const totalIncome=wages+unemployment+knownBusinessReceipts;
  const taxableIncome=Math.max(0,totalIncome-STANDARD_2026.single);
  const incomeTax=progressiveTax(taxableIncome,TAX_BRACKETS_2026.single);
  const knownWithholding=stub.federal_withheld_ytd;
  const otherWages=p.wef.projected_wages+p.densu.projected_wages;
  const businessExpenses=businessExpenseModel(rows);
  const scenarios=[.10,.15,.20].map(rate=>({rate,
    assumedOtherWithholding:otherWages*rate,
    conditionalResult:knownWithholding+otherWages*rate-incomeTax}));
  const deductionScenarios=[
    {label:'No expense deduction yet',deduction:0,description:'Business use and entity allocation pending'},
    {label:'Meals-adjusted illustration',deduction:businessExpenses.mealsAdjusted,description:'50% of meal-labeled charges; all other net charges assumed currently deductible'},
    {label:'Full-cost mathematical ceiling',deduction:businessExpenses.netExpenses,description:'Every net charge assumed currently deductible'},
  ].map(item=>({ ...item,
    tax:progressiveTax(Math.max(0,totalIncome-item.deduction-STANDARD_2026.single),TAX_BRACKETS_2026.single),
  })).map(item=>({ ...item,results:scenarios.map(row=>knownWithholding+row.assumedOtherWithholding-item.tax)}));
  return {projection:p,wages,unemployment,totalIncome,taxableIncome,incomeTax,knownWithholding,
    knownBusinessReceipts,businessExpenses,deductionScenarios,otherWages,
    missingWithholdingForBreakEven:Math.max(0,incomeTax-knownWithholding),scenarios};
}
function renderTaxEvidence() {
  const evidence=data.tax_evidence;
  if(!evidence?.employment_projection_2026){$('#taxEvidence').innerHTML='<p>Load the private data pack to see the 2026 income projection.</p>';$('#taxForecast').innerHTML='';$('#taxGapAnalysis').innerHTML='';return;}
  const model=autoTaxModel(evidence),p=model.projection,stub=evidence.thread_paystub;
  const signed=value=>value>=0?`${moneyExact(value)} refund`:`${moneyExact(-value)} due`;
  const cards=[
    ['Projected 2026 wages',model.wages,'WEF and Densu salaries prorated; Thread uses the Gusto paystub wage proxy.'],
    ['2026 business-use claim',model.businessExpenses.netExpenses,`${model.businessExpenses.expenseRows} expense rows less ${model.businessExpenses.refundRows} refund rows; 100% business use reported by Jonathan.`],
    ['Federal withholding documented',model.knownWithholding,'Thread Gusto paystub through October 15 only.'],
    ['Illustrative federal refund',model.deductionScenarios[1].results[1],'Meals-adjusted case with 15% assumed WEF and Densu withholding; actual result may differ.'],
  ];
  $('#taxEvidence').innerHTML=cards.map(([label,value,note])=>`<div><span>${escapeHtml(label)}</span><strong>${moneyExact(value)}</strong><small>${escapeHtml(note)}</small></div>`).join('');
  const incomeRows=[
    [p.wef.name,'Jan 1–Jul 10',p.wef.projected_wages,'Salary prorated; W-2 unavailable'],
    [p.thread.name,'Jul 20–Oct 2',p.thread.projected_wages,'Gusto federal wage proxy through Oct 15'],
    [p.unemployment.name,'Oct 5–Nov 29',p.unemployment.projected_income,'Approximate monthly benefit prorated'],
    [p.densu.name,'Nov 30–Dec 31',p.densu.projected_wages,'Salary prorated; future paystubs unavailable'],
    ['Groover deposit','2026',model.knownBusinessReceipts,'Observed net business deposit; gross receipts and other revenue unverified'],
  ].map(([name,dates,value,basis])=>`<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(dates)}</td><td>${moneyExact(value)}</td><td>${escapeHtml(basis)}</td></tr>`).join('');
  const scenarioRows=model.deductionScenarios.map(row=>`<tr><td>${escapeHtml(row.label)}<small>${escapeHtml(row.description)}</small></td><td>${moneyExact(row.deduction)}</td><td>${moneyExact(row.tax)}</td>${row.results.map(result=>`<td><strong>${escapeHtml(signed(result))}</strong></td>`).join('')}</tr>`).join('');
  const allCategorized=transactions.filter(row=>row.date?.startsWith('2026-')&&row.kind==='expense');
  const suspectedFunding=/^(BANK OF AMERICA PAYMENT|REVOLUT\*\*|ATM WITHDRAWAL)/i;
  const categorized=allCategorized.filter(row=>!suspectedFunding.test(row.description||''));
  const unreviewed=transactions.filter(row=>row.date?.startsWith('2026-')&&row.kind==='review');
  const broadCategories=transactions.filter(row=>row.date?.startsWith('2026-')&&row.categoryConfidence==='low').length;
  const categories=new Map();
  for(const row of categorized){const key=row.category||'Uncategorized';const item=categories.get(key)||{amount:0,rows:0};item.amount+=Math.abs(Number(row.amount)||0);item.rows++;categories.set(key,item);}
  const top=[...categories].sort((a,b)=>b[1].amount-a[1].amount).slice(0,8);
  const categoryRows=top.map(([name,item])=>`<tr><td>${escapeHtml(name)}</td><td>${item.rows}</td><td>${moneyExact(item.amount)}</td><td>Needs entity and business-purpose review</td></tr>`).join('');
  const totalCategorized=categorized.reduce((sum,row)=>sum+Math.abs(Number(row.amount)||0),0);
  $('#taxForecast').innerHTML=`<div class="tax-preview"><div><span>Meals-adjusted 2026 federal income tax</span><strong>${money(model.deductionScenarios[1].tax)}</strong><p>Illustrative single-filer tax after ${moneyExact(model.businessExpenses.mealsAdjusted)} in assumed allowable business costs. It includes ${moneyExact(model.knownBusinessReceipts)} of observed Groover receipts and uses the ${money(STANDARD_2026.single)} standard deduction. Entity-level losses and other income remain unverified.</p></div><div class="tax-preview-side"><b>Conditional federal refund</b><p>At 15% assumed WEF and Densu federal withholding, this scenario gives <strong>${escapeHtml(signed(model.deductionScenarios[1].results[1]))}</strong>. The full-cost mathematical ceiling is ${escapeHtml(signed(model.deductionScenarios[2].results[1]))}. Actual withholding and eligible deductions may differ.</p></div></div>
  <div class="tax-forecast-head"><h3>How projected income is built</h3><p>Employment dates and salary rates are Jonathan's November 13 inputs. WEF and Densu are prorated by calendar days. Thread uses the actual Gusto paystub wage proxy through October 15 and projects no further Thread checks after the reported October 2 end date. Unemployment is taxable federal income, estimated from about ${moneyExact(p.unemployment.monthly_amount)} per month. Reconcile all four lines to final W-2s and Form 1099-G.</p></div>
  <div class="table-scroller"><table class="history-table"><thead><tr><th>Source</th><th>2026 period</th><th>Projected federal income</th><th>Basis</th></tr></thead><tbody>${incomeRows}</tbody></table></div>
  <div class="tax-forecast-head"><h3>Conditional federal refund scenarios</h3><p>Your 100% business-use claim covers ${model.businessExpenses.expenseRows} expense rows totaling ${moneyExact(model.businessExpenses.grossExpenses)}. ${model.businessExpenses.refundRows} refunds or fee reversals offset ${moneyExact(model.businessExpenses.refundOffsets)}, leaving ${moneyExact(model.businessExpenses.netExpenses)} net. Meal-labeled charges total ${moneyExact(model.businessExpenses.meals)}; the middle case applies the usual 50% meal limitation and assumes every other net charge is currently deductible and any resulting entity loss can offset your wages. All cases use <a href="https://www.irs.gov/newsroom/working-families-tax-cuts-individuals-and-workers" target="_blank" rel="noopener noreferrer">2026 IRS brackets</a>, the observed Groover deposit, and ${moneyExact(model.knownWithholding)} of documented Thread withholding.</p></div>
  <div class="table-scroller"><table class="history-table"><thead><tr><th>Deduction assumption</th><th>Assumed eligible costs</th><th>Estimated federal tax</th><th>10% other wage withholding</th><th>15% other wage withholding</th><th>20% other wage withholding</th></tr></thead><tbody>${scenarioRows}</tbody></table></div>
  <p class="audit-note">Each withholding percentage applies to projected WEF and Densu wages only; unemployment withholding is modeled as zero. The 15% column assumes ${moneyExact(model.scenarios[1].assumedOtherWithholding)} of their withholding plus Thread's documented ${moneyExact(model.knownWithholding)}. These are conditional federal illustrations, not a confirmed refund or deductible total. WEF and Densu W-2 Box 2 and unemployment Form 1099-G Box 4 are missing. Other business receipts, S-corp basis or other loss limits, NY/NYC tax, capital gains, credits, and special provisions are excluded.</p>
  <div class="tax-forecast-head"><h3>2026 spending to review for taxes</h3><p>${categorized.length.toLocaleString()} labeled expense rows total ${moneyExact(totalCategorized)} in this gross-charge review table. ${broadCategories} transactions use a broad fallback category, and ${unreviewed.length} still need transaction-type review. Your 100% business-use claim is reflected in the scenarios, while entity assignment, business purpose, receipt support, and tax eligibility remain open.</p></div><div class="table-scroller"><table class="history-table"><thead><tr><th>Source category</th><th>Rows</th><th>Gross recorded charges</th><th>Tax status</th></tr></thead><tbody>${categoryRows}</tbody></table></div><p class="audit-note">Rent or home office costs, interest, peer-to-peer payments, clothing, healthcare, capital items, and entertainment need specific treatment. The full-cost row is a mathematical ceiling, not a filing recommendation. <a href="https://www.irs.gov/publications/p463" target="_blank" rel="noopener noreferrer">IRS meals and entertainment</a> · <a href="https://www.irs.gov/taxtopics/tc509" target="_blank" rel="noopener noreferrer">IRS home office</a> · <a href="https://www.irs.gov/businesses/small-businesses-self-employed/s-corporation-stock-and-debt-basis" target="_blank" rel="noopener noreferrer">IRS S-corp basis</a>.</p>`;
  const marginal=.22,fullSavings=1000*marginal,mealSavings=500*marginal;
  const gaps=[
    `<strong>Complete the income and withholding records.</strong> Obtain WEF and Thread final W-2s, Densu final paystubs or W-2, and the unemployment Form 1099-G. Compare Box 1 income and Box 2 or Box 4 federal withholding with this projection. This determines the real refund.`,
    `<strong>Allocate your 2026 business costs by entity.</strong> Your 100% business-use statement is recorded. Match charges to receipts, business purposes, and the correct legal entity, then identify deductible amounts. At the modeled 22% federal marginal bracket, a fully eligible $1,000 ordinary deduction could reduce federal income tax by about ${money(fullSavings)}; a qualifying $1,000 business meal could reduce it by about ${money(mealSavings)} after the 50% limitation. Spending solely for a deduction reduces cash.`,
    `<strong>Separate reimbursements and personal spending.</strong> The Gusto paystub records reimbursements; reimbursed W-2 travel is not automatically a Schedule C expense.`,
    `<strong>Check S corporation loss limits.</strong> The J.R. Sherman and Company S corporation treatment requires its election effective date, shareholder payroll, K-1, stock or debt basis, and separate books before a pass-through loss enters the personal estimate.`,
    `<strong>Review credits and above-the-line items.</strong> Confirm student-loan interest from Form 1098-E, retirement contributions beyond the ${money(stub.traditional_401k_ytd)} already reflected in Thread payroll, HSA eligibility, and any education or family credits. None is included without source support.`,
  ];
  $('#taxGapAnalysis').innerHTML=`<h3>Your next tax moves</h3><ol>${gaps.map(item=>`<li>${item}</li>`).join('')}</ol><p class="audit-note">Sources: user-provided 2026 employment dates and pay rates; Gusto paystub; PNC activity; <a href="https://www.irs.gov/publications/p505" target="_blank" rel="noopener noreferrer">IRS 2026 estimated tax guidance</a>; <a href="https://www.irs.gov/individuals/employees/unemployment-compensation" target="_blank" rel="noopener noreferrer">IRS unemployment guidance</a>.</p>`;
}
function taxNumber(id){const value=Number($(id).value);return Number.isFinite(value)?value:0;}
function renderTaxEstimate() {
  const status=$('#taxFiling').value;
  if(!TAX_BRACKETS_2026[status]){$('#taxEstimate').innerHTML='<div class="tax-message">Choose a filing status and enter supported figures to calculate a provisional federal estimate.</div>';return;}
  if(!TAX_FIELDS.slice(1).some(id=>$('#'+id).value!=='')){$('#taxEstimate').innerHTML='<div class="tax-message">Enter income and federal prepayments to estimate a refund or amount due.</div>';return;}
  if(status==='joint'&&$('#taxSsWages').value===''){$('#taxEstimate').innerHTML='<div class="tax-message">For joint filing, enter the self-employed person’s own Social Security wages before estimating self-employment tax. Do not include the spouse’s wages in that cap input.</div>';return;}
  const wages=Math.max(0,taxNumber('#taxWages')),scheduleC=taxNumber('#taxScheduleC'),k1=taxNumber('#taxK1'),other=taxNumber('#taxOtherIncome');
  const ssWages=$('#taxSsWages').value===''?wages:Math.max(0,taxNumber('#taxSsWages'));
  const netSE=Math.max(0,scheduleC)*.9235;
  const seTax=netSE<400?0:Math.min(netSE,Math.max(0,184500-ssWages))*.124+netSE*.029;
  const agi=Math.max(0,wages+scheduleC+k1+other-Math.max(0,taxNumber('#taxAboveLine'))-seTax/2);
  const deduction=Math.max(STANDARD_2026[status],Math.max(0,taxNumber('#taxItemized')));
  const taxable=Math.max(0,agi-deduction),incomeTax=progressiveTax(taxable,TAX_BRACKETS_2026[status]);
  const federalTax=Math.max(0,incomeTax-Math.max(0,taxNumber('#taxCredits')))+seTax;
  const paid=Math.max(0,taxNumber('#taxWithheld'))+Math.max(0,taxNumber('#taxPayments'));
  const difference=paid-federalTax;
  $('#taxEstimate').innerHTML=`<div><span>Estimated adjusted income</span><strong>${money(agi)}</strong></div><div><span>Estimated taxable income</span><strong>${money(taxable)}</strong></div><div><span>Estimated federal tax incl. SE tax</span><strong>${money(federalTax)}</strong></div><div><span>${difference>=0?'Potential federal refund':'Potential federal amount due'}</span><strong>${money(Math.abs(difference))}</strong></div><div class="tax-message">This model uses ${money(deduction)} as the larger of the standard or entered itemized deduction, estimates ${money(seTax)} of self-employment tax, and counts ${money(paid)} in federal prepayments. W-2 Social Security withholding, S-corp payroll, credits, and special deductions need source review.</div>`;
}
const TAX_OPPORTUNITIES=[
  ['Business expenses','Match receipts, entity, and ordinary business purpose before claiming Schedule C or corporate expenses.','https://www.irs.gov/publications/p535','Receipts, invoices, account statements, entity attribution'],
  ['Home office','Check regular and exclusive use and the appropriate entity arrangement before allocating space costs.','https://www.irs.gov/businesses/small-businesses-self-employed/home-office-deduction','Floor plan, use log, rent or mortgage records'],
  ['Business meals and entertainment','Separate qualifying meals from generally disallowed entertainment; document attendees and purpose.','https://www.irs.gov/publications/p463','Itemized receipts and business purpose'],
  ['S-corp payroll','Verify election effective date, wages, distributions, and reasonable shareholder compensation.','https://www.irs.gov/businesses/small-businesses-self-employed/s-corporation-compensation-and-medical-insurance-issues','Form 2553 acceptance, payroll, W-2, 1120-S, K-1'],
  ['Retirement plans','Review eligible IRA, workplace-plan, and self-employed plan contributions against current rules.','https://www.irs.gov/retirement-plans','Plan statements and contribution dates'],
  ['Qualified business income','Review whether eligible business profit supports a Section 199A deduction; limits and S-corp wage treatment apply.','https://www.irs.gov/newsroom/qualified-business-income-deduction','Entity returns, K-1s, taxable income, wages'],
  ['Medical, HSA, and student loans','Separate personal medical, eligible HSA contributions, and paid student-loan interest from Schedule C.','https://www.irs.gov/credits-deductions/individuals','Forms 1098-E and 1099-SA, HSA and medical records'],
  ['Tax credits','Check eligibility and phaseouts for education, family, and other credits before entering a supported amount.','https://www.irs.gov/credits-deductions','Forms 1098-T, dependent records, credit documentation'],
  ['Withholding and estimates','Reconcile W-2 withholding and quarterly payments to the expected federal tax.','https://www.irs.gov/publications/p505','Paystubs, W-2s, IRS payment history'],
];
function renderTax() {
  renderTaxEvidence();
  const plan=data.taxPlan||{};
  for(const id of TAX_FIELDS) if(document.activeElement!==$("#"+id)) $("#"+id).value=plan[id]??'';
  renderTaxEstimate();
  const unassigned=transactions.filter(row=>(row.entity||'Unassigned')==='Unassigned').length;
  const missingPurpose=transactions.filter(row=>row.expenseType==='Business'&&(!row.businessStatement||row.businessStatement==='N/A')).length;
  $('#taxOpportunities').innerHTML=TAX_OPPORTUNITIES.map(([title,description,url,evidence],i)=>`<div class="opportunity-card"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p><small>Evidence: ${escapeHtml(evidence)}</small>${i===0?`<small>${unassigned.toLocaleString()} ledger rows lack an entity; ${missingPurpose.toLocaleString()} business-labelled rows lack a rationale.</small>`:''}<a href="${url}" target="_blank" rel="noopener noreferrer">IRS guidance ↗</a></div>`).join('');
}
function renderAdvanced() { renderYearCoverage();renderClassificationAudit();renderDonut();renderRecent();renderAccounting();renderStatementInventory();renderSourceCoverage();renderTax(); }

function accountingExport() {
  downloadCsv('financial-record-accounting-ledger.csv',[
    ['Transaction Date','Month','Quarter','Year','Original Description','Vendor Description','Business Statement','Amount (USD)','Bank Account','Expense Category','TurboTax Category','Expense Type','NAICS Code','IRS Code','Entity','Transaction Type','Source Tax Label','Receipt Status','Source','Verified'],
    ...transactions.map(row=>[formatLedgerDate(row.date),monthNames[Number(row.date?.slice(5,7))-1]||'N/A',`Q${Math.ceil(Number(row.date?.slice(5,7))/3)}`,row.date?.slice(0,4)||'N/A',row.description,row.vendorDescription||'N/A',row.businessStatement||'N/A',formatLedgerAmount(row.amount),row.account,row.category||'N/A',row.turbotaxCategory||'N/A',row.expenseType||'N/A',row.naicsCode||'N/A',row.irsCode||'N/A',row.entity||'Unassigned',row.kind,row.sourceTaxLabel||'N/A',row.receiptStatus||'Unknown',row.source||'N/A',row.verified?'Yes':'No'])
  ]);
}
function setupAdvancedEvents() {
  for(const id of ['periodFilter','yearFilter','quarterFilter','entityFilter','fieldFilter','fieldQuery','dateFrom','dateTo','amountMin','amountMax']) {
    $("#"+id).addEventListener(id==='fieldQuery'||id.startsWith('date')||id.startsWith('amount')?'input':'change',()=>{page=1;renderLedger();});
  }
  $('#clearFilters').addEventListener('click',()=>{
    for(const id of ['searchInput','fieldQuery','dateFrom','dateTo','amountMin','amountMax']) $('#'+id).value='';
    for(const id of ['periodFilter','yearFilter','quarterFilter','monthFilter','entityFilter','kindFilter','fieldFilter']) $('#'+id).value='all';
    page=1;renderLedger();
  });
  for(const id of ['overviewYear','overviewGroup']) $('#'+id).addEventListener('change',renderDonut);
  $('#overviewRecentPeriod').addEventListener('change',renderRecent);
  for(const id of ['historyYear','historyGroup']) $('#'+id).addEventListener('change',renderYearCoverage);
  for(const id of ['accountingEntity','accountingYear']) $('#'+id).addEventListener('change',()=>{accountingPage=1;renderAccounting();});
  $('#accountingPrev').addEventListener('click',()=>{accountingPage--;renderAccounting();});
  $('#accountingNext').addEventListener('click',()=>{accountingPage++;renderAccounting();});
  for(const id of ['statementProvider','statementYear','statementSearch']) $('#'+id).addEventListener(id==='statementSearch'?'input':'change',renderStatementInventory);
  $('#statementCheckAccount').addEventListener('change',renderStatements);
  $('#accountingExportButton').addEventListener('click',accountingExport);
  $('#accountingExportButton2').addEventListener('click',accountingExport);
  for(const id of TAX_FIELDS) $('#'+id).addEventListener(id==='taxFiling'?'change':'input',()=>{
    data.taxPlan=Object.fromEntries(TAX_FIELDS.map(key=>[key,$('#'+key).value]));save();renderTaxEstimate();
  });
  $('#taxUseEvidence').addEventListener('click',()=>{
    if(!data.tax_evidence)return;
    const preview=autoTaxModel(data.tax_evidence);
    const values={taxFiling:'single',taxWages:preview.wages.toFixed(2),taxSsWages:preview.wages.toFixed(2),
      taxScheduleC:preview.knownBusinessReceipts.toFixed(2),taxK1:'0',taxOtherIncome:preview.unemployment.toFixed(2),taxItemized:'0',taxAboveLine:'0',taxCredits:'0',
      taxWithheld:preview.knownWithholding.toFixed(2),taxPayments:'0'};
    for(const [id,value] of Object.entries(values))$('#'+id).value=value;
    data.taxPlan=values;save();renderTaxEstimate();
  });
  $('#taxReset').addEventListener('click',()=>{data.taxPlan={};for(const id of TAX_FIELDS) $('#'+id).value='';save();renderTaxEstimate();});
}
