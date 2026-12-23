// The rating criteria used in every evaluation.
// To add or rename a criterion, change this file together with the Prisma model.
const CRITERIA = ["workQuality", "productivity", "teamwork", "communication"];

const MIN_RATING = 1;
const MAX_RATING = 5;

// Checks every criterion that is present in the body.
// When requireAll is true, all criteria must be present.
// Returns an error message, or null when everything is valid.
const validateRatings = (body, requireAll = false) => {
  for (const name of CRITERIA) {
    const value = body[name];
    if (value === undefined) {
      if (requireAll) return `${name} is required`;
      continue;
    }
    if (!Number.isInteger(value) || value < MIN_RATING || value > MAX_RATING) {
      return `${name} must be a whole number between ${MIN_RATING} and ${MAX_RATING}`;
    }
  }
  return null;
};

// Overall rating = average of all criteria, rounded to 2 decimal places
const calculateOverallRating = (ratings) => {
  const total = CRITERIA.reduce((sum, name) => sum + ratings[name], 0);
  return Math.round((total / CRITERIA.length) * 100) / 100;
};

module.exports = { CRITERIA, MIN_RATING, MAX_RATING, validateRatings, calculateOverallRating };