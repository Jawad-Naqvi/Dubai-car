import type { Market } from "@/lib/market";

/**
 * Per-market wording + client-side checks for the seller identity document
 * (Emirates ID in the UAE, PAN card in India) and the dealer business document
 * (trade license / GST certificate). Shared by the become-seller, verify-identity
 * and identity-documents forms so the three can't drift apart.
 *
 * The submitted FIELD NAMES stay `emiratesIdNumber` / `emiratesIdFrontUrl` /
 * `emiratesIdBackUrl` / `tradeLicense` — only what the user reads changes.
 * UAE strings are byte-for-byte what the forms showed before.
 */
export interface IdDocCopy {
  isUAE: boolean;
  /** "Emirates ID" / "PAN card". */
  label: string;
  /** Whether a back-side scan is collected. */
  twoSided: boolean;
  numberPlaceholder: string;
  numberInputMode: "numeric" | "text";
  /** "Trade license" / "GST certificate". */
  businessLabel: string;
  /** Lower-cased business doc for mid-sentence use ("trade license"). */
  businessLabelLower: string;
  businessNumberLabel: string;
  businessNumberPlaceholder: string;
  businessDocUploadLabel: string;
}

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/i;

export function idDocCopy(market: Market): IdDocCopy {
  const isUAE = market.code === "AE";
  const business = market.businessDocLabel;
  // Keep acronyms ("GST") intact when lower-casing for running text.
  const businessLower = business
    .split(" ")
    .map((w) => (w === w.toUpperCase() ? w : w.toLowerCase()))
    .join(" ");
  return {
    isUAE,
    label: market.idDoc.label,
    twoSided: market.idDoc.twoSided,
    numberPlaceholder: isUAE ? "784-XXXX-XXXXXXX-X" : market.idDoc.placeholder,
    numberInputMode: isUAE ? "numeric" : "text",
    businessLabel: business,
    businessLabelLower: businessLower,
    businessNumberLabel: isUAE ? "Trade license #" : `${business} number`,
    businessNumberPlaceholder: isUAE ? "e.g. DED-123456" : "e.g. 22ABCDE1234F1Z5",
    businessDocUploadLabel: isUAE ? "Trade license document" : business,
  };
}

/**
 * Client-side format check for the ID number. Returns an error message, or
 * null when acceptable. The UAE form never enforced a digit pattern client-side
 * (the server normalises it), so UAE only requires a non-empty value; India
 * checks the PAN shape (5 letters, 4 digits, 1 letter).
 */
export function idNumberError(market: Market, value: string): string | null {
  const v = value.trim();
  if (!v) return `${market.idDoc.label} number is required.`;
  if (market.code === "IN" && !PAN_RE.test(v.replace(/\s+/g, ""))) {
    return `Enter a valid ${market.idDoc.label} number (e.g. ${market.idDoc.placeholder}).`;
  }
  return null;
}

/**
 * The back-side URL to submit. Markets with a single-sided document don't
 * collect a back scan, but the API still requires `emiratesIdBackUrl` to be
 * non-empty — so the front scan is sent for both until the server schema
 * becomes market-aware.
 */
export function backUrlToSubmit(market: Market, front: string, back: string): string {
  return market.idDoc.twoSided ? back : back || front;
}
