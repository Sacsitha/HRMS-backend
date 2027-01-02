const express = require("express");
const {
    createEmergencyContact,
    deleteDocument,
    deleteEmergencyContact,
    downloadDocument,
    listDocuments,
    listEmergencyContacts,
    uploadDocument,
    updateEmergencyContact
} = require("../controllers/employeeRecordsController");
const {
    createEmploymentRecord,
    listEmploymentHistory: getEmploymentHistory,
    offboardEmployee,
    reactivateEmployee
} = require("../controllers/organizationController");
const authenticate = require("../middleware/authenticate");
const authorizeEmployeeAccess = require("../middleware/authorizeEmployeeAccess");
const authorizePermission = require("../middleware/authorizePermission");

const router = express.Router();

// Employment lifecycle actions require explicit permissions; personal records use employee-scope authorization.
router.get(
    "/:employeeId/employment-history",
    authenticate,
    authorizePermission("employees:read"),
    getEmploymentHistory
);
router.post(
    "/:employeeId/employment-history",
    authenticate,
    authorizePermission("employees:employment:manage"),
    createEmploymentRecord
);
router.post(
    "/:employeeId/offboard",
    authenticate,
    authorizePermission("employees:offboard"),
    offboardEmployee
);
router.post(
    "/:employeeId/reactivate",
    authenticate,
    authorizePermission("employees:offboard"),
    reactivateEmployee
);

router.get("/:employeeId/emergency-contacts", authenticate, authorizeEmployeeAccess, listEmergencyContacts);
router.post("/:employeeId/emergency-contacts", authenticate, authorizeEmployeeAccess, createEmergencyContact);
router.patch(
    "/:employeeId/emergency-contacts/:contactId",
    authenticate,
    authorizeEmployeeAccess,
    updateEmergencyContact
);
router.delete(
    "/:employeeId/emergency-contacts/:contactId",
    authenticate,
    authorizeEmployeeAccess,
    deleteEmergencyContact
);

router.get("/:employeeId/documents", authenticate, authorizeEmployeeAccess, listDocuments);
router.post("/:employeeId/documents", authenticate, authorizeEmployeeAccess, uploadDocument);
router.get(
    "/:employeeId/documents/:documentId",
    authenticate,
    authorizeEmployeeAccess,
    downloadDocument
);
router.delete(
    "/:employeeId/documents/:documentId",
    authenticate,
    authorizeEmployeeAccess,
    deleteDocument
);

module.exports = router;
