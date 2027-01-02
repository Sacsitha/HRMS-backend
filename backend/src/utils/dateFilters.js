// Expand a validated UTC date to its final millisecond for inclusive database range filters.
const endOfDay = (date) => {
    const end = new Date(date);
    end.setUTCHours(23, 59, 59, 999);
    return end;
};

const parseIsoDate = (value) => {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
        ? date
        : null;
};

const parseDateRange = (query) => {
    const range = {};

    for (const key of ["from", "to"]) {
        if (query[key] !== undefined) {
            range[key] = parseIsoDate(query[key]);
            if (!range[key]) {
                return { error: `${key} must be a valid YYYY-MM-DD date` };
            }
        }
    }

    if (range.from && range.to && range.from > range.to) {
        return { error: "from must be on or before to" };
    }

    return { range };
};

module.exports = {
    endOfDay,
    parseIsoDate,
    parseDateRange
};
