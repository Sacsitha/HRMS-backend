function getHealth(req, res) {
    res.json({
        message: "HRMS API is running"
    });
}

module.exports = { getHealth };
