/** The model's reply as the prompt box takes it: trimmed, one outer fence off. */
export const clean = (reply: string): string => {
  const text = reply.trim()
  const fenced = /^```[a-z]*\n([\s\S]*)\n```$/i.exec(text)
  const inner = fenced?.[1]

  return inner !== undefined && !inner.includes('```') ? inner.trim() : text
}

/**
 * The draft a typed prompt holds for rewriting: what stands before the
 * trigger when the prompt ends with whitespace and then the trigger, so
 * "port it to C++" is sent as typed. Empty when the prompt holds none.
 */
export const heldDraft = (text: string, trigger: string): string => {
  const typed = text.trimEnd()

  if (trigger === '' || !typed.endsWith(trigger)) {
    return ''
  }

  const before = typed.slice(0, -trigger.length)

  return /\s$/.test(before) ? before.trim() : ''
}
