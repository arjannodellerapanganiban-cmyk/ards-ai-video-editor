import { useState } from 'react';
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, Download } from 'lucide-react';
import { ENTITIES } from '@shared/schema.js';
import { api, download } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Modal } from './ui.jsx';

export default function ImportDialog({ entity, open, onClose }) {
  const def = ENTITIES[entity];
  const { reload, toast } = useApp();
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const reset = () => { setFile(null); setRows(null); setPreview(null); setError(null); };
  const close = () => { reset(); onClose(); };

  async function pick(f) {
    reset();
    if (!f) return;
    setFile(f); setBusy(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      // Prefer a sheet named like the module, else the first sheet.
      const name = wb.SheetNames.find((n) => n.toLowerCase().includes(def.short.toLowerCase())) || wb.SheetNames[0];
      const data = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '', raw: true });
      const clean = data.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])));
      setRows(clean);
      setPreview(await api.post(`/api/records/${entity}/import`, { rows: clean, dryRun: true, fileName: f.name }));
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function confirm() {
    setBusy(true);
    try {
      const r = await api.post(`/api/records/${entity}/import`, { rows, fileName: file.name });
      toast(`Imported ${r.created} record${r.created === 1 ? '' : 's'}${r.errors.length ? ` · ${r.errors.length} rows skipped due to errors` : ''}`);
      await reload();
      close();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={close} title={`Import ${def.short}`} wide
      footer={<>
        <button className="btn-secondary" onClick={close}>Cancel</button>
        <button className="btn-primary" disabled={!preview || !preview.valid || busy} onClick={confirm}>{busy ? 'Working…' : preview ? `Import ${preview.valid} valid row${preview.valid === 1 ? '' : 's'}` : 'Import'}</button>
      </>}>
      <div className="space-y-4 text-sm">
        <p className="text-ink-2">Upload a <strong>.xlsx</strong>, <strong>.xls</strong> or <strong>.csv</strong> file. Columns are matched by field name (e.g. “Supplier”, “Quoted cost”). Rows are validated against the same rules as manual entry, and each imported record is written to the activity log.</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" onClick={() => download(`/api/export/${entity}?template=1&format=xlsx`)}><Download size={15} /> Download template (.xlsx)</button>
          <button className="btn-secondary" onClick={() => download(`/api/export/${entity}?template=1&format=csv`)}><Download size={15} /> Template (.csv)</button>
        </div>
        <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line hover:border-ink-3 p-8 cursor-pointer text-center">
          {file ? <FileSpreadsheet size={26} className="text-ink-2" /> : <Upload size={26} className="text-ink-3" />}
          <span className="font-medium">{file ? file.name : 'Choose a file'}</span>
          <span className="text-xs text-ink-3">Max 5,000 rows</span>
          <input type="file" className="sr-only" accept=".xlsx,.xls,.csv" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        {busy && !preview && <p className="text-ink-3">Reading and validating…</p>}
        {error && <p className="text-red-700 flex items-center gap-1.5"><AlertTriangle size={15} /> {error}</p>}
        {preview && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-neutral-50 p-3"><div className="text-xl font-semibold tabular">{preview.total}</div><div className="text-xs text-ink-3">rows in file</div></div>
              <div className="rounded-lg bg-emerald-50 p-3"><div className="text-xl font-semibold tabular text-emerald-800">{preview.valid}</div><div className="text-xs text-ink-3">valid</div></div>
              <div className="rounded-lg bg-red-50 p-3"><div className="text-xl font-semibold tabular text-red-800">{preview.errors.length}</div><div className="text-xs text-ink-3">with errors</div></div>
            </div>
            {preview.format && <p className="text-xs rounded-lg bg-brand-50 text-brand-900 px-3 py-2">Recognised a <strong>{preview.format}</strong>. Supplier is set to USAdrop, and customer details are ignored.{preview.duplicatesSkipped > 0 && ` ${preview.duplicatesSkipped} lines already in the tracker were skipped.`}{preview.blankSkipped > 0 && ` ${preview.blankSkipped} empty lines were skipped.`}</p>}
            <p className="text-xs text-ink-2"><CheckCircle2 size={13} className="inline -mt-0.5 text-emerald-700" /> Matched columns: {preview.matchedColumns.join(', ') || 'none'}</p>
            {preview.unmatchedColumns.length > 0 && <p className="text-xs text-ink-3">Ignored columns: {preview.unmatchedColumns.join(', ')}</p>}
            {preview.errors.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-lg ring-1 ring-red-200">
                <table className="w-full text-xs">
                  <thead className="bg-red-50 sticky top-0"><tr><th className="text-left px-3 py-1.5">Row</th><th className="text-left px-3 py-1.5">Problem</th></tr></thead>
                  <tbody>{preview.errors.map((e) => <tr key={e.row} className="border-t border-red-100"><td className="px-3 py-1.5 tabular">{e.row}</td><td className="px-3 py-1.5">{e.error}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
