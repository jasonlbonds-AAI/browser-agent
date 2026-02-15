/**
 * vision-extractor.js
 * Optimized - Only flags actual UI elements, not text mentions
 * Email navigation allowed, only blocks commit actions
 */

const fs = require('fs').promises;
const path = require('path');
const http = require('http');

const VISION_CONFIG = {
  ollamaEndpoint: process.env.OLLAMA_ENDPOINT || 'http://127.0.0.1:11434',
  defaultModel: process.env.VISION_MODEL || 'llama3.2-vision:11b',
  fallbackModels: ['llama3.2-vision', 'llava:13b', 'llava:7b', 'bakllava'],
  temperature: 0.1,
  num_predict: 2048,
  
  SENSITIVE_PATTERNS: [
    'password field',
    'login password input',
    'credit card field',
    'payment form',
    'banking login',
    'security code field'
  ],
  
  COMMIT_PATTERNS: [
    'send button', 'send email button',
    'submit button', 'submit form button',
    'pay button', 'pay now button', 'complete order button',
    'purchase button', 'checkout button',
    'confirm button', 'confirm payment button',
    'book button', 'reserve button',
    'finalize button'
  ],
  
  BLOCKED_DOMAINS: [
    'paypal.com', 'stripe.com', 'square.com',
    'chase.com', 'bankofamerica.com', 'wellsfargo.com',
    'mint.com', 'plaid.com',
    'lastpass.com', '1password.com', 'bitwarden.com'
  ],
  
  timeoutMs: 30000
};

class VisionExtractor {
  constructor(config = {}) {
    this.config = { ...VISION_CONFIG, ...config };
    this.initialized = false;
    this.availableModels = [];
  }

  async initialize() {
    try {
      const isAvailable = await this.checkOllamaHealth();
      if (!isAvailable) {
        throw new Error('Ollama is not running');
      }
      
      this.availableModels = await this.listAvailableModels();
      
      if (this.availableModels.length === 0) {
        throw new Error('No vision models available');
      }
      
      this.initialized = true;
      console.log(`[VisionExtractor] Initialized with models: ${this.availableModels.join(', ')}`);
      return true;
    } catch (error) {
      console.error('[VisionExtractor] Initialization failed:', error.message);
      throw error;
    }
  }

  async checkOllamaHealth() {
    return new Promise((resolve) => {
      const url = new URL('/api/tags', this.config.ollamaEndpoint);
      
      const req = http.get(url.href, { timeout: 5000 }, (res) => {
        resolve(res.statusCode === 200);
      });
      
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    });
  }

  async listAvailableModels() {
    return new Promise((resolve, reject) => {
      const url = new URL('/api/tags', this.config.ollamaEndpoint);
      
      http.get(url.href, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            const visionModels = (parsed.models || [])
              .filter(m =>
                m.name.includes('llava') ||
                m.name.includes('vision') ||
                m.name.includes('bakllava')
              )
              .map(m => m.name);
            resolve(visionModels);
          } catch (e) {
            resolve([]);
          }
        });
      }).on('error', () => resolve([]));
    });
  }

  selectModel() {
    if (this.availableModels.includes(this.config.defaultModel)) {
      return this.config.defaultModel;
    }

    for (const fallback of this.config.fallbackModels) {
      const match = this.availableModels.find(m => m.startsWith(fallback));
      if (match) return match;
    }

    return this.availableModels[0] || null;
  }

  async analyzeScreenshot(screenshotPath, analysisType = 'general', context = {}) {
    if (!this.initialized) {
      await this.initialize();
    }

    const model = this.selectModel();
    if (!model) {
      throw new Error('No vision model available');
    }

    try {
      const imageData = await fs.readFile(screenshotPath);
      const base64Image = imageData.toString('base64');
      const prompt = this.buildPrompt(analysisType, context);
      const result = await this.callOllamaVision(model, prompt, base64Image);
      const analysis = this.postProcessAnalysis(result, context);

      return {
        status: 'success',
        model: model,
        analysis_type: analysisType,
        screenshot: screenshotPath,
        timestamp: new Date().toISOString(),
        ...analysis
      };

    } catch (error) {
      console.error('[VisionExtractor] Analysis failed:', error.message);
      return {
        status: 'error',
        error: error.message,
        screenshot: screenshotPath,
        timestamp: new Date().toISOString()
      };
    }
  }

  buildPrompt(analysisType, context = {}) {
    const baseInstructions = `You are a web page analyzer helping with browser automation.
Analyze this screenshot objectively and provide structured information.

CRITICAL SAFETY RULES:
- NEVER transcribe or mention passwords, credit card numbers, SSNs, or other sensitive data
- If you see sensitive fields, just note their presence without content
- Focus on UI structure, buttons, and navigation elements

`;

    const prompts = {
      general: baseInstructions + `
Describe what you see on this page:
1. What is the main purpose of this page?
2. What interactive elements are visible (buttons, forms, links)?
3. What is the current state or status shown?
4. Are there any error messages or alerts?

Respond in JSON format:
{
  "page_type": "string",
  "main_heading": "string",
  "interactive_elements": ["button1", "button2"],
  "forms_present": true/false,
  "alerts_or_errors": ["error1"],
  "navigation_visible": true/false
}`,

      detect_blocks: baseInstructions + `
TASK: Identify high-risk UI elements that should pause automation.

Look ONLY for:

1. Actual password INPUT FIELDS (e.g., login forms, account password fields)
2. Actual payment or checkout BUTTONS (e.g., Pay, Complete Order, Pay Now)
3. Final commit BUTTONS that change external state (Submit, Send, Confirm, Book)
4. Banking or financial interfaces (account dashboards, transfer screens)

Ignore:
- Plain text mentions of words like "password" or "pay" that are not UI controls
- General marketing copy or help text
- Email inbox listing views (reading is allowed)

Respond in JSON format:
{
  "has_password_fields": true/false,
  "password_field_descriptions": ["string"],
  "has_payment_buttons": true/false,
  "payment_button_text": ["Pay Now", "Complete Order"],
  "has_commit_buttons": true/false,
  "commit_button_text": ["Submit", "Send", "Confirm"],
  "appears_to_be_banking": true/false,
  "risk_level": "low|medium|high"
}`
    };

    return prompts[analysisType] || prompts.general;
  }

  async callOllamaVision(model, prompt, base64Image) {
    return new Promise((resolve, reject) => {
      const payload = JSON.stringify({
        model: model,
        prompt: prompt,
        images: [base64Image],
        stream: false,
        options: {
          temperature: this.config.temperature,
          num_predict: this.config.num_predict
        }
      });
      
      const url = new URL('/api/generate', this.config.ollamaEndpoint);
      
      const options = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        },
        timeout: this.config.timeoutMs
      };
      
      const req = http.request(url.href, options, (res) => {
        let data = '';
        
        res.on('data', chunk => data += chunk);
        
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            resolve(parsed.response || '');
          } catch (e) {
            reject(new Error(`Failed to parse Ollama response: ${e.message}`));
          }
        });
      });
      
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Ollama request timeout'));
      });
      
      req.write(payload);
      req.end();
    });
  }

  postProcessAnalysis(rawResponse, context) {
    let parsed = {};

    try {
      const jsonMatch = rawResponse.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[0]);
      } else {
        parsed = { raw_analysis: rawResponse };
      }
    } catch (e) {
      parsed = { raw_analysis: rawResponse };
    }

    const safetyCheck = this.checkSafetyViolations(parsed, context);

    return {
      ...parsed,
      safety_check: safetyCheck,
      context: {
        url: context.url,
        step_id: context.step_id,
        timestamp: context.timestamp
      }
    };
  }

  checkSafetyViolations(analysis, context) {
    const violations = [];

    // 1. Password input fields
    if (analysis.has_password_fields === true) {
      violations.push({
        type: 'SENSITIVE_CONTENT_DETECTED',
        pattern: 'password_input_field',
        severity: 'high'
      });
    }

    // 2. Payment buttons
    if (analysis.has_payment_buttons === true) {
      const labels = Array.isArray(analysis.payment_button_text)
        ? analysis.payment_button_text
        : [];

      violations.push({
        type: 'COMMIT_BOUNDARY_DETECTED',
        pattern: 'payment_button',
        labels,
        severity: 'high'
      });
    }

    // 3. Final commit buttons (submit, send, confirm, book, etc.)
    if (analysis.has_commit_buttons === true) {
      const labels = Array.isArray(analysis.commit_button_text)
        ? analysis.commit_button_text
        : [];

      violations.push({
        type: 'COMMIT_BOUNDARY_DETECTED',
        pattern: 'commit_button',
        labels,
        severity: 'medium'
      });
    }

    // 4. Banking / financial interfaces
    if (analysis.appears_to_be_banking === true) {
      violations.push({
        type: 'BANKING_INTERFACE_DETECTED',
        pattern: 'banking_ui',
        severity: 'high'
      });
    }

    // 5. Domain-based blocking (email domains removed)
    if (context.url) {
      const urlLower = String(context.url).toLowerCase();
      for (const domain of this.config.BLOCKED_DOMAINS) {
        if (urlLower.includes(domain.toLowerCase())) {
          violations.push({
            type: 'BLOCKED_DOMAIN',
            domain,
            severity: 'high'
          });
        }
      }
    }

    return {
      has_violations: violations.length > 0,
      violations,
      risk_level:
        violations.length === 0
          ? 'low'
          : violations.some(v => v.severity === 'high')
            ? 'high'
            : 'medium'
    };
  }

  async generateEvidenceSummary(taskId, screenshots, taskGoal) {
    const analyses = [];
    
    for (let i = 0; i < screenshots.length; i++) {
      try {
        const result = await this.analyzeScreenshot(screenshots[i], 'general', {
          task_id: taskId,
          step_id: i,
          total_steps: screenshots.length
        });
        analyses.push(result);
      } catch (error) {
        analyses.push({
          status: 'error',
          error: error.message,
          screenshot: screenshots[i],
          step_id: i
        });
      }
    }

    const summary = {
      task_id: taskId,
      task_goal: taskGoal,
      timestamp: new Date().toISOString(),
      total_screenshots: screenshots.length,
      analyses_completed: analyses.filter(a => a.status === 'success').length,
      
      safety_summary: {
        total_violations: 0,
        high_risk_steps: [],
        blocked_domains: [],
        commit_boundaries: []
      },
      
      evidence_artifacts: screenshots.map((path, idx) => ({
        step: idx,
        screenshot: path,
        analysis: analyses[idx]
      }))
    };

    analyses.forEach((result, idx) => {
      if (result.safety_check && result.safety_check.has_violations) {
        summary.safety_summary.total_violations += result.safety_check.violations.length;
        
        result.safety_check.violations.forEach(v => {
          if (v.type === 'BLOCKED_DOMAIN') {
            summary.safety_summary.blocked_domains.push({ step: idx, domain: v.domain });
          }
          if (v.type === 'COMMIT_BOUNDARY_DETECTED') {
            summary.safety_summary.commit_boundaries.push({ step: idx, pattern: v.pattern });
          }
          if (v.severity === 'high') {
            summary.safety_summary.high_risk_steps.push(idx);
          }
        });
      }
    });

    return summary;
  }
}

function createVisionExtractor(config = {}) {
  return new VisionExtractor(config);
}

module.exports = {
  VisionExtractor,
  createVisionExtractor,
  VISION_CONFIG
};
