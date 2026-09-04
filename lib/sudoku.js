function shuffle(array) {
  const result = array.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function isSafe(grid, index, num) {
  const row = Math.floor(index / 9);
  const col = index % 9;
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;

  for (let c = 0; c < 9; c += 1) {
    if (grid[row * 9 + c] === num) return false;
  }
  for (let r = 0; r < 9; r += 1) {
    if (grid[r * 9 + col] === num) return false;
  }
  for (let r = boxRow; r < boxRow + 3; r += 1) {
    for (let c = boxCol; c < boxCol + 3; c += 1) {
      if (grid[r * 9 + c] === num) return false;
    }
  }
  return true;
}

function fillGrid(grid) {
  const emptyIndex = grid.findIndex((v) => v === 0);
  if (emptyIndex === -1) return true;

  for (const num of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) {
    if (isSafe(grid, emptyIndex, num)) {
      grid[emptyIndex] = num;
      if (fillGrid(grid)) return true;
      grid[emptyIndex] = 0;
    }
  }
  return false;
}

export function generateSolvedGrid() {
  const grid = Array(81).fill(0);
  fillGrid(grid);
  return grid;
}

function findMRVCell(grid) {
  let bestIndex = -1;
  let bestCandidates = null;

  for (let i = 0; i < 81; i += 1) {
    if (grid[i] !== 0) continue;
    const candidates = [];
    for (let num = 1; num <= 9; num += 1) {
      if (isSafe(grid, i, num)) candidates.push(num);
    }
    if (bestCandidates === null || candidates.length < bestCandidates.length) {
      bestIndex = i;
      bestCandidates = candidates;
      if (candidates.length <= 1) break;
    }
  }

  return { index: bestIndex, candidates: bestCandidates ?? [] };
}

export function countSolutions(grid, limit = 2) {
  const working = grid.slice();
  let count = 0;

  function backtrack() {
    if (count >= limit) return;
    const { index, candidates } = findMRVCell(working);
    if (index === -1) {
      count += 1;
      return;
    }
    for (const num of candidates) {
      if (count >= limit) return;
      working[index] = num;
      backtrack();
      working[index] = 0;
    }
  }

  backtrack();
  return count;
}

export function generatePuzzle(targetClues = 34) {
  const solution = generateSolvedGrid();
  const puzzle = solution.slice();
  let clues = 81;

  for (const pos of shuffle([...Array(81).keys()])) {
    if (clues <= targetClues) break;

    const backup = puzzle[pos];
    puzzle[pos] = 0;

    if (countSolutions(puzzle, 2) === 1) {
      clues -= 1;
    } else {
      puzzle[pos] = backup;
    }
  }

  return { puzzle, solution };
}

export function findConflictIndices(values) {
  const conflicts = new Set();

  const scanGroup = (indices) => {
    const seen = {};
    for (const idx of indices) {
      const value = values[idx];
      if (!value) continue;
      if (seen[value] !== undefined) {
        conflicts.add(seen[value]);
        conflicts.add(idx);
      } else {
        seen[value] = idx;
      }
    }
  };

  for (let r = 0; r < 9; r += 1) {
    scanGroup(Array.from({ length: 9 }, (_, c) => r * 9 + c));
  }
  for (let c = 0; c < 9; c += 1) {
    scanGroup(Array.from({ length: 9 }, (_, r) => r * 9 + c));
  }
  for (let br = 0; br < 3; br += 1) {
    for (let bc = 0; bc < 3; bc += 1) {
      const indices = [];
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 3; c += 1) {
          indices.push((br * 3 + r) * 9 + (bc * 3 + c));
        }
      }
      scanGroup(indices);
    }
  }

  return conflicts;
}
