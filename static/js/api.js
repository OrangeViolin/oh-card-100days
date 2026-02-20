const API = {
    getToken() {
        return localStorage.getItem('auth_token');
    },
    setToken(token) {
        localStorage.setItem('auth_token', token);
    },
    clearToken() {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_username');
    },
    _headers() {
        const h = {};
        const t = this.getToken();
        if (t) h['Authorization'] = 'Bearer ' + t;
        return h;
    },

    async get(url) {
        try {
            const resp = await fetch(url, { headers: this._headers() });
            if (resp.status === 401) {
                this.clearToken();
                if (typeof showAuthView === 'function') showAuthView();
                throw new Error('请先登录');
            }
            if (!resp.ok) {
                const err = await resp.json().catch(() => ({ detail: '请求失败' }));
                throw new Error(err.detail || `HTTP ${resp.status}`);
            }
            return resp.json();
        } catch (e) {
            if (e.message === 'Failed to fetch') throw new Error('无法连接服务器，请检查网络');
            throw e;
        }
    },

    async post(url, data) {
        try {
            const resp = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...this._headers() },
                body: JSON.stringify(data),
            });
            if (resp.status === 401) {
                this.clearToken();
                if (typeof showAuthView === 'function') showAuthView();
                throw new Error('请先登录');
            }
            if (!resp.ok) {
                const err = await resp.json().catch(() => ({ detail: '请求失败' }));
                throw new Error(err.detail || `HTTP ${resp.status}`);
            }
            return resp.json();
        } catch (e) {
            if (e.message === 'Failed to fetch') throw new Error('无法连接服务器，请检查网络');
            throw e;
        }
    }
};

function showError(msg) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast-msg error';
    toast.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg><span>${escapeHtml(msg)}</span>`;
    container.appendChild(toast);
    setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 300); }, 3500);
}

function showSuccess(msg) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast-msg success';
    toast.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg><span>${escapeHtml(msg)}</span>`;
    container.appendChild(toast);
    setTimeout(() => { toast.style.opacity = '0'; setTimeout(() => toast.remove(), 300); }, 3000);
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function logError(context, error) {
    console.error(`[${context}]`, error);
}
