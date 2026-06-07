import "express-async-errors"
import express, { Request, Response, NextFunction } from "express"
import cors from "cors"
import helmet from "helmet"
import dotenv from "dotenv"

dotenv.config()

const app = express()

app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",
    credentials: true,
  }),
)
app.use(helmet())
app.use(express.json())

app.get("/health", (_req, res) => {
  res.json({ ok: true })
})

// Routes
import authRouter from "./routes/auth"
app.use("/api/auth", authRouter)

import notificationsRouter from "./routes/notifications"
app.use("/api/notifications", notificationsRouter)

import leaveBalancesRouter from "./routes/leave-balances"
app.use("/api/leave-balances", leaveBalancesRouter)

import leaveRequestsRouter from "./routes/leave-requests"
app.use("/api/leave-requests", leaveRequestsRouter)

import leaveTypesRouter from "./routes/leave-types"
app.use("/api/leave-types", leaveTypesRouter)

import holidaysRouter from "./routes/holidays"
app.use("/api/holidays", holidaysRouter)

import regionsRouter from "./routes/regions"
app.use("/api/regions", regionsRouter)

import adminRouter from "./routes/admin"
app.use("/api/admin", adminRouter)

import departmentsRouter from "./routes/departments"
app.use("/api/departments", departmentsRouter)

import employeesRouter from "./routes/employees"
app.use("/api/employees", employeesRouter)

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err)
  res.status(500).json({ error: err.message ?? "Internal server error" })
})

const PORT = process.env.PORT ?? 3001
app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`)
})

export default app
