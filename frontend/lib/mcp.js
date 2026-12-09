// The MCP endpoint lives at <backend origin>/mcp (NOT under /api).
// VITE_API_BASE_URL looks like "https://host/api", so take its origin and add /mcp.
export function getMcpUrl() {
    try {
        return `${new URL(import.meta.env.VITE_API_BASE_URL).origin}/mcp`;
    } catch {
        return "https://YOUR-BACKEND/mcp";
    }
}

// Ready-to-paste setup snippets for the two most common tools.
export function buildSetupSnippets(token) {
    const url = getMcpUrl();
    return {
        claudeCode: `claude mcp add --transport http togetherly ${url} --header "Authorization: Bearer ${token}"`,
        cursor: JSON.stringify(
            { mcpServers: { togetherly: { url, headers: { Authorization: `Bearer ${token}` } } } },
            null,
            2
        ),
    };
}
