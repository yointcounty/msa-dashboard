"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { useLanguage } from "../language-provider";
import { findFamilies } from "../lib/coach-workspace";
type Family = { id: string; parent_name: string | null; email: string; skater: { name: string } | null };
export default function FamilyFinder({ families, selectedId, disabled, onChoose }: { families: Family[]; selectedId: string; disabled: boolean; onChoose: (id: string) => void }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const matches = findFamilies(families, query);
  const selected = families.find((family) => family.id === selectedId);
  const options = selected && !matches.some((family) => family.id === selectedId) ? [selected, ...matches] : matches;
  return <div className="coach-family-finder">
    <label htmlFor="family-search">{t("Find a family")}</label>
    <div className="coach-family-search"><Search size={18} aria-hidden="true" /><input id="family-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Parent, skater, or email…")} /></div>
    <p role="status">{matches.length} / {families.length} {t("families found")}</p>
    <label className="family-account-picker" htmlFor="family-account">{t("Parent / family")}<select id="family-account" value={selectedId} disabled={disabled} onChange={(event) => onChoose(event.target.value)}>
      <option value="">{t("Choose a parent…")}</option>
      {options.map((family) => <option key={family.id} value={family.id}>{family.parent_name || family.email} · {family.skater?.name || t("No skater linked")} · {family.email}</option>)}
    </select></label>
    {!matches.length && <p>{t("No matching families. Try another name or email.")}</p>}
  </div>;
}
