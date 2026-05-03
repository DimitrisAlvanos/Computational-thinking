import { useEffect, useState } from "react";
import "./maze.css";
import { auth, db } from "./firebase";
import { addDoc, collection, doc, getDoc } from "firebase/firestore";
import { DndContext, useDraggable, useDroppable } from "@dnd-kit/core";

export default function Maze() {
  const [level, setLevel] = useState(1);
  const [player, setPlayer] = useState({ x: 0, y: 0 });
  const [program, setProgram] = useState([]);
  const [message, setMessage] = useState("");
  const [running, setRunning] = useState(false);
  const [activeDrag, setActiveDrag] = useState(null);

  const [customMazeLevels, setCustomMazeLevels] = useState(null);
  const [customOptimalBlocks, setCustomOptimalBlocks] = useState(null);
  const [mazeTitle, setMazeTitle] = useState("Logic Builder Maze");
  const [mazeRows, setMazeRows] = useState(5);
  const [mazeCols, setMazeCols] = useState(5);

  const taskId = new URLSearchParams(window.location.search).get("taskId");

  const defaultMazeLevels = {
    1: [
      [0, 0, 1, 0, 0],
      [1, 0, 1, 0, 1],
      [0, 0, 0, 0, 1],
      [0, 1, 1, 0, 0],
      [0, 0, 0, 1, 2],
    ],
    2: [
      [0, 1, 0, 0, 0],
      [0, 1, 0, 1, 0],
      [0, 0, 0, 1, 0],
      [1, 1, 0, 1, 0],
      [0, 0, 0, 0, 2],
    ],
    3: [
      [0, 1, 1, 0, 0],
      [0, 0, 1, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 0, 0],
      [0, 0, 0, 0, 2],
    ],
    4: [
      [0, 0, 0, 1, 0],
      [1, 1, 0, 1, 0],
      [0, 0, 0, 1, 0],
      [0, 1, 1, 1, 0],
      [0, 0, 0, 0, 2],
    ],
    5: [
      [0, 1, 0, 0, 0],
      [0, 1, 0, 1, 0],
      [0, 0, 0, 1, 0],
      [1, 1, 0, 1, 0],
      [0, 0, 0, 0, 2],
    ],
    6: [
      [0, 0, 1, 0, 0],
      [0, 0, 1, 0, 1],
      [1, 0, 1, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 0, 2],
    ],
    7: [
      [0, 0, 0, 1, 0],
      [1, 1, 0, 1, 0],
      [0, 0, 0, 1, 0],
      [0, 1, 0, 0, 0],
      [0, 1, 1, 1, 2],
    ],
    8: [
      [0, 1, 0, 0, 0],
      [0, 1, 0, 1, 1],
      [0, 0, 0, 0, 0],
      [1, 1, 1, 1, 0],
      [0, 0, 0, 0, 2],
    ],
    9: [
      [0, 0, 1, 0, 0],
      [1, 0, 1, 0, 1],
      [0, 0, 1, 0, 1],
      [0, 1, 0, 0, 1],
      [0, 1, 1, 1, 2],
    ],
    10: [
      [0, 0, 0, 1, 0],
      [1, 1, 0, 1, 0],
      [0, 0, 0, 1, 1],
      [0, 1, 0, 0, 0],
      [1, 1, 1, 0, 2],
    ],
  };

  const defaultOptimalBlocks = {
    1: 6,
    2: 5,
    3: 7,
    4: 6,
    5: 7,
    6: 8,
    7: 8,
    8: 9,
    9: 10,
    10: 11,
  };

  useEffect(() => {
    const loadCustomMaze = async () => {
      if (!taskId) return;

      const taskSnap = await getDoc(doc(db, "tasks", taskId));
      if (!taskSnap.exists()) return;

      const taskData = taskSnap.data();

      if (taskData.activityType !== "custom-maze" || !taskData.customGameId) {
        return;
      }

      const gameSnap = await getDoc(doc(db, "customGames", taskData.customGameId));
      if (!gameSnap.exists()) return;

      const game = gameSnap.data();

      const loadedLevels = {};
      const customRows = game.rows || 5;
      const customCols = game.cols || 5;

      for (let level = 1; level <= 10; level++) {
        const cells = game.mazeLevels[level].cells;

        loadedLevels[level] = [];

        for (let r = 0; r < customRows; r++) {
          loadedLevels[level].push(
            cells.slice(r * customCols, r * customCols + customCols)
          );
        }
      }

      setCustomMazeLevels(loadedLevels);
      setCustomOptimalBlocks(game.optimalBlocks);
      setMazeTitle(game.title || "Custom Maze Game");
      setMazeRows(customRows);
      setMazeCols(customCols);
    };

    loadCustomMaze();
  }, [taskId]);

  const activeMazeLevels = customMazeLevels || defaultMazeLevels;
  const activeOptimalBlocks = customOptimalBlocks || defaultOptimalBlocks;
  const mazeMap = activeMazeLevels[level];

  const getDirectionData = (direction) => {
    const directions = {
      up: { checkDx: 0, checkDy: -1 },
      down: { checkDx: 0, checkDy: 1 },
      left: { checkDx: -1, checkDy: 0 },
      right: { checkDx: 1, checkDy: 0 },
    };

    return directions[direction];
  };

  const isContainerBlock = (block) => {
    return (
      block.type === "repeat" ||
      block.type === "ifWall" ||
      block.type === "whileWall"
    );
  };

  const getPaletteBlocks = () => {
    const baseBlocks = [
      { type: "move", label: "Move Up", dx: 0, dy: -1, symbol: "⬆️" },
      { type: "move", label: "Move Down", dx: 0, dy: 1, symbol: "⬇️" },
      { type: "move", label: "Move Left", dx: -1, dy: 0, symbol: "⬅️" },
      { type: "move", label: "Move Right", dx: 1, dy: 0, symbol: "➡️" },
    ];

    if (level >= 3) {
      baseBlocks.push({
        type: "repeat",
        label: "Repeat",
        symbol: "🔁",
        times: 2,
        body: [],
      });
    }

    if (level >= 6) {
      baseBlocks.push(
        {
          type: "ifWall",
          label: "IF wall",
          symbol: "❓",
          direction: "right",
          checkDx: 1,
          checkDy: 0,
          body: [],
        });
        }
    if (level >=7){
          baseBlocks.push({
          type: "whileWall",
          label: "WHILE wall",
          symbol: "🔄",
          direction: "right",
          checkDx: 1,
          checkDy: 0,
          body: [],
        });
    
    }

    return baseBlocks;
  };

  const makeBlock = (block) => ({
    ...block,
    id: crypto.randomUUID(),
    body:
      block.type === "repeat" ||
      block.type === "ifWall" ||
      block.type === "whileWall"
        ? []
        : undefined,
  });

  const addBlockToContainer = (blocks, containerId, newBlock) => {
    if (containerId === "program-root") {
      return [...blocks, newBlock];
    }

    return blocks.map((block) => {
      if (block.id === containerId && isContainerBlock(block)) {
        return {
          ...block,
          body: [...block.body, newBlock],
        };
      }

      if (isContainerBlock(block)) {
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

      if (isContainerBlock(block)) {
        return {
          ...block,
          body: updateRepeatTimes(block.body, blockId, value),
        };
      }

      return block;
    });
  };

  const updateWallDirection = (blocks, blockId, direction) => {
    const directionData = getDirectionData(direction);

    return blocks.map((block) => {
      if (block.id === blockId) {
        return {
          ...block,
          direction,
          checkDx: directionData.checkDx,
          checkDy: directionData.checkDy,
        };
      }

      if (isContainerBlock(block)) {
        return {
          ...block,
          body: updateWallDirection(block.body, blockId, direction),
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

  const changeLevel = (newLevel) => {
    if (running) return;

    setLevel(newLevel);
    setPlayer({ x: 0, y: 0 });
    setProgram([]);
    setMessage("");
  };

  const clearProgram = () => {
    if (running) return;

    setProgram([]);
    setPlayer({ x: 0, y: 0 });
    setMessage("");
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

  const countExpandedCommands = (blocks) => {
    let count = 0;

    blocks.forEach((block) => {
      if (block.type === "repeat") {
        count += block.times * countExpandedCommands(block.body);
      } else if (block.type === "ifWall" || block.type === "whileWall") {
        count += 1 + countExpandedCommands(block.body);
      } else {
        count += 1;
      }
    });

    return count;
  };

  const runProgram = async () => {
    if (program.length === 0) {
      setMessage("⚠️ Drag some blocks first!");
      return;
    }

    setRunning(true);
    setMessage("▶️ Running program...");

    let current = { x: 0, y: 0 };
    setPlayer(current);

    const expandedCommandsUsed = countExpandedCommands(program);

    const checkGoal = async () => {
      if (mazeMap[current.y][current.x] === 2) {
        const score = calculateScore();
        setMessage(`🎉 Success! Level ${level} completed! Score: ${score}`);
        await saveProgress("completed", score, expandedCommandsUsed);
        setRunning(false);
        return true;
      }

      return false;
    };

    const executeBlocks = async (blocks) => {
      for (const cmd of blocks) {
        await wait(450);

        if (cmd.type === "repeat") {
          for (let i = 0; i < cmd.times; i++) {
            const result = await executeBlocks(cmd.body);
            if (result === "success" || result === "failed") return result;
          }

          continue;
        }

        if (cmd.type === "ifWall") {
          const checkPosition = {
            x: current.x + cmd.checkDx,
            y: current.y + cmd.checkDy,
          };

          if (isWallOrOut(checkPosition)) {
            const result = await executeBlocks(cmd.body);
            if (result === "success" || result === "failed") return result;
          }

          continue;
        }

        if (cmd.type === "whileWall") {
          let safetyCounter = 0;

          while (
            isWallOrOut({
              x: current.x + cmd.checkDx,
              y: current.y + cmd.checkDy,
            })
          ) {
            safetyCounter++;

            if (safetyCounter > 50) {
              setMessage("❌ WHILE stopped: possible infinite loop.");
              await saveProgress("failed", 0, expandedCommandsUsed);
              setRunning(false);
              return "failed";
            }

            const result = await executeBlocks(cmd.body);
            if (result === "success" || result === "failed") return result;
          }

          continue;
        }

        const next = {
          x: current.x + cmd.dx,
          y: current.y + cmd.dy,
        };

        if (isWallOrOut(next)) {
          setMessage("❌ You hit a wall or went out of bounds!");
          await saveProgress("failed", 0, expandedCommandsUsed);
          setRunning(false);
          return "failed";
        }

        current = next;
        setPlayer(current);

        if (await checkGoal()) return "success";
      }

      return "continue";
    };

    const result = await executeBlocks(program);

    if (result === "success" || result === "failed") return;

    setMessage("⚠️ Program finished, but you did not reach the goal.");
    await saveProgress("failed", 0, expandedCommandsUsed);
    setRunning(false);
  };

  const calculateScore = () => {
    const optimal = activeOptimalBlocks[level] || 10;
    const penalty = Math.max(program.length - optimal, 0) * 10;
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
      taskTitle: taskSnap.exists() ? taskSnap.data().title : "Maze Game",
      classId: taskSnap.exists() ? taskSnap.data().classId : "",
      className: taskSnap.exists() ? taskSnap.data().className : "",
      status,
      score,
      level,
      commandsUsed: program.length,
      expandedCommandsUsed,
      completedAt: Date.now(),
    });
  };

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  return (
    <DndContext onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="maze-page">
        <div className="maze-header">
          <h1>{mazeTitle}</h1>
          <p>Drag blocks into the program area and guide the robot to the goal.</p>

          <div className="level-buttons">
            {Object.keys(activeMazeLevels).map((l) => (
              <button
                key={l}
                className={
                  level === Number(l) ? "level-btn active-level" : "level-btn"
                }
                onClick={() => changeLevel(Number(l))}
              >
                Level {l}
              </button>
            ))}
          </div>
        </div>

        <div className="maze-layout drag-layout">
          <div className="maze-board">
            <h2>Level {level}</h2>

            <div
              id="maze"
              style={{
                gridTemplateColumns: `repeat(${mazeCols}, 60px)`,
                gridTemplateRows: `repeat(${mazeRows}, 60px)`,
              }}
            >
              {mazeMap.map((row, y) =>
                row.map((cell, x) => {
                  let className = "cell";

                  if (cell === 1) className += " wall";
                  if (cell === 2) className += " goal";
                  if (player.x === x && player.y === y) className += " player";

                  return <div key={`${x}-${y}`} className={className}></div>;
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
                  key={`${block.label}-${index}`}
                  id={`palette-${block.label}-${index}`}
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
                    updateRepeatTimes={(id, value) =>
                      setProgram((prev) => updateRepeatTimes(prev, id, value))
                    }
                    updateWallDirection={(id, direction) =>
                      setProgram((prev) =>
                        updateWallDirection(prev, id, direction)
                      )
                    }
                  />
                ))
              )}
            </DroppableProgramArea>

            <div className="actions">
              <button className="run-btn" onClick={runProgram}>
                ▶ Run
              </button>

              <button className="clear-btn" onClick={clearProgram}>
                🗑 Clear
              </button>
            </div>

            <a className="back-link" href="/student-tasks">
              Back to Activities
            </a>
          </div>
        </div>
      </div>

      {activeDrag && (
        <div className="drag-preview">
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
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <button
      ref={setNodeRef}
      style={style}
      className={
        block.type === "repeat"
          ? "drag-block repeat-drag-block"
          : block.type === "ifWall" || block.type === "whileWall"
          ? "drag-block if-drag-block"
          : "drag-block"
      }
      {...listeners}
      {...attributes}
    >
      {block.symbol} {block.label}
    </button>
  );
}

function DroppableProgramArea({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className={isOver ? "program-drop-zone drop-active" : "program-drop-zone"}
    >
      {children}
    </div>
  );
}

function ProgramBlock({ block, updateRepeatTimes, updateWallDirection }) {
  if (block.type === "repeat") {
    return (
      <div className="program-repeat-block">
        <div className="program-repeat-header">
          🔁 Repeat{" "}
          <input
            type="number"
            min="1"
            value={block.times}
            onChange={(e) => updateRepeatTimes(block.id, e.target.value)}
            className="repeat-input-inline"
          />{" "}
          times
        </div>

        <BlockBodyDropZone id={block.id}>
          {block.body.length === 0 ? (
            <p className="empty-repeat">Drop blocks inside repeat.</p>
          ) : (
            block.body.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateRepeatTimes={updateRepeatTimes}
                updateWallDirection={updateWallDirection}
              />
            ))
          )}
        </BlockBodyDropZone>
      </div>
    );
  }

  if (block.type === "ifWall") {
    return (
      <div className="program-repeat-block if-program-block">
        <div className="program-repeat-header">
          ❓ IF wall{" "}
          <select
            value={block.direction}
            onChange={(e) => updateWallDirection(block.id, e.target.value)}
            className="repeat-input-inline"
          >
            <option value="up">up</option>
            <option value="down">down</option>
            <option value="left">left</option>
            <option value="right">right</option>
          </select>{" "}
          DO:
        </div>

        <BlockBodyDropZone id={block.id}>
          {block.body.length === 0 ? (
            <p className="empty-repeat">Drop blocks inside IF.</p>
          ) : (
            block.body.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateRepeatTimes={updateRepeatTimes}
                updateWallDirection={updateWallDirection}
              />
            ))
          )}
        </BlockBodyDropZone>
      </div>
    );
  }

  if (block.type === "whileWall") {
    return (
      <div className="program-repeat-block if-program-block">
        <div className="program-repeat-header">
          🔄 WHILE wall{" "}
          <select
            value={block.direction}
            onChange={(e) => updateWallDirection(block.id, e.target.value)}
            className="repeat-input-inline"
          >
            <option value="up">up</option>
            <option value="down">down</option>
            <option value="left">left</option>
            <option value="right">right</option>
          </select>{" "}
          DO:
        </div>

        <BlockBodyDropZone id={block.id}>
          {block.body.length === 0 ? (
            <p className="empty-repeat">Drop blocks inside WHILE.</p>
          ) : (
            block.body.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateRepeatTimes={updateRepeatTimes}
                updateWallDirection={updateWallDirection}
              />
            ))
          )}
        </BlockBodyDropZone>
      </div>
    );
  }

  return (
    <div className="program-normal-block">
      {block.symbol} {block.label}
    </div>
  );
}

function BlockBodyDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className={isOver ? "repeat-drop-zone drop-active" : "repeat-drop-zone"}
    >
      {children}
    </div>
  );
}