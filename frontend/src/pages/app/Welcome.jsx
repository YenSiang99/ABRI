import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";

import { AbriLogo } from "@/components/layout/AbriLogo";
import { BusinessLogo } from "@/components/business/BusinessLogo";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/toaster";
import { useAuth } from "@/context/AuthContext";
import { fetchMatches, saveAnswers } from "@/lib/api/answers";
import { fetchServiceCatalogue } from "@/lib/api/serviceCatalogue";
import { BUSINESS_CATEGORIES } from "@/lib/businessVocab";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { CLAIMED } from "@/lib/verificationLevels";
import { GOALS, LOOKING_FOR_MAX, SELLS_TO, TEAM_SIZES } from "@/lib/welcome";

// The first thing a member sees: a few questions about their business, one a
// page, all taps and all skippable. Each page saves as they go. AppLayout
// sends them here once; Settings links back to change an answer.

const asOptions = (values) => values.map((v) => ({ key: v, label: v }));

function Chips({ options, value, onChange, max, label }) {
  const many = Array.isArray(value);
  const isOn = (key) => (many ? value.includes(key) : value === key);
  function press(key) {
    if (!many) return onChange(value === key ? null : key);
    if (isOn(key)) return onChange(value.filter((v) => v !== key));
    if (max && value.length >= max) return toast.error(`Pick up to ${max}`);
    onChange([...value, key]);
  }
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={isOn(o.key)}
          onClick={() => press(o.key)}
          className={cn(
            "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[15px] font-medium transition-colors",
            isOn(o.key)
              ? "border-yellow bg-yellow text-yellow-ink"
              : "border-border bg-card text-foreground hover:border-foreground/40",
          )}
        >
          {isOn(o.key) && <Check className="h-4 w-4" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Services({ category, value, onChange }) {
  const [offered, setOffered] = useState(null);
  useEffect(() => {
    let live = true;
    fetchServiceCatalogue(category)
      .then((d) => live && setOffered(d.services))
      .catch(() => live && setOffered([]));
    return () => {
      live = false;
    };
  }, [category]);
  if (!offered) return <p className="text-muted-foreground">Loading…</p>;
  // What's already on their profile stays, whatever list it came from.
  return <Chips label="Services" options={asOptions([...new Set([...offered, ...value])])} value={value} onChange={onChange} />;
}

// What to do first, from what they said they want, and who they could meet.
function Finished({ business, goals }) {
  const [matches, setMatches] = useState([]);
  useEffect(() => {
    let live = true;
    fetchMatches()
      .then((rows) => live && setMatches(rows.slice(0, 3)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const unverified = business.verificationLevel === CLAIMED && !business.ssm;
  const others = GOALS.filter((g) => g.key !== "trust");
  const wanted = others.filter((g) => goals.includes(g.key));
  // Verification opens up the rest, so it's first for everyone without it.
  // Always at least two places to go.
  const steps = [...(unverified ? GOALS.filter((g) => g.key === "trust") : []), ...wanted].slice(0, 3);
  for (const g of others) if (steps.length < 2 && !steps.includes(g)) steps.push(g);

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">You&rsquo;re all set</h1>
      <p className="mt-3 text-lg text-muted-foreground">Good places to start:</p>
      <ul className="mt-6 space-y-3">
        {steps.map((s, i) => (
          <li key={s.key}>
            <Link
              to={s.to}
              className={cn(
                "group flex items-center justify-between rounded-2xl border px-5 py-4 text-base font-semibold transition-colors",
                i === 0
                  ? "border-yellow bg-yellow text-yellow-ink"
                  : "border-border bg-card text-foreground hover:border-foreground/40",
              )}
            >
              {s.next}
              <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
      {matches.length > 0 && (
        <>
          <h2 className="mt-10 text-base font-semibold text-foreground">Businesses you might want to meet</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {matches.map((b) => (
              <Link
                key={b.id}
                to={`/app/business/${b.id}`}
                className="rounded-2xl border border-border bg-card p-4 transition-colors hover:border-foreground/40"
              >
                <BusinessLogo
                  business={b}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-secondary font-semibold text-foreground"
                >
                  {b.name.charAt(0)}
                </BusinessLogo>
                <div className="mt-3 truncate text-sm font-semibold text-foreground">{b.name}</div>
                <div className="truncate text-xs text-muted-foreground">{b.category}</div>
              </Link>
            ))}
          </div>
        </>
      )}
      <Button size="lg" variant="outline" className="mt-10" render={<Link to="/app" />} nativeButton={false}>
        Go to Home
      </Button>
    </>
  );
}

function Welcome() {
  const { business, isAdmin } = useAuth();
  if (isAdmin || !business) return <Navigate to="/app" replace />;
  return <Questions business={business} />;
}

function Questions({ business }) {
  const { refreshAccount } = useAuth();
  const navigate = useNavigate();
  const saved = business.answers;
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState({
    category: saved?.category ?? business.category,
    services: business.services ?? [],
    teamSize: saved?.teamSize ?? null,
    sellsTo: saved?.sellsTo ?? [],
    goals: saved?.goals ?? [],
    lookingFor: saved?.lookingFor ?? [],
  });
  const set = (key) => (value) => setV((cur) => ({ ...cur, [key]: value }));

  // Dialog-free, but the toasts and colours follow the app's theme.
  useEffect(() => {
    document.body.classList.add("app-theme");
    return () => document.body.classList.remove("app-theme");
  }, []);

  const steps = [
    {
      keys: ["category"],
      title: `What kind of business is ${business.name}?`,
      body: <Chips label="Kind of business" options={asOptions(BUSINESS_CATEGORIES)} value={v.category} onChange={set("category")} />,
    },
    {
      keys: ["services"],
      title: "What do you offer?",
      hint: "These show on your profile, so the right businesses find you.",
      body: <Services key={v.category} category={v.category ?? business.category} value={v.services} onChange={set("services")} />,
    },
    {
      keys: ["teamSize", "sellsTo"],
      title: "Which best describes you?",
      body: (
        <div className="space-y-8">
          <div>
            <h2 className="mb-3 text-base font-semibold text-foreground">How big is your team?</h2>
            <Chips label="Team size" options={TEAM_SIZES} value={v.teamSize} onChange={set("teamSize")} />
          </div>
          <div>
            <h2 className="mb-3 text-base font-semibold text-foreground">Who do you sell to?</h2>
            <Chips label="Who you sell to" options={SELLS_TO} value={v.sellsTo} onChange={set("sellsTo")} />
          </div>
        </div>
      ),
    },
    {
      keys: ["goals"],
      title: "What do you want from ABRI?",
      hint: "Pick as many as you like.",
      body: <Chips label="What you want from ABRI" options={GOALS} value={v.goals} onChange={set("goals")} />,
    },
    {
      keys: ["lookingFor"],
      title: "Who would you like to meet?",
      hint: `Pick up to ${LOOKING_FOR_MAX}. Other businesses don't see this.`,
      body: (
        <Chips
          label="Kinds of business to meet"
          options={asOptions(BUSINESS_CATEGORIES)}
          value={v.lookingFor}
          onChange={set("lookingFor")}
          max={LOOKING_FOR_MAX}
        />
      ),
    },
  ];
  const finished = step === steps.length;
  const last = step === steps.length - 1;
  const current = steps[step];

  async function save(fields, then) {
    setBusy(true);
    try {
      await saveAnswers(fields);
      if (fields.done) await refreshAccount();
      then();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function next() {
    const fields = Object.fromEntries(current.keys.map((k) => [k, v[k]]));
    save(last ? { ...fields, done: true } : fields, () => {
      setStep(step + 1);
      window.scrollTo(0, 0);
    });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 pt-6">
        <AbriLogo className="h-12" />
        {!finished && (
          <Button variant="ghost" disabled={busy} onClick={() => save({ done: true }, () => navigate("/app"))}>
            Skip
          </Button>
        )}
      </header>
      {!finished && (
        <div
          role="progressbar"
          aria-label="Questions answered"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={step + 1}
          className="mx-auto mt-6 flex w-full max-w-3xl gap-1.5 px-6"
        >
          {steps.map((s, i) => (
            <span key={s.title} className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= step ? "bg-yellow" : "bg-secondary")} />
          ))}
        </div>
      )}
      <main key={step} className="mx-auto w-full max-w-3xl flex-1 px-6 py-10 duration-300 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none sm:py-14">
        {finished ? (
          <Finished business={business} goals={v.goals} />
        ) : (
          <>
            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{current.title}</h1>
            {current.hint && <p className="mt-3 text-base text-muted-foreground">{current.hint}</p>}
            <div className="mt-8">{current.body}</div>
          </>
        )}
      </main>
      {!finished && (
        <footer className="sticky bottom-0 border-t border-border bg-background/95 backdrop-blur">
          <div className="mx-auto flex w-full max-w-3xl items-center justify-between px-6 py-4">
            <Button variant="ghost" className={step ? "" : "invisible"} disabled={busy} onClick={() => setStep(step - 1)}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <Button size="lg" disabled={busy} onClick={next}>
              {last ? "Finish" : "Continue"}
            </Button>
          </div>
        </footer>
      )}
      <Toaster />
    </div>
  );
}

export { Welcome };
