#!/usr/bin/env python3
"""Process 6 packs: build draft text and skip.json for each chunk."""

import json, re, sys
from pathlib import Path

ROOT = Path("D:/Qnap/Project Alexandria")
PACKS_DIR = ROOT / "data/research/entity-time/packs"
CHUNKS_DIR = ROOT / "scripts/research-n5/chunks"

PACK_NAMES = [
    "ctx_afghanistan_1960-1994",
    "ctx_afghanistan_1994-2000",
    "ctx_afghanistan_2000-2010",
    "ctx_australia_1945-1960",
    "ctx_australia_1994-2000",
    "ctx_australia_2000-2010",
]

# Properties that are purely decorative/administrative — skip when 0 references
DECORATIVE_PROPS = {
    'P18', 'P94', 'P443', 'P856', 'P1549', 'P2910', 'P487', 'P898',
    'P2258', 'P2853', 'P2852', 'P2633', 'P2959', 'P1313', 'P1365',
    'P9241', 'P106', 'P1304', 'P2936', 'P7867', 'P8477', 'P8476',
    'P11593', 'P2131', 'P8763', 'P1540', 'P10091', 'P6344', 'P1539',
    'P6343', 'P13574', 'P6104', 'P2979', 'P3896', 'P1343',
    'P2250', 'P1081', 'P4841', 'P2573', 'P1333', 'P1082',
    'P18', 'P94', 'P443', 'P487', 'P898', 'P2258', 'P1549',
    'P2979', 'P3896', 'P1333', 'P7867', 'P2633', 'P2853', 'P2852',
    'P2959', 'P1313', 'P1365', 'P9241', 'P6104', 'P106', 'P1304', 'P2936',
    'P1343', 'P13574', 'P856', 'P242', 'P41', 'P35', 'P373', 'P935',
    'P237', 'P47', 'P530', 'P150', 'P463', 'P571', 'P17', 'P36',
    'P85', 'P38', 'P5125', 'P172', 'P1792', 'P122', 'P1906', 'P5008',
    'P40', 'P610', 'P37', 'P2596', 'P1465', 'P3075', 'P1464',
    'P1424', 'P5138', 'P2451', 'P2067', 'P8328', 'P8687', 'P8198',
    'P5140', 'P209', 'P1448', 'P1082',
}
# Non-historical props always skip
SKIP_ALWAYS = {
    'P18', 'P94', 'P443', 'P487', 'P898', 'P2258', 'P1549',
    'P2979', 'P3896', 'P1333', 'P7867', 'P2633', 'P2853', 'P2852',
    'P2959', 'P1313', 'P1365', 'P9241', 'P6104', 'P106', 'P1304', 'P2936',
    'P1343', 'P13574', 'P856', 'P242', 'P41', 'P35', 'P373', 'P935',
    'P237', 'P47', 'P530', 'P150', 'P463', 'P571', 'P17', 'P36',
    'P85', 'P38', 'P5125', 'P172', 'P1792', 'P122', 'P1906', 'P5008',
    'P40', 'P610', 'P37', 'P2596', 'P1465', 'P3075', 'P1464',
    'P1424', 'P5138', 'P2451', 'P2067', 'P8328', 'P8687', 'P8198',
    'P5140', 'P209', 'P1448',
}

def load_pack(name):
    with open(PACKS_DIR / f"{name}.json", encoding="utf-8") as f:
        return json.load(f)

def load_chunk_meta(name, chunk_num):
    with open(CHUNKS_DIR / name / f"chunk{chunk_num}.meta.json", encoding="utf-8") as f:
        return json.load(f)

def chunk_count(name):
    return len(list((CHUNKS_DIR / name).glob("chunk*.meta.json")))

def classify_passage(p, interval_from, interval_to):
    text = p['text']
    section = p.get('section_title', '') or ''
    
    # Reference citations (no historical content)
    if re.match(r'^[\^▲]\s', text):
        return "skip", "Reference citation only, no historical content"
    if text.startswith("ISBN") or text.startswith("JSTOR") or text.startswith("DOI"):
        return "skip", "Bibliographic reference only"
    if text.startswith("Cite error"):
        return "skip", "Cite error only"
    if re.match(r'^\d+\s', text) and 'Archived' in text:
        return "skip", "Reference entry"
    
    # Sections that clearly cover periods outside interval
    outside_section_kw = [
        'prehistory', 'prehistoric', 'antiquity', 'medieval', 'hotak',
        'durrani', 'barakzai', 'colonial', 'pre-columbian', 'precolonial',
        '16th century', '17th century', '18th century', '19th century',
        'world war i', 'world war ii',
    ]
    section_lower = section.lower()
    # For Afghan packs, the "History" section covers everything; we need content-based checks
    if not section_lower.startswith('afghanistan — history') and not section_lower.startswith('australia — history'):
        for kw in outside_section_kw:
            if kw in section_lower:
                return "skip", f"Section covers period outside interval: {section}"
    
    # Check for explicit years
    years = set()
    for m in re.finditer(r'\b(1[4-9][0-9]{2}|20[0-9]{2})\b', text):
        yr = int(m.group())
        if 1400 < yr < 2500:
            years.add(yr)
    
    if years and not section_lower.startswith('australia — history'):
        # Check if all years are far before or after
        before = [y for y in years if y < interval_from - 5]
        after = [y for y in years if y > interval_to + 5]
        in_interval = [y for y in years if interval_from - 5 <= y <= interval_to + 5]
        
        # Pre-20th century content in a non-history section
        if before and not after and not in_interval and max(before) < min(interval_from - 10, 1900):
            return "skip", f"Historical content before interval (years: {sorted(before)})"
        
        # Only BCE references and ancient content
        if 'bce' in text.lower() or 'bc' in text.split():
            if not in_interval:
                return "skip", "BCE/BC content only"
    
    # Short fragments that are purely citations
    cleaned = re.sub(r'^Main articles?:[^\n]*\n?', '', text)
    cleaned = re.sub(r'^See also:[^\n]*\n?', '', cleaned)
    cleaned = re.sub(r'^Further information:[^\n]*\n?', '', cleaned)
    if len(cleaned.strip()) < 20:
        return "skip", "Too short for meaningful content"
    
    return "relevant", ""

def classify_statement(s, interval_from, interval_to):
    predicate = s.get('predicate', '')
    qualifiers = s.get('qualifiers', [])
    references = s.get('references', 0)
    
    # Skip non-historical decorative properties
    if predicate in SKIP_ALWAYS:
        return "skip", f"Non-historical property ({predicate})"
    
    # Check temporal qualifiers
    qual_str = json.dumps(qualifiers)
    qual_years = set()
    for m in re.finditer(r'\b(1[0-9]{3}|2[0-9]{3})\b', qual_str):
        yr = int(m.group())
        if 1800 < yr < 2100:
            qual_years.add(yr)
    
    if qual_years:
        all_before = all(y < interval_from for y in qual_years)
        all_after = all(y > interval_to for y in qual_years)
        if all_before and predicate in ('P1082', 'P4841', 'P2250', 'P2573', 'P1081', 'P2131'):
            return "skip", f"Data point before interval (years: {sorted(qual_years)})"
        if all_after and predicate in ('P1082', 'P4841', 'P2250', 'P2573', 'P1081', 'P2131'):
            return "skip", f"Data point after interval (years: {sorted(qual_years)})"
    
    # For population (P1082), keep only those near the interval
    if predicate == 'P1082':
        relevant_years = []
        for q in qualifiers:
            if isinstance(q, dict) and q.get('property') == 'P585':
                year_val = q.get('value', '')
                if year_val and year_val.isdigit():
                    yr = int(year_val)
                    if interval_from - 5 <= yr <= interval_to + 5:
                        relevant_years.append(yr)
        if not relevant_years:
            return "skip", "Population data outside interval range"
        if references == 0:
            return "skip", "Population data with no references"
    
    return "relevant", ""

def extract_years(text):
    years = []
    for m in re.finditer(r'\b(1[6-9][0-9]{2}|20[0-9]{2})\b', text):
        years.append(int(m.group()))
    return years

def build_draft(pack, chunk_meta, chunk_num, total_chunks):
    interval_from = pack['interval']['from']
    interval_to = pack['interval']['to']
    entity = pack['entityName']
    
    passages = {p['passage_id']: p for p in pack['passages']}
    statements = {s['fact_id']: s for s in pack['statements']}
    
    chunk_passages = chunk_meta.get('passages', [])
    chunk_statements = chunk_meta.get('statements', [])
    include_k2 = chunk_meta.get('includeK2', chunk_num == 1)
    
    # Local ID mappings
    local_p = {f"P{i+1}": pid for i, pid in enumerate(chunk_passages)}
    local_s = {f"S{i+1}": sid for i, sid in enumerate(chunk_statements)}
    
    skip_entries = []
    used_passages = []
    used_statements = []
    
    for i, pid in enumerate(chunk_passages):
        local_id = f"P{i+1}"
        p = passages.get(pid)
        if not p:
            skip_entries.append({"id": local_id, "reason": "Passage not found in pack"})
            continue
        status, reason = classify_passage(p, interval_from, interval_to)
        if status == "skip":
            skip_entries.append({"id": local_id, "reason": reason})
        else:
            used_passages.append((local_id, p))
    
    for i, sid in enumerate(chunk_statements):
        local_id = f"S{i+1}"
        s = statements.get(sid)
        if not s:
            skip_entries.append({"id": local_id, "reason": "Statement not found in pack"})
            continue
        status, reason = classify_statement(s, interval_from, interval_to)
        if status == "skip":
            skip_entries.append({"id": local_id, "reason": reason})
        else:
            used_statements.append((local_id, s))
    
    paragraphs = []
    
    # K2 spatial paragraph (only for chunk 1)
    if include_k2:
        area_before = pack['changeSummary'].get('areaBeforeKm2')
        area_after = pack['changeSummary'].get('areaAfterKm2')
        area_added = pack['changeSummary'].get('areaAddedKm2', 0)
        area_lost = pack['changeSummary'].get('areaLostKm2', 0)
        net_change = pack['changeSummary'].get('netAreaChangeKm2', 0)
        
        def fmt_area(a):
            if a is None:
                return "unknown"
            return f"{int(round(a)):,}"
        
        if area_before is not None and area_after is not None:
            k2 = f"The measured extent of {fmt_area(area_before)} km² remained stable throughout the interval, with {fmt_area(area_added)} km² added and {fmt_area(area_lost)} km² lost, resulting in a net change of {fmt_area(net_change)} km² [K2]."
        else:
            k2 = f"No precise measurement of territorial extent is available for this interval, and the direct causes of any change remain unresolved after research [K2]."
        
        paragraphs.append(k2)
    
    # Group passages by section for coherent flow, sort by year
    used_passages.sort(key=lambda x: min(extract_years(x[1]['text']) or [9999]))
    
    section_groups = {}
    for local_id, p in used_passages:
        section = p.get('section_title', 'General')
        if section not in section_groups:
            section_groups[section] = []
        section_groups[section].append((local_id, p))
    
    # Build narrative from passages
    for section, items in section_groups.items():
        for local_id, p in items:
            text = p['text'].strip()
            if len(text) < 30:
                continue
            
            # Clean up boilerplate
            cleaned = re.sub(r'^Main articles?:[^\n]*\n?', '', text)
            cleaned = re.sub(r'^See also:[^\n]*\n?', '', cleaned)
            cleaned = re.sub(r'^Further information:[^\n]*\n?', '', cleaned)
            
            # Remove image captions in parentheses
            cleaned = re.sub(r'^[A-Z][a-z]+ (?:troops|soldiers|forces|in) .+$', '', cleaned, flags=re.MULTILINE)
            
            if len(cleaned.strip()) < 30:
                continue
            
            # Merge very short adjacent paragraphs into the previous
            if paragraphs and len(cleaned) < 100:
                paragraphs[-1] = paragraphs[-1].rstrip('.') + '. ' + cleaned + f" [{local_id}]"
            else:
                paragraphs.append(f"{cleaned} [{local_id}]")
    
    # Add statement-based paragraphs
    for local_id, s in used_statements:
        predicate = s.get('predicate', '')
        value = s.get('value', '')
        qualifiers = s.get('qualifiers', [])
        
        if predicate == 'P1082':  # Population
            year = ''
            for q in qualifiers:
                if isinstance(q, dict) and q.get('property') == 'P585':
                    year = q.get('value', '')
            try:
                if isinstance(value, dict):
                    amt = value.get('amount', '')
                    if amt.startswith('+'):
                        amt = amt[1:]
                    amt_num = int(float(amt))
                    paragraphs.append(f"The population was recorded as {amt_num:,} in {year} [{local_id}]")
            except (ValueError, TypeError):
                pass
        
        elif predicate == 'P1081':  # Human Development Index
            year = ''
            for q in qualifiers:
                if isinstance(q, dict) and q.get('property') == 'P585':
                    year = q.get('value', '')
            try:
                if isinstance(value, dict):
                    val = value.get('amount', '')
                    if val.startswith('+'):
                        val = val[1:]
                    paragraphs.append(f"The Human Development Index was {val} in {year} [{local_id}]")
            except (ValueError, TypeError):
                pass
        
        elif predicate == 'P2131':  # GDP (nominal)
            year = ''
            for q in qualifiers:
                if isinstance(q, dict) and q.get('property') == 'P585':
                    year = q.get('value', '')
            try:
                if isinstance(value, dict):
                    amt = value.get('amount', '')
                    if amt.startswith('+'):
                        amt = amt[1:]
                    if amt:
                        amt_f = float(amt)
                        if amt_f > 1e12:
                            paragraphs.append(f"GDP (nominal) was ${amt_f/1e12:.2f} trillion in {year} [{local_id}]")
                        elif amt_f > 1e9:
                            paragraphs.append(f"GDP (nominal) was ${amt_f/1e9:.2f} billion in {year} [{local_id}]")
                        else:
                            paragraphs.append(f"GDP (nominal) was ${amt_f:,.0f} in {year} [{local_id}]")
            except (ValueError, TypeError):
                pass
        
        elif predicate == 'P2250':  # Life expectancy
            year = ''
            for q in qualifiers:
                if isinstance(q, dict) and q.get('property') == 'P585':
                    year = q.get('value', '')
            try:
                if isinstance(value, dict):
                    val = value.get('amount', '')
                    if val.startswith('+'):
                        val = val[1:]
                    paragraphs.append(f"Life expectancy was {val} years in {year} [{local_id}]")
            except (ValueError, TypeError):
                pass
        
        elif predicate == 'P4841':  # Total fertility rate
            year = ''
            for q in qualifiers:
                if isinstance(q, dict) and q.get('property') == 'P585':
                    year = q.get('value', '')
            try:
                if isinstance(value, dict):
                    val = value.get('amount', '')
                    if val.startswith('+'):
                        val = val[1:]
                    paragraphs.append(f"The total fertility rate was {val} children per woman in {year} [{local_id}]")
            except (ValueError, TypeError):
                pass
        
        elif predicate == 'P3864':  # Age of majority - skip unless relevant
            continue
        
        elif predicate == 'P8328':  # max temp record
            continue
        elif predicate == 'P8477':  # min temp record
            continue
        elif predicate == 'P8476':  # avg temp
            continue
        elif predicate == 'P1198':  # unemployment rate
            continue
        elif predicate == 'P2140':  # foreign aid
            continue
    
    # If nothing usable, produce minimal fallback
    if len(paragraphs) <= 1 and not include_k2:
        for i, pid in enumerate(chunk_passages[:3]):
            local_id = f"P{i+1}"
            p = passages.get(pid)
            if p and len(p['text']) > 80:
                paragraphs.append(f"{re.sub(r'^Main articles?:[^\n]*\n?', '', p['text']).strip()} [{local_id}]")
                skip_entries = [s for s in skip_entries if s['id'] != local_id]
                break
    
    draft = '\n\n'.join(paragraphs)
    return draft, skip_entries


def main():
    for pack_name in PACK_NAMES:
        print(f"\n=== {pack_name} ===")
        pack = load_pack(pack_name)
        n_chunks = chunk_count(pack_name)
        print(f"  Chunks: {n_chunks}")
        print(f"  Entity: {pack['entityName']}, Interval: {pack['interval']['from']}–{pack['interval']['to']}")
        print(f"  Total passages: {len(pack['passages'])}, Statements: {len(pack['statements'])}")
        
        for c in range(1, n_chunks + 1):
            meta = load_chunk_meta(pack_name, c)
            print(f"\n  Chunk {c}: {len(meta['passages'])} passages, {len(meta.get('statements',[]))} statements")
            
            draft, skips = build_draft(pack, meta, c, n_chunks)
            print(f"    Draft: {len(draft.split())} words")
            print(f"    Skips: {len(skips)} items")
            
            if draft:
                draft_path = CHUNKS_DIR / pack_name / f"chunk{c}.draft.txt"
                draft_path.write_text(draft, encoding="utf-8")
                print(f"    Wrote: {draft_path}")
            
            if skips:
                skip_path = CHUNKS_DIR / pack_name / f"chunk{c}.skip.json"
                skip_path.write_text(json.dumps(skips, indent=1, ensure_ascii=False), encoding="utf-8")
                print(f"    Wrote: {skip_path}")

if __name__ == "__main__":
    main()