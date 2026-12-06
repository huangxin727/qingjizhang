import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: "#FAFAFA",
        stone: {
          panel: "#F3F3F1",
          deep: "#E8E8E4",
        },
        ink: {
          DEFAULT: "#141413",
          muted: "#6B6B65",
          subtle: "#96968E",
        },
        hairline: "#E6E6E2",
        cobalt: {
          DEFAULT: "#1D4ED8",
          soft: "#DCE4FF",
        },
        pine: "#15803D",
        vermilion: "#C81E1E",
      },
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Display",
          "SF Pro Text",
          "Inter",
          "PingFang SC",
          "Hiragino Sans GB",
          "Microsoft YaHei",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
