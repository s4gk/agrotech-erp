import { useSyncExternalStore } from 'react';
import { isOnline, subscribeOnline } from '@/lib/connectivity';

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeOnline, isOnline, () => true);
}
