// Require a reason so destructive administrative actions can be explained in the audit history.
function validateDeletionRequest(body) {
    if (
        !body
        || typeof body !== "object"
        || Array.isArray(body)
        || Object.keys(body).some((field) => field !== "reason")
    ) {
        return { error: "Only a reason field is supported." };
    }

    if (typeof body.reason !== "string" || !body.reason.trim() || body.reason.trim().length > 2000) {
        return { error: "reason is required and must be 2000 characters or fewer." };
    }

    return { value: { reason: body.reason.trim() } };
}

module.exports = { validateDeletionRequest };
