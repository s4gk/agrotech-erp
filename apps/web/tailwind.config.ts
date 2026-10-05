import type { Config } from 'tailwindcss';

export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
          50: '#f0f7ff',
          100: '#e0f2fe',
          500: '#3b82f6',
          600: '#2563eb',
          700: '#1d4ed8',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))',
        },
        brand: 'hsl(var(--primary))',
        // Paleta de la app móvil (ver --m-* en index.css). Solo se usa con
        // `max-md:` o en componentes que no se pintan en escritorio.
        m: {
          bg: 'rgb(var(--m-bg) / <alpha-value>)',
          card: 'rgb(var(--m-card) / <alpha-value>)',
          ink: 'rgb(var(--m-ink) / <alpha-value>)',
          mut: 'rgb(var(--m-mut) / <alpha-value>)',
          linea: 'rgb(var(--m-linea) / <alpha-value>)',
          hoja: 'rgb(var(--m-hoja) / <alpha-value>)',
          'hoja-ink': 'rgb(var(--m-hoja-ink) / <alpha-value>)',
          lima: 'rgb(var(--m-lima) / <alpha-value>)',
          'lima-ink': 'rgb(var(--m-lima-ink) / <alpha-value>)',
          noche: 'rgb(var(--m-noche) / <alpha-value>)',
          claro: 'rgb(var(--m-claro) / <alpha-value>)',
          hero: '#f3f7ee',
        },

      },
      fontFamily: {
        sans: ['"Onest Variable"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      // Sombra suave de las tarjetas y la de la barra flotante del diseño móvil.
      boxShadow: {
        'm-card': '0 1px 2px rgba(23,35,15,.05), 0 10px 24px -14px rgba(23,35,15,.25)',
        'm-chip': '0 1px 2px rgba(23,35,15,.06)',
        'm-nav': '0 14px 30px -10px rgba(20,35,15,.6)',
      },
      backgroundImage: {
        'm-hero': 'linear-gradient(165deg, #56794a 0%, #34502b 48%, #22361c 100%)',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [],
} satisfies Config;
