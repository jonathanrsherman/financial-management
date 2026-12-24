from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET
import re

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}

def sheets(path):
    with ZipFile(path) as z:
        wb = ET.fromstring(z.read('xl/workbook.xml'))
        rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        targets = {r.attrib['Id']: r.attrib['Target'].lstrip('/') for r in rels}
        for sheet in wb.findall('m:sheets/m:sheet', NS):
            target = targets.get(sheet.attrib.get('{%s}id' % NS['r']), '')
            target = target if target.startswith('xl/') else 'xl/' + target
            yield sheet.attrib['name'], target

def load_sheet(path, sheet_name):
    path = Path(path)
    with ZipFile(path) as z:
        shared = []
        if 'xl/sharedStrings.xml' in z.namelist():
            root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            shared = [''.join(t.text or '' for t in si.findall('.//m:t', NS)) for si in root.findall('m:si', NS)]
        target = dict(sheets(path))[sheet_name]
        root = ET.fromstring(z.read(target))
        result = []
        for row in root.findall('m:sheetData/m:row', NS):
            cells = {}
            for c in row.findall('m:c', NS):
                ref = c.attrib['r']
                col = re.match(r'[A-Z]+', ref).group()
                v = c.find('m:v', NS)
                inline = c.find('m:is', NS)
                raw = v.text if v is not None else None
                if c.attrib.get('t') == 's' and raw is not None:
                    raw = shared[int(raw)]
                elif inline is not None:
                    raw = ''.join(t.text or '' for t in inline.findall('.//m:t', NS))
                elif raw is not None and c.attrib.get('t') not in ('str', 'e', 'b'):
                    try: raw = float(raw)
                    except ValueError: pass
                if raw is not None:
                    cells[col] = raw
            if cells:
                result.append((int(row.attrib['r']), cells))
        return result
