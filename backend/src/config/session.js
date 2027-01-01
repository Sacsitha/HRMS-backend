const SESSION_COOKIE_NAME = "hrms_session";
const SESSION_TTL_MS = 60 * 60 * 1000;

const sessionCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "development",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS
};

module.exports = {
    SESSION_COOKIE_NAME,
    SESSION_TTL_MS,
    sessionCookieOptions
};
