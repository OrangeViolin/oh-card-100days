// ========== Static Data ==========
const CARDS = Array.from({length: 100}, (_, i) => ({
    id: i + 1,
    image: `static/cards/card_${String(i + 1).padStart(2, '0')}.jpg`
}));

const ACHIEVEMENTS = [
    {id: "first_step", name: "初窥门径", desc: "完成第1天练习", icon: "\u{1F331}", condition: 1},
    {id: "week_1", name: "七日筑基", desc: "连续完成7天练习", icon: "\u{1F33F}", condition: 7},
    {id: "half_month", name: "半月有成", desc: "完成15天练习", icon: "\u2618\uFE0F", condition: 15},
    {id: "stage_1", name: "筑基圆满", desc: "完成第一阶段30天", icon: "\u{1F332}", condition: 30},
    {id: "stage_2", name: "觉察深化", desc: "完成第二阶段60天", icon: "\u{1F333}", condition: 60},
    {id: "master", name: "百日筑基", desc: "完成全部100天练习", icon: "\u{1F451}", condition: 100},
];

const LOCAL_FEEDBACKS = [
    "感谢你今天的练习，每一次凝视都是与内心的对话。",
    "你的觉察力在不断成长，继续保持这份对自己的关注。",
    "今天的练习很有深度，你正在建立与内在自我更深的连接。",
    "每一天的坚持都在为你的内在世界添砖加瓦。",
    "你的投射展现了丰富的内心世界，继续探索吧。",
    "你正在学会用全新的视角重新看世界，这是一份珍贵的礼物。",
    "每张卡牌都是一面镜子，映照出你内心最真实的样子。",
];

// ========== localStorage API (replaces server) ==========
const API = {
    getToken() { return localStorage.getItem('oh_token'); },
    setToken(token) { localStorage.setItem('oh_token', token); },
    clearToken() { localStorage.removeItem('oh_token'); localStorage.removeItem('auth_username'); localStorage.removeItem('auth_nickname'); },

    _getUsers() { return JSON.parse(localStorage.getItem('oh_users') || '{}'); },
    _saveUsers(u) { localStorage.setItem('oh_users', JSON.stringify(u)); },

    _currentUser() {
        const token = this.getToken();
        if (!token) return null;
        const users = this._getUsers();
        return (token in users) ? token : null;
    },

    _requireUser() {
        const u = this._currentUser();
        if (!u) throw {status: 401, message: '请先登录'};
        return u;
    },

    _getUserData(username) {
        const raw = localStorage.getItem('oh_data_' + username);
        if (raw) return JSON.parse(raw);
        return {start_date: null, current_day: 0, stars: 0, streak: 0, records: [], achievements: [], card_schedule: []};
    },

    _saveUserData(username, data) {
        localStorage.setItem('oh_data_' + username, JSON.stringify(data));
    },

    _generateSchedule() {
        const ids = Array.from({length: 100}, (_, i) => i + 1);
        for (let i = ids.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        return ids;
    },

    // ========== API.get / API.post ==========
    async get(url) {
        try {
            if (url === '/api/me') {
                const u = this._requireUser();
                const users = this._getUsers();
                const nickname = (users[u] && users[u].nickname) || u;
                return {username: u, nickname: nickname};
            }
            if (url === '/api/progress') {
                const u = this._requireUser(), d = this._getUserData(u);
                const completed = d.records.length;
                return {
                    current_day: completed < 100 ? completed + 1 : 100,
                    completed_days: completed, stars: d.stars, streak: d.streak,
                    stage: completed < 30 ? 1 : (completed < 60 ? 2 : 3),
                    achievements: d.achievements, start_date: d.start_date,
                    has_schedule: d.card_schedule.length > 0,
                };
            }
            if (url === '/api/today-card') {
                const u = this._requireUser(), d = this._getUserData(u);
                if (!d.card_schedule.length) { d.card_schedule = this._generateSchedule(); this._saveUserData(u, d); }
                const day = Math.min(d.records.length + 1, 100);
                const cardId = d.card_schedule[day - 1];
                return {day, card: CARDS.find(c => c.id === cardId)};
            }
            if (url === '/api/records') {
                return this._getUserData(this._requireUser()).records;
            }
            if (url.startsWith('/api/record/')) {
                const day = parseInt(url.split('/').pop());
                const rec = this._getUserData(this._requireUser()).records.find(r => r.day === day);
                if (!rec) throw {status: 404, message: '未找到该天记录'};
                return rec;
            }
            if (url === '/api/achievements') {
                const d = this._getUserData(this._requireUser());
                return ACHIEVEMENTS.map(a => ({...a, unlocked: (d.achievements || []).includes(a.id)}));
            }
            if (url.startsWith('/api/ai-feedback')) {
                const p = new URLSearchParams(url.split('?')[1] || '');
                const day = parseInt(p.get('day') || '1');
                return {feedback: LOCAL_FEEDBACKS[day % LOCAL_FEEDBACKS.length]};
            }
            if (url === '/api/export') {
                const u = this._requireUser();
                const d = this._getUserData(u);
                const users = this._getUsers();
                const nickname = (users[u] && users[u].nickname) || u;
                return {phone: u, nickname: nickname, data: d};
            }
            if (url === '/api/export-all') {
                const users = this._getUsers();
                const allData = {};
                for (const phone of Object.keys(users)) {
                    const d = this._getUserData(phone);
                    allData[phone] = {
                        nickname: users[phone].nickname || phone,
                        phone: phone,
                        registered: users[phone].created,
                        completed_days: d.records.length,
                        stars: d.stars,
                        streak: d.streak,
                        start_date: d.start_date,
                        records: d.records,
                        achievements: d.achievements
                    };
                }
                return allData;
            }
            throw new Error('Unknown endpoint');
        } catch (e) {
            if (e.status === 401) { this.clearToken(); if (typeof showAuthView === 'function') showAuthView(); }
            throw new Error(e.message || String(e));
        }
    },

    async post(url, data) {
        try {
            if (url === '/api/register') {
                const users = this._getUsers();
                if (data.phone in users) throw {status: 400, message: '该手机号已注册'};
                users[data.phone] = {nickname: data.nickname, created: new Date().toISOString()};
                this._saveUsers(users);
                return {token: data.phone, username: data.phone, nickname: data.nickname};
            }
            if (url === '/api/login') {
                const users = this._getUsers();
                const user = users[data.phone];
                if (!user) throw {status: 400, message: '该手机号未注册'};
                return {token: data.phone, username: data.phone, nickname: user.nickname};
            }
            if (url === '/api/practice') {
                const u = this._requireUser(), d = this._getUserData(u);
                if (!d.start_date) d.start_date = new Date().toISOString().split('T')[0];
                if (!d.card_schedule.length) d.card_schedule = this._generateSchedule();
                if (d.records.find(r => r.day === data.day)) throw {status: 400, message: '该天已有记录'};
                const card = CARDS.find(c => c.id === data.card_id);
                d.records.push({
                    day: data.day, card_id: data.card_id,
                    card_image: card ? card.image : '',
                    q_see: data.q_see, q_think: data.q_think,
                    q_feel: data.q_feel, q_discover: data.q_discover,
                    is_discovery: false, created_at: new Date().toISOString(),
                });
                d.current_day = Math.max(d.current_day || 0, data.day);
                d.stars = (d.stars || 0) + 1;
                const days = d.records.map(r => r.day).sort((a, b) => a - b);
                let streak = 0;
                for (let i = days.length - 1; i >= 0; i--) {
                    if (days[i] === d.current_day - (days.length - 1 - i)) streak++; else break;
                }
                d.streak = streak;
                if (streak > 0 && streak % 7 === 0) d.stars++;
                if (!d.achievements) d.achievements = [];
                for (const a of ACHIEVEMENTS) { if (!d.achievements.includes(a.id) && d.records.length >= a.condition) d.achievements.push(a.id); }
                this._saveUserData(u, d);
                const newAchs = ACHIEVEMENTS.filter(a => d.achievements.includes(a.id) && a.condition === d.records.length);
                return {success: true, stars: d.stars, streak: d.streak, new_achievements: newAchs};
            }
            if (url === '/api/toggle-discovery') {
                const u = this._requireUser(), d = this._getUserData(u);
                const rec = d.records.find(r => r.day === data.day);
                if (!rec) throw {status: 404, message: '未找到该天记录'};
                rec.is_discovery = !rec.is_discovery;
                this._saveUserData(u, d);
                return {success: true, is_discovery: rec.is_discovery};
            }
            throw new Error('Unknown endpoint');
        } catch (e) {
            if (e.status === 401) { this.clearToken(); if (typeof showAuthView === 'function') showAuthView(); }
            throw new Error(e.message || String(e));
        }
    }
};

// ========== UI Helpers ==========
function showError(msg) {
    const c = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = 'toast-msg error';
    t.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg><span>${escapeHtml(msg)}</span>`;
    c.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 3500);
}

function showSuccess(msg) {
    const c = document.getElementById('toast-container');
    const t = document.createElement('div');
    t.className = 'toast-msg success';
    t.innerHTML = `<svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg><span>${escapeHtml(msg)}</span>`;
    c.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, 3000);
}

function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
}

function logError(context, error) {
    console.error(`[${context}]`, error);
}
