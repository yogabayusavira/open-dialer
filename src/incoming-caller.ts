// Match the server's US number handling, without treating hidden caller IDs as phone numbers.
function phoneKey(value: string) {
  const raw = value.trim().replace(/[\s,;]*(?:ext\.?|extension|x|#)\s*\d+\s*$/i, "");
  if (!/^[+\d\s().-]+$/.test(raw)) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return "";
  return digits.length === 11 && digits[0] === "1" ? digits.slice(1) : digits;
}

export function incomingLead<T extends { phone: string }>(from: string, leads: T[]): T | undefined {
  const key = phoneKey(from);
  if (!key) return undefined;
  const matches = leads.filter((lead) => phoneKey(lead.phone) === key);
  return matches.length === 1 ? matches[0] : undefined;
}
