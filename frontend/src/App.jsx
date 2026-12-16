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
import { VerifyClaimLink } from "@/pages/auth/VerifyClaimLink";
import { AppLayout } from "@/pages/app/AppLayout";
import { Dashboard } from "@/pages/app/Dashboard";
import { Profile } from "@/pages/app/Profile";
import { Endorsements } from "@/pages/app/Endorsements";
import { NetworkRequests } from "@/pages/app/network/NetworkRequests";
import { NetworkConnections } from "@/pages/app/network/NetworkConnections";
import { NetworkFollowing } from "@/pages/app/network/NetworkFollowing";
import { AppDirectory } from "@/pages/app/AppDirectory";
import { Feed } from "@/pages/app/feed/Feed";
import { Opportunities } from "@/pages/app/opportunities/Opportunities";
import { OpportunityDetail } from "@/pages/app/opportunities/OpportunityDetail";
import { CheckHistory } from "@/pages/app/CheckHistory";
import { Inbox } from "@/pages/app/Inbox";
import { Verify } from "@/pages/app/Verify";
import { Plan } from "@/pages/app/Plan";
import { Card } from "@/pages/app/Card";
import { AdminReview } from "@/pages/admin/AdminReview";
import { AdminEndorsementReviews } from "@/pages/admin/AdminEndorsementReviews";
import { AdminSsmReviews } from "@/pages/admin/AdminSsmReviews";
import { AdminBusinesses } from "@/pages/admin/AdminBusinesses";
import { AdminUsers } from "@/pages/admin/AdminUsers";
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
          <Route path="/app" element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="inbox" element={<Inbox />} />
            <Route path="profile" element={<Profile />} />
            <Route path="endorsements" element={<Endorsements />} />
            {/* Renamed from /app/vouches in Oct 2026; catches old bookmarks and emailed links. */}
            <Route path="vouches" element={<Navigate to="/app/endorsements" replace />} />
            {/* Network is a section, not a page — the sidebar expands to
                its three children and there is no combined view. Bare
                /app/network lands on Connections, which is what a member
                means by "my network"; the redirect also keeps every old link
                and bookmark working. */}
            <Route path="network" element={<Navigate to="/app/network/connections" replace />} />
            <Route path="network/requests" element={<NetworkRequests />} />
            <Route path="network/connections" element={<NetworkConnections />} />
            <Route path="network/following" element={<NetworkFollowing />} />
            {/* The network's trust activity. No :id child and no public
                counterpart — a logged-out firehose of who-endorsed-for-whom is
                a scrape of the trust graph, which is the asset the product
                sells. See backend/src/routes/feed.js. */}
            <Route path="feed" element={<Feed />} />
            <Route path="opportunities" element={<Opportunities />} />
            <Route path="opportunities/:id" element={<OpportunityDetail />} />
            <Route path="directory" element={<AppDirectory />} />
            {/* /app/check was the in-app twin of the public check-a-business
                screen. It went when the directory learned to match
                registration numbers and domains — two search boxes for one
                member, with nothing to say which to use. Redirected rather
                than dropped: the route was live, so it is in histories and
                bookmarks, and an unknown /app/* path renders an empty shell
                rather than a 404. Same treatment /app/levels got. */}
            <Route path="check" element={<Navigate to="/app/directory" replace />} />
            <Route path="checks" element={<CheckHistory />} />
            <Route path="business/:id" element={<BusinessProfile inApp />} />
            <Route path="verify" element={<Verify />} />
            <Route path="plan" element={<Plan />} />
            {/* /app/levels was one page explaining all three axes at once.
                It was split: verification kept this page, the endorsement ladder
                moved onto /app/endorsements where you can act on it, and the tier
                table became /app/plan. The "what does this mark mean" half of
                its job went to components/badge/BadgeExplainer.jsx instead,
                because that question gets asked in front of somebody else's
                badge, where no page can reach it.

                Verification gets the redirect because it is what the page was
                originally FOR — /app/verify was its route until the other two
                axes were bolted on. Deep links carrying #vouch or #membership
                lose their hash here; every internal link was repointed, so
                this only catches a member's own old bookmarks. */}
            <Route path="levels" element={<Navigate to="/app/verify" replace />} />
            <Route path="card" element={<Card />} />
            <Route path="admin" element={<AdminReview />} />
            <Route path="admin/endorsement-reviews" element={<AdminEndorsementReviews />} />
            <Route path="admin/vouch-reviews" element={<Navigate to="/app/admin/endorsement-reviews" replace />} />
            <Route path="admin/ssm-reviews" element={<AdminSsmReviews />} />
            <Route path="admin/businesses" element={<AdminBusinesses />} />
            <Route path="admin/users" element={<AdminUsers />} />
          </Route>
        </Route>
        <Route path="/admin" element={<Navigate to="/app/admin" replace />} />
      </Routes>
    </>
  );
}

export default App;
