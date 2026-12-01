/** Identité visuelle propre à l'entreprise : aucune couleur ni logo Pi Network. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: { 950: '#070D1F', 900: '#0B1530', 800: '#12203F', 700: '#1B2D55' },
        graphite: '#12161F',
        steel: { 300: '#C3CAD6', 400: '#9AA4B2', 500: '#6B7686' },
        gold: { 400: '#FFC83D', 500: '#F5B301', 600: '#D99A00' },
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
