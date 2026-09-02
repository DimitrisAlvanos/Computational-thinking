import { useEffect, useRef, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import {
  DndContext,
  DragOverlay,
  useDraggable,
  useDroppable,
  pointerWithin,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";

const AI_HINT_URL = import.meta.env.VITE_AI_HINT_URL || "http://localhost:5000/api/ai/hint";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MAX_RUNTIME_STEPS = 500;

const DIRS = [
  { name: "north", dx: 0, dy: -1, symbol: "⬆️" },
  { name: "east", dx: 1, dy: 0, symbol: "➡️" },
  { name: "south", dx: 0, dy: 1, symbol: "⬇️" },
  { name: "west", dx: -1, dy: 0, symbol: "⬅️" },
];

const DIRECTION_INDEX = {
  north: 0,
  east: 1,
  south: 2,
  west: 3,
};

const makeMazeMap = (rows, cols, pathCells, goal) => {
  const map = Array.from({ length: rows }, () => Array(cols).fill(1));

  pathCells.forEach(([x, y]) => {
    if (map[y]?.[x] !== undefined) map[y][x] = 0;
  });

  if (map[goal.y]?.[goal.x] !== undefined) map[goal.y][goal.x] = 2;
  return map;
};

// The levels follow the same educational progression as classic Blockly-style mazes,
// but the layouts are original to Logic Builders.
const DEFAULT_LEVELS = {
  1: {
    title: "Level 1 - Move Forward",
    goalText: "Reach the flag using Move Forward.",
    start: { x: 1, y: 3 },
    startDirection: "east",
    goal: { x: 5, y: 3 },
    map: makeMazeMap(7, 7, [[1, 3], [2, 3], [3, 3], [4, 3], [5, 3]], { x: 5, y: 3 }),
  },
  2: {
    title: "Level 2 - Learn to Turn",
    goalText: "Use Move Forward and turns to reach the flag.",
    start: { x: 1, y: 1 },
    startDirection: "east",
    goal: { x: 5, y: 4 },
    map: makeMazeMap(
      7,
      7,
      [[1, 1], [2, 1], [3, 1], [4, 1], [4, 2], [4, 3], [4, 4], [5, 4]],
      { x: 5, y: 4 }
    ),
  },
  3: {
    title: "Level 3 - Repeat Until Goal",
    goalText: "Solve the long corridor with only 2 source blocks.",
    start: { x: 1, y: 3 },
    startDirection: "east",
    goal: { x: 5, y: 3 },
    map: makeMazeMap(7, 7, [[1, 3], [2, 3], [3, 3], [4, 3], [5, 3]], { x: 5, y: 3 }),
  },
  4: {
    title: "Level 4 - Repeating Pattern",
    goalText: "Find the repeating movement pattern.",
    start: { x: 1, y: 1 },
    startDirection: "east",
    goal: { x: 4, y: 4 },
    map: makeMazeMap(
      7,
      7,
      [[1, 1], [2, 1], [2, 2], [3, 2], [3, 3], [4, 3], [4, 4]],
      { x: 4, y: 4 }
    ),
  },
  5: {
    title: "Level 5 - Loop and Turn",
    goalText: "Use Repeat Until Goal to avoid repeating the same commands.",
    start: { x: 1, y: 1 },
    startDirection: "east",
    goal: { x: 1, y: 2 },
    map: makeMazeMap(
      7,
      7,
      [[1, 1], [2, 1], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3], [1, 2]],
      { x: 1, y: 2 }
    ),
  },
  6: {
    title: "Level 6 - If Path",
    goalText: "Check whether there is a path on the left before turning.",
    start: { x: 1, y: 5 },
    startDirection: "east",
    goal: { x: 2, y: 1 },
    map: makeMazeMap(
      7,
      7,
      [
        [1, 5], [2, 5], [3, 5], [4, 5], [5, 5],
        [5, 4], [5, 3], [5, 2], [5, 1], [4, 1], [3, 1], [2, 1],
      ],
      { x: 2, y: 1 }
    ),
  },
  7: {
    title: "Level 7 - Choose a Path Direction",
    goalText: "Use If Path with ahead, left or right.",
    start: { x: 1, y: 1 },
    startDirection: "east",
    goal: { x: 3, y: 5 },
    map: makeMazeMap(
      7,
      7,
      [
        [1, 1], [2, 1], [3, 1], [4, 1], [5, 1],
        [5, 2], [5, 3], [5, 4], [5, 5], [4, 5], [3, 5],
      ],
      { x: 3, y: 5 }
    ),
  },
  8: {
    title: "Level 8 - Multiple Conditions",
    goalText: "Combine path checks inside Repeat Until Goal.",
    start: { x: 1, y: 5 },
    startDirection: "east",
    goal: { x: 1, y: 3 },
    map: makeMazeMap(
      7,
      7,
      [
        [1, 5], [2, 5], [3, 5], [4, 5], [5, 5],
        [5, 4], [5, 3], [5, 2], [5, 1],
        [4, 1], [3, 1], [2, 1], [1, 1], [1, 2], [1, 3],
      ],
      { x: 1, y: 3 }
    ),
  },
  9: {
    title: "Level 9 - If / Else",
    goalText: "Move when the path is clear; otherwise turn.",
    start: { x: 1, y: 5 },
    startDirection: "east",
    goal: { x: 1, y: 3 },
    map: makeMazeMap(
      7,
      7,
      [
        [1, 5], [2, 5], [3, 5], [4, 5], [5, 5],
        [5, 4], [5, 3], [5, 2], [5, 1],
        [4, 1], [3, 1], [2, 1], [1, 1], [1, 2], [1, 3],
      ],
      { x: 1, y: 3 }
    ),
  },
  10: {
    title: "Level 10 - Wall Follower",
    goalText: "Final challenge: combine Repeat Until Goal, If Path and If / Else.",
    start: { x: 1, y: 5 },
    startDirection: "east",
    goal: { x: 5, y: 1 },
    map: makeMazeMap(
      7,
      7,
      [
        [1, 5], [2, 5], [3, 5], [3, 4], [3, 3], [4, 3], [5, 3], [5, 2], [5, 1],
        [2, 4], [2, 3], [1, 3], [5, 4], [5, 5],
      ],
      { x: 5, y: 1 }
    ),
  },
};

// Source-block targets for the new scoring model.
const DEFAULT_OPTIMAL_BLOCKS = {
  1: 4,
  2: 9,
  3: 2,
  4: 5,
  5: 4,
  6: 4,
  7: 4,
  8: 5,
  9: 4,
  10: 6,
};

// Inspired by the pedagogical idea of Blockly Games Maze: later levels have a
// small block budget so loops and conditions are necessary.
const DEFAULT_BLOCK_CAPACITY = {
  1: Infinity,
  2: Infinity,
  3: 2,
  4: 5,
  5: 5,
  6: 5,
  7: 5,
  8: 10,
  9: 7,
  10: 10,
};

const BLOCK_EXPLANATIONS = {
  1: {
    key: "maze-forward-turn",
    icon: "🧭",
    title: "Move Forward & Turn",
    text: "Move Forward moves the robot one cell in the direction it is facing. Turn Left and Turn Right change its direction without moving it.",
  },
  3: {
    key: "maze-repeat-until",
    icon: "🔁",
    title: "Repeat Until Goal",
    text: "Repeat Until Goal keeps running the blocks inside it until the robot reaches the flag. It lets a short program perform many moves.",
  },
  6: {
    key: "maze-if-path",
    icon: "❓",
    title: "If Path",
    text: "If Path checks whether there is an open path relative to the robot: ahead, left or right. The blocks inside run only when that condition is true.",
  },
  9: {
    key: "maze-if-else",
    icon: "🔀",
    title: "If / Else",
    text: "If / Else chooses between two branches. If the selected path is open, the IF branch runs; otherwise the ELSE branch runs.",
  },
};


const normalizeCustomMazeAllowedBlocks = (allowed) => {
  if (!Array.isArray(allowed)) {
    return ["moveForward", "turn", "repeatUntilGoal", "ifPath", "ifElse"];
  }

  const normalized = new Set();

  allowed.forEach((type) => {
    // Backward compatibility with an earlier Builder schema.
    if (type === "move") {
      normalized.add("moveForward");
      normalized.add("turn");
      return;
    }
    if (type === "repeat") {
      normalized.add("repeatUntilGoal");
      return;
    }
    if (type === "ifWall") {
      normalized.add("ifPath");
      return;
    }
    if (type === "whileWall") {
      normalized.add("ifElse");
      return;
    }

    normalized.add(type);
  });

  return [...normalized];
};

export default function Maze() {
  const [level, setLevel] = useState(1);
  const [player, setPlayer] = useState({ ...DEFAULT_LEVELS[1].start });
  const [facing, setFacing] = useState(DIRECTION_INDEX[DEFAULT_LEVELS[1].startDirection]);
  const [program, setProgram] = useState([]);
  const [message, setMessage] = useState("");
  const [blockIntro, setBlockIntro] = useState([]);
  const [aiHint, setAiHint] = useState("");
  const [hintLoading, setHintLoading] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [activeDrag, setActiveDrag] = useState(null);
  const stopRequestedRef = useRef(false);

  const [customMazeLevels, setCustomMazeLevels] = useState(null);
  const [customOptimalBlocks, setCustomOptimalBlocks] = useState(null);
  const [mazeTitle, setMazeTitle] = useState("Logic Builder Maze");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const taskId = new URLSearchParams(window.location.search).get("taskId");
  const [authUserId, setAuthUserId] = useState("");
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setAuthUserId(user?.uid || "");
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  const progressStorageKey = authUserId
    ? `logicbuilders:v2:maze:${authUserId}:${taskId || "default"}:unlocked`
    : "";

  const hintStorageKey = authUserId
    ? `logicbuilders:v1:ai-hints:maze:${authUserId}:${taskId || "default"}`
    : "";


  useEffect(() => {
    if (!authReady || !authUserId || !hintStorageKey) return;

    const saved = Number(localStorage.getItem(hintStorageKey));
    const safeCount = Number.isFinite(saved)
      ? Math.max(0, Math.min(saved, 3))
      : 0;

    setHintsUsed(safeCount);
  }, [authReady, authUserId, hintStorageKey]);

  const [unlockedLevel, setUnlockedLevel] = useState(1);

  useEffect(() => {
    const loadCustomMaze = async () => {
      if (!taskId) return;

      const taskSnap = await getDoc(doc(db, "tasks", taskId));
      if (!taskSnap.exists()) return;

      const taskData = taskSnap.data();
      if (taskData.activityType !== "custom-maze" || !taskData.customGameId) return;

      const gameSnap = await getDoc(doc(db, "customGames", taskData.customGameId));
      if (!gameSnap.exists()) return;

      const game = gameSnap.data();
      const loadedLevels = {};
      const customRows = game.rows || 5;
      const customCols = game.cols || 5;

      for (let levelNumber = 1; levelNumber <= 10; levelNumber++) {
        const raw = game.mazeLevels?.[levelNumber] || game.mazeLevels?.[String(levelNumber)];
        if (!raw?.cells) continue;

        const map = [];
        for (let r = 0; r < customRows; r++) {
          map.push(raw.cells.slice(r * customCols, r * customCols + customCols));
        }

        let goal = null;
        for (let y = 0; y < map.length; y++) {
          for (let x = 0; x < map[y].length; x++) {
            if (map[y][x] === 2) goal = { x, y };
          }
        }

        loadedLevels[levelNumber] = {
          title: `${game.title || "Custom Maze Game"} - Level ${levelNumber}`,
          goalText: "Reach the flag using the available programming blocks.",
          map,
          start: raw.start || game.start || { x: 0, y: 0 },
          startDirection: raw.startDirection || game.startDirection || "east",
          allowedBlocks: normalizeCustomMazeAllowedBlocks(raw.allowedBlocks),
          goal,
        };
      }

      if (Object.keys(loadedLevels).length > 0) {
        setCustomMazeLevels(loadedLevels);
        setCustomOptimalBlocks(game.optimalBlocks || null);
        setMazeTitle(game.title || "Custom Maze Game");
        setLevel(1);
      }
    };

    loadCustomMaze();
  }, [taskId]);

  const activeMazeLevels = customMazeLevels || DEFAULT_LEVELS;
  const activeOptimalBlocks = customOptimalBlocks || DEFAULT_OPTIMAL_BLOCKS;
  const currentLevel = activeMazeLevels[level] || activeMazeLevels[1];
  const mazeMap = currentLevel.map;
  const mazeRows = mazeMap.length;
  const mazeCols = mazeMap[0].length;
  const isCustomMaze = Boolean(customMazeLevels);
  const blockCapacity = isCustomMaze ? Infinity : DEFAULT_BLOCK_CAPACITY[level];
  const blocksUsed = countSourceBlocks(program);

  useEffect(() => {
    let cancelled = false;

    const loadUnlockedProgress = async () => {
      if (!authReady || !authUserId || !progressStorageKey) return;

      const saved = Number(localStorage.getItem(progressStorageKey));
      let unlocked = Number.isFinite(saved) && saved >= 1 ? Math.min(saved, 10) : 1;
      const user = auth.currentUser;
      const availableLevels = Object.keys(activeMazeLevels).map(Number).filter(Number.isFinite);
      const maxLevel = availableLevels.length ? Math.max(...availableLevels) : 10;

      if (user && taskId) {
        try {
          const snapshot = await getDocs(
            query(collection(db, "progress"), where("studentId", "==", user.uid))
          );
          const completed = new Set();
          snapshot.forEach((item) => {
            const data = item.data();
            if (data.taskId === taskId && data.status === "completed") {
              const completedLevel = Number(data.level);
              if (Number.isFinite(completedLevel)) completed.add(completedLevel);
            }
          });
          let consecutive = 0;
          while (completed.has(consecutive + 1)) consecutive += 1;
          unlocked = Math.max(unlocked, Math.min(consecutive + 1, maxLevel));
        } catch (error) {
          console.warn("Could not restore Maze level progress from Firestore:", error);
        }
      }

      if (!cancelled) {
        setUnlockedLevel(unlocked);
        setLevel(unlocked);
        localStorage.setItem(progressStorageKey, String(unlocked));
      }
    };

    loadUnlockedProgress();
    return () => { cancelled = true; };
  }, [authReady, authUserId, progressStorageKey, taskId, customMazeLevels]);

  const unlockNextLevel = (completedLevel) => {
    setUnlockedLevel((prev) => {
      const availableLevels = Object.keys(activeMazeLevels).map(Number).filter(Number.isFinite);
      const maxLevel = availableLevels.length ? Math.max(...availableLevels) : 10;
      const next = Math.min(Math.max(prev, Number(completedLevel) + 1), maxLevel);
      if (progressStorageKey) localStorage.setItem(progressStorageKey, String(next));
      return next;
    });
  };

  useEffect(() => {
    resetLevelState(currentLevel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, customMazeLevels]);

  useEffect(() => {
    if (isCustomMaze) return;

    const newlyAvailable = Object.entries(BLOCK_EXPLANATIONS)
      .filter(([firstLevel]) => level >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }))
      .filter((explanation) => localStorage.getItem(`maze-block-explanation-${explanation.key}`) !== "yes");

    if (newlyAvailable.length > 0) setBlockIntro(newlyAvailable);
  }, [level, isCustomMaze]);

  const closeBlockIntro = () => {
    blockIntro.forEach((explanation) => {
      localStorage.setItem(`maze-block-explanation-${explanation.key}`, "yes");
    });
    setBlockIntro([]);
  };

  const showBlockExplanationsAgain = () => {
    Object.values(BLOCK_EXPLANATIONS).forEach((item) => {
      localStorage.removeItem(`maze-block-explanation-${item.key}`);
    });

    const available = Object.entries(BLOCK_EXPLANATIONS)
      .filter(([firstLevel]) => level >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }));

    setBlockIntro(available);
  };

  const getPaletteBlocks = () => {
    const moveBlocks = [
      { type: "moveForward", label: "Move Forward", symbol: "⬆️" },
      { type: "turn", label: "Turn Left", symbol: "↩️", turn: "left" },
      { type: "turn", label: "Turn Right", symbol: "↪️", turn: "right" },
    ];

    const repeatBlock = {
      type: "repeatUntilGoal",
      label: "Repeat Until Goal",
      symbol: "🔁",
      body: [],
    };

    const genericIfPathBlock = {
      type: "ifPath",
      label: "If Path",
      symbol: "❓",
      condition: "ahead",
      body: [],
    };

    const ifElseBlock = {
      type: "ifElse",
      label: "If / Else",
      symbol: "🔀",
      condition: "ahead",
      thenBody: [],
      elseBody: [],
    };

    if (isCustomMaze) {
      const allowed = normalizeCustomMazeAllowedBlocks(currentLevel.allowedBlocks);
      return [...moveBlocks, repeatBlock, genericIfPathBlock, ifElseBlock].filter(
        (block) => allowed.includes(block.type)
      );
    }

    const blocks = [...moveBlocks];

    if (level >= 3) {
      blocks.push(repeatBlock);
    }

    if (level === 6) {
      blocks.push({
        ...genericIfPathBlock,
        label: "If Path Left",
        condition: "left",
        conditionLocked: true,
      });
    } else if (level >= 7) {
      blocks.push(genericIfPathBlock);
    }

    if (level >= 9) {
      blocks.push(ifElseBlock);
    }

    return blocks;
  };

  const makeBlock = (block) => ({
    ...block,
    id: crypto.randomUUID(),
    body: block.type === "repeatUntilGoal" || block.type === "ifPath" ? [] : undefined,
    thenBody: block.type === "ifElse" ? [] : undefined,
    elseBody: block.type === "ifElse" ? [] : undefined,
  });

  const isSingleBodyContainer = (block) =>
    block.type === "repeatUntilGoal" || block.type === "ifPath";

  const findBlockById = (blocks, blockId) => {
    for (const block of blocks) {
      if (block.id === blockId) return block;

      if (isSingleBodyContainer(block)) {
        const found = findBlockById(block.body || [], blockId);
        if (found) return found;
      }

      if (block.type === "ifElse") {
        const foundThen = findBlockById(block.thenBody || [], blockId);
        if (foundThen) return foundThen;
        const foundElse = findBlockById(block.elseBody || [], blockId);
        if (foundElse) return foundElse;
      }
    }
    return null;
  };

  const findBlockLocation = (blocks, blockId, containerId = "program-root") => {
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index];
      if (block.id === blockId) return { containerId, index };

      if (isSingleBodyContainer(block)) {
        const found = findBlockLocation(block.body || [], blockId, block.id);
        if (found) return found;
      }

      if (block.type === "ifElse") {
        const foundThen = findBlockLocation(block.thenBody || [], blockId, `${block.id}:then`);
        if (foundThen) return foundThen;
        const foundElse = findBlockLocation(block.elseBody || [], blockId, `${block.id}:else`);
        if (foundElse) return foundElse;
      }
    }
    return null;
  };

  const removeBlockById = (blocks, blockId) =>
    blocks
      .filter((block) => block.id !== blockId)
      .map((block) => {
        if (isSingleBodyContainer(block)) {
          return { ...block, body: removeBlockById(block.body || [], blockId) };
        }

        if (block.type === "ifElse") {
          return {
            ...block,
            thenBody: removeBlockById(block.thenBody || [], blockId),
            elseBody: removeBlockById(block.elseBody || [], blockId),
          };
        }

        return block;
      });

  const insertBlockInContainer = (blocks, containerId, newBlock, insertIndex = null) => {
    if (containerId === "program-root") {
      const copy = [...blocks];
      const safeIndex = insertIndex === null ? copy.length : Math.max(0, Math.min(insertIndex, copy.length));
      copy.splice(safeIndex, 0, newBlock);
      return copy;
    }

    return blocks.map((block) => {
      if (isSingleBodyContainer(block)) {
        if (block.id === containerId) {
          const body = [...(block.body || [])];
          const safeIndex = insertIndex === null ? body.length : Math.max(0, Math.min(insertIndex, body.length));
          body.splice(safeIndex, 0, newBlock);
          return { ...block, body };
        }

        return {
          ...block,
          body: insertBlockInContainer(block.body || [], containerId, newBlock, insertIndex),
        };
      }

      if (block.type === "ifElse") {
        if (containerId === `${block.id}:then`) {
          const thenBody = [...(block.thenBody || [])];
          const safeIndex = insertIndex === null ? thenBody.length : Math.max(0, Math.min(insertIndex, thenBody.length));
          thenBody.splice(safeIndex, 0, newBlock);
          return { ...block, thenBody };
        }

        if (containerId === `${block.id}:else`) {
          const elseBody = [...(block.elseBody || [])];
          const safeIndex = insertIndex === null ? elseBody.length : Math.max(0, Math.min(insertIndex, elseBody.length));
          elseBody.splice(safeIndex, 0, newBlock);
          return { ...block, elseBody };
        }

        return {
          ...block,
          thenBody: insertBlockInContainer(block.thenBody || [], containerId, newBlock, insertIndex),
          elseBody: insertBlockInContainer(block.elseBody || [], containerId, newBlock, insertIndex),
        };
      }

      return block;
    });
  };

  const moveBlockBeforeTarget = (blocks, draggedBlockId, targetBlockId) => {
    if (draggedBlockId === targetBlockId) return blocks;
    const draggedBlock = findBlockById(blocks, draggedBlockId);
    if (!draggedBlock) return blocks;

    const withoutDragged = removeBlockById(blocks, draggedBlockId);
    const targetLocation = findBlockLocation(withoutDragged, targetBlockId);
    if (!targetLocation) return blocks;

    return insertBlockInContainer(
      withoutDragged,
      targetLocation.containerId,
      draggedBlock,
      targetLocation.index
    );
  };

  const moveBlockToContainerEnd = (blocks, draggedBlockId, containerId) => {
    const draggedBlock = findBlockById(blocks, draggedBlockId);
    if (!draggedBlock) return blocks;

    if (
      containerId === draggedBlockId ||
      containerId === `${draggedBlockId}:then` ||
      containerId === `${draggedBlockId}:else`
    ) {
      return blocks;
    }

    const withoutDragged = removeBlockById(blocks, draggedBlockId);
    return insertBlockInContainer(withoutDragged, containerId, draggedBlock);
  };

  const updateBlockById = (blocks, blockId, updater) =>
    blocks.map((block) => {
      if (block.id === blockId) return updater(block);

      if (isSingleBodyContainer(block)) {
        return { ...block, body: updateBlockById(block.body || [], blockId, updater) };
      }

      if (block.type === "ifElse") {
        return {
          ...block,
          thenBody: updateBlockById(block.thenBody || [], blockId, updater),
          elseBody: updateBlockById(block.elseBody || [], blockId, updater),
        };
      }

      return block;
    });

  const updateTurnDirection = (blocks, blockId, value) =>
    updateBlockById(blocks, blockId, (block) => ({
      ...block,
      turn: value,
      label: value === "left" ? "Turn Left" : "Turn Right",
      symbol: value === "left" ? "↩️" : "↪️",
    }));

  const updatePathCondition = (blocks, blockId, value) =>
    updateBlockById(blocks, blockId, (block) => ({ ...block, condition: value }));

  const handleDragStart = (event) => setActiveDrag(event.active.data.current);

  const canAcceptProgram = (candidate) => {
    if (!Number.isFinite(blockCapacity)) return true;
    return countSourceBlocks(candidate) <= blockCapacity;
  };

  const rejectCapacity = () => {
    setMessage(`⚠️ This level allows only ${blockCapacity} source blocks. Use loops or conditions to make the program shorter.`);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDrag(null);

    if (running) return;

    const draggedBlock = active.data.current;
    if (!draggedBlock) return;

    if (draggedBlock.from === "program") {
      if (!over || over.id === "trash-zone") {
        setProgram(removeBlockById(program, draggedBlock.blockId));
        setMessage("🗑 Block removed.");
        return;
      }

      if (over.data.current?.type === "program-block") {
        setProgram(moveBlockBeforeTarget(program, draggedBlock.blockId, over.data.current.blockId));
        setMessage("");
        return;
      }

      if (over.data.current?.containerId) {
        setProgram(moveBlockToContainerEnd(program, draggedBlock.blockId, over.data.current.containerId));
        setMessage("");
      }
      return;
    }

    if (!over || over.id === "trash-zone") return;

    let candidate = program;
    const newBlock = makeBlock(draggedBlock);

    if (over.data.current?.type === "program-block") {
      const targetLocation = findBlockLocation(program, over.data.current.blockId);
      if (!targetLocation) return;
      candidate = insertBlockInContainer(
        program,
        targetLocation.containerId,
        newBlock,
        targetLocation.index
      );
    } else {
      const containerId = over.data.current?.containerId || over.id;
      candidate = insertBlockInContainer(program, containerId, newBlock);
    }

    if (!canAcceptProgram(candidate)) {
      rejectCapacity();
      return;
    }

    setProgram(candidate);
    setMessage("");
  };

  function resetLevelState(levelData) {
    if (!levelData) return;
    stopRequestedRef.current = false;
    setProgram([]);
    setPlayer({ ...levelData.start });
    setFacing(DIRECTION_INDEX[levelData.startDirection] ?? 1);
    setMessage(`🎯 ${levelData.goalText || "Reach the flag."}`);
    setAiHint("");
    setHintLoading(false);
    setRunning(false);
  }

  const changeLevel = (newLevel) => {
    if (running) return;
    if (Number(newLevel) > unlockedLevel) {
      setMessage("🔒 Complete the previous level first.");
      return;
    }
    setLevel(newLevel);
  };

  const resetProgram = () => {
    const wasRunning = running;
    stopRequestedRef.current = wasRunning;
    setProgram([]);
    setPlayer({ ...currentLevel.start });
    setFacing(DIRECTION_INDEX[currentLevel.startDirection] ?? 1);
    setMessage(`🎯 ${currentLevel.goalText || "Reach the flag."}`);
    setAiHint("");
    setRunning(false);

    if (!wasRunning) stopRequestedRef.current = false;
  };

  const isWallOrOut = (position) => {
    if (
      position.y < 0 ||
      position.y >= mazeMap.length ||
      position.x < 0 ||
      position.x >= mazeMap[0].length
    ) {
      return true;
    }
    return mazeMap[position.y][position.x] === 1;
  };

  const getRelativeDirectionIndex = (directionIndex, relative) => {
    if (relative === "left") return (directionIndex + 3) % 4;
    if (relative === "right") return (directionIndex + 1) % 4;
    return directionIndex;
  };

  const isPathOpen = (position, directionIndex, relative) => {
    const checkDirection = getRelativeDirectionIndex(directionIndex, relative);
    const dir = DIRS[checkDirection];
    return !isWallOrOut({ x: position.x + dir.dx, y: position.y + dir.dy });
  };

  const calculateScore = (sourceBlocks) => {
    const optimal = Number(activeOptimalBlocks?.[level] || activeOptimalBlocks?.[String(level)] || 10);
    const penalty = Math.max(sourceBlocks - optimal, 0) * 5;
    return Math.max(100 - penalty, 50);
  };

  const runProgram = async () => {
    if (running) return;
    if (program.length === 0) {
      setMessage("⚠️ Drag some blocks first!");
      return;
    }

    const sourceBlocks = countSourceBlocks(program);
    if (Number.isFinite(blockCapacity) && sourceBlocks > blockCapacity) {
      rejectCapacity();
      return;
    }

    stopRequestedRef.current = false;
    setRunning(true);
    setMessage("▶️ Running program...");

    let current = { ...currentLevel.start };
    let currentFacing = DIRECTION_INDEX[currentLevel.startDirection] ?? 1;
    let executedCommands = 0;
    let runtimeSteps = 0;

    setPlayer(current);
    setFacing(currentFacing);

    const atGoal = () => mazeMap[current.y]?.[current.x] === 2;

    const fail = async (text) => {
      setMessage(text);
      await saveProgress("failed", 0, executedCommands, sourceBlocks);
      setRunning(false);
      return "failed";
    };

    const checkRuntimeLimit = async () => {
      runtimeSteps += 1;
      if (runtimeSteps <= MAX_RUNTIME_STEPS) return false;
      await fail("❌ Program stopped: too many execution steps. Check your loop.");
      return true;
    };

    const executeBlocks = async (blocks) => {
      for (const cmd of blocks) {
        if (stopRequestedRef.current) return "stopped";
        if (await checkRuntimeLimit()) return "failed";

        await wait(360);
        if (stopRequestedRef.current) return "stopped";
        executedCommands += 1;

        if (cmd.type === "repeatUntilGoal") {
          if (!cmd.body?.length) return await fail("⚠️ Repeat Until Goal is empty.");

          let loopSafety = 0;
          while (!atGoal()) {
            if (stopRequestedRef.current) return "stopped";
            loopSafety += 1;
            if (loopSafety > 100) return await fail("❌ Repeat Until Goal stopped: possible infinite loop.");

            const result = await executeBlocks(cmd.body || []);
            if (result === "success" || result === "failed" || result === "stopped") return result;
          }
          continue;
        }

        if (cmd.type === "ifPath") {
          const open = isPathOpen(current, currentFacing, cmd.condition || "ahead");
          setMessage(`❓ Path ${cmd.condition || "ahead"}: ${open ? "OPEN" : "BLOCKED"}`);

          if (open) {
            const result = await executeBlocks(cmd.body || []);
            if (result === "success" || result === "failed" || result === "stopped") return result;
          }
          continue;
        }

        if (cmd.type === "ifElse") {
          const open = isPathOpen(current, currentFacing, cmd.condition || "ahead");
          setMessage(`🔀 Path ${cmd.condition || "ahead"}: ${open ? "IF" : "ELSE"} branch`);
          const branch = open ? cmd.thenBody : cmd.elseBody;
          const result = await executeBlocks(branch || []);
          if (result === "success" || result === "failed" || result === "stopped") return result;
          continue;
        }

        if (cmd.type === "turn") {
          currentFacing = cmd.turn === "left"
            ? (currentFacing + 3) % 4
            : (currentFacing + 1) % 4;
          setFacing(currentFacing);
          setMessage(`${cmd.turn === "left" ? "↩️" : "↪️"} Turning ${cmd.turn}...`);
          continue;
        }

        if (cmd.type === "moveForward") {
          const dir = DIRS[currentFacing];
          const next = { x: current.x + dir.dx, y: current.y + dir.dy };

          if (isWallOrOut(next)) {
            return await fail("❌ The robot hit a wall!");
          }

          current = next;
          setPlayer(current);
          setMessage(`${dir.symbol} Moving forward...`);

          if (atGoal()) {
            const score = calculateScore(sourceBlocks);
            unlockNextLevel(level);
            setMessage(`🎉 Success! Level ${level} completed! Score: ${score}`);
            await saveProgress("completed", score, executedCommands, sourceBlocks);
            setRunning(false);
            return "success";
          }
        }
      }

      return "continue";
    };

    if (atGoal()) {
      const score = calculateScore(sourceBlocks);
      unlockNextLevel(level);
      await saveProgress("completed", score, executedCommands, sourceBlocks);
      setMessage(`🎉 Success! Level ${level} completed! Score: ${score}`);
      setRunning(false);
      return;
    }

    const result = await executeBlocks(program);

    if (result === "success" || result === "failed") return;
    if (result === "stopped") {
      setRunning(false);
      return;
    }

    setMessage("⚠️ Program finished, but you did not reach the flag.");
    await saveProgress("failed", 0, executedCommands, sourceBlocks);
    setRunning(false);
  };

  const getAIHint = async () => {
    if (running || hintLoading) return;

    if (program.length === 0) {
      setAiHint("Βάλε πρώτα μερικά blocks στο πρόγραμμα και μετά ζήτα hint.");
      return;
    }

    if (hintsUsed >= 3) {
      setAiHint("Έχεις χρησιμοποιήσει όλα τα διαθέσιμα AI hints για αυτό το level.");
      return;
    }

    try {
      setHintLoading(true);
      setAiHint("");

      const response = await fetch(AI_HINT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          game: "maze",
          level,
          title: mazeTitle || "Maze Game",
          hintNumber: hintsUsed + 1,
          previousHint: aiHint || "",
          blocks: program,
          blocksUsed: countSourceBlocks(program),
          optimalBlocks: Number(activeOptimalBlocks?.[level] || activeOptimalBlocks?.[String(level)] || 10),
          currentPosition: player,
          collected: 0,
          target: currentLevel.goal,
          lastMessage: message,
          mapInfo: {
            rows: mazeRows,
            cols: mazeCols,
            player,
            facing: DIRS[facing].name,
            goal: currentLevel.goal,
            goalText: currentLevel.goalText,
            map: mazeMap,
            blockCapacity: Number.isFinite(blockCapacity) ? blockCapacity : null,
            availableBlocks: getPaletteBlocks().map((block) => block.type),
          },
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setAiHint(data.error || "Δεν μπόρεσα να πάρω AI hint τώρα.");
        return;
      }

      setAiHint(data.hint || "Δεν μπόρεσα να βγάλω hint τώρα.");
      setHintsUsed((prev) => {
        const next = Math.min(prev + 1, 3);
        if (hintStorageKey) {
          localStorage.setItem(hintStorageKey, String(next));
        }
        return next;
      });
    } catch (error) {
      console.error("AI hint error:", error);
      setAiHint("Δεν μπόρεσα να συνδεθώ με το AI server. Τρέξε πρώτα npm run server.");
    } finally {
      setHintLoading(false);
    }
  };

  const saveProgress = async (status, score, executedCommands, sourceBlocks) => {
    const user = auth.currentUser;
    if (!user || !taskId) return;

    const userSnap = await getDoc(doc(db, "users", user.uid));
    const taskSnap = await getDoc(doc(db, "tasks", taskId));

    await addDoc(collection(db, "progress"), {
      studentId: user.uid,
      studentName: userSnap.exists() ? userSnap.data().name : "",
      taskId,
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Maze Game",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      activityType: isCustomMaze ? "custom-maze" : "maze",
      status,
      score,
      level,
      commandsUsed: sourceBlocks,
      sourceBlocks,
      expandedCommandsUsed: executedCommands,
      executedCommands,
      hintsUsed,
      completedAt: Date.now(),
    });
  };

  const directionSymbol = DIRS[facing]?.symbol || "➡️";

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <style>{`.maze-page {
  min-height: 100vh;
  padding: 34px;
  color: #172033;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background:
    radial-gradient(circle at 15% 0%, rgba(37, 99, 235, 0.13), transparent 28%),
    radial-gradient(circle at 92% 8%, rgba(124, 58, 237, 0.10), transparent 24%),
    linear-gradient(180deg, #f8fbff 0%, #eef3f9 100%);
}

.maze-page *,
.maze-page *::before,
.maze-page *::after {
  box-sizing: border-box;
}

.maze-header {
  max-width: 1180px;
  margin: 0 auto 28px;
  padding: 26px 28px 24px;
  text-align: center;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid rgba(203, 213, 225, 0.75);
  border-radius: 26px;
  box-shadow: 0 18px 55px rgba(15, 23, 42, 0.08);
  backdrop-filter: blur(14px);
}

.maze-header::before {
  content: "LOGIC BUILDERS • MAZE";
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 7px 11px;
  margin-bottom: 8px;
  border-radius: 999px;
  background: #eaf1ff;
  color: #3159c7;
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.11em;
}

.maze-header h1 {
  margin: 5px 0 6px;
  font-size: clamp(28px, 4vw, 42px);
  line-height: 1.05;
  letter-spacing: -0.035em;
  color: #101828;
}

.maze-header > p {
  max-width: 760px;
  margin: 0 auto;
  color: #667085;
  font-size: 15px;
  line-height: 1.6;
}

.level-buttons {
  display: flex;
  justify-content: center;
  gap: 8px;
  margin-top: 20px;
  flex-wrap: wrap;
}

.level-btn {
  min-width: 86px;
  padding: 10px 14px;
  border: 1px solid #d7e0eb;
  border-radius: 12px;
  background: #f8fafc;
  color: #344054;
  cursor: pointer;
  font-size: 13px;
  font-weight: 800;
  box-shadow: 0 3px 8px rgba(15, 23, 42, 0.04);
  transition: transform 150ms ease, box-shadow 150ms ease, border-color 150ms ease, background 150ms ease;
}

.level-btn:not(:disabled):hover {
  transform: translateY(-2px);
  border-color: #9db7ff;
  background: #ffffff;
  box-shadow: 0 8px 18px rgba(37, 99, 235, 0.10);
}

.level-btn:disabled {
  background: #f1f5f9;
  color: #98a2b3;
  border-color: #e2e8f0;
  box-shadow: none;
}

.active-level,
.active-level:disabled {
  color: #ffffff;
  border-color: #3159c7;
  background: linear-gradient(135deg, #3569e8, #2755c7);
  box-shadow: 0 8px 20px rgba(37, 99, 235, 0.24);
}

.maze-layout {
  max-width: 1480px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(520px, 1fr) 300px 390px;
  gap: 22px;
  align-items: flex-start;
}

.maze-board,
.blocks-panel {
  position: relative;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid #dfe7f0;
  border-radius: 24px;
  box-shadow: 0 16px 44px rgba(15, 23, 42, 0.08);
}

.maze-board {
  padding: 28px;
}

.blocks-panel {
  padding: 22px;
}

.maze-board::before,
.blocks-panel::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: linear-gradient(90deg, #3159c7, #7c3aed);
  opacity: 0.95;
}

.palette-panel::before {
  background: linear-gradient(90deg, #2563eb, #0ea5e9);
}

.program-panel::before {
  background: linear-gradient(90deg, #7c3aed, #ec4899);
}

.maze-board h2,
.blocks-panel h2 {
  margin: 0 0 8px;
  color: #101828;
  letter-spacing: -0.025em;
}

.maze-board h2 {
  text-align: center;
  font-size: 25px;
}

.blocks-panel h2 {
  font-size: 20px;
}

#maze {
  position: relative;
  display: grid;
  justify-content: center;
  gap: 5px;
  width: fit-content;
  margin: 22px auto 4px;
  padding: 18px;
  border: 1px solid #c9d5e2;
  border-radius: 22px;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.05), transparent 55%),
    #263446;
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.07),
    inset 0 12px 24px rgba(255, 255, 255, 0.035),
    0 18px 34px rgba(15, 23, 42, 0.16);
}

.cell {
  position: relative;
  isolation: isolate;
  width: 60px;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border: 1px solid #c7d1dc;
  border-radius: 10px;
  background:
    linear-gradient(145deg, rgba(255,255,255,.95), rgba(224,231,239,.94)),
    #e9eef4;
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.95),
    inset 0 -2px 0 rgba(148,163,184,.18),
    0 2px 4px rgba(15,23,42,.08);
  transition: transform 180ms ease, box-shadow 180ms ease, filter 180ms ease;
}

.cell:not(.wall)::before {
  content: "";
  position: absolute;
  inset: 8px;
  z-index: -1;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.12);
  background: linear-gradient(135deg, rgba(255,255,255,.4), rgba(148,163,184,.04));
}

.wall {
  border-color: #243244;
  background:
    linear-gradient(90deg, transparent 48%, rgba(255,255,255,.07) 49%, rgba(255,255,255,.07) 51%, transparent 52%),
    linear-gradient(0deg, transparent 48%, rgba(255,255,255,.07) 49%, rgba(255,255,255,.07) 51%, transparent 52%),
    linear-gradient(145deg, #334155, #172033);
  background-size: 28px 28px, 28px 28px, auto;
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.10),
    inset 0 -4px 8px rgba(0,0,0,.20),
    0 3px 5px rgba(15,23,42,.16);
}

.wall::after {
  content: "";
  position: absolute;
  inset: 5px;
  border-radius: 7px;
  border: 1px solid rgba(255,255,255,.06);
  pointer-events: none;
}

.goal {
  border-color: #f2ba4b;
  background:
    radial-gradient(circle at 50% 45%, rgba(255,255,255,.95) 0 14%, transparent 15%),
    linear-gradient(145deg, #fff3bd, #f6c453);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.85),
    0 0 0 4px rgba(245, 158, 11, 0.10),
    0 8px 18px rgba(245, 158, 11, 0.22);
  animation: goalPulse 2.2s ease-in-out infinite;
}

.player {
  z-index: 2;
  border-color: #78b9ff;
  background: linear-gradient(145deg, #e8f4ff, #b9ddff);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.9),
    0 0 0 4px rgba(37,99,235,.12),
    0 10px 20px rgba(37,99,235,.20);
  transform: scale(1.035);
}

.goal.player {
  background: linear-gradient(145deg, #e8f4ff, #ffe9a7);
}

@keyframes goalPulse {
  0%, 100% { box-shadow: inset 0 1px 0 rgba(255,255,255,.85), 0 0 0 3px rgba(245,158,11,.08), 0 8px 18px rgba(245,158,11,.18); }
  50% { box-shadow: inset 0 1px 0 rgba(255,255,255,.85), 0 0 0 7px rgba(245,158,11,.13), 0 10px 24px rgba(245,158,11,.28); }
}

.message {
  min-height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 20px 0 0;
  padding: 12px 16px;
  text-align: center;
  border: 1px solid #dbe3ec;
  border-radius: 14px;
  background: #f8fafc;
  color: #475467;
  font-size: 15px;
  font-weight: 750;
  line-height: 1.45;
}

.small-help {
  margin: -3px 0 16px;
  color: #7a8699;
  font-size: 13px;
  line-height: 1.45;
}

.drag-block-list {
  display: grid;
  gap: 11px;
}

.drag-block {
  width: 100%;
  min-height: 48px;
  padding: 12px 14px;
  border: 1px solid rgba(255,255,255,.18);
  border-radius: 13px;
  background: linear-gradient(135deg, #3772f0, #2857c7);
  color: white;
  cursor: grab;
  font-size: 14px;
  font-weight: 800;
  text-align: left;
  box-shadow: 0 5px 0 #1e48a9, 0 9px 18px rgba(37,99,235,.14);
  touch-action: none;
  transition: transform 140ms ease, box-shadow 140ms ease, filter 140ms ease;
}

.drag-block:hover {
  transform: translateY(-2px);
  filter: brightness(1.04);
}

.drag-block:active {
  cursor: grabbing;
  transform: translateY(2px);
  box-shadow: 0 2px 0 #1e48a9;
}

.repeat-drag-block {
  background: linear-gradient(135deg, #fb923c, #ea580c);
  box-shadow: 0 5px 0 #b94408, 0 9px 18px rgba(234,88,12,.14);
}

.if-drag-block {
  background: linear-gradient(135deg, #8b5cf6, #6d28d9);
  box-shadow: 0 5px 0 #5421ac, 0 9px 18px rgba(109,40,217,.14);
}

.program-drop-zone {
  min-height: 430px;
  padding: 15px;
  margin-bottom: 18px;
  border: 2px dashed #cad5e2;
  border-radius: 17px;
  background:
    linear-gradient(rgba(255,255,255,.76), rgba(255,255,255,.76)),
    repeating-linear-gradient(0deg, transparent 0 28px, #e5eaf1 29px 30px);
  transition: background 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
}

.drop-active {
  border-color: #5275df;
  background: #eef4ff;
  box-shadow: inset 0 0 0 3px rgba(49,89,199,.08);
}

.empty-program,
.empty-repeat {
  margin: 16px 0;
  color: #98a2b3;
  text-align: center;
  font-size: 13px;
  font-weight: 750;
}

.program-normal-block {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 10px 12px;
  margin-bottom: 10px;
  border: 1px solid #bad0fb;
  border-left: 5px solid #3b6fe5;
  border-radius: 11px;
  background: linear-gradient(135deg, #eef5ff, #dce9ff);
  color: #244aa5;
  font-size: 14px;
  font-weight: 800;
  box-shadow: 0 4px 10px rgba(37,99,235,.08);
}

.if-program-block {
  border-color: #d8c4ff;
  background: linear-gradient(135deg, #f5f1ff, #ece5ff);
  color: #6331b5;
}

.program-repeat-block {
  padding: 12px;
  margin-bottom: 12px;
  border: 1px solid #fed7aa;
  border-left: 6px solid #f07a24;
  border-radius: 14px;
  background: linear-gradient(135deg, #fffaf4, #fff1df);
  box-shadow: 0 5px 14px rgba(249,115,22,.08);
}

.program-repeat-block.if-program-block {
  border-color: #dac8ff;
  border-left-color: #7c3aed;
  background: linear-gradient(135deg, #fbf9ff, #f1ebff);
}

.program-repeat-header {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 10px;
  color: #9a4a11;
  font-size: 13px;
  font-weight: 900;
}

.if-program-block .program-repeat-header {
  color: #6331b5;
}

.repeat-drop-zone {
  min-height: 68px;
  padding: 11px;
  margin-left: 10px;
  border: 2px dashed #fac48d;
  border-radius: 11px;
  background: rgba(255,255,255,.84);
}

.if-program-block .repeat-drop-zone {
  border-color: #ccb5f5;
}

.repeat-input-inline {
  min-width: 74px;
  max-width: 110px;
  margin: 0 5px;
  padding: 6px 7px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #ffffff;
  color: #344054;
  font-weight: 800;
  text-align: center;
  outline: none;
}

.repeat-input-inline:focus {
  border-color: #6687e8;
  box-shadow: 0 0 0 3px rgba(49,89,199,.10);
}

.actions {
  display: flex;
  gap: 9px;
  margin-bottom: 18px;
}

.actions button {
  min-height: 44px;
  transition: transform 140ms ease, box-shadow 140ms ease, opacity 140ms ease;
}

.actions button:not(:disabled):hover {
  transform: translateY(-1px);
}

.actions button:disabled {
  opacity: .55;
  cursor: not-allowed;
}

.run-btn,
.clear-btn {
  flex: 1;
  padding: 11px 12px;
  border: none;
  border-radius: 11px;
  color: white;
  cursor: pointer;
  font-weight: 850;
}

.run-btn {
  background: linear-gradient(135deg, #20ad62, #11824a);
  box-shadow: 0 7px 16px rgba(22,163,74,.18);
}

.clear-btn {
  background: linear-gradient(135deg, #ef5a5a, #cf3333);
  box-shadow: 0 7px 16px rgba(220,38,38,.16);
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 5px;
  color: #3159c7;
  font-size: 14px;
  font-weight: 800;
  text-decoration: none;
}

.back-link::before {
  content: "←";
}

.back-link:hover {
  text-decoration: underline;
}

.drag-preview {
  position: fixed;
  left: 20px;
  bottom: 20px;
  z-index: 9999;
  padding: 12px 16px;
  border: 1px solid rgba(255,255,255,.14);
  border-radius: 13px;
  background: rgba(17,24,39,.94);
  color: white;
  font-weight: 800;
  box-shadow: 0 16px 35px rgba(15,23,42,.28);
  pointer-events: none;
}

@media (max-width: 1280px) {
  .maze-layout {
    grid-template-columns: minmax(500px, 1fr) 300px;
  }

  .program-panel {
    grid-column: 1 / -1;
  }

  .program-drop-zone {
    min-height: 280px;
  }
}

@media (max-width: 900px) {
  .maze-page {
    padding: 18px;
  }

  .maze-header {
    padding: 22px 16px;
    border-radius: 20px;
  }

  .maze-layout {
    grid-template-columns: 1fr;
  }

  .program-panel {
    grid-column: auto;
  }

  .maze-board,
  .blocks-panel {
    padding: 20px;
    border-radius: 20px;
  }

  #maze {
    max-width: 100%;
    overflow-x: auto;
    justify-content: start;
  }
}

@media (max-width: 560px) {
  .maze-page {
    padding: 12px;
  }

  .maze-header h1 {
    font-size: 28px;
  }

  .level-btn {
    min-width: 72px;
    padding: 9px 10px;
  }

  .actions {
    flex-direction: column;
  }
}


/* ---------------------------------------------------------
   Shared Logic Builders page layout
   Keep the enhanced Maze board + block styling above, but
   use the same overall page structure as the other games.
---------------------------------------------------------- */
.maze-page {
  min-height: 100vh;
  background: #f3f6fb;
  color: #1f2937;
  padding: 28px;
  font-family: Arial, sans-serif;
}

.maze-header {
  max-width: none;
  margin: 0 0 20px;
  padding: 0;
  text-align: center;
  background: transparent;
  border: none;
  border-radius: 0;
  box-shadow: none;
  backdrop-filter: none;
}

.maze-header::before {
  content: none;
  display: none;
}

.maze-header h1 {
  margin: 0 0 8px;
  font-size: 2em;
  line-height: normal;
  letter-spacing: normal;
  color: #1f2937;
}

.maze-header > p {
  max-width: none;
  margin: 0 0 12px;
  color: #1f2937;
  font-size: 1em;
  line-height: normal;
}

.level-buttons {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
  margin: 0 0 22px;
}

.level-btn {
  min-width: 0;
  padding: 10px 14px;
  border: none;
  border-radius: 999px;
  background: #dbeafe;
  color: #1e40af;
  cursor: pointer;
  font-size: 14px;
  font-weight: bold;
  box-shadow: none;
  transition: none;
}

.level-btn:not(:disabled):hover {
  transform: none;
  border-color: transparent;
  background: #dbeafe;
  box-shadow: none;
}

.level-btn:disabled {
  background: #e5e7eb;
  color: #6b7280;
  cursor: not-allowed;
  opacity: 1;
}

.active-level,
.active-level:disabled {
  background: #2563eb;
  color: white;
  border-color: transparent;
  box-shadow: none;
}

.maze-layout {
  max-width: none;
  margin: 0;
  display: grid;
  grid-template-columns: minmax(520px, 1fr) 300px 390px;
  gap: 22px;
  align-items: flex-start;
}

.maze-board,
.blocks-panel {
  background: white;
  border: none;
  border-radius: 18px;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.08);
}

.maze-board {
  padding: 22px;
  overflow-x: auto;
}

.blocks-panel {
  padding: 22px;
}

.maze-board::before,
.blocks-panel::before {
  content: none;
  display: none;
}

.maze-board h2 {
  margin-top: 0;
  text-align: left;
  font-size: 1.5em;
  letter-spacing: normal;
}

.blocks-panel h2 {
  margin-top: 0;
  font-size: 1.5em;
  letter-spacing: normal;
}

.small-help {
  color: #6b7280;
  margin-top: -8px;
  font-size: inherit;
}

.message {
  min-height: 0;
  display: block;
  margin-top: 18px;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  color: #1f2937;
  text-align: center;
  font-size: 18px;
  font-weight: bold;
}

.back-link {
  color: #2563eb;
  font-weight: bold;
}

.back-link::before {
  content: none;
}

@media (max-width: 1200px) {
  .maze-layout {
    grid-template-columns: 1fr;
  }

  .program-panel {
    grid-column: auto;
  }

  .program-drop-zone {
    min-height: 260px;
  }
}

@media (max-width: 700px) {
  .maze-page {
    padding: 16px;
  }

  .maze-board,
  .blocks-panel {
    padding: 18px;
  }
}

`}</style>
      <div className="maze-page">
        <div className="maze-header">
          <h1>{mazeTitle}</h1>
          <p>Program the robot using forward movement, turns, loops and path conditions.</p>

          {!isCustomMaze && (
            <button
              type="button"
              onClick={showBlockExplanationsAgain}
              disabled={running}
              style={{
                border: "none",
                borderRadius: "999px",
                padding: "9px 13px",
                background: "#eef2ff",
                color: "#3730a3",
                fontWeight: "bold",
                cursor: "pointer",
              }}
            >
              Show block explanations again
            </button>
          )}
        </div>

        <div className="level-buttons">
          {Object.keys(activeMazeLevels).map((l) => {
            const levelNumber = Number(l);
            const locked = levelNumber > unlockedLevel;
            return (
              <button
                key={l}
                className={level === levelNumber ? "level-btn active-level" : "level-btn"}
                onClick={() => changeLevel(levelNumber)}
                disabled={running || locked}
              >
                {locked ? "🔒" : "⭐"} {levelNumber}
              </button>
            );
          })}
        </div>

        <div className="maze-layout drag-layout">
          <div className="maze-board">
            <h2>{currentLevel.title || `Level ${level}`}</h2>
            <p style={{ marginTop: "-4px", color: "#475569", fontWeight: 600 }}>
              {currentLevel.goalText}
            </p>

            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: "10px",
                flexWrap: "wrap",
                marginBottom: "14px",
              }}
            >
              <span style={hudBadgeStyle}>🧭 Facing: {DIRS[facing]?.name}</span>
              <span style={hudBadgeStyle}>
                🧩 Blocks: {blocksUsed}{Number.isFinite(blockCapacity) ? ` / ${blockCapacity}` : " / ∞"}
              </span>
            </div>

            <div
              id="maze"
              style={{
                gridTemplateColumns: `repeat(${mazeCols}, 60px)`,
                gridTemplateRows: `repeat(${mazeRows}, 60px)`,
              }}
            >
              {mazeMap.map((row, y) =>
                row.map((cell, x) => {
                  const hasPlayer = player.x === x && player.y === y;
                  let className = "cell";
                  if (cell === 1) className += " wall";
                  if (cell === 2) className += " goal";
                  if (hasPlayer) className += " player";

                  return (
                    <div key={`${x}-${y}`} className={className}>
                      {cell === 2 && <span style={goalMarkerStyle}>🏁</span>}
                      {hasPlayer && (
                        <span
                          title={`Facing ${DIRS[facing]?.name}`}
                          style={playerDirectionStyle}
                        >
                          🤖<span style={{ fontSize: "13px" }}>{directionSymbol}</span>
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <p className="message">{message}</p>
          </div>

          <div className="blocks-panel palette-panel">
            <h2>Block Palette</h2>
            <p className="small-help">Drag blocks into your program.</p>

            <div className="drag-block-list">
              {getPaletteBlocks().map((block, index) => (
                <DraggablePaletteBlock
                  key={`${block.type}-${block.label}-${index}`}
                  id={`palette-${block.type}-${index}`}
                  block={block}
                />
              ))}
            </div>
          </div>

          <div className="blocks-panel program-panel">
            <h2>My Program</h2>

            <DroppableProgramArea id="program-root">
              {program.length === 0 ? (
                <p className="empty-program">Drop blocks here.</p>
              ) : (
                program.map((block) => (
                  <ProgramBlock
                    key={block.id}
                    block={block}
                    level={level}
                    isCustomMaze={isCustomMaze}
                    setProgram={setProgram}
                    updateTurnDirection={updateTurnDirection}
                    updatePathCondition={updatePathCondition}
                  />
                ))
              )}
            </DroppableProgramArea>

            <TrashZone />

            <div className="actions">
              <button className="run-btn" onClick={runProgram} disabled={running}>
                ▶ Run
              </button>

              <button className="clear-btn" onClick={resetProgram}>
                {running ? "⛔ Stop / Reset" : "↺ Reset"}
              </button>

              <button
                onClick={getAIHint}
                disabled={running || hintLoading || hintsUsed >= 3}
                style={{
                  flex: 1,
                  background: "#7c3aed",
                  color: "white",
                  border: "none",
                  padding: "12px",
                  borderRadius: "12px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                {hintLoading ? "Thinking..." : hintsUsed >= 3 ? "🤖 AI Hints Used (3/3)" : `🤖 AI Hint (${hintsUsed}/3)`}
              </button>
            </div>

            {aiHint && (
              <div
                style={{
                  marginTop: "-6px",
                  marginBottom: "18px",
                  padding: "13px",
                  borderRadius: "14px",
                  background: "#f5f3ff",
                  border: "1px solid #c4b5fd",
                  color: "#4c1d95",
                }}
              >
                <strong>🤖 AI Hint</strong>
                <p style={{ margin: "6px 0 0", lineHeight: 1.45 }}>{aiHint}</p>
              </div>
            )}

            <a className="back-link" href="/student-tasks">Back to Activities</a>
          </div>
        </div>
      </div>

      {blockIntro.length > 0 && (
        <div style={modalBackdropStyle}>
          <div style={modalStyle}>
            <button type="button" onClick={closeBlockIntro} style={modalCloseStyle}>×</button>
            <div style={modalLabelStyle}>BLOCK EXPLANATIONS</div>

            {blockIntro.map((explanation) => (
              <div key={explanation.key} style={modalItemStyle}>
                <div style={{ fontSize: "34px", marginBottom: "6px" }}>{explanation.icon}</div>
                <h2 style={{ margin: "0 0 8px", fontSize: "24px" }}>{explanation.title}</h2>
                <p style={{ margin: 0, color: "#374151", lineHeight: 1.55 }}>{explanation.text}</p>
              </div>
            ))}

            <button type="button" onClick={closeBlockIntro} style={modalButtonStyle}>Got it</button>
          </div>
        </div>
      )}

      <DragOverlay>
        {activeDrag ? (
          <div className="drag-preview">
            {activeDrag.symbol || "⬚"} {activeDrag.label || activeDrag.type}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function countSourceBlocks(blocks) {
  let total = 0;

  for (const block of blocks || []) {
    total += 1;

    if (block.type === "repeatUntilGoal" || block.type === "ifPath") {
      total += countSourceBlocks(block.body || []);
    }

    if (block.type === "ifElse") {
      total += countSourceBlocks(block.thenBody || []);
      total += countSourceBlocks(block.elseBody || []);
    }
  }

  return total;
}

function DraggablePaletteBlock({ id, block }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id,
    data: { ...block, from: "palette" },
  });

  const style = { opacity: isDragging ? 0.35 : 1 };

  const className =
    block.type === "repeatUntilGoal"
      ? "drag-block repeat-drag-block"
      : block.type === "ifPath" || block.type === "ifElse"
      ? "drag-block if-drag-block"
      : "drag-block";

  return (
    <button
      ref={setNodeRef}
      style={style}
      className={className}
      {...listeners}
      {...attributes}
    >
      {block.symbol} {block.label}
    </button>
  );
}

function DroppableProgramArea({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: { containerId: id },
  });

  return (
    <div
      ref={setNodeRef}
      className={isOver ? "program-drop-zone drop-active" : "program-drop-zone"}
    >
      {children}
    </div>
  );
}

function TrashZone() {
  const { setNodeRef, isOver } = useDroppable({ id: "trash-zone" });

  return (
    <div
      ref={setNodeRef}
      style={{
        marginTop: "-8px",
        marginBottom: "18px",
        padding: "13px",
        borderRadius: "14px",
        border: "2px dashed rgba(239,68,68,.55)",
        background: isOver ? "#fecaca" : "#fee2e2",
        color: "#991b1b",
        textAlign: "center",
        fontWeight: "bold",
        fontSize: "14px",
      }}
    >
      🗑 Drag a program block here, or drag it outside the program, to remove it.
    </div>
  );
}

function ProgramBlock({
  block,
  level,
  isCustomMaze,
  setProgram,
  updateTurnDirection,
  updatePathCondition,
}) {
  const commonProps = {
    level,
    isCustomMaze,
    setProgram,
    updateTurnDirection,
    updatePathCondition,
  };

  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging } = useDraggable({
    id: `program-${block.id}`,
    data: { ...block, from: "program", blockId: block.id },
  });

  const { setNodeRef: setDroppableRef, isOver } = useDroppable({
    id: `program-drop-${block.id}`,
    data: { type: "program-block", blockId: block.id },
  });

  const setBlockRefs = (node) => {
    setDraggableRef(node);
    setDroppableRef(node);
  };

  const dragStyle = {
    opacity: isDragging ? 0.35 : 1,
    outline: isOver ? "2px solid #2563eb" : "none",
    boxShadow: isOver ? "0 0 0 4px rgba(37,99,235,.15)" : undefined,
  };

  const dragHandle = (
    <span
      style={dragHandleStyle}
      {...listeners}
      {...attributes}
      title="Drag block"
    >
      ☰
    </span>
  );

  if (block.type === "repeatUntilGoal") {
    return (
      <div ref={setBlockRefs} className="program-repeat-block" style={dragStyle}>
        <div className="program-repeat-header">
          {dragHandle} 🔁 Repeat until 🏁
        </div>

        <BlockBodyDropZone id={block.id}>
          {block.body?.length ? (
            block.body.map((child) => (
              <ProgramBlock key={child.id} block={child} {...commonProps} />
            ))
          ) : (
            <p className="empty-repeat">Drop blocks inside Repeat Until Goal.</p>
          )}
        </BlockBodyDropZone>
      </div>
    );
  }

  if (block.type === "ifPath") {
    const locked = block.conditionLocked || (level === 6 && !isCustomMaze);

    return (
      <div ref={setBlockRefs} className="program-repeat-block if-program-block" style={dragStyle}>
        <div className="program-repeat-header">
          {dragHandle} ❓ IF path
          <select
            value={block.condition || "ahead"}
            disabled={locked}
            onChange={(e) =>
              setProgram((prev) => updatePathCondition(prev, block.id, e.target.value))
            }
            className="repeat-input-inline"
          >
            {locked ? (
              <option value="left">left</option>
            ) : (
              <>
                <option value="ahead">ahead</option>
                <option value="left">left</option>
                <option value="right">right</option>
              </>
            )}
          </select>
          DO:
        </div>

        <BlockBodyDropZone id={block.id}>
          {block.body?.length ? (
            block.body.map((child) => (
              <ProgramBlock key={child.id} block={child} {...commonProps} />
            ))
          ) : (
            <p className="empty-repeat">Drop IF blocks here.</p>
          )}
        </BlockBodyDropZone>
      </div>
    );
  }

  if (block.type === "ifElse") {
    return (
      <div ref={setBlockRefs} className="program-repeat-block if-program-block" style={dragStyle}>
        <div className="program-repeat-header">
          {dragHandle} 🔀 IF path
          <select
            value={block.condition || "ahead"}
            onChange={(e) =>
              setProgram((prev) => updatePathCondition(prev, block.id, e.target.value))
            }
            className="repeat-input-inline"
          >
            <option value="ahead">ahead</option>
            <option value="left">left</option>
            <option value="right">right</option>
          </select>
        </div>

        <div style={branchLabelStyle}>IF / DO</div>
        <BlockBodyDropZone id={`${block.id}:then`}>
          {block.thenBody?.length ? (
            block.thenBody.map((child) => (
              <ProgramBlock key={child.id} block={child} {...commonProps} />
            ))
          ) : (
            <p className="empty-repeat">Drop IF blocks here.</p>
          )}
        </BlockBodyDropZone>

        <div style={branchLabelStyle}>ELSE</div>
        <BlockBodyDropZone id={`${block.id}:else`}>
          {block.elseBody?.length ? (
            block.elseBody.map((child) => (
              <ProgramBlock key={child.id} block={child} {...commonProps} />
            ))
          ) : (
            <p className="empty-repeat">Drop ELSE blocks here.</p>
          )}
        </BlockBodyDropZone>
      </div>
    );
  }

  if (block.type === "turn") {
    return (
      <div ref={setBlockRefs} className="program-normal-block" style={dragStyle}>
        {dragHandle}
        {block.turn === "left" ? "↩️" : "↪️"} Turn
        <select
          value={block.turn || "left"}
          onChange={(e) =>
            setProgram((prev) => updateTurnDirection(prev, block.id, e.target.value))
          }
          className="repeat-input-inline"
          style={{ marginLeft: "8px" }}
        >
          <option value="left">left</option>
          <option value="right">right</option>
        </select>
      </div>
    );
  }

  return (
    <div ref={setBlockRefs} className="program-normal-block" style={dragStyle}>
      {dragHandle} ⬆️ Move Forward
    </div>
  );
}

function BlockBodyDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: { containerId: id },
  });

  return (
    <div
      ref={setNodeRef}
      className={isOver ? "repeat-drop-zone drop-active" : "repeat-drop-zone"}
    >
      {children}
    </div>
  );
}

const hudBadgeStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: "7px",
  padding: "8px 12px",
  borderRadius: "999px",
  background: "linear-gradient(135deg, #f8fafc, #eef4ff)",
  border: "1px solid #d7e2f2",
  color: "#344054",
  boxShadow: "0 4px 10px rgba(15,23,42,.05)",
  fontWeight: "850",
  fontSize: "12px",
};

const playerDirectionStyle = {
  position: "relative",
  zIndex: 5,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "1px",
  padding: "4px",
  borderRadius: "10px",
  background: "rgba(255,255,255,.62)",
  boxShadow: "0 5px 12px rgba(37,99,235,.16)",
  fontSize: "25px",
  lineHeight: 1,
};

const goalMarkerStyle = {
  position: "absolute",
  zIndex: 3,
  filter: "drop-shadow(0 3px 4px rgba(146,64,14,.25))",
  fontSize: "27px",
};

const branchLabelStyle = {
  fontWeight: "900",
  fontSize: "12px",
  color: "#5b21b6",
  margin: "10px 0 5px 10px",
};

const dragHandleStyle = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: "25px",
  height: "25px",
  marginRight: "8px",
  border: "1px solid rgba(100,116,139,.16)",
  borderRadius: "8px",
  background: "rgba(255,255,255,.64)",
  color: "#667085",
  cursor: "grab",
  userSelect: "none",
  touchAction: "none",
};

const modalBackdropStyle = {
  position: "fixed",
  inset: 0,
  background: "rgba(15, 23, 42, 0.55)",
  zIndex: 9999,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "20px",
};

const modalStyle = {
  width: "min(540px, 100%)",
  maxHeight: "85vh",
  overflowY: "auto",
  background: "white",
  borderRadius: "24px",
  padding: "26px",
  boxShadow: "0 24px 70px rgba(0,0,0,.25)",
  color: "#111827",
  textAlign: "left",
  position: "relative",
};

const modalCloseStyle = {
  position: "absolute",
  right: "16px",
  top: "12px",
  border: "none",
  background: "transparent",
  fontSize: "28px",
  cursor: "pointer",
  color: "#6b7280",
};

const modalLabelStyle = {
  color: "#2563eb",
  fontWeight: "900",
  fontSize: "13px",
  letterSpacing: "1px",
  marginBottom: "14px",
};

const modalItemStyle = {
  padding: "14px 0",
  borderTop: "1px solid #e5e7eb",
};

const modalButtonStyle = {
  marginTop: "20px",
  width: "100%",
  border: "none",
  borderRadius: "14px",
  padding: "13px",
  background: "#2563eb",
  color: "white",
  fontWeight: "bold",
  cursor: "pointer",
};