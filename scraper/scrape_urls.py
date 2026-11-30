import urllib.request, urllib.error, re, json, time
from concurrent.futures import ThreadPoolExecutor, as_completed

OUT_FILE = r'C:\Users\Argou\.gemini\antigravity\scratch\cpns-scraper\urls.json'
BASE = 'https://rekrutmencpns.id/formasi?page='
HEADERS = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}

def fetch_page(page):
    url = f'{BASE}{page}'
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=20) as resp:
                html = resp.read().decode('utf-8', errors='replace')
            links = list(dict.fromkeys(re.findall(r'href="(https://rekrutmencpns\.id/formasi/[a-z0-9-]+-[a-f0-9]{10,})"', html)))
            return page, links, None
        except Exception as e:
            time.sleep(0.5 * (attempt + 1))
    return page, [], f'Failed after 5 attempts'

def main():
    t0 = time.time()
    # First check page 1 to get exact max page
    req = urllib.request.Request(f'{BASE}1', headers=HEADERS)
    html1 = urllib.request.urlopen(req, timeout=20).read().decode('utf-8', errors='replace')
    pages = [int(p) for p in re.findall(r'page=(\d+)', html1)]
    max_page = max(pages) if pages else 1
    print(f'Detected max_page={max_page}')

    all_urls = {}
    errors = []
    with ThreadPoolExecutor(max_workers=16) as ex:
        futs = {ex.submit(fetch_page, p): p for p in range(1, max_page + 1)}
        done = 0
        for fut in as_completed(futs):
            page, links, err = fut.result()
            done += 1
            if err:
                errors.append((page, err))
            else:
                all_urls[page] = links
            if done % 50 == 0 or done == max_page:
                print(f'Progress: {done}/{max_page} pages ({time.time()-t0:.1f}s), errors={len(errors)}', flush=True)

    ordered = []
    seen = set()
    for p in range(1, max_page + 1):
        for u in all_urls.get(p, []):
            if u not in seen:
                seen.add(u)
                ordered.append(u)

    with open(OUT_FILE, 'w', encoding='utf-8') as f:
        json.dump(ordered, f, indent=2)
    print(f'DONE! Total unique URLs: {len(ordered)}, errors: {len(errors)}, elapsed: {time.time()-t0:.1f}s')

if __name__ == '__main__':
    main()
