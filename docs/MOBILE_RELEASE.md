# Releasing the iOS and Android apps

The apps are Capacitor shells around the web build (`dist/`), bundle ID / package **`com.webappslab.oddatlas`**,
Apple team **`PDBY98SCNB`** (same team and conventions as PaperKid). Native builds and uploads are run by hand on
this Mac; the website deploys itself from CI (see the README's *Hosting*).

Everything secret — signing keys, passwords, store listing files and screenshots — lives **outside the repo** in
`~/oddatlas-signing/` (its `README.md` lists every file). Never commit anything from there.

## Test before every release

```bash
npm test && npm run build && npm run e2e                     # unit + web end-to-end (Chrome)
node scripts/sim-e2e.mjs                                      # native iOS app, iPhone 16 Pro Max simulator (not signed into an Apple Account)
node scripts/sim-e2e.mjs --device "iPad Pro 13-inch (M5)" --out sim-shots-ipad
```

`sim-e2e.mjs` builds the app for the simulator, installs it fresh and drives it through `oddatlas://` app links
(launch → Today → places → Explore → Atlas → expedition → guess game → Play), screenshotting each screen and
failing on any WebView console error. Debug builds accept `-OddAtlasOpenURL <link>` as a launch argument for this
(iOS otherwise asks "Open in OddAtlas?" for every `simctl openurl`). Android: `npx cap run android` or install
`android/app/build/outputs/apk/debug/app-debug.apk` on the Pixel 9 emulator and use
`adb shell am start -a android.intent.action.VIEW -d oddatlas://place/uluru com.webappslab.oddatlas`.

## Home Screen widget (iOS)

`ios/App/OddAtlasWidget` is a WidgetKit extension (`com.webappslab.oddatlas.widget`, iOS 17+, the app's minimum)
showing today's mystery over its satellite view (small, medium, large, Lock Screen). It picks the same place as the
app: `npm run build` writes `WidgetData.json` (the daily-pick pool in app order + the keyed tile URL; git-ignored)
and the Swift code hashes the UTC date the same way. To see it without the Home Screen:

```bash
node scripts/widget-snapshots.mjs --out sim-shots   # renders widget-*.png inside the booted simulator
```

## Store assets

```bash
npm run icons                       # app icon (resources/icon-source.svg) → web, iOS and Android icons + splash
node scripts/store-screenshots.mjs  # sim-shots/ + sim-shots-ipad/ (+ widget renders) → ~/oddatlas-signing/app-store/*.jpg and play-store/*.png
```

App Store: 6 iPhone 6.9" (1320 × 2868) and 6 iPad 13" (2064 × 2752) screenshots, JPEG (App Store Connect rejects
alpha), plus `name.txt`, `subtitle.txt`, `keywords.txt`, `promotional-text.txt`, `description.txt`, `icon-1024.png`.
Play: 6 phone screenshots (1080 × 1920), `feature-graphic-1024x500.png`, `icon-512.png`, short and full description.

## iOS: build and upload

1. Bump `MARKETING_VERSION` (e.g. 1.1) and `CURRENT_PROJECT_VERSION` (must increase every upload) in
   `ios/App/App.xcodeproj/project.pbxproj`.
2. `npm run build && npx cap sync ios`
3. Archive and upload with the team's App Store Connect API key (`~/civix-signing/secrets/`, covers every app in
   team PDBY98SCNB):
   ```bash
   ~/oddatlas-signing/tools/ios-upload.sh      # archive → export → upload, prints the build number
   ```
4. New versions: `~/civix-signing/.venv/bin/python ~/oddatlas-signing/tools/release.py <version> <build> "<what's new>"`
   creates the App Store version, attaches the build, sets What's New and submits for review.

## Android: build and upload

1. Raise `versionCode` (and `versionName`) in `android/app/build.gradle`.
2. Build the signed bundle (Gradle 8.14 needs Java 21; Android Studio's bundled Java 25 is too new):
   ```bash
   npm run build && npx cap sync android
   A=~/oddatlas-signing/android
   printf 'storeFile=%s\nstorePassword=%s\nkeyAlias=%s\nkeyPassword=%s\n' "$A/upload-keystore.jks" \
     "$(cat $A/ANDROID_UPLOAD_KEYSTORE_PASSWORD)" "$(cat $A/ANDROID_UPLOAD_KEY_ALIAS)" \
     "$(cat $A/ANDROID_UPLOAD_KEY_PASSWORD)" > android/key.properties
   (cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home \
     ANDROID_HOME="$HOME/Library/Android/sdk" ./gradlew bundleRelease)
   rm android/key.properties
   cp android/app/build/outputs/bundle/release/app-release.aab $A/releases/oddatlas-com.webappslab.oddatlas-<versionName>-<versionCode>.aab
   ```
3. Upload in Play Console → Test and release (the first upload of a new app must be done in the browser).
