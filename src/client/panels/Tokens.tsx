import { Fragment, useMemo, useState } from "react";
import { formatLike, fromHex, toHex } from "../../shared/color.ts";
import type { Theme } from "../../shared/config.ts";
import { parseTokens, tokenTable, type Token, type TokenColumn, type TokenRow, type TokenTable } from "../../shared/tokens.ts";
import { resolveColors, type Resolved } from "../app/colors.ts";
import { foldOf } from "../app/sidebar.ts";
import { useStore, type TokenEdit } from "../app/store.ts";
import { editKey, editToken } from "../app/tokens.ts";
import { ColorField, EmptyState, PanelBar, PanelSection, Scroll, TextField } from "../ui/index.ts";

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

interface FieldProps {
  path: string;
  token: Token;
  column: TokenColumn;
  edit: TokenEdit | undefined;
  color: Resolved | undefined;
}

/** One value of one token: a color with its swatch, or anything else as text. */
function ValueField({ path, token, column, edit, color }: FieldProps) {
  const label = `${token.name}, ${column.label}`;
  const value = edit?.value ?? token.value;
  const change = (next: string) => editToken(path, token, next);
  if (!color) return <TextField label={label} value={value} onChange={change} />;
  return (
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
  );
}

/** Every column any of the files has, the page's own values first. With two of them each token has its values side by side, under the names of the two. */
function allColumns(sheets: readonly Sheet[]): readonly TokenColumn[] {
  const byKey = new Map<string, TokenColumn>();
  for (const { table } of sheets) for (const column of table?.columns ?? []) if (!byKey.has(column.key)) byKey.set(column.key, column);
  return [...byKey.values()].toSorted((a, b) => Number(b.key === "") - Number(a.key === ""));
}

interface RowProps {
  path: string;
  row: TokenRow;
  table: TokenTable;
  columns: readonly TokenColumn[];
  edits: Readonly<Record<string, TokenEdit>>;
  colors: ReadonlyMap<string, Resolved>;
}

/**
 * One token: its name on a line of its own, so none is cut off, and its
 * values under it. A value the page sets and no theme changes is the value
 * in every theme, so its field is as wide as the row. With more than two
 * columns there is no room for them side by side, and each value has a line
 * with its column's name on it. A value changed and not saved is marked.
 */
function Row({ path, row, table, columns, edits, colors }: RowProps) {
  const values = columns.map((column) => ({ column, token: row.cells[table.columns.findIndex((own) => own.key === column.key)] }));
  const everywhere = values.every(({ column, token }) => (column.key === "") === (token !== undefined));
  const listed = columns.length > 2 && !everywhere;
  const shown = everywhere || listed ? values.filter(({ token }) => token) : values;
  return (
    <div className="m-token" role="group" aria-label={row.name}>
      <span className="m-token-name" title={row.note}>
        {row.name}
      </span>
      <div className="m-token-values" data-listed={listed}>
        {shown.map(({ column, token }) => {
          if (!token) return <span key={column.key} />;
          const key = editKey(path, token);
          return (
            <span key={column.key} className="m-token-value" data-changed={edits[key] !== undefined}>
              {listed && (
                <span className="m-property-label" title={column.label}>
                  {column.label}
                </span>
              )}
              <ValueField path={path} token={token} column={column} edit={edits[key]} color={colors.get(key)} />
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The project's design tokens: every custom property in the stylesheets the
 * config names, with its value in each theme. A change shows on every
 * component at once, and is written to its file only on Save, which is at the
 * bottom of the panel while anything is unsaved.
 */
export function Tokens() {
  const { files, edits } = useStore((state) => state.tokens);
  const folded = useStore((state) => state.folded);
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  const sheets = useMemo(() => files.map((file): Sheet => ({ path: file.path, ...(file.text === undefined ? {} : { table: tokenTable(parseTokens(file.text), themes) }) })), [files, themes]);
  const colors = useColors(sheets, edits);
  const columns = allColumns(sheets);

  const groupsOf = ({ path, table }: Sheet) => {
    if (!table) return <EmptyState>{path} could not be read.</EmptyState>;
    if (table.groups.length === 0) return <EmptyState>No custom properties in {path}.</EmptyState>;
    return table.groups.map((group) => (
      <PanelSection key={group.title} {...(group.title ? { title: group.title, fold: foldOf(folded, `tokens:${path}:${group.title}`) } : {})}>
        {group.rows.map((row) => (
          <Row key={row.name} path={path} row={row} table={table} columns={columns} edits={edits} colors={colors} />
        ))}
      </PanelSection>
    ));
  };

  return (
    <>
      {columns.length === 2 && (
        <PanelBar>
          <div className="m-token-columns">
            {columns.map((column) => (
              <span key={column.key} title={column.label}>
                {column.label}
              </span>
            ))}
          </div>
        </PanelBar>
      )}
      <Scroll className="m-tokens">
        {sheets.length > 1
          ? sheets.map((sheet) => (
              <PanelSection key={sheet.path} title={sheet.path} fold={foldOf(folded, `tokens:${sheet.path}`)}>
                {groupsOf(sheet)}
              </PanelSection>
            ))
          : sheets.map((sheet) => <Fragment key={sheet.path}>{groupsOf(sheet)}</Fragment>)}
      </Scroll>
    </>
  );
}
