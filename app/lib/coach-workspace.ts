type FamilySearchRow = { parent_name: string | null; email: string; skater: { name: string } | null };
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function findFamilies<T extends FamilySearchRow>(families: T[], query: string): T[] {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return families.filter((family) => {
    const text = normalize(`${family.parent_name || ""} ${family.email} ${family.skater?.name || ""}`);
    return words.every((word) => text.includes(word));
  });
}
export type ScheduleDraft = { weekly_day: string; start_time: string; location: string; title: string };
type SavedSchedule = { weekly_day: number | null; start_time: string; location: string; title: string; session_date?: string | null } | null;
export function scheduleDraft(session: SavedSchedule, fallbackTitle: string): ScheduleDraft {
  return session ? { weekly_day: String(session.weekly_day ?? (session.session_date ? new Date(`${session.session_date}T12:00:00`).getDay() : "")), start_time: session.start_time.slice(0,5), location: session.location, title: session.title } : { weekly_day: "", start_time: "", location: "", title: fallbackTitle };
}
export function scheduleChanged(draft: ScheduleDraft, saved: SavedSchedule, fallbackTitle: string) {
  return JSON.stringify(draft) !== JSON.stringify(scheduleDraft(saved, fallbackTitle));
}
