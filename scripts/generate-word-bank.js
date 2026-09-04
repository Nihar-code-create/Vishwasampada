// Rebuilds lib/wordScrambleWords.json from the `random-words` package's
// curated common-word list (a dev-only dependency — not imported by the app
// itself, so it never ships in the bundle). Run with:
//   node scripts/generate-word-bank.js
//
// This pulls every 3-9 letter word straight out of a real, general-audience
// word list instead of a small hand-picked set, so Word Scramble rounds
// draw from real variety (84-449 words per length) rather than a fixed ~30.
const fs = require('fs');
const path = require('path');
const { wordList } = require('random-words');

const MIN_LENGTH = 3;
const MAX_LENGTH = 9;

const byLength = {};
for (let len = MIN_LENGTH; len <= MAX_LENGTH; len += 1) {
  byLength[len] = new Set();
}

for (const word of wordList) {
  if (!/^[a-z]+$/.test(word)) continue;
  if (word.length < MIN_LENGTH || word.length > MAX_LENGTH) continue;
  byLength[word.length].add(word);
}

const output = {};
for (let len = MIN_LENGTH; len <= MAX_LENGTH; len += 1) {
  output[len] = Array.from(byLength[len]).sort();
}

const outPath = path.join(__dirname, '..', 'lib', 'wordScrambleWords.json');
fs.writeFileSync(outPath, JSON.stringify(output, null, 2));

let total = 0;
for (let len = MIN_LENGTH; len <= MAX_LENGTH; len += 1) {
  console.log(`length ${len}: ${output[len].length} words`);
  total += output[len].length;
}
console.log(`wrote ${total} words to ${outPath}`);
