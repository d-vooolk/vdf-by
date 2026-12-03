import { ExtraShell } from "@/components/admin/ExtraShell";
import { countOpenServiceRequests } from "@/lib/service";
import { countWaitlistReady } from "@/lib/waitlist";

export default function ExtraLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ExtraShell counts={{ service: countOpenServiceRequests(), waitlist: countWaitlistReady() }}>{children}</ExtraShell>
  );
}
