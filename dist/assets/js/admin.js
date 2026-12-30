(function () {
  const {
    loadData, saveData, resetToDefaultFile, downloadJson, uploadImage,
    formatVND, escapeHtml, uid, mergeWithDefaults
  } = window.PhotoStore;

  const SESSION_KEY = 'mauphim_admin_session_v2';
  const state = {
    data: null,
    mode: 'static',
    activeTab: 'photographers',
    scopePhotographerId: '', // For superadmin: '' = all, else filters & auto-assigns to that photographer
    bookingStatusFilter: 'Tất cả',
    bookingMonthFilter: 'upcoming', // 'upcoming' | 'all' | 'YYYY-MM'
    bookingSearch: '',
    bookingViewMode: 'list', // 'list' | 'calendar'
    calendarYear: new Date().getFullYear(),
    calendarMonth: new Date().getMonth(), // 0-11
    session: null,           // { role: 'superadmin' | 'photographer', photographerId?: string, name: string }
    editing: null            // { type, id, presetDate? }
  };

  function isSuperAdmin() {
    return state.session && state.session.role === 'superadmin';
  }

  function currentPhotographer() {
    if (!state.session || state.session.role !== 'photographer') return null;
    return (state.data.photographers || []).find((p) => p.id === state.session.photographerId) || null;
  }

  function activeScopeId() {
    if (!isSuperAdmin()) return currentPhotographer()?.id || '';
    return state.scopePhotographerId || '';
  }

  function getPhotographerName(id) {
    if (!id) return 'Toàn Studio';
    const ph = (state.data.photographers || []).find((p) => p.id === id);
    return ph ? ph.name : 'Toàn Studio';
  }

  function scopedItems(arr) {
    const scope = activeScopeId();
    if (!Array.isArray(arr)) return [];
    if (!scope) return arr;
    return arr.filter((x) => x.photographerId === scope);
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
    }, 3400);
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
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function statusClass(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('sắp kín') || s.includes('bận')) return 'busy';
    if (s.includes('nghỉ')) return 'paused';
    return '';
  }

  function updateStatusPill() {
    const pill = document.getElementById('syncStatusPill');
    if (state.mode === 'server') {
      pill.className = 'admin-status-pill';
      pill.textContent = '● Server Local: Tự động lưu data.json';
    } else if (state.mode === 'cloud') {
      pill.className = 'admin-status-pill';
      pill.textContent = '● Cloud Sync đang bật';
    } else {
      pill.className = 'admin-status-pill static';
      pill.textContent = '● Chế độ Static (LocalStorage) — nhớ Xuất data.json';
    }

    const chip = document.getElementById('sessionRoleChip');
    if (isSuperAdmin()) {
      chip.textContent = '👑 Admin chính (Toàn quyền)';
    } else {
      const ph = currentPhotographer();
      chip.textContent = `📸 Thợ ảnh: ${ph ? ph.name : state.session?.name || ''}`;
    }

    const importLbl = document.getElementById('importJsonLabel');
    if (importLbl) importLbl.style.display = isSuperAdmin() ? 'inline-flex' : 'none';
  }

  async function persist(toastMsg = 'Đã lưu thay đổi!') {
    const res = await saveData(state.data);
    state.data = res.data;
    state.mode = res.mode;
    updateStatusPill();
    renderScopeBar();
    renderKPIs();
    renderTabs();
    renderActiveTab();
    if (res.savedToServer) {
      showToast(`${toastMsg} (Đã ghi vào data.json)`, 'success');
    } else if (res.savedToCloud) {
      showToast(`${toastMsg} (Đã đồng bộ Cloud)`, 'success');
    } else {
      showToast(`${toastMsg} (Lưu LocalStorage — bấm Xuất data.json khi deploy)`, 'info');
    }
  }

  function renderScopeBar() {
    const wrap = document.getElementById('adminScopeBarWrap');
    if (!wrap) return;

    if (!isSuperAdmin()) {
      wrap.innerHTML = '';
      return;
    }

    const photographers = state.data.photographers || [];
    const current = photographers.find((p) => p.id === state.scopePhotographerId);

    wrap.innerHTML = `
      <div class="admin-scope-bar">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <i data-lucide="users" width="18" height="18" style="color:var(--pink);"></i>
          <div>
            <div style="font-size:0.9rem;font-weight:700;">Đang cấu hình cho: <span style="color:#ff9cb0;">${current ? escapeHtml(current.name) : 'Tất cả thợ ảnh (Toàn Studio)'}</span></div>
            <div style="font-size:0.78rem;color:var(--text-muted);">Chọn 1 thợ ảnh để xem và sửa riêng <strong>màu ảnh, gói giá, phụ kiện và quyền lợi</strong> của thợ đó.</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <select class="admin-scope-select" id="adminScopeSelect" aria-label="Chọn thợ ảnh để cấu hình">
            <option value="">-- Tất cả thợ ảnh (Toàn Studio) --</option>
            ${photographers.map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === state.scopePhotographerId ? 'selected' : ''}>📸 ${escapeHtml(p.name)} (${escapeHtml(p.status || 'Đang nhận lịch')})</option>`).join('')}
          </select>
          ${current ? `<button type="button" class="btn-sm" id="clearScopeBtn">Xem tất cả</button>` : ''}
        </div>
      </div>
    `;

    document.getElementById('adminScopeSelect')?.addEventListener('change', (e) => {
      state.scopePhotographerId = e.target.value;
      renderScopeBar();
      renderKPIs();
      renderActiveTab();
    });
    document.getElementById('clearScopeBtn')?.addEventListener('click', () => {
      state.scopePhotographerId = '';
      renderScopeBar();
      renderKPIs();
      renderActiveTab();
    });

    refreshIcons();
  }

  function renderKPIs() {
    const d = state.data;
    const grid = document.getElementById('adminKpiGrid');
    const scope = activeScopeId();
    const labelSuffix = scope ? ` (${getPhotographerName(scope)})` : '';

    grid.innerHTML = `
      <div class="admin-kpi"><div class="num">${(d.photographers || []).length}</div><div class="lbl">Tổng Thợ Ảnh</div></div>
      <div class="admin-kpi"><div class="num" style="color:#ff9cb0;">${scopedItems(d.bookings).filter((b) => b.status !== 'Hủy' && b.status !== 'Bận').length}</div><div class="lbl">Lịch Chụp${labelSuffix}</div></div>
      <div class="admin-kpi"><div class="num">${scopedItems(d.colorTones).length}</div><div class="lbl">Màu Ảnh${labelSuffix}</div></div>
      <div class="admin-kpi"><div class="num">${scopedItems(d.singlePackages).length}</div><div class="lbl">Gói Đơn${labelSuffix}</div></div>
      <div class="admin-kpi"><div class="num">${scopedItems(d.groupPackages).length}</div><div class="lbl">Gói Nhóm${labelSuffix}</div></div>
      <div class="admin-kpi"><div class="num">${scopedItems(d.addons).length}</div><div class="lbl">Phụ Kiện${labelSuffix}</div></div>
      <div class="admin-kpi"><div class="num">${scopedItems(d.benefits).length}</div><div class="lbl">Quyền Lợi${labelSuffix}</div></div>
    `;
  }

  function renderTabs() {
    const bar = document.getElementById('adminTabsBar');
    const tabs = isSuperAdmin()
      ? [
          { id: 'bookings', icon: 'calendar-check-2', label: 'Lịch Chụp' },
          { id: 'photographers', icon: 'camera', label: 'Đội ngũ Thợ ảnh' },
          { id: 'tones', icon: 'palette', label: 'Màu Ảnh' },
          { id: 'single', icon: 'user', label: 'Gói Đơn' },
          { id: 'group', icon: 'users', label: 'Gói Nhóm / Kỷ Yếu' },
          { id: 'addons', icon: 'package-plus', label: 'Phụ Kiện' },
          { id: 'benefits', icon: 'shield-check', label: 'Quyền Lợi' },
          { id: 'contact', icon: 'settings', label: 'Studio & Đồng Bộ' }
        ]
      : [
          { id: 'bookings', icon: 'calendar-check-2', label: 'Lịch Chụp của tôi' },
          { id: 'my-profile', icon: 'id-card', label: 'Hồ sơ của tôi' },
          { id: 'tones', icon: 'palette', label: 'Màu Ảnh của tôi' },
          { id: 'single', icon: 'user', label: 'Gói Đơn của tôi' },
          { id: 'group', icon: 'users', label: 'Gói Nhóm của tôi' },
          { id: 'addons', icon: 'package-plus', label: 'Phụ Kiện của tôi' },
          { id: 'benefits', icon: 'shield-check', label: 'Quyền Lợi của tôi' }
        ];

    if (!tabs.some((t) => t.id === state.activeTab)) {
      state.activeTab = tabs[0].id;
    }

    bar.innerHTML = tabs.map((t) => `
      <button type="button" class="admin-tab ${t.id === state.activeTab ? 'active' : ''}" data-tab="${t.id}">
        <i data-lucide="${t.icon}" width="16" height="16"></i>
        <span>${t.label}</span>
      </button>
    `).join('');

    bar.querySelectorAll('.admin-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.dataset.tab;
        renderTabs();
        renderActiveTab();
      });
    });
    refreshIcons();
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
    if (!iso || !iso.includes('-')) return iso || 'Chưa chốt ngày';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  function renderBookingsCalendar(bookings, scopeName) {
    const y = state.calendarYear;
    const m = state.calendarMonth;
    const first = new Date(y, m, 1);
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    // Monday-first grid (0=Mon..6=Sun)
    const startOffset = (first.getDay() + 6) % 7;
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const monthLabel = `Tháng ${m + 1} / ${y}`;

    const byDate = {};
    bookings.forEach((b) => {
      if (!b.date) return;
      if (!byDate[b.date]) byDate[b.date] = [];
      byDate[b.date].push(b);
    });

    let cells = '';
    for (let i = 0; i < startOffset; i++) cells += `<div class="calendar-cell empty"></div>`;
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const list = (byDate[iso] || []).sort((a, b) => (a.timeSlot || '').localeCompare(b.timeSlot || ''));
      const isToday = iso === todayStr;
      cells += `
        <div class="calendar-cell ${isToday ? 'today' : ''}">
          <div class="calendar-day-num">
            <span>${day}</span>
            <button type="button" class="cal-add-btn" data-cal-add="${iso}" title="Ghi lịch ngày ${formatDateVN(iso)}">+</button>
          </div>
          ${list.map((b) => {
            const meta = bookingStatusMeta(b.status);
            const phShort = getPhotographerName(b.photographerId).split(' ').pop();
            return `<button type="button" class="cal-event ${meta.cls}" data-edit="${escapeHtml(b.id)}" title="${escapeHtml(`${b.customerName} | ${b.timeSlot} | ${b.status}`)}">${escapeHtml(`${!activeScopeId() ? phShort + ': ' : ''}${b.timeSlot ? b.timeSlot.slice(0, 5) + ' ' : ''}${b.customerName}`)}</button>`;
          }).join('')}
        </div>
      `;
    }

    return `
      <div class="admin-item-card" style="padding:18px;">
        <div class="calendar-header">
          <button type="button" class="btn-sm" id="calPrevBtn"><i data-lucide="chevron-left" width="15" height="15"></i> Tháng trước</button>
          <h3 style="margin:0;font-size:1.15rem;">${monthLabel} — ${escapeHtml(scopeName)}</h3>
          <button type="button" class="btn-sm" id="calNextBtn">Tháng sau <i data-lucide="chevron-right" width="15" height="15"></i></button>
        </div>
        <div class="calendar-grid">
          <div class="calendar-dow">T2</div><div class="calendar-dow">T3</div><div class="calendar-dow">T4</div>
          <div class="calendar-dow">T5</div><div class="calendar-dow">T6</div><div class="calendar-dow">T7</div><div class="calendar-dow">CN</div>
          ${cells}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:12px;font-size:0.78rem;color:var(--text-muted);">
          <span>🟡 Chờ xác nhận</span>
          <span>🔵 Đã cọc</span>
          <span>🟢 Hoàn thành</span>
          <span>⚪ Bận</span>
          <span>🔴 Hủy</span>
          <span style="margin-left:auto;">Bấm <strong>+</strong> trên ô ngày để ghi lịch nhanh</span>
        </div>
      </div>
    `;
  }

  function renderActiveTab() {
    const wrap = document.getElementById('adminTabContent');
    const superAdmin = isSuperAdmin();
    const scope = activeScopeId();
    const scopeName = scope ? getPhotographerName(scope) : 'Toàn Studio';

    if (state.activeTab === 'bookings') {
      const allScoped = scopedItems(state.data.bookings || []);
      const todayIso = '2026-12-30';
      const monthsSet = new Set(allScoped.map((b) => (b.date || '').slice(0, 7)).filter((m) => m.length === 7));
      const monthsList = [...monthsSet].sort().reverse();
      const query = state.bookingSearch.trim().toLowerCase();

      const filtered = allScoped.filter((b) => {
        if (state.bookingStatusFilter !== 'Tất cả' && b.status !== state.bookingStatusFilter) return false;
        if (state.bookingViewMode === 'list') {
          if (state.bookingMonthFilter === 'upcoming' && (b.date || '') < todayIso) return false;
          if (state.bookingMonthFilter !== 'all' && state.bookingMonthFilter !== 'upcoming') {
            if ((b.date || '').slice(0, 7) !== state.bookingMonthFilter) return false;
          }
        }
        if (query) {
          const hay = `${b.customerName} ${b.phone} ${b.location} ${b.packageName} ${b.note} ${getPhotographerName(b.photographerId)}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });

      const sorted = [...filtered].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.timeSlot || '').localeCompare(b.timeSlot || ''));
      const displayList = sorted.slice(0, 80);
      const activeBookings = allScoped.filter((b) => b.status !== 'Hủy' && b.status !== 'Bận');
      const pendingCount = allScoped.filter((b) => b.status === 'Chờ xác nhận').length;
      const depositedCount = allScoped.filter((b) => b.status === 'Đã cọc').length;
      const totalRevenue = activeBookings.reduce((s, b) => s + (Number(b.total) || 0), 0);
      const totalDeposit = activeBookings.reduce((s, b) => s + (Number(b.deposit) || 0), 0);

      const statusChips = ['Tất cả', 'Chờ xác nhận', 'Đã cọc', 'Hoàn thành', 'Bận', 'Hủy'];

      wrap.innerHTML = `
        <div class="admin-panel-head">
          <div>
            <h2 style="margin:0;font-size:1.35rem;">Quản lý Lịch Chụp — ${escapeHtml(scopeName)}</h2>
            <p style="margin:4px 0 0;color:var(--text-muted);font-size:0.86rem;">Đã nạp <strong>${allScoped.length}</strong> dòng lịch (gồm cả dữ liệu Excel). Lọc theo tháng, trạng thái hoặc tìm nhanh theo trường/SĐT.</p>
          </div>
          <button type="button" class="btn-primary" id="addBtn">
            <i data-lucide="calendar-plus" width="16" height="16"></i>
            <span>Ghi lịch mới${scope ? ` (${escapeHtml(scopeName)})` : ''}</span>
          </button>
        </div>

        <div class="schedule-summary-row">
          <div class="schedule-stat-box"><div class="val">${activeBookings.length}</div><div class="sub">Tổng lịch chụp (trừ Bận/Hủy)</div></div>
          <div class="schedule-stat-box"><div class="val amber">${pendingCount}</div><div class="sub">Chờ xác nhận</div></div>
          <div class="schedule-stat-box"><div class="val pink">${formatVND(totalDeposit)}</div><div class="sub">Tổng đã thu / cọc (${depositedCount} đã cọc)</div></div>
          <div class="schedule-stat-box"><div class="val green">${formatVND(totalRevenue)}</div><div class="sub">Doanh thu ước tính</div></div>
        </div>

        <div class="schedule-toolbar" style="margin-bottom:10px;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${statusChips.map((st) => `<button type="button" class="filter-chip ${st === state.bookingStatusFilter ? 'active' : ''}" data-bstatus="${escapeHtml(st)}" style="padding:7px 14px;font-size:0.8rem;">${escapeHtml(st)}</button>`).join('')}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn-sm" id="viewListBtn" style="${state.bookingViewMode === 'list' ? 'border-color:var(--pink);color:#ff9cb0;' : ''}"><i data-lucide="list" width="14" height="14"></i> Danh sách</button>
            <button type="button" class="btn-sm" id="viewCalBtn" style="${state.bookingViewMode === 'calendar' ? 'border-color:var(--pink);color:#ff9cb0;' : ''}"><i data-lucide="calendar-days" width="14" height="14"></i> Lịch tháng</button>
          </div>
        </div>

        <div class="schedule-toolbar">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;flex:1;">
            <input type="text" id="bookingSearchInput" value="${escapeHtml(state.bookingSearch)}" placeholder="Tìm tên trường, khách hàng, SĐT..." style="flex:1;min-width:220px;max-width:360px;padding:9px 13px;border-radius:12px;border:1px solid var(--border-strong);background:#0f0f13;color:#fff;font-family:inherit;font-size:0.86rem;" />
            ${state.bookingViewMode === 'list' ? `
              <select id="bookingMonthSelect" style="padding:9px 12px;border-radius:12px;border:1px solid var(--border-strong);background:#0f0f13;color:#fff;font-family:inherit;font-size:0.86rem;">
                <option value="upcoming" ${state.bookingMonthFilter === 'upcoming' ? 'selected' : ''}>📅 Lịch sắp tới (từ 30/12/2026)</option>
                <option value="all" ${state.bookingMonthFilter === 'all' ? 'selected' : ''}>🗂 Tất cả các tháng (${allScoped.length})</option>
                ${monthsList.map((ym) => {
                  const [yy, mm] = ym.split('-');
                  return `<option value="${ym}" ${state.bookingMonthFilter === ym ? 'selected' : ''}>Tháng ${mm}/${yy}</option>`;
                }).join('')}
              </select>
            ` : ''}
          </div>
          ${state.bookingViewMode === 'list' ? `<span style="font-size:0.8rem;color:var(--text-muted);">Hiển thị <strong>${displayList.length}</strong> / ${filtered.length} lịch</span>` : ''}
        </div>

        ${state.bookingViewMode === 'calendar'
          ? renderBookingsCalendar(filtered, scopeName)
          : (displayList.length
              ? `<div class="admin-card-grid">${displayList.map((b) => {
                  const meta = bookingStatusMeta(b.status);
                  const remain = Math.max(0, (Number(b.total) || 0) - (Number(b.deposit) || 0));
                  return `
                    <div class="booking-card">
                      <div class="booking-card-head">
                        <span class="booking-date-badge">
                          <i data-lucide="calendar" width="14" height="14"></i>
                          <span>${formatDateVN(b.date)} · ${escapeHtml(b.timeSlot || 'Chưa chốt')}</span>
                        </span>
                        <span class="booking-status-pill ${meta.cls}">${escapeHtml(meta.label)}</span>
                      </div>
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                        <h3 style="margin:0;font-size:1.06rem;">${escapeHtml(b.customerName || 'Khách hàng')}</h3>
                        ${superAdmin && !scope ? `<span class="owner-tag">${escapeHtml(getPhotographerName(b.photographerId))}</span>` : ''}
                      </div>
                      <div class="booking-detail-grid">
                        <span><strong>SĐT:</strong> <a href="tel:${escapeHtml((b.phone || '').replace(/\s+/g, ''))}" style="color:#ff9cb0;text-decoration:none;">${escapeHtml(b.phone || '—')}</a></span>
                        <span><strong>Số người:</strong> ${escapeHtml(b.people || 1)}</span>
                        <span><strong>Gói:</strong> ${escapeHtml(b.packageName || '—')}</span>
                        <span><strong>Tone:</strong> ${escapeHtml(b.toneName || '—')}</span>
                        <span style="grid-column:1/-1;"><strong>Địa điểm:</strong> ${escapeHtml(b.location || '—')}</span>
                        ${b.addonsText ? `<span style="grid-column:1/-1;"><strong>Phụ kiện:</strong> ${escapeHtml(b.addonsText)}</span>` : ''}
                        <span><strong>Tổng tiền:</strong> <span style="color:#fff;font-weight:700;">${formatVND(b.total)}</span></span>
                        <span><strong>Đã cọc:</strong> <span style="color:#6ee7b7;font-weight:700;">${formatVND(b.deposit)}</span> ${remain > 0 ? `<span style="color:var(--text-subtle);font-size:0.75rem;">(còn ${formatVND(remain)})</span>` : ''}</span>
                      </div>
                      ${b.note ? `<p style="margin:0;font-size:0.82rem;color:var(--text-muted);background:rgba(255,255,255,0.03);padding:8px 10px;border-radius:10px;">📝 ${escapeHtml(b.note)}</p>` : ''}
                      <div class="admin-item-actions" style="flex-wrap:wrap;align-items:center;">
                        <select class="quick-status-select" data-quick-status="${escapeHtml(b.id)}" aria-label="Đổi trạng thái nhanh">
                          ${['Chờ xác nhận', 'Đã cọc', 'Hoàn thành', 'Bận', 'Hủy'].map((opt) => `<option value="${opt}" ${b.status === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                        </select>
                        <button type="button" class="btn-sm" data-edit="${escapeHtml(b.id)}"><i data-lucide="pencil" width="13" height="13"></i> Sửa</button>
                        <button type="button" class="btn-sm danger" data-del="${escapeHtml(b.id)}"><i data-lucide="trash-2" width="13" height="13"></i> Xóa</button>
                        ${b.source === 'web' ? `<span style="margin-left:auto;font-size:0.7rem;color:#7dd3fc;">● Đặt từ Web</span>` : ''}
                      </div>
                    </div>
                  `;
                }).join('')}</div>`
              : `<div style="text-align:center;color:var(--text-muted);padding:34px;">Chưa có lịch chụp nào khớp bộ lọc. Bấm <strong>"Ghi lịch mới"</strong> để thêm lịch!</div>`
            )
        }
      `;

      bindListActions('bookings');
      wrap.querySelectorAll('[data-bstatus]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.bookingStatusFilter = btn.dataset.bstatus;
          renderActiveTab();
        });
      });
      document.getElementById('viewListBtn')?.addEventListener('click', () => {
        state.bookingViewMode = 'list';
        renderActiveTab();
      });
      document.getElementById('viewCalBtn')?.addEventListener('click', () => {
        state.bookingViewMode = 'calendar';
        renderActiveTab();
      });
      document.getElementById('bookingMonthSelect')?.addEventListener('change', (e) => {
        state.bookingMonthFilter = e.target.value;
        renderActiveTab();
      });
      document.getElementById('bookingSearchInput')?.addEventListener('input', (e) => {
        state.bookingSearch = e.target.value;
        clearTimeout(window._bSearchTimer);
        window._bSearchTimer = setTimeout(() => {
          const caret = e.target.selectionStart;
          renderActiveTab();
          const inp = document.getElementById('bookingSearchInput');
          if (inp) { inp.focus(); try { inp.setSelectionRange(caret, caret); } catch (_) {} }
        }, 180);
      });
      document.getElementById('calPrevBtn')?.addEventListener('click', () => {
        if (state.calendarMonth === 0) { state.calendarMonth = 11; state.calendarYear -= 1; } else { state.calendarMonth -= 1; }
        renderActiveTab();
      });
      document.getElementById('calNextBtn')?.addEventListener('click', () => {
        if (state.calendarMonth === 11) { state.calendarMonth = 0; state.calendarYear += 1; } else { state.calendarMonth += 1; }
        renderActiveTab();
      });
      wrap.querySelectorAll('[data-cal-add]').forEach((btn) => {
        btn.addEventListener('click', () => openCrudModal('bookings', null, btn.dataset.calAdd));
      });
      wrap.querySelectorAll('[data-quick-status]').forEach((sel) => {
        sel.addEventListener('change', async () => {
          const item = (state.data.bookings || []).find((x) => x.id === sel.dataset.quickStatus);
          if (!item) return;
          item.status = sel.value;
          if (sel.value === 'Hoàn thành' && Number(item.deposit) < Number(item.total)) {
            item.deposit = Number(item.total) || 0;
          }
          await persist(`Đã chuyển trạng thái → "${sel.value}"`);
        });
      });
    } else if (state.activeTab === 'photographers' && superAdmin) {
      const list = state.data.photographers || [];
      wrap.innerHTML = `
        <div class="admin-panel-head">
          <div>
            <h2 style="margin:0;font-size:1.35rem;">Quản lý Đội ngũ Thợ Ảnh (${list.length})</h2>
            <p style="margin:4px 0 0;color:var(--text-muted);font-size:0.86rem;">Bấm <strong>"Cấu hình riêng"</strong> trên từng thợ để chỉnh sửa màu ảnh, bảng giá, phụ kiện và quyền lợi riêng của thợ đó.</p>
          </div>
          <button type="button" class="btn-primary" id="addBtn">
            <i data-lucide="user-plus" width="16" height="16"></i>
            <span>Thêm thợ ảnh</span>
          </button>
        </div>
        <div class="admin-card-grid">
          ${list.map((p) => {
            const cTone = (state.data.colorTones || []).filter((x) => x.photographerId === p.id).length;
            const cSingle = (state.data.singlePackages || []).filter((x) => x.photographerId === p.id).length;
            const cGroup = (state.data.groupPackages || []).filter((x) => x.photographerId === p.id).length;
            const cAddon = (state.data.addons || []).filter((x) => x.photographerId === p.id).length;
            const cBen = (state.data.benefits || []).filter((x) => x.photographerId === p.id).length;
            return `
              <div class="admin-item-card ${state.scopePhotographerId === p.id ? 'selected-card' : ''}">
                <div style="display:flex;align-items:center;gap:12px;">
                  <img class="admin-avatar-sm" src="${escapeHtml(p.avatar || 'assets/images/hero_graduation.webp')}" alt="${escapeHtml(p.name)}" />
                  <div style="min-width:0;">
                    <h3 style="margin:0;font-size:1.05rem;">${escapeHtml(p.name)}</h3>
                    <div style="font-size:0.8rem;color:var(--text-muted);">${escapeHtml(p.role || 'Photographer')}</div>
                    <div style="margin-top:4px;"><span class="status-badge ${statusClass(p.status)}">${escapeHtml(p.status || 'Đang nhận lịch')}</span></div>
                  </div>
                </div>
                <p style="margin:0;font-size:0.84rem;color:var(--text-muted);">${escapeHtml(p.bio || '')}</p>
                <div style="display:flex;flex-wrap:wrap;gap:6px;font-size:0.76rem;">
                  <span class="tone-pill neutral">${cTone} màu ảnh</span>
                  <span class="tone-pill neutral">${cSingle} gói đơn</span>
                  <span class="tone-pill neutral">${cGroup} gói nhóm</span>
                  <span class="tone-pill neutral">${cAddon} phụ kiện</span>
                  <span class="tone-pill neutral">${cBen} quyền lợi</span>
                </div>
                <div style="font-size:0.8rem;color:#d4d4d8;">
                  <div><strong>Zalo / SĐT:</strong> ${escapeHtml(p.phone || p.zalo || '—')}</div>
                  <div><strong>Tài khoản:</strong> <code>${escapeHtml(p.username || '—')}</code> / <code>${escapeHtml(p.password || '—')}</code></div>
                </div>
                <div class="admin-item-actions" style="flex-wrap:wrap;">
                  <button type="button" class="btn-primary" style="padding:7px 12px;font-size:0.78rem;flex:1;" data-config-ph="${escapeHtml(p.id)}">
                    <i data-lucide="sliders-horizontal" width="13" height="13"></i>
                    <span>Cấu hình riêng</span>
                  </button>
                  <button type="button" class="btn-sm" data-edit="${escapeHtml(p.id)}"><i data-lucide="pencil" width="13" height="13"></i> Sửa</button>
                  <button type="button" class="btn-sm danger" data-del="${escapeHtml(p.id)}"><i data-lucide="trash-2" width="13" height="13"></i> Xóa</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
      bindListActions('photographers');
      wrap.querySelectorAll('[data-config-ph]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.scopePhotographerId = btn.dataset.configPh;
          state.activeTab = 'tones';
          renderScopeBar();
          renderKPIs();
          renderTabs();
          renderActiveTab();
          showToast(`Đang cấu hình riêng cho ${getPhotographerName(btn.dataset.configPh)}`, 'info');
        });
      });
    } else if (state.activeTab === 'my-profile' && !superAdmin) {
      const ph = currentPhotographer();
      if (!ph) {
        wrap.innerHTML = `<div class="readonly-banner">Không tìm thấy hồ sơ thợ ảnh.</div>`;
        return;
      }
      wrap.innerHTML = `
        <form id="myProfileForm" class="admin-item-card" style="padding:24px;max-width:780px;">
          <div style="display:flex;align-items:center;gap:14px;margin-bottom:10px;">
            <img class="admin-avatar-sm" style="width:68px;height:68px;" src="${escapeHtml(ph.avatar || 'assets/images/hero_graduation.webp')}" alt="${escapeHtml(ph.name)}" />
            <div>
              <h2 style="margin:0;font-size:1.25rem;">Hồ sơ thợ ảnh: ${escapeHtml(ph.name)}</h2>
              <p style="margin:4px 0 0;color:var(--text-muted);font-size:0.84rem;">Tài khoản: <code>${escapeHtml(ph.username)}</code> — Bạn có toàn quyền tự quản lý Màu ảnh, Gói giá, Phụ kiện &amp; Quyền lợi riêng.</p>
            </div>
          </div>
          <div class="form-grid">
            <div class="form-field"><label>Tên hiển thị *</label><input name="name" value="${escapeHtml(ph.name)}" required /></div>
            <div class="form-field"><label>Trạng thái nhận lịch</label>
              <select name="status">
                <option value="Đang nhận lịch" ${ph.status === 'Đang nhận lịch' ? 'selected' : ''}>Đang nhận lịch</option>
                <option value="Sắp kín lịch" ${ph.status === 'Sắp kín lịch' ? 'selected' : ''}>Sắp kín lịch</option>
                <option value="Tạm nghỉ" ${ph.status === 'Tạm nghỉ' ? 'selected' : ''}>Tạm nghỉ</option>
              </select>
            </div>
            <div class="form-field"><label>Vai trò / Chức danh</label><input name="role" value="${escapeHtml(ph.role || '')}" /></div>
            <div class="form-field"><label>Kinh nghiệm</label><input name="experience" value="${escapeHtml(ph.experience || '')}" /></div>
            <div class="form-field full"><label>Chuyên môn (phân cách bằng dấu phẩy)</label><input name="specialty" value="${escapeHtml(ph.specialty || '')}" /></div>
            <div class="form-field"><label>Số điện thoại</label><input name="phone" value="${escapeHtml(ph.phone || '')}" /></div>
            <div class="form-field"><label>Số Zalo</label><input name="zalo" value="${escapeHtml(ph.zalo || '')}" /></div>
            <div class="form-field"><label>Link Zalo</label><input name="zaloUrl" value="${escapeHtml(ph.zaloUrl || '')}" /></div>
            <div class="form-field"><label>Instagram</label><input name="instagram" value="${escapeHtml(ph.instagram || '')}" /></div>
            <div class="form-field full"><label>Giới thiệu ngắn (Bio)</label><textarea name="bio" rows="3">${escapeHtml(ph.bio || '')}</textarea></div>
            <div class="form-field full">
              <label>Ảnh đại diện (URL hoặc Upload)</label>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <input name="avatar" id="myAvatarInput" value="${escapeHtml(ph.avatar || '')}" style="flex:1;min-width:220px;" />
                <label class="btn-sm" style="cursor:pointer;">
                  <i data-lucide="image-plus" width="14" height="14"></i><span>Tải ảnh lên</span>
                  <input type="file" id="myAvatarUpload" accept="image/*" style="display:none;" />
                </label>
              </div>
            </div>
            <div class="form-field full"><label>Đổi mật khẩu (để trống nếu giữ nguyên)</label><input type="password" name="newPassword" placeholder="Nhập mật khẩu mới..." /></div>
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:8px;">
            <button type="submit" class="btn-primary">
              <i data-lucide="save" width="16" height="16"></i>
              <span>Lưu hồ sơ của tôi</span>
            </button>
          </div>
        </form>
      `;

      document.getElementById('myAvatarUpload').addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const out = await uploadImage(f);
          document.getElementById('myAvatarInput').value = out.url;
          showToast(`Upload avatar thành công (${out.info})`, 'success');
        } catch (err) { showToast(err.message, 'error'); }
      });

      document.getElementById('myProfileForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        ph.name = fd.get('name').trim();
        ph.status = fd.get('status');
        ph.role = fd.get('role').trim();
        ph.experience = fd.get('experience').trim();
        ph.specialty = fd.get('specialty').trim();
        ph.phone = fd.get('phone').trim();
        ph.zalo = fd.get('zalo').trim();
        ph.zaloUrl = fd.get('zaloUrl').trim() || (ph.zalo ? `https://zalo.me/${ph.zalo.replace(/\s+/g, '')}` : '');
        ph.instagram = fd.get('instagram').trim();
        ph.bio = fd.get('bio').trim();
        ph.avatar = fd.get('avatar').trim();
        const np = String(fd.get('newPassword') || '').trim();
        if (np) ph.password = np;
        saveSession({ ...state.session, name: ph.name });
        await persist('Đã cập nhật hồ sơ cá nhân');
      });
    } else if (state.activeTab === 'single' || state.activeTab === 'group') {
      const isSingle = state.activeTab === 'single';
      const list = scopedItems(isSingle ? state.data.singlePackages : state.data.groupPackages);
      wrap.innerHTML = `
        <div class="admin-panel-head">
          <div>
            <h2 style="margin:0;font-size:1.35rem;">${isSingle ? 'Gói Chụp Đơn / Chân Dung' : 'Gói Chụp Nhóm / Kỷ Yếu'} — ${escapeHtml(scopeName)}</h2>
            <p style="margin:4px 0 0;color:var(--text-muted);font-size:0.86rem;">Thêm, sửa giá tiền, thời lượng, nhãn Đề xuất/Phổ biến và quyền lợi riêng của từng thợ ảnh.</p>
          </div>
          <button type="button" class="btn-primary" id="addBtn">
            <i data-lucide="plus" width="16" height="16"></i>
            <span>Thêm gói mới${scope ? ` (${escapeHtml(scopeName)})` : ''}</span>
          </button>
        </div>
        <div class="admin-card-grid">
          ${list.length ? list.map((p) => `
            <div class="admin-item-card">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
                <h3 style="margin:0;font-size:1.08rem;">${escapeHtml(p.name)}</h3>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${superAdmin && !scope ? `<span class="owner-tag">${escapeHtml(getPhotographerName(p.photographerId))}</span>` : ''}
                  ${p.badge ? `<span class="tone-pill">${escapeHtml(p.badge)}</span>` : ''}
                </div>
              </div>
              <div style="font-size:1.3rem;font-weight:800;color:#ff9cb0;">${formatVND(p.price)} <span style="font-size:0.8rem;font-weight:500;color:var(--text-muted);">${escapeHtml(p.priceUnit || '')} · ${escapeHtml(p.duration || '')}</span></div>
              <p style="margin:0;font-size:0.84rem;color:var(--text-muted);">${escapeHtml(p.target || '')}</p>
              <ul style="margin:6px 0 0;padding-left:18px;font-size:0.82rem;color:#d4d4d8;">
                ${(p.perks || []).map((k) => `<li>${escapeHtml(k)}</li>`).join('')}
              </ul>
              <div class="admin-item-actions">
                <button type="button" class="btn-sm" data-edit="${escapeHtml(p.id)}"><i data-lucide="pencil" width="13" height="13"></i> Sửa</button>
                <button type="button" class="btn-sm danger" data-del="${escapeHtml(p.id)}"><i data-lucide="trash-2" width="13" height="13"></i> Xóa</button>
              </div>
            </div>
          `).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:28px;">Chưa có gói nào cho ${escapeHtml(scopeName)}. Bấm "Thêm gói mới" để tạo!</div>`}
        </div>
      `;
      bindListActions(state.activeTab);
    } else if (state.activeTab === 'addons') {
      const list = scopedItems(state.data.addons || []);
      wrap.innerHTML = `
        <div class="admin-panel-head">
          <div>
            <h2 style="margin:0;font-size:1.35rem;">Phụ Kiện &amp; Dịch Vụ Thêm — ${escapeHtml(scopeName)}</h2>
            <p style="margin:4px 0 0;color:var(--text-muted);font-size:0.86rem;">Cấu hình phụ kiện riêng cho từng thợ (đèn strobe, hoa, makeup, film 35mm, mũ/áo cử nhân...).</p>
          </div>
          <button type="button" class="btn-primary" id="addBtn">
            <i data-lucide="plus" width="16" height="16"></i>
            <span>Thêm phụ kiện${scope ? ` (${escapeHtml(scopeName)})` : ''}</span>
          </button>
        </div>
        <div class="admin-card-grid">
          ${list.length ? list.map((a) => `
            <div class="admin-item-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <div style="display:flex;gap:6px;align-items:center;">
                  <span class="tone-pill neutral">${escapeHtml(a.category || 'Phụ kiện')}</span>
                  ${superAdmin && !scope ? `<span class="owner-tag">${escapeHtml(getPhotographerName(a.photographerId))}</span>` : ''}
                </div>
                <strong style="color:#ff9cb0;">+${formatVND(a.price)} ${escapeHtml(a.priceUnit || '')}</strong>
              </div>
              <h3 style="margin:4px 0 0;font-size:1.05rem;">${escapeHtml(a.name)}</h3>
              <p style="margin:0;font-size:0.85rem;color:var(--text-muted);">${escapeHtml(a.description || '')}</p>
              <div class="admin-item-actions">
                <button type="button" class="btn-sm" data-edit="${escapeHtml(a.id)}"><i data-lucide="pencil" width="13" height="13"></i> Sửa</button>
                <button type="button" class="btn-sm danger" data-del="${escapeHtml(a.id)}"><i data-lucide="trash-2" width="13" height="13"></i> Xóa</button>
              </div>
            </div>
          `).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:28px;">Chưa có phụ kiện nào cho ${escapeHtml(scopeName)}. Bấm "Thêm phụ kiện" để tạo!</div>`}
        </div>
      `;
      bindListActions('addons');
    } else if (state.activeTab === 'benefits') {
      const list = scopedItems(state.data.benefits || []);
      wrap.innerHTML = `
        <div class="admin-panel-head">
          <div>
            <h2 style="margin:0;font-size:1.35rem;">Quyền Lợi Khách Hàng — ${escapeHtml(scopeName)}</h2>
            <p style="margin:4px 0 0;color:var(--text-muted);font-size:0.86rem;">Cam kết &amp; dịch vụ đi kèm riêng khi khách đặt lịch với từng thợ ảnh.</p>
          </div>
          <button type="button" class="btn-primary" id="addBtn">
            <i data-lucide="plus" width="16" height="16"></i>
            <span>Thêm quyền lợi${scope ? ` (${escapeHtml(scopeName)})` : ''}</span>
          </button>
        </div>
        <div class="admin-card-grid">
          ${list.length ? list.map((b) => `
            <div class="admin-item-card">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <div style="display:flex;align-items:center;gap:10px;">
                  <span class="addon-icon" style="width:36px;height:36px;"><i data-lucide="${escapeHtml(b.icon || 'check')}" width="18" height="18"></i></span>
                  <h3 style="margin:0;font-size:1.02rem;">${escapeHtml(b.title)}</h3>
                </div>
                ${superAdmin && !scope ? `<span class="owner-tag">${escapeHtml(getPhotographerName(b.photographerId))}</span>` : ''}
              </div>
              <p style="margin:0;font-size:0.85rem;color:var(--text-muted);">${escapeHtml(b.description || '')}</p>
              <div class="admin-item-actions">
                <button type="button" class="btn-sm" data-edit="${escapeHtml(b.id)}"><i data-lucide="pencil" width="13" height="13"></i> Sửa</button>
                <button type="button" class="btn-sm danger" data-del="${escapeHtml(b.id)}"><i data-lucide="trash-2" width="13" height="13"></i> Xóa</button>
              </div>
            </div>
          `).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:28px;">Chưa có quyền lợi nào cho ${escapeHtml(scopeName)}. Bấm "Thêm quyền lợi" để tạo!</div>`}
        </div>
      `;
      bindListActions('benefits');
    } else if (state.activeTab === 'tones') {
      const list = scopedItems(state.data.colorTones || []);
      wrap.innerHTML = `
        <div class="admin-panel-head">
          <div>
            <h2 style="margin:0;font-size:1.35rem;">Showcase Màu Ảnh — ${escapeHtml(scopeName)}</h2>
            <p style="margin:4px 0 0;color:var(--text-muted);font-size:0.86rem;">Gán mỗi tone màu cho thợ ảnh thực hiện để khách lọc theo từng photographer ngoài trang chủ.</p>
          </div>
          <button type="button" class="btn-primary" id="addBtn">
            <i data-lucide="plus" width="16" height="16"></i>
            <span>Thêm tone màu${scope ? ` (${escapeHtml(scopeName)})` : ''}</span>
          </button>
        </div>
        <div class="admin-card-grid">
          ${list.length ? list.map((t) => `
            <div class="admin-item-card">
              <img class="admin-item-thumb" src="${escapeHtml(t.imageAfter)}" alt="${escapeHtml(t.name)}" />
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="tone-pill neutral">${escapeHtml(t.category || 'Tone')}</span>
                ${superAdmin && !scope ? `<span class="owner-tag">${escapeHtml(getPhotographerName(t.photographerId))}</span>` : ''}
              </div>
              <h3 style="margin:0;font-size:1.05rem;">${escapeHtml(t.name)}</h3>
              <p style="margin:0;font-size:0.84rem;color:var(--text-muted);">${escapeHtml(t.shortDesc || '')}</p>
              <div class="admin-item-actions">
                <button type="button" class="btn-sm" data-edit="${escapeHtml(t.id)}"><i data-lucide="pencil" width="13" height="13"></i> Sửa</button>
                <button type="button" class="btn-sm danger" data-del="${escapeHtml(t.id)}"><i data-lucide="trash-2" width="13" height="13"></i> Xóa</button>
              </div>
            </div>
          `).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:28px;">Chưa có mẫu màu ảnh nào cho ${escapeHtml(scopeName)}. Bấm "Thêm tone màu" để bắt đầu!</div>`}
        </div>
      `;
      bindListActions('tones');
    } else if (state.activeTab === 'contact' && superAdmin) {
      const c = state.data.contact || {};
      const cs = state.data.cloudSync || {};
      wrap.innerHTML = `
        <form id="contactForm" style="display:flex;flex-direction:column;gap:22px;">
          <div class="admin-item-card" style="padding:24px;">
            <h2 style="margin:0 0 14px;font-size:1.2rem;">Thông tin Chung Toàn Studio</h2>
            <div class="form-grid">
              <div class="form-field"><label>Tên thương hiệu</label><input name="brandName" value="${escapeHtml(c.brandName)}" required /></div>
              <div class="form-field"><label>Ký hiệu logo (2 chữ)</label><input name="brandShort" maxlength="3" value="${escapeHtml(c.brandShort)}" /></div>
              <div class="form-field"><label>Hotline tổng</label><input name="hotline" value="${escapeHtml(c.hotline)}" /></div>
              <div class="form-field"><label>Số Zalo tổng</label><input name="zalo" value="${escapeHtml(c.zalo)}" /></div>
              <div class="form-field"><label>Link Zalo tổng</label><input name="zaloUrl" value="${escapeHtml(c.zaloUrl)}" /></div>
              <div class="form-field"><label>Link Facebook Page</label><input name="facebook" value="${escapeHtml(c.facebook)}" /></div>
              <div class="form-field"><label>Link Instagram</label><input name="instagram" value="${escapeHtml(c.instagram)}" /></div>
              <div class="form-field"><label>Email liên hệ</label><input name="email" value="${escapeHtml(c.email)}" /></div>
              <div class="form-field"><label>Khu vực hoạt động</label><input name="location" value="${escapeHtml(c.location)}" /></div>
              <div class="form-field"><label>Giờ hỗ trợ</label><input name="workingHours" value="${escapeHtml(c.workingHours)}" /></div>
              <div class="form-field"><label>Badge Hero</label><input name="heroBadge" value="${escapeHtml(c.heroBadge)}" /></div>
              <div class="form-field"><label>Tiêu đề Hero (dòng 1)</label><input name="heroTitle" value="${escapeHtml(c.heroTitle)}" /></div>
              <div class="form-field"><label>Tiêu đề Hero (dòng hồng)</label><input name="heroHighlight" value="${escapeHtml(c.heroHighlight)}" /></div>
              <div class="form-field full"><label>Mô tả ngắn (Hero Subtitle)</label><textarea name="heroSubtitle" rows="2">${escapeHtml(c.heroSubtitle)}</textarea></div>
              <div class="form-field full"><label>Tagline Footer</label><input name="tagline" value="${escapeHtml(c.tagline)}" /></div>
              <div class="form-field full"><label>Ghi chú khuyến mãi / đặt lịch</label><input name="footerNote" value="${escapeHtml(c.footerNote)}" /></div>
              <div class="form-field full">
                <label>Ảnh Hero (URL hoặc upload)</label>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <input name="heroImage" id="heroImageInput" value="${escapeHtml(c.heroImage)}" style="flex:1;min-width:220px;" />
                  <label class="btn-sm" style="cursor:pointer;">
                    <i data-lucide="image-plus" width="14" height="14"></i><span>Tải ảnh lên</span>
                    <input type="file" id="heroImageUpload" accept="image/*" style="display:none;" />
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div class="admin-item-card" style="padding:24px;">
            <h2 style="margin:0 0 6px;font-size:1.15rem;">Cấu hình Đồng bộ Cloud (Tùy chọn nâng cao — Miễn phí)</h2>
            <p style="margin:0 0 14px;font-size:0.83rem;color:var(--text-muted);">
              Để trống nếu dùng <code>data.json</code> tĩnh + Cloudflare Pages/Netlify. Khi cần đồng bộ real-time đa thiết bị, dán thông tin Supabase REST API hoặc Firebase Firestore REST URL.
            </p>
            <div class="form-grid">
              <div class="form-field">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                  <input type="checkbox" name="cloudEnabled" style="width:auto;" ${cs.enabled ? 'checked' : ''} />
                  <span>Bật đồng bộ Cloud</span>
                </label>
              </div>
              <div class="form-field">
                <label>Nhà cung cấp</label>
                <select name="cloudProvider">
                  <option value="supabase" ${cs.provider === 'supabase' ? 'selected' : ''}>Supabase Free Tier</option>
                  <option value="firebase" ${cs.provider === 'firebase' ? 'selected' : ''}>Firebase Firestore Free Tier</option>
                </select>
              </div>
              <div class="form-field full"><label>Endpoint URL</label><input name="cloudEndpoint" value="${escapeHtml(cs.endpoint || '')}" /></div>
              <div class="form-field"><label>API Key (Anon Key)</label><input name="cloudApiKey" value="${escapeHtml(cs.apiKey || '')}" /></div>
              <div class="form-field"><label>Tên bảng (Supabase)</label><input name="cloudTableName" value="${escapeHtml(cs.tableName || 'portfolio_state')}" /></div>
            </div>
          </div>

          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;">
            <button type="button" class="btn-sm danger" id="resetDefaultBtn">
              <i data-lucide="rotate-ccw" width="14" height="14"></i>
              <span>Khôi phục theo data.json gốc</span>
            </button>
            <button type="submit" class="btn-primary">
              <i data-lucide="save" width="16" height="16"></i>
              <span>Lưu thông tin studio</span>
            </button>
          </div>
        </form>
      `;

      document.getElementById('heroImageUpload').addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const out = await uploadImage(file);
          document.getElementById('heroImageInput').value = out.url;
          showToast(`Đã tải ảnh Hero: ${out.info}`, 'success');
        } catch (err) { showToast(err.message, 'error'); }
      });

      document.getElementById('resetDefaultBtn').addEventListener('click', async () => {
        if (!confirm('Xóa các chỉnh sửa tạm trong LocalStorage và tải lại từ data.json gốc?')) return;
        const res = await resetToDefaultFile();
        state.data = res.data;
        state.mode = res.mode;
        updateStatusPill();
        renderScopeBar();
        renderKPIs();
        renderTabs();
        renderActiveTab();
        showToast('Đã khôi phục dữ liệu từ data.json gốc!', 'success');
      });

      document.getElementById('contactForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        state.data.contact = {
          ...state.data.contact,
          brandName: fd.get('brandName').trim(),
          brandShort: fd.get('brandShort').trim() || 'MP',
          hotline: fd.get('hotline').trim(),
          zalo: fd.get('zalo').trim(),
          zaloUrl: fd.get('zaloUrl').trim(),
          facebook: fd.get('facebook').trim(),
          instagram: fd.get('instagram').trim(),
          email: fd.get('email').trim(),
          location: fd.get('location').trim(),
          workingHours: fd.get('workingHours').trim(),
          heroBadge: fd.get('heroBadge').trim(),
          heroTitle: fd.get('heroTitle').trim(),
          heroHighlight: fd.get('heroHighlight').trim(),
          heroSubtitle: fd.get('heroSubtitle').trim(),
          tagline: fd.get('tagline').trim(),
          footerNote: fd.get('footerNote').trim(),
          heroImage: fd.get('heroImage').trim()
        };
        state.data.cloudSync = {
          enabled: Boolean(fd.get('cloudEnabled')),
          provider: fd.get('cloudProvider'),
          endpoint: fd.get('cloudEndpoint').trim(),
          apiKey: fd.get('cloudApiKey').trim(),
          tableName: fd.get('cloudTableName').trim() || 'portfolio_state'
        };
        await persist('Đã cập nhật thông tin studio');
      });
    }

    refreshIcons();
  }

  function listRefByType(type) {
    if (type === 'bookings') {
      if (!Array.isArray(state.data.bookings)) state.data.bookings = [];
      return state.data.bookings;
    }
    if (type === 'photographers') return state.data.photographers;
    if (type === 'single') return state.data.singlePackages;
    if (type === 'group') return state.data.groupPackages;
    if (type === 'addons') return state.data.addons;
    if (type === 'benefits') return state.data.benefits;
    return state.data.colorTones;
  }

  function photographerFieldHtml(currentVal) {
    if (!isSuperAdmin()) {
      return `<input type="hidden" name="photographerId" value="${escapeHtml(currentPhotographer()?.id || '')}" />`;
    }
    const photographers = state.data.photographers || [];
    const selected = currentVal !== undefined && currentVal !== null ? currentVal : (state.scopePhotographerId || '');
    return `
      <div class="form-field full">
        <label>Thuộc thợ ảnh</label>
        <select name="photographerId">
          <option value="">Toàn Studio (dùng chung)</option>
          ${photographers.map((p) => `<option value="${escapeHtml(p.id)}" ${selected === p.id ? 'selected' : ''}>📸 ${escapeHtml(p.name)} (${escapeHtml(p.role || 'Photographer')})</option>`).join('')}
        </select>
      </div>
    `;
  }

  function bindListActions(type) {
    document.getElementById('addBtn')?.addEventListener('click', () => openCrudModal(type, null));
    document.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => openCrudModal(type, btn.dataset.edit));
    });
    document.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.del;
        const arr = listRefByType(type);
        const item = arr.find((x) => x.id === id);
        if (!item) return;
        if (!isSuperAdmin() && type !== 'photographers' && item.photographerId !== currentPhotographer()?.id) {
          showToast('Bạn chỉ có thể xóa mục của chính mình.', 'error');
          return;
        }
        const label = item.customerName
          ? `lịch "${item.customerName}" (${formatDateVN(item.date)})`
          : `"${item.name || item.title}"`;
        if (!confirm(`Xóa ${label}?`)) return;
        const idx = arr.findIndex((x) => x.id === id);
        if (idx >= 0) arr.splice(idx, 1);
        if (type === 'photographers' && state.scopePhotographerId === id) {
          state.scopePhotographerId = '';
        }
        await persist('Đã xóa mục');
      });
    });
  }

  function openCrudModal(type, id, presetDate = '') {
    state.editing = { type, id };
    const arr = listRefByType(type);
    const item = id ? arr.find((x) => x.id === id) : null;
    const fieldsEl = document.getElementById('crudFields');
    const titleEl = document.getElementById('crudModalTitle');

    if (type === 'bookings') {
      const todayIso = new Date().toISOString().slice(0, 10);
      titleEl.textContent = item ? `Sửa lịch chụp: ${item.customerName}` : 'Ghi lịch chụp mới';
      fieldsEl.innerHTML = `
        ${photographerFieldHtml(item?.photographerId)}
        <div class="form-field"><label>Ngày chụp *</label><input type="date" name="date" id="bookingDateInput" value="${escapeHtml(item?.date || presetDate || todayIso)}" required /></div>
        <div class="form-field"><label>Khung giờ</label>
          <select name="timeSlot">
            ${['07:30 – 10:00', '08:00 – 10:30', '09:00 – 11:30', '14:00 – 16:30', '15:00 – 17:30', '16:00 – 18:30', '16:30 – 19:00', '18:30 – 21:30', 'Cả ngày (08:00 – 17:00)'].map((sl) => `<option value="${sl}" ${(item?.timeSlot || '16:00 – 18:30') === sl ? 'selected' : ''}>${sl}</option>`).join('')}
          </select>
        </div>
        <div class="form-field"><label>Tên khách / Lớp / CLB *</label><input name="customerName" value="${escapeHtml(item?.customerName || '')}" placeholder="VD: Nguyễn Thu Trang / Lớp 12A1" required /></div>
        <div class="form-field"><label>SĐT / Zalo *</label><input name="phone" value="${escapeHtml(item?.phone || '')}" placeholder="09xx xxx xxx" required /></div>
        <div class="form-field"><label>Gói chụp</label><input name="packageName" value="${escapeHtml(item?.packageName || '')}" placeholder="VD: Áo Dài / Signature" /></div>
        <div class="form-field"><label>Tone màu</label><input name="toneName" value="${escapeHtml(item?.toneName || '')}" placeholder="VD: Trắng Hồng Lạnh" /></div>
        <div class="form-field"><label>Số lượng người</label><input type="number" name="people" min="1" value="${escapeHtml(item?.people ?? 1)}" /></div>
        <div class="form-field"><label>Trạng thái lịch</label>
          <select name="status">
            ${['Chờ xác nhận', 'Đã cọc', 'Hoàn thành', 'Bận', 'Hủy'].map((st) => `<option value="${st}" ${(item?.status || 'Chờ xác nhận') === st ? 'selected' : ''}>${st}</option>`).join('')}
          </select>
        </div>
        <div class="form-field full"><label>Địa điểm chụp</label><input name="location" value="${escapeHtml(item?.location || '')}" placeholder="VD: Hồ Hoàn Kiếm, Sân trường..." /></div>
        <div class="form-field full"><label>Phụ kiện kèm theo</label><input name="addonsText" value="${escapeHtml(item?.addonsText || '')}" placeholder="VD: Hoa baby, Đèn strobe, Makeup..." /></div>
        <div class="form-field"><label>Tổng tiền (VNĐ)</label><input type="number" name="total" min="0" step="1000" value="${escapeHtml(item?.total ?? 0)}" /></div>
        <div class="form-field"><label>Tiền đã cọc (VNĐ)</label><input type="number" name="deposit" min="0" step="1000" value="${escapeHtml(item?.deposit ?? 0)}" /></div>
        <div class="form-field full"><label>Ghi chú lịch chụp</label><textarea name="note" rows="2" placeholder="Lưu ý thiết bị, giờ makeup, yêu cầu riêng...">${escapeHtml(item?.note || '')}</textarea></div>
      `;
    } else if (type === 'photographers') {
      titleEl.textContent = item ? `Sửa thợ ảnh: ${item.name}` : 'Thêm thợ ảnh mới';
      fieldsEl.innerHTML = `
        <div class="form-field"><label>Họ tên / Nghệ danh *</label><input name="name" value="${escapeHtml(item?.name || '')}" required /></div>
        <div class="form-field"><label>Trạng thái nhận lịch</label>
          <select name="status">
            <option value="Đang nhận lịch" ${(item?.status || 'Đang nhận lịch') === 'Đang nhận lịch' ? 'selected' : ''}>Đang nhận lịch</option>
            <option value="Sắp kín lịch" ${item?.status === 'Sắp kín lịch' ? 'selected' : ''}>Sắp kín lịch</option>
            <option value="Tạm nghỉ" ${item?.status === 'Tạm nghỉ' ? 'selected' : ''}>Tạm nghỉ</option>
          </select>
        </div>
        <div class="form-field"><label>Vai trò / Thế mạnh</label><input name="role" placeholder="VD: Portrait Photographer" value="${escapeHtml(item?.role || '')}" /></div>
        <div class="form-field"><label>Kinh nghiệm</label><input name="experience" placeholder="VD: 2+ năm" value="${escapeHtml(item?.experience || '')}" /></div>
        <div class="form-field full"><label>Chuyên môn (phân cách bằng dấu phẩy)</label><input name="specialty" placeholder="VD: Áo dài, Trắng hồng, Kỷ yếu" value="${escapeHtml(item?.specialty || '')}" /></div>
        <div class="form-field"><label>Số điện thoại</label><input name="phone" value="${escapeHtml(item?.phone || '')}" /></div>
        <div class="form-field"><label>Số Zalo</label><input name="zalo" value="${escapeHtml(item?.zalo || '')}" /></div>
        <div class="form-field"><label>Link Zalo</label><input name="zaloUrl" placeholder="Để trống sẽ tự tạo theo số Zalo" value="${escapeHtml(item?.zaloUrl || '')}" /></div>
        <div class="form-field"><label>Instagram</label><input name="instagram" value="${escapeHtml(item?.instagram || '')}" /></div>
        <div class="form-field"><label>Username đăng nhập riêng *</label><input name="username" placeholder="vd: namnguyen" value="${escapeHtml(item?.username || '')}" required /></div>
        <div class="form-field"><label>Mật khẩu đăng nhập *</label><input name="password" placeholder="vd: 123456" value="${escapeHtml(item?.password || '123456')}" required /></div>
        <div class="form-field full">
          <label>Ảnh đại diện (URL hoặc upload)</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input name="avatar" id="phAvatarInput" value="${escapeHtml(item?.avatar || '')}" placeholder="assets/images/... hoặc https://..." style="flex:1;min-width:200px;" />
            <label class="btn-sm" style="cursor:pointer;">
              <i data-lucide="image-plus" width="14" height="14"></i><span>Upload</span>
              <input type="file" id="phAvatarFile" accept="image/*" style="display:none;" />
            </label>
          </div>
        </div>
        <div class="form-field full"><label>Giới thiệu ngắn (Bio)</label><textarea name="bio" rows="3">${escapeHtml(item?.bio || '')}</textarea></div>
      `;
      setTimeout(() => {
        document.getElementById('phAvatarFile')?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            const out = await uploadImage(f);
            document.getElementById('phAvatarInput').value = out.url;
            showToast(`Upload ảnh đại diện thành công (${out.info})`, 'success');
          } catch (err) { showToast(err.message, 'error'); }
        });
      }, 20);
    } else if (type === 'single' || type === 'group') {
      titleEl.textContent = item ? `Sửa gói: ${item.name}` : (type === 'single' ? 'Thêm gói Chụp Đơn' : 'Thêm gói Nhóm / Kỷ Yếu');
      fieldsEl.innerHTML = `
        ${photographerFieldHtml(item?.photographerId)}
        <div class="form-field full"><label>Tên gói *</label><input name="name" value="${escapeHtml(item?.name || '')}" required /></div>
        <div class="form-field"><label>Giá tiền (VNĐ) *</label><input type="number" name="price" min="0" step="1000" value="${escapeHtml(item?.price ?? 990000)}" required /></div>
        <div class="form-field"><label>Đơn vị giá</label><input name="priceUnit" placeholder="/ buổi, / lớp..." value="${escapeHtml(item?.priceUnit || '/ buổi')}" /></div>
        <div class="form-field"><label>Thời lượng</label><input name="duration" placeholder="2 giờ" value="${escapeHtml(item?.duration || '2 giờ')}" /></div>
        <div class="form-field"><label>Nhãn nổi bật</label><input name="badge" placeholder="Phổ biến, Đề xuất..." value="${escapeHtml(item?.badge || '')}" /></div>
        <div class="form-field full"><label>Đối tượng phù hợp</label><input name="target" value="${escapeHtml(item?.target || '')}" /></div>
        <div class="form-field full">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
            <input type="checkbox" name="popular" style="width:auto;" ${item?.popular ? 'checked' : ''} />
            <span>Đánh dấu gói nổi bật (viền hồng sáng)</span>
          </label>
        </div>
        <div class="form-field full"><label>Danh sách quyền lợi (mỗi dòng 1 ý)</label><textarea name="perks" rows="5">${escapeHtml((item?.perks || []).join('\n'))}</textarea></div>
      `;
    } else if (type === 'addons') {
      titleEl.textContent = item ? `Sửa phụ kiện: ${item.name}` : 'Thêm phụ kiện / dịch vụ thêm';
      fieldsEl.innerHTML = `
        ${photographerFieldHtml(item?.photographerId)}
        <div class="form-field full"><label>Tên phụ kiện / dịch vụ *</label><input name="name" value="${escapeHtml(item?.name || '')}" required /></div>
        <div class="form-field"><label>Giá tiền (VNĐ) *</label><input type="number" name="price" min="0" step="1000" value="${escapeHtml(item?.price ?? 100000)}" required /></div>
        <div class="form-field"><label>Đơn vị tính</label><input name="priceUnit" placeholder="/ bộ, / buổi, / ảnh..." value="${escapeHtml(item?.priceUnit || '/ buổi')}" /></div>
        <div class="form-field"><label>Danh mục</label><input name="category" value="${escapeHtml(item?.category || 'Đạo cụ')}" /></div>
        <div class="form-field"><label>Tên icon Lucide</label><input name="icon" value="${escapeHtml(item?.icon || 'sparkles')}" /></div>
        <div class="form-field full"><label>Mô tả ngắn</label><textarea name="description" rows="3">${escapeHtml(item?.description || '')}</textarea></div>
      `;
    } else if (type === 'benefits') {
      titleEl.textContent = item ? 'Sửa quyền lợi' : 'Thêm quyền lợi khách hàng';
      fieldsEl.innerHTML = `
        ${photographerFieldHtml(item?.photographerId)}
        <div class="form-field full"><label>Tiêu đề quyền lợi *</label><input name="title" value="${escapeHtml(item?.title || '')}" required /></div>
        <div class="form-field full"><label>Tên icon Lucide</label><input name="icon" value="${escapeHtml(item?.icon || 'check-circle-2')}" /></div>
        <div class="form-field full"><label>Mô tả chi tiết *</label><textarea name="description" rows="3" required>${escapeHtml(item?.description || '')}</textarea></div>
      `;
    } else if (type === 'tones') {
      titleEl.textContent = item ? `Sửa tone màu: ${item.name}` : 'Thêm mẫu màu ảnh mới';
      fieldsEl.innerHTML = `
        ${photographerFieldHtml(item?.photographerId)}
        <div class="form-field"><label>Tên tone màu *</label><input name="name" value="${escapeHtml(item?.name || '')}" required /></div>
        <div class="form-field"><label>Danh mục lọc *</label><input name="category" value="${escapeHtml(item?.category || 'Film / Retro')}" required /></div>
        <div class="form-field full"><label>Nhãn góc ảnh (badge)</label><input name="badge" value="${escapeHtml(item?.badge || '')}" /></div>
        <div class="form-field full">
          <label>Ảnh sau chỉnh màu (After) * — URL hoặc upload local</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input name="imageAfter" id="modalAfterInput" value="${escapeHtml(item?.imageAfter || '')}" required style="flex:1;min-width:200px;" />
            <label class="btn-sm" style="cursor:pointer;">
              <i data-lucide="image-plus" width="14" height="14"></i><span>Upload</span>
              <input type="file" id="modalAfterFile" accept="image/*" style="display:none;" />
            </label>
          </div>
        </div>
        <div class="form-field full">
          <label>Ảnh trước chỉnh màu (Before — tùy chọn)</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input name="imageBefore" id="modalBeforeInput" value="${escapeHtml(item?.imageBefore || '')}" style="flex:1;min-width:200px;" />
            <label class="btn-sm" style="cursor:pointer;">
              <i data-lucide="image-plus" width="14" height="14"></i><span>Upload</span>
              <input type="file" id="modalBeforeFile" accept="image/*" style="display:none;" />
            </label>
          </div>
        </div>
        <div class="form-field full"><label>Mô tả ngắn</label><input name="shortDesc" value="${escapeHtml(item?.shortDesc || '')}" /></div>
        <div class="form-field full"><label>Mô tả chi tiết cảm giác màu</label><textarea name="fullDesc" rows="3">${escapeHtml(item?.fullDesc || '')}</textarea></div>
        <div class="form-field full"><label>Gợi ý ánh sáng / trang phục</label><input name="cameraNote" value="${escapeHtml(item?.cameraNote || '')}" /></div>
      `;

      setTimeout(() => {
        document.getElementById('modalAfterFile')?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            const out = await uploadImage(f);
            document.getElementById('modalAfterInput').value = out.url;
            showToast(`Upload ảnh After thành công (${out.info})`, 'success');
          } catch (err) { showToast(err.message, 'error'); }
        });
        document.getElementById('modalBeforeFile')?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            const out = await uploadImage(f);
            document.getElementById('modalBeforeInput').value = out.url;
            showToast(`Upload ảnh Before thành công (${out.info})`, 'success');
          } catch (err) { showToast(err.message, 'error'); }
        });
      }, 20);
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
    const arr = listRefByType(type);
    const ownerPhId = isSuperAdmin() ? String(fd.get('photographerId') || '').trim() : (currentPhotographer()?.id || '');

    let record;
    if (type === 'bookings') {
      const targetDate = fd.get('date');
      record = {
        id: id || uid('lich'),
        photographerId: ownerPhId,
        date: targetDate,
        timeSlot: fd.get('timeSlot') || 'Chưa chốt giờ',
        customerName: fd.get('customerName').trim(),
        phone: fd.get('phone').trim(),
        packageName: fd.get('packageName').trim(),
        toneName: fd.get('toneName').trim(),
        addonsText: fd.get('addonsText').trim(),
        people: Number(fd.get('people')) || 1,
        location: fd.get('location').trim(),
        total: Number(fd.get('total')) || 0,
        deposit: Number(fd.get('deposit')) || 0,
        status: fd.get('status') || 'Chờ xác nhận',
        note: fd.get('note').trim(),
        source: id ? (arr.find((x) => x.id === id)?.source || 'admin') : 'admin',
        createdAt: id ? (arr.find((x) => x.id === id)?.createdAt || new Date().toISOString()) : new Date().toISOString()
      };
      const conflict = arr.find(
        (b) => b.id !== record.id && b.photographerId === ownerPhId && b.date === targetDate && b.status !== 'Hủy'
      );
      if (conflict && record.status !== 'Hủy') {
        showToast(`Lưu ý: ${getPhotographerName(ownerPhId)} đã có lịch "${conflict.customerName}" (${conflict.timeSlot}) ngày ${formatDateVN(targetDate)}!`, 'info');
      }
    } else if (type === 'photographers') {
      const uname = fd.get('username').trim().toLowerCase();
      if (uname === 'admin') {
        showToast('Không được đặt trùng username "admin".', 'error');
        return;
      }
      const dup = arr.find((p) => (p.username || '').toLowerCase() === uname && p.id !== id);
      if (dup) {
        showToast(`Username "${uname}" đã được dùng bởi ${dup.name}.`, 'error');
        return;
      }
      const zalo = fd.get('zalo').trim();
      record = {
        id: id || uid('th'),
        name: fd.get('name').trim(),
        status: fd.get('status'),
        role: fd.get('role').trim() || 'Photographer',
        experience: fd.get('experience').trim(),
        specialty: fd.get('specialty').trim(),
        phone: fd.get('phone').trim(),
        zalo,
        zaloUrl: fd.get('zaloUrl').trim() || (zalo ? `https://zalo.me/${zalo.replace(/\s+/g, '')}` : ''),
        instagram: fd.get('instagram').trim(),
        username: uname,
        password: fd.get('password').trim(),
        avatar: fd.get('avatar').trim() || 'assets/images/hero_graduation.webp',
        bio: fd.get('bio').trim(),
        featured: false
      };
    } else if (type === 'single' || type === 'group') {
      record = {
        id: id || uid(type),
        photographerId: ownerPhId,
        name: fd.get('name').trim(),
        price: Number(fd.get('price')) || 0,
        priceUnit: fd.get('priceUnit').trim(),
        duration: fd.get('duration').trim(),
        badge: fd.get('badge').trim(),
        popular: Boolean(fd.get('popular')),
        target: fd.get('target').trim(),
        perks: String(fd.get('perks') || '').split('\n').map((s) => s.trim()).filter(Boolean)
      };
    } else if (type === 'addons') {
      record = {
        id: id || uid('add'),
        photographerId: ownerPhId,
        name: fd.get('name').trim(),
        price: Number(fd.get('price')) || 0,
        priceUnit: fd.get('priceUnit').trim(),
        category: fd.get('category').trim(),
        icon: fd.get('icon').trim() || 'sparkles',
        description: fd.get('description').trim()
      };
    } else if (type === 'benefits') {
      record = {
        id: id || uid('ben'),
        photographerId: ownerPhId,
        title: fd.get('title').trim(),
        icon: fd.get('icon').trim() || 'check-circle-2',
        description: fd.get('description').trim()
      };
    } else if (type === 'tones') {
      const after = fd.get('imageAfter').trim();
      record = {
        id: id || uid('tone'),
        photographerId: ownerPhId,
        name: fd.get('name').trim(),
        category: fd.get('category').trim(),
        badge: fd.get('badge').trim(),
        imageAfter: after,
        imageBefore: fd.get('imageBefore').trim() || after,
        shortDesc: fd.get('shortDesc').trim(),
        fullDesc: fd.get('fullDesc').trim(),
        cameraNote: fd.get('cameraNote').trim()
      };
    }

    if (id) {
      const idx = arr.findIndex((x) => x.id === id);
      if (idx >= 0) arr[idx] = record;
    } else {
      arr.push(record);
    }

    closeCrudModal();
    await persist(id ? 'Đã cập nhật thành công' : 'Đã thêm mới thành công');
  }

  async function enterDashboard() {
    document.getElementById('loginView').style.display = 'none';
    document.getElementById('dashboardView').style.display = 'flex';
    const res = await loadData();
    state.data = res.data;
    state.mode = res.mode;

    if (state.session.role === 'photographer' && !currentPhotographer()) {
      sessionStorage.removeItem(SESSION_KEY);
      document.getElementById('dashboardView').style.display = 'none';
      document.getElementById('loginView').style.display = 'grid';
      return;
    }

    state.activeTab = 'bookings';
    state.scopePhotographerId = '';
    updateStatusPill();
    renderScopeBar();
    renderKPIs();
    renderTabs();
    renderActiveTab();
    refreshIcons();
  }

  function bindGlobal() {
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const u = document.getElementById('loginUser').value.trim().toLowerCase();
      const p = document.getElementById('loginPass').value;
      const err = document.getElementById('loginError');

      if (!state.data) {
        const res = await loadData();
        state.data = res.data;
        state.mode = res.mode;
      }

      if (u === 'admin' && p === 'admin') {
        err.style.display = 'none';
        saveSession({ role: 'superadmin', name: 'Admin chính' });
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

      err.textContent = 'Sai tài khoản hoặc mật khẩu (Admin: admin/admin hoặc tài khoản thợ ảnh).';
      err.style.display = 'block';
    });

    document.getElementById('logoutBtn').addEventListener('click', () => {
      sessionStorage.removeItem(SESSION_KEY);
      state.session = null;
      state.scopePhotographerId = '';
      state.bookingViewMode = 'list';
      state.bookingStatusFilter = 'Tất cả';
      state.bookingMonthFilter = 'upcoming';
      state.bookingSearch = '';
      document.getElementById('dashboardView').style.display = 'none';
      document.getElementById('loginView').style.display = 'grid';
      document.getElementById('loginPass').value = '';
    });

    document.getElementById('exportJsonBtn').addEventListener('click', () => {
      downloadJson(state.data, 'data.json');
      showToast('Đã tải xuống data.json!', 'success');
    });

    document.getElementById('importJsonInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        state.data = mergeWithDefaults(parsed);
        await persist('Đã nhập dữ liệu từ file data.json');
      } catch (err) {
        showToast('File JSON không hợp lệ: ' + err.message, 'error');
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('closeCrudModal').addEventListener('click', closeCrudModal);
    document.getElementById('cancelCrudBtn').addEventListener('click', closeCrudModal);
    document.getElementById('crudModal').addEventListener('click', (e) => {
      if (e.target.id === 'crudModal') closeCrudModal();
    });
    document.getElementById('crudForm').addEventListener('submit', handleCrudSubmit);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const res = await loadData();
    state.data = res.data;
    state.mode = res.mode;
    bindGlobal();
    refreshIcons();
    const saved = loadSession();
    if (saved) {
      state.session = saved;
      enterDashboard();
    }
  });
})();
