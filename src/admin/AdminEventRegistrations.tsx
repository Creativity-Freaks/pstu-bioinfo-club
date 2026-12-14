import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Clock3, LoaderCircle, ShieldCheck, UserRoundCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";

 type Registration = {
  id: string;
  event_id: number;
  membership_id: number;
  registration_status: "registered" | "waitlisted" | "cancelled" | "rejected";
  registered_at: string;
  event_title: string;
  event_date: string | null;
  event_location: string | null;
  member_name: string;
  member_no: string;
  attended: boolean;
  checked_in_at: string | null;
  certificate_no: string | null;
  certificate_revoked_at: string | null;
  certificate_enabled: boolean;
};

const db = supabase as any;
const registrationsKey = ["admin", "event-registrations"];

async function loadRegistrations(): Promise<Registration[]> {
  const { data, error } = await db.rpc("admin_event_registration_roster");
  if (error) throw error;
  return data || [];
}

export default function AdminEventRegistrations() {
  const queryClient = useQueryClient();
  const registrations = useQuery({ queryKey: registrationsKey, queryFn: loadRegistrations, staleTime: 30_000 });
  const checkIn = useMutation({
    mutationFn: async ({ registration, attended }: { registration: Registration; attended: boolean }) => {
      const { data, error } = await db.rpc("set_event_attendance", {
        p_registration_id: registration.id,
        p_attended: attended,
      });
      if (error) throw error;
      if (!data?.length) throw new Error("Attendance was not updated. Check your role and registration state.");
    },
    onSuccess: () => {
      toast.success("Attendance updated.");
      queryClient.invalidateQueries({ queryKey: registrationsKey });
    },
    onError: (error: Error) => toast.error(error.message || "Could not update attendance."),
  });
  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Registration["registration_status"] }) => {
      const { data, error } = await db.from("event_registrations").update({
        registration_status: status,
        cancelled_at: status === "cancelled" ? new Date().toISOString() : null,
      }).eq("id", id).select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Registration was not updated. Check your role and registration state.");
    },
    onSuccess: () => {
      toast.success("Registration status updated.");
      queryClient.invalidateQueries({ queryKey: registrationsKey });
    },
    onError: (error: Error) => toast.error(error.message || "Could not update registration."),
  });
  const issueCertificate = useMutation({
    mutationFn: async (registration: Registration) => {
      if (!registration.attended) throw new Error("Record attendance before issuing a certificate.");
      if (!registration.certificate_enabled) throw new Error("Certificates are disabled for this event.");
      const { data, error } = await db.rpc("issue_event_certificate", { p_registration_id: registration.id });
      if (error) throw error;
      if (!data?.length) throw new Error("The certificate could not be issued.");
      return data[0] as { certificate_no: string };
    },
    onSuccess: (certificate) => {
      toast.success(`Certificate ${certificate.certificate_no} is available to the member.`);
      queryClient.invalidateQueries({ queryKey: registrationsKey });
    },
    onError: (error: Error) => toast.error(error.message || "Could not issue certificate."),
  });

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2"><CalendarDays aria-hidden="true" /> Event registrations</CardTitle>
          <CardDescription>Review event-specific rosters, record attendance, and issue verified certificates.</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => registrations.refetch()} disabled={registrations.isFetching}>
          {registrations.isFetching ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : "Refresh"}
        </Button>
      </CardHeader>
      <CardContent>
        {registrations.isLoading ? (
          <p role="status" className="py-8 text-center text-muted-foreground">Loading registrations…</p>
        ) : registrations.error ? (
          <div role="alert" className="rounded-lg border border-border bg-muted/40 p-5">
            <p className="font-medium">Event system database setup is required.</p>
            <p className="mt-1 text-sm text-muted-foreground">Review and apply <code>supabase/member-event-setup.sql</code> manually in your Supabase project, then refresh this panel.</p>
          </div>
        ) : registrations.data?.length ? (
          <div className="divide-y divide-border">
            {registrations.data.map((registration) => {
              const attended = registration.attended;
              const isCertificateRevoked = Boolean(registration.certificate_no && registration.certificate_revoked_at);
              const hasCertificate = Boolean(registration.certificate_no && !isCertificateRevoked);
              return (
                <article key={registration.id} className="flex flex-col gap-4 py-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{registration.member_name || "Member"}</h3>
                      <Badge variant={registration.registration_status === "registered" ? "secondary" : "outline"}>{registration.registration_status}</Badge>
                      {attended && <Badge><Check aria-hidden="true" /> Attended</Badge>}
                    </div>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">{registration.member_no || "No member number"}</p>
                    <p className="mt-2 text-sm"><span className="font-medium">{registration.event_title || "Event"}</span>{registration.event_date ? ` · ${registration.event_date}` : ""}{registration.event_location ? ` · ${registration.event_location}` : ""}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {registration.registration_status === "waitlisted" && <Button size="sm" variant="outline" onClick={() => updateStatus.mutate({ id: registration.id, status: "registered" })} disabled={updateStatus.isPending}>Confirm seat</Button>}
                    {registration.registration_status === "registered" && <Button size="sm" variant={attended ? "outline" : "default"} onClick={() => checkIn.mutate({ registration, attended: !attended })} disabled={checkIn.isPending}><UserRoundCheck aria-hidden="true" /> {attended ? "Undo check-in" : "Check in"}</Button>}
                    {registration.registration_status === "registered" && attended && registration.certificate_enabled && !isCertificateRevoked && <Button size="sm" variant="outline" onClick={() => issueCertificate.mutate(registration)} disabled={issueCertificate.isPending || hasCertificate}><ShieldCheck aria-hidden="true" /> {hasCertificate ? "Certificate issued" : "Issue certificate"}</Button>}
                    {isCertificateRevoked && <Badge variant="destructive">Certificate revoked</Badge>}
                    {registration.registration_status !== "cancelled" && registration.registration_status !== "rejected" && <Button size="sm" variant="outline" onClick={() => updateStatus.mutate({ id: registration.id, status: "cancelled" })} disabled={updateStatus.isPending}><Clock3 aria-hidden="true" /> Cancel</Button>}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="py-8 text-center text-muted-foreground">No event registrations yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
