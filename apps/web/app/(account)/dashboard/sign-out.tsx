"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      className="btn secondary"
      onClick={async () => {
        await createClient().auth.signOut();
        router.replace("/sign-in");
        router.refresh();
      }}
      type="button"
    >
      Sign out
    </button>
  );
}
