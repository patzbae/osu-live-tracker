require('dotenv').config();
const fetch = require('node-fetch');

async function runDiagnostics() {
  const clientId = process.env.OSU_CLIENT_ID;
  const clientSecret = process.env.OSU_CLIENT_SECRET;
  
  console.log('=== DIAGNOSTIC REPORT ===');
  console.log('CLIENT_ID terisi:', !!clientId);
  console.log('CLIENT_SECRET terisi:', !!clientSecret);
  console.log('CLIENT_ID length:', clientId ? clientId.length : 0);
  console.log('');

  // Step 1: Test OAuth Token
  console.log('--- Step 1: OAuth Token Request ---');
  let token = null;
  try {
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
    console.log('Token HTTP status:', res.status);
    const data = await res.json();
    if (res.ok && data.access_token) {
      token = data.access_token;
      console.log('Token berhasil diperoleh: YES');
      console.log('Token type:', data.token_type);
      console.log('Expires in:', data.expires_in, 'detik');
    } else {
      console.log('Token GAGAL:', JSON.stringify(data));
    }
  } catch(e) {
    console.log('Token request ERROR:', e.message);
  }
  console.log('');

  if (!token) {
    console.log('BERHENTI: Tidak ada token, tidak bisa lanjut test user endpoint.');
    return;
  }

  // Step 2: Test user endpoint dengan username "Cook"  (placeholder - kita test dg user osu resmi)
  // Kita test dengan username "peppy" (founder osu!) untuk verifikasi endpoint benar
  console.log('--- Step 2: User Profile Endpoint Test (peppy) ---');
  try {
    const url = `https://osu.ppy.sh/api/v2/users/peppy/osu`;
    console.log('URL:', url);
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/json'
      }
    });
    console.log('HTTP status:', res.status);
    if (res.ok) {
      const data = await res.json();
      console.log('User ID:', data.id);
      console.log('Username:', data.username);
      console.log('avatar_url tersedia:', !!data.avatar_url);
      console.log('statistics tersedia:', !!data.statistics);
      console.log('country_code:', data.country_code);
    } else {
      const errText = await res.text();
      console.log('GAGAL body:', errText.substring(0, 200));
    }
  } catch(e) {
    console.log('User endpoint ERROR:', e.message);
  }
  console.log('');

  // Step 3: Test recent scores dengan user ID 2 (peppy)
  console.log('--- Step 3: Recent Scores Endpoint Test (user ID 2 = peppy) ---');
  try {
    const url = `https://osu.ppy.sh/api/v2/users/2/scores/recent?limit=5&include_fails=1`;
    console.log('URL:', url);
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      }
    });
    console.log('HTTP status:', res.status);
    if (res.ok) {
      const data = await res.json();
      console.log('Jumlah recent scores:', data.length);
    } else {
      const errText = await res.text();
      console.log('GAGAL body:', errText.substring(0, 200));
    }
  } catch(e) {
    console.log('Recent scores ERROR:', e.message);
  }

  // Step 4: Test recent scores dengan username (bukan user ID) - cek apakah backend server.js benar
  console.log('');
  console.log('--- Step 4: Recent Scores via USERNAME (seperti server.js saat ini) ---');
  try {
    const url = `https://osu.ppy.sh/api/v2/users/peppy/scores/recent?limit=5&include_fails=1`;
    console.log('URL:', url);
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      }
    });
    console.log('HTTP status:', res.status);
    if (res.ok) {
      const data = await res.json();
      console.log('Jumlah recent scores:', data.length);
      console.log('NOTE: Endpoint username untuk scores juga valid!');
    } else {
      const errText = await res.text();
      console.log('GAGAL body:', errText.substring(0, 200));
    }
  } catch(e) {
    console.log('ERROR:', e.message);
  }
}

runDiagnostics().catch(e => console.error('Fatal:', e.message));
