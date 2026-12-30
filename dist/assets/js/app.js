(function () {
  const { loadData, loadAvailability, classifySlot, addBooking, formatVND, escapeHtml } = window.PhotoStore;

  const state = {
    data: null,
    availability: [],       // Privacy-safe [{ photographerId, date, slot }] ONLY (zero customer PII)
    selectedPhId: '',       // '' = Directory View, else Detail View
    detailTab: 'prices',    // 'prices' | 'samples' | 'photos' | 'schedule' | 'addons' | 'benefits'
    selectedAlbumId: '',    // '' = Tất cả ảnh mẫu
    selectedToneAlbumId: '', // '' = Tất cả màu ảnh
    pricingSubTab: 'single', // 'single' | 'group'
    calYear: new Date().getFullYear(),
    calMonth: new Date().getMonth(),
    calSelectedDate: '',
    selectedPackageId: '',
    selectedAddonIds: new Set(),
    modalToneId: null
  };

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
    }, 3200);
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function getPh(id) {
    return (state.data?.photographers || []).find((p) => p.id === id) || null;
  }

  function phItems(arr, phId) {
    return (arr || []).filter((x) => x.photographerId === phId);
  }

  function statusClass(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('sắp kín') || s.includes('bận')) return 'busy';
    if (s.includes('nghỉ')) return 'paused';
    return '';
  }

  function minPrice(phId) {
    const pkgs = [...phItems(state.data.singlePackages, phId), ...phItems(state.data.groupPackages, phId)]
      .filter((p) => Number(p.price) > 0);
    if (!pkgs.length) return null;
    return Math.min(...pkgs.map((p) => Number(p.price)));
  }

  function syncUrl(phId) {
    const url = new URL(window.location.href);
    if (phId) {
      url.searchParams.set('tho', phId);
    } else {
      url.searchParams.delete('tho');
    }
    window.history.pushState({ phId }, '', url.toString());
  }

  function openDirectory(pushHistory = true) {
    state.selectedPhId = '';
    state.selectedPackageId = '';
    state.selectedAddonIds.clear();
    if (pushHistory) syncUrl('');

    document.getElementById('directoryView').style.display = 'block';
    document.getElementById('detailView').style.display = 'none';
    document.getElementById('detailStickyBar').style.display = 'none';
    document.getElementById('headerBackBtn').style.display = 'none';
    document.title = `${state.data.contact.brandName || 'NAL'} — Chọn Thợ Ảnh`;
    renderDirectory();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openPhotographer(phId, pushHistory = true, tab = 'prices') {
    const ph = getPh(phId);
    if (!ph) return openDirectory(pushHistory);

    state.selectedPhId = ph.id;
    state.detailTab = tab;
    state.selectedAlbumId = '';
    state.selectedToneAlbumId = '';
    state.calSelectedDate = '';
    state.pricingSubTab = phItems(state.data.singlePackages, ph.id).length ? 'single' : 'group';
    state.selectedPackageId = '';
    state.selectedAddonIds.clear();
    if (pushHistory) syncUrl(ph.id);

    document.getElementById('directoryView').style.display = 'none';
    document.getElementById('detailView').style.display = 'block';
    document.getElementById('detailStickyBar').style.display = 'block';
    document.getElementById('headerBackBtn').style.display = 'inline-grid';
    document.title = `${ph.name} — ${state.data.contact.brandName || 'NAL'}`;

    renderDetailProfile(ph);
    renderDetailTabs();
    renderDetailContent();
    updateStickyBar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderBrand() {
    const c = state.data.contact || {};
    document.getElementById('brandShort').textContent = c.brandShort || 'NL';
    document.getElementById('brandName').textContent = c.brandName || 'NAL';
    document.getElementById('footerBrandName').textContent = c.brandName || 'NAL';
    document.getElementById('currentYear').textContent = new Date().getFullYear();
  }

  function renderDirectory() {
    const list = state.data.photographers || [];
    const grid = document.getElementById('teamGrid');
    const sub = document.getElementById('dirSubtitle');
    if (sub) {
      sub.textContent = `${list.length} thợ ảnh · Chạm vào thợ để xem ảnh mẫu, bảng giá & phụ kiện`;
    }

    if (!list.length) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:40px;">Chưa có thợ ảnh nào. Vào Admin để thêm thợ ảnh.</div>`;
      return;
    }

    grid.innerHTML = list.map((p) => {
      const sampleList = phItems(state.data.samplePhotos, p.id);
      const tones = phItems(state.data.colorTones, p.id);
      const pkgCount = phItems(state.data.singlePackages, p.id).length + phItems(state.data.groupPackages, p.id).length;
      const addonCount = phItems(state.data.addons, p.id).length;
      const mp = minPrice(p.id);

      const previewImgs = sampleList.length
        ? sampleList.slice(0, 2).map((s) => `<img src="${escapeHtml(s.image)}" alt="${escapeHtml(s.title)}" loading="lazy" />`).join('')
        : tones.slice(0, 2).map((t) => `<img src="${escapeHtml(t.imageAfter)}" alt="${escapeHtml(t.name)}" loading="lazy" />`).join('');

      return `
        <button type="button" class="dir-card" data-open-ph="${escapeHtml(p.id)}">
          <div class="dir-card-head">
            <img class="dir-card-avatar" src="${escapeHtml(p.avatar || 'assets/images/hero_graduation.webp')}" alt="${escapeHtml(p.name)}" loading="lazy" />
            <div style="min-width:0;flex:1;">
              <h2 class="dir-card-title">${escapeHtml(p.name)}</h2>
              <p class="dir-card-role">${escapeHtml(p.role || 'Photographer')}</p>
              <span class="status-badge ${statusClass(p.status)}">${escapeHtml(p.status || 'Đang nhận lịch')}</span>
            </div>
          </div>

          <div class="dir-card-meta-row">
            <span class="dir-card-price">${mp !== null ? `Từ ${formatVND(mp)}` : 'Liên hệ báo giá'}</span>
            <span class="dir-card-counts">${sampleList.length} ảnh mẫu · ${tones.length} màu · ${pkgCount} gói</span>
          </div>

          ${previewImgs ? `<div class="dir-card-samples">${previewImgs}</div>` : ''}

          <div class="dir-card-cta">
            <span>Xem giá, ảnh mẫu &amp; màu</span>
            <i data-lucide="arrow-right" width="16" height="16"></i>
          </div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('[data-open-ph]').forEach((card) => {
      card.addEventListener('click', () => openPhotographer(card.dataset.openPh));
    });

    refreshIcons();
  }

  function renderDetailProfile(ph) {
    const specs = String(ph.specialty || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 4);
    const zaloUrl = ph.zaloUrl || (ph.zalo ? `https://zalo.me/${ph.zalo.replace(/\s+/g, '')}` : '');
    const cleanPhone = (ph.phone || '').replace(/\s+/g, '');
    const mp = minPrice(ph.id);

    document.getElementById('detailProfileCard').innerHTML = `
      <div class="detail-profile-top">
        <img class="detail-avatar" src="${escapeHtml(ph.avatar || 'assets/images/hero_graduation.webp')}" alt="${escapeHtml(ph.name)}" />
        <div style="min-width:0;flex:1;">
          <h1>${escapeHtml(ph.name)}</h1>
          <p class="photographer-role" style="margin-bottom:6px;">${escapeHtml(ph.role || 'Photographer')}${ph.experience ? ` · ${escapeHtml(ph.experience)}` : ''}</p>
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
            <span class="status-badge ${statusClass(ph.status)}">${escapeHtml(ph.status || 'Đang nhận lịch')}</span>
            ${mp !== null ? `<span class="tone-pill">Từ ${formatVND(mp)}</span>` : ''}
          </div>
        </div>
      </div>

      ${ph.bio ? `<p class="detail-bio">${escapeHtml(ph.bio)}</p>` : ''}

      <div class="photographer-specialty" style="margin-bottom:12px;">
        ${specs.map((sp) => `<span class="tone-pill neutral">${escapeHtml(sp)}</span>`).join('')}
      </div>

      <div class="photographer-contacts">
        ${zaloUrl ? `<a href="${escapeHtml(zaloUrl)}" target="_blank" rel="noopener" class="contact-chip" style="padding:7px 12px;font-size:0.8rem;"><i data-lucide="message-circle"></i><span>Zalo</span></a>` : ''}
        ${cleanPhone ? `<a href="tel:${escapeHtml(cleanPhone)}" class="contact-chip" style="padding:7px 12px;font-size:0.8rem;"><i data-lucide="phone-call"></i><span>${escapeHtml(ph.phone)}</span></a>` : ''}
        ${ph.instagram ? `<a href="${escapeHtml(ph.instagram)}" target="_blank" rel="noopener" class="contact-chip" style="padding:7px 12px;font-size:0.8rem;"><i data-lucide="instagram"></i><span>Instagram</span></a>` : ''}
      </div>
    `;

    document.getElementById('detailZaloBtn').href = zaloUrl || state.data.contact.zaloUrl || '#';
    refreshIcons();
  }

  function renderDetailTabs() {
    document.querySelectorAll('[data-detail-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.detailTab === state.detailTab);
    });
  }

  function getDayAvailability(phId, iso) {
    const blocks = (state.availability || []).filter((x) => x.photographerId === phId && x.date === iso);
    let morningBusy = false;
    let afternoonBusy = false;
    let eveningBusy = false;
    for (const b of blocks) {
      if (b.slot === 'all') { morningBusy = true; afternoonBusy = true; eveningBusy = true; }
      else if (b.slot === 'morning') morningBusy = true;
      else if (b.slot === 'afternoon') afternoonBusy = true;
      else if (b.slot === 'evening') eveningBusy = true;
    }
    const status = (morningBusy && afternoonBusy) ? 'busy' : (morningBusy || afternoonBusy ? 'partial' : 'free');
    return { morningBusy, afternoonBusy, eveningBusy, status };
  }

  function renderScheduleTab(wrap, ph) {
    const y = state.calYear;
    const m = state.calMonth;
    const first = new Date(y, m, 1);
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const startOffset = (first.getDay() + 6) % 7;
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    let cells = '';
    for (let i = 0; i < startOffset; i++) cells += `<div class="avail-day empty"></div>`;
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const info = getDayAvailability(ph.id, iso);
      const isPast = iso < todayIso;
      const isToday = iso === todayIso;
      const isSel = iso === state.calSelectedDate;
      cells += `
        <button type="button" class="avail-day ${info.status} ${isPast ? 'past' : ''} ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}" data-pick-date="${iso}" aria-label="Ngày ${day}/${m + 1}">
          <span class="avail-num">${day}</span>
          <span class="avail-slot-bars" title="Sáng / Chiều">
            <span class="avail-pip ${info.morningBusy ? 'taken' : ''}"></span>
            <span class="avail-pip ${info.afternoonBusy ? 'taken' : ''}"></span>
          </span>
        </button>
      `;
    }

    let detailBox = '';
    if (state.calSelectedDate) {
      const [yy, mm, dd] = state.calSelectedDate.split('-');
      const info = getDayAvailability(ph.id, state.calSelectedDate);
      const suggestedSlot = !info.afternoonBusy ? 'Chiều (13:30 – 17:30)' : (!info.morningBusy ? 'Sáng (07:30 – 11:30)' : '');
      detailBox = `
        <div class="avail-detail-box">
          <div>
            <div style="font-size:0.95rem;font-weight:800;">Ngày ${dd}/${mm}/${yy}</div>
            <div class="avail-detail-slots">
              <span class="slot-chip ${info.morningBusy ? 'busy' : ''}">Sáng: ${info.morningBusy ? 'Đã bận' : 'Rảnh'}</span>
              <span class="slot-chip ${info.afternoonBusy ? 'busy' : ''}">Chiều: ${info.afternoonBusy ? 'Đã bận' : 'Rảnh'}</span>
              <span class="slot-chip ${info.eveningBusy ? 'busy' : ''}">Tối: ${info.eveningBusy ? 'Đã bận' : 'Rảnh'}</span>
            </div>
          </div>
          ${suggestedSlot
            ? `<button type="button" class="btn-primary" style="padding:9px 16px;font-size:0.84rem;" id="bookSelectedDateBtn" data-slot="${escapeHtml(suggestedSlot)}">Đặt ngày này</button>`
            : `<span style="font-size:0.8rem;color:#fca5a5;font-weight:600;">Ngày này kín lịch</span>`
          }
        </div>
      `;
    }

    wrap.innerHTML = `
      <div class="avail-card">
        <div class="calendar-header" style="margin-bottom:10px;">
          <button type="button" class="btn-sm" id="pubCalPrev"><i data-lucide="chevron-left" width="15" height="15"></i></button>
          <strong style="font-size:1.05rem;">Tháng ${m + 1} / ${y}</strong>
          <button type="button" class="btn-sm" id="pubCalNext"><i data-lucide="chevron-right" width="15" height="15"></i></button>
        </div>

        <div class="avail-legend">
          <span><i class="avail-dot free"></i> Rảnh</span>
          <span><i class="avail-dot partial"></i> Còn 1 buổi (Sáng/Chiều)</span>
          <span><i class="avail-dot busy"></i> Bận / Kín lịch</span>
        </div>

        <div class="avail-grid" style="margin-bottom:6px;">
          <div class="calendar-dow">T2</div><div class="calendar-dow">T3</div><div class="calendar-dow">T4</div>
          <div class="calendar-dow">T5</div><div class="calendar-dow">T6</div><div class="calendar-dow">T7</div><div class="calendar-dow">CN</div>
        </div>
        <div class="avail-grid">${cells}</div>

        ${detailBox}
        <p style="margin:12px 0 0;font-size:0.74rem;color:var(--text-subtle);text-align:center;">
          Chạm vào ngày để xem rảnh/bận từng buổi (thông tin khách đặt trước luôn được bảo mật).
        </p>
      </div>
    `;

    document.getElementById('pubCalPrev').addEventListener('click', () => {
      if (state.calMonth === 0) { state.calMonth = 11; state.calYear -= 1; } else { state.calMonth -= 1; }
      state.calSelectedDate = '';
      renderDetailContent();
    });
    document.getElementById('pubCalNext').addEventListener('click', () => {
      if (state.calMonth === 11) { state.calMonth = 0; state.calYear += 1; } else { state.calMonth += 1; }
      state.calSelectedDate = '';
      renderDetailContent();
    });
    wrap.querySelectorAll('[data-pick-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.calSelectedDate = btn.dataset.pickDate;
        renderDetailContent();
      });
    });
    document.getElementById('bookSelectedDateBtn')?.addEventListener('click', (e) => {
      openBookingModal({ presetDate: state.calSelectedDate, presetSlot: e.target.dataset.slot });
    });
  }

  function renderDetailContent() {
    const ph = getPh(state.selectedPhId);
    const wrap = document.getElementById('detailTabContent');
    if (!ph) return;

    if (state.detailTab === 'prices') {
      const singles = phItems(state.data.singlePackages, ph.id);
      const groups = phItems(state.data.groupPackages, ph.id);
      const activeList = state.pricingSubTab === 'single' ? singles : groups;

      wrap.innerHTML = `
        <div class="pricing-toggle-wrap" style="margin-bottom:16px;">
          <div class="pricing-toggle">
            <button type="button" class="toggle-tab ${state.pricingSubTab === 'single' ? 'active' : ''}" data-sub-tab="single">
              <i data-lucide="user" width="15" height="15"></i>
              <span>Chụp Đơn (${singles.length})</span>
            </button>
            <button type="button" class="toggle-tab ${state.pricingSubTab === 'group' ? 'active' : ''}" data-sub-tab="group">
              <i data-lucide="users" width="15" height="15"></i>
              <span>Nhóm / Kỷ Yếu (${groups.length})</span>
            </button>
          </div>
        </div>
        <div class="detail-pricing-grid">
          ${activeList.length ? activeList.map((p) => `
            <article class="price-card ${p.popular ? 'popular' : ''}" style="padding:20px 18px;">
              ${p.badge ? `<span class="price-badge">${escapeHtml(p.badge)}</span>` : ''}
              <h3 class="price-name" style="margin:0 0 4px;">${escapeHtml(p.name)}</h3>
              <p class="price-target" style="margin-bottom:12px;min-height:0;">${escapeHtml(p.target || '')}</p>
              <div class="price-amount-row">
                <span class="price-amount" style="font-size:1.65rem;">${formatVND(p.price)}</span>
                <span class="price-unit">${escapeHtml(p.priceUnit || '')}</span>
              </div>
              <span class="price-duration" style="margin-bottom:14px;">
                <i data-lucide="clock" width="13" height="13"></i>
                <span>${escapeHtml(p.duration || 'Linh hoạt')}</span>
              </span>
              <ul class="price-perks" style="margin-bottom:16px;padding-top:14px;gap:8px;">
                ${(p.perks || []).map((k) => `<li><i data-lucide="check-circle-2"></i><span>${escapeHtml(k)}</span></li>`).join('')}
              </ul>
              <button type="button" class="${p.popular ? 'btn-primary' : 'btn-secondary'}" style="width:100%;" data-book-pkg="${escapeHtml(p.id)}">
                <span>Đặt gói này</span>
              </button>
            </article>
          `).join('') : `<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:30px;">Chưa có gói ${state.pricingSubTab === 'single' ? 'chụp đơn' : 'nhóm / kỷ yếu'}.</div>`}
        </div>
      `;

      wrap.querySelectorAll('[data-sub-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.pricingSubTab = btn.dataset.subTab;
          renderDetailContent();
        });
      });
      wrap.querySelectorAll('[data-book-pkg]').forEach((btn) => {
        btn.addEventListener('click', () => openBookingModal({ packageId: btn.dataset.bookPkg }));
      });
    } else if (state.detailTab === 'samples') {
      const albums = phItems(state.data.albums || [], ph.id);
      const allSamples = phItems(state.data.samplePhotos || [], ph.id);
      if (state.selectedAlbumId && !albums.some((a) => a.id === state.selectedAlbumId)) {
        state.selectedAlbumId = '';
      }
      const filtered = state.selectedAlbumId
        ? allSamples.filter((s) => s.albumId === state.selectedAlbumId)
        : allSamples;

      const albumBarHtml = albums.length
        ? `<div class="album-bar">
             <button type="button" class="album-pill ${!state.selectedAlbumId ? 'active' : ''}" data-album-id="">
               <span>Tất cả</span><span class="cnt">${allSamples.length}</span>
             </button>
             ${albums.map((a) => {
               const cnt = allSamples.filter((s) => s.albumId === a.id).length;
               return `<button type="button" class="album-pill ${state.selectedAlbumId === a.id ? 'active' : ''}" data-album-id="${escapeHtml(a.id)}">
                 <span>${escapeHtml(a.name)}</span><span class="cnt">${cnt}</span>
               </button>`;
             }).join('')}
           </div>`
        : '';

      wrap.innerHTML = allSamples.length
        ? `${albumBarHtml}
           ${filtered.length
             ? `<div class="masonry-grid">${filtered.map((s) => `
                  <button type="button" class="masonry-item" data-open-sample="${escapeHtml(s.id)}" aria-label="Xem ảnh mẫu">
                    <img src="${escapeHtml(s.image)}" alt="Ảnh mẫu" decoding="async" />
                  </button>
                `).join('')}</div>`
             : `<div style="text-align:center;color:var(--text-muted);padding:30px;">Album này chưa có ảnh.</div>`
           }`
        : `<div style="text-align:center;color:var(--text-muted);padding:34px;">Chưa có ảnh mẫu.</div>`;

      wrap.querySelectorAll('[data-album-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedAlbumId = btn.dataset.albumId;
          renderDetailContent();
        });
      });
      wrap.querySelectorAll('[data-open-sample]').forEach((card) => {
        card.addEventListener('click', () => openSampleModal(card.dataset.openSample));
      });
    } else if (state.detailTab === 'photos') {
      const tAlbums = phItems(state.data.toneAlbums || [], ph.id);
      const allTones = phItems(state.data.colorTones || [], ph.id);
      if (state.selectedToneAlbumId && !tAlbums.some((a) => a.id === state.selectedToneAlbumId)) {
        state.selectedToneAlbumId = '';
      }
      const filteredTones = state.selectedToneAlbumId
        ? allTones.filter((t) => t.albumId === state.selectedToneAlbumId)
        : allTones;

      const tAlbumBar = tAlbums.length
        ? `<div class="album-bar">
             <button type="button" class="album-pill ${!state.selectedToneAlbumId ? 'active' : ''}" data-talbum-id="">
               <span>Tất cả</span><span class="cnt">${allTones.length}</span>
             </button>
             ${tAlbums.map((a) => {
               const cnt = allTones.filter((t) => t.albumId === a.id).length;
               return `<button type="button" class="album-pill ${state.selectedToneAlbumId === a.id ? 'active' : ''}" data-talbum-id="${escapeHtml(a.id)}">
                 <span>${escapeHtml(a.name)}</span><span class="cnt">${cnt}</span>
               </button>`;
             }).join('')}
           </div>`
        : '';

      wrap.innerHTML = allTones.length
        ? `${tAlbumBar}
           ${filteredTones.length
             ? `<div class="detail-photos-grid">${filteredTones.map((t) => `
                  <article class="tone-card" data-open-tone="${escapeHtml(t.id)}">
                    <div class="tone-media" style="aspect-ratio:3/4;">
                      <img src="${escapeHtml(t.imageAfter)}" alt="${escapeHtml(t.name)}" decoding="async" />
                      <div class="tone-media-top">
                        <span class="tone-pill" style="background:rgba(12,12,15,0.76);font-size:0.66rem;">Before / After</span>
                        ${t.badge ? `<span class="tone-pill" style="background:var(--accent-grad);color:#fff;border:none;font-size:0.66rem;">${escapeHtml(t.badge)}</span>` : ''}
                      </div>
                    </div>
                    <div class="tone-body" style="padding:10px 12px;">
                      <h4 style="margin:0 0 4px;font-size:0.9rem;">${escapeHtml(t.name)}</h4>
                      <p style="margin:0;font-size:0.75rem;">${escapeHtml(t.shortDesc || 'Chạm để kéo Before / After')}</p>
                    </div>
                  </article>
                `).join('')}</div>`
             : `<div style="text-align:center;color:var(--text-muted);padding:30px;">Album màu này chưa có ảnh.</div>`
           }`
        : `<div style="text-align:center;color:var(--text-muted);padding:34px;">Thợ ảnh chưa cấu hình tone màu.</div>`;

      wrap.querySelectorAll('[data-talbum-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedToneAlbumId = btn.dataset.talbumId;
          renderDetailContent();
        });
      });
      wrap.querySelectorAll('[data-open-tone]').forEach((card) => {
        card.addEventListener('click', () => openToneModal(card.dataset.openTone));
      });
    } else if (state.detailTab === 'schedule') {
      renderScheduleTab(wrap, ph);
    } else if (state.detailTab === 'addons') {
      const addons = phItems(state.data.addons, ph.id);
      wrap.innerHTML = addons.length
        ? `<div class="detail-addons-grid">${addons.map((a) => {
            const selected = state.selectedAddonIds.has(a.id);
            return `
              <article class="addon-card ${selected ? 'selected' : ''}" style="padding:16px;">
                <div class="addon-top">
                  <div class="addon-icon"><i data-lucide="${escapeHtml(a.icon || 'sparkles')}" width="19" height="19"></i></div>
                  <span class="addon-cat">${escapeHtml(a.category || 'Phụ kiện')}</span>
                </div>
                <h4>${escapeHtml(a.name)}</h4>
                <p>${escapeHtml(a.description || '')}</p>
                <div class="addon-bottom">
                  <div class="addon-price">+${formatVND(a.price)} <span>${escapeHtml(a.priceUnit || '')}</span></div>
                  <button type="button" class="addon-select-btn" data-toggle-addon="${escapeHtml(a.id)}">
                    <i data-lucide="${selected ? 'check' : 'plus'}" width="14" height="14"></i>
                    <span>${selected ? 'Đã chọn' : 'Thêm'}</span>
                  </button>
                </div>
              </article>
            `;
          }).join('')}</div>`
        : `<div style="text-align:center;color:var(--text-muted);padding:34px;">Thợ ảnh chưa cấu hình phụ kiện thêm.</div>`;

      wrap.querySelectorAll('[data-toggle-addon]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.toggleAddon;
          if (state.selectedAddonIds.has(id)) state.selectedAddonIds.delete(id);
          else state.selectedAddonIds.add(id);
          renderDetailContent();
          updateStickyBar();
        });
      });
    } else if (state.detailTab === 'benefits') {
      const benefits = phItems(state.data.benefits, ph.id);
      wrap.innerHTML = benefits.length
        ? `<div class="detail-benefits-grid">${benefits.map((b) => `
            <div class="benefit-card" style="padding:18px;">
              <div class="icon-box" style="width:40px;height:40px;margin-bottom:12px;">
                <i data-lucide="${escapeHtml(b.icon || 'check-circle-2')}" width="20" height="20"></i>
              </div>
              <h3 style="font-size:0.98rem;">${escapeHtml(b.title)}</h3>
              <p style="font-size:0.84rem;">${escapeHtml(b.description)}</p>
            </div>
          `).join('')}</div>`
        : `<div style="text-align:center;color:var(--text-muted);padding:34px;">Chưa có mục quyền lợi riêng.</div>`;
    }

    refreshIcons();
  }

  function calcTotal(pkgId) {
    const phId = state.selectedPhId;
    const pkgs = [...phItems(state.data.singlePackages, phId), ...phItems(state.data.groupPackages, phId)];
    const pkg = pkgs.find((p) => p.id === pkgId);
    const addons = phItems(state.data.addons, phId).filter((a) => state.selectedAddonIds.has(a.id));
    const total = (Number(pkg?.price) || 0) + addons.reduce((s, a) => s + (Number(a.price) || 0), 0);
    return { pkg, addons, total };
  }

  function updateStickyBar() {
    const ph = getPh(state.selectedPhId);
    if (!ph) return;
    const count = state.selectedAddonIds.size;
    const badge = document.getElementById('detailAddonBadge');
    const txt = document.getElementById('detailBookBtnText');
    if (count > 0) {
      const { total } = calcTotal(state.selectedPackageId);
      txt.textContent = total > 0 ? `Đặt lịch ${ph.name} (${formatVND(total)})` : `Đặt lịch ${ph.name}`;
      badge.textContent = String(count);
      badge.style.display = 'inline-grid';
    } else {
      txt.textContent = `Đặt lịch với ${ph.name}`;
      badge.style.display = 'none';
    }
  }

  function openSampleModal(sampleId) {
    const s = (state.data.samplePhotos || []).find((x) => x.id === sampleId);
    if (!s) return;
    document.getElementById('sampleModalImg').src = s.image || '';
    document.getElementById('sampleModal').classList.add('open');
    refreshIcons();
  }

  function openToneModal(toneId) {
    const tone = (state.data.colorTones || []).find((t) => t.id === toneId);
    if (!tone) return;
    state.modalToneId = tone.id;
    document.getElementById('toneModalTitle').textContent = tone.name;
    document.getElementById('toneModalBadge').textContent = tone.badge || tone.category || 'Tone';
    document.getElementById('modalAfterImg').src = tone.imageAfter || '';
    document.getElementById('modalBeforeImg').src = tone.imageBefore || tone.imageAfter || '';
    document.getElementById('toneModalDesc').textContent = tone.fullDesc || tone.shortDesc || '';
    document.getElementById('toneModalNote').textContent = tone.cameraNote || '';

    const range = document.getElementById('modalBaRange');
    range.value = 50;
    document.getElementById('modalBeforeWrap').style.clipPath = 'inset(0 50% 0 0)';
    document.getElementById('modalBaHandle').style.left = '50%';
    document.getElementById('toneModal').classList.add('open');
    refreshIcons();
  }

  function updateDateBusyHint() {
    const hint = document.getElementById('dateBusyHint');
    const dateVal = document.getElementById('bookDate').value;
    const ph = getPh(state.selectedPhId);
    if (!hint || !dateVal || !ph) {
      if (hint) hint.style.display = 'none';
      return;
    }
    const info = getDayAvailability(ph.id, dateVal);
    if (info.status === 'busy') {
      hint.className = 'date-busy-hint';
      hint.textContent = `⚠ ${ph.name} kín lịch Sáng & Chiều ngày này.`;
      hint.style.display = 'block';
    } else if (info.status === 'partial') {
      const freeLabel = !info.morningBusy ? 'Sáng' : 'Chiều';
      hint.className = 'date-busy-hint';
      hint.textContent = `⚠ Đã bận 1 buổi — còn rảnh buổi ${freeLabel}.`;
      hint.style.display = 'block';
    } else {
      hint.className = 'date-busy-hint free';
      hint.textContent = `✓ ${ph.name} đang rảnh cả ngày!`;
      hint.style.display = 'block';
    }
  }

  function renderBookingSummary() {
    const ph = getPh(state.selectedPhId);
    const pkgId = document.getElementById('bookPackage').value;
    state.selectedPackageId = pkgId;
    const { pkg, addons, total } = calcTotal(pkgId);
    const toneSel = document.getElementById('bookTone');
    const toneName = toneSel.options[toneSel.selectedIndex]?.text || 'Tư vấn thêm';

    document.getElementById('bookingSummaryBox').innerHTML = `
      <div class="summary-row"><span>Thợ ảnh:</span><strong style="color:#ff9cb0;">${escapeHtml(ph?.name || '')}</strong></div>
      <div class="summary-row"><span>Gói chụp:</span><strong style="color:#fff;">${pkg ? `${escapeHtml(pkg.name)} (${formatVND(pkg.price)})` : 'Tư vấn gói'}</strong></div>
      <div class="summary-row"><span>Tone màu:</span><span>${escapeHtml(toneName)}</span></div>
      ${addons.map((a) => `<div class="summary-row"><span>+ ${escapeHtml(a.name)}</span><span>${formatVND(a.price)}</span></div>`).join('')}
      <div class="summary-row total"><span>Tạm tính</span><strong>${formatVND(total)}</strong></div>
    `;
    updateStickyBar();
  }

  function openBookingModal({ packageId, toneId, presetDate, presetSlot } = {}) {
    const ph = getPh(state.selectedPhId);
    if (!ph) return;
    document.getElementById('bookingModalTitle').textContent = `Đặt lịch với ${ph.name}`;

    if (presetDate) document.getElementById('bookDate').value = presetDate;
    if (presetSlot) document.getElementById('bookTimeSlot').value = presetSlot;

    const pkgs = [
      ...phItems(state.data.singlePackages, ph.id).map((p) => ({ ...p, g: 'Đơn' })),
      ...phItems(state.data.groupPackages, ph.id).map((p) => ({ ...p, g: 'Nhóm' }))
    ];
    const pkgSel = document.getElementById('bookPackage');
    pkgSel.innerHTML = `<option value="">-- Tư vấn thêm --</option>` + pkgs.map((p) =>
      `<option value="${escapeHtml(p.id)}">[${p.g}] ${escapeHtml(p.name)} — ${formatVND(p.price)}</option>`
    ).join('');
    pkgSel.value = packageId || state.selectedPackageId || pkgs.find((p) => p.popular)?.id || pkgs[0]?.id || '';

    const tones = phItems(state.data.colorTones, ph.id);
    const toneSel = document.getElementById('bookTone');
    toneSel.innerHTML = `<option value="">Tư vấn tone</option>` + tones.map((t) =>
      `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`
    ).join('');
    toneSel.value = toneId || tones[0]?.id || '';

    renderBookingSummary();
    updateDateBusyHint();
    document.getElementById('bookingModal').classList.add('open');
    refreshIcons();
  }

  function bindEvents() {
    document.getElementById('headerBackBtn').addEventListener('click', () => openDirectory());
    document.getElementById('detailBackBtn').addEventListener('click', () => openDirectory());
    document.getElementById('brandHomeLink').addEventListener('click', (e) => {
      e.preventDefault();
      openDirectory();
    });

    window.addEventListener('popstate', () => {
      const phId = new URLSearchParams(window.location.search).get('tho') || '';
      if (phId && getPh(phId)) openPhotographer(phId, false);
      else openDirectory(false);
    });

    document.querySelectorAll('[data-detail-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.detailTab = btn.dataset.detailTab;
        renderDetailTabs();
        renderDetailContent();
      });
    });

    document.getElementById('detailBookBtn').addEventListener('click', () => openBookingModal());
    document.getElementById('modalPickToneBtn').addEventListener('click', () => {
      document.getElementById('toneModal').classList.remove('open');
      openBookingModal({ toneId: state.modalToneId });
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.closeModal).classList.remove('open');
      });
    });

    document.getElementById('bookPackage').addEventListener('change', renderBookingSummary);
    document.getElementById('bookTone').addEventListener('change', renderBookingSummary);
    document.getElementById('bookDate').addEventListener('change', updateDateBusyHint);

    document.getElementById('bookingForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const ph = getPh(state.selectedPhId);
      if (!ph) return;
      const name = document.getElementById('bookName').value.trim();
      const phone = document.getElementById('bookPhone').value.trim();
      const date = document.getElementById('bookDate').value || '';
      const timeSlot = document.getElementById('bookTimeSlot').value;
      const people = Number(document.getElementById('bookPeople').value) || 1;
      const location = document.getElementById('bookLocation').value.trim();
      const note = document.getElementById('bookNote').value.trim();
      const { pkg, addons, total } = calcTotal(document.getElementById('bookPackage').value);
      const toneSel = document.getElementById('bookTone');
      const toneText = toneSel.options[toneSel.selectedIndex]?.text || 'Tư vấn';

      const res = await addBooking({
        photographerId: ph.id,
        date,
        timeSlot,
        customerName: name,
        phone,
        packageName: pkg ? pkg.name : 'Tư vấn',
        toneName: toneText,
        addonsText: addons.map((a) => a.name).join(', '),
        people,
        location,
        total,
        deposit: 0,
        status: 'Chờ xác nhận',
        note,
        source: 'web'
      });
      if (res?.booking) {
        state.availability.push({
          photographerId: ph.id,
          date,
          slot: classifySlot(timeSlot)
        });
      }

      const summary = [
        `📸 ĐẶT LỊCH - ${ph.name}`,
        `• Khách: ${name} (${phone})`,
        `• Gói: ${pkg ? `${pkg.name} (${formatVND(pkg.price)})` : 'Tư vấn'}`,
        `• Tone: ${toneText}`,
        addons.length ? `• Phụ kiện: ${addons.map((a) => a.name).join(', ')}` : '',
        `• Ngày: ${date || 'Chưa chốt'} | ${timeSlot} | ${people} người`,
        location ? `• Địa điểm: ${location}` : '',
        `• Tạm tính: ${formatVND(total)}`,
        note ? `• Ghi chú: ${note}` : ''
      ].filter(Boolean).join('\n');

      try {
        await navigator.clipboard.writeText(summary);
        showToast(`Đã ghi lịch cho ${ph.name} & sao chép tóm tắt Zalo!`, 'success');
      } catch (_) {
        showToast(`Đã ghi lịch cho ${ph.name}!`, 'success');
      }

      const zaloUrl = ph.zaloUrl || (ph.zalo ? `https://zalo.me/${ph.zalo.replace(/\s+/g, '')}` : '');
      if (zaloUrl) window.open(zaloUrl, '_blank', 'noopener');
      document.getElementById('bookingModal').classList.remove('open');
    });

    // Modal Before/After slider
    const range = document.getElementById('modalBaRange');
    const wrap = document.getElementById('modalBeforeWrap');
    const handle = document.getElementById('modalBaHandle');
    if (range && wrap && handle) {
      range.addEventListener('input', (e) => {
        const pct = Math.max(0, Math.min(100, Number(e.target.value)));
        wrap.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
        handle.style.left = `${pct}%`;
      });
    }
  }

  async function init() {
    const res = await loadData();
    state.data = res.data;
    state.availability = await loadAvailability(res.data.bookings || []);
    renderBrand();
    bindEvents();

    const initialPh = new URLSearchParams(window.location.search).get('tho');
    if (initialPh && getPh(initialPh)) {
      openPhotographer(initialPh, false);
    } else {
      openDirectory(false);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
