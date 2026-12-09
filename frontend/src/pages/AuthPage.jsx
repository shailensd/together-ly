import "../styles/auth.css";
import { SignInButton } from "@clerk/clerk-react";

const FEATURES = [
    { cmd: "squad --max 6 --deadline 48h", text: "small, invite-only teams with a hard deadline" },
    { cmd: "add-to-context", text: "turn chat into shared, attributed context" },
    { cmd: "mcp connect", text: "your AI tools read it through a read-only server" },
];

const AuthPage = () => {
    return (
        <div className="auth-container">
            <main className="auth-left">
                <div className="auth-hero">
                    <div className="brand-container">
                        <img src="/logo.png" alt="" className="brand-logo" />
                        <span className="brand-name cursor">togetherly</span>
                    </div>

                    <p className="auth-eyebrow">// squads for shipping</p>

                    <h1 className="hero-title">
                        Ship together.
                        <br />
                        <span className="hero-title__accent">Before the deadline.</span>
                    </h1>

                    <p className="hero-subtitle">
                        Small teams, one goal, a clock that runs out. Curate what matters from chat, and every
                        teammate&apos;s AI works from the same source of truth.
                    </p>

                    <ul className="features-list">
                        {FEATURES.map((f) => (
                            <li key={f.cmd} className="feature-item">
                                <code className="feature-cmd">$ {f.cmd}</code>
                                <span className="feature-text">{f.text}</span>
                            </li>
                        ))}
                    </ul>

                    <SignInButton mode="modal">
                        <button className="cta-button">
                            authenticate
                            <span aria-hidden="true">&rarr;</span>
                        </button>
                    </SignInButton>
                </div>
            </main>

            {/* Decorative terminal session; hidden from screen readers. */}
            <aside className="auth-right" aria-hidden="true">
                <div className="term">
                    <div className="term__bar">
                        <span className="term__dot" />
                        <span className="term__dot" />
                        <span className="term__dot" />
                        <span className="term__title">squad: hack-night</span>
                    </div>
                    <pre className="term__body">
                        <span className="t-prompt">$</span> squad create <span className="t-str">&quot;hack-night&quot;</span> --deadline 48h{"\n"}
                        <span className="t-ok">&#10003;</span> squad created, invite code issued{"\n"}
                        <span className="t-dim">  alice joined (2/4)</span>{"\n"}
                        <span className="t-dim">  bob joined   (3/4)</span>{"\n\n"}
                        <span className="t-user">alice</span> let&apos;s use REST for the API{"\n"}
                        <span className="t-prompt">$</span> add-to-context --tag <span className="t-cyan">decision</span>{"\n"}
                        <span className="t-ok">&#10003;</span> added, attributed to alice{"\n\n"}
                        <span className="t-prompt">$</span> claude <span className="t-dim"># reads over MCP</span>{"\n"}
                        <span className="t-dim">&gt;</span> get_team_context(<span className="t-str">&quot;hack-night&quot;</span>){"\n"}
                        <span className="t-dim">  1 decision, 2 specs, 0 blockers</span>{"\n\n"}
                        <span className="t-amber">T-47h 12m</span> <span className="cursor" />
                    </pre>
                </div>
            </aside>
        </div>
    );
};
export default AuthPage;
