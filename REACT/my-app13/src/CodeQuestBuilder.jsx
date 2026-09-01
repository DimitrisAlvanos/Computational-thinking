import { useEffect, useMemo, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  updateDoc,
} from "firebase/firestore";

const LEVEL_NUMBERS = Array.from({ length: 10 }, (_, index) => index + 1);
const DIRECTIONS = ["north", "east", "south", "west"];

const BLOCK_CATALOG = [
  { key: "moveForward", label: "Move Forward", icon: "⬆️" },
  { key: "turn", label: "Turn Left / Right", icon: "↪️" },
  { key: "pickUp", label: "Pick Up Diamond", icon: "💎" },
  { key: "shovel", label: "Shovel Gravel", icon: "⛏️" },
  { key: "render", label: "Render / Scan Enemy", icon: "📡" },
  { key: "aim", label: "Aim", icon: "🎯" },
  { key: "shoot", label: "Shoot", icon: "💥" },
  { key: "repeat", label: "Repeat", icon: "🔁" },
  { key: "repeatUntilGoal", label: "Repeat Until Mission Complete", icon: "🔄" },
  { key: "while", label: "While", icon: "♻️" },
  { key: "if", label: "If", icon: "❓" },
  { key: "ifElse", label: "If / Else", icon: "🔀" },
  { key: "functionDef", label: "Define Function", icon: "🧠" },
  { key: "callFunction", label: "Call Function", icon: "📞" },
  { key: "setVariable", label: "Set Variable", icon: "📦" },
  { key: "changeVariable", label: "Change Variable", icon: "➕" },
  { key: "forLoop", label: "For Loop", icon: "🔢" },
];

const CONCEPTS = [
  { key: "sequence", label: "Sequence" },
  { key: "shooting", label: "Shooting / sensing" },
  { key: "repeat", label: "Repeat loop" },
  { key: "conditional", label: "Conditional" },
  { key: "ifElse", label: "If / Else" },
  { key: "nestedLoop", label: "Nested loops" },
  { key: "whileLoop", label: "While loop" },
  { key: "function", label: "Functions" },
  { key: "variables", label: "Variables" },
  { key: "forLoop", label: "For loop" },
  { key: "untilLoop", label: "Repeat Until" },
  { key: "mining", label: "Mining actions" },
];

const allBlocks = () => BLOCK_CATALOG.map((block) => block.key);

const createEmptyMap = (rows, cols) => {
  const map = Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) => {
      const border =
        y === 0 || x === 0 || y === rows - 1 || x === cols - 1;
      return border ? "#" : ".";
    })
  );

  map[rows - 2][cols - 2] = "G";
  return map;
};

const createLevel = (level, rows, cols) => ({
  id: level,
  rows,
  cols,
  title: `Level ${level} - Custom Mission`,
  goalText:
    "Complete the mission objectives and reach extraction using programming blocks.",
  map: createEmptyMap(rows, cols),
  start: { x: 1, y: 1, direction: "east" },
  allowed: allBlocks(),
  requiredConcepts: [],
  optimalBlocks: 24,
  enemyHp: {},
});

const createLevels = (rows, cols) =>
  Object.fromEntries(
    LEVEL_NUMBERS.map((level) => [
      level,
      createLevel(level, rows, cols),
    ])
  );

const clone = (value) => JSON.parse(JSON.stringify(value));

const pointKey = (x, y) => `${x}-${y}`;

const countCells = (map, target) =>
  map.reduce(
    (sum, row) =>
      sum + row.filter((cell) => cell === target).length,
    0
  );

const isReachable = (level) => {
  const map = level.map;
  const rows = map.length;
  const cols = map[0]?.length || 0;
  const queue = [{ x: level.start.x, y: level.start.y }];
  const visited = new Set([
    pointKey(level.start.x, level.start.y),
  ]);
  const directions = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length) {
    const current = queue.shift();

    for (const [dx, dy] of directions) {
      const x = current.x + dx;
      const y = current.y + dy;
      const key = pointKey(x, y);

      if (
        x >= 0 &&
        x < cols &&
        y >= 0 &&
        y < rows &&
        map[y][x] !== "#" &&
        !visited.has(key)
      ) {
        visited.add(key);
        queue.push({ x, y });
      }
    }
  }

  const objectives = [];

  map.forEach((row, y) =>
    row.forEach((cell, x) => {
      if (["G", "D", "R", "E"].includes(cell)) {
        objectives.push(pointKey(x, y));
      }
    })
  );

  return objectives.every((key) => visited.has(key));
};

export default function CodeQuestBuilder() {
  const [teacherId, setTeacherId] = useState("");
  const [title, setTitle] = useState("Custom Code Quest");
  const [levels, setLevels] = useState(() =>
    createLevels(13, 13)
  );
  const [currentLevel, setCurrentLevel] = useState(1);
  const [selectedTool, setSelectedTool] = useState("wall");
  const [enemyHp, setEnemyHp] = useState(1);
  const [status, setStatus] = useState("");
  const [editingId, setEditingId] = useState("");
  const [loadingExisting, setLoadingExisting] = useState(false);

  const currentData = levels[currentLevel];

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }

      const userSnap = await getDoc(doc(db, "users", user.uid));

      if (!userSnap.exists() || userSnap.data().role !== "teacher") {
        window.location.href = "/login";
        return;
      }

      setTeacherId(user.uid);
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const editId = params.get("edit");

    if (!editId) return;

    setLoadingExisting(true);

    const load = async () => {
      try {
        const snap = await getDoc(doc(db, "customGames", editId));

        if (!snap.exists()) {
          setStatus("❌ Code Quest configuration was not found.");
          return;
        }

        const game = snap.data();

        if (game.type !== "code-quest" || !game.codeQuestLevels) {
          setStatus("❌ This custom game is not a Code Quest.");
          return;
        }

        const fallbackRows = Number(game.rows || 13);
        const fallbackCols = Number(game.cols || 13);
        const nextLevels = {};

        LEVEL_NUMBERS.forEach((level) => {
          const saved = game.codeQuestLevels[level] || {};
          const savedMap =
            Array.isArray(saved.map) && saved.map.length
              ? saved.map.map((row) => String(row).split(""))
              : null;
          const levelRows = Math.max(
            9,
            Math.min(
              Number(saved.rows || savedMap?.length || fallbackRows),
              17
            )
          );
          const levelCols = Math.max(
            9,
            Math.min(
              Number(saved.cols || savedMap?.[0]?.length || fallbackCols),
              17
            )
          );

          nextLevels[level] = {
            id: level,
            rows: levelRows,
            cols: levelCols,
            title:
              saved.title || `Level ${level} - Custom Mission`,
            goalText:
              saved.goalText ||
              "Complete the mission objectives and reach extraction using programming blocks.",
            map:
              savedMap || createEmptyMap(levelRows, levelCols),
            start: {
              x: Number(saved.start?.x ?? 1),
              y: Number(saved.start?.y ?? 1),
              direction: saved.start?.direction || "east",
            },
            allowed:
              Array.isArray(saved.allowed) && saved.allowed.length
                ? saved.allowed
                : allBlocks(),
            requiredConcepts: Array.isArray(saved.requiredConcepts)
              ? saved.requiredConcepts
              : [],
            optimalBlocks: Number(saved.optimalBlocks || 24),
            enemyHp:
              saved.enemyHp && typeof saved.enemyHp === "object"
                ? saved.enemyHp
                : {},
          };
        });

        setEditingId(editId);
        setTitle(game.title || "Custom Code Quest");
        setLevels(nextLevels);
        setCurrentLevel(1);
        setStatus("✅ Existing Code Quest loaded. Edit and save when ready.");
      } catch (error) {
        console.error("Load Code Quest error:", error);
        setStatus("❌ Failed to load this Code Quest.");
      } finally {
        setLoadingExisting(false);
      }
    };

    load();
  }, []);

  const updateCurrentLevel = (updater) => {
    setLevels((prev) => ({
      ...prev,
      [currentLevel]: updater(prev[currentLevel]),
    }));
    setStatus("");
  };

  const changeGridSize = (newRows, newCols) => {
    const safeRows = Math.max(
      9,
      Math.min(Number(newRows) || 9, 17)
    );
    const safeCols = Math.max(
      9,
      Math.min(Number(newCols) || 9, 17)
    );

    if (
      safeRows === currentData.rows &&
      safeCols === currentData.cols
    ) {
      return;
    }

    updateCurrentLevel((levelData) => {
      const oldMap = levelData.map;
      const oldRows = oldMap.length;
      const oldCols = oldMap[0]?.length || 0;
      const nextMap = createEmptyMap(safeRows, safeCols);

      // Remove the automatically created goal before copying the old map.
      nextMap[safeRows - 2][safeCols - 2] = ".";

      const copyRows = Math.min(oldRows - 1, safeRows - 1);
      const copyCols = Math.min(oldCols - 1, safeCols - 1);

      for (let y = 1; y < copyRows; y += 1) {
        for (let x = 1; x < copyCols; x += 1) {
          nextMap[y][x] = oldMap[y][x];
        }
      }

      // Keep exactly one goal. If the old goal was cropped out, create a new one.
      let goalFound = false;
      for (let y = 1; y < safeRows - 1; y += 1) {
        for (let x = 1; x < safeCols - 1; x += 1) {
          if (nextMap[y][x] === "G") {
            if (!goalFound) {
              goalFound = true;
            } else {
              nextMap[y][x] = ".";
            }
          }
        }
      }

      if (!goalFound) {
        nextMap[safeRows - 2][safeCols - 2] = "G";
      }

      const nextStart = {
        ...levelData.start,
        x:
          levelData.start.x > 0 && levelData.start.x < safeCols - 1
            ? levelData.start.x
            : 1,
        y:
          levelData.start.y > 0 && levelData.start.y < safeRows - 1
            ? levelData.start.y
            : 1,
      };

      // Start must always remain on an empty tile.
      nextMap[nextStart.y][nextStart.x] = ".";

      const nextEnemyHp = {};
      Object.entries(levelData.enemyHp || {}).forEach(([key, hp]) => {
        const [x, y] = key.split("-").map(Number);
        if (
          y > 0 &&
          y < safeRows - 1 &&
          x > 0 &&
          x < safeCols - 1 &&
          nextMap[y]?.[x] === "E"
        ) {
          nextEnemyHp[key] = hp;
        }
      });

      return {
        ...levelData,
        rows: safeRows,
        cols: safeCols,
        map: nextMap,
        start: nextStart,
        enemyHp: nextEnemyHp,
      };
    });

    setStatus(
      `✅ Level ${currentLevel} grid changed to ${safeRows} × ${safeCols}. Other levels were not changed.`
    );
  };

  const handleCellClick = (x, y) => {
    updateCurrentLevel((levelData) => {
      const next = clone(levelData);
      const key = pointKey(x, y);
      const cell = next.map[y][x];
      const isStart =
        next.start.x === x && next.start.y === y;

      if (selectedTool === "start") {
        if (cell !== ".") {
          setStatus("⚠ Start must be placed on an empty cell.");
          return levelData;
        }

        next.start = {
          ...next.start,
          x,
          y,
        };

        return next;
      }

      if (isStart && selectedTool !== "empty") {
        setStatus("⚠ Move the start before placing an object here.");
        return levelData;
      }

      if (selectedTool === "empty") {
        if (
          x === 0 ||
          y === 0 ||
          x === currentData.cols - 1 ||
          y === currentData.rows - 1
        ) {
          next.map[y][x] = "#";
        } else {
          next.map[y][x] = ".";
        }

        delete next.enemyHp[key];
        return next;
      }

      if (selectedTool === "wall") {
        if (
          x === 0 ||
          y === 0 ||
          x === currentData.cols - 1 ||
          y === currentData.rows - 1
        ) {
          next.map[y][x] = "#";
          return next;
        }

        next.map[y][x] = cell === "#" ? "." : "#";
        delete next.enemyHp[key];
        return next;
      }

      if (selectedTool === "goal") {
        next.map = next.map.map((row) =>
          row.map((value) => (value === "G" ? "." : value))
        );
        next.map[y][x] = "G";
        delete next.enemyHp[key];
        return next;
      }

      if (selectedTool === "diamond") {
        next.map[y][x] = cell === "D" ? "." : "D";
        delete next.enemyHp[key];
        return next;
      }

      if (selectedTool === "gravel") {
        next.map[y][x] = cell === "R" ? "." : "R";
        delete next.enemyHp[key];
        return next;
      }

      if (selectedTool === "enemy") {
        if (cell === "E") {
          next.map[y][x] = ".";
          delete next.enemyHp[key];
        } else {
          next.map[y][x] = "E";
          next.enemyHp[key] = Number(enemyHp || 1);
        }

        return next;
      }

      return next;
    });
  };

  const toggleBlock = (blockKey) => {
    updateCurrentLevel((levelData) => {
      const has = levelData.allowed.includes(blockKey);

      return {
        ...levelData,
        allowed: has
          ? levelData.allowed.filter((key) => key !== blockKey)
          : [...levelData.allowed, blockKey],
      };
    });
  };

  const toggleConcept = (conceptKey) => {
    updateCurrentLevel((levelData) => {
      const has = levelData.requiredConcepts.includes(conceptKey);

      return {
        ...levelData,
        requiredConcepts: has
          ? levelData.requiredConcepts.filter(
              (key) => key !== conceptKey
            )
          : [...levelData.requiredConcepts, conceptKey],
      };
    });
  };

  const setAllBlocks = (enabled) => {
    updateCurrentLevel((levelData) => ({
      ...levelData,
      allowed: enabled ? allBlocks() : [],
    }));
  };

  const copyCurrentToNext = () => {
    if (currentLevel >= 10) {
      setStatus("⚠ Level 10 has no next level.");
      return;
    }

    setLevels((prev) => ({
      ...prev,
      [currentLevel + 1]: {
        ...clone(prev[currentLevel]),
        id: currentLevel + 1,
        title: `Level ${currentLevel + 1} - Custom Mission`,
      },
    }));

    setCurrentLevel(currentLevel + 1);
    setStatus("✅ Level copied to the next slot.");
  };

  const resetCurrentLevel = () => {
    const shouldReset = window.confirm(
      `Reset Level ${currentLevel}?`
    );

    if (!shouldReset) return;

    setLevels((prev) => ({
      ...prev,
      [currentLevel]: createLevel(
        currentLevel,
        currentData.rows,
        currentData.cols
      ),
    }));

    setStatus(`✅ Level ${currentLevel} reset.`);
  };

  const validationError = () => {
    if (!title.trim()) return "⚠ Give the custom game a title.";

    for (const level of LEVEL_NUMBERS) {
      const data = levels[level];
      const goalCount = countCells(data.map, "G");

      if (goalCount !== 1) {
        return `⚠ Level ${level} must contain exactly one extraction goal.`;
      }

      if (
        data.map[data.start.y]?.[data.start.x] !== "."
      ) {
        return `⚠ Level ${level} start must be on an empty cell.`;
      }

      if (!isReachable(data)) {
        return `⚠ Level ${level} contains an objective that cannot be reached from the start.`;
      }

      if (!data.allowed.length) {
        return `⚠ Level ${level} must allow at least one programming block.`;
      }

      if (Number(data.optimalBlocks) < 1) {
        return `⚠ Level ${level} needs a valid optimal block value.`;
      }
    }

    return "";
  };

  const serializeLevels = () => {
    const result = {};

    LEVEL_NUMBERS.forEach((level) => {
      const data = levels[level];

      result[level] = {
        id: level,
        rows: data.rows,
        cols: data.cols,
        title: data.title.trim(),
        goalText: data.goalText.trim(),
        map: data.map.map((row) => row.join("")),
        start: data.start,
        allowed: data.allowed,
        requiredConcepts: data.requiredConcepts,
        requiredDiamonds: countCells(data.map, "D"),
        requiredGravel: countCells(data.map, "R"),
        requiredEnemies: countCells(data.map, "E"),
        optimalBlocks: Number(data.optimalBlocks),
        enemyHp: data.enemyHp,
      };
    });

    return result;
  };

  const saveGame = async () => {
    if (!teacherId) {
      setStatus("⚠ Teacher account is still loading.");
      return;
    }

    const error = validationError();

    if (error) {
      setStatus(error);
      return;
    }

    const payload = {
      title: title.trim(),
      type: "code-quest",
      teacherId,
      // Kept for backwards compatibility with older saved games.
      // Each level now stores its own rows/cols inside codeQuestLevels.
      rows: levels[1]?.rows || 13,
      cols: levels[1]?.cols || 13,
      codeQuestLevels: serializeLevels(),
      updatedAt: Date.now(),
    };

    try {
      if (editingId) {
        await updateDoc(
          doc(db, "customGames", editingId),
          payload
        );

        setStatus("✅ Custom Code Quest updated!");
      } else {
        await addDoc(collection(db, "customGames"), {
          ...payload,
          createdAt: Date.now(),
        });

        setStatus(
          "✅ Custom Code Quest saved! It is now available in Teacher Dashboard."
        );
      }
    } catch (error) {
      console.error("Save Code Quest error:", error);
      setStatus("❌ Failed to save Code Quest.");
    }
  };

  const cellSummary = useMemo(
    () => ({
      diamonds: countCells(currentData.map, "D"),
      gravel: countCells(currentData.map, "R"),
      enemies: countCells(currentData.map, "E"),
    }),
    [currentData]
  );

  if (loadingExisting) {
    return (
      <div style={styles.page}>
        <div style={styles.card}>Loading Code Quest configuration...</div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <p style={styles.eyebrow}>Logic Builders</p>
          <h1 style={styles.title}>Code Quest Builder 🚀</h1>
          <p style={styles.subtitle}>
            Design 10 complete programming missions before assigning them to students.
          </p>
        </div>

        <button
          style={styles.backBtn}
          onClick={() =>
            (window.location.href = "/teacher-dashboard")
          }
        >
          Back to Dashboard
        </button>
      </div>

      <div style={styles.levelBar}>
        {LEVEL_NUMBERS.map((level) => (
          <button
            key={level}
            type="button"
            style={{
              ...styles.levelBtn,
              ...(currentLevel === level
                ? styles.levelBtnActive
                : {}),
            }}
            onClick={() => setCurrentLevel(level)}
          >
            {level}
          </button>
        ))}
      </div>

      <div style={styles.layout}>
        <section style={styles.card}>
          <h2 style={styles.sectionTitle}>Game Settings</h2>

          <label style={styles.label}>Custom Game Title</label>
          <input
            style={styles.input}
            value={title}
            onChange={(event) =>
              setTitle(event.target.value)
            }
          />

          <div style={styles.twoCols}>
            <div>
              <label style={styles.label}>Rows</label>
              <input
                style={styles.input}
                type="number"
                min="9"
                max="17"
                value={currentData.rows}
                onChange={(event) =>
                  changeGridSize(
                    event.target.value,
                    currentData.cols
                  )
                }
              />
            </div>
            <div>
              <label style={styles.label}>Columns</label>
              <input
                style={styles.input}
                type="number"
                min="9"
                max="17"
                value={currentData.cols}
                onChange={(event) =>
                  changeGridSize(
                    currentData.rows,
                    event.target.value
                  )
                }
              />
            </div>
          </div>

          <p style={styles.gridHint}>
            Grid size applies only to Level {currentLevel}. Each level can use a different map size.
          </p>

          <h3 style={styles.subheading}>
            Level {currentLevel} Mission
          </h3>

          <label style={styles.label}>Mission Title</label>
          <input
            style={styles.input}
            value={currentData.title}
            onChange={(event) =>
              updateCurrentLevel((data) => ({
                ...data,
                title: event.target.value,
              }))
            }
          />

          <label style={styles.label}>Mission Objective</label>
          <textarea
            style={styles.textarea}
            value={currentData.goalText}
            onChange={(event) =>
              updateCurrentLevel((data) => ({
                ...data,
                goalText: event.target.value,
              }))
            }
          />

          <label style={styles.label}>Start Facing</label>
          <select
            style={styles.input}
            value={currentData.start.direction}
            onChange={(event) =>
              updateCurrentLevel((data) => ({
                ...data,
                start: {
                  ...data.start,
                  direction: event.target.value,
                },
              }))
            }
          >
            {DIRECTIONS.map((direction) => (
              <option key={direction} value={direction}>
                {direction}
              </option>
            ))}
          </select>

          <label style={styles.label}>Map Tool</label>
          <select
            style={styles.input}
            value={selectedTool}
            onChange={(event) =>
              setSelectedTool(event.target.value)
            }
          >
            <option value="wall">⬛ Wall</option>
            <option value="start">🤖 Start</option>
            <option value="goal">🏁 Extraction Goal</option>
            <option value="diamond">💎 Diamond</option>
            <option value="gravel">🪨 Gravel</option>
            <option value="enemy">👾 Enemy</option>
            <option value="empty">⬜ Clear Cell</option>
          </select>

          {selectedTool === "enemy" && (
            <>
              <label style={styles.label}>Enemy HP</label>
              <select
                style={styles.input}
                value={enemyHp}
                onChange={(event) =>
                  setEnemyHp(Number(event.target.value))
                }
              >
                {[1, 2, 3, 4, 5].map((hp) => (
                  <option key={hp} value={hp}>
                    {hp} HP
                  </option>
                ))}
              </select>
            </>
          )}

          <label style={styles.label}>
            Optimal Source Blocks
          </label>
          <input
            style={styles.input}
            type="number"
            min="1"
            value={currentData.optimalBlocks}
            onChange={(event) =>
              updateCurrentLevel((data) => ({
                ...data,
                optimalBlocks: Math.max(
                  1,
                  Number(event.target.value || 1)
                ),
              }))
            }
          />

          <div style={styles.summaryBox}>
            <span>💎 {cellSummary.diamonds}</span>
            <span>🪨 {cellSummary.gravel}</span>
            <span>👾 {cellSummary.enemies}</span>
          </div>

          <button
            type="button"
            style={styles.secondaryBtn}
            onClick={copyCurrentToNext}
          >
            Copy Level to Next
          </button>

          <button
            type="button"
            style={styles.resetBtn}
            onClick={resetCurrentLevel}
          >
            Reset Current Level
          </button>
        </section>

        <section style={styles.card}>
          <div style={styles.previewHeader}>
            <div>
              <h2 style={styles.sectionTitle}>
                Level {currentLevel} Map
              </h2>
              <p style={styles.muted}>
                Click cells using the selected tool. All objectives must remain reachable.
              </p>
            </div>
          </div>

          <div style={styles.gridWrap}>
            <div
              style={{
                ...styles.grid,
                gridTemplateColumns: `repeat(${currentData.cols}, 42px)`,
                gridTemplateRows: `repeat(${currentData.rows}, 42px)`,
              }}
            >
              {currentData.map.map((row, y) =>
                row.map((cell, x) => {
                  const key = pointKey(x, y);
                  const isStart =
                    currentData.start.x === x &&
                    currentData.start.y === y;

                  const symbol = isStart
                    ? "🤖"
                    : cell === "G"
                    ? "🏁"
                    : cell === "D"
                    ? "💎"
                    : cell === "R"
                    ? "🪨"
                    : cell === "E"
                    ? "👾"
                    : "";

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        handleCellClick(x, y)
                      }
                      title={
                        cell === "E"
                          ? `Enemy HP: ${
                              currentData.enemyHp[key] || 1
                            }`
                          : `${x}, ${y}`
                      }
                      style={{
                        ...styles.cell,
                        ...(cell === "#"
                          ? styles.wallCell
                          : {}),
                        ...(cell === "G"
                          ? styles.goalCell
                          : {}),
                      }}
                    >
                      {symbol}
                      {cell === "E" && (
                        <small style={styles.enemyHp}>
                          {currentData.enemyHp[key] || 1}
                        </small>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div style={styles.legend}>
            <span>🤖 Start</span>
            <span>⬛ Wall</span>
            <span>🏁 Goal</span>
            <span>💎 Diamond</span>
            <span>🪨 Gravel</span>
            <span>👾 Enemy</span>
          </div>
        </section>

        <section style={styles.card}>
          <div style={styles.blockHeader}>
            <div>
              <h2 style={styles.sectionTitle}>
                Programming Requirements
              </h2>
              <p style={styles.muted}>
                Choose what students may use and which concepts are required for this level.
              </p>
            </div>
          </div>

          <div style={styles.inlineButtons}>
            <button
              type="button"
              style={styles.miniBtn}
              onClick={() => setAllBlocks(true)}
            >
              Enable All Blocks
            </button>
            <button
              type="button"
              style={styles.miniBtn}
              onClick={() => setAllBlocks(false)}
            >
              Disable All
            </button>
          </div>

          <h3 style={styles.subheading}>Available Blocks</h3>

          <div style={styles.checkGrid}>
            {BLOCK_CATALOG.map((block) => {
              const checked =
                currentData.allowed.includes(block.key);

              return (
                <label
                  key={block.key}
                  style={{
                    ...styles.checkCard,
                    ...(checked
                      ? styles.checkCardActive
                      : {}),
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      toggleBlock(block.key)
                    }
                  />
                  <span>{block.icon}</span>
                  <span>{block.label}</span>
                </label>
              );
            })}
          </div>

          <h3 style={styles.subheading}>
            Required Programming Concepts
          </h3>

          <div style={styles.checkGrid}>
            {CONCEPTS.map((concept) => {
              const checked =
                currentData.requiredConcepts.includes(
                  concept.key
                );

              return (
                <label
                  key={concept.key}
                  style={{
                    ...styles.checkCard,
                    ...(checked
                      ? styles.conceptActive
                      : {}),
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      toggleConcept(concept.key)
                    }
                  />
                  <span>{concept.label}</span>
                </label>
              );
            })}
          </div>

          <div style={styles.saveArea}>
            <button
              type="button"
              style={styles.saveBtn}
              onClick={saveGame}
            >
              {editingId
                ? "Update Custom Code Quest"
                : "Save Custom Code Quest"}
            </button>

            {status && (
              <p style={styles.status}>{status}</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f3f6fb",
    color: "#1f2937",
    padding: "28px",
    fontFamily: "Arial, sans-serif",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "20px",
    flexWrap: "wrap",
    marginBottom: "20px",
  },
  eyebrow: {
    margin: 0,
    color: "#2563eb",
    fontSize: "12px",
    fontWeight: "bold",
    textTransform: "uppercase",
    letterSpacing: "0.6px",
  },
  title: {
    margin: "6px 0",
    fontSize: "34px",
  },
  subtitle: {
    margin: 0,
    color: "#64748b",
  },
  backBtn: {
    border: "none",
    borderRadius: "10px",
    background: "#111827",
    color: "white",
    padding: "11px 16px",
    cursor: "pointer",
    fontWeight: "bold",
  },
  levelBar: {
    display: "flex",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: "8px",
    marginBottom: "22px",
  },
  levelBtn: {
    width: "42px",
    height: "42px",
    border: "none",
    borderRadius: "999px",
    background: "#dbeafe",
    color: "#1e40af",
    cursor: "pointer",
    fontWeight: "bold",
  },
  levelBtnActive: {
    background: "#2563eb",
    color: "white",
  },
  layout: {
    display: "grid",
    gridTemplateColumns:
      "340px minmax(560px, 1fr) minmax(390px, 470px)",
    gap: "20px",
    alignItems: "flex-start",
  },
  card: {
    background: "white",
    borderRadius: "18px",
    padding: "22px",
    boxShadow: "0 8px 22px rgba(0,0,0,.08)",
  },
  sectionTitle: {
    margin: "0 0 8px",
  },
  subheading: {
    margin: "22px 0 10px",
    fontSize: "15px",
  },
  label: {
    display: "block",
    marginTop: "14px",
    marginBottom: "6px",
    fontWeight: "bold",
    fontSize: "13px",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    border: "1px solid #d1d5db",
    borderRadius: "9px",
    padding: "10px",
    background: "white",
  },
  textarea: {
    width: "100%",
    minHeight: "90px",
    boxSizing: "border-box",
    border: "1px solid #d1d5db",
    borderRadius: "9px",
    padding: "10px",
    resize: "vertical",
    fontFamily: "inherit",
  },
  twoCols: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "10px",
  },
  gridHint: {
    margin: "8px 0 0",
    color: "#64748b",
    fontSize: "11px",
    lineHeight: 1.4,
  },
  summaryBox: {
    display: "flex",
    gap: "8px",
    marginTop: "14px",
    padding: "10px",
    borderRadius: "10px",
    background: "#f8fafc",
    fontWeight: "bold",
  },
  secondaryBtn: {
    width: "100%",
    marginTop: "12px",
    border: "none",
    borderRadius: "9px",
    padding: "10px",
    background: "#2563eb",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
  resetBtn: {
    width: "100%",
    marginTop: "8px",
    border: "none",
    borderRadius: "9px",
    padding: "10px",
    background: "#fee2e2",
    color: "#991b1b",
    cursor: "pointer",
    fontWeight: "bold",
  },
  muted: {
    margin: 0,
    color: "#64748b",
    fontSize: "13px",
    lineHeight: 1.45,
  },
  previewHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: "10px",
  },
  gridWrap: {
    overflow: "auto",
    marginTop: "16px",
  },
  grid: {
    display: "grid",
    width: "fit-content",
    gap: "2px",
    margin: "0 auto",
    padding: "8px",
    borderRadius: "14px",
    background: "#111827",
  },
  cell: {
    position: "relative",
    width: "42px",
    height: "42px",
    border: "none",
    borderRadius: "5px",
    background: "#e2e8f0",
    fontSize: "18px",
    cursor: "pointer",
  },
  wallCell: {
    background: "#334155",
  },
  goalCell: {
    background: "#dcfce7",
    boxShadow: "inset 0 0 0 2px #22c55e",
  },
  enemyHp: {
    position: "absolute",
    right: "2px",
    bottom: "1px",
    minWidth: "13px",
    height: "13px",
    borderRadius: "999px",
    background: "#991b1b",
    color: "white",
    fontSize: "8px",
    lineHeight: "13px",
    fontWeight: "bold",
  },
  legend: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
    justifyContent: "center",
    marginTop: "12px",
    fontSize: "12px",
    color: "#64748b",
  },
  blockHeader: {
    display: "flex",
    justifyContent: "space-between",
  },
  inlineButtons: {
    display: "flex",
    gap: "8px",
    marginTop: "12px",
  },
  miniBtn: {
    border: "none",
    borderRadius: "8px",
    padding: "8px 10px",
    background: "#e2e8f0",
    color: "#334155",
    cursor: "pointer",
    fontWeight: "bold",
  },
  checkGrid: {
    display: "grid",
    gridTemplateColumns:
      "repeat(auto-fit, minmax(160px, 1fr))",
    gap: "8px",
  },
  checkCard: {
    display: "flex",
    alignItems: "center",
    gap: "7px",
    padding: "9px",
    borderRadius: "9px",
    background: "#f8fafc",
    border: "1px solid #e2e8f0",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: "bold",
  },
  checkCardActive: {
    background: "#eff6ff",
    borderColor: "#93c5fd",
    color: "#1e40af",
  },
  conceptActive: {
    background: "#ecfdf5",
    borderColor: "#86efac",
    color: "#166534",
  },
  saveArea: {
    marginTop: "20px",
    borderTop: "1px solid #e5e7eb",
    paddingTop: "16px",
  },
  saveBtn: {
    width: "100%",
    border: "none",
    borderRadius: "10px",
    padding: "12px",
    background: "#16a34a",
    color: "white",
    cursor: "pointer",
    fontWeight: "bold",
  },
  status: {
    marginBottom: 0,
    color: "#2563eb",
    fontWeight: "bold",
    lineHeight: 1.45,
  },
};

