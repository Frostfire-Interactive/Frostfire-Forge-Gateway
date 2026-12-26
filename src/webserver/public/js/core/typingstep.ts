/** Whether (x, y) from the server is a step of `player`, which ends their typing bubble. One who stopped to type is told
 *  once more where they stand: that is none. */
export const stepsTo = (player: any, x: number, y: number): boolean => player.serverPosition?.x !== x || player.serverPosition?.y !== y;
