import { apiError, authorizeStaff } from "./_adminAuth";

export const config = { runtime: "nodejs" };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
});

const WRITABLE_COLUMNS: Record<string, Set<string>> = {
  courses: new Set(["id", "title", "description", "duration", "level", "modules", "image_url"]),
  events: new Set(["id", "title", "description", "date", "location", "type", "image_url", "slug", "event_type", "event_status", "starts_at", "ends_at", "registration_closes_at", "registration_open", "max_attendees", "is_published", "cover_image_url", "organizer", "speakers", "prerequisites", "certificate_enabled"]),
  team_members: new Set(["id", "name", "role", "bio", "avatar_url", "department", "image_url"]),
  gallery_items: new Set(["id", "title", "image_url", "caption"]),
  blog_posts: new Set(["id", "title", "slug", "excerpt", "content", "image_url", "author", "category"]),
  memberships: new Set(["id", "name", "email", "student_id", "department", "year", "phone", "bio", "skills", "photo_url", "application_status", "membership_status", "designation", "membership_type", "academic_session", "research_interests", "social_links", "admin_notes", "expires_at"]),
  contact_messages: new Set(["id", "name", "email", "student_id", "message"]),
  faqs: new Set(["id", "question", "answer", "sort_order"]),
  testimonials: new Set(["id", "name", "role", "content", "avatar_url", "rating"]),
  partners: new Set(["id", "name", "type", "description", "logo_url", "url", "sort_order"]),
  about_sections: new Set(["id", "section_key", "title", "content", "image_url", "sort_order"]),
};

export default async function handler(request: Request): Promise<Response> {
  try {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const { client, role } = await authorizeStaff(request);
    const body = await request.json().catch(() => null);
    const table = typeof body?.table === "string" ? body.table.trim() : "";
    const payload = body?.payload;
    const allowed = WRITABLE_COLUMNS[table];
    if (!allowed || !payload || typeof payload !== "object" || Array.isArray(payload)) {
      return json({ error: "Invalid table or payload." }, 400);
    }
    if ((table === "memberships" || table === "contact_messages") && role !== "admin") {
      return json({ error: "Only an admin can modify private member/contact records." }, 403);
    }
    const keys = Object.keys(payload);
    if (!keys.length || keys.some((key) => !allowed.has(key))) {
      return json({ error: "The payload includes unsupported fields." }, 400);
    }
    if ("id" in payload && (!Number.isSafeInteger(Number(payload.id)) || Number(payload.id) <= 0)) {
      return json({ error: "A valid record ID is required." }, 400);
    }

    const { data, error } = await client.from(table).upsert(payload).select();
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true, data });
  } catch (error) {
    return apiError(error);
  }
}
