/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Colours come from CSS variables so the site can switch between the Night and Stadium Blue themes (src/index.css).
        ink: 'rgb(var(--c-ink) / <alpha-value>)',
        graphite: 'rgb(var(--c-graphite) / <alpha-value>)',
        lime: { DEFAULT: 'rgb(var(--c-lime) / <alpha-value>)', soft: 'rgb(var(--c-lime-soft) / <alpha-value>)', dim: 'rgb(var(--c-lime-dim) / <alpha-value>)' },
        pine: { DEFAULT: 'rgb(var(--c-pine) / <alpha-value>)', light: 'rgb(var(--c-pine-light) / <alpha-value>)' },
        mist: 'rgb(var(--c-mist) / <alpha-value>)',
        // "white" is the main text / line colour: white at night, near-black by day
        white: 'rgb(var(--c-fg) / <alpha-value>)',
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
