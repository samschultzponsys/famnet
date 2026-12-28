export class ApiError extends Error {
  status: number; code?: string; wait?: number;
  constructor(status: number, body: { error?: string; code?: string; wait?: number }) { super(body.error || 'Something went wrong.'); this.status = status; this.code = body.code; this.wait = body.wait; }
}
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response;
  const raw = body instanceof FormData;
  try { r = await fetch(`/api/${path}`, { method, headers: body !== undefined && !raw ? { 'content-type': 'application/json' } : {}, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }); }
  catch { throw new ApiError(0, { error: "FamNet can't be reached right now." }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, j);
  return j;
}
