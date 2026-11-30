"use client";

import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { LogoutIcon } from "@/components/icons";

export function LogoutButton() {
  const router = useRouter();

  async function logout() {
    await signOut({ redirect: false });
    router.replace("/login");
    router.refresh();
  }

  return (
    <button aria-label="Sign out" className="icon-button" onClick={logout} title="Sign out" type="button">
      <LogoutIcon size={20} />
    </button>
  );
}
