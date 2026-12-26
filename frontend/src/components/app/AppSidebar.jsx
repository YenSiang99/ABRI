import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Mail,
  UserCircle,
  Search,
  LogOut,
  X,
  ShieldCheck,
  ClipboardCheck,
  Flag,
  Inbox,
  Users,
  Building2,
  UserCog,
  Settings,
  Briefcase,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquare,
  TriangleAlert,
  History,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useConnections } from "@/context/ConnectionsContext";
import { useNotifications } from "@/context/NotificationsContext";
import { verificationLevelLabel } from "@/lib/trustLabels";
import {
  membershipTierLabel,
  canUpgradeFromMembershipTier,
} from "@/lib/membershipTiers";
import { AbriMark } from "@/components/layout/AbriMark";

// SIX PAGES, NO GROUPS (Dec 2026). The menu used to be 13 rows in three
// groups, several of them the same kind of thing (Connections, Following and
// Endorsements) or settings visited once (Plan, Verification). Each row is
// now one job a business owner comes to do:
//
//   Home           what should I do today
//   Inbox          what's waiting on me
//   Opportunities  is there work to win
//   Directory      who can I trust for this
//   Network        who do I know, and who vouches for me
//   Profile        how do others see me
//
// Settings (account, plan, verification, privacy) sits in the account area at
// the foot of the sidebar. The old addresses redirect; see App.jsx.
const MAIN_ITEMS = [
  { title: "Home", url: "/app", icon: LayoutDashboard },
  { title: "Inbox", url: "/app/inbox", icon: Inbox },
  { title: "Opportunities", url: "/app/opportunities", icon: Briefcase },
  { title: "Directory", url: "/app/directory", icon: Search },
  { title: "Network", url: "/app/network", icon: Users },
  { title: "Profile", url: "/app/profile", icon: UserCircle },
];

// The admin's two queues are siblings, and the sidebar is where that has to
// be visible. Endorsement review used to be reachable only through a link on the
// claims page, which read as though flagged endorsements were part of claim
// review — a different job on different records.
// An account with no approved business (see AppLayout's CLAIMANT_PATHS):
// its claim, and the directory. Nothing else would load for it.
//
// The rest of the member nav is still shown beneath these, dimmed, so a
// claimant can see what they're claiming into. Every dimmed row leads back to
// the claim screen. One caption over the lot rather than a padlock per row:
// the padlock already means "verify" or "upgrade", and a third meaning on ten
// rows would blur all three and bury the one thing they can actually do.
const CLAIMANT_ITEMS = [
  { title: "Your claim", url: "/app", icon: LayoutDashboard },
  { title: "Directory", url: "/app/directory", icon: Search },
];

const ADMIN_ITEMS = [
  { title: "Claims review", url: "/app/admin", icon: ClipboardCheck },
  { title: "Endorsement review", url: "/app/admin/endorsement-reviews", icon: Flag },
  // Feedback on jobs, held by the tone check or disputed by the business.
  { title: "Feedback", url: "/app/admin/feedback", icon: MessageSquare },
  // Jobs that went wrong, told to ABRI in private.
  { title: "Problem reports", url: "/app/admin/problem-reports", icon: TriangleAlert },
  // A third queue, and the one that makes L2 real: until it existed an
  // admin granted SSM-Verified from the claims screen with no number in front
  // of them. See pages/admin/AdminSsmReviews.jsx.
  { title: "Verification review", url: "/app/admin/ssm-reviews", icon: ShieldCheck },
  // Add, edit and delete listings by hand, for setting up claim tests.
  { title: "Businesses", url: "/app/admin/businesses", icon: Building2 },
  // Delete stuck or unwanted accounts so the email can sign up again.
  { title: "Users", url: "/app/admin/users", icon: UserCog },
  // What the follow-up emails look like, and which are on.
  { title: "Emails", url: "/app/admin/emails", icon: Mail },
  // Who changed what, and why.
  { title: "Activity", url: "/app/admin/activity", icon: History },
];

// Counts capped at 9+ so a member who's been away for a month doesn't get a
// three-digit pill wide enough to push the nav label out of the row.
function NavBadge({ count, label, dot = false }) {
  if (!count) return null;
  if (dot) {
    return (
      <span
        aria-label={`${count} ${label}`}
        className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-accent ring-2 ring-sidebar"
      />
    );
  }
  return (
    <span
      aria-label={`${count} ${label}`}
      className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-semibold text-accent-foreground"
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

// One row, used at both depths and by the admin list, so a top-level item and
// a child can't drift apart on padding or hover colour. `depth` is the only
// difference: an indent and a slightly smaller label.
function NavRow({
  item,
  active,
  onNavigate,
  dimmed = false,
  depth = 0,
  collapsed = false,
  children,
}) {
  return (
    <Link
      to={dimmed ? "/app" : item.url}
      onClick={onNavigate}
      title={dimmed ? "Claim your business to unlock" : collapsed ? item.title : undefined}
      aria-label={collapsed ? item.title : undefined}
      className={cn(
        "relative flex items-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors",
        collapsed ? "justify-center px-0" : depth === 0 ? "px-2.5" : "py-1.5 pr-2.5 pl-8 text-[13px]",
        dimmed
          ? "text-sidebar-foreground/70 opacity-50 hover:opacity-70"
          : active
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      )}
    >
      <item.icon className={depth === 0 ? "h-4 w-4" : "h-3.5 w-3.5"} />
      {!collapsed && <span className="flex-1">{item.title}</span>}
      {children}
    </Link>
  );
}

function SidebarNav({
  pathname,
  onNavigate,
  business,
  claim,
  isAdmin,
  unreadCount,
  endorsementActionCount,
  portfolioCount,
  incomingCount,
  onSignOut,
  collapsed = false,
  onToggleCollapsed,
}) {
  // Prefix match, except for the urls that are prefixes of their own
  // children — /app is under everything, /app/admin is under
  // /app/admin/endorsement-reviews, and /app/network is under all three of its own
  // children. Those need an exact match or they'd light up alongside the
  // child that's actually open. (/app/network never renders as a row at all,
  // but it goes in the set anyway so the next reader doesn't have to work out
  // why one section parent is missing.)
  const EXACT = new Set(["/app", "/app/admin"]);
  const isActive = (url) =>
    EXACT.has(url) ? pathname === url : pathname.startsWith(url);

  return (
    <>
      <Link
        to="/"
        className={cn("flex items-center gap-2 py-4", collapsed ? "justify-center px-0" : "px-4")}
        onClick={onNavigate}
        aria-label={collapsed ? "ABRI" : undefined}
      >
        <AbriMark className="h-7 shrink-0" />
        {!collapsed && (
          <span className="text-base font-semibold tracking-tight text-foreground">
            ABRI
          </span>
        )}
      </Link>

      <nav className={cn("min-h-0 flex-1 overflow-y-auto py-2", collapsed ? "px-2" : "px-3")}>
        {isAdmin ? (
          <>
            <div className="px-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Admin
            </div>
            <div className="mt-2 flex flex-col gap-1">
              {ADMIN_ITEMS.map((item) => (
                <NavRow
                  key={item.title}
                  item={item}
                  active={isActive(item.url)}
                  onNavigate={onNavigate}
                  collapsed={collapsed}
                />
              ))}
            </div>
          </>
        ) : !business ? (
          <>
            <div className="flex flex-col gap-1">
              {CLAIMANT_ITEMS.map((item) => (
                <NavRow
                  key={item.title}
                  item={item}
                  active={isActive(item.url)}
                  onNavigate={onNavigate}
                  collapsed={collapsed}
                />
              ))}
            </div>

            <div className={cn("mt-5 px-2 text-xs text-muted-foreground", collapsed && "sr-only")}>
              {claim?.status === "pending"
                ? "Unlocks when your claim is approved"
                : "Unlocks once you claim your business"}
            </div>
            {/* Home and Directory are left out: both are already live above. */}
            <div className="mt-2 flex flex-col gap-1">
              {MAIN_ITEMS.filter((i) => i.url !== "/app" && i.url !== "/app/directory").map((item) => (
                <NavRow key={item.title} item={item} onNavigate={onNavigate} dimmed collapsed={collapsed} />
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              {MAIN_ITEMS.map((item) => (
                <NavRow
                  key={item.title}
                  item={item}
                  active={isActive(item.url)}
                  onNavigate={onNavigate}
                  collapsed={collapsed}
                >
                  {/* Unread network news: news, not work, so it stays on Home. */}
                  {item.url === "/app" && <NavBadge count={unreadCount} label="unread" dot={collapsed} />}
                  {/* The one work badge: everything the Inbox can clear. */}
                  {item.url === "/app/inbox" && (
                    <NavBadge
                      count={endorsementActionCount + incomingCount + portfolioCount}
                      label="waiting on you"
                      dot={collapsed}
                    />
                  )}
                </NavRow>
              ))}
            </div>
          </>
        )}
      </nav>

      <div className={cn("border-t border-sidebar-border", collapsed ? "p-2" : "p-3")}>
        {collapsed && !isAdmin && business && (
          <Link
            to="/app/profile"
            onClick={onNavigate}
            title={business.name}
            aria-label={business.name}
            className="mx-auto mb-1 flex h-8 w-8 items-center justify-center rounded-md bg-accent text-sm font-semibold text-accent-foreground"
          >
            {business.name.charAt(0)}
          </Link>
        )}
        {!collapsed && !isAdmin && !business && (
          <div className="flex min-w-0 flex-col rounded-lg px-2 py-2 text-left">
            <span className="truncate text-sm font-medium text-sidebar-foreground">
              {claim?.business?.name ?? "No business yet"}
            </span>
            <Link
              to="/app"
              className="truncate text-xs text-muted-foreground hover:text-sidebar-foreground"
            >
              {claim?.status === "pending"
                ? "Claim pending review"
                : claim?.status === "rejected"
                  ? "Claim not approved"
                  : "Claim your business"}
            </Link>
          </div>
        )}
        {!collapsed && !isAdmin && business && (
          <>
            <div className="flex items-center gap-2 rounded-lg px-2 py-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent text-sm font-semibold text-accent-foreground">
                {business.name.charAt(0)}
              </div>
              <div className="flex min-w-0 flex-col text-left">
                <span className="truncate text-sm font-medium text-sidebar-foreground">
                  {business.name}
                </span>
                <Link
                  to="/app/settings/verification"
                  className="truncate text-xs text-muted-foreground hover:text-sidebar-foreground"
                >
                  {verificationLevelLabel[business.verificationLevel] ??
                    business.verificationLevel}
                  {business.ssm ? ` · ${business.ssm}` : ""}
                </Link>
              </div>
            </div>
            {/* Billing metadata, NOT a third trust signal — see the
                membershipTier comment in schema.prisma. The one axis on this
                page that was BOUGHT rather than earned, and it has to LOOK
                bought.

                Three shapes, three meanings, and they must stay distinct:
                  verification level — circular mark, bold sans, yellow/ink
                  endorsement level        — rounded-full pill, inline icon
                  membership tier    — squared rounded-sm mono chip, muted

                Squared rather than the circular mark VerificationBadge uses
                or the pill EndorsementBadge uses, so it can't be misread as a rank
                alongside the verification level shown directly above it.
                Both chips stay muted for the same reason: the yellow this
                first used is VerificationIcon's "verified" colour, which one
                line under "ABRI Verified" read as a second trust mark.

                The Aug 2026 rename made the shapes matter MORE, not less.
                Two of the three axes are now both called levels, so the
                typography is what tells a reader which one earned nothing
                and which one was paid for. */}
            {membershipTierLabel[business.membershipTier] && (
              <div className="mt-1 flex items-center gap-2 px-2 py-1.5">
                <Link
                  to="/app/settings/plan"
                  className="rounded-sm border border-border px-1.5 py-0.5 font-mono text-[10px] tracking-[0.08em] text-muted-foreground uppercase hover:text-sidebar-foreground"
                >
                  {membershipTierLabel[business.membershipTier]}
                </Link>
                {business.isFoundingMember && (
                  <span className="rounded-sm border border-border px-1.5 py-0.5 font-mono text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
                    Founding
                  </span>
                )}
                {/* Not for Founding members: they pay nothing while the
                    founding period lasts, so there is nothing to upgrade to. */}
                {canUpgradeFromMembershipTier(business.membershipTier) && business.membershipTierGrant !== "founding" && (
                  <Link
                    to="/app/settings/plan"
                    className="ml-auto text-xs font-medium text-muted-foreground hover:text-sidebar-foreground"
                  >
                    Upgrade
                  </Link>
                )}
              </div>
            )}
          </>
        )}
        {!isAdmin && business && (
          <Link
            to="/app/settings"
            onClick={onNavigate}
            title={collapsed ? "Settings" : undefined}
            aria-label={collapsed ? "Settings" : undefined}
            className={cn(
              "mt-1 flex w-full items-center gap-2 rounded-lg py-2 text-left text-sm font-medium",
              collapsed ? "justify-center" : "px-2.5",
              pathname.startsWith("/app/settings")
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <Settings className="h-4 w-4" />
            {!collapsed && "Settings"}
          </Link>
        )}
        <button
          type="button"
          onClick={onSignOut}
          title={collapsed ? "Sign out" : undefined}
          aria-label={collapsed ? "Sign out" : undefined}
          className={cn(
            "mt-1 flex w-full items-center gap-2 rounded-lg py-2 text-left text-sm font-medium text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            collapsed ? "justify-center" : "px-2.5",
          )}
        >
          <LogOut className="h-4 w-4" />
          {!collapsed && "Sign out"}
        </button>
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            title={collapsed ? "Expand menu" : "Collapse menu"}
            aria-label={collapsed ? "Expand menu" : "Collapse menu"}
            className={cn(
              "mt-1 flex w-full items-center gap-2 rounded-lg py-2 text-left text-sm font-medium text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              collapsed ? "justify-center" : "px-2.5",
            )}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            {!collapsed && "Collapse"}
          </button>
        )}
      </div>
    </>
  );
}

function AppSidebar({ mobileOpen, onCloseMobile, collapsed = false, onToggleCollapsed }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { business, claim, isAdmin, logout } = useAuth();
  const { unreadCount, endorsementActionCount, portfolioCount } =
    useNotifications();
  // Requests waiting on THIS member, for the Network badge. Read here rather
  // than inside NavSection so the sidebar has one place that talks to
  // contexts, matching how the other two counts arrive.
  const { incoming } = useConnections();

  // Navigates BEFORE flipping the auth flag, and the order is the whole
  // point. Letting ProtectedRoute do the redirect (which is what this used
  // to do) means it also records state.from = wherever you were standing —
  // and that `from` outlives the session, so the NEXT person to log in on
  // this browser gets dropped onto the last person's page. Leaving from
  // /login ourselves means ProtectedRoute is already unmounted when
  // isAuthenticated flips, so nothing is recorded.
  //
  // A `from` still gets written for the involuntary cases (a deep link
  // opened while logged out, an expired cookie on reload), which is the
  // case it exists to serve: those really should resume where you were
  // headed. Signing out is not that.
  function handleSignOut() {
    navigate("/login", { replace: true });
    logout();
  }

  return (
    <>
      <aside
        className={cn(
          "hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:shrink-0 lg:flex-col lg:border-r lg:border-sidebar-border lg:bg-sidebar",
          collapsed ? "lg:w-16" : "lg:w-64",
        )}
      >
        <SidebarNav
          collapsed={collapsed}
          onToggleCollapsed={onToggleCollapsed}
          pathname={pathname}
          business={business}
          claim={claim}
          isAdmin={isAdmin}
          unreadCount={unreadCount}
          endorsementActionCount={endorsementActionCount}
          portfolioCount={portfolioCount}
          incomingCount={incoming.length}
          onSignOut={handleSignOut}
        />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={onCloseMobile}
          />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-sidebar shadow-lg">
            <button
              type="button"
              aria-label="Close menu"
              onClick={onCloseMobile}
              className="absolute top-4 right-3 rounded-md p-1.5 text-muted-foreground hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarNav
              pathname={pathname}
              onNavigate={onCloseMobile}
              business={business}
          claim={claim}
              isAdmin={isAdmin}
              unreadCount={unreadCount}
              endorsementActionCount={endorsementActionCount}
              portfolioCount={portfolioCount}
              incomingCount={incoming.length}
              onSignOut={handleSignOut}
            />
          </aside>
        </div>
      )}
    </>
  );
}

export { AppSidebar };
