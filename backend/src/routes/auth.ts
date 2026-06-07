import { Router } from "express"
import { authenticate } from "../middleware/auth"
import { adminAuth, db } from "../lib/firebase"
import { getEmailIndex } from "../db/email-index"

const router = Router()

router.get("/me", authenticate, async (req, res) => {
  const { uid, email } = req.user

  // Step 1: look up companyId + userId from root-level email index
  const index = await getEmailIndex(email)

  if (!index) {
    res.status(404).json({ error: "User not found. Contact your administrator." })
    return
  }

  // Step 2: fetch the user doc directly from the correct company subcollection
  const userDoc = await db
    .collection("companies")
    .doc(index.companyId)
    .collection("users")
    .doc(index.userId)
    .get()

  if (!userDoc.exists) {
    res.status(404).json({ error: "User not found. Contact your administrator." })
    return
  }

  const data = userDoc.data()!

  if (data.status === "inactive") {
    res.status(403).json({ error: "Your account has been deactivated. Contact your administrator." })
    return
  }

  // Step 3: sync Firebase custom claims if stale
  const claimsNeedUpdate =
    req.user.role !== data.role || req.user.companyId !== data.companyId

  if (claimsNeedUpdate) {
    await adminAuth.setCustomUserClaims(uid, {
      role: data.role,
      companyId: data.companyId,
    })
  }

  res.json({
    uid,
    email: data.email,
    name: data.displayName,
    role: data.role,
    companyId: data.companyId,
    avatarColor: data.avatarColor,
    departmentId: data.departmentId ?? null,
    managerId: data.managerId ?? null,
    regionId: data.regionId ?? null,
    claimsUpdated: claimsNeedUpdate,
  })
})

export default router
