from pathlib import Path
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from xlsx_reader import load_sheet

BASE = Path('/Users/jonathanrsherman/Downloads/Budgets')
def book(y): return next(BASE.glob(f'*({y}).xlsx'))
def date(v):
    if isinstance(v, (int, float)):
        return (datetime(1899, 12, 30) + timedelta(days=v)).date().isoformat()
    return str(v).strip()
for year, sheet, dcol, amtcol, catcol in [
    (2014,'Transactions','A','E','G'),
    (2019,'Sheet1','A','C','D'),
    (2020,'All Transactions','A','F','G'),
    (2021,'Transactions','A','F','G'),
    (2022,'Budget Transactions YTD','A','F','G'),
    (2023,'Tax Expenses','A','H','J'),
    (2024,'All Transactions','B','D','F'),
    (2025,'Expenses','A','H','J'),
]:
    rows=load_sheet(book(year),sheet)
    dates=Counter(); cats=Counter(); amounts=[]
    for n,c in rows:
        dt=date(c.get(dcol,''))
        if dt[:4].isdigit() and 2010 <= int(dt[:4]) <= 2027:
            dates[dt[:4]] += 1
        if c.get(catcol): cats[str(c[catcol])]+=1
        if isinstance(c.get(amtcol), (int,float)): amounts.append(c[amtcol])
    print(year, sheet, 'rows', len(rows), 'date-years', dict(sorted(dates.items())), 'amounts',len(amounts),'sum',round(sum(amounts),2), 'top-cats',cats.most_common(8))

for year,sheet in [(2021,'Transactions'),(2022,'Budget Transactions YTD'),(2023,'Tax Expenses'),(2024,'All Transactions'),(2025,'Expenses')]:
    rows=load_sheet(book(year),sheet)
    print('\nHEAD',year,sheet)
    for n,c in rows[:4]: print(n,{k:str(v)[:45] for k,v in c.items() if k<='P'})
