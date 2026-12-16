import "server-only";
import { log } from "@/lib/log";
import nodemailer, { type Transporter } from "nodemailer";
import { getMarket } from "@/lib/market";

/**
 * Email adapter — supports two providers, chosen by which env vars are set:
 *
 *  1. Resend (HTTP API) — set RESEND_API_KEY. Simplest once you own a domain
 *     and verify it in Resend. `from` must be on the verified domain.
 *  2. SMTP (nodemailer) — set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS,
 *     SMTP_SECURE. Works with any provider (Google Workspace, M365, Zoho,
 *     Amazon SES SMTP, Mailgun, a VPS postfix, …).
 *
 * Shared:
 *   SMTP_FROM / LEADS_FROM_EMAIL   From header for UAE mail, e.g. "DXB Motors <leads@dxbmotors.ae>"
 *   SMTP_FROM_IN                   From header for India mail, e.g. "Motors India <leads@motorsindia.in>"
 *                                  (any market: SMTP_FROM_<CODE>). An India email never falls back
 *                                  to the UAE sender — without SMTP_FROM_IN it uses the India brand
 *                                  name and support mailbox from src/lib/market.ts.
 *
 * Resend is preferred when both are set. When neither is configured it logs to
 * the server console so lead/alert flows stay observable in dev.
 */
/**
 * True only for a real value — treats blanks and obvious placeholders
 * (e.g. "re_xxxxx", "your-key", "changeme") as unset, so a stubbed .env
 * doesn't make a provider look configured and then fail at send time.
 */
export function envSet(v?: string): boolean {
  return Boolean(v && v.trim() && !/x{3,}|your[-_]|changeme|placeholder/i.test(v));
}

export function isEmailEnabled(): boolean {
  return Boolean(
    envSet(process.env.RESEND_API_KEY) ||
      (envSet(process.env.SMTP_HOST) && envSet(process.env.SMTP_USER)),
  );
}

async function sendViaResend(opts: {
  to: string;
  subject: string;
  body: string;
  replyTo?: string;
  countryCode?: string;
}): Promise<boolean> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress(opts.countryCode),
        to: [opts.to],
        subject: opts.subject,
        text: opts.body,
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
      }),
    });
    if (!res.ok) {
      log.error("email.resend_failed", { status: res.status });
      return false;
    }
    return true;
  } catch (e) {
    log.error("email.resend_error", { err: e });
    return false;
  }
}

/** From header for a market's mail. Each market sends under its own brand. */
export function fromAddress(countryCode?: string): string {
  const market = getMarket(countryCode);
  if (market.code !== "AE") {
    const own = process.env[`SMTP_FROM_${market.code}`];
    return envSet(own) ? own! : `${market.brandName} <${market.supportEmail}>`;
  }
  return (
    process.env.SMTP_FROM ||
    process.env.LEADS_FROM_EMAIL ||
    "DXB Motors <leads@dxbmotors.ae>"
  );
}

let cachedTransport: Transporter | null = null;
function transport(): Transporter {
  if (cachedTransport) return cachedTransport;
  const port = Number(process.env.SMTP_PORT ?? 587);
  cachedTransport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    // Implicit TLS on 465; STARTTLS (upgraded) on 587/25.
    secure: process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE === "true"
      : port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return cachedTransport;
}

/**
 * Send a transactional email over SMTP. No-ops with a console log when SMTP is
 * unconfigured or there's no recipient. Returns true if an email was dispatched.
 */
export async function sendEmail(opts: {
  to?: string;
  subject: string;
  body: string;
  replyTo?: string;
  label?: string;
  /** Market the email belongs to — picks the sender brand. Defaults to UAE. */
  countryCode?: string;
}): Promise<boolean> {
  const to = opts.to || process.env.LEADS_NOTIFY_EMAIL;
  if (!isEmailEnabled() || !to) {
    console.log(
      `📧 [${opts.label ?? "email"}] → ${to ?? "(no recipient configured)"} | ${opts.subject}\n${opts.body}`,
    );
    return false;
  }
  // Prefer Resend when configured, else fall back to SMTP.
  if (envSet(process.env.RESEND_API_KEY)) {
    return sendViaResend({
      to,
      subject: opts.subject,
      body: opts.body,
      replyTo: opts.replyTo,
      countryCode: opts.countryCode,
    });
  }
  try {
    await transport().sendMail({
      from: fromAddress(opts.countryCode),
      to,
      subject: opts.subject,
      text: opts.body,
      ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
    });
    return true;
  } catch (e) {
    log.error("email.smtp_failed", { err: e });
    return false;
  }
}

/** New-lead notification to the dealer/seller. */
export async function sendLeadNotification(opts: {
  to?: string;
  subject: string;
  body: string;
  /** Buyer's email so the dealer can reply straight to them. */
  replyTo?: string;
  countryCode?: string;
}): Promise<void> {
  await sendEmail({ ...opts, label: "lead notification" });
}
