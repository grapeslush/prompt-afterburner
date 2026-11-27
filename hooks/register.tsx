import { atom, read, update } from 'claude-code'
import type { Hook, ModelEffort, Register } from 'claude-code'

import type { Phase } from '../types'
import { INSTRUCTIONS } from './instructions'
import { clean, heldDraft } from './text'

type Engine = Parameters<Hook<'session.start'>>[0]

/** The mod's options as `register` read them. */
type Settings = { model: string; effort: ModelEffort; trigger: string }

const COMMAND = 'master-prompt'
const DEFAULT_MODEL = 'claude-fable-5-2'
const EFFORTS: readonly ModelEffort[] = ['low', 'medium', 'high', 'xhigh', 'max']
const TIMEOUT_MS = 180_000
const HELD =
  'Master Prompt is rewriting your draft. The new version will appear in the prompt box for you to review.'

const idle: Phase = 'idle'
const noText: string | null = null

const phase = atom({ plugin: 'prompt-afterburner', key: 'phase' } as const, idle)
const original = atom(
  { plugin: 'prompt-afterburner', key: 'original' } as const,
  noText,
)
const pending = atom(
  { plugin: 'prompt-afterburner', key: 'pending' } as const,
  noText,
)
const note = atom({ plugin: 'prompt-afterburner', key: 'note' } as const, noText)

// The run in flight. A newer run or Cancel replaces it, and the older one
// then leaves the prompt box alone.
let stop: AbortController | null = null

const say = ($: Engine, text: string | null) => update($, note, () => text)

/** The rewrite instructions: the person's own file where there is one. */
const instructions = async ($: Engine): Promise<string> => {
  try {
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
    const path = `${home ?? ''}/.claude/master-prompt.md`

    if (home === undefined || !(await $.fs.exists(path))) {
      return INSTRUCTIONS
    }

    const own = (await $.fs.read(path)).trim()

    return own === '' ? INSTRUCTIONS : own
  } catch {
    return INSTRUCTIONS
  }
}

const ask = async (
  $: Engine,
  settings: Settings,
  draft: string,
  signal: AbortSignal,
): Promise<{ text: string } | { failure: string }> => {
  const { model, effort } = settings

  try {
    const reply = await $.model.complete(
      {
        model,
        system: await instructions($),
        prompt: `<draft>\n${draft}\n</draft>\n\nRewrite the draft above into the strongest version of itself. Reply with the rewritten prompt only.`,
        maxTokens: 8000,
        effort,
        timeoutMs: TIMEOUT_MS,
      },
      { signal },
    )

    if (reply.isAnswered) {
      const text = clean(reply.text)

      return text === ''
        ? { failure: 'The model sent back nothing. Try again.' }
        : { text }
    }

    if (reply.reason === 'aborted') {
      return { failure: 'The rewrite took too long and was stopped.' }
    }

    if (reply.reason === 'api-error') {
      return {
        failure:
          reply.status === 429
            ? 'Your account is at its usage limit right now. Try again later.'
            : `${model} did not answer (HTTP ${reply.status}). Check the model in this mod's options.`,
      }
    }

    return { failure: 'The model sent back nothing. Try again.' }
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error)

    return { failure: `Could not ask ${model}: ${why}` }
  }
}

/** Rewrites `draft` and puts the result in the prompt box, Undo armed. */
const run = async (
  $: Engine,
  settings: Settings,
  draft: string,
): Promise<void> => {
  stop?.abort()
  const mine = new AbortController()
  stop = mine
  await update($, pending, () => null)
  await say($, null)
  await update($, phase, () => 'working')

  const answer = await ask($, settings, draft, mine.signal)

  if (stop !== mine) {
    return
  }

  stop = null
  await update($, phase, () => 'idle')

  if ('failure' in answer) {
    await say($, answer.failure)

    return
  }

  // Undo gives back what the box holds as the rewrite lands, so nothing the
  // person typed while waiting is lost.
  const box = await $.prompt.read()
  const before = box.text.trim() === '' ? draft : box.text
  const filled = await $.prompt.fill({ text: answer.text, mode: 'replace' })

  if (filled.isFilled) {
    await update($, original, () => before)
  } else {
    await update($, pending, () => answer.text)
  }
}

/** A draft that left the box (a held Enter, the command): put back, rewritten. */
const rewriteSent = async (
  $: Engine,
  settings: Settings,
  draft: string,
): Promise<void> => {
  const box = await $.prompt.read()

  if (box.text.trim() === '') {
    await $.prompt.fill({ text: draft, mode: 'replace' })
  }

  await run($, settings, draft)
}

const press = async ($: Engine, settings: Settings): Promise<void> => {
  const box = await $.prompt.read()
  const draft = box.text.trim()

  if (draft === '') {
    // An empty append changes nothing, and says whether there is a box.
    const probe = await $.prompt.fill({ text: '', mode: 'append' })
    const otherWay =
      settings.trigger === ''
        ? `Use /${COMMAND} followed by your draft instead.`
        : `End your prompt with a space and ${settings.trigger}, then press Enter, instead.`

    await say(
      $,
      probe.refusal === 'no_composer'
        ? `This app keeps its prompt box to itself. ${otherWay}`
        : 'Type your prompt first, then press Master Prompt.',
    )

    return
  }

  if (draft.startsWith('/')) {
    await say($, 'Slash commands are sent as they are.')

    return
  }

  await run($, settings, draft)
}

const cancel = async ($: Engine): Promise<void> => {
  stop?.abort()
  stop = null
  await update($, phase, () => 'idle')
  await say($, 'Rewrite cancelled.')
}

const undo = async ($: Engine): Promise<void> => {
  const saved = await read($, original)

  if (saved === null) {
    return
  }

  const filled = await $.prompt.fill({ text: saved, mode: 'replace' })

  if (filled.isFilled) {
    await update($, original, () => null)
  }
}

/** Sends a rewrite no prompt box could take, as the person's own prompt. */
const send = async ($: Engine): Promise<void> => {
  const text = await read($, pending)

  if (text === null) {
    return
  }

  await update($, pending, () => null)
  void $.prompt.submit({ text, asUser: true })
}

export const register: Register = (on, options) => {
  const settings: Settings = {
    model: String(options.model ?? '').trim() || DEFAULT_MODEL,
    effort: EFFORTS.find(one => one === options.effort) ?? 'medium',
    trigger: String(options.trigger ?? '').trim(),
  }

  on('session.start', async ($, e, next) => {
    // A reload mid-rewrite leaves no run behind it.
    await update($, phase, () => 'idle')
    await $.command.register({
      name: COMMAND,
      description:
        'Rewrite a draft into a stronger prompt and put it in the prompt box',
    })

    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const draft = e.args.trim()

    if (draft === '') {
      return {
        text: `Usage: /${COMMAND} <your draft>. The rewritten prompt lands in the prompt box for you to review.`,
        isTextDisplayOnly: true,
      }
    }

    $.clock.after(0, () => {
      void rewriteSent($, settings, draft)
    })

    return { text: HELD, isTextDisplayOnly: true }
  })

  on('prompt.submit', async ($, e, next) => {
    const kind = e.origin.kind
    const isTyped =
      (kind === 'composer' || kind === 'bridge' || kind === 'sdk') &&
      e.command === undefined &&
      e.isMeta !== true

    if (!isTyped) {
      return next(e)
    }

    const draft = heldDraft(e.text, settings.trigger)
    const hasAttachments = (e.attachments?.length ?? 0) > 0
    // With nothing drawing, nobody would see the rewrite: send as typed.
    const isHeld =
      draft !== '' &&
      !draft.startsWith('/') &&
      !hasAttachments &&
      (await $.session.surfaces()).length > 0

    if (!isHeld) {
      // The prompt is on its way: Undo and the note were about that draft.
      await update($, original, () => null)
      await say($, null)

      return next(e)
    }

    $.clock.after(0, () => {
      void rewriteSent($, settings, draft)
    })

    return { drop: HELD }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)

    if ((await read($, phase)) === 'working') {
      return (
        <Box>
          <Text dimColor>✦ Rewriting your prompt with {settings.model}… </Text>
          <Button
            key="cancel"
            label="Cancel"
            hotkey="c"
            onPress={() => cancel($)}
          />
        </Box>
      )
    }

    const ready = await read($, pending)

    if (ready !== null) {
      return (
        <Box flexDirection="column">
          <Text dimColor>✦ Master Prompt rewrote your draft:</Text>
          <Text wrap="wrap">{ready}</Text>
          <Box>
            <Button key="send" label="Send" hotkey="s" onPress={() => send($)} />
            <Text> </Text>
            <Button
              key="discard"
              label="Discard"
              hotkey="d"
              onPress={() => update($, pending, () => null)}
            />
          </Box>
        </Box>
      )
    }

    const saved = await read($, original)
    const said = await read($, note)
    const hint =
      e.surface === 'terminal' && settings.trigger !== ''
        ? ` or end your prompt with a space and ${settings.trigger}`
        : ''

    return (
      <Box>
        <Button
          key="master"
          label="✦ Master Prompt"
          hotkey="m"
          onPress={() => press($, settings)}
        />
        {saved !== null && <Text> </Text>}
        {saved !== null && (
          <Button key="undo" label="Undo" hotkey="u" onPress={() => undo($)} />
        )}
        {said !== null && <Text dimColor> {said}</Text>}
        {said === null && saved === null && hint !== '' && (
          <Text dimColor>{hint}</Text>
        )}
      </Box>
    )
  })
}
