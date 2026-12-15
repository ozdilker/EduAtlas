"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type {
  InstitutionClaimCTAProps,
  InstitutionLeadCTAProps,
  InstitutionProfileViewData,
} from "@eduatlas/ui";
import {
  InstitutionClaimCTA,
  InstitutionLeadCTA,
  InstitutionProfileDialog,
  InstitutionSidebar,
} from "@eduatlas/ui";
import { ANALYTICS_EVENTS, trackEvent } from "@/lib/analytics/track-event";
import { revealInstitutionPhoneAction } from "@/server/leads/reveal-institution-phone-action";

export type InstitutionProfileSidebarLeadDialogProps = {
  profile: InstitutionProfileViewData;
  institutionId: string;
  leadAction?: InstitutionLeadCTAProps["action"];
  claimAction?: InstitutionClaimCTAProps["action"];
};

/**
 * Client-only wrapper that keeps lead/claim dialog open/close state.
 * Sidebar + dialogs are rendered outside the Suspense deferred sections.
 */
export function InstitutionProfileSidebarLeadDialog({
  profile,
  institutionId,
  leadAction,
  claimAction,
}: InstitutionProfileSidebarLeadDialogProps) {
  const router = useRouter();
  const [leadOpen, setLeadOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);

  return (
    <aside className="ea-profile-page__aside">
      <InstitutionSidebar
        profile={profile}
        onLeadClick={
          leadAction
            ? () => {
                setLeadOpen(true);
                trackEvent(ANALYTICS_EVENTS.LeadFormOpen, {
                  institution_id: institutionId,
                });
              }
            : undefined
        }
        onRevealPhone={() => revealInstitutionPhoneAction(institutionId)}
        onClaimClick={
          claimAction
            ? () => {
                setClaimOpen(true);
                trackEvent(ANALYTICS_EVENTS.ClaimProfileStarted, {
                  institution_id: institutionId,
                });
              }
            : undefined
        }
      />

      {leadAction ? (
        <InstitutionProfileDialog
          open={leadOpen}
          onClose={() => setLeadOpen(false)}
          title="Bilgi talebi"
        >
          <InstitutionLeadCTA
            institutionName={profile.name}
            institutionId={institutionId}
            action={leadAction}
            variant="panel"
            onContactUnlocked={() => {
              setLeadOpen(false);
              router.refresh();
            }}
          />
        </InstitutionProfileDialog>
      ) : null}

      {claimAction ? (
        <InstitutionProfileDialog
          open={claimOpen}
          onClose={() => setClaimOpen(false)}
          title="Kurumu sahiplen"
        >
          <InstitutionClaimCTA
            institutionName={profile.name}
            institutionId={institutionId}
            action={claimAction}
            variant="panel"
          />
        </InstitutionProfileDialog>
      ) : null}
    </aside>
  );
}
