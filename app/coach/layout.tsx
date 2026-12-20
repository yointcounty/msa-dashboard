"use client";
import { T } from "../language-provider";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export default function CoachLayout({ children }: { children: React.ReactNode }) {
  const [isHeadCoach, setIsHeadCoach] = useState(false);

  useEffect(() => {
    let active = true;

    const refreshHeadCoach = async () => {
      const { data } = await supabase.auth.getUser();
      if (!active) return;
      if (!data.user) {
        setIsHeadCoach(false);
        return;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("email,role")
        .eq("id", data.user.id)
        .maybeSingle();

      if (!active) return;
      setIsHeadCoach(
        profile?.role === "coach" &&
          profile.email?.toLowerCase() === "jt@yointcounty.com",
      );
    };

    void refreshHeadCoach();
    const { data: authListener } = supabase.auth.onAuthStateChange(() => {
      window.setTimeout(() => void refreshHeadCoach(), 0);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  return (
    <>
      {children}
      {isHeadCoach && (
        <Link
          href="/coach/team"
          aria-label="Open coach profiles"
          style={{
            position: "fixed",
            right: 18,
            bottom: "max(18px, calc(10px + env(safe-area-inset-bottom)))",
            zIndex: 9999,
            borderRadius: 999,
            background: "#111",
            color: "#fff",
            padding: "11px 16px",
            fontSize: 13,
            fontWeight: 700,
            textDecoration: "none",
            boxShadow: "0 8px 28px rgba(0,0,0,.18)",
          }}
        > <T>{"Coach Profiles"}</T> </Link>
      )}
    </>
  );
}
