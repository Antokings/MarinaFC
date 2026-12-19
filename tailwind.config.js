/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#101312',
        graphite: '#191F1C',
        lime: { DEFAULT: '#B7F23A', soft: '#D4F98A', dim: '#8FC21F' },
        pine: { DEFAULT: '#123524', light: '#1c4a2b' },
        mist: '#A6AFAA',
      },
      fontFamily: {
        display: ['"Barlow Condensed"', 'Impact', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 40px -8px rgba(183,242,58,.45)',
      },
      keyframes: {
        floaty: { '0%,100%': { transform: 'translateY(0) rotate(0)' }, '50%': { transform: 'translateY(-14px) rotate(8deg)' } },
        scrollcue: { '0%': { transform: 'translateY(0)', opacity: '0' }, '30%': { opacity: '1' }, '100%': { transform: 'translateY(14px)', opacity: '0' } },
        marquee: { to: { transform: 'translateX(-50%)' } },
        pulseglow: { '0%,100%': { opacity: '.5' }, '50%': { opacity: '.9' } },
      },
      animation: {
        floaty: 'floaty 7s ease-in-out infinite',
        scrollcue: 'scrollcue 1.8s ease-in-out infinite',
        pulseglow: 'pulseglow 5s ease-in-out infinite',
        marquee: 'marquee 38s linear infinite',
      },
    },
  },
  plugins: [],
}
