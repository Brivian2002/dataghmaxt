import type { Metadata, Viewport } from "next";
import "./globals.css";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: {
    default: `${BRAND.name} | ${BRAND.heroTitle}`,
    template: `%s | ${BRAND.name}`,
  },
  description: BRAND.tagline,
  other: {
    "google-site-verification": "rFXCJfN2PKInkfgkJx2gD9GTfN27-evXzaTyxQG2zGk",
  },
  icons: { icon: "/logo.jpg" },
};

export const viewport: Viewport = {
  themeColor: "#FFC400",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
