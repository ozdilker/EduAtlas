"use client";

import { useFormStatus } from "react-dom";
import { Button } from "../components/button";

/**
 * Submit button for the Search Console refresh form. The action takes up to a minute,
 * so the pending state has to be unmistakable.
 */
export function AdminSeoRefreshButton() {
  const { pending } = useFormStatus();
  return (
    <>
      <Button
        type="submit"
        className="ea-admin-seo-refresh__button"
        disabled={pending}
        aria-busy={pending || undefined}
      >
        {pending ? <span className="ea-admin-seo-refresh__spinner" aria-hidden="true" /> : null}
        {pending ? "Yenileniyor…" : "Verileri yenile"}
      </Button>
      <p className="ea-admin-seo-refresh__hint" role="status">
        {pending ? "Bir dakikaya kadar sürebilir, sayfayı kapatmayın." : ""}
      </p>
    </>
  );
}
