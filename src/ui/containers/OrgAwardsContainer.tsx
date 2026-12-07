import { type ReactElement, useEffect, useState } from 'react';
import { errorText, getT, useT } from '../../i18n';
import { useOrganizationStore } from '../../stores/organizationStore';
import { OrgAwardCard } from '../components/OrgAwardCard';
import { EditAwardForm, type GoneCode } from './EditAwardForm';

/** Errors that a retry cannot fix: the role or the organization status is wrong. */
function noRetryText(): Partial<Record<string, string>> {
  const t = getT();
  return {
    ORGANIZATION_NOT_VERIFIED: t.organization.notVerified,
    FORBIDDEN: t.organization.forbidden,
  };
}

function goneText(code: GoneCode): string {
  const t = getT();
  return code === 'AWARD_REVOKED' ? t.organization.awardRevoked : t.organization.awardNotFound;
}

/** Text of the last edit, shown on the card of that award. */
interface CardNotice {
  id: string;
  text: string;
}

/** Loads the organization's awards and shows loading, error, empty or the list with the edit form. */
export function OrgAwardsContainer(): ReactElement {
  const t = useT();
  const awards = useOrganizationStore((state) => state.awards);
  const loading = useOrganizationStore((state) => state.loading);
  const error = useOrganizationStore((state) => state.error);
  const loadAwards = useOrganizationStore((state) => state.loadAwards);
  // One award is edited at a time.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [cardNotice, setCardNotice] = useState<CardNotice | null>(null);
  // 409 AWARD_REVOKED or 404 NOT_FOUND from an edit; kept above the list while it reloads.
  const [listNotice, setListNotice] = useState<GoneCode | null>(null);

  useEffect(() => {
    void loadAwards();
  }, [loadAwards]);

  function startEdit(id: string): void {
    setEditingId(id);
    setCardNotice(null);
    setListNotice(null);
  }

  function handleGone(code: GoneCode): void {
    setEditingId(null);
    setListNotice(code);
    void loadAwards();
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
              onEdit={() => startEdit(award.id)}
              editDisabled={editingId !== null}
              notice={cardNotice?.id === award.id ? cardNotice.text : null}
              editForm={
                editingId === award.id ? (
                  <EditAwardForm
                    award={award}
                    onDone={(text) => {
                      setEditingId(null);
                      setCardNotice({ id: award.id, text });
                    }}
                    onCancel={() => setEditingId(null)}
                    onGone={handleGone}
                  />
                ) : undefined
              }
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
