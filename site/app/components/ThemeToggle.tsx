import { Moon, Sun } from "lucide-react";

/** Its click is handled by client/main.ts. */
export function ThemeToggle() {
  return (
    <button type="button" className="icon-button needs-js" data-theme-toggle aria-label="Switch between light and dark" title="Switch between light and dark">
      <Moon className="size-[19px] dark:hidden" aria-hidden />
      <Sun className="hidden size-[19px] dark:block" aria-hidden />
    </button>
  );
}
