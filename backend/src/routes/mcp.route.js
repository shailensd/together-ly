import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { requireApiToken } from '../middlewares/apiToken.middleware.js';
import { createMcpServer } from '../mcp/server.js';

const router = express.Router();

router.use(requireApiToken);

// Stateless: a new server and transport per request, nothing kept in memory between
// calls. Serverless platforms (like Vercel) may run each request on a different instance,
// so session state held in memory would be lost; stateless needs no cleanup either.
router.post('/', async (req, res) => {
    const server = createMcpServer(req.tokenUserId);
    const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
    });
    res.on('close', () => {
        transport.close();
        server.close();
    });

    try {
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
    } catch (error) {
        console.error('MCP request failed:', error);
        if (!res.headersSent) {
            res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
        }
    }
});

// Stateless servers have no session stream to open (GET) or close (DELETE).
const methodNotAllowed = (req, res) => res.status(405).set('Allow', 'POST').json({ error: 'Use POST' });
router.get('/', methodNotAllowed);
router.delete('/', methodNotAllowed);

export default router;
