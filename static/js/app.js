// State
let state = {
    currentDay: 1,
    completedDays: 0,
    stars: 0,
    streak: 0,
    stage: 1,
    achievements: [],
    todayCard: null,
    todayRecord: null,
    cardDrawn: false,
};

let authMode = 'login';

// ========== Init ==========
document.addEventListener('DOMContentLoaded', async () => {
    injectSVGDefs();
    // Enter key support for auth form
    document.getElementById('auth-nickname').addEventListener('keydown', e => {
        if (e.key === 'Enter') document.getElementById('auth-phone').focus();
    });
    document.getElementById('auth-phone').addEventListener('keydown', e => {
        if (e.key === 'Enter') doAuth();
    });
    // Admin mode: add ?admin to URL to show export button
    if (new URLSearchParams(window.location.search).has('admin')) {
        const btn = document.getElementById('export-btn');
        if (btn) btn.style.display = '';
    }
    await checkAuth();
});

// ========== Auth ==========
async function checkAuth() {
    const token = API.getToken();
    if (!token) {
        showAuthView();
        return;
    }
    try {
        const data = await API.get('/api/me');
        enterApp(data.nickname);
    } catch {
        showAuthView();
    }
}

function showAuthView() {
    document.querySelectorAll('.view-container').forEach(v => { v.classList.remove('active'); v.style.display = 'none'; });
    document.getElementById('app-header').style.display = 'none';
    document.getElementById('view-guide').style.display = 'none';
    document.getElementById('view-auth').style.display = 'flex';
}

function enterApp(nickname) {
    document.getElementById('view-auth').style.display = 'none';
    document.getElementById('view-guide').style.display = 'none';
    document.getElementById('app-header').style.display = '';
    document.getElementById('user-display').textContent = nickname || localStorage.getItem('auth_nickname') || '';
    showView('home');
    loadProgress();
}

function switchAuthTab(mode) {
    authMode = mode;
    document.getElementById('tab-login').classList.toggle('active', mode === 'login');
    document.getElementById('tab-register').classList.toggle('active', mode === 'register');
    document.getElementById('auth-submit-btn').textContent = mode === 'login' ? '登录' : '注册';
    document.getElementById('auth-nickname').style.display = mode === 'register' ? '' : 'none';
}

async function doAuth() {
    const phone = document.getElementById('auth-phone').value.trim();
    if (!phone || phone.length < 11) { showError('请输入正确的11位手机号'); return; }

    let nickname = '';
    if (authMode === 'register') {
        nickname = document.getElementById('auth-nickname').value.trim();
        if (!nickname || nickname.length < 2) { showError('昵称至少2个字符'); return; }
    }

    const btn = document.getElementById('auth-submit-btn');
    btn.disabled = true;

    try {
        const url = authMode === 'login' ? '/api/login' : '/api/register';
        const payload = authMode === 'login' ? { phone } : { phone, nickname };
        const data = await API.post(url, payload);
        API.setToken(data.token);
        localStorage.setItem('auth_username', data.username);
        localStorage.setItem('auth_nickname', data.nickname);

        document.getElementById('auth-nickname').value = '';
        document.getElementById('auth-phone').value = '';

        if (authMode === 'register') {
            showSuccess('注册成功，欢迎加入！');
            showGuide(data.nickname);
        } else {
            showSuccess('登录成功');
            enterApp(data.nickname);
        }
    } catch (e) {
        showError(e.message);
    } finally {
        btn.disabled = false;
    }
}

function logout() {
    API.clearToken();
    state = { currentDay: 1, completedDays: 0, stars: 0, streak: 0, stage: 1, achievements: [], todayCard: null, todayRecord: null, cardDrawn: false };
    showAuthView();
}

// ========== Guide ==========
function showGuide(nickname) {
    document.getElementById('view-auth').style.display = 'none';
    document.getElementById('guide-welcome-name').textContent = nickname + '，开启你的百日筑基之旅';
    document.getElementById('view-guide').style.display = 'flex';
}

function dismissGuide() {
    document.getElementById('view-guide').style.display = 'none';
    enterApp(localStorage.getItem('auth_nickname'));
}

// ========== SVG ==========
function injectSVGDefs() {
    const svg = document.querySelector('.progress-ring');
    if (svg) {
        const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        const gradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
        gradient.setAttribute('id', 'ring-gradient');
        gradient.setAttribute('x1', '0%'); gradient.setAttribute('y1', '0%');
        gradient.setAttribute('x2', '100%'); gradient.setAttribute('y2', '0%');
        const stop1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
        stop1.setAttribute('offset', '0%'); stop1.setAttribute('stop-color', '#fbbf24');
        const stop2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
        stop2.setAttribute('offset', '100%'); stop2.setAttribute('stop-color', '#f97316');
        gradient.appendChild(stop1); gradient.appendChild(stop2);
        defs.appendChild(gradient);
        svg.insertBefore(defs, svg.firstChild);
    }
}

// ========== View Navigation ==========
function showView(name) {
    document.querySelectorAll('.view-container').forEach(v => { v.classList.remove('active'); v.style.display = 'none'; });
    const el = document.getElementById('view-' + name);
    if (el) { el.classList.add('active'); el.style.display = 'block'; }
    document.querySelectorAll('.nav-btn[data-view]').forEach(b => {
        b.classList.toggle('active', b.dataset.view === name);
    });
    if (name === 'history') loadHistory();
    if (name === 'achievements') loadAchievements();
}

// ========== Modal Helpers ==========
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

// ========== Progress ==========
async function loadProgress() {
    try {
        const data = await API.get('/api/progress');
        state.completedDays = data.completed_days;
        state.stars = data.stars;
        state.streak = data.streak;
        state.stage = data.stage;
        state.achievements = data.achievements;
        state.currentDay = data.current_day;
        updateProgressUI();
        await checkTodayStatus();
    } catch (e) {
        logError('loadProgress', e);
        if (e.message !== '请先登录') showError('加载进度失败: ' + e.message);
    }
}

function updateProgressUI() {
    document.getElementById('stars-count').textContent = state.stars;
    document.getElementById('streak-count').textContent = state.streak;
    document.getElementById('completed-count').textContent = state.completedDays;
    document.getElementById('today-day').textContent = state.currentDay;

    const circle = document.getElementById('progress-ring-circle');
    if (circle) {
        const circumference = 213.6;
        circle.style.strokeDashoffset = circumference * (1 - state.completedDays / 100);
    }
    const barFill = document.getElementById('progress-bar-fill');
    if (barFill) barFill.style.width = state.completedDays + '%';

    const stageNames = { 1: '筑基初期', 2: '觉察深化', 3: '整合应用' };
    const stageBadge = document.getElementById('stage-badge');
    if (stageBadge) stageBadge.textContent = stageNames[state.stage] || '筑基初期';
}

async function checkTodayStatus() {
    try {
        const record = await API.get('/api/record/' + state.currentDay);
        state.todayRecord = record;
        showDoneState(record);
    } catch {
        state.todayRecord = null;
        state.cardDrawn = false;
        showDrawState();
    }
}

function showDrawState() {
    document.getElementById('card-back').classList.remove('hidden');
    document.getElementById('card-front').classList.add('hidden');
    document.getElementById('questions-section').classList.add('hidden');
    document.getElementById('done-today').classList.add('hidden');
    document.getElementById('feedback-section').classList.add('hidden');
    document.getElementById('card-area').style.cursor = 'pointer';
}

function showDoneState(record) {
    document.getElementById('card-back').classList.add('hidden');
    document.getElementById('card-front').classList.remove('hidden');
    document.getElementById('questions-section').classList.add('hidden');
    document.getElementById('done-today').classList.remove('hidden');
    document.getElementById('card-area').style.cursor = 'default';

    const img = document.getElementById('card-image');
    const placeholder = document.getElementById('card-placeholder');
    if (record.card_image) {
        img.src = record.card_image;
        img.style.display = 'block';
        placeholder.style.display = 'none';
    } else {
        img.style.display = 'none';
        placeholder.style.display = 'flex';
    }
    const cardNumText = document.getElementById('card-number-text');
    const badge = document.getElementById('card-id-badge');
    if (cardNumText) cardNumText.textContent = 'OH卡 #' + record.card_id;
    if (badge) badge.textContent = 'No.' + record.card_id;
    state.cardDrawn = true;
}

// ========== Draw Card ==========
async function drawCard() {
    if (state.cardDrawn || state.todayRecord) return;
    if (state.completedDays >= 100) { showSuccess('恭喜你已完成百日筑基！'); return; }

    try {
        const data = await API.get('/api/today-card');
        state.todayCard = data.card;

        const backEl = document.getElementById('card-back');
        const frontEl = document.getElementById('card-front');
        backEl.classList.add('card-flipping');

        setTimeout(() => {
            backEl.classList.add('hidden');
            backEl.classList.remove('card-flipping');
            frontEl.classList.remove('hidden');
            frontEl.classList.add('card-flipping');

            const img = document.getElementById('card-image');
            const placeholder = document.getElementById('card-placeholder');
            img.src = data.card.image;
            img.onerror = function() { this.style.display = 'none'; placeholder.style.display = 'flex'; };
            img.onload = function() { this.style.display = 'block'; placeholder.style.display = 'none'; };
            const cardNumText = document.getElementById('card-number-text');
            const badge = document.getElementById('card-id-badge');
            if (cardNumText) cardNumText.textContent = 'OH卡 #' + data.card.id;
            if (badge) badge.textContent = 'No.' + data.card.id;

            document.getElementById('questions-section').classList.remove('hidden');
            document.getElementById('card-area').style.cursor = 'default';
            state.cardDrawn = true;

            setTimeout(() => frontEl.classList.remove('card-flipping'), 700);
        }, 350);
    } catch (e) {
        logError('drawCard', e);
        showError('抽取卡牌失败: ' + e.message);
    }
}

// ========== Submit Practice ==========
async function submitPractice() {
    const qSee = document.getElementById('q-see').value.trim();
    const qThink = document.getElementById('q-think').value.trim();
    const qFeel = document.getElementById('q-feel').value.trim();
    const qDiscover = document.getElementById('q-discover').value.trim();

    if (!qSee || !qThink || !qFeel || !qDiscover) { showError('请完成所有四个问题的回答'); return; }
    if (!state.todayCard) { showError('请先抽取卡牌'); return; }

    const btn = document.getElementById('submit-btn');
    btn.disabled = true;
    showLoading('正在保存...');

    try {
        const result = await API.post('/api/practice', {
            day: state.currentDay,
            card_id: state.todayCard.id,
            q_see: qSee, q_think: qThink, q_feel: qFeel, q_discover: qDiscover,
        });
        hideLoading();
        showSuccess('练习已保存！');

        if (result.new_achievements && result.new_achievements.length > 0) {
            const ach = result.new_achievements[0];
            document.getElementById('ach-modal-icon').textContent = ach.icon || '\u{1F3C6}';
            document.getElementById('ach-modal-name').textContent = ach.name;
            document.getElementById('ach-modal-desc').textContent = ach.desc;
            openModal('achievement-modal');
        }

        document.getElementById('q-see').value = '';
        document.getElementById('q-think').value = '';
        document.getElementById('q-feel').value = '';
        document.getElementById('q-discover').value = '';

        const allText = `看到：${qSee}\n想到：${qThink}\n感受：${qFeel}\n发现：${qDiscover}`;
        await getAiFeedback(state.currentDay, allText);
        await loadProgress();
    } catch (e) {
        hideLoading();
        logError('submitPractice', e);
        showError('保存失败: ' + e.message);
    } finally {
        btn.disabled = false;
    }
}

// ========== AI Feedback ==========
async function getAiFeedback(day, text) {
    const section = document.getElementById('feedback-section');
    const feedbackEl = document.getElementById('feedback-text');
    section.classList.remove('hidden');
    feedbackEl.textContent = '正在生成反馈...';
    try {
        const data = await API.get('/api/ai-feedback?day=' + day + '&text=' + encodeURIComponent(text));
        feedbackEl.textContent = data.feedback;
    } catch (e) {
        logError('getAiFeedback', e);
        feedbackEl.textContent = '感谢你今天的练习，每一次凝视都是与内心的对话。';
    }
}

// ========== Loading ==========
function showLoading(msg) {
    document.getElementById('loading-text').textContent = msg || '正在保存...';
    document.getElementById('loading-overlay').classList.add('open');
}
function hideLoading() {
    document.getElementById('loading-overlay').classList.remove('open');
}

// ========== Admin Data Export ==========
async function exportAllData() {
    try {
        const data = await API.get('/api/export-all');
        const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `oh-card-全部学员数据-${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showSuccess('全部学员数据已导出');
    } catch (e) {
        showError('导出失败: ' + e.message);
    }
}

// ========== History ==========
async function loadHistory() {
    try {
        const records = await API.get('/api/records');
        const filter = document.getElementById('history-filter').value;
        let filtered = records;
        if (filter === 'discovery') filtered = records.filter(r => r.is_discovery);
        else if (filter === 'stage1') filtered = records.filter(r => r.day <= 30);
        else if (filter === 'stage2') filtered = records.filter(r => r.day > 30 && r.day <= 60);
        else if (filter === 'stage3') filtered = records.filter(r => r.day > 60);

        const list = document.getElementById('history-list');
        const empty = document.getElementById('history-empty');

        if (filtered.length === 0) { list.innerHTML = ''; empty.classList.remove('hidden'); return; }
        empty.classList.add('hidden');

        list.innerHTML = filtered.map(r => {
            const preview = escapeHtml(r.q_see || '').substring(0, 60);
            return `
            <div class="history-item" onclick='showRecordDetail(${JSON.stringify(r).replace(/'/g, "&#39;")})'>
                <div class="history-item-header">
                    <span class="history-day-badge">Day ${r.day}</span>
                    <div style="display:flex;align-items:center;gap:8px">
                        <button class="discovery-btn" onclick="event.stopPropagation();toggleDiscovery(${r.day})" title="标记为重要发现">
                            ${r.is_discovery ? '\u2B50' : '\u2606'}
                        </button>
                    </div>
                </div>
                <p class="history-preview">${preview}${preview.length >= 60 ? '...' : ''}</p>
            </div>`;
        }).join('');
    } catch (e) {
        logError('loadHistory', e);
        if (e.message !== '请先登录') showError('加载历史记录失败: ' + e.message);
    }
}

function showRecordDetail(record) {
    document.getElementById('modal-title').textContent = '第 ' + record.day + ' 天';
    const imgContainer = document.getElementById('modal-card-img');
    if (record.card_image) {
        imgContainer.innerHTML = `<img src="${escapeHtml(record.card_image)}" class="modal-card-thumb" onerror="this.parentElement.innerHTML='<div style=\\'font-size:2rem;opacity:0.3\\'>&#x1F3B4;</div>'">`;
    } else {
        imgContainer.innerHTML = `<div style="width:96px;aspect-ratio:3/4;border-radius:12px;background:#fffbeb;display:flex;align-items:center;justify-content:center;font-size:2rem;opacity:0.3">&#x1F3B4;</div>`;
    }
    const answersEl = document.getElementById('modal-answers');
    const questions = [
        { label: '\u{1F441} 你看到什么', text: record.q_see },
        { label: '\u{1F4A1} 你想到什么', text: record.q_think },
        { label: '\u2764 你感受到什么', text: record.q_feel },
        { label: '\u2B50 你有什么发现', text: record.q_discover },
    ];
    answersEl.innerHTML = questions.map(q => `
        <div class="modal-answer-block">
            <div class="modal-answer-label">${q.label}</div>
            <div class="modal-answer-text">${escapeHtml(q.text || '')}</div>
        </div>`).join('');
    openModal('record-modal');
}

async function toggleDiscovery(day) {
    try { await API.post('/api/toggle-discovery', { day }); loadHistory(); }
    catch (e) { logError('toggleDiscovery', e); showError(e.message); }
}

// ========== Achievements ==========
async function loadAchievements() {
    try {
        const achs = await API.get('/api/achievements');
        document.getElementById('achievements-list').innerHTML = achs.map(a => `
            <div class="achievement-card ${a.unlocked ? 'unlocked' : 'locked'}">
                <div class="achievement-icon">${a.unlocked ? (a.icon || '\u{1F3C6}') : '\u{1F512}'}</div>
                <div class="achievement-name">${escapeHtml(a.name)}</div>
                <div class="achievement-desc">${escapeHtml(a.desc)}</div>
            </div>`).join('');
    } catch (e) {
        logError('loadAchievements', e);
        if (e.message !== '请先登录') showError('加载成就失败: ' + e.message);
    }
}
