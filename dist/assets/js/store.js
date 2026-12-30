/**
 * Shared Data Store for NAL
 * Supports:
 *  1. Local Flask backend (/api/data, /api/upload) -> writes directly to data.json
 *  2. Static Free Hosting (Cloudflare Pages / Netlify / Vercel / GitHub Pages) -> data.json + localStorage
 *  3. Optional Cloud Sync stub (Supabase Free Tier / Firebase Firestore Free Tier)
 */
(function (window) {
  const STORAGE_KEY = 'mauphim_portfolio_data_v1';
  const META_KEY = 'mauphim_portfolio_meta_v1';

  const DEFAULT_DATA = {
    version: '1.0.0',
    updatedAt: '2026-12-30T13:15:00+07:00',
    contact: {
      brandName: 'NAL',
      brandShort: 'NL',
      photographerName: 'Minh Khôi',
      tagline: 'Kỷ yếu · Chân dung · Sự kiện — Bắt trọn năng lượng Gen Z',
      heroBadge: 'Nhận lịch mùa Kỷ Yếu & Chân Dung 2027',
      heroTitle: 'Bắt trọn thanh xuân',
      heroHighlight: 'Đúng chất màu của bạn',
      heroSubtitle: 'Không dập khuôn kiểu tạo dáng cứng nhắc. Chúng mình giữ nguyên nét tự nhiên, làn da có texture thật và blend những tone màu phim hiện đại chuẩn gu giới trẻ Việt.',
      heroImage: 'assets/images/hero_graduation.webp',
      heroStatShots: '450+',
      heroStatShotsLabel: 'Bộ ảnh đã giao',
      heroStatRating: '4.9/5',
      heroStatRatingLabel: 'Khách hàng hài lòng',
      heroStatTurnaround: '24h',
      heroStatTurnaroundLabel: 'Trả ảnh gốc cực nhanh',
      hotline: '0988 234 567',
      zalo: '0988234567',
      zaloUrl: 'https://zalo.me/0988234567',
      facebook: 'https://facebook.com/mauphimstudio',
      instagram: 'https://instagram.com/mauphim.studio',
      email: 'booking@mauphimstudio.vn',
      location: 'Hà Nội · TP.HCM · Nhận đi tỉnh',
      workingHours: '06:00 – 22:00 (cả T7 & CN)',
      footerNote: 'Đặt lịch trước 7–14 ngày để giữ slot giờ đẹp và ưu đãi phụ kiện miễn phí.'
    },
    photographers: [],
    albums: [],
    toneAlbums: [],
    samplePhotos: [],
    colorTones: [],
    benefits: [],
    singlePackages: [],
    groupPackages: [],
    addons: [],
    bookings: [],
    cloudSync: {
      enabled: false,
      provider: 'supabase',
      endpoint: '',
      apiKey: '',
      tableName: 'portfolio_state'
    }
  };

  function safeParse(str) {
    try { return JSON.parse(str); } catch (_) { return null; }
  }

  function formatVND(num) {
    const n = Number(num) || 0;
    return n.toLocaleString('vi-VN') + 'đ';
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function mergeWithDefaults(raw) {
    if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_DATA);
    return {
      version: raw.version || DEFAULT_DATA.version,
      updatedAt: raw.updatedAt || new Date().toISOString(),
      contact: { ...DEFAULT_DATA.contact, ...(raw.contact || {}) },
      photographers: Array.isArray(raw.photographers) ? raw.photographers : [],
      albums: Array.isArray(raw.albums) ? raw.albums : [],
      toneAlbums: Array.isArray(raw.toneAlbums) ? raw.toneAlbums : [],
      samplePhotos: Array.isArray(raw.samplePhotos) ? raw.samplePhotos : [],
      colorTones: Array.isArray(raw.colorTones) ? raw.colorTones : [],
      benefits: Array.isArray(raw.benefits) ? raw.benefits : [],
      singlePackages: Array.isArray(raw.singlePackages) ? raw.singlePackages : [],
      groupPackages: Array.isArray(raw.groupPackages) ? raw.groupPackages : [],
      addons: Array.isArray(raw.addons) ? raw.addons : [],
      bookings: Array.isArray(raw.bookings) ? raw.bookings : [],
      cloudSync: { ...DEFAULT_DATA.cloudSync, ...(raw.cloudSync || {}) }
    };
  }

  function readLocalStorage() {
    return safeParse(localStorage.getItem(STORAGE_KEY));
  }

  function writeLocalStorage(data, source = 'local') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      localStorage.setItem(META_KEY, JSON.stringify({
        savedAt: Date.now(),
        updatedAt: data.updatedAt || new Date().toISOString(),
        source
      }));
    } catch (err) {
      // Ignore QuotaExceededError so server-side data.json saves still succeed cleanly
      console.warn('LocalStorage quota skipped:', err?.message || err);
    }
  }

  let _serverCache = null;
  async function detectServer(forceRefresh = false) {
    if (!forceRefresh && _serverCache === true) return true;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch('/api/health', { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        _serverCache = Boolean(json && json.status === 'ok');
        return _serverCache;
      }
    } catch (_) {}
    return false;
  }

  async function fetchCloudData(cloudSync) {
    if (!cloudSync || !cloudSync.enabled || !cloudSync.endpoint) return null;
    try {
      if (cloudSync.provider === 'supabase') {
        const url = `${cloudSync.endpoint.replace(/\/$/, '')}/rest/v1/${cloudSync.tableName || 'portfolio_state'}?id=eq.main&select=payload`;
        const res = await fetch(url, {
          headers: {
            apikey: cloudSync.apiKey || '',
            Authorization: `Bearer ${cloudSync.apiKey || ''}`
          }
        });
        if (res.ok) {
          const rows = await res.json();
          if (rows && rows[0] && rows[0].payload) return rows[0].payload;
        }
      } else if (cloudSync.provider === 'firebase') {
        const res = await fetch(cloudSync.endpoint, { cache: 'no-store' });
        if (res.ok) {
          const doc = await res.json();
          if (doc && doc.fields && doc.fields.payload && doc.fields.payload.stringValue) {
            return safeParse(doc.fields.payload.stringValue);
          }
        }
      }
    } catch (_) {}
    return null;
  }

  async function saveCloudData(data) {
    const cs = data.cloudSync;
    if (!cs || !cs.enabled || !cs.endpoint) return false;
    try {
      if (cs.provider === 'supabase') {
        const url = `${cs.endpoint.replace(/\/$/, '')}/rest/v1/${cs.tableName || 'portfolio_state'}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: cs.apiKey || '',
            Authorization: `Bearer ${cs.apiKey || ''}`,
            Prefer: 'resolution=merge-duplicates'
          },
          body: JSON.stringify({ id: 'main', payload: data })
        });
        return res.ok;
      }
      if (cs.provider === 'firebase') {
        const res = await fetch(cs.endpoint, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields: { payload: { stringValue: JSON.stringify(data) } } })
        });
        return res.ok;
      }
    } catch (_) {}
    return false;
  }

  async function loadData() {
    const hasServer = await detectServer();

    if (hasServer) {
      try {
        const res = await fetch(`/api/data?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const remote = mergeWithDefaults(await res.json());
          writeLocalStorage(remote, 'server');
          return { data: remote, mode: 'server' };
        }
      } catch (_) {}
    }

    // Static hosting path: compare deployed data.json against localStorage
    let deployed = null;
    try {
      const basePrefix = window.location.pathname.includes('/admin/') ? '../' : './';
      const res = await fetch(`${basePrefix}data.json?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) deployed = mergeWithDefaults(await res.json());
    } catch (_) {}

    const local = readLocalStorage();
    const meta = safeParse(localStorage.getItem(META_KEY)) || {};

    if (deployed && deployed.cloudSync && deployed.cloudSync.enabled) {
      const cloud = await fetchCloudData(deployed.cloudSync);
      if (cloud) {
        const mergedCloud = mergeWithDefaults(cloud);
        writeLocalStorage(mergedCloud, 'cloud');
        return { data: mergedCloud, mode: 'cloud' };
      }
    }

    if (local && deployed) {
      const localTime = Date.parse(local.updatedAt || '') || 0;
      const deployedTime = Date.parse(deployed.updatedAt || '') || 0;
      if (meta.source === 'local-edit' && localTime >= deployedTime) {
        return { data: mergeWithDefaults(local), mode: 'static-local' };
      }
      writeLocalStorage(deployed, 'deployed');
      return { data: deployed, mode: 'static' };
    }

    if (local) return { data: mergeWithDefaults(local), mode: 'static-local' };
    if (deployed) return { data: deployed, mode: 'static' };
    return { data: structuredClone(DEFAULT_DATA), mode: 'fallback' };
  }

  async function saveData(data) {
    const clean = mergeWithDefaults({
      ...data,
      updatedAt: new Date().toISOString()
    });

    const hasServer = await detectServer();
    let savedToServer = false;
    let savedToCloud = false;

    if (hasServer) {
      try {
        const res = await fetch('/api/data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(clean)
        });
        if (res.ok) {
          const out = await res.json();
          if (out && out.updatedAt) clean.updatedAt = out.updatedAt;
          savedToServer = true;
        }
      } catch (_) {}
    }

    if (clean.cloudSync && clean.cloudSync.enabled) {
      savedToCloud = await saveCloudData(clean);
    }

    writeLocalStorage(clean, savedToServer ? 'server' : 'local-edit');

    return {
      ok: true,
      data: clean,
      savedToServer,
      savedToCloud,
      mode: savedToServer ? 'server' : (savedToCloud ? 'cloud' : 'static-local')
    };
  }

  async function resetToDefaultFile() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(META_KEY);
    return loadData();
  }

  function downloadJson(data, filename = 'data.json') {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function resizeImageClientSide(file, maxEdge = 1280, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('File không phải ảnh hợp lệ.'));
        img.onload = () => {
          let { width, height } = img;
          if (Math.max(width, height) > maxEdge) {
            const ratio = maxEdge / Math.max(width, height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/webp', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function uploadImage(file) {
    const hasServer = await detectServer();
    if (hasServer) {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const rawText = await res.text();
      let out = null;
      try { out = JSON.parse(rawText); } catch (_) {}
      if (!res.ok) {
        const errMsg = (out && out.error) || (res.status === 413 ? 'Ảnh quá nặng (tối đa 50 MB).' : `Lỗi server HTTP ${res.status}`);
        throw new Error(errMsg);
      }
      if (!out || !out.url) throw new Error('Server không trả về đường dẫn ảnh.');
      return { url: out.url, mode: 'server', info: `${out.sizeKB} KB${out.optimized ? ' (đã tối ưu WebP)' : ''}` };
    }
    const dataUrl = await resizeImageClientSide(file, 1100, 0.78);
    return { url: dataUrl, mode: 'local', info: 'Đã nén WebP cục bộ (LocalStorage)' };
  }

  async function addBooking(entry) {
    const cleanEntry = {
      id: entry.id || uid('lich'),
      photographerId: entry.photographerId || '',
      date: entry.date || '',
      timeSlot: entry.timeSlot || 'Chưa chốt giờ',
      customerName: entry.customerName || '',
      phone: entry.phone || '',
      packageName: entry.packageName || '',
      toneName: entry.toneName || '',
      addonsText: entry.addonsText || '',
      people: Number(entry.people) || 1,
      location: entry.location || '',
      total: Number(entry.total) || 0,
      deposit: Number(entry.deposit) || 0,
      status: entry.status || 'Chờ xác nhận',
      note: entry.note || '',
      source: entry.source || 'web',
      createdAt: new Date().toISOString()
    };

    const hasServer = await detectServer();
    if (hasServer) {
      try {
        const res = await fetch('/api/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cleanEntry)
        });
        if (res.ok) {
          const out = await res.json();
          return { ok: true, booking: out.booking, savedToServer: true };
        }
      } catch (_) {}
    }

    const current = readLocalStorage() || structuredClone(DEFAULT_DATA);
    current.bookings = Array.isArray(current.bookings) ? current.bookings : [];
    current.bookings.unshift(cleanEntry);
    current.updatedAt = new Date().toISOString();
    writeLocalStorage(current, 'local-edit');
    return { ok: true, booking: cleanEntry, savedToServer: false };
  }

  function classifySlot(timeSlot) {
    const s = String(timeSlot || '').toLowerCase();
    if (s.includes('cả ngày') || s.includes('full')) return 'all';
    if (s.includes('sáng') || s.includes('07:') || s.includes('08:') || s.includes('09:') || s.includes('10:')) {
      if (s.includes('chiều') || s.includes('15:') || s.includes('16:') || s.includes('17:')) return 'all';
      return 'morning';
    }
    if (s.includes('chiều') || s.includes('13:') || s.includes('14:') || s.includes('15:') || s.includes('16:')) return 'afternoon';
    if (s.includes('tối') || s.includes('18:') || s.includes('19:') || s.includes('20:')) return 'evening';
    return 'all';
  }

  async function loadAvailability(fallbackBookings = []) {
    const hasServer = await detectServer();
    if (hasServer) {
      try {
        const res = await fetch(`/api/availability?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.availability)) return json.availability;
        }
      } catch (_) {}
    }
    return (fallbackBookings || [])
      .filter((b) => b.status !== 'Hủy' && b.date)
      .map((b) => ({
        photographerId: b.photographerId || '',
        date: b.date,
        slot: classifySlot(b.timeSlot)
      }));
  }

  window.PhotoStore = {
    loadData,
    loadAvailability,
    classifySlot,
    saveData,
    addBooking,
    detectServer,
    resetToDefaultFile,
    downloadJson,
    uploadImage,
    formatVND,
    escapeHtml,
    uid,
    mergeWithDefaults
  };
})(window);
