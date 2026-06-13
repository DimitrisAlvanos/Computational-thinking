import { useEffect, useState } from "react";
import "./maze.css";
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

export default function Maze() {
  const [level, setLevel] = useState(1);
  const [player, setPlayer] = useState({ x: 0, y: 0 });
  const [program, setProgram] = useState([]);
  const [message, setMessage] = useState("");
  const [blockIntro, setBlockIntro] = useState([]);
  const [aiHint, setAiHint] = useState("");
  const [hintLoading, setHintLoading] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [activeDrag, setActiveDrag] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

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


  const blockExplanations = {
    1: {
      key: "maze-move",
      icon: "➡️",
      title: "Move Blocks",
      text: "Move blocks move the player one cell up, down, left, or right. Use them to create the path to the goal."
    },
    3: {
      key: "maze-repeat",
      icon: "🔁",
      title: "Repeat",
      text: "Repeat runs the blocks inside it many times. It is useful when the same movement pattern happens again and again."
    },
    6: {
      key: "maze-if-wall",
      icon: "🧱",
      title: "If Wall",
      text: "If Wall checks whether there is a wall in the chosen direction. The blocks inside run only when that condition is true."
    },
    7: {
      key: "maze-while-wall",
      icon: "♾️",
      title: "While Wall",
      text: "While Wall keeps running the blocks inside as long as there is a wall in the selected direction. Be careful not to create an endless loop."
    }
  };

  useEffect(() => {
    const currentLevelNumber = Number(level);
    if (!currentLevelNumber) return;

    const newlyAvailableExplanations = Object.entries(blockExplanations)
      .filter(([firstLevel]) => currentLevelNumber >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }))
      .filter((explanation) => localStorage.getItem(`maze-block-explanation-${explanation.key}`) !== "yes");

    if (newlyAvailableExplanations.length > 0) {
      setBlockIntro(newlyAvailableExplanations);
    }
  }, [level]);

  const closeBlockIntro = () => {
    blockIntro.forEach((explanation) => {
      localStorage.setItem(`maze-block-explanation-${explanation.key}`, "yes");
    });
    setBlockIntro([]);
  };

  const showBlockExplanationsAgain = () => {
    const currentLevelNumber = Number(level);
    if (!currentLevelNumber) return;

    Object.values(blockExplanations).forEach((item) => {
      localStorage.removeItem(`maze-block-explanation-${item.key}`);
    });

    const availableExplanations = Object.entries(blockExplanations)
      .filter(([firstLevel]) => currentLevelNumber >= Number(firstLevel))
      .map(([firstLevel, explanation]) => ({ firstLevel: Number(firstLevel), ...explanation }));

    setBlockIntro(availableExplanations);
  };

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

  const findBlockById = (blocks, blockId) => {
    for (const block of blocks) {
      if (block.id === blockId) return block;
      if (isContainerBlock(block)) {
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
      if (isContainerBlock(block)) {
        const found = findBlockLocation(block.body || [], blockId, block.id);
        if (found) return found;
      }
    }
    return null;
  };

  const removeBlockById = (blocks, blockId) =>
    blocks
      .filter((block) => block.id !== blockId)
      .map((block) => {
        if (isContainerBlock(block)) {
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
      if (block.id === containerId && isContainerBlock(block)) {
        const body = [...(block.body || [])];
        const safeIndex = insertIndex === null ? body.length : Math.max(0, Math.min(insertIndex, body.length));
        body.splice(safeIndex, 0, newBlock);
        return { ...block, body };
      }

      if (isContainerBlock(block)) {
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
    if (!draggedBlock || containerId === draggedBlockId) return blocks;
    const withoutDragged = removeBlockById(blocks, draggedBlockId);
    return insertBlockInContainer(withoutDragged, containerId, draggedBlock);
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

  const changeLevel = (newLevel) => {
    if (running) return;

    setLevel(newLevel);
    setPlayer({ x: 0, y: 0 });
    setProgram([]);
    setMessage("");
    setAiHint("");
    setHintsUsed(0);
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

      const goalPosition = (() => {
        for (let y = 0; y < mazeMap.length; y++) {
          for (let x = 0; x < mazeMap[y].length; x++) {
            if (mazeMap[y][x] === 2) return { x, y };
          }
        }
        return null;
      })();

      const response = await fetch("http://localhost:5000/api/ai/hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          game: "maze",
          level,
          title: mazeTitle || "Maze Game",
          blocks: program,
          blocksUsed: program.length,
          optimalBlocks: activeOptimalBlocks[level] || 10,
          currentPosition: player,
          collected: 0,
          target: goalPosition,
          lastMessage: message,
          mapInfo: {
            rows: mazeRows,
            cols: mazeCols,
            player,
            goal: goalPosition,
            map: mazeMap,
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
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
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
          <button type="button" onClick={showBlockExplanationsAgain} style={{ marginTop: "12px", border: "none", borderRadius: "999px", padding: "9px 13px", background: "#eef2ff", color: "#3730a3", fontWeight: "bold", cursor: "pointer" }}>
            Show block explanations again
          </button>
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

            <TrashZone />

            <div className="actions">
              <button className="run-btn" onClick={runProgram}>
                ▶ Run
              </button>

              <button className="clear-btn" onClick={clearProgram}>
                🗑 Clear
              </button>

              <button
                onClick={getAIHint}
                disabled={running || hintLoading}
                style={{ flex: 1, background: "#7c3aed", color: "white", border: "none", padding: "12px", borderRadius: "12px", cursor: "pointer", fontWeight: "bold" }}
              >
                {hintLoading ? "Thinking..." : `🤖 AI Hint (${hintsUsed}/3)`}
              </button>
            </div>

            {aiHint && (
              <div style={{ marginTop: "-6px", marginBottom: "18px", padding: "13px", borderRadius: "14px", background: "#f5f3ff", border: "1px solid #c4b5fd", color: "#4c1d95" }}>
                <strong>🤖 AI Hint</strong>
                <p style={{ margin: "6px 0 0", lineHeight: 1.45 }}>{aiHint}</p>
              </div>
            )}

            <a className="back-link" href="/student-tasks">
              Back to Activities
            </a>
          </div>
        </div>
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

function DraggablePaletteBlock({ id, block }) {
  const { attributes, listeners, setNodeRef, isDragging } =
    useDraggable({
      id,
      data: { ...block, from: "palette" },
    });

  const style = {
    opacity: isDragging ? 0.35 : 1,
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
  const { setNodeRef, isOver } = useDroppable({ id, data: { containerId: id } });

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

function ProgramBlock({ block, updateRepeatTimes, updateWallDirection }) {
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
    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: "24px", height: "24px", marginRight: "8px", borderRadius: "7px", background: "rgba(255,255,255,.45)", cursor: "grab", userSelect: "none", touchAction: "none" }} {...listeners} {...attributes}>☰</span>
  );
  if (block.type === "repeat") {
    return (
      <div ref={setBlockRefs} className="program-repeat-block" style={dragStyle}>
        <div className="program-repeat-header">
          {dragHandle}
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
      <div ref={setBlockRefs} className="program-repeat-block if-program-block" style={dragStyle}>
        <div className="program-repeat-header">
          {dragHandle}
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
      <div ref={setBlockRefs} className="program-repeat-block if-program-block" style={dragStyle}>
        <div className="program-repeat-header">
          {dragHandle}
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
    <div ref={setBlockRefs} className="program-normal-block" style={dragStyle}>
      {dragHandle}
      {block.symbol} {block.label}
    </div>
  );
}

function BlockBodyDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { containerId: id } });

  return (
    <div
      ref={setNodeRef}
      className={isOver ? "repeat-drop-zone drop-active" : "repeat-drop-zone"}
    >
      {children}
    </div>
  );
}