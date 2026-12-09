// Must match CONTEXT_TAGS in the backend model.
export const CONTEXT_TAGS = [
    { value: "decision", label: "Decision", className: "bg-green-100 text-green-800" },
    { value: "spec", label: "Spec", className: "bg-blue-100 text-blue-800" },
    { value: "blocker", label: "Blocker", className: "bg-red-100 text-red-800" },
    { value: "note", label: "Note", className: "bg-gray-100 text-gray-700" },
];

export const tagStyle = (value) => CONTEXT_TAGS.find((t) => t.value === value) ?? CONTEXT_TAGS[3];
