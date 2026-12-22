const config = {
  plugins: {
    // Vite minifies and lowers the CSS for the oldest engine the app supports
    // (build.target). Tailwind's own pass aims at the newest browsers and drops
    // the fallback line before a newer value ("height: 100vh; height: 100dvh").
    "@tailwindcss/postcss": { optimize: false },
  },
};

export default config;
