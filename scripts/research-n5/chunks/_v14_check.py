import json, re, io, sys, os, glob

CH = "D:/Qnap/Project Alexandria/scripts/research-n5/chunks"

def years_in(text):
    years = set()
    stripped = re.sub(r"\b(?:[Vv]ol(?:ume)?s?\.?|No\.|pp?\.|ISBN|ISSN|DOI)\s?[\d][\d.,]*", " ", text)
    for m in re.finditer(r"(?<![\d.,])(\d{1,4})\s?(?:CE|BCE|BC|AD)?(?![.,]\d)(?!\d)(?!\s?(?:km|km\u00b2|%|k m|square|sq\b))", stripped):
        raw = m.group(1)
        if len(raw) >= 3 and raw != "000":
            years.add(raw)
    return years

def check(ctx):
    d = os.path.join(CH, ctx)
    prompts = sorted(glob.glob(os.path.join(d, "chunk*.prompt.txt")), key=lambda p: int(re.search(r"chunk(\d+)", p).group(1)))
    pack_text = " ".join(io.open(p, encoding="utf-8").read() for p in prompts)
    pack_years = years_in(pack_text)
    pack_text_low = pack_text.lower()
    ok = True
    for pp in prompts:
        c = int(re.search(r"chunk(\d+)", pp).group(1))
        draft = io.open(os.path.join(d, f"chunk{c}.draft.txt"), encoding="utf-8").read()
        skip_ids = set()
        sf = os.path.join(d, f"chunk{c}.skip.json")
        rows = json.load(io.open(sf, encoding="utf-8"))
        for r in rows:
            if "id" not in r or "reason" not in r or not r["reason"].strip():
                print(f"{ctx} c{c}: BAD skip row {r}"); ok = False
            skip_ids.add(r["id"])
        p_ids = set(int(m) for m in re.findall(r"^\[P(\d+)\]", pack_text, re.M))
        s_ids = set(int(m) for m in re.findall(r"^\[S(\d+)\] P\d+:", pack_text, re.M))
        maxp, maxs = max(p_ids), max(s_ids)
        cited = set()
        for m in re.finditer(r"\[(P|S)(\d+)\]|\[K2\]", draft):
            cited.add("K2" if m.group(0) == "[K2]" else f"{m.group(1)}{m.group(2)}")
        # non-skip ids must be cited
        for n in range(1, maxp + 1):
            if f"P{n}" not in skip_ids and f"P{n}" not in cited:
                print(f"{ctx} c{c}: P{n} not cited and not skipped"); ok = False
        for n in range(1, maxs + 1):
            if f"S{n}" not in skip_ids and f"S{n}" not in cited:
                print(f"{ctx} c{c}: S{n} not cited and not skipped"); ok = False
        # skip ids must be uncited
        for sid in skip_ids:
            if sid in cited:
                print(f"{ctx} c{c}: skipped {sid} IS cited"); ok = False
        # citations resolve
        for cid in cited:
            if cid == "K2": continue
            kind, n = cid[0], int(cid[1:])
            lim = maxp if kind == "P" else maxs
            if not (1 <= n <= lim):
                print(f"{ctx} c{c}: citation {cid} does not resolve"); ok = False
        if not any(x.startswith(("P", "S")) for x in cited):
            print(f"{ctx} c{c}: no P/S citation"); ok = False
        # K2 once if carried in prompt
        has_k2 = "[K2]" in pack_text
        k2n = draft.count("[K2]")
        if has_k2 and k2n != 1:
            print(f"{ctx} c{c}: [K2] count={k2n} (expected 1)"); ok = False
        # forbidden phrases
        low = draft.lower()
        for ph in ["the atlas", "history atlas", "the dataset", "the database", "the polygon",
                   "the map shows", "recorded slice", "the pipeline", "this narrative",
                   "research product", "dataset boundary"]:
            if ph in low:
                print(f"{ctx} c{c}: forbidden phrase: {ph}"); ok = False
        # year grounding (citations stripped)
        dc = re.sub(r"\[(?:[PSK]\d*|K2)\]", " ", draft)
        for y in years_in(dc):
            if y not in pack_years:
                print(f"{ctx} c{c}: ungrounded year {y}"); ok = False
        # percent figures must be words; spatial figures comma-free
        if "%" in draft:
            print(f"{ctx} c{c}: percent symbol present"); ok = False
        for m in re.finditer(r"[\d,][\d,]*\s*(?:km\u00b2?|square)", draft):
            if "," in m.group(0):
                print(f"{ctx} c{c}: comma inside spatial figure: {m.group(0)}"); ok = False
        # prose shape
        wc = len(draft.split())
        if wc < 30:
            print(f"{ctx} c{c}: too short {wc}"); ok = False
        for ln in draft.splitlines():
            if re.match(r"^\s*(#|-|\*|\d+\.|>)", ln):
                print(f"{ctx} c{c}: non-prose line: {ln[:60]}"); ok = False
        if ok:
            print(f"{ctx} c{c}: OK ({wc} words, {len(cited)} citations)")
    return ok

allok = True
for ctx in sys.argv[1:]:
    allok = check(ctx) and allok
print("ALL OK" if allok else "FAILURES PRESENT")
