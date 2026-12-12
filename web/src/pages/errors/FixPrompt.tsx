import { useId, useRef, useState } from "react";
import type { Category, Source } from "../../api";
import { agentName } from "../../components/Filters";
import "./FixPrompt.css";

type Props = { project: string; source: Source | "" } & ({ rule: Category } | { rules: Category[] });

/** Only curated rules and the chosen scope belong in a prompt. Examples may contain secrets. */
export function FixPrompt(props: Props) {
  const { project, source } = props;
  if ("rules" in props && (!project || !props.rules.length)) return null;
  const rules = "rules" in props ? props.rules : [props.rule];
  const target = project ? `project ${JSON.stringify(project)}` : "the current project";
  const prompt = [
    `Update the ${agentName(source)} instructions for ${target} to prevent recurring tool failures.`,
    "Read the existing project instructions and follow their conventions (AGENTS.md for Codex, CLAUDE.md for Claude Code, or the file configured for Grok). Keep all edits inside this project and limited to instruction files.",
    "Check each suggestion against the repository and the agent's tools. Merge overlapping rules, preserve existing guidance and fill placeholders only with verified details. Skip anything already covered, conflicting, machine-specific or uncertain.",
    ...rules.map(c => `${c.label}\n${c.snippet}`),
    "Review the diff and report what you changed, what you skipped and why.",
  ].join("\n\n");
  // Changing the target or rules also retires any pending clipboard feedback for the old prompt.
  return <CopyControls key={prompt} prompt={prompt} line={"rule" in props ? props.rule.snippet : undefined} count={rules.length} />;
}

function CopyControls({ prompt, line, count }: { prompt: string; line?: string; count: number }) {
  const id = useId(), request = useRef(0);
  const [preview, setPreview] = useState(false), [status, setStatus] = useState("");
  const copy = async (text: string) => {
    const current = ++request.current;
    setStatus("");
    try {
      await navigator.clipboard.writeText(text);
      if (current === request.current) setStatus(text === prompt ? "Prompt copied." : "Instruction line copied.");
    } catch {
      if (current !== request.current) return;
      if (text === prompt) setPreview(true);
      setStatus(text === prompt ? "Could not copy. Select the prompt below and copy it." : "Could not copy. Select the line above and copy it.");
    }
  };
  return <div className="fix-prompt">
    {line && <pre className="snip" id="snip">{line}</pre>}
    <div className="fix-buttons">
      {line ? <button type="button" className="btn" id="copy" onClick={() => copy(line)}>Copy instruction line</button>
        : <b>{count} open {count === 1 ? "fix" : "fixes"}</b>}
      <button type="button" className="btn primary" onClick={() => copy(prompt)}>{line ? "Copy agent prompt" : "Copy project prompt"}</button>
      <button type="button" className="linkish" aria-expanded={preview} aria-controls={id}
        onClick={() => { setPreview(!preview); setStatus(""); }}>{preview ? "Hide prompt" : "Preview prompt"}</button>
    </div>
    <div role="status" className="muted">{status}</div>
    <pre id={id} hidden={!preview} tabIndex={0}>{prompt}</pre>
  </div>;
}
