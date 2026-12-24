/**
 * Public DataGHmart brand and support information.
 * Keep private credentials and customer records out of this module.
 */
export const BRAND = {
  name: "DataGHmart",
  shortName: "DGH",
  tagline: "Ghana data bundles with current prices and order tracking",
  heroBadge: "Ghana's trusted data marketplace",
  heroTitle: "Fast and Affordable Data for Everyone",
  heroSubtitle:
    "DataGHmart is a Ghana-based online store for MTN, Telecel and AirtelTigo data bundles, with live prices and order tracking.",
  deliveryPromise: "Delivery may take less than 30 minutes, or longer during system or network issues.",
  resellerHook: "Earn with every bundle you sell",
  communityLine: "Join the DataGHmart WhatsApp channel",
  supportPhone: "0535343490",
  supportPhoneIntl: "233535343490",
  whatsapp: "0275903629",
  whatsappIntl: "233275903629",
  whatsappChatUrl: "https://api.whatsapp.com/send/?phone=233275903629",
  whatsappChannelUrl: "https://whatsapp.com/channel/0029VbBi57OKgsNrDCV4zs1E",
  location: "Adenta, Greater Accra",
  communityUrl: "https://whatsapp.com/channel/0029VbBi57OKgsNrDCV4zs1E",
  heroImageUrl: "https://api.quickdatashop.com/v1/public/assets/w_1d4fbcedb0aa70bf/a_1b57c4047945a949.webp",
  orderRefPrefix: "DGH-",
} as const;

/** Normalise a Ghana local number (0XXXXXXXXX) to wa.me / api.whatsapp.com form. */
export function waNumber(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("233")) return digits;
  if (digits.startsWith("0")) return `233${digits.slice(1)}`;
  return digits;
}
