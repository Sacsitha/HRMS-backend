const assert = require("node:assert/strict");
const test = require("node:test");
const {
    getRecruitmentPrincipal,
    requireRecruitmentRole
} = require("../src/middleware/recruitmentAuthorization");

test.describe("Recruitment authorization", { concurrency: false }, () => {
    test("recognizes only the configured recruitment roles from server-side principals", () => {
        assert.equal(getRecruitmentPrincipal({ user: { roles: ["Recruiter"] } }), true);
        assert.equal(getRecruitmentPrincipal({ user: { roles: ["System Admin"] } }), true);
        assert.equal(getRecruitmentPrincipal({ user: { roles: ["Employee"] } }), false);
        assert.equal(getRecruitmentPrincipal({ user: { role: "Recruiter" } }), null);
        assert.equal(getRecruitmentPrincipal({}), null);
    });

    test("returns 401 when authentication middleware has not populated a principal", () => {
        const response = {
            statusCode: null,
            body: null,
            status(code) {
                this.statusCode = code;
                return this;
            },
            json(body) {
                this.body = body;
                return this;
            }
        };
        let nextCalled = false;
        requireRecruitmentRole({}, response, () => {
            nextCalled = true;
        });

        assert.equal(response.statusCode, 401);
        assert.equal(response.body.error.code, "AUTHENTICATION_REQUIRED");
        assert.equal(nextCalled, false);
    });

    test("returns 403 for authenticated principals without a recruitment role", () => {
        const response = {
            statusCode: null,
            body: null,
            status(code) {
                this.statusCode = code;
                return this;
            },
            json(body) {
                this.body = body;
                return this;
            }
        };
        let nextCalled = false;
        requireRecruitmentRole({ user: { roles: ["Department Manager"] } }, response, () => {
            nextCalled = true;
        });

        assert.equal(response.statusCode, 403);
        assert.equal(response.body.error.code, "FORBIDDEN");
        assert.equal(nextCalled, false);
    });

    test("allows an authorized principal to continue to the route handler", () => {
        let nextCalled = false;
        requireRecruitmentRole(
            { user: { roles: ["HR Officer"] } },
            {},
            () => {
                nextCalled = true;
            }
        );
        assert.equal(nextCalled, true);
    });
});
