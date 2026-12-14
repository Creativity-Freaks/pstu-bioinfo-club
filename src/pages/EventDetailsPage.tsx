import { useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Clock3, MapPin, Users } from "lucide-react";
import { toast } from "sonner";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";

const db = supabase as any;
type EventRecord = { id: number; slug: string; title: string; description?: string; date?: string; starts_at?: string; ends_at?: string; location?: string; event_type?: string; registration_open: boolean; registration_closes_at?: string; max_attendees?: number | null; cover_image_url?: string; organizer?: string; speakers?: { name?: string; role?: string; bio?: string }[]; prerequisites?: string; certificate_enabled?: boolean; is_published: boolean };

export function EventDetailsPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const event = useQuery<EventRecord | null>({
    queryKey: ["public-event", slug],
    queryFn: async () => {
      let query = db.from("events").select("id,slug,title,description,date,starts_at,ends_at,location,event_type,registration_open,registration_closes_at,max_attendees,cover_image_url,organizer,speakers,prerequisites,certificate_enabled,is_published").eq("slug", slug).eq("is_published", true).maybeSingle();
      let result = await query;
      if (result.error && /^event-\d+$/.test(slug)) {
        result = await db.from("events").select("id,slug,title,description,date,starts_at,ends_at,location,event_type,registration_open,registration_closes_at,max_attendees,cover_image_url,organizer,speakers,prerequisites,certificate_enabled,is_published").eq("id", Number(slug.slice(6))).eq("is_published", true).maybeSingle();
      }
      if (result.error) throw result.error;
      return result.data;
    },
  });
  return <><Navigation /><main className="container mx-auto max-w-5xl px-4 py-10 md:py-16"><Link className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground" to="/events"><ArrowLeft aria-hidden="true" /> All events</Link>{event.isLoading ? <p role="status" className="py-20 text-center">Loading event…</p> : event.error ? <SetupNotice /> : !event.data ? <Alert><AlertTitle>Event not found</AlertTitle><AlertDescription>This event may be unpublished or the link is no longer valid.</AlertDescription></Alert> : <article className="overflow-hidden rounded-3xl border bg-card">{event.data.cover_image_url && <img src={event.data.cover_image_url} alt="" className="max-h-[420px] w-full object-cover" />}<div className="grid gap-8 p-6 md:grid-cols-[minmax(0,1fr)_280px] md:p-10"><div><Badge variant="outline">{event.data.event_type || "PSTU Bioinformatics Club event"}</Badge><h1 className="mt-4 text-balance text-3xl font-bold md:text-5xl">{event.data.title}</h1><p className="mt-5 whitespace-pre-line leading-relaxed text-muted-foreground">{event.data.description || "More details will be announced soon."}</p>{event.data.prerequisites && <div className="mt-8"><h2 className="font-semibold">Who should attend</h2><p className="mt-2 whitespace-pre-line text-muted-foreground">{event.data.prerequisites}</p></div>}{event.data.speakers?.length ? <div className="mt-8"><h2 className="font-semibold">Speakers</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">{event.data.speakers.map((speaker, index) => <div key={`${speaker.name}-${index}`} className="rounded-xl border p-4"><p className="font-medium">{speaker.name || "Speaker"}</p>{speaker.role && <p className="text-sm text-muted-foreground">{speaker.role}</p>}{speaker.bio && <p className="mt-2 text-sm text-muted-foreground">{speaker.bio}</p>}</div>)}</div></div> : null}</div><aside className="h-fit rounded-2xl bg-muted/50 p-5"><h2 className="font-semibold">Event details</h2><div className="mt-4 flex flex-col gap-4 text-sm">{(event.data.starts_at || event.data.date) && <p className="flex gap-3"><CalendarDays aria-hidden="true" /><span>{event.data.starts_at ? new Date(event.data.starts_at).toLocaleString() : event.data.date}{event.data.ends_at ? ` – ${new Date(event.data.ends_at).toLocaleString()}` : ""}</span></p>}{event.data.location && <p className="flex gap-3"><MapPin aria-hidden="true" /><span>{event.data.location}</span></p>}{event.data.registration_closes_at && <p className="flex gap-3"><Clock3 aria-hidden="true" /><span>Register by {new Date(event.data.registration_closes_at).toLocaleString()}</span></p>}{event.data.max_attendees && <p className="flex gap-3"><Users aria-hidden="true" /><span>Limited to {event.data.max_attendees} participants</span></p>}</div>{event.data.registration_open ? <Button className="mt-6 w-full" asChild><Link to={`/event/register/${event.data.id}`}>Register for event</Link></Button> : <Button className="mt-6 w-full" disabled>Registration closed</Button>}{event.data.certificate_enabled && <p className="mt-3 text-xs text-muted-foreground">Certificates are available to eligible attendees after the event.</p>}</aside></div></article>}</main><Footer /></>;
}

export function EventRegistrationPage() {
  const { eventId = "" } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const validId = /^\d+$/.test(eventId) && Number(eventId) > 0;
  const session = useQuery({ queryKey: ["member-session"], queryFn: async () => (await supabase.auth.getSession()).data.session, staleTime: 60_000 });
  const member = useQuery({
    queryKey: ["member-registration-profile", session.data?.user.id],
    enabled: Boolean(session.data?.user.id),
    queryFn: async () => {
      const { data, error } = await db.from("memberships").select("id,name,email,membership_status,application_status").eq("auth_user_id", session.data!.user.id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const event = useQuery<EventRecord | null>({
    queryKey: ["registration-event", eventId],
    enabled: validId,
    queryFn: async () => {
      const { data, error } = await db.from("events").select("id,slug,title,description,date,starts_at,location,event_type,registration_open,registration_closes_at,is_published").eq("id", Number(eventId)).eq("is_published", true).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const registration = useMutation({
    mutationFn: async () => {
      if (member.data?.membership_status !== "active" || member.data?.application_status !== "approved") throw new Error("An active, approved member account is required.");
      const { error } = await db.rpc("register_member_event", { p_event_id: Number(eventId) });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("You’re registered for this event.");
      queryClient.invalidateQueries({ queryKey: ["member-registrations"] });
      navigate("/member/events", { replace: true });
    },
    onError: (error: Error) => toast.error(error.message || "Registration could not be completed."),
  });
  const returnTo = useMemo(() => `/event/register/${eventId}`, [eventId]);
  const deadlinePassed = Boolean(event.data?.registration_closes_at && new Date(event.data.registration_closes_at).getTime() <= Date.now());
  return <><Navigation /><main className="container mx-auto max-w-3xl px-4 py-12"><Card><CardHeader><CardTitle>Event registration</CardTitle><CardDescription>Registration is linked to your approved club membership.</CardDescription></CardHeader><CardContent className="space-y-5">{!validId ? <Alert><AlertTitle>Invalid event link</AlertTitle></Alert> : event.isLoading || session.isLoading ? <p role="status">Loading event details…</p> : event.error ? <SetupNotice /> : !event.data ? <Alert><AlertTitle>Event not found</AlertTitle></Alert> : <><div className="rounded-xl bg-muted/50 p-4"><p className="font-semibold">{event.data.title}</p><p className="mt-1 text-sm text-muted-foreground">{event.data.starts_at ? new Date(event.data.starts_at).toLocaleString() : event.data.date || "Date to be announced"}{event.data.location ? ` · ${event.data.location}` : ""}</p></div>{!session.data ? <Alert><AlertTitle>Member sign-in required</AlertTitle><AlertDescription><Link className="font-medium text-primary underline" to={`/member?next=${encodeURIComponent(returnTo)}`}>Sign in to your member account</Link> to reserve a place.</AlertDescription></Alert> : member.isLoading ? <p role="status">Checking membership…</p> : member.error ? <SetupNotice /> : member.data?.membership_status !== "active" || member.data?.application_status !== "approved" ? <Alert><AlertTitle>Active membership required</AlertTitle><AlertDescription>Only approved, active members can register for this event. Contact the club administrator if this is unexpected.</AlertDescription></Alert> : !event.data.registration_open || deadlinePassed ? <Alert><AlertTitle>Registration is closed</AlertTitle><AlertDescription>This event is no longer accepting registrations.</AlertDescription></Alert> : <><p className="text-sm text-muted-foreground">Registering as <strong>{member.data.name}</strong> ({member.data.email}). One active registration is allowed per event; if capacity is full, you will be added to the waitlist.</p><Button className="w-full sm:w-auto" onClick={() => registration.mutate()} disabled={registration.isPending}>{registration.isPending ? "Submitting…" : "Confirm registration"}</Button></>}</>}<Button variant="ghost" asChild><Link to={event.data ? `/events/${event.data.slug || `event-${event.data.id}`}` : "/events"}>Back to event</Link></Button></CardContent></Card></main><Footer /></>;
}

export function MemberVerificationPage() {
  const { token = "" } = useParams<{ token: string }>();
  const verify = useQuery({
    queryKey: ["public-member-verification", token],
    enabled: /^[0-9a-f-]{36}$/i.test(token),
    queryFn: async () => {
      const { data, error } = await db.rpc("verify_member_public", { p_token: token });
      if (error) throw error;
      return Array.isArray(data) ? data[0] || null : data;
    },
  });
  return <><Navigation /><main className="container mx-auto max-w-2xl px-4 py-14"><Card><CardHeader><CardTitle>Membership verification</CardTitle><CardDescription>Public verification shows only membership information approved for display.</CardDescription></CardHeader><CardContent>{verify.isLoading ? <p role="status">Checking membership…</p> : verify.error ? <SetupNotice /> : verify.data ? <div className="space-y-4"><Badge variant={verify.data.membership_status === "active" ? "default" : "outline"}>{verify.data.membership_status}</Badge><h1 className="text-2xl font-bold">{verify.data.name}</h1><dl className="grid grid-cols-2 gap-4 text-sm"><div><dt className="text-muted-foreground">Member ID</dt><dd className="font-mono">{verify.data.member_no}</dd></div><div><dt className="text-muted-foreground">Department</dt><dd>{verify.data.department || "PSTU"}</dd></div><div><dt className="text-muted-foreground">Designation</dt><dd>{verify.data.designation || "Member"}</dd></div><div><dt className="text-muted-foreground">Membership type</dt><dd>{verify.data.membership_type || "—"}</dd></div></dl><p className="text-xs text-muted-foreground">No private email, phone number, or student ID is disclosed.</p></div> : <Alert><AlertTitle>Invalid verification link</AlertTitle><AlertDescription>No matching membership was found.</AlertDescription></Alert>}</CardContent></Card></main><Footer /></>;
}

export function CertificateVerificationPage() {
  const { token = "" } = useParams<{ token: string }>();
  const verify = useQuery({
    queryKey: ["public-certificate-verification", token],
    enabled: /^[0-9a-f-]{36}$/i.test(token),
    queryFn: async () => {
      const { data, error } = await db.rpc("verify_certificate_public", { p_token: token });
      if (error) throw error;
      return Array.isArray(data) ? data[0] || null : data;
    },
  });
  return <><Navigation /><main className="container mx-auto max-w-2xl px-4 py-14"><Card><CardHeader><CardTitle>Certificate verification</CardTitle><CardDescription>Confirm whether a certificate was issued by the club.</CardDescription></CardHeader><CardContent>{verify.isLoading ? <p role="status">Checking certificate…</p> : verify.error ? <SetupNotice /> : verify.data ? <div className="space-y-3"><Badge variant={verify.data.is_valid ? "default" : "outline"}>{verify.data.is_valid ? "Valid certificate" : "Not valid"}</Badge><h1 className="text-2xl font-bold">{verify.data.member_name}</h1><p>{verify.data.event_title}</p><p className="font-mono text-sm">{verify.data.certificate_no}</p><p className="text-sm text-muted-foreground">Member ID: {verify.data.member_no} · Issued {new Date(verify.data.issued_at).toLocaleDateString()}</p></div> : <Alert><AlertTitle>Certificate not found</AlertTitle><AlertDescription>This verification link is invalid or the certificate was not issued.</AlertDescription></Alert>}</CardContent></Card></main><Footer /></>;
}

function SetupNotice() {
  return <Alert><AlertTitle>Member and event database setup is required.</AlertTitle><AlertDescription>Review and run <code>supabase/member-event-setup.sql</code> in your Supabase project, then refresh this page.</AlertDescription></Alert>;
}
