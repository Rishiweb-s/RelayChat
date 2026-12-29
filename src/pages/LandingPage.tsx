import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCheck, Lock, Radio, Database } from '../components/Icons';
import { PublicHeader } from '../components/PublicHeader';
import { useAuth } from '../context/AuthContext';

const HERO_IMAGE = '/src/assets/images/hero_relaychat_workspace_1798448535023.jpg';

const CAPABILITIES = [
  {
    num: '01',
    title: 'Instant private messaging',
    body: 'Direct one-to-one threads powered by Socket.io so messages arrive immediately across open tabs and devices without refreshing.',
  },
  {
    num: '02',
    title: 'Durable message history',
    body: 'Every message is committed to normalized PostgreSQL tables before confirmation, ordered reliably with keyset cursor pagination.',
  },
  {
    num: '03',
    title: 'Verified multi-device presence',
    body: 'Connections are tracked per user session so closing one browser tab never falsely marks an active user offline.',
  },
  {
    num: '04',
    title: 'Duplicate-safe delivery & receipts',
    body: 'Client-generated idempotency keys prevent duplicate sends during retries, while separate receipts track persistence, delivery, and read state.',
  },
];

const LIFECYCLE_STEPS = [
  {
    step: '01. Sending',
    summary: 'Appears immediately in your thread with a unique client message ID while waiting for confirmation.',
  },
  {
    step: '02. Sent',
    summary: 'Confirmed only after PostgreSQL commits the message transaction and updates the thread preview.',
  },
  {
    step: '03. Delivered',
    summary: 'Recorded when an active recipient connection receives the event or synchronizes after reconnecting.',
  },
  {
    step: '04. Read',
    summary: 'Updated when the recipient opens the conversation and acknowledges the visible message.',
  },
];

const SECURITY_POINTS = [
  {
    icon: Lock,
    title: 'Verified identity tokens',
    detail: 'Short-lived identity tokens are requested on demand and verified cryptographically on the server, never saved in browser storage.',
  },
  {
    icon: Database,
    title: 'Database-level membership',
    detail: 'Composite foreign keys block non-participants from writing messages or read receipts directly inside PostgreSQL.',
  },
  {
    icon: Radio,
    title: 'Isolated real-time rooms',
    detail: 'Socket connections are authenticated before joining any room, and every payload is validated against strict schemas.',
  },
  {
    icon: CheckCheck,
    title: 'Privacy-safe logging',
    detail: 'Server logs automatically redact tokens, credentials, and private message content.',
  },
];

export function LandingPage() {
  const { user } = useAuth();
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900">
      <PublicHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto grid max-w-6xl items-stretch gap-10 px-5 py-14 sm:px-8 lg:grid-cols-12 lg:gap-12 lg:py-20">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-sm font-medium text-slate-500">
                Real-time one-to-one messaging
              </p>
              <h1
                className="font-display mt-3 text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.08] font-bold tracking-tight text-slate-950"
                style={{ textWrap: 'balance' }}
              >
                Direct conversations built for reliability.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
                RelayChat pairs Socket.io real-time delivery with normalized PostgreSQL
                persistence, server-verified authentication, and explicit delivery receipts
                across desktop and mobile sessions.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  to={user ? '/app' : '/register'}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium whitespace-nowrap text-slate-950 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-700 focus-visible:ring-offset-2"
                >
                  {user ? 'Open messages' : 'Create account'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/blueprint"
                  className="inline-flex min-h-11 shrink-0 items-center justify-center text-sm font-medium whitespace-nowrap text-slate-700 underline-offset-4 hover:text-slate-950 hover:underline"
                >
                  Read architecture specification
                </Link>
              </div>
              <p className="mt-8 text-xs text-slate-500">
                Socket.io real-time layer · PostgreSQL persistence · Drizzle ORM
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[260px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:min-h-[340px]">
                {!heroImgFailed ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Minimalist modern desk with laptop overlooking daylight windows"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[260px] flex-col items-center justify-center bg-slate-100 p-8 text-center">
                    <Radio className="h-8 w-8 text-slate-400" aria-hidden="true" />
                    <p className="mt-3 text-sm font-medium text-slate-600">
                      RelayChat private workspace
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section id="capabilities" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              Engineered for predictable messaging
            </h2>
            <p className="mt-2.5 text-base leading-relaxed text-slate-600">
              Clean separation between the live WebSocket transport, server authorization,
              and durable relational storage.
            </p>
          </div>

          <div className="mt-10 grid gap-x-10 gap-y-8 border-t border-slate-200 pt-8 md:grid-cols-2">
            {CAPABILITIES.map((item) => (
              <article key={item.num} className="border-b border-slate-200 pb-8">
                <p className="font-mono text-xs font-medium text-slate-400 tabular-nums">
                  {item.num}
                </p>
                <h3 className="font-display mt-3 text-lg font-semibold text-slate-950">
                  {item.title}
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
                  {item.body}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Delivery lifecycle */}
        <section id="lifecycle" className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                Four unambiguous message states
              </h2>
              <p className="mt-2.5 text-base leading-relaxed text-slate-600">
                Server acknowledgement is never confused with recipient delivery or reading.
              </p>
            </div>

            <div className="mt-10 grid gap-8 border-t border-slate-200 pt-8 sm:grid-cols-2 lg:grid-cols-4">
              {LIFECYCLE_STEPS.map((item) => (
                <div key={item.step}>
                  <h3 className="font-display text-sm font-semibold text-slate-950">
                    {item.step}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {item.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Security */}
        <section id="security" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                Authorization enforced at every layer
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Frontend state never governs access. Conversation membership, identity
                verification, and data validation are enforced by the server and database.
              </p>
            </div>
            <div className="grid gap-6 sm:grid-cols-2 lg:col-span-8">
              {SECURITY_POINTS.map(({ icon: Icon, title, detail }) => (
                <div key={title} className="space-y-2 border-t border-slate-200 pt-5">
                  <Icon className="h-4 w-4 text-slate-700" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold text-slate-950">
                    {title}
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-600">{detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p className="font-display text-sm font-semibold text-slate-900">RelayChat</p>
          <div className="flex flex-wrap items-center gap-6 text-sm text-slate-600">
            <Link to="/login" className="hover:text-slate-950">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-slate-950">
              Register
            </Link>
            <Link to="/blueprint" className="hover:text-slate-950">
              Architecture
            </Link>
          </div>
          <p className="text-xs text-slate-500">
            Private real-time messaging platform
          </p>
        </div>
      </footer>
    </div>
  );
}
