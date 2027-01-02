const operations = {
    findBy: "findUnique",
    findFirst: "findFirst",
    list: "findMany",
    create: "create",
    update: "update",
    updateMany: "updateMany",
    delete: "delete",
    deleteMany: "deleteMany",
    count: "count",
    group: "groupBy",
    aggregate: "aggregate",
};

function createRepository(client, entity) {
    // Keep Prisma delegate access behind this entity-scoped persistence boundary.
    return Object.fromEntries(
        Object.entries(operations).map(([name, operation]) => [
                name,
                (query) => {
                    const delegate = client[entity];
                    if (!delegate || typeof delegate[operation] !== "function") {
                        throw new Error(`Persistence operation ${entity}.${name} is unavailable`);
                    }
                    return delegate[operation](query);
                },
            ]),
    );
}

module.exports = createRepository;
