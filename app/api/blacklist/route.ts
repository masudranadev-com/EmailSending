import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import {
  assertSameOriginRequest,
  AuthenticationError,
  CsrfError,
  requireApiSession,
} from "../../../lib/api-auth";
import { databaseError, ValidationError } from "../../../lib/api-response";
import {
  insertBlacklistedEmails,
  normalizeBlacklistInput,
} from "../../../lib/email-blacklist";
import { query } from "../../../lib/db";

export const runtime = "nodejs";

type BlacklistedEmailRow = RowDataPacket & {
  id: number;
  email: string;
  reason: string | null;
  created_at: Date;
};

type CountRow = RowDataPacket & { total: number };

export async function GET(request: Request) {
  try {
    await requireApiSession();
    const url = new URL(request.url);
    const search = (url.searchParams.get("search") || "").trim().slice(0, 320);
    const page = Math.max(1, readInteger(url.searchParams.get("page"), 1));
    const limit = Math.min(100, Math.max(1, readInteger(url.searchParams.get("limit"), 50)));
    const offset = (page - 1) * limit;
    const where = search ? "WHERE email LIKE ? OR COALESCE(reason, '') LIKE ?" : "";
    const searchValue = `%${search}%`;
    const [countRows, allCountRows, entries] = await Promise.all([
      query<CountRow[]>(
        `SELECT COUNT(*) AS total FROM blacklisted_emails ${where}`,
        search ? [searchValue, searchValue] : [],
      ),
      query<CountRow[]>("SELECT COUNT(*) AS total FROM blacklisted_emails"),
      query<BlacklistedEmailRow[]>(
        `SELECT id, email, reason, created_at
        FROM blacklisted_emails
        ${where}
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?`,
        search ? [searchValue, searchValue, limit, offset] : [limit, offset],
      ),
    ]);
    const total = Number(countRows[0]?.total || 0);

    return NextResponse.json({
      entries: entries.map((entry) => ({
        id: Number(entry.id),
        email: entry.email,
        reason: entry.reason || "",
        createdAt: entry.created_at,
      })),
      totalCount: Number(allCountRows[0]?.total || 0),
      pagination: {
        limit,
        page,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      search,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireApiSession();
    await assertSameOriginRequest(request);
    const body = (await request.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ValidationError("Blacklist data is required.");
    }
    const payload = body as Record<string, unknown>;
    const { emails, duplicateCount, invalidCount } = normalizeBlacklistInput(payload.emails);

    if (emails.length === 0) {
      throw new ValidationError(
        invalidCount > 0
          ? "No valid email addresses were found. Check the list and try again."
          : "At least one email address is required.",
      );
    }

    if (emails.length > 5000) {
      throw new ValidationError("Add no more than 5,000 email addresses at a time.");
    }

    const rawReason = typeof payload.reason === "string" ? payload.reason.trim() : "";
    if (rawReason.length > 500) {
      throw new ValidationError("The reason must be 500 characters or fewer.");
    }

    const insertedCount = await insertBlacklistedEmails(emails, rawReason || null);

    return NextResponse.json(
      {
        addedCount: insertedCount,
        duplicateCount: duplicateCount + (emails.length - insertedCount),
        invalidCount,
        message: `${insertedCount} email address${insertedCount === 1 ? "" : "es"} added to the blacklist.`,
      },
      { status: 201 },
    );
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    await requireApiSession();
    await assertSameOriginRequest(request);
    const id = Number(new URL(request.url).searchParams.get("id"));

    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError("Blacklist entry id is invalid.");
    }

    const result = await query<ResultSetHeader>(
      "DELETE FROM blacklisted_emails WHERE id = ?",
      [id],
    );

    if (result.affectedRows === 0) {
      return NextResponse.json({ message: "Blacklist entry not found." }, { status: 404 });
    }

    return NextResponse.json({ message: "Email removed from the blacklist." });
  } catch (error) {
    return handleRouteError(error);
  }
}

function readInteger(value: string | null, fallback: number) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function handleRouteError(error: unknown) {
  if (error instanceof AuthenticationError) {
    return NextResponse.json({ message: error.message }, { status: 401 });
  }

  if (error instanceof CsrfError) {
    return NextResponse.json({ message: error.message }, { status: 403 });
  }

  if (error instanceof ValidationError) {
    return NextResponse.json({ message: error.message }, { status: 400 });
  }

  return databaseError(error);
}
