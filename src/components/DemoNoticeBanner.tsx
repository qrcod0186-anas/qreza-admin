import type { ViewLoadMode } from '@/src/types';

interface DemoNoticeBannerProps {
  loadMode: ViewLoadMode;
  onChangeLoadMode: (mode: ViewLoadMode) => void;
  onResetDemo: () => void;
}

/**
 * Legacy disconnected component retained unused after live Supabase migration.
 */
export function DemoNoticeBanner(_props: DemoNoticeBannerProps) {
  return null;
}
