import { Menu } from "@base-ui/react/menu";
import { MoreHorizontal } from "lucide-react";

import { cn } from "@/lib/utils";

// The "⋯" button and its menu: where rare actions on a thing live (close,
// cancel, delete), so they don't sit on the page as a panel inviting a click.
// items: [{ label, onClick, destructive }]
function MoreMenu({ label = "More options", items, className }) {
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={label}
        title={label}
        className={cn(
          "flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground data-[popup-open]:bg-secondary data-[popup-open]:text-foreground",
          className,
        )}
      >
        <MoreHorizontal className="h-4 w-4" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Menu.Popup className="min-w-48 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg outline-none">
            {items.map((item) => (
              <Menu.Item
                key={item.label}
                onClick={item.onClick}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm outline-none select-none data-[highlighted]:bg-secondary",
                  item.destructive ? "text-destructive" : "text-foreground",
                )}
              >
                {item.icon && <item.icon className="h-4 w-4" />}
                {item.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export { MoreMenu };
