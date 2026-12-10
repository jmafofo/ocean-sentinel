# App signing and notarisation — shared guide (2026-12-10)

For every agent working on Joseph's apps: GetButlr (web, mobile, Studio Companion), VoxFlow, Ocean Sentinel,
UAE Angler. Public facts only. **No key, password or certificate file ever goes into a repository, a chat, a room
post or a ticket.** Everything that needs a password is typed by Joseph himself (agents cannot pass a password to
an interactive prompt, and must not ask for one).

## What exists

All files live on Joseph's Mac in `~/Documents/Official/getbutlr-signing/` (folder 700, files 600, backed up by Joseph).

| Item | For | Details |
|---|---|---|
| Apple Distribution: Joseph Mafofo (64NZFM862H) | iOS/iPadOS apps → App Store Connect, TestFlight, Ad Hoc | expires 2027-12-10; keychain identity SHA-1 `5D2F95221F92E9FCC92E6DBA508C787B881DEF91` |
| Developer ID Application: Joseph Mafofo (64NZFM862H) | macOS apps distributed outside the Mac App Store (notarised), e.g. VoxFlow for Mac | expires 2028-01-09; identity SHA-1 `EBF3CB7CCD1CAFBEAA9E44C5E5ECF34CB21F5CB0` |
| Private key for both | — | `apple-signing.key`, also imported into Joseph's login keychain |
| Android upload key | **GetButlr only** (`com.blackpearl.getbutlr`) | `getbutlr-upload.jks`, alias `getbutlr-upload`; fingerprints in `docs/mobile/android-upload-key.md` (GetButlr repo) |

Apple team: **64NZFM862H** (account jmafofo@gmail.com). The Apple certificates belong to the team, so any app of
the team can use them (GetButlr, Ocean Sentinel `com.oceansentinel.app`, VoxFlow).

Two **older** "Developer ID Application: Joseph Mafofo" identities are also in the keychain
(`93E37E61…`, `C8D170F3…`). Always sign with the **SHA-1 above**, never by name, so the old ones are never picked.

## macOS: sign and notarise (Developer ID)

```
codesign --force --deep --options runtime --timestamp \
  --sign EBF3CB7CCD1CAFBEAA9E44C5E5ECF34CB21F5CB0 "YourApp.app"
ditto -c -k --keepParent "YourApp.app" YourApp.zip
xcrun notarytool submit YourApp.zip --keychain-profile getbutlr-notary --wait
xcrun stapler staple "YourApp.app"
spctl -a -vvv "YourApp.app"     # expect: accepted, source=Notarized Developer ID
```

The notary profile `getbutlr-notary` does not exist yet. **Joseph creates it once, himself**, after making an
app-specific password at appleid.apple.com:

```
xcrun notarytool store-credentials getbutlr-notary --apple-id jmafofo@gmail.com --team-id 64NZFM862H
```

(it prompts for the app-specific password; the password then lives only in his keychain). Installer packages
(.pkg) would need a separate **Developer ID Installer** certificate, which does not exist yet.

## iOS (Apple Distribution)

- Local Xcode builds: the identity is in the keychain; select team 64NZFM862H.
- EAS builds (Expo: GetButlr `mobile/`, Ocean Sentinel): EAS needs the certificate as a `.p12`. Exporting it sets a
  `.p12` password, so **Joseph** runs `eas credentials` (or exports from Keychain Access) and types the password.
  Alternatively let EAS manage its own distribution certificate.
- Provisioning profiles are per app (bundle ID) and are made in the Apple portal or by EAS.

## Android

- GetButlr: the upload key above (Play App Signing; Google holds the app signing key). GetButlr is **not** going
  on Google Play for now (Joseph, 2026-12-10), so nothing is pending.
- **Ocean Sentinel needs its own upload key** (`com.oceansentinel.app`); do not reuse GetButlr's. Make it the same
  way: Joseph runs `keytool -genkeypair …` in Terminal (Android Studio's JBR keytool:
  `/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/keytool`) and keeps the password, or let EAS
  generate and hold it (`eas credentials`).

## Studio Companion

The Chrome extension is published through the Chrome Web Store (Joseph uploads); it needs none of the above. A
future native mobile companion would use the iOS/Android sections.

## Rules

1. Never copy `apple-signing.key`, `.jks`, `.p12` or `.cer` files into a repo, a room, a ticket or a message.
2. Never ask for, store or repeat a password or app-specific password.
3. Sign by SHA-1, not by name.
4. Revoking or creating certificates in the Apple or Google consoles is Joseph's decision.
