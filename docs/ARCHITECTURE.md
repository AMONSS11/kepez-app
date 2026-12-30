# How it is built

```
Phone app (Capacitor)  ─┐
                        ├─ the same Next.js static site ── lib/api ─┬─ demo mode, in the browser
Website                ─┘                                           └─ server/ ── PostgreSQL
```

The website and the Android app are the same files. `lib/api/types.ts` lists everything they can ask for. Two versions of it exist: `http.ts` calls the server, `demo.ts` answers inside the browser. Which one is used is decided when the app is built: with `NEXT_PUBLIC_API_URL` set it is the server, without it the demo.

`tests/api-contract.ts` runs one set of checks against both, so the demo cannot drift away from the real behaviour.

## Rules worth knowing

**A seat cannot be sold twice.** The database allows one live ticket per seat per match (`one_live_ticket_per_seat`). The code checks first so that it can give a friendly message, but the rule holds even if the code is wrong.

**A hold that runs out frees its seats at once.** Every query ignores expired holds. The clean-up job that runs each minute only tidies the records.

**Admin changes wait for bookings in progress.** A booking takes a shared lock on the match, and an admin change takes an exclusive one. That is why a seat cannot be blocked and sold in the same moment.

**A ticket opens the gate once.** Checking the ticket and marking it used is a single database update. A second rule allows one accepted scan per ticket.

**These rules are tested by force, not by luck.** `server/test/races.test.ts` stops one request halfway through, so two requests collide on every run.

**Prices come from the server.** The app sends seat numbers only. A request that contains a price is refused.

**Money is stored in qəpik** and match times are always shown in Gəncə time.

## Security

- Passwords are hashed with scrypt. Login tokens are stored only as hashes and can be cancelled from the server.
- Ten wrong passwords lock that account's login for 15 minutes. A wrong password and an unknown email get the same reply.
- A QR code holds a ticket number and a signature, and no name, email or seat. Whoever has `TICKET_SIGNING_KEY` can forge tickets, so it belongs only in the server's settings. To change it, move the old key to `TICKET_SIGNING_KEY_PREVIOUS` until the last match sold with it is over.
- Each role's permissions are in `server/src/security/permissions.ts` and checked on the server. Hiding a button in the app is only a convenience.
- The entry log and the admin log can be added to but not changed.
- Deleting an account removes its name, email and password at once. Sales and entry records stay without a name, and bought tickets still open the gate. People who worked for the club stay named in its journal, and current staff cannot delete themselves, so nobody can cover their tracks.
- Login tokens are kept in browser storage, because the Android app and the server have different addresses. That makes it important never to load scripts from other sites.

| Role      | Can do                                                                                      |
| --------- | ------------------------------------------------------------------------------------------- |
| `fan`     | Buy and see their own tickets                                                               |
| `gate`    | Scan tickets                                                                                |
| `cashier` | Find bookings, take payment                                                                 |
| `manager` | Everything above, plus cancel bookings, and manage matches, prices, seats, news and reports |
| `admin`   | Everything, including accounts and the change log                                           |

## Decisions

**No NestJS.** The original plan named it. Packages could not be downloaded while this was written, so NestJS could not be run or tested here, and an untested ticket server is not worth having. The server uses Hono, a small framework that could be tested. All booking rules are in `server/src/services` and the database, with no framework in them, so moving to NestJS later means rewriting only `server/src/http`.

**No payment provider.** `PAYMENT_MODE=cashdesk` reserves seats until staff mark the booking as paid, and only then do QR codes appear. `PAYMENT_MODE=demo` issues free tickets and is refused in production. An online provider would call `finishBooking` in `server/src/services/bookings.ts` after confirming a payment.

**Links use `?id=`** instead of `/oyun/123`, because a static site cannot know match ids when it is built.

**Inside the app, move between pages with `Link` or `router`.** Capacitor answers every full page load with the home page.

## Limits

- Scanning with the camera works in the Android app and Chrome. iPhones have no built-in QR reader for web pages, so they need a USB or Bluetooth scanner, or a library added later.
- Tested with 15,343 seats and 12,000 sold tickets: opening a match takes about 45 ms in the database. For very large rushes, cache `GET /v1/matches/:id` for a second or two in front of the server.
