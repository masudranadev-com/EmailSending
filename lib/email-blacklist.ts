import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { PoolConnection } from "mysql2/promise";
import { normalizeEmail } from "./campaign-contacts";
import { query } from "./db";

export const BLACKLISTED_RECIPIENT_REASON =
  "Recipient is on the blacklist and was suppressed.";

type BlacklistedEmailRow = RowDataPacket & {
  email: string;
};

export function normalizeBlacklistInput(value: unknown) {
  const rawEmails = Array.isArray(value)
    ? value.flatMap((item) => (typeof item === "string" ? item.split(/[\s,;]+/) : [item]))
    : typeof value === "string"
      ? value.split(/[\s,;]+/)
      : [];
  const emails: string[] = [];
  const seen = new Set<string>();
  let invalidCount = 0;
  let duplicateCount = 0;

  for (const value of rawEmails) {
    if (value === null || value === undefined || value === "") continue;
    if (typeof value !== "string") {
      invalidCount += 1;
      continue;
    }
    if (!value.trim()) continue;
    const email = normalizeEmail(value);

    if (!email) {
      invalidCount += 1;
    } else if (seen.has(email)) {
      duplicateCount += 1;
    } else {
      seen.add(email);
      emails.push(email);
    }
  }

  return { emails, duplicateCount, invalidCount };
}

export async function isEmailBlacklisted(value: unknown) {
  const email = normalizeEmail(value);
  if (!email) return false;

  const rows = await query<BlacklistedEmailRow[]>(
    "SELECT email FROM blacklisted_emails WHERE email = ? LIMIT 1",
    [email],
  );

  return rows.length > 0;
}

export async function readBlacklistedEmailSet(values: unknown[], connection?: PoolConnection) {
  const emails = Array.from(new Set(values.map(normalizeEmail).filter(Boolean)));
  const blacklisted = new Set<string>();

  for (let offset = 0; offset < emails.length; offset += 500) {
    const chunk = emails.slice(offset, offset + 500);
    if (!chunk.length) continue;
    const placeholders = chunk.map(() => "?").join(", ");
    const sql = `SELECT email FROM blacklisted_emails WHERE email IN (${placeholders})`;
    const rows = connection
      ? (await connection.execute<BlacklistedEmailRow[]>(sql, chunk))[0]
      : await query<BlacklistedEmailRow[]>(sql, chunk);

    for (const row of rows) blacklisted.add(row.email.toLowerCase());
  }

  return blacklisted;
}

export async function insertBlacklistedEmails(emails: string[], reason: string | null) {
  let insertedCount = 0;

  for (let offset = 0; offset < emails.length; offset += 500) {
    const chunk = emails.slice(offset, offset + 500);
    if (!chunk.length) continue;
    const values = chunk.flatMap((email) => [email, reason]);
    const result = await query<ResultSetHeader>(
      `INSERT IGNORE INTO blacklisted_emails (email, reason)
      VALUES ${chunk.map(() => "(?, ?)").join(", ")}`,
      values,
    );
    insertedCount += result.affectedRows;
  }

  return insertedCount;
}
