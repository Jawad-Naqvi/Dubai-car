// One-off: add saved_searches.country_code (per-market alerts). Additive, safe.
// Existing rows backfill to 'AE' via the default.
import { Pool } from "pg";
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../.env", import.meta.url), "utf8");
const pick = (k) => {
  const line = env.split(/\r?\n/).find((l) => l.startsWith(k + "="));
  return line?.slice(k.length + 1).trim().replace(/^["']|["']$/g, "");
};
const url = pick("DIRECT_DATABASE_URL") || pick("DATABASE_URL");
if (!url) throw new Error("DATABASE_URL not found in .env");
const needsSsl = /neon\.tech|rds\.amazonaws\.com|supabase|sslmode=require/.test(url);
const pool = new Pool({ connectionString: url, ssl: needsSsl ? { rejectUnauthorized: false } : undefined });

try {
  await pool.query(
    `ALTER TABLE saved_searches ADD COLUMN IF NOT EXISTS country_code varchar(2) NOT NULL DEFAULT 'AE'`,
  );
  const { rows } = await pool.query(
    `SELECT country_code, count(*)::int n FROM saved_searches GROUP BY country_code`,
  );
  console.log("saved_searches.country_code ready. Distribution:", rows);
} finally {
  await pool.end();
}
