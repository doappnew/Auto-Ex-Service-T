/** Identité visuelle propre à l'entreprise : aucune couleur ni logo Pi Network. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: { 950: '#1B3068', 900: '#25408A', 800: '#3050A0', 700: '#4568B8' },
        graphite: '#12161F',
        steel: { 200: '#EEF2F8', 300: '#E1E8F3', 400: '#C3CFE3', 500: '#A4B3CE' },
        gold: { 400: '#FFC83D', 500: '#F5B301', 600: '#D99A00' },
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
