import json, re, sys, io
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

FORBIDDEN = [
    "the atlas", "history atlas", "the dataset", "the database", "the polygon",
    "the map shows", "recorded slice", "the pipeline", "this narrative",
    "research product", "dataset boundary",
]
CIT = re.compile(r"\[(?:P\d+|S\d+|K2)\]")
ID = re.compile(r"\[(P\d+|S\d+|K2)\]")
SPATIAL = re.compile(r"\s*(?:km|km\u00b2|square|%|percent|per cent)")

def violations_for_chunk(prompt_path: Path):
    out = []
    name = prompt_path.name
    draft_path = prompt_path.with_name(name.replace(".prompt.txt", ".draft.txt"))
    skip_path = prompt_path.with_name(name.replace(".prompt.txt", ".skip.json"))
    prompt = prompt_path.read_text(encoding="utf-8")
    prompt_ids = set(ID.findall(prompt))

    if not draft_path.exists():
        out.append(f"  MISSING draft file {draft_path.name}")
        return out, False
    if not skip_path.exists():
        out.append(f"  MISSING skip file {skip_path.name}")
        return out, False

    draft = draft_path.read_text(encoding="utf-8")
    try:
        skips = json.loads(skip_path.read_text(encoding="utf-8"))
    except Exception as e:
        out.append(f"  skip file invalid JSON: {e}")
        return out, False
    bad_entry = [s for s in skips if not (isinstance(s, dict) and isinstance(s.get("id"), str) and isinstance(s.get("reason"), str) and s["reason"].strip())]
    if bad_entry:
        out.append(f"  skip entries lacking id/reason: {bad_entry[:5]}")
    try:
        skip_ids = set(s["id"] for s in skips)
    except Exception:
        return out, False

    cited = set(ID.findall(draft))
    invented = sorted(cited - prompt_ids, key=id_sort)
    if invented:
        out.append(f"  cited ids not in prompt: {invented}")
    unknown_skip = sorted(skip_ids - prompt_ids, key=id_sort)
    if unknown_skip:
        out.append(f"  skipped ids not in prompt: {unknown_skip}")
    uncited = sorted((prompt_ids - skip_ids) - cited, key=id_sort)
    if uncited:
        out.append(f"  uncited (must be cited inline or skipped): {uncited}")
    double = sorted(skip_ids & cited, key=id_sort)
    if double:
        out.append(f"  ids BOTH skipped and cited: {double}")

    # working copy of draft with citation tokens removed for number checks
    body = CIT.sub(" ", draft)
    # mask comma-form numbers (checked separately) and spatial/percent figures
    mask_spans = []

    def mask(m):
        mask_spans.append((m.start(), m.end()))
        return " " * len(m.group(0))

    comma_re = re.compile(r"\b\d{1,3}(?:,\d{3})+\b(?!" + r"(?:" + SPATIAL.pattern + r")" + r")")
    # mask comma numbers NOT followed by spatial/percent units
    for m in re.finditer(r"\b\d{1,3}(?:,\d{3})+\b", body):
        tail = body[m.end():m.end() + 12]
        if not SPATIAL.match(" " + tail):
            mask_spans.append((m.start(), m.end()))
    masked = list(body)
    for a, b in mask_spans:
        for i in range(a, b):
            masked[i] = " "
    masked_body = "".join(masked)

    for m in re.finditer(r"\b\d{3,4}\b", masked_body):
        tok = m.group(0)
        tail = masked_body[m.end():m.end() + 12]
        if SPATIAL.match(" " + tail):
            continue
        if tok not in prompt:
            out.append(f"  year/number {tok} not found in prompt evidence")
    for m in re.finditer(r"\b\d{1,3}(?:,\d{3})+\b", body):
        tok = m.group(0)
        tail = body[m.end():m.end() + 12]
        if SPATIAL.match(" " + tail):
            continue
        if tok not in prompt:
            out.append(f"  comma-form number {tok} not found in prompt evidence")

    for m in re.finditer(r"\b\d[\d,\.]*\s*(?:%|percent|per cent)\b", draft):
        out.append(f"  percent figure must be in words: {m.group(0)!r}")
    for m in re.finditer(r"\b\d{1,3}(?:,\d{3})+\s*(?:km|km\u00b2|square)", draft):
        out.append(f"  spatial/area figure must be comma-free: {m.group(0)!r}")

    low = draft.lower()
    for ph in FORBIDDEN:
        if ph in low:
            out.append(f"  forbidden phrase: {ph!r}")

    for ln in draft.splitlines():
        s = ln.lstrip()
        if s.startswith("#") or s.startswith("- ") or s.startswith("* ") or re.match(r"\d+\.\s", s):
            out.append(f"  structural line (no headings/bullets): {ln[:60]!r}")
            break

    k2 = len(re.findall(r"\[K2\]", draft))
    if "[K2]" in prompt:
        if k2 != 1:
            out.append(f"  [K2] must appear exactly once (found {k2})")

    return out, not out

def id_sort(x):
    return (x[:1], int(x[1:]) if x[1:].isdigit() else 0)

def main():
    targets = sys.argv[1:]
    if not targets:
        print("usage: python tmp_check_drafts.py <ctxdir> [more ctxdirs...]")
        return 2
    ok_all = True
    for ctx in targets:
        p = Path(ctx)
        prompts = sorted(p.glob("chunk*.prompt.txt"))
        if not prompts:
            print(f"{p.name}: no prompts")
            ok_all = False
            continue
        print(p.name + ":")
        for pp in prompts:
            vs, ok = violations_for_chunk(pp)
            print(f"  {pp.stem.replace('.prompt','')}: {'OK' if ok else 'FAIL'}")
            for v in vs:
                print(v)
                ok_all = False
    print("ALL CLEAN" if ok_all else "PROBLEMS FOUND")
    return 0 if ok_all else 1

if __name__ == "__main__":
    sys.exit(main())
