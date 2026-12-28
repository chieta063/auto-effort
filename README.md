# auto-effort

A Claude Code mod that starts every turn from the session's effort level and moves away from it only when the prompt gives a reason.

When a turn begins, the mod sends the prompt to Haiku (at effort `low`), which sorts it into one word. Every model request of that main turn is then sent at the matching level. The table follows the effort guidance for [Claude Code](https://code.claude.com/docs/en/model-config#choose-an-effort-level) and the [API](https://platform.claude.com/docs/en/build-with-claude/effort).

| Request | Level |
| --- | --- |
| Quick exchange, tiny change, brainstorming | `low` |
| Everyday work with a clear scope, or unclear how big | the session's level |
| Verification matters: bug fixes, unknown causes, reviews, data changes | at least `high` |
| Autonomous work of more than 30 minutes | at least `xhigh` |
| The prompt explicitly asks for maximum effort | `max` |
| Continues or answers the work in progress ("yes", "go ahead") | the level of that work; a quick aside in between does not lower it |
| Says Claude skipped files, tests or checks, or stopped partway | one step up, to `xhigh` at most |
| Says Claude did more than was asked | one step down |

The session's level is the one you saved or picked with `/effort`, or else the model's default. Changing the model or that level, or running `/clear`, starts over from it.

- Subagents keep their own effort.
- A prompt with `ultrathink`, and a level that changes in the middle of a turn (a skill's `effort`), are left alone.
- Models without effort support are left alone.
- If the classifier fails or takes longer than 8 seconds, the session's own level is kept.
- A turn with no prompt text (a continuation) runs at the level of the work in progress.
- Levels a model does not support, and any `maxEffortLevel` cap, are lowered by Claude Code itself.

## Commands

- `/auto-effort off` stops automatic selection.
- `/auto-effort on` turns it back on.
- `/auto-effort` shows the current state.

## Install

At the prompt of a terminal session:

```
/plugin install auto-effort --marketplace chieta063/auto-effort
```

Answer `y` to add the marketplace, then choose a scope.

From a shell:

```bash
claude plugin install auto-effort --marketplace chieta063/auto-effort
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `chieta063/auto-effort`, then Add plugin.

## Cost

Each turn makes one small Haiku call (the prompt, up to 4,000 characters, and a one-word reply). It adds a short delay before the first response.

## License

[MIT](LICENSE)
