import { useCallback, useEffect, useState } from 'react';
import {
  applyServiceWorkerUpdate,
  registerSynergyServiceWorker,
  subscribeToSwUpdate,
} from '../lib/pwa';

export function useServiceWorkerStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [updateAvailable, setUpdateAvailable] = useState<boolean>(false);

  useEffect(() => {
    void registerSynergyServiceWorker();

    const unsubscribe = subscribeToSwUpdate((waiting) => {
      if (waiting) {
        setUpdateAvailable(true);
      }
    });

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleCustomUpdate = () => setUpdateAvailable(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('synergy:sw-update-available', handleCustomUpdate);

    return () => {
      unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('synergy:sw-update-available', handleCustomUpdate);
    };
  }, []);

  const applyUpdate = useCallback(() => {
    setUpdateAvailable(false);
    applyServiceWorkerUpdate();
  }, []);

  const dismissUpdate = useCallback(() => {
    setUpdateAvailable(false);
  }, []);

  return {
    isOnline,
    updateAvailable,
    applyUpdate,
    dismissUpdate,
  };
}
