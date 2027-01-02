const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const prisma = require("../src/config/prisma");
const {
    deleteDocument,
    deleteEmergencyContact,
    downloadDocument,
    listDocuments,
    listEmergencyContacts,
    MAX_DOCUMENT_SIZE,
    updateEmergencyContact,
    uploadDocument
} = require("../src/controllers/employeeRecordsController");

function createResponse() {
    return {
        statusCode: 200,
        body: null,
        headers: {},
        status(statusCode) {
            this.statusCode = statusCode;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        },
        end() {
            this.ended = true;
            return this;
        },
        attachment(name) {
            this.attachmentName = name;
            return this;
        },
        set(headers) {
            Object.assign(this.headers, headers);
            return this;
        },
        send(body) {
            this.body = body;
            return this;
        }
    };
}

async function withPrismaMocks(mocks, run) {
    const originalTransaction = prisma.$transaction;
    const originals = [];
    for (const [model, methods] of Object.entries(mocks)) {
        for (const [method, implementation] of Object.entries(methods)) {
            originals.push([prisma[model], method, prisma[model][method]]);
            prisma[model][method] = implementation;
        }
    }
    prisma.$transaction = (callback) => callback(prisma);

    try {
        await run();
    } finally {
        prisma.$transaction = originalTransaction;
        for (const [model, method, implementation] of originals) {
            model[method] = implementation;
        }
    }
}

async function withDocumentDirectory(run) {
    const originalDirectory = process.env.EMPLOYEE_DOCUMENT_DIRECTORY;
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "hrms-document-tests-"));
    process.env.EMPLOYEE_DOCUMENT_DIRECTORY = directory;
    try {
        await run(directory);
    } finally {
        if (originalDirectory === undefined) {
            delete process.env.EMPLOYEE_DOCUMENT_DIRECTORY;
        } else {
            process.env.EMPLOYEE_DOCUMENT_DIRECTORY = originalDirectory;
        }
        await fs.rm(directory, { recursive: true, force: true });
    }
}

function uploadRequest(bytes, {
    contentType = "application/pdf",
    fileName = "record.pdf",
    contentLength = String(bytes.length),
} = {}) {
    return {
        params: { employeeId: "2" },
        auth: { userId: 8 },
        get(name) {
            const headers = {
                "content-type": contentType,
                "x-file-name": fileName,
                "content-length": contentLength,
            };
            return headers[name.toLowerCase()];
        },
        async *[Symbol.asyncIterator]() {
            yield bytes;
        }
    };
}

test("lists emergency contacts and documents for the requested employee", async () => {
    const contacts = [{ contactId: 4, fullName: "Taylor Contact" }];
    const documents = [{ documentId: 5, originalName: "record.pdf" }];
    await withPrismaMocks({
        emergencyContact: {
            findMany: async ({ where }) => {
                assert.deepEqual(where, { employeeId: 2 });
                return contacts;
            }
        },
        employeeDocument: {
            findMany: async ({ where }) => {
                assert.deepEqual(where, { employeeId: 2 });
                return documents;
            }
        }
    }, async () => {
        const contactsResponse = createResponse();
        await listEmergencyContacts({ params: { employeeId: "2" } }, contactsResponse);
        assert.equal(contactsResponse.statusCode, 200);
        assert.deepEqual(contactsResponse.body.emergencyContacts, contacts);

        const documentsResponse = createResponse();
        await listDocuments({ params: { employeeId: "2" } }, documentsResponse);
        assert.equal(documentsResponse.statusCode, 200);
        assert.deepEqual(documentsResponse.body.documents, documents);
    });
});

test("updates contact fields with normalization and rejects missing contacts", async () => {
    const auditEvents = [];
    let updateData;
    await withPrismaMocks({
        emergencyContact: {
            findFirst: async () => ({ contactId: 4 }),
            update: async ({ data }) => {
                updateData = data;
                return { contactId: 4, ...data };
            }
        },
        securityAudit: {
            create: async ({ data }) => auditEvents.push(data)
        }
    }, async () => {
        const response = createResponse();
        await updateEmergencyContact({
            params: { employeeId: "2", contactId: "4" },
            auth: { userId: 8 },
            body: { fullName: "  Taylor Contact  ", email: " TAYLOR@example.com " }
        }, response);
        assert.equal(response.statusCode, 200);
        assert.deepEqual(updateData, {
            fullName: "Taylor Contact",
            email: "taylor@example.com"
        });
        assert.equal(auditEvents[0].action, "emergency_contact_updated");
    });

    await withPrismaMocks({
        emergencyContact: {
            findFirst: async () => null,
            delete: async () => assert.fail("A missing contact must not be deleted.")
        }
    }, async () => {
        const response = createResponse();
        await deleteEmergencyContact({
            params: { employeeId: "2", contactId: "4" },
            auth: { userId: 8 }
        }, response);
        assert.equal(response.statusCode, 404);
    });
});

test("uploads a PDF using a sanitized filename and records the audit event", async () => {
    await withDocumentDirectory(async (directory) => {
        const bytes = Buffer.from("%PDF-1.7 sample document");
        let storedDocument;
        const auditEvents = [];
        await withPrismaMocks({
            employeeDocument: {
                create: async ({ data }) => {
                    storedDocument = data;
                    return {
                        documentId: 5,
                        originalName: data.originalName,
                        mimeType: data.mimeType,
                        sizeBytes: data.sizeBytes,
                        createdAt: new Date("2027-01-01T00:00:00Z")
                    };
                }
            },
            securityAudit: {
                create: async ({ data }) => auditEvents.push(data)
            }
        }, async () => {
            const response = createResponse();
            await uploadDocument(uploadRequest(bytes, {
                fileName: "C:\\private\\..\\identity.pdf"
            }), response);

            assert.equal(response.statusCode, 201);
            assert.equal(storedDocument.originalName, "identity.pdf");
            assert.equal(storedDocument.uploadedByUserId, 8);
            assert.equal(storedDocument.sizeBytes, bytes.length);
            assert.deepEqual(await fs.readFile(path.join(directory, storedDocument.storageKey)), bytes);
            assert.equal(auditEvents[0].action, "employee_document_uploaded");
        });
    });
});

test("rejects oversized document uploads before reading or persisting data", async () => {
    await withPrismaMocks({
        employeeDocument: {
            create: async () => assert.fail("Oversized files must not be persisted.")
        }
    }, async () => {
        const bytes = Buffer.from("%PDF-1.7");
        const request = uploadRequest(bytes, {
            contentLength: String(MAX_DOCUMENT_SIZE + 1)
        });
        request[Symbol.asyncIterator] = async function* () {
            assert.fail("A declared oversized upload must be rejected before reading.");
        };
        const response = createResponse();
        await uploadDocument(request, response);
        assert.equal(response.statusCode, 413);
    });
});

test("downloads a stored PDF with private no-cache headers", async () => {
    await withDocumentDirectory(async (directory) => {
        const storageKey = "7a52c4df-61c2-4f36-9a5f-f33e7d69e48a";
        const bytes = Buffer.from("%PDF-1.7 sample document");
        await fs.writeFile(path.join(directory, storageKey), bytes);

        await withPrismaMocks({
            employeeDocument: {
                findFirst: async ({ where }) => {
                    assert.deepEqual(where, { employeeId: 2, documentId: 5 });
                    return {
                        documentId: 5,
                        originalName: "record.pdf",
                        mimeType: "application/pdf",
                        sizeBytes: bytes.length,
                        storageKey
                    };
                }
            }
        }, async () => {
            const response = createResponse();
            await downloadDocument({
                params: { employeeId: "2", documentId: "5" }
            }, response);

            assert.equal(response.statusCode, 200);
            assert.equal(response.attachmentName, "record.pdf");
            assert.equal(response.headers["Cache-Control"], "private, no-store");
            assert.equal(response.headers["X-Content-Type-Options"], "nosniff");
            assert.deepEqual(response.body, bytes);
        });
    });
});

test("deletes document metadata and its private file", async () => {
    await withDocumentDirectory(async (directory) => {
        const storageKey = "0e8d7481-26b0-4f1a-9c2c-606a75d1b043";
        await fs.writeFile(path.join(directory, storageKey), "%PDF-1.7");
        let deleteQuery;
        const auditEvents = [];
        await withPrismaMocks({
            employeeDocument: {
                findFirst: async () => ({
                    documentId: 5,
                    mimeType: "application/pdf",
                    sizeBytes: 8,
                    storageKey
                }),
                delete: async ({ where }) => { deleteQuery = where; }
            },
            securityAudit: {
                create: async ({ data }) => auditEvents.push(data)
            }
        }, async () => {
            const response = createResponse();
            await deleteDocument({
                params: { employeeId: "2", documentId: "5" },
                auth: { userId: 8 }
            }, response);

            assert.equal(response.statusCode, 204);
            assert.deepEqual(deleteQuery, { documentId: 5 });
            assert.equal(auditEvents[0].action, "employee_document_deleted");
            await assert.rejects(fs.access(path.join(directory, storageKey)), { code: "ENOENT" });
        });
    });
});
