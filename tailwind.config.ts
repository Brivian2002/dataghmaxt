import type { Config } from "tailwindcss";

/**
 * YourData GH design tokens.
 * Palette locked from the DataMart-inspired direction:
 * golden orange CTAs, bright yellow promos, white/light-grey surfaces,
 * deep navy text & dashboard panels.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          gold: "#F8A800", // primary CTA / highlights / selection
          goldHover: "#E99B00", // hover state
          yellow: "#FFBF00", // promotional banners / gradient partner
          goldLight: "#FFC928", // soft highlights
          navy: "#182838", // text, sidebar, dark panels, price emphasis
          navy2: "#1F3147", // raised dark panel
          navy3: "#2A4059", // borders on dark panels
          surface: "#FFFFFF", // content cards
          mist: "#F0F0F0", // page background
          cloud: "#F7F8FA", // table rows / subtle fills
          line: "#E4E7EC", // hairlines
          muted: "#5B6B7C", // secondary text on light
          fog: "#9FB0C0", // secondary text on dark
          success: "#10B981",
          danger: "#EF4444",
          info: "#3B82F6",
        },
      },
      boxShadow: {
        card: "0 1px 2px rgba(24,40,56,.05), 0 10px 30px -12px rgba(24,40,56,.18)",
        pop: "0 4px 14px rgba(248,168,0,.35)",
      },
      fontFamily: {
        sans: [
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
      },
      borderRadius: { xl2: "1.25rem" },
    },
  },
  plugins: [],
};

export default config;
