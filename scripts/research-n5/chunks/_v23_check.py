import json, re, sys, io, os

BASE = os.path.dirname(os.path.abspath(__file__))

FORBIDDEN = ["the atlas", "history atlas", "the dataset", "the database", "the polygon",
             "the map shows", "recorded slice", "the pipeline", "this narrative",
             "research product", "dataset boundary"]

COORD_PROPS = {"P625", "P1332", "P1333", "P1334", "P5140"}
MEDIA_PROPS = {"P18", "P94", "P242", "P4004", "P1943", "P15", "P121", "P948", "P3896",
               "P989", "P443", "P106", "P1766", "P487"}
CODE_PROPS = {"P395", "P474", "P85", "P2979", "P3238", "P3067", "P6592", "P3529", "P2258",
              "P2852", "P2853", "P78", "P92", "P421", "P898", "P1622", "P5658", "P2884",
              "P2927", "P2046", "P3270", "P3271", "P2997", "P3000", "P3001", "P2855",
              "P1410", "P7422"}
QTY_PROPS = {"P1082", "P2131"}
BIB_PROPS = {"P1343"}
HOL_PROPS = {"P832"}


def extract_years(text):
    return sorted(set(re.findall(r"\b(?:1[5-9]\d{2}|20\d{2})\b", text)))


def interval_years(interval):
    m = re.search(r"(\d{4}) to (\d{4})", interval)
    return int(m.group(1)), int(m.group(2))


def classify_statement(line, lo, hi):
    m = re.match(r"\[S(\d+)\] (P\d+): (.+)", line)
    if not m:
        return None
    sid, prop, rest = m.group(1), m.group(2), m.group(3)
    yrs = [int(y) for y in re.findall(r"P58[0562]?=(\d{4})", rest)]
    yrs += [int(y) for y in re.findall(r"P585=(\d{4})", rest)]
    yrs = sorted(set(yrs))
    if prop in COORD_PROPS:
        return sid, "coordinate value, no narrative content"
    if prop in MEDIA_PROPS:
        return sid, "file/image/map/audio reference, no narrative content"
    if prop == "P373":
        return sid, "category reference"
    if prop in BIB_PROPS:
        return sid, "bibliographic source reference"
    if prop in HOL_PROPS:
        return sid, "public-holiday registry entry"
    if prop == "P530":
        return sid, "diplomatic-relations registry entry without in-interval dating"
    if prop == "P463":
        if yrs:
            inside = [y for y in yrs if lo <= y <= hi]
            if inside:
                return sid, None  # needs manual cite
            return sid, "membership start dated %d, outside the interval" % yrs[0]
        return sid, "present-day membership entry without in-interval date"
    if prop == "P35":
        if yrs and not any(lo <= y <= hi for y in yrs):
            return sid, "officeholder term dated %d-%d, outside the interval" % (yrs[0], yrs[-1])
        return sid, "office registry entry without in-interval dating"
    if prop in QTY_PROPS:
        if yrs:
            inside = [y for y in yrs if lo <= y <= hi]
            if inside:
                return sid, None  # needs manual cite
            return sid, "quantity dated %d, outside the interval" % yrs[0]
        return sid, "raw quantity value without in-interval dating"
    if prop in CODE_PROPS:
        return sid, "registry code/measure value, no narrative content"
    return sid, "raw registry label describing a state attribute, no in-interval narrative content"


def run(ctx, n, interval, manual_cite_s=(), overrides=None, write=True, verbose=True):
    """manual_cite_s: S-ids the draft cites that auto-classification would skip.
       overrides: dict id -> explicit reason (applies to skipped ids)."""
    overrides = overrides or {}
    pdir = os.path.join(BASE, ctx)
    prompt = io.open(os.path.join(pdir, "chunk%d.prompt.txt" % n), encoding="utf-8").read()
    draft_path = os.path.join(pdir, "chunk%d.draft.txt" % n)
    draft = io.open(draft_path, encoding="utf-8").read() if os.path.exists(draft_path) else None
    lo, hi = interval_years(interval)
    problems = []

    # split prompt into statements section and passages section
    s_sec = prompt.split("WIKIDATA STATEMENTS:")[1].split("WIKIPEDIA HISTORY PASSAGES:")[0]
    p_sec = prompt.split("WIKIPEDIA HISTORY PASSAGES:")[1]

    skip = []
    cited_expected = set()
    # statements
    for line in s_sec.splitlines():
        line = line.strip()
        if not re.match(r"\[S\d+\]", line):
            continue
        sid, reason = classify_statement(line, lo, hi)
        if sid in manual_cite_s:
            cited_expected.add("S" + sid)
            continue
        reason = overrides.get("S" + sid, reason)
        if reason is None:
            problems.append("S%s auto-classified as citable but not manually cited" % sid)
            continue
        skip.append({"id": "S" + sid, "reason": reason})
    # passages
    for pm in re.finditer(r"\[(P\d+)\] (section [^\n]*\n?|\n?)([^\[]*)", p_sec):
        pid, body = pm.group(1), pm.group(3)
        if re.search(r"\^ |doi\.org|ISBN|Retrieved \d|Archived from|JSTOR|et al\.|\d+\(\d+\): ?\d+|, pp?\. \d", body[:400]) and not re.search(r"\b(19[2-3]\d)\b", body):
            reason = "bibliographic citation fragment, no narrative content"
        else:
            yrs = extract_years(body)
            yrs_in = [y for y in yrs if lo <= int(y) <= hi]
            if yrs_in:
                reason = None  # in-interval: must be cited
            elif yrs:
                reason = "passage events dated %s, outside the interval" % ", ".join(yrs[:6])
            else:
                reason = "bibliographic citation fragment, no narrative content"
        reason = overrides.get(pid, reason)
        if reason is None:
            cited_expected.add(pid)
            continue
        skip.append({"id": pid, "reason": reason})

    # K2
    if "[K2]" in prompt:
        cited_expected.add("K2")

    if verbose:
        print("prompt ids: statements=%d passages=%d" % (
            len(re.findall(r"\[S\d+\]", s_sec)), len(re.findall(r"\[(P\d+)\]", p_sec))))
        print("expected citations (non-skip):", sorted(cited_expected))
        cats = {}
        for e in skip:
            cats[e["reason"].split(",")[0][:40]] = cats.get(e["reason"].split(",")[0][:40], 0) + 1
        for k, v in sorted(cats.items(), key=lambda kv: -kv[1]):
            print("  %4d  %s" % (v, k))

    if write and draft is not None:
        with io.open(os.path.join(pdir, "chunk%d.skip.json" % n), "w", encoding="utf-8") as f:
            json.dump(skip, f, ensure_ascii=False, indent=0)
        print("wrote skip.json with %d entries" % len(skip))

    if draft is None:
        print("NO DRAFT YET")
        return

    # ---- verify ----
    cited = set(re.findall(r"\[([PKS]\d+)\]", draft))
    missing = sorted(cited_expected - cited)
    extra_skip_cited = sorted(cited & {e["id"] for e in skip})
    unknown = sorted(cited - cited_expected - {e["id"] for e in skip})
    if missing:
        problems.append("NOT CITED: %s" % ", ".join(missing))
    if extra_skip_cited:
        problems.append("SKIPPED IDS CITED: %s" % ", ".join(extra_skip_cited))
    if unknown:
        problems.append("UNKNOWN IDS CITED: %s" % ", ".join(unknown))
    # years
    norm = re.sub(r"(\d),(\d)", r"\1\2", draft)
    prompt_norm = re.sub(r"(\d),(\d)", r"\1\2", prompt)
    pnums = set(re.findall(r"\d{3,4}", prompt_norm))
    for y in re.findall(r"\d{3,4}", norm):
        if y not in pnums:
            problems.append("UNGROUND YEAR/NUMBER: " + y)
    # forbidden phrases
    low = draft.lower()
    for ph in FORBIDDEN:
        if ph in low:
            problems.append("FORBIDDEN PHRASE: " + ph)
    for w in ["dataset", "atlas", "polygon", "pipeline"]:
        if re.search(r"\b" + w, low):
            problems.append("FORBIDDEN WORD: " + w)
    # spatial commas
    for m in re.finditer(r"\d{1,3}(?:,\d{3})+\s*(?:km|square)", norm):
        problems.append("COMMA IN SPATIAL FIGURE: " + m.group(0))
    # percent in words: any digit+%
    for m in re.finditer(r"\d+\s?(?:%|per cent|percent)", norm):
        if not re.match(r"per cent", m.group(0)):
            problems.append("PERCENT NOT IN WORDS: " + m.group(0))
    if re.search(r"(^|\n)\s*#|\n- |\n\* |\n\d+\.\s", draft):
        problems.append("HEADINGS/BULLETS DETECTED")
    if problems:
        print("PROBLEMS:")
        for p in problems:
            print("  -", p)
    else:
        print("VERIFIER CLEAN")


if __name__ == "__main__":
    import importlib.util
    spec = importlib.util.spec_from_file_location("spec", sys.argv[1])
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
