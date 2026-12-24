import { QREZA_ADMIN_BACKGROUND_SRC } from '@/src/constants/branding';
import { cn } from '@/src/utils/cn';

interface AppBackgroundBackdropProps {
  /** Login uses a lighter veil so the visual centerpiece reads clearly; admin uses a stronger readability veil. */
  variant: 'login' | 'admin';
}

/**
 * Fixed GPU-composited responsive background layer for QREZA Admin.
 * - Uses `position: fixed` + `pointer-events: none` (never `background-attachment: fixed`)
 *   for smooth scrolling and safe modal/drawer stacking on Android WebView and mobile browsers.
 * - Preserves exact 9:16 aspect ratio with zero stretching or distortion:
 *   - Portrait mobile: fills naturally with `object-cover` anchored slightly below top edge.
 *   - Landscape/tablet/desktop: renders the full composition via `md:object-contain` over a
 *     softly blurred ambient matching layer so key details are not cropped out.
 * - Hidden in print output (`print:hidden`) so printed QR card sheets stay pure white.
 */
export function AppBackgroundBackdrop({ variant }: AppBackgroundBackdropProps) {
  const isLogin = variant === 'login';

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden bg-[#f4efe2] print:hidden dark:bg-[#0D1014]"
      aria-hidden="true"
    >
      {/* Subtle ambient cover layer on wide/landscape screens to avoid flat side bars */}
      <img
        src={QREZA_ADMIN_BACKGROUND_SRC}
        alt=""
        decoding="async"
        className="hidden h-full w-full scale-110 object-cover object-center opacity-35 blur-2xl md:block dark:opacity-28"
      />

      {/* Primary unmodified background image (aspect-ratio preserved, zero distortion) */}
      <img
        src={QREZA_ADMIN_BACKGROUND_SRC}
        alt=""
        decoding="async"
        fetchPriority={isLogin ? 'high' : 'auto'}
        className="absolute inset-0 h-full w-full object-cover object-[center_18%] md:object-contain md:object-center"
      />

      {/* Top edge feather softens the top border seamlessly into the app palette */}
      <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-[#f4efe2] to-transparent dark:from-[#0D1014]" />

      {/* Readability veil tailored to light/dark theme and page density */}
      <div
        className={cn(
          'absolute inset-0',
          isLogin
            ? 'bg-gradient-to-b from-[#f8f4ea]/72 via-[#f8f4ea]/58 to-[#f8f4ea]/78 dark:from-[#0E1116]/68 dark:via-[#12151A]/52 dark:to-[#0B0D10]/76'
            : 'bg-gradient-to-b from-[#f8f4ea]/86 via-[#f8f4ea]/80 to-[#f8f4ea]/88 dark:from-[#0E1116]/82 dark:via-[#12151A]/76 dark:to-[#0B0D10]/86',
        )}
      />
    </div>
  );
}
