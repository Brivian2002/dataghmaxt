import type { Config } from "tailwindcss";

/**
 * DataGHmart design tokens (master spec section 2).
 * Golden yellow #FFC400 primary, deep navy #17243A panels & headings,
 * dark text #202735, light grey #F5F6F8 surfaces, supporting green #08A66A.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          gold: "#FFC400", // primary CTA / highlights / selection
          goldHover: "#E8A800", // hover state + eyebrow text
          yellow: "#FFD24D", // gradient partner / promotional accents
          goldLight: "#FFDC57", // soft highlights
          navy: "#17243A", // headings, sidebar, dark panels, price emphasis
          navy2: "#1F3049", // raised dark panel
          navy3: "#2B3D57", // borders on dark panels
          ink: "#202735", // body text
          surface: "#FFFFFF", // content cards
          mist: "#F5F6F8", // page background
          cloud: "#F0F2F5", // table rows / subtle fills
          line: "#E4E7EC", // hairlines
          muted: "#5B6B7C", // secondary text on light
          fog: "#9FB0C0", // secondary text on dark
          success: "#08A66A", // supporting green
          danger: "#EF4444",
          info: "#3B82F6",
        },
      },
      boxShadow: {
        card: "0 1px 2px rgba(23,36,58,.05), 0 10px 30px -12px rgba(23,36,58,.18)",
        pop: "0 4px 14px rgba(255,196,0,.4)",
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
