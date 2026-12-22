"use client";

import { type ReactNode, useEffect, useState } from "react";

const CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT?.trim();
const CONSENT_KEY = "ea_ad_consent";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * Google AdSense unit. Renders nothing until the account is configured, and loads
 * Google's script only after the visitor accepts advertising cookies.
 */
export function GoogleAd({
  slot,
  fallback = null,
  prompt = true,
  unit = true,
}: {
  slot: string | undefined;
  /** Shown instead of the unit until Google ads can be served. */
  fallback?: ReactNode;
  /** Only one unit on a page should ask for consent. */
  prompt?: boolean;
  /** False renders the consent question only, without an ad unit. */
  unit?: boolean;
}) {
  const [consent, setConsent] = useState<string | null>();
  const configured = Boolean(CLIENT && slot);

  useEffect(() => {
    if (!configured) return;
    const read = () => setConsent(localStorage.getItem(CONSENT_KEY));
    read();
    window.addEventListener(CONSENT_KEY, read);
    return () => window.removeEventListener(CONSENT_KEY, read);
  }, [configured]);

  useEffect(() => {
    if (!unit || !configured || consent !== "yes") return;
    const src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${CLIENT}`;
    if (!document.querySelector(`script[src="${src}"]`)) {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.crossOrigin = "anonymous";
      document.head.appendChild(script);
    }
    window.adsbygoogle ??= [];
    window.adsbygoogle.push({});
  }, [unit, configured, consent]);

  if (!configured || consent === undefined) return fallback;

  const choose = (value: "yes" | "no") => {
    localStorage.setItem(CONSENT_KEY, value);
    window.dispatchEvent(new Event(CONSENT_KEY));
  };

  if (consent === null && !prompt) return fallback;

  if (consent === null) {
    return (
      <section className="ea-ad-consent" aria-label="Reklam çerezi izni">
        <span>
          Google reklamları gösterebilmemiz için reklam çerezlerine izin veriyor musunuz?{" "}
          <a href="/cookies">Çerez Politikası</a>
        </span>
        <button
          type="button"
          className="ea-button ea-button--primary"
          onClick={() => choose("yes")}
        >
          Kabul et
        </button>
        <button type="button" className="ea-button" onClick={() => choose("no")}>
          Reddet
        </button>
      </section>
    );
  }

  if (consent !== "yes" || !unit) return fallback;

  return (
    <ins
      className="adsbygoogle ea-google-ad"
      style={{ display: "block" }}
      data-ad-client={CLIENT}
      data-ad-slot={slot}
      data-ad-format="auto"
      data-full-width-responsive="true"
    />
  );
}
