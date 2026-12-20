import { Link, Navigate, useLocation } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { SectionLayout } from "@/components/app/SectionLayout";
import { useConnections } from "@/context/ConnectionsContext";

// The two sections that are only a header and tabs. Profile and Settings
// have their own files because they carry more than that.

function NetworkSection() {
  const { accepted } = useConnections();
  return (
    <SectionLayout
      title="Network"
      width="max-w-7xl"
      description="The businesses you know, and who vouches for whom."
      tabs={[
        { to: "/app/network/connections", label: accepted?.length ? `Connections (${accepted.length})` : "Connections" },
        { to: "/app/network/endorsements", label: "Endorsements" },
      ]}
    />
  );
}

function DirectorySection() {
  return (
    <SectionLayout
      title="Directory"
      width="max-w-7xl"
      description="Find a business, or check one before you work with them."
      tabs={[
        { to: "/app/directory", end: true, label: "Search" },
        { to: "/app/directory/checked", label: "Recently checked" },
      ]}
    />
  );
}

// <Navigate> that can carry the query string along, for old addresses
// whose ?tab= still means something at the new one.
function Redirect({ to, keepQuery = false }) {
  const { search } = useLocation();
  return <Navigate to={keepQuery ? `${to}${search}` : to} replace />;
}

// /app/checks was "Checks & viewers"; its two halves now live in two places.
function ChecksRedirect() {
  const { search } = useLocation();
  const viewers = new URLSearchParams(search).get("tab") === "viewers";
  return <Navigate to={viewers ? "/app/profile/viewers" : "/app/directory/checked"} replace />;
}

// An /app address that doesn't exist. It used to render an empty page.
function AppNotFound() {
  return (
    <div className="mx-auto max-w-xl px-6 py-24">
      <h1 className="text-3xl font-semibold tracking-tight text-foreground">This page doesn&rsquo;t exist</h1>
      <p className="mt-2 text-[15px] text-muted-foreground">
        The link may be old, or the page may have moved when the menu changed.
      </p>
      <Button className="mt-6" render={<Link to="/app" />} nativeButton={false}>
        Go to Home
      </Button>
    </div>
  );
}

export { NetworkSection, DirectorySection, Redirect, ChecksRedirect, AppNotFound };
