import type { TestReport } from "../src/core/contracts.js";
import { t } from "./i18n.js";
import type { LocalePreference } from "./preferences.js";

/**
 * AgentMesh's own test run (when the project has a test command) is evidence and comes first;
 * everything else is what the agent says it ran, and is labelled as such.
 */
export function TestReports({ reports, stale = false, locale = "tr" }: { reports?: TestReport[]; stale?: boolean; locale?: LocalePreference }) {
  const verified = reports?.filter((report) => report.source === "agentmesh") ?? [];
  const claimed = reports?.filter((report) => report.source !== "agentmesh") ?? [];
  const item = (report: TestReport, index: number) => <li key={index} className={report.source === "agentmesh" ? "verified" : ""}>
    <div className="test-report-heading">
      <strong>{report.name}</strong>
      <span className={`test-report-status ${report.status}`}>{t(locale, `tests.${report.status}`)}</span>
    </div>
    {report.command && <code>{report.command}</code>}
    {report.details && <p>{report.details}</p>}
  </li>;
  return <section className="test-reports" aria-label={t(locale, "tests.title")}>
    <h3>{t(locale, "tests.title")}</h3>
    {stale && <p className="review-warning" role="status">{t(locale, "tests.stale")}</p>}
    {!!verified.length && <><p className="verified-label">{t(locale, "tests.verified")}</p><ul>{verified.map(item)}</ul></>}
    {!!claimed.length && <><p>{t(locale, "tests.claimed")}</p><ul>{claimed.map(item)}</ul></>}
    {!reports?.length && <p>{t(locale, "tests.none")}</p>}
  </section>;
}
