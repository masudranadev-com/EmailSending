"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useState } from "react";
import { Ban, LoaderCircle, Plus, Search, ShieldAlert, Trash2 } from "lucide-react";
import AppShell from "../layouts/app-shell";

type BlacklistEntry = {
  id: number;
  email: string;
  reason: string;
  createdAt: string;
};

type BlacklistResponse = {
  entries: BlacklistEntry[];
  totalCount: number;
  pagination: { limit: number; page: number; total: number; totalPages: number };
  search: string;
};

const emptyResponse: BlacklistResponse = {
  entries: [],
  totalCount: 0,
  pagination: { limit: 50, page: 1, total: 0, totalPages: 1 },
  search: "",
};

export default function BlacklistPage() {
  const [data, setData] = useState<BlacklistResponse>(emptyResponse);
  const [emailInput, setEmailInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadEntries = useCallback(async (nextPage: number, nextSearch: string) => {
    setIsLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({ limit: "50", page: String(nextPage) });
      if (nextSearch) params.set("search", nextSearch);
      const response = await fetch(`/api/blacklist?${params.toString()}`, { cache: "no-store" });
      const result = (await response.json()) as BlacklistResponse & { message?: string };
      if (!response.ok) throw new Error(result.message || "Blacklist could not be loaded.");

      setData(result);
      setPage(result.pagination.page);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Blacklist could not be loaded.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEntries(page, search);
  }, [loadEntries, page, search]);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!emailInput.trim() || isAdding) return;

    setIsAdding(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/blacklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ emails: emailInput, reason: reasonInput }),
      });
      const result = (await response.json()) as {
        addedCount: number;
        duplicateCount: number;
        invalidCount: number;
        message?: string;
      };
      if (!response.ok) throw new Error(result.message || "Emails could not be added.");

      const summary = [
        `${result.addedCount} added`,
        result.duplicateCount ? `${result.duplicateCount} already listed` : "",
        result.invalidCount ? `${result.invalidCount} invalid skipped` : "",
      ].filter(Boolean).join(" · ");
      setNotice(summary || result.message || "Blacklist updated.");
      setEmailInput("");
      setPage(1);
      await loadEntries(1, search);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Emails could not be added.");
    } finally {
      setIsAdding(false);
    }
  }

  async function handleRemove(entry: BlacklistEntry) {
    const shouldRemove = window.confirm(
      `Remove ${entry.email} from the blacklist? Campaigns may send to this address again.`,
    );
    if (!shouldRemove) return;

    setRemovingId(entry.id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/blacklist?id=${entry.id}`, { method: "DELETE" });
      const result = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(result.message || "Email could not be removed.");
      setNotice(result.message || "Email removed from the blacklist.");
      const nextPage = data.entries.length === 1 && page > 1 ? page - 1 : page;
      await loadEntries(nextPage, search);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Email could not be removed.");
    } finally {
      setRemovingId(null);
    }
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
    setNotice("");
  }

  const totalPages = data.pagination.totalPages;

  return (
    <AppShell
      activeItem="blacklist"
      description="Protect every campaign from sending to suppressed addresses."
      eyebrow="Audience protection"
      searchPlaceholder="Search blacklist"
      title="Email blacklist"
    >
      <section className="blacklist-intro" aria-label="Blacklist protection">
        <div className="blacklist-intro-icon" aria-hidden="true">
          <ShieldAlert size={24} />
        </div>
        <div>
          <h2>Suppression is checked before every send</h2>
          <p>
            Addresses here are automatically skipped in campaign emails and follow-ups. Matching
            ignores letter case and surrounding spaces.
          </p>
        </div>
        <div className="blacklist-total" aria-label={`${data.totalCount} blocked addresses`}>
          <strong>{formatNumber(data.totalCount)}</strong>
          <span>blocked addresses</span>
        </div>
      </section>

      {error ? <p className="form-status-error" role="alert">{error}</p> : null}
      {notice ? <p className="form-status-success" role="status">{notice}</p> : null}

      <div className="blacklist-layout">
        <section className="blacklist-card blacklist-add-card" aria-labelledby="blacklist-add-title">
          <div className="blacklist-card-heading">
            <span className="blacklist-heading-icon" aria-hidden="true"><Plus size={18} /></span>
            <div>
              <h2 id="blacklist-add-title">Add addresses</h2>
              <p>Enter one email per line, or paste a comma separated list.</p>
            </div>
          </div>

          <form onSubmit={handleAdd}>
            <label className="form-field" htmlFor="blacklist-emails">
              <span>Email addresses <b aria-hidden="true">*</b></span>
              <textarea
                autoComplete="off"
                disabled={isAdding}
                id="blacklist-emails"
                onChange={(event) => setEmailInput(event.target.value)}
                placeholder={'alex@example.com\nteam@example.org'}
                required
                value={emailInput}
              />
              <small>Duplicates are ignored. Invalid addresses are reported and skipped.</small>
            </label>

            <label className="form-field" htmlFor="blacklist-reason">
              <span>Reason <span className="blacklist-optional">Optional</span></span>
              <input
                disabled={isAdding}
                id="blacklist-reason"
                maxLength={500}
                onChange={(event) => setReasonInput(event.target.value)}
                placeholder="Unsubscribed, bounced, or requested no contact"
                value={reasonInput}
              />
              <small>One note will be saved for each address in this batch.</small>
            </label>

            <button className="button-primary blacklist-add-button" disabled={isAdding || !emailInput.trim()} type="submit">
              {isAdding ? <LoaderCircle aria-hidden="true" className="loading-icon" size={18} /> : <Ban aria-hidden="true" size={18} />}
              {isAdding ? "Adding addresses..." : "Add to blacklist"}
            </button>
          </form>
        </section>

        <section className="blacklist-card blacklist-list-card" aria-labelledby="blacklist-list-title">
          <div className="blacklist-card-heading blacklist-list-heading">
            <div>
              <h2 id="blacklist-list-title">Blocked addresses</h2>
              <p>Manage the global suppression list used by all campaigns.</p>
            </div>
            <span className="blacklist-count-badge">
              {search
                ? `${formatNumber(data.pagination.total)} of ${formatNumber(data.totalCount)}`
                : `${formatNumber(data.totalCount)} total`}
            </span>
          </div>

          <form className="blacklist-search" onSubmit={handleSearch} role="search">
            <label htmlFor="blacklist-search-input"><Search aria-hidden="true" size={18} /></label>
            <input
              id="blacklist-search-input"
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by email or reason"
              type="search"
              value={searchInput}
            />
            <button className="button-secondary" type="submit">Search</button>
          </form>

          <div className="blacklist-entry-list" aria-live="polite" aria-busy={isLoading}>
            {isLoading ? (
              <div className="blacklist-state"><LoaderCircle aria-hidden="true" className="loading-icon" size={18} /> Loading addresses...</div>
            ) : data.entries.length === 0 ? (
              <div className="blacklist-empty">
                <span className="blacklist-empty-icon" aria-hidden="true"><Ban size={22} /></span>
                <strong>{search ? "No matching addresses" : "Your blacklist is clear"}</strong>
                <span>{search ? "Try another search term." : "Add an email address to prevent it from receiving campaign mail."}</span>
              </div>
            ) : data.entries.map((entry) => (
              <article className="blacklist-entry" key={entry.id}>
                <div className="blacklist-entry-copy">
                  <strong>{entry.email}</strong>
                  <span>{entry.reason || "No reason provided"}</span>
                  <small>Added {formatDate(entry.createdAt)}</small>
                </div>
                <button
                  aria-label={`Remove ${entry.email} from the blacklist`}
                  className="button-secondary blacklist-remove-button"
                  disabled={removingId === entry.id}
                  onClick={() => void handleRemove(entry)}
                  type="button"
                >
                  {removingId === entry.id ? <LoaderCircle aria-hidden="true" className="loading-icon" size={16} /> : <Trash2 aria-hidden="true" size={16} />}
                  <span>{removingId === entry.id ? "Removing..." : "Remove"}</span>
                </button>
              </article>
            ))}
          </div>

          <div className="blacklist-pagination" aria-label="Blacklist pagination">
            <span>{data.pagination.total === 0 ? "0 addresses" : `Page ${page} of ${totalPages}`}</span>
            <div>
              <button className="button-secondary" disabled={isLoading || page <= 1} onClick={() => setPage((current) => current - 1)} type="button">Previous</button>
              <button className="button-secondary" disabled={isLoading || page >= totalPages} onClick={() => setPage((current) => current + 1)} type="button">Next</button>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function formatNumber(value: number) {
  return new Intl.NumberFormat().format(value);
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "recently";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}
