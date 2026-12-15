import { useState } from "react";

import { API_URL } from "@/lib/api/client";
import { personInitials } from "@/lib/initials";
import { cn } from "@/lib/utils";

// A person's round photo, or their initials when they haven't added one or it
// fails to load. The person, not the company: that is BusinessLogo. `person`
// is { name, photoUrl }; `className` gives the size, colours and text size.
function PersonPhoto({ person, className }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const url = person?.photoUrl;
  const tile = cn("grid flex-none place-items-center overflow-hidden rounded-full", className);

  if (!url || failedUrl === url) {
    return <div className={tile}>{personInitials(person?.name ?? "")}</div>;
  }
  return (
    <div className={tile}>
      <img
        src={`${API_URL}${url}`}
        alt=""
        decoding="async"
        onError={() => setFailedUrl(url)}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

export { PersonPhoto };
