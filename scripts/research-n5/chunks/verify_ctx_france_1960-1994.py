import json, re, sys, os

base = r"D:/Qnap/Project Alexandria/scripts/research-n5/chunks/ctx_france_1960-1994"
FORBIDDEN = ["the atlas", "history atlas", "the dataset", "the database", "the polygon",
             "the map shows", "recorded slice", "the pipeline", "this narrative",
             "research product", "dataset boundary"]

ok = True
for n in range(1, 5):
    draft_path = os.path.join(base, f"chunk{n}.draft.txt")
    skip_path = os.path.join(base, f"chunk{n}.skip.json")
    prompt_path = os.path.join(base, f"chunk{n}.prompt.txt")
    if not os.path.exists(draft_path) or not os.path.exists(skip_path):
        print(f"chunk{n}: MISSING files"); ok = False; continue
    draft = open(draft_path, encoding="utf-8").read()
    prompt = open(prompt_path, encoding="utf-8").read()
    skips = {e["id"] for e in json.load(open(skip_path, encoding="utf-8"))}
    cited = set(re.findall(r"\[([SPK]\d+)", draft))
    all_ids = set(re.findall(r"\[([SP]\d+)\]", prompt))
    all_ids.add("K2")
    problems = []
    # ids cited but not in prompt
    bad_cite = [c for c in cited if c not in all_ids]
    # skip ids cited
    skip_cited = sorted(skips & cited, key=lambda x: (x[0], int(x[1:])))
    # non-skip ids not cited
    missing = sorted((all_ids - skips) - cited, key=lambda x: (x[0], int(x[1:])))
    if bad_cite: problems.append(f"cited-but-unknown: {bad_cite}")
    if skip_cited: problems.append(f"skipped-but-cited: {skip_cited}")
    if missing: problems.append(f"uncited ({len(missing)}): {missing}")
    # years grounding: 3-4 digit numbers in draft must appear in prompt
    draft_nums = set(re.findall(r"(?<!\d)(\d{3,4})(?!\d)", draft))
    prompt_nums = set(re.findall(r"(?<!\d)(\d{3,4})(?!\d)", prompt))
    ungrounded = sorted(draft_nums - prompt_nums)
    if ungrounded: problems.append(f"ungrounded numbers: {ungrounded}")
    low = draft.lower()
    hits = [p for p in FORBIDDEN if p in low]
    if hits: problems.append(f"forbidden phrases: {hits}")
    if "[" in draft.replace("[P","").replace("[S","").replace("[K2",""):
        # loose check for stray bracketed text that is not a citation
        stray = re.findall(r"\[(?![PSK\d])[^\]]*\]", draft)
        if stray: problems.append(f"stray brackets: {stray}")
    if problems:
        ok = False
        print(f"chunk{n}: PROBLEMS")
        for p in problems: print("   ", p)
    else:
        print(f"chunk{n}: OK ({len(all_ids - skips)} cited, {len(skips)} skipped, all numbers grounded)")
print("ALL OK" if ok else "FIX NEEDED")
