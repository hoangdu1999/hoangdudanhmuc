import { useEffect, useState } from 'react';
import { getVietnamDayKey } from '../domain/clientPortfolio';

/**
 * Tracks the current Vietnam (Asia/Ho_Chi_Minh) calendar day in real time.
 * Only triggers a re-render when the calendar day rolls over (e.g. past 00:00 VN
 * or when returning to an overnight browser tab), ensuring margin maturity
 * countdowns automatically decrement from day to day without a manual reload.
 */
export function useRealtimeDayTick(): Date {
  const [dayState, setDayState] = useState<{ key: string; now: Date }>(() => {
    const now = new Date();
    return { key: getVietnamDayKey(now), now };
  });

  useEffect(() => {
    const checkRollover = () => {
      const nextNow = new Date();
      const nextKey = getVietnamDayKey(nextNow);
      setDayState((prev) =>
        prev.key === nextKey ? prev : { key: nextKey, now: nextNow }
      );
    };

    const intervalId = window.setInterval(checkRollover, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkRollover();
      }
    };

    window.addEventListener('focus', checkRollover);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', checkRollover);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return dayState.now;
}
