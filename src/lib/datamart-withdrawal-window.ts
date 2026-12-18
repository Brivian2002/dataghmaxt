export const DATAMART_WITHDRAWAL_TIME_ZONE = "Africa/Accra";
export const DATAMART_WITHDRAWAL_WINDOW_LABEL = "00:00–03:00 Africa/Accra";

// The withdrawal API has a 15-second request timeout. Stop new submissions
// with a small margin before 03:00 so a call cannot begin at the boundary.
const SAFE_CLOSE_SECONDS = 3 * 60 * 60 - 15;

export function isDataMartWithdrawalWindowOpen(at: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: DATAMART_WITHDRAWAL_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const read = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  const hour = read("hour");
  const minute = read("minute");
  const second = read("second");
  if (![hour, minute, second].every(Number.isInteger)) return false;
  const secondsSinceMidnight = hour * 3600 + minute * 60 + second;
  return secondsSinceMidnight < SAFE_CLOSE_SECONDS;
}
