"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import image1 from "@/assets/image-1.png";
import image2 from "@/assets/image-2.png";
import image3 from "@/assets/image-3.png";
import image4 from "@/assets/image-4.png";
import footerLogo from "@/assets/footer-logo.png";
import mentor1 from "@/assets/mentor-1.png";
import mentor2 from "@/assets/mentor-2.png";
import mentor3 from "@/assets/mentor-3.png";
import mentor4 from "@/assets/mentor-4.png";
import { HeroBrandLogo } from "@/components/hero-brand-logo";
import SessionAwareLink from "@/components/session-aware-link";
import SiteHeader from "@/components/site-header";
import { type RoundPhase, roundPhase, seasonRounds, seasonStatus } from "@/lib/season";
import { facebookPageUrl } from "@/lib/site";
import { env } from "@masc-landing/env/web";
import type { HomeCountdownInput } from "@masc-landing/api/home-countdown-settings";

type CountdownConfig = {
  openAt: string;
  closeAt: string;
  copy: HomeCountdownInput["en"];
};

export default function HomePageClient({ countdown, now }: { countdown: CountdownConfig; now: number }) {
  const t = useTranslations("Home");
  const pageRef = useRef<HTMLDivElement>(null);
  const { applicationsClosed, ended } = seasonStatus(now);
  const showTickets = env.NEXT_PUBLIC_IS_SELLING_TICKETS_OPENED && !ended;
  const rounds = seasonRounds.map((round) => ({
    marker: round.marker,
    date: t(`journey.rounds.${round.key}.date`),
    title: t(`journey.rounds.${round.key}.title`),
    summary: t(`journey.rounds.${round.key}.summary`),
    detail: t(`journey.rounds.${round.key}.detail`),
    phase: roundPhase(round, now),
    finale: round.key === "round4",
  }));
  const mentors: Array<{
    name: string;
    image: StaticImageData;
    description: string[];
  }> = [
      {
        name: t("mentors.mentor1.name"),
        image: mentor1,
        description: [
          t("mentors.mentor1.description1"),
          t("mentors.mentor1.description2"),
        ],
      },
      {
        name: t("mentors.mentor2.name"),
        image: mentor2,
        description: [
          t("mentors.mentor2.description1"),
          t("mentors.mentor2.description2"),
        ],
      },
      {
        name: t("mentors.mentor3.name"),
        image: mentor3,
        description: [
          t("mentors.mentor3.description1"),
          t("mentors.mentor3.description2"),
        ],
      },
      {
        name: t("mentors.mentor4.name"),
        image: mentor4,
        description: [
          t("mentors.mentor4.description1"),
          t("mentors.mentor4.description2"),
          t("mentors.mentor4.description3"),
        ],
      },
    ];

  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".site-header");
    const updateHeader = () => header?.classList.toggle("is-scrolled", window.scrollY > 80);
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    return () => window.removeEventListener("scroll", updateHeader);
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stop: (() => void) | undefined;
    let active = true;
    // The page is complete without its effects, so it does not wait for them, or depend on them loading.
    import("./home-animations").then(({ startHomeAnimations }) => {
      if (active && pageRef.current) stop = startHomeAnimations(pageRef.current);
    }).catch(() => undefined);
    return () => { active = false; stop?.(); };
  }, []);

  return (
    <div ref={pageRef} className="landing-page" id="top">
      <div className="scroll-progress" aria-hidden="true">
        <span />
      </div>

      <SiteHeader landingPage showTickets={showTickets} />

      <main id="main-content">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-background" aria-hidden="true">
            <Image
              src={image1}
              alt=""
              fill
              priority
              sizes="100vw"
            />
          </div>

          <div className="hero-shade" aria-hidden="true" />

          <div className="hero-content page-shell">
            <div className="hero-copy">
              <p className="eyebrow reveal">
                <span className="eyebrow-star" aria-hidden="true">✦</span>
                {t("hero.eyebrow")} <b>2026</b>
              </p>
              <h1 id="hero-title" className="hero-title reveal">
                <span>{t("hero.titleMarketing")}</span>
                <em>{t("hero.titleAllStar")}</em>
                <strong>{t("hero.titleChallenge")}</strong>
              </h1>
              <div className="hero-bottom reveal">
                <p>{t("hero.description")}</p>
                {(showTickets || ended) && <div className="hero-brand-action">
                  {ended
                    ? <a className="primary-button hero-brand-button" href={facebookPageUrl} target="_blank" rel="noopener">
                      <span>{t("hero.highlights")}</span><span aria-hidden="true">↗</span>
                    </a>
                    : <SessionAwareLink className="primary-button hero-brand-button" destination="/tickets" signedInLabel={t("hero.buyTickets")} signedOutLabel={t("hero.buyTickets")} />}
                </div>}
              </div>
            </div>

            <div className="hero-brand-stage">
              <div className="hero-brand-art" aria-hidden="true">
                <div className="hero-brand-glow" />
                <div className="hero-brand-orbit hero-brand-orbit-outer"><span /></div>
                <div className="hero-brand-orbit hero-brand-orbit-inner"><span /></div>
                <div className="hero-brand-image">
                  <HeroBrandLogo />
                </div>
                <span className="brand-spark brand-spark-one">✦</span>
                <span className="brand-spark brand-spark-two">✦</span>
                <span className="brand-spark brand-spark-three">✦</span>
              </div>
            </div>
          </div>

          {env.NEXT_PUBLIC_IS_REGISTRATION_OPENED && <DeadlineCountdown config={countdown} initialNow={now} />}
          <div className="hero-meta" role="group" aria-label={t("hero.participantDetails")}>
            <span>{t("hero.country")}</span>
            <span>{t("hero.age")}</span>
            <span>{t("hero.applications")}</span>
          </div>
          <a className="scroll-cue" href="#about">
            <span /> {t("hero.scroll")}
          </a>
        </section>

        <section className="about" id="about" aria-labelledby="about-title">
          <div className="section-glow" aria-hidden="true" />
          <div className="page-shell about-grid">
            <div className="section-heading reveal">
              <p className="section-index">{t("about.index")}</p>
              <h2 id="about-title">{t.rich("about.title", { em: (chunks) => <em>{chunks}</em> })}</h2>
            </div>
            <div className="about-copy reveal">
              <p className="lead">{t("about.lead")}</p>
              <p>{t.rich("about.description", { strong: (chunks) => <strong>{chunks}</strong> })}</p>
            </div>
          </div>

          <div className="portal-wrap page-shell">
            <div className="portal parallax-frame">
              <Image
                src={image2}
                alt={t("about.organizerAlt")}
                className="organizer-image"
                fill
                sizes="(max-width: 680px) 100vw, 1360px"
                placeholder="blur"
              />
              <p className="portal-label">
                <span>{t("about.hostedBy")}</span>
                <span>{t("about.organization")}</span>
              </p>
            </div>
            <p className="portal-caption reveal">{t("about.caption")}</p>
          </div>
        </section>

        {/* <section className="prizes" id="prizes" aria-labelledby="prizes-title">
          <div className="prize-glow" aria-hidden="true" />
          <div className="page-shell">
            <div className="prizes-heading reveal">
              <div>
                <p className="section-index">{t("prizes.index")}</p>
                <p className="prize-overline">{t("prizes.overline")}</p>
              </div>
              <h2 id="prizes-title">{t.rich("prizes.title", { em: (chunks) => <em>{chunks}</em> })}</h2>
            </div>

            <div className="prize-pool reveal" aria-label={t("prizes.poolLabel")}>
              <div className="prize-pool-copy">
                <span>{t("prizes.poolTitle")}</span>
                <p>{t("prizes.poolDescription")}</p>
              </div>
              <p className="prize-pool-amount">
                <span>{t("prizes.upTo")}</span>
                100M <small>VND</small>
              </p>
            </div>

            <div className="prize-grid">
              <article className="prize-card grand-prize reveal">
                <div className="prize-rank" aria-hidden="true">01</div>
                <div className="prize-card-copy">
                  <p className="card-kicker">{t("prizes.grandKicker")}</p>
                  <h3>{t.rich("prizes.grandTitle", { break: () => <br /> })}</h3>
                  <p>{t("prizes.grandDescription")}</p>
                </div>
                <p className="prize-amount">50M <span>VND</span></p>
              </article>

              <article className="prize-card reveal">
                <div className="prize-rank" aria-hidden="true">02</div>
                <div className="prize-card-copy">
                  <p className="card-kicker">{t("prizes.secondKicker")}</p>
                  <h3>{t("prizes.secondTitle")}</h3>
                  <p>{t("prizes.secondDescription")}</p>
                </div>
                <p className="prize-amount">30M <span>VND</span></p>
              </article>

              <article className="prize-card reveal">
                <div className="prize-rank" aria-hidden="true">✦</div>
                <div className="prize-card-copy">
                  <p className="card-kicker">{t("prizes.impactKicker")}</p>
                  <h3>{t("prizes.impactTitle")}</h3>
                  <p>{t("prizes.impactDescription")}</p>
                </div>
                <p className="prize-amount">20M <span>VND</span></p>
              </article>
            </div>
          </div>
        </section> */}

        <section className="why" id="why" aria-labelledby="why-title">
          <div className="why-media parallax-media" aria-hidden="true">
            <Image src={image3} alt="" fill sizes="100vw" placeholder="blur" />
          </div>
          <div className="why-shade" aria-hidden="true" />
          <div className="page-shell why-content">
            <div className="why-heading reveal">
              <p className="section-index">{t("eligibility.index")}</p>
              <h2 id="why-title">{t.rich("eligibility.title", { em: (chunks) => <em>{chunks}</em> })}</h2>
              <p>{t("eligibility.description")}</p>
            </div>

            <div className="feature-list">
              <Feature number="01" title={t("eligibility.achieverTitle")}>
                {t("eligibility.achieverDescription")}
              </Feature>
              <Feature number="02" title={t("eligibility.leaderTitle")}>
                {t("eligibility.leaderDescription")}
              </Feature>
              <Feature number="03" title={t("eligibility.marketerTitle")}>
                {t("eligibility.marketerDescription")}
              </Feature>
            </div>
          </div>
        </section>

        <section className="journey" id="journey" aria-labelledby="journey-title">
          <div className="page-shell journey-intro reveal">
            <p className="section-index">{t("journey.index")}</p>
            <h2 id="journey-title">
              {t.rich("journey.title", {
                break: () => <br />,
                em: (chunks) => <em>{chunks}</em>,
              })}
            </h2>
            <p>{t("journey.description")}</p>
          </div>

          <div className="journey-layout page-shell">
            <div className="timeline" role="list" aria-label={t("journey.timelineLabel")}>
              {rounds.map((round) => (
                <TimelineItem key={round.marker} {...round} />
              ))}
            </div>

            <div className="journey-visual" aria-hidden="true">
              <div className="journey-image parallax-frame">
                <Image src={image4} alt="" fill sizes="(max-width: 680px) 100vw, 50vw" placeholder="blur" />
                <div className="journey-vignette" />
              </div>
            </div>
          </div>
        </section>

        <section className="criteria" aria-labelledby="criteria-title">
          <div className="criteria-media parallax-media" aria-hidden="true">
            <Image src={image3} alt="" fill sizes="100vw" placeholder="blur" />
          </div>
          <div className="criteria-shade" aria-hidden="true" />
          <div className="page-shell criteria-layout">
            <div className="criteria-intro reveal">
              <p className="section-index">{t("criteria.index")}</p>
              <h2 id="criteria-title">{t.rich("criteria.title", { em: (chunks) => <em>{chunks}</em> })}</h2>
            </div>
            <div className="criteria-grid">
              <article className="criteria-card reveal">
                <span>{t("criteria.round1")}</span>
                <h3>{t("criteria.round1Title")}</h3>
                <p>{t("criteria.round1Description")}</p>
              </article>
              <article className="criteria-card reveal">
                <span>{t("criteria.round2")}</span>
                <h3>{t("criteria.round2Title")}</h3>
                <p>{t("criteria.round2Description")}</p>
              </article>
              <article className="criteria-card reveal">
                <span>{t("criteria.practical")}</span>
                <h3>{t("criteria.practicalTitle")}</h3>
                <p>{t("criteria.practicalDescription")}</p>
              </article>
              <article className="criteria-card reveal">
                <span>{t("criteria.finale")}</span>
                <h3>{t("criteria.finaleTitle")}</h3>
                <p>{t("criteria.finaleDescription")}</p>
              </article>
            </div>
          </div>
        </section>

        <section className="partners" id="mentors-sponsors" aria-labelledby="partners-title">
          <div className="page-shell partners-heading reveal">
            <div>
              <p className="section-index">{t("mentors.index")}</p>
              <h2 id="partners-title">{t.rich("mentors.title", { em: (chunks) => <em>{chunks}</em> })}</h2>
            </div>
            <p>{t("mentors.description")}</p>
          </div>
          <div className="page-shell mentor-grid" role="group" aria-label={t("mentors.featuredLabel")}>
            {mentors.map((mentor, index) => (
              <article className="mentor-card reveal" key={mentor.name}>
                <span className="mentor-index">0{index + 1}</span>
                <div className="mentor-portrait">
                  <Image
                    src={mentor.image}
                    alt={t("mentors.portraitAlt", { name: mentor.name })}
                    fill
                    sizes="(max-width: 720px) 72vw, (max-width: 1100px) 36vw, 260px"
                    placeholder="blur"
                  />
                </div>
                <div className="mentor-copy">
                  <h3>{mentor.name}</h3>
                  <ul>
                    {mentor.description.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="final-cta" aria-labelledby="final-title">
          <div className="page-shell final-content reveal">
            <p className="section-index">{t(ended ? "finalCta.endedIndex" : "finalCta.index")}</p>
            <h2 id="final-title">
              {t.rich(ended ? "finalCta.endedTitle" : "finalCta.title", {
                break: () => <br />,
                em: (chunks) => <em>{chunks}</em>,
              })}
            </h2>
            <p>{t(ended ? "finalCta.endedDescription" : applicationsClosed ? "finalCta.inProgressDescription" : "finalCta.description")}</p>
            <div className="final-ticket-actions">
            {ended && <a className="primary-button light" href={facebookPageUrl} target="_blank" rel="noopener">
              <span>{t("hero.highlights")}</span><span aria-hidden="true">↗</span>
            </a>}
            {showTickets && (
              <SessionAwareLink className="primary-button light" destination="/tickets" signedInLabel={t("hero.buyTickets")} signedOutLabel={t("hero.buyTickets")} />
            )}
            {env.NEXT_PUBLIC_IS_REGISTRATION_OPENED && (
              <SessionAwareLink
                className="primary-button light ticket-registration-link"
                signedInLabel={t("finalCta.portal")}
                signedOutLabel={t(applicationsClosed ? "finalCta.portal" : "finalCta.button")}
              />
            )}</div>
          </div>
        </section>
      </main>

      <footer id="contact">
        <div className="page-shell footer-grid">
          <div className="footer-brand">
            <Image
              src={footerLogo}
              alt="Marketing All-Star Challenge 2026"
              className="footer-logo"
              sizes="(max-width: 680px) 80px, 100px"
            />
          </div>
          <div className="footer-contact">
            <p className="footer-label">{t("footer.support")}</p>
            <a href="mailto:masc26.work@gmail.com">masc26.work@gmail.com</a>
            <a href="https://facebook.com/MarketingAllStarChallenge" target="_blank" rel="noreferrer">
              {t("footer.facebook")} <span aria-hidden="true">↗</span>
            </a>
            <a href="https://www.facebook.com/share/g/1CfwmYmFPi/" target="_blank" rel="noreferrer">
              {t("footer.facebookGroupCommunity")} <span aria-hidden="true">↗</span>
            </a>
          </div>
          <div className="footer-people">
            <p className="footer-label">{t("footer.leads")}</p>
            <div className="footer-person">
              <span>{t("footer.lead1Name")}</span>
              <span className="footer-person-role">{t("footer.lead1Role")}</span>
              <a href="tel:+84857129878">+84 857 129 878</a>
            </div>
            <div className="footer-person">
              <span>{t("footer.lead2Name")}</span>
              <span className="footer-person-role">{t("footer.lead2Role")}</span>
              <a href="tel:+84782356586">+84 782 356 586</a>
            </div>
            <div className="footer-person">
              <span>{t("footer.lead3Name")}</span>
              <span className="footer-person-role">{t("footer.lead3Role")}</span>
              <a href="tel:+84965350173">+84 965 350 173</a>
            </div>
          </div>
          <div className="footer-shortcuts">
            <p className="footer-label">{t("footer.shortcuts")}</p>
            <a href="#about">{t("footer.competition")}</a>
            <a href="#journey">{t("footer.timeline")}</a>
            <a href="#mentors-sponsors">{t("footer.partners")}</a>
            <Link href="/rulebook">{t("footer.rulebook")}</Link>
            <a href="https://www.facebook.com/MarketingAllStarChallenge" target="_blank" rel="noopener">{t("footer.news")}</a>
          </div>
        </div>
        <div className="page-shell footer-bottom">
          <span>{t("footer.hosted")}</span>
          <a href="#top">{t("footer.backToTop")}</a>
        </div>
      </footer>
    </div>
  );
}

/** Starts from the server's time, so the first page already shows the right state. */
function DeadlineCountdown({ config, initialNow }: { config: CountdownConfig; initialNow: number }) {
  const t = useTranslations("Home.countdown");
  const [now, setNow] = useState(initialNow);

  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const openAt = new Date(config.openAt).getTime();
  const closeAt = new Date(config.closeAt).getTime();
  const isBeforeOpen = now < openAt;
  const isClosed = now >= closeAt;
  const activeTarget = isBeforeOpen ? openAt : closeAt;
  const remaining = Math.max(0, activeTarget - now);
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining / 3_600_000) % 24);
  const minutes = Math.floor((remaining / 60_000) % 60);
  const seconds = Math.floor((remaining / 1000) % 60);

  return (
    <div className="deadline-panel">
      {/* Announced when the deadline changes state, not every second. */}
      <p aria-live="polite">{isClosed ? config.copy.applications : isBeforeOpen ? config.copy.opensIn : config.copy.closesIn}</p>
      {isClosed ? (
        <strong className="deadline-status">{config.copy.closed}</strong>
      ) : (
        <div className="countdown" role="timer" aria-live="off" aria-label={t("aria", { days, hours, minutes, seconds })}>
          <TimeUnit value={days} label={t("days")} />
          <TimeUnit value={hours} label={t("hours")} />
          <TimeUnit value={minutes} label={t("minutes")} />
          <TimeUnit value={seconds} label={t("seconds")} />
        </div>
      )}
    </div>
  );
}

function TimeUnit({ value, label }: { value: number; label: string }) {
  return (
    <span>
      <strong>{String(value).padStart(2, "0")}</strong>
      <small>{label}</small>
    </span>
  );
}

function Feature({
  number,
  title,
  children,
}: {
  number: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <article className="feature reveal">
      <span className="feature-number">{number}</span>
      <div>
        <h3>{title}</h3>
        <p>{children}</p>
      </div>
    </article>
  );
}

function TimelineItem({
  marker,
  date,
  title,
  summary,
  detail,
  phase,
  finale = false,
}: {
  marker: string;
  date: string;
  title: string;
  summary: string;
  detail: string;
  phase: RoundPhase;
  finale?: boolean;
}) {
  const t = useTranslations("Home.journey.phases");
  return (
    <article className={`timeline-item${finale ? " finale-item" : ""}`} role="listitem" data-phase={phase}
      aria-current={phase === "current" ? "step" : undefined}>
      <div className="timeline-marker"><span>{marker}</span></div>
      <div className="timeline-copy">
        <p className="timeline-meta">
          <span className="timeline-date">{date}</span>
          {phase !== "upcoming" && <span className="timeline-phase">{t(phase)}</span>}
        </p>
        <h3 className="timeline-title">{title}</h3>
        <span className="timeline-summary">{summary}</span>
        <p className="timeline-detail">{detail}</p>
      </div>
    </article>
  );
}
