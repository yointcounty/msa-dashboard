"use client";
import { T, useLanguage } from "../../language-provider";

import Link from "next/link";
import { EditableText, EditablePhoto } from "../../portal-editor";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getAccount, signIn } from "../../lib/auth";
import AuthPhotoCarousel from "../photo-carousel";
import "../auth.css";

export default function LoginPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void getAccount().then((account) => {
      if (account) router.replace("/dashboard");
    });
  }, [router]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setStatus("");
    const data = new FormData(e.currentTarget);
    try {
      const profile = await signIn(
        String(data.get("email")),
        String(data.get("password")),
      );
      router.push(profile.role === "coach" ? "/coach" : "/dashboard");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to sign in.");
      setBusy(false);
    }
  }
  return (
    <main className="auth-shell">
      <section className="auth-visual">
        <EditablePhoto contentKey="auth.login.photo" label="Sign-in photo"
          src="/images/msa-real-login.jpg"
          alt="An MSA skater proudly holding his skateboard"
          fill
          priority
          sizes="(max-width: 900px) 100vw, 50vw"
        />
        <div className="auth-visual-copy">
          <EditableText as="h2" contentKey="auth.login.headline" label="login photo headline" accentLast>{"WELCOME BACK.\nYOUR PROGRESS."}</EditableText>
          <EditableText as="p" contentKey="auth.login.text.0" label="Keep up with schedules, milestones, and coach up">{"Keep up with schedules, milestones, and coach updates in one family-friendly place."}</EditableText>
        </div>
      </section>
      <section className="auth-panel">
        <AuthPhotoCarousel />
        <Link href="/" className="brand-lockup">
          <span className="brand-mark"> <T>{"MSA"}</T> </span>
          <span>
            <EditableText as="b" contentKey="auth.login.text.1" label="MIAMI SKATE">{"MIAMI SKATE"}</EditableText>
            <EditableText as="small" contentKey="auth.login.text.2" label="ACADEMY">{"ACADEMY"}</EditableText>
          </span>
        </Link>
        <Link href="/" className="back-link home-button">
          <ArrowLeft size={15} /> <T>{"Home"}</T> </Link>
        <div className="auth-card">
          <p className="eyebrow">
            <span /> <T>{"Parent portal"}</T> </p>
          <EditableText as="h1" contentKey="auth.login.text.3" label="SIGN IN.">{"SIGN IN."}</EditableText>
          <EditableText as="p" contentKey="auth.login.text.4" label="See what's next, celebrate every win, and pick u">{"See what's next, celebrate every win, and pick up right where your skater left off."}</EditableText>
          <form onSubmit={submit}>
            <div className="field">
              <label htmlFor="email"> <T>{"Parent email"}</T> </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
                autoCapitalize="none"
                spellCheck={false}
              />
            </div>
            <div className="field">
              <div className="password-row">
                <label htmlFor="password"> <T>{"Password"}</T> </label>
                <button type="button" onClick={() => setShow(!show)}>
                  {t(show ? "Hide" : "Show")}
                </button>
              </div>
              <input
                id="password"
                name="password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                required
                minLength={8}
                placeholder={t("8+ characters")}
              />
            </div>
            {status && (
              <div className="form-status error" role="alert">
                {t(status)}
              </div>
            )}
            <button className="button" disabled={busy}>
              {busy ? (
                t("Signing you in...")
              ) : (
                <> <T>{"Sign in"}</T> <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
          <p className="auth-switch"> <T>{"Already enrolled?"}</T> <Link href="/auth/signup"> <T>{"Activate access"}</T> </Link>
          </p>
          <p className="auth-switch"> <T>{"Are you an MSA coach?"}</T> <Link href="/coach"> <T>{"Open coach portal"}</T> </Link>
          </p>
          <div className="not-enrolled">
            <EditableText as="b" contentKey="auth.login.text.5" label="New to Miami Skate Academy?">{"New to Miami Skate Academy?"}</EditableText>
            <a
              href="https://miamiskateacademy.com"
              target="_blank"
              rel="noreferrer"
            > <T>{"Enroll at MiamiSkateAcademy.com"}</T> </a>
            <a href="sms:+17863947314"> <T>{"Text 786-394-7314"}</T> </a>
          </div>
        </div>
      </section>
    </main>
  );
}
