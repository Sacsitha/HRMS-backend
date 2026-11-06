const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const jwt = require("jsonwebtoken");

const jwtSecret = "test-secret-with-more-than-thirty-two-bytes";
process.env.JWT_SECRET = jwtSecret;

const app = require("../src/app");

let server;
let baseUrl;

before(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
    });
});

test("health endpoint remains publicly accessible", async () => {
    const response = await fetch(`${baseUrl}/health`);
    const rootResponse = await fetch(baseUrl);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { message: "HRMS API is running" });
    assert.equal(rootResponse.status, 200);
});

test("protected endpoint rejects a request without a bearer token", async () => {
    const response = await fetch(`${baseUrl}/api/auth-check`);

    assert.equal(response.status, 401);
});

test("protected endpoint rejects an invalid or expired token", async () => {
    const invalidResponse = await fetch(`${baseUrl}/api/auth-check`, {
        headers: { Authorization: "Bearer not-a-jwt" }
    });
    const expiredToken = jwt.sign({ sub: "employee-1" }, jwtSecret, { expiresIn: -1 });
    const noExpiryToken = jwt.sign({ sub: "employee-1" }, jwtSecret);
    const expiredResponse = await fetch(`${baseUrl}/api/auth-check`, {
        headers: { Authorization: `Bearer ${expiredToken}` }
    });
    const noExpiryResponse = await fetch(`${baseUrl}/api/auth-check`, {
        headers: { Authorization: `Bearer ${noExpiryToken}` }
    });

    assert.equal(invalidResponse.status, 401);
    assert.equal(expiredResponse.status, 401);
    assert.equal(noExpiryResponse.status, 401);
});

test("protected endpoint accepts a valid HS256 token with a subject", async () => {
    const token = jwt.sign({ sub: "employee-1" }, jwtSecret, {
        algorithm: "HS256",
        expiresIn: "5m"
    });
    const response = await fetch(`${baseUrl}/api/auth-check`, {
        headers: { Authorization: `Bearer ${token}` }
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { authenticated: true, subject: "employee-1" });
});

test("malformed JSON and unknown routes return client errors", async () => {
    const malformedResponse = await fetch(`${baseUrl}/health`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{"
    });
    const unknownResponse = await fetch(`${baseUrl}/does-not-exist`);

    assert.equal(malformedResponse.status, 400);
    assert.equal(unknownResponse.status, 404);
});
