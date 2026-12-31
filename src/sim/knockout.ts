import type { Point } from './util.ts';

// In a room, whoever runs out of health is knocked out before they are out of the fight: nothing hurts them or goes for them,
// they can only crawl, and a friend can help them up. The server decides all of it (`Room`), and the page asks the same questions.
// Alone there is no friend to come, so single player goes without.

/** lasts: seconds until it is too late; speed: of crawling, in m/s; help: seconds a friend needs, without a break; reach: how close they have to be; hp: what one gets up with; rise: seconds of getting up. */
export const KNOCKOUT = { lasts: 40, speed: 0.9, help: 5, reach: 2, hp: 40, rise: 1.3 };

/** Is a friend close enough to be helped? @param slack how much further away they may be */
export const besideFriend = (from: Point, friend: Point, slack = 1) => Math.hypot(friend.x - from.x, friend.z - from.z) <= KNOCKOUT.reach * slack && Math.abs(friend.y - from.y) < 1.2 * slack;
