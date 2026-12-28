import { expect, test } from 'claude-code/testing'

import type { Engine } from 'claude-code/testing'
import type { On, TurnStepInput } from 'claude-code'

import { asksUltrathink, levelOf, parseSwitch, parseVerdict } from './register'

test('parses the verdict word from the classifier reply', () => {
  expect(parseVerdict('careful')).toBe('careful')
  expect(parseVerdict(' Long.\n')).toBe('long')
  expect(parseVerdict('Verdict: quick')).toBe('quick')
  expect(parseVerdict('unknown')).toBe(undefined)
  expect(parseVerdict('This is no longer a normal request')).toBe('normal')
  expect(parseVerdict('long, or maybe normal')).toBe(undefined)
})

test('starts from the session level and leaves it only for a reason', () => {
  expect(levelOf('quick', 'medium')).toBe('low')
  expect(levelOf('normal', 'medium')).toBe('medium')
  expect(levelOf('careful', 'medium')).toBe('high')
  expect(levelOf('long', 'medium')).toBe('xhigh')
  expect(levelOf('max', 'medium')).toBe('max')
  expect(levelOf('normal', 'high')).toBe('high')
  expect(levelOf('careful', 'xhigh')).toBe('xhigh')
})

test('moves a follow-up one step at most and never up to max', () => {
  expect(levelOf('same', 'medium', 'high')).toBe('high')
  expect(levelOf('more', 'medium', 'medium')).toBe('high')
  expect(levelOf('more', 'medium', 'xhigh')).toBe('xhigh')
  expect(levelOf('more', 'medium', 'max')).toBe('max')
  expect(levelOf('less', 'medium', 'high')).toBe('medium')
  expect(levelOf('less', 'medium', 'low')).toBe('low')
  expect(levelOf('same', 'medium')).toBe('medium')
})

test('finds the ultrathink keyword', () => {
  expect(asksUltrathink('この設計を ultrathink で見直して')).toBe(true)
  expect(asksUltrathink('think hard')).toBe(false)
})

test('parses on and off', () => {
  expect(parseSwitch(' on ')).toBe(true)
  expect(parseSwitch('OFF')).toBe(false)
  expect(parseSwitch('')).toBe(undefined)
})

const step = async ($: Engine, input: Partial<TurnStepInput> & { turnId: string }) => {
  for await (const _chunk of $.turn.step({ index: 0, messageCount: 1, model: 'claude-opus-5-5', effort: 'medium', ...input })) {
  }
}

const recordSteps = (on: On) => {
  const sent: (TurnStepInput['effort'])[] = []

  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* ($, e) {
    sent.push(e.effort)

    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
  })

  return sent
}

const recordAsked = (on: On, reply: () => string) => {
  const asked: string[] = []

  on('model.complete', ($, e) => {
    asked.push(e.prompt)

    return { value: { isAnswered: true, text: reply(), usage: { input_tokens: 1, output_tokens: 1 } } } as never
  })

  return asked
}

test('sets every main step of a turn to the classified level and leaves subagents alone', async ($, on) => {
  const store = new Map<string, unknown>()
  let reply = 'careful'
  const sent = recordSteps(on)
  const asked = recordAsked(on, () => reply)

  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('command.register', ($, e) => ({ value: { command: e } }) as never)
  on('store.get', ($, e) => ({ value: store.get(e.key) }))
  on('store.set', ($, e) => {
    store.set(e.key, e.value)

    return { value: undefined }
  })
  on('turn.complete', () => ({ text: '' }))

  await $.session.start({ source: 'startup', cwd: '/tmp' } as never)

  await $.turn.start({ turnId: 't1', text: 'Design and build a new plugin system' })
  await step($, { turnId: 't1' })
  await step($, { turnId: 't1', index: 1 })
  await step($, { turnId: 't1', agentId: 'a1' })
  expect(sent).toEqual(['high', 'high', 'medium'])
  expect(asked.length).toBe(1)
  expect(asked[0]).toContain('Design and build a new plugin system')

  reply = 'quick'
  await $.turn.start({ turnId: 't2', text: 'hi' })
  await step($, { turnId: 't2' })
  expect(sent.at(-1)).toBe('low')

  await $.turn.start({ turnId: 't3', text: '' })
  await step($, { turnId: 't3' })
  expect(sent.at(-1)).toBe('high')
  expect(asked.length).toBe(2)

  await $.command.run({ command: 'auto-effort', args: 'off' } as never)
  await $.turn.start({ turnId: 't4', text: 'prove the Riemann hypothesis' })
  await step($, { turnId: 't4' })
  expect(sent.at(-1)).toBe('medium')
  expect(asked.length).toBe(2)
})

test('keeps the level through a conversation and respects levels set elsewhere', async ($, on) => {
  let reply = 'careful'
  const sent = recordSteps(on)
  const asked = recordAsked(on, () => reply)

  on('store.get', () => ({ value: undefined }))

  const model = 'claude-test-conversation'
  await $.turn.start({ turnId: 'c1', text: 'ログインのバグを直して' })
  await step($, { turnId: 'c1', model })
  expect(sent.at(-1)).toBe('high')
  expect(asked.at(-1)).toContain('Conversation: just started')

  reply = 'same'
  await $.turn.start({ turnId: 'c2', text: 'はい' })
  await step($, { turnId: 'c2', model })
  expect(sent.at(-1)).toBe('high')
  expect(asked.at(-1)).toContain('Conversation: ongoing')

  reply = 'more'
  await $.turn.start({ turnId: 'c3', text: 'テストが未実行です' })
  await step($, { turnId: 'c3', model })
  expect(sent.at(-1)).toBe('xhigh')

  await $.turn.start({ turnId: 'c4', text: 'ultrathink で見直して' })
  await step($, { turnId: 'c4', model })
  expect(sent.at(-1)).toBe('medium')
  expect(asked.length).toBe(3)

  reply = 'quick'
  await $.turn.start({ turnId: 'c4b', text: 'この関数は何？' })
  await step($, { turnId: 'c4b', model })
  expect(sent.at(-1)).toBe('low')

  reply = 'same'
  await $.turn.start({ turnId: 'c5', text: '続けて' })
  await step($, { turnId: 'c5', model })
  await step($, { turnId: 'c5', model, index: 1, effort: 'low' })
  await step($, { turnId: 'c5', model, index: 2 })
  expect(sent.slice(-3)).toEqual(['xhigh', 'low', 'xhigh'])

  await $.turn.start({ turnId: 'c6', text: '続けて' })
  await step($, { turnId: 'c6', model: 'claude-test-other' })
  expect(sent.at(-1)).toBe('medium')
  expect(asked.at(-1)).toContain('Conversation: just started')

  await $.turn.start({ turnId: 'c7', text: '続けて' })
  await step($, { turnId: 'c7', model, effort: 42 })
  expect(sent.at(-1)).toBe(42)
})

test('forgets the level of earlier work when the classifier fails, the session ends or a turn runs while off', async ($, on) => {
  let reply = 'max'
  let enabled = true
  const sent = recordSteps(on)
  const asked = recordAsked(on, () => reply)

  on('store.get', () => ({ value: enabled }))
  on('session.end', ($, e) => ({ sessionId: e.sessionId }))

  const model = 'claude-test-forget'
  const run = async (turnId: string, text: string) => {
    await $.turn.start({ turnId, text })
    await step($, { turnId, model })
  }

  await run('f1', 'max で調べて')
  expect(sent.at(-1)).toBe('max')

  reply = 'unknown'
  await run('f2', '別の画面を作って')
  expect(sent.at(-1)).toBe('medium')

  reply = 'same'
  await run('f3', '続けて')
  expect(sent.at(-1)).toBe('medium')

  reply = 'max'
  await run('f4', 'max で調べて')
  await $.session.end({ reason: 'clear', sessionId: 's1', resume: { id: 's1' } } as never)

  reply = 'same'
  await run('f5', 'もう少し短くして')
  expect(sent.at(-1)).toBe('medium')
  expect(asked.at(-1)).toContain('Conversation: just started')

  reply = 'max'
  await run('f6', 'max で調べて')
  enabled = false
  await run('f7', '別の画面を作って')
  expect(sent.at(-1)).toBe('medium')

  enabled = true
  reply = 'same'
  await run('f8', '続けて')
  expect(sent.at(-1)).toBe('medium')
  expect(asked.at(-1)).toContain('Conversation: just started')
})

test('keeps the session level when the classifier gives no level', async ($, on) => {
  const sent = recordSteps(on)

  on('store.get', () => ({ value: undefined }))
  on('model.complete', () => ({ value: { isAnswered: false, reason: 'aborted', usage: { input_tokens: 0, output_tokens: 0 } } }) as never)

  await $.turn.start({ turnId: 't1', text: 'fix the bug' })
  await step($, { turnId: 't1', effort: 'xhigh' })
  expect(sent).toEqual(['xhigh'])
})
