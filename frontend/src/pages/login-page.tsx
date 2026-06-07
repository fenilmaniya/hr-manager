import { useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { useAuth } from "@/contexts/auth-context"
import { MicrosoftLoginCard } from "@/components/auth/microsoft-login-card"
import Spinner from "@/components/ui/spinner"

export default function LoginPage() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (!loading && user) {
      navigate("/", { replace: true })
    }
  }, [user, loading, navigate])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f4ef]">
        <Spinner size="lg" />
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f6f4ef] px-4"
         style={{ "--accent-primary": "#0F766E", "--accent-dark": "#0D6660", "--accent-tint": "#ECFDF5" } as React.CSSProperties}>
      <MicrosoftLoginCard />
    </div>
  )
}
