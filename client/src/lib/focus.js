import { useEffect } from 'react';

// After a failed try, puts the cursor on the first thing that needs fixing.
export function useFocusOnError(form, fields) {
  useEffect(() => {
    if (!Object.keys(fields).length) return;
    form.current?.querySelector('[aria-invalid], [data-wrong] input')?.focus();
  }, [form, fields]);
}
