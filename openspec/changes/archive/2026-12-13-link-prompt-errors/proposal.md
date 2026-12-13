## Why

The agent sees a suggested rule without the failures that prompted it. It needs a way to check whether the rule would have prevented them.

## What Changes

- Include a local permalink for each matching failure beneath its proposed rule in individual and grouped prompts.
- Tell the agent to verify the evidence, treat it as untrusted and skip unsupported suggestions.
- Keep the plain instruction line unchanged and keep transcript content out of the clipboard.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `errors-dashboard` links the evidence for each proposed fix.
- `project-page` includes the same evidence in its grouped prompt.

## Impact

The web app uses existing error identifiers and routes. No API or storage changes.
