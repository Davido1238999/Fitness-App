import { redirect } from "next/navigation";
import { loadShell } from "@/lib/admin/data";
import { can, PERMISSIONS, ROLE_LABELS, type Permission } from "@/lib/admin/permissions";
import { ToastProvider } from "../../_ui/toast";
import { Shell } from "./shell";

/* Server part of the shell: who is signed in and which sections they may open. */
export async function AdminFrame({ children }: { children: React.ReactNode }) {
  const { admin, demo } = await loadShell();
  // An invited admin signs in with a one-time link; before anything else they choose a password.
  if (admin.needsPassword) redirect("/admin/password");
  const perms = PERMISSIONS.filter((p) => can(admin.role, p)) as Permission[];
  return (
    <ToastProvider>
      <Shell
        admin={{ name: admin.displayName || admin.email, email: admin.email, roleLabel: ROLE_LABELS[admin.role], role: admin.role }}
        perms={perms}
        demo={demo}
      >
        {children}
      </Shell>
    </ToastProvider>
  );
}
