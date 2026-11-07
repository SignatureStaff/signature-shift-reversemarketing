// Live adapter for the Signature Staff App. Server-only: reads credentials from
// process.env inside each call. The access method is not confirmed yet, so this
// supports both a REST API with a tenant key and an MCP endpoint with a service
// login. Switching to live needs only the secrets below — nothing outside this file.
//
//   SIGNATURE_STAFF_TRANSPORT   "rest" | "mcp"
//   SIGNATURE_STAFF_BASE_URL    REST base URL (rest) — MCP defaults to https://api.insta-agency.com/mcp
//   SIGNATURE_STAFF_API_KEY     tenant key (rest) or service token (mcp)
//
// Read-only: every call goes through `call`, which refuses any operation that
// isn't in SIGNATURE_STAFF_READ_OPERATIONS before anything is sent.
import {
  assertReadOperation,
  type Page,
  type RawFoundWorker,
  type RawWorkerDetails,
  type RawShift,
  type RawTenantShift,
  type SignatureStaffAdapter,
} from "./types";
import { scrub } from "../../domain/roles";

const MCP_DEFAULT = "https://api.insta-agency.com/mcp";

function env(name: string): string | undefined {
  return typeof process !== "undefined" ? process.env[name] : undefined;
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

// ---- MCP (Streamable HTTP): initialize once, then tools/call with the session id ----

type RpcMessage = {
  id?: number | string | null;
  result?: {
    structuredContent?: unknown;
    content?: { type: string; text?: string }[];
    isError?: boolean;
  };
  error?: { code?: number; message?: string };
};

/** Server text shown on Data status: short, and never naming the old system. */
const shortText = (s: string) => scrub(s.replace(/\s+/g, " ").trim()).slice(0, 160);

/** A reply is either JSON or a server-sent event stream whose data lines carry JSON-RPC messages. */
async function readRpc(res: Response, id: number | null): Promise<RpcMessage | null> {
  const type = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (!text.trim()) return null;
  if (type.includes("text/event-stream")) {
    const messages: RpcMessage[] = [];
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      try {
        messages.push(JSON.parse(line.slice(5).trim()) as RpcMessage);
      } catch {
        /* keep-alive or partial line */
      }
    }
    return messages.find((m) => m.id === id) ?? messages.at(-1) ?? null;
  }
  try {
    return JSON.parse(text) as RpcMessage;
  } catch {
    throw new Error("The Signature Staff App sent a reply Shift Matcher can't read");
  }
}

interface McpSession {
  url: string;
  key: string;
  id: string | null;
}
let session: McpSession | null = null;
let nextId = 1;

/** Test hook: forget the MCP session. */
export function resetMcpSession() {
  session = null;
}

async function mcpPost(fetcher: Fetcher, url: string, key: string, sessionId: string | null, body: object) {
  return fetcher(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${key}`,
      ...(sessionId ? { "mcp-session-id": sessionId } : {}),
    },
    body: JSON.stringify(body),
  });
}

function statusError(status: number): Error {
  if (status === 401 || status === 403) return new Error(`The Signature Staff App didn't accept the key (${status}). Check SIGNATURE_STAFF_API_KEY.`);
  return new Error(`The Signature Staff App answered ${status}`);
}

async function mcpSession(fetcher: Fetcher, url: string, key: string): Promise<McpSession> {
  if (session && session.url === url && session.key === key) return session;
  const id = nextId++;
  const res = await mcpPost(fetcher, url, key, null, {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "shift-matcher", version: "1.0.0" } },
  });
  if (!res.ok) throw statusError(res.status);
  const sid = res.headers.get("mcp-session-id");
  const msg = await readRpc(res, id);
  if (msg?.error) throw new Error(`The Signature Staff App refused the connection: ${shortText(msg.error.message ?? "no reason given")}`);
  // Tell the server we're ready (a notification: no id, no reply expected).
  await mcpPost(fetcher, url, key, sid, { jsonrpc: "2.0", method: "notifications/initialized" }).catch(() => undefined);
  session = { url, key, id: sid };
  return session;
}

async function mcpCall<T>(fetcher: Fetcher, operation: string, args: Record<string, unknown>, key: string): Promise<T> {
  const url = env("SIGNATURE_STAFF_BASE_URL") ?? MCP_DEFAULT;
  for (let attempt = 0; attempt < 2; attempt++) {
    const s = await mcpSession(fetcher, url, key);
    const id = nextId++;
    const res = await mcpPost(fetcher, url, key, s.id, {
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name: operation, arguments: args },
    });
    // An expired session: start a new one and try once more.
    if (res.status === 404 && s.id && attempt === 0) {
      session = null;
      continue;
    }
    if (!res.ok) throw statusError(res.status);
    const msg = await readRpc(res, id);
    if (!msg) throw new Error("The Signature Staff App sent an empty reply");
    if (msg.error) throw new Error(`The Signature Staff App refused ${operation}: ${shortText(msg.error.message ?? "no reason given")}`);
    const r = msg.result;
    const text = r?.content?.find((c) => c.type === "text")?.text ?? "";
    if (r?.isError) throw new Error(`The Signature Staff App refused ${operation}: ${shortText(text || "no reason given")}`);
    if (r?.structuredContent !== undefined) return r.structuredContent as T;
    try {
      return JSON.parse(text || "null") as T;
    } catch {
      throw new Error(`The Signature Staff App sent a reply to ${operation} that Shift Matcher can't read: ${shortText(text)}`);
    }
  }
  throw new Error("The Signature Staff App session kept expiring");
}

export async function call<T>(operation: string, args: Record<string, unknown>, fetcher: Fetcher = fetch): Promise<T> {
  assertReadOperation(operation);
  const key = env("SIGNATURE_STAFF_API_KEY");
  const transport = env("SIGNATURE_STAFF_TRANSPORT") ?? "rest";
  if (!key) throw new Error("The Signature Staff App connection isn't set up yet");

  if (transport === "mcp") return mcpCall<T>(fetcher, operation, args, key);

  const base = env("SIGNATURE_STAFF_BASE_URL");
  if (!base) throw new Error("The Signature Staff App connection isn't set up yet");
  const res = await fetcher(`${base.replace(/\/$/, "")}/${operation}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`The Signature Staff App answered ${res.status}`);
  return (await res.json()) as T;
}

/** Results come back as a bare list or wrapped ({ shifts }, { workers }, { items }). */
function list<T>(body: unknown, key: string): T[] {
  if (Array.isArray(body)) return body as T[];
  const o = (body ?? {}) as Record<string, unknown>;
  const v = o[key] ?? o["items"];
  return Array.isArray(v) ? (v as T[]) : [];
}
function page<T>(body: unknown, key: string): Page<T> {
  const o = (body ?? {}) as Record<string, unknown>;
  const next = o["nextPageToken"];
  return { items: list<T>(body, key), nextPageToken: typeof next === "string" ? next : null };
}

/** Read-only operations only. This adapter never books or changes anything. */
export function createLiveSignatureAdapter(fetcher: Fetcher = fetch): SignatureStaffAdapter {
  const c = <T>(op: string, args: Record<string, unknown>) => call<T>(op, args, fetcher);
  return {
    mode: "live",
    listUnfilledShifts: async (startMs, endMs, limit) =>
      list<RawShift>(await c("listUnfilledShifts", { startDate: String(startMs), endDate: String(endMs), limit }), "shifts"),
    getSiteDetails: (siteId) => c("getSiteDetails", { siteId }),
    // Always by classification and status, never by name (name search is unreliable).
    findWorkers: async (classificationId, statuses, pageToken) =>
      page<RawFoundWorker>(
        await c("findWorkers", { classificationId, statuses, limit: 500, ...(pageToken ? { pageToken } : {}) }),
        "workers",
      ),
    listShiftsForTenant: async (startMs, endMs, statuses, pageToken) =>
      page<RawTenantShift>(
        await c("listShiftsForTenant", {
          startDate: String(startMs),
          endDate: String(endMs),
          statuses,
          limit: 500,
          ...(pageToken ? { pageToken } : {}),
        }),
        "shifts",
      ),
    recommendWorkersForUnfilledShifts: (jobIds, limitPerShift) =>
      c("recommendWorkersForUnfilledShifts", { jobIds: jobIds.slice(0, 20), limitPerShift: Math.min(limitPerShift, 25) }),
    // The reply is { worker: { phoneNumber, address, … } }; older replies were the worker itself.
    getWorkerDetails: async (workerId) => {
      const body = await c<unknown>("getWorkerDetails", { workerId });
      const o = (body ?? {}) as { worker?: RawWorkerDetails };
      return (o.worker && typeof o.worker === "object" ? o.worker : body) as RawWorkerDetails;
    },
    getWorkerOnboardingSummary: (workerId) => c("getWorkerOnboardingSummary", { workerId }),
    verifyWorkerContractStatus: async (workerId) => {
      const body = (await c<{ contractStatuses?: unknown }>("verifyWorkerContractStatus", { workerId })) ?? {};
      return { contractStatuses: Array.isArray(body.contractStatuses) ? body.contractStatuses : [] };
    },
    listClassifications: async () =>
      list<{ id: string; name: string; classificationGroupName?: string | null }>(
        await c("listClassifications", { limit: 500 }),
        "classifications",
      ),
    listWorkersMissingRequiredDocuments: async (pageToken) => {
      const body = await c<unknown>("listWorkersMissingRequiredDocuments", { limit: 500, ...(pageToken ? { pageToken } : {}) });
      const pg = page<{ workerId: string; missingRequiredTags?: string[] }>(body, "workers");
      return {
        workers: pg.items.map((w) => ({ workerId: w.workerId, missingRequiredTags: w.missingRequiredTags ?? [] })),
        nextPageToken: pg.nextPageToken ?? null,
      };
    },
  };
}
