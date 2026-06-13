import { useEffect, useMemo, useRef, useState } from "react";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";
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
const ALWAYS_UNLOCK_LEVELS = true;
const CANVAS_SIZE = 700;
const STEP = 50;
const STORAGE_KEY = "artistUnlockedLevel";

const LEVELS = [
  {
    id: 1,
    title: "Level 1 - First Line",
    goal: "Draw one red horizontal line.",
    start: { x: 300, y: 350, angle: 0 },
    maxExpanded: 3,
    allowed: ["moveForward", "penDown", "penColor"],
    target: [{ x1: 300, y1: 350, x2: 350, y2: 350, color: "#ef4444" }],
  },
  {
    id: 2,
    title: "Level 2 - Corner",
    goal: "Draw a blue L shape.",
    start: { x: 300, y: 350, angle: 0 },
    maxExpanded: 5,
    allowed: ["moveForward", "turnRight", "penDown", "penColor"],
    target: [
      { x1: 300, y1: 350, x2: 350, y2: 350, color: "#2563eb" },
      { x1: 350, y1: 350, x2: 350, y2: 400, color: "#2563eb" },
    ],
  },
  {
    id: 3,
    title: "Level 3 - Square",
    goal: "Draw a green square. Repeat will help here.",
    start: { x: 250, y: 250, angle: 0 },
    maxExpanded: 10,
    allowed: ["moveForward", "turnRight", "penDown", "penColor", "repeat"],
    target: [
      { x1: 250, y1: 250, x2: 300, y2: 250, color: "#16a34a" },
      { x1: 300, y1: 250, x2: 300, y2: 300, color: "#16a34a" },
      { x1: 300, y1: 300, x2: 250, y2: 300, color: "#16a34a" },
      { x1: 250, y1: 300, x2: 250, y2: 250, color: "#16a34a" },
    ],
  },
  {
    id: 4,
    title: "Level 4 - Rectangle",
    goal: "Draw an orange rectangle.",
    start: { x: 250, y: 250, angle: 0 },
    maxExpanded: 12,
    allowed: ["moveForward", "turnRight", "penDown", "penColor", "repeat"],
    target: [
      { x1: 250, y1: 250, x2: 300, y2: 250, color: "#f59e0b" },
      { x1: 300, y1: 250, x2: 350, y2: 250, color: "#f59e0b" },
      { x1: 350, y1: 250, x2: 350, y2: 300, color: "#f59e0b" },
      { x1: 350, y1: 300, x2: 300, y2: 300, color: "#f59e0b" },
      { x1: 300, y1: 300, x2: 250, y2: 300, color: "#f59e0b" },
      { x1: 250, y1: 300, x2: 250, y2: 250, color: "#f59e0b" },
    ],
  },
  {
    id: 5,
    title: "Level 5 - Stairs",
    goal: "Draw purple stairs going down and right.",
    start: { x: 250, y: 250, angle: 0 },
    maxExpanded: 14,
    allowed: ["moveForward", "turnLeft", "turnRight", "penDown", "penColor", "repeat"],
    target: [
      { x1: 250, y1: 250, x2: 300, y2: 250, color: "#7c3aed" },
      { x1: 300, y1: 250, x2: 300, y2: 300, color: "#7c3aed" },
      { x1: 300, y1: 300, x2: 350, y2: 300, color: "#7c3aed" },
      { x1: 350, y1: 300, x2: 350, y2: 350, color: "#7c3aed" },
      { x1: 350, y1: 350, x2: 400, y2: 350, color: "#7c3aed" },
      { x1: 400, y1: 350, x2: 400, y2: 400, color: "#7c3aed" },
    ],
  },
  {
    id: 6,
    title: "Level 6 - Two Colors",
    goal: "Draw a red line, lift the pen, then draw a blue line below it.",
    start: { x: 250, y: 250, angle: 0 },
    maxExpanded: 12,
    allowed: ["moveForward", "turnLeft", "turnRight", "penUp", "penDown", "penColor"],
    target: [
      { x1: 250, y1: 250, x2: 300, y2: 250, color: "#ef4444" },
      { x1: 300, y1: 300, x2: 350, y2: 300, color: "#2563eb" },
    ],
  },
  {
    id: 7,
    title: "Level 7 - Flag",
    goal: "Draw a black pole and a pink flag.",
    start: { x: 250, y: 400, angle: -90 },
    maxExpanded: 18,
    allowed: ["moveForward", "turnLeft", "turnRight", "penUp", "penDown", "penColor", "repeat"],
    target: [
      { x1: 250, y1: 400, x2: 250, y2: 350, color: "#111827" },
      { x1: 250, y1: 350, x2: 250, y2: 300, color: "#111827" },
      { x1: 250, y1: 300, x2: 300, y2: 300, color: "#ec4899" },
      { x1: 300, y1: 300, x2: 300, y2: 350, color: "#ec4899" },
      { x1: 300, y1: 350, x2: 250, y2: 350, color: "#ec4899" },
    ],
  },
  {
    id: 8,
    title: "Level 8 - House",
    goal: "Draw a small pixel house with a square base and a blocky roof.",
    start: { x: 250, y: 350, angle: 0 },
    maxExpanded: 24,
    allowed: ["moveForward", "turnLeft", "turnRight", "penUp", "penDown", "penColor", "repeat"],
    target: [
      { x1: 250, y1: 350, x2: 300, y2: 350, color: "#2563eb" },
      { x1: 300, y1: 350, x2: 300, y2: 300, color: "#2563eb" },
      { x1: 300, y1: 300, x2: 250, y2: 300, color: "#2563eb" },
      { x1: 250, y1: 300, x2: 250, y2: 350, color: "#2563eb" },
      { x1: 250, y1: 300, x2: 250, y2: 250, color: "#ef4444" },
      { x1: 250, y1: 250, x2: 300, y2: 250, color: "#ef4444" },
      { x1: 300, y1: 250, x2: 300, y2: 300, color: "#ef4444" },
    ],
  },
  {
    id: 9,
    title: "Level 9 - Spiral",
    goal: "Draw a black spiral. The longer sides make it harder.",
    start: { x: 300, y: 300, angle: 0 },
    maxExpanded: 22,
    allowed: ["moveForward", "turnRight", "penDown", "penColor", "repeat"],
    target: [
      { x1: 300, y1: 300, x2: 350, y2: 300, color: "#111827" },
      { x1: 350, y1: 300, x2: 350, y2: 350, color: "#111827" },
      { x1: 350, y1: 350, x2: 300, y2: 350, color: "#111827" },
      { x1: 300, y1: 350, x2: 250, y2: 350, color: "#111827" },
      { x1: 250, y1: 350, x2: 250, y2: 300, color: "#111827" },
      { x1: 250, y1: 300, x2: 250, y2: 250, color: "#111827" },
      { x1: 250, y1: 250, x2: 300, y2: 250, color: "#111827" },
      { x1: 300, y1: 250, x2: 350, y2: 250, color: "#111827" },
      { x1: 350, y1: 250, x2: 400, y2: 250, color: "#111827" },
    ],
  },
  {
    id: 10,
    title: "Level 10 - Pixel Art Crown",
    goal: "Final challenge: draw a multicolor pixel crown outline.",
    start: { x: 200, y: 400, angle: 0 },
    maxExpanded: 34,
    allowed: ["moveForward", "turnLeft", "turnRight", "penUp", "penDown", "penColor", "repeat"],
    target: [
      { x1: 200, y1: 400, x2: 250, y2: 400, color: "#f59e0b" },
      { x1: 250, y1: 400, x2: 250, y2: 350, color: "#f59e0b" },
      { x1: 250, y1: 350, x2: 300, y2: 350, color: "#f59e0b" },
      { x1: 300, y1: 350, x2: 300, y2: 300, color: "#f59e0b" },
      { x1: 300, y1: 300, x2: 350, y2: 300, color: "#f59e0b" },
      { x1: 350, y1: 300, x2: 350, y2: 350, color: "#f59e0b" },
      { x1: 350, y1: 350, x2: 400, y2: 350, color: "#f59e0b" },
      { x1: 400, y1: 400, x2: 450, y2: 400, color: "#f59e0b" },
      { x1: 250, y1: 350, x2: 250, y2: 300, color: "#ec4899" },
      { x1: 350, y1: 350, x2: 350, y2: 300, color: "#2563eb" },
      { x1: 450, y1: 400, x2: 450, y2: 350, color: "#16a34a" },
    ],
  },
];

const BASE_BLOCKS = [
  { type: "moveForward", label: "Move Forward 50", symbol: "⬆️" },
  { type: "turnLeft", label: "Turn Left 90°", symbol: "↩️" },
  { type: "turnRight", label: "Turn Right 90°", symbol: "↪️" },
  { type: "penUp", label: "Pen Up", symbol: "✋" },
  { type: "penDown", label: "Pen Down", symbol: "✏️" },
  { type: "penColor", label: "Pen Color", symbol: "🎨", color: "#ef4444" },
  { type: "repeat", label: "Repeat", symbol: "🔁", times: 2, body: [] },
];

const COLOR_MAP = {
  black: "#000000",
  red: "#ef4444",
  blue: "#2563eb",
  green: "#16a34a",
  purple: "#7c3aed",
  orange: "#f59e0b",
};

const toArtistColor = (color) => COLOR_MAP[String(color || "").toLowerCase()] || color || "#ef4444";
const toCanvasPoint = (point) => 100 + Number(point || 0) * STEP;
const angleFromLine = (line) => {
  const dx = Number(line.x2) - Number(line.x1);
  const dy = Number(line.y2) - Number(line.y1);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 0 : 180;
  return dy >= 0 ? 90 : -90;
};

const buildCustomArtistLevels = (game) => {
  const custom = [];
  const source = game?.artistLevels || {};
  const optimal = game?.optimalBlocks || {};

  for (let i = 1; i <= 10; i++) {
    const raw = source[String(i)] || source[i] || {};
    const rawLines = raw.targetLines || raw.lines || [];
    const firstLine = rawLines[0] || { x1: 0, y1: 0, x2: 1, y2: 0 };
    const target = rawLines.map((line) => ({
      x1: toCanvasPoint(line.x1),
      y1: toCanvasPoint(line.y1),
      x2: toCanvasPoint(line.x2),
      y2: toCanvasPoint(line.y2),
      color: toArtistColor(line.color),
    }));

    custom.push({
      id: i,
      title: `${game?.title || "Custom Artist Game"} - Level ${i}`,
      goal: "Draw the custom target shown in the preview.",
      start: {
        x: toCanvasPoint(firstLine.x1),
        y: toCanvasPoint(firstLine.y1),
        angle: angleFromLine(firstLine),
      },
      maxExpanded: Number(optimal[String(i)] || optimal[i] || 10),
      allowed: ["moveForward", "turnLeft", "turnRight", "penUp", "penDown", "penColor", "repeat"],
      target,
    });
  }

  return custom;
};

export default function ArtistGame() {
  const canvasRef = useRef(null);
  const previewRef = useRef(null);

  const searchParams = new URLSearchParams(window.location.search);
  const taskId = searchParams.get("taskId");
  const customGameIdFromUrl = searchParams.get("customGameId");

  const [currentLevelIndex, setCurrentLevelIndex] = useState(0);
  const [unlockedLevel, setUnlockedLevel] = useState(() => {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    return Math.max(saved || 1, 10);
  });
  const [program, setProgram] = useState([]);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [blockIntro, setBlockIntro] = useState([]);
  const [aiHint, setAiHint] = useState("");
  const [hintLoading, setHintLoading] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [activeDrag, setActiveDrag] = useState(null);
  const [customLevels, setCustomLevels] = useState(null);
  const [customGameTitle, setCustomGameTitle] = useState("");
  const [loadingCustomGame, setLoadingCustomGame] = useState(true);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const activeLevels = customLevels || LEVELS;
  const currentLevel = activeLevels[currentLevelIndex] || activeLevels[0];


  const blockExplanations = {
    1: {
      key: "artist-basic-blocks",
      icon: "✏️",
      title: "Drawing Blocks",
      text: "Use Pen Down to start drawing, Move Forward to draw or move one step, and Pen Color to choose the color of the line."
    },
    2: {
      key: "artist-turn-right",
      icon: "↪️",
      title: "Turn Right",
      text: "This block turns the artist 90 degrees to the right, so the next Move Forward goes in a new direction."
    },
    3: {
      key: "artist-repeat",
      icon: "🔁",
      title: "Repeat",
      text: "Repeat runs the blocks inside it many times. It helps you avoid placing the same commands again and again."
    },
    5: {
      key: "artist-turn-left",
      icon: "↩️",
      title: "Turn Left",
      text: "This block turns the artist 90 degrees to the left. Combine left and right turns to draw more complex shapes."
    },
    6: {
      key: "artist-pen-up",
      icon: "✋",
      title: "Pen Up",
      text: "Pen Up lets the artist move without drawing. Use Pen Down again when you want to continue drawing lines."
    }
  };

  useEffect(() => {
    const currentLevelNumber = Number(currentLevel?.id);
    if (!currentLevelNumber) return;

    const newlyAvailableExplanations = Object.entries(blockExplanations)
      .filter(([firstLevel]) => currentLevelNumber >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }))
      .filter((explanation) => localStorage.getItem(`artist-block-explanation-${explanation.key}`) !== "yes");

    if (newlyAvailableExplanations.length > 0) {
      setBlockIntro(newlyAvailableExplanations);
    }
  }, [currentLevel?.id]);

  const closeBlockIntro = () => {
    blockIntro.forEach((explanation) => {
      localStorage.setItem(`artist-block-explanation-${explanation.key}`, "yes");
    });
    setBlockIntro([]);
  };

  const showBlockExplanationsAgain = () => {
    const currentLevelNumber = Number(currentLevel?.id);
    if (!currentLevelNumber) return;

    Object.values(blockExplanations).forEach((item) => {
      localStorage.removeItem(`artist-block-explanation-${item.key}`);
    });

    const availableExplanations = Object.entries(blockExplanations)
      .filter(([firstLevel]) => currentLevelNumber >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }));

    setBlockIntro(availableExplanations);
  };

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
          if (game.type === "artist" && game.artistLevels) {
            setCustomLevels(buildCustomArtistLevels(game));
            setCustomGameTitle(game.title || "Custom Artist Game");
            setCurrentLevelIndex(0);
          }
        }
      } catch (error) {
        console.error("Load custom artist game error:", error);
      }

      setLoadingCustomGame(false);
    };

    loadCustomGame();
  }, [taskId, customGameIdFromUrl]);

  const paletteBlocks = useMemo(() => {
    return BASE_BLOCKS.filter((block) => currentLevel.allowed.includes(block.type));
  }, [currentLevel]);

  useEffect(() => {
    clearDrawingOnly();
    drawTargetPreview();
    setProgram([]);
    setMessage(`🎯 ${currentLevel.goal}`);
  }, [currentLevelIndex, currentLevel]);

  const makeBlock = (block) => ({
    ...block,
    id: crypto.randomUUID(),
    color: block.type === "penColor" ? block.color || "#ef4444" : undefined,
    body: block.type === "repeat" ? [] : undefined,
  });

  const findBlockById = (blocks, blockId) => {
    for (const block of blocks) {
      if (block.id === blockId) return block;
      if (block.type === "repeat") {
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
      if (block.type === "repeat") {
        const found = findBlockLocation(block.body || [], blockId, block.id);
        if (found) return found;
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
      if (block.id === containerId && block.type === "repeat") {
        const body = [...(block.body || [])];
        const safeIndex = insertIndex === null ? body.length : Math.max(0, Math.min(insertIndex, body.length));
        body.splice(safeIndex, 0, newBlock);
        return { ...block, body };
      }

      if (block.type === "repeat") {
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
    const withoutDragged = removeBlock(blocks, draggedBlockId);
    const targetLocation = findBlockLocation(withoutDragged, targetBlockId);
    if (!targetLocation) return blocks;
    return insertBlockInContainer(withoutDragged, targetLocation.containerId, draggedBlock, targetLocation.index);
  };

  const moveBlockToContainerEnd = (blocks, draggedBlockId, containerId) => {
    const draggedBlock = findBlockById(blocks, draggedBlockId);
    if (!draggedBlock) return blocks;
    if (containerId === draggedBlockId) return blocks;
    const withoutDragged = removeBlock(blocks, draggedBlockId);
    return insertBlockInContainer(withoutDragged, containerId, draggedBlock);
  };

  const updateRepeatTimes = (blocks, blockId, value) => {
    return blocks.map((block) => {
      if (block.id === blockId) {
        return { ...block, times: Math.max(Number(value), 1) };
      }

      if (block.type === "repeat") {
        return { ...block, body: updateRepeatTimes(block.body, blockId, value) };
      }

      return block;
    });
  };

  const updatePenColor = (blocks, blockId, color) => {
    return blocks.map((block) => {
      if (block.id === blockId) return { ...block, color };

      if (block.type === "repeat") {
        return { ...block, body: updatePenColor(block.body, blockId, color) };
      }

      return block;
    });
  };

  const removeBlock = (blocks, blockId) => {
    return blocks
      .filter((block) => block.id !== blockId)
      .map((block) => {
        if (block.type === "repeat") {
          return { ...block, body: removeBlock(block.body, blockId) };
        }
        return block;
      });
  };

  const handleDragStart = (event) => {
    setActiveDrag(event.active.data.current);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDrag(null);

    const draggedBlock = active.data.current;
    if (!draggedBlock) return;

    if (draggedBlock.from === "program") {
      if (!over || over.id === "trash-zone") {
        setProgram((prev) => removeBlock(prev, draggedBlock.blockId));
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

  const clearDrawingOnly = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStartPoint(ctx);
  };

  const clearCanvas = () => {
    if (running) return;
    clearDrawingOnly();
    setProgram([]);
    setMessage(`🎯 ${currentLevel.goal}`);
  };

  const drawStartPoint = (ctx) => {
    const { x, y, angle } = currentLevel.start;
    drawCharacter(ctx, x, y, angle, 0.75);
  };

  const drawTargetPreview = () => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid(ctx, canvas.width, 50);
    ctx.lineWidth = 5;
    ctx.lineCap = "round";

    currentLevel.target.forEach((segment) => {
      ctx.strokeStyle = segment.color;
      ctx.beginPath();
      ctx.moveTo(segment.x1, segment.y1);
      ctx.lineTo(segment.x2, segment.y2);
      ctx.stroke();
    });

    drawCharacter(ctx, currentLevel.start.x, currentLevel.start.y, currentLevel.start.angle, 0.65);
  };

  const drawGrid = (ctx, size, step) => {
    ctx.save();
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 1;
    for (let p = 0; p <= size; p += step) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
    ctx.restore();
  };

  const expandProgram = () => {
    const expanded = [];

    const expandBlock = (block) => {
      if (block.type === "repeat") {
        for (let i = 0; i < block.times; i++) block.body.forEach(expandBlock);
        return;
      }
      expanded.push(block);
    };

    program.forEach(expandBlock);
    return expanded;
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Drag some blocks first.");
      return;
    }

    setRunning(true);
    setMessage("▶️ Drawing...");

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let x = currentLevel.start.x;
    let y = currentLevel.start.y;
    let angle = currentLevel.start.angle;
    let currentColor = "#ef4444";
    let penIsDown = false;
    const drawnSegments = [];

    ctx.lineWidth = 5;
    ctx.lineCap = "round";

    const expandedProgram = expandProgram();

    for (let i = 0; i < expandedProgram.length; i++) {
      const cmd = expandedProgram[i];
      await wait(280);

      if (cmd.type === "penColor") currentColor = cmd.color || "#ef4444";
      if (cmd.type === "penUp") penIsDown = false;
      if (cmd.type === "penDown") penIsDown = true;
      if (cmd.type === "turnLeft") angle -= 90;
      if (cmd.type === "turnRight") angle += 90;

      if (cmd.type === "moveForward") {
        const radians = (angle * Math.PI) / 180;
        const newX = roundGrid(x + Math.cos(radians) * STEP);
        const newY = roundGrid(y + Math.sin(radians) * STEP);

        if (newX < 0 || newX > CANVAS_SIZE || newY < 0 || newY > CANVAS_SIZE) {
          setMessage("❌ You cannot move outside the canvas!");
          await saveProgress("failed", 0, expandedProgram.length);
          setRunning(false);
          return;
        }

        if (penIsDown) {
          ctx.strokeStyle = currentColor;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(newX, newY);
          ctx.stroke();
          drawnSegments.push({ x1: x, y1: y, x2: newX, y2: newY, color: currentColor });
        }

        x = newX;
        y = newY;
      }
    }

    drawCharacter(ctx, x, y, angle, 1);

    const levelSolved = compareSegments(drawnSegments, currentLevel.target);
    const score = calculateScore(expandedProgram.length, levelSolved);

    if (levelSolved) {
      const nextUnlocked = Math.max(unlockedLevel, currentLevel.id + 1);
      setUnlockedLevel(Math.min(nextUnlocked, activeLevels.length));
      localStorage.setItem(STORAGE_KEY, String(Math.min(nextUnlocked, activeLevels.length)));
      setMessage(`✅ Perfect! Level ${currentLevel.id} completed. Score: ${score}`);
      await saveProgress("completed", score, expandedProgram.length);
    } else {
      setMessage(`❌ Not quite. Compare your drawing with the preview. Score: ${score}`);
      await saveProgress("failed", score, expandedProgram.length);
    }

    setRunning(false);
  };

  const calculateScore = (expandedCommandsUsed, solved) => {
    if (!solved) return 20;
    const penalty = Math.max(expandedCommandsUsed - currentLevel.maxExpanded, 0) * 5;
    return Math.max(100 - penalty, 50);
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

      const response = await fetch("http://localhost:5000/api/ai/hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          game: "artist",
          level: currentLevel.id,
          title: currentLevel.title || "Artist Game",
          blocks: program,
          blocksUsed: program.length,
          optimalBlocks: currentLevel.maxExpanded,
          currentPosition: currentLevel.start,
          collected: 0,
          target: currentLevel.target?.length || 0,
          lastMessage: message,
          mapInfo: {
            goal: currentLevel.goal,
            allowedBlocks: currentLevel.allowed,
            maxExpanded: currentLevel.maxExpanded,
            targetSegments: currentLevel.target,
          },
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setAiHint(data.error || "Δεν μπόρεσα να πάρω AI hint τώρα.");
        return;
      }

      setAiHint(data.hint || "Δεν μπόρεσα να βγάλω hint τώρα.");
      setHintsUsed((prev) => prev + 1);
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
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Artist Game",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      activityType: "artist",
      level: currentLevel.id,
      status,
      score,
      commandsUsed: program.length,
      expandedCommandsUsed,
      completedAt: Date.now(),
    });
  };

  const goToLevel = (index) => {
    if (running) return;
    setCurrentLevelIndex(index);
  };

  const nextLevel = () => {
    if (currentLevel.id < activeLevels.length) {
      setCurrentLevelIndex((prev) => prev + 1);
    }
  };

  if (loadingCustomGame) {
    return <div style={styles.page}>Loading game...</div>;
  }

  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div style={styles.page}>
        <div style={styles.header}>
          <h1>{customGameTitle || "Artist Game"} 🎨</h1>
          <p>Drag blocks into the program. Use Pen Color as one block and choose any color.</p>
          <button type="button" onClick={showBlockExplanationsAgain} style={{ border: "none", borderRadius: "999px", padding: "9px 13px", background: "#eef2ff", color: "#3730a3", fontWeight: "bold", cursor: "pointer" }}>
            Show block explanations again
          </button>
        </div>

        <div style={styles.levelBar}>
          {activeLevels.map((level, index) => {
            const locked = false;
            const active = index === currentLevelIndex;
            return (
              <button
                key={level.id}
                onClick={() => goToLevel(index)}
                style={{
                  ...styles.levelBtn,
                  ...(active ? styles.levelBtnActive : {}),
                  ...(locked ? styles.levelBtnLocked : {}),
                }}
              >
                ⭐ {level.id}
              </button>
            );
          })}
        </div>


        {blockIntro.length > 0 && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.55)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
            <div style={{ width: "min(540px, 100%)", maxHeight: "85vh", overflowY: "auto", background: "white", borderRadius: "24px", padding: "26px", boxShadow: "0 24px 70px rgba(0,0,0,.25)", color: "#111827", textAlign: "left", position: "relative" }}>
              <button type="button" onClick={closeBlockIntro} style={{ position: "absolute", right: "16px", top: "12px", border: "none", background: "transparent", fontSize: "28px", cursor: "pointer", color: "#6b7280" }}>×</button>
              <div style={{ color: "#2563eb", fontWeight: "900", fontSize: "13px", letterSpacing: "1px", marginBottom: "14px" }}>BLOCK EXPLANATIONS</div>
              {blockIntro.map((explanation) => (
                <div key={explanation.key} style={{ padding: "14px 0", borderTop: "1px solid #e5e7eb" }}>
                  <div style={{ fontSize: "34px", marginBottom: "6px" }}>{explanation.icon}</div>
                  <h2 style={{ margin: "0 0 8px", fontSize: "24px" }}>{explanation.title}</h2>
                  <p style={{ margin: 0, color: "#374151", lineHeight: 1.55 }}>{explanation.text}</p>
                </div>
              ))}
              <button type="button" onClick={closeBlockIntro} style={{ marginTop: "20px", width: "100%", border: "none", borderRadius: "14px", padding: "13px", background: "#2563eb", color: "white", fontWeight: "bold", cursor: "pointer" }}>Got it</button>
            </div>
          </div>
        )}

        <div style={styles.layout}>
          <div style={styles.canvasCard}>
            <div style={styles.canvasHeader}>
              <div>
                <h2>{currentLevel.title}</h2>
                <p style={styles.goal}>{currentLevel.goal}</p>
              </div>
              <button
                style={{
                  ...styles.nextBtn,
                  opacity: currentLevel.id < activeLevels.length ? 1 : 0.45,
                }}
                onClick={nextLevel}
                disabled={!(currentLevel.id < activeLevels.length)}
              >
                Next ▶
              </button>
            </div>

            <div style={styles.canvasWrap}>
              <div>
                <h3>Your Drawing</h3>
                <canvas ref={canvasRef} width={CANVAS_SIZE} height={CANVAS_SIZE} style={styles.canvas} />
              </div>

              <div>
                <h3>Target Preview</h3>
                <canvas ref={previewRef} width={CANVAS_SIZE} height={CANVAS_SIZE} style={styles.previewCanvas} />
              </div>
            </div>

            <p style={styles.message}>{message}</p>
          </div>

          <div style={styles.panel}>
            <h2>Block Palette</h2>
            <p style={styles.smallHelp}>Drag blocks into your program.</p>
            <div style={styles.paletteList}>
              {paletteBlocks.map((block, index) => (
                <DraggablePaletteBlock key={`${block.label}-${index}`} id={`palette-${block.label}-${index}`} block={block} />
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
                    updateRepeatTimes={updateRepeatTimes}
                    updatePenColor={updatePenColor}
                    removeBlock={removeBlock}
                  />
                ))
              )}
            </DroppableArea>

            <TrashZone />

            <div style={styles.actions}>
              <button style={styles.runBtn} onClick={runProgram} disabled={running}>▶ Run</button>
              <button style={styles.clearBtn} onClick={clearCanvas} disabled={running}>🗑 Clear</button>
              <button style={styles.hintBtn} onClick={getAIHint} disabled={running || hintLoading}>
                {hintLoading ? "Thinking..." : `🤖 AI Hint (${hintsUsed}/3)`}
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
    ...(["penUp", "penDown", "penColor"].includes(block.type) ? styles.penDragBlock : {}),
    opacity: isDragging ? 0.35 : 1,
  };

  return <button ref={setNodeRef} style={style} {...listeners} {...attributes}>{block.symbol} {block.label}</button>;
}

function DroppableArea({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: { containerId: id },
  });
  return <div ref={setNodeRef} style={{ ...styles.dropZone, ...(isOver ? styles.dropZoneActive : {}) }}>{children}</div>;
}

function TrashZone() {
  const { setNodeRef, isOver } = useDroppable({ id: "trash-zone" });
  return (
    <div ref={setNodeRef} style={{ ...styles.trashZone, ...(isOver ? styles.trashZoneActive : {}) }}>
      🗑 Drag a program block here, or drag it outside the program, to remove it.
    </div>
  );
}

function ProgramBlock({ block, setProgram, updateRepeatTimes, updatePenColor, removeBlock }) {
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

  if (block.type === "repeat") {
    return (
      <div ref={setBlockRefs} style={{ ...styles.programRepeatBlock, ...dragStyle }}>
        <div style={styles.repeatHeader}>
          {dragHandle}
          <span>🔁 Repeat </span>
          <input
            type="number"
            min="1"
            value={block.times}
            onChange={(e) => setProgram((prev) => updateRepeatTimes(prev, block.id, e.target.value))}
            style={styles.repeatInputInline}
          />
          <span> times</span>
          <button style={styles.removeBtn} onClick={() => setProgram((prev) => removeBlock(prev, block.id))}>✕</button>
        </div>

        <RepeatDropZone id={block.id}>
          {block.body.length === 0 ? (
            <p style={styles.emptyProgram}>Drop blocks inside repeat.</p>
          ) : (
            block.body.map((inner) => (
              <ProgramBlock
                key={inner.id}
                block={inner}
                setProgram={setProgram}
                updateRepeatTimes={updateRepeatTimes}
                updatePenColor={updatePenColor}
                removeBlock={removeBlock}
              />
            ))
          )}
        </RepeatDropZone>
      </div>
    );
  }

  if (block.type === "penColor") {
    return (
      <div ref={setBlockRefs} style={{ ...styles.programBlock, ...styles.penProgramBlock, ...dragStyle }}>
        <div style={styles.programBlockRow}>
          {dragHandle}
          <span>🎨 Pen Color</span>
          <input
            type="color"
            value={block.color || "#ef4444"}
            onChange={(e) => setProgram((prev) => updatePenColor(prev, block.id, e.target.value))}
            style={styles.colorInput}
          />
          <button style={styles.removeBtn} onClick={() => setProgram((prev) => removeBlock(prev, block.id))}>✕</button>
        </div>
      </div>
    );
  }

  return (
    <div ref={setBlockRefs} style={{ ...styles.programBlock, ...(["penUp", "penDown"].includes(block.type) ? styles.penProgramBlock : {}), ...dragStyle }}>
      <div style={styles.programBlockRow}>
        {dragHandle}
        <span>{block.symbol} {block.label}</span>
        <button style={styles.removeBtn} onClick={() => setProgram((prev) => removeBlock(prev, block.id))}>✕</button>
      </div>
    </div>
  );
}

function RepeatDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: { containerId: id },
  });
  return <div ref={setNodeRef} style={{ ...styles.repeatDropZone, ...(isOver ? styles.dropZoneActive : {}) }}>{children}</div>;
}

function drawCharacter(ctx, x, y, angle, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#111827";
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-12, -10);
  ctx.lineTo(-12, 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function roundGrid(value) {
  return Math.round(value / STEP) * STEP;
}

function segmentKey(segment) {
  const a = `${roundGrid(segment.x1)},${roundGrid(segment.y1)}`;
  const b = `${roundGrid(segment.x2)},${roundGrid(segment.y2)}`;
  const [start, end] = [a, b].sort();
  return `${start}-${end}-${(segment.color || "").toLowerCase()}`;
}

function compareSegments(drawn, target) {
  if (drawn.length !== target.length) return false;
  const drawnKeys = drawn.map(segmentKey).sort();
  const targetKeys = target.map(segmentKey).sort();
  return drawnKeys.every((key, index) => key === targetKeys[index]);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const styles = {
  page: { minHeight: "100vh", background: "#f3f6fb", color: "#1f2937", padding: "28px", fontFamily: "Arial, sans-serif" },
  header: { textAlign: "center", marginBottom: "20px" },
  levelBar: { display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "10px", marginBottom: "22px" },
  levelBtn: { border: "none", borderRadius: "999px", padding: "10px 14px", fontWeight: "bold", cursor: "pointer", background: "#dbeafe", color: "#1e40af" },
  levelBtnActive: { background: "#2563eb", color: "white" },
  levelBtnLocked: { background: "#e5e7eb", color: "#6b7280", cursor: "not-allowed" },
  layout: { display: "grid", gridTemplateColumns: "minmax(520px, 1fr) 300px 390px", gap: "22px", alignItems: "flex-start" },
  canvasCard: { background: "white", padding: "22px", borderRadius: "18px", boxShadow: "0 8px 22px rgba(0,0,0,0.08)", overflowX: "auto" },
  canvasHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "10px" },
  goal: { color: "#6b7280", fontWeight: "bold" },
  canvasWrap: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", alignItems: "start" },
  canvas: { width: "100%", maxWidth: "520px", background: "#ffffff", border: "2px solid #d1d5db", borderRadius: "14px" },
  previewCanvas: { width: "100%", maxWidth: "520px", background: "#ffffff", border: "2px dashed #94a3b8", borderRadius: "14px" },
  panel: { background: "white", padding: "22px", borderRadius: "18px", boxShadow: "0 8px 22px rgba(0,0,0,0.08)" },
  smallHelp: { color: "#6b7280", marginTop: "-8px" },
  paletteList: { display: "grid", gap: "12px" },
  dragBlock: { width: "100%", background: "#2563eb", color: "white", border: "none", padding: "13px", borderRadius: "14px", cursor: "grab", fontSize: "15px", fontWeight: "bold", textAlign: "left", boxShadow: "0 5px 0 #1d4ed8", touchAction: "none" },
  repeatDragBlock: { background: "#f97316", boxShadow: "0 5px 0 #c2410c" },
  penDragBlock: { background: "#7c3aed", boxShadow: "0 5px 0 #5b21b6" },
  dropZone: { minHeight: "430px", background: "#f9fafb", border: "2px dashed #cbd5e1", borderRadius: "16px", padding: "14px", marginBottom: "20px" },
  dropZoneActive: { background: "#dbeafe", borderColor: "#2563eb" },
  emptyProgram: { color: "#6b7280", textAlign: "center", fontWeight: "bold" },
  programBlock: { background: "#dbeafe", color: "#1e40af", padding: "10px 12px", borderRadius: "12px", marginBottom: "10px", fontWeight: "bold" },
  programBlockRow: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" },
  penProgramBlock: { background: "#ede9fe", color: "#5b21b6" },
  programRepeatBlock: { background: "#fff7ed", borderLeft: "7px solid #f97316", borderRadius: "14px", padding: "12px", marginBottom: "12px" },
  repeatHeader: { color: "#9a3412", fontWeight: "bold", marginBottom: "10px", display: "flex", alignItems: "center", gap: "8px" },
  repeatInputInline: { width: "62px", padding: "5px", borderRadius: "7px", border: "1px solid #f97316", fontWeight: "bold", textAlign: "center" },
  repeatDropZone: { minHeight: "70px", background: "white", border: "2px dashed #fdba74", borderRadius: "12px", padding: "12px", marginLeft: "14px" },
  colorInput: { width: "46px", height: "34px", border: "none", background: "transparent", cursor: "pointer" },
  removeBtn: { background: "#ef4444", color: "white", border: "none", borderRadius: "8px", padding: "5px 8px", cursor: "pointer", fontWeight: "bold" },
  actions: { display: "flex", gap: "10px", marginBottom: "20px" },
  runBtn: { flex: 1, background: "#16a34a", color: "white", border: "none", padding: "12px", borderRadius: "12px", cursor: "pointer", fontWeight: "bold" },
  clearBtn: { flex: 1, background: "#dc2626", color: "white", border: "none", padding: "12px", borderRadius: "12px", cursor: "pointer", fontWeight: "bold" },
  hintBtn: { flex: 1, background: "#7c3aed", color: "white", border: "none", padding: "12px", borderRadius: "12px", cursor: "pointer", fontWeight: "bold" },
  aiHintBox: { marginTop: "-6px", marginBottom: "18px", padding: "13px", borderRadius: "14px", background: "#f5f3ff", border: "1px solid #c4b5fd", color: "#4c1d95" },
  aiHintText: { margin: "6px 0 0", lineHeight: 1.45 },
  nextBtn: { background: "#111827", color: "white", border: "none", padding: "11px 14px", borderRadius: "12px", cursor: "pointer", fontWeight: "bold" },
  message: { fontSize: "18px", fontWeight: "bold", marginTop: "18px", textAlign: "center" },
  backLink: { color: "#2563eb", fontWeight: "bold" },
  dragHandle: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: "24px", height: "24px", borderRadius: "7px", background: "rgba(255,255,255,.45)", cursor: "grab", userSelect: "none", touchAction: "none", flexShrink: 0 },
  trashZone: { marginTop: "-8px", marginBottom: "18px", padding: "13px", borderRadius: "14px", border: "2px dashed rgba(239,68,68,.55)", background: "#fee2e2", color: "#991b1b", textAlign: "center", fontWeight: "bold", fontSize: "14px" },
  trashZoneActive: { background: "#fecaca", borderColor: "#ef4444", color: "#7f1d1d" },
  dragOverlayBlock: { background: "#111827", color: "white", padding: "12px 16px", borderRadius: "12px", fontWeight: "bold", boxShadow: "0 12px 30px rgba(0,0,0,.35)", pointerEvents: "none", maxWidth: "260px", whiteSpace: "nowrap" },
  dragPreview: { position: "fixed", left: "20px", bottom: "20px", background: "#111827", color: "white", padding: "12px 16px", borderRadius: "12px", fontWeight: "bold", pointerEvents: "none", zIndex: 9999 },
};
