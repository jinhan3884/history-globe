import json, re, io, os

D = "D:/Qnap/Project Alexandria/scripts/research-n5/chunks/ctx_armenia_300-700"

def parse_prompt(path):
    ps, ss = {}, {}
    for line in io.open(path, encoding="utf-8"):
        m = re.match(r"^\[P(\d+)\]", line)
        if m:
            ps[int(m.group(1))] = line.strip()
        m = re.match(r"^\[S(\d+)\] (P\d+): (.*) — references", line)
        if m:
            ss[int(m.group(1))] = (m.group(2), m.group(3))
    return ps, ss

MEDIA = (".svg", ".png", ".jpg", ".jpeg", ".ogg", ".wav", ".webm", ".gif", ".map", ".pdf")
MEDIA_PROPS = {"P3896", "P242", "P41", "P18", "P948", "P443", "P989", "P2919", "P68", "P96"}
BIBLIO_PROPS = {"P1343", "P92", "P97"}
NAME_PROPS = {"P1549", "P1448", "P1705", "P1559", "P1093"}

def s_reason(prop, val, i0, i1):
    span = f"outside the {i0}-{i1} interval"
    if val.startswith("{"):
        return f"raw registry value: coordinate or quantity ({span})"
    if prop in BIBLIO_PROPS:
        return f"bibliographic reference ({span})"
    if prop in MEDIA_PROPS or (val.startswith('"') and any(e in val for e in MEDIA)):
        return f"file, image, map, audio or video reference ({span})"
    if prop in NAME_PROPS:
        return f"out-of-interval: modern nomenclature of the 20th-21st century ({span})"
    if val.startswith('"'):
        return f"raw registry value: code or short label ({span})"
    return f"out-of-interval: attribute of the modern state, 20th-21st century ({span})"

# ---- chunk 1 passage skips (cited: P4,P5,P33,P34,P35,P45,P80-P86,P95,P97-P102,P107,P108) ----
PRE300 = "out-of-interval: prehistory and antiquity before 300 (Stone Age finds, Bronze Age, Urartu, Orontid and Artaxiad rule)"
BIB = "bibliographic fragment"
c1 = {}
for n in (1, 2, 3, 28, 29, 30, 31, 32, 61, 62, 63, 64, 65, 66, 67): c1[n] = PRE300
for n in (6, 49, 46): c1[n] = "out-of-interval: medieval and early modern events (13th to 16th centuries)"
for n in (7, 51): c1[n] = "out-of-interval: Armenian genocide era, 1915-1916"
for n in (8, 58, 59, 60): c1[n] = "out-of-interval: Second World War and Soviet Armenia, 1941-1942"
for n in (9, 55): c1[n] = "out-of-interval: post-Soviet events, 1990-1991"
for n in (10, 11): c1[n] = "out-of-interval: events of the 2020s"
for n in (74, 75, 76, 77, 78, 79): c1[n] = PRE300
for n in (96,): c1[n] = "out-of-interval: Sassanid occupation of 252 and Roman return of 287, before the interval"
BIB_IDS = [12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,36,37,38,39,40,41,42,43,44,
           47,48,50,52,53,54,56,57,68,69,70,71,72,73,87,88,89,90,91,92,93,94,103,104,105,106]
for n in BIB_IDS: c1[n] = BIB

# ---- chunk 2 passage skips (cited: P1) ----
c2 = {}
for n in (2, 3, 37): c2[n] = BIB
for n in (4, 5, 6, 7, 8, 9, 10): c2[n] = "out-of-interval: Armenian Kingdom of Cilicia, 11th to 14th centuries (ended 1375)"
for n in range(11, 29): c2[n] = "out-of-interval: early modern and imperial era (Shah Abbas's deportation of 1605, Persian khanates, Ottoman rule, 19th-century Russian rule)"
for n in (29, 30, 31, 32, 33): c2[n] = "out-of-interval: Armenian genocide and First World War, 1915-1921"
for n in (34, 35, 36): c2[n] = "out-of-interval: First Republic of Armenia and Georgian-Armenian War, 1918-1920"
for n in range(38, 45): c2[n] = "out-of-interval: independent Armenia, 1998-2008"

I0, I1 = 300, 700
for cnum, pskips in ((1, c1), (2, c2)):
    ps, ss = parse_prompt(os.path.join(D, f"chunk{cnum}.prompt.txt"))
    rows = [{"id": f"P{n}", "reason": r} for n, r in sorted(pskips.items())]
    for n, (prop, val) in sorted(ss.items()):
        rows.append({"id": f"S{n}", "reason": s_reason(prop, val, I0, I1)})
    with io.open(os.path.join(D, f"chunk{cnum}.skip.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    print(f"chunk{cnum}: {len(pskips)} P skips, {len(ss)} S skips, {len(rows)} total; P count={len(ps)}")
