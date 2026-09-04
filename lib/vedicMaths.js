export const OPERATIONS = [
  { key: '+', label: 'Addition' },
  { key: '-', label: 'Subtraction' },
  { key: '×', label: 'Multiplication' },
  { key: '÷', label: 'Division' },
];

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 20;
export const QUESTIONS_PER_ROUND = 10;
export const SECONDS_PER_QUESTION = 5;

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle(list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function rangeForLevel(level, operation) {
  const clamped = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, level));
  if (operation === '×' || operation === '÷') {
    const maxFactor = Math.round(9 + ((clamped - 1) * 11) / (MAX_LEVEL - 1));
    return { min: 2, max: maxFactor };
  }
  const maxOperand = Math.round(10 + ((clamped - 1) * 490) / (MAX_LEVEL - 1));
  return { min: 1, max: maxOperand };
}

function buildOptions(answer) {
  const values = new Set([answer]);
  const spread = Math.max(2, Math.round(Math.abs(answer) * 0.12));
  let guard = 0;
  while (values.size < 4 && guard < 60) {
    guard += 1;
    const delta = randInt(1, spread + guard);
    const candidate = answer + (Math.random() < 0.5 ? -delta : delta);
    if (candidate >= 0) values.add(candidate);
  }
  return shuffle(Array.from(values));
}

export function generateEquation(level, operation) {
  const { min, max } = rangeForLevel(level, operation);
  let a;
  let b;
  let answer;

  if (operation === '+') {
    a = randInt(min, max);
    b = randInt(min, max);
    answer = a + b;
  } else if (operation === '-') {
    a = randInt(min, max);
    b = randInt(min, max);
    if (b > a) [a, b] = [b, a];
    answer = a - b;
  } else if (operation === '×') {
    a = randInt(min, max);
    b = randInt(min, max);
    answer = a * b;
  } else {
    b = randInt(min, max);
    answer = randInt(min, max);
    a = b * answer;
  }

  return {
    text: `${a} ${operation} ${b}`,
    answer,
    options: buildOptions(answer),
  };
}

export function generateRound(level, operation) {
  return Array.from({ length: QUESTIONS_PER_ROUND }, () => generateEquation(level, operation));
}
