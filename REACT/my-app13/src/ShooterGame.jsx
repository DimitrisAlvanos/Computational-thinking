import { useEffect, useRef, useState } from "react";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";
import { DndContext, useDraggable, useDroppable } from "@dnd-kit/core";

const DEV_MODE = true; // true = όλα τα levels ξεκλείδωτα για testing
const MAX_WHILE_LOOPS = 50;

export default function ShooterGame() {
  const [level, setLevel] = useState(1);
  const [unlockedLevel, setUnlockedLevel] = useState(1);
  const [program, setProgram] = useState([]);
  const [angleInput, setAngleInput] = useState(45);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const stopRequestedRef = useRef(false);
  const [currentAngle, setCurrentAngle] = useState(45);
  const [enemyHp, setEnemyHp] = useState(3);
  const [bullet, setBullet] = useState(null);
  const [activeDrag, setActiveDrag] = useState(null);
  const [playerPos, setPlayerPos] = useState({ x: 80, y: 320 });
  const [enemyPos, setEnemyPos] = useState({ x: 520, y: 220 });

  const taskId = new URLSearchParams(window.location.search).get("taskId");
  const progressKey = `target-shooter-unlocked-${taskId || "default"}`;

  const levels = {
    1: { player: { x: 80, y: 320 }, enemy: { x: 520, y: 220, hp: 2 }, range: 650, optimalBlocks: 3 },
    2: { player: { x: 80, y: 350 }, enemy: { x: 540, y: 120, hp: 3 }, range: 650, optimalBlocks: 4 },
    3: { player: { x: 90, y: 380 }, enemy: { x: 560, y: 80, hp: 4 }, range: 650, optimalBlocks: 5 },
    4: { player: { x: 90, y: 340 }, enemy: { x: 560, y: 160, hp: 4 }, range: 620, optimalBlocks: 5, allowWhile: true },
    5: { player: { x: 80, y: 350 }, enemy: { x: 540, y: 170, hp: 4 }, range: 430, optimalBlocks: 7, allowWhile: true, movingEnemy: true, enemyPath: [{ x: 540, y: 170 }, { x: 540, y: 300 }] },
    6: { player: { x: 90, y: 370 }, enemy: { x: 520, y: 110, hp: 5 }, range: 390, optimalBlocks: 8, allowWhile: true, movingEnemy: true, enemyPath: [{ x: 520, y: 110 }, { x: 570, y: 210 }, { x: 500, y: 310 }] },
    7: { player: { x: 70, y: 340 }, enemy: { x: 560, y: 220, hp: 5 }, range: 360, optimalBlocks: 9, allowWhile: true, movingEnemy: true, enemyPath: [{ x: 560, y: 120 }, { x: 560, y: 330 }] },
    8: { player: { x: 80, y: 390 }, enemy: { x: 520, y: 80, hp: 6 }, range: 330, optimalBlocks: 10, allowWhile: true, movingEnemy: true, enemyPath: [{ x: 500, y: 80 }, { x: 590, y: 180 }, { x: 510, y: 310 }] },
    9: { player: { x: 70, y: 320 }, enemy: { x: 560, y: 100, hp: 6 }, range: 300, optimalBlocks: 11, allowWhile: true, movingEnemy: true, enemyPath: [{ x: 560, y: 90 }, { x: 500, y: 210 }, { x: 580, y: 340 }] },
    10: { player: { x: 70, y: 380 }, enemy: { x: 570, y: 90, hp: 7 }, range: 280, optimalBlocks: 12, allowWhile: true, movingEnemy: true, enemyPath: [{ x: 570, y: 90 }, { x: 500, y: 180 }, { x: 580, y: 300 }, { x: 520, y: 360 }] },
  };

  const currentLevel = levels[level];
  const isLevelUnlocked = (levelNumber) => DEV_MODE || levelNumber <= unlockedLevel;

  useEffect(() => {
    const savedUnlockedLevel = Number(localStorage.getItem(progressKey));
    if (savedUnlockedLevel >= 1) {
      setUnlockedLevel(Math.min(savedUnlockedLevel, 10));
    }
  }, [progressKey]);

  useEffect(() => {
    resetLevelState(level);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  const paletteBlocks = [
    { type: "angle", label: `Set Angle ${angleInput}°`, symbol: "📐", angle: Number(angleInput) },
    { type: "shoot", label: "Shoot", symbol: "💥" },
    { type: "repeat", label: "Repeat", symbol: "🔁", times: 2, body: [] },
    ...(level >= 4
      ? [
          { type: "while", label: "While", symbol: "♾️", condition: null, body: [] },
          { type: "true", label: "True", symbol: "✅" },
        ]
      : []),
    ...(level >= 5
      ? [
          { type: "move", label: "Move", symbol: "🚶", direction: "right" },
        ]
      : []),
  ];

  const resetLevelState = (targetLevel) => {
    const next = levels[targetLevel];
    setProgram([]);
    setEnemyHp(next.enemy.hp);
    setCurrentAngle(45);
    setAngleInput(45);
    setBullet(null);
    setPlayerPos(next.player);
    setEnemyPos(next.enemy);
    setMessage("");
  };

  const makeBlock = (block) => ({
    ...block,
    id: crypto.randomUUID(),
    body: block.type === "repeat" || block.type === "while" ? [] : undefined,
    condition: block.type === "while" ? null : block.condition,
    direction: block.type === "move" ? "right" : block.direction,
    angle: block.type === "angle" ? Number(angleInput) : block.angle,
    label: block.type === "angle" ? `Set Angle ${angleInput}°` : block.label,
  });

  const addBlockToContainer = (blocks, containerId, newBlock) => {
    if (containerId === "program-root") return [...blocks, newBlock];

    return blocks.map((block) => {
      if (containerId === `body-${block.id}` && (block.type === "repeat" || block.type === "while")) {
        return { ...block, body: [...block.body, newBlock] };
      }

      if (containerId === `condition-${block.id}` && block.type === "while") {
        return { ...block, condition: newBlock };
      }

      if (block.type === "repeat" || block.type === "while") {
        return { ...block, body: addBlockToContainer(block.body, containerId, newBlock) };
      }

      return block;
    });
  };

  const updateLoopTimes = (blocks, blockId, value) =>
    blocks.map((block) => {
      if (block.id === blockId) {
        return { ...block, times: Math.max(Number(value), 1) };
      }

      if (block.type === "repeat" || block.type === "while") {
        return { ...block, body: updateLoopTimes(block.body, blockId, value) };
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

  const handleDragStart = (event) => {
    setActiveDrag(event.active.data.current);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDrag(null);

    if (!over || running) return;

    const draggedBlock = active.data.current;
    const containerId = over.id;

    if (!draggedBlock) return;

    const isConditionSlot = String(containerId).startsWith("condition-");
    const isBodySlot = containerId === "program-root" || String(containerId).startsWith("body-");

    if (draggedBlock.type === "true" && !isConditionSlot) {
      setMessage("⚠️ Το True μπαίνει μόνο μέσα στο condition του While.");
      return;
    }

    if (!["true"].includes(draggedBlock.type) && !isBodySlot) {
      setMessage("⚠️ Αυτό το block δεν μπαίνει σε αυτό το κενό.");
      return;
    }

    const newBlock = makeBlock(draggedBlock);
    setProgram((prev) => addBlockToContainer(prev, containerId, newBlock));
    setMessage("");
  };

  const changeLevel = (newLevel) => {
    if (running || !isLevelUnlocked(newLevel)) return;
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
        for (let i = 0; i < block.times; i++) {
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
    setMessage("⛔ Program stopped.");
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Drag some blocks first!");
      return;
    }

    stopRequestedRef.current = false;
    setRunning(true);
    setMessage("▶️ Running shooter program...");

    let angle = 45;
    let hp = currentLevel.enemy.hp;
    let player = { ...currentLevel.player };
    let enemy = { ...currentLevel.enemy };
    let enemyPathIndex = 0;
    let enemyDirection = 1;

    setCurrentAngle(angle);
    setPlayerPos(player);
    setEnemyPos(enemy);
    setEnemyHp(hp);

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
      }

      if (block.type === "angle") {
        angle = block.angle;
        setCurrentAngle(angle);
      }

      if (block.type === "move") {
        player = await animatePlayerMove(player, block.direction || "right");
      }

      if (block.type === "shoot") {
        const result = await animateShot(angle, player, enemy, enemyPathIndex, enemyDirection);

        if (result.stopped || stopRequestedRef.current) {
          setRunning(false);
          setBullet(null);
          setMessage("⛔ Program stopped.");
          return;
        }

        enemy = result.enemy;
        enemyPathIndex = result.pathIndex;
        enemyDirection = result.direction;
        setEnemyPos(enemy);

        if (result.hit) {
          hp -= 1;
          setEnemyHp(hp);

          if (hp <= 0) {
            const score = calculateScore(expanded.length);
            unlockNextLevel();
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

  const getMoveDelta = (direction) => {
    const step = 45;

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
    const speed = 28;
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

  const animateShot = async (angle, start, initialEnemy, initialPathIndex, initialDirection) => {
    let enemy = { ...initialEnemy };
    let pathIndex = initialPathIndex;
    let direction = initialDirection;

    const radians = (-angle * Math.PI) / 180;
    const dx = Math.cos(radians);
    const dy = Math.sin(radians);

    let x = start.x;
    let y = start.y;
    let travelled = 0;

    while (travelled <= currentLevel.range) {
      if (stopRequestedRef.current) {
        setBullet(null);
        return { hit: false, enemy, pathIndex, direction, stopped: true };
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
      }

      setBullet({ x, y });
      await wait(18);

      const distance = Math.sqrt(Math.pow(x - enemy.x, 2) + Math.pow(y - enemy.y, 2));

      if (distance < 32) {
        setBullet(null);
        setMessage("✅ Hit!");
        await wait(250);
        return { hit: true, enemy, pathIndex, direction };
      }

      if (x < 0 || x > 650 || y < 0 || y > 430) {
        setBullet(null);
        setMessage("❌ Miss!");
        await wait(250);
        return { hit: false, enemy, pathIndex, direction };
      }
    }

    setBullet(null);
    setMessage("❌ Out of range!");
    await wait(250);
    return { hit: false, enemy, pathIndex, direction };
  };

  const calculateScore = (expandedCommandsUsed) => {
    const penalty = Math.max(expandedCommandsUsed - currentLevel.optimalBlocks, 0) * 5;
    return Math.max(100 - penalty, 10);
  };

  const unlockNextLevel = () => {
    if (DEV_MODE) return;

    const nextUnlockedLevel = Math.min(Math.max(unlockedLevel, level + 1), 10);
    setUnlockedLevel(nextUnlockedLevel);
    localStorage.setItem(progressKey, String(nextUnlockedLevel));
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
          <p>Set the correct angle, move into range, then shoot until the robot target loses all HP.</p>

          <div style={styles.levelButtons}>
            {Object.keys(levels).map((l) => {
              const levelNumber = Number(l);
              const locked = !isLevelUnlocked(levelNumber);

              return (
                <button
                  key={l}
                  style={level === levelNumber ? styles.activeLevelBtn : locked ? styles.lockedLevelBtn : styles.levelBtn}
                  disabled={locked || running}
                  onClick={() => changeLevel(levelNumber)}
                >
                  {locked ? "🔒 " : DEV_MODE && levelNumber > unlockedLevel ? "🛠 " : ""}Level {levelNumber}
                </button>
              );
            })}
          </div>
        </div>

        <div style={styles.layout}>
          <div style={styles.gameCard}>
            <div style={styles.gameArea}>
              {currentLevel.enemyPath?.map((point, index) => (
                <div key={`path-${index}`} style={{ ...styles.pathPoint, left: point.x - 5, top: point.y - 5 }} />
              ))}

              <img
                src="/images/player.png"
                alt="player"
                style={{
                  ...styles.player,
                  left: playerPos.x - 25,
                  top: playerPos.y - 25,
                }}
              />

              <div
                style={{
                  ...styles.rangeLine,
                  width: currentLevel.range,
                  left: playerPos.x,
                  top: playerPos.y,
                  transform: `rotate(${-currentAngle}deg)`,
                }}
              />

              <div
                style={{
                  ...styles.angleLine,
                  left: playerPos.x,
                  top: playerPos.y,
                  transform: `rotate(${-currentAngle}deg)`,
                }}
              />

              <img
                src="/images/enemy.png"
                alt="enemy"
                style={{
                  ...styles.enemy,
                  left: enemyPos.x - 30,
                  top: enemyPos.y - 30,
                }}
              />

              {bullet && <div style={{ ...styles.bullet, left: bullet.x - 6, top: bullet.y - 6 }} />}

              <div style={styles.infoBox}>
                <strong>Enemy HP:</strong> {enemyHp}/{currentLevel.enemy.hp}
                <br />
                <strong>Current Angle:</strong> {currentAngle}°
                <br />
                <strong>Range:</strong> {currentLevel.range}px
                {DEV_MODE && (
                  <>
                    <br />
                    <strong>Dev Mode:</strong> ON
                  </>
                )}
                {currentLevel.movingEnemy && (
                  <>
                    <br />
                    <strong>Enemy:</strong> Moving
                  </>
                )}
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
                    updateLoopTimes={updateLoopTimes}
                    updateMoveDirection={updateMoveDirection}
                  />
                ))
              )}
            </DroppableArea>

            <div style={styles.actions}>
              <button style={styles.runBtn} onClick={runProgram} disabled={running}>▶ Run</button>
              <button style={styles.stopBtn} onClick={stopProgram} disabled={!running}>⛔ Stop</button>
              <button style={styles.clearBtn} onClick={clearProgram} disabled={running}>🗑 Clear</button>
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
    ...(block.type === "repeat" || block.type === "while" ? styles.repeatDragBlock : {}),
    ...(block.type === "shoot" ? styles.shootDragBlock : {}),
    ...(block.type === "move" ? styles.moveDragBlock : {}),
    ...(block.type === "true" ? styles.trueDragBlock : {}),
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

function ProgramBlock({ block, setProgram, updateLoopTimes, updateMoveDirection }) {
  if (block.type === "repeat" || block.type === "while") {
    const isWhile = block.type === "while";

    return (
      <div style={isWhile ? styles.programWhileBlock : styles.programRepeatBlock}>
        <div style={isWhile ? styles.whileHeader : styles.repeatHeader}>
          {isWhile ? (
  <>♾️ While</>
) : (
  <>
    🔁 Repeat{" "}
    <input
      type="number"
      min="1"
      value={block.times}
      onChange={(e) =>
        setProgram((prev) => updateLoopTimes(prev, block.id, e.target.value))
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
              />
            ))
          )}
        </RepeatDropZone>
      </div>
    );
  }

  if (block.type === "move") {
    return (
      <div style={{ ...styles.programBlock, ...styles.moveProgramBlock }}>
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

  return (
    <div
      style={{
        ...styles.programBlock,
        ...(block.type === "shoot" ? styles.shootProgramBlock : {}),
        ...(block.type === "angle" ? styles.angleProgramBlock : {}),
        ...(block.type === "true" ? styles.trueProgramBlock : {}),
      }}
    >
      {block.symbol} {block.label}
    </div>
  );
}

function InlineDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });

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
  const { setNodeRef, isOver } = useDroppable({ id });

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
  page: { minHeight: "100vh", background: "linear-gradient(135deg, #eef2ff, #f8fafc)", color: "#1f2937", padding: "30px", fontFamily: "Arial, sans-serif" },
  header: { textAlign: "center", marginBottom: "25px" },
  devModeBox: { display: "flex", justifyContent: "center", alignItems: "center", gap: "12px", marginTop: "15px", flexWrap: "wrap" },
  devModeLabel: { background: "#111827", color: "white", padding: "10px 14px", borderRadius: "12px", fontWeight: "bold", cursor: "pointer", display: "flex", alignItems: "center", gap: "8px" },
  devModeBadge: { background: "#fef3c7", color: "#92400e", padding: "8px 12px", borderRadius: "999px", fontWeight: "bold", fontSize: "14px" },
  levelButtons: { display: "flex", justifyContent: "center", gap: "10px", marginTop: "15px", flexWrap: "wrap" },
  levelBtn: { background: "#e5e7eb", color: "#1f2937", border: "none", padding: "10px 16px", borderRadius: "10px", cursor: "pointer", fontWeight: "bold" },
  activeLevelBtn: { background: "#2563eb", color: "white", border: "none", padding: "10px 16px", borderRadius: "10px", cursor: "pointer", fontWeight: "bold" },
  lockedLevelBtn: { background: "#d1d5db", color: "#6b7280", border: "none", padding: "10px 16px", borderRadius: "10px", cursor: "not-allowed", fontWeight: "bold" },
  layout: { display: "grid", gridTemplateColumns: "1fr 320px 420px", gap: "24px", alignItems: "flex-start" },
  gameCard: { background: "white", padding: "25px", borderRadius: "22px", boxShadow: "0 12px 30px rgba(0,0,0,0.12)" },
  gameArea: { width: "650px", height: "430px", maxWidth: "100%", background: "#dbeafe", border: "3px solid #93c5fd", borderRadius: "18px", position: "relative", overflow: "hidden", margin: "0 auto" },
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
  zIndex: 3,
  transition: "left 0.12s linear, top 0.12s linear",
},
  bullet: { position: "absolute", width: "12px", height: "12px", borderRadius: "50%", background: "#ef4444", boxShadow: "0 0 12px rgba(239,68,68,0.9)", zIndex: 4 },
  angleLine: { position: "absolute", width: "120px", height: "4px", background: "#111827", transformOrigin: "left center", zIndex: 2 },
  rangeLine: { position: "absolute", height: "2px", background: "rgba(17,24,39,0.22)", transformOrigin: "left center", zIndex: 1 },
  pathPoint: { position: "absolute", width: "10px", height: "10px", borderRadius: "50%", background: "rgba(124,58,237,0.75)", zIndex: 1 },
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
  moveDragBlock: { background: "#059669", boxShadow: "0 5px 0 #047857" },
  directionDragBlock: { background: "#0d9488", boxShadow: "0 5px 0 #0f766e" },
  trueDragBlock: { background: "#7c3aed", boxShadow: "0 5px 0 #5b21b6" },
  dropZone: { minHeight: "430px", background: "#f9fafb", border: "2px dashed #cbd5e1", borderRadius: "16px", padding: "16px", marginBottom: "20px" },
  dropZoneActive: { background: "#dbeafe", borderColor: "#2563eb" },
  emptyProgram: { color: "#6b7280", textAlign: "center", fontWeight: "bold" },
  programBlock: { background: "#dbeafe", color: "#1e40af", padding: "10px 12px", borderRadius: "12px", marginBottom: "10px", fontWeight: "bold" },
  shootProgramBlock: { background: "#fee2e2", color: "#991b1b" },
  angleProgramBlock: { background: "#eef2ff", color: "#3730a3" },
  moveProgramBlock: { background: "#d1fae5", color: "#065f46", display: "flex", alignItems: "center", gap: "10px" },
  moveSelect: { background: "white", color: "#065f46", border: "1px solid #10b981", borderRadius: "8px", padding: "6px 10px", fontWeight: "bold", cursor: "pointer" },
  directionProgramBlock: { background: "#ccfbf1", color: "#115e59" },
  trueProgramBlock: { background: "#ede9fe", color: "#5b21b6" },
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
  message: { textAlign: "center", fontSize: "19px", fontWeight: "bold", marginTop: "18px" },
  backLink: { color: "#2563eb", fontWeight: "bold" },
  dragPreview: { position: "fixed", left: "20px", bottom: "20px", background: "#111827", color: "white", padding: "12px 16px", borderRadius: "12px", fontWeight: "bold", pointerEvents: "none", zIndex: 9999 },
};