"use client";

import { type KeyboardEvent, type TouchEvent, useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";
import type { InstitutionGalleryItem } from "./institution-profile-content";

export type InstitutionGalleryProps = {
  items: InstitutionGalleryItem[];
  className?: string;
};

/** Horizontal finger travel, in pixels, that counts as a swipe. */
const SWIPE_THRESHOLD = 40;

/**
 * Institution gallery — thumbnails that open a full-screen album.
 * Items without a URL stay as unclickable placeholders.
 */
export function InstitutionGallery({ items, className }: InstitutionGalleryProps) {
  const photos = items.filter((item) => item.imageUrl?.trim());
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const touchStartX = useRef<number | null>(null);
  const current = openIndex === null ? undefined : photos[openIndex];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (openIndex !== null && !dialog.open) dialog.showModal();
    else if (openIndex === null && dialog.open) dialog.close();
  }, [openIndex]);

  if (items.length === 0) {
    return null;
  }

  function step(delta: number) {
    setOpenIndex((index) =>
      index === null ? index : (index + delta + photos.length) % photos.length,
    );
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowRight") step(1);
    if (event.key === "ArrowLeft") step(-1);
  }

  function handleTouchEnd(event: TouchEvent) {
    const start = touchStartX.current;
    const end = event.changedTouches[0]?.clientX;
    touchStartX.current = null;
    if (start === null || end === undefined || Math.abs(end - start) < SWIPE_THRESHOLD) return;
    step(end < start ? 1 : -1);
  }

  return (
    <section
      className={cn("ea-profile-section", "ea-profile-gallery", className)}
      aria-labelledby="institution-gallery-heading"
    >
      <h2 id="institution-gallery-heading" className="ea-profile-section__title">
        Galeri
      </h2>
      <ul className="ea-profile-gallery__list">
        {items.map((item) => {
          const imageUrl = item.imageUrl?.trim();
          return (
            <li key={item.id}>
              <figure className="ea-profile-gallery__figure">
                {imageUrl ? (
                  <button
                    type="button"
                    className="ea-profile-gallery__open"
                    aria-label={`${item.label}: büyüt`}
                    onClick={() => setOpenIndex(photos.indexOf(item))}
                  >
                    <img
                      src={imageUrl}
                      alt={item.label}
                      className="ea-profile-gallery__image"
                      loading="lazy"
                    />
                  </button>
                ) : (
                  <div className="ea-profile-gallery__placeholder" aria-hidden="true" />
                )}
                <figcaption className="ea-sr-only">{item.label}</figcaption>
              </figure>
            </li>
          );
        })}
      </ul>

      {photos.length > 0 ? (
        <dialog
          ref={dialogRef}
          className="ea-profile-album"
          aria-label="Fotoğraf albümü"
          onClose={() => setOpenIndex(null)}
          onKeyDown={handleKeyDown}
        >
          {current ? (
            <div
              className="ea-profile-album__stage"
              onTouchStart={(event) => {
                touchStartX.current = event.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={handleTouchEnd}
            >
              <div className="ea-profile-album__bar">
                <p className="ea-profile-album__count" aria-live="polite">
                  {`${(openIndex ?? 0) + 1} / ${photos.length}`}
                </p>
                <button
                  type="button"
                  className="ea-profile-album__button"
                  onClick={() => setOpenIndex(null)}
                >
                  Kapat
                </button>
              </div>
              <img
                src={current.fullImageUrl ?? current.imageUrl}
                alt={current.label}
                className="ea-profile-album__image"
              />
              {photos.length > 1 ? (
                <div className="ea-profile-album__nav">
                  <button
                    type="button"
                    className="ea-profile-album__button"
                    onClick={() => step(-1)}
                  >
                    Önceki
                  </button>
                  <button
                    type="button"
                    className="ea-profile-album__button"
                    onClick={() => step(1)}
                  >
                    Sonraki
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </dialog>
      ) : null}
    </section>
  );
}
