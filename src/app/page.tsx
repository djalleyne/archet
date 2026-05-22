import { redirect } from "next/navigation"

// Root route redirects to wardrobe.
// Middleware handles the auth check — unauthenticated users are sent to /auth/login.
export default function HomePage() {
  redirect("/wardrobe")
}
