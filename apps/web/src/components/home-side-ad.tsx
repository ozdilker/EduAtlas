"use client";

import type { AdViewData } from "@eduatlas/ui";
import { useEffect, useState } from "react";
import { GoogleAd } from "./google-ad";

const WIDE_SCREEN = "(min-width: 1280px)";
const SLOT =
  process.env.NEXT_PUBLIC_ADSENSE_HOME_SIDE_SLOT ?? process.env.NEXT_PUBLIC_ADSENSE_HOME_SLOT;

/**
 * Column beside the home hero: our own sold campaign first, then Google, else an
 * "advertise here" box. The column width is fixed; the height follows the creative.
 * Mounted only on wide screens so AdSense is never asked to fill a hidden box.
 *
 * Views here are not reported to /api/ads/events: the home banner below already
 * counts the same campaign, and counting three times would use up quota campaigns.
 */
export function HomeSideAd({ ad }: { ad: AdViewData | null }) {
  const [wide, setWide] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(WIDE_SCREEN);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  if (!wide) return null;

  if (ad) {
    return (
      <aside className="ea-home-side-ad" aria-label="Reklam">
        <span className="ea-ad__label">Reklam</span>
        <a
          href={`/api/ads/click?c=${encodeURIComponent(ad.id)}`}
          rel="sponsored nofollow noopener"
          target="_blank"
        >
          {/* The 300×250 creative suits a column; the desktop one is a wide banner. */}
          <img src={ad.imageMobile ?? ad.imageDesktop} alt={ad.alt} />
        </a>
      </aside>
    );
  }

  return (
    <GoogleAd
      slot={SLOT}
      prompt={false}
      fallback={
        <a className="ea-home-side-ad__empty" href="/reklam">
          <span className="ea-home-side-ad__kicker">Reklam alanı</span>
          <span className="ea-home-side-ad__title">Kurumunuz burada görünsün</span>
          <span className="ea-home-side-ad__text">
            Veliler okul ararken kurumunuzu ana sayfada görsün.
          </span>
          <span className="ea-home-side-ad__button">Reklam verin</span>
        </a>
      }
    />
  );
}
