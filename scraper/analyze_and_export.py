import json, csv, re
from collections import defaultdict, Counter

BASE_DIR = r'C:\Users\Argou\.gemini\antigravity\scratch\cpns-scraper'
IN_JSONL = f'{BASE_DIR}\\all_formasi.jsonl'

recs = []
with open(IN_JSONL, encoding='utf-8') as f:
    for line in f:
        recs.append(json.loads(line))

print(f'Total records loaded: {len(recs)}')

# Check both TOEFL and broader English requirements
toefl_recs = [r for r in recs if r.get('has_toefl')]
eng_only_recs = [r for r in recs if r.get('has_english_cert') and not r.get('has_toefl')]

print(f'Formasi with TOEFL: {len(toefl_recs)} (total kebutuhan: {sum(r.get("kebutuhan", 0) for r in toefl_recs)})')
print(f'Formasi with English/IELTS/TOEIC but NOT TOEFL: {len(eng_only_recs)}')

# Breakdown by Instansi across ALL 6383
print('\n=== ALL INSTANSI SUMMARY ===')
by_inst = defaultdict(lambda: {'total': 0, 'kuota_total': 0, 'toefl': 0, 'kuota_toefl': 0, 'eng_only': 0})
for r in recs:
    ins = r.get('instansi') or 'UNKNOWN'
    k = r.get('kebutuhan', 0)
    by_inst[ins]['total'] += 1
    by_inst[ins]['kuota_total'] += k
    if r.get('has_toefl'):
        by_inst[ins]['toefl'] += 1
        by_inst[ins]['kuota_toefl'] += k
    elif r.get('has_english_cert'):
        by_inst[ins]['eng_only'] += 1

for ins, d in sorted(by_inst.items(), key=lambda x: (-x[1]['toefl'], -x[1]['total'])):
    print(f"  {ins}: {d['toefl']}/{d['total']} formasi TOEFL (kuota TOEFL: {d['kuota_toefl']}/{d['kuota_total']}), eng_only={d['eng_only']}")

if eng_only_recs:
    print('\n=== ENGLISH-ONLY (NON-TOEFL) SAMPLES ===')
    for r in eng_only_recs[:10]:
        print(f"  [{r['instansi']}] {r['jabatan']} | items={r.get('toefl_items')}")

# Breakdown of TOEFL formasi by Instansi -> Jabatan
print('\n=== TOEFL FORMASI BY INSTANSI & JABATAN ===')
by_ins_jab = defaultdict(lambda: {'count': 0, 'kuota': 0, 'jenis': Counter(), 'jenjang': set(), 'syarat': set()})
for r in toefl_recs:
    key = (r['instansi'], r['jabatan'])
    d = by_ins_jab[key]
    d['count'] += 1
    d['kuota'] += r.get('kebutuhan', 0)
    d['jenis'][r.get('jenis_formasi', '')] += 1
    for j in r.get('jenjang', []):
        d['jenjang'].add(j)
    for item in r.get('toefl_items', []):
        d['syarat'].add(item)

cur_ins = None
for (ins, jab), d in sorted(by_ins_jab.items(), key=lambda x: (x[0][0], -x[1]['kuota'], x[0][1])):
    if ins != cur_ins:
        cur_ins = ins
        print(f'\n--- {ins} ---')
    jenis_str = ', '.join(f'{k}:{v}' for k, v in d['jenis'].most_common())
    jj_str = ', '.join(sorted(d['jenjang']))
    print(f"  * {jab} | {d['count']} formasi | {d['kuota']} kuota | Jenjang: {jj_str} | Jenis: {jenis_str}")

# Unique TOEFL syarat text per Instansi
print('\n=== UNIQUE TOEFL REQUIREMENT TEXTS PER INSTANSI ===')
syarat_by_ins = defaultdict(Counter)
for r in toefl_recs:
    for item in r.get('toefl_items', []):
        syarat_by_ins[r['instansi']][item] += 1
    if not r.get('toefl_items'):
        # matched in deskripsi?
        syarat_by_ins[r['instansi']]['(disebut di deskripsi pekerjaan)'] += 1

for ins, c in sorted(syarat_by_ins.items()):
    print(f'\n[{ins}]')
    for txt, cnt in c.most_common():
        print(f'  ({cnt}x) {txt}')

# Export formasi_toefl.json
with open(f'{BASE_DIR}\\formasi_toefl.json', 'w', encoding='utf-8') as f:
    json.dump(toefl_recs, f, ensure_ascii=False, indent=2)

# Export formasi_toefl.csv (UTF-8 with BOM for Excel)
cols = ['instansi', 'jabatan', 'kode', 'jenis_formasi', 'kebutuhan', 'jenjang', 'jurusan', 'lokasi', 'gaji', 'usia', 'syarat_toefl', 'url']
def write_csv(path, rows):
    with open(path, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for r in rows:
            w.writerow({
                'instansi': r.get('instansi', ''),
                'jabatan': r.get('jabatan', ''),
                'kode': r.get('kode', ''),
                'jenis_formasi': r.get('jenis_formasi', ''),
                'kebutuhan': r.get('kebutuhan', 0),
                'jenjang': ' | '.join(r.get('jenjang', [])),
                'jurusan': ' | '.join(r.get('jurusan', [])),
                'lokasi': r.get('lokasi', ''),
                'gaji': r.get('gaji', ''),
                'usia': r.get('usia', ''),
                'syarat_toefl': ' || '.join(r.get('toefl_items', [])),
                'url': r.get('url', '')
            })

write_csv(f'{BASE_DIR}\\formasi_toefl.csv', toefl_recs)
write_csv(f'{BASE_DIR}\\all_formasi.csv', recs)
print('\nExported formasi_toefl.json, formasi_toefl.csv, all_formasi.csv successfully!')
