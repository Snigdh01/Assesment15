"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Check, Info, Loader2, X } from "lucide-react";

export function cn(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "violet";

const toneClasses: Record<Tone, string> = {
  neutral: "bg-black/[0.055] text-black/65 ring-black/5",
  success: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/15",
  warning: "bg-amber-500/10 text-amber-700 ring-amber-500/15",
  danger: "bg-rose-500/10 text-rose-700 ring-rose-500/15",
  info: "bg-blue-500/10 text-blue-700 ring-blue-500/15",
  violet: "bg-violet-500/10 text-violet-700 ring-violet-500/15"
};

const statusTone: Record<string, Tone> = {
  active: "success",
  completed: "success",
  released: "success",
  passed: "success",
  delivered: "success",
  dispatched: "info",
  approved: "success",
  received: "success",
  posted: "success",
  sent: "info",
  acknowledged: "info",
  in_progress: "info",
  planned: "neutral",
  draft: "neutral",
  ready: "warning",
  pending: "warning",
  reserved: "violet",
  quality_hold: "warning",
  on_hold: "warning",
  suspended: "danger",
  rejected: "danger",
  failed: "danger",
  cancelled: "danger",
  low: "neutral",
  normal: "neutral",
  high: "warning",
  urgent: "danger"
};

export function Badge({
  children,
  tone,
  status,
  className
}: {
  children?: ReactNode;
  tone?: Tone;
  status?: string;
  className?: string;
}) {
  const resolved = tone ?? (status ? statusTone[status] ?? "neutral" : "neutral");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium capitalize ring-1 ring-inset",
        toneClasses[resolved],
        className
      )}
    >
      {status ? <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" /> : null}
      {children ?? status?.replace(/_/g, " ")}
    </span>
  );
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  loading,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "success";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}) {
  const variants = {
    primary: "bg-ink text-white hover:bg-black/85 shadow-sm",
    secondary: "bg-white text-ink ring-1 ring-black/10 hover:bg-black/[0.03]",
    ghost: "text-black/65 hover:bg-black/[0.05] hover:text-ink",
    danger: "bg-rose-600 text-white hover:bg-rose-700",
    success: "bg-emerald-600 text-white hover:bg-emerald-700"
  };
  const sizes = {
    sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
    md: "h-10 px-4 text-sm rounded-xl gap-2",
    lg: "h-12 px-6 text-sm rounded-2xl gap-2"
  };
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={cn(
        "inline-flex items-center justify-center font-medium transition-all duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45",
        variants[variant],
        sizes[size],
        className
      )}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function Card({
  children,
  className,
  hover = false
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-black/[0.06] bg-white",
        hover && "transition-shadow duration-300 hover:shadow-[0_18px_50px_rgba(0,0,0,0.07)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? (
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-black/40">{eyebrow}</p>
        ) : null}
        <h1 className="text-[28px] font-semibold tracking-[-0.035em] text-ink sm:text-[34px]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-black/50">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
  tone = "neutral"
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: Tone;
}) {
  return (
    <Card hover className="p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] font-medium text-black/45">{label}</p>
        {icon ? (
          <span className={cn("grid h-8 w-8 place-items-center rounded-xl", toneClasses[tone])}>{icon}</span>
        ) : null}
      </div>
      <p className="mt-3 text-[26px] font-semibold tracking-[-0.035em] tabular-nums text-ink">{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-black/40">{hint}</p> : null}
    </Card>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-black/[0.04] text-black/30">
        {icon ?? <Info className="h-5 w-5" />}
      </div>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-xs leading-relaxed text-black/45">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-rose-500/10 text-rose-600">
        <AlertTriangle className="h-5 w-5" />
      </span>
      <p className="max-w-md text-sm text-black/60">{message}</p>
      {retry ? (
        <Button variant="secondary" size="sm" onClick={retry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-black/[0.055]", className)} />;
}

export function TableShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-2xl border border-black/[0.06] bg-white", className)}>
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">{children}</table>
      </div>
    </div>
  );
}

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th
      className={cn(
        "sticky top-0 z-10 border-b border-black/[0.06] bg-white/95 px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-black/40 backdrop-blur",
        className
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn("border-b border-black/[0.045] px-4 py-3.5 align-middle text-[13px] text-black/70", className)}>{children}</td>;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = "max-w-lg"
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handler);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/45 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.99 }}
            transition={{ type: "spring", stiffness: 320, damping: 30 }}
            className={cn("w-full overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl", width)}
          >
            <div className="flex items-start justify-between gap-4 border-b border-black/[0.06] px-6 py-5">
              <div>
                <h2 className="text-lg font-semibold tracking-[-0.02em]">{title}</h2>
                {description ? <p className="mt-1 text-xs text-black/45">{description}</p> : null}
              </div>
              <button
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-full text-black/40 transition hover:bg-black/[0.05] hover:text-black"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-y-auto scrollbar-thin px-6 py-5">{children}</div>
            {footer ? <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] bg-black/[0.015] px-6 py-4">{footer}</div> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export function Field({
  label,
  hint,
  children,
  className
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 flex items-baseline justify-between gap-2 text-[12px] font-medium text-black/60">
        {label}
        {hint ? <span className="text-[10px] font-normal text-black/35">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

const controlClass =
  "w-full rounded-xl border border-black/10 bg-white px-3 py-2.5 text-sm text-ink outline-none transition placeholder:text-black/25 focus:border-azure/60 focus:ring-4 focus:ring-azure/10";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(controlClass, className)} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cn(controlClass, "appearance-none bg-white pr-8", className)}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(controlClass, "min-h-[84px] resize-y", className)} />;
}

type ToastKind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

const ToastContext = createContext<{ push: (kind: ToastKind, message: string) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((kind: ToastKind, message: string) => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, kind, message }]);
    window.setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id));
    }, 4800);
  }, []);

  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[200] flex w-full max-w-md -translate-x-1/2 flex-col gap-2 px-4 sm:left-auto sm:right-5 sm:translate-x-0">
        <AnimatePresence>
          {items.map((item) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-2xl"
            >
              <span
                className={cn(
                  "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full",
                  item.kind === "success" && "bg-emerald-500/20 text-emerald-300",
                  item.kind === "error" && "bg-rose-500/20 text-rose-300",
                  item.kind === "info" && "bg-blue-500/20 text-blue-300"
                )}
              >
                {item.kind === "success" ? <Check className="h-3 w-3" /> : item.kind === "error" ? <AlertTriangle className="h-3 w-3" /> : <Info className="h-3 w-3" />}
              </span>
              <p className="leading-snug text-white/90">{item.message}</p>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-xs text-black/40">
      <Loader2 className="h-4 w-4 animate-spin" />
      {label}…
    </div>
  );
}
