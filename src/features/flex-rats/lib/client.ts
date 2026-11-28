import { lookupFlexRats, type FlexLookupResult } from "../server/lookup";

/** Local dev uses the Vite API. A custom host can override the live lookup. */
export function flexRatsEndpoint(): string {
  if (import.meta.env.DEV) return "/api/flex-rats";
  const override = import.meta.env.VITE_FLEX_RATS_API?.trim();
  return override || "";
}

export async function searchFlexRats(
  wallets: readonly string[],
  signal?: AbortSignal,
): Promise<FlexLookupResult> {
  const endpoint = flexRatsEndpoint();
  if (!endpoint) return lookupFlexRats(wallets, { signal });

  const headers: Record<string, string> = { "content-type": "application/json" };
  if (!import.meta.env.DEV) {
    const anon = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
    if (anon && endpoint.includes("/functions/v1/")) {
      headers.authorization = `Bearer ${anon}`;
      headers.apikey = anon;
    }
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ wallets }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      outcome: "error",
      rats: [],
      wallets: [],
      truncated: false,
      message: "The collection search could not be reached. This is not an empty wallet.",
    };
  }

  let body: FlexLookupResult | null = null;
  try {
    body = (await response.json()) as FlexLookupResult;
  } catch {
    body = null;
  }

  if (!body || (body.outcome !== "ok" && body.outcome !== "empty" && body.outcome !== "invalid")) {
    return {
      outcome: "error",
      rats: [],
      wallets: body?.wallets ?? [],
      truncated: false,
      message: body?.message || "The collection search failed. This is not an empty wallet.",
    };
  }

  if (!response.ok && body.outcome !== "invalid") {
    return {
      outcome: "error",
      rats: [],
      wallets: body.wallets ?? [],
      truncated: false,
      message: body.message || "The collection search failed. This is not an empty wallet.",
    };
  }

  return body;
}
