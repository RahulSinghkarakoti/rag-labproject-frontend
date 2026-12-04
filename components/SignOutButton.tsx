"use client";

import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";
import { authApi } from "@/lib/api/auth";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

export function SignOutButton() {
  const handleSignOut = async () => {
    try {
      await authApi.logout();
    } catch {
      // Backend logout is best-effort before client signout
    } finally {
      await signOut({ redirectTo: "/login" });
    }
  };

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          tooltip="Sign out"
          onClick={handleSignOut}
          className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950 dark:hover:text-red-300"
        >
          <LogOut />
          <span>Sign out</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}