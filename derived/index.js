import { attachDerivedFields, looksLikeFields } from './attach.js'
import { map } from '../map/index.js'

/* @__NO_SIDE_EFFECTS__ */
export let derivedMap = (initial = {}, fields) => {
  let state = initial
  let specs = fields

  if (typeof specs === 'undefined' && looksLikeFields(state)) {
    specs = state
    state = {}
  } else if (
    typeof specs !== 'undefined' &&
    looksLikeFields(state) &&
    !looksLikeFields(specs)
  ) {
    ;[state, specs] = [specs, state]
  }

  let $store = map(state)
  if (typeof specs !== 'undefined') attachDerivedFields($store, specs)
  return $store
}

/* @__NO_SIDE_EFFECTS__ */
export let derive = (first, second, ...rest) => {
  if (
    first &&
    typeof first === 'object' &&
    isFunction(first.get) &&
    isFunction(first.listen)
  ) {
    attachDerivedFields(first, second)
    return first
  }
  return derivedMap(first, second, ...rest)
}

let isFunction = value => typeof value === 'function'

export {
  derivedMap as computedFields,
  derivedMap as computedMap,
  derivedMap as createDerivedMap,
  derivedMap as derivedFields,
  derivedMap as derivedStore,
  derivedMap as mapDerived,
  derivedMap as mapWithDerived,
  derivedMap as withDerived,
  derive as derived
}
