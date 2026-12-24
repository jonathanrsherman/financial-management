from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET
import re

BASE = Path('/Users/jonathanrsherman/Downloads/Budgets')
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}

def inspect(path):
    with ZipFile(path) as z:
        names = set(z.namelist())
        strings = []
        if 'xl/sharedStrings.xml' in names:
            root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            strings = [''.join(t.text or '' for t in si.findall('.//m:t', NS)) for si in root.findall('m:si', NS)]
        wb = ET.fromstring(z.read('xl/workbook.xml'))
        rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        targets = {r.attrib['Id']: r.attrib['Target'].lstrip('/') for r in rels}
        print('\nFILE', path.name)
        for sheet in wb.findall('m:sheets/m:sheet', NS):
            target = targets.get(sheet.attrib.get('{%s}id' % NS['r']), '')
            target = target if target.startswith('xl/') else 'xl/' + target
            if target not in names:
                print('SHEET', sheet.attrib['name'], 'missing', target)
                continue
            root = ET.fromstring(z.read(target))
            rows = root.findall('m:sheetData/m:row', NS)
            dim = root.find('m:dimension', NS)
            print('SHEET', sheet.attrib['name'], 'dimension', dim.attrib.get('ref') if dim is not None else '?', 'rows', len(rows))
            count = 0
            for row in rows:
                vals = []
                for c in row.findall('m:c', NS):
                    v = c.find('m:v', NS)
                    f = c.find('m:f', NS)
                    inline = c.find('m:is', NS)
                    raw = v.text if v is not None else ''
                    if c.attrib.get('t') == 's' and raw:
                        raw = strings[int(raw)]
                    elif inline is not None:
                        raw = ''.join(t.text or '' for t in inline.findall('.//m:t', NS))
                    if f is not None:
                        raw = '=' + (f.text or '') + (f' [{raw}]' if raw else '')
                    if raw:
                        vals.append(f"{c.attrib.get('r')}:{raw[:75]}")
                if vals:
                    print(' ', ' | '.join(vals[:12]))
                    count += 1
                if count >= 22:
                    break

for year in range(2014, 2026):
    matches = list(BASE.glob(f'*({year}).xlsx'))
    if matches:
        inspect(matches[0])
