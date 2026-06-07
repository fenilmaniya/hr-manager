import { Request, Response, NextFunction } from "express"
import type { Role } from "../types"

export function requireRole(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!roles.includes(req.user?.role)) {
      res.status(403).json({ error: "Insufficient permissions" })
      return
    }
    next()
  }
}
