## ADDED Requirements

### Requirement: Reversible comparison filters
Compare SHALL support hiding, isolating and restoring model-effort groups using pointer, keyboard and touch. Chart scales and trade-offs SHALL use the visible subset. The underlying table and session evidence SHALL retain the full scope.

#### Scenario: An outlier compresses the plot
- **WHEN** a reader hides the most expensive and slowest model
- **THEN** both axes rescale, the model remains available for restoration and Show all restores the original chart

#### Scenario: Inspect one group
- **WHEN** a reader Shift-clicks a model or chooses Show only from its menu
- **THEN** only that group is plotted and its sessions can still be opened

### Requirement: Compare typical values and tails
Individual measures and paired comparisons SHALL plot values as aligned dots with connected median and p90 endpoints for distributions. Pooled measures SHALL show one point.

#### Scenario: Equal medians
- **WHEN** two groups share a median but have different p90 values
- **THEN** their median dots align and their p90 marks differ
