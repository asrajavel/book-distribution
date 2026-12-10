# Book Distribution App

Read `requirements.md` first. It is the agreed requirements and the source of truth;
update it whenever a requirement is decided or changed.

## Files

- `requirements.md`: what the app must do, what was decided against, and open points.
- `index.html` + `app.js`: the app.
  Run locally with preview_start "app" (port 8000, the only local origin Google sign-in allows).
  To sign in locally without Google: `node dev-login.mjs` prints a one-time `localhost:8000/#dev=…` link; open it in the pane
  (needs `.env.local`, git-ignored: SUPABASE_SECRET_KEY, DEV_EMAIL).
  `sw.js` (bump VERSION on release), `manifest.json`, icons, `privacy.html` (linked from Google's consent screen).
- `schema.sql`: Supabase tables, row rules, app functions and audit trigger. Applied to the live project;
  run any change there too (Supabase connector) and keep this file matching.
- `rls_test.sql`: row-rule test with fake users; always rolls back, ends with "ALL TESTS PASSED". Run after schema changes.
- `archive/mockup/`: the clickable mockups shown to the temple before the app was built, and `check.js` for them.
  Their artifacts: https://claude.ai/artifact/ALZQL5PHq7Ymoy1AtxTktb (mockup.html),
  https://claude.ai/artifact/AXX9sPueTfZiSYbLWQvAeC (mockup-standard.html). Don't read them unless the user asks.
- `archive/stock/`: parked stock and ledger feature (requirements, full mockup, check).
  Don't read it unless the user brings stock back.

## Rules

- Keep every screen simple: mobile first, very little text.
- Long heredocs with backticks fail in the Bash tool here; for multi-line edits,
  write a Python script to the scratchpad and run it.
- No alert/confirm/prompt: use the in-page `.modal` popup.
- UI conventions: the screen's main action goes in the bottom bar; edit is the round pencil;
  add is the round + (accent colour), in section headers too, never a text link; buttons at least 44px; dates come before places ("17 Nov · Market").
- Hosting: Cloudflare Pages project prabhupad-books (Git-connected; pushing main deploys). Supabase Auth redirect list must include each
  hosting origin. Pages drops `.html` with a 308 (privacy.html -> /privacy).
  Pages keeps serving cover files deleted from the repo: hide one with a line in `_redirects`.
- Don't copy `../iskcon-subscriptions`' Vercel API-route design: it needed a server only because it began
  on Google Sheets (secret service-account key).
- Backup and keep-alive: `backup.yml` in the private repo asrajavel/book-distribution-backup (secret DB_URL = Supabase session pooler URI).
- Typing in the Google Cloud console or Supabase dashboard via Claude in Chrome often hits page shortcuts
  instead of the field: click the field by coordinates (getBoundingClientRect), check its value with JS, reload to confirm a save.
- `impeccable detect` can't see screens built in app.js and only reaches the sign-in page on localhost:
  review the app by walking its screens at phone size instead.
- preview_start "app" never moves off port 8000 and stops any stray server holding it. If another chat's preview holds 8000,
  preview_start refuses: ask the user to stop that preview, don't kill it.
- Covers come from prabhupadabookstore.com (product images), saved as `covers/<book-name-slug>.webp` with white borders trimmed.
  Kids book covers come from mayapur.store (Kids Corner) or vcgifts.in (Colouring & Creativity) instead.
- On the map screen, `window.map` is the #map div, not Leaflet's map (that one is module-scoped); to move the map from JS,
  focus #map and send keydown `+`/`-`/arrow keys.
- Testing the scanner locally (it is Android Chrome only): after the page loads, replace `self.BarcodeDetector` with a class whose
  `detect()` returns `[{rawValue: window.__code}]` while `window.__code` is set (an FG code from `books.code`), and
  `navigator.mediaDevices.getUserMedia` with a canvas `captureStream(10)`; then switch tabs (Event, then Distribute) so the scan screen renders.
  Set `__code` for ~700 ms per scan. Keep the browser pane visible: a hidden pane stops the camera. Saves go to the live database:
  test on an event the user started for testing.
- If you spent real effort discovering something that the next agent would also need
  and couldn't get quickly from the files (a gotcha, a non-obvious command, a hidden
  constraint), suggest one line for CLAUDE.md at the end of your reply. Don't suggest
  anything already in requirements.md or obvious from the code.
