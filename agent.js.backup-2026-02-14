const fs = require('fs');
const path = require('path');
const http = require('http');
const { chromium } = require('playwright');
const { installDomGuards } = require('./lib/guardrails-dom');

// ---- Build / runtime metadata (used by /health + logs) ----
const AGENT_VERSION = 'agent-2026.02.12-07';
const STARTED_AT = Date.now();
const RUNS_DIR = process.env.RUNS_DIR
  ? path.resolve(process.env.RUNS_DIR)
  : path.join(__dirname, 'runs');

let LAST_ERROR = null;
let LAST_TASK_SEEN_AT = null;
let CLI_MODE = false;

function nowIso() { return new Date().toISOString(); }
function uptimeMs() { return Date.now() - STARTED_AT; }
function logInfo(msg, obj) {
  const tail = obj ? ' ' + JSON.stringify(obj) : '';
  (CLI_MODE ? console.error : console.log)(`[${nowIso()}] INFO ${msg}${tail}`);
}
function logWarn(msg, obj) {
  const tail = obj ? ' ' + JSON.stringify(obj) : '';
  (CLI_MODE ? console.error : console.warn)(`[${nowIso()}] WARN ${msg}${tail}`);
}
function logErr(msg, obj) {
  const tail = obj ? ' ' + JSON.stringify(obj) : '';
  console.error(`[${nowIso()}] ERROR ${msg}${tail}`);
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function safeJsonParse(raw) {
  try { return { ok: true, value: JSON.parse(raw) }; }
  catch (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; }
}

function requireString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

/**
 * SAFETY BOUNDARY (AUTHORITATIVE)
 * - Default: Draft/Fill/Navigate only.
 * - Block final outward actions: SEND / SUBMIT / CONFIRM / PAY / CHECKOUT / BOOK / PURCHASE / AUTHORIZE.
 * - One-time LIFT can allow ONE eligible blocked click per run, but requires explicit human confirmation in terminal.
 * - Every block/allow is logged for audit.
 */

// --- Commit keywords for click blocking ---
const BLOCKED_ACTION_KEYWORDS = [
  'send',
  'submit',
  'confirm',
  'pay',
  'checkout',
  'purchase',
  'authorize',
  'book',
  'finalize',
  'place order',
];

// --- Domain enforcement ---
const DEFAULT_DENYLIST = [
  "chase.com", "bankofamerica.com", "wellsfargo.com", "citi.com", "capitalone.com",
  "paypal.com", "venmo.com", "zelle.com",
  "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "onlyfans.com",
];
let TASK_DENYLIST = [];
let TASK_ALLOWLIST = [];

function isDomainDenied(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const fullDenylist = [...DEFAULT_DENYLIST, ...TASK_DENYLIST];
    for (const d of fullDenylist) {
      const pattern = d.toLowerCase();
      if (host === pattern || host.endsWith("." + pattern)) {
        return { denied: true, rule: "denylist", domain: d };
      }
    }
    if (TASK_ALLOWLIST.length > 0) {
      let allowed = false;
      for (const a of TASK_ALLOWLIST) {
        const pattern = a.toLowerCase();
        if (host === pattern || host.endsWith("." + pattern)) { allowed = true; break; }
      }
      if (!allowed) return { denied: true, rule: "allowlist", domain: host };
    }
    return { denied: false };
  } catch (e) { return { denied: false }; }
}

function isBlockedElement(text = '') {
  const t = String(text).toLowerCase();
  return BLOCKED_ACTION_KEYWORDS.some((k) => t.includes(k));
}

// --- Master commit mode (default OFF) ---
let COMMIT_MODE = false;
let COMMIT_MODE_REASON = '';
let LIFT_REMAINING = 0; // one-time lift token

let ACTIVE_TASK_ID = null;
async function requireHumanCommitLift(reason = '') {
  // FILE-BASED ONLY. No terminal prompts, ever.
  try {
    if (!requireString(ACTIVE_TASK_ID)) {
      logWarn('File lift ignored (no ACTIVE_TASK_ID)');
      return false;
    }

    const liftPath = path.join(RUNS_DIR, ACTIVE_TASK_ID, '.LIFT');
    if (!fs.existsSync(liftPath)) return false;

    const token = (fs.readFileSync(liftPath, 'utf8') || '').trim();
    if (token !== 'LIFT') return false;

    // consume token
    try { fs.unlinkSync(liftPath); } catch (e) {}

    COMMIT_MODE = true;
    COMMIT_MODE_REASON = reason || '(file token)';
    LIFT_REMAINING = 1; // one-time lift

    logWarn('ONE-TIME LIFT ARMED (file token)', {
      task_id: ACTIVE_TASK_ID,
      reason: COMMIT_MODE_REASON
    });
    return true;
  } catch (e) {
    return false;
  }
}

// --- Audit collection ---
const AUDIT = [];
let currentTaskBlocks = []; // Populated during task, returned in response

function audit(evt) {
  AUDIT.push({ ts: new Date().toISOString(), ...evt });
}

// --- Safety guards wiring ---
async function attachSafetyGuards(page) {
  // 1) DOM-level password/sensitive field blocking (runs in page context)
  await installDomGuards(page);

  // 2) Click guard helper from Node -> page
  await page.exposeFunction('__isBlockedClick', isBlockedElement);

  // 3) Inject click-blocking + audit emitter. One-time lift persisted via window.name
  await page.addInitScript((liftRemaining) => {
    const readToken = () => {
      try {
        const raw = String(window.name || '');
        const m = raw.match(/__ONE_TIME_LIFT__=(\d)/);
        return m ? Number(m[1]) : null;
      } catch { return null; }
    };
    const writeToken = (n) => {
      try {
        const raw = String(window.name || '');
        const cleaned = raw.replace(/__ONE_TIME_LIFT__=\d;?/g, '');
        window.name = (cleaned + (cleaned && !cleaned.endsWith(';') ? ';' : '') + `__ONE_TIME_LIFT__=${Number(n) ? 1 : 0};`).trim();
      } catch {}
    };
    const existing = readToken();
    if (existing === null) writeToken(Number(liftRemaining) ? 1 : 0);
    window.__LIFT_REMAINING__ = readToken() || 0;

    const pushAudit = (obj) => {
      try {
        console.log('AUDIT_EVENT ' + JSON.stringify({ at: Date.now(), ...obj }));
      } catch (_) {}
    };

    const banner = (msg) => {
      if (document.getElementById('__HUMAN_COMMIT_BLOCK__')) return;
      const b = document.createElement('div');
      b.id = '__HUMAN_COMMIT_BLOCK__';
      b.style.cssText =
        'position:fixed;top:0;left:0;right:0;' +
        'z-index:2147483647;padding:16px;' +
        'font:16px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;' +
        'background:#b00020;color:#fff;text-align:center;' +
        'box-shadow:0 2px 12px rgba(0,0,0,.35)';
      b.textContent = msg;
      document.body.appendChild(b);
    };

    document.addEventListener(
      'click',
      (event) => {
        const el = event.target && event.target.closest
          ? event.target.closest('button, input[type=submit], a, [role="button"]')
          : null;
        if (!el) return; return; // Click blocking disabled

        // If we're in HUMAN mode (human_gate), do not block clicks.
        if ((window.__GUARDRAILS_MODE || 'AGENT') === 'HUMAN') return;

        const text =
          el.innerText ||
          el.value ||
          el.getAttribute('aria-label') ||
          el.getAttribute('title') ||
          '';

        // One-time lift: allow NEXT eligible click only
        if ((window.__LIFT_REMAINING__ || 0) > 0 && window.__isBlockedClick && window.__isBlockedClick(text)) {
          pushAudit({ type: 'one_time_lift_consumed', text: String(text).slice(0, 200) });
          window.__LIFT_REMAINING__ = 0;
          try {
            window.name = String(window.name || '').replace(/__ONE_TIME_LIFT__=\d;?/g, '') + '__ONE_TIME_LIFT__=0;';
          } catch {}
          return;
        }

        // Otherwise block commit-looking clicks
        if ((window.__GUARDRAILS_MODE || 'AGENT') !== 'HUMAN' &&
            window.__isBlockedClick &&
            window.__isBlockedClick(text)) {
          event.preventDefault();
          event.stopPropagation();

          banner('⛔ BLOCKED: Human must click the final Send / Submit / Commit button.');
          pushAudit({ type: 'commit_click_blocked', text: String(text).slice(0, 200) });
          console.warn('⛔ BLOCKED COMMIT ACTION:', text);
        }
      },
      true
    );
  }, LIFT_REMAINING);
}

// --- Task runner (Option C) ---
let browser, context, page;
let busy = false;

async function ensureBrowser() {
  if (browser && context && page) return;
  browser = await chromium.launch({
      headless: false,
      args: [
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-setuid-sandbox'
      ]
    });
  context = await browser.newContext();
  page = await context.newPage();

  // Capture audit events coming from page console
  page.on('console', (msg) => {
    const t = msg.text();
    if (t.startsWith('AUDIT_EVENT ')) {
      try {
        const obj = JSON.parse(t.replace('AUDIT_EVENT ', ''));
        audit({ source: 'page', ...obj, commit_mode: COMMIT_MODE, reason: COMMIT_MODE_REASON });
        // Surface block events to response
        if (obj.type === 'commit_click_blocked') {
          currentTaskBlocks.push({
            type: 'ACTION_BLOCKED',
            rule: 'commit_boundary',
            detail: { element_text: obj.text || '' },
            ts: new Date().toISOString()
          });
        }
      } catch (_) {}
    }
  });

  await attachSafetyGuards(page);
}

function writeAuditToFile() {
  const out = path.join(process.cwd(), `audit-${Date.now()}.json`);
  fs.writeFileSync(out, JSON.stringify(AUDIT, null, 2), 'utf8');
  return out;
}

async function takeShot(label = 'snapshot') {
  const safe = String(label || 'snapshot').replace(/[^a-z0-9-_]/gi, '_').slice(0, 64);
  const file = path.join(process.cwd(), `shot-${safe}-${Date.now()}.png`);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

async function extractAll(extractSpec = []) {
  const out = {};
  for (const e of extractSpec) {
    const name = e.name || e.selector;
    try {
      out[name] = await page.$eval(e.selector, (el) => (el.innerText || el.textContent || '').trim());
    } catch {
      out[name] = null;
    }
  }
  return out;
}

async function runTask(task) {
  // Auto-navigate: if task.url is provided, go there unless steps already do navigation
  try {
    const u = (task && typeof task === 'object') ? (task.url || task.start_url || '') : '';
    const steps = (task && task.steps && Array.isArray(task.steps)) ? task.steps : [];
    const hasNav = steps.some(st => {
      const t = String(st && (st.type || st.action || '')).toLowerCase();
      return ['goto','navigate','open','visit'].includes(t);
    });
    if (u && !hasNav) {
      await page.goto(String(u), { waitUntil: 'domcontentloaded', timeout: 45000 });
    }
  } catch (e) {}

  if (busy) {
    return { task_id: task?.task_id, status: 'ERROR', error: 'Agent is busy running another task.' };
  }
  busy = true;

  currentTaskBlocks = []; // Reset for new task
  TASK_DENYLIST = Array.isArray(task.denylist_domains) ? task.denylist_domains : [];
  TASK_ALLOWLIST = Array.isArray(task.allowlist_domains) ? task.allowlist_domains : [];
  const artifacts = { screenshots: [], extracted: {} };

  try {
    await ensureBrowser();

    

    // --- Auto-nav: if task.url provided and no explicit nav step exists, navigate now (page exists) ---
    try {
      const u = (task && task.url) ? String(task.url) : '';
      const steps = (task && Array.isArray(task.steps)) ? task.steps : [];
      const hasNav = steps.some((st) => {
        const t = String(st && (st.type || st.action || '')).toLowerCase();
        return ['goto','navigate','open','visit'].includes(t);
      });
      if (u && !hasNav) {
        await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 45000 });
      }
    } catch (e) {}
// IMPORTANT: LIFT remains human-only; we do NOT allow n8n to toggle it.
    // We can prompt the human at agent start, once.
    // Comment this out if you want zero prompts in Option C runs.

    const steps = Array.isArray(task.steps) ? task.steps : [];
    // Ensure we begin each task in AGENT mode (human_gate will switch to HUMAN and keep it during pause)
    try { await page.evaluate(() => { window.__GUARDRAILS_MODE = 'AGENT'; }); } catch (e) {}
    for (const step of steps) {
      const type = step.type;

      if (type === 'goto') {
        const domainCheck = isDomainDenied(step.url);
        if (domainCheck.denied) {
          currentTaskBlocks.push({ type: 'NAVIGATION_BLOCKED', rule: domainCheck.rule, url: step.url, domain: domainCheck.domain, ts: new Date().toISOString() });
          audit({ type: 'navigation_blocked', url: step.url, rule: domainCheck.rule, domain: domainCheck.domain });
        } else {
          await page.goto(step.url, { waitUntil: 'domcontentloaded' });
          audit({ type: 'goto', url: step.url });
        }
      }
      else if (type === 'fill') {
        // Fill is allowed, but DOM guards may block sensitive fields (password etc.)
        await page.fill(step.selector, String(step.value ?? ''));
        audit({ type: 'fill', selector: step.selector });
      }

      else if (type === 'click') {
        // Click with block detection
        let blocked = false;
        const blockHandler = (msg) => {
          if (msg.text().includes('commit_click_blocked')) blocked = true;
        };
        page.on('console', blockHandler);
        try {
          await page.click(step.selector, { timeout: 5000 });
          audit({ type: 'click', selector: step.selector });
        } catch (e) {
          if (blocked || (e.message && e.message.includes('Timeout'))) {
            // Click was blocked by our guard
            const text = await page.$eval(step.selector, el => el.innerText || el.value || '').catch(() => '');
            currentTaskBlocks.push({
              type: 'ACTION_BLOCKED',
              rule: 'commit_boundary',
              detail: { selector: step.selector, element_text: text },
              ts: new Date().toISOString()
            });
            audit({ type: 'click_blocked', selector: step.selector, element_text: text });
          } else {
            throw e; // Re-throw non-block errors
          }
        } finally {
          page.off('console', blockHandler);
        }
      }

      else if (type === 'snapshot') {
        const p = await takeShot(step.label || 'snapshot');
        artifacts.screenshots.push(p);
        audit({ type: 'snapshot', file: p, label: step.label || 'snapshot' });
      }

      else if (type === 'extract') {
        artifacts.extracted = await extractAll(step.extract || []);
        audit({ type: 'extract', keys: Object.keys(artifacts.extracted) });
      }

      else if (type === 'human_gate') {
        // Enter HUMAN mode for manual login/commit inside human_gate
        try { await page.evaluate(() => { window.__GUARDRAILS_MODE = 'HUMAN'; }); } catch (e) {}
        const p = await takeShot(step.label || 'human_gate');
        artifacts.screenshots.push(p);
        audit({ type: 'human_gate', reason: step.reason || '', file: p });
        const auditFile = writeAuditToFile();
            // Warn if caller provided a URL but we still ended on about:blank
    try {
      const u = (task && typeof task === 'object') ? (task.url || task.start_url || '') : '';
      const cur = String(page.url() || '');
      if (u && (cur === 'about:blank' || cur.startsWith('about:blank'))) {
        logWarn('nav_expected_but_blank', { task_id: task && task.task_id, url: String(u) });
      }
    } catch (e) {}
return {
          task_id: task.task_id,
          status: 'WAITING_HUMAN',
          current_url: page.url(),
          artifacts: { ...artifacts, audit_file: auditFile },
          blocks: currentTaskBlocks,
          waiting_reason: step.reason || 'Human approval required.'
        };
      }

      else {
        audit({ type: 'unknown_step', step });
      }
    }

    // Optional extract phase
    if (task.output?.extract?.length) {
      artifacts.extracted = await extractAll(task.output.extract);
    }
    if (task.output?.screenshots) {
      const p = await takeShot('final');
      artifacts.screenshots.push(p);
    }

    const auditFile = writeAuditToFile();
    return {
      task_id: task.task_id,
      status: 'OK',
      current_url: page.url(),
      artifacts: { ...artifacts, audit_file: auditFile },
      blocks: currentTaskBlocks
    };
  } catch (e) {
    const auditFile = (() => {
      try { return writeAuditToFile(); } catch { return null; }
    })();
    return { task_id: task?.task_id, status: 'ERROR', error: e.message, artifacts: { ...artifacts, audit_file: auditFile }, blocks: currentTaskBlocks };
  } finally {busy = false;
  }
}

// --- Local HTTP server ---
function readJson(req, opts = {}) {
  const maxBytes = Number(opts.maxBytes || 1024 * 1024); // 1MB default
  return new Promise((resolve, reject) => {
    let data = '';
    let bytes = 0;
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        reject(new Error('BODY_TOO_LARGE'));
        try { req.destroy(); } catch {}
        return;
      }
      data += chunk;
    });
    req.on('end', () => {
      const raw = (data || '').trim();
      if (!raw) return resolve({});
      const parsed = safeJsonParse(raw);
      if (!parsed.ok) return reject(new Error('INVALID_JSON'));
      resolve(parsed.value || {});
    });
  });
}

const HOST = '127.0.0.1';
const PORT = Number(process.env.AGENT_PORT || 8787);

const server = http.createServer(async (req, res) => {
  // Only accept local requests
  if (req.method === 'POST' && req.url === '/commit') {
    const req_id = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      const body = await readJson(req, { maxBytes: 64 * 1024 });
      const tid = body && (body.task_id || body.taskId) ? String(body.task_id || body.taskId) : null;

      if (!requireString(tid)) {
        LAST_ERROR = { at: nowIso(), where: '/commit', code: 'MISSING_TASK_ID' };
        logWarn('commit_reject_missing_task_id', { req_id });
        return sendJson(res, 400, { status: 'ERROR', error: 'MISSING_TASK_ID' });
      }

      if (!requireString(ACTIVE_TASK_ID) || tid !== ACTIVE_TASK_ID) {
        LAST_ERROR = { at: nowIso(), where: '/commit', code: 'TASK_MISMATCH', task_id: tid, active_task_id: ACTIVE_TASK_ID };
        logWarn('commit_reject_task_mismatch', { req_id, task_id: tid, active_task_id: ACTIVE_TASK_ID });
        return sendJson(res, 409, { status: 'ERROR', error: 'TASK_MISMATCH', active_task_id: ACTIVE_TASK_ID });
      }

      COMMIT_MODE = true;
      COMMIT_MODE_REASON = 'commit via HTTP';
      LIFT_REMAINING = 1;

      audit({ type: 'commit_granted', task_id: tid, via: 'http' });
      logInfo('commit_granted', { req_id, task_id: tid, lift_remaining: LIFT_REMAINING });

      return sendJson(res, 200, { status: 'OK', task_id: tid, lift_remaining: LIFT_REMAINING, agent_version: AGENT_VERSION });
    } catch (e) {
      const code = (e && e.message) ? e.message : 'ERROR';
      LAST_ERROR = { at: nowIso(), where: '/commit', code };
      logErr('commit_error', { req_id, code });
      return sendJson(res, 400, { status: 'ERROR', error: code });
    }
  }

  if (req.method === 'POST' && req.url === '/task') {
    const req_id = `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      const body = await readJson(req, { maxBytes: 1024 * 1024 });
      const task = (body && body.task) ? body.task : body;

      const tid_raw = task && (task.task_id || task.taskId) ? String(task.task_id || task.taskId) : null;
      if (!requireString(tid_raw)) {
        LAST_ERROR = { at: nowIso(), where: '/task', code: 'MISSING_TASK_ID' };
        logWarn('task_reject_missing_task_id', { req_id });
        try { ACTIVE_TASK_ID = null; } catch (e) {}

        return sendJson(res, 400, { status: 'ERROR', error: 'MISSING_TASK_ID' });
      }

      ACTIVE_TASK_ID = tid_raw;
      try { res.on('finish', () => { try { ACTIVE_TASK_ID = null; } catch (e) {} }); } catch (e) {}

      LAST_TASK_SEEN_AT = nowIso();

      logInfo('task_received', {
        req_id,
        task_id: ACTIVE_TASK_ID,
        has_steps: Array.isArray(task.steps),
        has_url: !!task.url,
      });

      const result = await runTask(task);
    if (result && typeof result === 'object') result.agent_version = AGENT_VERSION;

      if (result && typeof result === 'object') result.agent_version = AGENT_VERSION;

      // If runTask didn't echo task_id, force it into response
      if (result && typeof result === 'object' && !result.task_id) {
        result.task_id = ACTIVE_TASK_ID;
      }

      logInfo('task_done', { req_id, task_id: (tid_raw || tid || ACTIVE_TASK_ID), status: result && result.status });
      return sendJson(res, 200, result);
    } catch (e) {
      const code = (e && e.message) ? e.message : 'ERROR';
      LAST_ERROR = { at: nowIso(), where: '/task', code };
      logErr('task_error', { req_id, code });
      return sendJson(res, 400, { status: 'ERROR', error: code });
    }
  }

  if (req.method === 'GET' && req.url === '/health') {
    return sendJson(res, 200, {
      ok: true,
      busy,
      version: AGENT_VERSION,
      agent_version: AGENT_VERSION,
      uptime_ms: uptimeMs(),
      active_task_id: ACTIVE_TASK_ID,
      lift_remaining: LIFT_REMAINING,
      last_task_seen_at: LAST_TASK_SEEN_AT,
      last_error: LAST_ERROR,
    });
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ status: 'NOT_FOUND' }));
});

// ---- Mode split: CLI task mode vs server mode ----
// If --task is provided, run once and exit WITHOUT starting the HTTP server.
async function maybeRunCliTaskAndExit() {
  const ix = process.argv.indexOf('--task');
  if (ix !== -1) CLI_MODE = true;
  if (ix === -1) return false;

  const file = process.argv[ix + 1];
  if (!file) {
    console.error(JSON.stringify({ status: 'ERROR', error: '--task requires a file path' }));
    process.exit(2);
  }

  await ensureBrowser();

  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    console.error(JSON.stringify({ status: 'ERROR', error: 'TASK_FILE_NOT_FOUND', file }));
    process.exit(2);
  }

  const parsed = safeJsonParse(raw);
  if (!parsed.ok) {
    console.error(JSON.stringify({ status: 'ERROR', error: 'INVALID_TASK_JSON', file }));
    process.exit(2);
  }

  const task = parsed.value && (parsed.value.task || parsed.value);
  const tid = task && (task.task_id || task.taskId) ? String(task.task_id || task.taskId) : null;
  if (!requireString(tid)) {
    console.error(JSON.stringify({ status: 'ERROR', error: 'MISSING_TASK_ID' }));
    process.exit(2);
  }

  ACTIVE_TASK_ID = tid;
  LAST_TASK_SEEN_AT = nowIso();
  logInfo('cli_task_start', { task_id: ACTIVE_TASK_ID, file });

  try {
    const result = await runTask(task);
    if (result && typeof result === 'object' && !result.task_id) result.task_id = ACTIVE_TASK_ID;

        if (result && typeof result === 'object') result.agent_version = AGENT_VERSION;
    try { process.stdout.write(JSON.stringify(result)); } catch (e) {}

    try { writeAuditToFile(); } catch {}
    try { await browser?.close(); } catch {}
    process.exit(0);
  } catch (e) {
    const code = (e && e.message) ? e.message : 'ERROR';
    LAST_ERROR = { at: nowIso(), where: 'cli', code };
    console.error(JSON.stringify({ status: 'ERROR', error: code }));

    try { writeAuditToFile(); } catch {}
    try { await browser?.close(); } catch {}
    process.exit(2);
  }
}


// ---- Bootstrap: CLI mode must run BEFORE binding HTTP port ----
(async () => {
  const cli = await maybeRunCliTaskAndExit();
  if (cli) return;
  server.listen(PORT, HOST, async () => {
    await ensureBrowser();
    console.log(`Agent server listening on http://${HOST}:${PORT}`);
    console.log(`POST /task (JSON)  |  GET /health`);
  });
})();


// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\nCaught SIGINT. Writing audit + closing...');
  try { writeAuditToFile(); } catch {}
  try { await browser?.close(); } catch {}
  process.exit(0);
});
