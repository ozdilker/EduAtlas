"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "../components/button";
import { Input } from "../components/input";
import type { LeadFormActionState } from "./institution-lead-cta";
import { InstitutionProfileDialog } from "./institution-profile-dialog";

export type InstitutionJobPostingView = Readonly<{
  id: string;
  title: string;
  description: string;
}>;

export type InstitutionJobPostingsProps = {
  institutionId: string;
  postings: readonly InstitutionJobPostingView[];
  action: (prevState: LeadFormActionState, formData: FormData) => Promise<LeadFormActionState>;
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" size="lg" disabled={pending}>
      {pending ? "Gönderiliyor…" : "Başvuruyu gönder"}
    </Button>
  );
}

function ApplicationForm({
  institutionId,
  postingId,
  action,
}: {
  institutionId: string;
  postingId: string;
  action: InstitutionJobPostingsProps["action"];
}) {
  const [state, formAction] = useActionState(action, { ok: false, message: "" });
  // Controlled so that a server-side error does not wipe what the applicant typed.
  const [values, setValues] = useState({ name: "", phone: "", email: "", message: "" });
  const field = (key: keyof typeof values) => ({
    name: key,
    id: `job-apply-${key}`,
    value: values[key],
    onChange: (event: { target: { value: string } }) =>
      setValues((current) => ({ ...current, [key]: event.target.value })),
    required: true,
  });

  if (state.ok) {
    return (
      <p className="ea-profile-lead__note ea-profile-lead__note--success" role="status">
        {state.message}
      </p>
    );
  }

  return (
    <form className="ea-profile-lead__form" action={formAction}>
      <input type="hidden" name="institutionId" value={institutionId} />
      <input type="hidden" name="postingId" value={postingId} />
      <div className="ea-profile-lead__honeypot" aria-hidden="true">
        <input name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="ea-profile-lead__field">
        <label className="ea-profile-lead__label" htmlFor="job-apply-name">
          Adınız
        </label>
        <Input {...field("name")} autoComplete="name" maxLength={120} />
      </div>
      <div className="ea-profile-lead__field">
        <label className="ea-profile-lead__label" htmlFor="job-apply-phone">
          Telefon
        </label>
        <Input {...field("phone")} type="tel" autoComplete="tel" />
      </div>
      <div className="ea-profile-lead__field">
        <label className="ea-profile-lead__label" htmlFor="job-apply-email">
          E-posta
        </label>
        <Input {...field("email")} type="email" autoComplete="email" />
      </div>
      <div className="ea-profile-lead__field">
        <label className="ea-profile-lead__label" htmlFor="job-apply-message">
          Kendinizi tanıtın
        </label>
        <textarea
          {...field("message")}
          className="ea-profile-lead__textarea"
          rows={5}
          maxLength={2000}
        />
      </div>
      <label className="ea-profile-lead__consent">
        <input type="checkbox" name="consentAccepted" value="true" required />
        <span>
          Başvuru bilgilerimin EduAtlas ve ilgili kurum ile paylaşılmasını KVKK kapsamında kabul
          ediyorum.
        </span>
      </label>
      <SubmitButton />
      {state.message ? (
        <p className="ea-profile-lead__note ea-profile-lead__note--error" role="alert">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

/** Open positions of an institution, each with its own application dialog. */
export function InstitutionJobPostings({
  institutionId,
  postings,
  action,
}: InstitutionJobPostingsProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const selected = postings.find((posting) => posting.id === openId);

  if (postings.length === 0) return null;

  return (
    <section className="ea-profile-section" aria-labelledby="institution-jobs-heading">
      <h2 id="institution-jobs-heading" className="ea-profile-section__title">
        Açık pozisyonlar
      </h2>
      <ul className="ea-profile-jobs">
        {postings.map((posting) => (
          <li key={posting.id} className="ea-profile-jobs__item">
            <h3>{posting.title}</h3>
            <p className="ea-profile-jobs__text">{posting.description}</p>
            <Button type="button" variant="secondary" onClick={() => setOpenId(posting.id)}>
              Başvur
            </Button>
          </li>
        ))}
      </ul>
      <InstitutionProfileDialog
        open={Boolean(selected)}
        onClose={() => setOpenId(null)}
        title={selected ? `Başvuru: ${selected.title}` : "Başvuru"}
      >
        {selected ? (
          <ApplicationForm
            key={selected.id}
            institutionId={institutionId}
            postingId={selected.id}
            action={action}
          />
        ) : null}
      </InstitutionProfileDialog>
    </section>
  );
}
