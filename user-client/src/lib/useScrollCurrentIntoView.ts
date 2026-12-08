import { useEffect, type RefObject } from 'react';

/**
 * For a nav that scrolls sideways on phones: scrolls it so the link marked
 * aria-current="page" is in view. Does nothing when the nav fits.
 */
export function useScrollCurrentIntoView(ref: RefObject<HTMLElement>, key: unknown) {
  useEffect(() => {
    const nav = ref.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current || nav.scrollWidth <= nav.clientWidth) return;
    // Centre it, so the neighbouring links show there is more to scroll to.
    const link = current.getBoundingClientRect();
    const box = nav.getBoundingClientRect();
    nav.scrollLeft += link.left - box.left - (box.width - link.width) / 2;
  }, [ref, key]);
}
