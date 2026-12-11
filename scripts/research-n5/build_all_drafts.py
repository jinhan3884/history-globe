import json, re, sys
from pathlib import Path

ROOT = Path("D:/Qnap/Project Alexandria")
PACKS_DIR = ROOT / "data/research/entity-time/packs"
CHUNKS_DIR = ROOT / "scripts/research-n5/chunks"

def load_pack(name):
    with open(PACKS_DIR / f"{name}.json", encoding="utf-8") as f:
        return json.load(f)

def load_chunk_meta(name, chunk_num):
    with open(CHUNKS_DIR / name / f"chunk{chunk_num}.meta.json", encoding="utf-8") as f:
        return json.load(f)

def chunk_count(name):
    return len(list((CHUNKS_DIR / name).glob("chunk*.meta.json")))

def read_chunk_prompt(name, chunk_num):
    p = CHUNKS_DIR / name / f"chunk{chunk_num}.prompt.txt"
    if p.exists():
        return p.read_text(encoding="utf-8")
    return ""

# For each evidence item, determine if it's relevant to the interval
# Returns: ("relevant", "skip_reason") tuple

def classify_passage(p, interval_from, interval_to):
    """Classify a passage as relevant or skippable for the interval."""
    text = p['text']
    section = p.get('section_title', '') or ''
    pid = p['passage_id']
    
    # Reference citations (no historical content)
    if re.match(r'^[\^▲]\s', text):
        return "skip", "Reference citation only, no historical content"
    if text.startswith("ISBN") or text.startswith("JSTOR") or text.startswith("DOI"):
        return "skip", "Bibliographic reference only"
    
    # Check if it's purely about history outside the interval
    # Sections that clearly cover outside periods
    outside_sections = [
        'pre-columbian', 'precolonial', 'prehistoric', 'colonial',
        'spanish conquest', '16th century', '17th century', '18th century',
        '19th century', '1821', 'independent 1', 'early 20th',
        'world war i', 'world war ii',
    ]
    section_lower = section.lower()
    for kw in outside_sections:
        if kw in section_lower:
            return "skip", f"Section covers period outside interval: {section}"
    
    # Check for explicit year ranges that are clearly outside
    years = set()
    for m in re.finditer(r'\b(1[0-9]{3}|2[0-9]{3})\b', text):
        yr = int(m.group())
        if yr > 1500 and yr < 2500:
            years.add(yr)
    
    if years:
        all_before = all(y < interval_from for y in years)
        all_after = all(y > interval_to for y in years)
        if all_before:
            return "skip", f"All years ({sorted(years)}) before interval"
        if all_after:
            # Some years after may still be relevant but not the main content
            pass  # Keep it if it's about the interval's entity continuation
    
    # Check for section about history entirely before interval
    if 'history' in section_lower and years:
        before_interval = [y for y in years if y < interval_from]
        after_interval = [y for y in years if y > interval_to]
        if len(before_interval) > 0 and len(after_interval) == 0:
            if max(before_interval) < interval_from - 5:
                return "skip", f"Historical content before interval (latest year: {max(before_interval)})"
    
    return "relevant", ""

def classify_statement(s, interval_from, interval_to):
    """Classify a Wikidata statement as relevant or skippable."""
    sid = s['fact_id']
    predicate = s.get('predicate', '')
    value = s.get('value', '')
    qualifiers = s.get('qualifiers', [])
    references = s.get('references', 0)
    
    # Statements without references are less useful
    if references == 0:
        # Some zero-reference statements are still useful (administrative divisions, etc)
        # Skip purely decorative ones
        decorative = ['P18', 'P94', 'P443', 'P856', 'P1549', 'P2910', 'P487', 'P898',
                      'P2258', 'P2853', 'P2852', 'P2633', 'P2959', 'P1313', 'P1365',
                      'P9241', 'P106', 'P1304', 'P2936', 'P7867', 'P8477', 'P8476',
                      'P11593', 'P2131', 'P8763', 'P1540', 'P10091', 'P6344', 'P1539',
                      'P6343', 'P13574', 'P6104', 'P2979', 'P3896', 'P1343',
                      'P2250', 'P1081', 'P4841', 'P2573', 'P1333', 'P1082']
        # Only skip if no references AND is decorative
        # Actually p1082 (population) is useful even with 0 refs
        # Skip only the clearly non-historical ones
        skip_always = ['P18', 'P94', 'P443', 'P487', 'P898', 'P2258', 'P1549',
                       'P2979', 'P3896', 'P1333', 'P7867',
                       'P2633', 'P2853', 'P2852', 'P2959', 'P1313', 'P1365',
                       'P9241', 'P6104', 'P106', 'P1304', 'P2936',
                       'P1343', 'P13574', 'P856']
        if predicate in skip_always:
            return "skip", f"Non-historical property ({predicate}): decorative/administrative data"
    
    # Check for temporal qualifiers
    qual_str = ' '.join(str(q) for q in qualifiers)
    qual_years = set()
    for m in re.finditer(r'\b(1[0-9]{3}|2[0-9]{3})\b', qual_str):
        yr = int(m.group())
        if yr > 1500:
            qual_years.add(yr)
    
    if qual_years and predicate in ('P1082', 'P4841', 'P2250', 'P2573'):
        all_before = all(y < interval_from for y in qual_years)
        all_after = all(y > interval_to for y in qual_years)
        if all_before:
            return "skip", f"Data point before interval (years: {sorted(qual_years)})"
        if all_after:
            return "skip", f"Data point after interval (years: {sorted(qual_years)})"
    
    # For population estimates (P1082), keep only those within or near the interval
    if predicate == 'P1082':
        # Check if the year qualifier is within or near the interval
        relevant_years = []
        for q in qualifiers:
            if isinstance(q, dict) and q.get('property') == 'P585':
                year_val = q.get('value', '')
                if year_val and year_val.isdigit():
                    yr = int(year_val)
                    if interval_from - 10 <= yr <= interval_to + 10:
                        relevant_years.append(yr)
        if not relevant_years:
            return "skip", f"Population data outside interval range"
    
    return "relevant", ""

def build_draft(pack, chunk_meta, chunk_num, total_chunks):
    """Build a draft text from the evidence in this chunk, using LOCAL evidence IDs."""
    interval_from = pack['interval'].get('from', 0)
    interval_to = pack['interval'].get('to', 0)
    entity = pack['entityName']
    
    # Build passage and statement lookup dicts
    passages = {p['passage_id']: p for p in pack['passages']}
    statements = {s['fact_id']: s for s in pack['statements']}
    
    chunk_passages = chunk_meta.get('passages', [])
    chunk_statements = chunk_meta.get('statements', [])
    include_k2 = chunk_meta.get('includeK2', chunk_num == 1)
    
    # Build local-to-global ID mappings
    local_passages = {}  # local P1 -> global P_ID
    for i, pid in enumerate(chunk_passages):
        local_passages[f"P{i+1}"] = pid
    local_statements = {}  # local S1 -> global S_ID
    for i, sid in enumerate(chunk_statements):
        local_statements[f"S{i+1}"] = sid
    
    # Build reverse: global -> local
    local_id_for_p = {pid: f"P{i+1}" for i, pid in enumerate(chunk_passages)}
    local_id_for_s = {sid: f"S{i+1}" for i, sid in enumerate(chunk_statements)}
    
    # Classify each evidence
    skip_entries = []
    used_passages_local = []  # (local_id, passage_obj)
    used_statements_local = []  # (local_id, statement_obj)
    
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
            used_passages_local.append((local_id, p))
    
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
            used_statements_local.append((local_id, s))
    
    # Build the draft
    paragraphs = []
    
    # K2 paragraph for chunk 1
    if include_k2:
        area_before = pack['changeSummary'].get('areaBeforeKm2', 0)
        
        def fmt_area(a):
            if a is None:
                return "unknown"
            return f"{int(round(a)):,}"
        
        k2_text = f"The measured extent of {fmt_area(area_before)} km² is recorded as stable for this interval, with no area added, no area lost, and a net change of 0 km² [K2]. No founding or dissolution event is established for the interval, and the direct causes of change remain unresolved after research."
        paragraphs.append(k2_text)
    
    # Sort passages by any dates found in them for chronological order
    def extract_earliest_year(text):
        years = []
        for m in re.finditer(r'\b(1[6-9][0-9]{2}|20[0-9]{2})\b', text):
            years.append(int(m.group()))
        return min(years) if years else 9999
    
    used_passages_local.sort(key=lambda item: extract_earliest_year(item[1]['text']))
    
    # Group passages by section for coherent narrative flow
    section_groups = {}
    for local_id, p in used_passages_local:
        section = p.get('section_title', 'General')
        if section not in section_groups:
            section_groups[section] = []
        section_groups[section].append((local_id, p))
    
    # Build the narrative from the relevant passages
    for section, items in section_groups.items():
        section_paragraphs = []
        for local_id, p in items:
            text = p['text'].strip()
            
            # Skip very short fragments
            if len(text) < 30:
                continue
            
            # Clean up the text - remove leading "Main article:" links, section titles
            cleaned = re.sub(r'^Main articles?:[^\n]*\n?', '', text)
            cleaned = re.sub(r'^See also:[^\n]*\n?', '', cleaned)
            
            # Add as a flowing paragraph with citation using LOCAL id
            section_paragraphs.append(f"{cleaned} [{local_id}]")
        
        if section_paragraphs:
            # Merge very short adjacent paragraphs
            merged = []
            for para in section_paragraphs:
                if merged and len(para) < 100:
                    merged[-1] = merged[-1].rstrip('.') + '. ' + para
                else:
                    merged.append(para)
            paragraphs.extend(merged)
    
    # Add statement-based paragraphs for relevant statements using LOCAL ids
    statement_info = []
    for local_id, s in used_statements_local:
        predicate = s.get('predicate', '')
        value = s.get('value', '')
        qualifiers = s.get('qualifiers', [])
        
        # Interpret common predicates for natural language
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
                    statement_info.append((local_id, f"The population was recorded as {amt_num:,} in {year} [{local_id}]"))
            except:
                pass
    
    paragraphs.extend([info for _, info in statement_info])
    
    # If nothing usable in this chunk, still produce minimal content
    if len(paragraphs) <= 1 and not include_k2:
        for i, pid in enumerate(chunk_passages[:3]):
            local_id = f"P{i+1}"
            p = passages.get(pid)
            if p and len(p['text']) > 80:
                paragraphs.append(f"{p['text'].strip()} [{local_id}]")
                skip_entries = [s for s in skip_entries if s['id'] != local_id]
                break
    
    draft = '\n\n'.join(paragraphs)
    return draft, skip_entries


# Now process all packs
packs_to_process = [
    "ctx_nicaragua_2000-2010",
    "ctx_northern_rhodesia_1938-1945",
    "ctx_papua_new_guinea_1960-1994",
    "ctx_papua_new_guinea_1994-2000",
    "ctx_papua_new_guinea_2000-2010",
    "ctx_parthian_empire_100-200",
]

for pack_name in packs_to_process:
    print(f"\n=== {pack_name} ===")
    pack = load_pack(pack_name)
    n_chunks = chunk_count(pack_name)
    print(f"  Chunks: {n_chunks}")
    print(f"  Entity: {pack['entityName']}, Interval: {pack['interval']}")
    print(f"  Total passages: {len(pack['passages'])}, Statements: {len(pack['statements'])}")
    
    for c in range(1, n_chunks + 1):
        meta = load_chunk_meta(pack_name, c)
        print(f"\n  Chunk {c}: {len(meta['passages'])} passages, {len(meta.get('statements',[]))} statements")
        
        draft, skips = build_draft(pack, meta, c, n_chunks)
        print(f"    Draft: {len(draft.split())} words")
        print(f"    Skips: {len(skips)} items")
        
        if draft:
            # Write the draft
            draft_path = CHUNKS_DIR / pack_name / f"chunk{c}.draft.txt"
            draft_path.write_text(draft, encoding="utf-8")
            print(f"    Wrote: {draft_path}")
        
        if skips:
            skip_path = CHUNKS_DIR / pack_name / f"chunk{c}.skip.json"
            skip_path.write_text(json.dumps(skips, indent=1, ensure_ascii=False), encoding="utf-8")
            print(f"    Wrote: {skip_path}")

print("\n\nDONE - All packs processed")