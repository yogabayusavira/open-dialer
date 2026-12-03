import { evaluateFormula } from "./smart-formula.ts";
export type SmartSource = "weekday" | "date" | "month" | "year" | "time" | "greeting" | "open" | "field" | "formula";
export type SmartVariable = { source: SmartSource; zone: "caller" | "lead"; offset: number; field: string; formula?: string; rules: { when: string; then: string }[]; fallback: string };

export const smartSources: [SmartSource, string][] = [["weekday", "Day of week"], ["date", "Date"], ["month", "Month"], ["year", "Year"], ["time", "Time"], ["greeting", "Greeting"], ["open", "Lead's business hours"], ["field", "Lead field or CSV column"], ["formula", "Formula"]];
export const defaultSmartVariable = (): SmartVariable => ({ source: "weekday", zone: "lead", offset: 0, field: "", rules: [], fallback: "" });
export function suggestedSmartVariable(name: string): SmartVariable {
  const presets: Record<string, [SmartSource, "caller" | "lead"]> = { day: ["weekday", "caller"], date: ["date", "caller"], month: ["month", "caller"], year: ["year", "caller"], time: ["time", "caller"], greeting: ["greeting", "caller"], lead_day: ["weekday", "lead"], lead_date: ["date", "lead"], lead_time: ["time", "lead"], lead_greeting: ["greeting", "lead"], lead_open: ["open", "lead"] };
  const preset = presets[name.toLowerCase()];
  return preset ? { ...defaultSmartVariable(), source: preset[0], zone: preset[1] } : defaultSmartVariable();
}

// Offset calendar dates in the selected zone without treating a day as 24 hours across daylight saving.
export function smartFormulaValue(config: SmartVariable, now: Date, leadZone: string | undefined, field: (name: string) => string) {
  const zone = (config.zone === "lead" ? leadZone : Intl.DateTimeFormat().resolvedOptions().timeZone) || (!/\bTODAY\s*\(/i.test(config.formula || "") ? "UTC" : undefined);
  if (!zone) throw Error("Lead time zone is unknown. Set it on the lead or choose My time.");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
  const part = (name: string) => Number(parts.find((item) => item.type === name)?.value);
  return evaluateFormula(config.formula || "", new Date(Date.UTC(part("year"), part("month") - 1, part("day"))), field);
}
export function smartValue(config: SmartVariable, now: Date, leadZone: string | undefined, field: string, open: string, getField: (name: string) => string = () => ""): string {
  const zone = config.zone === "lead" ? leadZone : Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (config.source === "field") return smartResult(config, field);
  if (config.source === "open") return smartResult(config, open || "Unknown");
  if (config.source === "formula") { try { return smartResult(config, smartFormulaValue(config, now, leadZone, getField)); } catch { return config.fallback || ""; } }
  if (!zone) return config.fallback || "";
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    const part = (name: string) => Number(parts.find((item) => item.type === name)?.value);
    const date = new Date(Date.UTC(part("year"), part("month") - 1, part("day") + config.offset, 12));
    const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(date);
    const hour = part("hour");
    const value = config.source === "weekday" ? weekday : config.source === "date" ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" }).format(date) : config.source === "month" ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" }).format(date) : config.source === "year" ? String(date.getUTCFullYear()) : config.source === "time" ? new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(now) : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    return smartResult(config, value);
  } catch { return config.fallback || ""; }
}

function smartResult(config: SmartVariable, value: string) {
  const normalized = value.trim().toLowerCase();
  const match = config.rules.find((rule) => {
    const when = rule.when.trim().toLowerCase();
    if (!when) return false;
    if (config.source === "weekday" && when === "weekend") return normalized === "saturday" || normalized === "sunday";
    if (config.source === "weekday" && when === "weekday") return ["monday", "tuesday", "wednesday", "thursday", "friday"].includes(normalized);
    if (config.source === "field" && when === "(empty)") return !normalized;
    if (config.source === "field" && when === "(not empty)") return Boolean(normalized);
    return normalized === when;
  });
  return match ? match.then : config.fallback || value;
}
