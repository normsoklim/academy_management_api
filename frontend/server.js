// Minimal static server for the Google auth test UI.
// Serves the single-page app on port 3000 (matching FRONTEND_URL) and answers
// the /auth/callback route that the backend redirects to after Google sign-in.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX = path.join(PUBLIC_DIR, 'index.html');

const server = http.createServer((req, res) => {
  const pathname = req.url.split('?')[0];

  // The backend redirects here with ?token=...&expiresIn=... after Google OAuth.
  if (pathname === '/' || pathname === '/auth/callback') {
    fs.readFile(INDEX, (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('index.html not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log(`A&A-AMS auth test UI running at http://localhost:${PORT}`);
});
