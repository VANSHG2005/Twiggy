/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#FAF9F6",
        surface: "#FFFFFF",
        "surface-soft": "#F3F2EE",
        ink: "#18181B",
        "ink-muted": "#52525B",
        "ink-subtle": "#71717A",
        border: "#E6E3DC",
        brand: {
          DEFAULT: "#15623B",
          hover: "#104E2E",
          soft: "#EAF4EE",
          border: "#C3DEC9",
          ink: "#0F3D25",
        },
        spice: {
          DEFAULT: "#B45309",
          soft: "#FEF3E2",
        },
        danger: {
          DEFAULT: "#B91C1C",
          soft: "#FEF2F2",
          border: "#FECACA",
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        soft: "0 1px 2px rgba(24, 24, 27, 0.04), 0 8px 24px -12px rgba(24, 24, 27, 0.08)",
        lift: "0 2px 4px rgba(24, 24, 27, 0.04), 0 18px 36px -18px rgba(24, 24, 27, 0.14)",
      },
    },
  },
  plugins: [],
};
