// Validates req.body / req.params against Zod schemas before the handler runs.
// Usage: router.post('/', validate({ body: createSquadSchema }), handler)
// On success, the parsed (and trimmed / defaulted) values replace the originals,
// so handlers only ever see data that passed validation.
export const validate = (schemas) => (req, res, next) => {
    for (const key of ['params', 'query', 'body']) {
        if (!schemas[key]) continue;
        const result = schemas[key].safeParse(req[key]);
        if (!result.success) {
            return res.status(400).json({
                error: 'Invalid request',
                details: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
            });
        }
        // In Express 5, req.params is a getter; assign onto it instead of replacing it.
        if (key === 'body') req.body = result.data;
        else if (key === 'query') req.validatedQuery = result.data; // req.query is read-only in Express 5
        else Object.assign(req.params, result.data);
    }
    next();
};
