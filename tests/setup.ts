import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, vi } from "vitest";

const directory = fs.mkdtempSync(path.join(os.tmpdir(), "vdf-test-"));
process.env.DATABASE_PATH = path.join(directory, "shop.db");
process.env.ORDER_RATE_LIMIT = "1000";
process.env.TELEGRAM_BOT_TOKEN = "";
process.env.TELEGRAM_CHAT_ID = "";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
  unstable_cache: <T>(load: T) => load,
}));

afterAll(() => fs.rmSync(directory, { recursive: true, force: true }));
