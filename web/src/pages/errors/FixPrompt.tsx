import { useId, useLayoutEffect, useRef, useState } from "react";
import type { Category, Source } from "../../api";
import { agentName } from "../../components/Filters";
import "./FixPrompt.css";

type Props = { source: Source | "" } & ({ rule: Category } | { rules: Category[]; project: string; ambiguousProjects: string[] });

// store.project_of groups unrelated working directories under these labels.
const PROJECT_GROUPS = new Set(["(unknown)", "(temp)", "codex-desktop"]);

/** Project names can contain arbitrary instructions. Use them only for grouping, never in the copied task. */
export function FixPrompt(props: Props) {
  const project = "rules" in props ? props.project : "";
  if ("rules" in props && (!project.trim() || PROJECT_GROUPS.has(project) || props.ambiguousProjects.includes(project) || !props.rules.length)) return null;
  const rules = "rules" in props ? props.rules : [props.rule];
  const prompt = [
    `Update the ${agentName(props.source)} instructions for the current project to prevent recurring tool failures.`,
    "Check the working directory and identify the project root before editing. If the target is unclear, stop and ask me.",
    "Read the existing project instructions and follow their conventions (AGENTS.md for Codex, CLAUDE.md for Claude Code, or the file configured for Grok). Keep all edits inside this project and limited to instruction files.",
    "Check each suggestion against the repository and the agent's tools. Merge overlapping rules, preserve existing guidance and fill placeholders only with verified details. Skip anything already covered, conflicting, machine-specific or uncertain.",
    ...rules.map(c => `${c.label}\n${c.snippet}`),
    "Review the diff and report what you changed, what you skipped and why.",
  ].join("\n\n");
  // Changing the target or rules also retires any pending clipboard feedback for the old prompt.
  return <CopyControls key={JSON.stringify([project, prompt])} prompt={prompt} line={"rule" in props ? props.rule.snippet : undefined} count={rules.length} />;
}

function CopyControls({ prompt, line, count }: { prompt: string; line?: string; count: number }) {
  const id = useId(), request = useRef(0);
  const promptField = useRef<HTMLTextAreaElement>(null), lineField = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState<{ message: string; select?: "prompt" | "line" }>();
  // On denial the prompt may still be hidden. Select after React has revealed it, inside its own field.
  useLayoutEffect(() => {
    if (!status?.select) return;
    const field = status.select === "prompt" ? promptField.current : lineField.current;
    field?.focus();
    field?.select();
  }, [status]);
  const copy = async (text: string) => {
    const current = ++request.current;
    setStatus(undefined);
    try {
      await navigator.clipboard.writeText(text);
      if (current === request.current) setStatus({ message: text === prompt ? "Prompt copied." : "Instruction line copied." });
    } catch {
      if (current !== request.current) return;
      if (text === prompt) setPreview(true);
      setStatus({ message: "Could not copy. Copy the selected text manually.", select: text === prompt ? "prompt" : "line" });
    }
  };
  return <div className="fix-prompt">
    {line && <textarea ref={lineField} className="snip" id="snip" aria-label="Instruction line" readOnly rows={3} value={line} />}
    <div className="fix-buttons">
      {line ? <button type="button" className="btn" id="copy" onClick={() => copy(line)}>Copy instruction line</button>
        : <b>{count} open {count === 1 ? "fix" : "fixes"}</b>}
      <button type="button" className="btn primary" onClick={() => copy(prompt)}>{line ? "Copy agent prompt" : "Copy project prompt"}</button>
      <button type="button" className="linkish" aria-expanded={preview} aria-controls={id}
        onClick={() => { setPreview(!preview); setStatus(undefined); }}>{preview ? "Hide prompt" : "Preview prompt"}</button>
    </div>
    <div role="status" className="muted">{status?.message}</div>
    <textarea id={id} ref={promptField} aria-label="Agent prompt" hidden={!preview} readOnly rows={16} value={prompt} />
  </div>;
}
