## MODIFIED Requirements

### Requirement: Label facet figures as model-judged
The view SHALL carry the model-judged tag once, beside Activity's view switch and outside the lede heading, and label the scope as Claude Code only. How measured SHALL say that the figures come from `/insights` facets, a model's reading of each session, except Session figures and Coverage, which are counted, and each session's cost, peak context and tool errors, which are measured. The panels and drawers SHALL NOT repeat the tag. The lede SHALL be the page's one level-one heading.

#### Scenario: Outcome section
- **WHEN** the outcome section is shown
- **THEN** it says that the outcomes are judged by a model from the transcript

#### Scenario: One tag
- **WHEN** the user opens the Judgments view for a view with analysed sessions
- **THEN** the model-judged tag shows once, beside the view switch, the lede is the one level-one heading, and no panel heading carries the tag

### Requirement: Show coverage and staleness
The page SHALL distinguish model outcomes over all facets from transcript coverage. It SHALL state how many facets lack a stored transcript whenever there are any, including with full coverage or no stored transcripts. For a nonempty transcript set the page SHALL show, in neutral text, how many of the view's Claude Code sessions have a facet, out of how many, and the share, with the note that each `/insights` run analyses more when any have none. It SHALL show when the newest facet in the store was written. The page SHALL say every session is analysed only when the view has at least one analysed session and none without a facet.

#### Scenario: Sessions not analysed
- **WHEN** the view holds 400 Claude Code sessions and 150 of them have a facet
- **THEN** the page says 150 of 400 Claude Code transcripts analysed (38%) and that each `/insights` run analyses more

#### Scenario: No analysed session in the view
- **WHEN** the view holds no analysed session
- **THEN** the page says no analysed sessions are in the view, and does not say every session is analysed

#### Scenario: No facets at all
- **WHEN** the store holds no facet
- **THEN** the page says no `/insights` data was found, names the directory it reads, and says to run `/insights` in Claude Code

#### Scenario: Session meta without facets
- **WHEN** the store holds no facet and the view has session-meta rows
- **THEN** the page says no `/insights` judgments were found, still says to run `/insights`, and says the session figures are counted from transcripts

#### Scenario: Full coverage and one missing transcript
- **WHEN** both stored transcripts have judgments and a third judgment has no transcript
- **THEN** outcomes count three judgments and coverage shows two of two with one extra judgment without a transcript

#### Scenario: Only judgments remain
- **WHEN** two judgments remain and neither has a transcript in the store
- **THEN** outcomes count both and coverage reports no stored transcripts without a percentage
