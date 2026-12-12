## ADDED Requirements

### Requirement: Explain the change in error rate by type
Errors SHALL let the reader expand a comparable rate to see the before and after counts and call volumes and each type's contribution in percentage points, largest absolute contribution first. The comparison SHALL follow the summary filters and periods and include types that disappeared. A type present in the current range SHALL open its evidence.

#### Scenario: Calls double
- **WHEN** a type accounts for ten failures in 100 calls and then ten failures in 200 calls
- **THEN** its contribution is a decrease of five percentage points even though its count is unchanged

#### Scenario: Thin comparison
- **WHEN** the summary withholds the comparison because either side has too few calls
- **THEN** the explanation control is absent and the reason stays visible
