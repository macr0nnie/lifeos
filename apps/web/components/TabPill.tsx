'use client';
import { useLayoutEffect, useRef } from 'react';

// Put first inside a `.pills` tab list: it slides to whichever tab has aria-selected="true".
export function TabPill() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current!, list = pill.parentElement!;
    const place = () => {
      const on = list.querySelector<HTMLElement>('[aria-selected="true"]');
      pill.style.opacity = on ? '1' : '0';
      if (!on) return;
      pill.style.width = `${on.offsetWidth}px`;
      pill.style.height = `${on.offsetHeight}px`;
      pill.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
    };
    pill.style.transition = 'none';
    place();
    list.classList.add('sliding');
    const frame = requestAnimationFrame(() => { pill.style.transition = ''; });
    const resize = new ResizeObserver(place);
    resize.observe(list);
    const select = new MutationObserver(place);
    select.observe(list, { attributes: true, subtree: true, attributeFilter: ['aria-selected'] });
    return () => { cancelAnimationFrame(frame); resize.disconnect(); select.disconnect(); list.classList.remove('sliding'); };
  }, []);
  return <span ref={ref} className="tab-pill" aria-hidden />;
}
