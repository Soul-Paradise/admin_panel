import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  type AccessLevel,
  type AdminAccessRow,
  type AdminPage,
  type PageAccessMap,
} from '../lib/api';
import { ChevronDown, PencilLine, Search, ShieldAlert, ShieldCheck, UserX, Users } from 'lucide-react';
import { useAccess } from '../hooks/useAccess';
import { Alert, Badge, EmptyState, HeroStat, PageHeader, SectionTitle } from '../components/ui';
import { BTN_GHOST, BTN_PRIMARY, BTN_SM, CARD, INPUT, PAGE } from '../lib/ui-styles';

type LevelKey = 'NONE' | AccessLevel;

/**
 * What each grant actually opens up. The hint matters: a super admin handing
 * out access should not have to guess what "Utilities" contains.
 */
const PAGE_META: Record<AdminPage, { label: string; hint: string; sensitive?: boolean }> = {
  DASHBOARD: { label: 'Dashboard', hint: 'Platform totals and overview' },
  USERS: { label: 'User Details', hint: 'Customer accounts and ticket history' },
  BOOKING_PARTNERS: { label: 'Booking Partners', hint: 'Agent applications and approvals' },
  CUSTOMER_MESSAGES: { label: 'Customer Messages', hint: 'Contact Us messages and the inboxes they are emailed to' },
  ORDERS: { label: 'Orders', hint: 'Every booking with the commission earned on it' },
  COMMISSION: { label: 'Commission', hint: 'Service commission rates' },
  SUPPLIERS: { label: 'Suppliers', hint: 'Switch booking suppliers (Akbar, Aar Bee) on or off per product' },
  COUPONS: { label: 'Coupons', hint: 'Discount codes and usage limits' },
  OFFERS: { label: 'Offers', hint: 'Promotional offers on the homepage' },
  REVIEWS: { label: 'Reviews', hint: 'Customer reviews and moderation' },
  UTILITIES: { label: 'Utilities', hint: 'Reports and platform tools' },
  CUSTOM_PAYMENTS: { label: 'Custom Payments', hint: 'Payments made from the website Custom Payment tab' },
  POLICIES: { label: 'Policies', hint: 'Terms, privacy and other legal pages' },
  SITE_CONTENT: { label: 'Site Content', hint: 'Public pages: text, sections and images' },
  USER_ACCESS: {
    label: 'User Access',
    hint: 'Admin permissions - this page',
    sensitive: true,
  },
  AUDIT_LOGS: { label: 'Audit Logs', hint: 'Record of every admin action' },
};

/** Fallback ordering if the backend ever sends the pages unordered. */
const FALLBACK_PAGES: AdminPage[] = [
  'DASHBOARD',
  'USERS',
  'BOOKING_PARTNERS',
  'CUSTOMER_MESSAGES',
  'ORDERS',
  'COMMISSION',
  'SUPPLIERS',
  'COUPONS',
  'OFFERS',
  'REVIEWS',
  'UTILITIES',
  'CUSTOM_PAYMENTS',
  'POLICIES',
  'SITE_CONTENT',
  'USER_ACCESS',
  'AUDIT_LOGS',
];

// Active segment colour per level, on the site's pill segmented control.
const LEVELS: { key: LevelKey; label: string; on: string }[] = [
  { key: 'NONE', label: 'None', on: 'bg-peace text-foreground shadow-sm' },
  { key: 'READ', label: 'Read', on: 'bg-peace text-links shadow-sm' },
  { key: 'WRITE', label: 'Write', on: 'bg-peace text-success shadow-sm' },
];

/** The site's results SortTabs track, used for every segmented control here. */
const SEGMENT_TRACK = 'inline-flex shrink-0 gap-0.5 rounded-full bg-slate-100 p-1';
const SEGMENT_BTN =
  'rounded-full px-3 py-1 text-xs font-bold transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-60';

function levelOf(map: PageAccessMap, page: AdminPage): LevelKey {
  return map[page] ?? 'NONE';
}

/** Pages whose grant differs between the saved row and the working copy. */
function changedPages(saved: PageAccessMap, draft: PageAccessMap, pages: AdminPage[]): AdminPage[] {
  return pages.filter((p) => levelOf(saved, p) !== levelOf(draft, p));
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase();
}

/** A three-way choice, spelled out. The old cell cycled None→Read→Write on
 *  click, which gave no hint that a third state existed or how to go back. */
function LevelPicker({
  value,
  onChange,
  disabled,
  label,
}: {
  value: LevelKey;
  onChange: (next: LevelKey) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={`Access level for ${label}`}
      className={SEGMENT_TRACK}
    >
      {LEVELS.map((lvl) => {
        const active = value === lvl.key;
        return (
          <button
            key={lvl.key}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(lvl.key)}
            className={`${SEGMENT_BTN} ${
              active ? lvl.on : 'text-inactive hover:text-foreground'
            }`}
          >
            {lvl.label}
          </button>
        );
      })}
    </div>
  );
}

export default function UserAccess() {
  const { isSuperAdmin } = useAccess();

  const [pages, setPages] = useState<AdminPage[]>(FALLBACK_PAGES);
  const [admins, setAdmins] = useState<AdminAccessRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, PageAccessMap>>({});
  // Accordion: one admin's sections open at a time (undefined = the first one).
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getAdminAccess();
      setPages(data.pages?.length ? data.pages : FALLBACK_PAGES);
      setAdmins(data.admins);
      setDrafts(Object.fromEntries(data.admins.map((a) => [a.id, { ...a.access }])));
    } catch {
      setMessage({ type: 'error', text: 'Failed to load admin access' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // A non–super admin must not even ask: the endpoint would 403 and the
    // refusal would land in the audit log as a denied attempt.
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    load();
  }, [isSuperAdmin, load]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(t);
  }, [message]);

  function setLevel(adminId: string, page: AdminPage, next: LevelKey) {
    setDrafts((prev) => {
      const map: PageAccessMap = { ...(prev[adminId] ?? {}) };
      if (next === 'NONE') delete map[page];
      else map[page] = next;
      return { ...prev, [adminId]: map };
    });
  }

  function setAll(adminId: string, next: LevelKey) {
    setDrafts((prev) => {
      const map: PageAccessMap = {};
      if (next !== 'NONE') for (const p of pages) map[p] = next;
      return { ...prev, [adminId]: map };
    });
  }

  function resetRow(admin: AdminAccessRow) {
    setDrafts((prev) => ({ ...prev, [admin.id]: { ...admin.access } }));
  }

  const saveRow = useCallback(
    async (admin: AdminAccessRow, draft: PageAccessMap) => {
      // Wholesale replace: pages left at None are simply absent, and the
      // backend reads absence as revocation.
      await api.setAdminAccess(admin.id, draft);
    },
    [],
  );

  async function handleSave(admin: AdminAccessRow) {
    setSavingId(admin.id);
    try {
      await saveRow(admin, drafts[admin.id] ?? {});
      setMessage({ type: 'success', text: `Access updated for ${admin.name}` });
      await load();
    } catch (err) {
      const text = (err as { message?: string })?.message || 'Failed to update access';
      setMessage({ type: 'error', text });
    } finally {
      setSavingId(null);
    }
  }

  const editable = useMemo(
    () => admins.filter((a) => a.role !== 'SUPER_ADMIN'),
    [admins],
  );

  const dirtyAdmins = useMemo(
    () => editable.filter((a) => changedPages(a.access, drafts[a.id] ?? {}, pages).length > 0),
    [editable, drafts, pages],
  );

  async function handleSaveAll() {
    setSavingAll(true);
    const failed: string[] = [];
    for (const admin of dirtyAdmins) {
      try {
        await saveRow(admin, drafts[admin.id] ?? {});
      } catch {
        failed.push(admin.name);
      }
    }
    setSavingAll(false);
    setMessage(
      failed.length
        ? { type: 'error', text: `Could not save: ${failed.join(', ')}` }
        : { type: 'success', text: `Saved access for ${dirtyAdmins.length} admin${dirtyAdmins.length === 1 ? '' : 's'}` },
    );
    await load();
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return admins;
    return admins.filter(
      (a) => a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q),
    );
  }, [admins, search]);

  if (!isSuperAdmin) {
    return (
      <div className={PAGE}>
        <PageHeader eyebrow="Security" title="User Access" subtitle="Choose what each admin can open." />
        <div className={`mx-auto mt-4 max-w-md p-8 text-center ${CARD}`}>
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-tint text-links">
            <ShieldAlert className="h-7 w-7" strokeWidth={1.75} />
          </div>
          <h1 className="mb-1 text-lg font-extrabold text-foreground">Restricted</h1>
          <p className="text-sm text-inactive">Only a super admin can manage page access.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 pb-28 sm:px-6 sm:py-8 lg:px-8">
      <PageHeader
        eyebrow="Security"
        title="User Access"
        subtitle={
          <>
            Choose what each admin can open. A section left at <strong className="font-bold text-white">None</strong> is
            hidden from their sidebar and refused by the API.
          </>
        }
        stats={
          <>
            <HeroStat icon={Users} label="Admins" value={loading ? null : admins.length.toLocaleString('en-IN')} />
            <HeroStat
              icon={ShieldCheck}
              label="Super admins"
              value={loading ? null : admins.filter((a) => a.role === 'SUPER_ADMIN').length.toLocaleString('en-IN')}
            />
            <HeroStat icon={PencilLine} label="Unsaved changes" value={loading ? null : dirtyAdmins.length.toLocaleString('en-IN')} />
          </>
        }
      />

      {message && (
        <div className="mb-4">
          <Alert tone={message.type}>{message.text}</Alert>
        </div>
      )}

      <SectionTitle
        aside={
          <div className="flex flex-wrap items-center gap-3">
            {admins.length > 4 && (
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-inactive" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search admins by name or email…"
                  className={`${INPUT} pl-10`}
                />
              </div>
            )}
            {!loading && (
              <span className="text-sm text-inactive">
                <span className="font-bold text-foreground">{visible.length}</span> of {admins.length}
              </span>
            )}
          </div>
        }
      >
        Admins
      </SectionTitle>

      {loading ? (
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className={`p-5 ${CARD}`}>
              <div className="h-4 w-40 animate-pulse rounded-full bg-slate-100" />
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {Array.from({ length: 6 }).map((_, j) => (
                  <div key={j} className="h-12 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className={CARD}>
          <EmptyState
            icon={UserX}
            title={search ? 'No match' : 'No admins yet'}
            message={search ? 'No admin matches that search.' : 'No admins yet. Promote a user to admin to grant them access.'}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((admin) => {
            const isSuper = admin.role === 'SUPER_ADMIN';
            const draft = drafts[admin.id] ?? {};
            const changed = isSuper ? [] : changedPages(admin.access, draft, pages);
            const saving = savingId === admin.id;
            const isCollapsed = (openId === undefined ? visible[0]?.id : openId) !== admin.id;

            const granted = isSuper ? pages.length : pages.filter((p) => draft[p]).length;
            const writes = isSuper ? pages.length : pages.filter((p) => draft[p] === 'WRITE').length;

            return (
              <section
                key={admin.id}
                className={`overflow-hidden ${CARD} transition-colors ${changed.length ? '!border-warn ring-2 ring-warn/20' : ''}`}
              >
                {/* Admin header */}
                <div className="flex items-start gap-3 border-b border-tertiary-button px-5 py-4 sm:items-center">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-button text-xs font-bold text-peace">
                    {initials(admin.name)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-base font-extrabold text-foreground">{admin.name}</span>
                      {isSuper && <Badge tone="blue">Super Admin</Badge>}
                      {!admin.isActive && <Badge tone="slate">Inactive</Badge>}
                      {changed.length > 0 && <Badge tone="amber">{changed.length} unsaved</Badge>}
                    </div>
                    <p className="truncate text-xs text-inactive">{admin.email}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <span className="hidden text-xs font-semibold text-inactive sm:inline">
                      {granted} of {pages.length} sections
                      {writes > 0 && ` · ${writes} write`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenId(isCollapsed ? admin.id : null)}
                      aria-expanded={!isCollapsed}
                      aria-label={isCollapsed ? `Show sections for ${admin.name}` : `Hide sections for ${admin.name}`}
                      className="rounded-full p-1.5 text-inactive transition-colors hover:bg-primary-tint hover:text-links"
                    >
                      <ChevronDown
                        className={`h-5 w-5 transition-transform duration-200 ${isCollapsed ? '' : 'rotate-180'}`}
                        strokeWidth={1.75}
                      />
                    </button>
                  </div>
                </div>

                {!isCollapsed && (
                  <>
                    {isSuper ? (
                      <p className="px-5 py-6 text-sm text-inactive">
                        Super admins always have full access to every section. There is nothing to
                        configure here.
                      </p>
                    ) : (
                      <>
                        {/* Bulk actions - granting all ten one control at a time was 20 clicks. */}
                        <div className="flex flex-wrap items-center gap-2 border-b border-tertiary-button bg-background px-5 py-2.5">
                          <span className="mr-1 text-xs font-semibold text-inactive">Set all:</span>
                          <div className={SEGMENT_TRACK}>
                            {LEVELS.map((lvl) => (
                              <button
                                key={lvl.key}
                                type="button"
                                onClick={() => setAll(admin.id, lvl.key)}
                                className={`${SEGMENT_BTN} text-inactive hover:bg-peace hover:text-links`}
                              >
                                {lvl.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid gap-2 p-4 sm:grid-cols-2 sm:p-5">
                          {pages.map((page) => {
                            const meta = PAGE_META[page] ?? { label: page, hint: '' };
                            const level = levelOf(draft, page);
                            const isChanged = changed.includes(page);

                            return (
                              <div
                                key={page}
                                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                                  isChanged ? 'border-warn/40 bg-warn/10' : 'border-tertiary-button hover:border-links/30'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-bold text-foreground">{meta.label}</p>
                                  <p className="truncate text-xs text-inactive">
                                    {meta.sensitive && level === 'WRITE'
                                      ? 'Lets them change any admin’s access'
                                      : meta.hint}
                                  </p>
                                </div>
                                <LevelPicker
                                  label={meta.label}
                                  value={level}
                                  disabled={saving || savingAll}
                                  onChange={(next) => setLevel(admin.id, page, next)}
                                />
                              </div>
                            );
                          })}
                        </div>

                        {changed.length > 0 && (
                          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-tertiary-button bg-background px-5 py-3">
                            <span className="mr-auto text-xs font-semibold text-amber-700">
                              {changed.length} section{changed.length === 1 ? '' : 's'} changed
                            </span>
                            <button
                              type="button"
                              onClick={() => resetRow(admin)}
                              disabled={saving || savingAll}
                              className={`${BTN_GHOST} ${BTN_SM}`}
                            >
                              Discard
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSave(admin)}
                              disabled={saving || savingAll}
                              className={`${BTN_PRIMARY} ${BTN_SM}`}
                            >
                              {saving ? 'Saving…' : 'Save changes'}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Catches the case of editing several admins and forgetting to save the
          ones scrolled off screen. */}
      {dirtyAdmins.length > 1 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-tertiary-button bg-peace/95 px-4 py-3 shadow-[0_-4px_16px_rgba(14,34,56,0.06)] backdrop-blur-sm lg:left-[var(--sidebar-w,17rem)]">
          <div className="mx-auto flex max-w-7xl items-center gap-3">
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground sm:text-sm">
              {dirtyAdmins.length} admins have unsaved changes
            </span>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={savingAll}
              className={`${BTN_PRIMARY} shrink-0`}
            >
              {savingAll ? 'Saving…' : 'Save all'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
