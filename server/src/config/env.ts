import "dotenv/config";

export interface AppEnv {
  port: number;
  nodeEnv: string;
  falKey: string | null;
  agentTimeoutMs: number;
}

function parsePort(raw: string | undefined): number {
  const parsed = Number(raw ?? "3000");
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    return 3000;
  }
  return parsed;
}

function parseTimeoutMs(raw: string | undefined): number {
  const parsed = Number(raw ?? "180000");
  if (!Number.isFinite(parsed) || parsed < 10_000) {
    return 180_000;
  }
  return Math.min(parsed, 300_000);
}

export function getEnv(): AppEnv {
  const rawFalKey = process.env.FAL_KEY?.trim() ?? "";
  const isPlaceholder =
    !rawFalKey ||
    rawFalKey === "YOUR_API_KEY" ||
    rawFalKey === "MY_FAL_KEY";

  return {
    port: parsePort(process.env.PORT),
    nodeEnv: process.env.NODE_ENV ?? "development",
    falKey: isPlaceholder ? null : rawFalKey,
    agentTimeoutMs: parseTimeoutMs(process.env.AGENT_TIMEOUT_MS),
  };
}

export function isFalConfigured(): boolean {
  return getEnv().falKey !== null;
}
