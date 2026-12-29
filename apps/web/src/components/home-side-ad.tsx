"use client";

import { useEffect, useState } from "react";
import { GoogleAd } from "./google-ad";

const WIDE_SCREEN = "(min-width: 1280px)";
const SLOT =
  process.env.NEXT_PUBLIC_ADSENSE_HOME_SIDE_SLOT ?? process.env.NEXT_PUBLIC_ADSENSE_HOME_SLOT;

/**
 * AdSense column beside the home hero. Renders nothing until Google ads can be
 * served, and the hero then keeps the full width.
 * Mounted only on wide screens so AdSense is never asked to fill a hidden box.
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

  return <GoogleAd slot={SLOT} prompt={false} />;
}
