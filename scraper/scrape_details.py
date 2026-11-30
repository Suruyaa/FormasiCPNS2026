import http.client, ssl, gzip, json, re, time, threading, html as html_lib, os
from urllib.parse import urlparse
from concurrent.futures import ThreadPoolExecutor, as_completed

URLS_FILE = r'C:\Users\Argou\.gemini\antigravity\scratch\cpns-scraper\urls.json'
OUT_JSONL = r'C:\Users\Argou\.gemini\antigravity\scratch\cpns-scraper\all_formasi.jsonl'

tls = threading.local()
ctx = ssl.create_default_context()
write_lock = threading.Lock()

def clean(s):
    if not s:
        return ''
    s = re.sub(r'<[^>]+>', ' ', s)
    s = html_lib.unescape(s)
    return re.sub(r'\s+', ' ', s).strip()

def parse_detail(url, h):
    # Cut before "Formasi Lainnya" to avoid matching cards below
    cut = h.find('<!-- ===== FORMASI LAIN')
    if cut != -1:
        h = h[:cut]

    rec = {'url': url}

    # Kode
    m = re.search(r'<span class="tag kode">Kode:\s*([^<]+)</span>', h)
    rec['kode'] = clean(m.group(1)) if m else ''

    # Jabatan
    m = re.search(r'<h1>(.*?)</h1>', h, re.S)
    rec['jabatan'] = clean(m.group(1)) if m else ''

    # Instansi
    m = re.search(r'<div class="d-inst">.*?<span>([^<]+)</span>', h, re.S)
    rec['instansi'] = clean(m.group(1)) if m else ''

    # Stats: Kebutuhan, Jenis, Usia, Gaji
    m = re.search(r'<small>KEBUTUHAN FORMASI</small><b>([^<]+)</b><span>Jenis:\s*([^<]+)</span>', h, re.S)
    if m:
        num_m = re.search(r'[\d.]+', m.group(1))
        rec['kebutuhan'] = int(num_m.group(0).replace('.', '')) if num_m else 0
        rec['jenis_formasi'] = clean(m.group(2))
    else:
        rec['kebutuhan'] = 0
        rec['jenis_formasi'] = ''

    m = re.search(r'<small>RENTANG USIA</small><b>([^<]+)</b>', h)
    rec['usia'] = clean(m.group(1)) if m else ''

    m = re.search(r'<small>ESTIMASI PENGHASILAN</small><b>([^<]+)</b>', h)
    rec['gaji'] = clean(m.group(1)) if m else ''

    # Lokasi
    m = re.search(r'<p class="d-loc">(.*?)</p>', h, re.S)
    rec['lokasi'] = clean(m.group(1)) if m else ''

    # Jenjang
    m = re.search(r'<div class="d-jj">(.*?)</div>', h, re.S)
    if m:
        rec['jenjang'] = [clean(t) for t in re.findall(r'<span class="tag">(.*?)</span>', m.group(1), re.S)]
    else:
        rec['jenjang'] = []

    # Jurusan
    m = re.search(r'<ul class="d-pd">(.*?)</ul>', h, re.S)
    if m:
        rec['jurusan'] = [clean(li) for li in re.findall(r'<li[^>]*>(.*?)</li>', m.group(1), re.S)]
    else:
        rec['jurusan'] = []

    # Deskripsi
    m = re.search(r'<p class="d-text">(.*?)</p>', h, re.S)
    rec['deskripsi'] = clean(m.group(1)) if m else ''

    # Persyaratan Administrasi
    persyaratan = []
    m = re.search(r'<ol class="d-syr">(.*?)</ol>', h, re.S)
    if m:
        for li in re.findall(r'<li[^>]*>(.*?)</li>', m.group(1), re.S):
            st_m = re.search(r'<span class="(?:wj|op|opt|tag)[^"]*">([^<]+)</span>', li)
            p_m = re.search(r'<p[^>]*>(.*?)</p>', li, re.S)
            persyaratan.append({
                'status': clean(st_m.group(1)) if st_m else '',
                'teks': clean(p_m.group(1)) if p_m else clean(li)
            })
    rec['persyaratan'] = persyaratan

    # Quick flags
    syr_all = ' '.join(p['teks'] for p in persyaratan)
    full_text = syr_all + ' ' + rec['deskripsi']
    rec['has_toefl'] = bool(re.search(r'\btoefl\b', full_text, re.I))
    rec['has_english_cert'] = bool(re.search(r'\b(toefl|ielts|toeic|ept|bahasa inggris|english proficiency)\b', full_text, re.I))
    rec['toefl_items'] = [p['teks'] for p in persyaratan if re.search(r'\b(toefl|ielts|toeic|ept|bahasa inggris|english)\b', p['teks'], re.I)]
    return rec

def fetch_one(url):
    path = urlparse(url).path
    for attempt in range(5):
        try:
            conn = getattr(tls, 'conn', None)
            if conn is None:
                conn = http.client.HTTPSConnection('rekrutmencpns.id', 443, timeout=20, context=ctx)
                tls.conn = conn
            conn.request('GET', path, headers={
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Connection': 'keep-alive',
                'Accept-Encoding': 'gzip'
            })
            resp = conn.getresponse()
            raw = resp.read()
            if resp.status == 200:
                if resp.getheader('Content-Encoding') == 'gzip':
                    raw = gzip.decompress(raw)
                h = raw.decode('utf-8', errors='replace')
                return parse_detail(url, h), None
            elif resp.status in (429, 500, 502, 503, 504):
                tls.conn = None
                time.sleep(1.0 * (attempt + 1))
            else:
                return None, f'HTTP {resp.status}'
        except Exception as e:
            tls.conn = None
            time.sleep(0.5 * (attempt + 1))
    return None, 'Failed after 5 attempts'

def main():
    with open(URLS_FILE, encoding='utf-8') as f:
        urls = json.load(f)

    # Resume support
    done_urls = set()
    if os.path.exists(OUT_JSONL):
        with open(OUT_JSONL, encoding='utf-8') as f:
            for line in f:
                try:
                    done_urls.add(json.loads(line)['url'])
                except Exception:
                    pass

    todo = [u for u in urls if u not in done_urls]
    print(f'Total URLs: {len(urls)}, already done: {len(done_urls)}, todo: {len(todo)}', flush=True)

    t0 = time.time()
    errors = []
    toefl_count = 0
    done = 0

    with open(OUT_JSONL, 'a', encoding='utf-8') as out_f:
        with ThreadPoolExecutor(max_workers=28) as ex:
            futs = {ex.submit(fetch_one, u): u for u in todo}
            for fut in as_completed(futs):
                u = futs[fut]
                rec, err = fut.result()
                done += 1
                if err:
                    errors.append((u, err))
                else:
                    if rec['has_toefl']:
                        toefl_count += 1
                    with write_lock:
                        out_f.write(json.dumps(rec, ensure_ascii=False) + '\n')
                if done % 500 == 0 or done == len(todo):
                    dt = time.time() - t0
                    rate = done / dt if dt > 0 else 0
                    print(f'Progress: {done}/{len(todo)} ({dt:.1f}s, {rate:.1f} req/s) | toefl_found={toefl_count} | errors={len(errors)}', flush=True)

    if errors:
        with open(r'C:\Users\Argou\.gemini\antigravity\scratch\cpns-scraper\errors.json', 'w', encoding='utf-8') as ef:
            json.dump(errors, ef, indent=2)
    print(f'FINISHED! Total scraped={done}, toefl_found={toefl_count}, errors={len(errors)}, elapsed={time.time()-t0:.1f}s', flush=True)

if __name__ == '__main__':
    main()
