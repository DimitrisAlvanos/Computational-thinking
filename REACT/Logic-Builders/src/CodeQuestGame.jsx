import { useEffect, useMemo, useRef, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MAX_RUNTIME_STEPS = 900;
const MAX_LOOP_ITERATIONS = 120;
const CELL_SIZE = 54;
const BOARD_GAP = 3;
const BOARD_PADDING = 13;
const PLAYER_MODEL = "/images/codequest-player.png";
const ENEMY_MODEL = "/images/codequest-enemy.png";
const SCAN_BEAM_IMAGE = "/images/codequest-scan-beam.png";
const SHOT_BEAM_IMAGE = "/images/codequest-shot-beam.png";

const DIRS = [
  { name: "north", dx: 0, dy: -1, symbol: "⬆️" },
  { name: "east", dx: 1, dy: 0, symbol: "➡️" },
  { name: "south", dx: 0, dy: 1, symbol: "⬇️" },
  { name: "west", dx: -1, dy: 0, symbol: "⬅️" },
];

const DIR_INDEX = {
  north: 0,
  east: 1,
  south: 2,
  west: 3,
};

const LOOP_TYPES = new Set(["repeat", "repeatUntilGoal", "while", "forLoop"]);
const SINGLE_BODY_TYPES = new Set([
  "repeat",
  "repeatUntilGoal",
  "while",
  "if",
  "forLoop",
  "functionDef",
]);

const CONDITION_OPTIONS = [
  { value: "pathAhead", label: "path ahead" },
  { value: "pathLeft", label: "path left" },
  { value: "pathRight", label: "path right" },
  { value: "onDiamond", label: "standing on diamond" },
  { value: "onGravel", label: "standing on gravel" },
  { value: "enemyAhead", label: "enemy ahead" },
  { value: "enemyExists", label: "enemy exists" },
  { value: "enemyInRange", label: "enemy in range" },
  { value: "missionIncomplete", label: "mission incomplete" },
  { value: "variableLessThan", label: "variable < value" },
  { value: "variableEquals", label: "variable == value" },
];

const VARIABLE_NAMES = ["counter", "steps", "ammo", "score", "i", "j"];
const FUNCTION_NAMES = ["route", "mineRoute", "attack", "missionStep"];

const BLOCK_LIBRARY = {
  moveForward: {
    type: "moveForward",
    label: "Move Forward",
    symbol: "⬆️",
    category: "movement",
  },
  turn: {
    type: "turn",
    label: "Turn",
    symbol: "↪️",
    category: "movement",
    turn: "right",
  },
  pickUp: {
    type: "pickUp",
    label: "Pick Up Diamond",
    symbol: "💎",
    category: "mining",
  },
  shovel: {
    type: "shovel",
    label: "Shovel Gravel",
    symbol: "⛏️",
    category: "mining",
  },
  render: {
    type: "render",
    label: "Render / Scan Enemy",
    symbol: "📡",
    category: "combat",
  },
  aim: {
    type: "aim",
    label: "Aim",
    symbol: "🎯",
    category: "combat",
    mode: "variable",
    angle: 0,
    variable: "enemyAngle",
  },
  shoot: {
    type: "shoot",
    label: "Shoot",
    symbol: "💥",
    category: "combat",
    mode: "variable",
    range: 6,
    variable: "enemyDistance",
  },
  repeat: {
    type: "repeat",
    label: "Repeat",
    symbol: "🔁",
    category: "loop",
    times: 2,
    body: [],
  },
  repeatUntilGoal: {
    type: "repeatUntilGoal",
    label: "Repeat Until Mission Complete",
    symbol: "🔄",
    category: "loop",
    body: [],
  },
  while: {
    type: "while",
    label: "While",
    symbol: "♻️",
    category: "loop",
    condition: "pathAhead",
    variable: "counter",
    compareValue: 3,
    body: [],
  },
  if: {
    type: "if",
    label: "If",
    symbol: "❓",
    category: "conditional",
    condition: "pathAhead",
    variable: "counter",
    compareValue: 3,
    body: [],
  },
  ifElse: {
    type: "ifElse",
    label: "If / Else",
    symbol: "🔀",
    category: "conditional",
    condition: "onDiamond",
    variable: "counter",
    compareValue: 3,
    thenBody: [],
    elseBody: [],
  },
  functionDef: {
    type: "functionDef",
    label: "Define Function",
    symbol: "🧠",
    category: "function",
    name: "route",
    body: [],
  },
  callFunction: {
    type: "callFunction",
    label: "Call Function",
    symbol: "📞",
    category: "function",
    name: "route",
  },
  setVariable: {
    type: "setVariable",
    label: "Set Variable",
    symbol: "📦",
    category: "variable",
    variable: "counter",
    value: 0,
  },
  changeVariable: {
    type: "changeVariable",
    label: "Change Variable",
    symbol: "➕",
    category: "variable",
    variable: "counter",
    value: 1,
  },
  forLoop: {
    type: "forLoop",
    label: "For Loop",
    symbol: "🔢",
    category: "loop",
    variable: "i",
    times: 4,
    body: [],
  },
};

const CONCEPT_LABELS = {
  sequence: "Sequence",
  shooting: "Shooting / sensing",
  repeat: "Repeat loop",
  conditional: "Conditional",
  ifElse: "If / Else",
  nestedLoop: "Nested loops",
  whileLoop: "While loop",
  function: "Function definition + call",
  variables: "Variables",
  forLoop: "For loop",
  untilLoop: "Repeat Until",
  mining: "Mining actions",
};

const DEFAULT_LEVELS = [
  {
    id: 1,
    title: "Level 1 - Outpost Breach",
    goalText:
      "Infiltrate the outpost, collect all resources, clear the blocked passage, eliminate the guard and reach extraction. Use at least a sequence, a conditional and combat sensing.",
    map: [
      "###########",
      "#.....#...#",
      "#.###.#.E.#",
      "#.D...#...#",
      "#.#####.#.#",
      "#...R...#.#",
      "###.###.#.#",
      "#...#...#.#",
      "#.E.#.D...#",
      "#...R....G#",
      "###########",
    ],
    start: { x: 1, y: 1, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 2,
    requiredGravel: 2,
    requiredEnemies: 2,
    requiredConcepts: ["sequence", "conditional", "shooting", "mining"],
    optimalBlocks: 22,
  },
  {
    id: 2,
    title: "Level 2 - Resource Labyrinth",
    goalText:
      "Cross a large mining labyrinth, collect every diamond, remove all gravel and defeat the sentries. Use Repeat and If / Else to avoid writing a long linear program.",
    map: [
      "###########",
      "#D....#...#",
      "#.###.#.E.#",
      "#...#.#...#",
      "###.#.###.#",
      "#R..#.....#",
      "#.#####.#.#",
      "#.....D.#.#",
      "#.E.###.#.#",
      "#..R....G.#",
      "###########",
    ],
    start: { x: 1, y: 9, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 2,
    requiredGravel: 2,
    requiredEnemies: 2,
    requiredConcepts: ["repeat", "ifElse", "shooting", "mining"],
    optimalBlocks: 24,
  },
  {
    id: 3,
    title: "Level 3 - Nested Patrol Grid",
    goalText:
      "Navigate the patrol grid and process multiple resource zones. The route repeats at more than one level, so use a loop inside another loop together with conditionals.",
    map: [
      "#############",
      "#D....#....E#",
      "#.###.#.###.#",
      "#...#.#...#.#",
      "###.#.###.#.#",
      "#R..#.....#.#",
      "#.#####.#.#.#",
      "#.....D.#...#",
      "#.###.#####.#",
      "#E..#.....R.#",
      "#.#.#####.#.#",
      "#.........G.#",
      "#############",
    ],
    start: { x: 1, y: 11, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 2,
    requiredGravel: 2,
    requiredEnemies: 2,
    requiredConcepts: ["nestedLoop", "conditional", "shooting", "mining"],
    optimalBlocks: 26,
  },
  {
    id: 4,
    title: "Level 4 - Conditional Stronghold",
    goalText:
      "The stronghold contains mixed resources and enemies in several corridors. Use conditions to decide when to mine, shovel, scan or fight instead of hard-coding every action.",
    map: [
      "#############",
      "#D..R.#....G#",
      "#.###.#.###.#",
      "#...#...#...#",
      "###.#####.#.#",
      "#E..#D....#.#",
      "#.#.#.#####.#",
      "#.#...R...#.#",
      "#.#####.#.#.#",
      "#.....E.#...#",
      "#.###.#####.#",
      "#...........#",
      "#############",
    ],
    start: { x: 1, y: 11, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 2,
    requiredGravel: 2,
    requiredEnemies: 2,
    requiredConcepts: ["conditional", "ifElse", "shooting", "mining"],
    optimalBlocks: 27,
  },
  {
    id: 5,
    title: "Level 5 - While Siege",
    goalText:
      "Clear the siege route through long corridors and guarded chambers. Use While loops for movement and mission logic, with conditionals for obstacles, resources and enemies.",
    map: [
      "#############",
      "#G....#....D#",
      "#####.#.###.#",
      "#.....#...#.#",
      "#.#######.#.#",
      "#.#R....#.#.#",
      "#.#.###.#.#.#",
      "#...#E..#...#",
      "###.#.#####.#",
      "#D..#.....R.#",
      "#.#####.###.#",
      "#....E......#",
      "#############",
    ],
    start: { x: 1, y: 11, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 2,
    requiredGravel: 2,
    requiredEnemies: 2,
    requiredConcepts: ["whileLoop", "ifElse", "shooting", "mining"],
    optimalBlocks: 28,
  },
  {
    id: 6,
    title: "Level 6 - Function Fortress",
    goalText:
      "Several parts of the fortress require the same maneuver. Define reusable functions for movement, mining or combat and combine them with loops and conditions.",
    map: [
      "#############",
      "#D...#.....G#",
      "#.##.#.###..#",
      "#....#...#E.#",
      "####.###.#..#",
      "#R...#...#..#",
      "#.####.#.##.#",
      "#....D.#....#",
      "#.##.###.##.#",
      "#E.#.....R..#",
      "#..#####.##.#",
      "#...........#",
      "#############",
    ],
    start: { x: 1, y: 11, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 2,
    requiredGravel: 2,
    requiredEnemies: 2,
    requiredConcepts: ["function", "repeat", "conditional", "shooting", "mining"],
    optimalBlocks: 30,
  },
  {
    id: 7,
    title: "Level 7 - Variable Control Center",
    goalText:
      "Track mission progress with variables while navigating the control center. Use variables inside conditions and loops while also handling mining and combat objectives.",
    map: [
      "#############",
      "#G..D....#..#",
      "#.#####..#E.#",
      "#.....#..#..#",
      "###.#.#.###.#",
      "#R..#.#.....#",
      "#.###.#####.#",
      "#...D.....#.#",
      "#.#.#####.#.#",
      "#.#...R.E...#",
      "#.###.#####.#",
      "#...........#",
      "#############",
    ],
    start: { x: 1, y: 11, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 2,
    requiredGravel: 2,
    requiredEnemies: 2,
    requiredConcepts: ["variables", "whileLoop", "ifElse", "shooting", "mining"],
    optimalBlocks: 31,
  },
  {
    id: 8,
    title: "Level 8 - For Loop Reactor",
    goalText:
      "Stabilize the reactor complex by processing repeated sectors. Use a For loop together with variables, functions and conditionals to structure the mission.",
    map: [
      "###############",
      "#D....#.....E.#",
      "#.###.#.#####.#",
      "#...#.#.....#.#",
      "###.#.#####.#.#",
      "#R..#.....#.#.#",
      "#.#####.#.#.#.#",
      "#.....D.#...#.#",
      "#.###.#####.#.#",
      "#E..#.....R.#.#",
      "#.#.#####.###.#",
      "#.#.........#.#",
      "#.#########.#.#",
      "#...........G.#",
      "###############",
    ],
    start: { x: 1, y: 13, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 2,
    requiredGravel: 2,
    requiredEnemies: 2,
    requiredConcepts: ["forLoop", "variables", "function", "ifElse", "shooting", "mining"],
    optimalBlocks: 33,
  },
  {
    id: 9,
    title: "Level 9 - Until Protocol",
    goalText:
      "Execute the entire mission as an autonomous protocol. Use Repeat Until Mission Complete together with functions, variables, loops and conditional decisions.",
    map: [
      "###############",
      "#G....#.....D.#",
      "#####.#.#####.#",
      "#.....#.....#.#",
      "#.#########.#.#",
      "#.#R......#.#.#",
      "#.#.#####.#.#.#",
      "#...#E..#...#.#",
      "###.#.#.#####.#",
      "#D..#.#.....R.#",
      "#.###.#####.#.#",
      "#...E.......#.#",
      "#.###########.#",
      "#.............#",
      "###############",
    ],
    start: { x: 1, y: 13, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 2,
    requiredGravel: 2,
    requiredEnemies: 2,
    requiredConcepts: [
      "untilLoop",
      "function",
      "variables",
      "conditional",
      "shooting",
      "mining",
    ],
    optimalBlocks: 35,
  },
  {
    id: 10,
    title: "Level 10 - Master Programmer",
    goalText:
      "The final mega-mission. Clear a large hostile facility, collect all resources, remove every obstruction, defeat all enemies and reach extraction using a structured program with advanced programming concepts.",
    map: [
      "#################",
      "#G..D....#....E.#",
      "#.####..#.#####.#",
      "#....#..#.....#.#",
      "###.#.#.#####.#.#",
      "#R..#.#.....#.#.#",
      "#.###.#####.#.#.#",
      "#...#D....#...#.#",
      "#.#.#####.#####.#",
      "#.#...E.#.....R.#",
      "#.###.#.#####.#.#",
      "#D....#.....#...#",
      "#.#########.#.###",
      "#....R....#.#...#",
      "#.######E.#.###.#",
      "#...............#",
      "#################",
    ],
    start: { x: 1, y: 15, direction: "east" },
    allowed: Object.keys(BLOCK_LIBRARY),
    requiredDiamonds: 3,
    requiredGravel: 3,
    requiredEnemies: 3,
    requiredConcepts: [
      "nestedLoop",
      "whileLoop",
      "forLoop",
      "untilLoop",
      "function",
      "variables",
      "ifElse",
      "shooting",
      "mining",
    ],
    optimalBlocks: 42,
  },
];

const cloneBlockTemplate = (key) => {
  const source = BLOCK_LIBRARY[key];
  return JSON.parse(JSON.stringify(source));
};

const normalizeAngle = (angle) => {
  const value = Number(angle) % 360;
  return value < 0 ? value + 360 : value;
};

const angleDifference = (a, b) => {
  const diff = Math.abs(normalizeAngle(a) - normalizeAngle(b));
  return Math.min(diff, 360 - diff);
};

const pointKey = (x, y) => `${x}-${y}`;

const parseLevel = (level) => {
  const diamonds = new Set();
  const gravel = new Set();
  const enemies = [];
  let goal = null;

  const terrain = level.map.map((row, y) =>
    row.split("").map((cell, x) => {
      if (cell === "D") {
        diamonds.add(pointKey(x, y));
        return ".";
      }

      if (cell === "R") {
        gravel.add(pointKey(x, y));
        return ".";
      }

      if (cell === "E") {
        enemies.push({
          id: `enemy-${level.id}-${x}-${y}`,
          x,
          y,
          hp: Math.max(
            1,
            Number(
              level.enemyHp?.[pointKey(x, y)] ??
                (level.id >= 10 ? 2 : 1)
            )
          ),
        });
        return ".";
      }

      if (cell === "G") {
        goal = { x, y };
        return "G";
      }

      return cell;
    })
  );

  return { terrain, diamonds, gravel, enemies, goal };
};

const isSingleBodyContainer = (block) => SINGLE_BODY_TYPES.has(block.type);

const countSourceBlocks = (blocks) => {
  let total = 0;

  for (const block of blocks || []) {
    total += 1;

    if (isSingleBodyContainer(block)) {
      total += countSourceBlocks(block.body || []);
    }

    if (block.type === "ifElse") {
      total += countSourceBlocks(block.thenBody || []);
      total += countSourceBlocks(block.elseBody || []);
    }
  }

  return total;
};

const flattenBlocks = (blocks, result = []) => {
  for (const block of blocks || []) {
    result.push(block);

    if (isSingleBodyContainer(block)) {
      flattenBlocks(block.body || [], result);
    }

    if (block.type === "ifElse") {
      flattenBlocks(block.thenBody || [], result);
      flattenBlocks(block.elseBody || [], result);
    }
  }

  return result;
};

const hasNestedLoop = (blocks, insideLoop = false) => {
  for (const block of blocks || []) {
    const isLoop = LOOP_TYPES.has(block.type);

    if (insideLoop && isLoop) return true;

    if (
      isSingleBodyContainer(block) &&
      hasNestedLoop(block.body || [], insideLoop || isLoop)
    ) {
      return true;
    }

    if (block.type === "ifElse") {
      if (hasNestedLoop(block.thenBody || [], insideLoop)) return true;
      if (hasNestedLoop(block.elseBody || [], insideLoop)) return true;
    }
  }

  return false;
};

const programConcepts = (program) => {
  const flat = flattenBlocks(program);
  const types = new Set(flat.map((block) => block.type));

  return {
    sequence: countSourceBlocks(program) >= 2,
    shooting:
      types.has("render") && types.has("aim") && types.has("shoot"),
    repeat: types.has("repeat"),
    conditional: types.has("if") || types.has("ifElse"),
    ifElse: types.has("ifElse"),
    nestedLoop: hasNestedLoop(program),
    whileLoop: types.has("while"),
    function: types.has("functionDef") && types.has("callFunction"),
    variables:
      types.has("setVariable") ||
      types.has("changeVariable") ||
      flat.some((block) =>
        ["variableLessThan", "variableEquals"].includes(block.condition)
      ),
    forLoop: types.has("forLoop"),
    untilLoop: types.has("repeatUntilGoal"),
    mining: types.has("pickUp") || types.has("shovel"),
  };
};

const conditionToCode = (block) => {
  const condition = block.condition || "pathAhead";

  const map = {
    pathAhead: "pathAhead()",
    pathLeft: "pathLeft()",
    pathRight: "pathRight()",
    onDiamond: "onDiamond()",
    onGravel: "onGravel()",
    enemyAhead: "enemyAhead()",
    enemyExists: "enemyExists()",
    enemyInRange: "enemyInRange()",
    missionIncomplete: "!missionComplete()",
  };

  if (condition === "variableLessThan") {
    return `${block.variable || "counter"} < ${Number(block.compareValue || 0)}`;
  }

  if (condition === "variableEquals") {
    return `${block.variable || "counter"} === ${Number(block.compareValue || 0)}`;
  }

  return map[condition] || "true";
};

const indentLines = (lines, spaces) =>
  lines.map((line) => `${" ".repeat(spaces)}${line}`);

const blockToJavaScript = (block, indent = 0) => {
  const pad = " ".repeat(indent);
  const bodyCode = (body, extra = 2) =>
    (body || []).flatMap((child) =>
      blockToJavaScript(child, indent + extra)
    );

  if (block.type === "moveForward") return [`${pad}moveForward();`];

  if (block.type === "turn") {
    return [
      `${pad}${block.turn === "left" ? "turnLeft" : "turnRight"}();`,
    ];
  }

  if (block.type === "pickUp") return [`${pad}pickUp();`];
  if (block.type === "shovel") return [`${pad}shovel();`];

  if (block.type === "render") {
    return [
      `${pad}const scan = renderRay();`,
      `${pad}enemyDistance = scan.distance;`,
      `${pad}enemyAngle = scan.angle;`,
    ];
  }

  if (block.type === "aim") {
    const value =
      block.mode === "variable"
        ? block.variable || "enemyAngle"
        : Number(block.angle || 0);

    return [`${pad}aim(${value});`];
  }

  if (block.type === "shoot") {
    const value =
      block.mode === "variable"
        ? block.variable || "enemyDistance"
        : Number(block.range || 1);

    return [`${pad}shoot(${value});`];
  }

  if (block.type === "repeat") {
    return [
      `${pad}for (let repeatIndex = 0; repeatIndex < ${Number(
        block.times || 1
      )}; repeatIndex++) {`,
      ...bodyCode(block.body),
      `${pad}}`,
    ];
  }

  if (block.type === "repeatUntilGoal") {
    return [
      `${pad}while (!missionComplete()) {`,
      ...bodyCode(block.body),
      `${pad}}`,
    ];
  }

  if (block.type === "while") {
    return [
      `${pad}while (${conditionToCode(block)}) {`,
      ...bodyCode(block.body),
      `${pad}}`,
    ];
  }

  if (block.type === "if") {
    return [
      `${pad}if (${conditionToCode(block)}) {`,
      ...bodyCode(block.body),
      `${pad}}`,
    ];
  }

  if (block.type === "ifElse") {
    return [
      `${pad}if (${conditionToCode(block)}) {`,
      ...(block.thenBody || []).flatMap((child) =>
        blockToJavaScript(child, indent + 2)
      ),
      `${pad}} else {`,
      ...(block.elseBody || []).flatMap((child) =>
        blockToJavaScript(child, indent + 2)
      ),
      `${pad}}`,
    ];
  }

  if (block.type === "functionDef") {
    return [
      `${pad}function ${block.name || "route"}() {`,
      ...bodyCode(block.body),
      `${pad}}`,
    ];
  }

  if (block.type === "callFunction") {
    return [`${pad}${block.name || "route"}();`];
  }

  if (block.type === "setVariable") {
    return [
      `${pad}${block.variable || "counter"} = ${Number(block.value || 0)};`,
    ];
  }

  if (block.type === "changeVariable") {
    const value = Number(block.value || 0);
    return [
      `${pad}${block.variable || "counter"} ${
        value >= 0 ? "+=" : "-="
      } ${Math.abs(value)};`,
    ];
  }

  if (block.type === "forLoop") {
    const variable = block.variable || "i";
    const times = Math.max(1, Number(block.times || 1));

    return [
      `${pad}for (${variable} = 0; ${variable} < ${times}; ${variable}++) {`,
      ...bodyCode(block.body),
      `${pad}}`,
    ];
  }

  return [`${pad}// ${block.label || block.type}`];
};

const generateJavaScript = (program) => {
  const header = [
    "// Live JavaScript generated from your blocks",
    "// Logic Builders game API: moveForward(), aim(), shoot(), ...",
    "",
    "let counter = 0;",
    "let steps = 0;",
    "let ammo = 0;",
    "let score = 0;",
    "let i = 0;",
    "let j = 0;",
    "let enemyDistance = 0;",
    "let enemyAngle = 0;",
    "",
  ];

  if (!program.length) {
    return [...header, "// Drag blocks into My Program to generate code."].join(
      "\n"
    );
  }

  return [...header, ...program.flatMap((block) => blockToJavaScript(block))].join(
    "\n"
  );
};

export default function CodeQuestGame() {
  const [level, setLevel] = useState(1);
  const [campaignLevels, setCampaignLevels] = useState(DEFAULT_LEVELS);
  const [customGameTitle, setCustomGameTitle] = useState("");
  const [taskActivityType, setTaskActivityType] = useState("code-quest");
  const [loadingMission, setLoadingMission] = useState(false);
  const [program, setProgram] = useState([]);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState("");
  const [activeDrag, setActiveDrag] = useState(null);

  const [authUserId, setAuthUserId] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [unlockedLevel, setUnlockedLevel] = useState(DEFAULT_LEVELS.length);

  const [player, setPlayer] = useState({ x: 1, y: 3 });
  const [facing, setFacing] = useState(1);
  const [terrain, setTerrain] = useState([]);
  const [diamonds, setDiamonds] = useState(new Set());
  const [gravel, setGravel] = useState(new Set());
  const [enemies, setEnemies] = useState([]);
  const [goal, setGoal] = useState(null);

  const [diamondsCollected, setDiamondsCollected] = useState(0);
  const [gravelCleared, setGravelCleared] = useState(0);
  const [enemiesDefeated, setEnemiesDefeated] = useState(0);

  const [aimAngle, setAimAngle] = useState(0);
  const [scanBeam, setScanBeam] = useState(null);
  const [aimBeam, setAimBeam] = useState(null);
  const [shotBeam, setShotBeam] = useState(null);
  const [variables, setVariables] = useState({
    counter: 0,
    steps: 0,
    ammo: 0,
    score: 0,
    i: 0,
    j: 0,
    enemyDistance: 0,
    enemyAngle: 0,
  });

  const [showCode, setShowCode] = useState(true);
  const stopRequestedRef = useRef(false);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const searchParams = new URLSearchParams(window.location.search);
  const taskId = searchParams.get("taskId");
  const customGameIdFromUrl = searchParams.get("customGameId");
  const currentLevel =
    campaignLevels[level - 1] || campaignLevels[0] || DEFAULT_LEVELS[0];

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUserId(user?.uid || "");
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadMissionConfiguration = async () => {
      setLoadingMission(true);

      try {
        let customGameId = customGameIdFromUrl;
        let activityType = "code-quest";

        if (taskId) {
          const taskSnap = await getDoc(doc(db, "tasks", taskId));

          if (taskSnap.exists()) {
            const task = taskSnap.data();
            customGameId = customGameId || task.customGameId || "";
            activityType = task.activityType || "code-quest";
          }
        }

        if (cancelled) return;

        setTaskActivityType(activityType);

        if (!customGameId) {
          setCampaignLevels(DEFAULT_LEVELS);
          setCustomGameTitle("");
          setUnlockedLevel(DEFAULT_LEVELS.length);
          return;
        }

        const gameSnap = await getDoc(
          doc(db, "customGames", customGameId)
        );

        if (!gameSnap.exists()) {
          setMessage("❌ Custom Code Quest configuration was not found.");
          setCampaignLevels(DEFAULT_LEVELS);
          return;
        }

        const customGame = gameSnap.data();

        if (
          customGame.type !== "code-quest" ||
          !customGame.codeQuestLevels
        ) {
          setMessage("❌ The selected custom game is not a Code Quest.");
          setCampaignLevels(DEFAULT_LEVELS);
          return;
        }

        const converted = Array.from(
          { length: 10 },
          (_, index) => {
            const levelNumber = index + 1;
            const source =
              customGame.codeQuestLevels[levelNumber] ||
              DEFAULT_LEVELS[index];

            return {
              ...DEFAULT_LEVELS[index],
              ...source,
              id: levelNumber,
              map:
                Array.isArray(source.map) && source.map.length
                  ? source.map
                  : DEFAULT_LEVELS[index].map,
              start: {
                ...DEFAULT_LEVELS[index].start,
                ...(source.start || {}),
              },
              allowed:
                Array.isArray(source.allowed) && source.allowed.length
                  ? source.allowed
                  : Object.keys(BLOCK_LIBRARY),
              requiredConcepts: Array.isArray(
                source.requiredConcepts
              )
                ? source.requiredConcepts
                : [],
              enemyHp:
                source.enemyHp &&
                typeof source.enemyHp === "object"
                  ? source.enemyHp
                  : {},
            };
          }
        );

        if (cancelled) return;

        setCampaignLevels(converted);
        setCustomGameTitle(
          customGame.title || "Custom Code Quest"
        );
        setUnlockedLevel(converted.length);
        setLevel(1);
      } catch (error) {
        console.error("Load Code Quest configuration error:", error);

        if (!cancelled) {
          setCampaignLevels(DEFAULT_LEVELS);
          setMessage("❌ Could not load Code Quest configuration.");
        }
      } finally {
        if (!cancelled) setLoadingMission(false);
      }
    };

    loadMissionConfiguration();

    return () => {
      cancelled = true;
    };
  }, [taskId, customGameIdFromUrl]);

  const progressStorageKey = authUserId
    ? `logicbuilders:v1:codequest:${authUserId}:${taskId || "default"}:unlocked`
    : "";

  useEffect(() => {
    if (!authReady || !authUserId || !progressStorageKey) return;

    let cancelled = false;

    const restore = async () => {
      const saved = Number(localStorage.getItem(progressStorageKey));
      let unlocked =
        Number.isFinite(saved) && saved >= 1 ? Math.min(saved, 10) : 1;

      if (taskId) {
        try {
          const snapshot = await getDocs(
            query(
              collection(db, "progress"),
              where("studentId", "==", authUserId)
            )
          );

          const completed = new Set();

          snapshot.forEach((item) => {
            const data = item.data();

            if (
              data.taskId === taskId &&
              ["code-quest", "custom-code-quest"].includes(data.activityType) &&
              data.status === "completed"
            ) {
              const completedLevel = Number(data.level);
              if (Number.isFinite(completedLevel)) {
                completed.add(completedLevel);
              }
            }
          });

          let consecutive = 0;
          while (completed.has(consecutive + 1)) consecutive += 1;

          unlocked = Math.max(
            unlocked,
            Math.min(consecutive + 1, campaignLevels.length)
          );
        } catch (error) {
          console.warn("Could not restore Code Quest progress:", error);
        }
      }

      if (!cancelled) {
        // Code Quest is intentionally fully unlocked for testing/demo.
        setUnlockedLevel(campaignLevels.length);
        localStorage.setItem(progressStorageKey, String(campaignLevels.length));
      }
    };

    restore();

    return () => {
      cancelled = true;
    };
  }, [authReady, authUserId, taskId, progressStorageKey]);

  const resetLevelState = (levelData, keepProgram = false) => {
    const parsed = parseLevel(levelData);

    stopRequestedRef.current = false;

    if (!keepProgram) setProgram([]);

    setPlayer({ x: levelData.start.x, y: levelData.start.y });
    setFacing(DIR_INDEX[levelData.start.direction] ?? 1);

    setTerrain(parsed.terrain);
    setDiamonds(new Set(parsed.diamonds));
    setGravel(new Set(parsed.gravel));
    setEnemies(parsed.enemies.map((enemy) => ({ ...enemy })));
    setGoal(parsed.goal);

    setDiamondsCollected(0);
    setGravelCleared(0);
    setEnemiesDefeated(0);

    setAimAngle(0);
    setScanBeam(null);
    setAimBeam(null);
    setShotBeam(null);

    setVariables({
      counter: 0,
      steps: 0,
      ammo: 0,
      score: 0,
      i: 0,
      j: 0,
      enemyDistance: 0,
      enemyAngle: 0,
    });

    setRunning(false);
    setMessage(`🎯 ${levelData.goalText}`);
  };

  useEffect(() => {
    resetLevelState(currentLevel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  const liveCode = useMemo(() => generateJavaScript(program), [program]);
  const blocksUsed = countSourceBlocks(program);
  const concepts = useMemo(() => programConcepts(program), [program]);

  const missingConcepts = currentLevel.requiredConcepts.filter(
    (concept) => !concepts[concept]
  );

  const paletteBlocks = currentLevel.allowed.map((key) => ({
    ...cloneBlockTemplate(key),
    libraryKey: key,
  }));

  const makeBlock = (template) => ({
    ...JSON.parse(JSON.stringify(template)),
    id: crypto.randomUUID(),
  });

  const findBlockById = (blocks, blockId) => {
    for (const block of blocks || []) {
      if (block.id === blockId) return block;

      if (isSingleBodyContainer(block)) {
        const found = findBlockById(block.body || [], blockId);
        if (found) return found;
      }

      if (block.type === "ifElse") {
        const foundThen = findBlockById(block.thenBody || [], blockId);
        if (foundThen) return foundThen;

        const foundElse = findBlockById(block.elseBody || [], blockId);
        if (foundElse) return foundElse;
      }
    }

    return null;
  };

  const findBlockLocation = (
    blocks,
    blockId,
    containerId = "program-root"
  ) => {
    for (let index = 0; index < (blocks || []).length; index += 1) {
      const block = blocks[index];

      if (block.id === blockId) {
        return { containerId, index };
      }

      if (isSingleBodyContainer(block)) {
        const found = findBlockLocation(
          block.body || [],
          blockId,
          block.id
        );

        if (found) return found;
      }

      if (block.type === "ifElse") {
        const foundThen = findBlockLocation(
          block.thenBody || [],
          blockId,
          `${block.id}:then`
        );

        if (foundThen) return foundThen;

        const foundElse = findBlockLocation(
          block.elseBody || [],
          blockId,
          `${block.id}:else`
        );

        if (foundElse) return foundElse;
      }
    }

    return null;
  };

  const removeBlockById = (blocks, blockId) =>
    (blocks || [])
      .filter((block) => block.id !== blockId)
      .map((block) => {
        if (isSingleBodyContainer(block)) {
          return {
            ...block,
            body: removeBlockById(block.body || [], blockId),
          };
        }

        if (block.type === "ifElse") {
          return {
            ...block,
            thenBody: removeBlockById(block.thenBody || [], blockId),
            elseBody: removeBlockById(block.elseBody || [], blockId),
          };
        }

        return block;
      });

  const insertBlockInContainer = (
    blocks,
    containerId,
    newBlock,
    insertIndex = null
  ) => {
    if (containerId === "program-root") {
      const copy = [...blocks];
      const safeIndex =
        insertIndex === null
          ? copy.length
          : Math.max(0, Math.min(insertIndex, copy.length));

      copy.splice(safeIndex, 0, newBlock);
      return copy;
    }

    return blocks.map((block) => {
      if (isSingleBodyContainer(block)) {
        if (block.id === containerId) {
          const body = [...(block.body || [])];
          const safeIndex =
            insertIndex === null
              ? body.length
              : Math.max(0, Math.min(insertIndex, body.length));

          body.splice(safeIndex, 0, newBlock);

          return { ...block, body };
        }

        return {
          ...block,
          body: insertBlockInContainer(
            block.body || [],
            containerId,
            newBlock,
            insertIndex
          ),
        };
      }

      if (block.type === "ifElse") {
        if (`${block.id}:then` === containerId) {
          const thenBody = [...(block.thenBody || [])];
          const safeIndex =
            insertIndex === null
              ? thenBody.length
              : Math.max(0, Math.min(insertIndex, thenBody.length));

          thenBody.splice(safeIndex, 0, newBlock);

          return { ...block, thenBody };
        }

        if (`${block.id}:else` === containerId) {
          const elseBody = [...(block.elseBody || [])];
          const safeIndex =
            insertIndex === null
              ? elseBody.length
              : Math.max(0, Math.min(insertIndex, elseBody.length));

          elseBody.splice(safeIndex, 0, newBlock);

          return { ...block, elseBody };
        }

        return {
          ...block,
          thenBody: insertBlockInContainer(
            block.thenBody || [],
            containerId,
            newBlock,
            insertIndex
          ),
          elseBody: insertBlockInContainer(
            block.elseBody || [],
            containerId,
            newBlock,
            insertIndex
          ),
        };
      }

      return block;
    });
  };

  const blockContainsContainer = (block, containerId) => {
    if (!block) return false;

    if (block.id === containerId) return true;
    if (`${block.id}:then` === containerId) return true;
    if (`${block.id}:else` === containerId) return true;

    if (isSingleBodyContainer(block)) {
      return (block.body || []).some((child) =>
        blockContainsContainer(child, containerId)
      );
    }

    if (block.type === "ifElse") {
      return [
        ...(block.thenBody || []),
        ...(block.elseBody || []),
      ].some((child) => blockContainsContainer(child, containerId));
    }

    return false;
  };

  const moveBlockToContainerEnd = (
    blocks,
    draggedBlockId,
    containerId
  ) => {
    const draggedBlock = findBlockById(blocks, draggedBlockId);

    if (!draggedBlock) return blocks;
    if (blockContainsContainer(draggedBlock, containerId)) return blocks;

    const without = removeBlockById(blocks, draggedBlockId);

    return insertBlockInContainer(
      without,
      containerId,
      draggedBlock
    );
  };

  const moveBlockBeforeTarget = (
    blocks,
    draggedBlockId,
    targetBlockId
  ) => {
    if (draggedBlockId === targetBlockId) return blocks;

    const draggedBlock = findBlockById(blocks, draggedBlockId);
    if (!draggedBlock) return blocks;

    const targetBeforeRemoval = findBlockLocation(blocks, targetBlockId);
    if (
      targetBeforeRemoval &&
      blockContainsContainer(
        draggedBlock,
        targetBeforeRemoval.containerId
      )
    ) {
      return blocks;
    }

    const without = removeBlockById(blocks, draggedBlockId);
    const target = findBlockLocation(without, targetBlockId);

    if (!target) return blocks;

    return insertBlockInContainer(
      without,
      target.containerId,
      draggedBlock,
      target.index
    );
  };

  const updateBlockById = (blocks, blockId, updater) =>
    blocks.map((block) => {
      if (block.id === blockId) return updater(block);

      if (isSingleBodyContainer(block)) {
        return {
          ...block,
          body: updateBlockById(block.body || [], blockId, updater),
        };
      }

      if (block.type === "ifElse") {
        return {
          ...block,
          thenBody: updateBlockById(
            block.thenBody || [],
            blockId,
            updater
          ),
          elseBody: updateBlockById(
            block.elseBody || [],
            blockId,
            updater
          ),
        };
      }

      return block;
    });

  const updateProgramBlock = (blockId, patch) => {
    setProgram((prev) =>
      updateBlockById(prev, blockId, (block) => ({
        ...block,
        ...patch,
      }))
    );
  };

  const handleDragStart = (event) => {
    setActiveDrag(event.active.data.current || null);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDrag(null);

    if (running) return;

    const dragged = active.data.current;
    if (!dragged) return;

    if (dragged.from === "program") {
      if (!over || over.id === "trash-zone") {
        setProgram((prev) =>
          removeBlockById(prev, dragged.blockId)
        );
        return;
      }

      if (over.data.current?.type === "program-block") {
        setProgram((prev) =>
          moveBlockBeforeTarget(
            prev,
            dragged.blockId,
            over.data.current.blockId
          )
        );
        return;
      }

      if (over.data.current?.containerId) {
        setProgram((prev) =>
          moveBlockToContainerEnd(
            prev,
            dragged.blockId,
            over.data.current.containerId
          )
        );
      }

      return;
    }

    if (!over || over.id === "trash-zone") return;

    const newBlock = makeBlock(dragged);

    if (over.data.current?.type === "program-block") {
      setProgram((prev) => {
        const target = findBlockLocation(
          prev,
          over.data.current.blockId
        );

        if (!target) return prev;

        return insertBlockInContainer(
          prev,
          target.containerId,
          newBlock,
          target.index
        );
      });

      return;
    }

    const containerId =
      over.data.current?.containerId || over.id;

    setProgram((prev) =>
      insertBlockInContainer(prev, containerId, newBlock)
    );
  };

  const isWall = (position) => {
    if (
      position.y < 0 ||
      position.y >= terrain.length ||
      position.x < 0 ||
      position.x >= (terrain[0]?.length || 0)
    ) {
      return true;
    }

    return terrain[position.y][position.x] === "#";
  };

  const enemyAt = (position, currentEnemies = enemies) =>
    currentEnemies.find(
      (enemy) => enemy.x === position.x && enemy.y === position.y
    );

  const relativeDirection = (direction, relative) => {
    if (relative === "left") return (direction + 3) % 4;
    if (relative === "right") return (direction + 1) % 4;
    return direction;
  };

  const pathOpen = (
    position,
    direction,
    relative,
    currentEnemies = enemies
  ) => {
    const checkDirection = relativeDirection(direction, relative);
    const dir = DIRS[checkDirection];
    const next = {
      x: position.x + dir.dx,
      y: position.y + dir.dy,
    };

    return !isWall(next) && !enemyAt(next, currentEnemies);
  };

  const nearestEnemy = (position, currentEnemies = enemies) => {
    if (!currentEnemies.length) return null;

    return [...currentEnemies]
      .map((enemy) => {
        const dx = enemy.x - position.x;
        const dy = enemy.y - position.y;
        const distance = Math.hypot(dx, dy);
        const angle = normalizeAngle(
          (Math.atan2(dy, dx) * 180) / Math.PI
        );

        return {
          ...enemy,
          distance,
          angle,
        };
      })
      .sort((a, b) => a.distance - b.distance)[0];
  };

  const enemyAhead = (
    position,
    direction,
    currentEnemies = enemies
  ) => {
    const dir = DIRS[direction];

    return currentEnemies.some((enemy) => {
      const dx = enemy.x - position.x;
      const dy = enemy.y - position.y;

      if (dir.dx !== 0) {
        return dy === 0 && Math.sign(dx) === Math.sign(dir.dx);
      }

      return dx === 0 && Math.sign(dy) === Math.sign(dir.dy);
    });
  };

  const physicalMissionComplete = (
    position,
    collected,
    cleared,
    defeated
  ) => {
    const onGoal =
      goal &&
      position.x === goal.x &&
      position.y === goal.y;

    return (
      Boolean(onGoal) &&
      collected >= currentLevel.requiredDiamonds &&
      cleared >= currentLevel.requiredGravel &&
      defeated >= currentLevel.requiredEnemies
    );
  };

  const evaluateCondition = (
    block,
    runtime
  ) => {
    const condition = block.condition || "pathAhead";
    const key = pointKey(runtime.position.x, runtime.position.y);

    if (condition === "pathAhead") {
      return pathOpen(
        runtime.position,
        runtime.facing,
        "ahead",
        runtime.enemies
      );
    }

    if (condition === "pathLeft") {
      return pathOpen(
        runtime.position,
        runtime.facing,
        "left",
        runtime.enemies
      );
    }

    if (condition === "pathRight") {
      return pathOpen(
        runtime.position,
        runtime.facing,
        "right",
        runtime.enemies
      );
    }

    if (condition === "onDiamond") {
      return runtime.diamonds.has(key);
    }

    if (condition === "onGravel") {
      return runtime.gravel.has(key);
    }

    if (condition === "enemyAhead") {
      return enemyAhead(
        runtime.position,
        runtime.facing,
        runtime.enemies
      );
    }

    if (condition === "enemyExists") {
      return runtime.enemies.length > 0;
    }

    if (condition === "enemyInRange") {
      const enemy = nearestEnemy(runtime.position, runtime.enemies);
      return Boolean(enemy && enemy.distance <= 6);
    }

    if (condition === "missionIncomplete") {
      return !physicalMissionComplete(
        runtime.position,
        runtime.diamondsCollected,
        runtime.gravelCleared,
        runtime.enemiesDefeated
      );
    }

    if (condition === "variableLessThan") {
      return (
        Number(runtime.variables[block.variable || "counter"] || 0) <
        Number(block.compareValue || 0)
      );
    }

    if (condition === "variableEquals") {
      return (
        Number(runtime.variables[block.variable || "counter"] || 0) ===
        Number(block.compareValue || 0)
      );
    }

    return false;
  };

  const calculateScore = () => {
    const extra = Math.max(
      blocksUsed - Number(currentLevel.optimalBlocks || 10),
      0
    );

    return Math.max(100 - extra * 4, 50);
  };

  const unlockNextLevel = (completedLevel) => {
    setUnlockedLevel((prev) => {
      const next = Math.min(
        Math.max(prev, Number(completedLevel) + 1),
        campaignLevels.length
      );

      if (progressStorageKey) {
        localStorage.setItem(progressStorageKey, String(next));
      }

      return next;
    });
  };

  const saveProgress = async (
    status,
    score,
    runtimeSteps,
    sourceBlocks
  ) => {
    const user = auth.currentUser;
    if (!user || !taskId) return;

    try {
      const [userSnap, taskSnap] = await Promise.all([
        getDoc(doc(db, "users", user.uid)),
        getDoc(doc(db, "tasks", taskId)),
      ]);

      await addDoc(collection(db, "progress"), {
        studentId: user.uid,
        studentName: userSnap.exists()
          ? userSnap.data().name
          : "",
        taskId,
        taskTitle: taskSnap.exists()
          ? taskSnap.data().title
          : "Code Quest",
        classId: taskSnap.exists()
          ? taskSnap.data().classId
          : "",
        className: taskSnap.exists()
          ? taskSnap.data().className
          : "",
        activityType: taskActivityType || "code-quest",
        level,
        status,
        score,
        sourceBlocks,
        commandsUsed: sourceBlocks,
        executedCommands: runtimeSteps,
        expandedCommandsUsed: runtimeSteps,
        completedAt: Date.now(),
      });
    } catch (error) {
      console.error("Code Quest progress save error:", error);
    }
  };

  const runProgram = async () => {
    if (running) return;

    if (!program.length) {
      setMessage("⚠️ Drag some blocks into My Program first.");
      return;
    }

    stopRequestedRef.current = false;
    setRunning(true);
    setMessage("▶️ Running Code Quest program...");

    const parsed = parseLevel(currentLevel);

    const runtime = {
      position: {
        x: currentLevel.start.x,
        y: currentLevel.start.y,
      },
      facing: DIR_INDEX[currentLevel.start.direction] ?? 1,
      diamonds: new Set(parsed.diamonds),
      gravel: new Set(parsed.gravel),
      enemies: parsed.enemies.map((enemy) => ({ ...enemy })),
      diamondsCollected: 0,
      gravelCleared: 0,
      enemiesDefeated: 0,
      aimAngle: 0,
      variables: {
        counter: 0,
        steps: 0,
        ammo: 0,
        score: 0,
        i: 0,
        j: 0,
        enemyDistance: 0,
        enemyAngle: 0,
      },
      runtimeSteps: 0,
      callDepth: 0,
    };

    setPlayer({ ...runtime.position });
    setFacing(runtime.facing);
    setDiamonds(new Set(runtime.diamonds));
    setGravel(new Set(runtime.gravel));
    setEnemies(runtime.enemies.map((enemy) => ({ ...enemy })));
    setDiamondsCollected(0);
    setGravelCleared(0);
    setEnemiesDefeated(0);
    setAimAngle(0);
    setVariables({ ...runtime.variables });
    setScanBeam(null);
    setAimBeam(null);
    setShotBeam(null);

    const functionDefs = new Map();

    flattenBlocks(program).forEach((block) => {
      if (block.type === "functionDef") {
        functionDefs.set(
          block.name || "route",
          block.body || []
        );
      }
    });

    let finished = false;

    const syncRuntime = () => {
      setPlayer({ ...runtime.position });
      setFacing(runtime.facing);
      setDiamonds(new Set(runtime.diamonds));
      setGravel(new Set(runtime.gravel));
      setEnemies(runtime.enemies.map((enemy) => ({ ...enemy })));
      setDiamondsCollected(runtime.diamondsCollected);
      setGravelCleared(runtime.gravelCleared);
      setEnemiesDefeated(runtime.enemiesDefeated);
      setAimAngle(runtime.aimAngle);
      setVariables({ ...runtime.variables });
    };

    const fail = async (text) => {
      if (finished) return "failed";

      finished = true;
      setMessage(text);
      syncRuntime();

      await saveProgress(
        "failed",
        0,
        runtime.runtimeSteps,
        blocksUsed
      );

      setRunning(false);
      return "failed";
    };

    const success = async () => {
      if (finished) return "success";

      const currentConcepts = programConcepts(program);
      const missing = currentLevel.requiredConcepts.filter(
        (concept) => !currentConcepts[concept]
      );

      if (missing.length > 0) {
        return await fail(
          `⚠️ Mission reached, but this level requires: ${missing
            .map((concept) => CONCEPT_LABELS[concept])
            .join(", ")}.`
        );
      }

      finished = true;
      const score = calculateScore();

      unlockNextLevel(level);

      setMessage(
        `🎉 Mission complete! Level ${level} solved. Score: ${score}`
      );

      syncRuntime();

      await saveProgress(
        "completed",
        score,
        runtime.runtimeSteps,
        blocksUsed
      );

      setRunning(false);
      return "success";
    };

    const checkMission = async () => {
      if (
        physicalMissionComplete(
          runtime.position,
          runtime.diamondsCollected,
          runtime.gravelCleared,
          runtime.enemiesDefeated
        )
      ) {
        return await success();
      }

      return "continue";
    };

    const stepGuard = async () => {
      runtime.runtimeSteps += 1;

      if (runtime.runtimeSteps > MAX_RUNTIME_STEPS) {
        await fail(
          "❌ Program stopped: too many execution steps. Check your loops."
        );

        return false;
      }

      return true;
    };

    const executeBlocks = async (blocks) => {
      for (const block of blocks || []) {
        if (finished) return "success";
        if (stopRequestedRef.current) return "stopped";

        if (!(await stepGuard())) return "failed";

        if (block.type === "functionDef") {
          continue;
        }

        if (block.type === "repeat") {
          const times = Math.max(
            1,
            Math.min(Number(block.times || 1), 50)
          );

          for (let index = 0; index < times; index += 1) {
            const result = await executeBlocks(block.body || []);
            if (result !== "continue") return result;
          }

          continue;
        }

        if (block.type === "forLoop") {
          const times = Math.max(
            1,
            Math.min(Number(block.times || 1), 50)
          );
          const variable = block.variable || "i";

          for (let index = 0; index < times; index += 1) {
            runtime.variables[variable] = index;
            setVariables({ ...runtime.variables });

            const result = await executeBlocks(block.body || []);
            if (result !== "continue") return result;
          }

          continue;
        }

        if (block.type === "repeatUntilGoal") {
          let loopCount = 0;

          while (
            !physicalMissionComplete(
              runtime.position,
              runtime.diamondsCollected,
              runtime.gravelCleared,
              runtime.enemiesDefeated
            )
          ) {
            loopCount += 1;

            if (loopCount > MAX_LOOP_ITERATIONS) {
              return await fail(
                "❌ Repeat Until stopped: possible infinite loop."
              );
            }

            const result = await executeBlocks(block.body || []);
            if (result !== "continue") return result;
          }

          return await success();
        }

        if (block.type === "while") {
          let loopCount = 0;

          while (evaluateCondition(block, runtime)) {
            loopCount += 1;

            if (loopCount > MAX_LOOP_ITERATIONS) {
              return await fail(
                "❌ While stopped: possible infinite loop."
              );
            }

            const result = await executeBlocks(block.body || []);
            if (result !== "continue") return result;
          }

          continue;
        }

        if (block.type === "if") {
          if (evaluateCondition(block, runtime)) {
            const result = await executeBlocks(block.body || []);
            if (result !== "continue") return result;
          }

          continue;
        }

        if (block.type === "ifElse") {
          const branch = evaluateCondition(block, runtime)
            ? block.thenBody
            : block.elseBody;

          const result = await executeBlocks(branch || []);
          if (result !== "continue") return result;

          continue;
        }

        if (block.type === "callFunction") {
          const name = block.name || "route";
          const body = functionDefs.get(name);

          if (!body) {
            return await fail(
              `❌ Function "${name}" has not been defined.`
            );
          }

          runtime.callDepth += 1;

          if (runtime.callDepth > 20) {
            return await fail(
              "❌ Too many nested function calls."
            );
          }

          const result = await executeBlocks(body);
          runtime.callDepth -= 1;

          if (result !== "continue") return result;

          continue;
        }

        await wait(250);

        if (stopRequestedRef.current) return "stopped";

        if (block.type === "moveForward") {
          const dir = DIRS[runtime.facing];
          const next = {
            x: runtime.position.x + dir.dx,
            y: runtime.position.y + dir.dy,
          };

          if (isWall(next)) {
            return await fail("❌ You hit a wall.");
          }

          if (enemyAt(next, runtime.enemies)) {
            return await fail(
              "❌ An enemy blocks the path. Deal with it before moving there."
            );
          }

          runtime.position = next;
          runtime.variables.steps =
            Number(runtime.variables.steps || 0) + 1;

          setMessage(`${dir.symbol} Moving forward...`);
          syncRuntime();

          const mission = await checkMission();
          if (mission !== "continue") return mission;

          continue;
        }

        if (block.type === "turn") {
          runtime.facing =
            block.turn === "left"
              ? (runtime.facing + 3) % 4
              : (runtime.facing + 1) % 4;

          setMessage(
            block.turn === "left"
              ? "↩️ Turning left..."
              : "↪️ Turning right..."
          );

          syncRuntime();
          continue;
        }

        if (block.type === "pickUp") {
          const key = pointKey(
            runtime.position.x,
            runtime.position.y
          );

          if (!runtime.diamonds.has(key)) {
            return await fail(
              "❌ There is no diamond on this cell."
            );
          }

          runtime.diamonds.delete(key);
          runtime.diamondsCollected += 1;
          runtime.variables.score =
            Number(runtime.variables.score || 0) + 10;

          setMessage("💎 Diamond collected!");
          syncRuntime();
          continue;
        }

        if (block.type === "shovel") {
          const key = pointKey(
            runtime.position.x,
            runtime.position.y
          );

          if (!runtime.gravel.has(key)) {
            return await fail(
              "❌ There is no gravel on this cell."
            );
          }

          runtime.gravel.delete(key);
          runtime.gravelCleared += 1;

          setMessage("⛏️ Gravel cleared!");
          syncRuntime();
          continue;
        }

        if (block.type === "render") {
          const target = nearestEnemy(
            runtime.position,
            runtime.enemies
          );

          if (!target) {
            runtime.variables.enemyDistance = 0;
            runtime.variables.enemyAngle = 0;
            setScanBeam(null);
            setMessage("📡 Scan: no enemy detected.");
            syncRuntime();
            continue;
          }

          runtime.variables.enemyDistance = Number(
            target.distance.toFixed(2)
          );
          runtime.variables.enemyAngle = Number(
            target.angle.toFixed(1)
          );

          setAimBeam(null);
          setScanBeam({
            from: { ...runtime.position },
            to: { x: target.x, y: target.y },
          });

          setMessage(
            `📡 Enemy detected: distance ${runtime.variables.enemyDistance}, angle ${runtime.variables.enemyAngle}°`
          );

          syncRuntime();
          continue;
        }

        if (block.type === "aim") {
          const raw =
            block.mode === "variable"
              ? runtime.variables[
                  block.variable || "enemyAngle"
                ]
              : block.angle;

          runtime.aimAngle = normalizeAngle(
            Number(raw || 0)
          );

          const aimTarget = nearestEnemy(
            runtime.position,
            runtime.enemies
          );

          setScanBeam(null);

          if (aimTarget) {
            setAimBeam({
              from: { ...runtime.position },
              to: { x: aimTarget.x, y: aimTarget.y },
            });
          } else {
            setAimBeam(null);
          }

          setMessage(
            `🎯 Aim set to ${runtime.aimAngle.toFixed(1)}°`
          );

          syncRuntime();
          continue;
        }

        if (block.type === "shoot") {
          const requestedRange =
            block.mode === "variable"
              ? Number(
                  runtime.variables[
                    block.variable || "enemyDistance"
                  ] || 0
                )
              : Number(block.range || 1);

          const candidates = runtime.enemies
            .map((enemy) => {
              const dx = enemy.x - runtime.position.x;
              const dy = enemy.y - runtime.position.y;
              const distance = Math.hypot(dx, dy);
              const angle = normalizeAngle(
                (Math.atan2(dy, dx) * 180) / Math.PI
              );

              return {
                ...enemy,
                distance,
                angle,
              };
            })
            .filter(
              (enemy) =>
                enemy.distance <= requestedRange + 0.2 &&
                angleDifference(
                  enemy.angle,
                  runtime.aimAngle
                ) <= 12
            )
            .sort((a, b) => a.distance - b.distance);

          const target = candidates[0];

          if (!target) {
            setMessage(
              "💨 Shot missed. Check the scanned angle and range."
            );
            continue;
          }

          setAimBeam(null);
          setScanBeam(null);
          setShotBeam({
            from: { ...runtime.position },
            to: { x: target.x, y: target.y },
          });

          const updated = runtime.enemies
            .map((enemy) =>
              enemy.id === target.id
                ? { ...enemy, hp: enemy.hp - 1 }
                : enemy
            )
            .filter((enemy) => enemy.hp > 0);

          const defeatedNow =
            updated.length < runtime.enemies.length;

          runtime.enemies = updated;

          if (defeatedNow) {
            runtime.enemiesDefeated += 1;
            runtime.variables.score =
              Number(runtime.variables.score || 0) + 25;

            setMessage("💥 Enemy defeated!");
          } else {
            setMessage("💥 Hit! Enemy still has HP.");
          }

          syncRuntime();

          setTimeout(() => setShotBeam(null), 300);
          continue;
        }

        if (block.type === "setVariable") {
          runtime.variables[block.variable || "counter"] =
            Number(block.value || 0);

          setMessage(
            `📦 ${block.variable || "counter"} = ${Number(
              block.value || 0
            )}`
          );

          syncRuntime();
          continue;
        }

        if (block.type === "changeVariable") {
          const variable = block.variable || "counter";

          runtime.variables[variable] =
            Number(runtime.variables[variable] || 0) +
            Number(block.value || 0);

          setMessage(
            `➕ ${variable} is now ${runtime.variables[variable]}`
          );

          syncRuntime();
          continue;
        }
      }

      return "continue";
    };

    const result = await executeBlocks(program);

    if (result === "success" || result === "failed") return;

    if (result === "stopped") {
      setRunning(false);
      setMessage("⛔ Program stopped.");
      return;
    }

    if (
      physicalMissionComplete(
        runtime.position,
        runtime.diamondsCollected,
        runtime.gravelCleared,
        runtime.enemiesDefeated
      )
    ) {
      await success();
      return;
    }

    setMessage(
      "⚠️ Program finished, but the mission is not complete yet."
    );

    syncRuntime();

    await saveProgress(
      "failed",
      0,
      runtime.runtimeSteps,
      blocksUsed
    );

    setRunning(false);
  };

  const resetProgram = () => {
    stopRequestedRef.current = running;
    resetLevelState(currentLevel);
  };

  const changeLevel = (newLevel) => {
    if (running) return;

    if (newLevel > unlockedLevel) {
      setMessage("🔒 Complete the previous level first.");
      return;
    }

    setLevel(newLevel);
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(liveCode);
      setMessage("📋 JavaScript copied to clipboard.");
    } catch {
      setMessage("⚠️ Could not copy the generated code.");
    }
  };

  const cellContent = (x, y) => {
    const key = pointKey(x, y);
    const enemy = enemies.find(
      (item) => item.x === x && item.y === y
    );

    const hasPlayer =
      player.x === x &&
      player.y === y;

    if (hasPlayer) {
      return (
        <div className="cq-player">
          <img
            className="cq-character-img cq-player-img"
            src={PLAYER_MODEL}
            alt="Code Quest player robot"
            draggable="false"
          />
          <span>{DIRS[facing]?.symbol}</span>
        </div>
      );
    }

    if (enemy) {
      return (
        <div className="cq-enemy">
          <img
            className="cq-character-img cq-enemy-img"
            src={ENEMY_MODEL}
            alt="Code Quest enemy robot"
            draggable="false"
          />
          <span>HP {enemy.hp}</span>
        </div>
      );
    }

    if (diamonds.has(key)) {
      return <span className="cq-diamond">💎</span>;
    }

    if (gravel.has(key)) {
      return <span className="cq-gravel">🪨</span>;
    }

    if (goal && goal.x === x && goal.y === y) {
      return <span className="cq-goal-marker">🏁</span>;
    }

    return "";
  };

  const getBeamStyle = (beam) => {
    if (!beam) return null;

    const step = CELL_SIZE + BOARD_GAP;
    const startX =
      BOARD_PADDING + beam.from.x * step + CELL_SIZE / 2;
    const startY =
      BOARD_PADDING + beam.from.y * step + CELL_SIZE / 2;
    const endX =
      BOARD_PADDING + beam.to.x * step + CELL_SIZE / 2;
    const endY =
      BOARD_PADDING + beam.to.y * step + CELL_SIZE / 2;

    const dx = endX - startX;
    const dy = endY - startY;
    const width = Math.hypot(dx, dy);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;

    return {
      left: `${startX}px`,
      top: `${startY}px`,
      width: `${width}px`,
      transform: `translateY(-50%) rotate(${angle}deg)`,
    };
  };

  const scanBeamStyle = getBeamStyle(scanBeam);
  const aimBeamStyle = getBeamStyle(aimBeam);
  const shotBeamStyle = getBeamStyle(shotBeam);

  if (loadingMission) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#f3f6fb",
          padding: "30px",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div
          style={{
            background: "white",
            padding: "24px",
            borderRadius: "18px",
            boxShadow: "0 8px 22px rgba(0,0,0,.08)",
          }}
        >
          Loading Code Quest mission...
        </div>
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <style>{`
        .cq-page {
          min-height: 100vh;
          background: #f3f6fb;
          color: #1f2937;
          padding: 28px;
          font-family: Arial, sans-serif;
        }

        .cq-header {
          text-align: center;
          margin-bottom: 20px;
        }

        .cq-header h1 {
          margin: 0 0 7px;
        }

        .cq-header p {
          margin: 0;
          color: #64748b;
        }

        .cq-levels {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 9px;
          margin-bottom: 22px;
        }

        .cq-level-btn {
          border: none;
          border-radius: 999px;
          padding: 10px 13px;
          background: #dbeafe;
          color: #1e40af;
          cursor: pointer;
          font-weight: 800;
        }

        .cq-level-btn.active {
          background: #2563eb;
          color: white;
        }

        .cq-level-btn:disabled {
          background: #e5e7eb;
          color: #6b7280;
          cursor: not-allowed;
        }

        .cq-layout {
          display: grid;
          grid-template-columns: minmax(520px, 1fr) 300px minmax(410px, 470px);
          gap: 22px;
          align-items: flex-start;
        }

        .cq-card {
          background: white;
          border-radius: 18px;
          padding: 22px;
          box-shadow: 0 8px 22px rgba(0,0,0,.08);
        }

        .cq-board-card {
          overflow-x: auto;
        }

        .cq-board {
          display: grid;
          gap: ${BOARD_GAP}px;
          width: fit-content;
          position: relative;
          margin: 18px auto;
          padding: ${BOARD_PADDING}px;
          border-radius: 18px;
          background:
            radial-gradient(circle at 50% 20%, rgba(59,130,246,.08), transparent 42%),
            linear-gradient(180deg, #111827 0%, #0b1220 100%);
          box-shadow:
            inset 0 0 0 1px rgba(255,255,255,.06),
            inset 0 0 34px rgba(0,0,0,.36),
            0 16px 32px rgba(15,23,42,.16);
        }

        .cq-cell {
          width: ${CELL_SIZE}px;
          height: ${CELL_SIZE}px;
          display: grid;
          place-items: center;
          position: relative;
          border-radius: 8px;
          background:
            linear-gradient(135deg, rgba(255,255,255,.22), transparent 34%),
            radial-gradient(circle at 28% 25%, rgba(255,255,255,.38), transparent 25%),
            linear-gradient(180deg, #dbe6ef 0%, #cbd8e5 100%);
          box-shadow:
            inset 0 1px 0 rgba(255,255,255,.72),
            inset 0 -1px 0 rgba(100,116,139,.16);
          font-size: 25px;
          overflow: hidden;
          z-index: 1;
        }

        .cq-cell:not(.wall)::before {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          opacity: .24;
          background:
            linear-gradient(90deg, transparent 49%, rgba(100,116,139,.12) 50%, transparent 51%),
            linear-gradient(0deg, transparent 49%, rgba(100,116,139,.09) 50%, transparent 51%);
          background-size: 18px 18px;
        }

        .cq-cell.wall {
          background:
            linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px) 0 0/18px 18px,
            linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px) 0 0/18px 18px,
            linear-gradient(135deg, #334155 0%, #1e293b 55%, #172033 100%);
          box-shadow:
            inset 0 0 0 1px rgba(255,255,255,.055),
            inset 0 -6px 10px rgba(0,0,0,.18),
            inset 0 5px 9px rgba(255,255,255,.025);
        }

        .cq-cell.wall::after {
          content: "";
          position: absolute;
          inset: 5px;
          border-radius: 5px;
          border: 1px solid rgba(148,163,184,.08);
          box-shadow: inset 0 0 10px rgba(0,0,0,.12);
        }

        .cq-cell.goal {
          background:
            radial-gradient(circle, rgba(255,255,255,.9) 0%, rgba(220,252,231,.95) 36%, rgba(187,247,208,.92) 100%);
          box-shadow:
            inset 0 0 0 2px #22c55e,
            0 0 18px rgba(34,197,94,.30);
          animation: cqGoalPulse 1.8s ease-in-out infinite;
        }

        @keyframes cqGoalPulse {
          0%, 100% {
            box-shadow: inset 0 0 0 2px #22c55e, 0 0 10px rgba(34,197,94,.24);
          }
          50% {
            box-shadow: inset 0 0 0 2px #16a34a, 0 0 24px rgba(34,197,94,.46);
          }
        }

        .cq-cell.scan {
          box-shadow:
            inset 0 0 0 3px rgba(59,130,246,.62),
            inset 0 0 18px rgba(59,130,246,.20),
            0 0 12px rgba(59,130,246,.18);
          animation: cqScanPulse .65s ease-in-out infinite alternate;
        }

        @keyframes cqScanPulse {
          from { filter: brightness(1); }
          to { filter: brightness(1.13); }
        }

        .cq-cell.shot {
          box-shadow:
            inset 0 0 0 3px rgba(239,68,68,.82),
            inset 0 0 20px rgba(239,68,68,.22),
            0 0 14px rgba(239,68,68,.28);
          background:
            radial-gradient(circle, #fff 0%, #fee2e2 34%, #fecaca 100%);
          animation: cqShotFlash .22s ease-out;
        }

        @keyframes cqShotFlash {
          from { transform: scale(.94); filter: brightness(1.5); }
          to { transform: scale(1); filter: brightness(1); }
        }

        .cq-player {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          position: relative;
          z-index: 7;
          font-size: 0;
          filter: none;
          animation: cqRobotIdle 1.6s ease-in-out infinite;
        }

        .cq-player::before {
          content: "";
          position: absolute;
          width: 35px;
          height: 10px;
          left: 50%;
          bottom: -5px;
          transform: translateX(-50%);
          border-radius: 50%;
          background: rgba(15,23,42,.17);
          filter: blur(2px);
          z-index: -1;
        }

        .cq-player span {
          display: grid;
          place-items: center;
          width: 15px;
          height: 15px;
          border-radius: 999px;
          background: rgba(37,99,235,.92);
          color: white;
          font-size: 8px;
          box-shadow: 0 0 6px rgba(37,99,235,.42);
        }

        @keyframes cqRobotIdle {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-2px); }
        }

        .cq-character-img {
          display: block;
          width: 46px;
          height: 46px;
          object-fit: contain;
          user-select: none;
          pointer-events: none;
        }

        .cq-player-img {
          filter: drop-shadow(0 4px 4px rgba(15,23,42,.26));
        }

        .cq-enemy-img {
          width: 33px;
          height: 33px;
          filter: drop-shadow(0 4px 4px rgba(127,29,29,.28));
        }

        .cq-beam-overlay {
          position: absolute;
          height: 23px;
          object-fit: fill;
          object-position: left center;
          transform-origin: left center;
          pointer-events: none;
          z-index: 5;
          user-select: none;
        }

        .cq-scan-beam {
          opacity: .88;
          filter: drop-shadow(0 0 5px rgba(34,211,238,.72));
          animation: cqRealBeamPulse .55s ease-in-out infinite alternate;
        }

        .cq-aim-beam {
          height: 16px;
          opacity: .72;
          filter: drop-shadow(0 0 4px rgba(239,68,68,.58));
          animation: cqRealBeamPulse .42s ease-in-out infinite alternate;
        }

        .cq-shot-beam {
          height: 24px;
          opacity: 1;
          filter: drop-shadow(0 0 7px rgba(239,68,68,.9));
          animation: cqShotBeamFlash .3s ease-out;
        }

        @keyframes cqRealBeamPulse {
          from { opacity: .58; }
          to { opacity: .96; }
        }

        @keyframes cqShotBeamFlash {
          from {
            opacity: 1;
            filter: brightness(1.55) drop-shadow(0 0 10px rgba(239,68,68,1));
          }
          to {
            opacity: .8;
            filter: brightness(1) drop-shadow(0 0 5px rgba(239,68,68,.7));
          }
        }

        .cq-enemy {
          display: grid;
          justify-items: center;
          position: relative;
          z-index: 3;
          line-height: 1;
          font-size: 0;
          filter: none;
          animation: cqEnemyIdle 1.25s ease-in-out infinite;
        }

        .cq-enemy::before {
          content: "";
          position: absolute;
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(239,68,68,.16), transparent 70%);
          z-index: -1;
        }

        .cq-enemy span {
          position: absolute;
          left: 50%;
          bottom: -7px;
          transform: translateX(-50%);
          z-index: 9;
          margin: 0;
          min-width: 24px;
          padding: 2px 4px;
          border-radius: 999px;
          background: linear-gradient(180deg, #b91c1c, #7f1d1d);
          color: white;
          border: 1px solid rgba(255,255,255,.75);
          box-shadow: 0 2px 5px rgba(127,29,29,.28);
          font-size: 7px;
          line-height: 1;
          font-weight: 900;
          white-space: nowrap;
        }

        @keyframes cqEnemyIdle {
          0%, 100% { transform: translateY(0) rotate(-1deg); }
          50% { transform: translateY(-2px) rotate(1deg); }
        }

        .cq-diamond {
          position: relative;
          z-index: 2;
          display: inline-block;
          font-size: 27px;
          filter: drop-shadow(0 0 5px rgba(14,165,233,.42));
          animation: cqDiamondFloat 1.7s ease-in-out infinite;
        }

        .cq-diamond::after {
          content: "";
          position: absolute;
          width: 5px;
          height: 5px;
          right: 1px;
          top: 0;
          border-radius: 50%;
          background: white;
          box-shadow: 0 0 6px white;
        }

        @keyframes cqDiamondFloat {
          0%, 100% { transform: translateY(0) scale(1); }
          50% { transform: translateY(-2px) scale(1.04); }
        }

        .cq-gravel {
          position: relative;
          z-index: 2;
          display: inline-block;
          font-size: 26px;
          filter: drop-shadow(0 4px 2px rgba(71,85,105,.22));
        }

        .cq-goal-marker {
          position: relative;
          z-index: 3;
          display: inline-block;
          font-size: 27px;
          filter: drop-shadow(0 3px 3px rgba(21,128,61,.22));
          animation: cqFlagWave 1.2s ease-in-out infinite alternate;
        }

        @keyframes cqFlagWave {
          from { transform: rotate(-2deg) scale(1); }
          to { transform: rotate(2deg) scale(1.05); }
        }

        .cq-hud {
          display: flex;
          justify-content: center;
          flex-wrap: wrap;
          gap: 8px;
          margin: 12px 0;
        }

        .cq-badge {
          padding: 7px 10px;
          border-radius: 999px;
          background: #eef2ff;
          color: #3730a3;
          font-size: 12px;
          font-weight: 800;
        }

        .cq-concepts {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          margin-top: 12px;
        }

        .cq-concept {
          border-radius: 999px;
          padding: 5px 8px;
          background: #f1f5f9;
          color: #64748b;
          font-size: 11px;
          font-weight: 800;
        }

        .cq-concept.ok {
          background: #dcfce7;
          color: #166534;
        }

        .cq-message {
          text-align: center;
          min-height: 24px;
          margin-top: 15px;
          font-weight: 800;
        }

        .cq-palette {
          display: grid;
          gap: 10px;
        }

        .cq-drag-block {
          width: 100%;
          border: none;
          border-radius: 12px;
          padding: 11px 12px;
          color: white;
          text-align: left;
          font-weight: 800;
          cursor: grab;
          touch-action: none;
          box-shadow: 0 4px 0 rgba(0,0,0,.18);
        }

        .cq-drag-block.movement { background: #2563eb; }
        .cq-drag-block.mining { background: #d97706; }
        .cq-drag-block.combat { background: #dc2626; }
        .cq-drag-block.loop { background: #f97316; }
        .cq-drag-block.conditional { background: #7c3aed; }
        .cq-drag-block.function { background: #0f766e; }
        .cq-drag-block.variable { background: #475569; }

        .cq-drop-zone {
          min-height: 330px;
          border: 2px dashed #cbd5e1;
          border-radius: 14px;
          background: #f8fafc;
          padding: 12px;
        }

        .cq-drop-zone.over,
        .cq-inner-zone.over {
          border-color: #2563eb;
          background: #eff6ff;
        }

        .cq-program-block {
          margin-bottom: 9px;
          border-radius: 12px;
          padding: 9px 10px;
          font-weight: 800;
          background: #dbeafe;
          color: #1e40af;
        }

        .cq-program-block.mining {
          background: #fef3c7;
          color: #92400e;
        }

        .cq-program-block.combat {
          background: #fee2e2;
          color: #991b1b;
        }

        .cq-program-block.variable {
          background: #e2e8f0;
          color: #334155;
        }

        .cq-container.loop {
          background: #fff7ed;
          border-left: 6px solid #f97316;
          color: #9a3412;
        }

        .cq-container.conditional {
          background: #f5f3ff;
          border-left: 6px solid #7c3aed;
          color: #5b21b6;
        }

        .cq-container.function {
          background: #f0fdfa;
          border-left: 6px solid #0f766e;
          color: #115e59;
        }

        .cq-program-row {
          display: flex;
          align-items: center;
          gap: 7px;
          flex-wrap: wrap;
        }

        .cq-drag-handle {
          display: inline-grid;
          place-items: center;
          width: 24px;
          height: 24px;
          border-radius: 7px;
          background: rgba(255,255,255,.55);
          cursor: grab;
          touch-action: none;
          flex-shrink: 0;
        }

        .cq-remove-btn {
          margin-left: auto;
          border: none;
          border-radius: 7px;
          background: #ef4444;
          color: white;
          padding: 4px 7px;
          cursor: pointer;
          font-weight: 900;
        }

        .cq-input,
        .cq-select {
          border: 1px solid #cbd5e1;
          border-radius: 7px;
          background: white;
          color: #111827;
          padding: 5px 6px;
          font-weight: 700;
        }

        .cq-input {
          width: 62px;
        }

        .cq-inner-zone {
          min-height: 62px;
          margin: 9px 0 0 14px;
          border: 2px dashed rgba(148,163,184,.65);
          border-radius: 11px;
          background: rgba(255,255,255,.75);
          padding: 9px;
        }

        .cq-branch-label {
          margin: 9px 0 4px 14px;
          font-size: 10px;
          font-weight: 900;
          letter-spacing: .8px;
        }

        .cq-empty {
          margin: 8px 0;
          color: #94a3b8;
          text-align: center;
          font-size: 12px;
          font-weight: 700;
        }

        .cq-trash {
          margin-top: 10px;
          border: 2px dashed #fca5a5;
          border-radius: 12px;
          padding: 10px;
          background: #fee2e2;
          color: #991b1b;
          text-align: center;
          font-size: 12px;
          font-weight: 800;
        }

        .cq-trash.over {
          background: #fecaca;
          border-color: #ef4444;
        }

        .cq-actions {
          display: flex;
          gap: 9px;
          margin-top: 12px;
        }

        .cq-actions button {
          flex: 1;
          border: none;
          border-radius: 10px;
          padding: 11px;
          color: white;
          cursor: pointer;
          font-weight: 900;
        }

        .cq-run { background: #16a34a; }
        .cq-reset { background: #dc2626; }

        .cq-code-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-top: 18px;
        }

        .cq-code-actions {
          display: flex;
          gap: 6px;
        }

        .cq-code-actions button {
          border: none;
          border-radius: 8px;
          padding: 7px 9px;
          background: #111827;
          color: white;
          cursor: pointer;
          font-size: 11px;
          font-weight: 800;
        }

        .cq-code {
          margin-top: 9px;
          max-height: 390px;
          overflow: auto;
          border-radius: 13px;
          padding: 14px;
          background: #0f172a;
          color: #e2e8f0;
          font-family: Consolas, Monaco, monospace;
          font-size: 12px;
          line-height: 1.55;
          white-space: pre;
          tab-size: 2;
        }

        .cq-vars {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 7px;
          margin-top: 10px;
        }

        .cq-var {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          padding: 7px;
          text-align: center;
          font-size: 10px;
          color: #64748b;
        }

        .cq-var strong {
          display: block;
          margin-top: 2px;
          color: #111827;
          font-size: 13px;
        }

        .cq-back {
          display: inline-block;
          margin-top: 14px;
          color: #2563eb;
          font-weight: 800;
          text-decoration: none;
        }

        .cq-overlay {
          border-radius: 12px;
          padding: 11px 13px;
          background: #111827;
          color: white;
          font-weight: 800;
          box-shadow: 0 14px 30px rgba(0,0,0,.28);
        }

        @media (max-width: 1300px) {
          .cq-layout {
            grid-template-columns: 1fr;
          }

          .cq-drop-zone {
            min-height: 220px;
          }
        }

        @media (max-width: 650px) {
          .cq-page {
            padding: 15px;
          }

          .cq-card {
            padding: 16px;
          }

          .cq-vars {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
      `}</style>

      <div className="cq-page">
        <div className="cq-header">
          <h1>{customGameTitle || "Code Quest"} 🚀</h1>
          <p>
            {customGameTitle
              ? "Custom programming mission created by your teacher."
              : "One game. Movement, mining, combat and real programming concepts."}
          </p>
        </div>

        <div className="cq-levels">
          {campaignLevels.map((item) => {
            const locked = item.id > unlockedLevel;

            return (
              <button
                key={item.id}
                type="button"
                className={`cq-level-btn ${
                  level === item.id ? "active" : ""
                }`}
                disabled={locked || running}
                onClick={() => changeLevel(item.id)}
              >
                {locked ? "🔒" : "⭐"} {item.id}
              </button>
            );
          })}
        </div>

        <div className="cq-layout">
          <section className="cq-card cq-board-card">
            <h2 style={{ marginTop: 0 }}>
              {currentLevel.title}
            </h2>

            <p
              style={{
                marginTop: "-4px",
                color: "#64748b",
                fontWeight: 700,
                lineHeight: 1.45,
              }}
            >
              {currentLevel.goalText}
            </p>

            <div className="cq-hud">
              <span className="cq-badge">
                🧭 {DIRS[facing]?.name}
              </span>
              <span className="cq-badge">
                💎 {diamondsCollected}/
                {currentLevel.requiredDiamonds}
              </span>
              <span className="cq-badge">
                ⛏️ {gravelCleared}/
                {currentLevel.requiredGravel}
              </span>
              <span className="cq-badge">
                👾 {enemiesDefeated}/
                {currentLevel.requiredEnemies}
              </span>
              <span className="cq-badge">
                🎯 {aimAngle.toFixed(0)}°
              </span>
              <span className="cq-badge">
                🧩 {blocksUsed} blocks
              </span>
            </div>

            <div className="cq-concepts">
              {currentLevel.requiredConcepts.map((concept) => (
                <span
                  key={concept}
                  className={`cq-concept ${
                    concepts[concept] ? "ok" : ""
                  }`}
                >
                  {concepts[concept] ? "✓" : "○"}{" "}
                  {CONCEPT_LABELS[concept]}
                </span>
              ))}
            </div>

            <div
              className="cq-board"
              style={{
                gridTemplateColumns: `repeat(${
                  terrain[0]?.length || 1
                }, ${CELL_SIZE}px)`,
                gridTemplateRows: `repeat(${
                  terrain.length || 1
                }, ${CELL_SIZE}px)`,
              }}
            >
              {scanBeamStyle && (
                <img
                  src={SCAN_BEAM_IMAGE}
                  alt=""
                  aria-hidden="true"
                  className="cq-beam-overlay cq-scan-beam"
                  style={scanBeamStyle}
                />
              )}

              {aimBeamStyle && (
                <img
                  src={SHOT_BEAM_IMAGE}
                  alt=""
                  aria-hidden="true"
                  className="cq-beam-overlay cq-aim-beam"
                  style={aimBeamStyle}
                />
              )}

              {shotBeamStyle && (
                <img
                  src={SHOT_BEAM_IMAGE}
                  alt=""
                  aria-hidden="true"
                  className="cq-beam-overlay cq-shot-beam"
                  style={shotBeamStyle}
                />
              )}

              {terrain.map((row, y) =>
                row.map((cell, x) => {
                  const key = pointKey(x, y);

                  const classes = [
                    "cq-cell",
                    cell === "#" ? "wall" : "",
                    goal &&
                    goal.x === x &&
                    goal.y === y
                      ? "goal"
                      : "",

                  ]
                    .filter(Boolean)
                    .join(" ");

                  return (
                    <div
                      key={key}
                      className={classes}
                    >
                      {cell !== "#" && cellContent(x, y)}
                    </div>
                  );
                })
              )}
            </div>

            <div className="cq-vars">
              {[
                "counter",
                "steps",
                "i",
                "j",
                "enemyDistance",
                "enemyAngle",
                "score",
              ].map((name) => (
                <div key={name} className="cq-var">
                  {name}
                  <strong>
                    {Number.isFinite(Number(variables[name]))
                      ? Number(variables[name]).toFixed(
                          ["enemyDistance", "enemyAngle"].includes(
                            name
                          )
                            ? 1
                            : 0
                        )
                      : variables[name]}
                  </strong>
                </div>
              ))}
            </div>

            <p className="cq-message">{message}</p>
          </section>

          <section className="cq-card">
            <h2 style={{ marginTop: 0 }}>Block Palette</h2>
            <p
              style={{
                marginTop: "-7px",
                color: "#64748b",
                fontSize: "13px",
              }}
            >
              All programming blocks are available in every mission.
            </p>

            <div className="cq-palette">
              {paletteBlocks.map((block, index) => (
                <PaletteBlock
                  key={`${block.type}-${index}`}
                  id={`palette-${block.type}-${index}`}
                  block={block}
                />
              ))}
            </div>
          </section>

          <section className="cq-card">
            <h2 style={{ marginTop: 0 }}>My Program</h2>

            <ProgramDropZone id="program-root">
              {!program.length ? (
                <p className="cq-empty">
                  Drop blocks here to build your program.
                </p>
              ) : (
                program.map((block) => (
                  <ProgramBlock
                    key={block.id}
                    block={block}
                    updateBlock={updateProgramBlock}
                    removeBlock={(blockId) =>
                      setProgram((prev) =>
                        removeBlockById(prev, blockId)
                      )
                    }
                  />
                ))
              )}
            </ProgramDropZone>

            <TrashZone />

            <div className="cq-actions">
              <button
                type="button"
                className="cq-run"
                disabled={running}
                onClick={runProgram}
              >
                ▶ Run
              </button>

              <button
                type="button"
                className="cq-reset"
                onClick={resetProgram}
              >
                {running ? "⛔ Stop / Reset" : "↺ Reset"}
              </button>
            </div>

            <div className="cq-code-head">
              <div>
                <strong>Live JavaScript</strong>
                <div
                  style={{
                    marginTop: "2px",
                    color: "#64748b",
                    fontSize: "11px",
                  }}
                >
                  Your blocks translated into real code.
                </div>
              </div>

              <div className="cq-code-actions">
                <button
                  type="button"
                  onClick={() => setShowCode((prev) => !prev)}
                >
                  {showCode ? "Hide Code" : "Show Code"}
                </button>
                <button type="button" onClick={copyCode}>
                  Copy
                </button>
              </div>
            </div>

            {showCode && (
              <pre className="cq-code">{liveCode}</pre>
            )}

            {missingConcepts.length > 0 && (
              <div
                style={{
                  marginTop: "12px",
                  borderRadius: "11px",
                  padding: "10px",
                  background: "#fff7ed",
                  color: "#9a3412",
                  fontSize: "12px",
                  lineHeight: 1.45,
                  fontWeight: 700,
                }}
              >
                Required concepts still missing:{" "}
                {missingConcepts
                  .map(
                    (concept) =>
                      CONCEPT_LABELS[concept]
                  )
                  .join(", ")}
              </div>
            )}

            <a className="cq-back" href="/student-tasks">
              ← Back to Activities
            </a>
          </section>
        </div>
      </div>

      <DragOverlay>
        {activeDrag ? (
          <div className="cq-overlay">
            {activeDrag.symbol || "⬚"}{" "}
            {activeDrag.label || activeDrag.type}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function PaletteBlock({ id, block }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    isDragging,
  } = useDraggable({
    id,
    data: {
      ...block,
      from: "palette",
    },
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`cq-drag-block ${block.category}`}
      style={{
        opacity: isDragging ? 0.35 : 1,
      }}
      {...listeners}
      {...attributes}
    >
      {block.symbol} {block.label}
    </button>
  );
}

function ProgramDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: {
      containerId: id,
    },
  });

  return (
    <div
      ref={setNodeRef}
      className={`cq-drop-zone ${
        isOver ? "over" : ""
      }`}
    >
      {children}
    </div>
  );
}

function InnerDropZone({ id, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id,
    data: {
      containerId: id,
    },
  });

  return (
    <div
      ref={setNodeRef}
      className={`cq-inner-zone ${
        isOver ? "over" : ""
      }`}
    >
      {children}
    </div>
  );
}

function TrashZone() {
  const { setNodeRef, isOver } = useDroppable({
    id: "trash-zone",
  });

  return (
    <div
      ref={setNodeRef}
      className={`cq-trash ${isOver ? "over" : ""}`}
    >
      🗑 Drag a program block here to remove it.
    </div>
  );
}

function ConditionControls({ block, updateBlock }) {
  const variableCondition = [
    "variableLessThan",
    "variableEquals",
  ].includes(block.condition);

  return (
    <>
      <select
        className="cq-select"
        value={block.condition || "pathAhead"}
        onChange={(event) =>
          updateBlock(block.id, {
            condition: event.target.value,
          })
        }
      >
        {CONDITION_OPTIONS.map((option) => (
          <option
            key={option.value}
            value={option.value}
          >
            {option.label}
          </option>
        ))}
      </select>

      {variableCondition && (
        <>
          <select
            className="cq-select"
            value={block.variable || "counter"}
            onChange={(event) =>
              updateBlock(block.id, {
                variable: event.target.value,
              })
            }
          >
            {VARIABLE_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <input
            className="cq-input"
            type="number"
            value={block.compareValue ?? 0}
            onChange={(event) =>
              updateBlock(block.id, {
                compareValue: Number(
                  event.target.value || 0
                ),
              })
            }
          />
        </>
      )}
    </>
  );
}

function ProgramBlock({
  block,
  updateBlock,
  removeBlock,
}) {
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

  const {
    setNodeRef: setDroppableRef,
    isOver,
  } = useDroppable({
    id: `program-drop-${block.id}`,
    data: {
      type: "program-block",
      blockId: block.id,
    },
  });

  const setRefs = (node) => {
    setDraggableRef(node);
    setDroppableRef(node);
  };

  const handle = (
    <span
      className="cq-drag-handle"
      {...listeners}
      {...attributes}
      title="Drag block"
    >
      ☰
    </span>
  );

  const remove = (
    <button
      type="button"
      className="cq-remove-btn"
      onClick={() => removeBlock(block.id)}
    >
      ✕
    </button>
  );

  const dragStyle = {
    opacity: isDragging ? 0.35 : 1,
    outline: isOver ? "2px solid #2563eb" : "none",
  };

  if (block.type === "repeat") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block cq-container loop"
      >
        <div className="cq-program-row">
          {handle}
          <span>🔁 Repeat</span>
          <input
            className="cq-input"
            type="number"
            min="1"
            max="50"
            value={block.times ?? 2}
            onChange={(event) =>
              updateBlock(block.id, {
                times: Math.max(
                  1,
                  Math.min(
                    Number(event.target.value || 1),
                    50
                  )
                ),
              })
            }
          />
          <span>times</span>
          {remove}
        </div>

        <InnerDropZone id={block.id}>
          {(block.body || []).length ? (
            block.body.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateBlock={updateBlock}
                removeBlock={removeBlock}
              />
            ))
          ) : (
            <p className="cq-empty">
              Drop blocks inside Repeat.
            </p>
          )}
        </InnerDropZone>
      </div>
    );
  }

  if (block.type === "repeatUntilGoal") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block cq-container loop"
      >
        <div className="cq-program-row">
          {handle}
          <span>🔄 Repeat Until Mission Complete</span>
          {remove}
        </div>

        <InnerDropZone id={block.id}>
          {(block.body || []).length ? (
            block.body.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateBlock={updateBlock}
                removeBlock={removeBlock}
              />
            ))
          ) : (
            <p className="cq-empty">
              Drop repeated mission logic here.
            </p>
          )}
        </InnerDropZone>
      </div>
    );
  }

  if (block.type === "while") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block cq-container loop"
      >
        <div className="cq-program-row">
          {handle}
          <span>♻️ While</span>
          <ConditionControls
            block={block}
            updateBlock={updateBlock}
          />
          {remove}
        </div>

        <InnerDropZone id={block.id}>
          {(block.body || []).length ? (
            block.body.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateBlock={updateBlock}
                removeBlock={removeBlock}
              />
            ))
          ) : (
            <p className="cq-empty">
              Drop WHILE blocks here.
            </p>
          )}
        </InnerDropZone>
      </div>
    );
  }

  if (block.type === "forLoop") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block cq-container loop"
      >
        <div className="cq-program-row">
          {handle}
          <span>🔢 For</span>

          <select
            className="cq-select"
            value={block.variable || "i"}
            onChange={(event) =>
              updateBlock(block.id, {
                variable: event.target.value,
              })
            }
          >
            {["i", "j", "counter"].map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <span>0 →</span>

          <input
            className="cq-input"
            type="number"
            min="1"
            max="50"
            value={block.times ?? 4}
            onChange={(event) =>
              updateBlock(block.id, {
                times: Math.max(
                  1,
                  Math.min(
                    Number(event.target.value || 1),
                    50
                  )
                ),
              })
            }
          />

          {remove}
        </div>

        <InnerDropZone id={block.id}>
          {(block.body || []).length ? (
            block.body.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateBlock={updateBlock}
                removeBlock={removeBlock}
              />
            ))
          ) : (
            <p className="cq-empty">
              Drop FOR body here.
            </p>
          )}
        </InnerDropZone>
      </div>
    );
  }

  if (block.type === "if") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block cq-container conditional"
      >
        <div className="cq-program-row">
          {handle}
          <span>❓ If</span>
          <ConditionControls
            block={block}
            updateBlock={updateBlock}
          />
          {remove}
        </div>

        <InnerDropZone id={block.id}>
          {(block.body || []).length ? (
            block.body.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateBlock={updateBlock}
                removeBlock={removeBlock}
              />
            ))
          ) : (
            <p className="cq-empty">
              Drop IF body here.
            </p>
          )}
        </InnerDropZone>
      </div>
    );
  }

  if (block.type === "ifElse") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block cq-container conditional"
      >
        <div className="cq-program-row">
          {handle}
          <span>🔀 If</span>
          <ConditionControls
            block={block}
            updateBlock={updateBlock}
          />
          {remove}
        </div>

        <div className="cq-branch-label">IF / DO</div>
        <InnerDropZone id={`${block.id}:then`}>
          {(block.thenBody || []).length ? (
            block.thenBody.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateBlock={updateBlock}
                removeBlock={removeBlock}
              />
            ))
          ) : (
            <p className="cq-empty">
              Drop IF blocks here.
            </p>
          )}
        </InnerDropZone>

        <div className="cq-branch-label">ELSE</div>
        <InnerDropZone id={`${block.id}:else`}>
          {(block.elseBody || []).length ? (
            block.elseBody.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateBlock={updateBlock}
                removeBlock={removeBlock}
              />
            ))
          ) : (
            <p className="cq-empty">
              Drop ELSE blocks here.
            </p>
          )}
        </InnerDropZone>
      </div>
    );
  }

  if (block.type === "functionDef") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block cq-container function"
      >
        <div className="cq-program-row">
          {handle}
          <span>🧠 function</span>

          <select
            className="cq-select"
            value={block.name || "route"}
            onChange={(event) =>
              updateBlock(block.id, {
                name: event.target.value,
              })
            }
          >
            {FUNCTION_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <span>()</span>
          {remove}
        </div>

        <InnerDropZone id={block.id}>
          {(block.body || []).length ? (
            block.body.map((child) => (
              <ProgramBlock
                key={child.id}
                block={child}
                updateBlock={updateBlock}
                removeBlock={removeBlock}
              />
            ))
          ) : (
            <p className="cq-empty">
              Drop function body here.
            </p>
          )}
        </InnerDropZone>
      </div>
    );
  }

  if (block.type === "callFunction") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block function"
      >
        <div className="cq-program-row">
          {handle}
          <span>📞 Call</span>

          <select
            className="cq-select"
            value={block.name || "route"}
            onChange={(event) =>
              updateBlock(block.id, {
                name: event.target.value,
              })
            }
          >
            {FUNCTION_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <span>()</span>
          {remove}
        </div>
      </div>
    );
  }

  if (
    block.type === "setVariable" ||
    block.type === "changeVariable"
  ) {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block variable"
      >
        <div className="cq-program-row">
          {handle}
          <span>
            {block.type === "setVariable"
              ? "📦 Set"
              : "➕ Change"}
          </span>

          <select
            className="cq-select"
            value={block.variable || "counter"}
            onChange={(event) =>
              updateBlock(block.id, {
                variable: event.target.value,
              })
            }
          >
            {VARIABLE_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <span>
            {block.type === "setVariable" ? "=" : "by"}
          </span>

          <input
            className="cq-input"
            type="number"
            value={block.value ?? 0}
            onChange={(event) =>
              updateBlock(block.id, {
                value: Number(event.target.value || 0),
              })
            }
          />

          {remove}
        </div>
      </div>
    );
  }

  if (block.type === "turn") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block"
      >
        <div className="cq-program-row">
          {handle}
          <span>↪️ Turn</span>

          <select
            className="cq-select"
            value={block.turn || "right"}
            onChange={(event) =>
              updateBlock(block.id, {
                turn: event.target.value,
              })
            }
          >
            <option value="left">left</option>
            <option value="right">right</option>
          </select>

          {remove}
        </div>
      </div>
    );
  }

  if (block.type === "aim") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block combat"
      >
        <div className="cq-program-row">
          {handle}
          <span>🎯 Aim</span>

          <select
            className="cq-select"
            value={block.mode || "variable"}
            onChange={(event) =>
              updateBlock(block.id, {
                mode: event.target.value,
              })
            }
          >
            <option value="variable">from variable</option>
            <option value="number">manual angle</option>
          </select>

          {block.mode === "number" ? (
            <>
              <input
                className="cq-input"
                type="number"
                value={block.angle ?? 0}
                onChange={(event) =>
                  updateBlock(block.id, {
                    angle: Number(
                      event.target.value || 0
                    ),
                  })
                }
              />
              <span>°</span>
            </>
          ) : (
            <select
              className="cq-select"
              value={block.variable || "enemyAngle"}
              onChange={(event) =>
                updateBlock(block.id, {
                  variable: event.target.value,
                })
              }
            >
              {[
                "enemyAngle",
                "counter",
                "i",
                "j",
              ].map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}

          {remove}
        </div>
      </div>
    );
  }

  if (block.type === "shoot") {
    return (
      <div
        ref={setRefs}
        style={dragStyle}
        className="cq-program-block combat"
      >
        <div className="cq-program-row">
          {handle}
          <span>💥 Shoot range</span>

          <select
            className="cq-select"
            value={block.mode || "variable"}
            onChange={(event) =>
              updateBlock(block.id, {
                mode: event.target.value,
              })
            }
          >
            <option value="variable">from variable</option>
            <option value="number">manual range</option>
          </select>

          {block.mode === "number" ? (
            <input
              className="cq-input"
              type="number"
              min="1"
              max="20"
              value={block.range ?? 6}
              onChange={(event) =>
                updateBlock(block.id, {
                  range: Math.max(
                    1,
                    Number(event.target.value || 1)
                  ),
                })
              }
            />
          ) : (
            <select
              className="cq-select"
              value={
                block.variable || "enemyDistance"
              }
              onChange={(event) =>
                updateBlock(block.id, {
                  variable: event.target.value,
                })
              }
            >
              {[
                "enemyDistance",
                "counter",
                "i",
                "j",
              ].map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}

          {remove}
        </div>
      </div>
    );
  }

  const category =
    block.category === "mining"
      ? "mining"
      : block.category === "combat"
      ? "combat"
      : "";

  return (
    <div
      ref={setRefs}
      style={dragStyle}
      className={`cq-program-block ${category}`}
    >
      <div className="cq-program-row">
        {handle}
        <span>
          {block.symbol} {block.label}
        </span>
        {remove}
      </div>
    </div>
  );
}
