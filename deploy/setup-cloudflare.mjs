#!/usr/bin/env node
/*
 * Rattache music.chorizo.dpdns.org au tunnel Cloudflare d'Onze Heure.
 *
 * Le jeton du tunnel (cloudflared) ne permet pas de gérer le DNS : il faut un
 * jeton d'API Cloudflare avec les droits Zone:DNS:Edit et Account:Cloudflare Tunnel:Edit.
 *
 * Usage :
 *   CF_API_TOKEN=xxxxx node deploy/setup-cloudflare.mjs
 *   CF_API_TOKEN=xxxxx HOSTNAME=music.chorizo.dpdns.org SERVICE=http://127.0.0.1:3300 node deploy/setup-cloudflare.mjs
 */

const TOKEN = process.env.CF_API_TOKEN;
const ZONE_NAME = process.env.ZONE_NAME || 'chorizo.dpdns.org';
const HOSTNAME = process.env.HOSTNAME || 'music.chorizo.dpdns.org';
const SERVICE = process.env.SERVICE || 'http://127.0.0.1:3300';
const TUNNEL_ID = process.env.TUNNEL_ID || 'cf98c637-3879-41b9-a889-f1ff516e841d';
const ACCOUNT_ID = process.env.CF_ACCOUNT_ID || '709e62028cd536db9da66f04333f4370';

if (!TOKEN) {
  console.error('CF_API_TOKEN manquant. Exemple : CF_API_TOKEN=xxx node deploy/setup-cloudflare.mjs');
  process.exit(1);
}

const API = 'https://api.cloudflare.com/client/v4';

async function call(path, init = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  if (!response.ok || body.success === false) {
    const detail = body.errors?.map((e) => `${e.code} ${e.message}`).join(' · ') || text.slice(0, 300);
    throw new Error(`${init.method || 'GET'} ${path} → ${response.status} : ${detail}`);
  }
  return body.result;
}

async function main() {
  console.log(`Zone     : ${ZONE_NAME}`);
  console.log(`Hôte     : ${HOSTNAME}`);
  console.log(`Service  : ${SERVICE}`);
  console.log(`Tunnel   : ${TUNNEL_ID}`);

  const zones = await call(`/zones?name=${encodeURIComponent(ZONE_NAME)}`);
  if (!zones.length) throw new Error(`Zone ${ZONE_NAME} introuvable pour ce jeton`);
  const zoneId = zones[0].id;
  console.log(`✓ zone ${zoneId}`);

  const target = `${TUNNEL_ID}.cfargotunnel.com`;
  const records = await call(`/zones/${zoneId}/dns_records?name=${encodeURIComponent(HOSTNAME)}`);
  let recordId = records[0]?.id;

  if (recordId) {
    await call(`/zones/${zoneId}/dns_records/${recordId}`, {
      method: 'PATCH',
      body: JSON.stringify({ type: 'CNAME', name: HOSTNAME, content: target, proxied: true }),
    });
    console.log('✓ enregistrement DNS mis à jour');
  } else {
    const created = await call(`/zones/${zoneId}/dns_records`, {
      method: 'POST',
      body: JSON.stringify({ type: 'CNAME', name: HOSTNAME, content: target, proxied: true }),
    });
    recordId = created.id;
    console.log('✓ enregistrement DNS créé');
  }

  const config = await call(`/accounts/${ACCOUNT_ID}/cfd_tunnel/${TUNNEL_ID}/configurations`, {
    method: 'PUT',
    body: JSON.stringify({
      config: {
        ingress: [
          { hostname: HOSTNAME, service: SERVICE, originRequest: { connectTimeout: 30, noTLSVerify: true } },
          { service: 'http_status:404' },
        ],
      },
    }),
  });
  console.log(`✓ ingress : ${config.config.ingress.map((r) => r.hostname || r.service).join(' → ')}`);

  console.log('\nTeste : curl -I https://' + HOSTNAME + '/health');
}

main().catch((error) => {
  console.error('✗', error.message);
  process.exit(1);
});
