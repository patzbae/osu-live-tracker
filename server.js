require('dotenv').config();
const express = require('express');
const fetch = require('node-fetch');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Token Cache ───────────────────────────────────────────────────────────────
let tokenCache = {
  access_token: null,
  expires_at: 0
};

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// ─── Helper: Get osu! Access Token (Client Credentials) ───────────────────────
async function getAccessToken() {
  const now = Date.now();
  // Reuse token if still valid (with 60s buffer)
  if (tokenCache.access_token && now < tokenCache.expires_at - 60000) {
    return tokenCache.access_token;
  }

  const clientId = process.env.OSU_CLIENT_ID;
  const clientSecret = process.env.OSU_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error('OSU_CLIENT_ID dan OSU_CLIENT_SECRET belum dikonfigurasi di file .env');
  }

  const res = await fetch('https://osu.ppy.sh/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: parseInt(clientId),
      client_secret: clientSecret,
      grant_type: 'client_credentials',
      scope: 'public'
    })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gagal mendapatkan token: ${res.status} - ${err}`);
  }

  const data = await res.json();
  tokenCache.access_token = data.access_token;
  tokenCache.expires_at = now + data.expires_in * 1000;

  return tokenCache.access_token;
}

// ─── Helper: osu! API Request ──────────────────────────────────────────────────
async function osuRequest(endpoint, params = {}, notFoundMessage = 'Data tidak ditemukan') {
  const token = await getAccessToken();
  const url = new URL(`https://osu.ppy.sh/api/v2${endpoint}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.append(k, v));

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json'
    }
  });

  if (res.status === 401) {
    tokenCache.access_token = null; // Invalidate cache
    throw { status: 401, message: 'Sesi token expired, mencoba memperbarui token...' };
  }
  if (res.status === 403) {
    throw { status: 403, message: 'Akses ditolak oleh osu! API (periksa konfigurasi OAuth)' };
  }
  if (res.status === 404) {
    throw { status: 404, message: notFoundMessage };
  }
  if (res.status === 429) {
    throw { status: 429, message: 'Terlalu banyak permintaan (Rate Limit), coba beberapa saat lagi' };
  }
  if (res.status >= 500) {
    throw { status: res.status, message: `Server osu! sedang bermasalah (HTTP ${res.status})` };
  }
  if (!res.ok) {
    throw { status: res.status, message: `API error: HTTP ${res.status}` };
  }

  return res.json();
}

// ─── Routes ───────────────────────────────────────────────────────────────────

// Health check
app.get('/api/health', (req, res) => {
  const configured = !!(process.env.OSU_CLIENT_ID && process.env.OSU_CLIENT_SECRET);
  res.json({
    status: 'ok',
    configured,
    message: configured
      ? 'Server berjalan dan API dikonfigurasi'
      : 'Server berjalan tetapi OSU_CLIENT_ID/SECRET belum dikonfigurasi di .env'
  });
});

// Get user profile (menerima username atau user ID)
app.get('/api/user/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const data = await osuRequest(
      `/users/${encodeURIComponent(username)}/osu`,
      {},
      `User "${username}" tidak ditemukan`
    );
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ success: false, message: err.message || 'Gagal mengambil data user' });
  }
});

// Get recent scores (wajib menggunakan User ID numerik)
app.get('/api/user/:userId/scores/recent', async (req, res) => {
  try {
    const { userId } = req.params;

    if (!/^\d+$/.test(userId)) {
      return res.status(400).json({
        success: false,
        message: 'Parameter User ID harus berupa angka'
      });
    }

    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const include_fails = req.query.include_fails || '1';

    const data = await osuRequest(
      `/users/${userId}/scores/recent`,
      {
        mode: 'osu',
        limit,
        include_fails
      },
      'Riwayat permainan (Recent Scores) tidak ditemukan'
    );
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ success: false, message: err.message || 'Gagal mengambil recent scores' });
  }
});

// Catch-all: serve index.html for SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ─── Error Handler ─────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);
  res.status(500).json({ success: false, message: 'Internal server error' });
});

// ─── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('');
  console.log('  ╔═══════════════════════════════════════╗');
  console.log('  ║       osu! Live Tracker Server        ║');
  console.log('  ╚═══════════════════════════════════════╝');
  console.log(`  ► Local:   http://localhost:${PORT}`);
  console.log('');

  if (!process.env.OSU_CLIENT_ID || !process.env.OSU_CLIENT_SECRET) {
    console.warn('  ⚠  PERINGATAN: File .env belum dikonfigurasi!');
    console.warn('     Salin .env.example ke .env dan isi Client ID & Secret.');
    console.warn('     Daftar OAuth di: https://osu.ppy.sh/home/account/edit#oauth');
  } else {
    console.log('  ✓  osu! API credentials terdeteksi');
  }
  console.log('');
});

