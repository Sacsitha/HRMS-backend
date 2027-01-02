const RATE_LIMIT_MAX_KEYS = 10_000;

// This in-memory limiter is process-local; use shared storage when running multiple backend instances.
function createRateLimiter({ limit, windowMs }) {
    if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1) {
        throw new TypeError("A positive rate limit and window duration are required.");
    }

    const clients = new Map();

    return function rateLimit(req, res, next) {
        const now = Date.now();
        // Use Express's resolved client IP; configure trusted proxies before relying on forwarded IPs.
        const clientKey = req.ip || (req.socket && req.socket.remoteAddress) || "unknown";
        let client = clients.get(clientKey);
        if (client && client.resetAt <= now) {
            clients.delete(clientKey);
            client = null;
        }
        if (!client && clients.size >= RATE_LIMIT_MAX_KEYS) {
            // Keep active counters instead of evicting them, which would let clients bypass the limit.
            for (const [key, entry] of clients) {
                if (entry.resetAt <= now) {
                    clients.delete(key);
                }
            }
            if (clients.size >= RATE_LIMIT_MAX_KEYS) {
                const nextReset = Math.min(...Array.from(clients.values(), (entry) => entry.resetAt));
                res.set("Retry-After", String(Math.max(1, Math.ceil((nextReset - now) / 1000))));
                return res.status(429).json({
                    error: "Too many authentication attempts. Please try again later."
                });
            }
        }
        if (!client) {
            client = { count: 0, resetAt: now + windowMs };
            clients.set(clientKey, client);
        }

        if (client.count >= limit) {
            const retryAfterSeconds = Math.ceil((client.resetAt - now) / 1000);
            res.set("Retry-After", String(retryAfterSeconds));
            return res.status(429).json({
                error: "Too many authentication attempts. Please try again later."
            });
        }

        client.count += 1;
        return next();
    };
}

module.exports = { createRateLimiter };
