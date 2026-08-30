/**
 * Counts the blocks the learner actually wrote in the visual program.
 * Nested blocks count once, regardless of how many times a loop executes.
 */
export const countSourceBlocks = (blocks = []) => {
  if (!Array.isArray(blocks)) return 0;

  return blocks.reduce((total, block) => {
    if (!block || typeof block !== "object") return total;

    let count = 1;

    count += countSourceBlocks(block.body || []);
    count += countSourceBlocks(block.thenBody || []);
    count += countSourceBlocks(block.elseBody || []);

    // Shooter's While condition is itself a draggable block (e.g. True),
    // so it is part of the source program and should count once.
    if (block.condition && typeof block.condition === "object") {
      count += 1;
    }

    return total + count;
  }, 0);
};

/**
 * Shared scoring rule for every Logic Builders game.
 * - Failed attempt: 0
 * - Completed at/below the optimal source-block target: 100
 * - Each extra source block: -5 points
 * - A completed solution never receives less than 50
 */
export const calculateEfficiencyScore = ({
  completed,
  sourceBlocks,
  optimalBlocks,
}) => {
  if (!completed) return 0;

  const used = Math.max(Number(sourceBlocks) || 0, 0);
  const optimal = Math.max(Number(optimalBlocks) || 1, 1);
  const extraBlocks = Math.max(used - optimal, 0);

  return Math.max(100 - extraBlocks * 5, 50);
};
