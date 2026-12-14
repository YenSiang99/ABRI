import { useState } from "react";

import { API_URL } from "@/lib/api/client";
import { cn } from "@/lib/utils";

// A business's logo in the tile its card already draws, or that tile's own
// initials when there is no logo or it fails to load. `className` is the
// tile (size, radius, colours); `children` is the fallback content.
//
// The logo sits on white with a little padding whatever the theme: most are
// app icons or favicons drawn for a light background, and a transparent one
// would vanish on the dark tile.
function BusinessLogo({ business, className, children }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const url = business?.logoUrl;

  if (!url || failedUrl === url) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className={cn(className, "overflow-hidden bg-white p-1 dark:bg-white")}>
      <img
        src={`${API_URL}${url}`}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailedUrl(url)}
        className="h-full w-full object-contain"
      />
    </div>
  );
}

export { BusinessLogo };
