"""Derive tax-planning evidence from paystubs and categorized bank rows."""

from collections import defaultdict
from datetime import date
from pathlib import Path
import json
import re

HERE = Path(__file__).resolve().parent

def amount(text, pattern):
    match = re.search(pattern, text, re.M)
    if not match:
        raise ValueError(f'Missing paystub field: {pattern}')
    return float(match.group(1).replace(',', ''))

def salary_proration(annual_salary, start, end):
    """Calendar-day salary proxy, not an employer-reported W-2 amount."""
    return round(annual_salary * ((date.fromisoformat(end)-date.fromisoformat(start)).days+1) / 365, 2)

def monthly_benefit_proration(monthly_amount, periods):
    """Prorate each partial calendar month using that month's actual days."""
    from calendar import monthrange
    return round(sum(monthly_amount * days / monthrange(year, month)[1]
                     for year, month, days in periods), 2)

def add_tax_evidence(data):
    records=json.loads((HERE/'statement_pages.json').read_text())
    gusto=next(row for row in records if row['provider']=='Gusto' and row['file']=='paystubs.pdf')
    latest=next(page for page in gusto['pages'] if 'Pay period: Oct 1, 2026 - Oct 15, 2026' in page)
    september=next(page for page in gusto['pages'] if 'Check Amount $5,226.23 $23,205.14' in page)
    gross=amount(latest,r'^Gross Earnings \$[\d,]+\.\d\d \$([\d,]+\.\d\d)$')
    pretax=amount(latest,r'^Pre-Tax Deductions/Contributions \$[\d,]+\.\d\d \$([\d,]+\.\d\d)$')
    federal=amount(latest,r'^Federal Income Tax \$[\d,]+\.\d\d \$([\d,]+\.\d\d)$')
    k401=amount(latest,r'^Guideline Traditional 401\(k\) 401\(k\) \$[\d,]+\.\d\d \$([\d,]+\.\d\d)$')
    net_pay=amount(latest,r'^Net Pay \$[\d,]+\.\d\d \$([\d,]+\.\d\d)$')
    september_check=amount(september,r'^Check Amount \$[\d,]+\.\d\d \$([\d,]+\.\d\d)$')
    deposits=defaultdict(lambda:{'amount':0.0,'rows':0})
    for row in data['transactions']:
        if row['source']!='pnc-csv' or row['category']!='Paychecks' or not row['date'].startswith('2026-'):
            continue
        description=row['description'].upper()
        employer=('Thread AI' if 'THREAD AI' in description else
                  'World Economic Forum' if 'WORLD ECONOMIC' in description else
                  'Homebase' if 'HOMEBASE' in description else 'Other payroll-coded')
        deposits[employer]['amount']+=row['amount']
        deposits[employer]['rows']+=1
    for value in deposits.values():value['amount']=round(value['amount'],2)
    thread_net=deposits['Thread AI']['amount']
    if round(thread_net-september_check,2)!=0:
        raise ValueError('Thread AI PNC deposits do not match September Gusto YTD checks')
    data['tax_evidence']={
        'thread_paystub':{'pay_date':'2026-10-15','gross_ytd':gross,'pretax_ytd':pretax,
                          'estimated_federal_wages_ytd':round(gross-pretax,2),
                          'federal_withheld_ytd':federal,'traditional_401k_ytd':k401,'net_pay_ytd':net_pay,
                          'september_check_ytd':september_check,
                          'source':'Local Gusto/paystubs.pdf, latest paystub October 15, 2026'},
        'pnc_net_payroll':dict(deposits),
        'pnc_net_payroll_total':round(sum(value['amount'] for name,value in deposits.items() if name!='Other payroll-coded'),2),
        'thread_pnc_reconciled':True,
        'groover_deposit':round(sum(row['amount'] for row in data['transactions'] if row['source']=='pnc-csv' and 'GROOVER' in row['description'].upper()),2),
        'prior_2025_w2_reported':data['income_2025']['w2'],
        'prior_2025_schedule_c_receipts_reported':data['income_2025']['schedule_c'],
        'prior_2025_schedule_c_expenses_reported':data['expense_2025']['reported_schedule_c_total'],
        'business_use_claim_2026':{
            'percent':100,
            'scope':'All 2026 expense-type ledger rows, across businesses Jonathan controls',
            'source':'Jonathan statement in chat; entity allocation and tax deductibility not yet verified',
        },
        'employment_projection_2026':{
            'filing_status_assumption':'single',
            'wef':{'name':'World Economic Forum','annual_salary':105000,'start':'2026-01-01','end':'2026-07-10',
                   'projected_wages':salary_proration(105000,'2026-01-01','2026-07-10'),'basis':'User-provided salary and dates; calendar-day proration; W-2 Box 1 unavailable'},
            'thread':{'name':'Thread AI','annual_salary':180000,'start':'2026-07-20','end':'2026-10-02',
                      'projected_wages':round(gross-pretax,2),'basis':'Observed Gusto paystub federal wage proxy through October 15; no further checks projected'},
            'unemployment':{'name':'Unemployment compensation','monthly_amount':3500,'start':'2026-10-05','end':'2026-11-29',
                            'projected_income':monthly_benefit_proration(3500,[(2026,10,27),(2026,11,29)]),
                            'basis':'User-provided approximate monthly benefit; prorated by calendar month; Form 1099-G unavailable'},
            'densu':{'name':'Densu','annual_salary':140000,'start':'2026-11-30','end':'2026-12-31',
                     'projected_wages':salary_proration(140000,'2026-11-30','2026-12-31'),'basis':'User-provided salary and dates; calendar-day proration; future paystubs unavailable'},
        },
    }
    return data
