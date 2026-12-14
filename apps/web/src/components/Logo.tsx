import { cn } from "./ui";

export function Logo({ dark = false, className }: { dark?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="relative grid h-8 w-8 place-items-center overflow-hidden rounded-[10px] bg-ink text-white shadow-sm">
        <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden>
          <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.55" />
          <ellipse cx="16" cy="16" rx="14" ry="5.4" fill="none" stroke="currentColor" strokeWidth="1.2" transform="rotate(-28 16 16)" />
          <ellipse cx="16" cy="16" rx="14" ry="5.4" fill="none" stroke="currentColor" strokeWidth="1.2" transform="rotate(32 16 16)" opacity="0.8" />
          <circle cx="16" cy="16" r="3.1" fill="currentColor" />
        </svg>
      </span>
      <span className={cn("text-[17px] font-semibold tracking-[-0.035em]", dark ? "text-white" : "text-ink")}>
        SupplySphere
      </span>
    </span>
  );
}
