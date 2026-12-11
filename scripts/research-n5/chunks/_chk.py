import json, re, sys, collections

COORD = {"P625","P1332","P1333","P1334","P1335","P5140","P570"}
QUANT = {"P1082","P2046","P2044","P2884","P2927","P3000","P3271","P7422","P1101","P2048","P1082","P6591"}
FILE = {"P41","P242","P154","P18","P948","P3896","P1943","P443","P485","P94","P163","P856","P691","P2713","P487","P1813","P460"}
CODE = {"P474","P2979","P935","P71","P2853","P457","P6592","P1246","P882","P1813"}
CAT = {"P31","P373","P910","P1424","P150","P527","P361","P47","P1889","P452"}
BIBL = {"P1343","P85","P906","P248","P393"}

def ids_in_prompt(path):
    txt = open(path, encoding="utf-8").read()
    pids = re.findall(r"^\[(P\d+)\]", txt, re.M)
    sids = re.findall(r"^\[(S\d+)\]", txt, re.M)
    # statement property lookup
    sprops = {}
    for m in re.finditer(r"^\[(S\d+)\] (P\d+):", txt, re.M):
        sprops[m.group(1)] = m.group(2)
    return pids, sids, sprops

def ids_in_draft(path):
    txt = open(path, encoding="utf-8").read()
    cited = set(re.findall(r"\[(P\d+|S\d+)\]", txt))
    return cited, txt

def reason_for(sid, sprops):
    p = sprops.get(sid, "")
    if p in COORD: return "raw JSON coordinate/quantity registry value"
    if p in QUANT: return "raw JSON coordinate/quantity registry value"
    if p in FILE: return "file/image/map/audio reference"
    if p in CAT: return "category reference"
    if p in CODE: return "raw code registry value"
    if p in BIBL: return "bibliographic fragment"
    return "opaque unnamed Q-id registry value"

def run(ctx, n, skip_reasons_P=None):
    base = f"scripts/research-n5/chunks/{ctx}"
    pids, sids, sprops = ids_in_prompt(f"{base}/chunk{n}.prompt.txt")
    cited, dtxt = ids_in_draft(f"{base}/chunk{n}.draft.txt")
    errs = []
    skipP = set((skip_reasons_P or {}).keys())
    citedP = {i for i in cited if i.startswith("P")}
    citedS = {i for i in cited if i.startswith("S")}
    allP, allS = set(pids), set(sids)
    # unknown ids cited
    for c in sorted(cited - allP - allS):
        errs.append(f"cited id {c} not in prompt")
    # every non-skip P cited
    for p in sorted(allP - skipP - citedP):
        errs.append(f"uncited passage {p}")
    # skip ids uncited
    for p in sorted(skipP & citedP):
        errs.append(f"skipped passage {p} cited")
    # S: everything not cited goes to skip automatically (all S registry)
    uncitedS = sorted(allS - citedS)
    for s in sorted(citedS - allS):
        errs.append(f"cited statement {s} not in prompt")
    skip = [{"id": p, "reason": (skip_reasons_P or {}).get(p, "bibliographic fragment")} for p in sorted(skipP)]
    skip += [{"id": s, "reason": reason_for(s, sprops)} for s in uncitedS]
    with open(f"{base}/chunk{n}.skip.json", "w", encoding="utf-8") as f:
        json.dump(skip, f, indent=1, ensure_ascii=False)
    # verify skip file consistency
    sk = {e["id"] for e in skip}
    for p in sorted(allP & sk & citedP):
        errs.append(f"skip file passage {p} cited")
    # years grounded: 3-4 digit numbers not followed by km/km2/%/square and not comma-form
    pt = open(f"{base}/chunk{n}.prompt.txt", encoding="utf-8").read()
    for m in re.finditer(r"\d{3,4}(?![\d,])", dtxt):
        tok = dtxt[m.start():m.end()]
        after = dtxt[m.end():m.end()+10].lower()
        if re.match(r"\s*(km|km²|%|per cent|square|square kilometres|square kilometers|metres|meters|sq)", after):
            continue
        if tok not in pt:
            errs.append(f"year/number {tok} not grounded in prompt")
    # percent words check: bare % forbidden
    if re.search(r"\d+\s?%", dtxt):
        errs.append("percent written with symbol")
    # forbidden phrases
    for ph in ["the atlas","History Atlas","the dataset","the database","the polygon","the map shows","recorded slice","the pipeline","this narrative","research product","dataset boundary"]:
        if ph.lower() in dtxt.lower():
            errs.append(f"forbidden phrase: {ph}")
    # spatial figures comma-free: any \d{1,3},\d{3} followed by km|square flagged
    for m in re.finditer(r"\d{1,3},\d{3}", dtxt):
        after = dtxt[m.end():m.end()+12].lower()
        if "km" in after or "square" in after:
            errs.append(f"comma in spatial figure: {m.group(0)}")
    return errs, len(skip)

if __name__ == "__main__":
    ctx, n = sys.argv[1], int(sys.argv[2])
    extra = json.loads(sys.argv[3]) if len(sys.argv) > 3 else None
    errs, nskip = run(ctx, n, extra)
    print(f"{ctx} chunk{n}: {nskip} skipped, errors={len(errs)}")
    for e in errs:
        print(" -", e)