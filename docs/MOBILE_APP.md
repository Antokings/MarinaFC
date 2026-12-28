# Marina FC mobile app (Google Play + App Store)

One code base, three ways to use it: the website, the installable web app, and the store apps. The store apps are the
same React site wrapped with **Capacitor 8** (`capacitor.config.ts`). They use the same Supabase project, so bookings,
payments, parents and admin data are shared with the website. Nothing about the website changes.

| | Website | Store app |
|---|---|---|
| Build | `npm run build` → `dist/` (upload to the web server) | `npm run build:app` → `dist-app/` |
| Id | www.marinafootballclub.com | `com.marinafootballclub.app`, name "Marina FC" |
| Updates | upload new files | new store release (the app ships its own copy of the files) |

## Everyday commands
```bash
npm run app:sync       # build the web code for the app and copy it into android/ and ios/
npm run app:android    # same, then open Android Studio
npm run app:ios        # same, then open Xcode (Mac only)
npm run app:assets     # regenerate icons + splash from assets/ (icon-only.png, icon-foreground.png, icon-background.png, splash.png)
```
Run `npm run app:sync` after any change to the website code, before building the app.

## What the app does differently (src/lib/native.ts)
- No service worker and no "Install the app" prompts inside the app.
- Dark status bar, splash screen hidden once loaded, Android back button goes back (exits only on the first screen).
- Links that open the app (`appUrlOpen`) are shown inside it, with the token kept for the password-reset form.

## Building
**Android** (Windows / Mac / Linux): install Android Studio (JDK 21), `npm run app:android`, then Build → Generate Signed Bundle (AAB).
Or run GitHub → Actions → "Build mobile app" and download `android-app` (debug APK to try on a phone, release AAB).
Create the upload key once and keep it safe: `keytool -genkey -v -keystore marinafc-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`.
Use Play App Signing (Google holds the final key). Raise `versionCode` in `android/app/build.gradle` for every release.

**iOS** needs a Mac with Xcode (or a cloud Mac such as Codemagic / the macOS runner). `npm run app:ios`, set the Team under
Signing & Capabilities, Product → Archive → Distribute to App Store Connect. The workflow only proves the project compiles.
Raise the build number in Xcode for every upload.

## Store accounts
- Google Play Console: one-time US$25. Apple Developer Program: US$99/year. Register as an organisation (needs a D-U-N-S number) so the club, not a person, is the seller.

## Before submitting: checklist
1. **Delete account inside the app.** Required by Apple (5.1.1(v)) and Google. Built: "Delete my account" on My bookings and in the Parent portal calls the database function `delete_my_account()` (migration 037), and https://www.marinafootballclub.com/delete-account explains it for the Play Console form. Check migration 037 is applied in Supabase before submitting.
2. **Privacy policy URL**: https://www.marinafootballclub.com/privacy (exists). Fill in the data-safety form (Google) and privacy labels (Apple): name, email, phone, photos of children (parents), payment info is handled by Razorpay.
3. **Payments**: Razorpay Checkout runs inside the app's web view. Test UPI apps, cards and net banking on real Android and iPhone devices. If UPI app switching fails on a device, add Razorpay's native SDK/plugin.
   Apple: turf slots and academy fees are real-world services, so card/UPI payment is allowed (not In-App Purchase).
4. **Apple review (guideline 4.2, "minimum functionality")**: a plain website in a wrapper can be rejected. Add at least one native feature before submitting: push notifications for booking reminders / fee reminders (Firebase + APNs), plus the offline screen. Give reviewers a test login and say how to reach each feature.
5. **Children's data**: the Parent app shows photos and reports of minors; keep it behind the parent login and say so in the review notes. Do not mark the app as "made for kids".
6. **Store listing**: screenshots (phone 6.7" and 6.1", iPad if supported), 512×512 icon, 1024×500 feature graphic (Play), short and long description, category Sports, support email.
7. **Reset / sign-up email links** open the website in a browser. To open them inside the app, add Android App Links (`/.well-known/assetlinks.json`) and iOS Universal Links (`apple-app-site-association` + the Associated Domains capability) for www.marinafootballclub.com.
8. Icons: `assets/icon-only.png` was upscaled from the 512 px site icon. Replace it with the club's original 1024×1024 logo and run `npm run app:assets` for sharper store icons.

## Gating the test (until the website booking is switched on)
`/book` shows the TurfTown / Playo / District links to everyone except the logins in `contact.testBookingEmails` (src/config/contact.ts). The app follows the same rule, because it is the same code. Switch `contact.bookingMode` to `'website'` to open booking to all.

## Store texts
Draft listing, data-safety and App Privacy answers: docs/STORE_LISTING.md.

## Release signing (Android)
Create the upload key once: `keytool -genkey -v -keystore marinafc-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`. Never commit it (`*.jks` is git-ignored).
In GitHub add secrets `ANDROID_KEYSTORE_BASE64` (the file, base64: `base64 -w0 marinafc-upload.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. The "Build mobile app" workflow then produces a signed `.aab` for Play. `versionCode` follows the GitHub run number, so every build is newer than the last.
