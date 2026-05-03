import { useRef, useState } from "react";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";
import { DndContext, useDraggable, useDroppable } from "@dnd-kit/core";

export default function ArtistGame() {
  const canvasRef = useRef(null);

  const CANVAS_SIZE = 700;
  const STEP = 50;

  const [program, setProgram] = useState([]);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [activeDrag, setActiveDrag] = useState(null);

  const taskId = new URLSearchParams(window.location.search).get("taskId");

  const paletteBlocks = [
    { type: "moveForward", label: "Move Forward 50", symbol: "⬆️" },
    { type: "turnLeft", label: "Turn Left 90°", symbol: "↩️" },
    { type: "turnRight", label: "Turn Right 90°", symbol: "↪️" },
    { type: "penUp", label: "Pen Up", symbol: "✋" },
    { type: "penDown", label: "Pen Down", symbol: "✏️" },
    { type: "penRed", label: "Pen Red", symbol: "🔴" },
    { type: "penBlue", label: "Pen Blue", symbol: "🔵" },
    { type: "penGreen", label: "Pen Green", symbol: "🟢" },
    { type: "repeat", label: "Repeat", symbol: "🔁", times: 2, body: [] },
  ];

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

  const clearCanvas = () => {
    if (running) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setProgram([]);
    setMessage("");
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

    let x = CANVAS_SIZE / 2;
    let y = CANVAS_SIZE / 2;
    let angle = 0;
    let currentColor = "#ff0000";
    let penIsDown = false;

    ctx.lineWidth = 4;
    ctx.lineCap = "round";

    const expandedProgram = expandProgram();

    for (let i = 0; i < expandedProgram.length; i++) {
      const cmd = expandedProgram[i];

      await wait(350);

      if (cmd.type === "penRed") currentColor = "#ff0000";
      if (cmd.type === "penBlue") currentColor = "#2563eb";
      if (cmd.type === "penGreen") currentColor = "#16a34a";

      if (cmd.type === "penUp") penIsDown = false;
      if (cmd.type === "penDown") penIsDown = true;

      if (cmd.type === "turnLeft") angle -= 90;
      if (cmd.type === "turnRight") angle += 90;

      if (cmd.type === "moveForward") {
        const radians = (angle * Math.PI) / 180;
        const newX = x + Math.cos(radians) * STEP;
        const newY = y + Math.sin(radians) * STEP;

        if (
          newX < 0 ||
          newX > CANVAS_SIZE ||
          newY < 0 ||
          newY > CANVAS_SIZE
        ) {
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
        }

        x = newX;
        y = newY;
      }
    }

    drawCharacter(ctx, x, y, angle);

    const score = calculateScore();
    setMessage(`🎨 Drawing completed! Score: ${score}`);
    await saveProgress("completed", score, expandedProgram.length);

    setRunning(false);
  };

  const drawCharacter = (ctx, x, y, angle) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((angle * Math.PI) / 180);

    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-12, -10);
    ctx.lineTo(-12, 10);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  };

  const calculateScore = () => {
    const optimalBlocks = 6;
    const penalty = Math.max(program.length - optimalBlocks, 0) * 10;
    return Math.max(100 - penalty, 10);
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
      level: "Artist",
      status,
      score,
      commandsUsed: program.length,
      expandedCommandsUsed,
      completedAt: Date.now(),
    });
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  return (
    <DndContext onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div style={styles.page}>
        <div style={styles.header}>
          <h1>Artist Game 🎨</h1>
          <p>
            Drag blocks into the program area. Use Pen Down to start drawing.
            Repeat blocks can contain other blocks.
          </p>
        </div>

        <div style={styles.layout}>
          <div style={styles.canvasCard}>
            <canvas
              ref={canvasRef}
              width={CANVAS_SIZE}
              height={CANVAS_SIZE}
              style={styles.canvas}
            />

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

              <button style={styles.clearBtn} onClick={clearCanvas}>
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
    ...(block.type.includes("pen") ? styles.penDragBlock : {}),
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
        ...(block.type.includes("pen") ? styles.penProgramBlock : {}),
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
  layout: {
    display: "grid",
    gridTemplateColumns: "1fr 320px 420px",
    gap: "24px",
    alignItems: "flex-start",
  },
  canvasCard: {
    background: "white",
    padding: "25px",
    borderRadius: "18px",
    boxShadow: "0 8px 22px rgba(0,0,0,0.08)",
    textAlign: "center",
    overflowX: "auto",
  },
  canvas: {
    background: "#ffffff",
    border: "2px solid #d1d5db",
    borderRadius: "14px",
    maxWidth: "100%",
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
  penDragBlock: {
    background: "#7c3aed",
    boxShadow: "0 5px 0 #5b21b6",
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
  penProgramBlock: {
    background: "#ede9fe",
    color: "#5b21b6",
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