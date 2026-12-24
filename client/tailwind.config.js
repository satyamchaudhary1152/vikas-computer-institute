/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: '#17251f',
        forest: '#173f35',
        lime: '#c4e65c',
        canvas: '#f5f6f2',
      },
      boxShadow: {
        card: '0 12px 40px rgba(22, 38, 31, 0.06)',
      },
    },
  },
  plugins: [],
};
