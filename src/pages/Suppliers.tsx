import { useCallback, useEffect, useState } from 'react';
import { Building2, Hotel, Plane, PlugZap, Power, ShieldCheck } from 'lucide-react';
import { Alert, Badge, PageHeader, Panel, Spinner } from '../components/ui';
import Switch from '../components/Switch';
import { useAccess } from '../hooks/useAccess';
import { api, type Supplier, type SupplierProduct, type SupplierSwitchRow } from '../lib/api';

const PRODUCTS: Array<{ key: SupplierProduct; label: string; icon: typeof Plane }> = [
  { key: 'FLIGHTS', label: 'Flights', icon: Plane },
  { key: 'HOTELS', label: 'Hotels', icon: Hotel },
  { key: 'INSURANCE', label: 'Travel insurance', icon: ShieldCheck },
];

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';

/**
 * Supplier switches: turn any supplier off for any product. Off means its
 * fares stop appearing in new searches and checkout refuses fares it priced;
 * bookings already paid still finish. Customers never see supplier names -
 * when every supplier of a product is off they read "temporarily unavailable".
 */
export default function Suppliers() {
  const { canWrite } = useAccess();
  const writable = canWrite('SUPPLIERS');
  const [rows, setRows] = useState<SupplierSwitchRow[] | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await api.getSuppliers());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load suppliers.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (row: SupplierSwitchRow, enabled: boolean) => {
    const key = `${row.supplier}:${row.service}`;
    const product = PRODUCTS.find((p) => p.key === row.service)?.label ?? row.service;
    const others = (rows ?? []).filter((r) => r.service === row.service && r.supplier !== row.supplier && r.enabled && r.configured);
    if (!enabled && !others.length && !window.confirm(`${row.label} is the only active supplier for ${product.toLowerCase()}. Turning it off makes ${product.toLowerCase()} unavailable on the site. Continue?`)) {
      return;
    }
    setBusy(key);
    setError('');
    setSaved('');
    try {
      setRows(await api.updateSupplier(row.supplier as Supplier, row.service, enabled));
      setSaved(`${row.label} ${enabled ? 'switched on' : 'switched off'} for ${product.toLowerCase()}. Takes effect within 10 seconds.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(null);
    }
  };

  const activeCount = (service: SupplierProduct) =>
    (rows ?? []).filter((r) => r.service === service && r.enabled && r.configured).length;

  return (
    <div>
      <PageHeader
        eyebrow="Business"
        section="Suppliers"
        title="Suppliers"
        subtitle="Choose which suppliers serve each product. Search results from every active supplier are merged; customers never see who supplies a fare."
        note={writable ? undefined : 'You have read-only access'}
      />

      <div className="space-y-4">
        {error && <Alert tone="error" onClose={() => setError('')}>{error}</Alert>}
        {saved && <Alert tone="success" onClose={() => setSaved('')}>{saved}</Alert>}

        {!rows && !error && <Spinner label="Loading suppliers…" />}

        {rows &&
          PRODUCTS.map(({ key, label, icon: Icon }) => {
            const list = rows.filter((r) => r.service === key);
            if (!list.length) return null;
            const active = activeCount(key);
            return (
              <Panel
                key={key}
                title={
                  <span className="inline-flex items-center gap-2">
                    <Icon className="h-5 w-5 text-links" aria-hidden="true" />
                    {label}
                  </span>
                }
                aside={
                  active ? (
                    <Badge tone="green" dot>{active} active</Badge>
                  ) : (
                    <Badge tone="red" dot>Unavailable on the site</Badge>
                  )
                }
                flush
              >
                <ul className="divide-y divide-tertiary-button">
                  {list.map((row) => {
                    const key2 = `${row.supplier}:${row.service}`;
                    return (
                      <li key={key2} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-tint text-links">
                            <Building2 className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="font-bold text-foreground">{row.label}</p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-inactive">
                              {row.configured ? (
                                <Badge tone="blue"><PlugZap className="h-3 w-3" aria-hidden="true" /> Connected</Badge>
                              ) : (
                                <Badge tone="amber"><Power className="h-3 w-3" aria-hidden="true" /> Not configured on the server</Badge>
                              )}
                              {row.updatedAt && (
                                <span>
                                  Changed {fmt(row.updatedAt)}
                                  {row.updatedByEmail ? ` by ${row.updatedByEmail}` : ''}
                                </span>
                              )}
                            </p>
                          </div>
                        </div>
                        <Switch
                          checked={row.enabled}
                          onChange={(next) => void toggle(row, next)}
                          label={`${row.label} for ${label.toLowerCase()}`}
                          disabled={!writable || busy === key2}
                          title={!writable ? 'Read-only access' : undefined}
                        />
                      </li>
                    );
                  })}
                </ul>
              </Panel>
            );
          })}
      </div>
    </div>
  );
}
