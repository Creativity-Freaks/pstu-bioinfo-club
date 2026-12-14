import { apiError, authorizeStaff } from "./_adminAuth";

export const config = { runtime: "nodejs" };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
});

export default async function handler(request: Request): Promise<Response> {
  try {
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
    const { client, role } = await authorizeStaff(request, true);
    const body = await request.json().catch(() => null);
    const membershipId = Number(body?.membershipId);
    if (!Number.isSafeInteger(membershipId) || membershipId <= 0) return json({ error: "A valid membership ID is required." }, 400);

    const { data: membership, error: membershipError } = await client
      .from("memberships")
      .select("id,email,name,application_status,membership_status,auth_user_id")
      .eq("id", membershipId)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) return json({ error: "Membership application not found." }, 404);
    if (membership.application_status !== "approved") return json({ error: "Approve the membership application before sending an account invite." }, 409);
    if (membership.auth_user_id) return json({ error: "This membership is already linked to an account." }, 409);

    const email = String(membership.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return json({ error: "The membership record does not contain a valid email address." }, 400);
    }

    const redirectTo = new URL("/member/activate", request.url).toString();
    const { data: inviteData, error: inviteError } = await client.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: { display_name: String(membership.name || "Member").slice(0, 120) },
    });
    if (inviteError || !inviteData.user) {
      return json({ error: inviteError?.message || "Could not send the member invitation." }, 409);
    }

    const { data: linked, error: linkError } = await client
      .from("memberships")
      .update({
        auth_user_id: inviteData.user.id,
        membership_status: "active",
        issued_at: new Date().toISOString(),
      })
      .eq("id", membershipId)
      .is("auth_user_id", null)
      .eq("application_status", "approved")
      .select("id")
      .maybeSingle();

    if (linkError || !linked) {
      await client.auth.admin.deleteUser(inviteData.user.id).catch(() => undefined);
      if (linkError) throw linkError;
      return json({ error: "The membership changed while the invitation was being created. No account was linked." }, 409);
    }

    return json({ ok: true, email, membershipId, role });
  } catch (error) {
    return apiError(error);
  }
}
