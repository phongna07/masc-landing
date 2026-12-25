type Effect = {
  element: HTMLElement;
  /** How far the page has scrolled through this effect, from 0 to 1. */
  progress: () => number;
  /** Seconds the effect takes to catch up with the scroll position. */
  lag: number;
  apply: (style: CSSStyleDeclaration, progress: number) => void;
  shown?: number;
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const between = (from: number, to: number, progress: number) => from + (to - from) * progress;

/** Runs while any part of the section is on screen. */
const acrossViewport = (section: Element) => () => {
  const { top, height } = section.getBoundingClientRect();
  return clamp((window.innerHeight - top) / (window.innerHeight + height));
};

/** Moves an image a little slower than the page. Brightness is optional because repainting it costs more. */
function parallax(page: HTMLElement, { image, section, lag, move, scale, brightness, saturate }: {
  image: string; section: string; lag: number;
  move: [number, number]; scale: [number, number];
  brightness?: [number, number]; saturate?: [number, number];
}): Effect[] {
  const element = page.querySelector<HTMLElement>(image);
  const trigger = page.querySelector(section);
  if (!element || !trigger) return [];
  return [{
    element, lag, progress: acrossViewport(trigger),
    apply: (style, progress) => {
      style.transform = `translateY(${between(...move, progress)}%) scale(${between(...scale, progress)})`;
      if (brightness && saturate) style.filter = `brightness(${between(...brightness, progress)}) saturate(${between(...saturate, progress)})`;
    },
  }];
}

function scrollEffects(page: HTMLElement) {
  const effects: Effect[] = [
    ...parallax(page, { image: ".organizer-image", section: ".portal-wrap", lag: 1.1, move: [-10, 10], scale: [1.12, 1.03] }),
    ...parallax(page, { image: ".why-media img", section: ".why", lag: 1.25, move: [-8, 9], scale: [1.13, 1.04], brightness: [0.7, 0.56], saturate: [0.96, 0.82] }),
    ...parallax(page, { image: ".criteria-media img", section: ".criteria", lag: 1.25, move: [-8, 9], scale: [1.13, 1.04], brightness: [0.68, 0.54], saturate: [0.92, 0.8] }),
    ...parallax(page, { image: ".journey-image img", section: ".journey-layout", lag: 1.2, move: [-7, 7], scale: [1.1, 1.02] }),
  ];

  const hero = page.querySelector(".hero");
  const heroContent = page.querySelector<HTMLElement>(".hero-content");
  if (hero && heroContent) effects.push({
    element: heroContent, lag: 0.8,
    progress: () => {
      const { top, height } = hero.getBoundingClientRect();
      return clamp((-top - height * 0.35) / (height * 0.65));
    },
    apply: (style, progress) => {
      style.transform = progress ? `translateY(${16 * progress}%)` : "";
      style.opacity = String(between(1, 0.25, progress));
    },
  });

  for (const item of page.querySelectorAll<HTMLElement>(".timeline-item")) effects.push({
    element: item, lag: 0,
    progress: () => {
      const { top, height } = item.getBoundingClientRect();
      return clamp((window.innerHeight * 0.68 - top) / (window.innerHeight * 0.26 + height));
    },
    apply: (style, progress) => { style.opacity = String(between(0.28, 1, progress)); },
  });

  const bar = page.querySelector<HTMLElement>(".scroll-progress span");
  if (bar) effects.push({
    element: bar, lag: 0.15,
    progress: () => clamp(window.scrollY / Math.max(1, document.documentElement.scrollHeight - window.innerHeight)),
    apply: (style, progress) => { style.transform = `scaleX(${progress})`; },
  });
  return effects;
}

/** Fades sections in the first time they are scrolled into view. */
function revealOnScroll(page: HTMLElement) {
  // Content already on screen stays put, because hiding it after it was shown would flicker.
  const waiting = [...page.querySelectorAll<HTMLElement>(".reveal")]
    .filter((element) => element.getBoundingClientRect().top > window.innerHeight * 0.88);
  for (const element of waiting) element.style.opacity = "0";

  const observer = new IntersectionObserver((entries) => {
    entries.filter((entry) => entry.isIntersecting).forEach(({ target }, index) => {
      observer.unobserve(target);
      (target as HTMLElement).style.opacity = "";
      target.animate(
        [{ opacity: 0, transform: "translateY(34px)" }, { opacity: 1, transform: "none" }],
        { duration: 1000, delay: index * 120, easing: "cubic-bezier(0.215, 0.61, 0.355, 1)", fill: "backwards" },
      );
    });
  }, { rootMargin: "0px 0px -12% 0px" });
  for (const element of waiting) observer.observe(element);

  return () => {
    observer.disconnect();
    for (const element of waiting) element.style.opacity = "";
  };
}

/** Starts the landing page's scroll effects and returns a function that removes them. */
export function startHomeAnimations(page: HTMLElement) {
  const stopReveal = revealOnScroll(page);
  const effects = scrollEffects(page);
  let frame = 0;
  let previous = 0;

  const update = (time: number) => {
    const elapsed = previous ? Math.min(0.1, (time - previous) / 1000) : 1 / 60;
    // Measure everything before changing anything, so the browser lays the page out once per frame.
    const targets = effects.map((effect) => effect.progress());
    let moving = false;
    effects.forEach((effect, index) => {
      const target = targets[index] ?? 0;
      const shown = effect.shown ?? target;
      let next = effect.lag ? shown + (target - shown) * (1 - Math.exp((-4 * elapsed) / effect.lag)) : target;
      if (Math.abs(target - next) < 0.0005) next = target;
      else moving = true;
      if (next === effect.shown) return;
      effect.shown = next;
      effect.apply(effect.element.style, next);
    });
    previous = moving ? time : 0;
    frame = moving ? requestAnimationFrame(update) : 0;
  };
  const request = () => { frame ||= requestAnimationFrame(update); };

  request();
  window.addEventListener("scroll", request, { passive: true });
  // Also covers images and fonts that change the page's height after they load.
  const resized = new ResizeObserver(request);
  resized.observe(page);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", request);
    resized.disconnect();
    stopReveal();
    for (const { element } of effects) for (const property of ["transform", "opacity", "filter"]) element.style.removeProperty(property);
  };
}
