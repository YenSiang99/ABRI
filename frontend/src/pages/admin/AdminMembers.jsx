import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { useAuth } from "@/context/AuthContext";
import { fetchMemberAnswers } from "@/lib/api/admin";
import { GOALS, SELLS_TO, TEAM_SIZES, labelOf } from "@/lib/welcome";

// What members said about their business when they first opened the app, added
// up, and the latest of them.
const QUESTIONS = [
  { key: "goals", title: "What they want from ABRI", options: GOALS },
  { key: "lookingFor", title: "Who they want to meet" },
  { key: "category", title: "Kind of business" },
  { key: "teamSize", title: "Team size", options: TEAM_SIZES },
  { key: "sellsTo", title: "Who they sell to", options: SELLS_TO },
];

const label = (options, value) => (options ? labelOf(options, value) : value);

function Bars({ title, options, rows, answered }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No answers yet.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.slice(0, 8).map(({ value, count }) => (
            <li key={value}>
              <div className="flex justify-between gap-3 text-sm text-foreground">
                <span>{label(options, value)}</span>
                <span className="tabular-nums text-muted-foreground">{count}</span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-secondary">
                <div className="h-2 rounded-full bg-yellow" style={{ width: `${(count / answered) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AdminMembers() {
  const { isAdmin } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    fetchMemberAnswers()
      .then((d) => live && setData(d))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [isAdmin]);

  if (!isAdmin) return <Navigate to="/app" replace />;

  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-foreground">Members</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {data ? `${data.answered} of ${data.members} members answered the welcome questions.` : error || "Loading…"}
      </p>
      {data && (
        <>
          <div className="mt-6 grid items-start gap-4 md:grid-cols-2">
            {QUESTIONS.map((q) => (
              <Bars key={q.key} title={q.title} options={q.options} rows={data.totals[q.key]} answered={data.answered} />
            ))}
          </div>
          {data.latest.length > 0 && (
            <>
              <h2 className="mt-10 text-base font-semibold text-foreground">Latest answers</h2>
              <ul className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {data.latest.map((r) => (
                  <li key={r.business.id} className="px-5 py-4 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link to={`/app/admin/businesses?id=${encodeURIComponent(r.business.id)}`} className="text-[15px] font-semibold text-foreground hover:underline">
                        {r.business.name}
                      </Link>
                      <span className="text-xs text-muted-foreground">{new Date(r.updatedAt).toLocaleDateString("en-MY")}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {[
                        r.category ?? r.business.category,
                        r.teamSize && `Team: ${labelOf(TEAM_SIZES, r.teamSize)}`,
                        r.sellsTo.length > 0 && `Sells to: ${r.sellsTo.map((s) => labelOf(SELLS_TO, s)).join(", ")}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {r.goals.length > 0 && <p className="mt-1 text-foreground">{r.goals.map((g) => labelOf(GOALS, g)).join(", ")}</p>}
                    {r.lookingFor.length > 0 && <p className="mt-1 text-foreground">Wants to meet: {r.lookingFor.join(", ")}</p>}
                    {r.differs && (
                      <p className="mt-2 w-fit rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs text-foreground">
                        Listed as {r.business.category}, says {r.category}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

export { AdminMembers };
