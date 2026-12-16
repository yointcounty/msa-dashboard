export type CreditActivity = {
  booking_id: string;
  session_date: string;
  starts_at: string | null;
  state: "used" | "reserved" | "canceled";
  credits: number;
  source: "square" | "coach_review";
  description: string;
  verified_at: string;
};

export function creditActivityPeriod(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  const year = Number(part("year")), month = Number(part("month")), day = Number(part("day"));
  const lastDay = new Date(Date.UTC(year, month + 3, 0)).getUTCDate();
  const through = new Date(Date.UTC(year, month + 2, Math.min(day, lastDay))).toISOString().slice(0, 10);
  return { today: `${part("year")}-${part("month")}-${part("day")}`, monthStart: `${part("year")}-${part("month")}-01`, through, now: now.getTime() };
}

export function visibleCreditActivity(rows: CreditActivity[], period: ReturnType<typeof creditActivityPeriod>) {
  return {
    used: rows.filter((r) => r.state === "used" && r.session_date >= period.monthStart && r.session_date <= period.today)
      .sort((a, b) => b.session_date.localeCompare(a.session_date) || (b.starts_at || "").localeCompare(a.starts_at || "")),
    reserved: rows.filter((r) => r.state === "reserved" && r.session_date >= period.today && r.session_date <= period.through && (!r.starts_at || Date.parse(r.starts_at) > period.now))
      .sort((a, b) => a.session_date.localeCompare(b.session_date) || (a.starts_at || "").localeCompare(b.starts_at || "")),
  };
}

export function activityDate(row: CreditActivity, locale = "en-US") {
  return new Date(row.starts_at || `${row.session_date}T12:00:00Z`).toLocaleString(locale, {
    timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", year: "numeric",
    ...(row.starts_at ? { hour: "numeric" as const, minute: "2-digit" as const } : {}),
  });
}

