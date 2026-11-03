# BFWLA Stockroom

Two pages behind one Microsoft sign-in:

- **Stockroom** (`/`): blanks kept in the store — what's on the shelf, what was pulled and needs
  ordering, what's on order, and when it arrives.
- **Gift cards** (`/giftcards.html`): issue 15-digit gift cards, look them up, redeem them, and
  print them on the West LA gift card design.

ASP.NET Core 10 minimal API + SQLite (EF Core), with a plain HTML/CSS/JS frontend in `wwwroot`
served by the same app.

Sign-in uses your Microsoft work accounts (`<name>@bigfrogwestla.onmicrosoft.com`) through
Microsoft Entra ID. Only accounts in that tenant can sign in, and the history log records who
pulled, ordered, received or counted each item.

## Setup (once)

Needs the .NET 10 SDK (`winget install Microsoft.DotNet.SDK.10`). `global.json` pins the build to SDK 10.

### 1. Register the app in Microsoft Entra

1. Go to https://entra.microsoft.com, signed in as an admin of bigfrogwestla.onmicrosoft.com.
2. **Applications → App registrations → New registration.**
   - Name: `BFWLA Stockroom`
   - Supported account types: **Accounts in this organizational directory only (single tenant)**
   - Redirect URI: platform **Web**, `https://localhost:5081/signin-oidc`
   - Register.
3. On the app's **Overview**, copy **Application (client) ID** into `src/Stockroom.Api/appsettings.json`
   as `AzureAd:ClientId`. The tenant (`bigfrogwestla.onmicrosoft.com`) is already filled in.
4. **Authentication** → under *Implicit grant and hybrid flows*, tick **ID tokens** → Save.
   (The app only signs people in, so it needs no client secret.)
5. Optional, to allow only certain people: **Enterprise applications → BFWLA Stockroom →
   Properties → Assignment required = Yes**, then add them under **Users and groups**.
   Otherwise everyone in the tenant can sign in.

The client ID isn't a secret; it's fine in `appsettings.json`.

### 2. Trust the local HTTPS certificate

Microsoft sign-in needs HTTPS. On the store computer, once:

```
dotnet dev-certs https --trust
```

## Run

```
cd src/Stockroom.Api
dotnet run
```

Opens https://localhost:5081 and sends you to Microsoft to sign in; you stay signed in for
14 days on that browser. **Sign out** is in the top-right corner.

The database file `stockroom.db` is created next to the project on first run and seeded from
`Data/seed.json` (the stock replacements on S&S order 77432390) only when the database is empty.
Delete `stockroom.db` to start over. A database from an earlier version is upgraded in place on
startup: it gains the "who" column (older history rows show no name) and the gift card tables.

To change where the database lives, set `ConnectionStrings:Stockroom` in `appsettings.json`,
e.g. `"Data Source=C:\\BigFrog\\stockroom.db"`.

### Using it from other computers

Microsoft only accepts plain `localhost` or HTTPS addresses for sign-in. To open it from
another computer you need a name for the store PC (e.g. `stockroom.bigfrogwestla.local` or a
real domain), an HTTPS certificate for that name configured in Kestrel, and that address added
as another redirect URI (`https://<name>:5081/signin-oidc`) in the app registration.

## Tests

```
dotnet test
```

Tests use xUnit v3 on the Microsoft Testing Platform (set in `global.json`), which the
.NET 10 SDK's `dotnet test` and Visual Studio run directly.

The tests replace Microsoft sign-in with a stand-in user, then check that the API refuses
signed-out requests, that a full pulled/ordered/arrived cycle records who did each step,
that an older database is upgraded, and that gift cards issue valid numbers, redeem correctly,
can't be overdrawn by simultaneous redemptions, and handle existing/void/corrected cards.

## Gift cards

- **New gift card:** pick an amount ($25–$150 buttons or any amount up to $5,000), how many
  (up to 50 of the same amount, e.g. promo cards), and Sold or Promo. Buyer, recipient,
  CoreBridge order and notes are optional. Then **Print**.
- **Numbers:** 15 digits from a cryptographic random generator; the first digit is never 0 and
  the last is a Luhn check digit (the same scheme credit cards use), so one mistyped digit or two
  swapped digits are caught at lookup instead of finding the wrong card. Numbers are unique.
- **Add existing card:** for cards printed before this app (like 800211530731753). Any 15 digits
  are accepted; enter the printed amount and what's left.
- **Look up / redeem:** type or scan the number (spaces and dashes are fine), enter the amount and
  optionally the CoreBridge order it was used on. A redemption can't take a card below $0, even if
  two people redeem the same card at the same moment.
- **Correct balance:** fixes a mistake (e.g. a redemption entered twice). Needs a reason, and can't
  go below $0 or above the card's printed amount.
- **Void / Restore:** a voided card can't be redeemed (printed by mistake, never handed out).
- **Outstanding** at the top is the total customers can still spend: the balances of all cards
  that aren't void. That's the gift card liability for the books.
- Every issue, redemption, correction and void is logged with the time and who did it.

### Printing

**Print** opens one letter-size page per card, drawn at 300 dpi: the background is the PSD with
the amount and footer removed (`wwwroot/img/giftcard-template.png`), and the page draws the amount
and the footer (with the card number) on top. Use the browser's Print (margins: none) or
**Download PNG**.

- The PSD's amount font is Adobe's Trajan Color with a beveled gold effect, which a web page
  can't use. The page uses Cinzel (a free Trajan-style face) with a gold gradient instead, so
  the amount looks close to the PSD but not identical. Amounts with cents ($25.50) and four
  digits ($1000) shrink to fit.
- The footer uses Century Gothic when it's installed (it is on Windows with Office), otherwise
  the similar Questrial.
- To change the design, edit the PSD, hide the `$150` and footer text layers, export as
  2550 × 3300 PNG and replace `wwwroot/img/giftcard-template.png`.

## How stock moves

| Action | Shelf | Need to order | On the way |
|---|---|---|---|
| Pulled from stock (n) | −n | +n | |
| Mark ordered (n) | | −n | +n (one lot per supplier order) |
| Arrived (n of a lot) | +n | | −n (lot removed at 0) |
| Count (n) | = n | | |

Every action writes a history row. Items with no shelf count ("not counted") stay that way
until you count them; arrivals don't invent a shelf number.

## API

| Method | Path | Body |
|---|---|---|
| GET | `/api/me` | → signed-in name and address |
| GET | `/api/summary` | |
| GET | `/api/items?status=need\|way&q=text` | |
| GET | `/api/items/{id}` | returns item + history |
| POST | `/api/items` | `{brand, style, color, size, onHand?, notes?}` |
| PUT | `/api/items/{id}` | `{brand, style, color, size, needed, notes}` |
| DELETE | `/api/items/{id}` | |
| POST | `/api/items/{id}/pull` | `{qty, forOrder?}` |
| POST | `/api/items/{id}/order` | `{qty, supplier, ref?, orderedAt?, forOrder?}` |
| POST | `/api/items/{id}/count` | `{onHand}` |
| POST | `/api/lots/{lotId}/arrive` | `{qty}` |

### Gift cards (amounts in requests are dollars; responses are cents)

| Method | Path | Body |
|---|---|---|
| GET | `/api/giftcards/summary` | → outstanding, issued, used up, void |
| GET | `/api/giftcards?status=active\|used\|void&q=text` | |
| GET | `/api/giftcards/lookup/{code}` | returns card + history |
| GET | `/api/giftcards/{id}` | returns card + history |
| POST | `/api/giftcards` | `{amount, count?, source?: Sold\|Promo, purchaser?, recipient?, soldOn?, notes?}` |
| POST | `/api/giftcards/existing` | `{code, amount, balance?, purchaser?, recipient?, soldOn?, notes?}` |
| PUT | `/api/giftcards/{id}` | `{purchaser, recipient, soldOn, notes}` |
| POST | `/api/giftcards/{id}/redeem` | `{amount, ref?, note?}` (409 if the balance is short) |
| POST | `/api/giftcards/{id}/adjust` | `{amount (±), note}` |
| POST | `/api/giftcards/{id}/void`, `/restore` | `{note?}` |

Every `/api` call needs a signed-in session (401 otherwise); `/signin` and `/signout` start and
end it. Errors come back as RFC 9457 problem details (`detail` holds the message the UI shows).
Style + color + size is unique (case-insensitive); a duplicate returns 409.

## Layout

```
src/Stockroom.Api/
  Program.cs              startup, sign-in, SQLite, static files
  Auth/AuthSetup.cs       Microsoft Entra sign-in, /signin, /signout, /api/me
  Data/Schema.cs          creates the database / upgrades older ones
  Data/Models.cs          Item, OrderLot, StockEvent
  Data/StockDb.cs         EF Core context + indexes
  Data/Seed.cs, seed.json first-run data
  Data/GiftCards.cs       GiftCard, GiftCardTxn, 15-digit number generator
  Api/ItemEndpoints.cs    stockroom endpoints
  Api/GiftCardEndpoints.cs gift card endpoints
  Api/Dtos.cs             request/response shapes
  wwwroot/                index.html + app.js (stockroom), giftcards.html + giftcards.js,
                          print.html + print.js (card printing), img/giftcard-template.png,
                          app.css, signed-out.html
tests/Stockroom.Api.Tests/  API tests with a stand-in signed-in user
```

## Package notes

- .NET 10 is the long-term support release (supported until November 2028).
- The projects reference only the packages they use directly: Microsoft.Identity.Web and
  Microsoft.EntityFrameworkCore.Sqlite (app), xunit.v3 and Microsoft.AspNetCore.Mvc.Testing
  (tests). Everything else comes in through those.
- Known issue: Microsoft.Identity.Web 4.16.1 pulls in System.Security.Cryptography.Pkcs and
  System.Security.Cryptography.Xml 10.0.10, which have published security advisories, so the
  build shows NU1902/NU1903 warnings. They clear once Microsoft.Identity.Web ships an update
  that references patched versions.
- Check for updates with `dotnet list package --outdated`, and for advisories with
  `dotnet list package --vulnerable --include-transitive`.

## Not built yet

- The app creates the schema with `EnsureCreated`. Switch to EF migrations
  (`dotnet ef migrations add Init`) before changing the model on a database you care about.
- OneDrive: saving or reading files in your OneDrive/SharePoint needs Microsoft Graph
  permissions and a client secret (kept with `dotnet user-secrets`, never in appsettings).
- CoreBridge integration: create "pulled" entries from orders' stock draws, and "ordered"
  lots from the daily purchase sheet.
