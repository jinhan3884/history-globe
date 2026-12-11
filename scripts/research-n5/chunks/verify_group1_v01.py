import json, re, sys, io, os

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
BASE = os.path.dirname(os.path.abspath(__file__))

BANNED = ["the atlas", "history atlas", "the dataset", "the database", "the polygon",
          "the map shows", "recorded slice", "the pipeline", "this narrative",
          "research product", "dataset boundary"]

def ids_in_prompt(path):
    txt = open(path, encoding="utf-8").read()
    ps = set(re.findall(r"^\[(P\d+)\]", txt, re.M))
    ss = set(re.findall(r"^\[(S\d+)\]", txt, re.M))
    k2 = "[K2]" in txt
    return ps, ss, k2, txt

def main():
    dirs = sys.argv[1:]
    fail = 0
    for d in dirs:
        cdir = os.path.join(BASE, d)
        prompts = sorted(f for f in os.listdir(cdir) if f.endswith(".prompt.txt"))
        for pf in prompts:
            n = pf.split(".")[0]
            dpath = os.path.join(cdir, n + ".draft.txt")
            spath = os.path.join(cdir, n + ".skip.json")
            if not (os.path.exists(dpath) and os.path.exists(spath)):
                print(f"{d}/{n}: MISSING draft or skip"); fail += 1; continue
            ps, ss, k2, ptxt = ids_in_prompt(os.path.join(cdir, pf))
            draft = open(dpath, encoding="utf-8").read()
            try:
                skip = json.load(open(spath, encoding="utf-8"))
                skipmap = {e["id"]: e.get("reason", "") for e in skip}
            except Exception as e:
                print(f"{d}/{n}: skip.json invalid: {e}"); fail += 1; continue
            errs = []
            cited = set(re.findall(r"\[(P\d+|S\d+)\]", draft))
            allids = ps | ss
            for e in skip:
                if e["id"].startswith("P") and e["id"] not in ps: errs.append(f"skip id {e['id']} not in prompt")
                if e["id"].startswith("S") and e["id"] not in ss: errs.append(f"skip id {e['id']} not in prompt")
            need = allids - set(skipmap)
            for i in sorted(need - cited): errs.append(f"uncited {i}")
            for i in sorted(cited - allids): errs.append(f"cited unknown {i}")
            for i in sorted(cited & set(skipmap)): errs.append(f"skip id cited {i}")
            # years
            pyrs = set(re.findall(r"\b\d{4}\b", ptxt))
            pyrs |= set(re.findall(r"\b\d{3}\b", ptxt))
            for m in re.finditer(r"\b(\d{3,4})\b(?!\s*(?:km|square|%))", draft):
                y = m.group(1)
                if y not in pyrs: errs.append(f"ungrounded year {y}")
            # comma numbers
            pcommas = set(re.findall(r"\b\d{1,3}(?:,\d{3})+\b", ptxt))
            for m in re.finditer(r"\b\d{1,3}(?:,\d{3})+\b", draft):
                if m.group(0) not in pcommas: errs.append(f"ungrounded comma number {m.group(0)}")
            # percent sign
            if re.search(r"\d+\s*%", draft): errs.append("percent with % sign (use words)")
            low = draft.lower()
            for b in BANNED:
                if b in low: errs.append(f"banned phrase: {b}")
            if k2 and "[K2]" not in draft: errs.append("[K2] not cited")
            if re.search(r"^#|\n#|^- |^\* |^\d+\. ", draft): errs.append("heading/bullet detected")
            if errs:
                fail += 1
                print(f"{d}/{n}: FAIL ({len(errs)})")
                for e in errs: print("   ", e)
            else:
                print(f"{d}/{n}: OK  (cited {len(cited)} of {len(allids)}, skipped {len(skipmap)})")
    print("RESULT:", "FAIL" if fail else "ALL CLEAN")
    sys.exit(1 if fail else 0)

main()
