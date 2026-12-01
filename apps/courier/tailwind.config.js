/**
 * The shadcn/ui token contract, expressed for NativeWind.
 *
 * Every colour resolves through a CSS variable rather than a literal, which is
 * what lets `bg-primary` mean Medical Green in light mode and a lifted green in
 * dark mode without a single conditional in a component. The variables
 * themselves live in `src/global.css`, which is where the design system
 * (design/d_ct_li_pharmacy/DESIGN.md) is actually encoded.
 */

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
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
          bright: 'hsl(var(--primary-bright))',
          container: 'hsl(var(--primary-container))',
          'container-foreground': 'hsl(var(--primary-container-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        /**
         * Deep Healthcare Blue. Separate from `primary` on purpose: green is
         * the action colour, blue is the structural one, and collapsing them
         * would make every heading look like a button.
         */
        structure: {
          DEFAULT: 'hsl(var(--structure))',
          foreground: 'hsl(var(--structure-foreground))',
          container: 'hsl(var(--structure-container))',
          'container-foreground': 'hsl(var(--structure-container-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
          container: 'hsl(var(--destructive-container))',
          'container-foreground': 'hsl(var(--destructive-container-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        /**
         * Statuses get first-class tokens because the counter is read at a
         * glance across a room: a queue where "waiting" and "refused" differ
         * only in wording is a queue that gets misread on a busy morning.
         */
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
          container: 'hsl(var(--success-container))',
          'container-foreground': 'hsl(var(--success-container-foreground))',
        },
        warning: {
          DEFAULT: 'hsl(var(--warning))',
          foreground: 'hsl(var(--warning-foreground))',
          container: 'hsl(var(--warning-container))',
          'container-foreground': 'hsl(var(--warning-container-foreground))',
        },
      },
      borderRadius: {
        // Containers at 8px, controls at 4px, pills fully round — the design
        // system's shape language, where a badge can never be read as a button.
        xl: 'calc(var(--radius) + 4px)',
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      spacing: {
        // The tablet margins and the minimum touch target, named.
        'tablet-margin': '20px',
        gutter: '16px',
        touch: '44px',
      },
      fontSize: {
        // The design system's scale. `label` is uppercase micro-copy with the
        // wide tracking the spec calls for; `mono` is for inventory counts and
        // prices, which have to line up vertically in a table.
        'label-sm': ['11px', { lineHeight: '14px', fontWeight: '500' }],
        'label-md': ['12px', { lineHeight: '16px', letterSpacing: '0.05em', fontWeight: '600' }],
        'body-sm': ['13px', { lineHeight: '18px' }],
        'body-md': ['14px', { lineHeight: '20px' }],
        'body-lg': ['16px', { lineHeight: '24px' }],
        'title-md': ['16px', { lineHeight: '24px', fontWeight: '600' }],
        'title-lg': ['18px', { lineHeight: '24px', fontWeight: '600' }],
        'headline-sm': ['20px', { lineHeight: '28px', fontWeight: '600' }],
        'headline-md': ['24px', { lineHeight: '32px', fontWeight: '600' }],
        'display-lg': ['32px', { lineHeight: '40px', fontWeight: '700' }],
      },
    },
  },
  plugins: [],
};
