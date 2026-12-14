import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BookOpen, CalendarDays, Check, ChevronRight, CircleUserRound, Download, IdCard, LoaderCircle, LogOut, ShieldCheck, UserRound, Users } from "lucide-react";
import { toast } from "sonner";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import MemberCard from "@/components/member/MemberCard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;
type Member = {
  id: number;
  auth_user_id: string;
  name: string;
  email: string;
  student_id?: string | null;
  phone?: string | null;
  department?: string | null;
  year?: string | null;
  academic_session?: string | null;
  membership_type?: string | null;
  member_no: string;
  membership_status: string;
  application_status: string;
  designation?: string | null;
  photo_url?: string | null;
  bio?: string | null;
  skills?: string | null;
  research_interests?: string | null;
  social_links?: Record<string, string> | null;
  verification_token: string;
  issued_at?: string | null;
  expires_at?: string | null;
};
type MemberEvent = { id: number; slug: string; title: string; description?: string; date?: string; starts_at?: string; location?: string; event_type?: string; event_status?: string; registration_open?: boolean; registration_closes_at?: string; cover_image_url?: string };
type Registration = { id: string; event_id: number; registration_status: string; registered_at: string; events?: MemberEvent; event_attendance?: { attended: boolean }[] };
type Certificate = { id: string; certificate_no: string; issued_at: string; revoked_at?: string | null; verification_token: string; events?: { title: string; starts_at?: string; date?: string } };
type Notification = { id: string; title: string; message: string; notification_type: string; link?: string | null; read_at?: string | null; created_at: string };

function schemaError(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
  return ["42P01", "42703", "PGRST200", "PGRST204", "PGRST205"].includes(code);
}

function safeNextPath(value: string | null) {
  const fallback = "/member/dashboard";
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
  try {
    const target = new URL(value, window.location.origin);
    if (target.origin !== window.location.origin) return fallback;
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return fallback;
  }
}

function MemberLogin({ onSignedIn }: { onSignedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const signIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      const needsConfirmation = /confirm|not confirmed/i.test(error.message);
      setMessage(needsConfirmation ? "Please confirm your email using the invitation email, then sign in again." : error.status === 429 ? "Too many attempts. Please wait and try again." : "Invalid email or password.");
      return;
    }
    onSignedIn();
  };

  const resetPassword = async () => {
    if (!email.trim()) {
      setMessage("Enter your email address first so we can send a reset link.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/member/activate` });
    setBusy(false);
    setMessage(error ? "We could not send a reset email. Check the address and try again later." : "If the account exists, a password reset link has been sent.");
  };

  return (
    <main className="container mx-auto flex min-h-[68vh] max-w-6xl items-center px-4 py-12">
      <div className="grid w-full overflow-hidden rounded-3xl border bg-card shadow-sm md:grid-cols-[1.05fr_0.95fr]">
        <div className="flex flex-col justify-between bg-primary p-8 text-primary-foreground md:p-12">
          <div>
            <div className="mb-10 flex size-14 items-center justify-center rounded-2xl border border-primary-foreground/30 font-bold">PBC</div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] opacity-75">Member portal</p>
            <h1 className="mt-3 max-w-md text-balance text-3xl font-bold leading-tight md:text-4xl">Your club membership, events, and certificates in one place.</h1>
            <p className="mt-4 max-w-md leading-relaxed opacity-80">Sign in with the account invited after your membership application is approved.</p>
          </div>
          <div className="mt-12 flex flex-wrap gap-3 text-sm opacity-85"><span className="inline-flex items-center gap-2"><IdCard aria-hidden="true" /> Digital member card</span><span className="inline-flex items-center gap-2"><CalendarDays aria-hidden="true" /> Event history</span></div>
        </div>
        <div className="p-6 sm:p-10 md:p-12">
          <h2 className="text-2xl font-semibold">Welcome back</h2>
          <p className="mt-1 text-sm text-muted-foreground">Use your membership email to continue.</p>
          <form className="mt-8 flex flex-col gap-5" onSubmit={signIn}>
            <label className="flex flex-col gap-2 text-sm font-medium" htmlFor="member-email">Email address<Input id="member-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label className="flex flex-col gap-2 text-sm font-medium" htmlFor="member-password">Password<Input id="member-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
            <Button type="submit" size="lg" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}{busy ? "Signing in…" : "Sign in"}</Button>
            <Button type="button" variant="ghost" onClick={resetPassword} disabled={busy}>Forgot password?</Button>
          </form>
          <p className="mt-6 text-sm text-muted-foreground">Not a member yet? <Link className="font-medium text-primary underline-offset-4 hover:underline" to="/join">Apply for membership</Link></p>
        </div>
      </div>
    </main>
  );
}

function MemberActivation({ sessionPresent }: { sessionPresent: boolean }) {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) return setMessage("Use a password with at least 8 characters.");
    if (password !== confirm) return setMessage("The passwords do not match.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setMessage("The link may have expired. Request a new invitation or password reset.");
    toast.success("Password set. Your member account is ready.");
    navigate("/member", { replace: true });
  };
  return <main className="container mx-auto flex min-h-[65vh] max-w-2xl items-center px-4 py-12"><Card className="w-full"><CardHeader><CardTitle>Set your member password</CardTitle><CardDescription>Choose a secure password for your PSTU Bioinformatics Club account.</CardDescription></CardHeader><CardContent>{sessionPresent ? <form className="flex flex-col gap-4" onSubmit={savePassword}><label className="flex flex-col gap-2 text-sm font-medium" htmlFor="new-password">New password<Input id="new-password" type="password" minLength={8} autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label><label className="flex flex-col gap-2 text-sm font-medium" htmlFor="confirm-password">Confirm password<Input id="confirm-password" type="password" minLength={8} autoComplete="new-password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label>{message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}<Button disabled={busy}>{busy ? "Saving…" : "Save password"}</Button></form> : <Alert><AlertTitle>Activation link required</AlertTitle><AlertDescription>Open the invitation or password reset link from your email on this device. If it has expired, ask an administrator to send a new invitation.</AlertDescription></Alert>}</CardContent></Card></main>;
}

function MemberPortalContent({ member, section }: { member: Member; section: string }) {
  const queryClient = useQueryClient();
  const [profile, setProfile] = useState({ phone: member.phone || "", photo_url: member.photo_url || "", bio: member.bio || "", skills: member.skills || "", research_interests: member.research_interests || "", social_links: JSON.stringify(member.social_links || {}, null, 2) });
  const memberKey = ["member-profile", member.auth_user_id];
  const events = useQuery<MemberEvent[]>({
    queryKey: ["member-events"],
    enabled: member.membership_status === "active",
    queryFn: async () => {
      const { data, error } = await db.from("events").select("id,slug,title,description,date,starts_at,location,event_type,event_status,registration_open,registration_closes_at,cover_image_url,is_published").eq("is_published", true).order("starts_at", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data || [];
    },
  });
  const eventHistory = useQuery<Registration[]>({
    queryKey: ["member-registrations", member.id],
    enabled: member.membership_status === "active",
    queryFn: async () => {
      const { data, error } = await db.from("event_registrations").select("id,event_id,registration_status,registered_at,events(id,slug,title,date,starts_at,location),event_attendance(attended)").eq("membership_id", member.id).order("registered_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });
  const certificates = useQuery<Certificate[]>({
    queryKey: ["member-certificates", member.id],
    enabled: member.membership_status === "active",
    queryFn: async () => {
      const { data, error } = await db.from("member_certificates").select("id,certificate_no,issued_at,revoked_at,verification_token,events(title,starts_at,date)").eq("membership_id", member.id).is("revoked_at", null).order("issued_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });
  const notifications = useQuery<Notification[]>({
    queryKey: ["member-notifications", member.id],
    enabled: member.membership_status === "active",
    queryFn: async () => {
      const { data, error } = await db.from("member_notifications").select("id,title,message,notification_type,link,read_at,created_at").eq("membership_id", member.id).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data || [];
    },
  });
  const saveProfile = useMutation({
    mutationFn: async () => {
      let socialLinks: Record<string, string>;
      try { socialLinks = JSON.parse(profile.social_links || "{}"); } catch { throw new Error("Social links must be valid JSON."); }
      if (!socialLinks || Array.isArray(socialLinks) || typeof socialLinks !== "object" || Object.keys(socialLinks).length > 10 || Object.entries(socialLinks).some(([key, value]) => key.length > 40 || typeof value !== "string" || value.length > 300)) {
        throw new Error("Social links must be an object with at most 10 short text links.");
      }
      const photoUrl = profile.photo_url.trim().slice(0, 2000);
      if (photoUrl && !/^https?:\/\//i.test(photoUrl)) throw new Error("Profile photo must use an http or https URL.");
      const { data, error } = await db.from("memberships").update({
        photo_url: photoUrl || null,
        phone: profile.phone.trim().slice(0, 40),
        bio: profile.bio.trim().slice(0, 1200),
        skills: profile.skills.trim().slice(0, 600),
        research_interests: profile.research_interests.trim().slice(0, 600),
        social_links: socialLinks,
      }).eq("id", member.id).select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Profile was not saved. Confirm your membership is active.");
    },
    onSuccess: () => {
      toast.success("Profile updated.");
      queryClient.invalidateQueries({ queryKey: memberKey });
    },
    onError: (error: Error) => toast.error(error.message || "Could not update profile."),
  });
  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await db.from("member_notifications").update({ read_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Notification was not updated.");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["member-notifications", member.id] }),
    onError: () => toast.error("Could not update notification."),
  });
  const register = useMutation({
    mutationFn: async (eventId: number) => {
      const { data, error } = await db.rpc("register_member_event", { p_event_id: eventId });
      if (error) throw error;
      if (!data) throw new Error("The registration could not be confirmed.");
    },
    onSuccess: () => {
      toast.success("Event registration saved.");
      queryClient.invalidateQueries({ queryKey: ["member-registrations", member.id] });
      queryClient.invalidateQueries({ queryKey: ["member-notifications", member.id] });
    },
    onError: (error: Error) => toast.error(error.message || "Could not register for this event."),
  });
  const cancelRegistration = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await db.from("event_registrations").update({ registration_status: "cancelled", cancelled_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Registration could not be cancelled. Check that it is still upcoming.");
    },
    onSuccess: () => {
      toast.success("Registration cancelled.");
      queryClient.invalidateQueries({ queryKey: ["member-registrations", member.id] });
    },
    onError: (error: Error) => toast.error(error.message || "Could not cancel registration."),
  });
  const activeEventIds = useMemo(() => new Set((eventHistory.data || []).filter((item) => item.registration_status !== "cancelled").map((item) => item.event_id)), [eventHistory.data]);
  const nav = [
    { id: "overview", label: "Overview", icon: CircleUserRound },
    { id: "profile", label: "Profile", icon: UserRound },
    { id: "card", label: "Membership card", icon: IdCard },
    { id: "events", label: "Events", icon: CalendarDays },
    { id: "certificates", label: "Certificates", icon: ShieldCheck },
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "settings", label: "Settings", icon: BookOpen },
  ];
  const unreadCount = (notifications.data || []).filter((item) => !item.read_at).length;

  if (member.membership_status !== "active") {
    return <main className="container mx-auto max-w-4xl px-4 py-12"><Alert><AlertTitle>Membership {member.membership_status}</AlertTitle><AlertDescription>Your account is linked, but member portal features are available only while your membership is active. Contact the club administrator if you think this is incorrect.</AlertDescription></Alert></main>;
  }

  const printCertificate = (certificate: Certificate) => {
    const eventName = certificate.events?.title || "PSTU Bioinformatics Club Event";
    const date = certificate.events?.starts_at || certificate.events?.date || certificate.issued_at;
    const verifyUrl = `${window.location.origin}/member/certificates/verify/${certificate.verification_token}`;
    const popup = window.open("", "_blank", "width=900,height=700");
    if (!popup) return toast.error("Allow pop-ups to print your certificate.");
    popup.opener = null;
    popup.document.write(`<!doctype html><html><head><title>Certificate ${certificate.certificate_no}</title><style>body{font-family:Arial,sans-serif;padding:48px;color:#132b3a}main{border:10px double #174b69;padding:64px;text-align:center;min-height:500px;display:flex;flex-direction:column;justify-content:center}h1{font-size:42px;color:#174b69}p{line-height:1.6}.number{font-family:monospace;margin-top:36px}a{color:#174b69} @media print{body{padding:0}}</style></head><body><main><p>PSTU BIOINFORMATICS CLUB</p><h1>Certificate of Participation</h1><p>This certifies that <strong>${escapeHtml(member.name)}</strong> successfully participated in <strong>${escapeHtml(eventName)}</strong>.</p><p>Issued ${new Date(date).toLocaleDateString()}</p><p class="number">Certificate ${escapeHtml(certificate.certificate_no)}</p><a href="${verifyUrl}">Verify certificate</a></main><script>window.onload=()=>window.print()</script></body></html>`);
    popup.document.close();
  };

  return (
    <main className="container mx-auto max-w-7xl px-4 py-8 md:py-12">
      <div className="mb-8 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Member portal</p><h1 className="mt-2 text-balance text-3xl font-bold md:text-4xl">Hello, {member.name.split(" ")[0]}</h1><p className="mt-2 text-muted-foreground">Your membership, events, and learning activity.</p></div>
        <div className="flex items-center gap-3"><Badge variant="secondary">{member.membership_status}</Badge><span className="font-mono text-sm text-muted-foreground">{member.member_no}</span></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="h-fit rounded-2xl border bg-card p-3" aria-label="Member navigation">
          <nav className="flex gap-2 overflow-x-auto lg:flex-col">
            {nav.map(({ id, label, icon: Icon }) => <Link key={id} to={id === "overview" ? "/member/dashboard" : id === "card" ? "/member/membership-card" : `/member/${id}`} aria-current={section === id ? "page" : undefined} className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${section === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}><Icon aria-hidden="true" />{label}{id === "notifications" && unreadCount > 0 && <Badge className="ml-auto" variant="secondary">{unreadCount}</Badge>}</Link>)}
          </nav>
        </aside>
        <div className="min-w-0 space-y-6">
          {section === "card" ? <Card><CardContent className="p-5 sm:p-8"><MemberCard member={member} /></CardContent></Card> : null}
          {section === "profile" ? <Card><CardHeader><CardTitle>Profile details</CardTitle><CardDescription>Verified academic identity is maintained by the club. You can update your contact and research profile.</CardDescription></CardHeader><CardContent><form className="grid gap-4 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); saveProfile.mutate(); }}>
            <label className="flex flex-col gap-2 text-sm font-medium">Full name<Input value={member.name} disabled /></label><label className="flex flex-col gap-2 text-sm font-medium">Email<Input value={member.email} disabled /></label><label className="flex flex-col gap-2 text-sm font-medium">Phone<Input value={profile.phone} maxLength={40} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} /></label><label className="flex flex-col gap-2 text-sm font-medium">Profile photo URL<Input type="url" value={profile.photo_url} onChange={(event) => setProfile({ ...profile, photo_url: event.target.value })} placeholder="https://…" /></label><label className="flex flex-col gap-2 text-sm font-medium">Department<Input value={member.department || ""} disabled /></label><label className="flex flex-col gap-2 text-sm font-medium md:col-span-2">Biography<Textarea rows={3} maxLength={1200} value={profile.bio} onChange={(event) => setProfile({ ...profile, bio: event.target.value })} /></label><label className="flex flex-col gap-2 text-sm font-medium">Skills<Textarea rows={3} maxLength={600} value={profile.skills} onChange={(event) => setProfile({ ...profile, skills: event.target.value })} /></label><label className="flex flex-col gap-2 text-sm font-medium">Research interests<Textarea rows={3} maxLength={600} value={profile.research_interests} onChange={(event) => setProfile({ ...profile, research_interests: event.target.value })} /></label><label className="flex flex-col gap-2 text-sm font-medium md:col-span-2">Social links (JSON object)<Textarea rows={3} value={profile.social_links} onChange={(event) => setProfile({ ...profile, social_links: event.target.value })} placeholder='{"linkedin":"https://…"}' /></label><div className="md:col-span-2"><Button type="submit" disabled={saveProfile.isPending}>{saveProfile.isPending ? "Saving…" : "Save profile"}</Button></div>
          </form></CardContent></Card> : null}
          {(section === "overview" || section === "") && <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><SummaryCard icon={IdCard} label="Membership" value={member.membership_type || "Club member"} detail={member.designation || member.department || "PSTU"} /><SummaryCard icon={CalendarDays} label="Event registrations" value={String(eventHistory.data?.filter((item) => item.registration_status !== "cancelled").length || 0)} detail="Your registered events" /><SummaryCard icon={ShieldCheck} label="Certificates" value={String(certificates.data?.length || 0)} detail="Issued to your account" /><SummaryCard icon={Bell} label="Notifications" value={String(unreadCount)} detail="Unread updates" /></div>
            <Card><CardHeader className="flex flex-row items-center justify-between gap-3"><div><CardTitle>Membership status</CardTitle><CardDescription>Your verified club membership</CardDescription></div><Badge>{member.membership_status}</Badge></CardHeader><CardContent className="grid gap-4 sm:grid-cols-3"><div><p className="text-xs uppercase tracking-wide text-muted-foreground">Member ID</p><p className="mt-1 font-mono font-semibold">{member.member_no}</p></div><div><p className="text-xs uppercase tracking-wide text-muted-foreground">Academic session</p><p className="mt-1 font-medium">{member.academic_session || "—"}</p></div><div><p className="text-xs uppercase tracking-wide text-muted-foreground">Valid through</p><p className="mt-1 font-medium">{member.expires_at ? new Date(member.expires_at).toLocaleDateString() : "No expiry set"}</p></div><Link to="/member/membership-card" className="inline-flex items-center gap-1 text-sm font-medium text-primary">View digital card <ChevronRight aria-hidden="true" /></Link></CardContent></Card>
            <Card><CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Upcoming events</CardTitle><CardDescription>Events open to active members</CardDescription></div><Link className="text-sm font-medium text-primary" to="/member/events">Browse events</Link></CardHeader><CardContent><EventList events={events.data || []} registrations={activeEventIds} onRegister={(id) => register.mutate(id)} busy={register.isPending} /></CardContent></Card>
            <Card><CardHeader><CardTitle>Latest notifications</CardTitle></CardHeader><CardContent><NotificationList items={(notifications.data || []).slice(0, 4)} onRead={(id) => markRead.mutate(id)} /></CardContent></Card>
          </>}
          {section === "events" && <Card><CardHeader><CardTitle>Events and history</CardTitle><CardDescription>Register for events, view your booking status, and review past participation.</CardDescription></CardHeader><CardContent className="space-y-8"><div><h2 className="mb-3 font-semibold">Available events</h2><EventList events={events.data || []} registrations={activeEventIds} onRegister={(id) => register.mutate(id)} busy={register.isPending} /></div><div><h2 className="mb-3 font-semibold">Registration history</h2>{eventHistory.isLoading ? <p role="status">Loading event history…</p> : eventHistory.error ? <SetupNotice /> : eventHistory.data?.length ? <div className="divide-y divide-border">{eventHistory.data.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{item.events?.title || "Event"}</p><p className="text-sm text-muted-foreground">{item.events?.date || (item.events?.starts_at ? new Date(item.events.starts_at).toLocaleDateString() : "Date to be announced")}</p></div><div className="flex items-center gap-2"><Badge variant="outline">{item.registration_status}</Badge>{item.event_attendance?.some((attendance) => attendance.attended) && <Badge variant="secondary">Attended</Badge>}{["registered", "waitlisted"].includes(item.registration_status) && (!item.events?.starts_at || new Date(item.events.starts_at).getTime() > Date.now()) && <Button size="sm" variant="outline" onClick={() => cancelRegistration.mutate(item.id)} disabled={cancelRegistration.isPending}>Cancel registration</Button>}</div></div>)}</div> : <p className="text-sm text-muted-foreground">You have no registrations yet.</p>}</div></CardContent></Card>}
          {section === "certificates" && <Card><CardHeader><CardTitle>Certificate center</CardTitle><CardDescription>Certificates issued by authorized club administrators.</CardDescription></CardHeader><CardContent>{certificates.isLoading ? <p role="status">Loading certificates…</p> : certificates.error ? <SetupNotice /> : certificates.data?.length ? <div className="grid gap-4 md:grid-cols-2">{certificates.data.map((certificate) => <article key={certificate.id} className="rounded-xl border p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{certificate.events?.title || "Event certificate"}</p><p className="mt-1 text-sm text-muted-foreground">Issued {new Date(certificate.issued_at).toLocaleDateString()}</p><p className="mt-2 font-mono text-xs">{certificate.certificate_no}</p></div><ShieldCheck className="text-primary" aria-hidden="true" /></div><Button className="mt-4" variant="outline" onClick={() => printCertificate(certificate)}><Download aria-hidden="true" /> Print / save PDF</Button><Link className="ml-4 text-sm text-primary underline-offset-4 hover:underline" to={`/member/certificates/verify/${certificate.verification_token}`}>Verify</Link></article>)}</div> : <p className="text-sm text-muted-foreground">Certificates issued to you will appear here.</p>}</CardContent></Card>}
          {section === "notifications" && <Card><CardHeader><CardTitle>Notifications</CardTitle><CardDescription>Membership, event, attendance, and certificate updates.</CardDescription></CardHeader><CardContent>{notifications.isLoading ? <p role="status">Loading notifications…</p> : notifications.error ? <SetupNotice /> : <NotificationList items={notifications.data || []} onRead={(id) => markRead.mutate(id)} />}</CardContent></Card>}
          {section === "settings" && <Card><CardHeader><CardTitle>Account settings</CardTitle><CardDescription>Manage your secure member session.</CardDescription></CardHeader><CardContent className="flex flex-col items-start gap-4"><p className="text-sm text-muted-foreground">Signed in as {member.email}. Password reset links are sent to this address.</p><Button variant="outline" onClick={async () => { const { error } = await supabase.auth.resetPasswordForEmail(member.email, { redirectTo: `${window.location.origin}/member/activate` }); if (error) toast.error("Could not send a reset email. Try again later."); else toast.success("If this account exists, a password reset email was sent."); }}>Send password reset email</Button><Button variant="destructive" onClick={async () => { const { error } = await supabase.auth.signOut(); if (error) { toast.error("Could not sign out. Please try again."); return; } queryClient.setQueryData(["member-session"], null); window.location.assign("/member"); }}><LogOut aria-hidden="true" /> Sign out</Button></CardContent></Card>}
          {events.error && <SetupNotice />}
        </div>
      </div>
    </main>
  );
}

function SummaryCard({ icon: Icon, label, value, detail }: { icon: typeof IdCard; label: string; value: string; detail: string }) {
  return <Card><CardContent className="flex items-start gap-4 p-5"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Icon aria-hidden="true" /></div><div className="min-w-0"><p className="text-sm text-muted-foreground">{label}</p><p className="truncate text-xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></div></CardContent></Card>;
}

function EventList({ events, registrations, onRegister, busy }: { events: MemberEvent[]; registrations: Set<number>; onRegister: (id: number) => void; busy: boolean }) {
  if (!events.length) return <p className="text-sm text-muted-foreground">No published events are available yet.</p>;
  return <div className="grid gap-4 md:grid-cols-2">{events.map((event) => <article key={event.id} className="overflow-hidden rounded-xl border">{event.cover_image_url && <img src={event.cover_image_url} alt="" className="h-40 w-full object-cover" />}<div className="p-4"><div className="flex items-center justify-between gap-2"><Badge variant="outline">{event.event_type || "Club event"}</Badge>{registrations.has(event.id) && <Badge variant="secondary">Registered</Badge>}</div><h3 className="mt-3 font-semibold">{event.title}</h3><p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{event.description || "Event information will be shared soon."}</p><p className="mt-3 text-sm text-muted-foreground">{event.starts_at ? new Date(event.starts_at).toLocaleString() : event.date || "Date to be announced"}{event.location ? ` · ${event.location}` : ""}</p><div className="mt-4 flex flex-wrap gap-2"><Link className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium" to={`/events/${event.slug || `event-${event.id}`}`}>Event details</Link>{event.registration_open && !["registration_closed", "completed", "cancelled"].includes(event.event_status || "") && (!event.registration_closes_at || new Date(event.registration_closes_at).getTime() > Date.now()) && !registrations.has(event.id) && <Button size="sm" disabled={busy} onClick={() => onRegister(event.id)}>{busy ? "Registering…" : "Register"}</Button>}</div></div></article>)}</div>;
}

function NotificationList({ items, onRead }: { items: Notification[]; onRead: (id: string) => void }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">You’re all caught up.</p>;
  return <div className="divide-y divide-border">{items.map((item) => <article key={item.id} className={`flex items-start justify-between gap-4 py-4 ${item.read_at ? "" : "bg-muted/20"}`}><div><p className="font-medium">{item.title}</p><p className="mt-1 text-sm text-muted-foreground">{item.message}</p><time className="mt-2 block text-xs text-muted-foreground" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>{item.link?.startsWith("/") && !item.link.startsWith("//") && <Link className="mt-2 inline-block text-sm text-primary underline-offset-4 hover:underline" to={item.link}>Open update</Link>}</div>{!item.read_at && <Button size="sm" variant="ghost" aria-label={`Mark ${item.title} as read`} onClick={() => onRead(item.id)}><Check aria-hidden="true" /></Button>}</article>)}</div>;
}

function SetupNotice() {
  return <Alert><AlertTitle>Member and event database setup is required.</AlertTitle><AlertDescription>Review <code>supabase/member-event-setup.sql</code> and apply it manually in Supabase to enable member and event data.</AlertDescription></Alert>;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character] || character);
}

export function MemberActivationPage() {
  const [sessionPresent, setSessionPresent] = useState(false);
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) setSessionPresent(Boolean(data.session)); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => setSessionPresent(Boolean(session)));
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);
  return <><Navigation /><MemberActivation sessionPresent={sessionPresent} /><Footer /></>;
}

export default function MemberPortalPage() {
  const { section: routeSection } = useParams<{ section?: string }>();
  const rawSection = routeSection || "overview";
  const section = rawSection === "dashboard" ? "overview" : rawSection === "membership-card" ? "card" : rawSection;
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const session = useQuery({
    queryKey: ["member-session"],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      return data.session;
    },
    staleTime: 60_000,
  });
  useEffect(() => {
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      queryClient.setQueryData(["member-session"], nextSession);
      queryClient.invalidateQueries({ queryKey: ["member-profile"] });
      queryClient.invalidateQueries({ queryKey: ["member-registrations"] });
    });
    return () => listener.subscription.unsubscribe();
  }, [queryClient]);
  const profile = useQuery<Member | null>({
    queryKey: ["member-profile", session.data?.user.id],
    enabled: Boolean(session.data?.user.id),
    queryFn: async () => {
      const { data, error } = await db.from("memberships").select("id,auth_user_id,name,email,student_id,phone,department,year,academic_session,membership_type,member_no,membership_status,application_status,designation,photo_url,bio,skills,research_interests,social_links,verification_token,issued_at,expires_at").eq("auth_user_id", session.data!.user.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    retry: false,
  });
  useEffect(() => {
    if (!session.data || profile.isLoading || profile.isError || !profile.data) return;
    const isEligible = profile.data.application_status === "approved" && profile.data.membership_status === "active";
    if (!isEligible) return;
    const requestedNext = searchParams.get("next");
    if (requestedNext || rawSection === "login") {
      navigate(safeNextPath(requestedNext), { replace: true });
    }
  }, [navigate, profile.data, profile.isError, profile.isLoading, rawSection, searchParams, session.data]);

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("Could not sign out. Please try again.");
      return;
    }
    queryClient.setQueryData(["member-session"], null);
    navigate("/member", { replace: true });
  };
  return <><Navigation />{session.isLoading ? <main className="container mx-auto flex min-h-[60vh] items-center justify-center px-4"><p role="status" className="flex items-center gap-2 text-muted-foreground"><LoaderCircle className="animate-spin" aria-hidden="true" />Checking your session…</p></main> : !session.data ? <MemberLogin onSignedIn={() => queryClient.invalidateQueries({ queryKey: ["member-session"] })} /> : profile.isLoading ? <main className="container mx-auto flex min-h-[60vh] items-center justify-center px-4"><p role="status">Loading member profile…</p></main> : profile.error ? <main className="container mx-auto max-w-4xl px-4 py-12"><SetupNotice /><Button className="mt-4" variant="outline" onClick={signOut}>Sign out</Button></main> : !profile.data ? <main className="container mx-auto max-w-4xl px-4 py-12"><Alert><AlertTitle>Account not linked</AlertTitle><AlertDescription>This account is not linked to an approved club membership. Sign out and use the email from your invitation, or contact an administrator.</AlertDescription></Alert><Button className="mt-4" variant="outline" onClick={signOut}>Sign out</Button></main> : profile.data.application_status !== "approved" ? <main className="container mx-auto max-w-4xl px-4 py-12"><Alert><AlertTitle>Application pending</AlertTitle><AlertDescription>Your portal access will be enabled after the club reviews your membership application.</AlertDescription></Alert></main> : <MemberPortalContent member={profile.data} section={section} />}<Footer /></>;
}
