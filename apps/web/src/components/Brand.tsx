import { Box } from '@mantine/core';
import logo from '@/assets/brand/onindus-logo.svg';
import mark from '@/assets/brand/onindus-mark.svg';

/**
 * OnIndus artwork from docs/Brand Guidelines.pdf (page 1), always in its own colours.
 * In the dark scheme it sits on a white tile (.tt-logo-tile) so the navy stays legible.
 */
function Art({ src, height, alt, pad }: { src: string; height: number; alt: string; pad: number }) {
  return (
    <Box className="tt-logo-tile" style={{ '--tt-logo-pad': `${pad}px` } as React.CSSProperties}>
      <Box component="img" src={src} alt={alt} style={{ height, width: 'auto', display: 'block' }} />
    </Box>
  );
}

/** The monogram alone, which the guidelines allow in tight spaces. */
export function OnIndusMark({ height = 32 }: { height?: number }) {
  return <Art src={mark} height={height} alt="OnIndus" pad={3} />;
}

/** Full logo: monogram, wordmark and tagline. */
export function OnIndusLogo({ height = 88 }: { height?: number }) {
  return <Art src={logo} height={height} alt="OnIndus: Construction, Technology, People" pad={12} />;
}
