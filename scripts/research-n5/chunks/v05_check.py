"""V05 temp checker: verifies chunkN.draft.txt against chunkN.prompt.txt.

Usage: python v05_check.py <ctx_dir> <N> [<N>...]
Checks:
  1. every non-skip [P#]/[S#] id from the prompt is cited in the draft
  2. every skip id is absent from the draft; skip ids exist in the prompt
  3. every 3-4-digit year token in the draft appears in the prompt evidence
  4. every 4+ digit numeral in the draft appears in the prompt in identical form
  5. forbidden meta-narrator phrases absent
  6. no headings/bullets; word count floor
"""
import json, re, sys

FORBIDDEN = ["the atlas", "history atlas", "the dataset", "the database",
             "the polygon", "the map shows", "recorded slice", "the pipeline",
             "this narrative", "research product", "dataset boundary"]

def years_in(text):
    text = re.sub(r"\b(?:[Vv]ol(?:ume)?s?\.?|No\.|pp?\.|ISBN|ISSN|DOI)\s?[\d][\d.,]*", " ", text)
    years = set()
    for m in re.finditer(r"(?<![\d.,])(\d{1,4})\s?(?:CE|BCE|BC|AD)?(?![.,]\d)(?!\d)(?!\s?(?:km|km\u00b2|%|k m|square|sq\b))", text):
        raw = m.group(1)
        if len(raw) >= 3 and raw != "000":
            years.add(raw)
    return years

def check(ctx, n):
    base = f"scripts/research-n5/chunks/{ctx}"
    prompt = open(f"{base}/chunk{n}.prompt.txt", encoding="utf-8").read()
    draft = open(f"{base}/chunk{n}.draft.txt", encoding="utf-8").read()
    skips = json.load(open(f"{base}/chunk{n}.skip.json", encoding="utf-8"))
    problems = []
    p_ids = set(re.findall(r"^\[P(\d+)\]", prompt, re.M))
    s_ids = set(re.findall(r"^\[S(\d+)\]", prompt, re.M))
    prompt_ids = {f"P{i}" for i in p_ids} | {f"S{i}" for i in s_ids}
    skip_ids = {r["id"] for r in skips}
    for r in skips:
        if r["id"] not in prompt_ids:
            problems.append(f"skip id {r['id']} not in prompt")
        if not r.get("reason"):
            problems.append(f"skip id {r['id']} has no reason")
    cited = set(re.findall(r"\[(P|S)(\d+)\]", draft))
    cited = {f"{a}{b}" for a, b in cited}
    unknown = cited - prompt_ids
    if unknown:
        problems.append(f"citations not in prompt: {sorted(unknown)}")
    must = prompt_ids - skip_ids
    missing = must - cited
    if missing:
        problems.append(f"uncited required ids: {sorted(missing, key=lambda x: (x[0], int(x[1:])))}")
    wrongly_cited = skip_ids & cited
    if wrongly_cited:
        problems.append(f"skipped ids cited anyway: {sorted(wrongly_cited)}")
    draft_nc = re.sub(r"\[(?:[PSK]\d*|K2)\]", " ", draft)
    py = years_in(prompt)
    bad_years = years_in(draft_nc) - py
    if bad_years:
        problems.append(f"ungrounded years: {sorted(bad_years)}")
    # 4+ digit numerals must appear in prompt identically
    prompt_norm = prompt.replace(",", "")
    for num in set(re.findall(r"\d{4,}", draft_nc)):
        if num not in prompt and num not in prompt_norm:
            problems.append(f"ungrounded numeral: {num}")
    low = draft.lower()
    for ph in FORBIDDEN:
        if ph in low:
            problems.append(f"forbidden phrase: {ph}")
    if re.search(r"^#{1,6}\s|^\s*[-*]\s|^\s*\d+\.\s", draft, re.M):
        problems.append("headings or bullet lists present")
    wc = len(draft.split())
    if wc < 30:
        problems.append(f"too short: {wc}")
    return wc, problems

def main():
    ctx = sys.argv[1]
    total_problems = 0
    for n in sys.argv[2:]:
        wc, problems = check(ctx, n)
        status = "OK" if not problems else "FAIL"
        print(f"{ctx} chunk{n}: {status} ({wc} words)")
        for p in problems:
            print(f"   - {p}")
        total_problems += len(problems)
    sys.exit(1 if total_problems else 0)

main()
