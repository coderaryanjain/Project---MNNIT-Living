import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

// Which photo is open full screen. That's kept in the history, so that Back closes it.
export function useViewer() {
  const { key, pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const id = state?.photo;

  // Going there and back takes a moment, and a second tap mustn't do it twice.
  const going = useRef(false);
  useEffect(() => {
    going.current = false;
  }, [key]);
  const go = (...where) => {
    if (going.current) return;
    going.current = true;
    navigate(...where);
  };

  return {
    id,
    open: (photo) =>
      go({ pathname, search, hash }, { state: { ...state, photo }, preventScrollReset: true }),
    // It also says so when Back has closed it, and then there's nothing left to do.
    close: () => id && go(-1),
  };
}
