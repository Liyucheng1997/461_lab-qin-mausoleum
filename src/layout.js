// 场地布局。1 单位 = 1 米；东 = +X，南 = +Z，北 = -Z；封土中心在原点。
// 尺寸取自考古勘探：外城约 2188×976 m，内城约 1355×580 m，封土底边约 350 m。
export const OUTER = { x0: -488, x1: 488, z0: -1358, z1: 830 };
export const INNER = { x0: -290, x1: 290, z0: -955, z1: 400 };
export const PART_Z = -290;            // 内城东西向隔墙
export const MOUND = { A: 178, B: 174, H: 55 };
export const VOID = { x0: 0, x1: 200, z0: -230, z1: 230 };   // 地宫剖视时挖去的范围
export const PIT1 = { cx: 1620, cz: -80, L: 230, W: 62, depth: 5 };  // 兵马俑一号坑
const rect = ({ cx, cz, L, W }) => ({ x0: cx - L / 2, x1: cx + L / 2, z0: cz - W / 2, z1: cz + W / 2 });
export const PIT1_RECT = rect(PIT1);
export const CHPIT = { cx: -236, cz: -46, L: 13, W: 8.4, depth: 3.6 };  // 铜车马坑（封土西侧）
export const CHPIT_RECT = rect(CHPIT);
// 地宫（据 2002–2003 年物探成果 + 《史记》推测）
export const TOMB = { hx: 40, hz: 25, floor: -30, ceil: -15, stone: 8, roof: 4 };

export function rectDist(x, z, r) {
  const dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1);
  return Math.hypot(dx, dz);
}
export const inRect = (x, z, r, m = 0) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;

// 道路（中心线矩形）：[x0, z0, x1, z1]
export const ROADS = [
  [205, -6, 1480, 6],       // 东司马道，直抵一号坑方向
  [-600, -6, -182, 6],      // 西
  [-6, 232, 6, 940],        // 南
  [-6, -275, 6, -232],      // 封土北
  [-150, -281, 150, -271],  // 寝殿后横道
  [-150, -955, -140, -271], // 西北纵道
  [140, -955, 150, -271],   // 东北纵道
  [-150, -1010, 150, -1002],
  [-150, -1006, -140, -955],
  [140, -1006, 150, -955],
  [-5, -1480, 5, -1006],    // 外城北门道
  [1476, -115, 1490, 60],   // 一号坑前
];
// 建筑占地（植树时避让；地面踩实）
export const KEEPOUT = [
  { x0: -104, x1: -6, z0: -272, z1: -184 },
  { x0: -282, x1: -154, z0: -618, z1: -314 },
  { x0: -132, x1: -18, z0: -545, z1: -322 },
  { x0: -474, x1: -306, z0: -665, z1: -296 },
  { x0: -425, x1: -355, z0: -240, z1: -125 },
  { x0: 330, x1: 440, z0: -60, z1: 60 },
  { x0: -440, x1: -330, z0: -60, z1: 60 },
  { x0: -256, x1: -216, z0: -62, z1: -30 },
];
export const TOMBS_AREA = { x0: 15, x1: 280, z0: -930, z1: -310 };
export const MOUND_AREA = { x0: -200, x1: 200, z0: -196, z1: 196 };
