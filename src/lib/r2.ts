import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']|["']$/g, '').trim();
}

function readR2Config() {
  const accountId = cleanEnvValue(process.env.R2_ACCOUNT_ID);
  const accessKeyId = cleanEnvValue(process.env.R2_ACCESS_KEY_ID);
  const secretAccessKey = cleanEnvValue(process.env.R2_SECRET_ACCESS_KEY);
  const bucketName = cleanEnvValue(process.env.R2_BUCKET_NAME);
  let endpoint = cleanEnvValue(process.env.R2_ENDPOINT);

  if (endpoint && !/^https?:\/\//i.test(endpoint)) {
    endpoint = `https://${endpoint}`;
  }

  // Always normalize to origin-only and auto-correct public .r2.dev URLs to S3 API endpoint
  if (endpoint) {
    try {
      const parsed = new URL(endpoint);
      if (parsed.hostname.endsWith('.r2.cloudflarestorage.com')) {
        endpoint = parsed.origin;
      } else if (accountId) {
        endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
      } else {
        endpoint = parsed.origin;
      }
    } catch {
      endpoint = accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '';
    }
  } else if (accountId) {
    endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName, endpoint };
}

let cachedR2Signature = '';
let cachedR2Client: S3Client | null = null;

export function checkR2Configured(): boolean {
  const { accessKeyId, secretAccessKey, bucketName, endpoint } = readR2Config();
  return Boolean(accessKeyId && secretAccessKey && bucketName && endpoint);
}

function getR2Client(): { client: S3Client; bucketName: string; endpoint: string } | null {
  const { accessKeyId, secretAccessKey, bucketName, endpoint } = readR2Config();
  if (!accessKeyId || !secretAccessKey || !bucketName || !endpoint) return null;

  const signature = `${endpoint}|${bucketName}|${accessKeyId}`;
  if (cachedR2Client && cachedR2Signature === signature) {
    return { client: cachedR2Client, bucketName, endpoint };
  }

  cachedR2Client = new S3Client({
    region: 'auto',
    endpoint,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
  cachedR2Signature = signature;
  return { client: cachedR2Client, bucketName, endpoint };
}

function formatR2Error(err: unknown, action: string): Error {
  const { bucketName, endpoint, accessKeyId, secretAccessKey } = readR2Config();
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const code =
    err && typeof err === 'object' && 'Code' in err
      ? String((err as { Code?: unknown }).Code || '')
      : err && typeof err === 'object' && 'name' in err
        ? String((err as { name?: unknown }).name || '')
        : '';

  console.error('[R2_ERROR]', {
    action,
    code,
    rawMessage,
    bucketName,
    endpoint,
    accessKeyLen: accessKeyId.length,
    secretKeyLen: secretAccessKey.length,
  });

  if (/access\s*denied|forbidden|signaturedoesnotmatch/i.test(`${code} ${rawMessage}`)) {
    const keyHint =
      accessKeyId.length !== 32 || secretAccessKey.length !== 64
        ? ` (Key lengths look unusual: Access Key is ${accessKeyId.length} chars [expected 32], Secret Key is ${secretAccessKey.length} chars [expected 64] — make sure you used R2 S3 Access Key ID & Secret Access Key, not the API Token.)`
        : '';
    return new Error(
      `R2 Access Denied (${code || 'AccessDenied'}) for bucket "${bucketName}" at ${endpoint}. Ensure your R2 API Token has "Object Read & Write" permission for bucket "${bucketName}" and matches this account.${keyHint}`
    );
  }
  return new Error(rawMessage || `Storage error while ${action}.`);
}

export const isR2Configured = checkR2Configured();

function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() || 'slip.jpg';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.+/g, '.');
  return cleaned.slice(0, 80) || 'slip.jpg';
}

export async function uploadSlipToR2(params: {
  buffer: Buffer;
  originalName: string;
  contentType: string;
}): Promise<{ key: string; fileName: string }> {
  const r2 = getR2Client();
  if (!r2) {
    throw new Error(
      'Cloudflare R2 storage is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, and R2_ENDPOINT.'
    );
  }

  const safeName = sanitizeFileName(params.originalName);
  const key = `slips/${Date.now()}-${safeName}`;

  try {
    await r2.client.send(
      new PutObjectCommand({
        Bucket: r2.bucketName,
        Key: key,
        Body: params.buffer,
        ContentType: params.contentType,
      })
    );
  } catch (err) {
    throw formatR2Error(err, 'uploading payment slip');
  }

  return { key, fileName: safeName };
}

export async function getSlipSignedUrl(key: string, expiresInSeconds = 300): Promise<string> {
  const r2 = getR2Client();
  if (!r2) {
    throw new Error('Cloudflare R2 storage is not configured.');
  }
  if (!key || !key.startsWith('slips/')) {
    throw new Error('Invalid R2 object key.');
  }

  const command = new GetObjectCommand({
    Bucket: r2.bucketName,
    Key: key,
  });

  return getSignedUrl(r2.client, command, { expiresIn: expiresInSeconds });
}

export async function deleteSlipFromR2(key: string): Promise<void> {
  const r2 = getR2Client();
  if (!r2) {
    throw new Error('Cloudflare R2 storage is not configured.');
  }
  if (!key || !key.startsWith('slips/')) {
    return;
  }

  await r2.client.send(
    new DeleteObjectCommand({
      Bucket: r2.bucketName,
      Key: key,
    })
  );
}

const BRANDING_KEY_REGEX = /^branding\/[a-zA-Z0-9._-]+$/;

export async function uploadBrandingAssetToR2(params: {
  buffer: Buffer;
  kind: 'logo' | 'favicon';
  originalName: string;
  contentType: string;
}): Promise<{ key: string; fileName: string }> {
  const r2 = getR2Client();
  if (!r2) {
    throw new Error('Cloudflare R2 storage is not configured.');
  }

  const safeName = sanitizeFileName(params.originalName);
  const key = `branding/${params.kind}-${Date.now()}-${safeName}`;

  try {
    await r2.client.send(
      new PutObjectCommand({
        Bucket: r2.bucketName,
        Key: key,
        Body: params.buffer,
        ContentType: params.contentType,
      })
    );
  } catch (err) {
    throw formatR2Error(err, `uploading ${params.kind}`);
  }

  return { key, fileName: safeName };
}

export async function getBrandingAssetFromR2(
  key: string
): Promise<{ buffer: Buffer; contentType: string }> {
  const r2 = getR2Client();
  if (!r2) {
    throw new Error('Cloudflare R2 storage is not configured.');
  }
  if (!BRANDING_KEY_REGEX.test(key)) {
    throw new Error('Invalid branding asset key.');
  }

  const response = await r2.client.send(
    new GetObjectCommand({
      Bucket: r2.bucketName,
      Key: key,
    })
  );

  if (!response.Body) {
    throw new Error('Branding asset not found.');
  }

  const bytes = await response.Body.transformToByteArray();
  return {
    buffer: Buffer.from(bytes),
    contentType: response.ContentType || 'application/octet-stream',
  };
}

export async function deleteBrandingAssetFromR2(key: string): Promise<void> {
  const r2 = getR2Client();
  if (!r2 || !BRANDING_KEY_REGEX.test(key)) return;
  await r2.client.send(
    new DeleteObjectCommand({
      Bucket: r2.bucketName,
      Key: key,
    })
  );
}
