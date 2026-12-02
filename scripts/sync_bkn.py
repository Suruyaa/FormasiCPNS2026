import urllib.request
import urllib.parse
import gzip
import hashlib
import json
import csv
import os
import re
from datetime import datetime, timezone, timedelta
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BKN_DIR = os.path.join(ROOT, 'sscasn_bkn')
DATA_DIR = os.path.join(ROOT, 'data')
os.makedirs(BKN_DIR, exist_ok=True)
os.makedirs(DATA_DIR, exist_ok=True)

EVENT_API_URL = 'https://api-rekrutmen.bkn.go.id/portal/api/event'
SPF_API_BASE = 'https://api-rekrutmen.bkn.go.id/portal/api/spf'
WIB = timezone(timedelta(hours=7))


def _fetch_json(url):
    req = urllib.request.Request(url, headers={
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Origin': 'https://sscasn.bkn.go.id',
        'Referer': 'https://sscasn.bkn.go.id/daftar-formasi/',
        'Accept-Encoding': 'gzip'
    })
    with urllib.request.urlopen(req, timeout=60) as resp:
        raw = resp.read()
        if resp.getheader('Content-Encoding') == 'gzip':
            raw = gzip.decompress(raw)
    obj = json.loads(raw.decode('utf-8'))
    if obj.get('error') or not isinstance(obj.get('data'), list):
        raise RuntimeError(f'Unexpected API response from BKN: {url}')
    return obj['data']


def fetch_bkn():
    events = _fetch_json(EVENT_API_URL)
    combined = []
    seen_ids = set()
    for ev in events:
        eid = (ev or {}).get('event_id')
        if not eid:
            continue
        rows = _fetch_json(f'{SPF_API_BASE}/{urllib.parse.quote(str(eid), safe="")}')
        for r in rows:
            rid = r.get('id')
            if rid and rid in seen_ids:
                continue
            if rid:
                seen_ids.add(rid)
            combined.append(r)
    if not combined:
        raise RuntimeError('No formasi returned from BKN event endpoints')
    return combined


def make_rekrutmencpns_slug(jabatan, instansi, bkn_id):
    if not bkn_id:
        return ''
    def slugify(v):
        return re.sub(r'[^a-z0-9]+', '-', (v or '').lower()).strip('-')
    id12 = bkn_id.replace('-', '')[:12].lower()
    parts = [p for p in (slugify(jabatan), slugify(instansi), id12) if p]
    return '-'.join(parts)


def extract_toefl_min(r, syr_texts):
    txt = ' '.join(syr_texts)
    m = re.search(r'(?:minimal|paling rendah)\s+(\d{3})', txt, re.I)
    if m:
        return int(m.group(1))
    m_itp = re.search(r'toefl\s*(?:itp|pbt|prediction)?\s*(?:minimal|min\.?|paling rendah)?\s*(\d{3})', txt, re.I)
    if m_itp:
        return int(m_itp.group(1))

    ins = r.get('instansi') or ''
    jab = (r.get('nama_jabatan') or '').lower()
    jenis = (r.get('jenis_formasi') or '').lower()
    gp = (r.get('group_pendidikan') or '').lower()
    np = (r.get('nama_pendidikan') or '').lower()

    if ins == 'Kejaksaan Republik Indonesia':
        if 'diploma iii' in gp or 'd-iii' in np:
            return 400
        return 450

    if ins == 'Kementerian Luar Negeri':
        if 'diplomat ahli pertama' in jab:
            if 'papua' in jenis:
                return 500
            if any(lang in np for lang in ['mandarin', 'rusia', 'arab', 'prancis', 'perancis']):
                return 525
            return 550
        return 475

    return 0


def to_csv_row(r):
    syr_texts = [p.get('nama', '') for p in (r.get('persyaratan') or []) if p and p.get('nama')]
    toefl_items = [t for t in syr_texts if re.search(r'\btoefl\b', t, re.I)]
    return {
        'id': r.get('id', ''),
        'nama_event': r.get('nama_event', ''),
        'jenis_pengadaan': r.get('jenis_pengadaan', ''),
        'instansi': r.get('instansi', ''),
        'nama_jabatan': r.get('nama_jabatan', ''),
        'jabatan_kode': r.get('jabatan_kode', ''),
        'jenis_formasi': r.get('jenis_formasi', ''),
        'jumlah': r.get('jumlah', 0),
        'group_pendidikan': r.get('group_pendidikan') or '',
        'nama_pendidikan': r.get('nama_pendidikan') or '',
        'lokasi_formasi': r.get('lokasi_formasi') or '',
        'usia_min': r.get('usia_min') or '',
        'usia_max': r.get('usia_max') or '',
        'penghasilan_min': r.get('penghasilan_min') or '',
        'penghasilan_max': r.get('penghasilan_max') or '',
        'is_disabilitas': r.get('is_disabilitas') if r.get('is_disabilitas') is not None else '',
        'is_butuh_str': r.get('is_butuh_str') if r.get('is_butuh_str') is not None else '',
        'has_toefl': 'Ya' if toefl_items else 'Tidak',
        'syarat_toefl': ' || '.join(toefl_items),
        'jumlah_persyaratan': len(syr_texts)
    }


def write_csv(path, rows):
    cols = [
        'id', 'nama_event', 'jenis_pengadaan', 'instansi', 'nama_jabatan', 'jabatan_kode',
        'jenis_formasi', 'jumlah', 'group_pendidikan', 'nama_pendidikan', 'lokasi_formasi',
        'usia_min', 'usia_max', 'penghasilan_min', 'penghasilan_max', 'is_disabilitas',
        'is_butuh_str', 'has_toefl', 'syarat_toefl', 'jumlah_persyaratan'
    ]
    with open(path, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for r in rows:
            w.writerow(to_csv_row(r))


def build_js_payload(data, updated_str):
    instansi_list, instansi_map = [], {}
    jabatan_list, jabatan_map = [], {}
    pengadaan_list, pengadaan_map = [], {}
    jenis_list, jenis_map = [], {}
    jenjang_list, jenjang_map = [], {}
    jurusan_list, jurusan_map = [], {}
    deskripsi_list, deskripsi_map = [], {}
    syarat_list, syarat_map = [], {}

    def intern(val, lst, mp):
        if val not in mp:
            mp[val] = len(lst)
            lst.append(val)
        return mp[val]

    # Preserve existing direct slugs from previous formasi.js if available
    old_slugs = {}
    js_path = os.path.join(DATA_DIR, 'formasi.js')
    if os.path.exists(js_path):
        try:
            txt = open(js_path, encoding='utf-8').read()
            prefix = 'window.FORMASI_DATA = '
            if txt.startswith(prefix):
                old_obj = json.loads(txt[len(prefix):].rstrip(';\n\r '))
                for row in old_obj.get('items', []):
                    if len(row) >= 19 and row[17] and row[18]:
                        old_slugs[row[17]] = row[18]
        except Exception:
            pass

    items = []
    for r in data:
        ins_id = intern(r.get('instansi') or '', instansi_list, instansi_map)
        jab_id = intern(r.get('nama_jabatan') or '', jabatan_list, jabatan_map)
        jp_id = intern(r.get('jenis_pengadaan') or '', pengadaan_list, pengadaan_map)
        jen_id = intern(r.get('jenis_formasi') or '', jenis_list, jenis_map)

        gp = r.get('group_pendidikan') or ''
        jj_parts = [p.strip() for p in re.split(r'\s*\|\s*', gp) if p.strip()] if gp else []
        jj_ids = [intern(j, jenjang_list, jenjang_map) for j in jj_parts]

        np = r.get('nama_pendidikan') or ''
        jur_parts = [p.strip() for p in re.split(r'\s*\|\s*', np) if p.strip()] if np else []
        jur_ids = [intern(j, jurusan_list, jurusan_map) for j in list(dict.fromkeys(jur_parts))]

        des_id = intern((r.get('jobdesc') or '').strip(), deskripsi_list, deskripsi_map)

        syr_ids = []
        syr_texts = []
        for p in (r.get('persyaratan') or []):
            if not p or not p.get('nama'):
                continue
            status = 'WAJIB' if str(p.get('mandatory')) == '1' else 'OPSIONAL'
            teks = p['nama'].strip()
            syr_texts.append(teks)
            syr_ids.append(intern((status, teks), syarat_list, syarat_map))

        is_str = 1 if str(r.get('is_butuh_str') or '') == '1' else 0
        if is_str:
            str_txt = 'Surat Tanda Register (STR) Tenaga Kesehatan sesuai SE Dirjen SDM Kesehatan.'
            syr_ids.append(intern(('WAJIB STR', str_txt), syarat_list, syarat_map))

        full_txt = ' '.join(syr_texts) + ' ' + (r.get('jobdesc') or '')
        has_toefl = 1 if re.search(r'\btoefl\b', full_txt, re.I) else 0
        toefl_min = extract_toefl_min(r, syr_texts) if has_toefl else 0

        u_min, u_max = r.get('usia_min'), r.get('usia_max')
        usia = f'{u_min} - {u_max} tahun' if (u_min and u_max) else ''
        g_min = int(r.get('penghasilan_min') or 0)
        g_max = int(r.get('penghasilan_max') or 0)
        bkn_id = r.get('id') or ''
        rek_slug = make_rekrutmencpns_slug(r.get('nama_jabatan') or '', r.get('instansi') or '', bkn_id) or old_slugs.get(bkn_id, '')

        items.append([
            ins_id, jab_id, r.get('jabatan_kode') or '', jen_id, int(r.get('jumlah') or 0),
            usia, g_min, g_max, r.get('lokasi_formasi') or '',
            jj_ids, jur_ids, des_id, syr_ids,
            has_toefl, toefl_min, jp_id, is_str, bkn_id, rek_slug
        ])

    return {
        'meta': {
            'updated': updated_str,
            'source': 'https://sscasn.bkn.go.id/daftar-formasi/',
            'totalFormasi': len(items),
            'totalKebutuhan': sum(x[4] for x in items),
            'totalInstansi': len(instansi_list),
            'totalToefl': sum(1 for x in items if x[13] == 1),
            'totalKebutuhanToefl': sum(x[4] for x in items if x[13] == 1),
            'totalStr': sum(1 for x in items if x[16] == 1)
        },
        'instansi': instansi_list,
        'jabatan': jabatan_list,
        'pengadaan': pengadaan_list,
        'jenis': jenis_list,
        'jenjang': jenjang_list,
        'jurusan': jurusan_list,
        'deskripsi': deskripsi_list,
        'syarat': [[k[0], k[1]] for k in syarat_list],
        'items': items
    }


def main():
    data = fetch_bkn()
    now_wib = datetime.now(WIB).strftime('%d/%m/%Y %H:%M WIB (API Resmi SSCASN BKN)')

    toefl_rows = [
        r for r in data
        if re.search(r'\btoefl\b', ' '.join(p.get('nama', '') for p in (r.get('persyaratan') or []) if p and p.get('nama')) + ' ' + (r.get('jobdesc') or ''), re.I)
    ]
    str_rows = [r for r in data if str(r.get('is_butuh_str') or '') == '1']

    # Check if actual data fingerprint changed before rewriting timestamped files
    sorted_ids = '\n'.join(sorted(r.get('id') or '' for r in data)).encode('utf-8')
    fingerprint = {
        'total': len(data),
        'kuota': sum(int(r.get('jumlah') or 0) for r in data),
        'toefl': len(toefl_rows),
        'str': len(str_rows),
        'ids_sha256': hashlib.sha256(sorted_ids).hexdigest()[:16]
    }
    fp_path = os.path.join(DATA_DIR, 'last_sync.json')
    if os.path.exists(fp_path):
        try:
            old_fp = json.load(open(fp_path, encoding='utf-8'))
            if old_fp == fingerprint:
                print('NO_CHANGES: Data SSCASN BKN belum berubah.')
                return
        except Exception:
            pass

    payload = build_js_payload(data, now_wib)
    with open(os.path.join(DATA_DIR, 'formasi.js'), 'w', encoding='utf-8') as f:
        f.write('window.FORMASI_DATA = ')
        json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))
        f.write(';\n')

    write_csv(os.path.join(BKN_DIR, 'sscasn_bkn_all.csv'), data)
    write_csv(os.path.join(BKN_DIR, 'sscasn_bkn_toefl.csv'), toefl_rows)
    write_csv(os.path.join(BKN_DIR, 'sscasn_bkn_kesehatan_str.csv'), str_rows)

    with open(fp_path, 'w', encoding='utf-8') as f:
        json.dump(fingerprint, f, indent=2)

    m = payload['meta']
    print(f"UPDATED: {m['totalFormasi']} formasi, {m['totalKebutuhan']} kuota, {m['totalInstansi']} instansi, {m['totalToefl']} TOEFL, {m['totalStr']} STR")


if __name__ == '__main__':
    main()
