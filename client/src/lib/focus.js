import { useEffect } from 'react';

// Puts the cursor on the first thing that needs fixing. `fields` has to be a new object after each
// failed try and stay the same otherwise, or it would pull the cursor away while someone types.
export function useFocusOnError(form, fields) {
  useEffect(() => {
    if (!Object.keys(fields).length) return;
    form.current?.querySelector('[aria-invalid], [data-wrong] input')?.focus();
  }, [form, fields]);
}
