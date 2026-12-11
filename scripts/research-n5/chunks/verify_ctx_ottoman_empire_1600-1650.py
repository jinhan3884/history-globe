import json, re, sys, os

base = os.path.dirname(os.path.abspath(__file__))
ctx = os.path.join(base, "ctx_ottoman_empire_1600-1650")
FORBIDDEN = ["the atlas", "history atlas", "the dataset", "the database", "the polygon",
             "the map shows", "recorded slice", "the pipeline", "this narrative",
             "research product", "dataset boundary"]

ok = True
for n in (1, 2):
    draft_path = os.path.join(ctx, f"chunk{n}.draft.txt")
    skip_path = os.path.join(ctx, f"chunk{n}.skip.json")
    prompt_path = os.path.join(ctx, f"chunk{n}.prompt.txt")
    if not os.path.exists(draft_path) or not os.path.exists(skip_path):
        print(f"chunk{n}: MISSING files"); ok = False; continue
    draft = open(draft_path, encoding="utf-8").read()
    prompt = open(prompt_path, encoding="utf-8").read()
    skips = {e["id"] for e in json.load(open(skip_path, encoding="utf-8"))}
    cited = set(re.findall(r"\[([SPK]\d+)", draft))
    all_ids = set(re.findall(r"\[([SP]\d+)\]", prompt))
    if json.load(open(os.path.join(ctx, f"chunk{n}.meta.json"), encoding="utf-8")).get("includeK2"):
        all_ids.add("K2")
    problems = []
    bad_cite = [c for c in cited if c not in all_ids]
    skip_cited = sorted(skips & cited, key=lambda x: (x[0], int(x[1:])))
    missing = sorted((all_ids - skips) - cited, key=lambda x: (x[0], int(x[1:])))
    if bad_cite: problems.append(f"cited-but-unknown: {bad_cite}")
    if skip_cited: problems.append(f"skipped-but-cited: {skip_cited}")
    if missing: problems.append(f"uncited ({len(missing)}): {missing}")
    draft_nums = set(re.findall(r"(?<!\d)(\d{3,4})(?!\d)", draft))
    prompt_nums = set(re.findall(r"(?<!\d)(\d{3,4})(?!\d)", prompt))
    ungrounded = sorted(draft_nums - prompt_nums)
    if ungrounded: problems.append(f"ungrounded numbers: {ungrounded}")
    low = draft.lower()
    hits = [p for p in FORBIDDEN if p in low]
    if hits: problems.append(f"forbidden phrases: {hits}")
    stray = re.findall(r"\[(?![PSK\d])[^\]]*\]", draft)
    if stray: problems.append(f"stray brackets: {stray}")
    if problems:
        ok = False
        print(f"chunk{n}: PROBLEMS")
        for p in problems: print("   ", p)
    else:
        print(f"chunk{n}: OK ({len(all_ids - skips)} cited, {len(skips)} skipped, all numbers grounded)")
print("ALL OK" if ok else "FIX NEEDED")
