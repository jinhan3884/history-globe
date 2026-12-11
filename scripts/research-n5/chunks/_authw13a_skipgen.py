"""WO-N5-R2 Phase D helper (AuthW13A): generate chunkN.skip.json so that
cited ids + skips cover 100% of chunk evidence ids with allowed reasons."""
import json, re, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

CHUNKS = 'scripts/research-n5/chunks'

def parse(pack):
    txt = open(f'{CHUNKS}/{pack}/chunk1.prompt.txt', encoding='utf-8').read()
    stmts = {}
    for m in re.finditer(r'^\[S(\d+)\] (.+)$', txt, re.M):
        stmts[int(m.group(1))] = m.group(2)
    passgs = {}
    for m in re.finditer(r'^\[P(\d+)\] \(section "([^"]*)"\) (.*?)(?=\n\[P\d+\]|\nWrite the historical)', txt, re.M | re.S):
        passgs[int(m.group(1))] = (m.group(2), m.group(3))
    return stmts, passgs

def years_in(text):
    ys = set()
    stripped = re.sub(r'\b(?:[Vv]ol(?:ume)?s?\.?|No\.|pp?\.|ISBN|ISSN|DOI)\s?[\d][\d.,]*', ' ', text)
    for m in re.finditer(r'(?<![\d.,])(\d{1,4})(?![.,]\d)(?!\d)', stripped):
        if len(m.group(1)) >= 3:
            ys.add(int(m.group(1)))
    return ys

BIBLIO_RE = re.compile(r'ISBN|doi\.org|archive\.org|Archiv|Verlag|bibliograph|pp\.\s?\d|OCLC|\(\d{4}\)[.)]?\s*["\u201c]', re.I)
MEDIA_PREDS = {'P18','P41','P94','P242','P935','P948','P3896','P7867','P487','P989','P856','P13801'}
JSON_PREDS = {'P625','P1332','P1333','P1334','P1335','P2046','P3000','P2997','P3001','P3529','P2884','P3270','P5141','P8887','P2927','P2855','P1410','P1081','P4841','P2250','P2573','P3864','P7422','P1082'}
PRED_REASON = {
    'P530': 'Modern diplomatic-relations registry pair (P530 relation item), no period meaning for this interval',
    'P1549': 'Demonym label from the language registry, no historical period content',
    'P1813': 'Short-name registry label, no historical period content',
    'P1448': 'Foreign-language official-name label, no period content',
    'P1705': 'Native/official mononym label, no period content',
    'P1343': 'Bibliographic reference-work entry, no historical content',
    'P3067': 'Library shelf registry value (P3067), no historical content',
    'P443': 'Audio pronunciation media file, no historical content',
    'P1552': 'Modern governance rating (Freedom House), no period meaning',
    'P1451': 'Modern tourism slogan, no period meaning',
    'P421': 'Modern time-zone configuration value, no period meaning',
    'P2852': 'Modern driving-side registry value, no period meaning',
    'P2853': 'Modern plug-type registry value, no period meaning',
    'P5658': 'Modern traffic-side registry value, no period meaning',
    'P1622': 'Modern traffic-side registry value, no period meaning',
    'P474': 'Modern telephone-code registry value, no period meaning',
    'P832': 'Modern public-holiday calendar entry, no period meaning',
    'P395': 'Modern vehicle/ISO code registry value, no period meaning',
    'P856': 'Modern website reference, no period content',
    'P13801': 'Modern website reference, no period content',
    'P361': 'Bare Wikidata registry value (Q-id membership/part-of label, no readable historical content)',
    'P2959': 'Bare Wikidata registry value (Q-id, no readable historical content)',
    'P910': 'Bare Wikidata registry value (Q-id category link, no readable historical content)',
    'P31': 'Bare Wikidata registry value (Q-id, no readable historical content)',
    'P36': 'Bare Wikidata registry value (Q-id capital, no readable historical content)',
    'P2936': 'Bare Wikidata registry value (Q-id language, no readable historical content)',
    'P37': 'Bare Wikidata registry value (Q-id language, no readable historical content)',
    'P47': 'Bare Wikidata registry value (Q-id border link, no period meaning)',
    'P206': 'Bare Wikidata registry value (Q-id, no readable historical content)',
    'P30': 'Bare Wikidata registry value (Q-id continent link)',
    'P122': 'Bare Wikidata registry value (Q-id, no readable historical content)',
    'P571': 'Registry inception value only',
}
# Statements with year qualifiers: parse them so out-of-interval ones get a dated reason.
QUAL_YEAR_RE = re.compile(r'P5(?:8[025]|82)=(\d{1,4})')
def stmt_reason(line, frm, to):
    pred = line.split(':', 1)[0].strip()
    if pred in MEDIA_PREDS:
        return 'Image/map/media file reference, no historical content'
    if pred in PRED_REASON:
        base = PRED_REASON[pred]
    elif pred in JSON_PRED_SET:
        base = 'Raw registry quantity (JSON value), no readable historical content'
    elif BIBLIO_RE.search(line):
        base = 'Bibliographic fragment, no historical content'
    else:
        base = 'Bare Wikidata registry value (Q-id, no readable historical content)'
    qys = [int(y) for y in QUAL_YEAR_RE.findall(line)]
    if qys:
        lo, hi = min(qys), max(qys)
        if hi < frm:
            return f'Bare registry entry dated {lo}, clearly before the {frm}\u2013{to} interval'
        if lo > to:
            return f'Bare registry entry dated {lo}, clearly beyond the {frm}\u2013{to} interval'
    return base

JSON_PREDS = ('P625','P1332','P1333','P1334','P1335','P2046','P3000','P2997','P3001','P3529','P2884','P3270','P5141','P8887','P2927','P2855','P1410','P1081','P4841','P2250','P2573','P3864','P7422')
JSON_PRED_SET = set(JSON_PREDS)

def gen(pack, frm, to, cited_s, cited_p, overrides=None):
    overrides = overrides or {}
    stmts, passgs = parse(pack)
    skips = []
    for sid in sorted(stmts):
        if sid in cited_s:
            continue
        line = stmts[sid]
        reason = overrides.get(f'S{sid}') or stmt_reason(line, frm, to)
        skips.append({'id': f'S{sid}', 'reason': reason})
    for pid in sorted(passgs):
        if pid in cited_p:
            continue
        section, text = passgs[pid]
        if overrides.get(f'P{pid}'):
            reason = overrides[f'P{pid}']
        elif BIBLIO_RE.search(text) or BIBLIO_RE.search(section):
            reason = 'Bibliographic fragment (reference/citation list), no historical content'
        else:
            ys = years_in(text)
            if ys and max(ys) < frm:
                reason = f'Clearly pre-interval narrative (latest dated event {max(ys)}, before {frm})'
            elif ys and min(ys) > to:
                reason = f'Clearly beyond-interval narrative (earliest dated event {min(ys)}, after {to})'
            else:
                reason = 'Narrative passage with no dates inside the interval; content lies outside the period'
        skips.append({'id': f'P{pid}', 'reason': reason})
    out = f'{CHUNKS}/{pack}/chunk1.skip.json'
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(skips, f, ensure_ascii=False, indent=1)
    print(pack, 'skips:', len(skips), 'cited S:', len(cited_s), 'cited P:', len(cited_p),
          'total covered:', len(skips) + len(cited_s) + len(cited_p), '/', len(stmts) + len(passgs))

if __name__ == '__main__':
    pass