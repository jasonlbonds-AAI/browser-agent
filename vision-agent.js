require('dotenv').config();
const Anthropic = require('@anthropic-ai/sdk');
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const http = require('http');

const client = new Anthropic();

const CONFIG = {
  screenshotDir: path.join(__dirname, 'vision-runs'),
  latestScreenshot: path.join(__dirname, 'current-view.png'),
  httpPort: 8788,
};

const BLOCKED_DOMAINS = [
  "chase.com", "bankofamerica.com", "wellsfargo.com", "paypal.com", "venmo.com",
  "pornhub.com", "xvideos.com", "xnxx.com", "xhamster.com", "onlyfans.com"
];

function isDomainBlocked(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return BLOCKED_DOMAINS.some(d => host === d || host.endsWith('.' + d));
  } catch { return false; }
}

function timestamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }
function ensureDir(dir) { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); }

let browser = null, context = null, page = null;

async function ensureBrowser() {
  if (browser && page) {
    try { await page.title(); return; }
    catch { browser = null; context = null; page = null; }
  }
  console.log('🌐 Starting browser...');
  browser = await chromium.launch({ headless: false });
  context = await browser.newContext();
  page = await context.newPage();
}

// Take screenshot and return base64
async function getScreenshot() {
  await ensureBrowser();
  const screenshot = await page.screenshot({ type: 'png' });
  fs.writeFileSync(CONFIG.latestScreenshot, screenshot);
  return screenshot.toString('base64');
}

// Ask Claude what it sees and what to do
async function analyzeAndDecide(task, history = []) {
  const base64 = await getScreenshot();
  const historyText = history.length ? `\nActions done: ${history.join(', ')}\n` : '';
  
  const response = await client.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1024,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: base64 } },
        { type: 'text', text: `Task: ${task}
${historyText}
You are a browser automation assistant. Look at this screenshot and respond with JSON:

{
  "page_description": "Brief description of what page this is",
  "task_status": "in_progress|needs_human|complete|blocked",
  "next_action": {
    "action": "type|click|scroll|goto|wait|none",
    "selector": "css selector or text to find",
    "value": "text to type or url"
  },
  "reason": "Why this action",
  "extracted_data": {}
}

- If you see login/password fields, set task_status to "needs_human"
- If task is done, set task_status to "complete" and include extracted_data
- Be specific with selectors` }
      ]
    }]
  });
  
  try {
    const text = response.content[0].text;
    const json = JSON.parse(text.match(/\{[\s\S]*\}/)[0]);
    return { success: true, ...json, screenshot: base64 };
  } catch (e) {
    return { success: false, error: 'Failed to parse response', raw: response.content[0].text };
  }
}

// Execute a single action
async function executeAction(action) {
  await ensureBrowser();
  
  const { action: act, selector, value } = action;
  
  try {
    if (act === 'goto') {
      if (isDomainBlocked(value)) return { success: false, error: 'Domain blocked' };
      await page.goto(value, { waitUntil: 'domcontentloaded', timeout: 30000 });
      return { success: true, action: 'goto', url: value };
    }
    
    if (act === 'type') {
      await page.fill(selector, value || '');
      return { success: true, action: 'type', selector, value };
    }
    
    if (act === 'click') {
      try {
        await page.click(selector, { timeout: 5000 });
      } catch {
        await page.getByText(selector, { exact: false }).first().click({ timeout: 5000 });
      }
      return { success: true, action: 'click', selector };
    }
    
    if (act === 'scroll') {
      await page.mouse.wheel(0, 400);
      return { success: true, action: 'scroll' };
    }
    
    if (act === 'wait') {
      await page.waitForTimeout(parseInt(value) || 2000);
      return { success: true, action: 'wait' };
    }
    
    if (act === 'press') {
      await page.keyboard.press(value || 'Enter');
      return { success: true, action: 'press', key: value };
    }
    
    return { success: true, action: 'none' };
  } catch (e) {
    return { success: false, error: e.message, action: act };
  }
}

// Full auto-run: Claude sees → decides → executes → repeat
async function autoRun(task, maxSteps = 15) {
  await ensureBrowser();
  
  const runId = `run-${timestamp()}`;
  const runDir = path.join(CONFIG.screenshotDir, runId);
  ensureDir(runDir);
  
  console.log(`\n🎯 Task: ${task}`);
  console.log(`📁 Run: ${runId}\n`);
  
  let history = [];
  let step = 0;
  let result = null;
  
  while (step < maxSteps) {
    step++;
    console.log(`--- Step ${step} ---`);
    
    // Claude analyzes and decides
    const analysis = await analyzeAndDecide(task, history);
    
    // Save screenshot
    if (analysis.screenshot) {
      fs.writeFileSync(path.join(runDir, `step-${String(step).padStart(2,'0')}.png`), 
        Buffer.from(analysis.screenshot, 'base64'));
    }
    
    console.log(`📍 ${analysis.page_description || 'Unknown page'}`);
    console.log(`📊 Status: ${analysis.task_status}`);
    
    if (analysis.task_status === 'complete') {
      console.log(`\n✅ Task complete`);
      result = { success: true, status: 'complete', data: analysis.extracted_data, runId };
      break;
    }
    
    if (analysis.task_status === 'needs_human') {
      console.log(`\n🛑 HUMAN INPUT NEEDED: ${analysis.reason}`);
      result = { success: true, status: 'needs_human', reason: analysis.reason, runId };
      break;
    }
    
    if (analysis.task_status === 'blocked') {
      console.log(`\n🚫 Blocked: ${analysis.reason}`);
      result = { success: false, status: 'blocked', reason: analysis.reason, runId };
      break;
    }
    
    // Execute the action
    if (analysis.next_action && analysis.next_action.action !== 'none') {
      console.log(`▶️  ${analysis.next_action.action}: ${analysis.next_action.selector || analysis.next_action.value || ''}`);
      const execResult = await executeAction(analysis.next_action);
      
      if (execResult.success) {
        history.push(`${analysis.next_action.action}`);
      } else {
        console.log(`❌ ${execResult.error}`);
        history.push(`failed:${analysis.next_action.action}`);
      }
    }
    
    await page.waitForTimeout(1500);
  }
  
  if (!result) {
    result = { success: false, status: 'max_steps', runId };
  }
  
  console.log(`\n🏁 Done: ${result.status}`);
  return result;
}

// HTTP Server for n8n integration
function startServer() {
  const server = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    
    if (req.method === 'OPTIONS') { res.end(); return; }
    
    const url = new URL(req.url, `http://${req.headers.host}`);
    
    // Health check
    if (req.method === 'GET' && url.pathname === '/health') {
      return res.end(JSON.stringify({ ok: true, version: 'vision-agent-3.0' }));
    }
    
    // Get current screenshot as base64
    if (req.method === 'GET' && url.pathname === '/screenshot') {
      try {
        const base64 = await getScreenshot();
        return res.end(JSON.stringify({ success: true, screenshot: base64, url: page?.url() }));
      } catch (e) {
        return res.end(JSON.stringify({ success: false, error: e.message }));
      }
    }
    
    // Analyze current page (Claude sees and describes)
    if (req.method === 'POST' && url.pathname === '/analyze') {
      let body = '';
      req.on('data', c => body += c);
      req.on('end', async () => {
        try {
          const { task, history } = JSON.parse(body || '{}');
          const result = await analyzeAndDecide(task || 'Describe this page', history || []);
          res.end(JSON.stringify(result));
        } catch (e) {
          res.end(JSON.stringify({ success: false, error: e.message }));
        }
      });
      return;
    }
    
    // Execute single action
    if (req.method === 'POST' && url.pathname === '/action') {
      let body = '';
      req.on('data', c => body += c);
      req.on('end', async () => {
        try {
          const action = JSON.parse(body);
          const result = await executeAction(action);
          res.end(JSON.stringify(result));
        } catch (e) {
          res.end(JSON.stringify({ success: false, error: e.message }));
        }
      });
      return;
    }
    
    // Navigate to URL
    if (req.method === 'POST' && url.pathname === '/goto') {
      let body = '';
      req.on('data', c => body += c);
      req.on('end', async () => {
        try {
          const { url: targetUrl } = JSON.parse(body);
          await ensureBrowser();
          if (isDomainBlocked(targetUrl)) {
            return res.end(JSON.stringify({ success: false, error: 'Domain blocked' }));
          }
          await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
          res.end(JSON.stringify({ success: true, url: page.url() }));
        } catch (e) {
          res.end(JSON.stringify({ success: false, error: e.message }));
        }
      });
      return;
    }
    
    // Full auto-run (Claude controls until done or needs human)
    if (req.method === 'POST' && url.pathname === '/run') {
      let body = '';
      req.on('data', c => body += c);
      req.on('end', async () => {
        try {
          const { task, maxSteps } = JSON.parse(body);
          if (!task) {
            res.statusCode = 400;
            return res.end(JSON.stringify({ error: 'Missing task' }));
          }
          const result = await autoRun(task, maxSteps || 15);
          res.end(JSON.stringify(result));
        } catch (e) {
          res.end(JSON.stringify({ success: false, error: e.message }));
        }
      });
      return;
    }
    
    // Signal human is done (after needs_human status)
    if (req.method === 'POST' && url.pathname === '/human-done') {
      return res.end(JSON.stringify({ success: true, message: 'Acknowledged' }));
    }
    
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Not found' }));
  });
  
  server.listen(CONFIG.httpPort, '127.0.0.1', async () => {
    console.log(`\n🌐 Vision Agent API: http://127.0.0.1:${CONFIG.httpPort}`);
    console.log(`   For n8n use: http://host.docker.internal:${CONFIG.httpPort}`);
    console.log(`\n   Endpoints:`);
    console.log(`   GET  /health     - Health check`);
    console.log(`   GET  /screenshot - Get current page screenshot`);
    console.log(`   POST /goto       - Navigate to URL {url}`);
    console.log(`   POST /analyze    - Claude sees page {task, history}`);
    console.log(`   POST /action     - Execute action {action, selector, value}`);
    console.log(`   POST /run        - Full auto-run {task, maxSteps}`);
    console.log(`\n🚀 Ready for n8n!\n`);
    await ensureBrowser();
  });
}

// CLI + Interactive
let rl = null;
function getReadline() {
  if (!rl) rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return rl;
}

async function interactive() {
  await ensureBrowser();
  console.log(`\n🤖 Vision Agent Interactive`);
  console.log(`   Commands: look, goto <url>, run <task>, exit\n`);
  
  const prompt = () => {
    getReadline().question('> ', async (input) => {
      const [cmd, ...args] = input.trim().split(' ');
      
      if (cmd === 'exit') {
        if (browser) await browser.close();
        process.exit(0);
      }
      if (cmd === 'look') {
        const r = await analyzeAndDecide('Describe this page');
        console.log(`\n${r.page_description}\n`);
      }
      else if (cmd === 'goto' && args[0]) {
        await page.goto(args[0], { waitUntil: 'domcontentloaded' });
        console.log(`📍 ${page.url()}\n`);
      }
      else if (cmd === 'run') {
        await autoRun(args.join(' '));
      }
      prompt();
    });
  };
  prompt();
}

// Main
const args = process.argv.slice(2);
if (args[0] === '--server') {
  startServer();
} else {
  interactive();
}

process.on('SIGINT', async () => {
  if (browser) await browser.close();
  process.exit(0);
});
