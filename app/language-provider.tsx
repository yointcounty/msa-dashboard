"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "./lib/supabase";
import { translate, type Language } from "./lib/translations";
import "./language.css";

type LanguageContext = { language: Language; locale: string; t: (text: string) => string };
const Context = createContext<LanguageContext>({ language: "en", locale: "en-US", t: (text) => text });
export const useLanguage = () => useContext(Context);
export function T({ children }: { children: string }) {
  return <>{useLanguage().t(children)}</>;
}
function cached(key: string): Language | null {
  try { const value = localStorage.getItem(key); return value === "en" || value === "es" ? value : null; } catch { return null; }
}
function cache(key: string, language: Language) {
  try { localStorage.setItem(key, language); } catch { /* Browser storage may be disabled. */ }
}

export default function LanguageProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [language, setLanguage] = useState<Language>("en");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const userId = useRef<string | null>(null);
  const generation = useRef(0);
  const t = useCallback((text: string) => translate(text, language), [language]);

  useEffect(() => {
    let active = true;
    async function load(id: string | null) {
      const request = ++generation.current;
      if (userId.current !== id) setReady(false);
      userId.current = id;
      let next = cached(id ? `msa-language:${id}` : "msa-language:guest") || cached("msa-language:guest") || "en";
      if (id) {
        try {
          const { data } = await supabase.from("portal_language_preferences").select("language").eq("user_id", id).abortSignal(AbortSignal.timeout(8000)).maybeSingle();
          if (data?.language === "en" || data?.language === "es") next = data.language;
        } catch { /* Keep the per-account device preference when offline. */ }
      }
      if (!active || request !== generation.current) return;
      cache(id ? `msa-language:${id}` : "msa-language:guest", next);
      setLanguage(next); setReady(true);
    }
    void supabase.auth.getUser().then(({ data }) => load(data.user?.id || null)).catch(() => load(null));
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "INITIAL_SESSION") {
        window.setTimeout(() => { if (active) void load(session?.user.id || null); }, 0);
      }
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);

  async function choose(next: Language) {
    if (saving) return;
    generation.current++;
    setLanguage(next); setMessage("");
    const id = userId.current;
    cache(id ? `msa-language:${id}` : "msa-language:guest", next);
    if (!id) return;
    setSaving(true);
    try {
      const { error } = await supabase.from("portal_language_preferences").upsert({ user_id: id, language: next });
      if (error) setMessage(translate("Saved on this device only. Please retry to save across devices.", next));
    } catch { setMessage(translate("Saved on this device only. Please retry to save across devices.", next)); }
    finally { setSaving(false); }
  }
  return <Context.Provider value={{ language, locale: language === "es" ? "es-US" : "en-US", t }}>
    <div className="portal-language-bar" role="group" aria-label="Language / Idioma">
      <span aria-hidden="true">🌐</span>
      <button type="button" lang="en" aria-pressed={language === "en"} disabled={saving} onClick={() => void choose("en")}>English</button>
      <span aria-hidden="true">/</span>
      <button type="button" lang="es" aria-pressed={language === "es"} disabled={saving} onClick={() => void choose("es")}>Español</button>
      {message && <span role="status">{message}</span>}
    </div>
    {!ready && path === "/dashboard" ? <p role="status" className="language-loading">Loading / Cargando…</p> : children}
  </Context.Provider>;
}
