import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyEditableRuleSettings, applySavedRuleSettings, getEditableRuleSettings, validateGameRules } from '../src/game-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaults = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/game-rules.v1.json'), 'utf8'));

function changedRules(change) {
  const rules = structuredClone(defaults);
  change(rules);
  return rules;
}

test('default game rules validate and round-trip through the editable settings view', () => {
  assert.deepEqual(validateGameRules(structuredClone(defaults)), defaults);
  const settings = getEditableRuleSettings(defaults);
  const restored = applyEditableRuleSettings(defaults, settings);
  assert.deepEqual(getEditableRuleSettings(restored), settings);
  assert.equal(Object.keys(settings.games).length, 9);
});

test('older saved rules without numeric field rectangles remain valid for recovery', () => {
  const legacy = structuredClone(defaults);
  delete legacy.common.layout.numericEntryRect;
  delete legacy.common.layout.numericKeypadRect;
  delete legacy.common.layout.numericConfirmRect;
  assert.equal(validateGameRules(legacy).rulesVersion, defaults.rulesVersion);
});

test('all locking games use five seconds and old overrides cannot restore longer locks', () => {
  const legacy = getEditableRuleSettings(defaults);
  for (const id of ['zero_sum_grid', 'cube_count', 'solid_puzzle', 'map_view']) {
    assert.equal(defaults.games[id].wrongAnswerLockSeconds, 5);
    assert.equal(legacy.games[id].wrongAnswerLockSeconds, undefined);
    legacy.games[id].wrongAnswerLockSeconds = 15;
  }
  const fixedFields = getEditableRuleSettings(defaults);
  assert.equal(Object.hasOwn(fixedFields.games.zero_sum_grid, 'playSeconds'), false);
  const result = applyEditableRuleSettings(defaults, legacy);
  for (const id of ['zero_sum_grid', 'cube_count', 'solid_puzzle', 'map_view']) assert.equal(result.games[id].wrongAnswerLockSeconds, 5);
  assert.equal(result.games.zero_sum_grid.playSeconds, defaults.games.zero_sum_grid.playSeconds);
  assert.equal(result.games.minesweeper.wrongAnswerLockSeconds, 3);
  assert.equal(result.games.memory_sequence.wrongAnswerLockSeconds, 2);
});

test('memory sequence distinguishes empty cells and wrong-order repeats while accepting legacy snapshots', () => {
  assert.equal(defaults.games.memory_sequence.emptyCellCountsAsError, false);
  assert.equal(defaults.games.memory_sequence.previouslyCompletedCellCountsAsError, true);
  const legacy = structuredClone(defaults);
  delete legacy.games.memory_sequence.emptyCellCountsAsError;
  delete legacy.games.memory_sequence.previouslyCompletedCellCountsAsError;
  legacy.games.memory_sequence.emptyOrPreviouslyCompletedCellCountsAsError = true;
  assert.deepEqual(validateGameRules(legacy), legacy);
  const malformed = structuredClone(defaults);
  malformed.games.memory_sequence.emptyCellCountsAsError = 'false';
  assert.throws(() => validateGameRules(malformed), /emptyCellCountsAsError/);
});

test('maze wall uses six large options below the confirmation bar', () => {
  const map = defaults.games.map_view;
  assert.equal(map.questionMode, 'maze_locate');
  assert.deepEqual(map.difficultyBands.map((band) => band.mazeDifficulty), ['easy', 'medium']);
  assert.deepEqual(map.choiceGridRect, { x: 0, y: 192, width: 640, height: 448 });
  assert.equal(map.choiceGridColumns * map.choiceGridRows, map.optionCount);
  assert.equal(map.choiceGridRect.y, map.confirmRect.y + map.confirmRect.height);
  assert.equal(map.choiceGridRect.y + map.choiceGridRect.height, 640);
});

test('editable settings change only supported fields and default every game to enabled', () => {
  const settings = getEditableRuleSettings(defaults);
  assert.equal(settings.games.memory_sequence.enabled, true);
  settings.games.minesweeper.penaltySecondsPerDistinctMine = 18;
  settings.games.memory_sequence.enabled = false;
  const updated = applyEditableRuleSettings(defaults, settings);
  assert.equal(updated.games.minesweeper.penaltySecondsPerDistinctMine, 18);
  assert.equal(updated.games.memory_sequence.enabled, false);
  assert.equal(updated.games.memory_sequence.rounds, defaults.games.memory_sequence.rounds);
});

test('fixed six-choice layouts cannot be changed through staff settings or the rules file', () => {
  for (const gameId of ['solid_puzzle', 'map_view']) {
    const settings = getEditableRuleSettings(defaults);
    assert.equal(Object.hasOwn(settings.games[gameId], 'optionCount'), false,
      `${gameId} keeps its six-control layout out of editable settings`);

    const attemptedEdit = structuredClone(settings);
    attemptedEdit.games[gameId].optionCount = 5;
    assert.throws(() => applyEditableRuleSettings(defaults, attemptedEdit), /不允許從後台修改/);

    for (const optionCount of [5, 7]) {
      const invalidRules = structuredClone(defaults);
      invalidRules.games[gameId].optionCount = optionCount;
      assert.throws(() => validateGameRules(invalidRules), /optionCount 必須固定為 6/);
    }
  }
});

test('game rules reject disabling every game and unsupported structural edits', () => {
  const allDisabled = getEditableRuleSettings(defaults);
  for (const game of Object.values(allDisabled.games)) game.enabled = false;
  assert.throws(() => applyEditableRuleSettings(defaults, allDisabled), /至少要啟用一款/);

  const structuralEdit = getEditableRuleSettings(defaults);
  structuralEdit.games.minesweeper.boardColumns = 12;
  assert.throws(() => applyEditableRuleSettings(defaults, structuralEdit), /不允許從後台修改/);

  const missingGame = structuredClone(defaults);
  delete missingGame.games.memory_sequence;
  assert.throws(() => validateGameRules(missingGame), /缺少必要遊戲：memory_sequence/);

  const unsupportedRanking = structuredClone(defaults);
  unsupportedRanking.games.zero_sum_grid.ranking = 'first_touch_wins';
  assert.throws(() => validateGameRules(unsupportedRanking), /zero_sum_grid.ranking 設定不支援/);

  const missingCompletionRule = structuredClone(defaults);
  delete missingCompletionRule.games.minesweeper.endCondition;
  assert.throws(() => validateGameRules(missingCompletionRule), /minesweeper 缺少 endCondition/);

  const wrongBoardDirection = structuredClone(defaults);
  wrongBoardDirection.games.minesweeper.boardRowNumbering = 'bottom_to_top';
  assert.throws(() => validateGameRules(wrongBoardDirection), /minesweeper.boardRowNumbering 設定不支援/);
});

test('round counts stay aligned with per-round arrays and difficulty bands', () => {
  const missingRound = getEditableRuleSettings(defaults);
  missingRound.games.minesweeper.rounds = 6;
  assert.throws(() => applyEditableRuleSettings(defaults, missingRound), /不允許從後台修改/);

  const gap = structuredClone(defaults);
  gap.games.cube_count.difficultyBands[1].firstRound = 1;
  assert.throws(() => validateGameRules(gap), /必須連續/);
});

test('game rules enforce playable bounds for map and mine settings', () => {
  const noClues = getEditableRuleSettings(defaults);
  noClues.games.map_view.minimumDistinctVisibleClues = 4;
  assert.throws(() => applyEditableRuleSettings(defaults, noClues), /不允許從後台修改/);

  const tooManyMines = getEditableRuleSettings(defaults);
  tooManyMines.games.minesweeper.minesByRound[1] = 9;
  assert.throws(() => applyEditableRuleSettings(defaults, tooManyMines), /最多 8 顆/);
});

test('common timing, scoring, and input geometry reject malformed runtime settings', () => {
  const cases = [
    [rules => { rules.common.sessionDurationSeconds = 0; }, /common.sessionDurationSeconds/],
    [rules => { rules.common.scoring.storageUnitsPerPoint = 0; }, /common.scoring.storageUnitsPerPoint/],
    [rules => { rules.common.scoring.storageUnitsPerPoint = 1.5; }, /common.scoring.storageUnitsPerPoint/],
    [rules => { rules.common.scoring.gameSetBonusPoints = 1.5; }, /common.scoring.gameSetBonusPoints/],
    [rules => { rules.common.freezeAllClocksWhilePausedAndResuming = 'yes'; }, /必須是布林值/],
    [rules => { rules.common.layout.interactiveRect.y = 600; }, /超出玩家介面範圍/],
    [rules => { rules.common.layout.numericKeypadRect.y = 270; }, /必須連續填滿可操作區/],
    [rules => { delete rules.common.layout.numericKeypadRect; }, /必須一起設定/],
    [rules => { rules.common.layout.numericKeypadKeys[0] = '0'; }, /numericKeypadKeys 必須恰好包含/],
    [rules => { delete rules.common.sessionDurationSeconds; }, /common 缺少 sessionDurationSeconds/],
    [rules => { delete rules.rulesVersion; }, /rulesVersion 必須是非空文字/]
  ];
  for (const [change, error] of cases) assert.throws(() => validateGameRules(changedRules(change)), error);
});

test('numeric game inputs validate bounds and game-specific answer limits', () => {
  const cases = [
    [rules => { rules.games.zero_sum_grid.numericInputMinimum = -1; }, /zero_sum_grid.numericInputMinimum/],
    [rules => { rules.games.zero_sum_grid.numericInputMaximum = 64; }, /固定為 0–99/],
    [rules => { rules.games.zero_sum_grid.numericInputMaximum = 2; rules.games.zero_sum_grid.numericInputMinimum = 3; }, /numericInputMaximum/],
    [rules => { rules.games.cube_count.numericInputMinimum = 0; }, /必須是 1 到 150 之內/],
    [rules => { rules.games.cube_count.numericInputMaximum = 151; }, /必須是 1 到 150 之內/],
    [rules => { rules.games.cube_count.numericInputMaximum = '150'; }, /numericInputMaximum/]
  ];
  for (const [change, error] of cases) assert.throws(() => validateGameRules(changedRules(change)), error);
});

test('numeric keypad layout puts confirm, correction, and restart in the approved positions', () => {
  const layout = defaults.common.layout;
  assert.deepEqual(layout.numericEntryRect, { x: 0, y: 128, width: 640, height: 144 });
  assert.deepEqual(layout.numericKeypadRect, { x: 0, y: 272, width: 640, height: 368 });
  assert.equal(layout.numericKeypadKeys[3], 'confirm');
  assert.equal(layout.numericKeypadKeys[11], 'backspace');
  assert.equal(layout.numericKeypadKeys[15], 'clear');
  assert.deepEqual(layout.numericConfirmRect, { x: 480, y: 272, width: 160, height: 176 });
  assert.ok(layout.numericConfirmRect.y >= 256 && layout.numericConfirmRect.y + layout.numericConfirmRect.height <= 448,
    'confirmation stays within physical rows 4 through 6');
  assert.throws(() => validateGameRules(changedRules(r => { r.common.layout.numericConfirmRect.x = 320; })), /不可覆蓋/);
});

test('board dimensions, mine start safety, sequence capacity, and answer grid stay compatible', () => {
  const cases = [
    [rules => { rules.games.minesweeper.roundBoards[0].size = 5; }, /6×6、10×10/],
    [rules => { rules.games.minesweeper.startSafeRadiusCells = 5; }, /startSafeRadiusCells/],
    [rules => { rules.games.minesweeper.minesByRound[0] = 72; }, /最多 8 顆/],
    [rules => { delete rules.games.minesweeper.boardRect; }, /minesweeper 缺少 boardRect/],
    [rules => { rules.games.minesweeper.enabled = null; }, /minesweeper.enabled 必須是布林值/],
    [rules => { rules.games.minesweeper.roundBoards[1].size = 9; }, /6×6、10×10/],
    [rules => { rules.games.memory_sequence.numberCountByRound[0] = 81; }, /不可填滿操作盤/],
    [rules => { rules.games.memory_sequence.memorySecondsByRound[0] = 601; }, /記憶時間不可超過 600 秒/],
    [rules => { rules.games.memory_sequence.heartDisplayRowsOneBased = [8, 9]; }, /必須顯示在第 9、10 排/],
    [rules => { rules.games.map_view.choiceGridRows = 1; }, /固定六選項/],
    [rules => { rules.games.memory_poker.memoryGridColumns = 3; }, /牌數與牌面格數設定不相容/]
  ];
  for (const [change, error] of cases) assert.throws(() => validateGameRules(changedRules(change)), error);
});


test('new rounds have square boards and old 10-by-8 saved session rules still validate', () => {
  assert.deepEqual(defaults.games.minesweeper.roundBoards.map(b=>b.size), [6,10]);
  const legacy = changedRules(r => {
    delete r.games.minesweeper.roundBoards;
    Object.assign(r.games.minesweeper, { boardColumns: 10, boardRows: 8,
      mandatoryStartCellOneBased: { column: 5, row: 4 },
      boardRect: { x: 0, y: 128, width: 640, height: 448 },
      toolbarRect: { x: 0, y: 576, width: 640, height: 64 } });
  });
  assert.equal(validateGameRules(legacy).games.minesweeper.boardColumns, 10);
});


test('poker requires paired 3+2 or legacy 4+3 settings; undo controls stay outside the board', () => {
  for (const [field,value] of [['communityCards',4],['selectedCardsRequired',3]]) {
    assert.throws(() => validateGameRules(changedRules(r => {r.games.memory_poker[field]=value;})), /公共牌/);
  }
  assert.throws(() => validateGameRules(changedRules(r => {
    r.games.slitherlink.undoRect = {...r.games.slitherlink.boardRect};
  })), /上一步按鈕/);
});


test('legacy 4+3 poker snapshots remain valid for recovery while new defaults use 3+2', () => {
  assert.equal(defaults.games.memory_poker.communityCards, 3);
  assert.equal(defaults.games.memory_poker.selectedCardsRequired, 2);
  const legacy = changedRules(r => { r.games.memory_poker.communityCards=4; r.games.memory_poker.selectedCardsRequired=3; });
  assert.equal(validateGameRules(legacy).games.memory_poker.selectedCardsRequired, 3);
});

test('mine opening limits cannot be fractional, inverted or exceed the available safe cells', () => {
  for (const cap of [8,-1,14.5,'14',36]) {
    const r=changedRules(r=>{r.games.minesweeper.roundBoards[0].maxOpening=cap;});
    assert.throws(()=>validateGameRules(r),/maxOpening/);
  }
});
test('maze and object modes hide obsolete map settings and rejects overlapping answer controls', () => {
  const settings=getEditableRuleSettings(defaults).games.map_view;
  assert.equal(settings.difficultyBands,undefined);
  assert.equal(settings.minimumDistinctVisibleClues,undefined);
  const r=structuredClone(defaults);r.games.map_view.choiceGridRect.y=128;
  assert.throws(()=>validateGameRules(r),/不可重疊/);
});

test('upgrading stored v41 settings replaces only the old mine rules and preserves other staff preferences', () => {
  const old = {rulesVersion:'1.0.27', games:{
    minesweeper:{enabled:false,rounds:5,minesByRound:[8,10,12,14,16],playSeconds:120,penaltySecondsPerDistinctMine:15},
    zero_sum_grid:{playSeconds:95}
  }};
  const updated=applySavedRuleSettings(defaults,old);
  assert.deepEqual(updated.games.minesweeper,{...defaults.games.minesweeper,enabled:false});
  assert.equal(updated.games.zero_sum_grid.playSeconds,60);
  assert.throws(()=>applyEditableRuleSettings(defaults,old),/版本已更新/);
});

test('v42 stored grid settings upgrade to five fixed maps while keeping the timer and enabled flag', () => {
  const saved={rulesVersion:'1.0.28',games:{zero_sum_grid:{rounds:10,difficultyBands:[{}],enabled:false,playSeconds:80}}};
  const upgraded=applySavedRuleSettings(defaults,saved);
  assert.deepEqual(upgraded.games.zero_sum_grid,{...defaults.games.zero_sum_grid,enabled:false});
  const editable=getEditableRuleSettings(upgraded).games.zero_sum_grid;
  assert.deepEqual(editable,{enabled:false});
  assert.throws(()=>applyEditableRuleSettings(defaults,{rulesVersion:defaults.rulesVersion,games:{zero_sum_grid:{rounds:6}}}),/不允許/);
});

test('v45 saved sequence settings cannot reinstate the 18-second answer window or repeated counts',()=>{
  const old={rulesVersion:'1.0.30',games:{memory_sequence:{enabled:false,rounds:10,answerSeconds:18,
    numberCountByRound:[4,4,5,5,6,6,7,7,8,8],memorySecondsByRound:Array(10).fill(4)}}};
  const applied=applySavedRuleSettings(defaults,old).games.memory_sequence;
  assert.equal(applied.enabled,false);
  assert.deepEqual(applied.memorySecondsByRound,defaults.games.memory_sequence.memorySecondsByRound);
  assert.deepEqual(applied.numberCountByRound,[4,5,6,7,8,9,10,11,12,13]);assert.equal(applied.answerSeconds,24);
  assert.deepEqual(applied.answerSecondsByRound,defaults.games.memory_sequence.answerSecondsByRound);
});
