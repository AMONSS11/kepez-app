# Kəpəz Bilet

Kəpəz FK üçün veb sayt və Android tətbiqi: oyunlar, xəbərlər, bilet sifarişi, QR bilet, qapıda yoxlama və idarə paneli.

**Real satışa hələ hazır deyil.** Ödəniş sistemi qoşulmayıb, 40 sektordan 37-də oturacaq planı yoxdur və server internetdə yerləşdirilməyib. Satışdan əvvəl nə etmək lazım olduğu [docs/RELEASE.md](docs/RELEASE.md) faylındadır.

## Demo rejimi

Server lazım deyil. Bütün məlumatlar nümunədir və yalnız brauzerdə saxlanılır.

```bash
npm install
npm run dev
```

`http://localhost:3000` ünvanını açın. **Daxil ol** səhifəsində azarkeş, qapı nəzarətçisi, kassir, menecer və admin kimi parolsuz daxil ola bilərsiniz.

## Serverlə birlikdə

Node.js 22.18 və ya daha yeni, həmçinin PostgreSQL 16 lazımdır.

```bash
cd server
npm install
cp .env.example .env        # DATABASE_URL və TICKET_SIGNING_KEY dəyərlərini yazın
set -a; . ./.env; set +a
DEMO_PASSWORD=ozunuz-secin npm run seed:demo
npm run dev
```

Başqa terminalda tətbiqi bu serverə qoşun:

```bash
NEXT_PUBLIC_API_URL=http://localhost:8787 npm run dev
```

## Testlər

| Nə yoxlanılır                                        | Əmr                                           |
| ---------------------------------------------------- | --------------------------------------------- |
| Tarix, qiymət, QR kod, demo rejimi, Android ayarları | `npm test`                                    |
| Server, real PostgreSQL ilə                          | `cd server && TEST_DATABASE_URL=... npm test` |
| Brauzerdə alışdan girişə qədər bütün yol             | `npm run build && npm run test:e2e`           |

## Android APK

Hər `push`-dan sonra GitHub Actions testləri işə salır və keçərsə, APK yaradır: **Actions → Build and test → Artifacts → KepezBilet-APK**.

Kompüterdə yaratmaq üçün Android Studio və Java 21 lazımdır:

```bash
npm run build
npx cap add android
npm run android:prepare
npx cap sync android
cd android && ./gradlew assembleDebug
```

Sayt və Google Play faylları özbaşına dərc olunmur. Hər ikisi Actions bölməsində əl ilə başladılır.

## Qovluqlar

| Qovluq                   | Nə var                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| `app/`                   | Səhifələrin ünvanları                                                                       |
| `components/`            | Ekranlar və ümumi elementlər                                                                |
| `lib/`                   | Məlumat qatı, demo rejimi, stadion planı, QR kod                                            |
| `server/`                | Bilet serveri və verilənlər bazası                                                          |
| `resources/`, `scripts/` | Android ikonları və ayarları                                                                |
| `tests/`                 | Testlər                                                                                     |
| `docs/`                  | [Audit](docs/AUDIT.md), [quruluş](docs/ARCHITECTURE.md), [satışa hazırlıq](docs/RELEASE.md) |
