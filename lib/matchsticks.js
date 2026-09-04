const DIGIT_SEGMENTS = {
  0: ['top', 'topL', 'topR', 'botL', 'botR', 'bottom'],
  1: ['topR', 'botR'],
  2: ['top', 'topR', 'mid', 'botL', 'bottom'],
  3: ['top', 'topR', 'mid', 'botR', 'bottom'],
  4: ['topL', 'topR', 'mid', 'botR'],
  5: ['top', 'topL', 'mid', 'botR', 'bottom'],
  6: ['top', 'topL', 'mid', 'botL', 'botR', 'bottom'],
  7: ['top', 'topR', 'botR'],
  8: ['top', 'topL', 'topR', 'mid', 'botL', 'botR', 'bottom'],
  9: ['top', 'topL', 'topR', 'mid', 'botR', 'bottom'],
};

export const ALL_DIGIT_SEGMENTS = ['top', 'topL', 'topR', 'mid', 'botL', 'botR', 'bottom'];

export const DIGIT_SEGMENT_ORIENTATION = {
  top: 'h',
  mid: 'h',
  bottom: 'h',
  topL: 'v',
  topR: 'v',
  botL: 'v',
  botR: 'v',
};

export const ALL_OPERATOR_SEGMENTS = ['horiz', 'vert'];

export const OPERATOR_SEGMENT_ORIENTATION = { horiz: 'h', vert: 'v' };

const OPERATOR_SEGMENTS = { '+': ['horiz', 'vert'], '-': ['horiz'] };

const segKey = (segs) => segs.slice().sort().join(',');

const SEGMENTS_TO_DIGIT = Object.fromEntries(
  Object.entries(DIGIT_SEGMENTS).map(([digit, segs]) => [segKey(segs), Number(digit)])
);

const SEGMENTS_TO_OPERATOR = {
  [segKey(['horiz'])]: '-',
  [segKey(['horiz', 'vert'])]: '+',
};

function digitSegmentSet(d) {
  return new Set(DIGIT_SEGMENTS[d]);
}

function operatorSegmentSet(op) {
  return new Set(OPERATOR_SEGMENTS[op]);
}

function segmentsToDigit(segSet) {
  const key = segKey(Array.from(segSet));
  return key in SEGMENTS_TO_DIGIT ? SEGMENTS_TO_DIGIT[key] : null;
}

function segmentsToOperator(segSet) {
  const key = segKey(Array.from(segSet));
  return key in SEGMENTS_TO_OPERATOR ? SEGMENTS_TO_OPERATOR[key] : null;
}

function pickTrueEquation(opType) {
  const options = [];
  if (opType === '+') {
    for (let a = 1; a <= 8; a += 1) {
      for (let b = 1; b <= 9 - a; b += 1) options.push([a, b, a + b]);
    }
  } else if (opType === '-') {
    for (let a = 1; a <= 9; a += 1) {
      for (let b = 0; b <= a; b += 1) options.push([a, b, a - b]);
    }
  } else {
    for (let a = 1; a <= 9; a += 1) {
      for (let b = 1; b <= 9; b += 1) {
        if (a * b <= 9) options.push([a, b, a * b]);
      }
    }
  }
  const [a, b, c] = options[Math.floor(Math.random() * options.length)];
  return { a, b, c };
}

function buildSlotDefs(operatorMutable) {
  const defs = [];
  const cellTypes = ['digit', 'operator', 'digit', 'equals', 'digit'];
  cellTypes.forEach((type, cellIndex) => {
    if (type === 'digit') {
      ALL_DIGIT_SEGMENTS.forEach((segment) => {
        defs.push({ cellIndex, segment, orientation: DIGIT_SEGMENT_ORIENTATION[segment] });
      });
    } else if (type === 'operator' && operatorMutable) {
      ALL_OPERATOR_SEGMENTS.forEach((segment) => {
        defs.push({ cellIndex, segment, orientation: OPERATOR_SEGMENT_ORIENTATION[segment] });
      });
    }
  });
  return defs;
}

export function readCells(filledSet, opType, operatorMutable) {
  const digitAt = (cellIndex) => {
    const segs = new Set();
    ALL_DIGIT_SEGMENTS.forEach((seg) => {
      if (filledSet.has(`${cellIndex}:${seg}`)) segs.add(seg);
    });
    return segmentsToDigit(segs);
  };

  const a = digitAt(0);
  const b = digitAt(2);
  const c = digitAt(4);

  let op = opType;
  if (operatorMutable) {
    const segs = new Set();
    ALL_OPERATOR_SEGMENTS.forEach((seg) => {
      if (filledSet.has(`1:${seg}`)) segs.add(seg);
    });
    op = segmentsToOperator(segs);
  }

  const allValid = a !== null && b !== null && c !== null && op !== null;
  let isTrueEquation = false;
  if (allValid) {
    let result;
    if (op === '+') result = a + b;
    else if (op === '-') result = a - b;
    else result = a * b;
    isTrueEquation = result === c;
  }

  return { a, b, c, op, allValid, isTrueEquation };
}

export function generatePuzzle() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const opType = ['+', '-', '×'][Math.floor(Math.random() * 3)];
    const operatorMutable = opType !== '×';
    const { a, b, c } = pickTrueEquation(opType);

    const trueFilled = new Set();
    digitSegmentSet(a).forEach((seg) => trueFilled.add(`0:${seg}`));
    if (operatorMutable) operatorSegmentSet(opType).forEach((seg) => trueFilled.add(`1:${seg}`));
    digitSegmentSet(b).forEach((seg) => trueFilled.add(`2:${seg}`));
    digitSegmentSet(c).forEach((seg) => trueFilled.add(`4:${seg}`));

    const slotDefs = buildSlotDefs(operatorMutable);

    const working = new Set(trueFilled);
    const moveCount = [1, 1, 2, 2, 3][Math.floor(Math.random() * 5)];

    let ok = true;
    for (let m = 0; m < moveCount; m += 1) {
      const filledList = slotDefs.filter((d) => working.has(`${d.cellIndex}:${d.segment}`));
      const emptyList = slotDefs.filter((d) => !working.has(`${d.cellIndex}:${d.segment}`));
      if (filledList.length === 0 || emptyList.length === 0) {
        ok = false;
        break;
      }
      const source = filledList[Math.floor(Math.random() * filledList.length)];
      const sameOrientationEmpty = emptyList.filter((d) => d.orientation === source.orientation);
      if (sameOrientationEmpty.length === 0) {
        ok = false;
        break;
      }
      const target = sameOrientationEmpty[Math.floor(Math.random() * sameOrientationEmpty.length)];
      working.delete(`${source.cellIndex}:${source.segment}`);
      working.add(`${target.cellIndex}:${target.segment}`);
    }
    if (!ok) continue;

    const sameAsTrue = working.size === trueFilled.size && [...working].every((k) => trueFilled.has(k));
    if (sameAsTrue) continue;

    const check = readCells(working, opType, operatorMutable);
    if (check.isTrueEquation) continue;

    return {
      opType,
      operatorMutable,
      slotDefs,
      initialFilled: working,
      solution: { a, b, c, opType },
    };
  }
  throw new Error('Could not generate a matchstick puzzle');
}
