import { useEffect, useRef, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { calculateEfficiencyScore, countSourceBlocks } from "./scoring";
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

const MAX_WHILE_LOOPS = 50;

const gridToShooterPoint = (point) => ({
  x: 80 + Number(point?.x || 0) * 70,
  y: 80 + Number(point?.y || 0) * 60,
});

const buildCustomShooterLevels = (game) => {
  const source = game?.shooterLevels || {};
  const optimal = game?.optimalBlocks || {};
  const custom = {};

  for (let i = 1; i <= 10; i++) {
    const raw = source[String(i)] || source[i] || {};
    const firstEnemy = (raw.enemies || [])[0] || { x: 6, y: 1, hp: 1, moving: false };
    const player = gridToShooterPoint(raw.player || { x: 1, y: 4 });
    const enemyPoint = gridToShooterPoint(firstEnemy);
    const movingEnemy = Boolean(firstEnemy.moving);
    const pathEnd = {
      x: Math.min(650, enemyPoint.x + 140),
      y: enemyPoint.y,
    };

    const rawAllowed = Array.isArray(raw.allowedBlocks)
      ? [...raw.allowedBlocks]
      : [
          "angle",
          "shoot",
          ...(i >= 2 ? ["repeat"] : []),
          ...(i >= 4 ? ["while", "true"] : []),
          ...(i >= 5 ? ["move"] : []),
          ...(i >= 6 ? ["render"] : []),
        ];

    if (rawAllowed.includes("while") && !rawAllowed.includes("true")) {
      rawAllowed.push("true");
    }

    const dangerPoint = raw.enemyDangerPoint
      ? gridToShooterPoint(raw.enemyDangerPoint)
      : player;

    custom[i] = {
      title: `${game?.title || "Custom Target Shooter"} - Level ${i}`,
      goal: "Defeat the target using the blocks selected by your teacher.",
      player,
      enemy: { ...enemyPoint, hp: Number(firstEnemy.hp || 1) },
      range: Number(raw.range || 650),
      optimalBlocks: Number(optimal[String(i)] || optimal[i] || 8),
      allowed: rawAllowed,
      movingEnemy,
      enemySpeed: Number(raw.enemySpeed || 1.4),
      renderAngle: Number(raw.renderAngle ?? 0),
      startAngle: Number(raw.startAngle ?? 0),
      enemyPath: movingEnemy ? [enemyPoint, pathEnd] : undefined,
      enemyShooter: Boolean(raw.enemyShooter),
      enemyFireEvery: Number(raw.enemyFireEvery || 1),
      enemyShotRange: Number(raw.enemyShotRange || 520),
      enemyDangerPoint: dangerPoint,
      customObstacles: raw.obstacles || [],
    };
  }

  return custom;
};

export default function ShooterGame() {
  const [level, setLevel] = useState(1);
  const [program, setProgram] = useState([]);
  const [message, setMessage] = useState("");
  const [aiHint, setAiHint] = useState("");
  const [hintLoading, setHintLoading] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [running, setRunning] = useState(false);
  const stopRequestedRef = useRef(false);
  const [currentAngle, setCurrentAngle] = useState(45);
  const [enemyHp, setEnemyHp] = useState(3);
  const [bullet, setBullet] = useState(null);
  const [enemyBullet, setEnemyBullet] = useState(null);
  const [activeDrag, setActiveDrag] = useState(null);
  const [playerPos, setPlayerPos] = useState({ x: 80, y: 320 });
  const [enemyPos, setEnemyPos] = useState({ x: 520, y: 220 });
  const [currentShotRange, setCurrentShotRange] = useState(650);
  const [renderBeam, setRenderBeam] = useState(null);
  const [blockIntro, setBlockIntro] = useState([]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const searchParams = new URLSearchParams(window.location.search);
  const taskId = searchParams.get("taskId");
  const customGameIdFromUrl = searchParams.get("customGameId");
  const [customLevels, setCustomLevels] = useState(null);
  const [customGameTitle, setCustomGameTitle] = useState("");
  const [loadingCustomGame, setLoadingCustomGame] = useState(true);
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
    ? `logicbuilders:v2:shooter:${authUserId}:${taskId || customGameIdFromUrl || "default"}:unlocked`
    : "";

  const hintStorageKey = authUserId
    ? `logicbuilders:v1:ai-hints:shooter:${authUserId}:${taskId || customGameIdFromUrl || "default"}`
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


  const defaultLevels = {
    1: {
      title: "Level 1 - First Shot",
      goal: "Learn sequencing: set the correct angle, then shoot once.",
      player: { x: 100, y: 350 },
      enemy: { x: 300, y: 150, hp: 1 },
      range: 650,
      optimalBlocks: 2,
      allowed: ["angle", "shoot"],
      startAngle: 0,
      aimAngle: 45,
    },
    2: {
      title: "Level 2 - Repeat Fire",
      goal: "The enemy needs 3 hits. Use Repeat instead of writing Shoot three times.",
      player: { x: 100, y: 350 },
      enemy: { x: 300, y: 150, hp: 3 },
      range: 650,
      optimalBlocks: 3,
      allowed: ["angle", "shoot", "repeat"],
      startAngle: 0,
      aimAngle: 45,
    },
    3: {
      title: "Level 3 - Angle Challenge",
      goal: "Use a different angle parameter and combine it with Repeat.",
      player: { x: 90, y: 360 },
      enemy: { x: 390, y: 187, hp: 4 },
      range: 650,
      optimalBlocks: 3,
      allowed: ["angle", "shoot", "repeat"],
      startAngle: 0,
      aimAngle: 30,
    },
    4: {
      title: "Level 4 - While True",
      goal: "Use While True to keep firing until the mission is completed.",
      player: { x: 80, y: 350 },
      enemy: { x: 420, y: 259, hp: 8 },
      range: 650,
      optimalBlocks: 4,
      allowed: ["angle", "shoot", "while", "true"],
      startAngle: 0,
      aimAngle: 15,
    },
    5: {
      title: "Level 5 - Get in Range",
      goal: "The target is outside your weapon range. Move closer before attacking.",
      player: { x: 80, y: 350 },
      enemy: { x: 360, y: 350, hp: 2 },
      range: 220,
      optimalBlocks: 4,
      allowed: ["angle", "shoot", "repeat", "while", "true", "move"],
      startAngle: 45,
      aimAngle: 0,
    },
    6: {
      title: "Level 6 - Scan the Target",
      goal: "Use Render Ray as a sensor to measure a target that is outside the normal range.",
      player: { x: 80, y: 350 },
      enemy: { x: 340, y: 200, hp: 3 },
      range: 180,
      optimalBlocks: 4,
      allowed: ["angle", "shoot", "repeat", "while", "true", "move", "render"],
      startAngle: 0,
      aimAngle: 30,
      renderAngle: 30,
    },
    7: {
      title: "Level 7 - Sensor Loop",
      goal: "Combine sensing with While True: scan, aim, then keep firing until the target is defeated.",
      player: { x: 80, y: 350 },
      enemy: { x: 340, y: 200, hp: 6 },
      range: 180,
      optimalBlocks: 5,
      allowed: ["angle", "shoot", "while", "true", "move", "render"],
      startAngle: 0,
      aimAngle: 30,
      renderAngle: 30,
    },
    8: {
      title: "Level 8 - Dodge First",
      goal: "The enemy shoots back. Move out of the red danger lane, then scan, aim and attack.",
      player: { x: 80, y: 350 },
      enemy: { x: 340, y: 120, hp: 4 },
      range: 170,
      optimalBlocks: 5,
      allowed: ["angle", "shoot", "repeat", "while", "true", "move", "render"],
      startAngle: 0,
      aimAngle: 30,
      renderAngle: 30,
      enemyShooter: true,
      enemyFireEvery: 1,
      enemyShotRange: 520,
      enemyDangerPoint: { x: 80, y: 350 },
    },
    9: {
      title: "Level 9 - Reactive Loop",
      goal: "Dodge first, sense the target, aim, and use While True while the enemy keeps firing.",
      player: { x: 80, y: 250 },
      enemy: { x: 360, y: 199, hp: 7 },
      range: 180,
      optimalBlocks: 6,
      allowed: ["angle", "shoot", "while", "true", "move", "render"],
      startAngle: 0,
      aimAngle: 25,
      renderAngle: 25,
      enemyShooter: true,
      enemyFireEvery: 1,
      enemyShotRange: 550,
      enemyDangerPoint: { x: 80, y: 250 },
    },
    10: {
      title: "Level 10 - Final Mission",
      goal: "Final challenge: dodge, scan, aim and use efficient repetition to defeat the enemy.",
      player: { x: 80, y: 300 },
      enemy: { x: 360, y: 184, hp: 8 },
      range: 170,
      optimalBlocks: 5,
      allowed: ["angle", "shoot", "repeat", "while", "true", "move", "render"],
      startAngle: 0,
      aimAngle: 35,
      renderAngle: 35,
      enemyShooter: true,
      enemyFireEvery: 1,
      enemyShotRange: 580,
      enemyDangerPoint: { x: 80, y: 300 },
    },
  };

  const activeLevels = customLevels || defaultLevels;
  const currentLevel = activeLevels[level] || activeLevels[1];
  const isCustomShooter = Boolean(customLevels);
  const isLevelUnlocked = (targetLevel) => Number(targetLevel) <= unlockedLevel;

  useEffect(() => {
    let cancelled = false;

    const loadUnlockedProgress = async () => {
      if (!authReady || !authUserId || !progressStorageKey) return;

      const saved = Number(localStorage.getItem(progressStorageKey));
      let unlocked = Number.isFinite(saved) && saved >= 1 ? Math.min(saved, 10) : 1;
      const user = auth.currentUser;
      const availableLevels = Object.keys(activeLevels).map(Number).filter(Number.isFinite);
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
          console.warn("Could not restore Shooter level progress from Firestore:", error);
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

  useEffect(() => {
    const loadCustomGame = async () => {
      setLoadingCustomGame(true);

      try {
        let customGameId = customGameIdFromUrl;

        if (!customGameId && taskId) {
          const taskSnap = await getDoc(doc(db, "tasks", taskId));
          if (taskSnap.exists()) customGameId = taskSnap.data().customGameId;
        }

        if (!customGameId) {
          setCustomLevels(null);
          setCustomGameTitle("");
          setLoadingCustomGame(false);
          return;
        }

        const gameSnap = await getDoc(doc(db, "customGames", customGameId));
        if (gameSnap.exists()) {
          const game = gameSnap.data();
          if (game.type === "shooter" && game.shooterLevels) {
            setCustomLevels(buildCustomShooterLevels(game));
            setCustomGameTitle(game.title || "Custom Target Shooter Game");
            setLevel(1);
          }
        }
      } catch (error) {
        console.error("Load custom shooter game error:", error);
      }

      setLoadingCustomGame(false);
    };

    loadCustomGame();
  }, [taskId, customGameIdFromUrl]);

  useEffect(() => {
    resetLevelState(level);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level, customLevels]);

  const blockExplanations = {
    1: {
      key: "shooter-basic-blocks",
      icon: "🎯",
      title: "Sequence: Aim then Shoot",
      text: "Set Angle changes the direction of the weapon. Shoot fires one bullet. The order of these commands matters."
    },
    2: {
      key: "shooter-repeat",
      icon: "🔁",
      title: "Repeat",
      text: "Repeat runs the blocks inside it a fixed number of times. Use it when you already know how many shots or moves you need."
    },
    4: {
      key: "shooter-while-true",
      icon: "♾️",
      title: "While True",
      text: "While True keeps executing its body until the mission ends or you press Stop. Unlike Repeat, you do not choose a fixed number of iterations."
    },
    5: {
      key: "shooter-move",
      icon: "🚶",
      title: "Move",
      text: "Move changes the player's position. Position can affect both shooting range and whether enemy fire can hit you."
    },
    6: {
      key: "shooter-render",
      icon: "📡",
      title: "Render Ray Sensor",
      text: "Render Ray scans in a chosen direction and measures the target range. It is a sensor: it does not aim the weapon for you."
    },
    8: {
      key: "shooter-dodge",
      icon: "⚠️",
      title: "Reactive Behaviour",
      text: "The enemy can now shoot back. Move out of the red danger lane first, then scan, aim and attack. The challenge is your program logic, not timing a moving target."
    }
  };

  useEffect(() => {
    if (loadingCustomGame || isCustomShooter) return;

    const currentLevelNumber = Number(level);
    if (!currentLevelNumber) return;

    const newlyAvailableExplanations = Object.entries(blockExplanations)
      .filter(([firstLevel]) => currentLevelNumber >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }))
      .filter((explanation) => localStorage.getItem(`shooter-block-explanation-${explanation.key}`) !== "yes");

    if (newlyAvailableExplanations.length > 0) {
      setBlockIntro(newlyAvailableExplanations);
    }
  }, [level, loadingCustomGame, isCustomShooter]);

  const closeBlockIntro = () => {
    blockIntro.forEach((explanation) => {
      localStorage.setItem(`shooter-block-explanation-${explanation.key}`, "yes");
    });
    setBlockIntro([]);
  };

  const showBlockExplanationsAgain = () => {
    if (isCustomShooter) return;

    const currentLevelNumber = Number(level);
    if (!currentLevelNumber) return;

    Object.values(blockExplanations).forEach((item) => {
      localStorage.removeItem(`shooter-block-explanation-${item.key}`);
    });

    const availableExplanations = Object.entries(blockExplanations)
      .filter(([firstLevel]) => currentLevelNumber >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }));

    setBlockIntro(availableExplanations);
  };

  const defaultAimAngle = currentLevel.aimAngle ?? 45;

  const allPaletteBlocks = [
    { type: "angle", label: "Set Angle", symbol: "📐", angle: defaultAimAngle },
    { type: "shoot", label: "Shoot", symbol: "💥" },
    { type: "repeat", label: "Repeat", symbol: "🔁", times: 2, body: [] },
    { type: "while", label: "While", symbol: "♾️", condition: null, body: [] },
    { type: "true", label: "True", symbol: "✅" },
    { type: "move", label: "Move", symbol: "🚶", direction: "right" },
    { type: "render", label: "Render Ray", symbol: "📡", angle: currentLevel.renderAngle ?? defaultAimAngle },
  ];

  const paletteBlocks = allPaletteBlocks.filter((block) =>
    (currentLevel.allowed || ["angle", "shoot"]).includes(block.type)
  );

  const resetLevelState = (targetLevel) => {
    const next = activeLevels[targetLevel];
    setProgram([]);
    setEnemyHp(next.enemy.hp);
    const startAngle = next.startAngle ?? 0;
    setCurrentAngle(startAngle);
    setBullet(null);
    setEnemyBullet(null);
    setPlayerPos(next.player);
    setEnemyPos(next.enemy);
    setCurrentShotRange(next.range);
    setRenderBeam(null);
    setMessage("");
    setAiHint("");
  };

  const makeBlock = (block) => ({
    ...block,
    id: crypto.randomUUID(),
    body: block.type === "repeat" || block.type === "while" ? [] : undefined,
    condition: block.type === "while" ? null : block.condition,
    direction: block.type === "move" ? "right" : block.direction,
    angle: block.type === "angle" || block.type === "render" ? Number(block.angle ?? defaultAimAngle) : block.angle,
    label: block.label,
  });

  const findBlockById = (blocks, blockId) => {
    for (const block of blocks) {
      if (block.id === blockId) return block;
      if (block.type === "repeat" || block.type === "while") {
        const found = findBlockById(block.body || [], blockId);
        if (found) return found;
      }
    }
    return null;
  };

  const findBlockLocation = (blocks, blockId, containerId = "program-root") => {
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index];
      if (block.id === blockId) return { containerId, index };
      if (block.type === "repeat" || block.type === "while") {
        const found = findBlockLocation(block.body || [], blockId, `body-${block.id}`);
        if (found) return found;
      }
    }
    return null;
  };

  const removeBlockById = (blocks, blockId) =>
    blocks
      .filter((block) => block.id !== blockId)
      .map((block) => {
        if (block.type === "repeat" || block.type === "while") {
          return { ...block, body: removeBlockById(block.body || [], blockId) };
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
      if (containerId === `body-${block.id}` && (block.type === "repeat" || block.type === "while")) {
        const body = [...(block.body || [])];
        const safeIndex = insertIndex === null ? body.length : Math.max(0, Math.min(insertIndex, body.length));
        body.splice(safeIndex, 0, newBlock);
        return { ...block, body };
      }

      if (containerId === `condition-${block.id}` && block.type === "while") {
        return { ...block, condition: newBlock };
      }

      if (block.type === "repeat" || block.type === "while") {
        return { ...block, body: insertBlockInContainer(block.body || [], containerId, newBlock, insertIndex) };
      }

      return block;
    });
  };

  const addBlockToContainer = (blocks, containerId, newBlock) => insertBlockInContainer(blocks, containerId, newBlock);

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
    if (!draggedBlock || containerId === draggedBlockId || containerId === `body-${draggedBlockId}`) return blocks;
    const withoutDragged = removeBlockById(blocks, draggedBlockId);
    return insertBlockInContainer(withoutDragged, containerId, draggedBlock);
  };

  const updateLoopTimes = (blocks, blockId, value, clamp = false) =>
    blocks.map((block) => {
      if (block.id === blockId) {
        if (!clamp) return { ...block, times: value };

        const parsed = Number(value);
        const safeValue = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
        return { ...block, times: Math.min(Math.max(safeValue, 1), 50) };
      }

      if (block.type === "repeat" || block.type === "while") {
        return { ...block, body: updateLoopTimes(block.body, blockId, value, clamp) };
      }

      return block;
    });

  const updateMoveDirection = (blocks, blockId, direction) =>
    blocks.map((block) => {
      if (block.id === blockId) {
        return { ...block, direction };
      }

      if (block.type === "repeat" || block.type === "while") {
        return { ...block, body: updateMoveDirection(block.body, blockId, direction) };
      }

      return block;
    });

  const updateBlockAngle = (blocks, blockId, angle, clamp = false) =>
    blocks.map((block) => {
      if (block.id === blockId) {
        if (!clamp) return { ...block, angle };

        const parsed = Number(angle);
        const safeValue = Number.isFinite(parsed) ? parsed : 0;
        return { ...block, angle: Math.min(Math.max(safeValue, -360), 360) };
      }

      if (block.type === "repeat" || block.type === "while") {
        return { ...block, body: updateBlockAngle(block.body, blockId, angle, clamp) };
      }

      return block;
    });

  const handleDragStart = (event) => {
    setActiveDrag(event.active.data.current);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDrag(null);

    if (running) return;

    const draggedBlock = active.data.current;
    if (!draggedBlock) return;

    if (draggedBlock.from === "program") {
      if (!over || over.id === "trash-zone") {
        setProgram((prev) => removeBlockById(prev, draggedBlock.blockId));
        setMessage("🗑 Block removed.");
        return;
      }

      const dropData = over.data.current;

      if (dropData?.type === "program-block") {
        setProgram((prev) => moveBlockBeforeTarget(prev, draggedBlock.blockId, dropData.blockId));
        setMessage("");
        return;
      }

      if (dropData?.containerId && (String(dropData.containerId).startsWith("body-") || dropData.containerId === "program-root")) {
        setProgram((prev) => moveBlockToContainerEnd(prev, draggedBlock.blockId, dropData.containerId));
        setMessage("");
      }

      return;
    }

    if (!over || over.id === "trash-zone") return;

    const dropData = over.data.current;
    const containerId = dropData?.containerId || over.id;

    const isConditionSlot = String(containerId).startsWith("condition-");
    const isBodySlot = containerId === "program-root" || String(containerId).startsWith("body-");

    if (draggedBlock.type === "true" && !isConditionSlot) {
      setMessage("⚠️ Το True μπαίνει μόνο μέσα στο condition του While.");
      return;
    }

    if (!["true"].includes(draggedBlock.type) && !isBodySlot && dropData?.type !== "program-block") {
      setMessage("⚠️ Αυτό το block δεν μπαίνει σε αυτό το κενό.");
      return;
    }

    if (dropData?.type === "program-block") {
      setProgram((prev) => {
        const targetLocation = findBlockLocation(prev, dropData.blockId);
        if (!targetLocation) return prev;
        return insertBlockInContainer(prev, targetLocation.containerId, makeBlock(draggedBlock), targetLocation.index);
      });
      setMessage("");
      return;
    }

    setProgram((prev) => addBlockToContainer(prev, containerId, makeBlock(draggedBlock)));
    setMessage("");
  };

  const changeLevel = (newLevel) => {
    if (running) return;
    if (!isLevelUnlocked(newLevel)) {
      setMessage("🔒 Complete the previous level first.");
      return;
    }
    setLevel(newLevel);
  };

  const clearProgram = () => {
    if (running) return;
    stopRequestedRef.current = false;
    resetLevelState(level);
  };

  const expandProgram = () => {
    const expanded = [];

    const expandBlock = (block) => {
      if (block.type === "repeat") {
        for (let i = 0; i < Number(block.times || 1); i++) {
          block.body.forEach(expandBlock);
        }
        return;
      }

      if (block.type === "while") {
        if (block.condition?.type !== "true") return;

        for (let i = 0; i < MAX_WHILE_LOOPS; i++) {
          block.body.forEach(expandBlock);
        }
        return;
      }

      if (block.type === "true") return;

      expanded.push(block);
    };

    program.forEach(expandBlock);
    return expanded;
  };

  const stopProgram = () => {
    stopRequestedRef.current = true;
    setRunning(false);
    setBullet(null);
    setEnemyBullet(null);
    setMessage("⛔ Program stopped.");
  };

  const getDistance = (firstPoint, secondPoint) => {
    const dx = secondPoint.x - firstPoint.x;
    const dy = secondPoint.y - firstPoint.y;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const getRenderRangeOnAngle = (player, enemy, angle) => {
    const radians = (-angle * Math.PI) / 180;
    const rayX = Math.cos(radians);
    const rayY = Math.sin(radians);
    const enemyX = enemy.x - player.x;
    const enemyY = enemy.y - player.y;
    const projection = enemyX * rayX + enemyY * rayY;

    if (projection <= 0) return null;

    const distance = getDistance(player, enemy);
    const perpendicularDistance = Math.sqrt(Math.max(distance * distance - projection * projection, 0));

    if (perpendicularDistance > 38) return null;

    return Math.min(Math.ceil(projection + 45), 650);
  };

  const updateRenderSensor = (player, enemy, renderState) => {
    if (!renderState?.active) return null;

    if (renderState.lockedRange !== undefined && renderState.lockedRange !== null) {
      setCurrentShotRange(renderState.lockedRange);
      setRenderBeam({
        angle: renderState.angle,
        range: renderState.lockedRange,
        active: true,
        detected: true,
        locked: true,
      });
      return renderState.lockedRange;
    }

    const nextRange = getRenderRangeOnAngle(player, enemy, renderState.angle);

    if (nextRange === null) {
      setCurrentShotRange(currentLevel.range);
      setRenderBeam({ angle: renderState.angle, range: currentLevel.range, active: true, detected: false, locked: false });
      return currentLevel.range;
    }

    renderState.lockedRange = nextRange;
    setCurrentShotRange(nextRange);
    setRenderBeam({ angle: renderState.angle, range: nextRange, active: true, detected: true, locked: true });
    return nextRange;
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Drag some blocks first!");
      return;
    }

    stopRequestedRef.current = false;
    setRunning(true);
    setMessage("▶️ Running shooter program...");

    let angle = currentLevel.startAngle ?? 0;
    let hp = currentLevel.enemy.hp;
    let player = { ...currentLevel.player };
    let enemy = { ...currentLevel.enemy };
    let enemyPathIndex = 0;
    let enemyDirection = 1;
    let shotRange = currentLevel.range;
    let renderState = null;
    let enemyFireStep = 0;

    setCurrentAngle(angle);
    setPlayerPos(player);
    setEnemyPos(enemy);
    setEnemyHp(hp);
    setCurrentShotRange(shotRange);
    setRenderBeam(null);

    const expanded = expandProgram();

    for (let i = 0; i < expanded.length; i++) {
      if (stopRequestedRef.current) {
        setRunning(false);
        setBullet(null);
        setMessage("⛔ Program stopped.");
        return;
      }

      const block = expanded[i];

      await wait(300);

      if (stopRequestedRef.current) {
        setRunning(false);
        setBullet(null);
        setMessage("⛔ Program stopped.");
        return;
      }

      if (currentLevel.movingEnemy) {
        const movedEnemy = moveEnemyAlongPath(enemy, enemyPathIndex, enemyDirection);
        enemy = movedEnemy.enemy;
        enemyPathIndex = movedEnemy.pathIndex;
        enemyDirection = movedEnemy.direction;
        setEnemyPos(enemy);

        const renderedRange = updateRenderSensor(player, enemy, renderState);
        if (renderedRange !== null) shotRange = renderedRange;
      }

      if (block.type === "render") {
        const scanAngle = Number(block.angle ?? currentLevel.renderAngle ?? 0);
        renderState = { active: true, angle: scanAngle, lockedRange: null };
        const renderedRange = updateRenderSensor(player, enemy, renderState);
        if (renderedRange !== null) shotRange = renderedRange;
        setMessage(
          renderState.lockedRange !== null
            ? `📡 Render locked at ${scanAngle}°. Sensor range fixed to ${renderState.lockedRange}px. Now aim separately.`
            : `📡 Render ray enabled at ${scanAngle}°. Waiting to detect the target.`
        );
      }

      if (block.type === "angle") {
        angle = Number(block.angle ?? 0);
        setCurrentAngle(angle);
      }

      if (block.type === "move") {
        player = await animatePlayerMove(player, block.direction || "right");
        const renderedRange = updateRenderSensor(player, enemy, renderState);
        if (renderedRange !== null) shotRange = renderedRange;
      }

      if (block.type === "shoot") {
        const result = await animateShot(angle, player, enemy, enemyPathIndex, enemyDirection, shotRange, renderState);

        if (result.stopped || stopRequestedRef.current) {
          setRunning(false);
          setBullet(null);
          setEnemyBullet(null);
          setMessage("⛔ Program stopped.");
          return;
        }

        enemy = result.enemy;
        enemyPathIndex = result.pathIndex;
        enemyDirection = result.direction;
        shotRange = result.shotRange ?? shotRange;
        setEnemyPos(enemy);

        if (result.hit) {
          hp -= 1;
          setEnemyHp(hp);

          if (hp <= 0) {
            const score = calculateScore();
            unlockNextLevel();
            setMessage(`🎯 Target defeated! Score: ${score}`);
            await saveProgress("completed", score, expanded.length);
            setRunning(false);
            return;
          }
        }
      }

      if (currentLevel.enemyShooter) {
        enemyFireStep += 1;
        const shouldFire = enemyFireStep % (currentLevel.enemyFireEvery || 1) === 0;

        if (shouldFire) {
          const enemyShot = await animateEnemyShot(enemy, player, enemyPathIndex, enemyDirection, renderState);

          if (enemyShot.stopped || stopRequestedRef.current) {
            setRunning(false);
            setBullet(null);
            setEnemyBullet(null);
            setMessage("⛔ Program stopped.");
            return;
          }

          enemy = enemyShot.enemy;
          enemyPathIndex = enemyShot.pathIndex;
          enemyDirection = enemyShot.direction;
          setEnemyPos(enemy);

          const renderedRange = updateRenderSensor(player, enemy, renderState);
          if (renderedRange !== null) shotRange = renderedRange;

          if (enemyShot.hitPlayer) {
            setMessage("💀 Enemy hit you! Move away first, then render and shoot.");
            await saveProgress("failed", 0, expanded.length);
            setRunning(false);
            return;
          }
        }
      }
    }

    setMessage(`⚠️ Program finished. Enemy HP left: ${hp}`);
    await saveProgress("failed", 0, expanded.length);
    setRunning(false);
  };

  const getMoveDelta = (direction) => {
    const step = 80;

    switch (direction) {
      case "left":
        return { dx: -step, dy: 0 };
      case "up":
        return { dx: 0, dy: -step };
      case "down":
        return { dx: 0, dy: step };
      case "right":
      default:
        return { dx: step, dy: 0 };
    }
  };

  const movePlayer = (player, direction) => {
    const { dx, dy } = getMoveDelta(direction);

    return {
      x: Math.min(Math.max(player.x + dx, 35), 615),
      y: Math.min(Math.max(player.y + dy, 35), 395),
    };
  };

  const animatePlayerMove = async (start, direction) => {
    const end = movePlayer(start, direction);
    const frames = 12;

    for (let frame = 1; frame <= frames; frame++) {
      if (stopRequestedRef.current) return start;

      const t = frame / frames;
      const eased = 1 - Math.pow(1 - t, 3);

      setPlayerPos({
        x: start.x + (end.x - start.x) * eased,
        y: start.y + (end.y - start.y) * eased,
      });

      await wait(18);
    }

    setPlayerPos(end);
    return end;
  };

  const moveEnemyAlongPath = (enemy, pathIndex, direction) => {
    const path = currentLevel.enemyPath;
    if (!path || path.length < 2) return { enemy, pathIndex, direction };

    const target = path[pathIndex + direction];
    const speed = currentLevel.enemySpeed || 6;
    const dx = target.x - enemy.x;
    const dy = target.y - enemy.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance <= speed) {
      const nextIndex = pathIndex + direction;
      let nextDirection = direction;

      if (nextIndex === path.length - 1) nextDirection = -1;
      if (nextIndex === 0) nextDirection = 1;

      return { enemy: { ...target }, pathIndex: nextIndex, direction: nextDirection };
    }

    return {
      enemy: {
        x: enemy.x + (dx / distance) * speed,
        y: enemy.y + (dy / distance) * speed,
      },
      pathIndex,
      direction,
    };
  };

  const isPlayerInsideEnemyRay = (enemy, player) => {
    const dangerPoint = currentLevel.enemyDangerPoint || currentLevel.player;
    const dx = dangerPoint.x - enemy.x;
    const dy = dangerPoint.y - enemy.y;
    const distanceToDanger = Math.sqrt(dx * dx + dy * dy) || 1;
    const rayX = dx / distanceToDanger;
    const rayY = dy / distanceToDanger;
    const playerX = player.x - enemy.x;
    const playerY = player.y - enemy.y;
    const projection = playerX * rayX + playerY * rayY;

    if (projection <= 0 || projection > (currentLevel.enemyShotRange || 520)) return false;

    const playerDistance = Math.sqrt(playerX * playerX + playerY * playerY);
    const perpendicularDistance = Math.sqrt(Math.max(playerDistance * playerDistance - projection * projection, 0));

    return perpendicularDistance < 34;
  };

  const animateEnemyShot = async (initialEnemy, player, initialPathIndex, initialDirection, renderState) => {
    let enemy = { ...initialEnemy };
    let pathIndex = initialPathIndex;
    let direction = initialDirection;
    const dangerPoint = currentLevel.enemyDangerPoint || currentLevel.player;
    const totalDx = dangerPoint.x - enemy.x;
    const totalDy = dangerPoint.y - enemy.y;
    const totalDistance = Math.sqrt(totalDx * totalDx + totalDy * totalDy) || 1;
    const dx = totalDx / totalDistance;
    const dy = totalDy / totalDistance;
    const maxRange = currentLevel.enemyShotRange || 520;
    let x = enemy.x;
    let y = enemy.y;
    let travelled = 0;

    setMessage("🤖 Enemy shooting! Dodge before you render.");

    while (travelled <= maxRange) {
      if (stopRequestedRef.current) {
        setEnemyBullet(null);
        return { hitPlayer: false, enemy, pathIndex, direction, stopped: true };
      }

      x += dx * 12;
      y += dy * 12;
      travelled += 12;

      if (currentLevel.movingEnemy) {
        const movedEnemy = moveEnemyAlongPath(enemy, pathIndex, direction);
        enemy = movedEnemy.enemy;
        pathIndex = movedEnemy.pathIndex;
        direction = movedEnemy.direction;
        setEnemyPos(enemy);
        updateRenderSensor(player, enemy, renderState);
      }

      setEnemyBullet({ x, y });
      await wait(16);

      const distanceToPlayer = Math.sqrt(Math.pow(x - player.x, 2) + Math.pow(y - player.y, 2));
      if (distanceToPlayer < 26 || isPlayerInsideEnemyRay(initialEnemy, player)) {
        setEnemyBullet(null);
        return { hitPlayer: true, enemy, pathIndex, direction };
      }

      if (x < 0 || x > 650 || y < 0 || y > 430) {
        setEnemyBullet(null);
        return { hitPlayer: false, enemy, pathIndex, direction };
      }
    }

    setEnemyBullet(null);
    return { hitPlayer: false, enemy, pathIndex, direction };
  };

  const animateShot = async (angle, start, initialEnemy, initialPathIndex, initialDirection, shotRange, renderState) => {
    let enemy = { ...initialEnemy };
    let pathIndex = initialPathIndex;
    let direction = initialDirection;

    const radians = (-angle * Math.PI) / 180;
    const dx = Math.cos(radians);
    const dy = Math.sin(radians);

    let x = start.x;
    let y = start.y;
    let travelled = 0;

    while (travelled <= shotRange) {
      if (stopRequestedRef.current) {
        setBullet(null);
        return { hit: false, enemy, pathIndex, direction, shotRange, stopped: true };
      }

      x += dx * 14;
      y += dy * 14;
      travelled += 14;

      if (currentLevel.movingEnemy) {
        const movedEnemy = moveEnemyAlongPath(enemy, pathIndex, direction);
        enemy = movedEnemy.enemy;
        pathIndex = movedEnemy.pathIndex;
        direction = movedEnemy.direction;
        setEnemyPos(enemy);

        const renderedRange = updateRenderSensor(start, enemy, renderState);
        if (renderedRange !== null) shotRange = renderedRange;
      }

      setBullet({ x, y });
      await wait(18);

      const distance = Math.sqrt(Math.pow(x - enemy.x, 2) + Math.pow(y - enemy.y, 2));

      if (distance < 32) {
        setBullet(null);
        setMessage("✅ Hit!");
        await wait(250);
        return { hit: true, enemy, pathIndex, direction, shotRange };
      }

      if (x < 0 || x > 650 || y < 0 || y > 430) {
        setBullet(null);
        setMessage("❌ Miss!");
        await wait(250);
        return { hit: false, enemy, pathIndex, direction, shotRange };
      }
    }

    setBullet(null);
    setMessage("❌ Out of range!");
    await wait(250);
    return { hit: false, enemy, pathIndex, direction, shotRange };
  };

  const calculateScore = () =>
    calculateEfficiencyScore({
      completed: true,
      sourceBlocks: countSourceBlocks(program),
      optimalBlocks: currentLevel.optimalBlocks,
    });

  const unlockNextLevel = () => {
    setUnlockedLevel((prev) => {
      const available = Object.keys(activeLevels).map(Number).filter(Number.isFinite);
      const maxLevel = available.length ? Math.max(...available) : 10;
      const next = Math.min(Math.max(prev, Number(level) + 1), maxLevel);
      if (progressStorageKey) localStorage.setItem(progressStorageKey, String(next));
      return next;
    });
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
          game: "target shooter",
          level,
          title: customGameTitle || "Target Shooter",
          hintNumber: hintsUsed + 1,
          previousHint: aiHint || "",
          blocks: program,
          blocksUsed: countSourceBlocks(program),
          optimalBlocks: currentLevel.optimalBlocks,
          currentPosition: playerPos,
          collected: Math.max(currentLevel.enemy.hp - enemyHp, 0),
          target: { enemy: enemyPos, enemyHp, requiredHp: currentLevel.enemy.hp },
          lastMessage: message,
          mapInfo: {
            currentAngle,
            shotRange: currentShotRange,
            enemy: currentLevel.enemy,
            enemyPos,
            playerPos,
            movingEnemy: currentLevel.movingEnemy,
            allowWhile: (currentLevel.allowed || []).includes("while"),
            renderAngle: currentLevel.renderAngle,
            renderBeam,
            allowedBlocks: currentLevel.allowed || [],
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

  const saveProgress = async (status, score, expandedCommandsUsed) => {
    const user = auth.currentUser;
    if (!user || !taskId) return;

    const userSnap = await getDoc(doc(db, "users", user.uid));
    const taskSnap = await getDoc(doc(db, "tasks", taskId));

    await addDoc(collection(db, "progress"), {
      studentId: user.uid,
      studentName: userSnap.exists() ? userSnap.data().name : "",
      taskId,
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Target Shooter",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      activityType: isCustomShooter ? "custom-shooter" : "shooter",
      level,
      status,
      score,
      commandsUsed: countSourceBlocks(program),
      expandedCommandsUsed,
      completedAt: Date.now(),
    });
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  if (loadingCustomGame) {
    return <div style={styles.page}>Loading game...</div>;
  }

  const playerHearts = currentLevel.enemyShooter ? "♥" : "SAFE";
  const enemyHearts = "♥".repeat(Math.max(enemyHp, 0)) + "♡".repeat(Math.max(currentLevel.enemy.hp - enemyHp, 0));
  const renderStatusText = renderBeam
    ? renderBeam.locked
      ? `LOCKED ${currentShotRange}px`
      : renderBeam.detected
        ? "TARGET FOUND"
        : "SCANNING"
    : "OFF";

  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div style={styles.page}>
        <div style={styles.header}>
          <h1>{customGameTitle || "Target Shooter"} 🎯</h1>
          <p>Program your shooter, scan with Render Ray, dodge enemy fire, and destroy the robot.</p>
          {!isCustomShooter && (
            <button type="button" onClick={showBlockExplanationsAgain} style={{ border: "none", borderRadius: "999px", padding: "9px 13px", background: "rgba(219,234,254,.16)", color: "#bfdbfe", fontWeight: "bold", cursor: "pointer" }}>
              Show block explanations again
            </button>
          )}

          <div style={styles.levelButtons}>
            {Object.keys(activeLevels).map((l) => {
              const levelNumber = Number(l);
              const locked = !isLevelUnlocked(levelNumber);

              return (
                <button
                  key={l}
                  style={level === levelNumber ? styles.activeLevelBtn : locked ? styles.lockedLevelBtn : styles.levelBtn}
                  disabled={locked || running}
                  onClick={() => changeLevel(levelNumber)}
                >
                  {locked ? "🔒 " : ""}Level {levelNumber}
                </button>
              );
            })}
          </div>
        </div>


        {blockIntro.length > 0 && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.55)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
            <div style={{ width: "min(540px, 100%)", maxHeight: "85vh", overflowY: "auto", background: "white", borderRadius: "24px", padding: "26px", boxShadow: "0 24px 70px rgba(0,0,0,.25)", color: "#111827", textAlign: "left", position: "relative" }}>
              <button type="button" onClick={closeBlockIntro} style={{ position: "absolute", right: "16px", top: "12px", border: "none", background: "transparent", fontSize: "28px", cursor: "pointer", color: "#6b7280" }}>×</button>
              <div style={{ color: "#0891b2", fontWeight: "900", fontSize: "13px", letterSpacing: "1px", marginBottom: "14px" }}>BLOCK EXPLANATIONS</div>
              {blockIntro.map((explanation) => (
                <div key={explanation.key} style={{ padding: "14px 0", borderTop: "1px solid #e5e7eb" }}>
                  <div style={{ fontSize: "34px", marginBottom: "6px" }}>{explanation.icon}</div>
                  <h2 style={{ margin: "0 0 8px", fontSize: "24px" }}>{explanation.title}</h2>
                  <p style={{ margin: 0, color: "#374151", lineHeight: 1.55 }}>{explanation.text}</p>
                </div>
              ))}
              <button type="button" onClick={closeBlockIntro} style={{ marginTop: "20px", width: "100%", border: "none", borderRadius: "14px", padding: "13px", background: "#0891b2", color: "white", fontWeight: "bold", cursor: "pointer" }}>Got it</button>
            </div>
          </div>
        )}

        <div style={styles.layout}>
          <div style={styles.gameCard}>
            <div style={styles.gameArea}>
              <div style={styles.arenaGrid} />
              <div style={styles.arenaGlowTop} />
              <div style={styles.arenaGlowBottom} />

              {currentLevel.enemyPath && currentLevel.enemyPath.length >= 2 && (
                <div
                  style={{
                    ...styles.pathLine,
                    left: currentLevel.enemyPath[0].x,
                    top: currentLevel.enemyPath[0].y,
                    width: getDistance(currentLevel.enemyPath[0], currentLevel.enemyPath[1]),
                    transform: `rotate(${Math.atan2(currentLevel.enemyPath[1].y - currentLevel.enemyPath[0].y, currentLevel.enemyPath[1].x - currentLevel.enemyPath[0].x)}rad)`,
                  }}
                />
              )}

              {currentLevel.enemyPath?.map((point, index) => (
                <div key={`path-${index}`} style={{ ...styles.pathPoint, left: point.x - 9, top: point.y - 9 }}>
                  {index === 0 ? "A" : "B"}
                </div>
              ))}

              <div style={{ ...styles.playerAura, left: playerPos.x - 36, top: playerPos.y - 36 }} />
              <img
                src="/images/player.png"
                alt="player"
                style={{
                  ...styles.player,
                  left: playerPos.x - 25,
                  top: playerPos.y - 25,
                }}
              />
              <div style={{ ...styles.playerNameTag, left: playerPos.x - 30, top: playerPos.y + 34 }}>YOU</div>

              <div
                style={{
                  ...styles.rangeLine,
                  width: currentLevel.range,
                  left: playerPos.x,
                  top: playerPos.y,
                  transform: `rotate(${-currentAngle}deg)`,
                }}
              />

              {currentLevel.enemyShooter && (
                <div
                  style={{
                    ...styles.enemyDangerLine,
                    width: currentLevel.enemyShotRange || 520,
                    left: enemyPos.x,
                    top: enemyPos.y,
                    transform: `rotate(${Math.atan2((currentLevel.enemyDangerPoint || currentLevel.player).y - enemyPos.y, (currentLevel.enemyDangerPoint || currentLevel.player).x - enemyPos.x)}rad)`,
                  }}
                />
              )}

              {renderBeam && (
                <div
                  style={{
                    ...styles.renderBeamLine,
                    ...(renderBeam.detected ? styles.renderBeamDetected : styles.renderBeamLost),
                    width: renderBeam.range,
                    left: playerPos.x,
                    top: playerPos.y,
                    transform: `rotate(${-renderBeam.angle}deg)`,
                  }}
                />
              )}

              <div
                style={{
                  ...styles.angleLine,
                  left: playerPos.x,
                  top: playerPos.y,
                  transform: `rotate(${-currentAngle}deg)`,
                }}
              />

              <div style={{ ...styles.enemyAura, left: enemyPos.x - 40, top: enemyPos.y - 40 }} />
              <div style={{ ...styles.enemyHpBarOuter, left: enemyPos.x - 34, top: enemyPos.y - 49 }}>
                <div style={{ ...styles.enemyHpBarInner, width: `${Math.max(enemyHp, 0) / currentLevel.enemy.hp * 100}%` }} />
              </div>
              <img
                src="/images/enemy.png"
                alt="enemy"
                style={{
                  ...styles.enemy,
                  left: enemyPos.x - 30,
                  top: enemyPos.y - 30,
                }}
              />
              <div style={{ ...styles.enemyNameTag, left: enemyPos.x - 34, top: enemyPos.y + 36 }}>ENEMY</div>

              {bullet && <div style={{ ...styles.bullet, left: bullet.x - 6, top: bullet.y - 6 }} />}
              {enemyBullet && <div style={{ ...styles.enemyBullet, left: enemyBullet.x - 6, top: enemyBullet.y - 6 }} />}

            </div>

            <div style={styles.infoBox}>
                <div style={styles.hudTitle}>MISSION HUD</div>
                <div style={styles.missionTitle}>{currentLevel.title}</div>
                <div style={styles.missionGoal}>{currentLevel.goal}</div>
                <div style={styles.hudRow}>
                  <span>Player</span>
                  <strong style={styles.playerHearts}>{playerHearts}</strong>
                </div>
                <div style={styles.hudRow}>
                  <span>Enemy</span>
                  <strong style={styles.enemyHearts}>{enemyHearts}</strong>
                </div>
                <div style={styles.hudGrid}>
                  <div style={styles.hudMiniCard}>
                    <span>ANGLE</span>
                    <strong>{currentAngle}°</strong>
                  </div>
                  <div style={styles.hudMiniCard}>
                    <span>RANGE</span>
                    <strong>{currentShotRange}px</strong>
                  </div>
                </div>
                <div style={{ ...styles.renderStatusPill, ...(renderBeam?.locked ? styles.renderLockedPill : renderBeam ? styles.renderScanningPill : {}) }}>
                  📡 {renderStatusText}
                </div>
                {currentLevel.renderAngle !== undefined && (
                  <div style={styles.hudTip}>Suggested render angle: <strong>{currentLevel.renderAngle}°</strong></div>
                )}
                {currentLevel.enemyShooter && (
                  <div style={styles.dangerTip}>⚠ Enemy fires on the red lane. Move first!</div>
                )}
              </div>


            <p style={styles.message}>{message}</p>
          </div>

          <div style={styles.panel}>
            <h2>Block Palette</h2>

            <div style={styles.angleBox}>
              <p style={styles.smallHelp}>Render Ray is a sensor. It measures target range, but Set Angle still controls your weapon. In combat levels, move out of the red lane first.</p>
            </div>

            <div style={styles.paletteList}>
              {paletteBlocks.map((block, index) => (
                <DraggablePaletteBlock
                  key={`${block.label}-${index}-${block.angle ?? "none"}`}
                  id={`palette-${block.label}-${index}`}
                  block={block}
                />
              ))}
            </div>
          </div>

          <div style={styles.panel}>
            <h2>My Program</h2>

            <DroppableArea id="program-root">
              {program.length === 0 ? (
                <p style={styles.emptyProgram}>Drop blocks here.</p>
              ) : (
                program.map((block) => (
                  <ProgramBlock
                    key={block.id}
                    block={block}
                    setProgram={setProgram}
                    updateLoopTimes={updateLoopTimes}
                    updateMoveDirection={updateMoveDirection}
                    updateBlockAngle={updateBlockAngle}
                  />
                ))
              )}
            </DroppableArea>

            <TrashZone />

            <div style={styles.actions}>
              <button style={styles.runBtn} onClick={runProgram} disabled={running}>▶ Run</button>
              <button style={styles.stopBtn} onClick={stopProgram} disabled={!running}>⛔ Stop</button>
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

      <DragOverlay>
        {activeDrag ? (
          <div style={styles.dragOverlayBlock}>
            {activeDrag.symbol || "⬚"} {activeDrag.label || activeDrag.type}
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
    ...(block.type === "while" ? styles.whileDragBlock : {}),
    ...(block.type === "shoot" ? styles.shootDragBlock : {}),
    ...(block.type === "angle" ? styles.angleDragBlock : {}),
    ...(block.type === "move" ? styles.directionDragBlock : {}),
    ...(block.type === "render" ? styles.renderDragBlock : {}),
    ...(block.type === "true" ? styles.trueDragBlock : {}),
    opacity: isDragging ? 0.35 : 1,
  };

  return <button ref={setNodeRef} style={style} {...listeners} {...attributes}>{block.symbol} {block.label}</button>;
}

function DroppableArea({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { containerId: id } });

  return (
    <div ref={setNodeRef} style={{ ...styles.dropZone, ...(isOver ? styles.dropZoneActive : {}) }}>
      {children}
    </div>
  );
}

function TrashZone() {
  const { setNodeRef, isOver } = useDroppable({ id: "trash-zone" });
  return (
    <div ref={setNodeRef} style={{ ...styles.trashZone, ...(isOver ? styles.trashZoneActive : {}) }}>
      🗑 Drag a program block here, or drag it outside the program, to remove it.
    </div>
  );
}

function ProgramBlock({ block, setProgram, updateLoopTimes, updateMoveDirection, updateBlockAngle }) {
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
    <span style={styles.dragHandle} title="Drag block" {...listeners} {...attributes}>☰</span>
  );
  if (block.type === "repeat" || block.type === "while") {
    const isWhile = block.type === "while";

    return (
      <div ref={setBlockRefs} style={{ ...(isWhile ? styles.programWhileBlock : styles.programRepeatBlock), ...dragStyle }}>
        <div style={isWhile ? styles.whileHeader : styles.repeatHeader}>
          {dragHandle}
          {isWhile ? (
  <>♾️ While</>
) : (
  <>
    🔁 Repeat{" "}
    <input
      type="number"
      min="1"
      max="50"
      value={block.times ?? ""}
      onChange={(e) =>
        setProgram((prev) => updateLoopTimes(prev, block.id, e.target.value))
      }
      onBlur={(e) =>
        setProgram((prev) => updateLoopTimes(prev, block.id, e.target.value, true))
      }
      style={styles.repeatInputInline}
    />{" "}
    times
  </>
)}
        </div>

        {isWhile && (
          <div style={styles.conditionRow}>
            <span style={styles.slotLabel}>condition</span>
            <InlineDropZone id={`condition-${block.id}`} kind="condition">
              {block.condition ? (
                <InlineBlock block={block.condition} />
              ) : (
                <span style={styles.emptySlot}>Drop True here</span>
              )}
            </InlineDropZone>
          </div>
        )}

        <RepeatDropZone id={`body-${block.id}`} isWhile={isWhile}>
          {block.body.length === 0 ? (
            <p style={styles.emptyProgram}>Drop blocks inside {isWhile ? "while" : "repeat"}.</p>
          ) : (
            block.body.map((inner) => (
              <ProgramBlock
                key={inner.id}
                block={inner}
                setProgram={setProgram}
                updateLoopTimes={updateLoopTimes}
                updateMoveDirection={updateMoveDirection}
                updateBlockAngle={updateBlockAngle}
              />
            ))
          )}
        </RepeatDropZone>
      </div>
    );
  }

  if (block.type === "move") {
    return (
      <div ref={setBlockRefs} style={{ ...styles.programBlock, ...styles.moveProgramBlock, ...dragStyle }}>
        {dragHandle}
        🚶 Move{" "}
        <select
          value={block.direction || "right"}
          onChange={(e) =>
            setProgram((prev) => updateMoveDirection(prev, block.id, e.target.value))
          }
          style={styles.moveSelect}
        >
          <option value="right">Right ➡️</option>
          <option value="left">Left ⬅️</option>
          <option value="up">Up ⬆️</option>
          <option value="down">Down ⬇️</option>
        </select>
      </div>
    );
  }



  if (block.type === "angle" || block.type === "render") {
    const isRender = block.type === "render";

    return (
      <div
        ref={setBlockRefs}
        style={{
          ...styles.programBlock,
          ...(isRender ? styles.renderProgramBlock : styles.angleProgramBlock),
          ...dragStyle,
        }}
      >
        {dragHandle}
        {block.symbol} {block.label}{" "}
        <input
          type="number"
          min="-360"
          max="360"
          value={block.angle ?? ""}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) =>
            setProgram((prev) => updateBlockAngle(prev, block.id, e.target.value))
          }
          onBlur={(e) =>
            setProgram((prev) => updateBlockAngle(prev, block.id, e.target.value, true))
          }
          style={styles.angleInputInline}
        />
        <span>°</span>
      </div>
    );
  }

  return (
    <div
      ref={setBlockRefs}
      style={{
        ...styles.programBlock,
        ...(block.type === "shoot" ? styles.shootProgramBlock : {}),
        ...(block.type === "angle" ? styles.angleProgramBlock : {}),
        ...(block.type === "render" ? styles.renderProgramBlock : {}),
        ...(block.type === "true" ? styles.trueProgramBlock : {}),
        ...dragStyle,
      }}
    >
      {dragHandle}
      {block.symbol} {block.label}
    </div>
  );
}

function InlineDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { containerId: id } });

  return (
    <div ref={setNodeRef} style={{ ...styles.inlineDropZone, ...(isOver ? styles.inlineDropZoneActive : {}) }}>
      {children}
    </div>
  );
}

function InlineBlock({ block }) {
  return (
    <span
      style={{
        ...styles.inlineBlock,
        ...(block.type === "true" ? styles.trueInlineBlock : {}),
        ...(block.type === "direction" ? styles.directionInlineBlock : {}),
      }}
    >
      {block.symbol} {block.label}
    </span>
  );
}

function RepeatDropZone({ id, children, isWhile = false }) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { containerId: id } });

  return (
    <div
      ref={setNodeRef}
      style={{
        ...styles.repeatDropZone,
        ...(isWhile ? styles.whileDropZone : {}),
        ...(isOver ? styles.dropZoneActive : {}),
      }}
    >
      {children}
    </div>
  );
}

const styles = {
  page: { minHeight: "100vh", background: "radial-gradient(circle at top left, #1e3a8a 0, #0f172a 38%, #020617 100%)", color: "#e5e7eb", padding: "30px", fontFamily: "Arial, sans-serif" },
  header: { textAlign: "center", marginBottom: "25px", color: "white" },
  devModeBox: { display: "flex", justifyContent: "center", alignItems: "center", gap: "12px", marginTop: "15px", flexWrap: "wrap" },
  unlockOverlay: { position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(2,6,23,.62)", backdropFilter: "blur(5px)", zIndex: 9998, padding: "20px" },
  unlockPopup: { position: "relative", width: "min(430px, 92vw)", background: "radial-gradient(circle at 50% 0%, rgba(34,211,238,.28), rgba(15,23,42,.98) 48%, #020617 100%)", border: "1px solid rgba(103,232,249,.55)", boxShadow: "0 0 42px rgba(34,211,238,.35), 0 30px 80px rgba(0,0,0,.55)", borderRadius: "28px", padding: "34px 28px 28px", textAlign: "center", color: "#e0f2fe", overflow: "hidden" },
  unlockCloseBtn: { position: "absolute", right: "14px", top: "12px", width: "32px", height: "32px", borderRadius: "50%", border: "1px solid rgba(148,163,184,.35)", background: "rgba(15,23,42,.8)", color: "#e5e7eb", cursor: "pointer", fontSize: "22px", lineHeight: "26px", fontWeight: "bold" },
  unlockIcon: { width: "86px", height: "86px", margin: "0 auto 14px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "46px", background: "rgba(8,145,178,.24)", border: "1px solid rgba(103,232,249,.5)", boxShadow: "0 0 28px rgba(34,211,238,.45)" },
  unlockKicker: { color: "#67e8f9", fontSize: "13px", fontWeight: "900", letterSpacing: "2px", marginBottom: "6px" },
  unlockTitle: { margin: "0 0 10px", fontSize: "34px", color: "white", textShadow: "0 0 18px rgba(34,211,238,.55)" },
  unlockText: { margin: "0 auto", color: "#cbd5e1", lineHeight: 1.5, maxWidth: "340px", fontSize: "15px" },
  unlockHint: { margin: "18px auto 0", display: "inline-block", padding: "9px 13px", borderRadius: "999px", background: "rgba(34,197,94,.16)", border: "1px solid rgba(134,239,172,.28)", color: "#bbf7d0", fontWeight: "900", fontSize: "13px" },
  devModeLabel: { background: "#111827", color: "white", padding: "10px 14px", borderRadius: "12px", fontWeight: "bold", cursor: "pointer", display: "flex", alignItems: "center", gap: "8px" },
  devModeBadge: { background: "#fef3c7", color: "#92400e", padding: "8px 12px", borderRadius: "999px", fontWeight: "bold", fontSize: "14px" },
  levelButtons: { display: "flex", justifyContent: "center", gap: "10px", marginTop: "15px", flexWrap: "wrap" },
  levelBtn: { background: "rgba(255,255,255,.12)", color: "#e5e7eb", border: "1px solid rgba(148,163,184,.35)", padding: "10px 16px", borderRadius: "999px", cursor: "pointer", fontWeight: "bold", backdropFilter: "blur(10px)" },
  activeLevelBtn: { background: "linear-gradient(135deg, #06b6d4, #2563eb)", color: "white", border: "1px solid rgba(255,255,255,.35)", padding: "10px 16px", borderRadius: "999px", cursor: "pointer", fontWeight: "bold", boxShadow: "0 0 22px rgba(37,99,235,.55)" },
  lockedLevelBtn: { background: "rgba(15,23,42,.65)", color: "#64748b", border: "1px solid rgba(100,116,139,.3)", padding: "10px 16px", borderRadius: "999px", cursor: "not-allowed", fontWeight: "bold" },
  layout: { display: "grid", gridTemplateColumns: "minmax(650px, 1fr) 320px 420px", gap: "24px", alignItems: "flex-start" },
  gameCard: { background: "rgba(15,23,42,.78)", padding: "25px", borderRadius: "26px", boxShadow: "0 24px 60px rgba(0,0,0,.45)", border: "1px solid rgba(148,163,184,.25)", backdropFilter: "blur(14px)" },
  gameArea: { width: "650px", height: "430px", maxWidth: "100%", background: "radial-gradient(circle at 70% 20%, rgba(14,165,233,.28), transparent 25%), linear-gradient(135deg, #0f172a, #111827 55%, #020617)", border: "2px solid rgba(56,189,248,.55)", borderRadius: "22px", position: "relative", overflow: "hidden", margin: "0 auto", boxShadow: "inset 0 0 40px rgba(14,165,233,.16), 0 0 35px rgba(14,165,233,.18)" },
  arenaGrid: { position: "absolute", inset: 0, backgroundImage: "linear-gradient(rgba(148,163,184,.13) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.13) 1px, transparent 1px)", backgroundSize: "40px 40px", opacity: .7, zIndex: 0 },
  arenaGlowTop: { position: "absolute", left: "-80px", top: "-80px", width: "240px", height: "240px", borderRadius: "50%", background: "rgba(34,211,238,.16)", filter: "blur(8px)", zIndex: 0 },
  arenaGlowBottom: { position: "absolute", right: "-100px", bottom: "-100px", width: "260px", height: "260px", borderRadius: "50%", background: "rgba(239,68,68,.12)", filter: "blur(10px)", zIndex: 0 },
 player: {
  position: "absolute",
  width: "60px",
  height: "60px",
  objectFit: "contain",
  zIndex: 3,
  transition: "left 0.12s linear, top 0.12s linear",
},

enemy: {
  position: "absolute",
  width: "60px",
  height: "60px",
  objectFit: "contain",
  zIndex: 5,
  transition: "left 0.12s linear, top 0.12s linear",
},
  playerAura: { position: "absolute", width: "72px", height: "72px", borderRadius: "50%", background: "radial-gradient(circle, rgba(34,211,238,.28), rgba(34,211,238,.04) 62%, transparent 70%)", border: "1px solid rgba(34,211,238,.25)", zIndex: 2 },
  enemyAura: { position: "absolute", width: "80px", height: "80px", borderRadius: "50%", background: "radial-gradient(circle, rgba(248,113,113,.28), rgba(248,113,113,.04) 62%, transparent 70%)", border: "1px solid rgba(248,113,113,.28)", zIndex: 2 },
  playerNameTag: { position: "absolute", minWidth: "60px", textAlign: "center", color: "#67e8f9", fontSize: "11px", fontWeight: "900", letterSpacing: "1px", zIndex: 6, textShadow: "0 0 8px rgba(34,211,238,.8)" },
  enemyNameTag: { position: "absolute", minWidth: "68px", textAlign: "center", color: "#fca5a5", fontSize: "11px", fontWeight: "900", letterSpacing: "1px", zIndex: 6, textShadow: "0 0 8px rgba(239,68,68,.8)" },
  enemyHpBarOuter: { position: "absolute", width: "68px", height: "8px", borderRadius: "999px", overflow: "hidden", background: "rgba(15,23,42,.8)", border: "1px solid rgba(248,113,113,.6)", zIndex: 7 },
  enemyHpBarInner: { height: "100%", background: "linear-gradient(90deg, #fb7185, #ef4444)", borderRadius: "999px", transition: "width .18s ease" },
  bullet: { position: "absolute", width: "12px", height: "12px", borderRadius: "50%", background: "#22d3ee", boxShadow: "0 0 14px rgba(34,211,238,.95), 0 0 28px rgba(34,211,238,.45)", zIndex: 8 },
  enemyBullet: { position: "absolute", width: "13px", height: "13px", borderRadius: "50%", background: "#ef4444", boxShadow: "0 0 15px rgba(239,68,68,1), 0 0 32px rgba(239,68,68,.55)", zIndex: 8 },
  angleLine: { position: "absolute", width: "130px", height: "3px", background: "linear-gradient(90deg, #e0f2fe, transparent)", transformOrigin: "left center", zIndex: 3, boxShadow: "0 0 10px rgba(224,242,254,.6)" },
  rangeLine: { position: "absolute", height: "2px", background: "rgba(148,163,184,.24)", transformOrigin: "left center", zIndex: 1 },
  enemyDangerLine: { position: "absolute", height: "7px", background: "linear-gradient(90deg, rgba(239,68,68,.75), rgba(239,68,68,.08))", transformOrigin: "left center", zIndex: 1, boxShadow: "0 0 18px rgba(239,68,68,.55)", borderRadius: "999px" },
  renderBeamLine: { position: "absolute", height: "6px", transformOrigin: "left center", zIndex: 4, boxShadow: "0 0 18px rgba(8,145,178,.7)", borderRadius: "999px" },
  renderBeamDetected: { background: "linear-gradient(90deg, rgba(34,211,238,.95), rgba(59,130,246,.15))" },
  renderBeamLost: { background: "linear-gradient(90deg, rgba(248,113,113,.8), rgba(248,113,113,.1))" },
  pathLine: { position: "absolute", height: "3px", background: "linear-gradient(90deg, rgba(168,85,247,.7), rgba(34,211,238,.7))", transformOrigin: "left center", zIndex: 1, boxShadow: "0 0 12px rgba(168,85,247,.45)" },
  pathPoint: { position: "absolute", width: "18px", height: "18px", borderRadius: "50%", background: "rgba(124,58,237,.95)", color: "white", fontSize: "10px", fontWeight: "900", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2, boxShadow: "0 0 14px rgba(168,85,247,.65)", border: "1px solid rgba(255,255,255,.55)" },
  infoBox: { margin: "16px auto 0", maxWidth: "650px", background: "rgba(2,6,23,.74)", color: "#e5e7eb", padding: "14px", borderRadius: "18px", fontSize: "13px", border: "1px solid rgba(56,189,248,.35)", boxShadow: "0 12px 30px rgba(0,0,0,.28)", backdropFilter: "blur(10px)" },
  hudTitle: { fontSize: "12px", fontWeight: "900", letterSpacing: "1.5px", color: "#67e8f9", marginBottom: "8px" },
  missionTitle: { color: "white", fontSize: "15px", fontWeight: "900", marginBottom: "4px" },
  missionGoal: { color: "#cbd5e1", fontSize: "12px", lineHeight: 1.45, marginBottom: "10px" },
  hudRow: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 0", borderBottom: "1px solid rgba(148,163,184,.18)" },
  playerHearts: { color: "#22d3ee", letterSpacing: "2px" },
  enemyHearts: { color: "#fb7185", letterSpacing: "2px" },
  hudGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "10px" },
  hudMiniCard: { background: "rgba(15,23,42,.72)", border: "1px solid rgba(148,163,184,.22)", borderRadius: "12px", padding: "8px", display: "grid", gap: "3px" },
  renderStatusPill: { marginTop: "10px", padding: "8px 10px", borderRadius: "999px", background: "rgba(100,116,139,.25)", color: "#cbd5e1", fontWeight: "900", textAlign: "center", fontSize: "12px", letterSpacing: ".5px" },
  renderLockedPill: { background: "rgba(34,197,94,.18)", color: "#86efac", boxShadow: "0 0 14px rgba(34,197,94,.2)" },
  renderScanningPill: { background: "rgba(8,145,178,.2)", color: "#67e8f9", boxShadow: "0 0 14px rgba(8,145,178,.24)" },
  hudTip: { marginTop: "8px", color: "#c4b5fd", fontSize: "12px" },
  dangerTip: { marginTop: "8px", background: "rgba(239,68,68,.16)", color: "#fecaca", border: "1px solid rgba(239,68,68,.28)", padding: "7px", borderRadius: "10px", fontSize: "12px", fontWeight: "bold" },
  devPill: { marginTop: "8px", display: "inline-block", background: "rgba(251,191,36,.14)", color: "#fde68a", border: "1px solid rgba(251,191,36,.25)", padding: "5px 8px", borderRadius: "999px", fontSize: "11px", fontWeight: "900" },
  panel: { background: "rgba(15,23,42,.82)", color: "#e5e7eb", padding: "25px", borderRadius: "26px", boxShadow: "0 24px 60px rgba(0,0,0,.4)", border: "1px solid rgba(148,163,184,.22)", backdropFilter: "blur(14px)" },
  angleBox: { background: "rgba(8,145,178,.12)", border: "1px solid rgba(34,211,238,.22)", padding: "15px", borderRadius: "16px", marginBottom: "15px" },
  label: { display: "block", fontWeight: "bold", marginBottom: "6px" },
  input: { width: "100%", padding: "11px", marginBottom: "10px", borderRadius: "10px", border: "1px solid #c7d2fe" },
  smallHelp: { color: "#cbd5e1", fontSize: "14px" },
  paletteList: { display: "grid", gap: "12px" },
  dragBlock: { width: "100%", background: "#2563eb", color: "white", border: "none", padding: "13px", borderRadius: "14px", cursor: "grab", fontWeight: "bold", textAlign: "left", boxShadow: "0 5px 0 #1d4ed8", touchAction: "none" },
  repeatDragBlock: { background: "#f97316", boxShadow: "0 5px 0 #c2410c" },
  shootDragBlock: { background: "#dc2626", boxShadow: "0 5px 0 #991b1b" },
  moveDragBlock: { background: "#059669", boxShadow: "0 5px 0 #047857" },
  directionDragBlock: { background: "#0d9488", boxShadow: "0 5px 0 #0f766e" },
  trueDragBlock: { background: "#7c3aed", boxShadow: "0 5px 0 #5b21b6" },
  renderDragBlock: { background: "#0891b2", boxShadow: "0 5px 0 #0e7490" },
  dropZone: { minHeight: "430px", background: "rgba(2,6,23,.38)", border: "2px dashed rgba(148,163,184,.35)", borderRadius: "16px", padding: "16px", marginBottom: "20px" },
  dropZoneActive: { background: "#dbeafe", borderColor: "#2563eb" },
  emptyProgram: { color: "#94a3b8", textAlign: "center", fontWeight: "bold" },
  programBlock: { background: "#dbeafe", color: "#1e40af", padding: "10px 12px", borderRadius: "12px", marginBottom: "10px", fontWeight: "bold" },
  shootProgramBlock: { background: "#fee2e2", color: "#991b1b" },
  angleProgramBlock: { background: "#eef2ff", color: "#3730a3" },
  moveProgramBlock: { background: "#d1fae5", color: "#065f46", display: "flex", alignItems: "center", gap: "10px" },
  moveSelect: { background: "white", color: "#065f46", border: "1px solid #10b981", borderRadius: "8px", padding: "6px 10px", fontWeight: "bold", cursor: "pointer" },
  angleInputInline: { width: "72px", background: "white", color: "#155e75", border: "1px solid #0891b2", borderRadius: "8px", padding: "6px 8px", fontWeight: "bold", textAlign: "center" },
  directionProgramBlock: { background: "#ccfbf1", color: "#115e59" },
  trueProgramBlock: { background: "#ede9fe", color: "#5b21b6" },
  renderProgramBlock: { background: "#cffafe", color: "#155e75" },
  programRepeatBlock: { background: "#fff7ed", borderLeft: "7px solid #f97316", borderRadius: "14px", padding: "12px", marginBottom: "12px" },
  programWhileBlock: { background: "#f5f3ff", borderLeft: "7px solid #7c3aed", borderRadius: "14px", padding: "12px", marginBottom: "12px" },
  repeatHeader: { color: "#9a3412", fontWeight: "bold", marginBottom: "10px" },
  whileHeader: { color: "#5b21b6", fontWeight: "bold", marginBottom: "10px" },
  repeatInputInline: { width: "60px", padding: "4px", borderRadius: "6px", border: "1px solid #f97316", fontWeight: "bold", textAlign: "center" },
  conditionRow: { display: "flex", alignItems: "center", gap: "10px", margin: "10px 0" },
  slotLabel: { fontSize: "13px", fontWeight: "bold", opacity: 0.75, minWidth: "68px" },
  inlineDropZone: { minHeight: "34px", minWidth: "150px", background: "rgba(255,255,255,0.75)", border: "2px dashed #a78bfa", borderRadius: "10px", padding: "6px 8px", display: "flex", alignItems: "center" },
  inlineDropZoneActive: { background: "#dbeafe", borderColor: "#2563eb" },
  emptySlot: { color: "#6b7280", fontSize: "13px", fontWeight: "bold" },
  inlineBlock: { display: "inline-flex", alignItems: "center", gap: "6px", padding: "6px 10px", borderRadius: "999px", fontWeight: "bold" },
  trueInlineBlock: { background: "#ede9fe", color: "#5b21b6" },
  directionInlineBlock: { background: "#ccfbf1", color: "#115e59" },
  repeatDropZone: { minHeight: "70px", background: "white", border: "2px dashed #fdba74", borderRadius: "12px", padding: "12px", marginLeft: "14px" },
  whileDropZone: { borderColor: "#a78bfa" },
  actions: { display: "flex", gap: "10px", marginBottom: "18px" },
  runBtn: { flex: 1, background: "#16a34a", color: "white", border: "none", padding: "13px", borderRadius: "14px", cursor: "pointer", fontWeight: "bold" },
  stopBtn: { flex: 1, background: "#dc2626", color: "white", border: "none", padding: "13px", borderRadius: "14px", cursor: "pointer", fontWeight: "bold" },
  clearBtn: { flex: 1, background: "#6b7280", color: "white", border: "none", padding: "13px", borderRadius: "14px", cursor: "pointer", fontWeight: "bold" },
  hintBtn: { flex: 1, background: "#7c3aed", color: "white", border: "none", padding: "13px", borderRadius: "14px", cursor: "pointer", fontWeight: "bold" },
  aiHintBox: { marginTop: "-6px", marginBottom: "18px", padding: "13px", borderRadius: "14px", background: "rgba(124,58,237,.18)", border: "1px solid rgba(196,181,253,.45)", color: "#ede9fe" },
  aiHintText: { margin: "6px 0 0", lineHeight: 1.45 },
  message: { textAlign: "center", fontSize: "19px", fontWeight: "bold", marginTop: "18px", color: "#e0f2fe", minHeight: "26px", textShadow: "0 0 12px rgba(14,165,233,.4)" },
  backLink: { color: "#67e8f9", fontWeight: "bold" },
  dragPreview: { position: "fixed", left: "20px", bottom: "20px", background: "#111827", color: "white", padding: "12px 16px", borderRadius: "12px", fontWeight: "bold", pointerEvents: "none", zIndex: 9999 },
  dragHandle: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: "24px", height: "24px", marginRight: "8px", borderRadius: "7px", background: "rgba(255,255,255,.45)", cursor: "grab", userSelect: "none", touchAction: "none", flexShrink: 0 },
  trashZone: { marginTop: "12px", marginBottom: "18px", padding: "13px", borderRadius: "14px", border: "2px dashed rgba(239,68,68,.55)", background: "#fee2e2", color: "#991b1b", textAlign: "center", fontWeight: "bold", fontSize: "14px" },
  trashZoneActive: { background: "#fecaca", borderColor: "#ef4444", color: "#7f1d1d" },
  dragOverlayBlock: { background: "#111827", color: "white", padding: "12px 16px", borderRadius: "12px", fontWeight: "bold", boxShadow: "0 12px 30px rgba(0,0,0,.35)", pointerEvents: "none", maxWidth: "260px", whiteSpace: "nowrap" },
};
