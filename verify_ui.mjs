import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root=new URL('.',import.meta.url);
const seed=JSON.parse(fs.readFileSync(new URL('data/seed.json',root),'utf8'));
const elements=new Map();
const defaults={
  '#kindFilter':'all','#monthFilter':'all','#yearFilter':'all','#quarterFilter':'all',
  '#entityFilter':'all','#fieldFilter':'all','#periodFilter':'all','#overviewYear':'all',
  '#overviewGroup':'category','#overviewRecentPeriod':'30','#historyYear':'all',
  '#historyGroup':'category','#accountingEntity':'all','#accountingYear':'all',
  '#statementProvider':'all','#statementYear':'all','#editEntity':'Unassigned',
};
function element(selector){
  if(!elements.has(selector))elements.set(selector,{value:defaults[selector]??'',innerHTML:'',textContent:'',disabled:false});
  return elements.get(selector);
}
const context=vm.createContext({
  Intl,Date,Number,String,Math,Map,Set,Object,Array,JSON,console,
  document:{querySelector:element,activeElement:null},
});
const app=fs.readFileSync(new URL('app.js',root),'utf8').replace(/\ndocument\.addEventListener\('DOMContentLoaded',start\);\s*$/,'\n');
vm.runInContext(app,context);
vm.runInContext(fs.readFileSync(new URL('advanced.js',root),'utf8'),context);
context.seed=seed;
vm.runInContext('data=seed;transactions=seed.transactions;renderAll()',context);
assert(element('#ledgerBody').innerHTML.includes('budget-')===false); // row source is rendered, not internal id
assert(element('#ledgerBody').innerHTML.includes('<td'));
assert(element('#yearCoverageBody').innerHTML.includes('2017'));
assert(element('#yearFilter').innerHTML.includes('2014'));
assert(element('#yearFilter').innerHTML.includes('2026'));
assert(element('#entityCards').innerHTML.includes('Russell Remix LLC'));
assert(element('#entityCards').innerHTML.includes('Return Records Retail and Entertainment'));
assert(!element('#entityCards').innerHTML.includes('JR Sherman and Company Inc. LLC'));
assert(element('#statementInventoryBody').innerHTML.includes('American Express'));
assert(element('#statementList').innerHTML.includes('ending 1009'));
assert(element('#statementCheckCount').textContent.includes('39 of 39'));
assert(element('#taxEvidence').innerHTML.includes('Projected 2026 wages'));
assert(element('#taxForecast').innerHTML.includes('Conditional federal refund scenarios'));
assert(element('#taxForecast').innerHTML.includes('2026 spending to review for taxes'));
assert(element('#taxForecast').innerHTML.includes('Densu'));
assert(element('#taxForecast').innerHTML.includes('Unemployment compensation'));
assert(element('#taxGapAnalysis').innerHTML.includes('Form 1099-G'));
assert(element('#classificationAudit').innerHTML.includes('$41,982.37'));
assert(element('#classificationAudit').innerHTML.includes('0 N/A or blank values'));
const preview=vm.runInContext('autoTaxModel(data.tax_evidence)',context);
assert(Math.abs(preview.totalIncome-110219.37)<0.01);
assert(Math.abs(preview.deductionScenarios[1].results[1]-9021.7693)<0.01);
assert(element('#taxForecast').innerHTML.includes('$9,021.77'));
assert(preview.scenarios[0].conditionalResult<0);
assert(preview.scenarios[1].conditionalResult>0);
assert(element('#overviewDonut').innerHTML.includes('$104,499'));
element('#overviewYear').value='2023';vm.runInContext('renderDonut()',context);
assert(element('#overviewDonut').innerHTML.includes('$83,829'));
assert.equal(vm.runInContext('progressiveTax(12400,TAX_BRACKETS_2026.single)',context),1240);
assert.equal(vm.runInContext('progressiveTax(50400,TAX_BRACKETS_2026.single)',context),5800);
assert(element('#taxEstimate').innerHTML.includes('Choose a filing status'));
element('#yearFilter').value='2014';
assert.equal(vm.runInContext('filteredRows().length',context),2206);
element('#yearFilter').value='all';
element('#yearFilter').value='2026';
assert.equal(vm.runInContext('filteredRows().length',context),1052);
for(const coverage of seed.year_coverage){
  element('#yearFilter').value=String(coverage.year);
  assert.equal(vm.runInContext('filteredRows().length',context),coverage.rows);
}
element('#yearFilter').value='all';
element('#fieldFilter').value='account';
element('#fieldQuery').value='Chase Sapphire';
assert(vm.runInContext('filteredRows().length',context)>0);
assert(vm.runInContext('filteredRows().every(row=>row.account.includes("Chase Sapphire"))',context));
element('#fieldFilter').value='all';element('#fieldQuery').value='';
element('#dateFrom').value='2026-01-01';element('#dateTo').value='2026-01-31';
assert(vm.runInContext('filteredRows().every(row=>row.date.startsWith("2026-01-"))',context));
element('#dateFrom').value='';element('#dateTo').value='';
element('#taxFiling').value='single';
element('#taxWages').value='100000';
element('#taxWithheld').value='15000';
vm.runInContext('renderTaxEstimate()',context);
assert(element('#taxEstimate').innerHTML.includes('Potential federal refund'));
console.log('Rendered ledger, history, entities, statement inventory, and tax planning with the full private pack.');
