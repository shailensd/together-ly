// Must match CONTEXT_TAGS in the backend model.
// Each tag gets its own terminal colour; the `chip` class draws a 1px outline in that colour.
export const CONTEXT_TAGS = [
    { value: "decision", label: "decision", className: "text-accent" },
    { value: "spec", label: "spec", className: "text-cyan" },
    { value: "blocker", label: "blocker", className: "text-danger" },
    { value: "note", label: "note", className: "text-muted" },
];

export const tagStyle = (value) => CONTEXT_TAGS.find((t) => t.value === value) ?? CONTEXT_TAGS[3];
