// Libraries: Node's own alone, since action.yml runs this file with no package installed
const fs = require('fs');
const path = require('path');

// cmd and Node find a program on Windows by its extension, and Socket's own
// action stores it without one
if (process.env.RUNNER_OS === 'Windows') {
  fs.copyFileSync(process.env.SFW_PATH, path.join(path.dirname(process.env.SFW_PATH), 'sfw.exe'));
}

// Hand the later steps the program that runs one command with the wait
fs.appendFileSync(process.env.GITHUB_ENV, `NPU_AGE=${path.join(__dirname, 'lib', 'age.js')}\n`);
