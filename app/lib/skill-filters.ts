export type SkillFilter = "all" | "in_progress" | "completed";
export type FilterableSkill = { status: string; progress: number; tricks: { name: string } | null };
export const skillCompleted = (skill: FilterableSkill) => skill.status === "mastered" || skill.progress >= 100;
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export function filterSkills<T extends FilterableSkill>(skills: T[], search: string, filter: SkillFilter): T[] {
  const query = normalize(search);
  return skills.filter((skill) => {
    if (query && !normalize(skill.tricks?.name || "").includes(query)) return false;
    if (filter === "completed") return skillCompleted(skill);
    if (filter === "in_progress") return !skillCompleted(skill) && (skill.progress > 0 || ["learning", "landed", "consistent"].includes(skill.status));
    return true;
  });
}
