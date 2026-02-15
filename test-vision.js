/**
 * test-vision.js - Quick health check for vision system
 */

const { createVisionExtractor } = require('./vision-extractor');

async function quickCheck() {
  console.log('QUICK VISION HEALTH CHECK');
  console.log('='.repeat(60));
  console.log('');

  const vision = createVisionExtractor();

  // Check Ollama
  const ollamaOk = await vision.checkOllamaHealth();
  console.log(`Ollama Service:     ${ollamaOk ? '✅ Running' : '❌ Not Running'}`);
  console.log(`Endpoint:           ${vision.config.ollamaEndpoint}`);
  console.log('');

  if (!ollamaOk) {
    console.log('Start Ollama with: ollama serve');
    return false;
  }

  // Check models
  const models = await vision.listAvailableModels();
  console.log(`Vision Models:      ${models.length > 0 ? '✅' : '❌'} ${models.length} available`);

  if (models.length > 0) {
    models.forEach(model => console.log(`  - ${model}`));
  } else {
    console.log('Install a model with: ollama pull llama3.2-vision');
    return false;
  }

  console.log('');
  console.log('✅ Vision system is ready to use!');
  return true;
}

quickCheck().then(ok => process.exit(ok ? 0 : 1)).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
