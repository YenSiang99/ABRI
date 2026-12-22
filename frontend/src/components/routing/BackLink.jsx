import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// "Back" that returns you to where you came from.
//
// 1. A link that said where it came from (state={{ from, label }}) wins: it
//    can name the page ("Back to card").
// 2. Otherwise, if you got here by clicking around ABRI, go back one step in
//    history, wherever that was: Home, Inbox, an opportunity, the directory.
// 3. Only a page opened cold (a shared link, a tap, a refresh in a new tab)
//    falls back to `fallback`.
function useBack(fallback) {
  const location = useLocation();
  const navigate = useNavigate();
  if (location.state?.from) {
    return { to: location.state.from, label: location.state.label ?? "Back" };
  }
  // react-router keeps the position in its own history entries; above 0 means
  // there's a page of ours to return to.
  const idx = typeof window !== "undefined" ? window.history.state?.idx : 0;
  if (idx > 0) return { onClick: () => navigate(-1), label: "Back" };
  return fallback;
}

const BASE =
  "inline-flex items-center gap-1.5 text-sm font-bold text-grey-600 hover:text-ink dark:text-muted-foreground dark:hover:text-foreground";

function BackLink({ fallback, className }) {
  const back = useBack(fallback);
  const content = (
    <>
      <ArrowLeft className="size-4" />
      {back.label}
    </>
  );
  if (back.onClick) {
    return (
      <button type="button" onClick={back.onClick} className={cn(BASE, className)}>
        {content}
      </button>
    );
  }
  return (
    <Link to={back.to} className={cn(BASE, className)}>
      {content}
    </Link>
  );
}

export { BackLink };
