import { createTheme, MantineColorsTuple } from '@mantine/core';

/**
 * OnIndus brand palette (docs/Brand Guidelines.pdf, page 3):
 * navy #35526C (C85 M65 Y40 K20), teal #20899F (C80 M30 Y30 K5), cyan #28B6C9 (C70 M5 Y20 K0).
 */
export const brand = { navy: '#35526c', teal: '#20899f', cyan: '#28b6c9' };

/** Primary: brand teal at shade 6; shade 7 carries white button text at 4.9:1. */
const trax: MantineColorsTuple = [
  '#e7f6f8', '#cbebef', '#9ad7e0', '#64c1cf', '#3bafc0',
  '#2a9db0', '#20899f', '#1b7a8e', '#166474', '#104d5a',
];

/** Brand navy at shade 7: headings, the logo wordmark, strong accents. */
const navy: MantineColorsTuple = [
  '#eef2f6', '#d9e2eb', '#b3c4d4', '#8aa3bb', '#6886a4',
  '#527190', '#41607e', '#35526c', '#2a4358', '#1f3344',
];

/** Brand cyan at shade 5. */
const cyan: MantineColorsTuple = [
  '#e8f8fa', '#cdeff3', '#9ee0e8', '#6dd0dc', '#46c3d2',
  '#28b6c9', '#1fa3b5', '#198b9b', '#137482', '#0d5c68',
];

/** Greys tinted towards the brand navy; shade 6 (dimmed text) passes 4.5:1 on white. */
const gray: MantineColorsTuple = [
  '#f5f7f9', '#edf1f4', '#e1e7ec', '#d0d8e0', '#b0bcc8',
  '#8a99a9', '#5f7387', '#4a5d70', '#364657', '#233140',
];

/** Dark scheme built on the brand navy, the ground the logo guidelines allow. */
const dark: MantineColorsTuple = [
  '#e3e9ef', '#b9c6d3', '#8fa1b3', '#687d92', '#34495d',
  '#2a3d50', '#213244', '#1a2836', '#131e2a', '#0d151e',
];

export const theme = createTheme({
  primaryColor: 'trax',
  primaryShade: { light: 7, dark: 7 },
  colors: { trax, navy, cyan, gray, dark },
  defaultGradient: { from: brand.navy, to: '#1b7a8e', deg: 135 },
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
  radius: { md: '10px', lg: '14px' },
  shadows: {
    xs: '0 1px 2px rgba(26, 40, 54, 0.04), 0 1px 3px rgba(26, 40, 54, 0.06)',
    sm: '0 1px 3px rgba(26, 40, 54, 0.05), 0 6px 16px -4px rgba(26, 40, 54, 0.08)',
    md: '0 4px 10px -2px rgba(26, 40, 54, 0.08), 0 12px 28px -6px rgba(26, 40, 54, 0.12)',
  },
  cursorType: 'pointer',
  components: {
    Card: { defaultProps: { radius: 'lg', withBorder: true, padding: 'lg', shadow: 'xs' } },
    Paper: { defaultProps: { radius: 'lg' } },
    Button: { defaultProps: { radius: 'md' } },
    // Badges never truncate: the text beside them gives way instead.
    Badge: { defaultProps: { radius: 'xl', variant: 'light' }, styles: { root: { flexShrink: 0, minWidth: 'max-content' }, label: { overflow: 'visible' } } },
    Modal: { defaultProps: { radius: 'lg', centered: true } },
  },
});

/** Status tones from the Foundations board: colour is never the only signal. */
export const tone = {
  success: '#16a34a',
  warning: '#ea580c',
  danger: '#e11d48',
  inApproval: '#9333ea',
  muted: '#5f7387',
  page: '#f4f7f9',
};
