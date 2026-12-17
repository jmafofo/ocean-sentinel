# Ocean Sentinel — App Store Metadata

Paste this into App Store Connect once Apple Developer enrollment is approved.

---

## App Information

| Field | Value |
|-------|-------|
| **App Name** | Ocean Sentinel |
| **Subtitle** | AI Fish ID & Catch Diary |
| **Bundle ID** | com.oceansentinel.app |
| **SKU** | OCEAN-SENTINEL-001 |
| **Primary Category** | Sports |
| **Secondary Category** | Utilities |
| **Content Rights** | Does not contain third-party content |
| **Age Rating** | 4+ (no objectionable content) |

---

## Localisation — English (UK)

### Name (30 chars max)
```
Ocean Sentinel
```

### Subtitle (30 chars max)
```
AI Fish ID & Catch Diary
```

### Description (4000 chars max)
```
Ocean Sentinel is the fish identification app from UAEAngler, built for anglers on the UAE coast.

Photograph a fish on the boat, on the sand or from your gallery, and Ocean Sentinel names the species in seconds, with up to three likely matches, a confidence score and the features that led to each. Results take your stretch of coast into account: the Arabian Gulf or the Gulf of Oman.

IDENTIFY YOUR CATCH
Built around the species UAE anglers actually catch, including hammour, kingfish, cobia, trevally, barracuda, sheri and snapper. Identification is based on body shape and fins, so it copes with fish photographed in harsh sun or out of the water. An internet connection is needed for identification.

LOG IT TO YOUR ACCOUNT
Save the catch with its place and time to your UAEAngler account. The same account works on uaeangler.com.

FIND SPOTS
Browse UAE fishing spots with distance and directions from where you are.

THE COMMUNITY
Follow other anglers, like and comment on catches, and join local clubs. You can report any post or comment, and block any member.

WATER QUALITY
Photograph coastal water for an indication of visible pollution: algae, cloudy water, discolouration and floating debris.

FREE AND PREMIUM
Ocean Sentinel is free. Every account gets 5 fish identifications and 5 water checks a month, plus one more identification for each catch logged with a photo (up to 5). Premium on your UAEAngler account raises the limits.

YOUR DATA
A free UAEAngler account is needed. Your location is used only while the app is open, to record where a fish was caught and to filter results. You can delete your account at any time from Profile in the app.
```

### Keywords (100 chars max — comma-separated, no spaces after commas)
```
fish,fishing,identifier,species,AI,angler,catch log,UAE,marine,ocean,hamour,grouper,trevally
```
> **Note:** 93 characters — within 100-char limit. Do not repeat words already in the app name or subtitle.

### Support URL
```
https://uaeangler.com/contact
```

### Marketing URL (optional)
```
https://uaeangler.com/ocean-sentinel
```

### Privacy Policy URL (required)
```
https://uaeangler.com/privacy-policy
```

---

## Version Information

### Version Number
```
1.0.0
```

### Build Number
```
1
```

### "What's New" (for v1.0 this field is not shown, but write it for future updates)
```
Delete your account from Profile. Report posts and comments, and block members, in the community. Your free fish identifications and water checks for the month are shown on Profile, with a clear message when they are used.
```

---

## Screenshots Required

App Store Connect requires screenshots for each device size you support.

### Required sizes (2026)

| Device | Resolution | Notes |
|--------|------------|-------|
| iPhone 6.9" (16 Pro Max) | 1320 × 2868 px | **Required** — shown by default on all modern iPhones |
| iPhone 6.5" (14 Plus / 15 Plus) | 1284 × 2778 px | Required if not providing 6.9" |

> You need **at least 1, maximum 10** screenshots per device size.
> Suggested: 5 screenshots per size (see plan below).

### Screenshot Plan

| # | Screen shown | Caption overlay |
|---|-------------|-----------------|
| 1 | Camera screen identifying a Hamour | "Identify any fish in seconds" |
| 2 | Identification result card (species + confidence) | "AI-powered — built for UAE waters" |
| 3 | History screen with 10+ sightings and GPS dots | "Your personal catch diary" |
| 4 | Pollution detection result on coastal water | "Monitor water quality wherever you fish" |
| 5 | Profile screen with stats (catches + species count) | "Track your progress as an angler" |

> **Tool to create screenshots:** Use an iPhone simulator in Xcode, or [Rottenwood](https://rottenwood.app) / [Previewed](https://previewed.app) to add device frames + caption overlays without a physical device.

---

## App Review Information

### Sign-in Required?
Yes. Provide a demo account in App Store Connect (create one on uaeangler.com for the reviewer; do not use a personal account).

### Notes for Apple reviewer
```
Ocean Sentinel uses a UAEAngler account (email or Google). A demo account is provided.
1. Sign in with the demo account.
2. Tap the camera, photograph a fish or pick one from the gallery; the result appears in a few seconds.
3. Community: open any post, tap ••• to report it or block its author; long-press a comment to report or block.
4. Account deletion: Profile > Delete Account.
Free accounts have 5 identifications and 5 water checks a month. Location is used only while the app is open.
```

### Demo Account
Required. Create a dedicated reviewer account and enter it in App Store Connect.

---

## Pricing

| Tier | Price | Notes |
|------|-------|-------|
| Free download | Free | 5 fish IDs + 5 water checks a month (+1 ID per catch logged with a photo, up to 5) |
| Premium | Sold on uaeangler.com only: AED 14.99 a month or AED 99 a year | Up to 300 fish IDs and 100 water checks a month |

> Joseph's decision 2026-12-17: all payment on the website; the app sells nothing
> and shows no price or purchase link on iOS. Premium belongs to the UAEAngler
> account and switches on when the angler signs in. Apple 3.1.3(b) expects the
> same items to be offered as in-app purchases too, so review may ask for that;
> reply that the app offers no purchase of any kind (3.1.3(f)-style companion).

---

## Post-Enrollment Checklist

Once Apple Developer Program enrollment is approved:

- [ ] Log in to [App Store Connect](https://appstoreconnect.apple.com)
- [ ] Create new app → paste metadata from this file
- [ ] Note the **Apple ID** (10-digit) → add to `eas.json` as `ascAppId`
- [ ] Go to [developer.apple.com/account](https://developer.apple.com/account) → Membership → note **Team ID** → add to `eas.json` as `appleTeamId`
- [ ] Run: `eas build --platform ios --profile production`
- [ ] Create screenshots (5 per device size — see plan above)
- [ ] Create support page at `uaeangler.com/support`
- [ ] Submit for App Store review

---

## Commands (run from ocean-sentinel/)

```bash
# Build iOS .ipa for App Store (once ascAppId + appleTeamId are filled in eas.json)
eas build --platform ios --profile production

# Submit to App Store Connect automatically after build
eas submit --platform ios --latest

# Build + submit in one command
eas build --platform ios --profile production --auto-submit
```
