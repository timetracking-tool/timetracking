import { createTheme, MantineColorsTuple } from '@mantine/core';

/** Trax blue: shade 7 is the brand (#0B67A0), kept from the legacy header (frontend-design §6.1). */
const trax: MantineColorsTuple = [
  '#e7f2f9', '#cfe4f2', '#a0cae6', '#6eaed9', '#4597ce',
  '#2a88c7', '#1a7cb8', '#0b67a0', '#085a8d', '#044c79',
];

export const theme = createTheme({
  primaryColor: 'trax',
  primaryShade: { light: 7, dark: 4 },
  colors: { trax },
  fontFamily: "'Inter Variable', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif",
  headings: {
    fontWeight: '700',
    sizes: {
      h1: { fontSize: '24px', lineHeight: '32px' },
      h2: { fontSize: '20px', lineHeight: '28px', fontWeight: '600' },
      h3: { fontSize: '16px', lineHeight: '24px', fontWeight: '600' },
    },
  },
  defaultRadius: 'md',
  radius: { md: '8px', lg: '12px' },
  cursorType: 'pointer',
  components: {
    Card: { defaultProps: { radius: 'lg', withBorder: true, padding: 'lg' } },
    Paper: { defaultProps: { radius: 'lg' } },
    Button: { defaultProps: { radius: 'md' } },
    Badge: { defaultProps: { radius: 'xl', variant: 'light' } },
    Modal: { defaultProps: { radius: 'lg', centered: true } },
  },
});

/** Status tones from the Foundations board: colour is never the only signal. */
export const tone = {
  success: '#1F7A35',
  warning: '#C2410C',
  danger: '#C92A2A',
  inApproval: '#4C3FB0',
  muted: '#59616B',
  page: '#F4F6F8',
};
