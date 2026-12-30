import type { Pack } from "./verify";

export interface Point {
  n: number;
  odds: number | null;
  step: number | null;
  speed: number | null;
  slow: number | null;
  leaf: string;
  language?: string;
}

export interface Cause {
  status: "collecting" | "early" | "final";
  seen: number;
  needed: number;
  suspect: string | null;
  share: number | null;
  fit: number | null;
}

export interface State {
  id: string;
  seal: string | null;
  full: boolean;
  bank: Pack["bank"];
  replies: number;
  scored: number;
  odds: number;
  alarm_odds: number;
  alarm_at: number | null;
  cause: Cause | null;
  speed: { level: number; limit: number; slow_at: number | null } | null;
  log: { id: string; size: number; root: string; checkpoints: number; signed_by: string[] };
  waiting?: number;
  missed?: number;
  cosign_error?: string | null;
}

export interface Step {
  points: Point[];
  state: State;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, init);
  } catch {
    throw new ApiError("The server can't be reached. Check that it is running.", 0);
  }
  if (!r.ok) {
    const body = (await r.json().catch(() => null)) as { detail?: unknown } | null;
    const detail = typeof body?.detail === "string" ? body.detail : `error ${r.status}`;
    throw new ApiError(detail, r.status);
  }
  return (await r.json()) as T;
}

const post = <T>(path: string, body: unknown = {}) =>
  call<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

export const api = {
  health: () => call<{ live: boolean }>("/api/health"),
  choices: () => call<{ choices: Record<string, string> }>("/api/choices"),
  start: (sealed: boolean) => post<State>("/api/sessions", { sealed }),
  advance: (id: string, body: { replies: number; served: string; share: number; slow: number }) =>
    post<Step>(`/api/sessions/${id}/advance`, body),
  reveal: (id: string) =>
    post<{ served: string; label: string; salt: string; seal: string }>(
      `/api/sessions/${id}/reveal`,
    ),
  pack: (id: string) => call<Pack>(`/api/sessions/${id}/pack`),
  live: (token: string, after: number) => call<Step>(`/api/live?after=${after}`, bearer(token)),
  livePack: (token: string) => call<Pack>("/api/live/pack", bearer(token)),
};
