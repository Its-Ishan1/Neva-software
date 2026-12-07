import type { Config } from 'tailwindcss';
export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F4F6F8', ink: '#142033', mute: '#5B6678', line: '#E2E7EC', side: '#0B2F33',
        brand: { DEFAULT: '#0E5A5F', dark: '#0A4448', soft: '#E3F0F0' },
        mari: { DEFAULT: '#E0A100', soft: '#FFF4D6', ink: '#7A5600' },
        ok: { DEFAULT: '#1F7A4D', soft: '#E1F3E9' }, bad: { DEFAULT: '#B3261E', soft: '#FBE7E5' },
      },
      boxShadow: { card: '0 1px 2px rgba(16,24,40,.05), 0 1px 3px rgba(16,24,40,.04)' },
      fontFamily: { sans: ['"Segoe UI"', 'system-ui', '-apple-system', 'Roboto', '"Noto Sans"', '"Noto Sans Devanagari"', 'sans-serif'] },
    },
  },
  plugins: [],
} satisfies Config;
