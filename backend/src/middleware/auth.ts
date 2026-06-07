import { Request, Response, NextFunction } from "express"
import { adminAuth } from "../lib/firebase"
import type { Role } from "../types"

declare global {
  namespace Express {
    interface Request {
      user: {
        uid: string
        email: string
        role: Role
        companyId: string
      }
    }
  }
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or malformed Authorization header" })
    return
  }

  const token = authHeader.slice(7)

  try {
    const decoded = await adminAuth.verifyIdToken(token)
    req.user = {
      uid: decoded.uid,
      email: decoded.email ?? "",
      role: (decoded.role as Role) ?? "employee",
      companyId: decoded.companyId ?? "",
    }
    next()
  } catch {
    res.status(403).json({ error: "Invalid or expired token" })
  }
}
