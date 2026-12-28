const { writeFileSync, mkdirSync } = require('fs');
const { execFileSync } = require('child_process');
const path = require('path');

const git = (...args) => execFileSync('git', args).toString().trim();

const channelArg =
  process.argv
    .find((arg) => arg.startsWith('--channel='))
    ?.replace('--channel=', '') || 'stable';
const refArg =
  process.argv.find((arg) => arg.startsWith('--ref='))?.replace('--ref=', '') ||
  null;
const commitArg =
  process.argv
    .find((arg) => arg.startsWith('--commit='))
    ?.replace('--commit=', '') || null;

const isNightly = channelArg === 'nightly';
const isDev = channelArg === 'dev';

// Get the version from package.json
let { version, description } = require('../package.json');

let tag;
if (isDev && refArg) {
  tag = refArg;
} else if (isNightly) {
  tag = git('describe', '--tags', '--abbrev=0', '--match', '[0-9]*-nightly');
} else {
  tag = git('tag', '--list', 'v[0-9]*', '--sort=-version:refname').split(
    '\n'
  )[0];
}

// Get the current Git commit hash
let commitHash;
if (commitArg) {
  // Use at most 8 chars to match short hash length from git
  commitHash = commitArg.substring(0, 8);
} else {
  try {
    commitHash = git('rev-parse', '--short', 'HEAD');
  } catch {
    commitHash = 'unknown';
  }
}
const commitTime = git('log', '-1', '--format=%cd', '--date=iso');

// Create the version info object
const versionInfo = {
  version,
  description,
  tag,
  channel: channelArg,
  commitHash,
  buildTime: new Date().toISOString(),
  commitTime: new Date(commitTime).toISOString(),
};

// Write the version info to a file
const outputPath = path.resolve(__dirname, '../resources/metadata.json');
const outputDir = path.dirname(outputPath);
// Ensure the output directory exists
mkdirSync(outputDir, { recursive: true });
// Write the version info to a JSON file
const jsonContent = JSON.stringify(versionInfo, null, 2);
writeFileSync(outputPath, jsonContent, 'utf8');
// Write the version info to a TypeScript file
console.log('Version info generated:', versionInfo);
