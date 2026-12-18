export const WITHDRAWAL_TIME_ZONE = "Africa/Accra";

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

function zonedParts(date: Date): ZonedParts {
  const values = new Intl.DateTimeFormat("en-GB", {
    timeZone: WITHDRAWAL_TIME_ZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const read = (key: Intl.DateTimeFormatPartTypes) => Number(values.find((part) => part.type === key)?.value ?? 0);
  return { year: read("year"), month: read("month"), day: read("day"), hour: read("hour"), minute: read("minute"), second: read("second") };
}

function epochForZonedTime(parts: ZonedParts): number {
  const localAsUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  let guess = localAsUtc;
  // Resolve the local wall time through IANA zone rules, independent of the browser timezone.
  for (let i = 0; i < 4; i += 1) {
    const represented = zonedParts(new Date(guess));
    const representedAsUtc = Date.UTC(represented.year, represented.month - 1, represented.day, represented.hour, represented.minute, represented.second);
    const next = localAsUtc - (representedAsUtc - guess);
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

export function withdrawalCountdown(now = new Date()) {
  const local = zonedParts(now);
  const open = local.hour < 4;
  const target = open
    ? { ...local, hour: 4, minute: 0, second: 0 }
    : (() => {
        const tomorrow = new Date(Date.UTC(local.year, local.month - 1, local.day + 1));
        return { ...local, year: tomorrow.getUTCFullYear(), month: tomorrow.getUTCMonth() + 1, day: tomorrow.getUTCDate(), hour: 0, minute: 0, second: 0 };
      })();
  const targetEpoch = epochForZonedTime(target);
  const remainingSeconds = Math.max(0, Math.ceil((targetEpoch - now.getTime()) / 1000));
  const localTime = `${String(local.hour).padStart(2, "0")}:${String(local.minute).padStart(2, "0")}:${String(local.second).padStart(2, "0")}`;
  return { open, remainingSeconds, localTime, timezone: WITHDRAWAL_TIME_ZONE, opensAt: "00:00", closesAt: "04:00" };
}

export function withdrawalWindowStatus(now = new Date()) {
  return { ...withdrawalCountdown(now), serverTime: now.toISOString() };
}
