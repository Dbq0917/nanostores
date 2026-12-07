import { deepStrictEqual, equal } from 'node:assert'
import { test } from 'node:test'

import {
  batch,
  computed,
  derivedMap,
  listenKeys,
  map,
  type StoreValue
} from '../index.js'

let card = () => ({
  body: 'Long body text',
  count: 0,
  first: 'Ada',
  last: 'Lovelace',
  title: ''
})

test('calculates derived keys before the first subscriber', () => {
  let $card = derivedMap(card(), {
    count: state => state.body.length,
    summary: state => state.body.slice(0, 4),
    title: state => `${state.first} ${state.last}`
  })

  deepStrictEqual($card.get(), {
    body: 'Long body text',
    count: 14,
    first: 'Ada',
    last: 'Lovelace',
    summary: 'Long',
    title: 'Ada Lovelace'
  })

  $card.setKey('first', 'Grace')

  equal($card.lc, 0)
  equal($card.get().title, 'Grace Lovelace')

  $card.setKey('last', 'Hopper')
  equal($card.get().title, 'Grace Hopper')
})

test('updates derived keys stored in the same map value', () => {
  let values: string[] = []
  let keys: (string | undefined)[] = []

  let $card = derivedMap(card(), {
    count: state => state.body.length,
    summary: state => state.body.slice(0, 4),
    title: state => `${state.first} ${state.last}`
  })

  $card.listen((value, oldValue, key) => {
    values.push(value.title)
    keys.push(key)
  })

  $card.setKey('first', 'Grace')

  deepStrictEqual(values, ['Grace Lovelace'])
  deepStrictEqual(keys, ['first'])
  equal($card.get().title, 'Grace Lovelace')
  equal($card.get().summary, 'Long')
  equal($card.get().count, 14)
})

test('notifies listeners of derived keys through listenKeys', () => {
  let $card = derivedMap(card(), {
    title: state => `${state.first} ${state.last}`
  })
  let values: string[] = []

  listenKeys($card, ['title'], value => {
    values.push(value.title)
  })

  $card.setKey('last', 'Hopper')
  deepStrictEqual(values, ['Ada Hopper'])

  $card.setKey('body', 'Other')
  deepStrictEqual(values, ['Ada Hopper'])
})

test('ignores direct writes to derived keys', () => {
  let calls = 0
  let $card = derivedMap(card(), {
    title: state => {
      calls += 1
      return `${state.first} ${state.last}`
    }
  })
  let changes = 0

  $card.listen(() => {
    changes += 1
  })
  calls = 0

  $card.setKey('title', 'Wrong')
  equal($card.get().title, 'Ada Lovelace')
  equal(changes, 0)
  equal(calls, 0)

  $card.set({ ...card(), title: 'Wrong' })
  equal($card.get().title, 'Ada Lovelace')
  equal(calls, 1)
})

test('does not notify when a derived value stays the same', () => {
  let $card = derivedMap(card(), {
    summary: state => state.body.slice(0, 4)
  })
  let summaries: string[] = []

  listenKeys($card, ['summary'], value => {
    summaries.push(value.summary)
  })

  $card.setKey('body', 'Longer body text')
  deepStrictEqual(summaries, [])

  $card.setKey('body', 'Short')
  deepStrictEqual(summaries, ['Shor'])
})

test('recomputes once for several source keys in one batch', () => {
  let calls = 0
  let $card = derivedMap(card(), {
    title: state => {
      calls += 1
      return `${state.first} ${state.last}`
    }
  })
  let values: string[] = []

  $card.listen(value => {
    values.push(value.title)
  })
  calls = 0

  batch(() => {
    $card.setKey('first', 'Grace')
    $card.setKey('last', 'Hopper')
  })

  equal(calls, 1)
  deepStrictEqual(values, ['Grace Hopper'])
  equal($card.get().title, 'Grace Hopper')
})

test('keeps downstream computed stores on their final value in a batch', () => {
  let calls = 0
  let $card = derivedMap(card(), {
    title: state => `${state.first} ${state.last}`
  })
  let $title = computed($card, value => {
    calls += 1
    return value.title
  })
  let values: string[] = []

  let unbind = $title.subscribe(value => {
    values.push(value)
  })
  calls = 0

  batch(() => {
    $card.setKey('first', 'Grace')
    $card.setKey('last', 'Hopper')
  })

  equal(calls, 1)
  deepStrictEqual(values, ['Ada Lovelace', 'Grace Hopper'])
  unbind()
})

test('accepts dependency lists and patch functions', () => {
  let $card = derivedMap(
    { first: 'Ada', last: 'Lovelace' },
    {
      title: ['first', 'last', (first, last) => `${first} ${last}`]
    }
  )
  let $patch = derivedMap({ first: 'Ada', last: 'Lovelace' }, state => ({
    short: state.first[0]! + state.last[0]!,
    title: `${state.first} ${state.last}`
  }))

  equal($card.get().title, 'Ada Lovelace')
  equal($patch.get().title, 'Ada Lovelace')
  equal($patch.get().short, 'AL')
})

test('works with map stores and adds derived fields later', () => {
  let $card = map<{ first: string; last: string; title?: string }>({
    first: 'Ada',
    last: 'Lovelace'
  })
  $card.derive({
    title: (state: { first: string; last: string }) =>
      `${state.first} ${state.last}`
  })

  equal($card.get().title, 'Ada Lovelace')
  $card.setKey('last', 'Hopper')
  equal($card.get().title, 'Ada Hopper')
})

test('has types for derived values', () => {
  let $card = derivedMap(
    { first: 'Ada', last: 'Lovelace' },
    {
      count: (state: { first: string }) => state.first.length,
      title: (state: { first: string; last: string }) =>
        `${state.first} ${state.last}`
    }
  )
  let value: StoreValue<typeof $card> = $card.get()
  equal(value.title, 'Ada Lovelace')
  equal(value.count, 3)
})
