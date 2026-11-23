/** @type {import('tailwindcss').Config} */
export default {
  content: ['./client/index.html', './client/src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'] },
      colors: {
        ink: { DEFAULT: '#0b0b0b', 2: '#52514e', 3: '#898781' },
        plane: '#f6f6f3',
        line: '#e4e3dc',
        brand: { 50: '#eef4fc', 100: '#cde2fb', 500: '#2a78d6', 600: '#256abf', 700: '#1c5cab', 900: '#0d366b' },
      },
      boxShadow: { card: '0 1px 2px rgba(11,11,11,.04), 0 1px 1px rgba(11,11,11,.03)' },
    },
  },
  plugins: [],
};
