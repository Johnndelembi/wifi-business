import type { ReactNode } from "react";
import { AlwaysDark } from "@/components/ui/always-dark";

/** Sign-in and sign-up are always dark before anyone has a saved account preference. */
export default function SignedOutLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AlwaysDark />
      {children}
    </>
  );
}
