const express = require("express");
const authenticate = require("../middleware/authenticate");
const {
    enrollInCourse,
    getTrainingCourses
} = require("../controllers/training.controller");

const router = express.Router();

router.use(authenticate);
router.get("/courses", getTrainingCourses);
router.post("/courses/:courseId/enroll", enrollInCourse);

module.exports = router;
