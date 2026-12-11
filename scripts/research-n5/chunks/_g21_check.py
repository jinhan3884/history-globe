# Temporary wave-2 group-21 draft checker. Used by V21 and delegated helpers; DELETE after group sealed.
import json, re, sys
from pathlib import Path

FORBIDDEN = [
    "the atlas", "history atlas", "the dataset", "the database", "the polygon",
    "the map shows", "recorded slice", "the pipeline", "this narrative",
    "research product", "dataset boundary",
]

def check(ctx: str, chunk: str):
    base = Path("scripts/research-n5/chunks") / ctx
    prompt = (base / f"{chunk}.prompt.txt").read_text(encoding="utf-8")
    draft_p = base / f"{chunk}.draft.txt"
    skip_p = base / f"{chunk}.skip.json"
    if not draft_p.exists() or not skip_p.exists():
        print(f"{ctx}/{chunk}: MISSING FILES")
        return
    draft = draft_p.read_text(encoding="utf-8")
    try:
        skip = json.loads(skip_p.read_text(encoding="utf-8"))
    except Exception as e:
        print(f"{ctx}/{chunk}: skip.json invalid JSON: {e}")
        return
    problems = []
    pids = set(re.findall(r"\[(P\d+)\]", prompt))
    sids = set(re.findall(r"\[(S\d+)\]", prompt))
    all_ids = pids | sids
    cited = set(re.findall(r"\[(P\d+|S\d+|K2)\]", draft))
    skip_ids = set()
    if not isinstance(skip, list):
        print(f"{ctx}/{chunk}: skip.json not a list")
        return
    for e in skip:
        if not isinstance(e, dict) or "id" not in e or "reason" not in e or not e["reason"]:
            problems.append(f"skip entry malformed: {e!r}")
            continue
        sid = e["id"]
        skip_ids.add(sid)
        if sid not in all_ids:
            problems.append(f"skip id not in prompt: {sid}")
        if sid in cited:
            problems.append(f"skip id also cited: {sid}")
    for pid in sorted(all_ids):
        if pid not in cited and pid not in skip_ids:
            problems.append(f"uncited id {pid}")
    for sid in sorted(cited - {"K2"}):
        if sid not in all_ids:
            problems.append(f"cited id not in prompt: {sid}")
    ptxt = prompt.replace(",", "")
    for m in re.finditer(r"(?<![0-9.,])(\d{3,4})(?![0-9])", draft):
        tail = draft[m.end():m.end() + 4]
        if tail.lstrip().startswith(("km", "%", "sq")):
            continue
        num = m.group(1)
        if num not in ptxt:
            problems.append(f"ungrounded year: {num}")
    low = draft.lower()
    for ph in FORBIDDEN:
        if ph in low:
            problems.append(f"forbidden phrase: {ph}")
    if "[K2]" in prompt and "K2" not in cited and "K2" not in skip_ids:
        problems.append("K2 not cited")
    status = "PASS" if not problems else "FAIL"
    print(f"{ctx}/{chunk}: {status}")
    for p in problems:
        print(f"  - {p}")

if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        sys.exit("usage: python _g21_check.py <ctx_dir> <chunk> [<ctx2> <chunk2> ...]")
    it = iter(args)
    for ctx, chunk in zip(it, it):
        check(ctx, chunk)
