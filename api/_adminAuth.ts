import { createClient, type User } from "@supabase/supabase-js";

export function createServiceClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Supabase server credentials are not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function authorizeStaff(request: Request, adminOnly = false): Promise<{ client: ReturnType<typeof createServiceClient>; user: User; role: "admin" | "moderator" }> {
  const client = createServiceClient();
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.match(/^Bearer\s+([\w.-]+)$/i)?.[1];
  if (!token) throw Object.assign(new Error("Authentication required."), { status: 401 });

  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw Object.assign(new Error("Authentication required."), { status: 401 });

  const email = String(data.user.email || "").trim().toLowerCase();
  const configuredAdminEmail = String(process.env.ADMIN_EMAIL || process.env.VITE_ADMIN_EMAIL || "").trim().toLowerCase();
  const emailIsAdmin = Boolean(configuredAdminEmail && email === configuredAdminEmail);
  const appRole = data.user.app_metadata?.role;
  const role = appRole === "admin" || emailIsAdmin ? "admin" : appRole === "moderator" ? "moderator" : null;
  if (!role || (adminOnly && role !== "admin")) {
    throw Object.assign(new Error("Staff access required."), { status: 403 });
  }

  return { client, user: data.user, role };
}

export function apiError(error: unknown) {
  const status = typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status?: number }).status)
    : 500;
  const message = error instanceof Error ? error.message : "Unexpected server error.";
  return new Response(JSON.stringify({ error: message }), {
    status: Number.isInteger(status) && status >= 400 && status < 600 ? status : 500,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
