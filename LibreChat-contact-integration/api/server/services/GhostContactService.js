// api/server/services/GhostContactService.js

/**
 * Maps common labeled-field names the AI uses → our contact field names.
 * Keys are lowercased & trimmed before lookup.
 */
const FIELD_MAP = {
  // Name variants
  name: 'name',
  'full name': 'name',
  'full_name': 'name',
  // First / last name handled separately
  'first name': 'firstName',
  'first_name': 'firstName',
  firstname: 'firstName',
  'last name': 'lastName',
  'last_name': 'lastName',
  lastname: 'lastName',
  surname: 'lastName',
  // Company
  company: 'company',
  'company name': 'company',
  organization: 'company',
  organisation: 'company',
  employer: 'company',
  // Role
  role: 'role',
  title: 'role',
  'job title': 'role',
  'job_title': 'role',
  position: 'role',
  designation: 'role',
  // Email
  email: 'email',
  'email address': 'email',
  'email_address': 'email',
  // Notes (we skip phone to avoid noise)
  notes: 'notes',
  note: 'notes',
};

/** Regex to match "Label: Value" lines, handles optional markdown bolding **Label**: Value */
const LABELED_LINE_RE = /^(?:\*\*|__)?([A-Za-z _]+?)(?:\*\*|__)?:\s*(.+)$/gm;

/** Common English words that look like proper nouns but aren't names. */
const STOPWORDS = new Set([
  'I', 'The', 'An', 'A', 'This', 'That', 'It', 'We', 'You', 'He', 'She', 'They',
  'My', 'Your', 'Our', 'Their', 'Its', 'His', 'Her', 'Monday', 'Tuesday', 'Wednesday',
  'Thursday', 'Friday', 'Saturday', 'Sunday', 'January', 'February', 'March', 'April',
  'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'Note', 'Also', 'However', 'Therefore', 'Additionally', 'Furthermore', 'Moreover',
  'Please', 'Here', 'There', 'Based', 'Sure', 'Great', 'Good', 'Best', 'New',
  'First', 'Second', 'Third', 'Last', 'Next', 'Previous', 'Current', 'Final',
  'According', 'Let', 'Now', 'As', 'In', 'For', 'On', 'At', 'By', 'From', 'To',
  'With', 'About', 'After', 'Before', 'During', 'Since', 'Until', 'While',
  'If', 'When', 'Where', 'Which', 'Who', 'What', 'How', 'Why', 'Tip',
]);

/** Regex to find "Firstname Lastname" proper noun pairs anywhere in text. */
const PROPER_NAME_RE = /\b([A-Z][a-z]{2,})\s+([A-Z][a-z]{2,})\b/g;

/** Matches "Name from/at Company" inline patterns. */
const COMPANY_RE = /\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\s+(?:from|at|of)\s+([A-Z][A-Za-z0-9\s&.,]{2,30}?)(?=[.,;!?\s]|$)/g;

/** Trigger-phrase: single first name after a contact-action verb. */
const TRIGGER_RE = /(?:met|meeting|spoke(?:\s+with)?|talked(?:\s+to)?|emailed?|messaged?|heard\s+from|introduced\s+to|connected\s+with|reached\s+out\s+to|contacted|about)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)/g;

/**
 * ─── STRATEGY 1: Structured labeled-field extraction ────────────────────────
 * Detects blocks like:
 *   First Name: Jawed
 *   Last Name: Alam
 *   Company: Deyaar Developer Pvt Ltd
 *   Job Title: Director
 *   Email: jawedaku@gmail.com
 *
 * Returns an array of contact objects (multiple contacts may appear in one text).
 * @param {string} text
 * @returns {Array<{name:string; company?:string; role?:string; email?:string; notes?:string}>}
 */
function extractStructuredContacts(text) {
  const raw = {};
  let hasAnyField = false;
  let match;

  const labeledRe = new RegExp(LABELED_LINE_RE.source, 'gm');
  while ((match = labeledRe.exec(text)) !== null) {
    const label = match[1].trim().toLowerCase();
    const value = match[2].trim();
    const field = FIELD_MAP[label];
    if (field && value) {
      raw[field] = value;
      hasAnyField = true;
    }
  }

  if (!hasAnyField) return [];

  // Reconstruct full name from parts if needed
  if (!raw.name && (raw.firstName || raw.lastName)) {
    raw.name = [raw.firstName, raw.lastName].filter(Boolean).join(' ');
  }
  delete raw.firstName;
  delete raw.lastName;

  if (!raw.name) return [];

  return [raw];
}

/**
 * ─── STRATEGY 2: Unstructured proper-name extraction ────────────────────────
 * Extract any Firstname Lastname pair, names after trigger words,
 * and enrich with company from "Name from/at Company" patterns.
 * @param {string} text
 * @returns {Array<{name:string; company?:string}>}
 */
function extractUnstructuredContacts(text) {
  /** @type {Map<string, {name:string; company?:string}>} */
  const candidates = new Map();

  const isValidName = (first, last) => {
    if (STOPWORDS.has(first) || (last && STOPWORDS.has(last))) return false;
    if (!last && first.length < 4) return false;
    return true;
  };

  let match;

  // Pass 1: Firstname Lastname pairs anywhere
  const nameRe = new RegExp(PROPER_NAME_RE.source, 'g');
  while ((match = nameRe.exec(text)) !== null) {
    const [first, last] = [match[1], match[2]];
    if (isValidName(first, last)) {
      const fullName = `${first} ${last}`;
      if (!candidates.has(fullName)) candidates.set(fullName, { name: fullName });
    }
  }

  // Pass 2: Single names after trigger verbs
  const triggerRe = new RegExp(TRIGGER_RE.source, 'g');
  while ((match = triggerRe.exec(text)) !== null) {
    const name = match[1].trim();
    const firstName = name.split(' ')[0];
    if (isValidName(firstName, null) && !candidates.has(name)) {
      candidates.set(name, { name });
    }
  }

  // Pass 3: Enrich with company via "Name from/at Company"
  const companyRe = new RegExp(COMPANY_RE.source, 'g');
  while ((match = companyRe.exec(text)) !== null) {
    const name = match[1].trim();
    const company = match[2].trim().replace(/[.,;!?]+$/, '');
    const firstName = name.split(' ')[0];
    if (!isValidName(firstName, null)) continue;
    const existing = candidates.get(name) ?? { name };
    candidates.set(name, { ...existing, company });
  }

  return Array.from(candidates.values());
}

/**
 * Main extraction function — tries structured first, falls back to unstructured.
 * @param {string} text
 * @returns {Array<{name:string; company?:string; role?:string; email?:string; notes?:string}>}
 */
function extractMentionedPeople(text) {
  if (!text || typeof text !== 'string' || text.length < 10) return [];

  const structured = extractStructuredContacts(text);
  if (structured.length > 0) return structured;

  return extractUnstructuredContacts(text);
}

module.exports = { extractMentionedPeople };
