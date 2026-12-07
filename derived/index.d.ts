import type { MapStore, PreinitializedMapStore, Store } from '../map/index.js'

export type DerivedField<Value extends object = any> =
  | ((value: Value) => any)
  | readonly [
      ...dependencies: (string | readonly string[])[],
      compute: (...values: any[]) => any
    ]
  | {
      compute?: (...values: any[]) => any
      calculate?: (...values: any[]) => any
      derive?: (...values: any[]) => any
      deps?: string | readonly string[]
      eq?: (oldValue: any, newValue: any, key: string) => boolean
      fn?: (...values: any[]) => any
      from?: string | readonly string[]
      get?: (...values: any[]) => any
      keys?: string | readonly string[]
      read?: (...values: any[]) => any
      sources?: string | readonly string[]
      watch?: string | readonly string[]
      on?: string | readonly string[]
    }

export type DerivedFields<Value extends object = any> =
  | DerivedField<Value>
  | readonly (readonly [string, DerivedField<Value>])[]
  | {
      [Key in keyof Value]?: DerivedField<Value>
    }
  | Record<string, DerivedField<Value>>

export type DerivedValues<Fields> = Fields extends (
  ...args: any[]
) => infer Patch
  ? Patch extends object
    ? Patch
    : Record<string, any>
  : Fields extends readonly (readonly [infer Key, infer Field])[]
    ? {
        [Name in Key & string]: Field extends (...args: any[]) => infer Value
          ? Value
          : Field extends readonly [...any[], (...args: any[]) => infer Value]
            ? Value
            : Field extends { compute: (...args: any[]) => infer Value }
              ? Value
              : any
      }
    : Fields extends Record<string, any>
      ? {
          [Key in keyof Fields]: Fields[Key] extends (
            ...args: any[]
          ) => infer Value
            ? Value
            : Fields[Key] extends readonly [
                  ...any[],
                  (...args: any[]) => infer Value
                ]
              ? Value
              : Fields[Key] extends { compute: (...args: any[]) => infer Value }
                ? Value
                : any
        }
      : Record<string, any>

export interface DerivedMapStore<
  Value extends object = any,
  Fields extends DerivedFields<Value> = any
> extends MapStore<Value & DerivedValues<Fields>> {
  readonly derivedKeys: Set<string>
  derive(fields: DerivedFields<Value>): this
  derived(fields: DerivedFields<Value>): this
}

export function derive<
  Value extends object,
  Fields extends DerivedFields<Value>
>(
  initial: Value,
  fields: Fields
): PreinitializedMapStore<Value & DerivedValues<Fields>> &
  DerivedMapStore<Value, Fields>

export function derive<
  Value extends object,
  Fields extends DerivedFields<Value>
>(
  store: Store<Value>,
  fields: Fields
): Store<Value> & DerivedMapStore<Value, Fields>

export function derivedMap<
  Value extends object,
  Fields extends DerivedFields<Value>
>(
  initial: Value,
  fields: Fields
): PreinitializedMapStore<Value & DerivedValues<Fields>> &
  DerivedMapStore<Value, Fields>

export function derivedMap<
  Fields extends DerivedFields,
  Value extends object = any
>(
  fields: Fields
): PreinitializedMapStore<Value & DerivedValues<Fields>> &
  DerivedMapStore<Value, Fields>

export {
  derivedMap as computedFields,
  derivedMap as computedMap,
  derivedMap as createDerivedMap,
  derive as derived,
  derivedMap as derivedFields,
  derivedMap as derivedStore,
  derivedMap as mapDerived,
  derivedMap as mapWithDerived,
  derivedMap as withDerived
}
