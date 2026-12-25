import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { CLOSE, keepInside, WHOLE, zoomAt } from './zoom.js';

// Two taps closer together than this are one double tap.
const TWICE = 350;

const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const between = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// Looking at one photo closely, by mouse, finger, trackpad and button. `strip` is for the element
// that holds the photos side by side, the one at `at` is in view, and a tap beside it calls
// `onBeside`.
export function useCloseUp(at, onBeside) {
  const strip = useRef(null);
  const [closeUp, setCloseUp] = useState(false);
  // These change with every move of a finger, so React isn't bothered with them.
  const view = useRef(WHOLE);
  const fingers = useRef(new Map());
  const press = useRef({ moved: false, byMouse: false });
  const lastTap = useRef({ at: 0 });

  // Not from the middle of the window, because a scrollbar may take up some of that.
  const spot = ({ clientX, clientY }) => {
    const { left, top, width, height } = strip.current.getBoundingClientRect();
    return { x: clientX - left - width / 2, y: clientY - top - height / 2 };
  };
  const place = (next, smoothly = false) => {
    const { children, clientWidth: width, clientHeight: height } = strip.current;
    const image = children[at]?.firstElementChild;
    if (!image) return;
    const size = { width: image.offsetWidth, height: image.offsetHeight };
    view.current = keepInside(next, size, { width, height });
    const { scale, x, y } = view.current;
    image.style.transition = smoothly ? '' : 'none';
    image.style.transform = scale > 1 ? `translate(${x}px, ${y}px) scale(${scale})` : '';
    setCloseUp(scale > 1);
  };
  const moveBy = (x, y) => place({ ...view.current, x: view.current.x + x, y: view.current.y + y });
  const zoomBy = (factor, point = WHOLE, smoothly = false) =>
    place(zoomAt(view.current, point, view.current.scale * factor), smoothly);
  const stepBack = (smoothly = false) => place(WHOLE, smoothly);
  const toggle = (point = WHOLE) =>
    place(view.current.scale > 1 ? WHOLE : zoomAt(WHOLE, point, CLOSE), true);

  const onWheel = useEffectEvent((event) => {
    const { ctrlKey, deltaX, deltaY } = event;
    // Pinching a trackpad arrives as a turning wheel with Ctrl held down.
    if (!ctrlKey && view.current.scale === 1) return;
    event.preventDefault();
    // A real wheel turns in far bigger steps than a trackpad.
    const step = Math.max(-25, Math.min(25, deltaY));
    if (ctrlKey) zoomBy(Math.exp(-step / 100), spot(event));
    else moveBy(-deltaX, -deltaY);
  });
  // A finger that moves the photo isn't scrolling. Unless it's told so, Chrome goes on with a glide
  // that nobody sees, and on Android, Windows and Linux the next tap does nothing but stop it.
  const onTouchMove = useEffectEvent((event) => {
    if (view.current.scale > 1 && event.cancelable) event.preventDefault();
  });
  useEffect(() => {
    const element = strip.current;
    const turn = (event) => onWheel(event);
    const move = (event) => onTouchMove(event);
    // React's own listeners can't stop the browser from doing its part.
    element.addEventListener('wheel', turn, { passive: false });
    element.addEventListener('touchmove', move, { passive: false });
    return () => {
      element.removeEventListener('wheel', turn);
      element.removeEventListener('touchmove', move);
    };
  }, []);

  const lift = ({ pointerId }) => {
    fingers.current.delete(pointerId);
    const { scale } = view.current;
    if (!fingers.current.size && scale > 1 && scale < 1.1) stepBack(true);
  };
  const handlers = {
    onPointerDown(event) {
      const { pointerId, pointerType, currentTarget, button } = event;
      if (button) return;
      const here = spot(event);
      const byMouse = pointerType === 'mouse';
      // It may have been let go of outside the window.
      if (byMouse) fingers.current.clear();
      press.current = { moved: fingers.current.size > 0, byMouse };
      fingers.current.set(pointerId, { ...here, from: here });
      if (view.current.scale > 1) currentTarget.setPointerCapture(pointerId);
    },
    onPointerMove(event) {
      const before = fingers.current.get(event.pointerId);
      if (!before) return;
      const here = spot(event);
      const [other] = [...fingers.current.values()].filter((finger) => finger !== before);
      fingers.current.set(event.pointerId, { ...here, from: before.from });
      if (apart(here, before.from) > 6) press.current.moved = true;
      if (other) {
        const [was, is] = [between(before, other), between(here, other)];
        zoomBy(apart(here, other) / Math.max(1, apart(before, other)), was);
        moveBy(is.x - was.x, is.y - was.y);
      } else if (view.current.scale > 1 && press.current.moved) {
        moveBy(here.x - before.x, here.y - before.y);
      }
    },
    onPointerUp: lift,
    onPointerCancel: lift,
    onClick(event) {
      const { moved, byMouse } = press.current;
      // The second half of a double click adds nothing.
      if (moved || (byMouse && event.detail > 1)) return;
      const here = spot(event);
      if (view.current.scale === 1 && event.target.tagName !== 'IMG') {
        onBeside(event);
        return;
      }
      if (byMouse) {
        toggle(here);
        return;
      }
      const twice =
        event.timeStamp - lastTap.current.at < TWICE && apart(here, lastTap.current) < 30;
      lastTap.current = twice ? { at: 0 } : { ...here, at: event.timeStamp };
      if (twice) toggle(here);
    },
  };

  return { strip, closeUp, handlers, toggle, stepBack, zoomBy, moveBy };
}
