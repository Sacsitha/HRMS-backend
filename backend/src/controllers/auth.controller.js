function getAuthStatus(req, res) {
    res.json({ authenticated: true, subject: String(req.auth.userId) });
}

module.exports = { getAuthStatus };
