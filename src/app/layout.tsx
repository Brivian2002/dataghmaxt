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
  name: BRAND.name,
  url: SITE_ORIGIN,
  logo: `${SITE_ORIGIN}/logo.png`,
};

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: {
    default: `${BRAND.name} | Fast and Affordable Data`,
    template: `%s | ${BRAND.name}`,
  },
  description: BRAND.heroSubtitle,
  openGraph: {
    type: "website",
    siteName: BRAND.name,
    title: `${BRAND.name} | Fast and Affordable Data`,
    description: BRAND.heroSubtitle,
    images: [{ url: "/logo.png", width: 512, height: 512, alt: `${BRAND.name} logo` }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND.name} | Fast and Affordable Data`,
    description: BRAND.heroSubtitle,
    images: ["/logo.png"],
  },
  other: {
    "google-site-verification": "rFXCJfN2PKInkfgkJx2gD9GTfN27-evXzaTyxQG2zGk",
  },
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/logo.png", type: "image/png", sizes: "512x512" }],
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
        {children}
        <CustomerSupportButton />
        <WhatsAppWidget />
      </body>
    </html>
  );
}
