import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const docsDir = path.join(root, 'content', 'demo-docs');
const api = (process.env.API_BASE_URL ?? 'http://127.0.0.1:43110').replace(/\/$/, '');
const email = process.env.DEMO_ADMIN_EMAIL;
const password = process.env.DEMO_ADMIN_PASSWORD;
if (!email || !password) {
  throw new Error(
    'Set DEMO_ADMIN_EMAIL and DEMO_ADMIN_PASSWORD. These are local demo values, not a real account.',
  );
}
const accessToken = await demoAccessToken(email, password);

const files = (await readdir(docsDir)).filter((name) => name.endsWith('.md')).sort();
if (files.length === 0) {
  throw new Error(`No markdown files in ${docsDir}`);
}

for (const file of files) {
  const body = await readFile(path.join(docsDir, file), 'utf8');
  const title = body.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? file;
  const sourceUri = `synthetic://harborleaf/${file}`;
  const created = await request('/v1/documents', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ title, sourceUri, body }),
  });
  const ready = await waitReady(created.id);
  console.log(`${ready.status}\t${ready.chunkCount} chunks\t${file}\t${created.id}`);
}

async function demoAccessToken(adminEmail, adminPassword) {
  const signIn = await fetch(`${api}/v1/auth/sign-in`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  if (signIn.ok) {
    const body = await signIn.json();
    return body.accessToken;
  }
  const signUp = await fetch(`${api}/v1/auth/sign-up`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: adminEmail,
      password: adminPassword,
      displayName: 'Local demo admin',
    }),
  });
  const body = await signUp.json();
  if (!signUp.ok) {
    throw new Error(`Could not sign in the local demo admin: ${signUp.status} ${JSON.stringify(body)}`);
  }
  return body.accessToken;
}

async function waitReady(id) {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const document = await request(`/v1/documents/${id}`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (document.status === 'ready' || document.status === 'failed') {
      if (document.status === 'failed') {
        throw new Error(`${id} failed: ${document.errorMessage}`);
      }
      return document;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${id} did not become ready`);
}

async function request(pathname, init) {
  const response = await fetch(`${api}${pathname}`, init);
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(`${response.status} ${pathname} ${JSON.stringify(payload)}`);
  }
  return payload;
}
