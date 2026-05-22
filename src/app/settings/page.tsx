"use client"

import { useEffect, useState } from "react"
import { createSupabaseBrowserClient } from "@/lib/supabase/client"

export default function DebugPage() {
  const [session, setSession] = useState<string>("checking...")
  const [cookies, setCookies] = useState<string>("")
  const supabase = createSupabaseBrowserClient()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session
        ? `✅ Logged in as: ${data.session.user.email}`
        : "❌ No session — you need to log in")
    })
    setCookies(document.cookie || "(no cookies found)")
  }, [])

  async function handleSignOut() {
    await supabase.auth.signOut()
    window.location.href = "/auth/login"
  }

  return (
    <div style={{ padding: 32, fontFamily: "monospace", maxWidth: 800 }}>
      <h2>Session status</h2>
      <p style={{ fontSize: 16, marginBottom: 24 }}>{session}</p>
      <h2>Cookies</h2>
      <pre style={{ fontSize: 11, wordBreak: "break-all", whiteSpace: "pre-wrap", background: "#f5f5f5", padding: 12 }}>{cookies}</pre>
      <div style={{ marginTop: 24, display: "flex", gap: 12 }}>
        <a href="/auth/login" style={{ padding: "8px 16px", background: "#111", color: "#fff", borderRadius: 6, textDecoration: "none", fontSize: 14 }}>Go to login</a>
        <button onClick={handleSignOut} style={{ padding: "8px 16px", border: "1px solid #ccc", borderRadius: 6, fontSize: 14, cursor: "pointer" }}>Sign out</button>
      </div>
    </div>
  )
}
