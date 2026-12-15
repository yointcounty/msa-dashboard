import { createClient } from "npm:@supabase/supabase-js@2.112.1";

const APP_ID = "sq0idp-xBUSf-XNPO19vHeIIl4CeQ";
const CALLBACK = "https://epanlocaznmaydpnzomr.supabase.co/functions/v1/msa-square-connect";
const PORTAL = "https://msa-dashboard-pearl.vercel.app/coach";
const SCOPES = ["CUSTOMERS_READ", "INVOICES_READ", "ORDERS_READ", "PAYMENTS_READ", "ITEMS_READ", "MERCHANT_PROFILE_READ", "APPOINTMENTS_READ", "APPOINTMENTS_ALL_READ"];
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const headers = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'", "X-Content-Type-Options": "nosniff" };
function page(title: string, text: string, status = 200) {
  return new Response(`${title}\n\n${text}\n\nReturn to MSA coach portal: ${PORTAL}`, { status, headers });
}
async function rpc(action: string, payload: Record<string, unknown> = {}) {
  const { data, error } = await db.rpc("msa_square_server_connection", { p_action: action, p_payload: payload });
  if (error) throw new Error("Connection storage unavailable");
  return data;
}
Deno.serve(async (req: Request) => {
  try {
    const url = new URL(req.url);
    if (req.method === "GET" && url.searchParams.has("state")) {
      const pending = await rpc("consume_state", { state: url.searchParams.get("state") });
      if (url.searchParams.has("error")) return page("Square was not connected", "No permission was granted. Your portal and balances are unchanged.", 400);
      const code = url.searchParams.get("code");
      if (!code) return page("Authorization incomplete", "Please start the connection again.", 400);
      const response = await fetch("https://connect.squareup.com/oauth2/token", {
        method: "POST", headers: { "Content-Type": "application/json", "Square-Version": "2026-11-18" },
        body: JSON.stringify({ client_id: APP_ID, code, code_verifier: pending.verifier, redirect_uri: CALLBACK, grant_type: "authorization_code" }),
      });
      if (!response.ok) return page("Square connection could not finish", "Square did not accept this authorization. Your existing balances are unchanged. Please reconnect.", 400);
      const token = await response.json();
      if (!token.access_token || !token.refresh_token || !token.merchant_id) throw new Error("Incomplete token response");
      const scopeResponse = await fetch("https://connect.squareup.com/oauth2/token/status", { method: "POST", headers: { Authorization: `Bearer ${token.access_token}`, "Content-Type": "application/json" } });
      if (!scopeResponse.ok) throw new Error("Cannot verify granted permissions");
      const granted = await scopeResponse.json();
      if (SCOPES.some((scope) => !granted.scopes?.includes(scope))) return page("More read access is needed", "Square did not grant the required read-only permissions. No balances were changed.", 400);
      await rpc("save", { ...token, scopes: granted.scopes, connected_at: new Date().toISOString(), flow: "pkce" });
      return page("Square connected securely", "Your read-only Square connection is saved securely. Existing credits and all other portal information are unchanged. Credit synchronization will be enabled after the initial matching and cancellation checks are complete.");
    }
    return page("MSA Square connection", "This secure endpoint receives Square authorization. Start the connection from your head-coach account.", 400);
  } catch {
    // Never log authorization codes, tokens, or query parameters.
    return page("Connection needs attention", "This authorization may have expired or been used already. Your portal and existing balances are unchanged. Please start a fresh connection.", 400);
  }
});

