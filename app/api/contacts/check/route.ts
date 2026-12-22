import { NextResponse } from "next/server";
import { databaseError } from "../../../../lib/api-response";
import {
  ContactValidationError,
  parseAndNormalizeContacts,
  removeExistingUniqueEmailContacts,
} from "../../../../lib/campaign-contacts";
import { readBlacklistedEmailSet } from "../../../../lib/email-blacklist";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const data = (await request.json()) as Record<string, unknown>;
    const contactsJson = typeof data.contactsJson === "string" ? data.contactsJson : "";
    const { contacts, duplicateCount, invalidCount } = parseAndNormalizeContacts(contactsJson);
    const blacklistedEmails = await readBlacklistedEmailSet(
      contacts.map((contact) => contact.email),
    );
    const { existingCount, uniqueContacts } =
      await removeExistingUniqueEmailContacts(contacts);
    const allowedContacts = uniqueContacts.filter(
      (contact) => !blacklistedEmails.has(contact.email),
    );

    return NextResponse.json({
      contacts: allowedContacts,
      contactsJson: JSON.stringify(allowedContacts, null, 2),
      blacklistedCount: blacklistedEmails.size,
      duplicateCount,
      existingCount,
      invalidCount,
      keptCount: allowedContacts.length,
      totalValidCount: contacts.length,
    });
  } catch (error) {
    if (error instanceof ContactValidationError) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }

    return databaseError(error);
  }
}
