import { SITE_URL } from "@/lib/site";

/** Never send a confirmation email pointing to loopback from a deployed environment. */
export function signupEmailRedirect(): string | null {
  try {
    const url = new URL(process.env.SUPPLIER_SIGNUP_REDIRECT_URL?.trim() || `${SITE_URL}/login`);
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    const loopback = hostname === "localhost" || hostname.endsWith(".localhost") ||
      /^127\./.test(hostname) || hostname === "[::1]" || hostname === "0.0.0.0";
    if (url.pathname !== "/login" || url.search || url.hash || url.username || url.password) return null;
    if (url.protocol === "https:" && !loopback) return url.href;
    if (process.env.NODE_ENV === "development" && loopback && url.protocol === "http:") return url.href;
  } catch { /* Reject malformed configuration before creating an Auth user. */ }
  return null;
}
