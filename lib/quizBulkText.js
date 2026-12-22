// Parses the mod's bulk-paste quiz DSL into the same question shape
// EventQuizQuestionsBuilder/events.config.questions already uses, so a
// batch of pasted questions can just be appended via the same onChange
// callback the manual add-question UI calls. Format:
//
//   Q{"question text"} {time = 15} {type = "FB"} {answer = venus},
//   Q{"question text"} {time = 10s} {type = "MC"}
//     {c1 = "a", c2 = "b", c3 = "c", c4 = "d"} {answer = c2}
//
// Groups can appear in any order; the trailing comma between questions
// is optional (also optional after the very last one). FB answers must
// be a single word, 15 characters or fewer — enforced here so a mistake
// is caught before it ever reaches the server.

const MAX_FB_ANSWER_LENGTH = 15;

function stripQuotes(value) {
  const trimmed = value.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

// Splits "k1 = v1, k2 = v2" into [{key,value}], respecting commas inside
// quoted values (so an option text could theoretically contain one).
function splitPairs(inner) {
  const parts = [];
  let current = '';
  let inQuote = false;
  for (const ch of inner) {
    if (ch === '"' || ch === "'") inQuote = !inQuote;
    if (ch === ',' && !inQuote) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts
    .map((part) => {
      const eq = part.indexOf('=');
      if (eq === -1) return null;
      return { key: part.slice(0, eq).trim().toLowerCase(), value: part.slice(eq + 1).trim() };
    })
    .filter(Boolean);
}

function genId(counterRef, prefix) {
  counterRef.current += 1;
  return `${prefix}${Date.now().toString(36)}${counterRef.current}`;
}

export function parseQuizBulkText(text) {
  const counterRef = { current: 0 };
  const questions = [];

  const starts = [];
  const startRe = /Q\s*\{/g;
  let m;
  while ((m = startRe.exec(text))) starts.push(m.index);
  if (starts.length === 0) {
    return { error: 'No questions found — each one must start with Q{"..."}.' };
  }

  for (let i = 0; i < starts.length; i++) {
    const start = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1] : text.length;
    const block = text.slice(start, end).trim().replace(/,\s*$/, '');
    const questionNumber = i + 1;

    const textMatch = block.match(/^Q\s*\{\s*"((?:[^"\\]|\\.)*)"\s*\}/);
    if (!textMatch) {
      return { error: `Question ${questionNumber}: couldn't find the question text — use Q{"..."}.` };
    }
    const questionText = textMatch[1].trim();
    if (!questionText) return { error: `Question ${questionNumber}: the question text is empty.` };

    const rest = block.slice(textMatch[0].length);
    const attrs = {};
    const choiceEntries = [];
    const groupRe = /\{([^{}]*)\}/g;
    let groupMatch;
    while ((groupMatch = groupRe.exec(rest))) {
      for (const { key, value } of splitPairs(groupMatch[1])) {
        if (/^c\d+$/.test(key)) {
          choiceEntries.push({ key, text: stripQuotes(value) });
        } else {
          attrs[key] = value;
        }
      }
    }

    if (!attrs.time) return { error: `Question ${questionNumber}: missing {time = ...}.` };
    const timeLimitSeconds = parseInt(String(attrs.time).replace(/[^0-9]/g, ''), 10);
    if (!Number.isFinite(timeLimitSeconds) || timeLimitSeconds <= 0) {
      return { error: `Question ${questionNumber}: time limit must be a positive number of seconds.` };
    }

    if (!attrs.type) return { error: `Question ${questionNumber}: missing {type = "FB"|"MC"}.` };
    const typeCode = stripQuotes(attrs.type).trim().toUpperCase();
    if (typeCode !== 'FB' && typeCode !== 'MC') {
      return { error: `Question ${questionNumber}: type must be "FB" or "MC".` };
    }

    if (!attrs.answer) return { error: `Question ${questionNumber}: missing {answer = ...}.` };
    const rawAnswer = stripQuotes(attrs.answer).trim();
    if (!rawAnswer) return { error: `Question ${questionNumber}: the answer is empty.` };

    const id = genId(counterRef, 'q');

    if (typeCode === 'FB') {
      if (/\s/.test(rawAnswer)) {
        return { error: `Question ${questionNumber}: a fill-in-the-blank answer must be one word, with no spaces.` };
      }
      if (rawAnswer.length > MAX_FB_ANSWER_LENGTH) {
        return { error: `Question ${questionNumber}: the answer must be ${MAX_FB_ANSWER_LENGTH} characters or fewer.` };
      }
      questions.push({ id, text: questionText, timeLimitSeconds, kind: 'blank', correctText: rawAnswer });
      continue;
    }

    if (choiceEntries.length < 2) {
      return { error: `Question ${questionNumber}: a multiple-choice question needs at least 2 options (c1, c2, …).` };
    }
    const optionIdByKey = {};
    const options = choiceEntries.map(({ key, text: optText }) => {
      const optId = genId(counterRef, 'o');
      optionIdByKey[key] = optId;
      return { id: optId, text: optText };
    });
    if (options.some((o) => !o.text)) {
      return { error: `Question ${questionNumber}: every option needs text.` };
    }
    const correctOptionId = optionIdByKey[rawAnswer.toLowerCase()];
    if (!correctOptionId) {
      return { error: `Question ${questionNumber}: {answer = ${rawAnswer}} doesn't match any option (c1, c2, …).` };
    }
    questions.push({ id, text: questionText, timeLimitSeconds, kind: 'choice', options, correctOptionId });
  }

  return { questions };
}
