import json, re, sys

FORBIDDEN = ["the atlas", "History Atlas", "the dataset", "the database", "the polygon",
             "the map shows", "recorded slice", "the pipeline", "this narrative",
             "research product", "dataset boundary"]

def verify(ctx, n):
    d = f"scripts/research-n5/chunks/{ctx}"
    prompt = open(f"{d}/chunk{n}.prompt.txt", encoding="utf-8").read()
    draft = open(f"{d}/chunk{n}.draft.txt", encoding="utf-8").read()
    skip = json.load(open(f"{d}/chunk{n}.skip.json", encoding="utf-8"))
    errs = []
    meta = json.load(open(f"{d}/chunk{n}.meta.json", encoding="utf-8"))

    # skip.json structure
    if not isinstance(skip, list) or any(set(e) != {"id", "reason"} or not e["reason"].strip() for e in skip):
        errs.append("skip.json malformed")
    skip_ids = {e["id"] for e in skip}
    all_p = set(meta["passages"]); all_s = set(meta["statements"])
    if not skip_ids <= (all_p | all_s):
        errs.append(f"skip ids not in prompt: {sorted(skip_ids - (all_p|all_s))}")

    cited_p = set(re.findall(r"\[(P\d+)\]", draft))
    cited_s = set(re.findall(r"\[(S\d+)\]", draft))
    cited = cited_p | cited_s
    must_cite = (all_p | all_s) - skip_ids
    for i in sorted(must_cite - cited, key=lambda x: int(x[1:])):
        errs.append(f"uncited evidence id {i}")
    for i in sorted(cited - (all_p | all_s), key=lambda x: int(x[1:])):
        errs.append(f"cited id not in prompt {i}")
    for i in sorted(skip_ids & cited, key=lambda x: int(x[1:])):
        errs.append(f"skipped id also cited {i}")

    # K2 once if carried
    n_k2 = draft.count("[K2]")
    if "[K2]" in prompt and n_k2 != 1:
        errs.append(f"K2 citation count {n_k2}, expected 1")
    if "[K2]" not in prompt and n_k2:
        errs.append("K2 cited but not in prompt")

    # years grounded in prompt (ignore numbers followed by km/km2/%/square)
    years_in_prompt = set(re.findall(r"\b(?:1[0-9]{3}|20[0-9]{2})\b", prompt))
    body = re.sub(r"[\d.,]+ ?(?:km|km²|%|square)", " ", draft)
    body = re.sub(r"\[(?:P|S)\d+\]|\[K2\]", " ", body)
    for y in set(re.findall(r"\b(?:1[0-9]{3}|20[0-9]{2})\b", body)):
        if y not in years_in_prompt:
            errs.append(f"year {y} not in evidence")

    # comma-free area figures
    for m in re.finditer(r"[\d][\d,\.]* ?(?:km|km²|square)", draft):
        if "," in m.group(0):
            errs.append(f"comma in spatial figure: {m.group(0)}")

    # forbidden phrases (case-insensitive)
    low = draft.lower()
    for ph in FORBIDDEN:
        if ph in low:
            errs.append(f"forbidden phrase: {ph}")
    if "…" in draft or "..." in draft:
        errs.append("ellipsis in draft")
    if re.search(r"^#|^\s*[-*]\s|^\s*\d+\.\s", draft, re.M):
        errs.append("heading/bullet-like line in draft")

    if errs:
        print(f"FAIL {ctx} chunk{n}:")
        for e in errs: print("  -", e)
        return 1
    print(f"OK {ctx} chunk{n} ({len(must_cite)} cited, {len(skip_ids)} skipped, {len(draft.split())} words)")
    return 0

if __name__ == "__main__":
    sys.exit(verify(sys.argv[1], sys.argv[2]))
