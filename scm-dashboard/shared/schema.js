// Shared module definitions used by both the API server and the web client.
// Structure follows the "Vita Nostra Supply Chain SOP and Templates" workbook
// (Out of Stock, Listing Change SOP, Quote Follow-up, Supplier Photo Workflow tabs).
//
// Field types: text | textarea | number | currency | percent | select | datetime | checklist
// Business dates (businessDate: true) are write-once: once set they are locked and
// can only be corrected by an admin. Every correction is written to the audit log.

export const COGS_LIMIT_PCT = 30; // Max COGS as % of gross revenue after discounts (workbook operating rule).
export const CURRENCY = 'EUR';

// Store names as listed in the workbook ("Start Here" / "Out of Stock" tabs).
export const STORES = ['Maison Vance', 'Lily Rose', 'Blanc Project'];

const opt = (value, tone = 'gray') => ({ value, tone });
const yesNo = (def = 'No') => ({ type: 'select', default: def, options: [opt('No', 'gray'), opt('Yes', 'green')] });

export const ROLES = ['viewer', 'editor', 'manager', 'admin'];
export const ROLE_LABELS = {
  viewer: 'Viewer: read only',
  editor: 'Editor: add & edit records',
  manager: 'Manager: edit + approve/reject quotes & photos',
  admin: 'Admin: full control, archive, users, date corrections',
};

export const can = (user, action) => {
  if (!user) return false;
  const rank = ROLES.indexOf(user.role);
  switch (action) {
    case 'read': return rank >= 0;
    case 'create':
    case 'update':
    case 'import': return rank >= 1;
    case 'approve': return rank >= 2;
    case 'archive':
    case 'restore':
    case 'correct_date':
    case 'manage_users':
    case 'clear_demo': return rank >= 3;
    default: return false;
  }
};

const storeField = { key: 'store', label: 'Store', type: 'select', options: [...STORES.map((s) => opt(s, 'gray')), opt('Other', 'gray')] };

export const ENTITIES = {
  quotations: {
    label: 'Supplier Quotations',
    short: 'Quotations',
    singular: 'Quotation',
    icon: 'FileText',
    description: 'Daily quote tracker. Approve only when product details are confirmed and COGS is at or below 30% after discounts.',
    titleField: 'product_name',
    primaryDate: 'date_requested',
    statusField: 'approval_status',
    searchFields: ['supplier', 'product_name', 'sku', 'order_number', 'variant', 'notes', 'owner'],
    filterFields: ['approval_status', 'follow_up_status', 'details_complete', 'store', 'supplier'],
    fields: [
      { key: 'supplier', label: 'Supplier', type: 'text', required: true, suggest: true },
      { key: 'product_name', label: 'Product name', type: 'text', required: true },
      { key: 'sku', label: 'SKU', type: 'text' },
      { key: 'variant', label: 'Variant (color / size)', type: 'text' },
      storeField,
      { key: 'order_number', label: 'Shopify order #', type: 'text' },
      { key: 'quoted_cost', label: 'Quoted cost', type: 'currency', min: 0 },
      { key: 'selling_price', label: 'Selling price', type: 'currency', min: 0 },
      { key: 'discount_pct', label: 'Discount %', type: 'percent', min: 0, max: 100, help: 'COGS % = quoted cost ÷ (selling price after this discount).' },
      { key: 'details_complete', label: 'Product details complete?', ...yesNo('No'), help: 'Model, color, size, material, cost and availability confirmed.' },
      {
        key: 'approval_status', label: 'Approval status', type: 'select', required: true, default: 'Quote requested',
        options: [opt('Quote requested', 'gray'), opt('Quote received', 'blue'), opt('Needs correction', 'purple'), opt('Awaiting approval', 'amber'), opt('Approved', 'green'), opt('Rejected', 'red')],
      },
      {
        key: 'follow_up_status', label: 'Follow-up status', type: 'select', default: 'Not needed',
        options: [opt('Not needed', 'gray'), opt('Follow-up sent', 'blue'), opt('Correction requested', 'purple'), opt('Negotiating cost', 'amber'), opt('Escalated to Bas & Tijn', 'red'), opt('Completed', 'green')],
      },
      { key: 'next_follow_up', label: 'Next follow-up', type: 'datetime' },
      { key: 'owner', label: 'Owner', type: 'text', suggest: true },
      { key: 'date_requested', label: 'Date requested (sent to sourcing)', type: 'datetime', businessDate: true },
      { key: 'date_received', label: 'Date quote received', type: 'datetime', businessDate: true },
      { key: 'date_decided', label: 'Date approved / rejected', type: 'datetime', businessDate: true },
      { key: 'notes', label: 'Action / follow-up notes', type: 'textarea' },
    ],
    autoDates: [
      { field: 'date_requested', when: () => true },
      { field: 'date_received', when: (d) => !['Quote requested'].includes(d.approval_status) },
      { field: 'date_decided', when: (d) => ['Approved', 'Rejected'].includes(d.approval_status) },
    ],
    computed: [
      { key: 'net_price', label: 'Price after discount', type: 'currency' },
      { key: 'cogs_pct', label: 'COGS %', type: 'percent' },
      { key: 'target_price', label: 'Min. price for 30% COGS', type: 'currency' },
      { key: 'elapsed_days', label: 'Elapsed days', type: 'duration' },
      { key: 'quote_turnaround_days', label: 'Quote turnaround', type: 'duration' },
      { key: 'approval_turnaround_days', label: 'Approval turnaround', type: 'duration' },
    ],
    tableColumns: ['supplier', 'product_name', 'sku', 'store', 'quoted_cost', 'selling_price', 'discount_pct', 'cogs_pct', 'approval_status', 'follow_up_status', 'date_requested', 'date_received', 'elapsed_days', 'approval_turnaround_days'],
  },

  out_of_stock: {
    label: 'Out-of-Stock Management',
    short: 'Out of Stock',
    singular: 'Out-of-stock case',
    icon: 'PackageX',
    description: 'One case per ordered product that sourcing confirms cannot be sourced.',
    titleField: 'product_name',
    primaryDate: 'date_reported',
    statusField: 'availability_status',
    searchFields: ['product_name', 'sku', 'order_number', 'supplier', 'reason', 'resolution'],
    filterFields: ['availability_status', 'cs_action', 'store', 'supplier'],
    fields: [
      { key: 'product_name', label: 'Product title', type: 'text', required: true },
      { key: 'sku', label: 'SKU', type: 'text' },
      { key: 'variant', label: 'Variant (color / size)', type: 'text' },
      storeField,
      { key: 'order_number', label: 'Shopify order #', type: 'text' },
      { key: 'market', label: 'Customer country / market', type: 'text' },
      { key: 'supplier', label: 'Supplier / sourcing ref.', type: 'text', suggest: true },
      { key: 'reason', label: 'Reason it cannot be sourced', type: 'textarea' },
      {
        key: 'availability_status', label: 'Availability status', type: 'select', required: true, default: 'Out of stock',
        options: [opt('Out of stock', 'red'), opt('Checking with sourcing', 'amber'), opt('Alternative found', 'blue'), opt('Back in stock', 'green'), opt('Discontinued', 'gray')],
      },
      {
        key: 'cs_action', label: 'Customer support action', type: 'select', default: 'Handoff pending',
        options: [opt('Handoff pending', 'gray'), opt('Handed to customer support', 'blue'), opt('Customer contacted', 'purple'), opt('Customer accepted alternative', 'green'), opt('Customer declined – order cancelled', 'red'), opt('Not required', 'gray')],
      },
      {
        key: 'steps', label: 'Required actions (SOP)', type: 'checklist',
        items: [
          { key: 's1', label: '1. Confirm with sourcing that the item cannot be sourced' },
          { key: 's2', label: '2. Inform Bas & Tijn; set product to draft with tag NOTAVAILABLE' },
          { key: 's3', label: '3. Give customer support the order facts and alternatives' },
          { key: 's4', label: '4. Customer support asks the customer about an alternative' },
          { key: 's5', label: '5. If declined, cancel the order in Shopify' },
          { key: 's6', label: '6. Verify listing stays unavailable until sourcing is confirmed' },
        ],
      },
      { key: 'listing_verified_by', label: 'Listing status verified by', type: 'text', suggest: true },
      { key: 'resolution', label: 'Resolution / Shopify order outcome', type: 'textarea' },
      { key: 'date_reported', label: 'Date identified', type: 'datetime', businessDate: true },
      { key: 'date_confirmed', label: 'Date sourcing confirmed unavailable', type: 'datetime', businessDate: true },
      { key: 'date_resolved', label: 'Closed date', type: 'datetime', businessDate: true },
    ],
    autoDates: [
      { field: 'date_reported', when: () => true },
      { field: 'date_confirmed', when: (d) => !!(d.steps && d.steps.s1) },
      { field: 'date_resolved', when: (d) => ['Back in stock', 'Discontinued'].includes(d.availability_status) || ['Customer accepted alternative', 'Customer declined – order cancelled'].includes(d.cs_action) && !!(d.steps && d.steps.s6) },
    ],
    computed: [
      { key: 'steps_done', label: 'SOP progress', type: 'progress' },
      { key: 'resolution_days', label: 'Resolution time', type: 'duration' },
    ],
    tableColumns: ['product_name', 'sku', 'store', 'supplier', 'date_reported', 'availability_status', 'cs_action', 'steps_done', 'resolution', 'resolution_days'],
  },

  listings: {
    label: 'Shopify Listing Management',
    short: 'Listings',
    singular: 'Listing change',
    icon: 'ShoppingBag',
    description: 'Controlled changes to product photos, descriptions, prices or availability (Listing Change SOP).',
    titleField: 'product_name',
    primaryDate: 'date_requested',
    statusField: 'status',
    searchFields: ['product_name', 'sku', 'required_changes', 'reason', 'assigned_to'],
    filterFields: ['status', 'change_type', 'store', 'assigned_to'],
    fields: [
      { key: 'product_name', label: 'Product name', type: 'text', required: true },
      { key: 'sku', label: 'SKU', type: 'text' },
      storeField,
      {
        key: 'change_type', label: 'Change type', type: 'select', default: 'Description',
        options: [opt('Images', 'blue'), opt('Description', 'blue'), opt('Material claim', 'purple'), opt('Price', 'amber'), opt('Availability / NOTAVAILABLE', 'red'), opt('Logo issue', 'red'), opt('Variants', 'blue'), opt('Size chart', 'amber'), opt('Other', 'gray')],
      },
      { key: 'required_changes', label: 'Required changes', type: 'textarea', required: true },
      { key: 'reason', label: 'Reason / evidence', type: 'textarea' },
      {
        key: 'status', label: 'Current status', type: 'select', required: true, default: 'To do',
        options: [opt('To do', 'gray'), opt('Verifying details', 'purple'), opt('In progress', 'blue'), opt('Blocked', 'red'), opt('Completed', 'green')],
      },
      { key: 'assigned_to', label: 'Assigned person', type: 'text', suggest: true },
      { key: 'escalated', label: 'Recurring issue escalated to Bas & Tijn?', ...yesNo('No') },
      {
        key: 'checklist', label: 'Pre-publish checklist', type: 'checklist', requiredFor: { status: 'Completed' },
        items: [
          { key: 'c1', label: 'Correct store and product selected' },
          { key: 'c2', label: 'Correct model and variant (color / size) confirmed' },
          { key: 'c3', label: 'Actual product photos used when product differs from website' },
          { key: 'c4', label: 'Description matches actual product and material label' },
          { key: 'c5', label: 'Logo requirement checked' },
          { key: 'c6', label: 'Availability correct; NOTAVAILABLE used when item cannot be sourced' },
          { key: 'c7', label: 'Price change checked against 30% COGS target after discounts' },
          { key: 'c8', label: 'Updated storefront / preview reviewed' },
          { key: 'c9', label: 'Change recorded and recurring issues escalated' },
        ],
      },
      { key: 'date_requested', label: 'Date requested', type: 'datetime', businessDate: true },
      { key: 'date_completed', label: 'Completion date', type: 'datetime', businessDate: true },
    ],
    autoDates: [
      { field: 'date_requested', when: () => true },
      { field: 'date_completed', when: (d) => d.status === 'Completed' },
    ],
    computed: [
      { key: 'checklist_done', label: 'Checklist', type: 'progress' },
      { key: 'completion_days', label: 'Time to complete', type: 'duration' },
    ],
    tableColumns: ['product_name', 'store', 'change_type', 'required_changes', 'status', 'assigned_to', 'checklist_done', 'date_requested', 'date_completed', 'completion_days'],
  },

  photo_qc: {
    label: 'Supplier Photo Quality Control',
    short: 'Photo QC',
    singular: 'Photo review',
    icon: 'Camera',
    description: 'Request real-product photos and label details; approve only when material, appearance and logo checks pass.',
    titleField: 'product_name',
    primaryDate: 'photo_request_date',
    statusField: 'approval_status',
    searchFields: ['product_name', 'sku', 'supplier', 'order_number', 'issue', 'notes'],
    filterFields: ['approval_status', 'photo_received', 'material_check', 'appearance_check', 'logo_check', 'supplier'],
    fields: [
      { key: 'product_name', label: 'Product name', type: 'text', required: true },
      { key: 'sku', label: 'SKU', type: 'text' },
      storeField,
      { key: 'order_number', label: 'Shopify order #', type: 'text' },
      { key: 'supplier', label: 'Supplier', type: 'text', suggest: true },
      { key: 'second_order', label: 'Second order of this product?', ...yesNo('No') },
      { key: 'photo_received', label: 'Photo received', ...yesNo('No') },
      {
        key: 'evidence', label: 'Photo evidence received', type: 'checklist',
        items: [
          { key: 'e1', label: 'Full product photo (actual item, not a mockup)' },
          { key: 'e2', label: 'Exact model / color / variant photo' },
          { key: 'e3', label: 'Close-ups of material and details' },
          { key: 'e4', label: 'Readable material label' },
          { key: 'e5', label: 'Photo showing whether there is any logo' },
        ],
      },
      {
        key: 'material_check', label: 'Material verification', type: 'select', default: 'Pending',
        options: [opt('Pending', 'gray'), opt('Matches listing', 'green'), opt('Does not match', 'red'), opt('Unclear – need better photo', 'amber')],
        help: 'Label material must match the website claim (e.g. merino wool must read merino wool).',
      },
      {
        key: 'appearance_check', label: 'Product appearance verification', type: 'select', default: 'Pending',
        options: [opt('Pending', 'gray'), opt('Matches listing', 'green'), opt('Does not match', 'red'), opt('Unclear – need better photo', 'amber')],
      },
      {
        key: 'logo_check', label: 'Logo check', type: 'select', default: 'Pending',
        options: [opt('Pending', 'gray'), opt('No logo', 'green'), opt('Logo visible', 'red'), opt('Unclear', 'amber')],
      },
      {
        key: 'approval_status', label: 'Approval status', type: 'select', required: true, default: 'Awaiting photos',
        options: [opt('Awaiting photos', 'gray'), opt('Pending review', 'amber'), opt('Better photos requested', 'blue'), opt('Approved', 'green'), opt('Rejected', 'red')],
      },
      { key: 'issue', label: 'Mismatch / issue', type: 'textarea' },
      { key: 'photo_request_date', label: 'Photo request date', type: 'datetime', businessDate: true },
      { key: 'date_photo_received', label: 'Date photo received', type: 'datetime', businessDate: true },
      { key: 'date_decided', label: 'Date approved / rejected', type: 'datetime', businessDate: true },
      { key: 'notes', label: 'Decision / next action', type: 'textarea' },
    ],
    autoDates: [
      { field: 'photo_request_date', when: () => true },
      { field: 'date_photo_received', when: (d) => d.photo_received === 'Yes' },
      { field: 'date_decided', when: (d) => ['Approved', 'Rejected'].includes(d.approval_status) },
    ],
    computed: [
      { key: 'evidence_done', label: 'Evidence', type: 'progress' },
      { key: 'photo_turnaround_days', label: 'Photo turnaround', type: 'duration' },
      { key: 'review_days', label: 'Review time', type: 'duration' },
    ],
    tableColumns: ['product_name', 'supplier', 'store', 'photo_request_date', 'photo_received', 'material_check', 'appearance_check', 'logo_check', 'approval_status', 'photo_turnaround_days'],
  },

  shipments: {
    label: 'Shipment Monitoring',
    short: 'Shipments',
    singular: 'Shipment',
    icon: 'Truck',
    description: 'Track fulfillment and delivery per order. Delay is measured against the expected delivery date you enter.',
    titleField: 'order_number',
    primaryDate: 'order_date',
    statusField: 'resolution_status',
    searchFields: ['order_number', 'supplier', 'tracking_number', 'notes'],
    filterFields: ['fulfillment_status', 'tracking_status', 'supplier_follow_up', 'resolution_status', 'store'],
    fields: [
      { key: 'order_number', label: 'Order number', type: 'text', required: true },
      storeField,
      { key: 'supplier', label: 'Supplier', type: 'text', suggest: true },
      { key: 'tracking_number', label: 'Tracking number', type: 'text' },
      {
        key: 'fulfillment_status', label: 'Fulfillment status', type: 'select', required: true, default: 'Unfulfilled',
        options: [opt('Unfulfilled', 'gray'), opt('Partially fulfilled', 'amber'), opt('Fulfilled', 'green'), opt('Cancelled', 'red')],
      },
      {
        key: 'tracking_status', label: 'Tracking status', type: 'select', default: 'No tracking yet',
        options: [opt('No tracking yet', 'gray'), opt('Label created', 'blue'), opt('In transit', 'blue'), opt('Out for delivery', 'purple'), opt('Delivered', 'green'), opt('Exception / stuck', 'red'), opt('Returned to sender', 'red')],
      },
      { key: 'expected_delivery', label: 'Expected delivery date', type: 'datetime', help: 'Delay duration = time past this date until delivery (or until now).' },
      {
        key: 'supplier_follow_up', label: 'Supplier follow-up', type: 'select', default: 'Not needed',
        options: [opt('Not needed', 'gray'), opt('Requested update', 'blue'), opt('Awaiting reply', 'amber'), opt('Supplier replied', 'green'), opt('Escalated to Bas & Tijn', 'red')],
      },
      {
        key: 'resolution_status', label: 'Resolution status', type: 'select', required: true, default: 'Monitoring',
        options: [opt('Monitoring', 'gray'), opt('Issue open', 'red'), opt('In progress', 'amber'), opt('Resolved', 'green')],
      },
      { key: 'order_date', label: 'Order date', type: 'datetime', businessDate: true },
      { key: 'date_fulfilled', label: 'Date fulfilled', type: 'datetime', businessDate: true },
      { key: 'date_shipped', label: 'Date shipped', type: 'datetime', businessDate: true },
      { key: 'date_delivered', label: 'Date delivered', type: 'datetime', businessDate: true },
      { key: 'date_resolved', label: 'Date resolved', type: 'datetime', businessDate: true },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ],
    autoDates: [
      { field: 'order_date', when: () => true },
      { field: 'date_fulfilled', when: (d) => d.fulfillment_status === 'Fulfilled' },
      { field: 'date_shipped', when: (d) => ['In transit', 'Out for delivery', 'Delivered'].includes(d.tracking_status) },
      { field: 'date_delivered', when: (d) => d.tracking_status === 'Delivered' },
      { field: 'date_resolved', when: (d) => d.resolution_status === 'Resolved' },
    ],
    computed: [
      { key: 'delay_days', label: 'Delay', type: 'duration' },
      { key: 'fulfillment_days', label: 'Fulfillment time', type: 'duration' },
      { key: 'shipping_days', label: 'Shipping duration', type: 'duration' },
      { key: 'resolution_days', label: 'Resolution time', type: 'duration' },
    ],
    tableColumns: ['order_number', 'store', 'order_date', 'fulfillment_status', 'tracking_status', 'delay_days', 'supplier_follow_up', 'resolution_status', 'fulfillment_days', 'shipping_days'],
  },

  tasks: {
    label: 'Tasks & Action Items',
    short: 'Tasks',
    singular: 'Task',
    icon: 'ListChecks',
    description: 'Open action points, owners and deadlines.',
    titleField: 'description',
    primaryDate: 'date_created',
    statusField: 'status',
    searchFields: ['description', 'owner', 'notes'],
    filterFields: ['status', 'priority', 'owner'],
    fields: [
      { key: 'description', label: 'Task description', type: 'textarea', required: true },
      { key: 'owner', label: 'Assigned owner', type: 'text', suggest: true },
      {
        key: 'priority', label: 'Priority', type: 'select', default: 'Medium',
        options: [opt('Low', 'gray'), opt('Medium', 'blue'), opt('High', 'amber'), opt('Critical', 'red')],
      },
      { key: 'deadline', label: 'Deadline', type: 'datetime' },
      {
        key: 'status', label: 'Status', type: 'select', required: true, default: 'Open',
        options: [opt('Open', 'gray'), opt('In progress', 'blue'), opt('Blocked', 'red'), opt('Done', 'green')],
      },
      { key: 'notes', label: 'Notes', type: 'textarea' },
      { key: 'date_created', label: 'Date raised', type: 'datetime', businessDate: true },
      { key: 'date_completed', label: 'Date completed', type: 'datetime', businessDate: true },
    ],
    autoDates: [
      { field: 'date_created', when: () => true },
      { field: 'date_completed', when: (d) => d.status === 'Done' },
    ],
    computed: [
      { key: 'overdue', label: 'Overdue', type: 'flag' },
      { key: 'completion_days', label: 'Time to complete', type: 'duration' },
    ],
    tableColumns: ['description', 'owner', 'priority', 'deadline', 'status', 'overdue', 'notes', 'date_completed'],
  },
};

export const ENTITY_KEYS = Object.keys(ENTITIES);

export const fieldOf = (entity, key) => {
  const e = ENTITIES[entity];
  return e.fields.find((f) => f.key === key) || e.computed.find((f) => f.key === key);
};

export const META_FIELDS = [
  { key: 'created_at', label: 'Created at (UTC)' },
  { key: 'created_by', label: 'Created by' },
  { key: 'updated_at', label: 'Updated at (UTC)' },
  { key: 'updated_by', label: 'Updated by' },
];

// ---------- Calculations (pure; shared by server and client) ----------
const DAY = 86400000;
const t = (v) => (v ? new Date(v).getTime() : NaN);
export const daysBetween = (a, b) => {
  const x = t(a), y = t(b);
  return Number.isFinite(x) && Number.isFinite(y) ? Math.round(((y - x) / DAY) * 10) / 10 : null;
};
const num = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const progress = (obj, items) => ({ done: items.filter((i) => obj && obj[i.key]).length, total: items.length });
const itemsOf = (entity, key) => ENTITIES[entity].fields.find((f) => f.key === key).items;

export function netPrice(d) {
  const price = num(d.selling_price);
  if (price === null) return null;
  const disc = num(d.discount_pct) || 0;
  return Math.round(price * (1 - disc / 100) * 100) / 100;
}

export function cogsPct(d) {
  const cost = num(d.quoted_cost);
  const net = netPrice(d);
  if (cost === null || !net) return null;
  return Math.round((cost / net) * 1000) / 10;
}

// Lowest gross selling price that brings COGS back to the 30% target, given the same discount.
export function targetPrice(d) {
  const cost = num(d.quoted_cost);
  if (cost === null) return null;
  const disc = num(d.discount_pct) || 0;
  if (disc >= 100) return null;
  return Math.ceil((cost / (COGS_LIMIT_PCT / 100) / (1 - disc / 100)) * 100) / 100;
}

export function derive(entity, d, now = new Date()) {
  const nowIso = now.toISOString();
  switch (entity) {
    case 'quotations': {
      const c = cogsPct(d);
      return {
        net_price: netPrice(d),
        cogs_pct: c,
        cogs_exceeded: c !== null && c > COGS_LIMIT_PCT,
        target_price: c !== null && c > COGS_LIMIT_PCT ? targetPrice(d) : null,
        elapsed_days: daysBetween(d.date_requested, d.date_received || nowIso),
        quote_turnaround_days: daysBetween(d.date_requested, d.date_received),
        approval_turnaround_days: daysBetween(d.date_received, d.date_decided),
        follow_up_due: !d.date_decided && !!d.next_follow_up && t(d.next_follow_up) <= now.getTime(),
        open: !['Approved', 'Rejected'].includes(d.approval_status),
      };
    }
    case 'out_of_stock':
      return {
        steps_done: progress(d.steps, itemsOf('out_of_stock', 'steps')),
        resolution_days: daysBetween(d.date_reported, d.date_resolved),
        open: !d.date_resolved,
      };
    case 'listings':
      return {
        checklist_done: progress(d.checklist, itemsOf('listings', 'checklist')),
        completion_days: daysBetween(d.date_requested, d.date_completed),
        open: d.status !== 'Completed',
      };
    case 'photo_qc':
      return {
        evidence_done: progress(d.evidence, itemsOf('photo_qc', 'evidence')),
        photo_turnaround_days: daysBetween(d.photo_request_date, d.date_photo_received),
        review_days: daysBetween(d.date_photo_received, d.date_decided),
        open: !['Approved', 'Rejected'].includes(d.approval_status),
      };
    case 'shipments': {
      let delay = null;
      if (d.expected_delivery) {
        const v = daysBetween(d.expected_delivery, d.date_delivered || nowIso);
        delay = v !== null && v > 0 ? v : 0;
      }
      const resolved = d.resolution_status === 'Resolved' || d.fulfillment_status === 'Cancelled';
      return {
        delay_days: delay,
        delayed: !!delay && delay > 0 && !resolved,
        fulfillment_days: daysBetween(d.order_date, d.date_fulfilled),
        shipping_days: daysBetween(d.date_shipped, d.date_delivered),
        resolution_days: d.date_resolved ? daysBetween(d.order_date, d.date_resolved) : null,
        open: !resolved,
      };
    }
    case 'tasks':
      return {
        overdue: d.status !== 'Done' && !!d.deadline && t(d.deadline) < now.getTime(),
        completion_days: daysBetween(d.date_created, d.date_completed),
        open: d.status !== 'Done',
      };
    default:
      return {};
  }
}

// Business rules from the SOP workbook. Returns a list of error strings.
// `merged` is the full record after the change; `changed` is the set of keys the user changed.
export function businessRules(entity, merged, { user, changed = new Set(), importing = false } = {}) {
  const errors = [];
  if (entity === 'quotations' && changed.has('approval_status') && ['Approved', 'Rejected'].includes(merged.approval_status)) {
    if (!can(user, 'approve')) errors.push('Only a manager or admin can approve or reject a quotation.');
    if (merged.approval_status === 'Approved') {
      if (merged.details_complete !== 'Yes') errors.push('Cannot approve: product details (model, color, size, material, cost) are not confirmed as complete.');
      const c = cogsPct(merged);
      if (c === null) errors.push('Cannot approve: quoted cost and selling price are needed to check the 30% COGS limit.');
      else if (c > COGS_LIMIT_PCT) errors.push(`Cannot approve: COGS is ${c}% (limit ${COGS_LIMIT_PCT}%). Negotiate a better cost or raise the selling price to at least €${targetPrice(merged)}.`);
    }
  }
  if (entity === 'photo_qc' && changed.has('approval_status') && ['Approved', 'Rejected'].includes(merged.approval_status)) {
    if (!can(user, 'approve')) errors.push('Only a manager or admin can approve or reject photos.');
    if (merged.approval_status === 'Approved') {
      if (merged.photo_received !== 'Yes') errors.push('Cannot approve: photos have not been received.');
      if (merged.material_check !== 'Matches listing') errors.push('Cannot approve: material has not been verified as matching the listing.');
      if (merged.appearance_check !== 'Matches listing') errors.push('Cannot approve: product appearance has not been verified as matching the listing.');
      if (merged.logo_check !== 'No logo') errors.push('Cannot approve: logo check must be "No logo".');
    }
  }
  if (entity === 'listings' && !importing && changed.has('status') && merged.status === 'Completed') {
    const p = progress(merged.checklist, itemsOf('listings', 'checklist'));
    if (p.done < p.total) errors.push(`Cannot complete: pre-publish checklist is ${p.done}/${p.total}. Tick every item first.`);
  }
  return errors;
}

// Validate and coerce incoming data for an entity. Returns { data, errors }.
export function sanitize(entity, input, { partial = false } = {}) {
  const def = ENTITIES[entity];
  const data = {};
  const errors = [];
  for (const f of def.fields) {
    if (!(f.key in input) || input[f.key] === undefined) {
      if (!partial && f.required && f.default === undefined) errors.push(`${f.label} is required`);
      continue;
    }
    const v = input[f.key];
    if (v === null || (typeof v === 'string' && v.trim() === '')) {
      if (f.required) errors.push(`${f.label} is required`);
      data[f.key] = f.type === 'checklist' ? {} : null;
      continue;
    }
    switch (f.type) {
      case 'number':
      case 'currency':
      case 'percent': {
        const n = Number(typeof v === 'string' ? v.replace(/[€%\s]/g, '').replace(',', '.') : v);
        if (!Number.isFinite(n)) { errors.push(`${f.label} must be a number`); continue; }
        if (f.min !== undefined && n < f.min) { errors.push(`${f.label} must be ≥ ${f.min}`); continue; }
        if (f.max !== undefined && n > f.max) { errors.push(`${f.label} must be ≤ ${f.max}`); continue; }
        data[f.key] = n;
        break;
      }
      case 'select': {
        const s = String(v).trim();
        const match = f.options.find((o) => o.value.toLowerCase() === s.toLowerCase());
        if (!match) { errors.push(`${f.label}: "${s}" is not a valid option (${f.options.map((o) => o.value).join(', ')})`); continue; }
        data[f.key] = match.value;
        break;
      }
      case 'datetime': {
        const dt = v instanceof Date ? v : new Date(v);
        if (Number.isNaN(dt.getTime())) { errors.push(`${f.label} is not a valid date`); continue; }
        data[f.key] = dt.toISOString(); // always stored in UTC
        break;
      }
      case 'checklist': {
        // Accepts {itemKey: truthy|ISO date} or, from spreadsheets, "c1,c3" / "1,3" / "all".
        const out = {};
        if (typeof v === 'object') {
          for (const i of f.items) if (v[i.key]) out[i.key] = typeof v[i.key] === 'string' && !Number.isNaN(Date.parse(v[i.key])) ? new Date(v[i.key]).toISOString() : true;
        } else {
          const s = String(v).toLowerCase();
          const parts = s.split(/[,;\s]+/).filter(Boolean);
          f.items.forEach((i, idx) => {
            if (s === 'all' || parts.includes(i.key) || parts.includes(String(idx + 1))) out[i.key] = true;
          });
        }
        data[f.key] = out;
        break;
      }
      default:
        data[f.key] = String(v).trim().slice(0, f.type === 'textarea' ? 5000 : 300);
    }
  }
  if (!partial) {
    for (const f of def.fields) {
      if (data[f.key] === undefined && f.default !== undefined) data[f.key] = f.default;
      if (data[f.key] === undefined && f.type === 'checklist') data[f.key] = {};
    }
  }
  return { data, errors };
}
