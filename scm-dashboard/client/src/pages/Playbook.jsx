import { Fragment, useState } from 'react';
import { Copy, Check, BookOpen } from 'lucide-react';
import { COGS_LIMIT_PCT } from '@shared/schema.js';

// Content transcribed from the "Vita Nostra Supply Chain SOP and Templates" workbook.
const RULES = [
  `COGS target: maximum ${COGS_LIMIT_PCT}% of gross revenue after discounts. If a quote is above target, first ask Christina to negotiate a better cost; if it cannot be reduced, raise the Shopify selling price so the order returns to target.`,
  'Do not approve a quote unless the product/model, color, size, material, and quoted cost have been checked.',
  'Product materials must match the website description. If the website says merino wool, the product label must say merino wool.',
  'For products that cannot be sourced, tag the Shopify product NOTAVAILABLE and have Crisan ask the customer whether they want an alternative.',
  'Customer outreach about orders is handled by Crisan. The Supply Chain Manager gives Crisan accurate facts, available alternatives, and expected timing.',
  'The role guide does not define a formal quote response-time SLA. Agree a practical target with Bas, Tijn and Christina before treating a quote as overdue.',
];

const TEMPLATES = [
  { title: 'Quote follow-up · initial', body: 'Hi Christina, could you please share an update on the quote for [product / SKU] under order [order number]? Please confirm the exact model, color, size, material, availability, and total cost, and include clear product photos and a photo of the material label where available. We want to move the order forward quickly while making sure the product matches the listing and stays within the 30% COGS target. Thank you!' },
  { title: 'Quote needs correction', body: 'Thanks for sending the quote. Before we can approve it, could you please confirm/correct [missing or mismatched detail]? The current quote is [above the 30% COGS target / missing product details / missing clear photos]. Could you check whether the supplier can provide the correct version or a better cost? We can approve once the product details and cost meet the requirements.' },
  { title: 'Photo request to supplier', body: 'Hello, please provide clear photos of the actual product for [product / SKU]. We need:\n1. A full photo of the item;\n2. A clear photo of the exact model/color/variant;\n3. Close-up photos showing the material and product details;\n4. A photo of the material label, with the material wording readable; and\n5. Photos that clearly show whether the product has any logo.\n\nPlease make sure the photos show the item that will actually be shipped. Thank you.' },
  { title: 'Out-of-stock handoff to customer support', body: "Order: [order number]\nProduct/variant: [product and variant]\nIssue: Christina's team confirmed this item cannot currently be sourced.\nAlternative(s): [list any verified alternatives, or write “None confirmed”]\nExpected timing: [only provide a timeframe if confirmed]\nRequested action: Please contact the customer to ask whether they would like an alternative. If they decline, follow the cancellation process." },
];

const ENFORCED = [
  ['Quotations', `Approval is blocked when COGS > ${COGS_LIMIT_PCT}% after discount or when product details are not confirmed complete. Only managers/admins can approve or reject. The minimum selling price that brings COGS back to ${COGS_LIMIT_PCT}% is shown.`],
  ['Photo QC', 'Approval requires photos received, material and appearance matching the listing, and logo check “No logo”.'],
  ['Listings', 'A listing change can only be marked Completed when the full 9-point pre-publish checklist is ticked.'],
  ['Out of stock', 'The 6 SOP steps are tracked with the time each step was ticked. The case closes when the outcome is known and the listing is verified.'],
  ['All modules', 'Business dates are stamped automatically on status changes and locked afterwards. Records are archived, never deleted.'],
];

function CopyBtn({ text }) {
  const [ok, setOk] = useState(false);
  return (
    <button className="btn-ghost h-8 text-xs" onClick={() => { navigator.clipboard?.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }}>
      {ok ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
    </button>
  );
}

export default function Playbook() {
  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight flex items-center gap-2"><BookOpen size={22} /> SOP playbook</h1>
        <p className="text-sm text-ink-2 mt-0.5">Operating rules and message templates from the Supply Chain SOP workbook.</p>
      </div>
      <section className="card p-5">
        <h2 className="font-semibold mb-3">Operating rules</h2>
        <ul className="space-y-2.5 text-sm">{RULES.map((r) => <li key={r} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 rounded-full bg-ink shrink-0" />{r}</li>)}</ul>
      </section>
      <section className="card p-5">
        <h2 className="font-semibold mb-3">How the dashboard enforces them</h2>
        <dl className="grid sm:grid-cols-[140px_1fr] gap-x-4 gap-y-2 text-sm">{ENFORCED.map(([k, v]) => <Fragment key={k}><dt className="font-medium">{k}</dt><dd className="text-ink-2">{v}</dd></Fragment>)}</dl>
      </section>
      <div className="grid md:grid-cols-2 gap-4">
        {TEMPLATES.map((t) => (
          <section key={t.title} className="card p-4">
            <div className="flex items-center justify-between mb-2"><h3 className="font-semibold text-sm">{t.title}</h3><CopyBtn text={t.body} /></div>
            <p className="text-sm text-ink-2 whitespace-pre-line">{t.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
