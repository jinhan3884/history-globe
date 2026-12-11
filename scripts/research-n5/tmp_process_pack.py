import json, re, os

PACKS_DIR = "data/research/entity-time/packs"
CHUNKS_DIR = "scripts/research-n5/chunks"

def process_pack(pack_name):
    print(f"\n=== Processing {pack_name} ===")
    pack = json.loads(read(f"{PACKS_DIR}/{pack_name}.json"))
    entity = pack["entityName"]
    interval = pack["interval"]
    from_y, to_y = interval["from"], interval["to"]
    
    intv = f"{from_y}–{to_y}"
    
    # Load chunk metas
    d = f"{CHUNKS_DIR}/{pack_name}"
    metas = []
    for i in range(1, 20):
        try:
            m = json.loads(read(f"{d}/chunk{i}.meta.json"))
            metas.append(m)
        except:
            break
    
    chunk_count = len(metas)
    
    # Passage analysis: find which global passages are relevant
    # Build global passage-to-chunk mapping
    chunk_of_passage = {}
    p_cum = 0
    for ci, m in enumerate(metas):
        for j, pid in enumerate(m["passages"]):
            global_num = p_cum + j + 1
            chunk_of_passage[global_num] = (ci, j+1)  # (chunk_idx, local_p)
        p_cum += len(m["passages"])
    
    # Read full text of selected passages and identify relevant ones
    # Strategy: key sections from the main article about the entity
    relevant_passages = {}  
    
    for p in pack["passages"]:
        pid = p["passage_id"]
        num = int(pid[1:])
        sec = p["section_title"]
        txt = p["text"]
        
        # Only consider passages in the main article or key history section for the entity
        # Skip pure reference citations
        is_reference = bool(re.match(r'^\^|^\d+\.|^ISBN|^Archived|^Retrieved|^Cite error|^\s*$', txt[:50]))
        
        # Look for date mentions within the range
        years_in_range = set()
        for m in re.finditer(r'\b(19\d\d)\b', txt):
            y = int(m.group(1))
            if from_y - 5 <= y <= to_y + 5:
                years_in_range.add(y)
        
        # Keywords indicating relevance
        keywords = ["independent", "independence", "republic", "president", "coup", "constitution", 
                    "elected", "presidency", "civil war", "socialist", "nationalised", "revolution",
                    "reform", "economic", "war", "conflict", "party", "election"]
        
        has_keyword = any(kw in txt.lower()[:300] for kw in keywords)
        
        if num in chunk_of_passage and (years_in_range or (has_keyword and not is_reference)):
            ci, local_p = chunk_of_passage[num]
            if ci not in relevant_passages:
                relevant_passages[ci] = {}
            relevant_passages[ci][local_p] = {
                "global": pid, "text": txt[:1500], "section": sec
            }
    
    # Print found relevant passages
    for ci in sorted(relevant_passages.keys()):
        print(f"  Chunk{ci+1}: {len(relevant_passages[ci])} potential passages")
        for lp in sorted(relevant_passages[ci].keys()):
            info = relevant_passages[ci][lp]
            preview = info["text"][:120].replace("\n", " ")
            print(f"    P{lp} (global {info['global']}): [{info['section'][:40]}] {preview}...")

# Process Algeria 1960-1994
process_pack("ctx_algeria_1960-1994")