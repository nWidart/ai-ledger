import { Menu } from "@base-ui/react/menu";
import { useRef, useState, type MouseEvent, type KeyboardEvent } from "react";
import type { ModelPoint } from "../../api";
import { color, keyOf, shortName } from "./display";
import type { Pick } from "./Compare";

type Target = { point: ModelPoint; opener: HTMLElement; anchor: HTMLElement | { getBoundingClientRect: () => DOMRect } };

export function useChartControls(points: ModelPoint[], pick: Pick) {
  const [hidden, setHidden] = useState(new Set<string>());
  const [target, setTarget] = useState<Target>();
  const reset = useRef<HTMLButtonElement>(null);
  const shown = (p: ModelPoint) => !hidden.has(keyOf(p));
  const visible = points.filter(shown);
  const all = () => setHidden(new Set());
  const only = (p: ModelPoint) => {
    if (shown(p) && visible.length === 1) return all();
    setHidden(new Set(points.filter(q => q !== p).map(keyOf)));
  };
  const toggle = (p: ModelPoint) => {
    const next = new Set(hidden);
    if (!next.delete(keyOf(p))) next.add(keyOf(p));
    setHidden(next);
  };
  const actions = (p: ModelPoint, legend = false) => ({
    onClick: (e: MouseEvent) => {
      if (e.shiftKey) only(p);
      else if (legend || !shown(p)) toggle(p);
      else pick(p);
    },
    onContextMenu: (e: MouseEvent<HTMLElement>) => {
      if (e.shiftKey || String(getSelection() ?? "")) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = new DOMRect(e.clientX, e.clientY, 1, 1);
      setTarget({ point: p, opener: e.currentTarget, anchor: { getBoundingClientRect: () => rect } });
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
        e.preventDefault();
        setTarget({ point: p, opener: e.currentTarget, anchor: e.currentTarget });
      } else if (e.shiftKey && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        if (!e.repeat) only(p);
      }
    },
  });
  const more = (p: ModelPoint) => <button type="button" className="model-more" aria-haspopup="menu"
    onContextMenu={actions(p).onContextMenu} onKeyDown={actions(p).onKeyDown}
    aria-expanded={target?.point === p} aria-label={"Actions for " + shortName(p)}
    onClick={e => setTarget({ point: p, opener: e.currentTarget, anchor: e.currentTarget })}>•••</button>;
  const p = target?.point;
  const toolbar = <div className="model-tools">
    <span role="status">{visible.length} of {points.length} shown</span>
    <button ref={reset} className="linkish" type="button" aria-disabled={!hidden.size} onClick={() => { if (hidden.size) all(); }}>Show all</button>
    <span className="hint">Shift-click to isolate · Right-click or use ••• for options</span>
    {target && p && <Menu.Root open onOpenChange={open => { if (!open) {
      setTarget(undefined);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) (target.opener.isConnected ? target.opener : reset.current)?.focus();
      });
    } }}>
      <Menu.Portal><Menu.Positioner className="menu-pos" anchor={target.anchor} align="end" sideOffset={4}>
        <Menu.Popup className="menu-pop" aria-label={shortName(p)} finalFocus={false}>
          <div className="model-menu-name">{shortName(p)}</div>
          <Menu.Item className="menu-item" onClick={() => toggle(p)}>{shown(p) ? "Hide model" : "Show model"}</Menu.Item>
          <Menu.Item className="menu-item" disabled={shown(p) && visible.length === 1} onClick={() => only(p)}>Show only this model</Menu.Item>
          <Menu.Item className="menu-item" disabled={!hidden.size} onClick={all}>Show all models</Menu.Item>
          <Menu.Separator className="menu-sep" />
          <Menu.Item className="menu-item" onClick={() => pick(p)}>View sessions</Menu.Item>
        </Menu.Popup>
      </Menu.Positioner></Menu.Portal>
    </Menu.Root>}
  </div>;
  return { visible, shown, actions, more, toolbar };
}

export type Controls = ReturnType<typeof useChartControls>;

export function RangeDots({ point, max }: { point: ModelPoint; max: number }) {
  if (point.value == null) return null;
  const start = point.value / max * 100;
  const end = (point.p90 ?? point.value) / max * 100;
  return <span aria-hidden="true" className="model-range" style={{ color: color(point) }}>
    <i style={{ left: start + "%", width: (end - start) + "%" }} />
    {point.p90 != null && <em style={{ left: end + "%" }} />}
    <b style={{ left: start + "%" }} />
  </span>;
}
