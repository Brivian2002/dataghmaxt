import type { Metadata, Viewport } from "next";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { WhatsAppWidget } from "@/components/whatsapp-widget";
import { CustomerSupportButton } from "@/components/customer-support-button";

const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://dataghmart.vercel.app").replace(/\/$/, "");
const SITE_URL = new URL(SITE_ORIGIN);
const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${SITE_ORIGIN}/#organization`,
  name: BRAND.name,
  alternateName: ["Data GH Mart", "Data GHmart"],
  url: SITE_ORIGIN,
  logo: { "@type": "ImageObject", url: `${SITE_ORIGIN}/logo.png`, width: 512, height: 512 },
  description: BRAND.heroSubtitle,
  telephone: `+${BRAND.supportPhoneIntl}`,
  areaServed: { "@type": "Country", name: "Ghana" },
  address: {
    "@type": "PostalAddress",
    addressLocality: "Adenta",
    addressRegion: "Greater Accra",
    addressCountry: "GH",
  },
  contactPoint: [{ "@type": "ContactPoint", telephone: `+${BRAND.supportPhoneIntl}`, contactType: "customer support", areaServed: "GH", availableLanguage: ["English"] }],
  sameAs: [BRAND.whatsappChannelUrl],
};
const websiteSchema = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_ORIGIN}/#website`,
  name: BRAND.name,
  alternateName: ["Data GH Mart", "Data GHmart"],
  url: SITE_ORIGIN,
  inLanguage: "en-GH",
  publisher: { "@id": `${SITE_ORIGIN}/#organization` },
};

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: {
    default: `${BRAND.name} | Ghana Data Bundles`,
    template: `%s | ${BRAND.name}`,
  },
  description: BRAND.heroSubtitle,
  applicationName: BRAND.name,
  creator: BRAND.name,
  publisher: BRAND.name,
  category: "shopping",
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
  openGraph: {
    type: "website",
    locale: "en_GH",
    siteName: BRAND.name,
    title: `${BRAND.name} | Ghana Data Bundles for MTN, Telecel & AirtelTigo`,
    description: BRAND.heroSubtitle,
    images: [{ url: "/logo.png", width: 512, height: 512, alt: `${BRAND.name} logo` }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND.name} | Ghana Data Bundles`,
    description: BRAND.heroSubtitle,
    images: ["/logo.png"],
  },
  other: {
    "google-site-verification": "rFXCJfN2PKInkfgkJx2gD9GTfN27-evXzaTyxQG2zGk",
  },
  icons: {
    icon: [
      { url: "/favicon-96.png", type: "image/png", sizes: "96x96" },
      { url: "/favicon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/logo.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/logo.png", sizes: "512x512", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#FFC400",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema).replace(/</g, "\\u003c") }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema).replace(/</g, "\\u003c") }} />
        {children}
        <CustomerSupportButton />
        <WhatsAppWidget />
      </body>
    </html>
  );
}
