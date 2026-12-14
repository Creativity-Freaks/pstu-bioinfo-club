import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import ScrollToTop from "@/components/ScrollToTop";

const Index = lazy(() => import("./pages/Index"));
const AboutPage = lazy(() => import("./pages/AboutPage"));
const EventsPage = lazy(() => import("./pages/EventsPage"));
const TeamPage = lazy(() => import("./pages/TeamPage"));
const BlogPage = lazy(() => import("./pages/BlogPage"));
const BlogPostPage = lazy(() => import("./pages/BlogPostPage"));
const GalleryPage = lazy(() => import("./pages/GalleryPage"));
const WorkshopsPage = lazy(() => import("./pages/WorkshopsPage"));
const MentorshipPage = lazy(() => import("./pages/MentorshipPage"));
const FoundingPage = lazy(() => import("./pages/FoundingPage"));
const CoursesPage = lazy(() => import("./pages/CoursesPage"));
const AdminNavbar = lazy(() => import("./admin/AdminNavbar"));
const NotFound = lazy(() => import("./pages/NotFound"));
const JoinPage = lazy(() => import("./pages/JoinPage"));
const AdminPage = lazy(() => import("./pages/AdminPage"));
const MemberPortalPage = lazy(() => import("./pages/MemberPortalPage"));
const MemberActivationPage = lazy(() => import("./pages/MemberPortalPage").then((module) => ({ default: module.MemberActivationPage })));
const EventDetailsPage = lazy(() => import("./pages/EventDetailsPage").then((module) => ({ default: module.EventDetailsPage })));
const EventRegistrationPage = lazy(() => import("./pages/EventDetailsPage").then((module) => ({ default: module.EventRegistrationPage })));
const MemberVerificationPage = lazy(() => import("./pages/EventDetailsPage").then((module) => ({ default: module.MemberVerificationPage })));
const CertificateVerificationPage = lazy(() => import("./pages/EventDetailsPage").then((module) => ({ default: module.CertificateVerificationPage })));

const queryClient = new QueryClient();

const AdminRoute = () => (
  <>
    <AdminNavbar />
    <AdminPage />
  </>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <ScrollToTop />
        <Suspense fallback={<main className="container mx-auto flex min-h-[45vh] items-center justify-center px-4" role="status">Loading page…</main>}>
          <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/team" element={<TeamPage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/workshops" element={<WorkshopsPage />} />
          <Route path="/mentorship" element={<MentorshipPage />} />
          <Route path="/founding" element={<FoundingPage />} />
          <Route path="/courses" element={<CoursesPage />} />
          <Route path="/join" element={<JoinPage />} />
          <Route path="/events/:slug" element={<EventDetailsPage />} />
          <Route path="/event/register/:eventId" element={<EventRegistrationPage />} />
          <Route path="/member/activate" element={<MemberActivationPage />} />
          <Route path="/member/verify/:token" element={<MemberVerificationPage />} />
          <Route path="/member/certificates/verify/:token" element={<CertificateVerificationPage />} />
          <Route path="/member/login" element={<MemberPortalPage />} />
          <Route path="/member" element={<MemberPortalPage />} />
          <Route path="/member/:section" element={<MemberPortalPage />} />
          <Route path="/admin" element={<AdminRoute />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
