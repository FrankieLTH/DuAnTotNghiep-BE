import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent } from 'react';

type Direction = -1 | 0 | 1;
type Motion = { index: number; direction: Direction };

const offset = (pixels: number) => `translate3d(${pixels}px, 0, 0)`;

export function useRoomSlideMotion(index: number, count: number, setIndex: (index: number) => void, autoPlayMs: number) {
  const track = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; startedAt: number; width: number; horizontal: boolean } | null>(null);
  const [motion, setMotion] = useState<Motion | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const latestIndex = useRef(index);

  useLayoutEffect(() => { latestIndex.current = index; }, [index]);

  useEffect(() => {
    const viewport = track.current?.parentElement;
    if (!autoPlayMs || !viewport || count < 2 || hovered || focused) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      window.clearInterval(timer);
      if (!entry.isIntersecting) return;
      timer = window.setInterval(() => {
        if (document.hidden || reduceMotion.matches || gesture.current) return;
        setMotion(current => current ?? { index: (latestIndex.current + 1) % count, direction: 1 });
      }, autoPlayMs);
    });
    observer.observe(viewport);
    return () => { observer.disconnect(); window.clearInterval(timer); };
  }, [autoPlayMs, count, hovered, focused]);

  useLayoutEffect(() => {
    const element = track.current;
    if (!element || !motion) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof element.animate !== 'function') {
      element.style.transform = '';
      setIndex(motion.index);
      setMotion(null);
      return;
    }

    const animation = element.animate([
      { transform: element.style.transform || offset(0) },
      { transform: `translate3d(${-motion.direction * 100}%, 0, 0)` },
    ], {
      duration: motion.direction ? 340 : 220,
      easing: 'cubic-bezier(.22,.68,.2,1)',
      fill: 'forwards',
    });
    animation.onfinish = () => {
      setIndex(motion.index);
      setMotion(null);
    };
    return () => {
      animation.onfinish = null;
      animation.cancel();
      element.style.transform = '';
    };
  }, [motion, setIndex]);

  function move(direction: -1 | 1) {
    if (count > 1 && !motion && !gesture.current) setMotion({ index: (index + direction + count) % count, direction });
  }

  function show(position: number) {
    if (position !== index && !motion && !gesture.current) setMotion({ index: position, direction: position > index ? 1 : -1 });
  }

  function reset() {
    gesture.current = null;
    if (track.current) track.current.style.transform = '';
    setMotion(null);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (count < 2 || motion || !event.isPrimary || event.button !== 0) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width: event.currentTarget.clientWidth,
      startedAt: performance.now(), horizontal: false };
    // Preserve button clicks on taps. Capture the viewport once a swipe starts.
    const button = (event.target as Element).closest('button');
    (button ?? event.currentTarget).setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId || !track.current) return;
    const x = event.clientX - current.x;
    const y = event.clientY - current.y;
    if (!current.horizontal) {
      if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) { gesture.current = null; return; }
      if (Math.abs(x) < 8) return;
      current.horizontal = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    track.current.style.transform = offset(Math.max(-current.width, Math.min(current.width, x)));
  }

  function settle(event: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    gesture.current = null;
    if (!current.horizontal) return;
    const x = event.clientX - current.x;
    const distance = Math.abs(x);
    const flick = distance > 24 && performance.now() - current.startedAt < 175;
    if (cancelled || (distance < Math.min(72, current.width * .18) && !flick)) {
      setMotion({ index, direction: 0 });
    } else {
      move(x < 0 ? 1 : -1);
    }
  }

  const autoplayHandlers = {
    onPointerEnter: (event: PointerEvent<HTMLElement>) => { if (event.pointerType === 'mouse') setHovered(true); },
    onPointerLeave: () => setHovered(false),
    onFocus: (event: FocusEvent<HTMLElement>) => { if (event.target.matches(':focus-visible')) setFocused(true); },
    onBlur: (event: FocusEvent<HTMLElement>) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); },
  };

  return { track, motion, move, show, reset, autoplayHandlers, pointerHandlers: {
    onPointerDown, onPointerMove,
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => settle(event, false),
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => settle(event, true),
    onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => event.target === event.currentTarget && settle(event, true),
  } };
}
