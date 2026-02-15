/**
 * browser-agent - NO GUARDS VERSION
 * You control everything. Agent just executes what you tell it.
 */

const http = require('http');
const fs = require('fs').promises;
const path = require('path');
const playwright = require('playwright');

const CONFIG = {
  PORT: 8787,
  HOST: '127.0.0.1',
  AGENT_VERSION: 'agent-2026.02.15-no-guards',
  HEADLESS: process.env.HEADLESS !== 'false',
  SCREENSHOTS_DIR: './screenshots',
  AUDIT_DIR: './audit',
  DOWNLOADS_DIR: './downloads',
};

let server = null;
let browser = null;
let taskInProgress = false;
let currentTaskId = null;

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
