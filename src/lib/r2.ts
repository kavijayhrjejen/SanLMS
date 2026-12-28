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
  let endpoint =
    cleanEnvValue(process.env.R2_ENDPOINT) ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

  // Strip trailing slashes and accidental /<bucketName> suffix copied from Cloudflare R2 S3 URL
  if (endpoint) {
    endpoint = endpoint.replace(/\/+$/, '');
    if (bucketName && endpoint.toLowerCase().endsWith(`/${bucketName.toLowerCase()}`)) {
      endpoint = endpoint.slice(0, -(bucketName.length + 1)).replace(/\/+$/, '');
    }
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName, endpoint };
}

let cachedR2Signature = '';
let cachedR2Client: S3Client | null = null;

export function checkR2Configured(): boolean {
  const { accessKeyId, secretAccessKey, bucketName, endpoint } = readR2Config();
  return Boolean(accessKeyId && secretAccessKey && bucketName && endpoint);
}

function getR2Client(): { client: S3Client; bucketName: string } | null {
  const { accessKeyId, secretAccessKey, bucketName, endpoint } = readR2Config();
  if (!accessKeyId || !secretAccessKey || !bucketName || !endpoint) return null;

  const signature = `${endpoint}|${bucketName}|${accessKeyId}`;
  if (cachedR2Client && cachedR2Signature === signature) {
    return { client: cachedR2Client, bucketName };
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
  return { client: cachedR2Client, bucketName };
}

function formatR2Error(err: unknown, action: string): Error {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const code =
    err && typeof err === 'object' && 'Code' in err
      ? String((err as { Code?: unknown }).Code || '')
      : err && typeof err === 'object' && 'name' in err
        ? String((err as { name?: unknown }).name || '')
        : '';

  if (/access\s*denied|forbidden|signaturedoesnotmatch/i.test(`${code} ${rawMessage}`)) {
    return new Error(
      `Storage Access Denied while ${action}. Check that your R2 API token has Object Read & Write permissions for the configured bucket and that R2_ENDPOINT is https://<ACCOUNT_ID>.r2.cloudflarestorage.com (without the bucket name at the end).`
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
