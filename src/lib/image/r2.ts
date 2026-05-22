// Cloudflare R2 is S3-compatible, so we use the AWS SDK.
// No additional R2-specific SDK is needed.
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { nanoid } from "nanoid"

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
})

const BUCKET = process.env.R2_BUCKET_NAME!
const PUBLIC_URL = process.env.R2_PUBLIC_URL!

// ─── Upload ───────────────────────────────────────────────────────────────────

interface UploadOptions {
  buffer: Buffer
  contentType: string
  folder: string
  filename?: string
}

/**
 * Upload a buffer to R2 and return the public URL.
 * Keys follow the pattern: {folder}/{userId}/{nanoid}.{ext}
 */
export async function uploadToR2({
  buffer,
  contentType,
  folder,
  filename,
}: UploadOptions): Promise<{ key: string; url: string }> {
  const ext = contentType.split("/")[1] ?? "bin"
  const key = `${folder}/${filename ?? nanoid()}.${ext}`

  await r2.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      // Cache for 1 year — images are immutable (content-addressed by nanoid key)
      CacheControl: "public, max-age=31536000, immutable",
    })
  )

  return { key, url: `${PUBLIC_URL}/${key}` }
}

/**
 * Delete an object by its full public URL or R2 key.
 */
export async function deleteFromR2(urlOrKey: string): Promise<void> {
  // Extract key from full URL if a URL was passed
  const key = urlOrKey.startsWith(PUBLIC_URL)
    ? urlOrKey.slice(PUBLIC_URL.length + 1)
    : urlOrKey

  await r2.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }))
}

/**
 * Generate a short-lived pre-signed upload URL for direct client uploads.
 * This is used for large files where routing via the Next.js server would be slow.
 * Expires in 10 minutes.
 */
export async function getUploadPresignedUrl(key: string, contentType: string) {
  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
  })
  return getSignedUrl(r2, command, { expiresIn: 600 })
}
