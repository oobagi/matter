import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { formatLike, fromHex, toHex } from "../../shared/color.ts";
import type { Theme } from "../../shared/config.ts";
import { parseTokens, tokenTable, type Token, type TokenColumn, type TokenRow, type TokenTable } from "../../shared/tokens.ts";
import { resolveColors, type Resolved } from "../app/colors.ts";
import { foldOf } from "../app/sidebar.ts";
import { useStore, type TokenEdit } from "../app/store.ts";
import { editKey, editToken, revertTokens, saveTokens, toggleTokens, tokensPanelWidth } from "../app/tokens.ts";
import { Button, ColorField, EmptyState, GroupLabel, IconButton, Panel, PanelSection, TextField } from "../ui/index.ts";

const NO_THEMES: readonly Theme[] = [];

interface Sheet {
  path: string;
  /** Missing when the file could not be read. */
  table?: TokenTable;
}

/**
 * The color each token comes to, for the ones that are colors. A value is
 * worked out where it applies: inside an element with its column's theme
 * class, on the page as it is now, unsaved changes included.
 */
function readColors(sheets: readonly Sheet[], edits: Readonly<Record<string, TokenEdit>>): ReadonlyMap<string, Resolved> {
  const asked = new Map<string, { key: string; value: string }[]>();
  for (const { path, table } of sheets) {
    for (const row of table?.groups.flatMap((group) => group.rows) ?? []) {
      row.cells.forEach((cell, index) => {
        if (!cell) return;
        const key = editKey(path, cell);
        const className = table?.columns[index]?.theme?.class ?? "";
        asked.set(className, [...(asked.get(className) ?? []), { key, value: edits[key]?.value ?? cell.value }]);
      });
    }
  }
  const colors = new Map<string, Resolved>();
  for (const [className, cells] of asked) {
    resolveColors(
      cells.map((cell) => cell.value),
      className,
    ).forEach((color, index) => color && colors.set((cells[index] as { key: string }).key, color));
  }
  return colors;
}

/** The colors, read again whenever the tokens, the unsaved changes or the page's stylesheets change. */
function useColors(sheets: readonly Sheet[], edits: Readonly<Record<string, TokenEdit>>): ReadonlyMap<string, Resolved> {
  const styles = useStore((state) => state.styles);
  const [colors, setColors] = useState<{ of: unknown[]; colors: ReadonlyMap<string, Resolved> }>({ of: [], colors: new Map() });
  // Read during render, so a swatch is never a frame behind the value beside it.
  if (colors.of[0] !== sheets || colors.of[1] !== edits || colors.of[2] !== styles) {
    const next = { of: [sheets, edits, styles], colors: readColors(sheets, edits) };
    setColors(next);
    return next.colors;
  }
  return colors.colors;
}

interface CellProps {
  path: string;
  token: Token;
  column: TokenColumn;
  edit: TokenEdit | undefined;
  color: Resolved | undefined;
  /** How many columns it reaches across. */
  span: number;
}

/** One value of one token: a color with its swatch, or anything else as text. A value changed and not saved is marked. */
function Cell({ path, token, column, edit, color, span }: CellProps) {
  const label = `${token.name}, ${column.label}`;
  const value = edit?.value ?? token.value;
  const change = (next: string) => editToken(path, token, next);
  return (
    <span className="m-token-cell" role="cell" aria-colspan={span} data-changed={edit !== undefined}>
      {color ? (
        <ColorField
          label={label}
          value={value}
          color={color.css}
          hex={toHex(color.rgba)}
          onChange={change}
          onPick={(hex) => {
            const picked = fromHex(hex);
            // The picker has no say in how solid a color is, so that is kept, and so is the way the file writes its colors.
            if (picked) change(formatLike(token.value, { ...picked, a: color.rgba.a }));
          }}
        />
      ) : (
        <TextField label={label} value={value} onChange={change} />
      )}
    </span>
  );
}

/** True for a value the page sets and no theme changes. It is the value in every column, so its field reaches across them all. */
function holdsInAll(table: TokenTable, row: TokenRow): boolean {
  return table.columns[0]?.key === "" && row.cells.every((token, index) => (index === 0) === (token !== undefined));
}

function Table({ path, table, edits, colors }: { path: string; table: TokenTable; edits: Readonly<Record<string, TokenEdit>>; colors: ReadonlyMap<string, Resolved> }) {
  if (table.groups.length === 0) return <EmptyState>No custom properties in {path}.</EmptyState>;
  return (
    <div className="m-tokens" role="table" aria-label={path}>
      <div className="m-token-row m-token-head" role="row">
        <span className="m-token-name" role="columnheader">
          Name
        </span>
        {table.columns.map((column) => (
          <span key={column.key} className="m-token-column" role="columnheader" title={column.label}>
            {column.label}
          </span>
        ))}
      </div>
      {table.groups.map((group) => (
        <div key={group.title} role="rowgroup" aria-label={group.title || undefined} style={{ display: "contents" }}>
          {group.title && <GroupLabel>{group.title}</GroupLabel>}
          {group.rows.map((row) => (
            <div key={row.name} className="m-token-row" role="row">
              <span className="m-token-name" role="rowheader" title={row.note}>
                {row.name}
              </span>
              {(holdsInAll(table, row) ? row.cells.slice(0, 1) : row.cells).map((token, index, cells) => {
                const column = table.columns[index] as TokenColumn;
                if (!token) return <span key={column.key} className="m-token-cell" role="cell" />;
                const key = editKey(path, token);
                return <Cell key={column.key} path={path} token={token} column={column} edit={edits[key]} color={colors.get(key)} span={cells.length === 1 ? table.columns.length : 1} />;
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * The project's design tokens, down the right side: every custom property in
 * the stylesheets the config names, a column for each theme. A change shows
 * on every component at once, and is written to its file only on Save.
 */
export function TokensPanel({ leaving = false }: { leaving?: boolean }) {
  const { files, edits, saving } = useStore((state) => state.tokens);
  const folded = useStore((state) => state.folded);
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  const sheets = useMemo(() => files.map((file): Sheet => ({ path: file.path, ...(file.text === undefined ? {} : { table: tokenTable(parseTokens(file.text), themes) }) })), [files, themes]);
  const colors = useColors(sheets, edits);
  const unsaved = Object.keys(edits).length;

  return (
    <Panel
      side="right"
      title="Tokens"
      leaving={leaving}
      width={tokensPanelWidth()}
      actions={<IconButton icon={X} label="Close tokens" tooltipSide="bottom" onClick={toggleTokens} />}
      footer={
        <>
          <span className="m-tokens-status" data-unsaved={unsaved > 0} role="status">
            {unsaved === 0 ? "No unsaved changes" : unsaved === 1 ? "1 unsaved change" : `${unsaved} unsaved changes`}
          </span>
          <Button variant="ghost" disabled={unsaved === 0 || saving} onClick={revertTokens}>
            Revert
          </Button>
          <Button variant="primary" disabled={unsaved === 0 || saving} onClick={() => void saveTokens()}>
            Save
          </Button>
        </>
      }
    >
      {sheets.map(({ path, table }) => (
        <PanelSection key={path} {...(sheets.length > 1 ? { title: path, fold: foldOf(folded, `tokens:${path}`) } : {})}>
          {table ? <Table path={path} table={table} edits={edits} colors={colors} /> : <EmptyState>{path} could not be read.</EmptyState>}
        </PanelSection>
      ))}
    </Panel>
  );
}
