# Before selling real tickets

Nothing here has been done yet. Items marked **club** need a decision or official information from the club.

## 1. First build on GitHub

The app has not yet been built with the real Next.js and Android tools, because the workspace it was written in could not download them. The first run of **Build and test** on GitHub is that check. Install the APK on a real phone and try buying, the Back button, and camera scanning.

Then run `npm install` in the root and in `server/`, and commit both `package-lock.json` files.

## 2. Official information (**club**)

- Seat plans for the 37 sectors that have none. They are added in the admin panel under **Stadion planı**.
- Confirmation of row and seat numbers in S3, S4 and S5. The current ones were read from a picture.
- Prices, the squad list, and the facts in `lib/club.ts`.
- The official crest, and permission to use it. The app uses its own plain wordmark until then.
- A native speaker's read-through of the texts.

## 3. Missing features

- **Password reset by email.** Needs an email service. Until then nobody can recover a forgotten password.
- **Online payment**, if the cash desk is not enough. Needs a contract with a payment provider.
- **A privacy policy** page. Google Play requires one. It should say that former staff stay named in the club's journal after deleting their account.

## 4. Server

Any host with Node.js 22.18 or newer and PostgreSQL 16, behind HTTPS.

```bash
cd server && npm install --omit=dev
# Settings are described in .env.example. For real use:
#   NODE_ENV=production  PAYMENT_MODE=cashdesk
#   TICKET_SIGNING_KEY=$(openssl rand -hex 32)      keep a safe copy
#   CORS_ORIGINS=https://your-site,https://localhost    the second is the Android app
#   TRUST_PROXY=true                                only behind a reverse proxy
npm run setup:stadium
ADMIN_PASSWORD=... npm run create-admin -- name@club.az "Ad Soyad"
npm start
```

`setup:stadium` reads the sector map from `lib/`, so keep the whole repository on the server. Set up daily database backups and try restoring one.

## 5. App

1. On GitHub, open **Settings → Secrets and variables → Actions → Variables** and add `API_URL` with the server's `https://` address.
2. Create the signing key once and keep it somewhere safe. If it is lost, the app can no longer be updated.

   ```bash
   keytool -genkeypair -v -keystore kepez.keystore -alias kepez -keyalg RSA -keysize 4096 -validity 10000
   base64 -w0 kepez.keystore
   ```

3. Under **Secrets**, add `ANDROID_KEYSTORE_BASE64` (the text from the last command), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`.
4. Run **Actions → Android release files**. It runs every test first and refuses to build a demo version. The result is an `.aab` file to upload to Google Play by hand. In its Data safety form, give `https://your-site/hesab/?sil=1` as the account deletion link.
5. The website is published with **Actions → Publish website**.

## 6. Match-day rehearsal

Sell a few tickets for a test match, take payment at the desk, and scan them at the gate with the phones staff will use. Include a cancelled ticket and one scanned twice.
