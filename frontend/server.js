// Minimal static server for the Google auth test UI and the Bakong payment
// tester. Serves the single-page app on port 3000 (matching FRONTEND_URL) and
// answers the routes the backend redirects to after OAuth or a Bakong payment:
//   /auth/callback        -> Google OAuth redirect with ?token=...
//   /payments/success     -> Bakong success redirect (BAKONG_SUCCESS_URL)
//   /payments/cancel      -> Bakong cancel redirect (BAKONG_CANCEL_URL)
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX = path.join(PUBLIC_DIR, 'index.html');

// Routes that serve the SPA shell. The page reads the path/query to show a
// result banner (success vs cancel) when the backend redirects here.
const SPA_ROUTES = new Set(['/', '/auth/callback', '/payments/success', '/payments/cancel']);

const server = http.createServer((req, res) => {
  const pathname = req.url.split('?')[0];

  if (SPA_ROUTES.has(pathname)) {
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
