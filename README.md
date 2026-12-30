# Kəpəz Bilet

Kəpəz FK bilet seçimi üçün Next.js və Capacitor layihəsi.

## Lokal işə salmaq

```bash
npm install
npm run dev
```

## Web build

```bash
npm install
GITHUB_PAGES=true npm run build
```

GitHub Pages üçün repository adı `kepez-app` olmalıdır. GitHub repository Settings → Pages bölməsində Source olaraq **GitHub Actions** seçin.

## Android APK

Android Studio/Android SDK və Java 21 tələb olunur.

```bash
npm install
npm run build
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`

GitHub Actions workflow-u push və ya `workflow_dispatch` zamanı Web versiyasını GitHub Pages-ə yerləşdirir və Android APK-ni Actions artifact kimi yaradır.

## Vacib qeyd

Hazırkı layihə stadion sektorlarının və yerlərin vizual seçimini göstərən prototipdir. Real bilet satışı, sifarişlərin serverdə saxlanması, ödəniş, bilet QR kodu və admin paneli hələ inteqrasiya edilməyib. Real satışa çıxarmazdan əvvəl backend və təhlükəsiz sifariş/ödəniş sistemi əlavə olunmalıdır.
