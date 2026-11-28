/* ═══════════════════════════════════════════════════════════════
   osu! Live Tracker — script.js
   ═══════════════════════════════════════════════════════════════ */

'use strict';

// ── Constants ────────────────────────────────────────────────────────────────
const API_BASE = 'http://localhost:3000/api';
const LS_KEY   = 'osu_tracker_config';
const HISTORY_KEY_PREFIX = 'osu_tracker_history_';
const HISTORY_LIMIT = 1000;
const SCORE_FETCH_LIMIT = 100; // shortcut: daily stats cap at osu API's 100 recent scores; paginate if a day can exceed that

const DEFAULT_CONFIG = {
  username:      '',
  interval:      30,      // seconds
  autoRefresh:   true,
  animation:     true,
  includeFails:  true,
  limit:         20
};

const CHART_METRICS = {
  globalRank: { label: 'Global Ranking',  color: '#ff66aa', rgb: '255, 102, 170', tick: v => `#${Number(v).toLocaleString('id-ID')}` },
  todayPlays: { label: 'Today Playcount', color: '#ff66aa', rgb: '255, 102, 170', tick: v => Number(v).toLocaleString('id-ID') },
  todayAcc:   { label: 'Today Accuracy',  color: '#7a9fff', rgb: '122, 159, 255', tick: v => `${Number(v).toFixed(2)}%` }
};

// ── State ────────────────────────────────────────────────────────────────────
let config            = { ...DEFAULT_CONFIG };
let pollingTimer      = null;
let isLoading         = false;
let knownScoreIds     = new Set();   // prevent duplicate entries
let lastUserData      = null;
let chartHistory      = [];          // chart points for the current user
let globalRankChart   = null;
let dailyChart        = null;
let activeDailyMetric = 'todayPlays';
let midnightTimer     = null;

// ── DOM refs ─────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);

const els = {
  statusBadge:       $('statusBadge'),
  statusText:        $('statusBadge').querySelector('.status-text'),
  lastUpdated:       $('lastUpdated'),
  refreshBtn:        $('refreshBtn'),
  settingsToggle:    $('settingsToggle'),
  errorBanner:       $('errorBanner'),
  errorMessage:      $('errorMessage'),
  closeError:        $('closeError'),
  setupCard:         $('setupCard'),
  setupUsername:     $('setupUsername'),
  setupBtn:          $('setupBtn'),
  dashboard:         $('dashboard'),
  // Profile
  profileAvatar:     $('profileAvatar'),
  profileBanner:     $('profileBanner'),
  profileUsername:   $('profileUsername'),
  profileLevel:      $('profileLevel'),
  profileRankGlobal: $('profileRankGlobal'),
  profileRankCountry:$('profileRankCountry'),
  profileCountry:    $('profileCountry'),
  profileCountryName:$('profileCountryName'),
  // Stats
  statPP:            $('statPP'),
  statAcc:           $('statAcc'),
  statPlayCount:     $('statPlayCount'),
  statTodayPlays:    $('statTodayPlays'),
  statTodayAcc:      $('statTodayAcc'),
  statTotalHits:     $('statTotalHits'),
  statRankedScore:   $('statRankedScore'),
  statTotalScore:    $('statTotalScore'),
  statMaxCombo:      $('statMaxCombo'),
  statPlayTime:      $('statPlayTime'),
  // Recent
  recentList:        $('recentList'),
  playsCount:        $('playsCount'),
  emptyPlays:        $('emptyPlays'),
  // Charts
  globalRankChart:       $('globalRankChart'),
  globalRankChartEmpty:  $('globalRankChartEmpty'),
  globalRankChartFooter: $('globalRankChartFooter'),
  globalRankStart:       $('globalRankStart'),
  globalRankSummary:     $('globalRankSummary'),
  globalRankEnd:         $('globalRankEnd'),
  dailyChart:            $('dailyChart'),
  dailyChartEmpty:       $('dailyChartEmpty'),
  dailyChartTitle:       $('dailyChartTitle'),
  dailyChartFooter:      $('dailyChartFooter'),
  dailyChartStart:       $('dailyChartStart'),
  dailyChartSummary:     $('dailyChartSummary'),
  dailyChartEnd:         $('dailyChartEnd'),
  // Settings
  settingsOverlay:   $('settingsOverlay'),
  settingsPanel:     $('settingsPanel'),
  settingsClose:     $('settingsClose'),
  settingUsername:   $('settingUsername'),
  applyUsername:     $('applyUsername'),
  settingInterval:   $('settingInterval'),
  settingAutoRefresh:$('settingAutoRefresh'),
  settingAnimation:  $('settingAnimation'),
  settingIncludeFails:$('settingIncludeFails'),
  settingLimit:      $('settingLimit'),
  serverStatus:      $('serverStatus'),
  serverStatusText:  $('serverStatusText'),
  resetBtn:          $('resetBtn'),
  toastContainer:    $('toastContainer')
};

// ════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════

/** Format big number with commas */
const fmtNum = n => n == null ? '—' : Number(n).toLocaleString();

/** Format PP value */
const fmtPP = n => n == null ? '—' : `${Number(n).toFixed(2)}pp`;

/** Format accuracy */
const fmtAcc = n => n == null ? '—' : `${Number(n).toFixed(2)}%`;

/** Format star rating */
const fmtStars = n => n == null ? '?' : Number(n).toFixed(2);

/** Format play time (seconds → readable) */
function fmtPlayTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** Format relative time */
function fmtRelTime(isoString) {
  const diff = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs} jam lalu`;
  const days = Math.floor(hrs / 24);
  return `${days} hari lalu`;
}

/** Local date key, e.g. 2026-11-27 */
function localDateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Short chart label; include the date when the chart spans days */
function chartTimeLabel(t, includeDate) {
  return new Date(t).toLocaleString('id-ID', includeDate
    ? { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }
    : { hour: '2-digit', minute: '2-digit' });
}

/** Count and average accuracy of scores since local midnight */
function computeTodayStats(scores) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  let count = 0;
  let sum = 0;
  let accCount = 0;

  for (const score of scores || []) {
    const playedAt = new Date(score.created_at);
    if (Number.isNaN(playedAt.getTime()) || playedAt < start) continue;

    count++;
    if (score.accuracy != null) {
      const acc = Number(score.accuracy);
      if (Number.isFinite(acc)) {
        sum += acc * 100;
        accCount++;
      }
    }
  }

  return {
    count,
    accuracy: accCount ? Math.round((sum / accCount) * 100) / 100 : null
  };
}

function renderTodayStats(stats) {
  els.statTodayPlays.textContent = fmtNum(stats.count);
  els.statTodayAcc.textContent = stats.accuracy == null ? '—' : fmtAcc(stats.accuracy);
}

function resetTodayStats() {
  els.statTodayPlays.textContent = '—';
  els.statTodayAcc.textContent = '—';
}

/** Grade display: XH → SS, X → SS (gold), SH → S+, etc. */
const GRADE_DISPLAY = {
  XH: 'SS', X: 'SS', SH: 'S+', S: 'S',
  A: 'A', B: 'B', C: 'C', D: 'D', F: 'F'
};

function gradeClass(rank) {
  const map = { XH:'XH', X:'X', SH:'SH', S:'S', A:'A', B:'B', C:'C', D:'D', F:'F' };
  return `grade-${map[rank] || 'F'}`;
}

// ════════════════════════════════════════════════════════════════
// CONFIG / LOCALSTORAGE
// ════════════════════════════════════════════════════════════════

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    config = { ...DEFAULT_CONFIG, ...saved };
  } catch {
    config = { ...DEFAULT_CONFIG };
  }
}

function saveConfig() {
  localStorage.setItem(LS_KEY, JSON.stringify(config));
}

function applyConfigToUI() {
  els.settingUsername.value     = config.username;
  els.settingInterval.value     = String(config.interval);
  els.settingAutoRefresh.checked = config.autoRefresh;
  els.settingAnimation.checked  = config.animation;
  els.settingIncludeFails.checked = config.includeFails;
  els.settingLimit.value        = String(config.limit);
  if (!config.animation) document.body.classList.add('no-animation');
  else document.body.classList.remove('no-animation');
}

// ════════════════════════════════════════════════════════════════
// API CALLS
// ════════════════════════════════════════════════════════════════

async function fetchJSON(url) {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || !data.success) {
    throw { status: res.status, message: data.message || `HTTP ${res.status}` };
  }
  return data.data;
}

async function checkServer() {
  try {
    const res = await fetch(`${API_BASE}/health`);
    const data = await res.json();
    setServerStatus(data.configured, data.message);
    return data;
  } catch {
    setServerStatus(false, 'Server tidak dapat dijangkau. Jalankan `npm start` terlebih dahulu.');
    return null;
  }
}

async function fetchUserProfile(username) {
  return fetchJSON(`${API_BASE}/user/${encodeURIComponent(username)}`);
}

async function fetchRecentScores(userId) {
  const params = new URLSearchParams({
    limit: SCORE_FETCH_LIMIT,
    include_fails: config.includeFails ? '1' : '0'
  });
  return fetchJSON(`${API_BASE}/user/${encodeURIComponent(userId)}/scores/recent?${params}`);
}

// ════════════════════════════════════════════════════════════════
// STATUS / UI STATE
// ════════════════════════════════════════════════════════════════

function setStatus(state) {
  // state: 'live' | 'connecting' | 'offline'
  els.statusBadge.className = `status-badge ${state}`;
  const labels = { live: 'LIVE', connecting: 'CONNECTING', offline: 'OFFLINE' };
  els.statusText.textContent = labels[state] || state.toUpperCase();
}

function setLastUpdated() {
  const now = new Date();
  els.lastUpdated.textContent = `Diperbarui ${now.toLocaleTimeString('id-ID', { hour:'2-digit', minute:'2-digit', second:'2-digit' })}`;
}

function setServerStatus(ok, msg) {
  const dot = els.serverStatus.querySelector('.status-dot');
  dot.style.background = ok ? '#4cdd7a' : 'var(--grade-D)';
  els.serverStatusText.textContent = msg || (ok ? 'Terhubung' : 'Tidak terhubung');
}

function showError(msg) {
  els.errorMessage.textContent = msg;
  els.errorBanner.classList.remove('hidden');
}

function hideError() {
  els.errorBanner.classList.add('hidden');
}

function showDashboard() {
  els.setupCard.classList.add('hidden');
  els.dashboard.classList.remove('hidden');
}

function showSetup() {
  els.setupCard.classList.remove('hidden');
  els.dashboard.classList.add('hidden');
}

// ════════════════════════════════════════════════════════════════
// TOAST
// ════════════════════════════════════════════════════════════════

function showToast(msg, type = 'info', duration = 3500) {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  els.toastContainer.appendChild(t);
  setTimeout(() => {
    t.classList.add('out');
    setTimeout(() => t.remove(), 350);
  }, duration);
}

// ════════════════════════════════════════════════════════════════
// RENDER: PROFILE
// ════════════════════════════════════════════════════════════════

function renderProfile(user) {
  lastUserData = user;

  // Avatar & banner
  els.profileAvatar.src = user.avatar_url || '';
  if (user.cover_url) {
    els.profileBanner.style.backgroundImage = `url('${user.cover_url}')`;
    els.profileBanner.style.backgroundSize  = 'cover';
    els.profileBanner.style.backgroundPosition = 'center';
  }

  // Country flag (emoji) + country name
  const cc = user.country_code || '';
  if (cc) {
    // Convert country code to flag emoji
    const flag = cc.toUpperCase().split('').map(c =>
      String.fromCodePoint(0x1F1E6 + c.charCodeAt(0) - 65)
    ).join('');
    els.profileCountry.textContent = flag;
    els.profileCountry.title = user.country?.name || cc;
  } else {
    els.profileCountry.textContent = '';
    els.profileCountry.title = '';
  }
  els.profileCountryName.textContent = user.country?.name || cc || '—';

  els.profileUsername.textContent = user.username || '—';
  els.profileLevel.textContent    = `Lv. ${Math.floor(user.statistics?.level?.current || 0)}`;
  els.profileRankGlobal.textContent  = `#${fmtNum(user.statistics?.global_rank)}`;
  els.profileRankCountry.textContent = `#${fmtNum(user.statistics?.country_rank)}`;

  // Stats
  const s = user.statistics || {};
  els.statPP.textContent         = s.pp ? `${Number(s.pp).toFixed(0)}pp` : '—';
  els.statAcc.textContent        = fmtAcc(s.hit_accuracy);
  els.statPlayCount.textContent  = fmtNum(s.play_count);
  els.statTotalHits.textContent  = fmtNum(s.total_hits);
  els.statRankedScore.textContent= fmtNum(s.ranked_score);
  els.statTotalScore.textContent = fmtNum(s.total_score);
  els.statMaxCombo.textContent   = fmtNum(s.maximum_combo) + (s.maximum_combo ? 'x' : '');
  els.statPlayTime.textContent   = s.play_time ? fmtPlayTime(s.play_time) : '—';
}

// ════════════════════════════════════════════════════════════════
// RENDER: PLAY CARD
// ════════════════════════════════════════════════════════════════

function buildPlayCard(score, isNew = false) {
  const rank = score.rank || 'F';
  const bm   = score.beatmap || {};
  const bms  = score.beatmapset || {};

  const card = document.createElement('div');
  card.className = `play-card${rank === 'F' ? ' failed' : ''}${isNew && config.animation ? ' new-score' : ''}`;
  card.dataset.scoreId = score.id || score.created_at;
  card.dataset.time = String(scoreTimestamp(score));

  // Cover background
  const coverUrl = bms.covers?.list || bms.covers?.card || '';
  const coverHtml = coverUrl
    ? `<div class="play-cover" style="background-image:url('${coverUrl}')"></div>`
    : '';

  // Build mods label
  const mods = Array.isArray(score.mods) && score.mods.length
    ? `+${score.mods.join('')}`
    : '';

  // Miss count
  const missCount = score.statistics?.miss ?? 0;
  const missLabel = missCount > 0
    ? `<span class="play-miss">${missCount} miss</span>`
    : '';

  // Combo
  const maxCombo = bm.max_combo ? `/${fmtNum(bm.max_combo)}` : '';

  // PP
  const ppText = score.pp != null
    ? `<span class="play-pp">${Number(score.pp).toFixed(0)}<small>pp</small></span>`
    : `<span class="play-pp" style="color:var(--text-dim)">—<small>pp</small></span>`;

  card.innerHTML = `
    <div class="play-grade ${gradeClass(rank)}">${coverHtml}${GRADE_DISPLAY[rank] || rank}</div>
    <div class="play-info">
      <div class="play-title" title="${escHtml(bms.title || '?')} [${escHtml(bm.version || '?')}]">
        ${escHtml(bms.title || '?')} <span style="color:var(--text-muted)">[${escHtml(bm.version || '?')}]</span>
      </div>
      <div class="play-artist">${escHtml(bms.artist || '?')}</div>
      <div class="play-meta">
        <span class="play-stars">★ ${fmtStars(bm.difficulty_rating)}</span>
        <span class="play-diff">${escHtml(bm.version || '?')}</span>
        ${bms.creator ? `<span class="play-mapper">mapped by ${escHtml(bms.creator)}</span>` : ''}
        ${mods ? `<span style="color:var(--pink);font-weight:600">${escHtml(mods)}</span>` : ''}
      </div>
    </div>
    <div class="play-stats">
      ${ppText}
      <span class="play-acc">${fmtAcc(score.accuracy * 100)}</span>
      <span class="play-combo">${fmtNum(score.max_combo)}${maxCombo}x</span>
      ${missLabel}
      <span class="play-time">${fmtRelTime(score.created_at)}</span>
    </div>
  `;

  return card;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Timestamp used to order plays (newest first); invalid dates sort last */
function scoreTimestamp(score) {
  const t = new Date(score.created_at).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** Insert a play card so that the newest play always stays on top */
function insertPlayCard(list, card) {
  const cards = list.querySelectorAll('.play-card');
  const time = Number(card.dataset.time);

  for (const existing of cards) {
    if (Number(existing.dataset.time) < time) {
      list.insertBefore(card, existing);
      return;
    }
  }

  // Older than every card: place after the last card (or before the empty state)
  const last = cards[cards.length - 1];
  if (last) list.insertBefore(card, last.nextSibling);
  else if (els.emptyPlays.parentNode === list) list.insertBefore(card, els.emptyPlays);
  else list.appendChild(card);
}

// ════════════════════════════════════════════════════════════════
// RENDER: RECENT SCORES
// ════════════════════════════════════════════════════════════════

function renderScores(scores, isRefresh = false) {
  const list = els.recentList;

  if (!scores || scores.length === 0) {
    if (knownScoreIds.size === 0) {
      list.innerHTML = '';
      list.appendChild(els.emptyPlays);
      els.emptyPlays.classList.remove('hidden');
    }
    els.playsCount.textContent = `${knownScoreIds.size} plays`;
    return;
  }

  els.emptyPlays.classList.add('hidden');

  // Newest first, independent of the order the API returned
  const newScores = [...scores]
    .sort((a, b) => scoreTimestamp(b) - scoreTimestamp(a))
    .filter(score => {
      const scoreId = String(score.id || score.created_at);
      return !knownScoreIds.has(scoreId);
    });

  if (newScores.length === 0) {
    els.playsCount.textContent = `${knownScoreIds.size} plays`;
    return;
  }

  newScores.forEach(score => {
    const scoreId = String(score.id || score.created_at);
    knownScoreIds.add(scoreId);
    insertPlayCard(list, buildPlayCard(score, isRefresh));
  });

  // Trim oldest cards (ignore the empty-state node)
  const cards = list.querySelectorAll('.play-card');
  for (let i = cards.length - 1; i >= config.limit * 2; i--) {
    knownScoreIds.delete(String(cards[i].dataset.scoreId));
    cards[i].remove();
  }

  els.playsCount.textContent = `${knownScoreIds.size} plays`;

  if (isRefresh && newScores.length > 0) {
    showToast(`🎵 ${newScores.length} play baru terdeteksi!`, 'success');
  }
}

// ════════════════════════════════════════════════════════════════
// CHART HISTORY
// ════════════════════════════════════════════════════════════════

function chartHistoryKey() {
  return config.username ? HISTORY_KEY_PREFIX + config.username.toLowerCase() : '';
}

function loadHistoryFor(username) {
  if (!username) return [];
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY_PREFIX + username.toLowerCase()) || '[]');
    return Array.isArray(saved)
      ? saved.filter(p => p && typeof p.t === 'number' && typeof p.date === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveHistory() {
  const key = chartHistoryKey();
  if (!key) return;
  try { localStorage.setItem(key, JSON.stringify(chartHistory)); } catch {}
}

function addHistoryPoint(globalRank, today) {
  const point = {
    t: Date.now(),
    date: localDateKey(),
    globalRank: Number.isFinite(globalRank) ? globalRank : null,
    todayPlays: today.count,
    todayAcc: today.accuracy
  };

  const last = chartHistory[chartHistory.length - 1];
  if (last &&
      last.date === point.date &&
      last.globalRank === point.globalRank &&
      last.todayPlays === point.todayPlays &&
      last.todayAcc === point.todayAcc) return;

  chartHistory.push(point);
  if (chartHistory.length > HISTORY_LIMIT) chartHistory = chartHistory.slice(-HISTORY_LIMIT);
  saveHistory();
  renderChart();
}

/** Gradient area fill that fades out towards the bottom of the plot */
function areaGradient(rgb) {
  return ctx => {
    const { chart } = ctx;
    const { ctx: c, chartArea } = chart;
    if (!chartArea) return 'transparent';
    const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    g.addColorStop(0, `rgba(${rgb}, 0.28)`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    return g;
  };
}

function buildLineChart(canvas) {
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: '',
        data: [],
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointHoverBorderWidth: 0,
        tension: 0.22,
        fill: true
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: {
        padding: { top: 8, bottom: 6, left: 4, right: 4 }
      },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#1c1c21',
          borderColor: 'rgba(255,255,255,0.07)',
          borderWidth: 1,
          titleColor: '#e8e8f0',
          bodyColor: '#7777aa',
          displayColors: false,
          callbacks: { label: () => '' }
        }
      },
      scales: {
        x: {
          display: false
        },
        y: {
          display: false,
          grace: '14%'
        }
      }
    }
  });
}

/** Apply a metric's points, colours and axis config to a chart instance */
function applyChartData(chart, metric, points, { includeDate = false } = {}) {
  const meta = CHART_METRICS[metric] || CHART_METRICS.globalRank;
  const dataset = chart.data.datasets[0];

  chart.data.labels = points.map(p => chartTimeLabel(p.t, includeDate));
  dataset.data = points.map(p => p[metric]);
  dataset.label = meta.label;
  dataset.borderColor = meta.color;
  dataset.backgroundColor = areaGradient(meta.rgb);
  dataset.pointBackgroundColor = meta.color;
  dataset.pointRadius = points.length === 1 ? 4 : 0;

  const y = chart.options.scales.y;
  y.reverse = metric === 'globalRank';
  y.beginAtZero = metric === 'todayPlays';

  chart.options.plugins.tooltip.callbacks.label = ctx => {
    const v = ctx.parsed.y;
    if (metric === 'globalRank') return `Global rank: #${Number(v).toLocaleString('id-ID')}`;
    if (metric === 'todayAcc') return `Accuracy: ${Number(v).toFixed(2)}%`;
    return `Plays: ${Number(v).toLocaleString('id-ID')}`;
  };

  chart.update();
}

function updateChartFooter({ footer, start, summary, end }, metric, points, includeDate) {
  if (!footer) return;
  if (!points || points.length === 0) {
    footer.classList.add('hidden');
    start.textContent = '';
    summary.textContent = '';
    end.textContent = '';
    return;
  }

  footer.classList.remove('hidden');
  start.textContent = chartTimeLabel(points[0].t, includeDate);
  end.textContent = points.length > 1 ? chartTimeLabel(points[points.length - 1].t, includeDate) : '';

  const values = points.map(p => Number(p[metric])).filter(Number.isFinite);
  if (values.length === 0) {
    summary.textContent = '';
    return;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);

  if (metric === 'globalRank') {
    summary.textContent = min === max
      ? `rank #${fmtNum(min)}`
      : `terbaik #${fmtNum(min)} · terburuk #${fmtNum(max)}`;
  } else if (metric === 'todayAcc') {
    summary.textContent = min === max
      ? `${min.toFixed(2)}%`
      : `min ${min.toFixed(2)}% · maks ${max.toFixed(2)}%`;
  } else {
    summary.textContent = min === max
      ? `${fmtNum(max)} plays`
      : `min ${fmtNum(min)} · maks ${fmtNum(max)} plays`;
  }
}

function initCharts() {
  if (typeof Chart === 'undefined') {
    els.globalRankChartEmpty.textContent = 'Chart.js gagal dimuat. Periksa koneksi internet.';
    els.globalRankChartEmpty.classList.remove('hidden');
    els.dailyChartEmpty.classList.add('hidden');
    return;
  }

  Chart.defaults.font.family = "'Inter', sans-serif";
  Chart.defaults.font.size = 10;

  globalRankChart = buildLineChart(els.globalRankChart);
  dailyChart      = buildLineChart(els.dailyChart);

  renderChart();
}

/** Renders the embedded Global Rank chart + the selected daily chart */
function renderChart() {
  if (globalRankChart) {
    const rankPoints = chartHistory.filter(p => p.globalRank != null);
    applyChartData(globalRankChart, 'globalRank', rankPoints, { includeDate: true });
    els.globalRankChartEmpty.classList.toggle('hidden', rankPoints.length > 0);
    updateChartFooter({
      footer: els.globalRankChartFooter,
      start: els.globalRankStart,
      summary: els.globalRankSummary,
      end: els.globalRankEnd
    }, 'globalRank', rankPoints, true);
  }

  renderDailyChart();
}

function renderDailyChart() {
  if (!dailyChart) return;

  const metric = activeDailyMetric;
  const points = chartHistory.filter(p =>
    p.date === localDateKey() && (metric === 'todayAcc' ? p.todayAcc != null : p.todayPlays != null)
  );

  applyChartData(dailyChart, metric, points);

  els.dailyChartTitle.textContent = CHART_METRICS[metric].label;
  els.dailyChartEmpty.textContent = metric === 'todayPlays'
    ? 'Belum ada data play hari ini.'
    : 'Belum ada data accuracy hari ini.';
  els.dailyChartEmpty.classList.toggle('hidden', points.length > 0);
  updateChartFooter({
    footer: els.dailyChartFooter,
    start: els.dailyChartStart,
    summary: els.dailyChartSummary,
    end: els.dailyChartEnd
  }, metric, points, false);
}

function setDailyMetric(metric) {
  activeDailyMetric = metric === 'todayAcc' ? 'todayAcc' : 'todayPlays';

  document.querySelectorAll('.chart-tab').forEach(tab => {
    const on = tab.dataset.metric === activeDailyMetric;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll('.daily-stat').forEach(stat => {
    stat.classList.toggle('is-active', stat.dataset.metric === activeDailyMetric);
  });

  renderDailyChart();
}

function scheduleMidnightReset() {
  if (midnightTimer) clearTimeout(midnightTimer);

  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  midnightTimer = setTimeout(() => {
    renderTodayStats({ count: 0, accuracy: null });
    renderChart();
    scheduleMidnightReset();
  }, next - now);
}

// ════════════════════════════════════════════════════════════════
// SKELETON LOADING
// ════════════════════════════════════════════════════════════════

function setSkeletonLoading(on) {
  const targets = document.querySelectorAll(
    '#profileUsername, #profileLevel, #profileRankGlobal, #profileRankCountry, ' +
    '#statPP, #statAcc, #statPlayCount, #statTodayPlays, #statTodayAcc, #statTotalHits, ' +
    '#statRankedScore, #statTotalScore, #statMaxCombo, #statPlayTime'
  );
  targets.forEach(el => {
    if (on) el.classList.add('skeleton');
    else el.classList.remove('skeleton');
  });
}

// ════════════════════════════════════════════════════════════════
// MAIN REFRESH CYCLE
// ════════════════════════════════════════════════════════════════

async function refresh(isAuto = false) {
  if (isLoading || !config.username) return;
  isLoading = true;

  setStatus('connecting');
  els.refreshBtn.classList.add('spinning');
  if (!isAuto) setSkeletonLoading(true);

  try {
    hideError();

    const user = await fetchUserProfile(config.username);

    renderProfile(user);
    setStatus('live');
    setLastUpdated();
    if (!isAuto) setSkeletonLoading(false);

    try {
      const scores = await fetchRecentScores(user.id);
      const recentScores = Array.isArray(scores) ? scores : [];
      const today = computeTodayStats(recentScores);

      renderTodayStats(today);
      addHistoryPoint(user.statistics?.global_rank, today);
      renderScores(recentScores.slice(0, config.limit), isAuto);
    } catch (scoreErr) {
      console.warn('[recent scores warning]', scoreErr);
      const scoreMsg = scoreErr?.message || 'Gagal memuat riwayat permainan terbaru';
      showError(`Profil dimuat, tetapi ${scoreMsg.toLowerCase()}`);
      if (!isAuto) showToast(scoreMsg, 'error');
    }

  } catch (err) {
    setStatus('offline');
    setSkeletonLoading(false);
    const msg = err?.message || 'Gagal mengambil data profil';
    showError(msg);
    if (!isAuto) showToast(msg, 'error');
    console.error('[refresh error]', err);
  } finally {
    isLoading = false;
    els.refreshBtn.classList.remove('spinning');
  }
}

// ════════════════════════════════════════════════════════════════
// POLLING
// ════════════════════════════════════════════════════════════════

function startPolling() {
  stopPolling();
  if (!config.autoRefresh || !config.username) return;
  pollingTimer = setInterval(() => refresh(true), config.interval * 1000);
}

function stopPolling() {
  if (pollingTimer) {
    clearInterval(pollingTimer);
    pollingTimer = null;
  }
}

// ════════════════════════════════════════════════════════════════
// START / CHANGE USER
// ════════════════════════════════════════════════════════════════

async function startTracking(username) {
  if (!username || !username.trim()) {
    showToast('Masukkan username terlebih dahulu', 'error');
    return;
  }

  config.username = username.trim();
  saveConfig();
  applyConfigToUI();
  knownScoreIds.clear();
  chartHistory = loadHistoryFor(config.username);
  renderChart();
  resetTodayStats();

  // Clear recent list
  els.recentList.innerHTML = '';
  els.recentList.appendChild(els.emptyPlays);
  els.emptyPlays.classList.remove('hidden');

  showDashboard();
  await refresh(false);
  startPolling();
}

// ════════════════════════════════════════════════════════════════
// SETTINGS
// ════════════════════════════════════════════════════════════════

function openSettings() {
  els.settingsPanel.classList.remove('hidden');
  els.settingsOverlay.classList.remove('hidden');
  // Animate in
  requestAnimationFrame(() => els.settingsPanel.classList.add('open'));
  checkServer();
}

function closeSettings() {
  els.settingsPanel.classList.remove('open');
  els.settingsOverlay.classList.add('hidden');
  setTimeout(() => els.settingsPanel.classList.add('hidden'), 280);
}

// ════════════════════════════════════════════════════════════════
// EVENT LISTENERS
// ════════════════════════════════════════════════════════════════

function bindEvents() {
  // Setup
  els.setupBtn.addEventListener('click', () => startTracking(els.setupUsername.value));
  els.setupUsername.addEventListener('keydown', e => { if (e.key === 'Enter') startTracking(els.setupUsername.value); });

  // Refresh
  els.refreshBtn.addEventListener('click', () => refresh(false));

  // Chart metric tabs (daily stats panel)
  document.querySelectorAll('.chart-tab').forEach(tab => {
    tab.addEventListener('click', () => setDailyMetric(tab.dataset.metric));
  });
  document.querySelectorAll('.daily-stat').forEach(stat => {
    stat.addEventListener('click', () => setDailyMetric(stat.dataset.metric));
  });

  // Error banner close
  els.closeError.addEventListener('click', hideError);

  // Settings open/close
  els.settingsToggle.addEventListener('click', openSettings);
  els.settingsClose.addEventListener('click', closeSettings);
  els.settingsOverlay.addEventListener('click', closeSettings);

  // Apply new username
  els.applyUsername.addEventListener('click', () => {
    const u = els.settingUsername.value.trim();
    if (!u) { showToast('Masukkan username', 'error'); return; }
    if (u !== config.username) {
      closeSettings();
      startTracking(u);
    }
  });
  els.settingUsername.addEventListener('keydown', e => {
    if (e.key === 'Enter') els.applyUsername.click();
  });

  // Interval
  els.settingInterval.addEventListener('change', () => {
    config.interval = parseInt(els.settingInterval.value);
    saveConfig();
    startPolling();
    showToast(`Interval diubah ke ${config.interval} detik`, 'info');
  });

  // Auto-refresh toggle
  els.settingAutoRefresh.addEventListener('change', () => {
    config.autoRefresh = els.settingAutoRefresh.checked;
    saveConfig();
    if (config.autoRefresh) { startPolling(); showToast('Auto-refresh diaktifkan', 'success'); }
    else { stopPolling(); showToast('Auto-refresh dinonaktifkan', 'info'); }
  });

  // Animation toggle
  els.settingAnimation.addEventListener('change', () => {
    config.animation = els.settingAnimation.checked;
    saveConfig();
    document.body.classList.toggle('no-animation', !config.animation);
  });

  // Include fails toggle
  els.settingIncludeFails.addEventListener('change', () => {
    config.includeFails = els.settingIncludeFails.checked;
    saveConfig();
  });

  // Limit
  els.settingLimit.addEventListener('change', () => {
    config.limit = parseInt(els.settingLimit.value);
    saveConfig();
  });

  // Reset
  els.resetBtn.addEventListener('click', () => {
    if (!confirm('Reset semua data dan pengaturan? Ini akan menghapus username dan riwayat grafik yang tersimpan.')) return;
    localStorage.removeItem(LS_KEY);
    Object.keys(localStorage)
      .filter(k => k.startsWith(HISTORY_KEY_PREFIX))
      .forEach(k => localStorage.removeItem(k));
    stopPolling();
    location.reload();
  });

  // Keyboard shortcut: R to refresh
  document.addEventListener('keydown', e => {
    if (e.key === 'r' && !e.ctrlKey && !e.metaKey &&
        document.activeElement.tagName !== 'INPUT') {
      refresh(false);
    }
  });
}

// ════════════════════════════════════════════════════════════════
// INIT
// ════════════════════════════════════════════════════════════════

async function init() {
  loadConfig();
  applyConfigToUI();
  chartHistory = loadHistoryFor(config.username);
  initCharts();
  setDailyMetric(activeDailyMetric);
  bindEvents();
  scheduleMidnightReset();

  setStatus('connecting');

  if (config.username) {
    showDashboard();
    await refresh(false);
    startPolling();
  } else {
    showSetup();
    setStatus('offline');
    // Check server health anyway to show helpful info
    await checkServer();
  }
}

// Kick off
init().catch(console.error);