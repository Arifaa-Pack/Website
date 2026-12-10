// PostCSS runs Tailwind CSS v4 when Next.js builds the stylesheets (src/styles/tailwind.css).
const config = {
  plugins: {
    '@tailwindcss/postcss': {},
  },
};

export default config;
