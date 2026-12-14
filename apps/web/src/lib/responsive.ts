import { useMediaQuery } from '@mantine/hooks';

/** Phone is below Mantine's sm breakpoint (48em / 768px). */
export const useIsPhone = () => useMediaQuery('(max-width: 47.99em)', false, { getInitialValueInEffect: false }) ?? false;
/** Desktop is lg and up (75em / 1200px). */
export const useIsDesktop = () => useMediaQuery('(min-width: 75em)', true, { getInitialValueInEffect: false }) ?? true;
