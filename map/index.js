import { atom } from '../atom/index.js'
import { attachDerivedFields } from '../derived/attach.js'

/* @__NO_SIDE_EFFECTS__ */
export const map = (initial = {}, fields) => {
  let $map = atom(initial)
  $map.eqKey = Object.is

  $map.setKey = function (key, value) {
    let oldMap = $map.value
    if (typeof value === 'undefined' && key in $map.value) {
      $map.value = { ...$map.value }
      delete $map.value[key]
      $map.notify(oldMap, key)
    } else if (!$map.eqKey($map.value[key], value, key)) {
      $map.value = {
        ...$map.value,
        [key]: value
      }
      $map.notify(oldMap, key)
    }
  }

  $map.derive = nextFields => attachDerivedFields($map, nextFields)
  $map.derived = $map.derive
  if (fields !== undefined) attachDerivedFields($map, fields)

  return $map
}
