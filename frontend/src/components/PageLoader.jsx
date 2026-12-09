// Full-screen loading state styled as a terminal boot line.
const PageLoader = () => {
    return (
        <div className="min-h-screen flex items-center justify-center bg-bg" role="status" aria-live="polite">
            <span className="text-accent cursor">&gt; connecting</span>
        </div>
    );
};
export default PageLoader;
