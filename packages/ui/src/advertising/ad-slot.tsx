"use client";

import { useEffect, useRef } from "react";

export type AdViewData = {
  id: string;
  imageDesktop: string;
  imageMobile?: string;
  alt: string;
};

export type AdSlotName = "search_top" | "list_inline" | "institution_side" | "home";

function send(body: { slotViews?: string[]; impressions?: string[] }) {
  navigator.sendBeacon?.("/api/ads/events", JSON.stringify(body));
}

/** Counts the slot view on mount and the impression after 1s at 50% visibility. */
export function AdSlot({ slot, ad }: { slot: AdSlotName; ad: AdViewData | null }) {
  const ref = useRef<HTMLElement>(null);
  const adId = ad?.id;

  useEffect(() => {
    send({ slotViews: [slot] });
  }, [slot]);

  useEffect(() => {
    const node = ref.current;
    if (!node || !adId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        clearTimeout(timer);
        if (!entry?.isIntersecting) return;
        timer = setTimeout(() => {
          send({ impressions: [adId] });
          observer.disconnect();
        }, 1000);
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [adId]);

  if (!ad) return null;

  return (
    <aside ref={ref} className={`ea-ad ea-ad--${slot}`} aria-label="Reklam">
      <span className="ea-ad__label">Reklam</span>
      <a
        href={`/api/ads/click?c=${encodeURIComponent(ad.id)}`}
        rel="sponsored nofollow noopener"
        target="_blank"
      >
        <picture>
          {ad.imageMobile ? <source media="(max-width: 640px)" srcSet={ad.imageMobile} /> : null}
          <img src={ad.imageDesktop} alt={ad.alt} loading="lazy" />
        </picture>
      </a>
    </aside>
  );
}
