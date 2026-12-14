import fs from "fs";
import path from "path";
import { uploadsDir } from "./db";

export type StoredObject = {
  body: Buffer;
  contentType: string;
};

function s3Configured(): boolean {
  return Boolean(process.env.S3_BUCKET && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY);
}

function contentTypeFor(key: string): string {
  const ext = path.extname(key).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".gif") return "image/gif";
  return "image/jpeg";
}

function safeKey(key: string): string {
  if (!/^[a-zA-Z0-9/_\-.]+$/.test(key) || key.includes("..")) {
    throw new Error("Invalid storage key");
  }
  return key;
}

export async function putStoredObject(key: string, body: Buffer, contentType: string): Promise<void> {
  const safe = safeKey(key);
  if (!s3Configured()) {
    const file = path.join(uploadsDir(), safe);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
    return;
  }
  const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const client = new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
    },
  });
  await client.send(
    new PutObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: safe,
      Body: body,
      ContentType: contentType,
    }),
  );
}

export async function readStoredObject(key: string): Promise<StoredObject | null> {
  const safe = safeKey(key);
  if (!s3Configured()) {
    const file = path.join(uploadsDir(), safe);
    const root = path.resolve(uploadsDir());
    const resolved = path.resolve(file);
    if (!resolved.startsWith(root)) return null;
    if (!fs.existsSync(resolved)) return null;
    return { body: fs.readFileSync(resolved), contentType: contentTypeFor(safe) };
  }
  const { S3Client, GetObjectCommand } = await import("@aws-sdk/client-s3");
  const client = new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
    },
  });
  try {
    const result = await client.send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: safe }));
    const bytes = await result.Body?.transformToByteArray();
    if (!bytes) return null;
    return {
      body: Buffer.from(bytes),
      contentType: result.ContentType || contentTypeFor(safe),
    };
  } catch {
    return null;
  }
}

export async function deleteStoredObject(key: string): Promise<void> {
  const safe = safeKey(key);
  if (!s3Configured()) {
    const file = path.join(uploadsDir(), safe);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return;
  }
  const { S3Client, DeleteObjectCommand } = await import("@aws-sdk/client-s3");
  const client = new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
    },
  });
  await client.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: safe }));
}
