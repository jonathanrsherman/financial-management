from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from xlsx_reader import load_sheet

p=Path('/Users/jonathanrsherman/Downloads/Budgets/Jonathan Sherman_s Budget (2025).xlsx')
rows=load_sheet(p,'Expenses')
months=Counter(); types=Counter(); cats=Counter(); uniq=Counter(); sums=defaultdict(float)
bad=[]
for n,c in rows[1:]:
    if not isinstance(c.get('A'),(int,float)) or not isinstance(c.get('H'),(int,float)):
        bad.append((n,c.get('A'),c.get('H')))
        continue
    dt=(datetime(1899,12,30)+timedelta(days=c['A'])).date()
    k=dt.strftime('%Y-%m')
    months[k]+=1; sums[k]+=c['H']
    types[str(c.get('L'))]+=1
    cats[str(c.get('J'))]+=1
    uniq[(str(dt),str(c.get('E')),round(c['H'],2),str(c.get('I')))] += 1
print('month rows/sums')
for k in sorted(months): print(k,months[k],round(sums[k],2))
print('types',types)
print('categories',cats.most_common(40))
print('exact duplicate groups',sum(1 for n in uniq.values() if n>1),'duplicate extra rows',sum(n-1 for n in uniq.values() if n>1))
print('bad rows',len(bad),bad[:10])
