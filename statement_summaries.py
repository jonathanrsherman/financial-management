"""Read first-page PDF account summaries; validate balance math, not row coverage."""

import json
import re
import calendar
from pathlib import Path

HERE = Path(__file__).resolve().parent
AMOUNT = r'([+-]?\$[\d,]+\.\d\d)'

def dollars(value):
    return float(value.replace('$', '').replace(',', ''))

def named(text, label):
    match = re.search(re.escape(label) + r'\s+' + AMOUNT, text)
    if not match:
        raise ValueError(f'Missing {label}')
    return dollars(match.group(1))

def parse(record):
    provider, file, text = record['provider'], record['file'], record['pages'][0]
    if '2026' not in file or not file.endswith('.pdf'):
        return None
    if provider == 'American Express':
        card = re.search(r'Account Ending\s+3-(\d{5})', text)
        if not card:
            raise ValueError('Missing Amex account ending')
        block = text.split('Account Total')[-1].split('Pay Over Time Limit')[0]
        values = [dollars(value) for value in re.findall(AMOUNT, block)]
        if len(values) < 7:
            raise ValueError('Missing Account Total amounts')
        previous, payments, purchases, fees, interest, balance = values[-7:-1]
        account = f'American Express Business Platinum ending {card.group(1)[-4:]}'
    elif provider == 'Bank of America':
        previous = named(text, 'Previous Balance')
        payments = named(text, 'Payments and Other Credits')
        purchases = named(text, 'Purchases and Adjustments')
        fees = named(text, 'Fees Charged')
        interest = named(text, 'Interest Charged')
        balance = named(text, 'New Balance Total')
        account = 'Bank of America Cash Rewards ending 2474'
    elif provider == 'Chase Bank':
        previous = named(text, 'Previous Balance')
        payments = named(text, 'Payment, Credits')
        purchases = named(text, 'Purchases')
        fees = named(text, 'Fees Charged')
        interest = named(text, 'Interest Charged')
        balance = named(text, 'New Balance')
        account = 'Chase Sapphire ending 0642'
    elif provider == 'First National Bank of Omaha':
        previous = named(text, 'Previous Balance')
        payments = named(text, 'Payments') + named(text, 'Other Credits')
        purchases = named(text, 'Purchases')
        fees = named(text, 'Fees Charged')
        interest = named(text, 'Interest Charged')
        balance = named(text, 'New Balance')
        account = 'FNBO Amtrak Guest Rewards ending 6070'
    else:
        return None
    if round(previous + payments + purchases + fees + interest - balance, 2) != 0:
        raise ValueError('Statement balance does not reconcile')
    date = re.search(r'2026[-_]?(\d\d)[-_]?(\d\d)', file)
    if not date:
        raise ValueError('Missing closing date in filename')
    closing = f'2026-{date.group(1)}-{date.group(2)}'
    return {'account':account, 'period':f'Closing {closing}', 'closing_date':closing,
            'previous':previous, 'payments_credits':-payments, 'purchases':purchases,
            'fees':fees, 'interest':interest, 'new_balance':balance,
            'coverage':'Statement balance arithmetic verified; transaction rows not yet extracted or matched.',
            'source':f'Local {provider}/{file}', 'kind':'card'}

def add_statement_summaries(data):
    records = json.loads((HERE/'statement_pages.json').read_text())
    parsed = [item for record in records if (item := parse(record))]
    seen = {(row['account'], row['closing_date']) for row in parsed}
    if len(parsed) != 38 or len(seen) != 38:
        raise ValueError(f'Expected 38 unique parsed card statements; got {len(parsed)}')
    for item in parsed:
        # Two were checked separately against their PDFs in the original pack.
        if item['closing_date'] in ('2026-10-11', '2026-09-23') and item['account'] in ('American Express Business Platinum ending 2007', 'Chase Sapphire ending 0642'):
            continue
        data['statements'].append(item)
    data['statement_pdf_summary_count'] = len(parsed)
    data['import_gaps'] = [
        'American Express 2026 January–October: account summaries checked, transaction rows await a reliable CSV or column-preserving export.',
        'Apple Card April 2026: PDF text extraction differs from the stated activity total by 0.45; transaction rows held for review.',
        'Apple Card September 2026: PDF refund layout does not match the stated activity total; September 29–30 also overlaps the October CSV.',
        'Other inventoried statement files are not automatically transaction-complete; export original CSV activity and reconcile each period.',
        'Direct provider websites have not been signed into in this session; current statements beyond the local and connected files are not yet available.',
    ]
    return data

def add_boa_transactions(data):
    records = json.loads((HERE/'statement_pages.json').read_text())
    count = 0
    for record in records:
        if record['provider'] != 'Bank of America' or not record['file'].startswith('eStmt_2026-'):
            continue
        summary = parse(record)
        close_month = int(summary['closing_date'][5:7])
        section = None
        lines = '\n'.join(record['pages']).splitlines()
        parsed = []
        section_sums = {'payments':0.0,'purchases':0.0,'fees':0.0}
        for index,line in enumerate(lines):
            stripped = line.strip()
            if stripped == 'Payments and Other Credits': section = 'payments'; continue
            if stripped == 'Purchases and Adjustments': section = 'purchases'; continue
            if stripped == 'Fees': section = 'fees'; continue
            if stripped.startswith('Interest Charged'): section = None
            if stripped.startswith('TOTAL ') or stripped.startswith('2026 Totals'): section = None
            if section is None:
                continue
            match = re.match(r'^(\d\d/\d\d) (\d\d/\d\d) (.+?) (\d{3,4}) 2474 (-?[\d,]+\.\d\d)$', stripped)
            if not match:
                start = re.match(r'^(\d\d/\d\d) (\d\d/\d\d) (.+)$', stripped)
                next_line = lines[index+1].strip() if index+1 < len(lines) else ''
                tail = re.match(r'^(\d{3,4}) 2474 (-?[\d,]+\.\d\d)$', next_line)
                if start and tail:
                    match = re.match(r'^(\d\d/\d\d) (\d\d/\d\d) (.+?) (\d{3,4}) 2474 (-?[\d,]+\.\d\d)$', stripped+' '+next_line)
            if not match:
                continue
            trans_date, posting_date, description, reference, raw_amount = match.groups()
            amount = float(raw_amount.replace(',',''))
            section_sums[section] += amount
            month = int(trans_date[:2])
            year = 2025 if month > close_month else 2026
            date = f'{year}-{trans_date[:2]}-{trans_date[3:]}'
            kind = 'transfer' if section == 'payments' and re.search(r'PAYMENT|AUTOPAY|ONLINE/MOBILE RECURRING',description,re.I) else 'review'
            parsed.append({'id':f"boa-{record['file']}-{index}",'date':date,'description':description,
                'vendorDescription':'N/A','businessStatement':'N/A','amount':amount,
                'account':'Bank of America Cash Rewards ending 2474','category':'N/A',
                'turbotaxCategory':'N/A','expenseType':'N/A','naicsCode':'N/A','irsCode':'N/A',
                'sourceTaxLabel':'N/A','entity':'Unassigned','kind':kind,'verified':False,
                'receiptStatus':'Unknown','source':f"Bank of America/{record['file']} row; posted {posting_date}; ref {reference}; section {section}",
                'locked':False})
        expected = {'payments':-summary['payments_credits'],'purchases':summary['purchases'],'fees':summary['fees']}
        for section, amount in expected.items():
            if round(section_sums[section]-amount,2) != 0:
                raise ValueError(f"{record['file']} {section} rows sum to {section_sums[section]:.2f}; statement says {amount:.2f}")
        if summary['interest']:
            parsed.append({'id':f"boa-{record['file']}-interest",'date':summary['closing_date'],
                'description':'INTEREST CHARGED (statement summary)','vendorDescription':'Bank of America',
                'businessStatement':'N/A','amount':summary['interest'],
                'account':'Bank of America Cash Rewards ending 2474','category':'Interest',
                'turbotaxCategory':'N/A','expenseType':'N/A','naicsCode':'N/A','irsCode':'N/A',
                'sourceTaxLabel':'N/A','entity':'Unassigned','kind':'review','verified':False,
                'receiptStatus':'Unknown','source':f"Bank of America/{record['file']} interest summary; detail allocation pending",
                'locked':False})
        data['transactions'].extend(parsed)
        count += len(parsed)
    if count < 100:
        raise ValueError(f'Expected substantial Bank of America row coverage; got {count}')
    data['boa_pdf_rows'] = count
    return data

def add_chase_transactions(data):
    records = json.loads((HERE/'statement_pages.json').read_text())
    count = 0
    for record in records:
        if record['provider'] != 'Chase Bank' or not record['file'].startswith('2026'):
            continue
        summary = parse(record)
        close_month = int(summary['closing_date'][5:7])
        section = None
        totals = {'payments':0.0,'purchases':0.0,'fees':0.0,'interest':0.0}
        rows = []
        for index,line in enumerate('\n'.join(record['pages'][2:]).splitlines()):
            stripped = line.strip()
            if stripped == 'PAYMENTS AND OTHER CREDITS': section='payments'; continue
            if stripped == 'PURCHASE': section='purchases'; continue
            if stripped == 'FEES CHARGED': section='fees'; continue
            if stripped == 'INTEREST CHARGED': section='interest'; continue
            if stripped.startswith(('TOTAL INTEREST FOR THIS PERIOD','2026 Totals Year-to-Date')): section=None
            if section is None:
                continue
            match = re.match(r'^(\d\d/\d\d) (.+?) (-?[\d,]*\.\d\d)$',stripped)
            if not match:
                continue  # Foreign-currency/rate continuation lines have no USD amount.
            mmdd, description, raw_amount = match.groups()
            amount = float(raw_amount.replace(',',''))
            totals[section] += amount
            month = int(mmdd[:2]); year = 2025 if month > close_month else 2026
            kind = 'transfer' if section=='payments' and re.search(r'PAYMENT|AUTOPAY',description,re.I) else 'review'
            rows.append({'id':f"chase-{record['file']}-{index}",'date':f'{year}-{mmdd[:2]}-{mmdd[3:]}',
                'description':description,'vendorDescription':'N/A','businessStatement':'N/A','amount':amount,
                'account':'Chase Sapphire ending 0642','category':'Interest' if section=='interest' else 'N/A',
                'turbotaxCategory':'N/A','expenseType':'N/A','naicsCode':'N/A','irsCode':'N/A',
                'sourceTaxLabel':'N/A','entity':'Unassigned','kind':kind,'verified':False,
                'receiptStatus':'Unknown','source':f"Chase Bank/{record['file']} row; section {section}",
                'locked':False})
        expected = {'payments':-summary['payments_credits'],'purchases':summary['purchases'],
                    'fees':summary['fees'],'interest':summary['interest']}
        for section, amount in expected.items():
            if round(totals[section]-amount,2) != 0:
                raise ValueError(f"{record['file']} {section} rows sum to {totals[section]:.2f}; statement says {amount:.2f}")
        data['transactions'].extend(rows)
        count += len(rows)
    data['chase_pdf_rows'] = count
    return data

def add_fnbo_transactions(data):
    records = json.loads((HERE/'statement_pages.json').read_text())
    count = 0
    for record in records:
        if record['provider'] != 'First National Bank of Omaha' or not record['file'].startswith('2026'):
            continue
        summary = parse(record)
        close_month = int(summary['closing_date'][5:7])
        section = None
        chunks = []
        active = None
        for index,line in enumerate('\n'.join(record['pages'][2:]).splitlines()):
            stripped = line.strip()
            if stripped == 'Payments and Other Credits': section='payments'; continue
            if stripped == 'Transactions': section='purchases'; continue
            if stripped == 'Fees Charged':
                if active: chunks.append(active); active=None
                section=None
            if section is None:
                continue
            match = re.match(r'^(\d\d-\d\d) (\d\d-\d\d) (\d{20,}) (.+)$',stripped)
            if match:
                if active: chunks.append(active)
                active=(index,section,match.group(1),match.group(2),match.group(3),[match.group(4)])
            elif active:
                active[5].append(stripped)
        if active: chunks.append(active)
        totals={'payments':0.0,'purchases':0.0}
        rows=[]
        for index,section,trans_date,post_date,reference,parts in chunks:
            body=' '.join(parts)
            amounts=re.findall(r'\$([\d,]+\.\d\d)(?:\s*CR)?',body)
            if not amounts:
                raise ValueError(f"{record['file']} has an FNBO transaction without a dollar amount: {body[:70]}")
            amount=float(amounts[-1].replace(',',''))
            if section=='payments': amount=-amount
            totals[section]+=amount
            month=int(trans_date[:2]);year=2025 if month>close_month else 2026
            description=parts[0]
            description=re.sub(r'\s*\$[\d,]+\.\d\d(?:\s*CR)?\s*$','',description).strip()
            rows.append({'id':f"fnbo-{record['file']}-{index}",'date':f'{year}-{trans_date[:2]}-{trans_date[3:]}',
                'description':description,'vendorDescription':'N/A','businessStatement':'N/A','amount':amount,
                'account':'FNBO Amtrak Guest Rewards ending 6070','category':'N/A',
                'turbotaxCategory':'N/A','expenseType':'N/A','naicsCode':'N/A','irsCode':'N/A',
                'sourceTaxLabel':'N/A','entity':'Unassigned',
                'kind':'transfer' if section=='payments' and 'PMT' in body else 'review','verified':False,
                'receiptStatus':'Unknown','source':f"FNBO/{record['file']} row; posted {post_date}; ref {reference}; section {section}",
                'locked':False})
        for section,amount in [('payments',-summary['payments_credits']),('purchases',summary['purchases'])]:
            if round(totals[section]-amount,2)!=0:
                raise ValueError(f"{record['file']} {section} rows sum to {totals[section]:.2f}; statement says {amount:.2f}")
        for kind,amount in [('fee',summary['fees']),('interest',summary['interest'])]:
            if amount:
                rows.append({'id':f"fnbo-{record['file']}-{kind}",'date':summary['closing_date'],
                    'description':f'{kind.upper()} CHARGED (statement summary)',
                    'vendorDescription':'FNBO','businessStatement':'N/A','amount':amount,
                    'account':'FNBO Amtrak Guest Rewards ending 6070',
                    'category':'Interest' if kind=='interest' else 'Fees','turbotaxCategory':'N/A',
                    'expenseType':'N/A','naicsCode':'N/A','irsCode':'N/A',
                    'sourceTaxLabel':'N/A','entity':'Unassigned','kind':'review','verified':False,
                    'receiptStatus':'Unknown','source':f"FNBO/{record['file']} {kind} summary; detail allocation pending",
                    'locked':False})
        data['transactions'].extend(rows)
        count+=len(rows)
    data['fnbo_pdf_rows']=count
    return data

def add_apple_transactions(data):
    records = json.loads((HERE/'statement_pages.json').read_text())
    clean_months={'January','February','March','May','June','July','August'}
    count=0
    for record in records:
        if record['provider']!='Goldman Sachs' or not any(month in record['file'] for month in clean_months):
            continue
        text='\n'.join(record['pages'])
        statement_month={
            'January':1,'February':2,'March':3,'May':5,'June':6,'July':7,'August':8
        }[next(month for month in clean_months if month in record['file'])]
        chunks=[];active=None;in_transactions=False
        for line in '\n'.join(record['pages'][1:]).splitlines():
            stripped=line.strip()
            if stripped=='Transactions': in_transactions=True;continue
            if stripped.startswith('Total charges, credits and returns'):
                if active: chunks.append(active);active=None
                in_transactions=False
            if not in_transactions:continue
            if re.match(r'^\d\d/\d\d/\d{4}\s+',stripped):
                if active:chunks.append(active)
                active=[stripped]
            elif active:active.append(stripped)
        if active:chunks.append(active)
        rows=[];charge_sum=0.0
        for index,chunk in enumerate(chunks):
            first=re.findall(r'-?\$[\d,]+\.\d\d',chunk[0])
            all_amounts=[value for line in chunk for value in re.findall(r'-?\$[\d,]+\.\d\d',line)]
            if not all_amounts:raise ValueError(f"{record['file']} row {index} has no amount")
            chosen=first[-1] if first else next((value for value in all_amounts if value.startswith('-')),all_amounts[-1])
            amount=float(chosen.replace('$','').replace(',',''))
            charge_sum+=amount
            date,description=chunk[0].split(' ',1)
            rows.append({'id':f"apple-{record['file']}-{index}",'date':date[6:]+'-'+date[:2]+'-'+date[3:5],
                'description':description,'vendorDescription':'N/A','businessStatement':'N/A','amount':amount,
                'account':'Apple Card statement','category':'N/A','turbotaxCategory':'N/A','expenseType':'N/A',
                'naicsCode':'N/A','irsCode':'N/A','sourceTaxLabel':'N/A','entity':'Unassigned',
                'kind':'review','verified':False,'receiptStatus':'Unknown',
                'source':f"Goldman Sachs/{record['file']} transaction row {index+1}",'locked':False})
        tail=text.split('Total charges, credits and returns')[-1].split('Apple Card is issued')[0]
        totals=re.findall(r'\$([\d,]+\.\d\d)',tail)
        if not totals:raise ValueError(f"{record['file']} lacks activity total")
        expected=float(totals[-1].replace(',',''))
        if round(charge_sum-expected,2)!=0:
            raise ValueError(f"{record['file']} rows sum to {charge_sum:.2f}; statement says {expected:.2f}")
        payment_total=re.search(r'Total payments for this period\s+(-?\$[\d,]+\.\d\d)',text)
        if not payment_total:raise ValueError(f"{record['file']} lacks payment total")
        expected_payment=float(payment_total.group(1).replace('$','').replace(',',''))
        payments=[]
        for index,line in enumerate(record['pages'][1].splitlines()):
            if line.startswith('Total payments for this period'):break
            match=re.match(r'^(\d\d/\d\d/\d{4}) (.+?) (-?\$[\d,]+\.\d\d)$',line.strip())
            if match:
                date,description,raw=match.groups();amount=float(raw.replace('$','').replace(',',''))
                payments.append({'id':f"apple-{record['file']}-payment-{index}",
                    'date':date[6:]+'-'+date[:2]+'-'+date[3:5], 'description':description,
                    'vendorDescription':'N/A','businessStatement':'N/A','amount':amount,
                    'account':'Apple Card statement','category':'N/A','turbotaxCategory':'N/A',
                    'expenseType':'N/A','naicsCode':'N/A','irsCode':'N/A','sourceTaxLabel':'N/A',
                    'entity':'Unassigned','kind':'transfer','verified':False,'receiptStatus':'Unknown',
                    'source':f"Goldman Sachs/{record['file']} payment row",'locked':False})
        if round(sum(row['amount'] for row in payments)-expected_payment,2)!=0:
            raise ValueError(f"{record['file']} payment rows do not match statement")
        interest=re.search(r'Total interest for this month\s+\$([\d,]+\.\d\d)',text)
        if interest and float(interest.group(1).replace(',','')):
            amount=float(interest.group(1).replace(',',''))
            rows.append({'id':f"apple-{record['file']}-interest",'date':f'2026-{statement_month:02d}-'+str(calendar.monthrange(2026,statement_month)[1]),
                'description':'INTEREST CHARGED (statement summary)','vendorDescription':'Apple Card',
                'businessStatement':'N/A','amount':amount,'account':'Apple Card statement',
                'category':'Interest','turbotaxCategory':'N/A','expenseType':'N/A','naicsCode':'N/A',
                'irsCode':'N/A','sourceTaxLabel':'N/A','entity':'Unassigned','kind':'review',
                'verified':False,'receiptStatus':'Unknown',
                'source':f"Goldman Sachs/{record['file']} interest summary",'locked':False})
        data['transactions'].extend(rows+payments)
        count+=len(rows)+len(payments)
    data['apple_pdf_rows']=count
    data['apple_pdf_unmatched']=['April 2026 activity differs from PDF total by 0.45','September 2026 PDF layout differs from activity total; October CSV overlaps September 29–30']
    return data
