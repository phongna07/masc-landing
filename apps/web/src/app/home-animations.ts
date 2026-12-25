import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/** Starts the landing page's scroll effects and returns a function that removes them. */
export function startHomeAnimations(page: HTMLElement) {
  gsap.registerPlugin(ScrollTrigger);

  const context = gsap.context(() => {
    // The page only loads this file when motion is allowed.
    // Content already on screen stays put, because hiding it after it was shown would flicker.
    const waiting = gsap.utils.toArray<HTMLElement>(".reveal")
      .filter((element) => element.getBoundingClientRect().top > window.innerHeight * 0.88);
    gsap.set(waiting, { y: 34, opacity: 0 });

    ScrollTrigger.batch(waiting, {
      start: "top 88%",
      once: true,
      onEnter: (elements) =>
        gsap.to(elements, {
          y: 0,
          opacity: 1,
          duration: 1,
          stagger: 0.12,
          ease: "power3.out",
          overwrite: true,
        }),
    });

    gsap.to(".hero-content", {
      yPercent: 16,
      opacity: 0.25,
      ease: "none",
      scrollTrigger: {
        trigger: ".hero",
        start: "35% top",
        end: "bottom top",
        scrub: 0.8,
      },
    });

    gsap.fromTo(
      ".organizer-image",
      { yPercent: -10, scale: 1.12 },
      {
        yPercent: 10,
        scale: 1.03,
        ease: "none",
        scrollTrigger: {
          trigger: ".portal-wrap",
          start: "top bottom",
          end: "bottom top",
          scrub: 1.1,
        },
      },
    );

    gsap.fromTo(
      ".why-media img",
      {
        yPercent: -8,
        scale: 1.13,
        filter: "brightness(0.7) saturate(0.96)",
      },
      {
        yPercent: 9,
        scale: 1.04,
        filter: "brightness(0.56) saturate(0.82)",
        ease: "none",
        scrollTrigger: {
          trigger: ".why",
          start: "top bottom",
          end: "bottom top",
          scrub: 1.25,
        },
      },
    );

    gsap.fromTo(
      ".criteria-media img",
      {
        yPercent: -8,
        scale: 1.13,
        filter: "brightness(0.68) saturate(0.92)",
      },
      {
        yPercent: 9,
        scale: 1.04,
        filter: "brightness(0.54) saturate(0.8)",
        ease: "none",
        scrollTrigger: {
          trigger: ".criteria",
          start: "top bottom",
          end: "bottom top",
          scrub: 1.25,
        },
      },
    );

    gsap.utils.toArray<HTMLElement>(".timeline-item").forEach((item) => {
      gsap.fromTo(
        item,
        { opacity: 0.28 },
        {
          opacity: 1,
          scrollTrigger: {
            trigger: item,
            start: "top 68%",
            end: "bottom 42%",
            scrub: true,
          },
        },
      );
    });

    gsap.fromTo(
      ".journey-image img",
      { yPercent: -7, scale: 1.1 },
      {
        yPercent: 7,
        scale: 1.02,
        ease: "none",
        scrollTrigger: {
          trigger: ".journey-layout",
          start: "top bottom",
          end: "bottom top",
          scrub: 1.2,
        },
      },
    );


    gsap.to(".scroll-progress span", {
      scaleX: 1,
      ease: "none",
      scrollTrigger: { start: 0, end: "max", scrub: 0.15 },
    });
  }, page);

  const refresh = () => ScrollTrigger.refresh();
  window.addEventListener("load", refresh);
  requestAnimationFrame(refresh);

  return () => {
    window.removeEventListener("load", refresh);
    context.revert();
  };
}
