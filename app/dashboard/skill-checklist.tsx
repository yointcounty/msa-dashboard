"use client";

import { useId, useState } from "react";
import { Check, Search } from "lucide-react";
import { useLanguage } from "../language-provider";
import { filterSkills, skillCompleted, type FilterableSkill, type SkillFilter } from "../lib/skill-filters";

type Skill = FilterableSkill & { trick_id: string };
export default function SkillChecklist({ skills }: { skills: Skill[] }) {
  const { t } = useLanguage();
  const searchId = useId();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<SkillFilter>("all");
  const visible = filterSkills(skills, search, filter);
  const filters: [SkillFilter, string][] = [["all", "All skills"], ["in_progress", "In progress"], ["completed", "Completed"]];
  return <>
    <div className="skill-tools">
      <div className="skill-search"><label htmlFor={searchId}>{t("Find a trick")}</label><div><Search size={17} aria-hidden="true" /><input id={searchId} type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search tricks…")} /></div></div>
      <div className="skill-filters" role="group" aria-label={t("Filter skills")}>
        {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{t(label)}</button>)}
      </div>
    </div>
    <p className="skill-result-count" role="status">{visible.length} / {skills.length} {t("skills shown")}</p>
    <div className="trick-list">
      {visible.map((item) => {
        const completed = skillCompleted(item);
        const progress = Math.min(100, Math.max(0, item.progress || 0));
        const label = item.status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
        return <div className="trick-row" key={item.trick_id}>
          <span className={`trick-check ${completed ? "done" : ""}`} aria-hidden="true">{completed && <Check size={15} />}</span>
          <div className="trick-details"><div><b>{item.tricks?.name}</b><span className={`status-pill status-${item.status.replaceAll("_", "-")}`}>{t(label)}</span></div>
            <div className="progress-bar" role="progressbar" aria-label={item.tricks?.name || t("Progress")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${progress}%` }} /></div>
          </div>
        </div>;
      })}
    </div>
    {!visible.length && <div className="dashboard-empty"><p>{t(skills.length ? "No tricks match these filters." : "Your coach will add your skill roadmap here.")}</p>{skills.length > 0 && <button type="button" onClick={() => { setSearch(""); setFilter("all"); }}>{t("Clear filters")}</button>}</div>}
  </>;
}
