import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  FileCode2,
  Layers,
  Lock,
  Radio,
  Route,
  ShieldAlert,
} from '../components/Icons';
import {
  API_GROUPS,
  COLLECTIONS,
  DELIVERY_STATES,
  KNOWN_LIMITATIONS,
  ROADMAP_PHASES,
  SECURITY_CONTROLS,
  SOCKET_EVENTS,
  SYSTEM_LAYERS,
} from '../data/phase1Blueprint';

type TabId =
  | 'architecture'
  | 'database'
  | 'api'
  | 'sockets'
  | 'security'
  | 'roadmap';

const TABS: { id: TabId; label: string; icon: typeof Layers }[] = [
  { id: 'architecture', label: 'Architecture', icon: Layers },
  { id: 'database', label: 'Database', icon: Database },
  { id: 'api', label: 'REST API', icon: FileCode2 },
  { id: 'sockets', label: 'Socket Events', icon: Radio },
  { id: 'security', label: 'Security', icon: Lock },
  { id: 'roadmap', label: 'Roadmap', icon: Route },
];

const METHOD_STYLES: Record<string, string> = {
  GET: 'bg-sky-50 text-sky-800 border-sky-200',
  POST: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PATCH: 'bg-amber-50 text-amber-800 border-amber-200',
  DELETE: 'bg-rose-50 text-rose-800 border-rose-200',
};

export function BlueprintPage() {
  const [activeTab, setActiveTab] = useState<TabId>('architecture');

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-6 sm:flex-row sm:items-end sm:justify-between sm:px-8">
          <div>
            <Link
              to="/"
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to RelayChat
            </Link>
            <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Phase 1 Artifact · Architecture Blueprint
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              RelayChat Engineering Specification
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
              Full-stack real-time messaging architecture, normalized PostgreSQL schemas, REST
              API contracts, Socket.io protocol, and security model. Specification
              documents are saved in <code className="font-mono text-xs text-slate-800">/docs/*.md</code>.
            </p>
          </div>
          <div className="inline-flex shrink-0 items-center gap-2 self-start rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 sm:self-auto">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Phase 1 Approved
          </div>
        </div>

        <nav
          aria-label="Architecture sections"
          className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-5 sm:px-8"
        >
          {TABS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-inset ${
                  isActive
                    ? 'border-slate-900 text-slate-950'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        {activeTab === 'architecture' && (
          <div className="space-y-8">
            <section>
              <h2 className="text-base font-semibold text-slate-900">
                Layered System Architecture
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Strict separation across routes, middleware, controllers, services,
                repositories, and Drizzle ORM schema on a single HTTP + WebSocket port (:3000).
              </p>
              <div className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
                {SYSTEM_LAYERS.map((item, idx) => (
                  <div
                    key={item.layer}
                    className="grid gap-2 p-4 sm:grid-cols-12 sm:items-start sm:gap-4"
                  >
                    <div className="flex items-center gap-2.5 sm:col-span-3">
                      <span className="font-mono text-xs text-slate-400">
                        0{idx + 1}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {item.layer}
                      </span>
                    </div>
                    <div className="sm:col-span-4">
                      <p className="font-mono text-xs leading-relaxed text-slate-700">
                        {item.stack}
                      </p>
                    </div>
                    <p className="text-sm text-slate-600 sm:col-span-5">
                      {item.role}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h2 className="text-base font-semibold text-slate-900">
                Message Delivery Lifecycle
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Server persistence confirmation is strictly separated from recipient delivery and read acknowledgement.
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {DELIVERY_STATES.map((step, idx) => (
                  <article
                    key={step.state}
                    className="flex flex-col rounded-lg border border-slate-200 bg-white p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {idx + 1}. {step.state}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-500">
                      {step.badge}
                    </p>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                      {step.detail}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'database' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                PostgreSQL Tables, Constraints &amp; Indexes
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Six normalized relational tables enforced with composite foreign keys, CHECK constraints, unique idempotency keys, and O(limit) keyset cursor indexes.
              </p>
            </div>
            {COLLECTIONS.map((col) => (
              <section
                key={col.name}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                <div className="flex flex-col justify-between gap-1 border-b border-slate-200 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="font-mono text-sm font-semibold text-slate-950">
                      {col.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600">{col.purpose}</p>
                  </div>
                  <span className="font-mono text-xs text-slate-400">
                    {col.docRef}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-xs font-medium text-slate-500 uppercase">
                        <th className="px-5 py-2.5">Field</th>
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5">Constraints</th>
                        <th className="px-5 py-2.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {col.fields.map((f) => (
                        <tr key={f.name}>
                          <td className="whitespace-nowrap px-5 py-2.5 font-mono text-xs font-medium text-slate-900">
                            {f.name}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-slate-600">
                            {f.type}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-600">
                            {f.constraints}
                          </td>
                          <td className="px-5 py-2.5 text-xs text-slate-600">
                            {f.notes}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-slate-200 bg-slate-50 px-5 py-3">
                  <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Indexes
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {col.indexes.map((idx) => (
                      <li
                        key={idx.spec}
                        className="flex flex-col gap-0.5 text-xs sm:flex-row sm:items-baseline sm:gap-2"
                      >
                        <code className="font-mono font-medium text-slate-900">
                          {idx.spec}
                        </code>
                        <span className="font-medium text-slate-500">
                          [{idx.kind}]
                        </span>
                        <span className="text-slate-600">: {idx.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            ))}
          </div>
        )}

        {activeTab === 'api' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                REST API Endpoint Contract
              </h2>
            </div>
            {API_GROUPS.map((group) => (
              <section
                key={group.group}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
                  <h3 className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                    {group.group}
                  </h3>
                </div>
                <div className="divide-y divide-slate-100">
                  {group.endpoints.map((ep) => (
                    <div
                      key={`${ep.method}-${ep.path}`}
                      className="grid gap-2 px-5 py-3 sm:grid-cols-12 sm:items-center sm:gap-3"
                    >
                      <div className="flex items-center gap-2.5 sm:col-span-5">
                        <span
                          className={`inline-flex w-16 shrink-0 justify-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                            METHOD_STYLES[ep.method]
                          }`}
                        >
                          {ep.method}
                        </span>
                        <code className="truncate font-mono text-xs font-medium text-slate-900">
                          {ep.path}
                        </code>
                      </div>
                      <div className="flex gap-3 text-xs text-slate-500 sm:col-span-2">
                        <span>{ep.auth}</span>
                        <span className="text-slate-300">·</span>
                        <span>{ep.limit}</span>
                      </div>
                      <p className="text-xs text-slate-600 sm:col-span-5">
                        {ep.description}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        {activeTab === 'sockets' && (
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                    <th className="px-5 py-3">Direction</th>
                    <th className="px-4 py-3">Event</th>
                    <th className="px-4 py-3">Payload</th>
                    <th className="px-4 py-3">Limit</th>
                    <th className="px-5 py-3">Server Behavior</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {SOCKET_EVENTS.map((ev) => (
                    <tr key={`${ev.direction}-${ev.event}`}>
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-[11px] font-medium text-slate-600">
                        {ev.direction}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                        {ev.event}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">
                        {ev.payload}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {ev.rateLimit ?? 'None'}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">
                        {ev.detail}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              {SECURITY_CONTROLS.map((item) => (
                <article
                  key={item.area}
                  className="rounded-lg border border-slate-200 bg-white p-4"
                >
                  <h3 className="text-sm font-semibold text-slate-900">
                    {item.area}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {item.control}
                  </p>
                </article>
              ))}
            </div>
            <section className="rounded-lg border border-amber-200 bg-amber-50 p-5">
              <div className="flex items-center gap-2 text-amber-900">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <h3 className="text-sm font-semibold">
                  Known Limitations &amp; Remaining Risks
                </h3>
              </div>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-amber-950">
                {KNOWN_LIMITATIONS.map((risk) => (
                  <li key={risk}>{risk}</li>
                ))}
              </ul>
            </section>
          </div>
        )}

        {activeTab === 'roadmap' && (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
            {ROADMAP_PHASES.map((item) => (
              <div
                key={item.phase}
                className="grid gap-2 px-5 py-4 sm:grid-cols-12 sm:items-center sm:gap-4"
              >
                <div className="flex items-center gap-3 sm:col-span-3">
                  <span className="font-mono text-xs text-slate-400">
                    P{item.phase}
                  </span>
                  <span className="text-sm font-semibold text-slate-900">
                    {item.title}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span
                    className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium ${
                      item.status === 'completed'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : item.status === 'next'
                          ? 'border-sky-200 bg-sky-50 text-sky-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {item.status === 'completed'
                      ? 'Done'
                      : item.status === 'next'
                        ? 'Next'
                        : 'Planned'}
                  </span>
                </div>
                <p className="text-sm text-slate-600 sm:col-span-5">
                  {item.summary}
                </p>
                <p className="text-xs text-slate-500 sm:col-span-2 sm:text-right">
                  {item.exitGate}
                </p>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
