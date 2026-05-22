import { Inngest } from "inngest"

export const inngest = new Inngest({
  id: "archet",
  name: "Archet",
  isDev: process.env.NODE_ENV === "development",
})
