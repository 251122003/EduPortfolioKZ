import { type ReactElement, useEffect, useState } from 'react';
import { errorText, getT, useT } from '../../i18n';
import { useOrganizationStore } from '../../stores/organizationStore';
import type { OrganizationAward } from '../../types/api';
import { OrgAwardCard } from '../components/OrgAwardCard';
import { ChangeRequestForm } from './ChangeRequestForm';
import { EditAwardForm, type GoneCode } from './EditAwardForm';

/** Errors that a retry cannot fix: the role or the organization status is wrong. */
function noRetryText(): Partial<Record<string, string>> {
  const t = getT();
  return {
    ORGANIZATION_NOT_VERIFIED: t.organization.notVerified,
    FORBIDDEN: t.organization.forbidden,
  };
}

/** Which form is open on a card: the minor edit (UC-4 A1) or a change request (UC-4 step 1). */
type FormKind = 'edit' | 'request';

/** 409 AWARD_REVOKED or 404 NOT_FOUND from one of the forms. */
interface GoneNotice {
  code: GoneCode;
  from: FormKind;
}

function goneText({ code, from }: GoneNotice): string {
  const t = getT();
  if (code === 'NOT_FOUND') return t.organization.awardNotFound;
  return from === 'request' ? t.organization.changeRequests.awardRevoked : t.organization.awardRevoked;
}

/** Text of the last edit or request, shown on the card of that award. */
interface CardNotice {
  id: string;
  text: string;
}

interface OpenForm {
  id: string;
  kind: FormKind;
}

/** Loads the organization's awards and shows loading, error, empty or the list with the edit form. */
export function OrgAwardsContainer(): ReactElement {
  const t = useT();
  const awards = useOrganizationStore((state) => state.awards);
  const loading = useOrganizationStore((state) => state.loading);
  const error = useOrganizationStore((state) => state.error);
  const loadAwards = useOrganizationStore((state) => state.loadAwards);
  // One form on one award at a time.
  const [openForm, setOpenForm] = useState<OpenForm | null>(null);
  const [cardNotice, setCardNotice] = useState<CardNotice | null>(null);
  // 409 AWARD_REVOKED or 404 NOT_FOUND from a form; kept above the list while it reloads.
  const [listNotice, setListNotice] = useState<GoneNotice | null>(null);

  useEffect(() => {
    void loadAwards();
  }, [loadAwards]);

  function startForm(id: string, kind: FormKind): void {
    setOpenForm({ id, kind });
    setCardNotice(null);
    setListNotice(null);
  }

  function closeForm(id: string, text: string): void {
    setOpenForm(null);
    setCardNotice({ id, text });
  }

  function handleGone(code: GoneCode, from: FormKind): void {
    setOpenForm(null);
    setListNotice({ code, from });
    void loadAwards();
  }

  function formFor(award: OrganizationAward): ReactElement | undefined {
    if (openForm?.id !== award.id) return undefined;
    if (openForm.kind === 'edit') {
      return (
        <EditAwardForm
          award={award}
          onDone={(text) => closeForm(award.id, text)}
          onCancel={() => setOpenForm(null)}
          onGone={(code) => handleGone(code, 'edit')}
        />
      );
    }
    return (
      <ChangeRequestForm
        award={award}
        onDone={() => closeForm(award.id, getT().organization.changeRequests.sent)}
        onCancel={() => setOpenForm(null)}
        onGone={(code) => handleGone(code, 'request')}
      />
    );
  }

  const noticeBlock =
    listNotice === null ? null : (
      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
        {goneText(listNotice)}
      </p>
    );

  const fixedText = error === null ? undefined : noRetryText()[error];
  if (fixedText !== undefined) {
    return (
      <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
        {fixedText}
      </p>
    );
  }

  if (error !== null) {
    return (
      <div className="space-y-3">
        {noticeBlock}
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          {errorText(error)}
        </p>
        <button
          type="button"
          onClick={() => void loadAwards()}
          disabled={loading}
          className="rounded-lg bg-primary px-5 py-2 font-medium text-white hover:bg-primary-dark disabled:opacity-50"
        >
          {t.awards.retry}
        </button>
      </div>
    );
  }

  if (awards === null) {
    return (
      <div className="space-y-3">
        {noticeBlock}
        <p role="status" className="text-ink/70">
          {t.common.loading}
        </p>
      </div>
    );
  }

  if (awards.length === 0) {
    return (
      <div className="space-y-3">
        {noticeBlock}
        <p className="rounded-lg bg-white px-4 py-6 text-center text-ink/70 shadow-sm">{t.organization.empty}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {noticeBlock}
      <ul aria-label={t.organization.listLabel} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {awards.map((award) => (
          <li key={award.id}>
            <OrgAwardCard
              award={award}
              onEdit={() => startForm(award.id, 'edit')}
              onRequestChange={() => startForm(award.id, 'request')}
              editDisabled={openForm !== null}
              notice={cardNotice?.id === award.id ? cardNotice.text : null}
              editForm={formFor(award)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
