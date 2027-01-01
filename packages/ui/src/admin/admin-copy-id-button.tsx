"use client";

import { useState } from "react";
import { Button } from "../components/button";

/** Copies an institution id, e.g. to paste into the promo premium form on /admin/billing. */
export function AdminCopyIdButton({ id, name }: { id: string; name: string }) {
  const [label, setLabel] = useState("ID kopyala");

  async function copy() {
    try {
      await navigator.clipboard.writeText(id);
      setLabel("Kopyalandı");
    } catch {
      setLabel("Kopyalanamadı");
    }
    setTimeout(() => setLabel("ID kopyala"), 2000);
  }

  return (
    <Button type="button" size="sm" variant="secondary" onClick={copy} aria-label={`${name}: ${label}`}>
      {label}
    </Button>
  );
}
