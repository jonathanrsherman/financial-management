const TAX_BRACKETS_2026 = {
  single:[[12400,.10],[50400,.12],[105700,.22],[201775,.24],[256225,.32],[640600,.35],[Infinity,.37]],
  joint:[[24800,.10],[100800,.12],[211400,.22],[403550,.24],[512450,.32],[768700,.35],[Infinity,.37]],
};
const STANDARD_2026 = {single:16100,joint:32200};
const DONUT_COLORS = ['#2e8129','#71bd51','#a5d87d','#145729','#b8cfa8','#648c58','#dcebd1'];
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
    svg+=`<rect x="${x}" y="${y}" width="${step*.6}" height="${barH}" fill="${row.rows?'#2e8129':'#dce8d7'}"><title>${row.year}: ${row.rows.toLocaleString()} dated rows</title></rect><text class="chart-label" x="${left+i*step+step*.5}" y="${height-18}" text-anchor="middle">${String(row.year).slice(2)}</text>`;
  });
  svg+='</svg>';$(target).innerHTML=svg;
}
function renderDonut() {
  const year=$('#overviewYear').value,field=$('#overviewGroup').value;
  const rows=transactions.filter(row=>year==='all'||row.date?.startsWith(year+'-'));
  const groups=groupedAmounts(rows,field),top=groups.slice(0,6);
  if(groups.length>6) top.push({label:'Other',amount:groups.slice(6).reduce((sum,row)=>sum+row.amount,0),count:groups.slice(6).reduce((sum,row)=>sum+row.count,0)});
  const total=top.reduce((sum,row)=>sum+row.amount,0);
  if(!total){$('#overviewDonut').innerHTML='<p>No source rows for this selection.</p>';return;}
  let progress=0;
  const segments=top.map((row,i)=>{const start=progress;progress+=row.amount/total*100;return `${DONUT_COLORS[i]} ${start.toFixed(2)}% ${progress.toFixed(2)}%`;});
  $('#overviewDonut').innerHTML=`<div class="donut-ring" role="img" aria-label="Recorded amount by ${escapeHtml(field)}" style="background:conic-gradient(${segments.join(',')})"><div class="donut-hole"><strong>${money(total)}</strong><span>source amount</span></div></div><div class="donut-legend">${top.map((row,i)=>`<div><i style="background:${DONUT_COLORS[i]}"></i><span title="${escapeHtml(row.label)}">${escapeHtml(row.label)}</span><strong>${money(row.amount)}</strong></div>`).join('')}</div>`;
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
  $('#coverageCircle').innerHTML=`<div class="coverage-ring" style="background:conic-gradient(#2e8129 0 ${percent.toFixed(1)}%,#e7efe3 ${percent.toFixed(1)}% 100%)"><div><strong>${withRows}/${twelve.length}</strong><span>years</span></div></div><p>Years with dated source rows. A year with rows may still be incomplete or unreconciled.</p>`;
  $('#yearCoverageBody').innerHTML=(data.year_coverage||[]).filter(row=>row.year<=2025).map(row=>`<tr><td>${row.year}</td><td>${row.rows.toLocaleString()}</td><td>${money(row.recorded_amount)}</td><td>${escapeHtml(row.status)}</td></tr>`).join('');
  $('#budgetPlanNotes').textContent=(data.budget_plans||[]).map(row=>`${row.year}: ${row.months} projected months; planned income ${money(row.projected_income)} and planned costs ${money(row.projected_costs)}. These are not actual results.`).join(' ');
  const year=$('#historyYear').value,field=$('#historyGroup').value;
  drawBreakdown('#historyBreakdown',groupedAmounts(transactions.filter(row=>year==='all'||row.date?.startsWith(year+'-')),field),18);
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
  const plan=data.taxPlan||{};
  for(const id of TAX_FIELDS) if(document.activeElement!==$("#"+id)) $("#"+id).value=plan[id]??'';
  renderTaxEstimate();
  const unassigned=transactions.filter(row=>(row.entity||'Unassigned')==='Unassigned').length;
  const missingPurpose=transactions.filter(row=>row.expenseType==='Business'&&(!row.businessStatement||row.businessStatement==='N/A')).length;
  $('#taxOpportunities').innerHTML=TAX_OPPORTUNITIES.map(([title,description,url,evidence],i)=>`<div class="opportunity-card"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p><small>Evidence: ${escapeHtml(evidence)}</small>${i===0?`<small>${unassigned.toLocaleString()} ledger rows lack an entity; ${missingPurpose.toLocaleString()} business-labelled rows lack a rationale.</small>`:''}<a href="${url}" target="_blank" rel="noopener noreferrer">IRS guidance ↗</a></div>`).join('');
}
function renderAdvanced() { renderYearCoverage();renderDonut();renderRecent();renderAccounting();renderStatementInventory();renderSourceCoverage();renderTax(); }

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
  $('#taxReset').addEventListener('click',()=>{data.taxPlan={};for(const id of TAX_FIELDS) $('#'+id).value='';save();renderTaxEstimate();});
}
