import { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";
import {
  DndContext,
  useDraggable,
  useDroppable,
} from "@dnd-kit/core";

export default function MinerGame() {
  const [level, setLevel] = useState(1);
  const [customLevel, setCustomLevel] = useState(null);

  const [miner, setMiner] = useState({ x: 0, y: 0 });
  const [program, setProgram] = useState([]);
  const [remainingDiamonds, setRemainingDiamonds] = useState({});
  const [collected, setCollected] = useState(0);

  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [activeDrag, setActiveDrag] = useState(null);

  const taskId = new URLSearchParams(window.location.search).get("taskId");

  const levels = {
    1: {
      title: "Miner Game - Level 1",
      map: [
        [0, 0, 0, 0, 0],
        [0, 1, 1, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 1, 0, 0, 0],
        [0, 0, 0, 1, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {
        "2-0": 1,
        "4-2": 2,
      },
      target: 3,
      optimalBlocks: 7,
    },
    2: {
      title: "Miner Game - Level 2",
      map: [
        [0, 0, 0, 1, 0],
        [1, 1, 0, 1, 0],
        [0, 0, 0, 0, 0],
        [0, 1, 1, 1, 0],
        [0, 0, 0, 0, 0],
      ],
      start: { x: 0, y: 2 },
      diamonds: {
        "2-0": 2,
        "4-2": 3,
        "0-4": 1,
      },
      target: 6,
      optimalBlocks: 10,
    },
    3: {
      title: "Miner Game - Level 3",
      map: [
        [0, 0, 0, 0, 0],
        [0, 1, 1, 1, 0],
        [0, 0, 0, 0, 0],
        [1, 1, 0, 1, 1],
        [0, 0, 0, 0, 0],
      ],
      start: { x: 0, y: 0 },
      diamonds: {
        "4-0": 4,
        "2-2": 2,
        "4-4": 4,
      },
      target: 10,
      optimalBlocks: 13,
    },
  };

  const currentLevel = customLevel || levels[level];

  const paletteBlocks = [
    { type: "move", label: "Move Up", dx: 0, dy: -1, symbol: "⬆️" },
    { type: "move", label: "Move Down", dx: 0, dy: 1, symbol: "⬇️" },
    { type: "move", label: "Move Left", dx: -1, dy: 0, symbol: "⬅️" },
    { type: "move", label: "Move Right", dx: 1, dy: 0, symbol: "➡️" },
    { type: "pickup", label: "Pick Up", symbol: "⛏️" },
    { type: "repeat", label: "Repeat", symbol: "🔁", times: 2, body: [] },
  ];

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

      if (taskData.activityType !== "custom-miner" || !taskData.customGameId) {
        resetLevel(levels[1]);
        return;
      }

      const gameSnap = await getDoc(
        doc(db, "customGames", taskData.customGameId)
      );

      if (!gameSnap.exists()) {
        resetLevel(levels[1]);
        return;
      }

      const game = gameSnap.data();

      const map = [];

      for (let y = 0; y < game.gridSize; y++) {
        const row = [];

        for (let x = 0; x < game.gridSize; x++) {
          const key = `${x}-${y}`;
          row.push(game.walls.includes(key) ? 1 : 0);
        }

        map.push(row);
      }

      const loadedCustomLevel = {
        title: game.title,
        map,
        start: game.start,
        diamonds: game.diamonds,
        target: game.target,
        optimalBlocks: game.optimalBlocks || 12,
      };

      setCustomLevel(loadedCustomLevel);
      resetLevel(loadedCustomLevel);
    };

    loadCustomGame();
  }, [taskId]);

  const resetLevel = (levelData) => {
    setMiner(levelData.start);
    setRemainingDiamonds({ ...levelData.diamonds });
    setCollected(0);
    setProgram([]);
    setMessage("");
  };

  const changeLevel = (newLevel) => {
    if (running) return;

    setCustomLevel(null);
    setLevel(newLevel);
    resetLevel(levels[newLevel]);
  };

  const makeBlock = (block) => ({
    ...block,
    id: crypto.randomUUID(),
    body: block.type === "repeat" ? [] : undefined,
  });

  const addBlockToContainer = (blocks, containerId, newBlock) => {
    if (containerId === "program-root") {
      return [...blocks, newBlock];
    }

    return blocks.map((block) => {
      if (block.id === containerId && block.type === "repeat") {
        return {
          ...block,
          body: [...block.body, newBlock],
        };
      }

      if (block.type === "repeat") {
        return {
          ...block,
          body: addBlockToContainer(block.body, containerId, newBlock),
        };
      }

      return block;
    });
  };

  const updateRepeatTimes = (blocks, blockId, value) => {
    return blocks.map((block) => {
      if (block.id === blockId) {
        return {
          ...block,
          times: Math.max(Number(value), 1),
        };
      }

      if (block.type === "repeat") {
        return {
          ...block,
          body: updateRepeatTimes(block.body, blockId, value),
        };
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

    if (!over) return;

    const draggedBlock = active.data.current;
    const containerId = over.id;

    if (!draggedBlock) return;

    const newBlock = makeBlock(draggedBlock);

    setProgram((prev) => addBlockToContainer(prev, containerId, newBlock));
    setMessage("");
  };

  const clearProgram = () => {
    if (running) return;
    resetLevel(currentLevel);
  };

  const expandProgram = () => {
    const expanded = [];

    const expandBlock = (block) => {
      if (block.type === "repeat") {
        for (let i = 0; i < block.times; i++) {
          block.body.forEach(expandBlock);
        }
        return;
      }

      expanded.push(block);
    };

    program.forEach(expandBlock);
    return expanded;
  };

  const isBlocked = (pos) => {
    if (
      pos.y < 0 ||
      pos.y >= currentLevel.map.length ||
      pos.x < 0 ||
      pos.x >= currentLevel.map[0].length
    ) {
      return true;
    }

    return currentLevel.map[pos.y][pos.x] === 1;
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Drag some blocks first!");
      return;
    }

    setRunning(true);
    setMessage("▶️ Running miner program...");

    let current = { ...currentLevel.start };
    let diamonds = { ...currentLevel.diamonds };
    let currentCollected = 0;

    setMiner(current);
    setRemainingDiamonds(diamonds);
    setCollected(0);

    const expandedProgram = expandProgram();

    for (let i = 0; i < expandedProgram.length; i++) {
      const cmd = expandedProgram[i];

      await wait(450);

      if (cmd.type === "move") {
        const next = {
          x: current.x + cmd.dx,
          y: current.y + cmd.dy,
        };

        if (isBlocked(next)) {
          setMessage("❌ Miner hit a wall or went outside!");
          await saveProgress("failed", 0, expandedProgram.length, currentCollected);
          setRunning(false);
          return;
        }

        current = next;
        setMiner(current);
      }

      if (cmd.type === "pickup") {
        const key = `${current.x}-${current.y}`;

        if (!diamonds[key] || diamonds[key] <= 0) {
          setMessage("⚠️ No diamonds here to pick up!");
          await saveProgress("failed", 0, expandedProgram.length, currentCollected);
          setRunning(false);
          return;
        }

        diamonds[key] -= 1;
        currentCollected += 1;

        setRemainingDiamonds({ ...diamonds });
        setCollected(currentCollected);
      }

      if (currentCollected === currentLevel.target) {
        const score = calculateScore();
        setMessage(`💎 Completed! Score: ${score}`);
        await saveProgress(
          "completed",
          score,
          expandedProgram.length,
          currentCollected
        );
        setRunning(false);
        return;
      }
    }

    setMessage(
      `⚠️ Program finished. Collected ${currentCollected}/${currentLevel.target} diamonds.`
    );

    await saveProgress("failed", 0, expandedProgram.length, currentCollected);
    setRunning(false);
  };

  const calculateScore = () => {
    const penalty = Math.max(program.length - currentLevel.optimalBlocks, 0) * 10;
    return Math.max(100 - penalty, 10);
  };

  const saveProgress = async (
    status,
    score,
    expandedCommandsUsed,
    diamondsCollected
  ) => {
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
      activityType: customLevel ? "custom-miner" : "miner",
      level: customLevel ? "Custom" : level,
      status,
      score,
      commandsUsed: program.length,
      expandedCommandsUsed,
      diamondsCollected,
      targetDiamonds: currentLevel.target,
      completedAt: Date.now(),
    });
  };

  const getRemainingDiamondsAt = (x, y) => {
    const key = `${x}-${y}`;
    return remainingDiamonds[key] || 0;
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  return (
    <DndContext onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div style={styles.page}>
        <div style={styles.header}>
          <h1>{currentLevel.title || "Miner Game"}</h1>
          <p>
            Drag blocks into the program area. Use Pick Up multiple times when a
            cell has more than one diamond.
          </p>

          {!customLevel && (
            <div style={styles.levelButtons}>
              {[1, 2, 3].map((l) => (
                <button
                  key={l}
                  style={level === l ? styles.activeLevelBtn : styles.levelBtn}
                  onClick={() => changeLevel(l)}
                >
                  Level {l}
                </button>
              ))}
            </div>
          )}
        </div>

        <div style={styles.layout}>
          <div style={styles.boardCard}>
            <h2>
              Diamonds: {collected} / {currentLevel.target}
            </h2>

            <div
              style={{
                ...styles.grid,
                gridTemplateColumns: `repeat(${currentLevel.map[0].length}, 70px)`,
                gridTemplateRows: `repeat(${currentLevel.map.length}, 70px)`,
              }}
            >
              {currentLevel.map.map((row, y) =>
                row.map((cell, x) => {
                  const diamonds = getRemainingDiamondsAt(x, y);

                  return (
                    <div
                      key={`${x}-${y}`}
                      style={{
                        ...styles.cell,
                        ...(cell === 1 ? styles.wall : {}),
                      }}
                    >
                      {diamonds > 0 && (
                        <span style={styles.diamond}>💎x{diamonds}</span>
                      )}

                      {miner.x === x && miner.y === y && (
                        <span style={styles.miner}>⛏️</span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <p style={styles.message}>{message}</p>
          </div>

          <div style={styles.panel}>
            <h2>Block Palette</h2>
            <p style={styles.smallHelp}>Drag blocks into your program.</p>

            <div style={styles.paletteList}>
              {paletteBlocks.map((block, index) => (
                <DraggablePaletteBlock
                  key={`${block.label}-${index}`}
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
                    updateRepeatTimes={updateRepeatTimes}
                  />
                ))
              )}
            </DroppableArea>

            <div style={styles.actions}>
              <button style={styles.runBtn} onClick={runProgram}>
                ▶ Run
              </button>

              <button style={styles.clearBtn} onClick={clearProgram}>
                🗑 Clear
              </button>
            </div>

            <a style={styles.backLink} href="/student-tasks">
              Back to Activities
            </a>
          </div>
        </div>
      </div>

      {activeDrag && (
        <div style={styles.dragPreview}>
          {activeDrag.symbol} {activeDrag.label}
        </div>
      )}
    </DndContext>
  );
}

function DraggablePaletteBlock({ id, block }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id,
      data: block,
    });

  const style = {
    ...styles.dragBlock,
    ...(block.type === "repeat" ? styles.repeatDragBlock : {}),
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <button ref={setNodeRef} style={style} {...listeners} {...attributes}>
      {block.symbol} {block.label}
    </button>
  );
}

function DroppableArea({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{
        ...styles.dropZone,
        ...(isOver ? styles.dropZoneActive : {}),
      }}
    >
      {children}
    </div>
  );
}

function ProgramBlock({ block, setProgram, updateRepeatTimes }) {
  if (block.type === "repeat") {
    return (
      <div style={styles.programRepeatBlock}>
        <div style={styles.repeatHeader}>
          🔁 Repeat{" "}
          <input
            type="number"
            min="1"
            value={block.times}
            onChange={(e) =>
              setProgram((prev) =>
                updateRepeatTimes(prev, block.id, e.target.value)
              )
            }
            style={styles.repeatInputInline}
          />{" "}
          times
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
              />
            ))
          )}
        </RepeatDropZone>
      </div>
    );
  }

  return (
    <div
      style={{
        ...styles.programBlock,
        ...(block.type === "pickup" ? styles.pickupProgramBlock : {}),
      }}
    >
      {block.symbol} {block.label}
    </div>
  );
}

function RepeatDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{
        ...styles.repeatDropZone,
        ...(isOver ? styles.dropZoneActive : {}),
      }}
    >
      {children}
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f3f6fb",
    color: "#1f2937",
    padding: "30px",
    fontFamily: "Arial, sans-serif",
  },
  header: {
    textAlign: "center",
    marginBottom: "25px",
  },
  levelButtons: {
    display: "flex",
    justifyContent: "center",
    gap: "10px",
    marginTop: "15px",
  },
  levelBtn: {
    background: "#e5e7eb",
    color: "#1f2937",
    border: "none",
    padding: "10px 16px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  activeLevelBtn: {
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "10px 16px",
    borderRadius: "10px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "1fr 320px 420px",
    gap: "24px",
    alignItems: "flex-start",
  },
  boardCard: {
    background: "white",
    padding: "25px",
    borderRadius: "18px",
    boxShadow: "0 8px 22px rgba(0,0,0,0.08)",
    textAlign: "center",
    overflowX: "auto",
  },
  grid: {
    display: "grid",
    gap: "5px",
    justifyContent: "center",
    marginTop: "20px",
  },
  cell: {
    width: "70px",
    height: "70px",
    background: "#e5e7eb",
    borderRadius: "10px",
    position: "relative",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    fontSize: "20px",
  },
  wall: {
    background: "#111827",
  },
  diamond: {
    position: "absolute",
    top: "6px",
    left: "6px",
    fontSize: "16px",
    fontWeight: "bold",
  },
  miner: {
    fontSize: "34px",
    zIndex: 2,
  },
  panel: {
    background: "white",
    padding: "25px",
    borderRadius: "18px",
    boxShadow: "0 8px 22px rgba(0,0,0,0.08)",
  },
  smallHelp: {
    color: "#6b7280",
    marginTop: "-8px",
  },
  paletteList: {
    display: "grid",
    gap: "12px",
  },
  dragBlock: {
    width: "100%",
    background: "#2563eb",
    color: "white",
    border: "none",
    padding: "13px",
    borderRadius: "14px",
    cursor: "grab",
    fontSize: "15px",
    fontWeight: "bold",
    textAlign: "left",
    boxShadow: "0 5px 0 #1d4ed8",
    touchAction: "none",
  },
  repeatDragBlock: {
    background: "#f97316",
    boxShadow: "0 5px 0 #c2410c",
  },
  dropZone: {
    minHeight: "430px",
    background: "#f9fafb",
    border: "2px dashed #cbd5e1",
    borderRadius: "16px",
    padding: "16px",
    marginBottom: "20px",
  },
  dropZoneActive: {
    background: "#dbeafe",
    borderColor: "#2563eb",
  },
  emptyProgram: {
    color: "#6b7280",
    textAlign: "center",
    fontWeight: "bold",
  },
  programBlock: {
    background: "#dbeafe",
    color: "#1e40af",
    padding: "10px 12px",
    borderRadius: "12px",
    marginBottom: "10px",
    fontWeight: "bold",
  },
  pickupProgramBlock: {
    background: "#dcfce7",
    color: "#166534",
  },
  programRepeatBlock: {
    background: "#fff7ed",
    borderLeft: "7px solid #f97316",
    borderRadius: "14px",
    padding: "12px",
    marginBottom: "12px",
  },
  repeatHeader: {
    color: "#9a3412",
    fontWeight: "bold",
    marginBottom: "10px",
  },
  repeatInputInline: {
    width: "60px",
    padding: "4px",
    borderRadius: "6px",
    border: "1px solid #f97316",
    fontWeight: "bold",
    textAlign: "center",
  },
  repeatDropZone: {
    minHeight: "70px",
    background: "white",
    border: "2px dashed #fdba74",
    borderRadius: "12px",
    padding: "12px",
    marginLeft: "14px",
  },
  actions: {
    display: "flex",
    gap: "10px",
    marginBottom: "20px",
  },
  runBtn: {
    flex: 1,
    background: "#16a34a",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  clearBtn: {
    flex: 1,
    background: "#dc2626",
    color: "white",
    border: "none",
    padding: "12px",
    borderRadius: "12px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  message: {
    fontSize: "18px",
    fontWeight: "bold",
    marginTop: "20px",
  },
  backLink: {
    color: "#2563eb",
    fontWeight: "bold",
  },
  dragPreview: {
    position: "fixed",
    left: "20px",
    bottom: "20px",
    background: "#111827",
    color: "white",
    padding: "12px 16px",
    borderRadius: "12px",
    fontWeight: "bold",
    pointerEvents: "none",
    zIndex: 9999,
  },
};