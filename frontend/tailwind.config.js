/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      boxShadow: {
        inset: "inset 0 2px 6px rgba(0,0,0,0.15)"
      }
    }
  },
  plugins: []
};
