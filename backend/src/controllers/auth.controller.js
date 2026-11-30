function getAuthStatus(req, res) {
    res.json({ authenticated: true, subject: req.auth.sub });
}

module.exports = { getAuthStatus };
