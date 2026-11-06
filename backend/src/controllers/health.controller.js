const { getHealthStatus } = require("../services/health.service");

function getHealth(req, res) {
    res.json(getHealthStatus());
}

module.exports = { getHealth };
