const TIME_ZONE = "Africa/Accra";

export function withdrawalWindowStatus(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  const localTime = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return { open: hour >= 0 && hour < 4, localTime, timezone: TIME_ZONE, opensAt: "00:00", closesAt: "04:00" };
}
