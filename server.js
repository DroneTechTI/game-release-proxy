require('dotenv').config();
const express = require('express');
const axios = require('axios');

const app = express();
app.use(express.text({ type: '*/*' }));

const CLIENT_ID     = process.env.IGDB_CLIENT_ID;
const CLIENT_SECRET = process.env.IGDB_CLIENT_SECRET;  // optional if APP_TOKEN is set
const STATIC_TOKEN  = process.env.IGDB_APP_TOKEN;      // pre-obtained bearer token (optional)

if (!CLIENT_ID) {
  console.error('ERROR: IGDB_CLIENT_ID must be set in environment variables.');
  process.exit(1);
}
if (!CLIENT_SECRET && !STATIC_TOKEN) {
  console.error('ERROR: Either IGDB_CLIENT_SECRET or IGDB_APP_TOKEN must be set.');
  process.exit(1);
}

// Token cache (used only when doing the OAuth2 flow via Client Secret)
let cachedToken = STATIC_TOKEN || null;
let tokenExpiry  = STATIC_TOKEN ? Date.now() + 50 * 24 * 60 * 60 * 1000 : 0; // static token assumed valid ~50 days

async function getAccessToken() {
  // If we have a valid cached token, use it
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;

  // Otherwise fetch a fresh one via Twitch OAuth2 (requires CLIENT_SECRET)
  if (!CLIENT_SECRET) {
    throw new Error('IGDB_APP_TOKEN has expired and no IGDB_CLIENT_SECRET is set to refresh it.');
  }

  const res = await axios.post(
    'https://id.twitch.tv/oauth2/token',
    null,
    { params: { client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'client_credentials' } }
  );

  cachedToken  = res.data.access_token;
  tokenExpiry  = Date.now() + (res.data.expires_in - 300) * 1000;
  console.log('Token refreshed, expires in', Math.round(res.data.expires_in / 86400), 'days');
  return cachedToken;
}

// Proxy all POST /igdb/:endpoint to api.igdb.com/v4/:endpoint
app.post('/igdb/:endpoint(*)', async (req, res) => {
  try {
    const endpoint = req.params.endpoint;
    const token    = await getAccessToken();

    const igdbRes = await axios.post(
      `https://api.igdb.com/v4/${endpoint}`,
      req.body || '',
      {
        headers: {
          'Client-ID':     CLIENT_ID,
          'Authorization': `Bearer ${token}`,
          'Content-Type':  'text/plain',
          'Accept':        'application/json'
        }
      }
    );

    res.json(igdbRes.data);
  } catch (err) {
    const status = err.response?.status || 500;
    const data   = err.response?.data   || { error: err.message };
    console.error(`IGDB error [${status}]:`, JSON.stringify(data));
    res.status(status).json(data);
  }
});

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Game Release Tracker proxy running on port ${PORT}`));
