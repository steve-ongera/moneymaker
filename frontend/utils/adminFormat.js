// utils/adminFormat.js
export const num = (v) => Number(v || 0);

export const fmt = (n) =>
  num(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmt0 = (n) => num(n).toLocaleString(undefined, { maximumFractionDigits: 0 });

export const signed2 = (n) => `${num(n) >= 0 ? "+" : "−"}${fmt(Math.abs(num(n)))}`;
export const signed0 = (n) => `${num(n) >= 0 ? "+" : "−"}${fmt0(Math.abs(num(n)))}`;

export const fmtDateTime = (iso) =>
  iso
    ? new Date(iso).toLocaleString([], {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

export const timeAgo = (iso) => {
  if (!iso) return "—";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.floor(s)}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d`;
};

export const minutesToText = (m) => {
  const mins = Math.max(0, Math.round(m));
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  return `${Math.floor(mins / 1440)}d`;
};

// className helper for positive/negative colouring of table cells
export const signClass = (v) => (num(v) >= 0 ? "positive" : "negative");

// Random password that always has an upper-case letter, a lower-case letter and a digit
// (so it passes Django's common/numeric password validators). Ambiguous characters
// such as 0/O and 1/l/I are left out so it's easy to read out or type.
export function generatePassword(length = 12) {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const all = upper + lower + digits;
  const rand = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  const pick = (set) => set[rand(set.length)];

  const chars = [pick(upper), pick(lower), pick(digits)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}