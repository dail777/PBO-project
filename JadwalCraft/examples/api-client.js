/*
 * Contoh helper frontend untuk memanggil backend ARAHIN.
 * Salin file ini ke folder JavaScript frontend atau sesuaikan API_BASE_URL.
 */
(function () {
  const API_BASE_URL = 'http://localhost:3000/api';
  const TOKEN_KEY = 'arahin_token';

  async function request(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && !(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (token) headers.Authorization = `Bearer ${token}`;

    const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
    const contentType = response.headers.get('content-type') || '';
    const result = contentType.includes('application/json')
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      const error = new Error(result.message || 'Permintaan gagal.');
      error.status = response.status;
      error.details = result.details;
      throw error;
    }
    return result;
  }

  window.ArahInAPI = {
    request,
    async register(data) {
      const result = await request('/auth/register', { method: 'POST', body: JSON.stringify(data) });
      sessionStorage.setItem(TOKEN_KEY, result.data.token);
      return result.data.user;
    },
    async login(data) {
      const result = await request('/auth/login', { method: 'POST', body: JSON.stringify(data) });
      sessionStorage.setItem(TOKEN_KEY, result.data.token);
      return result.data.user;
    },
    async logout() {
      try { await request('/auth/logout', { method: 'POST' }); }
      finally { sessionStorage.removeItem(TOKEN_KEY); }
    },
    me: () => request('/auth/me'),
    getActivityTypes: () => request('/activity-types'),
    createActivityType: (data) => request('/activity-types', { method: 'POST', body: JSON.stringify(data) }),
    updateActivityType: (id, data) => request(`/activity-types/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteActivityType: (id) => request(`/activity-types/${id}`, { method: 'DELETE' }),
    getSchedules: (from, to) => request(`/schedules?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
    createSchedule: (data) => request('/schedules', { method: 'POST', body: JSON.stringify(data) }),
    updateSchedule: (id, data) => request(`/schedules/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteSchedule: (id) => request(`/schedules/${id}`, { method: 'DELETE' }),
    getRecap: (from, to) => request(`/recap?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
    getNotificationSettings: () => request('/notifications/settings'),
    updateNotificationSettings: (data) => request('/notifications/settings', { method: 'PUT', body: JSON.stringify(data) }),
  };
})();
