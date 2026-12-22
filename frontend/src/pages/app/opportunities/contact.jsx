import { Mail, MessageCircle, Phone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// How a replier wants to be reached. The talking happens off ABRI: a reply
// carries one way in, and the poster's button opens it (WhatsApp with the post
// named, the phone's dialler, or a new email).

const CONTACT_METHODS = [
  { value: "whatsapp", label: "WhatsApp", action: "WhatsApp", icon: MessageCircle },
  { value: "phone", label: "Phone call", action: "Call", icon: Phone },
  { value: "email", label: "Email", action: "Email", icon: Mail },
];
const METHOD = Object.fromEntries(CONTACT_METHODS.map((m) => [m.value, m]));

// wa.me wants the number with its country code and nothing else; a Malaysian
// number typed the local way (012-345 6789) gets 60 in front.
function waNumber(value) {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("0") ? `6${digits}` : digits;
}

function contactHref(method, value, title) {
  if (method === "whatsapp") {
    return `https://wa.me/${waNumber(value)}?text=${encodeURIComponent(`Hi, about your reply to "${title}" on ABRI.`)}`;
  }
  if (method === "phone") return `tel:${value.replace(/[^\d+]/g, "")}`;
  return `mailto:${value}?subject=${encodeURIComponent(`${title} (ABRI)`)}`;
}

// "WhatsApp 012-345 6789" as a button that opens it.
function ContactButton({ reply, title, size = "sm", className }) {
  const m = METHOD[reply.contactMethod];
  if (!m || !reply.contactValue) return null;
  const Icon = m.icon;
  return (
    <Button
      size={size}
      variant="outline"
      className={className}
      nativeButton={false}
      render={
        <a
          href={contactHref(reply.contactMethod, reply.contactValue, title)}
          target={reply.contactMethod === "whatsapp" ? "_blank" : undefined}
          rel="noreferrer"
        />
      }
    >
      <Icon className="h-4 w-4" /> {m.action}
      <span className="font-normal text-muted-foreground">{reply.contactValue}</span>
    </Button>
  );
}

// The replier's side: pick a way in, then the number or address. `values`
// holds one per method, so switching back and forth keeps what was typed.
function ContactField({ method, values, onMethod, onValue }) {
  const m = METHOD[method];
  return (
    <div className="space-y-2">
      <div>
        <div className="text-sm font-medium text-foreground">How should they reach you?</div>
        <p className="text-xs text-muted-foreground">
          They'll contact you here to talk it through. Only they see it.
        </p>
      </div>
      <div role="radiogroup" aria-label="How they should reach you" className="flex flex-wrap gap-2">
        {CONTACT_METHODS.map((c) => {
          const Icon = c.icon;
          const on = c.value === method;
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onMethod(c.value)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors",
                on ? "border-foreground bg-foreground text-background" : "border-border text-foreground hover:bg-secondary",
              )}
            >
              <Icon className="h-4 w-4" /> {c.label}
            </button>
          );
        })}
      </div>
      <input
        aria-label={method === "email" ? "Your email" : "Your number"}
        type={method === "email" ? "email" : "tel"}
        inputMode={method === "email" ? "email" : "tel"}
        value={values[method] ?? ""}
        onChange={(e) => onValue(e.target.value)}
        maxLength={120}
        placeholder={method === "email" ? "you@yourbusiness.com" : "e.g. 012-345 6789"}
        className="h-10 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:max-w-sm"
      />
      {m && method !== "email" && (
        <p className="text-xs text-muted-foreground">
          {method === "whatsapp" ? "The number your WhatsApp is on." : "A number they can call in office hours."}
        </p>
      )}
    </div>
  );
}

export { ContactButton, ContactField };
