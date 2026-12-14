import Navigation from "@/components/Navigation";
import FloatingActions from "@/components/FloatingActions";
import Footer from "@/components/Footer";
// AdminNavbar is rendered at the app root in admin/main.tsx
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ElementType } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, Images, FileText, IdCard, LayoutDashboard, LockKeyhole, Mail, ShieldCheck, Users, UserCog } from "lucide-react";
import { AdminProfileDialog, AdminUsersPanel } from "@/admin/AdminManagement";
import AdminEventRegistrations from "@/admin/AdminEventRegistrations";

type Entity = "dashboard" | "courses" | "events" | "team_members" | "gallery_items" | "blog_posts" | "memberships" | "contact_messages" | "faqs" | "testimonials" | "partners" | "about_sections" | "users";

type Row = { id?: number } & Record<string, unknown>;

const AdminPage = () => {
  const isAdminPath = typeof window !== "undefined" && window.location.pathname.startsWith("/admin");
  const [active, setActive] = useState<Entity>(isAdminPath ? "dashboard" : "courses");
  const [rows, setRows] = useState<Row[]>([]);
  const [form, setForm] = useState<Row>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isAuthed, setIsAuthed] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const configuredAdminEmail = (import.meta.env.VITE_ADMIN_EMAIL || "bioinformaticsclubpstu@gmail.com").trim().toLowerCase();
  const [authEmail, setAuthEmail] = useState(configuredAdminEmail);
  const [authPassword, setAuthPassword] = useState("");
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [sessionRole, setSessionRole] = useState<"admin" | "moderator" | null>(null);
  const [counts, setCounts] = useState<Record<Entity, number | null>>({
    dashboard: null,
    courses: null,
    events: null,
    team_members: null,
    gallery_items: null,
    blog_posts: null,
    memberships: null,
    contact_messages: null,
    faqs: null,
    testimonials: null,
    partners: null,
    about_sections: null,
    users: null,
  });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [invitingId, setInvitingId] = useState<number | null>(null);

  const REQUEST_TIMEOUT_MS = 15_000;

  useEffect(() => {
    const openProfile = () => setProfileOpen(true);
    window.addEventListener("admin:edit-profile", openProfile);
    return () => window.removeEventListener("admin:edit-profile", openProfile);
  }, []);

  const GALLERY_FILE_INPUT_ID = "admin-gallery-image-file";
  const BLOG_FILE_INPUT_ID = "admin-blog-image-file";

  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const pendingImageObjectUrlRef = useRef<string>("");

  const clearPendingImage = useCallback(() => {
    setPendingImageFile(null);
    if (pendingImageObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(pendingImageObjectUrlRef.current);
      } catch {
        // ignore
      }
      pendingImageObjectUrlRef.current = "";
    }
  }, []);

  const selectPendingImage = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      setErrorMsg(null);
      clearPendingImage();
      setPendingImageFile(file);
      if (typeof URL !== "undefined") {
        const objectUrl = URL.createObjectURL(file);
        pendingImageObjectUrlRef.current = objectUrl;
        setImagePreviewUrl(objectUrl);
      }
    },
    [clearPendingImage]
  );

  const uploadImageForEntity = useCallback(
    async (entity: Entity, file: File) => {
      if (!file) throw new Error("No file selected");
      if (!isAuthorized) throw new Error("Admin access is restricted. Please sign in.");
      if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
        throw new Error("Supabase environment variables are missing. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
      }

      const isGallery = entity === "gallery_items";
      const api = isGallery ? "/api/gallery-upload-url" : "/api/blog-upload-url";
      const defaultBucket = isGallery ? "gallery" : "blog";

      const uploadUrlController = new AbortController();
      const uploadUrlTimeout = window.setTimeout(() => uploadUrlController.abort(), REQUEST_TIMEOUT_MS);
      const res = await fetch(api, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${(await supabase.auth.getSession()).data.session?.access_token || ""}` },
        body: JSON.stringify({ filename: file.name, contentType: file.type || "application/octet-stream" }),
        signal: uploadUrlController.signal,
      });
      window.clearTimeout(uploadUrlTimeout);
      if (!res.ok) {
        const t = await res.text().catch(() => "");
        throw new Error(t || "Failed to create signed upload URL");
      }

      const body = (await res.json().catch(() => ({}))) as { path?: string; token?: string; bucket?: string };
      const path = typeof body.path === "string" ? body.path : "";
      const token = typeof body.token === "string" ? body.token : "";
      const bucketName = typeof body.bucket === "string" && body.bucket ? body.bucket : defaultBucket;
      if (!path || !token) throw new Error("Invalid signed upload response");

      const uploadPromise = supabase.storage.from(bucketName).uploadToSignedUrl(path, token, file);
      const uploadTimeoutPromise = new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new Error("Upload timed out. Please try again.")), REQUEST_TIMEOUT_MS)
      );
      const { error: upErr } = await Promise.race([uploadPromise, uploadTimeoutPromise]);
      if (upErr) throw upErr;

      const { data: pub } = await supabase.storage.from(bucketName).getPublicUrl(path);
      const publicUrl = pub?.publicUrl ? String(pub.publicUrl) : "";

      return {
        bucket: bucketName,
        path,
        storedValue: publicUrl || path,
        publicUrl,
      };
    },
    [isAuthorized]
  );

const slugify = (value: string) => {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
};

const formatDatetimeLocal = (value: unknown) => {
  if (typeof value !== "string" || !value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 16);
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
};

  const preparePayload = (entity: Entity, input: Row): Row => {
    const payload: Row = { ...input };

    // Avoid writing server-managed columns
    delete payload.created_at;

    // Normalize empty strings for optional fields
    const nullIfBlank = (v: unknown) => {
      if (typeof v !== "string") return v;
      const t = v.trim();
      return t === "" ? null : t;
    };

    if (entity === "blog_posts") {
      payload["slug"] = nullIfBlank(payload["slug"]);
      payload["excerpt"] = nullIfBlank(payload["excerpt"]);
      payload["content"] = nullIfBlank(payload["content"]);
      payload["image_url"] = nullIfBlank(payload["image_url"]);
      payload["author"] = nullIfBlank(payload["author"]);
      payload["category"] = nullIfBlank(payload["category"]);
      if (typeof payload.title === "string") payload.title = payload.title.trim();
    }

    if (entity === "courses") {
      if (typeof payload.title === "string") payload.title = payload.title.trim();
      const raw = payload.modules;
      if (raw === "" || raw === null || typeof raw === "undefined") {
        payload.modules = null;
      } else if (typeof raw === "string") {
        const n = Number(raw);
        payload.modules = Number.isFinite(n) ? n : raw;
      }
    }

    if (entity === "events") {
      if (typeof payload.title === "string") payload.title = payload.title.trim();
      if (!payload.slug && payload.title) payload.slug = slugify(String(payload.title));
      if (typeof payload.speakers === "string") {
        try { payload.speakers = JSON.parse(payload.speakers); } catch { throw new Error("Speakers must be valid JSON (for example: [{\\\"name\\\":\\\"Name\\\",\\\"role\\\":\\\"Speaker\\\"}])."); }
      }
      if (payload.max_attendees === "" || payload.max_attendees == null) payload.max_attendees = null;
      else if (payload.max_attendees !== undefined) payload.max_attendees = Number(payload.max_attendees);
      for (const key of ["registration_open", "certificate_enabled", "is_published"]) {
        if (typeof payload[key] === "string") payload[key] = payload[key] === "true";
      }
    }
    if (entity === "memberships" && typeof payload.social_links === "string") {
      try { payload.social_links = JSON.parse(payload.social_links); } catch { throw new Error("Social links must be valid JSON."); }
    }
    if (entity === "team_members") {
      if (typeof payload.name === "string") payload.name = payload.name.trim();
    }

    return payload;
  };

  const parseApiError = async (res: Response) => {
    const text = await res.text();
    try {
      const j = JSON.parse(text);
      if (j && typeof j === "object") {
        const msg = (j.error && String(j.error)) || (j.message && String(j.message));
        if (msg) return msg;
      }
    } catch {
      // ignore
    }
    // Likely HTML (Vite dev server or SPA fallback)
    if (text.trim().startsWith("<!DOCTYPE") || text.trim().startsWith("<html")) {
      return "API route returned HTML (likely a rewrite). In production, ensure /api/* routes are not rewritten to index.html and SUPABASE_SERVICE_ROLE_KEY is set.";
    }
    return text || `Request failed (${res.status})`;
  };

  const columnsByEntity: Record<Entity, string[]> = {
    dashboard: [],
    courses: ["title", "description", "duration", "level", "modules"],
    events: ["title", "slug", "event_type", "event_status", "description", "starts_at", "ends_at", "date", "location", "organizer", "speakers", "prerequisites", "registration_closes_at", "registration_open", "max_attendees", "certificate_enabled", "is_published", "cover_image_url"],
    team_members: ["name", "role", "bio", "avatar_url"],
    gallery_items: ["title", "image_url", "caption"],
    blog_posts: ["title", "slug", "author", "category", "image_url", "excerpt", "content"],
    memberships: ["name", "email", "student_id", "department", "year", "phone", "bio", "skills", "photo_url", "academic_session", "membership_type", "designation", "application_status", "membership_status", "research_interests", "social_links", "admin_notes", "expires_at"],
    contact_messages: ["name", "email", "student_id", "message"],
    faqs: ["question", "answer", "sort_order"],
  testimonials: ["name", "role", "content", "avatar_url", "rating"],
  partners: ["name", "type", "description", "logo_url", "url"],
    about_sections: ["section_key", "title", "content", "image_url", "sort_order"],
    users: [],
  };

  const loadRows = useCallback(async () => {
    // Gate all admin data behind authorized session
    if (!isAuthorized) {
      setErrorMsg("Admin access is restricted. Please sign in with the club email.");
      setRows([]);
      return;
    }

    if ((active === "memberships" || active === "contact_messages") && sessionRole !== "admin") {
      setRows([]);
      setErrorMsg("This section is restricted to administrators.");
      return;
    }

    // 'dashboard' is a UI-only section, not a database table
  if (active === "dashboard" || active === "users") {
    setErrorMsg(null);
      setRows([]);
      return;
    }

    if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
      setErrorMsg("Supabase environment variables are missing. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
      return;
    }
    setErrorMsg(null);
    setLoading(true);

    let finished = false;
    const timeout = window.setTimeout(() => {
      if (finished) return;
      setLoading(false);
      setErrorMsg(
        "Request timed out. If this keeps happening in production, check Supabase project status (not paused) and verify Vercel env vars for VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY."
      );
    }, REQUEST_TIMEOUT_MS);

    try {
      const { data, error } = await supabase.from(active).select("*").order("id", { ascending: false });
      finished = true;
      window.clearTimeout(timeout);
      setLoading(false);
      if (error) {
        const status = (error as unknown as { status?: number }).status;
        if (status === 503) {
          setErrorMsg("Supabase is temporarily unavailable (503). Please wait a moment and try again.");
        } else {
          setErrorMsg(error.message);
        }
        return;
      }
      setRows((data as Row[]) || []);
    } catch (e) {
      finished = true;
      window.clearTimeout(timeout);
      setLoading(false);
      const msg = e instanceof Error ? e.message : String(e);
      setErrorMsg(msg);
    }
  }, [active, isAuthorized, sessionRole]);

  // Image upload is deferred until Create/Update.

  // Image upload is deferred until Create/Update.

  const loadCounts = useCallback(
    async (mode: "all" | "active" = "active") => {
      if (!isAuthorized) return;
      if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) return;

      const all: Entity[] = ["courses", "events", "team_members", "gallery_items", "blog_posts", "memberships", "contact_messages", "faqs", "testimonials", "partners", "about_sections"];
      const entities: Entity[] =
        mode === "all" ? all : active === "dashboard" ? [] : [active];

      if (!entities.length) return;

      const results = await Promise.all(
        entities.map(async (e) => {
          const { count, error } = await supabase.from(e).select("*", { count: "exact", head: true });
          if (error) return { e, count: null };
          return { e, count: typeof count === "number" ? count : null };
        })
      );

      setCounts((prev) => {
        const next: Record<Entity, number | null> = { ...prev };
        results.forEach(({ e, count }) => {
          next[e] = count;
        });
        return next;
      });
    },
    [isAuthorized, active]
  );

  useEffect(() => {
  if ((active === "users" || active === "memberships" || active === "contact_messages") && sessionRole !== "admin") setActive("dashboard");
  loadRows();
    setForm({});
    setPage(1);
  }, [loadRows]);

  useEffect(() => {
    // Fetch all counts once after authorization; then only keep active count in sync.
    loadCounts("all");
  }, [loadCounts, isAuthorized]);

  useEffect(() => {
    loadCounts("active");
  }, [loadCounts, active]);

  // Auth session & authorization
  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      setIsAuthed(!!session);
      setSessionEmail(session?.user?.email ?? null);
      const role = session?.user?.app_metadata?.role === "admin" || session?.user?.email?.toLowerCase() === configuredAdminEmail ? "admin" : session?.user?.app_metadata?.role === "moderator" ? "moderator" : null;
      setSessionRole(role);
      const emailMatch = session?.user?.email?.toLowerCase() === configuredAdminEmail;
      const roleMatch = session?.user?.app_metadata?.role === "admin" || session?.user?.app_metadata?.role === "moderator";
      setIsAuthorized(!!session && (roleMatch || emailMatch));
    })();
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthed(!!session);
      setSessionEmail(session?.user?.email ?? null);
      const role = session?.user?.app_metadata?.role === "admin" || session?.user?.email?.toLowerCase() === configuredAdminEmail ? "admin" : session?.user?.app_metadata?.role === "moderator" ? "moderator" : null;
      setSessionRole(role);
      const emailMatch = session?.user?.email?.toLowerCase() === configuredAdminEmail;
      const roleMatch = session?.user?.app_metadata?.role === "admin" || session?.user?.app_metadata?.role === "moderator";
      const authorized = !!session && (roleMatch || emailMatch);
      setIsAuthorized(authorized);
      if (!!session && !authorized) {
        // Immediately sign out unauthorized users
        supabase.auth.signOut();
        setAuthMsg("Unauthorized email. Please use the club admin email.");
      }
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  const handleSignIn = async () => {
    setAuthMsg(null);
    if (!authEmail || !authPassword) {
      setAuthMsg("Enter email and password.");
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: authPassword,
    });
    if (error) {
      const message = error.message.toLowerCase();
      if (message.includes("email not confirmed")) {
        setAuthMsg("Please confirm your email before signing in.");
      } else if (message.includes("rate limit")) {
        setAuthMsg("Too many attempts. Please wait and try again.");
      } else {
        setAuthMsg("Invalid email or password.");
      }
    } else {
      setAuthMsg("Signed in.");
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setAuthMsg("Signed out.");
  };

  const upsertRow = async () => {
    if (!isAuthorized) {
      setErrorMsg("Admin access is restricted.");
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    const payload = preparePayload(active, form);

    const tryClientUpsert = async (reason: string) => {
      const { error } = await supabase.from(active).upsert(payload).select();
      if (error) {
        const msg = error.message || "Client write failed";
        if (/row-level security|permission denied|not allowed|jwt/i.test(msg)) {
          throw new Error(
            "Client-side create/update is blocked by Supabase RLS or table permissions. Keep RLS enabled; confirm the review-only member/event setup SQL has been applied and that your signed-in account has the admin role."
          );
        }
        throw new Error(msg);
      }
      return { ok: true, reason };
    };

    try {
      // Prefer serverless (service role) in production
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      const res = await fetch("/api/admin-upsert", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${(await supabase.auth.getSession()).data.session?.access_token || ""}`,
        },
        body: JSON.stringify({ table: active, payload }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (!res.ok) {
        const msg = await parseApiError(res);

        // If API isn't available (common on local `vite dev`) or server is missing env, fallback to client
        const shouldFallback = false;
        if (shouldFallback) {
          await tryClientUpsert(msg);
        } else {
          throw new Error(msg);
        }
      }
    } catch (e) {
      // Network error → fallback to client upsert (works when RLS is disabled)
      try {
        if (e instanceof DOMException && e.name === "AbortError") {
          await tryClientUpsert("Timed out calling /api/admin-upsert");
        } else {
          await tryClientUpsert("Network error calling API");
        }
      } catch (inner) {
        const msg = inner instanceof Error ? inner.message : String(inner);
        setLoading(false);
        setErrorMsg(msg);
        return;
      }
    }

    setLoading(false);
    setForm({});
    loadRows();
    loadCounts();
  };

  const editRow = (row: Row) => setForm({
    ...row,
    ...(Array.isArray(row.speakers) ? { speakers: JSON.stringify(row.speakers, null, 2) } : {}),
    ...(row.social_links && typeof row.social_links === "object" ? { social_links: JSON.stringify(row.social_links, null, 2) } : {}),
  });
  const inviteMember = async (id?: number) => {
    if (!id || sessionRole !== "admin") return;
    setInvitingId(id);
    setErrorMsg(null);
    try {
      const session = (await supabase.auth.getSession()).data.session;
      if (!session?.access_token) throw new Error("Please sign in again before inviting a member.");
      const response = await fetch("/api/member-invite", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ membershipId: id }),
      });
      if (!response.ok) throw new Error(await parseApiError(response));
      setErrorMsg(null);
      loadRows();
      loadCounts();
      setAuthMsg("Member invitation sent. The member can set a password from their email link.");
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Could not send the member invitation.");
    } finally {
      setInvitingId(null);
    }
  };

  const deleteRow = async (id?: number) => {
    if (!id) return;
    if (!isAuthorized) {
      setErrorMsg("Admin access is restricted.");
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    const tryClientDelete = async () => {
      const { error } = await supabase.from(active).delete().eq("id", id);
      if (error) {
        const msg = error.message || "Client delete failed";
        if (/row-level security|permission denied|not allowed|jwt/i.test(msg)) {
          throw new Error(
            "Client-side delete is blocked by Supabase RLS or table permissions. Keep RLS enabled; confirm the review-only member/event setup SQL has been applied and that your signed-in account has the admin role."
          );
        }
        throw new Error(msg);
      }
    };

    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      const res = await fetch("/api/admin-delete", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${(await supabase.auth.getSession()).data.session?.access_token || ""}`,
        },
        body: JSON.stringify({ table: active, id }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (!res.ok) {
        const msg = await parseApiError(res);
        const shouldFallback = false;
        if (shouldFallback) {
          await tryClientDelete();
        } else {
          throw new Error(msg);
        }
      }
    } catch (e) {
      // Network error → fallback
      try {
        if (e instanceof DOMException && e.name === "AbortError") {
          // fall through to client delete
        }
        await tryClientDelete();
      } catch (inner) {
        const msg = inner instanceof Error ? inner.message : String(inner);
        setLoading(false);
        setErrorMsg(msg);
        return;
      }
    }

    setLoading(false);
    loadRows();
    loadCounts();
  };

  const columns = columnsByEntity[active];

  const isAdminApp = typeof window !== "undefined" && window.location.pathname.startsWith("/admin");

  // Listen for reload requests from the top-level AdminNavbar
  useEffect(() => {
    const handler = () => {
      loadRows();
      // Also keep counts in sync
      loadCounts();
    };
    window.addEventListener("admin:reload-data", handler as EventListener);
    return () => window.removeEventListener("admin:reload-data", handler as EventListener);
  }, [loadRows, loadCounts]);

  return (
      <div className={isAdminApp ? "min-h-screen bg-[#07111f] pl-0 text-slate-100 lg:pl-64" : "min-h-screen"}>
      {!isAdminApp && <Navigation />}
      {!isAdminApp && <FloatingActions />}

     

      <section className={isAdminApp ? "min-h-screen px-4 pb-6 pt-20 lg:px-8" : "py-16"}>
        <div className={isAdminApp ? "mx-auto max-w-[1600px]" : "container mx-auto px-4"}>
          {isAdminApp ? (
            <>
              <div className="mb-7 flex flex-col gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.22em] text-cyan-300">Operations center</p>
                  <h2 className="text-2xl font-semibold tracking-tight text-white">Bioinformatics Club PSTU</h2>
                  <p className="mt-1 text-sm text-slate-400">Manage every public-facing section from one secure workspace.</p>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-400"><span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" /> Supabase live data</div>
              </div>
              {!isAuthorized ? (
                <div className="flex min-h-[calc(100vh-9rem)] items-center justify-center px-4 py-10 sm:px-6">
                  <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#11151c] p-6 shadow-xl shadow-black/20 sm:p-8">
                    <div className="mb-8 text-center">
                      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-300 ring-1 ring-cyan-300/20">
                        <LockKeyhole className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-300">PSTU Bioinformatics Club</p>
                      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white">Admin sign in</h1>
                      <p className="mt-2 text-sm text-slate-400">Sign in to manage your club website.</p>
                    </div>
                    <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void handleSignIn(); }}>
                      <div className="space-y-2"><label htmlFor="admin-email" className="text-sm font-medium text-slate-300">Email address</label><Input id="admin-email" type="email" autoComplete="email" placeholder="admin@pstu.ac.bd" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} className="h-11 border-white/10 bg-[#0b0d12] px-3 text-white placeholder:text-slate-600 focus-visible:ring-cyan-400/40" /></div>
                      <div className="space-y-2"><label htmlFor="admin-password" className="text-sm font-medium text-slate-300">Password</label><Input id="admin-password" type="password" autoComplete="current-password" placeholder="Enter your password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} className="h-11 border-white/10 bg-[#0b0d12] px-3 text-white placeholder:text-slate-600 focus-visible:ring-cyan-400/40" /></div>
                      {authMsg && <div role="alert" className="rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2.5 text-sm text-red-300">{authMsg}</div>}
                      <Button type="submit" className="h-11 w-full bg-cyan-400 font-semibold text-slate-950 hover:bg-cyan-300">Continue <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></Button>
                    </form>
                    <p className="mt-6 text-center text-xs text-slate-500">Secure access powered by Supabase Auth</p>
                  </div>
                </div>
              ) : (
                <Tabs value={active} onValueChange={(v) => setActive(v as Entity)}>
                  <div className="min-h-[calc(100vh-9rem)]">
                    {/* Sidebar */}
                    <aside className="fixed bottom-0 left-0 top-16 z-40 hidden w-64 border-r border-white/[0.07] bg-[#0b0d12] lg:block">
                      <div className="flex h-full flex-col px-4 py-6">
                        <div className="mb-7 px-3"><p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-slate-500">Workspace</p><p className="mt-2 text-sm font-semibold text-slate-200">Club administration</p></div>
                        <div className="space-y-1">
                          {[
                            { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
                            { key: "courses", label: "Courses", icon: BookOpen },
                            { key: "events", label: "Events", icon: CalendarDays },
                            { key: "team_members", label: "Team & moderators", icon: Users },
                            { key: "gallery_items", label: "Gallery", icon: Images },
                            { key: "blog_posts", label: "Blog", icon: FileText },
                            { key: "memberships", label: "Memberships", icon: IdCard },
                            { key: "contact_messages", label: "Contact Messages", icon: Mail },
  { key: "faqs", label: "FAQ", icon: FileText },
  { key: "testimonials", label: "Testimonials", icon: Users },
  { key: "partners", label: "Partners", icon: Users },
  { key: "about_sections", label: "About page", icon: FileText },
  { key: "users", label: "Users & roles", icon: UserCog },
                          ].filter((item) => sessionRole === "admin" || !["users", "memberships", "contact_messages"].includes(item.key)).map((item) => {
                            const Icon = item.icon as ElementType;
                            const activeItem = active === item.key;
                            return (
                              <button
                                key={item.key}
                                className={`w-full text-left px-3 py-2 rounded-md flex items-center justify-between gap-2 transition-colors ${activeItem ? "bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-300/20" : "text-slate-400 hover:bg-white/5 hover:text-white"}`}
                                onClick={() => setActive(item.key as Entity)}
                              >
                                <span className="flex items-center gap-2">
                                    <Icon className="w-4 h-4" />
                                  <span>{item.label}</span>
                                </span>
                                {item.key !== "dashboard" && item.key !== "users" && (
                                  <span className="text-xs px-2 py-0.5 rounded bg-muted text-foreground">
                                    {counts[item.key as Entity] ?? "–"}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <div className="mt-auto border-t border-white/[0.07] pt-4">
                          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("admin:edit-profile"))} className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-slate-400 transition-colors hover:bg-white/[0.05] hover:text-white">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-cyan-400/10 text-xs font-semibold text-cyan-200">AD</div>
                            <div className="min-w-0"><p className="truncate text-xs font-medium text-slate-200">Admin profile</p><p className="text-[11px] text-slate-500">Account settings</p></div>
                          </button>
                        </div>
                      </div>
                    </aside>

                    {/* Main */}
                    <main className="w-full min-w-0">
                      {active === "users" && sessionRole === "admin" ? <AdminUsersPanel /> : <>
                      <div className="mb-6 flex items-end justify-between border-b border-white/[0.08] pb-5">
                        <div><p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-cyan-300">Control center</p><h2 className="mt-2 text-2xl font-semibold tracking-tight text-white">Content management</h2></div>
                        <span className="hidden text-xs text-slate-500 sm:block">Live Supabase workspace · {sessionRole === "admin" ? "Admin" : "Moderator"}</span>
                      </div>
                          {/* Dashboard Overview */}
                          <TabsContent value="dashboard">
                            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                              {[
                                { label: "Courses", key: "courses" as Entity },
                                { label: "Events", key: "events" as Entity },
                                { label: "Team Members", key: "team_members" as Entity },
                                { label: "Gallery Items", key: "gallery_items" as Entity },
  { label: "Blog Posts", key: "blog_posts" as Entity },
  ...(sessionRole === "admin" ? [{ label: "Memberships", key: "memberships" as Entity }, { label: "Contact Messages", key: "contact_messages" as Entity }] : []),
  { label: "FAQ", key: "faqs" as Entity },
  { label: "Testimonials", key: "testimonials" as Entity },
  { label: "Partners", key: "partners" as Entity },
  { label: "About Sections", key: "about_sections" as Entity },
                              ].map((card) => (
                                <Card key={card.key}>
                                  <CardHeader>
                                    <CardTitle className="text-base">{card.label}</CardTitle>
                                  </CardHeader>
                                  <CardContent>
                                    <p className="text-3xl font-semibold">{counts[card.key] ?? "–"}</p>
                                    <div className="mt-3">
                                      <Button size="sm" variant="outline" onClick={() => setActive(card.key)}>Manage</Button>
                                    </div>
                                  </CardContent>
                                </Card>
                              ))}
                            </div>
                          </TabsContent>
                          {(["courses", "events", "team_members", "gallery_items", "blog_posts", "contact_messages", "faqs", "testimonials", "partners", "about_sections"] as Entity[]).filter((e) => sessionRole === "admin" || e !== "contact_messages").map((e) => (
                            <TabsContent key={e} value={e}>
                              <div className="grid md:grid-cols-3 gap-6 mt-0">
                                <Card className="md:col-span-1">
                                  <CardHeader>
                                    <CardTitle>{form.id ? "Edit" : "Create"} {active.replace("_", " ")}</CardTitle>
                                  </CardHeader>
                                  <CardContent className="space-y-3">
                                    {columns.map((c) => (
                                      <div key={c} className="space-y-1">
                                        <label className="text-sm text-muted-foreground capitalize">{c.replace("_", " ")}</label>
                                        {active === "gallery_items" && c === "image_url" ? (
                                          <div className="space-y-2">
                                            <Input
                                              placeholder="https://..."
                                              value={String(form[c] ?? "")}
                                              onChange={(e) => setForm({ ...form, [c]: e.target.value })}
                                            />
                                            <div className="flex items-center gap-2">
                                              <input
                                                type="file"
                                                accept="image/*"
                                                id={GALLERY_FILE_INPUT_ID}
                                                onChange={(e) => {
                                                  const f = e.target.files?.[0];
                                                  selectPendingImage(f);
                                                }}
                                              />
                                              <Button
                                                type="button"
                                                disabled={uploadingImage}
                                                onClick={() => document.getElementById(GALLERY_FILE_INPUT_ID)?.click()}
                                              >
                                                {pendingImageFile ? "Image Selected" : "Choose Image"}
                                              </Button>
                                            </div>
                                            {(form.image_url || imagePreviewUrl) && (
                                              <div className="mt-2">
                                                <img src={String(imagePreviewUrl || form.image_url)} alt="Preview" className="h-24 rounded object-cover border" />
                                              </div>
                                            )}
                                          </div>
                                        ) : active === "blog_posts" && c === "image_url" ? (
                                          <div className="space-y-2">
                                            <Input
                                              placeholder="https://..."
                                              value={String(form[c] ?? "")}
                                              onChange={(e) => setForm({ ...form, [c]: e.target.value })}
                                            />
                                            <div className="flex items-center gap-2">
                                              <input
                                                type="file"
                                                accept="image/*"
                                                id={BLOG_FILE_INPUT_ID}
                                                onChange={(e) => {
                                                  const f = e.target.files?.[0];
                                                  selectPendingImage(f);
                                                }}
                                              />
                                              <Button
                                                type="button"
                                                disabled={uploadingImage}
                                                onClick={() => document.getElementById(BLOG_FILE_INPUT_ID)?.click()}
                                              >
                                                {pendingImageFile ? "Image Selected" : "Choose Image"}
                                              </Button>
                                            </div>
                                            {(form.image_url || imagePreviewUrl) && (
                                              <div className="mt-2">
                                                <img src={String(imagePreviewUrl || form.image_url)} alt="Preview" className="h-24 rounded object-cover border" />
                                              </div>
                                            )}
                                          </div>
                                        ) : active === "blog_posts" && (c === "content" || c === "excerpt") ? (
                                          <Textarea
                                            value={String(form[c] ?? "")}
                                            onChange={(e) => setForm({ ...form, [c]: e.target.value })}
                                            className={c === "content" ? "min-h-[220px]" : "min-h-[120px]"}
                                            placeholder={c === "content" ? "Write the full post content..." : "Short summary for previews..."}
                                          />
                                        ) : active === "blog_posts" && c === "title" ? (
                                          <Input
                                            value={String(form[c] ?? "")}
                                            onChange={(e) => {
                                              const nextTitle = e.target.value;
                                              const next: Row = { ...form, [c]: nextTitle };
                                              const currentSlug = String(form.slug ?? "");
                                              if (!currentSlug) {
                                                next.slug = slugify(nextTitle);
                                              }
                                              setForm(next);
                                            }}
                                          />
                                        ) : active === "events" && ["registration_open", "certificate_enabled", "is_published"].includes(c) ? (
                                          <select aria-label={c.replace(/_/g, " ")} className="h-10 w-full rounded-md border bg-background px-3" value={String(form[c] ?? "false")} onChange={(e) => setForm({ ...form, [c]: e.target.value })}>
                                            <option value="false">No</option><option value="true">Yes</option>
                                          </select>
                                        ) : active === "events" && c === "event_status" ? (
                                          <select aria-label="Event status" className="h-10 w-full rounded-md border bg-background px-3" value={String(form[c] ?? "upcoming")} onChange={(e) => setForm({ ...form, [c]: e.target.value })}>
                                            <option value="upcoming">Upcoming</option><option value="registration_open">Registration open</option><option value="registration_closed">Registration closed</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
                                          </select>
                                        ) : active === "memberships" && c === "application_status" ? (
                                          <select aria-label="Application status" className="h-10 w-full rounded-md border bg-background px-3" value={String(form[c] ?? "pending")} onChange={(e) => setForm({ ...form, [c]: e.target.value })}>
                                            <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
                                          </select>
                                        ) : active === "memberships" && c === "membership_status" ? (
                                          <select aria-label="Membership status" className="h-10 w-full rounded-md border bg-background px-3" value={String(form[c] ?? "pending")} onChange={(e) => setForm({ ...form, [c]: e.target.value })}>
                                            <option value="pending">Pending</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="expired">Expired</option><option value="revoked">Revoked</option>
                                          </select>
                                        ) : active === "events" && ["description", "speakers", "prerequisites"].includes(c) ? (
                                          <Textarea rows={c === "description" ? 4 : 3} value={Array.isArray(form[c]) ? JSON.stringify(form[c], null, 2) : String(form[c] ?? "")} onChange={(e) => setForm({ ...form, [c]: e.target.value })} placeholder={c === "speakers" ? '[{"name":"Speaker","role":"Researcher"}]' : undefined} />
                                        ) : active === "events" && ["starts_at", "ends_at", "registration_closes_at"].includes(c) ? (
                                          <Input type="datetime-local" value={formatDatetimeLocal(form[c])} onChange={(e) => setForm({ ...form, [c]: e.target.value })} />
                                        ) : active === "events" && c === "max_attendees" ? (
                                          <Input type="number" min="1" max="100000" value={String(form[c] ?? "")} onChange={(e) => setForm({ ...form, [c]: e.target.value })} />
                                        ) : (
                                          <Input type={active === "memberships" && c === "email" ? "email" : active === "memberships" && c === "expires_at" ? "date" : "text"} value={String(form[c] ?? "")} onChange={(e) => setForm({ ...form, [c]: e.target.value })} />
                                        )}
                                      </div>
                                    ))}
                                    <div className="flex gap-2">
                                      <Button onClick={upsertRow} disabled={loading} className="bg-gradient-primary">
                                        {form.id ? "Update" : "Create"}
                                      </Button>
                                      {form.id && (
                                        <Button variant="secondary" onClick={() => setForm({})} disabled={loading}>Cancel</Button>
                                      )}
                                    </div>
                                  </CardContent>
                                </Card>

                                <Card className="md:col-span-2">
                                  <CardHeader>
                                    <div className="flex items-center justify-between">
                                      <CardTitle>Manage {active.replace("_", " ")}</CardTitle>
                                      <div className="flex items-center gap-2">
                                        <Input
                                          placeholder="Search..."
                                          value={search}
                                          onChange={(e) => {
                                            setSearch(e.target.value);
                                            setPage(1);
                                          }}
                                          className="w-40"
                                        />
                                        <Button size="sm" variant="secondary" onClick={() => setForm({})}>New</Button>
                                        <Button size="sm" onClick={() => {
                                          const cols = columns;
                                          const rowsToExport = rows;
                                          const header = cols.join(",");
                                          const body = rowsToExport.map((r) => cols.map((c) => String(r[c] ?? "").replace(/"/g, '"')).join(",")).join("\n");
                                          const csv = header + "\n" + body;
                                          const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                                          const url = URL.createObjectURL(blob);
                                          const a = document.createElement("a");
                                          a.href = url;
                                          a.download = `${active}.csv`;
                                          a.click();
                                          URL.revokeObjectURL(url);
                                        }}>Export CSV</Button>
                                      </div>
                                    </div>
                                  </CardHeader>
                                  <CardContent>
                                    {errorMsg ? (
                                      <p className="text-red-500">{errorMsg}</p>
                                    ) : loading ? (
                                      <p className="text-muted-foreground">Loading...</p>
                                    ) : rows.length === 0 ? (
                                      <p className="text-muted-foreground">No records yet.</p>
                                    ) : (
                                      <div className="overflow-x-auto">
                                        {(() => {
                                          const q = search.trim().toLowerCase();
                                          const filtered = q
                                            ? rows.filter((r) => columns.some((c) => String(r[c] ?? "").toLowerCase().includes(q)))
                                            : rows;
                                          const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
                                          const clampedPage = Math.min(page, totalPages);
                                          if (clampedPage !== page) setPage(clampedPage);
                                          const start = (clampedPage - 1) * pageSize;
                                          const visible = filtered.slice(start, start + pageSize);
                                          return (
                                            <>
                                              <table className="w-full text-sm">
                                                <thead className="sticky top-0 bg-background">
                                                  <tr>
                                                    {columns.map((c) => (
                                                      <th key={c} className="text-left p-2 capitalize">{c.replace("_", " ")}</th>
                                                    ))}
                                                    <th className="text-left p-2">Actions</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {visible.map((r) => (
                                                    <tr key={r.id} className="border-t border-border">
                                                      {columns.map((c) => (
                                                        <td key={c} className="p-2 break-words">{String(r[c] ?? "")}</td>
                                                      ))}
                                                      <td className="p-2 flex gap-2">
                                                        <Button size="sm" variant="secondary" onClick={() => editRow(r)}>Edit</Button>
                                                        <Button size="sm" variant="destructive" onClick={() => deleteRow(r.id)}>Delete</Button>
                                                      </td>
                                                    </tr>
                                                  ))}
                                                </tbody>
                                              </table>
                                              <div className="flex items-center justify-end gap-2 mt-3">
                                                <span className="text-xs text-muted-foreground">Page {clampedPage} / {totalPages}</span>
                                                <Button size="sm" variant="outline" onClick={() => setPage(Math.max(1, clampedPage - 1))} disabled={clampedPage <= 1}>Prev</Button>
                                                <Button size="sm" variant="outline" onClick={() => setPage(Math.min(totalPages, clampedPage + 1))} disabled={clampedPage >= totalPages}>Next</Button>
                                              </div>
                                            </>
                                          );
                                        })()}
                                      </div>
                                    )}
                                  </CardContent>
                                </Card>
                              </div>
                              {e === "events" && <div className="mt-6"><AdminEventRegistrations /></div>}
                            </TabsContent>
                          ))}
                          <TabsContent value="memberships">
                            <div className="grid md:grid-cols-1 gap-6 mt-0">
                              <Card>
                                <CardHeader>
                                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div><CardTitle>Membership Applications</CardTitle><p className="mt-1 text-sm text-muted-foreground">Review applications, approve access, and invite approved members.</p></div>
                                    {sessionRole === "admin" && <Button size="sm" onClick={() => setForm({ application_status: "pending", membership_status: "pending" })}>New application</Button>}
                                  </div>
                                </CardHeader>
                                <CardContent className="space-y-6">
                                  {sessionRole === "admin" && <form className="grid gap-3 rounded-xl border p-4 md:grid-cols-3" onSubmit={(event) => { event.preventDefault(); upsertRow(); }}>
                                    {columns.filter((column) => column !== "social_links" && column !== "admin_notes").map((column) => (
                                      <label key={column} className="flex flex-col gap-1 text-sm font-medium capitalize">{column.replace(/_/g, " ")}
                                        {column === "application_status" ? <select className="h-10 rounded-md border bg-background px-3" value={String(form[column] || "pending")} onChange={(event) => setForm({ ...form, [column]: event.target.value })}><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select> : column === "membership_status" ? <select className="h-10 rounded-md border bg-background px-3" value={String(form[column] || "pending")} onChange={(event) => setForm({ ...form, [column]: event.target.value })}><option value="pending">Pending</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="expired">Expired</option><option value="revoked">Revoked</option></select> : <Input type={column === "email" ? "email" : column === "expires_at" ? "date" : "text"} value={String(form[column] ?? "")} onChange={(event) => setForm({ ...form, [column]: event.target.value })} required={column === "name" || column === "email"} />}
                                      </label>
                                    ))}
                                    <label className="flex flex-col gap-1 text-sm font-medium md:col-span-3">Admin notes<Textarea rows={2} value={String(form.admin_notes ?? "")} onChange={(event) => setForm({ ...form, admin_notes: event.target.value })} maxLength={2000} /></label>
                                    <label className="flex flex-col gap-1 text-sm font-medium md:col-span-3">Social links (JSON)<Textarea rows={2} value={typeof form.social_links === "string" ? form.social_links : JSON.stringify(form.social_links || {}, null, 2)} onChange={(event) => setForm({ ...form, social_links: event.target.value })} /></label>
                                    <div className="flex gap-2 md:col-span-3"><Button type="submit" disabled={loading}>{loading ? "Saving…" : form.id ? "Save membership" : "Create membership"}</Button><Button type="button" variant="outline" onClick={() => setForm({ application_status: "pending", membership_status: "pending" })}>Clear</Button></div>
                                  </form>}
                                  {errorMsg ? (
                                    <p className="text-red-500">{errorMsg}</p>
                                  ) : loading ? (
                                    <p className="text-muted-foreground">Loading...</p>
                                  ) : rows.length === 0 ? (
                                    <p className="text-muted-foreground">No applications yet.</p>
                                  ) : (
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-sm">
                                        <thead className="sticky top-0 bg-background">
                                          <tr>
                                            {columns.map((c) => (
                                              <th key={c} className="text-left p-2 capitalize">{c.replace("_", " ")}</th>
                                            ))}
                                            <th className="text-left p-2">Actions</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {rows.map((r) => (
                                            <tr key={r.id} className="border-t border-border">
                                              {columns.map((c) => (
                                                <td key={c} className="p-2 break-words">{String(r[c] ?? "")}</td>
                                              ))}
                                              <td className="p-2 flex gap-2">
                                                <Button size="sm" variant="secondary" onClick={() => editRow(r)}>Edit</Button>
                                                {sessionRole === "admin" && r.application_status === "approved" && !r.auth_user_id && <Button size="sm" onClick={() => inviteMember(r.id)} disabled={invitingId === r.id}>{invitingId === r.id ? "Sending…" : "Invite"}</Button>}
                                                <Button size="sm" variant="destructive" onClick={() => deleteRow(r.id)}>Delete</Button>
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </CardContent>
                              </Card>
                            </div>
                          </TabsContent>
                      </>}
                    </main>
                  </div>
                </Tabs>
              )}
              <footer className="mt-8 border-t border-slate-800/80 py-4 text-center text-[11px] text-slate-600">
                <span>Admin workspace · PSTU Bioinformatics Club</span>
                <span className="mx-2 text-slate-700">·</span>
                <a href="https://cftechlab.tech" target="_blank" rel="noopener noreferrer" className="text-slate-500 transition-colors hover:text-cyan-300">Built by CF TechLab</a>
              </footer>
            </>
          ) : (
            <Card className="mb-6">
              <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <CardTitle>Admin Panel</CardTitle>
                <div className="flex flex-col md:flex-row md:items-center gap-2 w-full md:w-auto">
                  {!isAuthed ? (
                    <div className="flex items-center gap-2">
                      <Input placeholder="admin@club.com" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} className="w-56" />
                      <Input type="password" placeholder="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} className="w-40" />
                      <Button variant="outline" size="sm" onClick={handleSignIn}>Sign In</Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={handleSignOut}>Sign Out</Button>
                    </div>
                  )}
                  <Button variant="outline" size="sm" onClick={() => window.location.reload()}>Refresh</Button>
                  <Button variant="secondary" size="sm" onClick={() => { loadRows(); loadCounts(); }}>Reload Data</Button>
                </div>
                {authMsg && <p className="text-sm text-muted-foreground">{authMsg}</p>}
              </CardHeader>
              <CardContent>
                {!isAuthorized ? (
                  <div className="p-4 text-sm text-muted-foreground">
                    <p>Admin access is locked. Please sign in with the club admin email and password.</p>
{!import.meta.env.VITE_ADMIN_EMAIL && (
                    <p className="mt-2">Only the configured club admin email or accounts with an admin/moderator role can sign in here.</p>
                  )}
                  </div>
                ) : (
                  <Tabs value={active} onValueChange={(v) => setActive(v as Entity)}>
                    <TabsList className="flex flex-wrap">
                      <TabsTrigger value="courses">Courses</TabsTrigger>
                      <TabsTrigger value="events">Events</TabsTrigger>
                      <TabsTrigger value="team_members">Team</TabsTrigger>
                      <TabsTrigger value="gallery_items">Gallery</TabsTrigger>
                      <TabsTrigger value="blog_posts">Blog</TabsTrigger>
                      {sessionRole === "admin" && <TabsTrigger value="memberships">Memberships</TabsTrigger>}
                      {sessionRole === "admin" && <TabsTrigger value="contact_messages">Contact Messages</TabsTrigger>}
  <TabsTrigger value="faqs">FAQ</TabsTrigger>
  <TabsTrigger value="testimonials">Testimonials</TabsTrigger>
  <TabsTrigger value="partners">Partners</TabsTrigger>
  <TabsTrigger value="about_sections">About</TabsTrigger>
                    </TabsList>
                    {(["courses", "events", "team_members", "gallery_items", "blog_posts", "contact_messages", "faqs", "testimonials", "partners", "about_sections"] as Entity[]).filter((e) => sessionRole === "admin" || e !== "contact_messages").map((e) => (
                      <TabsContent key={e} value={e}>
                        <div className="grid md:grid-cols-3 gap-6 mt-6">
                          <Card className="md:col-span-1">
                            <CardHeader>
                              <CardTitle>{form.id ? "Edit" : "Create"} {active.replace("_", " ")}</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-3">
                              {columns.map((c) => (
                                <div key={c} className="space-y-1">
                                  <label className="text-sm text-muted-foreground capitalize">{c.replace("_", " ")}</label>
                                  <Input
                                    value={String(form[c] ?? "")}
                                    onChange={(e) => setForm({ ...form, [c]: e.target.value })}
                                  />
                                </div>
                              ))}
                              <div className="flex gap-2">
                                <Button onClick={upsertRow} disabled={loading} className="bg-gradient-primary">
                                  {form.id ? "Update" : "Create"}
                                </Button>
                                {form.id && (
                                  <Button variant="secondary" onClick={() => setForm({})} disabled={loading}>Cancel</Button>
                                )}
                              </div>
                            </CardContent>
                          </Card>

                          <Card className="md:col-span-2">
                            <CardHeader>
                              <div className="flex items-center justify-between">
                                <CardTitle>Manage {active.replace("_", " ")}</CardTitle>
                                <div className="flex items-center gap-2">
                                  <Input
                                    placeholder="Search..."
                                    value={search}
                                    onChange={(e) => {
                                      setSearch(e.target.value);
                                      setPage(1);
                                    }}
                                    className="w-40"
                                  />
                                  <Button size="sm" variant="secondary" onClick={() => setForm({})}>New</Button>
                                  <Button size="sm" onClick={() => {
                                    const cols = columns;
                                    const rowsToExport = rows;
                                    const header = cols.join(",");
                                    const body = rowsToExport.map((r) => cols.map((c) => String(r[c] ?? "").replace(/"/g, '"')).join(",")).join("\n");
                                    const csv = header + "\n" + body;
                                    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement("a");
                                    a.href = url;
                                    a.download = `${active}.csv`;
                                    a.click();
                                    URL.revokeObjectURL(url);
                                  }}>Export CSV</Button>
                                </div>
                              </div>
                            </CardHeader>
                            <CardContent>
                              {errorMsg ? (
                                <p className="text-red-500">{errorMsg}</p>
                              ) : loading ? (
                                <p className="text-muted-foreground">Loading...</p>
                              ) : rows.length === 0 ? (
                                <p className="text-muted-foreground">No records yet.</p>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-sm">
                                    <thead>
                                      <tr>
                                        {columns.map((c) => (
                                          <th key={c} className="text-left p-2 capitalize">{c.replace("_", " ")}</th>
                                        ))}
                                        <th className="text-left p-2">Actions</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {rows.map((r) => (
                                        <tr key={r.id} className="border-t border-border">
                                          {columns.map((c) => (
                                            <td key={c} className="p-2 break-words">{String(r[c] ?? "")}</td>
                                          ))}
                                          <td className="p-2 flex gap-2">
                                            <Button size="sm" variant="secondary" onClick={() => editRow(r)}>Edit</Button>
                                            <Button size="sm" variant="destructive" onClick={() => deleteRow(r.id)}>Delete</Button>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </CardContent>
                          </Card>
                        </div>
                      </TabsContent>
                    ))}
                  </Tabs>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </section>

      {!isAdminApp && <Footer />}
      {isAdminApp && <AdminProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />}
    </div>
  );
};

export default AdminPage;
