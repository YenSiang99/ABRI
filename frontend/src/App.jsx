import { Routes, Route, Outlet, Navigate, useLocation } from "react-router-dom";

import { NavBar } from "@/components/layout/NavBar";
import { Footer } from "@/components/layout/Footer";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { RouteSeo } from "@/components/RouteSeo";
import { ProtectedRoute } from "@/components/routing/ProtectedRoute";
import { Landing } from "@/pages/Landing";
import { Login } from "@/pages/auth/Login";
import { ForgotPassword } from "@/pages/auth/ForgotPassword";
import { ResetPassword } from "@/pages/auth/ResetPassword";
import { Directory } from "@/pages/Directory";
import { BusinessProfile } from "@/pages/BusinessProfile";
import { CardTap } from "@/pages/CardTap";
import { Register } from "@/pages/auth/Register";
import { WorkInvite } from "@/pages/WorkInvite";
import { EmailStop } from "@/pages/EmailStop";
import { VerifyClaimLink } from "@/pages/auth/VerifyClaimLink";
import { AppLayout } from "@/pages/app/AppLayout";
import { Dashboard } from "@/pages/app/Dashboard";
import { Welcome } from "@/pages/app/Welcome";
import { Profile, ProfileOverview, ProfilePastWork, ProfileYou } from "@/pages/app/Profile";
import { Endorsements } from "@/pages/app/Endorsements";
import { NetworkConnections } from "@/pages/app/network/NetworkConnections";
import { AppDirectory } from "@/pages/app/AppDirectory";
import { Opportunities } from "@/pages/app/opportunities/Opportunities";
import { CheckedHistory, ProfileViewers } from "@/pages/app/CheckHistory";
import { Settings, AccountSettings, EmailSettings, PrivacySettings } from "@/pages/app/Settings";
import { NetworkSection, DirectorySection, Redirect, ChecksRedirect, AppNotFound } from "@/pages/app/Sections";
import { Inbox } from "@/pages/app/Inbox";
import { Verify } from "@/pages/app/Verify";
import { Plan } from "@/pages/app/Plan";
import { AdminReview } from "@/pages/admin/AdminReview";
import { AdminEndorsementReviews } from "@/pages/admin/AdminEndorsementReviews";
import { AdminFeedback } from "@/pages/admin/AdminFeedback";
import { AdminProblemReports } from "@/pages/admin/AdminProblemReports";
import { AdminSsmReviews } from "@/pages/admin/AdminSsmReviews";
import { AdminBusinesses } from "@/pages/admin/AdminBusinesses";
import { AdminUsers } from "@/pages/admin/AdminUsers";
import { AdminActivity } from "@/pages/admin/AdminActivity";
import { AdminEmails } from "@/pages/admin/AdminEmails";
import { AdminMembers } from "@/pages/admin/AdminMembers";
import { About } from "@/pages/legal/About";
import { Contact } from "@/pages/legal/Contact";
import { Faq } from "@/pages/legal/Faq";
import { Ask } from "@/pages/Ask";
import { Privacy } from "@/pages/legal/Privacy";
import { Terms } from "@/pages/legal/Terms";

function PublicLayout() {
  // A business profile opened from a tapped card carries on from that card, so
  // no site header, like the card itself (CardLayout). The same profile opened
  // from the directory, a search engine or a shared link keeps it.
  const { pathname, state } = useLocation();
  const fromCard = pathname.startsWith("/business/") && String(state?.from ?? "").startsWith("/c/");
  return (
    <>
      {!fromCard && <NavBar />}
      <Outlet />
      <Footer />
    </>
  );
}

// A chat fills the window under the nav bar, so no footer below it.
function ChatLayout() {
  return (
    <>
      <NavBar />
      <Outlet />
    </>
  );
}

// What a card tap opens: the person's card comes first, so no site header
// above it.
function CardLayout() {
  return (
    <>
      <Outlet />
      <Footer />
    </>
  );
}

function App() {
  return (
    <>
      <RouteSeo />
      <ScrollToTop />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password/:token" element={<ResetPassword />} />
          <Route path="/directory" element={<Directory />} />
          <Route path="/business/:id" element={<BusinessProfile />} />
          {/* "Check a business" was taken off the site on 27 Sep 2026: with
              no ABRI Verified members yet, every check came back "unverified"
              and read as a warning about perfectly real businesses. The
              directory search matches names, SSM numbers and websites, so old
              /check links land there. */}
          <Route path="/check" element={<Navigate to="/directory" replace />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-claim/:token" element={<VerifyClaimLink />} />
          <Route path="/work/:token" element={<WorkInvite />} />
          <Route path="/email/:token" element={<EmailStop />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
        </Route>
        <Route element={<CardLayout />}>
          {/* A card link carries the card's secret token, not the business
              id: the id is public, and a tap connects without an approval
              step. The old /m/:businessId route is gone on purpose — no
              cards had been printed with it. */}
          <Route path="/c/:token" element={<CardTap />} />
        </Route>
        <Route element={<ChatLayout />}>
          <Route path="/ask" element={<Ask />} />
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="/app/welcome" element={<Welcome />} />
          <Route path="/app" element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="inbox" element={<Inbox />} />
            {/* Dec 2026 reorganisation: the menu is Home, Inbox,
                Opportunities, Directory, Network and Profile, with Settings
                in the account area. Each section below is one page with tabs,
                and every old address redirects to where its content went, so
                bookmarks and emailed links keep working. */}
            <Route path="profile" element={<Profile />}>
              <Route index element={<ProfileOverview />} />
              <Route path="past-work" element={<ProfilePastWork />} />
              <Route path="viewers" element={<ProfileViewers />} />
              <Route path="you" element={<ProfileYou />} />
              <Route path="card" element={<Redirect to="/app/profile/you" />} />
            </Route>
            <Route path="network" element={<NetworkSection />}>
              <Route index element={<Navigate to="/app/network/connections" replace />} />
              <Route path="connections" element={<NetworkConnections />} />
              <Route path="endorsements" element={<Endorsements />} />
              <Route path="following" element={<Redirect to="/app/network/connections" />} />
            </Route>
            <Route path="directory" element={<DirectorySection />}>
              <Route index element={<AppDirectory />} />
              <Route path="checked" element={<CheckedHistory />} />
            </Route>
            <Route path="settings" element={<Settings />}>
              <Route index element={<AccountSettings />} />
              <Route path="plan" element={<Plan />} />
              <Route path="verification" element={<Verify />} />
              <Route path="emails" element={<EmailSettings />} />
              <Route path="privacy" element={<PrivacySettings />} />
            </Route>
            <Route path="opportunities" element={<Opportunities />} />
            <Route path="opportunities/:id" element={<Opportunities />} />
            <Route path="business/:id" element={<BusinessProfile inApp />} />

            {/* Old addresses. Query strings are kept (?tab=given etc.). */}
            <Route path="network/requests" element={<Redirect to="/app/inbox" />} />
            <Route path="endorsements" element={<Redirect to="/app/network/endorsements" keepQuery />} />
            <Route path="vouches" element={<Redirect to="/app/network/endorsements" />} />
            <Route path="feed" element={<Redirect to="/app" />} />
            <Route path="check" element={<Redirect to="/app/directory" />} />
            <Route path="checks" element={<ChecksRedirect />} />
            <Route path="verify" element={<Redirect to="/app/settings/verification" />} />
            <Route path="levels" element={<Redirect to="/app/settings/verification" />} />
            <Route path="plan" element={<Redirect to="/app/settings/plan" />} />
            <Route path="card" element={<Redirect to="/app/profile/you" />} />
            <Route path="admin" element={<AdminReview />} />
            <Route path="admin/endorsement-reviews" element={<AdminEndorsementReviews />} />
            <Route path="admin/feedback" element={<AdminFeedback />} />
            <Route path="admin/problem-reports" element={<AdminProblemReports />} />
            <Route path="admin/vouch-reviews" element={<Navigate to="/app/admin/endorsement-reviews" replace />} />
            <Route path="admin/ssm-reviews" element={<AdminSsmReviews />} />
            <Route path="admin/businesses" element={<AdminBusinesses />} />
            <Route path="admin/users" element={<AdminUsers />} />
            <Route path="admin/members" element={<AdminMembers />} />
            <Route path="admin/emails" element={<AdminEmails />} />
            <Route path="admin/activity" element={<AdminActivity />} />
            <Route path="*" element={<AppNotFound />} />
          </Route>
        </Route>
        <Route path="/admin" element={<Navigate to="/app/admin" replace />} />
      </Routes>
    </>
  );
}

export default App;
