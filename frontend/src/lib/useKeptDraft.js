import { useEffect, useRef } from "react";

import { noteUnfinished } from "@/lib/api/mail";
import { clearDraft, saveDraft } from "@/lib/drafts";

// Keeps what a member is writing on this device, so leaving halfway loses
// nothing, and tells ABRI that something was left (not what) so one email can
// remind them.
//   value: the form. started: whether there is enough in it to be worth keeping.
const PAUSE_MS = 1200;

function useKeptDraft({ businessId, name, kind, noteKey, value, started }) {
  const kept = useRef(false);
  const json = JSON.stringify(value);

  useEffect(() => {
    if (!businessId) return;
    // Emptied after it was kept: sent, or they changed their mind.
    if (!started) {
      if (!kept.current) return;
      kept.current = false;
      clearDraft(businessId, name);
      noteUnfinished(kind, { key: noteKey, done: true });
      return;
    }
    const timer = setTimeout(() => {
      if (!saveDraft(businessId, name, JSON.parse(json))) return;
      if (!kept.current) noteUnfinished(kind, { key: noteKey });
      kept.current = true;
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [businessId, name, kind, noteKey, json, started]);
}

export { useKeptDraft };
