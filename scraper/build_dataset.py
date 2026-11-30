import os, json, shutil, re

SRC_DIR = r'C:\Users\Argou\.gemini\antigravity\scratch\cpns-scraper'
DST_DIR = r'D:\FormasiCPNS2026'
os.makedirs(os.path.join(DST_DIR, 'data'), exist_ok=True)
os.makedirs(os.path.join(DST_DIR, 'exports'), exist_ok=True)

# Copy raw exports & report for convenience
for fname in ['formasi_toefl.csv', 'formasi_toefl.json', 'all_formasi.csv', 'laporan_formasi_toefl.md']:
    src = os.path.join(SRC_DIR, fname)
    if os.path.exists(src):
        shutil.copy2(src, os.path.join(DST_DIR, 'exports', fname))

# Build compact deduplicated dataset for instant client-side search & filtering across all 6,383 formasi
recs = []
with open(os.path.join(SRC_DIR, 'all_formasi.jsonl'), encoding='utf-8') as f:
    for line in f:
        recs.append(json.loads(line))

instansi_list = []
instansi_map = {}
jabatan_list = []
jabatan_map = {}
jenis_list = []
jenis_map = {}
jenjang_list = []
jenjang_map = {}
jurusan_list = []
jurusan_map = {}
deskripsi_list = []
deskripsi_map = {}
syarat_list = []
syarat_map = {}

def intern(val, lst, mp):
    if val not in mp:
        mp[val] = len(lst)
        lst.append(val)
    return mp[val]

def parse_gaji(g):
    nums = [int(x.replace('.', '')) for x in re.findall(r'[\d.]+', g or '') if len(x.replace('.', '')) >= 5]
    if len(nums) >= 2:
        return nums[0], nums[1]
    if len(nums) == 1:
        return nums[0], nums[0]
    return 0, 0

def extract_toefl_min(items):
    txt = ' '.join(items or [])
    m = re.search(r'(?:minimal|paling rendah)\s+(\d{3})', txt, re.I)
    return int(m.group(1)) if m else 0

items = []
for r in recs:
    ins_id = intern(r.get('instansi', ''), instansi_list, instansi_map)
    jab_id = intern(r.get('jabatan', ''), jabatan_list, jabatan_map)
    jen_id = intern(r.get('jenis_formasi', ''), jenis_list, jenis_map)
    jj_ids = [intern(j, jenjang_list, jenjang_map) for j in r.get('jenjang', [])]
    jur_ids = [intern(j, jurusan_list, jurusan_map) for j in r.get('jurusan', [])]
    des_id = intern(r.get('deskripsi', ''), deskripsi_list, deskripsi_map)
    syr_ids = []
    for p in r.get('persyaratan', []):
        key = (p.get('status', ''), p.get('teks', ''))
        syr_ids.append(intern(key, syarat_list, syarat_map))

    g_min, g_max = parse_gaji(r.get('gaji', ''))
    t_min = extract_toefl_min(r.get('toefl_items', [])) if r.get('has_toefl') else 0

    # Compact array per record:
    # [ins_id, jab_id, kode, jen_id, kebutuhan, usia, g_min, g_max, lokasi, jj_ids, jur_ids, des_id, syr_ids, has_toefl(0/1), toefl_min, slug]
    slug = r.get('url', '').replace('https://rekrutmencpns.id/formasi/', '')
    items.append([
        ins_id, jab_id, r.get('kode', ''), jen_id, r.get('kebutuhan', 0),
        r.get('usia', ''), g_min, g_max, r.get('lokasi', ''),
        jj_ids, jur_ids, des_id, syr_ids,
        1 if r.get('has_toefl') else 0, t_min, slug
    ])

payload = {
    'meta': {
        'updated': '30/11/2026 08:29 WIB',
        'source': 'https://rekrutmencpns.id/formasi',
        'totalFormasi': len(items),
        'totalKebutuhan': sum(x[4] for x in items),
        'totalInstansi': len(instansi_list),
        'totalToefl': sum(1 for x in items if x[13] == 1),
        'totalKebutuhanToefl': sum(x[4] for x in items if x[13] == 1)
    },
    'instansi': instansi_list,
    'jabatan': jabatan_list,
    'jenis': jenis_list,
    'jenjang': jenjang_list,
    'jurusan': jurusan_list,
    'deskripsi': deskripsi_list,
    'syarat': [[k[0], k[1]] for k in syarat_list],
    'items': items
}

js_path = os.path.join(DST_DIR, 'data', 'formasi.js')
with open(js_path, 'w', encoding='utf-8') as f:
    f.write('window.FORMASI_DATA = ')
    json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))
    f.write(';\n')

print(f'Wrote {js_path} ({os.path.getsize(js_path)/1024:.1f} KB)')
print('Stats:', payload['meta'])
print('Instansi:', len(instansi_list), 'Jabatan:', len(jabatan_list), 'Jurusan:', len(jurusan_list), 'Syarat:', len(syarat_list))
