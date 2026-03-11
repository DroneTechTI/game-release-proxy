require('dotenv').config();
const express = require('express');
const axios = require('axios');

const app = express();
app.use(express.text({ type: '*/*' }));

const CLIENT_ID = process.env.IGDB_CLIENT_ID;
const CLIENT_SECRET = process.env.IGDB_CLIENT_SECRET;

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('ERROR: IGDB_CLIENT_ID and IGDB_CLIENT_SECRET must be set in environment variables.');
  process.exit(1);
}

// Token cache
let cachedToken = null;
let tokenExpiry = 0;

async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;

  const res = await axios.post(
    'https://id.twitch.tv/oauth2/token',
    null,
    {
      params: {
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        grant_type: 'client_credentials'
      }
    }
  );

  cachedToken = res.data.access_token;
  // Expire 5 minutes early to avoid edge cases
  tokenExpiry = Date.now() + (res.data.expires_in - 300) * 1000;
  console.log('Token refreshed, expires in', Math.round(res.data.expires_in / 86400), 'days');
  return cachedToken;
}

// Proxy all POST /igdb/:endpoint requests to IGDB
app.post('/igdb/:endpoint(*)', async (req, res) => {
  try {
    const endpoint = req.params.endpoint;
    const token = await getAccessToken();

    const igdbRes = await axios.post(
      `https://api.igdb.com/v4/${endpoint}`,
      req.body || '',
      {
        headers: {
          'Client-ID': CLIENT_ID,
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'text/plain',
          'Accept': 'application/json'
        }
      }
    );

    res.json(igdbRes.data);
  } catch (err) {
    const status = err.response?.status || 500;
    const data = err.response?.data || { error: err.message };
    console.error(`IGDB error [${status}]:`, JSON.stringify(data));
    res.status(status).json(data);
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Game Release Tracker proxy running on port ${PORT}`);
});
