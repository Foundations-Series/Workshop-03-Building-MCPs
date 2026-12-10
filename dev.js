import http from "node:http";
import handler from "./server.js";

const PORT = Number(process.env.PORT || 3000);
http.createServer(handler).listen(PORT, "127.0.0.1", () => {
  console.log(`Chat:     http://localhost:${PORT}`);
  console.log(`MCP URL:  http://localhost:${PORT}/mcp`);
});
