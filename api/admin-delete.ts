import { apiError, authorizeStaff } from "./_adminAuth";

export const config = { runtime: "nodejs" };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
});

const DELETABLE_TABLES = new Set([
  "courses", "events", "team_members", "gallery_items", "blog_posts",
  "memberships", "contact_messages", "faqs", "testimonials", "partners", "about_sections",
]);

export default async function handler(request: Request): Promise<Response> {
  try {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const { client, role } = await authorizeStaff(request);
    const body = await request.json().catch(() => null);
    const table = typeof body?.table === "string" ? body.table.trim() : "";
    const id = Number(body?.id);
    if (!DELETABLE_TABLES.has(table) || !Number.isSafeInteger(id) || id <= 0) {
      return json({ error: "Invalid table or record ID." }, 400);
    }
    if ((table === "memberships" || table === "contact_messages") && role !== "admin") {
      return json({ error: "Only an admin can remove private member/contact records." }, 403);
    }
    const { error } = await client.from(table).delete().eq("id", id);
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true, id });
  } catch (error) {
    return apiError(error);
  }
}
