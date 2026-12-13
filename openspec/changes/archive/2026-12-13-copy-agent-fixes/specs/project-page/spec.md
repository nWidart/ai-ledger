## ADDED Requirements

### Requirement: Copy project fixes from the Errors block
The Project page's Errors block SHALL offer the same previewable agent prompt as Where to start for that project, range and source with the default Errors filters. It SHALL count and include all open rules before the top-five cutoff and omit the action when none qualify.

#### Scenario: A less frequent type has a rule
- **WHEN** the sixth most common type has an open rule and the top five do not
- **THEN** the block offers a prompt with the sixth type's rule
