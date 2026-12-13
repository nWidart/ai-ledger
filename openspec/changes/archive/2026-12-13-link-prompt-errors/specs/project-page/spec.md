## ADDED Requirements

### Requirement: Verify project fixes
The Project page SHALL include the same per-rule links to the Errors dashboard as the equivalent grouped prompt on Errors.

#### Scenario: A rule below the visible list
- **WHEN** the user copies a project prompt containing a type outside the top five
- **THEN** its links open the matching failures on Errors, even when copied from Project
