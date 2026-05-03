import { useState } from "react";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";
import { DndContext, useDraggable, useDroppable } from "@dnd-kit/core";

export default function ShooterGame() {
  const [level, setLevel] = useState(1);
  const [program, setProgram] = useState([]);
  const [angleInput, setAngleInput] = useState(45);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [currentAngle, setCurrentAngle] = useState(45);
  const [enemyHp, setEnemyHp] = useState(3);
  const [bullet, setBullet] = useState(null);
  const [activeDrag, setActiveDrag] = useState(null);

  const taskId = new URLSearchParams(window.location.search).get("taskId");

  const levels = {
    1: { player: { x: 80, y: 320 }, enemy: { x: 520, y: 220, hp: 2 }, optimalBlocks: 3 },
    2: { player: { x: 80, y: 350 }, enemy: { x: 540, y: 120, hp: 3 }, optimalBlocks: 3 },
    3: { player: { x: 90, y: 380 }, enemy: { x: 560, y: 80, hp: 4 }, optimalBlocks: 3 },
  };

  const currentLevel = levels[level];

  const paletteBlocks = [
    { type: "angle", label: `Set Angle ${angleInput}°`, symbol: "📐", angle: Number(angleInput) },
    { type: "shoot", label: "Shoot", symbol: "💥" },
    { type: "repeat", label: "Repeat", symbol: "🔁", times: 2, body: [] },
  ];

  const makeBlock = (block) => ({
    ...block,
    id: crypto.randomUUID(),
    body: block.type === "repeat" ? [] : undefined,
    angle: block.type === "angle" ? Number(angleInput) : block.angle,
    label: block.type === "angle" ? `Set Angle ${angleInput}°` : block.label,
  });

  const addBlockToContainer = (blocks, containerId, newBlock) => {
    if (containerId === "program-root") return [...blocks, newBlock];

    return blocks.map((block) => {
      if (block.id === containerId && block.type === "repeat") {
        return { ...block, body: [...block.body, newBlock] };
      }

      if (block.type === "repeat") {
        return { ...block, body: addBlockToContainer(block.body, containerId, newBlock) };
      }

      return block;
    });
  };

  const updateRepeatTimes = (blocks, blockId, value) =>
    blocks.map((block) => {
      if (block.id === blockId) {
        return { ...block, times: Math.max(Number(value), 1) };
      }

      if (block.type === "repeat") {
        return { ...block, body: updateRepeatTimes(block.body, blockId, value) };
      }

      return block;
    });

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

  const changeLevel = (newLevel) => {
    if (running) return;

    setLevel(newLevel);
    setProgram([]);
    setEnemyHp(levels[newLevel].enemy.hp);
    setCurrentAngle(45);
    setAngleInput(45);
    setBullet(null);
    setMessage("");
  };

  const clearProgram = () => {
    if (running) return;

    setProgram([]);
    setEnemyHp(currentLevel.enemy.hp);
    setCurrentAngle(45);
    setBullet(null);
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
      setMessage("⚠️ Drag some blocks first!");
      return;
    }

    setRunning(true);
    setMessage("▶️ Running shooter program...");

    let angle = currentAngle;
    let hp = currentLevel.enemy.hp;

    setEnemyHp(hp);

    const expanded = expandProgram();

    for (let i = 0; i < expanded.length; i++) {
      const block = expanded[i];

      await wait(400);

      if (block.type === "angle") {
        angle = block.angle;
        setCurrentAngle(angle);
      }

      if (block.type === "shoot") {
        const hit = await animateShot(angle);

        if (hit) {
          hp -= 1;
          setEnemyHp(hp);

          if (hp <= 0) {
            const score = calculateScore();
            setMessage(`🎯 Target defeated! Score: ${score}`);
            await saveProgress("completed", score, expanded.length);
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

  const animateShot = async (angle) => {
    const start = currentLevel.player;
    const enemy = currentLevel.enemy;

    const radians = (-angle * Math.PI) / 180;
    const dx = Math.cos(radians);
    const dy = Math.sin(radians);

    let x = start.x;
    let y = start.y;

    for (let step = 0; step < 45; step++) {
      x += dx * 14;
      y += dy * 14;

      setBullet({ x, y });
      await wait(18);

      const distance = Math.sqrt(Math.pow(x - enemy.x, 2) + Math.pow(y - enemy.y, 2));

      if (distance < 32) {
        setBullet(null);
        setMessage("✅ Hit!");
        await wait(250);
        return true;
      }

      if (x < 0 || x > 650 || y < 0 || y > 430) {
        setBullet(null);
        setMessage("❌ Miss!");
        await wait(250);
        return false;
      }
    }

    setBullet(null);
    setMessage("❌ Miss!");
    await wait(250);
    return false;
  };

  const calculateScore = () => {
    const penalty = Math.max(program.length - currentLevel.optimalBlocks, 0) * 10;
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
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Target Shooter",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      activityType: "shooter",
      level,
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
          <h1>Target Shooter 🎯</h1>
          <p>Set the correct angle, then shoot until the robot target loses all HP.</p>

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
        </div>

        <div style={styles.layout}>
          <div style={styles.gameCard}>
            <div style={styles.gameArea}>
              <img
               src="/images/player.png"
               alt="player"
               style={{
                ...styles.player,
                left: currentLevel.player.x - 25,
                top: currentLevel.player.y - 25,
                 }}
              />

              <div
                style={{
                  ...styles.angleLine,
                  left: currentLevel.player.x,
                  top: currentLevel.player.y,
                  transform: `rotate(${-currentAngle}deg)`,
                }}
              />

             <img
                 src="/images/enemy.png"
                     alt="enemy"
                     style={{
                     ...styles.enemy,
                      left: currentLevel.enemy.x - 30,
                       top: currentLevel.enemy.y - 30,
                    }}
             />

              {bullet && <div style={{ ...styles.bullet, left: bullet.x - 6, top: bullet.y - 6 }} />}

              <div style={styles.infoBox}>
                <strong>Enemy HP:</strong> {enemyHp}/{currentLevel.enemy.hp}
                <br />
                <strong>Current Angle:</strong> {currentAngle}°
              </div>
            </div>

            <p style={styles.message}>{message}</p>
          </div>

          <div style={styles.panel}>
            <h2>Block Palette</h2>

            <div style={styles.angleBox}>
              <label style={styles.label}>Angle 0–360°</label>
              <input
                style={styles.input}
                type="number"
                min="0"
                max="360"
                value={angleInput}
                onChange={(e) => setAngleInput(e.target.value)}
              />
              <p style={styles.smallHelp}>Drag “Set Angle” after choosing a value.</p>
            </div>

            <div style={styles.paletteList}>
              {paletteBlocks.map((block, index) => (
                <DraggablePaletteBlock
                  key={`${block.label}-${index}-${angleInput}`}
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
              <button style={styles.runBtn} onClick={runProgram}>▶ Run</button>
              <button style={styles.clearBtn} onClick={clearProgram}>🗑 Clear</button>
            </div>

            <a style={styles.backLink} href="/student-tasks">Back to Activities</a>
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
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id,
    data: block,
  });

  const style = {
    ...styles.dragBlock,
    ...(block.type === "repeat" ? styles.repeatDragBlock : {}),
    ...(block.type === "shoot" ? styles.shootDragBlock : {}),
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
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
    <div ref={setNodeRef} style={{ ...styles.dropZone, ...(isOver ? styles.dropZoneActive : {}) }}>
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
              setProgram((prev) => updateRepeatTimes(prev, block.id, e.target.value))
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
        ...(block.type === "shoot" ? styles.shootProgramBlock : {}),
        ...(block.type === "angle" ? styles.angleProgramBlock : {}),
      }}
    >
      {block.symbol} {block.label}
    </div>
  );
}

function RepeatDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div ref={setNodeRef} style={{ ...styles.repeatDropZone, ...(isOver ? styles.dropZoneActive : {}) }}>
      {children}
    </div>
  );
}

const styles = {
  page: { minHeight: "100vh", background: "linear-gradient(135deg, #eef2ff, #f8fafc)", color: "#1f2937", padding: "30px", fontFamily: "Arial, sans-serif" },
  header: { textAlign: "center", marginBottom: "25px" },
  levelButtons: { display: "flex", justifyContent: "center", gap: "10px", marginTop: "15px" },
  levelBtn: { background: "#e5e7eb", color: "#1f2937", border: "none", padding: "10px 16px", borderRadius: "10px", cursor: "pointer", fontWeight: "bold" },
  activeLevelBtn: { background: "#2563eb", color: "white", border: "none", padding: "10px 16px", borderRadius: "10px", cursor: "pointer", fontWeight: "bold" },
  layout: { display: "grid", gridTemplateColumns: "1fr 320px 420px", gap: "24px", alignItems: "flex-start" },
  gameCard: { background: "white", padding: "25px", borderRadius: "22px", boxShadow: "0 12px 30px rgba(0,0,0,0.12)" },
  gameArea: { width: "650px", height: "430px", maxWidth: "100%", background: "#dbeafe", border: "3px solid #93c5fd", borderRadius: "18px", position: "relative", overflow: "hidden", margin: "0 auto" },
 player: {
  position: "absolute",
  width: "60px",
  height: "60px",
  objectFit: "contain",
  zIndex: 3,
},

enemy: {
  position: "absolute",
  width: "70px",
  height: "70px",
  objectFit: "contain",
  zIndex: 3,
},
  bullet: { position: "absolute", width: "12px", height: "12px", borderRadius: "50%", background: "#ef4444", boxShadow: "0 0 12px rgba(239,68,68,0.9)", zIndex: 4 },
  angleLine: { position: "absolute", width: "120px", height: "4px", background: "#111827", transformOrigin: "left center", zIndex: 2 },
  infoBox: { position: "absolute", left: "15px", top: "15px", background: "rgba(255,255,255,0.9)", padding: "10px 14px", borderRadius: "12px", fontSize: "15px" },
  panel: { background: "white", padding: "25px", borderRadius: "22px", boxShadow: "0 12px 30px rgba(0,0,0,0.12)" },
  angleBox: { background: "#eef2ff", border: "1px solid #c7d2fe", padding: "15px", borderRadius: "16px", marginBottom: "15px" },
  label: { display: "block", fontWeight: "bold", marginBottom: "6px" },
  input: { width: "100%", padding: "11px", marginBottom: "10px", borderRadius: "10px", border: "1px solid #c7d2fe" },
  smallHelp: { color: "#6b7280", fontSize: "14px" },
  paletteList: { display: "grid", gap: "12px" },
  dragBlock: { width: "100%", background: "#2563eb", color: "white", border: "none", padding: "13px", borderRadius: "14px", cursor: "grab", fontWeight: "bold", textAlign: "left", boxShadow: "0 5px 0 #1d4ed8", touchAction: "none" },
  repeatDragBlock: { background: "#f97316", boxShadow: "0 5px 0 #c2410c" },
  shootDragBlock: { background: "#dc2626", boxShadow: "0 5px 0 #991b1b" },
  dropZone: { minHeight: "430px", background: "#f9fafb", border: "2px dashed #cbd5e1", borderRadius: "16px", padding: "16px", marginBottom: "20px" },
  dropZoneActive: { background: "#dbeafe", borderColor: "#2563eb" },
  emptyProgram: { color: "#6b7280", textAlign: "center", fontWeight: "bold" },
  programBlock: { background: "#dbeafe", color: "#1e40af", padding: "10px 12px", borderRadius: "12px", marginBottom: "10px", fontWeight: "bold" },
  shootProgramBlock: { background: "#fee2e2", color: "#991b1b" },
  angleProgramBlock: { background: "#eef2ff", color: "#3730a3" },
  programRepeatBlock: { background: "#fff7ed", borderLeft: "7px solid #f97316", borderRadius: "14px", padding: "12px", marginBottom: "12px" },
  repeatHeader: { color: "#9a3412", fontWeight: "bold", marginBottom: "10px" },
  repeatInputInline: { width: "60px", padding: "4px", borderRadius: "6px", border: "1px solid #f97316", fontWeight: "bold", textAlign: "center" },
  repeatDropZone: { minHeight: "70px", background: "white", border: "2px dashed #fdba74", borderRadius: "12px", padding: "12px", marginLeft: "14px" },
  actions: { display: "flex", gap: "10px", marginBottom: "18px" },
  runBtn: { flex: 1, background: "#16a34a", color: "white", border: "none", padding: "13px", borderRadius: "14px", cursor: "pointer", fontWeight: "bold" },
  clearBtn: { flex: 1, background: "#6b7280", color: "white", border: "none", padding: "13px", borderRadius: "14px", cursor: "pointer", fontWeight: "bold" },
  message: { textAlign: "center", fontSize: "19px", fontWeight: "bold", marginTop: "18px" },
  backLink: { color: "#2563eb", fontWeight: "bold" },
  dragPreview: { position: "fixed", left: "20px", bottom: "20px", background: "#111827", color: "white", padding: "12px 16px", borderRadius: "12px", fontWeight: "bold", pointerEvents: "none", zIndex: 9999 },
};