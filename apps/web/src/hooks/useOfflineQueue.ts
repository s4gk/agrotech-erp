import { useEffect, useState } from 'react';
import { getQueueSize, subscribeQueue } from '@/lib/offline-queue';

export function usePendingSyncCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let active = true;
    getQueueSize().then((n) => {
      if (active) setCount(n);
    });
    const unsub = subscribeQueue((n) => setCount(n));
    return () => {
      active = false;
      unsub();
    };
  }, []);
  return count;
}
