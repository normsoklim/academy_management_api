# A&A-AMS Google Auth Test UI

A minimal standalone test UI for signing in with Google and signing out against
the A&A-AMS backend. It is not the production Next.js app — it exists so you can
exercise the OAuth flow end to end quickly.

## Requirements

- Backend running on `http://localhost:4000` (`npm run start:dev` in the repo root).
- `FRONTEND_URL` in the backend `.env` is `http://localhost:3000` (default).

## Run

1. Start the backend (port 4000).
2. Start this UI (port 3000):

   ```
   cd frontend
   npm start
   ```

   No dependencies to install — it uses only Node's built-in `http` module.

3. Open `http://localhost:3000` and click **Sign in with Google**.

After consent, the backend redirects to
`http://localhost:3000/auth/callback?token=...`, the page stores the token in
`sessionStorage`, fetches your profile from `GET /api/v1/auth/me`, and shows it.
**Sign out** clears the token.

## Notes

- The token is stored in `sessionStorage` for convenience in this test harness.
  The production app should prefer an `HttpOnly` cookie or a BFF/session design.
- Sign out clears the client-side token only. Because access tokens are stateless
  and expire in 15 minutes, the token remains valid server-side until it expires.
  True server-side revocation needs a token blocklist or refresh-token design.
- If the API is not reachable, the UI shows a network error with the API base URL.
