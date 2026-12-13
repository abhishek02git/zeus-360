// Spec 3.3.7 — normative tokens. theme.colors is REPLACED so off-palette colours cannot be used.
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    colors: {
      transparent: 'transparent', current: 'currentColor', white: '#FFFFFF', black: '#000000',
      // Zeus 360 design system v2 — neutral slate surfaces, one Zeus-blue accent, gold used sparingly.
      navy:  { 950:'#0B1220', 900:'#0F172A', 800:'#1E293B', 700:'#334155', 600:'#003B7C', text:'#94A3B8' },
      blue:  { 700:'#0A4AB0', 600:'#0F5BD8', 500:'#2F74E6', 100:'#E3ECFD', 50:'#F3F7FE' },
      gold:  { 700:'#92400E', 600:'#E5A700', 500:'#F7B508', 100:'#FEF6DC' },
      brand: { green:'#159A31', navy:'#003B7C' },
      ck:    { red:'#D01828' },
      ink:   { 900:'#0F172A', 700:'#334155', 500:'#64748B', 400:'#94A3B8' },
      line:  { DEFAULT:'#E2E8F0', soft:'#F1F5F9' },
      surface:'#FFFFFF',
      canvas:{ DEFAULT:'#F8FAFC', alt:'#F1F5F9' },
      success:{ fg:'#047857', bg:'#ECFDF5', solid:'#10B981' },
      warning:{ fg:'#B45309', bg:'#FFFBEB', solid:'#F59E0B' },
      danger: { fg:'#B91C1C', bg:'#FEF2F2', solid:'#EF4444' },
      info:   { fg:'#1D4ED8', bg:'#EFF6FF', solid:'#3B82F6' },
      neutral:{ fg:'#475569', bg:'#F1F5F9', solid:'#94A3B8' },
      // Ask Zeus AI accent, HubSpot Breeze style: orange -> magenta -> purple. Used only inside the assistant.
      ai: { orange:'#FF5C35', pink:'#E8368F', purple:'#7B3FE4', fg:'#6531C9', 100:'#EDE5FF', 50:'#F7F3FF', warm:'#FFF4F0' },
      pending:{ fg:'#6D28D9', bg:'#F5F3FF', solid:'#8B5CF6' },
      zone: {
        coffee:{ DEFAULT:'#E11D48', tint:'#FFF1F2' },  cold:{ DEFAULT:'#0284C7', tint:'#F0F9FF' },
        prep:{ DEFAULT:'#EA580C', tint:'#FFF7ED' },    bakery:{ DEFAULT:'#CA8A04', tint:'#FEFCE8' },
        salads:{ DEFAULT:'#16A34A', tint:'#F0FDF4' },  hot:{ DEFAULT:'#7C3AED', tint:'#F5F3FF' },
        takeaway:{ DEFAULT:'#2563EB', tint:'#EFF6FF' }, service:{ DEFAULT:'#0891B2', tint:'#ECFEFF' },
      },
      chart: { 1:'#2F74E6', '1l':'#A9C6F5', 2:'#10B981', '2l':'#86E0C1', 3:'#8B5CF6', 4:'#F59E0B', 5:'#06B6D4', 6:'#334155', grid:'#F1F5F9', axis:'#64748B' },
    },
    extend: {
      fontFamily: { sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'] },
      fontSize: {
        display: ['30px', { lineHeight: '36px', fontWeight: '600', letterSpacing: '-0.02em' }],
        'page-title': ['22px', { lineHeight: '28px', fontWeight: '600', letterSpacing: '-0.015em' }],
        kpi: ['26px', { lineHeight: '32px', fontWeight: '600', letterSpacing: '-0.02em' }],
        'kpi-sm': ['20px', { lineHeight: '28px', fontWeight: '600', letterSpacing: '-0.01em' }],
        section: ['15px', { lineHeight: '22px', fontWeight: '600', letterSpacing: '-0.005em' }],
        subtitle: ['13px', { lineHeight: '20px', fontWeight: '500' }],
        body: ['14px', { lineHeight: '20px' }],
        small: ['13px', { lineHeight: '18px' }],
        caption: ['12px', { lineHeight: '16px' }],
        overline: ['11px', { lineHeight: '16px', letterSpacing: '0.06em', fontWeight: '600' }],
      },
      borderRadius: { sm:'4px', DEFAULT:'6px', md:'8px', lg:'10px', xl:'14px', pill:'9999px' },
      boxShadow: {
        card:'0 1px 2px rgba(15,23,42,0.04)',
        raised:'0 6px 20px -6px rgba(15,23,42,0.14), 0 1px 2px rgba(15,23,42,0.05)',
        overlay:'0 24px 48px -12px rgba(15,23,42,0.28)',
        focus:'0 0 0 3px rgba(15,91,216,0.28)',
        'focus-ai':'0 0 0 3px rgba(123,63,228,0.22)',
        'focus-gold':'0 0 0 3px rgba(15,91,216,0.28)',
        xs:'0 1px 2px rgba(15,23,42,0.06)',
      },
      backgroundImage: {
        'ai': 'linear-gradient(135deg, #FF5C35 0%, #E8368F 52%, #7B3FE4 100%)',
        'ai-soft': 'linear-gradient(135deg, #FFF4F0 0%, #FDF1F7 50%, #F4EFFF 100%)',
      },
      screens: { md:'768px', lg:'1024px', xl:'1280px', '2xl':'1440px', '3xl':'1920px' },
      keyframes: { 'slide-in': { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } }, 'fade-in': { from: { opacity: 0 }, to: { opacity: 1 } } },
      animation: { 'slide-in': 'slide-in 200ms ease-out', 'fade-in': 'fade-in 150ms ease-out' },
    },
  },
  plugins: [],
};
