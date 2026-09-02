import { useEffect, useState } from "react";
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

const countMinerSourceBlocks = (blocks = []) => {
  if (!Array.isArray(blocks)) return 0;

  return blocks.reduce((total, block) => {
    if (!block || typeof block !== "object") return total;

    let count = 1;

    if (block.type === "repeat" || block.type === "for") {
      count += countMinerSourceBlocks(block.body || []);
    }

    if (block.type === "ifelse") {
      count += countMinerSourceBlocks(block.thenBody || []);
      count += countMinerSourceBlocks(block.elseBody || []);
    }

    return total + count;
  }, 0);
};

const MINER_BLOCK_TUTORIALS = {
  repeat: {
    firstLevel: 3,
    symbol: "🔁",
    title: "New block: Repeat",
    text: "Το Repeat εκτελεί πολλές φορές τα blocks που βρίσκονται μέσα του. Από εδώ και πέρα οι πίστες είναι σχεδιασμένες ώστε η επανάληψη να δίνει πραγματικά μικρότερο και πιο αποδοτικό πρόγραμμα.",
    example: "Παράδειγμα: Repeat 4 → Move Right + Pick Up συλλέγει μια σειρά από 4 διαμάντια με μόνο 3 source blocks.",
  },
  ifelse: {
    firstLevel: 5,
    symbol: "🔀",
    title: "New blocks: If / Else & Shovel",
    text: "Στα κρυφά τετράγωνα δεν ξέρεις από πριν αν υπάρχει diamond ή gravel. Το If / Else ελέγχει το τωρινό τετράγωνο: αν είναι diamond χρησιμοποιείς Pick Up, αλλιώς χρησιμοποιείς Shovel.",
    example: "Παράδειγμα: If current block is diamond → Pick Up, Else → Shovel.",
  },
  for: {
    firstLevel: 8,
    symbol: "🔂",
    title: "New block: Count With",
    text: "Το Count With δημιουργεί έναν μετρητή που αλλάζει τιμή σε κάθε επανάληψη. Το σημαντικό είναι ότι μπορείς να χρησιμοποιήσεις αυτή την τιμή μέσα σε Repeat, ώστε το πρόγραμμα να κάνει 1, μετά 2, μετά 3 κινήσεις.",
    example: "Count With counter 1→3 + Repeat counter → ο miner κινείται πρώτα 1, μετά 2 και μετά 3 βήματα.",
  },
};

export default function MinerGame() {
  const [level, setLevel] = useState(1);
  const [customLevels, setCustomLevels] = useState(null);
  const [miner, setMiner] = useState({ x: 0, y: 0 });
  const [program, setProgram] = useState([]);
  const [remainingDiamonds, setRemainingDiamonds] = useState({});
  const [remainingGravel, setRemainingGravel] = useState({});
  const [revealedHiddenItems, setRevealedHiddenItems] = useState({});
  const [clearedHiddenItems, setClearedHiddenItems] = useState({});
  const [diggingCell, setDiggingCell] = useState(null);
  const [dustCells, setDustCells] = useState({});
  const [collected, setCollected] = useState(0);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [aiHint, setAiHint] = useState("");
  const [hintLoading, setHintLoading] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [activeDrag, setActiveDrag] = useState(null);
  const [blockIntro, setBlockIntro] = useState([]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 6,
      },
    })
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
    ? `logicbuilders:v2:miner:${authUserId}:${taskId || "default"}:unlocked`
    : "";

  const hintStorageKey = authUserId
    ? `logicbuilders:v1:ai-hints:miner:${authUserId}:${taskId || "default"}`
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

  const levels = {
    1: {
      title: "Level 1 - First Diamond",
      goal: "Learn sequence: move to the diamond and collect it.",
      map: [
        [0, 0, 0],
        [1, 1, 0],
        [1, 1, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: { "2-0": 1 },
      gravel: {},
      hiddenItems: {},
      target: 1,
      optimalBlocks: 3,
    },
    2: {
      title: "Level 2 - Turn the Corner",
      goal: "Plan an ordered sequence using more than one movement direction.",
      map: [
        [0, 0, 0, 0],
        [1, 1, 1, 0],
        [1, 1, 1, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: { "3-0": 1, "3-2": 1 },
      gravel: {},
      hiddenItems: {},
      target: 2,
      optimalBlocks: 7,
    },
    3: {
      title: "Level 3 - Repeat the Mining",
      goal: "Use Repeat to avoid writing Move + Pick Up four times.",
      map: [
        [0, 0, 0, 0, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: { "1-0": 1, "2-0": 1, "3-0": 1, "4-0": 1 },
      gravel: {},
      hiddenItems: {},
      target: 4,
      optimalBlocks: 3,
    },
    4: {
      title: "Level 4 - Two Repeating Tunnels",
      goal: "Break the route into two repeated patterns: across the tunnel, then down.",
      map: [
        [0, 0, 0, 0, 0],
        [1, 1, 1, 1, 0],
        [1, 1, 1, 1, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {
        "1-0": 1,
        "2-0": 1,
        "3-0": 1,
        "4-0": 1,
        "4-1": 1,
        "4-2": 1,
      },
      gravel: {},
      hiddenItems: {},
      target: 6,
      optimalBlocks: 6,
    },
    5: {
      title: "Level 5 - Unknown Materials",
      goal: "Use one If / Else inside Repeat to handle hidden diamonds and gravel correctly.",
      map: [
        [0, 0, 0, 0, 0, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {},
      gravel: {},
      hiddenItems: {
        "1-0": "diamond",
        "2-0": "gravel",
        "3-0": "diamond",
        "4-0": "gravel",
        "5-0": "diamond",
      },
      target: 3,
      optimalBlocks: 5,
    },
    6: {
      title: "Level 6 - Condition Around the Corner",
      goal: "Reuse the same decision pattern in two different directions.",
      map: [
        [0, 0, 0, 0, 0],
        [1, 1, 1, 1, 0],
        [1, 1, 1, 1, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {},
      gravel: {},
      hiddenItems: {
        "1-0": "diamond",
        "2-0": "gravel",
        "3-0": "gravel",
        "4-0": "diamond",
        "4-1": "gravel",
        "4-2": "diamond",
      },
      target: 3,
      optimalBlocks: 10,
    },
    7: {
      title: "Level 7 - Repeating Staircase",
      goal: "Repeat a multi-step pattern: move right, decide, move down, decide.",
      map: [
        [0, 0, 1, 1],
        [1, 0, 0, 1],
        [1, 1, 0, 0],
        [1, 1, 1, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {},
      gravel: {},
      hiddenItems: {
        "1-0": "diamond",
        "1-1": "gravel",
        "2-1": "diamond",
        "2-2": "gravel",
        "3-2": "gravel",
        "3-3": "diamond",
      },
      target: 3,
      optimalBlocks: 9,
    },
    8: {
      title: "Level 8 - Counter Tunnel",
      goal: "Use Count With and the counter variable to move 1, then 2, then 3 spaces.",
      map: [
        [0, 0, 0, 0, 0, 0, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: { "1-0": 1, "3-0": 1, "6-0": 1 },
      gravel: {},
      hiddenItems: {},
      target: 3,
      optimalBlocks: 4,
    },
    9: {
      title: "Level 9 - Counter Decisions",
      goal: "Combine Count With, variable Repeat and If / Else on hidden materials.",
      map: [
        [0, 0, 0, 0, 0, 0, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {},
      gravel: {},
      hiddenItems: {
        "1-0": "diamond",
        "3-0": "gravel",
        "6-0": "diamond",
      },
      target: 2,
      optimalBlocks: 6,
    },
    10: {
      title: "Level 10 - Final Logic Mine",
      goal: "Final challenge: combine a counter, variable Repeat, movement and two If / Else decisions.",
      map: [
        [0, 0, 1, 1, 1, 1, 1],
        [1, 0, 0, 0, 1, 1, 1],
        [1, 1, 1, 0, 0, 0, 0],
        [1, 1, 1, 1, 1, 1, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {},
      gravel: {},
      hiddenItems: {
        "1-0": "diamond",
        "1-1": "gravel",
        "3-1": "gravel",
        "3-2": "diamond",
        "6-2": "gravel",
        "6-3": "diamond",
      },
      target: 3,
      optimalBlocks: 10,
    },
  };

  const currentLevel = customLevels?.[level] || levels[level];
  const isCustomMiner = Boolean(customLevels);

  useEffect(() => {
    let cancelled = false;

    const loadUnlockedProgress = async () => {
      if (!authReady || !authUserId || !progressStorageKey) return;

      const saved = Number(localStorage.getItem(progressStorageKey));
      let unlocked = Number.isFinite(saved) && saved >= 1 ? Math.min(saved, 10) : 1;
      const user = auth.currentUser;
      const availableLevels = Object.keys(customLevels || levels).map(Number).filter(Number.isFinite);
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
          console.warn("Could not restore Miner level progress from Firestore:", error);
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
  }, [authReady, authUserId, progressStorageKey, taskId, customLevels]);

  const unlockNextLevel = (completedLevel) => {
    setUnlockedLevel((prev) => {
      const available = Object.keys(customLevels || levels).map(Number).filter(Number.isFinite);
      const maxLevel = available.length ? Math.max(...available) : 10;
      const next = Math.min(Math.max(prev, Number(completedLevel) + 1), maxLevel);
      if (progressStorageKey) localStorage.setItem(progressStorageKey, String(next));
      return next;
    });
  };

  const directionOptions = {
    up: { label: "Up", dx: 0, dy: -1, symbol: "⬆️" },
    down: { label: "Down", dx: 0, dy: 1, symbol: "⬇️" },
    left: { label: "Left", dx: -1, dy: 0, symbol: "⬅️" },
    right: { label: "Right", dx: 1, dy: 0, symbol: "➡️" },
  };

  const allPaletteBlocks = [
    { type: "move", label: "Move", direction: "right", symbol: "➡️" },
    { type: "pickup", label: "Pick Up", symbol: "⛏️" },
    { type: "shovel", label: "Shovel", symbol: "🪏" },
    { type: "repeat", label: "Repeat", symbol: "🔁", times: 2, timesMode: "number", timesVar: "counter", body: [] },
    {
      type: "ifelse",
      label: "If / Else",
      symbol: "🔀",
      condition: "diamond",
      thenBody: [],
      elseBody: [],
    },
    { type: "for", label: "Count With", symbol: "🔂", varName: "counter", start: 1, end: 3, step: 1, body: [] },
  ];

  const paletteBlocks = isCustomMiner
    ? allPaletteBlocks.filter((block) =>
        (currentLevel.allowedBlocks || ["move", "pickup", "shovel", "repeat", "ifelse", "for"]).includes(block.type)
      )
    : allPaletteBlocks.filter((block) => {
        if (block.type === "repeat" && level < MINER_BLOCK_TUTORIALS.repeat.firstLevel) return false;
        if (["shovel", "ifelse"].includes(block.type) && level < MINER_BLOCK_TUTORIALS.ifelse.firstLevel) return false;
        if (block.type === "for" && level < MINER_BLOCK_TUTORIALS.for.firstLevel) return false;
        return true;
      });

  useEffect(() => {
    const loadCustomGame = async () => {
      if (!taskId) {
        resetLevel(levels[1]);
        return;
      }

      const taskSnap = await getDoc(doc(db, "tasks", taskId));
      if (!taskSnap.exists()) {
        resetLevel(levels[1]);
        return;
      }

      const taskData = taskSnap.data();
      if (!taskData.customGameId) {
        resetLevel(levels[1]);
        return;
      }

      const gameSnap = await getDoc(doc(db, "customGames", taskData.customGameId));
      if (!gameSnap.exists()) {
        resetLevel(levels[1]);
        return;
      }

      const game = gameSnap.data();
      const loadedCustomLevels = {};

      const buildMap = (raw, size) => {
        const map = [];
        const walls = raw.walls || [];

        for (let y = 0; y < size; y++) {
          const row = [];
          for (let x = 0; x < size; x++) {
            const key = `${x}-${y}`;
            row.push(walls.includes(key) ? 1 : 0);
          }
          map.push(row);
        }

        return map;
      };

      if (game.minerLevels) {
        for (let levelNumber = 1; levelNumber <= 10; levelNumber++) {
          const raw =
            game.minerLevels[levelNumber] ||
            game.minerLevels[String(levelNumber)];

          if (!raw) continue;

          const size = Number(raw.gridSize || game.gridSize || 6);
          loadedCustomLevels[levelNumber] = {
            title: `${game.title || "Custom Miner Game"} - Level ${levelNumber}`,
            goal: "Collect all target diamonds using the blocks selected by your teacher.",
            map: buildMap(raw, size),
            start: raw.start || { x: 0, y: 0 },
            diamonds: raw.diamonds || {},
            gravel: raw.gravel || {},
            hiddenItems: raw.hiddenItems || {},
            target: Number(raw.target || 0),
            optimalBlocks: Number(
              raw.optimalBlocks ||
              game.optimalBlocks?.[levelNumber] ||
              game.optimalBlocks?.[String(levelNumber)] ||
              8
            ),
            allowedBlocks: Array.isArray(raw.allowedBlocks)
              ? raw.allowedBlocks
              : ["move", "pickup", "shovel", "repeat", "ifelse", "for"],
          };
        }
      } else {
        // Backward compatibility with old single-level custom Miner games.
        const size = Number(game.gridSize || 6);
        loadedCustomLevels[1] = {
          title: game.title || "Custom Miner Game",
          goal: "Collect all target diamonds using the available programming blocks.",
          map: buildMap(game, size),
          start: game.start || { x: 0, y: 0 },
          diamonds: game.diamonds || {},
          gravel: game.gravel || {},
          hiddenItems: game.hiddenItems || {},
          target: Number(game.target || 0),
          optimalBlocks: Number(game.optimalBlocks || 12),
          allowedBlocks: Array.isArray(game.allowedBlocks)
            ? game.allowedBlocks
            : ["move", "pickup", "shovel", "repeat", "ifelse", "for"],
        };
      }

      if (Object.keys(loadedCustomLevels).length > 0) {
        setCustomLevels(loadedCustomLevels);
        setLevel(Number(Object.keys(loadedCustomLevels)[0]));
        resetLevel(loadedCustomLevels[Number(Object.keys(loadedCustomLevels)[0])]);
      }
    };

    loadCustomGame();
  }, [taskId]);

  useEffect(() => {
    if (isCustomMiner) return;

    const newlyAvailableTutorials = Object.entries(MINER_BLOCK_TUTORIALS)
      .filter(([, tutorial]) => level >= tutorial.firstLevel)
      .filter(([type]) => localStorage.getItem(`miner-block-tutorial-${type}`) !== "seen")
      .map(([type, tutorial]) => ({ type, ...tutorial }));

    if (newlyAvailableTutorials.length > 0) {
      setBlockIntro(newlyAvailableTutorials);
    }
  }, [level, isCustomMiner]);

  const closeBlockIntro = () => {
    blockIntro.forEach((intro) => {
      localStorage.setItem(`miner-block-tutorial-${intro.type}`, "seen");
    });
    setBlockIntro([]);
  };

  const resetBlockTutorials = () => {
    Object.keys(MINER_BLOCK_TUTORIALS).forEach((type) => {
      localStorage.removeItem(`miner-block-tutorial-${type}`);
    });
    const availableTutorials = Object.entries(MINER_BLOCK_TUTORIALS)
      .filter(([, tutorial]) => level >= tutorial.firstLevel)
      .map(([type, tutorial]) => ({ type, ...tutorial }));
    setBlockIntro(availableTutorials);
  };

  const resetLevel = (levelData) => {
    setMiner(levelData.start);
    setRemainingDiamonds({ ...levelData.diamonds });
    setRemainingGravel({ ...(levelData.gravel || {}) });
    setRevealedHiddenItems({});
    setClearedHiddenItems({});
    setDiggingCell(null);
    setDustCells({});
    setCollected(0);
    setProgram([]);
    setMessage("");
    setAiHint("");
    setHintLoading(false);
  };

  const changeLevel = (newLevel) => {
    if (running) return;
    if (Number(newLevel) > unlockedLevel) {
      setMessage("🔒 Complete the previous level first.");
      return;
    }

    const nextLevel = customLevels?.[newLevel] || levels[newLevel];
    if (!nextLevel) return;

    setLevel(newLevel);
    resetLevel(nextLevel);
  };

  const makeBlock = (block) => ({
    ...block,
    id: crypto.randomUUID(),
    body: block.type === "repeat" || block.type === "for" ? [] : undefined,
    thenBody: block.type === "ifelse" ? [] : undefined,
    elseBody: block.type === "ifelse" ? [] : undefined,
  });

  const addBlockToContainer = (blocks, containerId, newBlock) => {
    if (containerId === "program-root") return [...blocks, newBlock];

    return blocks.map((block) => {
      if (block.type === "repeat" || block.type === "for") {
        if (block.id === containerId) return { ...block, body: [...(block.body || []), newBlock] };
        return { ...block, body: addBlockToContainer(block.body || [], containerId, newBlock) };
      }

      if (block.type === "ifelse") {
        if (containerId === `${block.id}:then`) return { ...block, thenBody: [...block.thenBody, newBlock] };
        if (containerId === `${block.id}:else`) return { ...block, elseBody: [...block.elseBody, newBlock] };
        return {
          ...block,
          thenBody: addBlockToContainer(block.thenBody, containerId, newBlock),
          elseBody: addBlockToContainer(block.elseBody, containerId, newBlock),
        };
      }

      return block;
    });
  };

  const updateBlockById = (blocks, blockId, updater) => {
    return blocks.map((block) => {
      if (block.id === blockId) return updater(block);
      if (block.type === "repeat" || block.type === "for") return { ...block, body: updateBlockById(block.body || [], blockId, updater) };
      if (block.type === "ifelse") {
        return {
          ...block,
          thenBody: updateBlockById(block.thenBody, blockId, updater),
          elseBody: updateBlockById(block.elseBody, blockId, updater),
        };
      }
      return block;
    });
  };

  const removeBlockById = (blocks, blockId) => {
    return blocks
      .filter((block) => block.id !== blockId)
      .map((block) => {
        if (block.type === "repeat" || block.type === "for") {
          return { ...block, body: removeBlockById(block.body || [], blockId) };
        }

        if (block.type === "ifelse") {
          return {
            ...block,
            thenBody: removeBlockById(block.thenBody || [], blockId),
            elseBody: removeBlockById(block.elseBody || [], blockId),
          };
        }

        return block;
      });
  };

  const findBlockById = (blocks, blockId) => {
    for (const block of blocks) {
      if (block.id === blockId) return block;

      if (block.type === "repeat" || block.type === "for") {
        const found = findBlockById(block.body || [], blockId);
        if (found) return found;
      }

      if (block.type === "ifelse") {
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

      if (block.id === blockId) {
        return { containerId, index };
      }

      if (block.type === "repeat" || block.type === "for") {
        const found = findBlockLocation(block.body || [], blockId, block.id);
        if (found) return found;
      }

      if (block.type === "ifelse") {
        const foundThen = findBlockLocation(block.thenBody || [], blockId, `${block.id}:then`);
        if (foundThen) return foundThen;

        const foundElse = findBlockLocation(block.elseBody || [], blockId, `${block.id}:else`);
        if (foundElse) return foundElse;
      }
    }

    return null;
  };

  const insertBlockInContainer = (blocks, containerId, newBlock, insertIndex = null) => {
    if (containerId === "program-root") {
      const copy = [...blocks];
      const safeIndex = insertIndex === null ? copy.length : Math.max(0, Math.min(insertIndex, copy.length));
      copy.splice(safeIndex, 0, newBlock);
      return copy;
    }

    return blocks.map((block) => {
      if (block.type === "repeat" || block.type === "for") {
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

      if (block.type === "ifelse") {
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

    return insertBlockInContainer(withoutDragged, targetLocation.containerId, draggedBlock, targetLocation.index);
  };

  const moveBlockToContainerEnd = (blocks, draggedBlockId, containerId) => {
    const draggedBlock = findBlockById(blocks, draggedBlockId);
    if (!draggedBlock) return blocks;

    if (containerId === draggedBlockId || containerId.startsWith(`${draggedBlockId}:`)) {
      return blocks;
    }

    const withoutDragged = removeBlockById(blocks, draggedBlockId);
    return insertBlockInContainer(withoutDragged, containerId, draggedBlock);
  };

  const updateRepeatTimes = (blocks, blockId, value) => {
    return updateBlockById(blocks, blockId, (block) => ({ ...block, times: Math.max(Number(value), 1), timesMode: "number" }));
  };

  const updateRepeatMode = (blocks, blockId, value) => {
    return updateBlockById(blocks, blockId, (block) => ({ ...block, timesMode: value }));
  };

  const updateRepeatVar = (blocks, blockId, value) => {
    return updateBlockById(blocks, blockId, (block) => ({ ...block, timesVar: value }));
  };

  const updateMoveDirection = (blocks, blockId, value) => {
    return updateBlockById(blocks, blockId, (block) => ({
      ...block,
      direction: value,
      symbol: directionOptions[value].symbol,
    }));
  };

  const updateIfElseCondition = (blocks, blockId, value) => {
    return updateBlockById(blocks, blockId, (block) => ({ ...block, condition: value }));
  };

  const updateForBlock = (blocks, blockId, field, value) => {
    return updateBlockById(blocks, blockId, (block) => ({
      ...block,
      [field]: field === "varName" ? value : Number(value),
    }));
  };

  const handleDragStart = (event) => setActiveDrag(event.active.data.current);

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDrag(null);

    const draggedBlock = active.data.current;
    if (!draggedBlock) return;

    if (draggedBlock.from === "program") {
      if (!over || over.id === "trash-zone") {
        setProgram((prev) => removeBlockById(prev, draggedBlock.blockId));
        setMessage("🗑 Block removed.");
        return;
      }

      if (over.data.current?.type === "program-block") {
        setProgram((prev) => moveBlockBeforeTarget(prev, draggedBlock.blockId, over.data.current.blockId));
        setMessage("");
        return;
      }

      if (over.data.current?.containerId) {
        setProgram((prev) => moveBlockToContainerEnd(prev, draggedBlock.blockId, over.data.current.containerId));
        setMessage("");
      }

      return;
    }

    if (!over || over.id === "trash-zone") return;

    if (over.data.current?.type === "program-block") {
      setProgram((prev) => {
        const targetLocation = findBlockLocation(prev, over.data.current.blockId);
        if (!targetLocation) return prev;
        return insertBlockInContainer(prev, targetLocation.containerId, makeBlock(draggedBlock), targetLocation.index);
      });
      setMessage("");
      return;
    }

    setProgram((prev) => addBlockToContainer(prev, over.id, makeBlock(draggedBlock)));
    setMessage("");
  };

  const clearProgram = () => {
    if (!running) resetLevel(currentLevel);
  };

  const isBlocked = (pos) => {
    if (pos.y < 0 || pos.y >= currentLevel.map.length || pos.x < 0 || pos.x >= currentLevel.map[0].length) return true;
    return currentLevel.map[pos.y][pos.x] === 1;
  };

  const keyOf = (pos) => `${pos.x}-${pos.y}`;

  const getCurrentHiddenType = (pos, hiddenItems, revealed, cleared) => {
    const key = keyOf(pos);
    if (!hiddenItems[key] || cleared[key]) return null;
    if (!revealed[key]) return null;
    return hiddenItems[key];
  };

  const getCellCondition = (pos, diamonds, gravel, hiddenItems, revealed, cleared) => {
    const key = keyOf(pos);
    const hiddenType = getCurrentHiddenType(pos, hiddenItems, revealed, cleared);
    if (hiddenType) return hiddenType;
    if ((diamonds[key] || 0) > 0) return "diamond";
    if ((gravel[key] || 0) > 0) return "gravel";
    return "empty";
  };

  const triggerDust = (key) => {
    setDustCells((prev) => ({ ...prev, [key]: Date.now() }));
    setTimeout(() => {
      setDustCells((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }, 650);
  };

  const saveProgress = async (status, score, expandedCommandsUsed, diamondsCollected) => {
    const user = auth.currentUser;
    if (!user || !taskId) return;

    const userSnap = await getDoc(doc(db, "users", user.uid));
    const taskSnap = await getDoc(doc(db, "tasks", taskId));

    await addDoc(collection(db, "progress"), {
      studentId: user.uid,
      studentName: userSnap.exists() ? userSnap.data().name : "",
      taskId,
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Miner Game",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      activityType: isCustomMiner ? "custom-miner" : "miner",
      level,
      status,
      score,
      commandsUsed: countMinerSourceBlocks(program),
      expandedCommandsUsed,
      diamondsCollected,
      targetDiamonds: currentLevel.target,
      completedAt: Date.now(),
    });
  };

  const calculateScore = () => {
    const sourceBlocks = countMinerSourceBlocks(program);
    const penalty = Math.max(sourceBlocks - currentLevel.optimalBlocks, 0) * 5;
    return Math.max(100 - penalty, 50);
  };

  const getAIHint = async () => {
    if (running || hintLoading) return;

    if (program.length === 0) {
      setAiHint("Βάλε πρώτα μερικά blocks στο πρόγραμμά σου και μετά ζήτα hint.");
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
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          game: "miner",
          level,
          title: currentLevel.title || "Miner Game",
          hintNumber: hintsUsed + 1,
          previousHint: aiHint || "",
          blocks: program,
          blocksUsed: countMinerSourceBlocks(program),
          optimalBlocks: currentLevel.optimalBlocks,
          currentPosition: miner,
          collected,
          target: currentLevel.target,
          lastMessage: message,
          mapInfo: {
            width: currentLevel.map[0].length,
            height: currentLevel.map.length,
            start: currentLevel.start,
            walls: currentLevel.map.flatMap((row, y) =>
              row
                .map((cell, x) => (cell === 1 ? `${x}-${y}` : null))
                .filter(Boolean)
            ),
            diamonds: remainingDiamonds,
            gravel: remainingGravel,
            hiddenItems: currentLevel.hiddenItems || {},
            revealedHiddenItems,
            clearedHiddenItems,
            allowedBlocks: paletteBlocks.map((block) => block.type),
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
      setAiHint("Δεν μπόρεσα να συνδεθώ με το AI server. Έλεγξε ότι δουλεύει το /api/health.");
    } finally {
      setHintLoading(false);
    }
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Drag some blocks first!");
      return;
    }

    setRunning(true);
    setMessage("🕯️ The miner enters the cave...");

    let current = { ...currentLevel.start };
    let diamonds = { ...currentLevel.diamonds };
    let gravel = { ...(currentLevel.gravel || {}) };
    let revealed = {};
    let clearedHidden = {};
    const hiddenItems = { ...(currentLevel.hiddenItems || {}) };
    let currentCollected = 0;
    let commandsUsed = 0;

    const revealCell = (pos) => {
      const key = keyOf(pos);
      if (hiddenItems[key] && !clearedHidden[key]) {
        revealed[key] = true;
        setRevealedHiddenItems({ ...revealed });
        triggerDust(key);
      }
    };

    const fail = async (text) => {
      setMessage(text);
      await saveProgress("failed", 0, commandsUsed, currentCollected);
      setRunning(false);
      setDiggingCell(null);
      return { ok: false };
    };

    setMiner(current);
    setRemainingDiamonds(diamonds);
    setRemainingGravel(gravel);
    setRevealedHiddenItems(revealed);
    setClearedHiddenItems(clearedHidden);
    setCollected(0);
    revealCell(current);

    const executeBlocks = async (blocks, variables = {}) => {
      for (const cmd of blocks) {
        await wait(430);
        commandsUsed += 1;

        if (cmd.type === "for") {
          const step = Number(cmd.step) || 1;
          const start = Number(cmd.start);
          const end = Number(cmd.end);

          for (let value = start; step > 0 ? value <= end : value >= end; value += step) {
            const result = await executeBlocks(cmd.body || [], {
              ...variables,
              [cmd.varName || "counter"]: value,
            });
            if (!result.ok || result.completed) return result;
          }
          continue;
        }

        if (cmd.type === "repeat") {
          const repeatTimes = cmd.timesMode === "variable"
            ? Math.max(Number(variables[cmd.timesVar || "counter"] || 0), 0)
            : Math.max(Number(cmd.times || 1), 1);

          for (let i = 0; i < repeatTimes; i++) {
            const result = await executeBlocks(cmd.body || [], variables);
            if (!result.ok || result.completed) return result;
          }
          continue;
        }

        if (cmd.type === "ifelse") {
          const currentType = getCellCondition(current, diamonds, gravel, hiddenItems, revealed, clearedHidden);
          const branch = currentType === cmd.condition ? cmd.thenBody : cmd.elseBody;
          setMessage(`🔀 Found ${currentType}. Running ${currentType === cmd.condition ? "IF" : "ELSE"} branch.`);
          const result = await executeBlocks(branch || [], variables);
          if (!result.ok || result.completed) return result;
          continue;
        }

        if (cmd.type === "move") {
          const dir = directionOptions[cmd.direction] || directionOptions.right;
          const next = { x: current.x + dir.dx, y: current.y + dir.dy };
          if (isBlocked(next)) return await fail("❌ The miner hit a cave wall!");
          current = next;
          setMiner(current);
          setMessage(`${dir.symbol} Moving ${dir.label} through the tunnel...`);
          revealCell(current);
          continue;
        }

        if (cmd.type === "pickup") {
          const key = keyOf(current);
          setDiggingCell(key);
          triggerDust(key);
          await wait(260);

          const hiddenType = getCurrentHiddenType(current, hiddenItems, revealed, clearedHidden);
          if (hiddenType === "gravel") return await fail("⚠️ This is gravel. Use Shovel, not Pick Up!");

          if (hiddenType === "diamond") {
            clearedHidden[key] = true;
            currentCollected += 1;
            setClearedHiddenItems({ ...clearedHidden });
            setCollected(currentCollected);
            setMessage("💎 Hidden diamond collected!");
          } else {
            if (!diamonds[key] || diamonds[key] <= 0) return await fail("⚠️ No diamond here to pick up!");
            diamonds[key] -= 1;
            currentCollected += 1;
            setRemainingDiamonds({ ...diamonds });
            setCollected(currentCollected);
            setMessage("⛏️ Diamond mined!");
          }

          setDiggingCell(null);
        }

        if (cmd.type === "shovel") {
          const key = keyOf(current);
          setDiggingCell(key);
          triggerDust(key);
          await wait(260);

          const hiddenType = getCurrentHiddenType(current, hiddenItems, revealed, clearedHidden);
          if (hiddenType === "diamond") return await fail("⚠️ This is diamond. Use Pick Up, not Shovel!");

          if (hiddenType === "gravel") {
            clearedHidden[key] = true;
            setClearedHiddenItems({ ...clearedHidden });
            setMessage("🪏 Gravel cleared!");
          } else {
            if (!gravel[key] || gravel[key] <= 0) return await fail("⚠️ No gravel here to shovel!");
            gravel[key] -= 1;
            setRemainingGravel({ ...gravel });
            setMessage("🪏 Gravel cleared!");
          }

          setDiggingCell(null);
        }

        if (currentCollected === currentLevel.target) {
          const score = calculateScore();
          unlockNextLevel(level);
          setMessage(`🏆 Cave completed! Score: ${score}`);
          await saveProgress("completed", score, commandsUsed, currentCollected);
          setRunning(false);
          setDiggingCell(null);
          return { ok: true, completed: true };
        }
      }

      return { ok: true, completed: false };
    };

    const result = await executeBlocks(program);
    if (result.ok && !result.completed) {
      setMessage(`⚠️ Program finished. Collected ${currentCollected}/${currentLevel.target} diamonds.`);
      await saveProgress("failed", 0, commandsUsed, currentCollected);
      setRunning(false);
      setDiggingCell(null);
    }
  };

  const getRemainingDiamondsAt = (x, y) => remainingDiamonds[`${x}-${y}`] || 0;
  const getRemainingGravelAt = (x, y) => remainingGravel[`${x}-${y}`] || 0;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <style>{caveCss}</style>
      <div style={styles.page}>
        <div style={styles.header}>
          <div style={styles.titleBadge}>🕯️ Underground Coding Mine</div>
          <h1 style={styles.h1}>{currentLevel.title || "Miner Game"}</h1>
          <p style={styles.subtitle}>
            Move through the cave, reveal hidden dirt, then use Pick Up for diamonds and Shovel for gravel.
          </p>

          <div style={styles.levelButtons}>
            {Object.keys(customLevels || levels).map((l) => {
              const levelNumber = Number(l);
              const locked = levelNumber > unlockedLevel;
              return (
                <button
                  key={l}
                  style={{
                    ...(levelNumber === level ? styles.activeLevelBtn : styles.levelBtn),
                    ...(locked ? { opacity: 0.45, cursor: "not-allowed" } : {}),
                  }}
                  onClick={() => changeLevel(levelNumber)}
                  disabled={running || locked}
                >
                  {locked ? "🔒 " : ""}{l}
                </button>
              );
            })}
          </div>

          {!isCustomMiner && (
            <button style={styles.tutorialResetBtn} onClick={resetBlockTutorials} disabled={running}>
              🔁 Show block explanations again
            </button>
          )}
        </div>

        <div style={styles.layout}>
          <div style={styles.boardCard}>
            <h2 style={styles.counter}>💎 Diamonds: {collected} / {currentLevel.target}</h2>
            {currentLevel.goal && (
              <p style={styles.levelGoal}>🎯 {currentLevel.goal}</p>
            )}
            <div style={styles.caveFrame}>
              <div style={styles.boardWrap}>
                <div
                  style={{
                    ...styles.grid,
                    gridTemplateColumns: `repeat(${currentLevel.map[0].length}, 70px)`,
                    gridTemplateRows: `repeat(${currentLevel.map.length}, 70px)`,
                  }}
                >
                  {currentLevel.map.map((row, y) =>
                    row.map((cell, x) => {
                      const key = `${x}-${y}`;
                      const diamonds = getRemainingDiamondsAt(x, y);
                      const gravelCount = getRemainingGravelAt(x, y);
                      const hiddenType = currentLevel.hiddenItems?.[key];
                      const isRevealed = revealedHiddenItems[key];
                      const isCleared = clearedHiddenItems[key];
                      const hasMiner = miner.x === x && miner.y === y;
                      const hasDust = dustCells[key];
                      const isDigging = diggingCell === key;

                      return (
                        <div
                          key={key}
                          className={`cave-cell ${cell === 1 ? "rock-wall" : "floor-tile"} ${hiddenType && !isCleared ? "hidden-dirt" : ""} ${isDigging ? "digging" : ""}`}
                          style={styles.cell}
                        >
                          {cell !== 1 && <span style={styles.cellShade} />}

                          {hiddenType && !isCleared && !isRevealed && <span style={styles.hiddenMark}>?</span>}
                          {hiddenType && !isCleared && isRevealed && (
                            <span style={hiddenType === "diamond" ? styles.diamond : styles.gravel}>
                              {hiddenType === "diamond" ? "💎" : "🪨"}
                            </span>
                          )}
                          {!hiddenType && diamonds > 0 && <span style={styles.diamond}>💎x{diamonds}</span>}
                          {!hiddenType && gravelCount > 0 && <span style={styles.gravel}>🪨x{gravelCount}</span>}
                          {hasDust && <span className="dust-cloud">☁️</span>}
                          {hasMiner && <img src="/sprites/miner.png" alt="miner" style={styles.miner} />}
                          {hasMiner && <span style={styles.lightAura} />}
                        </div>
                      );
                    })
                  )}
                </div>

                <div
                  style={{
                    ...styles.lightOverlay,
                    background: `radial-gradient(
                      circle at ${miner.x * 70 + 35}px ${miner.y * 70 + 35}px,
                      transparent 0px,
                      transparent 95px,
                      rgba(0, 0, 0, 0.42) 145px,
                      rgba(0, 0, 0, 0.7) 245px
                    )`,
                  }}
                />
              </div>
            </div>
            <p style={styles.message}>{message}</p>
          </div>

          <div style={styles.panel}>
            <h2>🧰 Block Palette</h2>
            <p style={styles.smallHelp}>Drag blocks into your program.</p>
            <div style={styles.paletteList}>
              {paletteBlocks.map((block, index) => (
                <DraggablePaletteBlock key={`${block.label}-${index}`} id={`palette-${block.label}-${index}`} block={block} />
              ))}
            </div>
          </div>

          <div style={styles.panel}>
            <h2>📜 My Program</h2>
            <DroppableArea id="program-root">
              {program.length === 0 ? (
                <p style={styles.emptyProgram}>Drop blocks here.</p>
              ) : (
                program.map((block) => (
                  <ProgramBlock
                    key={block.id}
                    block={block}
                    setProgram={setProgram}
                    updateRepeatTimes={updateRepeatTimes}
                    updateRepeatMode={updateRepeatMode}
                    updateRepeatVar={updateRepeatVar}
                    updateMoveDirection={updateMoveDirection}
                    updateIfElseCondition={updateIfElseCondition}
                    updateForBlock={updateForBlock}
                    directionOptions={directionOptions}
                  />
                ))
              )}
            </DroppableArea>

            <TrashZone />

            <div style={styles.actions}>
              <button style={styles.runBtn} onClick={runProgram} disabled={running}>▶ Run</button>
              <button style={styles.clearBtn} onClick={clearProgram} disabled={running}>🗑 Clear</button>
              <button style={styles.hintBtn} onClick={getAIHint} disabled={running || hintLoading || hintsUsed >= 3}>
                {hintLoading ? "Thinking..." : hintsUsed >= 3 ? "🤖 AI Hints Used (3/3)" : `🤖 AI Hint (${hintsUsed}/3)`}
              </button>
            </div>

            {aiHint && (
              <div style={styles.aiHintBox}>
                <strong>🤖 AI Hint</strong>
                <p style={styles.aiHintText}>{aiHint}</p>
              </div>
            )}

            <a style={styles.backLink} href="/student-tasks">Back to Activities</a>
          </div>
        </div>
      </div>

      {blockIntro.length > 0 && (
        <div style={styles.modalBackdrop}>
          <div style={styles.blockIntroModal}>
            <div style={styles.blockIntroBadge}>✨ New block unlocked</div>
            {blockIntro.map((intro) => (
              <div key={intro.type} style={styles.blockIntroItem}>
                <h2 style={styles.blockIntroTitle}>{intro.symbol} {intro.title}</h2>
                <p style={styles.blockIntroText}>{intro.text}</p>
                <p style={styles.blockIntroExample}>{intro.example}</p>
              </div>
            ))}
            <button style={styles.blockIntroBtn} onClick={closeBlockIntro}>Got it</button>
          </div>
        </div>
      )}

      <DragOverlay>
        {activeDrag ? (
          <div style={styles.dragOverlayBlock}>
            {activeDrag.symbol || (activeDrag.type === "move" ? "🚶" : "⬚")} {activeDrag.label || activeDrag.type}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function DraggablePaletteBlock({ id, block }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id,
    data: { ...block, from: "palette" },
  });

  const style = {
    ...styles.dragBlock,
    ...(block.type === "repeat" ? styles.repeatDragBlock : {}),
    ...(block.type === "for" ? styles.forDragBlock : {}),
    ...(block.type === "ifelse" ? styles.ifElseDragBlock : {}),
    ...(block.type === "pickup" ? styles.pickupDragBlock : {}),
    ...(block.type === "shovel" ? styles.shovelDragBlock : {}),
    opacity: isDragging ? 0.35 : 1,
  };

  return <button ref={setNodeRef} style={style} {...listeners} {...attributes}>{block.symbol} {block.label}</button>;
}

function DroppableArea({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: {
      containerId: id,
    },
  });
  return <div ref={setNodeRef} style={{ ...styles.dropZone, ...(isOver ? styles.dropZoneActive : {}) }}>{children}</div>;
}

function TrashZone() {
  const { setNodeRef, isOver } = useDroppable({ id: "trash-zone" });

  return (
    <div
      ref={setNodeRef}
      style={{
        ...styles.trashZone,
        ...(isOver ? styles.trashZoneActive : {}),
      }}
    >
      🗑 Drag a program block here, or drag it outside the program, to remove it.
    </div>
  );
}

function ProgramBlock({
  block,
  setProgram,
  updateRepeatTimes,
  updateRepeatMode,
  updateRepeatVar,
  updateMoveDirection,
  updateIfElseCondition,
  updateForBlock,
  directionOptions,
}) {
  const commonProps = {
    setProgram,
    updateRepeatTimes,
    updateRepeatMode,
    updateRepeatVar,
    updateMoveDirection,
    updateIfElseCondition,
    updateForBlock,
    directionOptions,
  };

  const {
    attributes,
    listeners,
    setNodeRef: setDraggableRef,
    isDragging,
  } = useDraggable({
    id: `program-${block.id}`,
    data: {
      ...block,
      from: "program",
      blockId: block.id,
    },
  });

  const { setNodeRef: setDroppableRef, isOver } = useDroppable({
    id: `program-drop-${block.id}`,
    data: {
      type: "program-block",
      blockId: block.id,
    },
  });

  const setBlockRefs = (node) => {
    setDraggableRef(node);
    setDroppableRef(node);
  };

  const dragStyle = {
    opacity: isDragging ? 0.35 : 1,
    outline: isOver ? "2px solid #ffbd73" : "none",
    boxShadow: isOver ? "0 0 0 4px rgba(255,189,115,.18)" : undefined,
  };

  const dragHandle = (
    <span style={styles.dragHandle} title="Drag block" {...listeners} {...attributes}>
      ☰
    </span>
  );

  if (block.type === "repeat") {
    const timesMode = block.timesMode || "number";

    return (
      <div ref={setBlockRefs} style={{ ...styles.programRepeatBlock, ...dragStyle }}>
        <div style={styles.repeatHeader}>
          {dragHandle}
          🔁 Repeat
          <select
            value={timesMode}
            onChange={(e) => setProgram((prev) => updateRepeatMode(prev, block.id, e.target.value))}
            style={styles.inlineSelect}
          >
            <option value="number">number</option>
            <option value="variable">variable</option>
          </select>
          {timesMode === "variable" ? (
            <select
              value={block.timesVar || "counter"}
              onChange={(e) => setProgram((prev) => updateRepeatVar(prev, block.id, e.target.value))}
              style={styles.inlineSelect}
            >
              <option value="counter">counter</option>
              <option value="count">count</option>
              <option value="i">i</option>
            </select>
          ) : (
            <input
              type="number"
              min="1"
              value={block.times}
              onChange={(e) => setProgram((prev) => updateRepeatTimes(prev, block.id, e.target.value))}
              style={styles.repeatInputInline}
            />
          )}
          times
        </div>
        <RepeatDropZone id={block.id}>
          {block.body.length === 0 ? (
            <p style={styles.emptyProgram}>Drop blocks inside repeat.</p>
          ) : (
            block.body.map((inner) => <ProgramBlock key={inner.id} block={inner} {...commonProps} />)
          )}
        </RepeatDropZone>
      </div>
    );
  }

  if (block.type === "for") {
    return (
      <div ref={setBlockRefs} style={{ ...styles.programForBlock, ...dragStyle }}>
        <div style={styles.forHeader}>
          {dragHandle}
          🔂 count with
          <select
            value={block.varName || "counter"}
            onChange={(e) => setProgram((prev) => updateForBlock(prev, block.id, "varName", e.target.value))}
            style={styles.inlineSelect}
          >
            <option value="counter">counter</option>
            <option value="count">count</option>
            <option value="i">i</option>
          </select>
          from
          <input
            type="number"
            value={block.start}
            onChange={(e) => setProgram((prev) => updateForBlock(prev, block.id, "start", e.target.value))}
            style={styles.forInputInline}
          />
          to
          <input
            type="number"
            value={block.end}
            onChange={(e) => setProgram((prev) => updateForBlock(prev, block.id, "end", e.target.value))}
            style={styles.forInputInline}
          />
          by
          <input
            type="number"
            value={block.step}
            onChange={(e) => setProgram((prev) => updateForBlock(prev, block.id, "step", e.target.value))}
            style={styles.forInputInline}
          />
        </div>
        <div style={styles.branchLabel}>DO</div>
        <RepeatDropZone id={block.id}>
          {block.body.length === 0 ? (
            <p style={styles.emptyProgram}>Drop blocks inside count loop.</p>
          ) : (
            block.body.map((inner) => <ProgramBlock key={inner.id} block={inner} {...commonProps} />)
          )}
        </RepeatDropZone>
      </div>
    );
  }

  if (block.type === "ifelse") {
    return (
      <div ref={setBlockRefs} style={{ ...styles.programIfElseBlock, ...dragStyle }}>
        <div style={styles.ifElseHeader}>
          {dragHandle}
          🔀 If current block is
          <select
            value={block.condition}
            onChange={(e) => setProgram((prev) => updateIfElseCondition(prev, block.id, e.target.value))}
            style={styles.inlineSelect}
          >
            <option value="diamond">diamond 💎</option>
            <option value="gravel">gravel 🪨</option>
          </select>
        </div>
        <div style={styles.branchLabel}>IF</div>
        <RepeatDropZone id={`${block.id}:then`}>
          {block.thenBody.length === 0 ? (
            <p style={styles.emptyProgram}>Drop IF blocks here.</p>
          ) : (
            block.thenBody.map((inner) => <ProgramBlock key={inner.id} block={inner} {...commonProps} />)
          )}
        </RepeatDropZone>
        <div style={styles.branchLabel}>ELSE</div>
        <RepeatDropZone id={`${block.id}:else`}>
          {block.elseBody.length === 0 ? (
            <p style={styles.emptyProgram}>Drop ELSE blocks here.</p>
          ) : (
            block.elseBody.map((inner) => <ProgramBlock key={inner.id} block={inner} {...commonProps} />)
          )}
        </RepeatDropZone>
      </div>
    );
  }

  if (block.type === "move") {
    return (
      <div ref={setBlockRefs} style={{ ...styles.programBlock, ...dragStyle }}>
        {dragHandle}
        🚶 Move
        <select
          value={block.direction}
          onChange={(e) => setProgram((prev) => updateMoveDirection(prev, block.id, e.target.value))}
          style={styles.inlineSelect}
        >
          {Object.entries(directionOptions).map(([value, dir]) => (
            <option key={value} value={value}>{dir.symbol} {dir.label}</option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div
      ref={setBlockRefs}
      style={{
        ...styles.programBlock,
        ...(block.type === "pickup" ? styles.pickupProgramBlock : {}),
        ...(block.type === "shovel" ? styles.shovelProgramBlock : {}),
        ...dragStyle,
      }}
    >
      {dragHandle}
      {block.symbol} {block.label}
    </div>
  );
}

function RepeatDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: {
      containerId: id,
    },
  });
  return <div ref={setNodeRef} style={{ ...styles.repeatDropZone, ...(isOver ? styles.dropZoneActive : {}) }}>{children}</div>;
}

const caveCss = `
@keyframes minerBob {
  0%, 100% { transform: translateY(0) scale(1); }
  50% { transform: translateY(-4px) scale(1.03); }
}
@keyframes dustPop {
  0% { opacity: 0; transform: scale(0.4) translateY(10px); }
  45% { opacity: 0.85; transform: scale(1.1) translateY(-5px); }
  100% { opacity: 0; transform: scale(1.8) translateY(-18px); }
}
@keyframes crackPulse {
  0%, 100% { filter: brightness(1); }
  50% { filter: brightness(1.45); }
}
.cave-cell {
  overflow: hidden;
  box-shadow: inset 0 0 18px rgba(0,0,0,0.55), 0 3px 0 rgba(0,0,0,0.35);
}
.floor-tile {
  background: transparent;
}
.rock-wall {
  background: #000;
}
.hidden-dirt {
  background-image: url('/textures/rock.png');
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
}
.digging {
  animation: crackPulse 0.28s ease-in-out infinite;
}
.digging::after {
  content: "";
  position: absolute;
  inset: 13px;
  border-radius: 10px;
  background:
    linear-gradient(35deg, transparent 46%, rgba(255, 235, 180, .8) 48%, transparent 52%),
    linear-gradient(140deg, transparent 46%, rgba(255, 235, 180, .65) 48%, transparent 52%);
  opacity: .75;
  z-index: 3;
}
.miner-sprite {
  animation: minerBob 0.75s ease-in-out infinite;
}
.dust-cloud {
  position: absolute;
  z-index: 4;
  font-size: 28px;
  animation: dustPop 0.65s ease-out forwards;
  pointer-events: none;
}
`;

const styles = {
  page: {
    minHeight: "100vh",
    background: "radial-gradient(circle at top, #47321f 0, #17110d 35%, #090706 100%)",
    color: "#f8ead2",
    padding: "30px",
    fontFamily: "Arial, sans-serif",
  },
  header: { textAlign: "center", marginBottom: "25px" },
  titleBadge: {
    display: "inline-block",
    padding: "8px 14px",
    borderRadius: "999px",
    background: "rgba(255, 199, 119, 0.14)",
    border: "1px solid rgba(255, 213, 146, 0.35)",
    color: "#ffdca4",
    fontWeight: "bold",
    marginBottom: "10px",
  },
  h1: { margin: "6px 0", color: "#ffe8bf", textShadow: "0 0 18px rgba(255, 180, 89, .35)" },
  subtitle: { color: "#cbb69d", margin: "0 auto", maxWidth: "760px" },
  tutorialResetBtn: { marginTop: "12px", background: "rgba(255, 220, 160, .12)", color: "#ffdca4", border: "1px solid rgba(255, 213, 146, .35)", padding: "9px 13px", borderRadius: "10px", cursor: "pointer", fontWeight: "bold" },
  levelButtons: { display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "8px", marginTop: "18px" },
  levelBtn: {
    background: "#2b211a",
    color: "#f5d7ad",
    border: "1px solid #5c432f",
    padding: "9px 13px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  activeLevelBtn: {
    background: "linear-gradient(180deg, #f5a84e, #b76123)",
    color: "#24140a",
    border: "1px solid #ffd19a",
    padding: "9px 13px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
    boxShadow: "0 0 18px rgba(245, 168, 78, .35)",
  },
  layout: { display: "grid", gridTemplateColumns: "1fr 320px 430px", gap: "24px", alignItems: "flex-start" },
  boardCard: {
    background: "linear-gradient(180deg, rgba(44, 31, 23, .95), rgba(21, 15, 12, .96))",
    padding: "25px",
    borderRadius: "22px",
    boxShadow: "0 18px 45px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(255,220,160,.12)",
    textAlign: "center",
    overflowX: "auto",
  },
  counter: { color: "#ffe4b5", marginTop: 0 },
  levelGoal: { margin: "4px 0 16px", color: "#475569", fontWeight: "700", lineHeight: 1.45 },
  caveFrame: {
    display: "inline-block",
    padding: "16px",
    borderRadius: "22px",
    background: "radial-gradient(circle, rgba(255,185,91,.13), rgba(0,0,0,.35) 70%)",
    boxShadow: "inset 0 0 55px rgba(0,0,0,.75), 0 0 28px rgba(255,178,82,.12)",
  },
  boardWrap: {
    position: "relative",
    width: "fit-content",
    overflow: "hidden",
    borderRadius: "10px",
  },
  grid: {
    display: "grid",
    gap: "0px",
    justifyContent: "center",
    position: "relative",
    zIndex: 1,
    backgroundImage: "url('/textures/dirt.png')",
    backgroundRepeat: "repeat",
    backgroundSize: "70px 70px",
  },
  lightOverlay: {
    position: "absolute",
    inset: 0,
    pointerEvents: "none",
    zIndex: 20,
    transition: "background 0.28s ease",
  },
  cell: {
    width: "70px",
    height: "70px",
    borderRadius: "0px",
    position: "relative",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    fontSize: "20px",
  },
  cellShade: { position: "absolute", inset: 0, background: "radial-gradient(circle at 50% 45%, transparent 35%, rgba(0,0,0,.35) 100%)", zIndex: 1 },
  hiddenMark: { zIndex: 2, color: "#f2c27b", fontWeight: "900", fontSize: "24px", textShadow: "0 0 12px rgba(255,190,100,.6)" },
  diamond: { position: "absolute", zIndex: 5, top: "7px", left: "7px", fontSize: "18px", fontWeight: "bold", textShadow: "0 0 12px #67e8f9" },
  gravel: { position: "absolute", zIndex: 5, top: "7px", right: "7px", fontSize: "18px", fontWeight: "bold" },
  miner: {
    width: "55px",
    height: "55px",
    objectFit: "contain",
    position: "absolute",
    zIndex: 20,
    pointerEvents: "none",
  },
  lightAura: { position: "absolute", inset: "-34px", borderRadius: "50%", background: "radial-gradient(circle, rgba(255, 207, 118, .38), rgba(255, 164, 66, .11) 40%, transparent 68%)", zIndex: 2, pointerEvents: "none", mixBlendMode: "screen" },
  panel: {
    background: "linear-gradient(180deg, rgba(48, 35, 27, .97), rgba(24, 18, 15, .97))",
    color: "#f8ead2",
    padding: "24px",
    borderRadius: "20px",
    boxShadow: "0 18px 45px rgba(0,0,0,0.38), inset 0 0 0 1px rgba(255,220,160,.11)",
  },
  smallHelp: { color: "#bea98f", marginTop: "-8px" },
  paletteList: { display: "grid", gap: "12px" },
  dragBlock: { width: "100%", background: "linear-gradient(180deg, #47606e, #24343d)", color: "white", border: "1px solid rgba(255,255,255,.14)", padding: "13px", borderRadius: "14px", cursor: "grab", fontSize: "15px", fontWeight: "bold", textAlign: "left", boxShadow: "0 5px 0 #142027", touchAction: "none" },
  repeatDragBlock: { background: "linear-gradient(180deg, #d9822b, #8f4319)", boxShadow: "0 5px 0 #5a260e" },
  forDragBlock: { background: "linear-gradient(180deg, #ec4899, #be185d)", boxShadow: "0 5px 0 #831843" },
  ifElseDragBlock: { background: "linear-gradient(180deg, #8b5cf6, #53328f)", boxShadow: "0 5px 0 #37215d" },
  pickupDragBlock: { background: "linear-gradient(180deg, #22c7db, #116170)", boxShadow: "0 5px 0 #0b414b" },
  shovelDragBlock: { background: "linear-gradient(180deg, #8f7b65, #554335)", boxShadow: "0 5px 0 #33281f" },
  dropZone: { minHeight: "430px", background: "rgba(15, 11, 9, .72)", border: "2px dashed rgba(255, 206, 140, .32)", borderRadius: "16px", padding: "16px", marginBottom: "20px" },
  dropZoneActive: { background: "rgba(255, 179, 80, .16)", borderColor: "#ffbd73" },
  emptyProgram: { color: "#bda78f", textAlign: "center", fontWeight: "bold" },
  programBlock: { background: "rgba(72, 93, 106, .9)", color: "#eef8ff", padding: "10px 12px", borderRadius: "12px", marginBottom: "10px", fontWeight: "bold", border: "1px solid rgba(255,255,255,.12)" },
  pickupProgramBlock: { background: "rgba(16, 117, 127, .92)", color: "#e4fbff" },
  shovelProgramBlock: { background: "rgba(94, 74, 58, .95)", color: "#fff1df" },
  programRepeatBlock: { background: "rgba(105, 55, 21, .55)", borderLeft: "7px solid #e58a31", borderRadius: "14px", padding: "12px", marginBottom: "12px" },
  programForBlock: { background: "rgba(190, 24, 93, .62)", borderLeft: "7px solid #ec4899", borderRadius: "14px", padding: "12px", marginBottom: "12px" },
  programIfElseBlock: { background: "rgba(76, 45, 125, .55)", borderLeft: "7px solid #a78bfa", borderRadius: "14px", padding: "12px", marginBottom: "12px" },
  repeatHeader: { display: "flex", alignItems: "center", gap: "8px", color: "#ffd3a1", fontWeight: "bold", marginBottom: "10px", flexWrap: "wrap" },
  forHeader: { display: "flex", alignItems: "center", gap: "8px", color: "#ffe4f1", fontWeight: "bold", marginBottom: "10px", flexWrap: "wrap" },
  ifElseHeader: { display: "flex", alignItems: "center", gap: "8px", color: "#e9ddff", fontWeight: "bold", marginBottom: "10px", flexWrap: "wrap" },
  branchLabel: { color: "#c4b5fd", fontWeight: "900", fontSize: "12px", margin: "10px 0 6px" },
  repeatInputInline: { width: "60px", padding: "4px", borderRadius: "6px", border: "1px solid #ffbd73", background: "#1e1510", color: "#ffe6c8", fontWeight: "bold", textAlign: "center" },
  forInputInline: { width: "55px", padding: "4px", borderRadius: "6px", border: "1px solid #f9a8d4", background: "#1e1018", color: "#ffe4f1", fontWeight: "bold", textAlign: "center" },
  inlineSelect: { marginLeft: "8px", padding: "5px 7px", borderRadius: "8px", border: "1px solid rgba(255,255,255,.2)", background: "#1b1411", color: "#ffe6c8", fontWeight: "bold" },
  repeatDropZone: { minHeight: "70px", background: "rgba(7, 5, 4, .45)", border: "2px dashed rgba(255, 206, 140, .28)", borderRadius: "12px", padding: "12px", marginLeft: "12px" },
  dragHandle: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "24px",
    height: "24px",
    marginRight: "8px",
    borderRadius: "7px",
    background: "rgba(255,255,255,.14)",
    cursor: "grab",
    userSelect: "none",
    touchAction: "none",
  },
  trashZone: {
    marginTop: "-8px",
    marginBottom: "18px",
    padding: "13px",
    borderRadius: "14px",
    border: "2px dashed rgba(239,68,68,.55)",
    background: "rgba(80, 20, 20, .35)",
    color: "#fecaca",
    textAlign: "center",
    fontWeight: "bold",
    fontSize: "14px",
  },
  trashZoneActive: {
    background: "rgba(239, 68, 68, .35)",
    borderColor: "#ef4444",
    color: "#fff",
  },
  actions: { display: "flex", gap: "10px", marginBottom: "20px", flexWrap: "wrap" },
  runBtn: { flex: 1, background: "linear-gradient(180deg, #22c55e, #15803d)", color: "white", border: "none", padding: "12px", borderRadius: "12px", cursor: "pointer", fontWeight: "bold" },
  clearBtn: { flex: 1, background: "linear-gradient(180deg, #ef4444, #991b1b)", color: "white", border: "none", padding: "12px", borderRadius: "12px", cursor: "pointer", fontWeight: "bold" },
  hintBtn: { flex: "1 1 100%", background: "linear-gradient(180deg, #8b5cf6, #5b21b6)", color: "white", border: "none", padding: "12px", borderRadius: "12px", cursor: "pointer", fontWeight: "bold" },
  aiHintBox: { marginBottom: "16px", padding: "14px", borderRadius: "14px", background: "rgba(139, 92, 246, 0.18)", border: "1px solid rgba(196, 181, 253, 0.55)", color: "#f5f3ff" },
  aiHintText: { margin: "8px 0 0", lineHeight: 1.45 },
  message: { fontSize: "18px", fontWeight: "bold", marginTop: "20px", color: "#ffe0ad", minHeight: "26px" },
  backLink: { color: "#ffd08a", fontWeight: "bold" },
  modalBackdrop: {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, .72)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    padding: "22px",
  },
  blockIntroModal: {
    width: "min(620px, 94vw)",
    maxHeight: "86vh",
    overflowY: "auto",
    background: "linear-gradient(180deg, #33251c, #17110d)",
    color: "#f8ead2",
    border: "1px solid rgba(255, 213, 146, .35)",
    borderRadius: "22px",
    padding: "24px",
    boxShadow: "0 25px 70px rgba(0,0,0,.65), 0 0 35px rgba(245, 168, 78, .2)",
  },
  blockIntroBadge: {
    display: "inline-block",
    padding: "7px 12px",
    borderRadius: "999px",
    background: "rgba(34, 197, 94, .16)",
    color: "#bbf7d0",
    border: "1px solid rgba(134, 239, 172, .35)",
    fontWeight: "bold",
    marginBottom: "10px",
  },
  blockIntroItem: {
    padding: "12px 0",
    borderBottom: "1px solid rgba(255, 220, 160, .12)",
  },
  blockIntroTitle: { margin: "4px 0 10px", color: "#ffe8bf" },
  blockIntroText: { margin: "0 0 10px", lineHeight: 1.5, color: "#ead7bd" },
  blockIntroExample: { margin: 0, padding: "10px 12px", borderRadius: "12px", background: "rgba(255, 189, 115, .12)", color: "#ffdca4", fontWeight: "bold", lineHeight: 1.45 },
  blockIntroBtn: {
    marginTop: "18px",
    width: "100%",
    background: "linear-gradient(180deg, #f5a84e, #b76123)",
    color: "#24140a",
    border: "1px solid #ffd19a",
    padding: "12px",
    borderRadius: "14px",
    cursor: "pointer",
    fontWeight: "900",
    fontSize: "16px",
  },
  dragOverlayBlock: {
    background: "#111827",
    color: "white",
    padding: "12px 16px",
    borderRadius: "12px",
    fontWeight: "bold",
    boxShadow: "0 12px 30px rgba(0,0,0,.45)",
    pointerEvents: "none",
    maxWidth: "260px",
    whiteSpace: "nowrap",
  },
};