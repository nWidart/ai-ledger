// Context's tabs, as the WAI-ARIA tabs pattern: a tablist of tabs with a roving tab stop, arrow keys, Home and End moving the
// selection (automatic activation: the panels draw from the payload already loaded), and a tabpanel per tab. Only the selected
// panel renders its content; the others stay empty and hidden, so every tab's aria-controls names a panel.
import { useLayoutEffect, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { modified } from "../../components/keys";

export interface TabDef<T extends string> { id: T; label: string; short: string }

const phone = "(max-width: 32.5em)";
function watchWidth(change: () => void) {
  const mq = matchMedia(phone);
  mq.addEventListener?.("change", change);
  return () => mq.removeEventListener?.("change", change);
}

export function Tabs<T extends string>({ tabs, current, onChange, label, children }: {
  tabs: readonly TabDef<T>[]; current: T; onChange: (id: T) => void; label: string; children: ReactNode;
}) {
  const compact = useSyncExternalStore(watchWidth, () => matchMedia(phone).matches);
  const list = useRef<HTMLDivElement>(null);
  // The strip scrolls sideways on a narrow screen with no scrollbar: keep the selected tab inside it, whether it was picked
  // there or named by the URL. Only the strip scrolls, not the page.
  useLayoutEffect(() => {
    const l = list.current, el = l?.querySelector<HTMLElement>(`#ctab-${current}`);
    if (!l || !el) return;
    if (el.offsetLeft < l.scrollLeft) l.scrollLeft = el.offsetLeft;
    else if (el.offsetLeft + el.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = el.offsetLeft + el.offsetWidth - l.clientWidth;
  }, [current, compact]);
  const onKey = (ev: KeyboardEvent) => {
    if (modified(ev)) return; // Alt+Left is history: not ours
    const i = tabs.findIndex(t => t.id === current), n = tabs.length;
    const next = ({ ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 } as Record<string, number>)[ev.key];
    if (next == null) return;
    ev.preventDefault();
    onChange(tabs[next]!.id);
    list.current?.querySelector<HTMLElement>(`#ctab-${tabs[next]!.id}`)?.focus();
  };
  return (
    <div className="ctx-tabs">
      <div className="tablist" role="tablist" aria-label={label} ref={list} onKeyDown={onKey}>
        {tabs.map(t => {
          const on = t.id === current;
          return <button key={t.id} type="button" role="tab" id={`ctab-${t.id}`} aria-selected={on} tabIndex={on ? 0 : -1}
            aria-controls={`cpanel-${t.id}`} onClick={() => onChange(t.id)}>{compact ? t.short : t.label}</button>;
        })}
      </div>
      {tabs.map(t => t.id === current
        ? <div key={t.id} className="tabpanel" role="tabpanel" id={`cpanel-${t.id}`} aria-labelledby={`ctab-${t.id}`} tabIndex={0}>
          {compact && <div className="tab-topic">{t.label}</div>}
          {children}
        </div>
        : <div key={t.id} className="tabpanel" role="tabpanel" id={`cpanel-${t.id}`} aria-labelledby={`ctab-${t.id}`} hidden />)}
    </div>
  );
}
