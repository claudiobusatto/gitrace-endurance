// Pit complex geometry, shared by the rules, the car placement and the art, so
// a car always stops in the box that is drawn for it. World px.

/** One box per car on a full grid. */
export const BAYS = 22;
export const LANE_Y = 1150; // centre of the box lane
export const LANE_X0 = 800; // where the lane straightens out ...
export const LANE_X1 = 1780; // ... and where it turns back to the circuit
export const BOX_DEPTH = 50; // from the lane centre up to a parked car
const BAY_X0 = 812;
export const BAY_W = 44;

/** Box-lane fractions (0 = leaves the circuit, 1 = back on it) of the straight. */
export const LANE_IN = 0.12;
export const LANE_OUT = 0.88;

/** Centre of a box. A field bigger than the pit complex shares boxes. */
export const bayX = (slot: number) => BAY_X0 + BAY_W * ((slot % BAYS) + 0.5);
export const bayU = (slot: number) => LANE_IN + ((bayX(slot) - LANE_X0) / (LANE_X1 - LANE_X0)) * (LANE_OUT - LANE_IN);
