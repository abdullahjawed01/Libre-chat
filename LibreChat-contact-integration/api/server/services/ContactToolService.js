// api/server/services/ContactToolService.js
const Contact = require('~/db/Contact');
const { logger } = require('@librechat/data-schemas');

/** @param {unknown} contact */
const serializeContact = (contact) => {
  const obj = contact.toObject ? contact.toObject() : { ...contact };
  if (obj.attributes instanceof Map) {
    obj.attributes = Object.fromEntries(obj.attributes);
  } else if (obj.attributes && typeof obj.attributes === 'object') {
    obj.attributes = Object.fromEntries(Object.entries(obj.attributes));
  }
  const parts = [`**${obj.name}**`];
  if (obj.role) parts.push(`Role: ${obj.role}`);
  if (obj.company) parts.push(`Company: ${obj.company}`);
  if (obj.email) parts.push(`Email: ${obj.email}`);
  if (obj.notes) parts.push(`Notes: ${obj.notes}`);
  const attrs = Object.entries(obj.attributes ?? {}).filter(([, v]) => v);
  for (const [k, v] of attrs) parts.push(`${k}: ${v}`);
  return parts.join(' | ');
};

/**
 * Searches a user's contacts by free-text query.
 * @param {string} userId
 * @param {{ query: string; limit?: number }} args
 * @returns {Promise<string>}
 */
async function searchContacts(userId, args) {
  const { query, limit = 10 } = args;
  if (!query?.trim()) return 'Please provide a search query.';

  let contacts = [];

  try {
    contacts = await Contact.find(
      { userId, $text: { $search: query } },
      { score: { $meta: 'textScore' } },
    )
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .lean();
  } catch {
    // Text index may not yet be ready; fall back to regex
  }

  if (contacts.length === 0) {
    const words = query.split(/\s+/).filter((w) => w.length > 2).slice(0, 5);
    const regexes = words.map((w) => new RegExp(w, 'i'));
    contacts = await Contact.find({
      userId,
      $or: [
        { name: { $in: regexes } },
        { company: { $in: regexes } },
        { role: { $in: regexes } },
        { notes: { $in: regexes } },
      ],
    })
      .limit(limit)
      .lean();
  }

  if (contacts.length === 0) return `No contacts found matching "${query}".`;
  return `Found ${contacts.length} contact(s):\n${contacts.map(serializeContact).join('\n')}`;
}

/**
 * Creates a new contact for the user.
 * @param {string} userId
 * @param {{ name: string; company?: string; role?: string; email?: string; notes?: string; attributes?: Record<string,string> }} args
 * @returns {Promise<string>}
 */
async function createContact(userId, args) {
  const { name, company = '', role = '', email = '', notes = '', attributes = {} } = args;
  if (!name?.trim()) return 'Cannot create contact: name is required.';

  const contact = await Contact.create({ userId, name, company, role, email, notes, attributes });
  logger.info(`[ContactToolService] Created contact ${contact._id} for user ${userId}`);
  return `✅ Contact created: ${serializeContact(contact)}`;
}

/**
 * Updates an existing contact by name or ID.
 * @param {string} userId
 * @param {{ identifier: string; name?: string; company?: string; role?: string; email?: string; notes?: string; attributes?: Record<string,string> }} args
 * @returns {Promise<string>}
 */
async function updateContact(userId, args) {
  const { identifier, ...updates } = args;
  if (!identifier?.trim()) return 'Cannot update contact: please provide a name or ID to identify the contact.';

  const isId = /^[a-f\d]{24}$/i.test(identifier);
  const filter = isId
    ? { _id: identifier, userId }
    : { userId, name: new RegExp(`^${identifier}$`, 'i') };

  const contact = await Contact.findOneAndUpdate(filter, updates, { new: true, runValidators: true });
  if (!contact) return `No contact found matching "${identifier}".`;

  logger.info(`[ContactToolService] Updated contact ${contact._id} for user ${userId}`);
  return `✅ Contact updated: ${serializeContact(contact)}`;
}

/**
 * Deletes a contact by name or ID.
 * @param {string} userId
 * @param {{ identifier: string }} args
 * @returns {Promise<string>}
 */
async function deleteContact(userId, args) {
  const { identifier } = args;
  if (!identifier?.trim()) return 'Cannot delete contact: please provide a name or ID.';

  const isId = /^[a-f\d]{24}$/i.test(identifier);
  const filter = isId
    ? { _id: identifier, userId }
    : { userId, name: new RegExp(`^${identifier}$`, 'i') };

  const contact = await Contact.findOneAndDelete(filter);
  if (!contact) return `No contact found matching "${identifier}".`;

  logger.info(`[ContactToolService] Deleted contact ${contact._id} for user ${userId}`);
  return `✅ Deleted contact: ${contact.name}`;
}

/** Returns the OpenAI-compatible tool schema definitions for all four contact tools. */
function getToolSchemas() {
  return [
    {
      type: 'function',
      function: {
        name: 'search_contacts',
        description: "Search the user's contact list by name, company, role, email, or notes.",
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Free-text search query.' },
            limit: { type: 'integer', description: 'Max results to return (default 10).', default: 10 },
          },
          required: ['query'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'create_contact',
        description: "Add a new person to the user's contacts.",
        parameters: {
          type: 'object',
          properties: {
            name: { type: 'string', description: "Contact's full name." },
            company: { type: 'string', description: "Contact's company or organisation." },
            role: { type: 'string', description: "Contact's job title or role." },
            email: { type: 'string', description: "Contact's email address." },
            notes: { type: 'string', description: 'Any free-form notes about this person.' },
            attributes: {
              type: 'object',
              description: 'Arbitrary key-value metadata (e.g. Industry, Location).',
              additionalProperties: { type: 'string' },
            },
          },
          required: ['name'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'update_contact',
        description: "Update fields on an existing contact. Identify the contact by name or MongoDB ID.",
        parameters: {
          type: 'object',
          properties: {
            identifier: { type: 'string', description: "The contact's name (exact) or MongoDB _id." },
            name: { type: 'string' },
            company: { type: 'string' },
            role: { type: 'string' },
            email: { type: 'string' },
            notes: { type: 'string' },
            attributes: { type: 'object', additionalProperties: { type: 'string' } },
          },
          required: ['identifier'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'delete_contact',
        description: "Delete a contact by name or ID.",
        parameters: {
          type: 'object',
          properties: {
            identifier: { type: 'string', description: "The contact's name (exact) or MongoDB _id." },
          },
          required: ['identifier'],
        },
      },
    },
  ];
}

module.exports = {
  searchContacts,
  createContact,
  updateContact,
  deleteContact,
  getToolSchemas,
};
