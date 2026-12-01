"""Download official instansi logos into assets/logos/ and generate assets/logos/manifest.json."""

import json
import os
import re
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGO_DIR = os.path.join(ROOT, "assets", "logos")
os.makedirs(LOGO_DIR, exist_ok=True)

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
}

WIKI_ALIASES = {
    "Kementerian Kependudukan Dan Pembangunan Keluarga/Badan Kependudukan Dan Keluarga Berencana Nasional": "Kementerian Kependudukan dan Pembangunan Keluarga Republik Indonesia",
    "Kepolisian Negara": "Kepolisian Negara Republik Indonesia",
    "Mahkamah Agung RI": "Mahkamah Agung Republik Indonesia",
    "Kementerian Kehutanan": "Kementerian Kehutanan Republik Indonesia",
    "Kementerian Kesehatan": "Kementerian Kesehatan Republik Indonesia",
    "Kementerian Imigrasi dan Pemasyarakatan": "Kementerian Imigrasi dan Pemasyarakatan Republik Indonesia",
    "Kementerian Sosial": "Kementerian Sosial Republik Indonesia",
    "Kementerian Agama": "Kementerian Agama Republik Indonesia",
    "Kementerian Pertanian": "Kementerian Pertanian Republik Indonesia",
    "Kementerian Kelautan dan Perikanan": "Kementerian Kelautan dan Perikanan Republik Indonesia",
    "Kementerian Keuangan": "Kementerian Keuangan Republik Indonesia",
    "Kementerian Hukum": "Kementerian Hukum Republik Indonesia",
    "Kementerian Hak Asasi Manusia": "Kementerian Hak Asasi Manusia Republik Indonesia",
    "Kementerian Koperasi": "Kementerian Koperasi Republik Indonesia",
    "Kementerian Luar Negeri": "Kementerian Luar Negeri Republik Indonesia",
}


def slugify(val):
    return re.sub(r"[^a-z0-9]+", "-", (val or "").lower()).strip("-")


def download(url, dest):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = resp.read()
        if len(data) < 200:
            raise RuntimeError("Too small")
        with open(dest, "wb") as f:
            f.write(data)
        return len(data)


def wiki_thumb(title):
    q = urllib.parse.urlencode({
        "action": "query",
        "format": "json",
        "prop": "pageimages",
        "piprop": "thumbnail",
        "pithumbsize": 256,
        "titles": title,
        "redirects": 1,
    })
    req = urllib.request.Request(
        f"https://id.wikipedia.org/w/api.php?{q}",
        headers={"User-Agent": "FormasiCPNS2026Bot/1.0 (https://github.com/Suruyaa/FormasiCPNS2026)"},
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        data = json.loads(r.read().decode("utf-8"))
    for p in data.get("query", {}).get("pages", {}).values():
        th = p.get("thumbnail", {}).get("source")
        if th:
            return th
    return None


def main():
    js_path = os.path.join(ROOT, "data", "formasi.js")
    txt = open(js_path, encoding="utf-8").read()
    d = json.loads(txt[len("window.FORMASI_DATA = "):].rstrip(";\n\r "))
    insts = sorted(d["instansi"])

    manifest = {}
    for ins in insts:
        sl = slugify(ins)
        # 1. Try rekrutmencpns.id/assets/instansi/<slug>.webp
        candidates = [sl]
        if "bkkbn" in sl or "kependudukan" in sl:
            candidates.extend(["bkkbn", "kementerian-kependudukan-dan-pembangunan-keluarga", "kemendukbangga"])
        if sl == "mahkamah-agung-ri":
            candidates.append("mahkamah-agung")
        if sl == "kepolisian-negara":
            candidates.extend(["kepolisian-negara-republik-indonesia", "polri"])

        saved = None
        for cand in candidates:
            url = f"https://rekrutmencpns.id/assets/instansi/{cand}.webp"
            dest = os.path.join(LOGO_DIR, f"{sl}.webp")
            try:
                sz = download(url, dest)
                saved = f"assets/logos/{sl}.webp"
                print(f"[REK]  {ins[:46]:46s} -> {saved} ({sz:,} B)")
                break
            except Exception:
                pass

        # 2. Fallback to Indonesian Wikipedia official emblem thumbnail
        if not saved:
            title = WIKI_ALIASES.get(ins, ins)
            try:
                time.sleep(0.3)
                th = wiki_thumb(title)
                if th:
                    dest = os.path.join(LOGO_DIR, f"{sl}.png")
                    sz = download(th, dest)
                    saved = f"assets/logos/{sl}.png"
                    print(f"[WIKI] {ins[:46]:46s} -> {saved} ({sz:,} B)")
            except Exception as e:
                print(f"[MISS] {ins[:46]:46s} -> {e}")

        if saved:
            manifest[ins] = saved
        else:
            print(f"[NONE] {ins}")

    man_path = os.path.join(LOGO_DIR, "manifest.json")
    with open(man_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"\nDONE! Saved {len(manifest)}/{len(insts)} logos -> {man_path}")


if __name__ == "__main__":
    main()
