#!/usr/bin/env python3
"""Refreshes the release snapshot buildscope's scenes run on: python3 tutorials/buildscope/sim/make-snapshot.py

Fetches each release's fleet snapshot (fleet-index.json and fleet-reports.tar.gz) through
buildscope's own proxy, as the viewer does, and keeps only CAMERAS: the same ones in every
release, so a comparison across releases finds each of them, and nothing a viewer clicks
leads to a report that is not there. Writes sim/fleet/<tag>/."""
import io, json, os, sys, tarfile, urllib.request

PROXY = "https://buildscope-fleet.thingino.workers.dev/fleet"
TAGS = ["firmware-2026-11-05", "firmware-2026-10-04"]          # newest first
CAMERAS = [
    "wyze_cam3_t31x_gc2053_atbm6031", "wyze_cam3_t31al_gc2053_atbm6031", "wyze_cam2_t20x_jxf23_rtl8189ftv",
    "atom_cam2_t31x_gc2053_atbm6031", "eufy_t8400x_t31x_sc3235_syn4343", "360_ap1pa3_t31x_gc4653_atbm6031",
    "cinnado_d1_t31l_sc2336_atbm6031", "ajcloud_cp2011_t23n_sc2336_atbm6132bu", "aoqee_c1_t23n_sc2331_atbm6062cu",
    "ec76_u15_t21n_jxf23_rtl8188ftv", "edison_wk1mpx_t20n_jxh62_rtl8188ftv",
]
here = os.path.dirname(os.path.abspath(__file__))


def get(tag, name):
    url = f"{PROXY}?repo=thingino&tag={tag}&name={name}"
    req = urllib.request.Request(url, headers={"User-Agent": "thingino-tutorials", "Origin": "https://buildscope.thingino.com"})
    return urllib.request.urlopen(req, timeout=120).read()


index = {t: json.loads(get(t, "fleet-index.json")) for t in TAGS}
# The one 32 MB build, whatever it is called, for a flash size the others do not have.
big = [r["name"] for r in index[TAGS[0]]["reports"] if r["flash_bytes"] > 16 << 20]
wanted = lambda name: name.rsplit("-", 2)[0] in CAMERAS or name in big[:1]
for tag in TAGS:
    keep = [r for r in index[tag]["reports"] if wanted(r["name"])]
    names = {r["file"] for r in keep}
    src = tarfile.open(fileobj=io.BytesIO(get(tag, "fleet-reports.tar.gz")), mode="r:gz")
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:gz", format=tarfile.USTAR_FORMAT) as dst:
        for m in src.getmembers():
            if m.name in names:
                data = src.extractfile(m).read()
                m.mtime, m.uid, m.gid, m.uname, m.gname = 0, 0, 0, "", ""
                dst.addfile(m, io.BytesIO(data))
    d = os.path.join(here, "fleet", tag)
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, "fleet-index.json"), "w").write(json.dumps({**index[tag], "reports": keep}, separators=(",", ":")) + "\n")
    open(os.path.join(d, "fleet-reports.tar.gz"), "wb").write(out.getvalue())
    missing = [c for c in CAMERAS if not any(r["name"].startswith(c + "-") for r in keep)]
    print(f"{tag}: {len(keep)} builds, {len(out.getvalue()) // 1024} KB" + (f", MISSING {missing}" if missing else ""))
    if missing:
        sys.exit(1)
