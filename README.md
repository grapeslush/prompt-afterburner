<p align="center">
  <img src="assets/hero.png" alt="Prompt Afterburner: the Master Prompt button for Claude Code" width="100%">
</p>

<h1 align="center">Prompt Afterburner</h1>

<p align="center">
  <b>One button that turns a rough draft into a master prompt, before you send it.</b><br>
  A mod for Claude Code. Works in the desktop app and in the terminal.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#use-it">Use it</a> ·
  <a href="#before-and-after">Before and after</a> ·
  <a href="#make-it-yours">Make it yours</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

---

You type the way you think: *"fix the login bug"*. Claude Code does its best work when a prompt says what the outcome is, why it matters, how high the bar is and how to check the result. Prompt Afterburner closes that gap. It adds a **✦ Master Prompt** button above the prompt box. Press it and your draft is rewritten in place into a clearer, more structured and more ambitious prompt. Nothing is sent until you press Enter, and **Undo** puts your original text back.

- **One press.** A button above the prompt box, a typed trigger (`++`), a keyboard shortcut and a slash command.
- **You stay in control.** The rewrite lands in the prompt box for you to read and edit. It is never sent for you.
- **No API key.** The rewrite runs through the Claude Code session you are already signed in to, so it uses your Claude subscription.
- **Ambitious, not inventive.** It raises the bar on what you asked for. It does not add scope, and it does not make up file names, numbers or requirements.

## Install

You need a Claude Code build with mods. This one was built and tested on 2.1.330.

**In a Claude Code terminal session**, type this at the prompt:

```
/plugin install prompt-afterburner --marketplace grapeslush/prompt-afterburner
```

Answer `y` to add the marketplace, then press Enter to install for your user. The button appears straight away, in that session and in every session you start afterwards.

**From a shell:**

```bash
claude plugin install prompt-afterburner --marketplace grapeslush/prompt-afterburner
```

**In the Claude desktop app**, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, then **Add marketplace** and enter `grapeslush/prompt-afterburner`, then **Add plugin**.

Install it once per machine. To get a newer version later:

```bash
claude plugin update prompt-afterburner
```

## Use it

| Where | How |
| --- | --- |
| Desktop app, or a terminal that reports clicks | Click **✦ Master Prompt** above the prompt box. |
| Any terminal | End your prompt with a space and `++`, then press Enter. The draft is held, rewritten and put back in the prompt box for you to review. |
| Any terminal, keyboard only | `ctrl+x tab` moves to the band, then `m` rewrites, `u` undoes and `c` cancels. `Esc` returns to the prompt. |
| Anywhere | `/master-prompt <your draft>` |

A prompt that only happens to end in `++`, such as "port it to C++", is sent as typed: the trigger counts only after a space. Slash commands and prompts with attachments are never held.

Where an app does not let mods write to its prompt box, the rewrite is shown above the prompt box with **Send** and **Discard** instead.

## Before and after

<p align="center">
  <img src="assets/before-after.png" alt="A rough draft goes in, a master prompt comes out" width="100%">
</p>

**You type:**

```
fix the login bug
```

**You get:**

```
Fix the login bug. Before changing anything, reproduce it and find the root cause: read the login and authentication code, check any failing tests, logs or error output, and establish exactly what goes wrong and under which conditions. If you cannot tell which bug I mean from the project or our conversation, ask me before changing code.

Fix the cause rather than the symptom, follow the conventions already in the code, and keep the change limited to this bug. Make sure the surrounding behaviour still works, including successful logins, failed logins and their error states. If the project has tests, add or update one that covers this bug.

When you are done, run the tests and exercise the login flow to confirm the fix, then tell me what the cause was, what you changed, what you verified, and anything you could not verify.
```

A small request stays small. A big one, such as *"make a landing page for my shop"*, comes back with short labelled sections: **Goal**, **Context**, **Requirements**, **Constraints**, **Approach** and **Done when**. A question stays a question.

## What a rewrite does

The built-in instructions live in [`hooks/instructions.ts`](hooks/instructions.ts). They ask the model to:

- lead with the outcome and give the reason behind it
- replace vague words with specific requirements and a clear scope
- raise the bar: a complete, finished result with edge cases handled, without adding scope you did not ask for
- say how to work (read first, follow conventions, verify) and define when the work is done
- keep your intent, your exact file paths, code and names, and never invent facts
- match the size to the task: a quick question stays short, a large build gets sections

## Make it yours

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `model` | `claude-fable-5-2` | The model that rewrites the draft: an alias or a full model id. |
| `effort` | `medium` | How hard the model thinks: `low`, `medium`, `high`, `xhigh` or `max`. Higher is slower. |
| `trigger` | `++` | The typed trigger. Empty turns it off. |

The install asks for these. You can also set them as you install:

```bash
claude plugin install prompt-afterburner --marketplace grapeslush/prompt-afterburner --config effort=high
```

To see what they are set to:

```bash
claude plugin configure prompt-afterburner
```

To change one afterwards, pass the new values as JSON. Options you leave out keep their values:

```bash
echo '{"effort":"high"}' | claude plugin configure prompt-afterburner --values-stdin
```

### Your own instructions

To replace the built-in rewrite instructions on one machine, write your own to `~/.claude/master-prompt.md`. While that file exists and is not empty, it is used instead. Your draft arrives between `<draft>` tags, and whatever the model replies is placed in your prompt box as written.

## Model and billing

Each rewrite is one model call through the Claude Code session you are in, so it runs on whatever account that session is signed in with. Signed in with a Claude subscription, it counts against that subscription's usage. The mod holds no API key and makes no network request of its own. If the session itself runs on an API key (for example `ANTHROPIC_API_KEY` is set), the call is billed there instead.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| No button above the prompt box | Update Claude Code: mods need a recent build. Then check the plugin is installed and enabled. |
| `/plugin` is not available | You are in the desktop app's Code tab. Install from the **+** menu, or from a terminal. |
| "did not answer (HTTP …)" beside the button | The model in the options is not available on your account. Set `model` to one that is. |
| "Your account is at its usage limit" | The rewrite uses the same usage as your session. Try again later. |
| "This app keeps its prompt box to itself" | End your prompt with a space and `++` instead, or use `/master-prompt`. |

## Developing

```bash
claude plugin validate .
claude plugin test .
```

The mod is four small files: [`hooks/register.tsx`](hooks/register.tsx) (the button, the trigger and the command), [`hooks/instructions.ts`](hooks/instructions.ts) (the rewrite instructions), [`hooks/text.ts`](hooks/text.ts) (two pure helpers) and [`types/index.d.ts`](types/index.d.ts) (its state).

## License

[MIT](LICENSE). The artwork was generated with Ideogram.
