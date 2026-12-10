import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { SparklesIcon, XIcon } from "lucide-react";
import { acceptSummary, generateSummary, getApiErrorMessage, getSummary, rejectSummary } from "../../lib/api";

// Same order and names as the backend's sections.
const SECTIONS = [
    { key: "decisions", title: "decisions", className: "text-accent" },
    { key: "requirements", title: "requirements", className: "text-cyan" },
    { key: "apiContracts", title: "api contracts", className: "text-cyan" },
    { key: "openQuestions", title: "open questions", className: "text-muted" },
    { key: "conflicts", title: "conflicts", className: "text-amber" },
];

// "Alice (decision), Cara (decision)": who each line came from, so a reader can check it.
const sourcesOf = (summary, entryIds) =>
    entryIds
        .map((id) => summary.sources[id])
        .filter(Boolean)
        .map((s) => `${s.senderName} (${s.tag})`)
        .join(", ");

const SummaryView = ({ summary }) => {
    const filled = SECTIONS.filter((s) => summary.sections[s.key].length > 0);

    if (filled.length === 0) {
        return <p className="text-muted">every line of this summary came from entries that have since been removed.</p>;
    }

    return (
        <div className="flex flex-col gap-4">
            {filled.map(({ key, title, className }) => (
                <div key={key}>
                    <div className={`text-xs uppercase tracking-widest mb-1 ${className}`}>// {title}</div>
                    <ul className="flex flex-col gap-2">
                        {summary.sections[key].map((item, i) => (
                            <li key={i} className="border-l-2 border-line-strong pl-3">
                                <span className="text-fg">{item.text}</span>
                                <span className="block text-xs text-muted">from {sourcesOf(summary, item.entryIds)}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </div>
    );
};

const SummaryPanel = ({ squadId, onClose }) => {
    const queryClient = useQueryClient();
    const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ["squad-summary", squadId], queryFn: () => getSummary(squadId) });

    const refresh = () => queryClient.invalidateQueries({ queryKey: ["squad-summary", squadId] });
    const onFail = (err) => toast.error(getApiErrorMessage(err));

    const generate = useMutation({
        mutationFn: () => generateSummary(squadId),
        onSuccess: () => {
            toast.success("Summary ready to review");
            refresh();
        },
        onError: onFail,
    });
    const accept = useMutation({
        mutationFn: (id) => acceptSummary(squadId, id),
        onSuccess: () => {
            toast.success("Summary accepted. Teammates' AI tools can now read it.");
            refresh();
        },
        onError: onFail,
    });
    const reject = useMutation({
        mutationFn: (id) => rejectSummary(squadId, id),
        onSuccess: () => {
            toast.success("Summary rejected");
            refresh();
        },
        onError: onFail,
    });

    const deciding = accept.isPending || reject.isPending;
    const atLimit = data && data.generationsToday >= data.dailyLimit;

    return (
        <div className="modal-overlay">
            <div className="modal modal--wide">
                <div className="modal__header">
                    <h2>squad summary</h2>
                    <button onClick={onClose} className="modal__close" aria-label="Close">
                        <XIcon className="size-4" />
                    </button>
                </div>

                <div className="modal__body flex flex-col gap-5">
                    {isLoading && <p className="text-muted cursor">loading</p>}

                    {isError && (
                        <div className="flex flex-col items-start gap-2">
                            <p className="text-danger">{getApiErrorMessage(error, "could not load the summary")}</p>
                            <button className="btn btn-secondary btn-small" onClick={() => refetch()}>
                                try again
                            </button>
                        </div>
                    )}

                    {data && !data.configured && (
                        <p className="text-amber">ai summaries are not set up on this server yet.</p>
                    )}

                    {data?.configured && (
                        <div className="flex flex-col gap-2">
                            <button
                                className="btn btn-primary self-start"
                                disabled={generate.isPending || atLimit}
                                onClick={() => generate.mutate()}
                            >
                                <SparklesIcon className="size-4" />
                                {generate.isPending ? "thinking… up to a minute" : "generate summary"}
                            </button>
                            <p className="text-xs text-muted">
                                {data.generationsToday}/{data.dailyLimit} used today. Generating sends this squad&apos;s
                                context entries to a third-party AI service (OpenRouter and the model&apos;s provider).
                            </p>
                        </div>
                    )}

                    {data?.proposed && (
                        <section className="border border-amber/40 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                <span className="text-amber text-xs uppercase tracking-widest">// proposed: review before sharing</span>
                                <span className="flex gap-3">
                                    <button
                                        className="btn btn-primary btn-small"
                                        disabled={deciding}
                                        onClick={() => accept.mutate(data.proposed.id)}
                                    >
                                        accept
                                    </button>
                                    <button
                                        className="btn btn-secondary btn-small"
                                        disabled={deciding}
                                        onClick={() => reject.mutate(data.proposed.id)}
                                    >
                                        reject
                                    </button>
                                </span>
                            </div>
                            <p className="text-xs text-muted mb-3">
                                written by an AI model from your context entries. check the sources: it can be wrong.
                                accepting makes it visible to everyone&apos;s AI tools.
                            </p>
                            {data.proposed.truncated && (
                                <p className="text-xs text-amber mb-3">too much context to fit: older entries were left out.</p>
                            )}
                            <SummaryView summary={data.proposed} />
                        </section>
                    )}

                    {data?.accepted && (
                        <section>
                            <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="text-accent text-xs uppercase tracking-widest">// shared with ai tools</span>
                                {data.accepted.stale && <span className="chip text-amber">out of date</span>}
                            </div>
                            <p className="text-xs text-muted mb-3">
                                accepted {new Date(data.accepted.decidedAt).toLocaleDateString()}
                                {data.accepted.decidedByName ? ` by ${data.accepted.decidedByName}` : ""}
                                {data.accepted.stale && ". the context has changed since, so generate a new one."}
                            </p>
                            <SummaryView summary={data.accepted} />
                        </section>
                    )}

                    {data && !data.proposed && !data.accepted && (
                        <p className="text-muted">
                            no summary yet. add some context, then generate one: the ai groups it into decisions,
                            requirements, api contracts, open questions and conflicts.
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
};

export default SummaryPanel;
