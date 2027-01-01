"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "../components/button";
import type { ApproveInstitutionClaimAction } from "./admin-acquisition-bulk-toolbar";
import type { AdminOverviewClaimView } from "./admin-overview-content";

const STATUS_LABELS: Record<string, string> = {
  pending: "Bekliyor",
  approved: "Onaylandı",
  rejected: "Reddedildi",
};

/** Claim requests with one-step approval (a browser confirm guards the e-mail it sends). */
export function AdminOverviewClaims({
  claims,
  approveClaimAction,
}: {
  claims: readonly AdminOverviewClaimView[];
  approveClaimAction?: ApproveInstitutionClaimAction;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const openCount = claims.filter((claim) => claim.status === "pending").length;

  function approve(claim: AdminOverviewClaimView) {
    if (!approveClaimAction) return;
    const confirmed = window.confirm(
      `${claim.institutionName} için ${claim.applicantName} (${claim.applicantEmail}) talebini onaylıyor musunuz? Giriş bilgileri e-posta ile gönderilecek.`,
    );
    if (!confirmed) return;
    const formData = new FormData();
    formData.set("claimRequestId", claim.claimRequestId);
    formData.set("institutionId", claim.institutionId);
    startTransition(async () => {
      const result = await approveClaimAction(formData);
      setMessage(result.message);
      if (result.ok) router.refresh();
    });
  }

  return (
    <section className="ea-admin-ops__card" aria-labelledby="admin-overview-claims-heading">
      <h2 id="admin-overview-claims-heading" className="ea-admin-section-title">
        Sahiplenme talepleri ({openCount} bekliyor)
      </h2>
      {message ? (
        <p className="ea-admin-bulk__feedback" role="status">
          {message}
        </p>
      ) : null}
      {claims.length === 0 ? (
        <p className="ea-admin-muted">Henüz sahiplenme talebi yok.</p>
      ) : (
        <div className="ea-admin-table-wrap">
          <table className="ea-admin-table">
            <thead>
              <tr>
                <th scope="col">Kurum</th>
                <th scope="col">Talep eden</th>
                <th scope="col">Mesaj</th>
                <th scope="col">Tarih</th>
                <th scope="col">Durum</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((claim) => (
                <tr key={claim.claimRequestId}>
                  <td>
                    {claim.institutionHref ? (
                      <a href={claim.institutionHref} target="_blank" rel="noopener">
                        {claim.institutionName}
                      </a>
                    ) : (
                      claim.institutionName
                    )}
                  </td>
                  <td>
                    <div className="ea-admin-claim-cell">
                      <span>{claim.applicantName}</span>
                      <span className="ea-admin-muted">{claim.applicantEmail}</span>
                      <span className="ea-admin-muted">{claim.applicantPhone}</span>
                    </div>
                  </td>
                  <td>
                    {claim.message || "—"}
                    {claim.evidenceHref ? (
                      <>
                        {" "}
                        <a href={claim.evidenceHref} target="_blank" rel="noopener noreferrer">
                          Belge
                        </a>
                      </>
                    ) : null}
                  </td>
                  <td>{claim.createdAtLabel}</td>
                  <td>
                    {claim.status === "pending" && approveClaimAction ? (
                      <Button type="button" size="sm" disabled={pending} onClick={() => approve(claim)}>
                        {pending ? "Onaylanıyor…" : "Onayla"}
                      </Button>
                    ) : (
                      <span className="ea-admin-muted">
                        {STATUS_LABELS[claim.status] ?? claim.status}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
