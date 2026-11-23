import { useEffect, useState } from 'react';
import { UserPlus, ShieldCheck } from 'lucide-react';
import { ROLES, ROLE_LABELS } from '@shared/schema.js';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { fmtDateTime } from '../lib/format.js';
import { Badge, DemoPill, Modal } from '../components/ui.jsx';

const ROLE_TONE = { viewer: 'gray', editor: 'blue', manager: 'purple', admin: 'amber' };

export default function Users() {
  const { user: me, toast, reload } = useApp();
  const [users, setUsers] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [err, setErr] = useState(null);

  const load = () => api.get('/api/users').then(setUsers).catch((e) => toast(e.message, 'red'));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openNew = () => { setEditing('new'); setForm({ username: '', display_name: '', role: 'editor', password: '' }); setErr(null); };
  const openEdit = (u) => { setEditing(u); setForm({ display_name: u.display_name, role: u.role, active: u.active, password: '' }); setErr(null); };

  async function save() {
    setErr(null);
    try {
      if (editing === 'new') await api.post('/api/users', form);
      else {
        const body = { display_name: form.display_name, role: form.role, active: form.active };
        if (form.password) body.password = form.password;
        await api.patch(`/api/users/${editing.id}`, body);
      }
      toast('User saved'); setEditing(null); load();
    } catch (e) { setErr(e.message); }
  }

  async function archiveDemo() {
    if (!window.confirm('Archive all demo records? They stay available in each module\'s Archive view and in the activity log.')) return;
    try { const r = await api.post('/api/admin/archive-demo'); toast(`Archived ${r.archived} demo records`); reload(); } catch (e) { toast(e.message, 'red'); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Users & access</h1>
          <p className="text-sm text-ink-2 mt-0.5">Only authorised roles can change data. Every change is logged.</p>
        </div>
        <button className="btn-primary" onClick={openNew}><UserPlus size={16} /> Add user</button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {ROLES.map((r) => (
          <div key={r} className="card p-3"><Badge tone={ROLE_TONE[r]}>{r}</Badge><p className="text-xs text-ink-2 mt-2">{ROLE_LABELS[r].split(': ')[1]}</p></div>
        ))}
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead className="bg-neutral-50/70 border-b border-line"><tr><th className="th">User</th><th className="th">Role</th><th className="th">Status</th><th className="th">Created</th><th className="th">Last updated</th><th className="th" /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-line last:border-0">
                <td className="td"><div className="font-medium flex items-center gap-1.5">{u.display_name} {u.is_demo && <DemoPill />}</div><div className="text-xs text-ink-3">@{u.username}</div></td>
                <td className="td"><Badge tone={ROLE_TONE[u.role]}>{u.role}</Badge></td>
                <td className="td">{u.active ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Deactivated</Badge>}</td>
                <td className="td text-xs text-ink-2">{fmtDateTime(u.created_at)}<br />by {u.created_by}</td>
                <td className="td text-xs text-ink-2">{fmtDateTime(u.updated_at)}<br />by {u.updated_by}</td>
                <td className="td text-right"><button className="btn-ghost h-8" onClick={() => openEdit(u)}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="card p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div>
          <h2 className="font-semibold text-sm flex items-center gap-1.5"><ShieldCheck size={16} /> Going live checklist</h2>
          <p className="text-xs text-ink-2 mt-1">1. Create real accounts. 2. Deactivate the demo accounts. 3. Archive the demo records. Archived records stay in history.</p>
        </div>
        <button className="btn-danger" onClick={archiveDemo}>Archive all demo records</button>
      </section>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add user' : `Edit ${editing?.username}`}
        footer={<><button className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></>}>
        <div className="space-y-3">
          {err && <p className="text-sm text-red-700">{err}</p>}
          {editing === 'new' && <label className="block"><span className="label">Username</span><input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>}
          <label className="block"><span className="label">Display name</span><input className="input" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} /></label>
          <label className="block"><span className="label">Role</span>
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} disabled={editing?.id === me.id}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </label>
          <label className="block"><span className="label">{editing === 'new' ? 'Password (min. 8 characters)' : 'Reset password (leave empty to keep)'}</span><input type="password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" /></label>
          {editing !== 'new' && editing?.id !== me.id && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-neutral-900" checked={!!form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Account active</label>
          )}
        </div>
      </Modal>
    </div>
  );
}
