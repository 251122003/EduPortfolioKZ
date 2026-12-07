import type { AwardType, EventLevel } from '../generated/prisma/client.js';

/**
 * The only data that may leave the system for an external model (FR-22, UC-5 step 1).
 * No IIN, phone, full name, student id or document number.
 */
export interface AiReviewPayload {
  eventTitle: string;
  eventLevel: EventLevel;
  eventSubject: string;
  /** YYYY-MM-DD */
  eventDate: string;
  place: number | null;
  awardType: AwardType;
  organizationName: string;
}

/** The award fields the payload is built from. */
export interface AwardPayloadSource {
  place: number | null;
  type: AwardType;
  event: {
    title: string;
    eventDate: Date;
    level: EventLevel;
    subject: string;
    organization: { name: string };
  };
}

/** Copies every field by name: anything else on the source object never reaches the model. */
export function buildAiReviewPayload(source: AwardPayloadSource): AiReviewPayload {
  return {
    eventTitle: source.event.title,
    eventLevel: source.event.level,
    eventSubject: source.event.subject,
    eventDate: source.event.eventDate.toISOString().slice(0, 10),
    place: source.place,
    awardType: source.type,
    organizationName: source.event.organization.name,
  };
}
