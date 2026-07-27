export const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function requireServiceRole(request: Request): Response | null {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : "";

  try {
    const payloadPart = token.split(".")[1];
    if (!payloadPart) throw new Error("Not a JWT");
    const normalized = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const payload = JSON.parse(atob(padded));
    if (payload?.role === "service_role") return null;
  } catch {
    // The Supabase gateway validates the JWT signature; this check only enforces its role.
  }

  {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }
}
