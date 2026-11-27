/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 950: '#020617', 900: '#0F172A', 800: '#1E293B', 700: '#334155' },
        brand: { 400: '#FBBF24', 500: '#F59E0B', 600: '#D97706', 700: '#B45309' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
