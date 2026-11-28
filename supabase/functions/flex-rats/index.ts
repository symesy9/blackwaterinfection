import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { lookupFlexRats } from "../../../src/features/flex-rats/server/lookup.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Cache-Control": "no-store",
};

const hits = new Map<string, number[]>();

function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 12) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ outcome: "error", message: "POST only." }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (limited(ip)) {
    return new Response(
      JSON.stringify({
        outcome: "error",
        rats: [],
        wallets: [],
        truncated: false,
        message: "Too many searches. Wait a minute and try again.",
      }),
      { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  let wallets: string[] = [];
  try {
    const body = await req.json();
    wallets = Array.isArray(body?.wallets) ? body.wallets.filter((value: unknown) => typeof value === "string") : [];
  } catch {
    wallets = [];
  }

  const result = await lookupFlexRats(wallets, {
    alchemyKey: Deno.env.get("ALCHEMY_API_KEY") ?? "",
    rpcUrl: Deno.env.get("ETHEREUM_RPC_URL") ?? "",
  });
  const status = result.outcome === "invalid" ? 400 : result.outcome === "error" ? 502 : 200;
  return new Response(JSON.stringify(result), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
