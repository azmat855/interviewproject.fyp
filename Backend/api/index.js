require("dotenv").config()
const app = require("../src/app")
const connectToDB = require("../src/config/database")

let dbPromise = null

function ensureDB() {
    if (!dbPromise) {
        dbPromise = connectToDB()
    }
    return dbPromise
}

module.exports = async (req, res) => {
    await ensureDB()
    return app(req, res)
}
