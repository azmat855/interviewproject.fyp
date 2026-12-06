require("dotenv").config()
const http = require("http")
const { Server } = require("socket.io")
const app = require("./src/app")
const connectToDB = require("./src/config/database")
const registerInterviewSocket = require("./src/sockets/interview.socket")
const dns = require('dns')

// Google ke public DNS servers set 
const dns = require('dns');
dns.setServers(['1.1.1.1', '8.8.8.8']);

// Database connection establish karein
connectToDB()

// HTTP server create karein Express app ke sath
const server = http.createServer(app)

// Socket.IO initialize karein secure CORS config ke sath
const io = new Server(server, {
    cors: {
        origin: (origin, callback) => {
            if (!origin || /^(http|https):\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) {
                return callback(null, true)
            }
            return callback(new Error("Not allowed by CORS"))
        },
        credentials: true
    }
})

// Interview socket handlers register karein
registerInterviewSocket(io)


const port = process.env.PORT 
server.listen(port, () => {
    console.log(`Server is running on port ${port}`)
})