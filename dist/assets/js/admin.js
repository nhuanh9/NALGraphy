(function () {
  const {
    loadData, saveData, resetToDefaultFile, downloadJson, uploadImage,
    formatVND, escapeHtml, uid, mergeWithDefaults
  } = window.PhotoStore;

  const SESSION_KEY = 'mauphim_admin_session_v3';
  const state = {
    data: null,
    mode: 'static',
    session: null,           // { role: 'superadmin' | 'photographer', photographerId?: string, name: string }
    view: 'picker',          // 'picker' | 'workspace' | 'settings'
    selectedPhId: '',
    wsTab: 'bookings',       // 'bookings' | 'prices' | 'samples' | 'tones' | 'addons' | 'benefits' | 'profile'
    selectedAlbumId: '',     // '' = Tất cả | '__unassigned__' = Chưa phân album | albumId
    selectedToneAlbumId: '', // '' = Tất cả màu ảnh
    selectedSampleIds: new Set(),
    uploadProgress: null,    // { total, done, ok, fail, currentName, albumLabel, active }
    pricingSubTab: 'single', // 'single' | 'group'
    bookingStatusFilter: 'Tất cả',
    bookingMonthFilter: 'upcoming',
    bookingSearch: '',
    bookingViewMode: 'list', // 'list' | 'calendar'
    calendarYear: new Date().getFullYear(),
    calendarMonth: new Date().getMonth(),
    editing: null            // { type, id }
  };

  function isSuperAdmin() {
    return state.session && state.session.role === 'superadmin';
  }

  function activePh() {
    const id = isSuperAdmin() ? state.selectedPhId : state.session?.photographerId;
    return (state.data?.photographers || []).find((p) => p.id === id) || null;
  }

  function phItems(arr) {
    const ph = activePh();
    if (!ph || !Array.isArray(arr)) return [];
    return arr.filter((x) => x.photographerId === ph.id);
  }

  function showToast(msg, type = 'info') {
    const c = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateX(16px)';
      el.style.transition = 'all 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3000);
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function saveSession(session) {
    state.session = session;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function loadSession() {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (_) { return null; }
  }

  function statusClass(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('sắp kín') || s.includes('bận')) return 'busy';
    if (s.includes('nghỉ')) return 'paused';
    return '';
  }

  function bookingStatusMeta(status) {
    if (status === 'Chờ xác nhận') return { cls: 'pending', label: 'Chờ xác nhận' };
    if (status === 'Đã cọc') return { cls: 'deposited', label: 'Đã cọc' };
    if (status === 'Hoàn thành') return { cls: 'done', label: 'Hoàn thành' };
    if (status === 'Bận') return { cls: 'busy', label: 'Bận' };
    if (status === 'Hủy') return { cls: 'cancelled', label: 'Hủy' };
    return { cls: 'pending', label: status || 'Chờ xác nhận' };
  }

  function formatDateVN(iso) {
    if (!iso || !iso.includes('-')) return iso || 'Chưa chốt';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  function updateHeaderChrome() {
    const dot = document.getElementById('syncStatusDot');
    const isLocal = state.mode === 'server' || state.mode === 'cloud';
    dot.className = `admin-dot-status ${isLocal ? '' : 'static'}`;
    dot.title = isLocal ? 'Đang lưu trực tiếp data.json' : 'Chế độ Static (LocalStorage) — nhớ xuất data.json';

    const backBtn = document.getElementById('adminBackBtn');
    const settingsBtn = document.getElementById('studioSettingsBtn');
    const titleEl = document.getElementById('adminHeaderTitle');

    if (isSuperAdmin()) {
      settingsBtn.style.display = 'inline-flex';
      backBtn.style.display = state.view === 'picker' ? 'none' : 'inline-grid';
      if (state.view === 'picker') titleEl.textContent = 'Admin';
      else if (state.view === 'settings') titleEl.textContent = 'Cài đặt Studio';
      else titleEl.textContent = activePh()?.name || 'Admin';
    } else {
      settingsBtn.style.display = 'none';
      backBtn.style.display = 'none';
      titleEl.textContent = activePh()?.name || 'Thợ ảnh';
    }
  }

  async function persist(msg = 'Đã lưu!') {
    const res = await saveData(state.data);
    state.data = res.data;
    state.mode = res.mode;
    updateHeaderChrome();
    renderCurrentView();
    showToast(res.savedToServer ? `${msg} (data.json)` : msg, res.savedToServer ? 'success' : 'info');
  }

  function switchView(view, phId = '') {
    state.view = view;
    if (phId) state.selectedPhId = phId;
    if (view === 'picker') state.selectedPhId = '';

    document.getElementById('adminPickerView').style.display = view === 'picker' ? 'block' : 'none';
    document.getElementById('adminWorkspaceView').style.display = view === 'workspace' ? 'block' : 'none';
    document.getElementById('adminSettingsView').style.display = view === 'settings' ? 'block' : 'none';

    updateHeaderChrome();
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderCurrentView() {
    if (state.view === 'picker') renderPicker();
    else if (state.view === 'workspace') renderWorkspace();
    else if (state.view === 'settings') renderSettings();
    refreshIcons();
  }

  /* ===== VIEW 1: PHOTOGRAPHER PICKER (SUPER ADMIN HOME) ===== */
  function renderPicker() {
    const list = state.data.photographers || [];
    document.getElementById('pickerSubtitle').textContent =
      `${list.length} thợ ảnh · Chọn 1 thợ để quản lý lịch chụp, bảng giá, ảnh mẫu & phụ kiện`;

    const grid = document.getElementById('adminPhotographerGrid');
    grid.innerHTML = list.map((p) => {
      const cBook = (state.data.bookings || []).filter((x) => x.photographerId === p.id && x.status !== 'Hủy' && x.status !== 'Bận').length;
      const cSample = (state.data.samplePhotos || []).filter((x) => x.photographerId === p.id).length;
      const cTone = (state.data.colorTones || []).filter((x) => x.photographerId === p.id).length;
      const cPkg = (state.data.singlePackages || []).filter((x) => x.photographerId === p.id).length
        + (state.data.groupPackages || []).filter((x) => x.photographerId === p.id).length;
      const cAddon = (state.data.addons || []).filter((x) => x.photographerId === p.id).length;

      return `
        <div class="admin-ph-card">
          <div class="dir-card-head">
            <img class="dir-card-avatar" src="${escapeHtml(p.avatar || 'assets/images/hero_graduation.webp')}" alt="${escapeHtml(p.name)}" />
            <div style="min-width:0;flex:1;">
              <h2 class="dir-card-title">${escapeHtml(p.name)}</h2>
              <p class="dir-card-role">${escapeHtml(p.role || 'Photographer')}</p>
              <span class="status-badge ${statusClass(p.status)}">${escapeHtml(p.status || 'Đang nhận lịch')}</span>
            </div>
          </div>

          <div class="admin-ph-stats">
            <span class="tone-pill">${cBook} lịch</span>
            <span class="tone-pill neutral">${cPkg} gói</span>
            <span class="tone-pill neutral">${cSample} ảnh mẫu</span>
            <span class="tone-pill neutral">${cTone} màu</span>
            <span class="tone-pill neutral">${cAddon} phụ kiện</span>
          </div>

          <div class="admin-ph-actions">
            <button type="button" class="btn-primary" style="flex:1;padding:10px 14px;font-size:0.86rem;" data-open-ws="${escapeHtml(p.id)}">
              <span>Quản lý ${escapeHtml(p.name)}</span>
              <i data-lucide="arrow-right" width="15" height="15"></i>
            </button>
            <button type="button" class="btn-sm danger" data-del-ph="${escapeHtml(p.id)}" title="Xóa thợ ảnh" style="padding:10px;">
              <i data-lucide="trash-2" width="15" height="15"></i>
            </button>
          </div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('[data-open-ws]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.wsTab = 'bookings';
        state.selectedAlbumId = '';
        state.selectedToneAlbumId = '';
        state.selectedSampleIds.clear();
        state.bookingStatusFilter = 'Tất cả';
        state.bookingMonthFilter = 'upcoming';
        state.bookingSearch = '';
        state.bookingViewMode = 'list';
        switchView('workspace', btn.dataset.openWs);
      });
    });

    grid.querySelectorAll('[data-del-ph]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ph = (state.data.photographers || []).find((x) => x.id === btn.dataset.delPh);
        if (!ph || !confirm(`Xóa thợ "${ph.name}" khỏi danh sách?`)) return;
        state.data.photographers = state.data.photographers.filter((x) => x.id !== ph.id);
        await persist(`Đã xóa ${ph.name}`);
      });
    });
  }

  /* ===== VIEW 2: DEDICATED SINGLE-PHOTOGRAPHER WORKSPACE ===== */
  function renderWorkspace() {
    const ph = activePh();
    if (!ph) {
      if (isSuperAdmin()) switchView('picker');
      return;
    }

    document.getElementById('wsHeadCard').innerHTML = `
      <div class="ws-head-left">
        <img class="ws-avatar" src="${escapeHtml(ph.avatar || 'assets/images/hero_graduation.webp')}" alt="${escapeHtml(ph.name)}" />
        <div style="min-width:0;">
          <h2 style="margin:0;font-size:1.15rem;font-weight:800;">${escapeHtml(ph.name)}</h2>
          <p style="margin:2px 0 0;font-size:0.8rem;color:var(--text-muted);">${escapeHtml(ph.role || 'Photographer')}</p>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <select id="quickPhStatusSel" class="quick-status-select" aria-label="Trạng thái nhận lịch">
          ${['Đang nhận lịch', 'Sắp kín lịch', 'Tạm nghỉ'].map((st) => `<option value="${st}" ${ph.status === st ? 'selected' : ''}>${st}</option>`).join('')}
        </select>
        <a href="/?tho=${encodeURIComponent(ph.id)}" target="_blank" rel="noopener" class="btn-sm" style="text-decoration:none;">
          <i data-lucide="external-link" width="13" height="13"></i>
          <span>Link khách</span>
        </a>
      </div>
    `;

    document.getElementById('quickPhStatusSel').addEventListener('change', async (e) => {
      ph.status = e.target.value;
      await persist(`Trạng thái ${ph.name} → ${ph.status}`);
    });

    document.querySelectorAll('[data-ws-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.wsTab === state.wsTab);
    });

    const wrap = document.getElementById('wsTabContent');
    if (state.wsTab === 'bookings') renderWsBookings(wrap, ph);
    else if (state.wsTab === 'prices') renderWsPrices(wrap, ph);
    else if (state.wsTab === 'samples') renderWsSamples(wrap, ph);
    else if (state.wsTab === 'tones') renderWsTones(wrap, ph);
    else if (state.wsTab === 'addons') renderWsAddons(wrap, ph);
    else if (state.wsTab === 'benefits') renderWsBenefits(wrap, ph);
    else if (state.wsTab === 'profile') renderWsProfile(wrap, ph);
  }

  function renderCalendar(bookings) {
    const y = state.calendarYear;
    const m = state.calendarMonth;
    const first = new Date(y, m, 1);
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const startOffset = (first.getDay() + 6) % 7;
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const byDate = {};
    bookings.forEach((b) => {
      if (!b.date) return;
      (byDate[b.date] = byDate[b.date] || []).push(b);
    });

    let cells = '';
    for (let i = 0; i < startOffset; i++) cells += `<div class="calendar-cell empty"></div>`;
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const list = byDate[iso] || [];
      cells += `
        <div class="calendar-cell ${iso === todayStr ? 'today' : ''}">
          <div class="calendar-day-num">
            <span>${day}</span>
            <button type="button" class="cal-add-btn" data-cal-add="${iso}">+</button>
          </div>
          ${list.map((b) => `<button type="button" class="cal-event ${bookingStatusMeta(b.status).cls}" data-edit="${escapeHtml(b.id)}">${escapeHtml(b.customerName)}</button>`).join('')}
        </div>
      `;
    }

    return `
      <div class="admin-item-card" style="padding:14px;">
        <div class="calendar-header">
          <button type="button" class="btn-sm" id="calPrevBtn"><i data-lucide="chevron-left" width="14" height="14"></i></button>
          <strong style="font-size:1rem;">Tháng ${m + 1} / ${y}</strong>
          <button type="button" class="btn-sm" id="calNextBtn"><i data-lucide="chevron-right" width="14" height="14"></i></button>
        </div>
        <div class="calendar-grid">
          <div class="calendar-dow">T2</div><div class="calendar-dow">T3</div><div class="calendar-dow">T4</div>
          <div class="calendar-dow">T5</div><div class="calendar-dow">T6</div><div class="calendar-dow">T7</div><div class="calendar-dow">CN</div>
          ${cells}
        </div>
      </div>
    `;
  }

  function renderWsBookings(wrap, ph) {
    const all = phItems(state.data.bookings || []);
    const todayIso = new Date().toISOString().slice(0, 10);
    const months = [...new Set(all.map((b) => (b.date || '').slice(0, 7)).filter((m) => m.length === 7))].sort().reverse();
    const q = state.bookingSearch.trim().toLowerCase();

    const filtered = all.filter((b) => {
      if (state.bookingStatusFilter !== 'Tất cả' && b.status !== state.bookingStatusFilter) return false;
      if (state.bookingViewMode === 'list') {
        if (state.bookingMonthFilter === 'upcoming' && (b.date || '') < todayIso) return false;
        if (state.bookingMonthFilter !== 'all' && state.bookingMonthFilter !== 'upcoming' && (b.date || '').slice(0, 7) !== state.bookingMonthFilter) return false;
      }
      if (q && !`${b.customerName} ${b.phone} ${b.location} ${b.note}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const sorted = [...filtered].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')).slice(0, 80);

    wrap.innerHTML = `
      <div class="ws-section-head">
        <h2>Lịch chụp (${all.filter((b) => b.status !== 'Hủy' && b.status !== 'Bận').length})</h2>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn-sm" id="toggleCalBtn" style="${state.bookingViewMode === 'calendar' ? 'border-color:var(--pink);color:#ff9cb0;' : ''}">
            <i data-lucide="${state.bookingViewMode === 'calendar' ? 'list' : 'calendar-days'}" width="14" height="14"></i>
            <span>${state.bookingViewMode === 'calendar' ? 'Danh sách' : 'Lịch tháng'}</span>
          </button>
          <button type="button" class="btn-primary" id="addBtn" style="padding:8px 14px;font-size:0.84rem;">
            <i data-lucide="plus" width="15" height="15"></i>
            <span>Ghi lịch</span>
          </button>
        </div>
      </div>

      <div class="filter-scroll-wrap" style="margin-bottom:10px;">
        <div class="filter-bar" style="justify-content:flex-start;margin-bottom:0;">
          ${['Tất cả', 'Chờ xác nhận', 'Đã cọc', 'Hoàn thành', 'Bận', 'Hủy'].map((st) =>
            `<button type="button" class="filter-chip ${st === state.bookingStatusFilter ? 'active' : ''}" data-bstatus="${escapeHtml(st)}" style="padding:6px 12px;font-size:0.78rem;">${escapeHtml(st)}</button>`
          ).join('')}
        </div>
      </div>

      ${state.bookingViewMode === 'list' ? `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <input type="text" id="bookingSearchInput" value="${escapeHtml(state.bookingSearch)}" placeholder="Tìm trường, tên, SĐT..." style="flex:1;min-width:170px;padding:9px 12px;border-radius:12px;border:1px solid var(--border-strong);background:#0f0f13;color:#fff;font-family:inherit;font-size:0.86rem;" />
          <select id="bookingMonthSelect" style="padding:9px 10px;border-radius:12px;border:1px solid var(--border-strong);background:#0f0f13;color:#fff;font-family:inherit;font-size:0.84rem;">
            <option value="upcoming" ${state.bookingMonthFilter === 'upcoming' ? 'selected' : ''}>Sắp tới</option>
            <option value="all" ${state.bookingMonthFilter === 'all' ? 'selected' : ''}>Tất cả (${all.length})</option>
            ${months.map((ym) => { const [yy, mm] = ym.split('-'); return `<option value="${ym}" ${state.bookingMonthFilter === ym ? 'selected' : ''}>T${mm}/${yy}</option>`; }).join('')}
          </select>
        </div>
      ` : ''}

      ${state.bookingViewMode === 'calendar'
        ? renderCalendar(filtered)
        : (sorted.length
            ? `<div class="ws-card-grid">${sorted.map((b) => {
                const meta = bookingStatusMeta(b.status);
                return `
                  <div class="booking-card" style="padding:14px;">
                    <div class="booking-card-head">
                      <span class="booking-date-badge" style="font-size:0.78rem;">${formatDateVN(b.date)} · ${escapeHtml(b.timeSlot || '')}</span>
                      <span class="booking-status-pill ${meta.cls}">${escapeHtml(meta.label)}</span>
                    </div>
                    <h3 style="margin:0;font-size:1rem;">${escapeHtml(b.customerName || 'Khách hàng')}</h3>
                    <div style="font-size:0.82rem;color:var(--text-muted);display:flex;flex-wrap:wrap;gap:6px 12px;">
                      ${b.phone ? `<span>📞 <a href="tel:${escapeHtml(b.phone.replace(/\s+/g, ''))}" style="color:#ff9cb0;text-decoration:none;">${escapeHtml(b.phone)}</a></span>` : ''}
                      ${b.packageName ? `<span>${escapeHtml(b.packageName)}</span>` : ''}
                      ${b.total ? `<strong style="color:#fff;">${formatVND(b.total)}</strong>` : ''}
                    </div>
                    ${b.note ? `<div style="font-size:0.76rem;color:var(--text-subtle);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${escapeHtml(b.note)}</div>` : ''}
                    <div class="admin-item-actions" style="padding-top:10px;flex-wrap:wrap;">
                      <select class="quick-status-select" data-quick-status="${escapeHtml(b.id)}">
                        ${['Chờ xác nhận', 'Đã cọc', 'Hoàn thành', 'Bận', 'Hủy'].map((opt) => `<option value="${opt}" ${b.status === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                      </select>
                      <button type="button" class="btn-sm" data-edit="${escapeHtml(b.id)}"><i data-lucide="pencil" width="13" height="13"></i></button>
                      <button type="button" class="btn-sm danger" data-del="${escapeHtml(b.id)}"><i data-lucide="trash-2" width="13" height="13"></i></button>
                    </div>
                  </div>
                `;
              }).join('')}</div>`
            : `<div style="text-align:center;color:var(--text-muted);padding:32px;">Chưa có lịch chụp khớp bộ lọc.</div>`
          )
      }
    `;

    bindCrudButtons('bookings');
    document.getElementById('toggleCalBtn')?.addEventListener('click', () => {
      state.bookingViewMode = state.bookingViewMode === 'calendar' ? 'list' : 'calendar';
      renderWorkspace();
      refreshIcons();
    });
    wrap.querySelectorAll('[data-bstatus]').forEach((b) => {
      b.addEventListener('click', () => { state.bookingStatusFilter = b.dataset.bstatus; renderWorkspace(); refreshIcons(); });
    });
    document.getElementById('bookingMonthSelect')?.addEventListener('change', (e) => {
      state.bookingMonthFilter = e.target.value; renderWorkspace(); refreshIcons();
    });
    document.getElementById('bookingSearchInput')?.addEventListener('input', (e) => {
      state.bookingSearch = e.target.value;
      clearTimeout(window._wsSearchTimer);
      window._wsSearchTimer = setTimeout(() => {
        const pos = e.target.selectionStart;
        renderWorkspace();
        refreshIcons();
        const inp = document.getElementById('bookingSearchInput');
        if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (_) {} }
      }, 180);
    });
    document.getElementById('calPrevBtn')?.addEventListener('click', () => {
      if (state.calendarMonth === 0) { state.calendarMonth = 11; state.calendarYear -= 1; } else { state.calendarMonth -= 1; }
      renderWorkspace(); refreshIcons();
    });
    document.getElementById('calNextBtn')?.addEventListener('click', () => {
      if (state.calendarMonth === 11) { state.calendarMonth = 0; state.calendarYear += 1; } else { state.calendarMonth += 1; }
      renderWorkspace(); refreshIcons();
    });
    wrap.querySelectorAll('[data-cal-add]').forEach((b) => {
      b.addEventListener('click', () => openCrudModal('bookings', null, b.dataset.calAdd));
    });
    wrap.querySelectorAll('[data-quick-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const item = (state.data.bookings || []).find((x) => x.id === sel.dataset.quickStatus);
        if (!item) return;
        item.status = sel.value;
        if (sel.value === 'Hoàn thành') item.deposit = Number(item.total) || 0;
        await persist(`Đã đổi → ${sel.value}`);
      });
    });
  }

  function renderWsPrices(wrap, ph) {
    const singles = phItems(state.data.singlePackages || []);
    const groups = phItems(state.data.groupPackages || []);
    const type = state.pricingSubTab === 'single' ? 'single' : 'group';
    const list = type === 'single' ? singles : groups;

    wrap.innerHTML = `
      <div class="ws-section-head">
        <h2>Bảng giá ${escapeHtml(ph.name)}</h2>
        <button type="button" class="btn-primary" id="addBtn" style="padding:8px 14px;font-size:0.84rem;">
          <i data-lucide="plus" width="15" height="15"></i>
          <span>Thêm gói</span>
        </button>
      </div>
      <div class="pricing-toggle-wrap" style="margin-bottom:14px;">
        <div class="pricing-toggle">
          <button type="button" class="toggle-tab ${type === 'single' ? 'active' : ''}" data-psub="single">Đơn (${singles.length})</button>
          <button type="button" class="toggle-tab ${type === 'group' ? 'active' : ''}" data-psub="group">Nhóm (${groups.length})</button>
        </div>
      </div>
      <div class="ws-card-grid">
        ${list.length ? list.map((p) => `
          <div class="admin-item-card" style="padding:16px;">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
              <h3 style="margin:0;font-size:1.02rem;">${escapeHtml(p.name)}</h3>
              ${p.badge ? `<span class="tone-pill">${escapeHtml(p.badge)}</span>` : ''}
            </div>
            <div style="font-size:1.25rem;font-weight:800;color:#ff9cb0;">${formatVND(p.price)} <span style="font-size:0.78rem;color:var(--text-muted);font-weight:500;">${escapeHtml(p.priceUnit || '')} · ${escapeHtml(p.duration || '')}</span></div>
            <p style="margin:0;font-size:0.82rem;color:var(--text-muted);">${escapeHtml(p.target || '')}</p>
            <div class="admin-item-actions" style="padding-top:10px;">
              <button type="button" class="btn-sm" data-edit="${escapeHtml(p.id)}"><i data-lucide="pencil" width="13" height="13"></i> Sửa</button>
              <button type="button" class="btn-sm danger" data-del="${escapeHtml(p.id)}"><i data-lucide="trash-2" width="13" height="13"></i> Xóa</button>
            </div>
          </div>
        `).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:28px;">Chưa có gói nào.</div>`}
      </div>
    `;
    wrap.querySelectorAll('[data-psub]').forEach((b) => {
      b.addEventListener('click', () => { state.pricingSubTab = b.dataset.psub; renderWorkspace(); refreshIcons(); });
    });
    bindCrudButtons(type);
  }

  function renderWsSamples(wrap, ph) {
    if (!Array.isArray(state.data.albums)) state.data.albums = [];
    if (!Array.isArray(state.data.samplePhotos)) state.data.samplePhotos = [];
    const albums = phItems(state.data.albums);
    const validAlbumIds = new Set(albums.map((a) => a.id));
    const all = phItems(state.data.samplePhotos);
    const unassigned = all.filter((s) => !s.albumId || !validAlbumIds.has(s.albumId));

    if (
      state.selectedAlbumId &&
      state.selectedAlbumId !== '__unassigned__' &&
      !validAlbumIds.has(state.selectedAlbumId)
    ) {
      state.selectedAlbumId = '';
    }

    const isUnassignedView = state.selectedAlbumId === '__unassigned__';
    const currentAlbum = !isUnassignedView ? (albums.find((a) => a.id === state.selectedAlbumId) || null) : null;
    const list = isUnassignedView
      ? unassigned
      : (currentAlbum ? all.filter((s) => s.albumId === currentAlbum.id) : all);

    // Prune any stale selected IDs not in current visible list
    const visibleIds = new Set(list.map((s) => s.id));
    for (const sid of [...state.selectedSampleIds]) {
      if (!visibleIds.has(sid)) state.selectedSampleIds.delete(sid);
    }
    const selCount = state.selectedSampleIds.size;
    const allSelected = list.length > 0 && selCount === list.length;

    wrap.innerHTML = `
      <div class="ws-section-head">
        <h2>Ảnh mẫu (${list.length})</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${list.length ? `<button type="button" class="btn-sm" id="toggleSelectAllBtn">
            <i data-lucide="${allSelected ? 'square' : 'check-square'}" width="14" height="14"></i>
            <span>${allSelected ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}</span>
          </button>` : ''}
          <button type="button" class="btn-sm" id="addSampleUrlBtn">
            <i data-lucide="link" width="14" height="14"></i>
            <span>Dán URL</span>
          </button>
          <label class="btn-primary" style="padding:8px 14px;font-size:0.84rem;cursor:pointer;">
            <i data-lucide="upload" width="15" height="15"></i>
            <span>Upload${currentAlbum ? ` vào "${escapeHtml(currentAlbum.name)}"` : ' ảnh'}</span>
            <input type="file" id="multiSampleUpload" accept="image/*" multiple style="display:none;" />
          </label>
        </div>
      </div>

      <div class="album-bar">
        <button type="button" class="album-pill ${!state.selectedAlbumId ? 'active' : ''}" data-admin-album="">
          <span>Tất cả</span><span class="cnt">${all.length}</span>
        </button>
        <button type="button" class="album-pill warn-pill ${isUnassignedView ? 'active' : ''}" data-admin-album="__unassigned__">
          <span>Chưa phân album</span><span class="cnt">${unassigned.length}</span>
        </button>
        ${albums.map((a) => {
          const cnt = all.filter((s) => s.albumId === a.id).length;
          return `<button type="button" class="album-pill ${state.selectedAlbumId === a.id ? 'active' : ''}" data-admin-album="${escapeHtml(a.id)}">
            <span>${escapeHtml(a.name)}</span><span class="cnt">${cnt}</span>
          </button>`;
        }).join('')}
        <button type="button" class="album-pill add-pill" id="addAlbumBtn">
          <i data-lucide="folder-plus" width="14" height="14"></i>
          <span>Album mới</span>
        </button>
      </div>

      ${currentAlbum ? `
        <div class="album-active-tools">
          <span>Đang mở album: <strong style="color:#fff;">${escapeHtml(currentAlbum.name)}</strong> (${list.length} ảnh)</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn-sm" id="renameAlbumBtn"><i data-lucide="pencil" width="13" height="13"></i> Đổi tên</button>
            <button type="button" class="btn-sm danger" id="delAlbumBtn"><i data-lucide="trash-2" width="13" height="13"></i> Xóa album</button>
          </div>
        </div>
      ` : ''}

      ${state.uploadProgress ? (() => {
        const up = state.uploadProgress;
        const pct = up.total > 0 ? Math.round((up.done / up.total) * 100) : 0;
        return `
          <div class="upload-progress-card" id="uploadProgressCard">
            <div class="upload-progress-top">
              <span>${up.active ? `Đang tải ${up.done} / ${up.total} ảnh${escapeHtml(up.albumLabel)}...` : `Hoàn tất: ${up.ok} / ${up.total} ảnh${escapeHtml(up.albumLabel)}`}</span>
              <span style="color:#ff9cb0;">${pct}%</span>
            </div>
            <div class="upload-progress-track">
              <div class="upload-progress-fill" style="width:${pct}%"></div>
            </div>
            <div class="upload-progress-sub">
              <span class="ok">✓ Thành công: ${up.ok}</span>
              ${up.fail > 0 ? `<span class="err">✗ Lỗi: ${up.fail}</span>` : ''}
              ${up.currentName ? `<span>File: ${escapeHtml(up.currentName)}</span>` : ''}
            </div>
          </div>
        `;
      })() : ''}

      ${selCount > 0 ? `
        <div class="bulk-action-bar">
          <div>Đã tích chọn <strong style="color:#fff;">${selCount}</strong> ảnh</div>
          <div class="bulk-action-controls">
            <select id="bulkTargetAlbumSel" class="bulk-album-select" aria-label="Chọn album đích">
              <option value="">Bỏ khỏi album (Chưa phân album)</option>
              ${albums.map((a) => `<option value="${escapeHtml(a.id)}">→ ${escapeHtml(a.name)}</option>`).join('')}
            </select>
            <button type="button" class="btn-sm" id="bulkMoveBtn" style="border-color:var(--pink);color:#ff9cb0;">
              <i data-lucide="folder-input" width="14" height="14"></i>
              <span>Chuyển album</span>
            </button>
            <button type="button" class="btn-sm danger" id="bulkDeleteBtn">
              <i data-lucide="trash-2" width="14" height="14"></i>
              <span>Xóa (${selCount})</span>
            </button>
            <button type="button" class="btn-sm" id="bulkClearBtn">Bỏ chọn</button>
          </div>
        </div>
      ` : ''}

      ${list.length
        ? `<div class="masonry-grid">${list.map((s) => {
            const isSel = state.selectedSampleIds.has(s.id);
            return `
            <div class="masonry-item ${isSel ? 'is-selected' : ''}" data-toggle-card="${escapeHtml(s.id)}">
              <img src="${escapeHtml(s.image)}" alt="Ảnh mẫu" decoding="async" />
              <button type="button" class="masonry-check" data-check-sample="${escapeHtml(s.id)}" aria-label="${isSel ? 'Bỏ chọn ảnh' : 'Chọn ảnh'}">
                ${isSel ? '<i data-lucide="check" width="15" height="15"></i>' : ''}
              </button>
              ${albums.length ? `<button type="button" class="masonry-move-btn" data-move-sample="${escapeHtml(s.id)}" title="Chuyển album" aria-label="Chuyển album">
                <i data-lucide="folder-input" width="14" height="14"></i>
              </button>` : ''}
              <button type="button" class="masonry-del-btn" data-del-sample="${escapeHtml(s.id)}" title="Xóa ảnh" aria-label="Xóa ảnh">
                <i data-lucide="x" width="15" height="15"></i>
              </button>
            </div>
          `;
          }).join('')}</div>`
        : `<label style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:42px 20px;border:2px dashed var(--border-strong);border-radius:18px;color:var(--text-muted);cursor:pointer;text-align:center;">
             <i data-lucide="image-plus" width="28" height="28" style="color:var(--pink);"></i>
             <span style="font-weight:700;color:#fff;">${isUnassignedView ? 'Tất cả ảnh đã được gom vào album!' : `Upload ảnh mẫu${currentAlbum ? ` vào album "${escapeHtml(currentAlbum.name)}"` : ''}`}</span>
             <span style="font-size:0.8rem;">Không cần nhập text — tự giữ nguyên tỷ lệ ảnh</span>
             <input type="file" id="emptySampleUpload" accept="image/*" multiple style="display:none;" />
           </label>`
      }
    `;

    const toggleSampleId = (id) => {
      if (state.selectedSampleIds.has(id)) state.selectedSampleIds.delete(id);
      else state.selectedSampleIds.add(id);
      renderWorkspace();
      refreshIcons();
    };

    const handleMultiUpload = async (inputEl) => {
      const files = Array.from(inputEl?.files || []);
      if (!files.length) return;
      if (state.uploadProgress && state.uploadProgress.active) {
        showToast('Đang có lượt upload chạy, vui lòng đợi xong nhé!', 'info');
        return;
      }

      // Capture target photographer & album BEFORE any await so switching tabs/albums mid-upload never misplaces photos
      const targetPhId = ph.id;
      const targetAlbumId = currentAlbum ? currentAlbum.id : '';
      const targetAlbumLabel = currentAlbum ? ` vào album "${currentAlbum.name}"` : '';

      state.uploadProgress = {
        total: files.length,
        done: 0,
        ok: 0,
        fail: 0,
        currentName: '',
        albumLabel: targetAlbumLabel,
        active: true
      };
      renderWorkspace();
      refreshIcons();

      try {
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          state.uploadProgress.currentName = f.name;
          if (state.wsTab === 'samples') {
            renderWorkspace();
            refreshIcons();
          }

          try {
            const out = await uploadImage(f);
            if (!Array.isArray(state.data.samplePhotos)) state.data.samplePhotos = [];
            state.data.samplePhotos.push({
              id: uid('mau'),
              photographerId: targetPhId,
              albumId: targetAlbumId,
              image: out.url
            });
            state.uploadProgress.ok += 1;
            // Persist incrementally so previously uploaded photos are never lost if a later file fails
            const saveRes = await saveData(state.data);
            state.data = saveRes.data;
            state.mode = saveRes.mode;
          } catch (err) {
            state.uploadProgress.fail += 1;
            showToast(`Lỗi "${f.name}": ${err.message}`, 'error');
          } finally {
            state.uploadProgress.done += 1;
          }
        }
      } finally {
        if (inputEl) inputEl.value = '';
        if (state.uploadProgress) {
          state.uploadProgress.active = false;
          state.uploadProgress.currentName = '';
        }
        updateHeaderChrome();
        if (state.wsTab === 'samples') {
          renderWorkspace();
          refreshIcons();
        }
      }

      const { ok, fail, total } = state.uploadProgress || { ok: 0, fail: 0, total: files.length };
      if (ok > 0) {
        showToast(`Đã upload xong ${ok}/${total} ảnh${targetAlbumLabel}${fail ? ` (${fail} lỗi)` : ''}!`, fail ? 'info' : 'success');
      } else {
        showToast('Không thể upload ảnh. Vui lòng kiểm tra định dạng/kích thước hoặc mạng.', 'error');
      }
      setTimeout(() => {
        if (state.uploadProgress && !state.uploadProgress.active) {
          state.uploadProgress = null;
          if (state.wsTab === 'samples') {
            renderWorkspace();
            refreshIcons();
          }
        }
      }, 4500);
    };

    wrap.querySelectorAll('[data-admin-album]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedAlbumId = btn.dataset.adminAlbum;
        state.selectedSampleIds.clear();
        renderWorkspace();
        refreshIcons();
      });
    });

    document.getElementById('toggleSelectAllBtn')?.addEventListener('click', () => {
      if (allSelected) {
        state.selectedSampleIds.clear();
      } else {
        list.forEach((s) => state.selectedSampleIds.add(s.id));
      }
      renderWorkspace();
      refreshIcons();
    });

    document.getElementById('bulkClearBtn')?.addEventListener('click', () => {
      state.selectedSampleIds.clear();
      renderWorkspace();
      refreshIcons();
    });

    document.getElementById('bulkMoveBtn')?.addEventListener('click', async () => {
      const destId = document.getElementById('bulkTargetAlbumSel')?.value || '';
      const destAlbum = albums.find((a) => a.id === destId);
      const count = state.selectedSampleIds.size;
      if (!count) return;
      state.data.samplePhotos.forEach((s) => {
        if (state.selectedSampleIds.has(s.id)) s.albumId = destId;
      });
      state.selectedSampleIds.clear();
      await persist(destAlbum ? `Đã chuyển ${count} ảnh → "${destAlbum.name}"` : `Đã gỡ album cho ${count} ảnh`);
    });

    document.getElementById('bulkDeleteBtn')?.addEventListener('click', async () => {
      const count = state.selectedSampleIds.size;
      if (!count) return;
      if (!confirm(`Xóa vĩnh viễn ${count} ảnh đã chọn?`)) return;
      state.data.samplePhotos = state.data.samplePhotos.filter((s) => !state.selectedSampleIds.has(s.id));
      state.selectedSampleIds.clear();
      await persist(`Đã xóa ${count} ảnh`);
    });

    wrap.querySelectorAll('[data-check-sample]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSampleId(btn.dataset.checkSample);
      });
    });
    wrap.querySelectorAll('[data-toggle-card]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.masonry-del-btn, .masonry-move-btn, .masonry-check')) return;
        toggleSampleId(card.dataset.toggleCard);
      });
    });

    document.getElementById('addAlbumBtn')?.addEventListener('click', async () => {
      const name = prompt('Tên album mới (VD: Kỷ yếu, Áo dài, Picnic...):');
      if (!name || !name.trim()) return;
      const newAlb = { id: uid('alb'), photographerId: ph.id, name: name.trim() };
      state.data.albums.push(newAlb);
      state.selectedAlbumId = newAlb.id;
      state.selectedSampleIds.clear();
      await persist(`Đã tạo album "${newAlb.name}"`);
    });
    document.getElementById('renameAlbumBtn')?.addEventListener('click', async () => {
      if (!currentAlbum) return;
      const name = prompt('Đổi tên album:', currentAlbum.name);
      if (!name || !name.trim()) return;
      currentAlbum.name = name.trim();
      await persist('Đã đổi tên album');
    });
    document.getElementById('delAlbumBtn')?.addEventListener('click', async () => {
      if (!currentAlbum) return;
      if (!confirm(`Xóa album "${currentAlbum.name}"? (Ảnh bên trong vẫn được giữ lại ở mục Tất cả.)`)) return;
      state.data.samplePhotos.forEach((s) => { if (s.albumId === currentAlbum.id) s.albumId = ''; });
      state.data.albums = state.data.albums.filter((a) => a.id !== currentAlbum.id);
      state.selectedAlbumId = '';
      state.selectedSampleIds.clear();
      await persist('Đã xóa album');
    });
    document.getElementById('multiSampleUpload')?.addEventListener('change', (e) => handleMultiUpload(e.target));
    document.getElementById('emptySampleUpload')?.addEventListener('change', (e) => handleMultiUpload(e.target));
    document.getElementById('addSampleUrlBtn')?.addEventListener('click', async () => {
      const targetPhId = ph.id;
      const targetAlbumId = currentAlbum ? currentAlbum.id : '';
      const targetAlbumLabel = currentAlbum ? ` vào album "${currentAlbum.name}"` : '';
      const url = prompt(`Dán URL ảnh mẫu${targetAlbumLabel}:`);
      if (!url || !url.trim()) return;
      if (!Array.isArray(state.data.samplePhotos)) state.data.samplePhotos = [];
      state.data.samplePhotos.push({ id: uid('mau'), photographerId: targetPhId, albumId: targetAlbumId, image: url.trim() });
      await persist(`Đã thêm ảnh mẫu${targetAlbumLabel}`);
    });
    wrap.querySelectorAll('[data-move-sample]').forEach((btn) => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); openCrudModal('move-sample', btn.dataset.moveSample); });
    });
    wrap.querySelectorAll('[data-del-sample]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm('Xóa ảnh mẫu này?')) return;
        state.selectedSampleIds.delete(btn.dataset.delSample);
        state.data.samplePhotos = state.data.samplePhotos.filter((x) => x.id !== btn.dataset.delSample);
        await persist('Đã xóa ảnh');
      });
    });
  }

  function renderWsTones(wrap, ph) {
    if (!Array.isArray(state.data.toneAlbums)) state.data.toneAlbums = [];
    if (!Array.isArray(state.data.colorTones)) state.data.colorTones = [];
    const tAlbums = phItems(state.data.toneAlbums);
    const all = phItems(state.data.colorTones);
    if (state.selectedToneAlbumId && !tAlbums.some((a) => a.id === state.selectedToneAlbumId)) {
      state.selectedToneAlbumId = '';
    }
    const currentTAlbum = tAlbums.find((a) => a.id === state.selectedToneAlbumId) || null;
    const list = currentTAlbum ? all.filter((t) => t.albumId === currentTAlbum.id) : all;

    wrap.innerHTML = `
      <div class="ws-section-head">
        <h2>Màu ảnh Before / After (${list.length})</h2>
        <button type="button" class="btn-primary" id="addBtn" style="padding:8px 14px;font-size:0.84rem;">
          <i data-lucide="plus" width="15" height="15"></i>
          <span>Thêm màu${currentTAlbum ? ` vào "${escapeHtml(currentTAlbum.name)}"` : ''}</span>
        </button>
      </div>

      <div class="album-bar">
        <button type="button" class="album-pill ${!state.selectedToneAlbumId ? 'active' : ''}" data-admin-talbum="">
          <span>Tất cả</span><span class="cnt">${all.length}</span>
        </button>
        ${tAlbums.map((a) => {
          const cnt = all.filter((t) => t.albumId === a.id).length;
          return `<button type="button" class="album-pill ${state.selectedToneAlbumId === a.id ? 'active' : ''}" data-admin-talbum="${escapeHtml(a.id)}">
            <span>${escapeHtml(a.name)}</span><span class="cnt">${cnt}</span>
          </button>`;
        }).join('')}
        <button type="button" class="album-pill add-pill" id="addToneAlbumBtn">
          <i data-lucide="folder-plus" width="14" height="14"></i>
          <span>Album màu mới</span>
        </button>
      </div>

      ${currentTAlbum ? `
        <div class="album-active-tools">
          <span>Đang mở album màu: <strong style="color:#fff;">${escapeHtml(currentTAlbum.name)}</strong> (${list.length} màu)</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn-sm" id="renameToneAlbumBtn"><i data-lucide="pencil" width="13" height="13"></i> Đổi tên</button>
            <button type="button" class="btn-sm danger" id="delToneAlbumBtn"><i data-lucide="trash-2" width="13" height="13"></i> Xóa album</button>
          </div>
        </div>
      ` : ''}

      <div class="ws-photos-grid">
        ${list.length ? list.map((t) => `
          <div class="admin-item-card" style="padding:10px;gap:8px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:3px;border-radius:10px;overflow:hidden;">
              <img src="${escapeHtml(t.imageBefore || t.imageAfter)}" alt="Trước" style="width:100%;aspect-ratio:3/4;object-fit:cover;" />
              <img src="${escapeHtml(t.imageAfter)}" alt="Sau" style="width:100%;aspect-ratio:3/4;object-fit:cover;" />
            </div>
            <div style="font-size:0.86rem;font-weight:700;">${escapeHtml(t.name)}</div>
            <div style="display:flex;gap:6px;margin-top:auto;">
              <button type="button" class="btn-sm" style="flex:1;justify-content:center;" data-edit="${escapeHtml(t.id)}">Sửa</button>
              <button type="button" class="btn-sm danger" data-del="${escapeHtml(t.id)}"><i data-lucide="trash-2" width="13" height="13"></i></button>
            </div>
          </div>
        `).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:28px;">Album màu này chưa có tone nào.</div>`}
      </div>
    `;

    wrap.querySelectorAll('[data-admin-talbum]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedToneAlbumId = btn.dataset.adminTalbum;
        renderWorkspace();
        refreshIcons();
      });
    });
    document.getElementById('addToneAlbumBtn')?.addEventListener('click', async () => {
      const name = prompt('Tên album màu mới (VD: Film ấm, Trắng hồng, Night...):');
      if (!name || !name.trim()) return;
      const newAlb = { id: uid('talb'), photographerId: ph.id, name: name.trim() };
      state.data.toneAlbums.push(newAlb);
      state.selectedToneAlbumId = newAlb.id;
      await persist(`Đã tạo album màu "${newAlb.name}"`);
    });
    document.getElementById('renameToneAlbumBtn')?.addEventListener('click', async () => {
      if (!currentTAlbum) return;
      const name = prompt('Đổi tên album màu:', currentTAlbum.name);
      if (!name || !name.trim()) return;
      currentTAlbum.name = name.trim();
      await persist('Đã đổi tên album màu');
    });
    document.getElementById('delToneAlbumBtn')?.addEventListener('click', async () => {
      if (!currentTAlbum) return;
      if (!confirm(`Xóa album màu "${currentTAlbum.name}"? (Các tone bên trong vẫn giữ lại ở mục Tất cả.)`)) return;
      state.data.colorTones.forEach((t) => { if (t.albumId === currentTAlbum.id) t.albumId = ''; });
      state.data.toneAlbums = state.data.toneAlbums.filter((a) => a.id !== currentTAlbum.id);
      state.selectedToneAlbumId = '';
      await persist('Đã xóa album màu');
    });
    bindCrudButtons('tones');
  }

  function renderWsAddons(wrap) {
    const list = phItems(state.data.addons || []);
    wrap.innerHTML = `
      <div class="ws-section-head">
        <h2>Phụ kiện (${list.length})</h2>
        <button type="button" class="btn-primary" id="addBtn" style="padding:8px 14px;font-size:0.84rem;">
          <i data-lucide="plus" width="15" height="15"></i>
          <span>Thêm phụ kiện</span>
        </button>
      </div>
      <div class="ws-card-grid">
        ${list.length ? list.map((a) => `
          <div class="admin-item-card" style="padding:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <h3 style="margin:0;font-size:0.98rem;">${escapeHtml(a.name)}</h3>
              <strong style="color:#ff9cb0;white-space:nowrap;">+${formatVND(a.price)}</strong>
            </div>
            <p style="margin:0;font-size:0.82rem;color:var(--text-muted);">${escapeHtml(a.description || '')}</p>
            <div class="admin-item-actions" style="padding-top:10px;">
              <button type="button" class="btn-sm" data-edit="${escapeHtml(a.id)}"><i data-lucide="pencil" width="13" height="13"></i> Sửa</button>
              <button type="button" class="btn-sm danger" data-del="${escapeHtml(a.id)}"><i data-lucide="trash-2" width="13" height="13"></i> Xóa</button>
            </div>
          </div>
        `).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:28px;">Chưa có phụ kiện nào.</div>`}
      </div>
    `;
    bindCrudButtons('addons');
  }

  function renderWsBenefits(wrap) {
    const list = phItems(state.data.benefits || []);
    wrap.innerHTML = `
      <div class="ws-section-head">
        <h2>Quyền lợi (${list.length})</h2>
        <button type="button" class="btn-primary" id="addBtn" style="padding:8px 14px;font-size:0.84rem;">
          <i data-lucide="plus" width="15" height="15"></i>
          <span>Thêm quyền lợi</span>
        </button>
      </div>
      <div class="ws-card-grid">
        ${list.length ? list.map((b) => `
          <div class="admin-item-card" style="padding:14px;">
            <h3 style="margin:0;font-size:0.98rem;">${escapeHtml(b.title)}</h3>
            <p style="margin:0;font-size:0.82rem;color:var(--text-muted);">${escapeHtml(b.description || '')}</p>
            <div class="admin-item-actions" style="padding-top:10px;">
              <button type="button" class="btn-sm" data-edit="${escapeHtml(b.id)}"><i data-lucide="pencil" width="13" height="13"></i> Sửa</button>
              <button type="button" class="btn-sm danger" data-del="${escapeHtml(b.id)}"><i data-lucide="trash-2" width="13" height="13"></i> Xóa</button>
            </div>
          </div>
        `).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:28px;">Chưa có quyền lợi riêng.</div>`}
      </div>
    `;
    bindCrudButtons('benefits');
  }

  function renderWsProfile(wrap, ph) {
    wrap.innerHTML = `
      <form id="phProfileForm" class="admin-item-card" style="padding:18px;">
        <div class="form-grid">
          <div class="form-field"><label>Tên hiển thị *</label><input name="name" value="${escapeHtml(ph.name)}" required /></div>
          <div class="form-field"><label>Vai trò / Thế mạnh</label><input name="role" value="${escapeHtml(ph.role || '')}" /></div>
          <div class="form-field"><label>SĐT / Zalo</label><input name="phone" value="${escapeHtml(ph.phone || '')}" /></div>
          <div class="form-field"><label>Instagram</label><input name="instagram" value="${escapeHtml(ph.instagram || '')}" /></div>
          <div class="form-field full"><label>Chuyên môn (cách nhau dấu phẩy)</label><input name="specialty" value="${escapeHtml(ph.specialty || '')}" /></div>
          <div class="form-field full"><label>Giới thiệu ngắn</label><textarea name="bio" rows="2">${escapeHtml(ph.bio || '')}</textarea></div>
          <div class="form-field full">
            <label>Ảnh đại diện</label>
            <div style="display:flex;gap:8px;">
              <input name="avatar" id="profAvatarInput" value="${escapeHtml(ph.avatar || '')}" style="flex:1;" />
              <label class="btn-sm" style="cursor:pointer;">Upload<input type="file" id="profAvatarFile" accept="image/*" style="display:none;" /></label>
            </div>
          </div>
          ${isSuperAdmin() ? `
            <div class="form-field"><label>Username đăng nhập</label><input name="username" value="${escapeHtml(ph.username || '')}" /></div>
            <div class="form-field"><label>Mật khẩu</label><input name="password" value="${escapeHtml(ph.password || '')}" /></div>
          ` : `
            <div class="form-field full"><label>Đổi mật khẩu (bỏ trống nếu giữ nguyên)</label><input type="password" name="newPassword" placeholder="Mật khẩu mới..." /></div>
          `}
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:12px;">
          <button type="submit" class="btn-primary"><i data-lucide="save" width="16" height="16"></i><span>Lưu hồ sơ</span></button>
        </div>
      </form>
    `;

    document.getElementById('profAvatarFile').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const out = await uploadImage(f);
        document.getElementById('profAvatarInput').value = out.url;
        showToast(`Upload OK (${out.info})`, 'success');
      } catch (err) { showToast(err.message, 'error'); }
    });

    document.getElementById('phProfileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      ph.name = fd.get('name').trim();
      ph.role = fd.get('role').trim();
      ph.phone = fd.get('phone').trim();
      const digits = ph.phone.replace(/\D+/g, '');
      ph.zalo = digits;
      ph.zaloUrl = digits ? `https://zalo.me/${digits}` : '';
      ph.instagram = fd.get('instagram').trim();
      ph.specialty = fd.get('specialty').trim();
      ph.bio = fd.get('bio').trim();
      ph.avatar = fd.get('avatar').trim();
      if (isSuperAdmin()) {
        const u = String(fd.get('username') || '').trim().toLowerCase();
        if (u && u !== 'admin') ph.username = u;
        const p = String(fd.get('password') || '').trim();
        if (p) ph.password = p;
      } else {
        const np = String(fd.get('newPassword') || '').trim();
        if (np) ph.password = np;
        saveSession({ ...state.session, name: ph.name });
      }
      await persist('Đã lưu hồ sơ');
    });
  }

  /* ===== VIEW 3: COMPACT STUDIO SETTINGS (IMPORT/EXPORT/NAME) ===== */
  function renderSettings() {
    const c = state.data.contact || {};
    document.getElementById('settingsContent').innerHTML = `
      <div class="admin-item-card" style="padding:18px;margin-bottom:14px;">
        <h2 style="margin:0 0 12px;font-size:1.1rem;">Cài đặt chung</h2>
        <form id="studioSettingsForm" class="form-grid">
          <div class="form-field"><label>Tên Studio</label><input name="brandName" value="${escapeHtml(c.brandName || '')}" required /></div>
          <div class="form-field"><label>Ký hiệu logo</label><input name="brandShort" maxlength="3" value="${escapeHtml(c.brandShort || 'NL')}" /></div>
          <div class="form-field full" style="align-items:flex-end;">
            <button type="submit" class="btn-primary"><i data-lucide="save" width="15" height="15"></i><span>Lưu tên Studio</span></button>
          </div>
        </form>
      </div>
      <div class="admin-item-card" style="padding:18px;">
        <h2 style="margin:0 0 10px;font-size:1.1rem;">Sao lưu dữ liệu (data.json)</h2>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="btn-secondary" id="exportJsonBtn"><i data-lucide="download" width="15" height="15"></i><span>Xuất data.json</span></button>
          <label class="btn-secondary" style="cursor:pointer;">
            <i data-lucide="upload" width="15" height="15"></i><span>Nhập data.json</span>
            <input type="file" id="importJsonInput" accept=".json,application/json" style="display:none;" />
          </label>
          <button type="button" class="btn-sm danger" id="resetDefaultBtn">Khôi phục gốc</button>
        </div>
      </div>
    `;

    document.getElementById('studioSettingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      state.data.contact.brandName = fd.get('brandName').trim();
      state.data.contact.brandShort = fd.get('brandShort').trim() || 'NL';
      await persist('Đã lưu tên Studio');
    });
    document.getElementById('exportJsonBtn').addEventListener('click', () => {
      downloadJson(state.data, 'data.json');
      showToast('Đã tải data.json!', 'success');
    });
    document.getElementById('importJsonInput').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        state.data = mergeWithDefaults(JSON.parse(await f.text()));
        await persist('Đã nhập data.json');
      } catch (err) { showToast(err.message, 'error'); }
    });
    document.getElementById('resetDefaultBtn').addEventListener('click', async () => {
      if (!confirm('Xóa tạm LocalStorage và tải lại data.json gốc?')) return;
      const res = await resetToDefaultFile();
      state.data = res.data;
      state.mode = res.mode;
      showToast('Đã khôi phục!', 'success');
      switchView('picker');
    });
  }

  /* ===== SHARED CRUD MODAL (AUTO-SCOPED TO ACTIVE PHOTOGRAPHER) ===== */
  function listRef(type) {
    if (type === 'photographers') return state.data.photographers;
    if (type === 'bookings') return (state.data.bookings = state.data.bookings || []);
    if (type === 'samples') return (state.data.samplePhotos = state.data.samplePhotos || []);
    if (type === 'single') return state.data.singlePackages;
    if (type === 'group') return state.data.groupPackages;
    if (type === 'addons') return state.data.addons;
    if (type === 'benefits') return state.data.benefits;
    return state.data.colorTones;
  }

  function bindCrudButtons(type) {
    document.getElementById('addBtn')?.addEventListener('click', () => openCrudModal(type, null));
    document.querySelectorAll('[data-edit]').forEach((b) => {
      b.addEventListener('click', () => openCrudModal(type, b.dataset.edit));
    });
    document.querySelectorAll('[data-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        const arr = listRef(type);
        const item = arr.find((x) => x.id === b.dataset.del);
        if (!item) return;
        const label = item.customerName ? `lịch "${item.customerName}"` : `"${item.name || item.title}"`;
        if (!confirm(`Xóa ${label}?`)) return;
        const idx = arr.findIndex((x) => x.id === item.id);
        if (idx >= 0) arr.splice(idx, 1);
        await persist('Đã xóa');
      });
    });
  }

  function openCrudModal(type, id, presetDate = '') {
    state.editing = { type, id };
    const arr = listRef(type);
    const item = id ? arr.find((x) => x.id === id) : null;
    const fieldsEl = document.getElementById('crudFields');
    const titleEl = document.getElementById('crudModalTitle');

    if (type === 'photographers') {
      titleEl.textContent = 'Thêm thợ ảnh mới';
      fieldsEl.innerHTML = `
        <div class="form-field"><label>Tên thợ *</label><input name="name" required /></div>
        <div class="form-field"><label>Vai trò</label><input name="role" placeholder="VD: Portrait Photographer" /></div>
        <div class="form-field"><label>SĐT / Zalo</label><input name="phone" placeholder="09xx xxx xxx" /></div>
        <div class="form-field"><label>Chuyên môn</label><input name="specialty" placeholder="Kỷ yếu, Áo dài..." /></div>
        <div class="form-field"><label>Username *</label><input name="username" placeholder="vd: minh" required /></div>
        <div class="form-field"><label>Mật khẩu *</label><input name="password" value="123456" required /></div>
      `;
    } else if (type === 'bookings') {
      const todayIso = new Date().toISOString().slice(0, 10);
      titleEl.textContent = item ? 'Sửa lịch chụp' : `Ghi lịch cho ${activePh()?.name || ''}`;
      fieldsEl.innerHTML = `
        <div class="form-field"><label>Ngày chụp *</label><input type="date" name="date" value="${escapeHtml(item?.date || presetDate || todayIso)}" required /></div>
        <div class="form-field"><label>Khung giờ</label>
          <select name="timeSlot">
            ${['Sáng (07:30 – 11:30)', 'Chiều (13:30 – 17:30)', 'Tối (18:00 – 21:30)', 'Cả ngày (08:00 – 17:00)'].map((sl) => `<option value="${sl}" ${(item?.timeSlot || 'Chiều (13:30 – 17:30)') === sl ? 'selected' : ''}>${sl}</option>`).join('')}
          </select>
        </div>
        <div class="form-field"><label>Tên khách / Lớp *</label><input name="customerName" value="${escapeHtml(item?.customerName || '')}" required /></div>
        <div class="form-field"><label>SĐT</label><input name="phone" value="${escapeHtml(item?.phone || '')}" /></div>
        <div class="form-field"><label>Gói chụp</label><input name="packageName" value="${escapeHtml(item?.packageName || '')}" /></div>
        <div class="form-field"><label>Trạng thái</label>
          <select name="status">
            ${['Chờ xác nhận', 'Đã cọc', 'Hoàn thành', 'Bận', 'Hủy'].map((st) => `<option value="${st}" ${(item?.status || 'Đã cọc') === st ? 'selected' : ''}>${st}</option>`).join('')}
          </select>
        </div>
        <div class="form-field"><label>Tổng tiền (đ)</label><input type="number" name="total" min="0" step="1000" value="${escapeHtml(item?.total ?? 0)}" /></div>
        <div class="form-field"><label>Đã cọc (đ)</label><input type="number" name="deposit" min="0" step="1000" value="${escapeHtml(item?.deposit ?? 0)}" /></div>
        <div class="form-field full"><label>Ghi chú</label><textarea name="note" rows="2">${escapeHtml(item?.note || '')}</textarea></div>
      `;
    } else if (type === 'single' || type === 'group') {
      titleEl.textContent = item ? 'Sửa gói giá' : `Thêm gói ${type === 'single' ? 'Đơn' : 'Nhóm'}`;
      fieldsEl.innerHTML = `
        <div class="form-field full"><label>Tên gói *</label><input name="name" value="${escapeHtml(item?.name || '')}" required /></div>
        <div class="form-field"><label>Giá tiền (đ) *</label><input type="number" name="price" min="0" step="1000" value="${escapeHtml(item?.price ?? 890000)}" required /></div>
        <div class="form-field"><label>Đơn vị</label><input name="priceUnit" value="${escapeHtml(item?.priceUnit || '/ buổi')}" /></div>
        <div class="form-field"><label>Thời lượng</label><input name="duration" value="${escapeHtml(item?.duration || '2 giờ')}" /></div>
        <div class="form-field"><label>Nhãn</label><input name="badge" placeholder="Đề xuất..." value="${escapeHtml(item?.badge || '')}" /></div>
        <div class="form-field full"><label>Mô tả ngắn</label><input name="target" value="${escapeHtml(item?.target || '')}" /></div>
        <div class="form-field full"><label>Quyền lợi (mỗi dòng 1 ý)</label><textarea name="perks" rows="4">${escapeHtml((item?.perks || []).join('\n'))}</textarea></div>
      `;
    } else if (type === 'move-sample') {
      const sample = (state.data.samplePhotos || []).find((x) => x.id === id);
      const albums = phItems(state.data.albums || []);
      titleEl.textContent = 'Chuyển ảnh vào album';
      fieldsEl.innerHTML = `
        <div class="form-field full">
          <label>Chọn album</label>
          <select name="albumId">
            <option value="" ${!sample?.albumId ? 'selected' : ''}>Chưa phân album</option>
            ${albums.map((a) => `<option value="${escapeHtml(a.id)}" ${sample?.albumId === a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
          </select>
        </div>
      `;
    } else if (type === 'samples') {
      titleEl.textContent = item ? 'Sửa ảnh mẫu' : 'Thêm ảnh mẫu';
      fieldsEl.innerHTML = `
        <div class="form-field"><label>Tiêu đề / Concept *</label><input name="title" value="${escapeHtml(item?.title || '')}" placeholder="VD: Kỷ yếu sân trường nắng chiều" required /></div>
        <div class="form-field"><label>Danh mục</label><input name="category" value="${escapeHtml(item?.category || 'Chân dung')}" placeholder="Kỷ yếu, Áo dài, Chân dung, Sự kiện..." /></div>
        <div class="form-field full">
          <label>Ảnh mẫu *</label>
          <div style="display:flex;gap:8px;">
            <input name="image" id="modalSampleInput" value="${escapeHtml(item?.image || '')}" required style="flex:1;" />
            <label class="btn-sm" style="cursor:pointer;">Upload<input type="file" id="modalSampleFile" accept="image/*" style="display:none;" /></label>
          </div>
        </div>
        <div class="form-field full"><label>Ghi chú ngắn</label><input name="note" value="${escapeHtml(item?.note || '')}" placeholder="Địa điểm, trang phục, ánh sáng..." /></div>
      `;
      setTimeout(() => {
        document.getElementById('modalSampleFile')?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try { const out = await uploadImage(f); document.getElementById('modalSampleInput').value = out.url; showToast(`Upload OK (${out.info})`, 'success'); } catch (err) { showToast(err.message, 'error'); }
        });
      }, 20);
    } else if (type === 'tones') {
      const tAlbums = phItems(state.data.toneAlbums || []);
      const curAlbId = item ? (item.albumId || '') : (state.selectedToneAlbumId || '');
      titleEl.textContent = item ? 'Sửa màu ảnh' : 'Thêm màu ảnh (Before / After)';
      fieldsEl.innerHTML = `
        <div class="form-field"><label>Tên màu / ảnh *</label><input name="name" value="${escapeHtml(item?.name || '')}" required /></div>
        <div class="form-field">
          <label>Thuộc album màu</label>
          <select name="albumId">
            <option value="" ${!curAlbId ? 'selected' : ''}>Chưa phân album</option>
            ${tAlbums.map((a) => `<option value="${escapeHtml(a.id)}" ${curAlbId === a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field full"><label>Danh mục / Tag nhỏ</label><input name="category" value="${escapeHtml(item?.category || '')}" placeholder="VD: Film / Retro, Trắng hồng..." /></div>
        <div class="form-field full">
          <label>Ảnh sau chỉnh (After) *</label>
          <div style="display:flex;gap:8px;">
            <input name="imageAfter" id="modalAfterInput" value="${escapeHtml(item?.imageAfter || '')}" required style="flex:1;" />
            <label class="btn-sm" style="cursor:pointer;">Upload<input type="file" id="modalAfterFile" accept="image/*" style="display:none;" /></label>
          </div>
        </div>
        <div class="form-field full">
          <label>Ảnh gốc (Before — tùy chọn)</label>
          <div style="display:flex;gap:8px;">
            <input name="imageBefore" id="modalBeforeInput" value="${escapeHtml(item?.imageBefore || '')}" style="flex:1;" />
            <label class="btn-sm" style="cursor:pointer;">Upload<input type="file" id="modalBeforeFile" accept="image/*" style="display:none;" /></label>
          </div>
        </div>
        <div class="form-field full"><label>Mô tả ngắn</label><input name="shortDesc" value="${escapeHtml(item?.shortDesc || '')}" /></div>
      `;
      setTimeout(() => {
        document.getElementById('modalAfterFile')?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try { const out = await uploadImage(f); document.getElementById('modalAfterInput').value = out.url; showToast(`Upload OK (${out.info})`, 'success'); } catch (err) { showToast(err.message, 'error'); }
        });
        document.getElementById('modalBeforeFile')?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try { const out = await uploadImage(f); document.getElementById('modalBeforeInput').value = out.url; showToast(`Upload OK (${out.info})`, 'success'); } catch (err) { showToast(err.message, 'error'); }
        });
      }, 20);
    } else if (type === 'addons') {
      titleEl.textContent = item ? 'Sửa phụ kiện' : 'Thêm phụ kiện';
      fieldsEl.innerHTML = `
        <div class="form-field full"><label>Tên phụ kiện *</label><input name="name" value="${escapeHtml(item?.name || '')}" required /></div>
        <div class="form-field"><label>Giá tiền (đ) *</label><input type="number" name="price" min="0" step="1000" value="${escapeHtml(item?.price ?? 100000)}" required /></div>
        <div class="form-field"><label>Đơn vị</label><input name="priceUnit" value="${escapeHtml(item?.priceUnit || '/ buổi')}" /></div>
        <div class="form-field full"><label>Mô tả</label><textarea name="description" rows="2">${escapeHtml(item?.description || '')}</textarea></div>
      `;
    } else if (type === 'benefits') {
      titleEl.textContent = item ? 'Sửa quyền lợi' : 'Thêm quyền lợi';
      fieldsEl.innerHTML = `
        <div class="form-field full"><label>Tiêu đề *</label><input name="title" value="${escapeHtml(item?.title || '')}" required /></div>
        <div class="form-field full"><label>Mô tả *</label><textarea name="description" rows="3" required>${escapeHtml(item?.description || '')}</textarea></div>
      `;
    }

    document.getElementById('crudModal').classList.add('open');
    refreshIcons();
  }

  function closeCrudModal() {
    document.getElementById('crudModal').classList.remove('open');
    state.editing = null;
  }

  async function handleCrudSubmit(e) {
    e.preventDefault();
    if (!state.editing) return;
    const { type, id } = state.editing;
    const fd = new FormData(e.target);
    const arr = listRef(type);
    const phId = activePh()?.id || '';
    let rec;

    if (type === 'move-sample') {
      const sample = (state.data.samplePhotos || []).find((x) => x.id === id);
      if (sample) sample.albumId = String(fd.get('albumId') || '');
      closeCrudModal();
      await persist('Đã chuyển album');
      return;
    }

    if (type === 'photographers') {
      const uname = fd.get('username').trim().toLowerCase();
      if (uname === 'admin' || arr.some((p) => (p.username || '').toLowerCase() === uname)) {
        showToast('Username đã tồn tại hoặc không hợp lệ.', 'error');
        return;
      }
      const phone = fd.get('phone').trim();
      const digits = phone.replace(/\D+/g, '');
      rec = {
        id: uid('th'),
        name: fd.get('name').trim(),
        role: fd.get('role').trim() || 'Photographer',
        avatar: 'assets/images/hero_graduation.webp',
        specialty: fd.get('specialty').trim(),
        bio: '',
        experience: '',
        status: 'Đang nhận lịch',
        phone,
        zalo: digits,
        zaloUrl: digits ? `https://zalo.me/${digits}` : '',
        instagram: '',
        username: uname,
        password: fd.get('password').trim(),
        featured: false
      };
    } else if (type === 'bookings') {
      const old = id ? arr.find((x) => x.id === id) : null;
      rec = {
        id: id || uid('lich'),
        photographerId: phId,
        date: fd.get('date'),
        timeSlot: fd.get('timeSlot'),
        customerName: fd.get('customerName').trim(),
        phone: fd.get('phone').trim(),
        packageName: fd.get('packageName').trim(),
        toneName: old?.toneName || '',
        addonsText: old?.addonsText || '',
        people: old?.people || 1,
        location: old?.location || '',
        total: Number(fd.get('total')) || 0,
        deposit: Number(fd.get('deposit')) || 0,
        status: fd.get('status'),
        note: fd.get('note').trim(),
        source: old?.source || 'admin',
        createdAt: old?.createdAt || new Date().toISOString()
      };
    } else if (type === 'samples') {
      rec = {
        id: id || uid('mau'),
        photographerId: phId,
        title: fd.get('title').trim(),
        category: fd.get('category').trim() || 'Chân dung',
        image: fd.get('image').trim(),
        note: fd.get('note').trim()
      };
    } else if (type === 'single' || type === 'group') {
      const old = id ? arr.find((x) => x.id === id) : null;
      rec = {
        id: id || uid(type),
        photographerId: phId,
        name: fd.get('name').trim(),
        price: Number(fd.get('price')) || 0,
        priceUnit: fd.get('priceUnit').trim(),
        duration: fd.get('duration').trim(),
        badge: fd.get('badge').trim(),
        popular: old?.popular || Boolean(fd.get('badge').trim()),
        target: fd.get('target').trim(),
        perks: String(fd.get('perks') || '').split('\n').map((s) => s.trim()).filter(Boolean)
      };
    } else if (type === 'tones') {
      const after = fd.get('imageAfter').trim();
      const chosenAlbumId = String(fd.get('albumId') || '');
      const tAlbObj = (state.data.toneAlbums || []).find((a) => a.id === chosenAlbumId);
      rec = {
        id: id || uid('tone'),
        photographerId: phId,
        albumId: chosenAlbumId,
        name: fd.get('name').trim(),
        category: fd.get('category').trim() || tAlbObj?.name || 'Tone',
        badge: '',
        imageAfter: after,
        imageBefore: fd.get('imageBefore').trim() || after,
        shortDesc: fd.get('shortDesc').trim(),
        fullDesc: fd.get('shortDesc').trim(),
        cameraNote: ''
      };
    } else if (type === 'addons') {
      rec = {
        id: id || uid('add'),
        photographerId: phId,
        icon: 'sparkles',
        name: fd.get('name').trim(),
        price: Number(fd.get('price')) || 0,
        priceUnit: fd.get('priceUnit').trim(),
        category: 'Phụ kiện',
        description: fd.get('description').trim()
      };
    } else if (type === 'benefits') {
      rec = {
        id: id || uid('ben'),
        photographerId: phId,
        icon: 'check-circle-2',
        title: fd.get('title').trim(),
        description: fd.get('description').trim()
      };
    }

    if (id) {
      const idx = arr.findIndex((x) => x.id === id);
      if (idx >= 0) arr[idx] = rec;
    } else {
      arr.push(rec);
    }

    closeCrudModal();
    await persist(id ? 'Đã cập nhật' : 'Đã thêm mới');
  }

  async function enterDashboard() {
    document.getElementById('loginView').style.display = 'none';
    document.getElementById('dashboardView').style.display = 'flex';
    const res = await loadData();
    state.data = res.data;
    state.mode = res.mode;

    if (isSuperAdmin()) {
      switchView('picker');
    } else {
      if (!activePh()) {
        sessionStorage.removeItem(SESSION_KEY);
        document.getElementById('dashboardView').style.display = 'none';
        document.getElementById('loginView').style.display = 'grid';
        return;
      }
      state.wsTab = 'bookings';
      switchView('workspace', state.session.photographerId);
    }
  }

  function bindGlobal() {
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const u = document.getElementById('loginUser').value.trim().toLowerCase();
      const p = document.getElementById('loginPass').value;
      const err = document.getElementById('loginError');

      const res = await loadData();
      state.data = res.data;
      state.mode = res.mode;

      if (u === 'admin' && p === 'admin') {
        err.style.display = 'none';
        saveSession({ role: 'superadmin', name: 'Admin' });
        enterDashboard();
        return;
      }
      const matched = (state.data.photographers || []).find(
        (ph) => (ph.username || '').toLowerCase() === u && ph.password === p
      );
      if (matched) {
        err.style.display = 'none';
        saveSession({ role: 'photographer', photographerId: matched.id, name: matched.name });
        enterDashboard();
        return;
      }
      err.textContent = 'Sai tài khoản hoặc mật khẩu.';
      err.style.display = 'block';
    });

    document.getElementById('logoutBtn').addEventListener('click', () => {
      sessionStorage.removeItem(SESSION_KEY);
      state.session = null;
      state.selectedPhId = '';
      document.getElementById('dashboardView').style.display = 'none';
      document.getElementById('loginView').style.display = 'grid';
      document.getElementById('loginPass').value = '';
    });

    document.getElementById('adminBackBtn').addEventListener('click', () => switchView('picker'));
    document.getElementById('settingsBackBtn').addEventListener('click', () => switchView('picker'));
    document.getElementById('adminBrandLink').addEventListener('click', (e) => {
      e.preventDefault();
      if (isSuperAdmin()) switchView('picker');
    });
    document.getElementById('studioSettingsBtn').addEventListener('click', () => switchView('settings'));
    document.getElementById('addPhotographerTopBtn').addEventListener('click', () => openCrudModal('photographers', null));

    document.querySelectorAll('[data-ws-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.wsTab = btn.dataset.wsTab;
        renderWorkspace();
        refreshIcons();
      });
    });

    document.getElementById('closeCrudModal').addEventListener('click', closeCrudModal);
    document.getElementById('cancelCrudBtn').addEventListener('click', closeCrudModal);
    document.getElementById('crudForm').addEventListener('submit', handleCrudSubmit);
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindGlobal();
    refreshIcons();
    const saved = loadSession();
    if (saved) {
      state.session = saved;
      enterDashboard();
    }
  });
})();
