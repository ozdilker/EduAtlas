"use client";

import { useEffect, useState } from "react";
import { GoogleAd } from "./google-ad";

const WIDE_SCREEN = "(min-width: 1280px)";
const SLOT =
  process.env.NEXT_PUBLIC_ADSENSE_HOME_SIDE_SLOT ?? process.env.NEXT_PUBLIC_ADSENSE_HOME_SLOT;

/**
 * Column beside the home hero. Mounted only on wide screens so AdSense is never asked
 * to fill a hidden box; shows our own "advertise here" banner until Google can serve.
 */
export function HomeSideAd() {
  const [wide, setWide] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(WIDE_SCREEN);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  if (!wide) return null;

  return (
    <GoogleAd
      slot={SLOT}
      prompt={false}
      fallback={
        <a className="ea-home-side-ad" href="/reklam">
          <img
            src="/ads/kendi-300x250.png"
            alt="EduAtlas’ta reklam verin"
            width={300}
            height={250}
          />
        </a>
      }
    />
  );
}
