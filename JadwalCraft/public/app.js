(() => {
  let API_BASE = window.JADWAL_CRAFT_API_BASE || '/api';
  const TOKEN_KEY = 'jadwal_craft_token';
  const state = {
    user: null,
    view: 'calendar',
    authMode: 'login',
    month: startOfMonth(new Date()),
    selectedDate: dateString(new Date()),
    schedules: [],
    activityTypes: [],
    recap: null,
    search: '',
    searchResults: [],
    settings: { enabled: true, reminder_minutes: 15 },
    adminUsers: [],
    adminSummary: { totalUsers: 0, pushEnabledUsers: 0 },
    adminPagination: { limit: 50, offset: 0, hasMore: false },
    recapRequestId: 0,
    reminderTimer: null,
    statusTimer: null,
    reminderCheckRunning: false,
    notifiedReminders: new Set(),
    scheduleSort: 'category',
    pushEnabled: false,
  };
  const app = document.querySelector('#app');
  const dialog = document.createElement('dialog');
  dialog.id = 'modal';
  document.body.append(dialog);
  let toastTimer;

  function dateString(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  function startOfMonth(date) { return new Date(date.getFullYear(), date.getMonth(), 1); }
  function shiftDate(date, days) { const result = new Date(date); result.setDate(result.getDate() + days); return result; }
  function formatDate(value, options = { day: 'numeric', month: 'long', year: 'numeric' }) {
    return new Intl.DateTimeFormat('id-ID', options).format(new Date(`${value}T00:00:00`));
  }
  function escapeHtml(value = '') {
    return String(value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
  }
  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
  }
  function saveToken(token, remember) {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  }
  function clearToken() {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  }
  async function request(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (options.body && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
    const type = response.headers.get('content-type') || '';
    const result = type.includes('application/json') ? await response.json() : await response.text();
    if (!response.ok) {
      if (response.status === 401 && token) {
        clearToken();
        state.user = null;
        renderAuth();
      }
      const error = new Error(result.message || 'Permintaan gagal.');
      error.status = response.status;
      error.details = result.details;
      throw error;
    }
    return result;
  }
  function notify(message, error = false) {
    const toast = document.querySelector('#toast');
    toast.textContent = message;
    toast.classList.toggle('error', error);
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
  }
  function closeDialog() {
    if (dialog.open) dialog.close();
  }
  function openForgotPasswordDialog() {
    dialog.innerHTML = `
      <section class="dialog-content account-dialog">
        <div class="dialog-heading"><h2>Lupa password?</h2><button class="dialog-close" type="button" data-close aria-label="Tutup">×</button></div>
        <p class="dialog-copy">Untuk mengganti password, silakan hubungi admin melalui Instagram:</p>
        <div class="contact-list">
          <a class="contact-link" href="https://www.instagram.com/dail.1" target="_blank" rel="noopener noreferrer">Dail <span>@dail.1 ↗</span></a>
          <a class="contact-link" href="https://www.instagram.com/gmuharraran" target="_blank" rel="noopener noreferrer">Ghiyas <span>@gmuharraran ↗</span></a>
          <a class="contact-link" href="https://www.instagram.com/byt_qmadzraj" target="_blank" rel="noopener noreferrer">Kholil <span>@byt_qmadzraj ↗</span></a>
        </div>
      </section>`;
    dialog.showModal();
    dialog.querySelector('[data-close]').addEventListener('click', closeDialog);
  }
  function showConfirmation({ title, message, confirmLabel = 'Ya, lanjutkan', requirePassword = false }) {
    dialog.innerHTML = `
      <form class="dialog-content account-dialog" id="confirmation-form">
        <div class="dialog-heading"><h2>${escapeHtml(title)}</h2><button class="dialog-close" type="button" data-close aria-label="Tutup">×</button></div>
        <p class="dialog-copy">${escapeHtml(message)}</p>
        ${requirePassword ? '<div class="field"><label for="confirm-password">Password saat ini</label><input id="confirm-password" name="password" type="password" autocomplete="current-password" required></div>' : ''}
        <div class="dialog-actions">
          <button class="secondary-btn" type="button" data-close>Batal</button>
          <button class="danger-btn" type="submit">${escapeHtml(confirmLabel)}</button>
        </div>
      </form>`;
    dialog.showModal();
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        dialog.removeEventListener('close', onClose);
        resolve(result);
      };
      const onClose = () => finish(null);
      dialog.addEventListener('close', onClose);
      dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => {
        closeDialog();
        finish(null);
      }));
      dialog.querySelector('#confirmation-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const password = new FormData(event.currentTarget).get('password');
        finish({ confirmed: true, password });
        closeDialog();
      });
    });
  }
  function initials(name = '') { return name.trim().slice(0, 2).toUpperCase() || 'A'; }
  function escapeAttribute(value) { return escapeHtml(value); }
  async function resolveApiBase() {
    if (window.JADWAL_CRAFT_API_BASE) return window.JADWAL_CRAFT_API_BASE;
    if (!['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
      || window.location.port === '3000') return '/api';
    try {
      const response = await fetch(`${window.location.origin}/api/health`);
      const type = response.headers.get('content-type') || '';
      if (response.ok && type.includes('application/json')) {
        const result = await response.json();
        if (result.success) return '/api';
      }
    } catch (error) {
      console.debug('API tidak ditemukan pada origin frontend; mencoba backend lokal di port 3000.', error.message);
    }
    return `${window.location.protocol}//${window.location.hostname}:3000/api`;
  }
  function durationLabel(minutes) {
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return `${hours ? `${hours} jam` : ''}${hours && remainder ? ' ' : ''}${remainder ? `${remainder} mnt` : ''}` || '0 mnt';
  }
  function sortedSchedules(items) {
    return [...items].sort((a, b) => `${a.occurrence_date} ${a.start_time}`.localeCompare(`${b.occurrence_date} ${b.start_time}`));
  }
  function scheduleStatus(item) {
    const now = new Date();
    const start = new Date(`${item.occurrence_date}T${String(item.start_time).slice(0, 8)}`);
    const end = new Date(`${item.occurrence_date}T${String(item.end_time).slice(0, 8)}`);
    if (now < start) return 'Belum mulai';
    if (now <= end) return 'Berlangsung';
    return 'Selesai';
  }
  function refreshScheduleStatuses() {
    document.querySelectorAll('[data-schedule-status]').forEach((badge) => {
      const status = scheduleStatus({
        occurrence_date: badge.dataset.date,
        start_time: badge.dataset.start,
        end_time: badge.dataset.end,
      });
      badge.textContent = status;
      badge.className = `status-badge status-${status.toLowerCase().replace(' ', '-')}`;
    });
  }
  function schedulesOn(date) {
    return sortedSchedules(state.schedules.filter((item) => item.occurrence_date === date)
      .filter((item) => !state.search || `${item.title} ${item.activity_type_name}`.toLowerCase().includes(state.search.toLowerCase())));
  }
  async function loadData() {
    const monthStart = startOfMonth(state.month);
    const gridStart = shiftDate(monthStart, -monthStart.getDay());
    const weekCount = Math.ceil((monthStart.getDay() + new Date(state.month.getFullYear(), state.month.getMonth() + 1, 0).getDate()) / 7);
    const gridEnd = shiftDate(gridStart, weekCount * 7 - 1);
    const from = dateString(gridStart);
    const to = dateString(gridEnd);
    const results = await Promise.all([
      request(`/schedules?from=${from}&to=${to}`),
      request('/activity-types'),
    ]);
    state.schedules = results[0].data.schedules;
    state.activityTypes = results[1].data.activity_types;
  }
  async function loadRecap(from, to) {
    const requestId = ++state.recapRequestId;
    let result;
    try {
      result = await request(`/recap?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    } catch (error) {
      if (requestId !== state.recapRequestId) return false;
      throw error;
    }
    if (requestId !== state.recapRequestId) return false;
    state.recap = result.data.recap;
    return true;
  }
  async function loadSearch(query = state.search) {
    const first = startOfMonth(state.month);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const result = await request(`/schedules/search?from=${dateString(first)}&to=${dateString(last)}&q=${encodeURIComponent(query)}`);
    state.searchResults = result.data.schedules;
  }
  async function loadAdminUsers(offset = state.adminPagination.offset) {
    if (state.user.role !== 'admin') throw new Error('Panel ini hanya dapat diakses oleh admin.');
    const result = await request(`/users/admin/users?limit=${state.adminPagination.limit}&offset=${offset}`);
    state.adminUsers = result.data.users;
    state.adminSummary = result.data.summary;
    state.adminPagination = { ...result.data.pagination };
  }
  function renderLanding() {
    app.innerHTML = `
      <main class="landing-page">
        <header class="landing-bar">
          <a class="landing-logo" href="#home" aria-label="Jadwal Craft"><img class="brand-icon" src="/images/figma-icon.png" alt=""></a>
          <button class="landing-login" type="button" data-open-auth="login">Login</button>
        </header>
        <section class="landing-hero" id="home">
          <div class="hero-title"><h1>JADWAL<br>CRAFT</h1></div>
          <span class="hero-divider" aria-hidden="true"></span>
          <div class="hero-copy"><h2>Your Personal Manager</h2><p>Bingung cara atur jadwal? sini kami jadwalin</p></div>
        </section>
        <section class="landing-about">
          <div class="about-copy"><h2>APA SIH JADWAL CRAFT?</h2><p>Jadwal Craft merupakan platform untuk mengatur jadwal sehari-hari. Jika kalian sulit mengatur jadwal karena sering ada yang bentrok, maka gunakan Jadwal Craft.</p></div>
          <h2 class="developer-heading">PROFIL DEVELOPER</h2>
          <div class="developer-grid">
            <article class="developer-card"><img src="/images/developer-1.jpg" alt="Developer Jadwal Craft"><h3>Ahmad Dail Mukarrom</h3><p>Front End Developer</p></article>
            <article class="developer-card"><img src="/images/developer-2.jpg" alt="Ghiyas Muharraran"><h3>Ghiyas Muharraran</h3><p>Backend</p></article>
            <article class="developer-card"><img src="/images/developer-3.jpg" alt="Kholil Firdaus"><h3>Kholil Firdaus</h3><p>Quality Control</p></article>
          </div>
        </section>
        <footer class="landing-footer"><strong>JADWAL CRAFT</strong><span class="footer-divider"></span><svg class="github-mark" role="img" aria-label="GitHub" viewBox="0 0 24 24"><path d="M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.5-1.3-1.22-1.65-1.22-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1 .1.56 2.78 4.12 2.78.26 0 .52-.03.76-.08v-1.74c-2.82-.32-5.8-1.42-5.8-6.3a4.93 4.93 0 0 1 1.3-3.42c-.13-.32-.57-1.62.12-3.37 0 0 1.06-.34 3.48 1.3a12.1 12.1 0 0 1 6.34 0c2.42-1.64 3.48-1.3 3.48-1.3.69 1.75.25 3.05.12 3.37a4.93 4.93 0 0 1 1.3 3.42c0 4.89-2.99 5.97-5.83 6.28v2.74c0 .3.21.65.78.54A11.2 11.2 0 0 0 12 .8Z"/></svg></footer>
      </main>`;
    app.querySelector('[data-open-auth]').addEventListener('click', () => {
      state.authMode = 'login';
      renderAuth();
    });
  }
  function renderAuth() {
    app.innerHTML = `
      <main class="auth-screen">
        <form class="auth-card-figma" id="auth-form">
          <div class="auth-brand"><img class="brand-icon" src="/images/figma-icon.png" alt=""><h1>${state.authMode === 'login' ? 'Login ke' : 'Daftar ke'}<br><strong>JADWAL CRAFT</strong></h1></div>
          ${state.authMode === 'register' ? `
            <label class="auth-field"><span>USERNAME</span><input name="username" autocomplete="username" minlength="3" maxlength="40" required></label>
            <label class="auth-field"><span>EMAIL</span><input name="email" type="email" autocomplete="email" required></label>
          ` : `<label class="auth-field"><span>USERNAME</span><input name="identity" autocomplete="username" required></label>`}
          <label class="auth-field"><span>PASSWORD</span><input name="password" type="password" autocomplete="${state.authMode === 'login' ? 'current-password' : 'new-password'}" minlength="${state.authMode === 'register' ? '8' : '1'}" required></label>
          <label class="remember-row"><input type="checkbox" name="remember"><span>Ingat saya di perangkat ini</span></label>
          <p class="error-text" id="auth-error" role="alert"></p>
          <button class="auth-submit" type="submit">${state.authMode === 'login' ? 'Login' : 'Daftar'}</button>
          <p class="auth-switch-line">${state.authMode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'} <button type="button" data-auth-mode="${state.authMode === 'login' ? 'register' : 'login'}">${state.authMode === 'login' ? 'Daftar di sini' : 'Login di sini'}</button></p>
          ${state.authMode === 'login' ? '<button class="forgot-password" type="button">Lupa password?</button>' : ''}
        </form>
      </main>`;
    app.querySelectorAll('[data-auth-mode]').forEach((button) => button.addEventListener('click', () => {
      state.authMode = button.dataset.authMode;
      renderAuth();
    }));
    app.querySelector('#auth-form').addEventListener('submit', submitAuth);
    app.querySelector('.forgot-password')?.addEventListener('click', openForgotPasswordDialog);
  }
  async function submitAuth(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form.entries());
    const errorNode = document.querySelector('#auth-error');
    const submit = event.currentTarget.querySelector('[type=submit]');
    submit.disabled = true;
    submit.textContent = 'Memproses...';
    try {
      const result = state.authMode === 'login'
        ? await request('/auth/login', { method: 'POST', body: JSON.stringify({ identity: data.identity, password: data.password }) })
        : await request('/auth/register', { method: 'POST', body: JSON.stringify({ username: data.username, email: data.email, password: data.password }) });
      saveToken(result.data.token, form.get('remember') === 'on');
      state.user = result.data.user;
      state.view = 'calendar';
      await enterApp();
    } catch (error) {
      errorNode.textContent = error.message;
      submit.disabled = false;
      submit.textContent = state.authMode === 'login' ? 'Login' : 'Daftar';
    }
  }
  async function enterApp() {
    try {
      await loadData();
      renderShell();
      startReminderPolling();
      clearInterval(state.statusTimer);
      state.statusTimer = setInterval(refreshScheduleStatuses, 30_000);
    } catch (error) {
      notify(error.message, true);
      renderShell();
    }
  }
  function renderShell() {
    app.innerHTML = `
      <div class="app-shell">
        <header class="app-topbar">
          <div class="topbar-identity">
            <img class="brand-icon" src="/images/figma-icon.png" alt="">
            <div class="topbar-welcome"><span>Selamat datang</span><strong>${escapeHtml(state.user.username)}</strong></div>
          </div>
          <span class="topbar-brand">Jadwal Craft</span>
        </header>
        <main class="app-content" id="content"></main>
        <nav class="bottom-navigation ${state.user.role === 'admin' ? 'admin-navigation' : ''}" aria-label="Menu utama">
          <button data-view="calendar" class="${state.view === 'calendar' ? 'active' : ''}"><span class="nav-symbol">▦</span><span>Jadwalku</span></button>
          <button data-view="search" class="${state.view === 'search' ? 'active' : ''}"><span class="nav-symbol">⌕</span><span>Cari Jadwal</span></button>
          <button class="nav-add" data-action="new-schedule" aria-label="Tambah kegiatan"><span>＋</span></button>
          <button data-view="recap" class="${state.view === 'recap' ? 'active' : ''}"><span class="nav-symbol">▤</span><span>Rekap Jadwal</span></button>
          <button data-view="settings" class="${state.view === 'settings' ? 'active' : ''}"><span class="nav-symbol">⚙</span><span>Pengaturan</span></button>
          ${state.user.role === 'admin' ? `<button data-view="admin" class="${state.view === 'admin' ? 'active' : ''}"><span class="nav-symbol">♙</span><span>Admin</span></button>` : ''}
        </nav>
      </div>`;
    app.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => changeView(button.dataset.view)));
    app.querySelector('[data-action="new-schedule"]').addEventListener('click', () => openScheduleDialog());
    renderView();
  }
  async function changeView(view) {
    state.view = view;
    app.querySelectorAll('[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
    try {
      if (view === 'calendar' || view === 'categories') await loadData();
      if (view === 'search') await loadSearch();
      if (view === 'recap') await updateRecapView();
      if (view === 'settings') {
        const result = await request('/notifications/settings');
        state.settings = result.data.settings;
      }
      if (view === 'admin') await loadAdminUsers(0);
      app.querySelectorAll('[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
      renderView();
    } catch (error) { notify(error.message, true); }
  }
  function renderView() {
    if (state.view === 'calendar') renderCalendar();
    if (state.view === 'search') renderSearch();
    if (state.view === 'recap') renderRecap();
    if (state.view === 'categories') renderCategories();
    if (state.view === 'settings') renderSettings();
    if (state.view === 'admin') renderAdminUsers();
  }
  function renderCalendar() {
    const first = startOfMonth(state.month);
    const weekCount = Math.ceil((first.getDay() + new Date(state.month.getFullYear(), state.month.getMonth() + 1, 0).getDate()) / 7);
    const gridStart = shiftDate(first, -first.getDay());
    const days = Array.from({ length: weekCount * 7 }, (_, index) => shiftDate(gridStart, index));
    const weekDays = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const monthName = new Intl.DateTimeFormat('id-ID', { month: 'long' }).format(state.month);
    const monthSchedules = state.schedules.filter((item) => item.occurrence_date.startsWith(`${state.month.getFullYear()}-${String(state.month.getMonth() + 1).padStart(2, '0')}`));
    const daySchedules = schedulesOn(state.selectedDate);
    document.querySelector('#content').innerHTML = `
      <section class="calendar-card">
        <div class="calendar-controls">
          <button class="calendar-arrow" data-action="prev-month" aria-label="Bulan sebelumnya">‹</button>
          <select id="calendar-month" aria-label="Pilih bulan">${Array.from({ length: 12 }, (_, index) => `<option value="${index}" ${state.month.getMonth() === index ? 'selected' : ''}>${new Intl.DateTimeFormat('id-ID', { month: 'long' }).format(new Date(2026, index, 1))}</option>`).join('')}</select>
          <select id="calendar-year" aria-label="Pilih tahun">${Array.from({ length: 9 }, (_, index) => state.month.getFullYear() - 4 + index).map((year) => `<option value="${year}" ${state.month.getFullYear() === year ? 'selected' : ''}>${year}</option>`).join('')}</select>
          <button class="calendar-arrow" data-action="next-month" aria-label="Bulan berikutnya">›</button>
        </div>
        <div class="calendar-weekdays">${weekDays.map((day) => `<span>${day}</span>`).join('')}</div>
        <div class="calendar-grid">${days.map((day) => {
            const key = dateString(day);
            const items = state.schedules.filter((item) => item.occurrence_date === key)
              .filter((item) => !state.search || `${item.title} ${item.activity_type_name}`.toLowerCase().includes(state.search.toLowerCase()));
            return `<button type="button" class="calendar-day ${day.getMonth() !== state.month.getMonth() ? 'outside' : ''} ${key === state.selectedDate ? 'selected' : ''}" data-date="${key}" aria-label="${formatDate(key)}${items.length ? `, ${items.length} kegiatan` : ''}">
              <span class="day-number">${day.getDate()}</span>
                  <span class="event-dots">${items.slice(0, 3).map((item) => `<i style="background:${escapeAttribute(item.activity_type_color || '#ec3030')}"></i>`).join('')}</span>
            </button>`;
          }).join('')}</div>
        <div class="calendar-legend"><span><i></i>${monthSchedules.length} jadwal bulan ini</span></div>
      </section>`;
    document.querySelector('#content').insertAdjacentHTML('afterbegin', '<div class="calendar-layout">');
    document.querySelector('#content').insertAdjacentHTML('beforeend', `
      <section class="calendar-agenda">
        <header class="agenda-heading">
          <div><h2>Jadwal tanggal dipilih</h2><p>${formatDate(state.selectedDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${daySchedules.length} jadwal</p></div>
          <div class="agenda-tools">
            <label for="agenda-sort">Urutkan</label>
            <select id="agenda-sort"><option value="category" ${state.scheduleSort === 'category' ? 'selected' : ''}>Kategori</option><option value="time" ${state.scheduleSort === 'time' ? 'selected' : ''}>Waktu mulai</option></select>
            <button class="primary-btn" type="button" data-agenda-add>＋ Kegiatan</button>
          </div>
        </header>
        ${daySchedules.length
    ? `<div class="schedule-list">${renderAgendaSchedules(daySchedules)}</div>`
    : '<p class="agenda-empty">Belum ada jadwal pada tanggal ini.</p>'}
      </section></div>`);
    bindCalendar();
    refreshScheduleStatuses();
  }
  function renderAgendaSchedules(items) {
    if (state.scheduleSort === 'time') return sortedSchedules(items).map(scheduleCard).join('');
    const orderedTypes = [...state.activityTypes].sort((a, b) => Number(a.priority) - Number(b.priority));
    return orderedTypes.map((type) => {
      const matching = sortedSchedules(items.filter((item) => item.activity_type_id === type.id));
      if (!matching.length) return '';
      return `<section class="agenda-category" style="--category-color:${escapeAttribute(type.color)}"><h3><span></span>${escapeHtml(type.name)} <small>Prioritas ${Number(type.priority)}</small></h3>${matching.map(scheduleCard).join('')}</section>`;
    }).join('');
  }
  function scheduleCard(item) {
    const typeColor = item.activity_type_color || '#4a8298';
    const originalDate = item.original_occurrence_date || item.occurrence_date;
    return `<article class="schedule-item">
      <span class="schedule-time">${String(item.start_time).slice(0, 5)}</span><span class="schedule-rule" style="background:${escapeAttribute(typeColor)}"></span>
      <div class="schedule-copy"><button type="button" class="schedule-title" data-show-schedule="${escapeAttribute(item.id)}" data-original-date="${escapeAttribute(originalDate)}">${escapeHtml(item.title)}</button><span>${escapeHtml(item.activity_type_name || 'Kegiatan')} · ${String(item.end_time).slice(0, 5)}${item.is_routine ? ' · Rutin' : ''}</span>
        <span class="status-badge" data-schedule-status data-date="${escapeAttribute(item.occurrence_date)}" data-start="${escapeAttribute(item.start_time)}" data-end="${escapeAttribute(item.end_time)}">${scheduleStatus(item)}</span>
        <div class="schedule-actions"><button type="button" class="text-btn" data-edit="${escapeAttribute(item.id)}">Ubah</button><button type="button" class="text-btn" data-delete="${escapeAttribute(item.id)}">Hapus</button></div>
      </div>
    </article>`;
  }
  function tint(hex) {
    const match = /^#([0-9a-f]{6})$/i.exec(hex || '');
    if (!match) return '#e8f2f5';
    const value = Number.parseInt(match[1], 16);
    const channel = (shift) => Math.round(((value >> shift) & 255) * .14 + 255 * .86);
    return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
  }
  function minutesBetween(start, end) {
    const [startHour, startMinute] = String(start).split(':').map(Number);
    const [endHour, endMinute] = String(end).split(':').map(Number);
    return endHour * 60 + endMinute - (startHour * 60 + startMinute);
  }
  function bindCalendar() {
    document.querySelectorAll('.calendar-day[data-date]').forEach((button) => button.addEventListener('click', () => {
      state.selectedDate = button.dataset.date;
      const selected = new Date(`${state.selectedDate}T00:00:00`);
      if (selected.getMonth() !== state.month.getMonth() || selected.getFullYear() !== state.month.getFullYear()) {
        state.month = startOfMonth(selected);
      }
      renderCalendar();
    }));
    document.querySelector('[data-agenda-add]').addEventListener('click', () => openScheduleDialog());
    document.querySelector('#agenda-sort').addEventListener('change', (event) => {
      state.scheduleSort = event.target.value;
      renderCalendar();
    });
    document.querySelectorAll('[data-show-schedule]').forEach((button) => button.addEventListener('click', () => {
      const item = state.schedules.find((schedule) => schedule.id === button.dataset.showSchedule
        && (schedule.original_occurrence_date || schedule.occurrence_date) === button.dataset.originalDate);
      if (item) showScheduleDetails(item);
    }));
    document.querySelectorAll('.schedule-item [data-edit]').forEach((button) => {
      button.addEventListener('click', () => editSchedule(button.dataset.edit));
    });
    document.querySelectorAll('.schedule-item [data-delete]').forEach((button) => {
      button.addEventListener('click', () => deleteSchedule(button.dataset.delete));
    });
    document.querySelector('[data-action="prev-month"]').addEventListener('click', () => moveMonth(-1));
    document.querySelector('[data-action="next-month"]').addEventListener('click', () => moveMonth(1));
    document.querySelector('#calendar-month').addEventListener('change', (event) => {
      state.month = new Date(state.month.getFullYear(), Number(event.target.value), 1);
      state.selectedDate = dateString(state.month);
      refreshCalendar();
    });
    document.querySelector('#calendar-year').addEventListener('change', (event) => {
      state.month = new Date(Number(event.target.value), state.month.getMonth(), 1);
      state.selectedDate = dateString(state.month);
      refreshCalendar();
    });
  }
  async function refreshCalendar() {
    try { await loadData(); renderCalendar(); } catch (error) { notify(error.message, true); }
  }
  function showDayDetails(date, schedules) {
    dialog.innerHTML = `<section class="day-details">
      <header><h2>${formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2><button class="dialog-close" data-close aria-label="Tutup">×</button></header>
      <div class="details-list">${schedules.map((item) => `<article class="detail-event"><span class="detail-event-dot" style="background:${escapeAttribute(item.color || item.activity_type_color || '#da262d')}"></span><div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.activity_type_name)} · ${String(item.start_time).slice(0, 5)}–${String(item.end_time).slice(0, 5)}</small></div><button class="text-btn" data-edit="${escapeAttribute(item.id)}">Ubah</button><button class="text-btn" data-delete="${escapeAttribute(item.id)}">Hapus</button></article>`).join('')}</div>
      <button class="primary-btn" data-add-day>Tambah jadwal</button>
    </section>`;
    dialog.showModal();
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.querySelector('[data-add-day]').addEventListener('click', () => { dialog.close(); openScheduleDialog(); });
    dialog.querySelectorAll('[data-edit]').forEach((button) => button.addEventListener('click', () => {
      dialog.close();
      editSchedule(button.dataset.edit);
    }));
    dialog.querySelectorAll('[data-delete]').forEach((button) => button.addEventListener('click', () => {
      dialog.close();
      deleteSchedule(button.dataset.delete);
    }));
  }
  function showScheduleDetails(item) {
    const color = item.activity_type_color || '#4a8298';
    dialog.innerHTML = `<section class="day-details schedule-details">
      <header><h2>${escapeHtml(item.title)}</h2><button class="dialog-close" data-close aria-label="Tutup">×</button></header>
      <div class="schedule-detail-category"><span class="category-dot" style="background:${escapeAttribute(color)}"></span>${escapeHtml(item.activity_type_name || 'Kegiatan')} · Prioritas ${Number(item.priority || 1)}</div>
      <p class="schedule-detail-date">${formatDate(item.occurrence_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
      <p class="schedule-detail-time">${String(item.start_time).slice(0, 5)}–${String(item.end_time).slice(0, 5)}</p>
      <p class="status-badge status-${scheduleStatus(item).toLowerCase().replace(' ', '-')}" data-schedule-status data-date="${escapeAttribute(item.occurrence_date)}" data-start="${escapeAttribute(item.start_time)}" data-end="${escapeAttribute(item.end_time)}">${scheduleStatus(item)}</p>
      <h3>Catatan</h3><p class="schedule-detail-note">${escapeHtml(item.description || 'Tidak ada catatan.')}</p>
      <div class="dialog-actions"><button class="secondary-btn" data-close type="button">Tutup</button><button class="primary-btn" data-edit-detail type="button">Ubah jadwal</button></div>
    </section>`;
    dialog.showModal();
    dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => dialog.close()));
    dialog.querySelector('[data-edit-detail]').addEventListener('click', () => {
      dialog.close();
      editSchedule(item.id);
    });
  }
  async function moveMonth(amount) {
    state.month = new Date(state.month.getFullYear(), state.month.getMonth() + amount, 1);
    const selected = new Date(`${state.selectedDate}T00:00:00`);
    if (selected.getMonth() !== state.month.getMonth() || selected.getFullYear() !== state.month.getFullYear()) {
      state.selectedDate = dateString(state.month);
    }
    try { await loadData(); renderCalendar(); } catch (error) { notify(error.message, true); }
  }
  function openScheduleDialog(schedule = null) {
    if (!state.activityTypes.length) {
      notify('Tambahkan kategori sebelum membuat jadwal.', true);
      return;
    }
    const recurring = schedule ? Boolean(schedule.is_routine) : false;
    const repeatType = schedule?.repeat_type && schedule.repeat_type !== 'none' ? schedule.repeat_type : 'weekly';
    const chosenDays = Array.isArray(schedule?.repeat_days) ? schedule.repeat_days.map(Number) : [];
    dialog.innerHTML = `<form class="dialog-content" id="schedule-form">
      <div class="dialog-heading"><h2>${schedule ? 'Ubah kegiatan' : 'Tambah kegiatan'}</h2><button class="dialog-close" type="button" data-close aria-label="Tutup">×</button></div>
      <div class="field"><label for="schedule-title">Nama kegiatan</label><input id="schedule-title" name="title" maxlength="150" value="${escapeAttribute(schedule?.title || '')}" required></div>
      <div class="field"><label for="schedule-type">Kategori</label><select id="schedule-type" name="activity_type_id" required>${state.activityTypes.map((type) => `<option value="${escapeAttribute(type.id)}" ${schedule?.activity_type_id === type.id ? 'selected' : ''}>${escapeHtml(type.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="schedule-description">Catatan <span class="muted">(opsional)</span></label><textarea id="schedule-description" name="description" maxlength="2000">${escapeHtml(schedule?.description || '')}</textarea></div>
      <div class="field"><label for="schedule-date">Tanggal</label><input id="schedule-date" name="schedule_date" type="date" value="${escapeAttribute(schedule?.schedule_date || state.selectedDate)}" required></div>
      <div class="field-row">
        <div class="field"><label for="start-time">Mulai</label><input id="start-time" name="start_time" type="time" value="${escapeAttribute(String(schedule?.start_time || '09:00').slice(0, 5))}" required></div>
        <div class="field"><label for="end-time">Selesai</label><input id="end-time" name="end_time" type="time" value="${escapeAttribute(String(schedule?.end_time || '10:00').slice(0, 5))}" required></div>
      </div>
      <div class="field"><label class="routine-toggle" for="is-routine"><input id="is-routine" name="is_routine" type="checkbox" ${recurring ? 'checked' : ''}><span>Jadwalkan berulang</span></label></div>
      <div class="routine-options ${recurring ? 'visible' : ''}">
        <div class="field"><label for="repeat-type">Pola pengulangan</label><select id="repeat-type" name="repeat_type"><option value="daily" ${repeatType === 'daily' ? 'selected' : ''}>Setiap hari</option><option value="weekly" ${repeatType === 'weekly' ? 'selected' : ''}>Setiap minggu</option><option value="monthly" ${repeatType === 'monthly' ? 'selected' : ''}>Setiap bulan</option></select></div>
        <div id="repeat-days" class="day-checks">${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((day, index) => `<label><input name="repeat_days" type="checkbox" value="${index + 1}" ${chosenDays.includes(index + 1) ? 'checked' : ''}>${day}</label>`).join('')}</div>
        <p class="muted routine-note">Pengulangan berakhir otomatis setelah 1 tahun.</p>
      </div>
      <p class="error-text" id="schedule-error" role="alert"></p>
      <div class="dialog-actions"><button class="secondary-btn" type="button" data-close>Batal</button><button class="primary-btn" type="submit">${schedule ? 'Simpan perubahan' : 'Simpan jadwal'}</button></div>
    </form>`;
    dialog.showModal();
    dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => dialog.close()));
    const routine = dialog.querySelector('#is-routine');
    const options = dialog.querySelector('.routine-options');
    const repeatSelect = dialog.querySelector('#repeat-type');
    const updateRepeatControls = () => {
      options.classList.toggle('visible', routine.checked);
      dialog.querySelector('#repeat-days').style.display = repeatSelect.value === 'weekly' && routine.checked ? 'flex' : 'none';
    };
    routine.addEventListener('change', updateRepeatControls);
    repeatSelect.addEventListener('change', updateRepeatControls);
    updateRepeatControls();
    dialog.querySelector('#schedule-form').addEventListener('submit', (event) => submitSchedule(event, schedule));
  }
  async function editSchedule(id) {
    try {
      const result = await request(`/schedules/${encodeURIComponent(id)}`);
      openScheduleDialog(result.data.schedule);
    } catch (error) { notify(error.message, true); }
  }
  async function submitSchedule(event, schedule) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    data.is_routine = form.elements.is_routine.checked;
    if (data.is_routine) {
      data.repeat_days = [...form.querySelectorAll('[name="repeat_days"]:checked')].map((input) => Number(input.value));
    } else {
      data.repeat_type = 'none';
      data.repeat_days = [];
    }
    const errorNode = form.querySelector('#schedule-error');
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    const endpoint = schedule ? `/schedules/${encodeURIComponent(schedule.id)}` : '/schedules';
    const method = schedule ? 'PUT' : 'POST';
    let allowNextDay = false;
    try {
      while (true) {
        try {
          await request(endpoint, {
            method,
            body: JSON.stringify({ ...data, allow_next_day: allowNextDay }),
          });
          break;
        } catch (error) {
          const move = error.details?.move;
          if (!allowNextDay && error.details?.requires_confirmation && move) {
            const confirmed = window.confirm(
              `${move.title} perlu dipindahkan dari ${formatDate(move.from)} ke ${formatDate(move.to)} karena bentrok. Lanjutkan?`
            );
            if (confirmed) {
              allowNextDay = true;
              continue;
            }
          }
          throw error;
        }
      }
      dialog.close();
      notify(schedule ? 'Jadwal berhasil diperbarui.' : 'Jadwal berhasil ditambahkan.');
      state.selectedDate = data.schedule_date;
      state.month = startOfMonth(new Date(`${data.schedule_date}T00:00:00`));
      await loadData();
      state.view = 'calendar';
      renderShell();
    } catch (error) {
      errorNode.textContent = error.message;
      submit.disabled = false;
    }
  }
  async function deleteSchedule(id) {
    const schedule = state.schedules.find((item) => item.id === id);
    const prompt = schedule?.is_routine ? 'Jadwal ini berulang. Hapus seluruh serinya?' : 'Hapus jadwal ini?';
    if (!window.confirm(prompt)) return;
    try {
      await request(`/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' });
      notify('Jadwal berhasil dihapus.');
      await loadData();
      state.view = 'calendar';
      renderShell();
    } catch (error) { notify(error.message, true); }
  }
  function renderSearch() {
    const groups = new Map();
    sortedSchedules(state.searchResults).forEach((item) => {
      const current = groups.get(item.occurrence_date) || [];
      current.push(item);
      groups.set(item.occurrence_date, current);
    });
    document.querySelector('#content').innerHTML = `
      <section class="search-page">
        <form class="search-box" id="schedule-search-form">
          <input id="schedule-search-input" type="search" value="${escapeAttribute(state.search)}" placeholder="Cari nama kegiatan atau kategori..." aria-label="Cari nama kegiatan atau kategori">
          <button type="submit" aria-label="Cari">⌕</button>
        </form>
        <div class="search-results">
          ${groups.size ? [...groups.entries()].map(([date, items]) => `<section class="search-date-group">
            <h2>${formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
            ${items.map((item) => `<button class="search-result-card" type="button" data-result-id="${escapeAttribute(item.id)}" data-result-original="${escapeAttribute(item.original_occurrence_date || item.occurrence_date)}" style="--schedule-color:${escapeAttribute(item.activity_type_color || '#4A8298')}">
              <span class="result-time">${String(item.start_time).slice(0, 5)} – ${String(item.end_time).slice(0, 5)}</span>
              <strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.activity_type_name)}</small>
            </button>`).join('')}
          </section>`).join('') : '<p class="search-empty">Jadwal tidak ditemukan</p>'}
        </div>
      </section>`;
    document.querySelector('#schedule-search-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      state.search = document.querySelector('#schedule-search-input').value.trim();
      try { await loadSearch(); renderSearch(); } catch (error) { notify(error.message, true); }
    });
    document.querySelectorAll('[data-result-id]').forEach((button) => button.addEventListener('click', () => {
      const item = state.searchResults.find((schedule) => schedule.id === button.dataset.resultId
        && (schedule.original_occurrence_date || schedule.occurrence_date) === button.dataset.resultOriginal);
      if (item) showScheduleDetails(item);
    }));
  }
  function renderCategories() {
    const counts = state.activityTypes.map((type) => ({
      type,
      count: state.schedules.filter((item) => item.activity_type_id === type.id).length,
    }));
    document.querySelector('#content').innerHTML = `
      <div class="page-heading"><div><h1>Kategori kegiatan</h1><p>Kelompokkan jadwal agar rencana harian lebih mudah dibaca.</p></div><div class="heading-actions"><button class="secondary-btn" data-view="settings">Kembali</button><button class="primary-btn" data-action="new-category">＋ Tambah kategori</button></div></div>
      <section class="panel view-panel"><div class="panel-heading"><h2>Semua kategori</h2><span class="muted">${state.activityTypes.length} kategori</span></div>
        ${state.activityTypes.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Nama kategori</th><th>Prioritas</th><th>Jadwal bulan ini</th><th>Aksi</th></tr></thead><tbody>${counts.sort((a, b) => Number(a.type.priority) - Number(b.type.priority)).map(({ type, count }) => `<tr><td><span class="type-pill"><span class="category-dot" style="background:${escapeAttribute(type.color)}"></span>${escapeHtml(type.name)}</span></td><td>Prioritas ${Number(type.priority)}</td><td>${count}</td><td><div class="category-controls"><button class="text-btn" data-edit-category="${escapeAttribute(type.id)}">Ubah</button><button class="text-btn" data-delete-category="${escapeAttribute(type.id)}">Hapus</button></div></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state">Belum ada kategori kegiatan.</div>'}
      </section>`;
    document.querySelector('[data-action="new-category"]').addEventListener('click', () => openCategoryDialog());
    document.querySelector('[data-view="settings"]').addEventListener('click', () => changeView('settings'));
    document.querySelectorAll('[data-edit-category]').forEach((button) => button.addEventListener('click', () => openCategoryDialog(state.activityTypes.find((item) => item.id === button.dataset.editCategory))));
    document.querySelectorAll('[data-delete-category]').forEach((button) => button.addEventListener('click', () => deleteCategory(button.dataset.deleteCategory)));
  }
  function openCategoryDialog(category = null) {
    if (!category && state.activityTypes.length >= 20) {
      notify('Maksimal 20 kategori. Hapus kategori untuk menambahkan yang baru.', true);
      return;
    }
    const occupied = new Set(state.activityTypes
      .filter((item) => item.id !== category?.id)
      .map((item) => Number(item.priority)));
    const defaultPriority = category?.priority || Array.from({ length: 20 }, (_, index) => index + 1)
      .find((priority) => !occupied.has(priority)) || 1;
    dialog.innerHTML = `<form class="dialog-content" id="category-form">
      <div class="dialog-heading"><h2>${category ? 'Ubah kategori' : 'Tambah kategori'}</h2><button class="dialog-close" type="button" data-close aria-label="Tutup">×</button></div>
      <div class="field"><label for="category-name">Nama kategori</label><input id="category-name" name="name" maxlength="80" value="${escapeAttribute(category?.name || '')}" required></div>
      <div class="field-row"><div class="field"><label for="category-color">Warna</label><input id="category-color" name="color" type="color" value="${escapeAttribute(category?.color || '#4A8298')}" required></div>
        <div class="field"><label for="category-priority">Prioritas (1 paling tinggi)</label><select id="category-priority" name="priority">${Array.from({ length: 20 }, (_, index) => index + 1).map((priority) => `<option value="${priority}" ${priority === Number(defaultPriority) ? 'selected' : ''} ${!category && occupied.has(priority) ? 'disabled' : ''}>${priority}${occupied.has(priority) && category ? ' · tukar prioritas' : ''}</option>`).join('')}</select></div></div>
      ${!category && state.activityTypes.length >= 20 ? '<p class="error-text">Maksimal 20 kategori. Hapus kategori untuk menambahkan yang baru.</p>' : ''}
      <p class="error-text" id="category-error" role="alert"></p>
      <div class="dialog-actions"><button class="secondary-btn" type="button" data-close>Batal</button><button class="primary-btn" type="submit">Simpan kategori</button></div>
    </form>`;
    dialog.showModal();
    dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => dialog.close()));
    dialog.querySelector('#category-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form).entries());
      data.priority = Number(data.priority);
      try {
        await request(category ? `/activity-types/${encodeURIComponent(category.id)}` : '/activity-types', {
          method: category ? 'PUT' : 'POST',
          body: JSON.stringify(data),
        });
        dialog.close();
        await loadData();
        renderCategories();
        notify(category ? 'Kategori berhasil diperbarui.' : 'Kategori berhasil ditambahkan.');
      } catch (error) { form.querySelector('#category-error').textContent = error.message; }
    });
  }
  async function deleteCategory(id) {
    if (!window.confirm('Hapus kategori ini? Kategori yang masih digunakan pada jadwal tidak dapat dihapus.')) return;
    try {
      await request(`/activity-types/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadData();
      renderCategories();
      notify('Kategori berhasil dihapus.');
    } catch (error) { notify(error.message, true); }
  }
  function defaultPeriod() {
    const first = startOfMonth(new Date());
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    return { from: dateString(first), to: dateString(last) };
  }
  async function updateRecapView() {
    const { from, to } = defaultPeriod();
    await loadRecap(from, to);
  }
  function updateRecapSummary(recap) {
    const summary = document.querySelector('#recap-summary');
    if (!summary) return;
    summary.innerHTML = `<strong>${Number(recap.total_activities)} Jadwal</strong><span>${Number(recap.total_hours || 0)} jam · ${recap.by_activity_type?.length || 0} kategori</span>`;
  }
  async function refreshRecapSummary() {
    const from = document.querySelector('#recap-from').value;
    const to = document.querySelector('#recap-to').value;
    const summary = document.querySelector('#recap-summary');
    if (!from || !to) {
      state.recapRequestId++;
      return;
    }
    if (from > to) {
      state.recapRequestId++;
      summary.textContent = 'Tanggal selesai harus setelah tanggal mulai.';
      return;
    }
    summary.textContent = 'Memperbarui ringkasan...';
    try {
      if (await loadRecap(from, to)) updateRecapSummary(state.recap);
    } catch (error) {
      summary.textContent = `Gagal memperbarui ringkasan: ${error.message}`;
      notify(error.message, true);
    }
  }
  function renderRecap() {
    const period = state.recap?.period || defaultPeriod();
    const recap = state.recap || { total_activities: 0, total_hours: 0, total_minutes: 0, schedules: [], by_activity_type: [] };
    document.querySelector('#content').innerHTML = `
      <section class="recap-page">
        <form class="recap-card" id="recap-filter">
          <label class="recap-label" for="recap-from">Tanggal Mulai</label><input id="recap-from" name="from" type="date" value="${escapeAttribute(period.from)}" required>
          <label class="recap-label" for="recap-to">Tanggal Selesai</label><input id="recap-to" name="to" type="date" value="${escapeAttribute(period.to)}" required>
          <label class="recap-label" for="recap-format">Tipe File</label><select id="recap-format" name="format"><option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV</option><option value="pdf">PDF</option><option value="docx">Word (.docx)</option></select>
          <button class="recap-button recap-refresh" type="submit">Tampilkan Rekap</button>
          <button class="recap-button" type="button" id="recap-download">Unduh Rekap</button>
          <div class="recap-summary" id="recap-summary"><strong>${Number(recap.total_activities)} Jadwal</strong><span>${Number(recap.total_hours || 0)} jam · ${recap.by_activity_type?.length || 0} kategori</span></div>
        </form>
      </section>`;
    document.querySelector('#recap-filter').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const from = form.get('from');
      const to = form.get('to');
      if (from > to) {
        state.recapRequestId++;
        document.querySelector('#recap-summary').textContent = 'Tanggal selesai harus setelah tanggal mulai.';
        notify('Tanggal awal harus sebelum tanggal akhir.', true);
        return;
      }
      try {
        if (await loadRecap(from, to)) updateRecapSummary(state.recap);
      } catch (error) {
        document.querySelector('#recap-summary').textContent = `Gagal memperbarui ringkasan: ${error.message}`;
        notify(error.message, true);
      }
    });
    document.querySelector('#recap-from').addEventListener('change', refreshRecapSummary);
    document.querySelector('#recap-to').addEventListener('change', refreshRecapSummary);
    document.querySelector('#recap-download').addEventListener('click', () => exportRecap(document.querySelector('#recap-format').value));
  }
  async function exportRecap(format) {
    const from = document.querySelector('#recap-from').value;
    const to = document.querySelector('#recap-to').value;
    try {
      const response = await fetch(`${API_BASE}/recap/export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&format=${encodeURIComponent(format)}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || 'Gagal mengunduh rekap.');
      }
      const blob = await response.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `rekap-jadwal-craft-${from}-sampai-${to}.${format}`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) { notify(error.message, true); }
  }
  function renderSettings() {
    const notificationPermission = 'Notification' in window ? Notification.permission : 'unsupported';
    const pushStatus = state.pushEnabled
      ? 'Notifikasi push aktif untuk perangkat ini.'
      : notificationPermission === 'denied'
        ? 'Notifikasi diblokir oleh browser. Izinkan untuk situs ini melalui ikon pengaturan/gembok di address bar, lalu muat ulang halaman.'
        : notificationPermission === 'granted'
          ? 'Izin aktif; notifikasi browser tampil saat aplikasi berjalan. Push saat browser tertutup perlu VAPID.'
          : 'Izin notifikasi diminta setelah tombol aktivasi ditekan.';
    document.querySelector('#content').innerHTML = `
      <section class="settings-page">
        <div class="settings-card-figma">
          <h1>Pengaturan</h1>
          <label class="setting-toggle"><span>Aktifkan Pengingat</span><input id="reminder-enabled" type="checkbox" ${state.settings.enabled ? 'checked' : ''}></label>
          <label class="recap-label" for="reminder-minutes">Ingatkan (menit sebelum jadwal)</label>
          <input id="reminder-minutes" type="number" min="0" max="10080" value="${Number(state.settings.reminder_minutes)}">
          <button class="recap-button" id="save-settings">Simpan Pengaturan</button>
          <button class="recap-button settings-secondary" id="enable-push">${state.pushEnabled ? 'Perbarui Notifikasi Perangkat' : 'Aktifkan Notifikasi Perangkat'}</button>
          <p class="push-status">${pushStatus}</p>
          <details class="install-guidance"><summary>Pasang di layar utama</summary><p><strong>Android:</strong> buka menu browser (⋮), lalu pilih “Install app” atau “Tambahkan ke layar utama”.</p><p><strong>iPhone:</strong> buka situs ini di Safari, tekan tombol Bagikan, lalu pilih “Add to Home Screen”. Notifikasi iPhone memerlukan iOS 16.4+, aplikasi sudah ditambahkan ke layar utama, dan situs menggunakan HTTPS.</p></details>
          <button class="recap-button settings-secondary" id="manage-categories">Kategori Kegiatan</button>
          <p class="account-name">${escapeHtml(state.user.username)} · ${escapeHtml(state.user.email)}</p>
          <section class="account-actions">
            <h2>Akun</h2>
            <button class="recap-button settings-secondary" id="change-account-username">Ganti Username</button>
            <button class="recap-button settings-secondary" id="change-account-password">Ganti Password</button>
            <button class="recap-button settings-secondary" id="delete-account-data">Hapus Data Jadwal</button>
            <button class="recap-button account-danger" id="delete-account">Hapus Akun</button>
          </section>
          <button class="logout-link" id="logout-settings">Keluar</button>
        </div>
      </section>`;
    document.querySelector('#save-settings').addEventListener('click', saveSettings);
    document.querySelector('#enable-push').addEventListener('click', enablePushNotifications);
    document.querySelector('#logout-settings').addEventListener('click', logout);
    document.querySelector('#manage-categories').addEventListener('click', () => changeView('categories'));
    document.querySelector('#change-account-username').addEventListener('click', openChangeUsernameDialog);
    document.querySelector('#change-account-password').addEventListener('click', openChangePasswordDialog);
    document.querySelector('#delete-account-data').addEventListener('click', deleteAccountData);
    document.querySelector('#delete-account').addEventListener('click', deleteOwnAccount);
  }

  function renderAdminUsers() {
    const users = state.adminUsers;
    document.querySelector('#content').innerHTML = `
      <section class="admin-page">
        <header class="page-heading">
          <div><h1>Panel Admin</h1><p>Kelola akun dan pantau penggunaan pengingat.</p></div>
        </header>
        <div class="admin-stat-grid">
          <article class="admin-stat-card"><span>Total user</span><strong>${Number(state.adminSummary.totalUsers)}</strong><small>Semua akun terdaftar</small></article>
          <article class="admin-stat-card"><span>Push perangkat aktif</span><strong>${Number(state.adminSummary.pushEnabledUsers)}</strong><small>User yang mengaktifkan push di perangkat</small></article>
        </div>
        <section class="admin-panel">
          <div class="panel-heading"><div><h2>Daftar pengguna</h2><p class="admin-caption">Password hanya dapat direset oleh admin atau pemilik akun.</p></div></div>
          ${users.length ? `<div class="admin-user-list">${users.map((user) => `
            <article class="admin-user-card">
              <div class="admin-user-identity"><strong>${escapeHtml(user.username)}</strong><span>${escapeHtml(user.email)}</span></div>
              <div class="admin-user-meta"><span class="role-pill ${user.role === 'admin' ? 'role-admin' : ''}">${escapeHtml(user.role)}</span><span class="notification-pill ${user.push_notifications_enabled ? 'is-enabled' : ''}">${user.push_notifications_enabled ? 'Push aktif' : 'Push belum aktif'}</span></div>
              ${user.id === state.user.id ? '<span class="admin-self-label">Akun Anda</span>' : `<div class="admin-user-actions"><button class="secondary-btn" data-admin-password="${escapeAttribute(user.id)}">Ganti password</button><button class="danger-btn" data-admin-delete="${escapeAttribute(user.id)}">Hapus akun</button></div>`}
            </article>`).join('')}</div>` : '<p class="empty-state">Belum ada pengguna.</p>'}
          <div class="admin-pagination">
            <button class="secondary-btn" id="admin-previous" ${state.adminPagination.offset === 0 ? 'disabled' : ''}>Sebelumnya</button>
            <span>Menampilkan ${users.length ? state.adminPagination.offset + 1 : 0}–${state.adminPagination.offset + users.length} dari ${Number(state.adminSummary.totalUsers)}</span>
            <button class="secondary-btn" id="admin-next" ${state.adminPagination.hasMore ? '' : 'disabled'}>Berikutnya</button>
          </div>
        </section>
      </section>`;
    document.querySelectorAll('[data-admin-password]').forEach((button) => {
      button.addEventListener('click', () => {
        const user = users.find((item) => item.id === button.dataset.adminPassword);
        if (user) openAdminPasswordDialog(user);
      });
    });
    document.querySelectorAll('[data-admin-delete]').forEach((button) => {
      button.addEventListener('click', () => {
        const user = users.find((item) => item.id === button.dataset.adminDelete);
        if (user) deleteAdminUser(user);
      });
    });
    document.querySelector('#admin-previous').addEventListener('click', () => loadAdminUsers(Math.max(0, state.adminPagination.offset - state.adminPagination.limit)).then(renderAdminUsers).catch((error) => notify(error.message, true)));
    document.querySelector('#admin-next').addEventListener('click', () => loadAdminUsers(state.adminPagination.offset + state.adminPagination.limit).then(renderAdminUsers).catch((error) => notify(error.message, true)));
  }

  function openChangeUsernameDialog() {
    dialog.innerHTML = `
      <form class="dialog-content account-dialog" id="change-username-form">
        <div class="dialog-heading"><h2>Ganti username</h2><button class="dialog-close" type="button" data-close aria-label="Tutup">×</button></div>
        <div class="field"><label for="new-username">Username baru</label><input id="new-username" name="username" type="text" value="${escapeAttribute(state.user.username)}" minlength="3" maxlength="40" pattern="[A-Za-z0-9_.-]{3,40}" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
        <p class="error-text" id="username-error" role="alert"></p>
        <div class="dialog-actions"><button class="secondary-btn" type="button" data-close>Batal</button><button class="primary-btn" type="submit">Simpan username</button></div>
      </form>`;
    dialog.showModal();
    dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeDialog));
    dialog.querySelector('#change-username-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const username = new FormData(event.currentTarget).get('username').trim();
      const submit = event.currentTarget.querySelector('[type=submit]');
      const errorNode = dialog.querySelector('#username-error');
      submit.disabled = true;
      try {
        const result = await request('/users/me/username', {
          method: 'PATCH',
          body: JSON.stringify({ username }),
        });
        state.user = result.data.user;
        const welcomeName = document.querySelector('.topbar-welcome strong');
        if (welcomeName) welcomeName.textContent = state.user.username;
        closeDialog();
        renderSettings();
        notify(result.message);
      } catch (error) {
        errorNode.textContent = error.message;
        submit.disabled = false;
      }
    });
  }

  function openChangePasswordDialog() {
    dialog.innerHTML = `
      <form class="dialog-content account-dialog" id="change-password-form">
        <div class="dialog-heading"><h2>Ganti password</h2><button class="dialog-close" type="button" data-close aria-label="Tutup">×</button></div>
        <div class="field"><label for="current-password">Password saat ini</label><input id="current-password" name="currentPassword" type="password" autocomplete="current-password" required></div>
        <div class="field"><label for="new-password">Password baru</label><input id="new-password" name="newPassword" type="password" minlength="8" autocomplete="new-password" required></div>
        <div class="field"><label for="confirm-new-password">Ulangi password baru</label><input id="confirm-new-password" name="confirmPassword" type="password" minlength="8" autocomplete="new-password" required></div>
        <p class="error-text" id="password-error" role="alert"></p>
        <div class="dialog-actions"><button class="secondary-btn" type="button" data-close>Batal</button><button class="primary-btn" type="submit">Simpan password</button></div>
      </form>`;
    dialog.showModal();
    dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeDialog));
    dialog.querySelector('#change-password-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const newPassword = form.get('newPassword');
      const submit = event.currentTarget.querySelector('[type=submit]');
      const errorNode = dialog.querySelector('#password-error');
      if (newPassword !== form.get('confirmPassword')) {
        errorNode.textContent = 'Konfirmasi password baru tidak sama.';
        return;
      }
      submit.disabled = true;
      try {
        const result = await request('/users/me/password', {
          method: 'PATCH',
          body: JSON.stringify({ currentPassword: form.get('currentPassword'), newPassword }),
        });
        closeDialog();
        finishLocalLogout();
        notify(`${result.message} Silakan login kembali.`);
      } catch (error) {
        errorNode.textContent = error.message;
        submit.disabled = false;
      }
    });
  }

  async function deleteAccountData() {
    const confirmation = await showConfirmation({
      title: 'Hapus data jadwal?',
      message: 'Semua jadwal, kategori buatan, dan riwayat notifikasi akan dihapus. Kategori bawaan akan dibuat kembali. Akun Anda tetap aktif.',
      confirmLabel: 'Hapus data',
    });
    if (!confirmation) return;
    try {
      const result = await request('/users/me/data', { method: 'DELETE' });
      notify(result.message);
      await loadData();
    } catch (error) { notify(error.message, true); }
  }

  async function deleteOwnAccount() {
    const confirmation = await showConfirmation({
      title: 'Hapus akun permanen?',
      message: 'Akun dan semua data terkait akan dihapus permanen. Masukkan password saat ini untuk mengonfirmasi.',
      confirmLabel: 'Hapus akun',
      requirePassword: true,
    });
    if (!confirmation) return;
    try {
      const result = await request('/users/me', {
        method: 'DELETE',
        body: JSON.stringify({ password: confirmation.password }),
      });
      finishLocalLogout();
      notify(result.message);
    } catch (error) { notify(error.message, true); }
  }

  function openAdminPasswordDialog(user) {
    dialog.innerHTML = `
      <form class="dialog-content account-dialog" id="admin-password-form">
        <div class="dialog-heading"><h2>Ganti password pengguna</h2><button class="dialog-close" type="button" data-close aria-label="Tutup">×</button></div>
        <p class="dialog-copy">Akun: <strong>${escapeHtml(user.username)}</strong> (${escapeHtml(user.email)}). Semua sesi aktif pengguna akan dinonaktifkan.</p>
        <div class="field"><label for="admin-new-password">Password baru</label><input id="admin-new-password" name="newPassword" type="password" minlength="8" autocomplete="new-password" required></div>
        <div class="field"><label for="admin-confirm-password">Ulangi password baru</label><input id="admin-confirm-password" name="confirmPassword" type="password" minlength="8" autocomplete="new-password" required></div>
        <p class="error-text" id="admin-password-error" role="alert"></p>
        <div class="dialog-actions"><button class="secondary-btn" type="button" data-close>Batal</button><button class="primary-btn" type="submit">Simpan password</button></div>
      </form>`;
    dialog.showModal();
    dialog.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeDialog));
    dialog.querySelector('#admin-password-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const newPassword = form.get('newPassword');
      const errorNode = dialog.querySelector('#admin-password-error');
      const submit = event.currentTarget.querySelector('[type=submit]');
      if (newPassword !== form.get('confirmPassword')) {
        errorNode.textContent = 'Konfirmasi password baru tidak sama.';
        return;
      }
      submit.disabled = true;
      try {
        const result = await request(`/users/admin/users/${encodeURIComponent(user.id)}/password`, {
          method: 'PATCH',
          body: JSON.stringify({ newPassword }),
        });
        closeDialog();
        notify(result.message);
      } catch (error) {
        errorNode.textContent = error.message;
        submit.disabled = false;
      }
    });
  }

  async function deleteAdminUser(user) {
    const confirmation = await showConfirmation({
      title: 'Hapus akun pengguna?',
      message: `Akun ${user.username} (${user.email}) dan seluruh data terkait akan dihapus permanen.`,
      confirmLabel: 'Hapus akun',
    });
    if (!confirmation) return;
    try {
      const result = await request(`/users/admin/users/${encodeURIComponent(user.id)}`, { method: 'DELETE' });
      if (state.adminPagination.offset > 0 && state.adminUsers.length === 1) {
        state.adminPagination.offset = Math.max(0, state.adminPagination.offset - state.adminPagination.limit);
      }
      await loadAdminUsers(state.adminPagination.offset);
      renderAdminUsers();
      notify(result.message);
    } catch (error) { notify(error.message, true); }
  }
  async function saveSettings() {
    const enabled = document.querySelector('#reminder-enabled').checked;
    const reminderMinutes = Number(document.querySelector('#reminder-minutes').value);
    try {
      const result = await request('/notifications/settings', {
        method: 'PUT',
        body: JSON.stringify({ enabled, reminder_minutes: reminderMinutes }),
      });
      state.settings = result.data.settings;
      startReminderPolling();
      notify('Pengaturan pengingat tersimpan.');
    } catch (error) { notify(error.message, true); }
  }
  async function startReminderPolling() {
    clearInterval(state.reminderTimer);
    try {
      const result = await request('/notifications/settings');
      state.settings = result.data.settings;
      state.pushEnabled = false;
      if ('Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        state.pushEnabled = Boolean(registration && await registration.pushManager.getSubscription());
      }
      await checkReminders();
      state.reminderTimer = setInterval(checkReminders, 30_000);
    } catch (error) { notify(error.message, true); }
  }
  async function checkReminders() {
    if (!state.user || !state.settings.enabled || state.pushEnabled || state.reminderCheckRunning) return;
    state.reminderCheckRunning = true;
    try {
      const result = await request(`/notifications/upcoming?days=30&from=${dateString(new Date())}`);
      const data = result.data;
      if (!data.enabled) return;
      state.settings = { enabled: data.enabled, reminder_minutes: data.reminder_minutes };
      for (const schedule of data.schedules) {
        const key = `${schedule.id}:${schedule.occurrence_date}`;
        if (state.notifiedReminders.has(key)) continue;
        const startsAt = new Date(`${schedule.occurrence_date}T${String(schedule.start_time).slice(0, 5)}:00`);
        const minutesUntil = (startsAt.getTime() - Date.now()) / 60_000;
        if (minutesUntil < -1 || minutesUntil > Number(data.reminder_minutes)) continue;
        let status = 'failed';
        let message = 'Notifikasi browser tidak tersedia atau izinnya belum diberikan.';
        if ('Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
          const registration = await navigator.serviceWorker.ready;
          await registration.showNotification(schedule.title, {
            body: `${schedule.activity_type_name} · ${String(schedule.start_time).slice(0, 5)} mulai`,
            icon: '/images/pwa-192.png',
            badge: '/images/pwa-192.png',
            tag: key,
            data: { url: '/' },
          });
          status = 'shown';
          message = 'Pengingat kegiatan ditampilkan.';
        }
        state.notifiedReminders.add(key);
        try {
          await request('/notifications/logs', {
            method: 'POST',
            body: JSON.stringify({
              schedule_id: schedule.id,
              occurrence_date: schedule.occurrence_date,
              status,
              message,
            }),
          });
        } catch (error) { notify(`Pengingat tidak tercatat: ${error.message}`, true); }
      }
    } catch (error) { notify(`Gagal memeriksa pengingat: ${error.message}`, true); }
    finally { state.reminderCheckRunning = false; }
  }
  function decodeApplicationServerKey(value) {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(base64 + '='.repeat((4 - base64.length % 4) % 4));
    return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
  }
  async function enablePushNotifications() {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      notify('Browser ini tidak mendukung notifikasi push. Coba Chrome, Firefox, atau Safari versi terbaru.', true);
      return;
    }
    if (Notification.permission === 'denied') {
      notify('Izin notifikasi diblokir. Klik ikon gembok/pengaturan situs di address bar, ubah Notifikasi menjadi Izinkan, lalu muat ulang halaman.', true);
      return;
    }
    try {
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission !== 'granted') {
        notify('Izin notifikasi belum diberikan. Izinkan notifikasi dari pengaturan situs browser.', true);
        return;
      }
      state.notifiedReminders.clear();
      const config = await request('/notifications/push-config');
      if (!config.data.available) {
        const settings = await request('/notifications/settings', {
          method: 'PUT',
          body: JSON.stringify({
            enabled: true,
            reminder_minutes: Number(document.querySelector('#reminder-minutes').value),
          }),
        });
        state.settings = settings.data.settings;
        state.pushEnabled = false;
        startReminderPolling();
        renderSettings();
        notify('Izin aktif untuk notifikasi saat aplikasi berjalan. Untuk push saat tertutup, atur VAPID keys di .env.', true);
        return;
      }
      const registration = await navigator.serviceWorker.register('/service-worker.js');
      const applicationServerKey = decodeApplicationServerKey(config.data.public_key);
      state.pushEnabled = false;
      let subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await request('/notifications/push-subscriptions', {
          method: 'DELETE',
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        if (!await subscription.unsubscribe()) {
          throw new Error('Subscription notifikasi lama gagal diperbarui.');
        }
      }
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
      await request('/notifications/push-subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          subscription: subscription.toJSON(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        }),
      });
      const settings = await request('/notifications/settings', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: true,
          reminder_minutes: Number(document.querySelector('#reminder-minutes').value),
        }),
      });
      state.settings = settings.data.settings;
      state.pushEnabled = true;
      startReminderPolling();
      renderSettings();
      notify('Notifikasi perangkat berhasil diaktifkan.');
    } catch (error) {
      notify(`Gagal mengaktifkan notifikasi: ${error.message}`, true);
    }
  }
  function finishLocalLogout() {
    clearToken();
    state.user = null;
    state.schedules = [];
    state.activityTypes = [];
    state.adminUsers = [];
    state.view = 'calendar';
    clearInterval(state.reminderTimer);
    clearInterval(state.statusTimer);
    renderLanding();
  }
  async function logout() {
    try { await request('/auth/logout', { method: 'POST' }); }
    catch (error) { if (error.status !== 401) notify(error.message, true); }
    finishLocalLogout();
  }
  async function initialize() {
    API_BASE = await resolveApiBase();
    if ('serviceWorker' in navigator) {
      try { await navigator.serviceWorker.register('/service-worker.js'); }
      catch (error) { console.error('Gagal mendaftarkan service worker:', error.message); }
    }
    const token = getToken();
    if (!token) { renderLanding(); return; }
    try {
      const result = await request('/auth/me');
      state.user = result.data.user;
      await enterApp();
    } catch (error) {
      clearToken();
      renderLanding();
      if (error.status !== 401) notify(error.message, true);
    }
  }
  initialize();
})();
