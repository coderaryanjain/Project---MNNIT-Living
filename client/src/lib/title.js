import { useEffect } from 'react';

export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | MNNIT Living` : 'MNNIT Living: buy and sell on campus';
  }, [title]);
}
