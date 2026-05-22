import { serve } from "inngest/next"
import { inngest } from "@/lib/inngest/client"
import { processUploadedItem, processUrlImport } from "@/lib/inngest/functions"

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [processUploadedItem, processUrlImport],
  signingKey: process.env.NODE_ENV === "development"
    ? undefined
    : process.env.INNGEST_SIGNING_KEY,
})
