import { useState } from 'react';
import { useApp } from '../lib/store.jsx';

export default function Login() {
  const { login, auth } = useApp();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await login(u, p); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }

  return (
    <div className="min-h-full grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between bg-ink text-white p-12">
        <div className="font-serif text-2xl tracking-wide">VITA NOSTRA</div>
        <div>
          <p className="text-3xl font-semibold leading-tight max-w-md">Supply chain control for every Vita Nostra store.</p>
          <p className="text-neutral-400 mt-3 max-w-md text-sm">Quotations and the 30% COGS rule, out-of-stock cases, listing changes, supplier photo QC, shipments, tasks, and a full audit trail.</p>
        </div>
        <p className="text-xs text-neutral-500">Maison Vance · Lily Rose · Blanc Project</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <div className="lg:hidden font-serif text-xl tracking-wide mb-6">VITA NOSTRA</div>
          <div><h1 className="text-xl font-semibold">Sign in</h1><p className="text-sm text-ink-2">Supply Chain Management Dashboard</p></div>
          {err && <p className="text-sm text-red-700 bg-red-50 ring-1 ring-red-200 rounded-lg px-3 py-2">{err}</p>}
          <label className="block"><span className="label">Username</span><input className="input" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} autoFocus /></label>
          <label className="block"><span className="label">Password</span><input className="input" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></label>
          <button className="btn-primary w-full h-10" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          {auth.demoLogins?.length > 0 && (
            <div className="rounded-lg bg-amber-50 ring-1 ring-amber-200 p-3 text-xs text-amber-900">
              <p className="font-semibold mb-1">Demo accounts{auth.demoPasswordHint ? <> · password <code className="font-mono">{auth.demoPasswordHint}</code></> : ''}</p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {auth.demoLogins.map((d) => (
                  <button type="button" key={d.username} className="rounded-md bg-white ring-1 ring-amber-300 px-2 py-1 hover:bg-amber-100" onClick={() => { setU(d.username); if (auth.demoPasswordHint) setP(auth.demoPasswordHint); }}>
                    {d.username} <span className="text-amber-700">({d.role})</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-amber-800">Deactivate these accounts before using real data.</p>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
