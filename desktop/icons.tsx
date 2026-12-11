import type { ReactNode } from "react";

/** One stroke icon set (24px grid, 1.6 stroke) so every glyph in the app shares a weight. */
function Svg({ children, className = "icon" }: { children: ReactNode; className?: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden className={className}>{children}</svg>;
}

export const Icon = {
  Logo: () => <svg viewBox="0 0 24 24" aria-hidden className="logo-mark">
    <rect x="1.5" y="1.5" width="21" height="21" rx="6" className="logo-bg" />
    <path d="M7 7.5v4.2a5 5 0 0 0 5 5M17 7.5v4.2a5 5 0 0 1-5 5" className="logo-line" />
    <circle cx="7" cy="7.5" r="1.6" className="logo-dot" /><circle cx="17" cy="7.5" r="1.6" className="logo-dot" />
    <circle cx="12" cy="16.7" r="1.9" className="logo-dot" />
  </svg>,
  Search: () => <Svg><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></Svg>,
  Plus: () => <Svg><path d="M12 5v14M5 12h14" /></Svg>,
  Play: () => <Svg><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" /></Svg>,
  Stop: () => <Svg><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none" /></Svg>,
  Tasks: () => <Svg><rect x="4" y="4" width="16" height="16" rx="4" /><path d="m8.5 12 2.5 2.5 4.5-5" /></Svg>,
  Inbox: () => <Svg><path d="M4 13.5 6.5 5h11l2.5 8.5V19H4z" /><path d="M4 13.5h4.5l1 2h5l1-2H20" /></Svg>,
  Branch: () => <Svg><circle cx="7" cy="5.5" r="2" /><circle cx="7" cy="18.5" r="2" /><circle cx="17" cy="8.5" r="2" /><path d="M7 7.5v9M17 10.5c0 4-5 3.5-10 6" /></Svg>,
  Graph: () => <Svg><rect x="3" y="4" width="6" height="5" rx="1.5" /><rect x="15" y="4" width="6" height="5" rx="1.5" /><rect x="9" y="15" width="6" height="5" rx="1.5" /><path d="M6 9v2.5c0 1.4 1.1 2.5 2.5 2.5H12v1M18 9v2.5c0 1.4-1.1 2.5-2.5 2.5H12" /></Svg>,
  Agents: () => <Svg><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19c.8-3.2 2.9-5 5.5-5s4.7 1.8 5.5 5" /><path d="M16 5.6a3 3 0 0 1 0 5.8M17.5 14.3c1.6.8 2.6 2.4 3 4.7" /></Svg>,
  Sparkle: () => <Svg><path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5z" /><path d="M18.5 15.5c.3 1.7 1.2 2.6 2.9 2.9-1.7.3-2.6 1.2-2.9 2.9-.3-1.7-1.2-2.6-2.9-2.9 1.7-.3 2.6-1.2 2.9-2.9z" /></Svg>,
  Template: () => <Svg><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M4 9.5h16M9.5 9.5V20" /></Svg>,
  Settings: () => <Svg><path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="17" r="2" /></Svg>,
  Storage: () => <Svg><ellipse cx="12" cy="6" rx="7.5" ry="2.8" /><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" /></Svg>,
  Sidebar: () => <Svg><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="M9.5 4.5v15" /></Svg>,
  Terminal: () => <Svg><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><path d="m7.5 9.5 3 2.5-3 2.5M12.5 15h4" /></Svg>,
  Chevron: () => <Svg className="icon chevron"><path d="m8 10 4 4 4-4" /></Svg>,
  ChevronRight: () => <Svg className="icon small-icon"><path d="m10 8 4 4-4 4" /></Svg>,
  Folder: () => <Svg><path d="M3.5 7.5c0-1.1.9-2 2-2h4l2 2h7c1.1 0 2 .9 2 2v8c0 1.1-.9 2-2 2h-13c-1.1 0-2-.9-2-2z" /></Svg>,
  Bolt: () => <Svg><path d="M13 3.5 5.5 13.5H12l-1 7 7.5-10H12z" /></Svg>,
  Close: () => <Svg className="icon small-icon"><path d="m7 7 10 10M17 7 7 17" /></Svg>,
  Command: () => <Svg><path d="M9 6.5A2.5 2.5 0 1 0 6.5 9H17.5A2.5 2.5 0 1 0 15 6.5V17.5A2.5 2.5 0 1 0 17.5 15H6.5A2.5 2.5 0 1 0 9 17.5z" /></Svg>,
};
