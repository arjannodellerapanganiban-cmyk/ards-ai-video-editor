import { PLACEHOLDER_BRAND_KIT } from "@ards/timeline";
import { OUTPUT_FORMATS } from "@/lib/format";
import { ApiStatus } from "./api-status";

const PIPELINE = ["Upload", "Ingest", "Analyze", "AI plan", "Review", "Render", "Deliver"];

export default function HomePage() {
  return (
    <main className="container">
      <header>
        <p className="eyebrow">ARDS Marketing</p>
        <h1>ARDS AI Video Editor</h1>
        <p className="lede">
          Upload raw client footage and get branded, captioned edits in vertical and landscape
          formats.
        </p>
      </header>

      <section className="card">
        <h2>Status</h2>
        <p>Phase 0: foundation. Uploading and editing arrive in Phase 1 onwards.</p>
        <ApiStatus />
        {PLACEHOLDER_BRAND_KIT.isPlaceholder && (
          <p className="note">Using temporary placeholder branding.</p>
        )}
      </section>

      <section className="card">
        <h2>Pipeline</h2>
        <ol className="pipeline">
          {PIPELINE.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      <section className="card">
        <h2>Export formats</h2>
        <ul>
          {OUTPUT_FORMATS.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
