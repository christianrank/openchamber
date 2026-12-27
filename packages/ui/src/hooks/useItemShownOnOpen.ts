import { useEffect, useRef } from 'react';

export function useItemShownOnOpen(listed: boolean) {
  const item = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (listed) item.current?.scrollIntoView({ block: 'nearest' });
  }, [listed]);
  return item;
}
