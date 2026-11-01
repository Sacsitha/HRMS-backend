const globals = require("globals");

module.exports = [
    { ignores: ["node_modules/**", "prisma/migrations/**"] },
    {
        files: ["**/*.js"],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "commonjs",
            globals: globals.node
        },
        rules: {
            "no-unused-vars": ["error", { args: "none" }]
        }
    }
];
