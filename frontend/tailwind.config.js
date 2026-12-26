/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter"', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', '"Fira Code"', 'Consolas', 'monospace'],
      },
      colors: {
        lab: {
          bg: '#090e1a',
          panel: '#101828',
          card: '#151f32',
          border: '#22304a',
          accent: '#10b981',
          cyan: '#06b6d4',
          amber: '#f59e0b',
        },
      },
    },
  },
  plugins: [],
};
