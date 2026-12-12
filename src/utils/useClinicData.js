import { useEffect, useState } from 'react';
import { DATA_CHANGED } from './api';

/**
 * Pages that show data from the stores call this hook. When new data arrives from the
 * database (see syncAll.js) the page draws again. Returns a number that changes each time.
 * In demo mode (no backend) nothing arrives and nothing changes.
 */
export default function useClinicData() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setVersion((n) => n + 1);
    window.addEventListener(DATA_CHANGED, refresh);
    window.addEventListener('follow-ups-changed', refresh);
    return () => {
      window.removeEventListener(DATA_CHANGED, refresh);
      window.removeEventListener('follow-ups-changed', refresh);
    };
  }, []);
  return version;
}
