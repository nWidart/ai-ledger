## Context

Activity already has current work buckets by project, while the previous project list only covers requests. Errors already compares two sets of calls including per-type counts.

## Goals / Non-Goals

Explain both movements without extra navigation. Keep the scope of each page, with no causal claims, new settings or storage.

## Decisions

- Group successful commit calls for the prior period in the usage response. Joining to the request list would drop projects with only calls. Fold current work buckets by project and take the union of keys, retaining the unnamed project.
- Use the existing Errors comparison, including the split by calls for All time. Subtract each type's rates using the overall call counts. Ranking relative percentages instead would give rare types too much weight.
- Use a button on the existing comparison with an inline, named table below. This leaves the default screen compact and permits keyboard and touch access.

## Risks / Trade-offs

- Another grouped scan per bounded request → constrain it to successful commit calls within the existing filters.
- Rounded changes can appear to disagree → compute totals from original counts and label units.
- Missing baselines → retain existing suppression rules and do not invent a relative change from zero.
