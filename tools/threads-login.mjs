#!/usr/bin/env node
// One-time Threads login for EpiFive's account (owner, 11 Dec 2026). Makes the 60-day Threads token that the cloud
// workflows use (social.yml posts, replies.yml answers comments on our own posts, threads.yml refreshes it weekly).
// Steps in plain words: tools/THREADS-SETUP.md. Runs on the owner's PC once; nothing stays running.
//
//   node tools/threads-login.mjs
//
// Reads  %USERPROFILE%\.epifive\threads-app.env   THREADS_APP_ID=..., THREADS_APP_SECRET=... (and optionally
//        THREADS_REDIRECT_URI=..., default https://localhost/threads-callback, which must be listed in the app's
//        Threads settings as a redirect callback URL)
// Then either uses %USERPROFILE%\.epifive\threads-user-token.txt (a token copied from the Graph API Explorer, threads.net)
// or opens the Threads login in the browser: after "Allow", the browser lands on a page that does not load; copy its
// whole address (Ctrl+L, Ctrl+C) and press Enter here. The script reads the copied address from the clipboard.
// Writes %USERPROFILE%\.epifive\threads.env (THREADS_ACCESS_TOKEN, THREADS_USER_ID) for:
//        gh secret set -f "$HOME\.epifive\threads.env" -R sk9836413/epifive-automation
// No token or secret is ever printed. The user-token file is deleted after use.
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';

const DIR = path.join(os.homedir(), '.epifive');
const APP_FILE = path.join(DIR, 'threads-app.env');
const USER_TOKEN_FILE = path.join(DIR, 'threads-user-token.txt');
const OUT_FILE = path.join(DIR, 'threads.env');
const SCOPES = ['threads_basic', 'threads_content_publish', 'threads_read_replies', 'threads_manage_replies', 'threads_keyword_search'];
const GRAPH = 'https://graph.threads.net';

let SECRETS = [];
const hide = (s) => SECRETS.reduce((t, x) => (x ? t.split(x).join('<hidden>') : t), String(s ?? ''));
const readEnv = (file) => Object.fromEntries(fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/)
  .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]));

async function call(method, url, params) {
  const u = new URL(url);
  const init = { method, signal: AbortSignal.timeout(60000) };
  if (method === 'GET') for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  else { init.body = new URLSearchParams(params); init.headers = { 'Content-Type': 'application/x-www-form-urlencoded' }; }
  const res = await fetch(u, init);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error || j.error_message) throw new Error(hide(`${u.pathname}: ${j.error?.message || j.error_message || j.error_description || res.statusText} (HTTP ${res.status})`));
  return j;
}

function clipboard() {
  if (process.platform === 'win32') return execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Clipboard'], { encoding: 'utf8' }).trim();
  return '';
}

async function codeFromBrowser(app, redirect) {
  const state = crypto.randomBytes(8).toString('hex');
  const url = `https://threads.net/oauth/authorize?${new URLSearchParams({ client_id: app.THREADS_APP_ID, redirect_uri: redirect, scope: SCOPES.join(','), response_type: 'code', state })}`;
  console.log('\n1. A browser window opens the Threads login. Log in as EpiFive\'s Threads account and tap "Allow".');
  console.log('2. The browser then shows a page that does not load (that is expected).');
  console.log('3. Click its address bar, press Ctrl+A and Ctrl+C to copy the whole address.');
  console.log('4. Come back here and press Enter.\n');
  console.log(`If no browser opens, open this address yourself:\n${url}\n`);
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url.replace(/&/g, '^&')], { detached: true, stdio: 'ignore' }).unref();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const typed = (await rl.question('Press Enter after copying the address (or paste it here and press Enter): ')).trim();
  rl.close();
  const text = typed || clipboard();
  let u;
  try { u = new URL(text.replace(/#_?$/, '')); } catch { throw new Error('The copied text is not an address. Copy the whole address of the page after "Allow" and run this again.'); }
  if (u.searchParams.get('error')) throw new Error(`Threads said: ${u.searchParams.get('error_description') || u.searchParams.get('error')}`);
  if (u.searchParams.get('state') !== state) throw new Error('This address is from an older login. Run this again and copy the new address.');
  const code = u.searchParams.get('code');
  if (!code) throw new Error('No "code" in the copied address. Copy the whole address of the page after "Allow".');
  SECRETS.push(code);
  const short = await call('POST', `${GRAPH}/oauth/access_token`, {
    client_id: app.THREADS_APP_ID, client_secret: app.THREADS_APP_SECRET, grant_type: 'authorization_code', redirect_uri: redirect, code,
  });
  SECRETS.push(short.access_token);
  return short.access_token;
}

async function main() {
  if (!fs.existsSync(APP_FILE)) throw new Error(`No ${APP_FILE}. Save the Threads app ID and secret first (tools/THREADS-SETUP.md, step 3).`);
  const app = readEnv(APP_FILE);
  SECRETS = [app.THREADS_APP_SECRET];
  if (!/^\d{6,}$/.test(app.THREADS_APP_ID || '') || !app.THREADS_APP_SECRET) throw new Error(`${APP_FILE} needs THREADS_APP_ID (digits) and THREADS_APP_SECRET lines.`);
  const redirect = app.THREADS_REDIRECT_URI || 'https://localhost/threads-callback';

  let shortToken;
  if (fs.existsSync(USER_TOKEN_FILE)) {
    shortToken = fs.readFileSync(USER_TOKEN_FILE, 'utf8').replace(/^﻿/, '').trim().replace(/^THREADS_[A-Z_]*=/, '');
    SECRETS.push(shortToken);
    if (shortToken.length < 40 || /\s/.test(shortToken)) throw new Error('threads-user-token.txt does not hold a token. Copy it again from the Graph API Explorer.');
  } else {
    shortToken = await codeFromBrowser(app, redirect);
  }
  // Short-lived (1 hour) -> long-lived (60 days). A token that is already long-lived is kept as it is.
  let longToken = shortToken;
  let expiresIn = null;
  try {
    const l = await call('GET', `${GRAPH}/access_token`, { grant_type: 'th_exchange_token', client_secret: app.THREADS_APP_SECRET, access_token: shortToken });
    longToken = l.access_token;
    expiresIn = Number(l.expires_in) || null;
    SECRETS.push(longToken);
  } catch (e) {
    console.error(`(exchange note: ${hide(e.message)}; keeping the token as it is)`);
  }
  const me = await call('GET', `${GRAPH}/v1.0/me`, { fields: 'id,username', access_token: longToken });
  fs.mkdirSync(DIR, { recursive: true });
  if (fs.existsSync(OUT_FILE)) fs.copyFileSync(OUT_FILE, `${OUT_FILE}.bak-${new Date().toISOString().slice(0, 10)}`);
  fs.writeFileSync(OUT_FILE, `THREADS_ACCESS_TOKEN=${longToken}\nTHREADS_USER_ID=${me.id}\n`);
  if (fs.existsSync(USER_TOKEN_FILE)) fs.rmSync(USER_TOKEN_FILE);
  console.log(JSON.stringify({
    status: 'ok', threadsAccount: me.username, wrote: OUT_FILE,
    expires: expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString().slice(0, 10) : 'unknown (the cloud refresh renews it weekly)',
    next: `gh secret set -f "${OUT_FILE}" -R sk9836413/epifive-automation`,
  }, null, 1));
}

main().catch((e) => { console.log(JSON.stringify({ status: 'error', error: hide(e.message), changed: 'nothing' })); process.exitCode = 1; });
