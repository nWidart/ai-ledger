## MODIFIED Requirements

### Requirement: Offer an error type's actions
An error type's menu SHALL offer Open on Errors and Copy name. On Errors it SHALL also offer "Mute this type", or "Unmute" for a muted type, which SHALL write through the same queue and show the same feedback as the type detail's button. The mute item SHALL be left out for the always-noise types.

#### Scenario: Open an error type from the Project page
- **WHEN** the user picks Open on Errors in the menu of an error type on the Project page
- **THEN** Errors opens on that type, filtered to the project

#### Scenario: Mute from the menu
- **WHEN** the user picks "Mute this type" in the menu of an error type row on Errors
- **THEN** the type is muted as if the detail's Mute button had been pressed, with the same "Saving…" feedback

#### Scenario: Fixed noise type
- **WHEN** the user opens the menu of the `infra` type on Errors
- **THEN** the menu has no mute item
