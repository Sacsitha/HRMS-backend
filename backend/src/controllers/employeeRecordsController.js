const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const models = require("../models");

// Employee documents are stored outside the public web root and changes are audit-recorded.
const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateContact(body, partial = false) {
    if (!isObject(body)) return { error: "Request body must be a JSON object." };
    const allowed = ["fullName", "relationship", "phone", "email"];
    const unsupported = Object.keys(body).filter((field) => !allowed.includes(field));
    if (unsupported.length) return { error: `Unsupported fields: ${unsupported.join(", ")}.` };
    if (Object.keys(body).length === 0) return { error: "At least one contact field is required." };
    const required = partial ? [] : ["fullName", "relationship", "phone"];
    if (required.some((field) => !Object.hasOwn(body, field))) {
        return { error: "fullName, relationship, and phone are required." };
    }

    const value = {};
    for (const [field, maxLength] of [
        ["fullName", 150],
        ["relationship", 80],
        ["phone", 30]
    ]) {
        if (!Object.hasOwn(body, field)) continue;
        if (typeof body[field] !== "string" || !body[field].trim() || body[field].trim().length > maxLength) {
            return { error: `${field} must be a non-empty string of ${maxLength} characters or fewer.` };
        }
        value[field] = body[field].trim();
    }
    if (Object.hasOwn(body, "email")) {
        if (
            body.email !== null
            && (typeof body.email !== "string"
                || body.email.length > 150
                || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()))
        ) {
            return { error: "email must be a valid email address of 150 characters or fewer, or null." };
        }
        value.email = body.email === null ? null : body.email.trim().toLowerCase();
    }
    return { value };
}

async function writeAudit(transaction, userId, action, entityType, entityId, details = {}) {
    await transaction.securityAudit.create({
        data: { userId, action, entityType, entityId, details }
    });
}

async function listEmergencyContacts(req, res) {
    const employeeId = Number(req.params.employeeId);
    try {
        const contacts = await models.emergencyContact.list({
            where: { employeeId },
            orderBy: { contactId: "asc" }
        });
        return res.status(200).json({ emergencyContacts: contacts });
    } catch (error) {
        console.error("Unable to list emergency contacts:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to list emergency contacts." });
    }
}

async function createEmergencyContact(req, res) {
    const employeeId = Number(req.params.employeeId);
    const validation = validateContact(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    try {
        const result = await models.withTransaction(async (transaction) => {
            const contact = await transaction.emergencyContact.create({
                data: { employeeId, ...validation.value }
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "emergency_contact_created",
                "emergency_contact",
                contact.contactId,
                { employeeId }
            );
            return contact;
        });
        return res.status(201).json({ emergencyContact: result });
    } catch (error) {
        if (error && error.code === "P2003") {
            return res.status(404).json({ error: "Employee not found." });
        }
        console.error("Unable to create emergency contact:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to create emergency contact." });
    }
}

async function updateEmergencyContact(req, res) {
    const employeeId = Number(req.params.employeeId);
    const contactId = Number(req.params.contactId);
    if (!Number.isSafeInteger(contactId) || contactId < 1) {
        return res.status(400).json({ error: "A valid contact ID is required." });
    }
    const validation = validateContact(req.body, true);
    if (validation.error) return res.status(400).json({ error: validation.error });
    try {
        const existing = await models.emergencyContact.findFirst({
            where: { employeeId, contactId }
        });
        if (!existing) return res.status(404).json({ error: "Emergency contact not found." });
        const contact = await models.withTransaction(async (transaction) => {
            const updated = await transaction.emergencyContact.update({
                where: { contactId },
                data: validation.value
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "emergency_contact_updated",
                "emergency_contact",
                contactId,
                { employeeId }
            );
            return updated;
        });
        return res.status(200).json({ emergencyContact: contact });
    } catch (error) {
        console.error("Unable to update emergency contact:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to update emergency contact." });
    }
}

async function deleteEmergencyContact(req, res) {
    const employeeId = Number(req.params.employeeId);
    const contactId = Number(req.params.contactId);
    if (!Number.isSafeInteger(contactId) || contactId < 1) {
        return res.status(400).json({ error: "A valid contact ID is required." });
    }
    try {
        const existing = await models.emergencyContact.findFirst({
            where: { employeeId, contactId },
            select: { contactId: true }
        });
        if (!existing) return res.status(404).json({ error: "Emergency contact not found." });
        await models.withTransaction(async (transaction) => {
            await transaction.emergencyContact.delete({ where: { contactId } });
            await writeAudit(
                transaction,
                req.auth.userId,
                "emergency_contact_deleted",
                "emergency_contact",
                contactId,
                { employeeId }
            );
        });
        return res.status(204).end();
    } catch (error) {
        console.error("Unable to delete emergency contact:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to delete emergency contact." });
    }
}

function getDocumentDirectory() {
    return path.resolve(
        process.env.EMPLOYEE_DOCUMENT_DIRECTORY
            || path.join(__dirname, "..", "..", "private-employee-documents")
    );
}

function getStoredDocumentPath(storageKey) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(storageKey)) {
        throw new Error("Stored document key is invalid.");
    }
    return path.join(getDocumentDirectory(), storageKey);
}

function detectMimeType(bytes) {
    if (bytes.length >= 5 && bytes.subarray(0, 5).toString("ascii") === "%PDF-") {
        return "application/pdf";
    }
    if (
        bytes.length >= 3
        && bytes[0] === 0xff
        && bytes[1] === 0xd8
        && bytes[2] === 0xff
    ) {
        return "image/jpeg";
    }
    if (
        bytes.length >= 8
        && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ) {
        return "image/png";
    }
    return null;
}

function sanitizeOriginalName(value) {
    if (typeof value !== "string") return null;
    const filename = path.posix.basename(path.win32.basename(value))
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim();
    return filename && filename.length <= 255 ? filename : null;
}

async function readUpload(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_DOCUMENT_SIZE) {
            return { error: "File exceeds the 10 MB limit.", status: 413 };
        }
        chunks.push(chunk);
    }
    return { bytes: Buffer.concat(chunks, size), size };
}

async function listDocuments(req, res) {
    const employeeId = Number(req.params.employeeId);
    try {
        const documents = await models.employeeDocument.list({
            where: { employeeId },
            orderBy: { createdAt: "desc" },
            select: {
                documentId: true,
                originalName: true,
                mimeType: true,
                sizeBytes: true,
                createdAt: true
            }
        });
        return res.status(200).json({ documents });
    } catch (error) {
        console.error("Unable to list employee documents:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to list employee documents." });
    }
}

async function uploadDocument(req, res) {
    const employeeId = Number(req.params.employeeId);
    const declaredMimeType = (req.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const originalName = sanitizeOriginalName(req.get("x-file-name"));
    const declaredLength = Number(req.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_DOCUMENT_SIZE) {
        return res.status(413).json({ error: "File exceeds the 10 MB limit." });
    }
    if (!ALLOWED_MIME_TYPES.has(declaredMimeType) || !originalName) {
        return res.status(400).json({
            error: "Upload a PDF, JPEG, or PNG with a valid X-File-Name header."
        });
    }

    let upload;
    try {
        upload = await readUpload(req);
    } catch (error) {
        console.error("Unable to read employee document upload:", error && (error.code || error.name) || "Unknown error");
        return res.status(400).json({ error: "Unable to read uploaded file." });
    }
    if (upload.error) return res.status(upload.status).json({ error: upload.error });
    if (upload.size === 0) return res.status(400).json({ error: "Uploaded file must not be empty." });
    if (detectMimeType(upload.bytes) !== declaredMimeType) {
        return res.status(400).json({ error: "File contents do not match the declared content type." });
    }

    const storageKey = randomUUID();
    const directory = getDocumentDirectory();
    const filePath = path.join(directory, storageKey);
    try {
        await fs.mkdir(directory, { recursive: true, mode: 0o700 });
        await fs.writeFile(filePath, upload.bytes, { flag: "wx", mode: 0o600 });
        const document = await models.withTransaction(async (transaction) => {
            const created = await transaction.employeeDocument.create({
                data: {
                    employeeId,
                    uploadedByUserId: req.auth.userId,
                    originalName,
                    mimeType: declaredMimeType,
                    sizeBytes: upload.size,
                    storageKey
                },
                select: {
                    documentId: true,
                    originalName: true,
                    mimeType: true,
                    sizeBytes: true,
                    createdAt: true
                }
            });
            await writeAudit(
                transaction,
                req.auth.userId,
                "employee_document_uploaded",
                "employee_document",
                created.documentId,
                { employeeId, mimeType: declaredMimeType, sizeBytes: upload.size }
            );
            return created;
        });
        return res.status(201).json({ document });
    } catch (error) {
        await fs.unlink(filePath).catch((cleanupError) => {
            if (!cleanupError || cleanupError.code !== "ENOENT") {
                console.error(
                    "Unable to clean up failed employee document upload:",
                    cleanupError && (cleanupError.code || cleanupError.name) || "Unknown error"
                );
            }
        });
        if (error && error.code === "P2003") {
            return res.status(404).json({ error: "Employee not found." });
        }
        console.error("Unable to save employee document:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to save employee document." });
    }
}

async function downloadDocument(req, res) {
    const employeeId = Number(req.params.employeeId);
    const documentId = Number(req.params.documentId);
    if (!Number.isSafeInteger(documentId) || documentId < 1) {
        return res.status(400).json({ error: "A valid document ID is required." });
    }
    try {
        const document = await models.employeeDocument.findFirst({
            where: { employeeId, documentId }
        });
        if (!document) return res.status(404).json({ error: "Document not found." });
        if (!ALLOWED_MIME_TYPES.has(document.mimeType)) {
            console.error("Stored employee document has an unsupported content type.");
            return res.status(500).json({ error: "Document file is unavailable." });
        }
        const bytes = await fs.readFile(getStoredDocumentPath(document.storageKey));
        if (detectMimeType(bytes) !== document.mimeType) {
            console.error("Stored employee document content does not match its recorded type.");
            return res.status(500).json({ error: "Document file is unavailable." });
        }
        res.attachment(document.originalName);
        res.set({
            "Content-Type": document.mimeType,
            "Content-Length": String(document.sizeBytes),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff"
        });
        return res.status(200).send(bytes);
    } catch (error) {
        if (error && error.code === "ENOENT") {
            console.error("Employee document file is missing from private storage.");
            return res.status(404).json({ error: "Document file is unavailable." });
        }
        console.error("Unable to retrieve employee document:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to retrieve employee document." });
    }
}

async function deleteDocument(req, res) {
    const employeeId = Number(req.params.employeeId);
    const documentId = Number(req.params.documentId);
    if (!Number.isSafeInteger(documentId) || documentId < 1) {
        return res.status(400).json({ error: "A valid document ID is required." });
    }
    try {
        const document = await models.employeeDocument.findFirst({
            where: { employeeId, documentId }
        });
        if (!document) return res.status(404).json({ error: "Document not found." });
        await models.withTransaction(async (transaction) => {
            await transaction.employeeDocument.delete({ where: { documentId } });
            await writeAudit(
                transaction,
                req.auth.userId,
                "employee_document_deleted",
                "employee_document",
                documentId,
                { employeeId, mimeType: document.mimeType, sizeBytes: document.sizeBytes }
            );
        });
        try {
            await fs.unlink(getStoredDocumentPath(document.storageKey));
        } catch (error) {
            if (!error || error.code !== "ENOENT") {
                console.error("Unable to remove private employee document:", error && (error.code || error.name) || "Unknown error");
                return res.status(500).json({ error: "Document metadata was removed but the file could not be deleted." });
            }
        }
        return res.status(204).end();
    } catch (error) {
        console.error("Unable to delete employee document:", error && (error.code || error.name) || "Unknown error");
        return res.status(500).json({ error: "Unable to delete employee document." });
    }
}

module.exports = {
    listEmergencyContacts,
    createEmergencyContact,
    updateEmergencyContact,
    deleteEmergencyContact,
    listDocuments,
    uploadDocument,
    downloadDocument,
    deleteDocument,
    MAX_DOCUMENT_SIZE
};
