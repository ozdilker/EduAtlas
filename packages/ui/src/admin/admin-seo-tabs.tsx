"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { useState } from "react";

export type AdminSeoTab = Readonly<{
  readonly id: string;
  readonly label: string;
  readonly content: ReactNode;
}>;

/**
 * Tabbed layout for /admin/seo. Every panel stays mounted so table paging and
 * half-filled task forms survive a tab switch.
 */
export function AdminSeoTabs({ tabs }: { tabs: readonly AdminSeoTab[] }) {
  const [selectedId, setSelectedId] = useState(tabs[0]?.id);
  const activeId = tabs.some((tab) => tab.id === selectedId) ? selectedId : tabs[0]?.id;

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const target: Record<string, number> = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = tabs[target[event.key] ?? -1];
    if (!next) return;
    event.preventDefault();
    setSelectedId(next.id);
    document.getElementById(`admin-seo-tab-${next.id}`)?.focus();
  }

  return (
    <div className="ea-admin-seo-tabs">
      <div className="ea-admin-seo-tabs__list" role="tablist" aria-label="SEO bölümleri">
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`admin-seo-tab-${tab.id}`}
            className="ea-admin-seo-tabs__tab"
            aria-selected={tab.id === activeId}
            aria-controls={`admin-seo-panel-${tab.id}`}
            tabIndex={tab.id === activeId ? 0 : -1}
            onClick={() => setSelectedId(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`admin-seo-panel-${tab.id}`}
          aria-labelledby={`admin-seo-tab-${tab.id}`}
          hidden={tab.id !== activeId}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
