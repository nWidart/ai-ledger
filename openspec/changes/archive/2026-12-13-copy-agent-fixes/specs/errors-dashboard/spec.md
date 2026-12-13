## ADDED Requirements

### Requirement: Copy an agent prompt for a proposed fix
For a type with an instruction line, Errors SHALL offer the original line and a previewable agent prompt separately. The prompt SHALL identify the type, include its rule and ask the agent to update only applicable project instructions, verify placeholders and avoid duplicates. Prompts SHALL omit transcript examples, commands from sessions and error messages. Copying SHALL report success or failure, leave the text available for manual copy and leave fix markers unchanged.

#### Scenario: Copy one rule
- **WHEN** a user copies the agent prompt for a type without selecting a project
- **THEN** the task targets the current project and contains only that type's rule

#### Scenario: Clipboard denied
- **WHEN** the clipboard refuses the agent prompt
- **THEN** the page shows the prompt for manual copy and announces the failure

### Requirement: Copy open fixes for one project
Where to start SHALL offer a single agent prompt for a selected project with open fixes. It SHALL include each unmuted, unmarked type with a rule once, in open-fix order over the full filtered range, before limiting the visible list. With no project or no open fixes there SHALL be no group action.

#### Scenario: More fixes than cards
- **WHEN** a selected project has six eligible types and a muted type in the range
- **THEN** the prompt includes all six eligible types even though the panel lists four
