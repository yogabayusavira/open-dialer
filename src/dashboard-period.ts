export const dashboardPeriods = [
  ["7days", "Last 7 days"], ["30days", "Last 30 days"], ["3months", "Last 3 months"],
  ["6months", "Last 6 months"], ["1year", "A year"], ["2years", "Two years"],
  ["3years", "Three years"], ["all", "All time"], ["custom", "Custom dates"],
] as const;
export type DashboardPeriod = typeof dashboardPeriods[number][0];

export function dashboardPeriodStart(period: DashboardPeriod, now: Date, customStart?: Date): Date {
  if (period === "all") return new Date(0);
  if (period === "custom") return customStart || new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "7days" || period === "30days") return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (period === "7days" ? 6 : 29));
  const months = { "3months": 3, "6months": 6, "1year": 12, "2years": 24, "3years": 36 }[period];
  const first = new Date(now.getFullYear(), now.getMonth() - months, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(now.getDate(), lastDay));
}

export function dashboardWonSeries(period: DashboardPeriod, now: Date, wins: { at: number; value: number }[], customStart?: Date) {
  const start = dashboardPeriodStart(period, now, customStart);
  const eligible = wins.filter((win) => Number.isFinite(win.at) && win.at >= start.getTime() && win.at <= now.getTime());
  const earliest = period === "all" && eligible.length ? new Date(eligible.reduce((min, win) => Math.min(min, win.at), Infinity)) : start;
  const chartStart = period === "all" && !eligible.length ? new Date(now.getFullYear(), now.getMonth(), 1) : earliest;
  const daily = period === "7days" || period === "30days" || (period === "custom" && now.getTime() - chartStart.getTime() <= 30 * 86400000);
  const yearly = (period === "all" || period === "custom") && (now.getFullYear() - chartStart.getFullYear()) * 12 + now.getMonth() - chartStart.getMonth() > 36;
  let cursor = daily ? new Date(chartStart.getFullYear(), chartStart.getMonth(), chartStart.getDate()) : yearly ? new Date(chartStart.getFullYear(), 0, 1) : new Date(chartStart.getFullYear(), chartStart.getMonth(), 1);
  const buckets: { label: string; fullLabel: string; value: number; count: number }[] = [];
  while (cursor <= now) {
    const next = daily ? new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1) : yearly ? new Date(cursor.getFullYear() + 1, 0, 1) : new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const items = eligible.filter((win) => win.at >= cursor.getTime() && win.at < next.getTime());
    const options: Intl.DateTimeFormatOptions = daily ? { month: "short", day: "numeric" } : yearly ? { year: "numeric" } : { month: "short", year: "numeric" };
    buckets.push({ label: cursor.toLocaleDateString(undefined, daily ? { month: "numeric", day: "numeric" } : yearly ? { year: "numeric" } : { month: "short", year: "2-digit" }), fullLabel: cursor.toLocaleDateString(undefined, options), value: items.reduce((sum, win) => sum + win.value, 0), count: items.length });
    cursor = next;
  }
  return { buckets, interval: daily ? "Daily" : yearly ? "Yearly" : "Monthly" };
}
