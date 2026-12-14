import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#08080a",
        paper: "#f5f5f7",
        azure: "#0a84ff",
        mint: "#30d158",
        ember: "#ff9f0a",
        rose: "#ff375f",
        violet: "#7d5cff"
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Display",
          "Inter",
          "Segoe UI",
          "Helvetica Neue",
          "sans-serif"
        ],
        mono: ["SF Mono", "ui-monospace", "Menlo", "Consolas", "monospace"]
      },
      boxShadow: {
        lift: "0 24px 80px rgba(0,0,0,0.12)",
        glass: "0 1px 0 rgba(255,255,255,0.6) inset, 0 20px 60px rgba(0,0,0,0.08)"
      },
      keyframes: {
        float: {
          "0%,100%": { transform: "translate3d(0,0,0)" },
          "50%": { transform: "translate3d(0,-18px,0)" }
        },
        orbit: {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(360deg)" }
        },
        shimmer: {
          "0%": { backgroundPosition: "200% 0" },
          "100%": { backgroundPosition: "-200% 0" }
        },
        pulseRing: {
          "0%": { transform: "scale(0.9)", opacity: "0.7" },
          "70%": { transform: "scale(1.35)", opacity: "0" },
          "100%": { opacity: "0" }
        }
      },
      animation: {
        float: "float 9s ease-in-out infinite",
        orbit: "orbit 32s linear infinite",
        shimmer: "shimmer 6s linear infinite",
        pulseRing: "pulseRing 2.4s ease-out infinite"
      }
    }
  },
  plugins: []
};

export default config;
