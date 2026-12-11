import json, re, sys, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
BASE = r"D:/Qnap/Project Alexandria/scripts/research-n5/chunks"
FORBIDDEN = ["the atlas","History Atlas","the dataset","the database","the polygon","the map shows",
             "recorded slice","the pipeline","this narrative","research product","dataset boundary"]

def check(ctx, n):
    p = f"{BASE}/{ctx}/chunk{n}"
    prompt = open(p+".prompt.txt", encoding="utf-8").read()
    rawprompt = prompt
    draft = open(p+".draft.txt", encoding="utf-8").read()
    skips = {s["id"] for s in json.load(open(p+".skip.json", encoding="utf-8"))}
    errs = []
    # evidence ids in prompt
    P = set(re.findall(r"(?m)^\[P(\d+)\]", prompt))
    S = set(re.findall(r"(?m)^\[S(\d+)\]", prompt))
    hasK2 = "[K2]" in prompt
    # citations in draft
    cited = re.findall(r"\[(P\d+|S\d+|K2)\]", draft)
    citedset = set(cited)
    # duplicates are fine; unknown ids are errors
    for c in citedset:
        if c not in skips and c not in P and c not in S and c != "K2":
            print(f"{ctx}#{n}: cited id {c} not in prompt")
    for pid in P:
        i = "P"+pid
        if i in skips and i in citedset: print(f"{ctx}#{n}: skipped {i} but cited")
        if i not in skips and i not in citedset: print(f"{ctx}#{n}: missing citation {i}")
    for sid in S:
        i = "S"+sid
        if i in skips and i in citedset: print(f"{ctx}#{n}: skipped {i} but cited")
        if i not in skips and i not in citedset: print(f"{ctx}#{n}: missing citation {i}")
    if hasK2 and "K2" not in citedset: print(f"{ctx}#{n}: missing K2")
    if not hasK2 and "K2" in citedset: print(f"{ctx}#{n}: cited K2 but prompt has none")
    # skip.json validity
    raw = json.load(open(p+".skip.json", encoding="utf-8"))
    if not isinstance(raw, list) or any(sorted(x)!= ["id","reason"] for x in raw):
        print(f"{ctx}#{n}: skip.json malformed entries")
    # years: strip comma-grouped numbers, find 3-4 digit tokens
    txt = re.sub(r"\d{1,3}(?:,\d{3})+", "", draft)
    toks = set(re.findall(r"(?<![\d.])\d{3,4}(?![\d.])", txt))
    years = {t for t in toks if re.fullmatch(r"[12]\d{3}|\d{3}", t)}
    for t in sorted(years):
        if t not in rawprompt: print(f"{ctx}#{n}: year/token {t} not in prompt evidence")
    # forbidden phrases
    low = draft.lower()
    for ph in FORBIDDEN:
        if ph in low: print(f"{ctx}#{n}: forbidden phrase: {ph}")
    # digits+percent forbidden (percents must be in words)
    for m in re.finditer(r"\d[\d.,]*\s*(?:%|per cent|percent)", draft):
        print(f"{ctx}#{n}: digit percent form: {m.group(0)!r}")
    # comma in spatial figures
    for m in re.finditer(r"\d{1,3}(?:,\d{3})+\s*(?:km|km2|km\u00b2|square)", draft):
        print(f"{ctx}#{n}: comma in spatial figure: {m.group(0)!r}")
    print(f"{ctx}#{n}: checked ({len(P)} P, {len(S)} S, {len(skips)} skips, {len(citedset)} cited)")

if __name__ == "__main__":
    ctx, n = sys.argv[1], int(sys.argv[2])
    check(ctx, n)
