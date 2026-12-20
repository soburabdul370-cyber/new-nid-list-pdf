# MOMIN PDF SEARCH — Android APK Build Instructions

The `android/` directory contains the full Kotlin Android Studio project wired to the exact same backend API as the website.

## Requirements
- Android Studio Hedgehog or newer (Ladybug recommended)
- JDK 17
- Android SDK API 34

## Steps to Build APK
1. Open the `android/` folder inside **Android Studio**.
2. Wait for Gradle Sync to download dependencies.
3. Open `android/app/build.gradle.kts` and replace `"https://your-domain.com"` inside `buildConfigField("String", "API_BASE_URL", ...)` with your live HTTPS domain.
4. For testing on a device/emulator:
   - Run **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - Locate the debug APK at `app/build/outputs/apk/debug/app-debug.apk`.
5. For release distribution:
   - Run **Build → Generate Signed Bundle / APK → APK**.
   - Create or select your keystore, choose `release`, and sign the APK.
6. CLI shortcut:
   ```bash
   cd android
   ./gradlew assembleDebug
   ```

## Included Features
- Home, AI Search (Bangla & English), PDF Information, Geographic Filtering (District / Upazila / Union / Village), Search History, User Profile, Admin Access, About, and Settings.
- Swipe-to-refresh, HTTPS-only strict transport (`usesCleartextTraffic="false"`), zero local SQL database.
