require('dotenv').config();
const { google } = require('googleapis');
const http = require('http');
const url = require('url');

// Load credentials from environment variables
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/callback';

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Error: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in .env file');
  process.exit(1);
}

const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

const scopes = ['https://www.googleapis.com/auth/calendar'];

// Generate auth URL
const authUrl = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  scope: scopes,
  prompt: 'consent'
});

console.log('\n========================================');
console.log('  Google Calendar Authorization');
console.log('========================================\n');
console.log('Opening browser for authorization...\n');
console.log('If browser does not open, visit this URL:\n');
console.log(authUrl);
console.log('\n========================================\n');

// Create local server to receive callback
const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/callback')) {
    const query = url.parse(req.url, true).query;
    const code = query.code;

    if (code) {
      try {
        const { tokens } = await oauth2Client.getToken(code);

        console.log('\n========================================');
        console.log('  SUCCESS! Copy this refresh token:');
        console.log('========================================\n');
        console.log('GOOGLE_REFRESH_TOKEN=' + tokens.refresh_token);
        console.log('\n========================================');
        console.log('Paste this value in your .env file');
        console.log('========================================\n');

        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`
          <html>
            <body style="font-family: Arial, sans-serif; padding: 40px; text-align: center;">
              <h1 style="color: green;">Success!</h1>
              <p>Authorization complete. Check your terminal for the refresh token.</p>
              <p>You can close this window.</p>
            </body>
          </html>
        `);
      } catch (err) {
        console.error('Error getting tokens:', err.message);
        res.writeHead(500, { 'Content-Type': 'text/html' });
        res.end('<h1>Error</h1><p>Failed to get tokens. Check terminal.</p>');
      }
    } else {
      res.writeHead(400, { 'Content-Type': 'text/html' });
      res.end('<h1>Error</h1><p>No authorization code received.</p>');
    }

    // Close server after response
    setTimeout(() => {
      server.close();
      process.exit(0);
    }, 1000);
  }
});

server.listen(3000, async () => {
  console.log('Waiting for authorization...\n');

  // Try to open browser automatically
  const start = process.platform === 'win32' ? 'start' :
                process.platform === 'darwin' ? 'open' : 'xdg-open';
  require('child_process').exec(`${start} "${authUrl}"`);
});
