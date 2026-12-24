import { useLayoutEffect, useRef } from 'react';

// A row of tabs can be wider than a phone. This slides it until the chosen one is in the middle.
export function useChosenTab(chosen) {
  const row = useRef(null);
  useLayoutEffect(() => {
    const tab = row.current.querySelector('[aria-current]');
    if (!tab) return;
    const middle = (element) => {
      const { left, width } = element.getBoundingClientRect();
      return left + width / 2;
    };
    row.current.scrollLeft += middle(tab) - middle(row.current);
  }, [chosen]);
  return row;
}
