/**
 * Field names from a 422 VALIDATION_ERROR message such as "iin: Invalid IIN; phone: Invalid phone".
 * Only the names are used; the server text itself is never shown to the user.
 */
export function validationFields(message: string): string[] {
  const fields: string[] = [];
  for (const part of message.split(';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    // "event.title" → "event": the top-level field is the one in the form.
    const field = part.slice(0, colon).trim().split('.')[0];
    if (field !== '' && !fields.includes(field)) fields.push(field);
  }
  return fields;
}
