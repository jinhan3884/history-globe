import json, re, sys, os

BASE = r"D:/Qnap/Project Alexandria/scripts/research-n5/chunks"
DIRS = ["ctx_afghanistan_2000-2010", "ctx_albania_1914-1920",
        "ctx_albania_1920-1930", "ctx_albania_1930-1938"]
COUNTS = {DIRS[0]: 6, DIRS[1]: 3, DIRS[2]: 3, DIRS[3]: 3}
FORBIDDEN = ["the atlas", "history atlas", "the dataset", "the database",
             "the polygon", "the map shows", "recorded slice", "the pipeline",
             "this narrative", "research product", "dataset boundary"]

ok_all = True
for d in DIRS:
    for n in range(1, COUNTS[d] + 1):
        b = os.path.join(BASE, d)
        dp, sp, pp = (os.path.join(b, f"chunk{n}{ext}") for ext in (".draft.txt", ".skip.json", ".prompt.txt"))
        tag = f"{d}/chunk{n}"
        if not (os.path.exists(dp) and os.path.exists(sp)):
            print(f"{tag}: MISSING files"); ok_all = False; continue
        draft = open(dp, encoding="utf-8").read()
        prompt = open(pp, encoding="utf-8").read()
        try:
            skips = {e["id"] for e in json.load(open(sp, encoding="utf-8"))}
        except Exception as e:
            print(f"{tag}: BAD skip.json: {e}"); ok_all = False; continue
        cited = set(re.findall(r"\[([SPK]\d+)", draft))
        all_ids = set(re.findall(r"\[([SP]\d+)\]", prompt)); all_ids.add("K2")
        problems = []
        bad_cite = sorted([c for c in cited if c not in all_ids], key=lambda x: (x[0], int(x[1:])))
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
        if draft.strip() == "" or draft.strip().startswith("#"):
            problems.append("empty or heading-like draft")
        if problems:
            ok_all = False
            print(f"{tag}: PROBLEMS")
            for p in problems: print("   ", p)
        else:
            print(f"{tag}: OK ({len(all_ids - skips)} cited, {len(skips)} skipped, {len(draft.split())} words)")
print("ALL OK" if ok_all else "FIX NEEDED")
