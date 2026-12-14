import { AuthGate } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <AppShell>{children}</AppShell>
    </AuthGate>
  );
}
