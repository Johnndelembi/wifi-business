"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "./icons";

/* The prototype's building blocks (ui.js), as components with the same markup and classes. */

/** A page's title, its one-line purpose, and its actions at the right. */
export function Head({
  title,
  sub,
  actions,
  crumb,
}: {
  title: string;
  sub: ReactNode;
  actions?: ReactNode;
  crumb?: ReactNode;
}) {
  // The tab, history and screen readers name the page by its title (WCAG 2.4.2).
  useEffect(() => {
    document.title = `${title} · HashiNet`;
  }, [title]);
  return (
    <div className="head">
      <div>
        {crumb ? <div className="crumb">{crumb}</div> : null}
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <div className="actions">{actions}</div>
    </div>
  );
}

export function Panel({
  title,
  right,
  children,
  className = "",
  label,
}: {
  title: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  return (
    <section className={`panel ${className}`.trim()} aria-label={label}>
      <div className="panel-head">
        <h2>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export type PillKind = "ok" | "wait" | "bad" | "neutral";

export function Pill({ kind = "neutral", children }: { kind?: PillKind; children: ReactNode }) {
  return <span className={`pill ${kind}`}>{children}</span>;
}

type ButtonKind = "primary" | "secondary" | "danger";

export function Button({
  kind = "secondary",
  icon,
  busy = false,
  children,
  className = "",
  type = "button",
  ...rest
}: {
  kind?: ButtonKind;
  icon?: IconName;
  busy?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className={`btn ${kind} ${className}`.trim()}
      type={type === "submit" ? "submit" : "button"}
      disabled={busy || rest.disabled}
      aria-busy={busy || undefined}
    >
      {icon ? <Icon name={icon} size={15} /> : null}
      <span>{children}</span>
    </button>
  );
}

/** A labelled field with an optional hint and the API's message for it. */
export function Field({
  label,
  hint,
  error,
  id,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <div className="hint danger" id={`${id}-error`}>
          {error}
        </div>
      ) : hint ? (
        <div className="hint">{hint}</div>
      ) : null}
    </div>
  );
}

/** A column: its heading, and whether it holds a number (right-aligned). A blank heading holds the row's action. */
export type Column = [heading: string, numeric?: boolean];
export interface Row {
  key: string;
  cells: ReactNode[];
  className?: string;
  /** Opens the row's page. */
  href?: string;
}

/**
 * A table that stacks on a phone: each cell carries its column's name. With four columns or fewer the
 * subject takes the spare width; a name and one value stay one line on a phone.
 */
export function Table({
  cols,
  rows,
  total,
  narrow = false,
  label,
}: {
  cols: Column[];
  rows: Row[];
  total?: ReactNode[];
  narrow?: boolean;
  label?: string;
}) {
  const few = !narrow && cols.filter(([c]) => c).length <= 4;
  const pair = cols.length === 2 && cols[1]?.[0];
  const cells = (row: ReactNode[]) =>
    row.map((cell, i) => {
      const [heading, numeric] = cols[i] ?? [""];
      const className = numeric ? "r num" : !heading && i === cols.length - 1 ? "act" : undefined;
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional by column
        <td key={i} className={className} data-l={i && heading ? heading : undefined}>
          {i && heading ? <div className="cell">{cell}</div> : cell}
        </td>
      );
    });
  return (
    <table className={`stack${few ? " few" : ""}${pair ? " pair" : ""}`} aria-label={label}>
      <thead>
        <tr>
          {cols.map(([heading, numeric], i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: headings may repeat as blanks
            <th key={i} className={numeric ? "r" : undefined}>
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) =>
          row.href ? (
            <LinkedRow key={row.key} row={row} cells={cells} />
          ) : (
            <tr key={row.key} className={row.className}>
              {cells(row.cells)}
            </tr>
          ),
        )}
      </tbody>
      {total ? (
        <tfoot>
          <tr className="total">{cells(total)}</tr>
        </tfoot>
      ) : null}
    </table>
  );
}

function LinkedRow({ row, cells }: { row: Row; cells: (row: ReactNode[]) => ReactNode[] }) {
  const router = useRouter();
  const go = () => {
    if (row.href) router.push(row.href);
  };
  // A whole row opens its page, by click or by Enter, as a link would.
  return (
    // biome-ignore lint/a11y/useSemanticElements: a table row cannot be an anchor
    <tr
      className={`go ${row.className ?? ""}`.trim()}
      tabIndex={0}
      role="link"
      onClick={go}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          go();
        }
      }}
    >
      {cells(row.cells)}
    </tr>
  );
}

const ToastContext = createContext<(text: string) => void>(() => undefined);

/** A short confirmation at the foot of the screen, read out by screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((next: string) => {
    setText(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setText(""), 2400);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-slot" role="status" aria-live="polite">
        {text ? <div className="toast">{text}</div> : null}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
