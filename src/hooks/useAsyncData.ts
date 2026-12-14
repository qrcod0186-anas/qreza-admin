import { useCallback, useEffect, useState } from 'react';
import type { ViewLoadMode } from '@/src/types';

interface UseAsyncDataResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  loadMode: ViewLoadMode;
  setLoadMode: (mode: ViewLoadMode) => void;
  reload: () => Promise<void>;
}

export function useAsyncData<T>(
  fetcher: () => Promise<{ data: T }>,
  deps: unknown[] = [],
): UseAsyncDataResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [loadMode, setLoadMode] = useState<ViewLoadMode>('ready');

  const reload = useCallback(async () => {
    if (loadMode === 'loading') {
      setLoading(true);
      setError(null);
      return;
    }
    if (loadMode === 'error') {
      setLoading(false);
      setError('SIMULATED_ERROR');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetcher();
      setData(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadMode, ...deps]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    data,
    loading: loading || loadMode === 'loading',
    error: loadMode === 'error' ? 'SIMULATED_ERROR' : error,
    loadMode,
    setLoadMode,
    reload,
  };
}
