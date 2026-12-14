import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import Navigation from "@/components/Navigation";
import FloatingActions from "@/components/FloatingActions";
import Footer from "@/components/Footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useSupabaseList } from "@/hooks/useSupabaseList";
import { CalendarDays, MapPin, Users } from "lucide-react";

type EventItem = Record<string, any>;
type EventFilter = "all" | "upcoming" | "past";

function eventDate(event: EventItem) {
  const value = event.starts_at || event.date;
  if (!value) return "Date to be announced";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: event.starts_at ? "short" : undefined });
}

const EventsPage = () => {
  const [filter, setFilter] = useState<EventFilter>("all");
  const { data = [], isLoading, error, refetch } = useSupabaseList<EventItem>("events", { orderBy: "id", ascending: false, limit: 100 });
  const now = Date.now();
  const publishedEvents = data.filter((event) => event.is_published !== false);
  const upcomingEvents = publishedEvents.filter((event) => {
    if (event.event_status === "cancelled") return false;
    const start = event.starts_at ? new Date(event.starts_at).getTime() : event.date ? new Date(event.date).getTime() : Number.NaN;
    return !Number.isFinite(start) || start >= now;
  });
  const pastEvents = publishedEvents.filter((event) => {
    const start = event.starts_at ? new Date(event.starts_at).getTime() : event.date ? new Date(event.date).getTime() : Number.NaN;
    return event.event_status === "completed" || (Number.isFinite(start) && start < now);
  });
  const displayed = useMemo(() => filter === "upcoming" ? upcomingEvents : filter === "past" ? pastEvents : publishedEvents, [filter, data]);
  const workshopCount = publishedEvents.filter((event) => ["workshop", "training"].includes(String(event.event_type || event.type || "").toLowerCase())).length;

  return (
    <div className="min-h-screen">
      <Navigation />
      <FloatingActions />
      <main>
        <section className="border-b bg-primary text-primary-foreground">
          <div className="container mx-auto max-w-7xl px-4 pb-14 pt-32 md:pb-20">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] opacity-75">PSTU Bioinformatics Club</p>
            <div className="mt-5 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl"><h1 className="text-balance text-4xl font-bold leading-tight md:text-6xl">Events for curious minds and practical science.</h1><p className="mt-5 max-w-xl leading-relaxed opacity-80">Explore club workshops, seminars, research talks, and hands-on events. Event details and registration status are managed by the club.</p></div>
              <div className="grid grid-cols-2 gap-3 sm:min-w-72"><Metric label="Published events" value={publishedEvents.length} /><Metric label="Upcoming" value={upcomingEvents.length} /><Metric label="Workshops & training" value={workshopCount} /><Metric label="Past events" value={pastEvents.length} /></div>
            </div>
          </div>
        </section>
        <section className="container mx-auto max-w-7xl px-4 py-12 md:py-16">
          <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Club calendar</p><h2 className="mt-2 text-2xl font-bold md:text-3xl">Events and activities</h2><p className="mt-2 text-muted-foreground">Choose an event to view its program and registration details.</p></div>
            <div className="flex flex-wrap gap-2" aria-label="Filter events">
              {(["all", "upcoming", "past"] as EventFilter[]).map((item) => <Button key={item} variant={filter === item ? "default" : "outline"} size="sm" onClick={() => setFilter(item)} aria-pressed={filter === item}>{item === "all" ? "All events" : item === "upcoming" ? "Upcoming" : "Past events"}</Button>)}
            </div>
          </div>
          {error ? <Card><CardContent className="p-8 text-center"><p className="font-semibold">Events could not be loaded.</p><p className="mt-2 text-sm text-muted-foreground">Check Supabase table access, then reload.</p><Button className="mt-4" variant="outline" onClick={() => refetch()}>Retry</Button></CardContent></Card> : isLoading ? <p role="status" className="py-16 text-center text-muted-foreground">Loading events…</p> : displayed.length === 0 ? <Card><CardContent className="p-10 text-center"><p className="font-semibold">No {filter === "all" ? "published" : filter} events available yet.</p><p className="mt-2 text-sm text-muted-foreground">New events will appear here when published by the club.</p></CardContent></Card> : <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{displayed.map((event) => {
            const slug = event.slug || `event-${event.id}`;
            const category = event.event_type || event.type || "Club event";
            const registrationOpen = Boolean(event.registration_open) && event.event_status !== "cancelled" && event.event_status !== "completed";
            return <Card key={event.id} className="overflow-hidden transition-shadow hover:shadow-md">{event.cover_image_url || event.image_url ? <img src={event.cover_image_url || event.image_url} alt="" className="h-48 w-full object-cover" /> : <div aria-hidden="true" className="flex h-36 items-end bg-gradient-to-br from-primary to-secondary p-5 text-primary-foreground"><CalendarDays className="size-9 opacity-80" /></div>}<CardContent className="flex h-full flex-col p-5"><div className="flex flex-wrap items-center justify-between gap-2"><Badge variant="outline">{category}</Badge><Badge variant={registrationOpen ? "secondary" : "outline"}>{registrationOpen ? "Registration open" : event.event_status || "Details"}</Badge></div><h3 className="mt-4 text-xl font-semibold">{event.title}</h3><p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{event.description || "Open the event page for more information."}</p><div className="mt-5 flex flex-col gap-2 text-sm text-muted-foreground"><p className="flex items-center gap-2"><CalendarDays aria-hidden="true" />{eventDate(event)}</p>{event.location && <p className="flex items-center gap-2"><MapPin aria-hidden="true" />{event.location}</p>}{event.max_attendees && <p className="flex items-center gap-2"><Users aria-hidden="true" />Capacity {event.max_attendees}</p>}</div><div className="mt-auto flex flex-wrap gap-2 pt-5"><Button variant="outline" asChild><Link to={`/events/${slug}`}>Details</Link></Button>{registrationOpen && <Button asChild><Link to={`/event/register/${event.id}`}>Register</Link></Button>}</div></CardContent></Card>;
          })}</div>}
        </section>
      </main>
      <Footer />
    </div>
  );
};

function Metric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl border border-primary-foreground/20 bg-primary-foreground/10 p-4"><p className="text-2xl font-bold">{value}</p><p className="mt-1 text-xs text-primary-foreground/75">{label}</p></div>;
}

export default EventsPage;
