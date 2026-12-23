/**
 * Helpers for writing `matter.config.ts` and component definitions with
 * types. All of them are optional: Matter reads plain objects.
 */
import type { ReactNode } from "react";
import type { Where } from "./shared/bridge.ts";
import type { MatterConfig, Theme } from "./shared/config.ts";
import type { Control, Definition } from "./shared/definitions.ts";

export type { MatterConfig } from "./shared/config.ts";
export type { Control, Definition, State } from "./shared/definitions.ts";
export type { Board, Item } from "./shared/board.ts";
export type { Where } from "./shared/bridge.ts";

/** What a wrapper is given. `D` is your own definition type, when it holds fields of your own. */
export interface WrapperProps<D = Definition> {
  children?: ReactNode;
  definition: D;
  theme: Theme | undefined;
  where: Where;
}

export function defineConfig(config: MatterConfig): MatterConfig {
  return config;
}

type Values<C> = { [K in keyof C]: C[K] extends { value: infer V } ? V : never };

/** A definition whose `render` knows the type of every control. */
export function component<C extends Record<string, Control>>(
  definition: Omit<Definition, "controls" | "render"> & {
    controls?: C;
    render?: (values: Values<C>, set: (patch: Partial<Values<C>>) => void) => ReturnType<NonNullable<Definition["render"]>>;
  },
): Definition {
  return definition as unknown as Definition;
}

export const select = <const T extends string>(options: readonly T[], value: T = options[0] as T) => ({ type: "select" as const, options, value });
export const text = (value = "") => ({ type: "text" as const, value });
export const toggle = (value = false) => ({ type: "toggle" as const, value });
export const number = (value = 0, min?: number, max?: number, step?: number) => ({ type: "number" as const, value, ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }), ...(step === undefined ? {} : { step }) });
