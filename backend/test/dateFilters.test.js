const assert = require("node:assert/strict");
const { test } = require("node:test");
const { endOfDay, parseDateRange, parseIsoDate } = require("../src/utils/dateFilters");

test("parses a valid ISO calendar date at UTC midnight", () => {
    assert.equal(
        parseIsoDate("2026-03-31").toISOString(),
        "2026-03-31T00:00:00.000Z"
    );
});

test("rejects malformed and impossible calendar dates", () => {
    assert.equal(parseIsoDate("03-31-2026"), null);
    assert.equal(parseIsoDate("2026-02-30"), null);
});

test("parses inclusive date ranges and rejects reversed ranges", () => {
    const parsed = parseDateRange({
        from: "2026-03-01",
        to: "2026-03-31"
    });

    assert.equal(parsed.range.from.toISOString(), "2026-03-01T00:00:00.000Z");
    assert.equal(endOfDay(parsed.range.to).toISOString(), "2026-03-31T23:59:59.999Z");
    assert.equal(
        parseDateRange({ from: "2026-04-01", to: "2026-03-31" }).error,
        "from must be on or before to"
    );
});
