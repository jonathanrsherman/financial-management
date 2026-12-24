"""Classify 2026 source rows for cash-flow reporting, without asserting tax deductibility."""
from collections import Counter, defaultdict
import gzip
import json
import re
from pathlib import Path

HERE=Path(__file__).resolve().parent
EDITABLE=('date','description','vendorDescription','businessStatement','amount','kind','category','turbotaxCategory','expenseType','naicsCode','irsCode','account','entity','receiptStatus','sourceTaxLabel')

# Ordered, specific merchant patterns. Industry codes are 2022 NAICS vendor industries,
# not an opinion on the user's business activity or deductibility.
RULES=[
 (r'ROOMORS|BLD\*ROOMORS', 'Roomrs', 'Rent', '531110 - Lessors of Residential Buildings and Dwellings'),
 (r'NYTIMES|NEW YORK TIMES', 'New York Times', 'Newspapers', '513110 - Newspaper Publishers'),
 (r'OPENAI|CHATGPT', 'ChatGPT', 'Software subscriptions', '513210 - Software Publishers'),
 (r'CANVA', 'Canva', 'Software subscriptions', '513210 - Software Publishers'),
 (r'SQUARESPACE|SQSP\*', 'Squarespace', 'Software subscriptions', '513210 - Software Publishers'),
 (r'GOOGLE \*|GOOGLE ONE|GOOGLE STORAGE', 'Google One', 'Cloud storage', '513210 - Software Publishers'),
 (r'APPLE\.COM/BILL|APL\*ITUNES|APPLE SERVICES', 'Apple services', 'Digital subscriptions', '513210 - Software Publishers'),
 (r'SPOTIFY', 'Spotify', 'Streaming subscriptions', '516210 - Media Streaming Distribution Services'),
 (r'DISNEY PLUS|DISNEY\+', 'Disney Plus', 'Streaming subscriptions', '516210 - Media Streaming Distribution Services'),
 (r'PEACOCK', 'Peacock', 'Streaming subscriptions', '516210 - Media Streaming Distribution Services'),
 (r'NETFLIX', 'Netflix', 'Streaming subscriptions', '516210 - Media Streaming Distribution Services'),
 (r'AURI ?NUTRITION', 'Auri Nutrition', 'Health and wellness', 'Industry review required'),
 (r'DUANE READE|WALGREENS|CVS/PHARMACY|CVS PHARMACY', 'Pharmacy', 'Pharmacy purchases', '456110 - Pharmacies and Drug Retailers'),
 (r'ALMA BROOKLYN|^ALMA ', 'Alma', 'Dining and coffee', '722515 - Snack and Nonalcoholic Beverage Bars'),
 (r'VERIZON', 'Verizon Wireless', 'Phone', '517112 - Wireless Telecommunications Carriers (except Satellite)'),
 (r'MTA\*|NYCT|METROCARD|LIVELY COMMUTER', 'MTA NYC Transit', 'Subway and transit', '485111 - Mixed Mode Transit Systems'),
 (r'UBER \*EATS|UBER EATS', 'Uber Eats', 'Dining and delivery', 'Industry review required'),
 (r'LYFT CITI BIKE|CITI BIKE', 'Citi Bike', 'Bike share', 'Industry review required'),
 (r'LYFT|UBER \*TRIP|PAYPAL PURCHASE ACH WEB UBER', 'Rideshare', 'Rideshare', '485310 - Taxi and Ridesharing Services'),
 (r'AMTRAK|SNCF VOYAGEURS|NJT RAIL|NATIONALRAI|RATP PARIS|GREYHOUND|METRO 300', 'Transit provider', 'Rail and bus travel', 'Industry review required'),
 (r'UNITED AIRLINES|DELTA AIR|JETBLUE|AMERICAN AIRLINES|SWISS AIR|AIR FRANCE', 'Airline', 'Air travel', '481111 - Scheduled Passenger Air Transportation'),
 (r'HOTEL|MARRIOTT|HILTON|GENERATOR HOTEL|AIRBNB', 'Lodging provider', 'Lodging', '721110 - Hotels (except Casino Hotels) and Motels'),
 (r'TUNECORE|DISTROKID|SOUNDCLOUD|SPLICE|DUMPMEDIA', 'Music software and distribution', 'Music production software', '513210 - Software Publishers'),
 (r'GROOVER', 'Groover', 'Music platform', 'Industry review required'),
 (r'ASCAP|BMI |SOUNDEXCHANGE|THE MLC|SHAREPRO', 'Music rights organization', 'Music royalties', '512230 - Music Publishers'),
 (r'AMAZON|AMZN', 'Amazon.com', 'Online shopping', 'Industry review required'),
 (r'MACYS|MACY.S|NORDSTROM|JCREW|J\.CREW|NIKE |UNIQLO|ENDER SPORT|ARTHUR HENDON', 'Clothing retailer', 'Clothing', 'Industry review required'),
 (r'MULBERRY MARKET|COOP-2150|WHOLE FOODS|TRADER JOE|GROCERY|SUPERMARKET|MIGROLINO', 'Grocery store', 'Groceries', '445110 - Supermarkets and Other Grocery Retailers'),
 (r'7-ELEVEN|WAWA|SHELL OIL|EXXON|BP GAS', 'Convenience store', 'Convenience store', 'Industry review required'),
 (r'ONE MEDICAL|JORDAN C\. STERN|DOCTOR|DENTAL|MEDICAL|PHARMACY', 'Healthcare provider', 'Medical', 'Industry review required'),
 (r'ALBERT GENIUS|ALBERT\.COM|MONEYLION', 'Cash advance app', 'Financial services', '522291 - Consumer Lending'),
 (r'BYNEXT', 'ByNext', 'Laundry and dry cleaning', 'Industry review required'),
 (r'MULBERRY ICONIC MAGAZI|GOTHAM NEWS|STRAND BOOK STORE', 'Books and news retailer', 'Books and periodicals', 'Industry review required'),
 (r'THE CANDY MAN|MMS NEW YORK|CHRISTMAS IN NEW YORK|T AND R GIFTSHOP|GDP\*GIFTS', 'Gift or candy shop', 'Gifts and sweets', 'Industry review required'),
 (r'APPLE STORE ', 'Apple Store', 'Electronics', 'Industry review required'),
 (r'KEEPER TAX', 'Keeper', 'Tax software', '513210 - Software Publishers'),
 (r'APPLYBLAST|TAGALICA|FUJIFILM IMAGES', 'Digital or photo service', 'Digital services', 'Industry review required'),
 (r'CLEAR \*CLEARME', 'CLEAR', 'Travel membership', 'Industry review required'),
 (r'OMNI HEALTH', 'Omni Health', 'Health services', 'Industry review required'),
 (r'RENTAL APP|APT RENTAL', 'Rental app', 'Rent and housing fees', 'Industry review required'),
 (r'OMNYWEB|SMARTRIP|NYC FERRY|SBB CFF|MTS 158 RUE|FRECILY|UA INFLT', 'Transit provider', 'Transit and travel', 'Industry review required'),
 (r'UBER \*ONE MEMBERSHIP', 'Uber One', 'Memberships', 'Industry review required'),
 (r'DOORDASH|CHIPOTLE|SWEETGREEN|CAVA NOLITA|OAKBERRY|JOEANDTHEJUICE|MIXUE|ONE CUP TEA|BUONGIORNO GELATERIA|TIGER SUGAR|STUYVESANT GOURMET|BLACK TOP ICE|LA CHA |LH\. SG|GIBRAN|PARSENN VERKAUFSSTELLE|METPETRIECT', 'Food provider', 'Dining and restaurants', '722511 - Full-Service Restaurants'),
 (r'ESSEX FARM|NEW YORK MART|WESTSIDE MARKET|WILLIAMS GRAB N GO|CANAL SMOKE GIFT', 'Food or convenience retailer', 'Groceries and convenience', 'Industry review required'),
 (r'ADIDAS|47BRAND|GREEN PERFUMES|SP THOMSON CARTER|CRISTIAN MORETTI|MS\* KRONEZURICH|TOO COOL', 'Apparel or personal goods retailer', 'Clothing and personal goods', 'Industry review required'),
 (r'ARSENAL AMERICA|SWISS SOCIETY|LALLIANCE', 'Membership organization', 'Memberships', 'Industry review required'),
 (r'ARTECHOUSE|MET MUSEUM|TOP OF THE ROCK|SPO\*NIAGARALOVERS|MAGIC HOUR AT MOXY|LSU BROOKLYN MUSIC', 'Venue', 'Events and admission', 'Industry review required'),
 (r'USPS PO |FEDEX OFFICE', 'Postal or shipping provider', 'Postage and shipping', 'Industry review required'),
 (r'FEDEX OFFICE|UPS STORE|PRINT SHOP', 'Print and shipping provider', 'Printing and shipping', 'Industry review required'),
 (r'TARGET |COSTCO |R AND R GIFT|HEAVEN GIFTS|FIFA STORE|FANATICS MERCH', 'Retailer', 'Retail purchases', 'Industry review required'),
 (r'SOCCEROOF|NYC FOOTY|US TENNIS|THE RINK|BERGBAHN|GU ADV CLUBS', 'Recreation provider', 'Sports and recreation', 'Industry review required'),
 (r'NYNJ STADIUM CONCESSIO|AMK LFF CONCESSIONS|CONCESSION', 'Concessions', 'Dining and concessions', '722511 - Full-Service Restaurants'),
 (r'GAMETIME|RESIDENT ADVISOR|WORLD CUP|NYNJ STADIUM', 'Event or ticket provider', 'Event admission', 'Industry review required'),
 (r'SOLAS|THE TIPPLER|RAINES LAW|LSU THE ARCHER|STRELAALP|RIFUGIO|BERGGASTHAUS|NEW PUNJAB|MYSTTIK|GROTTA AZZURRA|FISHERMANS CATCH|MCDONALDS|LENWICH|VENCHI|PATEA|BIRLEY PASTRY|BACKEREI|BAKEREI|GIARDINO MOUNTAIN|TEMPLE COURT BEEKMAN|PORTO RICO IMPORTING|SUNDAYHOLE', 'Restaurant or cafe', 'Dining and restaurants', '722511 - Full-Service Restaurants'),
 (r'HOSTELWORLD|COURTYARD KEENE|WALDORF ASTORIA', 'Lodging provider', 'Lodging', '721110 - Hotels (except Casino Hotels) and Motels'),
 (r'SBB CFF|BAHNHOFKIOSK|COOP-|MIGROS MM', 'Swiss retail or transit', 'Travel-area purchases', 'Industry review required'),
 (r'INTERSPORT|MATTERHORN SPORT|BATTENDIER SPORTS|EVVIVA POLO|B MAINENTE|MASSIMOBARONE|CAMILLE PARIS', 'Clothing or sports retailer', 'Clothing and sports goods', 'Industry review required'),
 (r'CHARTMETRIC|APOLLO\.IO|SPEECHIFY|CRAWLER APP', 'Digital service', 'Software subscriptions', '513210 - Software Publishers'),
 (r'ONLYFANS|CCBILL\.COM', 'Digital content platform', 'Digital content', 'Industry review required'),
 (r'ANTHONY.S SHOE REPAIRS', 'Shoe repair', 'Clothing care', 'Industry review required'),
 (r'ALBERT SAVINGS|APPLE CASH BANK XFER', 'Financial account', 'Savings transfer', '522320 - Financial Transactions Processing'),
 (r'REVOLUT', 'Revolut', 'Financial account funding', '522320 - Financial Transactions Processing'),
 (r'VENMO|CASH APP|ZELLE', 'Peer-to-peer payee', 'Peer-to-peer payment', '522320 - Financial Transactions Processing'),
 (r'ATM TRANSACTION FEE|CASH EQUIVALENT.*FEE|FOREIGN TRANSACTION FEE|ANNUAL MEMBERSHIP FEE|FEE CHARGED', 'Account issuer', 'Bank and card fees', '522210 - Credit Card Issuing'),
 (r'INTEREST CHARGED|PURCHASE INTEREST CHARGE|^INTEREST PAYMENT$', 'Account issuer', 'Interest', '522210 - Credit Card Issuing'),
 (r'COFFEE|CAFFE|CAFÉ|CAFE|STARBUCKS|DUNKIN|BAGELS|BAKEREI|BAKERY|JUICE BAR', 'Cafe or bakery', 'Dining and coffee', '722515 - Snack and Nonalcoholic Beverage Bars'),
 (r'RESTAURANT|RISTORANTE|TST\*|SQ \*|DINER|TACO|PIZZA|HALAL|DEL[I ]|EATALY|RAVIOLI|FRIED CHICKEN|ICE CREAM|GASTRO|BISTRO|BAR ', 'Restaurant or bar', 'Dining and restaurants', '722511 - Full-Service Restaurants'),
 (r'AMC |CINEMA|MOVIE|TICKETMASTER|CONCERT|NIGHTCLUB|THEATER', 'Entertainment venue', 'Entertainment', 'Industry review required'),
]

CATEGORY_TO_TAX={
 'Rent':'Home office or rent - review','Newspapers':'Other expenses: publications - review',
 'Software subscriptions':'Other expenses: software - review','Cloud storage':'Other expenses: software - review',
 'Digital subscriptions':'Other expenses: subscriptions - review','Music production software':'Other expenses: music software - review',
 'Dining and coffee':'Meals (50%) - review','Dining and delivery':'Meals (50%) - review','Dining and restaurants':'Meals (50%) - review',
 'Rideshare':'Travel - review','Bike share':'Travel - review','Rail and bus travel':'Travel - review','Air travel':'Travel - review','Lodging':'Travel - review',
 'Phone':'Utilities - review','Bank and card fees':'Commissions and fees - review','Interest':'Interest - business-use allocation review',
 'Music royalties':'Business income - review','Music platform':'Business income - review',
 'Medical':'Personal medical - eligibility review','Pharmacy purchases':'Personal medical - item review',
 'Groceries':'Personal expense','Clothing':'Personal expense','Streaming subscriptions':'Personal expense',
 'Entertainment':'Generally nondeductible entertainment - review','Peer-to-peer payment':'Payee and purpose review',
}

def cleaned(text):
 text=re.sub(r'^(TST\*|SQ \*|SP |PAYPAL PURCHASE ACH WEB )','',text.strip(),flags=re.I)
 text=re.sub(r'[^A-Z0-9 ]',' ',text.upper())
 text=re.sub(r'\b(?:NEW YORK|NY|USA|CA|ACH|WEB|INC|LLC|DEBIT|CARD|PURCHASE|PAYMENT)\b',' ',text)
 return ' '.join(text.split()[:4])

def history_map(rows):
 groups=defaultdict(list)
 for row in rows:
  if not row['date'].startswith('2025-') or '2025 expense workbook' not in row['source']:continue
  category=row.get('category','')
  if not category or category.upper()=='N/A':continue
  for text in (row.get('description',''),row.get('vendorDescription','')):
   key=cleaned(text)
   if len(key)>=7 and len(key.split())>=1:groups[key].append(row)
 return groups

def historical_match(description,groups):
 key=cleaned(description)
 if key in groups and len(groups[key])>=2:
  matches=groups[key]
 else:
  matches=[]
  for k,values in groups.items():
   if len(k)<7 or len(values)<2:continue
   if key.startswith(k+' ') or k.startswith(key+' '):matches+=values
 if not matches:return None
 categories=Counter(x['category'] for x in matches)
 category,count=categories.most_common(1)[0]
 if count<2 or count/len(matches)<.55:return None
 vendor=Counter(x.get('vendorDescription','') for x in matches if x.get('vendorDescription','') not in ('','N/A')).most_common(1)
 code=Counter(x.get('naicsCode','') for x in matches if re.match(r'^\d{6} - ',x.get('naicsCode',''))).most_common(1)
 return category,(vendor[0][0] if vendor else ''),(code[0][0] if code else '')

def transaction_kind(row):
 desc=row['description'].upper();source=row['source'].lower();amount=float(row['amount'])
 if source=='pnc-csv':
  if re.search(r'IRS TREAS 310 TAX REF|NYSTTAXRFD',desc):return 'tax_refund'
  if 'PAYPAL PURCHASE ACH WEB' in desc:return 'expense'
  if row['kind']=='transfer':return 'transfer'
  if re.search(r'ONLINE TRANSFER|BANK OF AMERICA PAYMENT|BK OF AMER VISA ONLINE PMT|APPLECARD GSBANK PAYMENT|1ST BANKCARD.*PMT|DEPT EDUCATION STUDENT LN|REVOLUT\*\*|MONEYLION|ALBERT EDI PYMNTS|^ATM WITHDRAWAL',desc):return 'transfer'
  if 'WEFORUM PAYMENTS CORPORATE' in desc or 'LIVELY INC TXN' in desc:return 'reimbursement'
  if 'REIMB' in desc and amount>0:return 'refund'
  if 'PAYROLL' in desc:return 'income'
  if 'GROOVER' in desc or 'INTEREST PAYMENT' in desc:return 'income'
  if amount>0:return 'reimbursement'
  return 'expense'
 if 'payment row' in source or ('section payments' in source and re.search(r'PAYMENT|AUTOPAY|AUTO PMT|ONLINE/MOBILE RECURRING',desc)):
  return 'transfer'
 if 'section payments' in source:
  return 'refund' if 'BAL ADJ' in desc else 'credit'
 if row['kind']=='transfer':return 'transfer'
 if amount<0:return 'refund'
 return 'expense'

def classification(row,groups):
 desc=row['description'];upper=desc.upper();kind=transaction_kind(row)
 row['kind']=kind
 category='';vendor='';code='';method='';confidence='medium'
 if kind=='tax_refund':category='Prior-year tax refund';vendor='Tax authority';method='transaction type';confidence='high'
 elif kind=='reimbursement':category='Employer or account reimbursement';vendor='Employer or account';method='transaction type';confidence='medium'
 elif kind=='credit':category='Card statement credit';vendor='Card issuer';method='transaction type';confidence='medium'
 elif kind=='refund':category='Purchase refund or fee reversal';method='transaction type';confidence='medium'
 elif kind=='transfer':
  if 'SAVINGS' in upper:category='Savings transfer';vendor='Savings account'
  elif 'APPLE CASH BANK XFER' in upper:category='Internal transfer';vendor='Apple Cash'
  elif 'PAYMENT' in upper or 'PMT' in upper:category='Debt or card payment';vendor='Account issuer'
  elif 'LOAN' in upper:category='Loan payment';vendor='Loan servicer'
  elif 'REVOLUT' in upper:category='Financial account funding';vendor='Revolut'
  elif 'ATM WITHDRAWAL' in upper:category='Cash withdrawal';vendor='ATM'
  else:category='Internal transfer';vendor='Financial account'
  method='transaction type';confidence='high'
 elif kind=='income':
  if 'PAYROLL' in upper:category='W-2 paycheck';vendor='Employer'
  elif 'GROOVER' in upper:category='Music platform receipts';vendor='Groover'
  elif 'INTEREST' in upper:category='Bank interest';vendor='Bank'
  else:category='Other receipt';vendor='Payer'
  method='transaction type';confidence='high'
 if not category:
  for pattern,name,cat,naics in RULES:
   if re.search(pattern,upper,re.I):category=cat;vendor=name;code=naics;method='merchant rule';confidence='high';break
 if not category:
  match=historical_match(desc,groups)
  if match:category,vendor,code=match;method='2025 vendor pattern';confidence='medium'
 if not category:
  raw=row.get('category','')
  if raw and raw.upper()!='N/A' and raw not in ('Services and Supplies','Other','Charity','Investment Income','Gas'):
   category=raw;method='source category';confidence='medium'
 if not category:
  category='Miscellaneous purchases' if kind=='expense' else 'Other transaction - review'
  method='fallback';confidence='low'
 if kind=='refund' and not vendor:
  match=historical_match(desc,groups)
  if match:vendor=match[1]
 if not vendor:
  key=cleaned(desc);vendor=key.title() if key else 'Merchant review required'
 row['vendorDescription']=vendor
 row['category']=category
 row['categoryMethod']=method
 row['categoryConfidence']=confidence
 if kind=='expense':
  row['businessStatement']='Business purpose not established; merchant category only'
  row['expenseType']='Needs review'
  row['turbotaxCategory']=CATEGORY_TO_TAX.get(category,'Other expenses - review')
  row['irsCode']='Review - 26 U.S.C. §162 business use or §262 personal expense'
 elif kind=='income':
  row['businessStatement']='Income source identified; tax form reconciliation pending'
  row['expenseType']='Income'
  row['turbotaxCategory']='W-2 wages' if category=='W-2 paycheck' else 'Interest income' if category=='Bank interest' else 'Business receipts - review'
  row['irsCode']='26 U.S.C. §61 - Gross income'
 elif kind=='refund':
  row['businessStatement']='Credit or reversal; match original charge'
  row['expenseType']='Excluded'
  row['turbotaxCategory']='Refund or reversal - original category review'
  row['irsCode']='Excluded - Refund or reversal'
 elif kind=='tax_refund':
  row['businessStatement']='Prior-year tax refund; taxability review required'
  row['expenseType']='Excluded'
  row['turbotaxCategory']='Prior-year tax refund - state taxability review'
  row['irsCode']='Review - state refund tax-benefit rule; federal refund excluded'
 elif kind=='reimbursement':
  row['businessStatement']='Reimbursement; match underlying expense or employer record'
  row['expenseType']='Excluded'
  row['turbotaxCategory']='Reimbursement - underlying expense review'
  row['irsCode']='Excluded - Reimbursement pending source match'
 else:
  row['businessStatement']='Balance movement; not a new purchase'
  row['expenseType']='Excluded'
  row['turbotaxCategory']='Excluded - balance movement or card credit'
  row['irsCode']='Excluded - Not an Expense'
 row['naicsCode']=code or 'Industry review required'
 row['sourceTaxLabel']='Not provided by source'
 row['verified']=False
 return row

def add_2026_categories(data):
 old=json.loads(gzip.decompress((HERE/'data/seed-v6-migration.json.gz').read_bytes()))
 data['migrationBaseline2026']={r['id']:[r.get(k) for k in EDITABLE] for r in old['transactions'] if r['date'].startswith('2026-')}
 groups=history_map(data['transactions'])
 before=Counter(r['kind'] for r in data['transactions'] if r['date'].startswith('2026-'))
 for row in data['transactions']:
  if row['date'].startswith('2026-'):classification(row,groups)
 rows=[r for r in data['transactions'] if r['date'].startswith('2026-')]
 data['categorization_2026']={'rows':len(rows),'before_kind':dict(before),'after_kind':dict(Counter(r['kind'] for r in rows)),
  'methods':dict(Counter(r['categoryMethod'] for r in rows)),
  'low_confidence':sum(r['categoryConfidence']=='low' for r in rows),
  'uncategorized':sum(not r['category'] or r['category']=='N/A' for r in rows),
  'source':'2025 workbook vendor patterns, 2026 source transaction sections, merchant rules; all provisional'}
 return data
