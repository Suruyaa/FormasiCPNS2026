(() => {
  const PAGE_SIZE = 20;
  const FMT_ID = new Intl.NumberFormat('id-ID');

  const ABBR_MAP = {
    'Badan Gizi Nasional': 'BGN',
    'Badan Pemeriksa Keuangan': 'BPK',
    'Badan Pengawasan Keuangan dan Pembangunan': 'BPKP',
    'Badan Siber dan Sandi Negara': 'BSSN',
    'Kejaksaan Republik Indonesia': 'KJR',
    'Kementerian Hak Asasi Manusia': 'HAM',
    'Kementerian Hukum': 'KHM',
    'Kementerian Kehutanan': 'KHT',
    'Kementerian Kelautan dan Perikanan': 'KKP',
    'Kementerian Kependudukan Dan Pembangunan Keluarga/Badan Kependudukan Dan Keluarga Berencana Nasional': 'BKKBN',
    'Kementerian Keuangan': 'KMK',
    'Kementerian Koperasi': 'KOP',
    'Kementerian Luar Negeri': 'KLN',
    'Kementerian Pertanian': 'KMT',
    'Kementerian Sosial': 'KMS',
    'Kepolisian Negara': 'POLRI',
    'Mahkamah Agung RI': 'MA'
  };

  const SHORT_NAME = {
    'Kementerian Kependudukan Dan Pembangunan Keluarga/Badan Kependudukan Dan Keluarga Berencana Nasional': 'Kemendukbangga / BKKBN'
  };

  const state = {
    q: '',
    pengadaan: '',
    instansi: '',
    jurusan: '',
    jenjang: '',
    jenis: '',
    toeflMode: 'all',
    toeflMin: '',
    strOnly: '',
    sort: 'kuota_desc',
    viewMode: 'card',
    page: 1
  };

  let data = null;
  let records = [];
  let filtered = [];
  let lastTrigger = null;

  const el = (id) => document.getElementById(id);

  function shortInstansi(name) {
    return SHORT_NAME[name] || name;
  }

  function abbrInstansi(name) {
    if (ABBR_MAP[name]) return ABBR_MAP[name];
    return name.split(/\s+/).slice(0, 3).map((w) => w[0]).join('').toUpperCase();
  }

  function instansiLogoPath(name) {
    if (!name) return '';
    const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (slug === 'kementerian-sosial') return 'assets/logos/kementerian-sosial.svg';
    return 'assets/logos/' + slug + '.webp';
  }

  function instansiLogoHtml(name, cls) {
    const src = instansiLogoPath(name);
    const abbr = escapeHtml(abbrInstansi(name));
    const alt = escapeHtml(shortInstansi(name));
    return (
      '<span class="ins-logo-wrap ' + (cls || '') + '">' +
        '<img class="ins-logo" src="' + src + '" alt="' + alt + '" loading="lazy" decoding="async" ' +
          'onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'inline-flex\';" />' +
        '<span class="ins-logo-fallback" style="display:none">' + abbr + '</span>' +
      '</span>'
    );
  }

  function formatGaji(min, max) {
    if (!min && !max) return 'Tidak tercantum';
    const toJt = (n) => (n / 1_000_000).toFixed(2).replace('.', ',') + ' jt';
    if (min === max) return 'Rp ' + toJt(min);
    return 'Rp ' + toJt(min) + ' - ' + toJt(max);
  }

  function formatGajiFull(min, max) {
    if (!min && !max) return 'Tidak tercantum';
    if (min === max) return 'Rp ' + FMT_ID.format(min);
    return 'Rp ' + FMT_ID.format(min) + ' - Rp ' + FMT_ID.format(max);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toeflBadgeLabel(rec) {
    if (!rec.hasToefl) return '';
    if (rec.toeflMin > 0) return 'TOEFL min. ' + rec.toeflMin;
    return 'Wajib TOEFL';
  }

  function initTheme() {
    const saved = localStorage.getItem('formasi-theme');
    const theme = saved === 'dark' ? 'dark' : 'light';
    applyTheme(theme);

    el('btnTheme').addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      localStorage.setItem('formasi-theme', next);
    });
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const btn = el('btnTheme');
    const isDark = theme === 'dark';
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute('aria-label', isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap');
  }

  const TABS = ['formasi', 'toefl', 'kesehatan', 'instansi'];
  let activeTab = 'formasi';

  function switchTab(tabName, updateHash = true) {
    if (!TABS.includes(tabName)) tabName = 'formasi';
    activeTab = tabName;

    TABS.forEach((t) => {
      const panel = el('panel-' + t);
      if (panel) panel.hidden = t !== tabName;
    });

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      const isCurrent = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isCurrent);
      if (btn.getAttribute('role') === 'tab') {
        btn.setAttribute('aria-selected', String(isCurrent));
      }
    });

    const mobileNav = el('mobileNav');
    if (mobileNav && !mobileNav.hidden) {
      mobileNav.hidden = true;
      el('btnMobileMenu').setAttribute('aria-expanded', 'false');
    }

    if (updateHash && window.location.hash !== '#' + tabName) {
      history.replaceState(null, '', '#' + tabName);
    }
  }

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let revealObserver = null;

  function initCursorGlow() {
    if (prefersReducedMotion || window.matchMedia('(hover: none), (pointer: coarse)').matches) return;
    const glow = el('cursorGlow');
    if (!glow) return;

    let tx = -400, ty = -400, cx = -400, cy = -400;
    let active = false;
    let rafId = 0;

    const tick = () => {
      cx += (tx - cx) * 0.16;
      cy += (ty - cy) * 0.16;
      glow.style.transform = 'translate3d(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px,0)';
      if (Math.abs(tx - cx) > 0.4 || Math.abs(ty - cy) > 0.4) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    window.addEventListener('pointermove', (e) => {
      tx = e.clientX;
      ty = e.clientY;
      if (!active) {
        active = true;
        cx = tx;
        cy = ty;
        glow.style.opacity = '1';
      }
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    }, { passive: true });

    document.addEventListener('mouseleave', () => {
      active = false;
      glow.style.opacity = '0';
    });
  }

  function animateNumber(node, target) {
    if (prefersReducedMotion || !target) {
      node.textContent = FMT_ID.format(target);
      return;
    }
    const duration = 650;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      node.textContent = FMT_ID.format(Math.round(target * eased));
      if (t < 1) window.requestAnimationFrame(step);
    };
    window.requestAnimationFrame(step);
  }

  function initParallax() {
    const progress = el('scrollProgress');
    const masthead = el('masthead');
    const mastheadBg = el('mastheadBg');
    const mastheadInner = el('mastheadInner');
    const stickyFilter = el('stickyFilter');
    const backTop = el('btnBackTop');
    let ticking = false;

    if (backTop) {
      backTop.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      });
    }

    const update = () => {
      ticking = false;
      const y = window.scrollY || 0;
      const mh = masthead ? (masthead.offsetHeight || 220) : 220;

      if (stickyFilter) {
        stickyFilter.classList.toggle('pinned', y >= mh - 10);
      }
      if (backTop) {
        backTop.hidden = y < 480;
      }

      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      progress.style.transform = 'scaleX(' + Math.min(1, Math.max(0, y / maxScroll)).toFixed(4) + ')';

      if (prefersReducedMotion || !masthead) return;
      if (y <= mh + 120) {
        const bgShift = Math.round(y * 0.38);
        const fgShift = Math.round(y * 0.12);
        const fade = Math.max(0.25, 1 - (y / (mh * 1.15)));
        mastheadBg.style.transform = 'translate3d(0,' + bgShift + 'px,0)';
        mastheadInner.style.transform = 'translate3d(0,' + fgShift + 'px,0)';
        mastheadInner.style.opacity = fade.toFixed(3);
      }
    };

    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });
    update();
  }

  function observeCardReveals() {
    if (prefersReducedMotion || typeof IntersectionObserver === 'undefined') return;
    if (revealObserver) revealObserver.disconnect();
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.remove('reveal-pending');
          entry.target.classList.add('reveal-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -24px 0px', threshold: 0.05 });

    el('cardsGrid').querySelectorAll('.card').forEach((card, i) => {
      card.style.transitionDelay = Math.min(i % 2, 1) * 55 + 'ms';
      card.classList.add('reveal-pending');
      revealObserver.observe(card);
    });
  }

  function initMobileMenu() {
    const btn = el('btnMobileMenu');
    const nav = el('mobileNav');
    btn.addEventListener('click', () => {
      const open = nav.hidden;
      nav.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    });
  }

  function hydrateRecords(raw) {
    return raw.items.map((row, idx) => {
      const instansi = raw.instansi[row[0]];
      const jabatan = raw.jabatan[row[1]];
      const kode = row[2];
      const jenis = raw.jenis[row[3]];
      const kebutuhan = row[4];
      const usia = row[5];
      const gajiMin = row[6];
      const gajiMax = row[7];
      const lokasi = row[8];
      const jenjang = row[9].map((id) => raw.jenjang[id]);
      const jurusan = row[10].map((id) => raw.jurusan[id]);
      const deskripsi = raw.deskripsi[row[11]];
      const persyaratan = row[12].map((id) => ({
        status: raw.syarat[id][0],
        teks: raw.syarat[id][1]
      }));
      const hasToefl = row[13] === 1;
      const toeflMin = row[14];
      const pengadaan = raw.pengadaan ? raw.pengadaan[row[15]] : 'CPNS';
      const isStr = row[16] === 1;
      const bknId = row[17] || '';
      const slugify = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const fallbackSlug = bknId
        ? [slugify(jabatan), slugify(instansi), bknId.replace(/-/g, '').slice(0, 12).toLowerCase()].filter(Boolean).join('-')
        : '';
      const rekSlug = row[18] || fallbackSlug;

      return {
        idx,
        instansi,
        jabatan,
        kode,
        jenis,
        pengadaan,
        isStr,
        bknId,
        hasDirectSource: Boolean(rekSlug),
        kebutuhan,
        usia,
        gajiMin,
        gajiMax,
        lokasi,
        jenjang,
        jurusan,
        deskripsi,
        persyaratan,
        hasToefl,
        toeflMin,
        url: rekSlug ? 'https://rekrutmencpns.id/formasi/' + rekSlug : 'https://sscasn.bkn.go.id/daftar-formasi/',
        searchBlob: (jabatan + ' ' + instansi + ' ' + lokasi + ' ' + kode + ' ' + pengadaan).toLowerCase(),
        jurusanBlob: jurusan.join(' | ').toLowerCase()
      };
    });
  }

  function populateSelects() {
    const fPengadaan = el('fPengadaan');
    [...(data.pengadaan || [])].sort((a, b) => a.localeCompare(b, 'id')).forEach((jp) => {
      const opt = document.createElement('option');
      opt.value = jp;
      opt.textContent = jp;
      fPengadaan.appendChild(opt);
    });

    const fInstansi = el('fInstansi');
    const sortedInstansi = [...data.instansi].sort((a, b) => a.localeCompare(b, 'id'));
    sortedInstansi.forEach((name) => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = shortInstansi(name);
      fInstansi.appendChild(opt);
    });

    const fJenjang = el('fJenjang');
    [...data.jenjang].sort((a, b) => a.localeCompare(b, 'id')).forEach((jj) => {
      const opt = document.createElement('option');
      opt.value = jj;
      opt.textContent = jj;
      fJenjang.appendChild(opt);
    });

    const fJenis = el('fJenis');
    [...data.jenis].sort((a, b) => a.localeCompare(b, 'id')).forEach((jn) => {
      const opt = document.createElement('option');
      opt.value = jn;
      opt.textContent = jn;
      fJenis.appendChild(opt);
    });

    const dl = el('dlJurusan');
    const frag = document.createDocumentFragment();
    [...data.jurusan].sort((a, b) => a.localeCompare(b, 'id')).forEach((jur) => {
      const opt = document.createElement('option');
      opt.value = jur;
      frag.appendChild(opt);
    });
    dl.appendChild(frag);
  }

  function renderMetaAndStats() {
    const m = data.meta;
    el('metaUpdated').textContent = m.updated;
    animateNumber(el('statFormasi'), m.totalFormasi);
    animateNumber(el('statKebutuhan'), m.totalKebutuhan);
    animateNumber(el('statInstansi'), m.totalInstansi);
    animateNumber(el('statToefl'), m.totalToefl);
    animateNumber(el('statStr'), m.totalStr || 0);

    el('tabCntToefl').textContent = FMT_ID.format(m.totalToefl);
    el('tabCntStr').textContent = FMT_ID.format(m.totalStr || 0);
    el('tabCntInstansi').textContent = FMT_ID.format(m.totalInstansi);
    el('btnShowAllToefl').textContent = 'Lihat ' + FMT_ID.format(m.totalToefl) + ' formasi TOEFL';
    el('btnShowAllStr').textContent = 'Lihat ' + FMT_ID.format(m.totalStr || 0) + ' formasi kesehatan';

    el('cntAll').textContent = FMT_ID.format(m.totalFormasi);
    el('cntToefl').textContent = FMT_ID.format(m.totalToefl);
    el('cntNoToefl').textContent = FMT_ID.format(m.totalFormasi - m.totalToefl);
  }

  function renderNewsTicker() {
    const track = el('newsTickerTrack');
    if (!track || !data || !data.meta) return;
    const m = data.meta;
    const items = [
      '<strong>Update SSCASN BKN:</strong> ' + FMT_ID.format(m.totalFormasi) + ' formasi &amp; ' + FMT_ID.format(m.totalKebutuhan) + ' kuota dari ' + FMT_ID.format(m.totalInstansi) + ' instansi telah tayang.',
      '<strong>Syarat TOEFL:</strong> ' + FMT_ID.format(m.totalToefl) + ' formasi (' + FMT_ID.format(m.totalKebutuhanToefl) + ' kuota) mensyaratkan sertifikat TOEFL — cek tab Syarat TOEFL untuk skor minimal tiap instansi.',
      '<strong>Formasi Kesehatan:</strong> Tersedia ' + FMT_ID.format(m.totalStr || 0) + ' formasi tenaga medis &amp; kesehatan termasuk Kementerian Kesehatan (9.922 formasi, tanpa syarat TOEFL administrasi).',
      '<strong>Portal Resmi:</strong> Pendaftaran CASN 2026 hanya melalui <strong>sscasn.bkn.go.id</strong> — waspada pungli, calo, dan tautan pendaftaran palsu.',
      '<strong>Tips Persiapan:</strong> Pastikan akreditasi kampus/prodi, masa berlaku sertifikat TOEFL (maks. 2 tahun), dan format dokumen sesuai pengumuman instansi.',
      '<strong>Sinkronisasi Otomatis:</strong> Data direktori diperbarui otomatis setiap hari langsung dari API publik SSCASN BKN.'
    ];

    const groupHtml = '<span class="news-ticker-group">' +
      items.map((html) => '<span class="news-ticker-item">' + html + '</span><span class="news-ticker-sep" aria-hidden="true">&#9670;</span>').join('') +
      '</span>';
    track.innerHTML = groupHtml + groupHtml;
  }

  function renderInstansiGrid() {
    const counts = new Map();
    records.forEach((r) => {
      const cur = counts.get(r.instansi) || { total: 0, kuota: 0, toefl: 0, str: 0 };
      cur.total += 1;
      cur.kuota += r.kebutuhan;
      if (r.hasToefl) cur.toefl += 1;
      if (r.isStr) cur.str += 1;
      counts.set(r.instansi, cur);
    });

    const sorted = [...counts.entries()].sort((a, b) => b[1].toefl - a[1].toefl || b[1].total - a[1].total);
    const grid = el('instansiGrid');
    grid.innerHTML = sorted.map(([name, c]) => {
      const active = state.instansi === name ? ' active' : '';
      const extras = [];
      if (c.toefl > 0) extras.push('<span class="ins-meta-toefl">' + c.toefl + ' TOEFL</span>');
      if (c.str > 0) extras.push('<span class="ins-meta-str">' + FMT_ID.format(c.str) + ' Kesehatan</span>');
      const extraLine = extras.length ? '<span class="ins-meta">' + extras.join(' · ') + '</span>' : '';
      return (
        '<button type="button" class="ins-card' + active + '" data-instansi="' + escapeHtml(name) + '">' +
          instansiLogoHtml(name, 'ins-logo-md') +
          '<span class="ins-info">' +
            '<span class="ins-name" title="' + escapeHtml(name) + '">' + escapeHtml(shortInstansi(name)) + '</span>' +
            '<span class="ins-meta">' + FMT_ID.format(c.total) + ' formasi · ' + FMT_ID.format(c.kuota) + ' kuota</span>' +
            extraLine +
          '</span>' +
        '</button>'
      );
    }).join('');

    grid.querySelectorAll('.ins-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.instansi = btn.dataset.instansi;
        state.page = 1;
        syncFormControls();
        applyFilters();
        switchTab('formasi');
        el('hasil').scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  function renderToeflSummary() {
    const byInst = new Map();
    records.forEach((r) => {
      if (!r.hasToefl) return;
      const cur = byInst.get(r.instansi) || { formasi: 0, kuota: 0, rules: new Set() };
      cur.formasi += 1;
      cur.kuota += r.kebutuhan;
      r.persyaratan.forEach((p) => {
        if (/toefl/i.test(p.teks)) cur.rules.add(p.teks);
      });
      byInst.set(r.instansi, cur);
    });

    const list = [...byInst.entries()].sort((a, b) => b[1].kuota - a[1].kuota);
    const maxKuota = list.length ? list[0][1].kuota : 1;

    const ruleSummary = {
      'Kejaksaan Republik Indonesia': 'S-1/D-IV/S-2/Profesi: TOEFL PBT (Prediction) min. 450 / iBT 45 / IELTS 5.0 / TOEIC 440. D-III: PBT min. 400 / iBT 32 / IELTS 4.5 / TOEIC 350.',
      'Kementerian Kependudukan Dan Pembangunan Keluarga/Badan Kependudukan Dan Keluarga Berencana Nasional': 'TOEFL ITP/Prediction min. 450 atau IELTS min. 5.0 (2 tahun terakhir). Dikecualikan untuk kebutuhan khusus Putra/Putri Papua.',
      'Kementerian Luar Negeri': 'Diplomat Umum min. 550, Diplomat Bahasa Asing min. 525, Diplomat Papua min. 500, JF Lainnya & Pelaksana min. 475 (PBT/Prediction/ITP/EPT; setara iBT/IELTS/TOEIC).',
      'Kementerian Kelautan dan Perikanan': 'TOEFL ITP min. 500 / IELTS 5,5 (Analis Kerja Sama) dan TOEFL ITP min. 550 / IELTS 6 (Penerjemah), maks. 2 tahun.'
    };

    el('toeflBars').innerHTML = list.map(([name, info]) => {
      const pct = Math.max(4, Math.round((info.kuota / maxKuota) * 100));
      return (
        '<button type="button" class="toefl-row" data-instansi="' + escapeHtml(name) + '">' +
          '<div class="toefl-row-top">' +
            '<span class="toefl-row-name">' + escapeHtml(shortInstansi(name)) + '</span>' +
            '<span class="toefl-row-num">' + info.formasi + ' formasi (' + FMT_ID.format(info.kuota) + ' kuota)</span>' +
          '</div>' +
          '<div class="bar-track" aria-hidden="true"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
          '<p class="toefl-row-rule">' + escapeHtml(ruleSummary[name] || [...info.rules][0] || '') + '</p>' +
        '</button>'
      );
    }).join('');

    el('toeflBars').querySelectorAll('.toefl-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.instansi = btn.dataset.instansi;
        state.toeflMode = 'yes';
        state.toeflMin = '';
        state.strOnly = '';
        state.page = 1;
        syncFormControls();
        applyFilters();
        switchTab('formasi');
        el('hasil').scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  function renderStrSummary() {
    const byInst = new Map();
    let totalFormasi = 0;
    let totalKuota = 0;
    records.forEach((r) => {
      if (!r.isStr) return;
      totalFormasi += 1;
      totalKuota += r.kebutuhan;
      const cur = byInst.get(r.instansi) || { formasi: 0, kuota: 0, toefl: 0, jabs: new Set() };
      cur.formasi += 1;
      cur.kuota += r.kebutuhan;
      if (r.hasToefl) cur.toefl += 1;
      cur.jabs.add(r.jabatan);
      byInst.set(r.instansi, cur);
    });

    const list = [...byInst.entries()].sort((a, b) => b[1].kuota - a[1].kuota);
    const maxKuota = list.length ? list[0][1].kuota : 1;

    if (el('strHeading')) {
      el('strHeading').textContent = list.length + ' instansi dengan formasi tenaga kesehatan';
    }
    if (el('strDesc')) {
      el('strDesc').textContent = 'Tersedia ' + FMT_ID.format(totalFormasi) + ' formasi tenaga medis dan kesehatan (' + FMT_ID.format(totalKuota) + ' kuota) di ' + list.length + ' instansi. Klik instansi untuk langsung menyaring daftarnya.';
    }

    el('strBars').innerHTML = list.map(([name, info]) => {
      const pct = Math.max(4, Math.round((info.kuota / maxKuota) * 100));
      const sampleJabs = [...info.jabs].sort().slice(0, 4).join(', ');
      const more = info.jabs.size > 4 ? ', +' + (info.jabs.size - 4) + ' jabatan lain' : '';
      const toeflTag = info.toefl > 0 ? ' (juga wajib TOEFL)' : '';
      return (
        '<button type="button" class="toefl-row" data-str-instansi="' + escapeHtml(name) + '">' +
          '<div class="toefl-row-top">' +
            '<span class="toefl-row-name">' + escapeHtml(shortInstansi(name)) + '</span>' +
            '<span class="toefl-row-num">' + FMT_ID.format(info.formasi) + ' formasi (' + FMT_ID.format(info.kuota) + ' kuota)</span>' +
          '</div>' +
          '<div class="bar-track" aria-hidden="true"><div class="bar-fill bar-fill-str" style="width:' + pct + '%"></div></div>' +
          '<p class="toefl-row-rule">' + escapeHtml(sampleJabs + more + toeflTag) + '</p>' +
        '</button>'
      );
    }).join('');

    el('strBars').querySelectorAll('.toefl-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.instansi = btn.dataset.strInstansi;
        state.strOnly = 'yes';
        state.toeflMode = 'all';
        state.toeflMin = '';
        state.page = 1;
        syncFormControls();
        applyFilters();
        switchTab('formasi');
        el('hasil').scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  function syncFormControls() {
    el('q').value = state.q;
    el('fPengadaan').value = state.pengadaan;
    el('fInstansi').value = state.instansi;
    el('fJurusan').value = state.jurusan;
    el('fJenjang').value = state.jenjang;
    el('fJenis').value = state.jenis;
    el('fToeflMin').value = state.toeflMin;
    el('fStr').value = state.strOnly;
    el('fSort').value = state.sort;

    document.querySelectorAll('.seg-btn').forEach((btn) => {
      const isActive = btn.dataset.toefl === state.toeflMode;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });

    const advCount = [state.pengadaan, state.jurusan, state.jenjang, state.jenis, state.toeflMin, state.strOnly].filter(Boolean).length;
    const badge = el('advBadge');
    badge.textContent = String(advCount);
    badge.hidden = advCount === 0;
  }

  function renderActiveChips() {
    const chips = [];
    if (state.toeflMode === 'yes') chips.push({ key: 'toeflMode', label: 'Wajib TOEFL' });
    if (state.toeflMode === 'no') chips.push({ key: 'toeflMode', label: 'Tanpa TOEFL' });
    if (state.pengadaan) chips.push({ key: 'pengadaan', label: state.pengadaan });
    if (state.strOnly === 'yes') chips.push({ key: 'strOnly', label: 'Tenaga Kesehatan' });
    if (state.q) chips.push({ key: 'q', label: 'Kata kunci: ' + state.q });
    if (state.instansi) chips.push({ key: 'instansi', label: shortInstansi(state.instansi) });
    if (state.jurusan) chips.push({ key: 'jurusan', label: 'Jurusan: ' + state.jurusan });
    if (state.jenjang) chips.push({ key: 'jenjang', label: state.jenjang });
    if (state.jenis) chips.push({ key: 'jenis', label: state.jenis });
    if (state.toeflMin !== '') {
      const txt = state.toeflMin === '0' ? 'TOEFL tanpa batas skor tertulis' : 'TOEFL min. ' + state.toeflMin;
      chips.push({ key: 'toeflMin', label: txt });
    }

    const box = el('activeFilters');
    const foot = el('filterFoot');
    if (!chips.length) {
      box.textContent = '';
      foot.hidden = true;
      return;
    }
    foot.hidden = false;

    box.innerHTML = chips.map((c) => (
      '<span class="filter-chip">' +
        escapeHtml(c.label) +
        '<button type="button" data-clear="' + c.key + '" aria-label="Hapus filter ' + escapeHtml(c.label) + '">&times;</button>' +
      '</span>'
    )).join('');

    box.querySelectorAll('button[data-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.clear;
        state[k] = k === 'toeflMode' ? 'all' : '';
        state.page = 1;
        syncFormControls();
        applyFilters();
      });
    });
  }

  function applyFilters() {
    const qLower = state.q.trim().toLowerCase();
    const jurLower = state.jurusan.trim().toLowerCase();

    filtered = records.filter((r) => {
      if (state.toeflMode === 'yes' && !r.hasToefl) return false;
      if (state.toeflMode === 'no' && r.hasToefl) return false;
      if (state.toeflMin !== '') {
        if (!r.hasToefl) return false;
        if (r.toeflMin !== Number(state.toeflMin)) return false;
      }
      if (state.pengadaan && r.pengadaan !== state.pengadaan) return false;
      if (state.strOnly === 'yes' && !r.isStr) return false;
      if (state.instansi && r.instansi !== state.instansi) return false;
      if (state.jenjang && !r.jenjang.includes(state.jenjang)) return false;
      if (state.jenis && r.jenis !== state.jenis) return false;
      if (qLower && !r.searchBlob.includes(qLower)) return false;
      if (jurLower && !r.jurusanBlob.includes(jurLower)) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (state.sort === 'kuota_desc') return b.kebutuhan - a.kebutuhan || a.jabatan.localeCompare(b.jabatan, 'id');
      if (state.sort === 'gaji_desc') return b.gajiMax - a.gajiMax || b.gajiMin - a.gajiMin;
      if (state.sort === 'jabatan_asc') return a.jabatan.localeCompare(b.jabatan, 'id');
      if (state.sort === 'instansi_asc') return a.instansi.localeCompare(b.instansi, 'id') || b.kebutuhan - a.kebutuhan;
      return 0;
    });

    renderInstansiGrid();
    renderActiveChips();
    renderResults();
  }

  function renderResults() {
    const total = filtered.length;
    const totalKuota = filtered.reduce((acc, r) => acc + r.kebutuhan, 0);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;

    const start = (state.page - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);

    el('stateLoading').hidden = true;
    el('stateError').hidden = true;

    if (!total) {
      el('resultsMeta').textContent = '0 formasi ditemukan';
      el('cardsGrid').innerHTML = '';
      el('tableBody').innerHTML = '';
      el('cardsGrid').hidden = true;
      el('tableView').hidden = true;
      el('pagination').hidden = true;
      el('stateEmpty').hidden = false;
      return;
    }

    el('stateEmpty').hidden = true;
    const endIdx = Math.min(start + PAGE_SIZE, total);
    el('resultsMeta').textContent =
      FMT_ID.format(total) + ' formasi ditemukan (' + FMT_ID.format(totalKuota) + ' total kebutuhan). Menampilkan ' +
      FMT_ID.format(start + 1) + '-' + FMT_ID.format(endIdx) + '.';

    const isTable = state.viewMode === 'table';
    el('cardsGrid').hidden = isTable;
    el('tableView').hidden = !isTable;

    if (isTable) {
      el('tableBody').innerHTML = slice.map((r) => {
        const toeflTag = r.hasToefl ? '<span class="tag tag-toefl">' + escapeHtml(toeflBadgeLabel(r)) + '</span> ' : '';
        const kesTag = r.isStr ? '<span class="tag tag-str">Kesehatan</span> ' : '';
        return (
          '<tr>' +
            '<td><div class="tbl-jab">' + escapeHtml(r.jabatan) + '</div><div class="tbl-loc">' + escapeHtml(r.lokasi) + '</div></td>' +
            '<td>' + escapeHtml(shortInstansi(r.instansi)) + '</td>' +
            '<td class="tbl-num">' + FMT_ID.format(r.kebutuhan) + '</td>' +
            '<td><span class="tag tag-pengadaan">' + escapeHtml(r.pengadaan) + '</span> ' + toeflTag + kesTag + '<span class="tag">' + escapeHtml(r.jenis) + '</span></td>' +
            '<td class="tbl-gaji">' + escapeHtml(formatGaji(r.gajiMin, r.gajiMax)) + '</td>' +
            '<td><button type="button" class="btn btn-secondary btn-sm" data-open-detail="' + r.idx + '">Rincian</button></td>' +
          '</tr>'
        );
      }).join('');

      el('tableBody').querySelectorAll('button[data-open-detail]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rec = records[Number(btn.dataset.openDetail)];
          if (rec) openDetailModal(rec, btn);
        });
      });

      renderPagination(totalPages);
      return;
    }

    el('cardsGrid').innerHTML = slice.map((r) => {
      const toeflTag = r.hasToefl
        ? '<span class="tag tag-toefl">' + escapeHtml(toeflBadgeLabel(r)) + '</span>'
        : '';
      const kesTag = r.isStr ? '<span class="tag tag-str">Kesehatan</span>' : '';
      const jjTags = r.jenjang.map((j) => '<span class="tag">' + escapeHtml(j) + '</span>').join('');
      const jurShown = r.jurusan.slice(0, 4).map((j) => '<span class="jur-pill">' + escapeHtml(j) + '</span>').join('');
      const jurExtra = r.jurusan.length > 4
        ? '<span class="jur-pill">+' + (r.jurusan.length - 4) + ' jurusan lain</span>'
        : '';

      return (
        '<article class="card">' +
          '<div class="card-top">' +
            '<div class="card-head-main">' +
              instansiLogoHtml(r.instansi, 'ins-logo-sm') +
              '<div class="card-head-text">' +
                '<h3 class="card-title">' + escapeHtml(r.jabatan) + '</h3>' +
                '<p class="card-inst">' + escapeHtml(shortInstansi(r.instansi)) + '</p>' +
                '<p class="card-loc">' + escapeHtml(r.lokasi) + '</p>' +
              '</div>' +
            '</div>' +
            '<div class="card-quota">' +
              '<strong>' + FMT_ID.format(r.kebutuhan) + '</strong>' +
              '<span>kebutuhan</span>' +
            '</div>' +
          '</div>' +
          '<div class="card-tags">' +
            '<span class="tag tag-pengadaan">' + escapeHtml(r.pengadaan) + '</span>' +
            toeflTag +
            kesTag +
            '<span class="tag">' + escapeHtml(r.jenis) + '</span>' +
            jjTags +
          '</div>' +
          '<div class="card-metrics">' +
            '<span class="metric metric-gaji">' +
              '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></svg>' +
              escapeHtml(formatGaji(r.gajiMin, r.gajiMax)) +
            '</span>' +
            '<span class="metric">' +
              '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>' +
              'Usia ' + escapeHtml(r.usia || '-') +
            '</span>' +
          '</div>' +
          '<div class="card-jurusan">' + jurShown + jurExtra + '</div>' +
          '<div class="card-foot">' +
            '<span class="card-syarat-hint">' + r.persyaratan.length + ' syarat administrasi</span>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-open-detail="' + r.idx + '">Lihat rincian</button>' +
          '</div>' +
        '</article>'
      );
    }).join('');

    el('cardsGrid').querySelectorAll('button[data-open-detail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = records[Number(btn.dataset.openDetail)];
        if (rec) openDetailModal(rec, btn);
      });
    });

    observeCardReveals();
    renderPagination(totalPages);
  }

  function renderPagination(totalPages) {
    const nav = el('pagination');
    if (totalPages <= 1) {
      nav.hidden = true;
      return;
    }
    nav.hidden = false;

    const pages = [];
    const add = (p) => { if (!pages.includes(p)) pages.push(p); };
    add(1);
    for (let p = Math.max(2, state.page - 2); p <= Math.min(totalPages - 1, state.page + 2); p++) add(p);
    add(totalPages);

    let html = '<button type="button" class="page-btn" data-page="' + (state.page - 1) + '"' + (state.page === 1 ? ' disabled' : '') + ' aria-label="Halaman sebelumnya">Sebelumnya</button>';
    let prev = 0;
    pages.forEach((p) => {
      if (prev && p - prev > 1) html += '<span class="page-ellipsis" aria-hidden="true">...</span>';
      html += '<button type="button" class="page-btn' + (p === state.page ? ' active' : '') + '" data-page="' + p + '"' + (p === state.page ? ' aria-current="page"' : '') + '>' + p + '</button>';
      prev = p;
    });
    html += '<button type="button" class="page-btn" data-page="' + (state.page + 1) + '"' + (state.page === totalPages ? ' disabled' : '') + ' aria-label="Halaman berikutnya">Berikutnya</button>';

    nav.innerHTML = html;
    nav.querySelectorAll('button[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.page = Number(btn.dataset.page);
        renderResults();
        el('hasil').scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  function openDetailModal(rec, triggerEl) {
    lastTrigger = triggerEl;
    const modal = el('detailModal');

    const tags = [
      '<span class="tag tag-pengadaan">' + escapeHtml(rec.pengadaan) + '</span>',
      '<span class="tag">' + escapeHtml(rec.jenis) + '</span>',
      rec.kode ? '<button type="button" class="modal-copy-kode" id="btnCopyKode" data-kode="' + escapeHtml(rec.kode) + '" title="Salin kode jabatan">Kode: ' + escapeHtml(rec.kode) + '</button>' : '',
      rec.hasToefl ? '<span class="tag tag-toefl">' + escapeHtml(toeflBadgeLabel(rec)) + '</span>' : '',
      rec.isStr ? '<span class="tag tag-str">Kesehatan</span>' : ''
    ].join('');
    el('modalTags').innerHTML = tags;

    const copyBtn = el('btnCopyKode');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const kode = copyBtn.dataset.kode;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(kode).then(() => {
            copyBtn.textContent = 'Tersalin: ' + kode;
            setTimeout(() => { copyBtn.textContent = 'Kode: ' + kode; }, 1600);
          });
        }
      });
    }

    const jurButtons = rec.jurusan.map((j) =>
      '<button type="button" class="modal-jur-btn" data-pick-jurusan="' + escapeHtml(j) + '">' + escapeHtml(j) + '</button>'
    ).join('');

    const syaratRows = rec.persyaratan.map((p, i) => {
      const isToefl = /toefl/i.test(p.teks);
      const isStrItem = p.status === 'WAJIB STR';
      const itemCls = isToefl ? ' syarat-item-toefl' : (isStrItem ? ' syarat-item-str' : '');
      return (
        '<li class="syarat-item' + itemCls + '">' +
          '<span class="syarat-no">' + (i + 1) + '</span>' +
          '<div>' +
            (p.status ? '<span class="syarat-status">' + escapeHtml(p.status) + (isToefl ? ' (KRITERIA TOEFL)' : '') + '</span>' : '') +
            '<p class="syarat-text">' + escapeHtml(p.teks) + '</p>' +
          '</div>' +
        '</li>'
      );
    }).join('');

    const sourceBtn = rec.hasDirectSource
      ? '<a class="btn btn-secondary" href="' + escapeHtml(rec.url) + '" target="_blank" rel="noopener">Buka detail formasi ini</a>'
      : '<a class="btn btn-secondary" href="' + escapeHtml(rec.url) + '" target="_blank" rel="noopener">Cek di Daftar Formasi SSCASN</a>';

    el('modalBody').innerHTML =
      '<h2 class="modal-title" id="modalTitle">' + escapeHtml(rec.jabatan) + '</h2>' +
      '<p class="modal-inst">' + escapeHtml(rec.instansi) + '</p>' +
      '<div class="modal-stats">' +
        '<div class="modal-stat"><small>Kebutuhan formasi</small><strong>' + FMT_ID.format(rec.kebutuhan) + ' orang</strong></div>' +
        '<div class="modal-stat"><small>Rentang usia</small><strong>' + escapeHtml(rec.usia || '-') + '</strong></div>' +
        '<div class="modal-stat"><small>Estimasi penghasilan</small><strong>' + escapeHtml(formatGajiFull(rec.gajiMin, rec.gajiMax)) + '</strong></div>' +
      '</div>' +
      '<div class="modal-section">' +
        '<h3>Lokasi penempatan</h3>' +
        '<p class="modal-loc">' + escapeHtml(rec.lokasi) + '</p>' +
      '</div>' +
      '<div class="modal-section">' +
        '<h3>Kualifikasi pendidikan (' + rec.jurusan.length + ' jurusan, klik untuk filter)</h3>' +
        '<div class="modal-jur-list">' + jurButtons + '</div>' +
      '</div>' +
      (rec.deskripsi ? (
        '<div class="modal-section">' +
          '<h3>Deskripsi pekerjaan</h3>' +
          '<p class="modal-desc">' + escapeHtml(rec.deskripsi) + '</p>' +
        '</div>'
      ) : '') +
      '<div class="modal-section">' +
        '<h3>Persyaratan administrasi (' + rec.persyaratan.length + ')</h3>' +
        '<ol class="syarat-list">' + syaratRows + '</ol>' +
      '</div>' +
      '<div class="modal-actions">' +
        '<a class="btn btn-primary" href="https://sscasn.bkn.go.id" target="_blank" rel="noopener">Daftar di SSCASN</a>' +
        sourceBtn +
      '</div>';

    el('modalBody').querySelectorAll('button[data-pick-jurusan]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.jurusan = btn.dataset.pickJurusan;
        state.page = 1;
        closeDetailModal();
        syncFormControls();
        applyFilters();
      });
    });

    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    modal.querySelector('.modal-sheet').focus();
  }

  function closeDetailModal() {
    const modal = el('detailModal');
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = '';
    if (lastTrigger) {
      lastTrigger.focus();
      lastTrigger = null;
    }
  }

  function exportFilteredCsv() {
    if (!filtered.length) return;
    const headers = ['Pengadaan', 'Instansi', 'Jabatan', 'Kode', 'Jenis Formasi', 'Kebutuhan', 'Jenjang', 'Jurusan', 'Lokasi', 'Gaji Min', 'Gaji Max', 'Usia', 'Wajib TOEFL', 'Skor Min TOEFL', 'Wajib STR'];
    const csvCell = (val) => '"' + String(val ?? '').replace(/"/g, '""') + '"';
    const lines = [headers.map(csvCell).join(',')];

    filtered.forEach((r) => {
      lines.push([
        r.pengadaan, r.instansi, r.jabatan, r.kode, r.jenis, r.kebutuhan,
        r.jenjang.join(' | '), r.jurusan.join(' | '), r.lokasi,
        r.gajiMin, r.gajiMax, r.usia,
        r.hasToefl ? 'Ya' : 'Tidak', r.toeflMin || '', r.isStr ? 'Ya' : 'Tidak'
      ].map(csvCell).join(','));
    });

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = state.toeflMode === 'yes' ? 'formasi-cpns-2026-toefl.csv' : 'formasi-cpns-2026-filtered.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function resetAllFilters() {
    state.q = '';
    state.pengadaan = '';
    state.instansi = '';
    state.jurusan = '';
    state.jenjang = '';
    state.jenis = '';
    state.toeflMode = 'all';
    state.toeflMin = '';
    state.strOnly = '';
    state.sort = 'kuota_desc';
    state.page = 1;
    syncFormControls();
    applyFilters();
  }

  function bindEvents() {
    let debounceTimer = null;
    const onTextInput = (key, value) => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        state[key] = value;
        state.page = 1;
        applyFilters();
      }, 150);
    };

    el('q').addEventListener('input', (e) => onTextInput('q', e.target.value));
    el('fJurusan').addEventListener('input', (e) => { onTextInput('jurusan', e.target.value); syncFormControls(); });
    el('fPengadaan').addEventListener('change', (e) => { state.pengadaan = e.target.value; state.page = 1; syncFormControls(); applyFilters(); });
    el('fInstansi').addEventListener('change', (e) => { state.instansi = e.target.value; state.page = 1; syncFormControls(); applyFilters(); });
    el('fJenjang').addEventListener('change', (e) => { state.jenjang = e.target.value; state.page = 1; syncFormControls(); applyFilters(); });
    el('fJenis').addEventListener('change', (e) => { state.jenis = e.target.value; state.page = 1; syncFormControls(); applyFilters(); });
    el('fStr').addEventListener('change', (e) => { state.strOnly = e.target.value; state.page = 1; syncFormControls(); applyFilters(); });

    const setView = (mode) => {
      state.viewMode = mode;
      const isCard = mode === 'card';
      el('btnViewCard').classList.toggle('active', isCard);
      el('btnViewCard').setAttribute('aria-pressed', String(isCard));
      el('btnViewTable').classList.toggle('active', !isCard);
      el('btnViewTable').setAttribute('aria-pressed', String(!isCard));
      renderResults();
    };
    el('btnViewCard').addEventListener('click', () => setView('card'));
    el('btnViewTable').addEventListener('click', () => setView('table'));

    el('btnToggleAdv').addEventListener('click', () => {
      const panel = el('advFilters');
      const open = panel.hidden;
      panel.hidden = !open;
      el('btnToggleAdv').setAttribute('aria-expanded', String(open));
    });
    el('fToeflMin').addEventListener('change', (e) => {
      state.toeflMin = e.target.value;
      if (state.toeflMin !== '') state.toeflMode = 'yes';
      state.page = 1;
      syncFormControls();
      applyFilters();
    });
    el('fSort').addEventListener('change', (e) => { state.sort = e.target.value; state.page = 1; applyFilters(); });

    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.toeflMode = btn.dataset.toefl;
        if (state.toeflMode !== 'yes') state.toeflMin = '';
        state.page = 1;
        syncFormControls();
        applyFilters();
      });
    });

    el('btnReset').addEventListener('click', resetAllFilters);
    el('btnEmptyReset').addEventListener('click', resetAllFilters);
    el('btnShowAllToefl').addEventListener('click', () => {
      state.instansi = '';
      state.toeflMode = 'yes';
      state.toeflMin = '';
      state.strOnly = '';
      state.page = 1;
      syncFormControls();
      applyFilters();
      switchTab('formasi');
      el('hasil').scrollIntoView({ behavior: 'smooth' });
    });

    el('btnShowAllStr').addEventListener('click', () => {
      state.instansi = '';
      state.toeflMode = 'all';
      state.toeflMin = '';
      state.strOnly = 'yes';
      state.page = 1;
      syncFormControls();
      applyFilters();
      switchTab('formasi');
      el('hasil').scrollIntoView({ behavior: 'smooth' });
    });

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.jumpTab));
    });

    el('brandHome').addEventListener('click', (e) => {
      e.preventDefault();
      switchTab('formasi');
    });

    window.addEventListener('hashchange', () => {
      const h = window.location.hash.replace('#', '');
      if (TABS.includes(h)) switchTab(h, false);
    });

    el('btnExportCsv').addEventListener('click', exportFilteredCsv);
    el('btnReload').addEventListener('click', () => window.location.reload());

    el('btnCloseModal').addEventListener('click', closeDetailModal);
    el('detailModal').addEventListener('click', (e) => {
      if (e.target === el('detailModal')) closeDetailModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!el('detailModal').hidden) {
          closeDetailModal();
        } else if (document.activeElement === el('q')) {
          el('q').blur();
        }
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (document.activeElement && document.activeElement.tagName) || '';
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && el('detailModal').hidden) {
          e.preventDefault();
          if (activeTab !== 'formasi') switchTab('formasi');
          el('q').focus();
          el('q').select();
        }
      }
    });
  }

  function initApp() {
    if (!window.FORMASI_DATA || !Array.isArray(window.FORMASI_DATA.items)) {
      el('stateLoading').hidden = true;
      el('stateError').hidden = false;
      el('resultsMeta').textContent = 'Data tidak tersedia';
      el('btnReload').addEventListener('click', () => window.location.reload());
      return;
    }

    data = window.FORMASI_DATA;
    records = hydrateRecords(data);

    renderMetaAndStats();
    renderNewsTicker();
    populateSelects();
    renderToeflSummary();
    renderStrSummary();
    bindEvents();
    applyFilters();

    const initialHash = window.location.hash.replace('#', '');
    switchTab(TABS.includes(initialHash) ? initialHash : 'formasi', false);

    const detailId = new URLSearchParams(window.location.search).get('id');
    if (detailId) {
      const targetRec = records.find((r) => r.bknId === detailId);
      if (targetRec) openDetailModal(targetRec, null);
    }
  }

  function boot() {
    initTheme();
    initMobileMenu();
    initParallax();
    initCursorGlow();

    if (window.FORMASI_DATA && Array.isArray(window.FORMASI_DATA.items)) {
      initApp();
      return;
    }

    const script = document.createElement('script');
    script.src = 'data/formasi.js?v=' + Date.now();
    script.onload = initApp;
    script.onerror = () => {
      el('stateLoading').hidden = true;
      el('stateError').hidden = false;
      el('resultsMeta').textContent = 'Data tidak tersedia';
      el('btnReload').addEventListener('click', () => window.location.reload());
    };
    document.head.appendChild(script);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
