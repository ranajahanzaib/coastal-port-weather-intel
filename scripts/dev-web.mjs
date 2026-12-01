import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";

const root = process.cwd();
const firstPort = Number(process.env.PORT ?? 3000);

function canBind(port, host = "0.0.0.0") {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen({ port, host, exclusive: true }, () =>
      server.close(() => resolve(true)),
    );
  });
}

async function availablePort(first, host = "127.0.0.1", limit = 30) {
  for (let port = first; port < first + limit; port += 1)
    if (await canBind(port, host)) return port;
  throw new Error(
    `No available port found from ${first} through ${first + limit - 1}.`,
  );
}

async function waitForApi(api, child) {
  const expected = JSON.parse(
    await readFile(
      path.join(root, "data/processed/source-summary.json"),
      "utf8",
    ),
  );
  for (let attempt = 0; attempt < 240; attempt += 1) {
    if (child.exitCode !== null)
      throw new Error(`Go API exited with code ${child.exitCode}.`);
    try {
      const response = await fetch(`${api}/healthz`, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) {
        const health = await response.json();
        if (
          health.dataset === expected.dataset &&
          health.revision === expected.revision
        )
          return;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Go API did not become healthy within 60 seconds.");
}

const port = await availablePort(firstPort, "127.0.0.1");
const apiPort = await availablePort(
  Number(process.env.HARBOURSCOPE_API_PORT ?? 8080),
  "127.0.0.1",
);
if (port !== firstPort)
  console.log(
    `Port ${firstPort} is occupied; starting HarbourScope at http://localhost:${port}`,
  );
else console.log(`Starting HarbourScope at http://localhost:${port}`);

const api = `http://127.0.0.1:${apiPort}`;
const apiProcess = spawn("go", ["run", "."], {
  cwd: path.join(root, "services/api"),
  stdio: "inherit",
  env: {
    ...process.env,
    PORT: String(apiPort),
    HARBOURSCOPE_DATA_DIR: path.join(root, "data/processed"),
  },
});
apiProcess.on("error", (error) =>
  console.error("Could not start Go API:", error),
);
try {
  await waitForApi(api, apiProcess);
} catch (error) {
  apiProcess.kill("SIGTERM");
  throw error;
}

const mode = process.env.HARBOURSCOPE_PREVIEW === "1" ? "start" : "dev";
const args = ["--dir", "apps/web", "exec", "next", mode];
if (mode === "dev") args.push("--webpack");
args.push("--hostname", "127.0.0.1", "--port", String(port));
const webProcess = spawn("pnpm", args, {
  stdio: "inherit",
  env: { ...process.env, PORT: String(port), HARBOURSCOPE_API_URL: api },
});
webProcess.on("error", (error) =>
  console.error("Could not start Next.js:", error),
);

let closing = false;
function close(signal = "SIGTERM") {
  if (closing) return;
  closing = true;
  webProcess.kill(signal);
  apiProcess.kill(signal);
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => close(signal));
apiProcess.on("exit", (code) => {
  if (!closing && code !== 0) {
    console.error(`Go API exited unexpectedly with code ${code}.`);
    close();
  }
});
webProcess.on("exit", (code) => {
  close();
  process.exit(code ?? 1);
});
