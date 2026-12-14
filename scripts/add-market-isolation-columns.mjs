// Market isolation: adds country_code to leads / quotes / orders /
// conversations / notifications and backfills it from the listing or dealer
// each row concerns. Additive, idempotent, safe to re-run.
//
//   node scripts/add-market-isolation-columns.mjs
//
// Also repairs the data damage from the old "every new dealer is UAE" bug:
// see the REVIEW section printed at the end (nothing there is changed
// automatically — a human has to say which dealers are really India dealers).
import { Pool } from "pg";
import { readFileSync, existsSync } from "node:fs";

function fromEnvFile(k) {
  for (const f of ["../.env.local", "../.env"]) {
    const u = new URL(f, import.meta.url);
    if (!existsSync(u)) continue;
    const line = readFileSync(u, "utf8").split(/\r?\n/).find((l) => l.startsWith(k + "="));
    if (line) return line.slice(k.length + 1).trim().replace(/^["']|["']$/g, "");
  }
}
const url =
  process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL ||
  fromEnvFile("DIRECT_DATABASE_URL") || fromEnvFile("DATABASE_URL");
if (!url) throw new Error("DATABASE_URL not found (env, .env.local or .env)");
const needsSsl = /neon\.tech|rds\.amazonaws\.com|supabase|sslmode=require/.test(url);
const pool = new Pool({ connectionString: url, ssl: needsSsl ? { rejectUnauthorized: false } : undefined, max: 1 });
const q = (s) => pool.query(s);

const TABLES = ["leads", "quotes", "orders", "conversations", "notifications"];

try {
  // Pre-existing columns the earlier ad-hoc scripts may or may not have added.
  await q(`ALTER TABLE dealers ADD COLUMN IF NOT EXISTS country_code varchar(2) NOT NULL DEFAULT 'AE'`);
  await q(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS country_code varchar(2) NOT NULL DEFAULT 'AE'`);

  for (const t of TABLES) {
    await q(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS country_code varchar(2) NOT NULL DEFAULT 'AE'`);
    await q(`CREATE INDEX IF NOT EXISTS ${t}_country_idx ON ${t} (country_code)`);
  }

  // users.home_market mirrors Clerk publicMetadata.market. Dealers get their
  // dealership's market now; everyone else is filled in at their next sign-in.
  await q(`ALTER TABLE users ADD COLUMN IF NOT EXISTS home_market varchar(2)`);
  await q(`CREATE INDEX IF NOT EXISTS users_home_market_idx ON users (home_market)`);
  await q(`UPDATE users u SET home_market = d.country_code FROM dealers d
           WHERE d.user_id = u.id AND u.home_market IS DISTINCT FROM d.country_code`);

  // India identity requirements (the onboarding form renders whatever rows
  // exist for the account's market; with none, an India dealer was asked for
  // nothing at all). Placeholders pending client/legal confirmation.
  const hasKyc = await q(`SELECT to_regclass('public.kyc_requirements') AS t`);
  if (hasKyc.rows[0].t) {
    await q(`INSERT INTO kyc_requirements (country_code, party_type, doc_type, label, help_text, required, two_sided, sort_order) VALUES
      ('IN','buyer','national_id','PAN card','A clear photo of your PAN card.',true,false,1),
      ('IN','dealer','national_id','PAN card','PAN card of the owner or the business.',true,false,1),
      ('IN','dealer','trade_licence','GST certificate','GST registration certificate for the dealership.',true,false,2)
      ON CONFLICT (country_code, party_type, doc_type) DO NOTHING`);
  }

  // Backfill: the listing's market wins; a dealer-only record takes the dealer's.
  for (const t of ["leads", "quotes", "orders"]) {
    await q(`UPDATE ${t} x SET country_code = l.country_code FROM listings l
             WHERE x.listing_id = l.id AND x.country_code <> l.country_code`);
    await q(`UPDATE ${t} x SET country_code = d.country_code FROM dealers d
             WHERE x.listing_id IS NULL AND x.dealer_id = d.id AND x.country_code <> d.country_code`);
  }
  // Conversations hang off a lead / quote / order (subject_id).
  await q(`UPDATE conversations c SET country_code = x.country_code FROM leads x
           WHERE c.kind = 'listing' AND c.subject_id = x.id AND c.country_code <> x.country_code`);
  await q(`UPDATE conversations c SET country_code = x.country_code FROM quotes x
           WHERE c.kind = 'quote' AND c.subject_id = x.id AND c.country_code <> x.country_code`);
  await q(`UPDATE conversations c SET country_code = x.country_code FROM orders x
           WHERE c.kind = 'order' AND c.subject_id = x.id AND c.country_code <> x.country_code`);

  {
    const { rows } = await q(`SELECT coalesce(home_market,'(unset)') m, count(*)::int n FROM users GROUP BY 1 ORDER BY 1`);
    console.log("users".padEnd(14), rows.map((r) => `${r.m}=${r.n}`).join("  ") || "(empty)");
  }
  for (const t of ["dealers", "listings", ...TABLES]) {
    const { rows } = await q(`SELECT country_code, count(*)::int n FROM ${t} GROUP BY 1 ORDER BY 1`);
    console.log(t.padEnd(14), rows.map((r) => `${r.country_code}=${r.n}`).join("  ") || "(empty)");
  }

  // ---- REVIEW (not changed automatically) --------------------------------
  // Until this release every new dealer/organization was saved as 'AE' even
  // when the owner signed up on the India site, and their cars followed.
  const suspects = await q(`
    SELECT d.slug, d.business_name, d.emirate, d.phone, d.country_code
    FROM dealers d
    WHERE d.country_code = 'AE'
      AND (d.phone LIKE '+91%' OR d.phone ~ '^91[6-9][0-9]{9}$' OR d.phone ~ '^0?[6-9][0-9]{9}$'
           OR lower(d.emirate) IN ('mumbai','delhi ncr','delhi','bangalore','bengaluru','hyderabad','chennai','pune','kolkata','ahmedabad','jaipur','chandigarh','kochi','surat'))`);
  if (suspects.rows.length) {
    console.log("\nREVIEW — dealers stored as UAE that look like India dealers:");
    console.table(suspects.rows);
    console.log(`To move one (and its cars + organization) to India:
  UPDATE dealers       SET country_code='IN' WHERE slug='<slug>';
  UPDATE listings      SET country_code='IN' WHERE dealer_id=(SELECT id FROM dealers WHERE slug='<slug>');
  UPDATE organizations SET country_code='IN' WHERE dealer_id=(SELECT id FROM dealers WHERE slug='<slug>');
then re-run this script to re-backfill leads/quotes/orders.`);
  } else {
    console.log("\nNo UAE-stored dealers look like India dealers.");
  }
} finally {
  await pool.end();
}
