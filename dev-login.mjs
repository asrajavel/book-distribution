// Local only: prints a one-time link that signs DEV_EMAIL in on localhost:8000, skipping Google.
// Needs .env.local (git-ignored) with SUPABASE_SECRET_KEY and DEV_EMAIL. Run: node dev-login.mjs
process.loadEnvFile(".env.local");
const key = process.env.SUPABASE_SECRET_KEY;
const r = await fetch("https://wwfwyuzmgpadwjdwltch.supabase.co/auth/v1/admin/generate_link", {
  method: "POST",
  headers: { apikey: key, ...(key.startsWith("ey") && { Authorization: `Bearer ${key}` }), "Content-Type": "application/json" },
  body: JSON.stringify({ type: "magiclink", email: process.env.DEV_EMAIL }),
});
const j = await r.json();
if (!r.ok) { console.error(j); process.exit(1); }
console.log(`http://localhost:8000/#dev=${j.hashed_token ?? j.properties.hashed_token}`);
