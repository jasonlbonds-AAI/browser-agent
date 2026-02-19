/**
 * browser-agent - NO GUARDS VERSION
 * You control everything. Agent just executes what you tell it.
 */

const http = require('http');
const fs = require('fs').promises;
const path = require('path');
const playwright = require('playwright');
const crypto = require('crypto');

const CONFIG = {
  PORT: 8787,
  HOST: '127.0.0.1',
  AGENT_VERSION: 'agent-2026.02.15-no-guards',
  HEADLESS: process.env.HEADLESS !== 'false',
  SCREENSHOTS_DIR: './screenshots',
  AUDIT_DIR: './audit',
  DOWNLOADS_DIR: './downloads',
  ARTIFACTS_DIR: './artifacts',
};

let server = null;
let browser = null;
let taskInProgress = false;
let currentTaskId = null;
// Session mode (interactive)
let sessionPage = null;
let sessionId = null;
let sessionTimeout = null;

// Session-mode bundle state
let sessionRun = null;

function sha256Hex(bufOrStr) {
  const b = Buffer.isBuffer(bufOrStr) ? bufOrStr : Buffer.from(String(bufOrStr), 'utf8');
  return crypto.createHash('sha256').update(b).digest('hex');
}

function safeRunId(id) {
  return String(id || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 120);
}

async function createRunBundle(run_id) {
  const runId = safeRunId(run_id);
  if (!runId) throw new Error('Invalid run_id');

  const runDirAbs = path.resolve(CONFIG.ARTIFACTS_DIR, runId);

  const bundle = {
    run_id: runId,
    run_dir: runDirAbs,
    dirs: {
      proof: path.join(runDirAbs, 'proof'),
      proof_screenshots: path.join(runDirAbs, 'proof', 'screenshots'),
      raw: path.join(runDirAbs, 'raw'),
      outputs: path.join(runDirAbs, 'outputs'),
      errors: path.join(runDirAbs, 'errors'),
    },
    files: {
      input_json: path.join(runDirAbs, 'input.json'),
      run_json: path.join(runDirAbs, 'run.json'),
    }
  };

  await fs.mkdir(bundle.dirs.proof_screenshots, { recursive: true });
  await fs.mkdir(bundle.dirs.raw, { recursive: true });
  await fs.mkdir(bundle.dirs.outputs, { recursive: true });
  await fs.mkdir(bundle.dirs.errors, { recursive: true });

  return { runDirAbs, bundle };
}

async function copyInto(dirPath, filename, srcPath) {
  const dst = path.join(dirPath, filename);
  await fs.copyFile(srcPath, dst);
  return dst;
}


function pad3(n) {
  return String(n).padStart(3, '0');
}

function safeLabel(label) {
  return String(label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'shot';
}

async function appendJsonl(filePath, obj) {
  const line = JSON.stringify(obj) + "\n";
  await fs.appendFile(filePath, line, 'utf8');
}

async function writeOutputs(bundle, extractedData) {
  const outPath = path.join(bundle.dirs.outputs, 'extracted_data.json');
  await fs.writeFile(outPath, JSON.stringify(extractedData || {}, null, 2), 'utf8');
  return { extracted_data_json: outPath };
}

async function writeRawBestEffort(page, bundle, extractedData) {
  // page.html
  try {
    const html = await page.content();
    await fs.writeFile(path.join(bundle.dirs.raw, 'page.html'), html, 'utf8');
  } catch {}

  // extracted.txt (human-readable)
  try {
    const lines = [];
    const obj = extractedData || {};
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (typeof v === 'string') lines.push(`${k}: ${v}`);
      else lines.push(`${k}: ${JSON.stringify(v)}`);
    }
    await fs.writeFile(path.join(bundle.dirs.raw, 'extracted.txt'), lines.join("\n") + "\n", 'utf8');
  } catch {}
}

async function closeSession() {
  try { if (sessionPage) await sessionPage.close().catch(() => {}); } catch {}
  sessionPage = null;
  sessionId = null;
  sessionTimeout = null;
  sessionRun = null;
}
async function ensureBrowser() {
  if (!browser) {
    browser = await playwright.chromium.launch({
      headless: CONFIG.HEADLESS,
      args: ['--no-sandbox', '--disable-web-security']
    });
  }
  return browser;
}

async function executeAction(page, action, extractedData) {
  console.log(`[Action] ${action.type}`, action.selector || action.url || '');
  const type = action.type;
  
  try {
    switch (type) {
      case 'navigate':
        await page.goto(action.url, { waitUntil: 'networkidle', timeout: 60000 });
        console.log(`[Task] Completed: ${task_id}`);
    return { success: true };
      
      case 'click':
        await page.click(action.selector, { timeout: 15000 });
        await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
        return { success: true };
      
      case 'type':
        await page.fill(action.selector, action.text, { timeout: 15000 });
        return { success: true };
      
      case 'select':
        await page.selectOption(action.selector, action.value);
        return { success: true };
      
      case 'set_checkbox':
        await page.setChecked(action.selector, action.checked);
        return { success: true };
      
      case 'extract_text':
        const text = await page.locator(action.selector).textContent({ timeout: 10000 });
        if (action.save_as) extractedData[action.save_as] = text?.trim() || '';
        return { success: true, data: text?.trim() };
      
      case 'extract_links':
        const links = await page.locator(action.selector).evaluateAll(els => 
          els.map(el => el.href).filter(Boolean)
        );
        if (action.save_as) extractedData[action.save_as] = links;
        return { success: true, data: links };
      
      case 'wait':
        await page.waitForTimeout(action.ms || 1000);
        return { success: true };
      
      case 'wait_for_selector':
        await page.waitForSelector(action.selector, { timeout: action.timeout || 15000 });
        return { success: true };
      
      case 'screenshot':
        const screenshotPath = `${CONFIG.SCREENSHOTS_DIR}/${Date.now()}.png`;
        await page.screenshot({ path: screenshotPath, fullPage: action.full_page || false });
        return { success: true, screenshot: screenshotPath };
      
      case 'hover':
        await page.hover(action.selector);
        return { success: true };
      
      case 'wait_for_text':
        await page.waitForFunction(
          text => document.body.innerText.includes(text),
          { timeout: action.timeout || 15000 },
          action.text
        );
        return { success: true };
      
      case 'click_if_visible':
        const el = await page.$(action.selector);
        if (el && await el.isVisible()) {
          await el.click();
          return { success: true };
        }
        return { success: true, skipped: true };
      
      default:
        return { success: false, error: `Unknown action: ${type}` };
    }
  } catch (error) {
    return { success: false, error: error.message };
  }
}

async function executeTask(taskPayload) {
  const { task_id, start_url, actions = [], timeout_seconds = 180 } = taskPayload;
  console.log(`[Task] Starting: ${task_id}`);
  console.log(`[Task] URL: ${start_url}`);
  console.log(`[Task] Actions: ${actions.length}`);
  
  if (!task_id) throw new Error('task_id required');
  if (!start_url) throw new Error('start_url required');
  
  const screenshots = [];
  const extractedData = {};
  const auditLog = [];
  
  let page = null;
  const startTime = Date.now();
  
  try {
    const b = await ensureBrowser();
    page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
    
    await page.goto(start_url, { waitUntil: 'networkidle', timeout: 60000 });
    
    const initialShot = path.join(CONFIG.SCREENSHOTS_DIR, `${task_id}-0.png`);
    await page.screenshot({ path: initialShot });
    screenshots.push(initialShot);
    
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      const result = await executeAction(page, action, extractedData);
      
      auditLog.push({ step: i + 1, action: action.type, result });
      
      if (action.type !== 'screenshot') {
        const stepShot = path.join(CONFIG.SCREENSHOTS_DIR, `${task_id}-${i+1}.png`);
        await page.screenshot({ path: stepShot });
        screenshots.push(stepShot);
      }
    }
    
    const auditPath = path.join(CONFIG.AUDIT_DIR, `${task_id}.json`);
    await fs.writeFile(auditPath, JSON.stringify({
      task_id,
      start_url,
      duration_ms: Date.now() - startTime,
      final_url: page.url(),
      audit: auditLog
    }, null, 2));
    
    return {
      status: 'OK',
      task_id,
      current_url: page.url(),
      steps_completed: actions.length,
      extracted_data: extractedData,
      artifacts: { screenshots, audit_file: auditPath }
    };
    
  } catch (error) {
    return {
      status: 'ERROR',
      task_id,
      error: error.message,
      extracted_data: extractedData,
      artifacts: { screenshots }
    };
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

async function handleRequest(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  
  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  
  // START SESSION (session-mode bundle v1)
  if (req.method === 'POST' && req.url === '/session/start') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const parsed = body ? JSON.parse(body) : {};
        const start_url = parsed.start_url || null;

        // optional run_id; generate if missing
        const requestedRunId = parsed.run_id ? safeRunId(parsed.run_id) : null;
        const run_id = requestedRunId || `run-${Date.now()}`;

        if (sessionPage) {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            error: 'Session already active',
            session_id: sessionId,
            run_id: sessionRun?.run_id || null
          }));
          return;
        }

        // Create run bundle + store sessionRun in memory
        const startedAt = new Date().toISOString();
        const { runDirAbs, bundle } = await createRunBundle(run_id);

        const inputObj = {
          run_id: bundle.run_id,
          startedAt,
          start_url
        };
        const inputStr = JSON.stringify(inputObj, null, 2);
        await fs.writeFile(bundle.files.input_json, inputStr, 'utf8');
        const input_sha256 = sha256Hex(inputStr);

        sessionRun = {
          run_id: bundle.run_id,
          runDirAbs,
          bundle,
          startedAt,
          input_sha256,
          primaryProofShot: null
        };

        const b = await ensureBrowser();
        sessionPage = await b.newPage({ viewport: { width: 1920, height: 1080 } });
        sessionId = `session-${Date.now()}`;

        console.log(`[Session] Starting: ${sessionId} run_id=${sessionRun.run_id}`);

        if (start_url) {
          console.log(`[Session] Navigating to ${start_url}`);
          await sessionPage.goto(start_url, { waitUntil: 'networkidle', timeout: 60000 });
        }

        const tmpShot = path.join(CONFIG.SCREENSHOTS_DIR, `${sessionId}-start.png`);
        await sessionPage.screenshot({ path: tmpShot });

        const primary = await copyInto(
          sessionRun.bundle.dirs.proof_screenshots,
          `001_start.png`,
          tmpShot
        );
        sessionRun.primaryProofShot = primary;

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'OK',
          session_id: sessionId,
          run_id: sessionRun.run_id,
          run_dir: sessionRun.runDirAbs,
          input_sha256: sessionRun.input_sha256,
          url: await sessionPage.url(),
          screenshot: tmpShot,
          primary_proof: sessionRun.primaryProofShot,
          message: 'Browser open - send commands to /session/command'
        }));

      } catch (error) {
        console.error('[Session] Start error:', error.message);

        // best-effort cleanup
        try {
          if (sessionPage) await sessionPage.close().catch(() => {});
        } catch {}

        sessionPage = null;
        sessionId = null;
        sessionRun = null;

        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  
  // SESSION COMMAND (session-mode bundle v1)
  if (req.method === 'POST' && req.url === '/session/command') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        if (!sessionPage || !sessionRun) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'No active session' }));
          return;
        }

        const parsed = body ? JSON.parse(body) : {};
        const action = parsed.action;
        const label = parsed.label || action?.label || action?.type || 'command';

        if (!action || !action.type) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'action.type required' }));
          return;
        }

        // extracted_data lives across commands for this run
        sessionRun.extractedData = sessionRun.extractedData || {};
        const extractedData = sessionRun.extractedData;

        const t0 = Date.now();
        const result = await executeAction(sessionPage, action, extractedData);
        const took_ms = Date.now() - t0;

        // screenshot (always after command)
        const tmpShot = path.join(CONFIG.SCREENSHOTS_DIR, `${sessionId}-${Date.now()}.png`);
        await sessionPage.screenshot({ path: tmpShot });

        // copy into proof/screenshots/###_<label>.png
        sessionRun.shotSeq = (sessionRun.shotSeq || 1) + 1; // 001 reserved for start
        const seq = pad3(sessionRun.shotSeq);
        const safe = safeLabel(label);
        const proofName = `${seq}_${safe}.png`;
        const proofPath = await copyInto(sessionRun.bundle.dirs.proof_screenshots, proofName, tmpShot);

        // log event
        const eventsPath = path.join(sessionRun.bundle.dirs.outputs, 'events.jsonl');
        await appendJsonl(eventsPath, {
          ts: new Date().toISOString(),
          step: 'command',
          action: action.type,
          label,
          took_ms,
          success: !!result?.success,
          error: result?.error || null,
          screenshot: proofPath
        });

        // raw capture best-effort
        await writeRawBestEffort(sessionPage, sessionRun.bundle, extractedData);

        // write outputs
        const outputs = await writeOutputs(sessionRun.bundle, extractedData);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'OK',
          session_id: sessionId,
          run_id: sessionRun.run_id,
          action: action.type,
          result,
          outputs,
          extracted_data: extractedData,
          screenshot: tmpShot,
          proof_screenshot: proofPath,
          current_url: await sessionPage.url()
        }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }
  
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      busy: taskInProgress,
      agent_version: CONFIG.AGENT_VERSION,
      guards: 'NONE - You control everything'
    }));
    return;
  }
  
  if (req.method === 'POST' && req.url === '/task') {
    if (taskInProgress) {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Task in progress' }));
      return;
    }
    
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const task = JSON.parse(body);
        taskInProgress = true;
        currentTaskId = task.task_id;
        
        const result = await executeTask(task);
        
        taskInProgress = false;
        currentTaskId = null;
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result, null, 2));
      } catch (error) {
        taskInProgress = false;
        currentTaskId = null;
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }
  
  res.writeHead(404);
  res.end();
}

async function start() {
  await fs.mkdir(CONFIG.SCREENSHOTS_DIR, { recursive: true });
  await fs.mkdir(CONFIG.AUDIT_DIR, { recursive: true });
  await fs.mkdir(CONFIG.DOWNLOADS_DIR, { recursive: true });
  await fs.mkdir(CONFIG.ARTIFACTS_DIR, { recursive: true });
  
  server = http.createServer(handleRequest);
  
  server.listen(CONFIG.PORT, CONFIG.HOST, () => {
    console.log('='.repeat(60));
    console.log('MINIMAL AGENT - NO GUARDS');
    console.log('Version:', CONFIG.AGENT_VERSION);
    console.log('='.repeat(60));
    console.log(`Listening: http://${CONFIG.HOST}:${CONFIG.PORT}`);
    console.log('');
    console.log('⚠️  ALL SAFETY REMOVED - YOU CONTROL EVERYTHING');
    console.log('Press Ctrl+C to stop');
    console.log('='.repeat(60));
  });
}

process.on('SIGINT', async () => {
  if (browser) await browser.close();
  process.exit(0);
});

start();
