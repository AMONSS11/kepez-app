# Audit of the original project

Inspected on 30 December 2026: the public repository `AMONSS11/kepez-app`, commit `e177a66`, with all three source ZIPs, the full commit history and all four GitHub Actions runs.

`AMONSS11/kepez-android`, the repository named in the brief, could not be opened, and it is not among the repositories the linked GitHub account offers. The owner chose `kepez-app` as the home for this work. If `kepez-android` holds different code, that code still needs its own audit.

## What it was

A prototype website packed into an Android app. Its README already said it had no server, payments, QR codes or admin panel.

|                            |                                                                  |
| -------------------------- | ---------------------------------------------------------------- |
| App                        | Next.js 16 (static export), React 19, TypeScript, Tailwind CSS 4 |
| Android                    | Capacitor 8, app ID `az.kepez.bilet`                             |
| 3D page                    | three.js 0.170                                                   |
| Server and database        | None                                                             |
| Tests                      | None                                                             |
| Secrets in code or history | None found                                                       |

Working features: a zoomable stadium map with 40 sectors and 4 prices, seat picking in sectors S3, S4 and S5, a running total, and a 3D demo. All of them are still there.

The APK build passed 3 times out of 4. The first run failed because it started before the ZIP it needed was uploaded.

## Findings

| #   | Finding                                                                                                                                     | Now                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1   | The source existed only inside ZIP files, so changes could not be compared or reviewed.                                                     | Unpacked, unchanged, in its own commit                                                     |
| 2   | The APK workflow unpacked two versions of the source over each other. Which one won depended on file order.                                 | One source, no unpacking                                                                   |
| 3   | The ZIP held a second workflow that would have published the website on every push to `main`.                                               | Publishing is started by hand and asks for confirmation                                    |
| 4   | Every test APK was signed with a new key and had version 1, so Android refused to install it over the previous one.                         | One test key, rising version numbers                                                       |
| 5   | Picked seats were never saved, and nothing stopped two people picking the same one.                                                         | Server with a database rule against double booking                                         |
| 6   | On Android, the Back button closed the app from any page.                                                                                   | Goes back a page                                                                           |
| 7   | Android had no camera permission, which QR scanning needs.                                                                                  | Added                                                                                      |
| 8   | Android backup was on, which would have copied logins off the phone.                                                                        | Off                                                                                        |
| 9   | The 3D page went blank on phones without 3D graphics, never freed graphics memory, and its Back button did nothing when opened from a link. | Fixed; the scene itself is unchanged                                                       |
| 10  | The "3D DEMO" button sat on top of the bar that shows the total.                                                                            | Now a link in the page                                                                     |
| 11  | Sectors had no names for screen readers and ignored the Space key.                                                                          | Fixed, tested with the keyboard alone                                                      |
| 12  | GitHub warned that the build actions were out of date.                                                                                      | Updated                                                                                    |
| 13  | There is no `package-lock.json`, so two builds can use different library versions.                                                          | **Still open.** Run `npm install` in the root and in `server/`, and commit both lock files |
| 14  | The 3D stadium is a generic bowl of 12 blocks. Its prices (5, 8 and 15) do not match the map.                                               | **Still open.** Marked as a demo in the app                                                |
| 15  | Known problems in libraries were not checked, because downloads were off in the workspace.                                                  | **Still open.** Run `npm audit`                                                            |
