"""Stage dated historical budget rows and inventory source files without tax assumptions."""

from collections import Counter, defaultdict
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
import json
import re

from xlsx_reader import load_sheet

BASE = Path('/Users/jonathanrsherman/Downloads/Budgets')
EXPENSES = Path('/Users/jonathanrsherman/Downloads/Expense Reports')

ENTITIES = [
    {'name':'Russell Remix LLC','type':'Single-member LLC, user reported','status':'Verify legal and tax records'},
    {'name':'J.R. Sherman and Company','type':'Single-member LLC; S corporation election, user reported','status':'Verify exact legal name, Form 2553 effective date, and payroll'},
    {'name':'Return Records Retail and Entertainment','type':'Single-member LLC, user reported','status':'Verify exact legal name and tax records'},
    {'name':'Records Return Publishing Group','type':'Single-member LLC, user reported','status':'Verify exact legal name and tax records'},
    {'name':'J. Sherman and Company','type':'Single-member LLC, user reported','status':'Verify exact legal name and tax records'},
]

def workbook(year):
    return next(BASE.glob(f'*({year}).xlsx'))

def date_value(raw):
    if isinstance(raw, (int, float)):
        return (datetime(1899, 12, 30) + timedelta(days=raw)).date().isoformat()
    value = str(raw or '').strip()
    for pattern in ('%m/%d/%Y', '%Y-%m-%d'):
        try:
            return datetime.strptime(value, pattern).date().isoformat()
        except ValueError:
            pass
    return None

def amount_value(raw):
    value = str(raw or '').strip().replace('$','').replace(',','').replace(' ','')
    negative = value.startswith('(') and value.endswith(')')
    value = value.strip('()')
    try:
        parsed = Decimal(value)
        return float(-parsed if negative else parsed)
    except (InvalidOperation, ValueError):
        return None

def staged(year, book_year, sheet, row_num, date, description, amount, account='N/A', category='N/A',
           vendor='N/A', rationale='N/A', turbotax='N/A', expense_type='N/A', naics='N/A', irs='N/A', source_label='N/A'):
    return {
        'id':f'budget-{book_year}-{sheet.lower().replace(" ", "-")}-{row_num}',
        'date':date, 'description':str(description).strip(), 'vendorDescription':str(vendor or 'N/A').strip(),
        'businessStatement':str(rationale or 'N/A').strip(), 'amount':amount,
        'account':str(account or 'N/A').strip(), 'category':str(category or 'N/A').strip(),
        'turbotaxCategory':str(turbotax or 'N/A').strip(), 'expenseType':str(expense_type or 'N/A').strip(),
        'naicsCode':str(naics or 'N/A').strip(), 'irsCode':str(irs or 'N/A').strip(),
        'sourceTaxLabel':str(source_label or 'N/A').strip(), 'entity':'Unassigned',
        'kind':'review', 'verified':False, 'receiptStatus':'Unknown',
        'source':f'Budget {book_year} / {sheet} row {row_num}', 'locked':False,
    }

def from_table(book_year, sheet, years, columns):
    result = []
    skipped = Counter()
    for row_num, row in load_sheet(workbook(book_year), sheet)[1:]:
        date = date_value(row.get(columns['date']))
        if not date or int(date[:4]) not in years:
            continue
        amount = amount_value(row.get(columns['amount']))
        description = row.get(columns['description'])
        if amount is None or not description:
            skipped[date[:4]] += 1
            continue
        year = int(date[:4])
        result.append(staged(year,book_year,sheet,row_num,date,description,amount,
                             account=row.get(columns.get('account')) if columns.get('account') else 'N/A',
                             category=row.get(columns.get('category')) if columns.get('category') else 'N/A',
                             rationale=row.get(columns.get('rationale')) if columns.get('rationale') else 'N/A',
                             source_label=row.get(columns.get('source_label')) if columns.get('source_label') else 'N/A'))
    return result, skipped

def budget_plan():
    rows = load_sheet(workbook(2018), 'Budget Data')[1:]
    plan = []
    for year in (2017,2018):
        annual = [row for _,row in rows if str(row.get('B')).strip() == str(year)]
        plan.append({'year':year,'months':len(annual),
                     'projected_income':round(sum(amount_value(row.get('F')) or 0 for row in annual),2),
                     'projected_costs':round(sum(amount_value(row.get('AB')) or 0 for row in annual),2),
                     'label':'Budget plan, not actual transactions'})
    return plan

def source_inventory():
    files = []
    for provider in sorted(p for p in EXPENSES.iterdir() if p.is_dir()):
        for path in sorted(p for p in provider.rglob('*') if p.is_file() and not p.name.startswith('.')):
            match = re.search(r'20(?:1[4-9]|2[0-6])', path.name)
            files.append({'provider':provider.name,'file':path.name,'year':int(match.group()) if match else None,
                          'type':path.suffix.lower().lstrip('.') or 'other','location':'Local',
                          'status':'Inventory only; statement and transaction coverage not verified'})
    drive_path=Path(__file__).resolve().parent/'drive_inventory.json'
    if drive_path.exists():
        files.extend({**item,'location':'Connected Drive'} for item in json.loads(drive_path.read_text()))
    return files

def extend(data):
    sources = [
        (2016,'Transactions',{2014,2015,2016},dict(date='A',description='D',amount='E',account='F',category='G',source_label='H')),
        (2019,'Sheet1',{2018,2019},dict(date='A',description='B',amount='C',source_label='D')),
        (2022,'Budget Transactions YTD',{2020,2021,2022},dict(date='A',description='D',amount='F',account='E',category='G',source_label='H')),
        (2023,'Tax Expenses',{2023},dict(date='A',description='B',amount='C',account='D',category='G',source_label='E')),
        (2024,'All Transactions',{2024},dict(date='B',description='C',amount='D',account='E',category='I',rationale='H',source_label='F')),
    ]
    staged_rows = []
    skipped = Counter()
    for book_year,sheet,years,columns in sources:
        rows, missed = from_table(book_year,sheet,years,columns)
        staged_rows.extend(rows)
        skipped.update(missed)
        data['sources'].append({'id':f'budget-{book_year}-{sheet.lower().replace(" ", "-")}',
                                'name':f'{book_year} budget workbook: {sheet}', 'url':None,
                                'scope':f'{len(rows):,} dated rows for {", ".join(map(str,sorted(years)))}; source labels unverified',
                                'status':'Staged for review'})
    data['transactions'].extend(staged_rows)
    for row in data['transactions']:
        row.setdefault('entity','Unassigned')
        row.setdefault('sourceTaxLabel','N/A')
        row.setdefault('receiptStatus','Unknown')
        row.setdefault('verified',False)
    data['entities'] = ENTITIES
    data['budget_plans'] = budget_plan()
    data['source_files'] = source_inventory()
    by_year = defaultdict(list)
    for row in data['transactions']:
        if row.get('date'):
            by_year[int(row['date'][:4])].append(row)
    data['year_coverage'] = [
        {'year':year,'rows':len(by_year[year]),
         'recorded_amount':round(sum(abs(float(row['amount'])) for row in by_year[year]),2),
         'status':('Budget plan only' if year==2017 else 'Sparse dated records; budget plan also available' if year==2018 else 'Partial exports' if year==2026 else 'Unreconciled source rows'),
         'note':('No dated 2017 transaction ledger found locally' if year==2017 else
                 'Source-row amount includes transfers, payments, or income where present; not verified spend')}
        for year in range(2014,2027)
    ]
    data['history_import']={'staged':len(staged_rows),'skipped_dated':dict(skipped),
                            'method':'One source per dated year, without copying carried-forward rows twice'}
    return data
