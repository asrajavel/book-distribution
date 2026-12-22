# Book Distribution App: Requirements

An app for ISKCON temple volunteers to record the books they distribute, and for a few
main volunteers to track books and money moving between people.

Status: built and live at https://prabhupad-books.pages.dev/.
The books are the temple's list (WYBM2026 sheet), with prices and extra titles from the Book Marathon 2026 price sheet:
345 books in 10 languages plus kids books.

## 1. People and sign-in

- Sign-in is with a Google account only. The phone number is only stored, never used to sign in.
- On first sign-in (sign up) the person gives name and phone number, once. That is a request:
  until an admin approves it they see only "Hare Krishna, please contact Satya Sankalpa Das Prabhu or Shrikant Prabhu on WhatsApp for approval" (Refresh, Sign out) and can't read or change anything else.
- Nobody is added by an admin; every person comes from a sign-up request, except guests.
- **Guest:** a volunteer without the app. In the volunteer picker, a search that matches no one exactly offers
  the name with "Add as guest". A guest is a name only (no sign-in, phone or email), reused by name, marked "Guest" wherever listed.
- Rejecting deletes the request (they can ask again). Removing approval later locks a person out; their past entries stay.
- Pending people don't appear in volunteer pickers or anywhere else. Enforced by the row rules.
- **Admin** is a per-person switch, set directly in the database.
- Avatars show the person's Google photo (saved on each sign-in), else initials.

## 2. Events and distributing books (every volunteer)

- **Event:** one distribution outing. Date, place, volunteers, who started it, open or closed,
  and each volunteer's hours once closed. One open event per person.
- **Entry:** books and quantities only, inside an event. Price comes from the book.
- Only the volunteer who started the event (the host) records its entries and edits it.
  The host is marked wherever the event's volunteers are listed.
- **Tabs:** Distribute, Current event, Past events, Analytics (plus Admin for admins).
  Current event is greyed out while there is no open event.
- **Books:** a title in a language (Bhagavad Gita in Tamil, English, Hindi, Kannada, ...).
  Each has one fixed price and a kind: Common, Rare or Kids. No points.
  Most have the code on the temple's price sticker (FG00805), from the BM 2026 price sheet.
  Common books, in this order, in every language that has them: BG, Krsna, SSR, JOSD, SB 1, RV, IQ EQ SQ, BBD, PQPA, SC.
  Kids books are A to Z.
  Kids books (mostly coloring books) are English only; their language is stored and shown as KIDS.
- Books show by short name (BG, Krsna, SSR, Iso), else the full name; search also matches the full name,
  with the language as a muted 3-letter code (ENG), or KIDS.
- Each title has one cover for all its languages (`covers/`, named after the book); sets show the stacked volumes.
  Titles without a known cover show a grey slot.
- **Distribute, no open event:** Start event form. Date (defaults to today, can be any past date),
  place (see Places), volunteers (search and tap to add; added ones move up as chips with ×; the host is always on it).
- **Distribute, event open** ("Book distribution") must be fast on a phone:
  - One tag row, scrolls sideways: ENG, KIDS, KAN, TEL, HIN, TAM, ORI, MAL, then the other languages A to Z. ENG is selected by default.
  - A language tag shows the common books in that language, then the rare books
    folded under "More books" in A to Z order (shows how many are entered). Search also finds rare books.
    Folded, the rare books already entered stay listed under it. The tag row keeps its sideways scroll.
  - KIDS shows the kids books A to Z.
  - Tap + / − on each book.
  - Search box: matches part of the name, or initials (KB = Krishna Book).
  - The scanner reads a price sticker and adds one of that book. Each book scans once per entry; a second scan says "already added" (more copies are the +).
  - Start and Edit event have Payment, Cash or UPI (default), with the host's UPI ID (the last one used), saved on the event.
  - Distribute is scan-first: a camera panel (Tap to scan; off again after Save, a minute idle, a tab switch or the screen locking) over the books scanned for this buyer; "+ Manual" opens the book list (Done returns); Save saves the sale; for a UPI event it then shows the UPI QR with the total, with Close below it.
  - Starts at zero. Save adds an entry to the event, stays on the page, shows "Saved", and clears the quantities.
    Unsaved quantities are kept on the phone, so they survive the app being closed.
- **Current event:** event details (editable), its entries newest first (each editable), total.
- **Close event:** hours for each volunteer, prefilled with the time since the start rounded to
  half an hour. Change with + / − (half an hour each) or type. Hours show one decimal (1.0).
  Optional gist below, free text up to 500 characters ("Good crowd and good response").
  A "Close event?" popup confirms, then the event moves to Past events.
- **Past events:** closed events the person started or was on. Opens to details, hours and entries.
  The host can edit all of it; other volunteers only see it.
- **Add entry** (host): the round orange + by Entries. Past event: the book picker, saved to that event.
  Current event: opens Distribute.
- **Phone back** (swipe or button) closes a popup, else does what the screen's back button does; on Event, History or Admin it goes to Distribute, and on Distribute it leaves the app. Going back returns to the same scroll position.
- **Pull down** at the top of a screen refreshes its data in place (the app's own spinner, not the browser's reload); when a new release is out it reloads into it.
  A reload comes back to the same tab (and open past event); a screen with a form in progress opens at its tab. Not on the scan screen, map or popups.
  Leaving Edit entry or Edit event with changes asks "Discard changes?".
- Slow saves show "Saving…"; no network shows "No internet. Try again."
- Everything tappable shows a pressed state at once; no browser tap flash. + / − changes only its own row and the totals.
- Motion (off with the phone's reduce-motion setting): deeper screens slide in from the right and back slides them out,
  tabs fade and a bar above the tabs slides to the chosen one; the selected book tag's pill slides to the tapped tag; popups and the toast rise in; buttons shrink when pressed; a count bumps on + / −; a just-saved entry is highlighted once.
- **Delete** (host): "Delete entry" or "Delete event" in the bottom bar of Edit entry and Edit event,
  with a popup: "Delete this event?" plus how many entries go with it. Rows are really deleted; the audit log keeps them for recovery.

### Places

- A place is a name plus latitude and longitude, in one list shared by all volunteers.
- Pick: saved places nearest first, with search. One within 150 m is preselected.
  Without location or for a past date, most recently used first.
- New location (any volunteer, the round + on the Place screen): a map filling the screen, pin fixed in the centre, move the map under it (starts at the current location), a live blue dot for the current location, a bottom-right button to go back to it, and
  nearby saved places shown. Type a name and save. Names are unique.
- Location is read only on Start event (today's date) and New location, asked at that moment.
  Denied: most recently used first, and the map starts at the city.

## 3. Analytics (everyone)

- **On trial:** the tab shows only for a few people (`TRIAL` in `app.js`). To open it to everyone, remove that, and add to `privacy.html`: "Your name, hours and book totals are visible to the other volunteers."
- Totals of all events. Books of open events count straight away; hours, per hour and a person's books wait until the event is closed (People shows "–" until then). Never a single event's details. Added up by one database function, because the row rules hide other people's events.
- One date button for every screen: All dates, Today, or a week, "Week 52 (21 – 27 Dec)" (calendar week numbers, Monday to Sunday).
- **Event hours:** the longest volunteer's hours in an event (8 h and 4 h: 8 event hours, 12 volunteer hours).
- **A person's books** are an estimate, the event's books shared by hours, shown with "~" and a note that opens the explanation.
- **Per hour** (books per hour) shows "–" for a person under 30 hours (10 in a week) and for a place under 10 (5 in a week). For a place it is per event hour.
  Events with 20 or more books per volunteer hour (bulk orders) are left out of it, but count in every total.
- **Summary:** books, value of books (at the price on the day of sale) and volunteer hours come first; below them distinct volunteers, distinct places and event hours; then a chart by week (tap a week to choose it), or by day in a week.
- **People** and **Places:** ranked lists with fixed columns Hours, Books, Per hour; the headings sort, and the bar follows the sorted one.
  Your own row is repeated on top of People.
- **Places** has a List / Map switch: the Admin map (a circle per place, larger for more books; tap for its name) for the chosen dates.
- **Books:** by language (pie: KIDS, KAN, ENG, TEL, Other), by title (all its languages together, no kids books), and Top books per language with covers.
- Lists show 10, then Show all / Show less.

## 4. Admin

- **Admin tab (admins only):** Map, People (requests at the top with Approve / Reject; a count badge
  on the Admin tab while any wait; then everyone with phone and email, tagged Admin or Guest), Places, and Events: open events under "Live now" at the top, then every closed event by everyone, newest first,
  rows like History; tap to see the event (view only unless you are its host). A blue dot on Events while any is live;
  Events reloads its data each time you open it.
- **Events, Download all:** an Excel file (.xlsx, written in the app, no library) of closed events only, three sheets:
  Sales (a row per book line: date, time, event #, place, host, volunteers, payment, book, short name, language, kind, code, qty, price, amount),
  Events (a row per event: date, event #, place, host, volunteers, volunteer count, total hours, books, amount, payment, started, closed, gist),
  Volunteers (a row per person per event: date, event #, place, person, guest, hours; no books, as books aren't per person).
- **Places:** every place A to Z with search, its events and books; a "Download all" button beside search downloads them as CSV (name, latitude, longitude, events, books); the pencil renames it (popup with a small map of where it is; names stay unique).
  Only admins rename. The pin can't be moved.
- **Map:** a circle per place, larger for more books, with period filter
  (today, this week, all) above the map; the map fills the rest of the screen. The real app uses the city's actual map.
- Apart from admins, nobody sees events they were not on (only the totals in Analytics). Others don't see an event while it is open.
- Events show as date · place everywhere.
- Past events and Admin Events are grouped by month, newest first, under a "December 2026" heading.

## 5. Decided against, for now

- Approval or confirmation of entries.
- Offline sync (past-date entry covers bad network).
- Teams and marathons.
- Recording entries by other volunteers on the event.
- Duplicate-entry warning.
- Vibration on taps and scans (didn't work on Android; iPhone web apps can't).
- Checks across events (a volunteer on someone's open event can still start their own, or be on two at once).
- Google Places lookup for place names.
- A RARE tag with a language dropdown per book (rare books stay under "More books").
- Merging places and moving a place's pin.
- Storing the volunteer's GPS point on each entry or event, and tracking in the background.
- Play Store, App Store and sideloaded APKs (the installed web app covers Android and iPhone).

## 6. Open points

- Full names of SP SKC and the titles added from the price sheet (guessed from its short names). Kannada HKC has no price, so it isn't loaded.
  Not loaded from the price sheet: "Tam - Chaitanya Charitamruta" at 200 (single book or set?).
- No cover yet: SP SKC, Sri Chaitanya Sambhrama, Chaitanya Mahaprabhu (TEL), and kids Gokula Nanda Krishna
  (none on mayapur.store or vcgifts.in either; Dasavatara, Govinda Krishna, Krishna Lila, Gopa Krishna, Radha and Krishna are photos of our copies).
  From the price sheet (not on prabhupadabookstore.com): A Friend to All, Life Story of SP, SP Brief Life Sketch, Sri Chaitanya SKC and the three Krishna SKC books,
  Mahasadhaka Avalokana, Bengali Ekadashi Mahatmya, Gita Mahatmya, Geeta Gyan, Lord Caitanya in Five Features, Preaching Is the Essence.
- The city the map starts at when location is denied and no place is saved (`CITY` in app.js, a placeholder).
- Later: when location fails (Start event, New location, the location button), a popup by reason:
  blocked (steps to allow it in Chrome or iPhone settings; the app can't ask again), phone location off, or timed out (try again).
  The browser's own permission prompt stays as the first ask.

## 7. Planned build

- Mobile-first installable web app (PWA). Shared as a link and QR code in the volunteers' group.
  Android: Install from Chrome. iPhone: Safari, Share, Add to Home Screen; install before signing in.
  In a browser tab, a small banner shows how to install.
- Supabase: Google sign-in, Postgres, per-row access rules.
- Ownership: code in the developer's public GitHub repo (asrajavel/book-distribution).
  Supabase on the developer's account (an email alias); Google OAuth client in the developer's
  Google Cloud project, published unverified (sign-in shows the Supabase address). Add the temple
  account as an owner of both later.
- Data shape: an entry has one row per book line (book, quantity, price at the time of sale),
  an event has one row per volunteer (hours).
- All dates and times are IST (the database time zone), nowhere else. Each Save goes through one database function, all or nothing.
- Plain HTML, CSS and JS modules, no build step or framework. supabase-js and Leaflet from a CDN at pinned versions.
  `// @ts-check` for editor type checks. Hand-written manifest and service worker (bump its version on each release).
- Leaflet with OpenStreetMap's own tiles (free, no key; shows apartment and building names; light only).
- No server: Cloudflare Pages at https://prabhupad-books.pages.dev/, deployed from the GitHub repo's main on each push
  (needs privacy.html there for Google's consent screen), the browser talks to Supabase with the anon key.
  All access checks are Supabase row rules; linking a signed-up account to its person row is a database function.
- Audit log: every insert, update and delete on every table, written by one generic database trigger
  into one table (when, who, action, table, row, old and new row, transaction). Admins read it; nobody writes it.
  Sign-ins are in Supabase's own auth logs. Page views are not logged.
- Daily backup: a GitHub Action in the private repo `asrajavel/book-distribution-backup` exports every public table
  to `<table>.csv` and commits only when something changed; git history gives the snapshot for any date.
  It also keeps the free Supabase project from pausing; a failed run emails the owner.
- Test Google sign-in inside the installed app on a real iPhone first.
- Order: sign-in, books, events, distribute, past events, admin.

## Parked

- Stock and ledger (lending, returns, payments, books in hand) is out for now.
  Requirements and the working mockup are in `archive/stock/`.
