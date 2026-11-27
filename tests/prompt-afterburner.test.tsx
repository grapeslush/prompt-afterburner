import { expect, mock, test } from 'claude-code/testing'
import type { ModelCompleteInput, On } from 'claude-code'

import { clean, heldDraft } from '../hooks/text'

const BAND = {
  plugin: 'prompt-afterburner',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 12,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 12 },
    view: {},
  },
} as const

const USAGE = {
  input_tokens: 1,
  output_tokens: 1,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
}

const TYPED = { origin: { kind: 'composer' }, wait: false } as const

/**
 * Stands for the engine beneath the mod: a prompt box in memory, a model that
 * answers `reply`, and no instructions file of the person's own.
 */
const world = (
  on: On,
  options: { draft?: string; reply?: string; hasBox?: boolean } = {},
) => {
  const state = {
    box: options.draft ?? '',
    asked: [] as ModelCompleteInput[],
    sent: [] as string[],
  }
  const hasBox = options.hasBox ?? true

  mock.env(on, { HOME: '/home/someone' })
  on('fs.exists', () => ({ value: false }))
  on('command.register', () => ({ value: { command: 'master-prompt' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['terminal'] }))
  on('prompt.read', () => ({
    value: { text: state.box, cursor: state.box.length },
  }))
  on('prompt.fill', (_, e) => {
    if (!hasBox) {
      return { isFilled: false, refusal: 'no_composer' }
    }

    state.box = e.mode === 'replace' ? e.text : state.box + e.text

    return { isFilled: true }
  })
  on('model.complete', (_, e) => {
    state.asked.push(e)

    return {
      value: {
        isAnswered: true,
        text: options.reply ?? 'REWRITTEN',
        usage: USAGE,
      },
    }
  })
  on('prompt.submit', (_, e) => {
    state.sent.push(e.text)

    return { text: e.text }
  })

  return state
}

test('a press rewrites the draft in place, and Undo puts it back', async ($, on) => {
  // The hooks beneath the mod are registered once, before the first call.
  const state = world(on)

  for (const surface of ['terminal', 'desktop'] as const) {
    state.box = 'fix the login bug'
    state.asked.length = 0
    const ui = await $.ui.mount({ ...BAND, surface })

    await ui.press({ key: 'master' })

    expect(state.box).toBe('REWRITTEN')
    expect(state.asked).toHaveLength(1)
    expect(state.asked[0]?.model).toBe('claude-fable-5-2')
    expect(state.asked[0]?.effort).toBe('medium')
    expect(state.asked[0]?.system).toContain('You are a prompt editor')
    expect(state.asked[0]?.prompt).toContain(
      '<draft>\nfix the login bug\n</draft>',
    )

    await ui.press({ key: 'undo' })

    expect(state.box).toBe('fix the login bug')
    expect(await ui.find({ key: 'undo' })).toBeUndefined()
    await ui.unmount()
  }
})

test('an empty box asks nothing of the model and says why', async ($, on) => {
  const state = world(on)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })

  await ui.press({ key: 'master' })

  expect(state.asked).toHaveLength(0)
  expect(await ui.find({ type: 'Text', text: /Type your prompt first/ })).toBeDefined()
  await ui.unmount()
})

test('a prompt ending in the trigger is held, rewritten and put in the box', async ($, on) => {
  const clock = mock.clock(on)
  const state = world(on)

  const held = await $.prompt.submit({ ...TYPED, text: 'make a landing page ++' })
  await clock.settle()

  expect(held.drop).toContain('Master Prompt is rewriting your draft')
  expect(state.sent).toEqual([])
  expect(state.asked[0]?.prompt).toContain(
    '<draft>\nmake a landing page\n</draft>',
  )
  expect(state.box).toBe('REWRITTEN')
})

test('a prompt that only ends like the trigger is sent as typed', async ($, on) => {
  const state = world(on)

  const sent = await $.prompt.submit({ ...TYPED, text: 'port it to C++' })

  expect(sent.text).toBe('port it to C++')
  expect(state.asked).toHaveLength(0)
})

test('with no prompt box to fill, the rewrite waits in the band for Send', async ($, on) => {
  const clock = mock.clock(on)
  const state = world(on, { hasBox: false })

  await $.prompt.submit({ ...TYPED, text: 'write the release notes ++' })
  await clock.settle()

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: /REWRITTEN/ })).toBeDefined()
  await ui.press({ key: 'send' })

  expect(state.sent).toEqual(['REWRITTEN'])
  expect(await ui.find({ key: 'send' })).toBeUndefined()
  await ui.unmount()
})

test('the command rewrites its arguments into the box', async ($, on) => {
  const clock = mock.clock(on)
  const state = world(on)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ran = await $.command.run({
    command: 'master-prompt',
    args: 'tidy the README',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  await clock.settle()

  expect(ran.text).toContain('rewriting your draft')
  expect(state.box).toBe('REWRITTEN')
})

test('a reply in a code fence lands without the fence', () => {
  expect(clean('```\nDo the thing.\n```')).toBe('Do the thing.')
  expect(clean('  Do the thing.  ')).toBe('Do the thing.')
  expect(clean('```sh\nls\n```\nthen\n```sh\npwd\n```')).toBe(
    '```sh\nls\n```\nthen\n```sh\npwd\n```',
  )
})

test('the trigger counts only after a space', () => {
  expect(heldDraft('add tests ++', '++')).toBe('add tests')
  expect(heldDraft('add tests\n++  ', '++')).toBe('add tests')
  expect(heldDraft('port it to C++', '++')).toBe('')
  expect(heldDraft('++', '++')).toBe('')
  expect(heldDraft('add tests ++', '')).toBe('')
})
