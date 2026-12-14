import { useCallback, useEffect, useState } from 'react';
import { SupabaseIntegrationError } from '@/src/lib/supabase';

interface UseAsyncDataResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  isPermissionError: boolean;
  reload: () => Promise<void>;
}

export function useAsyncData<T>(
  fetcher: () => Promise<{ data: T }>,
  deps: unknown[] = [],
): UseAsyncDataResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isPermissionError, setIsPermissionError] = useState<boolean>(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    setIsPermissionError(false);
    try {
      const res = await fetcher();
      setData(res.data);
    } catch (err) {
      // Never display stale previous data after a failed request
      setData(null);
      if (err instanceof SupabaseIntegrationError) {
        setError(err.message);
        setIsPermissionError(err.isPermissionError);
      } else {
        setError(err instanceof Error ? err.message : 'Unknown connection error');
        setIsPermissionError(false);
      }
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    data,
    loading,
    error,
    isPermissionError,
    reload,
  };
}
