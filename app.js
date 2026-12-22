// @ts-check
// Book Distribution app. Behaviour follows requirements.md; data lives in Supabase.
// Every access check is a row rule or database function in schema.sql.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/+esm";

const sb = createClient("https://wwfwyuzmgpadwjdwltch.supabase.co", "sb_publishable_CDmMVIqkDNxU75Vcy1g7jQ_WlFmQ9y2",
  { auth: { flowType: "pkce" } });
const L = /** @type {any} */ (window).L; // Leaflet, from the script tag
const CITY = [12.97, 77.59]; // map start when location is denied and no place is saved yet (placeholder city)

// ---------- data ----------
/** @type {{ me: any, people: Map<number, string>, books: any[], places: any[], events: any[] }} */
const D = { me: null, people: new Map(), photos: new Map(), active: new Set(), guests: new Set(), reqs: [], all: [], books: [], places: [], events: [] };
let ME = 0; // signed-in person's id
/** @param {any} p */
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
async function load() {
  const [people, books, places, events, reqs] = await Promise.all([
    q(sb.from("people").select("id, name, photo, approved, guest").order("name")),
    q(sb.from("books").select("id, name, short_name, language, kind, price, code").order("id")),
    q(sb.from("places").select("id, name, lat, lng")),
    q(sb.from("events").select("id, date, place_id, host_id, started_at, closed_at, gist, upi, event_volunteers(person_id, hours), entries(id, at, entry_lines(book_id, qty, price))")
      .order("date", { ascending: false }).order("id", { ascending: false })),
    D.me?.is_admin ? q(sb.rpc("admin_people")) : [], // everyone with phone and email; requests are the unapproved
  ]);
  D.all = reqs.filter(p => p.approved);
  D.reqs = reqs.filter(p => !p.approved);
  D.active = new Set(people.filter(p => p.approved).map(p => p.id)); // removed people only keep their name on old events
  D.people = new Map(people.map(p => [p.id, p.name]));
  D.photos = new Map(people.map(p => [p.id, p.photo]));
  D.guests = new Set(people.filter(p => p.guest).map(p => p.id));
  D.books = books;
  D.places = places;
  D.events = events.map(e => ({ ...e,
    team: e.event_volunteers.map(v => v.person_id).sort((a, b) => (b === e.host_id ? 1 : 0) - (a === e.host_id ? 1 : 0)), // host first
    hours: Object.fromEntries(e.event_volunteers.map(v => [v.person_id, v.hours == null ? "" : Number(v.hours)])),
    entries: e.entries.sort((a, b) => b.id - a.id), // newest first
  }));
}

// ---------- helpers ----------
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // IST, YYYY-MM-DD
const ago = n => new Date(Date.parse(TODAY + "T00:00Z") - n * 864e5).toISOString().slice(0, 10);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const NAME = id => esc(D.people.get(id) || "?");
const BOOK = id => D.books.find(b => b.id === id);
const SHORT = b => esc(b.short_name || b.name);
const PLACE = id => esc(D.places.find(p => p.id === id)?.name || "?");
const evOf = id => D.events.find(e => e.id === id);
const cur = () => D.events.find(e => !e.closed_at && e.host_id === ME); // one open event per person
const rupees = n => "₹" + Math.round(n).toLocaleString("en-IN");
const day = s => s === TODAY ? "Today" : new Date(s + "T00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const atDay = t => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // a timestamp's IST day, YYYY-MM-DD
const time = t => new Date(t).toLocaleTimeString("en-US", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true }); // 02:52 PM (en-IN would give "pm")
const booksN = n => n + (n === 1 ? " book" : " books");
const initials = name => String(name).split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
// Google photo, else initials (also when Google refuses it: it rate-limits repeat loads with 429).
// no-referrer: Google's photo server can refuse requests that send one.
const face = (name, photo) => photo ? `<img src="${esc(photo)}" alt="" referrerpolicy="no-referrer" data-i="${esc(initials(name))}" onerror="this.replaceWith(this.dataset.i)">` : initials(name);
const FACE = u => face(D.people.get(u) || "?", D.photos.get(u));
/** @param {Blob} blob @param {string} name */
const saveFile = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

// ---------- Excel download: an .xlsx is a zip of XML; stored (not compressed), so no library ----------
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
/** @param {[string, string][]} files name, text */
function zip(files) {
  const enc = new TextEncoder(), out = [], dir = []; let off = 0;
  const head = (size, fill) => { const b = new Uint8Array(size); fill(new DataView(b.buffer)); return b; };
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text); let c = -1;
    for (const x of d) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
    c = (c ^ -1) >>> 0;
    const common = v => { v.setUint16(8, 0x800, true); v.setUint16(14, 33, true); }; // UTF-8 names; date 1980-01-01 (method 0 = stored)
    out.push(head(30, v => { v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x800, true); v.setUint16(12, 33, true);
      v.setUint32(14, c, true); v.setUint32(18, d.length, true); v.setUint32(22, d.length, true); v.setUint16(26, n.length, true); }), n, d);
    dir.push(head(46, v => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); common(v);
      v.setUint32(16, c, true); v.setUint32(20, d.length, true); v.setUint32(24, d.length, true); v.setUint16(28, n.length, true); v.setUint32(42, off, true); }), n);
    off += 30 + n.length + d.length;
  }
  const size = dir.reduce((s, b) => s + b.length, 0);
  return new Blob([...out, ...dir, head(22, v => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true);
    v.setUint32(12, size, true); v.setUint32(16, off, true); })]);
}
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const xesc = s => esc(String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ""));
const serial = ms => ms / 864e5 + 25569; // Excel's day number
const IST = t => serial(Date.parse(t) + 5.5 * 36e5); // a timestamp as IST date and time
/** cols: [header, type] with type "" text, "n" number, "d" date (YYYY-MM-DD), "t" time of a timestamp, "dt" date and time of a timestamp
 * @param {[string, string][]} cols @param {any[][]} rows */
function sheetXml(cols, rows) {
  const col = i => String.fromCharCode(65 + i), STY = { d: 2, t: 3, dt: 4 };
  const cell = (v, i, r) => { const [, ty] = cols[i], ref = col(i) + r;
    if (v == null || v === "") return "";
    if (ty === "d") return `<c r="${ref}" s="2"><v>${serial(Date.parse(v + "T00:00Z"))}</v></c>`;
    if (ty === "t") return `<c r="${ref}" s="3"><v>${IST(v) % 1}</v></c>`;
    if (ty in STY) return `<c r="${ref}" s="${STY[ty]}"><v>${IST(v)}</v></c>`;
    if (ty === "n") return `<c r="${ref}"><v>${Number(v)}</v></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`; };
  const widths = cols.map(([h, ty], i) => ty in STY ? (ty === "dt" ? 17 : 12) : Math.min(50, Math.max(h.length + 2, ...rows.map(r => String(r[i] ?? "").length + 2))));
  return XML + `<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>
<row r="1">${cols.map(([h], i) => `<c r="${col(i)}1" s="1" t="inlineStr"><is><t>${xesc(h)}</t></is></c>`).join("")}</row>
${rows.map((r, j) => `<row r="${j + 2}">${r.map((v, i) => cell(v, i, j + 2)).join("")}</row>`).join("\n")}</sheetData></worksheet>`;
}
/** @param {[string, [string, string][], any[][]][]} sheets name, cols, rows */
function xlsx(sheets) {
  const list = sheets.map((_, i) => i + 1);
  return zip([
    ["[Content_Types].xml", XML + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${list.map(i => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", XML + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", XML + `<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map(([n], i) => `<sheet name="${xesc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", XML + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(i => `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}
<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", XML + `<styleSheet ${NS}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="20" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="22" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ...sheets.map(([, c, r], i) => /** @type {[string, string]} */ ([`xl/worksheets/sheet${i + 1}.xml`, sheetXml(c, r)])),
  ]);
}
// Admin "Download all": closed events only, as Sales (a row per book line), Events, Volunteers (a row per person per event).
function exportAll() {
  const done = D.events.filter(e => e.closed_at), who = id => D.people.get(id) || "?", where = id => D.places.find(p => p.id === id)?.name || "?";
  const KIND = { common: "Common", rare: "Rare", kids: "Kids" };
  const sales = [], events = [], vols = [];
  for (const e of done) {
    const place = where(e.place_id), host = who(e.host_id), team = e.team.map(who).join(", "), pay = e.upi ? "UPI" : "Cash";
    let n = 0, amt = 0;
    for (const en of [...e.entries].reverse()) for (const l of en.entry_lines) { const b = BOOK(l.book_id) || {};
      n += l.qty; amt += l.qty * l.price;
      sales.push([e.date, en.at, e.id, place, host, team, pay, b.name, b.short_name, b.language, KIND[b.kind], b.code, l.qty, l.price, l.qty * l.price]); }
    events.push([e.date, e.id, place, host, team, e.team.length, e.team.reduce((s, u) => s + (Number(e.hours[u]) || 0), 0), n, amt, pay, e.started_at, e.closed_at, e.gist]);
    for (const u of e.team) vols.push([e.date, e.id, place, who(u), D.guests.has(u) ? "Yes" : "No", e.hours[u]]);
  }
  saveFile(xlsx([
    ["Sales", [["Date", "d"], ["Time", "t"], ["Event #", "n"], ["Place", ""], ["Host", ""], ["Volunteers", ""], ["Payment", ""], ["Book", ""], ["Short name", ""], ["Language", ""], ["Kind", ""], ["Code", ""], ["Qty", "n"], ["Price", "n"], ["Amount", "n"]], sales],
    ["Events", [["Date", "d"], ["Event #", "n"], ["Place", ""], ["Host", ""], ["Volunteers", ""], ["Volunteer count", "n"], ["Total hours", "n"], ["Books", "n"], ["Amount", "n"], ["Payment", ""], ["Started", "dt"], ["Closed", "dt"], ["Gist", ""]], events],
    ["Volunteers", [["Date", "d"], ["Event #", "n"], ["Place", ""], ["Person", ""], ["Guest", ""], ["Hours", "n"]], vols],
  ]), `book-distribution-${TODAY}.xlsx`);
}
const hr = h => h === "" || h == null ? "" : Number(h).toFixed(1); // hours always with one decimal: 1.0
// Totals: event lines use the price at the time of sale; the picker uses today's price.
const tot = ls => ls.reduce((t, l) => ({ n: t.n + l.qty, amt: t.amt + l.qty * l.price }), { n: 0, amt: 0 });
const evLines = ev => ev.entries.flatMap(x => x.entry_lines);
const pickLines = qty => Object.entries(qty).map(([id, n]) => ({ book_id: +id, qty: n, price: BOOK(+id)?.price || 0 }));
const lineArg = qty => Object.entries(qty).map(([id, n]) => ({ book_id: +id, qty: n }));
const EMPTY = msg => `<p class="empty">${msg}</p>`;
const GOOGLE = '<svg class="g" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.540 0 6.710 1.220 9.210 3.600l6.850-6.850C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z"/><path fill="#4285F4" d="M46.980 24.550c0-1.570-.150-3.090-.380-4.550H24v9.020h12.940c-.580 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z"/><path fill="#FBBC05" d="M10.530 28.590c-.480-1.450-.760-2.990-.760-4.590s.270-3.140.760-4.590l-7.980-6.190C.920 16.460 0 20.120 0 24c0 3.880.920 7.540 2.560 10.780l7.970-6.190z"/><path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z"/></svg>'; // Google's own "G" logo, as its sign-in button guidelines ask
const ICON = {
  here: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.500" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s7-6.2 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.500-4 5-5 8-5s6.500 1 8 5"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  qr: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2M20 14v6h-6v-2M17 17h0"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/></svg>',
  torch: '<svg viewBox="0 0 24 24"><path d="M8 3h8v4l-2 3v11h-4V10L8 7zM8 7h8M12 13v2"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  add: '<svg viewBox="0 0 24 24"><path d="M12 6.5C10 5 7 4.500 3.500 5v13.500C7 18 10 18.500 12 20c2-1.500 5-2 8.500-1.500V5C17 4.500 14 5 12 6.500zM12 6.500V20"/></svg>',
  event: '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
  past: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  stats: '<svg viewBox="0 0 24 24"><rect x="4" y="12" width="4" height="8" rx="1"/><rect x="10" y="5" width="4" height="15" rx="1"/><rect x="16" y="9" width="4" height="11" rx="1"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  admin: '<svg viewBox="0 0 24 24"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/></svg>',
  ok: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
};

// ---------- location ----------
const metres = (a, b) => { // haversine
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
};
const far = m => m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1) + " km";
// Asked only on Start event (today) and New location, at that moment.
function locate(then) {
  navigator.geolocation?.getCurrentPosition(p => { S.here = { lat: p.coords.latitude, lng: p.coords.longitude }; then(); },
    () => {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}
const lastUsed = id => D.events.reduce((m, e) => e.place_id === id && e.date > m ? e.date : m, "");
// Nearest first with a location for today; else most recently used first.
const sortedPlaces = date => S.here && date === TODAY
  ? [...D.places].sort((a, b) => metres(S.here, a) - metres(S.here, b))
  : [...D.places].sort((a, b) => lastUsed(b.id).localeCompare(lastUsed(a.id)) || a.name.localeCompare(b.name));

// ---------- state ----------
const newPick = () => ({ qty: {}, lang: "ENG" }); // books for the next entry
const S = /** @type {any} */ ({ screen: "loading", tab: "add", add: newPick(), evf: null, adminTab: "map", period: "week", here: null,
  an: { tab: "summary", wk: null, psort: "h", plsort: "n", lang: "ENG", more: false, moreT: false, map: false, pop: null } }); // Analytics; wk: the chosen week's Monday, "today", or null = all dates
let pick = S.add; // the form on screen: book picker, or event details

function startForm() { // the Start event form; reads the location once for today's date
  if (S.evf) return S.evf;
  S.evf = { date: TODAY, place_id: null, team: [ME], pay: "upi", upi: lastUpi() };
  locate(() => {
    const f = S.evf, p = f && !f.place_id && f.date === TODAY && sortedPlaces(TODAY)[0];
    if (p && metres(S.here, p) <= 150) f.place_id = p.id; // preselect within 150 m
    if (S.screen === "add" || S.screen === "places") render();
  });
  return S.evf;
}

// ---------- book picker ----------
const LANG_ORDER = ["ENG", "KAN", "TEL", "HIN", "TAM", "ORI", "MAL"]; // by books sold, Dec 2026
const tags = () => {
  const langs = [...new Set(D.books.filter(b => b.kind !== "kids").map(b => b.language))]
    .sort((a, b) => ((LANG_ORDER.indexOf(a) + 1) || 99) - ((LANG_ORDER.indexOf(b) + 1) || 99) || a.localeCompare(b));
  return ["ENG", "KIDS", ...langs.filter(l => l !== "ENG")];
};
const inTag = (b, t) => t === "KIDS" ? b.kind === "kids" : b.kind !== "kids" && b.language === t;
const tagCount = (p, t) => Object.entries(p.qty).reduce((s, [id, n]) => s + (inTag(BOOK(+id), t) ? n : 0), 0);
// Matches part of the name ("krish"), each typed word starting a name word in order, or the initials ("kb").
function matches(name, q) {
  const norm = t => t.toLowerCase().replace(/-/g, " ").replace(/\s+/g, " ").trim();
  q = norm(q); name = norm(name);
  const nw = name.split(" "), ini = nw.filter(w => w !== "of" && w !== "and").map(w => w[0]).join("");
  return !q || name.includes(q) || q.split(" ").every((w, i) => nw[i] && nw[i].startsWith(w)) || ini.startsWith(q.replace(/ /g, ""));
}
const chipIn = (p, t) => { const n = tagCount(p, t); return t + (n ? `<b>${n}</b>` : ""); };
function picker(p) {
  pick = p;
  const chips = tags().map(t => `<button class="chip" type="button" data-lang="${t}" aria-pressed="${t === p.lang}">${chipIn(p, t)}</button>`).join("");
  const search = `<label class="field" aria-label="Search books">${ICON.search}<input id="pick-q" type="search" placeholder="Search books" data-bind="q" value="${esc(p.q)}"></label>`;
  return `<div class="pickhead">${search}
    <div class="chips" role="group" aria-label="Books"><i class="cind" aria-hidden="true"></i>${chips}</div></div><div id="pick-list">${pickRows(p)}</div>`;
}
// One cover per title, shared by every language: covers/<book name as a slug>.webp.
// A title without one gets the grey slot, and is remembered (self.noCover) so it isn't fetched again on every render.
const coverOf = b => `covers/${b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.webp`;
const GREY = `<span class="cover" style="background:var(--fill)"></span>`;
const coverImg = b => { const src = coverOf(b); return /** @type {any} */ (self).noCover?.has(src) ? GREY : `<img class="cover" src="${src}" alt="" loading="lazy"
        onerror="(self.noCover ||= new Set).add(this.getAttribute('src')); this.outerHTML = this.dataset.g" data-g="${esc(GREY)}">`; };
function bookRow(p, b) {
  const n = p.qty[b.id] || 0;
  return `<li class="row${n ? " on" : ""}">
      ${coverImg(b)}
      <div class="info"><div class="name">${SHORT(b)} <span class="lang">${b.language}</span></div><div class="sub num">${rupees(b.price)}</div></div>
      <div class="step">
        <button type="button" data-id="${b.id}" data-d="-1" aria-label="One less ${esc(b.name)}"${n ? "" : " disabled"}>−</button><output>${n}</output>
        <button class="plus" type="button" data-id="${b.id}" data-d="1" aria-label="One more ${esc(b.name)}">+</button>
      </div></li>`;
}
// The order of the common books in every language (which books are common is the kind column).
const MAIN = ["BG", "Krsna", "SSR", "JOSD", "SB 1", "RV", "IQ EQ SQ", "BBD", "PQPA", "SC"];
// A language shows its common books, then rare ones folded under "More books" (search shows them too). KIDS shows kids books A to Z.
const moreIn = p => {
  const n = Object.entries(p.qty).reduce((s, [id, k]) => s + (BOOK(+id).kind === "rare" && inTag(BOOK(+id), p.lang) ? k : 0), 0);
  return (p.more ? "Fewer books" : "More books") + (n ? ` · ${n}` : "");
};
function pickRows(p) {
  const q = p.q || "", hit = b => matches(b.name, q) || matches(b.short_name || "", q);
  const here = D.books.filter(b => inTag(b, p.lang) && hit(b));
  const label = b => b.short_name || b.name; // common follows MAIN; kids and rare are alphabetical
  const at = b => MAIN.indexOf(b.short_name);
  const main = here.filter(b => b.kind !== "rare").sort((a, b) => p.lang === "KIDS" ? label(a).localeCompare(label(b)) : at(a) - at(b)), rare = here.filter(b => b.kind === "rare").sort((a, b) => label(a).localeCompare(label(b)));
  if (!here.length) return `<ul class="list pick"><li class="empty">No book found</li></ul>`;
  const ul = bs => bs.length ? `<ul class="list pick">${bs.map(b => bookRow(p, b)).join("")}</ul>` : "";
  return ul(q ? [...main, ...rare] : main) + (!rare.length || q ? "" :
    `<button class="link" type="button" data-act="more" aria-expanded="${!!p.more}" style="width:100%">${moreIn(p)}</button>`
    + ul(p.more ? rare : keepRare(p, rare)));
}
// Folded, the rare books already entered stay listed under "More books", and stay until the fold or tag changes (no row vanishes at 0).
function keepRare(p, rare) {
  const kept = rare.filter(b => p.qty[b.id] || p.seen?.[b.id]);
  p.seen = Object.fromEntries(kept.map(b => [b.id, 1]));
  return kept;
}

// + or − changes only its own row and the counts and total that include it: no redraw, so covers don't blink and a quick second tap isn't lost.
function setCount(row, id) {
  const n = pick.qty[id] || 0, out = row.querySelector("output"), chip = $("view").querySelector('.chip[aria-pressed="true"]');
  row.classList.toggle("on", !!n);
  row.querySelector('[data-d="-1"]').disabled = !n;
  out.textContent = n;
  out.classList.remove("bump"); void out.offsetWidth; out.classList.add("bump"); // restart it on every tap
  if (chip) { // its badge can change its width: the pill behind it follows
    chip.innerHTML = chipIn(pick, pick.lang);
    chip.parentElement.querySelector(".cind").style.cssText = `left:${chip.offsetLeft}px;width:${chip.offsetWidth}px`;
  }
  const more = $("view").querySelector('[data-act="more"]'); if (more) more.textContent = moreIn(pick);
  $("bottom").querySelector(".total").innerHTML = totalIn(tot(pickLines(pick.qty)));
  keepAdd();
}

// ---------- shared pieces ----------
const totalIn = t => `<strong>${booksN(t.n)}</strong><span class="muted">${rupees(t.amt)}</span>`;
const totalBar = (t, label = "Save", act = "save", pre = "") =>
  `<div class="bar"><div class="total num">${totalIn(t)}</div>
    ${pre}${label ? `<button class="btn" type="button" data-act="${act}">${label}</button>` : ""}</div>`;
const saveBar = (label = "Save", pre = "") => `<div class="bar">${pre}<button class="btn wide" type="button" data-act="save">${label}</button></div>`;
// Pilot: Save saves the sale, then a UPI event shows its QR with the amount filled in, full screen, for the buyer to scan; Close returns.
const qrLib = () => /** @type {any} */ (self).qrcode ? Promise.resolve() : new Promise((ok, no) => document.head.append(Object.assign(document.createElement("script"),
  { src: "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js", integrity: "sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k", crossOrigin: "", onload: ok, onerror: () => no(new Error("QR needs the internet once")) })));
function qrPage() {
  const { amt, upi } = S.qr;
  const url = `upi://pay?pa=${upi}&pn=${encodeURIComponent(D.me.name)}${amt ? `&am=${amt}.00` : ""}&cu=INR&tn=Books`;
  const q = /** @type {any} */ (self).qrcode(0, "M"); q.addData(url); q.make();
  return `<div class="qrpage"><div class="qrcard"><div class="num qramt">${rupees(amt)}</div>${q.createSvgTag({ scalable: true, margin: 0 })}
    <div class="qrwho"><div class="avatar">${face(D.me.name, D.me.photo)}</div>${esc(D.me.name)}</div><div class="muted" style="margin-top:-12px">${esc(upi)}</div></div>
    <button class="btn soft" type="button" data-act="qrno">Close</button></div>`;
}
const delBtn = k => `<button class="btn del" type="button" data-act="del" data-arg="${k}">Delete ${k}</button>`;
const modal = (q, no, yes, yesLabel, cls = "btn danger", sub = "") => `<div class="modal"><div class="card" role="alertdialog" aria-label="${q}"><h3>${q}</h3>${sub ? `<p class="muted" style="margin:-4px 0 0;text-align:center">${sub}</p>` : ""}
  <div class="two"><button class="btn soft" type="button" data-act="${no}">Cancel</button><button class="${cls}" type="button" data-act="${yes}">${yesLabel}</button></div></div></div>`;
const delModal = (q, sub = "") => S.del ? modal(q, "delno", "delyes", "Delete", undefined, sub) : "";
const sec = (title, act = "", icon = "", aria = "") => `<div class="sec"><h2>${title}</h2>${act ? `<button class="round${icon === ICON.plus ? " add" : ""}" type="button" data-act="${act}" aria-label="${aria}">${icon}</button>` : ""}</div>`;
const editBtn = (act, arg, label) => `<button class="round" type="button" data-act="${act}" data-arg="${arg}" aria-label="${label}">${ICON.edit}</button>`;
function itemList(ls) {
  const m = new Map();
  ls.forEach(l => m.set(l.book_id, (m.get(l.book_id) || 0) + l.qty));
  return `<ul class="items num">${[...m].map(([id, n]) => { const b = BOOK(id);
    return `<li>${n} × <b>${SHORT(b)}</b> <span class="lang">${b.language}</span></li>`; }).join("")}</ul>`;
}
const totalEnd = ls => { const t = tot(ls); return `<div class="end num"><strong>${t.n}</strong><span class="muted">${rupees(t.amt)}</span></div>`; };
const evRow = e => `<li><button class="row" type="button" data-act="pv" data-arg="${e.id}">
  <div class="info"><div class="name">${day(e.date)} · ${PLACE(e.place_id)}</div><div class="sub">${names(e)}</div></div>${totalEnd(evLines(e))}</button></li>`;
// Events (newest first) as one list per month, under a "December 2026" heading.
function evList(evs) {
  const by = new Map();
  evs.forEach(e => { const m = e.date.slice(0, 7); by.set(m, [...(by.get(m) || []), e]); });
  return [...by].map(([m, es]) => sec(new Date(m + "-01T00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" }))
    + `<ul class="list">${es.map(evRow).join("")}</ul>`).join("");
}
const names = ev => ev.team.map(u => NAME(u) + (u === ev.host_id ? " (Host)" : "")).join(", ");
const GUEST = u => D.guests.has(u) ? ` <span class="tag muted">Guest</span>` : "";
const person = (u, end, host) => `<li class="row"><div class="avatar">${FACE(u)}</div><div class="info"><div class="name">${NAME(u)}${GUEST(u)}</div>${u === host ? `<div class="sub">Host</div>` : ""}</div>${end}</li>`;
const teamList = o => `<ul class="list">${o.team.map(u => person(u, u === ME ? "" :
  `<button class="round" type="button" data-act="team" data-arg="${u}" aria-label="Remove ${NAME(u)}">${ICON.x}</button>`, ME)).join("")}</ul>`;
function evForm(o) {
  pick = o; // the place and volunteer pickers write here
  return `<ul class="list evf">
      <li><label class="row">${ICON.cal}<span class="name">Date</span><input type="date" value="${o.date}" max="${TODAY}" data-bind="date" aria-label="Date"></label></li>
      <li><button class="row" type="button" data-act="places">${ICON.pin}<span class="name">Place</span><span class="val">${o.place_id ? PLACE(o.place_id) : "Choose"}</span>${ICON.next}</button></li></ul>
    ${sec("Volunteers", "people", ICON.plus, "Add volunteers")}
    ${teamList(o)}${payForm(o)}`;
}
// Cash or UPI for the event. UPI shows the host's UPI ID (the last one used), which the payment QR pays.
const UPI_RE = /^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$/; // as the events.upi check
const lastUpi = () => D.events.find(e => e.host_id === ME && e.upi)?.upi || "";
const upiOf = f => f.pay === "upi" ? (f.upi || "").trim() : null; // null = cash
const payForm = o => `${sec("Payment")}<div class="seg" role="group" aria-label="Payment"><i class="cind" aria-hidden="true"></i>${
  [["cash", "Cash"], ["upi", "UPI"]].map(([k, l]) => `<button type="button" data-act="pay" data-arg="${k}" aria-pressed="${o.pay === k}">${l}</button>`).join("")}</div>
  ${o.pay === "upi" ? `<label class="field"><input type="text" inputmode="email" autocapitalize="off" autocomplete="off" spellcheck="false"
    placeholder="UPI ID, eg name@okhdfcbank" data-bind="upi" value="${esc(o.upi)}" aria-label="UPI ID"></label>` : ""}`;
// One event: details, hours once closed, and its entries newest first. Only the host can edit.
function evBody(ev) {
  const mine = ev.host_id === ME;
  const hours = !ev.closed_at ? "" : `${sec("Hours", mine ? "hours" : "", ICON.edit, "Edit hours")}
    <ul class="list">${ev.team.map(u => person(u, `<div class="end num"><strong>${hr(ev.hours[u] || 0)} h</strong></div>`, ev.host_id)).join("")}</ul>
    ${ev.gist ? sec("Gist", mine ? "hours" : "", ICON.edit, "Edit gist") + `<p class="gist">${esc(ev.gist)}</p>` : mine ? sec("Gist", "hours", ICON.plus, "Add gist") : ""}`;
  return `<div class="row"><div class="info"><div class="name">${day(ev.date)} · ${PLACE(ev.place_id)}</div><div class="sub">${names(ev)}</div></div>
      ${mine ? editBtn("evedit", "", "Edit event") : ""}</div>
    ${hours}${sec("Entries", mine ? "addentry" : "", ICON.plus, "Add entry")}${ev.entries.length ? `<ul class="list">${ev.entries.map(x => `<li class="row top-align${x.id === S.flash ? " flash" : ""}">
      <div class="info"><div class="name num">${atDay(x.at) === ev.date ? "" : day(atDay(x.at)) + " · "}${time(x.at)}</div>${itemList(x.entry_lines)}</div>${totalEnd(x.entry_lines)}
      ${mine ? editBtn("edit", x.id, "Edit entry") : ""}</li>`).join("")}</ul>` : EMPTY("No entries yet")}`;
}
function placeRows() {
  const q = S.pq || "", withDist = S.here && pick.date === TODAY;
  const rows = sortedPlaces(pick.date).filter(p => matches(p.name, q)).map(p =>
    `<li><button class="row${p.id === pick.place_id ? " on" : ""}" type="button" data-act="place" data-arg="${p.id}">
      <div class="info"><div class="name">${esc(p.name)}</div></div><div class="end muted num">${withDist ? far(metres(S.here, p)) : ""}</div></button></li>`);
  return rows.join("") || `<li class="empty">No place found</li>`;
}
function placeStats() {
  const st = new Map(D.places.map(p => [p.id, { ev: 0, n: 0 }]));
  D.events.forEach(e => { const s = st.get(e.place_id); if (s) { s.ev++; s.n += tot(evLines(e)).n; } });
  return st;
}
function adminPlaceRows() {
  const st = placeStats();
  const rows = [...D.places].sort((a, b) => a.name.localeCompare(b.name)).filter(p => matches(p.name, S.aq || "")).map(p =>
    `<li class="row"><div class="info"><div class="name">${esc(p.name)}</div><div class="sub">${st.get(p.id).ev} event${st.get(p.id).ev === 1 ? "" : "s"} · ${booksN(st.get(p.id).n)}</div></div>${editBtn("rename", p.id, `Rename ${esc(p.name)}`)}</li>`);
  return rows.join("") || `<li class="empty">No place found</li>`;
}
function peopleRows() {
  const q = S.uq || "", name = q.trim();
  const rows = [...D.active].filter(u => !pick.team.includes(u) && matches(D.people.get(u) || "", q)).map(u =>
    `<li><button class="row" type="button" data-act="team" data-arg="${u}" aria-label="Add ${NAME(u)}">
      <div class="avatar">${FACE(u)}</div><div class="info"><div class="name">${NAME(u)}${GUEST(u)}</div></div><span class="round" aria-hidden="true">${ICON.plus}</span></button></li>`).join("");
  // Someone without the app: add them by name as a guest (offered until the name matches a volunteer exactly).
  const exact = [...D.active].some(u => (D.people.get(u) || "").toLowerCase() === name.toLowerCase());
  const guest = name && !exact ? `<li><button class="row" type="button" data-act="guest" aria-label="Add ${esc(name)} as guest">
      <div class="avatar">${esc(initials(name))}</div><div class="info"><div class="name">${esc(name)}</div><div class="sub">Add as guest</div></div><span class="round" aria-hidden="true">${ICON.plus}</span></button></li>` : "";
  return rows + guest || `<li class="empty">No volunteer found</li>`;
}
const PERIODS = { today: ["Today", 0], week: ["This week", 6], all: ["All", 99999] }; // label, days back
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = matchMedia("(display-mode: standalone)").matches || /** @type {any} */ (navigator).standalone;
let installEvt = null; // Android: Chrome's install prompt
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; if (S.screen === "signin") render(); });
function installHint() { // in a browser tab only
  if (standalone || S.noInstall) return "";
  const msg = isIos ? "Install: tap Share, then Add to Home Screen. Install before signing in." : installEvt ? "Install the app on this phone." : "";
  if (!msg) return "";
  return `<div class="install"><p>${msg}</p>${installEvt ? `<button class="hlink" type="button" data-act="install" style="color:var(--accent)">Install</button>` : ""}<button type="button" data-act="noinstall" aria-label="Hide">×</button></div>`;
}

// ---------- analytics ----------
// Totals of all events, added up by the database (public.analytics): the row rules hide other people's events from the app.
const TRIAL = [8, 38, 75, 76]; // people ids who see the tab while it is tried out; only hidden in the app, the database answers everyone approved
const AN = {}; let DAYS = []; // answers by week (its Monday, "today" or "all"), and books per day over all dates
async function loadAn(wk = S.an.wk) {
  const k = wk || "all";
  const r = await q(sb.rpc("analytics", wk === "today" ? { p_from: TODAY, p_to: TODAY } : wk ? { p_from: wk, p_to: plus(wk, 6) } : {}));
  AN[k] = r; DAYS = r.days;
}
// Per hour uses rn, rh, rph: public.analytics leaves the events at 20 or more books per volunteer hour out of them.
const BOOKMAP = `<div class="map fill"><div class="lmap" id="map" role="img" aria-label="Books distributed by place"></div></div>`;
const MIN_ALL = 30, MIN_WK = 10, PMIN_ALL = 10, PMIN_WK = 5; // hours needed before a per-hour number is shown, over all dates and in a week: a person; a place
const sum = (xs, f) => xs.reduce((t, x) => t + f(x), 0);
const n0 = n => Math.round(n).toLocaleString("en-IN");
const n1 = n => n.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const rate = (n, h, enough, min) => !h || enough < min ? -1 : n / h; // -1: too few hours, shown as –
// Weeks run Monday to Sunday, numbered as in the calendar (ISO: the week belongs to its Thursday's year).
const plus = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const monday = d => plus(d, -((new Date(d).getUTCDay() + 6) % 7));
const weekNo = mon => { const thu = plus(mon, 3); return Math.floor((Date.parse(thu) - Date.parse(thu.slice(0, 4) + "-01-01")) / 6048e5) + 1; };
const dayMon = d => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
function weekDates(mon, year = true) { // 7 – 13 Dec, 28 Dec – 3 Jan; with the year when it isn't this one
  const end = plus(mon, 6), y = end.slice(0, 4);
  return `${mon.slice(0, 7) === end.slice(0, 7) ? +mon.slice(8) : dayMon(mon)} – ${dayMon(end)}${year && y !== TODAY.slice(0, 4) ? " " + y : ""}`;
}
const isToday = () => S.an.wk === "today"; // mostly open events, so Summary and Places show no hours: they are entered when an event closes
const when = () => isToday() ? "Today" : S.an.wk ? `Week ${weekNo(S.an.wk)} (${weekDates(S.an.wk)})` : "All dates";
const inDays = (from, to) => sum(DAYS.filter(x => x.d >= from && x.d <= to), x => x.n);

const head = (title, right = "") => `<div class="sec tight"><h2>${title}</h2>${right}</div>`;
const bar = (v, max) => `<span class="bar1"><i style="width:${v / max * 100}%"></i></span>`;
const TOP = 10; // longer lists open with "Show all"
const cut = (rows, k = "more") => S.an[k] ? rows : rows.slice(0, TOP);
const more = (total, k = "more") => total > TOP ? `<button class="link" type="button" data-act="anall" data-arg="${k}" aria-expanded="${S.an[k]}">Show ${S.an[k] ? "less" : "all"}</button>` : "";
/** People and Places: the name, under it a bar and three columns that never move; their headings sort.
 * @param {any[]} all @param {string} act the sort's action, also its key in S.an
 * @param {[string, string, (x: any) => number, (n: number) => string][]} cols key, heading, value (-1 = none), format
 * @param {any} [me] your own row, repeated on top */
function ranking(all, act, [one, many], cols, me) {
  const on = cols.find(c => c[0] === S.an[act]) || cols[0], val = on[2];
  const rows = [...all].sort((a, b) => val(b) - val(a) || b.n - a.n || a.name.localeCompare(b.name)), max = Math.max(.1, ...rows.map(val));
  const li = (x, pin) => `<li class="row${x === me && !pin ? " mine" : ""}" data-k="${pin ? "me" : x.id}"><span class="rank">${val(x) < 0 ? "–" : rows.indexOf(x) + 1}</span><div class="info"><div class="name">${esc(x.name)}${pin ? ' <span class="tag">You</span>' : ""}</div>
    <div class="nums num">${val(x) < 0 ? '<span class="bar1"></span>' : bar(val(x), max)}${cols.map(c => `<span${c === on ? ' class="on"' : ""}>${c[2](x) < 0 ? "–" : c[3](c[2](x))}</span>`).join("")}</div></div></li>`;
  const ul = (xs, pin) => `<ul class="list an">${xs.map(x => li(x, pin)).join("")}</ul>`;
  return head(`${n0(all.length)} ${all.length === 1 ? one : many}`, cols.length === 1 ? `<span class="muted">${cols[0][1]}</span>` : `<div class="seg mini" role="group" aria-label="Sort by">${cols.map(c =>
      `<button type="button" data-act="${act}" data-arg="${c[0]}" aria-pressed="${c === on}">${c[1]}${c === on ? " ↓" : ""}</button>`).join("")}</div>`)
    + (me ? ul([me], true) : "") + ul(cut(rows)) + more(all.length);
}
/** @param {{ k: string, n: number, c: string }[]} xs name, books, colour */
function pie(xs, all) {
  let t = 0;
  const at = v => { const a = v / all * 2 * Math.PI; return `${(50 + 50 * Math.sin(a)).toFixed(2)} ${(50 - 50 * Math.cos(a)).toFixed(2)}`; };
  const slice = x => { const from = t; t += x.n; return x.n === all ? `<circle cx="50" cy="50" r="50" fill="${x.c}"/>`
    : `<path d="M50 50L${at(from)}A50 50 0 ${x.n > all / 2 ? 1 : 0} 1 ${at(t)}Z" fill="${x.c}"/>`; };
  return `<div class="panel pie num"><svg viewBox="0 0 100 100" aria-hidden="true">${xs.map(slice).join("")}</svg>
    <dl>${xs.map(x => `<dt><i style="background:${x.c}"></i>${x.k}</dt><dd>${n0(x.n)}</dd><dd class="muted">${Math.round(x.n / all * 100)}%</dd>`).join("")}</dl></div>`;
}
const ANVIEWS = { // each draws one answer of public.analytics
  summary: a => {
    const all = !isToday(), wk = S.an.wk, cols = []; // Today: no hours yet, no chart
    const top = [[n0(sum(a.books, b => b.n)), "Books"], [rupees(sum(a.books, b => b.amt)), "Value of books"], all && [n1(sum(a.places, p => p.vh)), "Volunteer hours"]];
    const facts = [["Distinct volunteers", n0(a.people.length)], ["Distinct places", n0(a.places.length)], all && ["Event hours", n1(sum(a.places, p => p.ph))]];
    const boxes = `<div class="panel hero">${top.filter(Boolean).map(([v, t]) => `<div><strong>${v}</strong><span>${t}</span></div>`).join("")}</div>
      <dl class="panel facts num">${facts.filter(Boolean).map(([t, v]) => `<dt>${t}</dt><dd>${v}</dd>`).join("")}</dl>`;
    if (!all) return boxes;
    if (wk) for (let i = 0; i < 7; i++) { const d = plus(wk, i); cols.push({ n: inDays(d, d), a: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i], b: +d.slice(8) }); }
    else for (let w = monday(DAYS[0].d); w <= DAYS[DAYS.length - 1].d; w = plus(w, 7)) cols.push({ n: inDays(w, plus(w, 6)), a: `Week ${weekNo(w)}`, b: weekDates(w, false).replace(" – ", "–"), w });
    const max = Math.max(1, ...cols.map(c => c.n));
    return `${boxes}
      ${head(wk ? "Books by day" : "Books by week")}
      <div class="panel cols${wk ? "" : " wks"}">${cols.map(c => { const t = c.w && c.n ? "button" : "div"; // tap a week to choose it
        return `<${t}${t === "button" ? ` type="button" data-act="anweek" data-arg="${c.w}" aria-label="${c.a}, ${booksN(c.n)}. Show this week"` : ""}><span class="plot">${c.n ? n0(c.n) : ""}<i style="height:${c.n / max * 120}px"></i></span><small>${c.a}<br>${c.b}</small></${t}>`; }).join("")}</div>`;
  },
  people: a => {
    const got = (p, v) => p.h || p.n ? v : -1; // only on open events so far: – until one closes
    return `<button class="note" type="button" data-act="anpop" data-arg="books"><span>${ICON.info}Important: Book counts are estimates</span>Click to read more</button>`
    + ranking(a.people, "psort", ["person", "people"], [["h", "Hours", p => got(p, p.h), n1], ["n", "Books", p => got(p, p.n), n => "~" + n0(n)], ["r", "Per hour", p => rate(p.rn, p.rh, p.h, S.an.wk ? MIN_WK : MIN_ALL), r => "~" + n1(r)]],
      a.people.find(p => p.id === ME));
  },
  places: a => `<div class="seg" role="group" aria-label="View"><i class="cind" aria-hidden="true"></i>${[["", "List"], ["1", "Map"]].map(([k, l]) =>
      `<button type="button" data-act="anmap" data-arg="${k}" aria-pressed="${!!k === S.an.map}">${l}</button>`).join("")}</div>` + (S.an.map ? BOOKMAP : ranking(a.places, "plsort", ["place", "places"], [["h", "Hours", p => p.ph, n1], ["n", "Books", p => p.n, n0], ["r", "Per hour", p => rate(p.rn, p.rph, p.ph, S.an.wk ? PMIN_WK : PMIN_ALL), n1]].filter(c => c[0] === "n" || !isToday()))),
  books: a => {
    const rows = a.books.map(x => ({ n: x.n, b: BOOK(x.id) })).filter(x => x.b).sort((x, y) => y.n - x.n), all = sum(rows, x => x.n);
    if (!all) return EMPTY("No books");
    const by = (xs, f) => { const m = new Map(); xs.forEach(x => m.set(f(x.b), (m.get(f(x.b)) || 0) + x.n)); return m; };
    const lang = by(rows, b => b.language), OWN = ["KIDS", "KAN", "ENG", "TEL"]; // these keep their colour whatever the week; the rest are one slice
    const slices = [...OWN.map(k => [k, lang.get(k) || 0]), ["Other", sum(rows, x => OWN.includes(x.b.language) ? 0 : x.n)]]
      .map(([k, n], i) => ({ k, n, c: `var(--pie${i + 1})` })).filter(x => x.n);
    const titles = [...by(rows.filter(x => x.b.kind !== "kids"), b => b.name)].sort((x, y) => y[1] - x[1]); // one bar per title, all its languages together
    const label = name => SHORT(D.books.find(b => b.name === name && b.kind !== "kids"));
    const langs = tags().filter(l => lang.get(l)), on = langs.includes(S.an.lang) ? S.an.lang : langs[0], mine = rows.filter(x => x.b.language === on);
    return head("Books by language", `<span class="muted num">${n0(all)} books</span>`) + pie(slices, all)
      + (titles.length ? head("Books by title", `<span class="muted num">${n0(sum(titles, x => x[1]))} without KIDS</span>`)
        + `<dl class="panel lbars num">${cut(titles, "moreT").map(([t, n]) => `<dt>${label(t)}</dt><dd><i style="width:${n / titles[0][1] * 78}%"></i>${n0(n)}</dd>`).join("")}</dl>` + more(titles.length, "moreT") : "")
      + head("Top books") + `<div class="chips" role="group" aria-label="Language"><i class="cind" aria-hidden="true"></i>${langs.map(l =>
        `<button class="chip" type="button" data-act="anlang" data-arg="${l}" aria-pressed="${l === on}">${l} <span class="cnt num">${n0(lang.get(l))}</span></button>`).join("")}</div>
      <ul class="list an">${cut(mine).map((x, i) => `<li class="row"><span class="rank">${i + 1}</span>${coverImg(x.b)}
        <div class="info"><div class="name">${SHORT(x.b)}</div>${bar(x.n, mine[0].n)}</div><div class="end num"><strong>${n0(x.n)}</strong></div></li>`).join("")}</ul>` + more(mine.length);
  },
};
const MOVE = { duration: 400, easing: "cubic-bezier(.2, .8, .2, 1)" };
let grown = ""; // the list whose bars have slid out; a redraw of the same list keeps still
function growBars() {
  const bars = still.matches ? [] : [...$("view").querySelectorAll(".bar1 i, .lbars i")], key = bars.length ? S.an.tab + S.an.wk : "";
  if (key !== grown) bars.forEach(b => b.animate([{ width: 0 }, { width: b.style.width }], MOVE));
  grown = key;
}
function sortBy(act, k) { // rows glide from their old places to the new ones, bars from the old length to the new
  const rows = () => [...$("view").querySelectorAll(".an li")].map(li => { const i = li.querySelector(".bar1 i"); return { li, i, k: li.dataset.k, y: li.offsetTop, w: i?.offsetWidth || 0 }; });
  const was = new Map(rows().map(r => [r.k, r]));
  S.an[act] = k; S.an.more = false; render();
  if (!still.matches) rows().forEach(r => {
    const o = was.get(r.k);
    r.li.animate(o ? [{ transform: `translateY(${o.y - r.y}px)` }, { transform: "none" }] : [{ opacity: 0 }, { opacity: 1 }], MOVE);
    r.i?.animate([{ width: `${o ? o.w : 0}px` }, { width: `${r.w}px` }], MOVE);
  });
}
const OKBTN = `<button class="btn" type="button" data-act="anclose">OK</button>`;
const ANPOPS = {
  when: () => {
    const wks = [...new Set(DAYS.map(x => monday(x.d)))].reverse(), row = (wk, title, sub = "", n = null) =>
      `<li><button class="row${S.an.wk === wk ? " on" : ""}" type="button" data-act="anweek" data-arg="${wk || ""}"${S.an.wk === wk ? ' aria-current="true"' : ""}><div class="info"><div class="name">${title}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div>
        ${n == null ? "" : `<div class="end muted num">${n0(n)} book${n === 1 ? "" : "s"}</div>`}</button></li>`;
    return `<h3>Dates</h3><ul class="list weeks">${row(null, "All dates", "", sum(DAYS, x => x.n))}${row("today", 'Today<i class="dot"></i>')}${wks.map(w =>
      row(w, `Week ${weekNo(w)}${w === monday(TODAY) ? ' <span class="tag">This week</span>' : ""}`, weekDates(w), inDays(w, plus(w, 6)))).join("")}</ul>`;
  },
  books: () => `<h3>Book counts are estimates</h3><p>We know how many books an event sold, but not who sold them. So we divide the books by hours.</p>
    <p class="eg"><b>Example: 100 books in an event</b><br>Volunteer 1: 6 hours → 60 books<br>Volunteer 2: 4 hours → 40 books</p>
    <div class="eg"><b>Not counted in per hour calculation</b><ul><li>Bulk orders: 20 or more books per person in an hour</li><li>All dates: people with less than ${MIN_ALL} hours</li><li>Today or one week: people with less than ${MIN_WK} hours</li></ul></div>${OKBTN}`,
};
function anBody() {
  const a = AN[S.an.wk || "all"], tabs = [["summary", "Summary"], ["people", "People"], ["places", "Places"], ["books", "Books"]];
  return `<div class="seg" role="group" aria-label="Analytics"><i class="cind" aria-hidden="true"></i>${tabs.map(([k, l]) =>
      `<button type="button" data-act="antab" data-arg="${k}" aria-pressed="${k === S.an.tab}">${l}</button>`).join("")}</div>
    <button class="field when" type="button" data-act="anpop" data-arg="when" aria-haspopup="dialog">${ICON.cal}<span>${when()}</span>${ICON.down}</button>
    ${a ? a.events ? ANVIEWS[S.an.tab](a) : EMPTY("No events") : EMPTY(esc(S.an.err || "Loading…"))}`
    + (S.an.pop ? `<div class="modal"><button class="scrim" type="button" data-act="anclose" aria-label="Close"></button><div class="card" role="dialog" aria-modal="true">${ANPOPS[S.an.pop]()}</div></div>` : "");
}

// ---------- screens: each returns { title, back, body, bar } ----------
const VIEWS = {
  signin: () => ({ bare: true, body: `<div class="center">
      <h1>Book Distribution</h1>
      <div class="form">
        <button class="btn line" type="button" data-act="google">${GOOGLE}Sign in with Google</button>
        ${installHint()}
      </div></div>` }),
  pending: () => ({ bare: true, body: `<div class="center">
      <h1>Hare Krishna!!</h1>
      <p class="muted" style="text-align:center;margin:0">Please contact Satya Sankalpa Das Prabhu or Shrikant Prabhu on WhatsApp for approval.</p>
      <div class="form">
        <button class="btn" type="button" data-act="refresh">Refresh</button>
        <button class="link" type="button" data-act="signout">Sign out</button>
      </div></div>` }),
  signup: () => ({ bare: true, body: `<div class="center">
      <h1>Sign up</h1>
      <div class="form">
        <label class="field" aria-label="Name">${ICON.user}<input id="pf-name" placeholder="Name" autocomplete="name"></label>
        <label class="field" aria-label="Phone"><span class="muted">+91</span><input id="pf-phone" type="tel" inputmode="numeric" placeholder="Phone number" autocomplete="tel-national" maxlength="10" oninput="this.value = this.value.replace(/\\D/g, '')"></label>
        <button class="btn" type="button" data-act="signup">Sign up</button>
        <button class="link" type="button" data-act="signout">Sign out</button>
      </div></div>` }),

  // No open event: start one here. Then this tab records books into it.
  add: () => {
    const ev = cur();
    if (!ev) return { title: "Start event", me: true, body: evForm(startForm()), bar: saveBar("Start event") };
    return { title: "Book distribution", me: true, lock: true, body: pilotBody(),
      bar: totalBar(tot(pickLines(S.add.qty)), "Save", "next", `<button class="btn line man" type="button" data-act="manual">+ Manual</button>`) };
  },
  manual: () => ({ title: "Add books", back: "add", body: picker(S.add), bar: totalBar(tot(pickLines(S.add.qty)), "Done", "back") }),
  event: () => {
    const ev = cur();
    if (!ev) return { title: "Current event", me: true, body: EMPTY("No event running"),
      bar: `<div class="bar"><button class="btn wide" type="button" data-act="tab" data-arg="add">Start event</button></div>` };
    return { title: "Current event", me: true, body: evBody(ev), bar: totalBar(tot(evLines(ev)), "Close event", "close") };
  },
  past: () => {
    const rows = D.events.filter(e => e.closed_at && e.team.includes(ME));
    return { title: "History", me: true, body: rows.length ? evList(rows) : EMPTY("No past events") };
  },
  stats: () => ({ title: "Analytics", me: true, fill: circlesOn() === "stats", body: anBody() }),
  pastev: () => { const ev = evOf(S.pv); return { title: "Event", back: S.pvBack, body: evBody(ev), bar: totalBar(tot(evLines(ev)), "") }; },
  edit: () => ({ title: S.ed.entry ? "Edit entry" : "Add entry", back: S.ed.back, bar: totalBar(tot(pickLines(S.ed.qty)), "Save", "save", S.ed.entry ? delBtn("entry") : ""),
    body: picker(S.ed) + (S.ed.entry ? delModal("Delete entry?") : "") }),
  evedit: () => {
    const ev = evOf(S.ef.ev), n = ev.entries.length;
    return { title: "Edit event", back: S.ef.back, bar: saveBar("Save", delBtn("event")), body: evForm(S.ef) +
      delModal("Delete this event?", !n ? "" : n === 1 ? "Its entry will be deleted too." : `Its ${n} entries will be deleted too.`) };
  },
  hours: () => {
    const ev = evOf(S.hrs.ev), open = !ev.closed_at;
    return { title: open ? "Close event" : "Hours", back: S.hrs.back,
      body: `<h2>Hours of service</h2><ul class="list">${ev.team.map(u => person(u, `<div class="step">
        <button type="button" data-act="hr" data-arg="${u},-1" aria-label="Half an hour less for ${NAME(u)}">−</button>
        <input class="hrs num" type="text" inputmode="decimal" data-bind="h" data-u="${u}" value="${hr(S.hrs.h[u])}" aria-label="Hours for ${NAME(u)}">
        <button class="plus" type="button" data-act="hr" data-arg="${u},1" aria-label="Half an hour more for ${NAME(u)}">+</button></div>`, ev.host_id)).join("")}</ul>
        <div class="sec"><h2><label for="gist">Gist</label></h2></div>
        <label class="field area"><textarea id="gist" rows="2" maxlength="500" placeholder="Good crowd and good response" data-bind="gist">${esc(S.hrs.gist)}</textarea></label>
        ${S.hrs.sure ? modal("Close event?", "unsure", "save", "Close", "btn") : ""}`,
      bar: saveBar(open ? "Close event" : "Save") };
  },
  people: () => ({ title: "Volunteers", back: S.pplBack, body: `${teamList(pick)}<div class="pickhead"><label class="field" aria-label="Search volunteers">${ICON.search}<input type="search" placeholder="Search volunteers" data-bind="uq" value="${esc(S.uq)}"></label></div>
      <ul class="list" id="ppl-list">${peopleRows()}</ul>`,
    bar: `<div class="bar"><button class="btn wide" type="button" data-act="go" data-arg="${S.pplBack}">Done</button></div>` }),
  places: () => ({ title: "Place", back: S.plBack, body: `<div class="pickhead"><label class="field" aria-label="Search places">${ICON.search}<input id="pl-q" type="search" placeholder="Search places" data-bind="pq" value="${esc(S.pq)}"></label></div>
      <ul class="list" id="pl-list">${placeRows()}</ul>`,
    add: ["newplace", "New location"] }),
  // Pin stays in the centre; the map moves under it. Starts at the current location. Saved places show so a duplicate is noticed.
  newplace: () => ({ title: "New location", back: "places", fill: true, body: `<div class="map fill"><div class="lmap" id="map" role="application" aria-label="Map. Move it to put the pin on the place"></div>
        ${MAPPIN("cpin")}
        <button class="round here" type="button" data-act="here" aria-label="Go to my location">${ICON.here}</button></div>
      <div class="sec"><h2><label for="np-name">Name this place</label></h2></div>
      <label class="field">${ICON.pin}<input id="np-name" placeholder="eg: Venkateswara Temple, Bellandur" data-bind="name" value="${esc(S.np.name)}"></label>`,
    bar: saveBar() }),

  admin: () => {
    const tabs = `<div class="seg"><i class="cind" aria-hidden="true"></i>${[["map", "Map"], ["people", "People"], ["places", "Places"], ["events", "Events"]].map(([v, l]) =>
      `<button type="button" data-act="atab" data-arg="${v}" aria-pressed="${v === S.adminTab}">${l}${v === "events" && D.events.some(e => !e.closed_at) ? '<i class="dot" aria-label="live"></i>' : ""}${v === "people" && D.reqs.length ? `<b class="badge" aria-label="${D.reqs.length} waiting">${D.reqs.length}</b>` : ""}</button>`).join("")}</div>`;
    if (S.adminTab === "places") return { title: "Admin", me: true, body: tabs + `<div class="pickhead"><div class="srow"><label class="field" aria-label="Search places">${ICON.search}<input type="search" placeholder="Search" data-bind="aq" value="${esc(S.aq)}"></label>
      <button class="btn soft csv" type="button" data-act="csv" >${ICON.download}Download all</button></div></div>
      <ul class="list" id="ap-list">${adminPlaceRows()}</ul>` + (S.rn ? `<div class="modal"><div class="card" role="dialog" aria-label="Rename place"><h3>Rename place</h3>
        <div class="map"><div class="lmap" id="map" style="height:min(55vh,440px)" role="img" aria-label="Where the place is"></div></div>
        <label class="field">${ICON.pin}<input id="rn-name" data-bind="rn" value="${esc(S.rn.name)}" aria-label="Place name"></label>
        <div class="two"><button class="btn soft" type="button" data-act="rnno">Cancel</button><button class="btn" type="button" data-act="rnyes">Save</button></div></div></div>` : "") };
    if (S.adminTab === "events") { const live = D.events.filter(e => !e.closed_at), done = D.events.filter(e => e.closed_at);
      return { title: "Admin", me: true, bar: done.length ? `<div class="bar end"><button class="btn soft csv" type="button" data-act="xlsx">${ICON.download}Download all</button></div>` : "", body: tabs + (D.events.length ? (live.length ? sec('Live now<i class="dot"></i>') + `<ul class="list">${live.map(evRow).join("")}</ul>` : "") + evList(done) : EMPTY("No events yet")) }; }
    if (S.adminTab === "people") return { title: "Admin", me: true, body: tabs + (D.reqs.length ? `${sec("Requests")}<ul class="list">${D.reqs.map(p => `<li class="row">
        <div class="avatar">${face(p.name, p.photo)}</div><div class="info"><div class="name">${esc(p.name)}</div><div class="sub">${esc(p.phone)}</div><div class="sub" style="white-space:normal;overflow-wrap:anywhere">${esc(p.email)}</div></div>
        <button class="round" type="button" data-act="reject" data-arg="${p.id}" aria-label="Reject ${esc(p.name)}">${ICON.x}</button>
        <button class="round" type="button" data-act="approve" data-arg="${p.id}" aria-label="Approve ${esc(p.name)}">${ICON.ok}</button></li>`).join("")}</ul>` : "")
      + `${sec("People")}<ul class="list">${D.all.map(p => `<li class="row"><div class="avatar">${face(p.name, p.photo)}</div><div class="info">
        <div class="name">${esc(p.name)}${p.is_admin ? ` <span class="tag">Admin</span>` : ""}${p.guest ? ` <span class="tag muted">Guest</span>` : ""}</div>
        ${p.phone ? `<div class="sub">${esc(p.phone)}</div>` : ""}${p.email ? `<div class="sub" style="white-space:normal;overflow-wrap:anywhere">${esc(p.email)}</div>` : ""}</div></li>`).join("")}</ul>`
      + (S.rej ? modal(`Reject ${esc(D.reqs.find(p => p.id === S.rej)?.name)}?`, "rejno", "rejyes", "Reject", undefined, "They can sign up again.") : "") };
    const period = `<div class="seg" role="group" aria-label="Period"><i class="cind" aria-hidden="true"></i>${Object.entries(PERIODS).map(([k, [l]]) =>
        `<button type="button" data-act="period" data-arg="${k}" aria-pressed="${k === S.period}">${l}</button>`).join("")}</div>`;
    return { title: "Admin", me: true, fill: true, body: tabs + period + BOOKMAP };
  },
};

// ---------- maps ----------
let map = null, circles = null; // circles: the book circles' layer (Admin map, Analytics Places), null on the other maps
const circlesOn = () => S.screen === "admin" && S.adminTab === "map" ? "admin" : S.screen === "stats" && S.an.tab === "places" && S.an.map ? "stats" : "";
const MAPPIN = c => `<svg class="${c}" viewBox="0 0 24 32" aria-hidden="true"><path d="M12 31s10-9.500 10-18A10 10 0 0 0 2 13c0 8.500 10 18 10 18z"/><circle cx="12" cy="12.500" r="4"/></svg>`;
function mountMap() {
  const el = document.getElementById("map");
  if (el && circles?.kind === circlesOn()) { // still on the same map: keep it (its tiles, place and zoom), redraw only the circles
    el.replaceWith(map.getContainer()); return drawCircles();
  }
  if (map) { map.remove(); map = circles = null; }
  if (!el) return;
  map = L.map(el, { zoomControl: false, attributionControl: false, renderer: L.svg({ padding: 1 }) }); // circles drawn a full screen past each edge, so a drag does not show them cut
  L.control.attribution({ prefix: false }).addTo(map); // credits only (the data's licence needs them), no "Leaflet"
  const ro = new ResizeObserver(() => map.invalidateSize()); // the map measures itself before the layout settles
  ro.observe(el); map.on("unload", () => ro.disconnect());
  // OpenStreetMap's own tiles: free, no key, and they label apartments and buildings (vector services drop those names).
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
  if (S.rn) { // Admin Places rename popup: where the place is
    const p = D.places.find(p => p.id === S.rn.id);
    L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "", html: MAPPIN("rpin"), iconSize: [30, 40], iconAnchor: [15, 40] }), interactive: false }).addTo(map);
    return map.setView([p.lat, p.lng], 17);
  }
  if (S.screen === "newplace") {
    const spin = L.divIcon({ className: "", html: MAPPIN("spin"), iconSize: [18, 24], iconAnchor: [9, 24] }); // saved places: the centre pin, smaller; tap one to use it instead of adding a duplicate
    D.places.forEach(p => L.marker([p.lat, p.lng], { icon: spin }).bindPopup(`<div class="usep"><b>${esc(p.name)}</b><button class="btn" type="button">Use</button></div>`, { closeButton: false, offset: [0, -18], maxWidth: 260, autoPanPadding: [12, 60] })
      .on("popupopen", e => { e.popup.getElement().querySelector("button").onclick = () => ACTS.place(p.id); }).addTo(map)); // Leaflet stops popup clicks reaching the document handler
    const stop = () => { S.np.auto = false; }; // any touch (drag or pinch) or wheel stops following, else the next GPS fix snaps the map back
    el.addEventListener("pointerdown", stop); el.addEventListener("wheel", stop, { passive: true });
    map.on("moveend", () => { const c = map.getCenter(); S.np.lat = c.lat; S.np.lng = c.lng; });
    map.setView([S.np.lat, S.np.lng], 17);
    // Live blue dot with its accuracy, like Google Maps. The map follows it until moved; map.remove() stops watching.
    const acc = L.circle([0, 0], { radius: 0, stroke: false, fillColor: "#1a73e8", fillOpacity: .15, interactive: false });
    const dot = L.circleMarker([0, 0], { radius: 7, color: "#fff", weight: 2, fillColor: "#1a73e8", fillOpacity: 1, interactive: false });
    map.on("locationfound", e => {
      S.here = { lat: e.latlng.lat, lng: e.latlng.lng };
      acc.setLatLng(e.latlng).setRadius(e.accuracy).addTo(map); dot.setLatLng(e.latlng).addTo(map);
      if (S.np.auto) map.setView(e.latlng, Math.max(map.getZoom(), 17));
    });
    map.locate({ watch: true, enableHighAccuracy: true });
    return;
  }
  circles = L.layerGroup().addTo(map); circles.kind = circlesOn();
  map.on("zoomend", () => circles.shrink?.());
  drawCircles();
}
function drawCircles() { // books per place in the chosen period; the map moves to fit them only when the period changes
  const el = map.getContainer(), accent = getComputedStyle(el).getPropertyValue("--accent").trim();
  circles.clearLayers();
  const stats = circles.kind === "stats", period = stats ? S.an.wk || "all" : S.period, from = ago(PERIODS[S.period][1]), by = new Map();
  if (stats) AN[period].places.forEach(p => by.set(p.id, p.n));
  else D.events.filter(e => e.date >= from).forEach(e => by.set(e.place_id, (by.get(e.place_id) || 0) + tot(evLines(e)).n));
  const max = Math.max(1, ...by.values()), pts = [], dots = [];
  D.places.filter(p => by.get(p.id)).sort((a, b) => by.get(b.id) - by.get(a.id)).forEach(p => { // largest first, so small circles stay on top and tappable
    const n = by.get(p.id);
    const r = 8 + 22 * Math.sqrt(n / max);
    dots.push([L.circleMarker([p.lat, p.lng], { radius: r, color: accent, weight: 1.5, fillOpacity: .28 })
      .bindTooltip(`${n}`, { permanent: true, direction: "center", className: "n" })
      .bindPopup(`<div class="usep"><b>${esc(p.name)}</b></div>`, { closeButton: false, maxWidth: 260, autoPanPadding: [12, 60] })
      .on("popupopen", e => e.popup.setLatLng([p.lat, p.lng])).addTo(circles), r]); // Leaflet opens a circle's popup where it was tapped: point it at the centre
    pts.push([p.lat, p.lng]);
  });
  circles.shrink = () => { // zoomed out past the city: hide numbers (nearby places overlap) and shrink circles to dots
    const z = map.getZoom(); el.classList.toggle("far", z < 11);
    dots.forEach(([c, r]) => c.setRadius(Math.max(3, r * Math.min(1, 1.4 ** (z - 11)))));
  };
  if (circles.period !== period) {
    circles.period = period;
    if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 16, animate: !still.matches }); else map.setView(cityStart(), 12);
  }
  circles.shrink();
}
const cityStart = () => D.places.length ? [D.places.reduce((s, p) => s + p.lat, 0) / D.places.length, D.places.reduce((s, p) => s + p.lng, 0) / D.places.length] : CITY;

// ---------- render ----------
const $ = id => /** @type {any} */ (document.getElementById(id));
let lastTi = -1;
// Unsaved Distribute counts survive the phone closing the app (e.g. while taking a UPI payment).
const keepAdd = () => { try { if (D.me) localStorage.setItem("add", JSON.stringify({ me: ME, ev: cur()?.id, qty: S.add.qty })); } catch {} };
function render() {
  const v = VIEWS[S.screen]();
  const head = v.bare ? "" : `<header class="top">
      ${v.back ? `<button class="round" type="button" data-act="back" aria-label="Back">${ICON.back}</button>` : ""}
      <h1>${v.title}</h1>
      ${v.add ? `<button class="round add" type="button" data-act="${v.add[0]}" aria-label="${v.add[1]}">${ICON.plus}</button>` : ""}
      ${v.me ? `<button class="round" type="button" data-act="account" aria-label="Account">${face(D.me.name, D.me.photo)}</button>` : ""}</header>`;
  S.backTo = v.back;
  const open = !!$("view").querySelector(".modal"); // a popup already showing doesn't animate again
  // Each tag row / segmented control keeps its sideways scroll, and its pill slides from the last choice to this one.
  const same = $("view").dataset.screen === S.screen;
  const listAt = same ? $("view").querySelector(".scanlist")?.scrollTop : 0; // a + or − doesn't jump the scanned list
  const was = same ? [...$("view").querySelectorAll(".cind")].map(c => [c.offsetLeft, c.offsetWidth, c.parentElement.scrollLeft]) : [];
  $("view").innerHTML = head + v.body + (S.acct ? modal(esc(D.me.name), "acctno", "signout", "Sign out", "btn soft") : "")
    + (S.leave ? modal("Discard changes?", "keep", "discard", "Discard") : "") + (S.qr ? qrPage() : "");
  $("view").dataset.screen = S.screen;
  $("view").querySelectorAll(".cind").forEach((/** @type {HTMLElement} */ pill, i) => {
    const row = /** @type {HTMLElement} */ (pill.parentElement), from = was[i];
    if (from) row.scrollLeft = from[2];
    const on = /** @type {HTMLElement|null} */ (row.querySelector('[aria-pressed="true"]'));
    if (!on) return;
    pill.style.cssText = `left:${on.offsetLeft}px;width:${on.offsetWidth}px`;
    if (from && from[0] !== on.offsetLeft && !still.matches)
      pill.animate([{ transform: `translateX(${from[0] - on.offsetLeft}px)`, width: `${from[1]}px` }, { transform: "none", width: `${on.offsetWidth}px` }],
        { duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)" });
  });
  const wks = $("view").querySelector(".wks"); if (wks) wks.scrollLeft = wks.scrollWidth; // the week chart opens at the latest week
  growBars();
  if (open) $("view").querySelector(".modal")?.classList.add("still");
  if ($("view").querySelector(".flash")) S.flash = null; // the saved entry has been seen once
  $("view").style.flex = v.bare || v.fill || v.lock ? "1" : "";
  $("app").classList.toggle("lock", !!v.lock); // one screen high: only the list inside scrolls
  $("bottom").hidden = !!v.bare;
  const tabs = [["add", "Distribute"], ["event", "Event"], ["past", "History"], ["stats", "Analytics"], ["admin", "Admin"]].filter(([k]) => k === "admin" ? D.me?.is_admin : k !== "stats" || TRIAL.includes(ME));
  const ti = tabs.findIndex(([k]) => k === S.tab);
  $("bottom").innerHTML = v.bare ? "" : (v.bar || "") + `<nav class="tabs" aria-label="Sections" style="--n:${tabs.length}"><i class="ind" style="--i:${ti}" aria-hidden="true"></i>${
    tabs.map(([k, l]) =>
      `<button type="button" data-act="tab" data-arg="${k}"${S.tab === k ? ' aria-current="page"' : ""}${k === "event" && !cur() ? " disabled" : ""}>${ICON[k]}${l}${k === "admin" && D.reqs.length ? `<b class="badge" aria-label="${D.reqs.length} waiting">${D.reqs.length}</b>` : ""}</button>`).join("")}</nav>`;
  // The tab indicator slides from the last tab to this one.
  const ind = $("bottom").querySelector(".ind");
  if (ind && lastTi >= 0 && lastTi !== ti && !still.matches)
    ind.animate([{ transform: `translateX(${(lastTi - ti) * 100}%)` }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)" });
  if (ind) lastTi = ti;
  const slot = $("cam-slot"); // the camera panel lives across renders, so a count going up doesn't restart the camera
  if (slot) { slot.replaceWith(camBox); if (!stopScan) camDraw(); }
  const list = $("view").querySelector(".scanlist"); if (list && listAt) list.scrollTop = listAt;
  mountMap();
  syncBack();
  keepAdd();
  try { if (D.me) sessionStorage.setItem("at", JSON.stringify({ me: ME, tab: S.tab, screen: S.screen, adminTab: S.adminTab, period: S.period, pv: S.pv, pvBack: S.pvBack, an: S.an })); } catch {}
}
// Phone back (Android swipe or button, iPhone edge swipe): closes a popup, else does what the screen's back button does.
// One history entry stands for "somewhere to go back to"; on a main tab there is none, so back leaves the app.
const backAct = () => stopScan ? stopScan : S.qr ? ACTS.qrno : S.leave ? ACTS.keep : S.del ? ACTS.delno : S.rej ? ACTS.rejno : S.rn ? ACTS.rnno : S.acct ? ACTS.acctno : S.an.pop ? ACTS.anclose : S.screen === "hours" && S.hrs.sure ? ACTS.unsure
  : S.backTo ? ACTS.back : S.tab !== "add" ? () => toTab("add") : null; // like Android apps: other tabs go back to Distribute, then out
// Leaving Edit entry or Edit event with changes asks first.
const evKey = f => JSON.stringify([f.date, f.place_id, [...f.team].sort(), upiOf(f)]);
const qtyKey = qty => JSON.stringify(Object.entries(qty).sort());
const dirty = () => S.screen === "edit" ? qtyKey(S.ed.qty) !== S.ed.orig : S.screen === "evedit" ? evKey(S.ef) !== S.ef.orig : false;
const leave = fn => { if (dirty()) { S.leave = fn; render(); } else fn(); };
let guard = false, skip = false;
function syncBack() {
  if (backAct() && !guard) { history.pushState(null, ""); guard = true; }
  else if (!backAct() && guard) { guard = false; skip = true; history.back(); } // drop it, or back would do nothing once
}
window.addEventListener("popstate", () => {
  if (skip) { skip = false; guard = false; return syncBack(); } // a popup opened while the drop was on its way: add the entry back
  guard = false;
  if (busy) return syncBack(); // mid-save: stay put
  backAct()?.();
});
const toTab = a => { S.tab = a; go(a, "fade"); }; // after a save or delete: nothing left to discard
// Deeper screens slide in from the right, back slides them out, tabs fade (where the browser has View Transitions).
const still = matchMedia("(prefers-reduced-motion: reduce)");
const scrolls = {}; // where each screen was scrolled when last left; back returns there
function go(screen, dir = screen === S.backTo ? "back" : "fwd") {
  if (stopScan && screen !== "add") stopScan();
  scrolls[S.screen] = scrollY;
  S.screen = screen; S.qr = false; S.del = null; S.rej = null; S.acct = false; S.leave = null; S.an.pop = null;
  if (pick) pick.more = false; // "More books" folds on leaving the screen
  const show = () => { render(); window.scrollTo(0, dir === "back" ? scrolls[screen] || 0 : 0); };
  if (!document.startViewTransition || still.matches) return show();
  document.documentElement.dataset.nav = dir;
  document.startViewTransition(show);
}
let toastTimer;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.hidden = false; t.classList.remove("out");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.add("out"); toastTimer = setTimeout(() => t.hidden = true, 200); }, 2000);
}
const errMsg = e => !navigator.onLine || /fetch|network/i.test(e?.message || "") ? "No internet. Try again."
  : e?.code === "23505" && /places_name/.test(e?.message) ? "That name is already used" : e?.code === "42501" ? "Not allowed" : e?.message || "Something went wrong";

async function save() {
  const s = S.screen, ev = cur();
  if (s === "add" && !ev) {
    const f = S.evf;
    if (!f.place_id) return toast("Choose a place");
    const upi = upiOf(f);
    if (upi !== null && !UPI_RE.test(upi)) return toast(upi ? "Check the UPI ID" : "Enter your UPI ID");
    try {
      const id = await q(sb.rpc("start_event", { p_date: f.date, p_place: f.place_id, p_volunteers: f.team }));
      if (upi) await q(sb.from("events").update({ upi }).eq("id", id));
    }
    catch (e) { // started on another phone (or tab) after this one loaded: show that event
      if (!/one_open_event_per_host/.test(e?.message)) throw e;
      S.evf = null; await load(); render(); return toast("You already have an event running");
    }
    S.evf = null; await load(); render(); return toast("Event started");
  }
  if (s === "add") {
    if (!tot(pickLines(S.add.qty)).n) return toast("Add at least one book");
    S.flash = await q(sb.rpc("save_entry", { p_event: ev.id, p_lines: lineArg(S.add.qty) }));
    S.add = { ...S.add, qty: {}, q: "" }; await load(); render(); // stay on the page, cleared for the next entry
  } else if (s === "edit") {
    if (!tot(pickLines(S.ed.qty)).n) return toast("Add at least one book");
    S.flash = await q(sb.rpc("save_entry", { p_event: S.ed.ev, p_lines: lineArg(S.ed.qty), p_entry: S.ed.entry })); // books not listed are removed
    await load(); go(S.ed.back);
  } else if (s === "evedit") {
    const f = S.ef, upi = upiOf(f);
    if (upi !== null && !UPI_RE.test(upi)) return toast(upi ? "Check the UPI ID" : "Enter your UPI ID");
    await q(sb.rpc("update_event", { p_event: f.ev, p_date: f.date, p_place: f.place_id, p_volunteers: f.team }));
    if (upi !== (evOf(f.ev).upi ?? null)) await q(sb.from("events").update({ upi }).eq("id", f.ev));
    await load(); go(f.back);
  } else if (s === "hours") {
    const e = evOf(S.hrs.ev), h = S.hrs.h;
    const hours = Object.fromEntries(e.team.map(u => [u, Math.min(999, Math.max(0, Math.round((Number(h[u]) || 0) * 10) / 10))]));
    if (!e.closed_at && !S.hrs.sure) { S.hrs.sure = true; return render(); }
    await q(sb.rpc("close_event", { p_event: e.id, p_hours: hours, p_gist: S.hrs.gist.trim() }));
    await load();
    if (S.hrs.back === "event") { toTab("past"); return toast("Event closed"); }
    go(S.hrs.back);
  } else if (s === "newplace") {
    const name = (S.np.name || "").trim();
    if (!name) return toast("Name this place");
    const row = await q(sb.from("places").insert({ name, lat: S.np.lat, lng: S.np.lng }).select("id").single());
    await load(); pick.place_id = row.id; go(S.plBack, "back");
  }
  toast("Saved");
}

const ACTS = {
  go, save,
  back: () => leave(() => go(S.backTo)),
  keep: () => { S.leave = null; render(); },
  discard: () => S.leave(),
  google: () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } }),
  signup: async () => {
    const name = $("pf-name").value.trim(), phone = $("pf-phone").value.replace(/\D/g, "").slice(-10);
    if (!name) return toast("Enter your name");
    if (phone.length !== 10) return toast("Enter a 10-digit phone number");
    await q(sb.rpc("sign_up", { p_name: name, p_phone: phone }));
    await boot();
  },
  refresh: () => boot(),
  signout: async () => { await sb.auth.signOut(); D.me = null; go("signin"); },
  account: () => { S.acct = true; render(); },
  acctno: () => { S.acct = false; render(); },
  install: async () => { await installEvt?.prompt(); installEvt = null; render(); },
  noinstall: () => { S.noInstall = true; render(); },
  places: () => { S.plBack = S.screen; S.pq = ""; go("places"); }, // pick is still the form that opened it
  place: id => { pick.place_id = +id; go(S.plBack, "back"); },
  newplace: () => {
    const start = S.here || { lat: cityStart()[0], lng: cityStart()[1] };
    S.np = { name: (S.pq || "").trim(), ...start, auto: true }; // a failed search carries over as the name
    go("newplace");
  },
  here: () => {
    if (!S.here) return toast("Location is off");
    S.np.auto = true; map?.setView([S.here.lat, S.here.lng], Math.max(map.getZoom(), 17));
  },
  people: () => { S.pplBack = S.screen; S.uq = ""; go("people"); },
  guest: async () => {
    const id = await q(sb.rpc("add_guest", { p_name: S.uq.trim() }));
    await load();
    if (!pick.team.includes(id)) pick.team = [...pick.team, id];
    S.uq = ""; render();
  },
  team: u => { u = +u; pick.team = pick.team.includes(u) ? pick.team.filter(x => x !== u) : [...pick.team, u]; S.uq = ""; render(); },
  tab: a => leave(() => { toTab(a); fresh(); }),
  pv: id => { S.pv = +id; S.pvBack = S.screen; go("pastev"); },
  edit: id => {
    const ev = S.screen === "pastev" ? evOf(S.pv) : cur(), x = ev.entries.find(x => x.id === +id);
    const qty = Object.fromEntries(x.entry_lines.map(l => [l.book_id, l.qty]));
    S.ed = { ev: ev.id, entry: x.id, back: S.screen, qty, orig: qtyKey(qty), lang: BOOK(x.entry_lines[0]?.book_id)?.kind === "kids" ? "KIDS" : BOOK(x.entry_lines[0]?.book_id)?.language || "ENG" };
    go("edit");
  },
  // + on the current event goes to Distribute; on a past one it opens the book picker for that event.
  addentry: () => {
    if (S.screen !== "pastev") return ACTS.tab("add");
    S.ed = { ev: S.pv, entry: null, back: S.screen, qty: {}, orig: qtyKey({}), lang: "ENG" }; go("edit");
  },
  del: k => { S.del = k; render(); },
  delno: () => { S.del = null; render(); },
  delyes: async () => {
    if (S.del === "entry") {
      await q(sb.from("entries").delete().eq("id", S.ed.entry)); await load(); go(S.ed.back);
    } else {
      const e = evOf(S.ef.ev);
      await q(sb.from("events").delete().eq("id", e.id)); await load(); toTab(e.closed_at ? "past" : "add");
    }
    toast("Deleted");
  },
  evedit: () => { const ev = S.screen === "pastev" ? evOf(S.pv) : cur(); S.ef = { ev: ev.id, back: S.screen, date: ev.date, place_id: ev.place_id, team: [...ev.team], pay: ev.upi ? "upi" : "cash", upi: ev.upi || lastUpi() }; S.ef.orig = evKey(S.ef); go("evedit"); },
  // Close: everyone's hours start at the time since the event started, rounded to half an hour.
  close: () => {
    if (tot(pickLines(S.add.qty)).n) return toast("Save the books on Distribute first");
    const ev = cur(), h = Math.max(0.5, Math.round((Date.now() - Date.parse(ev.started_at)) / 18e5) / 2);
    S.hrs = { ev: ev.id, back: "event", gist: "", h: Object.fromEntries(ev.team.map(u => [u, h])) }; go("hours");
  },
  unsure: () => { S.hrs.sure = false; render(); },
  hr: a => { const [u, d] = a.split(","); S.hrs.sure = false; S.hrs.h[u] = Math.max(0, (Number(S.hrs.h[u]) || 0) + Number(d) * 0.5); $("view").querySelector(`.hrs[data-u="${u}"]`).value = hr(S.hrs.h[u]); },
  hours: () => { const ev = evOf(S.pv); S.hrs = { ev: ev.id, back: "pastev", gist: ev.gist || "", h: { ...ev.hours } }; go("hours"); },
  atab: a => { S.adminTab = a; render(); fresh(); },
  rename: id => { S.rn = { id: +id, name: D.places.find(p => p.id === +id).name }; render(); const i = $("rn-name"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); },
  rnno: () => { S.rn = null; render(); },
  csv: () => { // all places, A to Z
    const st = placeStats(), cell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v;
    const rows = [["Name", "Latitude", "Longitude", "Events", "Books"], ...[...D.places].sort((a, b) => a.name.localeCompare(b.name))
      .map(p => [p.name.replace(/^[=+\-@]/, "'$&"), p.lat, p.lng, st.get(p.id).ev, st.get(p.id).n])]; // ' stops Excel running a name as a formula
    saveFile(new Blob(["﻿" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }), `places-${TODAY}.csv`); // BOM: Excel reads it as UTF-8
  },
  xlsx: exportAll,
  rnyes: async () => {
    const name = S.rn.name.trim();
    if (!name) return toast("Name this place");
    await q(sb.from("places").update({ name }).eq("id", S.rn.id));
    S.rn = null; await load(); render(); toast("Renamed");
  },
  period: a => { S.period = a; render(); },
  antab: a => { Object.assign(S.an, { tab: a, lang: "ENG", more: false, moreT: false }); render(); window.scrollTo(0, 0); },
  anpop: k => { S.an.pop = k; render(); },
  anclose: () => { S.an.pop = null; render(); },
  anweek: a => { // "" = all dates; shows what we have, then reads it again: open events keep growing
    Object.assign(S.an, { wk: a || null, pop: null, more: false, moreT: false, err: "" }); render(); fresh();
  },
  anmap: a => { S.an.map = !!a; S.an.more = false; render(); window.scrollTo(0, 0); },
  psort: a => sortBy("psort", a),
  plsort: a => sortBy("plsort", a),
  anlang: a => { S.an.lang = a; S.an.more = false; render(); },
  anall: k => { // opening: the rows appear where the button was; closing: the button stays under the finger, so the page doesn't jump
    const btn = () => $("view").querySelector(`[data-act="anall"][data-arg="${k}"]`), y = btn().getBoundingClientRect().top;
    S.an[k] = !S.an[k]; render();
    if (!S.an[k]) window.scrollBy(0, btn().getBoundingClientRect().top - y);
    btn().focus({ preventScroll: true });
  },
  more: () => { pick.more = !pick.more; pick.seen = null; render(); },
  approve: async id => { await q(sb.rpc("approve", { p_person: +id })); await load(); render(); toast("Approved"); },
  reject: id => { S.rej = +id; render(); },
  rejno: () => { S.rej = null; render(); },
  scan: () => void scan().catch(e => toast(errMsg(e))), // not awaited: the scan loop runs until stopped, and run() would stay busy
  scandone: () => stopScan?.(),
  pay: k => { pick.pay = k; render(); },
  manual: () => go("manual"),
  // Pilot: Save saves the sale first (so it is never forgotten), then a UPI event shows the QR.
  next: async () => {
    if (!tot(pickLines(S.add.qty)).n) return toast("Scan a book first");
    stopScan?.(); // the camera is off after Save; Tap to scan for the next buyer
    if (!cur().upi) return save();
    const amt = tot(pickLines(S.add.qty)).amt, upi = cur().upi; // save() clears the list
    await save(); $("toast").hidden = true; await qrLib(); S.qr = { amt, upi }; render(); // the sale first; the QR says it is saved, so no toast over it
  },
  qrno: () => { S.qr = false; render(); },
  rejyes: async () => { await q(sb.rpc("reject", { p_person: S.rej })); S.rej = null; await load(); render(); toast("Rejected"); },
};

// Pilot Distribute: a camera panel (Tap to scan), the books for this buyer in the order added, then + Manual and Save.
// The camera reads the barcode on the price sticker (e.g. FG00805, Code 128) and adds one of that book. Android Chrome has a barcode reader
// (BarcodeDetector); other phones (iPhone) load the same reader from lib/ (barcode-detector 3.2.5 and zxing-wasm 3.1.8, MIT) on their first scan.
let stopScan = null, scanOrder = []; // book ids in the order added (scanned or + Manual); a book taken down to 0 leaves the list
const camBox = document.createElement("div");
camBox.className = "cam";
const camDraw = () => { camBox.className = "cam"; delete camBox.dataset.act; camBox.innerHTML = `<button class="camgo" type="button" data-act="scan">${ICON.cam}<span>Tap to scan</span></button>`; };
function pilotBody() {
  pick = S.add;
  scanOrder = scanOrder.filter(id => S.add.qty[id]); // saved, or taken down to 0: off the list
  const ids = [...new Set([...scanOrder, ...Object.keys(S.add.qty).map(Number)])];
  return `<div id="cam-slot"></div>${ids.length ? `<ul class="list pick scanlist">${ids.map(id => bookRow(S.add, BOOK(id))).join("")}</ul>`
    : `<p class="muted scanhint">Scan a book's price sticker</p>`}`;
}
const beep = f => { // a short tone: high for a book, low for an unknown code or a repeat
  const a = beep.ctx ||= new AudioContext(), o = a.createOscillator(), g = a.createGain();
  o.frequency.value = f; g.gain.value = .8; o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .09);
};
const reader = () => reader.p ||= (async () => {
  const A = /** @type {any} */ (self);
  if (A.BarcodeDetector) return new A.BarcodeDetector({ formats: ["code_128"] }); // only the sticker's barcode type: faster
  await new Promise((ok, no) => document.head.append(Object.assign(document.createElement("script"),
    { src: "lib/barcode-detector.js", onload: ok, onerror: () => no(new Error("Scanner needs the internet once")) })));
  await A.BarcodeDetectionAPI.prepareZXingModule({ overrides: { locateFile: (f, pre) => f.endsWith(".wasm") ? "lib/" + f : pre + f }, fireImmediately: true });
  return new A.BarcodeDetectionAPI.BarcodeDetector({ formats: ["code_128"] });
})().catch(e => { reader.p = null; throw e; });
document.addEventListener("visibilitychange", () => { if (document.hidden) stopScan?.(); }); // screen locked or app left: camera off
async function scan() {
  if (stopScan) return;
  (beep.ctx ||= new AudioContext()).resume(); // started by the tap: an iPhone plays sound only after one
  const det = reader(); det.catch(() => {}); // loads while the camera starts (an error shows when it is awaited)
  camBox.className = "cam on"; camBox.dataset.act = "scandone"; // a tap anywhere on the camera stops it
  camBox.innerHTML = `<video playsinline muted></video><div class="win"><i></i><i></i><i></i><i></i><div class="hit" hidden></div></div>
    <span class="camstop">Tap to stop</span>
    <button class="round camtorch" type="button" hidden aria-label="Torch" aria-pressed="false">${ICON.torch}</button>`;
  const video = camBox.querySelector("video"), hit = /** @type {HTMLElement} */ (camBox.querySelector(".hit"));
  let on = true, stream = null, last = "", seen = 0, at = 0, idle = Date.now(), hideAt;
  stopScan = () => { on = false; stopScan = null; clearTimeout(hideAt); stream?.getTracks().forEach(t => t.stop()); camDraw(); syncBack(); };
  syncBack();
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } }); } // HD: a small sticker barcode gets enough pixels to read from farther
  catch (e) { stopScan?.(); throw e; }
  if (!on) return stream.getTracks().forEach(t => t.stop()); // stopped while the camera was starting
  const track = stream.getVideoTracks()[0], torch = /** @type {HTMLButtonElement} */ (camBox.querySelector(".camtorch"));
  if (/** @type {any} */ (track.getCapabilities?.())?.torch) {
    torch.hidden = false;
    torch.onclick = e => { e.stopPropagation(); const t = torch.getAttribute("aria-pressed") !== "true";
      track.applyConstraints(/** @type {any} */ ({ advanced: [{ torch: t }] })); torch.setAttribute("aria-pressed", String(t)); };
  }
  video.srcObject = stream; await video.play();
  let rd; try { rd = await det; } catch (e) { stopScan?.(); throw e; }
  while (on) {
    const code = (await rd.detect(video).catch(() => [])).map(c => c.rawValue?.trim()).find(c => /^FG\d+$/.test(c)); // only the temple's sticker codes: QR codes, ISBNs and other barcodes are ignored
    if (!on) break;
    const now = Date.now(), held = code === last && (now - seen < 1500 || now - at < 1500); // still in view, or read again within 1.5 s (a shaky hand): one read
    if (code) seen = now;
    if (now - idle > 60000) { stopScan(); break; } // a minute with nothing new: camera off
    if (code && !held) {
      last = code; at = idle = now;
      const b = D.books.find(b => b.code === code), again = b && S.add.qty[b.id]; // codes are on the books (temple's price stickers)
      if (b && !again) { // a new book goes to the bottom; the list scrolls to it and flashes it (a repeat leaves the list alone)
        S.add.qty[b.id] = 1; scanOrder = [...scanOrder.filter(i => i !== b.id), b.id];
        render();
        const row = $("view").querySelector(`.scanlist [data-id="${b.id}"]`)?.closest(".row");
        row?.scrollIntoView({ block: "nearest" }); row?.classList.add("new");
      }
      if (again) { // each book scans once per entry; more copies are the + on its row
        hit.innerHTML = `<b>${SHORT(b)} already added</b><span>Use + for more copies</span>`;
        beep(300);
      } else if (b) {
        hit.innerHTML = `<img class="cover" src="${coverOf(b)}" alt="" onerror="this.remove()"><b>+1 ${SHORT(b)}</b><span class="lang">${b.language}</span>`;
        beep(1200);
      } else { hit.innerHTML = `<b>Unknown code</b><span>${esc(code)}</span>`; beep(300); }
      camBox.classList.toggle("ok", !!b && !again); camBox.classList.toggle("dup", !!again); camBox.classList.toggle("bad", !b); hit.hidden = false;
      hit.getAnimations().forEach(a => a.cancel()); hit.animate([{ scale: .85, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 160, easing: "ease-out" });
      clearTimeout(hideAt); hideAt = setTimeout(() => { hit.hidden = true; camBox.classList.remove("ok", "dup", "bad"); }, again ? 2500 : 1200);
    }
    await new Promise(r => setTimeout(r, 150));
  }
}

// Admin Events and Analytics show what they have, then redraw with fresh data.
function fresh() {
  if (S.screen === "stats") { // not awaited: other taps keep working on a slow connection
    const draw = (err = "") => { S.an.err = err; if (S.screen === "stats") render(); };
    S.an.err = "";
    loadAn().then(() => draw(), e => { console.error(e); draw(errMsg(e)); });
  }
  if (S.screen === "admin" && S.adminTab === "events")
    load().then(() => { if (S.screen === "admin" && S.adminTab === "events") render(); }).catch(console.error);
}
let busy = false; // one database action at a time, so a double tap doesn't save twice
/** @param {any} [btn] the tapped button: shows "Saving…" when the action is slow */
async function run(fn, arg, btn) {
  if (busy) return;
  busy = true;
  const label = btn?.textContent, slow = setTimeout(() => { if (btn?.classList.contains("btn")) { btn.textContent = "Saving…"; btn.disabled = true; } }, 300);
  try { await fn(arg); } catch (e) { console.error(e); toast(errMsg(e)); }
  finally { busy = false; clearTimeout(slow); if (btn?.disabled && btn.isConnected) { btn.textContent = label; btn.disabled = false; } }
}
document.addEventListener("click", e => {
  const t = /** @type {Element} */ (e.target);
  const l = t.closest("[data-lang]"), b = /** @type {HTMLElement|null} */ (t.closest("[data-id]")), a = /** @type {HTMLElement|null} */ (t.closest("[data-act]"));
  if (l) { pick.lang = /** @type {HTMLElement} */ (l).dataset.lang; pick.seen = null; pick.more = false; render(); }
  else if (b) {
    const k = b.dataset.id;
    pick.qty[k] = Math.max(0, (pick.qty[k] || 0) + Number(b.dataset.d));
    if (!pick.qty[k]) delete pick.qty[k];
    else if (pick === S.add && !scanOrder.includes(+k)) scanOrder.push(+k); // + Manual adds go to the bottom of the pilot's list too
    if (S.screen === "add" && !pick.qty[k]) render(); // taken down to 0: off the scanned list
    else setCount(b.closest(".row"), k);
  } else if (a) run(ACTS[a.dataset.act], a.dataset.arg, a);
});
document.addEventListener("input", e => { // keep typed values without redrawing the screen
  const el = /** @type {HTMLInputElement} */ (e.target), bind = el.dataset.bind, v = el.value;
  if (bind === "pq") { S.pq = v; $("pl-list").innerHTML = placeRows(); }
  else if (bind === "uq") { S.uq = v; $("ppl-list").innerHTML = peopleRows(); }
  else if (bind === "q") { pick.q = v; $("pick-list").innerHTML = pickRows(pick); } // redraw only the list so typing keeps focus
  else if (bind === "h") S.hrs.h[el.dataset.u] = v;
  else if (bind === "gist") S.hrs.gist = v;
  else if (bind === "name") S.np.name = v;
  else if (bind === "rn") S.rn.name = v;
  else if (bind === "aq") { S.aq = v; $("ap-list").innerHTML = adminPlaceRows(); }
  else if (bind === "date") pick.date = v;
  else if (bind === "upi") pick.upi = v;
});

// ---------- start ----------
async function boot() {
  const dev = location.hostname === "localhost" && location.hash.match(/^#dev=(\w+)$/)?.[1]; // sign-in link from dev-login.mjs
  if (dev) { history.replaceState(null, "", location.pathname); await sb.auth.verifyOtp({ token_hash: dev, type: "magiclink" }); }
  const { data: { session } } = await sb.auth.getSession();
  if (location.search.includes("code=")) history.replaceState(null, "", location.pathname); // OAuth return
  if (!session) return go("signin");
  const [me] = await q(sb.rpc("my_person"));
  if (!me) return go("signup");
  if (!me.approved) return go("pending");
  D.me = me; ME = me.id;
  await load();
  try { const k = JSON.parse(localStorage.getItem("add") || "{}"); if (k.me === ME && k.ev && k.ev === cur()?.id) S.add.qty = k.qty; } catch {}
  // A reload comes back to the same tab (and open past event); a screen holding a half-done form opens at its tab.
  let at = {}; try { at = JSON.parse(sessionStorage.getItem("at") || "{}"); } catch {}
  if (at.me === ME && ["add", "past", "event", "stats", "admin"].includes(at.tab) && (at.tab !== "event" || cur()) && (at.tab !== "admin" || me.is_admin) && (at.tab !== "stats" || TRIAL.includes(ME))) {
    Object.assign(S, { tab: at.tab, adminTab: at.adminTab, period: at.period, pv: at.pv, pvBack: at.pvBack });
    Object.assign(S.an, at.an);
    go(at.screen === "pastev" && evOf(at.pv) ? "pastev" : at.tab);
    return at.tab === "stats" && fresh();
  }
  S.tab = "add"; go("add");
}

// ---------- pull to refresh ----------
// Pull down at the top of a screen: fresh data on the same screen, or a reload when a new release is out (sw.js changed).
const ptr = document.createElement("div");
ptr.className = "ptr"; ptr.setAttribute("aria-hidden", "true");
// Looks like Android's (Chrome's): the arc grows with the pull, arrowhead at its end; refreshing, it spins and breathes.
ptr.innerHTML = `<svg viewBox="0 0 24 24"><g transform="rotate(-90 12 12)"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.5"/><path class="head" d="M16.5 11.6h7L20 15.2z" fill="currentColor"/></g></svg>`;
document.body.append(ptr);
const PULL = 70; // px the circle travels before letting go refreshes
let p0 = null, pulled = 0;
function ptrAt(y, cls = "") {
  const f = Math.min(1, y / PULL), deg = 30 + f * 240; // arc length in degrees
  ptr.className = "ptr " + cls;
  ptr.style.transform = y ? `translateY(${y}px)` : ""; ptr.style.opacity = y ? String(f) : "";
  ptr.querySelector("svg").style.rotate = `${f * 200 + Math.max(0, y - PULL) * 3}deg`;
  ptr.querySelector("circle").style.strokeDasharray = `${50.27 * deg / 360} 60`;
  ptr.querySelector(".head").setAttribute("transform", `rotate(${deg} 12 12)`);
}
document.addEventListener("touchstart", e => {
  const t = /** @type {Element} */ (e.target);
  p0 = !busy && scrollY <= 0 && e.touches.length === 1 && !$("bottom").hidden && !$("app").classList.contains("lock")
    && !$("view").querySelector(".modal, .qrpage") && !t.closest(".map, .cam, input")
    ? [e.touches[0].clientX, e.touches[0].clientY] : null;
  pulled = 0;
}, { passive: true });
document.addEventListener("touchmove", e => {
  if (!p0) return;
  const dx = e.touches[0].clientX - p0[0], dy = e.touches[0].clientY - p0[1];
  if (!pulled && Math.abs(dx) > Math.abs(dy)) { p0 = null; return; } // a sideways swipe (tag rows) isn't a pull
  pulled = Math.max(0, Math.min(dy * .5, PULL + 30));
  ptrAt(pulled, "drag" + (pulled >= PULL ? " ready" : ""));
}, { passive: true });
document.addEventListener("touchend", () => {
  if (!p0) return;
  p0 = null;
  if (pulled < PULL) return ptrAt(0);
  ptrAt(PULL - 10, "spin");
  run(async () => {
    try {
      const reg = await navigator.serviceWorker?.getRegistration(), was = reg?.active;
      await reg?.update().catch(() => {});
      if (reg && (reg.installing || reg.waiting || reg.active !== was)) return location.reload();
      await load(); if (S.screen === "stats") await loadAn();
      render();
    } finally { ptrAt(0); }
  });
});
run(boot);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
