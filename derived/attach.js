let functionNames = ['compute', 'get', 'calculate', 'derive', 'read', 'fn']
let dependencyNames = ['deps', 'from', 'keys', 'sources', 'watch', 'on']

let isFunction = value => typeof value === 'function'

let normalizeDependencies = dependencies => {
  if (typeof dependencies === 'undefined') return
  if (typeof dependencies === 'string') return [dependencies]
  if (Array.isArray(dependencies)) {
    let result = []
    for (let dependency of dependencies) {
      if (Array.isArray(dependency)) {
        result.push(...dependency)
      } else {
        result.push(dependency)
      }
    }
    return result
  }
  return [dependencies]
}

let isField = value =>
  isFunction(value) ||
  (Array.isArray(value) && value.some(isFunction)) ||
  (value && typeof value === 'object' && Boolean(findFunction(value)))

let findFunction = object => {
  for (let name of functionNames) {
    if (isFunction(object[name])) return object[name]
  }
  for (let name in object) {
    if (isFunction(object[name])) return object[name]
  }
}

let findDependencies = object => {
  for (let name of dependencyNames) {
    if (name in object) return normalizeDependencies(object[name])
  }
}

let normalizeField = (key, field) => {
  if (isFunction(field)) return { compute: field, key }

  if (Array.isArray(field)) {
    let index = field.findIndex(isFunction)
    if (index === -1) throw new TypeError(`Missing derive function for ${key}`)
    return {
      compute: field[index],
      deps: normalizeDependencies(field.slice(0, index)),
      key
    }
  }

  if (field && typeof field === 'object') {
    let compute = findFunction(field)
    if (!compute) throw new TypeError(`Missing derive function for ${key}`)
    return {
      compute,
      deps: findDependencies(field),
      eq: isFunction(field.eq) ? field.eq : undefined,
      key
    }
  }

  throw new TypeError(`Invalid derived field ${key}`)
}

let unwrapFields = fields => {
  if (
    fields &&
    typeof fields === 'object' &&
    !Array.isArray(fields) &&
    !isFunction(fields)
  ) {
    for (let name of ['derived', 'computed', 'fields', 'derive']) {
      if (name in fields) return fields[name]
    }
  }
  return fields
}

let normalizeFields = fields => {
  fields = unwrapFields(fields)

  if (isFunction(fields)) {
    return { fields: [], patches: [{ compute: fields }] }
  }

  if (Array.isArray(fields)) {
    let entries = fields
    if (
      fields.length === 2 &&
      typeof fields[0] === 'string' &&
      (isFunction(fields[1]) || Array.isArray(fields[1]))
    ) {
      entries = [fields]
    }
    return {
      fields: entries.map(entry => normalizeField(entry[0], entry[1])),
      patches: []
    }
  }

  if (fields && typeof fields === 'object') {
    return {
      fields: Object.keys(fields).map(key => normalizeField(key, fields[key])),
      patches: []
    }
  }

  return { fields: [], patches: [] }
}

export let looksLikeFields = value => {
  if (isFunction(value)) return true
  if (Array.isArray(value)) {
    return (
      value.length > 0 &&
      value.every(entry => Array.isArray(entry) && entry[0] !== undefined)
    )
  }
  if (value && typeof value === 'object') {
    let keys = Object.keys(value)
    return keys.length > 0 && keys.every(key => isField(value[key]))
  }
  return false
}

let evaluate = (spec, state, store) => {
  if (spec.deps) {
    return spec.compute(...spec.deps.map(key => state[key]), state, store)
  }
  return spec.compute(state, store)
}

let sameValue = ($store, spec, key, oldValue, newValue) => {
  if (spec?.eq) return spec.eq(oldValue, newValue, key)
  if ($store.eqKey) return $store.eqKey(oldValue, newValue, key)
  return Object.is(oldValue, newValue)
}

let sameObject = ($store, specs, oldValue, newValue) => {
  let oldKeys = Object.keys(oldValue)
  let newKeys = Object.keys(newValue)
  if (oldKeys.length !== newKeys.length) return false

  for (let key of newKeys) {
    if (!(key in oldValue)) return false
    if (!sameValue($store, specs.get(key), key, oldValue[key], newValue[key])) {
      return false
    }
  }
  return true
}

export let attachDerivedFields = ($store, fields) => {
  if (!$store.derivedKeys) {
    Object.defineProperty($store, 'derivedKeys', {
      configurable: true,
      value: new Set()
    })
  }

  let normalized = normalizeFields(fields)
  let data = $store.derivedData || {
    fieldSpecs: [],
    patchSpecs: [],
    specs: new Map()
  }

  data.fieldSpecs.push(...normalized.fields)
  data.patchSpecs.push(...normalized.patches)
  for (let spec of normalized.fields) {
    data.specs.set(spec.key, spec)
    $store.derivedKeys.add(spec.key)
  }

  Object.defineProperty($store, 'derivedData', {
    configurable: true,
    value: data
  })

  if ($store.derivedAttached) {
    let oldValue = $store.value
    $store.derivedRecompute()
    if (!sameObject($store, data.specs, oldValue, $store.value)) {
      $store.notify(oldValue)
    }
    return $store
  }

  let rawValue = $store.value
  let pending = false
  let computing = false
  let dirty = new Set()

  let computeInto = state => {
    let next = { ...state }
    let changed = false

    for (let spec of data.fieldSpecs) {
      let value = evaluate(spec, next, $store)
      let key = spec.key
      if (!(key in next) || !sameValue($store, spec, key, next[key], value)) {
        changed = true
      }
      next[key] = value
    }

    for (let spec of data.patchSpecs) {
      let patch = evaluate(spec, next, $store)
      if (patch && typeof patch === 'object') {
        for (let key of Object.keys(patch)) {
          $store.derivedKeys.add(key)
          if (
            !(key in next) ||
            !sameValue($store, data.specs.get(key), key, next[key], patch[key])
          ) {
            changed = true
          }
          next[key] = patch[key]
        }
      }
    }

    return { changed, next }
  }

  let mark = sourceKey => {
    let changedKeys = new Set([sourceKey])
    let changed = true

    while (changed) {
      changed = false
      for (let spec of data.fieldSpecs) {
        if (
          !dirty.has(spec) &&
          (!spec.deps || spec.deps.some(key => changedKeys.has(key)))
        ) {
          dirty.add(spec)
          if (spec.key !== sourceKey && !changedKeys.has(spec.key)) {
            changedKeys.add(spec.key)
            changed = true
          }
        }
      }
    }

    if (data.patchSpecs.length) {
      for (let spec of data.patchSpecs) dirty.add(spec)
    }
    pending = true
  }

  let flush = () => {
    if (!pending || computing) return
    pending = false

    let oldValue = rawValue
    let next = { ...oldValue }
    let changed = false

    computing = true
    try {
      for (let spec of data.fieldSpecs) {
        if (!dirty.has(spec)) continue
        let value = evaluate(spec, next, $store)
        if (
          !(spec.key in next) ||
          !sameValue($store, spec, spec.key, next[spec.key], value)
        ) {
          changed = true
        }
        next[spec.key] = value
      }

      for (let spec of data.patchSpecs) {
        if (!dirty.has(spec)) continue
        let patch = evaluate(spec, next, $store)
        if (patch && typeof patch === 'object') {
          for (let key of Object.keys(patch)) {
            $store.derivedKeys.add(key)
            if (
              !(key in next) ||
              !sameValue(
                $store,
                data.specs.get(key),
                key,
                next[key],
                patch[key]
              )
            ) {
              changed = true
            }
            next[key] = patch[key]
          }
        }
      }
    } finally {
      computing = false
      dirty.clear()
    }

    if (changed) rawValue = next
  }

  Object.defineProperty($store, 'value', {
    configurable: true,
    get() {
      if (!computing) flush()
      return rawValue
    },
    set(value) {
      rawValue = value
    }
  })

  let originListen = $store.listen
  let originSubscribe = $store.subscribe
  let originGet = $store.get

  let wrap = listener => (_, oldValue, changedKey) => {
    if (!computing) flush()
    listener(rawValue, oldValue, changedKey)
  }

  $store.listen = listener => originListen.call($store, wrap(listener))
  $store.subscribe = listener => originSubscribe.call($store, wrap(listener))
  $store.get = () => {
    let value = originGet.call($store)
    if (!computing) flush()
    return rawValue
  }

  $store.setKey = (key, value) => {
    if ($store.derivedKeys.has(key)) return

    let oldValue = rawValue
    let next
    if (typeof value === 'undefined' && key in rawValue) {
      next = { ...rawValue }
      delete next[key]
    } else if (!$store.eqKey(rawValue[key], value, key)) {
      next = { ...rawValue, [key]: value }
    } else {
      return
    }

    rawValue = next
    mark(key)
    $store.notify(oldValue, key)
  }

  $store.set = newValue => {
    let oldValue = rawValue
    let state = {}
    if (newValue && typeof newValue === 'object') {
      for (let key of Object.keys(newValue)) {
        if (!$store.derivedKeys.has(key)) state[key] = newValue[key]
      }
    }

    let result = computeInto(state)
    pending = false
    dirty.clear()
    if (!sameObject($store, data.specs, oldValue, result.next)) {
      rawValue = result.next
      $store.notify(oldValue)
    }
  }

  $store.setKeys = patch => {
    if (!patch || typeof patch !== 'object') return

    let oldValue = rawValue
    let next = { ...rawValue }
    let changed = false
    let keys = []

    for (let key of Object.keys(patch)) {
      if ($store.derivedKeys.has(key)) continue
      if (typeof patch[key] === 'undefined' && key in next) {
        delete next[key]
        changed = true
        keys.push(key)
      } else if (!$store.eqKey(next[key], patch[key], key)) {
        next[key] = patch[key]
        changed = true
        keys.push(key)
      }
    }

    if (!changed) return

    rawValue = next
    for (let key of keys) mark(key)
    $store.notify(oldValue)
  }

  $store.update = updater => {
    $store.setKeys(updater(rawValue))
  }

  $store.derivedRecompute = () => {
    computing = true
    try {
      let result = computeInto(rawValue)
      if (result.changed) rawValue = result.next
    } finally {
      computing = false
    }
  }

  $store.derive = nextFields => attachDerivedFields($store, nextFields)
  $store.derived = $store.derive

  let initial = computeInto(rawValue)
  rawValue = initial.next
  $store.init = rawValue
  $store.derivedAttached = true
  return $store
}
