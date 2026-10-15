# Skyline Listers Multi-Business Starter

## Deploy to Netlify
1. Extract this ZIP on your computer.
2. Open Netlify and choose **Add new site → Deploy manually**.
3. Drag the **extracted project folder's contents** (not the ZIP) into the deploy area. If the manual deploy interface doesn't build Functions, connect this folder as a Git repository instead; Netlify Functions and npm dependencies must be built/deployed.
4. In **Site configuration → Environment variables**, add:
   - `SKYLINE_SESSION_SECRET` = a long random secret (at least 32 characters). Example generation command: `openssl rand -hex 32`
   - Optional `SKYLINE_VAT_RATE` = `0.15` (default estimate; verify the rate that applies to your business).
5. Redeploy after setting environment variables.
6. Open your site and register your business. Save the business code displayed after registration. Team members log in using that business code, their username, and password.

## Important limitations and security notes
- This is a multi-business starter: each business has its own Netlify Blobs store and its own records; authenticated sessions are signed and expire after 12 hours; passwords are stored as salted scrypt hashes; the browser never receives password hashes.
- Netlify Blobs is not a transactional relational database. Simultaneous sales or writes can race. For production use with multiple cashiers selling at the same time, migrate to a transactional database such as Postgres and enforce stock deduction/unique payment references in transactions.
- No automatic payment processor, ZIMRA fiscal-device integration, certified tax calculation, or subscription billing is included. CSV export is a management report only, not an official tax filing.
- The first business owner is created through public registration. Protect the Netlify site while testing; add rate limiting/anti-abuse controls and a business verification workflow before offering it broadly.
- Netlify manual drag-and-drop deployment may not install/build Functions. If Functions do not work, deploy from a Git repository or use Netlify CLI so dependencies and functions are built.
- Do not use real financial data until you've tested business isolation with two test businesses and reviewed deployment settings.

## Included
- `index.html`: responsive web interface
- `netlify/functions/team.js`: server-side registration, login, tenant isolation, stock, sales, stock take, day close, and team actions
- `netlify.toml`, `package.json`
