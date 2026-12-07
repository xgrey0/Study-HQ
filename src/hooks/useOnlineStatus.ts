import { useCallback, useEffect, useRef, useState } from 'react';
import {
  shouldTreatConnectivityAsOffline,
  type FirebaseDiagnostic,
} from '../lib/firebaseDiagnostics';
import {
  checkFirestoreConnection,
  firebaseConfigValidation,
} from '../services/firebase';

export interface ConnectivityStatus {
  isOnline: boolean;
  isChecking: boolean;
  connectionDiagnostic: FirebaseDiagnostic | null;
  recheckConnectivity: () => Promise<boolean>;
  reportNetworkFailure: (diagnostic: FirebaseDiagnostic) => void;
  reportConnectivityRestored: () => void;
}

export function useConnectivityStatus(): ConnectivityStatus {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [connectionDiagnostic, setConnectionDiagnostic] =
    useState<FirebaseDiagnostic | null>(firebaseConfigValidation.diagnostic);
  const inFlightRef = useRef<Promise<boolean> | null>(null);

  const recheckConnectivity = useCallback(async (): Promise<boolean> => {
    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const probe = (async () => {
      if (!firebaseConfigValidation.valid) {
        setConnectionDiagnostic(firebaseConfigValidation.diagnostic);
        setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
        setIsChecking(false);
        return false;
      }

      setIsChecking(true);
      try {
        const result = await checkFirestoreConnection();
        const browserOnline =
          typeof navigator !== 'undefined' ? navigator.onLine : true;
        const offline = shouldTreatConnectivityAsOffline({
          browserOnline,
          probeSucceeded: result.reachable,
          probeCategory: result.diagnostic?.category ?? null,
        });

        setIsOnline(!offline);
        setConnectionDiagnostic(result.reachable ? null : result.diagnostic);
        return result.reachable;
      } finally {
        setIsChecking(false);
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = probe;
    return probe;
  }, []);

  const reportNetworkFailure = useCallback((diagnostic: FirebaseDiagnostic) => {
    setConnectionDiagnostic(diagnostic);
    if (diagnostic.category === 'network') {
      setIsOnline(false);
    }
  }, []);

  const reportConnectivityRestored = useCallback(() => {
    setIsOnline(true);
    setConnectionDiagnostic(null);
  }, []);

  useEffect(() => {
    void recheckConnectivity();

    const handleOnline = () => {
      void recheckConnectivity();
    };
    const handleOffline = () => {
      void recheckConnectivity();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [recheckConnectivity]);

  return {
    isOnline,
    isChecking,
    connectionDiagnostic,
    recheckConnectivity,
    reportNetworkFailure,
    reportConnectivityRestored,
  };
}

export function useOnlineStatus(): boolean {
  const { isOnline } = useConnectivityStatus();
  return isOnline;
}
