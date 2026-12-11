"""Group-18 verifier: checks draft.txt + skip.json against chunkN.prompt.txt rules.
Usage (from repo root): python scripts/research-n5/chunks/_v18_check.py <ctx_dir> <N>
"""
import json, re, sys, os

BASE = os.path.dirname(os.path.abspath(__file__))
FORBIDDEN = [
    "the atlas", "History Atlas", "the dataset", "the database", "the polygon",
    "the map shows", "recorded slice", "the pipeline", "this narrative",
    "research product", "dataset boundary",
]

def main(ctx, n):
    root = os.path.join(BASE, ctx)
    prompt = open(os.path.join(root, f"chunk{n}.prompt.txt"), encoding="utf-8").read()
    dpath = os.path.join(root, f"chunk{n}.draft.txt")
    spath = os.path.join(root, f"chunk{n}.skip.json")
    errors, warns = [], []
    if not os.path.exists(dpath):
        print(f"FAIL {ctx}/{n}: missing chunk{n}.draft.txt"); sys.exit(1)

    prompt_ids = set(re.findall(r"\[(P\d+)\]", prompt)) | set(re.findall(r"\[(S\d+)\]", prompt))
    has_k2 = "[K2]" in prompt

    draft = open(dpath, encoding="utf-8").read()
    draft_cited = set(re.findall(r"\[(P\d+)\]", draft)) | set(re.findall(r"\[(S\d+)\]", draft))
    k2_count = len(re.findall(r"\[K2\]", draft))

    # skip.json
    skipped = set()
    if os.path.exists(spath):
        try:
            sk = json.load(open(spath, encoding="utf-8"))
        except Exception as e:
            errors.append(f"skip.json not valid JSON: {e}"); sk = []
        if not isinstance(sk, list):
            errors.append("skip.json is not a list"); sk = []
        for item in sk:
            if not (isinstance(item, dict) and set(item) == {"id", "reason"}):
                errors.append(f"skip.json entry not {{id,reason}}: {item}"); continue
            if item["id"] not in prompt_ids:
                errors.append(f"skip.json id {item['id']} not in prompt")
            elif not str(item.get("reason", "")).strip():
                errors.append(f"skip.json id {item['id']} empty reason")
            skipped.add(item["id"])
    else:
        errors.append("missing skip.json")

    # coverage: every non-skip id cited; skip ids NOT cited
    for pid in sorted(prompt_ids, key=lambda x: (x[0], int(x[1:]))):
        if pid in skipped:
            if pid in draft_cited:
                errors.append(f"skipped {pid} still cited in draft")
        elif pid not in draft_cited:
            errors.append(f"uncited {pid}")
    for cid in draft_cited:
        if cid not in prompt_ids:
            errors.append(f"citation {cid} not in prompt evidence")

    # K2: at most once; and if present must be cited once when not skipped? (K2 never skippable)
    if has_k2 and k2_count == 0:
        errors.append("[K2] never cited")
    if k2_count > 1:
        errors.append(f"[K2] cited {k2_count} times (max 1)")

    # forbidden phrases
    low = draft.lower()
    for ph in FORBIDDEN:
        if ph.lower() in low:
            errors.append(f"forbidden phrase: {ph!r}")

    # years: every 4-digit year token in draft must appear in prompt
    prompt_years = set(re.findall(r"\b[1-9]\d{3}\b", prompt))
    draft_years = re.findall(r"\b[1-9]\d{3}\b", draft)
    bad = sorted(set(y for y in draft_years if y not in prompt_years))
    if bad:
        errors.append(f"ungrounded years: {bad}")

    # comma-form numbers: any d+,ddd pattern must appear verbatim in prompt
    for m in set(re.findall(r"\b\d{1,3}(?:,\d{3})+\b", draft)):
        if m not in prompt:
            errors.append(f"comma-form number not in evidence: {m}")

    # area figures comma-free: extract area numbers from SPATIAL CHANGE line
    for m in re.findall(r"SPATIAL CHANGE \[K2\]:.*?area\s+(\d+)\s*→\s*(\d+)", prompt):
        for a in m:
            for badf in {f"{int(a):,}"}:
                if badf in draft and a not in draft:
                    errors.append(f"area figure written with commas: {badf} (write {a})")

    # raw percent figures forbidden (percent figures must be in words)
    for m in re.findall(r"\d+(?:\.\d+)?\s*(?:%|percent|per\s?cent)", draft):
        errors.append(f"percent figure not in words: {m!r}")

    # prose-only: no headings/bullets/code blocks
    for i, line in enumerate(draft.splitlines(), 1):
        s = line.strip()
        if not s:
            continue
        if re.match(r"^(#|\*|-|•|\d+\.|>|\|)", s) or s.startswith("```"):
            errors.append(f"line {i} not flowing prose: {s[:60]!r}")

    # no leading/trailing whitespace-only padding; plain paragraphs
    if not draft.strip():
        errors.append("empty draft")

    if errors:
        print(f"FAIL {ctx}/{n}:")
        for e in errors[:60]:
            print("  -", e)
        if len(errors) > 60:
            print(f"  ... and {len(errors)-60} more")
        sys.exit(1)
    print(f"OK {ctx}/{n}  (cited {len(draft_cited)}/{len(prompt_ids)-len(skipped)} non-skip ids, {len(skipped)} skipped, K2={k2_count}, {len(draft.split())} words)")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
