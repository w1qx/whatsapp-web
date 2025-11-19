const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// Folder where the XLS file is (same folder as this script)
const EXCEL_DIR = __dirname;
const EXCEL_FILE = 'customers.xls';

// Path to your processing script (also same folder)
const PROCESS_SCRIPT = path.join(__dirname, 'process-xls.js');

let debounceTimer = null;

console.log('Watching for changes to:', path.join(EXCEL_DIR, EXCEL_FILE));

fs.watch(EXCEL_DIR, (eventType, filename) => {
  if (!filename || filename !== EXCEL_FILE) return;

  console.log(`Detected ${eventType} on ${filename}`);

  // Debounce in case the file is being written in chunks
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    console.log('Running process-xls.js...');
    const child = spawn('node', [PROCESS_SCRIPT], {
      stdio: 'inherit',
    });

    child.on('close', (code) => {
      console.log(`process-xls.js exited with code ${code}`);
    });
  }, 1000);
});
