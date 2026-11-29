/** Demo mode: for test deployments only. Shows demo sign-ins and the mock outbox, and relaxes the on-site GPS check. */
export const DEMO = process.env.DEMO_MODE === "1" || process.env.DEMO_MODE === "true";
