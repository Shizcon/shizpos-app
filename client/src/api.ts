// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `./actions` and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";
import { currentAuth } from "./supabase";

/** Fetch wrapper that attaches the signed-in user's Supabase access token
 * as an Authorization header when a Supabase session exists on this
 * device. A standalone backend can verify this token and resolve the
 * caller's role server-side before dispatching any action. In the Muse
 * preview the header is simply ignored by the runtime, and calls without
 * a Supabase session behave exactly as before. */
const fetchWithAuth = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  let headers = init?.headers;
  try {
    const auth = await currentAuth();
    if (auth?.accessToken) {
      const merged = new Headers(headers);
      merged.set("Authorization", `Bearer ${auth.accessToken}`);
      headers = merged;
    }
  } catch {
    // No Supabase session — send the request without the header.
  }
  return fetch(input, { ...init, headers });
};

export const api = createActionClient<typeof Actions>({ fetch: fetchWithAuth as typeof fetch });

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "@hatch/space-sdk/client".
export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
