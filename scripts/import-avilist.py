"""Usage: python scripts/import-avilist.py workbook.xlsx pinned-bridge.json"""
import csv
import json
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

catalog = Path(__file__).resolve().parents[1] / "catalog"
with zipfile.ZipFile(sys.argv[1]) as workbook:
    strings = ["".join(n.itertext()) for n in ET.fromstring(workbook.read("xl/sharedStrings.xml"))]
    taxa = []
    for _, row in ET.iterparse(workbook.open("xl/worksheets/sheet1.xml"), events=["end"]):
        if not row.tag.endswith("}row"):
            continue
        fields = {}
        for cell in row:
            value = cell.findtext("{*}v", "")
            fields[cell.get("r", "").rstrip("0123456789")] = strings[int(value)] if value and cell.get("t") == "s" else value
        if fields.get("B") == "species":
            taxa.append([fields[k].strip() for k in ("T", "E", "H", "C", "D")])
        row.clear()
assert len(taxa) == len({t[0] for t in taxa}) == 11172 and all(t[0] for t in taxa)
def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf8")
write(catalog / "avilist-2026.json", taxa)
species = {t[1].casefold(): t[0] for t in taxa}
overlay = {}
unmatched = []
for item in json.loads(Path(sys.argv[2]).read_text("utf-8-sig"))["species"]:
    latin = item["latin"].strip()
    names = item["names"]
    primary = names["zh_CN"]["primary"]
    variants = []
    for lang, record in names.items():
        if lang.startswith("zh"):
            variants.extend([record.get("primary"), *record.get("aliases", [])])
    key = species.get(latin.casefold())
    if key:
        overlay[key] = [primary, *dict.fromkeys(v for v in variants if v and v != primary)]
    else:
        unmatched.append([latin, primary])
assert (len(overlay), len(unmatched)) == (1465, 43)
write(catalog / "competition" / "names.json", overlay)
with (catalog / "competition" / "unmatched.csv").open("w", newline="", encoding="utf8") as f:
    writer = csv.writer(f)
    writer.writerow(["scientificName", "primaryZh"])
    writer.writerows(unmatched)
