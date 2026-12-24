"""Build the private dashboard pack from local exports, workbooks, and source inventory."""

import csv
import gzip
import hashlib
import json
import re
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
from xlsx_reader import load_sheet
from history_data import extend
from statement_summaries import add_apple_transactions, add_boa_transactions, add_chase_transactions, add_fnbo_transactions, add_statement_summaries
from tax_evidence import add_tax_evidence
from categorize_2026 import add_2026_categories

ROOT = Path(__file__).resolve().parent
SOURCE = Path('/Users/jonathanrsherman/Downloads/Expense Reports')

def money(raw):
    raw = str(raw).strip().replace('$', '').replace(',', '').replace(' ', '')
    negative = raw.startswith('(') and raw.endswith(')')
    raw = raw.strip('()')
    return float(-Decimal(raw) if negative else Decimal(raw))

def ident(date, description, amount, account):
    key = '|'.join((date, description.casefold().strip(), f'{amount:.2f}', account.casefold().strip()))
    return hashlib.sha256(key.encode()).hexdigest()[:18]

rows = []
pnc = SOURCE / 'PNC Bank/accountActivityExport.csv'
with pnc.open(newline='', encoding='utf-8-sig') as handle:
    for record in csv.DictReader(handle):
        date = record['Transaction Date'].strip()
        if not re.fullmatch(r'2026-\d{2}-\d{2}', date):
            continue
        category = record['Category'].strip()
        amount = money(record['Amount'])
        if category in ('Savings', 'Transfers', 'Credit Card Payments', 'Loans'):
            kind = 'transfer'
        elif category in ('Paychecks', 'Other Income') or amount > 0:
            kind = 'income'
        else:
            kind = 'expense'
        description = record['Transaction Description'].strip()
        account = 'PNC checking export'
        rows.append(dict(id=ident(date, description, amount, account), date=date,
                         description=description, vendorDescription='N/A', businessStatement='N/A',
                         amount=amount, category=category, turbotaxCategory='N/A', expenseType='N/A',
                         naicsCode='N/A', irsCode='Excluded - Not an Expense' if kind == 'transfer' else 'N/A',
                         account=account, kind=kind, source='pnc-csv', locked=False))

apple = SOURCE / 'Goldman Sachs/Apple Card Transactions Oct 01 2026 - Oct 15 2026.csv'
with apple.open(newline='', encoding='utf-8-sig') as handle:
    for record in csv.DictReader(handle):
        date = datetime.strptime(record['Transaction Date'], '%m/%d/%Y').date().isoformat()
        amount = money(record['Amount (USD)'])
        description = record['Description'].strip()
        vendor = record['Merchant'].strip() or description
        account = 'Apple Card October export'
        kind = 'expense' if record['Type'].strip() == 'Purchase' and amount >= 0 else 'refund'
        rows.append(dict(id=ident(date, description, amount, account), date=date,
                         description=description, vendorDescription=vendor, businessStatement='N/A',
                         amount=amount, category=record['Category'].strip(), turbotaxCategory='N/A',
                         expenseType='N/A', naicsCode='N/A', irsCode='N/A',
                         account=account, kind=kind, source='apple-csv', locked=False))

legacy_rows = load_sheet('/Users/jonathanrsherman/Downloads/Budgets/Jonathan Sherman_s Budget (2025).xlsx', 'Expenses')
legacy_staged = 0
legacy_skipped = 0
for row_number, record in legacy_rows[1:]:
    raw_date = record.get('A')
    try:
        if isinstance(raw_date, (int, float)):
            date = (datetime(1899, 12, 30) + timedelta(days=raw_date)).date().isoformat()
        else:
            date = datetime.strptime(str(raw_date).strip(), '%m/%d/%Y').date().isoformat()
        if not date.startswith('2025-'):
            legacy_skipped += 1
            continue
        amount = money(record.get('H'))
    except (ValueError, TypeError, ArithmeticError):
        legacy_skipped += 1
        continue
    description = str(record.get('E') or '').strip()
    if not description:
        legacy_skipped += 1
        continue
    account = str(record.get('I') or 'N/A').strip()
    rows.append(dict(id=f'legacy-2025-{row_number}', date=date, description=description,
                     vendorDescription=str(record.get('F') or 'N/A').strip(),
                     businessStatement=str(record.get('G') or 'N/A').strip(), amount=amount,
                     account=account, category=str(record.get('J') or 'N/A').strip(),
                     turbotaxCategory=str(record.get('K') or 'N/A').strip(),
                     expenseType=str(record.get('L') or 'N/A').strip(),
                     naicsCode=str(record.get('M') or 'N/A').strip(),
                     irsCode=str(record.get('N') or 'N/A').strip(),
                     kind='review', verified=False,
                     source=f'2025 expense workbook, Expenses row {row_number}', locked=False))
    legacy_staged += 1

# Exact account/date/description/amount matches can occur in the source files. Preserve
# them here with unique row IDs; the dashboard shows the count for review.
seen = {}
for row in rows:
    key = row['id']
    seen[key] = seen.get(key, 0) + 1
    if seen[key] > 1:
        row['id'] = f'{key}-{seen[key]}'
data = {
    'version': 9,
    'private': True,
    'generated': '2026-11-13',
    'legacy2025': {'staged':legacy_staged, 'skipped':legacy_skipped,
                   'status':'Source classifications preserved, not independently reconciled'},
    'historical': [
        {'year': 2021, 'income': 110071, 'expenses': 76444},
        {'year': 2022, 'income': 138952, 'expenses': 152715},
        {'year': 2023, 'income': 109118, 'expenses': 132233},
        {'year': 2024, 'income': 143397, 'expenses': 132040},
        {'year': 2025, 'income': 101375, 'expenses': 101016},
    ],
    'annual_budget_reports': [
        {'year': 2023, 'income': 104586.60, 'expenses': 189850.86},
        {'year': 2024, 'income': 177421.32, 'expenses': 144801.39},
    ],
    'income_2025': {
        'w2': 123144.93, 'schedule_c': 17322.07, 'tax_refunds': 16399.45,
        'reported_total': 156866.45,
    },
    'expense_2025': {
        'reported_w2_expense_total': 109063.92,
        'reported_schedule_c_total': 57076.95,
        'quarters': [38426.82, 26731.97, 21301.06, 22604.08],
        'categories': [
            {'name': 'Rent', 'amount': 31723.96},
            {'name': 'Business expenses', 'amount': 22038.76},
            {'name': 'Dining', 'amount': 16367.03},
            {'name': 'Software subscriptions', 'amount': 14147.58},
            {'name': 'Travel', 'amount': 11854.01},
            {'name': 'Medical expenses', 'amount': 6701.31},
            {'name': 'Interest payments', 'amount': 6231.27},
        ],
    },
    'sources': [
        {'id':'history-pdf','name':'2025 tax worksheet summary (historical series and 2025 detail)',
         'url':'https://drive.google.com/file/d/1M224dTgefDgcIB0OD0ZloGurPVLI5HrO/view',
         'scope':'2021–2025 annual P&L series; 2025 income and expense charts', 'status':'Needs reconciliation'},
        {'id':'budget-2023','name':'2023 budget summary',
         'url':'https://docs.google.com/spreadsheets/d/11CPghDjW5-ilcQffl08nHy8SqYBuM6x0/edit',
         'scope':'2023 total income and spend', 'status':'Reported'},
        {'id':'budget-2024','name':'2024 budget summary',
         'url':None,
         'scope':'2024 total income and spend', 'status':'Reported'},
        {'id':'pnc-csv','name':'PNC account activity CSV', 'url':None,
         'scope':'2026 checking activity through October 14', 'status':'Partial 2026'},
        {'id':'pnc-oct-statement','name':'PNC Spend October 2026 statement',
         'url':'https://drive.google.com/file/d/1vq91j5kX-ucrpMExUf8E9V9-SxoD6Jbu/view',
         'scope':'September 9–October 7, 2026; 20 CSV rows match deposits and deductions', 'status':'Reconciled period'},
        {'id':'apple-csv','name':'Apple Card October CSV', 'url':None,
         'scope':'September 29–October 14, 2026 card purchases', 'status':'Partial 2026'},
        {'id':'expense-workbook','name':'2025 expense workbook', 'url':None,
         'scope':f'{legacy_staged:,} dated 2025 rows staged for review; source classifications unverified', 'status':'Needs reconciliation'},
        {'id':'card-pdfs','name':'2026 card statements', 'url':None,
         'scope':'38 card account summaries checked; 802 Bank of America, Chase, FNBO, and Apple Card rows staged where section totals matched. American Express detail and two Apple Card months pending.', 'status':'Partially staged'},
        {'id':'handoff','name':'Return Records finance handoffs', 'url':None,
         'scope':'14-column ledger, source preservation, account reconciliation, and tax review rules', 'status':'Workflow guidance'},
    ],
    'statements': [
        {'account':'PNC Spend ending 3075', 'period':'September 9 - October 7, 2026',
         'kind':'deposit', 'previous':9855.13, 'additions':10415.97,
         'deductions':2439.75, 'new_balance':17831.35,
         'source':'PNC Spend October 2026 statement (Google Drive)',
         'coverage':'20 dated CSV rows match the statement additions and deductions; account identity inferred from statement and export'},
        {'account':'Chase Sapphire ending 0642', 'period':'August 24 - September 23, 2026',
         'previous':16853.95, 'purchases':54.44, 'fees':0, 'interest':292.27,
         'payments_credits':1308.78, 'new_balance':15891.88,
         'source':'Chase Bank/20260923-statements-0642-.pdf',
         'coverage':'Account summary reconciles; transaction extraction pending'},
        {'account':'American Express Business Platinum ending 2007', 'period':'Closing October 11, 2026',
         'previous':2653.87, 'purchases':2412.56, 'fees':0, 'interest':88.54,
         'payments_credits':287.72, 'new_balance':4867.25,
         'source':'American Express/2026-10-11.pdf',
         'coverage':'Account summary reconciles; transaction extraction pending'},
    ],
    'transactions': rows,
}

data = add_tax_evidence(add_statement_summaries(extend(add_apple_transactions(add_fnbo_transactions(add_chase_transactions(add_boa_transactions(data)))))))
data = add_2026_categories(data)
out = ROOT / 'data' / 'seed.json'
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
(ROOT / 'data' / 'seed.json.gz').write_bytes(gzip.compress(out.read_bytes(), compresslevel=9, mtime=0))
print(f'Wrote {out} with {len(data["transactions"])} transactions')
