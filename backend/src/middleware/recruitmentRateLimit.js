function createRateLimiter({ windowMs, max }) {
    const requests = new Map();
    const maxTrackedSources = 10000;
    let nextCleanupAt = 0;

    return function rateLimit(req, res, next) {
        const key = req.socket && req.socket.remoteAddress
            ? req.socket.remoteAddress
            : "unknown";
        const now = Date.now();
        let entry = requests.get(key);

        if (!entry || entry.resetAt <= now) {
            if (!entry && requests.size >= maxTrackedSources && now >= nextCleanupAt) {
                for (const [requestKey, requestEntry] of requests) {
                    if (requestEntry.resetAt <= now) {
                        requests.delete(requestKey);
                    }
                }
                nextCleanupAt = now + Math.min(windowMs, 60 * 1000);
            }

            if (!entry && requests.size >= maxTrackedSources) {
                res.set("Retry-After", String(Math.max(1, Math.ceil((nextCleanupAt - now) / 1000))));
                return res.status(503).json({
                    success: false,
                    error: {
                        code: "RATE_LIMIT_CAPACITY",
                        message: "Request limiter is at capacity; try again later"
                    }
                });
            }

            entry = { count: 0, resetAt: now + windowMs };
            requests.set(key, entry);
        }

        entry.count += 1;
        const remaining = Math.max(0, max - entry.count);
        const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
        res.set("RateLimit-Limit", String(max));
        res.set("RateLimit-Remaining", String(remaining));
        res.set("RateLimit-Reset", String(resetSeconds));

        if (entry.count > max) {
            res.set("Retry-After", String(resetSeconds));
            return res.status(429).json({
                success: false,
                error: {
                    code: "RATE_LIMITED",
                    message: "Too many requests; try again later"
                }
            });
        }

        return next();
    };
}

module.exports = {
    createRateLimiter
};
