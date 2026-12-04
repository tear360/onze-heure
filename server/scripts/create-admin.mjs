#!/usr/bin/env node
/*
 * Crée (ou réinitialise) un compte administrateur.
 *
 *   node server/scripts/create-admin.mjs <identifiant> <motdepasse> [nom]
 *
 * Utile avant le premier démarrage, ou si tu perds l'accès à ton compte.
 * Le fichier data/auth.json est écrit avec les droits 600.
 */
import path from 'node:path';
import fsp from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Auth } from '../src/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');

const [username, password, name] = process.argv.slice(2);

if (!username || !password) {
  console.error('Usage : node server/scripts/create-admin.mjs <identifiant> <motdepasse> [nom]');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Le mot de passe doit contenir au moins 8 caractères.');
  process.exit(1);
}

const auth = new Auth({ dataDir: DATA_DIR });
await auth.load();

const existing = auth.byUsername(username);
if (existing) {
  await auth.setPassword(existing.id, password);
  if (existing.role !== 'admin') await auth.updateUser(existing.id, { role: 'admin' });
  if (name) await auth.updateUser(existing.id, { name });
  console.log(`Compte « ${existing.username} » mis à jour (administrateur), mot de passe réinitialisé.`);
} else {
  const user = await auth.createUser({
    name: name || username,
    username,
    password,
    role: 'admin',
  });
  console.log(`Compte administrateur « ${user.username} » créé.`);
}

console.log(`Fichier : ${path.join(DATA_DIR, 'auth.json')}`);
