'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { Observer } from 'gsap/Observer';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useRef } from 'react';
import { ParticleBackground } from './ParticleBackground';

gsap.registerPlugin(ScrollTrigger, Observer);

const words = [
  '📚 eterno aprendiz',
  '🌧️ pluviófilo',
  '💻 amante da tecnologia',
  '✨ otimista',
];

// Out + in, one word per gesture (D-360-1 Observer variant).
const STEP_HALF = 0.3;
// Absorbs trackpad inertia tails after a step so a fling never skips a word.
const COOLDOWN = 0.15;
// Minimum swipe distance (px) that counts as a gesture.
const SWIPE_THRESHOLD = 40;
// Pin length: one viewport. The words advance by gestures, not by scroll
// distance, but real wheel bursts / smooth scrolling / trackpad momentum move
// the scroll position by far more than a few px in one frame, so a short range
// is jumped over and the pin never takes over (EOB-371).
const pinLength = () => `+=${Math.max(window.innerHeight, 400)}`;
// Native input (wheel/touch/keys) this recent counts as "the user is scrolling
// into the section" and may be clamped to the pin; Home/End/anchors are not.
const INPUT_WINDOW = 600;
// After Home/End, never take over (smooth scrolling passes through the range).
const JUMP_SUPPRESS = 1500;
// Suppression is extended this long after the last scroll event of a jump.
const JUMP_REST = 300;
// Right after engaging, a still-running native smooth scroll is re-clamped.
const REENGAGE_WINDOW = 300;
// Y offset of words that are not the current one (above: -, below: +).
const OFFSET_Y = 50;

const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  ' ',
]);
// Safety margin (px) under one viewport for the overshoot clamp.
const OVERSHOOT_MARGIN = 32;
const NEXT_KEYS = new Set(['ArrowDown', 'PageDown', ' ']);
const PREV_KEYS = new Set(['ArrowUp', 'PageUp']);

function isInteractive(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(target.tagName)
  );
}

export function PersonaWords() {
  const containerRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Reduced motion: no pin, no inline styles; words stay a static list.
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const wordElements = gsap.utils.toArray(
          '.persona-word',
        ) as HTMLElement[];
        const last = wordElements.length - 1;

        let index = 0;
        let locked = false;
        let running: gsap.core.Timeline | null = null;
        let cooldown: gsap.core.Tween | null = null;
        let lastInput = Number.NEGATIVE_INFINITY;
        let noEngageUntil = 0;
        let engagedAt = Number.NEGATIVE_INFINITY;

        // Deterministic visible state derived only from `index`: the current
        // word is shown, every other one is hidden. Re-applied on every
        // engage/refresh so no half-finished tween can leave words stacked.
        const place = () => {
          wordElements.forEach((el, i) => {
            gsap.set(el, {
              opacity: i === index ? 1 : 0,
              y: i === index ? 0 : i < index ? -OFFSET_Y : OFFSET_Y,
            });
          });
        };
        const stopRunning = () => {
          running?.kill();
          running = null;
          cooldown?.kill();
          cooldown = null;
          gsap.killTweensOf(wordElements);
          locked = false;
        };
        place();
        // ScrollTrigger runs onEnter/onLeave synchronously on its first
        // refresh (page loaded already inside or past the section), before
        // the Observer exists. The callbacks are inert until it does; the
        // initial onScroll() call below takes over the starting position.
        let ready = false;

        const trigger = ScrollTrigger.create({
          trigger: containerRef.current,
          start: 'top top',
          end: pinLength,
          invalidateOnRefresh: true,
          pin: true,
          onEnter: (self) => ready && engage(self, 1),
          onEnterBack: (self) => ready && engage(self, -1),
          onLeave: () => ready && observer.disable(),
          onLeaveBack: () => ready && observer.disable(),
        });

        // Hands scrolling back to the browser just past the pinned range.
        const release = (dir: 1 | -1) => {
          observer.disable();
          trigger.scroll(dir === 1 ? trigger.end + 1 : trigger.start - 1);
        };

        const step = (dir: 1 | -1) => {
          if (locked) return;
          const target = index + dir;
          if (target < 0 || target > last) {
            release(dir);
            return;
          }
          // Snap any leftover state to the current word before animating, so
          // the transition always starts from a known state.
          stopRunning();
          place();
          locked = true;
          const from = wordElements[index];
          const to = wordElements[target];
          index = target;
          running = gsap
            .timeline({
              onComplete: () => {
                running = null;
                place();
                cooldown = gsap.delayedCall(COOLDOWN, () => {
                  cooldown = null;
                  locked = false;
                });
              },
            })
            .to(from, {
              opacity: 0,
              y: -50 * dir,
              duration: STEP_HALF,
              ease: 'power2.in',
            })
            .fromTo(
              to,
              { opacity: 0, y: 50 * dir },
              { opacity: 1, y: 0, duration: STEP_HALF, ease: 'power2.out' },
            );
        };

        const onKeyDown = (e: KeyboardEvent) => {
          if (e.altKey || e.ctrlKey || e.metaKey || isInteractive(e.target)) {
            return;
          }
          if (e.key === ' ' && e.shiftKey) {
            e.preventDefault();
            step(-1);
          } else if (NEXT_KEYS.has(e.key)) {
            e.preventDefault();
            step(1);
          } else if (PREV_KEYS.has(e.key)) {
            e.preventDefault();
            step(-1);
          }
        };

        // Touch swipe: one swipe past the threshold = one step. Pointer events
        // are used because touch-action: none (needed to stop native scrolling
        // during the swipe) turns touch input into pointer events.
        let startY: number | null = null;
        const onPointerDown = (e: PointerEvent) => {
          startY = e.pointerType === 'mouse' ? null : e.clientY;
        };
        const onPointerMove = (e: PointerEvent) => {
          if (startY === null) return;
          const dy = startY - e.clientY;
          if (Math.abs(dy) < SWIPE_THRESHOLD) return;
          startY = null; // one step per swipe
          step(dy > 0 ? 1 : -1);
        };
        const onPointerEnd = () => {
          startY = null;
        };

        // Observer direction: onUp = content moves up = user goes forward.
        const observer = Observer.create({
          type: 'wheel',
          wheelSpeed: -1,
          tolerance: 10,
          preventDefault: true,
          onUp: () => step(1),
          onDown: () => step(-1),
          onEnable: () => {
            window.addEventListener('keydown', onKeyDown);
            window.addEventListener('pointerdown', onPointerDown);
            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerEnd);
            window.addEventListener('pointercancel', onPointerEnd);
            // Lets touchmove be cancelled so the swipe is not scrolled natively.
            if (containerRef.current) {
              containerRef.current.style.touchAction = 'none';
            }
          },
          onDisable: () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerEnd);
            window.removeEventListener('pointercancel', onPointerEnd);
            if (containerRef.current)
              containerRef.current.style.touchAction = '';
          },
        });
        observer.disable();
        ready = true;

        function engage(self: ScrollTrigger, dir: 1 | -1) {
          if (observer.isEnabled) return;
          // ScrollTrigger's own enter callbacks also land here: a native jump
          // (Home/End/anchor/focus) passing through the range must not stop.
          if (performance.now() < noEngageUntil) return;
          const y = self.scroll();
          if (y < self.start || y > self.end) return;
          // Move 1px inside the range so the pin holds, then take over.
          self.scroll(dir === 1 ? self.start + 1 : self.end - 1);
          // A step interrupted by leaving the range must not keep running.
          stopRunning();
          place();
          engagedAt = performance.now();
          observer.enable();
        }

        // Native input tracking (passive, always on): tells a user scrolling
        // into the section apart from Home/End/anchor jumps.
        const noteInput = () => {
          lastInput = performance.now();
        };
        // Only real scrolling counts: wheel, touchmove and scroll keys. Taps
        // (touchstart/touchend), Tab and clicks do not.
        const noteKey = (e: KeyboardEvent) => {
          if (e.key === 'Home' || e.key === 'End') {
            noEngageUntil = performance.now() + JUMP_SUPPRESS;
          } else if (SCROLL_KEYS.has(e.key) && !isInteractive(e.target)) {
            noteInput();
          }
        };
        // Anchor navigation, focus-driven scrolling (Tab) and hash changes
        // are native jumps: never engage the pin because of them.
        const suppress = () => {
          lastInput = Number.NEGATIVE_INFINITY;
          noEngageUntil = performance.now() + JUMP_SUPPRESS;
        };
        const onClick = (e: MouseEvent) => {
          if (e.target instanceof Element && e.target.closest('a[href]')) {
            suppress();
          }
        };
        const inputEvents = ['wheel', 'touchmove'];
        for (const type of inputEvents) {
          window.addEventListener(type, noteInput, { passive: true });
        }
        window.addEventListener('keydown', noteKey, { passive: true });
        window.addEventListener('click', onClick, { capture: true });
        window.addEventListener('hashchange', suppress);
        window.addEventListener('focusin', suppress);

        // The Observer is ON only while the scroll position is inside the
        // pinned range and OFF everywhere else (Home/End, Tab focus, anchors,
        // scrollbar drag, momentum). Also catches landing exactly on `start`,
        // where onEnter does not fire, and (EOB-371) a wheel/touch burst that
        // jumps over the whole range: with modest overshoot (<= 1 viewport)
        // the position is clamped back to the pin and the Observer engages.
        let lastY = trigger.scroll();
        const onScroll = () => {
          const y = trigger.scroll();
          const prev = lastY;
          lastY = y;
          const now = performance.now();
          // A native jump (Home/End/anchor/focus) with smooth scrolling keeps
          // emitting scroll events for as long as it animates: stay
          // suppressed until it has rested.
          if (now < noEngageUntil) {
            noEngageUntil = Math.max(noEngageUntil, now + JUMP_REST);
          }
          const inRange = y >= trigger.start && y <= trigger.end;
          const userScrolling = now - lastInput < INPUT_WINDOW;
          if (observer.isEnabled) {
            if (inRange) return;
            // Native smooth scroll still animating right after engaging.
            if (userScrolling && now - engagedAt < REENGAGE_WINDOW) {
              trigger.scroll(
                y > trigger.end ? trigger.end - 1 : trigger.start + 1,
              );
              return;
            }
            observer.disable();
          } else if (now < noEngageUntil) {
            return;
          } else if (inRange) {
            engage(trigger, y >= (trigger.start + trigger.end) / 2 ? -1 : 1);
          } else if (userScrolling) {
            // Strictly less than one viewport (with margin): a one-viewport
            // jump is an anchor/native jump, never a scroll burst.
            const max = window.innerHeight - OVERSHOOT_MARGIN;
            const down =
              prev < trigger.start && y > trigger.end && y - trigger.end < max;
            const up =
              prev > trigger.end &&
              y < trigger.start &&
              trigger.start - y < max;
            if (down || up) {
              trigger.scroll(down ? trigger.start + 1 : trigger.end - 1);
              engage(trigger, down ? 1 : -1);
            }
          }
        };
        const onRefresh = () => {
          if (!running) place();
          lastY = trigger.scroll();
        };
        ScrollTrigger.addEventListener('refresh', onRefresh);
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();

        return () => {
          window.removeEventListener('scroll', onScroll);
          ScrollTrigger.removeEventListener('refresh', onRefresh);
          for (const type of inputEvents) {
            window.removeEventListener(type, noteInput);
          }
          window.removeEventListener('keydown', noteKey);
          window.removeEventListener('click', onClick, { capture: true });
          window.removeEventListener('hashchange', suppress);
          window.removeEventListener('focusin', suppress);
          stopRunning();
          observer.kill();
          trigger.kill();
        };
      });

      return () => mm.revert();
    },
    { scope: containerRef },
  );

  return (
    <section
      ref={containerRef}
      className="h-screen motion-reduce:h-auto motion-reduce:min-h-screen w-full flex items-center justify-center bg-background overflow-hidden relative border-t border-b border-border/10"
    >
      <ParticleBackground />
      <ul className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none motion-reduce:pointer-events-auto motion-reduce:relative motion-reduce:inset-auto motion-reduce:gap-6">
        {words.map((word) => (
          <li
            key={word}
            className="persona-word absolute opacity-0 first:opacity-100 motion-reduce:static motion-reduce:opacity-100"
          >
            <h2 className="text-5xl md:text-7xl lg:text-[10rem] font-black text-center uppercase tracking-tighter text-foreground px-4 leading-none motion-reduce:lg:text-7xl">
              {word}
              <span className="text-primary">.</span>
            </h2>
          </li>
        ))}
      </ul>
    </section>
  );
}
