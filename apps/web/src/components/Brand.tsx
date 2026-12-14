import { Box } from '@mantine/core';
import logoDark from '@/assets/brand/onindus-logo-dark.svg';
import logo from '@/assets/brand/onindus-logo.svg';
import markDark from '@/assets/brand/onindus-mark-dark.svg';
import mark from '@/assets/brand/onindus-mark.svg';

/**
 * OnIndus artwork from docs/Brand Guidelines.pdf (pages 1 and 8), never recoloured or stretched.
 * The dark scheme gets the guidelines' "on dark background" version.
 */
function Art({ light, dark, height, alt }: { light: string; dark: string; height: number; alt: string }) {
  // No inline display: it would override Mantine's darkHidden / lightHidden.
  const style = { height, width: 'auto' };
  return (
    <>
      <Box component="img" src={light} alt={alt} style={style} darkHidden />
      <Box component="img" src={dark} alt={alt} style={style} lightHidden />
    </>
  );
}

/** The monogram alone, which the guidelines allow in tight spaces. */
export function OnIndusMark({ height = 32 }: { height?: number }) {
  return <Art light={mark} dark={markDark} height={height} alt="OnIndus" />;
}

/** Full logo: monogram, wordmark and tagline. */
export function OnIndusLogo({ height = 88 }: { height?: number }) {
  return <Art light={logo} dark={logoDark} height={height} alt="OnIndus: Construction, Technology, People" />;
}
